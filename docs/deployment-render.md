# MarketPulse — Render Deployment Guide

**Status:** Approved single-origin deployment guide · 9 December 2026  
**Architecture:** One Render Web Service running Express + Socket.IO (`backend/`) serving the built unified React SPA (`frontend/dist`), connected to MongoDB Atlas, with in-process `node-cron` scheduling in `Asia/Kolkata`.

---

## 1. Prerequisites & Pre-Deploy Checklist

1. **Git repository remote:** Ensure all verified local commits and working-tree changes are committed and pushed to your GitHub/GitLab branch configured in Render before triggering a deploy.
2. **MongoDB Atlas cluster:** Atlas cluster (Free M0 or higher; replica-set enabled by default on Atlas, required for multi-document transactions).
3. **Render plan constraint:** Use an **always-on single instance** (e.g., Render Starter plan or higher, **Instance Count = 1**, auto-scaling disabled).
   - **Do not use Render Free tier** for production scheduling: Free web services spin down after inactivity, preventing the daily `09:00 Asia/Kolkata` reminder cron job from firing on time (`requirements-v1.0.md` §U-13, `architecture.md` §6).
   - **Do not scale above 1 instance:** Both the `node-cron` scheduler and Socket.IO room state are in-process. Multiple instances would race `audienceReconcileJob`, waste DB operations on `reminderJob`, and break Socket.IO polling/room consistency without external coordination.

---

## 2. Render Web Service Configuration

Create **one Web Service** connected to this repository (leave **Root Directory** blank `.`):

| Setting | Value | Notes |
|---|---|---|
| **Runtime / Environment** | `Node` (v22+) | Matches tested runtime (`Node v22.23.3`) |
| **Root Directory** | *(blank / repo root)* | Monorepo contains `frontend/` and `backend/` |
| **Build Command** | `npm install --include=dev --prefix frontend && npm run build --prefix frontend && npm install --prefix backend` | `--include=dev` is required for `frontend/` so `vite`, `@vitejs/plugin-react`, and `@tailwindcss/vite` are installed even when Render runs builds with `NODE_ENV=production` |
| **Start Command** | `cd backend && npm start` | Executes `node src/server.js`, serving `/api/*`, `/socket.io/*`, and `frontend/dist` from one origin |
| **Instances** | `1` (manual scaling, no auto-scale) | Required for single-instance `node-cron` scheduler and Socket.IO |
| **Health Check Path** *(optional)* | `/api/auth/me` or `/` | Note: `/` returns `200 text/html` SPA shell (`frontend/dist/index.html`); `/api/auth/me` returns JSON `401` when unauthenticated (`/` is preferred for Render's 2xx HTTP health check) |

---

## 3. Environment Variables Inventory

The React `frontend/` consumes zero build-time environment variables (`vite` bundles relative `/api` and `/socket.io` URLs). Configure the following environment variables on the **Render Web Service** (mark secrets appropriately; never commit secrets):

| Variable | Required | Default | Purpose | Configure on Render? | Safe Example Format |
|---|---|---|---|---|---|
| `NODE_ENV` | Optional in schema; **Required on Render** | `development` | Enables static serving of `frontend/dist` and sets `Secure` auth cookies | **Yes** | `production` |
| `PORT` | Optional | `5000` | HTTP + Socket.IO listener port (`server.js`) | Render-managed (auto-injected, e.g. `10000`) | *(leave Render default or e.g. `10000`)* |
| `MONGODB_URI` | **Yes** | — | MongoDB Atlas replica-set URI for Mongoose & transactions | **Yes (Secret)** | `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/marketpulse?retryWrites=true&w=majority` |
| `JWT_SECRET` | **Yes** | — | HS256 signing/verification secret (`>= 16` chars; non-placeholder) | **Yes (Secret)** | `<generate-32+-char-random-secret>` |
| `JWT_EXPIRES_IN` | Optional | `1h` | Sliding JWT cookie lifetime (keep `1h` per `api-contract.md` §A2) | **Recommended (`1h`)** | `1h` |
| `APP_TIMEZONE` | Optional | `Asia/Kolkata` | IANA timezone for task deadlines, analytics calendar bounds, and `09:00` reminders | **Yes** | `Asia/Kolkata` |
| `TRUST_PROXY` | Optional | `0` | Express `trust proxy` depth (`1` behind Render TLS reverse proxy so rate limiters use client IP) | **Yes (`1`)** | `1` |
| `CRM_ORIGIN` | **Yes in production** | `http://localhost:5173` (dev) | Exact single HTTPS origin used for CSRF `Origin`, Socket.IO handshake, exact-origin public tracking CORS, and Helmet HTTPS CSP/HSTS | **Yes** (update once Render assigns service URL or custom domain) | `https://your-service.onrender.com` |
| `SEED_ADMIN_NAME` | For Admin seed | `Platform Admin` | Initial Active Admin display name (`src/scripts/seedAdmin.js`) | Needed for initial seeding | `Platform Admin` |
| `SEED_ADMIN_EMAIL` | For Admin seed | — | Initial Active Admin login email (`src/scripts/seedAdmin.js`) | Needed for initial seeding | `admin@your-company.example` |
| `SEED_ADMIN_PASSWORD` | For Admin seed | — | Initial Active Admin password (8–72 UTF-8 bytes) | Needed for initial seeding (secret) | `<strong-admin-password>` |

> **Critical Render Proxy Setting (`TRUST_PROXY=1`):** Render terminates HTTPS at its load balancer and sets `X-Forwarded-For`. Always set `TRUST_PROXY=1` on Render so `express-rate-limit` resolves real visitor/client IPs instead of throttling all users under a single shared proxy IP.

---

## 4. MongoDB Atlas Setup & Index Initialization

1. **Cluster & URI:**
   - Ensure your Atlas connection string targets your chosen database name (for example `marketpulse`) and includes `retryWrites=true&w=majority`.
   - MongoDB Atlas Free (M0) clusters run as a replica set, supporting `withTransaction()` used across tracking identification, lead conversion, user administration, contact deletion, and campaign operations.
2. **Atlas Network Access:**
   - In MongoDB Atlas **Network Access**, add Render's outbound IP addresses (visible in your Render Web Service dashboard **Connect → Outbound** settings) so the Render instance can reach Atlas.
   - *(Note: If your Render plan uses dynamic outbound IPs and static egress IPs are unavailable, you must either allowlisted Render's published regional IP ranges or consciously use temporary `0.0.0.0/0` access paired with strong Atlas database credentials; prefer specific Render outbound IPs whenever available.)*
3. **Create & Verify Indexes (Non-Destructive):**
   - Application startup does not call destructive index dropping (`syncIndexes`). Run the index verification script once from **Render Shell** (or locally against the target Atlas URI before launch):
     ```bash
     cd backend
     node src/scripts/syncIndexes.js
     ```
   - Confirm output reports all 9 collections verified (`Users`, `Companies`, `Contacts`, `Leads`, `Activities`, `Campaigns`, `CampaignAccounts`, `Tasks`, `Notifications`), including critical partial unique indexes (`Contacts.visitorId`, `CampaignAccounts`, `Notifications.dedupeKey`) and non-unique `Companies.domain` / `Contacts.email`.

---

## 5. Initial Admin Seeding

After indexes are verified and `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD` are set in Render:

1. Open the Render Web Service **Shell** tab.
2. Run:
   ```bash
   cd backend
   node src/scripts/seedAdmin.js
   ```
3. The script idempotently creates (or leaves untouched if already present) an Active `Admin` account without logging credentials. Once verified, you may optionally rotate/remove `SEED_ADMIN_PASSWORD` from Render env if no further re-seeding is planned.

---

## 6. Post-Deploy & HTTPS Verification Checklist

Once Render reports the Web Service **Live** at `https://<your-domain>`:

1. **Public pages & SPA direct refresh:**
   - Visit `https://<your-domain>/`, `/product`, `/pricing`, `/brochure`, `/contact`, and reload `/product` in the browser (`200 OK`, no console errors, zero failed assets).
2. **API 404 isolation:**
   - Request `https://<your-domain>/api/does-not-exist` with `Accept: application/json`; confirm it returns `404` JSON `{ "success": false, "error": { "code": "NOT_FOUND" } }` rather than `index.html`.
3. **Public tracking & identification:**
   - Visit `/`, `/pricing`, and submit `/contact` on `https://<your-domain>`.
   - Verify `POST /api/public/tracking/events` returns `201`, `POST /api/public/tracking/identify` returns `201`, `access-control-allow-origin` echoes exact `CRM_ORIGIN` without `*`, and no auth cookies are sent or leaked.
4. **Authentication cookie & CRM workflows (`/app/*`):**
   - Open `https://<your-domain>/login`, sign in with your seeded Admin account, verify navigation to `/app/dashboard`, hard-refresh `/app/dashboard` (`F5`), and verify DevTools `Application → Cookies` shows `mp_token` with `HttpOnly`, `Secure`, `SameSite=Lax`, and `Path=/`.
   - Confirm the tracked `/contact` company appears under `/app/companies` with its Visitor Activity Timeline populated.
5. **Socket.IO over HTTPS (`wss://`):**
   - Verify `DashboardPage` / sidebar shows `Realtime connected`, and DevTools `Network → WS` shows an active `wss://<your-domain>/socket.io/?EIO=4&transport=websocket` handshake returning `101 Switching Protocols`.
6. **Scheduler startup verification:**
   - Check Render **Logs** at boot for:
     `MarketPulse backend listening on port <PORT> (production, timezone: Asia/Kolkata)`
     and confirm zero uncaught startup/catch-up reminder errors.

---

## 7. Logs & Common Failure Diagnosis

| Symptom / Error | Likely Cause | Resolution |
|---|---|---|
| Build fails with `vite: not found` | Render ran `npm install` with `NODE_ENV=production`, skipping `frontend/` `devDependencies` | Ensure Render Build Command uses `npm install --include=dev --prefix frontend` before `npm run build --prefix frontend` |
| Startup exits with `Invalid environment configuration` | Missing `MONGODB_URI`, short/placeholder `JWT_SECRET`, or missing/invalid `CRM_ORIGIN` in production | Verify all required variables in Render Environment tab; ensure `CRM_ORIGIN` starts with `https://` |
| MongoDB connection timeout / `MongoServerSelectionError` | Render outbound IPs blocked by Atlas Network Access, or malformed URI | Add Render outbound IPs (or temporary access entry) in Atlas **Network Access** and verify `MONGODB_URI` |
| Login succeeds (`200`), immediately logs out or fails `/api/auth/me` | Mismatch between browser URL and `CRM_ORIGIN`, or non-HTTPS origin with `Secure` cookie | Confirm browser URL matches exact `CRM_ORIGIN` over `https://` |
| `403 CSRF_ORIGIN_REJECTED` on login or CRM saves | Wrong `CRM_ORIGIN` value (trailing slash handled via `.origin`, wrong scheme/host/subdomain rejects) | Set `CRM_ORIGIN` to the exact `https://<host>` users visit in the browser |
| Socket.IO stuck in `Connecting` or rejected (`Origin not allowed`) | `CRM_ORIGIN` mismatch or proxy stripping WebSocket upgrade / `Host` headers | Confirm `CRM_ORIGIN` matches the browser host and Render service proxy passes `Host` and WebSocket `Upgrade` |
| Rate limiter blocks multiple distinct users prematurely | `TRUST_PROXY` left at `0` behind Render's reverse proxy | Set `TRUST_PROXY=1` in Render Environment variables |
