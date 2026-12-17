import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, inject, signal, computed, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { FinanceAgingComponent } from './finance-aging.component';
import { FinanceExpensesComponent } from './finance-expenses.component';
import { CrmStateService, Invoice } from '../services/crm-state.service';
import { InvoicesService } from '../services/domains/invoices.service';
import { DataStatusBannerComponent } from '../shared/data-status-banner.component';
import { AttachmentsComponent } from '../shared/attachments.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { remainingAmount } from '../services/domains/invoice.mapper';
import { PaymentsApi } from '../services/domains/payments.service';
import { TranslationService } from '../services/translation.service';
import { ApiService } from '../services/api.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { ToastService } from '../services/toast.service';
import { LedgerGroupsStore } from '../services/domains/ledger-groups.store';
import { LedgerEntryLinkComponent } from './ledger/ledger-entry-link.component';
import { CreditNoteDialogComponent } from './advances/credit-note-dialog.component';
import { AssetDialogComponent } from './assets/asset-dialog.component';
import { CatalogProduct, InventoryApi } from '../services/domains/inventory.service';
import { PageComponent } from '../kit/page.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { SegOption } from '../kit/segmented.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { DialogComponent } from '../kit/dialog.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { IconComponent } from '../kit/icon.component';
import { moneyParts } from '../kit/money';
import { InvoiceFormDialogComponent } from './finance/invoice-form-dialog.component';
import { PayLinkDialogComponent } from './finance/pay-link-dialog.component';
import { SchedulePaymentDialogComponent } from './finance/schedule-payment-dialog.component';
import { BillAccountDialogComponent } from './finance/bill-account-dialog.component';
import { FixedChargeDialogComponent } from './finance/fixed-charge-dialog.component';
import { RecordPaymentDialogComponent } from './finance/record-payment-dialog.component';
import { FinanceRecoveryComponent } from './finance/finance-recovery.component';
import { FinancePaymentsComponent } from './finance/finance-payments.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** 'Payments' is this front end's own tab (PLAN.md section 9, row X-02); the other six are bento-crm's. */
type FinanceTab = 'Customer' | 'Vendor' | 'Recovery' | 'Aging' | 'Expenses' | 'SupplierAging' | 'Payments';
const FINANCE_TABS: FinanceTab[] = ['Customer', 'Vendor', 'Recovery', 'Aging', 'Expenses', 'SupplierAging', 'Payments'];
/** Tabs of the Account Payables module; every other tab belongs to Account Receivables. */
const PAYABLE_TABS: FinanceTab[] = ['Vendor', 'Expenses', 'SupplierAging'];
/** Tabs the pill row does not offer: they share the Invoices pill and are switched inside the page. */
const STRIP_TABS: FinanceTab[] = ['Customer', 'Vendor', 'Recovery', 'Aging', 'SupplierAging'];
const INVOICE_STATUSES = ['Draft', 'Pending', 'Overdue', 'Paid', 'Credited'] as const;
type StatusFilter = '' | (typeof INVOICE_STATUSES)[number];

/**
 * Finance: customer invoices, supplier bills, recovery, aging, expenses and payments.
 * Logic carried over from bento-crm; the create-invoice, payment-link and schedule dialogs and the
 * Recovery view moved to child components under ./finance/.
 */
@Component({
  selector: 'app-finance',
  imports: [TrashButtonComponent, BillAccountDialogComponent, FormsModule, RouterLink, FinanceAgingComponent, FinanceExpensesComponent, DataStatusBannerComponent, AttachmentsComponent, TranslatePipe, LedgerEntryLinkComponent, CreditNoteDialogComponent, AssetDialogComponent, PageComponent, KpiCardComponent, PaginatorComponent, DialogComponent, EmptyStateComponent, IconComponent, InvoiceFormDialogComponent, PayLinkDialogComponent, SchedulePaymentDialogComponent, FixedChargeDialogComponent, RecordPaymentDialogComponent, FinanceRecoveryComponent, FinancePaymentsComponent],
  template: `
    <app-page [label]="heroLabel() | translate" [figure]="hero().figure" [trailing]="hero().trailing" [action]="heroAction()"
      [loading]="invoicesService.isLoading$() && activeTab() !== 'Expenses' && activeTab() !== 'Payments'" (act)="onHeroAction()">
      <p class="card-desc mb-2">{{ heroSubtitle() | translate }}</p>

      <!-- The top bar pills open each tab (?tab=), as bento-crm's module bar does; the page keeps no tab bar of its own. -->

      @if (isInvoiceTab()) {
        <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">
          <app-kpi-card [tall]="true" [value]="money0(outstandingTotal())" [loading]="invoicesService.isLoading$()"
                        [label]="('nx.tfi.fin.kpi.outstanding' | translate) + ' · ' + ('nx.tfi.fin.kpi.unpaidCount' | translate: { n: unpaidCount() })" />
          <app-kpi-card [tall]="true" [value]="money0(overdueTotal())" [loading]="invoicesService.isLoading$()"
                        [label]="('nx.tfi.fin.kpi.overdue' | translate) + ' · ' + ('nx.tfi.fin.kpi.overdueCount' | translate: { n: overdueCount() })" />
          <app-kpi-card [tall]="true" class="col-span-2 min-[1024px]:col-span-1" [value]="money0(paidTotal())" [loading]="invoicesService.isLoading$()"
                        [label]="('nx.tfi.fin.kpi.paid' | translate) + ' · ' + ('nx.tfi.fin.kpi.paidCount' | translate: { n: paidCount() })" />
        </div>
      }

      @if (activeTab() === 'Aging') {
        <app-finance-aging side="CUSTOMER" />
      }

      @if (activeTab() === 'SupplierAging') {
        <app-finance-aging side="VENDOR" />
      }

      @if (activeTab() === 'Expenses') {
        <app-finance-expenses [periodFrom]="periodFromDay()" [periodTo]="periodToDay()" />
      }

      @if (activeTab() === 'Payments') {
        @if (state.hasAuthority('PAYMENTS_READ')) {
          <app-finance-payments [periodFrom]="periodFromDay()" [periodTo]="periodToDay()" (showInvoice)="revealInvoice($event)" />
        } @else {
          <section class="card"><app-empty-state icon="lock" [title]="'nx.tfi.fin.pay.noAccess' | translate" /></section>
        }
      }

      <!-- Invoices view -->
      @if (isInvoiceTab()) {
        @if (invoicesService.isLoading$()) {
          <app-data-status-banner class="mt-2" [loading]="true" [variant]="'rows'" [columns]="7" [rows]="8" />
        } @else {
          <section class="card mt-2 px-3 pb-4 pt-3">
            <div class="flex flex-wrap items-center gap-2 px-2">
              <label class="flex items-center gap-2 text-[12px] text-secondary">{{ 'nx.col.status' | translate }}
                <select class="field h-9 w-auto pe-8 text-[12px]" [ngModel]="statusFilter()" (ngModelChange)="setStatusFilter($event)">
                  <option value="">{{ 'nx.table.all' | translate }}</option>
                  @for (s of statuses; track s) { <option [value]="s">{{ ('nx.e.istatus.' + s) | translate }}</option> }
                </select></label>
              @if (periodFrom() || periodTo()) {
                <span class="chip chip-axis h-9 gap-1.5 px-3"><app-icon name="date_range" [size]="14" /><span class="num">{{ periodText() }}</span>
                  <button type="button" class="grid size-5 place-items-center rounded-full border-0 bg-transparent p-0" (click)="clearPeriod()" [attr.aria-label]="'nx.tfi.fin.clearPeriod' | translate" [title]="'nx.tfi.fin.clearPeriod' | translate"><app-icon name="close" [size]="14" /></button></span>
              }
              <span class="ms-auto flex flex-wrap gap-1">
                @if (activeTab() === 'Vendor') {
                  @if (state.hasAuthority('PAYMENTS_READ')) {
                    <a routerLink="/finance/expense-reports" class="btn btn-white btn-sm"><app-icon name="receipt_long" [size]="16" />{{ 'expenseReports.tab' | translate }}</a>
                  }
                  <a routerLink="/finance/recurring" [queryParams]="{ tab: 'VENDOR' }" class="btn btn-white btn-sm"><app-icon name="autorenew" [size]="16" />{{ 'nx.tfi.fin.recurringBills' | translate }}</a>
                }
                <app-trash-button type="invoices" (restored)="invoicesService.load(undefined, true)" />
              </span>
            </div>

            <div class="hscroll mt-2">
              <table class="ptable min-w-[1040px]">
                <thead>
                  <tr>
                    <th scope="col">{{ 'nx.tfi.fin.col.ref' | translate }}</th>
                    <th scope="col">{{ 'nx.tfi.fin.col.partner' | translate }}</th>
                    <th scope="col">{{ 'nx.col.amount' | translate }}</th>
                    <th scope="col">{{ 'nx.tfi.fin.col.due' | translate }}</th>
                    <th scope="col">{{ 'nx.tfi.fin.col.createdBy' | translate }}</th>
                    <th scope="col">{{ 'nx.col.status' | translate }}</th>
                    <th scope="col" class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (invoice of paginatedInvoices(); track invoice.id) {
                    <tr [class.bg-white]="highlightId() === invoice.id">
                      <td class="whitespace-nowrap">
                        <span class="num font-medium">{{ invoice.invoiceNumber || '#' + invoice.id.slice(0, 8) }}</span>
                        @if (invoice.kind === 'ADVANCE') { <span class="chip chip-axis ms-1">{{ 'advances.badge' | translate }}</span> }
                        @if (invoice.type === 'Vendor' && invoice.fixedCharge) {
                          <span class="chip chip-neutral ms-1" [title]="'nx.fixed.help' | translate">{{ ('nx.fixed.chip.' + (invoice.fixedFrequency || 'MONTHLY')) | translate }}</span>
                        }
                        @if (invoice.kind === 'CREDIT_NOTE') {
                          <span class="chip chip-neutral ms-1">{{ 'creditNotes.badge' | translate }}</span>
                          @if (invoice.creditedInvoiceId) {
                            <button type="button" class="mt-0.5 block border-0 bg-transparent p-0 text-[12px] text-secondary underline-offset-2 hover:underline" (click)="showInvoice(invoice.creditedInvoiceId)">
                              {{ 'creditNotes.credits' | translate: { number: invoiceNumberOf(invoice.creditedInvoiceId) } }}</button>
                          }
                        }
                      </td>
                      <td class="whitespace-nowrap">
                        <div class="font-medium">{{ getPartnerName(invoice.partnerId) }}</div>
                        <div class="text-[12px] text-secondary">{{ getPartnerCity(invoice.partnerId) }}</div>
                        @if (invoice.type === 'Vendor' && !invoice.expenseAccountCode && canSetAccount(invoice)) {
                          <button type="button" class="block border-0 bg-transparent p-0 text-[12px] text-secondary underline-offset-2 hover:underline" (click)="accountFor.set(invoice)">{{ 'nx.exa.defaulted' | translate }}</button>
                        }
                        @if (invoice.type === 'Vendor' && invoice.expenseAccountCode) {
                          <div class="max-w-[260px] truncate text-[12px] text-secondary" [title]="invoice.expenseAccountName || ''"><span class="num">{{ invoice.expenseAccountCode }}</span> · {{ invoice.expenseAccountName }}</div>
                        }
                      </td>
                      <td class="whitespace-nowrap">
                        <div class="num font-semibold">{{ formatCurrency(invoice.amount) }}</div>
                        @if (invoice.status !== 'Paid' && (invoice.amountPaid || 0) > 0) {
                          <div class="num text-[12px] text-secondary">{{ 'invoices.partlyPaid' | translate: { paid: formatCurrency(invoice.amountPaid || 0), left: formatCurrency(remaining(invoice)) } }}</div>
                        }
                      </td>
                      <td class="whitespace-nowrap">
                        <div class="num t-muted">{{ invoice.dueDate }}</div>
                        @if (invoice.type === 'Vendor' && invoice.scheduledPaymentDate && invoice.status !== 'Paid') {
                          <div class="num text-[12px] text-secondary">{{ 'bills.payOn' | translate: { date: invoice.scheduledPaymentDate } }}</div>
                        }
                      </td>
                      <td class="t-muted whitespace-nowrap text-[12px]">{{ created(invoice) }}</td>
                      <td class="whitespace-nowrap">
                        <span class="chip" [class]="getStatusColor(invoice.status)">{{ ('nx.e.istatus.' + invoice.status) | translate }}</span>
                      </td>
                      <td class="t-num">
                        <div class="inline-flex items-center gap-1">
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="downloadPdf(invoice)" [title]="'nx.tfi.fin.act.pdf' | translate" [attr.aria-label]="'nx.tfi.fin.act.pdf' | translate">
                            <app-icon name="picture_as_pdf" [size]="16" /></button>
                          @if (invoice.status !== 'Draft' && groups.enabled()) {
                            <app-ledger-entry-link [compact]="true" [sourceType]="invoice.type === 'Vendor' ? 'BILL' : 'INVOICE'" [sourceId]="invoice.id" />
                          }
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openInvoiceAttachments(invoice)" [title]="'nx.tfi.fin.act.attachments' | translate" [attr.aria-label]="'nx.tfi.fin.act.attachments' | translate">
                            <app-icon name="attach_file" [size]="16" /></button>
                          @if (invoice.type === 'Customer' && invoice.status !== 'Paid' && invoice.status !== 'Draft' && canWrite()) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openPayLink(invoice)" [title]="'payLink.button' | translate" [attr.aria-label]="'payLink.button' | translate">
                              <app-icon name="link" [size]="16" /></button>
                          }
                          @if (invoice.type === 'Vendor' && invoice.status !== 'Paid' && canWrite()) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openSchedule(invoice)" [title]="'bills.schedule' | translate" [attr.aria-label]="'bills.schedule' | translate">
                              <app-icon name="event" [size]="16" /></button>
                          }
                          @if (invoice.type === 'Vendor' && invoice.kind !== 'CREDIT_NOTE' && canWrite()) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="fixingBill.set(invoice)" [title]="'nx.fixed.action' | translate" [attr.aria-label]="'nx.fixed.action' | translate"
                                    [attr.aria-pressed]="!!invoice.fixedCharge">
                              <app-icon name="event_repeat" [size]="16" /></button>
                          }
                          @if (canSetAccount(invoice)) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="accountFor.set(invoice)" [title]="'nx.exa.title' | translate" [attr.aria-label]="'nx.exa.title' | translate">
                              <app-icon name="account_tree" [size]="16" /></button>
                          }
                          @if (canCreditNote(invoice)) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="creditNoteFor.set(invoice)" [title]="'creditNotes.issue' | translate" [attr.aria-label]="'creditNotes.issue' | translate">
                              <app-icon name="undo" [size]="16" /></button>
                          }
                          @if (canCreateAsset(invoice)) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="assetFor.set(invoice)" [title]="'assets.createFromBillHint' | translate" [attr.aria-label]="'assets.createFromBill' | translate">
                              <app-icon name="inventory" [size]="16" /></button>
                          }
                          @if (canRecordPayment(invoice)) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openRecordPayment(invoice)" [title]="'nx.tfi.fin.pay.recordTitle' | translate" [attr.aria-label]="'nx.tfi.fin.pay.recordTitle' | translate">
                              <app-icon name="payments" [size]="16" /></button>
                          }
                          @if (invoice.status !== 'Paid' && invoice.status !== 'Credited' && invoice.kind !== 'CREDIT_NOTE' && canWrite()) {
                            <button type="button" class="btn btn-white btn-sm whitespace-nowrap" (click)="markInvoicePaid(invoice)">{{ 'nx.tfi.fin.act.markPaid' | translate }}</button>
                          }
                          @if (state.currentUserPermissions().canDeleteRecords) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="deleteInvoice(invoice)" [title]="'nx.tfi.fin.act.delete' | translate" [attr.aria-label]="'nx.tfi.fin.act.delete' | translate">
                              <app-icon name="delete" [size]="16" /></button>
                          }
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="7">
                        @if (filtering()) {
                          <app-empty-state icon="filter_alt_off" [title]="'nx.tfi.fin.emptyFiltered' | translate">
                            <button type="button" class="btn btn-black btn-sm" (click)="clearFilters()">{{ 'nx.tfi.fin.clearFilters' | translate }}</button>
                          </app-empty-state>
                        } @else {
                          <app-empty-state icon="receipt_long" [title]="'nx.tfi.fin.emptyTitle' | translate" [text]="(canCreate() ? 'nx.tfi.fin.emptyCreate' : 'nx.tfi.fin.emptyRead') | translate" />
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (filteredInvoices().length > 0) {
              <app-paginator [total]="filteredInvoices().length" [sizes]="[5, 10, 20, 50]" [size]="invoicesPageSize()" (sizeChange)="invoicesPageSize.set($event)"
                [page]="invoicesPage() - 1" (pageChange)="invoicesPage.set($event + 1)" />
            }
          </section>
        }
      }
      @if (invoicesService.error$()) {
        <app-data-status-banner class="mt-2" [error]="invoicesService.error$()" />
      }

      <!-- Recovery view (late payers reminders) -->
      @if (activeTab() === 'Recovery') {
        <app-finance-recovery [invoices]="overdueInvoices()" />
      }
    </app-page>

    <!-- Invoice attachments -->
    @if (attachmentsInvoice(); as invoiceForAttachments) {
      <app-dialog [open]="true" [title]="'nx.tfi.fin.attachmentsTitle' | translate: { number: invoiceForAttachments.invoiceNumber || '#' + invoiceForAttachments.id.slice(0, 8) }" [width]="560"
        [closeLabel]="'nx.common.close' | translate" (closed)="attachmentsInvoice.set(null)">
        <div class="card p-4">
          <app-attachments ownerEntityType="INVOICE" [ownerEntityId]="invoiceForAttachments.id" [canWrite]="canWrite()" />
        </div>
      </app-dialog>
    }
    @if (payLinkFor(); as inv) {
      <app-pay-link-dialog [invoice]="inv" (closed)="payLinkFor.set(null)" />
    }
    @if (scheduling(); as bill) {
      <app-schedule-payment-dialog [bill]="bill" (closed)="scheduling.set(null)" />
    }
    @if (fixingBill(); as bill) {
      <app-fixed-charge-dialog [bill]="bill" (closed)="fixingBill.set(null)" />
    }
    @if (accountFor(); as bill) {
      <app-bill-account-dialog [bill]="bill" (closed)="accountFor.set(null)" />
    }
    @if (creditNoteFor(); as inv) {
      <app-credit-note-dialog [invoice]="inv" (created)="onCreditNote()" (closed)="creditNoteFor.set(null)" />
    }
    @if (assetFor(); as bill) {
      <app-asset-dialog [bill]="bill" (saved)="onAssetCreated()" (closed)="assetFor.set(null)" />
    }
    @if (paymentFor(); as inv) {
      <app-record-payment-dialog [invoice]="inv" [presetAmount]="paymentAmount()" (saved)="paymentFor.set(null)" (closed)="paymentFor.set(null)" />
    }

    <!-- Create invoice / bill -->
    @if (invoiceModalOpen()) {
      <app-invoice-form-dialog [type]="activeTab() === 'Vendor' ? 'Vendor' : 'Customer'" [catalog]="catalog()" (closed)="invoiceModalOpen.set(false)" />
    }
  `
})
export class FinanceComponent {
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  invoicesService = inject(InvoicesService);
  translation = inject(TranslationService);
  private api = inject(ApiService);
  activeTab = signal<FinanceTab>('Customer');
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  /** The tab we just wrote to the URL, so the stale query emission before it lands is ignored. */
  private pendingUrlTab: FinanceTab | null | undefined;
  scheduling = signal<Invoice | null>(null);
  /** The supplier bill whose expense account is being changed. */
  accountFor = signal<Invoice | null>(null);
  private accountDialog = viewChild(BillAccountDialogComponent);
  canSetAccount(i: Invoice): boolean {
    // Lines of a product, a product group or a fixed asset take their account from it.
    const plain = !i.lines?.length || i.lines.some(l => !l.productId && !l.productGroupId && !l.fixedAssetId);
    return i.type === 'Vendor' && (i.kind ?? 'INVOICE') === 'INVOICE' && plain && this.canWrite();
  }
  /** A supplier bill being marked as a fixed charge (new front end, bento-api V50). */
  fixingBill = signal<Invoice | null>(null);
  private payments = inject(PaymentsApi);
  groups = inject(LedgerGroupsStore);
  private inventoryApi = inject(InventoryApi);
  /** Catalog products a line can point to (its VAT code follows the product). */
  catalog = signal<CatalogProduct[]>([]);
  private catalogLoaded = false;
  creditNoteFor = signal<Invoice | null>(null);
  /** A supplier bill a fixed asset is being created from (one of its lines). */
  assetFor = signal<Invoice | null>(null);
  /** The invoice row a credit note's link just jumped to. */
  highlightId = signal<string | null>(null);
  payLinkFor = signal<Invoice | null>(null);

  openPayLink(invoice: Invoice): void {
    this.payLinkFor.set(invoice);
  }

  /** True on the Account Payables tabs, so the page shows only that module's tabs. */
  payablesSide(): boolean {
    return PAYABLE_TABS.includes(this.activeTab());
  }

  isInvoiceTab(): boolean {
    return this.activeTab() === 'Customer' || this.activeTab() === 'Vendor';
  }

  openSchedule(bill: Invoice): void {
    this.scheduling.set(bill);
  }

  /** Shows a tab and mirrors it in ?tab= so the sidebar entry for it lights up. */
  setFinanceTab(tab: FinanceTab, syncUrl = true): void {
    if (syncUrl && this.activeTab() !== tab) {
      this.pendingUrlTab = tab;
      this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tab === 'Customer' ? null : tab }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    this.activeTab.set(tab);
    const labelMap: Record<string, string> = {
      'Customer': 'finance.customerInvoices',
      'Vendor': 'finance.vendorInvoices',
      'Recovery': 'finance.recovery',
      'Aging': 'aging.tab',
      'Expenses': 'expenses.tab',
      'SupplierAging': 'aging.supplierTab',
      'Payments': 'nx.pill.payments'
    };
    this.state.breadcrumbLabel.set(this.translation.t(labelMap[tab]));
  }

  canCreate(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('INVOICES_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('INVOICES_DELETE'); }

  markInvoicePaid(invoice: Invoice) {
    if (!this.canWrite()) return;
    // A payment for the open balance, not a bare status change, so the ledger settles the invoice too.
    const due = Math.round((Math.max(0, (invoice.amount || 0) - (invoice.amountPaid || 0))) * 100) / 100;
    if (!(due > 0) || !invoice.partnerId) {
      this.invoicesService.updateInvoice(invoice.id, { ...invoice, status: 'Paid' });
      return;
    }
    this.payments.record({
      partnerId: invoice.partnerId, invoiceId: invoice.id, amount: due,
      paymentDate: new Date().toISOString().slice(0, 10), method: 'BANK_TRANSFER',
    }).subscribe({
      next: () => this.invoicesService.load(undefined, true),
      error: () => this.toast.show(this.translation.t('invoices.markPaidFailed'), { type: 'error' }),
    });
  }

  attachmentsInvoice = signal<Invoice | null>(null);

  openInvoiceAttachments(invoice: Invoice) {
    this.attachmentsInvoice.set(invoice);
  }

  async deleteInvoice(invoice: Invoice) {
    if (!this.canDelete()) return;
    if (await this.confirmDialog.ask({
      title: this.translation.t('nx.tfi.fin.deleteAsk'), message: this.translation.t('nx.tfi.fin.deleteText', { number: '#' + invoice.id.slice(0, 8) }),
      confirmLabel: this.translation.t('nx.tfi.fin.act.delete'), danger: true,
    })) {
      this.invoicesService.deleteInvoice(invoice.id);
    }
  }

  downloadPdf(invoice: Invoice) {
    this.api.downloadInvoicePdf(invoice.id).subscribe({
      next: (blob) => {
        const filename = `facture-${invoice.invoiceNumber || invoice.id.substring(0, 8)}.pdf`;
        this.api.downloadBlob(blob, filename);
      },
      error: () => {
        // bento-crm set a message only the Recovery view displayed; a toast is seen on every tab.
        this.toast.show(this.translation.t('nx.tfi.fin.pdfFailed'), { type: 'error' });
      }
    });
  }

  invoiceModalOpen  = signal(false);

  // ── Invoice type filters ─────────────────────────────────────────────────
  /** Customer invoices (type === 'Customer') */
  customerInvoices = computed(() =>
    (this.invoicesService.allInvoices() || []).filter((inv: Invoice) => inv.type === 'Customer')
  );

  /** Vendor invoices (type === 'Vendor') */
  vendorInvoices = computed(() =>
    (this.invoicesService.allInvoices() || []).filter((inv: Invoice) => inv.type === 'Vendor')
  );

  /** The invoices behind the active tab — the stat cards summarise exactly what the table lists. */
  private activeInvoices = computed(() => (this.activeTab() === 'Vendor' ? this.vendorInvoices() : this.customerInvoices()));
  /** Sums what is still owed, so partial payments count the way the Aging view counts them. */
  private sum = (list: Invoice[]) => list.reduce((total, inv) => total + remainingAmount(inv), 0);
  remaining = remainingAmount;
  private unpaid = computed(() => this.activeInvoices().filter(i => i.status !== 'Paid'));
  private overdue = computed(() => this.activeInvoices().filter(i => i.status === 'Overdue'));
  private paid = computed(() => this.activeInvoices().filter(i => i.status === 'Paid'));
  outstandingTotal = computed(() => this.sum(this.unpaid()));
  overdueTotal = computed(() => this.sum(this.overdue()));
  paidTotal = computed(() => this.activeInvoices().reduce(
    (total, inv) => total + (inv.status === 'Paid' ? (inv.amount || 0) : (inv.amountPaid || 0)), 0));
  unpaidCount = computed(() => this.unpaid().length);
  overdueCount = computed(() => this.overdue().length);
  paidCount = computed(() => this.paid().length);

  /** Overdue invoices (status === 'Overdue') */
  overdueInvoices = computed(() =>
    this.customerInvoices().filter((inv: Invoice) => inv.status === 'Overdue')
  );

  constructor() {
    this.invoicesService.load();
    this.state.loadPartners();
    const tab = this.state.navigateTab() as FinanceTab | null;
    if (tab) {
      this.state.navigateTab.set(null);
    }
    if (tab && FINANCE_TABS.includes(tab)) this.setFinanceTab(tab);
    // The sidebar opens tabs through ?tab=, also while this page is already open.
    let first = true;
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const q = params.get('tab') as FinanceTab | null;
      const urlTab = q && FINANCE_TABS.includes(q) ? q : 'Customer';
      this.readPeriod(params.get('from'), params.get('to'));
      if (this.pendingUrlTab !== undefined) {
        if (urlTab !== this.pendingUrlTab) return;
        this.pendingUrlTab = undefined;
      }
      if (urlTab !== this.activeTab() || first) this.setFinanceTab(urlTab, false);
      first = false;
    });
  }

  // ── Credit notes ──────────────────────────────────────────────────────────

  canCreditNote(inv: Invoice): boolean {
    return this.canCreate() && inv.kind !== 'CREDIT_NOTE' && inv.status !== 'Draft' && inv.status !== 'Credited';
  }

  /** "Create fixed asset" on a supplier bill's lines (general ledger phase 3). */
  canCreateAsset(inv: Invoice): boolean {
    return inv.type === 'Vendor' && inv.kind !== 'CREDIT_NOTE' && !!inv.lines?.length && this.state.hasAuthority('LEDGER_WRITE');
  }

  onAssetCreated() {
    this.assetFor.set(null);
    this.invoicesService.load(undefined, true);
  }

  onCreditNote() {
    this.creditNoteFor.set(null);
    this.invoicesService.load(undefined, true);
  }

  invoiceNumberOf(id: string): string {
    const inv = this.invoicesService.getInvoiceById(id);
    return inv?.invoiceNumber || '#' + id.slice(0, 8);
  }

  /** From a credit note: the page of the invoice it credits, with that row marked for a moment. */
  showInvoice(id: string) {
    // A status or period filter that hides the credited invoice is dropped first.
    if (this.filtering() && !this.filteredInvoices().some(i => i.id === id)) this.clearFilters();
    const idx = this.filteredInvoices().findIndex(i => i.id === id);
    if (idx < 0) return;
    this.invoicesPage.set(Math.floor(idx / this.invoicesPageSize()) + 1);
    this.highlightId.set(id);
    setTimeout(() => { if (this.highlightId() === id) this.highlightId.set(null); }, 4000);
  }

  // ── Invoice list helpers ──────────────────────────────────────────────────

  /** The tab's invoices; the status and period filters of the new front end narrow them (both off by default). */
  filteredInvoices = () =>
    (this.activeTab() === 'Customer'
      ? this.customerInvoices()
      : this.vendorInvoices()).filter(i => this.passesFilters(i));

  invoicesPage = signal(1);
  invoicesPageSize = signal(10);
  invoicesTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredInvoices().length / this.invoicesPageSize())));
  paginatedInvoices = computed(() => {
    const start = (this.invoicesPage() - 1) * this.invoicesPageSize();
    return this.filteredInvoices().slice(start, start + this.invoicesPageSize());
  });

  getPartnerName(id: string) {
    return this.state.partners().find(p => p.id === id)?.name ?? this.translation.t('nx.tfi.fin.unknown');
  }
  getPartnerCity(id: string) {
    return this.state.partners().find(p => p.id === id)?.city ?? 'Casablanca';
  }
  getPartnerPhone(id: string) {
    return this.state.partners().find(p => p.id === id)?.phone ?? 'N/A';
  }

  /** Whole-number money for KPI cards, where decimals are noise. */
  money0(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(value);
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  getStatusColor(status: string) {
    switch (status) {
      case 'Paid':    return 'chip-pos';
      case 'Overdue': return 'chip-neg';
      case 'Pending': return 'chip-neutral text-conf-mid';
      case 'Credited': return 'chip-axis';
      case 'Draft':   return 'chip-white';
      default:        return 'chip-neutral';
    }
  }

  openCreateInvoiceModal() {
    if (!this.canCreate()) return;
    this.groups.ensure(true);
    // The dialog starts from a blank form of the active tab's type (see InvoiceFormDialogComponent.ngOnInit).
    if (!this.catalogLoaded) {
      this.catalogLoaded = true;
      this.inventoryApi.products().subscribe({
        next: list => this.catalog.set((list ?? []).filter(p => p.isActive !== false)),
        error: () => { /* no catalog: lines stay free text */ },
      });
    }
    this.invoiceModalOpen.set(true);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private t(key: string, params?: Record<string, string | number>): string { this.translation.currentLang(); return this.translation.t(key, params); }

  private expensesView = viewChild(FinanceExpensesComponent);
  private paymentsView = viewChild(FinancePaymentsComponent);
  private recoveryView = viewChild(FinanceRecoveryComponent);
  private invoiceForm = viewChild(InvoiceFormDialogComponent);

  /** The pill row offers Invoices, Payments and Expenses; the five tabs behind the Invoices pill are switched here. */
  showStrip = computed(() => STRIP_TABS.includes(this.activeTab()));
  tabOptions = computed<SegOption[]>(() => [
    { value: 'Customer', label: this.t('finance.customerInvoices'), count: this.customerInvoices().length },
    { value: 'Vendor', label: this.t('finance.vendorInvoices'), count: this.vendorInvoices().length },
    { value: 'Recovery', label: this.t('finance.recovery'), count: this.overdueInvoices().length || null },
    { value: 'Aging', label: this.t('aging.tab') },
    { value: 'SupplierAging', label: this.t('aging.supplierTab') },
  ]);
  /** What a click on a tab did in bento-crm. */
  pickTab(value: string): void {
    const tab = value as FinanceTab;
    this.setFinanceTab(tab);
    if (tab === 'Customer' || tab === 'Vendor') this.invoicesPage.set(1);
  }

  heroLabel = computed(() => this.activeTab() === 'Payments' ? 'nx.pill.payments' : this.payablesSide() ? 'finance.payables' : 'finance.receivables');
  heroSubtitle = computed(() => this.activeTab() === 'Payments' ? 'nx.tfi.fin.pay.subtitle' : this.payablesSide() ? 'finance.payablesSubtitle' : 'finance.receivablesSubtitle');
  /** The big figure: what is still owed on the side shown, the period's spending on Expenses, the net cash movement on Payments. */
  hero = computed(() => {
    switch (this.activeTab()) {
      case 'Expenses': return moneyParts(this.expensesView()?.summary()?.total ?? 0);
      case 'Payments': return moneyParts(this.paymentsView()?.net() ?? 0);
      case 'Recovery': return moneyParts(this.sum(this.overdueInvoices()));
      default: return moneyParts(this.sum((this.payablesSide() ? this.vendorInvoices() : this.customerInvoices()).filter(i => i.status !== 'Paid')));
    }
  });
  heroAction = computed(() => {
    switch (this.activeTab()) {
      case 'Customer': return this.canCreate() ? this.t('nx.tfi.fin.newInvoice') : '';
      case 'Vendor': return this.canCreate() ? this.t('nx.tfi.fin.newBill') : '';
      case 'Expenses': return this.state.hasAuthority('PAYMENTS_CREATE') ? this.t('expenses.add') : '';
      case 'Payments': return this.state.hasAuthority('PAYMENTS_READ') && this.state.hasAuthority('PAYMENTS_CREATE') ? this.t('nx.tfi.fin.pay.recordTitle') : '';
      default: return '';
    }
  });
  onHeroAction(): void {
    if (this.activeTab() === 'Expenses') this.expensesView()?.openForm();
    else if (this.activeTab() === 'Payments') this.paymentsView()?.openRecord();
    else this.openCreateInvoiceModal();
  }

  /** "Created by, on": what the old created-by badge showed. */
  created(c: { createdBy?: string; createdAt?: string }): string {
    if (!c.createdBy || !c.createdAt) return '—';
    const who = this.state.users().find(u => u.id === c.createdBy)?.displayName || c.createdBy;
    return `${who} · ${new Date(c.createdAt).toLocaleDateString(this.translation.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  // Status and period filters of the invoice list (bento-crm had none: parity row T-041).
  readonly statuses = INVOICE_STATUSES;
  statusFilter = signal<StatusFilter>('');
  /** ?from= and ?to= (ISO instants), written by the period voice commands and the search palette. */
  periodFrom = signal<Date | null>(null);
  periodTo = signal<Date | null>(null);
  periodFromDay = computed(() => this.day(this.periodFrom()));
  periodToDay = computed(() => this.day(this.periodTo()));
  filtering = computed(() => !!this.statusFilter() || !!this.periodFrom() || !!this.periodTo());

  private day(d: Date | null): string | null {
    return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null;
  }
  private readPeriod(from: string | null, to: string | null): void {
    const parse = (v: string | null): Date | null => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
    const f = parse(from), t = parse(to);
    if (f?.getTime() !== this.periodFrom()?.getTime()) this.periodFrom.set(f);
    if (t?.getTime() !== this.periodTo()?.getTime()) this.periodTo.set(t);
    this.invoicesPage.set(1);
  }
  private passesFilters(i: Invoice): boolean {
    const status = this.statusFilter();
    if (status && i.status !== status) return false;
    const from = this.periodFrom(), to = this.periodTo();
    if (!from && !to) return true;
    const at = new Date(i.invoiceDate || i.createdAt).getTime();
    if (Number.isNaN(at)) return false;
    return (!from || at >= from.getTime()) && (!to || at <= to.getTime());
  }
  periodText(): string {
    const show = (d: Date | null): string => d ? d.toLocaleDateString(this.translation.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '…';
    return `${show(this.periodFrom())} – ${show(this.periodTo())}`;
  }
  setStatusFilter(value: string): void {
    this.statusFilter.set(value as StatusFilter);
    this.invoicesPage.set(1);
  }
  clearPeriod(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { from: null, to: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  clearFilters(): void {
    this.statusFilter.set('');
    this.periodFrom.set(null);
    this.periodTo.set(null);
    this.invoicesPage.set(1);
    if (this.route.snapshot.queryParamMap.has('from') || this.route.snapshot.queryParamMap.has('to')) this.clearPeriod();
  }

  // Record a payment of any amount on an invoice or a bill (PLAN.md section 9, row X-02).
  paymentFor = signal<Invoice | null>(null);
  paymentAmount = signal<number | null>(null);
  canRecordPayment(inv: Invoice): boolean {
    return this.canWrite() && this.state.hasAuthority('PAYMENTS_CREATE') && inv.status !== 'Paid' && inv.status !== 'Credited' && inv.status !== 'Draft'
      && inv.kind !== 'CREDIT_NOTE' && !!inv.partnerId && remainingAmount(inv) > 0;
  }
  openRecordPayment(inv: Invoice, amount: number | null = null): void {
    this.paymentAmount.set(amount);
    this.paymentFor.set(inv);
  }

  /** From the Payments tab: the tab and page of the payment's invoice, with its row marked. */
  revealInvoice(id: string): void {
    const inv = this.invoicesService.getInvoiceById(id);
    if (!inv) return;
    this.setFinanceTab(inv.type === 'Vendor' ? 'Vendor' : 'Customer');
    this.showInvoice(id);
  }

  // Voice commands of this page (voice/commands/finance.commands.ts) act through these.
  /** The page may have just opened: the invoice list is awaited for a moment. */
  private async loaded(): Promise<void> {
    for (let waited = 0; (!this.invoicesService.isLoaded() || this.invoicesService.isLoading()) && waited < 5000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private async byNumber(spoken: unknown): Promise<Invoice> {
    await this.loaded();
    const wanted = normalize(String(spoken)).replace(/ /g, '');
    const key = (i: Invoice): string => normalize(i.invoiceNumber || '').replace(/ /g, '');
    const list = this.invoicesService.allInvoices();
    const hit = list.find(i => key(i) === wanted) ?? list.find(i => !!key(i) && key(i).endsWith(wanted)) ?? list.find(i => i.id.slice(0, 8) === wanted);
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private partnerByName(spoken: unknown, type: 'Customer' | 'Vendor'): string {
    const wanted = normalize(String(spoken));
    const list = this.state.partners().filter(p => p.type === type);
    const hit = list.find(p => normalize(p.name) === wanted) ?? list.find(p => normalize(p.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit.id;
  }
  private async reveal(spoken: unknown): Promise<Invoice> {
    const inv = await this.byNumber(spoken);
    this.revealInvoice(inv.id);
    return inv;
  }
  /** A tab's view mounts on the change detection after the tab was shown: it is awaited for a moment. */
  private async view<T>(ref: () => T | undefined): Promise<T> {
    for (let waited = 0; !ref() && waited < 2000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const v = ref();
    if (!v) throw new VoiceError('nx.tfi.fin.voice.notHere');
    return v;
  }
  private refuse(allowed: boolean): void { if (!allowed) throw new VoiceError('nx.tfi.fin.voice.notAllowed'); }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'finance.invoice.new': async (type, partner) => {
      this.setFinanceTab(type === 'Vendor' ? 'Vendor' : 'Customer');
      this.openCreateInvoiceModal();
      if (!partner) return;
      const id = this.partnerByName(partner, type === 'Vendor' ? 'Vendor' : 'Customer');
      (await this.view(this.invoiceForm)).pickPartner(id);
    },
    'finance.form.addLine': (item, qty, price) => {
      const form = this.invoiceForm();
      if (!form) throw new VoiceError('nx.tfi.fin.voice.noForm');
      form.addLine(String(item), Number(qty) || 1, Number(price) || 0);
    },
    'finance.form.save': status => {
      const form = this.invoiceForm();
      if (!form) throw new VoiceError('nx.tfi.fin.voice.noForm');
      form.saveInvoice(status === 'Draft' ? 'Draft' : 'Pending');
      // The form keeps itself open with its message when something is missing.
      if (form.formValidationError()) throw new VoiceError('nx.tfi.fin.voice.formInvalid', { reason: form.formValidationError() });
    },
    'finance.invoice.open': async number => { await this.reveal(number); },
    'finance.invoice.pdf': async number => { this.downloadPdf(await this.reveal(number)); },
    'finance.invoice.attachments': async number => { this.openInvoiceAttachments(await this.reveal(number)); },
    'finance.invoice.markPaid': async number => {
      const inv = await this.reveal(number);
      this.refuse(inv.status !== 'Paid' && inv.status !== 'Credited' && inv.kind !== 'CREDIT_NOTE' && this.canWrite());
      this.markInvoicePaid(inv);
    },
    'finance.invoice.pay': async (number, amount) => {
      const inv = await this.reveal(number);
      this.refuse(this.canRecordPayment(inv));
      this.openRecordPayment(inv, Number(amount) > 0 ? Number(amount) : null);
    },
    'finance.invoice.payLink': async number => {
      const inv = await this.reveal(number);
      this.refuse(inv.type === 'Customer' && inv.status !== 'Paid' && inv.status !== 'Draft' && this.canWrite());
      this.openPayLink(inv);
    },
    'finance.invoice.schedule': async number => {
      const inv = await this.reveal(number);
      this.refuse(inv.type === 'Vendor' && inv.status !== 'Paid' && this.canWrite());
      this.openSchedule(inv);
    },
    'finance.form.account': code => {
      const form = this.invoiceForm();
      if (!form) throw new VoiceError('nx.tfi.fin.voice.noForm');
      if (!form.setAccount(String(code))) throw new VoiceError('nx.voice.notFound', { name: String(code) });
    },
    'finance.invoice.account': async (number, code) => {
      const inv = await this.reveal(number);
      this.refuse(this.canSetAccount(inv));
      this.accountFor.set(inv);
      if (!code) return;
      // The dialog opens with the account chosen; the person reads it and saves.
      const field = await this.view(() => this.accountDialog()?.field());
      for (let waited = 0; !field.pickCode(String(code)); waited += 50) {
        if (waited >= 3000) throw new VoiceError('nx.voice.notFound', { name: String(code) });
        await new Promise(r => setTimeout(r, 50));
      }
    },
    'finance.invoice.creditNote': async number => {
      const inv = await this.reveal(number);
      this.refuse(this.canCreditNote(inv));
      this.creditNoteFor.set(inv);
    },
    'finance.invoice.asset': async number => {
      const inv = await this.reveal(number);
      this.refuse(this.canCreateAsset(inv));
      this.assetFor.set(inv);
    },
    'finance.invoice.delete': async number => {
      const inv = await this.byNumber(number);
      this.refuse(this.canDelete());
      // The voice bar already asked for confirmation.
      this.invoicesService.deleteInvoice(inv.id);
    },
    'finance.filter.status': status => {
      if (!this.isInvoiceTab()) this.setFinanceTab('Customer');
      this.setStatusFilter(String(status));
    },
    'finance.filter.clear': () => this.clearFilters(),
    'finance.recovery.selectAll': async on => { await this.loaded(); (await this.view(this.recoveryView)).selectAll(on !== false); },
    'finance.recovery.channel': async channel => { (await this.view(this.recoveryView)).reminderChannel.set(channel as 'WhatsApp' | 'SMS' | 'Email'); },
    'finance.recovery.language': async lang => { (await this.view(this.recoveryView)).setLanguage(lang === 'fr' ? 'fr' : 'ar'); },
    'finance.recovery.send': async () => {
      const view = await this.view(this.recoveryView);
      if (view.selectedInvoiceIds().length === 0) throw new VoiceError('nx.tfi.fin.voice.noneSelected');
      view.sendReminders();
    },
    'finance.expense.new': async () => { this.refuse(this.state.hasAuthority('PAYMENTS_CREATE')); (await this.view(this.expensesView)).openForm(); },
    'finance.expense.prefill': async (amount, category) => {
      this.refuse(this.state.hasAuthority('PAYMENTS_CREATE'));
      (await this.view(this.expensesView)).prefill(Number(amount) > 0 ? Number(amount) : null, category ? String(category) : null);
    },
    'finance.expense.category': async category => {
      if (!(await this.view(this.expensesView)).filterCategory(category ? String(category) : '')) throw new VoiceError('nx.voice.notFound', { name: String(category) });
    },
    'finance.payment.new': async () => { this.refuse(this.state.hasAuthority('PAYMENTS_CREATE')); (await this.view(this.paymentsView)).openRecord(); },
  }));
}
