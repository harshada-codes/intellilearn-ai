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
