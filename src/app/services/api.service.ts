import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { BaseApiService } from '../core/services/base-api.service';
import { CurrentUser } from '../core/services/auth-api.service';
import type {
  Organization, CrmUser, CrmTeam, CrmGroup, GroupMessage, GroupMeeting,
  Partner, LeadContact, LeadActivity, LeadStatusHistory, CustomerCard,
  Deal, Proposal, ProposalTemplate, Task, Ticket, Invoice, PurchaseOrder,
  Campaign, AutomationRule, Notification, Brand, BusinessType, LeadKpiStats, Category
} from './crm-state.service';
import type { WhatsAppAccount, CampaignRecipient, CampaignStats } from './domains/whatsapp-campaigns.service';
import type { PartnerLedger } from '../shared/partner-ledger.model';
import type { StoredFileDto } from '../shared/attachments.component';
import { invoiceFromApi, invoiceToApi, InvoiceResponse } from './domains/invoice.mapper';
import { devisLineTotal, devisTotals } from '../shared/devis-totals';

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  total_elements: number;
  total_pages: number;
}

export interface TicketCommentDto {
  id: string;
  organizationId?: string;
  ticketId: string;
  authorId?: string;
  authorName: string;
  authorRole?: string;
  content: string;
  isInternal?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductDto {
  id: string;
  name: string;
  sku: string;
  description?: string;
  unitPrice: number;
  taxRate?: number;
  category?: string;
  unit?: string;
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// Backend Proposal.status is a Java enum (DRAFT, SENT, CONFIRMED, REJECTED, EXPIRED) matched by
// exact name; the frontend uses capitalized display values, so requests/responses are translated
// at this boundary rather than changing the capitalized values used throughout the UI.
const PROPOSAL_STATUS_TO_BACKEND: Record<string, string> = {
  Draft: 'DRAFT', Sent: 'SENT', Confirmed: 'CONFIRMED', Rejected: 'REJECTED', Expired: 'EXPIRED'
};
const PROPOSAL_STATUS_FROM_BACKEND: Record<string, string> = {
  DRAFT: 'Draft', SENT: 'Sent', CONFIRMED: 'Confirmed', REJECTED: 'Rejected', EXPIRED: 'Expired'
};

function toBackendProposal(proposal: unknown): unknown {
  const payload = { ...(proposal as Record<string, unknown>) };
  if (typeof payload['status'] === 'string') {
    payload['status'] = PROPOSAL_STATUS_TO_BACKEND[payload['status'] as string] ?? payload['status'];
  }
  return payload;
}

function fromBackendProposal(proposal: Proposal): Proposal {
  const status = proposal.status as unknown as string;
  // A devis saved before the backend kept its lines comes back without them. The backend stores
  // neither the line totals (only the editor's recalcLine sets them) nor an amount, so both are
  // worked out here; `amount` stays the pre-VAT sum the editor sends and deals are built from.
  const lines = (proposal.lines ?? []).map(line => ({ ...line, total: devisLineTotal(line) }));
  return {
    ...proposal,
    status: (PROPOSAL_STATUS_FROM_BACKEND[status] ?? status) as Proposal['status'],
    lines,
    amount: devisTotals(lines, Number(proposal.opportunityValue) || 0).ht
  };
}

// Same exact-match problem as Proposal.status above: PurchaseOrder.Status is a Java enum
// (DRAFT/SENT/CONFIRMED/DELIVERED/INVOICED). The backend's CreatePurchaseOrderRequest field is
// also named `vendorPartnerId`, not `vendorId` as the frontend PurchaseOrder model calls it, so
// that's translated at the same boundary.
const PO_STATUS_TO_BACKEND: Record<string, string> = {
  Draft: 'DRAFT', Sent: 'SENT', Confirmed: 'CONFIRMED', Delivered: 'DELIVERED', Invoiced: 'INVOICED'
};
const PO_STATUS_FROM_BACKEND: Record<string, string> = {
  DRAFT: 'Draft', SENT: 'Sent', CONFIRMED: 'Confirmed', DELIVERED: 'Delivered', INVOICED: 'Invoiced'
};

function toBackendPurchaseOrder(po: unknown): unknown {
  const payload = { ...(po as Record<string, unknown>) };
  if (typeof payload['status'] === 'string') {
    payload['status'] = PO_STATUS_TO_BACKEND[payload['status'] as string] ?? payload['status'];
  }
  if ('vendorId' in payload) {
    payload['vendorPartnerId'] = payload['vendorId'];
    delete payload['vendorId'];
  }
  return payload;
}

function fromBackendPurchaseOrder(po: PurchaseOrder): PurchaseOrder {
  const dto = po as unknown as Record<string, unknown>;
  const status = dto['status'] as string;
  return {
    ...po,
    status: (PO_STATUS_FROM_BACKEND[status] ?? status) as PurchaseOrder['status'],
    vendorId: (dto['vendorPartnerId'] ?? dto['vendorId']) as string,
    // The backend sends `total` (subtotal + 20% VAT), never `amount`. Older rows saved without a
    // total fall back to their lines plus the same default VAT, which is what their bill will carry.
    amount: Number(dto['total'] ?? dto['amount'] ?? (po.lines || []).reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0) * 1.2) || 0
  };
}

// AutomationRule.Trigger is a Java enum (PARTNER_CREATED/PARTNER_UPDATED/DEAL_CREATED/
// DEAL_UPDATED/TICKET_CREATED/TICKET_UPDATED); the frontend's rule builder uses its own
// "LeadCreated"-style names (it calls partners "leads" in this context).
const TRIGGER_TO_BACKEND: Record<string, string> = {
  LeadCreated: 'PARTNER_CREATED', LeadUpdated: 'PARTNER_UPDATED',
  DealCreated: 'DEAL_CREATED', DealUpdated: 'DEAL_UPDATED',
  TicketCreated: 'TICKET_CREATED', TicketUpdated: 'TICKET_UPDATED'
};
const TRIGGER_FROM_BACKEND: Record<string, string> = {
  PARTNER_CREATED: 'LeadCreated', PARTNER_UPDATED: 'LeadUpdated',
  DEAL_CREATED: 'DealCreated', DEAL_UPDATED: 'DealUpdated',
  TICKET_CREATED: 'TicketCreated', TICKET_UPDATED: 'TicketUpdated'
};

function toBackendAutomationRule(rule: unknown): unknown {
  const payload = { ...(rule as Record<string, unknown>) };
  if (typeof payload['trigger'] === 'string') {
    payload['trigger'] = TRIGGER_TO_BACKEND[payload['trigger'] as string] ?? payload['trigger'];
  }
  return payload;
}

function fromBackendAutomationRule(rule: AutomationRule): AutomationRule {
  const trigger = rule.trigger as unknown as string;
  return { ...rule, trigger: (TRIGGER_FROM_BACKEND[trigger] ?? trigger) as AutomationRule['trigger'] };
}

// Task.TaskStatus (TODO/IN_PROGRESS/DONE/BLOCKED) and Task.Priority (URGENT/MEDIUM/LOW) are
// Java enums; the frontend uses its own display-cased values for both.
const TASK_STATUS_TO_BACKEND: Record<string, string> = {
  Pending: 'TODO', 'In Progress': 'IN_PROGRESS', Completed: 'DONE', Blocked: 'BLOCKED'
};
const TASK_STATUS_FROM_BACKEND: Record<string, string> = {
  TODO: 'Pending', IN_PROGRESS: 'In Progress', DONE: 'Completed', BLOCKED: 'Blocked'
};
const TASK_PRIORITY_TO_BACKEND: Record<string, string> = {
  Urgent: 'URGENT', Medium: 'MEDIUM', Low: 'LOW'
};
const TASK_PRIORITY_FROM_BACKEND: Record<string, string> = {
  URGENT: 'Urgent', MEDIUM: 'Medium', LOW: 'Low'
};

function toBackendTask(task: unknown): unknown {
  const payload = { ...(task as Record<string, unknown>) };
  if (typeof payload['status'] === 'string') {
    payload['status'] = TASK_STATUS_TO_BACKEND[payload['status'] as string] ?? payload['status'];
  }
  if (typeof payload['priority'] === 'string') {
    payload['priority'] = TASK_PRIORITY_TO_BACKEND[payload['priority'] as string] ?? payload['priority'];
  }
  return payload;
}

function fromBackendTask(task: Task): Task {
  const dto = task as unknown as Record<string, unknown>;
  const status = dto['status'] as string;
  const priority = dto['priority'] as string | undefined;
  return {
    ...task,
    status: (TASK_STATUS_FROM_BACKEND[status] ?? status) as Task['status'],
    priority: priority ? (TASK_PRIORITY_FROM_BACKEND[priority] ?? priority) as Task['priority'] : task.priority
  };
}

// Campaign.Channel (WHATSAPP/SMS/EMAIL) and Campaign.Status (DRAFT/SCHEDULED/SENDING/ACTIVE/
// COMPLETED) are Java enums. The backend entity field is also named `channel`, but the frontend
// Campaign model calls it `type` — both the field name and its value are translated here.
const CAMPAIGN_CHANNEL_TO_BACKEND: Record<string, string> = {
  WhatsApp: 'WHATSAPP', SMS: 'SMS', Email: 'EMAIL'
};
const CAMPAIGN_CHANNEL_FROM_BACKEND: Record<string, string> = {
  WHATSAPP: 'WhatsApp', SMS: 'SMS', EMAIL: 'Email'
};
const CAMPAIGN_STATUS_TO_BACKEND: Record<string, string> = {
  Draft: 'DRAFT', Scheduled: 'SCHEDULED', Sending: 'SENDING', Active: 'ACTIVE', Completed: 'COMPLETED'
};
const CAMPAIGN_STATUS_FROM_BACKEND: Record<string, string> = {
  DRAFT: 'Draft', SCHEDULED: 'Scheduled', SENDING: 'Sending', ACTIVE: 'Active', COMPLETED: 'Completed'
};

function toBackendCampaign(campaign: unknown): unknown {
  const payload = { ...(campaign as Record<string, unknown>) };
  if (typeof payload['type'] === 'string') {
    payload['channel'] = CAMPAIGN_CHANNEL_TO_BACKEND[payload['type'] as string] ?? payload['type'];
    delete payload['type'];
  }
  if (typeof payload['status'] === 'string') {
    payload['status'] = CAMPAIGN_STATUS_TO_BACKEND[payload['status'] as string] ?? payload['status'];
  }
  return payload;
}

const DEAL_STAGE_TO_BACKEND: Record<string, string> = {
  New: 'OPEN',
  Confirmed: 'PO_SENT',
  'Awaiting Delivery': 'AWAITING_DELIVERY',
  'Awaiting Invoicing': 'AWAITING_INVOICING',
  Invoiced: 'INVOICED',
  Paid: 'PAID',
  'Closed Won': 'CLOSED_WON',
  'Closed Lost': 'CLOSED_LOST'
};
const DEAL_STAGE_FROM_BACKEND: Record<string, string> = {
  OPEN: 'New',
  PO_SENT: 'Confirmed',
  AWAITING_DELIVERY: 'Confirmed',
  AWAITING_INVOICING: 'Awaiting Invoicing',
  INVOICED: 'Invoiced',
  OVERDUE: 'Invoiced',
  PAID: 'Closed Won',
  CLOSED_WON: 'Closed Won',
  CLOSED_LOST: 'Closed Lost'
};

function toBackendDeal(deal: unknown): unknown {
  const payload = { ...(deal as Record<string, unknown>) };
  if (typeof payload['stage'] === 'string') {
    payload['stage'] = DEAL_STAGE_TO_BACKEND[payload['stage'] as string] ?? payload['stage'];
  }
  return payload;
}

function fromBackendDeal(deal: Deal): Deal {
  const stage = deal.stage as unknown as string;
  const mappedStage = DEAL_STAGE_FROM_BACKEND[stage] ?? 'New';
  return { ...deal, stage: mappedStage as Deal['stage'] };
}

function fromBackendCampaign(campaign: Campaign): Campaign {
  const dto = campaign as unknown as Record<string, unknown>;
  const channel = (dto['channel'] ?? dto['type']) as string;
  const status = dto['status'] as string;
  return {
    ...campaign,
    type: (CAMPAIGN_CHANNEL_FROM_BACKEND[channel] ?? channel) as Campaign['type'],
    status: (CAMPAIGN_STATUS_FROM_BACKEND[status] ?? status) as Campaign['status']
  };
}

@Injectable({
  providedIn: 'root'
})
export class ApiService extends BaseApiService {

  // Auth
  getMe(): Observable<CurrentUser> {
    return this.get<CurrentUser>(`/auth/me`);
  }

  // Organization
  getOrganization(): Observable<Organization> {
    return this.get(`/organizations/me`);
  }

  updateOrganization(patch: Partial<Organization>): Observable<Organization> {
    return this.patch(`/organizations/me`, patch);
  }

  uploadOrganizationLogo(file: File): Observable<Organization> {
    const formData = new FormData();
    formData.append('file', file);
    return this.post<Organization>('/organizations/me/logo', formData);
  }

  // Users
  getUsers(): Observable<CrmUser[]> {
    return this.get<PageResponse<CrmUser>>(`/users`).pipe(
      map(response => response.content || [])
    );
  }

  // Names/avatars of every org member, readable by any role. Roles without USERS_READ
  // (salesperson, support, viewer) get a 403 from getUsers(), so lead owners and
  // assignee filters fall back to this.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API JSON boundary
  getUserDirectory(): Observable<any[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API JSON boundary
    return this.get<any[]>(`/users/directory`);
  }

  getUser(id: string): Observable<CrmUser> {
    return this.get(`/users/${id}`);
  }

  updateUser(id: string, user: unknown): Observable<CrmUser> {
    return this.patch(`/users/${id}`, user);
  }

  updateOwnProfile(patch: unknown): Observable<CrmUser> {
    return this.patch(`/users/me`, patch);
  }

  deactivateUser(id: string): Observable<CrmUser> {
    return this.post(`/users/${id}/deactivate`, {});
  }

  // Teams
  getTeams(): Observable<CrmTeam[]> {
    return this.get<PageResponse<CrmTeam>>(`/teams`).pipe(
      map(response => response.content || [])
    );
  }

  getTeam(id: string): Observable<CrmTeam> {
    return this.get(`/teams/${id}`);
  }

  createTeam(team: unknown): Observable<CrmTeam> {
    return this.post(`/teams`, team);
  }

  updateTeam(id: string, team: unknown): Observable<CrmTeam> {
    return this.patch(`/teams/${id}`, team);
  }

  deleteTeam(id: string): Observable<unknown> {
    return this.delete(`/teams/${id}`);
  }

  // Groups
  getGroups(): Observable<CrmGroup[]> {
    return this.get<PageResponse<CrmGroup>>(`/groups`).pipe(
      map(response => response.content || [])
    );
  }

  getGroup(id: string): Observable<CrmGroup> {
    return this.get(`/groups/${id}`);
  }

  createGroup(group: unknown): Observable<CrmGroup> {
    return this.post(`/groups`, group);
  }

  updateGroup(id: string, group: unknown): Observable<CrmGroup> {
    return this.patch(`/groups/${id}`, group);
  }

  deleteGroup(id: string): Observable<unknown> {
    return this.delete(`/groups/${id}`);
  }

  // Messages
  getGroupMessages(groupId: string): Observable<GroupMessage[]> {
    return this.get<PageResponse<GroupMessage>>(`/groups/${groupId}/messages`).pipe(
      map(response => response.content || [])
    );
  }

  createGroupMessage(groupId: string, message: unknown): Observable<GroupMessage> {
    return this.post(`/groups/${groupId}/messages`, message);
  }

  getGroupStreamUrl(groupId: string): string {
    return this.buildUrl(`/groups/${groupId}/stream`);
  }

  downloadBlob(blob: Blob, filename: string): void {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }

  // Meetings
  getGroupMeetings(groupId: string): Observable<GroupMeeting[]> {
    return this.get<PageResponse<GroupMeeting>>(`/groups/${groupId}/meetings`).pipe(
      map(response => response.content || [])
    );
  }

  createGroupMeeting(groupId: string, meeting: unknown): Observable<GroupMeeting> {
    return this.post(`/groups/${groupId}/meetings`, meeting);
  }

  // Partners/Leads
  // NOTE: the backend does not support filtering /partners by a `type` query
  // param — it only accepts Pageable params on that route. Type/stage
  // filtering is exposed via dedicated path-variable endpoints instead.
  getPartners(params?: Record<string, string | number | boolean>): Observable<Partner[]> {
    return this.get<PageResponse<Partner>>(`/partners`, params).pipe(
      map(response => response.content || [])
    );
  }

  // A large flat page rather than the default 20: both are used to populate selection UIs
  // (the campaign recipient picker's "by type"/"by group" tabs) where a truncated list would
  // silently under-enrol a campaign's audience.
  getPartnersByType(type: string): Observable<Partner[]> {
    return this.get<PageResponse<Partner>>(`/partners/type/${type}`, { size: 1000 }).pipe(
      map(response => response.content || [])
    );
  }

  getLeadKpi(): Observable<LeadKpiStats> {
    return this.get<LeadKpiStats>(`/partners/stats/leads`);
  }

  getPartnersByStage(stage: string): Observable<Partner[]> {
    return this.get<PageResponse<Partner>>(`/partners/stage/${stage}`, { size: 1000 }).pipe(
      map(response => response.content || [])
    );
  }

  getPartner(id: string): Observable<Partner> {
    return this.get(`/partners/${id}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API JSON boundary
  private static brandFromDto(dto: any): Brand {
    return {
      id: dto.id,
      name: dto.name,
      code: dto.code,
      description: dto.description,
      colorHex: dto.color_hex,
      isDefault: dto.is_default,
      isActive: dto.is_active,
      invoiceLogoFileId: dto.invoice_logo_file_id ?? null,
      invoiceFooter: dto.invoice_footer ?? null
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API JSON boundary
  private static businessTypeFromDto(dto: any): BusinessType {
    return { id: dto.id, name: dto.name, isActive: dto.is_active };
  }

  // Categories: single-word coloured labels on tickets and tasks. A small taxonomy, so the
  // endpoint returns the whole list rather than a page.
  getCategories(): Observable<Category[]> {
    return this.get(`/categories`);
  }

  createCategory(category: { name: string; color: string }): Observable<Category> {
    return this.post(`/categories`, category);
  }

  updateCategory(id: string, category: { name: string; color: string }): Observable<Category> {
    return this.patch(`/categories/${id}`, category);
  }

  deleteCategory(id: string): Observable<void> {
    return this.delete(`/categories/${id}`);
  }

  // Brands (product lines a partner/lead is attributed to) and Business Types
  // (structured line-of-business referential): both fetched with a large flat
  // page to populate a filter/select control, same as getPartnersByType.
  getBrands(): Observable<Brand[]> {
    return this.get<PageResponse<unknown>>(`/brands`, { size: 1000 }).pipe(
      map(response => (response.content || []).map(ApiService.brandFromDto))
    );
  }

  createBrand(brand: unknown): Observable<Brand> {
    return this.post(`/brands`, brand);
  }

  updateBrand(id: string, brand: unknown): Observable<Brand> {
    return this.patch(`/brands/${id}`, brand);
  }

  deleteBrand(id: string): Observable<void> {
    return this.delete(`/brands/${id}`);
  }

  getBusinessTypes(): Observable<BusinessType[]> {
    return this.get<PageResponse<unknown>>(`/business-types`, { size: 1000 }).pipe(
      map(response => (response.content || []).map(ApiService.businessTypeFromDto))
    );
  }

  createBusinessType(businessType: unknown): Observable<BusinessType> {
    return this.post(`/business-types`, businessType);
  }

  createPartner(partner: unknown): Observable<Partner> {
    return this.post(`/partners`, partner);
  }

  updatePartner(id: string, partner: unknown): Observable<Partner> {
    return this.patch(`/partners/${id}`, partner);
  }

  deletePartner(id: string): Observable<unknown> {
    return this.delete(`/partners/${id}`);
  }

  // Lead (Partner) sub-resources
  getLeadContacts(partnerId: string): Observable<LeadContact[]> {
    return this.get<LeadContact[]>(`/partners/${partnerId}/contacts`);
  }

  createLeadContact(partnerId: string, contact: unknown): Observable<LeadContact> {
    return this.post(`/partners/${partnerId}/contacts`, contact);
  }

  updateLeadContact(partnerId: string, contactId: string, contact: unknown): Observable<LeadContact> {
    return this.patch(`/partners/${partnerId}/contacts/${contactId}`, contact);
  }

  deleteLeadContact(partnerId: string, contactId: string): Observable<unknown> {
    return this.delete(`/partners/${partnerId}/contacts/${contactId}`);
  }

  getLeadActivities(partnerId: string): Observable<LeadActivity[]> {
    return this.get<LeadActivity[]>(`/partners/${partnerId}/activities`);
  }

  createLeadActivity(partnerId: string, activity: unknown): Observable<LeadActivity> {
    return this.post(`/partners/${partnerId}/activities`, activity);
  }

  deleteLeadActivity(partnerId: string, activityId: string): Observable<unknown> {
    return this.delete(`/partners/${partnerId}/activities/${activityId}`);
  }

  getLeadStatusHistory(partnerId: string): Observable<LeadStatusHistory[]> {
    return this.get<LeadStatusHistory[]>(`/partners/${partnerId}/status-history`);
  }

  createLeadStatusHistory(partnerId: string, entry: unknown): Observable<LeadStatusHistory> {
    return this.post(`/partners/${partnerId}/status-history`, entry);
  }

  getCustomerCard(partnerId: string): Observable<CustomerCard> {
    return this.get(`/partners/${partnerId}/customer-card`);
  }

  saveCustomerCard(partnerId: string, card: unknown): Observable<CustomerCard> {
    return this.post(`/partners/${partnerId}/customer-card`, card);
  }

  getPartnerLedger(partnerId: string): Observable<PartnerLedger> {
    return this.get(`/partners/${partnerId}/ledger`);
  }

  // Deals
  getDeals(params?: Record<string, string | number | boolean>): Observable<Deal[]> {
    return this.get<PageResponse<Deal>>(`/deals`, params).pipe(
      map(response => (response.content || []).map(fromBackendDeal))
    );
  }

  getDeal(id: string): Observable<Deal> {
    return this.get<Deal>(`/deals/${id}`).pipe(map(fromBackendDeal));
  }

  createDeal(deal: unknown): Observable<Deal> {
    return this.post<Deal>(`/deals`, toBackendDeal(deal)).pipe(map(fromBackendDeal));
  }

  updateDeal(id: string, deal: unknown): Observable<Deal> {
    return this.patch<Deal>(`/deals/${id}`, toBackendDeal(deal)).pipe(map(fromBackendDeal));
  }

  deleteDeal(id: string): Observable<unknown> {
    return this.delete(`/deals/${id}`);
  }

  // Deal Activities
  getDealActivities(dealId: string): Observable<unknown[]> {
    return this.get<unknown[]>(`/deals/${dealId}/activities`);
  }

  createDealActivity(dealId: string, activity: unknown): Observable<{ id: string }> {
    return this.post(`/deals/${dealId}/activities`, activity);
  }

  updateDealActivity(dealId: string, activityId: string, activity: unknown): Observable<unknown> {
    return this.patch(`/deals/${dealId}/activities/${activityId}`, activity);
  }

  deleteDealActivity(dealId: string, activityId: string): Observable<unknown> {
    return this.delete(`/deals/${dealId}/activities/${activityId}`);
  }

  // Proposals
  getProposals(): Observable<Proposal[]> {
    return this.get<PageResponse<Proposal>>(`/proposals`).pipe(
      map(response => (response.content || []).map(fromBackendProposal))
    );
  }

  getProposal(id: string): Observable<Proposal> {
    return this.get<Proposal>(`/proposals/${id}`).pipe(map(fromBackendProposal));
  }

  createProposal(proposal: unknown): Observable<Proposal> {
    return this.post<Proposal>(`/proposals`, toBackendProposal(proposal)).pipe(map(fromBackendProposal));
  }

  updateProposal(id: string, proposal: unknown): Observable<Proposal> {
    return this.patch<Proposal>(`/proposals/${id}`, toBackendProposal(proposal)).pipe(map(fromBackendProposal));
  }

  deleteProposal(id: string): Observable<unknown> {
    return this.delete(`/proposals/${id}`);
  }

  downloadProposalPdf(id: string): Observable<Blob> {
    return this.getBlob(`/proposals/${id}/pdf`);
  }

  // Proposal Templates
  getProposalTemplates(): Observable<ProposalTemplate[]> {
    return this.get<PageResponse<ProposalTemplate>>(`/proposal-templates`).pipe(
      map(response => response.content || [])
    );
  }

  createProposalTemplate(template: unknown): Observable<ProposalTemplate> {
    return this.post(`/proposal-templates`, template);
  }

  updateProposalTemplate(id: string, template: unknown): Observable<ProposalTemplate> {
    return this.patch(`/proposal-templates/${id}`, template);
  }

  deleteProposalTemplate(id: string): Observable<unknown> {
    return this.delete(`/proposal-templates/${id}`);
  }

  // Tasks
  getTasks(): Observable<Task[]> {
    return this.get<PageResponse<Task>>(`/tasks`).pipe(
      map(response => (response.content || []).map(fromBackendTask))
    );
  }

  /** The tasks of one project. */
  getProjectTasks(missionId: string): Observable<Task[]> {
    return this.get<PageResponse<Task>>(`/tasks`, { missionId, size: 500 }).pipe(
      map(response => (response.content || []).map(fromBackendTask))
    );
  }

  /** The tickets of one project. */
  getProjectTickets(missionId: string): Observable<Ticket[]> {
    return this.get<PageResponse<Ticket>>(`/tickets`, { missionId, size: 500 }).pipe(
      map(response => response.content || [])
    );
  }

  getTask(id: string): Observable<Task> {
    return this.get<Task>(`/tasks/${id}`).pipe(map(fromBackendTask));
  }

  createTask(task: unknown): Observable<Task> {
    return this.post<Task>(`/tasks`, toBackendTask(task)).pipe(map(fromBackendTask));
  }

  updateTask(id: string, task: unknown): Observable<Task> {
    return this.patch<Task>(`/tasks/${id}`, toBackendTask(task)).pipe(map(fromBackendTask));
  }

  deleteTask(id: string): Observable<unknown> {
    return this.delete(`/tasks/${id}`);
  }

  // Tickets
  getTickets(): Observable<Ticket[]> {
    return this.get<PageResponse<Ticket>>(`/tickets`).pipe(
      map(response => response.content || [])
    );
  }

  getTicket(id: string): Observable<Ticket> {
    return this.get(`/tickets/${id}`);
  }

  createTicket(ticket: unknown): Observable<Ticket> {
    return this.post(`/tickets`, ticket);
  }

  updateTicket(id: string, ticket: unknown): Observable<Ticket> {
    return this.patch(`/tickets/${id}`, ticket);
  }

  deleteTicket(id: string): Observable<unknown> {
    return this.delete(`/tickets/${id}`);
  }

  /** The tasks raised for one ticket — same rows as GET /tasks filtered on the ticket link. */
  getTicketTasks(ticketId: string): Observable<Task[]> {
    return this.get<PageResponse<Task>>(`/tickets/${ticketId}/tasks`).pipe(
      map(response => (response.content || []).map(fromBackendTask))
    );
  }

  /**
   * Raises a task from inside a ticket. Only `title` is required; the backend links the task to
   * the ticket and fills assignee / priority / due date from the ticket when they are omitted.
   */
  createTicketTask(ticketId: string, task: unknown): Observable<Task> {
    return this.post<Task>(`/tickets/${ticketId}/tasks`, toBackendTask(task)).pipe(map(fromBackendTask));
  }

  getTicketComments(ticketId: string): Observable<TicketCommentDto[]> {
    return this.get<TicketCommentDto[]>(`/tickets/${ticketId}/comments`);
  }

  addTicketComment(ticketId: string, payload: { content: string; authorName?: string; authorRole?: string; isInternal?: boolean }): Observable<TicketCommentDto> {
    return this.post<TicketCommentDto>(`/tickets/${ticketId}/comments`, payload);
  }

  // Invoices
  getInvoices(params?: Record<string, string | number | boolean>): Observable<Invoice[]> {
    return this.get<PageResponse<InvoiceResponse>>(`/invoices`, params).pipe(
      map(response => (response.content || []).map(invoiceFromApi))
    );
  }

  getInvoice(id: string): Observable<Invoice> {
    return this.get<InvoiceResponse>(`/invoices/${id}`).pipe(map(invoiceFromApi));
  }

  createInvoice(invoice: unknown): Observable<Invoice> {
    return this.post<InvoiceResponse>(`/invoices`, invoiceToApi(invoice as Partial<Invoice>)).pipe(map(invoiceFromApi));
  }

  updateInvoice(id: string, invoice: unknown): Observable<Invoice> {
    return this.patch<InvoiceResponse>(`/invoices/${id}`, invoiceToApi(invoice as Partial<Invoice>)).pipe(map(invoiceFromApi));
  }

  deleteInvoice(id: string): Observable<unknown> {
    return this.delete(`/invoices/${id}`);
  }

  sendInvoiceReminders(invoiceIds: string[], channel: string, message: string): Observable<{ sent: number; success: boolean }> {
    return this.post<{ sent: number; success: boolean }>(`/invoices/reminders`, { invoiceIds, channel, message });
  }

  downloadInvoicePdf(id: string): Observable<Blob> {
    return this.getBlob(`/invoices/${id}/pdf`);
  }

  // Purchase Orders
  getPurchaseOrders(): Observable<PurchaseOrder[]> {
    return this.get<PageResponse<PurchaseOrder>>(`/purchase-orders`).pipe(
      map(response => (response.content || []).map(fromBackendPurchaseOrder))
    );
  }

  getPurchaseOrder(id: string): Observable<PurchaseOrder> {
    return this.get<PurchaseOrder>(`/purchase-orders/${id}`).pipe(map(fromBackendPurchaseOrder));
  }

  createPurchaseOrder(po: unknown): Observable<PurchaseOrder> {
    return this.post<PurchaseOrder>(`/purchase-orders`, toBackendPurchaseOrder(po)).pipe(map(fromBackendPurchaseOrder));
  }

  updatePurchaseOrder(id: string, po: unknown): Observable<PurchaseOrder> {
    return this.patch<PurchaseOrder>(`/purchase-orders/${id}`, toBackendPurchaseOrder(po)).pipe(map(fromBackendPurchaseOrder));
  }

  deletePurchaseOrder(id: string): Observable<unknown> {
    return this.delete(`/purchase-orders/${id}`);
  }

  downloadPurchaseOrderPdf(id: string): Observable<Blob> {
    return this.getBlob(`/purchase-orders/${id}/pdf`);
  }

  // Campaigns
  getCampaigns(): Observable<Campaign[]> {
    return this.get<PageResponse<Campaign>>(`/campaigns`).pipe(
      map(response => (response.content || []).map(fromBackendCampaign))
    );
  }

  getCampaign(id: string): Observable<Campaign> {
    return this.get<Campaign>(`/campaigns/${id}`).pipe(map(fromBackendCampaign));
  }

  createCampaign(campaign: unknown): Observable<Campaign> {
    return this.post<Campaign>(`/campaigns`, toBackendCampaign(campaign)).pipe(map(fromBackendCampaign));
  }

  updateCampaign(id: string, campaign: unknown): Observable<Campaign> {
    return this.patch<Campaign>(`/campaigns/${id}`, toBackendCampaign(campaign)).pipe(map(fromBackendCampaign));
  }

  deleteCampaign(id: string): Observable<unknown> {
    return this.delete(`/campaigns/${id}`);
  }

  // WhatsApp campaigns
  createWhatsAppCampaign(payload: unknown): Observable<Campaign> {
    return this.post(`/campaigns/whatsapp`, payload);
  }

  launchCampaign(id: string): Observable<Campaign> {
    return this.post(`/campaigns/${id}/launch`, {});
  }

  getCampaignRecipients(id: string): Observable<CampaignRecipient[]> {
    return this.get<CampaignRecipient[]>(`/campaigns/${id}/recipients`);
  }

  getCampaignStats(id: string): Observable<CampaignStats> {
    return this.get(`/campaigns/${id}/stats`);
  }

  addCampaignRecipients(id: string, partnerIds: string[]): Observable<CampaignRecipient[]> {
    return this.post<CampaignRecipient[]>(`/campaigns/${id}/recipients`, { partnerIds });
  }

  removeCampaignRecipient(campaignId: string, recipientId: string): Observable<unknown> {
    return this.delete(`/campaigns/${campaignId}/recipients/${recipientId}`);
  }

  cancelCampaignFollowups(id: string): Observable<{ cancelled: number }> {
    return this.post(`/campaigns/${id}/cancel-followups`, {});
  }

  // WhatsApp account
  getWhatsAppAccount(): Observable<WhatsAppAccount | null> {
    return this.get(`/whatsapp/account`);
  }

  connectWhatsAppAccount(payload: unknown): Observable<WhatsAppAccount> {
    return this.post(`/whatsapp/account`, payload);
  }

  connectMockWhatsAppAccount(): Observable<WhatsAppAccount> {
    return this.post(`/whatsapp/account/mock`, {});
  }

  simulateWhatsAppReply(phone: string, text: string): Observable<unknown> {
    return this.post(`/whatsapp/simulate/reply`, { phone, text });
  }

  // Automation Rules
  getAutomationRules(): Observable<AutomationRule[]> {
    return this.get<PageResponse<AutomationRule>>(`/automation-rules`).pipe(
      map(response => (response.content || []).map(fromBackendAutomationRule))
    );
  }

  getAutomationRule(id: string): Observable<AutomationRule> {
    return this.get<AutomationRule>(`/automation-rules/${id}`).pipe(map(fromBackendAutomationRule));
  }

  createAutomationRule(rule: unknown): Observable<AutomationRule> {
    return this.post<AutomationRule>(`/automation-rules`, toBackendAutomationRule(rule)).pipe(map(fromBackendAutomationRule));
  }

  updateAutomationRule(id: string, rule: unknown): Observable<AutomationRule> {
    return this.patch<AutomationRule>(`/automation-rules/${id}`, toBackendAutomationRule(rule)).pipe(map(fromBackendAutomationRule));
  }

  deleteAutomationRule(id: string): Observable<unknown> {
    return this.delete(`/automation-rules/${id}`);
  }

  // Files
  uploadFile(file: File, ownerEntityType: string, ownerEntityId: string): Observable<StoredFileDto> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('ownerEntityType', ownerEntityType);
    formData.append('ownerEntityId', ownerEntityId);
    return this.post(`/files`, formData);
  }

  getFilesForOwner(ownerEntityType: string, ownerEntityId: string): Observable<StoredFileDto[]> {
    return this.get<StoredFileDto[]>(`/files`, { ownerEntityType, ownerEntityId });
  }

  downloadStoredFile(id: string): Observable<Blob> {
    return this.getBlob(`/files/${id}`);
  }

  deleteFile(id: string): Observable<unknown> {
    return this.delete(`/files/${id}`);
  }

  // Notifications
  getNotifications(): Observable<Notification[]> {
    return this.get<PageResponse<Notification>>(`/notifications`).pipe(
      map(response => response.content || [])
    );
  }

  markNotificationRead(id: string): Observable<unknown> {
    return this.post(`/notifications/${id}/read`, {});
  }

  markAllNotificationsRead(): Observable<unknown> {
    return this.post(`/notifications/read-all`, {});
  }

  // Products
  getProducts(params?: Record<string, string | number | boolean>): Observable<ProductDto[]> {
    return this.get<PageResponse<ProductDto>>(`/products`, params).pipe(
      map(response => response.content || [])
    );
  }

  getProduct(id: string): Observable<ProductDto> {
    return this.get<ProductDto>(`/products/${id}`);
  }

  createProduct(product: unknown): Observable<ProductDto> {
    return this.post<ProductDto>(`/products`, product);
  }

  updateProduct(id: string, product: unknown): Observable<ProductDto> {
    return this.patch<ProductDto>(`/products/${id}`, product);
  }

  deleteProduct(id: string): Observable<unknown> {
    return this.delete(`/products/${id}`);
  }
}
