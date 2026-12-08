# MarketPulse — API Contract (Parts A & B)

**Status:** Draft v1.1 · Parts A & B drafted · 7 December 2026  
**Scope:** Part A (conventions, authentication, and user management) and Part B (companies, contacts, leads, activities, public demo tracking, campaigns, tasks, notifications, dashboards/analytics, and Socket.IO). Pending supervisor approval items remain explicitly unresolved.  
**Sources of truth:** requirements-v1.0.md, database-schema.md, architecture.md, auth-matrix.md, and decisions confirmed 7 December 2026 (draft items awaiting supervisor approval are flagged inline).

Classification: **Approved** = confirmed decision or approved source requirement; **Recommendation** = proposed API detail; **Pending supervisor approval** = project-owner proposal awaiting supervisor confirmation; **Known limitation** = accepted v1 limitation; **Schema gap** = absent schema support accepted out of scope. No schema changes are authorized.

## A1. Endpoint path baseline

The original assessment reference table specifies POST /api/auth/register, POST /api/auth/login, and GET /api/users. These paths are retained. Additional paths below cover frozen requirements or are explicitly marked Recommendation.

## A2. API-wide conventions

### Base, media and timestamps
- **Approved:** Base path /api; JSON request/response bodies for CRM APIs.
- **Recommendation:** Require Content-Type and Accept application/json; unsupported media types return 415 UNSUPPORTED_MEDIA_TYPE.
- **Approved:** Serialize timestamps as ISO-8601 UTC strings. Persisted dates are BSON Dates; never serialize local-time strings.
- Public demo tracking is unauthenticated, uses exact-origin CORS, has no auth cookie, and is the only state-changing /api route excluded from the Origin/custom-header middleware.

### Success and error envelopes

**Recommendation — success**
```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```
Omit meta when inapplicable. List endpoints return data.items and meta.pagination.

**Recommendation — error**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": {
      "fieldErrors": {
        "email": ["Invalid email address."]
      }
    }
  }
}
```
Never return stack traces, raw database errors, secrets, password hashes or internal details.

### Error codes

| Code | Meaning |
|---|---|
| VALIDATION_ERROR | Well-formed JSON with invalid/missing field, enum or unknown key |
| AUTHENTICATION_REQUIRED | Missing, invalid or expired session; or invalid login credentials |
| ACCOUNT_NOT_ACTIVE | Correct credentials for Pending, Rejected or Disabled account |
| FORBIDDEN | Authenticated but role/scope denied |
| NOT_FOUND | Missing or out-of-scope resource |
| CONFLICT | Duplicate/invariant/state conflict |
| REPLACEMENT_REQUIRED | Required compatible replacement missing/incompatible |
| LAST_ADMIN | Attempt to demote, disable or delete the last Active Admin |
| SELF_DELETE_FORBIDDEN | Admin attempts own deletion |
| RATE_LIMITED | Public endpoint rate limit exceeded |
| IDEMPOTENCY_CONFLICT | Idempotency key reused with a different payload |
| CSRF_ORIGIN_REJECTED | Origin or required custom-header policy failed |
| INTERNAL_ERROR | Unexpected server failure |

### HTTP status usage

| Status | Use |
|---|---|
| 200 | Read/update/action; exact duplicate Activity retry returns original result with 200 |
| 201 | Resource created |
| 204 | Successful no-content action |
| 400 | Malformed JSON/request syntax |
| 401 | Missing/invalid session or invalid login credentials |
| 403 | Authenticated role/scope denial, inactive account after valid credentials, or CSRF_ORIGIN_REJECTED |
| 404 | Missing/out-of-scope resource |
| 409 | Business conflict, duplicate email, REPLACEMENT_REQUIRED, LAST_ADMIN, or IDEMPOTENCY_CONFLICT |
| 413 | Request body too large |
| 415 | Unsupported media type |
| 422 | Well-formed JSON with semantic validation errors |
| 429 | Rate limit exceeded |
| 500 | Unexpected server failure |

Malformed JSON is 400; validation errors for parsed requests are 422. CSRF failures are always 403 CSRF_ORIGIN_REJECTED, including logout.

### Validation, normalization and password policy
- Validate every request at the API boundary with explicit per-endpoint schemas and allowlists. Reject unknown keys. Never pass request objects/operators directly into MongoDB filters/updates.
- Never trust client-supplied role, status, creator, owner, assignee, score, campaign attribution or derived company size.
- Password policy: minimum 8 characters and maximum 72 UTF-8 bytes. Hash securely; persist only Users.passwordHash. Passwords are request-only and never returned.
- Email addresses are trimmed and lowercased before validation/storage/lookup. Users.email remains unique; duplicate registration returns 409 CONFLICT.
- Changing email requires currentPassword. No email verification step is used in v1.
- Field errors use error.details.fieldErrors keyed by request field, with arrays of safe messages.

### Pagination, sorting and filtering
- **Approved:** List endpoints accept 1-based page, pageSize, allowlisted sortBy, sortOrder, search and filters; enforce server maximum page size. Response pagination: { page, pageSize, totalItems, totalPages }.
- **Recommendation:** Defaults page=1, pageSize=20, maximum pageSize=100; sortOrder=asc|desc; search parameter q. Reject invalid numbers and unsupported sort fields.
- Users list filters role and status; allowlisted sort fields name, email, role, status and createdAt. Default includes every status and sorts newest first (createdAt descending).

### Cookie, CSRF and state-changing requests
- **Approved:** JWT in httpOnly cookie; one-hour sliding expiry. Attributes: HttpOnly, Secure on HTTPS, SameSite=Lax, Path=/, host-only where possible, one-hour Max-Age/expiry. Refresh expiry on authenticated activity; logout clears matching attributes.
- **Approved:** Origin/custom-header middleware applies to every state-changing /api route, including public register and login, and all authenticated POST/PUT/PATCH/DELETE routes. The sole exclusion is the public demo tracking endpoint. Require an allowed configured Origin and header X-Requested-With: XMLHttpRequest.
- **Approved:** CSRF rejection returns 403 CSRF_ORIGIN_REJECTED. Login/register have no auth cookie but still require the Origin/header check.
- Production CRM is same-origin; no cross-origin credentialed CRM CORS. Demo tracking uses separate exact-origin CORS, no cookie and public abuse controls.

### Public endpoint rate limits and proxy trust
- **Approved:** Login: 10 requests per 15 minutes per IP. Registration: 5 requests per hour per IP. Tracking: 60 requests per minute per IP and 30 requests per minute per visitorId.
- **Approved:** Configure Express proxy trust from TRUST_PROXY environment variable; do not hard-code trust-all behaviour. Rate-limit keys must use the correctly resolved client IP under this setting.
- **Approved:** Public tracking retains request/body-size limits, strict validation, exact-origin allowlist as browser control only, idempotency and monitoring. express-rate-limit is approved.
- **Recommendation:** Return 429 RATE_LIMITED with a safe retry message; avoid revealing limiter internals.

### Activity ingestion idempotency (rule for its later endpoint)
- **Approved:** Every Activity insert requires unique idempotencyKey; retries must not duplicate event history or score. Server derives points; each scored event type contributes once per company via atomic conditional Company update.
- **Approved:** Same key and same canonical payload returns the original result with 200. Same key and different payload returns 409 IDEMPOTENCY_CONFLICT.
- **Recommendation:** Require Idempotency-Key header and persist its value as Activities.idempotencyKey. Define canonical payload comparison in the Activity endpoint task spec.

## A3. Authentication and user endpoints

Persisted request fields come from Users schema. password, currentPassword, newPassword and replacementUserId (plus any proposed separate Sales Manager replacement input pending supervisor approval in §A3.13) are transport-only inputs, not persisted User fields. Role and status authorization is defined by auth-matrix.md.

### 1. Register
- **Approved path:** POST /api/auth/register (original assessment).
- **Allowed:** Public; no session.
- **Request:** name, email, password. Trim/lowercase email; enforce password policy. Ignore/reject client role, status, managerId, approvedBy and approvedAt.
- **Query:** None.
- **Success:** 201; data.user = { id, name, email, role: "Sales Representative", status: "Pending", createdAt }. Do not set auth cookie.
- **Errors:** 400 malformed JSON; 403 CSRF_ORIGIN_REJECTED; 409 CONFLICT for duplicate email; 422 VALIDATION_ERROR; 429 RATE_LIMITED.
- **Rules:** Always create Pending Sales Representative; no self-role assignment; securely hash password. database-schema.md §2.1; requirements-v1.0.md §1.1 and Addendum 1 U-01.
- **Side effects:** Create User only. No email verification or audit record in v1.

### 2. Login
- **Approved path:** POST /api/auth/login (original assessment).
- **Allowed:** Public; no session.
- **Request:** email, password. Trim/lowercase email before lookup.
- **Query:** None.
- **Success:** 200; data.user = { id, name, email, role, status }; set one-hour sliding JWT httpOnly cookie only for Active account.
- **Errors:** 400 malformed JSON; 401 AUTHENTICATION_REQUIRED for unknown email or wrong password using the same status and same generic message; 403 ACCOUNT_NOT_ACTIVE only after the password is verified correctly for a Pending/Rejected/Disabled account; 403 CSRF_ORIGIN_REJECTED; 422 VALIDATION_ERROR; 429 RATE_LIMITED.
- **Rules:** Verify credentials before checking/revealing account status. Never distinguish unknown email from wrong password. Only Active users authenticate. database-schema.md §2.1; architecture.md §4.
- **Side effects:** Set auth cookie and update Users.lastLoginAt on successful login. No lockout mechanism beyond IP rate limiting.

### 3. Logout
- **Recommendation path:** POST /api/auth/logout.
- **Allowed:** Active authenticated users, any role; Origin/custom-header middleware applies.
- **Request/query:** No body or query fields.
- **Success:** 204; clear JWT cookie using matching attributes.
- **Errors:** 401 AUTHENTICATION_REQUIRED where an authenticated session is required; 403 CSRF_ORIGIN_REJECTED.
- **Rules:** Clear host-only cookie with matching Path/SameSite/Secure attributes. Logout CSRF failures are 403, not 400. Logout may be idempotent if cookie absent once CSRF validation passes.
- **Side effects:** Clear cookie; no database mutation or notification.

### 4. Current user
- **Recommendation path:** GET /api/auth/me.
- **Allowed:** Active authenticated users, any role.
- **Request/query:** None.
- **Success:** 200; data.user = { id, name, email, role, status, managerId, createdAt, updatedAt }; omit passwordHash and unnecessary approval internals.
- **Errors:** 401 AUTHENTICATION_REQUIRED; 403 ACCOUNT_NOT_ACTIVE.
- **Rules:** Verify JWT and current Active status.
- **Side effects:** Refresh sliding cookie expiry; no notification.

### 5. Update own profile
- **Recommendation path:** PATCH /api/users/me.
- **Allowed:** Active authenticated users, any role.
- **Request:** name and/or email; at least one field. Email change additionally requires currentPassword. Never accept role/status/managerId/passwordHash/approvedBy/approvedAt.
- **Query:** None.
- **Success:** 200; data.user with updated profile fields.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 409 CONFLICT for duplicate Users.email; 422 VALIDATION_ERROR.
- **Rules:** Normalize email trim/lowercase and validate unique email index. No verification step for email changes. database-schema.md §2.1.
- **Side effects:** Update updatedAt; no notification or audit history in v1.

### 6. Change password
- **Recommendation path:** PATCH /api/auth/password.
- **Allowed:** Active authenticated users, any role.
- **Request:** currentPassword, newPassword (transport-only); newPassword must meet 8-character minimum and 72-byte maximum.
- **Query:** None.
- **Success:** 204.
- **Errors:** 401 for wrong current password/session; 403 CSRF_ORIGIN_REJECTED; 422 VALIDATION_ERROR for password policy failure.
- **Rules:** Securely hash new password; never return hashes. No email verification. No session revocation after password change is an accepted v1 limitation.
- **Side effects:** Update passwordHash and updatedAt. Do not claim other JWT sessions are revoked.

### 7. Admin user list
- **Approved path:** GET /api/users (original assessment).
- **Allowed:** Admin only.
- **Request:** None.
- **Query:** page, pageSize, sortBy, sortOrder, q, role, status.
- **Success:** 200; data.items[] safe User fields; meta.pagination per A2. Includes Pending, Active, Rejected and Disabled by default; newest first (createdAt descending).
- **Errors:** 401; 403; 422 VALIDATION_ERROR.
- **Rules:** Filter/sort allowlists; never return passwordHash. database-schema.md §2.1; auth-matrix.md §§2–4.
- **Side effects:** Read only.

### 8. Approve user
- **Recommendation path:** POST /api/users/:id/approve.
- **Allowed:** Admin only.
- **Request:** role (required Users.role enum); managerId (required for Sales Representative, absent for other roles). Do not accept status; service sets Active.
- **Query:** None.
- **Success:** 200; data.user with status Active, assigned role and managerId as applicable.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404 NOT_FOUND; 409 CONFLICT for invalid state/manager; 422 VALIDATION_ERROR.
- **Rules:** Only Admin approves and assigns role; Sales Representative requires exactly one Active Sales Manager managerId. requirements-v1.0.md §1.1/Addendum 1 U-01; database-schema.md §2.1.
- **Side effects:** Set status=Active, role, managerId when applicable, approvedBy, approvedAt and updatedAt. No audit history in v1.

### 9. Reject user
- **Recommendation path:** POST /api/users/:id/reject.
- **Allowed:** Admin only.
- **Request/query:** No body/query fields.
- **Success:** 200; data.user with status Rejected.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404; 409 if target is not Pending; 422.
- **Rules:** Rejection is allowed only for Pending users. Rejected accounts cannot authenticate. database-schema.md §2.1.
- **Side effects:** Set status Rejected and updatedAt; no notification or audit history in v1.

### 10. Change role
- **Recommendation path:** PATCH /api/users/:id/role.
- **Allowed:** Admin only.
- **Request:** role (Users.role enum); replacementUserId required when target has dependent records or direct reports. replacementUserId is a transport-only command input.
- **Query:** None.
- **Success:** 200; data.user with updated role and reassignment counts.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404; 409 REPLACEMENT_REQUIRED if dependent records/direct reports exist and a compatible Active replacement is missing; 409 LAST_ADMIN if this would demote the last Active Admin; 409 CONFLICT for invalid reassignment/manager relationship; 422.
- **Rules:** Apply the same role compatibility matrix and transactional reassignment as deletion. Compatibility: Sales Representative → Sales Representative or Sales Manager; Sales Manager → Sales Manager or Admin; Marketing Manager → Marketing Manager or Admin; Admin → Admin. Do not demote the last Active Admin. If the target has direct reports, their managerId must be reassigned to an Active Sales Manager; an Admin replacement cannot satisfy managerId because schema requires the manager to be a Sales Manager. database-schema.md §§2.1, 3.1; requirements-v1.0.md §1.1/Addendum 1 U-02.
- **Side effects:** Reassign dependent records/direct reports and update role atomically; no partial change. No audit history in v1.

### 11. Set managerId
- **Recommendation path:** PATCH /api/users/:id/manager.
- **Allowed:** Admin only.
- **Request:** managerId (ObjectId of Active Sales Manager; required for Sales Representative). No other fields.
- **Query:** None.
- **Success:** 200; data.user with updated managerId.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404; 409 if target is not Sales Representative or manager is not Active Sales Manager; 422.
- **Rules:** One manager per Sales Rep; manager must be Active Sales Manager. database-schema.md §2.1 and §3.
- **Side effects:** Update managerId and updatedAt; team scoping/notification routing changes. No audit history in v1.

### 12. Disable user
- **Recommendation path:** PATCH /api/users/:id/status.
- **Allowed:** Admin only.
- **Request:** status = Disabled only; replacementUserId required when target has dependent records or direct reports. replacementUserId is transport-only.
- **Query:** None.
- **Success:** 200; data.user with status Disabled and reassignment counts.
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404; 409 REPLACEMENT_REQUIRED when dependent records/direct reports exist and compatible Active replacement missing; 409 LAST_ADMIN if this would disable the last Active Admin; 409 CONFLICT if reassignment fails; 422.
- **Rules:** Apply the same role compatibility matrix and transactional reassignment as deletion. Do not disable the last Active Admin. If direct reports exist, their managerId replacement must be an Active Sales Manager. Disabled users cannot authenticate or use protected APIs/sockets.
- **Side effects:** Reassign dependent records/direct reports, set status/updatedAt atomically, invalidate access and disconnect sockets. No audit history in v1.

### 13. Delete user with replacement
- **Approved baseline behaviour; recommendation path:** DELETE /api/users/:id.
- **Allowed (Approved):** Admin only.
- **Request:** `replacementUserId` (transport-only selected compatible Active replacement User ID).
  - **Proposal (pending supervisor approval):** When deleting a `Sales Manager` requires reassigning direct reports (`Users.managerId`) or records that cannot be assigned to an `Admin` (`Companies.ownerId`, `Leads.assignedTo` per schema §§2.2, 2.4), accept a separate replacement input for an eligible Active `Sales Manager`. Exact API input field name(s), trigger conditions, and routing behavior remain pending supervisor approval; the U-02 general replacement compatibility rule (`Sales Manager` → `Sales Manager` or `Admin`) is unchanged.
- **Query:** None.
- **Success:** 200; `data = { deletedUserId, replacementUserId, reassignedCounts }` (final response fields for any approved separate `Sales Manager` replacement input remain pending supervisor approval).
- **Errors:** 401; 403; 403 CSRF_ORIGIN_REJECTED; 404; 409 REPLACEMENT_REQUIRED; 409 LAST_ADMIN; 409 SELF_DELETE_FORBIDDEN; 409 CONFLICT if reassignment fails; 422.
- **Approved baseline rules (requirements-v1.0.md §1.1, Addendum 1 U-02; database-schema.md §§2.1, 2.2, 2.4, 2.8, 3.1):** Admin manually selects an Active compatible replacement using the U-02 compatibility matrix (`Sales Representative` → `Sales Representative` or `Sales Manager`; `Sales Manager` → `Sales Manager` or `Admin`; `Marketing Manager` → `Marketing Manager` or `Admin`; `Admin` → another `Admin`). All assigned records requiring reassignment must be reassigned transactionally before user deletion proceeds (schema §2.8/§3 explicitly specifies user-deletion reassignment for `Tasks.assignedTo`; schema §2.1 requires an Active `Sales Manager` for `Users.managerId`, and §§2.2, 2.4 restrict `Companies.ownerId` and `Leads.assignedTo` to an Active `Sales Representative` or `Sales Manager`). Block self-deletion (`SELF_DELETE_FORBIDDEN`), deletion of the last Active Admin (`LAST_ADMIN`), and deletion when no eligible replacement exists (`REPLACEMENT_REQUIRED`).
- **Proposed reassignment & cleanup rules (pending supervisor approval):**
  1. `Companies.ownerId` — reassign owned companies to an eligible replacement (schema §2.2 excludes `Admin`).
  2. `Leads.assignedTo` — reassign assigned leads to an eligible replacement (schema §2.4 excludes `Admin`).
  3. `Tasks.assignedTo` — reassign assigned tasks to an eligible replacement (exact routing when both `replacementUserId` and a separate `Sales Manager` replacement are provided is pending confirmation).
  4. `Users.managerId` — when deleting a `Sales Manager`, reassign each direct-report Sales Representative to an eligible Active `Sales Manager` (`Admin` is invalid for `managerId` per schema §2.1).
  5. Historical actor references — preserve `Leads.createdBy`, `Tasks.createdBy`, and `Campaigns.createdBy` rather than reassigning them.
  6. **Unresolved historical-reference fields (pending confirmation):** Exact user-deletion handling of `Companies.archivedBy`, `Users.approvedBy`, and `Leads.notes[].authorId` is explicitly unresolved and awaits supervisor confirmation.
  7. **Notification cleanup (pending supervisor approval):** Delete all `Notifications` whose `recipientId` is the deleted user in the same transaction rather than transferring the user's private inbox to the replacement; notifications addressed to other users remain unchanged. (Neither `requirements-v1.0.md` nor `database-schema.md` §§2.9, 3.1 currently specifies this deletion.)
- **Known limitation:** No durable audit history records the deleted user, replacement, actor or reassignment details in v1.

### 14. Preview dependent records (optional)
- **Recommendation path:** GET /api/users/:id/dependents.
- **Allowed:** Admin only.
- **Request/query:** None.
- **Success:** 200; data.counts by dependent field: companies.ownerId, leads.assignedTo, tasks.assignedTo, and users.managerId (direct reports). Return counts only; do not expose dependent record contents.
- **Errors:** 401; 403; 404; 422.
- **Rules:** Read-only preview to help Admin choose replacementUserId. Counts are advisory; mutation endpoints must re-check dependencies transactionally at execution time.
- **Side effects:** None.

## A4. Cross-cutting side effects and accepted v1 limitations

- **Approved:** Persisted Notifications cover specified business events; Socket.IO provides real-time delivery. Notification reads are recipient-only for every role.
- **Known limitation — audit:** No AuditLog collection or immutable user-administration event history. approvedBy/approvedAt capture approval only; updatedAt does not preserve prior values. No schema change in v1.
- **Known limitation — email verification:** No email verification state/token or verification workflow. Email changes require currentPassword and take effect without verification.
- **Known limitation — login lockout:** No durable login-attempt/lockout fields or account lockout. IP rate limits are the only login abuse control.
- **Known limitation — session revocation:** No session registry/token-version field; changing password does not revoke other already-issued JWT sessions. Account status is still checked for protected requests and sockets.
- **Recommendation:** Keep operational/security logs free of passwords, tokens and other secrets. Durable audit history is out of scope for v1.

## A5. Consolidated recommendations

1. Use A2 success/error envelopes, stable error codes, pagination defaults 1/20 and maximum pageSize 100.
2. Keep additional endpoint paths in A3 as recommendations unless an original assessment path exists.
3. Use Idempotency-Key for Activity ingestion; exact retries return original result with 200, payload mismatch returns 409.
4. Optional GET /api/users/:id/dependents previews reassignment counts; execution must re-check dependencies.
5. Use 409 for business invariant conflicts and 422 for parsed semantic validation errors.

## A6. Schema gaps accepted out of scope for v1

These are accepted known limitations, not open design questions. No schema change is requested or implied.

1. No audit log/history collection for user-management actions, actor, replacement or reassignment details.
2. replacementUserId is an API command input, not a Users field; schema does not persist replacement selection or reassignment outcome.
3. No session registry/token-version field to revoke other JWTs after password change; other issued sessions remain valid until expiry unless account status blocks access.
4. No email-verification state/token fields; email change has no verification step.
5. No durable login-attempt/lockout fields; IP rate limiting only.

## A7. Part A decision status (resolved items and pending supervisor approval)

### Resolved Part A items
1. **Rate limits/proxy:** login 10/15 min/IP; register 5/hour/IP; tracking 60/min/IP and 30/min/visitorId; TRUST_PROXY environment variable controls Express proxy trust.
2. **CSRF header/scope:** X-Requested-With: XMLHttpRequest; Origin/custom-header middleware covers every state-changing /api route including register/login, excluding only public tracking.
3. **Validation statuses:** malformed JSON 400; parsed validation errors 422.
4. **Activity retries:** same idempotency key and same payload returns original result with 200; different payload returns 409 IDEMPOTENCY_CONFLICT.
5. **lastLoginAt:** updated on successful login.
6. **Email changes:** currentPassword required; no verification step.
7. **Password changes:** no session revocation after password change; accepted v1 limitation. Password policy is 8 characters minimum and 72 bytes maximum.
8. **Admin user list:** all statuses included by default, newest first.
9. **Rejection:** only Pending users may be rejected.
10. **Last Admin:** last Active Admin cannot be demoted, disabled or deleted.
11. **Notifications/audit:** user-management notification/audit events are not required in v1; notifications remain recipient-private. Audit history is an accepted schema limitation. (Deleted-user inbox cleanup on user deletion remains pending confirmation below.)
12. **Authorization:** confirmed role, scope, and notification-privacy rules follow auth-matrix.md; Sales Representative Contact permissions remain pending supervisor approval (`auth-matrix.md` §§2, 5).

### Open Part A items pending supervisor approval
1. **Separate Sales Manager replacement input (§A3.13; also affects §§A3.10, A3.12 where they defer to deletion reassignment rules):** Proposal to use a separate replacement input for an eligible Active `Sales Manager` when deleting a `Sales Manager` requires reassigning direct reports (`Users.managerId`) or schema-restricted records (`Companies.ownerId`, `Leads.assignedTo`). Exact input field names, conditions, response fields, and routing remain unapproved; the U-02 compatibility rule is not altered.
2. **User-deletion reassignment field list and notification cleanup (§A3.13):** Proposed direction to reassign `Companies.ownerId`, `Leads.assignedTo`, `Tasks.assignedTo`, and direct-report `Users.managerId`, preserve `Leads.createdBy`, `Tasks.createdBy`, and `Campaigns.createdBy`, and transactionally delete `Notifications` for the deleted user's `recipientId` awaits supervisor approval.
3. **Unresolved historical-reference fields (§A3.13):** Exact deletion-time treatment of `Companies.archivedBy`, `Users.approvedBy`, and `Leads.notes[].authorId` is pending confirmation.
4. **Sales Representative Contact permissions (`auth-matrix.md` §§2, 5):** Proposed direction (read/create/update Contacts within owned companies; delete denied) is a Recommendation pending supervisor approval.

*(Remaining resource contracts, the Activity metadata key allowlist, public tracking, dashboards/analytics, and Socket.IO contracts follow in Part B below; unresolved Part B cross-document items are consolidated in §B11.)*

---

## Part B — Resource Endpoints, Public Tracking, Analytics, and Socket.IO

## B0. Part B cross-cutting conventions (supplementing A2)

- **ObjectId validation (Approved security constraint):** Validate every MongoDB ObjectId in route `:id` params, query parameters, and request bodies before querying MongoDB; invalid ObjectId format returns `422 VALIDATION_ERROR`.
- **Missing vs out-of-scope vs role-denied responses (Recommendation per A2):** Return `403 FORBIDDEN` when the authenticated user's role is never permitted to perform the operation (or requests an unauthorized flag such as `archived=true` for Companies). Return `404 NOT_FOUND` when a specific resource ID does not exist, belongs to an archived company (outside authorized Company restore/archived views), or falls outside the caller's Own/Team data scope so existence is not leaked across owners or teams.
- **Currency & decimal fields (Recommendation):** `Companies.annualRevenue` (INR rupees, non-negative) and `Leads.estimatedValue` (non-negative) are persisted as BSON `Decimal128` (`database-schema.md` §§2.2, 2.4). Accept non-negative decimal strings or finite non-negative numbers in requests; serialize them as normalized decimal strings (e.g., `"1500000.00"`) in JSON responses to avoid binary floating-point rounding drift.
- **Archived-company visibility (Approved):** Active companies have `archivedAt: null`. Queries for Contacts, Leads, Tasks, and company-linked Activities MUST exclude records whose parent Company is archived (`archivedAt != null`). Create/update/delete operations against archived companies or their child records return `404 NOT_FOUND` (or `409 CONFLICT` on direct restore/state mismatch as specified below).
- **Timezone & calendar dates (Approved — U-08/U-09):** All calendar-date comparisons (Campaign inclusive `[startAt, endAt]` windows, Task derived `Overdue` status, and reminder window checks) evaluate in `APP_TIMEZONE` (default `Asia/Kolkata`), while HTTP JSON timestamps serialize as ISO-8601 UTC strings.
- **Server-controlled fields (Approved — architecture.md §3):** Reject unknown keys (`422 VALIDATION_ERROR`) on every request. Never trust client-supplied `createdBy`, `intentScore`, `intentBreakdown`, `companySize`, `campaignId` (attribution), `archivedAt`, `archivedBy`, `purgeEligibleAt`, `targetReachedAt`, `purgedEnquiryCount`, `purgedConversionCount`, `scorePoints`, `scoreApplied`, `convertedAt`, `completedAt`, `readAt`, or `dedupeKey`.

---

## B1. Companies

Schema reference: `database-schema.md` §2.2. Authorization reference: `auth-matrix.md` §§1–2.

### 1. List companies
- **HTTP method and route:** `GET /api/companies` *(Recommendation path)*
- **Authentication:** Required (Active user session via JWT httpOnly cookie).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager`.
- **Data scope and ownership rules:**
  - `Admin`: Global (`G`) across active companies (or archived companies when `archived=true`).
  - `Sales Manager`: Team + unassigned pool (`T+P`: companies owned by direct reports `Users.managerId = currentUser._id` OR `ownerId` absent/null). *(Cross-check note in §B11: `auth-matrix.md` §1 does not explicitly mention `ownerId = managerId` self-owned companies; clarify before assuming self-owned access.)*
  - `Sales Representative`: Own (`O`: `ownerId = currentUser._id`, active only).
  - `Marketing Manager`: Read across all active companies (`R`, including `intentScore`, `intentTier`, and `intentBreakdown`; active only).
- **Request parameters and body:**
  - Query: `page` (default 1), `pageSize` (default 20, max 100), `sortBy` (`name`, `intentScore`, `annualRevenue`, `createdAt`, `updatedAt`), `sortOrder` (`asc`|`desc`, default `desc`), `q` (search `name`/`domain`/`location`), `industry`, `location`, `companySize` (`Small`|`Medium`|`Large`), `accountStatus` (`Prospect`|`Customer`|`Inactive`), `minIntentScore` (0–80), `maxIntentScore` (0–80), `intentTier` (`Low`|`Medium`|`High`), `ownerId` (Admin/Sales Manager within scope), `unassigned` (`true`|`false`, Admin/Sales Manager only), `archived` (`true`|`false`, default `false`; `true` allowed for `Admin` and `Sales Manager` only).
  - Body: None.
- **Validation rules:** Strict query allowlist; validate `page`/`pageSize` bounds, numeric `0–80` intent bounds (`minIntentScore <= maxIntentScore`), valid enums for `industry`/`companySize`/`accountStatus`/`intentTier`, valid `ownerId` ObjectId. Return `403 FORBIDDEN` if `Sales Representative` or `Marketing Manager` passes `archived=true`, or if `Sales Representative` queries `unassigned=true` or another `ownerId`.
- **Success response:** `200`; `{ success: true, data: { items: [CompanyDTO] }, meta: { pagination } }`. Each `CompanyDTO` includes `_id`/`id`, `name`, `domain`, `industry`, `website`, `ownerId`, `location`, `employeeCount`, `annualRevenue`, `companySize`, `accountStatus`, `intentScore`, `intentTier` (derived: `Low` 0–39, `Medium` 40–69, `High` 70–80), `intentBreakdown`, `archivedAt`, `purgeEligibleAt` (when archived), `createdAt`, `updatedAt`.
- **Error responses:** `401 AUTHENTICATION_REQUIRED`; `403 ACCOUNT_NOT_ACTIVE` / `403 FORBIDDEN`; `422 VALIDATION_ERROR`.
- **Business rules:** `intentTier` is derived on read from `intentScore` (max 80; never stored). Default excludes archived companies (`archivedAt: null`).
- **Database operations:** Query `Companies` using role-scoped filter + partial active indexes (`ownerId`, firmographic filter, `intentScore`, `annualRevenue`, `name`); count total matching documents.
- **Transactional:** No (read-only).
- **Security & idempotency:** Escape regex/text search input; never accept MongoDB operators in query values; idempotent read.

### 2. Create company
- **HTTP method and route:** `POST /api/companies` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:**
  - `Admin`: May set `ownerId` to any Active `Sales Representative` or `Sales Manager`, or omit/`null` (ownerless).
  - `Sales Manager`: May set `ownerId` to an Active `Sales Representative` in their team (or omit/`null` for pool; assigning to self pending §B11 clarification).
  - `Sales Representative`: Server forces `ownerId = currentUser._id`; rejecting client-supplied different `ownerId` (`403 FORBIDDEN` or `422 VALIDATION_ERROR`).
- **Request parameters and body:**
  - Body: `name` (required, trimmed non-empty, max 200), `domain` (optional string, normalized lowercase hostname), `industry` (optional enum), `website` (optional HTTP/HTTPS URL), `ownerId` (optional/scoped ObjectId or null), `location` (optional string), `employeeCount` (optional positive integer), `annualRevenue` (optional non-negative decimal), `accountStatus` (optional `Prospect`|`Customer`|`Inactive`, default `Prospect`).
- **Validation rules:** Reject unknown keys and reject client-supplied `companySize`, `intentScore`, `intentBreakdown`, `archivedAt`, `archivedBy`, `purgeEligibleAt`. Validate `industry` against the 18-value fixed enum (`database-schema.md` §2.2), HTTP(S) URL format for `website`, hostname normalization for `domain`, positive integer for `employeeCount`.
- **Success response:** `201`; `{ success: true, data: { company: CompanyDTO } }`.
- **Error responses:** `400`; `401`; `403 FORBIDDEN` / `403 ACCOUNT_NOT_ACTIVE` / `403 CSRF_ORIGIN_REJECTED`; `409 CONFLICT` (invalid/inactive/ineligible `ownerId`); `422 VALIDATION_ERROR`.
- **Business rules:** Server derives and stores `companySize` from `employeeCount` (`<50` = `Small`, `50–249` = `Medium`, `>=250` = `Large`; absent if `employeeCount` absent). Initializes `intentScore = 0` and zeroed `intentBreakdown`.
- **Database operations:** Validate `ownerId` in `Users` (`status: 'Active'`, `role` in `['Sales Representative', 'Sales Manager']`); insert into `Companies`; synchronously evaluate active `Campaigns` matching `audienceCriteria` and insert `CampaignAccounts` (`joinedAt = now`, `companyNameSnapshot = company.name`, `leftAt = null`) per `architecture.md` §7.
- **Transactional:** Recommended when creating company + initial `CampaignAccounts` entries (or transactional company insert + idempotent audience recomputation service per `architecture.md` §§7–8).
- **Security & idempotency:** CSRF Origin + `X-Requested-With` required; not idempotent (non-unique company `name`/`domain` allowed).

### 3. Get company detail
- **HTTP method and route:** `GET /api/companies/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager`.
- **Data scope and ownership rules:**
  - `Admin`: Any company (`G`; optional `?includeArchived=true` to inspect archived company).
  - `Sales Manager`: `T+P` (active companies, or archived companies within `T+P` only when `?includeArchived=true`).
  - `Sales Representative`: `O` (`ownerId = currentUser._id`, active only).
  - `Marketing Manager`: `R` (all active companies, including `intentScore`, `intentTier`, `intentBreakdown`; never archived).
- **Request parameters and body:** Path `:id` (Company ObjectId); optional query `includeArchived` (`true`|`false`, default `false`, Admin/Sales Manager only).
- **Validation rules:** Validate ObjectId `:id`; return `403 FORBIDDEN` if Sales Rep or Marketing Manager passes `includeArchived=true`.
- **Success response:** `200`; `{ success: true, data: { company: CompanyDTO } }`.
- **Error responses:** `401`; `403`; `404 NOT_FOUND` (missing, archived when excluded, or out of scope); `422`.
- **Business rules:** Derived `intentTier` returned on read; Marketing Manager sees company details and intent breakdown only (no leads/tasks/activities embedded).
- **Database operations:** Find company by `_id` with scope and `archivedAt` constraints.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read; out-of-scope returns `404`.

### 4. Update company
- **HTTP method and route:** `PATCH /api/companies/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:**
  - `Admin`: `G` (active companies only).
  - `Sales Manager`: `T+P` (active companies only).
  - `Sales Representative`: `O` (`ownerId = currentUser._id`, active companies only).
- **Request parameters and body:** Path `:id`. Body (at least one allowed field): `name`, `domain`, `industry`, `website`, `location`, `employeeCount` (nullable to clear), `annualRevenue`, `accountStatus`.
- **Validation rules:** Reject `ownerId` (use dedicated ownership assignment endpoint #5), `companySize`, `intentScore`, `intentBreakdown`, `archivedAt`, `archivedBy`, `purgeEligibleAt`, and unknown keys (`422 VALIDATION_ERROR`). Reject updates on archived companies (`404 NOT_FOUND` / `409 CONFLICT` if already archived).
- **Success response:** `200`; `{ success: true, data: { company: CompanyDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `409 CONFLICT`; `422`.
- **Business rules:** Recompute `companySize` whenever `employeeCount` changes (unset `companySize` if `employeeCount` cleared). If `industry`, `location`, or `companySize` changes, synchronously recompute dynamic `CampaignAccounts` membership across active campaigns (`architecture.md` §7). *(Pending clarification in §B11: refresh policy for `CampaignAccounts.companyNameSnapshot` when `Company.name` changes while active.)*
- **Database operations:** Update `Companies`; recompute affected active `Campaigns` and update/insert `CampaignAccounts` (`leftAt` / `joinedAt`).
- **Transactional:** Recommended when updating audience-relevant fields + `CampaignAccounts` (`architecture.md` §§7–8).
- **Security & idempotency:** CSRF required; idempotent for identical field values.

### 5. Assign or unassign company owner
- **HTTP method and route:** `PATCH /api/companies/:id/owner` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`. (`Sales Representative`, `Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2 "Assign company owner").
- **Data scope and ownership rules:**
  - `Admin`: `G` (active companies; may set `ownerId` to any Active `Sales Representative` or `Sales Manager`, or `null` to move to unassigned pool).
  - `Sales Manager`: `T+P` (active companies in manager's team or unassigned pool; may set `ownerId` to an Active `Sales Representative` in their team — assigning to self pending §B11 clarification — or `null` to unassign).
- **Request parameters and body:** Path `:id`. Body: `{ ownerId: ObjectId | null }`.
- **Validation rules:** Validate Company ObjectId and `ownerId` (ObjectId or `null`); verify target `ownerId` user is `Active` and has role `Sales Representative` or `Sales Manager` (and within Manager's team when caller is Sales Manager).
- **Success response:** `200`; `{ success: true, data: { company: CompanyDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `409 CONFLICT` (archived company or ineligible/inactive target owner); `422`.
- **Business rules:** Server enforces allowed owner roles (`database-schema.md` §2.2, `auth-matrix.md` §4). Note: assigning company owner does not automatically rewrite existing `Leads.assignedTo` unless explicitly handled separately.
- **Database operations:** Verify active `Company`; verify `Users` target; update `Companies.ownerId` and `updatedAt`.
- **Transactional:** No (single atomic document update).
- **Security & idempotency:** CSRF required; idempotent when assigning the same `ownerId`.

### 6. Archive company (soft delete)
- **HTTP method and route:** `DELETE /api/companies/:id` *(Recommendation path; implements `requirements-v1.0.md` §1.2 "Company deletion is an archive operation first")*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`. (`Sales Representative`, `Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2).
- **Data scope and ownership rules:** `Admin`: `G` (active companies); `Sales Manager`: `T+P` (active companies).
- **Request parameters and body:** Path `:id`. Body/query: None.
- **Validation rules:** Validate ObjectId; reject if already archived (`409 CONFLICT`) or out of scope (`404 NOT_FOUND`).
- **Success response:** `200`; `{ success: true, data: { companyId, archivedAt, archivedBy, purgeEligibleAt } }` (or `204`; returning archive metadata `200` aids UI confirmation).
- **Error responses:** `401`; `403`; `404`; `409 CONFLICT` (already archived); `422`.
- **Business rules:** Sets `archivedAt = now`, `archivedBy = currentUser._id`, `purgeEligibleAt = archivedAt + 30 days`. Hides the company and its associated Contacts, Leads, Tasks, and Activities from all normal CRM queries (`database-schema.md` §3.1). Closes all active `CampaignAccounts` rows (`leftAt = now`) while retaining historical membership rows. Does **not** permanently purge data (permanent purge is optional, last-priority scheduled work after 30-day retention per `requirements-v1.0.md` §1.2).
- **Database operations:** Update `Companies` (`archivedAt`, `archivedBy`, `purgeEligibleAt`); update `CampaignAccounts` (`{ companyId, leftAt: null }` → `{ $set: { leftAt: now } }`).
- **Transactional:** **Yes (Required)** — multi-document MongoDB transaction across `Companies` and `CampaignAccounts` (`architecture.md` §8).
- **Security & idempotency:** CSRF required; repeat archive call returns `409 CONFLICT` (already archived).

### 7. Restore archived company
- **HTTP method and route:** `POST /api/companies/:id/restore` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`. (`Sales Representative`, `Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** `Admin`: `G` (archived companies); `Sales Manager`: `T+P` (archived companies whose `ownerId` is direct report or unassigned).
- **Request parameters and body:** Path `:id`. Body/query: None.
- **Validation rules:** Validate ObjectId; company must exist, be archived (`archivedAt != null`), and `now <= purgeEligibleAt` (within 30-day retention window).
- **Success response:** `200`; `{ success: true, data: { company: CompanyDTO } }`.
- **Error responses:** `401`; `403`; `404`; `409 CONFLICT` (not archived, or 30-day retention window expired); `422`.
- **Business rules:** Clears `archivedAt = null`, `archivedBy = null`, `purgeEligibleAt = null`; restores visibility of associated Contacts, Leads, Tasks, and Activities. Recomputes active dynamic campaign audiences (`CampaignAccounts` creates a new membership row with `joinedAt = now` for matching active campaigns, preserving prior closed membership rows).
- **Database operations:** Update `Companies` clearing archive fields; synchronously evaluate matching active `Campaigns` and insert new `CampaignAccounts` active rows.
- **Transactional:** **Yes (Required)** — multi-document transaction across `Companies` and `CampaignAccounts` (`architecture.md` §8).
- **Security & idempotency:** CSRF required; restoring an active company returns `409 CONFLICT`.

---

## B2. Contacts

Schema reference: `database-schema.md` §2.3. Authorization reference: `auth-matrix.md` §§1–2, 5.

> **Pending supervisor approval dependency (`auth-matrix.md` §§2, 5):** Sales Representative Contact permissions (`O: read/create/update within owned companies; deletion denied`) are a **Recommendation** awaiting supervisor confirmation because `requirements-v1.0.md` §1.3 does not explicitly define role-level Contact permissions.

### 1. List contacts
- **HTTP method and route:** `GET /api/contacts` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative` *(pending supervisor approval)*, `Marketing Manager`.
- **Data scope and ownership rules:**
  - Only contacts belonging to **active** companies (`Company.archivedAt: null`).
  - `Admin`: `G`.
  - `Sales Manager`: `T+P` (contacts of companies in manager's team or unassigned pool).
  - `Sales Representative` *(Pending supervisor approval)*: `O` (contacts of companies where `company.ownerId = currentUser._id`).
  - `Marketing Manager`: `R` (all contacts of active companies, including related company intent summary/breakdown).
- **Request parameters and body:**
  - Query: `page`, `pageSize` (default 20, max 100), `sortBy` (`firstName`, `lastName`, `email`, `createdAt`, `updatedAt`), `sortOrder` (`asc`|`desc`), `q` (search `firstName`/`lastName`/`email`/`jobTitle`), `companyId` (optional Company ObjectId filter).
- **Validation rules:** Validate pagination/sort allowlists and optional `companyId` ObjectId; return `404 NOT_FOUND` if filtered `companyId` is archived or out of scope.
- **Success response:** `200`; `{ success: true, data: { items: [ContactDTO] }, meta: { pagination } }`. For `Marketing Manager`, include `companyIntent: { companyId, name, intentScore, intentTier, intentBreakdown }` (`auth-matrix.md` §2).
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Contacts of archived companies are hidden. `email` is non-unique across Contacts (`database-schema.md` §2.3).
- **Database operations:** Resolve accessible active `Companies` by scope (`archivedAt: null`) and query `Contacts` using `{ companyId: 1, lastName: 1, firstName: 1 }` or `{ email: 1 }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read; never disclose contacts of archived/out-of-scope companies.

### 2. Create contact
- **HTTP method and route:** `POST /api/contacts` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative` *(pending supervisor approval)*. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Target `companyId` must be active (`archivedAt: null`) and within caller's scope (`Admin`: G; `Sales Manager`: T+P; `Sales Representative`: owned company `company.ownerId = currentUser._id` — *pending supervisor approval*).
- **Request parameters and body:**
  - Body: `companyId` (required ObjectId), `firstName` (required, trim, non-empty, max 100), `lastName` (optional, max 100), `email` (optional, valid email, trim/lowercase), `phone` (optional, normalized international format), `jobTitle` (optional, max 120).
- **Validation rules:** Reject unknown keys and reject client-supplied `visitorId` on CRM create (`visitorId` is reserved for demo-website visitor identity flow; mark immutability as **Recommendation**). Validate email format and international phone format without assuming a single country code.
- **Success response:** `201`; `{ success: true, data: { contact: ContactDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404 NOT_FOUND` (company missing, archived, or out of scope); `422 VALIDATION_ERROR`.
- **Business rules:** Reject creating a contact against an archived company (`database-schema.md` §2.3). Email is non-unique.
- **Database operations:** Verify active in-scope `Company` in `Companies`; insert into `Contacts`.
- **Transactional:** No (single document insert after parent check).
- **Security & idempotency:** CSRF required; non-unique email allows distinct contacts when valid.

### 3. Get contact detail
- **HTTP method and route:** `GET /api/contacts/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative` *(pending supervisor approval)*, `Marketing Manager`.
- **Data scope and ownership rules:** Parent company must be active (`archivedAt: null`) and within caller's role scope (`Admin`: G; `Sales Manager`: T+P; `Sales Rep`: O [pending approval]; `Marketing Manager`: R, including related company intent breakdown).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { contact: ContactDTO } }` (with related company intent summary/breakdown for `Marketing Manager`).
- **Error responses:** `401`; `403`; `404 NOT_FOUND` (missing, parent company archived, or out of scope); `422`.
- **Business rules:** Archived parent company hides the contact.
- **Database operations:** Fetch `Contacts` by `_id` + parent `Companies` active/scope check.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 4. Update contact
- **HTTP method and route:** `PATCH /api/contacts/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative` *(pending supervisor approval)*. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company must be active (`archivedAt: null`) and within caller's scope (`G`, `T+P`, or `O` [pending approval]).
- **Request parameters and body:** Path `:id`. Body (at least one allowed field): `firstName`, `lastName`, `email`, `phone`, `jobTitle`.
- **Validation rules:** Reject `companyId` changes (immutable after creation to preserve `Lead.contactId` same-company integrity — **Recommendation**), reject `visitorId` changes, reject unknown keys (`422`).
- **Success response:** `200`; `{ success: true, data: { contact: ContactDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `422`.
- **Business rules:** Normalize `email` lowercase; reject update when parent company is archived (`database-schema.md` §2.3).
- **Database operations:** Verify contact + active in-scope parent `Company`; update `Contacts`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required; idempotent for identical values.

### 5. Delete contact (with lead reassignment)
- **HTTP method and route:** `DELETE /api/contacts/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`. (`Marketing Manager`: `403 FORBIDDEN`; `Sales Representative`: **`403 FORBIDDEN` under Recommendation pending supervisor approval** in `auth-matrix.md` §§2, 5).
- **Data scope and ownership rules:** Parent company must be active (`archivedAt: null`) and within `Admin` (`G`) or `Sales Manager` (`T+P`) scope.
- **Request parameters and body:** Path `:id`. Optional Body: `{ replacementContactId?: ObjectId }` (required whenever any `Leads` document references `contactId = :id`).
- **Validation rules:** Validate ObjectId `:id` and optional `replacementContactId`; `replacementContactId` must differ from `:id` and belong to the **same `companyId`** (`replacement.companyId === contact.companyId`).
- **Success response:** `200`; `{ success: true, data: { deletedContactId, replacementContactId: replacementContactId || null, reassignedLeadCount } }`.
- **Error responses:** `400`; `401`; `403 FORBIDDEN` (Sales Rep/Marketing Manager); `404 NOT_FOUND`; `409 REPLACEMENT_REQUIRED` / `409 CONFLICT` (leads reference this contact and `replacementContactId` is missing, invalid, belongs to a different company, or no other contact exists in the same company); `422`.
- **Business rules (`requirements-v1.0.md` §1.3, `database-schema.md` §§2.3, 3.1):** A contact cannot be deleted while leads reference it; associated leads must first be reassigned to another contact belonging to the same company. Block deletion if no eligible same-company replacement contact exists. *(Cross-check note in §B11: `database-schema.md` §3.1 specifies Lead reassignment only and does not specify `Activities.contactId` handling on Contact deletion; Recommendation is to nullify `Activities.contactId = null` in the same transaction.)*
- **Database operations:** Check `Leads` (`{ contactId: :id }`); if count > 0, validate replacement `Contact` has identical `companyId`, update `Leads` (`{ contactId: :id }` → `{ $set: { contactId: replacementContactId } }`), clear `Activities.contactId` (**Recommendation**), and delete `Contact`.
- **Transactional:** **Yes (Required)** — multi-document MongoDB transaction (`architecture.md` §8).
- **Security & idempotency:** CSRF required; second delete returns `404 NOT_FOUND`.

---

## B3. Leads

Schema reference: `database-schema.md` §2.4. Authorization reference: `auth-matrix.md` §§1–2.

### 1. List leads
- **HTTP method and route:** `GET /api/leads` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2).
- **Data scope and ownership rules:**
  - Parent Company must be active (`archivedAt: null`).
  - `Admin`: `G`.
  - `Sales Manager`: `T+P` (leads assigned to direct reports `Users.managerId = currentUser._id` OR unassigned pool `assignedTo` absent/null). *(Self-assigned manager leads pending §B11 clarification.)*
  - `Sales Representative`: `O` (`assignedTo = currentUser._id`; never unassigned pool).
- **Request parameters and body:**
  - Query: `page`, `pageSize` (default 20, max 100), `sortBy` (`title`, `status`, `estimatedValue`, `expectedCloseDate`, `createdAt`, `updatedAt`), `sortOrder` (`asc`|`desc`), `q` (search `title`), `status` (`New`|`Contacted`|`Qualified`|`Proposal`|`Negotiation`|`Converted`|`Lost`), `companyId`, `contactId`, `assignedTo` (Admin/Sales Manager within scope), `unassigned` (`true`|`false`, Admin/Sales Manager only), `source` (`website_form`|`campaign`|`referral`|`manual`|`other`), `campaignId` (**Recommendation — Admin only:** reject `campaignId` filtering and omit campaign attribution details for Sales roles per `auth-matrix.md` §2 line 43; see §B11 #7).
- **Validation rules:** Strict query allowlist; return `403 FORBIDDEN` if Sales Rep passes `unassigned=true` or another `assignedTo`.
- **Success response:** `200`; `{ success: true, data: { items: [LeadDTO] }, meta: { pagination } }` (omit `notes` array from list summaries or include concise note count — **Recommendation**).
- **Error responses:** `401`; `403`; `422`.
- **Business rules:** Leads of archived companies are hidden.
- **Database operations:** Aggregate/query `Leads` joined with active `Companies` (`archivedAt: null`) using role-scope predicates and indexes (`companyId+status`, `assignedTo+status`).
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 2. Create lead
- **HTTP method and route:** `POST /api/leads` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:**
  - Target `companyId` must be active (`archivedAt: null`) and within caller's scope (`Admin`: G; `Sales Manager`: T+P; `Sales Representative`: owned company `company.ownerId = currentUser._id`).
  - `assignedTo`: `Admin` may set any Active Sales Rep or Sales Manager, or omit (`null`); `Sales Manager` may set an Active Sales Rep in their team (or omit for pool; self-assignment pending §B11 clarification); `Sales Representative` has `assignedTo` forced server-side to `currentUser._id`.
- **Request parameters and body:**
  - Body: `title` (required, max 200), `companyId` (required ObjectId), `contactId` (optional ObjectId), `assignedTo` (optional/scoped ObjectId or null), `status` (optional, default `New`, allowed non-final or `New` — **Recommendation**: initial status defaults to `New`), `estimatedValue` (optional decimal >= 0, default `0`), `currency` (optional 3-letter uppercase ISO 4217 code), `expectedCloseDate` (optional ISO date), `source` (optional enum `campaign`|`referral`|`manual`|`other` — `website_form` reserved for public demo endpoint, **Recommendation**).
- **Validation rules:** Reject client-supplied `createdBy`, `campaignId` (per `architecture.md` §3: never trust client-supplied campaign attribution), `convertedAt`, `notes` (or accept initial note only via dedicated endpoint), and unknown keys (`422`). If `contactId` is supplied, verify `contact.companyId === lead.companyId`. Verify `assignedTo` user is `Active` and role is `Sales Representative` or `Sales Manager`.
- **Success response:** `201`; `{ success: true, data: { lead: LeadDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404` (company/contact missing, archived, or out of scope); `409 CONFLICT` (`contact.companyId !== lead.companyId` or ineligible `assignedTo`); `422`.
- **Business rules:** Server sets `createdBy = currentUser._id`. If `status === 'Converted'`, set `convertedAt = now`. After DB commit, if `assignedTo` is set (and differs from creator or per notification rule), persist and emit `lead_assigned` Notification to `assignedTo`.
- **Database operations:** Validate `Company`, optional `Contact`, optional `assignedTo` `User`; insert `Lead`; insert `Notification` (`lead_assigned`) if assigned.
- **Transactional:** No for basic create (persist `Notification` after commit and emit Socket.IO `notification:new`).
- **Security & idempotency:** CSRF required.

### 3. Get lead detail
- **HTTP method and route:** `GET /api/leads/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active (`archivedAt: null`); `Admin` G, `Sales Manager` T+P, `Sales Representative` O (`assignedTo = currentUser._id`).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { lead: LeadDetailDTO } }` (includes `notes[]` with author display summary).
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Hidden if parent company is archived or lead is out of scope.
- **Database operations:** Lookup `Lead` + active `Company`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 4. Update lead (including status changes & reopening)
- **HTTP method and route:** `PATCH /api/leads/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active (`archivedAt: null`); `Admin` G, `Sales Manager` T+P, `Sales Representative` O (`assignedTo = currentUser._id`).
- **Request parameters and body:** Path `:id`. Body (at least one allowed field): `title`, `contactId` (nullable), `status`, `estimatedValue`, `currency`, `expectedCloseDate`, `source`.
- **Validation rules:** Reject `companyId`, `campaignId` (immutable after attribution per `database-schema.md` §2.4), `createdBy`, `assignedTo` (use assignment endpoint #5), `convertedAt`, `notes`, and unknown keys. If `contactId` is present and non-null, verify `contact.companyId === lead.companyId`.
- **Success response:** `200`; `{ success: true, data: { lead: LeadDetailDTO } }`.
- **Error responses:** `400`; `401`; `403 FORBIDDEN` (e.g., `Sales Representative` attempting to reopen/modify status from `Converted` or `Lost`); `404`; `409 CONFLICT` (contact company mismatch or archived company); `422`.
- **Business rules (`requirements-v1.0.md` §1.4, §1.7, §1.9; `database-schema.md` §2.4):**
  - **Final status rule:** `Converted` and `Lost` are final statuses; only `Admin` or `Sales Manager` (within scope) may transition a lead out of `Converted` or `Lost` (`403 FORBIDDEN` for Sales Rep).
  - Manage `convertedAt`: set `convertedAt = now` when entering `Converted`; clear `convertedAt = null` when reopened out of `Converted`.
  - **Lead status change notification:** When `status` changes, persist and emit `lead_status_changed` to `lead.assignedTo` (if set) and their relevant `Sales Manager` (`assignee.managerId` when assignee is a Sales Rep).
  - **Campaign conversion target check:** If `lead.campaignId` is set and status transitions into `Converted`, recompute campaign conversions (`retained Converted attributed leads + purgedConversionCount`). If `campaign.targetMetric === 'conversions'` and `count >= campaign.targetValue`, run atomic claim (`{ _id: campaignId, targetReachedAt: { $exists: false } }` → `$set: { targetReachedAt: now }`); if matched (`modifiedCount === 1`), notify `campaign.createdBy` and all Active `Marketing Manager`s (`campaign_target_reached`).
- **Database operations:** Update `Lead`; optional atomic `Campaign` claim update; insert `Notifications` after commit.
- **Transactional:** Single atomic updates per document (`Lead` update, then atomic `Campaign` claim if converted).
- **Security & idempotency:** CSRF required; repeated identical status does not re-notify.

### 5. Assign or reassign lead
- **HTTP method and route:** `PATCH /api/leads/:id/assign` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`. (`Sales Representative`, `Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2 "Assign company owner / lead assignee").
- **Data scope and ownership rules:** Parent company active; `Admin`: `G` (may assign to any Active Sales Rep or Sales Manager, or `null` to unassign); `Sales Manager`: `T+P` (may assign to an Active Sales Rep in their team — self-assignment pending §B11 — or `null`).
- **Request parameters and body:** Path `:id`. Body: `{ assignedTo: ObjectId | null }`.
- **Validation rules:** Validate ObjectIds; verify `assignedTo` user (when non-null) is `Active` and role is `Sales Representative` or `Sales Manager` (and within Manager's team).
- **Success response:** `200`; `{ success: true, data: { lead: LeadDetailDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `409 CONFLICT`; `422`.
- **Business rules:** If `assignedTo` is non-null and changed, persist and emit `lead_assigned` Notification to the new assignee after save (`requirements-v1.0.md` §1.9).
- **Database operations:** Verify `Lead` + active `Company`; verify `Users`; update `Leads.assignedTo`; insert `Notification`.
- **Transactional:** No (atomic `Lead` update; notification persisted after).
- **Security & idempotency:** CSRF required; idempotent when assigning same user (no duplicate notification if unchanged).

### 6. Add lead note / follow-up
- **HTTP method and route:** `POST /api/leads/:id/notes` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active; `Admin` G, `Sales Manager` T+P, `Sales Representative` O (`assignedTo = currentUser._id`).
- **Request parameters and body:** Path `:id`. Body: `{ body: String }` (required, trim, non-empty, proposed max 2000 chars).
- **Validation rules:** Reject empty notes, sensitive credentials if flagged, client-supplied `authorId`/`createdAt`, and unknown keys (`422`).
- **Success response:** `201`; `{ success: true, data: { note: { _id, body, authorId, createdAt } } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `422`.
- **Business rules (`database-schema.md` §2.4):** Embedded in `Lead.notes`; server sets `authorId = currentUser._id` and `createdAt = now`.
- **Database operations:** Atomic `$push` onto `Leads.notes`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required.

### 7. Delete lead
- **HTTP method and route:** `DELETE /api/leads/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active; `Admin` G, `Sales Manager` T+P, `Sales Representative` O (`assignedTo = currentUser._id`).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `204` (or `200` with `{ deletedLeadId }`).
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** *(Recommendation noted in §B11: `database-schema.md` §3.1 does not state how optional `Tasks.leadId` behaves on Lead deletion; clear `Tasks.leadId = null` on linked tasks inside the same transaction so tasks remain attached to their required `companyId` without dangling `leadId` references.)*
- **Database operations:** Update referencing `Tasks` (`{ leadId: :id }` → `$set: { leadId: null }`); delete `Lead`.
- **Transactional:** **Yes (Recommended)** — multi-document transaction across `Tasks` and `Leads`.
- **Security & idempotency:** CSRF required; second delete returns `404`.

---

## B4. Activities and Metadata Allowlist

Schema reference: `database-schema.md` §2.5. Authorization reference: `auth-matrix.md` §2.

### Activity metadata key allowlist (deferred from database-schema.md §§1, 2.5, 6, 8)
All `metadata` fields are **optional**, must be flat primitive string values (trimmed, max 200 chars; `referrer` max 500 chars), and **unknown keys are rejected (`422 VALIDATION_ERROR`)**. Never accept nested objects, arrays, MongoDB `$` operators, passwords, tokens, or sensitive PII in `metadata` (`requirements-v1.0.md` §1.5, `database-schema.md` §2.5):

| `eventType` | Score | Allowed `metadata` keys *(Recommendation)* |
|---|---:|---|
| `homepage_visit` | +5 | `referrer`, `landingSection` |
| `product_page_visit` | +10 | `referrer`, `productId`, `productName` |
| `pricing_page_visit` | +20 | `referrer`, `pricingPlan`, `billingCycle` |
| `brochure_download` | +15 | `referrer`, `brochureId`, `brochureTitle` |
| `contact_form_submission` | +30 | `referrer`, `enquiryCategory`, `subject` |
| `repeat_visit` | 0 | `referrer`, `targetEventType` |

*(Any key containing `password`, `token`, `secret`, `auth`, `cookie`, or `ssn` is unconditionally rejected.)*

### 1. List activities / visitor timeline
- **HTTP method and route:** `GET /api/activities` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2 Clarifications).
- **Data scope and ownership rules:**
  - Never return activities associated with archived companies (`Company.archivedAt != null`).
  - `Admin`: `G` (identified activities on active companies, plus optional `includeAnonymous=true` filter for unassociated events).
  - `Sales Manager`: `T` (activities on active companies owned by direct reports `Users.managerId = currentUser._id`; note `auth-matrix.md` §2 lists `T: R`, not `T+P: R` — see §B11).
  - `Sales Representative`: `O` (activities on active companies where `company.ownerId = currentUser._id`).
- **Request parameters and body:**
  - Query: `page`, `pageSize` (default 20, max 100), `sortBy` (`occurredAt`, `createdAt`), `sortOrder` (`desc` default), `companyId`, `contactId`, `visitorId`, `eventType`, `from`, `to` (ISO dates), `includeAnonymous` (`Admin` only).
- **Validation rules:** Validate ObjectIds, `eventType` enum, date range (`from <= to`). Return `403 FORBIDDEN` if non-Admin passes `includeAnonymous=true`. Return `404` if filtered `companyId` is archived or out of scope.
- **Success response:** `200`; `{ success: true, data: { items: [ActivityDTO] }, meta: { pagination } }` where `ActivityDTO` includes `id`, `companyId`, `contactId`, `visitorId`, `eventType`, `page`, `sessionId`, `occurredAt`, `metadata`, `scorePoints`, `scoreApplied`, `createdAt`.
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Repeat visits (`repeat_visit`) appear in the timeline for display with `scorePoints: 0` (`requirements-v1.0.md` §1.6).
- **Database operations:** Query `Activities` constrained by accessible active `Companies` using `{ companyId: 1, occurredAt: -1 }`, `{ visitorId: 1, occurredAt: -1 }`, or `{ eventType: 1, occurredAt: -1 }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

---

## B5. Public Demo Website Tracking and Visitor Identification

Schema references: `database-schema.md` §§2.2–2.7, 3.1. Architecture references: `architecture.md` §§4–5, 7–8. Requirements: `requirements-v1.0.md` §§1.5–1.7, 1.9, Addendum 2 U-12.

### 1. Ingest public visitor tracking event
- **HTTP method and route:** `POST /api/public/tracking/events` *(Recommendation path)*
- **Authentication:** Unauthenticated (no user JWT or auth cookie).
- **Allowed roles:** Public demo website origin (`DEMO_ORIGIN` exact-origin CORS allowlist); excluded from CRM `Origin`/`X-Requested-With` CSRF middleware (`api-contract.md` §A2).
- **Data scope and ownership rules:** Public surface; never discloses existing CRM company/contact/lead data in HTTP response.
- **Request parameters and body:**
  - Header: `Idempotency-Key` (required, non-empty opaque string, max 128 chars).
  - Body: `visitorId` (required opaque string, max 128), `eventType` (required enum: `homepage_visit`, `product_page_visit`, `pricing_page_visit`, `brochure_download`, `repeat_visit` — `contact_form_submission` goes through endpoint #2), `page` (optional relative path or safe URL, max 500), `sessionId` (optional opaque string, max 128), `occurredAt` (optional ISO date within bounded server skew, e.g., `<= now + 5m` and not unreasonably old; default server `now`), `metadata` (optional object validated against §B4 allowlist).
- **Validation rules:** Reject unknown keys, oversized payloads (`413`), malformed/sensitive metadata (`422`), disallowed `eventType` (`422`), missing `Idempotency-Key` (`422`), and browser requests from disallowed origins.
- **Success response:**
  - New event: `201`; `{ success: true, data: { activityId, eventType, recorded: true } }` (do not leak CRM company IDs, owner details, or scores publicly).
  - Exact retry (`Idempotency-Key` matches existing `Activity.idempotencyKey` with identical canonical payload): `200` with original result (`api-contract.md` §A2).
- **Error responses:** `400` (malformed JSON); `409 IDEMPOTENCY_CONFLICT` (`Idempotency-Key` reused with different canonical payload); `413`; `415`; `422 VALIDATION_ERROR`; `429 RATE_LIMITED`.
- **Business rules:**
  1. Check `Idempotency-Key` first (same key + canonical payload → `200`; mismatch → `409 IDEMPOTENCY_CONFLICT`).
  2. Lookup `Contact` by exact `visitorId`.
  3. Always insert `Activity` (`idempotencyKey` unique index protects concurrent duplicates).
  4. If no `Contact` exists → leave `companyId` absent, `contactId: null`, `scorePoints: 0`, `scoreApplied: false`.
  5. If `Contact` exists → fetch parent `Company`:
     - If `Company.archivedAt != null` → link `companyId`/`contactId`, keep `scorePoints: 0`, `scoreApplied: false`; **never score archived companies** (`architecture.md` §5).
     - If `Company` is active (`archivedAt: null`):
       - If `eventType === 'repeat_visit'` → atomic `$inc: { 'intentBreakdown.repeatVisit': 1 }` on active Company; `scorePoints = 0`, `scoreApplied = false`.
       - If scored event (`+5`, `+10`, `+20`, `+15`) → atomic conditional update on `Companies` matching `{ _id: companyId, archivedAt: null, ['intentBreakdown.' + flag]: 0 }`, setting `flag = 1` and `$inc: { intentScore: points }`. Only if `modifiedCount === 1`, set `Activity.scorePoints = points, scoreApplied = true`.
       - If `intentScore` crossed from `< 70` to `>= 70`, persist & emit `high_intent` notification (to `company.ownerId` and relevant `Sales Manager`, after save).
       - If `intentScore` changed, synchronously reevaluate active dynamic `CampaignAccounts` (`architecture.md` §7).
- **Database operations:** Query `Activities` (idempotency), query `Contacts` by `visitorId`, insert `Activities`, conditional atomic update on `Companies`, optional `CampaignAccounts` update and `Notifications` insert.
- **Transactional:** Atomic `idempotencyKey` unique insert + atomic conditional `Company` update (`database-schema.md` §2.5; no multi-doc transaction required for once-per-type score enforcement).
- **Security & idempotency:** Rate limits: **60 req/min/IP** and **30 req/min/`visitorId`** (`TRUST_PROXY` resolved IP). Exact-origin CORS (`DEMO_ORIGIN`). Idempotent via `Idempotency-Key`.

### 2. Submit demo identification / contact form
- **HTTP method and route:** `POST /api/public/tracking/identify` *(Recommendation path)*
- **Authentication:** Unauthenticated.
- **Allowed roles:** Public demo website origin (`DEMO_ORIGIN` exact-origin CORS allowlist); excluded from CRM `Origin`/`X-Requested-With` CSRF middleware.
- **Data scope and ownership rules:** Public surface; creates/resolves CRM records server-side without returning internal CRM IDs/scores to the visitor.
- **Request parameters and body:**
  - Header: `Idempotency-Key` (required, max 128 chars).
  - Body: `visitorId` (required opaque string, max 128), `sessionId` (optional), `page` (optional), `occurredAt` (optional bounded date), `firstName` (required, trim, max 100), `lastName` (optional, max 100), `email` (required valid email, trim/lowercase), `phone` (optional international format), `jobTitle` (optional, max 120), `companyName` (optional, max 200 — used if U-12 creates a new Prospect), `metadata` (optional `contact_form_submission` allowlist: `referrer`, `enquiryCategory`, `subject`).
- **Validation rules:** Strict schema allowlist; validate `email` (must have valid hostname for U-12 domain extraction); reject unknown keys, oversized body, sensitive metadata.
- **Success response:**
  - New submission: `201`; `{ success: true, data: { activityId, identified: true, leadRecorded: true | false } }` (`leadRecorded` indicates whether a new Lead was created vs skipped by open-lead campaign dedupe; omit sensitive CRM details).
  - Exact retry (`Idempotency-Key` + identical canonical payload): `200` with original result.
- **Error responses:** `400`; `409 IDEMPOTENCY_CONFLICT` (key reused with different payload); `409 CONFLICT` (if `visitorId` already belongs to a Contact whose Company is archived — see §B11); `413`; `415`; `422`; `429 RATE_LIMITED`.
- **Business rules (`requirements-v1.0.md` §§1.4, 1.6, 1.7, 1.9, U-12; `database-schema.md` §§2.2–2.6, 3.1; `architecture.md` §§5, 7–8):**
  1. Enforce `Idempotency-Key` check (`200` on exact match, `409` on mismatch).
  2. **Visitor / Company resolution (`visitorId` + U-12):**
     - Lookup `Contact` by exact `visitorId` (never deduplicate/merge Contacts by `email` per U-12).
     - If Contact exists and its Company is active → use that `Contact` and `Company` (**Recommendation:** preserve existing Contact identity and profile fields unless an explicit update policy is approved). If its Company is archived (`archivedAt != null`), do not score or create leads against the archived company (`409 CONFLICT` or record unscored activity; see §B11 #3).
     - If no Contact exists for `visitorId`: normalize `email` domain and query active `Companies` (`archivedAt: null`, `domain: normalizedDomain`, sorted oldest first `createdAt: 1, _id: 1`). If ≥1 matches, pick oldest active company; if 0 match, create a new unowned `Prospect` Company (`name`: `companyName || normalizedDomain`, `domain: normalizedDomain`, `accountStatus: 'Prospect'`, leaving `industry`, `employeeCount`, `companySize`, and `ownerId` unset per U-12), then create `Contact` with `visitorId`.
  3. Insert `contact_form_submission` `Activity` with `idempotencyKey`.
  4. **Anonymous backfill (`database-schema.md` §2.3):** Find anonymous `Activities` matching `{ visitorId, companyId: { $exists: false } }` (never merge across different `visitorId`s even when `sessionId` matches) and set `companyId` + `contactId`.
  5. **Once-per-company atomic scoring:** Score newly identified backfilled events + `contact_form_submission` (`+30`) via atomic conditional `Company` updates (`intentBreakdown.<flag>: 0` → `1`); increment `repeatVisit` display counter for any backfilled `repeat_visit` events; mark `Activity.scorePoints` and `scoreApplied` when matched. Reevaluate dynamic `CampaignAccounts` if `intentScore` changed or a new Prospect was created.
  6. **Campaign attribution & open-lead dedupe (`requirements-v1.0.md` §1.7):** Check active Campaigns (`status: 'Active'`) within inclusive `[startAt, endAt]` in `APP_TIMEZONE` whose current active `CampaignAccounts` include `companyId`. *(Pending tie-breaking note in §B11 if multiple active campaigns match.)* If `campaignId` resolves and an open Lead (`status` not in `['Converted', 'Lost']`) already exists for `{ companyId, campaignId }`, create no new Lead (`leadRecorded: false`).
  7. **Lead creation & routing:** Otherwise create `Lead` (`source: 'website_form'`, `companyId`, `contactId`, `campaignId`, `assignedTo = company.ownerId` if owned else absent). *(Pending schema clarification in §B11 regarding required `Leads.createdBy` for unauthenticated `website_form` leads.)*
  8. **Post-commit Notifications & Target Claim:**
     - If `intentScore` crossed from `< 70` to `>= 70`, emit `high_intent` to `company.ownerId` and relevant `Sales Manager`.
     - If new Lead created with `assignedTo`, emit `lead_assigned` to `assignedTo`; if unowned (`assignedTo` absent), emit `ownerless_website_lead` to all Active `Sales Manager`s and `Admin`s.
     - If new Lead attributed to `campaignId` with `targetMetric === 'enquiries'`, check enquiry count >= `targetValue`, atomically claim `Campaign.targetReachedAt` (`{ _id, targetReachedAt: { $exists: false } }`), and emit `campaign_target_reached` to `campaign.createdBy` and all Active `Marketing Manager`s.
- **Database operations:** Queries/writes across `Companies`, `Contacts`, `Activities`, `Campaigns`, `CampaignAccounts`, `Leads`, and `Notifications`.
- **Transactional:** **Yes (Recommended/Required for multi-doc U-12 creation, backfill, and lead creation)**, with atomic conditional updates for scoring/target claim and post-commit Notification persistence + Socket.IO emission (`architecture.md` §8).
- **Security & idempotency:** Rate limits: **60 req/min/IP** and **30 req/min/`visitorId`**. Exact-origin CORS (`DEMO_ORIGIN`). Idempotent via `Idempotency-Key`.

---

## B6. Campaigns and Campaign Membership

Schema references: `database-schema.md` §§2.6, 2.7. Authorization reference: `auth-matrix.md` §2. Requirements: `requirements-v1.0.md` §1.7 & Addendum 1 U-04.

### 1. List campaigns
- **HTTP method and route:** `GET /api/campaigns` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`, `Sales Manager`, `Sales Representative`.
- **Data scope and ownership rules (`auth-matrix.md` §2):**
  - `Admin` (`G`) and `Marketing Manager` (`M`): Full campaign summaries.
  - `Sales Manager` and `Sales Representative`: **Metadata only (`id`, `name`, `startAt`, `endAt`, `status`)**; never expose `audienceCriteria`, `targetMetric`, `targetValue`, `targetReachedAt`, membership, or reporting metrics.
- **Request parameters and body:**
  - Query: `page`, `pageSize`, `sortBy` (`name`, `status`, `startAt`, `endAt`, `createdAt`), `sortOrder`, `q`, `status` (`Draft`|`Active`|`Completed`), `targetMetric` (`Admin`/`Marketing Manager` only).
- **Validation rules:** Return `403 FORBIDDEN` if Sales roles filter by `targetMetric` or request restricted fields.
- **Success response:** `200`; `{ success: true, data: { items: [CampaignDTO | CampaignMetadataDTO] }, meta: { pagination } }`.
- **Error responses:** `401`; `403`; `422`.
- **Business rules:** Strict role-based field projection enforced on the backend.
- **Database operations:** Query `Campaigns` using `{ status: 1, startAt: 1, endAt: 1 }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 2. Create campaign
- **HTTP method and route:** `POST /api/campaigns` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`. (`Sales Manager`, `Sales Representative`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** `Admin` (`G`), `Marketing Manager` (`M`).
- **Request parameters and body:**
  - Body: `name` (required, max 200), `description` (optional, max 2000), `status` (optional `Draft`|`Active`|`Completed`, default `Draft`), `startAt` (required calendar date), `endAt` (required calendar date `>= startAt`), `audienceCriteria` (optional object, default `{}`; allowed keys only: `industry`, `location`, `minIntentScore` [0–80], `companySize`), `targetMetric` (required `enquiries`|`conversions`), `targetValue` (required positive integer).
- **Validation rules:** Reject unknown keys, arbitrary query operators inside `audienceCriteria`, `endAt < startAt` (in `APP_TIMEZONE`), invalid `industry`/`companySize`, client-supplied `createdBy`/`targetReachedAt`/`purgedEnquiryCount`/`purgedConversionCount`.
- **Success response:** `201`; `{ success: true, data: { campaign: CampaignDTO } }`.
- **Error responses:** `400`; `401`; `403`; `422`.
- **Business rules:** Server sets `createdBy = currentUser._id`. `startAt` and `endAt` cover full calendar days inclusive in `APP_TIMEZONE` (`database-schema.md` §2.6). If created as `Active`, synchronously match active companies (`archivedAt: null`) and create `CampaignAccounts` active rows (`joinedAt = now`, `companyNameSnapshot = company.name`).
- **Database operations:** Insert `Campaigns`; if `Active`, evaluate matching active `Companies` and insert `CampaignAccounts`.
- **Transactional:** Recommended when creating an `Active` campaign with initial `CampaignAccounts` rows.
- **Security & idempotency:** CSRF required.

### 3. Get campaign detail
- **HTTP method and route:** `GET /api/campaigns/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`, `Sales Manager`, `Sales Representative`.
- **Data scope and ownership rules:**
  - `Admin` / `Marketing Manager`: Full campaign detail (`audienceCriteria`, `targetMetric`, `targetValue`, `targetReachedAt`, `purgedEnquiryCount`, `purgedConversionCount`).
  - `Sales Manager` / `Sales Representative`: Minimal metadata (`id`, `name`, `startAt`, `endAt`, `status`) only (`auth-matrix.md` §2 line 43).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { campaign: CampaignDTO | CampaignMetadataDTO } }`.
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Never leak audience criteria, targets, or reporting to Sales roles.
- **Database operations:** Find `Campaign` by `_id`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 4. Update campaign
- **HTTP method and route:** `PATCH /api/campaigns/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`. (`Sales Manager`, `Sales Representative`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** `Admin` (`G`), `Marketing Manager` (`M`).
- **Request parameters and body:** Path `:id`. Body: `name`, `description`, `status`, `startAt`, `endAt`, `audienceCriteria`, `targetMetric`, `targetValue`.
- **Validation rules:** Validate `endAt >= startAt`, `audienceCriteria` allowlist, `targetValue > 0`; reject `createdBy`, `targetReachedAt`, `purgedEnquiryCount`, `purgedConversionCount`.
- **Success response:** `200`; `{ success: true, data: { campaign: CampaignDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `422`.
- **Business rules:**
  - When `audienceCriteria`, `status`, `startAt`, or `endAt` changes, synchronously recompute `CampaignAccounts` (`architecture.md` §7):
    - If `status` becomes `Completed` (or `Draft`), close all active rows (`leftAt = now`).
    - While `Active`, close `leftAt = now` on companies no longer matching, and insert new rows (`joinedAt = now`, `companyNameSnapshot`) for newly matching active companies (`archivedAt: null`) without duplicate active rows (`leftAt: null` partial unique index).
  - If `targetMetric` or `targetValue` changes and `targetReachedAt` is absent, evaluate current count >= `targetValue` and claim `targetReachedAt` atomically (`notification` emitted post-commit).
- **Database operations:** Update `Campaigns`; update/insert `CampaignAccounts`; optional atomic `targetReachedAt` claim + `Notifications`.
- **Transactional:** **Yes (Recommended)** for campaign update + `CampaignAccounts` membership updates.
- **Security & idempotency:** CSRF required.

### 5. Delete campaign
- **HTTP method and route:** `DELETE /api/campaigns/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`. (`Sales Manager`, `Sales Representative`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** `Admin` (`G`), `Marketing Manager` (`M`).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `204` (or `200`).
- **Error responses:** `401`; `403`; `404`; `409 CONFLICT` (campaign is Active/Completed or has attributed Leads / membership history); `422`.
- **Business rules:** *(Recommendation noted in §B11: `database-schema.md` §2.6 defines no `archivedAt` field on `Campaigns`, and `requirements-v1.0.md` §1.7 requires permanent `Lead.campaignId` attribution and historical membership retention. Therefore allow hard delete only for `Draft` campaigns with zero attributed Leads and zero `CampaignAccounts` rows; transition active campaigns to `Completed` instead.)*
- **Database operations:** Check `Leads` (`{ campaignId: :id }`) and `CampaignAccounts` (`{ campaignId: :id }`); delete `Campaign`.
- **Transactional:** No (guarded single delete after checks, or short transaction).
- **Security & idempotency:** CSRF required; repeat delete returns `404`.

### 6. List campaign audience membership & history
- **HTTP method and route:** `GET /api/campaigns/:id/members` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`. (`Sales Manager`, `Sales Representative`: `403 FORBIDDEN` per `auth-matrix.md` §2).
- **Data scope and ownership rules:** `Admin` (`G`), `Marketing Manager` (`M`).
- **Request parameters and body:** Path `:id`. Query: `page`, `pageSize`, `activeOnly` (`true`|`false`, default `false` to show full history), `sortOrder` (`desc` by `joinedAt`).
- **Validation rules:** Validate ObjectId `:id`, pagination, boolean `activeOnly`.
- **Success response:** `200`; `{ success: true, data: { items: [{ id, campaignId, companyId, companyNameSnapshot, joinedAt, leftAt, isActiveMember, isCompanyPurged }] }, meta: { pagination } }`.
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules (`requirements-v1.0.md` §1.7, Addendum 1 U-04):** Membership history (`joinedAt`, `leftAt`, `companyNameSnapshot`) remains readable even after a company leaves criteria, is archived (`leftAt` set), or is permanently purged.
- **Database operations:** Query `CampaignAccounts` using `{ campaignId: 1, joinedAt: -1 }` or partial `{ campaignId: 1, leftAt: 1 }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 7. Campaign reporting
- **HTTP method and route:** `GET /api/campaigns/:id/report` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Marketing Manager`. (`Sales Manager`, `Sales Representative`: `403 FORBIDDEN` per `auth-matrix.md` §2).
- **Data scope and ownership rules:** `Admin` (`G`), `Marketing Manager` (`M`). Never expose per-Sales-Rep performance or raw Sales Lead detail records to Marketing Manager (`auth-matrix.md` §2 Clarifications).
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { campaignId, name, status, startAt, endAt, targetMetric, targetValue, targetReached, targetReachedAt, activeMemberCount, historicalMembershipCount, enquiriesCount, conversionsCount, conversionRate, attributedLeadsByStatus } }`.
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules (`requirements-v1.0.md` §1.7, `database-schema.md` §2.6):**
  - `enquiriesCount`: retained Leads with `campaignId = :id`, `source = 'website_form'`, and `createdAt` within inclusive `[startAt, endAt]` in `APP_TIMEZONE` + `campaign.purgedEnquiryCount`.
  - `conversionsCount`: retained Leads with `campaignId = :id` and `status = 'Converted'` + `campaign.purgedConversionCount`.
  - Totals never decrease when a company is archived or purged.
- **Database operations:** Lookup `Campaign`; aggregate `Leads` by `{ campaignId: :id }` and `CampaignAccounts` by `{ campaignId: :id }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

---

## B7. Tasks

Schema reference: `database-schema.md` §2.8. Authorization reference: `auth-matrix.md` §2. Requirements: `requirements-v1.0.md` §1.8 & Addendum 2 U-08/U-09.

### 1. List tasks
- **HTTP method and route:** `GET /api/tasks` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:**
  - Parent company must be active (`archivedAt: null`).
  - `Admin`: `G`.
  - `Sales Manager`: `T` (`assignedTo` is one of Manager's direct reports `Users.managerId = currentUser._id`; see §B11 regarding self-assigned manager tasks).
  - `Sales Representative`: `O` (`assignedTo = currentUser._id`).
- **Request parameters and body:**
  - Query: `page`, `pageSize`, `sortBy` (`dueAt`, `status`, `createdAt`, `updatedAt`), `sortOrder` (`asc` default for `dueAt`), `q` (`title`), `status` (`Pending`|`In Progress`|`Completed`|`Overdue` filter), `companyId`, `leadId`, `assignedTo` (`Admin`/`Sales Manager` within scope), `dueFrom`, `dueTo`.
- **Validation rules:** Validate query allowlists and ObjectIds. Filtering `status=Overdue` matches persisted `status` in `['Pending', 'In Progress']` whose `dueAt` calendar date in `APP_TIMEZONE` is strictly before today's calendar date in `APP_TIMEZONE`.
- **Success response:** `200`; `{ success: true, data: { items: [TaskDTO] }, meta: { pagination } }`, where `TaskDTO` includes `persistedStatus` (`Pending`|`In Progress`|`Completed`), `displayStatus` (`Pending`|`In Progress`|`Completed`|`Overdue`), `isOverdue`, `dueAt`, `completedAt`, `companyId`, `leadId`, `assignedTo`, `createdBy`.
- **Error responses:** `401`; `403`; `422`.
- **Business rules:** `Overdue` is derived at read time using `APP_TIMEZONE` and never stored in MongoDB. Tasks under archived companies are hidden.
- **Database operations:** Query `Tasks` joined with active `Companies` (`archivedAt: null`) using `{ assignedTo: 1, status: 1, dueAt: 1 }` or `{ companyId: 1, status: 1, dueAt: 1 }`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 2. Create task
- **HTTP method and route:** `POST /api/tasks` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Target `companyId` must be active (`archivedAt: null`) and accessible in caller scope (`Admin`: any active company, `assignedTo` any Active user; `Sales Manager`: `assignedTo` must be a direct-report Sales Rep — self-assignment pending §B11 — and company in `T+P`; `Sales Representative`: `assignedTo` forced to `currentUser._id` and `company.ownerId = currentUser._id`).
- **Request parameters and body:**
  - Body: `title` (required, max 200), `description` (optional, max 2000), `companyId` (required ObjectId), `leadId` (optional ObjectId), `assignedTo` (required for Admin/Manager; ignored/forced to self for Sales Rep), `status` (optional `Pending`|`In Progress`, default `Pending`), `dueAt` (required ISO-8601 date/timestamp).
- **Validation rules:** Reject `status: 'Overdue'` (`422`), `completedAt`, `createdBy`, and unknown keys. If `leadId` is present, verify `lead.companyId === task.companyId` (`database-schema.md` §2.8). Verify `assignedTo` is an Active user.
- **Success response:** `201`; `{ success: true, data: { task: TaskDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404` (company/lead missing, archived, or out of scope); `409 CONFLICT` (`lead.companyId !== task.companyId` or inactive `assignedTo`); `422`.
- **Business rules:** Server sets `createdBy = currentUser._id`. Reminder eligibility starts when daily scheduler/startup catch-up evaluates `[dueDate - 3 days, dueDate]` in `APP_TIMEZONE`.
- **Database operations:** Validate `Company`, optional `Lead`, `Users`; insert `Task`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required.

### 3. Get task detail
- **HTTP method and route:** `GET /api/tasks/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active (`archivedAt: null`); `Admin` G, `Sales Manager` T, `Sales Representative` O.
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { task: TaskDTO } }`.
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Derived `Overdue` status computed in `APP_TIMEZONE`.
- **Database operations:** Find `Task` + active `Company`.
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 4. Update task
- **HTTP method and route:** `PATCH /api/tasks/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active; `Admin` G, `Sales Manager` T, `Sales Representative` O (Sales Rep cannot reassign `assignedTo`).
- **Request parameters and body:** Path `:id`. Body: `title`, `description`, `leadId` (nullable), `assignedTo` (Admin/Manager only), `status` (`Pending`|`In Progress`|`Completed`), `dueAt`.
- **Validation rules:** Reject `status: 'Overdue'` (`422`), `companyId` mutation (immutable — **Recommendation**), `createdBy`, `completedAt`. Verify `lead.companyId === task.companyId` if `leadId` changed.
- **Success response:** `200`; `{ success: true, data: { task: TaskDTO } }`.
- **Error responses:** `400`; `401`; `403`; `404`; `409 CONFLICT`; `422`.
- **Business rules:** Setting `status = 'Completed'` sets `completedAt = now` and **immediately stops all future reminders** (`requirements-v1.0.md` §1.8). Reopening from `Completed` clears `completedAt = null`.
- **Database operations:** Update `Task`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required.

### 5. Delete task
- **HTTP method and route:** `DELETE /api/tasks/:id` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN`).
- **Data scope and ownership rules:** Parent company active; `Admin` G, `Sales Manager` T, `Sales Representative` O.
- **Request parameters and body:** Path `:id`.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `204` (or `200`).
- **Error responses:** `401`; `403`; `404`; `422`.
- **Business rules:** Hard deletes the task (associated reminder `Notifications` remain in recipient's inbox unless/until user cleanup rules dictate otherwise).
- **Database operations:** Delete `Task` by `_id`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required; repeat delete returns `404`.

---

## B8. Notifications

Schema reference: `database-schema.md` §2.9. Authorization reference: `auth-matrix.md` §2 & Clarifications.

### 1. List own notifications
- **HTTP method and route:** `GET /api/notifications` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager` (all Active roles).
- **Data scope and ownership rules:** Strictly `recipientId = currentUser._id` (`auth-matrix.md` §2 line 45: no role, including Admin, may read another user's notification inbox).
- **Request parameters and body:** Query: `page`, `pageSize` (default 20, max 100), `unreadOnly` (`true`|`false`), `type` (`high_intent`|`lead_assigned`|`task_reminder`|`lead_status_changed`|`campaign_target_reached`|`ownerless_website_lead`).
- **Validation rules:** Strict query allowlist; reject unknown keys or client-supplied `recipientId`.
- **Success response:** `200`; `{ success: true, data: { items: [NotificationDTO] }, meta: { pagination, unreadCount } }`.
- **Error responses:** `401`; `403 ACCOUNT_NOT_ACTIVE`; `422`.
- **Business rules:** Ordered newest first (`createdAt: -1`). Unread defined as `readAt === null`. Persisted with no TTL expiry.
- **Database operations:** Query `Notifications` using `{ recipientId: 1, readAt: 1, createdAt: -1 }` and `{ recipientId: 1, createdAt: -1 }`; count unread for `currentUser._id`.
- **Transactional:** No.
- **Security & idempotency:** Recipient isolation enforced server-side from session user ID; idempotent read.

### 2. Mark notification as read
- **HTTP method and route:** `PATCH /api/notifications/:id/read` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager`.
- **Data scope and ownership rules:** `recipientId = currentUser._id` only (`404 NOT_FOUND` if missing or addressed to another user).
- **Request parameters and body:** Path `:id`. Body: None.
- **Validation rules:** Validate ObjectId `:id`.
- **Success response:** `200`; `{ success: true, data: { notification: NotificationDTO } }`.
- **Error responses:** `401`; `403 CSRF_ORIGIN_REJECTED` / `403 ACCOUNT_NOT_ACTIVE`; `404 NOT_FOUND`; `422`.
- **Business rules:** Sets `readAt = now` if currently `null` (idempotent if already read).
- **Database operations:** Conditional update `{ _id: :id, recipientId: currentUser._id }` setting `readAt` when `null`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required; idempotent state transition; emits optional `notification:read` to `user:<userId>` after save.

### 3. Mark all notifications as read
- **HTTP method and route:** `PATCH /api/notifications/read-all` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager`.
- **Data scope and ownership rules:** Strictly `recipientId = currentUser._id`.
- **Request parameters and body:** None.
- **Validation rules:** Reject unexpected body keys.
- **Success response:** `200`; `{ success: true, data: { markedCount } }`.
- **Error responses:** `401`; `403 CSRF_ORIGIN_REJECTED` / `403 ACCOUNT_NOT_ACTIVE`.
- **Business rules:** Marks all unread notifications (`readAt: null`) for the authenticated user as read.
- **Database operations:** `updateMany({ recipientId: currentUser._id, readAt: null }, { $set: { readAt: now } })`.
- **Transactional:** No.
- **Security & idempotency:** CSRF required; idempotent (returns `markedCount: 0` when none unread); emits optional `notifications:read-all` to `user:<userId>`.

---

## B9. Dashboards and Analytics

Requirements: `requirements-v1.0.md` §1.10, Addendum 2 U-10, U-11. Architecture: `architecture.md` §§1, 10, 12. Authorization: `auth-matrix.md` §2.

### 1. Sales analytics dashboard
- **HTTP method and route:** `GET /api/analytics/sales` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Sales Representative`. (`Marketing Manager`: `403 FORBIDDEN` per `auth-matrix.md` §2 and U-10).
- **Data scope and ownership rules:**
  - `Admin` (`G`): All active companies and their leads/tasks.
  - `Sales Manager` (`T`): Direct reports' (`Users.managerId = currentUser._id`) owned companies, assigned leads, and assigned tasks (plus pool summary counts where `T+P` applies to companies/leads, excluding other managers' teams; self-owned manager records pending §B11).
  - `Sales Representative` (`O`): Only companies owned by `currentUser._id` and leads/tasks assigned to `currentUser._id`.
- **Request parameters and body:** Query: `from` (optional ISO calendar date in `APP_TIMEZONE`), `to` (optional ISO calendar date `>= from`).
- **Validation rules:** Validate date range (`from <= to`).
- **Success response:** `200`; `{ success: true, data: { scope, companySummary: { totalActive, intentTierCounts: { Low, Medium, High } }, leadSummary: { total, byStatus, totalEstimatedValue, convertedValue, winRate }, taskSummary: { pending, inProgress, completed, overdue }, repPerformance: [...] } }`. (`repPerformance` omitted or single-self entry for `Sales Representative`; direct reports only for `Sales Manager`; global reps for `Admin`).
- **Error responses:** `401`; `403 FORBIDDEN`; `422`.
- **Business rules:** Computed entirely by backend aggregation; excludes archived companies (`archivedAt: null`) and their leads/tasks; `Overdue` tasks derived in `APP_TIMEZONE`; intent tiers use raw `0–39 / 40–69 / 70–80` (max 80).
- **Database operations:** Read-only MongoDB aggregations across `Companies`, `Leads`, `Tasks`, and `Users` (respecting Atlas Free 50-stage pipeline limit and no `allowDiskUse`).
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

### 2. Marketing dashboard
- **HTTP method and route:** `GET /api/analytics/marketing` *(Recommendation path)*
- **Authentication:** Required (Active user session).
- **Allowed roles:** `Admin`, `Sales Manager`, `Marketing Manager`. (`Sales Representative`: `403 FORBIDDEN` per `auth-matrix.md` §2).
- **Data scope and ownership rules:** Platform-wide active marketing metrics; **must never include per-Sales-Representative performance or Sales Rep names/breakdowns** (`requirements-v1.0.md` U-10, `auth-matrix.md` §2 line 42).
- **Request parameters and body:** Query: `from`, `to` (optional calendar date filters in `APP_TIMEZONE`).
- **Validation rules:** Validate `from <= to`.
- **Success response:** `200`; `{ success: true, data: { campaignTotals: { total, draft, active, completed }, activeCampaigns: [{ id, name, startAt, endAt, targetMetric, targetValue, enquiriesCount, conversionsCount, conversionRate, targetReached }], attributedLeadsByStatus: { New, Contacted, Qualified, Proposal, Negotiation, Converted, Lost }, highIntentCompanyCount } }`.
- **Error responses:** `401`; `403 FORBIDDEN`; `422`.
- **Business rules (`requirements-v1.0.md` U-10):**
  - Strictly limited to U-10 metrics: campaign totals, active campaigns, enquiries and conversion rate per campaign (including `purgedEnquiryCount` / `purgedConversionCount`), attributed leads by status, and active high-intent company count (`intentScore >= 70`, `archivedAt: null`).
  - No per-rep metrics or raw Lead/Note/Task/Activity records exposed.
- **Database operations:** Read-only aggregations across `Campaigns`, `Leads` (`campaignId != null`), and active `Companies` (`archivedAt: null`, `intentScore >= 70`).
- **Transactional:** No.
- **Security & idempotency:** Idempotent read.

*(AI account summary endpoint is intentionally excluded and deferred until after all core milestones pass testing per `requirements-v1.0.md` U-11, `architecture.md` §§1, 10, 12, and `AGENTS.md`.)*

---

## B10. Socket.IO Event Contracts

Architecture reference: `architecture.md` §§1, 4, 6, 8, 9. Authorization reference: `auth-matrix.md` §3.

### Connection, authentication & room isolation
- **Transport / Origin:** Same-origin Socket.IO endpoint attached to the single Express HTTP server (`requirements-v1.0.md` U-13). Browser connects with credentials so the first-party `httpOnly` JWT cookie is attached to the handshake.
- **Handshake middleware (Approved — `architecture.md` §4, `auth-matrix.md` §3):**
  1. Extract and verify JWT from the `httpOnly` cookie using the exact signing/expiry rules as HTTP routes.
  2. Query `Users` in MongoDB to verify the user exists and `status === 'Active'` (reject `Pending`, `Rejected`, `Disabled` accounts).
  3. On failure, reject the socket handshake with an authentication/authorization error (`AUTHENTICATION_REQUIRED` or `ACCOUNT_NOT_ACTIVE`).
  4. On success, attach verified `{ userId, role }` to `socket.data` and **join only the server-authorized personal room `user:<userId>`**. Never accept client-supplied `userId` or client-initiated room joins.
- **Active-status disconnect enforcement (`auth-matrix.md` §3, `api-contract.md` §A3.12):** When an Admin disables, deletes, or changes the role of a user, immediately emit disconnect / close active sockets in `user:<userId>`.

### Event catalog

| Direction | Event name | Payload / Trigger | Authorization & Timing |
|---|---|---|---|
| Server → Client | `notification:new` | `{ id, type, title, message, entityType, entityId, readAt: null, createdAt }` | Emitted **only to `user:<recipientId>`** and **only after** the MongoDB `Notifications` insert (and any enclosing transaction) has committed (`architecture.md` §8). Triggers: `high_intent`, `lead_assigned`, `task_reminder`, `lead_status_changed`, `campaign_target_reached`, `ownerless_website_lead`. |
| Server → Client | `notification:read` *(Recommendation)* | `{ id, readAt }` | Emitted to `user:<userId>` after `PATCH /api/notifications/:id/read` commits (multi-tab sync). |
| Server → Client | `notifications:read-all` *(Recommendation)* | `{ readAt, markedCount }` | Emitted to `user:<userId>` after `PATCH /api/notifications/read-all` commits (multi-tab sync). |
| Client → Server | *(None authorized in v1)* | — | All state changes use CSRF-protected HTTP endpoints; ignore/reject unallowlisted client socket events. |

---

## B11. Consolidated Cross-Document Open Items & Recommendations (Part B+)

In addition to the four pending supervisor approvals listed in §A7, cross-checking Part B against `requirements-v1.0.md`, `database-schema.md`, and `auth-matrix.md` surfaced the following items that must not be silently resolved during implementation:

1. **`Leads.createdBy` on unauthenticated `website_form` leads (`database-schema.md` §2.4 vs U-12):** `database-schema.md` §2.4 requires `Leads.createdBy` (`Users._id`), yet `POST /api/public/tracking/identify` is unauthenticated (and may create an ownerless Prospect company with no `ownerId`). Needs supervisor/schema resolution (e.g., allow `createdBy` optional/null for `source: 'website_form'`, or attribute to a configured system/seed admin user ID).
2. **`Sales Manager` self-owned records vs Team scope & `T` vs `T+P` (`auth-matrix.md` §§1–2, 4):** `database-schema.md` §§2.2, 2.4 and `auth-matrix.md` §4 permit assigning a `Sales Manager` as `Companies.ownerId` or `Leads.assignedTo`, whereas `auth-matrix.md` §1 defines Team scope (`T`) as direct reports (`Users.managerId = managerId`) + unassigned pool without explicitly including `ownerId = managerId` / `assignedTo = managerId`. Also, `auth-matrix.md` §2 specifies `T+P` for Companies/Contacts/Leads but `T` (without `+P`) for Activities and Tasks. Requires confirmation whether Sales Manager self-owned records and unassigned-pool Company Activities fall inside Team scope.
3. **Archived existing Contact on `POST /api/public/tracking/identify` (`database-schema.md` §§2.3, 3.1 vs U-12):** Because `Contacts.visitorId` has a partial unique index and U-12 excludes archived companies, if a returning `visitorId` resolves to an existing `Contact` whose parent `Company` is currently archived, cannot score or create leads against the archived company and cannot insert a duplicate `visitorId` Contact. Requires confirmation of exact behavior (return `409` vs record unscored anonymous/unlinked activity).
4. **Multi-campaign Lead attribution tie-breaking (`requirements-v1.0.md` §1.7, `database-schema.md` §2.4):** `Leads.campaignId` stores a single `ObjectId`. If a company matches more than one Active campaign within inclusive `[startAt, endAt]` during a `website_form` submission, tie-breaking order (e.g., oldest `startAt` or `createdAt`) is unspecified and requires confirmation.
5. **Cascade cleanup recommendations on Contact and Lead deletion (`database-schema.md` §3.1):** Clearing `Activities.contactId = null` on Contact deletion and `Tasks.leadId = null` on Lead deletion are documented as Recommendations because `database-schema.md` §3.1 does not specify them explicitly.
6. **`CampaignAccounts.companyNameSnapshot` refresh policy & `Campaign` deletion (`database-schema.md` §§2.6–2.7):** Refreshing `companyNameSnapshot` when an active `Company.name` is edited remains flagged as needing approval per `database-schema.md` §2.7, and restricting `DELETE /api/campaigns/:id` to `Draft` campaigns without attributed history is a Recommendation (since `Campaigns` has no `archivedAt` field).
7. **Sales Manager `Tasks.assignedTo` & `Leads.campaignId` filter rules (`database-schema.md` §2.8, `auth-matrix.md` §2):** Clarify whether Sales Managers may assign Tasks to themselves and whether `GET /api/leads` blocks `campaignId` filtering for Sales roles to uphold `auth-matrix.md` §2 line 43.

