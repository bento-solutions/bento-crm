# 05 — Transactions: finance, documents, inventory (parity checklist)

Source audited: `bento-crm` (Angular 21, standalone components, inline templates). All paths are relative to the `bento-crm` root. Line numbers are per file. `API` column gives `Service.method → VERB /path` (paths are relative to the API base URL).

Abbreviations: `state.hasAuthority('X')` = `CrmStateService.hasAuthority` (`src/app/services/crm-state.service.ts:1252`, role → authority set, falls back to `viewer` while the user is pending, :1246-1249). "MAD money" = `Intl.NumberFormat('fr-MA', { style:'currency', currency:'MAD' })`.

Where the documents live (important for a rebuild):

| Document type | Name in the UI | Screen | File |
|---|---|---|---|
| Quote | "Proposal" | `/sales` (internal tab `proposals`) | `src/app/pages/sales.component.ts` |
| Purchase order | "Purchase Order" / BC | `/sales` (internal tab `pos`) + deal detail | `src/app/pages/sales.component.ts`, `src/app/pages/deal-detail.component.ts` |
| Customer invoice | Invoice | `/finance?tab=Customer` | `src/app/pages/finance.component.ts` |
| Supplier bill | Vendor invoice / bill | `/finance?tab=Vendor` | `src/app/pages/finance.component.ts` |
| Advance invoice | kind `ADVANCE` | dialog on deal / proposal | `src/app/pages/advances/*` |
| Credit note | kind `CREDIT_NOTE` | dialog from invoice row | `src/app/pages/advances/credit-note-dialog.component.ts` |
| Delivery note | "Delivery slip" / BL | `/finance/delivery-notes` | `src/app/pages/delivery-notes/*` |
| Recurring invoice / bill | template | `/finance/recurring` | `src/app/pages/recurring-invoices.component.ts` |
| Expense / expense report | note de frais | `/finance?tab=Expenses`, `/finance/expense-reports` | `src/app/pages/finance-expenses.component.ts`, `src/app/pages/expense-reports/*` |

Finance tabs found (`FINANCE_TABS`, `src/app/pages/finance.component.ts:8-9`): `Customer`, `Vendor`, `Recovery`, `Aging`, `Expenses`, `SupplierAging`. Plus two "link tabs" in the tab bar that leave the page: `/finance/expense-reports` and `/finance/recurring` (`?tab=VENDOR` on the payables side).

---

## 0. Formatting rules and shared helpers

Scope: `src/app/shared/{format.ts,csv.util.ts,documents.util.ts,paginator.component.ts,partner-ledger.component.ts,dimension-*.component.ts,bank.util.ts}`, `src/app/services/domains/{vat.ts,invoice.mapper.ts}`. No route, no guard.

- [x] T-001 | state | Money format (default everywhere): `Intl.NumberFormat('fr-MA',{style:'currency',currency:'MAD'})`, 2 decimals (Intl default for MAD), null/undefined → formats 0; the currency code is HARD-CODED `MAD`, it is not read from the invoice, the organisation or the user | src/app/shared/format.ts:8 | —
- [x] T-002 | state | Signed money: `formatSignedCurrency` prefixes sign on the same fr-MA/MAD format | src/app/shared/format.ts:14 | —
- [x] T-003 | state | Date helper `formatDate(iso)`: `new Date(v).toLocaleDateString('fr-MA')`; empty or invalid → `—` | src/app/shared/format.ts:21 | —
- [x] T-004 | state | `formatMoney(v, currency?)`: fr-MA currency format, currency = argument or `MAD`; invalid currency code falls back to MAD (try/catch). All in-scope callers pass no currency except the public pay page | src/app/shared/bank.util.ts:56 | —
- [x] T-005 | state | `compactMoney(v)`: fr-MA `notation:'compact'`, `maximumFractionDigits:1`, no currency symbol | src/app/shared/bank.util.ts:65 | —
- [x] T-006 | state | `shortDate(iso)`: dd/mm/yyyy built from the ISO string (used by expenses, delivery notes, expense reports, statements) | src/app/shared/bank.util.ts:70 | —
- [x] T-007 | state | Plain amount (no currency symbol) for ledger/statement tables: `Intl.NumberFormat('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2})` | src/app/services/domains/statements.service.ts:325 | —
- [x] T-008 | state | KPI money variant: same fr-MA/MAD with `maximumFractionDigits:0` (finance KPIs, aging KPIs, inventory stock value) | src/app/pages/finance.component.ts:82 | —
- [x] T-009 | state | Quantities (inventory): fr-MA number, max 3 decimals; inventory date-time uses fr-FR with hh:mm | src/app/pages/inventory.component.ts:63 | —
- [x] T-010 | state | Long dates in aging and recurring screens: `toLocaleDateString(i18n.currentLang(), {day:'numeric',month:'short',year:'numeric'})` (follows UI language, unlike the money format) | src/app/pages/finance-aging.component.ts:82 | —
- [x] T-011 | state | Invoice list shows due date / scheduled date as the RAW ISO string from the API (no formatting) | src/app/pages/finance.component.ts:163 | —
- [x] T-012 | export | `csvCell(value)`: quotes the cell, doubles quotes, and neutralises spreadsheet formula injection (leading `= + - @`, tab, CR) | src/app/shared/csv.util.ts:6 | —
- [x] T-013 | state | `formatBytes`, `totalsMismatch(subtotal,tax,total)` (true when off by more than 1 cent), `normaliseSender`, `absoluteUrl`, `previewKind` (pdf/image/null) | src/app/shared/documents.util.ts:4 | —
- [ ] T-014 | widget | Shared paginator: page sizes 5/10/20/50, first/prev/next/last buttons, "Page X of Y", item label input; emits page and page-size changes | src/app/shared/paginator.component.ts:1 | —
- [x] T-015 | widget | `app-partner-ledger` (tabs open / closed / transactions, totals strip): DEFINED BUT NOT USED by any template in the app; decide whether to port | src/app/shared/partner-ledger.component.ts:1 | ApiService.getPartnerLedger → GET /partners/{id}/ledger (src/app/services/api.service.ts:553)
- [x] T-016 | widget | `app-dimension-fields` (mission, deal, customer, vendor selects; compact mode; picking a mission autofills deal+customer, picking a deal autofills customer) and `app-dimension-chips` (read-only chips) | src/app/shared/dimension-fields.component.ts:1 | —
- [x] T-017 | state | VAT code determination order per line: manual code on the line → partner business group `EXEMPT` (its `exemptVatCode`) → product `vatCode` → product group (line override, else product's, else default group) `vatCode` → `TVA20` | src/app/services/domains/vat.ts:68 | —
- [x] T-018 | state | Fallback VAT codes when posting setup is unreadable: TVA20, TVA14, TVA10, TVA7, TVA0, EXONERE, EXPORT; default `TVA20` | src/app/services/domains/vat.ts:22 | —
- [x] T-019 | state | `vatFraction` = rate/100 (0 for exempt or unknown code); `vatCodeForRate` reverse lookup; `round2` = round to 2 decimals; `vatBreakdown` = one row per VAT code (base, vat, `mention` for exemptions) | src/app/services/domains/vat.ts:85 | —
- [x] T-020 | state | Invoice status mapping API → UI: DRAFT→Draft, SENT→Pending, PARTIALLY_PAID→Pending (or Overdue when dueDate < today), PAID→Paid, OVERDUE→Overdue, CREDITED→Credited; raw value kept in `apiStatus`; type CUSTOMER/VENDOR ↔ Customer/Vendor; API `total` → UI `amount`; kinds INVOICE / ADVANCE / CREDIT_NOTE | src/app/services/domains/invoice.mapper.ts:89 | —
- [x] T-021 | state | `remainingAmount(invoice)`: 0 when Paid or Credited, else max(0, amount − amountPaid) | src/app/services/domains/invoice.mapper.ts:83 | —
- [x] T-022 | state | `invoiceToApi`: sends `subtotal` (else total), never sends `createdBy`, sends `kind` only when ≠ INVOICE, maps UI status back to API | src/app/services/domains/invoice.mapper.ts:128 | —
- [x] T-023 | state | File download helper: blob → temporary `<a download>` click (used by every PDF/XLSX download) | src/app/services/api.service.ts:372 | —

---

## 1. Finance shell — `/finance`

Route: `finance` (`src/app/app.routes.ts:28`), guard `authGuard` ONLY (no authority guard). Tabs via `?tab=` (`Customer` default). Nav entries: `src/app/nav.ts:66-84`.

In-template checks: `INVOICES_CREATE` shows "New Invoice" (only on Customer/Vendor tabs); `PAYMENTS_READ` shows the Expenses tab and the expense-reports link; `INVOICES_WRITE` shows pay link / schedule / mark paid and attachment writes; `LEDGER_READ` shows ledger entry links and posting fields; `LEDGER_WRITE` shows "create fixed asset"; `ADMIN_ACCESS` shows the "open payment settings" link; `currentUserPermissions().canDeleteRecords` shows Delete (action itself checks `INVOICES_DELETE`).

- [x] T-024 | state | Tab list `Customer, Vendor, Recovery, Aging, Expenses, SupplierAging`; unknown `?tab=` falls back to Customer; tab changes write `?tab=` with query-param merge + replaceUrl; one-shot `state.navigateTab` signal also selects a tab | src/app/pages/finance.component.ts:8 | —
- [x] T-025 | state | Page is two-sided: when the active tab is Vendor/Expenses/SupplierAging the header title/subtitle switch to "payables" and the tab bar shows ONLY payables tabs; otherwise "receivables" and only receivables tabs | src/app/pages/finance.component.ts:71 | —
- [x] T-026 | nav | Receivables tab bar: Customer (count pill), Recovery (pill with overdue count when > 0), Aging, link-tab → `/finance/recurring` | src/app/pages/finance.component.ts:92 | —
- [x] T-027 | nav | Payables tab bar: Vendor (count pill), Expenses (only with `PAYMENTS_READ`, :100), SupplierAging, link-tab → `/finance/expense-reports` (only `PAYMENTS_READ`, :112), link-tab → `/finance/recurring?tab=VENDOR` | src/app/pages/finance.component.ts:92 | —
- [x] T-028 | action | Header button "New Invoice": visible when `INVOICES_CREATE` and the tab is Customer or Vendor; opens the create modal with type preset to the tab (Vendor on Vendor tab, :1611) | src/app/pages/finance.component.ts:73 | —
- [x] T-029 | widget | 3 KPI cards computed over the ACTIVE tab's invoices: Outstanding (sum of `remainingAmount` for status ≠ Paid, hint "N unpaid invoice(s)"), Overdue (sum for status Overdue), Paid (sum of `amount` for Paid else `amountPaid`; hint count of Paid); MAD, 0 decimals | src/app/pages/finance.component.ts:82 | —
- [x] T-030 | state | On init: load invoices, load partners, set breadcrumb label per tab, subscribe to query params | src/app/pages/finance.component.ts:1165 | InvoicesService.load → GET /invoices (src/app/services/api.service.ts:713)
- [x] T-031 | nav | Breadcrumb label per tab (Customer invoices / Supplier bills / Recovery / aging / Expenses) | src/app/pages/finance.component.ts:1016 | —

## 2. Finance — Customer invoices tab (`/finance?tab=Customer`) and Supplier bills tab (`/finance?tab=Vendor`)

Same table for both; rows filtered by invoice type. Guards as in section 1.

- [x] T-032 | columns | Invoice table columns: Invoice Ref, Partner, Amount, Due Date, Created By, Status, Actions; loading skeleton while loading | src/app/pages/finance.component.ts:163 | InvoicesService.load → GET /invoices
- [x] T-033 | columns | Invoice Ref cell: `invoiceNumber` or `#` + first 8 chars of id; badge for kind ADVANCE; badge for kind CREDIT_NOTE plus a "credits <number>" button | src/app/pages/finance.component.ts:163 | —
- [x] T-034 | action | "credits <number>" on a credit note: jumps to the page that holds the credited invoice and highlights that row for 4 s | src/app/pages/finance.component.ts:1442 | —
- [x] T-035 | columns | Partner cell: partner name (fallback `Unknown`) + city (fallback `Casablanca`) | src/app/pages/finance.component.ts:163 | —
- [x] T-036 | columns | Amount cell: MAD total + "partly paid" sub-line when amountPaid > 0 and not fully paid | src/app/pages/finance.component.ts:163 | —
- [x] T-037 | columns | Due Date cell: raw ISO date; on vendor bills also "pay on <scheduledPaymentDate>" when scheduled | src/app/pages/finance.component.ts:163 | —
- [x] T-038 | columns | Status badge colours for Draft / Pending / Paid / Overdue / Credited | src/app/pages/finance.component.ts:1589 | —
- [x] T-039 | state | Empty state when the tab has no invoices | src/app/pages/finance.component.ts:255 | —
- [x] T-040 | widget | Client-side pagination: page size 10 by default, sizes 5/10/20/50 | src/app/pages/finance.component.ts:344 | —
- [x] T-041 | state | ABSENT in source: no search, no sort, no status/date filter on the invoice list; no invoice detail view and no edit-invoice UI | src/app/pages/finance.component.ts:163 | —
- [x] T-042 | print | Row action "Download PDF" (all invoices, incl. advance and credit note): server PDF, file name `facture-<invoiceNumber or id8>.pdf` | src/app/pages/finance.component.ts:219 | ApiService.downloadInvoicePdf → GET /invoices/{id}/pdf (src/app/services/api.service.ts:739)
- [x] T-043 | nav | Row action "ledger entry" link: shown when status ≠ Draft and `LEDGER_READ`; source type `BILL` for vendor, `INVOICE` for customer | src/app/pages/finance.component.ts:222 | LedgerEntryLink (lookup by sourceType/sourceId)
- [x] T-044 | dialog | Row action "Attachments": modal with `app-attachments` (owner type `INVOICE`, owner id = invoice id), write allowed with `INVOICES_WRITE` | src/app/pages/finance.component.ts:225 | Attachments (files API)
- [x] T-045 | action | Row action "Pay link": Customer invoices only, status not Paid and not Draft, `INVOICES_WRITE`; opens the pay-link dialog (section 4) | src/app/pages/finance.component.ts:228 | —
- [x] T-046 | action | Row action "Schedule payment": Vendor bills only, status not Paid, `INVOICES_WRITE`; opens schedule dialog (section 5) | src/app/pages/finance.component.ts:233 | —
- [x] T-047 | action | Row action "Issue credit note": needs `INVOICES_CREATE`, kind ≠ CREDIT_NOTE, status not Draft and not Credited (`canCreditNote`, :1417); opens credit-note dialog (section 6) | src/app/pages/finance.component.ts:236 | —
- [x] T-048 | action | Row action "Create fixed asset": Vendor bill, not a credit note, has lines, `LEDGER_WRITE` (`canCreateAsset`, :1422); opens `app-asset-dialog` prefilled from the bill | src/app/pages/finance.component.ts:240 | (assets module)
- [x] T-049 | action | Row action "Mark Paid": not Paid/Credited, not a credit note, `INVOICES_WRITE`. If a balance is open and the invoice has a partner it RECORDS A PAYMENT for the open balance (method `BANK_TRANSFER`, paymentDate today); otherwise it patches status to Paid; then reloads the list | src/app/pages/finance.component.ts:1031 | PaymentsApi.record → POST /payments (src/app/services/domains/payments.service.ts:54); ApiService.updateInvoice → PATCH /invoices/{id}
- [x] T-050 | action | Row action "Delete": button shown on `currentUserPermissions().canDeleteRecords` (:247) but the handler requires `INVOICES_DELETE` (:1054); confirm dialog; toast with "undo" that only restores the row locally (server delete is not reverted) | src/app/pages/finance.component.ts:247 | InvoicesService.delete → DELETE /invoices/{id} (src/app/services/api.service.ts:731)

## 3. Create invoice / bill modal (customer invoice and supplier bill)

Opened from "New Invoice". Guard: `INVOICES_CREATE`. No edit mode exists.

- [x] T-051 | form | Pathway toggle "Manual" / "From deal" | src/app/pages/finance.component.ts:498 | —
- [x] T-052 | field-set | Deal pathway: Deal select (required; options from `state.deals()` labelled "dealNumber · title"); selecting a deal sets the partner and copies lines from `deal.orderLines`, else from the linked proposal's lines (:1233-1268); partner select becomes disabled and address fields read-only | src/app/pages/finance.component.ts:525 | —
- [x] T-053 | field-set | Header fields: invoice type (Customer/Vendor), partner select (customers or vendors by type; required), VAT Number, Customer Account, Customer Name, Billing Address, Delivery Address, Due Date (date, required), Total TTC (read-only, computed) | src/app/pages/finance.component.ts:565 | —
- [x] T-054 | state | Partner auto-fill from the customer card: name, VAT number = `ice` or `tp`, billing address (type Billing, else 'Siège Social / Fiscal', else primary, else first), delivery address (type Delivery, else billing), customerAccount = `erpAccount` or `accountId` | src/app/pages/finance.component.ts:1275 | —
- [x] T-055 | field-set | Line fields: Item, Description, Qty (number, min 1), Unit Price (min 0), VAT code select (with "manual" badge and reset-to-automatic), computed row total, delete button | src/app/pages/finance.component.ts:704 | —
- [x] T-056 | field-set | Optional per-line fields: product select from the catalogue (fills item name and unit price when empty, :1380-1388); with `LEDGER_READ`: product group select and cost center select; supplier bills only: dimension fields (compact) per line | src/app/pages/finance.component.ts:704 | InventoryApi.products → GET /products
- [x] T-057 | action | "+ Add Custom Invoice Line" appends an empty line | src/app/pages/finance.component.ts:704 | —
- [x] T-058 | widget | Totals footer: subtotal HT, one row per VAT code (base/VAT), advance deduction rows, Total TTC / Net to pay, exemption mention lines | src/app/pages/finance.component.ts:704 | —
- [x] T-059 | field-set | "Deduct advances" section: lists the partner's (and deal's) open advance invoices with checkboxes, ALL TICKED BY DEFAULT | src/app/pages/finance.component.ts:851 | AdvancesApi.openAdvances → GET /invoices/advances/open?partnerId&dealId (src/app/services/domains/advances.service.ts:73)
- [x] T-060 | state | Validation messages: partner type mismatch, deal required (deal pathway), partner required, total must be > 0, due date required | src/app/pages/finance.component.ts:1480 | —
- [x] T-061 | action | "Save Draft" → creates with status Draft | src/app/pages/finance.component.ts:881 | InvoicesService.add → POST /invoices (src/app/services/api.service.ts:723)
- [x] T-062 | action | "Save & Send" → creates with status Pending (API `SENT`); this is the only "send" for an invoice in this UI | src/app/pages/finance.component.ts:881 | InvoicesService.add → POST /invoices
- [x] T-063 | action | "Cancel" closes and resets the modal | src/app/pages/finance.component.ts:881 | —
- [x] T-064 | api | Create payload: type, partnerId, subtotal, amount, status, dueDate, dealId, customerAccount, customerName, deliveryAddress, vatNumber, lines, advanceDeductions `[{advanceInvoiceId, base, vat}]`, createdBy. `billingAddress` is collected but NOT sent | src/app/pages/finance.component.ts:1516 | POST /invoices
- [x] T-065 | state | Line payload (`lineToApi`): `vatCode`/`vatRate` are sent only when the line is manual or VAT setup is reliable (readable posting setup); otherwise the server determines VAT; dimensions only on vendor bills | src/app/pages/finance.component.ts:1516 | —

## 4. Payment link dialog (customer invoice)

Guard: `INVOICES_WRITE`; settings link needs `ADMIN_ACCESS`.

- [x] T-066 | dialog | Opening the dialog creates (or fetches) the link immediately; shows error text when no provider is configured, plus "open payment settings" link (`ADMIN_ACCESS`) | src/app/pages/finance.component.ts:279 | PaymentsApi.createLink → POST /invoices/{id}/payment-link (src/app/services/domains/payments.service.ts:59)
- [x] T-067 | field-set | Read-only URL input that selects its content on focus | src/app/pages/finance.component.ts:279 | —
- [x] T-068 | action | "Copy" → clipboard + toast | src/app/pages/finance.component.ts:279 | —
- [x] T-069 | action | "Deactivate" link | src/app/pages/finance.component.ts:279 | PaymentsApi.deactivateLink → DELETE /invoices/{id}/payment-link (src/app/services/domains/payments.service.ts:63)
- [x] T-070 | action | "Share on WhatsApp": opens `wa.me/<phone>?text=…`; phone normalisation: strip non-digits, leading `00` removed, leading `0` → `212` | src/app/pages/finance.component.ts:964 | —
- [x] T-071 | action | "Open" opens the pay page in a new tab | src/app/pages/finance.component.ts:279 | —

## 5. Schedule payment dialog (supplier bill)

- [x] T-072 | dialog | Date input (default = scheduled date, else due date); "Save"; "Clear" (only when already scheduled) sends null | src/app/pages/finance.component.ts:314 | PayablesApi.schedulePayment → PATCH /invoices/{id}/payment-schedule (src/app/services/domains/payables.service.ts:83)

## 6. Credit note dialog

Opened from an invoice row (`canCreditNote`).

- [x] T-073 | dialog | Scope toggle "Full" / "Selected lines" (second disabled when the invoice has no lines); line checkboxes in lines mode | src/app/pages/advances/credit-note-dialog.component.ts:38 | —
- [x] T-074 | field-set | Fields: reason (required, max 255), date, live credited-amount preview | src/app/pages/advances/credit-note-dialog.component.ts:38 | —
- [x] T-075 | action | "Issue credit note": body `{reason, date, lines?}`; success toast with the credit note number; invoice list reloads | src/app/pages/advances/credit-note-dialog.component.ts:129 | AdvancesApi.creditNote → POST /invoices/{id}/credit-note (src/app/services/domains/advances.service.ts:85)
- [x] T-076 | state | Credit note has no edit, no status actions, no send; PDF via the invoice row download; credited invoice shows status Credited | src/app/pages/finance.component.ts:1417 | —

## 7. Finance — Recovery tab (`/finance?tab=Recovery`)

- [x] T-077 | widget | Warning banner (bilingual text) | src/app/pages/finance.component.ts:360 | —
- [x] T-078 | columns | Overdue customer invoices list with a checkbox per row: partner name, city, phone, remaining amount, due date, Overdue badge; empty state when none | src/app/pages/finance.component.ts:360 | —
- [x] T-079 | form | Right panel: channel WhatsApp / SMS / Email (default WhatsApp); template language `ar` / `fr` (default `ar`), switching regenerates the message; editable textarea | src/app/pages/finance.component.ts:360 | —
- [x] T-080 | state | Message templates contain `{{amount}}` and `{{due_date}}` placeholders and a hard-coded company name | src/app/pages/finance.component.ts:1636 | —
- [x] T-081 | action | "Send Reminders (N selected)": disabled when none selected; sends ids, lower-cased channel and message; success/error alert for 4 s | src/app/pages/finance.component.ts:1644 | ApiService.sendInvoiceReminders → POST /invoices/reminders (src/app/services/api.service.ts:735)

## 8. Finance — Aging tab (`?tab=Aging`, side CUSTOMER) and SupplierAging tab (`?tab=SupplierAging`, side VENDOR)

Component `app-finance-aging` with `side` input (`src/app/pages/finance.component.ts:149-155`). No authority check in the component.

- [x] T-082 | filter | Customer/Supplier segmented switch — hidden when the `side` input is set (always hidden inside /finance) | src/app/pages/finance-aging.component.ts:35 | —
- [x] T-083 | widget | "As of" date line + KPIs Paid (hint "of invoiced"), Pending, Late; MAD 0 decimals | src/app/pages/finance-aging.component.ts:44 | PayablesApi.aging → GET /invoices/aging?type= (src/app/services/domains/payables.service.ts:75)
- [x] T-084 | widget | Stacked bar by bucket CURRENT / D1_30 / D31_60 / D61_90 / D90_PLUS with colours, legend with amount and invoice count | src/app/pages/finance-aging.component.ts:60 | —
- [x] T-085 | columns | Partner table: name (+ open invoice count, oldest days late, next scheduled payment), CURRENT, D1_30, D31_60, D61_90, D90_PLUS (`—` when 0), total; empty state | src/app/pages/finance-aging.component.ts:86 | —

## 9. Finance — Expenses tab (`/finance?tab=Expenses`)

Tab visible with `PAYMENTS_READ`. In-component: `PAYMENTS_CREATE` shows Add, `PAYMENTS_WRITE` allows edit, `PAYMENTS_DELETE` shows Delete (`src/app/pages/finance-expenses.component.ts:243-245`); `LEDGER_READ` makes cost center required and shows ledger link.

- [x] T-086 | filter | Filters: from (default 1st of current month), to (default today), category select | src/app/pages/finance-expenses.component.ts:58 | ExpensesApi.list → GET /expenses?from&to&size=500&category (src/app/services/domains/expenses.service.ts:62)
- [x] T-087 | nav | Link button → `/finance/expense-reports` | src/app/pages/finance-expenses.component.ts:67 | —
- [x] T-088 | action | "Add expense" (`PAYMENTS_CREATE`) opens the form dialog | src/app/pages/finance-expenses.component.ts:69 | —
- [x] T-089 | widget | KPIs: total (hint = count), VAT total, top category | src/app/pages/finance-expenses.component.ts:73 | ExpensesApi.summary → GET /expenses/summary?from&to (src/app/services/domains/expenses.service.ts:67)
- [x] T-090 | columns | Table: date (dd/mm/yyyy), category badge, description (+ expense-report badge linking to the report, cost-center code badge, dimension chips; sub-line "method · vendor · reference"), amount (+ VAT sub-line), actions | src/app/pages/finance-expenses.component.ts:87 | —
- [x] T-091 | action | Row "Edit" (label "View" when the user lacks `PAYMENTS_WRITE` or the expense belongs to a report) | src/app/pages/finance-expenses.component.ts:112 | —
- [x] T-092 | action | Row "Delete": `PAYMENTS_DELETE` and not in a report; confirm dialog | src/app/pages/finance-expenses.component.ts:114 | ExpensesApi.remove → DELETE /expenses/{id} (src/app/services/domains/expenses.service.ts:77)
- [x] T-093 | widget | "By category" panel: amount and share bar per category | src/app/pages/finance-expenses.component.ts:127 | —
- [x] T-094 | dialog | Expense form fields: date, category select (default list at :41-42), description (max 255), amount TTC (min 0, step 0.01), VAT code (option "automatic"), VAT included amount (error if > amount), paid by (CARD, CASH, BANK_TRANSFER, CHECK, DIRECT_DEBIT, OTHER; EMPLOYEE shown only if already set), vendor (max 255), reference (max 100), cost center (required with `LEDGER_READ`), dimension fields | src/app/pages/finance-expenses.component.ts:148 | —
- [x] T-095 | state | Picking a VAT code computes VAT = amount × r / (1 + r) | src/app/pages/finance-expenses.component.ts:281 | —
- [x] T-096 | state | Whole form disabled (fieldset) when the expense is in a report or the user lacks permission; banner links to the report | src/app/pages/finance-expenses.component.ts:157 | —
- [x] T-097 | action | "Save": validity rule at :292-297; a NEW expense stays open after save so receipts can be attached | src/app/pages/finance-expenses.component.ts:309 | ExpensesApi.save → POST /expenses or PUT /expenses/{id} (src/app/services/domains/expenses.service.ts:72)
- [x] T-098 | widget | Inside the dialog after save: receipt attachments (owner type `EXPENSE`) and ledger entry link | src/app/pages/finance-expenses.component.ts:148 | Attachments (files API)

## 10. Advance invoices (dialog, deal/proposal panel, customer-card block)

- [x] T-099 | dialog | Advance invoice dialog: mode Percent / Amount (default Percent 30; Amount when no base amount), value, VAT code (option "automatic"), basis "before VAT" / "VAT included" (amount mode), date (today), due date (+30 days), label (max 255) | src/app/pages/advances/advance-invoice-dialog.component.ts:39 | —
- [x] T-100 | widget | Live preview: base + VAT = total | src/app/pages/advances/advance-invoice-dialog.component.ts:56 | —
- [x] T-101 | action | "Create advance invoice": valid when value > 0 and percent ≤ 100; creates a DRAFT invoice of kind ADVANCE | src/app/pages/advances/advance-invoice-dialog.component.ts:173 | AdvancesApi.createAdvance → POST /invoices/advance (src/app/services/domains/advances.service.ts:59)
- [x] T-102 | widget | Advances panel (deal detail `src/app/pages/deal-detail.component.ts:460`; proposal drawer when status ≠ Draft `src/app/pages/sales.component.ts:1709`): visible with `INVOICES_READ` (:84); lists ADVANCE invoices of the deal/proposal — badge, number or "draft" label, date, amount, status badge; summary total / paid | src/app/pages/advances/advances-panel.component.ts:90 | AdvancesApi.invoicesOf → GET /invoices?dealId|proposalId&size=200 (src/app/services/domains/advances.service.ts:67)
- [x] T-103 | action | Panel button "Create advance invoice": needs `INVOICES_CREATE` (:85) and a partner id | src/app/pages/advances/advances-panel.component.ts:27 | —
- [x] T-104 | nav | Panel link "open invoices" → `/finance` | src/app/pages/advances/advances-panel.component.ts:47 | —
- [x] T-105 | widget | Open advances block on the customer card (`src/app/pages/customer-card.component.ts:346`): hidden when nothing is open; table of open advance invoices — number, date, base, VAT, remaining, status; loaded only with `INVOICES_READ` (:122) | src/app/pages/advances/open-advances.component.ts:33 | AdvancesApi.openAdvances → GET /invoices/advances/open?partnerId
- [x] T-106 | widget | Same block: list of advance payments (loaded only with `PAYMENTS_READ`, :125) | src/app/pages/advances/open-advances.component.ts:125 | AdvancesApi.openAdvancePayments → GET /payments/advances/open?partnerId (src/app/services/domains/advances.service.ts:77)
- [x] T-107 | action | "Apply to an invoice" (`PAYMENTS_WRITE`, :116): select among unpaid INVOICE-kind invoices of the partner → Apply / Cancel | src/app/pages/advances/open-advances.component.ts:72 | AdvancesApi.applyPayment → POST /payments/{id}/apply {invoiceId} (src/app/services/domains/advances.service.ts:81)
- [x] T-108 | state | Advance invoice lifecycle: created DRAFT; no dedicated edit/send UI; PDF, mark paid, credit note via the generic invoice row in /finance; deducted on a later invoice via "Deduct advances" (T-059) or automatically on delivery-note invoicing | src/app/pages/finance.component.ts:851 | —

## 11. Quotes ("Proposals") — `/sales`, internal tab `proposals`

Route `sales` (`src/app/app.routes.ts:21`), `authGuard` only. The tab is an internal signal (`activeTab`, `src/app/pages/sales.component.ts:2509`) — NOT synced to the URL, no deep link. Authorities: `PROPOSALS_CREATE`, `PROPOSALS_WRITE`, `PROPOSALS_DELETE` (`:2427-2429`).

- [x] T-109 | nav | Tabs Deals / Proposals / Purchase Orders with count pills; breadcrumb label follows the tab | src/app/pages/sales.component.ts:73 | ProposalsService.load → GET /proposals (src/app/services/api.service.ts:598)
- [x] T-110 | action | Header "New Proposal" (`PROPOSALS_CREATE`) | src/app/pages/sales.component.ts:52 | —
- [x] T-111 | widget | Proposal cards (not a table): status badge Draft / Sent / Confirmed, `#id8`, title, prospect name, created-by, lines "qty × product" + total (MAD) | src/app/pages/sales.component.ts:219 | —
- [x] T-112 | widget | Card "sales intelligence" block: opportunity value, closing probability bar, expected close date, stage badge, competitors | src/app/pages/sales.component.ts:219 | —
- [x] T-113 | widget | Card confirmation-proof block (Confirmed): method, date, attachment download (data URL), note | src/app/pages/sales.component.ts:219 | —
- [x] T-114 | action | Card "View" opens the proposal drawer | src/app/pages/sales.component.ts:338 | —
- [x] T-115 | print | Card "PDF": server PDF, file name `proposition-<id8>.pdf` | src/app/pages/sales.component.ts:2406 | ApiService.downloadProposalPdf → GET /proposals/{id}/pdf (src/app/services/api.service.ts:620)
- [x] T-116 | action | Card "Edit" (`PROPOSALS_WRITE`) opens the same modal in edit mode | src/app/pages/sales.component.ts:344 | —
- [x] T-117 | action | Card "Delete" (`PROPOSALS_DELETE`): confirmation modal (`:2361-2390`), then delete and close drawer | src/app/pages/sales.component.ts:2446 | ProposalsService.deleteProposal → DELETE /proposals/{id} (src/app/services/api.service.ts:616)
- [x] T-118 | action | Draft card: "Assign Task" and "Send to Prospect" | src/app/pages/sales.component.ts:353 | —
- [x] T-119 | action | Sent card: "Confirm (Signs BC)" | src/app/pages/sales.component.ts:360 | —
- [x] T-120 | action | Confirmed card: "Convert to Deal & Customer" | src/app/pages/sales.component.ts:364 | —
- [x] T-121 | widget | Client-side pagination, page size 10 (`:2597-2603`) | src/app/pages/sales.component.ts:378 | —
- [x] T-122 | dialog | Create/Edit Proposal modal fields: partner select (Prospects + Customers, `:2670`), title, template select (applying it overwrites title and lines, `:3172`), opportunity value, closing probability 0–100 (default 50), expected closing date (default today), stage select (6 options, default "New Lead"), competitors (comma-separated), line items (product, description, qty, unit price, computed total), total | src/app/pages/sales.component.ts:587 | CrmState.loadProposalTemplates → GET /proposal-templates (src/app/services/api.service.ts:625)
- [x] T-123 | action | Modal buttons: Cancel; "Create / Save & Assign Task" (saves then opens assign-task modal); "Create Proposal" / "Save Changes" | src/app/pages/sales.component.ts:3198 | ProposalsService.addProposal → POST /proposals (:608); updateProposal → PATCH /proposals/{id} (:612)
- [x] T-124 | api | Proposal payload: title (default "Draft Proposal"), partnerId, amount (sum qty × unitPrice, NO VAT), templateId, lines, opportunityValue, closingProbability, expectedClosingDate, competitors[], stage; create adds status Draft; create is optimistic with temp id `p-<timestamp>` | src/app/pages/sales.component.ts:3206 | POST /proposals
- [x] T-125 | state | Status translation at the API boundary: Draft/Sent/Confirmed/Rejected/Expired ↔ DRAFT/SENT/CONFIRMED/REJECTED/EXPIRED (UI only offers Draft → Sent → Confirmed) | src/app/services/api.service.ts:55 | —
- [x] T-126 | dialog | Send Proposal modal: channel multi-select email / whatsapp; recipients list pre-filled with the partner (name, email, phone, editable); add from the organisation's contacts (customer-card personnel, no duplicates); add manual recipient; remove recipient | src/app/pages/sales.component.ts:476 | —
- [x] T-127 | action | Send submit: ONLY sets status to Sent — nothing is emailed or sent; channels and recipients are discarded | src/app/pages/sales.component.ts:3055 | ProposalsService.updateStatus → PATCH /proposals/{id} (src/app/services/domains/proposals.service.ts:101)
- [x] T-128 | dialog | Confirm Proposal modal: method Email / WhatsApp / Call (default Email); file upload (image or PDF, required for Email/WhatsApp) read as a base64 data URL; note (required for Call) | src/app/pages/sales.component.ts:1375 | —
- [x] T-129 | action | Confirm submit: patches status Confirmed + confirmationMethod, confirmationAttachmentName, confirmationAttachmentData (data URL inside the proposal record), confirmationNote, confirmedAt (today); if a deal is linked, also logs an email / note / call on that deal | src/app/pages/sales.component.ts:3086 | ProposalsService.updateProposal → PATCH /proposals/{id}
- [x] T-130 | dialog | Convert modal fields: name*, email, phone, city select, ICE* (exactly 15 chars), IF*, RC*, comments | src/app/pages/sales.component.ts:1473 | —
- [x] T-131 | action | "Convert to Customer & Deal": promotes the prospect to Customer, updates partner fields locally, creates a customer card (Organization, Headquarter, VAT status Standard), creates a deal (title + " — Deal", stage New, order lines copied, `ORD-<year>-<rand4>` and `DL-<year>-<rand4>` numbers generated CLIENT-SIDE with Math.random, currency MAD, payment terms "30 Days Net", requested delivery today + 30 days), removes the proposal from the local list only, switches to the Deals tab | src/app/pages/sales.component.ts:3684 | PartnersService.convertToCustomer; PartnersService.saveCustomerCard → POST /partners/{id}/customer-card (src/app/services/api.service.ts:550); DealsService.addDeal → POST /deals
- [x] T-132 | widget | Proposal drawer: details, advances panel (status ≠ Draft, `:1709`), attachments (owner type `PROPOSAL`), footer Edit / Delete / Send / Confirm / Convert / Close by status and authority | src/app/pages/sales.component.ts:1594 | —

## 12. Purchase orders — `/sales` internal tab `pos`, deal detail, bill conversion

Authorities: `PURCHASE_ORDERS_CREATE` (`src/app/pages/sales.component.ts:2456`), `PURCHASE_ORDERS_WRITE` (`:2457`), `INVOICES_CREATE` for billing (`:2466`), `currentUserPermissions().canDeleteRecords` for delete.

- [x] T-133 | columns | PO table: PO Ref (order number e.g. BC-…, else `#id8`; + "Sent via"), Vendor, Deal, Amount (MAD), Delivery Date (`Pending Conf.` when empty), Status badge (Draft / Sent / Confirmed / Delivered / Invoiced), Created By, Actions | src/app/pages/sales.component.ts:388 | PurchaseOrdersService.load → GET /purchase-orders (src/app/services/api.service.ts:744)
- [x] T-134 | widget | Client-side pagination, page size 20 (`:2605-2611`) | src/app/pages/sales.component.ts:388 | —
- [x] T-135 | state | PO amount = API `total` (subtotal + 20% VAT); legacy fallback = sum(qty × cost) × 1.2; `vendorId` ↔ `vendorPartnerId` and status casing translated at the API boundary | src/app/services/api.service.ts:98 | —
- [x] T-136 | action | Row "View" opens the PO drawer | src/app/pages/sales.component.ts:2856 | —
- [x] T-137 | print | Row "PDF": server PDF, file name `bon-commande-<orderNumber or id8>.pdf` | src/app/pages/sales.component.ts:2413 | ApiService.downloadPurchaseOrderPdf → GET /purchase-orders/{id}/pdf (src/app/services/api.service.ts:766)
- [x] T-138 | action | Row "Assign" opens the assign-task modal for the PO | src/app/pages/sales.component.ts:388 | (tasks)
- [x] T-139 | action | Row "Create bill": shown when status is Sent, Confirmed or Delivered and `INVOICES_CREATE` (`canBill`) | src/app/pages/sales.component.ts:2466 | —
- [x] T-140 | action | Row "Set Del. Date": status Sent and `PURCHASE_ORDERS_WRITE` | src/app/pages/sales.component.ts:3543 | —
- [x] T-141 | action | Row "Receive Goods": status Sent and `PURCHASE_ORDERS_WRITE`; sets status Delivered | src/app/pages/sales.component.ts:388 | PurchaseOrdersService.updateStatus → PATCH /purchase-orders/{id} (src/app/services/domains/purchase-orders.service.ts:89)
- [x] T-142 | action | Entry point: deal drawer footer "Create PO (Operations)" when the deal has no PO and `PURCHASE_ORDERS_CREATE` | src/app/pages/sales.component.ts:2337 | —
- [x] T-143 | dialog | Create PO modal (sales): vendor select OR inline new vendor (name, email, phone, city; created first and its server id awaited, `:3418`); lines (item, description, qty, unit price, type software/hardware/service) add/remove; expected delivery date; total | src/app/pages/sales.component.ts:1006 | PartnersService.createPartnerAwaitingId → POST /partners
- [x] T-144 | state | PO lines prefilled from the deal's order lines with unit price = round(deal price × 0.7) and type `software` | src/app/pages/sales.component.ts:3459 | —
- [x] T-145 | action | "Create Draft" → PO with status Draft | src/app/pages/sales.component.ts:3511 | PurchaseOrdersService.addPurchaseOrder → POST /purchase-orders (src/app/services/api.service.ts:754)
- [x] T-146 | action | "Send PO via Email" → PO with status Sent and `sentVia: 'Email via CRM'` (no email is actually sent by the client), deal stage set to `Confirmed`, view switches to the PO tab | src/app/pages/sales.component.ts:3475 | POST /purchase-orders; DealsService.updateDealStage
- [x] T-147 | dialog | Same PO modal duplicated on the deal detail page (no description field per line); buttons Cancel / "Save as Draft" / "Create & Send PO"; button shown when no PO for the deal and `PURCHASE_ORDERS_CREATE` (`:476`, `:821`) | src/app/pages/deal-detail.component.ts:700 | CrmState.addPurchaseOrder → POST /purchase-orders (src/app/services/crm-state.service.ts:4719)
- [x] T-148 | dialog | Set delivery date modal: date input; saves the PO with the same status + deliveryDate and sets the deal's `estimatedDeliveryDate` to vendor date + 3 days (local state only) | src/app/pages/sales.component.ts:3550 | PurchaseOrdersService.updateStatus → PATCH /purchase-orders/{id}
- [x] T-149 | dialog | Bill-from-PO modal: supplier invoice number (max 100), invoice date (today), payment terms days 0–365 (default 30) | src/app/pages/sales.component.ts:1127 | —
- [x] T-150 | action | "Create bill": creates the supplier bill from the PO, marks the PO `Invoiced` locally, reloads invoices, toast with the bill number; error toast shows the API `detail` | src/app/pages/sales.component.ts:2480 | PayablesApi.billPurchaseOrder → POST /invoices/from-purchase-order/{id} (src/app/services/domains/payables.service.ts:79)
- [x] T-151 | widget | PO drawer: ref, delivery date, sent via, total, order lines table (Item, Qty, Unit Cost, Total); footer Assign Task, Create bill, Set Del. Date, Receive Goods, Delete, Close | src/app/pages/sales.component.ts:1755 | —
- [x] T-152 | action | PO "Delete" (drawer only; shown on `canDeleteRecords`): confirm "PO <ref> will be permanently deleted" | src/app/pages/sales.component.ts:2864 | PurchaseOrdersService.deletePurchaseOrder → DELETE /purchase-orders/{id} (src/app/services/api.service.ts:762)
- [x] T-153 | state | ABSENT in source: no PO edit UI (lines/vendor), no "Confirmed" transition in the UI (only Draft/Sent on create, Delivered, Invoiced), no way to send a Draft PO later | src/app/pages/sales.component.ts:388 | —

## 13. Recurring invoices / bills — `/finance/recurring`

Route `finance/recurring` (`src/app/app.routes.ts:47`), `authGuard` only. Side = `?tab=VENDOR` → supplier bills, anything else → CUSTOMER (`src/app/pages/recurring-invoices.component.ts:322`); there is no in-page switch. Authorities: `INVOICES_CREATE` (:349), `INVOICES_WRITE` (:353), `INVOICES_DELETE` (:357).

- [x] T-154 | nav | Back link → `/finance` (with `tab=Vendor` on the vendor side) | src/app/pages/recurring-invoices.component.ts:62 | —
- [x] T-155 | action | "New" (`INVOICES_CREATE`) opens the inline form card | src/app/pages/recurring-invoices.component.ts:64 | —
- [x] T-156 | form | Form fields: partner select (customers show a "no email" suffix), name (max 255), every N (1–24), frequency WEEKLY / MONTHLY / QUARTERLY / YEARLY, start date, end date (schedule fields disabled when the schedule is locked), payment terms days (0–365), auto-send switch (customer side only; forced false for vendor) | src/app/pages/recurring-invoices.component.ts:70 | —
- [x] T-157 | field-set | Lines: description, qty, unit price, VAT code; at least 1 line; add / remove line; per-invoice total TTC and HT | src/app/pages/recurring-invoices.component.ts:161 | —
- [x] T-158 | action | "Save" (disabled unless `canSave`, :315) / "Cancel" | src/app/pages/recurring-invoices.component.ts:181 | RecurringInvoicesApi.create → POST /recurring-invoices; update → PATCH /recurring-invoices/{id} (src/app/services/domains/recurring-invoices.service.ts:84)
- [x] T-159 | columns | List: name (+ status badge ACTIVE / PAUSED / ENDED, next run, generated count, "draft only" hint), partner, schedule text, amount per invoice, actions | src/app/pages/recurring-invoices.component.ts:192 | RecurringInvoicesApi.list → GET /recurring-invoices?size=200 (src/app/services/domains/recurring-invoices.service.ts:80)
- [x] T-160 | action | "Generate now" (not ENDED, `INVOICES_CREATE`): confirm; toast says sent or draft | src/app/pages/recurring-invoices.component.ts:225 | RecurringInvoicesApi.generateNow → POST /recurring-invoices/{id}/generate
- [x] T-161 | action | "Pause" / "Resume" (`INVOICES_WRITE`) | src/app/pages/recurring-invoices.component.ts:229 | POST /recurring-invoices/{id}/pause, POST /recurring-invoices/{id}/resume
- [x] T-162 | action | "Edit" (`INVOICES_WRITE`) loads the template into the form | src/app/pages/recurring-invoices.component.ts:233 | —
- [x] T-163 | action | "Show / Hide invoices": expands a history row (number, dates, status, total) | src/app/pages/recurring-invoices.component.ts:235 | RecurringInvoicesApi.invoices → GET /recurring-invoices/{id}/invoices
- [x] T-164 | action | "Delete" (`INVOICES_DELETE`): confirm | src/app/pages/recurring-invoices.component.ts:239 | RecurringInvoicesApi.remove → DELETE /recurring-invoices/{id}

## 14. Delivery notes — `/finance/delivery-notes`

Route guard: `authGuard` + `authorityGuard('INVOICES_READ')` (`src/app/app.routes.ts:44`). Write = `INVOICES_CREATE` (`src/app/pages/delivery-notes/delivery-notes.component.ts:100`, dialog :160).

- [x] T-165 | action | "New delivery slip" (`INVOICES_CREATE`) opens the drawer empty | src/app/pages/delivery-notes/delivery-notes.component.ts:29 | —
- [x] T-166 | filter | Status segmented filter: All / DRAFT / DELIVERED / INVOICED / CANCELLED (server-side) | src/app/pages/delivery-notes/delivery-notes.component.ts:34 | DeliveryNotesApi.list → GET /delivery-notes?status&page&size (src/app/services/domains/delivery-notes.service.ts:62)
- [x] T-167 | columns | Table: number (button opening the drawer; "draft" label when none), customer, date (`deliveredAt` or `date`), deal link → `/sales/deals/:id`, line count, status badge | src/app/pages/delivery-notes/delivery-notes.component.ts:43 | —
- [x] T-168 | widget | Server pagination, size 20; paginator only when more than one page | src/app/pages/delivery-notes/delivery-notes.component.ts:111 | —
- [x] T-169 | nav | Deep link `?note=<id>` opens that note's drawer; the param is cleared on close | src/app/pages/delivery-notes/delivery-notes.component.ts:107 | DeliveryNotesApi.getOne → GET /delivery-notes/{id}
- [x] T-170 | dialog | Drawer fields: customer select (new note only; Customer partners), date, deal link, lines (description max 500, qty, unit max 20) add / remove, notes (max 2000); editable only while DRAFT | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:37 | —
- [x] T-171 | action | "Save" | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:208 | DeliveryNotesApi.create → POST /delivery-notes; update → PUT /delivery-notes/{id}
- [x] T-172 | action | "Delete" (DRAFT only): confirm | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:219 | DeliveryNotesApi.remove → DELETE /delivery-notes/{id}
- [x] T-173 | action | "Mark delivered" section: date + signed by (max 160); disabled without lines; the note NUMBER IS ALLOCATED AT DELIVERY | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:232 | DeliveryNotesApi.deliver → POST /delivery-notes/{id}/deliver
- [x] T-174 | print | "Download PDF": server PDF, file name `<number or delivery-slip>.pdf` | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:254 | DeliveryNotesApi.pdf → GET /delivery-notes/{id}/pdf
- [x] T-175 | action | "Create invoice" (status DELIVERED and no invoice yet): creates a DRAFT customer invoice with open advances deducted; note becomes INVOICED | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:240 | DeliveryNotesApi.invoice → POST /delivery-notes/{id}/invoice
- [x] T-176 | nav | "Open invoice" link → `/finance` (not to the specific invoice) | src/app/pages/delivery-notes/delivery-note-dialog.component.ts:122 | —
- [x] T-177 | widget | Delivery notes panel on deal detail (`src/app/pages/deal-detail.component.ts:467`): visible with `INVOICES_READ` (:66); lists the deal's notes (click opens the drawer) | src/app/pages/delivery-notes/delivery-notes-panel.component.ts:71 | DeliveryNotesApi.list → GET /delivery-notes?dealId&size=100
- [x] T-178 | action | Panel "Create delivery slip" (`INVOICES_CREATE`): creates a note from the deal's lines | src/app/pages/delivery-notes/delivery-notes-panel.component.ts:79 | DeliveryNotesApi.fromDeal → POST /deals/{id}/delivery-note
- [x] T-179 | state | Status flow DRAFT → DELIVERED → INVOICED; CANCELLED exists as a status/filter but no UI action sets it; no "send" action for delivery notes | src/app/services/domains/delivery-notes.service.ts:9 | —

## 15. Expense reports — `/finance/expense-reports` and `/finance/expense-reports/:id`

Route guard: `authGuard` + `authorityGuard('PAYMENTS_READ')` (`src/app/app.routes.ts:45-46`). `:id` = `new` creates. Write = `PAYMENTS_CREATE` (list :104, detail :403). `LEDGER_READ` shows cost-center fields.

- [x] T-180 | nav | Back link → `/finance?tab=Expenses` | src/app/pages/expense-reports/expense-reports.component.ts:28 | —
- [x] T-181 | action | "New report" (`PAYMENTS_CREATE`) → `/finance/expense-reports/new` | src/app/pages/expense-reports/expense-reports.component.ts:29 | —
- [x] T-182 | filter | Filters: status (DRAFT / POSTED / REIMBURSED / CANCELLED), employee text (applied on Enter / blur), from, to | src/app/pages/expense-reports/expense-reports.component.ts:33 | ExpenseReportsApi.list → GET /expense-reports?status&employee&from&to&page&size (src/app/services/domains/expense-reports.service.ts:172)
- [x] T-183 | columns | Table: number (`NF-…` or "draft"), employee, title, period, total TTC, status badge; row click opens the report | src/app/pages/expense-reports/expense-reports.component.ts:51 | —
- [x] T-184 | widget | Server pagination, size 20 | src/app/pages/expense-reports/expense-reports.component.ts:121 | —
- [x] T-185 | form | Report header: employee select (active users + "other" with a free-text name), title, period from / to (default current month; invalid when from > to), default cost center (`LEDGER_READ`), notes | src/app/pages/expense-reports/expense-report.component.ts:108 | ExpenseReportsApi.getOne → GET /expense-reports/{id} (:181)
- [x] T-186 | action | New report: "Create" (disabled unless header valid) | src/app/pages/expense-reports/expense-report.component.ts:102 | ExpenseReportsApi.save → POST /expense-reports (:185)
- [x] T-187 | action | DRAFT: "Save" header | src/app/pages/expense-reports/expense-report.component.ts:90 | ExpenseReportsApi.save → PUT /expense-reports/{id}
- [x] T-188 | action | DRAFT: "Cancel report": confirm → status CANCELLED | src/app/pages/expense-reports/expense-report.component.ts:89 | ExpenseReportsApi.cancel → POST /expense-reports/{id}/cancel (:218)
- [x] T-189 | action | DRAFT: "Post": disabled without lines, with invalid header, or with lines missing a cost center; confirm; saves the header first; number `NF-YYYY-NNNN` allocated at posting | src/app/pages/expense-reports/expense-report.component.ts:91 | ExpenseReportsApi.postReport → POST /expense-reports/{id}/post (:206)
- [x] T-190 | action | POSTED: "Unpost": confirm → back to DRAFT | src/app/pages/expense-reports/expense-report.component.ts:95 | ExpenseReportsApi.unpost → POST /expense-reports/{id}/unpost (:210)
- [x] T-191 | dialog | POSTED: "Reimburse" dialog: date*, method BANK_TRANSFER / CASH, bank account* when transfer (auto-selected when only one) | src/app/pages/expense-reports/expense-report.component.ts:316 | ExpenseReportsApi.reimburse → POST /expense-reports/{id}/reimburse (:214)
- [x] T-192 | print | POSTED / REIMBURSED: "PDF": server PDF, file name `<number or note-de-frais>.pdf` | src/app/pages/expense-reports/expense-report.component.ts:549 | ExpenseReportsApi.pdf → GET /expense-reports/{id}/pdf (:222)
- [x] T-193 | columns | Lines table: date, category, description + dimension chips, vendor, reference, TTC, VAT code, VAT, cost center (`LEDGER_READ`; `*` when inherited from the report default), receipts button with count, edit / delete | src/app/pages/expense-reports/expense-report.component.ts:160 | —
- [x] T-194 | widget | Totals HT / VAT / TTC (from API totals, else computed from lines; HT = TTC − VAT) | src/app/services/domains/expense-reports.service.ts:130 | —
- [x] T-195 | action | "Add line" opens the line dialog | src/app/pages/expense-reports/expense-report.component.ts:152 | —
- [x] T-196 | dialog | Line dialog fields: date*, category*, description, vendor, reference, amount TTC*, VAT code, VAT included, cost center (required unless the report has a default), dimension fields; a NEW line then opens the receipts dialog | src/app/pages/expense-reports/expense-report.component.ts:246 | ExpenseReportsApi.saveLine → POST /expense-reports/{id}/lines or PUT /expense-reports/{id}/lines/{expenseId} (:195)
- [x] T-197 | action | Line "Delete": confirm | src/app/pages/expense-reports/expense-report.component.ts:196 | ExpenseReportsApi.removeLine → DELETE /expense-reports/{id}/lines/{expenseId} (:202)
- [x] T-198 | dialog | Receipts dialog per line: attachments, owner type `EXPENSE`, writable while the report is editable | src/app/pages/expense-reports/expense-report.component.ts:308 | Attachments (files API)
- [x] T-199 | widget | Report-level attachments, owner type `EXPENSE_REPORT`, writable unless CANCELLED | src/app/pages/expense-reports/expense-report.component.ts:221 | Attachments (files API)
- [x] T-200 | nav | Ledger entry links: `EXPENSE_REPORT` (posting) and `EXPENSE_REPORT_REIMB` (reimbursement) | src/app/pages/expense-reports/expense-report.component.ts:230 | —
- [x] T-201 | state | Status flow DRAFT → POSTED → REIMBURSED; CANCELLED only from DRAFT; the API layer accepts several alternative field names per value (tolerant normaliser) | src/app/services/domains/expense-reports.service.ts:110 | —
- [x] T-202 | api | `ExpenseReportsApi.remove` (DELETE /expense-reports/{id}) exists in the service but no UI calls it | src/app/services/domains/expense-reports.service.ts:189 | DELETE /expense-reports/{id}

## 16. Partner balances and statements — `/finance/receivables/balances`, `/finance/payables/balances`, statement pages

Route guard: `authGuard` + `authorityGuard('LEDGER_READ')`, route data `type` CUSTOMER / SUPPLIER (`src/app/app.routes.ts:36-39`). Nav: `src/app/nav.ts:71`, `:84`.

- [x] T-203 | export | "Export Excel": server XLSX; sends only type / from / to (IGNORES search and "only open"); file name `balance-clients-<from>-<to>.xlsx` or `balance-fournisseurs-<from>-<to>.xlsx` | src/app/pages/partner-balances/partner-balances.component.ts:193 | StatementsApi.partnerBalancesXlsx → GET /ledger/partners/balances.xlsx (src/app/services/domains/statements.service.ts:239)
- [x] T-204 | filter | Filters: from (default 1 January), to (default today), search (debounce 300 ms), "only open" checkbox (default on) | src/app/pages/partner-balances/partner-balances.component.ts:148 | StatementsApi.partnerBalances → GET /ledger/partners/balances (src/app/services/domains/statements.service.ts:236)
- [x] T-205 | columns | Table (two header rows): partner (button → statement page carrying from/to), opening, debit, credit, closing (red when < 0), advances, overdue (red when > 0), aging current / d30 / d60 / d90 / over90; totals row | src/app/pages/partner-balances/partner-balances.component.ts:57 | —
- [x] T-206 | widget | Server pagination, size 50, prev / next buttons | src/app/pages/partner-balances/partner-balances.component.ts:113 | —
- [x] T-207 | nav | Statement page: title = partner name, subtitle "kind · ICE · address", back link, reads `?from&to` | src/app/pages/partner-balances/partner-statement-page.component.ts:1 | —
- [x] T-208 | filter | Statement from / to date inputs | src/app/pages/partner-balances/partner-statement.component.ts:282 | StatementsApi.statement → GET /ledger/partners/{id}/statement?type&from&to (src/app/services/domains/statements.service.ts:244)
- [x] T-209 | print | "Download PDF": server PDF, file name `releve-<partner slug>-<from>-<to>.pdf` | src/app/pages/partner-balances/partner-statement.component.ts:300 | StatementsApi.statementPdf → GET /ledger/partners/{id}/statement.pdf (src/app/services/domains/statements.service.ts:247)
- [x] T-210 | widget | 4 summary tiles: opening balance, closing balance (+ "who owes whom" hint), open documents due (+ count), advances closing | src/app/pages/partner-balances/partner-statement.component.ts:38 | —
- [x] T-211 | columns | Statement lines: date, document (link to the source via `sourceRoute`), label, entry (link `/ledger?tab=entries&entry=<id>`), journal chip, debit, credit, running balance; opening and closing rows | src/app/pages/partner-balances/partner-statement.component.ts:70 | —
- [x] T-212 | columns | Open documents: document link, date, due date, total, due, aging badge; aging totals badges (bucket from days overdue, `src/app/services/domains/statements.service.ts:314`) | src/app/pages/partner-balances/partner-statement.component.ts:134 | —
- [x] T-213 | columns | Advances table: date, document (link to the ledger entry), label, debit, credit, balance | src/app/pages/partner-balances/partner-statement.component.ts:177 | —
- [x] T-214 | widget | Same statement embedded in the customer card with a heading, only with `LEDGER_READ` and an existing partner | src/app/pages/customer-card.component.ts:351 | —

## 17. Inventory — `/inventory`

Route `inventory` (`src/app/app.routes.ts:29`), `authGuard` only. Tabs via `?tab=`: `stock` (default), `products`, `movements`, `value` (`src/app/pages/inventory.component.ts:381-384`; nav `src/app/nav.ts:122-126`). Authorities: stock moves need `PURCHASE_ORDERS_WRITE` (:426); product create/edit needs `PARTNERS_WRITE` or `DEALS_WRITE` (:430); product group field needs `LEDGER_READ`.

- [x] T-215 | state | Initial load: products, warehouses, levels, valuation; movements loaded for the selected product | src/app/pages/inventory.component.ts:462 | InventoryApi.products → GET /products?size=1000&sort=name; warehouses → GET /stock/warehouses; levels → GET /stock/levels; valuation → GET /stock/valuation (src/app/services/domains/inventory.service.ts:85)
- [x] T-216 | widget | KPIs: stock value at cost (MAD, 0 decimals), units (hint: tracked products count), low-stock count | src/app/pages/inventory.component.ts:63 | —
- [x] T-217 | nav | Tab bar stock / products / movements / value synced with `?tab=` | src/app/pages/inventory.component.ts:74 | —
- [x] T-218 | action | Header "Receive" (`PURCHASE_ORDERS_WRITE`) | src/app/pages/inventory.component.ts:50 | —
- [x] T-219 | action | Header "Issue" (`PURCHASE_ORDERS_WRITE`) | src/app/pages/inventory.component.ts:51 | —
- [x] T-220 | action | Header "Transfer" (`PURCHASE_ORDERS_WRITE`) | src/app/pages/inventory.component.ts:52 | —
- [x] T-221 | action | Header "Inventory count" (`PURCHASE_ORDERS_WRITE`) | src/app/pages/inventory.component.ts:53 | —
- [x] T-222 | action | Header "New product" (`PARTNERS_WRITE` or `DEALS_WRITE`) | src/app/pages/inventory.component.ts:56 | —

### 17a. Stock tab (`?tab=stock`)

- [x] T-223 | filter | Warehouse select (all warehouses), search by name / SKU, "low only" switch — all client-side | src/app/pages/inventory.component.ts:82 | —
- [x] T-224 | columns | Table: product (+ "sku · category"), warehouse, on hand (red when < 0; "Low" badge), reorder at, value, actions; empty state | src/app/pages/inventory.component.ts:95 | —
- [x] T-225 | action | Row "History" → switches to the movements tab filtered on that product | src/app/pages/inventory.component.ts:115 | —

### 17b. Products tab (`?tab=products`)

- [x] T-226 | columns | Table: product, category, price, cost, VAT (code label or percent), stock badge Tracked / Not tracked, actions; empty state | src/app/pages/inventory.component.ts:131 | —
- [x] T-227 | action | Row "Edit" (`PARTNERS_WRITE` or `DEALS_WRITE`) | src/app/pages/inventory.component.ts:153 | —
- [x] T-228 | dialog | Product dialog fields: name* (max 255), SKU* (max 64), category (max 100), price*, cost, VAT code (default option "from group: <code>"), reorder level (disabled unless tracked), product group (`LEDGER_READ`), "track stock" switch | src/app/pages/inventory.component.ts:239 | —
- [x] T-229 | action | Product "Save": disabled without name, SKU or price; sends `taxRate` synced to the VAT code and `isActive: true` | src/app/pages/inventory.component.ts:491 | InventoryApi.saveProduct → POST /products or PATCH /products/{id} (src/app/services/domains/inventory.service.ts:89)
- [x] T-230 | state | ABSENT in source: no delete / deactivate product action, no product import or export | src/app/pages/inventory.component.ts:131 | —

### 17c. Movements tab (`?tab=movements`)

- [x] T-231 | filter | Product select (all products) | src/app/pages/inventory.component.ts:168 | InventoryApi.movements → GET /stock/movements (page 0, size 50) (src/app/services/domains/inventory.service.ts:117)
- [x] T-232 | columns | Table: date-time, product, type badge (RECEIPT / ISSUE / TRANSFER_IN / TRANSFER_OUT / ADJUSTMENT), warehouse, signed qty, balance, reference / note; empty state; NO paging UI (first 50 only) | src/app/pages/inventory.component.ts:175 | —

### 17d. Value tab (`?tab=value`)

- [x] T-233 | columns | Two tables "by warehouse" and "by category": label (`uncategorised` fallback), units, value; explanatory note below | src/app/pages/inventory.component.ts:207 | InventoryApi.valuation → GET /stock/valuation

### 17e. Stock dialogs

- [x] T-234 | dialog | Move dialog (receive / issue / transfer): product (tracked products only; info alert when none), warehouse (or "from"), "to" (transfer), qty (> 0), unit cost (receive only; placeholder = product cost), note (max 2000); transfer needs 2 warehouses, else hint with link → `/settings/stock` | src/app/pages/inventory.component.ts:288 | —
- [x] T-235 | action | Move "Save" — receive | src/app/pages/inventory.component.ts:527 | InventoryApi.receive → POST /stock/receipts (src/app/services/domains/inventory.service.ts:125)
- [x] T-236 | action | Move "Save" — issue | src/app/pages/inventory.component.ts:530 | InventoryApi.issue → POST /stock/issues (:129)
- [x] T-237 | action | Move "Save" — transfer (disabled when "to" is empty or equals "from") | src/app/pages/inventory.component.ts:525 | InventoryApi.transfer → POST /stock/transfers (:133)
- [x] T-238 | dialog | Count dialog: warehouse select (reloads levels for it), table product / on books / counted (editable), "N changes" counter | src/app/pages/inventory.component.ts:336 | InventoryApi.levels → GET /stock/levels?warehouseId (:111)
- [x] T-239 | action | "Save count": sends `{warehouseId, lines}`; toast with the number of adjusted lines | src/app/pages/inventory.component.ts:562 | InventoryApi.count → POST /stock/counts (:137)

## 18. Settings — Stock (`/settings/stock`)

Route child `stock` (`src/app/app.routes.ts:69`), no extra guard; tab always visible in the settings shell (`src/app/pages/settings-shell.component.ts:51`). Edit = `ADMIN_ACCESS` (`src/app/pages/settings-stock.component.ts:149`).

- [x] T-240 | form | Stock rules: issue trigger radio INVOICE_SENT / DEAL_WON / MANUAL; "receive on delivery" switch; "Save" | src/app/pages/settings-stock.component.ts:56 | InventoryApi.settings → GET /stock/settings; saveSettings → PUT /stock/settings (src/app/services/domains/inventory.service.ts:93)
- [x] T-241 | columns | Warehouses table: name (+ address), code, badges default / archived, actions | src/app/pages/settings-stock.component.ts:72 | InventoryApi.warehouses → GET /stock/warehouses
- [x] T-242 | action | "Make default" | src/app/pages/settings-stock.component.ts:93 | InventoryApi.saveWarehouse → PUT /stock/warehouses/{id}
- [x] T-243 | action | "Archive" / "Restore" (toggles `isActive`) | src/app/pages/settings-stock.component.ts:97 | PUT /stock/warehouses/{id}
- [x] T-244 | dialog | Add / Edit warehouse: name* (max 120), code (max 30), address; Save disabled without name | src/app/pages/settings-stock.component.ts:115 | InventoryApi.saveWarehouse → POST /stock/warehouses or PUT /stock/warehouses/{id} (:105)

## 19. Settings — Invoice template (`/settings/invoice-template`)

Route child (`src/app/app.routes.ts:70`), tab always visible (`src/app/pages/settings-shell.component.ts:47`). Edit = `INVOICES_WRITE` (`src/app/pages/settings-invoice-template.component.ts:243`).

- [x] T-245 | form | Company: legal name, capital, address, phone, email, website | src/app/pages/settings-invoice-template.component.ts:55 | PayablesApi.template → GET /invoice-template (src/app/services/domains/payables.service.ts:87)
- [x] T-246 | form | Legal identifiers: ICE (validated as 15 digits), IF, RC, patente, CNSS | src/app/pages/settings-invoice-template.component.ts:55 | —
- [x] T-247 | form | Payment: bank name, RIB (validated: 24–30 digits/spaces), payment terms text | src/app/pages/settings-invoice-template.component.ts:55 | —
- [x] T-248 | form | Look: logo upload (PNG / JPEG), "Remove logo", accent colour, footer (max 2000) | src/app/pages/settings-invoice-template.component.ts:133 | PayablesApi.uploadLogo → POST /files (multipart, owner type ORGANIZATION) (src/app/services/domains/payables.service.ts:108)
- [x] T-249 | action | "Save" (disabled when ICE or RIB invalid) | src/app/pages/settings-invoice-template.component.ts:156 | PayablesApi.saveTemplate → PUT /invoice-template (:91)
- [x] T-250 | form | Per-brand overrides: logo, remove logo, footer; "Save brand" | src/app/pages/settings-invoice-template.component.ts:195 | PayablesApi.saveBrandStyle → PUT /invoice-template/brands/{id} (:95)
- [x] T-251 | print | "Preview" (global and per brand): SAVES FIRST, then opens the server-rendered PDF in a new tab | src/app/pages/settings-invoice-template.component.ts:328 | PayablesApi.preview → GET /invoice-template/preview?brandId (:99)

## 20. Settings — Payments (`/settings/payments`)

Route child (`src/app/app.routes.ts:67`), tab always visible (`src/app/pages/settings-shell.component.ts:55`). Edit = `ADMIN_ACCESS` (`src/app/pages/settings-payments.component.ts:72`).

- [x] T-252 | form | Provider radio NONE / MOCK / STRIPE (availability of each comes from the server), "include pay link in emails" switch, "Save" | src/app/pages/settings-payments.component.ts:52 | PaymentsApi.settings → GET /payment-settings; saveSettings → PUT /payment-settings (src/app/services/domains/payments.service.ts:45)

## 21. Settings — Billing / automatic reminders (`/settings/billing`)

Route child (`src/app/app.routes.ts:66`), tab always visible (`src/app/pages/settings-shell.component.ts:43`). Edit = `INVOICES_WRITE` (`src/app/pages/settings-billing.component.ts:114`).

- [x] T-253 | form | Reminder policy: enable switch; offset-day chips (presets −7, −3, 0, 1, 3, 7, 15, 30) + custom offset (−30…365) with "Add"; message (max 2000) | src/app/pages/settings-billing.component.ts:30 | InvoiceRemindersApi.policy → GET /invoice-reminders/policy (src/app/services/domains/invoice-reminders.service.ts:23)
- [x] T-254 | action | "Save" (disabled with zero offsets) | src/app/pages/settings-billing.component.ts:74 | InvoiceRemindersApi.savePolicy → PUT /invoice-reminders/policy (:27)
- [x] T-255 | action | "Run now": shows the result (sent / overdue / skipped) | src/app/pages/settings-billing.component.ts:71 | InvoiceRemindersApi.runNow → POST /invoice-reminders/run (:31)

## 22. Public pay page — `/pay/:token`

Route `pay/:token` (`src/app/app.routes.ts:12`), PUBLIC (no guard, no shell).

- [x] T-256 | state | States: loading, not found, already paid, confirming (when `?status=success`: polls every 2 s, up to 10 times), cancelled, open | src/app/pages/pay.component.ts:174 | PaymentsApi.publicInvoice → GET /public/pay/{token} (src/app/services/domains/payments.service.ts:68)
- [x] T-257 | widget | Invoice summary: seller logo (`/files/public/{id}`), accent colour, amount due IN THE INVOICE'S CURRENCY (only place the API currency is used; dates fr-FR), due date, "already paid" line, lines + total | src/app/pages/pay.component.ts:60 | —
- [x] T-258 | action | "Pay by card": creates a checkout session and redirects to the provider (or stays in-app when the URL is same-origin) | src/app/pages/pay.component.ts:194 | PaymentsApi.checkout → POST /public/pay/{token}/checkout (:72)
- [x] T-259 | action | Mock provider: `?mock=<session>` shows a test card form; "Pay (test)" completes the payment | src/app/pages/pay.component.ts:216 | PaymentsApi.completeTestPayment → POST /public/pay/{token}/mock-complete (:76)
- [x] T-260 | print | "Download PDF" link → server PDF at `/public/pay/{token}/pdf` | src/app/pages/pay.component.ts:60 | GET /public/pay/{token}/pdf

---

## Document-type matrix (create / edit / status / convert / PDF / send)

| Type | Create | Edit | Status changes | Convert | PDF | Send |
|---|---|---|---|---|---|---|
| Quote (Proposal) | T-122..124 | T-116 | Draft→Sent (T-127), Sent→Confirmed (T-129) | → Customer + Deal (T-131) | server (T-115) | status flip only (T-127) |
| Purchase order | T-143..147 | none (T-153) | Draft/Sent on create, Delivered (T-141), Invoiced (T-150), delivery date (T-148) | → supplier bill (T-150) | server (T-137) | flag only (T-146) |
| Customer invoice | T-051..065; from delivery note (T-175); recurring (T-160) | none (T-041) | Draft/Sent on create, Mark Paid (T-049), Credited via credit note | → credit note (T-075) | server (T-042) | "Save & Send" (T-062), pay link (T-066..071), reminders (T-081, T-253..255) |
| Supplier bill | T-051..065 (type Vendor); from PO (T-150); recurring (T-160) | none | Mark Paid (T-049), schedule (T-072) | → credit note (T-075), → fixed asset (T-048) | server (T-042) | none |
| Advance invoice | T-099..103 | none | via generic invoice row | deducted on invoice (T-059, T-175) | server (T-042) | none |
| Credit note | T-073..075 | none | none | — | server (T-042) | none |
| Delivery note | T-165, T-170, T-178 | DRAFT only (T-171) | DRAFT→DELIVERED (T-173)→INVOICED (T-175) | → draft invoice (T-175) | server (T-174) | none |
| Expense report | T-186 | DRAFT only (T-187, T-196) | post / unpost / reimburse / cancel (T-188..191) | — | server (T-192) | none |

---

## Surprises / risks

1. **Quotes and purchase orders are not under /finance.** They live in `sales.component.ts` (3,814 lines) as "Proposals" and "Purchase Orders" tabs; the PO creation modal is duplicated in `deal-detail.component.ts` (without line descriptions) and goes through a different code path (`state.addPurchaseOrder` vs `PurchaseOrdersService`).
2. **Sales tabs have no URL state.** `/sales` tabs are an internal signal; there is no deep link to proposals or POs, unlike `/finance?tab=` and `/inventory?tab=`.
3. **Finance page is two-sided.** Only one side's tabs (receivables or payables) are rendered depending on the active tab; two tab-bar entries are links to other routes (`/finance/recurring`, `/finance/expense-reports`).
4. **Query-param modes:** `/finance?tab=Customer|Vendor|Recovery|Aging|Expenses|SupplierAging`; `/finance/recurring?tab=VENDOR` (the ONLY way to reach recurring supplier bills — no in-page switch); `/inventory?tab=stock|products|movements|value`; `/finance/delivery-notes?note=<id>`; `/finance/expense-reports/new`; statement pages `?from&to`; `/ledger?tab=entries&entry=<id>`; `/pay/:token?status=success` and `?mock=<session>`.
5. **Missing guards:** `/finance`, `/finance/recurring`, `/inventory`, `/sales` and the settings children have `authGuard` only; everything else is in-template. Delete on invoices is shown on `canDeleteRecords` but executed on `INVOICES_DELETE`; PO delete is shown on `canDeleteRecords` with no authority check at all.
6. **Odd authority mapping:** manual stock moves are gated by `PURCHASE_ORDERS_WRITE`; product create/edit by `PARTNERS_WRITE` or `DEALS_WRITE`; delivery-note writes by `INVOICES_CREATE`; expense-report writes by `PAYMENTS_CREATE`.
7. **No invoice edit, no invoice detail view, no list search/sort/filter.** Invoices are create-only; corrections go through credit notes.
8. **"Mark Paid" records a payment** (`POST /payments`, method BANK_TRANSFER, dated today, for the open balance) rather than changing status; status is patched only when nothing is due or there is no partner.
9. **Delete "undo" is local only** (invoices, PO create/status toasts): the server change is not reverted.
10. **`billingAddress` is collected in the invoice modal but never sent.**
11. **"Send" is mostly fake.** Proposal "Send to Prospect" collects channels and recipients then only sets status Sent. PO "Send PO via Email" only sets status Sent + `sentVia`. Invoice "Save & Send" sets status SENT (any real sending is server-side).
12. **Conversions:** proposal → customer + customer card + deal (client-orchestrated, several calls, proposal removed from the local list only); deal → PO (lines at 70% of sale price, hard-coded); PO → supplier bill (server, PO marked Invoiced locally); delivery note → draft invoice (server, advances deducted); invoice → credit note (full or selected lines); advance invoice → deduction on a later invoice; vendor bill → fixed asset.
13. **Numbering:** invoice / credit note / advance numbers are server-allocated (list falls back to `#id8`); delivery note number allocated at delivery; expense report `NF-YYYY-NNNN` at posting; PO `orderNumber` from the server; BUT deal `ORD-`/`DL-` numbers on proposal conversion are generated client-side with `Math.random`.
14. **VAT rules:** client computes VAT per line with the determination order in T-017 for display and totals, but sends `vatCode`/`vatRate` only for manual lines or when the posting setup is readable (`LEDGER_READ`); otherwise the server decides — totals on screen may differ from the stored invoice. Proposal totals carry NO VAT; PO amount is `total` = subtotal + flat 20%. Expense VAT is derived from TTC (amount × r / (1 + r)).
15. **Multi-currency: effectively none.** Every screen hard-codes `fr-MA` + `MAD` regardless of UI language; only the public pay page uses the invoice's currency. Deals are created with `currency: 'MAD'`.
16. **Date formats are inconsistent:** raw ISO in the invoice list, dd/mm/yyyy in expenses and statements, UI-language long dates in aging and recurring, fr-FR in inventory movements and the pay page.
17. **Bulk actions:** only one — bulk reminder send in Recovery (checkbox selection). No bulk pay, delete or export on invoices.
18. **Import / export:** no CSV or XLSX import anywhere in scope. Only export is the server-generated partner-balances XLSX, which ignores the search and "only open" filters shown on screen. `csvCell` exists as a shared helper but no in-scope screen exports CSV.
19. **PDFs are all server-side blobs** (invoice, proposal, PO, delivery note, expense report, partner statement, template preview, public pay PDF); there is no client-side PDF or print stylesheet. Template preview saves the form before rendering.
20. **Recovery reminders vs reminder policy:** the manual Recovery message hard-codes a company name and `{{amount}}`/`{{due_date}}` placeholders (default language Arabic) and is separate from the automatic policy in Settings → Billing.
21. **Proposal confirmation proof** is stored as a base64 data URL inside the proposal record (not through the files API).
22. **Advances are ticked by default** in the invoice modal's "Deduct advances" list; advance payments are applied separately from the customer card.
23. **Inventory limits:** movements list shows the first 50 rows with no paging; products are loaded with `size=1000`; no product delete/deactivate; stock filters are client-side.
24. **Dead / unused code:** `app-partner-ledger` is never rendered; `ExpenseReportsApi.remove` is never called; delivery-note status CANCELLED has no UI action; PO status Confirmed is never set by the UI.
25. **Hard-coded defaults to preserve or consciously drop:** partner city fallback `Casablanca`, partner name fallback `Unknown`, payment terms "30 Days Net", sales region "Casablanca-Settat / Maroc", WhatsApp phone prefix `212`.
