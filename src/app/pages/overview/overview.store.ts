import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, expand, map, reduce, takeWhile } from 'rxjs/operators';
import { BaseApiService } from '../../core/services/base-api.service';
import { ApiService, PageResponse } from '../../services/api.service';
import { CrmStateService, LeadKpiStats } from '../../services/crm-state.service';
import { BankApi, BankTransaction, CashDashboard } from '../../services/domains/bank.service';
import { CashApi, CashRegister } from '../../services/domains/cash.service';
import { AgingReport, PayablesApi } from '../../services/domains/payables.service';
import type { DistItem } from '../../kit/dist-chart.component';
import type { KpiDelta } from '../../kit/kpi-card.component';

/** Read-only counts the Overview needs and no existing wrapper offers (same endpoints, size=1). */
@Injectable({ providedIn: 'root' })
export class OverviewApi extends BaseApiService {
  dealCount(stage: string): Observable<number> {
    return this.get<PageResponse<unknown>>('/deals', { stage, size: 1 }).pipe(map(p => p.total_elements ?? 0));
  }
  customerCount(): Observable<number> {
    return this.get<PageResponse<unknown>>('/partners/type/CUSTOMER', { size: 1 }).pipe(map(p => p.total_elements ?? 0));
  }
  openTicketCount(): Observable<number> {
    return this.get<PageResponse<{ status?: string }>>('/tickets', { size: 200 }).pipe(
      map(p => (p.content ?? []).filter(t => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length));
  }
}

export type KpiKey = 'runway' | 'receivables' | 'overdue' | 'ratio';
export interface DealCounts { won: number; open: number; lost: number }

const OPEN_STAGES = ['OPEN', 'PO_SENT', 'AWAITING_DELIVERY', 'AWAITING_INVOICING', 'INVOICED', 'OVERDUE'];
const WON_STAGES = ['CLOSED_WON', 'PAID'];
const num = (v: number | null | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Real figures behind the reference widgets (PLAN.md section 3). Finance feed for users with
 * PAYMENTS_READ and INVOICES_READ; a sales feed for everyone else, so no widget is ever empty by role.
 */
@Injectable({ providedIn: 'root' })
export class OverviewStore {
  private bank = inject(BankApi);
  private cashApi = inject(CashApi);
  private payablesApi = inject(PayablesApi);
  private api = inject(ApiService);
  private own = inject(OverviewApi);
  private state = inject(CrmStateService);

  readonly dash = signal<CashDashboard | null>(null);
  readonly register = signal<CashRegister | null>(null);
  readonly receivable = signal<AgingReport | null>(null);
  readonly payable = signal<AgingReport | null>(null);
  readonly deals = signal<DealCounts | null>(null);
  readonly leads = signal<LeadKpiStats | null>(null);
  readonly customers = signal<number | null>(null);
  readonly openTickets = signal<number | null>(null);
  /** Bank balance per day, oldest first, rebuilt from the transactions of the window. */
  readonly balanceSeries = signal<number[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly updatedAt = signal<Date | null>(null);

  readonly financeFeed = computed(() => this.state.hasAuthority('PAYMENTS_READ') && this.state.hasAuthority('INVOICES_READ'));

  load(force = false): void {
    if (this.loading() || (this.loaded() && !force)) return;
    this.loading.set(true);
    this.failed.set(false);
    const safe = <T>(o: Observable<T>) => o.pipe(catchError(() => of(null as T | null)));
    const finance = this.financeFeed();
    const canDeals = this.state.hasAuthority('DEALS_READ');
    const count = (stages: string[]) => canDeals
      ? forkJoin(stages.map(s => this.own.dealCount(s).pipe(catchError(() => of(0))))).pipe(map(a => a.reduce((x, y) => x + y, 0)))
      : of(0);

    forkJoin({
      dash: finance ? safe(this.bank.dashboard()) : of(null),
      register: finance ? safe(this.cashApi.register()) : of(null),
      receivable: finance ? safe(this.payablesApi.aging('CUSTOMER')) : of(null),
      payable: finance ? safe(this.payablesApi.aging('VENDOR')) : of(null),
      customers: safe(this.own.customerCount()),
      won: count(WON_STAGES), open: count(OPEN_STAGES), lost: count(['CLOSED_LOST']),
      leads: safe(this.api.getLeadKpi()),
      tickets: finance ? of(null) : safe(this.own.openTicketCount()),
    }).subscribe({
      next: r => {
        this.dash.set(r.dash); this.register.set(r.register); this.receivable.set(r.receivable); this.payable.set(r.payable);
        this.customers.set(r.customers); this.leads.set(r.leads); this.openTickets.set(r.tickets);
        this.deals.set({ won: r.won, open: r.open, lost: r.lost });
        this.failed.set(finance && !r.dash && !r.receivable);
        this.loading.set(false); this.loaded.set(true); this.updatedAt.set(new Date());
        if (finance && r.dash) this.loadBalanceSeries(num(r.dash.totalBalance));
      },
      error: () => { this.loading.set(false); this.loaded.set(true); this.failed.set(true); },
    });
  }

  /** Daily bank balance for the last 60 days: today's balance minus each later day's net movement. */
  private loadBalanceSeries(balanceNow: number, days = 60): void {
    const to = new Date(); const from = new Date(); from.setDate(to.getDate() - (days - 1));
    const filter = { from: iso(from), to: iso(to) };
    this.bank.transactions(filter, 0, 200).pipe(
      expand(p => p.page + 1 < p.total_pages && p.page < 9 ? this.bank.transactions(filter, p.page + 1, 200) : of(null as PageResponse<BankTransaction> | null)),
      takeWhile((p): p is PageResponse<BankTransaction> => !!p),
      reduce((all, p) => all.concat(p.content ?? []), [] as BankTransaction[]),
      catchError(() => of([] as BankTransaction[])),
    ).subscribe(rows => {
      const net = new Map<string, number>();
      for (const t of rows) net.set(t.bookingDate.slice(0, 10), (net.get(t.bookingDate.slice(0, 10)) ?? 0) + num(t.amount));
      const out: number[] = new Array(days);
      let bal = balanceNow;
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(to); d.setDate(to.getDate() - (days - 1 - i));
        out[i] = bal;
        bal -= net.get(iso(d)) ?? 0;
      }
      this.balanceSeries.set(rows.length ? out : []);
    });
  }

  // ── Finance figures ──────────────────────────────────────────────────────────

  readonly bankBalance = computed(() => num(this.dash()?.totalBalance));
  readonly cashOnHand = computed(() => num(this.register()?.balance));
  readonly liquid = computed(() => this.bankBalance() + this.cashOnHand());

  /** Bank balance forecast at 30 days plus cash on hand. Falls back to today's cash without a forecast. */
  readonly projectedCash = computed(() => {
    const h = this.dash()?.forecast?.horizons?.find(x => x.days === 30);
    return (h ? num(h.endBalance) : this.bankBalance()) + this.cashOnHand();
  });

  /** Average net outflow per day over three full months ending `back` months before the current one. */
  private dailyBurn(back: number): number | null {
    const months = (this.dash()?.months ?? []).slice(0, -1); // drop the running month
    const win = months.slice(Math.max(0, months.length - 3 - back), months.length - back);
    if (!win.length) return null;
    const net = win.reduce((s, m) => s + Math.abs(num(m.outflow)) - Math.abs(num(m.inflow)), 0) / win.length;
    return net / 30;
  }
  private runwayFor(burn: number | null): number | null {
    return burn === null ? null : burn <= 0 ? Infinity : this.liquid() / burn;
  }
  readonly runwayDays = computed(() => this.runwayFor(this.dailyBurn(0)));

  readonly receivables = computed(() => num(this.receivable()?.pending) + num(this.receivable()?.late));
  readonly payables = computed(() => num(this.payable()?.pending) + num(this.payable()?.late));
  private lateCount(r: AgingReport | null, keys?: string[]): number {
    return (r?.buckets ?? []).filter(b => keys ? keys.includes(b.key) : b.key !== 'CURRENT').reduce((s, b) => s + num(b.count), 0);
  }
  readonly overdueInvoices = computed(() => this.lateCount(this.receivable()));
  readonly cashRatio = computed(() => this.payables() > 0 ? (this.liquid() + this.receivables()) / this.payables() : null);

  readonly runwayDelta = computed<KpiDelta | null>(() => {
    const now = this.runwayDays(), before = this.runwayFor(this.dailyBurn(1));
    if (now === null || before === null || !Number.isFinite(now) || !Number.isFinite(before)) return null;
    const d = Math.round(now - before);
    return d === 0 ? { text: '0', direction: 'flat', good: null } : { text: String(Math.abs(d)), direction: d > 0 ? 'up' : 'down', good: d > 0 };
  });
  /** Invoices that became late in the last 30 days (the D1_30 bucket). */
  readonly overdueDelta = computed<KpiDelta | null>(() => {
    const fresh = this.lateCount(this.receivable(), ['D1_30']);
    return this.receivable() ? (fresh > 0 ? { text: String(fresh), direction: 'up', good: false } : { text: '0', direction: 'flat', good: null }) : null;
  });

  /** One item per customer with an open balance: score 100 = nothing late, 0 = everything over 90 days. */
  readonly health = computed<DistItem[]>(() => (this.receivable()?.partners ?? []).filter(p => num(p.total) > 0).map(p => {
    const late = 0.25 * num(p.d1to30) + 0.5 * num(p.d31to60) + 0.75 * num(p.d61to90) + num(p.d90plus);
    return { score: Math.max(0, Math.min(100, 100 - 100 * late / num(p.total))), weight: num(p.total) };
  }));

  readonly collected = computed(() => {
    const r = this.receivable(); const inv = num(r?.invoiced);
    return { rate: inv > 0 ? num(r?.paid) / inv : 0, paid: num(r?.paid), pending: num(r?.pending), late: num(r?.late), invoiced: inv };
  });

  readonly winRate = computed(() => {
    const d = this.deals(); if (!d) return 0;
    return d.won + d.lost > 0 ? d.won / (d.won + d.lost) : 0;
  });

  /** Trend series: the daily balance when transactions exist, else month-end balances from the six monthly flows. */
  readonly trend = computed<number[]>(() => {
    if (this.balanceSeries().length > 1) return this.balanceSeries();
    const months = this.dash()?.months ?? [];
    if (months.length < 2) return [];
    const out: number[] = new Array(months.length);
    let bal = this.bankBalance();
    for (let i = months.length - 1; i >= 0; i--) { out[i] = bal; bal -= Math.abs(num(months[i].inflow)) - Math.abs(num(months[i].outflow)); }
    return out;
  });
  readonly trendChange = computed(() => {
    const s = this.trend();
    return s.length > 1 && s[0] !== 0 ? (s[s.length - 1] - s[0]) / Math.abs(s[0]) : null;
  });

  /** Sources feeding the figures: active bank accounts with at least one statement line. */
  readonly bankSources = computed(() => (this.dash()?.accounts ?? []).filter(a => a.active !== false).length);
}
