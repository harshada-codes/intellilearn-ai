insert into public.roles (code, name)
values
  ('student', 'Student'),
  ('teacher', 'Teacher'),
  ('placement_officer', 'Placement Officer'),
  ('recruiter', 'Recruiter'),
  ('administrator', 'Administrator');

insert into public.branches (code, name)
values
  ('COMP', 'Computer Engineering'),
  ('IT', 'Information Technology'),
  ('AIDS', 'Artificial Intelligence and Data Science'),
  ('MECH', 'Mechanical Engineering'),
  ('CIVIL', 'Civil Engineering'),
  ('ENTC', 'Electronics and Telecommunication');

insert into public.semesters (number)
select number from generate_series(1, 8) as semester(number);
