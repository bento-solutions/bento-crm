import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { PayrollDeclarationsApi } from '../../services/domains/payroll-declarations.service';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { CONTRIBUTIONS, Contribution, ContributionsAsk } from './contributions-core';
import { excelName } from './payroll-period';

/**
 * The contributions and income tax statement in Excel: a month or a year, the contributions wanted, and the family members
 * if asked. Opened from Declarations and from a payroll month. A spoken request that names its period downloads at once.
 */
@Component({
  selector: 'app-contributions-export',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, SegmentedComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.ct.title' | translate" [subtitle]="'nx.ct.subtitle' | translate" [width]="520" [closeLabel]="'nx.pr.cancel' | translate" (closed)="closed.emit()">
      <div class="grid gap-4 text-[13px]">
        <div class="grid gap-2">
          <app-segmented [options]="spans()" [value]="span()" (valueChange)="span.set($any($event))" />
          @if (span() === 'month') {
            <input type="month" class="field num h-9 bg-surface" name="ct-month" [ngModel]="month()" (ngModelChange)="month.set($event)" [attr.aria-label]="'nx.dc.month' | translate" />
          } @else {
            <input type="number" class="field num h-9 bg-surface" name="ct-year" min="2000" max="2100" step="1" [ngModel]="year()" (ngModelChange)="year.set($event)" [attr.aria-label]="'nx.ct.year' | translate" />
          }
        </div>
        <fieldset class="grid gap-2 min-[480px]:grid-cols-2">
          <legend class="mb-2 font-semibold">{{ 'nx.ct.contributions' | translate }}</legend>
          @for (c of all; track c) {
            <label class="flex items-center gap-2"><input type="checkbox" [name]="'ct-' + c" [checked]="chosen().includes(c)" (change)="toggle(c)" />{{ ('nx.ct.c.' + c) | translate }}</label>
          }
        </fieldset>
        <label class="flex items-center gap-2"><input type="checkbox" name="ct-family" [checked]="family()" (change)="family.set(!family())" />{{ 'nx.ct.family' | translate }}</label>
        <p class="text-[12px] text-secondary">{{ 'nx.ct.hint' | translate }}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !period() || !chosen().length" (click)="download()"><app-icon name="download" [size]="16" />{{ 'partnerBalances.exportExcel' | translate }}</button>
        </div>
      </div>
    </app-dialog>
  `,
})
export class ContributionsExportComponent implements OnInit {
  private api = inject(PayrollDeclarationsApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private state = inject(CrmStateService);

  /** What to start with; go: download without waiting for a click. */
  ask = input.required<ContributionsAsk & { go?: boolean }>();
  closed = output<void>();

  readonly all = CONTRIBUTIONS;
  span = signal<'month' | 'year'>('month');
  month = signal('');
  year = signal<number | null>(null);
  chosen = signal<Contribution[]>([]);
  family = signal(false);
  busy = signal(false);

  spans = computed<SegOption[]>(() => [{ value: 'month', label: this.i18n.t('nx.ct.month') }, { value: 'year', label: this.i18n.t('nx.ct.year') }]);
  /** YYYY-MM or YYYY; null when what is typed is not one. */
  period = computed<string | null>(() => {
    if (this.span() === 'month') return /^20\d\d-\d\d$/.test(this.month() ?? '') ? this.month() : null;
    const y = this.year();
    return y != null && Number.isInteger(y) && y >= 2000 && y <= 2100 ? String(y) : null;
  });

  ngOnInit(): void {
    const a = this.ask();
    const now = new Date();
    const whole = a.period?.length === 4;
    this.span.set(whole ? 'year' : 'month');
    this.month.set(!whole && a.period ? a.period : `${whole ? a.period : now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    this.year.set(a.period ? Number(a.period.slice(0, 4)) : now.getFullYear());
    this.chosen.set(a.contributions.length ? a.contributions : [...CONTRIBUTIONS]);
    this.family.set(a.family);
    if (a.go && a.period) this.download();
  }

  toggle(c: Contribution): void {
    this.chosen.update(list => CONTRIBUTIONS.filter(x => (x === c) !== list.includes(x)));
  }

  download(): void {
    const period = this.period(), chosen = this.chosen();
    if (!period || !chosen.length) return;
    this.busy.set(true);
    this.api.contributionsXlsx(period, chosen, this.family(), this.i18n.currentLang()).subscribe({
      next: b => {
        const what = chosen.length === CONTRIBUTIONS.length ? [this.i18n.t('nx.ct.file.all')] : chosen.map(c => this.i18n.t('nx.ct.file.' + c));
        saveBlob(b, excelName(this.state.organization().name ?? '', ...what, period));
        this.busy.set(false);
        this.closed.emit();
      },
      error: e => { this.busy.set(false); this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); },
    });
  }
}
