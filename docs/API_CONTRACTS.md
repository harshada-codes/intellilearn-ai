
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

## Proposed later contracts

Candidate routes (not final): GET /api/me; GET /api/branches; GET /api/subjects; GET /api/students/me; GET /api/students/me/academic-records; POST /api/academic-records (authorized writers only); POST /api/attendance-records; POST /api/predictions; GET /api/predictions; GET /api/weak-areas; GET /api/dashboard; POST /api/roadmaps; GET /api/learning-recommendations; POST /api/tutor/messages; POST /api/skill-gaps; GET /api/career-recommendations; GET /api/project-recommendations; GET /api/hackathons; GET /api/internships; GET /api/placements; GET /api/companies; GET /api/growth; GET /api/journey.
Private ML service proposed POST /predict with validated feature vector/model version; response predicted score, target, model version; no personal identifiers needed. Exact payloads, auth, resource IDs, filters and write policies must be specified at each milestone. No prediction if missing model or insufficient inputs.
