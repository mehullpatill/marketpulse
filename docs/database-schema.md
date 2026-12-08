# MarketPulse — Database Schema

**Status:** Approved v1.2, 8 December 2026
**Source of truth:** `docs/requirements-v1.0.md`, `docs/open-unknowns.md`, and supervisor-approved API/auth decisions A1–A4 and B1–B7 (8 December 2026).
**Classification key:** **Verified** = explicitly stated in `docs/requirements-v1.0.md`; **Approved** = a schema/design choice explicitly confirmed in this conversation; **Assumption** = necessary interpretation not explicitly settled; **Recommendation** = proposed design choice, not a requirement; **Unknown** = must remain undecided pending the listed planning phase.

 > **Important:** This is the approved database schema baseline v1.2. It incorporates supervisor-approved API decisions B1–B7, including the nullable Leads.createdBy schema change, and removes the unneeded Lead-deletion cleanup rule. The U-05 field lists are approved; the activity metadata key allowlist is defined in the API contract.

## 1. Design overview and decisions

| Topic | Proposed design | Classification and rationale |
|---|---|---|
| Collections | Users, Companies, Contacts, Leads, Activities, Campaigns, CampaignAccounts, Tasks, Notifications | **Verified** — these cover the requested platform domains. |
| Additional collections | None proposed | **Recommendation** — the requirements can be met without separate Visitors, ReminderLogs, or IntentScore collections. |
| Timestamps | Every collection has `createdAt` and `updatedAt` BSON Dates | **Recommendation** — consistent auditability; requirements request timestamps on every collection in this schema task. |
| User-manager relationship | `Users.managerId` points from each Sales Representative to exactly one relevant Sales Manager | **Approved** — one manager per rep is confirmed for team dashboards and relevant-manager notifications. |
| Visitor identity | `Contacts.visitorId` stores the stable identifier collected by the public MarketPulse enquiry form; Activities also stores the visitorId observed for each event | **Recommendation** — no separate visitor collection is needed for the stated visitor tracking flow. A contact may have no visitorId until identified. |
| Intent score | Company stores a backend-maintained score and per-event-type breakdown; tier is derived from score | **Recommendation** — makes company lists/dashboards efficient while retaining an auditable breakdown. Activities are the event evidence. |
| Event uniqueness | Every Activity is inserted; `idempotencyKey` makes ingestion retries safe; an atomic conditional Company update awards each event type once per company | **Recommendation** — separates event history from score-once enforcement without a second unique score key. |
| Repeat visits | Each repeat visit is stored as an Activity and increments only the Company display counter; it contributes zero score points | **Verified** for zero points/display-only; **Recommendation** for the storage mechanism. |
| Task Overdue | Do not persist Overdue in the status field. Derive it from due date and Pending/In Progress at query/service time | **Verified** — Overdue is derived; Completed remains Completed. |
| Reminder dedupe | Store reminder notification in Notifications with a unique `dedupeKey = taskId:YYYY-MM-DD` | **Recommendation** — Notifications are already persisted and reminder deduplication is required; no separate reminder collection. |
| Campaign purge totals | Store cumulative `purgedEnquiryCount` and `purgedConversionCount` on Campaigns, incremented at each member-company purge | **Recommendation** — concrete counters preserve totals across repeated purges without overwriting a one-time snapshot. |
| Campaign target | Campaign has `targetMetric` and `targetValue`; supported metrics are enquiries and conversions; target is reached at count >= targetValue and notification is sent once | **Approved** — U-06 campaign metric and target rules. |

## 2. Collection schemas

Types use MongoDB/BSON terminology. “Required” describes the proposed persisted schema, not necessarily whether a public request may omit the field. References are ObjectId references unless stated otherwise. All enum values are case-sensitive.

### 2.1 Users

**Purpose:** Authentication, account approval, role authorization, record ownership/assignment, and manager/team relationships.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 120 chars | **Recommendation** — user profile |
| `email` | String | Yes | — | — | — | Trim, lowercase, valid email; unique index | **Recommendation** — email is the proposed login identifier; the frozen requirements do not specify the login identifier |
| `passwordHash` | String | Yes | — | — | — | Store secure password hash only; never plaintext | **Verified** — passwords securely hashed |
| `role` | String | Yes | `Sales Representative` | `Admin`, `Sales Manager`, `Marketing Manager`, `Sales Representative` | — | Registration must ignore/reject client-supplied role; only Admin approval flow may assign/change role | **Verified** — U-01/U-02 and role-based access |
| `status` | String | Yes | `Pending` | `Pending`, `Active`, `Rejected`, `Disabled` | — | Only Active users may authenticate/serve as replacements; Pending until Admin approval | **Approved** — all four lifecycle statuses confirmed |
| `managerId` | ObjectId | Conditional | null | — | Users._id | Required for each Sales Representative; referenced user must be Active and have role Sales Manager; cannot reference self | **Approved** — exactly one relevant manager per Sales Representative |
| `approvedBy` | ObjectId | No | null | — | Users._id | Set by approving Admin | **Recommendation** — approval audit |
| `approvedAt` | Date | No | null | — | — | Required when status becomes Active | **Recommendation** — approval audit |
| `lastLoginAt` | Date | No | null | — | — | Valid Date | **Recommendation** — operational audit |
| `adminLockSeq` | Number | No | 0 | — | — | Internal implementation metadata; not a business field; excluded from normal queries by `select: false` and never included in public user DTOs | **Recommendation** — internal monotonic counter used to serialize concurrent Admin demotion, disablement, and deletion transactions |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Internal Admin lock counter:** `adminLockSeq` is internal implementation metadata incremented inside transactions (with `timestamps: false`) during last-Active-Admin checks to serialize concurrent Admin demotion, disablement, and deletion without modifying `updatedAt` or business fields on unrelated Admin accounts. It is excluded from normal queries by `select: false` and never included in public user DTOs.

**Seed Admin:** **Verified** — create the initial Admin using a seed script with credentials supplied by environment variables. The seed must create an Active user with role Admin; never hard-code credentials in the repository. The seed script is not a separate collection.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Email | Unique `{ email: 1 }` | Login lookup; prevent duplicate accounts |
| Role + status | `{ role: 1, status: 1 }` | Find Active Sales Managers/Admins for assignment and notifications; find Pending users for Admin approval |
| Manager + status | `{ managerId: 1, status: 1 }` | Fetch a Sales Manager’s active team for dashboards and relevant-manager notification routing |
| Status + createdAt | `{ status: 1, createdAt: -1 }` | Admin pending-registration queue |
| _id | Built-in unique | User lookup and references |

**Manager relationship:** **Approved** — each Sales Representative has exactly one `managerId`. The referenced user must be an Active Sales Manager. This supports team dashboard scoping and notification routing.

### 2.2 Companies

**Purpose:** Account records, ownership, archive/restore/purge lifecycle, and company-level intent summary.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — company profile |
| `domain` | String | No | absent | — | — | Normalize lowercase/hostname; optional and non-unique unless a later requirement changes this | **Approved** — domain is optional |
| `industry` | String | No | null | `Technology`, `Financial Services`, `Healthcare`, `Manufacturing`, `Retail`, `Education`, `Telecommunications`, `Media & Entertainment`, `Professional Services`, `Construction & Real Estate`, `Transportation & Logistics`, `Energy & Utilities`, `Hospitality & Travel`, `Government & Public Sector`, `Nonprofit`, `Jewellery`, `Wholesale & Distribution`, `Other` | — | Must be one of the approved fixed-list values | **Approved** — fixed industry list confirmed |
| `website` | String | No | null | — | — | Valid HTTP(S) URL when present | **Recommendation** — company profile |
| `ownerId` | ObjectId | No | absent | — | Users._id | If present, must reference an Active Sales Representative or Sales Manager | **Approved** — owner is optional; allowed owner roles confirmed |
| `archivedAt` | Date | No | null | — | — | null means active; otherwise archive timestamp | **Verified** — archive lifecycle |
| `archivedBy` | ObjectId | No | null | — | Users._id | Set with archivedAt; actor must be authorized | **Recommendation** — records the actor who archived the company |
| `purgeEligibleAt` | Date | No | null | — | — | On archive set to archivedAt + 30 days; do not purge before this timestamp | **Verified** — 30-day retention; **Recommendation** for materialized eligibility date |
| `intentScore` | Number | Yes | 0 | — | — | Integer 0–80; backend-maintained only | **Verified** — backend score, raw max 80; **Recommendation** for cached score field |
| `location` | String | No | absent | — | — | Trim; normalized searchable location string | **Recommendation** — company location filtering |
| `employeeCount` | Number | No | absent | — | — | Positive integer | **Recommendation** — company firmographic profile |
| `annualRevenue` | Decimal128 | No | absent | INR (rupees) | — | Non-negative; store rupee amounts as Decimal128; no per-company currency field | **Approved** — one currency, INR, stored in rupees as Decimal128 |
| `companySize` | String | No | null | `Small`, `Medium`, `Large` | — | Backend-derived and stored: employeeCount < 50 = Small; 50–249 = Medium; employeeCount >= 250 = Large. Recompute whenever employeeCount changes; reject client-supplied companySize. If employeeCount is absent, companySize is absent. | **Approved** — companySize derivation and write policy |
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
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Must reference an existing, non-purged company; reject create/update against archived company | **Verified** — contacts belong to company; archive/purge lifecycle |
| `firstName` | String | Yes | — | — | — | Trim; non-empty; max 100 chars | **Approved** — U-05 field |
| `lastName` | String | No | null | — | — | Trim; max 100 chars | **Approved** — U-05 field |
| `email` | String | No | null | — | — | Valid email; normalize lowercase; no uniqueness constraint | **Approved** — U-05 field; email is non-unique |
| `phone` | String | No | null | — | — | Normalize; validate reasonable international format; do not assume one country code | **Approved** — U-05 field |
| `jobTitle` | String | No | null | — | — | Trim; max 120 chars | **Approved** — U-05 field |
| `visitorId` | String | No | absent | — | — | Opaque stable visitor identity; do not use email/password; unique across Contacts when stored as a string using a partial unique index | **Approved** — visitorId identity and partial unique index |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Visitor identification flow:** `visitorId` is the visitor identity. Resolve the Contact by exact `visitorId`, then back-fill only anonymous Activities with that same `visitorId`; `sessionId` may further group events within that visitor but is never an identity key. Never match, merge, or back-fill events across different `visitorId` values, even when `sessionId` values are equal. Score each newly identified event using the atomic Company conditional-update rule; the first successful identification/back-fill wins. Subsequent identify attempts must not score the same event again. No separate Visitors collection is used.

**Contact deletion rule:** **Verified** — deletion is blocked while Leads reference the contact. Before deletion, reassign every associated lead to another contact belonging to the same company; if no eligible contact exists, return a clear error. Enforce this in the service transaction/operation, not with an index alone. Keep `Leads.contactId` indexed.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Company contacts | `{ companyId: 1, lastName: 1, firstName: 1 }` | List/search contacts within a company; find same-company replacement contact |
| Visitor ID | Unique partial `{ visitorId: 1 }`, filter `{ visitorId: { $type: "string" } }` | Enforce one Contact per string visitorId and resolve identified visitor |
| Email | Plain non-unique `{ email: 1 }` | Find contacts by email; no uniqueness constraint |
| _id | Built-in unique | Contact lookup and Lead references |

### 2.4 Leads

**Purpose:** Sales enquiries/opportunities, assignment, status lifecycle, and permanent campaign attribution.

**U-05 status: Approved.** The Contacts, Leads and Activities field lists and field-level schema decisions in this document are approved. The event-specific Activity metadata key allowlist will be defined in the API contract.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `title` | String | Yes | — | — | — | Trim; non-empty; max 200 chars | **Approved** — required U-05 field |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Required; must reference existing non-purged company; company must be active for new lead creation | **Verified** — company association required |
| `contactId` | ObjectId | No | null | — | Contacts._id | If present, contact.companyId must equal lead.companyId | **Verified** — contact optional; same-company integrity is **Recommendation** |
| `assignedTo` | ObjectId | No | absent | — | Users._id | If present, must reference an Active Sales Representative or Sales Manager; reassignment must obey authorization | **Approved** — assignment is optional and allowed roles are confirmed |
| `status` | String | Yes | `New` | `New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`, `Lost` | — | Only Admin/Sales Manager may reopen Converted/Lost; otherwise status transitions are allowed per freeze | **Verified** — exact statuses and final-state rule |
| `estimatedValue` | Decimal128 | No | 0 | — | — | Non-negative; avoid binary floating-point for currency | **Verified** — opportunity value supported; type is **Recommendation** |
| `currency` | String | No | null | ISO 4217 code | — | If present, uppercase three-letter code | **Approved** — U-05 field |
| `expectedCloseDate` | Date | No | null | — | — | Valid date | **Approved** — U-05 field |
| `source` | String | No | null | `website_form`, `campaign`, `referral`, `manual`, `other` | — | Must be one of the listed values when present | **Approved** — U-05 field and source enum |
| `campaignId` | ObjectId | No | null | — | Campaigns._id | Set when a qualifying website form submission originates within the inclusive campaign date window; immutable after attribution | **Approved** — permanent campaign attribution and U-06 eligibility |
| `createdBy` | ObjectId | No | authenticated user; null for public website_form leads | — | Users._id | Authenticated/manual lead creation sets the actor; unauthenticated website_form creation stores null. Never trust caller-supplied creator | **Approved v1.1 (B1)** — nullable only for source website_form |
| `notes` | Array of embedded objects | No | [] | — | Each item.authorId → Users._id | Recommendation shape: `{ body, authorId, createdAt }`; body non-empty; no credentials/sensitive data | **Verified** — notes/follow-ups supported; embedded representation is **Recommendation** |
| `convertedAt` | Date | No | null | — | — | Set when status becomes Converted; clear when an authorized user reopens the lead | **Approved** — U-05 field |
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

**Website-form lead routing:** **Verified** — create the Lead with `assignedTo = company.ownerId` when the company has an owner. If `ownerId` is absent, create the Lead with `assignedTo` absent and notify Sales Managers and Admins. **Recommendation:** route those notifications to all Active Sales Managers and Admins.

**Notes/follow-ups:** **Approved** — notes/follow-ups are embedded in `Lead.notes`; no separate Notes collection is proposed.

### 2.5 Activities

**Purpose:** Public MarketPulse visitor events, event display/history, and auditable intent-scoring inputs.

**U-05 status: Approved.** Activity fields and schema decisions are approved. The event-specific metadata key allowlist is deferred to the API contract.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `companyId` | ObjectId | No | absent | — | Companies._id | Absent for anonymous events; when identified, reference a non-purged active company. If an existing visitor Contact belongs to an archived Company, store the returning Activity unlinked and unscored; do not create a Lead; return HTTP 200. Back-fill matching anonymous events only when the resolved Company is active | **Approved (B3)** for archived-company returning visitors; anonymous capture otherwise follows identification flow |
| `contactId` | ObjectId | No | null | — | Contacts._id | If present, contact must belong to companyId | **Approved** — U-05 field |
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
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `name` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — campaign profile |
| `description` | String | No | null | — | — | Proposed max 2000 chars | **Recommendation** — campaign profile |
| `status` | String | Yes | `Draft` | `Draft`, `Active`, `Completed` | — | Only listed values; transition policy beyond statuses is not specified | **Verified** — campaign statuses |
| `createdBy` | ObjectId | Yes | authenticated user | — | Users._id | Server-set; creator must be authorized | **Verified** — campaign-target notification recipient includes campaign creator |
| `startAt` | Date | Yes | — | — | — | Calendar date; inclusive from start of date in the single configured application timezone; endAt must be >= startAt | **Approved** — calendar-date campaign boundary |
| `endAt` | Date | Yes | — | — | — | Calendar date; inclusive through end of date in the single configured application timezone; >= startAt | **Approved** — calendar-date campaign boundary |
| `audienceCriteria` | Object | Yes | `{}` | — | — | Optional keys only: `industry`, `location`, `minIntentScore`, `companySize`; validate industry/size enums and minIntentScore 0–80; reject arbitrary operators | **Recommendation** — explicit audience criteria proposal |
| `targetMetric` | String | Yes | — | `enquiries`, `conversions` | — | Configurable campaign target metric | **Approved** — U-06 metric definitions |
| `targetValue` | Number | Yes | — | — | — | Positive integer; represents count target | **Verified** — configurable target count; validation is **Recommendation** |
| `targetReachedAt` | Date | No | absent | — | — | Absent until target is reached; set by atomic conditional update filtered on `_id` and `targetReachedAt` absent | **Approved** — once-only target notification guard |
| `purgedEnquiryCount` | Number | Yes | 0 | — | — | Non-negative integer; increment by the purged company’s attributed enquiry total at each purge | **Recommendation** — cumulative purge-protected enquiry total |
| `purgedConversionCount` | Number | Yes | 0 | — | — | Non-negative integer; increment by the purged company’s attributed conversion total at each purge | **Recommendation** — cumulative purge-protected conversion total |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Campaign reporting:** When multiple active campaigns match a website_form submission, attribute the Lead to the campaign with earliest startAt, then earliest createdAt (B4). An enquiry is a Lead attributed to the campaign that originated from a website contact-form submission with `source = website_form`, within the campaign date range (start and end inclusive). The campaign is eligible from the start of `startAt` through the end of `endAt`, interpreted in the single configured application timezone. A conversion is an attributed Lead with status `Converted`. Calculate current totals by aggregating retained attributed Leads; add cumulative `purgedEnquiryCount` / `purgedConversionCount` to preserve totals after company purge. If an open Lead already exists for the same company and campaign, a new form submission creates an Activity but no new Lead.

**Purge totals:** **Recommendation** — at each company purge, calculate the purged company’s attributed enquiry/conversion contribution for each affected campaign and atomically increment `Campaign.purgedEnquiryCount` and `Campaign.purgedConversionCount`. Reported campaign totals add these cumulative counters to the aggregation over retained attributed Leads.

**Target reached and notification flow:** When the selected metric count is greater than or equal to `targetValue`, atomically update Campaign using filter `{ _id, targetReachedAt: { $exists: false } }` and set `targetReachedAt` to the current timestamp. Send the campaign-target notification only if exactly one document matched and was updated. A non-match means another process already claimed the notification; do not send again. Route that single notification to the campaign creator and Marketing Managers, as specified in the requirements.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Status + dates | `{ status: 1, startAt: 1, endAt: 1 }` | Active campaign lookup and date eligibility checks |
| Creator + status | `{ createdBy: 1, status: 1 }` | Campaign creator’s campaigns and target notifications |
| Target monitoring | `{ status: 1, targetMetric: 1 }` | Find active campaigns whose configured target should be evaluated |
| Target notification claim | `{ targetReachedAt: 1 }` | Find campaigns whose target notification has already been claimed |
| _id | Built-in unique | Campaign lookup and references |

### 2.7 CampaignAccounts

**Purpose:** Campaign/company membership history, active audience membership, and purge-safe company labels.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `campaignId` | ObjectId | Yes | — | — | Campaigns._id | Must reference an existing campaign | **Verified** — campaign membership |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Reference may point to purged company only as historical identifier; do not cascade-delete membership row | **Verified** — history retained after purge |
| `companyNameSnapshot` | String | Yes | Company name at join | — | — | Store readable name; preserve after company purge; refresh all active membership snapshots in the same transaction when Company.name changes | **Approved (B6)** |
| `joinedAt` | Date | Yes | now | — | — | Membership start timestamp | **Verified** — membership history |
| `leftAt` | Date | No | null | — | — | null means current active membership; set when company leaves criteria or is archived | **Verified** — archive sets leftAt; dynamic audience entry/exit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on membership changes | **Recommendation** — required collection timestamps |

**Membership model:** **Approved** — create a new CampaignAccounts row for each distinct membership period. A company may leave and later re-enter the same campaign, so a unique index across all `campaignId + companyId` rows would incorrectly erase membership history. Enforce at most one active membership per campaign/company using a partial unique index where `leftAt: null`.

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
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `title` | String | Yes | — | — | — | Trim; non-empty; proposed max 200 chars | **Recommendation** — task description |
| `description` | String | No | null | — | — | Proposed max 2000 chars | **Recommendation** — task detail |
| `companyId` | ObjectId | Yes | — | — | Companies._id | Must reference company; company archive hides task; purge deletes it | **Verified** — company lifecycle governs task visibility/deletion |
| `leadId` | ObjectId | No | null | — | Leads._id | If present, lead.companyId must equal task.companyId; purge deletes tasks with company | **Recommendation** — optional Task.leadId link is a design choice; enforce same-company integrity |
| `assignedTo` | ObjectId | Yes | — | — | Users._id | Must reference Active user; user deletion requires reassignment | **Verified** — assigned task user and user reassignment rule |
| `createdBy` | ObjectId | Yes | authenticated user | — | Users._id | Server-set | **Recommendation** — task audit |
| `status` | String | Yes | `Pending` | `Pending`, `In Progress`, `Completed` | — | Do not store Overdue; Completed stops reminders immediately | **Verified** — lifecycle; Overdue is derived |
| `dueAt` | Date | Yes | — | — | — | Valid Date; reminder window uses configured application timezone/calendar date | **Verified** — due date/reminders; field name/type is **Recommendation** |
| `completedAt` | Date | No | null | — | — | Set when status becomes Completed; status Completed iff completion timestamp policy is satisfied | **Recommendation** — completion audit |
| `createdAt` | Date | Yes | now | — | — | Immutable creation timestamp | **Recommendation** — required collection timestamps |
| `updatedAt` | Date | Yes | now | — | — | Updated on every mutation | **Recommendation** — required collection timestamps |

**Derived Overdue rule:** **Verified** — at query/service time, if status is Pending or In Progress and the due date has passed in the application timezone (`APP_TIMEZONE`, default `Asia/Kolkata`), present status as Overdue; if Completed, present Completed. Do not persist Overdue as a status enum value.

**Reminder window:** **Verified** — daily from three days before due date through due date inclusive, at 09:00 in the application timezone (`APP_TIMEZONE`, default `Asia/Kolkata`). Reminder eligibility compares calendar dates in that timezone, so a task due today still receives its 09:00 reminder even if its due time has already passed.

**Indexes and supported queries**

| Index | Type / keys | Query supported |
|---|---|---|
| Assigned user + due date + status | `{ assignedTo: 1, status: 1, dueAt: 1 }` | User’s task list, pending reminders and due-date queue |
| Company + status | `{ companyId: 1, status: 1, dueAt: 1 }` | Company tasks; hide tasks when company archived |
| Lead reference | `{ leadId: 1 }` | Find tasks associated with a lead |
| Due date + status | `{ status: 1, dueAt: 1 }` | Scheduler’s daily candidate scan |
| _id | Built-in unique | Task lookup |

**Where sent-reminder records live:** **Recommendation** — store each task reminder as a Notification document. Populate a deterministic `dedupeKey = "<taskId>:<local YYYY-MM-DD>"`; enforce uniqueness with the Notifications partial unique index where `dedupeKey` is a string. The reminder job inserts the notification as the durable sent-reminder record. Do not store an array of sent dates on Task.

### 2.9 Notifications

**Purpose:** Durable in-app notifications, reminder deduplication, and read/unread state.

| Field | Type | Required | Default | Enum values | Reference | Validation rule | Requirement supported |
|---|---|---:|---|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB generated | — | — | Unique primary key |
| `recipientId` | ObjectId | Yes | — | — | Users._id | Must reference recipient user; recipient authorization enforced on reads | **Verified** — event-specific recipients; storage field is **Recommendation** |
| `type` | String | Yes | — | Recommendation: `high_intent`, `lead_assigned`, `task_reminder`, `lead_status_changed`, `campaign_target_reached`, `ownerless_website_lead` | — | Allowlisted notification types | **Verified** for listed event/recipient categories; enum representation is **Recommendation** |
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
| User → Companies via ownerId | One User to zero or many Companies | Optional owner must be an Active Sales Representative or Sales Manager; ownerless company is allowed | **Approved** |
| Sales Manager → Users via managerId | One Manager to many Sales Representatives | Each Sales Rep has exactly one manager; manager powers team dashboards and relevant-manager notifications. Manager's own company/lead records are also in Team scope | **Approved (B2)** |
| Company → Contacts | One Company to many Contacts | Contacts hidden on archive; deleted on company purge | **Verified** |
| Company → Leads | One Company to many Leads | Lead companyId required; leads hidden on archive and deleted on purge | **Verified** |
| Contact → Leads | One Contact to many Leads; Lead.contactId optional | Block contact deletion until all referencing leads are reassigned to another contact of same company; then set matching Activities.contactId to null in the same deletion transaction | **Verified; Activity cleanup approved (B5)** |
| Company → Activities | One Company to many Activities; Activities may also be anonymous | Activity visibility follows parent Company visibility; hide company-linked Activities while company is archived; returning visitor events for an archived company remain unlinked and unscored | **Approved (B2, B3)** |
| Company → CampaignAccounts | One Company to many membership periods | Set leftAt on archive; retain membership row/name snapshot on purge | **Verified** |
| Campaign → CampaignAccounts | One Campaign to many membership periods | Dynamic audience history; at most one active row per campaign/company | **Verified** history; unique active-row index is **Recommendation** |
| Campaign → Leads | One Campaign to many attributed Leads | Lead.campaignId is permanent once attributed | **Verified** |
| Company → Tasks | One Company to many Tasks | Hide on archive, show on restore, delete on purge | **Verified** |
| Lead → Tasks | One Lead to many Tasks (optional task lead link) | Optional `Task.leadId`; companyId remains required | **Recommendation** |
| User → Tasks via assignedTo | One User to many Tasks | User deletion requires reassignment before deletion; Sales Manager task scope/assignment includes self and direct reports | **Approved (B7)** |
| User → Notifications | One User to many Notifications | Recipient sees own notifications; durable/no TTL | **Verified** persistence; recipient reference is **Recommendation** |
| Contact ↔ Activities | Contact may be associated with many Activities | Optional contactId; clear referencing Activities.contactId to null when Contact is deleted; visitorId remains event context | **Approved (B5)** |

### 3.1 Referential integrity and delete operations

MongoDB does not provide relational foreign-key constraints by default. Implement these as service-layer checks and transactional writes where supported.

1. **User deletion — Approved (A1–A3):** Admin manually selects one Active compatible replacement. If a Sales Manager with direct reports is deleted, demoted or disabled, the single replacement must be an Active Sales Manager; no separate managerReplacementId exists. Reassign Companies.ownerId, Leads.assignedTo, Tasks.assignedTo and direct-report Users.managerId transactionally before deletion. Delete the user's own Notifications. Preserve Companies.archivedBy, Users.approvedBy and Leads.notes[].authorId as historical references; API DTOs render deleted user when referenced user no longer exists. Block self-delete and last Active Admin deletion/demotion/disable.
2. **Contact deletion — Verified:** Query Leads by contactId. If any exist, require reassignment to a different Contact with the same companyId. If none exists, block deletion with a clear error. Set referencing Activities.contactId to null, then delete the Contact, in the same transaction.
3. **Company archive — Verified:** Set archive fields and set `leftAt` on all currently active CampaignAccounts rows. Hide company, contacts, leads, tasks and associated Activities from normal queries. Anonymous Activities remain unassociated until identified; if later back-filled to an archived company, they must remain hidden and must not be scored while archived.
4. **Company restore — Verified:** Admin or Sales Manager can restore within 30 days; clear archive fields and restore visibility of associated contacts/leads/tasks.
5. **Company purge — Verified:** Do not purge before purgeEligibleAt (archivedAt + 30 days). Delete Company, Contacts, Activities, Tasks and Leads. Preserve CampaignAccounts rows, companyNameSnapshot, and permanent Lead campaign attribution history where it remains represented by retained campaign reporting/snapshots. Company purge job is optional and last priority.
6. **Campaign deletion — Approved (B6):** Delete a Campaign only when status is Draft and it has no attributed Leads.
7. **Task reminders — Verified:** Completed tasks stop reminders immediately. The unique Notifications.dedupeKey is the proposed persisted once-per-task/date guard.

## 4. Index inventory summary

The collection-specific index tables above are the proposed index plan. This consolidated checklist highlights the integrity-critical indexes:

| Collection | Integrity/query index | Purpose | Classification |
|---|---|---|---|
| Users | Unique email | Prevent duplicate login identity | **Recommendation** |
| Users | managerId + status | Resolve active Sales Rep team under manager | **Approved** for relationship; index is **Recommendation** |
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

## 5. Assumptions and resolved decisions

U-08 to U-13 are closed by Requirements v1.0 Addendum 2; there are no remaining tracked unknowns in this section.

### Approved schema decisions

1. **Campaign date representation:** `Campaign.startAt` and `Campaign.endAt` represent calendar dates evaluated in the single application timezone, with the campaign date range inclusive. **Approved** — `requirements-v1.0.md` Addendum 2, U-09.
2. **Activity contact association:** `Activities.contactId` is optional and is populated when visitor identification resolves a Contact. **Approved** — `database-schema.md` §2.5 visitor-identification flow and the approved U-05 Activity field list (`requirements-v1.0.md`, U-05).

## 6. Approved U-05 field lists

The Contacts, Leads and Activities field lists and field-level schema decisions above are approved. The activity metadata key allowlist will be specified at the API contract stage.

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
        date targetReachedAt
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

No schema approvals are pending. Before implementation, reconcile this approved schema with the approved ER diagram, architecture document and API contract. Define the Activity metadata key allowlist in the API contract. Reminder scheduling follows the closed U-08/U-09 decisions in Requirements v1.0 Addendum 2.
