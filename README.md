# IntelliLearn AI
Personalized Learning and Performance Prediction Platform. Fresh implementation of the final Phase I report; all 17 modules are pending. Single developer using Windows, VS Code and Codex. The Next.js foundation serves a public landing page.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root in Windows PowerShell.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` to verify the foundation. Use `npm.cmd start` after a successful build to serve the production output.

## Setup order
1. Keep the final report locally in docs/reference/IntelliLearn_Report.pdf.
2. Review decision log and approve foundation decisions.
3. Initialize Git and private GitHub repository; exclude report and secrets.
4. Scaffold Next.js with TypeScript and Tailwind after approval; preserve these docs.
5. Initialize local Supabase with Docker, version migrations and test RLS.
6. Follow docs/DEVELOPMENT_ROADMAP.md. Configure Gemini and ML only when needed.
Use `python -m pip` on this Windows machine. Docker hello-world passed; other tools/accounts confirmed by developer, exact versions not recorded.
