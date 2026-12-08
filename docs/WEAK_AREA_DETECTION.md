# FR-06 Weak Area Detection

The Student workspace evaluates each current registered subject against one Administrator-configured benchmark. An eligible score is a currently released numeric FR-02 mark for that exact sitting, earned during the enrollment. Observed percentage is earned marks divided by verified maximum marks times 100. A subject is flagged when the observed percentage is below the applicable target. Weak subjects appear in descending order of the gap in percentage points. Subject code and registration ID resolve ties. Classification and rank use exact comparisons before the response rounds the observed percentage and gap to two decimal places. Each result supports revision planning based on one assessment. [Report requirements and approved pilot proposal](WEAK_AREA_DETECTION_PROPOSAL.md)

FR-06 uses PostgreSQL and the existing Next.js application. It can run while the FR-05 Python service is offline. The selected original sitting is the only input. Topic scoring, multi-assessment weighting, attendance-based scoring and retake substitution are deferred. The Academic Profile shows attendance separately.

## Local workflow

1. Apply the additive migration to the intended local stack after review. Use the pinned CLI and check the dry run before applying.

   ```powershell
   $env:DO_NOT_TRACK = '1'
   npx.cmd --no-install supabase db push --dry-run --skip-vault
   npx.cmd --no-install supabase db push --skip-vault
   ```

2. In **Student academic management**, open **Manage weak area targets**. Select the verified division, subject and original benchmark sitting. Configure a **Verified institutional target** only when an authorized source explicitly applies to that assessment and scale. Use **Learning target** for an explicitly configured learning goal. A learning target is independent of official university passing criteria. Enter 0 through 100 with up to two fractional digits and a short source reference. Leave the effective time blank to apply immediately, or enter a future date and time in IST within the session. Avoid personal or confidential information in source references.
3. Verify and release the benchmark mark using the existing academic workflow. Sign in as the Student and open **Weak areas**. Check the assessment title, earned and maximum marks, target type and version, release timestamp and rank. Compare a scored zero with released absence and released unavailable marks. Correction withdraws the result until the corrected mark is released. A void excludes the mark on the next read. A benchmark definition change or void makes its configured version unavailable until an Administrator verifies a replacement.
4. Use **Replace version** to create a new audited configuration or **Retire version** to end or cancel it. Check the displayed effective dates when replacing or cancelling a scheduled version. Use genuine authorized records on the working stack and disposable fixture records only in isolated testing.

There are no seeded targets or benchmark choices. An offering awaiting verified configuration shows **Target unavailable**.

## Data model and access

The private, RLS-enabled `intellilearn_weak_area.subject_targets` table links division, subject and assessment, pins the assessment revision, and records the target value, kind, version, source, actor and timestamps. The division supplies the academic session. Half-open effective intervals prohibit overlap per offering. An open version ends at the latest at midnight IST after the session's last day. Replacement or retirement shortens the predecessor interval. Cancelling a scheduled version leaves an empty interval and preserves its history. Source and prior values remain in Administrator configuration and the private audit trail. Row updates and audit entries are transactional, with optimistic revisions and idempotent request IDs.

The migration creates no physical `weak_areas` table. Live results join the scoped registration and enrollment to the current target and released mark revision in a database read. They carry the source IDs, versions and timestamps needed to explain the calculation. Private responses are marked `no-store`. The application and database each validate the caller. Only the server can invoke the narrow database wrappers. Existing academic grants and RLS continue to apply.

| Role | Authorized operations |
| --- | --- |
| Active Student | Read their own non-voided current enrollment's results and released evidence. |
| Active Administrator | Read target provenance and history and create, replace or retire targets. Individual results are available to Students and scoped Teachers, with existing FR-02 Administrator academic review used for underlying records. |
| Active Teacher | Read one registration within an owned active assignment for the exact subject, division and current academic session. Match the Student's current roster registration and release status. |
| Other callers | Access denied. Applies to Recruiters, Placement Officers, signed-out, pending, suspended, revoked and OTP-only callers. |

<a id="shared-api-and-teacher-integration-for-vivek"></a>

## Shared API and Teacher integration

| Method and route | Request and response |
| --- | --- |
| `GET /api/weak-areas` | Student only. Returns `{data:{status,enrollmentId,items}}`. List statuses are `ready`, `no_current_enrollment` and `no_registrations`. Optional `registrationId` returns one `{data:result}` for an owned current registration. |
| `GET /api/weak-areas/teacher?assignmentId=<uuid>&registrationId=<uuid>` | Teacher only. Use the owned assignment ID and the registration ID returned by the FR-02 roster for that assignment. Returns `{data:result}` for exactly one Student and subject. |
| `GET /api/weak-areas/targets?divisionId=<uuid>&subjectId=<uuid>` | Administrator only. Returns `{data:[targetVersion,...]}` with version and revision, target percentage/type, verification source, assessment ID/title/revision and validity, effective bounds, creation/update timestamps, and `current`, `scheduled`, `ended` or `cancelled` state. |
| `POST /api/weak-areas/targets` | Administrator only, same origin and strict JSON up to 4 KiB. All actions require `action`, `requestId`, `verified: true` and `sourceReference`. Create adds `divisionId` and `subjectId`. Replace and retire add `targetId`, `expectedRevision` and `reason`. Create and replace include `assessmentId`, `assessmentRevision`, `targetKind` (`institutional_threshold` or `learning_target`), `targetPercent` as a decimal string and `effectiveFrom` as null for immediate or `YYYY-MM-DDTHH:mm` in IST. Returns `{data:{id,requestId}}` with `201` for create or `200` for replace and retire. Retry the same operation with the original request ID and payload. |

The shared result has `registrationId`, `enrollmentId`, `subjectId`, `subjectCode`, `subjectName`, `divisionId`, `sessionId` and `assignmentId` (null on Student requests), with `methodVersion: fr06-single-assessment-v1` and `evaluatedAt`. Use the authorized roster to display identity. The result omits names, enrollment numbers, private source references and unrelated subjects.

| Status | Meaning and safe reasons |
| --- | --- |
| `weak` | Eligible observed percentage is below the target. The Student list gives a 1-based `rank`. |
| `target_met` | Eligible observed percentage meets or exceeds the target. Gap is `0.00`. |
| `target_unavailable` | `no_target` or `benchmark_unavailable`. |
| `insufficient_evidence` | `benchmark_outside_enrollment`, `benchmark_pending`, `no_released_mark`, `absent`, `marks_unavailable` or `invalid_score`. Unreleased, voided and missing rows are distinct internally and share `no_released_mark` in this projection. |

`observedPercent`, `targetPercent` and `gapPercentagePoints` are decimal strings or null for unavailable values. A tiny positive gap may display as `0.00` while `status` is `weak`. Display `<0.01 pp` in that case. `rank` is null outside the ranked Student list. `target` carries `id`, `kind`, `version` and `effectiveFrom`. `benchmark` carries `id`, `revision`, `title`, `type`, `assessedOn` and `maximumMarks`. `evidence` carries the released mark fields `id`, `revision`, `earnedMarks`, `observation` and `releasedAt`. Target, benchmark and evidence are nullable. Explicit released absence and unavailable marks have a null `earnedMarks`. Use `status` and `reason` directly when rendering or filtering.

Errors use `{error:{code,message}}`. `400` rejects invalid inputs, `401` requires authentication, and `403` denies role or origin. Unknown and out-of-scope IDs share `404 weak_area_not_found`. Target edit conflicts return `409`, including stale revision and overlapping effective intervals. Dependency failures return `503 weak_areas_unavailable` or the existing Auth error. An eligible assignment whose registration has no released evidence receives the status above with a `200`. Recheck the authorized endpoint after assignment, placement, release or target changes. Harshada owns the shared contract and the Teacher presentation. The Teacher workspace uses the existing engine for both individual findings and assignment-level status counts. [Teacher integration](TEACHER_ANALYTICS.md)

## Future consumers

FR-04 can consume the authorized subject, status and gap to prioritize verified learning resources. FR-07 can request minimum Student-selected subject context after AI data-sharing approval. FR-15 can use the same method version and source references if detection snapshots are later approved, with explicit rules for historical target and mark revisions. Recheck permission and current provenance before reuse. These integrations are deferred.

## Verification

```powershell
npm.cmd run lint
npm.cmd run typecheck
.\tests\authentication\run.ps1 -Academics -Production
.\tests\authentication\run.ps1 -WeakAreaUpgrade
```

The production academic suite includes Chromium, accessibility scans, direct protected-operation checks, FR-05 compatibility, clean migration replay and local database advisors. The upgrade suite compares academic records, a fixture Administrator and existing FR-05 history before and after the additive migration. Both runners check disposable container and volume cleanup. [Actual run results](PROGRESS.md)

## FR-04 integration

Personalized Learning consumes the authorized Student list and the existing FR-06 rank. It preserves benchmark, released observation and target versions, and detects stale plan evidence when those inputs change. [Recommendation and scheduling rules](PERSONALIZED_LEARNING.md#recommendations-and-scheduling)
