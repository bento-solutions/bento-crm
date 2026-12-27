import { Component, DestroyRef, inject, signal, computed, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Partner, Proposal, Deal, PurchaseOrder, Task } from '../services/crm-state.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataStatusBannerComponent } from '../shared/data-status-banner.component';
import { DealsService } from '../services/domains/deals.service';
import { ProposalsService } from '../services/domains/proposals.service';
import { PurchaseOrdersService } from '../services/domains/purchase-orders.service';
import { PayablesApi } from '../services/domains/payables.service';
import { InvoicesService } from '../services/domains/invoices.service';
import { PartnersService } from '../services/domains/partners.service';
import { TasksService } from '../services/domains/tasks.service';
import { CrmStateService } from '../services/crm-state.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { UserPickerComponent } from '../shared/user-picker.component';
import { ApiService } from '../services/api.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { ToastService } from '../services/toast.service';
import { csvCell } from '../shared/csv.util';
import { PageComponent } from '../kit/page.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { moneyParts } from '../kit/money';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';
import { SalesDealsComponent } from './sales/sales-deals.component';
import { SalesProposalsComponent } from './sales/sales-proposals.component';
import { SalesPosComponent } from './sales/sales-pos.component';
import { SalesDealDialogComponent } from './sales/sales-deal-dialog.component';
import { SalesDealDrawerComponent } from './sales/sales-deal-drawer.component';
import { SalesProposalDialogsComponent } from './sales/sales-proposal-dialogs.component';
import { SalesPoDialogsComponent } from './sales/sales-po-dialogs.component';
import { devisTotals } from '../shared/devis-totals';

export type SalesStage = 'New Lead' | 'Qualified' | 'Meeting Scheduled' | 'Proposal Sent' | 'Negotiation' | 'Won / Lost';
export type SalesTab = 'deals' | 'proposals' | 'pos';
export type DealActivityType = 'calls' | 'emails' | 'meetings' | 'recordings' | 'notes' | 'followups';
const TAB_LABEL: Record<SalesTab, string> = { deals: 'sales.deals', proposals: 'sales.proposals', pos: 'sales.purchaseOrders' };

/**
 * Deals tab: the deal pipeline, quotes ("proposals") and purchase orders. Logic carried over from bento-crm;
 * the template is split into the child components of ./sales, which all bind to this class through `[host]`.
 */
@Component({
  selector: 'app-sales',
  imports: [FormsModule, TranslatePipe, PageComponent, SegmentedComponent, DialogComponent, IconComponent, DataStatusBannerComponent, UserPickerComponent,
    SalesDealsComponent, SalesProposalsComponent, SalesPosComponent, SalesDealDialogComponent, SalesDealDrawerComponent, SalesProposalDialogsComponent, SalesPoDialogsComponent],
  template: `
    <app-page [label]="hero().label" [figure]="hero().figure" [trailing]="hero().trailing" [action]="hero().action" [loading]="activeTabLoading()" (act)="heroAct()">
      <app-segmented class="mb-2 w-[min(560px,100%)]" [options]="tabOptions()" [value]="activeTab()" (valueChange)="pickTab($event)" />

      @if (activeTab() !== 'deals') {
        <app-data-status-banner [loading]="activeTabLoading()" [error]="activeTabError()" />
      }

      @switch (activeTab()) {
        @case ('deals') { <app-sales-deals [host]="this" /> }
        @case ('proposals') { <app-sales-proposals [host]="this" /> }
        @case ('pos') { <app-sales-pos [host]="this" /> }
      }
    </app-page>

    <app-sales-deal-dialog [host]="this" />
    <app-sales-deal-drawer [host]="this" />
    <app-sales-proposal-dialogs [host]="this" />
    <app-sales-po-dialogs [host]="this" />

    <!-- Assign task (deal drawer, proposal card and form, purchase order row and drawer) -->
    <app-dialog [open]="!!assignTaskModalOpen()" [title]="'nx.tsl.task.title' | translate" [subtitle]="assignTaskModalOpen()?.entityTitle || ''" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="assignTaskModalOpen.set(null)">
      @if (assignTaskModalOpen(); as ctx) {
        <form class="card grid gap-3 p-4" (ngSubmit)="saveAssignTask()">
          <p class="text-[12px] text-secondary">{{ 'nx.tsl.task.related' | translate }}: <span class="font-medium text-black">{{ ctx.entityTitle }}</span></p>
          <label><span class="field-label">{{ 'nx.tsl.task.name' | translate }} *</span><input class="field" name="ttitle" [(ngModel)]="assignTaskData.title" [placeholder]="'nx.tsl.task.namePh' | translate" /></label>
          <label><span class="field-label">{{ 'nx.tsl.task.description' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="tdesc" [(ngModel)]="assignTaskData.description" [placeholder]="'nx.tsl.task.descriptionPh' | translate"></textarea></label>
          <label><span class="field-label">{{ 'nx.tsl.task.team' | translate }}</span>
            <select class="field" name="tteam" [(ngModel)]="assignTaskData.assignedTeamId">
              <option value="">{{ 'nx.p.unassigned' | translate }}</option>
              @for (team of state.teams(); track team.id) { <option [value]="team.id">{{ team.name }}</option> }
            </select>
          </label>
          <div><span class="field-label">{{ 'nx.tsl.task.person' | translate }} *</span><app-user-picker [(value)]="assignTaskData.assignedToUserId" [placeholder]="'nx.tsl.task.personPh' | translate" /></div>
          <div class="flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="assignTaskModalOpen.set(null)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="submit" class="btn btn-black" [disabled]="!assignTaskData.title.trim() || !assignTaskData.assignedToUserId"><app-icon name="assignment" [size]="18" /> {{ 'nx.tsl.task.submit' | translate }}</button>
          </div>
        </form>
      }
    </app-dialog>
  `
})
export class SalesComponent {
  private notify = inject(ToastService);
  private confirmDialog = inject(ConfirmService);
  dealsService = inject(DealsService);
  proposalsService = inject(ProposalsService);
  purchaseOrdersService = inject(PurchaseOrdersService);
  private partnersService = inject(PartnersService);
  private tasksService = inject(TasksService);
  state = inject(CrmStateService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  translation = inject(TranslationService);
  private api = inject(ApiService);

  downloadProposalPdf(prop: Proposal): void {
    this.api.downloadProposalPdf(prop.id).subscribe({
      next: (blob) => this.api.downloadBlob(blob, `Devis_${prop.proposalNumber || prop.id.substring(0, 8)}.pdf`),
      error: () => console.error('Failed to download proposal PDF')
    });
  }

  downloadPOPdf(po: PurchaseOrder): void {
    this.api.downloadPurchaseOrderPdf(po.id).subscribe({
      next: (blob) => this.api.downloadBlob(blob, `bon-commande-${po.orderNumber || po.id.substring(0, 8)}.pdf`),
      error: () => console.error('Failed to download purchase order PDF')
    });
  }

  setActiveTab(tab: SalesTab, labelKey: string): void {
    this.activeTab.set(tab);
    this.breadcrumbLabel.set(this.translation.t(labelKey));
  }

  canCreateDeal(): boolean { return this.state.hasAuthority('DEALS_CREATE'); }
  canWriteDeal(): boolean { return this.state.hasAuthority('DEALS_WRITE'); }
  canCreateProposal(): boolean { return this.state.hasAuthority('PROPOSALS_CREATE'); }
  canWriteProposal(): boolean { return this.state.hasAuthority('PROPOSALS_WRITE'); }
  canDeleteProposal(): boolean { return this.state.hasAuthority('PROPOSALS_DELETE'); }

  // Delete confirmation
  proposalDeleteModalOpen = signal(false);
  proposalToDelete = signal<Proposal | null>(null);

  openProposalDeleteModal(proposal: Proposal) {
    if (!this.canDeleteProposal()) return;
    this.proposalToDelete.set(proposal);
    this.proposalDeleteModalOpen.set(true);
  }

  cancelProposalDelete() {
    this.proposalDeleteModalOpen.set(false);
    this.proposalToDelete.set(null);
  }

  confirmProposalDelete() {
    if (!this.canDeleteProposal()) return;
    const proposal = this.proposalToDelete();
    if (proposal) {
      this.proposalsService.deleteProposal(proposal.id);
    }
    this.proposalDeleteModalOpen.set(false);
    this.proposalToDelete.set(null);
    this.closeProposalDrawer();
  }
  canCreatePO(): boolean { return this.state.hasAuthority('PURCHASE_ORDERS_CREATE'); }
  canWritePO(): boolean { return this.state.hasAuthority('PURCHASE_ORDERS_WRITE'); }

  private payables = inject(PayablesApi);
  private invoicesService = inject(InvoicesService);
  billingPO = signal<PurchaseOrder | null>(null);
  billBusy = signal(false);
  billForm = signal({ supplierInvoiceNumber: '', invoiceDate: new Date().toISOString().slice(0, 10), paymentTermsDays: 30 });

  /** A confirmed or delivered order that has not been billed yet can become the supplier's bill. */
  canBill(po: PurchaseOrder): boolean {
    return (po.status === 'Confirmed' || po.status === 'Delivered' || po.status === 'Sent')
      && this.state.hasAuthority('INVOICES_CREATE');
  }

  openBill(po: PurchaseOrder): void {
    this.billForm.set({ supplierInvoiceNumber: '', invoiceDate: new Date().toISOString().slice(0, 10), paymentTermsDays: 30 });
    this.billingPO.set(po);
  }

  patchBill(change: Partial<{ supplierInvoiceNumber: string; invoiceDate: string; paymentTermsDays: number }>): void {
    this.billForm.update(f => ({ ...f, ...change }));
  }

  createBill(po: PurchaseOrder): void {
    const f = this.billForm();
    this.billBusy.set(true);
    this.payables.billPurchaseOrder(po.id, {
      supplierInvoiceNumber: f.supplierInvoiceNumber.trim() || null,
      invoiceDate: f.invoiceDate || null,
      paymentTermsDays: f.paymentTermsDays,
    }).subscribe({
      next: bill => {
        this.billBusy.set(false);
        this.billingPO.set(null);
        this.purchaseOrdersService.purchaseOrders.update(list => list.map(p => p.id === po.id ? { ...p, status: 'Invoiced' } : p));
        this.invoicesService.load(undefined, true);
        this.notify.show(this.translation.t('bills.created', { number: bill.invoiceNumber ?? '' }), { type: 'success' });
      },
      error: e => {
        this.billBusy.set(false);
        const err = e as { error?: { detail?: string }; detail?: string };
        this.notify.show(err?.error?.detail || err?.detail || this.translation.t('bills.error'), { type: 'error' });
      },
    });
  }
  canCreateTask(): boolean { return this.state.hasAuthority('TASKS_CREATE'); }
  canWriteDealActivity(): boolean { return this.state.hasAuthority('DEAL_ACTIVITIES_WRITE'); }
  canCreateDealActivity(): boolean { return this.state.hasAuthority('DEAL_ACTIVITIES_CREATE'); }

  // UI-only state signals
  breadcrumbLabel = signal('Deals');
  navigateTab = signal<string | null>(null);
  activeTab = signal<SalesTab>('deals');
  dealsView = signal<'table' | 'board'>('table');

  // ── Deal summary (the stat cards describe exactly what the table lists) ──
  private isClosedStage = (stage: string) => stage === 'Closed Won' || stage === 'Closed Lost';
  private openDealsList = computed(() => this.dealsService.allDeals().filter(d => !this.isClosedStage(d.stage)));
  private wonDeals = computed(() => this.dealsService.allDeals().filter(d => d.stage === 'Closed Won'));
  private lostDeals = computed(() => this.dealsService.allDeals().filter(d => d.stage === 'Closed Lost'));
  private sumAmount = (list: { amount: number }[]) => list.reduce((total, d) => total + (d.amount || 0), 0);
  openDealCount = computed(() => this.openDealsList().length);
  openDealValue = computed(() => this.sumAmount(this.openDealsList()));
  wonCount = computed(() => this.wonDeals().length);
  wonValue = computed(() => this.sumAmount(this.wonDeals()));
  lostCount = computed(() => this.lostDeals().length);
  lostValue = computed(() => this.sumAmount(this.lostDeals()));
  averageDeal = computed(() => {
    const all = this.dealsService.allDeals();
    return all.length ? this.sumAmount(all) / all.length : 0;
  });

  // Expose state properties for template and non-domain operations
  users = computed(() => this.state.users());
  currentUserPermissions = computed(() => this.state.currentUserPermissions());
  currentUserId = computed(() => this.state.currentUserId());
  proposalTemplates = computed(() => this.state.proposalTemplates());
  customers = computed(() => this.state.customers());
  vendors = computed(() => this.partnersService.vendors());

  dealsPage = signal(1);
  dealsPageSize = signal(20);
  dealsTotalPages = computed(() => Math.max(1, Math.ceil(this.dealsService.allDeals().length / this.dealsPageSize())));
  paginatedDeals = computed(() => {
    const start = (this.dealsPage() - 1) * this.dealsPageSize();
    return this.dealsService.allDeals().slice(start, start + this.dealsPageSize());
  });

  // Bulk actions state
  selectedDealIds = signal<Set<string>>(new Set());
  dealStageOptions = ['New', 'Proposal sent', 'Confirmed', 'Awaiting Invoicing', 'Invoiced', 'Closed Won', 'Closed Lost'];

  toggleDealSelect(id: string, event: Event) {
    event.stopPropagation();
    this.selectedDealIds.update(s => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  isDealSelected(id: string) { return this.selectedDealIds().has(id); }
  allDealsSelected = computed(() => {
    const all = this.paginatedDeals();
    return all.length > 0 && all.every(d => this.selectedDealIds().has(d.id));
  });
  toggleSelectAllDeals(event: Event) {
    event.stopPropagation();
    const all = this.paginatedDeals();
    const allSelected = all.every(d => this.selectedDealIds().has(d.id));
    this.selectedDealIds.set(allSelected ? new Set() : new Set(all.map(d => d.id)));
  }
  clearDealSelection() { this.selectedDealIds.set(new Set()); }
  bulkAssignDealOwner(event: Event) {
    const owner = (event.target as HTMLSelectElement).value;
    if (!owner) return;
    this.selectedDealIds().forEach(id => this.dealsService.patchDeal(id, { salesPersonUserId: owner }));
    (event.target as HTMLSelectElement).value = '';
  }
  bulkChangeDealStage(event: Event) {
    const stage = (event.target as HTMLSelectElement).value as Deal['stage'];
    if (!stage) return;
    this.selectedDealIds().forEach(id => this.dealsService.patchDeal(id, { stage }));
    (event.target as HTMLSelectElement).value = '';
  }
  bulkExportDeals() {
    const ids = this.selectedDealIds();
    const rows = this.dealsService.allDeals().filter(d => ids.has(d.id));
    const header = ['Deal', 'Client', 'Amount', 'Stage', 'Created By'];
    const csvRows = rows.map(d => [d.title, d.partnerId, d.amount, d.stage, d.createdBy || ''].map(csvCell).join(','));
    const csv = [header.join(','), ...csvRows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deals-export-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  proposalsPage = signal(1);
  proposalsPageSize = signal(10);
  proposalsTotalPages = computed(() => Math.max(1, Math.ceil(this.proposalsService.allProposals().length / this.proposalsPageSize())));
  paginatedProposals = computed(() => {
    const start = (this.proposalsPage() - 1) * this.proposalsPageSize();
    return this.proposalsService.allProposals().slice(start, start + this.proposalsPageSize());
  });

  posPage = signal(1);
  posPageSize = signal(20);
  posTotalPages = computed(() => Math.max(1, Math.ceil(this.purchaseOrdersService.allPurchaseOrders().length / this.posPageSize())));
  paginatedPOs = computed(() => {
    const start = (this.posPage() - 1) * this.posPageSize();
    return this.purchaseOrdersService.allPurchaseOrders().slice(start, start + this.posPageSize());
  });

  activeTabLoading = computed(() => {
    const tab = this.activeTab();
    return tab === 'deals' ? this.dealsService.isLoading$() : tab === 'proposals' ? this.proposalsService.isLoading$() : this.purchaseOrdersService.isLoading$();
  });
  activeTabError = computed(() => {
    const tab = this.activeTab();
    return tab === 'deals' ? this.dealsService.error$() : tab === 'proposals' ? this.proposalsService.error$() : this.purchaseOrdersService.error$();
  });

  constructor() {
    const tab = this.navigateTab();
    if (tab) {
      this.activeTab.set(tab as SalesTab);
      this.navigateTab.set(null);
    }
    this.breadcrumbLabel.set(this.translation.t(TAB_LABEL[this.activeTab()]));

    // New front end: the internal tab follows ?tab=deals|proposals|pos (what the pills, the search and the voice navigation open) and writes it back.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const wanted = params.get('tab');
      const next: SalesTab = wanted === 'proposals' || wanted === 'pos' ? wanted : 'deals';
      if (next !== this.activeTab()) this.setActiveTab(next, TAB_LABEL[next]);
    });
    effect(() => {
      const current = this.activeTab();
      if ((this.route.snapshot.queryParamMap.get('tab') ?? 'deals') === current) return;
      void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: current === 'deals' ? null : current }, queryParamsHandling: 'merge', replaceUrl: true });
    });

    this.dealsService.load();
    this.proposalsService.load();
    this.purchaseOrdersService.load();
    this.partnersService.load();
    this.state.loadProposalTemplates();

    effect(() => {
      const action = this.state.pendingQuickAction();
      if (!action) return;
      if (action.id === 'new-deal') {
        this.openCreateDealModal();
        this.state.pendingQuickAction.set(null);
      } else if (action.id === 'log-call') {
        const mostRecent = [...this.dealsService.allDeals()].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
        if (mostRecent) this.openAddActivityModal(mostRecent.id, 'calls');
        this.state.pendingQuickAction.set(null);
      }
    });
  }

  // Convert Proposal to Deal & Customer Modal State
  showConvertProposalModal = signal(false);
  proposalToConvert = signal<Proposal | null>(null);
  newPartner = {
    id: '' as string | undefined,
    name: '',
    type: 'Customer' as const,
    email: '',
    phone: '',
    city: 'Casablanca',
    comments: '',
    ICE: '',
    IF: '',
    RC: '',
    score: undefined as number | undefined,
    source: 'Website form' as const,
    assignedTo: ''
  };

  salesEligiblePartners = computed(() =>
    this.partnersService.allPartners().filter(p => p.type === 'Prospect' || p.type === 'Customer')
  );

  // Modals state
  sendingProposalId = signal<string | null>(null);
  selectedChannels = signal<Set<'email' | 'whatsapp'>>(new Set());
  recipients = signal<{ name: string; email?: string; phone?: string }[]>([]);

  // Confirm Proposal Modal State
  showConfirmProposalModal = signal(false);
  proposalToConfirm = signal<Proposal | null>(null);
  confirmMethod = signal<'Email' | 'WhatsApp' | 'Call'>('Email');
  confirmAttachmentName = signal<string>('');
  confirmAttachment = signal<File | null>(null);
  confirmNote = signal<string>('');

  currentProposalPartner = computed(() => {
    const prop = this.proposalsService.allProposals().find(p => p.id === this.sendingProposalId());
    return this.partnersService.allPartners().find(p => p.id === prop?.partnerId) ?? null;
  });

  currentProposalPartnerName = computed(() => {
    return this.currentProposalPartner()?.name ?? this.translation.t('nx.tsl.unknownProspect');
  });

  /** Contacts from the same organization as the proposal's partner (via CustomerCard.personnel) */
  proposalOrgContacts = computed(() => {
    const partner = this.currentProposalPartner();
    if (!partner) return [];
    const card = this.partnersService.customerCards().find(c => c.partnerId === partner.id);
    return card ? card.personnel : [];
  });

  /** All other partners of the same type (Prospect) for cross-org additions */
  availableProspects = computed(() => this.partnersService.allPartners().filter(p => p.type === 'Prospect'));
  editingProposalId = signal<string | null>(null);
  proposalModalOpen = signal(false);
  dealModalOpen = signal(false);
  poModalOpen = signal(false);
  setDeliveryDateModalOpen = signal(false);
  leadModalOpen = signal(false);

  // Activity Hub Signals
  activeDealTabs = signal<Record<string, string>>({});
  addActivityModalOpen = signal<{ dealId: string; type: DealActivityType } | null>(null);
  selectedCalendarDay = signal<Record<string, number>>({});

  calendarDays = Array.from({ length: 30 }, (_, i) => i + 1);
  calendarHeaders = ['nx.tsl.cal.mon', 'nx.tsl.cal.tue', 'nx.tsl.cal.wed', 'nx.tsl.cal.thu', 'nx.tsl.cal.fri', 'nx.tsl.cal.sat', 'nx.tsl.cal.sun'];

  newActivityInput = {
    calls: { date: '2026-06-27', duration: 15, callerName: 'Youssef El Alami', summary: '', outcome: 'Interested' },
    emails: { date: '2026-06-27', from: 'youssef@acme.ma', to: 'contact@atlasdigital.ma', subject: '', body: '', direction: 'sent' as const },
    meetings: { date: '2026-06-27', time: '10:00', title: '', type: 'teams' as const, attendees: '', location: 'Teams Meeting', summary: '' },
    recordings: { date: '2026-06-27', title: '', meetingLink: 'https://teams.microsoft.com/l/meetup-join/123456', recordingLink: 'https://share.acme.ma/rec/recording-06-27', duration: '30 mins' },
    notes: { date: '2026-06-27', author: 'Youssef El Alami', content: '' },
    followups: { dueDate: '2026-06-27', title: '', assignedTo: 'Omar (Finance)' }
  };

  // Assign Task Modal
  assignTaskModalOpen = signal<{
    entityType: 'deal' | 'proposal' | 'po';
    entityId: string;
    entityTitle: string;
  } | null>(null);
  assignTaskData = {
    title: '',
    description: '',
    assignedTeamId: '',
    assignedToUserId: ''
  };

  // Modal data properties
  newLeadData = {
    name: '',
    email: '',
    phone: '',
    city: 'Casablanca',
    score: 50,
    source: 'Website form',
    assignedTo: ''
  };

  selectedDealForPO = signal<Deal | null>(null);
  showNewVendorForm = signal(false);
  selectedVendorId = signal<string>('');
  newVendorData = { name: '', email: '', phone: '', city: 'Casablanca' };
  poLines = signal<{ item: string; description?: string; qty: number; unitPrice: number; type: 'software' | 'hardware' | 'service' }[]>([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
  newPoDeliveryDate = '';

  selectedPOForDelivery = signal<PurchaseOrder | null>(null);
  loggedDeliveryDate = '';

  newProposal = {
    title: '',
    introduction: '',
    partnerId: '',
    lines: [] as { product: string; description: string; qty: number; unitPrice: number; total: number; vendor: string }[],
    opportunityValue: 0,
    closingProbability: 50,
    expectedClosingDate: '',
    competitors: '',
    stage: 'New Lead' as SalesStage,
    withVat: true
  };
  selectedTemplateId = '';

  newDeal = {
    title: '',
    partnerId: '',
    amount: 0,
    discount: 0,
    proposalId: '',
    emailExchange: '',
    comments: '',
    lines: [] as { product: string; description: string; qty: number; unitPrice: number; total: number; vendor: string }[],

    // Identification & Dates
    orderNumber: '',
    dealNumber: '',
    orderDate: '',
    requestedDeliveryDate: '',
    orderStatus: 'Draft',

    // Customer & Delivery
    customerAccount: '',
    billingAddress: '',
    deliveryAddress: '',
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',

    // Sales & Ownership
    salesPersonUserId: '',
    salesRegion: '',

    // Commercial Basics
    currency: 'MAD',
    paymentTerms: '',
    orderTotalAmount: 0,

    // Vendor / Partner
    vendorAccount: '',
    purchaseOrderRef: '',
    warehouseAddress: '',
    transportationService: '',
    expectedDeliveryDateVendor: '',
    deliveryDate: ''
  };

  selectedDealForDrawer = signal<Deal | null>(null);
  selectedDeal = computed(() => {
    const id = this.selectedDealForDrawer()?.id;
    if (!id) return null;
    return this.dealsService.allDeals().find(d => d.id === id) || null;
  });

  openDealDrawer(deal: Deal) {
    this.selectedDealForDrawer.set(deal);
  }

  closeDealDrawer() {
    this.selectedDealForDrawer.set(null);
  }

  selectedProposalForDrawer = signal<Proposal | null>(null);
  selectedProposal = computed(() => {
    const id = this.selectedProposalForDrawer()?.id;
    if (!id) return null;
    return this.proposalsService.allProposals().find(p => p.id === id) || null;
  });

  openProposalDrawer(prop: Proposal) {
    this.selectedProposalForDrawer.set(prop);
  }

  closeProposalDrawer() {
    this.selectedProposalForDrawer.set(null);
  }

  selectedPOForDrawer = signal<PurchaseOrder | null>(null);
  selectedPO = computed(() => {
    const id = this.selectedPOForDrawer()?.id;
    if (!id) return null;
    return this.purchaseOrdersService.allPurchaseOrders().find(p => p.id === id) || null;
  });

  openPODrawer(po: PurchaseOrder) {
    this.selectedPOForDrawer.set(po);
  }

  closePODrawer() {
    this.selectedPOForDrawer.set(null);
  }

  async deletePurchaseOrder(po: PurchaseOrder) {
    if (await this.confirmDialog.ask({ title: this.translation.t('nx.tsl.po.del.title'), message: this.translation.t('nx.tsl.po.del.message', { ref: this.poRef(po) }), confirmLabel: this.translation.t('nx.tsl.po.del.confirm'), danger: true })) {
      this.purchaseOrdersService.deletePurchaseOrder(po.id);
      this.closePODrawer();
    }
  }

  expandedDeals = signal<Record<string, boolean>>({});

  toggleDealDetails(dealId: string) {
    this.expandedDeals.update(val => ({ ...val, [dealId]: !val[dealId] }));
  }

  onPartnerChange() {
    const partner = this.partnersService.allPartners().find(p => p.id === this.newDeal.partnerId);
    if (partner) {
      this.newDeal.customerAccount = 'ACC-' + partner.name.substring(0, 5).toUpperCase().replace(/[^A-Z]/g, '') + '-' + partner.id.toUpperCase();

      const baseCity = partner.city || 'Casablanca';
      this.newDeal.billingAddress = `N° 45 Boulevard de la Résistance, ${baseCity}, Morocco`;
      this.newDeal.deliveryAddress = `Zone Industrielle, ${baseCity}, Morocco`;
      this.newDeal.contactPerson = partner.name.includes(' ') ? partner.name.split(' ')[0] + ' Sefrioui' : 'Karim ' + partner.name;
      this.newDeal.contactEmail = partner.email || 'contact@company.ma';
      this.newDeal.contactPhone = partner.phone || '+212-661-000000';
    }
  }

  onProposalChange() {
    const prop = this.proposalsService.allProposals().find(p => p.id === this.newDeal.proposalId);
    if (prop) {
      this.newDeal.amount = prop.amount;
      this.newDeal.orderTotalAmount = prop.amount;
      this.newDeal.lines = prop.lines.map(l => ({ ...l, vendor: l.vendor || '' }));
      if (prop.partnerId) {
        this.newDeal.partnerId = prop.partnerId;
        this.onPartnerChange();
      }
    } else {
      this.newDeal.lines = [];
    }
  }

  getPartnerName(id: string) {
    return this.partnersService.allPartners().find(p => p.id === id)?.name || this.translation.t('nx.tsl.unknown');
  }

  getProposalTitle(id?: string) {
    return this.proposalsService.allProposals().find(p => p.id === id)?.title || this.translation.t('nx.p.na');
  }

  getDealTitle(id?: string) {
    return this.dealsService.allDeals().find(d => d.id === id)?.title || this.translation.t('nx.p.na');
  }

  /** Whole-number money for KPI cards, where decimals are noise. */
  money0(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(value);
  }

  /** Human reference for a purchase order: its order number (e.g. BC-4027), else a short id. */
  poRef(po: { id: string; orderNumber?: string }): string {
    return po.orderNumber || '#' + po.id.slice(0, 8);
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  hasPOForDeal(dealId: string) {
    return this.purchaseOrdersService.allPurchaseOrders().some(po => po.dealId === dealId);
  }

  // Proposal Creation
  openSendProposalModal(prop: Proposal) {
    if (!this.canWriteProposal()) return;
    this.sendingProposalId.set(prop.id);
    this.selectedChannels.set(new Set());
    // Pre-populate primary recipient from the proposal's partner
    const partner = this.partnersService.allPartners().find(p => p.id === prop.partnerId);
    if (partner) {
      this.recipients.set([{ name: partner.name, email: partner.email, phone: partner.phone }]);
    } else {
      this.recipients.set([]);
    }
  }

  toggleChannel(channel: 'email' | 'whatsapp') {
    this.selectedChannels.update(set => {
      const next = new Set(set);
      if (next.has(channel)) {
        next.delete(channel);
      } else {
        next.add(channel);
      }
      return next;
    });
  }

  isChannelSelected(channel: 'email' | 'whatsapp'): boolean {
    return this.selectedChannels().has(channel);
  }

  addContactToRecipients(event: Event) {
    const target = event.target as HTMLSelectElement;
    const personnelId = target.value;
    if (!personnelId) return;

    // First check org contacts (CustomerCard.personnel)
    const orgContacts = this.proposalOrgContacts();
    const personnel = orgContacts.find(p => p.id === personnelId);
    if (personnel) {
      // Avoid duplicates
      const alreadyAdded = this.recipients().some(r => r.name === personnel.fullName);
      if (!alreadyAdded) {
        this.recipients.update(arr => [...arr, {
          name: personnel.fullName,
          email: personnel.directEmail,
          phone: personnel.directMobile
        }]);
      }
    }
    target.value = '';
  }

  updateRecipientEmail(index: number, event: Event) {
    const input = event.target as HTMLInputElement;
    this.recipients.update(arr => {
      const copy = [...arr];
      copy[index] = { ...copy[index], email: input.value };
      return copy;
    });
  }

  updateRecipientPhone(index: number, event: Event) {
    const input = event.target as HTMLInputElement;
    this.recipients.update(arr => {
      const copy = [...arr];
      copy[index] = { ...copy[index], phone: input.value };
      return copy;
    });
  }

  removeRecipient(index: number) {
    this.recipients.update(arr => arr.filter((_, i) => i !== index));
  }

  addManualRecipient() {
    this.recipients.update(arr => [...arr, { name: '', email: '', phone: '' }]);
  }

  submitSendProposal() {
    const propId = this.sendingProposalId();
    if (propId) {
      this.proposalsService.updateStatus(propId, 'Sent');
    }
    this.sendingProposalId.set(null);
  }

  openConfirmProposalModal(prop: Proposal) {
    if (!this.canWriteProposal()) return;
    this.proposalToConfirm.set(prop);
    this.confirmMethod.set('Email');
    this.confirmAttachmentName.set('');
    this.confirmAttachment.set(null);
    this.confirmNote.set('');
    this.showConfirmProposalModal.set(true);
  }

  onConfirmFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      this.confirmAttachmentName.set(file.name);
      this.confirmAttachment.set(file);
    }
  }

  submitConfirmProposal() {
    const prop = this.proposalToConfirm();
    if (prop) {
      // The server replaces the whole devis, so everything it already holds goes back with the confirmation.
      const confirmed: Partial<Proposal> = {
        ...prop,
        status: 'Confirmed',
        confirmationMethod: this.confirmMethod(),
        confirmationNote: this.confirmNote(),
        confirmedAt: new Date().toISOString()
      };
      const proof = this.confirmAttachment();
      if (proof) {
        // The proof is kept with the devis's files; without it the devis is not marked as confirmed.
        this.api.uploadFile(proof, 'PROPOSAL', prop.id).subscribe({
          next: file => this.proposalsService.updateProposal(prop.id, { ...confirmed, confirmationAttachmentFileId: file.id }),
          error: () => this.notify.show(this.translation.t('nx.tsl.pc.uploadFailed'), { type: 'error' })
        });
      } else {
        this.proposalsService.updateProposal(prop.id, confirmed);
      }

      const deal = this.dealsService.allDeals().find(d => d.proposalId === prop.id);
      if (deal) {
        const today = new Date().toISOString().split('T')[0];
        const me = this.users().find(u => u.id === this.state.currentUserId());
        const authorName = me?.displayName || 'System';
        const partner = this.partnersService.allPartners().find(p => p.id === prop.partnerId);
        const method = this.confirmMethod();

        if (method === 'Email') {
          this.dealsService.addEmailLog(deal.id, {
            date: today,
            from: me?.email || 'system@crm.ma',
            to: partner?.email || '',
            subject: `Proposal #${prop.id} Confirmed`,
            body: this.confirmNote() || `Proposal confirmed via Email. Attachment: ${this.confirmAttachmentName()}`,
            direction: 'sent'
          });
        } else if (method === 'WhatsApp') {
          this.dealsService.addNote(deal.id, {
            date: today,
            author: authorName,
            content: this.confirmNote() || `Proposal #${prop.id} confirmed via WhatsApp. Attachment: ${this.confirmAttachmentName()}`
          });
        } else if (method === 'Call') {
          this.dealsService.addCallLog(deal.id, {
            date: today,
            duration: 0,
            callerName: authorName,
            summary: this.confirmNote() || 'Proposal confirmed via call.',
            outcome: 'Confirmed'
          });
        }
      }
    }
    this.showConfirmProposalModal.set(false);
    this.proposalToConfirm.set(null);
  }

  openCreateProposalModal() {
    if (!this.canCreateProposal()) return;
    this.editingProposalId.set(null);
    this.newProposal = {
      title: '',
      introduction: '',
      partnerId: this.salesEligiblePartners()[0]?.id || '',
      lines: [
        { product: '', description: '', qty: 1, unitPrice: 0, total: 0, vendor: '' }
      ],
      opportunityValue: 0,
      closingProbability: 50,
      expectedClosingDate: new Date().toISOString().split('T')[0],
      competitors: '',
      stage: 'New Lead' as SalesStage,
      withVat: true
    };
    this.selectedTemplateId = '';
    this.proposalModalOpen.set(true);
  }

  openEditProposalModal(prop: Proposal) {
    if (!this.canWriteProposal()) return;
    this.editingProposalId.set(prop.id);
    this.newProposal = {
      title: prop.title,
      introduction: prop.introduction || '',
      partnerId: prop.partnerId,
      lines: prop.lines.map(l => ({ ...l, vendor: l.vendor || '' })),
      opportunityValue: prop.opportunityValue || 0,
      closingProbability: prop.closingProbability ?? 50,
      expectedClosingDate: prop.expectedClosingDate || '',
      competitors: prop.competitors ? prop.competitors.join(', ') : '',
      stage: prop.stage || 'New Lead',
      withVat: prop.withVat !== false
    };
    this.selectedTemplateId = prop.templateId || '';
    this.proposalModalOpen.set(true);
  }

  applyTemplate() {
    if (this.selectedTemplateId) {
      const template = this.state.proposalTemplates().find(t => t.id === this.selectedTemplateId);
      if (template) {
        this.newProposal.title = template.name;
        this.newProposal.lines = template.lines.map(l => ({ ...l, vendor: l.vendor || '' }));
      }
    }
  }

  addLineItem() {
    this.newProposal.lines.push({ product: '', description: '', qty: 1, unitPrice: 0, total: 0, vendor: '' });
  }

  removeLine(index: number) {
    this.newProposal.lines.splice(index, 1);
  }

  recalcLine(line: { qty: number; unitPrice: number; total?: number }) {
    line.total = line.qty * line.unitPrice;
  }

  getNewProposalTotal() {
    return this.newProposal.lines.reduce((acc, line) => acc + (line.qty * line.unitPrice), 0);
  }

  /** What the devis PDF and the proposal card call the total: the lines plus their VAT, or the lines alone without VAT. */
  getNewProposalTotalTtc() {
    return devisTotals(this.newProposal.lines, Number(this.newProposal.opportunityValue) || 0, this.newProposal.withVat).ttc;
  }

  saveProposal(andAssignTask = false) {
    const propId = this.editingProposalId();
    if (propId ? !this.canWriteProposal() : !this.canCreateProposal()) return;
    const total = this.getNewProposalTotal();
    const competitorsArray = this.newProposal.competitors
      ? this.newProposal.competitors.split(',').map(c => c.trim()).filter(Boolean)
      : [];

    const payload = {
      title: this.newProposal.title || 'Draft Proposal',
      introduction: this.newProposal.introduction || undefined,
      partnerId: this.newProposal.partnerId,
      amount: total,
      templateId: this.selectedTemplateId || undefined,
      lines: this.newProposal.lines,
      opportunityValue: this.newProposal.opportunityValue,
      closingProbability: this.newProposal.closingProbability,
      expectedClosingDate: this.newProposal.expectedClosingDate,
      competitors: competitorsArray,
      stage: this.newProposal.stage,
      withVat: this.newProposal.withVat
    };

    if (propId) {
      // The server replaces the whole devis and requires its status: what the form does not edit goes back as it was.
      this.proposalsService.updateProposal(propId, { ...this.proposalsService.getProposalById(propId), ...payload });
      this.proposalModalOpen.set(false);
      this.editingProposalId.set(null);
      if (andAssignTask) {
        this.openAssignTaskModal('proposal', propId, payload.title);
      }
    } else {
      const newProp = this.proposalsService.addProposal({
        ...payload,
        status: 'Draft'
      });
      this.proposalModalOpen.set(false);
      this.editingProposalId.set(null);
      if (andAssignTask && newProp) {
        this.openAssignTaskModal('proposal', newProp.id, newProp.title);
      }
    }
  }

  // Deal Creation
  openCreateDealModal() {
    if (!this.canCreateDeal()) return;
    // Same source as the modal's <select>: the two partner stores are not guaranteed to be
    // loaded together, and a default the dropdown cannot show leaves partnerId empty.
    const defaultCust = this.customers()[0]?.id || '';
    const today = new Date().toISOString().split('T')[0];
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + 30);
    const formattedDeliveryDate = deliveryDate.toISOString().split('T')[0];
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);

    this.newDeal = {
      title: '',
      partnerId: defaultCust,
      amount: 0,
      discount: 0,
      proposalId: '',
      emailExchange: '',
      comments: '',
      lines: [] as { product: string; description: string; qty: number; unitPrice: number; total: number; vendor: string }[],

      orderNumber: 'ORD-2026-' + randomSuffix,
      dealNumber: 'DL-2026-' + randomSuffix,
      orderDate: today,
      requestedDeliveryDate: formattedDeliveryDate,
      orderStatus: 'Draft',

      customerAccount: '',
      billingAddress: '',
      deliveryAddress: '',
      contactPerson: '',
      contactEmail: '',
      contactPhone: '',

      salesPersonUserId: this.state.currentUserId(),
      salesRegion: 'Casablanca-Settat / Maroc',

      currency: 'MAD',
      paymentTerms: '30 Days Net',
      orderTotalAmount: 0,

      vendorAccount: 'VND-CASA-04',
      purchaseOrderRef: 'PO-2026-' + randomSuffix,
      warehouseAddress: 'Zone Industrielle Sapino, Nouaceur, Maroc',
      transportationService: 'Maroc Express Logistics',
      expectedDeliveryDateVendor: formattedDeliveryDate,
      deliveryDate: formattedDeliveryDate
    };

    if (defaultCust) {
      this.onPartnerChange();
    }
    this.dealModalOpen.set(true);
  }

  addDealLineItem() {
    this.newDeal.lines.push({ product: '', description: '', qty: 1, unitPrice: 0, total: 0, vendor: '' });
    this.recalcDealTotal();
  }

  removeDealLine(index: number) {
    this.newDeal.lines.splice(index, 1);
    this.recalcDealTotal();
  }

  recalcDealLine(line: { qty: number; unitPrice: number; total?: number }) {
    line.total = line.qty * line.unitPrice;
    this.recalcDealTotal();
  }

  recalcDealTotal() {
    const total = this.newDeal.lines.reduce((acc, line) => acc + (line.qty * line.unitPrice), 0);
    this.newDeal.amount = total;
    this.newDeal.orderTotalAmount = total;
  }

  // Assign Task Methods
  openAssignTaskModal(entityType: 'deal' | 'proposal' | 'po', entityId: string, entityTitle: string) {
    if (!this.canCreateTask()) return;
    this.assignTaskData = {
      title: '',
      description: '',
      assignedTeamId: '',
      assignedToUserId: ''
    };
    this.assignTaskModalOpen.set({ entityType, entityId, entityTitle });
  }

  saveAssignTask() {
    if (!this.canCreateTask()) return;
    const ctx = this.assignTaskModalOpen();
    if (!ctx || !this.assignTaskData.title.trim() || !this.assignTaskData.assignedToUserId) return;

    const relatedEntityTypeMap: Record<string, Task['relatedEntityType']> = {
      deal: 'DEAL', proposal: 'PROPOSAL', po: 'PURCHASE_ORDER'
    };
    this.tasksService.addTask({
      title: this.assignTaskData.title.trim(),
      description: this.assignTaskData.description.trim() || undefined,
      assignedTeamId: this.assignTaskData.assignedTeamId || undefined,
      assignedToUserId: this.assignTaskData.assignedToUserId,
      assignedByUserId: this.state.currentUserId(),
      status: 'Pending',
      relatedEntityType: relatedEntityTypeMap[ctx.entityType],
      relatedEntityId: ctx.entityId
    });

    this.assignTaskModalOpen.set(null);
  }

  saveDeal(andAssignTask = false) {
    if (!this.canCreateDeal()) return;
    const finalAmount = this.newDeal.amount - (this.newDeal.amount * (this.newDeal.discount / 100));
    const newDeal = this.dealsService.addDeal({
      title: this.newDeal.title || 'New Deal',
      partnerId: this.newDeal.partnerId,
      amount: finalAmount,
      stage: 'New',
      comments: this.newDeal.comments,
      proposalId: this.newDeal.proposalId || undefined,
      discount: this.newDeal.discount || undefined,
      emailExchange: this.newDeal.emailExchange || undefined,
      orderLines: this.newDeal.lines,

      // Identification & Dates
      orderNumber: this.newDeal.orderNumber,
      dealNumber: this.newDeal.dealNumber,
      orderDate: this.newDeal.orderDate,
      requestedDeliveryDate: this.newDeal.requestedDeliveryDate,
      orderStatus: this.newDeal.orderStatus,

      // Customer & Delivery
      customerAccount: this.newDeal.customerAccount,
      billingAddress: this.newDeal.billingAddress,
      deliveryAddress: this.newDeal.deliveryAddress,
      contactPerson: this.newDeal.contactPerson,
      contactEmail: this.newDeal.contactEmail,
      contactPhone: this.newDeal.contactPhone,

      // Sales & Ownership
      salesPersonUserId: this.newDeal.salesPersonUserId || undefined,
      salesRegion: this.newDeal.salesRegion,

      // Commercial Basics
      currency: this.newDeal.currency,
      paymentTerms: this.newDeal.paymentTerms,
      orderTotalAmount: finalAmount,

      // Vendor / Partner
      vendorAccount: this.newDeal.vendorAccount,
      purchaseOrderRef: this.newDeal.purchaseOrderRef,
      warehouseAddress: this.newDeal.warehouseAddress,
      transportationService: this.newDeal.transportationService,
      expectedDeliveryDateVendor: this.newDeal.expectedDeliveryDateVendor,
      deliveryDate: this.newDeal.deliveryDate
    });
    this.dealModalOpen.set(false);
    if (andAssignTask && newDeal) {
      this.openAssignTaskModal('deal', newDeal.id, newDeal.title);
    }
  }

  // Purchase Order Helpers & Mutators
  addPoLineItem() {
    this.poLines.update(lines => [...lines, { item: '', qty: 1, unitPrice: 0, type: 'software' }]);
  }

  removePoLine(index: number) {
    this.poLines.update(lines => lines.filter((_, i) => i !== index));
  }

  getPoTotal(): number {
    return this.poLines().reduce((acc, line) => acc + (line.qty * line.unitPrice), 0);
  }

  // Resolves the vendor id to use for the PO being created, invoking onResolved once known.
  // If a new vendor is being created inline, waits for the server-assigned id (rather than
  // handing back a client-side temp id that the PO's vendorId foreign key can't reference).
  resolvePOVendorId(onResolved: (vendorId: string | null) => void): void {
    const vendorId = this.selectedVendorId();
    if (this.showNewVendorForm()) {
      if (this.newVendorData.name.trim()) {
        this.partnersService.createPartnerAwaitingId({
          name: this.newVendorData.name,
          type: 'Vendor',
          email: this.newVendorData.email,
          phone: this.newVendorData.phone,
          city: this.newVendorData.city,
          comments: 'Created inline from PO generation.'
        }, (id) => {
          this.selectedVendorId.set(id);
          this.showNewVendorForm.set(false);
          onResolved(id);
        });
      } else {
        this.notify.show(this.translation.t('nx.tsl.po.vendorRequired'), { type: 'warning' });
        onResolved(null);
      }
      return;
    }
    onResolved(vendorId || null);
  }

  clearPoLocalState() {
    this.poLines.set([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
    this.selectedVendorId.set('');
    this.showNewVendorForm.set(false);
    this.newVendorData = { name: '', email: '', phone: '', city: 'Casablanca' };
    this.newPoDeliveryDate = '';
    this.selectedDealForPO.set(null);
  }

  openCreatePOModal(deal: Deal) {
    if (!this.canCreatePO()) return;
    this.selectedDealForPO.set(deal);
    this.selectedVendorId.set(this.partnersService.vendors()[0]?.id || '');
    this.showNewVendorForm.set(false);

    // Auto-populate poLines with deal lines if available, estimating 70% cost of goods
    if (deal.orderLines && deal.orderLines.length > 0) {
      this.poLines.set(deal.orderLines.map(l => ({
        item: l.product,
        description: l.description || '',
        qty: l.qty,
        unitPrice: Math.round(l.unitPrice * 0.7),
        type: 'software' as const
      })));
    } else {
      this.poLines.set([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
    }

    this.newPoDeliveryDate = '';
    this.poModalOpen.set(true);
  }

  savePurchaseOrder() {
    if (!this.canCreatePO()) return;
    const deal = this.selectedDealForPO();
    if (!deal) return;

    this.resolvePOVendorId((vendorId) => {
      if (!vendorId) return;

      const totalAmount = this.getPoTotal();

      // Add PO
      this.purchaseOrdersService.addPurchaseOrder({
        dealId: deal.id,
        vendorId: vendorId,
        amount: totalAmount,
        status: 'Sent',
        deliveryDate: this.newPoDeliveryDate || undefined,
        sentVia: 'Email via CRM',
        lines: this.poLines().map(line => ({
          product: line.item,
          description: line.description,
          qty: line.qty,
          cost: line.unitPrice,
          type: line.type
        }))
      });

      // Automatically update deal stage to PO Sent
      this.dealsService.updateDealStage(deal.id, 'Confirmed');

      this.clearPoLocalState();
      this.poModalOpen.set(false);
      this.activeTab.set('pos');
    });
  }

  saveDraftPO() {
    if (!this.canCreatePO()) return;
    const deal = this.selectedDealForPO();
    if (!deal) return;

    this.resolvePOVendorId((vendorId) => {
      if (!vendorId) return;

      const totalAmount = this.getPoTotal();

      // Add PO with status Draft
      this.purchaseOrdersService.addPurchaseOrder({
        dealId: deal.id,
        vendorId: vendorId,
        amount: totalAmount,
        status: 'Draft',
        deliveryDate: this.newPoDeliveryDate || undefined,
        lines: this.poLines().map(line => ({
          product: line.item,
          description: line.description,
          qty: line.qty,
          cost: line.unitPrice,
          type: line.type
        }))
      });

      this.clearPoLocalState();
      this.poModalOpen.set(false);
    });
  }

  // PO Delivery Dates
  openSetDeliveryDatePOModal(po: PurchaseOrder) {
    if (!this.canWritePO()) return;
    this.selectedPOForDelivery.set(po);
    this.loggedDeliveryDate = po.deliveryDate || '';
    this.setDeliveryDateModalOpen.set(true);
  }

  saveDeliveryDate() {
    if (!this.canWritePO()) return;
    const po = this.selectedPOForDelivery();
    if (po) {
      this.purchaseOrdersService.updateStatus(po.id, po.status, this.loggedDeliveryDate);

      // Update Deal's estimated delivery date
      const deal = this.dealsService.allDeals().find(d => d.id === po.dealId);
      if (deal) {
        // Estimate customer delivery 3 days after vendor delivery
        const parts = this.loggedDeliveryDate.split('-');
        if (parts.length === 3) {
          const date = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
          date.setDate(date.getDate() + 3);
          const customerEst = date.toISOString().substring(0, 10);

          this.state.deals.update(deals =>
            deals.map(d => d.id === deal.id ? { ...d, estimatedDeliveryDate: customerEst } : d)
          );
        }
      }

      this.setDeliveryDateModalOpen.set(false);
    }
  }

  // Activity Hub Helpers
  getDealTab(dealId: string): string {
    return this.activeDealTabs()[dealId] || 'calls';
  }

  setDealTab(dealId: string, tab: string): void {
    this.activeDealTabs.update(tabs => ({ ...tabs, [dealId]: tab }));
  }

  toggleFollowUpStatus(dealId: string, followUpId: string, currentStatus: string): void {
    if (!this.canWriteDealActivity()) return;
    const nextStatus = currentStatus === 'done' ? 'pending' : 'done';
    this.dealsService.updateFollowUpStatus(dealId, followUpId, nextStatus);
  }

  openAddActivityModal(dealId: string, type: DealActivityType) {
    if (!this.canCreateDealActivity()) return;
    this.addActivityModalOpen.set({ dealId, type });
    const me = this.users().find(u => u.team === 'Sales')?.name || 'Youssef El Alami';
    const deal = this.dealsService.allDeals().find(d => d.id === dealId);
    const clientEmail = deal?.contactEmail || 'contact@client.ma';

    this.newActivityInput = {
      calls: { date: '2026-06-27', duration: 15, callerName: me, summary: '', outcome: 'Interested' },
      emails: { date: '2026-06-27', from: 'youssef@acme.ma', to: clientEmail, subject: 'Follow up: ' + (deal?.title || ''), body: '', direction: 'sent' },
      meetings: { date: '2026-06-27', time: '10:00', title: '', type: 'teams', attendees: me, location: 'Teams Meeting', summary: '' },
      recordings: { date: '2026-06-27', title: 'Meeting Recording', meetingLink: 'https://teams.microsoft.com/l/meetup-join/123456', recordingLink: 'https://share.acme.ma/rec/recording-06-27', duration: '30 mins' },
      notes: { date: '2026-06-27', author: me, content: '' },
      followups: { dueDate: '2026-06-27', title: '', assignedTo: me }
    };
  }

  saveActivityEntry() {
    if (!this.canCreateDealActivity()) return;
    const modal = this.addActivityModalOpen();
    if (!modal) return;

    const { dealId, type } = modal;
    if (type === 'calls') {
      this.dealsService.addCallLog(dealId, { ...this.newActivityInput.calls });
    } else if (type === 'emails') {
      this.dealsService.addEmailLog(dealId, { ...this.newActivityInput.emails });
    } else if (type === 'meetings') {
      const atts = this.newActivityInput.meetings.attendees.split(',').map(s => s.trim()).filter(Boolean);
      this.dealsService.addMeeting(dealId, {
        ...this.newActivityInput.meetings,
        attendees: atts
      });
    } else if (type === 'recordings') {
      this.dealsService.addRecording(dealId, { ...this.newActivityInput.recordings });
    } else if (type === 'notes') {
      this.dealsService.addNote(dealId, { ...this.newActivityInput.notes });
    } else if (type === 'followups') {
      this.dealsService.addFollowUp(dealId, {
        ...this.newActivityInput.followups,
        status: 'pending'
      });
    }

    this.addActivityModalOpen.set(null);
  }

  selectCalendarDay(dealId: string, day: number): void {
    this.selectedCalendarDay.update(days => ({ ...days, [dealId]: day }));
  }

  getSelectedCalendarDay(dealId: string): number {
    return this.selectedCalendarDay()[dealId] || 15; // default to 15th
  }

  isSelectedCalendarDay(dealId: string, day: number): boolean {
    return this.getSelectedCalendarDay(dealId) === day;
  }

  hasEventsOnDay(deal: Deal, day: number): boolean {
    if (!deal.activityLog || !deal.activityLog.meetings) return false;
    const dateStr = `2026-06-${String(day).padStart(2, '0')}`;
    return deal.activityLog.meetings.some(m => m.date === dateStr);
  }

  getEventsOnDay(deal: Deal, day: number) {
    if (!deal.activityLog || !deal.activityLog.meetings) return [];
    const dateStr = `2026-06-${String(day).padStart(2, '0')}`;
    return deal.activityLog.meetings.filter(m => m.date === dateStr);
  }

  openConvertProposalModal(prop: Proposal) {
    if (!this.canWriteProposal()) return;
    this.proposalToConvert.set(prop);
    const partner = this.partnersService.allPartners().find(p => p.id === prop.partnerId);
    this.newPartner = {
      id: partner?.id,
      name: partner?.name || '',
      type: 'Customer',
      email: partner?.email || '',
      phone: partner?.phone || '',
      city: partner?.city || 'Casablanca',
      comments: partner?.comments || '',
      ICE: '',
      IF: '',
      RC: '',
      score: undefined,
      source: 'Website form',
      assignedTo: ''
    };
    this.showConvertProposalModal.set(true);
  }

  submitConvertProposal() {
    const prop = this.proposalToConvert();
    if (!prop) return;

    if (this.newPartner.name.trim()) {
      if (!this.newPartner.ICE || this.newPartner.ICE.length !== 15) {
        this.notify.show(this.translation.t('sales.errorICE'), { type: 'warning' });
        return;
      }
      if (!this.newPartner.IF || !this.newPartner.IF.trim()) {
        this.notify.show(this.translation.t('sales.errorIFRequired'), { type: 'warning' });
        return;
      }
      if (!this.newPartner.RC || !this.newPartner.RC.trim()) {
        this.notify.show(this.translation.t('sales.errorRCRequired'), { type: 'warning' });
        return;
      }

      const partnerId = prop.partnerId;

      // 1. Promote the associated Prospect → Customer
      this.partnersService.convertToCustomer(partnerId);

      // 2. Update the partner details in the list
      this.state.partners.update(partners =>
        partners.map(p => p.id === partnerId ? {
          ...p,
          name: this.newPartner.name,
          email: this.newPartner.email,
          phone: this.newPartner.phone,
          city: this.newPartner.city,
          comments: this.newPartner.comments
        } : p)
      );

      // 3. Create the Customer Card
      const accountId = this.partnersService.generateAccountId();
      this.partnersService.saveCustomerCard({
        id: 'cc-' + partnerId,
        partnerId: partnerId,
        accountId,
        recordType: 'Organization',
        name: this.newPartner.name,
        searchName: '',
        erpAccount: '',
        ice: this.newPartner.ICE,
        ifField: this.newPartner.IF,
        rc: this.newPartner.RC,
        rcCity: this.newPartner.city,
        tp: '',
        vatStatus: ['Standard'],
        orgType: 'Headquarter',
        parentAccountId: null,
        addresses: [],
        mainPhone: this.newPartner.phone,
        corporateEmail: this.newPartner.email,
        websiteUrl: '',
        personnel: [],
      });

      // 4. Create the Deal
      const today = new Date().toISOString().split('T')[0];
      const deliveryDate = new Date();
      deliveryDate.setDate(deliveryDate.getDate() + 30);
      const formattedDelivery = deliveryDate.toISOString().split('T')[0];
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);

      this.dealsService.addDeal({
        title: prop.title + ' — Deal',
        partnerId: partnerId,
        amount: prop.amount,
        stage: 'New',
        comments: 'Converted automatically from confirmed proposal #' + prop.id,
        proposalId: prop.id,
        orderLines: prop.lines.map(l => ({ ...l })),
        orderNumber: 'ORD-' + new Date().getFullYear() + '-' + randomSuffix,
        dealNumber: 'DL-' + new Date().getFullYear() + '-' + randomSuffix,
        orderDate: today,
        requestedDeliveryDate: formattedDelivery,
        orderStatus: 'Confirmed',
        currency: 'MAD',
        paymentTerms: '30 Days Net',
        orderTotalAmount: prop.amount,
        salesPersonUserId: this.state.currentUserId(),
        salesRegion: 'Casablanca-Settat / Maroc'
      });

      // Remove the proposal from the list
      this.state.proposals.update(props => props.filter(p => p.id !== prop.id));

      this.showConvertProposalModal.set(false);
      this.proposalToConvert.set(null);

      // Switch to Deals tab so the user sees the result immediately
      this.activeTab.set('deals');
    }
  }

  openCreateLeadModal() {
    this.newLeadData = {
      name: '',
      email: '',
      phone: '',
      city: 'Casablanca',
      score: 50,
      source: 'Website form',
      assignedTo: ''
    };
    this.leadModalOpen.set(true);
  }

  saveLead() {
    if (this.newLeadData.name.trim()) {
      this.partnersService.addPartner({
        name: this.newLeadData.name,
        type: 'Lead',
        email: this.newLeadData.email,
        phone: this.newLeadData.phone,
        city: this.newLeadData.city,
        score: this.newLeadData.score,
        source: this.newLeadData.source as Partner['source'],
        assignedTo: this.newLeadData.assignedTo || undefined
      });
      this.leadModalOpen.set(false);
    }
  }

  convertLeadToProspect(leadId: string) {
    this.partnersService.convertLeadToProspect(leadId);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A record came back from the trash (PLAN.md row X-01): read its list again. */
  trashRestored(kind: 'deals' | 'proposals' | 'purchaseOrders'): void {
    if (kind === 'deals') { this.dealsService.load(undefined, true); return; }
    const svc = kind === 'proposals' ? this.proposalsService : this.purchaseOrdersService;
    svc.isLoaded.set(false);
    svc.load();
  }

  private t = (key: string, params?: Record<string, string | number>) => this.translation.t(key, params);

  /** Translated label of an enum value (nx.e.<group>.<Value>); a value without a translation is shown as stored. */
  en(group: string, value: string | undefined | null): string {
    if (!value) return '';
    const key = `nx.e.${group}.${String(value).replace(/[^A-Za-z0-9]/g, '')}`;
    const text = this.t(key);
    return text === key ? value : text;
  }

  hero = computed(() => {
    const tab = this.activeTab();
    if (tab === 'deals') {
      const money = moneyParts(this.openDealValue());
      return { label: this.t('sales.deals'), figure: money.figure, trailing: `${money.trailing} · ${this.t('nx.tsl.hero.open', { n: this.openDealCount() })}`, action: this.canCreateDeal() ? this.t('nx.tsl.newDeal') : '' };
    }
    if (tab === 'proposals') {
      const all = this.proposalsService.allProposals();
      return { label: this.t('sales.proposals'), figure: String(all.length), trailing: ' ' + this.t('nx.tsl.hero.drafts', { n: all.filter(p => p.status === 'Draft').length }), action: this.canCreateProposal() ? this.t('nx.tsl.newProposal') : '' };
    }
    const pos = this.purchaseOrdersService.allPurchaseOrders();
    return { label: this.t('sales.purchaseOrders'), figure: String(pos.length), trailing: ' ' + this.t('nx.tsl.hero.sent', { n: pos.filter(p => p.status === 'Sent').length }), action: '' };
  });
  heroAct(): void {
    if (this.activeTab() === 'deals') this.openCreateDealModal();
    else if (this.activeTab() === 'proposals') this.openCreateProposalModal();
  }

  tabOptions = computed<SegOption[]>(() => [
    { value: 'deals', label: this.t('sales.deals'), count: this.dealsService.allDeals().length },
    { value: 'proposals', label: this.t('sales.proposals'), count: this.proposalsService.allProposals().length },
    { value: 'pos', label: this.t('sales.purchaseOrders'), count: this.purchaseOrdersService.allPurchaseOrders().length },
  ]);
  pickTab(value: string): void { this.setActiveTab(value as SalesTab, TAB_LABEL[value as SalesTab]); }

  dealViews = computed<SegOption[]>(() => [{ value: 'table', label: this.t('nx.p.table') }, { value: 'board', label: this.t('nx.tsl.boardView') }]);

  /** Deal stage → chip colour: outcomes semantic, attention stages amber. */
  dealStageTone(stage: string): string {
    switch (stage) {
      case 'Closed Won': case 'Paid': return 'chip-pos';
      case 'Closed Lost': case 'Overdue': return 'chip-neg';
      case 'Invoiced': case 'PO Sent': return 'chip-axis';
      case 'Awaiting Invoicing': case 'Awaiting Delivery': return 'chip-neutral text-conf-mid';
      default: return 'chip-neutral';
    }
  }
  /** Proposal sales stage → chip colour. */
  salesStageTone(stage?: string): string {
    switch (stage) {
      case 'Qualified': case 'Meeting Scheduled': case 'Proposal Sent': return 'chip-axis';
      case 'Negotiation': return 'chip-neutral text-conf-mid';
      case 'Won / Lost': return 'chip-pos';
      default: return 'chip-neutral';
    }
  }
  /** "PO BC-4027": how a purchase order is named in the task dialog and the drawer. */
  poTitle(po: { id: string; orderNumber?: string }): string { return this.t('nx.tsl.po.titled', { ref: this.poRef(po) }); }
  poTone(status: string): string { return status === 'Delivered' ? 'chip-pos' : status === 'Sent' ? 'chip-axis' : 'chip-neutral'; }
  proposalTone(status: string): string { return status === 'Confirmed' ? 'chip-pos' : status === 'Sent' ? 'chip-axis' : 'chip-neutral'; }

  /** "Created by · on": what the old created-by badge showed. */
  created(x: { createdBy?: string; createdAt?: string }): string {
    if (!x.createdBy || !x.createdAt) return '—';
    const who = this.state.users().find(u => u.id === x.createdBy)?.displayName || x.createdBy;
    const when = new Date(x.createdAt);
    return isNaN(when.getTime()) ? who : `${who} · ${when.toLocaleDateString(this.translation.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  /** The day a devis was confirmed, in the reader's language. */
  confirmedOn(at: string): string {
    const when = new Date(at);
    return isNaN(when.getTime()) ? at : when.toLocaleDateString(this.translation.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // Voice commands of this page (voice/commands/sales.commands.ts) act through these.
  private find<T>(list: T[], label: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(label(x)) === wanted) ?? list.find(x => normalize(label(x)).includes(wanted))
      ?? list.filter(x => normalize(label(x)).length > 2 && (' ' + wanted + ' ').includes(' ' + normalize(label(x)) + ' ')).sort((a, b) => label(b).length - label(a).length)[0];
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private deal = (spoken: unknown) => this.find(this.dealsService.allDeals(), d => d.title, spoken);
  private proposal = (spoken: unknown) => this.find(this.proposalsService.allProposals(), p => p.title, spoken);
  private po = (spoken: unknown) => this.find(this.purchaseOrdersService.allPurchaseOrders(), p => this.poRef(p), spoken);

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'sales.tab': tab => this.pickTab(String(tab)),
    'sales.view': view => { this.pickTab('deals'); this.dealsView.set(String(view) as 'table' | 'board'); },
    'sales.deal.form': () => this.openCreateDealModal(),
    'sales.deal.new': title => { this.openCreateDealModal(); if (!this.dealModalOpen()) return; this.newDeal.title = String(title); this.saveDeal(); },
    'sales.deal.open': title => this.openDealDrawer(this.deal(title)),
    'sales.deal.page': title => { void this.router.navigate(['/sales/deals', this.deal(title).id]); },
    'sales.deal.stage': (title, stage) => { if (this.canWriteDeal()) this.dealsService.moveDealStage(this.deal(title).id, String(stage) as Deal['stage']); },
    'sales.deal.task': title => { const d = this.deal(title); this.openAssignTaskModal('deal', d.id, d.title); },
    'sales.deal.po': title => { const d = this.deal(title); this.openDealDrawer(d); this.openCreatePOModal(d); },
    'sales.deal.log': (title, type) => { const d = this.deal(title); this.openDealDrawer(d); this.setDealTab(d.id, String(type)); this.openAddActivityModal(d.id, String(type) as DealActivityType); },
    'sales.deals.export': () => {
      if (this.selectedDealIds().size === 0) this.selectedDealIds.set(new Set(this.paginatedDeals().map(d => d.id)));
      this.bulkExportDeals();
    },
    'sales.proposal.form': () => this.openCreateProposalModal(),
    'sales.proposal.new': title => { this.openCreateProposalModal(); if (!this.proposalModalOpen()) return; this.newProposal.title = String(title); this.saveProposal(); },
    'sales.proposal.open': title => this.openProposalDrawer(this.proposal(title)),
    'sales.proposal.edit': title => this.openEditProposalModal(this.proposal(title)),
    'sales.proposal.send': title => this.openSendProposalModal(this.proposal(title)),
    'sales.proposal.confirm': title => this.openConfirmProposalModal(this.proposal(title)),
    'sales.proposal.convert': title => this.openConvertProposalModal(this.proposal(title)),
    'sales.form.discount': pct => {
      if (!this.dealModalOpen()) throw new VoiceError('nx.tsl.voice.noForm');
      this.newDeal.discount = Math.min(100, Math.max(0, Number(pct) || 0));
    },
    'sales.proposal.vat': withVat => {
      if (!this.proposalModalOpen()) throw new VoiceError('nx.tsl.voice.noQuoteForm');
      this.newProposal.withVat = withVat === 'on';
    },
    // The filled-in form on screen is the preview: saving stays the user's click.
    'sales.form.preview': () => { if (!this.dealModalOpen() && !this.proposalModalOpen()) throw new VoiceError('nx.tsl.voice.noForm'); },
    'sales.proposal.pdf': title => this.downloadProposalPdf(this.proposal(title)),
    'sales.proposal.delete': title => this.openProposalDeleteModal(this.proposal(title)),
    'sales.po.open': ref => this.openPODrawer(this.po(ref)),
    'sales.po.pdf': ref => this.downloadPOPdf(this.po(ref)),
    'sales.po.receive': ref => { const po = this.po(ref); if (po.status === 'Sent' && this.canWritePO()) this.purchaseOrdersService.updateStatus(po.id, 'Delivered'); },
    'sales.po.bill': ref => { const po = this.po(ref); if (this.canBill(po)) this.openBill(po); },
    'sales.po.deliveryDate': ref => this.openSetDeliveryDatePOModal(this.po(ref)),
    'sales.po.delete': ref => { if (this.currentUserPermissions().canDeleteRecords) void this.deletePurchaseOrder(this.po(ref)); },
  }));
}
