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
Repository structure (frontend foundation and core company/contact screens are implemented; demo website remains planned):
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
- [Authorization Matrix](docs/auth-matrix.md) — Approved v1.3; role, scope, and account-status authorization rules.
- [API Contract](docs/api-contract.md) — Draft v1.1, Parts A & B (unapproved draft); API conventions, authentication, user management, CRM resources, public tracking, analytics, notifications, and Socket.IO.

## Development workflow
ChatGPT helps clarify requirements, plan architecture and tasks, and review implementation. Antigravity implements one task at a time. Changes are reviewed and verified before they are treated as complete, and documentation is updated after verified changes.

## Prerequisites
Setup instructions are pending while backend and frontend implementation are completed.

## Installation
Setup instructions are pending while backend and frontend implementation are completed.

## Environment variables
Setup instructions are pending while backend and frontend implementation are completed.

## Running the app
Setup instructions are pending while backend and frontend implementation are completed.

## API overview
Backend implementation is in progress. Authentication, user management, companies, contacts, leads, public tracking, campaigns, notifications, and Socket.IO APIs are present; tasks, activities read/reporting, and analytics remain in progress. Frontend foundation/auth and Companies/Contacts screens are implemented; Leads and remaining screens are pending. See [docs/project-status.md](docs/project-status.md) for the reviewed task state.

## Current status
See [docs/project-status.md](docs/project-status.md) for the current project status.
