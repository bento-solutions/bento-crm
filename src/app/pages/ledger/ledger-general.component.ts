import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import {
  CostCenter, GeneralLedger, GeneralLedgerFilter, LedgerAccount, LedgerApi,
} from '../../services/domains/ledger.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { csvAmount, defaultPeriod, downloadCsv, isoDate } from '../../shared/ledger.util';
import { LedgerPickerComponent, PickerOption } from './ledger-picker.component';
import { balanceText, errorDetail, sideAmount } from './ledger-labels';
import { DimensionChipsComponent } from '../../shared/dimension-chips.component';
import { DimensionKey } from '../../services/domains/dimensions';
import { DimensionsStore } from '../../services/domains/dimensions.store';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { VoicePeriod, normalize } from '../../voice/voice-parser';

/**
 * General Ledger → General ledger (grand livre): for each account with activity, its opening
 * balance, the period's lines with a running balance, the totals and the closing balance.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-general',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent, LedgerPickerComponent, DimensionChipsComponent],
  template: `
    <section class="card px-5 py-4">
      <div class="grid grid-cols-2 gap-2 min-[768px]:grid-cols-4 min-[1280px]:grid-cols-6">
        <label class="min-w-0"><span class="field-label">{{ 'ledger.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().from ?? ''" (ngModelChange)="setFilter({ from: $event || null })" /></label>
        <label class="min-w-0"><span class="field-label">{{ 'ledger.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().to ?? ''" (ngModelChange)="setFilter({ to: $event || null })" /></label>
        <div class="col-span-2 min-w-0"><span class="field-label">{{ 'ledger.account' | translate }}</span>
          <app-ledger-picker [items]="accountOptions()" [value]="filter().accountId ?? null" (valueChange)="setFilter({ accountId: $event })"
                             [allowClear]="true" [clearLabel]="'ledger.allAccounts' | translate" [placeholder]="'ledger.allAccounts' | translate"
                             [emptyLabel]="'ledger.noMatch' | translate" [ariaLabel]="'ledger.account' | translate" /></div>
        <label class="min-w-0"><span class="field-label">{{ 'ledger.gl.accountFrom' | translate }}</span>
          <input class="field num" inputmode="numeric" maxlength="10" [disabled]="!!filter().accountId" [ngModel]="rangeFrom()"
                 (ngModelChange)="rangeFrom.set($event)" (keyup.enter)="applyRange()" (blur)="applyRange()" placeholder="6" /></label>
        <label class="min-w-0"><span class="field-label">{{ 'ledger.gl.accountTo' | translate }}</span>
          <input class="field num" inputmode="numeric" maxlength="10" [disabled]="!!filter().accountId" [ngModel]="rangeTo()"
                 (ngModelChange)="rangeTo.set($event)" (keyup.enter)="applyRange()" (blur)="applyRange()" placeholder="7" /></label>
        <div class="col-span-2 min-w-0 min-[768px]:col-span-1 min-[1280px]:col-span-2"><span class="field-label">{{ 'ledger.partner' | translate }}</span>
          <app-ledger-picker [items]="partnerOptions()" [value]="filter().partnerId ?? null" (valueChange)="setFilter({ partnerId: $event })"
                             [allowClear]="true" [clearLabel]="'ledger.allPartners' | translate" [placeholder]="'ledger.allPartners' | translate"
                             [emptyLabel]="'ledger.noMatch' | translate" [ariaLabel]="'ledger.partner' | translate" /></div>
        <label class="col-span-2 min-w-0 min-[768px]:col-span-1"><span class="field-label">{{ 'ledger.costCenter' | translate }}</span>
          <select class="field" [ngModel]="filter().costCenterId ?? null" (ngModelChange)="setFilter({ costCenterId: $event })">
            <option [ngValue]="null">{{ 'ledger.allCostCenters' | translate }}</option>
            @for (c of costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
          </select></label>
        @for (d of dimensionFilters; track d.key) {
          <div class="col-span-2 min-w-0 min-[768px]:col-span-1"><span class="field-label">{{ d.label | translate }}</span>
            <app-ledger-picker [items]="dimensionOptions(d.key)" [value]="filter()[d.key] ?? null" (valueChange)="setDimension(d.key, $event)"
                               [allowClear]="true" [clearLabel]="'dimensions.all' | translate" [placeholder]="'dimensions.all' | translate"
                               [emptyLabel]="'ledger.noMatch' | translate" [ariaLabel]="d.label | translate" /></div>
        }
      </div>
      <div class="mt-3 flex flex-wrap justify-end gap-1">
        <button type="button" class="btn btn-ghost btn-sm" (click)="resetFilter()">{{ 'ledger.reset' | translate }}</button>
        <button type="button" class="btn btn-white btn-sm" [disabled]="!blocks().length" (click)="exportCsv()"><app-icon name="download" [size]="16" />{{ 'ledger.exportCsv' | translate }}</button>
      </div>
    </section>

    @for (a of blocks(); track a.accountId) {
      <section class="card px-3 pb-3 pt-4">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-2 pb-2">
          <h3 class="card-title"><span class="num">{{ a.code }}</span> · {{ a.name }}</h3>
          <span class="ms-auto text-[12px] text-secondary">{{ 'ledger.gl.closing' | translate }} <span class="num font-medium text-black">{{ balance(a.closingBalance) }}</span></span>
        </div>
        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'ledger.date' | translate }}</th>
              <th>{{ 'ledger.entries.number' | translate }}</th>
              <th>{{ 'ledger.journalShort' | translate }}</th>
              <th>{{ 'ledger.label' | translate }}</th>
              <th class="text-end">{{ 'ledger.debit' | translate }}</th>
              <th class="text-end">{{ 'ledger.credit' | translate }}</th>
              <th class="text-end">{{ 'ledger.balance' | translate }}</th>
            </tr></thead>
            <tbody>
              <tr>
                <td class="t-muted num whitespace-nowrap bg-tile">{{ date(report()?.from) }}</td>
                <td colspan="3" class="bg-tile text-secondary">{{ 'ledger.gl.opening' | translate }}</td>
                <td class="bg-tile"></td><td class="bg-tile"></td>
                <td class="t-num whitespace-nowrap bg-tile">{{ balance(a.openingBalance) }}</td>
              </tr>
              @for (l of a.lines ?? []; track $index) {
                <tr>
                  <td class="t-muted num whitespace-nowrap">{{ date(l.entryDate) }}</td>
                  <td class="whitespace-nowrap"><button type="button" class="num border-0 bg-transparent p-0 font-medium hover:underline" (click)="openEntry.emit(l.entryId)">{{ l.entryNumber }}</button></td>
                  <td class="whitespace-nowrap"><span class="chip chip-white">{{ l.journalCode }}</span></td>
                  <td class="min-w-48">
                    <div>{{ l.label || '—' }}</div>
                    @if (l.partnerName || l.costCenterCode) {
                      <div class="text-[12px] text-secondary">{{ l.partnerName }}@if (l.partnerName && l.costCenterCode) { · }@if (l.costCenterCode) { {{ 'ledger.costCenterShort' | translate }} {{ l.costCenterCode }} }</div>
                    }
                    <app-dimension-chips class="mt-1" [value]="l.dims" [all]="true" />
                  </td>
                  <td class="t-num whitespace-nowrap">{{ side(l.debit) }}</td>
                  <td class="t-num whitespace-nowrap">{{ side(l.credit) }}</td>
                  <td class="t-num whitespace-nowrap">{{ balance(l.balance) }}</td>
                </tr>
              }
              <tr>
                <td colspan="4" class="bg-tile font-medium">{{ 'ledger.gl.totals' | translate }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(a.totalDebit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(a.totalCredit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ balance(a.closingBalance) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    } @empty {
      <section class="card px-5 py-4">
        <app-empty-state icon="menu_book" [title]="(loading() ? 'ledger.loading' : 'ledger.gl.emptyTitle') | translate"
                         [text]="loading() ? '' : ('ledger.gl.emptyText' | translate)" />
      </section>
    }
  `,
})
export class LedgerGeneralComponent implements OnInit {
  private api = inject(LedgerApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private dims = inject(DimensionsStore);

  readonly dimensionFilters: { key: DimensionKey; label: string }[] = [
    { key: 'missionId', label: 'dimensions.mission' },
    { key: 'dealId', label: 'dimensions.deal' },
    { key: 'customerId', label: 'dimensions.customer' },
    { key: 'vendorId', label: 'dimensions.vendor' },
  ];

  /** An entry number was clicked: the page opens it in the Journal entries tab. */
  openEntry = output<string>();
  /** Filters to open with, over the default period (e.g. an account range from the financial statements). */
  preset = input<Partial<GeneralLedgerFilter> | null>(null);

  filter = signal<GeneralLedgerFilter>({ ...defaultPeriod() });
  rangeFrom = signal('');
  rangeTo = signal('');
  accounts = signal<LedgerAccount[]>([]);
  costCenters = signal<CostCenter[]>([]);
  report = signal<GeneralLedger | null>(null);
  loading = signal(true);

  blocks = computed(() => this.report()?.accounts ?? []);
  accountOptions = computed<PickerOption[]>(() => this.accounts().map(a => ({ id: a.id, code: a.code, label: a.name })));
  partnerOptions = computed<PickerOption[]>(() =>
    this.state.partners().map(p => ({ id: p.id, label: p.name, hint: p.type })).sort((a, b) => a.label.localeCompare(b.label)));

  ngOnInit(): void {
    this.state.loadPartners();
    this.dims.ensure();
    this.api.accounts(true).subscribe({ next: a => this.accounts.set(a ?? []), error: e => this.fail(e) });
    this.api.costCenters(true).subscribe({ next: c => this.costCenters.set(c ?? []), error: () => { /* the filter stays empty */ } });
    const p = this.preset();
    if (p) {
      this.filter.update(f => ({ ...f, ...p }));
      this.rangeFrom.set(p.accountFrom ?? '');
      this.rangeTo.set(p.accountTo ?? '');
    }
    this.ready = true;
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const f = this.filter();
    // One account wins over a code range.
    const q: GeneralLedgerFilter = f.accountId ? { ...f, accountFrom: null, accountTo: null } : f;
    this.api.generalLedger(q).subscribe({
      next: r => { this.report.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setFilter(patch: Partial<GeneralLedgerFilter>): void {
    this.filter.update(f => ({ ...f, ...patch }));
    this.load();
  }

  dimensionOptions(key: DimensionKey): PickerOption[] {
    switch (key) {
      case 'missionId': return this.dims.missionOptions();
      case 'dealId': return this.dims.dealOptions();
      case 'customerId': return this.dims.customerOptions();
      default: return this.dims.vendorOptions();
    }
  }

  setDimension(key: DimensionKey, id: string | null): void {
    this.setFilter({ [key]: id } as Partial<GeneralLedgerFilter>);
  }

  applyRange(): void {
    const from = this.rangeFrom().trim() || null;
    const to = this.rangeTo().trim() || null;
    const f = this.filter();
    if (from !== (f.accountFrom ?? null) || to !== (f.accountTo ?? null)) this.setFilter({ accountFrom: from, accountTo: to });
  }

  resetFilter(): void {
    this.filter.set({ ...defaultPeriod() });
    this.rangeFrom.set('');
    this.rangeTo.set('');
    this.load();
  }

  exportCsv(): void {
    const r = this.report();
    if (!r) return;
    const t = (k: string) => this.i18n.t(k);
    const rows: unknown[][] = [[
      t('ledger.code'), t('ledger.accounts.name'), t('ledger.date'), t('ledger.entries.number'), t('ledger.journalShort'),
      t('ledger.label'), t('ledger.partner'), t('ledger.costCenter'),
      t('dimensions.mission'), t('dimensions.deal'), t('dimensions.customer'), t('dimensions.vendor'),
      t('ledger.debit'), t('ledger.credit'), t('ledger.balance'),
    ]];
    for (const a of r.accounts ?? []) {
      rows.push([a.code, a.name, r.from, '', '', t('ledger.gl.opening'), '', '', '', '', '', '', '', '', csvAmount(a.openingBalance)]);
      for (const l of a.lines ?? []) {
        const d = l.dims ?? {};
        rows.push([a.code, a.name, l.entryDate, l.entryNumber, l.journalCode, l.label ?? '', l.partnerName ?? '', l.costCenterCode ?? '',
          this.dims.missionLabel(d) ?? '', this.dims.dealLabel(d) ?? '', this.dims.customerLabel(d) ?? '', this.dims.vendorLabel(d) ?? '',
          csvAmount(l.debit), csvAmount(l.credit), csvAmount(l.balance)]);
      }
      rows.push([a.code, a.name, r.to, '', '', t('ledger.gl.totals'), '', '', '', '', '', '', csvAmount(a.totalDebit), csvAmount(a.totalCredit), csvAmount(a.closingBalance)]);
    }
    downloadCsv(`grand-livre_${r.from}_${r.to}.csv`, rows);
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  side(v: number | null | undefined): string { return sideAmount(v); }
  balance(v: number | null | undefined): string { return balanceText(this.i18n, v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private ready = false;

  /**
   * "Show the general ledger for last month" (voice navigation) opens the tab with ?from= and ?to= alone.
   * With ?accountFrom= or ?accountTo= the page's preset carries the period, as in bento-crm.
   */
  private urlPeriod = '';
  private periodFromUrl = inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
    if (params.get('accountFrom') || params.get('accountTo')) return;
    const day = (v: string | null): string => {
      if (!v) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? '' : isoDate(d);
    };
    const from = day(params.get('from')), to = day(params.get('to'));
    const key = `${from}|${to}`;
    if ((!from && !to) || key === this.urlPeriod) return;
    this.urlPeriod = key;
    this.filter.update(f => ({ ...f, ...(from ? { from } : {}), ...(to ? { to } : {}) }));
    if (this.ready) this.load();
  });

  // Voice commands of this tab (voice/commands/ledger.commands.ts) act through these.
  private async waitFor(done: () => boolean): Promise<void> {
    for (let waited = 0; !done() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** One account by its spoken code or name, optionally over a period. */
    'ledger.gl.account': async (account, when) => {
      await this.waitFor(() => this.accounts().length > 0);
      const code = normalize(String(account)).replace(/\s/g, '');
      const hit = this.accounts().find(a => a.code === code) ?? this.pick(this.accounts(), a => a.name, account);
      const p = when as VoicePeriod | undefined;
      this.setFilter({ accountId: hit.id, ...(p ? { from: isoDate(p.from), to: isoDate(p.to) } : {}) });
    },
    'ledger.gl.range': (from, to) => {
      const digits = (v: unknown): string => String(v ?? '').replace(/\D/g, '').slice(0, 10);
      this.rangeFrom.set(digits(from));
      this.rangeTo.set(digits(to));
      this.setFilter({ accountId: null, accountFrom: this.rangeFrom() || null, accountTo: this.rangeTo() || null });
    },
    'ledger.gl.partner': async name => {
      await this.waitFor(() => this.partnerOptions().length > 0);
      this.setFilter({ partnerId: this.pick(this.partnerOptions(), p => p.label, name).id });
    },
    'ledger.gl.costCenter': async name => {
      await this.waitFor(() => this.costCenters().length > 0);
      const wanted = normalize(String(name));
      const hit = this.costCenters().find(c => normalize(c.code) === wanted) ?? this.pick(this.costCenters(), c => c.name, name);
      this.setFilter({ costCenterId: hit.id });
    },
    'ledger.gl.reset': () => this.resetFilter(),
    'ledger.gl.export': async () => {
      await this.waitFor(() => !this.loading());
      if (!this.blocks().length) throw new VoiceError('nx.tgl.voice.nothingToExport');
      this.exportCsv();
    },
  }));
}
