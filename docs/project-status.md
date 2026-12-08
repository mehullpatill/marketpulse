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
| `auth-matrix.md` | Draft v1.1 · 7 Dec 2026 | Draft (untracked; confirmation needed on §2/§5 item) |
| `api-contract.md` | Draft v1.1 (Parts A & B) · 7 Dec 2026 | Draft (untracked; pending supervisor approvals) |
| `tasks/backend-implementation-plan.md` | Planning baseline · 7 Dec 2026 | Draft plan (blocked tasks noted) |
| `project-status.md` | v1.0 · 7 Dec 2026 | Current status record |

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

## 4. Completed tasks

None. No implementation task is complete; `frontend/`, `backend/`, `demo-website/`, `package.json`, lockfiles, and `.gitignore` do not exist yet. Approved baselines stand; `docs/auth-matrix.md` (Draft v1.1) and `docs/api-contract.md` (Draft v1.1, Parts A & B: all CRM/public endpoints, Activity metadata allowlist, and Socket.IO) are drafted locally, and `docs/tasks/backend-implementation-plan.md` is created.

## 5. Current task

None (backend API contracts Parts A & B and `docs/tasks/backend-implementation-plan.md` completed as unapproved drafts; no implementation code or packages added).

## 6. Pending work

- Obtain supervisor review/approval on open decisions and newly flagged Part B tensions in §7, then reconcile `docs/api-contract.md` and `docs/auth-matrix.md` before final approval.
- Execute `TASK-001`–`TASK-018` in `docs/tasks/backend-implementation-plan.md` (create `.gitignore` + safe `.env.example` before `.env`, build backend first, defer optional purge to last and AI until core milestones pass testing), followed by frontend and demo website.

## 7. Known issues and risks

- Hosting platform is not selected (single-origin production design stands); deploy walking-skeleton test for cookie auth and Socket.IO is required.
- `docs/api-contract.md` (Draft v1.1), `docs/auth-matrix.md` (Draft v1.1), and `docs/tasks/backend-implementation-plan.md` are untracked/unapproved drafts; no `.gitignore` exists yet (must be created before any `.env`).
- **Pending supervisor approval (Part A / Auth Matrix):** (1) Separate `Sales Manager` replacement input (`api-contract.md` §A3.13; affects §§A3.10, A3.12) vs U-02/schema role rules (`TASK-006` blocked); (2) User-deletion reassignment field list + `Notifications` inbox deletion (`TASK-006` blocked); (3) Unresolved historical fields `Companies.archivedBy`, `Users.approvedBy`, `Leads.notes[].authorId` (`TASK-006` blocked); (4) Sales Rep Contact permissions Recommendation (`auth-matrix.md` §§2, 5; `TASK-008` partially blocked).
- **Newly surfaced Part B cross-check tensions (`api-contract.md` §B11):** (a) `Leads.createdBy` is schema-required (`database-schema.md` §2.4) yet `POST /api/public/tracking/identify` is unauthenticated (`TASK-010` partially blocked); (b) Sales Manager self-owned `ownerId`/`assignedTo` vs `auth-matrix.md` §1 `T` and `T` vs `T+P` for Activities/Tasks; (c) Archived returning `visitorId` Contact on `identify`; (d) Multi-campaign Lead attribution tie-break; (e) `Activities.contactId` / `Tasks.leadId` cleanup recommendations on delete and `companyNameSnapshot` refresh / Draft-only Campaign delete.

## 8. Next action

Supervisor review and approval of the pending decisions in §7 (Part A/Auth Matrix open approvals plus Part B cross-check items in `api-contract.md` §B11), followed by draft reconciliation/approval and starting `TASK-001` (backend setup, `.gitignore`, and `.env.example`).

## 9. Update rule

After each verified task, the reviewer updates **sections 4–8 only**. When a document is created or versioned, the reviewer may also add or update its row in **section 2**. Do not rewrite the project overview, stack, or key-decision baseline unless an approved decision changes.
