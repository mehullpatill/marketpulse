# MarketPulse — Open Unknowns

**Status:** Updated with Requirements v1.0 Addendum 2 · 7 December 2026

All tracked unknowns U-08 through U-13 are closed. U-01 through U-07 were already resolved. **No open requirements or architecture unknowns remain.**

| ID | Confirmed decision | Status |
|---|---|---|
| U-08 | Reminder eligibility compares calendar dates in the application timezone. A task due today receives its 09:00 reminder even if its due time has passed. | **Closed** |
| U-09 | Read `APP_TIMEZONE` for all scheduler and application date calculations; default to `Asia/Kolkata`. | **Closed** |
| U-10 | Marketing Manager dashboard shows campaign totals, active campaigns, enquiries and conversion rate per campaign, attributed leads by status, and high-intent company count; no per-rep sales performance. | **Closed** |
| U-11 | First AI feature is a read-only, permission-scoped account summary, after all core milestones pass testing. No AI package or code before that milestone. | **Closed** |
| U-12 | Normalize submitted email domain and match active `Company.domain`; choose the oldest active match. If none matches, create an unowned Prospect, Contact, and unassigned `website_form` Lead. Archived companies are excluded; optional firmographic fields remain unset; Contact email deduplication is outside this company-association rule. | **Closed** |
| U-13 | Express serves the built React app and API from one origin. Demo website may be separate and calls only the public tracking endpoint through exact-origin CORS, without cookies. Any long-lived Node.js host is acceptable; keep startup catch-up and do not rely on a sleeping host. | **Closed** |

The hosting provider may be selected later from hosts that support a long-lived Node.js process. This is a procurement/deployment choice, not an unresolved architecture requirement.
