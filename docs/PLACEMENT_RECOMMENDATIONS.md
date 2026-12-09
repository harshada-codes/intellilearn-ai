# FR-13 Placement Recommendations

The original application at http://127.0.0.1:3000 offers Placements from the Student, Recruiter, Placement Officer and Administrator workspaces. The feature follows Phase I Table 3.1, section 4.5 and the report's role-specific dashboard guidance.

- Students browse published opportunities, search by role, employer or location, filter by academic eligibility and application status, and bookmark privately. Withdrawn entries lose their details and application links. Owners can remove the unavailable bookmarks.
- Recruiters use the company verified during FR-01 onboarding. They save drafts, submit them for review and track the status of their own listings. Changing a submitted draft returns it to draft for resubmission.
- Placement Officers and Administrators can add postings, check official sources and compensation, verify, publish and withdraw. Verification and publication are separate actions. A verified or published listing must be withdrawn before editing. The database records actions and rejects stale revisions.
- Staff and Recruiters work with postings. Student profiles, bookmarks, academic evidence and candidate lists have no staff or Recruiter endpoint in FR-13. Applications take place on the employer's site.

## Eligibility and preparation

The feature compares explicit branch restrictions against the Student's current confirmed enrollment, or the most recent completed final-semester enrollment when there is no current enrollment. It compares CGPA only against a released result for that enrollment on the employer's stated scale. An explicit failure produces Ineligible. Missing evidence or requirements that need manual review produce Eligibility undetermined. Eligible means the applicable academic requirements were fully captured and the available evidence satisfies them. Academic Profile has no verified graduation batch, so batch restrictions require manual confirmation.

FR-08 and FR-09 supply verified competencies, self-reports, preferred paths and interests. The posting's stated skills drive the comparison and missing skills come first in preparation. Related career-path gaps can guide preparation when the posting gives no skill list. Date-only deadlines are inclusive in Asia/Kolkata. A timed deadline closes at its stated instant. Officers should revisit open listings with no fixed deadline and withdraw stale postings.

## Official catalog

The optional versioned reference import records checks from 2026-12-09. Re-importing preserves prior publication, edits and withdrawals. The salary range in the Secfix posting is shown in its original currency and context.

- Amazon, Software Dev Engineer I (job 10623018). The notice confirms 2025 and 2026 graduates, Bengaluru and Hyderabad, and rolling review. [Amazon job posting](https://www.amazon.jobs/en/jobs/10623018/software-dev-engineer-i-amazon-university-talent-acquisition) | [Amazon application page](https://atoz.amazon/en-us/jobs/job/10623018)
- Secfix, Backend Engineer - GTM Engineering. The posting confirms remote work within India, recent graduate criteria and published compensation. [Secfix recruiting portal](https://jobs.ashbyhq.com/secfix/583140f4-b26c-47b4-a9be-c7a88dc3c0f5?locationId=6f1e8814-c081-4cb0-a55b-27e87a47a654)

`/api/placements` reads the Student catalog and changes bookmarks. `/api/placements/manage` reads and changes listings for the authorized roles. Both share the existing app's authenticated requests and private, live-session-checked PostgreSQL RPC pattern. The migration enables RLS on all placement tables and grants no client table access. The catalog uses manual official-source review and makes no external API or Gemini calls.
