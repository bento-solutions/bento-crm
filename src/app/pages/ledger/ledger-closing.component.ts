import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { BankApi } from '../../services/domains/bank.service';
import { LedgerApi } from '../../services/domains/ledger.service';
import { AssetsApi } from '../../services/domains/assets.service';
import {
  ClosingApi, FiscalYear, LedgerSettings, StockChange, VatPeriod, VatRegime, isoDay, lastMonthEnd, vatPeriodOf,
} from '../../services/domains/closing.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from './ledger-labels';
import { LedgerExportDialogComponent } from './ledger-export-dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import type { VoicePeriod } from '../../voice/voice-parser';

/** done: the step is posted for the date; todo: it is not; na: nothing to do; unknown: it could not be read; none: no status (the export). */
type ItemStatus = 'done' | 'todo' | 'na' | 'unknown' | 'none';
type ItemKey = 'bank' | 'depreciation' | 'stock' | 'cutoff' | 'vat' | 'export';

interface CheckItem {
  key: ItemKey;
  icon: string;
  status: ItemStatus;
  /** A count or amount shown next to the status. */
  detail?: string;
}

const ITEM_ICONS: Record<ItemKey, string> = {
  bank: 'fact_check', depreciation: 'trending_down', stock: 'inventory_2', cutoff: 'content_cut', vat: 'percent', export: 'ios_share',
};

/**
 * General Ledger → Closing: the ledger settings (lock date, VAT regime and period), a checklist of
 * the optional closing steps for a chosen date (each with its own button), the stock change of the
 * periodic method, and year-end close and reopen.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-closing',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent, LedgerExportDialogComponent],
  template: `
    <!-- Settings -->
    <section class="card px-5 py-4">
      <h3 class="card-title">{{ 'ledger.closing.settings' | translate }}</h3>
      <p class="card-desc">{{ 'ledger.closing.settingsHint' | translate }}</p>
      <fieldset class="m-0 mt-3 grid min-w-0 grid-cols-1 items-end gap-3 border-0 p-0 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4" [disabled]="!canClose() || busy()">
        <label class="block"><span class="field-label">{{ 'ledger.closing.lockDate' | translate }}</span>
          <input type="date" class="field num" [ngModel]="lockDate()" (ngModelChange)="lockDate.set($event)" /></label>
        <label class="block"><span class="field-label">{{ 'ledger.closing.vatRegime' | translate }}</span>
          <select class="field" [ngModel]="vatRegime()" (ngModelChange)="vatRegime.set($event)">
            @for (r of regimes; track r) { <option [value]="r">{{ ('ledger.closing.regime.' + r) | translate }}</option> }
          </select></label>
        <label class="block"><span class="field-label">{{ 'ledger.closing.vatPeriod' | translate }}</span>
          <select class="field" [ngModel]="vatPeriod()" (ngModelChange)="vatPeriod.set($event)">
            @for (p of periods; track p) { <option [value]="p">{{ ('ledger.closing.period.' + p) | translate }}</option> }
          </select></label>
        @if (canClose()) {
          <div class="flex gap-1">
            <button type="button" class="btn btn-black" [disabled]="busy() || !settingsDirty()" (click)="saveSettings()">{{ 'ledger.closing.save' | translate }}</button>
            @if (settings()?.lockDate) {
              <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="lockDate.set(''); saveSettings()">{{ 'ledger.closing.unlock' | translate }}</button>
            }
          </div>
        }
      </fieldset>
      <p class="mt-3 flex items-center gap-1.5 text-[12px] text-secondary">
        <app-icon [name]="settings()?.lockDate ? 'lock' : 'lock_open'" [size]="14" />
        @if (settings()?.lockDate) { {{ 'ledger.closing.lockedUntil' | translate: { date: date(settings()?.lockDate) } }} }
        @else { {{ 'ledger.closing.noLock' | translate }} }
      </p>
    </section>

    <!-- Checklist -->
    <section class="card px-3 pb-3 pt-4">
      <div class="flex flex-wrap items-end gap-3 px-2 pb-3">
        <div class="me-auto min-w-0">
          <h3 class="card-title">{{ 'ledger.closing.checklist' | translate }}</h3>
          <p class="card-desc">{{ 'ledger.closing.checklistHint' | translate }}</p>
        </div>
        <label class="w-full min-w-0 min-[640px]:w-48"><span class="field-label">{{ 'ledger.closing.date' | translate }}</span>
          <input type="date" class="field num" [ngModel]="checkDate()" (ngModelChange)="setDate($event)" /></label>
      </div>
      <ul class="m-0 list-none p-0">
        @for (it of items(); track it.key) {
          <li class="arow flex-wrap items-center">
            <span class="arow-icon bg-white"><app-icon [name]="it.icon" [size]="18" /></span>
            <div class="min-w-0 flex-1">
              <div class="arow-title">{{ ('ledger.closing.item.' + it.key) | translate }}</div>
              <div class="arow-sub">{{ ('ledger.closing.itemHint.' + it.key) | translate }}@if (it.detail) { · <span class="num">{{ it.detail }}</span> }</div>
            </div>
            @if (it.status !== 'none') {
              <span class="chip" [class]="statusChip(it.status)">{{ ('ledger.closing.status.' + it.status) | translate }}</span>
            }
            @switch (it.key) {
              @case ('bank') {
                <a class="btn btn-white btn-sm" routerLink="/bank" [queryParams]="{ tab: 'journal' }">{{ 'ledger.closing.openBankJournal' | translate }}</a>
              }
              @case ('depreciation') {
                @if (canWrite()) {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="runDepreciation()">{{ 'ledger.closing.runDepreciation' | translate }}</button>
                }
              }
              @case ('stock') {
                @if (canClose() && !stock()?.entryId) {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !stock()" (click)="postStock()">{{ 'ledger.closing.postStock' | translate }}</button>
                }
              }
              @case ('cutoff') {
                <button type="button" class="btn btn-white btn-sm" (click)="openTab('cutoff')">{{ 'ledger.closing.openCutoff' | translate }}</button>
              }
              @case ('vat') {
                <button type="button" class="btn btn-white btn-sm" (click)="openTab('vat')">{{ 'ledger.closing.openVat' | translate }}</button>
              }
              @case ('export') {
                <button type="button" class="btn btn-white btn-sm" (click)="exportOpen.set(true)">{{ 'ledger.export.button' | translate }}</button>
              }
            }
          </li>
        }
      </ul>
    </section>

    <!-- Stock change -->
    <section class="card px-5 py-4">
      <h3 class="card-title">{{ 'ledger.closing.stockTitle' | translate }}</h3>
      <p class="card-desc">{{ 'ledger.closing.stockHint' | translate: { date: date(checkDate()) } }}</p>
      @if (stock(); as s) {
        <div class="mt-3 grid grid-cols-1 items-end gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
          <div><div class="text-[12px] text-secondary">{{ 'ledger.closing.stockOpening' | translate }}</div><div class="num text-[20px] font-semibold">{{ money(s.opening) }}</div></div>
          <div><div class="text-[12px] text-secondary">{{ 'ledger.closing.stockClosing' | translate }}</div><div class="num text-[20px] font-semibold">{{ money(s.closing) }}</div></div>
          <div><div class="text-[12px] text-secondary">{{ 'ledger.closing.stockChange' | translate }}</div>
            <div class="num text-[20px] font-semibold" [class]="s.change > 0 ? 'text-conf-high' : s.change < 0 ? 'text-danger' : ''">{{ money(s.change) }}</div>
            <div class="text-[12px] text-secondary">{{ (s.change >= 0 ? 'ledger.closing.stockIncrease' : 'ledger.closing.stockDecrease') | translate }}</div></div>
          <div class="flex flex-wrap justify-end gap-1">
            @if (s.entryId) {
              <a class="btn btn-ghost btn-sm" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: s.entryId }"><app-icon name="menu_book" [size]="16" />{{ 'ledger.viewEntry' | translate }}</a>
              @if (canClose()) {
                <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="deleteStock()"><app-icon name="undo" [size]="16" />{{ 'ledger.closing.cancelPosting' | translate }}</button>
              }
            } @else if (canClose()) {
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="postStock()">{{ 'ledger.closing.postStock' | translate }}</button>
            }
          </div>
        </div>
      } @else {
        <p class="mt-3 text-[13px] text-secondary">{{ 'ledger.closing.stockUnavailable' | translate }}</p>
      }
    </section>

    <!-- Year-end -->
    <section class="card px-3 pb-4 pt-4">
      <div class="px-2 pb-3">
        <h3 class="card-title">{{ 'ledger.closing.yearEnd' | translate }}</h3>
        <p class="card-desc">{{ 'ledger.closing.yearEndHint' | translate }}</p>
      </div>
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.closing.year' | translate }}</th>
            <th>{{ 'ledger.closing.yearStatus' | translate }}</th>
            <th>{{ 'ledger.closing.closedAt' | translate }}</th>
            <th>{{ 'ledger.closing.entries' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (y of years(); track y.year) {
              <tr>
                <td class="num font-medium">{{ y.year }}</td>
                <td><span class="chip" [class]="y.status === 'CLOSED' ? 'chip-pos' : 'chip-neutral'">{{ ('ledger.closing.yearStatusName.' + y.status) | translate }}</span></td>
                <td class="t-muted num whitespace-nowrap">{{ date(y.closedAt) }}</td>
                <td class="whitespace-nowrap">
                  @if (y.resultEntryId) { <a class="me-3 font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: y.resultEntryId }">{{ 'ledger.closing.resultEntry' | translate }}</a> }
                  @if (y.openingEntryId) { <a class="font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: y.openingEntryId }">{{ 'ledger.closing.openingEntry' | translate }}</a> }
                  @if (!y.resultEntryId && !y.openingEntryId) { <span class="text-secondary">—</span> }
                </td>
                <td class="whitespace-nowrap text-end">
                  @if (canClose()) {
                    @if (y.status === 'CLOSED') {
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="reopenYear(y)"><app-icon name="lock_open" [size]="16" />{{ 'ledger.closing.reopen' | translate }}</button>
                    } @else {
                      <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="closeYear(y)"><app-icon name="lock" [size]="16" />{{ 'ledger.closing.close' | translate }}</button>
                    }
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (exportOpen()) { <app-ledger-export-dialog [date]="checkDate()" (closed)="exportOpen.set(false)" /> }
  `,
})
export class LedgerClosingComponent implements OnInit {
  private api = inject(ClosingApi);
  private ledger = inject(LedgerApi);
  private bank = inject(BankApi);
  private assets = inject(AssetsApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private router = inject(Router);

  readonly regimes: VatRegime[] = ['ENCAISSEMENT', 'DEBIT'];
  readonly periods: VatPeriod[] = ['MONTHLY', 'QUARTERLY'];

  settings = signal<LedgerSettings | null>(null);
  lockDate = signal('');
  vatRegime = signal<VatRegime>('ENCAISSEMENT');
  vatPeriod = signal<VatPeriod>('MONTHLY');

  checkDate = signal(lastMonthEnd());
  items = signal<CheckItem[]>([]);
  stock = signal<StockChange | null>(null);
  years = signal<FiscalYear[]>([]);
  busy = signal(false);
  exportOpen = signal(false);

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }
  canClose(): boolean { return this.state.hasAuthority('LEDGER_CLOSE'); }

  settingsDirty(): boolean {
    const s = this.settings();
    return !s || (s.lockDate ?? '') !== this.lockDate() || s.vatRegime !== this.vatRegime() || s.vatPeriod !== this.vatPeriod();
  }

  ngOnInit(): void {
    this.api.settings().subscribe({
      next: s => { this.applySettings(s); this.settingsRead.set(true); this.loadChecklist(); },
      error: e => { this.fail(e); this.settingsRead.set(true); this.loadChecklist(); },
    });
    this.loadYears();
  }

  private applySettings(s: LedgerSettings | null): void {
    this.settings.set(s);
    this.lockDate.set(s?.lockDate ?? '');
    this.vatRegime.set(s?.vatRegime ?? 'ENCAISSEMENT');
    this.vatPeriod.set(s?.vatPeriod ?? 'MONTHLY');
  }

  saveSettings(): void {
    this.busy.set(true);
    this.api.updateSettings({ lockDate: this.lockDate() || null, vatRegime: this.vatRegime(), vatPeriod: this.vatPeriod() }).subscribe({
      next: s => {
        this.busy.set(false);
        this.applySettings(s);
        this.toast.show(this.i18n.t('ledger.closing.saved'), { type: 'success' });
        this.loadChecklist();
      },
      error: e => this.fail(e),
    });
  }

  setDate(d: string): void {
    if (!d) return;
    this.checkDate.set(d);
    this.loadChecklist();
  }

  /** Reads each step's state for the date; a step that cannot be read shows "unknown". */
  loadChecklist(): void {
    const date = this.checkDate();
    const monthStart = date.slice(0, 8) + '01';
    const period = vatPeriodOf(date, this.settings()?.vatPeriod ?? 'MONTHLY');
    const safe = <T>(o: Observable<T>) => o.pipe(catchError(() => of(null)));
    this.checking.update(n => n + 1);

    const bank$: Observable<number | null> = this.state.hasAuthority('PAYMENTS_READ')
      ? this.bank.accounts().pipe(
          switchMap(list => {
            const active = (list ?? []).filter(a => a.active !== false);
            return active.length
              ? forkJoin(active.map(a => this.bank.journal({ bankAccountId: a.id, status: 'TO_VALIDATE', to: date }, 0, 1)
                  .pipe(map(p => p?.total_elements ?? (p?.content ?? []).length))))
              : of([] as number[]);
          }),
          map(ns => ns.reduce((s, x) => s + x, 0)),
          catchError(() => of(null)),
        )
      : of(null);

    forkJoin({
      bank: bank$,
      depreciation: safe(this.ledger.entries({ sourceType: 'DEPRECIATION', from: monthStart, to: date }, 0, 1)),
      activeAssets: safe(this.assets.list().pipe(map(l => (l ?? []).filter(a => a.status === 'ACTIVE').length))),
      stock: safe(this.api.stockChange(date)),
      cutoff: safe(this.api.cutoff(date)),
      vat: safe(this.api.vat(period.from, period.to)),
    }).subscribe(r => {
      this.checking.update(n => n - 1);
      this.stock.set(r.stock);
      const depPosted = (r.depreciation?.total_elements ?? (r.depreciation?.content ?? []).length) > 0;
      const items: CheckItem[] = [
        { key: 'bank', icon: ITEM_ICONS.bank,
          status: r.bank === null ? 'unknown' : r.bank === 0 ? 'done' : 'todo',
          detail: r.bank ? this.i18n.t('ledger.closing.linesToValidate', { n: r.bank }) : undefined },
        { key: 'depreciation', icon: ITEM_ICONS.depreciation,
          status: r.depreciation === null ? 'unknown' : depPosted ? 'done' : r.activeAssets === 0 ? 'na' : 'todo' },
        { key: 'stock', icon: ITEM_ICONS.stock,
          status: r.stock === null ? 'unknown' : r.stock.entryId ? 'done' : 'todo',
          detail: r.stock ? this.money(r.stock.change) : undefined },
        { key: 'cutoff', icon: ITEM_ICONS.cutoff,
          status: r.cutoff === null ? 'unknown' : r.cutoff?.entryId ? 'done' : 'todo' },
        { key: 'vat', icon: ITEM_ICONS.vat,
          status: r.vat === null ? 'unknown' : r.vat.settlementEntryId ? 'done' : 'todo',
          detail: `${this.date(period.from)} – ${this.date(period.to)}` },
        // The last step: hand the period over to the accountant (no status: Bento cannot tell).
        { key: 'export', icon: ITEM_ICONS.export, status: 'none' },
      ];
      this.items.set(items);
    });
  }

  async runDepreciation(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('assets.depreciateTitle'),
      message: this.i18n.t('assets.depreciateText', { date: this.date(this.checkDate()) }),
      confirmLabel: this.i18n.t('assets.depreciate'),
    });
    if (!ok) return;
    this.busy.set(true);
    this.assets.depreciate(this.checkDate()).subscribe({
      next: r => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('assets.depreciated', { months: r?.months ?? 0, entries: r?.entries ?? 0, total: this.money(r?.total) }), { type: 'success' });
        this.loadChecklist();
      },
      error: e => this.fail(e),
    });
  }

  postStock(): void {
    this.busy.set(true);
    this.api.postStockChange(this.checkDate()).subscribe({
      next: () => { this.busy.set(false); this.toast.show(this.i18n.t('ledger.closing.stockPosted'), { type: 'success' }); this.loadChecklist(); },
      error: e => this.fail(e),
    });
  }

  async deleteStock(): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('ledger.closing.cancelStockTitle'), message: this.i18n.t('ledger.closing.reverseText'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.deleteStockChange(this.checkDate()).subscribe({
      next: () => { this.busy.set(false); this.loadChecklist(); },
      error: e => this.fail(e),
    });
  }

  openTab(tab: 'cutoff' | 'vat'): void {
    this.router.navigate(['/ledger'], { queryParams: { tab, date: this.checkDate() } });
  }

  loadYears(): void {
    this.api.years().subscribe({
      next: list => {
        const rows = [...(list ?? [])];
        // The current and previous years are always offered, so the first close is one click.
        const now = new Date().getFullYear();
        for (const y of [now, now - 1]) {
          if (!rows.some(r => r.year === y)) rows.push({ year: y, status: 'OPEN' });
        }
        this.years.set(rows.sort((a, b) => b.year - a.year));
        this.yearsRead.set(true);
      },
      error: e => { this.yearsRead.set(true); this.fail(e); },
    });
  }

  async closeYear(y: FiscalYear): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.closing.closeTitle', { year: y.year }),
      message: this.i18n.t('ledger.closing.closeText', { year: y.year, next: y.year + 1 }),
      confirmLabel: this.i18n.t('ledger.closing.close'),
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.closeYear(y.year).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('ledger.closing.closed', { year: y.year }), { type: 'success' });
        this.loadYears();
        this.api.settings().subscribe({ next: s => this.applySettings(s), error: () => undefined });
      },
      error: e => this.fail(e),
    });
  }

  async reopenYear(y: FiscalYear): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.closing.reopenTitle', { year: y.year }),
      message: this.i18n.t('ledger.closing.reopenText'),
      confirmLabel: this.i18n.t('ledger.closing.reopen'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.reopenYear(y.year).subscribe({
      next: () => { this.busy.set(false); this.toast.show(this.i18n.t('ledger.closing.reopened', { year: y.year }), { type: 'success' }); this.loadYears(); },
      error: e => this.fail(e),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return iso ? shortDate(iso) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.closing.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** done → green, todo → amber, not applicable / unknown → neutral. */
  statusChip(s: ItemStatus): string {
    return s === 'done' ? 'chip-pos' : s === 'todo' ? 'chip-neutral text-conf-mid' : 'chip-neutral';
  }

  private settingsRead = signal(false);
  private yearsRead = signal(false);
  /** Checklist reads in flight. */
  private checking = signal(0);
  private async wait(pending: () => boolean): Promise<void> {
    for (let waited = 0; pending() && waited < 6000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** Settings read, checklist read, nothing being saved. */
  private settled(): Promise<void> {
    return this.wait(() => !this.settingsRead() || this.checking() > 0 || this.busy());
  }
  private mayClose(): void {
    if (!this.canClose()) throw new VoiceError('nx.tgc.voice.readOnly');
  }
  private async year(spoken: unknown): Promise<FiscalYear> {
    await this.wait(() => !this.yearsRead() || this.busy());
    const y = this.years().find(r => r.year === Number(spoken));
    if (!y) throw new VoiceError('nx.tgc.voice.noYear', { year: String(spoken) });
    return y;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Lock the books until the closing date" / "… until the end of last month". */
    'ledgerClose.closing.lock': async target => {
      await this.settled();
      this.mayClose();
      this.lockDate.set(target === 'lastMonth' ? lastMonthEnd() : this.checkDate());
      if (this.settingsDirty()) this.saveSettings();
    },
    'ledgerClose.closing.unlock': async () => {
      await this.settled();
      this.mayClose();
      if (!this.settings()?.lockDate) throw new VoiceError('nx.tgc.voice.notLocked');
      this.lockDate.set('');
      this.saveSettings();
    },
    'ledgerClose.closing.regime': async regime => {
      await this.settled();
      this.mayClose();
      this.vatRegime.set(regime === 'DEBIT' ? 'DEBIT' : 'ENCAISSEMENT');
      if (this.settingsDirty()) this.saveSettings();
    },
    'ledgerClose.closing.vatPeriod': async period => {
      await this.settled();
      this.mayClose();
      this.vatPeriod.set(period === 'QUARTERLY' ? 'QUARTERLY' : 'MONTHLY');
      if (this.settingsDirty()) this.saveSettings();
    },
    /** "Closing checklist for last month": the closing date becomes the period's last day. */
    'ledgerClose.closing.date': async when => {
      await this.wait(() => !this.settingsRead());
      const p = when as VoicePeriod;
      const end = new Date(p.to);
      // A period that ends at midnight ends the day before ("last month" stops on the 1st at 00:00).
      if (end.getHours() + end.getMinutes() + end.getSeconds() + end.getMilliseconds() === 0 && end > p.from) end.setDate(end.getDate() - 1);
      this.setDate(isoDay(end));
    },
    'ledgerClose.closing.step': async key => {
      await this.settled();
      switch (key) {
        case 'bank': await this.router.navigate(['/bank'], { queryParams: { tab: 'journal' } }); break;
        case 'depreciation':
          if (!this.canWrite()) throw new VoiceError('nx.tgc.voice.readOnly');
          await this.runDepreciation();
          break;
        case 'stock':
          this.mayClose();
          if (!this.stock()) throw new VoiceError('nx.tgc.voice.noStock');
          if (this.stock()?.entryId) throw new VoiceError('nx.tgc.voice.stockPosted');
          this.postStock();
          break;
        case 'cutoff': this.openTab('cutoff'); break;
        case 'vat': this.openTab('vat'); break;
        default: this.exportOpen.set(true);
      }
    },
    'ledgerClose.closing.cancelStock': async () => {
      await this.settled();
      this.mayClose();
      if (!this.stock()?.entryId) throw new VoiceError('nx.tgc.voice.stockNotPosted');
      await this.deleteStock();
    },
    'ledgerClose.closing.closeYear': async spoken => {
      this.mayClose();
      const y = await this.year(spoken);
      if (y.status === 'CLOSED') throw new VoiceError('nx.tgc.voice.yearClosed', { year: y.year });
      await this.closeYear(y);
    },
    'ledgerClose.closing.reopenYear': async spoken => {
      this.mayClose();
      const y = await this.year(spoken);
      if (y.status !== 'CLOSED') throw new VoiceError('nx.tgc.voice.yearOpen', { year: y.year });
      await this.reopenYear(y);
    },
  }));
}
