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
| User-manager relationship | `Users.managerId` points from a Sales Representative to their relevant Sales Manager | **Assumption** — a direct manager relationship is the simplest explicit source for team dashboards and “relevant Sales Manager” notifications. Confirm whether one manager per rep is sufficient. |
| Visitor identity | `Contacts.visitorId` stores the stable identifier collected by the demo-website form; Activities also stores the visitorId observed for each event | **Recommendation** — no separate visitor collection is needed for the stated demo simulation. A contact may have no visitorId until identified. |
| Intent score | Company stores a backend-maintained score and per-event-type breakdown; tier is derived from score | **Recommendation** — makes company lists/dashboards efficient while retaining an auditable breakdown. Activities are the event evidence. |
| Event uniqueness | Activity `idempotencyKey` prevents duplicate ingestion; `scoreContributionKey` plus a unique sparse index permits at most one scored contribution per company and scored event type | **Recommendation** — handles transport retries separately from the “once per company” scoring rule. |
| Repeat visits | Each repeat visit is an Activity with zero contribution; it has no scoreContributionKey | **Verified** for zero points/display-only; **Recommendation** for the storage mechanism. |
| Task Overdue | Do not persist Overdue in the status field. Derive it from due date and Pending/In Progress at query/service time | **Verified** — Overdue is derived; Completed remains Completed. |
| Reminder dedupe | Store reminder notification in Notifications with a unique `dedupeKey = taskId:YYYY-MM-DD` | **Recommendation** — Notifications are already persisted and reminder deduplication is required; no separate reminder collection. |
| Campaign purge snapshot | Store a cumulative totals snapshot on Campaigns when a member company is purged; retain CampaignAccounts rows and company-name snapshots | **Verified** that a snapshot is required; **Assumption** that campaign-level cumulative counters/snapshot fields are the chosen storage shape. |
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
| `status` | String | Yes | `Pending` | `Pending`, `Active`, `Rejected`, `Disabled` | — | Only Active users may authenticate/serve as replacements; Pending until Admin approval | **Verified** for Pending/Active; **Recommendation** for Rejected/Disabled states |
| `managerId` | ObjectId | Conditional | null | — | Users._id | Set for Sales Representatives with an assigned Sales Manager; referenced user must be Active and have role Sales Manager; cannot reference self | **Assumption** — identifies relevant manager for team dashboards and notifications |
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

**Design note:** **Assumption** — `managerId` is needed if “relevant Sales Manager” means one directly assigned manager per Sales Representative. If reps can report to multiple managers or teams are dynamically assigned, this field is insufficient and the relationship needs approval before implementation.

### 2.2 Companies

**Purpose:** Account records, ownership, archive/restore/purge lifecycle, and company-level intent summary.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Verified** — company identity |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — company profile |
| `domain` | String | No | null | — | — | Normalize lowercase/hostname; uniqueness policy requires product decision | **Assumption** — useful company matching field |
| `industry` | String | No | null | — | — | Trim; proposed max 120 chars | **Recommendation** — company profile/analytics |
| `website` | String | No | null | — | — | Valid HTTP(S) URL when present | **Recommendation** — company profile |
| `ownerId` | ObjectId | Yes | — | — | Users._id | Must reference an Active Sales Representative or Sales Manager (role/ownership policy to confirm) | **Assumption** — owner is needed for high-intent notification and account ownership |
| `archivedAt` | Date | No | null | — | — | null means active; otherwise archive timestamp | **Verified** — archive lifecycle |
| `archivedBy` | ObjectId | No | null | — | Users._id | Set with archivedAt; actor must be authorized | **Verified** — explicitly requested archive actor field in schema task |
| `purgeEligibleAt` | Date | No | null | — | — | On archive set to archivedAt + 30 days; do not purge before this timestamp | **Verified** — 30-day retention; **Recommendation** for materialized eligibility date |
| `intentScore` | Number | Yes | 0 | — | — | Integer 0–80; backend-maintained only | **Verified** — backend score, raw max 80; **Recommendation** for cached score field |
| `intentBreakdown` | Object | Yes | All counts/points zero | — | — | Fixed keys: homepageVisit, productPageVisit, pricingPageVisit, brochureDownload, contactFormSubmission, repeatVisit; scored keys are 0/1; repeatVisit is a non-negative count; total points must equal intentScore | **Verified** — once-per-event-type scoring and repeat visits display-only; **Recommendation** for breakdown shape |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Intent tier:** Do not store a second `intentTier` field. Derive it from `intentScore`: Low 0–39, Medium 40–69, High 70–80. **Verified** — exact thresholds and max score. **Recommendation** — derive rather than duplicate to avoid inconsistent score/tier values.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Active companies by owner | Partial `{ ownerId: 1, updatedAt: -1 }`, partial filter `archivedAt: null` | Sales Rep’s owned company list; manager/team account lists |
| Active companies by intent | Partial `{ intentScore: -1, updatedAt: -1 }`, partial filter `archivedAt: null` | High-intent company lists and dashboards |
| Purge eligibility | `{ archivedAt: 1, purgeEligibleAt: 1 }` | Find archived companies whose 30-day retention has elapsed |
| Domain | Optional unique `{ domain: 1 }` if approved | Domain-based company matching; **Assumption** — uniqueness policy is not frozen |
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

**Visitor identity decision:** **Verified** — identification happens through a form on the demo website. **Recommendation** — store the resulting stable `visitorId` on the matched Contact, and copy it onto each Activity as event context. Do not create a Visitors collection for the current simulation. A separate Visitors collection would only be justified if anonymous visitor profiles, multiple devices/identities, or visitor lifecycle/history become requirements.

**Contact deletion rule:** **Verified** — deletion is blocked while Leads reference the contact. Before deletion, reassign every associated lead to another contact belonging to the same company; if no eligible contact exists, return a clear error. Enforce this in the service transaction/operation, not with an index alone. Keep `Leads.contactId` indexed.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Company contacts | `{ companyId: 1, lastName: 1, firstName: 1 }` | List/search contacts within a company; find same-company replacement contact |
| Visitor ID | Sparse `{ visitorId: 1 }` | Resolve identified visitor to a contact |
| Email within company | Optional `{ companyId: 1, email: 1 }` | Find likely duplicate/contact by email; unique constraint is **Unknown** pending U-05 approval |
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
| `assignedTo` | ObjectId | Proposed yes | — | — | Users._id | Must reference an Active Sales Representative; reassignment must obey authorization | **Verified** — lead assignment; assignee role restriction is **Assumption** |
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

**Notes/follow-ups:** **Assumption** — embedded notes are sufficient for the stated use case. If notes need independent access control, high-volume querying, or audit retention, revisit before implementation; do not add a Notes collection without that need.

### 2.5 Activities

**Purpose:** Demo-website visitor events, event display/history, and auditable intent-scoring inputs.

> **U-05 approval required:** The event field list and event-specific metadata validation below are proposals. The frozen requirements establish the kinds of data Activity records should support, but not a final event schema.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key | **Recommendation** — event identity |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Must reference existing non-purged company; activity for archived company is not accepted | **Verified** — company activity reference |
| `contactId` | ObjectId | No | null | — | Contacts._id | If present, contact must belong to companyId | **Recommendation — U-05 proposal** |
| `visitorId` | String | Conditional | null | — | Contacts.visitorId (logical match) | Required for visitor-tracked web events; opaque identifier; no sensitive data | **Verified** for visitor identification; field choice is **Recommendation** |
| `eventType` | String | Yes | — | `homepage_visit`, `product_page_visit`, `pricing_page_visit`, `brochure_download`, `contact_form_submission`, `repeat_visit` | — | Reject unknown event types; server maps event type to score value | **Verified** — scoring event types; canonical enum spelling is **Recommendation** |
| `page` | String | No | null | — | — | Relative path or validated URL; proposed max 500 chars | **Verified** — page context; validation is **Recommendation** |
| `sessionId` | String | No | null | — | — | Opaque session identifier; proposed max 128 chars | **Verified** — session support; validation is **Recommendation** |
| `occurredAt` | Date | Yes | server now | — | — | Valid Date; server-controlled or bounded against unreasonable future timestamps | **Verified** — event timestamp; validation is **Recommendation** |
| `metadata` | Object | No | {} | — | — | Allowlist event-specific keys only (e.g. referrer, product/page identifier, pricing plan, brochure identifier, enquiry category); reject passwords and unnecessary sensitive data | **Verified** — validated metadata and sensitive-data exclusion |
| `idempotencyKey` | String | Yes | — | — | — | Stable per ingestion attempt/event; unique; retries must reuse same key | **Recommendation** — duplicate event processing prevention |
| `scoreContributionKey` | String | Conditional | absent | — | — | For scored event only: `companyId:eventType`; absent for repeat_visit; unique sparse index | **Recommendation** — one scored contribution per event type per company |
| `scorePoints` | Number | Yes | 0 | — | — | Server-calculated only; values: 5, 10, 20, 15, 30, or 0 by event type; repeat_visit always 0 | **Verified** for point values; field is **Recommendation** |
| `scoreApplied` | Boolean | Yes | false | — | — | Set true only after successful atomic company score update; do not allow client to set | **Recommendation** — processing audit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on processing/status mutation | **Recommendation** — required collection timestamps |

**Score rules and processing**

- **Verified:** homepage +5, product +10, pricing +20, brochure +15, contact form +30; repeat_visit 0/display-only.
- **Verified:** each scored event type contributes at most once per company; max 80; Low 0–39, Medium 40–69, High 70–80.
- **Recommendation:** For a scored event, set `scoreContributionKey` to the deterministic string `<companyId>:<eventType>`. A unique sparse index rejects a second scored contribution for that company/event type. Repeat visits omit this field and remain unlimited display events.
- **Recommendation:** Put a unique index on `idempotencyKey` to make transport retries safe. This is distinct from score uniqueness: repeated visits can be legitimate distinct events, while a retry of the same event must not create another Activity.
- **Recommendation:** Insert the Activity and update Company.intentScore/intentBreakdown in one MongoDB transaction where supported. Only increment score when the scored contribution key is newly accepted. If transaction support is unavailable in the chosen deployment topology, implement an explicitly idempotent recovery strategy before release.
- **Unknown:** Whether a second distinct contact form submission for the same company should still create an Activity/lead even though it cannot add score again. Scoring is once per event type; business-event retention and lead creation are separate questions.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Idempotency | Unique `{ idempotencyKey: 1 }` | Reject duplicate ingestion/retries |
| One score contribution per company/type | Unique sparse `{ scoreContributionKey: 1 }` | Enforce once-per-company scoring for scored event types |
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
| `audienceCriteria` | Object | Yes | {} | — | — | Validated allowlisted criteria only; no arbitrary executable query operators | **Verified** — dynamic audience criteria; structure is **Recommendation** |
| `targetMetric` | String | Yes | — | Proposed: `enquiries`, `conversions` | — | Configurable metric; final supported enum and counting definition require U-06 | **Verified** for configurable metric/examples; exact metric enum is **Assumption** |
| `targetValue` | Number | Yes | — | — | — | Positive integer; represents count target | **Verified** — configurable target count; validation is **Recommendation** |
| `enquiryCount` | Number | Yes | 0 | — | — | Non-negative integer; backend-maintained | **Recommendation** — current campaign total cache; meaning/counting depends on U-06 |
| `conversionCount` | Number | Yes | 0 | — | — | Non-negative integer; backend-maintained | **Recommendation** — current campaign total cache; meaning/counting depends on U-06 |
| `purgedTotalsSnapshot` | Object | No | null | — | — | Snapshot object e.g. `{ enquiryCount, conversionCount, capturedAt }`; backend writes at company purge; cumulative/frozen totals must not decrease | **Verified** that a campaign totals snapshot is stored at purge; exact representation is **Assumption** |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**U-06 remains Unknown:** Exact campaign target calculations, attribution windows, duplicate-enquiry treatment, and how a lead/enquiry contributes to counts are not defined. Do not treat `enquiryCount` or `conversionCount` calculation logic as finalized. The `campaignId` attribution on a Lead is permanent once assigned.

**Purge snapshot interpretation:** **Assumption** — at each company purge, update the affected Campaign’s immutable/cumulative snapshot so reported historical totals do not fall. If multiple company purges occur, a single overwrite-only snapshot may be insufficient for audit history; the implementation design must preserve the cumulative values or retain a history. Do not add a new collection until the retention/reporting shape is approved.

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
| `campaignTotalsAtPurge` | Object | No | null | — | — | Optional snapshot for this campaign/company purge event: enquiryCount, conversionCount, capturedAt; interpretation requires consistency with Campaign snapshot | **Assumption** — per-membership audit snapshot alternative; avoid storing duplicate totals unless needed |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on membership changes | **Recommendation** — required collection timestamps |

**Membership model:** **Recommendation** — create a new CampaignAccounts row for each distinct membership period. A company may leave and later re-enter the same campaign, so a unique index across all `campaignId + companyId` rows would incorrectly erase membership history. Enforce at most one active membership per campaign/company using a partial unique index where `leftAt: null`.

**Purge snapshot field:** `campaignTotalsAtPurge` is an optional proposed per-membership snapshot, not a frozen field. Prefer one authoritative snapshot location to avoid duplicate inconsistent totals. The Campaign-level `purgedTotalsSnapshot` is the primary proposal; retain this CampaignAccounts field only if per-company purge audit detail is explicitly needed.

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

**Where sent-reminder records live:** **Recommendation** — store each task reminder as a Notification document. For reminder notifications, populate a deterministic `dedupeKey = "<taskId>:<local YYYY-MM-DD>"`; add a unique sparse index on Notifications.dedupeKey. The reminder job inserts the notification before/with delivery according to a retry-safe delivery design. Do not store an array of sent dates on Task: that grows without bound and is harder to deduplicate atomically.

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
| `dedupeKey` | String | No | null | — | — | Task reminder key format `taskId:YYYY-MM-DD`; other notification types may omit unless dedupe policy is defined | **Recommendation** — reminder deduplication |
| `readAt` | Date | No | null | — | — | null = unread; Date = read | **Recommendation** — requested read/unread state |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp; no TTL | **Verified** — persisted notifications with no TTL |
| `updatedAt` | Date | Yes | now | — | — | Updated when read state changes | **Recommendation** — required collection timestamps |

**Read/unread:** **Recommendation** — `readAt: null` means unread; non-null means read. No separate boolean is needed.

**Persistence:** **Verified** — notifications persist in MongoDB and have no TTL expiry. Socket.IO is the real-time delivery mechanism, not a substitute for persistence.

**Reminder dedupe caveat:** **Recommendation** — a unique sparse `dedupeKey` allows only one task-reminder notification per task/local calendar date. Since the reminder recipient is the assigned task user, one notification per task/date matches the current recipient rule. If reminders later fan out to multiple recipients, change the key to include recipientId or use a separate delivery record.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Reminder dedupe | Unique sparse `{ dedupeKey: 1 }` | Prevent duplicate reminder notification for same task/date |
| Recipient inbox | `{ recipientId: 1, readAt: 1, createdAt: -1 }` | Fetch user’s unread/read notifications in reverse chronological order |
| Recipient timeline | `{ recipientId: 1, createdAt: -1 }` | Notification inbox pagination |
| Entity lookup | `{ entityType: 1, entityId: 1 }` | Find notifications related to a company/lead/task/campaign |
| _id | Built-in unique | Notification lookup |

## 3. Relationships and lifecycle integrity

| Relationship | Cardinality | Enforcement / behaviour | Classification |
|---|---|---|---|
| User → Companies via ownerId | One User to many Companies | Company owner must be a valid user; user deletion requires reassignment before deletion | **Verified** reassignment-before-delete; owner reference is **Assumption** |
| Sales Manager → Users via managerId | One Manager to many Sales Representatives | Manager’s team powers team dashboards and “relevant Sales Manager” notifications | **Assumption** — proposed direct reporting relationship |
| Company → Contacts | One Company to many Contacts | Contacts hidden on archive; deleted on company purge | **Verified** |
| Company → Leads | One Company to many Leads | Lead companyId required; leads hidden on archive and deleted on purge | **Verified** |
| Contact → Leads | One Contact to many Leads; Lead.contactId optional | Block contact deletion until all referencing leads are reassigned to another contact of same company | **Verified** |
| Company → Activities | One Company to many Activities | Activity history is deleted when company is purged | **Verified** |
| Company → CampaignAccounts | One Company to many membership periods | Set leftAt on archive; retain membership row/name snapshot on purge | **Verified** |
| Campaign → CampaignAccounts | One Campaign to many membership periods | Dynamic audience history; at most one active row per campaign/company | **Verified** history; unique active-row index is **Recommendation** |
| Campaign → Leads | One Campaign to many attributed Leads | Lead.campaignId is permanent once attributed | **Verified** |
| Company → Tasks | One Company to many Tasks | Hide on archive, show on restore, delete on purge | **Verified** |
| Lead → Tasks | One Lead to many Tasks (optional task lead link) | Optional leadId is a proposed convenience; companyId remains required | **Assumption** |
| User → Tasks via assignedTo | One User to many Tasks | User deletion requires reassignment before deletion | **Verified** |
| User → Notifications | One User to many Notifications | Recipient sees own notifications; durable/no TTL | **Verified** persistence; recipient reference is **Recommendation** |
| Contact ↔ Activities | Contact may be associated with many Activities | Optional contactId; visitorId remains event context | **Recommendation** |

### 3.1 Referential integrity and delete operations

MongoDB does not provide relational foreign-key constraints by default. Implement these as service-layer checks and transactional writes where supported.

1. **User deletion — Verified:** Admin manually selects an Active compatible replacement; reassign all records that require reassignment first; block self-delete and deletion of the last Admin; only then delete the user. The role compatibility matrix is in requirements section 4.
2. **Contact deletion — Verified:** Query Leads by contactId. If any exist, require reassignment to a different Contact with the same companyId. If none exists, block deletion with a clear error. The Contact is deleted only after successful reassignment.
3. **Company archive — Verified:** Set archive fields and set leftAt on all currently active CampaignAccounts rows. Hide company and related contacts/leads/tasks from normal queries. Activities are also associated with company; whether historical activity visibility is hidden is **Assumption** pending API behaviour.
4. **Company restore — Verified:** Admin or Sales Manager can restore within 30 days; clear archive fields and restore visibility of associated contacts/leads/tasks.
5. **Company purge — Verified:** Do not purge before purgeEligibleAt (archivedAt + 30 days). Delete Company, Contacts, Activities, Tasks and Leads. Preserve CampaignAccounts rows, companyNameSnapshot, and permanent Lead campaign attribution history where it remains represented by retained campaign reporting/snapshots. Company purge job is optional and last priority.
6. **Task reminders — Verified:** Completed tasks stop reminders immediately. The unique Notifications.dedupeKey is the proposed persisted once-per-task/date guard.

## 4. Index inventory summary

The collection-specific index tables above are the proposed index plan. This consolidated checklist highlights the integrity-critical indexes:

| Collection | Integrity/query index | Purpose | Classification |
|---|---|---|---|
| Users | Unique email | Prevent duplicate login identity | **Recommendation** |
| Users | managerId + status | Resolve active Sales Rep team under manager | **Assumption** for managerId; index is **Recommendation** |
| Companies | archivedAt + purgeEligibleAt | 30-day purge candidate scan | **Recommendation** |
| Companies | ownerId + archivedAt | Owner’s active company list | **Recommendation** |
| Contacts | companyId | Same-company lookup and replacement contact | **Recommendation** |
| Leads | contactId | Block contact deletion/reassign referencing leads | **Verified** behaviour; index is **Recommendation** |
| Leads | campaignId | Campaign attribution reporting | **Verified** behaviour; index is **Recommendation** |
| Activities | Unique idempotencyKey | Duplicate event processing prevention | **Recommendation** |
| Activities | Unique sparse scoreContributionKey | At most one score contribution per company/event type | **Recommendation** |
| Activities | companyId + occurredAt | Company activity timeline | **Recommendation** |
| Campaigns | status + dates | Active/date-qualified campaign lookup | **Recommendation** |
| CampaignAccounts | Unique partial campaignId + companyId where leftAt is null | At most one active membership row | **Recommendation** |
| CampaignAccounts | companyId + joinedAt | Membership history during archive/purge | **Recommendation** |
| Tasks | assignedTo + status + dueAt | Assigned task list and reminder scan | **Recommendation** |
| Tasks | companyId + status | Company task visibility | **Recommendation** |
| Notifications | Unique sparse dedupeKey | One reminder per task/date | **Recommendation** |
| Notifications | recipientId + readAt + createdAt | Read/unread inbox | **Recommendation** |

**Index implementation note:** Partial-filter expressions, sparse uniqueness, collation and null handling must be verified against the actual MongoDB/Mongoose version before implementation. In particular, use a consistent convention for absent optional fields; a unique sparse index does not behave like a general “unique only when field is non-empty” constraint for every possible null representation.

## 5. Assumptions and unresolved items

### Assumptions requiring confirmation

1. **One direct manager per Sales Representative:** Users.managerId identifies the relevant Sales Manager. If the organisation needs multiple managers or dynamic team membership, the relationship needs a different model.
2. **Company ownership roles:** ownerId is expected to reference an Active Sales Representative or Sales Manager. The freeze does not define allowed company-owner roles.
3. **Company domain uniqueness:** domain is a useful matching field, but whether it must be unique is not specified.
4. **Lead assignee role:** assignedTo is proposed to reference an Active Sales Representative. The requirements specify assignment but do not explicitly constrain assignee role.
5. **Lead notes embedding:** Notes/follow-ups are proposed as embedded Lead.notes objects; no independent Notes collection is proposed.
6. **Activity contact linkage:** Activity.contactId is optional; visitorId is the event-level identity and Contacts.visitorId is the lookup link.
7. **Campaign date fields:** Campaign startAt/endAt are assumed necessary for date-based campaign attribution.
8. **Campaign totals snapshot shape:** Campaign.purgedTotalsSnapshot is proposed as the authoritative aggregate snapshot. Exact snapshot history/roll-forward behaviour must be agreed before purge implementation.
9. **Task lead link:** Task.leadId is optional and proposed; the requirements only explicitly require company lifecycle behaviour for tasks.
10. **Activity visibility on company archive:** Company, contacts, leads and tasks are explicitly hidden; whether Activities are hidden from normal user queries while archived is not separately stated.
11. **Extra user statuses:** Rejected and Disabled are recommended lifecycle values; only Pending and Active are explicitly confirmed.
12. **Contact identity uniqueness:** Whether email must be unique globally or per company remains undecided.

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
- **Activities (proposed):** companyId, optional contactId, visitorId, eventType, page, sessionId, occurredAt, allowlisted metadata, idempotencyKey, scoreContributionKey, scorePoints, scoreApplied, createdAt, updatedAt.

**Approval boundary:** The exact field set, requiredness, enums, limits, and event metadata allowlist for these three collections are not frozen. This document makes a concrete proposal so it can be reviewed; it does not close U-05.

## 7. Mermaid ER diagram

The diagram shows the proposed primary references. Optional relationships are marked as optional in the field names/notes above. Manager reporting is an assumption. CampaignAccounts represents repeated membership periods, not a single permanent join row.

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
        ObjectId ownerId FK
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
        ObjectId contactId FK
        ObjectId assignedTo FK
        ObjectId campaignId FK
        string status
        decimal estimatedValue
        date createdAt
        date updatedAt
    }
    ACTIVITIES {
        ObjectId _id PK
        ObjectId companyId FK
        ObjectId contactId FK
        string visitorId
        string eventType
        string idempotencyKey UK
        string scoreContributionKey UK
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
        object purgedTotalsSnapshot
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
        string dedupeKey UK
        date readAt
        date createdAt
        date updatedAt
    }
```

## 8. Review gate before implementation

Do not create Mongoose models directly from this proposal yet. First obtain approval for:

1. U-05 proposed Contacts, Leads and Activities fields/validation.
2. The one-manager-per-Sales-Rep assumption (`Users.managerId`).
3. Company owner and Lead assignee role restrictions.
4. Campaign totals snapshot location and multi-purge history behaviour (alongside U-06).
5. Optional Lead–Task link and embedded Lead notes shape.
6. Whether Activity visibility is also hidden when its Company is archived.

After those decisions, reconcile this proposal against the approved ER diagram, architecture document and API contract before implementation.
