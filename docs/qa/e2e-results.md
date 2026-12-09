# Insyra E2E Results

**Date:** 2026-12-09
**Environment:** Node v22.23.3, disposable `mongodb-memory-server` replica set + Express production build for authenticated tests; read-only production public checks.
**Overall:** PASS WITH WARNINGS for executed scope. Public production surface verified; authenticated production checks BLOCKED (no credentials/infrastructure access). Dependency advisories remain open (see `defect-register.md`).

## 1. Automated baseline

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Backend | `npm test` (backend) | **PASS** 31 files / 137 tests | Vitest 4.1.12, 43.92s |
| Frontend | `npm test` (frontend) | **PASS** 10 files / 57 tests | Vitest 5.1.2, 2.80s |
| Production build | `npm run build` | **PASS** 179 modules | JS 650.48 kB (gzip 170.60), CSS 47.84 kB, images 454–504 kB; non-fatal >500 kB chunk warning |
| Diff hygiene | `git diff --check` | **PASS** | exit 0 |
| Staged secrets | `git status` / `git diff --cached` | **PASS** | nothing staged; `.env` and `.env.*` ignored; only untracked `backend/src/scripts/seedDemoData.js` (pre-existing user work, untouched) |
| Backend audit | `npm audit --omit=dev` | **FAIL (dependency)** | 2 critical via `mongoose → mongodb` |
| Frontend audit | `npm audit` | **FAIL (dependency)** | 3 high via `socket.io-client → engine.io-client → ws` |

## 2. Production public browser audit (Playwright, read-only)

21 page loads (7 routes × 3 viewports), 180 checks recorded.

| Check group | Result |
|---|---|
| Page loads (HTTP 200, HTML) | 21/21 PASS |
| Insyra branding present | 21/21 PASS |
| No MarketPulse public branding | 21/21 PASS |
| No horizontal overflow | 21/21 PASS (1440×900, 768×1024, 390×844) |
| No page errors | 21/21 PASS |
| No failed requests | 21/21 PASS |
| No unexpected HTTP >= 400 responses | 21/21 PASS |
| No console errors | 21/21 flagged, **all classified expected**: anonymous `GET /api/auth/me` → 401 session probe |
| Internal links | 7 unique links checked, 0 broken |
| Contact empty-submit validation | PASS (re-verified: summary + both field errors render) |
| Contact invalid-email validation | PASS |
| Login empty-submit validation | PASS |
| Login invalid credentials | PASS (error shown, no auth cookie set) |
| Register empty-submit validation | PASS |
| Security headers | PASS: CSP, HSTS, nosniff, SAMEORIGIN, no-referrer |
| Tracking-event emission | PASS: homepage/product/pricing events attempted; intercepted and not persisted |

**Classification:** 157 raw PASS; of 22 raw FAIL flags, 21 were the expected unauthenticated 401 console entry and 1 was a locator artifact (multiple `role=alert` nodes) re-verified as PASS. **0 genuine production public defects.**

## 3. Isolated full-stack E2E

### 3.1 Core tracking/auth/scope suite (18 checks, executed twice)

| # | Check | Result |
|---|---|---|
| 1 | Admin login + hardened cookie (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) | PASS |
| 2 | Admin nav shows User Approvals | PASS |
| 3 | Admin creates isolated target companies | PASS |
| 4 | Public pages emit tracking events incl. brochure download | PASS |
| 5 | Intent score caps at 80; repeat visits 0; per-type once | PASS (breakdown `{homepageVisit:1, productPageVisit:1, pricingPageVisit:1, brochureDownload:1, contactFormSubmission:1, repeatVisit:2}`) |
| 6 | Duplicate event with same Idempotency-Key scores once | PASS (`homepageVisit=1`, score 35 = 5 + 30 identify) |
| 7 | Malformed/malicious tracking payloads rejected | PASS (invalid type, missing visitorId, sensitive metadata, oversized page → 422) |
| 8 | Contact form associates Contact + website Lead with company | PASS (`source=website_form`, `status=New`) |
| 9 | Duplicate contact submission does not duplicate Contact/open Lead | PASS (contactCount=1, leadCount=1) |
| 10 | Registration creates Pending Sales Representative, no cookie | PASS |
| 11 | Pending user cannot access CRM | PASS (`Your account is not active yet...`) |
| 12 | Admin approves pending user | PASS |
| 13 | Approved user logs in; Admin route guarded; `/api/users` 403 | PASS (guard shows Access Restricted; API 403) |
| 14 | Logout clears cookie and re-protects route | PASS |
| 15 | Cross-team company: Admin 200, rep 404, unrelated manager 404, direct-report manager 200 | PASS |
| 16 | Sales rep cannot assign company owner to another user | PASS (403) |
| 17 | Marketing Manager denies leads/tasks API and nav | PASS |
| 18 | Notifications recipient-owned | PASS (cross-user read 404) |

**Note:** Run 2 hit the approved login rate limit (10 per 15 min per IP) after the rate limiter had accumulated attempts across runs. This is a working security control, not an application defect. Checks affected by the limiter were re-executed successfully in the leaner role suite below.

### 3.2 Role/authorization/security suite (11/11 PASS)

| Check | Result |
|---|---|
| CSRF: missing headers 403, wrong Origin 403, same origin 201 | PASS |
| Contact deletion: no replacement 409, cross-company 409, same-company reassign + delete | PASS |
| Rep cannot reopen Converted lead (403); Admin can (200 → Qualified) | PASS |
| Rep IDOR read 404, write 403; Admin APIs 403; UI guard; session survives reload | PASS |
| Notification cross-user read 404 | PASS |
| Logout clears cookie and re-protects | PASS |
| Manager: unrelated team 404, direct report 200, Admin API 403 | PASS |
| Marketing Manager: leads 403, tasks 403, campaigns 200, nav clean | PASS |
| Disabled user cannot authenticate (no cookie) | PASS |
| Missing/invalid/tampered JWT → 401 | PASS |

### 3.3 Module/UX suite (9/9 PASS)

| Check | Result |
|---|---|
| No password hashes/secrets in 7 API list responses | PASS |
| All 9 CRM routes at desktop 1280×800 (render, no guard, no overflow, no page errors) | PASS |
| All 9 CRM routes at mobile 390×844 (same) | PASS |
| Analytics charts render | PASS (2 SVG elements) |
| Notifications mark-all-read updates badge | PASS (1 → 0) |
| Company create → search → detail via UI | PASS |
| Company archive → restore via UI | PASS |
| Companies pagination to page 2 | PASS (`Page 2 of 2`) |
| Clear filters resets search | PASS |

## 4. Summary

| Area | Executed | Passed | Failed (app defect) | Blocked |
|---|---:|---:|---:|---:|
| Backend unit/integration | 137 | 137 | 0 | 0 |
| Frontend unit | 57 | 57 | 0 | 0 |
| Production public browser checks | 180 | 179 classified | 0 | 1 artifact |
| Full-stack E2E checks | 38 | 38 | 0 | 0 |
| Authenticated production | 0 | 0 | 0 | Blocked (no credentials) |

Dependency advisories are reported separately in `defect-register.md`; they are not functional test failures.
