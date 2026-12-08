import { Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { AttachmentsComponent } from '../shared/attachments.component';
import { ConfirmService } from '../shared/ui/confirm.service';
import { Expense, ExpenseSummary, ExpensesApi, PaymentMethod } from '../services/domains/expenses.service';
import { LedgerGroupsStore } from '../services/domains/ledger-groups.store';
import { round2, vatFraction } from '../services/domains/vat';
import { LedgerEntryLinkComponent } from './ledger/ledger-entry-link.component';
import { DimensionFieldsComponent } from '../shared/dimension-fields.component';
import { DimensionChipsComponent } from '../shared/dimension-chips.component';
import { DimensionValues, Dimensions, emptyDimensions } from '../services/domains/dimensions';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { DialogComponent } from '../kit/dialog.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { IconComponent } from '../kit/icon.component';
import { ToggleComponent } from '../kit/toggle.component';
import { FIXED_FREQUENCIES, FixedFrequency } from '../services/domains/cash-plan.service';

interface ExpenseForm {
  id?: string;
  expenseDate: string;
  category: string;
  description: string;
  amount: number | null;
  vatAmount: number | null;
  vatCode: string | null;
  paymentMethod: PaymentMethod;
  vendorName: string;
  reference: string;
  costCenterId: string | null;
  /** Mission, deal, customer, vendor: all optional. */
  dims: Dimensions;
  dimNames?: DimensionValues | null;
  /** Set on a line of an expense report: read-only here, edited on the report. */
  expenseReportId?: string | null;
  expenseReportNumber?: string | null;
  /** A charge that comes back: the cash plan repeats it (new front end, bento-api V50). */
  fixedCharge: boolean;
  fixedFrequency: FixedFrequency;
  fixedUntil: string;
}

export const DEFAULT_CATEGORIES = ['TRAVEL', 'FUEL', 'MEALS', 'OFFICE', 'RENT', 'UTILITIES', 'TELECOM', 'SOFTWARE',
  'MARKETING', 'FEES', 'SALARIES', 'TAXES', 'OTHER'];

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Finance → Expenses: day-to-day spending (fuel, rent, software...) with its receipt, filtered by
 * period and category, and totals per category for the period. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-finance-expenses',
  imports: [FormsModule, RouterLink, TranslatePipe, AttachmentsComponent, LedgerEntryLinkComponent, DimensionFieldsComponent, DimensionChipsComponent,
    KpiCardComponent, DialogComponent, EmptyStateComponent, IconComponent, ToggleComponent],
  host: { class: 'block' },
  template: `
    <section class="card flex flex-wrap items-end gap-3 px-5 py-4">
      <label class="block"><span class="field-label">{{ 'expenses.from' | translate }}</span>
        <input type="date" class="field num w-auto" [ngModel]="from()" (ngModelChange)="from.set($event); load()" /></label>
      <label class="block"><span class="field-label">{{ 'expenses.to' | translate }}</span>
        <input type="date" class="field num w-auto" [ngModel]="to()" (ngModelChange)="to.set($event); load()" /></label>
      <label class="block"><span class="field-label">{{ 'expenses.category' | translate }}</span>
        <select class="field w-auto pe-8" [ngModel]="category()" (ngModelChange)="category.set($event); load()">
          <option value="">{{ 'expenses.allCategories' | translate }}</option>
          @for (c of categories(); track c) { <option [value]="c">{{ categoryLabel(c) }}</option> }
        </select></label>
      <a class="btn btn-white ms-auto" routerLink="/finance/expense-reports"><app-icon name="receipt_long" [size]="18" />{{ 'expenseReports.title' | translate }}</a>
    </section>

    @if (summary(); as s) {
      <div class="mt-2 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">
        <app-kpi-card [tall]="true" [value]="money(s.total)" [label]="('expenses.total' | translate) + ' · ' + ('expenses.count' | translate: { n: s.count })" />
        <app-kpi-card [tall]="true" [value]="money(s.vat)" [label]="('expenses.vat' | translate) + ' · ' + ('expenses.vatHint' | translate)" />
        <app-kpi-card [tall]="true" class="col-span-2 min-[1024px]:col-span-1" [value]="topCategory() ? categoryLabel(topCategory()!.category) : '—'"
                      [label]="('expenses.topCategory' | translate) + (topCategory() ? ' · ' + money(topCategory()!.amount) : '')" />
      </div>
    }

    <div class="mt-2 grid gap-2 min-[1024px]:grid-cols-3">
      <section class="card px-3 pb-4 pt-3 min-[1024px]:col-span-2">
        <div class="hscroll">
          <table class="ptable min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">{{ 'expenses.date' | translate }}</th>
                <th scope="col">{{ 'expenses.category' | translate }}</th>
                <th scope="col">{{ 'expenses.description' | translate }}</th>
                <th scope="col" class="t-num">{{ 'expenses.amount' | translate }}</th>
                <th scope="col" class="t-num"><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
              </tr>
            </thead>
            <tbody>
              @for (e of expenses(); track e.id) {
                <tr>
                  <td class="t-muted num whitespace-nowrap">{{ shortDate(e.expenseDate) }}</td>
                  <td><span class="chip chip-neutral">{{ categoryLabel(e.category) }}</span></td>
                  <td><div class="flex flex-wrap items-center gap-2 font-medium">{{ e.description || e.vendorName || '—' }}
                      @if (e.expenseReportId) {
                        <a class="chip chip-axis hover:underline" [routerLink]="['/finance/expense-reports', e.expenseReportId]"
                           [attr.title]="'expenses.inReport' | translate"><app-icon name="receipt_long" [size]="12" />{{ e.expenseReportNumber || 'NF' }}</a>
                      }
                      @if (e.fixedCharge) { <span class="chip chip-neutral" [title]="'nx.fixed.help' | translate">{{ ('nx.fixed.chip.' + (e.fixedFrequency || 'MONTHLY')) | translate }}</span> }
                      @if (costCenterCode(e); as cc) { <span class="chip chip-neutral num" [attr.title]="'ledger.costCenter' | translate">{{ cc }}</span> }
                      <app-dimension-chips [value]="e.dims" /></div>
                    <div class="text-[12px] text-secondary">{{ ('expenses.method.' + e.paymentMethod) | translate }}@if (e.vendorName && e.description) { · {{ e.vendorName }} }@if (e.reference) { · {{ e.reference }} }</div></td>
                  <td class="t-num whitespace-nowrap">{{ money(e.amount) }}
                    @if (e.vatAmount) { <div class="text-[12px] font-normal text-secondary">{{ 'expenses.vatShort' | translate }} {{ money(e.vatAmount) }}</div> }</td>
                  <td class="t-num whitespace-nowrap">
                    <div class="inline-flex gap-1">
                      <button type="button" class="btn btn-white btn-sm" (click)="openForm(e)">{{ (canWrite() && !e.expenseReportId ? 'expenses.edit' : 'expenses.view') | translate }}</button>
                      @if (canDelete() && !e.expenseReportId) {
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" [disabled]="busy()" (click)="remove(e)" [attr.aria-label]="'expenses.delete' | translate" [title]="'expenses.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5">
                  <app-empty-state icon="payments" [title]="'expenses.emptyTitle' | translate" [text]="'expenses.emptyText' | translate" />
                </td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="card self-start px-5 py-4">
        <h2 class="text-[13px] font-semibold">{{ 'expenses.byCategory' | translate }}</h2>
        <div class="mt-3 grid gap-3">
          @for (row of summary()?.byCategory ?? []; track row.category) {
            <div>
              <div class="flex justify-between gap-3 text-[13px]">
                <span>{{ categoryLabel(row.category) }}</span>
                <span class="num">{{ money(row.amount) }}</span>
              </div>
              <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-tile">
                <div class="h-full rounded-full bg-black" [style.width.%]="share(row.amount)"></div>
              </div>
            </div>
          } @empty {
            <p class="text-[13px] text-secondary">{{ 'expenses.noData' | translate }}</p>
          }
        </div>
      </section>
    </div>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'expenses.editTitle' : 'expenses.add') | translate" [width]="680" [closeLabel]="'expenses.cancel' | translate" (closed)="form.set(null)">
        <div class="max-h-[70dvh] overflow-y-auto">
          @if (f.expenseReportId) {
            <p class="mb-3 text-[13px] text-secondary">{{ 'expenses.inReportHint' | translate }}
              <a class="font-medium text-black underline" [routerLink]="['/finance/expense-reports', f.expenseReportId]" (click)="form.set(null)">{{ f.expenseReportNumber || ('expenseReports.open' | translate) }}</a></p>
          }
          <fieldset class="card m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-4" [disabled]="!!f.expenseReportId || (f.id ? !canWrite() : !canCreate())">
            <label class="block"><span class="field-label">{{ 'expenses.date' | translate }}</span>
              <input type="date" class="field num" [(ngModel)]="f.expenseDate" /></label>
            <label class="block"><span class="field-label">{{ 'expenses.category' | translate }}</span>
              <select class="field" [(ngModel)]="f.category">
                @for (c of categories(); track c) { <option [value]="c">{{ categoryLabel(c) }}</option> }
              </select></label>
            <label class="col-span-2 block"><span class="field-label">{{ 'expenses.description' | translate }}</span>
              <input class="field" maxlength="255" [(ngModel)]="f.description" /></label>
            <label class="block"><span class="field-label">{{ 'expenses.amountTtc' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.amount" /></label>
            <label class="block"><span class="field-label">{{ 'expenses.vatCode' | translate }}</span>
              <select class="field" [ngModel]="f.vatCode" (ngModelChange)="setVatCode(f, $event)">
                <option [ngValue]="null">{{ 'expenses.vatCodeAuto' | translate }}</option>
                @for (c of groups.vatCodes(); track c.code) { <option [ngValue]="c.code">{{ groups.vatLabel(c.code) }}</option> }
              </select></label>
            <label class="block"><span class="field-label">{{ 'expenses.vatIncluded' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.vatAmount" />
              @if (vatTooHigh(f)) { <span class="field-error mt-1 block">{{ 'expenses.vatTooHigh' | translate }}</span> }</label>
            <label class="block"><span class="field-label">{{ 'expenses.paidBy' | translate }}</span>
              <select class="field" [(ngModel)]="f.paymentMethod">
                @if (f.paymentMethod === 'EMPLOYEE') { <option value="EMPLOYEE">{{ 'expenses.method.EMPLOYEE' | translate }}</option> }
                @for (m of methods; track m) { <option [value]="m">{{ ('expenses.method.' + m) | translate }}</option> }
              </select></label>
            <label class="block"><span class="field-label">{{ 'expenses.vendor' | translate }}</span>
              <input class="field" maxlength="255" [(ngModel)]="f.vendorName" /></label>
            <label class="block"><span class="field-label">{{ 'expenses.reference' | translate }}</span>
              <input class="field" maxlength="100" [(ngModel)]="f.reference" /></label>
            @if (groups.enabled()) {
              <label class="col-span-2 block"><span class="field-label">{{ 'ledger.costCenter' | translate }} *</span>
                <select class="field" [(ngModel)]="f.costCenterId" required [attr.aria-invalid]="!f.costCenterId">
                  <option [ngValue]="null">{{ 'expenses.pickCostCenter' | translate }}</option>
                  @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                </select>
                @if (!f.costCenterId && !f.expenseReportId) { <span class="field-error mt-1 block">{{ 'expenses.costCenterRequired' | translate }}</span> }</label>
            }
            <div class="col-span-2">
              <app-dimension-fields [(value)]="f.dims" [names]="f.dimNames ?? null" />
            </div>
            <div class="col-span-2 grid gap-3 rounded-[14px] bg-white p-3">
              <div class="flex items-center gap-3">
                <app-toggle [checked]="f.fixedCharge" (checkedChange)="f.fixedCharge = $event" [label]="'nx.fixed.switch' | translate" [disabled]="!!f.expenseReportId || (f.id ? !canWrite() : !canCreate())" />
                <div><div class="text-[13px] font-medium">{{ 'nx.fixed.switch' | translate }}</div>
                  <div class="text-[12px] text-secondary">{{ 'nx.fixed.help' | translate }}</div></div>
              </div>
              @if (f.fixedCharge) {
                <div class="grid grid-cols-2 gap-3">
                  <label class="block"><span class="field-label">{{ 'nx.fixed.frequency' | translate }}</span>
                    <select class="field" [(ngModel)]="f.fixedFrequency">
                      @for (fq of frequencies; track fq) { <option [ngValue]="fq">{{ ('nx.fixed.f.' + fq) | translate }}</option> }
                    </select></label>
                  <label class="block"><span class="field-label">{{ 'nx.fixed.until' | translate }}</span>
                    <input type="date" class="field num" [min]="f.expenseDate" [(ngModel)]="f.fixedUntil" />
                    @if (fixedTooEarly(f)) { <span class="field-error mt-1 block">{{ 'nx.fixed.untilTooEarly' | translate }}</span> }</label>
                </div>
              }
            </div>
          </fieldset>
          <div class="card mt-2 p-4">
            <span class="field-label">{{ 'expenses.receipt' | translate }}</span>
            @if (f.id) {
              <app-attachments ownerEntityType="EXPENSE" [ownerEntityId]="f.id" [canWrite]="canWrite() && !f.expenseReportId" />
            } @else {
              <p class="text-[12px] text-secondary">{{ 'expenses.receiptAfterSave' | translate }}</p>
            }
          </div>
        </div>
        <div class="mt-4 flex flex-wrap items-center justify-end gap-1">
          @if (f.id && !f.expenseReportId) { <div class="me-auto"><app-ledger-entry-link sourceType="EXPENSE" [sourceId]="f.id" /></div> }
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ (f.id ? 'expenses.close' : 'expenses.cancel') | translate }}</button>
          @if (!f.expenseReportId && (f.id ? canWrite() : canCreate())) {
            <button type="button" class="btn btn-black" [disabled]="busy() || !valid(f)" (click)="save(f)">{{ 'expenses.save' | translate }}</button>
          }
        </div>
      </app-dialog>
    }
  `,
})
export class FinanceExpensesComponent implements OnInit {
  private api = inject(ExpensesApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  groups = inject(LedgerGroupsStore);

  readonly methods: PaymentMethod[] = ['CARD', 'CASH', 'BANK_TRANSFER', 'CHECK', 'DIRECT_DEBIT', 'OTHER'];
  readonly frequencies = FIXED_FREQUENCIES;

  from = signal(isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  to = signal(isoDate(new Date()));
  category = signal('');
  expenses = signal<Expense[]>([]);
  summary = signal<ExpenseSummary | null>(null);
  form = signal<ExpenseForm | null>(null);
  busy = signal(false);

  categories = computed(() => this.summary()?.categories ?? DEFAULT_CATEGORIES);
  topCategory = computed(() => {
    const rows = this.summary()?.byCategory ?? [];
    return rows.length ? rows.reduce((a, b) => (b.amount > a.amount ? b : a)) : null;
  });

  canCreate(): boolean { return this.state.hasAuthority('PAYMENTS_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('PAYMENTS_DELETE'); }

  ngOnInit(): void {
    this.groups.ensure(true);
    this.applyPeriod();
    this.load();
  }

  load(): void {
    if (!this.from() || !this.to()) return;
    this.api.list(this.from(), this.to(), this.category() || null).subscribe({
      next: page => this.expenses.set(page.content ?? []),
      error: e => this.fail(e),
    });
    this.api.summary(this.from(), this.to()).subscribe({
      next: s => this.summary.set(s),
      error: e => this.fail(e),
    });
  }

  openForm(e?: Expense): void {
    this.form.set(e ? {
      id: e.id, expenseDate: e.expenseDate, category: e.category, description: e.description ?? '',
      amount: e.amount, vatAmount: e.vatAmount ?? null, vatCode: e.vatCode ?? null, paymentMethod: e.paymentMethod,
      vendorName: e.vendorName ?? '', reference: e.reference ?? '', costCenterId: e.costCenterId ?? null,
      dims: { missionId: e.dims?.missionId ?? null, dealId: e.dims?.dealId ?? null, customerId: e.dims?.customerId ?? null, vendorId: e.dims?.vendorId ?? null },
      dimNames: e.dims ?? null,
      expenseReportId: e.expenseReportId ?? null, expenseReportNumber: e.expenseReportNumber ?? null,
      fixedCharge: !!e.fixedCharge, fixedFrequency: e.fixedFrequency ?? 'MONTHLY', fixedUntil: e.fixedUntil ?? '',
    } : {
      expenseDate: isoDate(new Date()), category: this.category() || 'OTHER', description: '', amount: null,
      vatAmount: null, vatCode: null, paymentMethod: 'CARD', vendorName: '', reference: '', costCenterId: null,
      dims: emptyDimensions(),
      fixedCharge: false, fixedFrequency: 'MONTHLY', fixedUntil: '',
    });
    this.groups.ensure(true);
  }

  /** Picking a code fills the VAT included in the amount (all-taxes-included) at its rate. */
  setVatCode(f: ExpenseForm, code: string | null): void {
    f.vatCode = code;
    if (!code || f.amount === null || !(f.amount > 0)) return;
    const r = vatFraction(this.groups.vatCodes(), code);
    f.vatAmount = round2(f.amount * r / (1 + r));
  }

  vatTooHigh(f: ExpenseForm): boolean {
    return f.vatAmount !== null && f.amount !== null && f.vatAmount > f.amount;
  }

  fixedTooEarly(f: ExpenseForm): boolean {
    return f.fixedCharge && !!f.fixedUntil && !!f.expenseDate && f.fixedUntil < f.expenseDate;
  }

  valid(f: ExpenseForm): boolean {
    return !this.fixedTooEarly(f) && !!f.expenseDate && !!f.category && f.amount !== null && f.amount > 0
      && (f.vatAmount === null || (f.vatAmount >= 0 && f.vatAmount <= f.amount))
      // The cost center is mandatory (the API answers 400 without one); users who cannot see it leave it to the API.
      && (!this.groups.enabled() || !!f.costCenterId);
  }

  /** The cost center's code, from the loaded list or the one the API sent. */
  costCenterCode(e: Expense): string | null {
    if (!e.costCenterId) return null;
    return this.groups.costCenters().find(c => c.id === e.costCenterId)?.code
      ?? ((e as unknown as { costCenterCode?: string | null }).costCenterCode ?? null);
  }

  save(f: ExpenseForm): void {
    this.busy.set(true);
    const isNew = !f.id;
    this.api.save({
      expenseDate: f.expenseDate, category: f.category, description: f.description.trim() || null,
      amount: f.amount!, vatAmount: f.vatAmount, vatCode: f.vatCode, paymentMethod: f.paymentMethod,
      vendorName: f.vendorName.trim() || null, reference: f.reference.trim() || null,
      // Sent by everyone (the form starts from the expense's own value): PUT replaces the expense.
      costCenterId: f.costCenterId,
      dims: f.dims,
      fixedCharge: f.fixedCharge,
      fixedFrequency: f.fixedCharge ? f.fixedFrequency : null,
      fixedUntil: f.fixedCharge ? f.fixedUntil || null : null,
    }, f.id).subscribe({
      next: saved => {
        this.busy.set(false);
        // A new expense stays open so its receipt can be attached right away.
        this.form.set(isNew ? { ...f, id: saved.id } : null);
        this.toast.show(this.i18n.t(isNew ? 'expenses.savedAddReceipt' : 'expenses.saved'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(e: Expense): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('expenses.confirmDelete'), danger: true }))) return;
    this.busy.set(true);
    this.api.remove(e.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('expenses.deleted'), { type: 'success' });
        this.load();
      },
      error: err => this.fail(err),
    });
  }

  categoryLabel(c: string): string {
    const key = `expenses.cat.${c}`;
    const label = this.i18n.t(key);
    return label === key ? c.charAt(0) + c.slice(1).toLowerCase() : label;
  }

  share(amount: number): number {
    const total = this.summary()?.total ?? 0;
    return total > 0 ? Math.round((amount / total) * 100) : 0;
  }

  money(value: number): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value ?? 0);
  }

  shortDate(iso: string): string {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    this.toast.show(err?.error?.detail || this.i18n.t('expenses.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A period the page was opened with (?from= and ?to=), as yyyy-mm-dd: it replaces the default month. */
  periodFrom = input<string | null>(null);
  periodTo = input<string | null>(null);

  private applyPeriod(): boolean {
    const f = this.periodFrom(), t = this.periodTo();
    if (!f || !t || (f === this.from() && t === this.to())) return false;
    this.from.set(f);
    this.to.set(t);
    return true;
  }
  /** The period changed while the tab is open (a voice command, the search palette). */
  private periodChange = effect(() => {
    this.periodFrom(); this.periodTo();
    untracked(() => { if (this.applyPeriod()) this.load(); });
  });

  /** Voice: the category filter by its code or its name in the interface language. */
  filterCategory(spoken: string): boolean {
    const wanted = spoken.trim().toLowerCase();
    const hit = wanted ? this.categories().find(c => c.toLowerCase() === wanted || this.categoryLabel(c).toLowerCase() === wanted) : '';
    if (hit === undefined) return false;
    this.category.set(hit);
    this.load();
    return true;
  }

  /** Voice: the new-expense form with what was said already filled in. Nothing is saved. */
  prefill(amount: number | null, category: string | null): void {
    this.openForm();
    const f = this.form();
    if (!f) return;
    const cat = category ? this.categories().find(c => c.toLowerCase() === category.toLowerCase() || this.categoryLabel(c).toLowerCase() === category.toLowerCase()) : undefined;
    this.form.set({ ...f, amount: amount ?? f.amount, category: cat ?? f.category, description: cat || !category ? f.description : category });
  }
}
