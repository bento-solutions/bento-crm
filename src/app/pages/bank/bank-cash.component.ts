import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { BankApi, CashDashboard, ForecastItem, TransactionFilter } from '../../services/domains/bank.service';
import {
  balanceDomain, barPercent, formatMoney, maskAccountNumber, maxAbs, shortDate, spanFor, zeroLine,
} from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { integer } from '../../kit/money';
import { CHIP_TONE, amountTone, bankLabel, categoryLabel, errorDetail } from './bank-labels';

/**
 * Bank → Cash: what is in the bank now, what is expected to come in and go out over the next
 * weeks (from open invoices, bills, recurring invoices and monthly costs), and where money went.
 * Logic carried over from bento-crm; the charts are SVG.
 */
@Component({
  selector: 'app-bank-cash',
  host: { class: 'grid gap-2' },
  imports: [TranslatePipe, IconComponent, KpiCardComponent, EmptyStateComponent],
  template: `
    @if (data(); as d) {
      <div class="grid grid-cols-1 gap-2 min-[640px]:grid-cols-3">
        <app-kpi-card [value]="count((d.accounts ?? []).length)" [label]="'bank.accounts.title' | translate" />
        <app-kpi-card [value]="count(d.unmatched ?? 0)" [label]="'bank.cash.unmatched' | translate" [title]="'bank.cash.unmatchedHint' | translate"
          [clickable]="true" (pick)="openLines.emit({ status: 'UNMATCHED' })" />
        <app-kpi-card [value]="count(d.uncategorized ?? 0)" [label]="'bank.cash.uncategorized' | translate" [title]="'bank.cash.uncategorizedHint' | translate"
          [clickable]="true" (pick)="openLines.emit({ category: 'NONE' })" />
      </div>

      <!-- Accounts -->
      <section class="card px-5 py-4">
        <h2 class="card-title">{{ 'bank.accounts.title' | translate }}</h2>
        @if ((d.accounts ?? []).length) {
          <div class="mt-3 grid gap-2 min-[640px]:grid-cols-2 min-[1280px]:grid-cols-3">
            @for (a of d.accounts ?? []; track a.id) {
              <div class="tile-white grid gap-2 px-4 py-3.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="truncate text-[14px] font-medium">{{ a.name }}</div>
                    <div class="truncate text-[12px] text-secondary">{{ bank(a.bank) }} · <span class="num">{{ mask(a.accountNumber) }}</span></div>
                  </div>
                  @if (!a.active) { <span class="chip chip-neutral">{{ 'bank.accounts.inactive' | translate }}</span> }
                </div>
                <div class="num text-[22px] font-medium" [class]="tone(a.balance)">{{ money(a.balance, a.currency) }}</div>
                <div class="text-[12px] text-secondary">{{ 'bank.cash.lastLine' | translate: { date: date(a.lastTransactionDate) } }}
                  @if (a.unmatched) { · {{ 'bank.cash.toReconcile' | translate: { n: a.unmatched } }} }</div>
              </div>
            }
          </div>
        } @else {
          <app-empty-state icon="account_balance" [title]="'bank.cash.noAccountsTitle' | translate" [text]="'bank.cash.noAccountsText' | translate" />
        }
      </section>

      <!-- Forecast -->
      <section class="card px-5 py-4">
        <h2 class="card-title">{{ 'bank.cash.forecast' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'bank.cash.forecastNote' | translate }}</p>
        <div class="mt-3 grid gap-2 min-[640px]:grid-cols-3">
          @for (h of d.forecast?.horizons ?? []; track h.days) {
            <div class="tile-white grid gap-1.5 px-4 py-3.5 text-[13px]">
              <div class="text-[12px] font-medium text-secondary">{{ 'bank.cash.horizon' | translate: { n: h.days } }}</div>
              <div class="flex justify-between gap-2"><span class="text-secondary">{{ 'bank.cash.in' | translate }}</span><span class="num text-conf-high">{{ money(h.inflow) }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-secondary">{{ 'bank.cash.out' | translate }}</span><span class="num text-danger">{{ money(-h.outflow) }}</span></div>
              <div class="flex justify-between gap-2 border-t border-line pt-1.5"><span>{{ 'bank.cash.endBalance' | translate }}</span>
                <span class="num font-semibold" [class]="tone(h.endBalance)">{{ money(h.endBalance) }}</span></div>
            </div>
          }
        </div>
      </section>

      @if (weeks().length) {
        <section class="card px-5 py-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="card-title">{{ 'bank.cash.weeks' | translate }}</h3>
            @if (d.forecast?.lowestWeek) {
              <span class="flex items-center gap-1 text-[12px]" [class]="(d.forecast?.lowestBalance ?? 0) < 0 ? 'font-medium text-danger' : 'text-secondary'">
                @if ((d.forecast?.lowestBalance ?? 0) < 0) { <app-icon name="warning" [size]="14" /> }
                {{ 'bank.cash.lowest' | translate: { amount: money(d.forecast?.lowestBalance), date: date(d.forecast?.lowestWeek) } }}
              </span>
            }
          </div>
          <div class="hscroll mt-3">
            <div class="grid min-w-[520px] gap-1">
              <div class="text-[11px] text-secondary">{{ 'bank.cash.runningBalance' | translate }}</div>
              <div class="relative mt-2 h-32">
                <svg class="absolute inset-0 size-full rtl:-scale-x-100" [attr.viewBox]="'0 0 ' + weeks().length * 10 + ' 100'" preserveAspectRatio="none"
                  role="img" [attr.aria-label]="'bank.cash.runningBalance' | translate">
                  @for (w of weeks(); track w.weekStart; let i = $index) {
                    <rect [attr.x]="i * 10 + 1.5" width="7" [attr.y]="w.span.top" [attr.height]="w.span.height"
                      [class]="w.balance < 0 ? 'fill-danger' : w.lowest ? 'fill-conf-mid' : 'fill-bar-dark'"><title>{{ date(w.weekStart) + ' · ' + money(w.balance) }}</title></rect>
                  }
                  <line x1="0" [attr.x2]="weeks().length * 10" [attr.y1]="weekZero()" [attr.y2]="weekZero()" class="stroke-black" stroke-width="1" vector-effect="non-scaling-stroke" />
                </svg>
                <div class="pointer-events-none absolute inset-0 flex">
                  @for (w of weeks(); track w.weekStart) {
                    <div class="relative flex-1">
                      @if (w.lowest) {
                        <app-icon name="arrow_drop_down" [size]="18" class="absolute -top-3.5 start-1/2 -translate-x-1/2 rtl:translate-x-1/2"
                          [class]="w.balance < 0 ? 'text-danger' : 'text-conf-mid'" [label]="'bank.cash.lowestShort' | translate" />
                      }
                    </div>
                  }
                </div>
              </div>
              <div class="pt-2 text-[11px] text-secondary">{{ 'bank.cash.inOut' | translate }}</div>
              <svg class="h-24 w-full rtl:-scale-x-100" [attr.viewBox]="'0 0 ' + weeks().length * 10 + ' 100'" preserveAspectRatio="none"
                role="img" [attr.aria-label]="'bank.cash.inOut' | translate">
                @for (w of weeks(); track w.weekStart; let i = $index) {
                  <g>
                    <title>{{ date(w.weekStart) + ' · +' + money(w.inflow) + ' / -' + money(w.outflow) }}</title>
                    <rect [attr.x]="i * 10" width="10" y="0" height="100" class="fill-transparent" />
                    <rect [attr.x]="i * 10 + 1.5" width="7" [attr.y]="50 - w.inH / 2" [attr.height]="w.inH / 2" class="fill-primary" />
                    <rect [attr.x]="i * 10 + 1.5" width="7" y="50" [attr.height]="w.outH / 2" class="fill-neg" />
                  </g>
                }
                <line x1="0" [attr.x2]="weeks().length * 10" y1="50" y2="50" class="stroke-black" stroke-width="1" vector-effect="non-scaling-stroke" />
              </svg>
              <div class="flex">
                @for (w of weeks(); track w.weekStart) {
                  <div class="num flex-1 truncate text-center text-[11px] text-faint">{{ dayMonth(w.weekStart) }}</div>
                }
              </div>
              <div class="flex flex-wrap gap-4 pt-2 text-[12px] text-secondary">
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-bar-dark"></span>{{ 'bank.cash.balance' | translate }}</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-primary"></span>{{ 'bank.cash.in' | translate }}</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-neg"></span>{{ 'bank.cash.out' | translate }}</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-conf-mid"></span>{{ 'bank.cash.lowestShort' | translate }}</span>
              </div>
            </div>
          </div>
        </section>
      }

      <section class="card px-3 py-4">
        <h3 class="card-title px-2">{{ 'bank.cash.upcoming' | translate }}</h3>
        <div class="hscroll mt-1">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'bank.tx.date' | translate }}</th>
              <th>{{ 'bank.cash.kindLabel' | translate }}</th>
              <th>{{ 'bank.tx.label' | translate }}</th>
              <th class="text-end">{{ 'bank.tx.amount' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (it of d.forecast?.items ?? []; track $index) {
                <tr>
                  <td class="t-muted num whitespace-nowrap">{{ date(it.date) }}</td>
                  <td class="whitespace-nowrap"><span class="chip" [class]="kindBadge(it.kind)">{{ ('bank.cash.kind.' + it.kind) | translate }}</span></td>
                  <td class="max-w-80">
                    @if (it.invoiceId) {
                      <button type="button" class="border-0 bg-transparent p-0 text-start font-medium underline-offset-2 hover:underline" (click)="openInvoice(it)">{{ it.label || '—' }}</button>
                    } @else {
                      <span>{{ it.label || '—' }}</span>
                    }
                  </td>
                  <td class="t-num whitespace-nowrap" [class]="tone(it.amount)">{{ money(it.amount) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="t-muted text-center">{{ 'bank.cash.noUpcoming' | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <!-- History -->
      <div class="grid gap-2 min-[1024px]:grid-cols-2">
        <section class="card px-5 py-4">
          <h3 class="card-title">{{ 'bank.cash.months' | translate }}</h3>
          @if (months().length) {
            <svg class="mt-3 h-40 w-full rtl:-scale-x-100" [attr.viewBox]="'0 0 ' + months().length * 10 + ' 100'" preserveAspectRatio="none"
              role="img" [attr.aria-label]="'bank.cash.months' | translate">
              @for (m of months(); track m.month; let i = $index) {
                <g>
                  <title>{{ monthLabel(m.month) + ' · +' + money(m.inflow) + ' / -' + money(m.outflow) }}</title>
                  <rect [attr.x]="i * 10" width="10" y="0" height="100" class="fill-transparent" />
                  <rect [attr.x]="i * 10 + 2" width="2.8" [attr.y]="100 - m.inH" [attr.height]="m.inH" class="fill-primary" />
                  <rect [attr.x]="i * 10 + 5.2" width="2.8" [attr.y]="100 - m.outH" [attr.height]="m.outH" class="fill-neg" />
                </g>
              }
            </svg>
            <div class="flex border-t border-line pt-1.5">
              @for (m of months(); track m.month) {
                <div class="flex-1 truncate text-center text-[11px] text-faint">{{ monthLabel(m.month) }}</div>
              }
            </div>
            <div class="flex flex-wrap gap-4 pt-3 text-[12px] text-secondary">
              <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-primary"></span>{{ 'bank.cash.inflow' | translate }}</span>
              <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-neg"></span>{{ 'bank.cash.outflow' | translate }}</span>
            </div>
          } @else {
            <p class="mt-3 text-[13px] text-secondary">{{ 'bank.cash.noData' | translate }}</p>
          }
        </section>

        <section class="card px-5 py-4">
          <h3 class="card-title">{{ 'bank.cash.byCategory' | translate }}</h3>
          <div class="mt-3 grid gap-3">
            @for (row of categories(); track row.category) {
              <div>
                <div class="flex justify-between gap-2 text-[13px]">
                  <span class="truncate">{{ category(row.category) }}</span>
                  <span class="num whitespace-nowrap">{{ money(row.amount) }}</span>
                </div>
                <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-tile"><span class="block h-full rounded-full bg-black" [style.width.%]="row.pct"></span></div>
              </div>
            } @empty {
              <p class="text-[13px] text-secondary">{{ 'bank.cash.noData' | translate }}</p>
            }
          </div>
        </section>
      </div>
    } @else if (loading()) {
      <div class="grid grid-cols-1 gap-2 min-[640px]:grid-cols-3" role="status" [attr.aria-label]="'nx.common.loading' | translate">
        @for (i of [1, 2, 3]; track i) { <div class="skeleton h-[78px]"></div> }
      </div>
      <div class="skeleton h-40"></div>
    }
  `,
})
export class BankCashComponent implements OnInit {
  private api = inject(BankApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private router = inject(Router);

  /** Asks the page to show the Transactions tab with this filter. */
  openLines = output<TransactionFilter>();

  data = signal<CashDashboard | null>(null);
  loading = signal(true);

  weeks = computed(() => {
    const f = this.data()?.forecast;
    const weeks = f?.weeks ?? [];
    const domain = balanceDomain(weeks.map(w => w.balance));
    const flowMax = maxAbs(weeks.flatMap(w => [w.inflow, w.outflow]));
    return weeks.map(w => ({
      ...w,
      span: spanFor(w.balance, domain),
      inH: barPercent(w.inflow, flowMax),
      outH: barPercent(w.outflow, flowMax),
      lowest: !!f?.lowestWeek && f.lowestWeek === w.weekStart,
    }));
  });

  weekZero = computed(() => zeroLine(balanceDomain((this.data()?.forecast?.weeks ?? []).map(w => w.balance))));

  months = computed(() => {
    const months = this.data()?.months ?? [];
    const max = maxAbs(months.flatMap(m => [m.inflow, m.outflow]));
    return months.map(m => ({ ...m, inH: barPercent(m.inflow, max), outH: barPercent(m.outflow, max) }));
  });

  categories = computed(() => {
    const rows = this.data()?.outflowByCategory ?? [];
    const max = maxAbs(rows.map(r => r.amount));
    return rows.map(r => ({ ...r, pct: barPercent(r.amount, max) }));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.dashboard().subscribe({
      next: d => { this.data.set(d); this.loading.set(false); },
      error: e => {
        this.loading.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
      },
    });
  }

  /** Receivables live under Finance → Customer invoices, payables under Vendor invoices. */
  openInvoice(it: ForecastItem): void {
    this.router.navigate(['/finance'], { queryParams: it.kind === 'PAYABLE' ? { tab: 'Vendor' } : {} });
  }

  kindBadge(kind: string): string {
    switch (kind) {
      case 'RECEIVABLE': return CHIP_TONE.success;
      case 'PAYABLE': return CHIP_TONE.warning;
      case 'RECURRING_INVOICE': return CHIP_TONE.info;
      default: return CHIP_TONE.neutral;
    }
  }

  money(v: number | null | undefined, currency?: string | null): string { return formatMoney(v, currency); }
  mask(n: string | null | undefined): string { return maskAccountNumber(n); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  bank(b: string | null | undefined): string { return bankLabel(this.i18n, b); }
  category(c: string | null | undefined): string { return categoryLabel(this.i18n, c); }

  dayMonth(iso: string): string {
    const [, m, d] = iso.split('-');
    return `${d}/${m}`;
  }

  monthLabel(ym: string): string {
    const [y, m] = ym.split('-').map(Number);
    if (!y || !m) return ym;
    return new Date(y, m - 1, 1).toLocaleDateString(this.i18n.currentLang(), { month: 'short', year: '2-digit' });
  }

  // ── New front end: presentation helpers (not in bento-crm) ──
  tone(v: number | null | undefined): string { return amountTone(v); }
  count(n: number): string { return integer(n); }
}
