-- Reviewed official company sources. Re-imports preserve edits and withdrawals.
with imported as (
  insert into intellilearn_companies.profiles (
    name, domains, summary, website_url, careers_url, profile_source_url,
    hiring_scope, hiring_process, hiring_source_url, preparation, status, verified_at
  ) values (
    'Amazon', array['E-commerce', 'Cloud computing', 'Digital media'],
    'Amazon operates online retail, cloud computing and streaming businesses, among other services.',
    'https://www.aboutamazon.com/', 'https://atoz.amazon/en-us/jobs', 'https://www.aboutamazon.com/about-us',
    'Software development engineer interviews',
    'Amazon describes an online coding assessment for software development engineers. Its technical interview guide discusses coding and system design exercises and directs candidates to their recruiting contact for role-specific topics.',
    'https://atoz.amazon/en-us/jobs/hiring-process/interview-prep/software-development-topics',
    'For an Amazon software development role, practice a timed data structures problem and explain runtime, trade-offs and edge cases. Prepare a real project example about taking ownership and how your work helped a user. Review the official interview guide and confirm the format with the recruiting contact.',
    'published', '2026-12-09 00:00:00+05:30'
  ), (
    'Secfix', array['Cybersecurity', 'Compliance software'],
    'Secfix provides compliance automation software and security expertise for activities such as evidence collection and audit preparation.',
    'https://www.secfix.com/', 'https://jobs.ashbyhq.com/secfix', 'https://www.secfix.com/about-us',
    null, null, null,
    'For a Secfix backend role, practice explaining how you would accept evidence from an integration, avoid duplicate events and trace a failed sync. Be ready to discuss tests and trade-offs from one real backend project.',
    'published', '2026-12-09 00:00:00+05:30'
  )
  on conflict (lower(btrim(name))) do nothing
  returning id, revision
)
insert into intellilearn_companies.events (company_id, revision, action)
select id, revision, 'official_import' from imported;
