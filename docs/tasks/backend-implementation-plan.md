# MarketPulse — Backend Implementation Plan

**Status:** Planning baseline · 7 December 2026  
**Scope:** Backend-first implementation roadmap (`backend/`). Planning document only; no application code, package manifests, or dependencies are created here.  
**Sources of truth:** `docs/requirements-v1.0.md`, `docs/database-schema.md`, `docs/architecture.md`, `docs/auth-matrix.md` (Draft v1.1), and `docs/api-contract.md` (Draft v1.1).

---

## 1. Dependency-Aware Build Sequence & Architectural Gates

Although organized into the 14 thematic stages below, execution follows real technical dependencies rather than an artificial linear order:

1. **Walking-skeleton early integration gate (`architecture.md` §9):** Execute Stage 1 → Stage 2 → Stage 3 → Stage 4 (Auth + Seed Admin) → **Socket.IO auth handshake (`TASK-015` in Stage 12)** early to verify same-origin `httpOnly` cookie delivery, JWT validation, `Active` status checks, and Socket.IO auth before building analytics.
2. **Notification persistence before event-emitting domains:** Domain services in **Stage 7 (`Leads`)**, **Stage 8 (`Visitor Tracking`)**, **Stage 9 (`Campaigns`)**, and **Stage 13 (`Reminders`)** emit persisted `Notifications`. Implement **`TASK-013` (Notifications persistence + endpoints)** before wiring event notifications in `TASK-009`, `TASK-010`, `TASK-011`, and `TASK-016` (or implement domain CRUD first and wire `notificationService` once `TASK-013` and `TASK-015` are ready).
3. **Campaign audience engine dependency:** Company and tracking/scoring changes must synchronize dynamic campaign audiences (`architecture.md` §7). Implement `campaignAudienceService` in `TASK-011` before adding those hooks. TASK-010 core tracking and scoring may be implemented first; campaign audience synchronization is completed in TASK-011.
4. **Last-priority & deferred gates (`AGENTS.md`, `requirements-v1.0.md` §1.2, U-11):**
   - **Company permanent purge (`TASK-017`, Stage 13):** Optional and implemented **last** after all core features and archive/restore lifecycles pass testing.
   - **AI Account Summary & `@google/genai`:** **Out of scope for Stages 1–14.** Do not install `@google/genai` or write AI code until all core backend/frontend milestones pass testing.

```text
TASK-001 (Setup & .gitignore)
  └─▶ TASK-002 (Config & MongoDB)
        └─▶ TASK-003 (Express, Security, CSRF, Error/Validation Middleware)
              └─▶ TASK-004 (User Model, Auth Endpoints, Seed Admin)
                    ├─▶ TASK-015 (Socket.IO Handshake & Room Isolation)  [Early Gate]
                    ├─▶ TASK-005 (User Admin List/Approve/Reject/Manager)
                    │     └─▶ TASK-006 (User Role Change/Disable/Delete) [BLOCKED]
                    └─▶ TASK-013 (Notifications Persistence & API)
                          └─▶ TASK-007 (Company Lifecycle) & TASK-008 (Contacts — four CRUD endpoints)
                                ├─▶ TASK-009 (Leads & Notes)             [Uses TASK-013, TASK-015; TASK-011 attribution deferred]
                                └─▶ TASK-010 (Public Tracking & Scoring) [Uses TASK-013; campaign features deferred]
                                      └─▶ TASK-011 (Campaigns & Audience Engine)
                                            └─▶ TASK-012 (Tasks CRUD & Derived Overdue)
                                            ├─▶ TASK-014 (Dashboards & Analytics)
                                            └─▶ TASK-016 (Daily 09:00 Reminder Scheduler + Catch-up)
                                                  └─▶ TASK-019 (Contact Deletion — after Leads & Activities)
                                                        └─▶ TASK-018 (Full Replica-Set Integration & Hardening)
                                                              └─▶ TASK-017 (Optional Company Purge Job — LAST)
```

---

## 2. Tasks Blocked by Pending Supervisor Decisions

Do **not** implement blocked behavior using silent assumptions. Resolve the cited open items first:

| Task ID | Blocked / Partially Blocked Scope | Unresolved Decisions Required to Unblock |
|---|---|---|
| **TASK-006** (`Stage 5`: Role Change / Disable / User Delete) | **Fully blocked** for user deletion, role change, and disablement with dependents | 1. Separate `Sales Manager` replacement input design (`api-contract.md` §A3.13; affects §§A3.10, A3.12).<br>2. Reassignment field list (`Companies.ownerId`, `Leads.assignedTo`, `Tasks.assignedTo`, `Users.managerId`) + `Notifications` inbox deletion (`api-contract.md` §A7 #2).<br>3. Treatment of `Companies.archivedBy`, `Users.approvedBy`, `Leads.notes[].authorId` (`api-contract.md` §A7 #3). |
| **TASK-008** (`Stage 6`: Contacts CRUD) | **Unblocked and implemented** — four endpoints; Contact deletion moved to TASK-019 after Leads and Activities exist. | Approved A4 Contact permissions and B5 Activity-reference cleanup are recorded in `auth-matrix.md` and `api-contract.md`. |
| **TASK-010** (`Stage 8`: Public Tracking Identify) | Unblocked by approved decisions B1 and B3; implemented | Website-form `Leads.createdBy` is null; archived-company returning visitors are stored unlinked and unscored. Campaign tie-break B4 is applied in TASK-011 with campaign attribution. |
| **TASK-007, TASK-009, TASK-012, TASK-014** (`Stages 6, 7, 10, 11`) | Unblocked by approved decision B2 | Sales Manager self-owned Companies/Leads are included in Team scope; Activities follow company visibility; Tasks include the manager and direct reports. |
| **TASK-011** (`Stage 9`: Campaigns) | Unblocked by approved decision B6 | Refresh `CampaignAccounts.companyNameSnapshot` on Company rename; permit deletion only for Draft campaigns with no attributed Leads. |

---

## 3. Environment & MongoDB Configuration Preparation (Part E)

### Verification of current `.gitignore` state
- Checked with `git check-ignore -v .env` on 7 Dec 2026: **no `.gitignore` file currently exists in the repository**, so `.env` is **not yet ignored by Git**.
- **Mandatory rule for `TASK-001`:** Create root `.gitignore` (preserving any rules added later) **before** creating any local `.env` file, and verify `git check-ignore -v .env` and `git check-ignore -v backend/.env` succeed before proceeding to `TASK-002`.

### Required environment variables (`backend/.env.example` — placeholders only)
Never commit real credentials, passwords, JWT secrets, or live Atlas URIs. `backend/.env.example` must contain only safe placeholders:

```dotenv
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
JWT_SECRET=<replace-with-strong-random-secret>
JWT_EXPIRES_IN=1h
APP_TIMEZONE=Asia/Kolkata
TRUST_PROXY=0
CRM_ORIGIN=http://localhost:5173
DEMO_ORIGIN=http://localhost:5500
SEED_ADMIN_NAME=Platform Admin
SEED_ADMIN_EMAIL=<admin-email-placeholder>
SEED_ADMIN_PASSWORD=<admin-password-placeholder>
```

### MongoDB Atlas Free tier rules (`architecture.md` §8)
- Connect via Mongoose using `process.env.MONGODB_URI` only; never hardcode fallback connection strings or log `MONGODB_URI`.
- Atlas Free clusters run as 3-node replica sets (supporting multi-document transactions), constrained to 512 MB storage, shared throughput, 50-stage aggregation pipeline limit, and no `allowDiskUse`.
- Index builds and schema migrations run explicitly; manual `mongodump`/`mongorestore` backup procedures remain documented operationally.

---

## 4. Ordered Backend Implementation Tasks (Stages 1–14)

### Stage 1 — Backend project setup

#### `TASK-001`: Initialize `backend/` workspace, `.gitignore`, `.env.example`, and test harness
- **Objective:** Scaffold `backend/` directory layout, approved dependencies (`architecture.md` §10 only), root `.gitignore`, safe `backend/.env.example`, and Vitest/Supertest/mongodb-memory-server replica-set harness.
- **Dependencies:** None.
- **Relevant documents:** `AGENTS.md`, `docs/architecture.md` §§3, 9, 10.
- **Expected files/modules:**
  - `.gitignore` (ignoring `.env`, `.env.*`, `!.env.example`, `node_modules/`, `dist/`, `coverage/`)
  - `backend/package.json`, `backend/.env.example`
  - `backend/src/` folder tree (`config/`, `routes/`, `controllers/`, `services/`, `models/`, `middleware/`, `validators/`, `sockets/`, `jobs/`, `utils/`) — omit `providers/` or leave empty until AI milestone.
  - `backend/tests/setup/db.js` (in-memory replica set helper)
- **Acceptance criteria:**
  - Only **Approved** packages from `architecture.md` §10 are listed (`express`, `mongoose`, `jsonwebtoken`, `bcrypt`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `zod`, `socket.io`, `dotenv`, `node-cron`; dev: `vitest`, `supertest`, `mongodb-memory-server`).
  - `@google/genai` is **not** installed.
  - `git check-ignore -v .env` and `git check-ignore -v backend/.env` confirm `.env` is ignored.
  - `backend/.env.example` contains placeholders only.
- **Testing requirements:** Smoke test starting `mongodb-memory-server` as a replica set and running `vitest` successfully.
- **Security considerations:** No real credentials in `.env.example`; no `.env` committed; no AI packages installed.

---

### Stage 2 — Configuration and MongoDB connection

#### `TASK-002`: Environment configuration, timezone helper, and MongoDB connection lifecycle
- **Objective:** Implement typed startup config validation (`zod` + `dotenv`), single `APP_TIMEZONE` date/calendar helper, and Mongoose connection/graceful-shutdown lifecycle using `MONGODB_URI`.
- **Dependencies:** `TASK-001`.
- **Relevant documents:** `docs/architecture.md` §§3, 6, 8; `docs/requirements-v1.0.md` Addendum 2 U-08/U-09; `docs/api-contract.md` §A2, §B0.
- **Expected files/modules:**
  - `backend/src/config/env.js`
  - `backend/src/config/db.js`
  - `backend/src/utils/timezone.js` (reads `APP_TIMEZONE`, default `Asia/Kolkata`, calendar-date boundary helpers)
  - `backend/src/utils/transaction.js` (Mongoose session/transaction wrapper)
  - `backend/src/server.js` (process startup & SIGINT/SIGTERM graceful shutdown)
- **Acceptance criteria:**
  - Startup fails fast on missing/invalid `MONGODB_URI`, `JWT_SECRET`, or invalid `APP_TIMEZONE` IANA name.
  - `TRUST_PROXY` parsed cleanly (`0`, `1`, boolean, or trusted subnet list) without hardcoding trust-all.
  - `timezone.js` computes start/end of local calendar dates and `YYYY-MM-DD` keys in `APP_TIMEZONE` while storing/serializing BSON Dates / UTC ISO-8601.
- **Testing requirements:** Unit tests for `env.js` validation, `timezone.js` midnight/IST boundary calculations, and `transaction.js` commit/rollback against `mongodb-memory-server` replica set.
- **Security considerations:** Never log `MONGODB_URI`, credentials, or `JWT_SECRET`; fail closed if required env vars are absent.

---

### Stage 3 — Express application and middleware

#### `TASK-003`: Express app, security headers, CORS, CSRF Origin/header guard, validation, rate limiting, and error handling
- **Objective:** Build `backend/src/app.js` and shared middleware matching `api-contract.md` §A2 and §B0.
- **Dependencies:** `TASK-002`.
- **Relevant documents:** `docs/architecture.md` §§3–5; `docs/api-contract.md` §§A2, B0.
- **Expected files/modules:**
  - `backend/src/app.js`
  - `backend/src/middleware/security.js` (`helmet`, JSON body size limits, `Content-Type`/`Accept` 415 enforcement, `TRUST_PROXY`)
  - `backend/src/middleware/csrf.js` (Origin + `X-Requested-With: XMLHttpRequest` check returning `403 CSRF_ORIGIN_REJECTED` for all state-changing `/api` routes except `/api/public/tracking/*`)
  - `backend/src/middleware/cors.js` (exact-origin `DEMO_ORIGIN` CORS for `/api/public/tracking/*` only; no credentialed cross-origin CRM CORS)
  - `backend/src/middleware/rateLimit.js` (IP/visitorId limiters returning `429 RATE_LIMITED`)
  - `backend/src/middleware/validate.js` (Zod request/query/ObjectId validation returning `422 VALIDATION_ERROR`)
  - `backend/src/middleware/errorHandler.js` (central error envelope mapper; `400` malformed JSON; no stack traces in responses)
  - `backend/src/utils/pagination.js`, `backend/src/utils/objectId.js`
- **Acceptance criteria:**
  - Exact JSON error/success envelopes (`{ success, data, meta }` / `{ success: false, error: { code, message, details } }`).
  - Malformed JSON returns `400`; Zod/ObjectId validation failures return `422 VALIDATION_ERROR`; unsupported media types return `415`.
  - CSRF check enforces `Origin` + `X-Requested-With` on all state-changing CRM routes including `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, while excluding `/api/public/tracking/*`.
- **Testing requirements:** Supertest integration tests for malformed JSON, 415 media type, CSRF missing `Origin` / `X-Requested-With`, wildcard CORS absence, and ObjectId validation.
- **Security considerations:** Never echo stack traces, raw Mongoose errors, or secret headers; reject unknown request keys and MongoDB `$` operators.

---

### Stage 4 — Authentication and session handling

#### `TASK-004`: `Users` model, auth middleware, auth endpoints (`A3 #1–6`), and Admin seed script
- **Objective:** Implement `Users` Mongoose schema/indexes, JWT httpOnly cookie auth + sliding 1-hour expiry, auth/role middleware, self-service endpoints, and environment-backed seed Admin script.
- **Dependencies:** `TASK-003`.
- **Relevant documents:** `docs/requirements-v1.0.md` §1.1, U-01; `docs/database-schema.md` §2.1; `docs/architecture.md` §§3–4; `docs/auth-matrix.md` §§2–4; `docs/api-contract.md` §§A2, A3 #1–6.
- **Expected files/modules:**
  - `backend/src/models/User.js` (schema + 5 indexes)
  - `backend/src/middleware/auth.js` (JWT verification, DB lookup verifying `status === 'Active'`, sliding cookie refresh)
  - `backend/src/middleware/authorize.js` (role check middleware returning `403 FORBIDDEN`)
  - `backend/src/validators/authValidators.js`, `backend/src/services/authService.js`, `backend/src/controllers/authController.js`, `backend/src/routes/authRoutes.js`
  - `backend/src/scripts/seedAdmin.js` (idempotent CLI seed reading `SEED_ADMIN_*` env vars)
- **Acceptance criteria:**
  - `POST /api/auth/register` always creates `Pending` + `Sales Representative`, rejects/ignores client role/status, enforces 8-char–72-byte password policy (`bcrypt`), rate limited `5/hour/IP`.
  - `POST /api/auth/login` verifies password before checking status, returns identical `401 AUTHENTICATION_REQUIRED` for unknown email vs wrong password, returns `403 ACCOUNT_NOT_ACTIVE` for valid credentials on `Pending`/`Rejected`/`Disabled`, sets `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (HTTPS), 1h cookie, updates `lastLoginAt`, rate limited `10/15min/IP`.
  - `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/users/me` (email change requires `currentPassword`), `PATCH /api/auth/password` work per contract; `passwordHash` is never returned.
- **Testing requirements:** Unit + Supertest tests for registration least-privilege enforcement, login credential/status separation, sliding expiry refresh, CSRF on login/register/logout, rate limits, and seed Admin idempotency.
- **Security considerations:** Never return `passwordHash`; never hardcode Admin credentials; reject Pending/Rejected/Disabled tokens immediately via live DB status check.

---

### Stage 5 — User management

#### `TASK-005`: Admin user list, approval, rejection, and manager assignment (`A3 #7–9, #11, #14`)
- **Objective:** Implement Admin-only user listing, pending approval (role + `managerId` assignment), rejection, `managerId` reassignment, and optional dependent-record counts preview.
- **Dependencies:** `TASK-004` (and model references or count adapters for `Companies`, `Leads`, `Tasks` if `GET /api/users/:id/dependents` is included now vs wired after Stages 6–10).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.1, U-01; `docs/database-schema.md` §§2.1, 3; `docs/auth-matrix.md` §§2–4; `docs/api-contract.md` §A3 #7–9, #11, #14.
- **Expected files/modules:**
  - `backend/src/validators/userValidators.js`
  - `backend/src/services/userAdminService.js`
  - `backend/src/controllers/userController.js`
  - `backend/src/routes/userRoutes.js`
- **Acceptance criteria:**
  - `GET /api/users` Admin-only; default all statuses sorted `createdAt: -1`; strict sort/filter allowlist.
  - `POST /api/users/:id/approve` Admin-only; validates `role` and requires Active `Sales Manager` `managerId` iff `role === 'Sales Representative'`; sets `status: 'Active'`, `approvedBy`, `approvedAt`.
  - `POST /api/users/:id/reject` Admin-only; `Pending` users only (`409` otherwise).
  - `PATCH /api/users/:id/manager` Admin-only; target must be `Sales Representative` and manager must be `Active` `Sales Manager`.
- **Testing requirements:** Supertest tests verifying non-Admin `403 FORBIDDEN`, approval invariants, manager validation, and `passwordHash` omission.
- **Security considerations:** Strict Admin-only RBAC; validate every ObjectId.

#### `TASK-006` [BLOCKED]: Role change, disable user, and delete user with replacement (`A3 #10, #12, #13`)
- **Objective:** Implement transactional user role change, account disablement (with socket disconnect), and user deletion with replacement reassignment.
- **Dependencies:** `TASK-005`, `TASK-007` (`Company`), `TASK-009` (`Lead`), `TASK-012` (`Task`), `TASK-013` (`Notification`), `TASK-015` (Socket disconnect hook), **AND supervisor approval of §A7 open items #1–3**.
- **Relevant documents:** `docs/requirements-v1.0.md` §1.1, U-02; `docs/database-schema.md` §§2.1, 3.1; `docs/auth-matrix.md` §4; `docs/api-contract.md` §A3 #10, #12, #13, §A7.
- **Expected files/modules:**
  - Additions to `backend/src/validators/userValidators.js`, `backend/src/services/userAdminService.js`, `backend/src/controllers/userController.js`, `backend/src/routes/userRoutes.js`
- **Acceptance criteria:**
  - Blocks self-delete (`409 SELF_DELETE_FORBIDDEN`) and demoting/disabling/deleting the last Active Admin (`409 LAST_ADMIN`).
  - Enforces U-02 replacement compatibility matrix transactionally before user deletion/role-change/disablement.
  - Implements **supervisor-approved** separate `Sales Manager` replacement input behavior, exact reassignment field list, historical actor/reference handling (`Companies.archivedBy`, `Users.approvedBy`, `Leads.notes[].authorId`), and `Notifications` deletion rule.
  - Immediately disconnects active sockets for disabled/deleted/role-changed users.
- **Testing requirements:** Replica-set transaction rollback tests (reassignment failure aborts deletion), compatibility matrix unit tests, last-Admin race condition tests, self-delete guard tests.
- **Security considerations:** **BLOCKED pending supervisor approval** — do not invent secondary replacement fields, notification cleanup, or historical-reference behavior.

---

### Stage 6 — Companies and contacts

#### `TASK-007`: Companies CRUD, ownership assignment, archive/restore lifecycle (`B1`)
- **Objective:** Implement `Companies` schema/indexes and all 7 Company endpoints including derived `companySize` / `intentTier`, scope filtering, ownership assignment, transactional 30-day archive, and restore.
- **Dependencies:** `TASK-004` (and Campaign audience hook from `TASK-011` once Stage 9 exists).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.2, U-03, U-04; `docs/database-schema.md` §§2.2, 2.7, 3.1; `docs/auth-matrix.md` §§1–2, 4; `docs/api-contract.md` §B1.
- **Expected files/modules:**
  - `backend/src/models/Company.js` (including partial active indexes and `Decimal128` for `annualRevenue`)
  - `backend/src/validators/companyValidators.js`, `backend/src/services/companyService.js`, `backend/src/controllers/companyController.js`, `backend/src/routes/companyRoutes.js`
- **Acceptance criteria:**
  - `companySize` derived strictly from `employeeCount`; `intentScore` (max 80) and `intentBreakdown` non-writable via CRM CRUD; `intentTier` derived on read (`0–39`, `40–69`, `70–80`).
  - Sales Rep `POST /api/companies` forces `ownerId = self`; Sales Rep cannot assign owner, archive, or restore (`403 FORBIDDEN`); Marketing Manager read-only including `intentBreakdown` (`403` on writes/archived).
  - `DELETE /api/companies/:id` runs a MongoDB transaction setting `archivedAt`, `archivedBy`, `purgeEligibleAt = +30 days`, and closing active `CampaignAccounts` (`leftAt = now`).
  - `POST /api/companies/:id/restore` verifies `now <= purgeEligibleAt` (`409` if expired), clears archive fields, and re-evaluates dynamic campaign audiences transactionally.
- **Testing requirements:** Unit + Supertest + replica-set transaction tests for scope (`G`/`T+P`/`O`/`R`), `companySize` derivation, archive visibility hiding, 30-day restore expiry boundary, and rollback on failure.
- **Security considerations:** Reject `archived=true` for Sales Rep / Marketing Manager; enforce the approved Sales Manager self-owned Team scope (B2).

#### `TASK-008`: Contacts CRUD (four endpoints; deletion deferred)
- **Objective:** Implement the Contact model/indexes and list, create, get, and update endpoints, enforcing active-company visibility and approved role scopes. Contact deletion is a separate final lifecycle task (`TASK-019`) after Lead and Activity models exist.
- **Dependencies:** `TASK-007`; supervisor approvals A4 and B5 are already recorded.
- **Relevant documents:** `docs/requirements-v1.0.md` §1.3; `docs/database-schema.md` §§2.3, 3.1; `docs/auth-matrix.md` §§2, 5; `docs/api-contract.md` §B2, §B11 #5.
- **Expected files/modules:**
  - `backend/src/models/Contact.js` (including partial unique index on `visitorId`)
  - `backend/src/validators/contactValidators.js`, `backend/src/services/contactService.js`, `backend/src/controllers/contactController.js`, `backend/src/routes/contactRoutes.js`
- **Acceptance criteria:**
  - Rejects create/update if parent Company is archived (`404`/`409`) and hides contacts of archived companies.
  - Enforces approved Sales Representative Contact permissions (`O: read/create/update within owned companies; deletion denied`).
  - `Marketing Manager` receives related company intent breakdown on Contact reads; Contact deletion is not exposed in this task.
- **Testing requirements:** Unit + Supertest tests for all four endpoints, Sales Rep permission enforcement, Marketing Manager read-only behavior, visitorId partial uniqueness, and archived-company hiding.
- **Security considerations:** Preserve `visitorId` partial unique index integrity; reject all unsupported fields and enforce active-company scope.

---

### Stage 7 — Leads and activities

#### `TASK-009`: Leads CRUD, assignment, final-status rule, notes, and notifications
- **Objective:** Implement the Lead model/indexes and the authenticated Leads endpoints: list, create, get, update via `PUT /api/leads/:id`, status changes, assignment, and embedded notes. Do not implement Lead deletion or Activity/Task models.
- **Dependencies:** `TASK-007`, `TASK-008`, `TASK-013` (notification persistence), `TASK-015` (Socket.IO emitter). Campaign attribution and conversion-target handling are deferred to `TASK-011`.
- **Relevant documents:** `docs/requirements-v1.0.md` §§1.4, 1.9; `docs/database-schema.md` §2.4; `docs/auth-matrix.md` §§1–2, 4; `docs/api-contract.md` §B3 and §B11.
- **Expected files/modules:**
  - `backend/src/models/Lead.js`
  - `backend/src/validators/leadValidators.js`
  - `backend/src/services/leadService.js`, `backend/src/controllers/leadController.js`, `backend/src/routes/leadRoutes.js`
  - Focused unit and integration tests for Leads and notification transaction behavior.
  - Minimal changes to `backend/src/services/notificationService.js` and, only if needed, the existing transaction helper to accept optional MongoDB sessions and defer socket emission until successful commit.
- **Acceptance criteria:**
  - Implement `GET /api/leads`, `POST /api/leads`, `GET /api/leads/:id`, `PUT /api/leads/:id`, `PATCH /api/leads/:id/assign`, and `POST /api/leads/:id/notes` according to §B3. No `DELETE /api/leads/:id` route.
  - Use the shared active-company helper pattern from TASK-008 for every Lead list/detail/mutation query; Leads belonging to archived companies are hidden and cannot be created or mutated.
  - Enforce `auth-matrix.md` v1.2: Admin global scope; Sales Manager team plus self and unassigned pool as specified; Sales Representative own assigned Leads and owned-company creation scope; Marketing Manager denied all Lead endpoints. Assignment is Admin/Sales Manager only, with Active eligible assignees and team restrictions.
  - Validate optional `contactId` belongs to the same active `companyId`; keep `companyId`, `createdBy`, `convertedAt`, `notes`, and `campaignId` server-controlled. Reject `campaignId` in every client payload and do not persist it in this task; TASK-011 adds attribution.
  - Support statuses New, Contacted, Qualified, Proposal, Negotiation, Converted, Lost. Converted and Lost are final; only Admin or an in-scope Sales Manager may reopen. Set `convertedAt` on entry to Converted and clear it when an authorized user reopens from Converted.
  - Notes are embedded in `Lead.notes`; server sets authorId and createdAt; preserve deleted-user display behavior for historical author references.
  - When a Lead is newly assigned, persist `lead_assigned` Notification for the new assignee only when the assignee is not the user performing the assignment. On status change, persist `lead_status_changed` Notifications for the assigned user (if any) and their relevant Sales Manager (when assignee is a Sales Rep), excluding the user who changed the status while still notifying their relevant Sales Manager. Never notify an actor about their own action.
  - Notification persistence participates in the same MongoDB transaction as the corresponding Lead create/assignment/status mutation. The notification service accepts an optional session. Socket.IO `notification:new` is emitted only after the transaction successfully commits; aborted transactions emit nothing. Preserve existing callers that do not supply a session.
  - Do not create Activity or Task models, routes, collections, or stubs. Do not add campaign attribution or campaign target checks.
- **Testing requirements:** Unit + Supertest/replica-set integration tests for all endpoints; G/T+P/O scope isolation; archived-company hiding; same-company contact validation; assignment authorization and no-op reassignment; all final-status transitions/reopen roles; convertedAt behavior; note author integrity; notification persistence rollback with Lead rollback; socket event emitted once after commit and never on abort; notification service backward compatibility without session; rejection of campaignId and unknown fields.
- **Security considerations:** Strict allowlists, server-derived creator/author/assignee rules, no client-controlled campaign attribution, no Marketing Manager Lead access, and no socket emission inside an open transaction.

---

### Stage 8 — Visitor tracking and intent scoring

#### `TASK-010`: Public demo tracking endpoints, metadata allowlist, U-12 matching, backfill, and once-per-company scoring (`B3`, `B4`, `B5`)
- **Objective:** Implement unauthenticated public tracking (`POST /api/public/tracking/events` and `POST /api/public/tracking/identify`), event metadata key allowlist validator, idempotency conflict handling, U-12 domain matching, `visitorId` backfill, atomic once-per-company intent scoring, and lead routing.
- **Dependencies:** `TASK-007`, `TASK-008`, `TASK-009`, `TASK-013` (`high_intent`, `lead_assigned`, `ownerless_website_lead` notifications). B1–B4 clarifications are approved and recorded. Campaign attribution, campaign-based open-lead deduplication, enquiry counting and campaign target claims are deferred to `TASK-011`; TASK-010 must not implement them.
- **Relevant documents:** `docs/requirements-v1.0.md` §§1.5–1.6, 1.9, U-12; `docs/database-schema.md` §§2.2–2.6, 3.1; `docs/architecture.md` §§4–5, 7–8; `docs/api-contract.md` §§A2, B5, B11 #1, #3; `docs/auth-matrix.md` §3 notification actor-suppression rule.
- **Expected files/modules:**
  - `backend/src/validators/trackingValidators.js` (strict metadata allowlist per `eventType`)
  - `backend/src/services/scoringService.js` (atomic conditional Company update `{ _id, archivedAt: null, 'intentBreakdown.<flag>': 0 }`)
  - `backend/src/services/trackingService.js` (idempotency, U-12 domain resolution, backfill, website-form lead routing, post-commit notifications)
  - `backend/src/controllers/trackingController.js`, `backend/src/routes/trackingRoutes.js`
- **Acceptance criteria:**
  - `Idempotency-Key` enforces `200` on exact retry and `409 IDEMPOTENCY_CONFLICT` on canonical payload mismatch; `repeat_visit` always scores `0` and increments display counter only.
  - Raw max score is `80` (`+5`, `+10`, `+20`, `+15`, `+30`), never normalized to 100; archived companies are never scored.
  - U-12 normalizes email domain, matches oldest active `Company.domain`, or creates unowned `Prospect` (`industry`/`employeeCount`/`companySize` unset); does not deduplicate Contacts by email.
  - Backfill matches exact `visitorId` only (never merges across different `visitorId`s sharing `sessionId`).
  - Apply the approved notification actor-suppression rule to any notifications triggered by tracking: never notify an actor about their own action; for `lead_assigned`, suppress delivery when the assignee is the actor. Public website-form submissions have no authenticated CRM actor, so this suppression does not remove their assignee notification.
- **Testing requirements:** Concurrency race tests (parallel duplicate `eventType` hits award points once only; parallel `Idempotency-Key` retries insert one Activity), U-12 domain tie-break/Prospect tests, archived-company zero-score tests, and rate-limit tests (`60/min/IP`, `30/min/visitorId`).
- **Security considerations:** B1, B3, and B4 are approved; implement their exact rules without reopening those decisions. Strict exact-origin CORS (`DEMO_ORIGIN`), no auth cookie, reject unknown/sensitive metadata keys.

---

### Stage 9 — Campaigns

#### `TASK-011`: Campaigns CRUD, dynamic `CampaignAccounts` membership engine, reporting, and target claim (`B6`)
- **Objective:** Implement `Campaign` and `CampaignAccount` models/indexes, role-projected Campaign endpoints, event-driven dynamic audience engine, purge-safe reporting, and atomic once-only target claim.
- **Dependencies:** `TASK-007` (`Company`), `TASK-010` (website-form Leads and tracking flow), `TASK-013` (`campaign_target_reached` notifications).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.7, Addendum 1 U-04; `docs/database-schema.md` §§2.6, 2.7, 3; `docs/architecture.md` §§7–8; `docs/auth-matrix.md` §2; `docs/api-contract.md` §B6, §B11 #6.
- **Expected files/modules:**
  - `backend/src/models/Campaign.js`, `backend/src/models/CampaignAccount.js` (partial unique `{ campaignId, companyId }` where `leftAt: null`)
  - `backend/src/validators/campaignValidators.js`
  - `backend/src/services/campaignAudienceService.js` (event-driven sync recompute + idempotent repair pass)
  - `backend/src/services/campaignService.js`
  - `backend/src/controllers/campaignController.js`, `backend/src/routes/campaignRoutes.js`
- **Acceptance criteria:**
  - Sales roles receive `{ id, name, startAt, endAt, status }` only; denied (`403 FORBIDDEN`) from `/members`, `/report`, `POST`/`PATCH`/`DELETE`, and restricted filters.
  - Calendar dates `[startAt, endAt]` evaluated inclusively in `APP_TIMEZONE`.
  - Dynamic membership opens new `CampaignAccounts` periods (`joinedAt`, `companyNameSnapshot`) on match and sets `leftAt` on exit/archive/completion without overwriting history.
  - Reporting sums retained attributed Leads + `purgedEnquiryCount` / `purgedConversionCount`; `targetReachedAt` uses atomic `{ _id, targetReachedAt: { $exists: false } }` claim before notifying creator + Active Marketing Managers.
- **Testing requirements:** Concurrency tests on partial unique active membership and `targetReachedAt` atomic claim; inclusive `APP_TIMEZONE` date boundary tests; re-entry after leaving criteria tests; Sales role projection leak tests.
- **Security considerations:** Reject arbitrary MongoDB query operators inside `audienceCriteria`; confirm `companyNameSnapshot` refresh policy and Draft-only delete rule (`§B11 #6`).

---

### Stage 10 — Tasks and notifications

#### `TASK-012`: Tasks CRUD and `APP_TIMEZONE` derived `Overdue` status (`B7`)
- **Objective:** Implement `Task` schema/indexes and all 5 Task endpoints with `APP_TIMEZONE` derived `Overdue` computation and `Completed` reminder cut-off audit.
- **Dependencies:** `TASK-007`, `TASK-009` (`Lead` validation for `leadId`).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.8, U-07, U-08, U-09; `docs/database-schema.md` §§2.8, 3.1; `docs/auth-matrix.md` §2; `docs/api-contract.md` §B7.
- **Expected files/modules:**
  - `backend/src/models/Task.js`
  - `backend/src/validators/taskValidators.js`, `backend/src/services/taskService.js`, `backend/src/controllers/taskController.js`, `backend/src/routes/taskRoutes.js`
- **Acceptance criteria:**
  - Persisted `status` allows only `Pending`, `In Progress`, `Completed` (never `Overdue`); `displayStatus` / `isOverdue` derived at query/response time using `APP_TIMEZONE` calendar dates.
  - `Completed` tasks set `completedAt` immediately; reopening clears `completedAt`.
  - Tasks under archived companies are hidden; `leadId` validated to belong to `task.companyId`; Marketing Manager denied (`403`).
- **Testing requirements:** Timezone midnight rollover unit tests (`APP_TIMEZONE`), `Overdue` filter vs persisted status tests, archived-company hiding tests, and scope tests (`G`/`T`/`O`).
- **Security considerations:** Confirm Sales Manager self-assigned task scope (`§B11 #2, #7`); never allow client-supplied `createdBy` or `completedAt`.

#### `TASK-013`: Notifications persistence, recipient-isolated endpoints, and real-time emit bridge (`B8`)
- **Objective:** Implement `Notification` schema/indexes (including partial unique `dedupeKey` where string, omitted when unused, no TTL) and strictly recipient-isolated endpoints + internal service used by domain services and `TASK-016`.
- **Dependencies:** `TASK-004` (`Users`), optionally `TASK-015` (Socket.IO emitter interface injected post-commit).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.9; `docs/database-schema.md` §2.9; `docs/auth-matrix.md` §2 & Clarifications; `docs/api-contract.md` §B8.
- **Expected files/modules:**
  - `backend/src/models/Notification.js`
  - `backend/src/validators/notificationValidators.js`
  - `backend/src/services/notificationService.js` (persists to MongoDB, omits `dedupeKey` when absent, emits `notification:new` post-commit if socket server attached)
  - `backend/src/controllers/notificationController.js`, `backend/src/routes/notificationRoutes.js`
- **Acceptance criteria:**
  - `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` enforce `recipientId = currentUser._id` for every role (including Admin); cross-user IDs return `404 NOT_FOUND`.
  - No TTL index on `Notifications`; `dedupeKey` is absent (not `null`) unless set for task reminders.
- **Testing requirements:** Supertest tests proving even `Admin` receives `404` on another user's notification and never sees another user's notifications in list responses; partial unique `dedupeKey` duplicate-rejection test.
- **Security considerations:** Recipient ID always derived from `req.user._id`, never query/body params.

---

### Stage 11 — Dashboards and analytics

#### `TASK-014`: Role-scoped Sales and Marketing analytics endpoints (`B9`)
- **Objective:** Implement `GET /api/analytics/sales` and `GET /api/analytics/marketing` backend aggregations respecting role scopes, U-10 metrics, raw max 80 intent tiers, archived-company exclusion, and Atlas Free pipeline limits.
- **Dependencies:** `TASK-007`, `TASK-009`, `TASK-011`, `TASK-012`.
- **Relevant documents:** `docs/requirements-v1.0.md` §1.10, U-10; `docs/database-schema.md` §§2.2, 2.4, 2.6, 2.8; `docs/architecture.md` §§8, 12; `docs/auth-matrix.md` §2; `docs/api-contract.md` §B9.
- **Expected files/modules:**
  - `backend/src/validators/analyticsValidators.js`
  - `backend/src/services/analyticsService.js`
  - `backend/src/controllers/analyticsController.js`, `backend/src/routes/analyticsRoutes.js`
- **Acceptance criteria:**
  - `Marketing Manager` receives `403 FORBIDDEN` on `/api/analytics/sales`; `Sales Representative` receives `403 FORBIDDEN` on `/api/analytics/marketing`.
  - `/api/analytics/marketing` returns only U-10 metrics (campaign totals, active campaigns, enquiries & conversion rate per campaign including purged counters, attributed leads by status, high-intent active company count) and **zero** per-Sales-Representative metrics.
  - `/api/analytics/sales` scopes strictly by `Admin` (`G`), `Sales Manager` (`T`), and `Sales Representative` (`O`), excluding archived companies and deriving `Overdue` tasks in `APP_TIMEZONE`.
  - Aggregations remain well under 50 stages and never use `allowDiskUse`.
- **Testing requirements:** Role-isolation integration tests (`Marketing Manager` cannot extract rep metrics; `Sales Rep` sees own metrics only), purge-adjusted campaign conversion rate tests, and archived-company exclusion tests.
- **Security considerations:** Strict backend role/scope enforcement; no AI account-summary endpoint included.

---

### Stage 12 — Socket.IO

#### `TASK-015`: Socket.IO cookie JWT authentication, active-user check, room isolation, and post-commit events (`B10`)
- **Objective:** Attach Socket.IO to the single HTTP server, implement handshake cookie-JWT + DB `Active` status authentication, enforce server-side `user:<userId>` room joins, expose disconnect helper on user disable/delete, and broadcast post-commit notification events.
- **Dependencies:** `TASK-004` (JWT/cookie & `User` model — run immediately after `TASK-004` as the `architecture.md` §9 walking-skeleton gate, then connect `TASK-013`).
- **Relevant documents:** `docs/architecture.md` §§1, 4, 8, 9; `docs/auth-matrix.md` §3; `docs/api-contract.md` §B10.
- **Expected files/modules:**
  - `backend/src/sockets/index.js` (Socket.IO server setup, handshake middleware, room join `user:<userId>`, disconnect helper)
  - `backend/src/server.js` (attach Socket.IO to HTTP server)
- **Acceptance criteria:**
  - Handshake verifies `httpOnly` cookie JWT and queries `Users` to confirm `status === 'Active'`; rejects `Pending`/`Rejected`/`Disabled` or missing/invalid cookies.
  - Clients join only `user:<userId>` derived from verified JWT; arbitrary client room-join or mutation events are rejected/ignored.
  - Emits `notification:new` only to `user:<recipientId>` and only after MongoDB commit.
  - Disabling/deleting/role-revoking a user immediately disconnects active sockets for `user:<userId>`.
- **Testing requirements:** Socket.IO client integration tests against Express HTTP server for valid cookie connection, expired/missing cookie rejection, `Disabled` user rejection, active socket disconnection on disablement, and cross-user notification isolation.
- **Security considerations:** Never trust client-supplied `userId`; validate `Origin` on Socket.IO handshake matching same-origin CRM policy (`requirements-v1.0.md` U-13).

---

### Stage 13 — Scheduled jobs

#### `TASK-016`: Daily 09:00 `APP_TIMEZONE` task reminder scheduler, startup catch-up, and reconciliation job
- **Objective:** Implement `node-cron` daily 09:00 job in `APP_TIMEZONE` (`Asia/Kolkata`), startup catch-up scan, deterministic `taskId:YYYY-MM-DD` reminder deduplication, and periodic `CampaignAccounts` reconciliation repair pass.
- **Dependencies:** `TASK-002` (`timezone.js`), `TASK-011` (`campaignAudienceService`), `TASK-012` (`Task`), `TASK-013` (`Notification`), `TASK-015` (Socket.IO).
- **Relevant documents:** `docs/requirements-v1.0.md` §1.8, U-08, U-09; `docs/database-schema.md` §§2.8, 2.9, 3.1; `docs/architecture.md` §§6, 7.
- **Expected files/modules:**
  - `backend/src/jobs/reminderJob.js` (eligible incomplete tasks within `[dueDate - 3d, dueDate]` calendar dates in `APP_TIMEZONE`, atomic insert with `dedupeKey = "<taskId>:<YYYY-MM-DD>"`, post-insert Socket emit)
  - `backend/src/jobs/audienceReconcileJob.js` (periodic repair pass calling `campaignAudienceService`)
  - `backend/src/jobs/scheduler.js` (`node-cron` registration + startup catch-up invocation on single API instance)
- **Acceptance criteria:**
  - Eligible window compares calendar dates in `APP_TIMEZONE` (a task due today still receives its 09:00 reminder even if due time passed).
  - `Completed` tasks and tasks belonging to archived companies never receive reminders.
  - Overlapping scheduled run and startup catch-up never create duplicate Notifications (enforced by unique partial `dedupeKey` index; E11000 handled gracefully).
- **Testing requirements:** Controlled-clock unit & concurrency tests covering timezone rollover (`23:55` vs `00:05`), due-today-past-due-time case, `Completed` suppression, archived-company suppression, and concurrent catch-up + cron race.
- **Security considerations:** Single API instance assumption documented; never create reminders without persisting `Notification` first.

#### `TASK-017` [LAST PRIORITY — OPTIONAL]: 30-day expired company purge job
- **Objective:** Implement optional scheduled permanent purge for archived companies past their 30-day retention (`purgeEligibleAt < now`), atomically updating `Campaign.purgedEnquiryCount` and `Campaign.purgedConversionCount` while retaining `CampaignAccounts` snapshots.
- **Dependencies:** All core stages, including `TASK-018` integration/hardening and `TASK-019` Contact deletion, verified passing.
- **Relevant documents:** `docs/requirements-v1.0.md` §1.2, U-04, `AGENTS.md` constraint 12; `docs/database-schema.md` §§2.2, 2.6, 2.7, 3.1; `docs/architecture.md` §§6, 8.
- **Expected files/modules:**
  - `backend/src/jobs/companyPurgeJob.js`
  - `backend/src/services/purgeService.js`
- **Acceptance criteria:**
  - Never purges any company where `archivedAt === null` or `now <= purgeEligibleAt` (before 30 days).
  - Runs inside a MongoDB transaction: computes company's attributed enquiry and conversion contributions per campaign, atomically `$inc`s `Campaign.purgedEnquiryCount` / `Campaign.purgedConversionCount`, deletes Company, Contacts, Activities, Tasks, and Leads, and **retains** `CampaignAccounts` rows (`companyNameSnapshot` intact).
- **Testing requirements:** Full lifecycle integration test: create company/contacts/activities/leads/tasks/campaign attribution → archive (`leftAt` set) → verify blocked purge before 30 days → advance clock past 30 days → run purge → verify records deleted, `CampaignAccounts` readable, and campaign enquiry/conversion totals unchanged.
- **Security considerations:** Strictly gated to `archivedAt != null && purgeEligibleAt <= now`; implemented last.

---

### Stage 14 — Integration testing and hardening

#### `TASK-018`: End-to-end backend test suite, index verification, security audit, and deploy readiness check
- **Objective:** Complete cross-module replica-set integration suite, concurrency tests, query/index audit, security hardening verification, and walking-skeleton readiness checklist prior to frontend integration.
- **Dependencies:** `TASK-001` through `TASK-016` and `TASK-019`; complete before optional `TASK-017`.
- **Relevant documents:** `docs/architecture.md` §§4, 8, 9; `docs/requirements-v1.0.md` §2; `docs/auth-matrix.md`; `docs/api-contract.md`.
- **Expected files/modules:**
  - `backend/tests/integration/*.test.js` (lifecycle, RBAC matrix, CSRF, tracking concurrency, analytics isolation, Socket.IO auth)
  - `backend/src/scripts/syncIndexes.js` (controlled index creation/verification script per `architecture.md` §9)
- **Acceptance criteria:**
  - All 12 explicit constraints in `AGENTS.md` have automated test assertions passing against `mongodb-memory-server` replica set.
  - All Mongoose indexes match `database-schema.md` §4 (partial unique indexes on `Contacts.visitorId`, `CampaignAccounts`, `Notifications.dedupeKey`; non-unique `Companies.domain` and `Contacts.email`).
  - Zero real secrets in repo; `.gitignore` verified; `@google/genai` absent.
- **Testing requirements:** Full `vitest` run (unit + integration + concurrency + lifecycle) passing 100% with zero skipped tests.
- **Security considerations:** Verify negative authorization tests (every denied role returns `403`, out-of-scope returns `404`, inactive accounts rejected on HTTP and Socket.IO, CSRF enforced on state-changing routes).


#### `TASK-019`: Contact deletion with same-company Lead reassignment and Activity cleanup
- **Objective:** Add the final `DELETE /api/contacts/:id` endpoint after real Lead and Activity models exist; perform same-company Lead reassignment, clear referencing Activity.contactId values, and delete the Contact atomically.
- **Dependencies:** `TASK-008` (Contact CRUD), `TASK-009` (Lead model), and the Activity model introduced by the tracking implementation (`TASK-010`).
- **Relevant documents:** `docs/database-schema.md` §§2.3, 2.4, 2.5, 3.1; `docs/auth-matrix.md` §§2, 5; `docs/api-contract.md` §B2 and §B11 #5.
- **Expected files/modules:** Existing Contact validator/service/controller/routes and focused unit/replica-set integration tests; no placeholder models or test doubles.
- **Acceptance criteria:** Admin and Sales Manager only; Marketing Manager and Sales Representative receive 403. Parent company must be active and in caller scope. If Leads reference the Contact, require a different replacement Contact from the exact same company and reassign every referencing Lead. Clear all referencing `Activities.contactId` values and delete the Contact in one MongoDB transaction. If no valid replacement exists, return a clear conflict and leave all records unchanged.
- **Testing requirements:** Same-company replacement succeeds; cross-company/self/missing replacement fails; no-replacement with referencing Leads fails; Activity references are cleared; transaction rollback preserves Lead, Activity and Contact records; archived/out-of-scope Contact hidden.
- **Security considerations:** Never accept a replacement Contact from another company; all dependent writes and Contact deletion must share one transaction.
