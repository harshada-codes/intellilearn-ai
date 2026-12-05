# Database schema

## Approved database foundation

The [Phase I report](reference/IntelliLearn_Report.pdf) defines role-aware access and data integrity in §§3.2–3.3, the five actors in §4.3, the logical entities in §4.7 and Figure 4.6, and the institutional hierarchy and access-control baseline in §§A.2.1 and A.2.6. Figure 4.6 places a role and password reference on User, embeds semester and attendance attributes, and repeats academic year as text. The §4.7 narrative describes UserRole, Semester, and AttendanceRecord separately. The foundation keeps identity and credentials in Supabase Auth, normalizes role and semester references, and represents a teacher's session through the assigned division. Attendance design belongs to the academic records milestone.

The [schema migration](../supabase/migrations/20261205144723_create_database_foundation.sql) defines nine tables with UUID primary keys and required columns and foreign keys. Operational tables have database-managed `created_at` and `updated_at` timestamps with time zone. Migration-managed dictionaries have creation timestamps. Foreign keys and teacher allocation lookups use indexes.

| Table | Columns and rules besides the UUID primary key |
| --- | --- |
| `profiles` | The primary key is also a foreign key to `auth.users.id`. `full_name` is nonblank and limited to 200 characters. `account_status` is `pending`, `active` or `suspended` and defaults to `pending`. Email and credentials stay in Auth. |
| `roles` | Unique, fixed role code and unique display name. The five codes are `student`, `teacher`, `placement_officer`, `recruiter` and `administrator`. |
| `user_roles` | `user_id` references `profiles` and is unique, allowing one current assignment per profile. `role_code` references the unique `roles.code`. The pair `(user_id, role_code)` is also a unique foreign-key target for teacher allocations. A profile may exist before it receives a role. |
| `branches` | Unique branch code limited to the six report codes, with a required display name from the report. |
| `academic_years` | Dated institutional sessions with a nonblank, unique session name, finite start and end dates, and an end date after the start date. An inclusive range exclusion constraint rejects overlapping sessions. |
| `semesters` | Unique integer number from 1 through 8. The number determines the stored year level so the two values cannot disagree. |
| `divisions` | Required academic session, branch and semester foreign keys. One row per `(academic_year_id, branch_id, semester_id, label)`. The label is limited to `A` or `B`. |
| `subjects` | Required branch and semester foreign keys, nonblank name and code, and case-insensitive code uniqueness within a branch and semester. Archived subjects retain the same uniqueness scope and historical links. |
| `teacher_assignments` | One row per `(teacher_id, subject_id, division_id)`. A composite foreign key to `user_roles` requires the Teacher role. Composite foreign keys require the subject and division to share a branch and semester and the allocation to use the division's academic session. A referenced division cannot be moved to another session. Allocations default to inactive and require explicit activation. Separate verified teachers may have allocations for the same subject and division. |

An Auth user deletion cascades to their profile and a profile deletion cascades to its role assignment. Allocations restrict deletion or changing the referenced Teacher role, including when an allocation is inactive. Suspension immediately removes foundation access while preserving allocations. A hard deletion or Teacher role change for someone with allocations requires an explicit decision about those records. Other references restrict deletion and key updates while dependent rows exist.

### Permanent configuration

The [configuration migration](../supabase/migrations/20261205144729_configure_database_foundation.sql) installs five roles (Student, Teacher, Placement Officer, Recruiter and Administrator), six branches (COMP, IT, AIDS, MECH, CIVIL and ENTC) and semesters 1–8. Semesters 1–2 map to FE, 3–4 to SE, 5–6 to TE, and 7–8 to BE. A and B are enforced by a division label constraint.

Academic sessions, divisions, subjects, teacher assignments, profiles and user role assignments start empty. Valid division rows require a verified session, branch and semester. Synthetic identities and academic fixtures belong only in the isolated test stack.

## Future academic records proposal

- student_profiles: id, unique user_id, unique enrollment_number, roll_number, admission_year, timestamps.
- student_enrollments: id, student_id, division_id, status, enrolled_at, completed_at; preserve history.
- academic_records: id, enrollment_id, subject_id, assessment_type/name/date, obtained_marks, maximum_marks, recorded_by, timestamps.
- attendance_records: id, enrollment_id, subject_id, date, total_sessions, attended_sessions, recorded_by, created_at.

## Extensions (32 proposed tables)
Academic intelligence: performance_predictions (student/enrollment/model/target/score/input snapshot/date), weak_areas (student/subject/record/topic/score/target/gap/date), subject_targets (subject/assessment/threshold), ml_model_versions (algorithm/dataset/version/metrics/artifact/date).
Learning: semester_roadmaps (enrollment/objectives/status/date), weekly_study_plans (roadmap/week/dates), study_tasks (plan/subject/title/priority/status/due), learning_resources (subject/title/type/URL/source), learning_recommendations (student/resource/weak area/reason/date).
Tutor: ai_conversations (student/subject/title/timestamps), ai_messages (conversation/sender/content/model/date).
Career: skills, student_skills (student/skill/proficiency/verification), career_roles, career_role_skills (role/skill/required proficiency), skill_gap_results (student/role/skill/levels/date), career_recommendations (student/role/reason/date), project_recommendations (student/title/description/difficulty/skills/date).
Opportunities: companies, recruiter_profiles (user/company/verification), hackathons, internships (company), placement_opportunities (company/career role), company_knowledge (company/role/category/content/source), opportunity_recommendations (student/type/exactly one opportunity FK/reason/date).
Growth: student_projects, student_certifications, student_experiences, growth_snapshots (student/enrollment/metrics/date), student_journey_memory (student/event/summary/source/time).
Support: audit_logs, system_settings.

## Future constraints and migration gates

Proposed academic records constraints include 0 ≤ obtained marks ≤ maximum, maximum > 0, 0 ≤ attended sessions ≤ total, and percentages from 0 to 100. The future enrollment and records schema must preserve branch and semester consistency with subjects and allocations. The wider 45-table estimate remains a planning draft. Approval and verification of the nine foundation tables are tracked in the [decision log](DECISION_LOG.md) and [progress log](PROGRESS.md).


## FR-01 account workflows

The [account workflows migration](../supabase/migrations/20261205154931_account_workflows.sql) keeps the nine foundation tables and installs three RLS-enabled tables in the non-exposed intellilearn_accounts schema.

| Table | Responsibility |
| --- | --- |
| onboarding | One request per normalized email, with the requested role, display name, optional Recruiter organization, responsible staff-provisioning actor, bound Auth UUID, and setup timestamp. A private unique constraint serializes the first Administrator request. |
| audit_logs | Append-only administrative events through application operations. Records a request UUID, actor UUID, target UUID, action, and timestamp. A unique action and request combination makes state-change retries safe. |
| rate_buckets | Expiring, keyed attempt counters for a local source and account. Stores no email address or raw client identifier. |

A reservation is bound only to an Auth identity with its matching trusted provisioning reference and email. Profile creation remains pending. Student and Recruiter role assignment, activation, and audit commit together after setup and manual review. Staff receives the authorized role at password setup, and suspension updates status while preserving existing assignments. The audited first Administrator operation is available to the trusted local database operator.

Public-schema functions are invoker wrappers executable only by the service role. They call narrowly granted security-definer functions with empty search paths in the private schema. The nine foundation tables retain their existing table grants and RLS policies. Their role lookup additionally checks confirmed email, a live Auth session, and the signed password authentication method. Generated TypeScript types include the wrapper signatures.

## Institutional hierarchy management

Reuse the six hierarchy tables and their UUIDs, composite foreign keys and uniqueness rules. COMP, IT, AIDS, MECH, CIVIL and ENTC and their names are migration-managed. Semesters 1–2 map to FE, 3–4 to SE, 5–6 to TE and 7–8 to BE. The allowed division labels are A and B. Verify operational input against the appropriate institutional source. The Administrator attests to that check before creation, correction or activation.

| Record | Management rules |
| --- | --- |
| Branches and semesters | Browse and filter the six configured branches and eight semesters. Changes to the dictionaries require a reviewed migration. |
| Academic sessions | Create a verified current or upcoming session with a trimmed, unique name and two finite calendar dates in `YYYY-MM-DD` format. Require `ends_on > starts_on`. PostgreSQL rejects overlapping inclusive date ranges, including concurrent writes. Correct values while the session has no divisions and has yet to end. Freeze dates and name once the first division exists. Retain ended sessions for Administrator review. |
| Divisions | Create verified A or B rows for a current or upcoming session, branch and semester. Keep the existing uniqueness constraint for that combination. Correct an unused division's scope or label only while its source and destination sessions have yet to end. Preserve every division referenced by any allocation, including inactive ones. |
| Subjects | Create from a verified code and name for a branch and semester. Trim input and keep case-insensitive code uniqueness within that scope. Allow corrections before the first allocation. Archive with a timestamp after active allocations in current or upcoming sessions have been deactivated. Keep historical references and reserve the archived code in its scope. |
| Teacher allocations | Create inactive for a current or upcoming session using the Teacher, subject and division UUIDs. Derive branch, semester and session from the division and require the subject to match. Confirm the target has an active profile, a confirmed email and the database Teacher role. Activate only in the current session after confirming the timetable. Deactivate by setting `active` to false and reuse the same row for a later eligible activation. Preserve the assignment identity and make ended sessions' assignments read-only. |

Use the existing uniqueness of Teacher, subject and division for duplicate prevention. The same subject and division may have distinct eligible Teachers. A Teacher needs neither an open browser session nor a manually entered identity to be eligible. The selector uses accounts already verified and provisioned through FR-01.

The [additive migration](../supabase/migrations/20261205172520_institutional_management.sql) adds `subjects.archived_at`, `source_reference` on the four operational hierarchy tables, an inclusive `daterange` exclusion constraint and the management RPCs. Existing records can have a null source reference. New writes and eligible corrections require a nonblank source reference up to 200 characters. The activation event records the verified timetable reference in the audit log. Existing table grants and foreign keys are preserved and the Teacher RLS helper excludes archived subjects. Transactions lock and recheck relevant rows so a race with suspension, archival or creation of a child record cannot bypass validation. The session date freeze protects Teacher visibility because the foreign keys reference session IDs. The migration preserves account, role, onboarding and audit rows. [PostgreSQL range exclusion constraints](https://www.postgresql.org/docs/17/rangetypes.html#RANGETYPES-CONSTRAINT)

The existing private audit action allowlist includes institutional changes and the audit table has nullable event details. Each successful state change appends an event in the same transaction with the authenticated actor UUID, target UUID, action, request UUID, timestamp and changed fields. Normalized request fields identify exact retries. Source references are short identifiers supplied by the Administrator. Audit data is private, and prior account events retain their original fields. [Function permission guidance](https://supabase.com/docs/guides/database/functions#function-privileges)

One academic session can contain both semesters of an academic year. Semester-specific calendar windows, historical backfill and early session or division withdrawal are deferred. The current subject schema stores a syllabus or pattern identifier as part of the source reference when available. A distinct historical definition with the same code in the same branch and semester requires a separately approved syllabus revision design.
