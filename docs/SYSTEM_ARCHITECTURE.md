# Architecture
Report §4.2, Figure 4.1: five role interfaces → Next.js/React/Tailwind → Node.js/Next.js API routes → validation/business logic/authorization → Supabase Auth/PostgreSQL/RLS, Python/pandas/scikit-learn and Gemini SDK. Results appear in role dashboards.
Proposed: modular monolith in one repo; TypeScript, npm; private FastAPI ML inference service. Browser never calls Gemini or private ML directly. User-scoped database access preserves RLS. External failures return honest error/empty states. ML training separate from inference; model version and evaluation recorded. Minimize AI context and validate outputs.

Proposed directories: src/app (public/auth/role routes/API), src/features (one directory per module plus hierarchy), src/components (shared UI), src/lib (auth, authorization, validation, integrations), ml (training/evaluation/inference/tests), supabase/migrations, tests, docs. Local Docker Supabase for development; separate hosted deployment later. No legacy Dyad dependencies.

## FR-16 workspace and design system

The URL-neutral account workspace group renders the shared authenticated shell. The status and access-denied screens use the limited account layout. The shell uses the current active role and account display name. Leaf pages still authorize their role and existing API operations still enforce their own guards. Academic overview reads reuse the protected FR-02 RPC. Administrator counts use the request's RLS-scoped client. Private dashboard responses are request-bound.

- `src/app/globals.css` maps semantic color and component tokens to Tailwind. Light and Dark set the document color scheme. System follows the browser preference. A validated appearance choice persists in local storage.
- `src/components/ui` contains shared controls, badges, panels, tables, status feedback, appearance, branding and the released attendance component. `src/components/workspace` contains the sidebar, drawer, breadcrumbs and account controls.
- `src/features/dashboard` contains the request-scoped dashboard readers and five role compositions. The academic, institution and auth modules own their existing operations and validation. The workspace adds no database objects or grants.

[Design tokens and wireframes](ROLE_BASED_DASHBOARDS_PROPOSAL.md) · [Role permissions](ROLE_PERMISSIONS.md)

## FR-05 private inference

The Student and Administrator workspace routes use the existing Next.js application. Node authorizes the caller, resolves the registered offering and reads a cutoff-aware projection using restricted database RPCs. It calls a token-protected loopback FastAPI service with whitelisted observations and an exact artifact version and digest. The service shares its feature transforms with offline training. Node verifies the result and PostgreSQL rechecks the role, live session, ownership, offering, model and source digest at save time. Historical records remain separately attributable to their original versions. [Setup and model lifecycle](PERFORMANCE_PREDICTION_INFRASTRUCTURE.md)
