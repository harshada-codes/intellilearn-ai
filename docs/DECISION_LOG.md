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
