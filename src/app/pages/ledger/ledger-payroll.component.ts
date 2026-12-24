import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { PayrollApi, PayrollComputation, PayrollRun, PayrollRunRequest, monthEnd, payrollNet } from '../../services/domains/payroll.service';
import { round2 } from '../../services/domains/vat';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';

interface SplitRow { uid: number; costCenterId: string | null; percent: number | null }

interface PayrollForm {
  id?: string;
  period: string;
  date: string;
  /** The date was typed by hand, so a new period does not overwrite it. */
  dateManual: boolean;
  grossSalaries: number | null;
  employeeSocial: number | null;
  incomeTax: number | null;
  otherDeductions: number | null;
  employerSocial: number | null;
  notes: string;
  splits: SplitRow[];
}

interface PreviewLine { account: string; label: string; costCenter?: string | null; debit: number; credit: number }

let nextUid = 0;

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * General Ledger → Payroll: the month's payroll totals, typed as the payroll provider gives them or
 * computed from the employees (GET /payroll-runs/compute, which fills the form). Each run posts one OD entry: 6171 and 6174 debited (split by cost center
 * when asked), 4441, 4452 and 4432 credited. The bank transfers then clear those accounts.
 * Built but not reachable: the General Ledger page does not list this tab until its API ships.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-payroll',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent],
  template: `
    @if (!canRead()) {
      <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status"><app-icon name="lock" [size]="18" /><span>{{ 'nx.pr.runs.noAccess' | translate }}</span></p>
    } @else {
    <section class="card flex flex-wrap items-end gap-2 px-5 py-4">
      <label class="w-full min-w-0 min-[640px]:w-36"><span class="field-label">{{ 'ledger.vat.year' | translate }}</span>
        <select class="field num" [ngModel]="year()" (ngModelChange)="year.set(+$event); load()">
          @for (y of yearOptions; track y) { <option [ngValue]="y">{{ y }}</option> }
        </select></label>
      @if (canWrite()) {
        <button type="button" class="btn btn-black ms-auto" (click)="openForm()"><app-icon name="add" [size]="18" />{{ 'ledger.payroll.new' | translate }}</button>
      }
    </section>

    <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status"><app-icon name="info" [size]="18" /><span>{{ 'ledger.payroll.help' | translate }}</span></p>

    <section class="card px-3 pb-4 pt-4">
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.payroll.period' | translate }}</th>
            <th class="text-end">{{ 'ledger.payroll.gross' | translate }}</th>
            <th class="text-end">{{ 'ledger.payroll.net' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'ledger.payroll.employeeSocial' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'ledger.payroll.employerSocial' | translate }}</th>
            <th class="hidden text-end min-[640px]:table-cell">{{ 'ledger.payroll.incomeTax' | translate }}</th>
            <th>{{ 'ledger.payroll.entry' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (r of runs(); track r.id) {
              <tr>
                <td>
                  <div class="font-medium">{{ periodLabel(r.period) }}</div>
                  <div class="num text-[12px] text-secondary">{{ date(r.date) }}</div>
                </td>
                <td class="t-num whitespace-nowrap">{{ money(r.grossSalaries) }}</td>
                <td class="t-num whitespace-nowrap">{{ money(r.netPay) }}</td>
                <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(r.employeeSocial) }}</td>
                <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(r.employerSocial) }}</td>
                <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ money(r.incomeTax) }}</td>
                <td>
                  @if (r.entryId) {
                    <a class="font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: r.entryId }">{{ 'ledger.payroll.viewEntry' | translate }}</a>
                  } @else { — }
                </td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openForm(r)" [attr.aria-label]="'bank.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="remove(r)" [attr.aria-label]="'bank.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8">
                <app-empty-state icon="badge" [title]="'ledger.payroll.emptyTitle' | translate" [text]="'ledger.payroll.emptyText' | translate" />
              </td></tr>
            }
          </tbody>
          @if (runs().length) {
            <tfoot><tr class="bg-tile font-semibold">
              <td>{{ 'ledger.payroll.total' | translate }}</td>
              <td class="t-num whitespace-nowrap">{{ money(totals().gross) }}</td>
              <td class="t-num whitespace-nowrap">{{ money(totals().net) }}</td>
              <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(totals().employeeSocial) }}</td>
              <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(totals().employerSocial) }}</td>
              <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ money(totals().incomeTax) }}</td>
              <td colspan="2"></td>
            </tr></tfoot>
          }
        </table>
      </div>
    </section>
    }

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'ledger.payroll.editTitle' : 'ledger.payroll.new') | translate" [width]="760"
        [closeLabel]="'bank.cancel' | translate" (closed)="form.set(null)">
        <div class="card grid gap-4 p-4">
          <fieldset class="m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-0 min-[640px]:grid-cols-2" [disabled]="busy()">
            <label class="block"><span class="field-label">{{ 'ledger.payroll.period' | translate }}</span>
              <input type="month" class="field num" name="payroll-period" [ngModel]="f.period" (ngModelChange)="setPeriod(f, $event)" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.date' | translate }}</span>
              <input type="date" class="field num" name="payroll-date" [ngModel]="f.date" (ngModelChange)="f.date = $event; f.dateManual = true; touch()" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.gross' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="payroll-gross" [ngModel]="f.grossSalaries" (ngModelChange)="f.grossSalaries = num($event); touch()" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.employeeSocial' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="payroll-employee-social" [ngModel]="f.employeeSocial" (ngModelChange)="f.employeeSocial = num($event); touch()" />
              <span class="mt-1.5 block text-[12px] text-secondary">{{ 'ledger.payroll.employeeSocialHint' | translate }}</span></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.incomeTax' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="payroll-income-tax" [ngModel]="f.incomeTax" (ngModelChange)="f.incomeTax = num($event); touch()" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.otherDeductions' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="payroll-other" [ngModel]="f.otherDeductions" (ngModelChange)="f.otherDeductions = num($event); touch()" /></label>
            <label class="block"><span class="field-label">{{ 'ledger.payroll.employerSocial' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="payroll-employer-social" [ngModel]="f.employerSocial" (ngModelChange)="f.employerSocial = num($event); touch()" />
              <span class="mt-1.5 block text-[12px] text-secondary">{{ 'ledger.payroll.employerSocialHint' | translate }}</span></label>
            <div class="block">
              <span class="field-label">{{ 'ledger.payroll.net' | translate }}</span>
              <div class="num flex h-[42px] items-center rounded-[10px] bg-tile px-3.5 text-[14px] font-semibold" [class.text-danger]="net() < 0">{{ money(net()) }}</div>
              <span class="mt-1.5 block text-[12px] text-secondary">{{ 'ledger.payroll.netHint' | translate }}</span>
            </div>
          </fieldset>
          @if (net() < 0) { <p class="field-error" role="alert">{{ 'ledger.payroll.negativeNet' | translate }}</p> }

          <!-- Payroll calculation: fills the totals from the employees -->
          <div class="grid gap-2">
            <div class="flex flex-wrap items-center gap-2 rounded-[10px] bg-tile px-3.5 py-2.5">
              <app-icon name="calculate" [size]="18" />
              <span class="min-w-0 flex-1 text-[13px]">{{ 'nx.prc.hint' | translate }}</span>
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || computing() || !periodOk(f)" (click)="compute(f)">{{ (computing() ? 'nx.prc.computing' : 'nx.prc.compute') | translate }}</button>
            </div>
            @if (computation(); as c) {
              @if (c.payslips.length) {
                <div class="hscroll">
                  <table class="ptable [&_td]:py-2">
                    <thead><tr>
                      <th>{{ 'nx.prc.col.employee' | translate }}</th>
                      <th class="text-end">{{ 'ledger.payroll.gross' | translate }}</th>
                      <th class="hidden text-end min-[640px]:table-cell">{{ 'nx.prc.col.social' | translate }}</th>
                      <th class="text-end">{{ 'nx.prc.col.ir' | translate }}</th>
                      <th class="text-end">{{ 'ledger.payroll.net' | translate }}</th>
                      <th class="hidden text-end min-[768px]:table-cell">{{ 'nx.prc.col.employer' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (p of c.payslips; track p.employeeId) {
                        <tr>
                          <td>
                            <div class="font-medium">{{ p.name }}</div>
                            <div class="text-[12px] text-secondary">
                              @if (p.daysEmployed < p.daysInMonth) { {{ 'nx.prc.days' | translate: { n: p.daysEmployed, of: p.daysInMonth } }} · }
                              {{ 'nx.prc.dependents' | translate: { n: p.dependents } }}
                              @if (p.note === 'CHECK_EXEMPTION') { · <span class="text-conf-mid">{{ 'nx.prc.checkExemption' | translate }}</span> }
                            </div>
                          </td>
                          <td class="t-num whitespace-nowrap">{{ money(p.gross) }}</td>
                          <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell" [title]="'nx.prc.socialTitle' | translate: { cnss: money(p.cnssEmployee), amo: money(p.amoEmployee) }">{{ money(p.cnssEmployee + p.amoEmployee) }}</td>
                          <td class="t-num whitespace-nowrap" [title]="'nx.prc.irTitle' | translate: { taxable: money(p.netTaxable), family: money(p.familyReduction) }">{{ money(p.incomeTax) }}</td>
                          <td class="t-num whitespace-nowrap font-medium">{{ money(p.netPay) }}</td>
                          <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(p.employerSocial) }}</td>
                        </tr>
                      }
                      <tr class="bg-tile font-semibold">
                        <td>{{ 'ledger.payroll.total' | translate }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(c.grossSalaries) }}</td>
                        <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ money(c.employeeSocial) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(c.incomeTax) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(c.netPay) }}</td>
                        <td class="t-num hidden whitespace-nowrap min-[768px]:table-cell">{{ money(c.employerSocial) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p class="text-[12px] text-secondary">{{ 'nx.prc.caveat' | translate: { year: c.rulesYear } }}</p>
              } @else {
                <p class="text-[13px] text-secondary" role="status">{{ 'nx.prc.none' | translate: { period: periodLabel(c.period) } }}</p>
              }
            }
          </div>

          <!-- Cost center split -->
          <div class="grid gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <h4 class="me-auto text-[14px] font-semibold">{{ 'ledger.payroll.split' | translate }}</h4>
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !groups.costCenters().length" (click)="addSplit(f)"><app-icon name="add" [size]="16" />{{ 'ledger.payroll.addSplit' | translate }}</button>
            </div>
            <p class="text-[12px] text-secondary">{{ 'ledger.payroll.splitHint' | translate }}</p>
            @for (s of f.splits; track s.uid) {
              <div class="flex items-center gap-2">
                <select class="field min-w-0 flex-1" [name]="'payroll-split-center-' + s.uid" [ngModel]="s.costCenterId" (ngModelChange)="s.costCenterId = $event; touch()" [attr.aria-label]="'ledger.costCenter' | translate">
                  <option [ngValue]="null">{{ 'ledger.payroll.pickCostCenter' | translate }}</option>
                  @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                </select>
                <input type="number" min="0" max="100" step="0.01" class="field num w-24 text-end" [name]="'payroll-split-percent-' + s.uid" [ngModel]="s.percent" (ngModelChange)="s.percent = num($event); touch()" [attr.aria-label]="'ledger.payroll.percent' | translate" />
                <span class="text-[13px] text-secondary">%</span>
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="removeSplit(f, s)" [attr.aria-label]="'ledger.cutoff.remove' | translate"><app-icon name="delete" [size]="16" /></button>
              </div>
            }
            @if (f.splits.length) {
              <p class="num text-[12px]" [class]="splitTotal() > 100 ? 'text-danger' : 'text-secondary'">{{ 'ledger.payroll.splitTotal' | translate: { n: splitTotal() } }}</p>
            }
          </div>

          <label class="block"><span class="field-label">{{ 'ledger.payroll.notes' | translate }}</span>
            <textarea class="field h-auto py-2.5" name="payroll-notes" rows="2" maxlength="2000" [(ngModel)]="f.notes"></textarea></label>

          <!-- Entry preview -->
          <div class="grid gap-2">
            <h4 class="text-[14px] font-semibold">{{ 'ledger.payroll.preview' | translate }}</h4>
            <div class="hscroll">
              <table class="ptable [&_td]:py-2">
                <thead><tr>
                  <th>{{ 'ledger.account' | translate }}</th>
                  <th class="hidden min-[640px]:table-cell">{{ 'ledger.costCenter' | translate }}</th>
                  <th class="text-end">{{ 'ledger.debit' | translate }}</th>
                  <th class="text-end">{{ 'ledger.credit' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (l of preview(); track $index) {
                    <tr>
                      <td><span class="num font-medium">{{ l.account }}</span> <span class="text-secondary">{{ l.label }}</span></td>
                      <td class="t-muted hidden min-[640px]:table-cell">{{ l.costCenter || '' }}</td>
                      <td class="t-num whitespace-nowrap">{{ l.debit ? money(l.debit) : '' }}</td>
                      <td class="t-num whitespace-nowrap">{{ l.credit ? money(l.credit) : '' }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4" class="t-muted text-center">{{ 'ledger.payroll.previewEmpty' | translate }}</td></tr>
                  }
                  @if (preview().length) {
                    <tr class="bg-tile font-semibold">
                      <td>{{ 'ledger.payroll.total' | translate }}</td>
                      <td class="hidden min-[640px]:table-cell"></td>
                      <td class="t-num whitespace-nowrap">{{ money(previewTotals().debit) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(previewTotals().credit) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !valid()" (click)="save(f)">{{ (f.id ? 'ledger.payroll.saveRepost' : 'ledger.payroll.post') | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class LedgerPayrollComponent implements OnInit {
  private api = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  readonly groups = inject(LedgerGroupsStore);

  readonly yearOptions = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);
  year = signal(new Date().getFullYear());
  runs = signal<PayrollRun[]>([]);
  busy = signal(false);
  form = signal<PayrollForm | null>(null);
  /** The calculation shown in the form; cleared when the period changes. */
  computation = signal<PayrollComputation | null>(null);
  computing = signal(false);
  /** Bumped on each form edit, so the computed preview follows the plain form object. */
  private version = signal(0);

  totals = computed(() => this.runs().reduce((t, r) => ({
    gross: t.gross + (Number(r.grossSalaries) || 0),
    net: t.net + (Number(r.netPay) || 0),
    employeeSocial: t.employeeSocial + (Number(r.employeeSocial) || 0),
    employerSocial: t.employerSocial + (Number(r.employerSocial) || 0),
    incomeTax: t.incomeTax + (Number(r.incomeTax) || 0),
  }), { gross: 0, net: 0, employeeSocial: 0, employerSocial: 0, incomeTax: 0 }));

  net = computed(() => {
    this.version();
    const f = this.form();
    return f ? payrollNet({
      grossSalaries: f.grossSalaries ?? 0, employeeSocial: f.employeeSocial ?? 0,
      incomeTax: f.incomeTax ?? 0, otherDeductions: f.otherDeductions ?? 0,
    }) : 0;
  });

  splitTotal = computed(() => {
    this.version();
    return round2((this.form()?.splits ?? []).reduce((s, r) => s + (Number(r.percent) || 0), 0));
  });

  /** The entry the run will post, as the contract's table lays it out. */
  preview = computed<PreviewLine[]>(() => {
    this.version();
    const f = this.form();
    if (!f) return [];
    const gross = Number(f.grossSalaries) || 0;
    const employer = Number(f.employerSocial) || 0;
    const employee = Number(f.employeeSocial) || 0;
    const ir = Number(f.incomeTax) || 0;
    const other = Number(f.otherDeductions) || 0;
    const net = this.net();
    const t = (k: string) => this.i18n.t(k);
    const splits = f.splits.filter(s => s.costCenterId && (Number(s.percent) || 0) > 0);
    const out: PreviewLine[] = [];
    const debit = (account: string, label: string, amount: number) => {
      if (!amount) return;
      let rest = amount;
      for (const s of splits) {
        const part = round2(amount * (Number(s.percent) || 0) / 100);
        if (!part) continue;
        rest = round2(rest - part);
        out.push({ account, label, costCenter: this.centerCode(s.costCenterId), debit: part, credit: 0 });
      }
      if (rest) out.push({ account, label, debit: rest, credit: 0 });
    };
    debit('6171', t('ledger.payroll.acc6171'), gross);
    debit('6174', t('ledger.payroll.acc6174'), employer);
    const credit = (account: string, label: string, amount: number) => { if (amount) out.push({ account, label, debit: 0, credit: amount }); };
    credit('4441', t('ledger.payroll.acc4441'), round2(employee + employer));
    credit('4452', t('ledger.payroll.acc4452'), ir);
    credit('4432', t('ledger.payroll.accOther'), other);
    credit('4432', t('ledger.payroll.acc4432'), net);
    return out;
  });

  previewTotals = computed(() => this.preview().reduce((t, l) => ({ debit: round2(t.debit + l.debit), credit: round2(t.credit + l.credit) }), { debit: 0, credit: 0 }));

  ngOnInit(): void {
    if (!this.canRead()) return;
    this.groups.ensure(true);
    this.load();
  }

  /** The ledger opens this tab to its readers too; the runs themselves need the payroll right. */
  canRead(): boolean { return this.state.hasAuthority('PAYROLL_READ'); }

  /** As the API: payroll rights save a run and post its entry; the ledger right alone doesn't. */
  canWrite(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  load(): void {
    const year = this.year();
    this.api.list(year).subscribe({
      next: list => { if (this.year() === year) this.runs.set([...(list ?? [])].sort((a, b) => a.period.localeCompare(b.period))); },
      error: e => this.fail(e),
    });
  }

  openForm(r?: PayrollRun): void {
    const period = r?.period ?? this.nextPeriod();
    this.form.set({
      id: r?.id, period, date: r?.date ?? monthEnd(period), dateManual: !!r?.date && r.date !== monthEnd(period),
      grossSalaries: r?.grossSalaries ?? null, employeeSocial: r?.employeeSocial ?? null, incomeTax: r?.incomeTax ?? null,
      otherDeductions: r?.otherDeductions ?? 0, employerSocial: r?.employerSocial ?? null, notes: r?.notes ?? '',
      splits: (r?.costCenterAllocations ?? []).map(a => ({ uid: ++nextUid, costCenterId: a.costCenterId, percent: a.percent })),
    });
    this.computation.set(null);
    this.touch();
  }

  /** Voice: opens the period's run (or a new one) and computes it from the employees. */
  computeFor(period: string): void {
    if (!this.canWrite() || !/^\d{4}-\d{2}$/.test(period)) return;
    const year = Number(period.slice(0, 4));
    this.year.set(year);
    this.api.list(year).subscribe({
      next: list => {
        this.runs.set([...(list ?? [])].sort((a, b) => a.period.localeCompare(b.period)));
        const existing = this.runs().find(r => r.period === period);
        this.openForm(existing);
        const f = this.form();
        if (!f) return;
        if (!existing) this.setPeriod(f, period);
        this.compute(f);
      },
      error: e => this.fail(e),
    });
  }

  periodOk(f: PayrollForm): boolean { return /^\d{4}-\d{2}$/.test(f.period); }

  /** Fills the totals and the cost center split from the employees' computed month; other deductions stay. */
  compute(f: PayrollForm): void {
    if (!this.periodOk(f)) return;
    const period = f.period;
    this.computing.set(true);
    this.api.compute(period).subscribe({
      next: c => {
        this.computing.set(false);
        if (this.form() !== f || f.period !== period) return;
        this.computation.set(c);
        if (!c.payslips.length) return;
        f.grossSalaries = c.grossSalaries;
        f.employeeSocial = c.employeeSocial;
        f.incomeTax = c.incomeTax;
        f.employerSocial = c.employerSocial;
        if (c.costCenterAllocations.length) {
          f.splits = c.costCenterAllocations.map(a => ({ uid: ++nextUid, costCenterId: a.costCenterId, percent: a.percent }));
        }
        this.touch();
      },
      error: e => { this.computing.set(false); this.fail(e); },
    });
  }

  /** The month after the last run of the year shown, or this month. */
  private nextPeriod(): string {
    const last = this.runs().at(-1)?.period;
    if (!last) return this.year() === new Date().getFullYear() ? currentPeriod() : `${this.year()}-01`;
    const [y, m] = last.split('-').map(Number);
    return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  }

  setPeriod(f: PayrollForm, period: string): void {
    f.period = period;
    if (!f.dateManual && period) f.date = monthEnd(period);
    this.computation.set(null);
    this.touch();
  }

  addSplit(f: PayrollForm): void {
    f.splits = [...f.splits, { uid: ++nextUid, costCenterId: null, percent: null }];
    this.touch();
  }

  removeSplit(f: PayrollForm, s: SplitRow): void {
    f.splits = f.splits.filter(x => x.uid !== s.uid);
    this.touch();
  }

  touch(): void { this.version.update(v => v + 1); }

  num(v: unknown): number | null { return v === '' || v === null || v === undefined ? null : Number(v); }

  valid(): boolean {
    this.version();
    const f = this.form();
    if (!f || !/^\d{4}-\d{2}$/.test(f.period)) return false;
    if (!(Number(f.grossSalaries) > 0)) return false;
    if (this.net() < 0 || this.splitTotal() > 100) return false;
    // A split row needs both a cost center and a percentage, or neither (it is then ignored).
    return f.splits.every(s => !!s.costCenterId === Number(s.percent) > 0);
  }

  save(f: PayrollForm): void {
    const body: PayrollRunRequest = {
      period: f.period,
      date: f.date || null,
      grossSalaries: round2(Number(f.grossSalaries) || 0),
      employeeSocial: round2(Number(f.employeeSocial) || 0),
      incomeTax: round2(Number(f.incomeTax) || 0),
      otherDeductions: round2(Number(f.otherDeductions) || 0),
      employerSocial: round2(Number(f.employerSocial) || 0),
      costCenterAllocations: f.splits.filter(s => s.costCenterId && Number(s.percent) > 0)
        .map(s => ({ costCenterId: s.costCenterId!, percent: round2(Number(s.percent)) })),
      notes: f.notes.trim() || null,
    };
    this.busy.set(true);
    this.api.save(body, f.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('ledger.payroll.saved'), { type: 'success' });
        const y = Number(body.period.slice(0, 4));
        if (y !== this.year()) this.year.set(y);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(r: PayrollRun): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.payroll.confirmDelete', { period: this.periodLabel(r.period) }),
      message: this.i18n.t('ledger.payroll.confirmDeleteText'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.remove(r.id).subscribe({
      next: () => { this.busy.set(false); this.toast.show(this.i18n.t('ledger.payroll.deleted'), { type: 'success' }); this.load(); },
      error: e => this.fail(e),
    });
  }

  private centerCode(id: string | null): string | null {
    const c = id ? this.groups.costCenters().find(x => x.id === id) : null;
    return c ? `${c.code} · ${c.name}` : null;
  }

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
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.closing.error'), { type: 'error' });
  }
}
