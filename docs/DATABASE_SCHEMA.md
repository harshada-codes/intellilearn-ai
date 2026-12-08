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

## FR-02 Student Academic Profile

### Report requirements

FR-02 requires maintaining student profiles and relevant academic records. Section 5.2.2 names personal information, branch, division, academic year, semester, CGPA, semester-wise and subject-wise marks, attendance where available, skills, interests and career goals. The §4.7 narrative links academic records to students, semesters and subjects and describes attendance separately. Figure 4.6 embeds attendance in the academic record and placement in the student profile. The approved model stores separate attendance and dated placements. Annexure A.3 defines normalization from original marks and maxima. [FR-02](reference/IntelliLearn_Report.pdf#page=32) · [Profile fields](reference/IntelliLearn_Report.pdf#page=56) · [Database narrative and ER diagram](reference/IntelliLearn_Report.pdf#page=53) · [Academic model](reference/IntelliLearn_Report.pdf#page=72)

### Implemented schema

The additive migration creates seven academic tables, expanding the original four-table draft with subject registration, configurable assessment definitions and issued results. Supabase Auth owns credentials and email, `profiles` owns display name, and the existing hierarchy supplies session, branch, semester and division. The approved lifecycle uses database-managed UUIDs, created and updated timestamps, and revision counters. Preserve all existing rows through upgrade. [FR-02 migration](../supabase/migrations/20261205182400_student_academic_profile.sql) · [Approval](DECISION_LOG.md#fr-02-approval-and-implementation)

| Table | Fields and relationships in addition to the UUID, revision and timestamps |
| --- | --- |
| `student_profiles` | One `user_id` per existing profile and Student role. The verified `enrollment_number` is a unique, trimmed, case-preserved string with no assumed institutional format. `skills`, `interests` and `career_goals` are optional self-reported information. The account link is immutable. |
| `student_enrollments` | `student_id` and `division_id` foreign keys, a finite `starts_on` and exclusive `ends_before` within the academic session, optional `roll_number`, optional closure reason and `voided_at`. A range exclusion constraint prevents overlapping valid placements for one Student. |
| `enrollment_subjects` | `enrollment_id` and `subject_id` foreign keys. One valid registration per pair, including verified electives. Branch and semester must match the enrolled division. `voided_at` retains erroneous links for review. |
| `assessments` | `division_id`, `subject_id`, source-defined `assessment_key`, `assessment_type`, title, `assessed_on`, exact positive `maximum_marks` and `voided_at`. One valid definition per division, subject and sitting identifier. The definition freezes once any marks reference it. A separate verified sitting preserves a reassessment as a separate observation. |
| `academic_records` | `enrollment_subject_id`, `assessment_id`, the original `recorded_by_assignment_id`, `observation`, exact `obtained_marks` when scored, `released_at` and `voided_at`. The assessment owns the date and maximum. The assignment owns the original recorder. One valid mark per registration and assessment. |
| `attendance_records` | `enrollment_subject_id`, original `recorded_by_assignment_id`, `attended_on`, integer `attended_sessions`, integer `total_sessions`, `released_at` and `voided_at`. One valid observation per registration and date. Accept `0/0` when zero sessions were expected. Accept `0/n` when the record shows absence. |
| `enrollment_results` | `enrollment_id`, official issue date `published_on`, optional institution-supplied `result_code`, optional `cgpa` and `cgpa_scale_max`, optional `sgpa` and `sgpa_scale_max`, local `released_at` and `voided_at`. At least one official value must be supplied. Each grade requires its positive original scale and must lie between zero and that maximum. One valid official result per enrollment. |

Academic foreign keys restrict key updates and deletion. The indexes support roster lookup, per-Student history and foreign-key joins. Parent guards freeze referenced definitions and the original Teacher allocation identity while allowing allocation activation changes. Transactions lock the relevant scope during writes. The student role reference prevents an Auth or role cascade from deleting linked history. The enrollment interval can end on the day after the session's inclusive last day. Determine the current calendar day in `Asia/Kolkata`. No roll-number reuse rule or grading precision beyond input bounds was inferred from the report. [PostgreSQL constraints](https://www.postgresql.org/docs/17/ddl-constraints.html) · [Range exclusion constraints](https://www.postgresql.org/docs/17/rangetypes.html#RANGETYPES-CONSTRAINT)

### Enrollment, publication and correction lifecycle

- An Administrator creates the academic profile for an active confirmed Student. Verify each placement and subject registration against the institutional source. Compare the effective dates to distinguish scheduled, current and ended placements. For a manual transfer or semester change, close the previous placement at the supplied boundary and create the verified successor atomically. Previous registrations and observations remain attached to their original placement. A shortened period must still contain valid observations. An unused placement can be corrected. A voided erroneous placement can be replaced in the same transaction after its valid dependent observations and results have been addressed.
- Eligible Teachers enter marks and daily attendance for active allocations and current registered students. Observations must fall within the placement and on or before the institution's current day. Marks distinguish a scored value including zero, explicit absence, and unavailable marks. An assessment without a released observation has a separate display state. Attendance with no record remains unavailable. The displayed percentage uses the observed numerator and denominator and is unavailable when zero sessions were expected.
- New marks, attendance and issued results begin awaiting review. An Administrator verifies the source and releases an eligible revision. A correction to a released record withdraws it from the Student view and requires a fresh release. Teacher corrections are limited to their original records within an eligible current assignment and enrollment. Verified historical corrections and voids require Administrator authority, a source reference and a reason. The application has no academic deletion operation.
- Official changes and the private audit event commit together. Events include actor, affected row, action, request ID, timestamp, relevant revisions and before/after values, source, and correction reason. Store the successor in the same transition event when supplied. Store a payload fingerprint for exact retries. Self-reported fields are excluded from official audit snapshots. Current values remain in the records and earlier releases and corrections remain in audit history.

### Machine Learning readiness

The model retains exact observed marks, maximum marks, assessment identity and type, occurrence dates, academic placement, attendance numerators and denominators, officially issued grades, and release and correction history. These fields support point-in-time selection and semester grouping with original values. Derived score percentages are display values. Future work requires verified dataset provenance and coverage, access approval, a prediction target and observation cutoff, missing-value and retake treatment, assessment and syllabus comparability, a leakage-safe split by time and Student, and evaluation on held-out data. Overall weighting and topic-level analysis require verified weight or topic data. The milestone includes no predictions or model metrics. [Academic normalization and inputs](reference/IntelliLearn_Report.pdf#page=73) · [Evaluation model](reference/IntelliLearn_Report.pdf#page=75)

## Extensions (32 proposed tables)
Academic intelligence includes on-demand weak area results and private versioned `subject_targets`. Historical weakness snapshots remain a future proposal. FR-05 model and forecast infrastructure is described below. [FR-06 relationships and provenance](WEAK_AREA_DETECTION.md#data-model-and-access)
Learning: semester_roadmaps (enrollment/objectives/status/date), weekly_study_plans (roadmap/week/dates), study_tasks (plan/subject/title/priority/status/due), learning_resources (subject/title/type/URL/source), learning_recommendations (student/resource/weak area/reason/date).
Tutor: ai_conversations (student/subject/title/timestamps), ai_messages (conversation/sender/content/model/date).
Career: skills, student_skills (student/skill/proficiency/verification), career_roles, career_role_skills (role/skill/required proficiency), skill_gap_results (student/role/skill/levels/date), career_recommendations (student/role/reason/date), project_recommendations (student/title/description/difficulty/skills/date).
Opportunities: companies, recruiter_profiles (user/company/verification), hackathons, internships (company), placement_opportunities (company/career role), company_knowledge (company/role/category/content/source), opportunity_recommendations (student/type/exactly one opportunity FK/reason/date).
Growth: student_projects, student_certifications, student_experiences, growth_snapshots (student/enrollment/metrics/date), student_journey_memory (student/event/summary/source/time).
Support: audit_logs, system_settings.

The wider 45-table estimate remains a planning draft. Milestone approvals and verification are tracked in the [decision log](DECISION_LOG.md) and [progress log](PROGRESS.md).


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

## FR-05 prediction infrastructure

| Private relation | Purpose |
| --- | --- |
| `prediction_windows` | Source-backed, versioned division and subject cutoff, closing time, assessment regime, approved sitting map and feature policy. One current window per offering. |
| `ml_model_versions` | Version and subject, compatible assessment regime and feature schema, exact manifest digest, dataset and evaluation provenance and lifecycle state. One active model per subject and regime. |
| `performance_predictions` | Immutable estimate and safe input factor summary with registration, window, model, cutoff, timestamp, input revision references, digest and request ID. The registration supplies enrollment and Student ownership. A superseded forecast retains the recorded estimate in private history and withholds it from the Student projection. |

The `intellilearn_prediction` schema is outside the exposed Data API. RLS is enabled with no client table grants. Three service-only public wrappers route to private functions that verify live actor, role and scope. The migration adds lifecycle actions to the existing audit allowlist without rewriting academic or account data. [Migration](../supabase/migrations/20261206090233_performance_prediction.sql) · [FR-05 access](ROLE_PERMISSIONS.md#fr-05-prediction-access)

## FR-07 private conversations

The additive Tutor migration creates `ai_conversations`, `ai_messages` and content-free `request_receipts` in the private `intellilearn_tutor` schema. Conversation ownership is tied to an active Student profile. Constraints keep each turn's two messages and request IDs unique within the conversation. RLS and function grants deny direct application roles. The server's narrow RPC checks live ownership and session state, and the scheduled retention function purges expired conversations. [Storage and privacy rules](AI_TUTOR.md#data-privacy-and-failure-behavior)

## FR-04 Personalized Learning

The private `intellilearn_learning` schema stores `study_plans`, `study_tasks` and `learning_resources`. It links owner and enrollment to a plan, a plan and registration to each task, and an exact academic subject to versioned verified resources. The plan retains FR-06 evidence versions and the scheduling inputs. Current recommendations are computed on demand. [Relationships and lifecycle](PERSONALIZED_LEARNING.md#resource-management-and-access)
