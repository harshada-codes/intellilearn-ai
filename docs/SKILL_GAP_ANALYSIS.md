# FR-08 Skill Gap Analysis

Phase I report §1.4.7 and Table 3.1 describe comparing recorded skills with a selected career role and directing future learning. The Student dashboard and navigation link to `/account/student/skill-gap`.

## Student workflow

Add or remove self-reported technical skills and select preferred career roles. Saving updates the comparisons for all selected roles. Until the first save, the editor uses skills already recorded in Academic Profile. The saved technical profile has its own revision and Academic Profile retains its original fields.

- **Missing skills** have no matching record. Learning resources for these skills come first.
- **Self-reported matches** use the same skill name after Unicode and whitespace normalization and lowercasing. Students can develop these skills with the listed resources or retain supporting evidence for institutional review.
- **Verified matches** come from active competency records with an issuer, evidence reference, and verification date. A verified match takes precedence when a skill also appears in the self-reported list. Marks and study activity do not generate competency records.

Comparisons reflect the coverage of each published benchmark. The starter catalog is a small selection of software skills from 2025 U.S. job postings. It does not establish local hiring requirements or an employability score. [Software Developers benchmark](https://www.onetonline.org/link/demand/15-1252.00) · [Data Scientists benchmark](https://www.onetonline.org/link/demand/15-2051.00)

## Catalog and verification

The migration creates the schema with an empty catalog. The separately reviewed [local reference import](../supabase/reference/skill-gap-onet-2025.sql) provides the initial two roles and links directly to publisher materials. It contains no student records. The import is separate from automatic migration and seed execution.

The original local project uses the following commands in Windows PowerShell.

```powershell
npx.cmd --no-install supabase migration up
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Get-Content -Raw -Encoding UTF8 supabase/reference/skill-gap-onet-2025.sql |
  docker exec -i supabase_db_intellilearn-ai psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1
```

Maintainers verify the source and each skill mapping before publishing a role, and confirm that every linked resource teaches the mapped skill. Update the review date when the source is rechecked. Retire invalid role or resource records. Competency provisioning is restricted to trusted database operations. Record actual verification evidence and revoke invalid credentials. A delegated verification workflow requires a separate institutional decision.

## API and checks

`GET /api/skill-gap` returns the active Student's workspace. `PUT /api/skill-gap` accepts `{ expectedRevision, skills, roleCodes }` and returns the updated workspace. An unavailable role or a stale revision returns 409. The route uses existing session and origin checks. The private tables use deny-by-default RLS and no direct app-role grants. The service-only RPC checks the Student's live session, and scopes reads and writes to that account. Comparisons are deterministic and send no data to AI or external services.

```powershell
node --test tests/skill-gap/model.mjs
node --env-file=.env.local tests/skill-gap/application.mjs
```

The application check targets the original app at port 3000 and the original local Supabase API at port 54321. It creates temporary local Auth accounts to verify access, data isolation, persistence, and dashboard rendering, then removes the test accounts and their dependent records.
