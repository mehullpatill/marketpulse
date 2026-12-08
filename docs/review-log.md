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
