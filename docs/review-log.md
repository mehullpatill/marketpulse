# MarketPulse — Review Log

Backfilled 8 December 2026 from the current project status, approved documents, prior review evidence retained in this conversation, and the current repository. Historical per-task test counts or exact file inventories are marked unavailable rather than inferred.

## TASK-001 — Backend workspace
- **Date / commit:** 7 Dec 2026 (inferred from project sequence); `feat(backend): task-001 backend workspace` (not committed).
- **Tests:** Replica-set/Vitest smoke test required by plan; historical file/test count not retained in project-status.md.
- **Files:** Root `.gitignore`, `backend/package.json`, `backend/.env.example`, backend scaffold and test setup per plan; exact created-file inventory not retained.
- **Deviations / decisions:** No AI package; approved dependency list only. **Known limitation:** expected `backend/src/jobs/` scaffold is absent (project-status.md §7); task was only partly reviewed.
- **Approval:** No separate supervisor decision recorded.

## TASK-002 — Configuration and MongoDB lifecycle
- **Date / commit:** 7 Dec 2026 (inferred); `feat(backend): task-002 config and database` (not committed).
- **Tests:** Unit/replica-set tests required and status says current suite passes; historical task-specific file/test count not retained.
- **Files:** Config, DB lifecycle, timezone helper, transaction wrapper, server startup/shutdown and associated tests per plan; exact inventory not retained.
- **Deviations / decisions:** APP_TIMEZONE defaults to Asia/Kolkata; TRUST_PROXY is environment-configured. No known deviation recorded.
- **Approval:** Architecture and Addendum 2 decisions; no separate task-specific approval recorded.

## TASK-003 — Express middleware and security
- **Date / commit:** 7 Dec 2026 (inferred); `feat(backend): task-003 express security middleware` (not committed).
- **Tests:** Middleware/Supertest coverage required; current suite reported passing, but historical task-specific file/test count not retained.
- **Files:** Express app and security, CSRF, CORS, rate-limit, validation, error-handler middleware and utilities/tests per plan; exact inventory not retained.
- **Deviations / decisions:** Public tracking is excluded from CRM CSRF and uses exact-origin CORS; no known task deviation recorded.
- **Approval:** Approved API/security contract; no separate task-specific approval recorded.

## TASK-004 — Authentication
- **Date / commit:** 7 Dec 2026 (inferred); `feat(backend): task-004 authentication` (not committed).
- **Tests:** Auth/seed tests required; historical task-specific file/test count not retained.
- **Files:** User model, auth middleware/validators/service/controller/routes, Admin seed script and tests per plan; exact inventory not retained.
- **Deviations / decisions:** **Known limitation:** configurable JWT_EXPIRES_IN still differs from the fixed one-hour contract (project-status.md §7); task remains partly reviewed.
- **Approval:** Requirements and architecture baseline; no separate task-specific approval recorded.

## TASK-005 — Admin user management
- **Date / commit:** 7 Dec 2026 (inferred); `feat(backend): task-005 admin user management` (not committed).
- **Tests:** User-list/approval/rejection/manager tests required; historical task-specific file/test count not retained.
- **Files:** User validators, userAdminService, user controller/routes and tests per plan; exact inventory not retained.
- **Deviations / decisions:** Optional dependent-record preview is absent and deferred. No other deviation recorded.
- **Approval:** Requirements/auth matrix; no separate task-specific approval recorded.

## TASK-007 — Companies
- **Date / commit:** 7 Dec 2026 (inferred); `feat(backend): task-007 companies` (not committed).
- **Tests:** 13 test files, 64 tests passed on Node 22 after archive/restore follow-up (project-status.md §4).
- **Files:** Company model, validators, service, controller, routes, unit/integration tests; `backend/src/app.js`; later archive/restore service and integration-test follow-up.
- **Deviations / decisions:** Archive/restore initially had 501 placeholders; follow-up removed them. Sales Manager self-owned records and Company rename snapshot refresh follow approved B2/B6.
- **Approval:** Supervisor decisions B2 and B6; implementation independently reviewed per project record.

## TASK-008 — Contacts
- **Date / commit:** 8 Dec 2026 (inferred); `feat(backend): task-008 contacts` (not committed).
- **Tests:** 15 test files, 73 tests independently passed on Node 22 (project-status.md §4).
- **Files:** Contact model, validators, service, controller, routes, unit/integration tests; modified `companyService.js` (shared active-company helper) and `app.js`.
- **Deviations / decisions:** Four endpoints only (list/create/get/update); Contact deletion deferred to TASK-019 after Lead and Activity models exist. No Lead deletion or placeholder cleanup logic.
- **Approval:** Supervisor decision A4; B5 cleanup scope retained for later Contact deletion. Independently reviewed and accepted.

## TASK-009 — Leads
- **Date / commit:** 8 Dec 2026; `feat(backend): task-009 leads` (not committed).
- **Tests:** Focused: 2 test files, 8 tests passed. Full suite independently rerun: 17 test files, 81 tests passed on Node v22.23.3; `git diff --check` passed.
- **Files:** Lead model, validators, service, controller, routes, unit/integration tests; modified notificationService (optional transaction session and post-commit emit) and app route mount.
- **Deviations / decisions:** No Lead DELETE, Activity, Task or campaign attribution in this task. Actor-suppression rule: no `lead_assigned` to assigning actor; no `lead_status_changed` to status-changing actor, while their relevant Sales Manager still receives it. Two concurrency concerns were explicitly excluded from v1.
- **Approval:** User approved actor-suppression rule on 8 Dec 2026. Independently reviewed and accepted after verifying implementation and integration tests.

## TASK-013 — Notifications
- **Date / commit:** 7–8 Dec 2026 (inferred); `feat(backend): task-013 notifications` (not committed).
- **Tests:** Current suite passes; historical task-specific test-file/test count not retained. TASK-009 additionally verified sessionless notification callers remain compatible and transaction/post-commit behavior works.
- **Files:** Notification model, validators, service, controller, routes and tests per plan; exact historical inventory not retained. notificationService was subsequently modified in TASK-009.
- **Deviations / decisions:** Transaction-session persistence and explicit post-commit emission were added/reviewed in TASK-009 rather than independently completed in TASK-013. Status remains partly reviewed.
- **Approval:** Recipient-owned notification rule from approved auth matrix; TASK-009 actor-suppression rule approved by user.

## TASK-015 — Socket.IO
- **Date / commit:** 7–8 Dec 2026 (inferred); `feat(backend): task-015 socket authentication` (not committed).
- **Tests:** Current suite passes; historical task-specific test-file/test count not retained.
- **Files:** Socket authentication/room isolation and disconnect helper plus tests per plan; exact inventory not retained.
- **Deviations / decisions:** **Known limitation:** missing Socket.IO Origin is still allowed, contrary to contract/architecture (project-status.md §7); task remains partly reviewed.
- **Approval:** Architecture/API socket baseline; no separate task-specific approval recorded.

---

## Frontend TASK-004 — Campaigns (continued review evidence)
- The initial implementation report recorded 4 files / 19 tests. A subsequent strict calendar-date validation fix added two tests; the final independent full run is 4 files / 21 tests.
- No browser DOM or live API verification was performed. No commit or push was made as part of this task.

## Evidence policy
- Do not convert a task's current full-suite pass into a historical per-task test count.
- Do not infer exact historical file inventories where the surviving report/status does not enumerate them.
- Future entries must include actual command output, Node version, exact test files/counts, exact created/modified files, review findings, approved deviations/decisions, and known limitations.
- No commit or push is recorded for the backend tasks listed above. Frontend TASK-001 and TASK-002 commit details are recorded in their respective entries and project-status.md. Frontend TASK-003 is committed locally; push status is pending confirmation.


## TASK-010 — Public tracking and intent scoring
- **Date / commit:** 8 Dec 2026; `feat(backend): task-010 public tracking and scoring` (not committed).
- **Tests:** Independent full-suite run: Node v22.23.3; 19 test files, 91 tests passed, 0 failed, 0 skipped; exit code 0. `git diff --check -- backend/` passed.
- **Files created:** `Activity.js`, `trackingValidators.js`, `scoringService.js`, `trackingService.js`, `trackingController.js`, `trackingRoutes.js`, tracking unit/integration tests. **Modified:** `backend/src/app.js`.
- **Review fixes:** Event Activity, scoring, response snapshot and high-intent Notification persistence now share one transaction; Socket.IO emits post-commit. `occurredAt` requires timezone-qualified ISO-8601 on both public schemas. Rollback/retry and invalid-date tests added.
- **Deviations / decisions:** Campaign attribution, campaign-based open-lead deduplication, enquiry counting and campaign target claims explicitly deferred to TASK-011. No new dependencies. No implementation deviation found in reviewed scope.
- **Approval:** Existing approved requirements and B1–B4; independently reviewed and accepted 8 Dec 2026. No separate new product decision.
- **Known limitations:** TASK-010 does not implement campaign behavior; no TASK-010-specific unresolved limitation identified. Commit pending.


## Frontend TASK-001 — Application foundation and authentication
- **Date / commit:** 8 Dec 2026; included in the frontend milestone commit (hash recorded in `docs/project-status.md` after commit).
- **Tests:** Independent run: 1 test file, 3 tests passed; production build passed (127 modules). Agent-reported live integration: register, pending login, active login, `/me`, Socket.IO connection and logout passed against Express/Socket.IO with MongoMemoryReplSet.
- **Files:** Vite/React app scaffold, Tailwind setup, Axios API client, Auth Context, auth API, cookie-authenticated Socket.IO client, route guards, login/register/dashboard/placeholder pages, navigation/error utilities and unit test.
- **Review:** API DTOs, auth routes, cookie name and Socket.IO cookie authentication inspected against backend. No JWT browser storage. Accepted.
- **Known limitation:** Interactive browser DOM click-through not independently tested; no Atlas runtime verification.

## Frontend TASK-002 — Companies and Contacts
- **Date / commit:** 8 Dec 2026; included in the frontend milestone commit (hash recorded in `docs/project-status.md` after commit).
- **Tests:** Independent run: 2 test files, 7 tests passed; production build passed (140 modules). `git diff --check` clean. Agent-reported live API checks through Vite proxy verified Admin write flows, Marketing Manager read-only behavior, archive/restore and archived-company contact hiding.
- **Files:** Company/contact API clients, debounced-value hook, pagination and intent components, company/contact utilities, list/detail pages and create/edit modals, unit tests; route and navigation updates.
- **Review:** Role gates and payloads checked against backend validators/services and approved authorization rules. Contact filter URL synchronization fix inspected; Back/Forward state restoration and query-parameter preservation are implemented. Accepted.
- **Known limitations:** No independent browser click-through or browser-history test; contacts company dropdown fetches only the first 100 active accessible companies; company owner UI assignment omitted because there is no eligible-user lookup endpoint; Contact DELETE omitted because no backend endpoint exists.


## Frontend TASK-003 — Leads
- **Date / commit:** 8 Dec 2026; commit `2588204` (local until push is confirmed).
- **Independent tests:** `cd frontend && npm test` — 3 test files, 11 tests passed, 0 failed. `npm run build` — Vite production build passed, 145 modules transformed. `git diff --check` passed.
- **Agent-reported live API verification:** Vite proxy to backend with MongoMemoryReplSet: Admin user lookup 200, Lead create 201, list returned one Lead, Converted status set, Sales Rep reopen denied 403, Sales Manager reopen succeeded, Sales Manager self-assignment succeeded, note create 201, Marketing Manager Lead access denied 403. Browser DOM interaction was not run; live run not independently reproduced during review.
- **Files created:** `frontend/src/services/leadsApi.js`; `frontend/src/features/leads/leadUtils.js`, `LeadFormModal.jsx`, `LeadsListPage.jsx`, `LeadDetailPage.jsx`; `frontend/tests/unit/leads.test.js`. **Modified:** `frontend/src/app/routes.jsx`, `frontend/src/utils/navigation.js`, `frontend/tests/unit/companiesAndContacts.test.js`. No dependencies or backend files changed.
- **Review:** Compared API paths, query allowlist, DTOs, validators, role scopes, final-status handling, assignment rules and note DTOs against backend implementation and approved API/auth contracts. Campaign filter is a read-only `campaignId` query; create/edit payloads omit campaign attribution and server-controlled fields. Accepted.
- **Known limitations:** Sales Manager assignment choices limited to self/unassign because no direct-report lookup endpoint exists; Admin active-user lookup fetches only first 100 users. Company, contact and campaign filter lookups also fetch at most 100 records. No browser DOM or Atlas verification. These are documented scope limitations, not fabricated endpoints.


## Frontend TASK-004 — Campaigns
- **Date / commit:** 8 Dec 2026; uncommitted in working tree at acceptance.
- **Independent tests:** `cd frontend && npm test` — 4 test files, 21 tests passed, 0 failed. `npm run build` — Vite production build passed, 150 modules transformed. `git diff --check` passed.
- **Review fix:** Added `isValidCalendarDate()` using UTC round-trip verification. Rejects impossible month/day combinations and non-leap-year February 29; accepts leap-year February 29. Existing `YYYY-MM-DD` payload and end-date ordering preserved. Five focused cases added; implementation and tests independently inspected.
- **Files created:** `frontend/src/services/campaignsApi.js`; `frontend/src/features/campaigns/campaignUtils.js`, `CampaignFormModal.jsx`, `CampaignsListPage.jsx`, `CampaignDetailPage.jsx`; `frontend/tests/unit/campaigns.test.js`. **Modified:** `frontend/src/app/routes.jsx`, `frontend/src/utils/navigation.js`, `frontend/tests/unit/companiesAndContacts.test.js`. No dependencies or backend files changed.
- **Deviations / decisions:** Preserved `Asia/Kolkata` calendar-date formatting via `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })` to prevent UTC day-shift on `YYYY-MM-DD` date inputs. Sales roles are restricted in UI and `listCampaigns` API helper to metadata-only fields and do not call `/members`, `/report`, or `targetMetric` query filters.
- **Review / approval:** Independently reviewed against API contract, backend campaign implementation, validators and role rules. Accepted 8 Dec 2026.
- **Known limitations:** Browser DOM interaction and live `/api/campaigns` proxy verification were not run in this session; unit tests use Vitest in a Node environment with mocked `apiClient` calls.


## Frontend TASK-005 — Tasks Management
- **Date / commit:** 8 Dec 2026; uncommitted in working tree.
- **Tests:** `cd frontend && npm test` — 5 test files, 29 tests passed (including 8 new tests in `tests/unit/tasks.test.js`), 0 failed. `npm run build` — Vite production build passed, 155 modules transformed. `git diff --check` exited with code 0.
- **Files created:** `frontend/src/services/tasksApi.js`; `frontend/src/features/tasks/taskUtils.js`, `TaskFormModal.jsx`, `TasksListPage.jsx`, `TaskDetailPage.jsx`; `frontend/tests/unit/tasks.test.js`. **Modified:** `frontend/src/app/routes.jsx`, `frontend/src/utils/navigation.js`, `frontend/tests/unit/companiesAndContacts.test.js`. No dependencies or backend files changed.
- **Decisions:** `dueAt` serializes `YYYY-MM-DDTHH:mm` and `YYYY-MM-DD` inputs with explicit `+05:30` (`APP_TIMEZONE = Asia/Kolkata`) and converts ISO timestamps back to `datetime-local` in `Asia/Kolkata` without UTC day-shift. `Overdue` is displayed from backend-derived fields (`displayStatus`, `persistedStatus`, `isOverdue`) and rejected on create/edit form submission.
- **Known limitations:** No live API verification was possible because backend TASK-012 (`/api/tasks`) is not implemented yet. Sales Manager assignment in the UI is limited to self-assignment (plus preserving an existing assignee on edit) because no direct-report lookup endpoint exists; company, lead, and Admin user dropdowns are capped at 100 results. Browser DOM interaction was not tested.


## Frontend TASK-005 — Tasks Management (continued review and acceptance)
- **Decision clarification:** User approved on 8 Dec 2026: Admin task assignees are limited to Active Admin, Sales Manager, and Sales Representative users. Marketing Managers are excluded because they cannot access Tasks. Sales Manager assignment remains self plus direct-report Sales Representatives; current UI offers self-only where no direct-report lookup exists.
- **Contract updates:** api-contract.md v1.5 clarifies B7 create-task assignee eligibility; auth-matrix.md v1.4 records the same role rule.
- **Implementation fix:** Added task-specific listActiveTaskAssignees() using the Admin-only users endpoint with explicit Active status and role filters. Existing Leads helper remains unchanged. Task form and task list use the task-specific lookup.
- **Independent verification after clarification:** Node/Vitest full frontend suite: 5 files, 30 tests passed, 0 failed. Vite production build passed (155 modules); git diff --check passed. Existing >500 kB bundle warning remains non-fatal.
- **Review:** B7 paths, query allowlist, role guards, payload sanitization, derived Overdue handling, IST serialization, and role eligibility reviewed. Accepted subject to backend TASK-012 for live API integration; the subsequent Playwright verification is recorded below. Task assignee lookups fetch up to 100 users per eligible role.

## Backend TASK-012 — Tasks CRUD and derived Overdue status

- **Date / commit:** 8 Dec 2026; local commit `22be49b` (combined with TASK-014); not pushed.
- **Independent tests:** Node v22.23.3; `cd backend && npm test` — 23 test files, 109 tests passed, 0 failed, 0 skipped; exit code 0. `git diff --check -- backend/` passed.
- **Files created:** `backend/src/models/Task.js`, `backend/src/validators/taskValidators.js`, `backend/src/services/taskService.js`, `backend/src/controllers/taskController.js`, `backend/src/routes/taskRoutes.js`, `backend/tests/unit/tasks.test.js`, `backend/tests/integration/tasks.test.js`. **Modified:** `backend/src/app.js` to mount the authenticated task router and wire the optional task clock provider. No dependencies added.
- **Implementation reviewed:** Five B7 endpoints (list, create, detail, update, delete); persisted statuses restricted to Pending/In Progress/Completed; Overdue derived at read time in APP_TIMEZONE; archived-company Tasks hidden; same-company Lead validation; Admin/Sales Manager/Sales Representative authorization and assignment rules; completedAt set on completion and cleared on reopening; strict request validation and documented indexes.
- **Review fixes:** First review found Sales Representatives could link unassigned or another representative's Lead merely because its Company was accessible. validateTaskLead() now returns 404 unless the Lead is assigned to the caller. Second review found Sales Managers could link Leads assigned outside their team. The function now permits only unassigned Leads or Leads assigned to the manager/self/direct-report Sales Representatives, subject to active accessible Company scope. Added integration coverage for both fixes, including POST and PATCH paths, cross-company 409, and Admin/Manager/Rep cases.
- **Independent review / acceptance:** Inspected the corrected validateTaskLead() branch. Re-ran the full backend suite after the final fix: 23 files / 109 tests passed. Accepted 8 Dec 2026.
- **Date handling:** Date-only dueAt inputs resolve to the end of that calendar day in APP_TIMEZONE; overdue comparison is by APP_TIMEZONE calendar date. No contract conflict identified in the reviewed B7 behavior.
- **Known limitations:** No live MongoDB Atlas verification. Scheduled task reminders/notification jobs are intentionally outside TASK-012 and remain for TASK-016. Frontend TASK-005 live Playwright integration verification was completed separately (see following entry).
- **Commit reconciliation:** TASK-012 source and tests were committed with TASK-014 in `22be49b` after the combined backend suite passed; not pushed.


## Frontend TASK-005 — Live Playwright integration verification
- **Date:** 8 Dec 2026. Verification only; no application files, tests, docs, dependencies, commits or pushes changed by the browser run.
- **Environment:** Disposable Express server on 127.0.0.1:5000 with APP_TIMEZONE=Asia/Kolkata and an isolated in-memory MongoMemoryReplSet; Vite dev server on localhost:5173 proxying /api. Seed data included Admin, two Sales Managers, two Sales Representatives, Marketing Manager, active/archived companies, same-/cross-company Leads, and task fixtures. No Atlas or persistent database used.
- **Browser:** Playwright 1.61.1; headless Chromium 149.0.7827.55.
- **Verified flows:** Admin task create/edit/reload persistence/complete/delete; Marketing Manager excluded from assignee choices and backend rejects assignment (409); Overdue excluded from editable statuses and rejected by API (422). Sales Manager sees self/team scope, not unrelated rep or archived-company task, creates self-assigned task, and cannot access unrelated task (404). Sales Representative sees only own tasks, is forced to self-assign, cannot reassign (403), and cannot access another rep's task (404). Marketing Manager has no Tasks navigation, direct routes show Access Restricted, and list/detail APIs return 403. Same-company Lead linking works; cross-company Lead returns 409; optional Lead can be cleared and remains cleared after reload. Archived-company task detail returns 404. Backend-derived Overdue is rendered while persisted status remains Pending; Completed remains Completed even with past due date. IST date round-trip verified for 23 Dec 2026.
- **API observations:** GET list 200 for Admin/Manager/Rep and 403 for Marketing Manager; POST 201 valid, 409 invalid Marketing Manager assignee/cross-company Lead, 422 Overdue status; GET detail 200 authorized, 403 Marketing Manager, 404 out-of-scope/archived; PATCH 200 edit/complete/clear Lead, 403 Rep reassignment; DELETE 200 Admin.
- **Results / limitations:** No page errors or unexpected 5xx. Expected 401 during initial unauthenticated /auth/me and intentional negative-test 4xx responses. Socket.IO websocket request returned 404 because the isolated HTTP harness did not attach the Socket.IO server; Socket.IO was outside this Tasks verification and this is not evidence of a production Socket.IO defect. Sales Manager UI offers self-assignment only because no direct-report lookup endpoint exists. Priority is not implemented because it is absent from schema §2.8 and API contract B7.
- **Cleanup:** Vite/backend/MongoMemoryReplSet processes stopped; ports 5000/5173 verified free; temporary scripts, logs, JSON results and screenshots removed.
- **Acceptance:** Agent-reported browser evidence covers all feasible TASK-005 flows. Combined with independent unit/build checks and independent TASK-012 backend tests, Frontend TASK-005 live integration verification is accepted. Note: Playwright run was performed by Antigravity; assistant reviewed the detailed report and repository state but did not independently replay the browser session.


## Backend TASK-014 — Role-Scoped Analytics (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `22be49b` (combined with TASK-012); not pushed.
- **Independent tests:** Node v22.23.3; `cd backend && npm test` — 25 test files, 119 tests passed, 0 failed, 0 skipped; exit code 0. Independent `git diff --check` exited 0.
- **Files created:** `backend/src/validators/analyticsValidators.js`, `backend/src/services/analyticsService.js`, `backend/src/controllers/analyticsController.js`, `backend/src/routes/analyticsRoutes.js`, `backend/tests/unit/analytics.test.js`, `backend/tests/integration/analytics.test.js`. **Modified:** `backend/src/app.js`, `docs/api-contract.md` (B9 initially approved in v1.6; current contract v1.7 includes later TASK-006 clarification), `docs/project-status.md`, `docs/review-log.md`. No dependencies or frontend files changed for TASK-014.
- **Review fix:** Replaced fixed 2-decimal arithmetic with exact arbitrary-scale `BigInt` parsing/alignment/formatting (`parseExactDecimal`, `addExactDecimals`, `formatExactDecimal`). Anchored standard/scientific-notation parsing rejects malformed and negative values. Independently inspected implementation and regression tests; exact 3-decimal aggregation, mixed/null currency buckets, scientific notation, and large Decimal128 values pass, including `1.234 + 2.345 = 3.579` and `9007199254740993.125 + 0.875 = 9007199254740994.000`.
- **Contract:** B9 was approved in API contract v1.6 with formulas, currency aggregation rules, response fields, role visibility and date-filter semantics; the current approved contract is v1.7 after the later TASK-006 clarification.
- **Review / acceptance:** Independently reran the complete backend suite and diff check; inspected decimal arithmetic, tests and B9 documentation. Accepted 8 Dec 2026.
- **Known limitations:** No live MongoDB Atlas verification. Commit `22be49b` is local and not pushed.


## Backend TASK-013 — Atomic Mark-as-Read (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `3ee2985`. Push rejected by GitHub HTTP 403 permission denial.
- **Tests:** Node v22.23.3; `cd backend && npm test` — 25 test files, 120 tests passed, 0 failed, 0 skipped (duration 18.67s; exit code 0). `git diff --check` exited with code 0.
- **Files modified:** `backend/src/services/notificationService.js` (`markNotificationAsRead`), `backend/tests/integration/notifications.test.js`, `docs/project-status.md`, `docs/review-log.md`. No dependencies, schema, API contract, frontend, or Socket.IO files changed.
- **Fix:** Replaced read-then-save in `markNotificationAsRead()` with atomic `Notification.findOneAndUpdate({ _id: notificationId, recipientId, readAt: null }, { $set: { readAt } }, { returnDocument: 'after' })`. Emits `notification:read` only when `updated` is returned; otherwise falls back to `Notification.findOne({ _id: notificationId, recipientId })` to return existing DTO idempotently without emitting, or throw `404 NOT_FOUND` if missing or owned by another user.
- **Independent review / acceptance:** Inspected the atomic conditional update against API contract B8, verified recipient ownership and idempotent fallback, and independently reran the full backend suite: 25 files / 120 tests passed, 0 failed/skipped, Node v22.23.3. `git diff --check` passed. Accepted 8 Dec 2026. No live Atlas verification.
- **Commit / push:** Commit `3ee2985` (`fix(backend): make notification read atomic`) created locally with only the service and integration test files. Push to `origin main` was rejected by GitHub with HTTP 403 permission denied; commit remains ahead of origin.


## Backend TASK-015 Review Fix — Require Socket.IO Origin (Pending Review)
- **Date / commit:** 8 Dec 2026; uncommitted in working tree. No commit or push.
- **Tests:** Node v22.23.3; `cd backend && npm test` — 25 test files, 120 tests passed, 0 failed, 0 skipped (duration 24.03s; exit code 0). `git diff --check` exited with code 0.
- **Files modified:** `backend/src/sockets/index.js`, `backend/tests/integration/socket.test.js`, `docs/project-status.md`, `docs/review-log.md`. No dependencies, schema, API contract, HTTP CORS, or public tracking files changed.
- **Fix:** Updated `isAllowedCrmOrigin()` to reject missing, empty, whitespace-only, malformed, or non-matching origins (`typeof rawOrigin !== 'string' || rawOrigin.trim().length === 0`), and removed the `if (!origin) return callback(null, true)` bypass in the Socket.IO `cors.origin` callback so `allowRequest`, CORS callback, and handshake middleware all enforce exact `new URL(config.CRM_ORIGIN).origin` match.
- **Tests added:** Extended `backend/tests/integration/socket.test.js` to verify rejection (HTTP `400` at Engine.IO `allowRequest`) for missing (`undefined`), empty (`''`), whitespace (`'   '`), malformed (`'not-a-valid-origin'`), and disallowed (`'https://evil.example.com'`) origins, and successful connection for exact `CRM_ORIGIN` with a valid JWT cookie.
- **Known limitations:** Pending independent review; browser client compatibility was not re-run in this task.


## Backend TASK-015 Review Fix 2 — Same-Origin Polling Fallback (Pending Review)
- **Date / commit:** 8 Dec 2026; uncommitted in working tree. No commit or push.
- **Tests:** Node v22.23.3; `cd backend && npm test` — 25 test files, 120 tests passed, 0 failed, 0 skipped (duration 24.27s; exit code 0). `git diff --check` exited with code 0.
- **Browser verification:** Playwright 1.61.1 + Chromium 149.0.7827.55 against isolated backend + Vite (`http://localhost:5173`): verified real `socketClient.js` WebSocket connection (`ws://localhost:5173/socket.io/?EIO=4&transport=websocket`) and real Chrome same-origin `GET /socket.io/?EIO=4&transport=polling` fallback (`hasOrigin: false`, `secFetchSite: 'same-origin'`, `host: 'localhost:5173'`, `200`, namespace connect ACK `40{"sid":...}`).
- **Files modified:** `backend/src/sockets/index.js`, `backend/tests/integration/socket.test.js`, `docs/project-status.md`, `docs/review-log.md`. Frontend `socketClient.js` unchanged.
- **Policy:** Supplied `Origin` headers (including WebSocket and polling) must strictly match `new URL(config.CRM_ORIGIN).origin` (empty/whitespace/malformed/foreign rejected). Missing `Origin` is rejected for WebSocket upgrades (`400`) and permitted only for `transport=polling` with `Sec-Fetch-Site: same-origin`, `Host` matching `CRM_ORIGIN`, and valid `Referer` if present (non-matching/cross-site/missing-metadata rejected `403`).
- **Known limitations:** Pending independent review.


## Backend TASK-015 Independent Review — Accepted
- **Date / commit:** 8 Dec 2026; local commit `4a29364`; not pushed.
- **Independent verification:** Node v22.23.3; full backend suite passed: 25 test files / 120 tests, zero failures or skips. `git diff --check` clean.
- **Code review:** Confirmed supplied Origins are normalized and must exactly match `CRM_ORIGIN`; missing Origin is permitted only for polling with `Sec-Fetch-Site: same-origin`, matching Host, and a matching Referer when supplied. Missing-Origin WebSocket upgrades and cross-site/missing-metadata polling are rejected. Cookie JWT, Active-user check, room isolation, and disconnect paths remain intact.
- **Browser evidence reviewed:** Playwright Chromium report records a successful frontend Socket.IO client WebSocket connection and browser-generated same-origin polling requests without an Origin header, including successful polling POST and namespace acknowledgement. This addresses the Chrome behavior where same-origin fetch/XHR omit Origin.
- **Verdict:** Accept TASK-015. No Atlas verification. Source and tests committed as `4a29364`; not pushed.


## Backend TASK-016 — Reminder Scheduler and Audience Reconciliation (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `080ae66`; not pushed.
- **Independent tests:** Node v22.23.3; `cd backend && npm test` — 27 test files, 126 tests passed, 0 failed, 0 skipped; exit code 0. `git diff --check` clean.
- **Files created:** `backend/src/jobs/reminderJob.js`, `backend/src/jobs/audienceReconcileJob.js`, `backend/src/jobs/scheduler.js`, `backend/tests/unit/jobs.test.js`, `backend/tests/integration/jobs.test.js`. **Modified:** `backend/src/server.js`, `docs/architecture.md`, `docs/tasks/backend-implementation-plan.md`.
- **Review:** Confirmed daily `0 9 * * *` reminders and `15 9 * * *` reconciliation run in `APP_TIMEZONE`; startup catch-up checks current-date reminder keys; eligibility uses calendar-date bounds `[today, today + 3 days]`, excludes Completed tasks and archived companies, and retains due-today tasks even after due time. Reminder persistence uses the existing idempotent notification helper and unique partial `dedupeKey` index; duplicate-key races do not emit duplicate socket events. Reconciliation repairs missing active membership and closes stale membership while retaining history. Scheduler is started/stopped with server lifecycle.
- **Acceptance:** Independently inspected job, scheduler, notification persistence/index, audience service and tests; full suite passed. Accepted 8 Dec 2026. No Atlas verification.

## Backend TASK-019 — Contact Deletion (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `758ed9c`; not pushed.
- **Independent tests:** Node v22.23.3; `cd backend && npm test` — 27 test files, 126 tests passed, 0 failed, 0 skipped; exit code 0. `git diff --check` clean.
- **Files modified:** `backend/src/validators/contactValidators.js`, `backend/src/services/contactService.js`, `backend/src/controllers/contactController.js`, `backend/src/routes/contactRoutes.js`, `backend/tests/unit/contact.test.js`, `backend/tests/integration/contacts.test.js`.
- **Review:** Confirmed Admin/Sales Manager-only access, active-company visibility scope, strict optional replacement body, same-company replacement validation when Leads reference the Contact, reassignment of all referencing Leads, Activity.contactId cleanup, and Contact deletion within one transaction. Verified rollback coverage and route-level authorization tests.
- **Acceptance:** Independently inspected service, controller, validator, route and integration coverage; full suite passed. Accepted 8 Dec 2026. No Atlas verification.


## Backend TASK-018 — Integration, Index and Security Hardening (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `e7fbded`; not pushed.
- **Independent tests:** Node v22.23.3; `cd backend && npm test` — **28 test files, 128 tests passed, 0 failed, 0 skipped**, exit code 0. `git diff --check` clean.
- **Files created:** `backend/src/scripts/syncIndexes.js`, `backend/tests/integration/hardening.test.js`. No dependency changes.
- **Review:** Inspected the index script and hardening tests. `ensureAllModelIndexes()` calls Mongoose `createIndexes()` and verifies declared key specs and uniqueness without invoking destructive `syncIndexes()`. The replica-set test confirms an unrelated custom index is preserved and checks the critical partial unique indexes for Contact visitorId, active CampaignAccount membership and Notification dedupeKey. Reviewed the 12 AGENTS hard constraints against existing integration coverage and current unimplemented user-delete/company-purge routes. Security audit found no critical/high issue in the reviewed implementation; known JWT expiry configurability remains a tracked contract mismatch. `.env.example` placeholder and absence of `@google/genai` assertions passed.
- **Index script execution:** Executed only from the isolated MongoMemoryReplSet integration test. No persistent database or Atlas was touched.
- **Acceptance:** Independent full backend suite and diff check passed; code and tests reviewed. Accepted 8 Dec 2026. No Atlas verification.

## Frontend Analytics — Initial Independent Review (Findings Fixed)
- **Date:** 8 Dec 2026; uncommitted in the shared working tree. No commit or push.
- **Initial independent tests:** `cd frontend && npm test` — 6 files / 34 tests passed; production build passed with 158 modules; `git diff --check` clean.
- **Initial findings:** (1) `availableTabs` was recreated on each render and contributed to `fetchAnalytics` callback dependencies, risking repeated API requests through its effect. (2) Representative Performance used the Sales analytics guard, which also permits Sales Representatives. The initial unit tests did not mount the page or verify request counts and role-specific rendering.
- **Required fix:** Stabilize role/tab dependencies, explicitly restrict Representative Performance to Admin and Sales Manager, and provide component/browser-level verification. Backend B9 contract and dependencies were not to be changed.

## Frontend Analytics — Review Fix and Acceptance
- **Date / commit:** 8 Dec 2026; local commit `3307aa4` (combined with Campaigns, Tasks and User Approvals); not pushed.
- **Files changed:** `frontend/src/features/analytics/analyticsUtils.js` adds `canViewRepPerformance(role)`; `AnalyticsPage.jsx` memoizes `availableTabs` by `userRole`, uses `[activeTab, appliedRange, userRole]` for `fetchAnalytics`, and guards the table with `canViewRepPerformance(callerRole) && Array.isArray(repPerformance)`; `frontend/tests/unit/analytics.test.js` adds role assertions for all four roles. No backend, docs-at-implementation-time, or dependency changes were reported by Antigravity.
- **Independent verification:** Re-ran `cd frontend && npm test && npm run build`: 6 test files / 34 tests passed; Vite production build passed with 158 modules; non-fatal >500 kB chunk warning remains. `git diff --check` exited 0.
- **Code review:** Inspected the revised component and utility. Memoized `availableTabs` remains stable for a given role; fetch effect dependencies now change only with active tab, applied date range, or role. Representative Performance is explicitly restricted to Admin and Sales Manager, including when an unexpected payload includes `repPerformance` for a Sales Representative.
- **Browser evidence reviewed:** Antigravity reports Playwright 1.61.1 / headless Chromium verification against the production preview with intercepted API routes. Admin: one initial Sales request, one Marketing request on tab switch, one request for a valid date range, zero requests for reversed dates. Sales Manager: both tabs and Representative Performance. Sales Representative: Sales only and no Representative Performance despite a populated payload. Marketing Manager: Marketing only. The report says the invalid range error rendered and triggered no API request. Temporary preview and artifacts were cleaned. Assistant reviewed the detailed report but did not independently replay the browser session.
- **Verdict:** Accept Frontend Analytics. No live backend or Atlas verification was performed; the browser verification used intercepted API responses. Committed locally as `3307aa4`; not pushed.

## Frontend User Approvals — Admin User Management (Accepted)
- **Date / commit:** 8 Dec 2026; local commit `3307aa4` (combined with Campaigns, Tasks and Analytics); not pushed.
- **Files created:** `frontend/src/services/usersApi.js`, `frontend/src/features/users/userUtils.js`, `frontend/src/features/users/UserApprovalsPage.jsx`, `frontend/tests/unit/users.test.js`. **Modified:** `frontend/src/app/routes.jsx`, `frontend/src/utils/navigation.js`, `frontend/tests/unit/companiesAndContacts.test.js`. No backend, API contract, schema, dependency or documentation changes were made as part of the implementation report.
- **Implementation reviewed:** Admin-only `/users` route; server-side list with search, role/status filters, sorting and pagination; Pending user approval/rejection; Active Sales Representative manager assignment; Active Sales Manager lookup; loading/error/success states and submission guards. Uses existing `GET /api/users`, `POST /api/users/:id/approve`, `POST /api/users/:id/reject`, and `PATCH /api/users/:id/manager` endpoints. No role-change, disable, delete or replacement workflow was added.
- **Independent verification:** Inspected API client, utility functions, page, route guard, navigation and tests. Re-ran `cd frontend && npm test && npm run build`: 7 test files / 39 tests passed; Vite production build passed with 161 modules; non-fatal >500 kB chunk warning remains. `git diff --check` exited 0.
- **Browser evidence reviewed:** Antigravity reports Playwright Chromium verification against Vite preview with intercepted `/api/**` responses. Sales Manager was denied access; Admin approved a Pending user as Marketing Manager with `{ role }` and no `managerId`, rejected a Pending user with `{}`, and changed an Active Sales Representative's manager with `{ managerId }`; refresh behavior was observed. The browser run was reviewed but not independently replayed and did not exercise the live backend.
- **Known limitation:** Active Sales Manager lookup is capped at 100 results (`pageSize: 100`); manager labels outside that result set may fall back to displaying the manager ID. No live backend or Atlas verification.
- **Verdict:** Accept Frontend User Approvals within the approved scope. Committed locally as `3307aa4`; not pushed.


## Backend TASK-006 — User Role Change, Disablement and Deletion (Accepted)
- **Date / commit:** 9 Dec 2026; local commit `be7f181`; not pushed.
- **Independent verification:** Node v22.23.3; full backend suite passed: **29 test files / 134 tests**, zero failures or skips. Focused user-admin/auth/Socket.IO suite passed: 4 files / 19 tests. User-admin integration suite passed in three consecutive independent runs (7 tests each). `git diff --check` clean.
- **Files changed:** `backend/src/models/User.js`, `backend/src/services/userAdminService.js`, `backend/src/controllers/userController.js`, `backend/src/routes/userRoutes.js`, `backend/src/validators/userValidators.js`, `backend/tests/unit/user-admin.test.js`, `backend/tests/integration/users-admin.test.js`, `docs/api-contract.md`, `docs/database-schema.md`, and project/review status records.
- **Implementation:** Admin-only role change, disablement and deletion endpoints; strict validation; compatible replacement validation intersected with dependent-field role constraints; transactional reassignment; last-Active-Admin protection; historical reference preservation; user notification cleanup; post-commit Socket.IO disconnection. Sales Representative role changes require a valid Active Sales Manager `managerId`.
- **Concurrency fix:** Added internal monotonic `User.adminLockSeq`, incremented on every Active Admin document inside the transaction with Mongoose timestamps disabled. This creates real writes for transaction conflict/retry serialization without modifying unrelated Admin `updatedAt` values. The field uses `select: false` and is excluded from public DTOs.
- **Regression coverage:** Direct Lead-dependent replacement rejection with no partial writes; unrelated Admin `updatedAt` preservation; two- and three-Admin concurrent last-Admin race tests.
- **Review / acceptance:** Independently inspected the lock mechanism, schema and DTO behavior, replacement constraints and tests. Accepted 9 Dec 2026. No live Atlas verification. Commit `be7f181` is local and not pushed.


## Unified Public Website, Visitor Tracking & Origin Migration (Pending Independent Review)
- **Date:** 9 Dec 2026; uncommitted in working tree. No commit or push.
- **Scope:** Implemented Single MarketPulse Application architecture: public routes (`/`, `/product`, `/pricing`, `/brochure`, `/contact`) inside `frontend/`, isolated `trackingClient.js` (`credentials: 'omit'`, `Idempotency-Key`, allowlisted metadata, `localStorage` `visitorId`, `sessionStorage` `sessionId`, once-per-returning-session `repeat_visit`), CRM routes migrated under `/app/*`, and `DEMO_ORIGIN` removed in favor of `CRM_ORIGIN`.
- **Backend tests:** Node v22.23.3; `cd backend && npm test` — **29 test files, 134 tests passed**, 0 failed, 0 skipped; exit code 0.
- **Frontend tests & build:** `cd frontend && npm test && npm run build` — **8 test files, 44 tests passed**, 0 failed, 0 skipped; Vite production build passed (168 modules, 959ms).
- **Live browser verification:** Headless Chrome via `playwright-core` against isolated `MongoMemoryReplSet` + Express (`http://127.0.0.1:5000`, `CRM_ORIGIN=http://localhost:5173`) + Vite (`http://localhost:5173`): verified public navigation (`homepage_visit`, `product_page_visit`, `pricing_page_visit`, `brochure_download`, `contact_form_submission` via `/api/public/tracking/identify`), `repeat_visit` in a returning session with preserved `localStorage`, Prospect creation (`Northstar Bio`, `intentScore: 80`, `leadSource: website_form`), unauthenticated `/app/dashboard` redirect to `/login`, and Admin login + `/app/companies` navigation. Zero page errors and zero failed network requests.
