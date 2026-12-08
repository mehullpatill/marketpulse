# MarketPulse — Authorization Matrix

**Status:** Approved v1.4 · 8 December 2026
**Sources:** requirements-v1.0.md, database-schema.md, api-contract.md, and supervisor-approved decisions A1–A4, B1–B7, and the task-assignee eligibility clarification.

## 1. Scope definitions

- **Own scope (O):** Sales Representative-owned companies (ownerId = authenticated user), their related contacts, and leads/tasks assigned to that representative, subject to company lifecycle visibility.
- **Team scope (T):** all records associated with the authenticated Sales Manager's direct reports plus the manager's own company and lead records. For Tasks, scope includes the manager and direct-report team members. Activities follow the visibility of their parent company.
- **Unassigned pool (P):** ownerless active companies and unassigned leads. Sales Managers may see and assign both pool types. Sales Representatives cannot see or assign pool records. Tasks do not inherit the unassigned Company/Lead pool.
- **Global scope (G):** all records permitted by the operation, subject to lifecycle visibility and explicit exclusions.
- **Backend authorization is mandatory;** frontend route guards are UX only.

## 2. Role × operation matrix

Legend: G = global; T = team; P = unassigned pool; O = own; M = marketing; R = read; RW = read/write; A = administrative action; — = denied.

| Operation area | Admin | Sales Manager | Sales Representative | Marketing Manager | Notes |
|---|---|---|---|---|---|
| Register / login | Public | Public | Public | Public | Register only; no session |
| Own profile / password | O: RW | O: RW | O: RW | O: RW | — |
| User list / account review | G: A | — | — | — | — |
| Approve / reject / role / manager / disable / delete | G: A | — | — | — | — |
| Companies | G: CRUD | T+P: CRUD | Create (owner=self); O: read/update | R, including intent breakdown | Manager's own companies are T |
| Company archive / restore | G: A | T+P: archive/restore | — | — | — |
| Contacts | G: CRUD | T+P: CRUD | O: read/create/update; delete denied | R, including related company intent breakdown | Rep access restricted to owned companies |
| Leads / opportunities | G: CRUD | T+P: CRUD | O: CRUD; no unassigned pool | — | Manager's own assigned leads are T |
| Assign company owner / lead assignee | G: A | T+P: A | — | — | Manager may assign eligible records to self or direct reports |
| Activities / visitor timeline | G: R | Company-visible T records: R | O: R | — | Activity visibility follows parent company |
| Public demo tracking | Unauthenticated allowlisted endpoint; no CRM role | Same | Same | Same | — |
| Campaign metadata (name, dates, status) | G: R | R | R | M: R | — |
| Campaign management / membership / reporting | G: RW | — | — | M: RW/R | — |
| Tasks | G: CRUD | T: CRUD | O: CRUD | — | Manager scope includes self and direct reports |
| Notifications | O: R/read-state update | O: R/read-state update | O: R/read-state update | O: R/read-state update | Strictly recipient-owned |
| Sales analytics / rep performance | G: R | T: R | O: R | — | Manager team includes self where relevant |
| Marketing dashboard | G: R | R | — | M: R | — |
| AI account summary after milestone | Caller-authorized records only | Caller-authorized records only | Caller-authorized records only | Caller-authorized records only | — |

## 3. Scope and lifecycle rules

- Sales Manager team scope includes the manager's own Companies and Leads as well as direct reports' records. Sales Managers may own Companies and Leads.
- Sales Manager Company and Lead scope also includes the unassigned pool; this does not grant access to other managers' assigned records.
- Sales Manager Task assignment and visibility includes the manager and direct reports; unassigned tasks are not implicitly included.
- Activities inherit visibility from their associated Company. Activities linked to archived companies are hidden; unlinked anonymous Activities are not exposed through a company scope.
- Sales Rep company creation must set ownerId to the authenticated Sales Rep. Reps cannot archive or restore companies.
- Sales Representative Contacts permissions are read, create and update within owned companies; deletion is denied.
- Marketing Manager may read company/contact records and company intent breakdown, but cannot read leads, tasks, notes or activities. Marketing dashboard/reporting is limited to approved campaign metrics and high-intent company count; it does not expose per-rep sales performance.
- Sales roles see only campaign name, dates and status. They cannot read campaign membership, audience details, reporting, attributed lead details through campaign reporting, or manage campaigns.
- Campaign membership and reporting are Admin/Marketing Manager only. Marketing Manager can manage campaigns and read membership/reporting; Admin has global access.
- Notifications are strictly recipient-owned. No role, including Admin, may read another user's notification inbox. Do not notify an actor about their own action: suppress `lead_assigned` when the new assignee is the user performing the assignment; suppress `lead_status_changed` for the user changing the status, but still notify that user's relevant Sales Manager when applicable.
- CRUD means create/read/update/delete subject to schema invariants, company lifecycle, and reassignment constraints. Company archive/restore is separately controlled.
- Leads, Contacts, Activities and Tasks remain hidden when their parent Company is archived, except public tracking behavior explicitly specified in api-contract.md §B11 #3.

## 4. User administration and assignment invariants

- Only Admin approves accounts and assigns/changes roles. Public registration cannot choose a role.
- Admin-only reject, disable, manager assignment and deletion are confirmed.
- User deletion requires an Admin-selected Active compatible replacement. Reassign Companies.ownerId, Leads.assignedTo, Tasks.assignedTo, and direct-report Users.managerId transactionally before deleting the user. Delete the deleted user's own Notifications; do not transfer them.
- If a Sales Manager with direct reports is deleted, demoted or disabled, the single replacementUserId must be an Active Sales Manager. No separate manager replacement input is used.
- Preserve historical actor references including Companies.archivedBy, Users.approvedBy, Leads.notes[].authorId, Leads.createdBy, Tasks.createdBy, and Campaigns.createdBy; API DTOs display “deleted user” when the referenced user no longer exists.
- Admin self-delete and last-Active-Admin deletion/demotion/disable are forbidden.
- Role change or disable also requires a compatible Active replacement when the target has dependent records or direct reports; these operations must not demote, disable or delete the last Active Admin.
- Every Sales Representative has exactly one Active Sales Manager as managerId.
- Admin may assign any eligible Active Sales Rep/Sales Manager as Company owner and Lead assignee. Sales Manager may assign within team/pool, including self where the field permits a Sales Manager; Sales Representatives cannot assign these records.
- Task assignment: Admin may assign to any Active Admin, Sales Manager, or Sales Representative; Marketing Managers are not eligible because they cannot access Tasks. Sales Managers may assign to themselves and their direct-report Sales Representatives. Sales Representatives are forced to self-assignment.
- All roles may filter Leads by campaignId; the filter never expands the records visible to the caller.
- See requirements-v1.0.md §1.1 and Addendum 1 U-01/U-02; database-schema.md §§2.1–2.9 and 3.1; api-contract.md §§A3.10–A3.13 and B11.

## 5. Account status overrides role

| User status | Authentication | Protected HTTP API | Socket.IO |
|---|---|---|---|
| Pending | Deny | Deny | Deny |
| Active | Allow after credential verification | Apply role matrix | Allow after JWT and current Active-status check |
| Rejected | Deny | Deny | Deny |
| Disabled | Deny | Deny and disconnect existing socket | Deny and disconnect existing socket |

Pending, Rejected and Disabled users cannot use protected APIs or sockets. Re-check status and disconnect sockets when status changes.
