# Role permissions

## Approved foundation rules

The [Phase I report](reference/IntelliLearn_Report.pdf) describes role responsibilities in §§4.3 and 5.2.1 and requires restricted access in §§3.3, A.2.6 and A.3.8. This matrix defines row access for the nine foundation tables.

| Caller | Allowed reads | Allowed writes through the Data API |
| --- | --- | --- |
| Signed-out, anonymous Auth user, or session without an active profile and current role | None. | None. |
| Student | Own profile, own role assignment and its matching role definition. | Own profile's `full_name` only. |
| Teacher | Own profile, own role assignment and its matching role definition. Own active allocations for an in-session division, plus only their linked subjects, divisions, branches, semesters and academic sessions. | Own profile's `full_name` only. |
| Placement Officer or Recruiter | Own profile, own role assignment and its matching role definition. | None. |
| Administrator | All rows in the nine foundation tables for account and institutional oversight. | None until the administrative workflow is approved. |

An in-session allocation falls between the session's start and end dates, inclusive, in the institution's `Asia/Kolkata` time zone. Expired, future and inactive allocations grant no teacher access. Historical teacher access requires a future explicit authorization rule. Teachers gain no access to other people's profiles. Student access to class-specific records depends on a future verified enrollment.

### Database enforcement

- RLS protects all nine tables. Table grants allow `authenticated` to select policy-visible rows and update only `profiles.full_name`. The profile update policy checks active role and ownership before and after the edit. Signed-out and service-role API requests have no grants on the foundation tables. [Supabase RLS and grants](https://supabase.com/docs/guides/database/postgres/row-level-security)
- The database checks the verified Auth UID against current profile status and role on each request. Pending and suspended users lose foundation access even while their access token is valid. Auth session revocation is separate. Editable user metadata cannot grant access.
- The two read-only `SECURITY DEFINER` functions use an empty search path and fully qualified names in `intellilearn_private`. Only `authenticated` has execution grants for policy evaluation. The schema is outside the Data API, with no schema access granted to application roles. The role lookup uses only the calling Auth UID and rejects anonymous identities. The allocation lookup additionally checks the Teacher role, owner, activation and session dates. The institutional read policies depend on eligible allocations through a nonrecursive path. [Supabase guidance on security-definer functions](https://supabase.com/docs/guides/database/postgres/row-level-security#use-security-definer-functions)
- Trusted local database operator access handles the reviewed migrations and isolated fixture provisioning. Administrator sessions cannot change account status, grant roles, or modify institutional data through the Data API.

## Approved provisioning requirements for future implementation

The first Administrator must be provisioned through a trusted administrative operation. Student registration requires account approval. Teacher and Placement Officer accounts require authorized administrative provisioning. Recruiter registration requires Administrator verification. Profiles start pending and a provisioned Auth identity has no automatic role. Local signup is disabled and the foundation installs no registration or administrative workflow. Audit, retention, hard deletion and Auth session revocation remain future work.

## Future module permissions draft

Students would read their own records and private AI history. Teachers would read approved records for allocated divisions and subjects, with marks and attendance mutations subject to separate approval. Placement officers would access approved placement information. Recruiters would access their own company and approved opportunities. Administrative roles would manage accounts and hierarchy through approved server operations. Access to private AI history and student information requires a separate policy. Marks ownership and recruitment disclosure are still open.
