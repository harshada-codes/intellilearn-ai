# Role permissions

## Approved foundation rules

The [Phase I report](reference/IntelliLearn_Report.pdf) describes role responsibilities in §§4.3 and 5.2.1 and requires restricted access in §§3.3, A.2.6 and A.3.8. This matrix defines row access for the nine foundation tables.

| Caller | Allowed reads | Allowed writes through the Data API |
| --- | --- | --- |
| Signed-out, anonymous Auth user, or session without an active profile and current role | None. | None. |
| Student | Own profile, own role assignment and its matching role definition. | Own profile's `full_name` only. |
| Teacher | Own profile, own role assignment and its matching role definition. Own active allocations for an in-session division, plus only their linked subjects, divisions, branches, semesters and academic sessions. | Own profile's `full_name` only. |
| Placement Officer or Recruiter | Own profile, own role assignment and its matching role definition. | None. |
| Administrator | All rows in the nine foundation tables for account and institutional oversight. | None. Administrative mutations use authorized server operations. |

An in-session allocation falls between the session's start and end dates, inclusive, in the institution's `Asia/Kolkata` time zone. Expired, future and inactive allocations grant no teacher access. Historical teacher access requires a future explicit authorization rule. Teachers gain no access to other people's profiles. Student access to class-specific records depends on a future verified enrollment.

### Database enforcement

- RLS protects all nine tables. Table grants allow `authenticated` to select policy-visible rows and update only `profiles.full_name`. The profile update policy checks active role and ownership before and after the edit. Signed-out and service-role API requests have no grants on the foundation tables. [Supabase RLS and grants](https://supabase.com/docs/guides/database/postgres/row-level-security)
- The database checks the verified Auth UID, confirmed email, live session, signed password authentication method, current profile status, and role. Pending, suspended, revoked, and OTP-only sessions have no foundation access. Editable user metadata cannot grant access.
- The two read-only `SECURITY DEFINER` functions use an empty search path and fully qualified names in `intellilearn_private`. Only `authenticated` has execution grants for policy evaluation. The schema is outside the Data API, with no schema access granted to application roles. The role lookup is bound to the calling Auth UID and session, and rejects anonymous identities. The allocation lookup additionally checks the Teacher role, owner, activation and session dates. The institutional read policies depend on eligible allocations through a nonrecursive path. [Supabase guidance on security-definer functions](https://supabase.com/docs/guides/database/postgres/row-level-security#use-security-definer-functions)
- Trusted local database operator access handles the reviewed migrations and isolated fixture provisioning. Institutional writes through the application use database-checked, server-only functions. Ordinary sessions cannot change account status, grant roles or modify institutional tables through the Data API.

## Implemented account workflow permissions

- Public applicants can request Student or Recruiter onboarding. Confirming email and setting a password permits access to their own pending status and logout. An Administrator must verify enrollment or affiliation against the approved source before authorizing access.
- An active Administrator may provision Teacher and Placement Officer accounts after checking authorized faculty or appointment records. The recipient verifies email and sets a password before the preauthorized role activates.
- An active Administrator may approve verified Student and Recruiter applications and suspend eligible non-Administrator accounts. Each change checks the actor and live session and records an audit event in the same transaction.
- A suspended user may access only the limited account status and sign out. The first Administrator requires trusted local Docker/PostgreSQL access and verified control of a dedicated mailbox. Reactivation, general role changes, further Administrator provisioning, and record deletion require separate approval.

## Institutional hierarchy permissions

| Caller | Institutional access |
| --- | --- |
| Active Administrator | Browse current, upcoming, archived and historical institutional records. Manage authorized operational records through server operations. Search eligible Teacher accounts by display name and select by account UUID. |
| Active Teacher | Read only their own active allocations for dates within the linked session, inclusive in `Asia/Kolkata`, and the branch, semester, division, session and unarchived subject linked to those allocations. |
| Student, Placement Officer, Recruiter, pending, suspended, unassigned or signed-out caller | No institutional management or allocation view. |

Institutional reads use the request-scoped Supabase client and restrictive RLS. Account pages and each API handler verify the password-authenticated session and database-backed role and status. Proxy refreshes cookies. Writes and the limited Teacher selector use server-only, service-role invoker wrappers. The definer functions in the non-exposed account schema have an empty search path and each operation reuses the database Administrator and live-session check. The server supplies the verified actor and session UUIDs. Direct table writes and public or authenticated execution of the management RPCs are denied. [Supabase function permissions](https://supabase.com/docs/guides/database/functions#secure-a-database-function)

The existing policy defines current by academic session dates plus assignment activation. If one session spans both semesters, the Administrator uses the verified timetable to keep later-semester assignments inactive until teaching starts. The report leaves term-level access dates unspecified. Suspension immediately removes Teacher access on the next request with the same session and preserves their assignment history.

## Future module permissions draft

Students would read their own records and private AI history. Teachers would read approved records for allocated divisions and subjects, with marks and attendance mutations subject to separate approval. Placement officers would access approved placement information. Recruiters would access their own company and approved opportunities. Administrative roles would manage accounts and hierarchy through approved server operations. Access to private AI history and student information requires a separate policy. Marks ownership and recruitment disclosure are still open.
