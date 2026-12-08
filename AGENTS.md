# AGENTS.md — MarketPulse

## Role
- Act as a senior full-stack engineer working in the MERN monorepo: `frontend/` (unified React app with public pages and authenticated CRM under `/app`) and `backend/`.
- Follow the project documents and the task specification; do not invent requirements, fields, endpoints, or libraries.

## Source of truth
Use this priority order:
1. `docs/requirements-v1.0.md`
2. `docs/database-schema.md`
3. `docs/architecture.md`
4. `docs/auth-matrix.md` — Draft v1.1 (unapproved draft; permissions not explicitly backed by `docs/requirements-v1.0.md` require confirmation).
5. `docs/api-contract.md` — Draft v1.1, Part A only (unapproved draft covering conventions, authentication, and users; remaining resource endpoint contracts are pending).
6. The task specification in `docs/tasks/`.
- Refer to the relevant document sections; do not copy their contents into task code or duplicate their rules here.
- If documents conflict or a required detail is missing, stop and ask. Never choose silently.
- Requirements changes must be recorded as a versioned change; do not silently expand the frozen scope.

## Hard implementation constraints
1. Never allow public registration to assign a privileged role.
2. Never delete a user before required record reassignment succeeds.
3. Never delete a contact while associated leads remain assigned to it.
4. Never permanently purge a company before its 30-day retention period.
5. Preserve campaign membership history independently of current audience membership.
6. Preserve campaign lead attribution.
7. Do not score repeat visits.
8. Do not normalize the intent score to 100.
9. Do not send reminders to completed tasks.
10. Do not send duplicate reminders for the same task on the same date.
11. Enforce permissions on the backend, not only in the frontend.
12. Treat company purge as optional and last-priority work.

## Domain rules
- Intent scoring: Homepage +5, Product +10, Pricing +20, Brochure +15, Contact form +30; raw maximum 80; repeat visits are display-only and score zero. See requirements §1.6 and schema §2.2/§2.5.
- Award each scored event type once per company using the atomic conditional Company update; preserve Activity idempotency. See schema §1 and §2.2/§2.5; architecture §3.
- Company archive hides associated records; restore is allowed within 30 days by Admin or Sales Manager; purge only after retention. See requirements §1.2 and schema §3.1.
- Reassign required records before user deletion; reassign a contact's leads to another contact in the same company before contact deletion. See requirements §1.1/§1.3 and schema §3.1.
- Read the application timezone from the APP_TIMEZONE environment variable (default Asia/Kolkata).
- Authenticate with JWT in an httpOnly cookie with one-hour sliding expiry; enforce role-based authorization on the backend. See requirements §1.1 and architecture §4.

## Workflow and change control
- Before changing anything, read the task specification, inspect relevant existing files, and state a short plan.
- Make the smallest change that completes the task.
- Prefer the simplest implementation that meets the acceptance criteria; no speculative abstractions, no test doubles for services that do not exist yet, and nothing outside the task.
- Do not modify unrelated files or anything in `docs/`; if a document appears wrong, report it instead of editing it.
- Use only dependencies marked **Approved** in the architecture dependency table. Ask before adding any other dependency.
- Reuse existing code before creating new code.
- Do not invent endpoints, fields, or libraries.
- Write no AI-related code and install no AI package until a task spec explicitly starts the AI milestone.

## Security
- Never put secrets in source code or git; keep `.env.example` maintained without real secrets.
- Validate all input on the backend and validate MongoDB ObjectIds before use.
- Never expose password hashes.
- Enforce authentication and authorization on the server; frontend route guards are not a security boundary.

## Verification
- Run relevant tests and the app for the task.
- Never claim something works or passes unless you ran it and show the actual output.
- Do not run `git commit` or `git push` unless the task explicitly says to.

## Completion report
Report:
1. Files created.
2. Files modified.
3. Dependencies added.
4. Commands run and their actual results.
5. Acceptance criteria checked one by one.
6. Known limitations.
7. Assumptions needing verification.
