import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/**
 * Trash and restore (PLAN.md section 9, row X-01): bento-api keeps a soft-deleted record for its
 * retention window (crm.purge.retention-days, 30 by default) and offers, per record type,
 * `GET /{type}/deleted` and `POST /{type}/{id}/restore`. bento-crm never called them.
 */
export type TrashType =
  | 'partners' | 'deals' | 'proposals' | 'purchaseOrders' | 'invoices' | 'payments' | 'products'
  | 'tasks' | 'tickets' | 'campaigns' | 'brands' | 'businessTypes' | 'automationRules';

export interface TrashTypeDef {
  /** API path of the type. */
  path: string;
  /** Any one of these authorities opens the trash; they are the API's @PreAuthorize on both endpoints. */
  authorities: string[];
  /** Translation key of the plural name ("Deleted deals"). */
  label: string;
}

export const TRASH_TYPES: Record<TrashType, TrashTypeDef> = {
  partners: { path: '/partners', authorities: ['PARTNERS_DELETE'], label: 'nx.trash.t.partners' },
  deals: { path: '/deals', authorities: ['DEALS_DELETE'], label: 'nx.trash.t.deals' },
  proposals: { path: '/proposals', authorities: ['PROPOSALS_DELETE'], label: 'nx.trash.t.proposals' },
  purchaseOrders: { path: '/purchase-orders', authorities: ['PURCHASE_ORDERS_DELETE'], label: 'nx.trash.t.purchaseOrders' },
  invoices: { path: '/invoices', authorities: ['INVOICES_DELETE'], label: 'nx.trash.t.invoices' },
  payments: { path: '/payments', authorities: ['PAYMENTS_DELETE'], label: 'nx.trash.t.payments' },
  products: { path: '/products', authorities: ['PARTNERS_DELETE', 'DEALS_DELETE'], label: 'nx.trash.t.products' },
  tasks: { path: '/tasks', authorities: ['TASKS_DELETE'], label: 'nx.trash.t.tasks' },
  tickets: { path: '/tickets', authorities: ['TICKETS_DELETE'], label: 'nx.trash.t.tickets' },
  campaigns: { path: '/campaigns', authorities: ['CAMPAIGNS_DELETE'], label: 'nx.trash.t.campaigns' },
  brands: { path: '/brands', authorities: ['PARTNERS_DELETE'], label: 'nx.trash.t.brands' },
  businessTypes: { path: '/business-types', authorities: ['PARTNERS_DELETE'], label: 'nx.trash.t.businessTypes' },
  automationRules: { path: '/automation-rules', authorities: ['AUTOMATION_RULES_DELETE'], label: 'nx.trash.t.automationRules' },
};

/** A deleted record as the API returns it: each type has its own response, read through the fields below. */
export type TrashRecord = Record<string, unknown> & { id: string };

export interface TrashPage { content: TrashRecord[]; totalElements: number }

@Injectable({ providedIn: 'root' })
export class TrashApi extends BaseApiService {
  list(type: TrashType, page: number, size: number): Observable<TrashPage> {
    return this.get<{ content?: TrashRecord[]; total_elements?: number; totalElements?: number }>(`${TRASH_TYPES[type].path}/deleted`, { page, size })
      .pipe(map(p => ({ content: p?.content ?? [], totalElements: p?.total_elements ?? p?.totalElements ?? p?.content?.length ?? 0 })));
  }

  restore(type: TrashType, id: string): Observable<unknown> {
    return this.post(`${TRASH_TYPES[type].path}/${id}/restore`, {});
  }
}

const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
/** bento-api answers in snake_case; a field is read under either spelling. */
const field = (r: TrashRecord, k: string): unknown => r[k] ?? r[k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())];
const first = (r: TrashRecord, keys: string[]): string => keys.map(k => str(field(r, k))).find(Boolean) ?? '';

/** The record's name as its list shows it. */
export function trashTitle(r: TrashRecord): string {
  const person = [str(field(r, 'firstName')), str(field(r, 'lastName'))].filter(Boolean).join(' ');
  return first(r, ['name', 'title', 'subject', 'companyName', 'displayName', 'invoiceNumber', 'number', 'poNumber', 'proposalNumber', 'reference', 'description']) || person;
}

/** A second line: the number or reference when the title is something else, and the partner. */
export function trashDetail(r: TrashRecord): string {
  const title = trashTitle(r);
  const ref = first(r, ['invoiceNumber', 'number', 'poNumber', 'proposalNumber', 'reference', 'code', 'email']);
  const who = first(r, ['partnerName', 'clientName', 'customerName', 'supplierName', 'vendorName', 'companyName']);
  return [ref, who].filter(v => v && v !== title).join(' · ');
}

/** Amount, when the record has one. */
export function trashAmount(r: TrashRecord): number | null {
  for (const k of ['totalTtc', 'totalAmount', 'total', 'amount', 'value', 'expectedValue']) {
    const v = field(r, k);
    if (typeof v === 'number') return v;
  }
  return null;
}

/** When it was deleted (only partners carry deletedAt); otherwise when it last changed. */
export function trashWhen(r: TrashRecord): { deleted: boolean; at: string } {
  const deleted = str(field(r, 'deletedAt'));
  return deleted ? { deleted: true, at: deleted } : { deleted: false, at: first(r, ['updatedAt', 'createdAt']) };
}
