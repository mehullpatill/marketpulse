# MarketPulse

## Project overview
MarketPulse is a single-application MERN B2B sales and marketing intelligence platform. One React frontend serves both unauthenticated public pages (`/`, `/product`, `/pricing`, `/brochure`, `/contact`, `/login`, `/register`) and authenticated role-scoped CRM workflows (`/app/*`), backed by a single Express/Socket.IO API and MongoDB.

## Modules and features
- **Public pages and visitor tracking (`/`, `/product`, `/pricing`, `/brochure`, `/contact`):** unauthenticated visitor activity capture (`homepage_visit`, `product_page_visit`, `pricing_page_visit`, `brochure_download`, once-per-returning-session `repeat_visit`) via `POST /api/public/tracking/events` (`credentials: 'omit'`, `Idempotency-Key`) and enquiry identification via `POST /api/public/tracking/identify` with domain-based Company/Contact/Lead association.
- **Authentication and user administration:** public Pending registration (`Sales Representative`), Admin approval/rejection, manager assignment, role changes, disablement, deletion with compatible Active replacement reassignment, self profile updates, and password changes using `httpOnly` JWT cookies (`SameSite=Lax`, 1-hour sliding expiry).
- **Companies and intent scoring:** company CRUD, role-scoped owner assignment, 30-day archive/restore visibility lifecycle, raw intent scoring (max `80`: `+5`, `+10`, `+20`, `+15`, `+30`; display-only repeat visits), and visitor activity timeline (`GET /api/activities`).
- **Contacts and leads:** company-linked contacts with transactional deletion + same-company lead reassignment; leads pipeline (`New` → `Converted`/`Lost`) with notes, assignment, and permanent campaign attribution.
- **Campaigns:** dynamic `CampaignAccounts` audience membership tracking (`joinedAt` / `leftAt`), enquiry/conversion reporting, target claims, and daily reconciliation.
- **Tasks and notifications:** task CRUD with `APP_TIMEZONE` derived `Overdue` status, daily `09:00` reminders with startup catch-up and `taskId:YYYY-MM-DD` deduplication, recipient-isolated notifications, and live Socket.IO delivery.
- **Analytics:** backend-computed, role-scoped Sales (`GET /api/analytics/sales`) and Marketing (`GET /api/analytics/marketing`) analytics.

## Technology stack
- **Architecture:** MERN monorepo (`frontend/` and `backend/`)
- **Database:** MongoDB (Atlas or local replica set) with Mongoose (`8.x`)
- **Backend:** Node.js, Express (`4.x`), Zod, bcrypt, jsonwebtoken, Helmet, CORS, express-rate-limit, node-cron, Socket.IO
- **Frontend:** React (`19.x`), React Router (`7.x`), Vite (`8.x`), Tailwind CSS (`4.x`), Axios, socket.io-client
- **Testing:** Vitest, Supertest, `mongodb-memory-server`

## Repository structure
```text
marketpulse/
├── frontend/          # Unified React app (public website routes + authenticated /app CRM)
├── backend/           # Express API, Mongoose models, cron jobs, Socket.IO, static serving
├── docs/              # Requirements, schema, architecture, API contract, status & review logs
├── AGENTS.md
└── README.md
```

## Prerequisites
- **Node.js:** v22+ (tested on Node `v22.23.3`) and `npm`
- **MongoDB:** MongoDB Atlas cluster or local MongoDB replica set (required for multi-document transactions)

## Environment setup
Copy `backend/.env.example` to `backend/.env.local` (or `backend/.env`) and supply real values for placeholders. Never commit `.env` or `.env.*` secret files.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `5000` | HTTP port for the Express + Socket.IO server |
| `MONGODB_URI` | Yes | — | Valid `mongodb://` or `mongodb+srv://` connection string |
| `JWT_SECRET` | Yes | — | Signing secret (at least 16 characters; cannot use example placeholder) |
| `JWT_EXPIRES_IN` | No | `1h` | JWT expiry duration string (contract specifies 1 hour) |
| `APP_TIMEZONE` | No | `Asia/Kolkata` | Valid IANA timezone used for task dates, analytics, and `09:00` reminders |
| `TRUST_PROXY` | No | `0` | Express proxy trust (`0`, `false`, `true`, hop count, preset, or IP/CIDR list) |
| `CRM_ORIGIN` | **Yes in production** | `http://localhost:5173` (dev) | Exact single application origin (`https://...` in production HTTPS deployments; `http://localhost:5173` in Vite dev) |
| `SEED_ADMIN_NAME` | For admin seed | `Platform Admin` | Initial Admin display name used by `src/scripts/seedAdmin.js` |
| `SEED_ADMIN_EMAIL` | For admin seed | — | Initial Admin email used by `src/scripts/seedAdmin.js` |
| `SEED_ADMIN_PASSWORD` | For admin seed | — | Initial Admin password (8–72 UTF-8 bytes) used by `src/scripts/seedAdmin.js` |

## Installation

### Backend installation
```bash
cd backend
npm install
```

### Frontend installation
```bash
cd frontend
npm install
```

### Optional database setup scripts (from `backend/`)
Ensure schema indexes non-destructively and seed the initial Active Admin account:
```bash
cd backend
node src/scripts/syncIndexes.js
node src/scripts/seedAdmin.js
```

## Development workflow
Run the Express API (`http://localhost:5000`) and the Vite dev server (`http://localhost:5173`) in separate terminals. Vite proxies `/api` and `/socket.io` requests to `http://127.0.0.1:5000` (`changeOrigin: false`), preserving same-origin cookies and `CRM_ORIGIN=http://localhost:5173` header checks.

Terminal 1 (Backend):
```bash
cd backend
npm run dev
```

Terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```

## Test commands

### Backend tests (isolated `mongodb-memory-server` replica set)
```bash
cd backend
npm test
```
For watch mode during development:
```bash
cd backend
npm run test:watch
```

### Frontend unit tests
```bash
cd frontend
npm test
```

## Production build and single-origin startup
In production (`NODE_ENV=production`), **build the React frontend first**, then start the backend Express server. There is no separate frontend host:

1. Build the unified React frontend into `frontend/dist`:
```bash
cd frontend
npm run build
```

2. Configure production environment variables (including `NODE_ENV=production`, a valid `MONGODB_URI`, strong `JWT_SECRET`, and the exact deployed `CRM_ORIGIN`), then start Express + Socket.IO:
```bash
cd backend
NODE_ENV=production npm start
```

### Single-origin production behavior
- **Unified origin:** Express serves static assets from `frontend/dist` and handles client-side React Router SPA fallback (`index.html`) for public routes (`/`, `/product`, `/pricing`, `/brochure`, `/contact`, `/login`, `/register`), authenticated CRM routes (`/app/*`), and direct browser refreshes on nested routes.
- **API isolation:** All `/api/*` routes are registered before static/SPA middleware, and unmatched `/api/*` paths always return the standard `404` JSON envelope (`NOT_FOUND`) rather than `index.html`.
- **Missing asset safety:** Missing asset requests (`/assets/*` or file extensions other than `.html`) fall through to `404` instead of returning `index.html`.
- **Security boundaries:** Express does not serve `backend/` source files, dotfiles (`dotfiles: 'ignore'`), logs, or `.env*` files. Same-origin `httpOnly` cookies, CSRF `Origin` + `X-Requested-With` guards, Socket.IO origin/JWT checks, and exact-origin public tracking CORS remain enforced against `CRM_ORIGIN` (with `Secure` cookies and `upgrade-insecure-requests` active on `https://` `CRM_ORIGIN` deployments).
- **Scheduler:** Runs inside the single long-lived Express process (`node-cron` daily at `09:00` in `APP_TIMEZONE` plus startup catch-up scan).

## Documentation index
- [Requirements Freeze v1.0](docs/requirements-v1.0.md)
- [Database Schema](docs/database-schema.md)
- [Architecture](docs/architecture.md)
- [Authorization Matrix](docs/auth-matrix.md)
- [API Contract (Parts A & B)](docs/api-contract.md)
- [Open Unknowns](docs/open-unknowns.md)
- [Project Status](docs/project-status.md)
- [Review Log](docs/review-log.md)
