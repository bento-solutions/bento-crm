import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { AttachmentsComponent } from '../../shared/attachments.component';
import { LedgerEntryLinkComponent } from '../ledger/ledger-entry-link.component';
import {
  ExpenseReport, ExpenseReportInput, ExpenseReportLine, ExpenseReportLineInput, ExpenseReportsApi, ReimbursementMethod,
} from '../../services/domains/expense-reports.service';
import { ExpensesApi } from '../../services/domains/expenses.service';
import { BankAccount, BankApi } from '../../services/domains/bank.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { round2, vatFraction } from '../../services/domains/vat';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { saveBlob, todayIso } from '../delivery-notes/delivery-note-labels';
import { DEFAULT_EXPENSE_CATEGORIES, expenseReportBadge } from './expense-report-labels';
import { DimensionFieldsComponent } from '../../shared/dimension-fields.component';
import { DimensionChipsComponent } from '../../shared/dimension-chips.component';
import { DimensionValues, Dimensions, emptyDimensions } from '../../services/domains/dimensions';
import { PageComponent } from '../../kit/page.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { voicePick } from '../../voice/commands/documents.pick';

const OTHER_EMPLOYEE = '__other';

interface HeaderForm {
  /** An org user's id, or OTHER_EMPLOYEE for a name typed by hand. */
  employeeChoice: string;
  employeeName: string;
  title: string;
  periodFrom: string;
  periodTo: string;
  costCenterId: string | null;
  notes: string;
}

interface LineForm {
  id?: string;
  expenseDate: string;
  category: string;
  description: string;
  vendorName: string;
  reference: string;
  amount: number | null;
  vatCode: string | null;
  vatAmount: number | null;
  costCenterId: string | null;
  dims: Dimensions;
  dimNames?: DimensionValues | null;
}

interface ReimburseForm {
  date: string;
  method: ReimbursementMethod;
  bankAccountId: string | null;
}

function monthBounds(): { from: string; to: string } {
  const d = new Date();
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

/**
 * One expense report (note de frais): the employee and period, its lines (each an expense with its
 * receipts), totals, and the post → reimburse flow. /finance/expense-reports/new starts a new one.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-expense-report',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, EmptyStateComponent, AttachmentsComponent, LedgerEntryLinkComponent, DimensionFieldsComponent, DimensionChipsComponent],
  template: `
    <app-page [label]="pageTitle()" [figure]="heroFigure()" [trailing]="heroTrailing()"
      [action]="!report() && !loadError() && canWrite() ? ('expenseReports.create' | translate) : ''" [actionDisabled]="busy() || !headerValid()" (act)="saveHeader()">
      <div class="mb-2 flex flex-wrap items-center gap-1">
        <a routerLink="/finance/expense-reports" class="btn btn-white btn-sm me-auto">
          <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'expenseReports.back' | translate }}</a>
        @if (report(); as r) {
          <span class="chip me-1" [class]="badge(r.status)">{{ ('expenseReports.statusName.' + r.status) | translate }}</span>
          @if (r.status === 'DRAFT' && canWrite()) {
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="cancelReport()">{{ 'expenseReports.cancelReport' | translate }}</button>
            <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !headerValid()" (click)="saveHeader()"><app-icon name="save" [size]="16" /> {{ 'expenseReports.save' | translate }}</button>
            <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !headerValid() || !r.lines.length || linesMissingCostCenter()" (click)="post()"
                    [attr.title]="r.lines.length ? (linesMissingCostCenter() ? ('expenseReports.linesMissingCostCenter' | translate) : null) : ('expenseReports.postNeedsLines' | translate)"><app-icon name="task_alt" [size]="16" /> {{ 'expenseReports.post' | translate }}</button>
          }
          @if (deletable()) {
            <button type="button" class="btn btn-white btn-sm text-danger" data-testid="delete-report" [disabled]="busy()" (click)="deleteReport()"><app-icon name="delete" [size]="16" /> {{ 'nx.tdoc.rep.delete' | translate }}</button>
          }
          @if (r.status === 'POSTED' && canWrite()) {
            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="unpost()"><app-icon name="undo" [size]="16" /> {{ 'expenseReports.unpost' | translate }}</button>
            <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openReimburse()"><app-icon name="payments" [size]="16" /> {{ 'expenseReports.reimburse' | translate }}</button>
          }
          @if (r.status === 'POSTED' || r.status === 'REIMBURSED') {
            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="downloadPdf(r)"><app-icon name="picture_as_pdf" [size]="16" /> {{ 'expenseReports.pdf' | translate }}</button>
          }
        }
      </div>

      <p class="mb-2 flex items-start gap-2 text-[13px] text-secondary">
        <app-icon name="info" [size]="16" class="mt-0.5 flex-none text-faint" /><span><span data-record-title>{{ report()?.title || ('expenseReports.subtitle' | translate) }}</span> · {{ 'expenseReports.help' | translate }}</span>
      </p>

      @if (loadError()) {
        <section class="card px-5 py-4">
          <app-empty-state icon="error_outline" [title]="'expenseReports.notFound' | translate" [text]="loadError()!" />
        </section>
      } @else {
        <section class="card mb-2 px-5 py-4">
          <h2 class="card-title mb-3">{{ 'expenseReports.header' | translate }}</h2>
          <fieldset class="grid gap-3 border-0 p-0 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3" [disabled]="!editable()">
            <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.employee' | translate }} *</span>
              <select class="field" [ngModel]="head().employeeChoice" (ngModelChange)="pickEmployee($event)">
                <option value="">{{ 'expenseReports.pickEmployee' | translate }}</option>
                @for (u of users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
                <option [value]="OTHER">{{ 'expenseReports.otherEmployee' | translate }}</option>
              </select></label>
            @if (head().employeeChoice === OTHER) {
              <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.employeeName' | translate }} *</span>
                <input class="field" maxlength="255" [ngModel]="head().employeeName" (ngModelChange)="patchHead({ employeeName: $event })" /></label>
            }
            <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.titleField' | translate }}</span>
              <input class="field" maxlength="255" [ngModel]="head().title" (ngModelChange)="patchHead({ title: $event })"
                     [placeholder]="'expenseReports.titlePlaceholder' | translate" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.periodFrom' | translate }}</span>
              <input type="date" class="field num" [ngModel]="head().periodFrom" (ngModelChange)="patchHead({ periodFrom: $event })" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.periodTo' | translate }}</span>
              <input type="date" class="field num" [ngModel]="head().periodTo" (ngModelChange)="patchHead({ periodTo: $event })" /></label>
            @if (groups.enabled()) {
              <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.defaultCostCenter' | translate }}</span>
                <select class="field" [ngModel]="head().costCenterId" (ngModelChange)="patchHead({ costCenterId: $event })">
                  <option [ngValue]="null">{{ 'ledger.groups.noCostCenter' | translate }}</option>
                  @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                </select></label>
            }
            <label class="block min-w-0 min-[640px]:col-span-2 min-[1024px]:col-span-3"><span class="field-label">{{ 'expenseReports.notes' | translate }}</span>
              <textarea class="field" rows="2" [ngModel]="head().notes" (ngModelChange)="patchHead({ notes: $event })"></textarea></label>
          </fieldset>
          @if (periodInvalid()) { <p class="field-error mt-3" role="alert">{{ 'expenseReports.periodInvalid' | translate }}</p> }
          @if (editable() && linesMissingCostCenter()) { <p class="field-error mt-3" role="alert">{{ 'expenseReports.linesMissingCostCenter' | translate }}</p> }
        </section>

        <section class="card mb-2 px-3 pb-4 pt-4">
          <div class="flex items-center justify-between gap-2 px-2 pb-2">
            <h2 class="card-title">{{ 'expenseReports.lines' | translate }}</h2>
            @if (report() && editable()) {
              <button type="button" class="btn btn-white btn-sm" (click)="openLine()"><app-icon name="add" [size]="16" /> {{ 'expenseReports.addLine' | translate }}</button>
            }
          </div>
          @if (!report()) {
            <p class="px-2 py-6 text-[13px] text-secondary">{{ 'expenseReports.saveFirst' | translate }}</p>
          } @else {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'expenses.date' | translate }}</th>
                  <th>{{ 'expenses.category' | translate }}</th>
                  <th>{{ 'expenses.description' | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'expenses.vendor' | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'expenseReports.reference' | translate }}</th>
                  <th class="text-end">{{ 'expenseReports.ttc' | translate }}</th>
                  <th class="hidden min-[768px]:table-cell">{{ 'expenses.vatCode' | translate }}</th>
                  <th class="hidden text-end min-[640px]:table-cell">{{ 'expenseReports.vat' | translate }}</th>
                  @if (groups.enabled()) { <th class="hidden min-[768px]:table-cell">{{ 'ledger.costCenter' | translate }}</th> }
                  <th><span class="sr-only">{{ 'expenseReports.receipts' | translate }}</span></th>
                  <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (l of report()!.lines; track l.id) {
                    <tr>
                      <td class="t-muted num whitespace-nowrap">{{ date(l.expenseDate) }}</td>
                      <td><span class="chip chip-neutral">{{ categoryLabel(l.category) }}</span></td>
                      <td class="max-w-64"><div class="truncate">{{ l.description || '—' }}</div>
                        <app-dimension-chips [value]="l.dims" /></td>
                      <td class="hidden max-w-40 truncate min-[1024px]:table-cell">{{ l.vendorName || '—' }}</td>
                      <td class="t-muted hidden min-[1024px]:table-cell">{{ l.reference || '—' }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(l.amount) }}</td>
                      <td class="t-muted hidden min-[768px]:table-cell">{{ l.vatCode ? groups.vatLabel(l.vatCode) : '—' }}</td>
                      <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ money(l.vatAmount ?? 0) }}</td>
                      @if (groups.enabled()) { <td class="num hidden min-[768px]:table-cell" [class]="!l.costCenterId && !report()!.costCenterId ? 'text-danger' : 't-muted'">{{ costCenterCode(l.costCenterId) }}</td> }
                      <td>
                        <button type="button" class="btn btn-white btn-sm gap-1 px-2" (click)="receiptsFor.set(l)"
                                [attr.title]="'expenseReports.receipts' | translate" [attr.aria-label]="'expenseReports.receipts' | translate">
                          <app-icon name="attach_file" [size]="16" />
                          @if (l.attachmentCount) { <span class="num text-[12px] font-semibold">{{ l.attachmentCount }}</span> }
                        </button>
                      </td>
                      <td class="whitespace-nowrap text-end">
                        @if (editable()) {
                          <button type="button" class="btn btn-ghost btn-sm" (click)="openLine(l)">{{ 'expenses.edit' | translate }}</button>
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" [disabled]="busy()" (click)="removeLine(l)"
                                  [attr.aria-label]="'expenses.delete' | translate" [title]="'expenses.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td [attr.colspan]="groups.enabled() ? 11 : 10">
                      <app-empty-state icon="receipt_long" [title]="'expenseReports.noLines' | translate" [text]="'expenseReports.noLinesText' | translate" />
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="mt-2 flex flex-wrap justify-end gap-2 px-2">
              <div class="tile-white px-4 py-2 text-[13px]"><span class="text-secondary">{{ 'expenseReports.ht' | translate }}</span> <span class="num ms-1 font-semibold">{{ money(report()!.totals.ht) }}</span></div>
              <div class="tile-white px-4 py-2 text-[13px]"><span class="text-secondary">{{ 'expenseReports.vat' | translate }}</span> <span class="num ms-1 font-semibold">{{ money(report()!.totals.vat) }}</span></div>
              <div class="tile-white px-4 py-2 text-[13px]"><span class="text-secondary">{{ 'expenseReports.ttc' | translate }}</span> <span class="num ms-1 font-semibold">{{ money(report()!.totals.ttc) }}</span></div>
            </div>
          }
        </section>

        @if (report(); as r) {
          <div class="grid gap-2 min-[1024px]:grid-cols-2">
            <section class="card px-5 py-4">
              <app-attachments ownerEntityType="EXPENSE_REPORT" [ownerEntityId]="r.id" [canWrite]="canWrite() && r.status !== 'CANCELLED'" />
            </section>
            @if (r.status === 'POSTED' || r.status === 'REIMBURSED') {
              <section class="card px-5 py-4">
                <h2 class="card-title mb-3">{{ 'expenseReports.entries' | translate }}</h2>
                <div class="grid gap-2 text-[13px]">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-secondary">{{ 'ledger.source.EXPENSE_REPORT' | translate }}@if (r.postedAt) { · <span class="num">{{ date(r.postedAt) }}</span> }</span>
                    <app-ledger-entry-link sourceType="EXPENSE_REPORT" [sourceId]="r.id" />
                  </div>
                  @if (r.status === 'REIMBURSED') {
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-secondary">{{ 'ledger.source.EXPENSE_REPORT_REIMB' | translate }}@if (r.reimbursedAt) { · <span class="num">{{ date(r.reimbursedAt) }}</span> }@if (r.reimbursementMethod) { · {{ ('expenseReports.method.' + r.reimbursementMethod) | translate }} }</span>
                      <app-ledger-entry-link sourceType="EXPENSE_REPORT_REIMB" [sourceId]="r.id" />
                    </div>
                  }
                </div>
              </section>
            }
          </div>
        }
      }
    </app-page>

    <!-- One line (an expense) -->
    <app-dialog [open]="!!line()" [title]="(line()?.id ? 'expenseReports.editLine' : 'expenseReports.addLine') | translate" [width]="680"
                [closeLabel]="'expenses.cancel' | translate" (closed)="line.set(null)">
      @if (line(); as f) {
        <div class="card max-h-[70dvh] overflow-y-auto p-4">
          <div class="grid grid-cols-2 gap-3">
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.date' | translate }} *</span>
              <input type="date" class="field num" [(ngModel)]="f.expenseDate" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.category' | translate }} *</span>
              <select class="field" [(ngModel)]="f.category">
                @for (c of categories(); track c) { <option [value]="c">{{ categoryLabel(c) }}</option> }
              </select></label>
            <label class="col-span-2 block min-w-0"><span class="field-label">{{ 'expenses.description' | translate }}</span>
              <input class="field" maxlength="255" [(ngModel)]="f.description" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.vendor' | translate }}</span>
              <input class="field" maxlength="255" [(ngModel)]="f.vendorName" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenseReports.reference' | translate }}</span>
              <input class="field" maxlength="100" [(ngModel)]="f.reference" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.amountTtc' | translate }} *</span>
              <input type="number" min="0" step="0.01" class="field num" [ngModel]="f.amount" (ngModelChange)="f.amount = $event; recomputeVat(f)" /></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.vatCode' | translate }}</span>
              <select class="field" [ngModel]="f.vatCode" (ngModelChange)="f.vatCode = $event; recomputeVat(f)">
                <option [ngValue]="null">{{ 'expenses.vatCodeAuto' | translate }}</option>
                @for (c of groups.vatCodes(); track c.code) { <option [ngValue]="c.code">{{ groups.vatLabel(c.code) }}</option> }
              </select></label>
            <label class="block min-w-0"><span class="field-label">{{ 'expenses.vatIncluded' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.vatAmount" />
              @if (vatTooHigh(f)) { <span class="field-error mt-1 block" role="alert">{{ 'expenses.vatTooHigh' | translate }}</span> }</label>
            @if (groups.enabled()) {
              <label class="block min-w-0"><span class="field-label">{{ 'ledger.costCenter' | translate }}@if (!reportCostCenter()) { * }</span>
                <select class="field" [(ngModel)]="f.costCenterId" [attr.aria-invalid]="!f.costCenterId && !reportCostCenter()">
                  @if (reportCostCenter(); as rc) {
                    <option [ngValue]="null">{{ 'expenseReports.reportCostCenterNamed' | translate: { code: rc.code } }}</option>
                  } @else {
                    <option [ngValue]="null">{{ 'expenses.pickCostCenter' | translate }}</option>
                  }
                  @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                </select>
                @if (!f.costCenterId && !reportCostCenter()) { <span class="field-error mt-1 block">{{ 'expenseReports.lineNeedsCostCenter' | translate }}</span> }</label>
            }
            <div class="col-span-2">
              <app-dimension-fields [(value)]="f.dims" [names]="f.dimNames ?? null" />
            </div>
          </div>
          @if (!f.id) { <p class="mt-3 text-[12px] text-secondary">{{ 'expenseReports.receiptAfterSave' | translate }}</p> }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="line.set(null)">{{ 'expenses.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !lineValid(f)" (click)="saveLine(f)">{{ 'expenses.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- The receipts of one line -->
    <app-dialog [open]="!!receiptsFor()" [title]="receiptsTitle()" [width]="560" [closeLabel]="'expenses.close' | translate" (closed)="closeReceipts()">
      @if (receiptsFor(); as l) {
        <div class="card p-4">
          <app-attachments ownerEntityType="EXPENSE" [ownerEntityId]="l.id" [canWrite]="editable()" />
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="closeReceipts()">{{ 'expenses.close' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Reimburse the employee -->
    <app-dialog [open]="!!reimburseForm()" [title]="'expenseReports.reimburseTitle' | translate" [subtitle]="reimburseHint()" [width]="480"
                [closeLabel]="'expenses.cancel' | translate" (closed)="reimburseForm.set(null)">
      @if (reimburseForm(); as f) {
        <div class="card grid gap-3 p-4">
          <label class="block"><span class="field-label">{{ 'expenses.date' | translate }} *</span>
            <input type="date" class="field num" [(ngModel)]="f.date" /></label>
          <label class="block"><span class="field-label">{{ 'expenseReports.methodLabel' | translate }}</span>
            <select class="field" [(ngModel)]="f.method">
              <option value="BANK_TRANSFER">{{ 'expenseReports.method.BANK_TRANSFER' | translate }}</option>
              <option value="CASH">{{ 'expenseReports.method.CASH' | translate }}</option>
            </select></label>
          @if (f.method === 'BANK_TRANSFER') {
            <label class="block"><span class="field-label">{{ 'expenseReports.bankAccount' | translate }} *</span>
              <select class="field" [(ngModel)]="f.bankAccountId">
                <option [ngValue]="null">—</option>
                @for (a of bankAccounts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }
              </select></label>
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="reimburseForm.set(null)">{{ 'expenses.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.date || (f.method === 'BANK_TRANSFER' && !f.bankAccountId)" (click)="reimburse(f)">{{ 'expenseReports.reimburse' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class ExpenseReportComponent implements OnInit {
  private api = inject(ExpenseReportsApi);
  private expensesApi = inject(ExpensesApi);
  private bankApi = inject(BankApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  groups = inject(LedgerGroupsStore);

  readonly OTHER = OTHER_EMPLOYEE;

  /** null while the report is new (not saved yet). */
  report = signal<ExpenseReport | null>(null);
  loadError = signal<string | null>(null);
  head = signal<HeaderForm>(this.emptyHead());
  line = signal<LineForm | null>(null);
  receiptsFor = signal<ExpenseReportLine | null>(null);
  reimburseForm = signal<ReimburseForm | null>(null);
  bankAccounts = signal<BankAccount[]>([]);
  busy = signal(false);
  categories = signal<string[]>(DEFAULT_EXPENSE_CATEGORIES);

  users = computed(() => this.state.users().filter(u => u.isActive !== false));
  /** Lines and header can change only on a draft (or a report not saved yet). */
  editable = computed(() => this.canWrite() && (!this.report() || this.report()!.status === 'DRAFT'));
  /** A cancelled report goes only when it never got a number: a numbered one explains its place in the sequence. */
  deletable = computed(() => { const r = this.report(); return !!r && r.status === 'CANCELLED' && !r.number && this.canWrite(); });
  pageTitle = computed(() => {
    const r = this.report();
    if (!r) return this.i18n.t('expenseReports.new');
    return `${this.i18n.t('expenseReports.one')} ${r.number || this.i18n.t('expenseReports.draftNumber')}`;
  });
  periodInvalid = computed(() => {
    const h = this.head();
    return !!h.periodFrom && !!h.periodTo && h.periodFrom > h.periodTo;
  });
  headerValid = computed(() => !!this.employeeName().trim() && !this.periodInvalid());
  /** The saved report's default cost center, which a line without its own uses. */
  reportCostCenter = computed(() => {
    const id = this.report()?.costCenterId;
    if (!id) return null;
    return this.groups.costCenters().find(c => c.id === id) ?? { id, code: '—', name: '' };
  });
  /** A line has no cost center and the report (as on screen) has no default: posting would fail. */
  linesMissingCostCenter = computed(() => {
    const r = this.report();
    if (!r || !this.groups.enabled() || this.head().costCenterId) return false;
    return r.lines.some(l => !l.costCenterId);
  });

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_CREATE'); }

  ngOnInit(): void {
    this.groups.ensure(true);
    const { from, to } = monthBounds();
    this.expensesApi.summary(`${from.slice(0, 4)}-01-01`, to).subscribe({
      next: s => { if (s?.categories?.length) this.categories.set(s.categories); },
      error: () => { /* the default list stays */ },
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = p.get('id');
      if (!id || id === 'new') {
        this.report.set(null);
        this.head.set(this.emptyHead());
        this.state.breadcrumbLabel.set(this.i18n.t('expenseReports.new'));
      } else if (id !== this.report()?.id) {
        this.load(id, true);
      }
    });
  }

  private emptyHead(): HeaderForm {
    const { from, to } = monthBounds();
    return { employeeChoice: '', employeeName: '', title: '', periodFrom: from, periodTo: to, costCenterId: null, notes: '' };
  }

  private load(id: string, resetHead: boolean): void {
    this.api.getOne(id).subscribe({
      next: r => {
        this.loadError.set(null);
        this.report.set(r);
        if (resetHead) this.head.set(this.headFrom(r));
        this.state.breadcrumbLabel.set(r.number || this.i18n.t('expenseReports.one'));
      },
      error: e => this.loadError.set(errorDetail(e) || this.i18n.t('expenseReports.error')),
    });
  }

  private headFrom(r: ExpenseReport): HeaderForm {
    const known = r.employeeUserId && this.state.users().some(u => u.id === r.employeeUserId);
    return {
      employeeChoice: known ? r.employeeUserId! : (r.employeeName ? OTHER_EMPLOYEE : ''),
      employeeName: r.employeeName ?? '',
      title: r.title ?? '',
      periodFrom: r.periodFrom ?? '',
      periodTo: r.periodTo ?? '',
      costCenterId: r.costCenterId,
      notes: r.notes ?? '',
    };
  }

  patchHead(change: Partial<HeaderForm>): void {
    this.head.update(h => ({ ...h, ...change }));
  }

  /** Picking a user fills the name from them; "someone else" keeps a name typed by hand. */
  pickEmployee(choice: string): void {
    const u = this.state.users().find(x => x.id === choice);
    this.head.update(h => ({ ...h, employeeChoice: choice, employeeName: u ? u.displayName : (choice === OTHER_EMPLOYEE ? (h.employeeChoice === OTHER_EMPLOYEE ? h.employeeName : '') : '') }));
  }

  private employeeName(): string {
    const h = this.head();
    if (h.employeeChoice === OTHER_EMPLOYEE) return h.employeeName;
    return this.state.users().find(u => u.id === h.employeeChoice)?.displayName ?? h.employeeName;
  }

  private headerInput(): ExpenseReportInput {
    const h = this.head();
    const userId = h.employeeChoice && h.employeeChoice !== OTHER_EMPLOYEE ? h.employeeChoice : null;
    return {
      employeeUserId: userId,
      employeeName: this.employeeName().trim(),
      title: h.title.trim() || null,
      periodFrom: h.periodFrom || null,
      periodTo: h.periodTo || null,
      notes: h.notes.trim() || null,
      costCenterId: h.costCenterId,
    };
  }

  async saveHeader(silent = false): Promise<boolean> {
    if (!this.headerValid()) return false;
    this.busy.set(true);
    const id = this.report()?.id ?? null;
    try {
      const saved = await firstValueFrom(this.api.save(this.headerInput(), id));
      this.busy.set(false);
      if (!silent) this.toast.show(this.i18n.t('expenseReports.saved'), { type: 'success' });
      if (!id) {
        this.report.set({ ...saved, lines: saved.lines ?? [] });
        this.router.navigate(['/finance/expense-reports', saved.id], { replaceUrl: true });
      }
      this.load(saved.id || id!, false);
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }

  async post(): Promise<void> {
    const r = this.report();
    if (!r) return;
    if (!(await this.confirm.ask({
      title: this.i18n.t('expenseReports.postConfirm'),
      message: this.i18n.t('expenseReports.postConfirmText', { amount: this.money(r.totals.ttc), name: this.employeeName() }),
      confirmLabel: this.i18n.t('expenseReports.post'),
    }))) return;
    // The header goes first, so the entry is dated and labelled from what is on screen.
    if (!(await this.saveHeader(true))) return;
    this.run(this.api.postReport(r.id), 'expenseReports.posted');
  }

  async unpost(): Promise<void> {
    const r = this.report();
    if (!r || !(await this.confirm.ask({ title: this.i18n.t('expenseReports.unpostConfirm'), message: this.i18n.t('expenseReports.unpostConfirmText') }))) return;
    this.run(this.api.unpost(r.id), 'expenseReports.unposted');
  }

  async cancelReport(): Promise<void> {
    const r = this.report();
    if (!r || !(await this.confirm.ask({ title: this.i18n.t('expenseReports.cancelConfirm'), danger: true, confirmLabel: this.i18n.t('expenseReports.cancelReport') }))) return;
    this.run(this.api.cancel(r.id), 'expenseReports.cancelled');
  }

  async deleteReport(): Promise<void> {
    const r = this.report();
    if (!r || !(await this.confirm.ask({
      title: this.i18n.t('nx.tdoc.rep.deleteConfirm'), message: this.i18n.t('nx.tdoc.rep.deleteConfirmText'),
      danger: true, confirmLabel: this.i18n.t('nx.tdoc.rep.delete'),
    }))) return;
    this.busy.set(true);
    this.api.remove(r.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('nx.tdoc.rep.deleted'), { type: 'success' });
        this.router.navigate(['/finance/expense-reports'], { replaceUrl: true });
      },
      error: e => this.fail(e),
    });
  }

  openReimburse(): void {
    this.reimburseForm.set({ date: todayIso(), method: 'BANK_TRANSFER', bankAccountId: null });
    this.bankApi.accounts().subscribe({
      next: list => {
        const active = (list ?? []).filter(a => a.active !== false);
        this.bankAccounts.set(active);
        if (active.length === 1) this.reimburseForm.update(f => (f ? { ...f, bankAccountId: active[0].id } : f));
      },
      error: e => this.fail(e),
    });
  }

  reimburse(f: ReimburseForm): void {
    const r = this.report();
    if (!r) return;
    this.run(this.api.reimburse(r.id, { date: f.date, method: f.method, bankAccountId: f.method === 'BANK_TRANSFER' ? f.bankAccountId : null }),
      'expenseReports.reimbursed', () => this.reimburseForm.set(null));
  }

  downloadPdf(r: ExpenseReport): void {
    this.api.pdf(r.id).subscribe({
      next: blob => saveBlob(blob, `${r.number || 'note-de-frais'}.pdf`),
      error: e => this.fail(e),
    });
  }

  // Lines

  openLine(l?: ExpenseReportLine): void {
    const r = this.report();
    this.line.set(l ? {
      id: l.id, expenseDate: l.expenseDate, category: l.category, description: l.description ?? '', vendorName: l.vendorName ?? '',
      reference: l.reference ?? '', amount: l.amount, vatCode: l.vatCode ?? null, vatAmount: l.vatAmount ?? null, costCenterId: l.costCenterId ?? null,
      dims: { missionId: l.dims?.missionId ?? null, dealId: l.dims?.dealId ?? null, customerId: l.dims?.customerId ?? null, vendorId: l.dims?.vendorId ?? null },
      dimNames: l.dims ?? null,
    } : {
      expenseDate: this.defaultLineDate(r), category: 'MEALS', description: '', vendorName: '', reference: '',
      amount: null, vatCode: null, vatAmount: null, costCenterId: null, dims: emptyDimensions(),
    });
  }

  private defaultLineDate(r: ExpenseReport | null): string {
    const today = todayIso();
    const to = r?.periodTo;
    return to && to < today ? to : today;
  }

  /** The VAT included in the amount at the chosen code's rate; still editable by hand. */
  recomputeVat(f: LineForm): void {
    if (!f.vatCode || f.amount === null || !(f.amount > 0)) return;
    const rate = vatFraction(this.groups.vatCodes(), f.vatCode);
    f.vatAmount = round2(f.amount * rate / (1 + rate));
  }

  vatTooHigh(f: LineForm): boolean {
    return f.vatAmount !== null && f.amount !== null && f.vatAmount > f.amount;
  }

  lineValid(f: LineForm): boolean {
    return !!f.expenseDate && !!f.category && f.amount !== null && f.amount > 0
      && (f.vatAmount === null || (f.vatAmount >= 0 && f.vatAmount <= f.amount))
      // A line needs a cost center, its own or the report's default.
      && (!this.groups.enabled() || !!f.costCenterId || !!this.reportCostCenter());
  }

  saveLine(f: LineForm): void {
    const r = this.report();
    if (!r) return;
    const body: ExpenseReportLineInput = {
      expenseDate: f.expenseDate, category: f.category, description: f.description.trim() || null, amount: f.amount!,
      vatAmount: f.vatAmount, vatCode: f.vatCode, vendorName: f.vendorName.trim() || null, reference: f.reference.trim() || null,
      costCenterId: f.costCenterId,
      dims: f.dims,
    };
    const isNew = !f.id;
    const before = new Set(r.lines.map(l => l.id));
    this.busy.set(true);
    this.api.saveLine(r.id, body, f.id).subscribe({
      next: updated => {
        this.busy.set(false);
        this.line.set(null);
        this.toast.show(this.i18n.t(isNew ? 'expenseReports.lineAdded' : 'expenseReports.lineSaved'), { type: 'success' });
        // A new line opens its receipts right away, so the proof goes with it. The API answers
        // with the whole report, so the new line is the one that wasn't there before.
        const added = isNew ? updated?.lines?.find(l => l.id && !before.has(l.id)) : undefined;
        if (added) this.receiptsFor.set(added);
        this.load(r.id, false);
      },
      error: e => this.fail(e),
    });
  }

  async removeLine(l: ExpenseReportLine): Promise<void> {
    const r = this.report();
    if (!r || !(await this.confirm.ask({ title: this.i18n.t('expenseReports.removeLineConfirm'), danger: true }))) return;
    this.busy.set(true);
    this.api.removeLine(r.id, l.id).subscribe({
      next: () => { this.busy.set(false); this.load(r.id, false); },
      error: e => this.fail(e),
    });
  }

  closeReceipts(): void {
    this.receiptsFor.set(null);
    const r = this.report();
    if (r) this.load(r.id, false);
  }

  // Display

  categoryLabel(c: string | null | undefined): string {
    if (!c) return '';
    const key = `expenses.cat.${c}`;
    const label = this.i18n.t(key);
    return label === key ? c.charAt(0) + c.slice(1).toLowerCase().replace(/_/g, ' ') : label;
  }

  costCenterCode(id: string | null | undefined): string {
    const r = this.report();
    const cc = id ?? r?.costCenterId;
    if (!cc) return '—';
    const c = this.groups.costCenters().find(x => x.id === cc);
    return c ? c.code + (id ? '' : ' *') : '—';
  }

  badge(s: string): string { return expenseReportBadge(s); }
  money(v: number | null | undefined): string { return formatMoney(v ?? 0); }
  date(v: string | null | undefined): string { return shortDate(v); }

  private run(obs: ReturnType<ExpenseReportsApi['postReport']>, okKey: string, after?: () => void): void {
    const id = this.report()?.id;
    this.busy.set(true);
    obs.subscribe({
      next: () => {
        this.busy.set(false);
        after?.();
        this.toast.show(this.i18n.t(okKey), { type: 'success' });
        if (id) this.load(id, true);
      },
      error: e => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('expenseReports.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The hero figure: the report's total including VAT; a dash while the report is not saved yet. */
  protected heroFigure = computed(() => { const r = this.report(); return r ? this.money(r.totals.ttc) : '—'; });
  /** Grey part of the hero figure: whose report it is. */
  protected heroTrailing = computed(() => { const r = this.report(); return r?.employeeName ? ' · ' + r.employeeName : ''; });
  protected receiptsTitle = computed(() => {
    const l = this.receiptsFor();
    return l ? this.i18n.t('expenseReports.receiptsOf', { what: l.description || this.categoryLabel(l.category), amount: this.money(l.amount) }) : '';
  });
  protected reimburseHint = computed(() => {
    const r = this.report();
    return r ? this.i18n.t('expenseReports.reimburseHint', { amount: this.money(r.totals.ttc), name: r.employeeName }) : '';
  });

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  /** The open report, when it is in a state the spoken action applies to. */
  private inState(...allowed: ExpenseReport['status'][]): ExpenseReport {
    const r = this.report();
    if (!r) throw new VoiceError('nx.tdoc.voice.saveReportFirst');
    if (!allowed.includes(r.status)) throw new VoiceError('nx.tdoc.voice.notInThisState');
    return r;
  }
  private draft(): void {
    if (!this.editable()) throw new VoiceError('nx.tdoc.voice.notInThisState');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'expenseReport.employee': name => {
      this.draft();
      const said = String(name ?? '');
      let user: { id: string } | null = null;
      try { user = voicePick(this.users(), u => u.displayName, said); } catch { /* not a user: a name typed by hand */ }
      this.pickEmployee(user ? user.id : OTHER_EMPLOYEE);
      if (!user) this.patchHead({ employeeName: said });
    },
    'expenseReport.title': text => { this.draft(); this.patchHead({ title: String(text ?? '') }); },
    'expenseReport.save': async () => {
      this.draft();
      if (!this.headerValid()) throw new VoiceError('nx.tdoc.voice.formIncomplete');
      await this.saveHeader();
    },
    'expenseReport.line.add': amount => {
      this.inState('DRAFT');
      this.draft();
      this.openLine();
      const n = Number(amount);
      if (amount !== undefined && Number.isFinite(n) && n > 0) this.line.update(f => (f ? { ...f, amount: n } : f));
    },
    'expenseReport.post': () => {
      const r = this.inState('DRAFT');
      this.draft();
      if (!this.headerValid() || !r.lines.length) throw new VoiceError('expenseReports.postNeedsLines');
      if (this.linesMissingCostCenter()) throw new VoiceError('expenseReports.linesMissingCostCenter');
      void this.post();
    },
    'expenseReport.unpost': () => { this.inState('POSTED'); if (!this.canWrite()) return; void this.unpost(); },
    'expenseReport.cancel': () => { this.inState('DRAFT'); this.draft(); void this.cancelReport(); },
    'expenseReport.delete': () => {
      this.inState('CANCELLED');
      if (!this.deletable()) throw new VoiceError('nx.tdoc.voice.notInThisState');
      void this.deleteReport();
    },
    'expenseReport.reimburse': () => { this.inState('POSTED'); if (!this.canWrite()) return; this.openReimburse(); },
    'expenseReport.pdf': () => this.downloadPdf(this.inState('POSTED', 'REIMBURSED')),
  }));
}
