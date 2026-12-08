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
| auth-matrix.md | v1.3 · 8 Dec 2026 | Approved; includes notification actor-suppression rule |
| api-contract.md | v1.4 · 8 Dec 2026 | Approved; includes notification actor-suppression rule |
| tasks/backend-implementation-plan.md | Planning baseline · 7 Dec 2026 | Draft plan |
| project-status.md | Current status record | Updated 8 Dec 2026 |
| review-log.md | Evidence trail · 8 Dec 2026 | Backend history plus Frontend TASK-001–003 review evidence |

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

- **TASK-001 — Partly reviewed:** workspace, approved dependency set, safe env example, ignore rules and test harness are present; expected src/jobs/ scaffold remains absent.
- **TASK-002 — Implemented, reviewed:** environment validation, MongoDB lifecycle, timezone helpers and transaction wrapper; current backend suite passes.
- **TASK-003 — Implemented, reviewed:** Express middleware, JSON/error envelopes, CSRF, CORS, rate limits and validation; current backend suite passes.
- **TASK-004 — Partly reviewed:** auth routes/services, cookie auth and seed script are present; configurable JWT_EXPIRES_IN still differs from fixed one-hour contract.
- **TASK-005 — Implemented, reviewed:** Admin list, approval, rejection and manager assignment; current backend suite passes. Optional dependents preview absent.
- **TASK-007 — Implemented and reviewed:** Companies model, seven API routes, validation, role/scope enforcement, derived fields, owner assignment, and archive/restore follow-up. **64 tests across 13 files pass on Node 22; no 501 responses remain.**
- **TASK-008 — Implemented and reviewed:** Contacts model, validation, role/scope enforcement, shared active-company visibility, and four endpoints (list, create, get, update). Contact deletion is deferred to the final backend step after Leads and Activities exist. **73 tests across 15 files pass on Node 22.**
- **TASK-009 — Implemented and reviewed:** Lead model, six endpoints, role/company scope, lifecycle, assignment, notes and transactional notifications. Actor-suppression verified. **81 tests / 17 files pass on Node 22.**
- **TASK-010 — Implemented and reviewed:** public tracking/identify, U-12 matching, visitor backfill, atomic scoring (max 80), idempotency, transactional event processing and notifications. Campaign attribution/deduplication/targets deferred to TASK-011. **91 tests / 19 files pass on Node 22.**
- **TASK-013 — Partly reviewed:** notification model/indexes and recipient-owned endpoints present; optional-session persistence and post-commit Socket.IO delivery reviewed in TASK-009/TASK-010.
- **TASK-015 — Partly reviewed:** Socket.IO auth, personal rooms and disconnect helper present; missing Origin is still allowed.

**Test evidence:** TASK-007: 13 files / 64 tests; TASK-008: 15 / 73; TASK-009: 17 / 81; TASK-010 independently re-run on Node v22.23.3: 19 / 91, exit code 0. Passing tests cover implemented code only.

## 5. Current implementation state

Backend code exists for TASK-001–005, TASK-007–011, TASK-013 and TASK-015. Frontend foundation/auth (TASK-001) and Companies/Contacts (TASK-002) are implemented and accepted. Campaigns, Tasks, Analytics, User Approvals, demo website and remaining backend milestones are still pending. Leads UI is implemented and accepted. TASK-007 archive/restore has no 501 placeholders.

## 6. Pending work

- **Next: Frontend TASK-004 — Campaigns**, using the approved API contract and existing frontend patterns.
- Then implement Tasks, Analytics and User Approvals; build the demo website and complete browser-level/end-to-end verification.
- Backend TASK-011 (Campaigns and attribution) is accepted and pushed.

## 7. Review findings and risks

- **Medium:** TASK-015 allows a missing Socket.IO Origin; contract/architecture require Origin validation against configured CRM origin.
- **Medium:** TASK-004 permits JWT_EXPIRES_IN overrides, while the approved contract fixes sliding JWT expiry at one hour.
- **Medium:** TASK-001 expected backend/src/jobs/ scaffold is absent.
- **Supervisor approvals recorded:** A1–A4 and B1–B7 plus notification actor suppression are recorded in api-contract.md v1.4 and auth-matrix.md v1.3; schema decisions are recorded in database-schema.md v1.2.
- **Dependency review:** backend/package.json dependencies are listed as Approved in architecture.md §10; no new dependency was added for TASK-007.
- Frontend TASK-001 and TASK-002 are included in the local frontend milestone commit (unpushed; see git log).

## 8. Next action

Proceed with Frontend TASK-004 — Campaigns. Frontend TASK-001–003 are accepted; TASK-001–002 are pushed, and TASK-003 is committed locally.

## 9. Update rule

After each verified task, update sections 4–8 only. When a document is created or versioned, update its row in section 2. Do not rewrite the project overview, stack, or key-decision baseline unless an approved decision changes.
