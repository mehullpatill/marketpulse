# MarketPulse — Remaining Open Unknowns

Only unresolved items from the Requirements Freeze v1.0 and its confirmed addendum are listed here. U-01 through U-04 are resolved. U-07 is clarified and is not an open unknown.

| ID | Unknown | Why it matters | Decide during |
|---|---|---|---|
| U-05 | What exact fields and validation rules should be used for leads, contacts, and activity metadata? | Schema and API contract. | Schema and API |
| U-06 | What are the exact campaign target calculation rules, particularly for attribution and duplicate enquiries? | Reliable campaign metrics. | Schema and API |
| U-08 | Should the due-date reminder run at 09:00 even when the due date has already passed by that time? | Reminder scheduling edge case. | Implementation |
| U-09 | What exact timezone configuration mechanism should deployment use? | Consistent reminder scheduling across environments. | Implementation |
| U-10 | What is the exact Marketing Manager dashboard scope beyond campaign analytics? | Dashboard authorization and aggregation. | API and implementation |
| U-11 | Which AI feature, if any, will be included in the first release? | Scope and time management. | Implementation |

**Planning note:** The original recommendation was to resolve U-01 through U-04 before finalizing the database schema. Those four items are now resolved in the Requirements v1.0 Addendum.
