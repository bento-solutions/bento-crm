import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { ClosingApi, VatPeriod, VatSummary, VatSummaryLine, isoDay, lastMonthEnd } from '../../services/domains/closing.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from './ledger-labels';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import type { VoicePeriod } from '../../voice/voice-parser';

/**
 * General Ledger → VAT: the VAT of a month or quarter (as the settings say), collected and
 * recoverable per code, the credit carried in and the amount due or the credit; posts or cancels
 * the settlement entry, and links to the tax calendar's TVA deadline.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-vat',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent],
  template: `
    <section class="card flex flex-wrap items-end gap-2 px-5 py-4">
      <label class="w-full min-w-0 min-[640px]:w-36"><span class="field-label">{{ 'ledger.vat.year' | translate }}</span>
        <select class="field num" [ngModel]="year()" (ngModelChange)="year.set(+$event); load()">
          @for (y of yearOptions; track y) { <option [ngValue]="y">{{ y }}</option> }
        </select></label>
      <label class="w-full min-w-0 min-[640px]:w-48"><span class="field-label">{{ (period() === 'QUARTERLY' ? 'ledger.vat.quarter' : 'ledger.vat.month') | translate }}</span>
        <select class="field" [ngModel]="slot()" (ngModelChange)="slot.set(+$event); load()">
          @for (o of slotOptions(); track o.value) { <option [ngValue]="o.value">{{ o.label }}</option> }
        </select></label>
      <span class="pb-3 text-[12px] text-secondary"><span class="num">{{ date(range().from) }} – {{ date(range().to) }}</span>
        @if (summary(); as s) { · {{ ('ledger.closing.regime.' + s.regime) | translate }} }</span>
    </section>

    @if (summary(); as s) {
      <div class="grid grid-cols-1 gap-2 min-[1024px]:grid-cols-2">
        @for (side of sides; track side) {
          <section class="card px-3 pb-4 pt-4">
            <h3 class="card-title px-2 pb-3">{{ ('ledger.vat.' + side) | translate }}</h3>
            <div class="hscroll">
              <table class="ptable [&_td]:py-2.5">
                <thead><tr>
                  <th>{{ 'ledger.vat.code' | translate }}</th>
                  <th class="text-end">{{ 'ledger.vat.base' | translate }}</th>
                  <th class="text-end">{{ 'ledger.vat.vat' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (l of lines(s, side); track l.vatCode) {
                    <tr>
                      <td>{{ groups.vatLabel(l.vatCode) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(l.base) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(l.vat) }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="3" class="t-muted text-center">{{ 'ledger.vat.none' | translate }}</td></tr>
                  }
                  <tr class="bg-tile font-semibold">
                    <td>{{ 'ledger.vat.total' | translate }}</td><td></td>
                    <td class="t-num whitespace-nowrap">{{ money(side === 'collected' ? s.totalCollected : s.totalRecoverable) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        }
      </div>

      <section class="card px-5 py-4">
        <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
          <div><div class="text-[12px] text-secondary">{{ 'ledger.vat.collected' | translate }}</div><div class="num text-[20px] font-semibold">{{ money(s.totalCollected) }}</div></div>
          <div><div class="text-[12px] text-secondary">{{ 'ledger.vat.recoverable' | translate }}</div><div class="num text-[20px] font-semibold">− {{ money(s.totalRecoverable) }}</div></div>
          <div><div class="text-[12px] text-secondary">{{ 'ledger.vat.creditCarriedIn' | translate }}</div><div class="num text-[20px] font-semibold">− {{ money(s.creditCarriedIn) }}</div></div>
          <div>
            @if (s.due > 0) {
              <div class="text-[12px] text-secondary">{{ 'ledger.vat.due' | translate }}</div><div class="num text-[20px] font-semibold text-danger">{{ money(s.due) }}</div>
            } @else {
              <div class="text-[12px] text-secondary">{{ 'ledger.vat.credit' | translate }}</div><div class="num text-[20px] font-semibold text-conf-high">{{ money(s.credit) }}</div>
            }
          </div>
        </div>
        <div class="mt-4 flex flex-wrap items-center gap-2">
          @if (s.settlementEntryId) {
            <span class="chip chip-pos"><app-icon name="check" [size]="12" />{{ 'ledger.vat.settled' | translate }}</span>
            <a class="btn btn-ghost btn-sm" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: s.settlementEntryId }"><app-icon name="menu_book" [size]="16" />{{ 'ledger.viewEntry' | translate }}</a>
          } @else {
            <span class="chip chip-neutral text-conf-mid">{{ 'ledger.vat.notSettled' | translate }}</span>
          }
          <a class="btn btn-ghost btn-sm" routerLink="/tax-calendar">
            <app-icon name="event_note" [size]="16" />{{ (s.taxDeadlineId ? 'ledger.vat.deadline' : 'ledger.vat.taxCalendar') | translate }}</a>
          <span class="me-auto"></span>
          @if (canClose()) {
            @if (s.settlementEntryId) {
              <button type="button" class="btn btn-white" [disabled]="busy()" (click)="cancel()"><app-icon name="undo" [size]="18" />{{ 'ledger.vat.cancelSettlement' | translate }}</button>
            } @else {
              <button type="button" class="btn btn-black" [disabled]="busy()" (click)="settle()"><app-icon name="task_alt" [size]="18" />{{ 'ledger.vat.postSettlement' | translate }}</button>
            }
          }
        </div>
      </section>
    } @else if (loading()) {
      <div class="grid grid-cols-1 gap-2 min-[1024px]:grid-cols-2" role="status" [attr.aria-label]="'nx.common.loading' | translate">
        <div class="skeleton h-48 rounded-[20px]"></div>
        <div class="skeleton h-48 rounded-[20px]"></div>
      </div>
    }
  `,
})
export class LedgerVatComponent implements OnInit {
  private api = inject(ClosingApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  groups = inject(LedgerGroupsStore);

  readonly sides: ('collected' | 'recoverable')[] = ['collected', 'recoverable'];
  readonly yearOptions = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);

  period = signal<VatPeriod>('MONTHLY');
  year = signal(new Date().getFullYear());
  /** The month (0-11) or quarter (0-3) of the year. */
  slot = signal(0);
  summary = signal<VatSummary | null>(null);
  loading = signal(false);
  busy = signal(false);

  slotOptions = computed(() => {
    if (this.period() === 'QUARTERLY') return [0, 1, 2, 3].map(q => ({ value: q, label: `T${q + 1}` }));
    const lang = this.i18n.currentLang();
    return Array.from({ length: 12 }, (_, m) => ({ value: m, label: new Date(2000, m, 1).toLocaleDateString(lang, { month: 'long' }) }));
  });

  range = computed(() => {
    const y = this.year();
    const q = this.period() === 'QUARTERLY';
    const start = q ? this.slot() * 3 : this.slot();
    return { from: isoDay(new Date(y, start, 1)), to: isoDay(new Date(y, start + (q ? 3 : 1), 0)) };
  });

  canClose(): boolean { return this.state.hasAuthority('LEDGER_CLOSE'); }

  ngOnInit(): void {
    this.groups.ensure();
    const d = this.route.snapshot.queryParamMap.get('date') || lastMonthEnd();
    this.api.settings().subscribe({
      next: s => { this.period.set(s?.vatPeriod ?? 'MONTHLY'); this.pick(d); this.ready.set(true); },
      error: () => { this.pick(d); this.ready.set(true); },
    });
  }

  /** Selects the period holding a date. */
  private pick(iso: string): void {
    const [y, m] = iso.split('-').map(Number);
    this.year.set(y);
    this.slot.set(this.period() === 'QUARTERLY' ? Math.floor((m - 1) / 3) : m - 1);
    this.load();
  }

  load(): void {
    const { from, to } = this.range();
    this.loading.set(true);
    this.summary.set(null);
    this.api.vat(from, to).subscribe({
      next: s => { this.loading.set(false); this.summary.set(s ?? null); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  lines(s: VatSummary, side: 'collected' | 'recoverable'): VatSummaryLine[] {
    return (side === 'collected' ? s.collected : s.recoverable) ?? [];
  }

  async settle(): Promise<void> {
    const { from, to } = this.range();
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.vat.settleTitle'),
      message: this.i18n.t('ledger.vat.settleText', { date: this.date(to) }),
      confirmLabel: this.i18n.t('ledger.vat.postSettlement'),
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.settleVat(from, to).subscribe({
      next: () => { this.busy.set(false); this.toast.show(this.i18n.t('ledger.vat.settledToast'), { type: 'success' }); this.load(); },
      error: e => this.fail(e),
    });
  }

  async cancel(): Promise<void> {
    const { from, to } = this.range();
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.vat.cancelTitle'),
      message: this.i18n.t('ledger.closing.reverseText'),
      confirmLabel: this.i18n.t('ledger.vat.cancelSettlement'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.cancelVatSettlement(from, to).subscribe({
      next: () => { this.busy.set(false); this.load(); },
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
  private router = inject(Router);
  /** The VAT period type is known and the first period was selected. */
  private ready = signal(false);
  private async wait(pending: () => boolean): Promise<void> {
    for (let waited = 0; pending() && waited < 6000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** The period's summary is on screen. */
  private async shown(): Promise<VatSummary> {
    await this.wait(() => !this.ready() || this.loading() || this.busy());
    const s = this.summary();
    if (!s) throw new VoiceError('nx.tgc.voice.noVat');
    return s;
  }
  private mayClose(): void {
    if (!this.canClose()) throw new VoiceError('nx.tgc.voice.readOnly');
  }
  /** A spoken year, or the one shown; only the years the select offers. */
  private spokenYear(spoken: unknown): number {
    if (spoken === undefined || spoken === null || spoken === '') return this.year();
    const y = Number(spoken);
    if (!this.yearOptions.includes(y)) throw new VoiceError('nx.tgc.voice.noYear', { year: String(spoken) });
    return y;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "VAT for last month": the period holding the first day of what was said. */
    'ledgerClose.vat.when': async when => {
      await this.wait(() => !this.ready());
      const from = (when as VoicePeriod).from;
      this.spokenYear(from.getFullYear());
      this.pick(isoDay(from));
    },
    /** "VAT for March 2026": the month, or the quarter holding it when VAT is declared quarterly. */
    'ledgerClose.vat.month': async (month, year) => {
      await this.wait(() => !this.ready());
      const m = Math.min(12, Math.max(1, Number(month) || 1));
      this.pick(`${this.spokenYear(year)}-${String(m).padStart(2, '0')}-01`);
    },
    /** "VAT for quarter 2": only when VAT is declared quarterly. */
    'ledgerClose.vat.quarter': async (quarter, year) => {
      await this.wait(() => !this.ready());
      if (this.period() !== 'QUARTERLY') throw new VoiceError('nx.tgc.voice.vatMonthly');
      const q = Number(quarter);
      if (!(q >= 1 && q <= 4)) throw new VoiceError('nx.tgc.voice.noQuarter');
      this.pick(`${this.spokenYear(year)}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`);
    },
    'ledgerClose.vat.settle': async () => {
      const s = await this.shown();
      this.mayClose();
      if (s.settlementEntryId) throw new VoiceError('nx.tgc.voice.vatSettled');
      await this.settle();
    },
    'ledgerClose.vat.cancel': async () => {
      const s = await this.shown();
      this.mayClose();
      if (!s.settlementEntryId) throw new VoiceError('nx.tgc.voice.vatNotSettled');
      await this.cancel();
    },
    'ledgerClose.vat.entry': async () => {
      const s = await this.shown();
      if (!s.settlementEntryId) throw new VoiceError('nx.tgc.voice.vatNotSettled');
      await this.router.navigate(['/ledger'], { queryParams: { tab: 'entries', entry: s.settlementEntryId } });
    },
  }));
}
