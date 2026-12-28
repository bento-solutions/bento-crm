import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  CalcPayslip, CalcRun, ITEM_KINDS, PayrollApi, PayrollItem, PayrollItemKind, PayrollParameterSheet, QUANTITY_KINDS, ZERO_ALLOWED_KINDS, slipGroup, monthEnd, payrollItem, unconfirmedParameters,
} from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { PayrollSettingsComponent, SettingsTab } from './payroll-settings.component';
import { PayrollVariablesComponent } from './payroll-variables.component';
import { PayrollBreakdownComponent } from './payroll-breakdown.component';
import { PayrollSimulationComponent } from './payroll-simulation.component';
import { ContributionsExportComponent } from './contributions-export.component';
import { excelName, latestRun } from './payroll-period';

interface ItemRow { uid: number; employeeId: string | null; kind: PayrollItemKind; label: string; value: number | null }

let nextUid = 0;

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Payroll → Runs when the organization calculates its payroll in Bento (bento-api V61): calculate the month
 * (a draft with a payslip per employee), add the month's one-off items, recalculate, then validate, which
 * locks the month and posts the same payroll entry as a typed run. Payslips download as PDF, or all as a ZIP.
 */
@Component({
  selector: 'app-payroll-calc',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent,
    PayrollSettingsComponent, PayrollVariablesComponent, PayrollBreakdownComponent, PayrollSimulationComponent, ContributionsExportComponent],
  template: `
    <section class="card flex flex-wrap items-end gap-2 px-5 py-4">
      <label class="w-full min-w-0 min-[640px]:w-36"><span class="field-label">{{ 'ledger.vat.year' | translate }}</span>
        <select class="field num" [ngModel]="year()" (ngModelChange)="year.set(+$event); load()">
          @for (y of yearOptions; track y) { <option [ngValue]="y">{{ y }}</option> }
        </select></label>
      <button type="button" class="btn btn-white ms-auto" (click)="openSimulation()"><app-icon name="calculate" [size]="18" />{{ 'nx.pc.simulation' | translate }}</button>
      <button type="button" class="btn btn-white" (click)="openSettings()"><app-icon name="settings" [size]="18" />{{ 'nx.pc.settings' | translate }}</button>
      @if (canWrite()) {
        <button type="button" class="btn btn-black" (click)="calcForm.set({ period: currentPeriod(), paymentDate: '' })">
          <app-icon name="calculate" [size]="18" />{{ 'nx.pe.calculate' | translate }}</button>
      }
    </section>

    @if (unconfirmed().length) {
      <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status">
        <app-icon name="warning" [size]="18" />
        <span>{{ 'nx.pe.unconfirmed' | translate: { n: unconfirmed().length } }}
          <button type="button" class="font-medium underline" (click)="openParameters()">{{ 'nx.pe.seeParameters' | translate }}</button></span>
      </p>
    }

    <section class="card px-3 pb-4 pt-4">
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.payroll.period' | translate }}</th>
            <th>{{ 'nx.pe.status' | translate }}</th>
            <th class="hidden text-end min-[640px]:table-cell">{{ 'nx.pe.employees' | translate }}</th>
            <th class="text-end">{{ 'ledger.payroll.gross' | translate }}</th>
            <th class="text-end">{{ 'ledger.payroll.net' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'ledger.payroll.incomeTax' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'ledger.payroll.employerSocial' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (r of runs(); track r.id) {
              <tr [class.bg-tile]="selected()?.id === r.id">
                <td><div class="font-medium">{{ periodLabel(r.period) }}</div>
                  <div class="num text-[12px] text-secondary">{{ 'nx.pe.paidOn' | translate: { date: date(r.paymentDate) } }}</div></td>
                <td><span class="chip" [class.chip-pos]="r.status === 'VALIDATED'" [class.chip-neutral]="r.status === 'DRAFT'">{{ ('nx.pe.st.' + r.status) | translate }}</span></td>
                <td class="t-num hidden min-[640px]:table-cell">{{ r.employees }}</td>
                <td class="t-num whitespace-nowrap">{{ money(r.grossSalaries) }}</td>
                <td class="t-num whitespace-nowrap">{{ money(r.netPay) }}</td>
                <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(r.incomeTax) }}</td>
                <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(r.employerSocial) }}</td>
                <td class="whitespace-nowrap text-end">
                  <button type="button" class="btn btn-white btn-sm" (click)="open(r.id)">{{ 'nx.pe.open' | translate }}</button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8">
                <app-empty-state icon="calculate" [title]="'nx.pe.emptyTitle' | translate" [text]="'nx.pe.emptyText' | translate" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (selected(); as run) {
      <section class="card px-3 pb-4 pt-4" [attr.aria-label]="periodLabel(run.period)">
        <div class="flex flex-wrap items-center gap-2 px-2">
          <h3 class="me-auto text-[16px] font-semibold">{{ 'nx.pe.runTitle' | translate: { period: periodLabel(run.period) } }}
            <span class="chip ms-1 align-middle" [class.chip-pos]="run.status === 'VALIDATED'" [class.chip-neutral]="run.status === 'DRAFT'">{{ ('nx.pe.st.' + run.status) | translate }}</span></h3>
          @if (run.entryId) {
            <a class="text-[13px] font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: run.entryId }">{{ 'ledger.payroll.viewEntry' | translate }}</a>
          }
          <button type="button" class="btn btn-white btn-sm" [disabled]="!run.payslips.length" (click)="breakdownFor.set(run)"><app-icon name="table_view" [size]="16" />{{ 'nx.pc.breakdown' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !run.payslips.length" (click)="zip(run)"><app-icon name="folder_zip" [size]="16" />{{ 'nx.pe.zip' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !run.payslips.length" (click)="xlsx(run)"><app-icon name="download" [size]="16" />{{ 'partnerBalances.exportExcel' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" [disabled]="!run.payslips.length" (click)="contributionsFor.set(run.period)"><app-icon name="download" [size]="16" />{{ 'nx.ct.action' | translate }}</button>
          @if (canWrite()) {
            @if (run.status === 'DRAFT') {
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="variablesFor.set(run)"><app-icon name="playlist_add" [size]="16" />{{ 'nx.pc.variables' | translate }}</button>
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openItems(run)"><app-icon name="edit_note" [size]="16" />{{ 'nx.pe.items' | translate }}</button>
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="recalculate(run)"><app-icon name="refresh" [size]="16" />{{ 'nx.pe.recalculate' | translate }}</button>
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="remove(run)"><app-icon name="delete" [size]="16" />{{ 'nx.pr.delete' | translate }}</button>
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !run.payslips.length" (click)="validate(run)"><app-icon name="verified" [size]="16" />{{ 'nx.pe.validate' | translate }}</button>
            } @else {
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reopen(run)"><app-icon name="lock_open" [size]="16" />{{ 'nx.pe.reopen' | translate }}</button>
            }
          }
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2 px-2 min-[768px]:grid-cols-5">
          @for (k of runFigures(run); track k.label) {
            <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ k.label | translate }}</div><div class="num font-semibold">{{ money(k.value) }}</div></div>
          }
        </div>
        @if (hasLeavePayout(run)) {
          <p class="tile mt-3 px-3 py-2 text-[13px]" role="note"><app-icon name="info" [size]="16" class="me-1 align-[-3px]" />{{ 'nx.pe.leavePayoutNote' | translate }}</p>
        }
        <div class="hscroll mt-3">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'nx.pr.col.name' | translate }}</th>
              <th class="hidden text-end min-[640px]:table-cell">{{ 'nx.pe.days' | translate }}</th>
              <th class="text-end">{{ 'nx.pe.gross' | translate }}</th>
              <th class="hidden text-end min-[768px]:table-cell">{{ 'nx.pe.social' | translate }}</th>
              <th class="hidden text-end min-[640px]:table-cell">{{ 'nx.pe.ir' | translate }}</th>
              <th class="text-end">{{ 'nx.pe.net' | translate }}</th>
              <th class="hidden text-end min-[768px]:table-cell">{{ 'nx.pe.employer' | translate }}</th>
              <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (p of run.payslips; track p.id) {
                <tr>
                  <td><div class="font-medium">{{ p.employeeName }}</div>
                    <div class="text-[12px] text-secondary">{{ p.jobTitle || '—' }}
                      @for (w of p.warnings; track w) { <span class="chip chip-neutral ms-1 text-conf-mid">{{ ('nx.pe.w.' + w) | translate }}</span> }</div></td>
                  <td class="t-num hidden min-[640px]:table-cell">{{ p.daysWorked }}/{{ p.daysInMonth }}</td>
                  <td class="t-num whitespace-nowrap">{{ money(p.gross) }}</td>
                  <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(p.cnssEmployee + p.amoEmployee) }}</td>
                  <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ money(p.ir) }}</td>
                  <td class="t-num whitespace-nowrap font-semibold">{{ money(p.netPay) }}</td>
                  <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(p.employerTotal) }}</td>
                  <td class="whitespace-nowrap text-end">
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="slip.set(p)" [attr.aria-label]="'nx.pe.details' | translate"><app-icon name="receipt_long" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="pdf(run, p)" [attr.aria-label]="'nx.pe.pdf' | translate"><app-icon name="picture_as_pdf" [size]="16" /></button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8"><p class="px-2 py-4 text-[13px] text-secondary">{{ 'nx.pe.noPayslip' | translate }}</p></td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (calcForm(); as c) {
      <app-dialog [open]="true" [title]="'nx.pe.calculate' | translate" [width]="460" [closeLabel]="'bank.cancel' | translate" (closed)="calcForm.set(null)">
        <fieldset class="card m-0 grid gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'ledger.payroll.period' | translate }} *</span>
            <input type="month" class="field num" name="calc-period" [(ngModel)]="c.period" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pe.paymentDate' | translate }}</span>
            <input type="date" class="field num" name="calc-pay" [(ngModel)]="c.paymentDate" [placeholder]="monthEnd(c.period)" />
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.pe.paymentDateHint' | translate }}</span></label>
          <p class="text-[13px] text-secondary">{{ 'nx.pe.calculateHint' | translate }}</p>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="calcForm.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !/^\\d{4}-\\d{2}$/.test(c.period)" (click)="calculate(c.period, c.paymentDate)">{{ 'nx.pe.calculate' | translate }}</button>
        </div>
      </app-dialog>
    }

    @if (itemsForm(); as rows) {
      <app-dialog [open]="true" [title]="'nx.pe.items' | translate" [width]="820" [closeLabel]="'bank.cancel' | translate" (closed)="itemsForm.set(null)">
        <div class="card grid gap-2 p-4">
          <p class="text-[13px] text-secondary">{{ 'nx.pe.itemsHint' | translate }}</p>
          @for (r of rows; track r.uid) {
            <div class="grid grid-cols-2 items-center gap-2 min-[768px]:grid-cols-[1.4fr_1.4fr_1.2fr_7rem_auto]">
              <select class="field" [name]="'it-emp-' + r.uid" [attr.aria-label]="'nx.pr.col.name' | translate" [(ngModel)]="r.employeeId">
                <option [ngValue]="null">—</option>
                @for (p of selected()?.payslips ?? []; track p.employeeId) { <option [ngValue]="p.employeeId">{{ p.employeeName }}</option> }
              </select>
              <select class="field" [name]="'it-kind-' + r.uid" [attr.aria-label]="'nx.pe.kind' | translate" [(ngModel)]="r.kind">
                @for (k of kinds; track k) { <option [ngValue]="k">{{ ('nx.pe.k.' + k) | translate }}</option> }
              </select>
              <input class="field" [name]="'it-label-' + r.uid" maxlength="120" [placeholder]="'nx.pe.itemLabel' | translate" [attr.aria-label]="'nx.pe.itemLabel' | translate" [(ngModel)]="r.label" />
              <input type="number" min="0" step="0.01" class="field num" [name]="'it-val-' + r.uid"
                [attr.aria-label]="(isQuantity(r.kind) ? 'nx.pe.quantity' : 'nx.pe.amount') | translate"
                [placeholder]="(isQuantity(r.kind) ? (r.kind === 'UNPAID_LEAVE_DAYS' || r.kind === 'LEAVE_PAYOUT_DAYS' ? 'nx.pe.days' : 'nx.pe.hours') : 'nx.pe.amount') | translate" [(ngModel)]="r.value" />
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="removeItem(r)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
            </div>
          }
          <div><button type="button" class="btn btn-white btn-sm" (click)="addItem()"><app-icon name="add" [size]="16" />{{ 'nx.pe.addItem' | translate }}</button></div>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="itemsForm.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !itemsValid(rows)" (click)="saveItems(rows)">{{ 'nx.pe.saveItems' | translate }}</button>
        </div>
      </app-dialog>
    }

    @if (slip(); as p) {
      <app-dialog [open]="true" [title]="p.employeeName" [width]="860" [closeLabel]="'nx.common.close' | translate" (closed)="slip.set(null)">
        <div class="card p-4">
          @if (p.cimrNumber || p.department) {
            <p class="mb-2 text-[12px] text-secondary">@if (p.department) { {{ p.department }} }@if (p.cimrNumber) { · {{ 'nx.pc.cimrNumber' | translate }} {{ p.cimrNumber }} }</p>
          }
          @if (p.daysPresent != null) {
            <!-- HR step 3: what the payslip states about the month's attendance. -->
            <p class="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-secondary">
              <span>{{ 'nx.lv.slip.present' | translate: { n: p.daysPresent } }}</span>
              <span>{{ 'nx.lv.slip.paidLeave' | translate: { n: p.paidLeaveDays ?? 0, left: p.paidLeaveBalance ?? '—' } }}</span>
              @if ((p.sickDaysEmployer ?? 0) + (p.sickDaysCnss ?? 0) + (p.sickDaysUnpaid ?? 0) > 0) {
                <span>{{ 'nx.lv.slip.sick' | translate: { paid: p.sickDaysEmployer ?? 0, unpaid: p.sickDaysUnpaid ?? 0, cnss: p.sickDaysCnss ?? 0 } }}</span>
              }
              @if (p.otherAbsenceDays) { <span>{{ 'nx.lv.slip.other' | translate: { n: p.otherAbsenceDays } }}</span> }
            </p>
          }
          <div class="hscroll">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'nx.pe.line' | translate }}</th>
                <th class="text-end">{{ 'nx.pe.base' | translate }}</th>
                <th class="text-end">{{ 'nx.pe.rate' | translate }}</th>
                <th class="text-end">{{ 'nx.pe.amount' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (g of slipGroups(p); track g.key) {
                  <tr><td colspan="4" class="pt-3 text-[12px] font-semibold text-secondary">{{ ('nx.pc.slip.' + g.key) | translate }}</td></tr>
                  @for (l of g.lines; track l.position) {
                    <tr [class.font-semibold]="l.code === 'GROSS' || l.code === 'NET_TAXABLE' || l.code === 'NET_PAY' || l.code === 'EMPLOYER_TOTAL'"
                      [class.bg-tile]="l.code === 'NET_PAY'" [class.text-secondary]="l.section === 'EMPLOYER' || l.section === 'INFO'">
                      <td>{{ l.label }}</td>
                      <td class="t-num whitespace-nowrap">{{ l.base != null ? money(l.base) : '' }}</td>
                      <td class="t-num whitespace-nowrap">{{ l.rate != null ? pct(l.rate) : (l.quantity != null ? l.quantity : '') }}</td>
                      <td class="t-num whitespace-nowrap">{{ l.section === 'DEDUCTION' ? '− ' : '' }}{{ money(l.amount) }}</td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        </div>
      </app-dialog>
    }

    @if (settingsTab(); as t) {
      <app-payroll-settings [initialTab]="t" (closed)="settingsTab.set(null)" (changed)="settingsChanged()" />
    }
    @if (variablesFor(); as run) {
      <app-payroll-variables [run]="run" (closed)="variablesFor.set(null)" (saved)="variablesFor.set(null); show($event)" (updated)="show($event)" />
    }
    @if (contributionsFor(); as p) { <app-contributions-export [ask]="{ period: p, contributions: [], family: false }" (closed)="contributionsFor.set(null)" /> }

    @if (breakdownFor(); as run) {
      <app-payroll-breakdown [runId]="run.id" [period]="periodLabel(run.period)" (closed)="breakdownFor.set(null)" />
    }
    @if (simulationOpen()) {
      <app-payroll-simulation (closed)="simulationOpen.set(false)" />
    }
  `,
})
export class PayrollCalcComponent implements OnInit {
  private api = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);

  protected readonly kinds = ITEM_KINDS;
  protected readonly currentPeriod = currentPeriod;
  protected readonly monthEnd = monthEnd;
  readonly yearOptions = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() + 1 - i);
  year = signal(new Date().getFullYear());
  runs = signal<CalcRun[]>([]);
  selected = signal<CalcRun | null>(null);
  busy = signal(false);
  calcForm = signal<{ period: string; paymentDate: string } | null>(null);
  itemsForm = signal<ItemRow[] | null>(null);
  slip = signal<CalcPayslip | null>(null);
  settingsTab = signal<SettingsTab | null>(null);
  variablesFor = signal<CalcRun | null>(null);
  breakdownFor = signal<CalcRun | null>(null);
  /** The month whose contributions are being exported. */
  contributionsFor = signal<string | null>(null);
  simulationOpen = signal(false);
  private today = signal<PayrollParameterSheet | null>(null);

  /** Parameters in force today that are not confirmed yet: the month will be refused while any is needed. */
  unconfirmed = computed(() => unconfirmedParameters(this.today()));

  /** Totals for the hero: the gross salaries of the year shown. */
  totals = computed(() => ({ gross: this.runs().reduce((t, r) => t + (Number(r.grossSalaries) || 0), 0) }));

  ngOnInit(): void {
    this.load();
    this.api.parameters().subscribe({ next: s => this.today.set(s), error: () => this.today.set(null) });
  }

  canWrite(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  load(): void {
    this.api.calcs(this.year()).subscribe({ next: list => this.runs.set(list ?? []), error: e => this.fail(e) });
  }

  open(id: string): void {
    this.api.calc(id).subscribe({ next: r => this.show(r), error: e => this.fail(e) });
  }

  show(r: CalcRun): void {
    this.busy.set(false);
    this.selected.set(r);
    const summary = { ...r, payslips: [], items: [] };
    this.runs.update(list => list.some(x => x.id === r.id) ? list.map(x => x.id === r.id ? summary : x)
      : r.period.startsWith(String(this.year())) ? [...list, summary].sort((a, b) => a.period.localeCompare(b.period)) : list);
  }

  calculate(period: string, paymentDate: string): void {
    this.busy.set(true);
    this.api.calculate(period, paymentDate).subscribe({
      next: r => {
        this.calcForm.set(null);
        if (!r.period.startsWith(String(this.year()))) { this.year.set(Number(r.period.slice(0, 4))); this.load(); }
        this.show(r);
        this.toast.show(this.i18n.t('nx.pe.calculated', { n: r.employees, period: this.periodLabel(r.period) }), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  recalculate(run: CalcRun): void {
    this.busy.set(true);
    this.api.recalculate(run.id).subscribe({ next: r => { this.show(r); this.toast.show(this.i18n.t('nx.pe.recalculated'), { type: 'success' }); }, error: e => this.fail(e) });
  }

  async validate(run: CalcRun): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.pe.confirmValidate', { period: this.periodLabel(run.period) }),
      message: this.i18n.t('nx.pe.confirmValidateText', { net: this.money(run.netPay) }),
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.validateCalc(run.id).subscribe({
      next: r => { this.show(r); this.toast.show(this.i18n.t('nx.pe.validated'), { type: 'success' }); },
      // Refused because the recalculated payslips differ (time, leave, salaries): the server kept them, show them for review.
      error: e => { this.fail(e); this.api.calc(run.id).subscribe({ next: r => this.show(r) }); },
    });
  }

  async reopen(run: CalcRun): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.pe.confirmReopen', { period: this.periodLabel(run.period) }),
      message: this.i18n.t('nx.pe.confirmReopenText'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.reopen(run.id).subscribe({ next: r => { this.show(r); this.toast.show(this.i18n.t('nx.pe.reopened'), { type: 'success' }); }, error: e => this.fail(e) });
  }

  async remove(run: CalcRun): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.pe.confirmDelete', { period: this.periodLabel(run.period) }), message: '', danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.removeCalc(run.id).subscribe({
      next: () => { this.busy.set(false); this.selected.set(null); this.runs.update(l => l.filter(x => x.id !== run.id)); },
      error: e => this.fail(e),
    });
  }

  openItems(run: CalcRun): void {
    this.itemsForm.set(run.items.map(i => ({
      uid: nextUid++, employeeId: i.employeeId, kind: i.kind, label: i.label ?? '',
      value: (this.isQuantity(i.kind) ? i.quantity : i.amount) ?? null,
    })));
    if (!run.items.length) this.addItem();
  }

  addItem(): void { this.itemsForm.update(rows => [...(rows ?? []), { uid: nextUid++, employeeId: null, kind: 'BONUS_TAXABLE', label: '', value: null }]); }
  removeItem(r: ItemRow): void { this.itemsForm.update(rows => (rows ?? []).filter(x => x.uid !== r.uid)); }
  isQuantity(k: PayrollItemKind): boolean { return QUANTITY_KINDS.includes(k); }
  itemsValid(rows: ItemRow[]): boolean {
    return rows.every(r => !!r.employeeId && r.value !== null && `${r.value}` !== ''
      && (ZERO_ALLOWED_KINDS.includes(r.kind) ? Number(r.value) >= 0 : Number(r.value) > 0));
  }
  /** A leaver's leave is paid on this month: its CNSS and IR treatment is to check with the accountant. */
  hasLeavePayout(run: CalcRun): boolean { return run.payslips.some(p => (p.warnings ?? []).includes('LEAVE_PAYOUT')); }

  saveItems(rows: ItemRow[]): void {
    const run = this.selected();
    if (!run) return;
    const items: PayrollItem[] = rows.map(r => payrollItem(r.employeeId!, r.kind, r.label, r.value));
    this.busy.set(true);
    this.api.saveItems(run.id, items).subscribe({ next: r => { this.itemsForm.set(null); this.show(r); this.toast.show(this.i18n.t('nx.pe.recalculated'), { type: 'success' }); }, error: e => this.fail(e) });
  }

  pdf(run: CalcRun, p: CalcPayslip): void {
    this.busy.set(true);
    this.api.payslipPdf(run.id, p.id).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, `bulletin-${run.period}-${p.employeeName.replace(/\s+/g, '-').toLowerCase()}.pdf`); },
      error: e => this.fail(e),
    });
  }

  zip(run: CalcRun): void {
    this.busy.set(true);
    this.api.payslipsZip(run.id).subscribe({ next: b => { this.busy.set(false); saveBlob(b, `bulletins-de-paie-${run.period}.zip`); }, error: e => this.fail(e) });
  }

  xlsx(run: Pick<CalcRun, 'id' | 'period'>): void {
    this.busy.set(true);
    this.api.calcXlsx(run.id, this.i18n.currentLang()).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, excelName(this.state.organization().name ?? '', this.i18n.t('nx.xl.file.payroll'), run.period)); },
      error: e => this.fail(e),
    });
  }

  /** Voice: the month open, else the latest of the year. */
  exportXlsx(): void {
    const open = this.selected();
    if (open) { this.xlsx(open); return; }
    this.api.calcs(this.year()).subscribe({
      next: list => {
        const run = latestRun(list ?? []);
        if (run) this.xlsx(run); else this.toast.show(this.i18n.t('nx.xl.noMonth'), { type: 'info' });
      },
      error: e => this.fail(e),
    });
  }

  openParameters(): void { this.openSettings('parameters'); }
  openSettings(tab: SettingsTab = 'parameters'): void { this.settingsTab.set(tab); }
  openSimulation(): void { this.simulationOpen.set(true); }

  /** Rates or elements changed: refresh the warning about unconfirmed parameters. */
  settingsChanged(): void {
    this.api.parameters().subscribe({ next: s => this.today.set(s), error: () => undefined });
  }

  /** The month's variables (voice): the open draft month, else the latest draft of the year. */
  openVariables(): void {
    const sel = this.selected();
    if (sel?.status === 'DRAFT') { this.variablesFor.set(sel); return; }
    const draft = latestRun(this.runs().filter(r => r.status === 'DRAFT'));
    if (draft) this.api.calc(draft.id).subscribe({ next: r => { this.show(r); this.variablesFor.set(r); }, error: e => this.fail(e) });
  }

  /** The breakdown of the month open, else of the latest month (voice), or of a given calculated month (from the entry). */
  openBreakdown(calcId?: string): void {
    const id = calcId ?? this.selected()?.id ?? latestRun(this.runs())?.id;
    if (!id) return;
    if (this.selected()?.id === id) { this.breakdownFor.set(this.selected()); return; }
    this.api.calc(id).subscribe({ next: r => { this.show(r); this.breakdownFor.set(r); }, error: e => this.fail(e) });
  }

  /** Voice: open the calculation form for a month (nothing is calculated until the person confirms). */
  computeFor(period: string): void {
    if (this.canWrite()) this.calcForm.set({ period, paymentDate: '' });
  }

  slipGroups(p: CalcPayslip): { key: string; lines: CalcPayslip['lines'] }[] {
    const order = ['GROSS', 'CONTRIBUTION', 'ADD_TO_NET', 'DEDUCT_FROM_NET', 'NET', 'EMPLOYER'];
    const out = new Map<string, CalcPayslip['lines']>();
    for (const l of p.lines) {
      const key = l.section === 'EMPLOYER' || l.code === 'EMPLOYER_TOTAL' ? 'EMPLOYER' : slipGroup(l);
      out.set(key, [...(out.get(key) ?? []), l]);
    }
    // The employer total closes the employer block.
    const employer = out.get('EMPLOYER');
    if (employer) out.set('EMPLOYER', [...employer.filter(l => l.code !== 'EMPLOYER_TOTAL'), ...employer.filter(l => l.code === 'EMPLOYER_TOTAL')]);
    return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([key, lines]) => ({ key, lines }));
  }

  runFigures(r: CalcRun): { label: string; value: number }[] {
    return [
      { label: 'nx.pe.fig.gross', value: r.grossSalaries }, { label: 'nx.pe.fig.social', value: r.employeeSocial },
      { label: 'nx.pe.fig.ir', value: r.incomeTax }, { label: 'nx.pe.fig.net', value: r.netPay },
      { label: 'nx.pe.fig.employer', value: r.employerSocial },
    ];
  }

  pct(r: number): string { return `${(Math.round(Number(r) * 1000000) / 10000).toLocaleString(this.i18n.currentLang())} %`; }

  periodLabel(p: string): string {
    const [y, m] = (p || '').split('-').map(Number);
    if (!y || !m) return p || '—';
    try {
      return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(this.i18n.currentLang(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
    } catch {
      return p;
    }
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}

