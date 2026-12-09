# Insyra Production Smoke Test

**Date:** 2026-12-09
**URL:** https://insyra-5gt7.onrender.com
**Mode:** Read-only. No production records were created, modified or deleted. Public tracking POSTs were intercepted in the browser and fulfilled locally during the Playwright audit.

## 1. Results

| Check | Method | Result |
|---|---|---|
| Homepage `/` | curl + Playwright | PASS 200 text/html |
| `/product`, `/pricing`, `/brochure`, `/contact`, `/login`, `/register` | curl + Playwright | PASS 200 text/html |
| `/app/dashboard` unauthenticated | Playwright | PASS: redirects to `/login`, no CRM nav |
| API isolation `/api/does-not-exist` | curl | PASS 404 `application/json` |
| Static assets and images | Playwright network listeners | PASS: no failed requests |
| Public branding | Playwright at 3 viewports | PASS: Insyra present, MarketPulse 0 mentions |
| Responsive layout | 1440×900, 768×1024, 390×844 | PASS: no horizontal overflow on any public route |
| Internal links | Playwright | PASS: 7 unique links, 0 broken |
| Console errors | Playwright | Only expected anonymous `/api/auth/me` 401 |
| HTTP → HTTPS | curl `http://` | PASS 301 → `https://insyra-5gt7.onrender.com/` |
| HSTS | response header | PASS `max-age=31536000; includeSubDomains` |
| CSP / nosniff / frame / referrer | response headers | PASS (CSP present, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`) |
| Socket.IO foreign Origin | curl handshake | PASS 403 `Origin not allowed` |
| Socket.IO unauthenticated (valid Origin, no cookie) | `socket.io-client` | PASS `connect_error: Authentication required.` |
| Tracking CORS exact origin | OPTIONS | PASS 204 with `access-control-allow-origin: https://insyra-5gt7.onrender.com`; foreign origin receives no ACAO (no wildcard) |
| Contact form validation | Playwright | PASS: required-field and invalid-email errors render client-side (no submission) |
| Login invalid credentials | Playwright | PASS: error displayed, no auth cookie |
| Production data writes | n/a | Not attempted (no cleanup access; plan prohibits) |

## 2. Blocked checks

The following could not be executed because no production credentials or infrastructure access were supplied. They are **not** marked as passed.

- Admin authentication and authenticated CRM workflow on production.
- MongoDB Atlas connectivity, index state and production data integrity.
- Render deployment health, instance count (single-instance scheduler requirement), restart loop, environment-variable inventory.
- Scheduler initialization and startup catch-up logs.
- Authenticated Socket.IO notification delivery / real-time isolation.
- Production HTTPS cookie attributes inside an authenticated session (the cookie code was verified locally: HttpOnly, Secure, SameSite=Lax, Path=/).
- Deployment version parity with `main`.

## 3. Conclusion

The **public production surface is healthy**: all public routes, SPA fallback, API 404 isolation, HTTPS enforcement, security headers, CORS exact-origin policy and Socket.IO authentication rejection behave as designed.

**Authenticated production readiness remains unverified** until credentials and Render/Atlas access are provided. See `defect-register.md` for dependency advisories that should be addressed.
