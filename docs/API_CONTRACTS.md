
# API contracts

## Implemented FR-01 authentication

Next.js Node.js Route Handlers use verified Supabase sessions to identify callers. POST requests require the configured application origin and a JSON object of at most 4 KiB. Authentication and status responses use private, non-cacheable HTTP headers. The browser receives session cookies through the Auth responses.

| Method and path | Body or query | Success |
| --- | --- | --- |
| POST /api/auth/signup | email, name, role (student or recruiter), organization for Recruiters | Generic confirmation message and fixed verification route |
| POST /api/auth/resend | email | Generic confirmation message |
| POST /api/auth/verify | email, code, password, confirmPassword | Password setup completed and fixed login route |
| POST /api/auth/login | email, password | A current account destination derived from protected database state |
| POST /api/auth/recover | email | Generic recovery message and fixed reset route |
| POST /api/auth/reset | email, code, password, confirmPassword | Password reset completed and fixed login route |
| POST /api/auth/logout | Empty JSON object | Current session revoked, cookies cleared, fixed login route |
| GET /api/auth/status | Current password session | Own status and, for an active account, its role |
| GET /api/auth/accounts | Optional integer offset, Administrator session | Up to 25 accounts with the information needed for review |
| POST /api/auth/provision | email, name, role (teacher or placement_officer), verified = true | Staff provisioning recorded and setup email requested |
| POST /api/auth/approve | target UUID, verified = true, optional requestId UUID | Verified Student or Recruiter approved |
| POST /api/auth/suspend | target UUID, confirmed = true, optional requestId UUID | Eligible non-Administrator account suspended |

Successful JSON responses contain data. Failures contain error.code and error.message. Status codes include 400 for invalid input or unusable code, 401 for missing or invalid authentication, 403 for a forbidden operation or origin, 404 for an unavailable operation or target, 409 for an ineligible transition, 429 for throttling, and 503 for dependency failures.

An approval or suspension retry with the same request ID, action, actor, and target returns the previous successful outcome. An approval request must attest to manual verification. The server reads the applicable role and readiness from the database. The status response contains only status and role. Password setup and recovery use server-side, transient Auth sessions.

## Institutional hierarchy contracts

All paths in the table except the Teacher route are relative to `/api/institution/admin` and require an active Administrator. Node.js Route Handlers use the existing SSR cookie refresh and private, no-store responses. In lists, `q` is a literal search up to 100 characters and `offset` is an integer from 0 to 100000. Lists use a stable order and return `{ data: { items, nextOffset } }` with up to 25 entries. Session, division, subject and assignment lists include `sourceReference` for Administrators. The Teacher allocation route derives ownership from the signed-in session.

| Method and path | Query or body | Response fields or operation |
| --- | --- | --- |
| `GET /branches`, `GET /semesters` | Optional `q` | Branch ID, code and name, or semester ID, number and year level. |
| `GET /sessions` | `q`, `offset`, `status` | ID, name, start and end dates, calculated date status, correction eligibility and `updatedAt`. |
| `POST /sessions`, `PATCH /sessions/{id}` | `name`, `startsOn`, `endsOn` | Create or correct an eligible session. |
| `GET /divisions` | `q`, `offset`, `academicYearId`, `branchId`, `semesterId` | ID, label, linked session, branch and semester, correction eligibility and `updatedAt`. |
| `POST /divisions`, `PATCH /divisions/{id}` | `academicYearId`, `branchId`, `semesterId`, `label` | Create or correct an eligible division. |
| `GET /subjects` | `q`, `offset`, `branchId`, `semesterId`, `status` | ID, code, name, linked branch and semester, `archivedAt`, correction eligibility and `updatedAt`. |
| `POST /subjects`, `PATCH /subjects/{id}` | `branchId`, `semesterId`, `code`, `name` | Create or correct an eligible subject. |
| `POST /subjects/{id}/archive` | `confirmed: true` | Archive an eligible subject. |
| `GET /teacher-options` | `q`, `offset` | ID and display name from eligible Teacher accounts. |
| `GET /assignments` | `q`, `offset`, `academicYearId`, `branchId`, `semesterId`, `divisionId`, `subjectId`, `teacherId`, `status` | Allocation ID, Teacher ID and display name, linked institutional records, `active` and `updatedAt`. |
| `POST /assignments` | `teacherId`, `subjectId`, `divisionId` | Create an inactive allocation. The database derives its context. |
| `POST /assignments/{id}/activate`, `POST /assignments/{id}/deactivate` | `confirmed: true` | Change allocation visibility without changing its identity. |
| `GET /api/institution/me/assignments` | Active Teacher session, optional `offset` | Own current allocation IDs and the linked session name and dates, branch code and name, semester number and year level, division label and subject code and name. |

`PATCH` accepts the complete set of editable fields shown above. Mutations require the configured origin, strict JSON up to 4 KiB and a client-generated UUID `requestId`. Edits and transitions include `expectedUpdatedAt`, copied verbatim from the list result. Creation, correction and activation also require `verified: true` and a `sourceReference` for the institutional source check. Requests with unknown fields, invalid IDs or dates, malformed input or out-of-range filters are rejected.

Session status values are `upcoming`, `current` and `ended`. Subject status values are `available` and `archived`. Assignment status values are `active` and `inactive`, while the session filter provides date context. An active flag alone does not determine Teacher visibility.

Successful mutations return `{ data: { id, requestId } }` with HTTP 201 on creation and 200 on updates. An exact retry uses the same action, request ID, actor and normalized payload and returns the original acknowledgement. Reuse of the same action and request ID for a different actor or payload returns 409. Errors follow `{ error: { code, message } }`. Use 400 for invalid input, 401 for absent or invalid authentication, 403 for a disallowed role, account state or origin, 404 for a missing authorized target, 409 for duplicates, stale versions or ineligible changes, and 503 for a dependency failure.

## FR-02 API contracts

Node.js Route Handlers serve `GET /api/academics/{role}/{resource}` and `POST /api/academics/{role}/{action}`. Role segments are `student`, `teacher` and `administrator`. Each operation checks the FR-01 verified password session, current account state and role. Responses are private and no-store. Lists return `{ data: { items, nextOffset } }` with at most 25 items. An optional `offset` pages results. An optional literal `q` searches Student selectors and verified divisions. A scoped resource requires a UUID `scope` query parameter.

| Role | GET resources | Scope and visible data |
| --- | --- | --- |
| Student | `profile`, `enrollments` | The signed-in Student. Account name and email, own self-reported information, verified enrollment number, and dated placements with derived hierarchy. |
| Student | `registrations`, `marks`, `attendance`, `attendance-totals`, `results` | An owned valid enrollment. Subject and assessment labels, released records, observed attendance totals, and officially issued results. An assessment without a released entry displays its definition and the unavailable observation state. |
| Teacher | `allocations` | The signed-in Teacher's active allocations in current sessions. |
| Teacher | `roster`, `assessments`, `marks`, `attendance` | An eligible owned assignment ID. A minimal registered roster and exactly scoped official records and assessment options. |
| Administrator | `student-options`, `students`, `divisions` | Eligible Student accounts for profile creation, verified student profiles, or institutional division options. |
| Administrator | `enrollments` | A Student academic profile ID. Include scheduled, current, ended and voided placements. |
| Administrator | `subjects`, `assessments` | A division ID. Return matching unarchived subjects or verified assessment definitions. |
| Administrator | `registrations`, `marks`, `attendance`, `results` | An enrollment ID. Include valid, draft and voided records where applicable. |

| Role | POST actions | Target and inputs |
| --- | --- | --- |
| Student | `display_name`, `profile_edit` | The active caller. Send `fullName`, or self-reported `skills`, `interests`, `careerGoals` and `expectedRevision`. |
| Administrator | `student_create`, `student_correct` | Existing account or student profile UUID as `target`, and `enrollmentNumber`. |
| Administrator | `enrollment_create`, `enrollment_correct` | Student profile or placement UUID. Fields are `startsOn`, `endsBefore`, optional `rollNumber`, and `divisionId` for creation. |
| Administrator | `enrollment_close`, `enrollment_void` | Placement UUID. Close uses `endsBefore` and `endReason`, with an optional successor containing `divisionId`, `endsBefore`, and `rollNumber`. Void accepts an optional replacement with these fields plus `studentId` and `startsOn`. |
| Administrator | `registration_create`, `registration_void` | Enrollment with `subjectId` for creation, or a registration UUID to void. |
| Administrator | `assessment_create`, `assessment_correct`, `assessment_void` | Create with `divisionId` and `subjectId`. Create and correct accept `assessmentKey`, `assessmentType`, `title`, `assessedOn` and `maximumMarks`. Correct and void take the assessment UUID. |
| Teacher | `mark_enter`, `mark_correct` | Send `assignmentId`, registration or mark UUID as `target`, `observation`, and optional `obtainedMarks`. Entry also requires `assessmentId`. Observation is `scored`, `absent`, or `unavailable`. |
| Teacher | `attendance_enter`, `attendance_correct` | Send `assignmentId`, registration or attendance UUID, `attendedSessions` and `totalSessions`. Entry also requires `attendedOn`. |
| Administrator | `mark_correct`, `attendance_correct`, `result_create`, `result_correct` | Corrections use a record UUID and new values. Results use `publishedOn`, optional `resultCode`, and any verified `cgpa`/`cgpaScaleMax` and `sgpa`/`sgpaScaleMax` pair. Creation targets an enrollment. |
| Administrator | `mark_release`, `attendance_release`, `result_release`, `mark_void`, `attendance_void`, `result_void` | Record UUID and revision. Release verifies a draft. Void retains the row and excludes it from Student summaries. |

Send `target` for operations tied to an existing row, `requestId`, `verified: true` and a short `sourceReference` for official writes, `expectedRevision` for edits and transitions, and `reason` for correction, closure and voiding. Supply decimal values as strings, integer counts as numbers, and dates in `YYYY-MM-DD`. Student-provided details use their dedicated fields. A recorded zero for marks requires the scored status. Marks are absent from the payload for other observation statuses or represented by null. Official writes return `{ data: { id, requestId } }` with HTTP 201 on creation and 200 otherwise.

All POST operations require the configured origin and strict JSON no larger than 4 KiB. Unknown fields are rejected. Exact authorized retries return the original acknowledgement. Use 400 for invalid input, 401 for invalid sign-in, 403 for role, scope or origin denial, 404 for a missing authorized resource or operation, 409 for a duplicate, stale revision or conflicting state, and 503 for dependency failures. Errors return `{ error: { code, message } }`.

### FR-02 account views

| Account route | Workflow |
| --- | --- |
| `/account/student/academics` | Update authorized personal fields, review current or historical placement, and browse registered subjects, released marks, attendance totals and records, and issued results. |
| `/account/administrator/students` | Verify student profiles and identifiers, manage enrollment and subjects, configure assessments, review and release marks and attendance, record official results, and correct or void eligible records. |
| `/account/teacher/academics` | Select a current allocation and registered student, enter marks or daily attendance for review, and correct eligible earlier entries. |

## Proposed later contracts

Candidate routes (not final): GET /api/dashboard; POST /api/roadmaps; GET /api/learning-recommendations; POST /api/tutor/messages; POST /api/skill-gaps; GET /api/career-recommendations; GET /api/project-recommendations; GET /api/hackathons; GET /api/internships; GET /api/placements; GET /api/companies; GET /api/growth; GET /api/journey.

## FR-06 weak area contracts

Student results, Administrator target versions and assignment-scoped Teacher results use the shared FR-06 projection. [Routes, response schema, status and error codes](WEAK_AREA_DETECTION.md#shared-api-and-teacher-integration)

The Teacher roster, analytics and weak-area workspace pages combine the existing authorized academic readers and FR-06 Teacher reader on the server. Request parameters select a current owned allocation before any academic read. Each existing API and database check also applies to requests made independently of the workspace. [Teacher methodology and view contract](TEACHER_ANALYTICS.md#authorization-and-api)

## FR-05 prediction contracts

| Endpoint | Authorization and contract |
| --- | --- |
| `GET /api/predictions` | Active Student. Lists owned current subject registrations and eligible historical registrations with forecasts. With `registrationId=<uuid>`, returns `{ status, cutoff, modelAvailable, history }` for one owned registration. Another Student's ID and an unknown ID both return `404`. |
| `POST /api/predictions` | Active Student, same origin, rate-limited JSON `{ registrationId, requestId }`. The server resolves the window, source revisions and model. Returns the updated projection and history or an unavailable state. A conflicting retry or changed snapshot returns `409`. Dependency failures return `503`. |
| `POST /api/predictions/models` | Active Administrator, same origin and rate-limited. Requires `action`, `requestId` and `reference`. `stage`, `activate` and `retire` take `modelVersion`. `window` takes division, subject, regime, IST cutoff and closing times, assessment map and feature policy. `window_retire` takes `windowId`. An artifact incompatible with the scope or ineligible for institutional activation is rejected. |
| `POST /v1/predict` | Private authenticated FastAPI contract. `contractVersion`, `featureSchema`, `target`, `modelVersion`, `manifestSha256`, model scope and bounded observations. Output is an estimate and safe coverage factors, or an abstention. |
| `GET /v1/models/{version}` | Private authenticated model inspection for trusted server-side staging and activation. Verifies the exact artifact and returns its manifest, digest and independent operational eligibility. |
| `GET /health/live`, `GET /health/ready` | Private local service probes. Readiness requires a service credential and returns `503` while no cleared artifact can load. |

`modelAvailable` records a compatible active version in the database. Service readiness is evaluated independently. History carries `id`, `created_at`, `cutoff`, `version`, `estimate` and `factors`. An estimate and its factors are null when provenance is superseded. The infrastructure guide records Student states and the deferred Teacher contract. [Setup, statuses and handoff](PERFORMANCE_PREDICTION_INFRASTRUCTURE.md#teacher-integration-contract-for-vivek)

## FR-07 Tutor

Tutor conversation, message and context endpoints are available to the approved local Student pilot. They use live session checks, private responses, ownership checks and same-origin mutations. [Implemented API contracts](AI_TUTOR.md#routes)

## FR-04 Personalized Learning

The private Student and Administrator Route Handlers serve recommendations, plan generation and history, task completion and undo, and verified resource management. [Routes, payloads and error contracts](PERSONALIZED_LEARNING.md#api)
