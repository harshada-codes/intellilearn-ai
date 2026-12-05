# Decision log
Confirmed by developer: sole developer; fresh rebuild; final Phase I report only for requirements; exclude Dyad implementation; Windows/VS Code/Codex; Docker installed and tested; Ubuntu removed; accounts confirmed.
Report-mandated stack and scope: see PROJECT_REQUIREMENTS and SYSTEM_ARCHITECTURE.
Proposed (not individually approved): FastAPI, monorepo, local Supabase migrations, separate deployment environments, one active role, 45-table logical schema, API/permission drafts, solo feature branches.
Open before foundation: account registration/approval/admin bootstrap, exact profile fields, who verifies marks, subject/syllabus source, academic assessment model, role permissions, schema constraints, API payloads.
Open before intelligence: authorized dataset, prediction target, leakage-safe evaluation, model algorithm, thresholds, Gemini model/limits/privacy/retention, ML deployment.
Open before career/learning: verified resources, skills and role datasets, opportunity sources, recruiter workflows, growth indicators, memory retention, hosting and acceptance criteria.
Record each approval with date and rationale. Report ambiguity: ER diagram embeds role/attendance/semester differently from accompanying text; proposed separation needs review.

## Foundation approval on 2026-12-05

- The report specifies Next.js, React, and Tailwind CSS in sections 3.5 and 4.2. The developer approved TypeScript and npm, along with the App Router, ESLint, `src/`, and the `@/*` alias, in the initialization brief.
- The developer approved placing the application in the existing repository root and following the directory layout in `SYSTEM_ARCHITECTURE.md`. The scaffold scope covers the public landing page and its build tooling.
- The scaffold uses ESLint 10 with the Next.js Core Web Vitals config, the TypeScript ESLint recommended config, and the React Hooks plugin. This resolved the generated preset's peer dependency warnings and passed strict dependency resolution.
