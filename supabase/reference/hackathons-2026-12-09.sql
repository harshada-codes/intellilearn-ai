-- Organizer-backed FR-11 catalog import. Reviewed on 2026-12-09 (Asia/Kolkata).
-- This is an optional, repeatable reference import for the original local catalog.
-- Existing Administrator edits and withdrawals take precedence.
insert into intellilearn_hackathons.opportunities (
  name, organizer, domain, eligibility, mode, opens_at, deadline,
  registration_url, source_url, topics, role_codes, verified_at
) values
  (
    'HackSprint 3.0',
    'Department of Computer Science and Engineering and Metaverse Students Association, Karpagam Academy of Higher Education',
    'Applied technology',
    'Undergraduate and postgraduate students from any college in India, any year or branch. Teams of 2–5. The preliminary round is online. Shortlisted teams attend the finale in Coimbatore.',
    'hybrid', '2026-11-08T07:45:00+05:30', '2026-12-28T23:59:00+05:30',
    'https://hacksprint-3.devfolio.co/', 'https://www.hacksprint.tech/',
    array['AI', 'artificial intelligence', 'machine learning', 'data science', 'software development', 'agrotech', 'edtech', 'medtech', 'conservation', 'fintech'],
    array['15-1252.00', '15-2051.00'], '2026-12-09T00:00:00+05:30'
  ),
  (
    'Cosmo Hacks 2026', 'Cosmo Hacks', 'Education and community technology',
    'Students aged 13 or older, including undergraduates and postgraduates. Individuals or teams of up to four in the same division. See the rules for country and territory exceptions.',
    'online', null, '2027-01-18T16:00:00-06:00',
    'https://cosmohacks.devpost.com/', 'https://cosmohacks.devpost.com/rules',
    array['edtech', 'software development', 'web development', 'mobile development', 'game development', 'Git', 'GitHub'],
    array['15-1252.00'], '2026-12-09T00:00:00+05:30'
  )
on conflict (registration_url) do nothing;
