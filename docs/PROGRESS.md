# Progress
- [x] Initial report requirements extraction
- [x] Proposed architecture and logical schema
- [x] Single developer approach
- [x] Docker hello-world verified; Python/pip verified via python -m pip; remaining software and accounts confirmed by developer
- [x] VS Code clean workspace and reference PDF visible
- [x] Extract planning files into workspace
- [x] Approve the application scaffold decisions
- [ ] Finalize permissions and API contracts for upcoming modules
- [x] Local Git repository present before scaffolding
- [ ] Confirm private GitHub repository setup
- [x] Scaffold and verify the Next.js application foundation
- [x] Initialize and test local Supabase
- [x] Implement and verify the local database foundation for FR-01 and institutional hierarchy
- [x] Implement FR-01 authentication and account management
- [x] Implement and verify institutional hierarchy management
- [x] Implement FR-02 Student Academic Profile
- [ ] Implement FR-03 through FR-17
- [ ] Deploy and complete evaluation/documentation

## Application foundation verified on 2026-12-05

The root application serves a public landing page at `/`. The Phase I report defines the project requirements. The approved scaffold decisions are recorded in `DECISION_LOG.md`.

- `npm.cmd ci --strict-peer-deps --prefer-offline --no-fund --fetch-retries=1 --fetch-timeout=30000` passed with Node.js 24.21.0 and npm 11.19.0. npm reported 0 vulnerabilities.
- `npm.cmd ls --depth=0` verified the installed dependency tree, including Next.js 16.5.0, React and React DOM 19.3.1, Tailwind CSS 4.3.3, TypeScript 5.9.3, and ESLint 10.16.0.
- `npm.cmd run lint` passed.
- `npm.cmd run typecheck` passed after generating App Router route types.
- `npm.cmd run build` passed and prerendered `/`.
- A production smoke check against `next start` returned HTTP 200 for `/`, found the IntelliLearn AI page title and heading, and verified that the linked CSS contained a compiled Tailwind utility.
- The private Phase I report was already tracked in the initial Git commit. The new ignore entry applies to untracked copies at that path.

## Local Supabase setup on 2026-12-05

- Docker Desktop 4.101.0 and Docker Engine 29.10.1 responded in the Linux container context.
- Installed and verified Supabase CLI 3.5.0, `@supabase/supabase-js` 2.120.0 and `@supabase/ssr` 0.12.7 with Node.js 24.21.0 and npm 11.19.0. npm reported zero vulnerabilities.
- `supabase init` created the local configuration and preserved `supabase/migrations/.gitkeep`.
- ESLint, TypeScript type checking and the Next.js production build passed after adding the clients. The landing page returned HTTP 200 with its expected title, heading and compiled Tailwind CSS.
- The stack started successfully after the CLI retried image pulls through an official registry mirror. Final CLI status confirmed the stack is running. Optional analytics and Vector are disabled in addition to the default-disabled image proxy and pooler.
- A read-only CLI query against `127.0.0.1:54322` returned `1`, PostgreSQL 17.12 and zero tables in `public`.
- REST, Auth, Storage, Studio and Mailpit returned HTTP 200. Auth settings confirmed that signup is disabled. Realtime accepted a local WebSocket connection. GraphQL reported that `pg_graphql` is disabled, which the PostgreSQL extension check confirmed.
- CLI status provided the API URL and publishable key for `.env.local`. Git ignores that file and Supabase temporary state. No tracked environment secret files were found.
- The project bridge setting left Docker Desktop ports reachable through the active Wi-Fi interface. The developer approved Docker Desktop's localhost publishing default. The stack restarted from its saved volumes. Windows listeners were verified on `127.0.0.1` and `::1`, and connections through the Wi-Fi and WSL interfaces failed as expected.

## Database foundation verified on 2026-12-05

- Reviewed the Phase I report's requirements, ER diagram, institutional hierarchy and access-control sections. The developer approved the nine tables, configuration and permissions. The [decision log](DECISION_LOG.md) records the approved requirements and deferred workflows.
- Applied migrations `20261205144723` and `20261205144729` with Supabase CLI 3.5.0. Both versions are recorded on the normal development database at `127.0.0.1:54322`. The catalog check verified exactly nine public tables, nine UUID primary keys, 11 foreign keys and their deletion rules, enabled RLS, restricted grants, five roles, six branches and eight semesters. All six operational tables and `auth.users` were empty on the development stack.
- The [isolated verification suite](../tests/database-foundation/run.ps1) passed **32 of 32** checks. It covered duplicate records, invalid statuses, semester numbers, division labels and date ranges, missing references, cross-table mismatches and restricted deletion. A separate fresh, loopback-only Supabase stack replayed both migrations and passed the catalog and configuration check without a database reset.
- The suite signed in ten synthetic users with actual local Supabase Auth sessions. It verified self-access, allocation-scoped teacher access, Administrator read access, write denials, metadata escalation prevention, and denial for signed-out, unassigned, pending and suspended users. An already-issued teacher token lost access after allocation deactivation and when the user's profile changed to pending or suspended. Historical, future and inactive allocations did not grant access. The suite removed its fixtures and verified zero Auth users and operational rows afterward.
- During iteration, out-of-range semesters rejected writes through the generated column's `NOT NULL` before the explicit range check. The revised mapping lets the range check report the error. The first session-mismatch test hit a duplicate allocation before reaching its foreign key. The final run used a distinct teacher and verified the intended session foreign-key rejection.
- `supabase db advisors --level warn --fail-on error` reported no issues on the development database. The CLI generated [TypeScript database types](../src/lib/supabase/database.types.ts) from its local `public` schema. Both Supabase client factories now use those types.
- `npm.cmd run lint`, `npm.cmd run typecheck` and `npm.cmd run build` passed. Next.js 16.5.0 prerendered the landing page. A production `next start` smoke check returned HTTP 200 for `/` and its linked CSS and verified the page title, heading, description and a compiled Tailwind utility.

To repeat the isolated checks with Docker Desktop and the pinned CLI available, run the following from the repository root. The second command uses another fresh project and exercises migration replay without creating fixtures.

```powershell
.\tests\database-foundation\run.ps1
.\tests\database-foundation\run.ps1 -CatalogOnly -ApiPort 55521
```

## FR-01 verified on 2026-12-05

- Implemented email/password login, application-mediated Student and Recruiter registration, Mailpit verification, manual approval, staff provisioning, trusted first Administrator bootstrap, recovery, logout, five protected role landing pages, and audited suspension.
- On GoTrue 2.199.0, verified direct signup disabled, autoconfirm off, a 12-character minimum, a 900-second code lifetime, and a 60-second resend interval. Both confirmation and recovery emails reached the isolated Mailpit instance.
- The isolated provider probe passed **1/1**. The Next.js, Supabase and Mailpit end-to-end suite passed **13/13**, including pending access, all five routes, privilege escalation prevention, audit rollback and retries, suspension with the same token, reset and logout revocation, and recovery of an expired browser session through Proxy. PostgREST tolerated its normal expiry clock skew on the first run. The final migration checks the signed expiry in RLS and the corrected test verified immediate protected-row denial.
- The database foundation suite passed **32/32** after the final migration, including its fresh catalog check and fixture cleanup. Both stacks replayed all three migrations. Type generation from the isolated database was reproducible. Local database advisors found no warning- or error-level issues on the isolated or development database.
- ESLint, TypeScript, and the production build passed. A production smoke check served the login form with no-store headers and redirected a signed-out Administrator request to login. Headless Chrome verified mobile-width login, form submission, error feedback, and registration navigation. The credential scan found no credential-shaped values in project sources or privileged key markers in production client chunks. Isolated Auth tests also checked the rendered login page and client scripts for their server key.
- Applied migration 20261205154931 to the normal loopback database after a dry run. Confirmed the approved Auth configuration and zero Auth users, profiles, role assignments, onboarding records, and audit events in the development database. Real account verification remains a manual Administrator operation. See the README for the trusted bootstrap and manual walkthrough.

## Institutional hierarchy Phase A review on 2026-12-05

- Reviewed the Phase I report, project plans, existing migrations, account authorization and audit functions, and foundation and authentication suites. The developer reports that one genuine active Administrator has since been bootstrapped.
- Documented the proposed hierarchy rules, permissions, API and UI design, additive migration and verification plan. [Proposal and approval decisions](DECISION_LOG.md#institutional-hierarchy-phase-a-proposal-on-2026-12-05)
- This review checkpoint produced the proposal for developer approval. It involved documentation and left the working database untouched.

## Institutional hierarchy verified on 2026-12-05

- Implemented six Administrator sections, the Teacher current allocation view, restricted Node.js APIs, verified source references and atomic institutional audit events. Branches and semesters remain read-only. Session dates use `Asia/Kolkata`, and PostgreSQL rejects overlapping ranges. Allocation activation follows the verified timetable. [Approved decisions](DECISION_LOG.md#institutional-hierarchy-approval-on-2026-12-05)
- The hierarchy integration suite passed **8/8** checks on a fresh isolated stack, including the mobile-width Chrome workflow, role denial, direct API and RPC checks, OTP and revoked sessions, same-token suspension, overlap and concurrent writes, duplicate prevention, historical relationships, audit rollback and idempotent retries. A separate upgrade test passed after applying the additive migration to a pre-migration stack and comparing existing account, audit and academic rows. It verified inclusive visibility on the final session date and concurrent database exclusion.
- The database foundation regression passed **32/32**, the Auth provider probe passed **1/1**, and the Auth end-to-end regression passed **13/13**. Type generation from the isolated schema completed. ESLint, TypeScript checking, the Next.js production build, and credential scans of sources, browser responses and production client assets passed. Local Supabase advisors reported no warning- or error-level issues on the isolated migrated stack or the working stack.
- The approved migration `20261205172520` was applied to the verified loopback database after a dry run. A before-and-after record comparison confirmed the genuine active Administrator, associated account rows and prior audit rows were preserved. The working database contained zero institutional records at migration time. All synthetic verification records were created inside disposable projects and their Docker containers and volumes were checked after cleanup.
- Semester-specific calendar windows, historical Teacher access, early withdrawal, historical backfill and same-code syllabus revisions remain deferred. Use verified data when populating the operational hierarchy. [Manual walkthrough](../README.md#manage-the-institutional-hierarchy)

## FR-02 Phase A review on 2026-12-05

- Reviewed the Phase I report text and ER figure, planning documents, four existing migrations, FR-01 authorization, institutional management and the existing verification suites. The proposal covers verified Student identity, enrollment and subject history, official marks, attendance and issued results, and optional Student-provided fields. [Database proposal](DATABASE_SCHEMA.md#fr-02-student-academic-profile)
- Documented the proposed access rules, correction and audit lifecycle, API and account views, and verification plan. This was the design checkpoint before developer approval. [Decision log](DECISION_LOG.md#fr-02-phase-a-proposal-on-2026-12-05)
- Phase A produced design documentation. No application or database code was changed, the working development database was untouched, and runtime verification awaits implementation in isolated local projects.

## FR-02 implementation and verification on 2026-12-06

- Implemented the seven academic tables, approved Student profile fields, dated enrollment and subject history, verified assessment definitions, subject-wise marks and attendance, and officially issued CGPA and SGPA. The Teacher and Administrator account views support entry, review, release, corrections and audited voids. Student views show their released academic observations. [Schema and workflow](DATABASE_SCHEMA.md#fr-02-student-academic-profile) ? [Approval decisions](DECISION_LOG.md#fr-02-approval-and-implementation)
- The FR-02 application and browser suite passed **8/8** on the final migration. It covered ownership, direct API and RPC restrictions, draft privacy, zero, absent and unavailable marks, zero expected attendance sessions, grade-scale validation, mobile Teacher entry and Administrator publication, concurrent revisions and retries, audit rollback, transfer rollback and history, historical correction, preserved recorder identity, voided record exclusion and same-token suspension.
- Replayed the migrations on clean disposable stacks and regenerated TypeScript database types. Both the existing institutional upgrade test and the FR-02 upgrade test passed. The FR-02 test applied the migration over the preceding four migrations and compared account, hierarchy and audit records. Local security advisors reported no warning- or error-level findings on the migrated academic stack.
- Database foundation passed **32/32**, the Auth provider probe passed **1/1**, and the FR-01 end-to-end regression passed **13/13**, including expiry and browser refresh of a genuine isolated session. The institutional hierarchy regression passed **8/8**, including its mobile Chromium workflow.
- ESLint, TypeScript checking and the production build passed. The source and production asset credential scan passed, and browser verification scanned academic HTML and loaded client scripts against the isolated server key. Each disposable runner verified that its Docker containers and database volumes were removed.
- Applied only migration `20261205182400` to the working loopback database after a dry run. The before-and-after comparison preserved prior account, institutional and audit records and one confirmed active Administrator. All seven academic tables were empty after migration. Working-stack security advisors reported no warning- or error-level issues.
- Distinct verified sitting identifiers preserve separate reassessment attempts. Institutional retake combination rules, historical backfill and correction of used assessment definitions remain deferred. Derived percentages are display values. [Manual verification](../README.md#fr-02-student-academic-profile) ? [Remaining analytical inputs](DATABASE_SCHEMA.md#machine-learning-readiness)

## FR-16 Phase A review on 2026-12-06

- Reviewed the Phase I report, project plans, existing routes, UI, permissions, migrations and regression coverage. Documented the design system, five role wireframes, navigation, genuine data sources and verification plan. [FR-16 design proposal](ROLE_BASED_DASHBOARDS_PROPOSAL.md)
- Phase A is a documentation checkpoint awaiting developer approval. Application, dependency and database changes and runtime verification belong to subsequent phases.

## FR-16 implementation and verification on 2026-12-06

- Implemented five role overviews, shared responsive navigation, persisted Light/Dark/System appearance and the approved design tokens. The Administrator overview and separate account management screen support legacy pagination and confirmation URLs. The Student attendance table and comparison use released counts and the original denominators. Placement Officer and Recruiter use their authorized account information.
- FR-16 uses the existing Supabase migrations, RLS policies, authorization and publication rules. Test data was confined to disposable loopback stacks.
- The database foundation suite passed 32/32, and the institutional and academic upgrade suites each passed 1/1 on this branch. The FR-16 changes introduced no database objects. The resumed review located and removed six unused Docker volumes and two temporary directories confirmed to belong to older disposable tests.
- The FR-01 application suite passed 13/13, including genuine session expiry and refresh, login and registration, approval, recovery, sign-out and same-session suspension.
- Captured and reviewed 16 PNGs from the isolated production build in .artifacts/fr-16. Browser checks reached all five roles, the attendance totals, legacy Administrator URL, tablet and mobile layout, keyboard drawer and theme persistence.

- The final isolated FR-02 and FR-16 run passed 9/9, including all five dashboards, HTML and RSC no-store and credential checks, direct role denials, suspended access, loading and unavailable data, released attendance and draft counts, and legacy Administrator URL compatibility. Chromium verified keyboard drawer controls, theme persistence, desktop, tablet and mobile layout and 320 px reflow. Axe returned zero violations for the scanned views.
- The institutional suite passed 8/8, including the mobile browser workflow and Administrator-to-Teacher checks. The Auth provider passed 1/1. Institutional and academic disposable stack security advisors each reported no issues.
- ESLint, TypeScript checking, the production build and the source and client credential scans passed. The isolated runner uses a production build for screenshots and direct loopback HTTP requests for integration fixtures after repeated development fixture connection resets.
- Verification used headless Chromium and axe. Additional browser engines and a manual screen-reader pass were outside the completed verification. Placement Officer and Recruiter provide account access until their workflows are implemented.
- Final cleanup found zero disposable containers, volumes, application or browser processes, and temporary project directories. The tests used separate loopback ports and project names and preserved the working database and genuine Administrator account.

## FR-16 refinement on 2026-12-06

- Refined the brand mark, landing page, authentication layouts and workspace headings with the approved indigo and teal tokens and Geist. The landing page describes active workflows and the planned AI-powered learning and performance prediction vision. Auth inputs now offer keyboard-accessible password visibility.
- Added Student summary metrics for official grades, registered subjects and released attendance. Teacher roster and review counts are scoped to one allocation. Administrator account and draft totals use existing authorized reads. The approval count is shown when the pending list is complete within the first page and otherwise links to account review. Account and Teacher records use desktop tables and responsive cards with existing safeguards.
- Removed button color interpolation across theme changes. Chromium verified immediate normal, hover and focus colors, keyboard and modal drawer behavior, password visibility, submission and disabled styling, and mobile reflow. The isolated academic and dashboard suite passed 9/9, with zero axe violations in the scanned views. Local database advisors found no issues.
- Captured 22 images in .artifacts/fr-16/refined, including the public and authentication screens, five dashboards, mobile and tablet views and management screens. The original captures are in the parent folder.
- The FR-01 provider and application suites passed 1/1 and 13/13, including account verification, recovery, approval, suspension, sign-out and session refresh. ESLint, TypeScript, the production build, and source, rendered HTML/RSC and client credential checks passed.

## FR-05 Phase A review on 2026-12-06

- Reviewed the Phase I requirements, ML methodology and mathematical model, project plans, migrations, academic release and attendance workflows, authorization, dashboards, existing verification and the current `ml/` directory.
- Documented a subject-level forecast, authorized data needs, six public candidates, cutoff-aware features, grouped temporal evaluation, proposed private inference and persistence, and approval decisions. Public-source review used metadata and data descriptors. Data acquisition, operating-data sufficiency, model training and evaluation are pending. [Phase A proposal](PERFORMANCE_PREDICTION_PROPOSAL.md)

## FR-05 infrastructure implementation on 2026-12-07

- Recovered the existing implementation from `feature/performance-prediction` at `b84f282`. Confirmed the earlier disposable migration replay and generated database types. The working database was at FR-02 and the Python 3.11.9 virtual environment was intact. Resumed the isolated verification and completed assessment type compatibility, explicit attendance coverage and both prediction pages' error handling.
- Implemented the loopback ML service, data validation, normalized features, chronological and Student-grouped offline evaluation, grading and statistical baselines, trusted artifact registry, Administrator model lifecycle, protected Student history and exact cutoff and correction checks. Added Student and Administrator navigation and documented the Teacher contract. [Architecture, Windows setup and handoff](PERFORMANCE_PREDICTION_INFRASTRUCTURE.md)
- Python passed **12/12** and `pip check` passed. The pipeline and private inference checks used disposable software fixtures. A real service process bound only to `127.0.0.1` and returned liveness `200`, unauthenticated readiness `401` and authenticated readiness `503` for an empty registry. The listener and Python fixture artifacts were removed.
- The isolated production Next.js build and application suite passed **10/10**, plus **1/1** for the Auth provider in that run. Chromium verified the Student unavailable-model view, Administrator model page, existing dashboards and selected accessibility rules. Tests exercised ownership, unauthorized, suspended and unconfigured scopes, cutoff and corrected inputs, forecast history and private dependency errors. The software-test artifact was refused activation. ESLint and TypeScript checking passed. The source and production client-bundle credential scan and browser response and asset checks passed.
- The separate FR-01 regression ran against the final migrated schema and passed **13/13**, plus **1/1** for the Auth provider. It verified genuine session expiry and refresh, revocation, suspension, Administrator bootstrap and private audit access. The isolated runners verified disposal of their containers and volumes.
- Fresh migration replay and the isolated FR-05 upgrade preservation check passed. The upgrade preserved an active fixture Administrator, institutional, academic and audit records. After a working-stack dry run, applied `20261206090233` to local Supabase at `127.0.0.1:54322`. Digests matched for 19 pre-existing relations and the one genuine confirmed Administrator remained active. The new window, model and forecast tables are empty. Database advisors returned no issues on the disposable and working local schemas.
- Genuine acquisition, pilot selection, institutional training, held-out model validation, error claims and activation remain pending. Model clearance requires separately approved source rights, a verified cutoff and grading regime, and a later institutional evaluation. Institution-level prediction accuracy and real-data readiness were outside the software checks. Teacher forecast access is deferred. [Dataset acceptance specification](PERFORMANCE_PREDICTION_DATASET.md)

## FR-06 Phase A review on 2026-12-07

- Reviewed the Phase I report’s FR-06 text and mathematical model against FR-02 assessment and release rules, the institutional hierarchy, live account and assignment checks, the Student workspace, FR-05 contracts and existing isolated verification. Documented the proposed engine, Student view, target and evidence provenance, conditional Teacher read contract and acceptance checks. [FR-06 design proposal](WEAK_AREA_DETECTION_PROPOSAL.md)
- Implementation and runtime verification are pending developer approval. This phase reviewed sources and checked the documentation diff. The working local database was untouched.

## FR-06 implementation and verification on 2026-12-07

- Implemented the approved single-assessment calculation, ranked Student view, versioned Administrator target workflow and released-only Teacher read endpoint. The current result includes benchmark, released mark, target and method provenance. The Teacher interface remains with Vivek. [Workflow, limitations and integration contract](WEAK_AREA_DETECTION.md)
- The production application suite passed **11/11**, with the Auth provider check **1/1**. Chromium exercised target configuration and Student navigation, ranking, mobile reflow and released evidence. Axe reported zero violations on the tested FR-06 views. The API suite verified target validation and retries, version changes, zero marks, absence, missing marks, correction, withdrawal, void, exact boundary, cross-assignment denial and suspended-account behavior. FR-06 ran with the FR-05 test service disconnected.
- ESLint, TypeScript, the production build and credential scans passed. Database foundation regression passed **32/32** and FR-05 Python regression passed **12/12**. Fresh migrations replayed and public database types were regenerated. The separate FR-06 upgrade passed **1/1** and preserved the fixture Administrator, institutional and academic data, audit entries and forecast history. Local advisors found no issues on the disposable production suite database. The runners verified disposable Docker cleanup.
- Applied only migration 20261207173653 to the working loopback database after the dry run. The digests for 22 existing relations matched before and after, the active confirmed Administrator was preserved, and the target table is empty. Working-database advisors found no issues.
- Genuine benchmark and target selection remains with the authorized Administrator. FR-06 uses current released subject evidence. Historical detections, topic analysis, retake substitution, aggregation and AI features are deferred.

## FR-07 Phase A review on 2026-12-07

- Reviewed the Phase I report, current project plans, FR-01/02/06 authorization and academic contracts, Student workspace, migrations and existing test suites. Verified the official Google SDK release, model IDs, pricing, lifecycle, quota guidance and provider data terms. [AI Tutor proposal](AI_TUTOR_PROPOSAL.md)
- Application implementation and runtime verification are pending developer approval. No dependencies were installed, no provider requests were sent, and the working local database was untouched. Project-specific model access, quota, billing, response quality and latency remain unverified.

## FR-07 implementation and verification on 2026-12-08

- Implemented the Student Tutor workspace and private owner-scoped chat API. Added a configurable official Gemini SDK adapter, bounded token counting and generation, safe Markdown, application rate limits and a Student-wide generation lease. General tutoring is the pilot default. Subject and FR-06 signals require per-send selection and approved provider and institutional data use. [Setup, API, limits and privacy](AI_TUTOR.md)
- Isolated FR-07 production verification passed **7/7** with the explicit Gemini test transport and no FR-05 service. Tests covered ownership and pilot authorization, privacy, academic context and unavailable-target fallback, quota, timeout, invalid credentials, unavailable model, malformed output, retries, concurrent sends and retention. Chromium verified the Student workflow and selected accessibility rules at 320, 390, 834 and 1440 px in Light, Dark and System. The scheduled worker purged an expired synthetic transcript. Local database advisors reported no issues.
- An additional isolated Tutor run passed **7/7** and covered stale leases, deletion during generation, revoked sessions and private RSC responses. Source and production client credential scans passed.
- Fresh replay and the isolated FR-07 upgrade passed. Upgrade verification preserved the active fixture Administrator, institutional and academic history, a configured FR-06 target and FR-05 history. The database foundation regression passed **32/32** and the FR-01 application regression passed **13/13**, with the local Auth provider check **1/1**. ESLint, TypeScript checking and the isolated Next.js production build passed.
- The final production academic regression passed **11/11**, covering FR-02, FR-05 infrastructure, FR-06 and the role dashboard browser checks. Disposable Tutor and academic advisors reported no issues, and the isolated runners verified cleanup.
- The isolated implementation run exercised the test transport. The subsequent working-local smoke report and read-only follow-up are recorded below.

## FR-07 working local smoke review on 2026-12-08

- The developer reported an initial **Tutor conversations could not be loaded** error while migration `20261207181309` was pending. After the developer reviewed the local dry run and applied the migration, the Tutor loaded and generated an academic reply.
- The pinned CLI confirmed that all eight repository migrations match the working loopback database history at 127.0.0.1:54322. Four completed General-mode replies at 14:13–14:22 IST recorded `gemini-3.5-flash-lite` as both the requested model and Gemini's reported model version. One active, email-confirmed Administrator and one active, email-confirmed Student owner of those replies were present. The review made no database changes and sent no Gemini requests.
- The developer verified provider usage in the correct IntelliLearn-AI project on 8 December 2026. The 1 Day view showed Gemini 3.5 Flash Lite on the Free tier, with a peak of 2 of 15 requests per minute, approximately 2,940 of 250,000 input tokens per minute, and 4 of 500 daily requests. The provider request count is consistent with the four completed General-mode replies.
- The developer checked the visible explanation of overfitting and underfitting for relevance, clarity and consistency with basic machine learning concepts. **FR-07 live provider connectivity is verified for the approved non-personal adult examination pilot.** Comprehensive quality evaluation, broader live action coverage and sustained-load or latency measurement remain outside the completed smoke check. The closeout updated documents only. [Manual verification results](AI_TUTOR.md#working-local-smoke-test)

## FR-04 Phase A review on 2026-12-08

- Reviewed the Phase I report and the existing FR-01/02/05/06/07/16 contracts, code, migrations and test coverage. Documented recommendation eligibility and ranking, availability-based scheduling, completion and regeneration, verified resource management, ownership, API contracts and the examination walkthrough. [FR-04 design proposal](PERSONALIZED_LEARNING_PROPOSAL.md)
- Phase A verification covers documentation links and diff checks. FR-04 implementation, executable verification and confirmation of genuine examination data are pending developer approval. The review used repository files and made no working database changes or provider requests.

## FR-04 implementation and verification on 2026-12-08

- Implemented live FR-06-based recommendations, Student-entered daily availability, deterministic scheduling for up to seven IST dates, task completion and undo, private versioned plan history and stale-evidence handling. Added Administrator verification and audit of the subject resource catalog and General-mode Tutor navigation. [Implementation, contracts and examination walkthrough](PERSONALIZED_LEARNING.md)
- The final isolated academic production suite passed **12/12**, with Auth provider check **1/1**. It exercised FR-04 scheduling, exact FR-06 ranks and revisions, missing and met targets, concurrent writes, resource verification, ownership, suspension, history, correction and rollback. Chromium verified the Student and Administrator views, keyboard opening of evidence, responsive reflow at 320, 390, 834 and 1440 px, Light/Dark/System, and zero axe violations in selected rules. Client HTML, RSC and JS credential checks passed. FR-04 ran with FR-05 disconnected and Gemini credentials unavailable.
- The database foundation regression passed **32/32**, the FR-05 Python regression passed **12/12**, and the isolated FR-04 upgrade passed **1/1**. The upgrade compared existing academic data, account state, targets, forecasts and Tutor history. Fresh migration replay passed and the isolated academic database advisors reported no issues. ESLint and the source credential-pattern scan passed.
- The FR-07 isolated production regression passed **7/7** with the test-only Gemini SDK transport. TypeScript checking and both isolated production builds passed. Database advisors reported no issues on the Tutor stack. The application, foundation and upgrade runners verified disposable resource cleanup.
- The working database dry run listed only migration **20261208101428** on loopback. Applied it locally and verified matching row counts and contents across **26 existing relations**, including accounts, official records and Tutor history. The three FR-04 tables were empty and working-local advisors reported no issues.
- The working stack has an active confirmed Administrator and Student and an existing Tutor conversation. It has zero current approved Student enrollments, zero current registrations, zero configured FR-06 target versions and zero verified resources. The working stack can show its genuine empty states. End-to-end planning with academic evidence was verified on isolated illustrative data. Production plan-history retention and storage limits remain for later review.

## Teacher academic analytics Phase A review on 2026-12-08

- Reviewed the Phase I report and existing Teacher allocations, dashboard, academic records, Student academic profile, authentication, migrations, shared UI and tests. Proposed assignment-scoped marks and attendance analytics and reuse of the FR-06 Teacher contract. [Phase A proposal](TEACHER_ANALYTICS_PROPOSAL.md)
- Phase A verification covered repository review, document links and diff checks. Implementation and executable verification await developer approval. The review made no changes to the application or working database.

## Teacher academic analytics implementation on 2026-12-08

- Added allocation-scoped roster search, exact-sitting marks and distribution, dated Student marks, weighted attendance comparisons and per-offering division summaries. Connected individual and assignment-level weak-area insights to the existing FR-06 reads. Academic record entry, correction and release use the existing workflows. [Methodology, permissions and walkthrough](TEACHER_ANALYTICS.md)
- The final isolated academic production suite passed **13/13** and its Auth provider probe passed **1/1**. It covered Student regressions, Teacher assignment and publication boundaries, decimal distribution bins, zero and missing data, attendance denominators, FR-06 status counts and private API denials. The Teacher checks ran with the Python prediction transport disconnected and Gemini credentials unavailable. Chromium verified the Teacher workspace at 320, 390, 834 and 1440 px, including Light, Dark and System, with zero axe violations in the scanned views.
- The foundation regression passed **32/32**, the institutional regression passed **8/8**, the FR-07 production regression passed **7/7** with the test-only Gemini transport, and the FR-05 Python software suite passed **12/12**. The institutional and Tutor runs each passed their Auth provider probe **1/1**. ESLint, TypeScript, both production builds, documentation checks, and source, browser response and client bundle credential scans passed.
- The disposable foundation, academic, institutional and Tutor runners replayed all migrations and verified container and volume cleanup. Local database advisors found no issues in the academic, institutional or Tutor stacks. This milestone added no migration, so a new upgrade-preservation run was unnecessary.
- The working local database was outside the verification run. Genuine examination academic records and a verified Teacher demonstration account remain unconfirmed. The walkthrough describes genuine empty states and an isolated illustrative demonstration.

## 2026-12-09 — FR-03 semester progression

- Added Student semester history, roadmaps and weekly plans, plus an Administrator progression review within Student academic management → Students and enrollments → View academic records. Eligibility remains undetermined until the applicable institutional criteria are verified.
- Four focused scheduling tests passed, along with targeted ESLint and typecheck. The original Supabase API on port 54321 responded to its health check. On the original app at port 3000, all three unauthenticated role-path requests returned 401 and the Student page redirected to sign-in. Signed-in dashboard workflows remain unverified.

## FR-07 Administrator-managed Tutor eligibility on 2026-12-09

- Added a private eligibility roster and grant and revoke actions under Manage accounts. The Administrator confirms adulthood for each active, email-confirmed Student. Tutor pages and protected operations enforce the roster and retain existing ownership, provider settings, limits and context controls.
- ESLint, TypeScript, the isolated production build and the focused Tutor eligibility suite passed. Chromium exercised the Administrator form. The suite verified same-session access changes, direct API denials and history preservation. Local advisors reported no issues and disposable cleanup was verified. No Gemini requests were made.
- The reviewed local dry run listed only migration 20261208194304. Applied it to the original working loopback database and carried over its one existing Tutor approval. Account, role, conversation and message snapshots matched. Removed the original application's obsolete local UUID setting. Existing exam snapshots were left in place.

## FR-15 Student Growth Tracker on 2026-12-09

- Added academic history and SGPA and CGPA comparisons to the Student dashboard, with released assessment previews and attendance counts. Self-reported study-task completion appears in a separate card. The implementation required no migrations, new dependencies or Gemini calls.
- Four focused model tests, targeted ESLint and TypeScript checks passed. On the original app at port 3000, the signed-out dashboard redirected to sign-in and the academic and study reads returned 401. The original Supabase health endpoint on port 54321 returned 200. Signed-in rendering against existing records remains unverified.

## FR-05 Granada research benchmark on 2026-12-09

- Verified the deposited ZIP against Zenodo's MD5 and checked one-to-one within-cohort attendance and label joins. Trained on 73 students from 2024/25 and scored 72 of 82 from 2025/26. Ten later records had no final mark. The feature is the attendance percentage for the first four numbered lab slots. The target is the semester-end course grade rescaled from 0–10 to 0–100. [Dataset release](https://zenodo.org/records/23403842)
- Held-out MAE, RMSE and R² respectively were 15.8305, 20.1074 and −0.0090 for the mean baseline, 14.3502, 19.0786 and 0.0916 for Linear Regression, 14.4205, 19.4452 and 0.0564 for Random Forest, and 14.3499, 19.4873 and 0.0523 for Gradient Boosting. The archived source and reproduction script are under ignored `ml/private/granada-research/`. These results apply to the Granada holdout. No artifact was staged or activated for Student predictions.
- Added Research Model Evaluation to the Administrator Prediction Models page. Targeted ESLint and server-render checks passed. The signed-out route on port 3000 redirected to sign-in. Signed-in browser rendering was outside this check.

## FR-08 Skill Gap Analysis on 2026-12-09

- Added the Student technical skill profile, saved career-role preferences, comparisons and verified learning resources. The dashboard and workspace navigation link to the new page. The comparison distinguishes missing skills, self-reported matches and verified competencies.
- Applied the additive migration and imported two source-backed benchmarks on the original local Supabase project. Verified all six private tables have deny-by-default RLS and the local advisors reported no warnings.
- Three model tests and the signed-in application check passed on port 3000. The check covered dashboard rendering, saved preferences, preservation of academic skills, competency precedence, verified resource links, stale saves, ownership and role restrictions. The test removed its temporary accounts. [Workflow and verification](SKILL_GAP_ANALYSIS.md)
- The developer confirmed manual Student dashboard verification on the original application.

## FR-09 Career Guidance on 2026-12-09

- Added Career Guidance to the Student dashboard and navigation. Each suggested path includes its evidence, role-specific learning priorities, benchmark source and available verified resources. Recommendations are generated on read from existing records. No migration or external AI call was required.
- Passed targeted ESLint, `npm.cmd run typecheck`, the three FR-08 model tests and the signed-in FR-08/09 application check on port 3000. The application check covered interest-only and competency-based discovery, preferred paths, roadmap ordering, resources, dashboard entry, role restrictions and cross-account isolation. Temporary test accounts were removed.
- The developer manually verified both career paths on the original application.


## FR-10 Project Recommendations on 2026-12-09

- Added four guided build ideas to the Student dashboard. Suggestions reuse FR-08 and FR-09 and include prerequisites, stack, milestones, outcomes, reasons and verified publisher links. Students can save ideas and record milestone completion.
- Applied additive migration `20261209130230` to the original local Supabase stack. Local security and performance advisors reported no issues.
- Targeted ESLint, TypeScript, all three skill-gap model tests and the signed-in FR-08 through FR-10 suite passed on port 3000. Chromium verified saving and reloading milestone progress. The suite also checked recommendations, stale revisions, cross-account isolation and role restrictions, then cleaned up the temporary accounts. Rerun from the repository root with the original local app and Supabase running and Chrome installed using `node --env-file=.env.local tests/skill-gap/application.mjs`.
- The developer manually verified FR-10 on the original application.

## FR-11 Hackathon Recommendations on 2026-12-09

- Added Student discovery, profile-based explanations, domain/mode/status filters, and private bookmarks. Added Administrator catalog review and withdrawal. Applied the additive FR-11 migration to the original local Supabase stack and imported two opportunities with organizer-backed registration details. [Catalog and workflow](HACKATHON_RECOMMENDATIONS.md)
- Targeted ESLint, TypeScript, both FR-11 model tests and the signed-in suite on port 3000 passed. Chromium verified bookmarking, persistence after navigation, and Administrator withdrawal. The suite also checked interest and skill matches, filter combinations, role restrictions, bookmark privacy, and suppression of withdrawn registration links. Local database security and performance advisors found no warnings.
- The developer confirmed manual verification on the original app.

## FR-12 Internship Guidance on 2026-12-09

- Added a Student dashboard link, source-backed recommendations, required-skill comparisons, preparation priorities, filters and private bookmarks. Added Administrator verification, revision-checked edits and withdrawal. [Workflow and sources](INTERNSHIP_GUIDANCE.md)
- Applied additive migration 20261209140052 and imported two official-source listings on the original local Supabase stack. Both private tables have RLS and deny direct anonymous and authenticated reads. The local security and performance advisors reported no warnings.
- TypeScript, targeted ESLint, both FR-11 model tests and the signed-in FR-12 application and Chrome check passed on port 3000. The check covered the dashboard entry, profile matches, filters, stipend verification, role restrictions, bookmark privacy and persistence, withdrawal, and an expired date-only listing. Temporary fixtures were removed.
- The developer confirmed manual verification on the original application.

## FR-13 Placement Recommendations on 2026-12-09

- Implemented graduate opportunity discovery, academic eligibility, skill and career-path explanations, preparation priorities, filters and private bookmarks. Added Recruiter submissions and Placement Officer and Administrator verification, publication and withdrawal.
- Applied the additive placement migration on the original local stack at port 3000 and imported two reviewed employer postings. Verified that the reference import is idempotent and the private tables have no direct client grants. [Workflow and sources](PLACEMENT_RECOMMENDATIONS.md)
- ESLint, TypeScript, FR-11 and FR-13 model tests, and the signed-in FR-13 HTTP suite passed. Local Supabase advisors reported no warnings. The optional Chrome run disconnected from its debugger, so the HTTP suite verified the rendered role pages and bookmark behavior through the API. Graduation batch remains undetermined where the employer requires one because Academic Profile has no verified batch.

## FR-14 Company Knowledge Base on 2026-12-09

- Added Student company search, industry filtering, private bookmarks, official sources and role-specific preparation. Added Administrator and Placement Officer draft, review, publication and withdrawal controls. [Sources and workflow](COMPANY_KNOWLEDGE_BASE.md)
- Applied migration 20261209145949 on the original local Supabase stack. Imported Amazon and Secfix and confirmed that a rerun added zero rows. The existing account, profile and placement counts matched before and after the migration and test cleanup. Supabase advisors reported no issues, and the three tables have RLS with direct client reads denied.
- ESLint, TypeScript, five FR-08 and FR-13 model tests and the signed-in FR-14 HTTP suite passed on port 3000. The suite covered role pages, official content, filters, verification, stale revisions, bookmark privacy, withdrawal, invalid input and suspension. All test fixtures were removed. Verification used rendered HTML and API requests.

## FR-17 Student Journey Memory on 2026-12-09

- Added the Student dashboard entry, dated cross-semester timeline, undated development records and source-linked guidance. The view reuses the Growth Tracker and the existing academic, learning, skill, career, project and bookmark records. No migration, dependency or Gemini request was required.
- ESLint, TypeScript and six FR-15/17 model tests passed. Signed-in HTTP checks on the original port-3000 application verified released results across semesters, an archived completion, evidence and provenance labels, guidance, bookmarks, dashboard navigation, draft exclusion, sign-in, role, ownership and suspension. Temporary fixtures were removed and starting row counts matched. Verification used rendered HTML.
