# FR-16 role-based dashboards · Phase A proposal

6 December 2026 · Approved design

## Requirements and current application

FR-16 requires a distinct view with permitted functions for each of the five roles. The report calls for role-aware navigation, clear feedback, and enforcement at the server and database. Its Stage I implementation also describes prediction and weak-area detection. Those capabilities belong to FR-05 and FR-06 in this rebuild. This proposal connects FR-16 to the implemented authentication, hierarchy and academic workflows. [Phase I report, printed p. 22, Table 3.1](reference/IntelliLearn_Report.pdf#page=34) · [§§5.2.5–5.3, printed pp. 46–47](reference/IntelliLearn_Report.pdf#page=58) · [§A.3.8, printed p. 63](reference/IntelliLearn_Report.pdf#page=75) · [Approved workflows](DECISION_LOG.md)

| Current experience | Usability limitation |
| --- | --- |
| A text-only public landing page and a separate centered authentication layout | The product has little visual identity beyond its name and existing indigo accent. Sign-in and account pages use different treatments for the same controls. |
| Account header with brand and sign-out | Users have no persistent map of their workspace, current-location indicator, breadcrumbs or account identity in the header. |
| Generic role landing pages | Students and Teachers have links into their workflows, but must open them to learn what records are available. Placement Officer and Recruiter landing pages use the same generic account-status message. |
| Administrator landing doubles as account management | Account approval and provisioning compete with links to institutional and academic operations. Publication work is reached by opening an enrollment. |
| Academic and institutional screens | Enrollment disclosures, assignment pickers, link-based institution sections and forms work within their domains. Layout, status labels, spacing and loading treatment are repeated across features. Some academic results are first visible after a client request and selection. |
| Existing accessibility and responsive foundations | Forms already use labels, some notices use live-region roles, and the institution interface has native dialogs. The proposal adds consistent focus treatment, mobile workspace navigation, and explicit handling for wide academic tables. |

[Public landing](../src/app/page.tsx) · [Account shell](../src/app/account/layout.tsx) · [Role landing](../src/app/account/%5Brole%5D/page.tsx) · [Student academics](../src/features/academics/student.tsx) · [Teacher academics](../src/features/academics/teacher.tsx) · [Institutional management](../src/features/institution/management.tsx)

## Visual identity and design tokens

Use the **IntelliLearn AI** wordmark consistently, set in semibold type. Give the public page a clear product description and primary sign-in action, with registration secondary. Inside the workspace, use a quiet slate canvas, crisp panel edges, indigo for actions and active navigation, and teal for quantitative marks such as attendance bars. Use text, spacing and borders to establish hierarchy. Keep the same visual language for all five roles. Reserve shadows for overlays and use motion only for changes such as opening navigation or a dialog.

| Semantic token and use | Light | Dark |
| --- | --- | --- |
| Canvas | `#F5F7FB` | `#0F1523` |
| Surface | `#FFFFFF` | `#171F30` |
| Subtle surface | `#EDF1F7` | `#212C40` |
| Primary text | `#17233A` | `#F4F7FC` |
| Secondary text | `#465672` | `#B6C3D8` |
| Decorative divider | `#D7DFEB` | `#35425B` |
| Input and interactive boundary | `#75839A` | `#7889A6` |
| Primary action fill / text | `#3548B5` / `#FFFFFF` | `#A8B4FF` / `#14204D` |
| Primary action hover fill | `#293A96` | `#C0C9FF` |
| Link or selected navigation text | `#3548B5` | `#BCC6FF` |
| Selected navigation surface | `#EBEFFF` | `#252F57` |
| Focus outline | `#4259EE` | `#B4C0FF` |
| Data bar / track | `#0F766E` / `#E1E7EF` | `#5EEAD4` / `#35425B` |
| Success text / surface | `#166534` / `#E7F6EC` | `#9AE6B4` / `#163122` |
| Attention text / surface | `#854D0E` / `#FEF3D9` | `#FCD78B` / `#3A2B13` |
| Error text / surface | `#9F1239` / `#FCE7ED` | `#FFB5C6` / `#431B2C` |
| Information text / surface | `#1E4E8C` / `#E7F0FD` | `#A9CEFF` / `#192E4C` |

Calculated contrast ratios for the proposed light and dark tokens are 15.70:1 and 15.34:1 for body text on surface, 7.65:1 and 7.92:1 for primary button text, and 3.39:1 and 3.95:1 for input borders on the subtle surface. Use a 2 px offset focus outline and retain it in forced-colors mode. Browser checks will cover rendered combinations and interaction states. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

- **Typography.** Use one locally bundled Geist Sans variable font with a system sans fallback. Use 40/44 px for the desktop public headline, 32/38 px for dashboard headings, 22/28 px for sections, 16/24 px for body and forms, 14/20 px for table rows and navigation, and 12/16 px for secondary metadata. Use weights 400, 500 and 600, and tabular numerals for dates, marks, attendance and grade values. [Geist font and license](https://github.com/vercel/geist-font)
- **Spacing and density.** Use a 4 px base with steps of 4, 8, 12, 16, 24, 32 and 48 px. Use 8 px corners for controls and 12 px for panels, with pills for compact status badges. Give touch controls a 44 px minimum target where practical. Use a 240 px desktop sidebar, a 64 px header, and a main content area up to 1,440 px wide. Keep forms to about 640 px. Use a 12-column desktop grid with 24 px gaps and two columns only where they improve scanning.
- **Iconography.** Use named Lucide outline icons at 18–20 px and a consistent 1.75 px stroke. Pair navigation icons with labels. Hide decorative icons from assistive technology and name icon-only controls such as Close navigation. [Lucide React docs](https://lucide.dev/guide/react/getting-started)
- **Appearance.** Offer System, Light and Dark, defaulting to System. Put theme choice in account controls and an appearance control on public/authentication screens. Use semantic CSS variables in Tailwind and one browser-local preference containing only the selected mode. Apply a validated explicit preference before paint and use the system color scheme as the CSS default. Check reload, navigation and hydration in each mode. Keep native inputs and dialogs on the same color scheme.
- **Motion.** Use brief 120–180 ms transitions for focus-independent appearance changes and panel movement. Honor reduced motion and keep loading skeletons stationary.

## Component architecture

Define semantic Tailwind tokens in `src/app/globals.css`, shared presentational components in `src/components/ui`, application chrome in `src/components/workspace`, and role compositions and server-only summary readers in `src/features/dashboard`. Keep the existing feature modules responsible for validation, query scopes and mutations. Share primitive styles across existing auth, institution and academics forms before extracting behavior.

| Components | Proposed behavior |
| --- | --- |
| Button and link | Primary, secondary, quiet and destructive variants. Use links for destinations and buttons for commands. Keep visible labels, pending text and a consistent focus ring. |
| Form fields | Shared label, help, error and required-state presentation for input, select, textarea and checkbox. Keep existing native constraints, autocomplete and server validation. Bind errors to inputs and preserve recoverable form values. |
| Card, table and badge | Flat panels for summaries, semantic tables with headers and captions for academic records, status text with semantic color. Keep pagination and filter context visible. |
| Dialog | Reuse native `<dialog>` conventions for the drawer and existing edit or confirmation dialogs. Provide a named heading, Escape, focus containment and focus return. Preserve explicit verification and destructive-action confirmations. |
| Navigation, sidebar, header and breadcrumbs | Share the same authorized destination definitions between sidebar and drawer. Use `aria-current` on route links and an ordered breadcrumb list on nested workflows. |
| Tabs | Use linked subnavigation for routes such as institutional sections. Reserve the keyboard-operable tabs pattern for views within a page. |
| Notifications | Inline success, warning and error feedback near the affected control or section. Announce status via live regions, keep errors and correction instructions available, and avoid a separate inbox. |
| Loading, empty and error | Reuse skeletons, empty notices and retry panels, with text tailored to the source and a next action only where available. |
| Academic visualization | Reuse a summary panel, labeled comparison row and semantic data table. Accept authorized label, value, denominator and scope fields. Keep chart presentation independent of record fetching. |

## Workspace navigation and responsive layout

The desktop shell places brand and role navigation in the sidebar, breadcrumbs and account controls in the header, and the page heading and its primary action above the content. Use grouped role links with both a selected background and a visible indicator. Header account controls show the account display name, assigned role, appearance and sign-out via the existing logout operation. The wordmark links to the caller's dashboard inside the authenticated workspace.

| Role | Sidebar or drawer links |
| --- | --- |
| Student | Overview · Academic profile, with academic history and self-reported information in that existing workflow |
| Teacher | Overview · My allocations · Academic records |
| Administrator | Overview · Manage accounts · Institutional management · Student academic management. The six hierarchy sections stay within the institutional workflow. Assessments, publication and results remain within student academic management. |
| Placement Officer | Overview, with the available account controls in the header |
| Recruiter | Overview, with the available account controls in the header |

| Width | Navigation and layout |
| --- | --- |
| Desktop ≥ 1,024 px | Persistent labeled sidebar. Use two summary columns when space permits, and a full-width row for tables. Keep document scrolling and make focused controls visible below the header. |
| Tablet 768–1,023 px | Replace the sidebar with the same navigation in a modal drawer. Use a two-column summary grid where content fits and full-width data tables and forms. |
| Mobile < 768 px | One column, 16 px gutters and a compact top bar with Menu, wordmark and account access. Stack summary sections in the order shown in the wireframes. Wrap forms, filters and pagination. Keep two-dimensional tables in named, keyboard-scrollable regions only where columns need to stay comparable. Allow long names and identifiers to wrap. |

The drawer closes on selection or Escape, returns focus to its trigger on dismissal and moves focus to the destination heading on navigation. Visible breadcrumbs on nested pages may collapse to the parent link and current page on mobile. The overview pages use verified role labels in the title or page heading.

## Five dashboard wireframes

The brackets represent panels, headings or actions. Side-by-side panels below become consecutive sections on mobile, from left to right. Values are omitted from the wireframes.

### Student · `/account/student`

```text
Sidebar                      Main content
Overview                     Student overview                      [Academic profile]
Academic profile             [Current enrollment · branch · semester · division · session]
                             [Official CGPA / SGPA]       [Registered subjects]
                             [Released marks]            [Released attendance by subject]
                             [Academic history]          [Self-reported skills, interests, goals]
```

Use the signed-in Student's profile and current placement. Show issued grades at their original scale and clearly label the selected enrollment. If a current placement is missing, give a clear status and keep authorized history available. Link into the existing academic profile to review complete records and edit self-reported information. [FR-02 account views](API_CONTRACTS.md#fr-02-account-views)

### Teacher · `/account/teacher`

```text
Sidebar                      Main content
Overview                     Teacher overview                      [Open academic records]
My allocations               [Current allocations · subject · division · session]
Academic records             [Selected allocation]
                             [Registered roster preview] [Marks · attendance · eligible corrections]
                             [View all allocations]      [Open scoped records]
```

Show a bounded preview of current assigned subjects and divisions. Retrieve a roster preview only for an explicitly selected, server-verified allocation. Use the existing minimum roster fields and current registration rules. Link to the existing picker and operation forms. Any optional preselection must validate the allocation in the receiving workflow. Co-teacher visibility and correction ownership follow the existing rules. [Institutional and academic permissions](ROLE_PERMISSIONS.md#fr-02-permissions)

### Administrator · `/account/administrator`

```text
Sidebar                      Main content
Overview                     Administrator overview                 [Manage accounts]
Manage accounts              [Pending accounts] [Current academic session] [Draft records]
Institutional management     [Account management · review applications · provision staff]
Student academic management  [Branches · sessions · semesters · divisions · subjects · allocations]
                             [Enrollments · assessments · publication · official results]
```

Lead with operational status and the route to act on it. Link pending account profiles to the existing account list with its pending-first ordering and approval rules. Open hierarchy sections directly where there is an existing route. Keep enrollment selection, review, release, corrections and official results in the current academic workflows. Render the draft summary by type for marks, attendance and results. [Account workflows](API_CONTRACTS.md#implemented-fr-01-authentication) · [Institutional and academic contracts](API_CONTRACTS.md#institutional-hierarchy-contracts)

### Placement Officer · `/account/placement-officer`

```text
Sidebar                      Main content
Overview                     Placement Officer overview
                             [My account · assigned role · active status]
                             [Placement workflows become available after the placement module is implemented]
```

Show the caller's account display name and assigned role after Administrator provisioning and password setup. Use a single availability message and the standard account, theme and sign-out controls. [Approved account and academic permissions](ROLE_PERMISSIONS.md#implemented-account-workflow-permissions)

### Recruiter · `/account/recruiter`

```text
Sidebar                      Main content
Overview                     Recruiter overview
                             [My account · assigned role · active status]
                             [Recruitment workflows become available after recruitment access is implemented]
```

Show the caller's account display name and assigned role after the existing onboarding and approval flow. The registration organization is currently private onboarding data, shown to authorized Administrators during account review. A recruiter-facing organization profile needs its own self-access contract. [Approved account workflow](DECISION_LOG.md#fr-01-approval-and-implementation-on-2026-12-05)

## Authorized data and visualization

| Panel | Source and display rule |
| --- | --- |
| Own account identity | Read `profiles.full_name` from the caller's request-scoped Supabase client. Use the role from current server-verified account context. Header data contains the display name and role. |
| Student placement, subjects and history | Reuse the authorized `profile`, `enrollments` and `registrations` reads. Use the database-provided current status and the approved `Asia/Kolkata` date rules. Label bounded previews and link to the complete paginated workflow. |
| Student marks and grades | Use released, valid observations and results. Show the recorded mark with its original maximum and preserve scored zero, explicit absence and unavailable states. When the marks reader returns an assessment definition without a released observation, use neutral wording and keep it out of the chart. Present issued CGPA and SGPA with their original scales and issue dates when available. |
| Student attendance and academic visualization | Lead with a table. Use horizontal attendance bars when at least two subjects in the same enrollment have released observations with positive expected counts. Compare released attended sessions divided by released expected sessions and label every bar with its numerator, denominator and percentage. Distinguish a genuine zero numerator from an unavailable percentage with zero expected sessions. Keep marks and results in tables for the first release. |
| Teacher allocations and roster | Reuse current allocations and the assignment-scoped roster reader. An allocation must belong to the caller, be active, have an unarchived subject and be in its inclusive session window. A roster entry requires a valid subject registration and effective enrollment. A five-row preview links to the paginated source and is labeled as a preview. |
| Administrator pending accounts and current session | Count RLS-visible `profiles` with pending status using a count-only request. Label it **Pending accounts**, since completion of setup and approval eligibility are checked separately. Read the current verified session using the existing institutional status logic. |
| Administrator draft academic records | Use exact count-only authorized reads for non-void marks, attendance and issued result records with no current release. A corrected record awaiting a new release belongs in this count. The labels describe draft records, and the detail workflow applies the existing verification and release rules. |

Use the observed data and denominators supplied by FR-02. The attendance presentation makes no inference about missing observations. Use a confirmed zero only for a successful exact count, and use an unavailable state when a source request fails. The initial visualization uses HTML/CSS bars and their accompanying data table. [Academic data fields and lifecycle](DATABASE_SCHEMA.md#fr-02-student-academic-profile)

## Route integration, security and performance

- Add the workspace shell in a URL-neutral route group within `/account` that contains the five role landings and their protected workflows. Keep account status and access-denied screens in the minimal account layout. Resolve the verified identity and active role before showing protected workspace content. Keep independent role checks in each page, read and mutation. Proxy continues to refresh sessions and preserve cookie/cache headers.
- Preserve role URLs and current redirect destinations. Propose `/account/administrator/accounts` for the existing account management content. Retain the Administrator root as the role landing and keep existing `offset` and `done` URLs working with validated compatibility handling and equivalent pagination and feedback. Keep institutional, Teacher allocation and Student/Teacher/Administrator academic detail URLs stable. The sidebar and breadcrumbs link to the same authorized workflows.
- Apply the primitives to the landing page and all seven authentication routes, account status, access denied and account error screens, and the existing administrative, institutional and academic views. Keep the current verification, recovery, confirmation, enrollment, record correction and publication operations. Update test selectors when presentation changes and preserve the assertions for each workflow.
- Compose overview pages with server-only readers and existing protected RPCs where needed. Use request-scoped RLS reads and minimal projected fields for newly derived summaries. Preserve the existing server-only credential boundaries and database actor/session checks. Keep audit payloads, source details and unrelated personal data out of overview DTOs, client bundles and error feedback. Proposed scope needs no new API contract, database migration or policy change.
- Render the shell and default data on the server. Use client code for menus, dialogs, choice controls, theme preferences and existing interactive forms. Run independent reads in parallel after authorization, make scoped requests only after a verified selection, retain pagination on detail screens and bound overview payloads. Avoid fetching a roster for each Teacher allocation. Skip shared caching of private HTML, RSC output and API responses. Retain private route prefetch controls and verify back/forward, logout, session refresh and suspension with warm navigation.
- Measure request counts, transferred bytes and first usable content in representative isolated browser runs. Inspect query cost if counts become slow. Keep the summary at the source or defer the metric if it cannot be produced reliably and cheaply within existing grants.

[App and access controls](../src/features/auth/server.ts) · [Academic readers](../src/features/academics/server.ts) · [Approved role permissions](ROLE_PERMISSIONS.md)

## Loading, empty, error and accessibility

| State | Behavior |
| --- | --- |
| Loading | Stream or render a neutral section skeleton after authorization, with one polite status announcement where loading is noticeable. Match final panel dimensions and keep focus stable. |
| Empty and unavailable data | Use specific messages such as “No current enrollment”, “No released attendance records” and “No current allocations”. Explain an unavailable ratio as zero expected sessions when that is the observed source state. Keep relevant authorized history or workflow links available. |
| Read failure | Show a bounded section error with retry where possible. Keep independently successful sections visible. A failed identity check uses the existing status/error flow or sign-in redirect as appropriate. |
| Mutation and stale data | Keep current validation and conflict handling. Show field or form errors near the action, acknowledge successful writes, and refresh the authorized section after a completed mutation. |
| Limited access | Use dedicated pending, suspended, unassigned and access-denied states. Keep sign-out available through the established account flow. |

Target WCAG 2.2 AA for this UI. Use one main landmark, logical heading order, a skip link and visible focus. Give all fields and dialogs accessible names, group related inputs, and identify errors in text. Check reading order, focus restoration, keyboard scrolling and zoom/reflow down to 320 CSS px. Pair badge and chart color with visible labels and values. Validate both themes, forced-colors and reduced-motion settings. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Dependencies and deferred scope

| Item | Proposal and reason |
| --- | --- |
| Next.js, React, TypeScript, Tailwind CSS and Supabase clients | Reuse the installed application stack, existing validators and authenticated data paths. |
| `lucide-react`, proposed production dependency | One consistent icon set with named imports for the icons used. Pin the approved version in the npm lockfile. [Lucide React](https://lucide.dev/guide/react/getting-started) |
| Geist Sans variable WOFF2, proposed local asset | Bundle one reviewed font and the associated license through `next/font/local`, with a system fallback. This keeps the build and page rendering independent of a font CDN. [Geist](https://github.com/vercel/geist-font) |
| `axe-core`, proposed development dependency | Run accessibility checks with the existing Chromium DevTools harness. Pair the automated findings with manual keyboard, screen-reader and visual verification. Pin the approved version in the lockfile. [axe-core](https://github.com/dequelabs/axe-core) |
| Native web platform and existing browser runner | Use semantic tables, CSS bars, native dialogs and theme CSS. Reuse installed Chromium and the existing browser runner. |

| Deferred capability | Dependency |
| --- | --- |
| Predictions and weak areas | FR-05 and FR-06, including approved data, comparability rules, targets, thresholds and evaluation. |
| Roadmaps, personalized learning and tutor | FR-03, FR-04 and FR-07, with verified learning resources and AI integration and privacy decisions. |
| Skill gap, career guidance, projects, hackathons, internships, placement and company knowledge | FR-08 through FR-14 and verified datasets and opportunity sources. The self-reported profile fields remain available through FR-02. |
| Placement and recruitment workspaces beyond account features | Approved placement and recruitment workflows, genuine opportunity/company records, organization affiliation, and candidate disclosure and access rules. Recruiter company management, candidate search, listings, applications and related metrics depend on those approvals and implementations. |
| Growth tracker and journey memory | FR-15 and FR-17. Student academic history remains available as institutional record history. |
| Administrative extensions | Account reactivation, unrestricted role changes, additional Administrator provisioning, audit viewing, and retention or deletion procedures require their own approvals under the existing decisions. |

## Verification after approval

- Run ESLint, TypeScript checking and the production build. Rerun the database foundation, FR-01 provider and application, institutional application and upgrade, and academic application and upgrade suites. Use the existing isolated runners and their cleanup checks. Run local database security advisors if the approved implementation introduces database changes. [Existing commands and suites](TESTING_STRATEGY.md)
- Exercise every role's landing and permitted links, including role and account-state redirects, direct route and API enforcement, Student ownership, Teacher assignment and correction scope, unreleased-record denial, suspension and revocation in the same session, and deny-by-default behavior for the two career roles. Compare approved visible summaries against isolated fixture records and verify that errors and incomplete pages cannot turn into false zeros or unscoped totals.
- Test sign-in, registration, email verification, recovery, sign-out, account approval and staff provisioning, institutional edits and allocation changes, enrollment and assessment management, marks and attendance entry and correction, and result verification and release through the restyled screens.
- Run Chromium checks and capture all five dashboard views and representative mobile and tablet layouts. Use 1,440 px desktop, 834 px tablet, 390 px mobile and a 320 px reflow pass. Exercise populated, empty, loading and error states, light/dark/system themes, keyboard/focus behavior and accessible names. Run axe and a manual screen-reader check on representative forms, navigation and data visuals. Use test-only accounts and records in disposable local environments for screenshots. Scan tracked sources, built client assets, rendered HTML, RSC payloads and browser responses for credential exposure.

## Developer approval

| Decision | Proposed default |
| --- | --- |
| Visual identity and theme scope | Approve the slate/indigo/teal palette, Geist typography, shared components, and System, Light and Dark appearance across the app. |
| Navigation and Administrator routing | Approve the shared shell and dedicated account management route with legacy query compatibility. |
| Data scope | Approve the Student's enrollment-scoped attendance bars, Teacher's allocation-scoped roster preview, Administrator's three operational summaries and account-only Placement Officer and Recruiter layouts. |
| Dependencies and verification | Approve Lucide, the bundled Geist font, axe-core and the proposed local browser and regression evidence. |

Phase A reviewed repository sources and the Phase I report and calculated sample palette contrasts. Browser, build and regression results will be recorded after implementation in the isolated local environment.
