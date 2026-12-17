import { AdvanceDeduction, Invoice, InvoiceKind, InvoiceStatus, InvoiceVatRow } from '../crm-state.service';

/**
 * Anti-corruption layer between the invoice API contract and the frontend `Invoice` model.
 *
 * The backend uses upper-case Java enum names (`CUSTOMER`/`VENDOR`, `DRAFT`/`SENT`/
 * `PARTIALLY_PAID`/`PAID`/`OVERDUE`) and a `total` money field, while the frontend model uses
 * title-case literals and `amount`. Centralizing the translation here keeps that mismatch out of
 * every component and out of the raw HTTP layer.
 */

export interface InvoiceResponse {
  id: string;
  type: string;
  partnerId: string;
  total: number | string;
  status: string;
  dueDate?: string;
  dealId?: string;
  missionId?: string | null;
  purchaseOrderId?: string;
  createdBy?: string;
  createdAt?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  sentAt?: string;
  subtotal?: number | string | null;
  tax?: number | string | null;
  customerAccount?: string;
  customerName?: string;
  deliveryAddress?: string;
  vatNumber?: string;
  lines?: Invoice['lines'];
  scheduledPaymentDate?: string | null;
  fixedCharge?: boolean | null;
  fixedFrequency?: string | null;
  fixedUntil?: string | null;
  fixedCategory?: string | null;
  expenseAccountId?: string | null;
  expenseAccountCode?: string | null;
  expenseAccountName?: string | null;
  amountPaid?: number | string | null;
  kind?: string | null;
  sourceProposalId?: string | null;
  creditedInvoiceId?: string | null;
  vatBreakdown?: InvoiceVatRow[] | null;
  advanceDeductions?: AdvanceDeduction[] | null;
}

const TYPE_FROM_API: Record<string, 'Customer' | 'Vendor'> = {
  CUSTOMER: 'Customer',
  VENDOR: 'Vendor',
};

const TYPE_TO_API: Record<'Customer' | 'Vendor', string> = {
  Customer: 'CUSTOMER',
  Vendor: 'VENDOR',
};

// The backend's PARTIALLY_PAID has no frontend equivalent: it shows as 'Pending', or 'Overdue'
// once past its due date (the daily job only flips SENT invoices to OVERDUE). `apiStatus`
// keeps the original so saving such an invoice sends PARTIALLY_PAID back.
const STATUS_FROM_API: Record<string, InvoiceStatus> = {
  DRAFT: 'Draft',
  SENT: 'Pending',
  PARTIALLY_PAID: 'Pending',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  CREDITED: 'Credited',
};

const STATUS_TO_API: Record<InvoiceStatus, string> = {
  Draft: 'DRAFT',
  Pending: 'SENT',
  Paid: 'PAID',
  Overdue: 'OVERDUE',
  Credited: 'CREDITED',
};

function statusFromApi(dto: InvoiceResponse): InvoiceStatus {
  if (dto.status === 'PARTIALLY_PAID' && dto.dueDate && dto.dueDate < localToday()) return 'Overdue';
  return STATUS_FROM_API[dto.status] ?? (dto.status as InvoiceStatus);
}

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** What is still owed on an invoice: its total minus what has been paid against it. */
export function remainingAmount(invoice: Invoice): number {
  if (invoice.status === 'Paid' || invoice.status === 'Credited') return 0;
  return Math.max(0, (invoice.amount || 0) - (invoice.amountPaid || 0));
}

/** Maps an `InvoiceResponse` from the API into the frontend `Invoice` model. */
export function invoiceFromApi(dto: InvoiceResponse): Invoice {
  return {
    id: dto.id,
    type: TYPE_FROM_API[dto.type] ?? dto.type,
    partnerId: dto.partnerId,
    amount: Number(dto.total ?? 0),
    status: statusFromApi(dto),
    apiStatus: dto.status,
    amountPaid: dto.amountPaid !== undefined && dto.amountPaid !== null ? Number(dto.amountPaid) : 0,
    dueDate: dto.dueDate ?? '',
    dealId: dto.dealId ?? undefined,
    missionId: dto.missionId ?? null,
    purchaseOrderId: dto.purchaseOrderId ?? undefined,
    createdBy: dto.createdBy ?? undefined,
    createdAt: dto.createdAt ?? new Date().toISOString(),
    invoiceNumber: dto.invoiceNumber ?? undefined,
    invoiceDate: dto.invoiceDate ?? undefined,
    subtotal: dto.subtotal !== undefined && dto.subtotal !== null ? Number(dto.subtotal) : undefined,
    tax: dto.tax !== undefined && dto.tax !== null ? Number(dto.tax) : undefined,
    sentAt: dto.sentAt ?? undefined,
    scheduledPaymentDate: dto.scheduledPaymentDate ?? undefined,
    fixedCharge: !!dto.fixedCharge,
    fixedFrequency: (dto.fixedFrequency as Invoice['fixedFrequency']) ?? undefined,
    fixedUntil: dto.fixedUntil ?? undefined,
    fixedCategory: dto.fixedCategory ?? undefined,
    expenseAccountId: dto.expenseAccountId ?? undefined,
    expenseAccountCode: dto.expenseAccountCode ?? undefined,
    expenseAccountName: dto.expenseAccountName ?? undefined,
    customerAccount: dto.customerAccount ?? undefined,
    customerName: dto.customerName ?? undefined,
    deliveryAddress: dto.deliveryAddress ?? undefined,
    vatNumber: dto.vatNumber ?? undefined,
    lines: dto.lines ?? undefined,
    kind: (dto.kind as InvoiceKind | null | undefined) ?? 'INVOICE',
    sourceProposalId: dto.sourceProposalId ?? undefined,
    creditedInvoiceId: dto.creditedInvoiceId ?? undefined,
    vatBreakdown: (dto.vatBreakdown ?? undefined)?.map(r => ({ ...r, rate: Number(r.rate), base: Number(r.base), vat: Number(r.vat) })),
    advanceDeductions: dto.advanceDeductions ?? undefined,
  };
}

/**
 * Maps a (possibly partial) frontend `Invoice` into the API's `CreateInvoiceRequest` shape, used
 * for both create (POST) and update (PATCH, which the backend applies as a full replace).
 * `createdBy` is intentionally omitted: the backend derives it from the authenticated user rather
 * than accepting it from the client.
 */
export function invoiceToApi(invoice: Partial<Invoice>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (invoice.type !== undefined) payload['type'] = TYPE_TO_API[invoice.type];
  if (invoice.partnerId !== undefined) payload['partnerId'] = invoice.partnerId;
  // The form's line sum is tax-exclusive; the backend derives VAT and the total from it.
  if (invoice.subtotal !== undefined) payload['subtotal'] = invoice.subtotal;
  else if (invoice.amount !== undefined) payload['total'] = invoice.amount;
  if (invoice.status !== undefined) {
    const stillPartial = invoice.apiStatus === 'PARTIALLY_PAID' && (invoice.status === 'Pending' || invoice.status === 'Overdue');
    payload['status'] = stillPartial ? 'PARTIALLY_PAID' : STATUS_TO_API[invoice.status];
  }
  if (invoice.dueDate !== undefined) payload['dueDate'] = invoice.dueDate;
  if (invoice.dealId !== undefined) payload['dealId'] = invoice.dealId;
  if (invoice.missionId !== undefined) payload['missionId'] = invoice.missionId;
  if (invoice.purchaseOrderId !== undefined) payload['purchaseOrderId'] = invoice.purchaseOrderId;
  if (invoice.invoiceNumber !== undefined) payload['invoiceNumber'] = invoice.invoiceNumber;
  if (invoice.customerAccount !== undefined) payload['customerAccount'] = invoice.customerAccount;
  if (invoice.customerName !== undefined) payload['customerName'] = invoice.customerName;
  if (invoice.deliveryAddress !== undefined) payload['deliveryAddress'] = invoice.deliveryAddress;
  if (invoice.vatNumber !== undefined) payload['vatNumber'] = invoice.vatNumber;
  if (invoice.expenseAccountId !== undefined) payload['expenseAccountId'] = invoice.expenseAccountId;
  if (invoice.rememberExpenseAccount !== undefined) payload['rememberExpenseAccount'] = invoice.rememberExpenseAccount;
  if (invoice.lines !== undefined) payload['lines'] = invoice.lines;
  if (invoice.kind !== undefined && invoice.kind !== 'INVOICE') payload['kind'] = invoice.kind;
  if (invoice.advanceDeductions !== undefined) payload['advanceDeductions'] = invoice.advanceDeductions;
  return payload;
}
