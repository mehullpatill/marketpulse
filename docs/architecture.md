# MarketPulse — Architecture

**Status:** Approved architecture baseline · 9 December 2026 (Single MarketPulse Application update)
**Inputs:** `docs/requirements-v1.0.md`, `docs/database-schema.md`  
**Classification:** **Approved** = confirmed project decision; **Assumption** = working interpretation requiring verification; **Unknown** = unresolved decision.

## 1. High-level architecture

**Approved:** MERN monorepo with `frontend/` and `backend/`; React, Tailwind CSS, Axios, Recharts; Express, Mongoose; MongoDB Atlas Free; Socket.IO; a deferred, read-only account-summary AI feature through a thin Gemini provider wrapper. Backend-first implementation.

- **Frontend:** Unified React application (`frontend/`) serving both unauthenticated public MarketPulse pages (landing, product, pricing, brochure, enquiry/contact form, visitor tracking) and authenticated role-scoped CRM pages; Tailwind presentation; Axios API client for CRM requests; Recharts dashboards. Backend is the authority for permissions and business rules.
- **Backend:** Express HTTP API, Mongoose persistence, authentication/authorization, validation, business services, in-process scheduled work and Socket.IO.
- **MongoDB Atlas Free:** persistent application data using the approved collections in the schema document.
- **Socket.IO:** real-time delivery of persisted notifications to authenticated, authorized connected users.
- **Gemini wrapper:** optional, read-only provider boundary. It receives only data the requesting user is permitted to see; no direct model access to MongoDB.

```mermaid
flowchart LR
  FE[Unified React frontend\nPublic pages + CRM · Tailwind · Axios · Recharts]
  API[Single Express API instance]
  AUTH[Auth · validation · RBAC]
  SVC[Domain services]
  DB[(MongoDB Atlas Free\nMongoose)]
  RT[Socket.IO]
  AI[Gemini provider wrapper\noptional · read-only]
  FE -->|HTTPS + same-site cookie (CRM)| API
  FE -->|HTTPS public tracking (no cookie)| API
  API --> AUTH --> SVC
  SVC <--> DB
  API <--> RT
  RT -->|authorized events| FE
  SVC -. permission-scoped requests .-> AI
```

**Approved production topology:** Express serves the built React application (both public pages and authenticated CRM pages) and the API from one origin. The browser therefore uses first-party same-origin cookies and Socket.IO; no separate website hosting or separate frontend technology is used. Public tracking requests originate from the same MarketPulse origin (`CRM_ORIGIN`; `http://localhost:5173` in local development against `http://localhost:5000` API), call only the unauthenticated public tracking endpoints, and do not use or receive authentication cookies.

## 2. Frontend architecture

Every item in this section is **Approved**.

**Approved — React folder structure:**

```text
frontend/src/
  app/              app setup, providers, route definitions
  components/       shared UI components
  features/         companies, contacts, leads, campaigns, tasks, analytics
  context/          AuthContext and auth provider
  hooks/            reusable UI/data hooks
  services/         Axios instance and API modules
  layouts/          authenticated and role-specific layouts
  utils/            formatting and small shared helpers
```

**Approved — routing and access guards:** use a router with public routes (public MarketPulse landing, product, pricing, brochure, and enquiry pages, plus login and registration) and an authenticated CRM route boundary. Public routes must not require login. A protected-route guard checks auth loading state, then authenticated status, then allowed role(s); unauthorized users receive an access-denied route or safe redirect. Guards improve navigation/UX only—the backend must independently authorize every API and socket action.

**Approved — state:** React Context is for authentication/session state (current user, role, auth loading and refresh/logout actions). Use component state and focused custom hooks for the rest. Do not add Redux unless explicitly approved.

**Approved — API client:** create one Axios instance with a base URL, `withCredentials: true`, common response/error handling and request correlation where useful. Keep endpoint calls in small feature API modules; do not create separate Axios instances per feature.

**Approved — search:** debounce text search (typically around 300–400 ms), cancel or ignore stale in-flight responses, and reset the page to the first page when search/filter criteria change.

**Approved — server-side pagination:** list endpoints accept consistent `page` (1-based) and `pageSize` parameters, plus allowlisted `sortBy`, `sortOrder`, search and filters. Responses return `items` and `pagination: { page, pageSize, totalItems, totalPages }`. Enforce a server maximum page size; never trust client-provided field names as MongoDB sort paths.

**Approved — loading and errors:** show explicit initial loading, empty, retryable error and success states. Keep table-level refresh/loading distinct from full-page loading; display safe user-facing API messages and avoid exposing stack traces or raw server errors.

**Approved — public pages & visitor tracking:** implement public MarketPulse pages and visitor tracking inside the same React `frontend/` application without introducing a separate frontend or extra dependencies. Isolate public tracking logic in a focused client module that queues/ships allowlisted events and submits the identification form to `/api/public/tracking/*` without CRM auth cookies or CSRF headers (`credentials: 'omit'`). Public tracking must not bundle or expose CRM authentication, internal IDs, or admin functionality.

## 3. Backend structure and layering

**Approved:** Keep backend code under the existing `backend/` project. Suggested layout (adapt to repository conventions after inspection):

```text
backend/
  src/
    config/          environment, database, CORS, cookie settings
    routes/          URL-to-controller mapping
    controllers/     HTTP request/response adapters
    services/        business rules and orchestration
    models/          Mongoose schemas and indexes
    middleware/      auth, role checks, validation, errors, rate limits
    validators/      request schemas and allowlists
    sockets/         Socket.IO setup and authorization
    jobs/            in-process reminder and optional purge scheduling
    providers/       Gemini adapter
    utils/           shared non-domain helpers
    app.*             Express app assembly
    server.*          process startup and graceful shutdown
```

**Approved — request path:** routes → controllers → services → models. Controllers stay thin; services own business rules and coordinate model operations. Models define persistence, schema constraints and indexes, not HTTP policy. Central error middleware maps known validation/auth/not-found/conflict errors to safe HTTP responses; unexpected errors are logged server-side and return a generic 500 response.

**Approved — validation:** validate and normalize every request at the API boundary using explicit per-endpoint schemas and allowlists. Re-check authorization and cross-document invariants inside services; never trust client-supplied role, owner, creator, score, campaign attribution or derived company size. Do not accept arbitrary MongoDB operators or pass request objects directly into queries/updates.

**Business rules belong in services:**
- **Intent scoring:** map approved event types to points; award each of the five scored types once per company with an atomic conditional Company update; repeat visits remain display-only. Activity insertion and its idempotency key protect event history/retries.
- **User reassignment/deletion:** Admin-selected compatible active replacement, reassignment of required records before deletion, self-delete and last-Admin guards.
- **Contact reassignment/deletion:** reassign every referencing Lead to a different contact of the same company before deleting; block if no replacement.
- **Company lifecycle:** archive hides Company, Contacts, Leads, Tasks and associated Activities; restore within 30 days restores visibility; purge only after retention and deletes specified company-owned records while preserving CampaignAccounts history and campaign totals.
- **Dynamic campaign audiences:** compare eligible companies against active campaign criteria and open/close CampaignAccounts membership periods.
- **Reminder generation:** select eligible incomplete tasks, create one durable Notification per task/local calendar date, and rely on a unique partial dedupe key to reject duplicate runs.

## 4. Authentication, cookies, CSRF and CORS

**Approved:** JWT in an httpOnly cookie with a one-hour sliding expiry; backend authentication and role-based authorization; public registration creates Pending Sales Representatives and only Admin approval activates/assigns roles.

**Approved — cookie policy:** set `HttpOnly`, `Secure` in HTTPS environments, `SameSite=Lax`, `Path=/`, and a one-hour `Max-Age`/expiry. Omit `Domain` where possible to keep the cookie host-only. Refresh the cookie expiry on authenticated activity within the one-hour sliding window. Logout clears the cookie with matching attributes. This baseline assumes frontend/API are same-site; do not switch to cross-site hosting without revisiting the cookie and CSRF design.

**Approved — CSRF baseline:** for state-changing cookie-authenticated CRM requests:
1. Use `SameSite=Lax` cookies.
2. Serve the React application and API from the same origin; no cross-origin credentialed CORS is needed for CRM calls.
3. Validate the request `Origin` header against the configured production origin on the backend.
4. Require a custom non-simple request header (for example, `X-Requested-With`) and reject state-changing browser requests that omit it.

CORS alone is not CSRF protection and does not authenticate non-browser clients. Public tracking endpoints are unauthenticated and use their own abuse controls; do not treat the public endpoint as a cookie-authenticated CRM action.

**Approved — CORS:** CRM requests and public tracking requests originate from the same MarketPulse origin (`CRM_ORIGIN` in `http://localhost:5173` local dev, same-origin in production). Exact-origin CORS validation for the public tracking endpoint uses the configured `CRM_ORIGIN`; that endpoint does not use cookies or credentialed CORS. Never enable wildcard `Access-Control-Allow-Origin: *` or weaken Origin validation.

**Approved — Socket.IO:** browser connects with credentials so the same cookie is included in the handshake. Socket.IO middleware verifies the JWT using the same signing/expiry rules as HTTP, then checks the user still exists, is Active, and has the required authorization. Join only server-authorized user/role rooms; never accept a client-supplied userId as identity.

**Approved:** Pending users remain blocked until Admin approval. **Approved:** reject authentication and every protected HTTP/socket action for Pending, Rejected or Disabled users; re-check status for sensitive actions and disconnect sockets when status changes. Do not rely only on role checks.

## 5. Public visitor tracking and identification

**Approved:** visitor tracking is simulated on the public MarketPulse pages; identification is through the public enquiry/contact form; no separate Visitors collection; `Contacts.visitorId` is the stable identity and Activity stores visitor/session context. Activities are always inserted, use a required unique `idempotencyKey`, and are scored only once per company/event type.

**Approved — public endpoint:** expose a narrowly scoped HTTPS event-ingestion endpoint that does not require a user JWT. It accepts only known event types and explicitly allowed fields (visitorId, sessionId, page, occurredAt within bounded skew, idempotencyKey, and event-specific metadata allowlist). Server derives score, company/contact association and trusted timestamps where appropriate; reject unknown keys, oversized bodies, malformed identifiers, arbitrary URLs/operators and sensitive metadata. Enquiry form fields have their own strict allowlist.

**Approved — abuse controls:** per-IP and per-visitor rate limits, request/body size limits, origin allowlist as a browser control (not proof of identity), idempotency enforcement, basic bot protection/CAPTCHA if abuse warrants it, and monitoring of rejection/rate-limit counts. The in-process limiter resets on restart; a shared limiter store would require an additional service/dependency and is not in the approved stack.

**Approved — visitor form company association:** normalize the submitted email domain and match it against active `Company.domain` values. If exactly one active company matches, associate the Contact and website-form Lead with it. If several active companies match, choose the oldest active company. Archived companies are excluded from matching. If no active company matches, create a new unowned Prospect company and a Contact from the form, then create an unassigned `website_form` Lead; this triggers the existing ownerless-lead notification to Sales Managers and Admins. For a new Prospect, leave optional industry, employeeCount and derived companySize unset; use the schema's Prospect accountStatus default. The company-domain matching rule does not define email-based Contact deduplication; visitor identity continues to use the established visitorId flow.

**Approved visitor identity behavior:** once a Contact has been resolved by the approved identity policy, exact visitorId lookup finds anonymous Activities; back-fill only those matching the same visitorId; score newly identified eligible events using the atomic Company update. sessionId groups events only within the same visitorId and never joins different visitor identities. First identification wins; retries do not score an event twice. Do not score archived companies.

## 6. Scheduled jobs and lifecycle

**Approved:** reminder run is daily at 09:00 in the application timezone read from `APP_TIMEZONE` (default `Asia/Kolkata`); the same timezone governs every application date calculation. Reminder eligibility compares calendar dates, not due-time instants: send daily from three calendar days before the due date through the due date inclusive. A task due today receives its 09:00 reminder even when its due time has already passed. Completed tasks stop reminders; at most one reminder per task per calendar date. Company purge is optional and last priority.

**Approved — scheduler:** use an in-process scheduler (`node-cron`) inside the **single API instance**. Read `APP_TIMEZONE` once from the environment, defaulting to `Asia/Kolkata`, and use it for the daily 09:00 schedule and all calendar-date calculations. On API startup, run a catch-up scan for eligible task/date reminder keys that do not yet have a persisted Notification. The deterministic `dedupeKey = taskId:YYYY-MM-DD` and unique partial index prevent duplicate notifications if startup catch-up and the scheduled run overlap. Persist notification before Socket.IO delivery.

An in-process scheduler cannot run while its host is asleep or stopped. Production must use a host capable of running a long-lived Node.js process; do not rely on a sleeping free tier to execute the 09:00 job. The startup catch-up scan runs when the API starts again; it does not guarantee replay of every missed historical date.

**Out of scope:** running multiple API instances. If that changes, a distributed claim/lock or external scheduler and shared coordination will be required to prevent duplicate scheduled execution. Do not add that infrastructure for the current single-instance plan.

**Approved — optional company purge:** the same in-process scheduler may invoke the optional purge job after the archive/restore/purge lifecycle is tested. Cadence and operational recovery policy are not frozen; company purge remains last priority.

## 7. Keeping dynamic campaign audiences current

**Approved:** audience membership is dynamic; CampaignAccounts records each membership period with joinedAt/leftAt; archive sets leftAt; purge retains membership history and company-name snapshot.

**Approved — event-driven recomputation:** reevaluate affected active campaigns when a Company is created, restored, archived, or changed in an audience-relevant field (industry, location, companySize, intentScore); when scoring changes intentScore; and when a Campaign is created, activated, edited (criteria or date window), or completed. Recompute only affected company/campaign pairs where practical. If a company stops matching, set leftAt; if it starts matching again, create a new membership row with joinedAt. Use an idempotent service so repeated triggers do not create duplicate active rows.

**Approved:** add a periodic reconciliation pass (daily at 09:15 in `APP_TIMEZONE`) as a repair mechanism for missed triggers, not as the primary update mechanism. Use synchronous service-level recomputation when the relevant company, score or campaign mutation succeeds, with the approved periodic reconciliation pass repairing missed triggers; a durable event/outbox system is not required.

## 8. MongoDB transactions and Atlas Free tier

**Approved:** use multi-document transactions where a partially completed operation would violate an important invariant:
- User reassignment across collections followed by user deletion.
- Contact lead reassignment followed by contact deletion.
- Company archive/restore with CampaignAccounts membership changes.
- Company purge across collections plus campaign purge-counter updates.

Single-document atomic updates are sufficient for once-per-event intent scoring and the campaign target claim (`targetReachedAt` absent → atomically set it; notify only if the update matched). Reminder uniqueness is enforced by the unique partial index. Keep transactions short, avoid external network/socket calls inside them, and publish notifications only after commit. If a transaction is not available in the selected deployment, use an explicit recoverable workflow with idempotent steps; do not silently perform a multi-document sequence as if it were atomic.

**Assumption — external documentation, confirm before deployment:** Atlas Free clusters are replica sets (three nodes), and MongoDB multi-document transactions are supported on replica sets. Free tier is a constrained shared development tier: 512 MB storage, shared resources, no sharding, limited operational/monitoring features and limited backup capabilities. Retain a tested manual `mongodump`/`mongorestore` backup path. Aggregation pipelines have a 50-stage maximum and cannot spill to disk with `allowDiskUse`; storage and throughput are limited. Treat Free as suitable for development/assessment-scale use, not a production reliability guarantee. Confirm current limits before deployment. Sources: [Atlas Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), [MongoDB transaction production considerations](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/).

## 9. Testing and deployment topology

**Approved — testing layers:**
- Unit-test service rules: role/replacement matrix, contact reassignment, lead status reopening, intent score caps/once-only flags, campaign attribution and target threshold, reminder windows and timezone boundaries.
- Integration-test Express routes, validators, auth/role middleware, Mongoose indexes, transaction rollback, public tracking abuse controls and Socket.IO authorization against a real MongoDB replica-set test database.
- Lifecycle tests cover archive → restore before 30 days → purge after 30 days, including related records, campaign membership snapshots and retained totals.
- Concurrency tests race duplicate event ingestion, target notification claims, reminder jobs and audience membership updates.
- Frontend tests cover role-specific rendering and API error states; they do not replace backend authorization tests.
- End-to-end tests exercise registration/approval/login, demo identification, lead assignment, notifications, campaign reporting and reminders. Use a controllable clock for date/time cases.

**Approved — deployment topology:** any host capable of running a long-lived Node.js process is acceptable; the hosting provider will be selected later. Production serves the unified React app (public pages and CRM) and API from one origin through Express, keeping cookies and Socket.IO first-party and same-origin, with no separate website hosting. Do not rely on a sleeping free tier for the daily scheduler.

**Approved — implementation sequence:** deploy a minimal walking skeleton early—frontend login page, API login/session endpoint, and an authenticated Socket.IO connection—then verify same-origin cookie delivery, login and socket authentication. Do this before building dashboards. This is an early integration gate, not a final deployment task.

Store secrets in deployment environment variables, restrict Atlas network access, use HTTPS, and run database migrations/index creation as controlled deployment steps. If multiple API instances are introduced later, revisit scheduler coordination and Socket.IO scaling; multi-instance deployment is out of scope for the current design.

## 10. Dependencies

Only packages needed for the named stack and requested backend capabilities are listed. All package choices in this table are approved except the explicitly deferred AI SDK.

| Package | Purpose | App | Status |
|---|---|---|---|
| `express` | HTTP API framework | backend | **Approved** |
| `react` | React UI runtime | frontend | **Approved** |
| `react-dom` | React DOM renderer | frontend | **Approved** |
| `react-router-dom` | Client-side routing and protected route boundaries | frontend | **Approved** |
| `axios` | HTTP client with one credentialed instance | frontend | **Approved** |
| `recharts` | Dashboard charts | frontend | **Approved** |
| `tailwindcss` | Utility-first frontend styling | frontend | **Approved** |
| `vite` | Frontend development server and production build tool | frontend | **Approved** |
| `mongoose` | MongoDB object modeling and schema/index definitions | backend | **Approved** |
| `jsonwebtoken` | Sign and verify JWTs | backend | **Approved** |
| `bcrypt` | Password hashing | backend | **Approved** |
| `cookie-parser` | Parse incoming cookie headers | backend | **Approved** |
| `cors` | Enforce configured browser CORS policy | backend | **Approved** |
| `helmet` | Set standard HTTP security headers | backend | **Approved** |
| `express-rate-limit` | Per-process IP rate limiting for public endpoints | backend | **Approved** |
| `zod` | Request validation schemas and allowlists | backend | **Approved** |
| `socket.io` | Real-time server | backend | **Approved** |
| `socket.io-client` | Browser Socket.IO client | frontend | **Approved** |
| `dotenv` | Load local environment variables | backend | **Approved** |
| `@google/genai` | Official Google Gen AI SDK for the first AI feature, account summary | backend | **Deferred until the AI milestone** |
| `node-cron` | In-process daily reminder schedule in the single API instance | backend | **Approved** |
| `vitest` | Unit and frontend test runner | development | **Approved** |
| `supertest` | HTTP integration testing for Express | development | **Approved** |
| `mongodb-memory-server` | In-memory MongoDB replica set for transaction/integration tests | development | **Approved** |

Do not add another package without a stated need and your approval. The AI SDK is deferred: do not install it or write AI code until all core milestones pass testing and the AI milestone is explicitly started. The first AI feature is a permission-scoped, read-only account summary. Vite, Vitest, Supertest and mongodb-memory-server (configured as a replica set) are the approved build/test tooling choices.

## 11. Architectural Decision Log

Each row records the status of the decision, not whether implementation exists.

| Decision | Reason | Alternatives | Trade-offs | Status |
|---|---|---|---|---|
| MERN monorepo with two app areas (`frontend/`, `backend/`) | Single React frontend serves both public pages and authenticated CRM routes | Separate `demo-website/` app or separate repos | Unified codebase, single deployment origin, no separate `DEMO_ORIGIN` | **Approved (9 Dec 2026)** |
| Unified React public pages + isolated tracking client | Public visitor simulation and enquiry form live in `frontend/` without login | Separate plain HTML/vanilla JS `demo-website/` | Single UI stack; public tracking stays unauthenticated with `credentials: 'omit'` | **Approved (9 Dec 2026)** |
| React feature folders, role route guards and AuthContext | Organizes CRM UI and centralizes session state | Flat components; Redux; per-feature auth state | Familiar/simple state model; guards are not security boundaries | **Approved** |
| Axios single instance with credentials | Consistent cookie/API configuration | Fetch; multiple Axios clients | Centralized behavior; shared client must stay generic | **Approved** |
| Express routes → controllers → services → Mongoose models | Keeps transport, business rules and persistence separate | Controllers contain logic; domain-driven modules | Clear review/testing; modest structure overhead | **Approved** |
| Backend owns authorization and business rules | Prevent client-side privilege bypass and inconsistent state | Frontend-only guards | Secure enforcement; more backend tests required | **Approved** |
| JWT in httpOnly cookie, one-hour sliding expiry | Frozen authentication design | Bearer token in localStorage; server sessions | Reduces JS token exposure; requires same-site cookie and CSRF care | **Approved** |
| SameSite + exact-origin CORS + Origin validation + custom header | CSRF baseline for same-origin cookie-authenticated browser calls | SameSite-only; double-submit token by default | Lightweight baseline; public tracking endpoint uses exact-origin `CRM_ORIGIN` CORS and no cookie | **Approved** |
| Socket.IO authenticates with same cookie | One identity source for HTTP and real-time | Separate socket token; polling only | Consistent auth; depends on same-site deployment and cookie credentials | **Approved** |
| Public allowlisted tracking API with abuse controls | Public MarketPulse visitors have no authenticated user session | Require CRM login; accept arbitrary payloads | Enables public tracking; public surface needs strict validation and rate limits | **Approved** |
| Services own domain workflows and atomic guards | Cross-document invariants must be enforced centrally | Model hooks; route/controller logic | Easier to test; service boundaries need discipline | **Approved** |
| Event-triggered campaign audience updates plus reconciliation | Keeps dynamic membership timely and repairs missed triggers | Full recompute on every read; periodic-only scan | More write-path work; avoids stale audiences between scans | **Approved** |
| Durable Notifications plus unique reminder dedupe key | Prevents duplicate task/date reminders | Separate ReminderLogs; in-memory sent set | Durable guard; key and timezone must be consistent | **Approved** |
| In-process scheduler plus startup catch-up on one API instance | Fits current single-instance deployment and recovers missed current-date work | Dedicated worker; external cron; timer per replica | Simple operations; cannot run while host is down; multi-instance requires coordination | **Approved** |
| Multi-document transactions for multi-record reassignment/lifecycle operations | Prevent partially applied destructive workflows | Compensating workflows without transactions | Stronger consistency; transaction scope/timeouts require care | **Approved** |
| Gemini behind a thin read-only provider wrapper; account summary is the first AI feature | Provider can be changed and caller permissions preserved | Direct SDK calls throughout services; no AI | AI work is deferred until all core milestones pass testing | **Approved; AI milestone deferred** |
| Atlas Free as initial database tier | Frozen cost/development baseline | Local MongoDB; paid dedicated tier | Low cost; constrained capacity and operational guarantees | **Approved** |

## 12. Role-scoped dashboard and remaining approval gate

**Approved — Marketing Manager dashboard:** show campaign totals, active campaigns, enquiries and conversion rate per campaign, attributed leads by status, and the high-intent company count. Do not show per-Sales-Representative sales performance.

**Approved — AI milestone:** the first AI feature is a permission-scoped, read-only account summary. Start it only after every core milestone has passed testing. Do not install `@google/genai` or write AI-related code before the AI milestone task explicitly begins.

**Approved — decisions:** U-08 through U-13 are closed by Requirements v1.0 Addendum 2. No open architecture unknowns remain. The hosting provider itself may be selected later from hosts that support a long-lived Node.js process; that selection does not reopen the deployment architecture. The API contract remains a planned document to be written before API implementation. No implementation code or code folders are created by this architecture document.
