# Decision log
Confirmed by developer: sole developer; fresh rebuild; final Phase I report only for requirements; exclude Dyad implementation; Windows/VS Code/Codex; Docker installed and tested; Ubuntu removed; accounts confirmed.
Report-mandated stack and scope: see PROJECT_REQUIREMENTS and SYSTEM_ARCHITECTURE.
Proposed (not individually approved): FastAPI, monorepo, separate deployment environments, 45-table logical schema, future API/permission drafts, solo feature branches.
Open before upcoming milestones: account approval and bootstrap workflows, who verifies marks, subject/syllabus source, academic assessment model and API payloads.
Open before intelligence: authorized dataset, prediction target, leakage-safe evaluation, model algorithm, thresholds, Gemini model/limits/privacy/retention, ML deployment.
Open before career/learning: verified resources, skills and role datasets, opportunity sources, recruiter workflows, growth indicators, memory retention, hosting and acceptance criteria.
Record each approval with date and rationale. Report ambiguity: ER diagram embeds role/attendance/semester differently from accompanying text; proposed separation needs review.

## Foundation approval on 2026-12-05

- The report specifies Next.js, React, and Tailwind CSS in sections 3.5 and 4.2. The developer approved TypeScript and npm, along with the App Router, ESLint, `src/`, and the `@/*` alias, in the initialization brief.
- The developer approved placing the application in the existing repository root and following the directory layout in `SYSTEM_ARCHITECTURE.md`. The scaffold scope covers the public landing page and its build tooling.
- The scaffold uses ESLint 10 with the Next.js Core Web Vitals config, the TypeScript ESLint recommended config, and the React Hooks plugin. This resolved the generated preset's peer dependency warnings and passed strict dependency resolution.

## Local Supabase setup on 2026-12-05

- The developer approved a Docker-based local Supabase environment and deferred application schema and authentication. The setup uses the standard CLI Docker stack and pins `supabase` 3.5.0, `@supabase/supabase-js` 2.120.0 and `@supabase/ssr` 0.12.7 in the npm lockfile.
- The local project uses the CLI-generated JSONC configuration, PostgreSQL 17 and standard Supabase ports. Local signup and seeds are disabled. Optional analytics is disabled because its Vector container requires a Docker API listener that is unavailable on this Windows setup. Future Data API grants require an explicit decision because automatic exposure of new tables is disabled.
- The browser and request-scoped server clients use the publishable key. Before adding authenticated routes, approve the registration, account approval, admin bootstrap and role rules. Decide which routes refresh sessions in the Next.js Proxy and preserve the SSR SDK’s cache headers.
- Application database structure, table grants, RLS policies and any local seed data still require developer approval.
- Docker Desktop 4.101.0 published Supabase ports on all interfaces even when the project bridge requested loopback. The developer approved setting Docker Desktop's port binding preference to `default-local-port-binding` and restarting Docker. This preference applies to new containers with an implicit host binding. The restarted project was verified on IPv4 and IPv6 loopback.

## Database foundation review on 2026-12-05

- **Confirmed scope.** The current brief authorizes review of the nine foundation tables and requires developer approval before migrations. Local Supabase and versioned migrations are the implementation targets. The reference configuration is limited to the specified role, branch, semester, year-level and division values.
- **Proposed for approval.** Adopt the table relationships, immutable reference codes, one current role per profile, account status domain, deletion behaviour and configuration in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Adopt the foundation access matrix, including the Administrator read scope, Student and Teacher self-name edits, and the current-session cutoff for teacher allocations, in [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md).
- **Open for later milestones.** Account registration, provisioning, approval, first Administrator bootstrap, administrative write authorization and audit, Auth session revocation, retention and hard deletion, the verified academic calendar and subject/syllabus sources, historical allocation access, and academic or recruitment disclosure rules.

## Database foundation approval on 2026-12-05

- **Approved.** Implement only the nine foundation tables, fixed reference data and least-privilege access matrix on local Supabase. Each user can have one current role. New profiles default to pending and role grants require trusted provisioning. Pending and suspended users are denied protected data even if they still hold a valid Auth session.
- **Approved provisioning requirements.** Provision the first Administrator through a trusted administrative operation. Require account approval for Student registration, authorized provisioning for Teacher and Placement Officer accounts, and Administrator verification for Recruiter registration. Those workflows and their UI are deferred.
- **Approved historical protections.** Preserve referenced institutional relationships and deny historical teacher access until explicitly authorized. Institutional operational data requires verified sources. The allocation foreign key includes the division's session so changing a division's session cannot silently move its historical allocations.
- **Deferred.** Administrative writes and audit logging, Auth session revocation, retention and hard deletion, verified session dates and partial overlap rules, syllabus versioning, enrollment-based access and cross-module disclosure rules.


## FR-01 approval and implementation on 2026-12-05

- **Approved.** Application-mediated Student and Recruiter registration, verified email separate from manual approval, Administrator-controlled Teacher and Placement Officer provisioning, and local-operator first Administrator provisioning. Enrollment is checked against genuine institutional records. Staff identity is checked against authorized faculty records or institutional appointment information. Recruiter affiliation is checked independently against legitimate company information.
- **Approved.** Use local Mailpit, a 12-character minimum password, a 15-minute code validity, a 60-second resend interval, database-controlled roles and status, non-Administrator suspension, and append-only administrative audit events. Use server-managed SSR cookies and Next.js Proxy session refresh.
- **Implemented design.** Keep direct Auth signup disabled and turn off autoconfirm. Use an application reservation before Auth creation and resume interrupted work using the bound identity. Use the signed password authentication method and live Auth session in the foundation role lookup so a revoked or OTP-only session does not grant protected access.
- **Deferred.** Automated verification, reactivation, unrestricted role changes, additional Administrators, account deletion and retention policy, institutional hierarchy management, and cloud deployment. The application relies on manual Administrator checks and the supported loopback deployment.

## Institutional hierarchy Phase A proposal on 2026-12-05

The Phase I report treats branches, divisions, semesters, subjects and Teacher allocations as a shared capability, gives Administrators institutional oversight and limits Teachers to authorized academic information. The figure's embedded semester and academic-year values are covered by the approved normalized foundation. The report specifies the six branches, A/B labels and eight semesters across four year levels. It leaves the academic calendar, subject catalog, assignment timing and administrative lifecycle to implementation decisions. [Phase I report §§3.2, 4.3, 4.7 and A.2.1–A.2.6](reference/IntelliLearn_Report.pdf)

Phase A proposed a shared application module with six Administrator sections and the Teacher current allocation view in the existing account area. It identified calendar overlap, allocation timing, correction limits, source references and multiple Teacher allocations for developer approval.

## Institutional hierarchy approval on 2026-12-05

- **Approved configuration and calendar.** Keep branches, semester mapping and allowed division labels fixed. Reject all overlapping session dates, including shared bounds, and use inclusive `Asia/Kolkata` dates. Manual timetable-based activation controls Teacher access within a session that may contain both semesters.
- **Approved record lifecycle.** Allow corrections of unused records during eligible sessions. Freeze referenced sessions, divisions and subject definitions. Archive subjects after current and upcoming active allocations are deactivated. Keep the original code in the uniqueness scope. Start allocations inactive, retain the same row through state transitions and allow multiple eligible Teachers for the same subject and division. Retain ended sessions and allocation history for Administrator review.
- **Approved sources and access.** Require manual verification against an authorized source and record a concise source reference. Use existing active Teachers with confirmed email and database Teacher roles. Reuse FR-01 authorization, restrictive RLS and the append-only audit log, with successful writes and events in one transaction. Build the six sections and Teacher read-only view in the existing account area. [Database rules](DATABASE_SCHEMA.md#institutional-hierarchy-management) · [Roles](ROLE_PERMISSIONS.md#institutional-hierarchy-permissions) · [API](API_CONTRACTS.md#institutional-hierarchy-contracts) · [Verification](TESTING_STRATEGY.md#institutional-hierarchy-verification)
- **Deferred.** Semester-specific dates, historical Teacher access, historical backfill, session and division withdrawal, corrections to referenced records and FR-16 dashboards. Same-code syllabus revisions in one branch and semester require a separately approved design before changing uniqueness or historical relationships.

## FR-02 Phase A proposal on 2026-12-05

**Design checkpoint before approval.** The Phase I report requires the academic profile and relevant records, role-scoped access, consistent institutional relationships and raw data sufficient to normalize academic scores. The proposals cover implementation choices where the report leaves the schema or permissions open. The existing FR-01 and hierarchy approvals still apply. [Requirements and data model](DATABASE_SCHEMA.md#fr-02-student-academic-profile) · [Permissions](ROLE_PERMISSIONS.md#fr-02-permissions) · [API and account views](API_CONTRACTS.md#fr-02-api-contracts) · [Verification plan](TESTING_STRATEGY.md#fr-02-verification)

| Decision for approval | Proposed default and information still needed |
| --- | --- |
| Student identity and approved personal fields | Bind one academic profile to an existing verified Student account. Use the institution's unique enrollment number and a division-scoped roll number when available. Confirm their issuers, formats, uniqueness scope, reuse rules and verification source. Approve the existing display-name edit and optional self-reported skills, interests and career goals. Confirm whether any other personal information or separate official name is required. |
| Enrollment and subject membership | Require verified effective dates and one effective enrollment at a time. The Administrator records real transfers, repeat placements, withdrawals and completion. Register each Student's subjects using the verified roster, including electives. Confirm the source for effective dates, allowable overlap or concurrent programs, roll-number reuse, and any mid-enrollment subject changes. |
| Assessment and official results | Use Administrator-maintained, source-backed assessment definitions with stable sitting identifiers and approved maximum marks. Record the institution's published result and CGPA at its original scale. Confirm verified assessment types, sitting IDs, precision, retake and missing or excused rules, grading scale, outcome codes, authorized issuers and acceptance workflow. |
| Attendance | Start with verified per-subject daily session counts and preserve the numerator and denominator. Confirm whether the institutional source supplies daily totals, individual periods or cumulative totals and how cancelled, excused or partial sessions affect the denominator. |
| Authority and corrections | Teachers enter and correct their own observations for active assignments within the current enrollment. The Administrator corrects eligible official values or voids proven errors with a verified reason and preserves audit history. Confirm whether Teacher entry may be immediately visible, whether a verifier or deadline is required, and who may approve post-close re-entry, used assessment changes or historical errors that require reassignment. |
| History, audit and privacy | Keep current and historical official records, explicit voids and private audit events with source and before/after values. Confirm the authorized audit reviewer and retention rules, and whether historical backfill is required. Require separate approval for hard deletion, historical Teacher access and private academic disclosure to Placement Officers or Recruiters. |

Institutional source confirmation determines the validation of identifiers, attendance, marks and results. A future ML milestone still requires approval of the dataset, target, features, cutoff, evaluation and privacy rules. The subsequent FR-02 approval records the selected implementation rules.

## FR-02 approval and implementation

- **Approved.** Expand the four-table draft to seven academic tables. Use existing Supabase Auth, profile and role ownership and derive session, branch and semester through the verified division. Store institutional identifiers as strings, keep roll numbers with individual placements, and limit personal edits to the existing display name and the approved self-reported fields.
- **Approved.** Keep non-overlapping dated placements and explicitly register verified compulsory subjects and electives. Preserve the prior placement when an Administrator closes it and records an authorized successor. Configure verified assessment definitions and freeze them when referenced. Record distinct verified assessment sittings with different identifiers.
- **Approved.** Preserve exact marks, explicit absence and unavailable values, subject-day attendance counts including valid zero expected sessions, and issued CGPA and SGPA with verified scales and status. Preserve original values, dates and recorder provenance. Keep grades and results as supplied by the institution.
- **Approved.** Require Administrator verification and release before Student visibility. An eligible Teacher may enter and correct their own observations. Correction of a released observation withdraws its current publication pending a new release. Authorized voids preserve the row. Audit successful official writes and use atomic revisions and idempotent request IDs.
- **Implemented decisions.** Resolve the first recorder from the retained assignment. Store releases and voids as timestamps and keep actors, necessary prior values and correction reasons in the existing private audit table. Keep the audit trail and self-reported fields outside general academic read access. An assessment's stable sitting identifier represents basic retake separation. Retake equivalence, merged grades, imported historic enrollments or observations, institutional weights and large-scale data import remain outside FR-02.
- **Open for future work.** Confirm institutional data before use, including applicable identifiers, course and elective sources, grade scales, outcome codes and any retention policy. Obtain separate approval for repair of a referenced assessment definition, historical backfill, broader historical Teacher access, disclosures and future ML data access. [Implemented schema](DATABASE_SCHEMA.md#fr-02-student-academic-profile) · [Access rules](ROLE_PERMISSIONS.md#fr-02-permissions) · [API contracts](API_CONTRACTS.md#fr-02-api-contracts) · [Test strategy](TESTING_STRATEGY.md#fr-02-verification)

## FR-16 Phase A proposal on 2026-12-06

Developer review is pending for the design tokens and theme scope, shared workspace navigation and Administrator account-route compatibility, the five role layouts and authorized data summaries, and the proposed icon, font and accessibility dependencies. The proposal uses the approved FR-01 and FR-02 data and permissions. [FR-16 design proposal](ROLE_BASED_DASHBOARDS_PROPOSAL.md#developer-approval)

## FR-16 approval on 2026-12-06

- Approved the Geist wordmark and original brand mark, semantic slate, indigo and teal palette, 4 px spacing, Light/Dark/System appearance and responsive workspace chrome.
- Approved the five role overviews, a dedicated Administrator accounts route with legacy query compatibility, and the existing authorization, role routing and record workflows. Student attendance uses released counts and visible denominators. Administrator summaries use RLS-scoped counts and the verified academic session. Placement Officer and Recruiter views use their own account data.
- Approved Lucide React and development-only axe-core pinned in the npm lockfile. The locally bundled Geist Sans 1.9.2 variable WOFF2 retains its SIL Open Font License.
- Approved isolated verification and screenshot capture for all five roles, public entry, themes and representative academic and institutional workflows. Prediction, weak-area detection, AI and recruitment and placement operations remain deferred. [Design proposal](ROLE_BASED_DASHBOARDS_PROPOSAL.md)

## FR-16 visual refinement on 2026-12-06

The developer accepted the FR-16 functional implementation and requested a focused brand, layout and dashboard refinement. The existing themes, tokens, permission boundaries and workflows remain the basis for the refinement. Student summary attendance divides total released attended sessions by total released expected sessions within the current enrollment. Teacher roster and review metrics describe one selected allocation. Approval readiness uses the existing account review data when its pending list can be verified as complete. [FR-16 verification](PROGRESS.md)

## FR-05 Phase A proposal on 2026-12-06

Developer approval is pending for a pilot that forecasts a verified final subject total from records released by an early-semester cutoff. The preferred training and evaluation source is an authorized institutional extract with timed observations, genuine official labels and stable Student linkage across cohorts. The public candidates reviewed support related research tasks or have gaps in timing, compatibility or rights for this setting. The proposal records open decisions on the pilot subject, source, timing, evaluation gates, role access, service and persistence. Phase B requires separate approval. [Design and feasibility proposal](PERFORMANCE_PREDICTION_PROPOSAL.md#developer-decisions-required-before-phase-b)

## FR-05 infrastructure approval and team coordination

- Approved the subject-level target and the Python 3.11, FastAPI, Node and Supabase infrastructure independently of dataset acquisition. Implement feature availability and compatibility checks, reproducible offline evaluation, trusted releases, Administrator lifecycle controls and private Student forecast history. Keep training and activation of a genuine institutional model behind separate approvals.
- Prefer Computer Engineering if the academic or examination custodian can provide an authorized compatible extract. Confirm the exact subject, grading regime, eligibility and acceptance thresholds after a feasibility review. Keep public research artifacts separate from institutional releases.
- Store source-backed forecast windows because the academic schema has no per-offering cutoff and closing times. Keep windows, model metadata and forecast provenance in a private deny-by-default schema. Revalidate Student ownership and live sessions at each read and commit. Leave Teacher access deferred pending explicit approval of exact assignment scope.
- On 7 December 2026, Harshada owns FR-05, Student and shared integration. Vivek is developing Teacher analytics from stable `develop` on `feature/teacher-analytics`. FR-05 adds Student and Administrator navigation and keeps existing Teacher routes and permissions. [Infrastructure and Teacher handoff](PERFORMANCE_PREDICTION_INFRASTRUCTURE.md#teacher-integration-contract-for-vivek)

## FR-06 Phase A proposal on 2026-12-07

Developer approval is pending for a current-enrollment subject pilot using one verified assessment per offering, versioned targets with institutional or learning provenance, and on-demand results independent of FR-05. The report describes a logical `WeakArea` entity. Approve the proposed read projection or specify required persistence. Teacher access is a separate decision on the exact current assignment and released-only projection. Harshada owns the shared contract and integration. Vivek owns Teacher analytics. [Phase A decisions](WEAK_AREA_DETECTION_PROPOSAL.md#developer-approval-required)

## FR-06 approval on 2026-12-07

- Approved subject-level detection using one verified original assessment and one released numeric mark as minimum evidence, exact below-target comparison and descending gap in percentage points. Aggregation, retake substitution, attendance scoring, severity classifications and topic detection are deferred.
- Approved audited Administrator configuration of versioned institutional and learning targets. Genuine offering, benchmark and source selection remain with the authorized Administrator. Approved on-demand results with assessment, record, target and method provenance. Historical snapshots are deferred to FR-15 review.
- Approved the Student detail view and Teacher read access restricted to a Teacher’s exact current active assignment and the Student’s eligible current registration, using released evidence. Harshada owns shared security and integration. Vivek owns his Teacher presentation. FR-04, FR-07 and FR-15 can consume the approved methodology after their own review. [Implemented contracts and verification workflow](WEAK_AREA_DETECTION.md)

## FR-07 Phase A proposal on 2026-12-07

Developer approval is pending for a local, adult-only exam pilot using `@google/genai` and `gemini-3.5-flash-lite`, private Student conversation storage, opt-in FR-02/06 context and bounded non-streaming responses. Approve the project tier, data use, audience, quota, retention, API and Student UI before Phase B. A non-personal demonstration with academic context disabled is proposed if billing or genuine Student data use is pending. [Developer decisions](AI_TUTOR_PROPOSAL.md#developer-decisions-required-before-phase-b)

## FR-07 approval on 2026-12-07

- Approved the `@google/genai` integration for a local adult-only exam pilot using configurable `gemini-3.5-flash-lite` and bounded non-streaming responses. Use non-personal prompts initially. Billing requires separate developer approval. Genuine Student context requires verified provider data terms and institutional authorization.
- Approved the Student workspace, private ownership, rename and delete, and a 90-day application retention policy. Tutor uses the existing live Student authorization. Default to General on each send. Subject and FR-06 revision guidance require per-send selection and the server's paid-project and data-use attestations.
- Approved configurable defaults of 4,000 input characters, 2,048 output tokens, ten eligible recent messages, three sends per minute, 30 per day and a 45-second provider-stage deadline. Limit generation to one active request per Student. Implement expiry from creation or the last accepted turn and a daily local database purge. [Implementation and verification guide](AI_TUTOR.md)

## FR-07 pilot verification closeout on 2026-12-08

The recorded smoke test verifies live Gemini connectivity within the approved Free-tier, non-personal adult examination pilot. The pilot scope remains General mode. Broader response-quality evaluation and live use of private academic context remain outside this verification. [Manual evidence](AI_TUTOR.md#working-local-smoke-test)

## FR-04 Phase A proposal on 2026-12-08

Developer approval is pending for recommendations based on the existing FR-06 rank, explicit Student availability for a short revision plan, private task completion and plan history, and an Administrator-verified resource catalog. The proposal uses three private tables with live recommendation reads, preserves the General-mode Tutor boundary, and runs independently of FR-05. Confirm the methodology, lifecycle and retention, API, permissions, and genuine resource and examination data sources before Phase B. Harshada owns the Student and shared work. Vivek owns Teacher analytics. [FR-04 proposal and approval decisions](PERSONALIZED_LEARNING_PROPOSAL.md#decisions-required-before-phase-b)

## FR-04 approval on 2026-12-08

- Approved on-demand use of the exact FR-06 ranks and provenance, optional maintenance and evidence-neutral general revision, and the two approved subject-level activity templates. FR-04 has no dependency on Gemini or an activated prediction model.
- Approved plans of up to seven IST dates, Student-selected daily minutes and block duration, one active plan, explicit replacement confirmation, completion and undo during eligible current plans, stale-state explanations, and retained private history for the examination pilot. Production retention and storage limits require subsequent review.
- Approved the three private tables, owner-only Student operations, audited Administrator resource verification, and the API and workspace scope. Resource curation requires genuine verified sources. The existing General-mode Tutor entry preserves the adult pilot, tier and context decisions. [Implemented workflow and contracts](PERSONALIZED_LEARNING.md)

## Teacher academic analytics Phase A proposal on 2026-12-08

- The developer returned the project to a single-developer approach. Harshada now owns both modules, shared architecture, database migrations, security and final integration on `feature/teacher-analytics-integration`. This supersedes the earlier division of responsibilities. Vivek’s branch requires separate review before any modification or merge.
- Developer approval is pending for released-only analytics and workspace scope, institutionally verified assessment comparability, the optional assignment-level FR-06 summary and examination data availability. FR-05 Teacher access remains deferred. [Phase A proposal](TEACHER_ANALYTICS_PROPOSAL.md#decisions-for-developer-approval)

## Teacher academic analytics approval on 2026-12-08

- Approved released-only analytics for current authorized assignments, exact-sitting marks comparisons, raw marks and attendance denominators, Student and offering summaries, and existing workspace themes. Use dated scores because a verified comparable assessment series is unavailable.
- Approved assignment-level counts and individual FR-06 findings through the existing scoped engine. Preserve the existing publication and authorization rules. The initial implementation adds no migrations, endpoints or dependencies. FR-05 Teacher access remains deferred.
- Genuine examination records remain unconfirmed. Preserve the working local stack and use a separate disposable local stack for labelled illustrative verification. Preparing a persistent combined examination environment is a separate milestone. [Implementation and walkthrough](TEACHER_ANALYTICS.md)

## FR-03 implementation on 2026-12-09

- The Phase I report (§2.5 and Table 3.1) specifies semester roadmaps and weekly study plans. FR-03 reads the existing verified enrollment dates, configured semester labels, subject registrations and released result status. Student roadmaps use seven-day periods starting on the placement's first day, with the last period clipped to the exclusive end date. Weekly activities reuse the approved review and practice templates.
- Student and Administrator progression views show dated placements and released official results. Eligibility remains undetermined pending verified, applicable promotion rules for the program and curriculum cohort, including backlog/ATKT treatment, outcome code meanings and any exceptions. The existing verified placement and successor workflows remain the authority for changes to enrollment.
- The read-only academic endpoint uses the existing role checks, signed-user RLS and scoped registration reader. No migration, Gemini call, or prediction model is needed.

## Administrator-managed Tutor eligibility on 2026-12-09

Replace the original app’s environment UUID allowlist with a private eligibility roster. An Administrator must verify adulthood and explicitly grant access to an active, email-confirmed Student. Keep account approval and Tutor eligibility separate. Revocation blocks further Tutor access while retaining conversations under the existing retention policy. Carry forward the previously approved local Student. Preserve credentials, provider tier, academic context restrictions and rate limits.

## FR-15 Student Growth Tracker on 2026-12-09

- The academic tracker implements the existing-data scope of the Phase I report (§1.4.8 and Table 3.1). The Student dashboard shows up to six verified placements and their released semester results, attendance and assessment observations. Full records remain available in Academic Profile.
- Each GPA comparison uses the latest eligible pair within the preview. Both observations must be of the same GPA type, on the same scale and from adjacent semesters in the same branch. Individual marks and attendance are shown with their original context. Comparable assessment sittings and attendance coverage cannot be established from the available records.
- Show completion separately for up to three recent study plans as Student-reported counts. Existing academic and learning reads enforce live session and ownership checks. Career milestones require verified longitudinal records and remain pending.

## FR-05 Granada research benchmark on 2026-12-09

- Limited the CC BY-NC-ND 4.0 benchmark to private noncommercial analysis of the first four numbered lab attendance slots. The release provides neither grade release timestamps nor cross-cohort Student linkage. The two-cohort experiment uses a separate evaluation script and leaves SPPU validation and production eligibility unchanged. [Dataset release](https://zenodo.org/records/23403842) · [License](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en)
- Selected Linear Regression as the preferred experimental model based on the lowest held-out RMSE and highest R². The Administrator page shows only aggregate research results and source attribution.

## FR-08 Skill Gap Analysis on 2026-12-09

- Use scope-labeled, dated career-role benchmarks with verifiable skill links and a separate operator-reviewed catalog import. Start local verification with selected O*NET software skills for Software Developers and Data Scientists and publisher-hosted learning resources. Keep applicability to local employers open until a local source is verified.
- Use the existing academic skills as the initial self-reported list. Save technical skills and multi-role preferences together under Student ownership. Compare presence of evidence without proficiency scores. Treat missing skills as the first learning priority and self-reported matches as development or evidence priorities. Verified competencies require separately recorded evidence from a trusted operator. [Implementation and checks](SKILL_GAP_ANALYSIS.md)

## FR-09 Career Guidance on 2026-12-09

- Implement Phase I report §2.7 and Table 3.1 through a Student-only, read-only dashboard page. Use the existing academic interests and FR-08 catalog, preferences, comparisons, and authorization. Match whole interest entries to benchmark skill names or role titles after normalization, including common forms such as software development and data science.
- Order paths by saved preference, matching interest, verified competency and self-reported match, with catalog order for ties. Explain the available evidence on each path. Roadmaps prioritize missing skills, then practice and documentation of self-reports, then application of verified competencies. Reuse the verified resource links and publish the scope of each benchmark on its card. The initial catalog covers two roles using selected U.S. job-posting skills. [Catalog provenance](SKILL_GAP_ANALYSIS.md#catalog-and-verification)


## FR-10 Project Recommendations on 2026-12-09

- Phase I Table 3.1 calls for project suggestions based on interests, skills and learning objectives. Use original build briefs for the two current FR-08 career benchmarks. Match Academic Profile interests and career goal topics with FR-08 skills and FR-09 paths. Rank preferred paths first, then interest and goal matches, relevant skill gaps, verified skills and self-reports. Each card explains its evidence and links to publisher resources checked on 2026-12-09.
- Store each Student's saved idea and self-reported milestone checklist privately. The checklist remains available as profile evidence changes. A duplicate save preserves progress and revision checks protect concurrent updates. Project completion records checklist progress only and does not confer a verified competency. Keep project and milestone codes stable for saved checklists. Matching runs within the application and uses zero Gemini requests.

## FR-11 Hackathon Recommendations on 2026-12-09

- Use organizer websites and organizer-managed registration listings as the source of truth. Administrators review and update the catalog using the existing live-session and database role checks. Registration status follows confirmed timestamps and any confirmed early closure. Withdrawing verification retains bookmarks and removes registration links and discovery visibility.
- Reuse FR-08 and FR-09 plus Academic Profile interests and goals for explanations and ranking. Keep bookmark ownership in the database. Store reviewed event data in the catalog through an optional reference import. Use no external API, automated scraping or Gemini. [Catalog maintenance and sources](HACKATHON_RECOMMENDATIONS.md)

## FR-12 Internship Guidance on 2026-12-09

- Use public employer or programme notices and an Administrator-reviewed catalog. Keep internship and bookmark records in a separate private schema using FR-11's live-role and revision checks. Record source-verified stipend details only, preserve date-only deadlines and keep private bookmarks when verification is withdrawn.
- Reuse FR-08 competencies and FR-09 career paths. Compare explicitly listed required skills, and use published focus areas and related career-path gaps to guide preparation when the employer provides no fixed skill list. Keep eligibility review with the applicant and employer. Use manual source review with zero Gemini or paid API calls. [Workflow and sources](INTERNSHIP_GUIDANCE.md)

## FR-13 Placement Recommendations on 2026-12-09

- Reuse the FR-11 and FR-12 catalog pattern, FR-08 skills, FR-09 paths, and released academic evidence. Require separate source verification and publication. Recruiters submit their own verified company's postings. Placement Officers and Administrators review and manage listing visibility. Private bookmarks and academic evidence remain Student-scoped.
- Compare exact published branch restrictions and same-scale CGPA. Batch restrictions and criteria outside the verified evidence require manual confirmation. Publish the two reviewed graduate roles through a rerunnable reference import. [Workflow and sources](PLACEMENT_RECOMMENDATIONS.md)

## FR-14 Company Knowledge Base on 2026-12-09

- Phase I Table 3.1 and the detailed module description call for company and role preparation. Use manually reviewed employer sources for profiles and one scoped hiring summary per company where available. Store original practice suggestions separately and do not infer recruitment steps, candidate experiences or compensation.
- Reuse published FR-13 postings by matching trimmed, case-insensitive company names. Display role requirements with their own sources and compute preparation from FR-08 and FR-09 using the existing placement matching logic. Keep bookmarks scoped to the Student. Authorize Administrator and Placement Officer review, publication and withdrawal under the existing live-session checks, with revisions and an event recorded on every catalog write. [Sources and workflow](COMPANY_KNOWLEDGE_BASE.md)

## FR-17 Student Journey Memory on 2026-12-09

- Implement Phase I Table 3.1 and the embedded paper's §4.3 as a read-only Student dashboard view. Reuse the FR-15 enrollment labels, grade handling and source readers, with links to FR-03, Academic Profile and the Growth Tracker for detail. Read study history through the existing owner-scoped plan cursor.
- Date milestones from verified enrollment and result records, recorded plan creation and task completion, and competency verification. Date current FR-06 findings by their benchmark assessment and identify them as current. Display self-reported skills, career preferences, project checklists and professional-development bookmarks as undated where the source projection has no event date. Verification of a catalog listing establishes its source, while bookmarking records a Student's interest.
- Generate guidance inside the application from released FR-06 evidence and relevant recorded practice, comparable released SGPA results, or marked project milestones for a preferred career role. Existing source reads retain live role, ownership and publication checks. Journey Memory introduces no stored history, external provider calls or changes to Tutor consent.
- Historical weak-area snapshots, overwritten self-reports, separately verified certifications and participation, and actual placement outcomes require source records that the current application does not hold.
