# bento-crm-next: Phase 0 plan

Status: approved on 2026-12-06 with the defaults of section 1 (missing flows left out, no API change, old dashboard tiles under "My day", top-bar functions in the avatar menu and Ctrl+K, existing defects reproduced, translation keys appended). The dark theme toggle is dropped by explicit decision. The 11 API-only functions of section 9.1 are included. Phase 1 in progress.

Audited sources (both read-only, nothing changed in either):

| Repo | Branch as checked out | Notes |
|---|---|---|
| `bento-crm` | `claude/gl-on-redesign` | Working tree has one local edit (`src/environments/environment.ts`) and an untracked `ng-serve.log`. The audit describes the working tree as it is. |
| `bento-api` | `claude/phase5` | 62 controllers, 484 endpoints, all under `/api/v1`. |

How this plan is laid out:

- Sections 1 to 7 below are the plan itself: decisions needed, placement, widget feeds, carry-over list, design system, phases.
- Section 8 is the parity inventory index: one line per screen with its route, guards and row range.
- The row-level inventory (every action, form, column set, dialog, export and API call, each with a checkbox and a `path:line` source) is in `docs/parity/01` to `08`, next to this file. It is about 6,900 lines and 1,546 rows, so it is kept in separate files and indexed here.

---

## 1. Decisions needed before Phase 1

Each item states what was found, what I recommend, and what happens by default if you only say "approved".

### 1.1 Things the brief lists that do not exist today

| Item in the brief | Finding | Recommendation |
|---|---|---|
| Email verification | No screen in `bento-crm`, no endpoint in `bento-api`. | Leave out of this project. Building it means new API work. |
| Staff password reset | The "Forgot password" link on the login page goes nowhere. `AuthController` has login, refresh, logout and me only. Reset exists for the client portal only (`/portal/forgot`, `/portal/reset`). | Keep the link as a visible but inactive element, same as today, or approve a small API addition (`POST /auth/forgot`, `POST /auth/reset`) and I build the two screens. |
| Public lead intake | No public form and no public endpoint. Leads arrive by `POST /partners` (signed in), CSV import, or from WhatsApp. | Leave out, or approve a public endpoint. |
| Client portal management page | No standalone page. Portal access is a card on the customer card, plus the checklists page. | "Client portal" pill under Customers opens the existing checklists and access functions; no new function. See 2.2. |
| Payments as its own destination | In `bento-crm`, payments and payment links are dialogs on invoice rows, plus a settings page. `bento-api` has a full payments module the front end never calls (list, by invoice, by partner, edit, delete, restore). | Add a "Payments" pill under Transactions built on those endpoints. See section 9, row X-02. |

Default if not answered: the three missing flows are left out and recorded as "not in source" in the parity index.

### 1.2 Reference versus existing function

| # | Conflict | Recommendation |
|---|---|---|
| A | The old dashboard has 19 tiles, a customise mode and drag-to-reorder. The brief fixes Overview to the screenshot 1 grid. | Overview keeps the screenshot 1 grid untouched as its first sub-tab. All 19 old tiles, customise mode and reorder move to a second sub-tab, "My day", built from KPI cards, alert rows and white tiles. Nothing is dropped. |
| B | The old top bar has global search (command palette), a Create menu, a Messages button, a support entry. The reference top bar has none of these. | Search: keyboard shortcut (Ctrl+K) and an entry in the avatar menu, shown in the popover style. Create menu: the black action button of each page header opens it. Messages (an empty stub today) and Support: avatar menu. The top bar stays exactly as in the reference. |
| C | Dark theme exists today (toggle on the profile page). The brief says light only. | Drop the theme toggle. This removes one existing function, so it needs your yes. |
| D | Users have initials and a colour, no photo. The reference shows photo avatars. | Initials avatars in token neutrals. The API colour (`avatar_color`) is not used, because colours may only come from the tokens file. |
| E | Old status badges, category pills and entity tones use many colours. The reference has mint, black, greys, the pale-red chip, the orange-red dot and the green and amber text of screenshot 7. | Map every status to one of: mint chip (positive), pale-red chip (negative), grey chip (neutral), amber text (warning). Category colours chosen by users are shown as a grey pill with the name only. |
| F | The sidebar module hub route `/m/:key` has no place in a five-tab layout. | The route keeps resolving with the same guard and redirects to the first visible sub-tab of that module. |
| G | Finance widgets need `PAYMENTS_READ`, `INVOICES_READ` or `LEDGER_READ`. Only ADMIN and MANAGER hold them, so SALESPERSON, SUPPORT and VIEWER would see empty widgets. | Same widgets, second feed: for roles without finance authorities the widgets are filled from sales data (pipeline value, open deals, win rate, tasks, tickets). No widget is removed for anyone. Table in 3.3. |

### 1.3 API additions (each needs your approval; none is started)

Every reference widget can show real data today. Seven widgets are only partly fed. For each one the table gives what works today with no API change and the smallest addition that completes it.

| # | Addition | Why | Without it |
|---|---|---|---|
| 1 | `GET /finance/kpis?days=30` returning `{value, previous}` for cash, runway days, open receivables, overdue invoices, liquidity ratio | Exact delta chips on the KPI cards | Runway delta is approximated from six months of bank flows; the overdue chip shows invoices that became late in the last 30 days; the cash ratio chip cannot be computed and shows a neutral dash |
| 2 | `GET /partners/health?type=CUSTOMER` (score per customer, five bands, 100-slot histogram, average days late) | Distribution chart with payment history in the score | Score is computed in the browser from the aging report only, so customers with no open balance all score 100 |
| 3 | `GET /bank/balance-history?from&to&granularity` | About 60 points for the trend card | Daily balance is rebuilt in the browser by paging through `GET /bank/transactions` (slow on large accounts, and gaps where a statement has no running balance) |
| 4 | `POST /invitations/{id}/decline` | Decline button in the alerts popover | Decline is shown only on rows where a decline action exists today (WhatsApp draft, bank line, inbound document); invitation rows show Accept and a disabled Decline |
| 5 | `GET /invoices/payment-predictions?type=CUSTOMER` (predicted date and confidence from each customer's past delays) | Prediction table columns "Predicted" and "Conf." | "Predicted" shows the scheduled payment date or the due date; "Conf." shows a dash on every row |
| 6 | `GET /bank/forecast?days=30..366` with daily points and untruncated items | Scenario planner ranges 6m, 1y, All; exact daily curve | 1m and 3m are exact up to 100 forecast items; 6m, 1y and All are extended in the browser from recurring invoices, recurring costs and tax deadlines |
| 7 | `/cash-scenarios` CRUD (new table) and an `applied` flag read by the forecast | "Save scenario" and "Apply to forecast" | Scenarios are saved in the browser only (per user and organisation); "Apply" changes the hero figure on this device only |

Also found, not required by any widget: `NotificationService.markRead` checks organisation and id but not the recipient (`notification/service/NotificationService.java:109-115`), so a member can mark a colleague's notification read. Worth a fix on the API side when convenient.

Default if not answered: no API change; every widget ships with the "without it" behaviour and the limitation is listed as a deviation at the Phase 1 review.

### 1.4 Existing defects: copy or fix

The brief says to keep behaviour and payloads identical. These were found during the audit. Default is to reproduce the current behaviour; tell me which ones to fix instead.

1. Profile notification toggles never persist (the self-update sends only `language`).
2. Creating a collaboration group does not send the selected members; meeting duration is never sent.
3. `POST /auth/logout` is never called; logout only clears local storage.
4. `permissionGuard` does not wait for the user to load, so a hard refresh on `/settings/users` or `/settings/teams` can bounce to `/`.
5. Translation key `invoices.markPaidFailed` never resolves, because `invoices` is a nested object in all three JSON files.
6. Analytics shows zeros on a cold deep link, because the page loads nothing itself.
7. Dashboard, analytics and most lists compute totals over the first server page only.
8. Automation: the rule engine, execution log and sandbox run in the browser and are lost on reload; changing the trigger resets the builder; assignees are five hard-coded names.
9. Organisation settings shows "saved" even when the request fails. Several destructive actions have no confirmation (remove team member, remove trusted sender, archive warehouse).
10. Tickets: the rename pencil is effectively invisible; Blocked tasks do not appear on the task board.
11. Support modal sends nothing to the server (opens mail or WhatsApp with a placeholder number).
12. Unreachable code: ledger payroll tab, `app-partner-ledger`, the notification drawer's "Mail" tab. Default: not rebuilt, listed as "unreachable in source".

### 1.5 Translations

About half of the old screens are hard-coded English (shell, onboarding, invite, organisation, users, teams, groups, categories, profile, automation, large parts of sales and partners). The brief requires every string to go through translation in three languages, and also says the translation files are carried over unchanged.

Recommendation: copy `en.json`, `fr.json`, `ar.json` as they are, never edit or remove an existing key, and append new keys for the strings that are hard-coded today and for the new design's labels. French and Arabic texts for the new keys are written by me and listed for your review per tab.

### 1.6 A note on an earlier decision

On 2026-12-04 you decided that `erp-frontend` (React) is the master front end for Bento and that `bento-crm` is being replaced by it. This brief starts a new Angular front end from `bento-crm`. I have treated this brief as the current instruction; say so if the two are meant to coexist or if one replaces the other.

---

## 2. Navigation and placement

### 2.1 Shell

Top bar, in reference order: Bento mark · avatar stack of organisation users with "+N" (`GET /users/directory`) · white "Add manager" button (`POST /invitations` with role MANAGER, shown only with `USERS_WRITE`) · five tab pills, active one black · bell with unread dot · avatar.

- Bell opens the alerts popover (screenshot 3).
- Avatar opens a popover: Profile, Settings, Search, Messages, Support, Language (en, fr, ar), Sign out.
- Under the hero block of every page: one row of sub-tab pills. Where a destination has inner tabs today (`?tab=`), a segmented control sits under the pill row. The segmented control is the one from the assumptions card of screenshot 5.
- Pills follow the authority rules of `nav.ts`: a pill is hidden when the user lacks its authority. The five tabs are always shown.
- Below 1024px: cards stack in one column, the five tabs and the pill row scroll horizontally.

### 2.2 Placement of every module

Route paths, guards and authorities are unchanged. "Guard" lists what `app.routes.ts` has today in addition to `authGuard`.

**Overview**

| Pill | Route | Guard | Content |
|---|---|---|---|
| Dashboard | `/` | none | Screenshot 1 grid, see section 3 |
| My day | `/?tab=day` | none | The 19 old dashboard tiles, customise mode, reorder |
| Assistant | `/?tab=assistant` | none | AI assistant (today a side panel) |
| Alerts | `/?tab=alerts` | none | Full notification list ("View all alerts"), mark read, mark all read |

**Customers**

| Pill | Route | Guard | Inner tabs / detail pages |
|---|---|---|---|
| Customers | `/partners?tab=Customer` | none | Customer card `/partners/:id/customer-card`, customer 360 |
| Leads | `/partners?tab=Lead` | none | Prospects (`?tab=Prospect`), lead detail `/partners/lead/:id`, import leads |
| Suppliers | `/partners?tab=Vendor` | none | |
| Groups | `/groups` | none | Chat and meetings |
| Brands | `/settings/brands` | `PARTNERS_WRITE` | |
| Campaigns | `/marketing` | none | Campaign detail `/campaigns/:id`, WhatsApp campaigns |
| Client portal | `/checklists` | `PARTNERS_READ` | Document checklists and portal access per client (see 1.1) |

**Transactions**

| Pill | Route | Guard | Inner tabs / detail pages |
|---|---|---|---|
| Deals | `/sales` | none | Pipeline · Proposals (with templates) · Purchase orders; deal detail `/sales/deals/:dealId` |
| Invoices | `/finance` | none | Customer · Supplier bills · Recovery · Aging · Supplier aging; invoice, credit note, advance invoice, payment link and payment schedule dialogs |
| Payments | `/finance?tab=Payments` | `PAYMENTS_READ` (pill) | New, from `bento-api` (section 9) |
| Recurring | `/finance/recurring` | none | Customer · Supplier |
| Delivery notes | `/finance/delivery-notes` | `INVOICES_READ` | |
| Expenses | `/finance?tab=Expenses` | `PAYMENTS_READ` (pill) | Expenses · Expense reports (`/finance/expense-reports`, `/finance/expense-reports/:id`) |
| Bank and cash | `/bank` | `PAYMENTS_READ` | Cash position · Transactions · Journal · Cash register · Accounts · Matching rules |
| Ledger | `/ledger` | `LEDGER_READ` | Chart of accounts · Entries · General ledger · Trial balance · Statements · Cost centers · Posting setup · Closing · VAT · Cut-off |
| Balances | `/receivables/balances` | `LEDGER_READ` | Receivables · Payables (`/payables/balances`); statement pages `/:partnerId` |
| Fixed assets | `/assets` | `LEDGER_READ` | |
| Tax calendar | `/tax-calendar` | `INVOICES_READ` or `PAYMENTS_READ` | |
| Inventory | `/inventory` | none | Stock · Catalogue · Movements · Value; Warehouses links to `/settings/stock` |

**Analytics**

| Pill | Route | Guard | Content |
|---|---|---|---|
| Scenario planner | `/analytics` | none | Screenshot 5, see section 3.2 |
| Sales performance | `/analytics?tab=sales` | none | The old analytics overview: 8 stat cards, forecast chart, sales by region, top customers, lost opportunities, currency toggle |
| Customers 360 | `/analytics?tab=customers360` | none | Customer selector and 360 profile |

**Activity**

| Pill | Route | Guard |
|---|---|---|
| Tasks | `/tasks` | none |
| Checklists | `/checklists` | `PARTNERS_READ` |
| Missions | `/missions` | `PARTNERS_READ` |
| Inbox | `/inbox` | `WHATSAPP_READ` |
| Tickets | `/tickets`, `/tickets/:id` | none |
| Documents | `/inbox-documents` | `INVOICES_READ` or `PAYMENTS_READ` |
| Drive | `/drive` | `FILES_READ` |
| Automation | `/automation` | none |

Checklists appear under both Customers ("Client portal") and Activity, the same page, as the brief lists it in both.

**From the avatar**

| Entry | Route | Guard |
|---|---|---|
| Profile | `/profile`, `/settings/users/:userId` | none |
| Settings: Organization | `/settings/organization` | none |
| Users | `/settings/users` | `permissionGuard('canManageUsers')` |
| Teams | `/settings/teams` | `permissionGuard('canManageTeams')` |
| Groups | `/settings/groups` | none |
| WhatsApp | `/settings/whatsapp` | `WHATSAPP_ADMIN` |
| Billing (payment reminders) | `/settings/billing` | none |
| Payments | `/settings/payments` | none |
| Inboxes | `/settings/inboxes` | `INVOICES_READ`, `PAYMENTS_READ` or `ADMIN_ACCESS` |
| Stock | `/settings/stock` | none |
| Invoice template | `/settings/invoice-template` | none |
| API tokens | `/settings/api-tokens` | `API_TOKENS_MANAGE` |
| Brands | `/settings/brands` | `PARTNERS_WRITE` |
| Categories | `/settings/categories` | `TICKETS_WRITE` or `TASKS_WRITE` |

**Without the staff shell (unchanged rules)**

| Flow | Route | Guard |
|---|---|---|
| Sign in | no route; rendered by the app when signed out | n/a |
| New organisation and join | `/onboarding` (also `?token=`) | `guestGuard` |
| Invite acceptance | `/invite/accept` (`?token=`, `?invitationId=`) | none |
| Pay by link | `/pay/:token` | none |
| Shared file | `/f/:token` | none |
| Client portal | `/portal/login`, `/forgot`, `/accept`, `/reset`, then home, invoices, checklists, checklist detail, missions, tax | `portalGuestGuard` on login, `portalGuard` on the inner pages |

The client portal keeps its own session and its own shell. Its shell uses the same top bar component with its own tabs (Home, Invoices, Checklists, Missions, Tax).

### 2.3 Page header on every page

Small label, giant figure with grey trailing part, black action button at right. The figure per destination:

| Destination | Label | Figure (grey part) | Action button |
|---|---|---|---|
| Overview | Projected cash | amount (decimals) | + Add scenario |
| Customers | Customers | count (new this month) | + Add customer |
| Leads | Leads | count (new this month, from `GET /partners/stats/leads`) | + Add lead |
| Suppliers | Suppliers | count | + Add supplier |
| Groups | Groups | count | + New group |
| Campaigns | Campaigns | active count (total) | + New campaign |
| Deals | Pipeline | open deal value (decimals) | + New deal |
| Invoices | Receivables / Payables | open amount (decimals) | + New invoice / + New bill |
| Recurring | Recurring | monthly total | + New schedule |
| Delivery notes | Delivery notes | count (to invoice) | + New delivery note |
| Expenses | Expenses | period total | + Add expense |
| Bank and cash | Cash position | total balance | + Import statement |
| Ledger | General ledger | period result or entry count per tab | + New entry |
| Balances | Customer / supplier balances | closing total | Export |
| Fixed assets | Fixed assets | net book value | + Add asset |
| Tax calendar | Tax calendar | next deadline amount or days left | + Add deadline |
| Inventory | Stock value | value (decimals) | + Stock movement |
| Analytics | Scenario planner | selected KPI (unit in grey) | + Add scenario |
| Tasks | Tasks | open count (overdue) | + New task |
| Checklists | Checklists | open count | + New checklist |
| Missions | Missions | active count | + New mission |
| Inbox | Inbox | unread count | + New conversation |
| Tickets | Tickets | open count (unassigned) | + New ticket |
| Documents | Documents | to-review count | + Upload |
| Drive | Drive | file count or storage used | + Upload |
| Automation | Automation | active rules (total) | + New rule |
| Settings pages | Settings | section name | the page's primary action |

Each figure comes from data the page already loads; none needs a new endpoint. Exact sources are confirmed per tab in Phase 2.

---

## 3. Reference widgets and their real data

### 3.1 Overview (screenshot 1), finance feed

| Widget | Metric | Endpoint today | Limit today | Addition (1.3) |
|---|---|---|---|---|
| Hero figure | Projected cash at 30 days = forecast end balance at 30 days + cash register balance. Decimals in grey. | `GET /bank/dashboard` → `forecast.horizons[days=30].endBalance`; `GET /cash/register` → `balance` | Bank data is as fresh as the last imported statement | none |
| Hero button | "+ Add scenario" opens the scenario planner with a new scenario | n/a | | |
| KPI 1 | Days of runway = (bank + cash) ÷ average daily net outflow over the last 3 full months | `GET /bank/dashboard` → `totalBalance`, `months[]` | Delta is approximate | 1 |
| KPI 2 | Receivables = pending + late | `GET /invoices/aging?type=CUSTOMER` | No chip in the reference either | none |
| KPI 3 | Overdue invoices = count in buckets D1_30 to D90_PLUS | same call | Chip = invoices newly late in 30 days | 1 |
| KPI 4 | Cash ratio = (bank + cash + receivables) ÷ payables | the calls above + `GET /invoices/aging?type=VENDOR` | No delta | 1 |
| Distribution chart | "Receivables health": one thin bar per customer, sorted by score 0 to 100, height = open balance; five bands (critical, fragile, stable, strong, excellent) with the share of customers in each as the floating tags; pill axis 0 to 100 | `GET /invoices/aging?type=CUSTOMER` → `partners[]`; total customers from `GET /partners/type/CUSTOMER?size=1` | Score uses open balances only | 2 |
| Survey card | Question: "How much of what you invoiced is collected?" Headline = paid ÷ invoiced. Three steps: collected (highlighted, with tag), not yet due, late | `GET /invoices/aging?type=CUSTOMER` → `invoiced`, `paid`, `pending`, `late` | All-time, no period | none |
| Dark gauge card | Deal win rate = won ÷ (won + lost); legend: won, open, lost | `GET /deals?stage=…&size=1` ×3 → `total_elements` | none | none |
| Trend card | Bank balance, about 60 daily points, tag = change over the window; arrow button opens Bank and cash | `GET /bank/transactions` paged, or `months[]` | Rebuilt in the browser | 3 |

### 3.2 Analytics (screenshot 5)

| Element | Metric | Endpoint today | Limit today | Addition |
|---|---|---|---|---|
| Hero | Label "Scenario planner"; figure = the KPI card selected below (cash ratio by default), unit in grey | as 3.1 | | |
| Chart | Daily closing cash: base case line, scenario line, bars, "Floor breached" tooltip on the first day the scenario falls under the floor | `GET /bank/dashboard` → `forecast.startBalance`, `items[]`, `weeks[]` | Exact for 1m and 3m up to 100 items | 6 |
| Range tabs | 1m · 3m · 6m · 1y · All | same, extended with `GET /recurring-invoices`, `forecast.recurringMonthly`, `GET /tax-calendar/deadlines` | 6m and beyond are browser estimates | 6 |
| Assumptions card | Segmented control = the user's scenarios; toggle tiles = assumptions (label, monthly or one-off amount, note); dashed "+ Add assumption"; counter "N of M" | none | Stored in the browser | 7 |
| Footer | "Save scenario", "Apply to forecast" | none | Browser only | 7 |
| Four KPI cards | Same four as Overview; the selected one is black and drives the hero | as 3.1 | | 1 |

### 3.3 Feed for roles without finance authorities

Same widgets, different data, chosen automatically when the user lacks `PAYMENTS_READ` and `INVOICES_READ`.

| Widget | Sales feed | Endpoint |
|---|---|---|
| Hero | Pipeline value (open deals) | `GET /deals` |
| KPI cards | Open deals · new leads this month (with server delta) · open tickets · win rate | `GET /deals`, `GET /partners/stats/leads`, `GET /tickets` |
| Distribution chart | Open deals by age in days, banded | `GET /deals` |
| Survey card | Share of deals won, open, lost | `GET /deals?stage=…&size=1` |
| Gauge | Deal win rate | same |
| Trend card | New leads per month, 12 points | `GET /partners/stats/leads` → `monthly_series` |
| Scenario planner | Chart and assumptions shown with an empty state that says finance access is required | n/a |

### 3.4 The other reference pieces

| Reference | Where it lives | Data |
|---|---|---|
| Alerts popover (3) | Bell in the top bar | `GET /notifications` (polled every 30 s as today), `POST /notifications/{id}/read`, `POST /notifications/read-all`. Accept and Decline on rows that have an action: invitation (`POST /invitations/{id}/accept-logged-in`), WhatsApp draft (`approve` / delete), bank lines to validate, inbound documents to book or ignore. "All / Unread" filter in the browser. "View all alerts" opens Overview › Alerts. |
| Survey card and dark mini widget (4) | Survey card: Overview. Dark mini widget "Runway": Transactions › Bank and cash › Cash position | Runway from 3.1; sparkline from the 13 forecast weeks |
| Summary card with mint gradient (6) | Transactions › Bank and cash › Cash position, top of page | Projected cash and the four KPIs; "Updated HH:MM" = time of the last fetch; "N sources in sync" = active bank accounts + active inbound mailboxes + connected WhatsApp account (`GET /bank/accounts`, `GET /inbound/settings`, `GET /whatsapp/account`) |
| Prediction table (7) | Transactions › Invoices › Recovery, title "Open invoices · predicted landing"; the same table style is used for every table in the product | `GET /invoices?type=CUSTOMER&status=SENT|PARTIALLY_PAID|OVERDUE`; predicted date and confidence per 1.3 item 5 |
| Palette (8) | Tokens file | n/a |

---

## 4. Files carried over from `bento-crm`

"Unchanged" means byte-identical copies. Three files cannot be byte-identical; they are listed separately with the reason.

### 4.1 Copied unchanged

- `src/app/core/**`: `config/api-config.ts`, the four guards and their spec, `i18n/*`, `interceptors/auth.interceptor.ts` and spec, `services/*` (auth, base, invitation, organization, native).
- `src/app/services/api.service.ts`, `crm-state.service.ts` and spec, `related-entity.service.ts`, `toast.service.ts`, `translation.service.ts`.
- `src/app/services/domains/**`: all 46 files (26 HTTP wrappers, the stores, `vat.ts`, `dimensions.ts`, `invoice.mapper.ts`, specs).
- `src/app/pipes/translate.pipe.ts`.
- `src/app/app.routes.ts` and `src/app/portal/portal.routes.ts`. New page components keep the old file paths and class names, so the route tables stay identical, guards included.
- `src/app/nav.ts`: kept as the data source for pill labels, routes, `?tab=` values and authorities.
- `src/app/portal/`: `portal-session.ts`, `portal-auth.service.ts` and spec, `portal-api.service.ts`, `portal.guard.ts`, `portal.util.ts` and spec.
- Pure helpers in `src/app/shared/`: `assignee-filter-keys.ts`, `bank.util.ts`, `csv.util.ts`, `documents.util.ts`, `error-message.util.ts`, `format.ts`, `ledger.util.ts`, `practice.util.ts` and their specs, `partner-ledger.model.ts`, `related-entity.model.ts`, `bento-grid.ts`, `clamp-detect.directive.ts`, `count-up.directive.ts`, `ui/confirm.service.ts`, `whatsapp/wa-format.ts`.
- Label maps in `src/app/pages/`: `assets/asset-labels.ts`, `bank/bank-labels.ts`, `delivery-notes/delivery-note-labels.ts`, `expense-reports/expense-report-labels.ts`, `ledger/ledger-labels.ts`.
- `public/i18n/en.json`, `fr.json`, `ar.json` (2,767 keys each; see 1.5 for appended keys), `public/favicon.ico`, `public/logo.webp`, `public/crm.webp`.
- `src/environments/*.ts` (keys `production`, `apiUrl`; values as in the repo, no secrets), `capacitor.config.ts`, `eslint.config.js`, `tsconfig*.json`, `src/test-providers.ts`, `server/` (the production static server).
- `package.json` dependencies: the same set and versions. No dependency is added.

### 4.2 Copied with a forced, minimal edit

| File | Edit | Reason |
|---|---|---|
| `src/app/services/api.service.ts` | none if 4.3 is accepted | It imports the type `StoredFileDto` from `shared/attachments.component.ts`, a component file. The new attachments component keeps that path and exports the same interface, so the service stays unchanged. |
| `src/app/services/crm-state.service.ts` | none | It imports `shared/ui/identity-color.ts`; that file is copied so the import resolves, but its colours are not used for rendering (1.2 D). |
| `angular.json` | project name, style entry | New project; builder, output path `dist/app/browser` and budgets stay the same so Capacitor and `server.js` keep working. |

### 4.3 Not carried (rebuilt or dropped)

- Every component with a template: all of `src/app/pages/**` components, `src/app/shared/**` components, `src/app/portal/**` components, `src/app/app.ts`.
- `src/styles.css`, `src/app/shared/ui/tones.ts`, `ui/chart-theme.ts`: replaced by the tokens file.
- `src/index.html`: rewritten. The Chart.js CDN script and the unused Google sign-in script are removed; charts are SVG components.
- `DESIGN_SYSTEM.md`, `scripts/design-lint.mjs`, the `lint:design` script: not applicable, per the brief. A small check that no hex colour appears outside the tokens file replaces it.
- `Dockerfile`, `deploy.sh`, `docker-compose*.yml`, CI workflows, `.env*`: not copied and not created. I will ask before touching deployment.

---

## 5. Design system (first thing built in Phase 1)

One file, `src/styles/tokens.css`, exposed to Tailwind 4 through `@theme`. No hex value anywhere else.

| Token | Start value | Source |
|---|---|---|
| `--color-primary` | `#71FC8F` | Palette |
| `--color-black` | `#181C25` | Palette |
| `--color-secondary` | `#6B6F78` | Palette |
| `--color-white` | `#FFFFFF` | Palette |
| `--color-page` | about `#E7E8EA` | To be sampled from screenshot 1 |
| `--color-surface` | about `#F4F4F6` | To be sampled |
| `--color-bar-light`, `--color-bar-dark` | to be sampled | Screenshot 1 chart |
| `--color-chip-negative-bg`, `--color-chip-negative-fg` | to be sampled | Pale-red chip |
| `--color-alert-dot` | to be sampled | Bell dot |
| `--color-conf-high`, `--color-conf-mid` | to be sampled | Screenshot 7 green and amber text |
| `--color-negative-text` | to be sampled | Red amounts in screenshot 5 |
| Mint gradient stops | to be sampled | Screenshots 4 and 6 |

Sampled values are measured from the screenshot pixels, not estimated by eye, and reported with the Phase 1 review.

- Type: Manrope first, compared numeral by numeral against the reference at the hero size; Arabic companion to be chosen at the same review (IBM Plex Sans Arabic is the first candidate). Fonts are loaded the way the old app loads fonts (a stylesheet link), so no package is added. Sizes: hero 96px weight 500, KPI 28px, card title 17px with 13px grey description, table header 11px uppercase tracked.
- Shape: cards 20px radius, no border, 8px gaps; tabs and buttons 10px; chips are small pills; popovers white, 16px radius, soft shadow.
- Icons: the Material icon font the old app already loads through `@angular/material/icon`, at a light weight, to stay close to the reference's line icons.
- Angular Material is used for icons and tooltips only, as today; CDK for overlays, focus handling and drag and drop.
- Layout uses logical properties throughout, so Arabic mirrors without a second stylesheet.

Component kit (each built once against its screenshot): top bar, hero block, KPI card (with black selected state), distribution chart, survey card with step chart, dark gauge card, trend card, dark mini widget, mint summary card, alerts popover, prediction table, scenario planner (range tabs, bar and line chart with tooltip, assumptions card, segmented control, toggle tile, dashed add zone, footer actions). Supporting pieces taken from those: sub-tab pill row, chip, toggle, white field, black and white buttons, alert row, white tile, popover and dialog, avatar and avatar stack, paginator, empty state, toast.

Screen types without a reference, and the kit pieces they are assembled from:

| Screen type | Built from | Gallery example |
|---|---|---|
| Data table | Prediction table, pill filters, paginator | Customer invoices |
| Detail page | Hero block, KPI cards, alert rows for the timeline, white tiles | Deal detail |
| Form | White fields on a card surface, black primary button, toggle tiles | New invoice |
| Kanban board | White tiles on card-surface columns | Sales pipeline |
| Chat inbox | Alert rows for the list, white tiles for messages, white field composer | WhatsApp inbox |
| Ledger | Prediction table with totals row and segmented control | General ledger |
| Calendar | White tiles in a card-surface grid, chips for events | Tax calendar |
| File browser | White tiles (grid) and prediction table (list) | Drive |
| Settings page | Sub-tab pills, form pattern, toggle tiles | Organisation settings |

---

## 6. Phases and evidence

Phase 1, part 1: tokens, shell, kit, sign-in flow (sign in, onboarding, invite acceptance), Overview › Dashboard, Analytics › Scenario planner. Part 2: the pattern gallery at `/gallery` (development builds only, behind `authGuard`), nine screens, each wired to real data from the listed example.

Phase 1 review package: Overview and Analytics at 1440px beside screenshots 1 and 5, the popover, summary card and prediction table beside screenshots 3, 6 and 7, the gallery, and a list of every deviation. Then stop.

Phase 2 order, one commit per tab: Overview (My day, Assistant, Alerts) · Customers · Transactions (largest: about half of all rows) · Analytics (Sales performance, Customers 360) · Activity · Settings and Profile · public flows and client portal.

After each tab: `ng build`, `ng lint` and `ng test` output, the parity row ranges ticked in `docs/parity`, and the commit hash.

Git: `bento-crm-next` gets its own repository, work on a branch `next/phase-1`, local commits only, no push.

Running locally: the API at the address in `src/environments/environment.ts`; the dev server on a free port chosen at Phase 1 start (the old app uses 3000).

---

## 7. Risks worth knowing now

1. Much of the old app's behaviour lives in `app.ts` rather than in routes: sign-in rendering, search, Create menu, notification polling, WhatsApp stream lifecycle, push registration. All of it is in `docs/parity/01` and is rebuilt in the new shell.
2. Several flows are driven by signals instead of URLs (`pendingQuickAction`, `navigateTab`, `taskFilter`, `ticketFilter`). Because `crm-state.service.ts` is carried unchanged, they keep working; the new pages must read them the same way.
3. Hidden query parameters must keep working: `/onboarding?token=`, `/invite/accept?token=` and `?invitationId=`, `/pay/:token?mock=` and `?status=success`, `/portal/accept?token=`, `/portal/reset?token=`, `/inbox?c=`, `/checklists?open=`, `/ledger?tab=entries&entry=`, and the ledger and VAT date parameters.
4. Native-only paths (camera capture on the documents inbox, push registration, push deep links) do nothing in a browser and are easy to lose. They are parity rows and are tested on a device build before the Activity tab is closed.
5. Two permission systems coexist (legacy `canManage*` flags and authorities) and disagree for managers. Both are carried unchanged.
6. `sales.component.ts` (3,814 lines), `partners.component.ts` (1,912) and `finance.component.ts` (1,660) hold most of the product's forms. Their new versions are split into several files while keeping the routed component's path and class name.
7. Money and date formatting is hard-wired in places (`fr-FR` and " MAD" on the dashboard, `fr-MA` on pay and portal, `en-US` in search). "Keep existing formatting" is applied literally, screen by screen, as recorded in the parity rows.

---

## 8. Parity inventory index

Total: **1557 parity rows** (1546 from `bento-crm` plus 11 API-only functions, section 9), all unticked. Guards and authorities for each route are in section 2.2; each parity file repeats them per screen together with the in-page permission checks.


### `parity/01-shell-core-public-portal.md`: Shell, core, public flows, client portal (192 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| 1.1 Bootstrap and chrome decision | 13 | S-001 to S-013 |
| 1.2 Sidebar (`NAV_SECTIONS`, `src/app/nav.ts`) | 23 | S-014 to S-036 |
| 1.3 Top bar | 14 | S-037 to S-050 |
| 1.4 Notification / inbox drawer (`src/app/shared/notification-inbox-drawer.component.ts`) | 9 | S-051 to S-059 |
| 1.5 AI assistant panel (`src/app/shared/assistant-panel.component.ts`) | 11 | S-060 to S-070 |
| 1.6 Support modal (`src/app/shared/support-modal.component.ts`) | 7 | S-071 to S-077 |
| 1.7 Toasts and confirm dialog | 2 | S-078 to S-079 |
| 1.8 Module hub | 2 | S-080 to S-081 |
| 1.9 Language and theme | 7 | S-082 to S-088 |
| 2.1 Guards | 5 | S-089 to S-093 |
| 2.2 HTTP interceptor (`AuthInterceptor`) | 6 | S-094 to S-099 |
| 2.3 Base API, config and services | 14 | S-100 to S-113 |
| 2.4 Build, config, tooling | 12 | S-114 to S-125 |
| 3.1 Staff login | 9 | S-126 to S-134 |
| 3.2 New organization / join (`/onboarding`) | 8 | S-135 to S-142 |
| 3.3 Invitation acceptance (`/invite/accept`) | 5 | S-143 to S-147 |
| 3.4 Pay-by-Link (`/pay/:token`) | 8 | S-148 to S-155 |
| 3.5 Shared drive file (`/f/:token`) | 2 | S-156 to S-157 |
| 3.6 Flows that do not exist | 4 | S-158 to S-161 |
| 4.1 Routes, guards, session | 5 | S-162 to S-166 |
| 4.2 Portal login (`/portal/login`) | 3 | S-167 to S-169 |
| 4.3 Forgot password (`/portal/forgot`) | 1 | S-170 to S-170 |
| 4.4 Accept invitation / reset password (`/portal/accept`, `/portal/reset`) | 2 | S-171 to S-172 |
| 4.5 Portal shell | 4 | S-173 to S-176 |
| 4.6 Portal pages | 13 | S-177 to S-189 |
| 5. Roles, authorities and permission flags | 3 | S-190 to S-192 |

### `parity/02-api-services.md`: API services (endpoint catalogue, no checklist rows)


### `parity/03-overview-customers-sales.md`: Overview, Customers, Sales, Marketing (493 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| Dashboard — src/app/pages/dashboard.component.ts | 42 | C-001 to C-042 |
| Analytics — src/app/pages/analytics.component.ts | 20 | C-043 to C-062 |
| Sales (Deals / Proposals / Purchase Orders) — src/app/pages/sales.component.ts | 96 | C-063 to C-158 |
| Deal detail — src/app/pages/deal-detail.component.ts | 45 | C-159 to C-203 |
| Lead detail — src/app/pages/lead-detail.component.ts | 33 | C-204 to C-236 |
| Customer card (convert-to-customer / edit customer record) — src/app/pages/customer-card.component.ts | 18 | C-237 to C-254 |
| Customer 360 card — src/app/pages/customer-360-card.component.ts | 11 | C-255 to C-265 |
| Partners directory (Leads / Customers / Prospects / Suppliers) — src/app/pages/partners.component.ts | 64 | C-266 to C-329 |
| Collaboration Groups (chat + meetings) — src/app/pages/groups.component.ts | 17 | C-330 to C-346 |
| Marketing (campaign list) — src/app/pages/marketing.component.ts | 20 | C-347 to C-366 |
| Campaign detail — src/app/pages/campaign-detail.component.ts | 25 | C-367 to C-391 |
| Simple (Email/SMS) campaign modal — src/app/shared/simple-campaign-modal.component.ts | 3 | C-392 to C-394 |
| WhatsApp campaign composer modal — src/app/shared/whatsapp-campaign-modal.component.ts | 10 | C-395 to C-404 |
| WhatsApp campaign live detail drawer — src/app/shared/whatsapp-campaign-detail.component.ts | 6 | C-405 to C-410 |
| Import Leads modal — src/app/shared/import-leads-modal.component.ts | 7 | C-411 to C-417 |
| Shared: PartnerLedgerComponent — src/app/shared/partner-ledger.component.ts | 9 | C-418 to C-426 |
| Shared: PartnerScheduleCalendarComponent — src/app/shared/partner-schedule-calendar.component.ts | 8 | C-427 to C-434 |
| Shared: RelatedWorkComponent — src/app/shared/related-work.component.ts | 5 | C-435 to C-439 |
| Shared: RelatedEntityPickerComponent — src/app/shared/related-entity-picker.component.ts | 4 | C-440 to C-443 |
| Shared: AttachmentsComponent — src/app/shared/attachments.component.ts | 7 | C-444 to C-450 |
| Shared: FilePreviewComponent — src/app/shared/file-preview.component.ts | 6 | C-451 to C-456 |
| Shared: UserPickerComponent — src/app/shared/user-picker.component.ts | 5 | C-457 to C-461 |
| Shared: PaginatorComponent — src/app/shared/paginator.component.ts | 6 | C-462 to C-467 |
| Shared: AvatarStackComponent — src/app/shared/avatar-stack.component.ts | 1 | C-468 to C-468 |
| Shared: DimensionChipsComponent — src/app/shared/dimension-chips.component.ts | 2 | C-469 to C-470 |
| Shared: DimensionFieldsComponent — src/app/shared/dimension-fields.component.ts | 5 | C-471 to C-475 |
| Shared: CreatedByBadgeComponent — src/app/shared/created-by-badge.component.ts | 1 | C-476 to C-476 |
| Shared: DataStatusBannerComponent — src/app/shared/data-status-banner.component.ts | 3 | C-477 to C-479 |
| Shared UI primitives — src/app/shared/ui/* | 14 | C-480 to C-493 |

### `parity/04-activity.md`: Activity (213 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| 1. Tasks — `/tasks` | 40 | A-001 to A-040 |
| 2. Checklists ("Documents à fournir") — `/checklists` | 21 | A-041 to A-061 |
| 2b. Client checklists card (embedded on the customer card, `partners/:id/customer-card`) | 1 | A-062 to A-062 |
| 2c. Client portal access card (embedded on the customer card) | 7 | A-063 to A-069 |
| 3. Missions — `/missions` | 23 | A-070 to A-092 |
| 3b. Deal missions panel (embedded on the deal page, `sales/deals/:dealId`) | 2 | A-093 to A-094 |
| 4. WhatsApp inbox — `/inbox` | 25 | A-095 to A-119 |
| 5. Tickets list — `/tickets` | 14 | A-120 to A-133 |
| 6. Ticket detail — `/tickets/:id` | 20 | A-134 to A-153 |
| 7. Documents inbox (inbound documents) — `/inbox-documents` | 18 | A-154 to A-171 |
| 8. Documents drive — `/drive` | 21 | A-172 to A-192 |
| 9. Automation — `/automation` | 21 | A-193 to A-213 |

### `parity/05-transactions-finance-inventory.md`: Transactions: finance, documents, inventory (260 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| 0. Formatting rules and shared helpers | 23 | T-001 to T-023 |
| 1. Finance shell — `/finance` | 8 | T-024 to T-031 |
| 2. Finance — Customer invoices tab (`/finance?tab=Customer`) and Supplier bills tab (`/finance?tab=Vendor`) | 19 | T-032 to T-050 |
| 3. Create invoice / bill modal (customer invoice and supplier bill) | 15 | T-051 to T-065 |
| 4. Payment link dialog (customer invoice) | 6 | T-066 to T-071 |
| 5. Schedule payment dialog (supplier bill) | 1 | T-072 to T-072 |
| 6. Credit note dialog | 4 | T-073 to T-076 |
| 7. Finance — Recovery tab (`/finance?tab=Recovery`) | 5 | T-077 to T-081 |
| 8. Finance — Aging tab (`?tab=Aging`, side CUSTOMER) and SupplierAging tab (`?tab=SupplierAging`, side VENDOR) | 4 | T-082 to T-085 |
| 9. Finance — Expenses tab (`/finance?tab=Expenses`) | 13 | T-086 to T-098 |
| 10. Advance invoices (dialog, deal/proposal panel, customer-card block) | 10 | T-099 to T-108 |
| 11. Quotes ("Proposals") — `/sales`, internal tab `proposals` | 24 | T-109 to T-132 |
| 12. Purchase orders — `/sales` internal tab `pos`, deal detail, bill conversion | 21 | T-133 to T-153 |
| 13. Recurring invoices / bills — `/finance/recurring` | 11 | T-154 to T-164 |
| 14. Delivery notes — `/finance/delivery-notes` | 15 | T-165 to T-179 |
| 15. Expense reports — `/finance/expense-reports` and `/finance/expense-reports/:id` | 23 | T-180 to T-202 |
| 16. Partner balances and statements — `/finance/receivables/balances`, `/finance/payables/balances`, statement pages | 12 | T-203 to T-214 |
| 17. Inventory — `/inventory` | 8 | T-215 to T-222 |
| 17a. Stock tab (`?tab=stock`) | 3 | T-223 to T-225 |
| 17b. Products tab (`?tab=products`) | 5 | T-226 to T-230 |
| 17c. Movements tab (`?tab=movements`) | 2 | T-231 to T-232 |
| 17d. Value tab (`?tab=value`) | 1 | T-233 to T-233 |
| 17e. Stock dialogs | 6 | T-234 to T-239 |
| 18. Settings — Stock (`/settings/stock`) | 5 | T-240 to T-244 |
| 19. Settings — Invoice template (`/settings/invoice-template`) | 7 | T-245 to T-251 |
| 20. Settings — Payments (`/settings/payments`) | 1 | T-252 to T-252 |
| 21. Settings — Billing / automatic reminders (`/settings/billing`) | 3 | T-253 to T-255 |
| 22. Public pay page — `/pay/:token` | 5 | T-256 to T-260 |

### `parity/06-transactions-bank-ledger-assets-tax.md`: Transactions: bank, ledger, assets, tax (251 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| 1. Bank page shell — route `/bank` | 4 | L-001 to L-004 |
| 2. Bank → Cash position — `/bank` (default) or `/bank?tab=cash` | 11 | L-005 to L-015 |
| 3. Bank → Bank transactions — `/bank?tab=transactions` | 22 | L-016 to L-037 |
| 4. Bank → Bank journal — `/bank?tab=journal` | 13 | L-038 to L-050 |
| 5. Bank → Cash register (caisse, account 5161) — `/bank?tab=register` | 8 | L-051 to L-058 |
| 6. Bank → Bank accounts — `/bank?tab=accounts` | 10 | L-059 to L-068 |
| 7. Bank → Matching rules — `/bank?tab=rules` | 4 | L-069 to L-072 |
| 8. General Ledger page shell — route `/ledger` | 8 | L-073 to L-080 |
| 9. Ledger shared components (used by these screens and by other modules) | 5 | L-081 to L-085 |
| 10. Ledger → Chart of accounts — `/ledger` (default) or `/ledger?tab=accounts` | 9 | L-086 to L-094 |
| 11. Ledger → Journal entries — `/ledger?tab=entries[&entry=<id>]` | 15 | L-095 to L-109 |
| 12. Ledger → General ledger (grand livre) — `/ledger?tab=ledger[&accountFrom=&accountTo=&from=&to=]` | 11 | L-110 to L-120 |
| 13. Ledger → Trial balance (balance générale) — `/ledger?tab=trial` | 4 | L-121 to L-124 |
| 14. Ledger → Financial statements (Bilan / CPC, CGNC) — `/ledger?tab=statements` | 13 | L-125 to L-137 |
| 15. Ledger → Cost centers — `/ledger?tab=cost-centers` | 5 | L-138 to L-142 |
| 16. Ledger → Posting setup — `/ledger?tab=setup` | 18 | L-143 to L-160 |
| 17. Ledger → Closing — `/ledger?tab=closing` | 15 | L-161 to L-175 |
| 18. Ledger → VAT — `/ledger?tab=vat[&date=YYYY-MM-DD]` | 8 | L-176 to L-183 |
| 19. Ledger → Cut-off (FNP, FAE, CCA, PCA) — `/ledger?tab=cutoff[&date=YYYY-MM-DD]` | 9 | L-184 to L-192 |
| 20. "Export for accountant" dialog (General Ledger header and closing checklist) | 2 | L-193 to L-194 |
| 21. Ledger → Payroll — component built but NOT reachable (`payroll` is not in `TABS`) | 7 | L-195 to L-201 |
| 22. Fixed assets — route `/assets` | 21 | L-202 to L-222 |
| 23.1 Shell | 3 | L-223 to L-225 |
| 23.2 Deadlines tab — `/tax-calendar` | 11 | L-226 to L-236 |
| 23.3 Profiles tab — `/tax-calendar?tab=profiles` | 6 | L-237 to L-242 |
| 24. Shared helpers — what each computes | 9 | L-243 to L-251 |

### `parity/07-settings-profile.md`: Settings and profile (137 rows)

| Screen or section | Rows | Ids |
|---|---|---|
| 1. Shared components (described once) | 10 | G-001 to G-010 |
| 2. Settings shell — `settings` | 2 | G-011 to G-012 |
| 3. Organization — `settings/organization` | 8 | G-013 to G-020 |
| 4. Users — `settings/users` | 20 | G-021 to G-040 |
| 5. Teams — `settings/teams` | 9 | G-041 to G-049 |
| 6. Groups — `settings/groups` (same component as top-level `groups`) | 12 | G-050 to G-061 |
| 7. WhatsApp — `settings/whatsapp` | 12 | G-062 to G-073 |
| 8. Billing (payment reminders) — `settings/billing` | 7 | G-074 to G-080 |
| 9. Payments — `settings/payments` | 4 | G-081 to G-084 |
| 10. Inboxes — `settings/inboxes` | 9 | G-085 to G-093 |
| 11. Stock — `settings/stock` | 6 | G-094 to G-099 |
| 12. Invoice template — `settings/invoice-template` (tab "Invoices") | 10 | G-100 to G-109 |
| 13. API tokens — `settings/api-tokens` | 6 | G-110 to G-115 |
| 14. Brands — `settings/brands` | 4 | G-116 to G-119 |
| 15. Categories — `settings/categories` | 4 | G-120 to G-123 |
| 16. User profile — `profile` and `settings/users/:userId` | 14 | G-124 to G-137 |

### `parity/08-api-controllers-and-widget-feeds.md`: bento-api controllers and widget feeds (reference, no checklist rows)



---

## 9. `bento-api` functions that no screen uses today

Sections 1 to 8 measure parity against `bento-crm`. This section measures the other direction: the 484 endpoints of `bento-api` compared with the 428 distinct endpoints the front end calls (lists in `parity/08` and `parity/02`, compared by verb and path).

Result: 424 endpoints match. 60 API endpoints are never called by `bento-crm`. 4 front-end calls have no endpoint on this API branch.

### 9.1 Functions to add (approved on 2026-12-06; tracked as rows X-01 to X-11 in `parity/09-api-only-functions.md`)

No API change is needed for any of these; the endpoints exist.

| Row | Function | Endpoints | Authority | Proposed place |
|---|---|---|---|---|
| X-01 | Trash and restore for 13 record types: partners, deals, proposals, purchase orders, invoices, payments, products, tasks, tickets, campaigns, brands, business types, automation rules | `GET /{type}/deleted`, `POST /{type}/{id}/restore` (26 endpoints) | the `*_DELETE` authority of each type | A "Deleted" option in the filter pills of each list, with a Restore action on the row |
| X-02 | Payments list, payments of one invoice, payments of one partner, edit a payment, delete a payment | `GET /payments`, `GET /payments/invoice/{id}`, `GET /payments/partner/{id}`, `GET /payments/{id}`, `PATCH /payments/{id}`, `DELETE /payments/{id}` | `PAYMENTS_READ`, `PAYMENTS_WRITE`, `PAYMENTS_DELETE` | Transactions › Payments (new pill); per-invoice and per-partner lists inside the invoice dialog and the customer card |
| X-03 | Latest payment link of an invoice | `GET /invoices/{id}/payment-link` | `INVOICES_READ` | Payment link dialog: show the existing link before creating a new one |
| X-04 | History of automatic reminders sent for an invoice | `GET /invoice-reminders/history` | `INVOICES_READ` | Transactions › Invoices › Recovery, in the invoice row detail |
| X-05 | Bulk delete partners and bulk import partners in one request | `POST /partners/batch-delete`, `POST /partners/batch-import` | `PARTNERS_DELETE`, `PARTNERS_CREATE` | Customers lists: bulk bar and the import leads dialog. The current import sends rows one by one; payloads for existing actions stay as they are, the batch calls are offered as an extra bulk action |
| X-06 | Edit and delete business types | `PATCH /business-types/{id}`, `DELETE /business-types/{id}`, `GET /business-types/{id}` | `PARTNERS_WRITE`, `PARTNERS_DELETE` | Settings › Categories, as a second list |
| X-07 | Send a notification to a colleague | `POST /notifications` | `ADMIN_ACCESS` or `USERS_WRITE` | Overview › Alerts, "New alert" action |
| X-08 | WhatsApp: pause and resume outreach, disconnect without unlinking | `POST /whatsapp/account/outreach/pause`, `/resume`, `POST /whatsapp/account/baileys/stop` | `WHATSAPP_ADMIN` | Settings › WhatsApp |
| X-09 | WhatsApp: find a conversation by phone number; check one message's delivery status | `GET /whatsapp/conversations/lookup`, `GET /whatsapp/messages/{id}` | `WHATSAPP_READ` | Activity › Inbox: search field and message status refresh |
| X-10 | VAT determination (which VAT rule applies to a document) | `GET /ledger/vat-determination` | `LEDGER_READ` or `INVOICES_READ` | Invoice form: shows the rule the server would apply. Needs a read of the service code before the row is final |
| X-11 | Push status for the current device | `GET /devices/push-status` | signed in | Profile, notifications section |

### 9.2 Endpoints that need no screen

| Group | Endpoints | Reason |
|---|---|---|
| Webhooks | `POST /webhooks/baileys`, `GET` and `POST /webhooks/whatsapp`, `POST /webhooks/stripe`, `POST /public/inbound/email/{secret}` | Called by outside services, not by a user |
| Token self-check | `GET /api-tokens/me` | For programs that use an API token |
| Test helper | `POST /whatsapp/simulate/status` | Simulates a delivery receipt; a development tool. Left out unless you want it in Settings › WhatsApp |
| Single-record reads | `GET /bank/accounts/{id}`, `GET /bank/transactions/{id}`, `GET /brands/{id}`, `GET /assets/{id}`, `GET /proposal-templates/{id}`, `GET /recurring-invoices/{id}` | The same data already arrives in the list calls; used where a deep link needs to load one record |

### 9.3 Front-end calls with no endpoint

`GET`, `POST /payroll-runs` and `PUT`, `DELETE /payroll-runs/{id}` are called by the ledger payroll tab, which is unreachable in `bento-crm`, and no controller serves them on the `claude/phase5` branch. The payroll tab stays out (1.4 item 12) unless the endpoints exist on another branch.

### 9.4 Limits of this comparison

It is a path comparison. It shows that an endpoint is called, not that every field of its request or every filter it accepts is used by a screen. 225 of the 484 endpoints have no description in the code, so their purpose in `parity/08` is inferred from the method name. A field-level check is done per tab in Phase 2, when each form is rebuilt against its request type.
