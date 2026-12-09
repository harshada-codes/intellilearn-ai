-- Operator import for the original local project. Reviewed 2026-12-09.
-- The benchmark is a curated subset of the 2025 U.S. job-posting data published by O*NET OnLine.
-- Existing entries and retirement decisions are preserved on replay.
begin;

insert into intellilearn_skills.skills (code, name) values
  ('python', 'Python'), ('sql', 'SQL'), ('git', 'Git'), ('r', 'R')
on conflict do nothing;

insert into intellilearn_skills.career_roles (code, name, source_label, source_url, verified_on) values
  ('15-1252.00', 'Software Developers', 'O*NET OnLine · selected skills from 2025 U.S. job postings',
    'https://www.onetonline.org/link/demand/15-1252.00', '2026-12-09'),
  ('15-2051.00', 'Data Scientists', 'O*NET OnLine · selected skills from 2025 U.S. job postings',
    'https://www.onetonline.org/link/demand/15-2051.00', '2026-12-09')
on conflict do nothing;

insert into intellilearn_skills.role_skills (role_code, skill_code) values
  ('15-1252.00', 'python'), ('15-1252.00', 'sql'), ('15-1252.00', 'git'),
  ('15-2051.00', 'python'), ('15-2051.00', 'sql'), ('15-2051.00', 'r')
on conflict do nothing;

insert into intellilearn_skills.resources (skill_code, url, title, publisher, verified_on) values
  ('python', 'https://docs.python.org/3/tutorial/', 'The Python Tutorial', 'Python documentation', '2026-12-09'),
  ('sql', 'https://www.postgresql.org/docs/current/tutorial-sql.html', 'The SQL Language', 'PostgreSQL documentation', '2026-12-09'),
  ('git', 'https://git-scm.com/book/en/v2/Git-Basics-Recording-Changes-to-the-Repository',
    'Recording Changes to the Repository', 'Pro Git', '2026-12-09'),
  ('r', 'https://cran.r-project.org/doc/manuals/r-release/R-intro.html', 'An Introduction to R', 'R Core Team', '2026-12-09')
on conflict do nothing;

commit;
