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

## FR-02 permissions

The report provides for Student self-access, authorized Teacher access and Administrator oversight. The developer approved the following implementation, including explicit Administrator release before Student access to official marks, attendance and issued results. [Report access control](reference/IntelliLearn_Report.pdf#page=92) · [Approved workflow](DECISION_LOG.md#fr-02-approval-and-implementation)

| Caller | FR-02 reads | FR-02 writes |
| --- | --- | --- |
| Active Student | Own identity, student-provided fields, official placement and subject history, and own released marks, attendance and official results. | Existing display name and approved self-reported skills, interests and career goals. |
| Active Teacher with eligible assignment | Exactly scoped current roster, assessments, marks and attendance, including draft entries. | Enter authorized marks and attendance. Correct their own eligible entries while the assignment and enrollment remain current. |
| Active Administrator | Official identity, placements and academic records including drafts and voided rows. | Maintain verified profiles, enrollments, registrations, assessment definitions and issued results. Correct, release or void eligible official records. |
| Teacher without an eligible assignment, Placement Officer, Recruiter, signed-out, pending, suspended, unassigned, revoked or OTP-only caller | No protected FR-02 data. | No FR-02 operations. |

The Teacher scope binds the actor, current active assignment, division, subject, session and an eligible current registration. The Student owns the academic record through the enrollment and subject registration. The original Teacher remains identified by the immutable assignment reference. The roster discloses only the name, registration ID and assigned roll number. The academic module's Administrator views omit self-reported skills, interests and career goals. A suspended student's academic history remains available to authorized staff while account access is revoked immediately.

All seven tables enable RLS and explicit SELECT-column grants. Students can read only their own eligible rows, with released status required on official observations and results. Teachers have only allocation-scoped direct access. Foundation profile and catalog table policies stay in place. Private checks validate exact ownership and assignment scope. Source references and correction history stay in the private audit table. The server-only read RPC returns whitelisted roster names, joined hierarchy labels, and fields restricted to the caller. It rechecks the live session and authorized role and scope in the database.

Node handlers check identity, role, expected application origin for writes, and input. Base-table mutation privileges are revoked on the seven tables. The service-only invoker wrappers call narrowly granted private functions with empty search paths. The write transaction rechecks actor state and assignment scope under locks. The verified actor, session and teacher assignment provenance are derived from server and database state. Users have no direct execution grants on the academic RPCs. [Supabase Data API grants and RLS](https://supabase.com/docs/guides/api/securing-your-api) · [Verification](TESTING_STRATEGY.md#fr-02-verification)

## Future module permissions draft

Private AI history, placement records, company and opportunity records, recruitment disclosures and academic dataset access require separate permissions.

## FR-05 prediction access

Active Students can request and view forecasts for their own eligible registrations. Administrators can configure verified offering windows and manage trusted model versions. Individual Student estimates are outside the Administrator model management projection. Teacher prediction access requires separate approval. Placement Officers and Recruiters have no prediction permission. Anonymous, revoked, OTP-only, pending and suspended sessions cannot access the prediction workflow. Backend routes and database functions enforce access independently of navigation and user-editable metadata. [Integration and Teacher scope](PERFORMANCE_PREDICTION_INFRASTRUCTURE.md#teacher-integration-contract-for-vivek)

## FR-06 weak area access

Students read their own current registered subjects. Administrators manage target configurations and source provenance. Teachers read released results for one current roster registration in their own active assignment. [FR-06 permission matrix](WEAK_AREA_DETECTION.md#data-model-and-access)

The Teacher workspace aggregates only the existing FR-06 results for one eligible assignment. Observed academic analytics uses released marks and attendance within the same assignment boundary. The draft record workflow remains available through Academic records under FR-02. [Teacher authorization and privacy boundaries](TEACHER_ANALYTICS.md#authorization-and-api)

## FR-04 Personalized Learning

Active Students can read and manage their own eligible plans and tasks. Active Administrators manage the verified subject resource catalog through audited operations. Academic evidence retains the existing publication and role restrictions, and FR-04 plan access is limited to the owning Student. [Permission matrix](PERSONALIZED_LEARNING.md#resource-management-and-access)
