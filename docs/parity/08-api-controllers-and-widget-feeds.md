# 08 — bento-api: controller index and dashboard widget feeds

Audit of `bento-api` (Spring Boot 3.5 / Java 21), branch `claude/phase5`, working tree as checked out on 2026-12-04. Read-only audit: nothing was built, run or modified. All `path:line` citations are relative to the bento-api root.

Reading notes that apply to every table below:

- Every path is served under the servlet context path `/api/v1` (config key `server.servlet.context-path` in `src/main/resources/application.yml:96`). Paths in the tables are written without that prefix, exactly as the controllers declare them.
- "Authority" is the `@PreAuthorize` expression, simplified (`hasAuthority('X')` is written `X`). "authenticated (no authority)" means the endpoint has no method-level check and is only covered by `.anyRequest().authenticated()` in the security config.
- "Line" is the line of the mapping annotation in the controller file named in the section header.
- "Purpose" is the controller's own `@Operation(summary)` where one exists; where the controller has none, it is derived from the handler method name and path (format `Method name: resource`).
- Request column: the `@RequestBody` type, then query parameters and `Pageable` in parentheses.

## Part 1 — Controller index

### 1.0 Public endpoints (permitAll)

`src/main/java/com/bento/crm/common/config/SecurityConfig.java:52-109` — the filter chain is stateless, CSRF disabled, `@EnableMethodSecurity(prePostEnabled = true)`. The `permitAll` matchers (each is registered twice, bare and with the `/api/v1` prefix):

| Matcher | Line | What it opens |
|---|---|---|
| dispatcher types `ASYNC`, `ERROR` | 58 | Re-dispatches of already-authorized requests (SSE completion, error pages) |
| `OPTIONS /**` | 59 | CORS preflight |
| `POST /organizations` and `/organizations` (any verb, exact path) | 62-65 | Organization signup |
| `/auth/**` | 67-68 | Login, refresh, logout, me |
| `/public/invitations/**` | 70-71 | Invitation preview and acceptance |
| `/public/pay/**` | 73-74 | Pay-by-link pages (link token is the credential) |
| `/public/files/**` | 76-77 | Shared drive files (expiring link token) |
| `/public/inbound/**` | 79-80 | Inbound email webhook (shared secret in the path) |
| `/portal/auth/**` | 82-83 | Client portal sign-in, acceptance, password reset |
| `/files/public/**` | 85-86 | Public file viewing (logos) |
| `/actuator/**` | 88-89 | Health and metrics |
| `/swagger`, `/swagger-ui/**`, `/swagger-ui.html`, `/openapi/**`, `/v3/api-docs/**` | 91-100 | API documentation |
| `/webhooks/**` | 102-103 | WhatsApp (Meta), Baileys and Stripe webhooks, each verified in its controller |

Everything else: `.anyRequest().authenticated()` (line 105).

Two caveats on the "PUBLIC" flag in the tables:

- `/auth/logout` and `/auth/me` fall under `/auth/**` and so are permitAll at the filter level, but `GET /auth/me` reads the caller from the security context and is only meaningful with a bearer token.
- `GET /organizations/me` and `PATCH /organizations/me` are not matched by the exact-path `/organizations` matcher and need a session.

### 1.1 Totals

Totals: **62 controllers, 484 endpoints** (DELETE 55, GET 196, PATCH 25, POST 167, PUT 41). 23 are public (permitAll); 22 require only a valid session (no specific authority); the remaining 439 carry an authority check.

| Controller | Base path | Endpoints |
|---|---|---|
| ApiTokenController | `/api-tokens` | 4 |
| AssistantController | `/assistant` | 2 |
| AuthController | `/auth` | 4 |
| AutomationRuleController | `/automation-rules` | 7 |
| BankController | `/bank` | 26 |
| BrandController | `/brands` | 7 |
| BusinessTypeController | `/business-types` | 7 |
| CampaignController | `/campaigns` | 7 |
| WhatsAppCampaignController | `/campaigns` | 7 |
| CategoryController | `/categories` | 4 |
| ChecklistController | `(per method)` | 12 |
| DealActivityController | `/deals/{dealId}/activities` | 4 |
| DealController | `/deals` | 7 |
| DeliveryNoteController | `(per method)` | 9 |
| DriveController | `/drive` | 13 |
| PublicFileController | `(per method)` | 2 |
| ExpenseController | `/expenses` | 5 |
| ExpenseReportController | `/expense-reports` | 13 |
| FileController | `/files` | 5 |
| GroupController | `/groups` | 10 |
| TeamController | `/teams` | 5 |
| UserController | `/users` | 7 |
| InboundController | `/inbound` | 11 |
| InboundEmailWebhookController | `/public/inbound` | 1 |
| InvitationController | `/invitations` | 7 |
| PublicInvitationController | `/public/invitations` | 2 |
| InvoiceController | `/invoices` | 15 |
| InvoiceReminderController | `/invoice-reminders` | 4 |
| InvoiceTemplateController | `/invoice-template` | 4 |
| RecurringInvoiceController | `/recurring-invoices` | 9 |
| CashController | `/cash` | 4 |
| FixedAssetController | `/assets` | 10 |
| LedgerClosingController | `/ledger` | 15 |
| LedgerController | `/ledger` | 36 |
| LedgerStatementsController | `/ledger` | 9 |
| MissionController | `(per method)` | 15 |
| NotificationController | `/notifications` | 4 |
| OrganizationController | `/organizations` | 4 |
| CustomerCardController | `/partners/{partnerId}/customer-card` | 2 |
| LeadSubResourceController | `/partners/{partnerId}` | 9 |
| PartnerController | `/partners` | 12 |
| PartnerLedgerController | `/partners/{partnerId}/ledger` | 1 |
| PaymentController | `/payments` | 11 |
| PaymentLinkController | `(per method)` | 5 |
| PublicPayController | `(per method)` | 5 |
| ClientPortalController | `/client-portal` | 4 |
| PortalAuthController | `/portal/auth` | 4 |
| PortalController | `/portal` | 11 |
| ProductController | `/products` | 7 |
| ProposalController | `/proposals` | 8 |
| ProposalTemplateController | `/proposal-templates` | 5 |
| PurchaseOrderController | `/purchase-orders` | 8 |
| PushController | `/devices` | 3 |
| StockController | `/stock` | 12 |
| TaskController | `/tasks` | 7 |
| TaxCalendarController | `/tax-calendar` | 6 |
| TicketController | `/tickets` | 11 |
| BaileysWebhookController | `/webhooks/baileys` | 1 |
| WaAccountController | `/whatsapp/account` | 13 |
| WaInboxController | `/whatsapp` | 18 |
| WhatsAppSimulationController | `/whatsapp/simulate` | 2 |
| WhatsAppWebhookController | `/webhooks/whatsapp` | 2 |

### ApiTokenController

`src/main/java/com/bento/crm/apitoken/controller/ApiTokenController.java:29` — base `@RequestMapping`: `/api-tokens` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/api-tokens` | API_TOKENS_MANAGE | (query: all) | `List<ApiTokenService.TokenView>` | My tokens (admins: ?all=true for the whole organization) | 36 |
| POST | `/api-tokens` | API_TOKENS_MANAGE | `CreateRequest` | `ApiTokenService.CreatedToken` | Create a token; the response is the only time the token is shown | 44 |
| DELETE | `/api-tokens/{id}` | API_TOKENS_MANAGE | - | `ApiTokenService.TokenView` | Revoke a token immediately | 53 |
| GET | `/api-tokens/me` | authenticated (no authority) | - | `Map<String, Object>` | Check which token you are using and what it may do | 62 |

### AssistantController

`src/main/java/com/bento/crm/assistant/AssistantController.java:19` — base `@RequestMapping`: `/assistant` — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/assistant/status` | authenticated (no authority) | - | `Map<String, Object>` | Status: read assistant status | 26 |
| POST | `/assistant/chat` | authenticated (no authority) | `ChatRequest` | `AssistantService.ChatResponse` | Chat: assistant chat | 32 |

### AuthController

`src/main/java/com/bento/crm/auth/controller/AuthController.java:27` — base `@RequestMapping`: `/auth` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/auth/login` | **PUBLIC (permitAll)** | `LoginRequest` | `LoginResponse` | Login with email and password | 33 |
| POST | `/auth/refresh` | **PUBLIC (permitAll)** | `RefreshTokenRequest` | `LoginResponse` | Refresh access token | 43 |
| POST | `/auth/logout` | **PUBLIC (permitAll)** | - | - | Logout | 61 |
| GET | `/auth/me` | **PUBLIC (permitAll)** | - | `UserResponseDto` | Get current user info | 95 |

### AutomationRuleController

`src/main/java/com/bento/crm/automation/controller/AutomationRuleController.java:23` — base `@RequestMapping`: `/automation-rules` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/automation-rules` | AUTOMATION_RULES_CREATE | `CreateAutomationRuleRequest` | `AutomationRuleResponse` | Create automation rule | 31 |
| GET | `/automation-rules/{id}` | AUTOMATION_RULES_READ | - | `AutomationRule` | Get automation rule by ID | 39 |
| GET | `/automation-rules` | AUTOMATION_RULES_READ | (Pageable) | `PageResponse<AutomationRule>` | List automation rules | 47 |
| PATCH | `/automation-rules/{id}` | AUTOMATION_RULES_WRITE | `CreateAutomationRuleRequest` | `AutomationRule` | Update automation rule | 55 |
| DELETE | `/automation-rules/{id}` | AUTOMATION_RULES_DELETE | - | - | Delete automation rule | 63 |
| POST | `/automation-rules/{id}/restore` | AUTOMATION_RULES_DELETE | - | `AutomationRule` | Restore automation rule | 71 |
| GET | `/automation-rules/deleted` | AUTOMATION_RULES_DELETE | (Pageable) | `PageResponse<AutomationRule>` | List deleted automation rules | 78 |

### BankController

`src/main/java/com/bento/crm/bank/controller/BankController.java:29` — base `@RequestMapping`: `/bank` — 26 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/bank/journal` | PAYMENTS_READ | (query: bankAccountId, status, from, to, page, size) | `BankDtos.JournalPage` | Journal: read bank journal | 40 |
| POST | `/bank/journal/validate` | PAYMENTS_WRITE | `BankDtos.ValidateRequest` | `BankDtos.ValidateResult` | Validate: journal validate | 52 |
| POST | `/bank/journal/{transactionId}/unvalidate` | PAYMENTS_WRITE | - | `BankDtos.JournalLine` | Unvalidate: journal unvalidate | 58 |
| GET | `/bank/dashboard` | PAYMENTS_READ | - | `BankDtos.Dashboard` | Dashboard: read bank dashboard | 64 |
| GET | `/bank/categories` | PAYMENTS_READ | - | `List<String>` | Categories: read bank categories | 70 |
| GET | `/bank/accounts` | PAYMENTS_READ | - | `List<BankDtos.Account>` | Accounts: read bank accounts | 76 |
| GET | `/bank/accounts/{id}` | PAYMENTS_READ | - | `BankDtos.Account` | Account: read bank accounts by id | 82 |
| POST | `/bank/accounts` | PAYMENTS_WRITE | `BankDtos.AccountRequest` | `BankDtos.Account` | Create: bank accounts | 88 |
| PUT | `/bank/accounts/{id}` | PAYMENTS_WRITE | `BankDtos.AccountRequest` | `BankDtos.Account` | Update: update bank accounts | 95 |
| DELETE | `/bank/accounts/{id}` | PAYMENTS_WRITE | - | - | Delete: delete/cancel bank accounts | 101 |
| POST | `/bank/accounts/{id}/statements` | PAYMENTS_WRITE | multipart/form-data | `BankDtos.ImportResult` | Upload: accounts statements | 108 |
| POST | `/bank/statements/from-document/{documentId}` | PAYMENTS_WRITE | (query: accountId) | `BankDtos.ImportResult` | Import document: statements from document | 115 |
| GET | `/bank/statements` | PAYMENTS_READ | (query: accountId) | `List<BankDtos.Import>` | Imports: read bank statements | 121 |
| DELETE | `/bank/statements/{id}` | PAYMENTS_WRITE | - | - | Delete import: delete/cancel bank statements | 127 |
| GET | `/bank/transactions` | PAYMENTS_READ | (query: accountId, status, category, q, from, to, direction, page, size) | `PageResponse<BankDtos.Transaction>` | Transactions: read bank transactions | 134 |
| GET | `/bank/transactions/{id}` | PAYMENTS_READ | - | `BankDtos.Transaction` | Transaction: read bank transactions by id | 150 |
| GET | `/bank/transactions/{id}/candidates` | PAYMENTS_READ | (query: q) | `List<BankDtos.Candidate>` | Candidates: read transactions candidates | 156 |
| POST | `/bank/transactions/{id}/match` | PAYMENTS_WRITE | `BankDtos.MatchRequest` | `BankDtos.Transaction` | Match: transactions match | 162 |
| POST | `/bank/transactions/{id}/unmatch` | PAYMENTS_WRITE | - | `BankDtos.Transaction` | Unmatch: transactions unmatch | 168 |
| POST | `/bank/transactions/{id}/ignore` | PAYMENTS_WRITE | - | `BankDtos.Transaction` | Ignore: transactions ignore | 174 |
| POST | `/bank/transactions/{id}/restore` | PAYMENTS_WRITE | - | `BankDtos.Transaction` | Restore: transactions restore | 180 |
| PUT | `/bank/transactions/{id}/category` | PAYMENTS_WRITE | `BankDtos.CategoryRequest` | `BankDtos.Transaction` | Category: update transactions category | 186 |
| POST | `/bank/transactions/categorize` | PAYMENTS_WRITE | - | `Map<String, Integer>` | Categorize: transactions categorize | 192 |
| GET | `/bank/rules` | PAYMENTS_READ | - | `List<BankDtos.Rule>` | Rules: read bank rules | 198 |
| POST | `/bank/rules` | PAYMENTS_WRITE | `BankDtos.RuleRequest` | `BankDtos.Rule` | Create rule: bank rules | 204 |
| DELETE | `/bank/rules/{id}` | PAYMENTS_WRITE | - | - | Delete rule: delete/cancel bank rules | 211 |

### BrandController

`src/main/java/com/bento/crm/brand/controller/BrandController.java:26` — base `@RequestMapping`: `/brands` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/brands` | PARTNERS_WRITE | `CreateBrandRequest` | `BrandResponse` | Create brand | 30 |
| GET | `/brands/{id}` | PARTNERS_READ | - | `BrandResponse` | Get brand | 38 |
| GET | `/brands` | PARTNERS_READ | (Pageable) | `PageResponse<BrandResponse>` | List brands | 45 |
| PATCH | `/brands/{id}` | PARTNERS_WRITE | `CreateBrandRequest` | `BrandResponse` | Update brand | 53 |
| DELETE | `/brands/{id}` | PARTNERS_DELETE | - | - | Delete brand | 60 |
| POST | `/brands/{id}/restore` | PARTNERS_DELETE | - | `BrandResponse` | Restore brand | 68 |
| GET | `/brands/deleted` | PARTNERS_DELETE | (Pageable) | `PageResponse<BrandResponse>` | List deleted brands | 75 |

### BusinessTypeController

`src/main/java/com/bento/crm/businesstype/controller/BusinessTypeController.java:25` — base `@RequestMapping`: `/business-types` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/business-types` | PARTNERS_WRITE | `CreateBusinessTypeRequest` | `BusinessTypeResponse` | Create business type | 29 |
| GET | `/business-types/{id}` | PARTNERS_READ | - | `BusinessTypeResponse` | Get business type | 37 |
| GET | `/business-types` | PARTNERS_READ | (Pageable) | `PageResponse<BusinessTypeResponse>` | List business types | 44 |
| PATCH | `/business-types/{id}` | PARTNERS_WRITE | `CreateBusinessTypeRequest` | `BusinessTypeResponse` | Update business type | 52 |
| DELETE | `/business-types/{id}` | PARTNERS_DELETE | - | - | Delete business type | 59 |
| POST | `/business-types/{id}/restore` | PARTNERS_DELETE | - | `BusinessTypeResponse` | Restore business type | 67 |
| GET | `/business-types/deleted` | PARTNERS_DELETE | (Pageable) | `PageResponse<BusinessTypeResponse>` | List deleted business types | 74 |

### CampaignController

`src/main/java/com/bento/crm/campaign/controller/CampaignController.java:23` — base `@RequestMapping`: `/campaigns` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/campaigns` | CAMPAIGNS_CREATE | `CreateCampaignRequest` | `CampaignResponse` | Create campaign | 31 |
| GET | `/campaigns/{id}` | CAMPAIGNS_READ | - | `CampaignResponse` | Get campaign by ID | 39 |
| GET | `/campaigns` | CAMPAIGNS_READ | (Pageable) | `PageResponse<CampaignResponse>` | List campaigns | 47 |
| PATCH | `/campaigns/{id}` | CAMPAIGNS_WRITE | `CreateCampaignRequest` | `CampaignResponse` | Update campaign | 56 |
| DELETE | `/campaigns/{id}` | CAMPAIGNS_DELETE | - | - | Delete campaign | 64 |
| POST | `/campaigns/{id}/restore` | CAMPAIGNS_DELETE | - | `CampaignResponse` | Restore campaign | 72 |
| GET | `/campaigns/deleted` | CAMPAIGNS_DELETE | (Pageable) | `PageResponse<CampaignResponse>` | List deleted campaigns | 79 |

### WhatsAppCampaignController

`src/main/java/com/bento/crm/campaign/controller/WhatsAppCampaignController.java:35` — base `@RequestMapping`: `/campaigns` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/campaigns/whatsapp` | CAMPAIGNS_CREATE | `WhatsAppCampaignRequest` | `CampaignResponse` | Create a WhatsApp campaign for the selected contacts | 41 |
| POST | `/campaigns/{id}/launch` | CAMPAIGNS_WRITE | - | `CampaignResponse` | Send the campaign to every pending recipient | 54 |
| POST | `/campaigns/{id}/recipients` | CAMPAIGNS_WRITE | `Map<String, List<UUID>>` | `List<CampaignRecipientResponse>` | Add contacts to a campaign's audience | 62 |
| DELETE | `/campaigns/{id}/recipients/{recipientId}` | CAMPAIGNS_WRITE | - | - | Remove one contact from a campaign's audience | 75 |
| GET | `/campaigns/{id}/recipients` | CAMPAIGNS_READ | - | `List<CampaignRecipientResponse>` | A campaign's audience, with delivery and reply status where the channel tracks it | 83 |
| GET | `/campaigns/{id}/stats` | CAMPAIGNS_READ | - | `CampaignStatsResponse` | Live campaign counters | 91 |
| POST | `/campaigns/{id}/cancel-followups` | CAMPAIGNS_WRITE | - | `Map<String, Integer>` | Cancel all pending relances for this campaign | 103 |

### CategoryController

`src/main/java/com/bento/crm/category/controller/CategoryController.java:24` — base `@RequestMapping`: `/categories` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/categories` | (TICKETS_READ or TASKS_READ) | - | `List<CategoryResponse>` | List categories | 28 |
| POST | `/categories` | (TICKETS_WRITE or TASKS_WRITE) | `CategoryRequest` | `CategoryResponse` | Create category | 39 |
| PATCH | `/categories/{id}` | (TICKETS_WRITE or TASKS_WRITE) | `CategoryRequest` | `CategoryResponse` | Update category | 47 |
| DELETE | `/categories/{id}` | (TICKETS_DELETE or TASKS_DELETE) | - | - | Delete category | 56 |

### ChecklistController

`src/main/java/com/bento/crm/checklist/controller/ChecklistController.java:23` — base `@RequestMapping`: _none (paths declared per method)_ — 12 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/document-requests/templates` | PARTNERS_READ | - | `List<ChecklistDtos.Template>` | Templates: read document requests templates | 31 |
| GET | `/document-requests` | PARTNERS_READ | (query: partnerId, status) | `List<ChecklistDtos.Summary>` | List: read document requests | 37 |
| GET | `/document-requests/{id}` | PARTNERS_READ | - | `ChecklistDtos.Detail` | Get: read document requests by id | 44 |
| POST | `/document-requests` | PARTNERS_WRITE | `ChecklistDtos.CreateRequest` | `ChecklistDtos.Detail` | Create: document requests | 50 |
| PUT | `/document-requests/{id}` | PARTNERS_WRITE | `ChecklistDtos.UpdateRequest` | `ChecklistDtos.Detail` | Update: update document requests | 57 |
| DELETE | `/document-requests/{id}` | PARTNERS_WRITE | - | - | Delete: delete/cancel document requests | 63 |
| POST | `/document-requests/{id}/remind` | PARTNERS_WRITE | - | `ChecklistDtos.RemindResult` | Remind: document requests remind | 70 |
| POST | `/document-requests/{id}/items` | PARTNERS_WRITE | `ChecklistDtos.ItemRequest` | `ChecklistDtos.Detail` | Add item: document requests items | 76 |
| PUT | `/document-request-items/{id}` | PARTNERS_WRITE | `ChecklistDtos.ItemRequest` | `ChecklistDtos.Detail` | Update item: update document request items | 83 |
| DELETE | `/document-request-items/{id}` | PARTNERS_WRITE | - | `ChecklistDtos.Detail` | Delete item: delete/cancel document request items | 89 |
| POST | `/document-request-items/{id}/review` | PARTNERS_WRITE | `ChecklistDtos.Review` | `ChecklistDtos.Detail` | Review: document request items review | 95 |
| POST | `/document-request-items/{id}/file` | authenticated (no authority) | multipart/form-data | `ChecklistDtos.Detail` | Upload: document request items file | 101 |

### DealActivityController

`src/main/java/com/bento/crm/deal/controller/DealActivityController.java:22` — base `@RequestMapping`: `/deals/{dealId}/activities` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/deals/{dealId}/activities` | DEAL_ACTIVITIES_CREATE | `CreateDealActivityRequest` | `DealActivityResponse` | Log deal activity | 26 |
| GET | `/deals/{dealId}/activities` | DEAL_ACTIVITIES_READ | - | `List<DealActivityResponse>` | List deal activities | 33 |
| PATCH | `/deals/{dealId}/activities/{activityId}` | DEAL_ACTIVITIES_WRITE | `CreateDealActivityRequest` | `DealActivityResponse` | Update deal activity | 40 |
| DELETE | `/deals/{dealId}/activities/{activityId}` | DEAL_ACTIVITIES_DELETE | - | - | Delete deal activity | 47 |

### DealController

`src/main/java/com/bento/crm/deal/controller/DealController.java:23` — base `@RequestMapping`: `/deals` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/deals` | DEALS_CREATE | `CreateDealRequest` | `DealResponse` | Create deal | 63 |
| GET | `/deals/{id}` | DEALS_READ | - | `DealResponse` | Get deal by ID | 71 |
| GET | `/deals` | DEALS_READ | (query: q, stage, partnerId, salesPersonUserId; Pageable) | `PageResponse<DealResponse>` | List deals | 79 |
| PATCH | `/deals/{id}` | DEALS_WRITE | `CreateDealRequest` | `DealResponse` | Update deal | 94 |
| DELETE | `/deals/{id}` | DEALS_DELETE | - | - | Delete deal | 102 |
| POST | `/deals/{id}/restore` | DEALS_DELETE | - | `DealResponse` | Restore deal | 110 |
| GET | `/deals/deleted` | DEALS_DELETE | (Pageable) | `PageResponse<DealResponse>` | List deleted deals | 117 |

### DeliveryNoteController

`src/main/java/com/bento/crm/delivery/controller/DeliveryNoteController.java:27` — base `@RequestMapping`: _none (paths declared per method)_ — 9 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/delivery-notes` | INVOICES_READ | (query: partnerId, dealId, missionId, status, page, size) | `PageResponse<DeliveryNoteDtos.DeliveryNote>` | List: read delivery notes | 35 |
| GET | `/delivery-notes/{id}` | INVOICES_READ | - | `DeliveryNoteDtos.DeliveryNote` | Get: read delivery notes by id | 46 |
| POST | `/delivery-notes` | INVOICES_CREATE | `DeliveryNoteDtos.DeliveryNoteRequest` | `DeliveryNoteDtos.DeliveryNote` | Create: delivery notes | 52 |
| PUT | `/delivery-notes/{id}` | INVOICES_CREATE | `DeliveryNoteDtos.DeliveryNoteRequest` | `DeliveryNoteDtos.DeliveryNote` | Update: update delivery notes | 59 |
| DELETE | `/delivery-notes/{id}` | INVOICES_CREATE | - | - | Delete: delete/cancel delivery notes | 65 |
| POST | `/deals/{id}/delivery-note` | INVOICES_CREATE | - | `DeliveryNoteDtos.DeliveryNote` | Create from deal: deals delivery note | 72 |
| POST | `/delivery-notes/{id}/deliver` | INVOICES_CREATE | `DeliveryNoteDtos.DeliverRequest` | `DeliveryNoteDtos.DeliveryNote` | Deliver: delivery notes deliver | 79 |
| POST | `/delivery-notes/{id}/invoice` | INVOICES_CREATE | - | `InvoiceResponse` | Invoice: delivery notes invoice | 87 |
| GET | `/delivery-notes/{id}/pdf` | INVOICES_READ | - | `byte[]` | Pdf: read delivery notes pdf | 101 |

### DriveController

`src/main/java/com/bento/crm/drive/controller/DriveController.java:30` — base `@RequestMapping`: `/drive` — 13 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/drive` | FILES_READ | (query: folderId, q, tag, partnerId, page, size) | `Listing` | List: read drive | 34 |
| GET | `/drive/folders` | FILES_READ | - | `List<FolderResponse>` | Folders: read drive folders | 42 |
| GET | `/drive/tags` | FILES_READ | - | `List<String>` | Tags: read drive tags | 48 |
| POST | `/drive/folders` | FILES_WRITE | `FolderRequest` | `FolderResponse` | Create folder: drive folders | 54 |
| PUT | `/drive/folders/{id}` | FILES_WRITE | `FolderRequest` | `FolderResponse` | Update folder: update drive folders | 61 |
| DELETE | `/drive/folders/{id}` | FILES_WRITE | - | - | Delete folder: delete/cancel drive folders | 67 |
| POST | `/drive/files` | FILES_WRITE | multipart/form-data (query: folderId, tags, partnerId, description) | `FileResponse` | Upload: drive files | 74 |
| PUT | `/drive/files/{id}` | FILES_WRITE | `FileUpdateRequest` | `FileResponse` | Update file: update drive files | 83 |
| DELETE | `/drive/files/{id}` | FILES_WRITE | - | - | Delete file: delete/cancel drive files | 89 |
| GET | `/drive/files/{id}/content` | FILES_READ | (query: download) | `Resource` | Content: read files content | 97 |
| GET | `/drive/files/{id}/shares` | FILES_READ | - | `List<ShareResponse>` | Shares: read files shares | 104 |
| POST | `/drive/files/{id}/shares` | FILES_WRITE | `ShareRequest` | `ShareResponse` | Share: files shares | 110 |
| DELETE | `/drive/shares/{linkId}` | FILES_WRITE | - | - | Revoke: delete/cancel drive shares | 117 |

### PublicFileController

`src/main/java/com/bento/crm/drive/controller/PublicFileController.java:20` — base `@RequestMapping`: _none (paths declared per method)_ — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/public/files/{token}` | **PUBLIC (permitAll)** | - | `PublicFile` | Info: read public files by id | 24 |
| GET | `/public/files/{token}/download` | **PUBLIC (permitAll)** | - | `Resource` | Download: read files download | 29 |

### ExpenseController

`src/main/java/com/bento/crm/expense/controller/ExpenseController.java:23` — base `@RequestMapping`: `/expenses` — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/expenses` | PAYMENTS_READ | (query: from, to, category; Pageable) | `PageResponse<ExpenseResponse>` | List: read expenses | 27 |
| GET | `/expenses/summary` | PAYMENTS_READ | (query: from, to) | `Summary` | Summary: read expenses summary | 42 |
| POST | `/expenses` | PAYMENTS_CREATE | `ExpenseRequest` | `ExpenseResponse` | Create: expenses | 49 |
| PUT | `/expenses/{id}` | PAYMENTS_WRITE | `ExpenseRequest` | `ExpenseResponse` | Update: update expenses | 56 |
| DELETE | `/expenses/{id}` | PAYMENTS_DELETE | - | - | Delete: delete/cancel expenses | 63 |

### ExpenseReportController

`src/main/java/com/bento/crm/expense/controller/ExpenseReportController.java:25` — base `@RequestMapping`: `/expense-reports` — 13 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/expense-reports` | PAYMENTS_READ | (query: status, employee, from, to, page, size) | `PageResponse<ExpenseReportResponse>` | List: read expense reports | 33 |
| GET | `/expense-reports/{id}` | PAYMENTS_READ | - | `ExpenseReportResponse` | Get: read expense reports by id | 43 |
| POST | `/expense-reports` | PAYMENTS_CREATE | `ExpenseReportRequest` | `ExpenseReportResponse` | Create: expense reports | 49 |
| PUT | `/expense-reports/{id}` | PAYMENTS_CREATE | `ExpenseReportRequest` | `ExpenseReportResponse` | Update: update expense reports | 56 |
| DELETE | `/expense-reports/{id}` | PAYMENTS_CREATE | - | - | Delete: delete/cancel expense reports | 62 |
| POST | `/expense-reports/{id}/lines` | PAYMENTS_CREATE | `LineRequest` | `ExpenseReportResponse` | Add line: expense reports lines | 69 |
| PUT | `/expense-reports/{id}/lines/{expenseId}` | PAYMENTS_CREATE | `LineRequest` | `ExpenseReportResponse` | Update line: update expense reports lines | 76 |
| DELETE | `/expense-reports/{id}/lines/{expenseId}` | PAYMENTS_CREATE | - | `ExpenseReportResponse` | Delete line: delete/cancel expense reports lines | 83 |
| POST | `/expense-reports/{id}/post` | PAYMENTS_CREATE | - | `ExpenseReportResponse` | Post: expense reports post | 89 |
| POST | `/expense-reports/{id}/unpost` | PAYMENTS_CREATE | - | `ExpenseReportResponse` | Unpost: expense reports unpost | 95 |
| POST | `/expense-reports/{id}/reimburse` | PAYMENTS_CREATE | `ReimburseRequest` | `ExpenseReportResponse` | Reimburse: expense reports reimburse | 101 |
| POST | `/expense-reports/{id}/cancel` | PAYMENTS_CREATE | - | `ExpenseReportResponse` | Cancel: expense reports cancel | 107 |
| GET | `/expense-reports/{id}/pdf` | PAYMENTS_READ | - | `byte[]` | Pdf: read expense reports pdf | 113 |

### FileController

`src/main/java/com/bento/crm/file/controller/FileController.java:27` — base `@RequestMapping`: `/files` — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/files` | FILES_WRITE | multipart/form-data (query: ownerEntityType, ownerEntityId) | `StoredFileResponse` | Upload file | 32 |
| GET | `/files` | FILES_READ | (query: ownerEntityType, ownerEntityId) | `List<StoredFileResponse>` | List files for owner | 43 |
| GET | `/files/{id}` | FILES_READ | - | `Resource` | Download file | 56 |
| DELETE | `/files/{id}` | FILES_WRITE | - | - | Delete file | 101 |
| GET | `/files/public/{id}` | **PUBLIC (permitAll)** | - | `Resource` | View public file inline | 112 |

### GroupController

`src/main/java/com/bento/crm/identity/controller/GroupController.java:29` — base `@RequestMapping`: `/groups` — 10 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/groups` | GROUPS_CREATE | `CreateTeamRequest` | `CrmGroup` | Create group | 39 |
| GET | `/groups/{id}` | GROUPS_READ | - | `CrmGroup` | Get group by ID | 47 |
| GET | `/groups` | GROUPS_READ | (Pageable) | `PageResponse<CrmGroup>` | List groups | 55 |
| PATCH | `/groups/{id}` | GROUPS_WRITE | `CreateTeamRequest` | `CrmGroup` | Update group | 63 |
| DELETE | `/groups/{id}` | GROUPS_DELETE | - | - | Delete group | 71 |
| GET | `/groups/{groupId}/messages` | GROUPS_READ | (Pageable) | `PageResponse<GroupMessage>` | List group messages | 79 |
| POST | `/groups/{groupId}/messages` | GROUPS_WRITE | `CreateGroupMessageRequest` | `GroupMessage` | Create group message | 86 |
| GET | `/groups/{groupId}/stream` | GROUPS_READ | - | `SseEmitter` | Subscribe to group event stream | 95 |
| GET | `/groups/{groupId}/meetings` | GROUPS_READ | (Pageable) | `PageResponse<GroupMeeting>` | List group meetings | 102 |
| POST | `/groups/{groupId}/meetings` | GROUPS_WRITE | `CreateGroupMeetingRequest` | `GroupMeeting` | Create group meeting | 109 |

### TeamController

`src/main/java/com/bento/crm/identity/controller/TeamController.java:23` — base `@RequestMapping`: `/teams` — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/teams` | TEAMS_CREATE | `CreateTeamRequest` | `TeamResponse` | Create team | 31 |
| GET | `/teams/{id}` | TEAMS_READ | - | `TeamResponse` | Get team by ID | 39 |
| GET | `/teams` | TEAMS_READ | (Pageable) | `PageResponse<TeamResponse>` | List teams | 47 |
| PATCH | `/teams/{id}` | TEAMS_WRITE | `CreateTeamRequest` | `TeamResponse` | Update team | 55 |
| DELETE | `/teams/{id}` | TEAMS_DELETE | - | - | Delete team | 63 |

### UserController

`src/main/java/com/bento/crm/identity/controller/UserController.java:29` — base `@RequestMapping`: `/users` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/users` | USERS_WRITE | `CreateUserRequest` | `UserResponseDto` | Create user | 33 |
| GET | `/users/{id}` | USERS_READ | - | `UserResponseDto` | Get user by ID | 41 |
| GET | `/users` | USERS_READ | (Pageable) | `PageResponse<UserResponseDto>` | List users | 49 |
| GET | `/users/directory` | authenticated (no authority) | - | `List<UserDirectoryEntryDto>` | User directory | 57 |
| PATCH | `/users/{id}` | USERS_WRITE | `UpdateUserRequest` | `UserResponseDto` | Update user | 63 |
| PATCH | `/users/me` | authenticated (no authority) | `UpdateOwnProfileRequest` | `UserResponseDto` | Update own profile | 71 |
| POST | `/users/{id}/deactivate` | USERS_WRITE | - | - | Deactivate user | 79 |

### InboundController

`src/main/java/com/bento/crm/inbound/controller/InboundController.java:24` — base `@RequestMapping`: `/inbound` — 11 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/inbound/settings` | (INVOICES_READ or PAYMENTS_READ) | - | `InboundDtos.Settings` | Settings: read inbound settings | 31 |
| PUT | `/inbound/settings` | ADMIN_ACCESS | `InboundDtos.SettingsUpdate` | `InboundDtos.Settings` | Update settings: update inbound settings | 37 |
| PUT | `/inbound/mailboxes/{id}` | ADMIN_ACCESS | `InboundDtos.MailboxUpdate` | `InboundDtos.Mailbox` | Update mailbox: update inbound mailboxes | 43 |
| POST | `/inbound/mailboxes/{id}/rotate` | ADMIN_ACCESS | - | `InboundDtos.Mailbox` | Rotate: mailboxes rotate | 49 |
| GET | `/inbound/documents` | (INVOICES_READ or PAYMENTS_READ) | (query: status, kind, page, size) | `PageResponse<InboundDtos.Document>` | List: read inbound documents | 55 |
| GET | `/inbound/documents/counts` | (INVOICES_READ or PAYMENTS_READ) | - | `Map<String, Long>` | Counts: read documents counts | 64 |
| GET | `/inbound/documents/{id}` | (INVOICES_READ or PAYMENTS_READ) | - | `InboundDtos.Document` | Get: read inbound documents by id | 70 |
| POST | `/inbound/documents` | FILES_WRITE | multipart/form-data (query: kind, partnerId) | `InboundDtos.Document` | Upload: inbound documents | 76 |
| POST | `/inbound/documents/{id}/book` | INVOICES_CREATE | `InboundDtos.BookRequest` | `InboundDtos.Document` | Book: documents book | 85 |
| POST | `/inbound/documents/{id}/ignore` | (INVOICES_WRITE or PAYMENTS_WRITE) | - | `InboundDtos.Document` | Ignore: documents ignore | 91 |
| POST | `/inbound/documents/{id}/retry` | (INVOICES_WRITE or PAYMENTS_WRITE) | - | `InboundDtos.Document` | Retry: documents retry | 97 |

### InboundEmailWebhookController

`src/main/java/com/bento/crm/inbound/controller/InboundEmailWebhookController.java:38` — base `@RequestMapping`: `/public/inbound` — 1 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/public/inbound/email/{secret}` | **PUBLIC (permitAll)** | - | `Map<String, Object>` | Receive: inbound email | 52 |

### InvitationController

`src/main/java/com/bento/crm/invitation/controller/InvitationController.java:26` — base `@RequestMapping`: `/invitations` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/invitations` | USERS_WRITE | `CreateInvitationRequest` | `InvitationResponse` | Invite a user | 30 |
| GET | `/invitations` | USERS_READ | - | `List<InvitationResponse>` | List invitations | 37 |
| PATCH | `/invitations/{id}` | USERS_WRITE | `CreateInvitationRequest` | `InvitationResponse` | Edit a pending invitation | 44 |
| POST | `/invitations/{id}/resend` | USERS_WRITE | - | `InvitationResponse` | Resend an invitation | 52 |
| POST | `/invitations/{id}/revoke` | USERS_WRITE | - | `InvitationResponse` | Revoke an invitation | 59 |
| GET | `/invitations/my-pending` | authenticated (no authority) | - | `List<InvitationResponse>` | List my pending invitations | 66 |
| POST | `/invitations/{id}/accept-logged-in` | authenticated (no authority) | - | `LoginResponse` | Accept invitation as logged-in user | 73 |

### PublicInvitationController

`src/main/java/com/bento/crm/invitation/controller/PublicInvitationController.java:24` — base `@RequestMapping`: `/public/invitations` — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/public/invitations` | **PUBLIC (permitAll)** | (query: token) | `InvitationPreviewResponse` | Preview an invitation | 28 |
| POST | `/public/invitations/accept` | **PUBLIC (permitAll)** | `AcceptInvitationRequest` | `LoginResponse` | Accept an invitation | 34 |

### InvoiceController

`src/main/java/com/bento/crm/invoice/controller/InvoiceController.java:40` — base `@RequestMapping`: `/invoices` — 15 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/invoices/advance` | INVOICES_CREATE | `AdvanceInvoiceRequest` | `InvoiceResponse` | Create an advance invoice | 93 |
| GET | `/invoices/advances/open` | INVOICES_READ | (query: partnerId, dealId, proposalId, type) | `List<InvoiceService.OpenAdvance>` | Open advances | 100 |
| POST | `/invoices/{id}/credit-note` | INVOICES_CREATE | `CreditNoteRequest` | `InvoiceResponse` | Issue a credit note | 112 |
| GET | `/invoices/aging` | INVOICES_READ | (query: type) | `AgingReport` | Aging report | 120 |
| POST | `/invoices/from-purchase-order/{purchaseOrderId}` | INVOICES_CREATE | `BillFromPurchaseOrderRequest` | `InvoiceResponse` | Bill a purchase order | 127 |
| PATCH | `/invoices/{id}/payment-schedule` | INVOICES_WRITE | `PaymentScheduleRequest` | `InvoiceResponse` | Schedule a supplier bill payment | 136 |
| POST | `/invoices` | INVOICES_CREATE | `CreateInvoiceRequest` | `InvoiceResponse` | Create invoice | 143 |
| GET | `/invoices/{id}` | INVOICES_READ | - | `InvoiceResponse` | Get invoice by ID | 151 |
| GET | `/invoices` | INVOICES_READ | (query: q, type, status, partnerId, fromDate, toDate, dealId, proposalId, kind; Pageable) | `PageResponse<InvoiceResponse>` | List invoices | 158 |
| PATCH | `/invoices/{id}` | INVOICES_WRITE | `CreateInvoiceRequest` | `InvoiceResponse` | Update invoice | 182 |
| DELETE | `/invoices/{id}` | INVOICES_DELETE | - | - | Delete invoice | 190 |
| POST | `/invoices/{id}/restore` | INVOICES_DELETE | - | `InvoiceResponse` | Restore invoice | 198 |
| GET | `/invoices/deleted` | INVOICES_DELETE | (Pageable) | `PageResponse<InvoiceResponse>` | List deleted invoices | 205 |
| POST | `/invoices/reminders` | INVOICES_WRITE | `Map<String, Object>` | `Map<String, Object>` | Send invoice reminders | 213 |
| GET | `/invoices/{id}/pdf` | INVOICES_READ | - | `byte[]` | Download invoice PDF | 228 |

### InvoiceReminderController

`src/main/java/com/bento/crm/invoice/controller/InvoiceReminderController.java:23` — base `@RequestMapping`: `/invoice-reminders` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/invoice-reminders/policy` | INVOICES_READ | - | `InvoiceReminderPolicyResponse` | Get reminder policy | 27 |
| PUT | `/invoice-reminders/policy` | INVOICES_WRITE | `InvoiceReminderPolicyRequest` | `InvoiceReminderPolicyResponse` | Save reminder policy | 34 |
| POST | `/invoice-reminders/run` | INVOICES_WRITE | - | `InvoiceReminderService.RunResult` | Run today's reminders now | 42 |
| GET | `/invoice-reminders/history` | INVOICES_READ | (query: invoiceId) | `List<ReminderEntry>` | Automatic reminders sent for one invoice | 50 |

### InvoiceTemplateController

`src/main/java/com/bento/crm/invoice/controller/InvoiceTemplateController.java:33` — base `@RequestMapping`: `/invoice-template` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/invoice-template` | INVOICES_READ | - | `InvoiceTemplate` | Get the invoice template | 39 |
| PUT | `/invoice-template` | INVOICES_WRITE | `InvoiceTemplateRequest` | `InvoiceTemplate` | Save the invoice template | 46 |
| PUT | `/invoice-template/brands/{brandId}` | INVOICES_WRITE | `BrandInvoiceStyleRequest` | `BrandResponse` | Set a brand's invoice logo and footer | 53 |
| GET | `/invoice-template/preview` | INVOICES_READ | (query: brandId) | `byte[]` | Preview the invoice template as a PDF | 61 |

### RecurringInvoiceController

`src/main/java/com/bento/crm/invoice/controller/RecurringInvoiceController.java:26` — base `@RequestMapping`: `/recurring-invoices` — 9 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/recurring-invoices` | INVOICES_CREATE | `RecurringInvoiceRequest` | `RecurringInvoiceResponse` | Create recurring invoice | 31 |
| GET | `/recurring-invoices` | INVOICES_READ | (query: type; Pageable) | `PageResponse<RecurringInvoiceResponse>` | List recurring invoices | 39 |
| GET | `/recurring-invoices/{id}` | INVOICES_READ | - | `RecurringInvoiceResponse` | Get recurring invoice | 48 |
| GET | `/recurring-invoices/{id}/invoices` | INVOICES_READ | - | `List<InvoiceResponse>` | Invoices generated by a recurring invoice | 55 |
| PATCH | `/recurring-invoices/{id}` | INVOICES_WRITE | `RecurringInvoiceRequest` | `RecurringInvoiceResponse` | Update recurring invoice | 62 |
| POST | `/recurring-invoices/{id}/pause` | INVOICES_WRITE | - | `RecurringInvoiceResponse` | Pause recurring invoice | 71 |
| POST | `/recurring-invoices/{id}/resume` | INVOICES_WRITE | - | `RecurringInvoiceResponse` | Resume recurring invoice | 78 |
| POST | `/recurring-invoices/{id}/generate` | INVOICES_CREATE | - | `InvoiceResponse` | Generate the next invoice now | 85 |
| DELETE | `/recurring-invoices/{id}` | INVOICES_DELETE | - | - | Delete recurring invoice | 97 |

### CashController

`src/main/java/com/bento/crm/ledger/controller/CashController.java:23` — base `@RequestMapping`: `/cash` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/cash/register` | PAYMENTS_READ | - | `CashRegister` | Register: read cash register | 27 |
| GET | `/cash/movements` | PAYMENTS_READ | (query: from, to, page, size) | `PageResponse<CashMovement>` | Movements: read cash movements | 33 |
| POST | `/cash/movements` | PAYMENTS_WRITE | `CashMovementRequest` | `CashMovement` | Create: cash movements | 42 |
| DELETE | `/cash/movements/{id}` | PAYMENTS_WRITE | - | - | Delete: delete/cancel cash movements | 48 |

### FixedAssetController

`src/main/java/com/bento/crm/ledger/controller/FixedAssetController.java:21` — base `@RequestMapping`: `/assets` — 10 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/assets` | LEDGER_READ | - | `List<Asset>` | List: read assets | 25 |
| GET | `/assets/categories` | LEDGER_READ | - | `List<AssetCategory>` | Categories: read assets categories | 31 |
| GET | `/assets/register` | LEDGER_READ | (query: year) | `Register` | Register: read assets register | 37 |
| POST | `/assets/depreciate` | LEDGER_WRITE | `DepreciateRequest` | `DepreciationResult` | Depreciate: assets depreciate | 43 |
| GET | `/assets/{id}` | LEDGER_READ | - | `Asset` | Get: read assets by id | 49 |
| GET | `/assets/{id}/schedule` | LEDGER_READ | - | `List<ScheduleRow>` | Schedule: read assets schedule | 55 |
| POST | `/assets` | LEDGER_WRITE | `AssetRequest` | `Asset` | Create: assets | 61 |
| PUT | `/assets/{id}` | LEDGER_WRITE | `AssetRequest` | `Asset` | Update: update assets | 67 |
| DELETE | `/assets/{id}` | LEDGER_WRITE | - | - | Delete: delete/cancel assets | 73 |
| POST | `/assets/{id}/dispose` | LEDGER_WRITE | `DisposeRequest` | `Asset` | Dispose: assets dispose | 80 |

### LedgerClosingController

`src/main/java/com/bento/crm/ledger/controller/LedgerClosingController.java:25` — base `@RequestMapping`: `/ledger` — 15 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/ledger/settings` | LEDGER_READ | - | `Settings` | Settings: read ledger settings | 34 |
| PUT | `/ledger/settings` | LEDGER_CLOSE | `SettingsUpdate` | `Settings` | Update settings: update ledger settings | 40 |
| GET | `/ledger/years` | LEDGER_READ | - | `List<FiscalYear>` | Years: read ledger years | 46 |
| POST | `/ledger/years/{year}/close` | LEDGER_CLOSE | - | `FiscalYear` | Close: years close | 52 |
| POST | `/ledger/years/{year}/reopen` | LEDGER_CLOSE | - | `FiscalYear` | Reopen: years reopen | 58 |
| GET | `/ledger/vat` | LEDGER_READ | (query: from, to) | `VatSummary` | Vat: read ledger vat | 66 |
| POST | `/ledger/vat/settle` | LEDGER_CLOSE | `VatSettleRequest` | `VatSummary` | Settle: vat settle | 73 |
| DELETE | `/ledger/vat/settle` | LEDGER_CLOSE | (query: from, to) | `VatSummary` | Cancel settlement: delete/cancel vat settle | 79 |
| GET | `/ledger/stock-change` | LEDGER_READ | (query: date) | `StockChange` | Stock change: read ledger stock change | 88 |
| POST | `/ledger/stock-change` | LEDGER_CLOSE | `StockChangeRequest` | `StockChange` | Post stock change: ledger stock change | 94 |
| DELETE | `/ledger/stock-change` | LEDGER_CLOSE | (query: date) | `StockChange` | Cancel stock change: delete/cancel ledger stock change | 100 |
| GET | `/ledger/cutoff/proposals` | LEDGER_READ | (query: date) | `CutoffProposals` | Cutoff proposals: read cutoff proposals | 108 |
| GET | `/ledger/cutoff` | LEDGER_READ | (query: date) | `Cutoff` | Cutoff: read ledger cutoff | 114 |
| POST | `/ledger/cutoff` | LEDGER_CLOSE | `CutoffRequest` | `Cutoff` | Post cutoff: ledger cutoff | 120 |
| DELETE | `/ledger/cutoff` | LEDGER_CLOSE | (query: date) | `Cutoff` | Cancel cutoff: delete/cancel ledger cutoff | 126 |

### LedgerController

`src/main/java/com/bento/crm/ledger/controller/LedgerController.java:29` — base `@RequestMapping`: `/ledger` — 36 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/ledger/vat-determination` | LEDGER_READ or INVOICES_READ | (query: partnerId, productId, productGroupId) | `VatDetermination` | Vat determination: read ledger vat determination | 40 |
| PUT | `/ledger/posting-setup/bank-posting-mode` | LEDGER_WRITE | `BankPostingModeUpdate` | `PostingSetup` | Update bank posting mode: update posting setup bank posting mode | 48 |
| GET | `/ledger/accounts` | LEDGER_READ | (query: includeInactive) | `List<Account>` | Accounts: read ledger accounts | 56 |
| POST | `/ledger/accounts` | LEDGER_WRITE | `AccountCreate` | `Account` | Create account: ledger accounts | 62 |
| PUT | `/ledger/accounts/{id}` | LEDGER_WRITE | `AccountUpdate` | `Account` | Update account: update ledger accounts | 68 |
| DELETE | `/ledger/accounts/{id}` | LEDGER_WRITE | - | - | Delete account: delete/cancel ledger accounts | 74 |
| GET | `/ledger/journals` | LEDGER_READ | - | `List<Journal>` | Journals: read ledger journals | 83 |
| GET | `/ledger/cost-centers` | LEDGER_READ | (query: includeInactive) | `List<CostCenter>` | Cost centers: read ledger cost centers | 91 |
| POST | `/ledger/cost-centers` | LEDGER_WRITE | `CostCenterCreate` | `CostCenter` | Create cost center: ledger cost centers | 97 |
| PUT | `/ledger/cost-centers/{id}` | LEDGER_WRITE | `CostCenterUpdate` | `CostCenter` | Update cost center: update ledger cost centers | 103 |
| DELETE | `/ledger/cost-centers/{id}` | LEDGER_WRITE | - | - | Delete cost center: delete/cancel ledger cost centers | 109 |
| GET | `/ledger/entries` | LEDGER_READ | (query: journalId, from, to, accountId, partnerId, costCenterId, q, sourceType, sourceId, missionId, dealId, customerId, vendorId; Pageable) | `PageResponse<Entry>` | Entries: read ledger entries | 118 |
| GET | `/ledger/source/{sourceType}/{sourceId}` | LEDGER_READ | - | `Entry` | Source entry: read ledger source by id | 140 |
| GET | `/ledger/entries/{id}` | LEDGER_READ | - | `Entry` | Entry: read ledger entries by id | 146 |
| POST | `/ledger/entries` | LEDGER_WRITE | `EntryCreate` | `Entry` | Create entry: ledger entries | 152 |
| POST | `/ledger/entries/{id}/reverse` | LEDGER_WRITE | `ReverseRequest` | `Entry` | Reverse: entries reverse | 158 |
| GET | `/ledger/general-ledger` | LEDGER_READ | (query: from, to, accountId, accountFrom, accountTo, partnerId, costCenterId, missionId, dealId, customerId, vendorId) | `GeneralLedger` | General ledger: read ledger general ledger | 167 |
| GET | `/ledger/trial-balance` | LEDGER_READ | (query: from, to, accountClass, costCenterId, missionId, dealId, customerId, vendorId) | `TrialBalance` | Trial balance: read ledger trial balance | 185 |
| GET | `/ledger/posting-setup` | LEDGER_READ | - | `PostingSetup` | Posting setup: read ledger posting setup | 202 |
| POST | `/ledger/posting-setup/partner-groups` | LEDGER_WRITE | `PartnerGroupCreate` | `PostingSetup` | Create partner group: posting setup partner groups | 208 |
| PUT | `/ledger/posting-setup/partner-groups/{id}` | LEDGER_WRITE | `PartnerGroupUpdate` | `PostingSetup` | Update partner group: update posting setup partner groups | 214 |
| DELETE | `/ledger/posting-setup/partner-groups/{id}` | LEDGER_WRITE | - | `PostingSetup` | Delete partner group: delete/cancel posting setup partner groups | 220 |
| POST | `/ledger/posting-setup/business-groups` | LEDGER_WRITE | `GroupCreate` | `PostingSetup` | Create business group: posting setup business groups | 226 |
| PUT | `/ledger/posting-setup/business-groups/{id}` | LEDGER_WRITE | `GroupUpdate` | `PostingSetup` | Update business group: update posting setup business groups | 232 |
| DELETE | `/ledger/posting-setup/business-groups/{id}` | LEDGER_WRITE | - | `PostingSetup` | Delete business group: delete/cancel posting setup business groups | 238 |
| POST | `/ledger/posting-setup/product-groups` | LEDGER_WRITE | `GroupCreate` | `PostingSetup` | Create product group: posting setup product groups | 244 |
| PUT | `/ledger/posting-setup/product-groups/{id}` | LEDGER_WRITE | `GroupUpdate` | `PostingSetup` | Update product group: update posting setup product groups | 250 |
| DELETE | `/ledger/posting-setup/product-groups/{id}` | LEDGER_WRITE | - | `PostingSetup` | Delete product group: delete/cancel posting setup product groups | 256 |
| PUT | `/ledger/posting-setup/general/{id}` | LEDGER_WRITE | `GeneralSetupUpdate` | `PostingSetup` | Update general: update posting setup general | 262 |
| PUT | `/ledger/posting-setup/vat/{id}` | LEDGER_WRITE | `VatSetupUpdate` | `PostingSetup` | Update vat: update posting setup vat | 268 |
| PUT | `/ledger/posting-setup/bank/{bankAccountId}` | LEDGER_WRITE | `AccountAssignment` | `PostingSetup` | Update bank: update posting setup bank | 274 |
| PUT | `/ledger/posting-setup/cash` | LEDGER_WRITE | `AccountAssignment` | `PostingSetup` | Update cash: update posting setup cash | 280 |
| PUT | `/ledger/posting-setup/bank-categories/{category}` | LEDGER_WRITE | `AccountAssignment` | `PostingSetup` | Update bank category: update posting setup bank categories | 286 |
| PUT | `/ledger/posting-setup/expense-categories/{category}` | LEDGER_WRITE | `AccountAssignment` | `PostingSetup` | Update expense category: update posting setup expense categories | 292 |
| PUT | `/ledger/posting-setup/start-date` | LEDGER_WRITE | `StartDateUpdate` | `PostingSetup` | Update start date: update posting setup start date | 299 |
| POST | `/ledger/repost` | LEDGER_CLOSE | - | `RepostResult` | Repost: ledger repost | 306 |

### LedgerStatementsController

`src/main/java/com/bento/crm/ledger/controller/LedgerStatementsController.java:32` — base `@RequestMapping`: `/ledger` — 9 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/ledger/statements/bilan` | LEDGER_READ | (query: year, date, comparative) | `Bilan` | Bilan: read statements bilan | 50 |
| GET | `/ledger/statements/bilan.xlsx` | LEDGER_READ | (query: year, date, comparative) | `byte[]` | Bilan xlsx: read statements bilan.xlsx | 58 |
| GET | `/ledger/statements/cpc` | LEDGER_READ | (query: year, from, to, comparative) | `Cpc` | Cpc: read statements cpc | 67 |
| GET | `/ledger/statements/cpc.xlsx` | LEDGER_READ | (query: year, from, to, comparative) | `byte[]` | Cpc xlsx: read statements cpc.xlsx | 76 |
| GET | `/ledger/partners/balances` | LEDGER_READ | (query: type, from, to, search, onlyOpen, page, size) | `PartnerBalances` | Balances: read partners balances | 88 |
| GET | `/ledger/partners/balances.xlsx` | LEDGER_READ | (query: type, from, to, search, onlyOpen) | `byte[]` | Balances xlsx: read partners balances.xlsx | 100 |
| GET | `/ledger/partners/{partnerId}/statement` | LEDGER_READ | (query: type, from, to) | `PartnerStatement` | Statement: read partners statement | 111 |
| GET | `/ledger/partners/{partnerId}/statement.pdf` | LEDGER_READ | (query: type, from, to) | `byte[]` | Statement pdf: read partners statement.pdf | 119 |
| GET | `/ledger/export` | LEDGER_READ | (query: from, to, format) | - | Export: read ledger export | 134 |

### MissionController

`src/main/java/com/bento/crm/mission/controller/MissionController.java:19` — base `@RequestMapping`: _none (paths declared per method)_ — 15 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/missions` | PARTNERS_READ | (query: partnerId, status, dealId) | `List<MissionDtos.Summary>` | List: read missions | 27 |
| GET | `/missions/{id}/summary` | PARTNERS_READ | - | `MissionDtos.MissionSummary` | Summary: read missions summary | 36 |
| POST | `/deals/{id}/mission` | PARTNERS_WRITE | - | `MissionDtos.Summary` | Create from deal: deals mission | 43 |
| GET | `/missions/{id}` | PARTNERS_READ | - | `MissionDtos.Detail` | Get: read missions by id | 50 |
| POST | `/missions` | PARTNERS_WRITE | `MissionDtos.MissionRequest` | `MissionDtos.Detail` | Create: missions | 56 |
| PUT | `/missions/{id}` | PARTNERS_WRITE | `MissionDtos.MissionRequest` | `MissionDtos.Detail` | Update: update missions | 63 |
| DELETE | `/missions/{id}` | PARTNERS_WRITE | - | - | Delete: delete/cancel missions | 69 |
| POST | `/missions/{id}/deliverables` | PARTNERS_WRITE | `MissionDtos.DeliverableRequest` | `MissionDtos.Deliverable` | Add deliverable: missions deliverables | 76 |
| PUT | `/mission-deliverables/{id}` | PARTNERS_WRITE | `MissionDtos.DeliverableRequest` | `MissionDtos.Deliverable` | Update deliverable: update mission deliverables | 83 |
| DELETE | `/mission-deliverables/{id}` | PARTNERS_WRITE | - | - | Delete deliverable: delete/cancel mission deliverables | 89 |
| GET | `/disbursements` | PARTNERS_READ | (query: partnerId, missionId, unbilled) | `List<MissionDtos.DisbursementRow>` | Disbursements: read disbursements | 96 |
| POST | `/disbursements` | PARTNERS_WRITE | `MissionDtos.DisbursementRequest` | `MissionDtos.DisbursementRow` | Add disbursement: disbursements | 104 |
| PUT | `/disbursements/{id}` | PARTNERS_WRITE | `MissionDtos.DisbursementRequest` | `MissionDtos.DisbursementRow` | Update disbursement: update disbursements | 111 |
| DELETE | `/disbursements/{id}` | PARTNERS_WRITE | - | - | Delete disbursement: delete/cancel disbursements | 117 |
| POST | `/disbursements/bill` | PARTNERS_WRITE and INVOICES_CREATE | `MissionDtos.BillRequest` | `MissionDtos.BillResult` | Bill: disbursements bill | 124 |

### NotificationController

`src/main/java/com/bento/crm/notification/controller/NotificationController.java:24` — base `@RequestMapping`: `/notifications` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/notifications` | authenticated (no authority) | (Pageable) | `PageResponse<Notification>` | List my notifications | 28 |
| POST | `/notifications` | ADMIN_ACCESS or USERS_WRITE | `CreateNotificationRequest` | `Notification` | Create notification | 40 |
| POST | `/notifications/{id}/read` | authenticated (no authority) | - | `Notification` | Mark notification read | 48 |
| POST | `/notifications/read-all` | authenticated (no authority) | - | - | Mark all notifications read | 54 |

### OrganizationController

`src/main/java/com/bento/crm/organization/controller/OrganizationController.java:21` — base `@RequestMapping`: `/organizations` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/organizations` | **PUBLIC (permitAll)** | `CreateOrganizationRequest` | `OrganizationResponse` | Create organization | 25 |
| GET | `/organizations/me` | authenticated (no authority) | - | `OrganizationResponse` | Get current organization | 32 |
| PATCH | `/organizations/me` | ADMIN_ACCESS | `UpdateOrganizationRequest` | `OrganizationResponse` | Update current organization | 39 |
| POST | `/organizations/me/logo` | ADMIN_ACCESS | multipart/form-data | `OrganizationResponse` | Upload organization logo | 47 |

### CustomerCardController

`src/main/java/com/bento/crm/partner/controller/CustomerCardController.java:20` — base `@RequestMapping`: `/partners/{partnerId}/customer-card` — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/partners/{partnerId}/customer-card` | PARTNERS_READ | - | `CustomerCardResponse` | Get customer card | 24 |
| POST | `/partners/{partnerId}/customer-card` | PARTNERS_WRITE | `CustomerCardRequest` | `CustomerCardResponse` | Create or update customer card | 31 |

### LeadSubResourceController

`src/main/java/com/bento/crm/partner/controller/LeadSubResourceController.java:26` — base `@RequestMapping`: `/partners/{partnerId}` — 9 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/partners/{partnerId}/contacts` | PARTNERS_WRITE | `CreateLeadContactRequest` | `LeadContactResponse` | Add lead contact | 30 |
| GET | `/partners/{partnerId}/contacts` | PARTNERS_READ | - | `List<LeadContactResponse>` | List lead contacts | 37 |
| PATCH | `/partners/{partnerId}/contacts/{contactId}` | PARTNERS_WRITE | `CreateLeadContactRequest` | `LeadContactResponse` | Update lead contact | 44 |
| DELETE | `/partners/{partnerId}/contacts/{contactId}` | PARTNERS_WRITE | - | - | Delete lead contact | 51 |
| POST | `/partners/{partnerId}/activities` | PARTNERS_WRITE | `CreateLeadActivityRequest` | `LeadActivityResponse` | Log lead activity | 59 |
| GET | `/partners/{partnerId}/activities` | PARTNERS_READ | - | `List<LeadActivityResponse>` | List lead activities | 66 |
| DELETE | `/partners/{partnerId}/activities/{activityId}` | PARTNERS_WRITE | - | - | Delete lead activity | 73 |
| POST | `/partners/{partnerId}/status-history` | PARTNERS_WRITE | `CreateLeadStatusHistoryRequest` | `LeadStatusHistoryResponse` | Record lead status change | 81 |
| GET | `/partners/{partnerId}/status-history` | PARTNERS_READ | - | `List<LeadStatusHistoryResponse>` | List lead status history | 88 |

### PartnerController

`src/main/java/com/bento/crm/partner/controller/PartnerController.java:32` — base `@RequestMapping`: `/partners` — 12 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/partners` | PARTNERS_CREATE | `CreatePartnerRequest` | `PartnerResponse` | Create partner | 36 |
| POST | `/partners/batch-import` | PARTNERS_CREATE | `BatchImportPartnersRequest` | `Map<String, Object>` | Batch import partners | 44 |
| GET | `/partners/{id}` | PARTNERS_READ | - | `PartnerResponse` | Get partner | 55 |
| GET | `/partners` | PARTNERS_READ | (query: q, type, stage, assignedToUserId, brandId, businessTypeId, interestedProduct; Pageable) | `PageResponse<PartnerResponse>` | List partners | 64 |
| GET | `/partners/type/{type}` | PARTNERS_READ | (Pageable) | `PageResponse<PartnerResponse>` | List partners by type | 85 |
| GET | `/partners/stats/leads` | PARTNERS_READ | - | `LeadKpiResponse` | Lead KPI | 94 |
| GET | `/partners/stage/{stage}` | PARTNERS_READ | (Pageable) | `PageResponse<PartnerResponse>` | List partners by stage | 101 |
| PATCH | `/partners/{id}` | PARTNERS_WRITE | `CreatePartnerRequest` | `PartnerResponse` | Update partner | 110 |
| DELETE | `/partners/{id}` | PARTNERS_DELETE | - | - | Delete partner | 118 |
| POST | `/partners/batch-delete` | PARTNERS_DELETE | `BatchDeleteRequest` | `Map<String, Integer>` | Batch delete partners | 127 |
| POST | `/partners/{id}/restore` | PARTNERS_DELETE | - | `PartnerResponse` | Restore partner | 135 |
| GET | `/partners/deleted` | PARTNERS_DELETE | (Pageable) | `PageResponse<PartnerResponse>` | List deleted partners | 142 |

### PartnerLedgerController

`src/main/java/com/bento/crm/partner/controller/PartnerLedgerController.java:21` — base `@RequestMapping`: `/partners/{partnerId}/ledger` — 1 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/partners/{partnerId}/ledger` | PARTNERS_READ | - | `PartnerLedgerResponse` | Get partner ledger | 25 |

### PaymentController

`src/main/java/com/bento/crm/payment/controller/PaymentController.java:26` — base `@RequestMapping`: `/payments` — 11 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/payments` | PAYMENTS_CREATE | `CreatePaymentRequest` | `PaymentResponse` | Record payment | 30 |
| GET | `/payments/advances/open` | PAYMENTS_READ | (query: partnerId) | `List<PaymentResponse>` | Open advance payments | 38 |
| POST | `/payments/{id}/apply` | PAYMENTS_WRITE | `ApplyRequest` | `PaymentResponse` | Apply an advance | 47 |
| GET | `/payments/{id}` | PAYMENTS_READ | - | `PaymentResponse` | Get payment | 54 |
| GET | `/payments` | PAYMENTS_READ | (Pageable) | `PageResponse<PaymentResponse>` | List payments | 61 |
| GET | `/payments/partner/{partnerId}` | PAYMENTS_READ | - | `List<PaymentResponse>` | List payments by partner | 69 |
| GET | `/payments/invoice/{invoiceId}` | PAYMENTS_READ | - | `List<PaymentResponse>` | List payments by invoice | 77 |
| PATCH | `/payments/{id}` | PAYMENTS_WRITE | `CreatePaymentRequest` | `PaymentResponse` | Update payment | 85 |
| DELETE | `/payments/{id}` | PAYMENTS_DELETE | - | - | Delete payment | 92 |
| POST | `/payments/{id}/restore` | PAYMENTS_DELETE | - | `PaymentResponse` | Restore payment | 100 |
| GET | `/payments/deleted` | PAYMENTS_DELETE | (Pageable) | `PageResponse<PaymentResponse>` | List deleted payments | 107 |

### PaymentLinkController

`src/main/java/com/bento/crm/payment/controller/PaymentLinkController.java:21` — base `@RequestMapping`: _none (paths declared per method)_ — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/payment-settings` | PAYMENTS_READ | - | `PaymentSettingsResponse` | Online payment settings | 25 |
| PUT | `/payment-settings` | ADMIN_ACCESS | `PaymentSettingsRequest` | `PaymentSettingsResponse` | Choose the payment provider | 32 |
| GET | `/invoices/{invoiceId}/payment-link` | INVOICES_READ | - | `PaymentLinkResponse` | The invoice's latest payment link, if any | 39 |
| POST | `/invoices/{invoiceId}/payment-link` | INVOICES_WRITE | - | `PaymentLinkResponse` | Get or create the invoice's open payment link | 48 |
| DELETE | `/invoices/{invoiceId}/payment-link` | INVOICES_WRITE | - | - | Deactivate the invoice's open payment link | 56 |

### PublicPayController

`src/main/java/com/bento/crm/payment/controller/PublicPayController.java:23` — base `@RequestMapping`: _none (paths declared per method)_ — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/public/pay/{token}` | **PUBLIC (permitAll)** | - | `PublicInvoiceView` | Invoice summary for the pay page | 27 |
| GET | `/public/pay/{token}/pdf` | **PUBLIC (permitAll)** | - | `byte[]` | Invoice PDF for the pay page | 33 |
| POST | `/public/pay/{token}/checkout` | **PUBLIC (permitAll)** | - | `Map<String, String>` | Start a card checkout; returns the URL to send the customer to | 43 |
| POST | `/public/pay/{token}/mock-complete` | **PUBLIC (permitAll)** | `Map<String, String>` | - | Test mode only: pay the open test checkout | 49 |
| POST | `/webhooks/stripe` | **PUBLIC (permitAll)** | `String` | - | Stripe webhook (checkout.session.completed) | 56 |

### ClientPortalController

`src/main/java/com/bento/crm/portal/controller/ClientPortalController.java:19` — base `@RequestMapping`: `/client-portal` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/client-portal/accounts` | PARTNERS_READ | (query: partnerId) | `List<PortalDtos.Account>` | Accounts: read client portal accounts | 26 |
| POST | `/client-portal/accounts` | PARTNERS_WRITE | `PortalDtos.InviteRequest` | `PortalDtos.Invited` | Invite: client portal accounts | 33 |
| PUT | `/client-portal/accounts/{id}` | PARTNERS_WRITE | `PortalDtos.AccountUpdate` | `PortalDtos.Account` | Update: update client portal accounts | 40 |
| DELETE | `/client-portal/accounts/{id}` | PARTNERS_WRITE | - | - | Delete: delete/cancel client portal accounts | 46 |

### PortalAuthController

`src/main/java/com/bento/crm/portal/controller/PortalAuthController.java:15` — base `@RequestMapping`: `/portal/auth` — 4 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/portal/auth/login` | **PUBLIC (permitAll)** | `PortalDtos.LoginRequest` | `Object` | Login: auth login | 20 |
| POST | `/portal/auth/accept` | **PUBLIC (permitAll)** | `PortalDtos.AcceptRequest` | `PortalDtos.Session` | Accept: auth accept | 25 |
| POST | `/portal/auth/forgot` | **PUBLIC (permitAll)** | `PortalDtos.ForgotRequest` | - | Forgot: auth forgot | 30 |
| POST | `/portal/auth/reset` | **PUBLIC (permitAll)** | `PortalDtos.ResetRequest` | `PortalDtos.Session` | Reset: auth reset | 36 |

### PortalController

`src/main/java/com/bento/crm/portal/controller/PortalController.java:29` — base `@RequestMapping`: `/portal` — class-level `@PreAuthorize`: `hasAuthority('PORTAL_CLIENT')` — 11 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/portal/me` | PORTAL_CLIENT | - | `PortalDtos.Me` | Me: read portal me | 33 |
| GET | `/portal/home` | PORTAL_CLIENT | - | `PortalDtos.Home` | Home: read portal home | 38 |
| GET | `/portal/invoices` | PORTAL_CLIENT | - | `List<PortalDtos.Invoice>` | Invoices: read portal invoices | 43 |
| GET | `/portal/invoices/{id}/pdf` | PORTAL_CLIENT | - | `byte[]` | Invoice pdf: read invoices pdf | 48 |
| GET | `/portal/checklists` | PORTAL_CLIENT | - | `List<ChecklistDtos.Summary>` | Checklists: read portal checklists | 57 |
| GET | `/portal/checklists/{id}` | PORTAL_CLIENT | - | `ChecklistDtos.Detail` | Checklist: read portal checklists by id | 62 |
| POST | `/portal/checklist-items/{id}/file` | PORTAL_CLIENT | multipart/form-data | `ChecklistDtos.Detail` | Upload: checklist items file | 67 |
| GET | `/portal/checklist-items/{id}/file` | PORTAL_CLIENT | - | `Resource` | Checklist file: read checklist items file | 72 |
| GET | `/portal/missions` | PORTAL_CLIENT | - | `List<PortalDtos.Mission>` | Missions: read portal missions | 77 |
| GET | `/portal/deliverables/{id}/file` | PORTAL_CLIENT | - | `Resource` | Deliverable file: read deliverables file | 82 |
| GET | `/portal/tax-deadlines` | PORTAL_CLIENT | - | `List<PortalDtos.TaxDeadline>` | Tax deadlines: read portal tax deadlines | 87 |

### ProductController

`src/main/java/com/bento/crm/product/controller/ProductController.java:25` — base `@RequestMapping`: `/products` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/products` | PARTNERS_WRITE or DEALS_WRITE | `CreateProductRequest` | `ProductResponse` | Create product | 29 |
| GET | `/products/{id}` | authenticated (no authority) | - | `ProductResponse` | Get product by ID | 37 |
| GET | `/products` | authenticated (no authority) | (Pageable) | `PageResponse<ProductResponse>` | List products | 44 |
| PATCH | `/products/{id}` | PARTNERS_WRITE or DEALS_WRITE | `CreateProductRequest` | `ProductResponse` | Update product | 52 |
| DELETE | `/products/{id}` | PARTNERS_DELETE or DEALS_DELETE | - | - | Delete product | 59 |
| POST | `/products/{id}/restore` | PARTNERS_DELETE or DEALS_DELETE | - | `ProductResponse` | Restore product | 67 |
| GET | `/products/deleted` | PARTNERS_DELETE or DEALS_DELETE | (Pageable) | `PageResponse<ProductResponse>` | List deleted products | 74 |

### ProposalController

`src/main/java/com/bento/crm/proposal/controller/ProposalController.java:30` — base `@RequestMapping`: `/proposals` — 8 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/proposals` | PROPOSALS_CREATE | `CreateProposalRequest` | `ProposalResponse` | Create proposal | 47 |
| GET | `/proposals/{id}` | PROPOSALS_READ | - | `ProposalResponse` | Get proposal by ID | 55 |
| GET | `/proposals` | PROPOSALS_READ | (Pageable) | `PageResponse<ProposalResponse>` | List proposals | 63 |
| PATCH | `/proposals/{id}` | PROPOSALS_WRITE | `CreateProposalRequest` | `ProposalResponse` | Update proposal | 72 |
| DELETE | `/proposals/{id}` | PROPOSALS_DELETE | - | - | Delete proposal | 80 |
| POST | `/proposals/{id}/restore` | PROPOSALS_DELETE | - | `ProposalResponse` | Restore proposal | 88 |
| GET | `/proposals/deleted` | PROPOSALS_DELETE | (Pageable) | `PageResponse<ProposalResponse>` | List deleted proposals | 95 |
| GET | `/proposals/{id}/pdf` | PROPOSALS_READ | - | `byte[]` | Download proposal PDF | 103 |

### ProposalTemplateController

`src/main/java/com/bento/crm/proposal/controller/ProposalTemplateController.java:22` — base `@RequestMapping`: `/proposal-templates` — 5 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/proposal-templates` | PROPOSALS_CREATE | `ProposalTemplateRequest` | `ProposalTemplate` | Create proposal template | 30 |
| GET | `/proposal-templates/{id}` | PROPOSALS_READ | - | `ProposalTemplate` | Get proposal template by ID | 38 |
| GET | `/proposal-templates` | PROPOSALS_READ | (Pageable) | `PageResponse<ProposalTemplate>` | List proposal templates | 45 |
| PATCH | `/proposal-templates/{id}` | PROPOSALS_WRITE | `ProposalTemplateRequest` | `ProposalTemplate` | Update proposal template | 53 |
| DELETE | `/proposal-templates/{id}` | PROPOSALS_DELETE | - | - | Delete proposal template | 60 |

### PurchaseOrderController

`src/main/java/com/bento/crm/purchaseorder/controller/PurchaseOrderController.java:31` — base `@RequestMapping`: `/purchase-orders` — 8 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/purchase-orders` | PURCHASE_ORDERS_CREATE | `CreatePurchaseOrderRequest` | `PurchaseOrderResponse` | Create purchase order | 48 |
| GET | `/purchase-orders/{id}` | PURCHASE_ORDERS_READ | - | `PurchaseOrderResponse` | Get purchase order by ID | 56 |
| GET | `/purchase-orders` | PURCHASE_ORDERS_READ | (Pageable) | `PageResponse<PurchaseOrderResponse>` | List purchase orders | 64 |
| PATCH | `/purchase-orders/{id}` | PURCHASE_ORDERS_WRITE | `CreatePurchaseOrderRequest` | `PurchaseOrderResponse` | Update purchase order | 73 |
| DELETE | `/purchase-orders/{id}` | PURCHASE_ORDERS_DELETE | - | - | Delete purchase order | 81 |
| POST | `/purchase-orders/{id}/restore` | PURCHASE_ORDERS_DELETE | - | `PurchaseOrderResponse` | Restore purchase order | 89 |
| GET | `/purchase-orders/deleted` | PURCHASE_ORDERS_DELETE | (Pageable) | `PageResponse<PurchaseOrderResponse>` | List deleted purchase orders | 96 |
| GET | `/purchase-orders/{id}/pdf` | PURCHASE_ORDERS_READ | - | `byte[]` | Download purchase order PDF | 104 |

### PushController

`src/main/java/com/bento/crm/push/PushController.java:17` — base `@RequestMapping`: `/devices` — class-level `@PreAuthorize`: `isAuthenticated()` — 3 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/devices/push-status` | authenticated (no authority) | - | `Map<String, Boolean>` | Status: read devices push status | 21 |
| POST | `/devices` | authenticated (no authority) | `PushService.Registration` | - | Register: devices | 26 |
| DELETE | `/devices` | authenticated (no authority) | `Map<String, String>` | - | Unregister: delete/cancel devices | 32 |

### StockController

`src/main/java/com/bento/crm/stock/controller/StockController.java:23` — base `@RequestMapping`: `/stock` — 12 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/stock/settings` | authenticated (no authority) | - | `SettingsResponse` | Settings: read stock settings | 33 |
| PUT | `/stock/settings` | ADMIN_ACCESS | `SettingsRequest` | `SettingsResponse` | When stock goes out automatically | 39 |
| GET | `/stock/warehouses` | authenticated (no authority) | - | `List<WarehouseResponse>` | Warehouses: read stock warehouses | 46 |
| POST | `/stock/warehouses` | ADMIN_ACCESS | `WarehouseRequest` | `WarehouseResponse` | Create warehouse: stock warehouses | 52 |
| PUT | `/stock/warehouses/{id}` | ADMIN_ACCESS | `WarehouseRequest` | `WarehouseResponse` | Update warehouse: update stock warehouses | 58 |
| GET | `/stock/levels` | authenticated (no authority) | (query: warehouseId, lowOnly) | `List<LevelRow>` | On-hand quantity per product and warehouse | 64 |
| GET | `/stock/movements` | authenticated (no authority) | (query: productId, warehouseId; Pageable) | `PageResponse<MovementResponse>` | Movements: read stock movements | 72 |
| GET | `/stock/valuation` | authenticated (no authority) | - | `ValuationReport` | Stock value at cost, by warehouse and category | 80 |
| POST | `/stock/receipts` | PURCHASE_ORDERS_WRITE | `MoveRequest` | `MovementResponse` | Receive: stock receipts | 87 |
| POST | `/stock/issues` | PURCHASE_ORDERS_WRITE | `MoveRequest` | `MovementResponse` | Issue: stock issues | 93 |
| POST | `/stock/transfers` | PURCHASE_ORDERS_WRITE | `TransferRequest` | `List<MovementResponse>` | Transfer: stock transfers | 99 |
| POST | `/stock/counts` | PURCHASE_ORDERS_WRITE | `CountRequest` | `CountResult` | Record an inventory count; differences become adjustments | 105 |

### TaskController

`src/main/java/com/bento/crm/task/controller/TaskController.java:25` — base `@RequestMapping`: `/tasks` — 7 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/tasks` | TASKS_CREATE | `CreateTaskRequest` | `TaskResponse` | Create task | 33 |
| GET | `/tasks/{id}` | TASKS_READ | - | `TaskResponse` | Get task by ID | 41 |
| GET | `/tasks` | TASKS_READ | (query: relatedEntityType, relatedEntityId, assignedToUserId; Pageable) | `PageResponse<TaskResponse>` | List tasks | 49 |
| PATCH | `/tasks/{id}` | TASKS_WRITE | `CreateTaskRequest` | `TaskResponse` | Update task | 67 |
| DELETE | `/tasks/{id}` | TASKS_DELETE | - | - | Delete task | 75 |
| POST | `/tasks/{id}/restore` | TASKS_DELETE | - | `TaskResponse` | Restore task | 83 |
| GET | `/tasks/deleted` | TASKS_DELETE | (Pageable) | `PageResponse<TaskResponse>` | List deleted tasks | 90 |

### TaxCalendarController

`src/main/java/com/bento/crm/tax/controller/TaxCalendarController.java:22` — base `@RequestMapping`: `/tax-calendar` — 6 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/tax-calendar/profiles` | (INVOICES_READ or PAYMENTS_READ) | - | `List<TaxDtos.Profile>` | Profiles: read tax calendar profiles | 29 |
| POST | `/tax-calendar/profiles` | (INVOICES_WRITE or PAYMENTS_WRITE) | `TaxDtos.ProfileRequest` | `TaxDtos.Profile` | Create: tax calendar profiles | 35 |
| PUT | `/tax-calendar/profiles/{id}` | (INVOICES_WRITE or PAYMENTS_WRITE) | `TaxDtos.ProfileRequest` | `TaxDtos.Profile` | Update: update tax calendar profiles | 42 |
| DELETE | `/tax-calendar/profiles/{id}` | (INVOICES_WRITE or PAYMENTS_WRITE) | - | - | Delete: delete/cancel tax calendar profiles | 48 |
| GET | `/tax-calendar/deadlines` | (INVOICES_READ or PAYMENTS_READ) | (query: from, to, partnerId, companyOnly, status) | `List<TaxDtos.Deadline>` | Deadlines: read tax calendar deadlines | 55 |
| PUT | `/tax-calendar/deadlines/{id}` | (INVOICES_WRITE or PAYMENTS_WRITE) | `TaxDtos.DeadlineUpdate` | `TaxDtos.Deadline` | Update deadline: update tax calendar deadlines | 71 |

### TicketController

`src/main/java/com/bento/crm/ticket/controller/TicketController.java:31` — base `@RequestMapping`: `/tickets` — 11 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/tickets` | TICKETS_CREATE | `CreateTicketRequest` | `TicketResponse` | Create ticket | 39 |
| GET | `/tickets/{id}` | TICKETS_READ | - | `TicketResponse` | Get ticket by ID | 47 |
| GET | `/tickets` | TICKETS_READ | (query: relatedEntityType, relatedEntityId, assignedToUserId; Pageable) | `PageResponse<TicketResponse>` | List tickets | 55 |
| GET | `/tickets/{id}/tasks` | TICKETS_READ and TASKS_READ | (Pageable) | `PageResponse<TaskResponse>` | List a ticket's tasks | 76 |
| POST | `/tickets/{id}/tasks` | TICKETS_READ and TASKS_CREATE | `CreateTicketTaskRequest` | `TaskResponse` | Raise a task for a ticket | 86 |
| PATCH | `/tickets/{id}` | TICKETS_WRITE | `CreateTicketRequest` | `TicketResponse` | Update ticket | 97 |
| DELETE | `/tickets/{id}` | TICKETS_DELETE | - | - | Delete ticket | 105 |
| POST | `/tickets/{id}/restore` | TICKETS_DELETE | - | `TicketResponse` | Restore ticket | 113 |
| GET | `/tickets/deleted` | TICKETS_DELETE | (Pageable) | `PageResponse<TicketResponse>` | List deleted tickets | 120 |
| GET | `/tickets/{id}/comments` | TICKETS_READ | - | `List<TicketCommentResponse>` | List ticket comments | 128 |
| POST | `/tickets/{id}/comments` | TICKETS_WRITE or TICKETS_READ | `CreateTicketCommentRequest` | `TicketCommentResponse` | Add comment to ticket | 138 |

### BaileysWebhookController

`src/main/java/com/bento/crm/whatsapp/controller/BaileysWebhookController.java:46` — base `@RequestMapping`: `/webhooks/baileys` — 1 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/webhooks/baileys` | **PUBLIC (permitAll)** | `byte[]` | - | Receive: webhooks baileys | 56 |

### WaAccountController

`src/main/java/com/bento/crm/whatsapp/controller/WaAccountController.java:31` — base `@RequestMapping`: `/whatsapp/account` — 13 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/whatsapp/account` | CAMPAIGNS_READ | - | `WaAccountResponse` | Current organization's WhatsApp connection | 39 |
| POST | `/whatsapp/account` | CAMPAIGNS_WRITE | `ConnectRequest` | `WaAccountResponse` | Connect or update the organization's WhatsApp number | 49 |
| POST | `/whatsapp/account/mock` | CAMPAIGNS_WRITE | - | `WaAccountResponse` | Provision a simulated WhatsApp number for testing | 87 |
| GET | `/whatsapp/account/settings` | WHATSAPP_ADMIN | - | `SettingsDto` | Lead creation, visibility and pacing settings | 109 |
| PUT | `/whatsapp/account/settings` | WHATSAPP_ADMIN | `SettingsDto` | `SettingsDto` | Update lead creation, visibility and pacing settings | 116 |
| POST | `/whatsapp/account/outreach/pause` | WHATSAPP_ADMIN | `PauseRequest` | `SettingsDto` | Stop first messages, relances and campaigns for a while; replies still go out | 142 |
| POST | `/whatsapp/account/outreach/resume` | WHATSAPP_ADMIN | - | `SettingsDto` | Lift Bento's outreach pause (WhatsApp's own restriction and the warm-up still apply) | 154 |
| POST | `/whatsapp/account/baileys/prepare` | WHATSAPP_ADMIN | `PrepareRequest` | `WaSessionService.SessionView` | Use a personal number linked as a device; does not contact WhatsApp yet | 172 |
| POST | `/whatsapp/account/baileys/link` | WHATSAPP_ADMIN | - | `WaSessionService.SessionView` | Request a pairing code for the prepared number | 181 |
| POST | `/whatsapp/account/baileys/start` | WHATSAPP_ADMIN | - | `WaSessionService.SessionView` | Reconnect the linked number | 188 |
| POST | `/whatsapp/account/baileys/stop` | WHATSAPP_ADMIN | - | `WaSessionService.SessionView` | Disconnect without unlinking | 195 |
| POST | `/whatsapp/account/baileys/unlink` | WHATSAPP_ADMIN | - | `WaSessionService.SessionView` | Unlink the device from the phone and forget its credentials | 202 |
| GET | `/whatsapp/account/session` | WHATSAPP_ADMIN | - | `WaSessionService.SessionView` | State of the linked-device session (pairing code, open, logged out, …) | 209 |

### WaInboxController

`src/main/java/com/bento/crm/whatsapp/controller/WaInboxController.java:35` — base `@RequestMapping`: `/whatsapp` — 18 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/whatsapp/conversations` | WHATSAPP_READ | (query: filter, q, cursor, limit) | `ConversationPage` | List conversations, newest activity first | 41 |
| GET | `/whatsapp/conversations/{id}` | WHATSAPP_READ | - | `ConversationView` | Get one conversation | 70 |
| GET | `/whatsapp/conversations/by-partner/{partnerId}` | WHATSAPP_READ | - | `ConversationView` | Find a lead's or customer's conversation | 80 |
| GET | `/whatsapp/conversations/lookup` | WHATSAPP_READ | (query: phone) | `ConversationView` | Find a conversation by phone number | 89 |
| GET | `/whatsapp/conversations/{id}/messages` | WHATSAPP_READ | (query: before, limit) | `MessagePage` | Read a conversation's messages, newest first | 100 |
| POST | `/whatsapp/conversations/{id}/messages` | (WHATSAPP_SEND or WHATSAPP_DRAFT) | `InboxRequests.SendMessage` | `MessageView` | Reply in a conversation (as a draft, or send it) | 116 |
| POST | `/whatsapp/messages` | (WHATSAPP_SEND or WHATSAPP_DRAFT) | `InboxRequests.StartMessage` | `MessageView` | Message a lead or customer, starting the conversation if needed | 133 |
| GET | `/whatsapp/messages/{id}` | WHATSAPP_READ | - | `MessageView` | Check a message's status | 146 |
| POST | `/whatsapp/messages/{id}/approve` | WHATSAPP_SEND | `InboxRequests.Approve` | `MessageView` | Approve a draft (optionally edited) into the send queue | 155 |
| DELETE | `/whatsapp/messages/{id}` | (WHATSAPP_SEND or WHATSAPP_DRAFT) | - | `MessageView` | Discard a draft or withdraw a message that has not been sent yet | 162 |
| POST | `/whatsapp/conversations/{id}/read` | WHATSAPP_READ | - | `ConversationView` | Mark a conversation as read | 170 |
| PUT | `/whatsapp/conversations/{id}/partner` | WHATSAPP_SEND | `InboxRequests.LinkPartner` | `ConversationView` | Link partner: update conversations partner | 179 |
| POST | `/whatsapp/conversations/{id}/create-lead` | PARTNERS_CREATE | `InboxRequests.CreateLead` | `ConversationView` | Create lead: conversations create lead | 185 |
| POST | `/whatsapp/conversations/{id}/ignore` | WHATSAPP_READ_ALL | - | - | Ignore this number: block it and delete its stored messages | 192 |
| GET | `/whatsapp/unread-summary` | WHATSAPP_READ | - | `UnreadSummary` | How many conversations and messages are unread | 200 |
| GET | `/whatsapp/blocked` | WHATSAPP_ADMIN | - | `List<BlockedNumberView>` | Blocked: read whatsapp blocked | 208 |
| DELETE | `/whatsapp/blocked/{id}` | WHATSAPP_ADMIN | - | - | Unblock: delete/cancel whatsapp blocked | 214 |
| GET | `/whatsapp/stream` | WHATSAPP_READ | - | `SseEmitter` | Stream: read whatsapp stream | 225 |

### WhatsAppSimulationController

`src/main/java/com/bento/crm/whatsapp/controller/WhatsAppSimulationController.java:38` — base `@RequestMapping`: `/whatsapp/simulate` — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| POST | `/whatsapp/simulate/reply` | CAMPAIGNS_WRITE | `SimulateReplyRequest` | `Map<String, String>` | Simulate a contact replying on WhatsApp | 44 |
| POST | `/whatsapp/simulate/status` | CAMPAIGNS_WRITE | `SimulateStatusRequest` | `Map<String, String>` | Simulate a delivery receipt (sent, delivered, read, failed) | 77 |

### WhatsAppWebhookController

`src/main/java/com/bento/crm/whatsapp/controller/WhatsAppWebhookController.java:35` — base `@RequestMapping`: `/webhooks/whatsapp` — 2 endpoints

| VERB | Path | Authority | Request | Response | Purpose | Line |
|---|---|---|---|---|---|---|
| GET | `/webhooks/whatsapp` | **PUBLIC (permitAll)** | (query: mode, token, challenge) | `String` | Webhook verification handshake | 58 |
| POST | `/webhooks/whatsapp` | **PUBLIC (permitAll)** | `byte[]` | - | Receive inbound messages and delivery statuses | 78 |

## Part 2 — Widget feeds

There is **no dashboard or analytics controller** in the codebase. The authority `ANALYTICS_READ` is defined and granted to every role (`src/main/java/com/bento/crm/common/model/Permission.java:83`) but no `@PreAuthorize` references it. No code implements customer scoring, payment prediction, budgets, cash scenarios or payroll (a repository-wide search for `predict`, `score`, `budget`, `scenario`, `runway`, `payroll`, `dso`, `delay` finds only unrelated hits in tax rules, rate limiting and WhatsApp pacing). The finance widgets therefore lean on four existing feeds:

| Feed | Endpoint | Authority | Roles that have it |
|---|---|---|---|
| Bank and cash dashboard with 90-day forecast | `GET /bank/dashboard` | `PAYMENTS_READ` | ADMIN, MANAGER |
| Cash register balance | `GET /cash/register` | `PAYMENTS_READ` | ADMIN, MANAGER |
| Receivables / payables aging | `GET /invoices/aging?type=CUSTOMER\|VENDOR` | `INVOICES_READ` | ADMIN, MANAGER |
| Partner balances from the ledger | `GET /ledger/partners/balances` | `LEDGER_READ` | ADMIN, MANAGER |

SALESPERSON, SUPPORT and VIEWER hold none of these authorities, so a finance dashboard renders nothing for them unless new endpoints are guarded by `ANALYTICS_READ`.

Serialization warning: there is no global Jackson naming strategy. Records and most finance DTOs serialize in **camelCase** (`totalBalance`, `balanceDue`); `PageResponse`, `ApiError`, user, invitation and auth DTOs use explicit **snake_case** `@JsonProperty` names (`total_elements`, `display_name`). Null fields are omitted (`spring.jackson.default-property-inclusion`, `application.yml:49`).

### Shared feed reference

**`GET /bank/dashboard`** — `bank/controller/BankController.java:64` → `bank/service/CashService.java:47`. No parameters. Response `BankDtos.Dashboard` (`bank/dto/BankDtos.java:87-103`):

| Field | Type | Meaning |
|---|---|---|
| `totalBalance` | BigDecimal | Sum of `balance` over active bank accounts |
| `accounts[]` | `Account{id: UUID, name, bank: enum, accountNumber, currency, openingBalance: BigDecimal, openingDate: LocalDate, active: boolean, balance: BigDecimal, lastTransactionDate: LocalDate, unmatched: long}` | `balance` = opening balance + sum of imported transactions since the opening date (`bank/service/BankService.java:73-90`) |
| `unmatched`, `uncategorized` | long | Transactions still to reconcile / categorize |
| `months[]` | `Month{month: "YYYY-MM", inflow, outflow}` | Exactly 6 entries, current month last; own-account transfers and ignored lines excluded (`CashService.java:56-74`) |
| `outflowByCategory[]` | `CategoryTotal{category, amount}` | Outflows of the last 90 days by category |
| `forecast` | `Forecast{from: LocalDate, startBalance, horizons[], weeks[], lowestBalance, lowestWeek: LocalDate, items[], recurringMonthly[]}` | See below |
| `forecast.horizons[]` | `Horizon{days: 30\|60\|90, inflow, outflow, endBalance}` | Projected balance at each horizon |
| `forecast.weeks[]` | `Week{weekStart: LocalDate, inflow, outflow, balance}` | 13 weeks from the Monday of the current week, running balance |
| `forecast.items[]` | `ForecastItem{date: LocalDate, kind, label, amount (signed), invoiceId: UUID}` | `kind` is `RECEIVABLE`, `PAYABLE`, `RECURRING_INVOICE` or `RECURRING_COST`; sorted by date; **truncated to the first 100** (`CashService.java:194`) while horizons and weeks are computed on the full list |
| `forecast.recurringMonthly[]` | `CategoryTotal{category, amount}` | Monthly average of recurring cost categories seen in at least 2 of the last 3 full months |

Forecast sources (`CashService.java:87-196`): open invoices and bills with status `SENT`, `PARTIALLY_PAID` or `OVERDUE` at `scheduled_payment_date`, else `due_date`, else `invoice_date + 30` (late ones are moved to today); active recurring invoices at `nextRunDate + paymentTermsDays`; recurring costs from bank categories `SALARIES, SOCIAL_CHARGES, RENT, UTILITIES, TELECOM, SOFTWARE, LOAN, BANK_FEES` (`bank/service/BankCategories.java:21`). Horizon is hard-coded to 90 days. Cost: about six SQL aggregates plus loading every recurring invoice of the organization, computed on every call, no cache. Freshness: bank data is only as fresh as the last **uploaded or emailed statement** — there is no live bank connection. The cash register is not included in `totalBalance` or the forecast start.

**`GET /cash/register`** — `ledger/controller/CashController.java:27` → `ledger/service/CashRegisterService.java:50`. Response `CashRegister{balance: BigDecimal, accountId: UUID, accountCode: String}`: the ledger balance of the cash account (one SQL sum, live).

**`GET /invoices/aging?type=CUSTOMER|VENDOR`** (default `CUSTOMER`) — `invoice/controller/InvoiceController.java:120` → `invoice/service/AgingService.java:64`. Response `AgingReport` (`invoice/dto/AgingReport.java:19-56`):

| Field | Type | Meaning |
|---|---|---|
| `type`, `asOf` | enum, LocalDate | `asOf` is today in the organization's billing zone |
| `invoiced`, `paid`, `pending`, `late` | BigDecimal | Totals over every issued (non-draft, non-credit-note) invoice of that type, all time; `pending` = owed and not yet due, `late` = owed and past due |
| `buckets[]` | `Bucket{key, amount, count: int}` | Keys `CURRENT, D1_30, D31_60, D61_90, D90_PLUS`; `count` = number of open invoices |
| `partners[]` | `PartnerRow{partnerId: UUID, name, current, d1to30, d31to60, d61to90, d90plus, total: BigDecimal, openInvoices: int, oldestDaysLate: int, nextScheduledPayment: LocalDate}` | Only partners with an open balance, largest first |
| `advances[]`, `advancesTotal`, `netBalance` | `Advance{kind, id, partnerId, partnerName, number, date, amount}`, BigDecimal, BigDecimal | `netBalance` = `pending + late − advancesTotal` |

No date or period filter. Cost: loads **all** issued invoices of the type into memory plus two grouped sums (`AgingService.java:68-79`); fine for small tenants, linear in invoice count.

**`GET /ledger/partners/balances`** — `ledger/controller/LedgerStatementsController.java:88` → `ledger/service/LedgerPartnerService.java:137`. Query: `type` (customer or supplier), `from`, `to` (ISO dates), `search`, `onlyOpen`, `page`, `size` (default 50, max 1000). Response `PartnerBalances{type, from, to, items[], totals, page, size, total_elements, total_pages}` with `PartnerBalance{partnerId, partnerName, opening, debit, credit, closing, advances, overdue: BigDecimal, aging: Aging{current, d30, d60, d90, over90}}` (`ledger/dto/LedgerStatementDtos.java:50-62`). This is the only receivables feed that accepts a period.

### a. Hero figure "projected cash"

- **Covered** by `GET /bank/dashboard` (+ `GET /cash/register` when cash on hand should be included).
- Cash today: `totalBalance` (bank) + `CashRegister.balance` (cash).
- Projected: `forecast.horizons[i].endBalance` for 30, 60 or 90 days — this already equals bank balance + open receivables − open payables + recurring invoices − recurring costs due inside the horizon.
- Simple "balances + open receivables − open payables" with no horizon: `totalBalance + cash + aging(CUSTOMER).netBalance − aging(VENDOR).netBalance` (three calls).
- Limits: forecast start excludes the cash register; horizon fixed at 90 days; single currency assumed (accounts carry a `currency` field but balances are summed as-is).

### b. Four KPI cards with delta vs previous period

| KPI | Source today | Delta available? |
|---|---|---|
| Days of runway | Not returned. Derive: `(totalBalance + cash) ÷ (average of (months[].outflow − months[].inflow) over the last 3 full months ÷ 30)` from `GET /bank/dashboard` | Only approximately: the 6 `months` allow "last 3 vs prior 3" burn, but no historical balance exists to recompute the prior runway |
| Total open receivables | `GET /invoices/aging?type=CUSTOMER` → `pending + late` (or `netBalance` net of advances) | No |
| Count of overdue invoices | Same call → sum of `buckets[].count` for `D1_30…D90_PLUS`. Alternative `GET /invoices?type=CUSTOMER&status=OVERDUE&size=1` → `total_elements`, but the `OVERDUE` status is flipped by a daily job (`invoice/service/BillingScheduler.java:60`, `invoice/repository/InvoiceRepository.java:56`) and partially paid late invoices keep `PARTIALLY_PAID`, so the aging count is the accurate one | No |
| Liquidity ratio | `(totalBalance + cash + aging(CUSTOMER).pending + late) ÷ (aging(VENDOR).pending + late)` — three calls, client-side | No |

The only endpoints that return a previous-period comparison are `GET /partners/stats/leads` (`LeadKpiResponse{total, new_this_month, previous_month, monthly_series: long[12]}`, `partner/dto/LeadKpiResponse.java`) and the statements `GET /ledger/statements/cpc?comparative=true` / `bilan?comparative=true` (`prior` columns). Neither is a cash KPI.

- **Gap (delta only).** Smallest addition: `GET /finance/kpis?days=30` (authority `PAYMENTS_READ` or the unused `ANALYTICS_READ`), response:

```json
{ "asOf": "2026-12-04", "previousAsOf": "2026-11-04",
  "cash":            { "value": 0, "previous": 0 },
  "runwayDays":      { "value": 0, "previous": 0 },
  "openReceivables": { "value": 0, "previous": 0 },
  "overdueInvoices": { "value": 0, "previous": 0 },
  "liquidityRatio":  { "value": 0, "previous": 0 } }
```

  Reuse: the balance SQL of `BankService.accounts()` with `booking_date <= asOf`; `LedgerPostingService.balance(orgId, accountId, asOf)` which already takes an as-of date (`ledger/service/LedgerPostingService.java:187`); the loop of `AgingService.report` with `today` turned into a parameter and payments filtered on `payment.payment_date <= asOf`; the monthly inflow/outflow SQL of `CashService.dashboard()` for the burn rate.

### c. "Financial health" distribution (0–100 score, 5 bands)

- No customer score, rating or payment-behaviour statistic exists anywhere (`CustomerCardResponse` is legal identity data only: ICE, IF, RC, addresses — `partner/dto/CustomerCardResponse.java`).
- Closest data: `GET /invoices/aging?type=CUSTOMER` → `partners[]` (bucket amounts, `openInvoices`, `oldestDaysLate`) and `GET /ledger/partners/balances?type=customer&onlyOpen=false&size=1000` → `closing`, `overdue`, `aging` per partner. A client-side score such as `100 − 100 × weightedOverdue ÷ total` can be computed from either.
- Limits: the aging list only contains customers with an open balance (customers who always pay are absent; total customer count is `GET /partners/type/CUSTOMER?size=1` → `total_elements`). Historical behaviour (average days late on settled invoices) is not exposed in aggregate; per partner it could be rebuilt from `GET /partners/{partnerId}/ledger` (`closedInvoices[].paymentDate` vs `dueDate`) at one call per customer, which is too expensive for a distribution.
- **Gap.** Smallest addition: `GET /partners/health?type=CUSTOMER` (authority `INVOICES_READ`), response:

```json
{ "asOf": "2026-12-04", "customers": 0,
  "bands": [ { "key": "CRITICAL", "from": 0, "to": 20, "count": 0, "share": 0.0 } ],
  "histogram": [0],
  "partners": [ { "partnerId": "uuid", "name": "", "score": 0, "openTotal": 0, "overdueTotal": 0,
                  "oldestDaysLate": 0, "avgDaysLate": 0, "settledInvoices": 0 } ] }
```

  `histogram` holds 100 integers (customers per score point) for the thin bars. Reuse `AgingService.report(CUSTOMER).partners` for the open side and one grouped query on `invoice` joined to `payment` (`max(payment_date) − due_date` per settled invoice, averaged per `partner_id`). Do not use `invoice.paid_at` for this: it is stamped with the time the invoice was marked paid, not the payment date (`invoice/service/InvoiceService.java:219`).

### d. Survey-style step chart (headline % + 3 categories)

- **Covered (by amount)** by `GET /invoices/aging?type=CUSTOMER`: headline `paid ÷ invoiced`; three categories `paid`, `pending` (unpaid, not yet due), `late` (unpaid, past due). By count for the open side: `buckets[].count`.
- Not available: "paid on time" vs "paid late" (no settled-invoice timing statistic) and any period filter (the report is all-time). If the split on-time/late is required it comes for free with the query proposed in (c).
- Alternative already available — deal win rate: `GET /deals?stage=CLOSED_WON&size=1`, `…stage=CLOSED_LOST…`, `…stage=OPEN…` → `total_elements` each (`deal/controller/DealController.java:79`; stages `OPEN, PO_SENT, AWAITING_DELIVERY, AWAITING_INVOICING, INVOICED, PAID, OVERDUE, CLOSED_WON, CLOSED_LOST`, `deal/model/Deal.java:115`). Three cheap count queries, authority `DEALS_READ` (all roles except SUPPORT).

### e. Dark gauge card (one % + 3 legend items)

- **Covered** by `GET /invoices/aging?type=CUSTOMER`: collection rate = `paid ÷ invoiced`; legend = `paid`, `pending`, `late`.
- Task completion is not directly available: `GET /tasks` filters only on `relatedEntityType`, `relatedEntityId`, `assignedToUserId` (`task/controller/TaskController.java:49`), no `status` filter and no counts; the client would have to page through all tasks and count `status` (`TODO, IN_PROGRESS, DONE, BLOCKED`). Quota attainment: no quota or target concept exists.

### f. Trend card (headline + ~60-point series)

| Candidate | Points | Notes |
|---|---|---|
| `GET /bank/dashboard` → `months[]` | 6 monthly (inflow, outflow) | Cheapest; too few points |
| `GET /partners/stats/leads` → `monthly_series` | 12 monthly (lead count) | Not financial |
| `GET /bank/transactions?accountId=&from=&to=&size=200` → `content[].balanceAfter`, `bookingDate` | One per transaction, max 200 per page | Client keeps the last `balanceAfter` per day per account; `balanceAfter` comes from the statement and may be null for some parsers; multiple accounts must be summed client-side |
| `GET /ledger/general-ledger?accountId=<bank or cash ledger account>&from=&to=` → `accounts[].lines[].balance` | One per ledger line | Needs `LEDGER_READ`; only validated bank lines are posted |

- **Gap for a true 60-point series.** Smallest addition: `GET /bank/balance-history?from=&to=&granularity=day|week|month&accountId=` (authority `PAYMENTS_READ`), response `{ "from": "", "to": "", "granularity": "day", "points": [ { "date": "", "balance": 0, "inflow": 0, "outflow": 0 } ] }`. Reuse the opening-balance logic of `BankService.accounts()` (`bank/service/BankService.java:73-90`) and the grouped inflow/outflow SQL of `CashService.dashboard()` (`CashService.java:59-70`) with `GROUP BY booking_date`, accumulating a running balance.

### g. Alerts popover

- **Covered for list / read state** by `NotificationController` (`notification/controller/NotificationController.java`):
  - `GET /notifications` (`Pageable`: `page`, `size`, `sort`) → `PageResponse<Notification>`, newest first, current user only. "View all" is the same call with paging.
  - `POST /notifications/{id}/read` → the updated `Notification`.
  - `POST /notifications/read-all` → 204.
  - `POST /notifications` (`ADMIN_ACCESS` or `USERS_WRITE`) → create one for a colleague.
- The entity itself is returned (`notification/model/Notification.java` + `common/model/BaseTenantEntity.java`), camelCase: `id: UUID`, `organizationId: UUID`, `recipientUserId: UUID`, `type: DEAL|LEAD|TASK|TICKET|SYSTEM|MENTION|WHATSAPP|INVITATION`, `title: String`, `message: String`, `relatedEntityType: String`, `relatedEntityId: UUID`, `isRead: Boolean`, `createdAt: Instant` (age), `updatedAt`, `createdBy`, `updatedBy`, `version: Long`, `deletedAt`.
- Mapping: title = `title`, subtitle = `message`, age = `createdAt`, unread dot = `!isRead`.
- Missing conveniences: no unread-count endpoint and no `unread` filter (count on the fetched page, or add `GET /notifications/unread-count`); no SSE stream for notifications (delivery is polling, or mobile push via `POST /devices`).
- Who writes notifications today: assignment events for deals, leads, tasks and tickets (`notification/event/`), low-stock (`stock/service/StockService.java:579`, `relatedEntityType` `PRODUCT`), supplier bills due (`invoice/service/SupplierBillService.java:199`, `SUPPLIER_BILLS`), invoice paid online (`payment/service/PaymentLinkService.java:375`, `INVOICE`), WhatsApp inbound message / outreach pause / disconnect (`whatsapp/service/WaIngestService.java:312`, `WaOutreachGuard.java:278`, `WaSessionService.java:264`), and cross-organization invitations (`invitation/service/InvitationService.java:437`).
- Accept / Decline rows:

| Actionable item | How it is listed | Accept | Decline |
|---|---|---|---|
| Invitation to another organization | Notification `type=INVITATION`, `relatedEntityType="INVITATION"`, `relatedEntityId` = invitation id; also `GET /invitations/my-pending` | `POST /invitations/{id}/accept-logged-in` → `LoginResponse` (**new tokens, the session switches organization**) | **None** — only the inviter can `POST /invitations/{id}/revoke` |
| WhatsApp draft awaiting approval | Not a notification; drafts appear as messages in `GET /whatsapp/conversations/{id}/messages` | `POST /whatsapp/messages/{id}/approve` (`WHATSAPP_SEND`) | `DELETE /whatsapp/messages/{id}` |
| Bank journal lines to validate | Not a notification; `GET /bank/journal` → `summary.toValidate` | `POST /bank/journal/validate` (`PAYMENTS_WRITE`) | `POST /bank/transactions/{id}/ignore` |
| Inbound documents to review | Not a notification; `GET /inbound/documents/counts` → map of status → count | `POST /inbound/documents/{id}/book` | `POST /inbound/documents/{id}/ignore` |
| Expense reports | No approval step exists: statuses are `DRAFT, POSTED, REIMBURSED, CANCELLED` (`expense/model/ExpenseReport.java:27`) and nothing notifies | — | — |

- **Gap (small).** `POST /invitations/{id}/decline` for the invitee (mirror of `acceptForLoggedInUser`, `invitation/service/InvitationService.java:298`, setting the status the way `revoke` does). Everything else in the popover works today.
- Observation: `NotificationService.markRead` looks the notification up by organization and id only (`notification/service/NotificationService.java:109-115`), not by recipient, so any member can mark a colleague's notification read if they know its id.

### h. Prediction table (open invoices with predicted payment date and confidence)

- No prediction exists. The `ai` package is supplier-document extraction only (`ai/DocumentExtractor.java`, `LlmDocumentExtractor.java`); the assistant (`POST /assistant/chat`, `assistant/AssistantService.java:64`) returns free text `ChatResponse{reply, proposals[], lookedUp[]}` backed by lookup tools (`search_contacts, contact_overview, list_invoices, finance_summary, list_deals, list_tasks, stock_levels, documents_to_review, propose_task, propose_invoice_reminders` in `assistant/AssistantTools.java`) — not a structured feed.
- Closest real data:
  - `GET /bank/dashboard` → `forecast.items[]` with `kind=RECEIVABLE`: `date` (expected = scheduled date, else due date, else invoice date + 30; late ones = today), `label` ("number customer"), `amount`, `invoiceId`. Capped at 100 items across all kinds and at 90 days.
  - `GET /invoices?type=CUSTOMER&status=SENT` (repeat for `PARTIALLY_PAID`, `OVERDUE`; one status per call) → `InvoiceResponse` with `invoiceNumber`, `partnerId`, `customerName`, `dueDate`, `scheduledPaymentDate`, `total`, `amountPaid`, `balanceDue`, `reminderCount`, `lastReminderAt` (`invoice/dto/InvoiceResponse.java`).
- **Gap.** Smallest addition: `GET /invoices/payment-predictions?type=CUSTOMER` (authority `INVOICES_READ`), response:

```json
[ { "invoiceId": "uuid", "invoiceNumber": "", "partnerId": "uuid", "customerName": "",
    "dueDate": "", "balanceDue": 0, "predictedPaymentDate": "", "confidence": 0.0,
    "basis": { "settledInvoices": 0, "avgDaysLate": 0, "stdDevDays": 0 } } ]
```

  Statistical, no model needed: predicted = `dueDate + avgDaysLate(partner)`, confidence from the sample size and spread. Reuse `InvoiceRepository.findIssuedByType` and `AgingService.paidByInvoice` / `creditedByInvoice` for the open list, plus the per-partner "days late on settled invoices" query from (c).

### i. Scenario planner

- **Base case, 90 days: covered** by `GET /bank/dashboard` → `forecast` (`weeks[]` 13 weekly closing balances, `horizons[]`, `lowestBalance`, `lowestWeek`, dated `items[]`). A daily closing balance can be rebuilt client-side as `startBalance + cumulative(items[].amount)`, exact only while there are fewer than 100 items. "Floor breached" date = first day the running balance drops under the user's floor (the server only gives the lowest week).
- Ranges: 1m and 3m fit. **6m, 1y and "all" do not**: the 90-day end is hard-coded (`CashService.java:88`, `HORIZONS`, `WEEKS`).
- Inputs available to extend the projection client-side:
  - `GET /recurring-invoices?type=` → `RecurringInvoiceResponse{frequency: WEEKLY|MONTHLY|QUARTERLY|YEARLY, intervalCount, startDate, endDate, nextRunDate, status, paymentTermsDays, total, …}`.
  - `GET /tax-calendar/deadlines?from=&to=&companyOnly=true&status=TODO` → `Deadline{kind: TVA|IS_INSTALLMENT|IS_RETURN|IR_SALARIES|CNSS|IR_ANNUAL_SALARIES, dueDate, status, amount, overdue, …}`; `amount` is entered by hand and usually null until filled. Tax deadlines are **not** part of the server forecast.
  - `GET /invoices/aging?type=VENDOR` → `partners[].nextScheduledPayment`; `PATCH /invoices/{id}/payment-schedule` moves a bill's expected date (this is the one existing way to "apply" a timing assumption to the forecast).
  - `GET /expenses/summary?from=&to=` → `Summary{total, vat, count, byCategory[]}`.
  - Payroll: no module. Salaries appear only as the bank category `SALARIES` averaged into `forecast.recurringMonthly`. Budget: none.
- Persistence: **none**. There is no scenario, assumption, budget or generic user-preference store; "save scenario" and "apply to forecast" have nowhere to go.
- **Gap.** Two additions:
  1. `GET /bank/forecast?days=30..366&scenarioId=` (authority `PAYMENTS_READ`) → the existing `Forecast` plus `days: [ { "date": "", "inflow": 0, "outflow": 0, "balance": 0 } ]`, `floorBreachedOn`, and untruncated `items`. Implementation is `CashService.forecast(orgId, start, today)` with `end`, the horizon list and the week count turned into parameters; optionally add `TODO` tax deadlines with an amount as items of kind `TAX`.
  2. `GET/POST/PUT/DELETE /cash-scenarios` (new table) → `{ id, name, floor, applied: boolean, assumptions: [ { id, label, kind: "MONTHLY"|"ONE_OFF", amount, startDate, endDate, enabled } ] }`. "Apply to forecast" sets `applied`, and `CashService.forecast` appends the enabled assumptions as items of kind `SCENARIO`. Until this exists, scenarios can only live in browser storage.

### j. Avatar stack with "+N" and "Add manager"

- **Covered.**
  - `GET /users/directory` — any signed-in user (`identity/controller/UserController.java:57`) → `List<UserDirectoryEntryDto>{id, display_name, initials, avatar_color, team_id, is_active}`. No `role` field, so it cannot be filtered to managers.
  - `GET /users` (`USERS_READ`: ADMIN, MANAGER; `Pageable`) → `PageResponse<UserResponseDto>{id, organization_id, email, display_name, initials, avatar_color, role, team_id, is_active, phone, job_title, language, last_active_at}`. Use this when the stack must show managers only; `total_elements` gives "+N".
  - `POST /invitations` (`USERS_WRITE`: ADMIN only) body `CreateInvitationRequest{email (required), role (required: ADMIN|MANAGER|SALESPERSON|SUPPORT|VIEWER), team_id, display_name, job_title, language (en|fr|ar)}` → 201 `InvitationResponse{id, organization_id, organization_name, email, role, team_id, team_name, display_name, job_title, language, status, expires_at, accepted_at, revoked_at, accepted_user_id, last_sent_at, send_count, invited_by, invited_by_name, token}`. "Add manager" = this call with `role: "MANAGER"`.
  - `GET /invitations` (`USERS_READ`) lists pending ones; `POST /invitations/{id}/resend`, `/revoke`, `PATCH /invitations/{id}`.
- There is no avatar image: users carry `initials` + `avatar_color` only. The button must be hidden for roles without `USERS_WRITE`.

### k. Footer "Updated HH:MM" and "N sources in sync"

- No aggregated integration-status endpoint. No server-side "last refreshed" timestamp on the finance feeds (`AgingReport.asOf` and `Forecast.from` are dates, and the data is computed live per request), so "Updated HH:MM" is the client's fetch time.
- **Covered by composition** (count client-side):

| Source | Endpoint | Authority | "In sync" signal |
|---|---|---|---|
| Bank accounts | `GET /bank/accounts` (or `accounts[]` inside `/bank/dashboard`) | `PAYMENTS_READ` | `active` and `lastTransactionDate` recent; `unmatched` backlog. `GET /bank/statements?accountId=` → `Import.createdAt`, `periodEnd`, `balanceMismatch` for the last import. Bank data is statement uploads, not a live feed |
| Inbound mailboxes | `GET /inbound/settings` | `INVOICES_READ` or `PAYMENTS_READ` | `mailboxes[]{id, kind, address, allowedSenders, autoBook, active}`, `aiEnabled`, `whatsappDocuments`. `GET /inbound/documents/counts` for the review backlog. No "last received" timestamp |
| WhatsApp account | `GET /whatsapp/account` | `CAMPAIGNS_READ` | `WaAccountResponse{id, provider, displayPhoneNumber, status, qualityRating, hasAccessToken, sessionState, linkedPhone, outreachPausedUntil, reachoutLockedUntil}`; returns 200 with an empty body when no account exists. `GET /whatsapp/account/session` (`WHATSAPP_ADMIN`) adds `state`, `linkedAt`, `lastSeenAt`, `error`, `botConfigured` |
| Online payments | `GET /payment-settings` | `PAYMENTS_READ` | Configured provider |
| Assistant / push | `GET /assistant/status` → `{enabled}`, `GET /devices/push-status` | authenticated | Feature availability flags |

- Optional small addition if one call is preferred: `GET /integrations/status` → `[ { "key": "BANK|INBOUND_EMAIL|WHATSAPP|PAYMENTS", "label": "", "connected": true, "lastActivityAt": "" } ]`, reusing `BankService.accounts()`, the inbound settings service, `WaAccountRepository.findByOrganizationId` and the payment settings service.

### Widget coverage summary

| Widget | Status | Endpoint(s) or smallest addition |
|---|---|---|
| a. Projected cash | Covered | `GET /bank/dashboard` (+ `GET /cash/register`) |
| b. KPI cards | Values covered, delta is a gap | `GET /bank/dashboard` + `GET /invoices/aging` ×2; add `GET /finance/kpis?days=` for previous-period values |
| c. Financial health distribution | Gap | Add `GET /partners/health`; closest today `GET /invoices/aging` `partners[]` |
| d. Step chart | Covered (by amount) | `GET /invoices/aging` (`paid`, `pending`, `late` ÷ `invoiced`) |
| e. Gauge | Covered | `GET /invoices/aging` (collection rate) |
| f. Trend ribbon | Partial (6 monthly points) | `GET /bank/dashboard` `months[]`; add `GET /bank/balance-history` for 60 points |
| g. Alerts popover | Covered except decline | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `POST /invitations/{id}/accept-logged-in`; add `POST /invitations/{id}/decline` |
| h. Prediction table | Gap | Add `GET /invoices/payment-predictions`; closest today `forecast.items[]` |
| i. Scenario planner | Base 90 days covered; long ranges and persistence are gaps | `GET /bank/dashboard` `forecast`; add `GET /bank/forecast?days=` and `/cash-scenarios` CRUD |
| j. Avatar stack / Add manager | Covered | `GET /users/directory` or `GET /users`, `POST /invitations` |
| k. Sync footer | Covered by composition | `GET /bank/accounts`, `GET /inbound/settings`, `GET /whatsapp/account` |

## Part 3 — Cross-cutting conventions

### 3.1 Authentication and tenancy

- **Scheme:** stateless JWT bearer. `Authorization: Bearer <access token>` (`auth/filter/JwtAuthFilter.java:53-56`). A `?token=` query parameter is accepted as a fallback for the access token (`JwtAuthFilter.java:57-58`) — this is what `EventSource` streams and inline file/PDF links use.
- **No organization header.** The tenant comes from the `org` claim of the access token (`common/config/TenantFilterInterceptor.java:166-198`), which sets `TenantContext` and enables the Hibernate `organizationFilter` (lines 149-152). A missing or invalid context on a non-public path returns 401 with `{"error":"Missing or invalid organization context"}`.
- **Access token claims** (`auth/service/JwtService.java:37-44`): subject = user id, `org`, `role`, `authorities` (the role's permissions, baked in at issue time — a role change takes effect on the next refresh).
- **Lifetimes:** env keys `JWT_ACCESS_TOKEN_EXPIRY` and `JWT_REFRESH_TOKEN_EXPIRY` (code defaults in `common/config/JwtProperties.java:23-24`: 15 minutes and 30 days).
- **Login:** `POST /auth/login` body `{email, password, organization_id?}` → `LoginResponse{access_token, refresh_token, token_type, expires_in, user}`. An email + password that matches accounts in several organizations returns 409 with `ApiError.organizations[]` to choose from (`common/exception/GlobalExceptionHandler.java:85-99`).
- **Refresh:** `POST /auth/refresh` with body `{refresh_token}` or the `refreshToken` cookie (httpOnly, SameSite=Lax, path `/api/v1/auth`; `auth/controller/AuthController.java:43-91`). Refresh tokens rotate; a just-rotated token is still accepted for a short grace window (env key `JWT_REFRESH_REUSE_GRACE_MS`, `auth/service/AuthService.java:59-61`). `POST /auth/logout` clears the cookie.
- **Organization switch:** `POST /invitations/{id}/accept-logged-in` returns a fresh `LoginResponse` for the target organization.
- **Personal API tokens** (`/api-tokens`): sent as the same bearer header, never in the URL; restricted to an allow-list of paths — WhatsApp inbox, `GET /partners`, `GET /partners/{id}`, `GET /api-tokens/me`, `/mcp` (`apitoken/security/ApiTokenPaths.java:18-29`) — and narrowed to the token's scopes. `/mcp` (Spring AI MCP server, `mcp/McpConfig.java`) accepts API tokens only.
- **Client portal:** separate portal JWT with claims `org` and `partner`, single authority `PORTAL_CLIENT` (`portal/PortalPrincipal.java:16`); staff tokens are not accepted on `/portal/**` and portal tokens open nothing else.
- **CORS:** allowed origins from env key `CORS_ALLOWED_ORIGINS` plus built-in patterns; credentials allowed; exposed headers `Authorization`, `X-Rate-Limit-Remaining`, `X-Rate-Limit-Retry-After-Seconds`, `Set-Cookie` (`SecurityConfig.java:130-153`).
- **Rate limiting:** Bucket4j filter, toggled by `app.rate-limit.enabled`; signed-in traffic is limited per user at 300 requests per minute (`common/config/RateLimitConfig.java:39-47`), with separate per-IP budgets for anonymous, login and refresh calls. A dashboard that fans out to several feeds per widget should stay well under this.

### 3.2 Roles and authorities

Roles: `ADMIN, MANAGER, SALESPERSON, SUPPORT, VIEWER` (`common/model/UserRole.java`). Authorities: enum `Permission` (`common/model/Permission.java:13-102`); mapping in `Permission.forRole` (lines 106-176). There are no per-user overrides.

| Authority group | ADMIN | MANAGER | SALESPERSON | SUPPORT | VIEWER |
|---|---|---|---|---|---|
| `PARTNERS_` READ / CREATE / WRITE / DELETE | all | R C W | R C W | R W | R |
| `DEALS_` R / C / W / D | all | R C W | R C W | — | R |
| `DEAL_ACTIVITIES_` R / C / W / D | all | R C W | R C W | — | R |
| `PROPOSALS_` R / C / W / D | all | R C W | R C W | — | R |
| `PURCHASE_ORDERS_` R / C / W / D | all | R C W | — | — | — |
| `INVOICES_` R / C / W / D | all | R C W | — | — | — |
| `PAYMENTS_` R / C / W / D | all | R C W | — | — | — |
| `TICKETS_` R / C / W / D | all | R W | — | R C W | R |
| `TASKS_` R / C / W / D | all | R C W | R C W | R C W | R |
| `CAMPAIGNS_` R / C / W / D | all | R C W | — | — | — |
| `AUTOMATION_RULES_` R / C / W / D | all | R C W | — | — | — |
| `USERS_READ`, `USERS_WRITE` | both | READ | — | — | — |
| `TEAMS_` READ / WRITE / CREATE / DELETE | all | READ, WRITE | — | — | — |
| `GROUPS_` R / C / W / D | all | R C W | R | R | R |
| `FILES_READ`, `FILES_WRITE` | both | both | both | both | READ |
| `ANALYTICS_READ` (unused by any endpoint) | yes | yes | yes | yes | yes |
| `WHATSAPP_READ` | yes | yes | yes | yes | yes |
| `WHATSAPP_READ_ALL` | yes | yes | — | — | — |
| `WHATSAPP_SEND`, `WHATSAPP_DRAFT` | yes | yes | yes | yes | — |
| `WHATSAPP_ADMIN` | yes | — | — | — | — |
| `LEDGER_READ`, `LEDGER_WRITE` | yes | yes | — | — | — |
| `LEDGER_CLOSE` | yes | — | — | — | — |
| `API_TOKENS_MANAGE` | yes | yes | yes | yes | — |
| `ADMIN_ACCESS` | yes | — | — | — | — |

`PORTAL_CLIENT` is not in the enum; it is granted only to client-portal sessions.

### 3.3 Pagination

Three conventions coexist:

1. **Spring `Pageable`** on most list endpoints (marked "Pageable" in Part 1): query `page` (0-based), `size`, `sort=field,dir`. No `@PageableDefault` or `spring.data.web` override is declared, so Spring's defaults apply (size 20).
2. **Explicit `page` / `size` ints** on the newer finance endpoints (bank, cash, expense reports, delivery notes, inbound, drive, partner balances), each with its own default and cap — for example bank journal and transactions default 50, max 200 (`bank/controller/BankController.java:48-49`, `145-147`); partner balances default 50, max 1000.
3. **Cursor** for the WhatsApp inbox: `ConversationPage{items, nextCursor}` / `MessagePage{items, nextCursor}` with `cursor` / `before` and `limit`.

Envelope for 1 and 2: `PageResponse<T>{content, page, size, total_elements, total_pages}` (`common/dto/PageResponse.java`). `BankDtos.JournalPage` and `PartnerBalances` are the same shape with extra fields (`summary`; `items` + `totals` instead of `content`). A number of endpoints return a bare JSON array (`List<…>`), unpaged.

### 3.4 Error body

`@RestControllerAdvice` `common/exception/GlobalExceptionHandler.java` returns `ApiError` (`common/dto/ApiError.java`), RFC 7807-like, nulls omitted:

```json
{ "type": "https://api.example.com/errors/validation", "title": "Validation Failed", "status": 400,
  "detail": "...", "instance": "...", "timestamp": "2026-12-04T10:00:00Z",
  "validation_errors": [ { "field": "email", "message": "Email should be valid" } ],
  "organizations": [ ] }
```

| Exception | Status | Line |
|---|---|---|
| `MethodArgumentNotValidException` (bean validation; fills `validation_errors`) | 400 | 26 |
| `IllegalArgumentException`, unreadable body, argument type mismatch | 400 | 102, 161, 181 |
| `AuthenticationFailedException` | 401 | 69 |
| `AccessDeniedException` (missing authority) | 403 | 239 |
| `ResourceNotFoundException`, `NoResourceFoundException` | 404 | 53, 255 |
| `MultipleOrganizationsException` (fills `organizations`) | 409 | 85 |
| `IllegalStateException` (business rule), `DataIntegrityViolationException` | 409 | 118, 202 |
| `MaxUploadSizeExceededException` | 413 | 223 |
| `MissingTenantContextException`, any other `Exception` | 500 | 139, 271 |

Exception: errors raised inside the servlet filters (tenant, portal session, API token) bypass the advice and return the short form `{"error":"message"}` with 401 or 403 (`TenantFilterInterceptor.java:160-164`, `JwtAuthFilter.java:64-66`). Clients must handle both shapes.

### 3.5 File upload and download

- **Upload:** `multipart/form-data`, endpoints marked "multipart/form-data" in Part 1: `POST /files` (params `ownerEntityType`, `ownerEntityId`), `POST /drive/files` (`folderId`, `tags`, `partnerId`, `description`), `POST /bank/accounts/{id}/statements`, `POST /inbound/documents` (`kind`, `partnerId`), `POST /organizations/me/logo`, `POST /document-request-items/{id}/file`, `POST /portal/checklist-items/{id}/file`.
- **Size limit:** 15 MB enforced by the application (`file/service/LocalFileStorageService.java:36`), with the container limits set just above it under `spring.servlet.multipart.*` (`application.yml:39`); oversize → 400 from the service or 413 from the container.
- **Download:** `GET /files/{id}` streams a `Resource` with `Content-Disposition: attachment` (UTF-8 filename); `GET /files/public/{id}` streams inline without authentication (logos); `GET /drive/files/{id}/content?download=` toggles inline vs attachment; shared links via `GET /public/files/{token}` and `/download`.
- **Generated documents:** PDFs as `byte[]` with `application/pdf` (`/invoices/{id}/pdf`, `/proposals/{id}/pdf`, `/purchase-orders/{id}/pdf`, `/delivery-notes/{id}/pdf`, `/expense-reports/{id}/pdf`, `/ledger/partners/{partnerId}/statement.pdf`, `/invoice-template/preview`); spreadsheets under a `.xlsx` path suffix (`/ledger/statements/bilan.xlsx`, `cpc.xlsx`, `/ledger/partners/balances.xlsx`); `GET /ledger/export?from=&to=&format=` writes straight to the response.
- Storage is the local filesystem service (`LocalFileStorageService`); files are referenced elsewhere by `fileId: UUID`.

### 3.6 SSE / WebSocket

No WebSocket or STOMP anywhere. Two Server-Sent Events endpoints, both returning `SseEmitter`:

| Endpoint | Authority | Source |
|---|---|---|
| `GET /whatsapp/stream` (`text/event-stream`) | `WHATSAPP_READ` | `whatsapp/controller/WaInboxController.java:225`, `whatsapp/service/WaStreamService.java` |
| `GET /groups/{groupId}/stream` | `GROUPS_READ` | `identity/controller/GroupController.java:95`, `identity/service/GroupStreamService.java` |

Authenticate with `?token=<access token>` since `EventSource` cannot set headers; the 15-minute access token means the stream must be reopened after a refresh. There is **no stream for notifications or finance data**: the dashboard and the alerts popover have to poll. Mobile push exists separately (`POST /devices`, `DELETE /devices`, `GET /devices/push-status`).

### 3.7 OpenAPI

springdoc (`application.yml:139-146`, `common/config/OpenApiConfig.java`):

- Swagger UI: `/api/v1/swagger` (key `springdoc.swagger-ui.path`).
- Specs: `/api/v1/openapi` (key `springdoc.api-docs.path`), one per group at `/api/v1/openapi/{group}`.
- Groups: `agents` (paths `/whatsapp/**`, `/partners/**`, `/api-tokens/me`; shown first) and `full-api` (`/**`) — `OpenApiConfig.java:62-74`. Use `/api/v1/openapi/full-api` to generate a typed client.
- Security scheme `bearerAuth` (HTTP bearer, JWT).
- Coverage is uneven: 22 of the 62 controllers (225 of 484 endpoints) carry no `@Operation` summary — assistant, bank, cash, ledger (all three), fixed assets, expenses, expense reports, drive, public files, checklist, missions, delivery notes, tax calendar, inbound (both), client portal (all three), push and the Baileys webhook — so their spec entries are unnamed beyond the path and DTO schema.
