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
