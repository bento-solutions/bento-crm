import type { ExpenseReportStatus } from '../../services/domains/expense-reports.service';

/** The status chip's tone, used as `<span class="chip" [class]="expenseReportBadge(r.status)">` (same cases as bento-crm's badge). */
export function expenseReportBadge(s: ExpenseReportStatus | string | null | undefined): string {
  switch (s) {
    case 'POSTED': return 'chip-axis';
    case 'REIMBURSED': return 'chip-pos';
    case 'CANCELLED': return 'chip-neutral';
    default: return 'chip-neutral text-conf-mid';
  }
}

/** A period as "01/10/2026 – 31/10/2026", or one end, or a dash. */
export function periodText(from: string | null | undefined, to: string | null | undefined, fmt: (iso: string) => string): string {
  if (from && to) return `${fmt(from)} – ${fmt(to)}`;
  if (from) return fmt(from);
  if (to) return fmt(to);
  return '—';
}

/**
 * The expense categories offered until the API's own list arrives. Same list as DEFAULT_CATEGORIES of
 * bento-crm's finance-expenses.component, kept here so the report page does not depend on that page.
 */
export const DEFAULT_EXPENSE_CATEGORIES = ['TRAVEL', 'FUEL', 'MEALS', 'OFFICE', 'RENT', 'UTILITIES', 'TELECOM', 'SOFTWARE',
  'MARKETING', 'FEES', 'SALARIES', 'TAXES', 'OTHER'];
