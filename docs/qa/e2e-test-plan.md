# Insyra E2E Test Plan

**Date:** 2026-12-09
**Auditor role:** Senior QA automation, full-stack, security and production-readiness
**Production URL:** https://insyra-5gt7.onrender.com
**Branch:** main
**Verdict scope:** This plan covers what was executed in this workspace. Items that require credentials or infrastructure access are marked Blocked in `e2e-results.md`.

## 1. Environments and data strategy

| Environment | Purpose | Database | Safety |
|---|---|---|---|
| Production (`https://insyra-5gt7.onrender.com`) | Read-only public smoke, security headers, unauthenticated behavior, browser rendering | MongoDB Atlas (not accessed directly) | No writes performed. Public tracking POSTs were intercepted in the browser and fulfilled locally, so no production Activities were created. No credentials available for authenticated checks. |
| Local isolated full stack (`http://localhost:5055`) | Authenticated CRM, role, authorization, CRUD, business-rule and responsive testing | `mongodb-memory-server` single-node replica set (disposable) | Seeded with `seedAdmin.js` + demo data. All test records created in the disposable database. No Atlas connection. |

- Node v22.23.3, npm 10.9.9.
- Production build served by Express in `NODE_ENV=production` with `CRM_ORIGIN=http://localhost:5055` for the isolated run (Chromium accepts `Secure` cookies on localhost).
- Browser automation used the Playwright skill's Chromium runtime (installed outside the project). No dependency was added to the repository.

## 2. Test suites

### S1. Automated baseline (existing suites)
- Backend: `npm test` (Vitest + Supertest + MongoMemoryReplSet).
- Frontend: `npm test` (Vitest).
- Production build: `npm run build`.
- Hygiene: `git diff --check`, staged-secret check.
- Dependency audit: `npm audit --omit=dev` (backend), `npm audit` (frontend).

### S2. Production public browser audit
Seven public routes (`/`, `/product`, `/pricing`, `/brochure`, `/contact`, `/login`, `/register`) at 1440×900, 768×1024 and 390×844:
- page load, title/H1, Insyra branding, absence of MarketPulse public branding
- console errors, page errors, failed requests, HTTP >= 400
- horizontal overflow
- internal link resolution
- client-side validation on Contact, Login, Register
- invalid-credential rejection with no auth cookie
- security headers
- tracking-event emission (intercepted, not persisted)

### S3. Isolated authentication, tracking and role suite
- Public page event emission and brochure download event.
- Backend-authoritative intent scoring: maximum 80, repeat visits 0, per-type once, idempotent duplicate event.
- Malformed/malicious tracking payloads.
- Contact-form identification, company association, Contact and website Lead creation, duplicate-submission behavior.
- Registration → Pending Sales Representative → no session → pending login denied → Admin approval → login → guard on Admin route → logout.
- Cookie attributes (HttpOnly, Secure, SameSite=Lax, Path=/), missing/invalid/tampered cookie rejection.
- IDOR and scope checks for Sales Representative, Sales Manager, Marketing Manager.
- Notification recipient ownership.
- Disabled-user authentication.
- CSRF guard (missing Origin, wrong Origin, same origin).
- Contact deletion invariants (blocked without replacement, cross-company replacement rejected, same-company reassignment, transaction consistency).
- Final lead status reopening restricted to Admin/Sales Manager.

### S4. Isolated CRM module and UX suite
- All nine CRM routes at 1280×800 and 390×844: render, no guard, expected content, zero horizontal overflow, no page errors.
- Analytics chart rendering.
- Notification mark-all-read and unread badge.
- Company create → search → detail → archive → restore via UI.
- Pagination and clear-filters behavior.
- API response leakage checks (`passwordHash`, secrets, Mongo URIs, bcrypt hashes).

### S5. Production edge probes
- HTTP → HTTPS redirect.
- HSTS, CSP, nosniff, frame options, referrer policy.
- API 404 JSON isolation.
- Socket.IO: foreign Origin rejected; correct Origin without cookie rejected with `Authentication required.`
- Public tracking CORS: exact origin echoed, no wildcard, foreign origin gets no ACAO.
- Unauthenticated `/app/dashboard` redirects to `/login`.

## 3. Out of scope / blocked
- Authenticated production workflows (no production credentials supplied).
- Direct Atlas connectivity, index verification and production data checks.
- Render dashboard, instance count, restart loop, environment-variable inventory and scheduler logs.
- Production reminder/reconciliation job execution (deliberately not triggered).
- Real-time notification delivery with an authenticated production session.
- Destructive tests against production (prohibited by plan).

## 4. Exit criteria
- All executed critical workflows pass, or failures are recorded with evidence and classified as defect vs environment limitation.
- No unclassified failure remains.
- No production data is modified.
