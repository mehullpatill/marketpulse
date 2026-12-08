# MarketPulse

## Project overview
MarketPulse is a MERN-based B2B sales and marketing intelligence platform. It brings company and contact records, lead and opportunity management, visitor intent signals, campaigns, tasks, notifications, and role-scoped analytics into one platform.

## Problem statement
Sales and marketing teams need a shared view of business accounts, contacts, sales leads, engagement intent, campaign performance, and follow-up work. MarketPulse is intended to provide that connected view, with backend-enforced access by role.

## Roles
- **Admin:** account approval and role management, global platform oversight, and global analytics.
- **Sales Manager:** team-level sales visibility and management, including relevant company restoration and team metrics.
- **Sales Representative:** assigned/owned sales work and personal metrics.
- **Marketing Manager:** marketing and campaign performance.

## Modules and features
- **User management and authentication:** public registration, Admin approval, role assignment, and authenticated access.
- **Companies:** company records, ownership, intent summaries, archive/restore lifecycle, and retention.
- **Contacts:** company-linked contact management and visitor identity association.
- **Leads and opportunities:** lead assignment, status progression, notes/follow-ups, opportunity value, and campaign attribution.
- **Demo website and visitor activities:** simulated visitor tracking and form-based visitor identification.
- **Intent scoring:** backend-calculated company intent based on the approved event scores.
- **Campaigns:** campaign lifecycle, dynamic audience membership/history, attribution, enquiry/conversion reporting, and targets.
- **Tasks and reminders:** assigned follow-up work, due dates, and scheduled reminders.
- **Notifications:** persisted notifications with real-time Socket.IO delivery.
- **Analytics:** role-scoped sales, marketing, campaign, and company insights.
- **AI:** the first feature is a read-only, permission-scoped account summary, implemented only after all core milestones pass testing; the AI SDK is deferred until that milestone.

## Tech stack
- **Architecture:** MERN monorepo.
- **Database:** MongoDB Atlas Free tier with Mongoose.
- **Backend:** Node.js and Express.
- **Frontend:** React and Tailwind CSS.
- **Demo website:** plain HTML and vanilla JavaScript.
- **HTTP client:** Axios.
- **Charts:** Recharts.
- **Real-time:** Socket.IO.
- **Optional AI provider:** Gemini through a thin provider wrapper.

## Repository layout
Planned repository structure (implementation directories and package manifests do not exist yet):
```text
marketpulse/
├── frontend/
├── backend/
├── demo-website/
├── docs/
├── AGENTS.md
└── README.md
```

## Documentation index
- [Requirements Freeze v1.0](docs/requirements-v1.0.md) — approved product requirements, implementation constraints, and Addenda 1 and 2, including the closed U-08 through U-13 decisions.
- [Database Schema](docs/database-schema.md) — approved collection fields, relationships, indexes, and lifecycle integrity rules.
- [Architecture](docs/architecture.md) — approved application structure, security, dependencies, scheduling, testing, dashboard scope, and deployment topology.
- [Open Unknowns](docs/open-unknowns.md) — decision register; all tracked unknowns U-01 through U-13 are closed and no open requirements or architecture unknowns remain.
- [Project Status](docs/project-status.md) — current document state, key decisions, completed/pending work, risks, and next action.
- [Authorization Matrix](docs/auth-matrix.md) — Draft v1.1 (unapproved draft); role, scope, and account-status authorization rules (unconfirmed permissions require verification against the frozen requirements).
- [API Contract](docs/api-contract.md) — Draft v1.1, Part A only (unapproved draft); API-wide conventions, authentication, and user-management endpoints. Remaining resource endpoint contracts are pending.

## Development workflow
ChatGPT helps clarify requirements, plan architecture and tasks, and review implementation. Antigravity implements one task at a time. Changes are reviewed and verified before they are treated as complete, and documentation is updated after verified changes.

## Prerequisites
Not yet available; implementation has not started (to be completed after TASK-001 and completion of the remaining API contract sections).

## Installation
Not yet available; implementation has not started (to be completed after TASK-001 and completion of the remaining API contract sections).

## Environment variables
Not yet available; implementation has not started (to be completed after TASK-001 and completion of the remaining API contract sections).

## Running the app
Not yet available; implementation has not started (to be completed after TASK-001 and completion of the remaining API contract sections).

## API overview
Not yet implemented. Part A (API-wide conventions, authentication, and user-management endpoints) is drafted in [docs/api-contract.md](docs/api-contract.md) (Draft v1.1); remaining resource endpoint contracts are pending and no backend endpoints exist yet.

## Current status
See [docs/project-status.md](docs/project-status.md) for the current project status.
