# FR-14 Company Knowledge Base

The Phase I report's Table 3.1 calls for company-specific and role-specific preparation. Its detailed module description includes companies, technology domains, job roles and general recruitment requirements.

## Student workflow

Open **Company Knowledge Base** from the Student workspace. Search by company name or domain, filter by industry domain and select **Bookmarks only** to find saved profiles. Each published profile has official website, careers and profile-source links and a source review date. An official recruitment summary requires a named role or program scope and its own source. When the catalog has no source for the process, the page says so.

The **Official role requirements** section reads published FR-13 records. Company names must match after trimming and case folding. Requirements and their source dates stay tied to individual postings. The placement page has the full listing and academic eligibility assessment. The **Interview practice suggestions** section combines company-specific exercises with profile-based explanations and priorities from FR-08, FR-09 and FR-13. Exercises describe practice tasks. Confirm live requirements and interview arrangements with the employer.

## Catalog workflow

An active Administrator or Placement Officer can add a draft, inspect its claims and links, confirm the official sources, publish the verified revision, and withdraw a profile. Withdraw before revising a verified or published profile, then verify and publish again. The review and content updates are revision-checked and recorded in the private event table. Withdrawn profiles are hidden from discovery. Students who previously bookmarked one can remove the bookmark using a record with no company details. Staff manage role requirements in FR-13.

The application checks the user's role and the database rechecks the live session and active role. The company tables use RLS and have no direct client grants. Bookmarks belong to the signed-in Student. The feature runs locally without Gemini, paid APIs or new application dependencies.

## Initial reviewed sources

The optional reference import adds two profiles. It can be rerun without changing reviewed edits or withdrawals. Secfix's reviewed company sources do not describe an interview process, so that field is blank.

| Company | Sources reviewed on 2026-12-09 |
| --- | --- |
| Amazon | [Company profile](https://www.aboutamazon.com/about-us), [careers](https://atoz.amazon/en-us/jobs), [software development interviews](https://atoz.amazon/en-us/jobs/hiring-process/interview-prep/software-development-topics), [Leadership Principles](https://www.aboutamazon.com/about-us/leadership-principles), [Software Dev Engineer I posting](https://atoz.amazon/en-us/jobs/job/10623018) |
| Secfix | [Company profile](https://www.secfix.com/about-us), [employer-linked careers board](https://jobs.ashbyhq.com/secfix), [backend engineering posting](https://jobs.ashbyhq.com/secfix/583140f4-b26c-47b4-a9be-c7a88dc3c0f5/) |

Apply the migration on the original local stack with `npx supabase migration up`, then import reviewed profiles with `npx supabase db query --file supabase/reference/companies-2026-12-09.sql`. Run the signed-in integration check against that stack and the original app on port 3000 with `node --env-file=.env.local tests/companies/application.mjs`. It uses temporary, clearly marked fixtures and removes them afterward.
