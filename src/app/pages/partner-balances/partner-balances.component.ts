import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ApiService } from '../../services/api.service';
import {
  AGING_KEYS, PartnerBalance, PartnerBalanceFilter, PartnerBalanceTotals, PartnerSide, StatementsApi,
} from '../../services/domains/statements.service';
import { formatMoney } from '../../shared/bank.util';
import { defaultPeriod } from '../../shared/ledger.util';
import { errorDetail, sideAmount } from '../ledger/ledger-labels';
import { PageComponent } from '../../kit/page.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { voiceDays, voiceLoaded, voicePick } from '../../voice/commands/documents.pick';

const PAGE_SIZE = 50;

/**
 * Accounts Receivable → Customer balances, and Accounts Payable → Supplier balances (route data
 * `type`): each partner's opening balance, the period's debits and credits, the closing balance,
 * the advances, what is overdue and its aging, from the ledger's partner lines. A row opens the
 * partner's statement. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-partner-balances',
  imports: [FormsModule, TranslatePipe, PageComponent, IconComponent, ToggleComponent, EmptyStateComponent, SegmentedComponent],
  template: `
    <app-page [label]="(isCustomer() ? 'partnerBalances.customersTitle' : 'partnerBalances.suppliersTitle') | translate"
      [figure]="heroFigure()" [trailing]="heroTrailing()" [loading]="loading() && !totals()">
      @if (sides().length > 1) {
        <app-segmented class="mb-3 min-[768px]:w-80" [options]="sides()" [value]="type" (valueChange)="switchSide($event)" />
      }
      <p class="mb-2 text-[13px] text-secondary">{{ (isCustomer() ? 'partnerBalances.customersSubtitle' : 'partnerBalances.suppliersSubtitle') | translate }}</p>

      <section class="card px-3 pb-4 pt-4">
        <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:flex min-[768px]:flex-wrap min-[768px]:items-end">
          <label class="block min-w-0"><span class="field-label">{{ 'ledger.from' | translate }}</span>
            <input type="date" class="field num" [ngModel]="filter().from ?? ''" (ngModelChange)="setFilter({ from: $event || null })" /></label>
          <label class="block min-w-0"><span class="field-label">{{ 'ledger.to' | translate }}</span>
            <input type="date" class="field num" [ngModel]="filter().to ?? ''" (ngModelChange)="setFilter({ to: $event || null })" /></label>
          <label class="col-span-2 block min-w-0 min-[768px]:w-64"><span class="field-label">{{ 'partnerBalances.search' | translate }}</span>
            <input type="search" class="field" [ngModel]="search()" (ngModelChange)="onSearch($event)"
                   [placeholder]="(isCustomer() ? 'partnerBalances.searchCustomer' : 'partnerBalances.searchSupplier') | translate" /></label>
          <span class="flex h-[42px] items-center gap-2 text-[13px]">
            <app-toggle [checked]="!!filter().onlyOpen" (checkedChange)="setFilter({ onlyOpen: $event })" [label]="'partnerBalances.onlyOpen' | translate" />
            {{ 'partnerBalances.onlyOpen' | translate }}
          </span>
          <button type="button" class="btn btn-white h-[42px] justify-self-end min-[768px]:ms-auto" [disabled]="busy()" (click)="exportXlsx()">
            <app-icon name="download" [size]="18" /> {{ 'partnerBalances.exportExcel' | translate }}</button>
        </div>

        <div class="hscroll">
          <table class="ptable">
            <thead>
              <tr>
                <th rowspan="2">{{ (isCustomer() ? 'partnerBalances.customer' : 'partnerBalances.supplier') | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'partnerBalances.opening' | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'ledger.debit' | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'ledger.credit' | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'partnerBalances.closing' | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'partnerBalances.advances' | translate }}</th>
                <th rowspan="2" class="text-end">{{ 'partnerBalances.overdue' | translate }}</th>
                <th colspan="5" class="text-center">{{ 'partnerBalances.agingTitle' | translate }}</th>
              </tr>
              <tr>
                @for (k of agingKeys; track k) { <th class="whitespace-nowrap text-end">{{ ('partnerBalances.aging.' + k) | translate }}</th> }
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.partnerId) {
                <tr>
                  <td class="min-w-48">
                    <button type="button" class="border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="open(r)"
                            [title]="'partnerBalances.openStatement' | translate">{{ r.partnerName }}</button>
                  </td>
                  <td class="num whitespace-nowrap text-end">{{ money(r.opening) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ side(r.debit) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ side(r.credit) }}</td>
                  <td class="num whitespace-nowrap text-end font-semibold" [class.text-danger]="r.closing < 0">{{ money(r.closing) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ side(r.advances) }}</td>
                  <td class="num whitespace-nowrap text-end" [class.text-danger]="r.overdue > 0">{{ side(r.overdue) }}</td>
                  @for (k of agingKeys; track k) {
                    <td class="num whitespace-nowrap text-end" [class.text-faint]="k === 'current'">{{ side(r.aging?.[k]) }}</td>
                  }
                </tr>
              } @empty {
                <tr><td colspan="12">
                  <app-empty-state icon="account_balance_wallet" [title]="(loading() ? 'ledger.loading' : 'partnerBalances.emptyTitle') | translate"
                                   [text]="loading() ? '' : ('partnerBalances.emptyText' | translate)" />
                </td></tr>
              }
              @if (rows().length && totals(); as t) {
                <tr class="bg-white font-semibold">
                  <td>{{ 'ledger.total' | translate }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.opening) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.debit) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.credit) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.closing) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.advances) }}</td>
                  <td class="num whitespace-nowrap text-end">{{ money(t.overdue) }}</td>
                  @for (k of agingKeys; track k) { <td class="num whitespace-nowrap text-end">{{ side(t.aging?.[k]) }}</td> }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (totalPages() > 1) {
          <div class="flex items-center justify-end gap-1 px-3.5 pt-3 text-[12px] text-secondary">
            <span class="num me-2">{{ 'partnerBalances.page' | translate: { page: page() + 1, pages: totalPages() } }}</span>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="page() === 0" (click)="goTo(page() - 1)" [attr.aria-label]="'partnerBalances.previous' | translate"><app-icon name="chevron_left" [size]="18" class="rtl:-scale-x-100" /></button>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="page() + 1 >= totalPages()" (click)="goTo(page() + 1)" [attr.aria-label]="'partnerBalances.next' | translate"><app-icon name="chevron_right" [size]="18" class="rtl:-scale-x-100" /></button>
          </div>
        }
      </section>
    </app-page>
  `,
})
export class PartnerBalancesComponent implements OnInit {
  private api = inject(StatementsApi);
  private files = inject(ApiService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly agingKeys = AGING_KEYS;
  readonly type: PartnerSide = this.route.snapshot.data['type'] === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER';

  filter = signal<PartnerBalanceFilter>({ type: this.type, ...defaultPeriod(), onlyOpen: true });
  search = signal('');
  page = signal(0);
  rows = signal<PartnerBalance[]>([]);
  totals = signal<PartnerBalanceTotals | null>(null);
  totalPages = signal(0);
  loading = signal(true);
  busy = signal(false);

  isCustomer = computed(() => this.type === 'CUSTOMER');

  private search$ = new Subject<string>();

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(q => this.setFilter({ search: q.trim() || null }));
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t(this.isCustomer() ? 'partnerBalances.customersTitle' : 'partnerBalances.suppliersTitle'));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.partnerBalances(this.filter(), this.page(), PAGE_SIZE).subscribe({
      next: r => {
        this.rows.set(r?.items ?? r?.content ?? []);
        this.totals.set(r?.totals ?? null);
        this.totalPages.set(r?.total_pages ?? r?.totalPages ?? 0);
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setFilter(patch: Partial<PartnerBalanceFilter>): void {
    this.filter.update(f => ({ ...f, ...patch }));
    this.page.set(0);
    this.load();
  }

  onSearch(q: string): void {
    this.search.set(q ?? '');
    this.search$.next(q ?? '');
  }

  goTo(p: number): void {
    this.page.set(Math.max(0, p));
    this.load();
  }

  open(r: PartnerBalance): void {
    const f = this.filter();
    this.router.navigate([r.partnerId], { relativeTo: this.route, queryParams: { from: f.from, to: f.to } });
  }

  exportXlsx(): void {
    this.busy.set(true);
    const f = this.filter();
    this.api.partnerBalancesXlsx(f).subscribe({
      next: blob => {
        this.busy.set(false);
        this.files.downloadBlob(blob, `${this.isCustomer() ? 'balance-clients' : 'balance-fournisseurs'}-${f.from ?? ''}-${f.to ?? ''}.xlsx`);
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  side(v: number | null | undefined): string { return sideAmount(v); }

  private fail(e: unknown): void {
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The hero figure: the closing balance of every partner the filters match. */
  protected heroFigure = computed(() => { const t = this.totals(); return t ? this.money(t.closing) : '—'; });
  /** Grey part of the hero figure: how much of it is overdue. */
  protected heroTrailing = computed(() => {
    const t = this.totals();
    return t && t.overdue > 0 ? ' · ' + this.i18n.t('nx.tdoc.bal.overdueOf', { amount: this.money(t.overdue) }) : '';
  });

  /** Customer / supplier switch: the two routes of this page, each shown when its guard (LEDGER_READ) would let the user in. */
  protected sides = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    const all: (SegOption & { authority: string })[] = [
      { value: 'CUSTOMER', label: this.i18n.t('nx.pill.customers'), authority: 'LEDGER_READ' },
      { value: 'SUPPLIER', label: this.i18n.t('nx.pill.suppliers'), authority: 'LEDGER_READ' },
    ];
    return all.filter(o => o.value === this.type || this.state.hasAuthority(o.authority)).map(({ value, label }) => ({ value, label }));
  });
  protected switchSide(side: string): void {
    if (side !== this.type) void this.router.navigate([side === 'SUPPLIER' ? '/payables/balances' : '/receivables/balances']);
  }

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'balances.open': async name => {
      // The partner may be on another page of the list, or hidden by "only open": the name becomes the search.
      const said = String(name ?? '');
      await voiceLoaded(this.rows, 2000);
      let hit: PartnerBalance | null = null;
      try { hit = voicePick(this.rows(), r => r.partnerName, said); } catch { /* searched below */ }
      if (!hit) {
        this.search.set(said);
        this.filter.update(f => ({ ...f, search: said, onlyOpen: false }));
        this.page.set(0);
        this.rows.set([]);
        this.load();
        for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
        hit = voicePick(this.rows(), r => r.partnerName, said);
      }
      this.open(hit);
    },
    'balances.search': q => { const said = String(q ?? ''); this.search.set(said); this.setFilter({ search: said.trim() || null }); },
    'balances.onlyOpen': on => this.setFilter({ onlyOpen: on !== false }),
    'balances.period': when => this.setFilter(voiceDays(when)),
    'balances.export': () => this.exportXlsx(),
  }));
}
