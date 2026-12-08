# MarketPulse — Authorization Matrix

**Status:** Draft v1.1 · 7 December 2026  
**Sources:** requirements-v1.0.md, database-schema.md, architecture.md, and decisions confirmed 7 December 2026. Planning contract only; not implementation authorization.

## 1. Scope definitions

- **Own scope:** Sales Representative-owned companies (ownerId = authenticated user), their related contacts, and leads/tasks assigned to that representative, subject to company lifecycle visibility.
- **Team scope:** all records associated with the authenticated Sales Manager's direct reports (Users.managerId = manager ID), plus the **unassigned pool**: active companies with no ownerId and leads with no assignedTo. Sales Managers may see and assign both pool types. Team scope excludes other managers' teams.
- **Unassigned pool:** only ownerless companies and unassigned leads. Sales Representatives cannot see or assign pool records. Admins can see and assign globally.
- **Global scope:** all records permitted by the operation, subject to lifecycle visibility and explicit exclusions.
- Backend authorization is mandatory; frontend route guards are UX only.

## 2. Role × operation matrix

Legend: G = global; T = team; P = unassigned pool; O = own; M = marketing; R = read; RW = read/write; A = administrative action; — = denied. Decisions in this table are approved unless explicitly labelled Recommendation.

| Operation area | Admin | Sales Manager | Sales Representative | Marketing Manager | Pending |
|---|---|---|---|---|---|
| Register / login | Public | Public | Public | Public | Register only; no session |
| Own profile / password | O: RW | O: RW | O: RW | O: RW | — |
| User list / account review | G: A | — | — | — | — |
| Approve / reject / role / manager / disable / delete | G: A | — | — | — | — |
| Companies | G: CRUD | T+P: CRUD | Create (owner=self); O: read/update | R, including intent breakdown | — |
| Company archive / restore | G: A | T+P: archive/restore | — | — | — |
| Contacts | G: CRUD | T+P: CRUD | **Recommendation (pending supervisor approval):** O: read/create/update within owned companies; deletion denied | R, including related company intent breakdown | — |
| Leads / opportunities | G: CRUD | T+P: CRUD | O: CRUD; no unassigned pool | — | — |
| Assign company owner / lead assignee | G: A | T+P: A | — | — | — |
| Activities / visitor timeline | G: R | T: R | O: R | — | — |
| Public demo tracking | Unauthenticated allowlisted endpoint; no CRM role | Same | Same | Same | Same |
| Campaign metadata (name, dates, status) | G: R | R | R | M: R | — |
| Campaign management / membership / reporting | G: RW | — | — | M: RW/R | — |
| Tasks | G: CRUD | T: CRUD | O: CRUD | — | — |
| Notifications | O: R/read-state update | O: R/read-state update | O: R/read-state update | O: R/read-state update | — |
| Sales analytics / rep performance | G: R | T: R | O: R | — | — |
| Marketing dashboard | G: R | R | — | M: R | — |
| AI account summary after milestone | Caller-authorized records only | Caller-authorized records only | Caller-authorized records only | Caller-authorized records only | — |

**Clarifications**
- Sales Manager T+P access applies to companies and leads; pool visibility does not grant access to other managers' assigned records.
- Sales Rep company creation must set ownerId to the authenticated Sales Rep. Reps cannot archive or restore companies.
- **Recommendation (pending supervisor approval):** Sales Representative access to Contacts is proposed as read, create, and update within owned companies (`ownerId` = authenticated user), with Contact deletion denied. Because frozen `requirements-v1.0.md` §1.3 does not define role-level Contact permissions, this restriction requires supervisor approval before implementation.
- Marketing Manager may read company/contact records and company intent breakdown, but cannot read leads, tasks, notes or activities. Marketing dashboard/reporting is limited to approved campaign metrics and high-intent company count; it does not expose per-rep sales performance.
- Sales roles see only campaign name, dates and status. They cannot read campaign membership, audience details, reporting, attributed lead details through campaign reporting, or manage campaigns.
- Campaign membership and reporting are Admin/Marketing Manager only. Marketing Manager can manage campaigns and read membership/reporting; Admin has global access.
- Notifications are strictly recipient-owned. No role, including Admin, may read another user's notification inbox.
- “CRUD” means create/read/update/delete subject to schema invariants, company lifecycle, and reassignment constraints. Company archive/restore is separately controlled as shown.
- Leads/contacts/activities/tasks remain hidden when their company is archived, as specified by database-schema.md.

## 3. Account status overrides role

| User status | Authentication | Protected HTTP API | Socket.IO |
|---|---|---|---|
| Pending | Deny | Deny | Deny |
| Active | Allow after credential verification | Apply role matrix | Allow after JWT and current Active-status check |
| Rejected | Deny | Deny | Deny |
| Disabled | Deny | Deny | Deny and disconnect existing socket |

Pending, Rejected and Disabled users cannot use protected APIs or sockets. Re-check status and disconnect sockets when status changes.

## 4. User administration and assignment invariants

- Only Admin approves accounts and assigns/changes roles. Public registration cannot choose a role.
- Admin-only reject, disable, manager assignment and deletion are confirmed.
- Deletion requires an Admin-selected Active compatible replacement. Reassign all dependent records and direct reports transactionally before deleting the user. Admin self-delete and last-Admin deletion are forbidden.
- Role change or disable also requires a compatible Active replacement when the target has dependent records or direct reports; otherwise no replacement is required. These operations must not demote, disable or delete the last Active Admin.
- Every Sales Representative has exactly one Active Sales Manager as managerId.
- Assignment actions: Admin may assign any eligible active Sales Rep/Sales Manager as company owner and any eligible Sales Rep/Sales Manager as lead assignee. Sales Manager may assign within team/pool using the same eligible assignee rules; Sales Representatives cannot assign these records.
- See requirements-v1.0.md §1.1 and Addendum 1 U-01/U-02; database-schema.md §§2.1, 2.2, 2.4 and 3.1.

## 5. Authorization unknowns

One authorization item remains **pending supervisor approval**:

- **Sales Representative Contact permissions (§2):** The proposed rule `O: read/create/update within owned companies; deletion denied` is a **Recommendation** awaiting supervisor approval. Frozen `requirements-v1.0.md` §1.3 defines Contact lifecycle behavior and lead-reassignment-before-deletion rules, but does not confirm role-level Contact create/read/update/delete permissions or deny Contact deletion for Sales Representatives.

All other role, scope, unassigned-pool, campaign visibility/reporting, and notification-privacy decisions in this matrix remain preserved under their existing approvals. Approving the pending Recommendation or making any future permission change requires an explicit supervisor/requirements decision and updates to this matrix and the API contract.
