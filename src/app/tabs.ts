/** The nine parent modules of the top bar and the sub-tab pills under each. Routes and authorities are bento-crm's. */
export interface SubPill {
  key: string;
  /** Translation key of the pill label. */
  label: string;
  route: string;
  /** ?tab= value that selects this pill; omitted for a page without tabs. */
  tab?: string;
  /** Other ?tab= values of the same route that also light this pill. */
  alsoTabs?: string[];
  /** This pill is the route's default (no ?tab=). */
  defaultTab?: boolean;
  /** Other route prefixes that belong to this pill (detail pages). */
  alsoRoutes?: string[];
  authority?: string | string[];
  /** Role permission flag the user must hold (same flag as the route guard). */
  permission?: 'canManageUsers' | 'canManageTeams';
  /** A live count shown in the pill when above zero (bento-crm's nav badge). */
  badge?: 'inboxUnread';
}

export type MainKey = 'overview' | 'crm' | 'work' | 'receivables' | 'payables' | 'cash' | 'gl' | 'inventory' | 'hr';

export interface MainTab {
  key: MainKey;
  label: string;
  pills: SubPill[];
}

/** Parent modules open as tabs in the top bar, like a browser's: any number, opened with "+", closed with "×". */
export const MAX_VISIBLE_MAIN = 9;
/** Open until the user arranges their own tabs. */
export const DEFAULT_VISIBLE_MAIN: MainKey[] = ['overview', 'crm', 'receivables', 'payables', 'gl'];

/**
 * Each parent holds exactly the entries of its module in bento-crm's sidebar (nav.ts), in the same order,
 * plus what the user moved in: Analytics, Inbox and Documents under CRM, Cash plan and Payments under
 * Cash and Bank, and the HR module. A page's own tab bar is hidden where these pills replace it.
 */
export const MAIN_TABS: MainTab[] = [
  {
    key: 'overview', label: 'nx.tab.overview',
    pills: [
      { key: 'dashboard', label: 'nx.pill.dashboard', route: '/', defaultTab: true, tab: 'dashboard' },
      { key: 'day', label: 'nx.pill.myDay', route: '/', tab: 'day' },
      { key: 'assistant', label: 'nx.pill.assistant', route: '/', tab: 'assistant' },
      { key: 'alerts', label: 'nx.pill.alerts', route: '/', tab: 'alerts' },
    ],
  },
  {
    key: 'crm', label: 'nx.tab.crm',
    pills: [
      { key: 'pipeline', label: 'nx.msc.nav.sales_pipeline', route: '/sales', alsoRoutes: ['/sales/'] },
      { key: 'leads', label: 'nx.msc.nav.leads_prospects', route: '/partners', tab: 'Lead', defaultTab: true, alsoTabs: ['Prospect'], alsoRoutes: ['/partners/lead/'] },
      { key: 'groups', label: 'nx.msc.nav.partner_groups', route: '/groups' },
      { key: 'marketing', label: 'nx.msc.nav.marketing', route: '/marketing', alsoRoutes: ['/campaigns/'] },
      { key: 'tickets', label: 'nx.msc.nav.tickets', route: '/tickets', alsoRoutes: ['/tickets/'] },
      { key: 'inbox', label: 'nx.msc.nav.inbox', route: '/inbox', authority: 'WHATSAPP_READ', badge: 'inboxUnread' },
      { key: 'documents', label: 'nx.msc.nav.documents', route: '/drive', authority: 'FILES_READ' },
      { key: 'planner', label: 'nx.pill.planner', route: '/analytics', defaultTab: true, tab: 'planner' },
      { key: 'salesPerformance', label: 'nx.pill.salesPerformance', route: '/analytics', tab: 'sales' },
      { key: 'c360', label: 'nx.pill.customers360', route: '/analytics', tab: 'customers360' },
    ],
  },
  {
    key: 'work', label: 'nx.tab.work',
    pills: [
      { key: 'tasks', label: 'nx.msc.nav.tasks', route: '/tasks' },
      { key: 'missions', label: 'nx.msc.nav.missions', route: '/missions', authority: 'PARTNERS_READ' },
      { key: 'calendar', label: 'nx.cal.title', route: '/calendar', authority: 'CALENDAR_READ' },
      { key: 'checklists', label: 'nx.msc.nav.document_checklists', route: '/checklists', authority: 'PARTNERS_READ' },
      { key: 'automation', label: 'nx.msc.nav.automation', route: '/automation' },
      { key: 'import', label: 'nx.dimp.title', route: '/import', authority: 'DATA_IMPORT' },
    ],
  },
  {
    key: 'receivables', label: 'nx.tab.receivables',
    pills: [
      { key: 'partners', label: 'nx.msc.nav.partners', route: '/partners', tab: 'Customer', alsoRoutes: ['/partners/'] },
      { key: 'groups', label: 'nx.msc.nav.partner_groups', route: '/groups' },
      { key: 'invoices', label: 'nx.msc.nav.customer_invoices', route: '/finance', tab: 'Customer', defaultTab: true },
      { key: 'delivery', label: 'nx.msc.nav.delivery_slips', route: '/finance/delivery-notes', authority: 'INVOICES_READ' },
      { key: 'recurring', label: 'nx.msc.nav.recurring_invoices', route: '/finance/recurring', tab: 'CUSTOMER', defaultTab: true },
      { key: 'recovery', label: 'nx.msc.nav.recovery', route: '/finance', tab: 'Recovery' },
      { key: 'aging', label: 'nx.msc.nav.customer_aging', route: '/finance', tab: 'Aging' },
      { key: 'balances', label: 'nx.msc.nav.customer_balances', route: '/receivables/balances', alsoRoutes: ['/receivables/'], authority: 'LEDGER_READ' },
    ],
  },
  {
    key: 'payables', label: 'nx.tab.payables',
    pills: [
      { key: 'suppliers', label: 'nx.msc.nav.suppliers', route: '/partners', tab: 'Vendor' },
      { key: 'bills', label: 'nx.msc.nav.supplier_bills', route: '/finance', tab: 'Vendor' },
      { key: 'recurringBills', label: 'nx.msc.nav.recurring_bills', route: '/finance/recurring', tab: 'VENDOR' },
      { key: 'expenses', label: 'nx.msc.nav.expenses', route: '/finance', tab: 'Expenses', authority: 'PAYMENTS_READ' },
      { key: 'expenseReports', label: 'nx.msc.nav.expense_reports', route: '/finance/expense-reports', authority: 'PAYMENTS_READ' },
      { key: 'aging', label: 'nx.msc.nav.supplier_aging', route: '/finance', tab: 'SupplierAging' },
      { key: 'balances', label: 'nx.msc.nav.supplier_balances', route: '/payables/balances', alsoRoutes: ['/payables/'], authority: 'LEDGER_READ' },
      { key: 'documentsInbox', label: 'nx.msc.nav.documents_inbox', route: '/inbox-documents', authority: ['INVOICES_READ', 'PAYMENTS_READ'] },
    ],
  },
  {
    key: 'cash', label: 'nx.tab.cash',
    pills: [
      { key: 'position', label: 'nx.msc.nav.cash_position', route: '/bank', tab: 'cash', defaultTab: true, authority: 'PAYMENTS_READ' },
      { key: 'transactions', label: 'nx.msc.nav.bank_transactions', route: '/bank', tab: 'transactions', authority: 'PAYMENTS_READ' },
      { key: 'journal', label: 'nx.msc.nav.bank_journal', route: '/bank', tab: 'journal', authority: 'PAYMENTS_READ' },
      { key: 'register', label: 'nx.msc.nav.cash_register', route: '/bank', tab: 'register', authority: 'PAYMENTS_READ' },
      { key: 'accounts', label: 'nx.msc.nav.bank_accounts', route: '/bank', tab: 'accounts', authority: 'PAYMENTS_READ' },
      { key: 'rules', label: 'nx.msc.nav.matching_rules', route: '/bank', tab: 'rules', authority: 'PAYMENTS_READ' },
      { key: 'payments', label: 'nx.pill.payments', route: '/finance', tab: 'Payments', authority: 'PAYMENTS_READ' },
      { key: 'cashPlan', label: 'nx.pill.cashPlan', route: '/cash-plan', authority: 'PAYMENTS_READ' },
    ],
  },
  {
    key: 'gl', label: 'nx.tab.gl',
    pills: [
      { key: 'accounts', label: 'nx.msc.nav.chart_of_accounts', route: '/ledger', tab: 'accounts', defaultTab: true, authority: 'LEDGER_READ' },
      { key: 'entries', label: 'nx.msc.nav.journal_entries', route: '/ledger', tab: 'entries', authority: 'LEDGER_READ' },
      { key: 'ledger', label: 'nx.msc.nav.general_ledger', route: '/ledger', tab: 'ledger', authority: 'LEDGER_READ' },
      { key: 'trial', label: 'nx.msc.nav.trial_balance', route: '/ledger', tab: 'trial', authority: 'LEDGER_READ' },
      { key: 'statements', label: 'nx.msc.nav.financial_statements', route: '/ledger', tab: 'statements', authority: 'LEDGER_READ' },
      { key: 'costCenters', label: 'nx.msc.nav.cost_centers', route: '/ledger', tab: 'cost-centers', authority: 'LEDGER_READ' },
      { key: 'setup', label: 'nx.msc.nav.posting_setup', route: '/ledger', tab: 'setup', authority: 'LEDGER_READ' },
      { key: 'closing', label: 'nx.msc.nav.closing', route: '/ledger', tab: 'closing', authority: 'LEDGER_READ' },
      { key: 'vat', label: 'nx.msc.nav.vat', route: '/ledger', tab: 'vat', authority: 'LEDGER_READ' },
      { key: 'cutoff', label: 'nx.msc.nav.cut_off', route: '/ledger', tab: 'cutoff', authority: 'LEDGER_READ' },
      { key: 'assets', label: 'nx.msc.nav.fixed_assets', route: '/assets', authority: 'LEDGER_READ' },
      { key: 'tax', label: 'nx.msc.nav.tax_calendar', route: '/tax-calendar', authority: ['INVOICES_READ', 'PAYMENTS_READ'] },
    ],
  },
  {
    key: 'inventory', label: 'nx.tab.inventory',
    pills: [
      { key: 'stock', label: 'nx.msc.nav.stock_levels', route: '/inventory', tab: 'stock', defaultTab: true },
      { key: 'catalogue', label: 'nx.msc.nav.catalogue', route: '/inventory', tab: 'products' },
      { key: 'movements', label: 'nx.msc.nav.stock_movements', route: '/inventory', tab: 'movements' },
      { key: 'value', label: 'nx.msc.nav.stock_value', route: '/inventory', tab: 'value' },
      { key: 'warehouses', label: 'nx.msc.nav.warehouses', route: '/settings/stock' },
    ],
  },
  {
    key: 'hr', label: 'nx.tab.hr',
    pills: [
      { key: 'employees', label: 'nx.pr.tab.employees', route: '/payroll', tab: 'employees', defaultTab: true, authority: ['HR_READ', 'PAYROLL_READ'] },
      { key: 'runs', label: 'nx.pr.tab.runs', route: '/payroll', tab: 'runs', authority: 'PAYROLL_READ' },
      { key: 'hierarchies', label: 'nx.pr.tab.hierarchies', route: '/payroll', tab: 'hierarchies', authority: 'HR_READ' },
      { key: 'hr', label: 'nx.pr.tab.hr', route: '/payroll', tab: 'hr', authority: 'HR_READ' },
      { key: 'pointage', label: 'nx.pr.tab.pointage', route: '/payroll', tab: 'pointage', authority: 'SELF_SERVICE' },
      { key: 'validation', label: 'nx.pr.tab.validation', route: '/payroll', tab: 'validation', authority: 'TEAM_MANAGER' },
      { key: 'declarations', label: 'nx.pr.tab.declarations', route: '/payroll', tab: 'declarations', authority: 'PAYROLL_READ' },
      { key: 'recruitment', label: 'nx.pr.tab.recruitment', route: '/payroll', tab: 'recruitment', authority: ['HR_READ', 'HIRING_MANAGER'] },
      { key: 'compliance', label: 'nx.pr.tab.compliance', route: '/payroll', tab: 'compliance', authority: ['HR_READ', 'PAYROLL_READ'] },
    ],
  },
];

/** Settings sections, opened from the avatar; shown as the pill row on /settings pages. */
export const SETTINGS_PILLS: SubPill[] = [
  { key: 'organization', label: 'nx.set.organization', route: '/settings/organization' },
  { key: 'users', label: 'nx.set.users', route: '/settings/users', alsoRoutes: ['/settings/users/'], permission: 'canManageUsers' },
  { key: 'teams', label: 'nx.set.teams', route: '/settings/teams', permission: 'canManageTeams' },
  { key: 'groups', label: 'nx.set.groups', route: '/settings/groups' },
  { key: 'whatsapp', label: 'nx.set.whatsapp', route: '/settings/whatsapp', authority: 'WHATSAPP_ADMIN' },
  { key: 'billing', label: 'nx.set.billing', route: '/settings/billing' },
  { key: 'payments', label: 'nx.set.payments', route: '/settings/payments' },
  { key: 'inboxes', label: 'nx.set.inboxes', route: '/settings/inboxes', authority: ['INVOICES_READ', 'PAYMENTS_READ', 'ADMIN_ACCESS'] },
  { key: 'stock', label: 'nx.set.stock', route: '/settings/stock' },
  { key: 'invoiceTemplate', label: 'nx.set.invoiceTemplate', route: '/settings/invoice-template' },
  { key: 'access', label: 'nx.set.access', route: '/settings/access', authority: 'ACCESS_MANAGE' },
  { key: 'apiTokens', label: 'nx.set.apiTokens', route: '/settings/api-tokens', authority: 'API_TOKENS_MANAGE' },
  { key: 'claudeAssistant', label: 'nx.set.claudeAssistant', route: '/settings/claude-assistant' },
  { key: 'brands', label: 'nx.set.brands', route: '/settings/brands', authority: 'PARTNERS_WRITE' },
  { key: 'categories', label: 'nx.set.categories', route: '/settings/categories', authority: ['TICKETS_WRITE', 'TASKS_WRITE'] },
];

/** Does this pill own the given path and ?tab= ? */
export function pillMatches(p: SubPill, path: string, tab: string | null): boolean {
  if (path === p.route) {
    if (!p.tab) return true;
    return tab === p.tab || (!!tab && !!p.alsoTabs?.includes(tab)) || (!tab && !!p.defaultTab);
  }
  // A detail page under one of the pill's prefixes; the longest prefix wins in TabsService.
  return !!p.alsoRoutes?.some(r => path.startsWith(r));
}

/** Length of the best route match, so '/partners/lead/1' prefers Leads over Customers. */
export function pillScore(p: SubPill, path: string, tab: string | null): number {
  if (!pillMatches(p, path, tab)) return 0;
  if (path === p.route) return 1000;
  return Math.max(...(p.alsoRoutes ?? []).filter(r => path.startsWith(r)).map(r => r.length));
}
