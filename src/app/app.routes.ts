import { isDevMode } from '@angular/core';
import {Routes} from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { permissionGuard } from './core/guards/permission.guard';
import { authorityGuard } from './core/guards/authority.guard';

export const routes: Routes = [
  { path: 'onboarding', canActivate: [guestGuard], loadComponent: () => import('./pages/onboarding.component').then(m => m.OnboardingComponent) },
  // Deliberately unguarded: the invitee has no session, and guestGuard would bounce an
  // already-signed-in user away from a link they were legitimately sent.
  // Pay-by-Link: public, for the customer; the token in the path is the credential.
  { path: 'pay/:token', loadComponent: () => import('./pages/pay.component').then(m => m.PayComponent) },
  // Drive share links: public, for whoever was sent the link; the token is the credential.
  { path: 'f/:token', loadComponent: () => import('./pages/shared-file.component').then(m => m.SharedFileComponent) },
  // Job application form of an opening: public, for candidates; the token is the credential, and HR can close it.
  { path: 'apply/:token', loadComponent: () => import('./pages/apply.component').then(m => m.ApplyComponent) },
  // Client portal: its own session and guard, and no staff shell (see App).
  { path: 'portal', loadChildren: () => import('./portal/portal.routes').then(m => m.PORTAL_ROUTES) },
  { path: 'invite/accept', loadComponent: () => import('./pages/invite-accept.component').then(m => m.InviteAcceptComponent) },
  // Emailed Account links: public, since the person has no session yet; the token is the credential.
  { path: 'verify-email', loadComponent: () => import('./pages/verify-email.component').then(m => m.VerifyEmailComponent) },
  { path: 'reset-password', loadComponent: () => import('./pages/reset-password.component').then(m => m.ResetPasswordComponent) },
  { path: 'organizations/new', canActivate: [authGuard], loadComponent: () => import('./pages/new-organization.component').then(m => m.NewOrganizationComponent) },
  { path: '', canActivate: [authGuard], loadComponent: () => import('./pages/dashboard.component').then(m => m.DashboardComponent) },
  { path: 'analytics', canActivate: [authGuard], loadComponent: () => import('./pages/analytics.component').then(m => m.AnalyticsComponent) },
  { path: 'tasks', canActivate: [authGuard], loadComponent: () => import('./pages/tasks.component').then(m => m.TasksComponent) },
  { path: 'sales', canActivate: [authGuard], loadComponent: () => import('./pages/sales.component').then(m => m.SalesComponent) },
  { path: 'sales/deals/:dealId', canActivate: [authGuard], loadComponent: () => import('./pages/deal-detail.component').then(m => m.DealDetailComponent) },
  { path: 'inbox', canActivate: [authGuard, authorityGuard('WHATSAPP_READ')], loadComponent: () => import('./pages/inbox.component').then(m => m.InboxComponent) },
  { path: 'marketing', canActivate: [authGuard], loadComponent: () => import('./pages/marketing.component').then(m => m.MarketingComponent) },
  { path: 'campaigns/:id', canActivate: [authGuard], loadComponent: () => import('./pages/campaign-detail.component').then(m => m.CampaignDetailComponent) },
  { path: 'partners', canActivate: [authGuard], loadComponent: () => import('./pages/partners.component').then(m => m.PartnersComponent) },
  { path: 'partners/lead/:id', canActivate: [authGuard], loadComponent: () => import('./pages/lead-detail.component').then(m => m.LeadDetailComponent) },
  { path: 'finance', canActivate: [authGuard], loadComponent: () => import('./pages/finance.component').then(m => m.FinanceComponent) },
  { path: 'inventory', canActivate: [authGuard], loadComponent: () => import('./pages/inventory.component').then(m => m.InventoryComponent) },
  { path: 'drive', canActivate: [authGuard, authorityGuard('FILES_READ')], loadComponent: () => import('./pages/drive.component').then(m => m.DriveComponent) },
  { path: 'inbox-documents', canActivate: [authGuard, authorityGuard('INVOICES_READ', 'PAYMENTS_READ')], loadComponent: () => import('./pages/inbound-documents.component').then(m => m.InboundDocumentsComponent) },
  { path: 'm/:key', canActivate: [authGuard], loadComponent: () => import('./pages/module-hub.component').then(m => m.ModuleHubComponent) },
  { path: 'bank', canActivate: [authGuard, authorityGuard('PAYMENTS_READ')], loadComponent: () => import('./pages/bank.component').then(m => m.BankComponent) },
  { path: 'payroll', canActivate: [authGuard, authorityGuard('HR_READ', 'PAYROLL_READ', 'SELF_SERVICE')], loadComponent: () => import('./pages/payroll.component').then(m => m.PayrollComponent) },
  { path: 'cash-plan', canActivate: [authGuard, authorityGuard('PAYMENTS_READ')], loadComponent: () => import('./pages/cash-plan.component').then(m => m.CashPlanComponent) },
  { path: 'ledger', canActivate: [authGuard, authorityGuard('LEDGER_READ')], loadComponent: () => import('./pages/ledger.component').then(m => m.LedgerComponent) },
  // General ledger phase 4: customer and supplier balances (Accounts Receivable / Payable) and a partner's statement.
  { path: 'receivables/balances', canActivate: [authGuard, authorityGuard('LEDGER_READ')], data: { type: 'CUSTOMER' }, loadComponent: () => import('./pages/partner-balances/partner-balances.component').then(m => m.PartnerBalancesComponent) },
  { path: 'receivables/balances/:partnerId', canActivate: [authGuard, authorityGuard('LEDGER_READ')], data: { type: 'CUSTOMER' }, loadComponent: () => import('./pages/partner-balances/partner-statement-page.component').then(m => m.PartnerStatementPageComponent) },
  { path: 'payables/balances', canActivate: [authGuard, authorityGuard('LEDGER_READ')], data: { type: 'SUPPLIER' }, loadComponent: () => import('./pages/partner-balances/partner-balances.component').then(m => m.PartnerBalancesComponent) },
  { path: 'payables/balances/:partnerId', canActivate: [authGuard, authorityGuard('LEDGER_READ')], data: { type: 'SUPPLIER' }, loadComponent: () => import('./pages/partner-balances/partner-statement-page.component').then(m => m.PartnerStatementPageComponent) },
  { path: 'assets', canActivate: [authGuard, authorityGuard('LEDGER_READ')], loadComponent: () => import('./pages/assets/assets.component').then(m => m.AssetsComponent) },
  { path: 'tax-calendar', canActivate: [authGuard, authorityGuard('INVOICES_READ', 'PAYMENTS_READ')], loadComponent: () => import('./pages/tax-calendar.component').then(m => m.TaxCalendarComponent) },
  { path: 'checklists', canActivate: [authGuard, authorityGuard('PARTNERS_READ')], loadComponent: () => import('./pages/checklists.component').then(m => m.ChecklistsComponent) },
  { path: 'calendar', canActivate: [authGuard, authorityGuard('CALENDAR_READ')], loadComponent: () => import('./pages/calendar/calendar.component').then(m => m.CalendarComponent) },
  { path: 'import', canActivate: [authGuard, authorityGuard('DATA_IMPORT')], loadComponent: () => import('./pages/data-import/data-import.component').then(m => m.DataImportComponent) },
  { path: 'missions', canActivate: [authGuard, authorityGuard('PARTNERS_READ')], loadComponent: () => import('./pages/missions.component').then(m => m.MissionsComponent) },
  { path: 'finance/delivery-notes', canActivate: [authGuard, authorityGuard('INVOICES_READ')], loadComponent: () => import('./pages/delivery-notes/delivery-notes.component').then(m => m.DeliveryNotesComponent) },
  { path: 'finance/expense-reports', canActivate: [authGuard, authorityGuard('PAYMENTS_READ')], loadComponent: () => import('./pages/expense-reports/expense-reports.component').then(m => m.ExpenseReportsComponent) },
  { path: 'finance/expense-reports/:id', canActivate: [authGuard, authorityGuard('PAYMENTS_READ')], loadComponent: () => import('./pages/expense-reports/expense-report.component').then(m => m.ExpenseReportComponent) },
  { path: 'finance/recurring', canActivate: [authGuard], loadComponent: () => import('./pages/recurring-invoices.component').then(m => m.RecurringInvoicesComponent) },
  { path: 'tickets', canActivate: [authGuard], loadComponent: () => import('./pages/tickets.component').then(m => m.TicketsComponent) },
  { path: 'tickets/:id', canActivate: [authGuard], loadComponent: () => import('./pages/ticket-detail.component').then(m => m.TicketDetailComponent) },
  { path: 'automation', canActivate: [authGuard], loadComponent: () => import('./pages/automation.component').then(m => m.AutomationComponent) },
  { path: 'partners/:id/customer-card', canActivate: [authGuard], loadComponent: () => import('./pages/customer-card.component').then(m => m.CustomerCardComponent) },
  {
    path: 'settings',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/settings-shell.component').then(m => m.SettingsShellComponent),
    children: [
      { path: '', redirectTo: 'organization', pathMatch: 'full' },
      { path: 'organization', loadComponent: () => import('./pages/org-settings.component').then(m => m.OrgSettingsComponent) },
      { path: 'users', canActivate: [permissionGuard('canManageUsers')], loadComponent: () => import('./pages/users.component').then(m => m.UsersComponent) },
      { path: 'teams', canActivate: [permissionGuard('canManageTeams')], loadComponent: () => import('./pages/teams.component').then(m => m.TeamsComponent) },
      // Same component as the top-level 'groups' route below, intentionally:
      // this one renders inside the settings shell's sidebar layout, the
      // other is the standalone main-nav entry point.
      { path: 'groups', loadComponent: () => import('./pages/groups.component').then(m => m.GroupsComponent) },
      { path: 'whatsapp', canActivate: [authorityGuard('WHATSAPP_ADMIN')], loadComponent: () => import('./pages/settings-whatsapp.component').then(m => m.SettingsWhatsAppComponent) },
      { path: 'billing', loadComponent: () => import('./pages/settings-billing.component').then(m => m.SettingsBillingComponent) },
      { path: 'payments', loadComponent: () => import('./pages/settings-payments.component').then(m => m.SettingsPaymentsComponent) },
      { path: 'inboxes', canActivate: [authorityGuard('INVOICES_READ', 'PAYMENTS_READ', 'ADMIN_ACCESS')], loadComponent: () => import('./pages/settings-inboxes.component').then(m => m.SettingsInboxesComponent) },
      { path: 'stock', loadComponent: () => import('./pages/settings-stock.component').then(m => m.SettingsStockComponent) },
      { path: 'invoice-template', loadComponent: () => import('./pages/settings-invoice-template.component').then(m => m.SettingsInvoiceTemplateComponent) },
      { path: 'claude-assistant', loadComponent: () => import('./pages/settings-claude.component').then(m => m.SettingsClaudeComponent) },
      { path: 'access', canActivate: [authorityGuard('ACCESS_MANAGE')], loadComponent: () => import('./pages/settings-access.component').then(m => m.SettingsAccessComponent) },
      { path: 'api-tokens', canActivate: [authorityGuard('API_TOKENS_MANAGE')], loadComponent: () => import('./pages/settings-api-tokens.component').then(m => m.SettingsApiTokensComponent) },
      { path: 'brands', canActivate: [authorityGuard('PARTNERS_WRITE')], loadComponent: () => import('./pages/settings-brands.component').then(m => m.SettingsBrandsComponent) },
      { path: 'categories', canActivate: [authorityGuard('TICKETS_WRITE', 'TASKS_WRITE')], loadComponent: () => import('./pages/settings-categories.component').then(m => m.SettingsCategoriesComponent) }
    ]
  },
  { path: 'groups', canActivate: [authGuard], loadComponent: () => import('./pages/groups.component').then(m => m.GroupsComponent) },
  { path: 'profile', canActivate: [authGuard], loadComponent: () => import('./pages/user-profile.component').then(m => m.UserProfileComponent) },
  { path: 'settings/users/:userId', canActivate: [authGuard], loadComponent: () => import('./pages/user-profile.component').then(m => m.UserProfileComponent) },
  // Phase 1 review page (PLAN.md section 6): development builds only.
  ...(isDevMode() ? [{ path: 'gallery', canActivate: [authGuard], loadComponent: () => import('./pages/gallery/gallery.component').then(m => m.GalleryComponent) }] : []),
];
