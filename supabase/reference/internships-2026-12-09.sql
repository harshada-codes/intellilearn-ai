-- Official-source catalog reviewed on 2026-12-09. This import preserves Administrator changes.
insert into intellilearn_internships.opportunities (
  title, company, domain, location, duration, eligibility, required_skills, topics, role_codes, deadline_on,
  application_state, application_url, source_url, stipend, stipend_source_url, verified_at
) values (
  'Emerging Technologies Internship',
  'Digital India BHASHINI Division, Digital India Corporation',
  'Emerging technologies', 'Noida, India', '2 months, extendable to 3 months',
  'Indian students at recognized Indian universities. The notice specifies at least 60% in the most recently completed degree or completion of at least two years of the current degree. Relevant technical or equivalent qualifications apply. The applicant''s institution must forward or sponsor the application.',
  '{}',
  array['Machine learning', 'Software development', 'Cloud computing', 'Data analytics', 'Data visualization', 'DevOps', 'Speech recognition'],
  array['15-1252.00', '15-2051.00'],
  '2026-12-15', 'accepting',
  'https://forms.gle/Q9QweJZBThuS4wBn7',
  'https://www.meity.gov.in/static/uploads/2026/12/f980521198411c4ff3852a01e6ab95f5.pdf',
  '₹20,000 per month',
  'https://www.meity.gov.in/static/uploads/2026/12/f980521198411c4ff3852a01e6ab95f5.pdf#page=2',
  '2026-12-09 00:00:00+05:30'
), (
  'Winter Internship 2026',
  'National Informatics Centre Services Incorporated (NICSI)',
  'Digital governance', 'New Delhi, India', '6 months',
  'Relevant undergraduate and postgraduate programmes at recognized institutions. Undergraduates must have completed or appeared for second-year or fourth-semester exams and have at least 70% or equivalent in Class 12. Other applicant categories have separate criteria. A college NOC and forwarding letter are required. See the official scheme for full terms.',
  '{}',
  array['Software development', 'Java', 'Node.js', 'PHP', 'React', 'Angular', 'Data engineering', 'Data science', 'Cybersecurity', 'Cloud computing', 'Software testing'],
  array['15-1252.00', '15-2051.00'],
  '2026-12-20', 'accepting',
  'https://nicsi.nic.in/nicsi/internship/apply/',
  'https://nicsi.nic.in/nicsi/pdfs/internship/NICSI_Internship_Scheme_Updated_20_nov_2026.pdf',
  'Paid. Stipend terms are subject to government policy and approval.',
  'https://nicsi.nic.in/nicsi/pdfs/internship/NICSI_Internship_Scheme_Updated_20_nov_2026.pdf#page=4',
  '2026-12-09 00:00:00+05:30'
)
on conflict (source_url, title) do nothing;
