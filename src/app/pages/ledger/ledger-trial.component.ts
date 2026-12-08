import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { LedgerApi, TrialBalance } from '../../services/domains/ledger.service';
import { formatMoney } from '../../shared/bank.util';
import { csvAmount, defaultPeriod, downloadCsv, isoDate, trialBalanced } from '../../shared/ledger.util';
import { ACCOUNT_CLASSES, errorDetail, sideAmount } from './ledger-labels';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { VoicePeriod } from '../../voice/voice-parser';

interface TrialFilter {
  from: string | null;
  to: string | null;
  accountClass: number | null;
}

/**
 * General Ledger → Trial balance (balance générale): opening, period and closing debit / credit per account.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-trial',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
        <label class="min-w-0 flex-1 min-[640px]:w-44 min-[640px]:flex-none"><span class="field-label">{{ 'ledger.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().from ?? ''" (ngModelChange)="setFilter({ from: $event || null })" /></label>
        <label class="min-w-0 flex-1 min-[640px]:w-44 min-[640px]:flex-none"><span class="field-label">{{ 'ledger.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().to ?? ''" (ngModelChange)="setFilter({ to: $event || null })" /></label>
        <label class="w-full min-w-0 min-[640px]:w-64"><span class="field-label">{{ 'ledger.class' | translate }}</span>
          <select class="field" [ngModel]="filter().accountClass" (ngModelChange)="setFilter({ accountClass: $event })">
            <option [ngValue]="null">{{ 'ledger.allClasses' | translate }}</option>
            @for (c of classes; track c) { <option [ngValue]="c">{{ c }} · {{ ('ledger.className.' + c) | translate }}</option> }
          </select></label>
        <div class="ms-auto flex gap-1">
          <button type="button" class="btn btn-ghost" (click)="resetFilter()">{{ 'ledger.reset' | translate }}</button>
          <button type="button" class="btn btn-white" [disabled]="!rows().length" (click)="exportCsv()"><app-icon name="download" [size]="18" />{{ 'ledger.exportCsv' | translate }}</button>
        </div>
      </div>

      @if (rows().length && !balanced()) {
        <div class="mx-2 mb-3 flex items-center gap-2 rounded-[12px] bg-neg-bg px-4 py-3 text-[13px] text-neg" role="alert">
          <app-icon name="error" [size]="18" /><span>{{ 'ledger.trial.unbalanced' | translate }}</span>
        </div>
      }

      <div class="hscroll">
        <table class="ptable">
          <thead>
            <tr>
              <th rowspan="2">{{ 'ledger.code' | translate }}</th>
              <th rowspan="2">{{ 'ledger.accounts.name' | translate }}</th>
              <th colspan="2" class="text-center">{{ 'ledger.trial.opening' | translate }}</th>
              <th colspan="2" class="text-center">{{ 'ledger.trial.period' | translate }}</th>
              <th colspan="2" class="text-center">{{ 'ledger.trial.closing' | translate }}</th>
            </tr>
            <tr>
              <th class="text-end">{{ 'ledger.debit' | translate }}</th><th class="text-end">{{ 'ledger.credit' | translate }}</th>
              <th class="text-end">{{ 'ledger.debit' | translate }}</th><th class="text-end">{{ 'ledger.credit' | translate }}</th>
              <th class="text-end">{{ 'ledger.debit' | translate }}</th><th class="text-end">{{ 'ledger.credit' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.accountId) {
              <tr>
                <td class="num whitespace-nowrap font-medium">{{ r.code }}</td>
                <td class="min-w-48">{{ r.name }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.openingDebit) }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.openingCredit) }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.periodDebit) }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.periodCredit) }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.closingDebit) }}</td>
                <td class="t-num whitespace-nowrap">{{ side(r.closingCredit) }}</td>
              </tr>
            } @empty {
              <tr><td colspan="8">
                <app-empty-state icon="balance" [title]="(loading() ? 'ledger.loading' : 'ledger.trial.emptyTitle') | translate"
                                 [text]="loading() ? '' : ('ledger.trial.emptyText' | translate)" />
              </td></tr>
            }
            @if (rows().length && report()?.totals; as t) {
              <tr>
                <td colspan="2" class="bg-tile font-medium" [class]="totalTone()">{{ 'ledger.total' | translate }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.openingDebit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.openingCredit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.periodDebit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.periodCredit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.closingDebit) }}</td>
                <td class="t-num whitespace-nowrap bg-tile" [class]="totalTone()">{{ money(t.closingCredit) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class LedgerTrialComponent implements OnInit {
  private api = inject(LedgerApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  readonly classes = ACCOUNT_CLASSES;

  filter = signal<TrialFilter>({ ...defaultPeriod(), accountClass: null });
  report = signal<TrialBalance | null>(null);
  loading = signal(true);

  rows = computed(() => this.report()?.rows ?? []);
  balanced = computed(() => trialBalanced(this.report()?.totals));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.trialBalance(this.filter()).subscribe({
      next: r => { this.report.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' }); },
    });
  }

  setFilter(patch: Partial<TrialFilter>): void {
    this.filter.update(f => ({ ...f, ...patch }));
    this.load();
  }

  resetFilter(): void {
    this.filter.set({ ...defaultPeriod(), accountClass: null });
    this.load();
  }

  exportCsv(): void {
    const r = this.report();
    if (!r) return;
    const t = (k: string) => this.i18n.t(k);
    const pair = (label: string) => [`${label} ${t('ledger.debit')}`, `${label} ${t('ledger.credit')}`];
    const rows: unknown[][] = [[
      t('ledger.code'), t('ledger.accounts.name'),
      ...pair(t('ledger.trial.opening')), ...pair(t('ledger.trial.period')), ...pair(t('ledger.trial.closing')),
    ]];
    for (const x of r.rows ?? []) {
      rows.push([x.code, x.name, csvAmount(x.openingDebit), csvAmount(x.openingCredit), csvAmount(x.periodDebit),
        csvAmount(x.periodCredit), csvAmount(x.closingDebit), csvAmount(x.closingCredit)]);
    }
    const s = r.totals;
    if (s) {
      rows.push(['', t('ledger.total'), csvAmount(s.openingDebit), csvAmount(s.openingCredit), csvAmount(s.periodDebit),
        csvAmount(s.periodCredit), csvAmount(s.closingDebit), csvAmount(s.closingCredit)]);
    }
    downloadCsv(`balance-generale_${r.from}_${r.to}.csv`, rows);
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  side(v: number | null | undefined): string { return sideAmount(v); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The totals row turns red while the balance does not balance. */
  totalTone(): string { return this.balanced() ? '' : 'text-danger'; }

  // Voice commands of this tab (voice/commands/ledger.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledger.trial.period': when => { const p = when as VoicePeriod; this.setFilter({ from: isoDate(p.from), to: isoDate(p.to) }); },
    'ledger.trial.class': n => this.setFilter({ accountClass: this.classes.includes(Number(n)) ? Number(n) : null }),
    'ledger.trial.reset': () => this.resetFilter(),
    'ledger.trial.export': async () => {
      for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      if (!this.rows().length) throw new VoiceError('nx.tgl.voice.nothingToExport');
      this.exportCsv();
    },
  }));
}
