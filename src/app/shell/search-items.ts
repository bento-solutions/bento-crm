/** Search palette catalogue, carried over unchanged from bento-crm's app.ts (labels included). */
export interface SearchItem {
  mainMenu: string;
  mainIcon: string;
  mainRoute: string;
  submenu?: string;
  subIcon?: string;
  tab?: string;
  action: string;
  keywords: string;
}

/** Unified shape every command-palette row renders as, whatever it came from. */
export interface SearchResult {
  kind: 'page' | 'deal' | 'partner' | 'lead' | 'ticket' | 'invoice' | 'action';
  groupLabel: string;
  icon: string;
  breadcrumb: string;
  title: string;
  description: string;
  route?: string;
  tab?: string;
  entityId?: string;
  actionId?: string;
}
export interface QuickAction {
  actionId: string;
  label: string;
  icon: string;
  description: string;
  route: string;
  tab?: string;
  keywords: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { actionId: 'new-deal', label: 'New deal', icon: 'add_circle', description: 'Create a new deal in the sales pipeline', route: '/sales', tab: 'deals', keywords: 'new deal create sale opportunity' },
  { actionId: 'log-call', label: 'Log call', icon: 'call', description: 'Log a call against your most recent deal', route: '/sales', tab: 'deals', keywords: 'log call phone activity' },
  { actionId: 'new-ticket', label: 'New ticket', icon: 'confirmation_number', description: 'Open a new support ticket', route: '/tickets', keywords: 'new ticket support request' },
  { actionId: 'new-partner', label: 'New partner', icon: 'person_add', description: 'Add a new customer, prospect, or vendor', route: '/partners', tab: 'Customer', keywords: 'new partner customer prospect vendor add' },
];

export const SEARCH_ITEMS: SearchItem[] = [
  { mainMenu: 'Home', mainIcon: 'home', mainRoute: '/', action: 'View your customizable daily summary and KPIs', keywords: 'dashboard home kpi summary' },
  { mainMenu: 'Sales', mainIcon: 'monetization_on', mainRoute: '/sales', submenu: 'Deals', subIcon: 'monetization_on', tab: 'deals', action: 'Manage deals and sales pipeline', keywords: 'sales deals pipeline opportunities' },
  { mainMenu: 'Sales', mainIcon: 'monetization_on', mainRoute: '/sales', submenu: 'Proposals', subIcon: 'description', tab: 'proposals', action: 'Create and manage proposals', keywords: 'sales proposals quotes estimates' },
  { mainMenu: 'Sales', mainIcon: 'monetization_on', mainRoute: '/sales', submenu: 'Purchase Orders', subIcon: 'shopping_cart', tab: 'pos', action: 'Generate and track purchase orders', keywords: 'sales purchase orders po procurement' },
  { mainMenu: 'Inbox', mainIcon: 'forum', mainRoute: '/inbox', action: 'Read and answer WhatsApp conversations', keywords: 'inbox whatsapp messages conversations chat reply' },
  { mainMenu: 'Marketing', mainIcon: 'campaign', mainRoute: '/marketing', submenu: 'Email Campaigns', subIcon: 'email', tab: 'Email', action: 'Launch and manage email campaigns', keywords: 'marketing email campaigns' },
  { mainMenu: 'Marketing', mainIcon: 'campaign', mainRoute: '/marketing', submenu: 'WhatsApp Campaigns', subIcon: 'chat', tab: 'WhatsApp', action: 'Send WhatsApp campaigns to prospects', keywords: 'marketing whatsapp campaigns' },
  { mainMenu: 'Marketing', mainIcon: 'campaign', mainRoute: '/marketing', submenu: 'SMS Campaigns', subIcon: 'sms', tab: 'SMS', action: 'Send SMS campaigns to contacts', keywords: 'marketing sms campaigns' },
  { mainMenu: 'Partners', mainIcon: 'filter_alt', mainRoute: '/partners', submenu: 'Leads', subIcon: 'filter_alt', tab: 'Lead', action: 'Qualify leads, track interactions, and manage pipeline', keywords: 'leads qualification pipeline opportunities tracking' },
  { mainMenu: 'Tasks', mainIcon: 'task_alt', mainRoute: '/tasks', action: 'View tasks in list view', keywords: 'tasks assignments list view' },
  { mainMenu: 'Tasks', mainIcon: 'view_column', mainRoute: '/tasks', submenu: 'Kanban Board', subIcon: 'view_column', tab: 'kanban', action: 'View tasks in Kanban board', keywords: 'tasks kanban board drag drop columns' },
  { mainMenu: 'Tickets', mainIcon: 'support_agent', mainRoute: '/tickets', action: 'Manage customer support tickets and service requests', keywords: 'tickets support customer service' },
  { mainMenu: 'Analytics', mainIcon: 'bar_chart', mainRoute: '/analytics', action: 'View performance indicators, forecasts, and sales insights', keywords: 'analytics reports insights forecasts charts' },

  { mainMenu: 'Partners', mainIcon: 'handshake', mainRoute: '/partners', submenu: 'Customers', subIcon: 'people', tab: 'Customer', action: 'View customer profiles and account details', keywords: 'partners customers clients' },
  { mainMenu: 'Partners', mainIcon: 'handshake', mainRoute: '/partners', submenu: 'Prospects', subIcon: 'person_search', tab: 'Prospect', action: 'Track and convert prospects to customers', keywords: 'partners prospects conversions' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/partners', submenu: 'Suppliers', subIcon: 'local_shipping', tab: 'Vendor', action: 'Every supplier account', keywords: 'suppliers vendors fournisseurs directory' },
  { mainMenu: 'Account Receivables', mainIcon: 'call_received', mainRoute: '/finance', submenu: 'Customer invoices', subIcon: 'receipt', tab: 'Customer', action: 'Quotes, invoices and payments received', keywords: 'finance invoices customers billing factures clients' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/finance', submenu: 'Supplier bills', subIcon: 'request_quote', tab: 'Vendor', action: 'Bills to pay and payments made', keywords: 'finance bills invoices vendors suppliers payables factures fournisseurs' },
  { mainMenu: 'Account Receivables', mainIcon: 'call_received', mainRoute: '/finance', submenu: 'Recovery', subIcon: 'healing', tab: 'Recovery', action: 'Send payment reminders for overdue invoices', keywords: 'finance recovery reminders overdue invoices relance' },
  { mainMenu: 'Account Receivables', mainIcon: 'call_received', mainRoute: '/finance', submenu: 'Customer aging', subIcon: 'stacked_bar_chart', tab: 'Aging', action: 'What customers owe, by age', keywords: 'aging balance agee customers receivables' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/finance', submenu: 'Supplier aging', subIcon: 'stacked_bar_chart', tab: 'SupplierAging', action: 'What you owe, by age', keywords: 'aging balance agee suppliers payables' },
  { mainMenu: 'Account Receivables', mainIcon: 'call_received', mainRoute: '/finance/recurring', submenu: 'Recurring invoices', subIcon: 'event_repeat', tab: 'CUSTOMER', action: 'Invoices sent on a schedule', keywords: 'recurring invoices customers factures recurrentes subscription abonnement' },
  { mainMenu: 'Automation', mainIcon: 'smart_toy', mainRoute: '/automation', action: 'Create and manage workflow automation rules', keywords: 'automation workflows rules triggers conditions' },
  { mainMenu: 'Groups', mainIcon: 'group_work', mainRoute: '/groups', action: 'Collaborate with teams via chat, meetings, and file sharing', keywords: 'groups chat meetings collaboration teams' },
  { mainMenu: 'Settings', mainIcon: 'settings', mainRoute: '/settings/organization', submenu: 'Organization', subIcon: 'business', action: 'Configure organization profile and settings', keywords: 'settings organization company profile' },
  { mainMenu: 'Settings', mainIcon: 'settings', mainRoute: '/settings/users', submenu: 'Users', subIcon: 'people', action: 'Manage user accounts and permissions', keywords: 'settings users accounts permissions roles' },
  { mainMenu: 'Settings', mainIcon: 'settings', mainRoute: '/settings/teams', submenu: 'Teams', subIcon: 'groups', action: 'Configure teams, departments, and assignments', keywords: 'settings teams departments groups' },
  { mainMenu: 'Settings', mainIcon: 'settings', mainRoute: '/settings/groups', submenu: 'Groups', subIcon: 'forum', action: 'Manage collaboration group settings', keywords: 'settings groups collaboration' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/finance', submenu: 'Expenses', subIcon: 'payments', tab: 'Expenses', action: 'Record expenses with their receipts', keywords: 'finance expenses spending receipts costs depenses' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/finance/expense-reports', submenu: 'Expense reports', subIcon: 'receipt_long', action: 'Employee expense reports (notes de frais), their proofs and reimbursement', keywords: 'expense reports notes de frais employee reimbursement remboursement justificatifs 4438' },
  { mainMenu: 'Bank', mainIcon: 'savings', mainRoute: '/bank', action: 'Bank accounts, statement import, reconciliation and cash forecast', keywords: 'bank cash accounts statements reconciliation forecast treasury' },
  { mainMenu: 'Payroll', mainIcon: 'badge', mainRoute: '/payroll', action: 'Employees, their contracts and salaries, and the monthly payroll entry', keywords: 'payroll employees staff salaries paie salaries employes personnel cnss ir contrat cdi cdd' },
  { mainMenu: 'Payroll', mainIcon: 'badge', mainRoute: '/payroll', submenu: 'Payroll runs', subIcon: 'receipt_long', tab: 'runs', action: 'Post the month\'s payroll totals to the ledger', keywords: 'payroll run paie mensuelle ecriture de paie 6171 6174 4432 4441 4452' },
  { mainMenu: 'Cash plan', mainIcon: 'monitoring', mainRoute: '/cash-plan', action: 'Cash week by week over the year: invoices, bills, fixed charges, pipeline, VAT and taxes, and whether the cash covers them', keywords: 'cash plan treasury plan coverage working capital fixed charges pipeline vat plan de tresorerie bfr' },
  { mainMenu: 'Bank', mainIcon: 'savings', mainRoute: '/bank', submenu: 'Bank journal', subIcon: 'fact_check', tab: 'journal', action: 'Review bank lines and validate them so they post', keywords: 'bank journal validate validation post review lines suspense 4497 rapprochement' },
  { mainMenu: 'Tax calendar', mainIcon: 'event_note', mainRoute: '/tax-calendar', action: 'TVA, IS, IR and CNSS deadlines for the company and its clients', keywords: 'tax calendar deadlines tva vat is ir cnss declarations impots fiscal' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Chart of accounts', subIcon: 'account_tree', tab: 'accounts', action: 'PCGE chart of accounts by class, with balances', keywords: 'ledger accounting chart of accounts plan comptable pcge accounts classes' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Journal entries', subIcon: 'receipt_long', tab: 'entries', action: 'Post, browse and reverse journal entries', keywords: 'ledger journal entries ecritures od manual entry reverse contrepasser accounting' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'General ledger', subIcon: 'menu_book', tab: 'ledger', action: 'Lines and running balance per account over a period', keywords: 'general ledger grand livre account lines balance accounting' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Trial balance', subIcon: 'balance', tab: 'trial', action: 'Opening, period and closing debit and credit per account', keywords: 'trial balance balance generale debit credit accounting' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Cost centers', subIcon: 'hub', tab: 'cost-centers', action: 'Analytic cost centers for entry lines', keywords: 'cost centers centres de couts analytic accounting missions' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Posting setup', subIcon: 'tune', tab: 'setup', action: 'Posting groups and the accounts automatic entries use', keywords: 'posting setup groups parametrage comptable accounts vat tva bank categories automatic entries repost history' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Closing', subIcon: 'event_available', tab: 'closing', action: 'Lock date, closing checklist, stock change and year-end close', keywords: 'closing cloture lock date verrouillage year end exercice stock change variation de stock checklist' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'VAT', subIcon: 'percent', tab: 'vat', action: 'VAT collected and recoverable per period, and its settlement', keywords: 'vat tva declaration settlement liquidation due credit collected recoverable deductible' },
  { mainMenu: 'General Ledger', mainIcon: 'menu_book', mainRoute: '/ledger', submenu: 'Cut-off', subIcon: 'content_cut', tab: 'cutoff', action: 'Accruals and prepayments at a date', keywords: 'cut-off cutoff fnp fae cca pca accruals prepayments regularisation charges a payer produits a recevoir' },
  { mainMenu: 'Fixed assets', mainIcon: 'inventory', mainRoute: '/assets', action: 'Fixed assets, depreciation and the fixed-asset register', keywords: 'fixed assets immobilisations depreciation amortissement register tableau disposal cession' },
  { mainMenu: 'Bank', mainIcon: 'savings', mainRoute: '/bank', submenu: 'Cash register', subIcon: 'point_of_sale', tab: 'register', action: 'Cash on hand and its movements', keywords: 'cash register caisse petty cash especes 5161 movements' },
  { mainMenu: 'Account Payables', mainIcon: 'call_made', mainRoute: '/finance/recurring', submenu: 'Recurring bills', subIcon: 'event_repeat', tab: 'VENDOR', action: 'Supplier bills generated on a schedule', keywords: 'recurring bills supplier factures recurrentes fournisseurs rent loyer subscription' },
  { mainMenu: 'Document checklists', mainIcon: 'checklist', mainRoute: '/checklists', action: 'Documents to collect from clients, with reminders', keywords: 'documents checklist pieces a fournir collect reminders relance clients portal' },
  { mainMenu: 'Projects', mainIcon: 'work', mainRoute: '/missions', action: 'Client projects: deliverables, tasks, invoices and costs', keywords: 'projets projects missions deliverables costs debours disbursements rebill clients engagements' },
  { mainMenu: 'Calendar', mainIcon: 'calendar_month', mainRoute: '/calendar', action: 'Events, due dates and Google Calendar', keywords: 'calendar calendrier agenda events evenements meetings reunions rendez-vous google due dates echeances leave conges' },
  { mainMenu: 'Data import', mainIcon: 'upload_file', mainRoute: '/import', action: 'Import contacts, companies, tasks, events and products from a CSV or Excel file', keywords: 'import importer data donnees csv excel xlsx file fichier contacts personnes companies societes tasks taches events evenements products produits migration history historique undo annuler' },
  { mainMenu: 'Inventory', mainIcon: 'inventory_2', mainRoute: '/inventory', action: 'Track stock levels, products and warehouses', keywords: 'inventory stock products warehouses movements' },
  { mainMenu: 'Documents', mainIcon: 'folder_open', mainRoute: '/drive', action: 'Browse, upload and share files in the document drive', keywords: 'documents drive files folders upload share' },
  { mainMenu: 'Documents inbox', mainIcon: 'move_to_inbox', mainRoute: '/inbox-documents', action: 'Check supplier invoices and bank statements received by email or WhatsApp', keywords: 'documents inbox supplier invoices bank statements review ocr' },
];
