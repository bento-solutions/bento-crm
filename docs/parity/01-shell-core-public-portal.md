# Parity audit 01 — App shell, core, public flows, client portal

Source app: `bento-crm` (Angular 21, standalone components, signals, zoneless-style). All `path:line` citations are relative to the `bento-crm` root. Backend citations are prefixed `bento-api:` and are relative to `bento-api/src/main/java/com/bento/crm/`.

Row format: `- [ ] S-nnn | kind | what it does | source | API`.

Conventions used below:
- "state" = `CrmStateService` (`src/app/services/crm-state.service.ts`).
- All API paths are relative to `environment.apiUrl` (ends in `/api/v1`).
- Secret values are never reproduced; only key names are given.

---

## 0. Quick answers

| Question | Answer |
|---|---|
| Where does login live? | `src/app/pages/login.component.ts` (`<app-login>`). There is **no `/login` route**. `App` renders it directly from its own template (`src/app/app.ts:1191-1193`) whenever `state.isAuthenticated()` is false and the URL is not `/onboarding*`, `/invite*`, `/pay/*`, `/f/*` or `/portal*`. `authGuard` returns plain `false` (no redirect) so the outlet stays empty behind it (`src/app/core/guards/auth.guard.ts:5-16`). |
| Email verification | **Not in the front end.** No route, component or API call. The backend has no verify-email endpoint either (search of `bento-api` found none). |
| Staff password reset / forgot password | **Not implemented.** The login screen shows a "Forgot password" link with no handler and no `href`/`routerLink` (`src/app/pages/login.component.ts:537`). `AuthController` exposes only `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` (`bento-api:auth/controller/AuthController.java:33-95`). Forgot/reset exists **only for the client portal** (`/portal/forgot`, `/portal/reset`). |
| New organization | `/onboarding` (`src/app/pages/onboarding.component.ts`), guest-only, 2-step form, `POST /organizations` then auto-login. Reached from the login screen link "Create organization" (`login.component.ts:551`). The same page has a "Join Organization" tab (invitation token). |
| Lead intake (public lead form) | **Not in the front end and not in the API.** No public lead route/component exists; the backend's public allow-list (`bento-api:common/config/SecurityConfig.java:60-104`) contains only organization signup, `/auth/**`, `/public/invitations/**`, `/public/pay/**`, `/public/files/**`, `/public/inbound/**` (inbound **email** webhook for documents, not leads), `/portal/auth/**`, `/files/public/**`, webhooks, actuator, swagger. Leads enter only through authenticated paths: `POST /partners` (type Lead), the CSV import modal (`src/app/shared/import-leads-modal.component.ts`), and `POST /whatsapp/.../conversations/{id}/create-lead` (`bento-api:whatsapp/controller/WaInboxController.java:185`). |
| Org switcher | **None in the shell.** The only organisation choice is at login when the API answers with an `organizations` list (S-134). Joining another org is done through `/invite/accept` (replaces the current workspace). |
| Language switcher (staff) | **None in the shell.** It is a select on the profile page (`src/app/pages/user-profile.component.ts:246-257`). The portal has its own compact switcher. |

---

## 1. App shell

### 1.1 Bootstrap and chrome decision

Route: n/a (root component `app-root`, `src/main.ts:5`). `src/app/app.html` is a leftover one-liner and is **not used** (the component has an inline template).

- [x] S-001 | state | URL starts with `/pay/` or `/f/` → render only `<router-outlet>` (no shell, no toasts, no confirm dialog), even for a signed-in user | src/app/app.ts:870-872 | —
- [x] S-002 | state | URL is `/portal` or starts with `/portal/` → render `<router-outlet>` + `<app-toast-container>` only, whoever is signed in | src/app/app.ts:873-876, 1677-1680 | —
- [x] S-003 | state | Otherwise, `state.isAuthenticated()` true → full staff shell (sidebar, top bar, module bar, outlet, deferred support modal / drawer / assistant, toast container, confirm dialog) | src/app/app.ts:877-1182 | —
- [x] S-004 | state | Signed out: URL starts with `/onboarding` or `/invite` → bare `<router-outlet>`; anything else → `<app-login>` (deferred `on immediate`), regardless of the URL typed | src/app/app.ts:1183-1195 | —
- [x] S-005 | state | Track `activeRoute` (path) and `activeTab` (`?tab=`) on every `NavigationEnd`; reset `state.breadcrumbLabel` to null on each navigation; auto-open the sidebar module of the active page | src/app/app.ts:1641-1659 | —
- [x] S-006 | api | On init, if authenticated, load current user and set `currentUserStatus` to `loaded` / `failed` | src/app/app.ts:1662; src/app/services/crm-state.service.ts:2453-2464 | GET /auth/me via ApiService.getMe
- [x] S-007 | api | Whenever `isAuthenticated` becomes true (boot with session, or after login) load eager data once: users (fallback to user directory on error), teams, groups, organization, notifications, leads, brands, business types | src/app/services/crm-state.service.ts:1471-1522, 4995-5003 | GET /users (fallback GET /users/directory), GET /teams, GET /groups, GET /organizations/me, GET /notifications, leads/brands/business-types loaders
- [x] S-008 | state | `isAuthenticated` initial value = (`accessToken` or `refreshToken` in localStorage) AND `bento_auth === 'true'` | src/app/services/crm-state.service.ts:1103, 2381-2392 | —
- [x] S-009 | state | Cross-tab session sync via `storage` event on keys `accessToken`, `refreshToken`, `bento_auth`, `bento_current_user_id`: other tab signed out → logout here; other tab signed in or switched account → `window.location.reload()` | src/app/services/crm-state.service.ts:2541-2563 | —
- [x] S-010 | state | App providers: router, HttpClient with fetch + DI interceptors, `AuthInterceptor`, `TranslationLoader → HttpTranslationLoader`, app initializer that awaits `TranslationService.init()` before first render | src/app/app.config.ts:15-32 | GET /i18n/{lang}.json (static)
- [x] S-011 | state | Deferred chunks: support modal (`on idle` or when requested), notification drawer (`on idle` or when opened), assistant panel (only when first opened; stays mounted so the conversation survives closing), login (`on immediate`) | src/app/app.ts:1163-1179, 1191-1193, 1224-1234 | —
- [x] S-012 | state | Mobile app only: once authenticated and `currentUserStatus === 'loaded'`, register for push | src/app/app.ts:1217-1222 | POST /devices via NativeService.registerPush
- [x] S-013 | state | WhatsApp inbox stream (`WhatsAppInboxStore.start/stop`) runs whenever authenticated and the role has `WHATSAPP_READ`; it feeds the sidebar badge | src/app/app.ts:1203-1210 | WhatsAppInboxStore (stream; see inbox audit)

### 1.2 Sidebar (`NAV_SECTIONS`, `src/app/nav.ts`)

All sidebar labels are **hard-coded English** (not translated). Width `--sidebar-width` 240px, collapsed 60px (`src/styles.css:272-273`, `src/app/app.ts:156-172`).

- [x] S-014 | nav | Logo row: org logo image (`state.resolveLogoUrl(organization.logoUrl)`, relative paths prefixed with API host without `/api/v1`) or brand mark, then organization name or "Bento". Click: if collapsed → expand; else navigate `/` | src/app/app.ts:891-897, 1254-1264; src/app/services/crm-state.service.ts:1956-1963 | —
- [x] S-015 | action | Collapse button (title "Collapse sidebar"/"Expand sidebar", icon `menu_open`/`menu`): toggles icon rail; **not persisted**; hides labels, section titles, user info, module chevrons | src/app/app.ts:898-904, 1252, 1266-1269, 169-200, 253-266, 308 | —
- [x] S-016 | nav | Top (unlabelled) section, plain links: Home `/`; Analytics `/analytics`; Inbox `/inbox` (authority `WHATSAPP_READ`, badge `whatsappUnread`); Documents `/drive` (authority `FILES_READ`) | src/app/nav.ts:30-38 | —
- [x] S-017 | nav | Module **CRM** (key `crm`): Sales pipeline `/sales`; Leads & prospects `/partners` (tab `Lead`, default tab, also lights on `?tab=Prospect`); Partner groups `/groups`; Marketing `/marketing`; Tickets `/tickets` | src/app/nav.ts:39-49 | —
- [x] S-018 | nav | Module **Work** (key `work`): Tasks `/tasks`; Missions `/missions` (PARTNERS_READ); Document checklists `/checklists` (PARTNERS_READ); Automation `/automation` | src/app/nav.ts:50-59 | —
- [x] S-019 | nav | Module **Account Receivables** (key `ar`): Partners `/partners?tab=Customer`; Partner groups `/groups`; Customer invoices `/finance` (tab `Customer`, default); Delivery slips `/finance/delivery-notes` (INVOICES_READ); Recurring invoices `/finance/recurring` (tab `CUSTOMER`, default); Recovery `/finance?tab=Recovery`; Customer aging `/finance?tab=Aging`; Customer balances `/receivables/balances` (LEDGER_READ) | src/app/nav.ts:60-73 | —
- [x] S-020 | nav | Module **Account Payables** (key `ap`): Suppliers `/partners?tab=Vendor`; Supplier bills `/finance?tab=Vendor`; Recurring bills `/finance/recurring?tab=VENDOR`; Expenses `/finance?tab=Expenses` (PAYMENTS_READ); Expense reports `/finance/expense-reports` (PAYMENTS_READ); Supplier aging `/finance?tab=SupplierAging`; Supplier balances `/payables/balances` (LEDGER_READ); Documents inbox `/inbox-documents` (INVOICES_READ or PAYMENTS_READ) | src/app/nav.ts:74-87 | —
- [x] S-021 | nav | Module **Cash and Bank** (key `bank`), all `/bank` with PAYMENTS_READ: Cash position (tab `cash`, default); Bank transactions (`transactions`); Bank journal (`journal`); Cash register (`register`); Bank accounts (`accounts`); Matching rules (`rules`) | src/app/nav.ts:88-99 | —
- [x] S-022 | nav | Module **General Ledger** (key `gl`), `/ledger` tabs with LEDGER_READ: Chart of accounts (`accounts`, default); Journal entries (`entries`); General ledger (`ledger`); Trial balance (`trial`); Financial statements (`statements`); Cost centers (`cost-centers`); Posting setup (`setup`); Closing (`closing`); VAT (`vat`); Cut-off (`cutoff`); plus Fixed assets `/assets` (LEDGER_READ); Tax calendar `/tax-calendar` (INVOICES_READ or PAYMENTS_READ) | src/app/nav.ts:100-117 | —
- [x] S-023 | nav | Module **Inventory** (key `inv`), `/inventory` tabs: Stock levels (`stock`, default); Catalogue (`products`); Stock movements (`movements`); Stock value (`value`); plus Warehouses `/settings/stock` | src/app/nav.ts:118-128 | —
- [x] S-024 | state | Item visibility `canSee`: no `authority` → visible; else visible when the role has **any** of the listed authorities. A module heading is hidden when none of its items is visible | src/app/app.ts:1245-1249, 1608-1610, 911 | —
- [x] S-025 | nav | Module heading (icon/glyph + label, wraps long names): clicking the **name** navigates to the module's first visible item (with `?tab=` unless it is the default tab) — it does **not** open `/m/<key>` unless no item is visible | src/app/app.ts:912-918, 1616-1621 | —
- [x] S-026 | action | Module chevron button (`expand_more`/`expand_less`, aria "Expand/Collapse <label>") opens/closes the module's sub-links; open set persisted in localStorage key `bento_open_nav_modules` (JSON array of keys); hidden on the collapsed rail | src/app/app.ts:919-922, 28-32, 1591-1606, 308 | —
- [x] S-027 | state | Navigating to a page of a closed module (link, search, deep link) opens that module automatically | src/app/app.ts:1634-1646 | —
- [x] S-028 | state | Active-link rule: `/` only on exact `/`; tabbed items active when path equals route AND (`?tab` equals item tab, OR `?tab` in `alsoTabs`, OR no `?tab` and item is `defaultTab`); untabbed items active on exact path or path + `/…` (whole segments, so `/inbox` is not lit by `/inbox-documents`). A sub-link is lit only if its module is the active module | src/app/app.ts:1686-1695, 935 | —
- [x] S-029 | state | Active module: sections whose any item is active; when a page belongs to two modules (Partner groups: CRM and AR) keep the module last visited (`lastModuleKey`) | src/app/app.ts:1623-1632 | —
- [x] S-030 | state | Inbox nav badge = `inbox.unread().conversations`, shown when > 0, "99+" above 99, aria "<n> unread" | src/app/app.ts:941-943, 1682-1684 | WhatsAppInboxStore
- [x] S-031 | nav | Module bar above every page of an active module: one pill per visible item of that module (icon + label), same query-param rule, `aria-current="page"` on the active one | src/app/app.ts:1140-1154, 781-794 | —
- [x] S-032 | nav | Bottom: "Settings" link → `/settings` (active when path starts with `/settings`) | src/app/app.ts:952-961 | —
- [x] S-033 | action | Bottom: "Help & Support" button → opens support modal (queued via `supportRequested` if the modal chunk has not loaded yet) | src/app/app.ts:962-969, 1578-1585 | —
- [x] S-034 | dialog | Profile block (avatar 32px, display name or "User", role label from `CRM_ROLES`) toggles a popup menu with "My Profile" (→ `/profile`) and "Logout"; closes on outside click | src/app/app.ts:970-1003, 1271-1297, 1474-1476 | —
- [x] S-035 | action | Logout: close menus → (native only) unregister push token → `state.logout()` (clears `accessToken`, `refreshToken`, `bento_auth`, `bento_current_user_id`; resets status to `pending`) → navigate `/`. **`POST /auth/logout` is never called** although `AuthApiService.logout()` exists | src/app/app.ts:1299-1306; src/app/services/crm-state.service.ts:2522-2532; src/app/core/services/auth-api.service.ts:57-59 | DELETE /devices (native only) via NativeService.unregisterPush; otherwise —
- [x] S-036 | nav | Mobile (≤768px): sidebar becomes an off-canvas panel; top-bar hamburger (title "Toggle menu") toggles it; scrim click closes; every nav click closes it | src/app/app.ts:881-884, 1013-1019, 835-865 | —

### 1.3 Top bar

- [x] S-037 | field-set | Global search input, placeholder "Search menus and pages...  (Ctrl+K)"; clear (×) button when non-empty; Ctrl+K / Cmd+K focuses it from anywhere | src/app/app.ts:1022-1037, 1461-1466, 1479-1486, 1572-1576 | —
- [x] S-038 | api | On focus or Ctrl+K, load data used for record search | src/app/app.ts:1479-1494 | DealsService.load, PartnersService.load, TicketsService.load, InvoicesService.load (leads come from eager `state.leadsData`)
- [x] S-039 | state | Results (dropdown, grouped headers, max 24 total, shown from 1 character): Pages (≤6, matches mainMenu/action/keywords/submenu of `SEARCH_ITEMS`), Actions (≤4, `QUICK_ACTIONS` label/keywords), Deals (≤5, title or dealNumber; shows "amount MAD · stage"), Partners (≤5, name; breadcrumb type, "Supplier" for Vendor; email/phone or "No contact info"), Leads (≤5, name or companyName; "status · Score n"), Tickets (≤5, title; breadcrumb priority; status), Invoices (≤5, invoiceNumber or customerName; "amount MAD · status") | src/app/app.ts:1353-1459, 1040-1064 | —
- [x] S-040 | state | Page catalogue `SEARCH_ITEMS` (50 entries: Home, Sales ×3, Inbox, Marketing ×3, Partners ×3, Tasks ×2, Tickets, Analytics, AR ×4, AP ×6, Automation, Groups, Settings ×4, Bank ×3, Tax calendar, General Ledger ×9, Fixed assets, Document checklists, Missions, Inventory, Documents, Documents inbox), each with route, optional tab, description and keyword string (some French keywords) | src/app/app.ts:85-137 | —
- [x] S-041 | action | Quick actions in search: "New deal" (`new-deal`, /sales tab deals), "Log call" (`log-call`, /sales tab deals), "New ticket" (`new-ticket`, /tickets), "New partner" (`new-partner`, /partners tab Customer). Selecting sets `state.navigateTab`, `state.pendingQuickAction({id})` and navigates; the target page reads and clears it | src/app/app.ts:78-83, 1540-1545; consumers src/app/pages/sales.component.ts:2638, src/app/pages/partners.component.ts:1199, src/app/pages/tickets.component.ts:550 | —
- [x] S-042 | nav | Result navigation: page → route with `?tab=` (also sets `state.navigateTab`); deal → `/sales/deals/:id`; lead → `/partners/lead/:id`; partner → `/partners` with `?tab=<type>` (no param for Lead) and `state.partnersSubTab`; ticket → `/tickets/:id`; invoice → `/finance` (`?tab=Vendor` for vendor invoices) and `state.financeSubTab`. Query is cleared after selection | src/app/app.ts:1528-1570 | —
- [x] S-043 | action | Search keyboard: ArrowDown/ArrowUp wrap, Enter opens selection, Escape closes and blurs; mouse hover selects; click outside `.search-container` closes | src/app/app.ts:1506-1526, 1468-1473, 1051 | —
- [x] S-044 | state | Empty search state: `No results found for "<query>"` | src/app/app.ts:1065-1069 | —
- [x] S-045 | dialog | "Create" primary button (icon `add`) opens a menu: New Deal (/sales, tab deals, action `new-deal`), New Partner (/partners, tab Customer, `new-partner`), New Ticket (/tickets, `new-ticket`), New Task (/tasks, no action id), New Campaign (/marketing, no action id). Transparent backdrop closes it | src/app/app.ts:1075-1097, 1321-1335 | —
- [x] S-046 | action | Assistant button (icon `chat_bubble_outline`, title = i18n `assistant.title`) toggles the AI assistant panel | src/app/app.ts:1099-1107, 1243 | —
- [x] S-047 | action | "Messages" button (icon `mail_outline`) opens the drawer on the Inbox tab | src/app/app.ts:1108-1115, 1344-1347 | —
- [x] S-048 | action | "Notifications" bell with unread badge (count, "99+" above 99, aria label includes count) opens the drawer on Notifications and forces a refresh | src/app/app.ts:1116-1126, 1315, 1337-1342 | GET /notifications via ApiService.getNotifications
- [x] S-049 | api | Notification polling every 30 s while authenticated and the drawer is closed | src/app/app.ts:1668-1672 | GET /notifications
- [x] S-050 | nav | Avatar link (title "View Profile") → `/profile` | src/app/app.ts:1127-1134 | —

### 1.4 Notification / inbox drawer (`src/app/shared/notification-inbox-drawer.component.ts`)

- [x] S-051 | dialog | Right-side drawer (max-w-lg), transparent backdrop click closes; inputs `drawerType`, `open`; outputs `closed`, `switchType`, `notificationOpened` | src/app/shared/notification-inbox-drawer.component.ts:10-16, 166-171 | —
- [x] S-052 | action | Floating vertical tab switcher left of the drawer: "Notifications" and "Mail" buttons, each with its own unread badge ("9+" above 9) | src/app/shared/notification-inbox-drawer.component.ts:18-49 | —
- [x] S-053 | field-set | Header: icon + title "Notifications"/"Inbox", "<n> new" badge, "Mark all read" (only when unread > 0), Close | src/app/shared/notification-inbox-drawer.component.ts:51-71 | —
- [x] S-054 | state | Notifications states: "Loading notifications…"; error "Couldn't load notifications" + "Retry"; empty "No notifications / You're all caught up!" | src/app/shared/notification-inbox-drawer.component.ts:77-86, 111-115, 213-215 | GET /notifications (Retry)
- [x] S-055 | columns | Notification row: round icon by type (deal `monetization_on`, lead `person_add`, task `task_alt`, ticket `support_agent`, mention `alternate_email`, whatsapp `chat`, invitation `group_add` with accent colours), title, relative time ("Just now", "Nm ago", "Nh ago", "Nd ago", else "Mon D"), message, unread dot, unread rows tinted | src/app/shared/notification-inbox-drawer.component.ts:88-109, 221-280 | —
- [x] S-056 | api | DTO mapping: `type` lower-cased and limited to deal/lead/task/ticket/system/mention/whatsapp/invitation (else system); fields id, title, message, createdAt, isRead, relatedEntityId, relatedEntityType; list read from `page.content` | src/app/services/crm-state.service.ts:3886-3899; src/app/services/api.service.ts:884-888 | GET /notifications via ApiService.getNotifications
- [x] S-057 | action | Click a notification: mark read (optimistic) then navigate by `relatedEntityType || type`: LEAD → `/partners/lead/:id` (or `/partners`); TASK → `/tasks`; TICKET → `/tickets/:id` (or `/tickets`); DEAL → `/sales/deals/:id` (or `/sales`); WA_CONVERSATION → `/inbox?c=:id`; INVITATION → `/invite/accept?invitationId=:id`; others no navigation. Drawer closes | src/app/shared/notification-inbox-drawer.component.ts:207-211; src/app/services/crm-state.service.ts:3928-3964; src/app/app.ts:1697-1699 | POST /notifications/{id}/read via ApiService.markNotificationRead
- [x] S-058 | action | "Mark all read" on Notifications tab (optimistic) | src/app/shared/notification-inbox-drawer.component.ts:195-201; src/app/services/crm-state.service.ts:3966-3971 | POST /notifications/read-all via ApiService.markAllNotificationsRead
- [x] S-059 | columns | Inbox ("Mail") tab rows: sender initials avatar, sender, time, subject, preview, "New" tag, "Attachment" tag; click marks read; empty "No messages / Your inbox is empty". **Local-only signal that nothing ever fills** (`inboxMessages` starts `[]`, no API) — effectively always empty | src/app/shared/notification-inbox-drawer.component.ts:119-153, 217-219; src/app/services/crm-state.service.ts:3976-3986 | —

### 1.5 AI assistant panel (`src/app/shared/assistant-panel.component.ts`)

Reached from the top-bar button; rendered by `App` (not a route). Fully translated (`assistant.*`, 32 keys).

- [x] S-060 | dialog | Side panel (`drawer-panel`, non-modal): title, "New chat" button (only when there are turns; clears conversation and draft), Close button; Escape closes | src/app/shared/assistant-panel.component.ts:36-47, 177-180, 193-196 | —
- [x] S-061 | api | First open only: check whether the assistant is configured; `enabled` null (spinner) → true/false; error → false; false shows info alert `assistant.notSetUp` and hides the composer | src/app/shared/assistant-panel.component.ts:51-55, 132, 165-175 | GET /assistant/status via AssistantApi.status
- [x] S-062 | state | Empty conversation: intro text + 3 starter buttons (`assistant.starter.owed`, `.supplierBills`, `.toCheck`) that send their translated text | src/app/shared/assistant-panel.component.ts:25, 56-62, 189-191 | —
- [x] S-063 | form | Composer: textarea `message` (2 rows, maxlength 4000, placeholder `assistant.placeholder`); Enter sends, Shift+Enter newline; send button disabled when busy or blank | src/app/shared/assistant-panel.component.ts:132-140, 182-187 | —
- [x] S-064 | api | Send: append user turn, POST the **whole conversation** (excluding failed turns) as `{messages:[{role,content}]}`; 120 s timeout, no retry; reply `{reply, proposals, lookedUp}`; 409 → set `enabled=false`; other errors append a red assistant turn with server `detail` or `assistant.error`; auto-scroll to bottom; conversation lives in memory only | src/app/shared/assistant-panel.component.ts:198-234; src/app/services/domains/assistant.service.ts:50-55 | POST /assistant/chat via AssistantApi.chat
- [x] S-065 | state | Turn rendering: user bubble right (accent), assistant bubble left, "looked up: a, b" line (`assistant.lookedUp`), three pulsing dots + `assistant.thinking` while busy | src/app/shared/assistant-panel.component.ts:64-74, 121-127 | —
- [x] S-066 | dialog | Proposal card "task": title, priority (URGENT/MEDIUM/LOW, default MEDIUM), due date (dd/mm/yyyy fr-FR), partner name resolved from `contact_id` | src/app/shared/assistant-panel.component.ts:77-84, 237-261, 323-326 | —
- [x] S-067 | dialog | Proposal card "invoice_reminders": text with count and channel (default "email"), first 5 invoices (number · customer, owed amount "x,xx MAD", due date), "+n more" line; "nothing to send" text when the server-checked list is empty | src/app/shared/assistant-panel.component.ts:86-98, 104-105, 245-252 | —
- [x] S-068 | action | Card buttons "Confirm"/"Dismiss" shown only when allowed: task needs `TASKS_CREATE`, reminders need `INVOICES_WRITE`; otherwise `assistant.noRight`. States pending → busy → done (success badge) / dismissed (neutral badge); failure returns to pending with error toast. Only proposal kinds `task` and `invoice_reminders` are kept | src/app/shared/assistant-panel.component.ts:100-113, 212-213, 263-279, 317-321 | —
- [x] S-069 | api | Confirm task: body `{title, priority, status:'TODO', assignedByUserId: me, assignedToUserId: me, dueDate?, relatedEntityType:'PARTNER'?, relatedEntityId?}`; success toast `assistant.taskCreated` | src/app/shared/assistant-panel.component.ts:281-294 | POST /tasks via AssistantApi.createTask
- [x] S-070 | api | Confirm reminders: `{invoiceIds, channel?}`; `sent > 0` → done + toast `assistant.remindersSent {n}`; `sent == 0` → error toast `assistant.remindersNoneSent` | src/app/shared/assistant-panel.component.ts:295-314; src/app/services/domains/assistant.service.ts:61-63 | POST /invoices/reminders via AssistantApi.sendReminders

### 1.6 Support modal (`src/app/shared/support-modal.component.ts`)

Hard-coded English; the `support.*` i18n keys exist but are unused here.

- [x] S-071 | dialog | "Help & Support" modal (`modal-lg`), close button; `openModal()` resets every field | src/app/shared/support-modal.component.ts:65-79, 279-293 | —
- [x] S-072 | field-set | "Which feature has a problem?" — text search over the modal's **own** `SEARCH_ITEMS` copy (26 entries, older than the shell's: includes a stale `/leads` route and "Finance" naming); dropdown ≤12 results (icon, menu, submenu, description), "No results found", clear button once a feature is selected; optional | src/app/shared/support-modal.component.ts:23-50, 82-128, 268-315 | —
- [x] S-073 | field-set | "Contact via": two toggle buttons Email (default) / WhatsApp | src/app/shared/support-modal.component.ts:131-161, 262 | —
- [x] S-074 | field-set | "Describe the bug or request": textarea, 4 rows, required (submit disabled while blank) | src/app/shared/support-modal.component.ts:164-172, 223 | —
- [x] S-075 | field-set | "Attachments": drag-and-drop zone + click to pick, multiple, accept `image/*,video/*,.pdf,.doc,.docx`, hint "PNG, JPG, MP4, PDF up to 10MB" (no size check enforced); list with type icon, name, size, remove; de-duplicated by name + size. **Files are never uploaded** — only their names/sizes are quoted in the message | src/app/shared/support-modal.component.ts:175-218, 325-374 | —
- [x] S-076 | action | Submit "Send via Email/WhatsApp": Email → `window.open('mailto:<support address>?subject=[Support] <feature> Issue&body=…')`; WhatsApp → `window.open('https://wa.me/<number>?text=…')` where the number is a **placeholder** (`212XXXXXXXXX`). No backend call | src/app/shared/support-modal.component.ts:221-228, 376-398 | —
- [x] S-077 | state | Success view: "Thank you!" + text + "Done" button | src/app/shared/support-modal.component.ts:232-247 | —

### 1.7 Toasts and confirm dialog

- [x] S-078 | state | Toast stack (`aria-live=polite`): types success (default)/error/info/warning with icons `check_circle`/`error`/`warning`/`info`; auto-dismiss 3000 ms (overridable `duration`); hover pauses, leave resumes with remaining time; optional "Undo" button; optional custom action button; dismiss ×; message rendered through `[innerHTML]`; error toasts get `role=alert` | src/app/shared/toast.component.ts:11-37, 68-86; src/app/services/toast.service.ts:28-95 | —
- [x] S-079 | dialog | Global confirm dialog driven by `ConfirmService.ask({title, message?, confirmLabel?, cancelLabel?, danger?})` → Promise<boolean>; default labels "Cancel" and "Confirm" / "Delete" (danger); a second request cancels the first; Escape and backdrop click cancel; confirm button auto-focused. Mounted only inside the authenticated shell | src/app/shared/ui/confirm-dialog.component.ts:8-56; src/app/shared/ui/confirm.service.ts:3-36; src/app/app.ts:1182 | —

### 1.8 Module hub

Route: `/m/:key`, guard `authGuard` (`src/app/app.routes.ts:32`). Not linked from the sidebar in normal use (see S-025); reachable by URL and as the fallback target when a module has no visible item.

- [x] S-080 | nav | Page header = section label + module subtitle; grid of cards (min 260px columns), one per visible item of the module: icon, label, hint, chevron; links with the same `?tab=` rule as the sidebar | src/app/pages/module-hub.component.ts:17-33, 58-66 | —
- [x] S-081 | state | Empty states: no visible item → lock icon "Nothing here for your role / Ask an admin for access to this module."; unknown key → "Module not found / Pick a module in the sidebar." | src/app/pages/module-hub.component.ts:35, 38 | —

### 1.9 Language and theme

- [x] S-082 | state | Boot language = localStorage `bento_lang` if supported, else browser language prefix if supported, else `en`. Supported: `en` (ltr), `fr` (ltr), `ar` (rtl) | src/app/services/translation.service.ts:13, 44-50; src/app/core/i18n/language.ts:4-30 | —
- [x] S-083 | state | Applying a language: fetch `/i18n/<lang>.json` once (cached per language), set `<html dir>` and `<html lang>`, store `bento_lang`; `isLoading` signal while fetching | src/app/services/translation.service.ts:56-89; src/app/core/i18n/http-translation-loader.ts:14-16 | GET /i18n/{lang}.json (static asset)
- [x] S-084 | state | `t(key, params)`: current dictionary → cached `en` dictionary → raw key; `{{token}}` interpolation; `translate` pipe is impure and tracks `currentLang` | src/app/services/translation.service.ts:94-105; src/app/pipes/translate.pipe.ts:4-16 | —
- [x] S-085 | state | The signed-in user's saved `language` overrides the boot language (effect in state); invalid values fall back to `en` | src/app/services/crm-state.service.ts:5009-5016, 2487 | —
- [x] S-086 | action | Staff language switcher: "Interface Language" select on the profile page listing `nativeLabel (code)`; saves to the server, then the effect above applies it | src/app/pages/user-profile.component.ts:246-257, 520-533; src/app/services/crm-state.service.ts:2150-2180 | PATCH /users/me via ApiService.updateOwnProfile
- [ ] S-087 | state | Theme: inline script in `index.html` applies localStorage `bento_theme` (`dark` → `data-theme=dark`; `system` → attribute removed so `prefers-color-scheme` applies; anything else → `light`) before paint; state re-applies on boot and on change; theme is **local only** (no backend column) | src/index.html:15-32; src/app/services/crm-state.service.ts:1186-1219, 5022-5028; src/styles.css:303-305, 398 | —
- [x] S-088 | state | RTL support is CSS-level: logical properties plus explicit `[dir='rtl']` rules for selects and switches; portal chevrons use `rtl:rotate-180`. The staff sidebar uses physical `left`/`border-right`/`margin-left` in places | src/styles.css:748, 1138, 1156; src/app/app.ts:161, 394, 842-844 | —

---

## 2. Core

### 2.1 Guards

- [x] S-089 | state | `authGuard`: returns `true` when `state.isAuthenticated()`, else plain `false` (no redirect; the shell shows login instead) | src/app/core/guards/auth.guard.ts:5-16 | —
- [x] S-090 | state | `guestGuard`: allows when **not** authenticated, else redirects to `/` (used by `/onboarding`) | src/app/core/guards/guest.guard.ts:5-14 | —
- [x] S-091 | state | `permissionGuard(flag)`: not authenticated → `/`; `state.currentUserPermissions()[flag]` true → allow; else `/`. **Does not wait** for `/auth/me`, so on a hard refresh before users load it evaluates against all-false defaults | src/app/core/guards/permission.guard.ts:6-21 | —
- [x] S-092 | state | `authorityGuard(...authorities)`: not authenticated → `/`; if `currentUserStatus !== 'pending'` decide now (any-of `hasAuthority`, else `/`); if pending, wait for the status to leave `pending` (max 15 s, timeout → `/`) then decide | src/app/core/guards/authority.guard.ts:16-37 | —
- [x] S-093 | nav | Guard usage in routes: `permissionGuard('canManageUsers')` on `/settings/users`; `permissionGuard('canManageTeams')` on `/settings/teams`; `authorityGuard` on `/inbox` (WHATSAPP_READ), `/drive` (FILES_READ), `/inbox-documents` and `/tax-calendar` (INVOICES_READ or PAYMENTS_READ), `/bank` and `/finance/expense-reports[/:id]` (PAYMENTS_READ), `/ledger`, `/assets`, `/receivables/balances[/:partnerId]`, `/payables/balances[/:partnerId]` (LEDGER_READ), `/checklists`, `/missions` (PARTNERS_READ), `/finance/delivery-notes` (INVOICES_READ), settings `whatsapp` (WHATSAPP_ADMIN), `inboxes` (INVOICES_READ or PAYMENTS_READ or ADMIN_ACCESS), `api-tokens` (API_TOKENS_MANAGE), `brands` (PARTNERS_WRITE), `categories` (TICKETS_WRITE or TASKS_WRITE). Unguarded public: `pay/:token`, `f/:token`, `portal/**` (own guards), `invite/accept`. There is **no wildcard/404 route** at the top level | src/app/app.routes.ts:7-79 | —

### 2.2 HTTP interceptor (`AuthInterceptor`)

- [x] S-094 | api | Staff requests: `withCredentials: true` on every request; `Authorization: Bearer <accessToken>` from localStorage **except** on `/auth/login`, `/auth/refresh` and `POST …/organizations` (signup), which must never carry a leftover token | src/app/core/interceptors/auth.interceptor.ts:39-46, 80-86 | —
- [x] S-095 | api | `Content-Type: application/json` forced on every request whose body is not `FormData` (multipart boundary left to the browser) | src/app/core/interceptors/auth.interceptor.ts:88-94 | —
- [x] S-096 | api | 401 handling: only when the request carried a token and is not an auth endpoint. If localStorage already holds a different access token → retry once with it. Otherwise start (or join) a single shared refresh, then retry the original request with the new token; refresh failure propagates to every waiter | src/app/core/interceptors/auth.interceptor.ts:48-61, 99-128 | POST /auth/refresh `{refresh_token}` via AuthApiService.refresh
- [x] S-097 | api | Refresh is serialised across tabs with Web Lock `bento-auth-refresh` (falls back to direct call when `navigator.locks` is missing); inside the lock, re-check whether another tab already rotated the token; store `access_token` and `refresh_token` (if present) in localStorage | src/app/core/interceptors/auth.interceptor.ts:15-16, 140-159, 180-186 | POST /auth/refresh
- [x] S-098 | state | Refresh failure logs the user out **only** when status is 401/403 **and** the stored refresh token is unchanged; 429/5xx/network errors keep the session | src/app/core/interceptors/auth.interceptor.ts:160-173 | —
- [x] S-099 | api | Portal requests (URL starts with `<apiUrl>/portal/`): never carry the staff token or `withCredentials`; carry `Bearer <portal token>` except on `/portal/auth/*`; JSON content type for non-FormData non-null bodies; a 401 with a token → `PortalSessionStore.expire()` (clear + go to `/portal/login`), no refresh | src/app/core/interceptors/auth.interceptor.ts:35-37, 64-78; src/app/portal/portal-session.ts:28-35, 104-108 | —

### 2.3 Base API, config and services

- [x] S-100 | api | `API_CONFIG.baseUrl = environment.apiUrl`; endpoint map for auth, organizations, invitations, users, partners, deals, proposals, invoices, tickets, tasks. `HTTP_CONFIG`: timeout 30 000 ms, retryAttempts 3, retryDelay 1000 ms | src/app/core/config/api-config.ts:3-76 | —
- [x] S-101 | api | `BaseApiService`: `get` retries up to 3× on status 0 / ≥500 with linear backoff (1 s × attempt); `get/post/patch/delete` retry a 429 after `X-Rate-Limit-Retry-After-Seconds` (min 1 s) only if ≤ 5 s, else fail; `put` and `getBlob` never retry; all have the 30 s timeout | src/app/core/services/base-api.service.ts:58-146 | —
- [x] S-102 | api | Error contract: every failure becomes `ApiClientError {status, message, detail, title, validationErrors[], organizations, body, error}`; message = server `detail` → `title` → Angular message; network errors status 0; string bodies are JSON-parsed when possible | src/app/core/services/base-api.service.ts:19-56, 152-181 | —
- [x] S-103 | api | `AuthApiService`: `login({email, password, organization_id?})`, `logout()` (unused), `refresh(refreshToken)`, `me()`; types `LoginResponse {access_token, refresh_token?, token_type?, expires_in?, user}`, `CurrentUser` (snake_case), `OrganizationChoice` | src/app/core/services/auth-api.service.ts:7-68 | POST /auth/login, POST /auth/logout, POST /auth/refresh, GET /auth/me
- [x] S-104 | api | `OrganizationApiService`: `create`, `me`, `update` (partial), `uploadLogo(file)` (FormData field `file`) | src/app/core/services/organization-api.service.ts:7-56 | POST /organizations, GET /organizations/me, PATCH /organizations/me, POST /organizations/me/logo
- [x] S-105 | api | `InvitationApiService`: `list`, `create`, `update`, `resend`, `revoke`, `preview(token)` (direct HttpClient, **no retry**), `accept`, `acceptLoggedIn(id)`, `getMyPendingInvitations`. Overrides `handleError` to rethrow the raw `HttpErrorResponse` (callers read `err.error.detail`) | src/app/core/services/invitation-api.service.ts:10-142 | GET/POST /invitations, PATCH /invitations/{id}, POST /invitations/{id}/resend, POST /invitations/{id}/revoke, GET /public/invitations?token=, POST /public/invitations/accept, POST /invitations/{id}/accept-logged-in, GET /invitations/my-pending
- [x] S-106 | api | `NativeService.takePhoto()`: Capacitor camera (source Camera, quality 85, URI result) → `File photo-<ts>.<ext>`; returns null in a browser or when cancelled. Consumer: documents inbox "take photo" button | src/app/core/services/native.service.ts:53-69; src/app/pages/inbound-documents.component.ts:350, 445-448 | —
- [x] S-107 | api | `NativeService.registerPush()` (native android/ios only): add listeners once; on `registration` store token in localStorage `bento_push_token` and send it; ask permission if in `prompt` state; register when granted | src/app/core/services/native.service.ts:75-104 | POST /devices `{platform, token}`
- [x] S-108 | nav | Push tap routing `pushRoute(entityType, entityId)`: DOCUMENT_REQUEST → `/checklists?open=<id>`; TAX_DEADLINE → `/tax-calendar`; INBOUND_DOCUMENT → `/inbox-documents`; MISSION → `/missions`; TASK → `/tasks`; TICKET → `/tickets/<id>`; DEAL → `/sales/deals/<id>`; LEAD → `/partners/lead/<id>`; WA_CONVERSATION → `/inbox?c=<id>`; INVOICE and SUPPLIER_BILLS → `/finance`; default `/` | src/app/core/services/native.service.ts:15-31, 89-92 | —
- [x] S-109 | api | `NativeService.unregisterPush()` at sign-out (native only, only if a token is stored), then remove `bento_push_token`; errors ignored | src/app/core/services/native.service.ts:107-118 | DELETE /devices (body `{token}`)
- [x] S-110 | state | Session start `state.startSession(LoginResponse)`: store `accessToken` (+ `refreshToken`), adopt the user (map snake_case → `CrmUser`, role via `BACKEND_TO_ROLE_ID`, unknown role → viewer), set `bento_current_user_id` then `bento_auth`, upsert into `users` with a new array, set status `loaded` | src/app/services/crm-state.service.ts:2417-2440, 2466-2520, 1302-1304 | —
- [x] S-111 | api | `ApiService` (root `services/api.service.ts`): one class for me/organization/users/teams/groups (+messages, meetings, stream URL)/partners (+contacts, activities, status history, customer card, ledger, lead KPI)/categories/brands/business types/deals (+activities)/proposals (+PDF, templates)/tasks/tickets (+tasks, comments)/invoices (+reminders, PDF)/purchase orders (+PDF)/campaigns (+WhatsApp, launch, recipients, stats, cancel follow-ups)/WhatsApp account (+mock, simulate reply)/automation rules/files/notifications/products. Paged endpoints unwrap `PageResponse.content`. Contains UI↔backend enum mappers for proposal, PO, automation trigger, task status/priority, campaign channel/status and deal stage | src/app/services/api.service.ts:17-250, 253-920 | see per-module audits; shell uses GET /auth/me, GET /organizations/me, GET /users, GET /users/directory, GET /teams, GET /groups, GET /notifications, POST /notifications/{id}/read, POST /notifications/read-all, PATCH /users/me
- [x] S-112 | state | `RelatedEntityService`: kinds list, `optionsFor(kind)` (partners by type, deals, proposals, POs `PO #id`, invoices `Invoice #id`, tickets, campaigns), `kindOfLink`, `labelOfLink` (falls back to kind label), `iconOfLink` (default `link`), `linkTo` | src/app/services/related-entity.service.ts:20-94 | —
- [x] S-113 | state | Shared cross-page signals in state that the shell writes: `navigateTab`, `pendingQuickAction`, `partnersSubTab`, `financeSubTab`, `breadcrumbLabel`; plus `globalCurrency` default `MAD` | src/app/services/crm-state.service.ts:1162-1180 | —

### 2.4 Build, config, tooling

- [x] S-114 | state | `angular.json`: builder `@angular/build:application`, entry `src/main.ts`, assets = everything in `public/`, styles `src/styles.css`; configurations `production` (default; budgets initial 500 kB warn / 1 MB error, component style 12 kB / 16 kB, `outputHashing: bundles`, replaces `environment.ts` with `environment.prod.ts`), `dev` (same budgets, replaces with `environment.dev.ts`), `development` (no optimisation, source maps); serve default `development`; test builder `@angular/build:unit-test` with `providersFile: src/test-providers.ts`; lint via `@angular-eslint/builder` on `src/**/*.ts` and `src/**/*.html`; analytics off | angular.json:19-116 | —
- [ ] S-115 | state | Environments (`environment.ts`, `.dev.ts`, `.prod.ts`): keys `production`, `apiUrl` only. `.env.example` states the app reads no `.env` file | src/environments/environment.ts:2-3; src/environments/environment.dev.ts:4-5; src/environments/environment.prod.ts:3-4; .env.example | —
- [ ] S-116 | state | `package.json` scripts: `ng`, `start` (ng serve), `dev` (ng serve --port 3000 --host 0.0.0.0 --allowed-hosts), `build`, `build:dev` (--configuration dev), `watch`, `test` (ng test → Vitest + jsdom), `lint`, `lint:design` (node scripts/design-lint.mjs), `lint:all`, `cap:sync`, `cap:android`, `cap:ios`. Notable deps: Angular 21 + CDK + Material (icons), Capacitor 8 (core, android, ios, camera, push-notifications), `motion`, `xlsx` (SheetJS CDN tarball), Tailwind 4 via `@tailwindcss/postcss` | package.json:4-54; .postcssrc.json | —
- [x] S-117 | state | Capacitor: appId `ma.bento.app`, appName `Bento`, webDir `dist/app/browser`, PushNotifications presentationOptions badge/sound/alert. Native `android/` and `ios/` folders are not in the repo (see `docs/mobile.md`) | capacitor.config.ts:7-17 | —
- [x] S-118 | state | `server/server.js` (Express, production container): env keys `PORT` (default 4000), `HOSTNAME`, `BACKEND_URL`; gzip; proxies every path under `/api` to the backend unchanged (502 JSON on upstream error); `/sw.js` → 404; static files from `dist` with 1-year immutable cache (index.html `no-cache`); SPA fallback for GET requests accepting HTML; final 404. Deps: express, compression, http-proxy-middleware | server/server.js:6-77; server/package.json | —
- [ ] S-119 | state | Dockerfile: Node 22 alpine, build arg `BUILD_CONFIGURATION` (default production), runtime copies `server/` + `dist/app/browser` → `./dist`, exposes 4000. CI: `.github/workflows/deploy.yml`; also `deploy.sh`, `docker-compose.yml`, `docker-compose.dev.yml` | Dockerfile | —
- [x] S-120 | state | ESLint flat config: TS files use eslint recommended + typescript-eslint recommended and stylistic + angular-eslint tsRecommended, inline-template processor, selector rules (directive `app` camelCase attribute, component `app` kebab-case element), unused vars ignore `^_`; HTML files use angular template recommended + accessibility | eslint.config.js:7-54 | —
- [ ] S-121 | state | Tests: Vitest globals (`tsconfig.spec.json` types `vitest/globals`); `src/test-providers.ts` gives every spec HttpClient + HttpClientTesting + an empty translation loader. In-scope specs: `app.spec.ts`, `core/guards/authority.guard.spec.ts`, `core/interceptors/auth.interceptor.spec.ts`, `portal/portal-auth.service.spec.ts`, `portal/portal.util.spec.ts`, `services/crm-state.service.spec.ts` | tsconfig.spec.json; src/test-providers.ts:8-23 | —
- [ ] S-122 | state | `index.html`: title "Bento", `<html lang="en" data-theme="light">`, favicon `/crm.webp`, `color-scheme` meta, **external scripts** Chart.js v4 from jsDelivr (global `Chart`) and Google Identity Services client (loaded but no Google sign-in code exists anywhere in `src`), theme bootstrap script | src/index.html:1-38 | —
- [x] S-123 | state | `public/`: `crm.webp` (favicon), `favicon.ico`, `logo.webp`, `i18n/en.json`, `i18n/fr.json`, `i18n/ar.json`. **No font files**: fonts come from Google Fonts (`Material Icons`, `Material Symbols Outlined`, `Instrument Sans` 400–600, `Geist Mono` 400/500) plus a local-face alias "Bento Spaces" for no-break/narrow spaces | src/styles.css:1-13, 37-38 | —
- [x] S-124 | state | i18n files: flat dotted keys, **2767 top-level keys in each of en/fr/ar**, identical key sets (0 missing, 0 extra). Namespaces by size (en): ledger 466, bank 231, missions 129, assets 95, portal 92, checklists 88, tax 83, recurring 82, drive 82, inventory 81, expenseReports 81, inboundDocs 80, expenses 65, common 60, waSettings 60, inbox 59, dashboard 58, advances 54, leads 52, template 43, deliveryNotes 42, inboxes 34, tokens 32, assistant 32, portalAccess 32, aging 29, automation 28, stockSettings 28, partnerStatement 28, sales 27, partnerBalances 27, profile 26, finance 26, login 24, brands 22, billing 20, pay 20, cash 20, nav 19, bills 18, payments 18, tasks 16, creditNotes 14, whatsapp 13, payLink 13, groups 11, customers 11, campaigns 11, vat 11, dimensions 10, support 8, onboarding 7, analytics 6, notifications 6, sharedFile 6, roles 5, orgSettings 4, paginator 4, teams 4, calendar 3, users 3, lang 3, tickets 2, invoices 2, invite 1. One malformed entry: top-level key `invoices` is a nested **object** `{markPaidFailed}` instead of a flat `invoices.markPaidFailed` string | public/i18n/en.json | —
- [x] S-125 | state | `src/styles.css` (1445 lines): Tailwind 4 `@import`, `@source` globs, `dark` custom variant on `[data-theme="dark"]`, `@theme` tokens (fonts, weights 550), `:root` light tokens incl. `--nav-blue*`, `--sidebar-width` 240px, `--topbar-height` 56px, `--content-padding` 24px, control heights 36/28/40; dark tokens for `prefers-color-scheme` (system) and `[data-theme=dark]`; `@layer base`; `@layer components` (`.btn-*`, `.card`, `.input-field`, `.badge`, `.modal`, `.tabs`, `.alert`, `.toast`, `.progress`, `.option-card`, `.drawer-panel`, …). `scripts/design-lint.mjs` polices it | src/styles.css:14-17, 36-38, 169-281, 303-431, 493, 597 | —

---

## 3. Auth and public flows

### 3.1 Staff login

Reached: any URL while signed out (except `/onboarding*`, `/invite*`, `/pay/*`, `/f/*`, `/portal*`). Guards: none (rendered by `App`). Translated (`login.*`, 24 keys).

- [x] S-126 | field-set | Card: brand mark + "Bento"; title `login.title`, subtitle `login.subtitle`; error banner | src/app/pages/login.component.ts:417-422, 490-497 | —
- [x] S-127 | form | Login form: `email` (type email, required, autocomplete email, trimmed), `password` (type password/text, required, autocomplete current-password, **not trimmed**); client check both non-empty else `login.errorRequired`; submit label `login.signIn` / `login.signingIn` (disabled while loading) | src/app/pages/login.component.ts:499-547, 586-599 | POST /auth/login `{email, password}` via AuthApiService.login
- [x] S-128 | action | Show/hide password toggle (icons `visibility`/`visibility_off`, aria `login.showPassword`/`login.hidePassword`, `tabindex=-1`) | src/app/pages/login.component.ts:527-535, 572-574 | —
- [x] S-129 | action | "Forgot password" link (`login.forgotPassword`) — **dead**: no click handler, href or routerLink | src/app/pages/login.component.ts:537 | —
- [x] S-130 | nav | Footer: `login.newToBento` + link `login.createOrg` → `/onboarding` | src/app/pages/login.component.ts:549-552 | —
- [x] S-131 | state | Error mapping: 429 → `login.errorRateLimit`; status 0 or ≥500 → `login.errorServer`; else server `detail` or `login.errorInvalid` | src/app/pages/login.component.ts:631-639 | —
- [x] S-132 | state | Success: `state.startSession(response)` then `router.navigate(['/'], {onSameUrlNavigation: 'reload'})` (needed because the guard left the router at `/`). The user always lands on `/`, not on the URL originally requested | src/app/pages/login.component.ts:666-674 | —
- [x] S-133 | state | Multi-organization detection: if the login **error** body carries a non-empty `organizations` array (looked up on `err.organizations`, `err.body.organizations`, `err.error.organizations`, or a JSON string in `err.error`), switch to the workspace picker instead of showing an error | src/app/pages/login.component.ts:604-629 | —
- [x] S-134 | dialog | Workspace picker (same card): title `login.selectWorkspace`, description `login.multipleWorkspacesDesc`, info box `login.singleOrgTitle` + `login.singleOrgNotice`; one button per organization: logo (resolved URL) or first letter, name, role chip, `login.joinedDate` and `login.lastActive` dates (mediumDate), spinner on the chosen one; click re-submits with `organization_id`; "Back to login" (`login.backToLogin`) | src/app/pages/login.component.ts:424-488, 576-584, 644-664 | POST /auth/login `{email, password, organization_id}`

### 3.2 New organization / join (`/onboarding`)

Route: `/onboarding` (`src/app/app.routes.ts:8`), guard `guestGuard` (signed-in users are sent to `/`). Hard-coded English (the 7 `onboarding.*` keys are unused). Hidden param: `?token=<invitation token>` switches to Join mode and loads the preview (`onboarding.component.ts:451-458`).

- [x] S-135 | action | Mode switcher: "Create Organization" (default) / "Join Organization"; switching clears the error | src/app/pages/onboarding.component.ts:41-59, 460-463 | —
- [x] S-136 | form | Create, step 1 "Create your account" (2-dot step indicator): Full name (text, required), Work email (email, required), Password (password, required, minlength 12, hint "Minimum 12 characters, including at least one letter and one number"), Confirm password (required). "Continue" validates: all filled ("Please fill in all fields"), length ≥ 12, regex at least one letter and one digit, passwords match | src/app/pages/onboarding.component.ts:62-143, 552-573 | —
- [x] S-137 | form | Create, step 2 "Set up your organization": Organization name (text, required — "Please enter your organization name"), Industry (select: Technology, Finance, Consulting, Logistics, Retail, Education, Healthcare, Other), "Take sold goods out of stock when" (select: The invoice is sent / The deal is won / Only when I record it; default follows industry — logistics → DEAL_WON; consulting, finance, education, healthcare → MANUAL; else INVOICE_SENT — until the user picks one), Timezone (text, default browser zone, blank → UTC), Currency (select: USD, EUR, GBP, MAD, CAD, AUD; default USD). Buttons "Back", "Create workspace" / "Creating workspace..." | src/app/pages/onboarding.component.ts:13-27, 147-237, 429-440, 575-583 | —
- [x] S-138 | api | Submit: create organization with `{name, industry, timezone, default_currency, stock_issue_trigger, admin_name, admin_email, admin_password}`; on success seed `state.organization` (initials from name, random palette colour) then auto-login and go to `/`; if auto-login fails show "Your workspace was created. Please sign in to continue." and go to `/`; creation error message taken from `error` string / `detail` / `message` / `error` / `validation_errors[0]` / `errors[0]`, else generic text | src/app/pages/onboarding.component.ts:585-649 | POST /organizations via OrganizationApiService.create; POST /auth/login via AuthApiService.login
- [x] S-139 | form | Join, step A "Join an organization": "Invitation link or token *" (text, required; accepts a full URL or bare token — token extracted from `?token=`), button "Find Invitation" / "Verifying invitation…" (disabled when blank) | src/app/pages/onboarding.component.ts:241-278, 465-507 | GET /public/invitations?token= via InvitationApiService.preview
- [x] S-140 | form | Join, step B "Join <org>": summary box (Workspace, Role badge, Team if any, inviter sentence); Work email (disabled, from invitation), Full name (required, prefilled from invitation), Phone (tel, optional), Password (required, min 8), Confirm password (required). Validation messages: "Please enter your full name", "Password must be at least 8 characters", "Passwords do not match". Buttons "Back" (clears preview), "Join <org>" / "Joining…" | src/app/pages/onboarding.component.ts:279-396, 509-530 | —
- [x] S-141 | api | Join submit: `{token, display_name, password, phone?}`; success → `startSession` then **full page load** `window.location.href = '/'`; error → server `detail`/`message` or generic | src/app/pages/onboarding.component.ts:531-549 | POST /public/invitations/accept via InvitationApiService.accept
- [x] S-142 | nav | Footer "Already have an account? Sign in" → `/` | src/app/pages/onboarding.component.ts:399-402 | —

### 3.3 Invitation acceptance (`/invite/accept`)

Route: `/invite/accept` (`src/app/app.routes.ts:17`), **no guard** on purpose. Query params: `token` (emailed link) or `invitationId` (in-app notification). Rendered bare when signed out (path starts with `/invite`), **inside the staff shell when signed in**. Hard-coded English.

- [x] S-143 | api | On load: if an `accessToken` exists, fetch the current user first (errors ignored). Then resolve the invitation: `token` → public preview; else `invitationId` → my pending invitations (match by id, else first); else signed in with neither → first pending invitation; else invalid | src/app/pages/invite-accept.component.ts:305-403 | GET /auth/me; GET /public/invitations?token=; GET /invitations/my-pending
- [x] S-144 | state | States: spinner "Checking your invitation…"; invalid card (icon `link_off`, "This invitation isn't valid", explanation, button "Go to sign in" → `/`) | src/app/pages/invite-accept.component.ts:47-74, 469-471 | —
- [x] S-145 | field-set | Header "Join <org>" + inviter sentence; role box: "Your role" badge (labels Admin / Manager / Salesperson / Support Specialist / Viewer), Team row if any, role blurb (5 fixed texts); warning "Single Organization Notice: joining … will leave any current workspace"; footer "This invitation expires <long date>" ("soon" if unknown) | src/app/pages/invite-accept.component.ts:11-25, 78-117, 251-253, 282-296 | —
- [x] S-146 | action | One-click accept, shown when the signed-in user's email equals the invitation email (case-insensitive): "You are signed in as <email>", button "Accept & Join <org>" / "Joining workspace…"; success → `startSession` + `window.location.href = '/'`; link "Or set a new password for this workspace" reveals the form, with "Return to 1-click join" to go back; if no invitation id is known, show an error and reveal the form | src/app/pages/invite-accept.component.ts:125-160, 238-248, 298-303, 405-428 | POST /invitations/{id}/accept-logged-in via InvitationApiService.acceptLoggedIn
- [x] S-147 | form | Password form: Work email (disabled), Full name (required, prefilled), Phone (tel, optional), Password (required, min 8), Confirm password (required); same three validation messages as S-140; submit "Join <org>" / "Joining…"; success → `startSession` + router navigate `/`; error → server `detail` or generic. Note: uses the `token` only, so it cannot succeed when arriving with `invitationId` alone | src/app/pages/invite-accept.component.ts:162-236, 430-467 | POST /public/invitations/accept via InvitationApiService.accept

### 3.4 Pay-by-Link (`/pay/:token`)

Route: `/pay/:token` (`src/app/app.routes.ts:12`), no guard, always bare. Translated (`pay.*`, 20 keys). Hidden query params: `?mock=<session>` (test gateway) and `?status=success` (return from checkout).

- [x] S-148 | api | Load public invoice by token; spinner while loading; any error → "not found" card (`pay.notFound`, `pay.notFoundHint`, icon `link_off`) | src/app/pages/pay.component.ts:24-33, 161-189 | GET /public/pay/{token} via PaymentsApi.publicInvoice
- [x] S-149 | field-set | Invoice card: accent bar (organization `accentColor`), logo (`/files/public/{logoFileId}`), organization name, `pay.invoice {number}`, test-mode info alert when `testMode` | src/app/pages/pay.component.ts:35-50; src/app/services/domains/payments.service.ts:83-85 | GET /files/public/{id} (image src)
- [x] S-150 | state | Status views: PAID or just paid → check icon, `pay.paidTitle`, `pay.paidHint {org}`; confirming (returned with `status=success`, invoice still OPEN) → spinner + `pay.confirming`, re-poll every 2 s up to 10 times; CANCELLED → `pay.cancelled` + hint; otherwise amount due | src/app/pages/pay.component.ts:52-71, 155-158, 176-182 | GET /public/pay/{token} (poll)
- [x] S-151 | field-set | Amount block: `pay.amountDue`, remaining (fr-MA currency format, default MAD), `pay.dueOn {date}` (fr-FR), `pay.alreadyPaid {paid, total}` when partially paid | src/app/pages/pay.component.ts:72-81, 233-239 | —
- [x] S-152 | action | "Pay by card" button (`pay.payByCard {amount}`): request checkout URL; same-origin URL (test gateway) → in-app navigation and show the test form; otherwise `window.location.assign(url)`; error → server `detail` or `pay.error` | src/app/pages/pay.component.ts:95-103, 191-209, 227-231 | POST /public/pay/{token}/checkout via PaymentsApi.checkout
- [x] S-153 | form | Test card form (only with `?mock=`): three **read-only** inputs prefilled with the provider's published test card number, expiry and CVC; button `pay.payNow {amount}` completes the test payment, sets just-paid, strips query params (replaceUrl) and reloads | src/app/pages/pay.component.ts:83-94, 211-225 | POST /public/pay/{token}/mock-complete `{sessionId}` via PaymentsApi.completeTestPayment
- [x] S-154 | columns | Invoice lines: description, "× quantity" when ≠ 1, amount; total row `pay.totalTtc` | src/app/pages/pay.component.ts:106-124 | —
- [x] S-155 | export | "Download PDF" link (new tab) and footer `pay.securedBy` | src/app/pages/pay.component.ts:126-131; src/app/services/domains/payments.service.ts:79-81 | GET /public/pay/{token}/pdf

### 3.5 Shared drive file (`/f/:token`)

Route: `/f/:token` (`src/app/app.routes.ts:14`), no guard, always bare. Translated (`sharedFile.*`, 6 keys).

- [x] S-156 | api | Load file metadata by token; spinner; on error show `sharedFile.notFound`/`notFoundHint` for 404/410/400, else `sharedFile.error`/`errorHint` (icon `link_off`) | src/app/pages/shared-file.component.ts:19-22, 37-42, 58-66 | GET /public/files/{token} via DriveApi.publicFile
- [x] S-157 | export | File card: icon (`picture_as_pdf` for PDFs else `description`), file name, size (`formatBytes`), "Download" link button, `sharedFile.expires {date}` (fr-FR date + time) | src/app/pages/shared-file.component.ts:23-36, 60, 70-76 | GET /public/files/{token}/download (plain href via DriveApi.publicDownloadUrl)

### 3.6 Flows that do not exist

- [x] S-158 | state | Staff email verification: absent in front end and API (no endpoint in `AuthController`) | bento-api:auth/controller/AuthController.java:33-95 | —
- [x] S-159 | state | Staff forgot/reset password: absent (dead link only, S-129); no API endpoint | src/app/pages/login.component.ts:537 | —
- [x] S-160 | state | Public lead intake form: absent in front end and API (see section 0) | bento-api:common/config/SecurityConfig.java:60-104 | —
- [x] S-161 | state | Google sign-in: GIS script is loaded in `index.html` but no code uses it | src/index.html:14 | —

---

## 4. Client portal (`src/app/portal`)

Separate session (localStorage `bento_portal_token`, `bento_portal_me`), separate guards, no staff shell. Fully translated (`portal.*` 92 keys, plus `checklists.*`, `missions.*`, `tax.*` keys). Staff-side management of portal accounts (`/client-portal/accounts`) is outside this file.

### 4.1 Routes, guards, session

- [x] S-162 | nav | Routes under `/portal`: `login` (portalGuestGuard), `forgot` (open), `accept` (open, data mode `accept`), `reset` (open, data mode `reset`), then shell (portalGuard) with children `''` home, `invoices`, `checklists`, `checklists/:id`, `missions`, `tax`, `**` → redirect to `''` | src/app/portal/portal.routes.ts:8-28 | —
- [x] S-163 | state | `portalGuard`: signed in → allow, else redirect `/portal/login`. `portalGuestGuard`: signed in → redirect `/portal`, else allow | src/app/portal/portal.guard.ts:6-15 | —
- [x] S-164 | state | `PortalSessionStore`: `signedIn` = token present; `start(session)` stores token + `me` (tolerates private mode); `setMe`; `clear`; `expire()` = clear + navigate `/portal/login`. `PortalMe {id, email, displayName, partnerId, companyName, organizationId, firmName, firmLogoUrl}`; `PortalSession {token, expiresInSeconds, me}` — no refresh token | src/app/portal/portal-session.ts:6-109 | —
- [x] S-165 | state | Shared auth frame for login/forgot/accept/reset: lock chip + `portal.title`, language select, card with heading/subheading and projected content | src/app/portal/portal-auth-frame.component.ts:10-33 | —
- [x] S-166 | action | Portal language switcher: compact select listing `EN`/`FR`/`AR`; applies immediately via `TranslationService.setLanguage` (stored in `bento_lang`, shared with the staff app; not saved server-side) | src/app/portal/portal-language.component.ts:10-24 | GET /i18n/{lang}.json

### 4.2 Portal login (`/portal/login`)

- [x] S-167 | form | Fields: email (type email, required, autocomplete username, trimmed on send), password (required, autocomplete current-password); submit `portal.login.submit` / `portal.login.signingIn`, disabled when busy or either field empty; inline error = server `detail` or `portal.login.failed` | src/app/portal/portal-login.component.ts:32-41, 58-77 | POST /portal/auth/login `{email, password, organizationId|null}` via PortalAuthService.login
- [x] S-168 | dialog | Firm chooser: when the **success** response has no `token` but a `firms` list, show one row button per firm (`firmName`), subheading `portal.login.chooseFirm`; click re-submits with that `organizationId`; "Back" link clears the list | src/app/portal/portal-login.component.ts:19-30, 62-69; src/app/portal/portal-auth.service.ts:30-39 | POST /portal/auth/login
- [x] S-169 | nav | Success → `/portal`; link `portal.login.forgot` → `/portal/forgot` | src/app/portal/portal-login.component.ts:42, 65-66 | —

### 4.3 Forgot password (`/portal/forgot`)

- [x] S-170 | form | Field: email (required); submit `portal.forgot.submit` (disabled when busy/empty); on success always shows the neutral `portal.forgot.sent` alert (API answers 204 whether or not the account exists); error → `detail` or `portal.error`; link `portal.toLogin` → `/portal/login`. Not guest-guarded | src/app/portal/portal-forgot.component.ts:18-53 | POST /portal/auth/forgot `{email}` via PortalAuthService.forgot

### 4.4 Accept invitation / reset password (`/portal/accept`, `/portal/reset`)

Query param: `token` (required). Open even with an existing session.

- [x] S-171 | form | No token → danger alert `portal.linkInvalid` + link to login. Otherwise: Display name (accept mode only, optional, maxlength 120), New password (required), Confirm password (required); hint `portal.passwordHint {n: 8}`; live errors `portal.passwordTooShort` (< 8) or `portal.passwordMismatch`; submit `portal.accept.submit` / `portal.reset.submit` / `portal.saving`, disabled unless length ≥ 8 and equal. Titles/subtitles `portal.<mode>.title|subtitle` | src/app/portal/portal-password.component.ts:22-47, 57-74; src/app/portal/portal-auth.service.ts:19 | —
- [x] S-172 | api | Submit: accept → `{token, password, displayName|null}`; reset → `{token, password}`; both return a session that is started immediately, then navigate `/portal`; error → `detail` or `portal.linkFailed` | src/app/portal/portal-password.component.ts:76-93; src/app/portal/portal-auth.service.ts:42-55 | POST /portal/auth/accept, POST /portal/auth/reset via PortalAuthService

### 4.5 Portal shell

- [x] S-173 | nav | Header: firm logo (`firmLogoUrl`, relative paths prefixed with the API host) or `business` chip, firm name (or `portal.title`), company name or email; links to `/portal`; language select; sign-out button (icon `logout`, label hidden on phones) | src/app/portal/portal-shell.component.ts:12-17, 28-45 | —
- [x] S-174 | nav | Navigation, 5 entries: Home `/portal` (exact), Checklists `/portal/checklists`, Invoices `/portal/invoices`, Missions `/portal/missions`, Tax `/portal/tax`; tab row on ≥ sm screens, fixed bottom bar with short labels (`portal.nav.checklistsShort`, `portal.nav.taxShort`) on phones | src/app/portal/portal-shell.component.ts:46-70, 82-88 | —
- [x] S-175 | api | On shell init refresh `me` (firm name/logo may have changed) | src/app/portal/portal-shell.component.ts:90-93 | GET /portal/me via PortalApi.me
- [x] S-176 | action | Sign out: clear the portal session locally and go to `/portal/login` (no API call) | src/app/portal/portal-shell.component.ts:95-97; src/app/portal/portal-auth.service.ts:57-60 | —

### 4.6 Portal pages

- [x] S-177 | api | **Home** (`/portal`): greeting `portal.home.hello {name}` (display name or email), subtitle with firm; loads summary and updates `me`; spinner / error alert | src/app/portal/pages/portal-home.component.ts:17-22, 74-97 | GET /portal/home via PortalApi.home
- [x] S-178 | field-set | Home cards (each a link): Documents → `/portal/checklists` (`documentsMissing`, warning colour when > 0, text missing/none); Amount due → `/portal/invoices` (`amountDue` as money, `openInvoices` count, red `overdueInvoices` when > 0); Next tax deadline → `/portal/tax` (date + `tax.kind.<kind>`, or "—" + `portal.home.noTax`); Missions → `/portal/missions` (`missionsInProgress`) | src/app/portal/pages/portal-home.component.ts:24-73 | —
- [x] S-179 | columns | **Invoices** (`/portal/invoices`): card per invoice — `portal.invoices.number {number}`, invoice date, due date (red when late), status badge (`portal.invoiceStatus.<status>`; shown as OVERDUE when owed > 0 and due date < today and not PAID; badge colours PAID success, OVERDUE danger, PARTIALLY_PAID info, CANCELLED neutral, else warning), amount = owed if > 0 else total (label owed/total), "of total" line when partially paid; empty `portal.invoices.empty` | src/app/portal/pages/portal-invoices.component.ts:17-52, 68-97; src/app/portal/portal.util.ts:27-35 | GET /portal/invoices via PortalApi.invoices
- [x] S-180 | export | Invoice "PDF" button: download blob saved as `facture-<number or id8>.pdf` (unsafe characters → `_`); busy per row | src/app/portal/pages/portal-invoices.component.ts:46, 75-84; src/app/portal/portal-api.service.ts:74-76, 110-119 | GET /portal/invoices/{id}/pdf via PortalApi.invoicePdf
- [x] S-181 | action | Invoice "Pay" button (only when `payUrl`): opens the public pay page in a new tab | src/app/portal/pages/portal-invoices.component.ts:47-49 | — (link to /pay/:token)
- [x] S-182 | columns | **Checklists** (`/portal/checklists`): sorted OPEN, COMPLETE, CANCELLED; card link per checklist — title, period, due date (red when overdue), badge (non-OPEN → `checklists.status.<status>`; OPEN with missing → `portal.checklists.toSend {n}`; else `portal.checklists.beingChecked`), progress bar (accepted/items, green at 100 %), `checklists.acceptedOf {done,total}`; empty state | src/app/portal/pages/portal-checklists.component.ts:17-46, 58-70; src/app/portal/portal.util.ts:22-25 | GET /portal/checklists via PortalApi.checklists
- [x] S-183 | field-set | **Checklist detail** (`/portal/checklists/:id`): back link; title, period, due date, progress, optional note card; per item: label, "optional" tag when not required, status badge (`portal.itemStatus.<status>`: ACCEPTED success, RECEIVED info, REJECTED danger, else warning), rejection reason alert (`reviewNote`), received hint; file hint text; success/error alerts | src/app/portal/pages/portal-checklist-detail.component.ts:20-66, 89-92, 128-134; src/app/portal/portal.util.ts:12-19 | GET /portal/checklists/{id} via PortalApi.checklist
- [x] S-184 | import | Item "Send" / "Send again" / "Sending…" button: only when the checklist is OPEN and the item is MISSING or REJECTED; hidden file input, accept `application/pdf,image/*`, single file, multipart field `file`; response replaces the whole detail; success alert `portal.checklists.sent {label}` | src/app/portal/pages/portal-checklist-detail.component.ts:57-61, 67, 94-119; src/app/portal/portal.util.ts:5-10; src/app/portal/portal-api.service.ts:86-90 | POST /portal/checklist-items/{id}/file via PortalApi.upload
- [x] S-185 | export | Item file button (file name or `portal.checklists.yourFile`): download the client's own uploaded file | src/app/portal/pages/portal-checklist-detail.component.ts:52-56, 121-126 | GET /portal/checklist-items/{id}/file via PortalApi.checklistFile
- [x] S-186 | columns | **Missions** (`/portal/missions`): card per mission — name, "start → due" dates, status badge (`missions.statusName.<status>`; IN_PROGRESS info, DONE success, CANCELLED neutral, else warning); deliverables list: title, line = delivered-on / due-on / status text; empty state | src/app/portal/pages/portal-missions.component.ts:14-52, 64-83 | GET /portal/missions via PortalApi.missions
- [x] S-187 | export | Deliverable "Download" button (only when `hasFile`; otherwise a status badge): saves blob as `fileName` or title | src/app/portal/pages/portal-missions.component.ts:41-45, 71-77 | GET /portal/deliverables/{id}/file via PortalApi.deliverableFile
- [x] S-188 | columns | **Tax** (`/portal/tax`): title + subtitle; card per deadline — `tax.kind.<kind>`, period label, due date, days-left text for TODO or overdue (`tax.days.late|today|tomorrow|in {n}`), badge `tax.status.<OVERDUE|status>` (overdue danger, DONE success, NOT_APPLICABLE neutral, else warning), red border when overdue; empty state. Read-only | src/app/portal/pages/portal-tax.component.ts:15-39, 51-65; src/app/shared/practice.util.ts:28-34 | GET /portal/tax-deadlines via PortalApi.taxDeadlines
- [x] S-189 | state | Portal formatting helpers: money `Intl fr-MA` currency (default MAD, falls back on invalid currency); dates `dd/mm/yyyy` from ISO, "—" when missing; errors via `errorDetail(e)` (`e.detail` or `e.error.detail`) with fallback `portal.error`. `contentTypeFromName` exists in portal.util for inline previews (used by staff checklist screens) | src/app/shared/bank.util.ts:56-74; src/app/pages/bank/bank-labels.ts:19-22; src/app/portal/portal.util.ts:37-44 | —

---

## 5. Roles, authorities and permission flags

Backend roles map to front-end role ids through `BACKEND_TO_ROLE_ID`: ADMIN → `admin`, MANAGER → `manager`, SALESPERSON → `salesperson`, SUPPORT → `support`, VIEWER → `viewer`; anything else → `viewer` (`src/app/services/crm-state.service.ts:1302-1304, 2479`). Role labels shown in the UI: Admin, Manager, Sales, Support, Viewer (`crm-state.service.ts:112-183`).

`AUTHORITIES_BY_ROLE` is a hand-maintained copy of the backend's `Permission.forRole()`; there is no endpoint serving it (`crm-state.service.ts:185-262`).

- [x] S-190 | state | `currentUserAuthorities` = `AUTHORITIES_BY_ROLE[roleId of the current user in state.users]`, falling back to **viewer** while the user is unknown; `hasAuthority(a)` = set membership | src/app/services/crm-state.service.ts:1246-1254 | —
- [x] S-191 | state | `currentUserPermissions` = `CRM_ROLES.find(role).permissions`, all-false when the user is unknown | src/app/services/crm-state.service.ts:1226-1237 | —
- [x] S-192 | state | `currentUserStatus` `pending` → `loaded` (after login response or `/auth/me`) / `failed` (`/auth/me` error); reset to `pending` on logout | src/app/services/crm-state.service.ts:1244, 2459, 2519, 2524 | —

### 5.1 Role → authority table (`crm-state.service.ts:190-262`)

| Authority | admin | manager | salesperson | support | viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| PARTNERS_READ | x | x | x | x | x |
| PARTNERS_CREATE | x | x | x |  |  |
| PARTNERS_WRITE | x | x | x | x |  |
| PARTNERS_DELETE | x |  |  |  |  |
| DEALS_READ | x | x | x |  | x |
| DEALS_CREATE | x | x | x |  |  |
| DEALS_WRITE | x | x | x |  |  |
| DEALS_DELETE | x |  |  |  |  |
| DEAL_ACTIVITIES_READ | x | x | x |  | x |
| DEAL_ACTIVITIES_CREATE | x | x | x |  |  |
| DEAL_ACTIVITIES_WRITE | x | x | x |  |  |
| DEAL_ACTIVITIES_DELETE | x |  |  |  |  |
| PROPOSALS_READ | x | x | x |  | x |
| PROPOSALS_CREATE | x | x | x |  |  |
| PROPOSALS_WRITE | x | x | x |  |  |
| PROPOSALS_DELETE | x |  |  |  |  |
| PURCHASE_ORDERS_READ | x | x |  |  |  |
| PURCHASE_ORDERS_CREATE | x | x |  |  |  |
| PURCHASE_ORDERS_WRITE | x | x |  |  |  |
| PURCHASE_ORDERS_DELETE | x |  |  |  |  |
| INVOICES_READ | x | x |  |  |  |
| INVOICES_CREATE | x | x |  |  |  |
| INVOICES_WRITE | x | x |  |  |  |
| INVOICES_DELETE | x |  |  |  |  |
| PAYMENTS_READ | x | x |  |  |  |
| PAYMENTS_CREATE | x | x |  |  |  |
| PAYMENTS_WRITE | x | x |  |  |  |
| PAYMENTS_DELETE | x |  |  |  |  |
| TICKETS_READ | x | x |  | x | x |
| TICKETS_CREATE | x |  |  | x |  |
| TICKETS_WRITE | x | x |  | x |  |
| TICKETS_DELETE | x |  |  |  |  |
| TASKS_READ | x | x | x | x | x |
| TASKS_CREATE | x | x | x | x |  |
| TASKS_WRITE | x | x | x | x |  |
| TASKS_DELETE | x |  |  |  |  |
| CAMPAIGNS_READ | x | x |  |  |  |
| CAMPAIGNS_CREATE | x | x |  |  |  |
| CAMPAIGNS_WRITE | x | x |  |  |  |
| CAMPAIGNS_DELETE | x |  |  |  |  |
| AUTOMATION_RULES_READ | x | x |  |  |  |
| AUTOMATION_RULES_CREATE | x | x |  |  |  |
| AUTOMATION_RULES_WRITE | x | x |  |  |  |
| AUTOMATION_RULES_DELETE | x |  |  |  |  |
| USERS_READ | x | x |  |  |  |
| USERS_WRITE | x |  |  |  |  |
| TEAMS_READ | x | x |  |  |  |
| TEAMS_WRITE | x | x |  |  |  |
| TEAMS_CREATE | x |  |  |  |  |
| TEAMS_DELETE | x |  |  |  |  |
| GROUPS_READ | x | x | x | x | x |
| GROUPS_CREATE | x | x |  |  |  |
| GROUPS_WRITE | x | x |  |  |  |
| GROUPS_DELETE | x |  |  |  |  |
| FILES_READ | x | x | x | x | x |
| FILES_WRITE | x | x | x | x |  |
| ANALYTICS_READ | x | x | x | x | x |
| WHATSAPP_READ | x | x | x | x | x |
| WHATSAPP_READ_ALL | x | x |  |  |  |
| WHATSAPP_SEND | x | x | x | x |  |
| WHATSAPP_DRAFT | x | x | x | x |  |
| WHATSAPP_ADMIN | x |  |  |  |  |
| API_TOKENS_MANAGE | x | x | x | x |  |
| LEDGER_READ | x | x |  |  |  |
| LEDGER_WRITE | x | x |  |  |  |
| LEDGER_CLOSE | x |  |  |  |  |
| ADMIN_ACCESS | x |  |  |  |  |

Notable oddities reproduced as written: manager has `TICKETS_READ`/`TICKETS_WRITE` but **not** `TICKETS_CREATE`; manager has `TEAMS_WRITE` but not `TEAMS_CREATE`/`TEAMS_DELETE`; manager has `USERS_READ` only.

### 5.2 Legacy permission flags (`CrmRole.permissions`, `crm-state.service.ts:31-44, 112-183`)

Computed purely from the role id via `CRM_ROLES` (S-191); used by `permissionGuard` (`canManageUsers`, `canManageTeams` in routes) and by pages.

| Flag | admin | manager | salesperson | support | viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| canManageUsers | x | x |  |  |  |
| canManageTeams | x | x |  |  |  |
| canManageRoles | x |  |  |  |  |
| canViewAllDeals | x | x |  |  |  |
| canDeleteRecords | x |  |  |  |  |
| canCreateGroups | x | x | x | x |  |
| canScheduleMeetings | x | x | x | x |  |

Mismatch to keep in mind: `canManageUsers` is true for manager, but manager lacks the backend `USERS_WRITE` authority (the page opens; writes would be refused by the API).

---

## A. Carry-over candidates

| File | UI/styling inside? | Note |
|---|---|---|
| src/app/core/config/api-config.ts | No | Pure constants; copy unchanged (depends on `environment`). |
| src/app/core/guards/auth.guard.ts | No | Pure logic; Angular `CanActivateFn` — port to the new router's guard API. |
| src/app/core/guards/guest.guard.ts | No | Same. |
| src/app/core/guards/permission.guard.ts | No | Same; consider adding the "wait for user" behaviour authorityGuard has. |
| src/app/core/guards/authority.guard.ts (+ .spec) | No | Same; keep the 15 s wait-for-role logic. |
| src/app/core/i18n/language.ts | No | Pure; copy unchanged. |
| src/app/core/i18n/translation-loader.ts | No | Pure abstraction. |
| src/app/core/i18n/http-translation-loader.ts | No | Pure; Angular HttpClient-bound. |
| src/app/core/interceptors/auth.interceptor.ts (+ .spec) | No | Pure logic; Angular class interceptor — port carefully (Web Lock, single-use refresh tokens, portal branch). |
| src/app/core/services/base-api.service.ts | No | Pure; retry/timeout/error contract. |
| src/app/core/services/auth-api.service.ts | No | Pure. |
| src/app/core/services/organization-api.service.ts | No | Pure. |
| src/app/core/services/invitation-api.service.ts | No | Pure (note the raw-error override). |
| src/app/core/services/native.service.ts | No | Pure; Capacitor plugins + router. |
| src/app/services/api.service.ts | No | Pure; includes enum mappers. |
| src/app/services/crm-state.service.ts (+ .spec) | No template, but UI-coupled | Pure logic, 5031 lines; fires toasts with hard-coded English strings, navigates, touches `<html data-theme>` and localStorage. Copyable, better split. `CRM_ROLES` and `AUTHORITIES_BY_ROLE` are the parts to lift verbatim. |
| src/app/services/related-entity.service.ts | No | Pure. |
| src/app/services/toast.service.ts | No | Pure store; the renderer (`shared/toast.component.ts`) has a template and must be rebuilt. |
| src/app/services/translation.service.ts | No | Pure; touches `<html dir/lang>` and localStorage `bento_lang`. |
| src/app/pipes/translate.pipe.ts | No | Pure (impure Angular pipe); framework-specific. |
| src/app/nav.ts | No | Pure data (labels, icons, routes, authorities, hints); copy unchanged. |
| src/app/app.routes.ts | No | Pure route table; port to the new router. |
| src/app/app.config.ts, src/main.ts | No | Framework bootstrap; rewrite. |
| src/app/app.ts | **Yes** | Template + ~730 lines of CSS; also holds `SEARCH_ITEMS`, `QUICK_ACTIONS`, `createItems` data worth extracting. Rebuild. |
| src/app/app.html, src/app/app.css | — | Unused leftovers (one-line outlet, empty file). Drop. |
| src/app/portal/portal-session.ts | No | Pure; copy. |
| src/app/portal/portal-auth.service.ts (+ .spec) | No | Pure. |
| src/app/portal/portal-api.service.ts | No | Pure (+ `saveBlob` DOM helper). |
| src/app/portal/portal.guard.ts | No | Pure. |
| src/app/portal/portal.routes.ts | No | Pure route table. |
| src/app/portal/portal.util.ts (+ .spec) | No | Pure; returns CSS class names (`badge-*`) — keep or map to new tokens. |
| src/app/portal/portal-shell.component.ts, portal-auth-frame, portal-language, portal-login, portal-forgot, portal-password, pages/* (6) | **Yes** | Templates; rebuild. `firmLogoSrc` helper in the shell file is pure. |
| src/app/shared/ui/confirm.service.ts | No | Pure; copy. Its dialog component has a template. |
| src/app/shared/bank.util.ts, shared/practice.util.ts, pages/bank/bank-labels.ts (`errorDetail`) | No | Pure helpers the portal depends on. |
| src/app/services/domains/assistant.service.ts | No | Pure. |
| src/app/services/domains/payments.service.ts, drive.service.ts (public methods) | No | Pure. |
| src/app/shared/notification-inbox-drawer.component.ts, assistant-panel.component.ts, support-modal.component.ts, toast.component.ts, ui/confirm-dialog.component.ts | **Yes** | Templates; rebuild. |
| src/app/pages/login, onboarding, invite-accept, pay, shared-file, module-hub components | **Yes** | Templates; rebuild. |
| public/i18n/en.json, fr.json, ar.json | No | Copy unchanged (fix the nested `invoices` object). |
| public/crm.webp, favicon.ico, logo.webp | Assets | Copy. |
| src/environments/*.ts | No | Keys `production`, `apiUrl`; re-express in the new env system. |
| capacitor.config.ts | No | Copy; update `webDir` to the new build output. |
| server/server.js, server/package.json, Dockerfile | No | Copy; update the dist path. |
| src/styles.css | **Yes (all styling)** | Design tokens + component classes; templates everywhere depend on its class names. |
| src/index.html | Markup | Theme bootstrap script and external script tags (Chart.js global is required by chart pages). |
| eslint.config.js, tsconfig.spec.json, src/test-providers.ts, scripts/design-lint.mjs | No | Tooling; Angular-specific rules need replacing. |

## B. Surprises / risks

1. **No `/login` route.** Login is rendered by `App` from the auth signal; `authGuard` returns `false` without redirecting. After login the user always lands on `/` (the originally requested URL is lost).
2. **Chrome is decided by URL prefix in `app.ts`, not by routes**: `/pay/` and `/f/` bare (no toasts, no confirm dialog), `/portal` bare + toasts, `/onboarding` and `/invite` bare only when signed out. A signed-in user opening `/invite/accept` sees it **inside** the staff shell.
3. **Features rendered from `app.ts`, not routes**: login, global search/command palette, Create menu, notification drawer, assistant panel, support modal, toast container, confirm dialog, module bar, 30 s notification polling, WhatsApp inbox stream lifecycle, push registration.
4. **Staff "Forgot password" is a dead link**; no staff reset, no email verification, no Google sign-in (GIS script loaded but unused), no public lead intake — in front end or API.
5. **Server-side logout is never called** (`POST /auth/logout` exists but is unused); logout only clears localStorage.
6. **Multi-org login arrives as an error body** containing `organizations`; the picker is not a separate screen. The portal equivalent (`firms`) arrives as a **success** body without a token.
7. **Hidden query params**: `/onboarding?token=`, `/invite/accept?token=` and `?invitationId=`, `/pay/:token?mock=` and `?status=success`, `/portal/accept?token=`, `/portal/reset?token=`, `/inbox?c=`, `/checklists?open=`, `?tab=` on partners/finance/bank/ledger/inventory/recurring/missions/tax-calendar (drives sidebar highlighting and the module bar).
8. **Cross-page signals instead of URLs**: `state.pendingQuickAction` (`new-deal`, `log-call`, `new-ticket`, `new-partner`) and `state.navigateTab` are set by the shell and consumed by target pages; "New Task" and "New Campaign" in the Create menu carry no action id (they only navigate).
9. **Module heading does not open the module hub**: it opens the module's first visible page; `/m/:key` is only a fallback. The hub exists and must still work by URL.
10. **Two sources of truth for access**: `AUTHORITIES_BY_ROLE` (hand-copied from the backend) and legacy `CRM_ROLES.permissions`; they disagree for manager on user management. `permissionGuard` does not wait for the user to load (hard refresh on `/settings/users` or `/settings/teams` can bounce to `/`), while `authorityGuard` waits up to 15 s.
11. **Unknown role or not-yet-loaded user is treated as viewer**, so menus can flash restricted before `/auth/me` answers.
12. **Token handling details**: tokens live in localStorage; login/refresh/signup must be sent without a token; refresh tokens are single-use and serialised across tabs with a Web Lock; logout on refresh failure only for 401/403 with an unchanged refresh token; cross-tab `storage` sync reloads the page.
13. **Portal session is fully separate** (`bento_portal_token`, `bento_portal_me`), with no refresh; a 401 ends it. Portal and staff can be signed in simultaneously in one browser. Portal language choice shares `bento_lang` with the staff app.
14. **Native-only paths** (Capacitor): camera capture on the documents inbox, push registration/unregistration (`/devices`), push-tap deep links. All no-ops in a browser, so easy to drop unnoticed.
15. **The "Mail"/Inbox tab of the drawer is a stub**: `inboxMessages` is never filled. The top-bar "Messages" button therefore always opens an empty list.
16. **Support modal sends nothing to the backend**: it opens `mailto:` or `wa.me` with a placeholder phone number; attachments are never uploaded; it carries its own stale page catalogue (includes a non-existent `/leads` route).
17. **i18n coverage is partial in scope**: shell sidebar, search, Create menu, drawer, support modal, onboarding, invite-accept, module hub, confirm dialog and many state toasts are hard-coded English; login, pay, shared file, assistant and portal are translated. Unused keys exist (`onboarding.*`, `support.*`, `notifications.*`, `nav.*`, `invite.*`).
18. **i18n data bug**: `invoices` is a nested object in all three JSON files, so `invoices.markPaidFailed` never resolves with the flat lookup.
19. **RTL is only partly handled**: `dir=rtl` is set for Arabic, but the staff sidebar/top bar use physical left/right CSS.
20. **Theme is client-only** (`bento_theme`, applied by an inline script before paint); the API has no theme field although `updateOwnProfile` sends one.
21. **Toasts render messages with `innerHTML`** — callers may pass markup; a rebuild that escapes text can change appearance, and one that keeps it must watch for injection.
22. **External runtime dependencies in `index.html`**: Chart.js from a CDN as a global, Google Fonts for text and icon fonts (no local font files), GIS script.
23. **No top-level wildcard route**: unknown staff URLs render an empty outlet inside the shell.
24. **Sidebar collapse state is not persisted**, while module open/closed state is (`bento_open_nav_modules`).
25. **Formatting is hard-wired**: search amounts as `en-US` + " MAD"; pay/portal money as `fr-MA`; dates `fr-FR` regardless of the selected language.
26. **Production serving relies on `server/server.js`** proxying `/api` to `BACKEND_URL` and doing the SPA fallback; `capacitor.config.ts` expects `dist/app/browser`. Both paths change with a new build tool.
