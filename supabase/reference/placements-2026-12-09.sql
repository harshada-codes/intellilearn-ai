-- Official graduate listings reviewed on 2026-12-09. Re-imports preserve staff edits and withdrawals.
with imported as (
  insert into intellilearn_placements.opportunities (
    title, company, location, academic_eligibility, branch_names, graduation_batches,
    required_skills, role_codes, application_state, application_url, source_url,
    compensation, compensation_source_url, status, verified_at
  ) values (
    'Software Dev Engineer I, Amazon University Talent Acquisition', 'Amazon',
    'Bengaluru, Karnataka or Hyderabad, Telangana',
    'Bachelor''s degree or higher in Computer Science, Computer Engineering or a related field. Applications are reviewed on a rolling basis.',
    'Computer Science, Computer Engineering or a related field', array[2025, 2026],
    array['Object-oriented design', 'Algorithm design', 'Data structures', 'Problem solving', 'Complexity analysis',
      'C | C++ | Python | Java | Perl'],
    array['15-1252.00'], 'accepting',
    'https://atoz.amazon/en-us/jobs/job/10623018',
    'https://www.amazon.jobs/en/jobs/10623018/software-dev-engineer-i-amazon-university-talent-acquisition',
    null, null, 'published', statement_timestamp()
  ), (
    'Backend Engineer - GTM Engineering (Fresh grad, India)', 'Secfix', 'Remote within India',
    'Recent graduate (0-2 years) with a strong academic record in Computer Science or a related engineering field. The posting also asks for at least a year of backend experience through employment or an internship.',
    'Computer Science or related engineering field', '{}',
    array['Python | Another backend programming language', 'SQL', 'Data modeling', 'REST APIs', 'Webhooks',
      'Git', 'Deployment', 'Scheduling', 'Testing', 'Logging', 'Debugging', 'AI coding tools', 'LLM APIs', 'Fluent English'],
    array['15-1252.00'], 'accepting',
    'https://jobs.ashbyhq.com/secfix/583140f4-b26c-47b4-a9be-c7a88dc3c0f5/',
    'https://jobs.ashbyhq.com/secfix/583140f4-b26c-47b4-a9be-c7a88dc3c0f5?locationId=6f1e8814-c081-4cb0-a55b-27e87a47a654',
    'USD 20,000-32,000 per year depending on location, plus shares and benefits',
    'https://jobs.ashbyhq.com/secfix/583140f4-b26c-47b4-a9be-c7a88dc3c0f5?locationId=6f1e8814-c081-4cb0-a55b-27e87a47a654',
    'published', statement_timestamp()
  )
  on conflict (source_url, title) do nothing
  returning id, revision
)
insert into intellilearn_placements.events (opportunity_id, revision, action)
select id, revision, 'official_import' from imported;
