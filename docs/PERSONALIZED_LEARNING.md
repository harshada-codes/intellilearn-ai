# FR-04 Personalized Learning

The Student workspace uses released benchmark evidence to recommend subject-level review and practice. It can run with the Python prediction service stopped and Gemini unavailable. FR-04 uses local Supabase and the existing Next.js application. [Phase A proposal and report citations](PERSONALIZED_LEARNING_PROPOSAL.md) · [Approval](DECISION_LOG.md#fr-04-approval-on-2026-12-08)

## Recommendations and scheduling

- The existing FR-06 Student projection supplies eligible registrations, status, reason, benchmark, released mark, target, and exact rank. FR-04 uses the projected order unchanged. A Student sees a below-target gap for observed performance on a single benchmark, an optional maintenance activity for a met target, or an evidence status and opt-in general revision. FR-04 uses no topic diagnosis, grade forecast or separate weakness score. [FR-06 contract](WEAK_AREA_DETECTION.md#shared-api-and-teacher-integration-for-vivek)
- Enter available minutes for each calendar date in IST from today through the earlier of six days ahead and the last eligible enrollment date. Enter 0 for a rest day. Choose a whole-number task duration of 15–60 minutes. The 0–1,440 minute daily bounds are planning inputs. Each date must be supplied and at least one task must fit for the save to succeed.
- Schedule up to two objectives per eligible subject, **Review and recall** and **Practise and check**. Generate the review pass first in FR-06 order, then the practice pass in that same order. Each pass begins with weak subjects followed by opted-in subjects in the FR-06 stable subject-code and registration order. For each date, allocate whole blocks from its available time after subtracting planned minutes for completed tasks on that date from prior plans. Assign ordered objectives to chronological blocks. Completed registration/objective pairs in the overlapping period are excluded. Show eligible activities that did not fit. A plan can be shorter than seven days when the enrollment ends.
- Only the Student can generate or confirm replacement. One unsuperseded plan exists per Student. The date window ends automatically and older plans remain private history. Regeneration stores a new plan, including the declared availability and evidence used, and archives the old version atomically. Database-generated timestamps, version checks and idempotent request IDs protect retries and competing writes.
- Completion and undo are allowed on or after the task date within the current, fresh plan. Completion saves a timestamp and undo clears it. Task requests include the expected revision. An exact retry of the latest transition returns its prior acknowledgement. Archived completions remain intact. Progress is self-reported task counts and planned minutes.
- The application checks live enrollment, registration set and evidence provenance against the saved plan. A removed registration, shortened enrollment, a different released mark revision, or a target/benchmark change can pause tracking and prompt the Student to review and regenerate. Historical task descriptions remain available to their owner. Academic evidence in plan detail is shown only while the exact provenance is current and eligible. An evidence-service failure leaves previously saved task history available when its own read succeeds.

## Resource management and access

From **Student academic management**, choose **Manage learning resources**. Select the exact subject, verify the title and location against the cited publisher or institutional source, and verify relevance and availability against the applicable syllabus. Supply one public HTTPS URL or an offline reference and the verification and applicability references. The application validates URL shape and renders links safely. It performs no automated source retrieval or relevance review. Authorized replacements publish a new version and retire the prior one. Retirement hides the resource from live suggestions. A Student without a verified match sees an empty state and can still use the revision and practice activities.

| Caller | Access |
| --- | --- |
| Active Student, live password session | Owned recommendations and plans, eligible own task completion and correction, active resources for current registrations. |
| Active Administrator, live password session | Resource catalog and revisions. Managed actions are audited. |
| Teacher, Placement Officer, Recruiter | FR-04 access denied. Existing Teacher academic access remains assignment-scoped through FR-02 and FR-06. |
| Signed-out, revoked, pending, suspended or OTP-only | FR-04 access denied. |

Migration 20261208101428 creates three RLS-enabled tables in the private `intellilearn_learning` schema. `study_plans` joins owner and enrollment and stores preferences and versioned evidence provenance. `study_tasks` joins a plan and a registration from the plan's enrollment and stores objective, timing and progress. `learning_resources` joins the subject, Administrator verifier and any predecessor version. Recommendations are computed on demand. The server-only `learning_student` and `learning_admin` RPCs recheck live identity, role, ownership and state. Direct browser table and RPC grants are denied. Resource actions and their audit records commit together in the database. The pilot retains plan history without automatic deletion. Production retention and storage limits require separate review.

## API

All paths below are relative to `/api/personalized-learning`. Reads are private and no-store. Writes use same-origin JSON and UUID request IDs. Query parameters and request fields outside the contract are rejected. Successful JSON wraps `data`. Errors wrap `error` with `code` and `message`. Errors use 400 for invalid input, 401 for authentication, 403 for role/account/origin denial, a common 404 for unknown or unowned IDs, 409 for conflicts and ineligible changes, and 503 for unavailable dependencies.

| Method and path | Contract |
| --- | --- |
| `GET /recommendations` | Student. Returns `{status,enrollmentId,eligibleDates,inputVersion,items}`. Each item contains the FR-06 subject result, activity codes and active verified resources. |
| `GET /plans` | Student. Optional `cursor`. Returns `{currentPlanId,currentPlan,latestPlanId,items,nextCursor}`. Items contain previous plan summaries. The latest unsuperseded plan may already have ended. |
| `GET /plans/{planId}` | Student. Returns the owned plan's period, availability, state, evidence freshness, progress counts, tasks and activities that did not fit. |
| `POST /plans` | Student. `{requestId,inputVersion,expectedPlanId,availability:[{date,minutes}],blockMinutes,optionalRegistrationIds,confirmReplacement}`. Send the latest plan ID or null for the first plan. The confirmation must be true to replace an active plan. Returns `{id}` with 201 on save or 200 on exact replay. |
| `PATCH /plans/{planId}/tasks/{taskId}` | Student. `{requestId,status,expectedRevision}`, with status `completed` or `planned` for undo. Returns the updated status, revision and completion timestamp. |
| `GET /admin/resources?subjectId=<uuid>` | Administrator. Optional `cursor`. Returns `{items,nextCursor}` with verified and retired catalog entries. |
| `POST /admin/resources` | Administrator. All actions use `{action,requestId,verified:true,sourceReference}`. Create adds `subjectId,title,type,applicabilityReference` and exactly one of `url` or `reference`. Types are `reading`, `video`, `practice`, and `reference`. Replace includes the catalog fields with `resourceId,expectedRevision,reason` in place of `subjectId`. Retire takes the shared fields plus `resourceId,expectedRevision,reason`. Returns `{id,requestId}`. |

## Examination walkthrough

1. Sign in with an approved Student account and open **Personalized Learning** from the Student overview. Compare the recommendation order and evidence with **Weak areas** where a verified target and released benchmark exist. With missing evidence, show the reason and select a subject for general revision.
2. Enter actual daily availability, including a rest day, then set minutes per task and generate the plan. Complete a task scheduled for today with the Student's consent. Undo an accidental completion, or confirm plan replacement and review the completed activity in **Previous plans**.
3. Show an Administrator-verified resource where available, or the verified catalog's empty state. Open **AI Tutor** to demonstrate the unchanged General-mode entry. For the approved adult pilot, manually enter a non-personal question. The link carries no Student, registration, evidence, resource or study plan parameters and makes no automatic send.
4. Use only genuine authorized evidence on the working database. Use the isolated verification stack for clearly labelled illustrations of corrections, concurrent requests and role denials.

## Verification

Use the isolated production academic suite, which covers FR-04 with the prediction transport disconnected and free-demo Tutor credentials unset, plus the Tutor and learning migration upgrade regressions. The application does not depend on FR-05 activation or send academic context to FR-07. A separate approval is required to use any future validated forecast as a planning signal. [Test matrix](TESTING_STRATEGY.md#fr-04-personalized-learning-verification) · [Actual results](PROGRESS.md)
