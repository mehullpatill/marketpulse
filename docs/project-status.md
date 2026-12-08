# MarketPulse — Project Status

## 1. Project and tech stack

**Project:** MarketPulse is a MERN-based B2B sales and marketing intelligence platform.
**Purpose:** Shared company, contact, lead, intent, campaign, task, notification, and role-scoped analytics workspace.

**Tech stack:** MongoDB Atlas + Mongoose, Express/Node.js, React, Tailwind CSS, Axios, Recharts, Socket.IO; demo website uses plain HTML and vanilla JavaScript.

## 2. Document state

| Document | Version / state | Approval |
|---|---|---|
| requirements-v1.0.md | v1.0 + Addenda 1 and 2 · 7 Dec 2026 | Approved |
| database-schema.md | v1.2 · 8 Dec 2026 | Approved; includes B5 Contact Activity cleanup only; no Lead deletion/Task cleanup rule |
| architecture.md | Architecture baseline · 7 Dec 2026 | Approved |
| open-unknowns.md | Updated for Addendum 2 · 7 Dec 2026 | Closed register; no open tracked unknowns |
| auth-matrix.md | v1.4 · 8 Dec 2026 | Approved; includes task-assignee eligibility clarification |
| api-contract.md | v1.7 · 9 Dec 2026 | Approved; includes TASK-014 analytics rules and TASK-006 role-change managerId clarification |
| tasks/backend-implementation-plan.md | Planning baseline · 7 Dec 2026 | Draft plan |
| project-status.md | Current status record | Updated 9 Dec 2026 |
| review-log.md | Evidence trail · 9 Dec 2026 | Backend TASK-006–019 and Frontend TASK-001–005, Analytics and User Approvals review evidence |

## 3. Key decisions in force

1. Intent score maximum is **80**; tiers are 0–39 / 40–69 / 70–80 — requirements-v1.0.md §1.6.
2. Each scored event contributes once via an atomic conditional Company update; Activities remain idempotently inserted — database-schema.md §§2.2, 2.5.
3. Authentication uses JWT in an httpOnly cookie with a one-hour sliding expiry — architecture.md §4.
4. Production serves the React build, API, cookies, and Socket.IO from one origin — requirements-v1.0.md Addendum 2, U-13.
5. Company archive/restore has a 30-day window; permanent purge follows retention rules — requirements-v1.0.md §1.2 and Addendum 1.
6. Campaign purge job is optional and scheduled last; campaign totals survive company purge — requirements-v1.0.md Addendum 1 and database-schema.md §3.
7. All scheduler and date calculations use APP_TIMEZONE, default Asia/Kolkata — requirements-v1.0.md Addendum 2, U-08/U-09.
8. Backend enforces role-based authorization; dashboards are scoped by role — architecture.md §§3–4, 12.
9. Website-form lead association uses normalized email domain against active companies; no match creates an unowned Prospect — requirements-v1.0.md Addendum 2, U-12.
10. Build backend first; AI account summary and its dependency remain deferred until all core milestones pass testing — architecture.md §§1, 10; requirements-v1.0.md Addendum 2, U-11.

## 4. Completed and reviewed tasks

**Frontend**
- **TASK-001 — Accepted:** Vite/React/Tailwind foundation, cookie-based authentication, protected routes, role-aware navigation and Socket.IO client. Unit tests: 3/3; production build passed; live API/auth and Socket.IO verification passed. Interactive browser click-through remains unverified.
- **TASK-002 — Accepted:** Companies and Contacts list/detail/create/edit flows, role-aware controls, archive/restore and intent display. Unit tests: 7/7; production build passed; live API verification passed. Contacts URL filter Back/Forward synchronization fix reviewed; no dedicated browser-history test. Contact company dropdown currently loads at most 100 companies.
- **TASK-003 — Accepted:** Leads list/detail/create/edit/assignment/notes with server-side filters, pagination and role gates. Independent frontend run: 3 files / 11 tests passed; production build passed (145 modules); diff check clean. Agent-reported live API verification covered create/list, conversion/reopening rules, self-assignment, notes and Marketing Manager denial. Browser DOM interaction not tested. Manager assignee lookup is limited to self/unassign; Admin user lookup and company/contact/campaign dropdowns are capped at 100 results.
- **TASK-004 — Accepted:** Campaigns list/detail/create/edit/delete, membership history and reporting UI with role-scoped visibility (metadata-only for Sales roles; full CRUD/report/members for Admin and Marketing Manager). Independent frontend run: 4 files / 21 tests passed; production build passed (150 modules); git diff --check clean. Strict calendar-date validation (including leap years) independently inspected and tested. Browser DOM interaction and live API smoke test not run in this session.
- **TASK-005 — Accepted:** Tasks list/detail/create/edit/delete UI against approved API contract B7. Independent frontend run: 5 files / 30 tests passed; production build passed (155 modules); git diff --check clean. Live Playwright integration verification against backend TASK-012 passed using an isolated MongoMemoryReplSet; no Atlas or persistent data was touched. Admin assignees are Active Admin/Sales Manager/Sales Representative users only; Marketing Managers are excluded. Sales Manager assignment UI is limited to self-assignment (plus preserving existing assignee on edit) because no direct-report lookup endpoint exists. Assignee lookups are capped at 100 per eligible role.
- **Analytics — Accepted:** Role-scoped Sales/Marketing analytics UI against approved B9. Stable role/tab dependencies prevent render-triggered refetches; Representative Performance is restricted to Admin/Sales Manager even if the payload contains that field. Independent frontend run: 6 files / 34 tests passed; Vite production build passed (158 modules; non-fatal >500 kB chunk warning); `git diff --check` clean. Antigravity-reported Playwright verification against the production preview covered all four roles, tab switching, request counts, date filtering and invalid-range rejection. Browser run was reviewed but not independently replayed.
- **User Approvals — Accepted:** Admin-only `/users` page with server-side list/search/filter/pagination, Pending approval/rejection, and Active Sales Representative manager assignment using existing `/api/users` endpoints. Independent frontend run: 7 files / 39 tests passed; Vite production build passed (161 modules; non-fatal >500 kB chunk warning); `git diff --check` clean. Antigravity-reported Playwright verification covered non-Admin route restriction and approve/reject/manager-update payloads using intercepted API responses. Manager lookup is capped at 100 Active Sales Managers; browser run reviewed but not independently replayed. No live backend or Atlas verification.

**Backend**
- **TASK-001 — Partly reviewed:** workspace, approved dependency set, safe env example, ignore rules and test harness are present. The initially missing `src/jobs/` scaffold was subsequently added by TASK-016.
- **TASK-002 — Implemented, reviewed:** environment validation, MongoDB lifecycle, timezone helpers and transaction wrapper; current backend suite passes.
- **TASK-003 — Implemented, reviewed:** Express middleware, JSON/error envelopes, CSRF, CORS, rate limits and validation; current backend suite passes.
- **TASK-004 — Partly reviewed:** auth routes/services, cookie auth and seed script are present; configurable JWT_EXPIRES_IN still differs from fixed one-hour contract.
- **TASK-005 — Implemented, reviewed:** Admin list, approval, rejection and manager assignment; current backend suite passes. Optional dependents preview absent.
- **TASK-007 — Implemented and reviewed:** Companies model, seven API routes, validation, role/scope enforcement, derived fields, owner assignment, and archive/restore follow-up. **64 tests across 13 files pass on Node 22.**
- **TASK-008 — Implemented and reviewed:** Contacts model, validation, role/scope enforcement, shared active-company visibility, and CRUD endpoints. Contact deletion was completed separately in TASK-019. **73 tests across 15 files passed at initial acceptance; current full suite covers the combined implementation.**
- **TASK-009 — Implemented and reviewed:** Lead model, six endpoints, role/company scope, lifecycle, assignment, notes and transactional notifications. Actor-suppression verified. **81 tests / 17 files pass on Node 22.**
- **TASK-010 — Implemented and reviewed:** public tracking/identify, U-12 matching, visitor backfill, atomic scoring (max 80), idempotency, transactional event processing and notifications. Campaign attribution/deduplication/targets deferred to TASK-011. **91 tests / 19 files pass on Node 22.**
- **TASK-011 — Implemented, reviewed and accepted:** Campaigns, dynamic audience, attribution and reporting; committed and pushed (b79c107). **97 tests / 21 files passed** on Node v22.23.3.
- **TASK-006 — Accepted:** Admin-only role changes, disablement and deletion with compatible replacement validation, transactional reassignment, historical-reference preservation, last-Active-Admin protection, and socket disconnect after disablement/deletion. Replacement validation intersects role compatibility with every dependent field constraint. The internal `adminLockSeq` serializes concurrent Admin invariant checks without changing unrelated `updatedAt`; schema docs record the internal-only field. Latest independent full suite: **29 files / 134 tests passed**, Node v22.23.3. Lead replacement, timestamp preservation, and 2-/3-Admin concurrency regressions pass. Local commit `be7f181`; not pushed.
- **TASK-012 — Accepted:** Tasks CRUD API, role-scoped visibility and assignment, same-company Lead validation, archived-company hiding, derived Overdue status using APP_TIMEZONE, and completedAt transitions. Independent full suite: **23 files / 109 tests passed**, Node v22.23.3; git diff --check -- backend/ passed. Review fixes enforce Sales Representative own-Lead visibility and Sales Manager self/direct-report/unassigned Lead visibility. No live Atlas verification. Local commit `22be49b` (shared with TASK-014); not pushed.
- **TASK-013 — Accepted:** notification model/indexes and recipient-owned endpoints present; optional-session persistence and post-commit Socket.IO delivery reviewed in TASK-009/TASK-010; `markNotificationAsRead()` updated to atomic conditional `findOneAndUpdate` (`_id`, `recipientId`, `readAt: null`) with concurrent mark-as-read integration tests. Independent full backend suite: **25 files / 120 tests passed**, Node v22.23.3; `git diff --check` passed. Commit `3ee2985` created locally; push blocked by GitHub HTTP 403 permission denial.
- **TASK-014 — Accepted:** Role-scoped Sales (`GET /api/analytics/sales`) and Marketing (`GET /api/analytics/marketing`) analytics with exact arbitrary-scale `Decimal128` currency arithmetic, `winRate`, `APP_TIMEZONE` date/Overdue rules, `repPerformance` scoping, U-10 metrics, and purge-adjusted campaign reporting. Independent full backend suite: **25 files / 119 tests passed**, Node v22.23.3; independent `git diff --check` passed. Exact 3-decimal, mixed/null-currency, scientific-notation, and large Decimal128 regression coverage passed. No live Atlas verification. Local commit `22be49b` (shared with TASK-012); not pushed.
- **TASK-015 — Accepted:** Socket.IO cookie-JWT authentication, Active-user check, personal room isolation, disconnect helper, exact `CRM_ORIGIN` enforcement for supplied Origins, and restricted same-origin polling fallback when browser polling omits `Origin` (`transport=polling`, `Sec-Fetch-Site: same-origin`, matching `Host`, optional matching `Referer`). Independent full backend suite: **25 files / 120 tests passed**, Node v22.23.3; `git diff --check` clean. Playwright Chromium evidence verified the frontend Socket.IO client over WebSocket and browser-generated same-origin polling requests without `Origin`. No Atlas verification. Local commit `4a29364`; not pushed.
- **TASK-016 — Accepted:** Daily 09:00 task reminder and 09:15 campaign-audience reconciliation jobs in `APP_TIMEZONE`; startup current-date catch-up; reminder window based on calendar dates; archived-company/Completed exclusion; deterministic notification dedupe with unique partial index and post-persist Socket.IO emit; scheduler lifecycle wired to server start/stop. Independent full backend suite: **27 files / 126 tests passed**, Node v22.23.3; `git diff --check` clean. MongoMemoryReplSet concurrency, timezone-boundary, reconciliation and lifecycle tests passed. No Atlas verification. Local commit `080ae66`; not pushed.
- **TASK-019 — Accepted:** Admin/Sales Manager-only Contact deletion in active in-scope companies; same-company Lead reassignment when required; Activity contact references cleared; all writes and Contact deletion share a MongoDB transaction. Independent full backend suite: **27 files / 126 tests passed**, Node v22.23.3; `git diff --check` clean. Integration tests cover role/scope, invalid replacement, reassignment, cleanup and rollback. No Atlas verification. Local commit `758ed9c`; not pushed.
- **TASK-018 — Accepted:** Backend integration/hardening audit and non-destructive index creation/verification script. Independent full backend suite: **28 files / 128 tests passed**, Node v22.23.3; `git diff --check` clean. Verified model index creation on isolated MongoMemoryReplSet, preservation of unrelated indexes, critical partial unique indexes, environment placeholder hygiene and absence of `@google/genai`. No persistent/Atlas database touched. No live Atlas verification. Local commit `e7fbded`; not pushed.

**Test evidence:** Latest independent backend suite after TASK-006 and all accepted backend tasks: **29 files / 134 tests passed**, Node v22.23.3, exit code 0. Latest independent frontend suite after User Approvals: **7 files / 39 tests passed** and Vite production build passed (161 modules; non-fatal >500 kB chunk warning). User Approvals browser verification was reported by Antigravity and reviewed; it used intercepted API responses and was not independently replayed. Passing tests cover implemented code only.

## 5. Current implementation state

Backend code exists for TASK-001–019 except optional TASK-017. Backend TASK-006–016 and TASK-018–019 are implemented and accepted; TASK-011 is pushed while other recent task changes remain uncommitted. Frontend TASK-001–005, Analytics and User Approvals are accepted. Demo website remains pending. Frontend TASK-005 and backend TASK-012 passed live Playwright integration verification against `/api/tasks`.

## 6. Pending work

- Proceed to the demo website milestone. Keep optional Backend TASK-017 company purge deferred unless all core milestones and TASK-018 are complete.

## 7. Review findings and risks

- **No open TASK-015 Origin issue:** missing-Origin polling is restricted to same-origin browser metadata; WebSocket handshakes still require an exact configured Origin.
- **Medium:** TASK-004 permits JWT_EXPIRES_IN overrides, while the approved contract fixes sliding JWT expiry at one hour.
- **Resolved:** Backend `src/jobs/` now exists with TASK-016 reminder and audience-reconciliation jobs.
- **TASK-018 limitation:** index creation was tested only against MongoMemoryReplSet; no Atlas or persistent database was touched.
- **Resolved — Frontend Analytics:** `availableTabs` is memoized by role and the fetch callback depends on stable primitive state; Representative Performance now has an explicit Admin/Sales Manager guard. Playwright verification was reported against the production preview for all four roles, tab switching, request counts and date validation; assistant reviewed the report but did not independently replay the browser run.
- **Supervisor approvals recorded:** A1–A4, B1–B7, notification actor suppression, task-assignee eligibility clarification, and TASK-014 analytics formulas/currency rules are recorded in api-contract.md v1.7 and auth-matrix.md v1.4; schema decisions are recorded in database-schema.md v1.2.
- **Dependency review:** backend/package.json dependencies are listed as Approved in architecture.md §10; no new dependency was added for TASK-007–TASK-019.
- Accepted Backend TASK-006, TASK-012, TASK-014–016, TASK-018–019 and Frontend TASK-004–005, Analytics and User Approvals are committed locally in task-scoped commits but remain ahead of `origin/main`; the most recent push attempt was rejected with GitHub HTTP 403. Working tree is clean.

## 8. Next action

Proceed with the demo website milestone after inspecting its requirements and implementation plan. Keep optional Backend TASK-017 deferred.

## 9. Update rule

After each verified task, update sections 4–8 only. When a document is created or versioned, update its row in section 2. Do not rewrite the project overview, stack, or key-decision baseline unless an approved decision changes.
