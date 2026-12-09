# Proposed testing strategy
Unit: score normalization (36/50=72%), averages, gap (60−45=15), invalid marks, missing data, skill comparisons. Integration: migrations on disposable local DB, FK constraints, auth/session handling, API validation, RLS for each role, dependency failures. E2E: login, profile, academic entry by authorized users, dashboard, predictions, tutoring, recommendation flows. Security: cross-user/teacher/company access, role escalation, secret leakage, private AI history. ML: documented dataset provenance, target and leakage-safe split, baseline comparison, MAE/RMSE on held-out data; report actual results only. AI: relevance, factual limitations, structured validation, privacy, unavailable/quota cases. Test with synthetic fixtures only unless authorized real data. Exact tooling and quantitative acceptance targets pending. Record commands and results in progress log.


## FR-01 local verification

Run the foundation and authentication scripts with approved Docker Engine access. Both use unique local project names and offset loopback ports. The Auth runner also starts Mailpit and a Next.js test server, then removes the disposable database volume. Run the type generation variant when RPC signatures change.

~~~powershell
.\tests\database-foundation\run.ps1
.\tests\authentication\run.ps1
.\tests\authentication\run.ps1 -ProbeOnly -GenerateTypes
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
~~~

The provider test checks the effective GoTrue configuration, blocked raw signup, unconfirmed identity creation, Mailpit code delivery, resend throttling, verification, password strength, one-time-code replay, and password login. The HTTP end-to-end suite checks the seven public screens, five role routes, setup, all registration and provisioning paths, pending access, approval, protected operations, input and origin validation, unauthorized and unassigned access, direct RLS and RPC denial, audit rollback and idempotence, suspension with an existing token, recovery, session revocation, logout, forged credentials, and session refresh after genuine access-token expiry. The disposable Auth stack uses a two-minute access-token lifetime for this expiry test.

The suite checks server cookie attributes, cache headers, and the login page and loaded client scripts for the isolated server key. The [README](../README.md) describes the manual browser walkthrough. The [progress log](PROGRESS.md) records actual executions.

## Institutional hierarchy verification

The PowerShell runner verifies loopback bindings and Docker resource cleanup. `-Institution` replays migrations on a fresh local project, runs the hierarchy API and browser suite, then runs the local database advisors. It uses installed Chrome by default. Set `INTELLILEARN_TEST_CHROME` to a local Chromium executable if it is installed elsewhere. `-Upgrade` applies the new migration to a separate local project containing the pre-upgrade schema, a bootstrapped test Administrator and referenced academic history, and checks that existing rows and audit history are preserved. [Manual verification and runner commands](../README.md#manage-the-institutional-hierarchy)

| Coverage | Checks |
| --- | --- |
| Configuration and validation | Verify fixed branches and semester mappings, allowed A/B labels, valid dates and boundary cases, duplicate session names and ranges, scoped duplicate divisions and case-insensitive subject codes. Check malformed IDs, invalid dates, oversized bodies, unexpected fields and out-of-range filters. |
| Allocation and history | Exercise valid assignments, identical and concurrent duplicates, multiple Teachers per subject and division, wrong branch or semester, session consistency, missing references, and inactive, suspended or wrong-role targets. Test activation, deactivation, reactivation, subject archival blockers and preserved history. Verify referenced sessions, divisions and subjects cannot be changed through the management path. |
| Access control | Test the Administrator and all other roles through the UI, Node API and direct Supabase requests. Include signed-out, pending, suspended, unassigned, revoked and OTP-only sessions, same-token denial after suspension, forged metadata, cross-origin writes, denied direct table mutations and RPC grants. Check Teacher isolation for allocation rows and nested lookups, active versus inactive, past and future dates, and both inclusive date boundaries in `Asia/Kolkata`. |
| Audit and transaction integrity | Verify actor, target, changed fields and action. Force a test-only audit insert failure and verify the change rolls back. Test matching retries, mismatched reuse, stale edits, and races between assignment writes and Teacher suspension or subject archival. |
| Browser and regressions | Exercise responsive navigation, filters, forms, loading and empty states, confirmation dialogs, errors and successful Administrator-to-Teacher flow. Rerun the database foundation and authentication suites. |

Run ESLint, TypeScript checking and the Next.js production build, regenerate and compare local TypeScript database types, run local database advisors on the isolated migrated schema, and scan tracked sources, rendered pages and client bundles for privileged credentials. Record actual results after implementation.

## FR-02 verification

The FR-02 runners use unique disposable local projects and loopback ports. Run `tests/authentication/run.ps1 -Academics` for full replay, application, browser and advisor checks. Run `tests/authentication/run.ps1 -AcademicUpgrade` for upgrade preservation. Use `-GenerateTypes` on the fresh academic run when the public schema or RPC signatures change. Generate synthetic fixtures only in those projects. Take the upgrade path from all four existing migrations, provision an isolated Administrator and institutional history, apply the additive academic migration and compare preserved rows. Exercise clean replay separately. Keep the genuine Administrator and operational records on the working development database outside the test harness.

| Coverage | Assertions |
| --- | --- |
| Profile and identity | Own account and verified profile read, clear states for absent supplemental profile or enrollment, allow only approved Student-provided fields, block attempted changes to identity, role, official Student number, enrollment or academic observations. Handle duplicates and malformed identifiers. |
| Enrollment and institutional integrity | Accept verified nonoverlapping enrollments, including adjacent periods and repeat attempts. Reject invalid dates, session, subject, branch or semester combinations, invalid Student role, duplicate memberships and unauthorized withdrawals. Preserve previous periods after transfers, corrections and voids. Check references prevent destructive Auth and hierarchy deletion and protect previously unused divisions and subjects after academic use. |
| Academic records and attendance | Require a verified subject registration and assessment, reject mismatched scope and dates, invalid maximum marks, excess precision, scores outside bounds and invalid attendance counts. Verify zero earned marks, explicit absence, unavailable and unobserved assessments, zero expected sessions, observed attendance aggregation, issued result values and both exact grade scales. Assert draft denial, authorized release and withdrawal on correction. Exercise correction, void, re-entry and preservation of originals. |
| Authorization and disclosure | Exercise Student own and cross-student access, assigned Teacher and unassigned Teacher, inactive, historical, future and archived allocations, wrong division, subject or session, same-subject co-teachers and correction ownership. Test roles, projection fields, nested reads, direct Data API grants and RPC calls, stale and revoked sessions, pending, suspended, OTP-only and anonymous identities, forged metadata and cross-origin writes. Confirm Placement Officer and Recruiter denial. |
| Audit and concurrency | Reuse the private append-only event table and add reviewed actions for academic profile verification, enrollment changes, registration, assessment definitions, marks, attendance and results. Assert actor, target, request ID, database timestamp, minimal source and reason, before/after values, and preservation of the first recorder. Test rollback on audit failure, exact and mismatched retries, duplicate concurrent entries, stale concurrent corrections and races with suspension, revoked sessions, allocation deactivation, archival, and enrollment close or void. |
| Browser flows and regressions | Use installed Chromium and the existing browser runner conventions. Exercise the Administrator, Student and Teacher flows, official and student-provided labels, current and historical data views, responsive forms, invalid input, stale data and dependency failure states. Rerun database foundation, FR-01 and institutional suites. The current catalog test expects exactly nine public tables and a fixed set of foreign keys and helpers. Scope those existing assertions to the foundation objects on the new schema and add explicit catalog assertions for FR-02. |

Database writes should verify caller and live session, lock and recheck the relevant assignment, enrollment and other mutable parents in a consistent order, and commit the changed row and audit event atomically. Use unique indexes or exclusion constraints to arbitrate concurrent creation and revisions for corrections. Test overlap and retry handling under contention. Persist only the audit fields needed to reconstruct official values. Keep audit and credential values out of rendered pages, general logs and client assets.

Record actual results for ESLint, TypeScript, the production build, integration and browser suites, clean replay and upgrade preservation, local Supabase security advisors, and credential scans of tracked sources, rendered responses and browser bundles. Regenerate local database types for changed schema or RPC signatures. Verify test servers stop and disposable Docker containers and volumes are removed. Report measured results and limitations in the progress log.

## FR-16 dashboard verification

Run `tests/authentication/run.ps1 -Academics -DashboardScreenshots` from the repository root. This replays the migrations in a uniquely named disposable loopback project. The screenshot option builds Next.js with the disposable project's loopback settings before the browser starts. The browser checks all five roles, reload and system theme behavior, drawer keyboard controls, 1,440/834/390/320 px layouts, axe rules, real attendance denominators and exact Administrator counts. The HTTP checks cover private HTML and RSC responses, direct role and suspended access, and unavailable reads. Screenshots are written to `.artifacts/fr-16` and use the disposable project fixtures.

Rerun the database foundation, Auth, institutional application and the two migration upgrade suites. Run ESLint, TypeScript checking, production build and credential scans. Existing institutional and academic runners also run the local security advisors. [Implementation and verification results](PROGRESS.md)

The completed FR-16 run used Chromium at the documented widths, isolated fixtures, keyboard interaction and axe. It checked successful reads, unavailable reads, exact counts and released attendance. Test evidence covers the selected WCAG rules in Chromium. A manual screen-reader pass and other browser engines remain open.

The capture directory contains public entry screens (01-02), all five role overviews (03-07), dark mode (08), mobile, tablet and drawer views (09, 11-12), and institutional and academic management views (10, 13-16). The final test counts and cleanup are recorded in the [progress log](PROGRESS.md#fr-16-implementation-and-verification-on-2026-12-06).

## FR-16 refinement verification

The refinement reuses the isolated academic and dashboard screenshot runner. The current output is in `.artifacts/fr-16/refined` and the original captures remain in the parent directory. The browser coverage checks password visibility, submission and disabled state, immediate primary-action colors after theme changes, hover and focus styling, and modal drawer keyboard isolation and focus return. It compares the new dashboard values to the isolated published data and role-scoped counts.

The refined academic/dashboard suite passed 9/9 with zero axe violations in the scanned Chromium views. A focused check verified the public and sign-in pages at mobile widths, including sign-in reflow at 320 CSS px and the pending and recovery button states. The 22 refined screenshots include those mobile samples. See the [refinement results](PROGRESS.md#fr-16-refinement-on-2026-12-06).

## FR-05 infrastructure verification

```powershell
.\ml\.venv\Scripts\python.exe -m pytest -q ml/tests
$env:INTELLILEARN_TEST_PRODUCTION = '1'
.\tests\authentication\run.ps1 -Academics
.\tests\authentication\run.ps1 -PredictionUpgrade
```

Python exercises validated inputs, cutoff and normalization, distinct missing and zero observations, grouped chronological holdout, baselines, artifact verification and private service authentication. Isolated Next.js tests exercise ownership, role and session denial, invalid API requests, window and assessment compatibility, unavailable and insufficient-data states, protected history and correction, refusal to activate a software fixture and private service failure. Chromium covers both prediction pages, existing dashboard regressions, axe checks and browser asset and document scans for server credentials. The runner performs fresh migration replay, database advisors and cleanup. The upgrade path checks that pre-existing Administrator, institutional and academic data and audit history survive the migration. [Actual verification results](PROGRESS.md)

## FR-06 weak area verification

The existing academic suite exercises FR-06 with FR-05 disconnected. The separate upgrade run compares the pre-FR-06 Administrator, academic records, audit and forecast history. Both use disposable local projects. [Commands, checks and manual workflow](WEAK_AREA_DETECTION.md#verification)

## FR-07 AI Tutor verification

The isolated Tutor production suite passed 7/7 with a test-only SDK transport. The follow-up isolated run also passed 7/7 and checked stale leases, deletion during generation, revoked sessions and private RSC responses. Fresh migration replay, additive upgrade preservation, the browser checks, local advisors and cleanup passed. [Automated results and commands](AI_TUTOR.md#verification-and-extension)

On 8 December 2026, the working-local smoke test verified live Gemini connectivity for the approved non-personal adult examination pilot. The Tutor generated an academic reply after migration `20261207181309` was applied. The read-only follow-up found four completed General-mode replies with `gemini-3.5-flash-lite` as the requested model and provider-reported version. The developer verified that the correct AI Studio project showed four daily requests for Gemini 3.5 Flash Lite on the Free tier in the 1 Day view. The developer checked one visible reply on overfitting and underfitting. Comprehensive response-quality evaluation, broader live workflow coverage and performance measurement remain separate from this smoke result. [Provider metrics and manual evidence](AI_TUTOR.md#working-local-smoke-test)

## FR-04 Personalized Learning verification

~~~powershell
npm.cmd run lint
npm.cmd run typecheck
.\tests\authentication\run.ps1 -Academics -Production
.\tests\authentication\run.ps1 -LearningUpgrade
.\tests\authentication\run.ps1 -Tutor -Production
~~~

The isolated academic production suite exercises the FR-04 routes alongside FR-01/02/05/06/16. The FR-04 cases compare live ranks and evidence with FR-06, test scheduling, zero-minute rest days, plan races and confirmed replacement, task completion and correction, stale evidence, catalog verification, ownership and API denials. Browser coverage walks the Student workspace and Administrator catalog and checks the General-mode Tutor link, responsive layouts, axe and rendered assets. The production runner replays migrations and checks local security advisors and cleanup. The upgrade runner starts with eight pre-FR-04 migrations and compares existing account, institution, academic, audit, FR-06, FR-05 and Tutor rows before and after migration. [Implementation](PERSONALIZED_LEARNING.md) · [Actual results](PROGRESS.md)

## Teacher academic analytics verification

The isolated academic production suite tests the Teacher workspace using labelled illustrative records and checks roster search past the first page, exact-sitting decimal scores and distribution boundaries, attendance coverage and raw denominators, draft exclusion, distinct FR-06 states and private Student API denials. Chromium exercises mobile, tablet and desktop widths across the supported themes with axe scans. The academic runner disables the prediction transport and runs without Gemini credentials for these cases. It verifies cleanup of its local containers and volumes. [Commands and examination walkthrough](TEACHER_ANALYTICS.md#verification)

## FR-07 Tutor eligibility verification

The focused `.\tests\authentication\run.ps1 -TutorEligibility -Production` check uses a disposable stack and Chromium. It covers the Administrator grant form, adulthood confirmation, same-session grant and revocation, active and confirmed Student requirements, direct API and database permissions, legacy environment deny-by-default behavior, conversation privacy and preservation, and disabled academic context. The check passed, database advisors reported no issues, and cleanup was verified. It made no Gemini requests.
