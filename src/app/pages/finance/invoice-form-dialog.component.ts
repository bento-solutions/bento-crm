import { Component, OnInit, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { CrmStateService } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { AdvancesApi, OpenAdvance } from '../../services/domains/advances.service';
import { CatalogProduct } from '../../services/domains/inventory.service';
import { determineVatCode, round2, vatBreakdown, vatFraction } from '../../services/domains/vat';
import { shortDate } from '../../shared/bank.util';
import { DimensionFieldsComponent } from '../../shared/dimension-fields.component';
import { Dimensions, dimensionsToApi, emptyDimensions, hasDimensions } from '../../services/domains/dimensions';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { ExpenseAccountFieldComponent } from '../../shared/expense-account-field.component';
import { ProjectPickerComponent } from '../../shared/project-picker.component';

// ── Local type alias for invoice line items ────────────────────────────────
interface InvoiceLine {
  item: string;
  description?: string;
  qty: number;
  unitPrice: number;
  type: 'software' | 'hardware' | 'service';
  /** General ledger: overrides the product's posting group on this line (null = the product's). */
  productGroupId?: string | null;
  costCenterId?: string | null;
  /** The catalog product, which drives the VAT code (general ledger phase 3). */
  productId?: string | null;
  vatCode?: string | null;
  /** The code's rate as a fraction (0.20), as the API stores it. */
  vatRate?: number | null;
  /** The user picked the VAT code: partner or product changes no longer recompute it. Not sent. */
  vatManual?: boolean;
  /** Supplier bills: the line's analytic dimensions (mission, deal, customer, vendor), all optional. */
  dims?: Dimensions;
}

/**
 * "New invoice" / "New bill": a customer invoice or a supplier bill, typed by hand or taken from a
 * deal, with VAT per line and the customer's open advances deducted. There is no edit mode.
 * The host mounts it while it is open. Logic carried over from bento-crm (finance.component.ts).
 */
@Component({
  selector: 'app-invoice-form-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, DimensionFieldsComponent, ProjectPickerComponent, ExpenseAccountFieldComponent],
  template: `
    <app-dialog [open]="true" [title]="(newInvoiceData.type === 'Vendor' ? 'nx.tfi.fin.inv.titleBill' : 'nx.tfi.fin.inv.title') | translate" [width]="960"
      [subtitle]="(newInvoiceData.type === 'Vendor' ? '' : 'nx.tfi.fin.inv.verifiedOnly') | translate" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div class="grid max-h-[68dvh] gap-2 overflow-y-auto">

        <!-- ① Invoice pathway -->
        <section class="card p-4">
          <div role="group" [attr.aria-label]="'nx.tfi.fin.inv.pathway' | translate">
            <span class="field-label">{{ 'nx.tfi.fin.inv.pathway' | translate }}</span>
            <div class="grid grid-cols-2 gap-1">
              <button type="button" id="invoice-type-manual" class="flex items-center gap-3 rounded-[12px] border-0 px-4 py-3 text-start" [class]="optionClass(invoiceType() === 'Manual')"
                [attr.aria-pressed]="invoiceType() === 'Manual'" (click)="setInvoiceType('Manual')">
                <app-icon name="edit_note" [size]="22" />
                <span><span class="block text-[13px] font-semibold">{{ 'nx.tfi.fin.inv.manual' | translate }}</span>
                  <span class="block text-[12px] opacity-70">{{ 'nx.tfi.fin.inv.manualHint' | translate }}</span></span>
              </button>
              <button type="button" id="invoice-type-deal" class="flex items-center gap-3 rounded-[12px] border-0 px-4 py-3 text-start" [class]="optionClass(invoiceType() === 'Deal')"
                [attr.aria-pressed]="invoiceType() === 'Deal'" (click)="setInvoiceType('Deal')">
                <app-icon name="handshake" [size]="22" />
                <span><span class="block text-[13px] font-semibold">{{ 'nx.tfi.fin.inv.deal' | translate }}</span>
                  <span class="block text-[12px] opacity-70">{{ 'nx.tfi.fin.inv.dealHint' | translate }}</span></span>
              </button>
            </div>
          </div>

          <!-- ② Deal selection (deal pathway only) -->
          @if (invoiceType() === 'Deal') {
            <div class="tile mt-3 p-4">
              <div class="flex items-center gap-2 text-[12px] text-secondary">
                <app-icon name="link" [size]="18" /><span class="font-semibold text-black">{{ 'nx.tfi.fin.inv.dealAssociation' | translate }}</span>
                <span class="chip chip-white ms-auto">{{ 'nx.tfi.fin.inv.linesInherited' | translate }}</span>
              </div>
              <label class="mt-3 block"><span class="field-label">{{ 'nx.tfi.fin.inv.dealNumber' | translate }} *</span>
                <select id="deal-select" class="field" required [(ngModel)]="newInvoiceData.dealId" (ngModelChange)="onDealSelected($event)">
                  <option value="">{{ 'nx.tfi.fin.inv.pickDeal' | translate }}</option>
                  @for (deal of state.deals(); track deal.id) {
                    <option [value]="deal.id">{{ deal.dealNumber || deal.id }} · {{ deal.title }}</option>
                  }
                </select></label>
              @if (!newInvoiceData.dealId) {
                <p class="field-error mt-1 flex items-center gap-1"><app-icon name="error" [size]="14" />{{ 'nx.tfi.fin.inv.dealRequired' | translate }}</p>
              }
            </div>
          }
        </section>

        <!-- ③ Administrative fields -->
        <section class="card grid grid-cols-1 gap-3 p-4 min-[640px]:grid-cols-2">
          <div class="min-[640px]:col-span-2">
            <label class="block"><span class="field-label flex flex-wrap items-center gap-1">
                {{ (newInvoiceData.type === 'Vendor' ? 'nx.tfi.fin.inv.selectSupplier' : 'nx.tfi.fin.inv.selectCustomer') | translate }}
                @if (invoiceType() === 'Deal') { <span class="chip chip-neutral"><app-icon name="lock" [size]="12" />{{ 'nx.tfi.fin.inv.lockedByDeal' | translate }}</span> }
                @if (invoiceType() === 'Manual' && newInvoiceData.type === 'Customer') { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFillOnPick' | translate }}</span> }
              </span>
              <select id="partner-select" class="field" [(ngModel)]="newInvoiceData.partnerId" (ngModelChange)="onPartnerSelected($event)" [disabled]="invoiceType() === 'Deal'">
                <option value="">{{ (newInvoiceData.type === 'Vendor' ? 'nx.tfi.fin.inv.pickSupplier' : 'nx.tfi.fin.inv.pickCustomer') | translate }}</option>
                @for (cust of invoiceEligibleCustomers(); track cust.id) {
                  <option [value]="cust.id">{{ cust.name }}</option>
                }
              </select></label>
            @if (invoiceEligibleCustomers().length === 0 && newInvoiceData.type !== 'Vendor') {
              <p class="mt-1 flex items-center gap-1 text-[12px]"><app-icon name="warning" [size]="14" />{{ 'nx.tfi.fin.inv.noCustomers' | translate }}</p>
            }
            @if (invoiceType() === 'Deal') {
              <p class="mt-1 flex items-center gap-1 text-[12px] text-secondary"><app-icon name="lock" [size]="14" />{{ 'nx.tfi.fin.inv.partnerFromDeal' | translate }}</p>
            }
            @if (invoiceType() === 'Manual') {
              <app-project-picker class="mt-3" [(value)]="newInvoiceData.missionId" [partnerId]="newInvoiceData.type === 'Customer' ? newInvoiceData.partnerId : null" />
            } @else {
              <p class="mt-1 flex items-center gap-1 text-[12px] text-secondary"><app-icon name="work" [size]="14" />{{ 'nx.prj.fromDeal' | translate }}</p>
            }
            @if (invoiceType() === 'Manual' && newInvoiceData.partnerId && autoFilledFields().size > 0) {
              <p class="tile mt-2 flex items-center gap-2 px-3 py-2 text-[12px] font-medium"><app-icon name="edit_note" [size]="16" />{{ 'nx.tfi.fin.inv.autoFilledNote' | translate }}</p>
            }
          </div>

          <label class="block"><span class="field-label flex items-center gap-1">{{ 'nx.tfi.fin.inv.vatNumber' | translate }}
              @if (autoFilledFields().has('vatNumber')) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFilled' | translate }}</span> }</span>
            <input class="field" type="text" [(ngModel)]="newInvoiceData.vatNumber" [placeholder]="'nx.tfi.fin.inv.vatNumberHint' | translate" /></label>

          <label class="block"><span class="field-label flex items-center gap-1">{{ 'nx.tfi.fin.inv.customerAccount' | translate }}
              @if (invoiceType() === 'Deal' || autoFilledFields().has('customerAccount')) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFilled' | translate }}</span> }</span>
            <input class="field" type="text" [(ngModel)]="newInvoiceData.customerAccount" [readonly]="invoiceType() === 'Deal'" [class]="lockedClass()" [placeholder]="'nx.tfi.fin.inv.customerAccountHint' | translate" /></label>

          <label class="block min-[640px]:col-span-2"><span class="field-label flex items-center gap-1">{{ 'nx.tfi.fin.inv.customerName' | translate }}
              @if (invoiceType() === 'Deal' || autoFilledFields().has('customerName')) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFilled' | translate }}</span> }</span>
            <input class="field" type="text" [(ngModel)]="newInvoiceData.customerName" [readonly]="invoiceType() === 'Deal'" [class]="lockedClass()" [placeholder]="'nx.tfi.fin.inv.customerNameHint' | translate" /></label>

          <label class="block min-[640px]:col-span-2"><span class="field-label flex items-center gap-1">{{ 'nx.tfi.fin.inv.billingAddress' | translate }}
              @if (invoiceType() === 'Deal' || autoFilledFields().has('billingAddress')) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFilled' | translate }}</span> }</span>
            <input class="field" type="text" [(ngModel)]="newInvoiceData.billingAddress" [readonly]="invoiceType() === 'Deal'" [class]="lockedClass()" [placeholder]="'nx.tfi.fin.inv.billingAddressHint' | translate" /></label>

          <label class="block min-[640px]:col-span-2"><span class="field-label flex items-center gap-1">{{ 'nx.tfi.fin.inv.deliveryAddress' | translate }}
              @if (invoiceType() === 'Deal' || autoFilledFields().has('deliveryAddress')) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.autoFilled' | translate }}</span> }</span>
            <input class="field" type="text" [(ngModel)]="newInvoiceData.deliveryAddress" [readonly]="invoiceType() === 'Deal'" [class]="lockedClass()" [placeholder]="'nx.tfi.fin.inv.deliveryAddressHint' | translate" /></label>

          <label class="block"><span class="field-label">{{ 'nx.tfi.fin.col.due' | translate }}</span>
            <input id="due_date" class="field num" type="date" [(ngModel)]="newInvoiceData.dueDate" /></label>

          <label class="block"><span class="field-label flex items-center gap-1">{{ 'vat.totalTtc' | translate }} (MAD)
              @if (invoiceLines().length > 0) { <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.computed' | translate }}</span> }</span>
            <input class="field num" type="text" readonly disabled [value]="formatCurrency(netToPay())" /></label>
        </section>

        <!-- Supplier bill: the expense account it goes to -->
        @if (newInvoiceData.type === 'Vendor' && needsAccount()) {
          <section class="card p-4">
            <app-expense-account-field [partnerId]="newInvoiceData.partnerId || null" [text]="linesText()" [(value)]="expenseAccount" [(remember)]="rememberAccount" />
          </section>
        }

        <!-- ④ Line items -->
        <section class="card p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <app-icon name="format_list_bulleted" [size]="18" /><h3 class="text-[13px] font-semibold">{{ 'nx.tfi.fin.inv.lines' | translate }}</h3>
              @if (invoiceType() === 'Deal' && invoiceLines().length > 0) {
                <span class="chip chip-neutral">{{ 'nx.tfi.fin.inv.inherited' | translate: { n: invoiceLines().length } }}</span>
              }
            </div>
            <span class="num text-[12px] text-secondary">{{ 'nx.tfi.fin.inv.subtotal' | translate: { amount: formatCurrency(computedTotal()) } }}</span>
          </div>

          @if (invoiceLines().length > 0) {
            <div class="mt-3 grid gap-1">
              @for (line of invoiceLines(); track $index; let i = $index) {
                <div class="tile-white p-3">
                  <div class="grid grid-cols-2 items-end gap-2 min-[860px]:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_70px_104px_minmax(0,150px)_112px_32px]">
                    <label class="block min-w-0"><span [class]="lineLabel(i)">{{ 'nx.tfi.fin.inv.item' | translate }}</span>
                      <input class="field bg-surface" [ngModel]="line.item" (ngModelChange)="patchLine(i, 'item', $event)" [placeholder]="'nx.tfi.fin.inv.itemHint' | translate" /></label>
                    <label class="block min-w-0"><span [class]="lineLabel(i)">{{ 'nx.col.description' | translate }}</span>
                      <input class="field bg-surface" [ngModel]="line.description" (ngModelChange)="patchLine(i, 'description', $event)" [placeholder]="'nx.tfi.fin.inv.descriptionHint' | translate" /></label>
                    <label class="block"><span [class]="lineLabel(i)">{{ 'nx.tfi.fin.inv.qty' | translate }}</span>
                      <input class="field num bg-surface px-2 text-center" type="number" min="1" [ngModel]="line.qty" (ngModelChange)="patchLine(i, 'qty', +$event)" /></label>
                    <label class="block"><span [class]="lineLabel(i)">{{ 'nx.tfi.fin.inv.unitPrice' | translate }}</span>
                      <input class="field num bg-surface px-2 text-end" type="number" min="0" [ngModel]="line.unitPrice" (ngModelChange)="patchLine(i, 'unitPrice', +$event)" /></label>
                    <!-- VAT code: determined, unless picked by hand -->
                    <div class="min-w-0">
                      <span [class]="lineLabel(i)">{{ 'vat.column' | translate }}</span>
                      <div class="flex items-center gap-1">
                        <select class="field min-w-0 bg-surface px-2" [attr.aria-label]="'vat.column' | translate" [ngModel]="line.vatCode ?? null" (ngModelChange)="setLineVat(i, $event)">
                          @for (c of groups.vatCodes(); track c.code) { <option [ngValue]="c.code">{{ groups.vatLabel(c.code) }}</option> }
                        </select>
                        @if (line.vatManual) {
                          <button type="button" class="chip chip-neutral shrink-0 border-0" [title]="'vat.manualHint' | translate" (click)="resetLineVat(i)">{{ 'vat.manual' | translate }}</button>
                        }
                      </div>
                    </div>
                    <div class="num self-end pb-3 text-end text-[12px] font-semibold">{{ formatCurrency(line.qty * line.unitPrice) }}</div>
                    <button type="button" class="btn btn-surface btn-icon btn-sm mb-[5px] w-8 justify-self-end" (click)="removeLine(i)" [attr.aria-label]="'nx.tfi.fin.inv.removeLine' | translate" [title]="'nx.tfi.fin.inv.removeLine' | translate"><app-icon name="delete" [size]="16" /></button>
                  </div>
                  @if (groups.enabled() || catalog().length) {
                    <!-- Product and accounting overrides for this line (optional) -->
                    <div class="mt-2 flex flex-wrap items-center gap-2">
                      @if (catalog().length) {
                        <select class="field h-9 w-auto max-w-64 bg-surface text-[12px]" [attr.aria-label]="'vat.product' | translate" [ngModel]="line.productId ?? null" (ngModelChange)="setLineProduct(i, $event)">
                          <option [ngValue]="null">{{ 'vat.noProduct' | translate }}</option>
                          @for (p of catalog(); track p.id) { <option [ngValue]="p.id">{{ p.sku }} · {{ p.name }}</option> }
                        </select>
                      }
                      @if (groups.enabled()) {
                        <select class="field h-9 w-auto max-w-64 bg-surface text-[12px]" [attr.aria-label]="'ledger.groups.product' | translate" [ngModel]="line.productGroupId ?? null" (ngModelChange)="patchLine(i, 'productGroupId', $event)">
                          <option [ngValue]="null">{{ 'ledger.groups.lineProductDefault' | translate }}</option>
                          @for (g of groups.productGroups(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
                        </select>
                        <select class="field h-9 w-auto max-w-64 bg-surface text-[12px]" [attr.aria-label]="'ledger.costCenter' | translate" [ngModel]="line.costCenterId ?? null" (ngModelChange)="patchLine(i, 'costCenterId', $event)">
                          <option [ngValue]="null">{{ 'ledger.groups.noCostCenter' | translate }}</option>
                          @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                        </select>
                      }
                    </div>
                  }
                  @if (newInvoiceData.type === 'Vendor') {
                    <!-- Supplier bill: the line's dimensions (optional), folded -->
                    <div class="mt-2">
                      <app-dimension-fields [compact]="true" [value]="line.dims ?? emptyDims" (valueChange)="setLineDims(i, $event)" [vendorPlaceholder]="'dimensions.billVendor' | translate" />
                    </div>
                  }
                </div>
              }

              <!-- Running total footer -->
              <div class="tile-white grid gap-1 px-4 py-3 text-[12px]">
                <div class="flex justify-end gap-4"><span class="text-secondary">{{ 'vat.subtotal' | translate }}</span>
                  <span class="num w-32 text-end font-semibold">{{ formatCurrency(computedTotal()) }}</span></div>
                @for (r of vatRows(); track r.vatCode) {
                  <div class="flex justify-end gap-4"><span class="text-secondary">{{ groups.vatLabel(r.vatCode) }} · {{ 'vat.on' | translate: { base: formatCurrency(r.base) } }}</span>
                    <span class="num w-32 text-end">{{ formatCurrency(r.vat) }}</span></div>
                }
                @for (d of pickedAdvances(); track d.id) {
                  <div class="flex justify-end gap-4"><span class="text-secondary">{{ 'advances.deductionRow' | translate: { number: d.number || '—', date: shortDate(d.date) } }}</span>
                    <span class="num w-32 text-end">−{{ formatCurrency(d.remainingBase + d.remainingVat) }}</span></div>
                }
                <div class="mt-1 flex justify-end gap-4 border-t border-line pt-2">
                  <span class="font-semibold">{{ (pickedAdvances().length ? 'advances.netToPay' : 'vat.totalTtc') | translate }}</span>
                  <span class="num w-32 text-end font-semibold">{{ formatCurrency(netToPay()) }}</span></div>
                @for (m of vatMentions(); track m) { <p class="text-end text-[11px] italic text-secondary">{{ m }}</p> }
              </div>
            </div>
          } @else {
            <div class="tile-white mt-3 grid place-items-center gap-1 px-4 py-6 text-center">
              <app-icon name="receipt_long" [size]="28" class="text-faint" />
              <p class="text-[12px] text-secondary">{{ 'nx.tfi.fin.inv.noLines' | translate }}</p>
              @if (invoiceType() === 'Deal') { <p class="text-[12px] text-secondary">{{ 'nx.tfi.fin.inv.noLinesDeal' | translate }}</p> }
            </div>
          }

          <button type="button" class="btn btn-white btn-sm mt-2" (click)="addBlankLine()"><app-icon name="add" [size]="16" />{{ 'nx.tfi.fin.inv.addLine' | translate }}</button>
        </section>

        <!-- ⑤ Deduct advances (final invoice) -->
        @if (openAdvances().length) {
          <section class="card p-4">
            <div class="flex flex-wrap items-center gap-2">
              <app-icon name="request_quote" [size]="18" /><h3 class="text-[13px] font-semibold">{{ 'advances.deductTitle' | translate }}</h3>
              <span class="ms-auto text-[12px] text-secondary">{{ 'advances.deductHint' | translate }}</span>
            </div>
            <div class="mt-2 grid gap-1">
              @for (a of openAdvances(); track a.id) {
                <label class="tile-white flex cursor-pointer flex-wrap items-center gap-2.5 px-3 py-2">
                  <input type="checkbox" class="accent-black" [checked]="deducted().has(a.id)" (change)="toggleDeduction(a.id)" />
                  <span class="min-w-0 flex-1 text-[13px]">{{ a.number || '—' }} · {{ shortDate(a.date) }}</span>
                  <span class="num text-[12px] text-secondary">{{ formatCurrency(a.remainingBase) }} + {{ formatCurrency(a.remainingVat) }}</span>
                  <span class="chip" [class]="a.status === 'PAID' ? 'chip-pos' : 'chip-neutral'">{{ ('advances.apiStatus.' + a.status) | translate }}</span>
                </label>
              }
            </div>
          </section>
        }

        <!-- Validation banner -->
        @if (formValidationError()) {
          <p class="tile flex items-start gap-1.5 px-4 py-3 text-[12px] text-danger" role="alert"><app-icon name="error" [size]="16" /><span>{{ formValidationError() }}</span></p>
        }
      </div>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" class="btn btn-ghost" (click)="closed.emit()">{{ 'nx.common.cancel' | translate }}</button>
        <div class="flex items-center gap-1">
          <button type="button" class="btn btn-white" (click)="saveInvoice('Draft')"><app-icon name="save" [size]="18" />{{ 'nx.tfi.fin.inv.saveDraft' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveInvoice('Pending')"><app-icon name="send" [size]="18" />{{ 'nx.tfi.fin.inv.saveSend' | translate }}</button>
        </div>
      </div>
    </app-dialog>
  `,
})
export class InvoiceFormDialogComponent implements OnInit {
  state = inject(CrmStateService);
  private invoicesService = inject(InvoicesService);
  private translation = inject(TranslationService);
  groups = inject(LedgerGroupsStore);
  private advancesApi = inject(AdvancesApi);
  readonly shortDate = shortDate;

  /** Customer invoice or supplier bill: the tab the dialog was opened from. */
  type = input<'Customer' | 'Vendor'>('Customer');
  /** Catalog products a line can point to (its VAT code follows the product); loaded once by the page. */
  catalog = input<CatalogProduct[]>([]);
  closed = output<void>();

  /** Advance invoices of the partner (and deal) not yet deducted, and the ones ticked for deduction. */
  openAdvances = signal<OpenAdvance[]>([]);
  deducted = signal<Set<string>>(new Set());
  formValidationError = signal('');

  // ── Invoice Type Modality ─────────────────────────────────────────────────
  /** Tracks which invoice creation pathway the user selected. */
  invoiceType = signal<'Manual' | 'Deal'>('Manual');

  // ── Line Items Signal ─────────────────────────────────────────────────────
  /**
   * Active invoice line items — combines deal-inherited lines and manually
   * appended custom entries. Drives both the UI table and the computed total.
   */
  invoiceLines = signal<InvoiceLine[]>([]);

  /** Supplier bills: the expense account, and whether the supplier's next bills take it too. */
  expenseAccount = signal<string | null>(null);
  rememberAccount = signal(false);
  private accountField = viewChild(ExpenseAccountFieldComponent);
  /** Lines of a product or a product group take their account from it; the others take the bill's. */
  needsAccount = computed(() => !this.invoiceLines().length || this.invoiceLines().some(l => !l.productId && !l.productGroupId));
  linesText = computed(() => this.invoiceLines().map(l => `${l.item} ${l.description ?? ''}`.trim()).filter(Boolean).join(' ; '));

  /** Reactive sum of all line items: qty × unitPrice. */
  computedTotal = computed(() =>
    this.invoiceLines().reduce((sum, l) => sum + l.qty * l.unitPrice, 0)
  );

  /** One row per VAT code the lines use, as the PDF prints them. */
  vatRows = computed(() => vatBreakdown(this.groups.vatCodes(),
    this.invoiceLines().map(l => ({ base: (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), vatCode: l.vatCode }))));
  vatTotal = computed(() => round2(this.vatRows().reduce((s, r) => s + r.vat, 0)));
  /** Exemption mentions of the codes in use ("Exonéré de TVA, article 92-I-1° du CGI…"). */
  vatMentions = computed(() => [...new Set(this.vatRows().map(r => r.mention).filter((m): m is string => !!m))]);
  pickedAdvances = computed(() => this.openAdvances().filter(a => this.deducted().has(a.id)));
  /** Lines + VAT − the deducted advances (before VAT and VAT). */
  netToPay = computed(() => round2(this.computedTotal() + this.vatTotal()
    - this.pickedAdvances().reduce((s, a) => s + (Number(a.remainingBase) || 0) + (Number(a.remainingVat) || 0), 0)));

  // ── Eligible Customers (Prospects blocked) ────────────────────────────────
  /** Only Partners with type === 'Customer' may be invoiced. */
  /** Customers for an invoice, suppliers for a supplier bill. */
  invoiceEligibleCustomers() {
    const type = this.newInvoiceData.type === 'Vendor' ? 'Vendor' : 'Customer';
    return this.state.partners().filter(p => p.type === type);
  }

  // ── Form State ────────────────────────────────────────────────────────────
  newInvoiceData: {
    type: 'Customer' | 'Vendor';
    partnerId: string;
    dealId: string;
    missionId: string;
    dueDate: string;
    customerAccount: string;
    customerName: string;
    billingAddress: string;
    deliveryAddress: string;
    vatNumber: string;
  } = this.blankForm();

  /** Tracks which fields were auto-filled from the CustomerCard. */
  autoFilledFields = signal<Set<string>>(new Set());

  constructor() {
    // The posting setup or the catalog arrived: lines not set by hand get their VAT code again.
    effect(() => {
      this.groups.vatContext();
      this.catalog();
      untracked(() => this.redetermine());
    });
    // When switching back to Manual, clear deal-bound locked fields and lines
    effect(() => {
      if (this.invoiceType() === 'Manual') {
        this.newInvoiceData.dealId = '';
        this.invoiceLines.set([]);
      }
    });
  }

  /** What "New Invoice" did before showing the modal: a blank form of the tab's type. */
  ngOnInit(): void {
    this.newInvoiceData = this.blankForm();
    this.groups.ensure(true);
    // Default the type based on the active sidebar tab
    this.newInvoiceData.type = this.type() === 'Vendor' ? 'Vendor' : 'Customer';
    this.invoiceType.set('Manual');
    this.invoiceLines.set([]);
    this.formValidationError.set('');
    this.autoFilledFields.set(new Set());
    this.openAdvances.set([]);
    this.deducted.set(new Set());
  }

  // ── Form helpers ──────────────────────────────────────────────────────────

  private blankForm() {
    return {
      type: 'Customer' as 'Customer' | 'Vendor',
      partnerId: '',
      dealId: '',
      missionId: '',
      dueDate: '',
      customerAccount: '',
      customerName: '',
      billingAddress: '',
      deliveryAddress: '',
      vatNumber: '',
    };
  }

  /** Switch pathway; clears deal context and line items when going Manual. */
  setInvoiceType(type: 'Manual' | 'Deal') {
    this.invoiceType.set(type);
    this.formValidationError.set('');
    if (type === 'Manual') {
      this.newInvoiceData.dealId = '';
      this.invoiceLines.set([]);
    }
  }

  /**
   * Called when the user picks a Deal.
   * ① Locks the Partner to the deal's partnerId.
   * ② Auto-fills admin fields (customerAccount, deliveryAddress, customerName).
   * ③ Inherits all deal / proposal lines into invoiceLines signal.
   */
  onDealSelected(dealId: string) {
    if (!dealId) { this.invoiceLines.set([]); return; }

    const deal = this.state.deals().find(d => d.id === dealId);
    if (!deal) return;

    // ── Lock partner ──────────────────────────────────────────────────────
    this.newInvoiceData.partnerId = deal.partnerId;

    // ── Auto-fill admin fields ────────────────────────────────────────────
    this.newInvoiceData.customerAccount = deal.customerAccount ?? '';
    this.newInvoiceData.deliveryAddress = deal.deliveryAddress ?? '';

    const partner = this.state.partners().find(p => p.id === deal.partnerId);
    this.newInvoiceData.customerName = partner?.name ?? '';

    // ── Inherit line items ────────────────────────────────────────────────
    // Prefer deal.orderLines → fall back to linked proposal lines
    const sourceLines = deal.orderLines && deal.orderLines.length > 0
      ? deal.orderLines
      : (this.state.proposals().find(pr => pr.id === deal.proposalId)?.lines ?? []);

    const inherited: InvoiceLine[] = sourceLines.map(l => ({
      item:       l.product,
      description: l.description || '',
      qty:         l.qty,
      unitPrice:   l.unitPrice,
      type:        'service' as const,   // default; user can override per row
      // Deal lines name their product: the catalog entry with that name or SKU gives the VAT code.
      productId:   this.catalog().find(p => p.name === l.product || p.sku === l.product)?.id ?? null,
    }));

    this.invoiceLines.set(inherited.map(l => this.withVat(l)));
    this.formValidationError.set('');
    this.loadOpenAdvances();
  }

  /**
   * Called when the user manually picks a Customer (Manual pathway).
   * Auto-fills Customer Name, VAT, Billing Address, and Delivery Address
   * from the linked CustomerCard when available.
   */
  onPartnerSelected(partnerId: string) {
    if (!partnerId) {
      // Clear auto-filled fields when selection is cleared
      this.autoFilledFields.set(new Set());
      this.newInvoiceData.customerName = '';
      this.newInvoiceData.vatNumber = '';
      this.newInvoiceData.billingAddress = '';
      this.newInvoiceData.deliveryAddress = '';
      return;
    }

    const partner = this.state.partners().find(p => p.id === partnerId);
    if (!partner) return;

    const filled = new Set<string>();

    // ── Customer Name ──────────────────────────────────────────────────────
    this.newInvoiceData.customerName = partner.name;
    filled.add('customerName');

    // ── Enrich from CustomerCard ───────────────────────────────────────────
    const card = this.state.getCustomerCard(partnerId);
    if (card) {
      // VAT: use ICE field (Identifiant Commun de l'Entreprise — Morocco VAT)
      if (card.ice) {
        this.newInvoiceData.vatNumber = card.ice;
        filled.add('vatNumber');
      } else if (card.tp) {
        this.newInvoiceData.vatNumber = card.tp;
        filled.add('vatNumber');
      }

      // Billing Address: prefer 'Billing' or 'Siège Social / Fiscal' address type
      const billingAddr = card.addresses.find(a =>
        a.addressType === 'Billing' || a.addressType === 'Siège Social / Fiscal'
      ) ?? card.addresses.find(a => a.isPrimary) ?? card.addresses[0];
      if (billingAddr) {
        this.newInvoiceData.billingAddress =
          [billingAddr.streetAddress, billingAddr.industrialZone, billingAddr.postalCode, billingAddr.city]
            .filter(Boolean).join(', ');
        filled.add('billingAddress');
      }

      // Delivery Address: prefer 'Delivery' type, fall back to billing
      const deliveryAddr = card.addresses.find(a => a.addressType === 'Delivery')
        ?? billingAddr;
      if (deliveryAddr) {
        this.newInvoiceData.deliveryAddress =
          [deliveryAddr.streetAddress, deliveryAddr.industrialZone, deliveryAddr.postalCode, deliveryAddr.city]
            .filter(Boolean).join(', ');
        filled.add('deliveryAddress');
      }

      // Customer Account from ERP account code
      if (card.erpAccount) {
        this.newInvoiceData.customerAccount = card.erpAccount;
        filled.add('customerAccount');
      } else if (card.accountId) {
        this.newInvoiceData.customerAccount = card.accountId;
        filled.add('customerAccount');
      }
    }

    this.autoFilledFields.set(filled);
    this.formValidationError.set('');
    this.redetermine();
    this.loadOpenAdvances();
  }

  /** Append a blank custom line to the invoice. */
  addBlankLine() {
    this.invoiceLines.update(lines => [
      ...lines,
      this.withVat({ item: '', description: '', qty: 1, unitPrice: 0, type: 'service' as const })
    ]);
  }

  // ── VAT per line (general ledger phase 3) ─────────────────────────────────

  /** The section 1 order: line code, partner's EXEMPT business group, product, product group, TVA20. */
  private withVat(l: InvoiceLine): InvoiceLine {
    if (l.vatManual && l.vatCode) return { ...l, vatRate: vatFraction(this.groups.vatCodes(), l.vatCode) };
    const partner = this.state.partners().find(p => p.id === this.newInvoiceData.partnerId);
    const product = l.productId ? this.catalog().find(p => p.id === l.productId) ?? null : null;
    const code = determineVatCode(this.groups.vatContext(), {
      businessGroupId: partner?.businessGroupId ?? null, product, productGroupId: l.productGroupId ?? null,
    });
    return { ...l, vatCode: code, vatRate: vatFraction(this.groups.vatCodes(), code) };
  }

  private redetermine(): void {
    if (!this.invoiceLines().length) return;
    this.invoiceLines.update(lines => lines.map(l => this.withVat(l)));
  }

  setLineVat(i: number, code: string) {
    this.invoiceLines.update(lines => lines.map((l, idx) => idx === i
      ? { ...l, vatCode: code, vatRate: vatFraction(this.groups.vatCodes(), code), vatManual: true } : l));
  }

  /** The "manual" mark: back to the determined code. */
  resetLineVat(i: number) {
    this.invoiceLines.update(lines => lines.map((l, idx) => idx === i ? this.withVat({ ...l, vatManual: false }) : l));
  }

  setLineProduct(i: number, productId: string | null) {
    const p = productId ? this.catalog().find(x => x.id === productId) : undefined;
    this.invoiceLines.update(lines => lines.map((l, idx) => idx !== i ? l : this.withVat({
      ...l,
      productId: productId ?? null,
      item: p && !l.item.trim() ? p.name : l.item,
      unitPrice: p && !l.unitPrice ? Number(p.unitPrice) || 0 : l.unitPrice,
    })));
  }

  /** Advance invoices of this partner (and deal) that a final invoice can deduct; all ticked by default. */
  private loadOpenAdvances(): void {
    const partnerId = this.newInvoiceData.partnerId;
    const dealId = this.newInvoiceData.dealId || null;
    this.openAdvances.set([]);
    this.deducted.set(new Set());
    if (!partnerId) return;
    this.advancesApi.openAdvances(partnerId, dealId).subscribe({
      next: list => {
        if (this.newInvoiceData.partnerId !== partnerId || (this.newInvoiceData.dealId || null) !== dealId) return;
        this.openAdvances.set(list ?? []);
        this.deducted.set(new Set((list ?? []).map(a => a.id)));
      },
      error: () => { /* nothing to deduct */ },
    });
  }

  toggleDeduction(id: string) {
    this.deducted.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  readonly emptyDims = emptyDimensions();

  setLineDims(i: number, dims: Dimensions) {
    this.invoiceLines.update(lines => lines.map((l, idx) => idx === i ? { ...l, dims } : l));
  }

  /** Remove the line at index i. */
  removeLine(i: number) {
    this.invoiceLines.update(lines => lines.filter((_, idx) => idx !== i));
  }

  /**
   * Patch a single field on a line (Angular @for loops give us a snapshot,
   * so we must use update + spread to trigger change detection).
   */
  patchLine(i: number, field: keyof InvoiceLine, value: string | number | null) {
    this.invoiceLines.update(lines => {
      const copy = [...lines];
      copy[i] = { ...copy[i], [field]: value } as InvoiceLine;
      if (field === 'productGroupId') copy[i] = this.withVat(copy[i]);
      return copy;
    });
  }

  // ── Validation & Save ─────────────────────────────────────────────────────

  canCreate(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }

  /**
   * Validates the form and persists the invoice.
   * @param status 'Draft' → save-only; 'Pending' → save & send
   */
  saveInvoice(status: 'Draft' | 'Pending' = 'Pending') {
    if (!this.canCreate()) return;
    // Prospect guard (belt-and-suspenders, dropdown is already filtered)
    if (this.newInvoiceData.partnerId) {
      const partner = this.state.partners().find(p => p.id === this.newInvoiceData.partnerId);
      if (partner && partner.type !== (this.newInvoiceData.type === 'Vendor' ? 'Vendor' : 'Customer')) {
        this.formValidationError.set(this.translation.t('finance.errorInvoices'));
        return;
      }
    }

    // Deal invoice guard
    if (this.invoiceType() === 'Deal' && !this.newInvoiceData.dealId) {
      this.formValidationError.set(this.translation.t('finance.errorDeal'));
      return;
    }

    // Partner required
    if (!this.newInvoiceData.partnerId) {
      this.formValidationError.set(this.translation.t('finance.errorCustomer'));
      return;
    }

    // At least one meaningful line item OR non-zero manual total
    const total = this.computedTotal();
    if (total <= 0) {
      this.formValidationError.set(this.translation.t('finance.errorLineItems'));
      return;
    }

    // Due date required
    if (!this.newInvoiceData.dueDate) {
      this.formValidationError.set(this.translation.t('finance.errorDueDate'));
      return;
    }

    const bill = this.newInvoiceData.type === 'Vendor' && this.needsAccount();
    if (bill && !this.expenseAccount()) {
      this.formValidationError.set(this.translation.t('nx.exa.required'));
      return;
    }

    this.invoicesService.addInvoice({
      type:            this.newInvoiceData.type,
      partnerId:       this.newInvoiceData.partnerId,
      // The line sum is tax-exclusive; the backend adds VAT and returns the real total as `amount`.
      subtotal:        total,
      amount:          total,
      status:          status as 'Draft' | 'Pending',
      dueDate:         this.newInvoiceData.dueDate,
      dealId:          this.newInvoiceData.dealId || undefined,
      // Left out on a deal's invoice: the server puts it under the deal's project.
      missionId:       this.newInvoiceData.missionId || undefined,
      customerAccount: this.newInvoiceData.customerAccount || undefined,
      customerName:    this.newInvoiceData.customerName    || undefined,
      deliveryAddress: this.newInvoiceData.deliveryAddress || undefined,
      vatNumber:       this.newInvoiceData.vatNumber       || undefined,
      lines:           this.invoiceLines().length > 0 ? this.invoiceLines().map(l => this.lineToApi(l)) : undefined,
      advanceDeductions: this.openAdvances().length
        ? this.pickedAdvances().map(a => ({ advanceInvoiceId: a.id, base: Number(a.remainingBase) || 0, vat: Number(a.remainingVat) || 0 }))
        : undefined,
      ...(bill ? { expenseAccountId: this.expenseAccount()!, rememberExpenseAccount: this.rememberAccount() } : {}),
      createdBy:       this.state.currentUserId(),
    });

    this.closed.emit();
    this.formValidationError.set('');
  }

  /**
   * The line as the API takes it. Without the posting setup (users who cannot read the ledger) the
   * determined code may miss the partner's rule, so only a code picked by hand is sent and the
   * server determines the rest.
   */
  private lineToApi(l: InvoiceLine) {
    const { vatManual, dims, ...line } = l;
    if (!vatManual && !this.groups.vatReliable()) {
      delete line.vatCode;
      delete line.vatRate;
    }
    // Dimensions go on supplier bill lines only; the vendor defaults to the bill's partner on the API.
    return this.newInvoiceData.type === 'Vendor' && hasDimensions(dims) ? { ...line, ...dimensionsToApi(dims) } : line;
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Column headings show on the first line only once the line is laid out as a row. */
  lineLabel(i: number): string { return i > 0 ? 'field-label min-[860px]:sr-only' : 'field-label'; }
  optionClass(active: boolean): string { return active ? 'bg-black text-white' : 'bg-white text-black'; }
  /** Fields the deal drives are read-only and greyed. */
  lockedClass(): string { return this.invoiceType() === 'Deal' ? 'cursor-not-allowed bg-tile text-secondary' : ''; }

  /** Voice: pick the customer or supplier, as choosing it in the list does. */
  pickPartner(partnerId: string): void {
    this.newInvoiceData.partnerId = partnerId;
    this.onPartnerSelected(partnerId);
  }
  /** Voice: one more line with what was said. */
  addLine(item: string, qty: number, unitPrice: number): void {
    this.invoiceLines.update(lines => [...lines, this.withVat({ item, description: '', qty, unitPrice, type: 'service' as const })]);
  }
  /** Voice: the expense account by its number; false when it is not one. */
  setAccount(code: string): boolean { return this.accountField()?.pickCode(code) ?? false; }
  setDueDate(iso: string): void { this.newInvoiceData.dueDate = iso; }
}
