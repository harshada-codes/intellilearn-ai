# IntelliLearn AI
Personalized Learning and Performance Prediction Platform. Fresh implementation of the final Phase I report; all 17 modules are pending. Single developer using Windows, VS Code and Codex. The Next.js foundation serves a public landing page.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root in Windows PowerShell.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Run `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` to verify the foundation. Use `npm.cmd start` after a successful build to serve the production output.

## Local Supabase on Windows

Start Docker Desktop with the Linux engine and confirm `docker version` shows a Server section. This workstation uses Docker Desktop's `default-local-port-binding` setting for containers that omit a host address. The Supabase ports were verified on IPv4 and IPv6 loopback. [Docker port binding settings](https://docs.docker.com/desktop/enterprise/hardened-desktop/settings-management/settings-reference/#port-binding-behavior)

Run the following in PowerShell from the repository root. The first start downloads the Docker images.

```powershell
npm.cmd ci
npx.cmd --no-install supabase start
```

Copy `.env.example` to `.env.local` on first setup. Keep the local API URL and replace the placeholder with the publishable key from the local stack. This command selects only the app’s two public settings from CLI status.

```powershell
$localStatus = npx.cmd --no-install supabase status -o env
$localStatus | Select-String '^(API_URL|PUBLISHABLE_KEY)='
```

The app reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Both client utilities in `src/lib/supabase/` use the publishable key. Keep `.env.local` out of Git and keep privileged keys and database credentials out of the app environment. Restart Next.js after changing local environment values.

| Service | Local address |
| --- | --- |
| Supabase API | `http://127.0.0.1:54321` |
| PostgreSQL | `127.0.0.1:54322`, database `postgres` |
| Supabase Studio | `http://127.0.0.1:54323` |
| Mailpit | `http://127.0.0.1:54324` |

Check database connectivity with `npx.cmd --no-install supabase db query --read-only "select 1 as connectivity"`. Studio, REST, Auth, Storage and Mailpit returned HTTP 200 in the local smoke check. Stop this project with `npx.cmd --no-install supabase stop`, which preserves the local Docker volumes. See [progress](docs/PROGRESS.md) for the recorded checks.

## Setup order
1. Keep the final report locally in docs/reference/IntelliLearn_Report.pdf.
2. Review decision log and approve foundation decisions.
3. Initialize Git and private GitHub repository; exclude report and secrets.
4. Scaffold Next.js with TypeScript and Tailwind after approval; preserve these docs.
5. Start local Supabase with Docker using the commands above.
6. Follow docs/DEVELOPMENT_ROADMAP.md. Configure Gemini and ML only when needed.
Use `python -m pip` on this Windows machine. Docker and Supabase versions verified for this setup are recorded in the progress log.
