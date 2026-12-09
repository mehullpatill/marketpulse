# Insyra Requirements Traceability

**Date:** 2026-12-09
**Sources of truth:** `docs/requirements-v1.0.md`, `docs/database-schema.md`, `docs/architecture.md`, `docs/auth-matrix.md`, `docs/api-contract.md`.
**Legend:** PASS = executed and verified; COVERED = verified by the existing automated suite; DEFERRED = explicitly outside approved launch scope; BLOCKED = requires credentials/infrastructure not available.

## 1. Functional requirements

| Requirement | Implementation | Test evidence | Result |
|---|---|---|---|
| §1.1 Registration Pending / Sales Representative only | `backend/src/services/authService.js`, `backend/src/routes/authRoutes.js`; `frontend/src/features/auth/RegisterPage.jsx` | `backend/tests/integration/auth.test.js`, `users-admin.test.js`; E2E core #10–12 | PASS |
| §1.1 JWT httpOnly cookie, 1-hour sliding expiry | `backend/src/utils/authCookie.js`, `backend/src/middleware/auth.js` | `auth.test.js`; E2E roles cookie checks; production headers | PASS (attribute `Secure` verified; 1h value is configuration) |
| §1.1 Admin approval, role/manager assignment, disable, delete + replacement | `backend/src/services/userAdminService.js`, `userRoutes.js`; `frontend/src/features/users/UserApprovalsPage.jsx` | `backend/tests/integration/users-admin.test.js`, `unit/user-admin.test.js`; `frontend/tests/unit/users.test.js`; E2E core #12–13 | PASS |
| §1.1 Last Admin / self-delete / replacement compatibility invariants | `userAdminService.js` | `users-admin.test.js` (2-/3-Admin concurrency, last-admin, replacement) | COVERED |
| §1.2 Company CRUD, archive/restore, 30-day visibility | `backend/src/services/companyService.js`, `companyRoutes.js`; `frontend/src/features/companies/*` | `backend/tests/integration/companies.test.js`, `unit/company.test.js`; `frontend/tests/unit/companiesAndContacts.test.js`; E2E modules archive/restore | PASS |
| §1.2 Permanent purge after 30 days (optional, last priority) | `TASK-017` not implemented (approved deferral) | `docs/project-status.md` §4 | DEFERRED |
| §1.3 Contact CRUD + transactional deletion and same-company lead reassignment | `backend/src/services/contactService.js`; `frontend/src/features/contacts/*` | `backend/tests/integration/contacts.test.js`, `unit/contact.test.js`; E2E roles contact deletion | PASS |
| §1.4 Lead lifecycle, final statuses, reopen by Admin/Manager, attribution | `backend/src/services/leadService.js`, `leadRoutes.js`; `frontend/src/features/leads/*` | `backend/tests/integration/leads.test.js`, `unit/lead.test.js`; `frontend/tests/unit/leads.test.js`; E2E roles reopen | PASS |
| §1.5 Public pages + visitor activity | `frontend/src/features/public/*`, `frontend/src/services/trackingClient.js`; `backend/src/services/trackingService.js` | `frontend/tests/unit/publicAndTracking.test.js`; `backend/tests/integration/tracking.test.js`; production public audit; E2E core #4 | PASS |
| §1.6 Intent scoring max 80, repeat 0, per-type once | `backend/src/services/scoringService.js`, `Activity.js`, `Company.js` | `backend/tests/unit/tracking.test.js`, `integration/tracking.test.js`; E2E core #5–6 | PASS |
| §1.7 Campaigns, dynamic audience, membership history, targets | `backend/src/services/campaignService.js`, `campaignAudienceService.js`, `models/Campaign*.js`; `frontend/src/features/campaigns/*` | `backend/tests/integration/campaigns.test.js`, `unit/campaign.test.js`; `frontend/tests/unit/campaigns.test.js`; module smoke | PASS |
| §1.8 Tasks, APP_TIMEZONE Overdue, 09:00 reminders, dedupe | `backend/src/services/taskService.js`, `jobs/reminderJob.js`, `jobs/scheduler.js`; `frontend/src/features/tasks/*` | `backend/tests/integration/tasks.test.js`, `jobs.test.js`, `unit/timezone.test.js`; `frontend/tests/unit/tasks.test.js`; module smoke | PASS (production scheduler BLOCKED) |
| §1.9 Notifications persisted, recipient-owned, Socket.IO | `backend/src/services/notificationService.js`, `sockets/index.js`; `frontend/src/context/NotificationsContext.jsx` | `backend/tests/integration/notifications.test.js`, `socket.test.js`; E2E roles ownership; module badge | PASS |
| §1.10 Role-scoped Sales/Marketing analytics, dashboard | `backend/src/services/analyticsService.js`; `frontend/src/features/analytics/*`, `dashboard/DashboardPage.jsx` | `backend/tests/integration/analytics.test.js`, `unit/analytics.test.js`; `frontend/tests/unit/analytics.test.js`; module chart check | PASS |
| §1.10 AI account summary (U-11) | Not implemented (approved deferral) | `docs/project-status.md` | DEFERRED |
| §1.11 Tech baseline (MERN, Tailwind, Axios, Socket.IO, JWT cookie) | `backend/package.json`, `frontend/package.json`, architecture | Baseline suites + build | PASS |
| U-13 Single-origin production deployment | `backend/src/app.js` static/SPA serving; `docs/deployment-render.md` | `backend/tests/integration/production-serving.test.js`; production public audit | PASS (public surface); authenticated/BLOCKED |
| U-12 Enquiry company association | `trackingService.js` + `Company.domain` matching | `backend/tests/integration/tracking.test.js`; E2E core #8 | PASS |
| U-08/U-09 APP_TIMEZONE | `backend/src/utils/timezone.js`, scheduler, analytics | `unit/timezone.test.js`, `jobs.test.js` | COVERED |

## 2. Hard constraints

| # | Constraint | Evidence | Result |
|---|---|---|---|
| 1 | Registration cannot assign privileged role | E2E core #10 (role read back as Sales Representative); `users-admin.test.js` | PASS |
| 2 | No user deletion before reassignment | `users-admin.test.js` transaction tests | COVERED |
| 3 | No contact deletion while leads remain | E2E roles (409 without replacement) | PASS |
| 4 | No company purge before 30 days | `companies.test.js`; purge job deferred | COVERED / DEFERRED |
| 5 | Campaign membership history preserved | `campaigns.test.js`, `campaign.test.js` | COVERED |
| 6 | Campaign lead attribution preserved | `campaigns.test.js`, `leads.test.js` | COVERED |
| 7 | Repeat visits not scored | E2E core #5 (`repeatVisit=2`, score 80 max) | PASS |
| 8 | Score not normalized to 100 | E2E core #5 (max 80) | PASS |
| 9 | No reminders for completed tasks | `jobs.test.js` | COVERED |
| 10 | No duplicate same-day reminders | `jobs.test.js` (dedupe index) | COVERED |
| 11 | Backend enforces permissions | E2E roles (IDOR 404, users 403, marketing 403, CSRF 403) | PASS |
| 12 | Company purge optional/last | `project-status.md` | DEFERRED |

## 3. Authorization matrix (auth-matrix.md §2)

| Role | Verified areas | Result |
|---|---|---|
| Admin | Global company access, user approval, user APIs, CSRF, notifications ownership, analytics | PASS |
| Sales Manager | Team scope, direct-report visibility, unrelated-team 404, no Admin user API | PASS |
| Sales Representative | Own scope, cross-team 404, Admin API 403, owner-assignment denial, final-lead reopen 403 | PASS |
| Marketing Manager | Leads/tasks 403, campaigns 200, nav hidden | PASS |

## 4. Untestable in this environment
- Authenticated production behavior (no production credentials supplied).
- MongoDB Atlas connectivity/indexes, Render instance count/restart loop/env inventory, production scheduler logs.
- Real-time authenticated production Socket.IO delivery (unauthenticated rejection was verified).
- Permanent company purge and AI summary (not implemented by approved scope).
