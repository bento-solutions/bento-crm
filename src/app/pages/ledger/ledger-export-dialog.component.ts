import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ApiService } from '../../services/api.service';
import { ClosingApi, FiscalYear } from '../../services/domains/closing.service';
import { ExportFormat, StatementsApi, fiscalYearOf, fiscalYearRange, yearChoices } from '../../services/domains/statements.service';
import { isoDate } from '../../shared/ledger.util';
import { errorDetail } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';

/**
 * "Export for accountant": one workbook (entries in FEC-style columns, trial balance, customer and
 * supplier balances, bilan, CPC, VAT, chart of accounts) or the entries alone as CSV, for a fiscal
 * year or custom dates. Opened from the General Ledger header and from the closing checklist.
 * The host mounts it while it is open: `@if (exporting()) { <app-ledger-export-dialog (closed)="…" /> }`.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-export-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, SegmentedComponent],
  template: `
    <app-dialog [open]="true" [title]="'ledger.export.title' | translate" [subtitle]="'ledger.export.subtitle' | translate" [width]="520"
      [closeLabel]="'ledger.export.cancel' | translate" (closed)="closed.emit()">
      <fieldset class="card m-0 grid min-w-0 gap-4 border-0 p-4" [disabled]="busy()">
        <div>
          <span class="field-label">{{ 'ledger.export.period' | translate }}</span>
          <app-segmented [options]="modeOptions()" [value]="mode()" (valueChange)="setMode($event === 'custom' ? 'custom' : 'year')" />
        </div>

        @if (mode() === 'year') {
          <label class="block"><span class="field-label">{{ 'ledger.statements.year' | translate }}</span>
            <select class="field" [ngModel]="year()" (ngModelChange)="setYear($event)">
              @for (y of years(); track y.year) { <option [ngValue]="y.year">{{ yearLabel(y) }}</option> }
            </select></label>
        } @else {
          <div class="grid grid-cols-2 gap-3">
            <label class="block"><span class="field-label">{{ 'ledger.from' | translate }}</span>
              <input type="date" class="field num" [ngModel]="from()" (ngModelChange)="from.set($event || '')" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.to' | translate }}</span>
              <input type="date" class="field num" [ngModel]="to()" (ngModelChange)="to.set($event || '')" /></label>
          </div>
        }

        <div>
          <span class="field-label">{{ 'ledger.export.format' | translate }}</span>
          <div class="grid gap-1.5">
            <label class="tile-white flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-[13px]">
              <input type="radio" name="ledger-export-format" value="xlsx" [ngModel]="format()" (ngModelChange)="format.set($event)" class="mt-0.5 accent-black" />
              <span><span class="font-medium">{{ 'ledger.export.xlsx' | translate }}</span>
                <span class="block text-[12px] text-secondary">{{ 'ledger.export.xlsxHint' | translate }}</span></span>
            </label>
            <label class="tile-white flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-[13px]">
              <input type="radio" name="ledger-export-format" value="csv" [ngModel]="format()" (ngModelChange)="format.set($event)" class="mt-0.5 accent-black" />
              <span><span class="font-medium">{{ 'ledger.export.csv' | translate }}</span>
                <span class="block text-[12px] text-secondary">{{ 'ledger.export.csvHint' | translate }}</span></span>
            </label>
          </div>
        </div>
        @if (invalid()) { <p class="field-error" role="alert">{{ 'ledger.export.invalidPeriod' | translate }}</p> }
      </fieldset>

      <div class="mt-4 flex justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'ledger.export.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || invalid()" (click)="download()">
          <app-icon name="download" [size]="18" />{{ (busy() ? 'ledger.export.preparing' : 'ledger.export.download') | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class LedgerExportDialogComponent implements OnInit {
  private api = inject(StatementsApi);
  private closing = inject(ClosingApi);
  private files = inject(ApiService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  /** A date in the fiscal year offered first (the closing date); today by default. */
  date = input<string | null>(null);
  closed = output<void>();

  mode = signal<'year' | 'custom'>('year');
  years = signal<FiscalYear[]>([]);
  startMonth = signal(1);
  year = signal(new Date().getFullYear());
  from = signal('');
  to = signal('');
  format = signal<ExportFormat>('xlsx');
  busy = signal(false);

  invalid = computed(() => !this.from() || !this.to() || this.from() > this.to());

  ngOnInit(): void {
    const day = this.date() || isoDate(new Date());
    this.closing.settings().subscribe({
      next: s => { this.startMonth.set(s?.fiscalYearStartMonth || 1); this.loadYears(day); },
      error: () => this.loadYears(day),
    });
  }

  private loadYears(day: string): void {
    const init = (list: FiscalYear[] | null) => {
      const y = fiscalYearOf(day, this.startMonth(), list ?? []);
      this.years.set(yearChoices(list, y));
      this.setYear(y);
    };
    this.closing.years().subscribe({ next: init, error: () => init([]) });
  }

  yearLabel(y: FiscalYear): string {
    const r = fiscalYearRange(y.year, this.startMonth(), y);
    return r.from.slice(5) === '01-01' ? String(y.year) : `${y.year}/${y.year + 1}`;
  }

  setMode(m: 'year' | 'custom'): void {
    this.mode.set(m);
    if (m === 'year') this.setYear(this.year());
  }

  setYear(y: number): void {
    this.year.set(Number(y));
    const r = fiscalYearRange(Number(y), this.startMonth(), this.years().find(x => x.year === Number(y)));
    this.from.set(r.from);
    this.to.set(r.to);
  }

  download(): void {
    if (this.invalid()) return;
    this.busy.set(true);
    const fmt = this.format();
    this.api.exportForAccountant(this.from(), this.to(), fmt).subscribe({
      next: blob => {
        this.busy.set(false);
        this.files.downloadBlob(blob, `bento-export-${this.from()}-${this.to()}.${fmt}`);
        this.toast.show(this.i18n.t('ledger.export.done'), { type: 'success' });
        this.closed.emit();
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
      },
    });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  modeOptions = computed<SegOption[]>(() => [
    { value: 'year', label: this.i18n.t('ledger.export.fiscalYear') },
    { value: 'custom', label: this.i18n.t('ledger.export.customDates') },
  ]);
}
