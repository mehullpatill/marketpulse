# MarketPulse — Requirements Freeze v1.0

**Version:** 1.0 · 9 December 2026
**Status:** Approved v1.0 with Addendum 2 and Single-Application Architecture Change, 9 December 2026

Requirements are frozen based on the decisions confirmed in this conversation. This document records the binding requirements for implementation planning. No implementation code is authorized by this documentation task.

The following decisions are binding for implementation planning. Earlier recommendations that conflict with these decisions are superseded. The first addendum resolves U-01 through U-04 and clarifies U-07. Requirements v1.0 Addendum 2 closes U-08 through U-13. The 9 December 2026 architecture change unifies the public visitor-facing pages and the authenticated CRM inside the single React `frontend/` application (replacing the earlier separate `demo-website/` plan).

## 1. Final confirmed requirements

### 1.1 Authentication and user management

- Public registration is open.
- Registration always creates a **Pending** account with the default non-privileged role **Sales Representative**.
- Users cannot choose their role during registration.
- Only an Admin can approve an account and assign or change its role on approval. The account remains Pending until Admin approval.
- The initial Admin is created through a seed script using credentials supplied through environment variables.
- Authentication uses JWT in an httpOnly cookie, with a one-hour sliding expiry.
- Passwords must be securely hashed.
- Backend APIs enforce authentication and role-based authorization.
- Before deleting a user, all assigned records requiring reassignment must be reassigned.
- The Admin manually selects the replacement.
- The replacement must be an active user and must satisfy the compatibility matrix below:
  - Sales Representative → Sales Representative or Sales Manager
  - Sales Manager → Sales Manager or Admin
  - Marketing Manager → Marketing Manager or Admin
  - Admin → another Admin
- An Admin cannot delete their own account.
- The last remaining Admin cannot be deleted.
- If no eligible replacement exists, deletion is blocked with a clear error.
- Reassignment must succeed before deletion proceeds.

### 1.2 Company lifecycle

- Company deletion is an archive operation first.
- Archiving hides the company and its contacts, leads, and tasks.
- An archived company can be restored within its 30-day retention period by an Admin or Sales Manager.
- Restoring a company also restores visibility of its associated contacts, leads, and tasks.
- Archived company data is purged after 30 days.
- The purge deletes the company, its contacts, activities, tasks, and leads. Leads are deleted because `companyId` is required.
- Campaign membership history remains readable using a company-name snapshot.
- Campaign attribution via `campaignId` remains permanent.
- The purge job is optional and is to be implemented last.

### 1.3 Contact lifecycle

- Contacts can be created, edited, listed, searched, and deleted.
- A contact cannot be deleted while leads reference it.
- Associated leads must first be reassigned to another contact belonging to the same company.
- If no eligible replacement contact exists, contact deletion is blocked with a clear error.

### 1.4 Leads and opportunities

- Website-form leads go to the company owner; if the company has no owner the lead is unassigned and Sales Managers and Admins are notified.
- Leads require a company association; contact association is optional.
- Leads support assignment, status changes, notes/follow-ups, and conversion.
- Opportunity value is supported.
- Lead statuses are: New, Contacted, Qualified, Proposal, Negotiation, Converted, and Lost.
- `Converted` and `Lost` are final statuses unless an Admin or Sales Manager reopens the lead.
- Campaign attribution is attached through `campaignId` when a lead is created within the relevant campaign dates. Attribution is permanent.
- Recommended lead fields remain subject to reconciliation with the approved schema: title, company, optional contact, assignee, status, estimated value, currency, expected close date, source, campaign, creator, and timestamps.

### 1.5 Public MarketPulse pages and visitor activities

- Public MarketPulse pages and authenticated CRM pages belong to the same React application (`frontend/`).
- Public visitors can access public-facing pages (landing, product, pricing, brochure, and enquiry/contact form) without CRM authentication.
- Visitor identification is performed through the enquiry/contact form on the public MarketPulse pages.
- The public MarketPulse pages simulate tracked visitor activity.
- Activity records should support company/visitor references, event type, page, session, timestamp, and validated event-specific metadata.
- Metadata examples include referrer, product/page identifier, pricing plan viewed, brochure identifier, and enquiry category.
- Do not store passwords or unnecessary sensitive information in activity metadata.

### 1.6 Intent scoring

**Frozen scoring rule**

| Event | Points |
|---|---:|
| Homepage visit | +5 |
| Product page visit | +10 |
| Pricing page visit | +20 |
| Brochure download | +15 |
| Contact form submission | +30 |
| Repeat visit | 0 — display-only |

- Each event type contributes at most once per company.
- Repeat visits are tracked for display but are not scored.
- Intent score is calculated by the backend.
- **Maximum achievable score: 80.**
- Low Intent: 0–39.
- Medium Intent: 40–69.
- High Intent: 70–80 (High is 70+).
- The maximum score is 80 because the five scored event types total 80 points.

**Deviation from the original assessment:** The assessment's original scoring model included repeat visits as a scored event and described a maximum normalized score of 100. MarketPulse v1.0 instead makes repeat visits unscored and uses the raw maximum of 80. The High Intent threshold remains 70+, as explicitly decided. This deviation must be documented in the requirements and intent-scoring documentation; do not silently normalize the score to 100.

### 1.7 Campaigns and audience history

- Campaigns support creation, editing, deletion/archive, audience criteria, and statuses: Draft, Active, Completed.
- Audience membership is dynamic: companies continuously enter or leave the audience as they match or stop matching criteria.
- `CampaignAccounts` preserves membership history through `joinedAt` and `leftAt`.
- When a company is archived, its campaign membership row receives a `leftAt` timestamp and it is removed from the active campaign audience. Historical membership is retained.
- When a company is permanently purged, its campaign membership row is retained with a company-name snapshot.
- Campaign enquiry and conversion totals must not decrease or silently change because of a company purge. A campaign totals snapshot is stored at company purge time to preserve historical totals.
- Lead attribution through `campaignId` is permanent.
- Campaign targets support a configurable metric and count: enquiries or conversions.
- An enquiry is a Lead attributed to the campaign that originated from a website contact-form submission within the campaign dates, with both start and end inclusive.
- A conversion is an attributed Lead whose status is `Converted`.
- If an open Lead already exists for the same company and campaign, a new website contact-form submission creates an Activity but no new Lead.
- A campaign target is reached when the selected metric count is greater than or equal to `targetValue`; send the target notification once only.
- Campaign reporting must remain readable even if a company later leaves the audience or is purged. The company-name snapshot is retained for this purpose.

### 1.8 Tasks and reminders

- Task statuses: Pending, In Progress, Completed, Overdue.
- Completed tasks immediately stop receiving reminders.
- Reminders are sent daily from three days before the due date through the due date itself.
- One fixed daily reminder run occurs at **09:00** in one configured application timezone, for example `Asia/Kolkata`.
- At most one reminder per task per calendar date.
- Deduplication uses `taskId + date`.
- Overdue is derived when a Pending or In Progress task passes its due date. Completed tasks remain Completed.
- Company lifecycle determines associated task visibility and deletion: tasks are hidden when the company is archived, visible again when it is restored within the retention period, and deleted when the company is permanently purged.

### 1.9 Notifications

Recommended recipient rules:

| Event | Recipients |
|---|---|
| High-intent identification | Company owner and relevant Sales Manager |
| New lead assignment | Assigned Sales Representative |
| Task reminder | Assigned task user |
| Lead status change | Assigned representative and relevant Sales Manager |
| Campaign reaches target | Campaign creator and Marketing Managers |
| Ownerless website lead | Sales Managers and Admins |

- Notifications are persisted in MongoDB, with no TTL expiry.
- Socket.IO provides real-time delivery.

### 1.10 Analytics and AI

- Sales Representatives see their own metrics.
- Sales Managers see team metrics.
- Admins see global metrics.
- Marketing Managers see marketing and campaign performance.
- Analytics are computed on the backend and respect authorization.
- AI features remain optional, read-only, and permission-scoped to the requesting user.
- Gemini is accessed through a thin provider wrapper.

### 1.11 Technical baseline

| Area | Frozen decision |
|---|---|
| Architecture | MERN |
| Repository | `frontend/`, `backend/` (single React frontend serving both public and authenticated CRM routes) |
| Database | MongoDB Atlas free tier |
| Styling | Tailwind CSS |
| HTTP client | Axios |
| Charts | Recharts |
| Authentication | JWT in httpOnly cookie |
| Real-time | Socket.IO |
| File uploads | No Multer for now |
| Implementation order | Backend first |
| Initial Admin | Environment-backed seed script |
| Company purge | Optional, implemented last |

## 2. Explicit implementation constraints

These rules must be carried into `AGENTS.md` and the implementation task prompts:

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

## 3. Freeze declaration

**MarketPulse Requirements v1.0 — Frozen**

**Scope:** Core B2B sales and marketing intelligence platform.

**Requirements changes:** Any new or changed requirement after this point must be recorded as a versioned change, not silently introduced during implementation.

**Open items:** No open requirements or architecture unknowns remain. U-01 through U-07 are resolved by the first addendum and prior approvals; U-08 through U-13 are closed by Requirements v1.0 Addendum 2 below.

## 4. Requirements v1.0 Addendum

**Addendum status:** Confirmed  
**Purpose:** Resolve U-01 through U-04 and record the clarification for U-07. These decisions supplement Requirements v1.0 and do not replace or reopen previously frozen requirements.

### U-01 — Default role for pending registrations

**Confirmed requirement**

- Public registration creates a user with status `Pending`.
- The default role is `Sales Representative` (least privilege).
- The registrant cannot select or assign their own role.
- An Admin can assign or change the user's role when approving the account.
- The account remains Pending until Admin approval.

### U-02 — User deletion and replacement-role compatibility

**Confirmed requirement**

Before deleting a user, all assigned records requiring reassignment must be reassigned to an eligible replacement selected manually by an Admin.

The replacement must be an active user and must satisfy this compatibility matrix:

| User being deleted | Eligible replacement |
|---|---|
| Sales Representative | Sales Representative or Sales Manager |
| Sales Manager | Sales Manager or Admin |
| Marketing Manager | Marketing Manager or Admin |
| Admin | Another Admin |

Additional restrictions:

- An Admin cannot delete their own account.
- The last remaining Admin cannot be deleted.
- If no eligible replacement exists, deletion is blocked with a clear error.
- Reassignment must succeed before deletion proceeds.

### U-03 — Company restoration

**Confirmed requirement**

- An archived company can be restored within its 30-day retention period.
- Only Admins and Sales Managers can restore archived companies.
- Restoring a company also restores visibility of its associated contacts, leads, and tasks.
- The existing 30-day permanent purge rule remains unchanged.

### U-04 — Campaign audience history and purge behaviour

**Confirmed requirement**

When a company is archived:

- Its campaign membership row receives a `leftAt` timestamp.
- It is removed from the active campaign audience.
- Its historical campaign membership is retained.

When a company is permanently purged:

- Its campaign membership row is retained.
- The company-name snapshot remains available for historical reporting.
- Campaign enquiry and conversion totals must not decrease or silently change because of the purge.
- A campaign totals snapshot is stored at company purge time to preserve historical totals.

Dynamic audience membership remains in effect for active companies. Campaign lead attribution through `campaignId` remains permanent.

### U-07 — Tasks associated with company lifecycle

**Confirmed clarification**

The existing company lifecycle rules already define task behaviour:

- When a company is archived, its associated tasks are hidden.
- When the company is restored within the retention period, its associated tasks become visible again.
- When the company is permanently purged, its associated tasks are deleted.

No additional lifecycle rule is required.


## 5. Requirements v1.0 Addendum 2

**Addendum status:** Approved · 7 December 2026  
**Purpose:** Close U-08 through U-13 and approve the architecture recommendations, dependency choices, dashboard scope, visitor association policy, and deployment topology recorded in `docs/architecture.md`. These decisions supplement the frozen v1.0 requirements.

### Architecture and dependency approvals

- All recommendations in `docs/architecture.md` are approved except where Addendum 2 specifies a different decision or deferral.
- The dependency table in `docs/architecture.md` is the approved package list. `@google/genai` is deferred until the AI milestone; it must not be installed before then.

### U-08 and U-09 — Reminder dates and application timezone

- Reminder eligibility compares calendar dates in the application timezone, not due-time instants.
- A task due today receives its 09:00 reminder even if its due time has already passed.
- The application reads one `APP_TIMEZONE` environment variable, defaulting to `Asia/Kolkata`.
- The same timezone is used by the scheduler and every application date calculation.

### U-10 — Marketing Manager dashboard

The Marketing Manager dashboard shows:
- Campaign totals.
- Active campaigns.
- Enquiries and conversion rate per campaign.
- Attributed leads by status.
- High-intent company count.

It does not show per-Sales-Representative sales performance.

### U-11 — First AI feature and implementation gate

- The first AI feature is an account summary.
- Build it only after all core milestones have passed testing.
- Do not install an AI package or write AI-related code before the AI milestone explicitly begins.
- The feature remains read-only and permission-scoped to the requesting user.

### U-12 — Public enquiry form company association

- Normalize the submitted email domain and match it against active `Company.domain` values.
- If one active company matches, associate the Contact and website-form Lead with it.
- If multiple active companies match, choose the oldest active company.
- Archived companies are excluded from matching.
- If no active company matches, create a new unowned Prospect company, a Contact from the form, and an unassigned `website_form` Lead. Notify Sales Managers and Admins through the existing ownerless-lead notification rule.
- For a new Prospect, leave optional industry, employeeCount and derived companySize unset and use the schema's Prospect accountStatus default.
- The company-domain matching rule does not define email-based Contact deduplication; visitor identity continues to use the established visitorId flow.

### U-13 — Production hosting and origin layout

- Production serves the unified React application (public pages and authenticated CRM pages) and the API from one origin through Express. Authentication cookies and Socket.IO are first-party and same-origin.
- Public tracking requests originate from the same MarketPulse origin as the CRM (`CRM_ORIGIN`; `http://localhost:5173` in local development). They call only the unauthenticated public tracking endpoints, which use exact-origin validation (`CRM_ORIGIN`) without authentication cookies or wildcard CORS.
- Any hosting provider capable of running a long-lived Node.js process is acceptable; the provider will be selected later.
- Do not rely on a sleeping free tier to run the daily 09:00 job.
- Keep the API-startup catch-up scan so eligible reminder work can be recovered after downtime or restart.
