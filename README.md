
# IntelliLearn AI

Personalized Learning and Performance Prediction Platform. The Phase I report is the requirements authority for this rebuild. The application includes local email/password authentication, five role dashboards, institutional management and verified academic records.

## Run locally on Windows

Use Node.js 24, npm, and Docker Desktop with the Linux engine. This workstation uses Docker Desktop's loopback publishing default. Verify Docker Engine access with docker version before starting local Supabase. [Docker port binding settings](https://docs.docker.com/desktop/enterprise/hardened-desktop/settings-management/settings-reference/#port-binding-behavior)

Run from the repository root in PowerShell.

~~~powershell
npm.cmd ci
$env:DO_NOT_TRACK = '1'
npx.cmd --no-install supabase start
npx.cmd --no-install supabase db push --skip-vault
~~~

If the stack was already running from before FR-01, use supabase stop followed by supabase start to load the Auth configuration. The normal stop command preserves the local volumes. Supabase CLI 3 targets the local database for the migration command shown above.

Set the application environment in the PowerShell process that will run Next.js or the bootstrap command. Keep the output of CLI status in memory because it includes privileged credentials.

~~~powershell
$localStatus = npx.cmd --no-install supabase status -o env
if ($LASTEXITCODE -ne 0) { throw 'The local Supabase stack is unavailable.' }
foreach ($line in $localStatus) {
  if ($line -match '^API_URL="?([^"]+)"?$') { $env:NEXT_PUBLIC_SUPABASE_URL = $Matches[1] }
  if ($line -match '^PUBLISHABLE_KEY="?([^"]+)"?$') { $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $Matches[1] }
  if ($line -match '^SECRET_KEY="?([^"]+)"?$') { $env:SUPABASE_SECRET_KEY = $Matches[1] }
}
if ($env:NEXT_PUBLIC_SUPABASE_URL -ne 'http://127.0.0.1:54321') { throw 'Expected only the local Supabase API.' }
$env:AUTH_RATE_LIMIT_SECRET = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:INTELLILEARN_APP_ORIGIN = 'http://127.0.0.1:3000'
npm.cmd run dev -- --hostname 127.0.0.1
~~~

Open [IntelliLearn AI](http://127.0.0.1:3000) using that exact origin. Keep the secret key and rate-limit key in server process variables or an ignored local environment file. Reserve the NEXT_PUBLIC prefix for the two public Supabase settings. Use HTTPS when serving a production build with authentication because its session cookies are Secure.

| Service | Local address |
| --- | --- |
| IntelliLearn AI | http://127.0.0.1:3000 |
| Supabase API | http://127.0.0.1:54321 |
| PostgreSQL | 127.0.0.1:54322 |
| Supabase Studio | http://127.0.0.1:54323 |
| Mailpit | http://127.0.0.1:54324 |

## Provision the first Administrator

Use the same local environment variables in a second PowerShell window with trusted Docker Engine access. Substitute the real name and mailbox of the authorized operator. Run the command, open Mailpit, and complete email verification and password setup at /auth/verify. Run the same command again to activate the account, then sign in. The database refuses subsequent Administrator bootstraps.

~~~powershell
node scripts/bootstrap-admin.mjs '<operator-email>' '<operator-full-name>'
~~~

Email setup and recovery send one-time codes to local Mailpit. A person chooses their own password during setup. If a confirmation code has already been consumed and password setup failed, request a recovery code to finish setup. Repeated setup emails are subject to the 60-second resend interval.

## Manually verify authentication

Use an isolated local stack for synthetic users. On a working development database, use genuine authorized accounts and supporting records.

1. Create a Student account and a Recruiter account from /auth/register. In Mailpit, use each confirmation code to choose a password. Sign in and confirm both accounts show **Pending approval** and are redirected away from protected role pages.
2. Sign in as the Administrator. Verify enrollment against genuine institutional records and verify the Recruiter's affiliation independently using legitimate company information. Approve each account from **Manage accounts**, then check their role landing pages.
3. Verify Teacher identity using authorized faculty records and Placement Officer identity using institutional appointment information. Provision each account. The recipient uses Mailpit and sets a password before their role landing page becomes available.
4. Open a Teacher session in a second browser window. Suspend that account from **Manage accounts**, then reload its protected page in the second window. Confirm **Account suspended** appears. Visit another role's page as an active user to check the unauthorized screen.
5. Use **Forgot password?**, enter the Mailpit recovery code, and set a new password. Confirm existing sessions require fresh login, the old password is rejected, and **Sign out** returns to login.

Run the automated checks from the repository root.

~~~powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
.\tests\database-foundation\run.ps1
.\tests\authentication\run.ps1
~~~

The authentication runner starts its own loopback stack, Mailpit and Next.js server, uses generated fixtures, and removes its disposable database volume. See the [testing strategy](docs/TESTING_STRATEGY.md) and [progress log](docs/PROGRESS.md) for test coverage and results.

## Manage the institutional hierarchy

Sign in as the Administrator and choose **Manage institution** from **Manage accounts**. Branches and Semesters show the fixed configuration. Use Academic sessions, Divisions, Subjects and Teacher assignments for verified institutional records. Each creation or correction asks for a short institutional source reference. A calendar or syllabus edition identifier is sufficient when it identifies the source. Leave out personal details and confidential documents.

1. Add a current or upcoming session from the verified calendar. Check its name and dates before creating its first division, which locks those values. Sessions include their start and end dates and cannot overlap, including on a shared date.
2. Add actual A or B divisions for the verified session, branch and semester. Add subjects with their verified code, name and syllabus reference. Use the same source checks for corrections to unused records.
3. Add an allocation using a verified Teacher account and the matching division and subject. The assignment starts inactive. Use **Activate allocation** after confirming the timetable. One session may contain both semesters. Activate and deactivate allocations manually as teaching changes.
4. In a separate Teacher session, open **My allocations** and verify the assigned subject and division appear. Deactivate the allocation and reload the Teacher page to verify it disappears. Subject archival becomes available after current and upcoming active allocations have been deactivated. Historical records stay available to the Administrator.

Use genuine records for this walkthrough on the working database. Use the isolated runner for synthetic tests, including browser verification. The upgrade runner builds a separate stack at the previous schema version, creates test history, and verifies the additive migration preserves it. [Testing strategy](docs/TESTING_STRATEGY.md#institutional-hierarchy-verification)

~~~powershell
.\tests\authentication\run.ps1 -Institution
.\tests\authentication\run.ps1 -Upgrade
~~~

## FR-02 Student Academic Profile

Sign in with an authorized account and use the links from its account page. The academic migration is additive. Review it with the pinned CLI's local dry run before applying it to an existing working stack. The development stack supports verified institutional records. Create synthetic identities and observations only in disposable test projects.

1. As Administrator, open **Manage student academics**. Choose an approved Student account and record the institutional enrollment number from the authorized source. Select a verified division and placement dates. The first date is inclusive and the end date is exclusive. Register the Student's verified subjects individually.
2. In **Assessments**, choose the division and subject. Enter the institution's verified assessment or sitting identifier, type, date and maximum marks. Use a separate verified identifier for a reassessment.
3. As the allocated Teacher, open **Manage academic records**. Select the allocation and registered Student. Record a mark or an explicit absent or unavailable observation. Record attended and expected sessions from the verified daily record. Entries await Administrator review.
4. As Administrator, open the placement's academic records. Verify and release an eligible entry. Use **Official results** for a verified CGPA or SGPA with its original scale and any issued status. Verify and release the result. Corrections require a reason and renewed release when a value was already published.
5. As the Student, open **Academic profile**. Verify the official placement, current semester, registered subjects and released records. Review previous placements in the same view. Use the self-reported section to manage personal skills, interests and career goals.

The additive FR-02 migration has been applied to the working local database. For another local checkout, use the pinned CLI's local target. The dry run displays pending migrations and the apply step preserves existing records.

~~~powershell
$env:DO_NOT_TRACK = '1'
npx.cmd --no-install supabase db push --dry-run --skip-vault
npx.cmd --no-install supabase db push --skip-vault
~~~

Run the isolated academic and upgrade verification suites from the repository root with trusted Docker Engine access.

~~~powershell
.\tests\authentication\run.ps1 -Academics
.\tests\authentication\run.ps1 -AcademicUpgrade
~~~

[Schema and lifecycle](docs/DATABASE_SCHEMA.md#fr-02-student-academic-profile) · [Permissions](docs/ROLE_PERMISSIONS.md#fr-02-permissions) · [APIs and views](docs/API_CONTRACTS.md#fr-02-api-contracts) · [Approval decisions](docs/DECISION_LOG.md#fr-02-approval-and-implementation) · [Verification](docs/TESTING_STRATEGY.md#fr-02-verification)

## FR-16 role dashboards

Sign in to open the overview for your assigned role. The Student overview summarizes verified enrollment and released academic records. Teachers can preview a roster from a current allocation and open the matching academic records. Administrators can see pending account profiles, the current academic session and draft records. Placement Officers and Recruiters have access to their account workspace, appearance and sign-out.

Administrator account management is at `/account/administrator/accounts`. Existing links to the Administrator overview stay valid, and legacy account pagination and status links redirect to the account management route.

Run the academic and dashboard browser suite against disposable local records. The optional screenshot flag writes the refined review images to `.artifacts/fr-16/refined`.

```powershell
.\tests\authentication\run.ps1 -Academics -DashboardScreenshots
```

[Design and route details](docs/ROLE_BASED_DASHBOARDS_PROPOSAL.md) · [Verification](docs/TESTING_STRATEGY.md#fr-16-dashboard-verification)

The review captures cover the public and sign-in pages, all five role dashboards, dark mode, tablet and mobile navigation, and academic and institutional management. See the [FR-16 verification results](docs/PROGRESS.md#fr-16-implementation-and-verification-on-2026-12-06).

The FR-16 refinement adds an introductory landing page, password visibility, compact academic and operational summaries, and desktop tables for account and Teacher record management. Review the [refinement results](docs/PROGRESS.md#fr-16-refinement-on-2026-12-06) and captures in `.artifacts/fr-16/refined`.

## FR-05 performance prediction infrastructure

Students can check availability per subject and review their eligible forecast history. Administrators can manage verified prediction windows and trusted model versions. The application reports model unavailability until an approved institutional model is validated and activated.

[Windows Python setup and application integration](docs/PERFORMANCE_PREDICTION_INFRASTRUCTURE.md) · [Institutional dataset specification](docs/PERFORMANCE_PREDICTION_DATASET.md) · [Verification](docs/PROGRESS.md)

## FR-06 weak area detection

An Administrator can configure a verified benchmark and target for a subject offering from **Student academic management**. The **Weak areas** Student page shows current released benchmark performance, gaps and evidence availability. FR-06 runs independently of the FR-05 inference service. [Local workflow, API and Teacher handoff](docs/WEAK_AREA_DETECTION.md)

## FR-07 AI Tutor

An Administrator can grant or revoke AI Tutor access for verified adult Students under **Manage accounts**. Approved adults can then use **AI Tutor** in the Student workspace for academic help, explanations, notes and practice. See the local setup guide for the Gemini project review, masked Windows key setup, privacy controls and verification. [FR-07 setup and API guide](docs/AI_TUTOR.md)

If AI Tutor shows **Tutor conversations could not be loaded**, first check the working loopback database with `npx.cmd --no-install supabase migration list` and confirm the Tutor storage and eligibility migrations, `20261207181309` and `20261208194304`, are applied. If either is pending, use the reviewed local dry-run and apply workflow above. If the page says access is restricted to approved adult accounts, check the Student’s Tutor eligibility in **Manage accounts**. The 8 December 2026 smoke test confirmed live Gemini connectivity for the approved non-personal adult pilot. Google AI Studio showed four requests on the Free tier, consistent with four completed General-mode replies in the working local database. [Manual verification results](docs/AI_TUTOR.md#working-local-smoke-test)

## FR-04 Personalized Learning

Students can use **Personalized Learning** to review FR-06 subject priorities, set daily availability, generate a revision plan and track their own study tasks. Administrators can verify and manage resources from **Student academic management**. The feature runs locally with FR-05 offline and uses the existing General-mode Tutor link. [Workflow and examination walkthrough](docs/PERSONALIZED_LEARNING.md#examination-walkthrough)

## Teacher academic analytics

Teachers can search the current roster and review released assessment marks, attendance and FR-06 findings by authorized allocation. Open **Academic analytics** or **Weak area insights** in the Teacher workspace. [Calculation rules, permissions and examination walkthrough](docs/TEACHER_ANALYTICS.md)
