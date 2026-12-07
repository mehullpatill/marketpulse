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

None yet. Documentation baselines are approved; no implementation task is complete.

## 5. Current task

None. Next documentation steps: `docs/api-contract.md` and `docs/auth-matrix.md`.

## 6. Pending work

- Define API contracts and the role/action authorization matrix.
- Write scoped implementation task specifications under `docs/tasks/`.
- Execute the approved backend-first build order, then frontend and demo website integration.
- Verify each task before marking it complete; defer AI until all core milestones pass testing.

## 7. Known issues and risks

- Hosting platform is not selected; the approved single-origin production design remains unchanged.
- A deploy walking-skeleton test for cookie authentication and Socket.IO is still required.

## 8. Next action

Draft `docs/api-contract.md` and `docs/auth-matrix.md`, using the approved requirements, schema, and architecture as sources of truth.

## 9. Update rule

After each verified task, the reviewer updates **sections 4–8 only**. When a document is created or versioned, the reviewer may also add or update its row in **section 2**. Do not rewrite the project overview, stack, or key-decision baseline unless an approved decision changes.
