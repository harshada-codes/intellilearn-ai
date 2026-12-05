
# IntelliLearn AI

Personalized Learning and Performance Prediction Platform. The Phase I report is the requirements authority for this rebuild. The application includes the nine-table foundation and local email/password authentication and account management for the five roles.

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
