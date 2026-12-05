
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

## Proposed later contracts

Candidate routes (not final): GET /api/me; GET /api/branches; GET /api/subjects; GET /api/students/me; GET /api/students/me/academic-records; POST /api/academic-records (authorized writers only); POST /api/attendance-records; POST /api/predictions; GET /api/predictions; GET /api/weak-areas; GET /api/dashboard; POST /api/roadmaps; GET /api/learning-recommendations; POST /api/tutor/messages; POST /api/skill-gaps; GET /api/career-recommendations; GET /api/project-recommendations; GET /api/hackathons; GET /api/internships; GET /api/placements; GET /api/companies; GET /api/growth; GET /api/journey.
Private ML service proposed POST /predict with validated feature vector/model version; response predicted score, target, model version; no personal identifiers needed. Exact payloads, auth, resource IDs, filters and write policies must be specified at each milestone. No prediction if missing model or insufficient inputs.
