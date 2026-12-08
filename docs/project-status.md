# MarketPulse — Project Status

## 1. Project and tech stack

**Project:** MarketPulse is a MERN-based B2B sales and marketing intelligence platform.
**Purpose:** Shared company, contact, lead, intent, campaign, task, notification, and role-scoped analytics workspace.

**Tech stack:** MongoDB Atlas + Mongoose, Express/Node.js, React, Tailwind CSS, Axios, Recharts, Socket.IO; demo website uses plain HTML and vanilla JavaScript.

## 2. Document state

| Document | Version / state | Approval |
|---|---|---|
| `requirements-v1.0.md` | v1.0 + Addenda 1 and 2 · 7 Dec 2026 | Approved |
| `database-schema.md` | v1.0 · 7 Dec 2026 | Approved baseline |
| `architecture.md` | Architecture baseline · 7 Dec 2026 | Approved |
| `open-unknowns.md` | Updated for Addendum 2 · 7 Dec 2026 | Closed register; no open tracked unknowns |
| `auth-matrix.md` | Draft v1.1 · 7 Dec 2026 | Draft (untracked; supervisor confirmation still required for Contact permissions) |
| `api-contract.md` | Draft v1.1, Parts A & B · 7 Dec 2026 | Draft; pending supervisor approvals |
| `tasks/backend-implementation-plan.md` | Planning baseline · 7 Dec 2026 | Draft plan |
| `project-status.md` | Current status record | Updated 8 Dec 2026 |

## 3. Key decisions in force

1. Intent score maximum is **80**; tiers are 0–39 / 40–69 / 70–80 — `requirements-v1.0.md` §1.6.
2. Each scored event contributes once via an atomic conditional Company update; Activities remain idempotently inserted — `database-schema.md` §§2.2, 2.5.
3. Authentication uses JWT in an httpOnly cookie with a one-hour sliding expiry — `architecture.md` §4.
4. Production serves the React build, API, cookies, and Socket.IO from one origin — `requirements-v1.0.md` Addendum 2, U-13.
5. Company archive/restore has a 30-day window; permanent purge follows retention rules — `requirements-v1.0.md` §1.2 and Addendum 1.
6. Campaign purge job is optional and scheduled last; campaign totals survive company purge — `requirements-v1.0.md` Addendum 1 and `database-schema.md` §3.
7. All scheduler and date calculations use `APP_TIMEZONE`, default `Asia/Kolkata` — `requirements-v1.0.md` Addendum 2, U-08/U-09.
8. Backend enforces role-based authorization; dashboards are scoped by role — `architecture.md` §§3–4, 12.
9. Website-form lead association uses normalized email domain against active companies; no match creates an unowned Prospect — `requirements-v1.0.md` Addendum 2, U-12.
10. Build backend first; AI account summary and its dependency remain deferred until all core milestones pass testing — `architecture.md` §§1, 10; `requirements-v1.0.md` Addendum 2, U-11.

## 4. Completed and reviewed tasks

- **TASK-002 — Implemented, reviewed:** static review supports the environment validation, MongoDB lifecycle, timezone helpers and transaction wrapper. Runtime test results remain unverified.
- **TASK-003 — Implemented, reviewed:** static review supports the Express middleware pipeline, JSON/error envelopes, CSRF, CORS, rate-limit configuration and validation. Runtime test results remain unverified.
- **TASK-005 — Implemented, reviewed:** Admin list, approval, rejection and manager assignment routes/services are present and align with the reviewed A3 contract. Optional dependents preview was not implemented.
- **TASK-001 — Partly reviewed:** workspace, approved dependency set, safe env example, ignore rules and test harness are present; expected `src/jobs/` directory is absent.
- **TASK-004 — Partly reviewed:** User model, auth routes/services, cookie auth and seed script are present; configurable `JWT_EXPIRES_IN` can diverge from the contract's fixed one-hour expiry.
- **TASK-013 — Partly reviewed:** Notification model, indexes and recipient-owned endpoints are present; service emits immediately after insert and does not provide a transaction-aware post-commit boundary.
- **TASK-015 — Partly reviewed:** Socket.IO cookie JWT authentication, Active-user lookup, personal rooms and disconnect helper are present; missing Origin is currently allowed, and user-admin disconnect integration is not implemented (TASK-006 remains blocked).

**Review boundary:** static code/document review only. No tests were run for this review. All test results are **unverified until actual test output is provided**.

## 5. Current implementation state

Backend code exists for TASK-001, 002, 003, 004, 005, 013 and 015. See section 4 for review outcomes. No implementation code was found for TASK-006 to 012, TASK-014, or TASK-016 to 018. No implementation evidence was found for Companies, Contacts, Leads, Activities/tracking, Campaigns, Tasks, analytics or scheduled jobs.

## 6. Pending work

- Resolve supervisor-blocked decisions before implementing TASK-006, TASK-008 and TASK-010; preserve the pending status of those decisions.
- Fix the review deviations in section 7 before treating the affected tasks as complete.
- Implement remaining domain tasks in dependency order from `docs/tasks/backend-implementation-plan.md`; run and capture real test output at each gate.
- Update this file after each independently reviewed task. Do not infer passing tests from test files or agent reports.

## 7. Review findings and risks

- **Medium:** TASK-013 notification service does not accept a MongoDB session or expose an explicit after-commit hook, so notification persistence cannot participate atomically in a multi-document domain transaction. Current standalone inserts complete before emission. See `backend/src/services/notificationService.js`.
- **Medium:** TASK-015 allows a missing Socket.IO Origin; contract/architecture require Origin validation against the configured CRM origin. See `backend/src/sockets/index.js`.
- **Medium:** TASK-004 permits `JWT_EXPIRES_IN` overrides, while the approved contract fixes the sliding cookie/JWT expiry at one hour. See `backend/src/config/env.js` and `backend/src/utils/authCookie.js`.
- **Medium:** TASK-001 expected `backend/src/jobs/` scaffold is absent. See implementation plan §4 TASK-001.
- **Medium:** `backend/src/models/User.js` has four explicit indexes plus MongoDB's built-in `_id` index; it matches the five-index count, but no dedicated index test result is available in this review.
- **Pending supervisor approval:** Sales Representative Contact permissions and TASK-006 user-deletion replacement/reassignment details remain unapproved. Do not implement these by assumption.
- **Dependency review:** all dependencies in `backend/package.json` are listed as Approved in `architecture.md` §10; no unapproved or deferred AI package is present.
- **Test evidence:** unverified until output is provided. This review did not execute tests.

## 8. Next action

Address the review deviations in §7 (transaction-aware notification persistence, mandatory Socket.IO Origin, fixed one-hour auth expiry), add the missing TASK-001 jobs directory, then provide the actual test output for review. Continue only with unblocked tasks; do not implement supervisor-pending decisions.

## 9. Update rule

After each verified task, the reviewer updates **sections 4–8 only**. When a document is created or versioned, the reviewer may also add or update its row in **section 2**. Do not rewrite the project overview, stack, or key-decision baseline unless an approved decision changes.
