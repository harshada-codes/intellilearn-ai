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
- [ ] Implement remaining FR-01 workflows and FR-02 through FR-17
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
