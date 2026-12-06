# MarketPulse — Proposed Database Schema

**Status:** Design proposal for review; not an implementation authorization.  
**Source of truth:** `docs/requirements-v1.0.md` and `docs/open-unknowns.md`.  
**Classification key:** **Verified** = explicitly stated in the frozen requirements/addendum; **Assumption** = necessary interpretation not explicitly settled; **Recommendation** = proposed design choice, not a requirement; **Unknown** = must remain undecided pending the listed planning phase.

> **Important:** This document proposes a schema, not a new requirements freeze. In particular, U-05 field lists below are proposals for approval only. U-06 campaign calculations and U-08/U-09 reminder scheduling details remain open. No implementation code is authorized.

## 1. Design overview and decisions

| Topic | Proposed design | Classification and rationale |
|---|---|---|
| Collections | Users, Companies, Contacts, Leads, Activities, Campaigns, CampaignAccounts, Tasks, Notifications | **Verified** — these cover the requested platform domains. |
| Additional collections | None proposed | **Recommendation** — the requirements can be met without separate Visitors, ReminderLogs, or IntentScore collections. |
| Timestamps | Every collection has `createdAt` and `updatedAt` BSON Dates | **Recommendation** — consistent auditability; requirements request timestamps on every collection in this schema task. |
| User-manager relationship | `Users.managerId` points from each Sales Representative to exactly one relevant Sales Manager | **Recommendation (user-approved design decision)** — one manager per rep is confirmed for team dashboards and relevant-manager notifications. |
| Visitor identity | `Contacts.visitorId` stores the stable identifier collected by the demo-website form; Activities also stores the visitorId observed for each event | **Recommendation** — no separate visitor collection is needed for the stated demo simulation. A contact may have no visitorId until identified. |
| Intent score | Company stores a backend-maintained score and per-event-type breakdown; tier is derived from score | **Recommendation** — makes company lists/dashboards efficient while retaining an auditable breakdown. Activities are the event evidence. |
| Event uniqueness | Every Activity is inserted; `idempotencyKey` makes ingestion retries safe; an atomic conditional Company update awards each event type once per company | **Recommendation** — separates event history from score-once enforcement without a second unique score key. |
| Repeat visits | Each repeat visit is stored as an Activity and increments only the Company display counter; it contributes zero score points | **Verified** for zero points/display-only; **Recommendation** for the storage mechanism. |
| Task Overdue | Do not persist Overdue in the status field. Derive it from due date and Pending/In Progress at query/service time | **Verified** — Overdue is derived; Completed remains Completed. |
| Reminder dedupe | Store reminder notification in Notifications with a unique `dedupeKey = taskId:YYYY-MM-DD` | **Recommendation** — Notifications are already persisted and reminder deduplication is required; no separate reminder collection. |
| Campaign purge totals | Store cumulative `purgedEnquiryCount` and `purgedConversionCount` on Campaigns, incremented at each member-company purge | **Recommendation** — concrete counters preserve totals across repeated purges without overwriting a one-time snapshot. |
| Campaign target | Campaign has `targetMetric` and `targetValue`; supported metric examples include enquiries and conversions | **Verified** for configurable metric/count and examples; exact counting/attribution rules are **Unknown (U-06)**. |

## 2. Collection schemas

Types use MongoDB/BSON terminology. “Required” describes the proposed persisted schema, not necessarily whether a public request may omit the field. References are ObjectId references unless stated otherwise. All enum values are case-sensitive.

### 2.1 Users

**Purpose:** Authentication, account approval, role authorization, record ownership/assignment, and manager/team relationships.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — user identity |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 120 chars | **Recommendation** — user profile |
| `email` | String | Yes | — | — | — | Trim, lowercase, valid email; unique index | **Assumption** — login identifier; exact login identifier not specified |
| `passwordHash` | String | Yes | — | — | — | Store secure password hash only; never plaintext | **Verified** — passwords securely hashed |
| `role` | String | Yes | `Sales Representative` | `Admin`, `Sales Manager`, `Marketing Manager`, `Sales Representative` | — | Registration must ignore/reject client-supplied role; only Admin approval flow may assign/change role | **Verified** — U-01/U-02 and role-based access |
| `status` | String | Yes | `Pending` | `Pending`, `Active`, `Rejected`, `Disabled` | — | Only Active users may authenticate/serve as replacements; Pending until Admin approval | **Recommendation (user-approved design decision)** — all four lifecycle statuses confirmed |
| `managerId` | ObjectId | Conditional | null | — | Users._id | Required for each Sales Representative; referenced user must be Active and have role Sales Manager; cannot reference self | **Recommendation (user-approved design decision)** — exactly one relevant manager per Sales Representative |
| `approvedBy` | ObjectId | No | null | — | Users._id | Set by approving Admin | **Recommendation** — approval audit |
| `approvedAt` | Date | No | null | — | — | Required when status becomes Active | **Recommendation** — approval audit |
| `lastLoginAt` | Date | No | null | — | — | Valid Date | **Recommendation** — operational audit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Seed Admin:** **Verified** — create the initial Admin using a seed script with credentials supplied by environment variables. The seed must create an Active user with role Admin; never hard-code credentials in the repository. The seed script is not a separate collection.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Email | Unique `{ email: 1 }` | Login lookup; prevent duplicate accounts |
| Role + status | `{ role: 1, status: 1 }` | Find Active Sales Managers/Admins for assignment and notifications; find Pending users for Admin approval |
| Manager + status | `{ managerId: 1, status: 1 }` | Fetch a Sales Manager’s active team for dashboards and relevant-manager notification routing |
| Status + createdAt | `{ status: 1, createdAt: -1 }` | Admin pending-registration queue |
| _id | Built-in unique | User lookup and references |

**Manager relationship:** **Recommendation (user-approved design decision)** — each Sales Representative has exactly one `managerId`. The referenced user must be an Active Sales Manager. This supports team dashboard scoping and notification routing.

### 2.2 Companies

**Purpose:** Account records, ownership, archive/restore/purge lifecycle, and company-level intent summary.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — company identity |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — company profile |
| `domain` | String | No | absent | — | — | Normalize lowercase/hostname; optional and non-unique unless a later requirement changes this | **Recommendation (user-approved design decision)** — domain is optional |
| `industry` | String | No | null | Proposed: `Technology`, `Financial Services`, `Healthcare`, `Manufacturing`, `Retail`, `Education`, `Telecommunications`, `Media & Entertainment`, `Professional Services`, `Construction & Real Estate`, `Transportation & Logistics`, `Energy & Utilities`, `Hospitality & Travel`, `Government & Public Sector`, `Nonprofit`, `Other` | — | Must be one of the proposed fixed-list values; list is **Recommendation for user approval**, not frozen | **Recommendation** — company profile, filtering and analytics |
| `website` | String | No | null | — | — | Valid HTTP(S) URL when present | **Recommendation** — company profile |
| `ownerId` | ObjectId | No | absent | — | Users._id | If present, must reference an Active Sales Representative or Sales Manager | **Recommendation (user-approved design decision)** — owner is optional; allowed owner roles confirmed |
| `archivedAt` | Date | No | null | — | — | null means active; otherwise archive timestamp | **Verified** — archive lifecycle |
| `archivedBy` | ObjectId | No | null | — | Users._id | Set with archivedAt; actor must be authorized | **Verified** — explicitly requested archive actor field in schema task |
| `purgeEligibleAt` | Date | No | null | — | — | On archive set to archivedAt + 30 days; do not purge before this timestamp | **Verified** — 30-day retention; **Recommendation** for materialized eligibility date |
| `intentScore` | Number | Yes | 0 | — | — | Integer 0–80; backend-maintained only | **Verified** — backend score, raw max 80; **Recommendation** for cached score field |
| `location` | String | No | absent | — | — | Trim; normalized searchable location string | **Recommendation** — company location filtering |
| `employeeCount` | Number | No | absent | — | — | Positive integer | **Recommendation** — company firmographic profile |
| `annualRevenue` | Decimal128 | No | absent | — | — | Non-negative; currency/unit convention must be consistent and is **Unknown** | **Recommendation** — firmographic sorting |
| `companySize` | String | No | null | `Small`, `Medium`, `Large` | — | One of the listed values; derive from employeeCount only if mapping is later approved | **Recommendation** — company size filtering |
| `accountStatus` | String | No | `Prospect` | `Prospect`, `Customer`, `Inactive` | — | One of the listed values | **Recommendation** — account lifecycle segmentation |
| `intentBreakdown` | Object | Yes | All flags/counts zero | — | — | Fixed scored flags: homepageVisit, productPageVisit, pricingPageVisit, brochureDownload, contactFormSubmission (each 0/1); repeatVisit is a non-negative display count; total scored points must equal intentScore | **Verified** — once-per-event-type scoring and repeat visits display-only; **Recommendation** for breakdown shape |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Intent tier:** Do not store a second `intentTier` field. Derive it from `intentScore`: Low 0–39, Medium 40–69, High 70–80. **Verified** — exact thresholds and max score. **Recommendation** — derive rather than duplicate to avoid inconsistent score/tier values.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Active companies by owner | Partial `{ ownerId: 1, updatedAt: -1 }`, partial filter `{ archivedAt: null }` | Sales Rep’s owned company list; manager/team account lists |
| Active company filters | Partial compound `{ industry: 1, location: 1, companySize: 1, accountStatus: 1 }`, partial filter `{ archivedAt: null }` | Filter non-archived companies by industry, location, size and account status |
| Active companies by intent | Partial `{ intentScore: -1, updatedAt: -1 }`, partial filter `{ archivedAt: null }` | Sort non-archived companies by intent score |
| Active companies by revenue | Partial `{ annualRevenue: -1 }`, partial filter `{ archivedAt: null }` | Sort non-archived companies by annual revenue |
| Purge eligibility | `{ archivedAt: 1, purgeEligibleAt: 1 }` | Find archived companies whose 30-day retention has elapsed |
| Domain | Non-unique `{ domain: 1 }` | Domain-based company matching; domain is optional and not unique |
| Name search | `{ name: 1 }` (or text index only if approved) | Company lookup/search |
| _id | Built-in unique | Company lookup and references |

**Lifecycle:** Active means `archivedAt: null`. Archiving sets `archivedAt`, `archivedBy`, and `purgeEligibleAt`; associated contacts/leads/tasks become hidden by filtering through the company’s active state. Restore clears all three archive fields and restores visibility. **Verified** for archive, restore, 30-day retention and related-record visibility; field mechanics are **Recommendation**.

### 2.3 Contacts

**Purpose:** People associated with a company and visitor-form identity.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — contact identity |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Must reference an existing, non-purged company; reject create/update against archived company | **Verified** — contacts belong to company; archive/purge lifecycle |
| `firstName` | String | Yes | — | — | — | Trim; non-empty; proposed max 100 chars | **Recommendation** — proposed U-05 field |
| `lastName` | String | No | null | — | — | Trim; proposed max 100 chars | **Recommendation** — proposed U-05 field |
| `email` | String | No | null | — | — | Valid email; normalize lowercase; duplicate policy scoped to company requires approval | **Recommendation** — proposed U-05 field |
| `phone` | String | No | null | — | — | Normalize; validate reasonable international format; do not assume one country code | **Recommendation** — proposed U-05 field |
| `jobTitle` | String | No | null | — | — | Trim; proposed max 120 chars | **Recommendation** — proposed U-05 field |
| `visitorId` | String | No | null | — | — | Opaque stable ID issued/accepted by demo website; do not use email/password as visitorId; index when present | **Recommendation** — links identified demo visitor to contact without a Visitors collection |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Visitor identification flow:** The demo form identifies a visitor using `visitorId` (and available `sessionId`). Find the matching Contact by `visitorId`, then find Activities with the same `visitorId` and/or `sessionId` whose `companyId` is null. Back-fill those Activities with the Contact’s `companyId` (and optional `contactId`) before applying score contributions. Score each newly identified event using the atomic Company conditional-update rule above; the first successful identification/back-fill wins. Subsequent identify attempts must not score the same event again. **Recommendation:** no separate Visitors collection is needed for this simulation; `Contacts.visitorId` is the identity lookup and Activities retain anonymous event history.

**Contact deletion rule:** **Verified** — deletion is blocked while Leads reference the contact. Before deletion, reassign every associated lead to another contact belonging to the same company; if no eligible contact exists, return a clear error. Enforce this in the service transaction/operation, not with an index alone. Keep `Leads.contactId` indexed.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Company contacts | `{ companyId: 1, lastName: 1, firstName: 1 }` | List/search contacts within a company; find same-company replacement contact |
| Visitor ID | Partial `{ visitorId: 1 }`, filter `{ visitorId: { $type: "string" } }` | Resolve identified visitor to a contact when visitorId is present |
| Email within company | Non-unique `{ companyId: 1, email: 1 }` | Find contacts by company/email; **Recommendation (user-approved design decision)** — contact email is not unique |
| _id | Built-in unique | Contact lookup and Lead references |

### 2.4 Leads

**Purpose:** Sales enquiries/opportunities, assignment, status lifecycle, and permanent campaign attribution.

> **U-05 approval required:** Every proposed Lead field below is a candidate field list, not a finalized schema requirement. The frozen requirements only establish company association, optional contact association, assignment, status changes, notes/follow-ups, conversion, opportunity value, and campaign attribution.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — lead identity |
| `title` | String | Proposed yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation — U-05 proposal** |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Required; must reference existing non-purged company; company must be active for new lead creation | **Verified** — company association required |
| `contactId` | ObjectId | No | null | — | Contacts._id | If present, contact.companyId must equal lead.companyId | **Verified** — contact optional; same-company integrity is **Recommendation** |
| `assignedTo` | ObjectId | No | absent | — | Users._id | If present, must reference an Active Sales Representative or Sales Manager; reassignment must obey authorization | **Recommendation (user-approved design decision)** — assignment is optional and allowed roles are confirmed |
| `status` | String | Yes | `New` | `New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`, `Lost` | — | Only Admin/Sales Manager may reopen Converted/Lost; otherwise status transitions are allowed per freeze | **Verified** — exact statuses and final-state rule |
| `estimatedValue` | Decimal128 | No | 0 | — | — | Non-negative; avoid binary floating-point for currency | **Verified** — opportunity value supported; type is **Recommendation** |
| `currency` | String | Conditional | — | ISO 4217 code | — | Required when estimatedValue is set above zero; uppercase three-letter code | **Recommendation — U-05 proposal** |
| `expectedCloseDate` | Date | No | null | — | — | Valid date | **Recommendation — U-05 proposal** |
| `source` | String | No | null | — | — | Proposed controlled values require product approval; do not invent enum yet | **Recommendation — U-05 proposal** |
| `campaignId` | ObjectId | No | null | — | Campaigns._id | Set when lead is created within relevant campaign dates; immutable after attribution | **Verified** — permanent campaign attribution; exact eligibility boundary is **Unknown (U-06)** |
| `createdBy` | ObjectId | Yes | authenticated user | — | Users._id | Set server-side; never trust caller-supplied creator | **Recommendation — U-05 proposal** |
| `notes` | Array of embedded objects | No | [] | — | Each item.authorId → Users._id | Proposed shape: `{ body, authorId, createdAt }`; body non-empty; no credentials/sensitive data | **Verified** — notes/follow-ups supported; embedded representation is **Recommendation** |
| `convertedAt` | Date | No | null | — | — | Set when status becomes Converted; clear only on authorized reopen if approved | **Recommendation — U-05 proposal** |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Company + status | `{ companyId: 1, status: 1, updatedAt: -1 }` | Company lead list; company-level pipeline |
| Assignee + status | `{ assignedTo: 1, status: 1, updatedAt: -1 }` | Sales Rep’s own lead list and metrics |
| Contact reference | `{ contactId: 1 }` | Check whether contact has associated leads before deletion; find leads to reassign |
| Campaign attribution | `{ campaignId: 1, status: 1 }` | Campaign-attributed leads and conversion reporting |
| Company + createdAt | `{ companyId: 1, createdAt: -1 }` | Company lead history and date-window queries |
| _id | Built-in unique | Lead lookup |

**Website-form lead routing:** **Verified (user-approved requirements update)** — create the Lead with `assignedTo = company.ownerId` when the company has an owner. If `ownerId` is absent, create the Lead with `assignedTo` absent and notify Sales Managers and Admins. **Recommendation:** route those notifications to all Active Sales Managers and Admins.

**Notes/follow-ups:** **Recommendation (user-approved design decision)** — notes/follow-ups are embedded in `Lead.notes`; no separate Notes collection is proposed.

### 2.5 Activities

**Purpose:** Demo-website visitor events, event display/history, and auditable intent-scoring inputs.

> **U-05 approval required:** The event field list and event-specific metadata validation below are proposals. The frozen requirements establish the kinds of data Activity records should support, but not a final event schema.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Recommendation** — event identity |
| `companyId` | ObjectId | No | absent | — | Companies._id | Absent for anonymous events; when identified, reference a non-purged active company. Back-fill matching anonymous events before scoring | **Recommendation** — anonymous activity capture and identification workflow |
| `contactId` | ObjectId | No | null | — | Contacts._id | If present, contact must belong to companyId | **Recommendation — U-05 proposal** |
| `visitorId` | String | Conditional | null | — | Contacts.visitorId (logical match) | Required for visitor-tracked web events; opaque identifier; no sensitive data | **Verified** for visitor identification; field choice is **Recommendation** |
| `eventType` | String | Yes | — | `homepage_visit`, `product_page_visit`, `pricing_page_visit`, `brochure_download`, `contact_form_submission`, `repeat_visit` | — | Reject unknown event types; server maps event type to score value | **Verified** — scoring event types; canonical enum spelling is **Recommendation** |
| `page` | String | No | null | — | — | Relative path or validated URL; proposed max 500 chars | **Verified** — page context; validation is **Recommendation** |
| `sessionId` | String | No | null | — | — | Opaque session identifier; proposed max 128 chars | **Verified** — session support; validation is **Recommendation** |
| `occurredAt` | Date | Yes | server now | — | — | Valid Date; server-controlled or bounded against unreasonable future timestamps | **Verified** — event timestamp; validation is **Recommendation** |
| `metadata` | Object | No | {} | — | — | Allowlist event-specific keys only (e.g. referrer, product/page identifier, pricing plan, brochure identifier, enquiry category); reject passwords and unnecessary sensitive data | **Verified** — validated metadata and sensitive-data exclusion |
| `idempotencyKey` | String | Yes | — | — | — | Stable per ingestion attempt/event; unique; retries must reuse same key | **Recommendation** — duplicate event processing prevention |

| `scorePoints` | Number | Yes | 0 | — | — | Server-calculated only; values: 5, 10, 20, 15, 30, or 0 by event type; repeat_visit always 0 | **Verified** for point values; field is **Recommendation** |
| `scoreApplied` | Boolean | Yes | false | — | — | Set true only after successful atomic company score update; do not allow client to set | **Recommendation** — processing audit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on processing/status mutation | **Recommendation** — required collection timestamps |

**Score rules and processing**

- **Verified:** homepage +5, product +10, pricing +20, brochure +15, contact form +30; repeat_visit 0/display-only.
- **Verified:** each scored event type contributes at most once per company; max 80; Low 0–39, Medium 40–69, High 70–80.
- **Recommendation:** Always insert the Activity first using its unique `idempotencyKey` (the same key must be reused on transport retries). For identified-company scoring, atomically update the Company with a conditional filter matching the relevant `intentBreakdown.<eventFlag>: 0`; in the same update set that flag to `1` and increment `intentScore` by the event’s fixed points. A matched update awards points; no match means that event type was already scored and the Activity remains stored without another score increment. Repeat visits only increment the display count and never change `intentScore`.
- **Recommendation:** Use `idempotencyKey` to prevent a retried event from being inserted/processed twice. Once-per-event-type scoring is enforced exclusively by the atomic Company conditional update described above.
- **Recommendation:** The Company conditional update must be atomic. Keep `scoreApplied` as an optional processing/audit marker only if the ingestion workflow needs it; it is not the once-per-type integrity mechanism.
- **Recommendation:** Distinct contact-form submissions always remain separate Activity records. Once-per-event-type applies only to the Company score, not to Activity retention or lead creation.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Idempotency | Unique `{ idempotencyKey: 1 }` | Reject duplicate ingestion/retries |
| Company activity timeline | `{ companyId: 1, occurredAt: -1 }` | Company activity feed and repeat-visit display |
| Visitor timeline | `{ visitorId: 1, occurredAt: -1 }` | Visitor behaviour timeline |
| Event analytics | `{ eventType: 1, occurredAt: -1 }` | Event-type/date-range analytics |
| _id | Built-in unique | Activity lookup |

### 2.6 Campaigns

**Purpose:** Campaign configuration, dynamic audience criteria, target tracking, and purge-safe historical totals.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — campaign identity |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — campaign profile |
| `description` | String | No | null | — | — | Proposed max 2000 chars | **Recommendation** — campaign profile |
| `status` | String | Yes | `Draft` | `Draft`, `Active`, `Completed` | — | Only listed values; transition policy beyond statuses is not specified | **Verified** — campaign statuses |
| `createdBy` | ObjectId | Yes | authenticated user | — | Users._id | Server-set; creator must be authorized | **Recommendation** — campaign creator notification |
| `startAt` | Date | Yes | — | — | — | Valid Date; endAt must be >= startAt | **Assumption** — needed to evaluate campaign dates/attribution |
| `endAt` | Date | Yes | — | — | — | Valid Date; >= startAt | **Assumption** — needed to evaluate campaign dates/attribution |
| `audienceCriteria` | Object | Yes | `{}` | — | — | Optional keys only: `industry`, `location`, `minIntentScore`, `companySize`; validate industry/size enums and minIntentScore 0–80; reject arbitrary operators | **Recommendation** — explicit audience criteria proposal |
| `targetMetric` | String | Yes | — | Proposed: `enquiries`, `conversions` | — | Configurable metric; final supported enum and counting definition require U-06 | **Verified** for configurable metric/examples; exact metric enum is **Assumption** |
| `targetValue` | Number | Yes | — | — | — | Positive integer; represents count target | **Verified** — configurable target count; validation is **Recommendation** |
| `purgedEnquiryCount` | Number | Yes | 0 | — | — | Non-negative integer; increment by the purged company’s attributed enquiry total at each purge; calculation remains subject to U-06 | **Recommendation** — cumulative purge-protected enquiry total |
| `purgedConversionCount` | Number | Yes | 0 | — | — | Non-negative integer; increment by the purged company’s attributed conversion total at each purge; calculation remains subject to U-06 | **Recommendation** — cumulative purge-protected conversion total |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Campaign reporting:** Calculate current enquiry and conversion totals by aggregating Leads attributed through `Lead.campaignId`; do not persist `enquiryCount` or `conversionCount`. Reported total = aggregate over currently retained attributed Leads + the respective cumulative `purgedEnquiryCount` / `purgedConversionCount`. The purge counters preserve the contribution of leads removed during company purge. Exact metric definitions remain **Unknown (U-06)**.

**Purge totals:** **Recommendation** — at each company purge, calculate the purged company’s attributed enquiry/conversion contribution for each affected campaign and atomically increment `Campaign.purgedEnquiryCount` and `Campaign.purgedConversionCount`. Reported campaign totals add these cumulative counters to the aggregation over retained attributed Leads. Exact contribution calculations remain **Unknown (U-06)**.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Status + dates | `{ status: 1, startAt: 1, endAt: 1 }` | Active campaign lookup and date eligibility checks |
| Creator + status | `{ createdBy: 1, status: 1 }` | Campaign creator’s campaigns and target notifications |
| Target monitoring | `{ status: 1, targetMetric: 1 }` | Find active campaigns whose configured target should be evaluated |
| _id | Built-in unique | Campaign lookup and references |

### 2.7 CampaignAccounts

**Purpose:** Campaign/company membership history, active audience membership, and purge-safe company labels.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Recommendation** — membership row identity |
| `campaignId` | ObjectId | Yes | — | — | Campaigns._id | Must reference an existing campaign | **Verified** — campaign membership |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Reference may point to purged company only as historical identifier; do not cascade-delete membership row | **Verified** — history retained after purge |
| `companyNameSnapshot` | String | Yes | Company name at join | — | — | Store readable name; preserve after company purge; refresh policy while active needs approval | **Verified** — company-name snapshot retained for reporting |
| `joinedAt` | Date | Yes | now | — | — | Membership start timestamp | **Verified** — membership history |
| `leftAt` | Date | No | null | — | — | null means current active membership; set when company leaves criteria or is archived | **Verified** — archive sets leftAt; dynamic audience entry/exit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on membership changes | **Recommendation** — required collection timestamps |

**Membership model:** **Recommendation** — create a new CampaignAccounts row for each distinct membership period. A company may leave and later re-enter the same campaign, so a unique index across all `campaignId + companyId` rows would incorrectly erase membership history. Enforce at most one active membership per campaign/company using a partial unique index where `leftAt: null`.

**Purge accounting:** CampaignAccounts retains the company-name snapshot and membership history. Purge-protected aggregate totals live only on Campaigns as cumulative `purgedEnquiryCount` and `purgedConversionCount`; no duplicate per-membership totals are stored.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Active membership unique | Unique partial `{ campaignId: 1, companyId: 1 }`, filter `leftAt: null` | Prevent duplicate active membership for the same campaign/company |
| Campaign history | `{ campaignId: 1, joinedAt: -1 }` | List current and historical campaign members |
| Company history | `{ companyId: 1, joinedAt: -1 }` | Find all campaign memberships when archiving/purging a company |
| Active campaign audience | Partial `{ campaignId: 1, leftAt: 1 }`, filter `leftAt: null` | Read current dynamic audience membership |
| _id | Built-in unique | Membership row lookup |

### 2.8 Tasks

**Purpose:** Assigned follow-up work, due dates, company/lead relationships, and reminder scheduling.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Recommendation** — task identity |
| `title` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — task description |
| `description` | String | No | null | — | — | Proposed max 2000 chars | **Recommendation** — task detail |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Must reference company; company archive hides task; purge deletes it | **Verified** — company lifecycle governs task visibility/deletion |
| `leadId` | ObjectId | No | null | — | Leads._id | If present, lead.companyId must equal task.companyId; purge deletes tasks with company | **Assumption** — optional link to follow-up lead; validate same-company |
| `assignedTo` | ObjectId | Yes | — | — | Users._id | Must reference Active user; user deletion requires reassignment | **Verified** — assigned task user and user reassignment rule |
| `createdBy` | ObjectId | Yes | authenticated user | — | Users._id | Server-set | **Recommendation** — task audit |
| `status` | String | Yes | `Pending` | `Pending`, `In Progress`, `Completed` | — | Do not store Overdue; Completed stops reminders immediately | **Verified** — lifecycle; Overdue is derived |
| `dueAt` | Date | Yes | — | — | — | Valid Date; reminder window uses configured application timezone/calendar date | **Verified** — due date/reminders; field name/type is **Recommendation** |
| `completedAt` | Date | No | null | — | — | Set when status becomes Completed; status Completed iff completion timestamp policy is satisfied | **Recommendation** — completion audit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Derived Overdue rule:** **Verified** — at query/service time, if status is Pending or In Progress and dueAt has passed, present status as Overdue; if Completed, present Completed. Do not persist Overdue as a status enum value. “Passed” timezone/date boundary semantics require U-08/U-09 decisions.

**Reminder window:** **Verified** — daily from three days before due date through due date inclusive, at 09:00 in one configured application timezone. **Unknown:** U-08 asks whether the 09:00 run should still send on the due date if the due date has already passed at that time. U-09 asks how deployment configures the timezone.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Assigned user + due date + status | `{ assignedTo: 1, status: 1, dueAt: 1 }` | User’s task list, pending reminders and due-date queue |
| Company + status | `{ companyId: 1, status: 1, dueAt: 1 }` | Company tasks; hide tasks when company archived |
| Lead reference | `{ leadId: 1 }` | Find tasks associated with a lead; reassignment/deletion workflows |
| Due date + status | `{ status: 1, dueAt: 1 }` | Scheduler’s daily candidate scan |
| _id | Built-in unique | Task lookup |

**Where sent-reminder records live:** **Recommendation** — store each task reminder as a Notification document. Populate a deterministic `dedupeKey = "<taskId>:<local YYYY-MM-DD>"`; enforce uniqueness with the Notifications partial unique index where `dedupeKey` is a string. The reminder job inserts the notification as the durable sent-reminder record. Do not store an array of sent dates on Task.

### 2.9 Notifications

**Purpose:** Durable in-app notifications, reminder deduplication, and read/unread state.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Recommendation** — notification identity |
| `recipientId` | ObjectId | Yes | — | — | Users._id | Must reference recipient user; recipient authorization enforced on reads | **Verified** — event-specific recipients; storage field is **Recommendation** |
| `type` | String | Yes | — | Proposed: `high_intent`, `lead_assigned`, `task_reminder`, `lead_status_changed`, `campaign_target_reached`, `ownerless_website_lead` | — | Allowlisted notification types | **Verified** for listed event/recipient categories; enum representation is **Recommendation** |
| `title` | String | Yes | — | — | — | Non-empty; proposed max 160 chars | **Recommendation** — display content |
| `message` | String | Yes | — | — | — | Non-empty; proposed max 1000 chars; avoid sensitive data | **Recommendation** — display content |
| `entityType` | String | No | null | `Company`, `Lead`, `Task`, `Campaign` | — | Must be allowlisted | **Recommendation** — navigation context |
| `entityId` | ObjectId | No | null | — | Polymorphic reference based on entityType | Validate matching entity type and recipient permission | **Recommendation** — navigation context |
| `dedupeKey` | String | No | absent | — | — | Omit the field unless used; task reminder format `taskId:YYYY-MM-DD` | **Recommendation** — reminder deduplication |
| `readAt` | Date | No | null | — | — | null = unread; Date = read | **Recommendation** — requested read/unread state |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp; no TTL | **Verified** — persisted notifications with no TTL |
| `updatedAt` | Date | Yes | now | — | — | Updated when read state changes | **Recommendation** — required collection timestamps |

**Read/unread:** **Recommendation** — `readAt: null` means unread; non-null means read. No separate boolean is needed.

**Optional unique key convention:** `Notifications.dedupeKey` has no default and is absent when unused. Its partial unique index filters `{ dedupeKey: { $type: "string" } }`. Other optional identifiers (`Companies.domain`, `Contacts.email`) are deliberately non-unique; required unique identifiers such as `Users.email` and `Activities.idempotencyKey` remain ordinary unique indexes.

**Persistence:** **Verified** — notifications persist in MongoDB and have no TTL expiry. Socket.IO is the real-time delivery mechanism, not a substitute for persistence.

**Reminder dedupe:** **Recommendation** — use a unique partial index on `dedupeKey` with `{ dedupeKey: { $type: "string" } }`. The field is absent when unused, never null. Since the reminder recipient is the assigned task user, one notification per task/date matches the current recipient rule. If reminders later fan out to multiple recipients, change the key to include recipientId or use a separate delivery record.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Reminder dedupe | Unique partial `{ dedupeKey: 1 }`, filter `{ dedupeKey: { $type: "string" } }` | Prevent duplicate reminder notification for same task/date while allowing documents without a string key |
| Recipient inbox | `{ recipientId: 1, readAt: 1, createdAt: -1 }` | Fetch user’s unread/read notifications in reverse chronological order |
| Recipient timeline | `{ recipientId: 1, createdAt: -1 }` | Notification inbox pagination |
| Entity lookup | `{ entityType: 1, entityId: 1 }` | Find notifications related to a company/lead/task/campaign |
| _id | Built-in unique | Notification lookup |

## 3. Relationships and lifecycle integrity

| Relationship | Cardinality | Enforcement / behaviour | Classification |
|---|---|---|---|
| User → Companies via ownerId | One User to zero or many Companies | Optional owner must be an Active Sales Representative or Sales Manager; ownerless company is allowed | **Recommendation (user-approved design decision)** |
| Sales Manager → Users via managerId | One Manager to many Sales Representatives | Each Sales Rep has exactly one manager; manager powers team dashboards and relevant-manager notifications | **Recommendation (user-approved design decision)** |
| Company → Contacts | One Company to many Contacts | Contacts hidden on archive; deleted on company purge | **Verified** |
| Company → Leads | One Company to many Leads | Lead companyId required; leads hidden on archive and deleted on purge | **Verified** |
| Contact → Leads | One Contact to many Leads; Lead.contactId optional | Block contact deletion until all referencing leads are reassigned to another contact of same company | **Verified** |
| Company → Activities | One Company to many Activities; Activities may also be anonymous | Back-fill companyId on identification; hide associated Activities while company is archived; delete them on purge | **Recommendation (user-approved design decision)** for archive visibility; anonymous event handling is **Recommendation** |
| Company → CampaignAccounts | One Company to many membership periods | Set leftAt on archive; retain membership row/name snapshot on purge | **Verified** |
| Campaign → CampaignAccounts | One Campaign to many membership periods | Dynamic audience history; at most one active row per campaign/company | **Verified** history; unique active-row index is **Recommendation** |
| Campaign → Leads | One Campaign to many attributed Leads | Lead.campaignId is permanent once attributed | **Verified** |
| Company → Tasks | One Company to many Tasks | Hide on archive, show on restore, delete on purge | **Verified** |
| Lead → Tasks | One Lead to many Tasks (optional task lead link) | Optional `Task.leadId`; companyId remains required | **Recommendation (user-approved design decision)** |
| User → Tasks via assignedTo | One User to many Tasks | User deletion requires reassignment before deletion | **Verified** |
| User → Notifications | One User to many Notifications | Recipient sees own notifications; durable/no TTL | **Verified** persistence; recipient reference is **Recommendation** |
| Contact ↔ Activities | Contact may be associated with many Activities | Optional contactId; visitorId remains event context | **Recommendation** |

### 3.1 Referential integrity and delete operations

MongoDB does not provide relational foreign-key constraints by default. Implement these as service-layer checks and transactional writes where supported.

1. **User deletion — Verified:** Admin manually selects an Active compatible replacement; reassign all records that require reassignment first; block self-delete and deletion of the last Admin; only then delete the user. The role compatibility matrix is in requirements section 4.
2. **Contact deletion — Verified:** Query Leads by contactId. If any exist, require reassignment to a different Contact with the same companyId. If none exists, block deletion with a clear error. The Contact is deleted only after successful reassignment.
3. **Company archive — Verified:** Set archive fields and set `leftAt` on all currently active CampaignAccounts rows. Hide company, contacts, leads, tasks and associated Activities from normal queries. Anonymous Activities remain unassociated until identified; if later back-filled to an archived company, they must remain hidden and must not be scored while archived.
4. **Company restore — Verified:** Admin or Sales Manager can restore within 30 days; clear archive fields and restore visibility of associated contacts/leads/tasks.
5. **Company purge — Verified:** Do not purge before purgeEligibleAt (archivedAt + 30 days). Delete Company, Contacts, Activities, Tasks and Leads. Preserve CampaignAccounts rows, companyNameSnapshot, and permanent Lead campaign attribution history where it remains represented by retained campaign reporting/snapshots. Company purge job is optional and last priority.
6. **Task reminders — Verified:** Completed tasks stop reminders immediately. The unique Notifications.dedupeKey is the proposed persisted once-per-task/date guard.

## 4. Index inventory summary

The collection-specific index tables above are the proposed index plan. This consolidated checklist highlights the integrity-critical indexes:

| Collection | Integrity/query index | Purpose | Classification |
|---|---|---|---|
| Users | Unique email | Prevent duplicate login identity | **Recommendation** |
| Users | managerId + status | Resolve active Sales Rep team under manager | **Recommendation (user-approved design decision)** for relationship; index is **Recommendation** |
| Companies | archivedAt + purgeEligibleAt | 30-day purge candidate scan | **Recommendation** |
| Companies | industry/location/companySize/accountStatus with archivedAt:null | Filter active companies by firmographic/account fields | **Recommendation** |
| Companies | intentScore + archivedAt:null | Sort active companies by intent score | **Recommendation** |
| Companies | annualRevenue + archivedAt:null | Sort active companies by annual revenue | **Recommendation** |
| Companies | ownerId + archivedAt | Owner’s active company list, including ownerless accounts | **Recommendation** |
| Contacts | companyId | Same-company lookup and replacement contact | **Recommendation** |
| Leads | contactId | Block contact deletion/reassign referencing leads | **Verified** behaviour; index is **Recommendation** |
| Leads | campaignId | Campaign attribution reporting | **Verified** behaviour; index is **Recommendation** |
| Activities | Unique idempotencyKey | Duplicate event processing prevention | **Recommendation** |

| Activities | companyId + occurredAt | Company activity timeline for identified events | **Recommendation** |
| Activities | visitorId/sessionId + occurredAt | Find anonymous events during identify/back-fill | **Recommendation** |
| Campaigns | status + dates | Active/date-qualified campaign lookup | **Recommendation** |
| CampaignAccounts | Unique partial campaignId + companyId where leftAt is null | At most one active membership row | **Recommendation** |
| CampaignAccounts | companyId + joinedAt | Membership history during archive/purge | **Recommendation** |
| Tasks | assignedTo + status + dueAt | Assigned task list and reminder scan | **Recommendation** |
| Tasks | companyId + status | Company task visibility | **Recommendation** |
| Notifications | Unique partial dedupeKey where `$type` is string | One reminder per task/date; key absent when unused | **Recommendation** |
| Notifications | recipientId + readAt + createdAt | Read/unread inbox | **Recommendation** |

**Index implementation note:** For optional unique string keys, omit the field when unused and use a partial unique index with `{ field: { $type: "string" } }`. Do not store null. `Companies.domain` and `Contacts.email` are non-unique.

## 5. Assumptions and unresolved items

### Assumptions (not yet confirmed)

1. **Campaign dates:** `Campaign.startAt` and `Campaign.endAt` are proposed to determine date-based campaign attribution; reconcile their names and date boundaries with the approved API contract.
2. **Annual revenue currency:** `annualRevenue` is Decimal128, but the currency/unit convention is not decided.
3. **Visitor/session matching:** Identify uses `visitorId` and/or `sessionId` to find anonymous Activities; confirm whether session IDs can be shared across visitors.
4. **Company size mapping:** `companySize` is independently set; no employee-count thresholds for Small/Medium/Large are defined.
5. **Activity contact association:** `Activities.contactId` is optional and is populated when visitor identification resolves a Contact.

### Unknowns requiring approval or later planning

1. **Industry enum:** The fixed list in Companies.industry is a proposal awaiting your approval.
2. **U-05:** Contacts, Leads and Activities field lists/validation remain proposed, not an approved schema contract.
3. **U-06:** Campaign target calculation, attribution and duplicate-enquiry treatment remain unresolved.
4. **U-08/U-09:** Reminder scheduling edge case and deployment timezone mechanism remain unresolved.
5. **U-10:** Marketing Manager dashboard scope beyond campaign analytics remains unresolved.
6. **U-11:** First-release AI feature, if any, remains unresolved.

### Unknowns that remain open (do not resolve in this schema)

| ID | Unknown | Decide during | Schema impact |
|---|---|---|---|
| U-05 | Exact fields and validation rules for Leads, Contacts and Activity metadata | Schema and API | The proposed field lists in sections 2.3–2.5 require approval; no proposed field is final solely by appearing here |
| U-06 | Campaign target calculation, attribution and duplicate-enquiry treatment | Schema and API | Target metric/count fields are proposed, but counting rules and snapshot semantics remain open |
| U-08 | Whether the 09:00 reminder run sends when the due date has already passed by that time | Implementation | Does not require a new collection; affects scheduler selection logic |
| U-09 | Exact deployment timezone configuration mechanism | Implementation | Does not require a new collection; affects date calculation and dedupe date |
| U-10 | Marketing Manager dashboard scope beyond campaign analytics | API and implementation | May affect indexes/aggregation pipelines; do not add fields solely for unconfirmed metrics |
| U-11 | Which AI feature, if any, is in first release | Implementation | No AI-specific collection is justified now |

## 6. U-05 proposed field lists — approval required

These lists are proposals only. Please approve, reject or amend before treating them as the schema contract.

- **Contacts (proposed):** companyId, firstName, lastName, email, phone, jobTitle, visitorId, createdAt, updatedAt.
- **Leads (proposed):** title, companyId, optional contactId, assignedTo, status, estimatedValue, currency, expectedCloseDate, source, optional campaignId, createdBy, embedded notes/follow-ups, convertedAt, createdAt, updatedAt.
- **Activities (proposed):** optional companyId (null for anonymous events), optional contactId, visitorId, eventType, page, sessionId, occurredAt, allowlisted metadata, idempotencyKey, scorePoints, optional scoreApplied, createdAt, updatedAt.

**Approval boundary:** The exact field set, requiredness, enums, limits, and event metadata allowlist for these three collections are not frozen. This document makes a concrete proposal so it can be reviewed; it does not close U-05.

## 7. Mermaid ER diagram

The diagram shows proposed primary references. `managerId` is confirmed as one manager per Sales Representative. CampaignAccounts represents repeated membership periods, not a single permanent join row.

```mermaid
erDiagram
    USERS ||--o{ USERS : "managerId (Sales Rep reports to Manager)"
    USERS ||--o{ COMPANIES : "ownerId"
    USERS ||--o{ LEADS : "assignedTo"
    USERS ||--o{ LEADS : "createdBy"
    USERS ||--o{ TASKS : "assignedTo"
    USERS ||--o{ NOTIFICATIONS : "recipientId"
    USERS ||--o{ CAMPAIGNS : "createdBy"

    COMPANIES ||--o{ CONTACTS : "companyId"
    COMPANIES ||--o{ LEADS : "companyId required"
    COMPANIES ||--o{ ACTIVITIES : "companyId"
    COMPANIES ||--o{ CAMPAIGN_ACCOUNTS : "companyId history"
    COMPANIES ||--o{ TASKS : "companyId"

    CONTACTS o|--o{ LEADS : "contactId optional"
    CONTACTS o|--o{ ACTIVITIES : "contactId optional"

    CAMPAIGNS ||--o{ CAMPAIGN_ACCOUNTS : "campaignId"
    CAMPAIGNS o|--o{ LEADS : "campaignId attribution"

    LEADS o|--o{ TASKS : "leadId optional"

    USERS {
        ObjectId _id PK
        string email UK
        string passwordHash
        string role
        string status
        ObjectId managerId FK
        date createdAt
        date updatedAt
    }
    COMPANIES {
        ObjectId _id PK
        string name
        string domain
        string industry
        string location
        int employeeCount
        decimal annualRevenue
        string companySize
        string accountStatus
        ObjectId ownerId FK "optional"
        date archivedAt
        ObjectId archivedBy FK
        date purgeEligibleAt
        int intentScore
        object intentBreakdown
        date createdAt
        date updatedAt
    }
    CONTACTS {
        ObjectId _id PK
        ObjectId companyId FK
        string firstName
        string email
        string visitorId
        date createdAt
        date updatedAt
    }
    LEADS {
        ObjectId _id PK
        ObjectId companyId FK
        ObjectId contactId FK "optional"
        ObjectId assignedTo FK "optional"
        ObjectId campaignId FK
        string status
        decimal estimatedValue
        date createdAt
        date updatedAt
    }
    ACTIVITIES {
        ObjectId _id PK
        ObjectId companyId FK "optional until identified"
        ObjectId contactId FK "optional"
        string visitorId
        string eventType
        string idempotencyKey UK
        int scorePoints
        date occurredAt
        date createdAt
        date updatedAt
    }
    CAMPAIGNS {
        ObjectId _id PK
        ObjectId createdBy FK
        string status
        date startAt
        date endAt
        string targetMetric
        int targetValue
        object audienceCriteria
        int purgedEnquiryCount
        int purgedConversionCount
        date createdAt
        date updatedAt
    }
    CAMPAIGN_ACCOUNTS {
        ObjectId _id PK
        ObjectId campaignId FK
        ObjectId companyId FK
        string companyNameSnapshot
        date joinedAt
        date leftAt
        date createdAt
        date updatedAt
    }
    TASKS {
        ObjectId _id PK
        ObjectId companyId FK
        ObjectId leadId FK
        ObjectId assignedTo FK
        string status
        date dueAt
        date completedAt
        date createdAt
        date updatedAt
    }
    NOTIFICATIONS {
        ObjectId _id PK
        ObjectId recipientId FK
        string type
        string dedupeKey "partial unique when BSON type is string"
        date readAt
        date createdAt
        date updatedAt
    }
```

## 8. Review gate before implementation

Do not create Mongoose models directly from this proposal yet. First obtain approval for:

1. U-05 proposed Contacts, Leads and Activities field/validation details remain proposals for approval.
2. Approve or amend the proposed fixed industry list.
3. Confirm annualRevenue currency/unit and companySize derivation policy.
4. Resolve U-06 campaign metric calculations before implementing purge accounting.
5. Reconcile Campaign.startAt/endAt names and boundaries with the approved API contract.

After those decisions, reconcile this proposal against the approved ER diagram, architecture document and API contract before implementation.
