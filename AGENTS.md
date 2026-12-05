# IntelliLearn AI — agent instructions
Single developer, Windows/PowerShell, clean rebuild. The only requirements authority is docs/reference/IntelliLearn_Report.pdf. Read docs/PROJECT_REQUIREMENTS.md and DECISION_LOG.md before changes. The planning files are proposals where the report is silent. Never use the old Dyad project. Work on one milestone at a time; do not implement unresolved decisions without developer approval. Use Next.js, React, Tailwind, Node API routes, Supabase Auth/PostgreSQL/RLS, Python/pandas/scikit-learn, Gemini SDK. TypeScript and FastAPI are proposed implementation choices. No fake predictions, static AI replies, hardcoded production records, credentials or invented opportunities. Separate fixtures from production. Enforce server authorization and database RLS; deny by default. Never expose privileged keys or send unnecessary personal data to AI. Use versioned SQL migrations; never reset remote databases. Validate inputs, handle missing data and external failures. Run relevant lint/type/test checks; report actual results and limitations; update docs/PROGRESS.md and DECISION_LOG.md. Do not commit secrets, student datasets, or the reference PDF (contains personal identifiers). Do not deploy or push without permission. Keep changes small and reviewable.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
