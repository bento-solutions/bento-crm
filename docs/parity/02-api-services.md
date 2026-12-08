# 02 — API services audit (bento-crm → bento-crm-next parity)

Source audited: `C:/Users/ASUSTUF16/Desktop/bento-crm` (working tree as found, read-only). All `path:line` citations are relative to that root.
In the method tables the first column is `method:line`; the line number refers to the file named in the section header.

## 0. Cross-cutting facts

| Fact | Where |
|---|---|
| API base URL = `environment.apiUrl`, exposed as `API_CONFIG.baseUrl`. Every path below is relative to it (it already ends in `/api/v1`). | `src/app/core/config/api-config.ts:4` |
| Environment values: local `http://localhost:8081/api/v1`, dev `https://apidev.crmbento.com/api/v1`, prod `https://api.crmbento.com/api/v1` (file swapped by Angular build configuration). | `src/environments/environment.ts`, `environment.dev.ts`, `environment.prod.ts` |
| `HTTP_CONFIG`: timeout 30 000 ms, retryAttempts 3, retryDelay 1000 ms. | `src/app/core/config/api-config.ts:72-76` |
| `API_CONFIG.endpoints` also declares `users`, `partners`, `deals`, `proposals`, `invoices`, `tickets`, `tasks` path helpers, but only `auth`, `organizations` and `invitations` are actually referenced by services (the others are dead constants; the real calls use string literals). | `src/app/core/config/api-config.ts:30-68` |
| HttpClient is provided with `withFetch()` + DI interceptors; single interceptor `AuthInterceptor`. | `src/app/app.config.ts:19-23` |
| `AuthInterceptor` (staff): adds `withCredentials: true`, `Authorization: Bearer <localStorage.accessToken>` (never on `/auth/login`, `/auth/refresh`, or `POST /organizations` signup), forces `Content-Type: application/json` unless the body is `FormData`. On 401 with a token: retries with a newer token if one is already stored, else one shared refresh (`AuthApiService.refresh(localStorage.refreshToken)`) serialised across tabs by Web Lock `bento-auth-refresh`; stores `accessToken`/`refreshToken`; calls `CrmStateService.logout()` only when the refresh itself is rejected with 401/403 and the stored refresh token is unchanged. | `src/app/core/interceptors/auth.interceptor.ts:32-187` |
| `AuthInterceptor` (portal): URLs matching `isPortalApiUrl` use the portal token from `PortalSessionStore` (none on portal auth URLs), no `withCredentials`, JSON content type unless FormData or null body; a 401 with a token calls `portal.expire()`. | `src/app/core/interceptors/auth.interceptor.ts:64-78` |
| Error contract: every `BaseApiService` call rejects with `ApiClientError` (status, detail, title, validationErrors, organizations, body). Exception: `InvitationApiService` rethrows the raw `HttpErrorResponse`. | `src/app/core/services/base-api.service.ts:36-56,152-181`; `src/app/core/services/invitation-api.service.ts:83-85` |
| Pagination envelope `PageResponse<T>` = `{ content, page, size, total_elements, total_pages }` (snake_case counters). Most list wrappers in `ApiService` unwrap `.content` and send NO page params, i.e. they read only the backend's default first page (default 20 per the comment at `api.service.ts:404`). | `src/app/services/api.service.ts:17-23` |

---

## 1. Core services (`src/app/core/services`)

### 1.1 `src/app/core/services/base-api.service.ts` — `BaseApiService`

- Base path: `API_CONFIG.baseUrl` (`:81`). Pure HTTP wrapper (no state), `providedIn: 'root'`, constructor-injected `HttpClient` (`:84`). Parent class of nearly every API class.
- No endpoints of its own. Protected helpers:

| helper | line | behaviour |
|---|---|---|
| `get<T>(endpoint, params?)` | 86 | timeout 30 s; retry ×3: status 0 / ≥500 → linear back-off `1000 ms × retryCount`; 429 → waits `X-Rate-Limit-Retry-After-Seconds` (min 1 s) if ≤ 5 s, else fails; other 4xx not retried |
| `post<T>(endpoint, body)` | 105 | timeout; retry ×3 on 429 only (`rateLimitDelay`) |
| `patch<T>(endpoint, body)` | 114 | same as post |
| `put<T>(endpoint, body)` | 123 | timeout only, no retry |
| `delete<T>(endpoint)` | 131 | timeout; retry ×3 on 429 only. No body support |
| `getBlob(endpoint)` | 140 | `responseType: 'blob'`, timeout, no retry, no query params |
| `buildUrl(endpoint)` | 148 | `${baseUrl}${endpoint}` |
| `handleError(error)` | 152 | maps to `ApiClientError`; parses string bodies as JSON; message = `detail` → `title` → Angular message |

- Exports: `ApiResponse<T>`, `ApiFieldError`, `ApiErrorBody`, `ApiClientError` (class), `BaseApiService`. Private: `MAX_RATE_LIMIT_WAIT_SECONDS = 5`, `rateLimitDelay()`.

### 1.2 `src/app/core/services/auth-api.service.ts` — `AuthApiService extends BaseApiService`

Pure HTTP wrapper. Paths from `API_CONFIG.endpoints.auth`.

<!-- svc: AuthApiService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `login`:53 | POST | `/auth/login` | `LoginRequest` `{email,password,organization_id?}` | `LoginResponse` | interceptor sends no bearer token |
| `logout`:57 | POST | `/auth/logout` | `{}` | `unknown` | |
| `refresh`:61 | POST | `/auth/refresh` | `{refresh_token}` | `LoginResponse` | called by `AuthInterceptor`; no bearer token |
| `me`:65 | GET | `/auth/me` | — | `CurrentUser` | |

Exports: `LoginRequest`, `OrganizationChoice`, `LoginResponse` (`access_token`, `refresh_token?`, `token_type?`, `expires_in?`, `user`), `CurrentUser` (snake_case fields).

### 1.3 `src/app/core/services/organization-api.service.ts` — `OrganizationApiService extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: OrganizationApiService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `create`:39 | POST | `/organizations` | `CreateOrganizationRequest` | `OrganizationResponse` | public signup; interceptor strips token |
| `me`:43 | GET | `/organizations/me` | — | `OrganizationResponse` | |
| `update`:47 | PATCH | `/organizations/me` | `Partial<CreateOrganizationRequest>` | `OrganizationResponse` | |
| `uploadLogo`:51 | POST | `/organizations/me/logo` | multipart `file` | `OrganizationResponse` | multipart upload |

Exports: `CreateOrganizationRequest` (`stock_issue_trigger?: 'DEAL_WON' | 'INVOICE_SENT' | 'MANUAL'`), `OrganizationResponse`.

### 1.4 `src/app/core/services/invitation-api.service.ts` — `InvitationApiService extends BaseApiService`

Pure HTTP wrapper. Overrides `handleError` to rethrow the raw `HttpErrorResponse` (`:83`).

<!-- svc: InvitationApiService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:87 | GET | `/invitations` | — | `InvitationDto[]` | plain array |
| `create`:91 | POST | `/invitations` | `CreateInvitationRequest` | `InvitationDto` | |
| `update`:95 | PATCH | `/invitations/{id}` | `CreateInvitationRequest` | `InvitationDto` | |
| `resend`:99 | POST | `/invitations/{id}/resend` | `{}` | `InvitationDto` | |
| `revoke`:103 | POST | `/invitations/{id}/revoke` | `{}` | `InvitationDto` | |
| `preview`:116 | GET | `/public/invitations` | query `token` | `InvitationPreview` | unauthenticated; direct `this.http.get`, no retry |
| `accept`:126 | POST | `/public/invitations/accept` | `AcceptInvitationRequest` | `LoginResponse` | unauthenticated; returns a session |
| `acceptLoggedIn`:134 | POST | `/invitations/{id}/accept-logged-in` | `{}` | `LoginResponse` | |
| `getMyPendingInvitations`:139 | GET | `/invitations/my-pending` | — | `InvitationDto[]` | |

Exports: `InvitationRole` = `'ADMIN' | 'MANAGER' | 'SALESPERSON' | 'SUPPORT' | 'VIEWER'`; `InvitationStatus` = `'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED'`; `CreateInvitationRequest`, `InvitationDto`, `InvitationPreview`, `AcceptInvitationRequest`.

### 1.5 `src/app/core/services/native.service.ts` — `NativeService`

Does NOT extend `BaseApiService`; injects `HttpClient` and `Router` directly and builds URLs from `API_CONFIG.baseUrl`. Holds private flags (`listening`, `registering`) and the push token in `localStorage['bento_push_token']`. Capacitor wrapper (camera + push); every method is a no-op in a browser.

<!-- svc: NativeService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `registerPush`:85 | POST | `/devices` | `{platform: 'android' or 'ios', token}` | ignored | fired from the Capacitor `registration` listener; no timeout/retry |
| `unregisterPush`:113 | DELETE | `/devices` | DELETE **with body** `{token}` | ignored | errors swallowed |

Other: `takePhoto()` (`:54`) uses `fetch(photo.webPath)` (`:62`) on a local Capacitor file URI to build a `File` — not an API call. Dynamic imports of `@capacitor/camera`, `@capacitor/push-notifications`.
Exports: `pushRoute(entityType, entityId)` (maps `DOCUMENT_REQUEST`, `TAX_DEADLINE`, `INBOUND_DOCUMENT`, `MISSION`, `TASK`, `TICKET`, `DEAL`, `LEAD`, `WA_CONVERSATION`, `INVOICE`, `SUPPLIER_BILLS` to app routes, `:15-31`), `pushPlatform()`, `NativeService`.

---

## 2. `src/app/services/api.service.ts` — `ApiService extends BaseApiService`

Pure HTTP wrapper (no signals), but with a heavy enum/field translation layer at the boundary (see below). 920 lines. List methods return the unwrapped `content` array unless noted.

<!-- svc: ApiService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `getMe`:256 | GET | `/auth/me` | — | `CurrentUser` | |
| `getOrganization`:261 | GET | `/organizations/me` | — | `Organization` | |
| `updateOrganization`:265 | PATCH | `/organizations/me` | `Partial<Organization>` | `Organization` | |
| `uploadOrganizationLogo`:269 | POST | `/organizations/me/logo` | multipart `file` | `Organization` | multipart |
| `getUsers`:276 | GET | `/users` | — | `CrmUser[]` | page unwrapped, default page only |
| `getUserDirectory`:286 | GET | `/users/directory` | — | `any[]` | plain array; fallback for roles without USERS_READ |
| `getUser`:291 | GET | `/users/{id}` | — | `CrmUser` | |
| `createUser`:295 | POST | `/users` | `unknown` | `CrmUser` | |
| `updateUser`:299 | PATCH | `/users/{id}` | `unknown` | `CrmUser` | |
| `updateOwnProfile`:303 | PATCH | `/users/me` | `unknown` | `CrmUser` | |
| `deactivateUser`:307 | POST | `/users/{id}/deactivate` | `{}` | `CrmUser` | |
| `getTeams`:312 | GET | `/teams` | — | `CrmTeam[]` | page unwrapped |
| `getTeam`:318 | GET | `/teams/{id}` | — | `CrmTeam` | |
| `createTeam`:322 | POST | `/teams` | `unknown` | `CrmTeam` | |
| `updateTeam`:326 | PATCH | `/teams/{id}` | `unknown` | `CrmTeam` | |
| `deleteTeam`:330 | DELETE | `/teams/{id}` | — | `unknown` | |
| `getGroups`:335 | GET | `/groups` | — | `CrmGroup[]` | page unwrapped |
| `getGroup`:341 | GET | `/groups/{id}` | — | `CrmGroup` | |
| `createGroup`:345 | POST | `/groups` | `unknown` | `CrmGroup` | |
| `updateGroup`:349 | PATCH | `/groups/{id}` | `unknown` | `CrmGroup` | |
| `deleteGroup`:353 | DELETE | `/groups/{id}` | — | `unknown` | |
| `getGroupMessages`:358 | GET | `/groups/{id}/messages` | — | `GroupMessage[]` | page unwrapped |
| `createGroupMessage`:364 | POST | `/groups/{id}/messages` | `unknown` | `GroupMessage` | |
| `getGroupStreamUrl`:368 | GET | `/groups/{id}/stream` | query `token` added by the caller | SSE stream | **SSE**: only builds the URL; the `EventSource` is opened in `src/app/pages/groups.component.ts:679` (see §6) |
| `getGroupMeetings`:384 | GET | `/groups/{id}/meetings` | — | `GroupMeeting[]` | page unwrapped |
| `createGroupMeeting`:390 | POST | `/groups/{id}/meetings` | `unknown` | `GroupMeeting` | |
| `getPartners`:398 | GET | `/partners` | optional Pageable params | `Partner[]` | page unwrapped; no `type` filter server-side |
| `getPartnersByType`:407 | GET | `/partners/type/{type}` | `size=1000` | `Partner[]` | page unwrapped |
| `getLeadKpi`:413 | GET | `/partners/stats/leads` | — | `LeadKpiStats` | |
| `getPartnersByStage`:417 | GET | `/partners/stage/{stage}` | `size=1000` | `Partner[]` | page unwrapped |
| `getPartner`:423 | GET | `/partners/{id}` | — | `Partner` | |
| `getCategories`:449 | GET | `/categories` | — | `Category[]` | plain array |
| `createCategory`:453 | POST | `/categories` | `{name,color}` | `Category` | |
| `updateCategory`:457 | PATCH | `/categories/{id}` | `{name,color}` | `Category` | |
| `deleteCategory`:461 | DELETE | `/categories/{id}` | — | `void` | |
| `getBrands`:468 | GET | `/brands` | `size=1000` | `Brand[]` | page unwrapped + `brandFromDto` (snake → camel) |
| `createBrand`:474 | POST | `/brands` | `unknown` | `Brand` | response NOT mapped through `brandFromDto` |
| `updateBrand`:478 | PATCH | `/brands/{id}` | `unknown` | `Brand` | response not mapped |
| `deleteBrand`:482 | DELETE | `/brands/{id}` | — | `void` | |
| `getBusinessTypes`:486 | GET | `/business-types` | `size=1000` | `BusinessType[]` | page unwrapped + `businessTypeFromDto` |
| `createBusinessType`:492 | POST | `/business-types` | `unknown` | `BusinessType` | response not mapped |
| `createPartner`:496 | POST | `/partners` | `unknown` | `Partner` | |
| `updatePartner`:500 | PATCH | `/partners/{id}` | `unknown` | `Partner` | |
| `deletePartner`:504 | DELETE | `/partners/{id}` | — | `unknown` | |
| `getLeadContacts`:509 | GET | `/partners/{id}/contacts` | — | `LeadContact[]` | plain array |
| `createLeadContact`:513 | POST | `/partners/{id}/contacts` | `unknown` | `LeadContact` | |
| `updateLeadContact`:517 | PATCH | `/partners/{id}/contacts/{contactId}` | `unknown` | `LeadContact` | |
| `deleteLeadContact`:521 | DELETE | `/partners/{id}/contacts/{contactId}` | — | `unknown` | |
| `getLeadActivities`:525 | GET | `/partners/{id}/activities` | — | `LeadActivity[]` | plain array |
| `createLeadActivity`:529 | POST | `/partners/{id}/activities` | `unknown` | `LeadActivity` | |
| `deleteLeadActivity`:533 | DELETE | `/partners/{id}/activities/{activityId}` | — | `unknown` | |
| `getLeadStatusHistory`:537 | GET | `/partners/{id}/status-history` | — | `LeadStatusHistory[]` | plain array |
| `createLeadStatusHistory`:541 | POST | `/partners/{id}/status-history` | `unknown` | `LeadStatusHistory` | |
| `getCustomerCard`:545 | GET | `/partners/{id}/customer-card` | — | `CustomerCard` | |
| `saveCustomerCard`:549 | POST | `/partners/{id}/customer-card` | `unknown` | `CustomerCard` | |
| `getPartnerLedger`:553 | GET | `/partners/{id}/ledger` | — | `PartnerLedger` | type from `shared/partner-ledger.model` |
| `getDeals`:558 | GET | `/deals` | optional params | `Deal[]` | page unwrapped + `fromBackendDeal` |
| `getDeal`:564 | GET | `/deals/{id}` | — | `Deal` | stage mapped |
| `createDeal`:568 | POST | `/deals` | `toBackendDeal(deal)` | `Deal` | stage mapped both ways |
| `updateDeal`:572 | PATCH | `/deals/{id}` | `toBackendDeal(deal)` | `Deal` | |
| `deleteDeal`:576 | DELETE | `/deals/{id}` | — | `unknown` | |
| `getDealActivities`:581 | GET | `/deals/{id}/activities` | — | `unknown[]` | plain array |
| `createDealActivity`:585 | POST | `/deals/{id}/activities` | `unknown` | `{id}` | |
| `updateDealActivity`:589 | PATCH | `/deals/{id}/activities/{activityId}` | `unknown` | `unknown` | |
| `deleteDealActivity`:593 | DELETE | `/deals/{id}/activities/{activityId}` | — | `unknown` | |
| `getProposals`:598 | GET | `/proposals` | — | `Proposal[]` | page unwrapped + status mapped |
| `getProposal`:604 | GET | `/proposals/{id}` | — | `Proposal` | |
| `createProposal`:608 | POST | `/proposals` | `toBackendProposal` | `Proposal` | |
| `updateProposal`:612 | PATCH | `/proposals/{id}` | `toBackendProposal` | `Proposal` | |
| `deleteProposal`:616 | DELETE | `/proposals/{id}` | — | `unknown` | |
| `downloadProposalPdf`:620 | GET | `/proposals/{id}/pdf` | — | `Blob` | blob download |
| `getProposalTemplates`:625 | GET | `/proposal-templates` | — | `ProposalTemplate[]` | page unwrapped |
| `createProposalTemplate`:631 | POST | `/proposal-templates` | `unknown` | `ProposalTemplate` | |
| `updateProposalTemplate`:635 | PATCH | `/proposal-templates/{id}` | `unknown` | `ProposalTemplate` | |
| `deleteProposalTemplate`:639 | DELETE | `/proposal-templates/{id}` | — | `unknown` | |
| `getTasks`:644 | GET | `/tasks` | — | `Task[]` | page unwrapped + `fromBackendTask` |
| `getTask`:650 | GET | `/tasks/{id}` | — | `Task` | |
| `createTask`:654 | POST | `/tasks` | `toBackendTask` | `Task` | |
| `updateTask`:658 | PATCH | `/tasks/{id}` | `toBackendTask` | `Task` | |
| `deleteTask`:662 | DELETE | `/tasks/{id}` | — | `unknown` | |
| `getTickets`:667 | GET | `/tickets` | — | `Ticket[]` | page unwrapped, no mapping |
| `getTicket`:673 | GET | `/tickets/{id}` | — | `Ticket` | |
| `createTicket`:677 | POST | `/tickets` | `unknown` | `Ticket` | |
| `updateTicket`:681 | PATCH | `/tickets/{id}` | `unknown` | `Ticket` | |
| `deleteTicket`:685 | DELETE | `/tickets/{id}` | — | `unknown` | |
| `getTicketTasks`:690 | GET | `/tickets/{id}/tasks` | — | `Task[]` | page unwrapped + `fromBackendTask` |
| `createTicketTask`:700 | POST | `/tickets/{id}/tasks` | `toBackendTask` (only `title` required) | `Task` | |
| `getTicketComments`:704 | GET | `/tickets/{id}/comments` | — | `TicketCommentDto[]` | plain array |
| `addTicketComment`:708 | POST | `/tickets/{id}/comments` | `{content, authorName?, authorRole?, isInternal?}` | `TicketCommentDto` | |
| `getInvoices`:713 | GET | `/invoices` | optional params | `Invoice[]` | page unwrapped + `invoiceFromApi` |
| `getInvoice`:719 | GET | `/invoices/{id}` | — | `Invoice` | `invoiceFromApi` |
| `createInvoice`:723 | POST | `/invoices` | `invoiceToApi(invoice)` | `Invoice` | |
| `updateInvoice`:727 | PATCH | `/invoices/{id}` | `invoiceToApi(invoice)` | `Invoice` | |
| `deleteInvoice`:731 | DELETE | `/invoices/{id}` | — | `unknown` | |
| `sendInvoiceReminders`:735 | POST | `/invoices/reminders` | `{invoiceIds, channel, message}` | `{sent, success}` | |
| `downloadInvoicePdf`:739 | GET | `/invoices/{id}/pdf` | — | `Blob` | blob download |
| `getPurchaseOrders`:744 | GET | `/purchase-orders` | — | `PurchaseOrder[]` | page unwrapped + `fromBackendPurchaseOrder` |
| `getPurchaseOrder`:750 | GET | `/purchase-orders/{id}` | — | `PurchaseOrder` | |
| `createPurchaseOrder`:754 | POST | `/purchase-orders` | `toBackendPurchaseOrder` | `PurchaseOrder` | |
| `updatePurchaseOrder`:758 | PATCH | `/purchase-orders/{id}` | `toBackendPurchaseOrder` | `PurchaseOrder` | |
| `deletePurchaseOrder`:762 | DELETE | `/purchase-orders/{id}` | — | `unknown` | |
| `downloadPurchaseOrderPdf`:766 | GET | `/purchase-orders/{id}/pdf` | — | `Blob` | blob download |
| `getCampaigns`:771 | GET | `/campaigns` | — | `Campaign[]` | page unwrapped + `fromBackendCampaign` |
| `getCampaign`:777 | GET | `/campaigns/{id}` | — | `Campaign` | |
| `createCampaign`:781 | POST | `/campaigns` | `toBackendCampaign` | `Campaign` | |
| `updateCampaign`:785 | PATCH | `/campaigns/{id}` | `toBackendCampaign` (full record required) | `Campaign` | |
| `deleteCampaign`:789 | DELETE | `/campaigns/{id}` | — | `unknown` | |
| `createWhatsAppCampaign`:794 | POST | `/campaigns/whatsapp` | `unknown` | `Campaign` | response NOT mapped through `fromBackendCampaign` |
| `launchCampaign`:798 | POST | `/campaigns/{id}/launch` | `{}` | `Campaign` | not mapped |
| `getCampaignRecipients`:802 | GET | `/campaigns/{id}/recipients` | — | `CampaignRecipient[]` | plain array |
| `getCampaignStats`:806 | GET | `/campaigns/{id}/stats` | — | `CampaignStats` | |
| `addCampaignRecipients`:810 | POST | `/campaigns/{id}/recipients` | `{partnerIds}` | `CampaignRecipient[]` | |
| `removeCampaignRecipient`:814 | DELETE | `/campaigns/{id}/recipients/{recipientId}` | — | `unknown` | |
| `cancelCampaignFollowups`:818 | POST | `/campaigns/{id}/cancel-followups` | `{}` | `{cancelled}` | |
| `getWhatsAppAccount`:823 | GET | `/whatsapp/account` | — | `WhatsAppAccount or null` | |
| `connectWhatsAppAccount`:827 | POST | `/whatsapp/account` | `unknown` | `WhatsAppAccount` | |
| `connectMockWhatsAppAccount`:831 | POST | `/whatsapp/account/mock` | `{}` | `WhatsAppAccount` | |
| `simulateWhatsAppReply`:835 | POST | `/whatsapp/simulate/reply` | `{phone,text}` | `unknown` | |
| `getAutomationRules`:840 | GET | `/automation-rules` | — | `AutomationRule[]` | page unwrapped + trigger mapped |
| `getAutomationRule`:846 | GET | `/automation-rules/{id}` | — | `AutomationRule` | |
| `createAutomationRule`:850 | POST | `/automation-rules` | `toBackendAutomationRule` | `AutomationRule` | |
| `updateAutomationRule`:854 | PATCH | `/automation-rules/{id}` | `toBackendAutomationRule` | `AutomationRule` | |
| `deleteAutomationRule`:858 | DELETE | `/automation-rules/{id}` | — | `unknown` | |
| `uploadFile`:863 | POST | `/files` | multipart `file`, `ownerEntityType`, `ownerEntityId` | `StoredFileDto` | multipart; type from `shared/attachments.component` |
| `getFilesForOwner`:871 | GET | `/files` | query `ownerEntityType`, `ownerEntityId` | `StoredFileDto[]` | plain array |
| `downloadStoredFile`:875 | GET | `/files/{id}` | — | `Blob` | blob download |
| `deleteFile`:879 | DELETE | `/files/{id}` | — | `unknown` | |
| `getNotifications`:884 | GET | `/notifications` | — | `Notification[]` | page unwrapped |
| `markNotificationRead`:890 | POST | `/notifications/{id}/read` | `{}` | `unknown` | |
| `markAllNotificationsRead`:894 | POST | `/notifications/read-all` | `{}` | `unknown` | |
| `getProducts`:899 | GET | `/products` | optional params | `ProductDto[]` | page unwrapped |
| `getProduct`:905 | GET | `/products/{id}` | — | `ProductDto` | |
| `createProduct`:909 | POST | `/products` | `unknown` | `ProductDto` | |
| `updateProduct`:913 | PATCH | `/products/{id}` | `unknown` | `ProductDto` | |
| `deleteProduct`:917 | DELETE | `/products/{id}` | — | `unknown` | |

Non-HTTP method: `downloadBlob(blob, filename)` (`:372`) — DOM helper (object URL + temporary `<a download>` click). This is the only DOM code in the file.

Exports: `PageResponse<T>`, `TicketCommentDto`, `ProductDto`, `ApiService`.

Boundary mappers (module-private, `:52-248`) — must be reproduced exactly, the UI uses the front-end values everywhere:

| Entity | Front → back | Back → front | Extra |
|---|---|---|---|
| Proposal.status (`:55-73`) | `Draft/Sent/Confirmed/Rejected/Expired` → upper-case | reverse | |
| PurchaseOrder (`:79-109`) | status `Draft/Sent/Confirmed/Delivered/Invoiced` → upper-case; field `vendorId` → `vendorPartnerId` | reverse; `vendorId = vendorPartnerId ?? vendorId` | `amount = total ?? amount ?? Σ(qty×cost) × 1.2` (hard-coded 20 % VAT fallback, `:107`) |
| AutomationRule.trigger (`:114-136`) | `LeadCreated/LeadUpdated/DealCreated/DealUpdated/TicketCreated/TicketUpdated` → `PARTNER_CREATED/PARTNER_UPDATED/DEAL_CREATED/DEAL_UPDATED/TICKET_CREATED/TICKET_UPDATED` | reverse | |
| Task (`:140-173`) | status `Pending/In Progress/Completed/Blocked` → `TODO/IN_PROGRESS/DONE/BLOCKED`; priority `Urgent/Medium/Low` → upper-case | reverse | |
| Campaign (`:178-201,239-248`) | field `type` → `channel` with `WhatsApp/SMS/Email` → `WHATSAPP/SMS/EMAIL`; status `Draft/Scheduled/Sending/Active/Completed` → upper-case | reverse (`type = channel ?? type`) | |
| Deal.stage (`:203-237`) | `New→OPEN`, `Confirmed→PO_SENT`, `Awaiting Delivery→AWAITING_DELIVERY`, `Awaiting Invoicing→AWAITING_INVOICING`, `Invoiced→INVOICED`, `Paid→PAID`, `Closed Won→CLOSED_WON`, `Closed Lost→CLOSED_LOST` | `OPEN→New`, `PO_SENT→Confirmed`, `AWAITING_DELIVERY→Confirmed`, `AWAITING_INVOICING→Awaiting Invoicing`, `INVOICED→Invoiced`, `OVERDUE→Invoiced`, `PAID→Closed Won`, `CLOSED_WON→Closed Won`, `CLOSED_LOST→Closed Lost`; unknown → `New` | lossy, not symmetric |
| Brand (`:428-440`) | — | `color_hex→colorHex`, `is_default→isDefault`, `is_active→isActive`, `invoice_logo_file_id→invoiceLogoFileId`, `invoice_footer→invoiceFooter` | list only |
| BusinessType (`:443-445`) | — | `is_active→isActive` | list only |
| Invoice | `invoiceToApi` | `invoiceFromApi` | see `invoice.mapper.ts` (§3) |


---

## 3. Domain services (`src/app/services/domains`, 46 files)

Two families live here:
- **`*Api` classes** extending `BaseApiService`: pure HTTP wrappers, no state.
- **`*Service` signal stores** that inject `ApiService` (and `ToastService`, sometimes `CrmStateService`): they hold signals and make no HTTP call of their own. Their toast strings are hard-coded English with inline `<strong>` HTML.

### 3.1 `src/app/services/domains/advances.service.ts` — `AdvancesApi extends BaseApiService`

Pure HTTP wrapper. Advance invoices, advance payments, credit notes.

<!-- svc: AdvancesApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `createAdvance`:58 | POST | `/invoices/advance` | `AdvanceInvoiceRequest` (exactly one of `amount` / `percent`) | `Invoice` | mapped by `invoiceFromApi` |
| `invoicesOf`:63 | GET | `/invoices` | `size=200`, `dealId?`, `proposalId?` | `Invoice[]` | page unwrapped + `invoiceFromApi` |
| `openAdvances`:70 | GET | `/invoices/advances/open` | `partnerId`, `dealId?` | `OpenAdvance[]` | |
| `openAdvancePayments`:76 | GET | `/payments/advances/open` | `partnerId` | `OpenAdvancePayment[]` | |
| `applyPayment`:80 | POST | `/payments/{id}/apply` | `{invoiceId}` | `unknown` | |
| `creditNote`:84 | POST | `/invoices/{id}/credit-note` | `CreditNoteRequest` | `Invoice` | `invoiceFromApi` |

Exports: `AdvanceInvoiceRequest`, `OpenAdvance`, `OpenAdvancePayment`, `CreditNoteRequest`, `AdvancesApi`.

### 3.2 `src/app/services/domains/api-tokens.service.ts` — `ApiTokensApi extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: ApiTokensApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:29 | GET | `/api-tokens` | query `all` (boolean, default false) | `ApiTokenView[]` | |
| `create`:33 | POST | `/api-tokens` | `{name, scopes, expiresInDays, maxSendsPerHour}` | `CreatedApiToken` | secret returned once |
| `revoke`:37 | DELETE | `/api-tokens/{id}` | — | `ApiTokenView` | |

Non-HTTP: `mcpUrl()` (`:42`) returns `${baseUrl}/mcp` for display (the MCP endpoint agents connect to; never called by the front end).
Exports: `ApiScope` = `'whatsapp:read' | 'whatsapp:draft' | 'whatsapp:send' | 'partners:read'`; `ApiTokenView`, `CreatedApiToken`, `ApiTokensApi`.

### 3.3 `src/app/services/domains/assets.service.ts` — `AssetsApi extends BaseApiService`

Pure HTTP wrapper. Fixed assets (immobilisations).

<!-- svc: AssetsApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:129 | GET | `/assets` | — | `FixedAsset[]` | plain array |
| `categories`:133 | GET | `/assets/categories` | — | `AssetCategory[]` | |
| `create`:137 | POST | `/assets` | `AssetRequest` | `FixedAsset` | |
| `update`:141 | PUT | `/assets/{id}` | `AssetRequest` | `FixedAsset` | |
| `remove`:145 | DELETE | `/assets/{id}` | — | `void` | |
| `schedule`:149 | GET | `/assets/{id}/schedule` | — | `ScheduleRow[]` | |
| `depreciate`:153 | POST | `/assets/depreciate` | `{upTo}` | `DepreciationResult` | |
| `dispose`:157 | POST | `/assets/{id}/dispose` | `{date, price, paidTo?: 'BANK' or 'SUSPENSE'}` | `FixedAsset` | |
| `register`:161 | GET | `/assets/register` | query `year` | `AssetRegister` | |

Exports: `DepreciationMethod` = `'LINEAR' | 'DECLINING'`; `AssetStatus` = `'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED'`; `AssetPaidFrom` = `'BANK' | 'SUSPENSE' | 'SUPPLIER_BILL'`; `FixedAsset`, `AssetCategory`, `AssetRequest`, `ScheduleRow`, `DepreciationResult`, `RegisterDisposal`, `RegisterRow`, `RegisterTotals`, `AssetRegister`, `AssetsApi`.
Non-HTTP: `FALLBACK_ASSET_CATEGORIES` (`:117-125`) — 7 hard-coded categories (`IT_EQUIPMENT`, `OFFICE_EQUIPMENT`, `OFFICE_FURNITURE`, `VEHICLES`, `TOOLS`, `FITTINGS`, `SOFTWARE`) with French names, Moroccan chart-of-accounts codes and default life in months, used when `GET /assets/categories` fails.

### 3.4 `src/app/services/domains/assistant.service.ts` — `AssistantApi extends BaseApiService`

Pure HTTP wrapper. In-app AI assistant.

<!-- svc: AssistantApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `status`:45 | GET | `/assistant/status` | — | `{enabled}` | |
| `chat`:50 | POST | `/assistant/chat` | `{messages: ChatMessage[]}` | `ChatReply` | direct `this.http.post`, **120 s timeout**, no retry; not streamed |
| `createTask`:57 | POST | `/tasks` | `Record<string, unknown>` (raw backend shape, bypasses `toBackendTask`) | `unknown` | |
| `sendReminders`:61 | POST | `/invoices/reminders` | `{invoiceIds, channel?}` (no `message`) | `{sent?}` | |

Exports: `ChatMessage` (`role: 'user' | 'assistant'`), `TaskProposalParams`, `ReminderInvoice`, `ReminderProposalParams`, `AssistantProposal` (union `kind: 'task' | 'invoice_reminders'`), `ChatReply`, `AssistantApi`.

### 3.5 `src/app/services/domains/automation-rules.service.ts` — `AutomationRulesService`

Signal store over `ApiService` (no direct HTTP). State: `automationRules`, `isLoaded`, `isLoading`, `error` signals; computed `allAutomationRules`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:24 | `ApiService.getAutomationRules` | loads once (`isLoaded` guard); an empty response leaves the previous list untouched |
| `addRule`:46 | `ApiService.createAutomationRule` | appends, toast |
| `updateRule`:56 | `ApiService.updateAutomationRule` | replaces, toast |
| `deleteRule`:68 | `ApiService.deleteAutomationRule` | removes; toast "undo" only re-inserts locally (the server row stays deleted) |
| `getRuleById`:85 | — | lookup |

Exports: re-exports type `AutomationRule` from `crm-state.service`; `AutomationRulesService`.

### 3.6 `src/app/services/domains/bank.service.ts` — `BankApi extends BaseApiService`

Pure HTTP wrapper. Bank accounts, statements, reconciliation, bank journal, cash dashboard.

<!-- svc: BankApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `dashboard`:196 | GET | `/bank/dashboard` | — | `CashDashboard` | |
| `categories`:200 | GET | `/bank/categories` | — | `string[]` | |
| `accounts`:205 | GET | `/bank/accounts` | — | `BankAccount[]` | |
| `saveAccount`:209 | POST | `/bank/accounts` | `BankAccountRequest` | `BankAccount` | when no id |
| `saveAccount`:209 | PUT | `/bank/accounts/{id}` | `BankAccountRequest` | `BankAccount` | when id given |
| `deleteAccount`:213 | DELETE | `/bank/accounts/{id}` | — | `void` | |
| `uploadStatement`:218 | POST | `/bank/accounts/{id}/statements` | multipart `file` | `ImportResult` | multipart; `slowPost` 120 s, no retry |
| `importDocument`:224 | POST | `/bank/statements/from-document/{documentId}` | query `accountId` (in the URL), body `{}` | `ImportResult` | `slowPost` 120 s |
| `statements`:228 | GET | `/bank/statements` | `accountId?` | `BankImport[]` | |
| `deleteStatement`:232 | DELETE | `/bank/statements/{id}` | — | `void` | |
| `transactions`:237 | GET | `/bank/transactions` | `page` (0), `size` (50) + non-empty `TransactionFilter` keys: `accountId`, `status`, `category`, `direction`, `q`, `from`, `to` | `PageResponse<BankTransaction>` | paginated (page kept) |
| `candidates`:246 | GET | `/bank/transactions/{id}/candidates` | `q?` | `MatchCandidate[]` | |
| `match`:250 | POST | `/bank/transactions/{id}/match` | `{kind, id}` | `BankTransaction` | |
| `matchAdvance`:255 | POST | `/bank/transactions/{id}/match` | `{partnerId, advance: true}` | `BankTransaction` | same endpoint, other body |
| `unmatch`:259 | POST | `/bank/transactions/{id}/unmatch` | `{}` | `BankTransaction` | |
| `ignore`:263 | POST | `/bank/transactions/{id}/ignore` | `{}` | `BankTransaction` | |
| `restore`:267 | POST | `/bank/transactions/{id}/restore` | `{}` | `BankTransaction` | |
| `setCategory`:271 | PUT | `/bank/transactions/{id}/category` | `{category, remember, containsText}` | `BankTransaction` | |
| `categorize`:275 | POST | `/bank/transactions/categorize` | `{}` | `{categorized}` | `slowPost` 120 s (AI) |
| `journal`:280 | GET | `/bank/journal` | `page` (0), `size` (100) + `bankAccountId`, `status`, `from?`, `to?` | `BankJournalPage` (page + `summary`) | paginated |
| `validate`:288 | POST | `/bank/journal/validate` | `{bankAccountId, transactionIds?, upTo?}` | `ValidateResult` | |
| `unvalidate`:292 | POST | `/bank/journal/{id}/unvalidate` | `{}` | `unknown` | |
| `rules`:297 | GET | `/bank/rules` | — | `BankRule[]` | |
| `createRule`:301 | POST | `/bank/rules` | `{containsText, direction, category}` | `BankRule` | |
| `deleteRule`:305 | DELETE | `/bank/rules/{id}` | — | `void` | |

Private `slowPost` (`:310`): direct `this.http.post` with 120 s timeout and no retry.
Exports — types: `BankCode` = `'ATTIJARIWAFA' | 'BANK_OF_AFRICA' | 'CIH' | 'BANQUE_POPULAIRE' | 'SOCIETE_GENERALE' | 'BMCI' | 'CREDIT_AGRICOLE' | 'CREDIT_DU_MAROC' | 'AL_BARID' | 'OTHER'`; `BankTxStatus` = `'UNMATCHED' | 'MATCHED' | 'IGNORED'`; `CategorySource` = `'RULE' | 'KEYWORD' | 'AI' | 'MANUAL' | 'MATCH'`; `RuleDirection` = `'IN' | 'OUT' | 'ANY'`; `CandidateKind` = `'INVOICE' | 'PAYMENT' | 'EXPENSE'`; `ForecastKind` = `'RECEIVABLE' | 'PAYABLE' | 'RECURRING_INVOICE' | 'RECURRING_COST'`; `JournalStatus` = `'TO_VALIDATE' | 'VALIDATED'`. Const `BANK_CODES`. Interfaces: `BankAccount`, `BankAccountRequest`, `BankImport`, `ImportResult`, `BankTransaction`, `BankJournalLine`, `BankJournalSummary`, `BankJournalPage`, `BankJournalFilter`, `ValidateResult`, `MatchCandidate`, `BankRule`, `CategoryTotal`, `CashMonth`, `ForecastHorizon`, `ForecastWeek`, `ForecastItem`, `CashForecast`, `CashDashboard`, `TransactionFilter`. Class `BankApi`.

### 3.7 `src/app/services/domains/campaigns.service.ts` — `CampaignsService`

Signal store over `ApiService`. State: `campaigns`, `isLoaded`, `isLoading`, `error`; computed `allCampaigns`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:25 | `ApiService.getCampaigns` | loads once; empty response keeps previous list |
| `addCampaign`:47 | `ApiService.createCampaign` | append + toast |
| `patchCampaign`:64 | → `updateCampaign` | merges the change onto the stored campaign and sends the FULL record (the backend PATCH re-validates title + channel, a partial body is a 400) |
| `updateCampaign`:70 | `ApiService.updateCampaign` | replace + toast |
| `deleteCampaign`:82 | `ApiService.deleteCampaign` | remove; undo is local only |
| `getCampaignById`:99 | — | lookup |
| `fetchCampaign`:107 | `ApiService.getCampaign` | returns Observable; upserts into the store (deep links) |

Exports: re-exports type `Campaign`; `CampaignsService`.

### 3.8 `src/app/services/domains/cash.service.ts` — `CashApi extends BaseApiService`

Pure HTTP wrapper. Cash register (caisse, account 5161).

<!-- svc: CashApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `register`:42 | GET | `/cash/register` | — | `CashRegister` | |
| `movements`:46 | GET | `/cash/movements` | `page` (0), `size` (50), `from?`, `to?` | `PageResponse<CashMovement>` | paginated |
| `create`:53 | POST | `/cash/movements` | `CashMovementRequest` | `CashMovement` | |
| `remove`:57 | DELETE | `/cash/movements/{id}` | — | `void` | |

Exports: `CashKind` = `'IN' | 'OUT'`; `CashRegister`, `CashMovement`, `CashMovementRequest`, `CashApi`.

### 3.9 `src/app/services/domains/categories.service.ts` — `CategoriesService`

Signal store over `ApiService`; also injects `TicketsService` and `TasksService` to clear a deleted category from their stores. State: `categories`, `isLoaded`, private `requested`; computed `byId` (Map).

| method:line | delegates to | behaviour |
|---|---|---|
| `load(force?)`:31 | `ApiService.getCategories` | once unless forced |
| `get`:40 | — | lookup by id |
| `create`:45 | `ApiService.createCategory` | Observable; sorted insert (locale compare, base sensitivity) + toast |
| `update`:53 | `ApiService.updateCategory` | Observable; replace + toast |
| `remove`:62 | `ApiService.deleteCategory` | Observable; removes and clears `categoryId` on local tickets and tasks |

Exports: re-exports types `Category`, `CategoryColor`; `CATEGORY_COLORS` = `['blue','sky','emerald','amber','rose','violet','slate']`; `CategoriesService`.

### 3.10 `src/app/services/domains/checklist.service.ts` — `ChecklistApi extends BaseApiService`

Pure HTTP wrapper. Document-request checklists.

<!-- svc: ChecklistApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `templates`:94 | GET | `/document-requests/templates` | — | `ChecklistTemplate[]` | |
| `list`:98 | GET | `/document-requests` | `partnerId?`, `status?` | `ChecklistSummary[]` | plain array |
| `detail`:105 | GET | `/document-requests/{id}` | — | `ChecklistDetail` | |
| `create`:109 | POST | `/document-requests` | `ChecklistCreateRequest` | `ChecklistDetail` | |
| `update`:113 | PUT | `/document-requests/{id}` | `ChecklistUpdateRequest` | `ChecklistDetail` | |
| `remove`:117 | DELETE | `/document-requests/{id}` | — | `void` | |
| `remind`:121 | POST | `/document-requests/{id}/remind` | `{}` | `RemindResult` | |
| `addItem`:125 | POST | `/document-requests/{id}/items` | `ChecklistItemRequest` | `ChecklistDetail` | |
| `updateItem`:129 | PUT | `/document-request-items/{id}` | `ChecklistItemRequest` | `ChecklistDetail` | |
| `deleteItem`:133 | DELETE | `/document-request-items/{id}` | — | `ChecklistDetail` | DELETE returns the detail |
| `review`:137 | POST | `/document-request-items/{id}/review` | `{status: 'ACCEPTED' or 'REJECTED', note}` | `ChecklistDetail` | |
| `upload`:141 | POST | `/document-request-items/{id}/file` | multipart `file` | `ChecklistDetail` | multipart |

Exports: `ChecklistStatus` = `'OPEN' | 'COMPLETE' | 'CANCELLED'`; `ReminderChannel` = `'NONE' | 'EMAIL' | 'WHATSAPP' | 'BOTH'`; `ChecklistItemStatus` = `'MISSING' | 'RECEIVED' | 'ACCEPTED' | 'REJECTED'`; consts `CHECKLIST_STATUSES`, `REMINDER_CHANNELS`; `ChecklistSummary`, `ChecklistItem`, `ChecklistDetail`, `ChecklistCreateRequest`, `ChecklistUpdateRequest`, `ChecklistItemRequest`, `ChecklistTemplate`, `RemindResult`, `ChecklistApi`.

### 3.11 `src/app/services/domains/client-portal.service.ts` — `ClientPortalApi extends BaseApiService`

Pure HTTP wrapper. Staff side of the client portal (who can sign in).

<!-- svc: ClientPortalApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `accounts`:28 | GET | `/client-portal/accounts` | `partnerId` | `PortalAccount[]` | |
| `invite`:33 | POST | `/client-portal/accounts` | `{partnerId, email, displayName}` | `PortalInvited` | invite URL returned once |
| `update`:37 | PUT | `/client-portal/accounts/{id}` | `{active?, displayName?}` | `PortalAccount` | |
| `remove`:41 | DELETE | `/client-portal/accounts/{id}` | — | `void` | |

Exports: `PortalAccount`, `PortalInvited`, `ClientPortalApi`.

### 3.12 `src/app/services/domains/closing.service.ts` — `ClosingApi extends BaseApiService`

Pure HTTP wrapper. Lock date, fiscal years, VAT summary/settlement, stock change, cut-off.

<!-- svc: ClosingApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `settings`:120 | GET | `/ledger/settings` | — | `LedgerSettings` | |
| `updateSettings`:124 | PUT | `/ledger/settings` | `LedgerSettingsUpdate` (`lockDate: null` clears) | `LedgerSettings` | |
| `years`:128 | GET | `/ledger/years` | — | `FiscalYear[]` | |
| `closeYear`:132 | POST | `/ledger/years/{year}/close` | `{}` | `unknown` | |
| `reopenYear`:136 | POST | `/ledger/years/{year}/reopen` | `{}` | `unknown` | |
| `vat`:141 | GET | `/ledger/vat` | `from`, `to` | `VatSummary` | |
| `settleVat`:145 | POST | `/ledger/vat/settle` | `{from, to}` | `unknown` | |
| `cancelVatSettlement`:149 | DELETE | `/ledger/vat/settle` | query `from`, `to` (hand-built query string) | `unknown` | |
| `stockChange`:154 | GET | `/ledger/stock-change` | `date` | `StockChange` | |
| `postStockChange`:158 | POST | `/ledger/stock-change` | `{date}` | `unknown` | |
| `deleteStockChange`:162 | DELETE | `/ledger/stock-change` | query `date` | `unknown` | |
| `cutoffProposals`:167 | GET | `/ledger/cutoff/proposals` | `date` | `CutoffProposals` | |
| `cutoff`:171 | GET | `/ledger/cutoff` | `date` | `PostedCutoff or null` | |
| `postCutoff`:175 | POST | `/ledger/cutoff` | `{date, lines: CutoffLineRequest[]}` | `unknown` | |
| `deleteCutoff`:179 | DELETE | `/ledger/cutoff` | query `date` | `unknown` | |

Exports: `VatRegime` = `'ENCAISSEMENT' | 'DEBIT'`; `VatPeriod` = `'MONTHLY' | 'QUARTERLY'`; `CutoffType` = `'FNP' | 'FAE' | 'CCA' | 'PCA'`; `LedgerSettings`, `LedgerSettingsUpdate`, `FiscalYear` (`status: 'OPEN' | 'CLOSED'`), `VatSummaryLine`, `VatSummary`, `StockChange`, `CutoffItem`, `CutoffProposals`, `CutoffLineRequest`, `PostedCutoff` (uses `Entry` from `ledger.service`), `ClosingApi`.
Non-HTTP helpers (exported, `:184-207`): `isoDay(d)` (local yyyy-mm-dd), `nextDay(iso)`, `lastMonthEnd()`, `vatPeriodOf(iso, period)` → `{from, to}` of the month or quarter. Private `q()` builds a query string (`:113`).

### 3.13 `src/app/services/domains/deals.service.ts` — `DealsService`

Signal store over `ApiService`; injects `ToastService` and `CrmStateService` (for `users()`). State: `deals`, `isLoaded`, `isLoading`, `error`; computed `allDeals`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load(params?, force?)`:28 | `ApiService.getDeals` | once unless params/force; each deal gets `salesPerson` name derived from `salesPersonUserId` via `state.users()` |
| `addDeal`:55 | `ApiService.createDeal` | optimistic: returns a Deal with temp id `d-<ts>` synchronously, reconciles or rolls back |
| `patchDeal`:79 | → `updateDeal` | merges and sends the FULL deal (PATCH re-validates title, partnerId, stage) |
| `updateDeal`:92 | `ApiService.updateDeal` | replace + toast |
| `deleteDeal`:105 | `ApiService.deleteDeal` | remove; undo local only |
| `getDealById`:122 | — | lookup |
| `addMeeting`:140 | `ApiService.createDealActivity` | body `{type:'MEETING', occurred_at, title, attendees, location, summary, meeting_type}`; optimistic with temp id `m<ts>` |
| `addRecording`:157 | `createDealActivity` | `{type:'RECORDING', occurred_at, title, meeting_link, recording_link, duration_text}` |
| `addNote`:174 | `createDealActivity` | `{type:'NOTE', occurred_at, author, content}` |
| `addFollowUp`:190 | `createDealActivity` | `{type:'FOLLOW_UP', due_date, title, assigned_to, status}` |
| `updateDealStage`:207 | → `updateDeal` | full record with new stage |
| `moveDealStage`:215 | `ApiService.updateDeal` | optimistic, silent (pipeline board) |
| `addEmailLog`:225 | `createDealActivity` | `{type:'EMAIL', occurred_at, email_from, email_to, subject, body, direction}` |
| `addCallLog`:242 | `createDealActivity` | `{type:'CALL', occurred_at, duration_minutes, caller_name, outcome, summary}` |
| `updateFollowUpStatus`:259 | `ApiService.updateDealActivity` | `{type:'FOLLOW_UP', due_date, title, assigned_to, status}` |

Notes: deal-activity bodies are snake_case; dates converted with private `toIso(date, time?)` (`:126`); `reconcileDealActivityId` swaps the temp id for the server id (`:132`). `ApiService.getDealActivities` / `deleteDealActivity` are not used here.
Exports: re-exports types `Deal`, `CallLog`, `EmailLog`, `Meeting`, `TeamsRecording`, `Note`, `FollowUp`; `DealsService`.

### 3.14 `src/app/services/domains/delivery-notes.service.ts` — `DeliveryNotesApi extends BaseApiService`

Pure HTTP wrapper. Delivery slips (bons de livraison).

<!-- svc: DeliveryNotesApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:56 | GET | `/delivery-notes` | `page` (0), `size` (50), `partnerId?`, `dealId?`, `missionId?`, `status?` | `PageResponse<DeliveryNote>` | paginated |
| `getOne`:65 | GET | `/delivery-notes/{id}` | — | `DeliveryNote` | |
| `create`:69 | POST | `/delivery-notes` | `DeliveryNoteRequest` | `DeliveryNote` | |
| `update`:74 | PUT | `/delivery-notes/{id}` | `DeliveryNoteRequest` | `DeliveryNote` | DRAFT only |
| `remove`:79 | DELETE | `/delivery-notes/{id}` | — | `void` | DRAFT only |
| `fromDeal`:84 | POST | `/deals/{id}/delivery-note` | `{}` | `DeliveryNote` | |
| `deliver`:88 | POST | `/delivery-notes/{id}/deliver` | `{date?, signedBy?}` | `DeliveryNote` | |
| `invoice`:93 | POST | `/delivery-notes/{id}/invoice` | `{}` | `Invoice` | `invoiceFromApi` |
| `pdf`:97 | GET | `/delivery-notes/{id}/pdf` | — | `Blob` | blob download |

Exports: `DeliveryNoteStatus` = `'DRAFT' | 'DELIVERED' | 'INVOICED' | 'CANCELLED'`; const `DELIVERY_NOTE_STATUSES`; `DeliveryNoteLine`, `DeliveryNote`, `DeliveryNoteRequest`, `DeliveryNoteQuery`, `DeliveryNotesApi`.

### 3.15 `src/app/services/domains/dimensions.store.ts` — `DimensionsStore`

Signal store, no HTTP of its own. Injects `MissionApi` and `CrmStateService`. State: `missions` signal + private `missionsLoaded`; computed option lists `missionOptions`, `dealOptions` (from `state.deals()`), `customerOptions` (non-vendors first), `vendorOptions` (vendors first).

| method:line | delegates to | behaviour |
|---|---|---|
| `ensure`:41 | `state.loadPartners()`, `state.loadDeals()`, `MissionApi.list()` | lazy one-time load; resets the flag on error |
| `apply(d, key, id)`:57 | — | auto-fill: a mission fills `dealId` + `customerId`; a deal fills `customerId` |
| `missionLabel` / `dealLabel` / `customerLabel` / `vendorLabel`:72-91 | — | display names from loaded lists, falling back to the names the API sent |

Exports: `DimensionOption`, `DimensionsStore`.

### 3.16 `src/app/services/domains/dimensions.ts` — pure functions (no class, no HTTP)

Single source of truth for analytic-dimension field names.
- Exports: `DimensionKey` = `'missionId' | 'dealId' | 'customerId' | 'vendorId'`; `DIMENSION_KEYS`; `Dimensions`, `DimensionNames`, `DimensionValues`, `DimensionFilter` (adds `costCenterId`), `CostCenterCost`.
- `emptyDimensions()` (`:72`).
- `dimensionsFromApi(raw)` (`:81`): reads ids `missionId`, `dealId`, `customerId`, `vendorId` or `vendorPartnerId`; names `missionName`, `dealName`/`dealNumber`/`dealTitle`, `customerName`, `vendorPartnerName`/`vendorDisplayName`; the free-text `vendorName` is used as the Vendor name only when the row has `vendorId` and no `vendorPartnerId` key.
- `dimensionsToApi(d, {expense?})` (`:94`): writes all four ids (null clears); with `expense: true` also writes `vendorPartnerId = vendorId`.
- `dimensionQuery(filter)` (`:102`): non-empty filters as query params `missionId`, `dealId`, `customerId`, `vendorId`, `costCenterId`.
- `hasDimensions(d)` (`:112`).
- `costsByCostCenterFromApi(raw)` (`:124`): reads `costsByCostCenter` or `costCenters` from the mission summary.

### 3.17 `src/app/services/domains/drive.service.ts` — `DriveApi extends BaseApiService`

Pure HTTP wrapper. Document drive + public share links.

<!-- svc: DriveApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:84 | GET | `/drive` | `page` (0), `size` (100), `folderId?`, `q?`, `tag?`, `partnerId?` | `DriveListing` | paginated files inside the listing (`totalFiles`) |
| `folders`:93 | GET | `/drive/folders` | — | `DriveFolder[]` | |
| `tags`:97 | GET | `/drive/tags` | — | `string[]` | |
| `createFolder`:101 | POST | `/drive/folders` | `{name, parentId}` | `DriveFolder` | |
| `updateFolder`:105 | PUT | `/drive/folders/{id}` | `{name, parentId?, partnerId?}` | `DriveFolder` | |
| `deleteFolder`:109 | DELETE | `/drive/folders/{id}` | — | `void` | |
| `upload`:113 | POST | `/drive/files` | multipart `file`, `folderId?` | `DriveFile` | multipart |
| `updateFile`:120 | PUT | `/drive/files/{id}` | `FileUpdate` | `DriveFile` | |
| `deleteFile`:124 | DELETE | `/drive/files/{id}` | — | `void` | |
| `content`:129 | GET | `/drive/files/{id}/content` | optional `?download=true` | `Blob` | blob download (img/iframe sources must be fetched with the token) |
| `shares`:133 | GET | `/drive/files/{id}/shares` | — | `ShareLink[]` | |
| `share`:137 | POST | `/drive/files/{id}/shares` | `{expiresInDays}` | `ShareLink` | |
| `revokeShare`:141 | DELETE | `/drive/shares/{id}` | — | `void` | |
| `contacts`:146 | GET | `/partners` | `size=1000` | `ContactOption[]` | when no type; page unwrapped, sorted by name |
| `contacts`:146 | GET | `/partners/type/{type}` | `size=1000` | `ContactOption[]` | type `VENDOR` or `CUSTOMER` |
| `publicFile`:155 | GET | `/public/files/{token}` | — | `PublicSharedFile` | unauthenticated |
| `publicDownloadUrl`:159 | GET | `/public/files/{token}/download` | — | file bytes | URL builder only; the browser navigates to it (no XHR) |

Exports: `FileSource` = `'UPLOAD' | 'EMAIL' | 'WHATSAPP' | 'SYSTEM'`; `DriveFolder`, `DriveFile`, `DriveListing`, `DriveQuery`, `FileUpdate`, `ShareLink`, `PublicSharedFile`, `ContactOption`, `DriveApi`.

### 3.18 `src/app/services/domains/expense-reports.service.ts` — `ExpenseReportsApi extends BaseApiService`

Pure HTTP wrapper with a defensive response normaliser. Notes de frais.

<!-- svc: ExpenseReportsApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:172 | GET | `/expense-reports` | `page` (0), `size` (20), `status?`, `employee?`, `from?`, `to?` | `ExpenseReportPage` `{content,totalPages,totalElements}` | paginated; normalised by `pageFromApi` |
| `getOne`:181 | GET | `/expense-reports/{id}` | — | `ExpenseReport` | `reportFromApi` |
| `save`:185 | POST | `/expense-reports` | `ExpenseReportInput` | `ExpenseReport` | when no id |
| `save`:185 | PUT | `/expense-reports/{id}` | `ExpenseReportInput` | `ExpenseReport` | when id |
| `remove`:189 | DELETE | `/expense-reports/{id}` | — | `void` | |
| `saveLine`:195 | POST | `/expense-reports/{id}/lines` | `expenseToApi(ExpenseReportLineInput)` | `ExpenseReport` (whole report) | |
| `saveLine`:195 | PUT | `/expense-reports/{id}/lines/{expenseId}` | same | `ExpenseReport` | |
| `removeLine`:202 | DELETE | `/expense-reports/{id}/lines/{expenseId}` | — | `void` | |
| `postReport`:206 | POST | `/expense-reports/{id}/post` | `{}` | `ExpenseReport` | |
| `unpost`:210 | POST | `/expense-reports/{id}/unpost` | `{}` | `ExpenseReport` | |
| `reimburse`:214 | POST | `/expense-reports/{id}/reimburse` | `ReimburseInput` `{date, method, bankAccountId?}` | `ExpenseReport` | |
| `cancel`:218 | POST | `/expense-reports/{id}/cancel` | `{}` | `ExpenseReport` | |
| `pdf`:222 | GET | `/expense-reports/{id}/pdf` | — | `Blob` | blob download |

Exports: `ExpenseReportStatus` = `'DRAFT' | 'POSTED' | 'REIMBURSED' | 'CANCELLED'`; const `EXPENSE_REPORT_STATUSES`; `ReimbursementMethod` = `'BANK_TRANSFER' | 'CASH'`; `ExpenseReportTotals`, `ExpenseReportLine`, `ExpenseReport`, `ExpenseReportInput`, `ExpenseReportLineInput`, `ReimburseInput`, `ExpenseReportQuery`, `ExpenseReportPage`, functions `lineFromApi`, `reportFromApi`, class `ExpenseReportsApi`.
Non-HTTP: `reportFromApi` (`:130`) accepts alias field names (`lines`/`expenses`, `number`/`reportNumber`, `employeeUserId`/`employeeId`, `periodFrom`/`from`, `reimbursementBankAccountId`/`bankAccountId`, `lineCount`/`linesCount`), defaults status to `DRAFT`, and computes totals from the lines when the API omits them (`ttc = Σ amount`, `vat = Σ vatAmount`, `ht = ttc − vat`, rounded to 2 decimals). `lineFromApi` (`:119`) derives `attachmentCount` from `attachments` (count or list), `attachmentCount`, `attachmentsCount` or `receiptCount`. `pageFromApi` accepts camelCase or snake_case page counters.

### 3.19 `src/app/services/domains/expenses.service.ts` — `ExpensesApi extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: ExpensesApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:59 | GET | `/expenses` | `from`, `to`, `size=500`, `category?` | `{content: Expense[]}` | single big page; rows through `expenseFromApi` |
| `summary`:66 | GET | `/expenses/summary` | `from`, `to` | `ExpenseSummary` | |
| `save`:70 | POST | `/expenses` | `expenseToApi(ExpenseInput)` | `Expense` | when no id |
| `save`:70 | PUT | `/expenses/{id}` | `expenseToApi(ExpenseInput)` | `Expense` | when id |
| `remove`:76 | DELETE | `/expenses/{id}` | — | `void` | |

Exports: `PaymentMethod` = `'BANK_TRANSFER' | 'CHECK' | 'CASH' | 'CARD' | 'DIRECT_DEBIT' | 'OTHER' | 'EMPLOYEE'`; `Expense`, `ExpenseInput`, `ExpenseSummary`, functions `expenseFromApi` (adds normalised `dims`), `expenseToApi` (flattens `dims` with the `vendorPartnerId` alias), class `ExpensesApi`.

### 3.20 `src/app/services/domains/inbound.service.ts` — `InboundApi extends BaseApiService`

Pure HTTP wrapper. Documents arriving by email / WhatsApp / upload and their review.

<!-- svc: InboundApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `settings`:110 | GET | `/inbound/settings` | — | `InboundSettings` | |
| `saveSettings`:114 | PUT | `/inbound/settings` | `{whatsappDocuments}` | `InboundSettings` | |
| `updateMailbox`:118 | PUT | `/inbound/mailboxes/{id}` | `{allowedSenders?, autoBook?, active?}` | `InboundMailbox` | |
| `rotate`:122 | POST | `/inbound/mailboxes/{id}/rotate` | `{}` | `InboundMailbox` | new address |
| `documents`:126 | GET | `/inbound/documents` | `page` (0), `size` (25), `status?` (comma-joined list) | `DocumentPage` `{content,total}` | paginated; total read from `total_elements` or `totalElements` |
| `counts`:134 | GET | `/inbound/documents/counts` | — | `Partial<Record<InboundStatus, number>>` | |
| `document`:138 | GET | `/inbound/documents/{id}` | — | `InboundDocument` | |
| `upload`:142 | POST | `/inbound/documents` | multipart `file`, `kind` | `InboundDocument` | multipart; `slowPost` 120 s, no retry |
| `book`:149 | POST | `/inbound/documents/{id}/book` | `BookRequest` | `InboundDocument` | |
| `ignore`:153 | POST | `/inbound/documents/{id}/ignore` | `{}` | `InboundDocument` | |
| `retry`:157 | POST | `/inbound/documents/{id}/retry` | `{}` | `InboundDocument` | `slowPost` 120 s |

Exports: `InboundStatus` = `'QUEUED' | 'BOOKED' | 'NEEDS_REVIEW' | 'FILED' | 'IGNORED' | 'DUPLICATE' | 'FAILED'`; `InboundKind` = `'VENDOR_INVOICE' | 'BANK_STATEMENT' | 'OTHER'`; `MailboxKind` = `'VENDOR_INVOICES' | 'BANK_STATEMENTS'`; `InboundMailbox`, `InboundSettings`, `ExtractionLine`, `Extraction`, `InboundDocument`, `BookRequest`, `DocumentPage`, `InboundApi`.

### 3.21 `src/app/services/domains/index.ts` — barrel

Re-exports only the signal stores: `deals`, `partners`, `tasks`, `tickets`, `categories`, `invoices`, `proposals`, `purchase-orders`, `campaigns`, `whatsapp-campaigns`, `automation-rules` (`:1-11`). The `*Api` classes are NOT in the barrel; they are imported by file path.

### 3.22 `src/app/services/domains/inventory.service.ts` — `InventoryApi extends BaseApiService`

Pure HTTP wrapper. Products, warehouses, stock.

<!-- svc: InventoryApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `products`:84 | GET | `/products` | `size=1000`, `sort=name` | `CatalogProduct[]` | page unwrapped |
| `saveProduct`:88 | POST | `/products` | `Partial<CatalogProduct>` | `CatalogProduct` | when no id |
| `saveProduct`:88 | PATCH | `/products/{id}` | `Partial<CatalogProduct>` | `CatalogProduct` | when id |
| `settings`:92 | GET | `/stock/settings` | — | `StockSettings` | |
| `saveSettings`:96 | PUT | `/stock/settings` | `StockSettings` | `StockSettings` | |
| `warehouses`:100 | GET | `/stock/warehouses` | — | `Warehouse[]` | |
| `saveWarehouse`:104 | POST | `/stock/warehouses` | `Partial<Warehouse>` | `Warehouse` | when no id |
| `saveWarehouse`:104 | PUT | `/stock/warehouses/{id}` | `Partial<Warehouse>` | `Warehouse` | when id |
| `levels`:108 | GET | `/stock/levels` | `lowOnly` (boolean), `warehouseId?` | `StockLevel[]` | |
| `movements`:114 | GET | `/stock/movements` | `page` (0), `size` (50), `productId?` | `{content: StockMovement[], totalElements?}` | paginated (camelCase `totalElements` here) |
| `valuation`:120 | GET | `/stock/valuation` | — | `Valuation` | |
| `receive`:124 | POST | `/stock/receipts` | `{productId, warehouseId?, quantity, unitCost?, note?}` | `StockMovement` | |
| `issue`:128 | POST | `/stock/issues` | `{productId, warehouseId?, quantity, note?}` | `StockMovement` | |
| `transfer`:132 | POST | `/stock/transfers` | `{productId, fromWarehouseId, toWarehouseId, quantity, note?}` | `StockMovement[]` | |
| `count`:136 | POST | `/stock/counts` | `{warehouseId, lines: [{productId, countedQuantity}], note?}` | `{adjusted, netChange}` | |

Exports: `IssueTrigger` = `'DEAL_WON' | 'INVOICE_SENT' | 'MANUAL'`; `MovementType` = `'RECEIPT' | 'ISSUE' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'ADJUSTMENT'`; `CatalogProduct` (`taxRate` is a fraction, 0.2), `Warehouse`, `StockLevel`, `StockMovement`, `ValuationGroup`, `Valuation`, `StockSettings`, `InventoryApi`.
Note: there are two product models in the app — `ProductDto` (`api.service.ts:38`, has `active`, `unit`) and `CatalogProduct` here (has `isActive`, `costPrice`, `trackStock`, `reorderLevel`, `productGroupId`, `vatCode`).

### 3.23 `src/app/services/domains/invoice-reminders.service.ts` — `InvoiceRemindersApi extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: InvoiceRemindersApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `policy`:22 | GET | `/invoice-reminders/policy` | — | `ReminderPolicy` | |
| `savePolicy`:26 | PUT | `/invoice-reminders/policy` | `{enabled, offsetsDays, message}` | `ReminderPolicy` | |
| `runNow`:30 | POST | `/invoice-reminders/run` | `{}` | `ReminderRunResult` | |

Exports: `ReminderPolicy` (`channel: 'EMAIL'`), `ReminderRunResult`, `InvoiceRemindersApi`.

### 3.24 `src/app/services/domains/invoice.mapper.ts` — pure functions (no class, no HTTP)

Anti-corruption layer between the invoice API contract and the front-end `Invoice` model (types imported from `crm-state.service`).
- Exports: `InvoiceResponse` (wire shape), `remainingAmount(invoice)`, `invoiceFromApi(dto)`, `invoiceToApi(invoice)`.
- Type map: `CUSTOMER ↔ Customer`, `VENDOR ↔ Vendor` (`:42-50`).
- Status from API (`:55-62`): `DRAFT→Draft`, `SENT→Pending`, `PARTIALLY_PAID→Pending`, `PAID→Paid`, `OVERDUE→Overdue`, `CREDITED→Credited`. Special case (`:72-75`): `PARTIALLY_PAID` with `dueDate < local today` shows as `Overdue`. The original is kept in `apiStatus`.
- Status to API (`:64-70`): `Draft→DRAFT`, `Pending→SENT`, `Paid→PAID`, `Overdue→OVERDUE`, `Credited→CREDITED`; if `apiStatus === 'PARTIALLY_PAID'` and status is still `Pending`/`Overdue`, `PARTIALLY_PAID` is sent back (`:135-138`).
- `invoiceFromApi` (`:89`): `amount = Number(total)`, `amountPaid` defaults to 0, `dueDate` defaults to `''`, `createdAt` defaults to now, `kind` defaults to `'INVOICE'`, `vatBreakdown` numbers coerced.
- `invoiceToApi` (`:128`): sends `subtotal` when defined, else `total = amount` (the backend derives VAT and total from the tax-exclusive subtotal); `createdBy` never sent; `kind` sent only when not `'INVOICE'`; only defined keys are copied (`type`, `partnerId`, `status`, `dueDate`, `dealId`, `purchaseOrderId`, `invoiceNumber`, `customerAccount`, `customerName`, `deliveryAddress`, `vatNumber`, `lines`, `advanceDeductions`). PATCH is applied by the backend as a full replace.
- `remainingAmount` (`:83`): 0 for `Paid`/`Credited`, else `max(0, amount − amountPaid)`.

### 3.25 `src/app/services/domains/invoices.service.ts` — `InvoicesService`

Signal store over `ApiService`. State: `invoices`, `isLoaded`, `isLoading`, `error`; computed `allInvoices`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load(params?, force?)`:24 | `ApiService.getInvoices` | once unless params/force |
| `addInvoice`:46 | `ApiService.createInvoice` | append + toast |
| `updateInvoice`:56 | `ApiService.updateInvoice` | replace + toast |
| `deleteInvoice`:68 | `ApiService.deleteInvoice` | remove; undo local only |
| `getInvoiceById`:85 | — | lookup |

Exports: re-exports type `Invoice`; `InvoicesService`.

### 3.26 `src/app/services/domains/ledger-groups.store.ts` — `LedgerGroupsStore`

Signal store, no HTTP of its own. Injects `LedgerApi`, `CrmStateService`, `TranslationService`. State: `setup` (`PostingSetup | null`), `costCenters`; computed `customerGroups`, `supplierGroups`, `businessGroups`, `productGroups`, `vatCodes` (via `vatCodesFrom`), `vatContext`, `vatReliable`.

| method:line | delegates to | behaviour |
|---|---|---|
| `enabled`:37 | `state.hasAuthority('LEDGER_READ')` | gate for ledger fields on business forms |
| `ensure(withCostCenters?)`:42 | `LedgerApi.postingSetup()`, `LedgerApi.costCenters()` | lazy one-time load, only when `enabled()`; flags reset on error |
| `defaultLabel`:61 | i18n key `ledger.groups.default` | "Default (name)" option label |
| `vatLabel`:68 | i18n keys `vat.code.<CODE>`, `vat.rateLabel` | rate formatted with locale `fr-MA` |
| `replace`:80 | — | setup page pushes a saved setup into the store |

Exports: `LedgerGroupsStore`.

### 3.27 `src/app/services/domains/ledger.service.ts` — `LedgerApi extends BaseApiService`

Pure HTTP wrapper. Chart of accounts, journals, cost centers, entries, posting setup, reports.

<!-- svc: LedgerApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `accounts`:295 | GET | `/ledger/accounts` | `includeInactive` (boolean) | `LedgerAccount[]` | |
| `createAccount`:299 | POST | `/ledger/accounts` | `{code, name}` | `LedgerAccount` | |
| `updateAccount`:303 | PUT | `/ledger/accounts/{id}` | `{name?, active?}` | `LedgerAccount` | |
| `deleteAccount`:307 | DELETE | `/ledger/accounts/{id}` | — | `void` | |
| `journals`:312 | GET | `/ledger/journals` | — | `Journal[]` | |
| `costCenters`:317 | GET | `/ledger/cost-centers` | `includeInactive` | `CostCenter[]` | |
| `createCostCenter`:321 | POST | `/ledger/cost-centers` | `{code, name, missionId?}` | `CostCenter` | |
| `updateCostCenter`:325 | PUT | `/ledger/cost-centers/{id}` | `{name?, active?, missionId?}` | `CostCenter` | |
| `deleteCostCenter`:329 | DELETE | `/ledger/cost-centers/{id}` | — | `void` | |
| `entries`:334 | GET | `/ledger/entries` | `page` (0), `size` (50) + non-blank `EntryFilter`: `journalId`, `from`, `to`, `accountId`, `partnerId`, `q`, `sourceType`, `sourceId` + dimension params `missionId`, `dealId`, `customerId`, `vendorId`, `costCenterId` | `PageResponse<Entry>` | paginated; each line gets `dims` |
| `entry`:339 | GET | `/ledger/entries/{id}` | — | `Entry` | lines get `dims` |
| `createEntry`:343 | POST | `/ledger/entries` | `EntryRequest` | `Entry` | |
| `reverseEntry`:347 | POST | `/ledger/entries/{id}/reverse` | `{entryDate?, description?}` | `Entry` | |
| `sourceEntry`:352 | GET | `/ledger/source/{sourceType}/{sourceId}` | — | `Entry` | 404 when the document has no live entry |
| `postingSetup`:357 | GET | `/ledger/posting-setup` | — | `PostingSetup` | |
| `createPartnerGroup`:361 | POST | `/ledger/posting-setup/partner-groups` | `{code, name, side, accountId}` | `PostingSetup` | every setup write returns the whole setup |
| `updatePartnerGroup`:365 | PUT | `/ledger/posting-setup/partner-groups/{id}` | `{name?, accountId?, isDefault?}` | `PostingSetup` | |
| `deletePartnerGroup`:369 | DELETE | `/ledger/posting-setup/partner-groups/{id}` | — | `PostingSetup` | |
| `createGroup`:373 | POST | `/ledger/posting-setup/business-groups` | `{code, name}` | `PostingSetup` | `kind = 'business-groups'` |
| `createGroup`:373 | POST | `/ledger/posting-setup/product-groups` | `{code, name}` | `PostingSetup` | `kind = 'product-groups'` |
| `updateGroup`:377 | PUT | `/ledger/posting-setup/business-groups/{id}` | `{name?, isDefault?, vatCode?, vatRule?, exemptVatCode?}` | `PostingSetup` | |
| `updateGroup`:377 | PUT | `/ledger/posting-setup/product-groups/{id}` | same | `PostingSetup` | |
| `deleteGroup`:382 | DELETE | `/ledger/posting-setup/business-groups/{id}` | — | `PostingSetup` | |
| `deleteGroup`:382 | DELETE | `/ledger/posting-setup/product-groups/{id}` | — | `PostingSetup` | |
| `updateGeneralSetup`:386 | PUT | `/ledger/posting-setup/general/{id}` | `{salesAccountId, purchaseAccountId}` | `PostingSetup` | |
| `updateVatSetup`:390 | PUT | `/ledger/posting-setup/vat/{id}` | `{collectedAccountId, recoverableAccountId, mention?}` | `PostingSetup` | |
| `updateBankSetup`:394 | PUT | `/ledger/posting-setup/bank/{bankAccountId}` | `{accountId}` | `PostingSetup` | |
| `updateCashSetup`:398 | PUT | `/ledger/posting-setup/cash` | `{accountId}` | `PostingSetup` | |
| `updateCategorySetup`:402 | PUT | `/ledger/posting-setup/bank-categories/{category}` | `{accountId}` | `PostingSetup` | `kind = 'bank-categories'`; category URL-encoded |
| `updateCategorySetup`:402 | PUT | `/ledger/posting-setup/expense-categories/{category}` | `{accountId}` | `PostingSetup` | `kind = 'expense-categories'` |
| `updateStartDate`:406 | PUT | `/ledger/posting-setup/start-date` | `{startDate}` | `PostingSetup` | |
| `updateBankPostingMode`:410 | PUT | `/ledger/posting-setup/bank-posting-mode` | `{mode}` | `PostingSetup` | |
| `repost`:415 | POST | `/ledger/repost` | `{}` | `RepostResult` | admin |
| `generalLedger`:420 | GET | `/ledger/general-ledger` | non-blank `GeneralLedgerFilter`: `from`, `to`, `accountId`, `accountFrom`, `accountTo`, `partnerId` + dimension params | `GeneralLedger` | not paginated; account lines get `dims` |
| `trialBalance`:426 | GET | `/ledger/trial-balance` | `from?`, `to?`, `accountClass?` | `TrialBalance` | |

Exports — types: `AccountKind` = `'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE'`; `JournalKind` = `'SALES' | 'PURCHASES' | 'BANK' | 'CASH' | 'MISC' | 'OPENING'`; `PartnerGroupSide` = `'CUSTOMER' | 'SUPPLIER'`; `VatRule` = `'STANDARD' | 'EXEMPT'`; `BankPostingMode` = `'ON_VALIDATION' | 'ON_IMPORT'`; `PostingSourceType` = `'INVOICE' | 'BILL' | 'PAYMENT' | 'EXPENSE' | 'BANK_LINE' | 'EXPENSE_REPORT' | 'EXPENSE_REPORT_REIMB'`. Interfaces: `LedgerAccount`, `Journal`, `CostCenter`, `EntryLine`, `Entry`, `EntryLineRequest`, `EntryRequest`, `EntryFilter`, `GeneralLedgerFilter`, `GeneralLedgerLine`, `GeneralLedgerAccount`, `GeneralLedger`, `TrialBalanceAmounts`, `TrialBalanceRow`, `TrialBalance`, `PartnerGroup`, `PostingGroup`, `GeneralSetupRow`, `VatSetupRow`, `BankAccountSetup`, `CategorySetup`, `PostingSetup`, `RepostError`, `RepostResult`. Class `LedgerApi`.
Non-HTTP: private `params(f, extra)` (`:276`) drops blank filter values and routes the five dimension keys through `dimensionQuery`; private `withLineDims` (`:285`) attaches `dims = dimensionsFromApi(line)` to every line.

### 3.28 `src/app/services/domains/mission.service.ts` — `MissionApi extends BaseApiService`

Pure HTTP wrapper. Client missions, deliverables, disbursements (débours).

<!-- svc: MissionApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:136 | GET | `/missions` | `partnerId?`, `status?`, `dealId?` | `MissionSummary[]` | plain array |
| `createForDeal`:145 | POST | `/deals/{id}/mission` | `{}` | `MissionDetail or MissionSummary` | response shape not settled (union) |
| `summary`:149 | GET | `/missions/{id}/summary` | — | `MissionFinancials` | `costsByCostCenter` normalised by `costsByCostCenterFromApi` |
| `detail`:154 | GET | `/missions/{id}` | — | `MissionDetail` | |
| `save`:158 | POST | `/missions` | `MissionRequest` | `MissionDetail` | when no id |
| `save`:158 | PUT | `/missions/{id}` | `MissionRequest` | `MissionDetail` | when id |
| `remove`:162 | DELETE | `/missions/{id}` | — | `void` | |
| `addDeliverable`:167 | POST | `/missions/{id}/deliverables` | `DeliverableRequest` | `Deliverable` | |
| `updateDeliverable`:171 | PUT | `/mission-deliverables/{id}` | `DeliverableRequest` | `Deliverable` | |
| `deleteDeliverable`:175 | DELETE | `/mission-deliverables/{id}` | — | `void` | |
| `disbursements`:180 | GET | `/disbursements` | `partnerId?`, `missionId?`, `unbilled=true?` | `Disbursement[]` | |
| `saveDisbursement`:188 | POST | `/disbursements` | `DisbursementRequest` | `Disbursement` | when no id |
| `saveDisbursement`:188 | PUT | `/disbursements/{id}` | `DisbursementRequest` | `Disbursement` | when id |
| `deleteDisbursement`:192 | DELETE | `/disbursements/{id}` | — | `void` | |
| `bill`:196 | POST | `/disbursements/bill` | `{partnerId, disbursementIds}` | `BillResult` | |

Exports: `MissionStatus` = `'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'`; `DeliverableStatus` = `'TODO' | 'IN_PROGRESS' | 'DELIVERED'`; `MissionDocumentType` = `'PROPOSAL' | 'DEAL' | 'DELIVERY_NOTE' | 'INVOICE' | 'ADVANCE' | 'BILL' | 'EXPENSE'`; consts `MISSION_STATUSES`, `DELIVERABLE_STATUSES`, `DISBURSEMENT_VAT_RATES` = `[0, 0.07, 0.1, 0.14, 0.2]`; `MissionSummary`, `Deliverable`, `Disbursement`, `MissionDetail`, `MissionRequest`, `MissionFinancials`, `DeliverableRequest`, `DisbursementRequest`, `DisbursementQuery`, `BillResult`, `MissionApi`.

### 3.29 `src/app/services/domains/partners.service.ts` — `PartnersService`

Signal store over `ApiService`. State: `partners`, `isLoaded`, `isLoading`, `error`; computed `allPartners`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load(params?, force?)`:64 | `ApiService.getPartners` | once unless params/force; maps `fromBackendPartner` |
| `addPartner`:86 | `ApiService.createPartner` | body through `toBackendPartner` |
| `updatePartner`:97 | `ApiService.updatePartner` | |
| `deletePartner`:110 | `ApiService.deletePartner` | undo local only |
| `getPartnerById`:127 | — | |
| `convertToCustomer`:131 | → `updatePartner` | full record with `type: 'Customer'` |
| `generateAccountId`:138 | — | `'ACC-' + random base36` |
| `customers` / `vendors`:151,155 | — | filters |
| `saveCustomerCard`, `customerCards`, `createPartnerAwaitingId`, `convertLeadToProspect`:142-165 | — | **empty stubs** (no behaviour) |

Mappers (module-private, `:12-46`): type `Lead/Prospect/Customer/Vendor ↔ LEAD/PROSPECT/CUSTOMER/VENDOR`; source `Website form↔WEBSITE`, `Trade show↔TRADE_SHOW`, `WhatsApp↔WHATSAPP`, `LinkedIn↔LINKEDIN`, `Marketing campaign↔CAMPAIGN`, `Referral↔REFERRAL`. The comment at `:8-11` says `CrmStateService` has its own copy (`partnerToApiPayload` / `partnerFromDto`).
Exports: re-exports type `Partner`; `PartnersService`.

### 3.30 `src/app/services/domains/payables.service.ts` — `PayablesApi extends BaseApiService`

Pure HTTP wrapper. Aging report, supplier bills, invoice template.

<!-- svc: PayablesApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `aging`:74 | GET | `/invoices/aging` | `type` = `CUSTOMER` or `VENDOR` | `AgingReport` | |
| `billPurchaseOrder`:78 | POST | `/invoices/from-purchase-order/{purchaseOrderId}` | `BillFromPurchaseOrder` | `InvoiceResponse` (raw, NOT mapped) | |
| `schedulePayment`:82 | PATCH | `/invoices/{id}/payment-schedule` | `{scheduledPaymentDate}` | `InvoiceResponse` (raw) | |
| `template`:86 | GET | `/invoice-template` | — | `InvoiceTemplate` | |
| `saveTemplate`:90 | PUT | `/invoice-template` | `InvoiceTemplate` | `InvoiceTemplate` | |
| `saveBrandStyle`:94 | PUT | `/invoice-template/brands/{brandId}` | `{logoFileId, footer}` | `BrandInvoiceStyle` (snake_case) | |
| `preview`:98 | GET | `/invoice-template/preview` | optional `?brandId=` | `Blob` | blob (PDF preview) |
| `uploadLogo`:103 | POST | `/files` | multipart `file`, `ownerEntityType=ORGANIZATION`, `ownerEntityId` | `{id}` | multipart |
| `logoUrl`:111 | GET | `/files/public/{fileId}` | — | image bytes | URL builder only (used as `<img src>`, unauthenticated) |

Exports: `AgingBucketKey` = `'CURRENT' | 'D1_30' | 'D31_60' | 'D61_90' | 'D90_PLUS'`; `AgingPartnerRow`, `AgingReport`, `BillFromPurchaseOrder`, `InvoiceTemplate`, `BrandInvoiceStyle`, `PayablesApi`.

### 3.31 `src/app/services/domains/payments.service.ts` — `PaymentsApi extends BaseApiService`

Pure HTTP wrapper. Pay-by-Link, payment recording, public pay page.

<!-- svc: PaymentsApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `settings`:44 | GET | `/payment-settings` | — | `PaymentSettings` | |
| `saveSettings`:48 | PUT | `/payment-settings` | `{provider, includeInEmails}` | `PaymentSettings` | |
| `record`:53 | POST | `/payments` | `{partnerId, invoiceId, amount, paymentDate, method}` | `unknown` | records a payment against an invoice |
| `link`:58 | POST | `/invoices/{id}/payment-link` | `{}` | `PaymentLink` | created on first call |
| `cancelLink`:62 | DELETE | `/invoices/{id}/payment-link` | — | `void` | |
| `publicInvoice`:67 | GET | `/public/pay/{token}` | — | `PublicInvoice` | unauthenticated |
| `checkout`:71 | POST | `/public/pay/{token}/checkout` | `{}` | `{url}` | unauthenticated; redirect URL |
| `completeTestPayment`:75 | POST | `/public/pay/{token}/mock-complete` | `{sessionId}` | `void` | unauthenticated; mock provider |
| `pdfUrl`:79 | GET | `/public/pay/{token}/pdf` | — | PDF | URL builder only |
| `logoUrl`:83 | GET | `/files/public/{fileId}` | — | image bytes | URL builder only |

Exports: `PaymentProvider` = `'NONE' | 'MOCK' | 'STRIPE'`; `PaymentSettings`, `PaymentLink` (`status: 'OPEN' | 'PAID' | 'CANCELLED'`), `PublicInvoice`, `PaymentsApi`.

### 3.32 `src/app/services/domains/payroll.service.ts` — `PayrollApi extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: PayrollApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:42 | GET | `/payroll-runs` | `year` | `PayrollRun[]` | |
| `save`:46 | POST | `/payroll-runs` | `PayrollRunRequest` | `PayrollRun` | when no id |
| `save`:46 | PUT | `/payroll-runs/{id}` | `PayrollRunRequest` | `PayrollRun` | when id |
| `remove`:51 | DELETE | `/payroll-runs/{id}` | — | `void` | reverses the entry |

Exports: `CostCenterAllocation`, `PayrollRun`, `PayrollRunRequest`, `PayrollApi`, functions `payrollNet(r)` = `gross − employeeSocial − incomeTax − otherDeductions` rounded to cents (`:57`), `monthEnd('YYYY-MM')` → last day as `YYYY-MM-DD` (UTC, `:63`).

### 3.33 `src/app/services/domains/proposals.service.ts` — `ProposalsService`

Signal store over `ApiService`. State: `proposals`, `isLoaded`, `isLoading`, `error`; computed `allProposals`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:24 | `ApiService.getProposals` | once; empty response keeps previous list |
| `addProposal`:51 | `ApiService.createProposal` | optimistic, temp id `p-<ts>`, returns the optimistic proposal synchronously |
| `updateProposal`:68 | `ApiService.updateProposal` | |
| `deleteProposal`:80 | `ApiService.deleteProposal` | undo local only |
| `getProposalById`:97 | — | |
| `updateStatus`:101 | → `updateProposal` | full record with new status |

Exports: re-exports types `Proposal`, `ProposalLine`; `ProposalsService`.

### 3.34 `src/app/services/domains/purchase-orders.service.ts` — `PurchaseOrdersService`

Signal store over `ApiService`. State: `purchaseOrders`, `isLoaded`, `isLoading`, `error`; computed `allPurchaseOrders`, `isLoading$`, `error$`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:24 | `ApiService.getPurchaseOrders` | once; empty response keeps previous list |
| `addPurchaseOrder`:46 | `ApiService.createPurchaseOrder` | |
| `updatePurchaseOrder`:56 | `ApiService.updatePurchaseOrder` | |
| `deletePurchaseOrder`:68 | `ApiService.deletePurchaseOrder` | undo local only |
| `getPurchaseOrderById`:85 | — | |
| `updateStatus(id, status, deliveryDate?)`:89 | → `updatePurchaseOrder` | full record |

Exports: re-exports type `PurchaseOrder`; `PurchaseOrdersService`.

### 3.35 `src/app/services/domains/recurring-invoices.service.ts` — `RecurringInvoicesApi extends BaseApiService`

Pure HTTP wrapper.

<!-- svc: RecurringInvoicesApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `list`:79 | GET | `/recurring-invoices` | `size=200` | `RecurringInvoice[]` | page unwrapped |
| `create`:83 | POST | `/recurring-invoices` | `RecurringInvoiceInput` | `RecurringInvoice` | |
| `update`:87 | PATCH | `/recurring-invoices/{id}` | `RecurringInvoiceInput` | `RecurringInvoice` | |
| `pause`:91 | POST | `/recurring-invoices/{id}/pause` | `{}` | `RecurringInvoice` | |
| `resume`:95 | POST | `/recurring-invoices/{id}/resume` | `{}` | `RecurringInvoice` | |
| `generateNow`:99 | POST | `/recurring-invoices/{id}/generate` | `{}` | `GeneratedInvoice` | |
| `invoices`:103 | GET | `/recurring-invoices/{id}/invoices` | — | `GeneratedInvoice[]` | |
| `remove`:107 | DELETE | `/recurring-invoices/{id}` | — | `void` | |

Exports: `RecurringFrequency` = `'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY'`; `RecurringStatus` = `'ACTIVE' | 'PAUSED' | 'ENDED'`; `RecurringType` = `'CUSTOMER' | 'VENDOR'`; `RecurringLine` (`vatRate` is a fraction), `RecurringInvoice`, `RecurringInvoiceInput`, `GeneratedInvoice` (`status: 'DRAFT' | 'SENT' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE'`), `RecurringInvoicesApi`.

### 3.36 `src/app/services/domains/statements.service.ts` — `StatementsApi extends BaseApiService`

Pure HTTP wrapper + exported pure helpers. Bilan / CPC (CGNC format), partner balances and statements, accountant export. Read-only reports. Rubric labels arrive in French from the API and are shown as-is in every language (`:10`).

<!-- svc: StatementsApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `bilan`:219 | GET | `/ledger/statements/bilan` | `year`, `date?`, `comparative` | `Bilan` | blank params dropped by `clean()` |
| `cpc`:223 | GET | `/ledger/statements/cpc` | `year`, `from?`, `to?`, `comparative` | `Cpc` | |
| `bilanXlsx`:227 | GET | `/ledger/statements/bilan.xlsx` | `year`, `date?`, `comparative` | `Blob` | blob download |
| `cpcXlsx`:231 | GET | `/ledger/statements/cpc.xlsx` | `year`, `from?`, `to?`, `comparative` | `Blob` | blob download |
| `partnerBalances`:235 | GET | `/ledger/partners/balances` | `type` (`CUSTOMER` or `SUPPLIER`), `from?`, `to?`, `search?`, `onlyOpen?`, `page`, `size` | `PartnerBalances` | paginated; rows in `items` or `content`, counters snake or camel |
| `partnerBalancesXlsx`:239 | GET | `/ledger/partners/balances.xlsx` | `type`, `from?`, `to?` | `Blob` | blob download (search / onlyOpen not sent) |
| `statement`:243 | GET | `/ledger/partners/{id}/statement` | `type`, `from?`, `to?` | `PartnerStatement` | |
| `statementPdf`:247 | GET | `/ledger/partners/{id}/statement.pdf` | `type`, `from?`, `to?` | `Blob` | blob download |
| `exportForAccountant`:251 | GET | `/ledger/export` | `from`, `to`, `format` (`xlsx` or `csv`) | `Blob` | blob download, **5 min timeout** |

Private `blob(path, params, ms)` (`:256`): direct `this.http.get(..., {responseType: 'blob'})` with query params (the base `getBlob` takes none); when the error body is a Blob it is read as text and re-wrapped so `handleError` can surface the server's JSON `detail`.
Exports — interfaces: `BilanRow`, `BilanTotals`, `BilanSection`, `StatementWarning`, `Bilan`, `CpcRow`, `CpcSection`, `Cpc`, `Aging`, `PartnerBalance`, `PartnerBalanceTotals`, `PartnerBalances`, `PartnerBalanceFilter`, `StatementLine`, `OpenDocument`, `PartnerStatement`; types `PartnerSide` = `'CUSTOMER' | 'SUPPLIER'`, `ExportFormat` = `'xlsx' | 'csv'`; class `StatementsApi`; const `AGING_KEYS` = `['current','d30','d60','d90','over90']`.
Exported helpers (`:269-332`): `fiscalYearRange(year, startMonth=1, fy?)` (uses the ledger year's own dates when known), `fiscalYearOf(isoDate, startMonth=1, years=[])`, `yearChoices(list, current)` (always adds current and previous year, newest first), `rowRange(row)`, `rubricRange(code)` (`"23"` → 23..23; `"24-25"`, `"24/25"`, `"24 à 25"`, `"24 to 25"`, `"24,25"` → 24..25; first digit must be 1-8), `agingBucket(daysOverdue)` (≤0 current, ≤30 d30, ≤60 d60, ≤90 d90, else over90), `plainAmount(v)` (`fr-MA`, 2 decimals, `—` at zero, `''` when absent).

### 3.37 `src/app/services/domains/tasks.service.ts` — `TasksService`

Signal store over `ApiService`. State: `tasks`, `isLoaded`, `isLoading`, `error`; computed `allTasks`, `isLoading$`, `error$`. Imports `EntityLink`, `isLinked` from `src/app/shared/related-entity.model`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:25 | `ApiService.getTasks` | once; empty response keeps previous list |
| `refresh`:48 | `ApiService.getTasks` | re-read when already loaded |
| `addTaskToTicket`:58 | `ApiService.createTicketTask` | `onCreated` callback |
| `relink`:73 | `ApiService.updateTask` | full task with `relatedEntityType` / `relatedEntityId` |
| `unlinked`:91 | — | tasks with no link |
| `addTask`:95 | `ApiService.createTask` | |
| `updateTask`:105 | `ApiService.updateTask` | |
| `updateStatus(id, status, assignee?)`:123 | `ApiService.updateTask` | full task (PATCH re-validates all required fields); undo local only |
| `updateDetails`:146 | `ApiService.updateTask` | full task merged with changes; `onSaved` callback |
| `deleteTask`:159 | `ApiService.deleteTask` | undo local only |
| `getTaskById`:176, `relatedTo`:181, `loadRelatedTo`:192 | — | lookups; `loadRelatedTo` just calls `load()` (no server-side filter exists) |

Exports: re-exports type `Task`; `TasksService`.

### 3.38 `src/app/services/domains/tax.service.ts` — `TaxApi extends BaseApiService`

Pure HTTP wrapper. Moroccan tax calendar.

<!-- svc: TaxApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `profiles`:68 | GET | `/tax-calendar/profiles` | — | `TaxProfile[]` | |
| `saveProfile`:72 | POST | `/tax-calendar/profiles` | `TaxProfileRequest` | `TaxProfile` | when no id |
| `saveProfile`:72 | PUT | `/tax-calendar/profiles/{id}` | `TaxProfileRequest` | `TaxProfile` | when id |
| `deleteProfile`:76 | DELETE | `/tax-calendar/profiles/{id}` | — | `void` | |
| `deadlines`:80 | GET | `/tax-calendar/deadlines` | `from?`, `to?`, `partnerId?`, `companyOnly=true?`, `status?` | `TaxDeadline[]` | |
| `updateDeadline`:90 | PUT | `/tax-calendar/deadlines/{id}` | `DeadlineUpdate` `{status?, amount?, note?}` | `TaxDeadline` | |

Exports: `VatRegime` = `'NONE' | 'MONTHLY' | 'QUARTERLY'` (**name clash** with `closing.service.ts` `VatRegime` = `'ENCAISSEMENT' | 'DEBIT'`: import by file, never through a shared barrel); `TaxKind` = `'TVA' | 'IS_INSTALLMENT' | 'IS_RETURN' | 'IR_SALARIES' | 'CNSS' | 'IR_ANNUAL_SALARIES'`; `DeadlineStatus` = `'TODO' | 'DONE' | 'NOT_APPLICABLE'`; consts `VAT_REGIMES`, `DEADLINE_STATUSES`; `TaxProfile`, `TaxProfileRequest`, `TaxDeadline`, `DeadlineQuery`, `DeadlineUpdate`, `TaxApi`.

### 3.39 `src/app/services/domains/tickets.service.ts` — `TicketsService`

Signal store over `ApiService`; injects `TasksService`. State: `tickets`, `isLoaded`, `isLoading`, `error`; computed `allTickets`, `isLoading$`, `error$`. Imports `EntityLink`, `isLinked` from `src/app/shared/related-entity.model`.

| method:line | delegates to | behaviour |
|---|---|---|
| `load`:28 | `ApiService.getTickets` | once; empty response keeps previous list |
| `addTicket`:50 | `ApiService.createTicket` | |
| `fetchTicket`:64 | `ApiService.getTicket` | Observable; upsert (deep links) |
| `patchTicket`:77 | → `updateTicket` | merges onto the stored ticket and sends an explicit whitelist: `title`, `description`, `type`, `categoryId`, `status`, `priority`, `assignedToUserId`, `deadline`, `resolution`, `partnerId` + the link pair (`relatedEntityType`/`relatedEntityId`, falling back to `PARTNER` + partnerId) |
| `updateTicket`:100 | `ApiService.updateTicket` | on category change calls `TasksService.refresh()` (the server re-categorises the ticket's tasks) |
| `deleteTicket`:115 | `ApiService.deleteTicket` | undo local only |
| `getTicketById`:132, `relatedTo`:137, `loadRelatedTo`:151 | — | `relatedTo` for `PARTNER` matches `relatedPartnerId` or `partnerId` |

Exports: re-exports type `Ticket`; `TicketsService`.

### 3.40 `src/app/services/domains/vat.ts` — pure functions (no class, no HTTP)

VAT determination, mirrors the server's order when it saves a document line (`:3-11`).
- Exports: `VatCode` (`rate` is a percentage), `DEFAULT_VAT_CODE = 'TVA20'`, `FALLBACK_VAT_CODES` (`TVA20`, `TVA14`, `TVA10`, `TVA7`, `TVA0`, `EXONERE` exempt, `EXPORT` exempt), `VatProduct`, `VatContext`, `VatLineInput`, `VatBreakdownRow`.
- `vatCodesFrom(rows)` (`:35`): posting-setup `vatSetup` rows → `VatCode[]`, or the fallback list when empty.
- `determineVatCode(ctx, line)` (`:68`), first match wins: 1) the line's manual code; 2) the partner's business group (or the default group) when `vatRule === 'EXEMPT'` → its `exemptVatCode`; 3) the product's `vatCode`; 4) the product group's `vatCode` (line override → product's group → default group); 5) `TVA20`, else the first known code. Unknown codes are skipped at every step.
- `findVatCode(codes, code)` (`:80`).
- `vatFraction(codes, code)` (`:85`): percentage → fraction (`20` → `0.2`), 0 for exempt or unknown.
- `vatCodeForRate(codes, fraction)` (`:92`): legacy lines carrying only a rate → matching non-exempt code (0 → `TVA0`).
- `round2(n)` (`:98`): `Math.round((n + Number.EPSILON) * 100) / 100`.
- `vatBreakdown(codes, lines)` (`:112`): sums `base` per code (missing code → `TVA20`), ordered as the codes are listed, `vat = round2(base × fraction)`, carries the code's `mention`.

### 3.41 `src/app/services/domains/whatsapp-account.service.ts` — `WhatsAppAccountApi extends BaseApiService`

Pure HTTP wrapper. Linked-number session (Baileys bot) and inbox settings; requires `WHATSAPP_ADMIN`.

<!-- svc: WhatsAppAccountApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `session`:44 | GET | `/whatsapp/account/session` | — | `WhatsAppSession` | |
| `prepare`:48 | POST | `/whatsapp/account/baileys/prepare` | `{phone, autoCreateLeads?}` | `WhatsAppSession` | |
| `link`:52 | POST | `/whatsapp/account/baileys/link` | `{}` | `WhatsAppSession` | returns pairing code |
| `start`:56 | POST | `/whatsapp/account/baileys/start` | `{}` | `WhatsAppSession` | |
| `unlink`:60 | POST | `/whatsapp/account/baileys/unlink` | `{}` | `WhatsAppSession` | |
| `settings`:64 | GET | `/whatsapp/account/settings` | — | `WhatsAppSettings` | |
| `saveSettings`:68 | PUT | `/whatsapp/account/settings` | `WhatsAppSettings` | `WhatsAppSettings` | direct `this.http.put` (equivalent to base `put`) |
| `blocked`:73 | GET | `/whatsapp/blocked` | — | `BlockedNumber[]` | |
| `unblock`:77 | DELETE | `/whatsapp/blocked/{id}` | — | `void` | |

Exports: `AutoCreateLeads` = `'OFF' | 'INBOUND' | 'INBOUND_AND_PHONE'`; `InboxVisibility` = `'ASSIGNED' | 'ALL'`; `SessionState` = `'stopped' | 'needs_pairing' | 'connecting' | 'pairing' | 'open' | 'reconnecting' | 'logged_out' | 'replaced' | 'pairing_failed' | 'error'`; `WhatsAppSession` (`provider: 'MOCK' | 'META' | 'BAILEYS'`), `WhatsAppSettings`, `WhatsAppAccountApi`.

### 3.42 `src/app/services/domains/whatsapp-campaigns.service.ts` — `WhatsAppCampaignsService`

Signal store over `ApiService`. State: `account`, `recipients`, `stats`, `isSending`, `isLoadingRecipients`; computed `hasAccount`, `isMock`.

| method:line | delegates to | behaviour |
|---|---|---|
| `loadAccount`:91 | `ApiService.getWhatsAppAccount` | null on error |
| `connectMock`:98 | `ApiService.connectMockWhatsAppAccount` | |
| `create(draft, onDone?)`:113 | `ApiService.createWhatsAppCampaign` | body `WhatsAppCampaignDraft`; dispatch continues server-side, callers poll |
| `launch`:132 | `ApiService.launchCampaign` | |
| `addRecipients`:148 | `ApiService.addCampaignRecipients` | channel-agnostic; counts `SKIPPED` rows for the toast |
| `removeRecipient`:164 | `ApiService.removeCampaignRecipient` | optimistic with rollback |
| `loadRecipients`:177 | `ApiService.getCampaignRecipients` | |
| `loadStats`:191 | `ApiService.getCampaignStats` | |
| `cancelFollowups`:198 | `ApiService.cancelCampaignFollowups` | |
| `simulateReply`:209 | `ApiService.simulateWhatsAppReply` | mock provider only |

`ApiService.connectWhatsAppAccount` (POST `/whatsapp/account`) is not used by this store.
Private `readError` (`:224`) reads `err.error.message` or `err.error.error`; since `ApiClientError.error` is the RFC 7807 body (`detail`/`title`), this usually falls back to the generic text.
Exports: `RecipientStatus` = `'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'REPLIED' | 'FAILED' | 'SKIPPED' | 'OPTED_OUT'`; `CampaignRecipient`, `CampaignStats`, `WhatsAppAccount` (`provider: 'MOCK' | 'META' | 'BAILEYS'`), `WhatsAppCampaignDraft`, `WhatsAppCampaignsService`.

### 3.43 `src/app/services/domains/whatsapp-inbox.service.ts` — `WhatsAppInboxApi extends BaseApiService` + `WhatsAppInboxStore`

Two classes in one file: a pure HTTP wrapper and a signal store that owns the SSE stream.

<!-- svc: WhatsAppInboxApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `listConversations`:83 | GET | `/whatsapp/conversations` | `filter` (`all`, `unread`, `unanswered`, `mine`), `limit` (30), `q?`, `cursor?` | `Page<WaConversation>` `{items, nextCursor?}` | **cursor** pagination |
| `getConversation`:90 | GET | `/whatsapp/conversations/{id}` | — | `WaConversation` | |
| `getConversationByPartner`:94 | GET | `/whatsapp/conversations/by-partner/{partnerId}` | — | `WaConversation` | error when none |
| `listMessages`:98 | GET | `/whatsapp/conversations/{id}/messages` | `limit` (40), `before?` (cursor) | `Page<WaMessage>` | cursor pagination, newest first |
| `send`:104 | POST | `/whatsapp/conversations/{id}/messages` | `{text, mode: 'AUTO' or 'DRAFT', clientRef}` | `WaMessage` | `clientRef` = idempotency key |
| `startWithPartner`:108 | POST | `/whatsapp/messages` | `{partnerId, text, mode, clientRef}` | `WaMessage` | creates the conversation |
| `approve`:112 | POST | `/whatsapp/messages/{id}/approve` | `{text?}` | `WaMessage` | approve a draft (optionally edited) |
| `cancel`:116 | DELETE | `/whatsapp/messages/{id}` | — | `WaMessage` | withdraw a draft / queued message |
| `markRead`:120 | POST | `/whatsapp/conversations/{id}/read` | `{}` | `WaConversation` | |
| `linkPartner`:124 | PUT | `/whatsapp/conversations/{id}/partner` | `{partnerId or null}` | `WaConversation` | direct `this.http.put` |
| `createLead`:129 | POST | `/whatsapp/conversations/{id}/create-lead` | `{name?}` | `WaConversation` | |
| `ignore`:133 | POST | `/whatsapp/conversations/{id}/ignore` | `{}` | `void` | blocks the number |
| `unreadSummary`:137 | GET | `/whatsapp/unread-summary` | — | `UnreadSummary` | |
| `listBlocked`:141 | GET | `/whatsapp/blocked` | — | `BlockedNumber[]` | |
| `unblock`:145 | DELETE | `/whatsapp/blocked/{id}` | — | `void` | |
| `streamUrl`:149 | GET | `/whatsapp/stream` | query `token` = access token | SSE | **SSE**: URL builder; opened by `WhatsAppInboxStore.open()` (`:225`) with `new EventSource(url)` (no `withCredentials`) |

`WhatsAppInboxStore` (`:167`) — injects `WhatsAppInboxApi` and `ToastService`.
- Signals: `conversations`, `conversationsCursor`, `loadingConversations`, `filter`, `query`, `selectedId`, `selected`, `messages`, `olderCursor`, `loadingMessages`, `sending`, `unread`, `connected`, `sessionVersion`; computed `drafts`.
- Stream (`:201-302`): `start()` is idempotent, loads the unread badge and opens the `EventSource` with `localStorage.accessToken` in the query string. Listens to SSE events named `connected` and `change`. A `change` carries only a hint `{type, conversationId?, messageId?}` with `type` in `MESSAGE_CREATED | MESSAGE_UPDATED | CONVERSATION_UPDATED | CONVERSATION_REMOVED | SESSION_UPDATED`; the store then refetches through normal endpoints. `SESSION_UPDATED` only bumps `sessionVersion`. `CONVERSATION_REMOVED` drops the row and deselects it. Other hints debounce a list refetch (300 ms) and, for the open conversation, a thread refetch (250 ms).
- Reconnect is manual (`:241`): on error the source is closed, then after an exponential delay (2 s doubling to 30 s max) one authenticated `unreadSummary()` call lets the interceptor refresh the token, and the stream is reopened with the current token. Reset to 2 s on `connected`.
- `stop()` (`:209`) closes the stream and clears all inbox state (called on logout).
- List: `setFilter`, `setQuery`, `reloadConversations(background?)` (a background refresh merges page 1 over the already-loaded pages and re-sorts by `lastMessageAt`), `loadMoreConversations`.
- Thread: `select(id)` (loads conversation + newest page reversed to chronological order, then marks read), `loadOlder`, `refreshThread` (merge by id, drop `CANCELLED`, sort by `occurredAt` then id).
- Actions (Promise-based): `send(text, mode)`, `openForPartner(partnerId)`, `startWithPartner(partnerId, text)`, `approve(messageId, editedText?)`, `discard(messageId)`, `linkPartner(partnerId or null)`, `createLead(name?)`, `ignore()`.
- Private: `newClientRef()` (`crypto.randomUUID()` with fallback), `errorText()` (reads `error.detail` then `detail`).

Exports: `InboxFilter` = `'all' | 'unread' | 'unanswered' | 'mine'`; `MessageStatus` = `'DRAFT' | 'QUEUED' | 'SENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'RECEIVED' | 'CANCELLED'`; `MessageSource` = `'CONTACT' | 'HUMAN' | 'AGENT' | 'CAMPAIGN' | 'PHONE'`; `SendMode` = `'AUTO' | 'DRAFT'`; `WaConversation`, `WaMessage`, `Page<T>` (cursor page — different from `PageResponse`), `UnreadSummary`, `BlockedNumber`, `WhatsAppInboxApi`, `WhatsAppInboxStore`.

---

## 4. Client portal (`src/app/portal`) — service and store files

The portal is a second, separate session inside the same app: its own token (`localStorage['bento_portal_token']`), its own `me` (`localStorage['bento_portal_me']`), its own interceptor branch (§0). Staff and client sessions can coexist in one browser.

### 4.1 `src/app/portal/portal-auth.service.ts` — `PortalAuthService extends BaseApiService`

HTTP wrapper that also writes the session store; injects `PortalSessionStore` and `Router`. Exposes `me` and `signedIn` (signals re-exported from the store). All calls are public (the interceptor sends no token on `/portal/auth/*`).

<!-- svc: PortalAuthService -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `login`:30 | POST | `/portal/auth/login` | `{email (trimmed), password, organizationId or null}` | `PortalLoginResult`: `{kind:'session', session}` when the body has `token`, else `{kind:'choose', firms}` | on session: `store.start(session)` |
| `accept`:42 | POST | `/portal/auth/accept` | `{token, password, displayName or null}` | `PortalSession` | accepts an invitation, signs in |
| `forgot`:48 | POST | `/portal/auth/forgot` | `{email}` | `void` (always 204) | |
| `reset`:52 | POST | `/portal/auth/reset` | `{token, password}` | `PortalSession` | signs in |

Non-HTTP: `logout()` (`:57`) clears the store and navigates to `/portal/login` (no server call).
Exports: `PortalFirmChoice`, `PortalLoginResult`, `PORTAL_MIN_PASSWORD = 8`, `PortalAuthService`.

### 4.2 `src/app/portal/portal-api.service.ts` — `PortalApi extends BaseApiService`

Pure HTTP wrapper. The signed-in client's own data.

<!-- svc: PortalApi -->
| method:line | verb | path | request | response | notes |
|---|---|---|---|---|---|
| `me`:62 | GET | `/portal/me` | — | `PortalMe` | |
| `home`:66 | GET | `/portal/home` | — | `PortalHome` | |
| `invoices`:70 | GET | `/portal/invoices` | — | `PortalInvoice[]` | `payUrl` is a full public pay-page URL |
| `invoicePdf`:74 | GET | `/portal/invoices/{id}/pdf` | — | `Blob` | blob download |
| `checklists`:78 | GET | `/portal/checklists` | — | `ChecklistSummary[]` | type from `services/domains/checklist.service` |
| `checklist`:82 | GET | `/portal/checklists/{id}` | — | `ChecklistDetail` | |
| `upload`:86 | POST | `/portal/checklist-items/{id}/file` | multipart `file` | `ChecklistDetail` | multipart |
| `checklistFile`:92 | GET | `/portal/checklist-items/{id}/file` | — | `Blob` | blob download |
| `missions`:96 | GET | `/portal/missions` | — | `PortalMission[]` | |
| `deliverableFile`:100 | GET | `/portal/deliverables/{id}/file` | — | `Blob` | blob download |
| `taxDeadlines`:104 | GET | `/portal/tax-deadlines` | — | `PortalTaxDeadline[]` | |

Exports: `PortalHome`, `PortalInvoice`, `PortalDeliverable`, `PortalMission`, `PortalTaxDeadline`, `PortalApi`, function `saveBlob(blob, fileName)` (`:110`, DOM download helper, a near-duplicate of `ApiService.downloadBlob`).

### 4.3 `src/app/portal/portal-session.ts` — `PortalSessionStore`

Signal store, no HTTP dependency (so the interceptor can inject it). Injects `Injector` to resolve `Router` lazily.
- State: private `tokenSignal`, public `me` signal, computed `signedIn`. Both initialised from localStorage.
- Methods: `token()`, `start(session)`, `setMe(me)`, `clear()`, `expire()` (clear + navigate to `/portal/login`). localStorage failures are swallowed (private mode).
- Exports: `PORTAL_TOKEN_KEY = 'bento_portal_token'`, `PORTAL_ME_KEY = 'bento_portal_me'`, `PortalMe`, `PortalSession` (`token`, `expiresInSeconds`, `me`), `isPortalApiUrl(url)` (`url.startsWith(baseUrl + '/portal/')`), `isPortalAuthUrl(url)` (`baseUrl + '/portal/auth/'`), `PortalSessionStore`.

Related, not service files but needed by the above: `src/app/portal/portal.guard.ts` (`portalGuard`, `portalGuestGuard`), `src/app/portal/portal.util.ts` (pure helpers `UPLOAD_ACCEPT`, `needsFile`, `itemBadge`, `checklistProgress`, `invoiceBadge`, `contentTypeFromName`; returns CSS class names such as `badge-success`).

---

## 5. `src/app/shared/whatsapp/*`

No file here injects `HttpClient`. They are presentation components for the inbox plus one formatter; one of them calls `ApiService`.

| file | kind | HTTP | notes |
|---|---|---|---|
| `src/app/shared/whatsapp/wa-format.ts` | pure functions | none | `conversationTitle` (partnerName → displayName → phone), `initials`, `formatPhone` (Moroccan `+212 6 12 34 56 78` grouping, else groups of three), `listTime` (HH:mm today, weekday under 6 days, else dd/mm/yy), `bubbleTime`, `dayKey`, `isPending` (`QUEUED` or `SENDING`) |
| `src/app/shared/whatsapp/wa-composer.component.ts` | component `app-wa-composer` (template + styles) | none | inputs `canSend`, `sending`, `blockedReason`; output `send`; Enter sends, Shift+Enter newline, auto-grow to 160 px |
| `src/app/shared/whatsapp/wa-conversation-header.component.ts` | component `app-wa-conversation-header` (template + styles) | **yes**, via `ApiService.getPartners({ q, size: 8 })` at `:158` → `GET /partners?q=&size=8` | partner search for "link partner", debounced 250 ms, min 2 chars. Note `api.service.ts:395-397` says `/partners` only accepts Pageable params, so `q` may be ignored by the backend. Inputs `conversation`, `showBack`, `canLink`, `canCreateLead`, `canIgnore`; outputs `back`, `createLead`, `linkPartner`, `ignore` |
| `src/app/shared/whatsapp/wa-conversation-list.component.ts` | component `app-wa-conversation-list` (template + styles) | none | filters `all`, `unread`, `unanswered`, `mine`; query debounced 300 ms; outputs `selectConversation`, `filterChange`, `queryChange`, `loadMore` |
| `src/app/shared/whatsapp/wa-thread.component.ts` | component `app-wa-thread` (template + styles) | none | day separators, delivery ticks (`schedule` / `done` / `done_all` / `error_outline`), source chips for `AGENT`, `PHONE`, `CAMPAIGN`, draft approve / edit / discard, withdraw on `QUEUED`; stick-to-bottom scrolling and scroll-position preservation when older messages are prepended |

---

## 6. Other files under `src/app` that touch HTTP / fetch / EventSource

Result of grepping `HttpClient`, `fetch(`, `EventSource`, `WebSocket`, `.http.` across `src/app` (non-spec files outside §1-§5):

| file:line | what | endpoint |
|---|---|---|
| `src/app/app.config.ts:19-23` | `provideHttpClient(withFetch(), withInterceptorsFromDi())` + `AuthInterceptor` registration | — |
| `src/app/core/i18n/http-translation-loader.ts:47` | `HttpTranslationLoader.load(lang)` injects `HttpClient` directly | `GET /i18n/{lang}.json` — a **static asset** on the front-end origin (`public/i18n`), not the API. It still passes through `AuthInterceptor` (gets `withCredentials` and the bearer token). |
| `src/app/core/interceptors/auth.interceptor.ts:157` | calls `AuthApiService.refresh()` | `POST /auth/refresh` |
| `src/app/pages/groups.component.ts:675-679` | **endpoint consumed outside a service**: `new EventSource(api.getGroupStreamUrl(groupId) + '?token=' + accessToken, { withCredentials: true })`; listens to the default `message` event; payload fields read: `id`, `groupId`, `authorUserId` or `senderUserId`, `content`, `createdAt` or `sentAt`, `readByUserIds`; native EventSource auto-reconnect (no manual token refresh, unlike the WhatsApp stream) | `GET /groups/{id}/stream?token=` (SSE) |
| `src/app/core/services/native.service.ts:62` | `fetch(photo.webPath)` on a local Capacitor URI | none (local file) |

No `WebSocket` anywhere. No component injects `HttpClient`. No class outside §1-§4 extends `BaseApiService`.

URL builders whose result is used directly by the browser (plain navigation or `<img src>`, so no interceptor and no bearer token):

| builder | used at | endpoint |
|---|---|---|
| `DriveApi.publicDownloadUrl` | `src/app/pages/shared-file.component.ts:60` | `GET /public/files/{token}/download` |
| `PaymentsApi.pdfUrl` | `src/app/pages/pay.component.ts:126` | `GET /public/pay/{token}/pdf` |
| `PaymentsApi.logoUrl` | `src/app/pages/pay.component.ts:40` | `GET /files/public/{fileId}` |
| `PayablesApi.logoUrl` | `src/app/pages/settings-invoice-template.component.ts:121,176` | `GET /files/public/{fileId}` |
| `ApiTokensApi.mcpUrl` | `src/app/pages/settings-api-tokens.component.ts:223,227` | `${apiUrl}/mcp` — displayed in copy-paste commands only, never requested |
| `CrmStateService.resolveLogoUrl` | `src/app/services/crm-state.service.ts:1956-1963`; used by `src/app/app.ts:1255`, `src/app/pages/login.component.ts:452,582`, `src/app/pages/org-settings.component.ts:263` | relative logo paths are served from the API **host root**: `environment.apiUrl` with the `/api/v1` suffix stripped by regex |
| `firmLogoSrc` | `src/app/portal/portal-shell.component.ts:12-17,80` | same host-root rule, duplicated in a component file |

Hard-coded external URLs found in `src/app` (none are API endpoints): `https://wa.me/${phone}?text=` (`src/app/pages/finance.component.ts:971`), `https://wa.me/212XXXXXXXXX?text=` placeholder number and `mailto:contact@varyocrm.com` (`src/app/shared/support-modal.component.ts:390,395`), demo Teams / share links in `src/app/pages/sales.component.ts:2725,3602`. The three API hosts are hard-coded only in `src/environments/*.ts`.

---

## 7. Endpoint index

Every distinct `VERB /path` the front end calls (paths relative to `environment.apiUrl`), alphabetical by path, with the wrapper method(s). Path parameters are shown as `{name}`; two paths that differ only in the parameter name count once.

**Total: 428 distinct endpoints** (GET 165, POST 144, DELETE 54, PUT 42, PATCH 23), from 445 wrapper call sites in 33 HTTP-calling classes. 17 endpoints have two callers.

Included in the count: the 2 SSE streams (`GET /groups/{id}/stream`, `GET /whatsapp/stream`) and the 3 endpoints reached only through URL builders used as link or image sources (`GET /public/files/{token}/download`, `GET /public/pay/{token}/pdf`, `GET /files/public/{fileId}`). Not included: the static asset `GET /i18n/{lang}.json` (front-end origin) and `${apiUrl}/mcp` (displayed, never requested).

- `GET /api-tokens` — `ApiTokensApi.list`
- `POST /api-tokens` — `ApiTokensApi.create`
- `DELETE /api-tokens/{id}` — `ApiTokensApi.revoke`
- `GET /assets` — `AssetsApi.list`
- `POST /assets` — `AssetsApi.create`
- `GET /assets/categories` — `AssetsApi.categories`
- `POST /assets/depreciate` — `AssetsApi.depreciate`
- `GET /assets/register` — `AssetsApi.register`
- `PUT /assets/{id}` — `AssetsApi.update`
- `DELETE /assets/{id}` — `AssetsApi.remove`
- `POST /assets/{id}/dispose` — `AssetsApi.dispose`
- `GET /assets/{id}/schedule` — `AssetsApi.schedule`
- `POST /assistant/chat` — `AssistantApi.chat`
- `GET /assistant/status` — `AssistantApi.status`
- `POST /auth/login` — `AuthApiService.login`
- `POST /auth/logout` — `AuthApiService.logout`
- `GET /auth/me` — `AuthApiService.me`, `ApiService.getMe`
- `POST /auth/refresh` — `AuthApiService.refresh`
- `GET /automation-rules` — `ApiService.getAutomationRules`
- `POST /automation-rules` — `ApiService.createAutomationRule`
- `GET /automation-rules/{id}` — `ApiService.getAutomationRule`
- `PATCH /automation-rules/{id}` — `ApiService.updateAutomationRule`
- `DELETE /automation-rules/{id}` — `ApiService.deleteAutomationRule`
- `GET /bank/accounts` — `BankApi.accounts`
- `POST /bank/accounts` — `BankApi.saveAccount`
- `PUT /bank/accounts/{id}` — `BankApi.saveAccount`
- `DELETE /bank/accounts/{id}` — `BankApi.deleteAccount`
- `POST /bank/accounts/{id}/statements` — `BankApi.uploadStatement`
- `GET /bank/categories` — `BankApi.categories`
- `GET /bank/dashboard` — `BankApi.dashboard`
- `GET /bank/journal` — `BankApi.journal`
- `POST /bank/journal/validate` — `BankApi.validate`
- `POST /bank/journal/{id}/unvalidate` — `BankApi.unvalidate`
- `GET /bank/rules` — `BankApi.rules`
- `POST /bank/rules` — `BankApi.createRule`
- `DELETE /bank/rules/{id}` — `BankApi.deleteRule`
- `GET /bank/statements` — `BankApi.statements`
- `POST /bank/statements/from-document/{documentId}` — `BankApi.importDocument`
- `DELETE /bank/statements/{id}` — `BankApi.deleteStatement`
- `GET /bank/transactions` — `BankApi.transactions`
- `POST /bank/transactions/categorize` — `BankApi.categorize`
- `GET /bank/transactions/{id}/candidates` — `BankApi.candidates`
- `PUT /bank/transactions/{id}/category` — `BankApi.setCategory`
- `POST /bank/transactions/{id}/ignore` — `BankApi.ignore`
- `POST /bank/transactions/{id}/match` — `BankApi.match`, `BankApi.matchAdvance`
- `POST /bank/transactions/{id}/restore` — `BankApi.restore`
- `POST /bank/transactions/{id}/unmatch` — `BankApi.unmatch`
- `GET /brands` — `ApiService.getBrands`
- `POST /brands` — `ApiService.createBrand`
- `PATCH /brands/{id}` — `ApiService.updateBrand`
- `DELETE /brands/{id}` — `ApiService.deleteBrand`
- `GET /business-types` — `ApiService.getBusinessTypes`
- `POST /business-types` — `ApiService.createBusinessType`
- `GET /campaigns` — `ApiService.getCampaigns`
- `POST /campaigns` — `ApiService.createCampaign`
- `POST /campaigns/whatsapp` — `ApiService.createWhatsAppCampaign`
- `GET /campaigns/{id}` — `ApiService.getCampaign`
- `PATCH /campaigns/{id}` — `ApiService.updateCampaign`
- `DELETE /campaigns/{id}` — `ApiService.deleteCampaign`
- `POST /campaigns/{id}/cancel-followups` — `ApiService.cancelCampaignFollowups`
- `POST /campaigns/{id}/launch` — `ApiService.launchCampaign`
- `GET /campaigns/{id}/recipients` — `ApiService.getCampaignRecipients`
- `POST /campaigns/{id}/recipients` — `ApiService.addCampaignRecipients`
- `DELETE /campaigns/{id}/recipients/{recipientId}` — `ApiService.removeCampaignRecipient`
- `GET /campaigns/{id}/stats` — `ApiService.getCampaignStats`
- `GET /cash/movements` — `CashApi.movements`
- `POST /cash/movements` — `CashApi.create`
- `DELETE /cash/movements/{id}` — `CashApi.remove`
- `GET /cash/register` — `CashApi.register`
- `GET /categories` — `ApiService.getCategories`
- `POST /categories` — `ApiService.createCategory`
- `PATCH /categories/{id}` — `ApiService.updateCategory`
- `DELETE /categories/{id}` — `ApiService.deleteCategory`
- `GET /client-portal/accounts` — `ClientPortalApi.accounts`
- `POST /client-portal/accounts` — `ClientPortalApi.invite`
- `PUT /client-portal/accounts/{id}` — `ClientPortalApi.update`
- `DELETE /client-portal/accounts/{id}` — `ClientPortalApi.remove`
- `GET /deals` — `ApiService.getDeals`
- `POST /deals` — `ApiService.createDeal`
- `GET /deals/{id}` — `ApiService.getDeal`
- `PATCH /deals/{id}` — `ApiService.updateDeal`
- `DELETE /deals/{id}` — `ApiService.deleteDeal`
- `GET /deals/{id}/activities` — `ApiService.getDealActivities`
- `POST /deals/{id}/activities` — `ApiService.createDealActivity`
- `PATCH /deals/{id}/activities/{activityId}` — `ApiService.updateDealActivity`
- `DELETE /deals/{id}/activities/{activityId}` — `ApiService.deleteDealActivity`
- `POST /deals/{id}/delivery-note` — `DeliveryNotesApi.fromDeal`
- `POST /deals/{id}/mission` — `MissionApi.createForDeal`
- `GET /delivery-notes` — `DeliveryNotesApi.list`
- `POST /delivery-notes` — `DeliveryNotesApi.create`
- `GET /delivery-notes/{id}` — `DeliveryNotesApi.getOne`
- `PUT /delivery-notes/{id}` — `DeliveryNotesApi.update`
- `DELETE /delivery-notes/{id}` — `DeliveryNotesApi.remove`
- `POST /delivery-notes/{id}/deliver` — `DeliveryNotesApi.deliver`
- `POST /delivery-notes/{id}/invoice` — `DeliveryNotesApi.invoice`
- `GET /delivery-notes/{id}/pdf` — `DeliveryNotesApi.pdf`
- `POST /devices` — `NativeService.registerPush`
- `DELETE /devices` — `NativeService.unregisterPush`
- `GET /disbursements` — `MissionApi.disbursements`
- `POST /disbursements` — `MissionApi.saveDisbursement`
- `POST /disbursements/bill` — `MissionApi.bill`
- `PUT /disbursements/{id}` — `MissionApi.saveDisbursement`
- `DELETE /disbursements/{id}` — `MissionApi.deleteDisbursement`
- `PUT /document-request-items/{id}` — `ChecklistApi.updateItem`
- `DELETE /document-request-items/{id}` — `ChecklistApi.deleteItem`
- `POST /document-request-items/{id}/file` — `ChecklistApi.upload`
- `POST /document-request-items/{id}/review` — `ChecklistApi.review`
- `GET /document-requests` — `ChecklistApi.list`
- `POST /document-requests` — `ChecklistApi.create`
- `GET /document-requests/templates` — `ChecklistApi.templates`
- `GET /document-requests/{id}` — `ChecklistApi.detail`
- `PUT /document-requests/{id}` — `ChecklistApi.update`
- `DELETE /document-requests/{id}` — `ChecklistApi.remove`
- `POST /document-requests/{id}/items` — `ChecklistApi.addItem`
- `POST /document-requests/{id}/remind` — `ChecklistApi.remind`
- `GET /drive` — `DriveApi.list`
- `POST /drive/files` — `DriveApi.upload`
- `PUT /drive/files/{id}` — `DriveApi.updateFile`
- `DELETE /drive/files/{id}` — `DriveApi.deleteFile`
- `GET /drive/files/{id}/content` — `DriveApi.content`
- `GET /drive/files/{id}/shares` — `DriveApi.shares`
- `POST /drive/files/{id}/shares` — `DriveApi.share`
- `GET /drive/folders` — `DriveApi.folders`
- `POST /drive/folders` — `DriveApi.createFolder`
- `PUT /drive/folders/{id}` — `DriveApi.updateFolder`
- `DELETE /drive/folders/{id}` — `DriveApi.deleteFolder`
- `DELETE /drive/shares/{id}` — `DriveApi.revokeShare`
- `GET /drive/tags` — `DriveApi.tags`
- `GET /expense-reports` — `ExpenseReportsApi.list`
- `POST /expense-reports` — `ExpenseReportsApi.save`
- `GET /expense-reports/{id}` — `ExpenseReportsApi.getOne`
- `PUT /expense-reports/{id}` — `ExpenseReportsApi.save`
- `DELETE /expense-reports/{id}` — `ExpenseReportsApi.remove`
- `POST /expense-reports/{id}/cancel` — `ExpenseReportsApi.cancel`
- `POST /expense-reports/{id}/lines` — `ExpenseReportsApi.saveLine`
- `PUT /expense-reports/{id}/lines/{expenseId}` — `ExpenseReportsApi.saveLine`
- `DELETE /expense-reports/{id}/lines/{expenseId}` — `ExpenseReportsApi.removeLine`
- `GET /expense-reports/{id}/pdf` — `ExpenseReportsApi.pdf`
- `POST /expense-reports/{id}/post` — `ExpenseReportsApi.postReport`
- `POST /expense-reports/{id}/reimburse` — `ExpenseReportsApi.reimburse`
- `POST /expense-reports/{id}/unpost` — `ExpenseReportsApi.unpost`
- `GET /expenses` — `ExpensesApi.list`
- `POST /expenses` — `ExpensesApi.save`
- `GET /expenses/summary` — `ExpensesApi.summary`
- `PUT /expenses/{id}` — `ExpensesApi.save`
- `DELETE /expenses/{id}` — `ExpensesApi.remove`
- `GET /files` — `ApiService.getFilesForOwner`
- `POST /files` — `ApiService.uploadFile`, `PayablesApi.uploadLogo`
- `GET /files/public/{fileId}` — `PayablesApi.logoUrl`, `PaymentsApi.logoUrl`
- `GET /files/{id}` — `ApiService.downloadStoredFile`
- `DELETE /files/{id}` — `ApiService.deleteFile`
- `GET /groups` — `ApiService.getGroups`
- `POST /groups` — `ApiService.createGroup`
- `GET /groups/{id}` — `ApiService.getGroup`
- `PATCH /groups/{id}` — `ApiService.updateGroup`
- `DELETE /groups/{id}` — `ApiService.deleteGroup`
- `GET /groups/{id}/meetings` — `ApiService.getGroupMeetings`
- `POST /groups/{id}/meetings` — `ApiService.createGroupMeeting`
- `GET /groups/{id}/messages` — `ApiService.getGroupMessages`
- `POST /groups/{id}/messages` — `ApiService.createGroupMessage`
- `GET /groups/{id}/stream` — `ApiService.getGroupStreamUrl`
- `GET /inbound/documents` — `InboundApi.documents`
- `POST /inbound/documents` — `InboundApi.upload`
- `GET /inbound/documents/counts` — `InboundApi.counts`
- `GET /inbound/documents/{id}` — `InboundApi.document`
- `POST /inbound/documents/{id}/book` — `InboundApi.book`
- `POST /inbound/documents/{id}/ignore` — `InboundApi.ignore`
- `POST /inbound/documents/{id}/retry` — `InboundApi.retry`
- `PUT /inbound/mailboxes/{id}` — `InboundApi.updateMailbox`
- `POST /inbound/mailboxes/{id}/rotate` — `InboundApi.rotate`
- `GET /inbound/settings` — `InboundApi.settings`
- `PUT /inbound/settings` — `InboundApi.saveSettings`
- `GET /invitations` — `InvitationApiService.list`
- `POST /invitations` — `InvitationApiService.create`
- `GET /invitations/my-pending` — `InvitationApiService.getMyPendingInvitations`
- `PATCH /invitations/{id}` — `InvitationApiService.update`
- `POST /invitations/{id}/accept-logged-in` — `InvitationApiService.acceptLoggedIn`
- `POST /invitations/{id}/resend` — `InvitationApiService.resend`
- `POST /invitations/{id}/revoke` — `InvitationApiService.revoke`
- `GET /invoice-reminders/policy` — `InvoiceRemindersApi.policy`
- `PUT /invoice-reminders/policy` — `InvoiceRemindersApi.savePolicy`
- `POST /invoice-reminders/run` — `InvoiceRemindersApi.runNow`
- `GET /invoice-template` — `PayablesApi.template`
- `PUT /invoice-template` — `PayablesApi.saveTemplate`
- `PUT /invoice-template/brands/{brandId}` — `PayablesApi.saveBrandStyle`
- `GET /invoice-template/preview` — `PayablesApi.preview`
- `GET /invoices` — `ApiService.getInvoices`, `AdvancesApi.invoicesOf`
- `POST /invoices` — `ApiService.createInvoice`
- `POST /invoices/advance` — `AdvancesApi.createAdvance`
- `GET /invoices/advances/open` — `AdvancesApi.openAdvances`
- `GET /invoices/aging` — `PayablesApi.aging`
- `POST /invoices/from-purchase-order/{purchaseOrderId}` — `PayablesApi.billPurchaseOrder`
- `POST /invoices/reminders` — `ApiService.sendInvoiceReminders`, `AssistantApi.sendReminders`
- `GET /invoices/{id}` — `ApiService.getInvoice`
- `PATCH /invoices/{id}` — `ApiService.updateInvoice`
- `DELETE /invoices/{id}` — `ApiService.deleteInvoice`
- `POST /invoices/{id}/credit-note` — `AdvancesApi.creditNote`
- `POST /invoices/{id}/payment-link` — `PaymentsApi.link`
- `DELETE /invoices/{id}/payment-link` — `PaymentsApi.cancelLink`
- `PATCH /invoices/{id}/payment-schedule` — `PayablesApi.schedulePayment`
- `GET /invoices/{id}/pdf` — `ApiService.downloadInvoicePdf`
- `GET /ledger/accounts` — `LedgerApi.accounts`
- `POST /ledger/accounts` — `LedgerApi.createAccount`
- `PUT /ledger/accounts/{id}` — `LedgerApi.updateAccount`
- `DELETE /ledger/accounts/{id}` — `LedgerApi.deleteAccount`
- `GET /ledger/cost-centers` — `LedgerApi.costCenters`
- `POST /ledger/cost-centers` — `LedgerApi.createCostCenter`
- `PUT /ledger/cost-centers/{id}` — `LedgerApi.updateCostCenter`
- `DELETE /ledger/cost-centers/{id}` — `LedgerApi.deleteCostCenter`
- `GET /ledger/cutoff` — `ClosingApi.cutoff`
- `POST /ledger/cutoff` — `ClosingApi.postCutoff`
- `DELETE /ledger/cutoff` — `ClosingApi.deleteCutoff`
- `GET /ledger/cutoff/proposals` — `ClosingApi.cutoffProposals`
- `GET /ledger/entries` — `LedgerApi.entries`
- `POST /ledger/entries` — `LedgerApi.createEntry`
- `GET /ledger/entries/{id}` — `LedgerApi.entry`
- `POST /ledger/entries/{id}/reverse` — `LedgerApi.reverseEntry`
- `GET /ledger/export` — `StatementsApi.exportForAccountant`
- `GET /ledger/general-ledger` — `LedgerApi.generalLedger`
- `GET /ledger/journals` — `LedgerApi.journals`
- `GET /ledger/partners/balances` — `StatementsApi.partnerBalances`
- `GET /ledger/partners/balances.xlsx` — `StatementsApi.partnerBalancesXlsx`
- `GET /ledger/partners/{id}/statement` — `StatementsApi.statement`
- `GET /ledger/partners/{id}/statement.pdf` — `StatementsApi.statementPdf`
- `GET /ledger/posting-setup` — `LedgerApi.postingSetup`
- `PUT /ledger/posting-setup/bank-categories/{category}` — `LedgerApi.updateCategorySetup`
- `PUT /ledger/posting-setup/bank-posting-mode` — `LedgerApi.updateBankPostingMode`
- `PUT /ledger/posting-setup/bank/{bankAccountId}` — `LedgerApi.updateBankSetup`
- `POST /ledger/posting-setup/business-groups` — `LedgerApi.createGroup`
- `PUT /ledger/posting-setup/business-groups/{id}` — `LedgerApi.updateGroup`
- `DELETE /ledger/posting-setup/business-groups/{id}` — `LedgerApi.deleteGroup`
- `PUT /ledger/posting-setup/cash` — `LedgerApi.updateCashSetup`
- `PUT /ledger/posting-setup/expense-categories/{category}` — `LedgerApi.updateCategorySetup`
- `PUT /ledger/posting-setup/general/{id}` — `LedgerApi.updateGeneralSetup`
- `POST /ledger/posting-setup/partner-groups` — `LedgerApi.createPartnerGroup`
- `PUT /ledger/posting-setup/partner-groups/{id}` — `LedgerApi.updatePartnerGroup`
- `DELETE /ledger/posting-setup/partner-groups/{id}` — `LedgerApi.deletePartnerGroup`
- `POST /ledger/posting-setup/product-groups` — `LedgerApi.createGroup`
- `PUT /ledger/posting-setup/product-groups/{id}` — `LedgerApi.updateGroup`
- `DELETE /ledger/posting-setup/product-groups/{id}` — `LedgerApi.deleteGroup`
- `PUT /ledger/posting-setup/start-date` — `LedgerApi.updateStartDate`
- `PUT /ledger/posting-setup/vat/{id}` — `LedgerApi.updateVatSetup`
- `POST /ledger/repost` — `LedgerApi.repost`
- `GET /ledger/settings` — `ClosingApi.settings`
- `PUT /ledger/settings` — `ClosingApi.updateSettings`
- `GET /ledger/source/{sourceType}/{sourceId}` — `LedgerApi.sourceEntry`
- `GET /ledger/statements/bilan` — `StatementsApi.bilan`
- `GET /ledger/statements/bilan.xlsx` — `StatementsApi.bilanXlsx`
- `GET /ledger/statements/cpc` — `StatementsApi.cpc`
- `GET /ledger/statements/cpc.xlsx` — `StatementsApi.cpcXlsx`
- `GET /ledger/stock-change` — `ClosingApi.stockChange`
- `POST /ledger/stock-change` — `ClosingApi.postStockChange`
- `DELETE /ledger/stock-change` — `ClosingApi.deleteStockChange`
- `GET /ledger/trial-balance` — `LedgerApi.trialBalance`
- `GET /ledger/vat` — `ClosingApi.vat`
- `POST /ledger/vat/settle` — `ClosingApi.settleVat`
- `DELETE /ledger/vat/settle` — `ClosingApi.cancelVatSettlement`
- `GET /ledger/years` — `ClosingApi.years`
- `POST /ledger/years/{year}/close` — `ClosingApi.closeYear`
- `POST /ledger/years/{year}/reopen` — `ClosingApi.reopenYear`
- `PUT /mission-deliverables/{id}` — `MissionApi.updateDeliverable`
- `DELETE /mission-deliverables/{id}` — `MissionApi.deleteDeliverable`
- `GET /missions` — `MissionApi.list`
- `POST /missions` — `MissionApi.save`
- `GET /missions/{id}` — `MissionApi.detail`
- `PUT /missions/{id}` — `MissionApi.save`
- `DELETE /missions/{id}` — `MissionApi.remove`
- `POST /missions/{id}/deliverables` — `MissionApi.addDeliverable`
- `GET /missions/{id}/summary` — `MissionApi.summary`
- `GET /notifications` — `ApiService.getNotifications`
- `POST /notifications/read-all` — `ApiService.markAllNotificationsRead`
- `POST /notifications/{id}/read` — `ApiService.markNotificationRead`
- `POST /organizations` — `OrganizationApiService.create`
- `GET /organizations/me` — `OrganizationApiService.me`, `ApiService.getOrganization`
- `PATCH /organizations/me` — `OrganizationApiService.update`, `ApiService.updateOrganization`
- `POST /organizations/me/logo` — `OrganizationApiService.uploadLogo`, `ApiService.uploadOrganizationLogo`
- `GET /partners` — `ApiService.getPartners`, `DriveApi.contacts`
- `POST /partners` — `ApiService.createPartner`
- `GET /partners/stage/{stage}` — `ApiService.getPartnersByStage`
- `GET /partners/stats/leads` — `ApiService.getLeadKpi`
- `GET /partners/type/{type}` — `ApiService.getPartnersByType`, `DriveApi.contacts`
- `GET /partners/{id}` — `ApiService.getPartner`
- `PATCH /partners/{id}` — `ApiService.updatePartner`
- `DELETE /partners/{id}` — `ApiService.deletePartner`
- `GET /partners/{id}/activities` — `ApiService.getLeadActivities`
- `POST /partners/{id}/activities` — `ApiService.createLeadActivity`
- `DELETE /partners/{id}/activities/{activityId}` — `ApiService.deleteLeadActivity`
- `GET /partners/{id}/contacts` — `ApiService.getLeadContacts`
- `POST /partners/{id}/contacts` — `ApiService.createLeadContact`
- `PATCH /partners/{id}/contacts/{contactId}` — `ApiService.updateLeadContact`
- `DELETE /partners/{id}/contacts/{contactId}` — `ApiService.deleteLeadContact`
- `GET /partners/{id}/customer-card` — `ApiService.getCustomerCard`
- `POST /partners/{id}/customer-card` — `ApiService.saveCustomerCard`
- `GET /partners/{id}/ledger` — `ApiService.getPartnerLedger`
- `GET /partners/{id}/status-history` — `ApiService.getLeadStatusHistory`
- `POST /partners/{id}/status-history` — `ApiService.createLeadStatusHistory`
- `GET /payment-settings` — `PaymentsApi.settings`
- `PUT /payment-settings` — `PaymentsApi.saveSettings`
- `POST /payments` — `PaymentsApi.record`
- `GET /payments/advances/open` — `AdvancesApi.openAdvancePayments`
- `POST /payments/{id}/apply` — `AdvancesApi.applyPayment`
- `GET /payroll-runs` — `PayrollApi.list`
- `POST /payroll-runs` — `PayrollApi.save`
- `PUT /payroll-runs/{id}` — `PayrollApi.save`
- `DELETE /payroll-runs/{id}` — `PayrollApi.remove`
- `POST /portal/auth/accept` — `PortalAuthService.accept`
- `POST /portal/auth/forgot` — `PortalAuthService.forgot`
- `POST /portal/auth/login` — `PortalAuthService.login`
- `POST /portal/auth/reset` — `PortalAuthService.reset`
- `GET /portal/checklist-items/{id}/file` — `PortalApi.checklistFile`
- `POST /portal/checklist-items/{id}/file` — `PortalApi.upload`
- `GET /portal/checklists` — `PortalApi.checklists`
- `GET /portal/checklists/{id}` — `PortalApi.checklist`
- `GET /portal/deliverables/{id}/file` — `PortalApi.deliverableFile`
- `GET /portal/home` — `PortalApi.home`
- `GET /portal/invoices` — `PortalApi.invoices`
- `GET /portal/invoices/{id}/pdf` — `PortalApi.invoicePdf`
- `GET /portal/me` — `PortalApi.me`
- `GET /portal/missions` — `PortalApi.missions`
- `GET /portal/tax-deadlines` — `PortalApi.taxDeadlines`
- `GET /products` — `ApiService.getProducts`, `InventoryApi.products`
- `POST /products` — `ApiService.createProduct`, `InventoryApi.saveProduct`
- `GET /products/{id}` — `ApiService.getProduct`
- `PATCH /products/{id}` — `ApiService.updateProduct`, `InventoryApi.saveProduct`
- `DELETE /products/{id}` — `ApiService.deleteProduct`
- `GET /proposal-templates` — `ApiService.getProposalTemplates`
- `POST /proposal-templates` — `ApiService.createProposalTemplate`
- `PATCH /proposal-templates/{id}` — `ApiService.updateProposalTemplate`
- `DELETE /proposal-templates/{id}` — `ApiService.deleteProposalTemplate`
- `GET /proposals` — `ApiService.getProposals`
- `POST /proposals` — `ApiService.createProposal`
- `GET /proposals/{id}` — `ApiService.getProposal`
- `PATCH /proposals/{id}` — `ApiService.updateProposal`
- `DELETE /proposals/{id}` — `ApiService.deleteProposal`
- `GET /proposals/{id}/pdf` — `ApiService.downloadProposalPdf`
- `GET /public/files/{token}` — `DriveApi.publicFile`
- `GET /public/files/{token}/download` — `DriveApi.publicDownloadUrl`
- `GET /public/invitations` — `InvitationApiService.preview`
- `POST /public/invitations/accept` — `InvitationApiService.accept`
- `GET /public/pay/{token}` — `PaymentsApi.publicInvoice`
- `POST /public/pay/{token}/checkout` — `PaymentsApi.checkout`
- `POST /public/pay/{token}/mock-complete` — `PaymentsApi.completeTestPayment`
- `GET /public/pay/{token}/pdf` — `PaymentsApi.pdfUrl`
- `GET /purchase-orders` — `ApiService.getPurchaseOrders`
- `POST /purchase-orders` — `ApiService.createPurchaseOrder`
- `GET /purchase-orders/{id}` — `ApiService.getPurchaseOrder`
- `PATCH /purchase-orders/{id}` — `ApiService.updatePurchaseOrder`
- `DELETE /purchase-orders/{id}` — `ApiService.deletePurchaseOrder`
- `GET /purchase-orders/{id}/pdf` — `ApiService.downloadPurchaseOrderPdf`
- `GET /recurring-invoices` — `RecurringInvoicesApi.list`
- `POST /recurring-invoices` — `RecurringInvoicesApi.create`
- `PATCH /recurring-invoices/{id}` — `RecurringInvoicesApi.update`
- `DELETE /recurring-invoices/{id}` — `RecurringInvoicesApi.remove`
- `POST /recurring-invoices/{id}/generate` — `RecurringInvoicesApi.generateNow`
- `GET /recurring-invoices/{id}/invoices` — `RecurringInvoicesApi.invoices`
- `POST /recurring-invoices/{id}/pause` — `RecurringInvoicesApi.pause`
- `POST /recurring-invoices/{id}/resume` — `RecurringInvoicesApi.resume`
- `POST /stock/counts` — `InventoryApi.count`
- `POST /stock/issues` — `InventoryApi.issue`
- `GET /stock/levels` — `InventoryApi.levels`
- `GET /stock/movements` — `InventoryApi.movements`
- `POST /stock/receipts` — `InventoryApi.receive`
- `GET /stock/settings` — `InventoryApi.settings`
- `PUT /stock/settings` — `InventoryApi.saveSettings`
- `POST /stock/transfers` — `InventoryApi.transfer`
- `GET /stock/valuation` — `InventoryApi.valuation`
- `GET /stock/warehouses` — `InventoryApi.warehouses`
- `POST /stock/warehouses` — `InventoryApi.saveWarehouse`
- `PUT /stock/warehouses/{id}` — `InventoryApi.saveWarehouse`
- `GET /tasks` — `ApiService.getTasks`
- `POST /tasks` — `ApiService.createTask`, `AssistantApi.createTask`
- `GET /tasks/{id}` — `ApiService.getTask`
- `PATCH /tasks/{id}` — `ApiService.updateTask`
- `DELETE /tasks/{id}` — `ApiService.deleteTask`
- `GET /tax-calendar/deadlines` — `TaxApi.deadlines`
- `PUT /tax-calendar/deadlines/{id}` — `TaxApi.updateDeadline`
- `GET /tax-calendar/profiles` — `TaxApi.profiles`
- `POST /tax-calendar/profiles` — `TaxApi.saveProfile`
- `PUT /tax-calendar/profiles/{id}` — `TaxApi.saveProfile`
- `DELETE /tax-calendar/profiles/{id}` — `TaxApi.deleteProfile`
- `GET /teams` — `ApiService.getTeams`
- `POST /teams` — `ApiService.createTeam`
- `GET /teams/{id}` — `ApiService.getTeam`
- `PATCH /teams/{id}` — `ApiService.updateTeam`
- `DELETE /teams/{id}` — `ApiService.deleteTeam`
- `GET /tickets` — `ApiService.getTickets`
- `POST /tickets` — `ApiService.createTicket`
- `GET /tickets/{id}` — `ApiService.getTicket`
- `PATCH /tickets/{id}` — `ApiService.updateTicket`
- `DELETE /tickets/{id}` — `ApiService.deleteTicket`
- `GET /tickets/{id}/comments` — `ApiService.getTicketComments`
- `POST /tickets/{id}/comments` — `ApiService.addTicketComment`
- `GET /tickets/{id}/tasks` — `ApiService.getTicketTasks`
- `POST /tickets/{id}/tasks` — `ApiService.createTicketTask`
- `GET /users` — `ApiService.getUsers`
- `POST /users` — `ApiService.createUser`
- `GET /users/directory` — `ApiService.getUserDirectory`
- `PATCH /users/me` — `ApiService.updateOwnProfile`
- `GET /users/{id}` — `ApiService.getUser`
- `PATCH /users/{id}` — `ApiService.updateUser`
- `POST /users/{id}/deactivate` — `ApiService.deactivateUser`
- `GET /whatsapp/account` — `ApiService.getWhatsAppAccount`
- `POST /whatsapp/account` — `ApiService.connectWhatsAppAccount`
- `POST /whatsapp/account/baileys/link` — `WhatsAppAccountApi.link`
- `POST /whatsapp/account/baileys/prepare` — `WhatsAppAccountApi.prepare`
- `POST /whatsapp/account/baileys/start` — `WhatsAppAccountApi.start`
- `POST /whatsapp/account/baileys/unlink` — `WhatsAppAccountApi.unlink`
- `POST /whatsapp/account/mock` — `ApiService.connectMockWhatsAppAccount`
- `GET /whatsapp/account/session` — `WhatsAppAccountApi.session`
- `GET /whatsapp/account/settings` — `WhatsAppAccountApi.settings`
- `PUT /whatsapp/account/settings` — `WhatsAppAccountApi.saveSettings`
- `GET /whatsapp/blocked` — `WhatsAppAccountApi.blocked`, `WhatsAppInboxApi.listBlocked`
- `DELETE /whatsapp/blocked/{id}` — `WhatsAppAccountApi.unblock`, `WhatsAppInboxApi.unblock`
- `GET /whatsapp/conversations` — `WhatsAppInboxApi.listConversations`
- `GET /whatsapp/conversations/by-partner/{partnerId}` — `WhatsAppInboxApi.getConversationByPartner`
- `GET /whatsapp/conversations/{id}` — `WhatsAppInboxApi.getConversation`
- `POST /whatsapp/conversations/{id}/create-lead` — `WhatsAppInboxApi.createLead`
- `POST /whatsapp/conversations/{id}/ignore` — `WhatsAppInboxApi.ignore`
- `GET /whatsapp/conversations/{id}/messages` — `WhatsAppInboxApi.listMessages`
- `POST /whatsapp/conversations/{id}/messages` — `WhatsAppInboxApi.send`
- `PUT /whatsapp/conversations/{id}/partner` — `WhatsAppInboxApi.linkPartner`
- `POST /whatsapp/conversations/{id}/read` — `WhatsAppInboxApi.markRead`
- `POST /whatsapp/messages` — `WhatsAppInboxApi.startWithPartner`
- `DELETE /whatsapp/messages/{id}` — `WhatsAppInboxApi.cancel`
- `POST /whatsapp/messages/{id}/approve` — `WhatsAppInboxApi.approve`
- `POST /whatsapp/simulate/reply` — `ApiService.simulateWhatsAppReply`
- `GET /whatsapp/stream` — `WhatsAppInboxApi.streamUrl`
- `GET /whatsapp/unread-summary` — `WhatsAppInboxApi.unreadSummary`

---

## 8. Carry-over verdict

"Outside imports" lists what each file imports from anywhere other than `src/app/services/**` and `src/app/core/**` (framework packages `@angular/*`, `rxjs` omitted). "Template/styling" means an Angular `template` / `styles` block.

**The one dependency everything shares:** `src/app/services/crm-state.service.ts` (5031 lines). It is inside `services/`, has no template, but it owns every front-end model type the stores and mappers use (`Deal`, `Invoice`, `Partner`, `Task`, `Ticket`, `Proposal`, `PurchaseOrder`, `Campaign`, `AutomationRule`, `Category`, `Brand`, …) and it imports `IDENTITY_PALETTE` from `src/app/shared/ui/identity-color`, `RelatedEntityType` from `src/app/shared/related-entity.model`, `Router`, and `src/environments/environment` (`crm-state.service.ts:1-14`). Any file marked "crm-state types" below cannot be copied without it (or without extracting its model types).

### 8.1 Core and root services

| file | template/styling | outside imports | verdict |
|---|---|---|---|
| `core/config/api-config.ts` | no | `src/environments/environment` | copy unchanged (repoint environment) |
| `core/services/base-api.service.ts` | no | none | copy unchanged |
| `core/services/auth-api.service.ts` | no | none | copy unchanged |
| `core/services/organization-api.service.ts` | no | none | copy unchanged |
| `core/services/invitation-api.service.ts` | no | none | copy unchanged |
| `core/services/native.service.ts` | no | `@capacitor/core`, dynamic `@capacitor/camera`, `@capacitor/push-notifications`; `Router`; hard-codes app routes in `pushRoute` | copy; re-check the route strings against the new router |
| `core/interceptors/auth.interceptor.ts` | no | `src/app/portal/portal-session` (+ crm-state `logout()`) | copy unchanged, with `portal-session.ts` |
| `core/i18n/http-translation-loader.ts` | no | none (needs `public/i18n/{lang}.json`) | copy unchanged |
| `services/api.service.ts` | no template; one DOM helper `downloadBlob` (`:372`) | **`src/app/shared/attachments.component`** (type `StoredFileDto`, a UI component file), `src/app/shared/partner-ledger.model` (type `PartnerLedger`); crm-state types | copy, but first move `StoredFileDto` out of the component file (it is a 6-line interface at `shared/attachments.component.ts:6-12`) |

### 8.2 `services/domains`

| file | template/styling | outside imports | verdict |
|---|---|---|---|
| `advances.service.ts` | no | none (crm-state types) | copy unchanged |
| `api-tokens.service.ts` | no | none | copy unchanged |
| `assets.service.ts` | no | none | copy unchanged |
| `assistant.service.ts` | no | none | copy unchanged |
| `automation-rules.service.ts` | no; toast strings with inline HTML | none (crm-state types, `toast.service`) | copy unchanged |
| `bank.service.ts` | no | none | copy unchanged |
| `campaigns.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged |
| `cash.service.ts` | no | none | copy unchanged |
| `categories.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged |
| `checklist.service.ts` | no | none | copy unchanged |
| `client-portal.service.ts` | no | none | copy unchanged |
| `closing.service.ts` | no | none | copy unchanged |
| `deals.service.ts` | no; toast HTML strings | none (injects `CrmStateService` at runtime) | copy unchanged |
| `delivery-notes.service.ts` | no | none (crm-state types) | copy unchanged |
| `dimensions.store.ts` | no | none (injects `CrmStateService` at runtime) | copy unchanged |
| `dimensions.ts` | no | none | copy unchanged |
| `drive.service.ts` | no | none | copy unchanged |
| `expense-reports.service.ts` | no | none | copy unchanged |
| `expenses.service.ts` | no | none | copy unchanged |
| `inbound.service.ts` | no | none | copy unchanged |
| `index.ts` | no | none | copy unchanged |
| `inventory.service.ts` | no | none | copy unchanged |
| `invoice-reminders.service.ts` | no | none | copy unchanged |
| `invoice.mapper.ts` | no | none (crm-state types) | copy unchanged |
| `invoices.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged |
| `ledger-groups.store.ts` | no | none (injects `CrmStateService`, `TranslationService`; needs i18n keys `ledger.groups.default`, `vat.code.*`, `vat.rateLabel`) | copy unchanged |
| `ledger.service.ts` | no | none | copy unchanged |
| `mission.service.ts` | no | none | copy unchanged |
| `partners.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged (4 empty stub methods) |
| `payables.service.ts` | no | none | copy unchanged |
| `payments.service.ts` | no | none | copy unchanged |
| `payroll.service.ts` | no | none | copy unchanged |
| `proposals.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged |
| `purchase-orders.service.ts` | no; toast HTML strings | none (crm-state types, toast) | copy unchanged |
| `recurring-invoices.service.ts` | no | none | copy unchanged |
| `statements.service.ts` | no | none | copy unchanged |
| `tasks.service.ts` | no; toast HTML strings | **`src/app/shared/related-entity.model`** (`EntityLink`, `isLinked`; a pure model file, 75 lines) | copy with the model file |
| `tax.service.ts` | no | none | copy unchanged |
| `tickets.service.ts` | no; toast HTML strings | **`src/app/shared/related-entity.model`** | copy with the model file |
| `vat.ts` | no | none | copy unchanged |
| `whatsapp-account.service.ts` | no | none | copy unchanged |
| `whatsapp-campaigns.service.ts` | no; toast HTML strings | none (toast) | copy unchanged |
| `whatsapp-inbox.service.ts` | no | none (toast; browser `EventSource`, `localStorage`, `crypto`) | copy unchanged |

No domain file contains an Angular template or styles, and none imports from `pages/`. The only presentation leak is that the eleven signal stores (and `WhatsAppInboxStore`) build toast messages as hard-coded English strings with `<strong>` markup, which the new toast component must render as HTML (or the strings must be changed).

### 8.3 Portal and shared/whatsapp

| file | template/styling | outside imports | verdict |
|---|---|---|---|
| `portal/portal-session.ts` | no | none | copy unchanged |
| `portal/portal-auth.service.ts` | no | `Router`; route `/portal/login` | copy unchanged |
| `portal/portal-api.service.ts` | no template; DOM helper `saveBlob` | none (uses `services/domains/checklist.service` types) | copy unchanged |
| `portal/portal.guard.ts`, `portal/portal.util.ts` | no (util returns CSS class names `badge-*`) | none | copy; re-map badge classes |
| `shared/whatsapp/wa-format.ts` | no | none | copy unchanged |
| `shared/whatsapp/wa-composer.component.ts` | **yes** | `src/app/pipes/translate.pipe`, `@angular/material/icon`, `FormsModule` | UI: rebuild in the new design, keep behaviour |
| `shared/whatsapp/wa-conversation-header.component.ts` | **yes** | `pipes/translate.pipe`, `@angular/material/icon`, `FormsModule`, `RouterLink`; injects `ApiService` | UI: rebuild; keep the partner search call |
| `shared/whatsapp/wa-conversation-list.component.ts` | **yes** | `pipes/translate.pipe`, `@angular/material/icon`, `FormsModule` | UI: rebuild |
| `shared/whatsapp/wa-thread.component.ts` | **yes** | `pipes/translate.pipe`, `@angular/material/icon`, `FormsModule` | UI: rebuild; keep the scroll logic |

### 8.4 Dependencies that must travel with the services

- `src/app/services/crm-state.service.ts` (models + session + `logout()`), which itself needs `src/app/shared/ui/identity-color`, `src/app/shared/related-entity.model`, `src/environments/environment`.
- `src/app/services/toast.service.ts` (no outside imports) and `src/app/services/translation.service.ts` (needs `core/i18n/translation-loader`, `core/i18n/language`).
- `src/app/shared/related-entity.model.ts`, `src/app/shared/partner-ledger.model.ts`, and the `StoredFileDto` interface from `src/app/shared/attachments.component.ts`.
- `src/environments/environment*.ts` and `public/i18n/*.json`.
- npm: `@capacitor/core`, `@capacitor/camera`, `@capacitor/push-notifications` (native service only).

### 8.5 Oddities to decide on during the port

1. **Duplicate wrappers for the same endpoint** (17 endpoints have two callers, see the index): organization (`OrganizationApiService` vs `ApiService`), `/auth/me`, products (`ApiService` vs `InventoryApi`, with two different product models), `/whatsapp/blocked` (two Api classes), `/files` upload, `/invoices/reminders`, `/tasks`.
2. **Mixed pagination contracts**: `PageResponse` with snake_case counters (`api.service.ts:17`), camelCase `totalElements` (`inventory.service.ts:79`), both accepted defensively (`expense-reports.service.ts:160`, `inbound.service.ts:129`, `statements.service.ts:144`), and cursor pages `{items, nextCursor}` for WhatsApp.
3. **Lists truncated to the backend's default page**: `ApiService` list methods for users, teams, groups, messages, meetings, proposals, proposal templates, tasks, tickets, purchase orders, campaigns, automation rules, notifications send no `size`; partners / deals / invoices only when the caller passes params.
4. **PATCH is a full replace** on deals, campaigns, tasks, tickets, invoices: stores always send the merged full record (`deals.service.ts:73-83`, `campaigns.service.ts:57-68`, `tasks.service.ts:117-122`, `tickets.service.ts:71-98`, `invoice.mapper.ts:122-127`).
5. **Mixed update verbs**: PATCH in `ApiService`, `InventoryApi.saveProduct`, `RecurringInvoicesApi.update`, `PayablesApi.schedulePayment`; PUT everywhere else.
6. **Mixed wire casing**: snake_case for auth, invitations, organization create, brands, business types, deal activities; camelCase elsewhere.
7. **Access token in the query string** for both SSE streams (`whatsapp-inbox.service.ts:149`, `pages/groups.component.ts:676`).
8. **`DELETE /devices` carries a JSON body** (`native.service.ts:113`).
9. **Undo is local only** on every store delete toast: the row reappears in the UI but stays deleted on the server.
10. **Empty-list guard**: `load()` in automation rules, campaigns, proposals, purchase orders, tasks, tickets ignores an empty response, so a list emptied on the server keeps showing stale rows until reload.
11. **Two `VatRegime` types** with different values (`closing.service.ts:9` vs `tax.service.ts:5`); two rate conventions (fraction 0.2 on products, recurring lines and disbursements; percentage 20 in posting setup and `vat.ts`).
12. **Hard-coded 20 % VAT** fallback for purchase-order amounts (`api.service.ts:107`).
13. `WhatsAppCampaignsService.readError` reads `error.message`, which the RFC 7807 error body does not have (`whatsapp-campaigns.service.ts:224-227`).
14. `wa-conversation-header` sends `q` to `GET /partners`, which the `ApiService` comment says is not supported (`shared/whatsapp/wa-conversation-header.component.ts:158` vs `services/api.service.ts:395-397`). Not verified against the backend.
15. Unused in the audited scope: `API_CONFIG.endpoints.users/partners/deals/proposals/invoices/tickets/tasks` (`api-config.ts:30-68`). Whether individual `ApiService` methods are unused was not checked (callers live in `crm-state.service.ts` and pages, outside this audit).

---

## 9. Spec files

Test runner: Vitest (`import { describe, it, expect, vi } from 'vitest'`), with Angular `TestBed` where needed.

### In scope

| file | covers |
|---|---|
| `src/app/services/domains/invoice.mapper.spec.ts` (24 lines, 3 tests) | `invoiceFromApi` / `invoiceToApi` / `remainingAmount`: a `PARTIALLY_PAID` invoice past due shows as `Overdue` with the remaining amount; not yet due shows as `Pending`; saving it unchanged sends `PARTIALLY_PAID` back, changing it to `Paid` sends `PAID` |
| `src/app/services/domains/statements.service.spec.ts` (45 lines, 6 tests) | pure helpers only: `rubricRange`, `fiscalYearRange` (calendar, July start, explicit ledger year), `fiscalYearOf`, `yearChoices`, `agingBucket` boundaries, `plainAmount` formatting. No HTTP test |
| `src/app/services/domains/whatsapp-inbox.service.spec.ts` (152 lines, 6 tests) | `WhatsAppInboxStore` with a fake `EventSource` and a mocked `WhatsAppInboxApi`: stream opens with the current token and loads the badge; a burst of hints collapses into one thread refetch; hints for other conversations refresh only the list; `CONVERSATION_REMOVED` drops and deselects; reconnect happens only after an authenticated call and uses the fresh token; thread stays ordered and hides `CANCELLED` |
| `src/app/portal/portal-auth.service.spec.ts` (117 lines, 7 tests) | `PortalAuthService` through `HttpTestingController` with the real `AuthInterceptor`: session stored under portal keys without touching the staff token and without `Authorization`; firm-choice response then login with `organizationId`; accept invitation; logout clears and navigates. Plus `portalGuard` / `portalGuestGuard` |
| `src/app/core/interceptors/auth.interceptor.spec.ts` (173 lines, 9 tests) | one refresh for concurrent 401s then both retried; reuse of a token another tab refreshed; Web Lock `bento-auth-refresh`; rate-limited refresh (429) keeps the session; rejected refresh logs out; no logout when another tab stored a newer refresh token; portal calls carry the portal token, portal sign-in carries none, portal 401 expires only the portal session |

### Adjacent (outside the strict scope, listed because they exercise in-scope code)

| file | covers |
|---|---|
| `src/app/portal/portal.util.spec.ts` (52 lines, 6 tests) | `needsFile`, `itemBadge`, `checklistProgress`, `contentTypeFromName`, and `pushRoute` / `pushPlatform` from `core/services/native.service.ts` |
| `src/app/services/crm-state.service.spec.ts` (126 lines, 3 tests) | the client-side workflow automation engine in `CrmStateService` (condition match, OR groups, `stopOnMatch`) |

Not covered by any spec: `BaseApiService` (retry / 429 / error mapping), `ApiService` and its enum mappers, every `*Api` wrapper, every signal store except the WhatsApp inbox, `dimensions.ts`, `vat.ts`, `expense-reports` normalisers, `closing` / `payroll` date helpers. Other specs in the repo (`app.spec.ts`, `core/guards/authority.guard.spec.ts`, `shared/bank.util.spec.ts`, `shared/csv.util.spec.ts`, `shared/documents.util.spec.ts`, `shared/ledger.util.spec.ts`, `shared/practice.util.spec.ts`, `shared/whatsapp-campaign-modal.component.spec.ts`) are outside this audit and were not read.
