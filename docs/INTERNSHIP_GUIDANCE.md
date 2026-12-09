# FR-12 Internship Guidance

Phase I Table 3.1 calls for internship preparation and relevant opportunity discovery. On the original local app, open **Student dashboard → Internship Guidance** or **Administrator → Manage Internships**.

Students can filter by domain, work mode, application status and bookmarks. The application compares employer-published required skills with the FR-08 profile and distinguishes verified competencies, self-reports and skills absent from the profile. FR-09 career paths and published focus areas contribute to matching. Where the employer publishes no fixed skill list, preparation can include gaps from the Student's related career paths. The employer's eligibility and application instructions govern applications.

Administrators can save drafts, verify listings and withdraw verification. Review the official source and application destination before publishing. Leave unpublished fields blank and enter stipend details only with an official source and explicit verification. Record a date-only deadline as published or use an ISO timestamp with the published offset. The local catalog uses the Asia/Kolkata calendar for date-only expiry and displays timed deadlines in IST. Select **Accepting applications** only when the source confirms it. Closed listings suppress the separate application action. Withdrawn listings are visible only as title-only entries in existing Student bookmarks. Administrators can update and reverify the same record to preserve bookmarks.

The feature reuses the FR-11 private catalog and revision-checked management pattern, live-role checks, validation and bookmark control. The internship tables have deny-by-default RLS. Student profile data stays in the app. Catalog review is manual, and current source availability can change.

## Initial catalog

Both listings were reviewed on 9 December 2026. The optional [reference import](../supabase/reference/internships-2026-12-09.sql) preserves existing rows for the same source URL and title. Apply it only after the FR-12 migration and after reviewing the sources.

- **Emerging Technologies Internship**, Digital India BHASHINI Division, Digital India Corporation. Noida, two months with a possible third month, ₹20,000 per month, deadline 15 December 2026. The Ministry's notice identifies the application form. [Official notice and application link](https://www.meity.gov.in/static/uploads/2026/12/f980521198411c4ff3852a01e6ab95f5.pdf)
- **Winter Internship 2026**, National Informatics Centre Services Incorporated. New Delhi, six months, deadline 20 December 2026. The scheme confirms a paid internship and makes stipend terms subject to government policy and approval. Follow the current instructions on the NICSI application page. [Official scheme](https://nicsi.nic.in/nicsi/pdfs/internship/NICSI_Internship_Scheme_Updated_20_nov_2026.pdf) · [Official application page](https://nicsi.nic.in/nicsi/internship/apply/)

## Verification

Run `node --env-file=.env.local tests/internships/application.mjs` from the repository root with the original app and local Supabase running, the reference import loaded, and Chrome available. The test uses and removes temporary local accounts and a temporary listing.
