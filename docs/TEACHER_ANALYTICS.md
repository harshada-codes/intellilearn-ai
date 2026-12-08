# Teacher academic analytics

Teacher analytics implements the approved FR-02, FR-06 and FR-16 examination scope on observed academic records. Harshada owns the Student and Teacher modules, shared architecture, migrations, security and integration. [Phase A proposal and report references](TEACHER_ANALYTICS_PROPOSAL.md)

## Teacher workspace

| View | What to do |
| --- | --- |
| **Overview** and **My allocations** | Review current teaching allocations and open the scoped roster or insights. Open Academic records to enter or correct marks or attendance through the existing management workflow. |
| **Student roster** | Select an assigned subject and division. Search the full current roster by name or roll number, then open a Student’s dated marks or weak-area finding. |
| **Academic analytics** | Open Assessment marks for one verified sitting, Student marks for dated scores, Attendance for a date window, or Division summary for the subjects assigned to you in that division and session. |
| **Weak area insights** | Review the assignment summary or select a Student for the exact benchmark, observed percentage, applicable target, percentage-point gap and evidence limitations. |

The workspace uses the existing Light, Dark and System settings. Numerical values remain readable in tables alongside visual comparisons. The existing Academic records area shows authorized drafts and corrections. Analytics uses observations with a current release and excludes voided records. An Administrator publishes an observation through the existing workflow. A correction withdraws that release until verification and re-release.

## Calculation rules

- **Marks.** A numeric release contributes `100 × earned marks ÷ verified maximum`. Raw marks and maxima remain visible. Same-sitting figures show scored and released counts and the arithmetic mean of scored percentages. The distribution assigns released numeric scores to four intervals using exact decimal boundaries before rounding for display. These intervals carry no academic classification. Zero is a numeric score. Absence, marks unavailable, no released observation and a pending assessment have distinct displays.
- **Attendance.** Use the selected inclusive IST date window and sum released attended and expected sessions, then divide the sums. Coverage shows observed Student-days and the number of current Students with observations. A positive denominator with zero attended yields 0%. Released rows with zero expected show the original counts and “No sessions expected.” Missing rows contribute neither sessions nor absences. The division view uses the available current-session attendance for each offering.
- **Division and dated results.** Division summaries report each assigned offering separately. A released mark count can include multiple sittings per Student. The roster denominator describes current registrations. The projection lacks placement dates for determining whether a given Student was expected to sit a past assessment. Dated scores preserve sitting names, dates and maxima. A future trend needs an institutionally verified comparable series, an approved scoring-scale and retake treatment, and consistent cohort or Student coverage. Equal assessment names, types or normalized scales alone do not establish equivalence.
- **FR-06.** The assignment summary counts the single-registration results returned by FR-06. It shows all current eligible Students and separate counts for weakness, target met, insufficient evidence and no applicable target. Both unavailable states remain outside the target-met count. A summary requires a complete roster and consistent benchmark and target versions. Each individual finding comes from one verified benchmark. Displayed values use the engine’s reported percentage, gap, status and reason. [FR-06 methodology and response](WEAK_AREA_DETECTION.md)

## Authorization and API

The three workspace pages are `/account/teacher/roster`, `/account/teacher/analytics` and `/account/teacher/weak-areas`. They require an active Teacher with a live password session. A URL assignment is resolved through the existing RLS-scoped allocation service before reading any registration or observation. The FR-02 and FR-06 readers independently check the assignment, subject, division, current placement and current academic session. The pages are private and use no-store responses. Private Student Tutor conversations, study plans and forecasts follow their existing owner-only operations. Python and Gemini are outside the Teacher request path.

The pages use the existing server implementations behind `GET /api/academics/teacher/{roster,assessments,marks,attendance}?scope=<assignmentId>&offset=<offset>` and `GET /api/weak-areas/teacher?assignmentId=<uuid>&registrationId=<uuid>`. Search is applied on the server before paging the roster display. No migrations, grants, public endpoints or dependencies were added. [Academic API contracts](API_CONTRACTS.md#fr-02-api-contracts) · [Role permissions](ROLE_PERMISSIONS.md#fr-02-permissions)

The implementation is designed for the local examination workload. Reads have bounds of 250 allocations, 500 roster or assessment rows per allocation, and 5,000 mark or attendance rows per allocation. Division summaries cover up to 20 assigned offerings and FR-06 summaries up to 250 registrations. It withholds figures if the read is incomplete, encounters duplicate page IDs, detects an out-of-roster observation or detects inconsistent FR-06 versions or a changed roster. Existing reads are live, so simultaneous record edits can still make separate reads reflect different instants. A larger workload or transactional snapshots would need a reviewed scoped read projection.

## Examination walkthrough

**Working stack with genuine empty states.** Use a genuine authorized Teacher account if one is available. Open My allocations, Student roster, Academic analytics, and Weak area insights. With no assignment, expect the no-current-allocations message. With an allocation and no records, show the roster, assessment or attendance empty states that apply. A current registration without a target shows Target unavailable. As of the latest recorded working-stack verification, current enrollments, registrations and targets were empty. Genuine examination data and a verified Teacher demonstration account still need confirmation. This milestone does not provision any of them.

**Disposable illustrated walkthrough.** Use a distinct local Supabase project with separate loopback ports, a fresh migration replay and disposable verified-role accounts. Clearly label the environment and its records illustrative. Provision an Administrator and a Teacher, then use the existing institutional and academic workflows to create one active allocation and several registered Students, a benchmark with a verified maximum for the fixture, a separate sitting with a different maximum, and subject-day attendance. Release a numeric zero, a second scored observation, an absence, and attendance records with positive and zero denominators. Leave one observation pending review and one unrecorded. Configure an illustrative **Learning target** for one offering and leave a second offering without a target.

1. Sign in as the illustrative Teacher. Open My allocations, select the offering, search by roll number and open the Student’s dated scores.
2. In **Assessment marks**, verify the scores, distribution and coverage for the same sitting. Show the absence and missing release distinctly from the actual zero.
3. In **Attendance**, compare raw attended and expected counts for the same date window. Change that window. Open **Division summary** and explain the per-offering counts.
4. In **Weak area insights**, review the assignment counts and one individual benchmark, then show an insufficient-evidence finding and the offering with no target. Repeat the navigation with Gemini and Python offline. Use the development database only for genuine, authorized operations.
5. Stop and remove only the disposable project and verify its containers and volumes are gone. The automated academic runner exercises the labelled illustration and cleanup without creating a persistent demonstration environment.

## Verification

On 8 December 2026, the isolated academic production suite passed **13/13**, the database foundation suite passed **32/32**, the institutional suite passed **8/8**, the Tutor production suite passed **7/7**, and the FR-05 Python software suite passed **12/12**. Each application runner’s local Auth provider probe passed **1/1**. ESLint, TypeScript, both production builds, and source, response and client bundle credential scans passed. Chromium checked layouts at 320, 390, 834 and 1440 px and found zero axe violations in scanned Teacher views. The academic suite verified offline operation with Gemini unavailable and the prediction transport disconnected. Local advisors found no issues in the academic, institutional or Tutor stacks. All disposable runners verified container and volume cleanup.

Run the checks from the repository root. The academic suite builds the production application against a disposable local Supabase project, tests the Teacher views in Chromium and removes its isolated resources. The Tutor suite uses a test-only Gemini transport. [Recorded verification results](PROGRESS.md)

```powershell
npm.cmd run lint
npm.cmd run typecheck
./tests/authentication/run.ps1 -Academics -Production
./tests/authentication/run.ps1 -Tutor -Production
```
