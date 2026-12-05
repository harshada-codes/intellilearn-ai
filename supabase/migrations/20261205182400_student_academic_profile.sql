-- Add FR-02 without backfilling or rewriting existing account or institutional records.
create extension if not exists btree_gist with schema extensions;
create schema intellilearn_academic;
revoke all on schema intellilearn_academic from public, anon, authenticated, service_role;
grant usage on schema intellilearn_academic to service_role;

create table public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete restrict on update restrict,
  student_role text generated always as ('student'::text) stored,
  foreign key (user_id, student_role) references public.user_roles(user_id, role_code)
    on delete restrict on update restrict,
  enrollment_number text not null unique check (
    enrollment_number = btrim(enrollment_number) and char_length(enrollment_number) between 1 and 200
    and enrollment_number !~ '[[:cntrl:]]'
  ),
  skills text[] not null default '{}',
  interests text[] not null default '{}',
  career_goals text,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(skills) <= 20 and cardinality(interests) <= 20),
  check (career_goals is null or (char_length(career_goals) between 1 and 1000 and career_goals !~ '[[:cntrl:]]'))
);

create table public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete restrict on update restrict,
  division_id uuid not null references public.divisions(id) on delete restrict on update restrict,
  starts_on date not null,
  ends_before date not null,
  roll_number text check (roll_number is null or (
    roll_number = btrim(roll_number) and char_length(roll_number) between 1 and 200 and roll_number !~ '[[:cntrl:]]'
  )),
  end_reason text check (end_reason in ('completed', 'transfer', 'withdrawal')),
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (isfinite(starts_on) and isfinite(ends_before) and starts_on < ends_before),
  constraint student_enrollment_no_overlap exclude using gist
    (student_id extensions.gist_uuid_ops with =, daterange(starts_on, ends_before, '[)') with &&)
    where (voided_at is null)
);
create index student_enrollments_history_idx on public.student_enrollments(student_id, starts_on desc, id);
create index student_enrollments_roster_idx on public.student_enrollments(division_id, starts_on, ends_before);

create table public.enrollment_subjects (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.student_enrollments(id) on delete restrict on update restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict on update restrict,
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index enrollment_subjects_valid_idx on public.enrollment_subjects(enrollment_id, subject_id) where voided_at is null;
create index enrollment_subjects_enrollment_idx on public.enrollment_subjects(enrollment_id);
create index enrollment_subjects_subject_idx on public.enrollment_subjects(subject_id, enrollment_id);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete restrict on update restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict on update restrict,
  assessment_key text not null check (char_length(assessment_key) between 1 and 200 and assessment_key !~ '[[:cntrl:]]'),
  assessment_type text not null check (char_length(assessment_type) between 1 and 200 and assessment_type !~ '[[:cntrl:]]'),
  title text not null check (char_length(title) between 1 and 200 and title !~ '[[:cntrl:]]'),
  assessed_on date not null check (isfinite(assessed_on)),
  maximum_marks numeric not null check (maximum_marks > 0 and maximum_marks < 'Infinity'::numeric),
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index assessments_valid_key_idx on public.assessments(division_id, subject_id, assessment_key) where voided_at is null;
create index assessments_division_idx on public.assessments(division_id, subject_id, assessed_on);
create index assessments_subject_idx on public.assessments(subject_id);

create table public.academic_records (
  id uuid primary key default gen_random_uuid(),
  enrollment_subject_id uuid not null references public.enrollment_subjects(id) on delete restrict on update restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict on update restrict,
  observation text not null check (observation in ('scored', 'absent', 'unavailable')),
  obtained_marks numeric,
  recorded_by_assignment_id uuid not null references public.teacher_assignments(id) on delete restrict on update restrict,
  released_at timestamptz,
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((observation = 'scored') = (obtained_marks is not null)),
  check (obtained_marks is null or (obtained_marks >= 0 and obtained_marks < 'Infinity'::numeric)),
  check (voided_at is null or released_at is null)
);
create unique index academic_records_valid_idx on public.academic_records(enrollment_subject_id, assessment_id) where voided_at is null;
create index academic_records_registration_idx on public.academic_records(enrollment_subject_id);
create index academic_records_assessment_idx on public.academic_records(assessment_id);
create index academic_records_assignment_idx on public.academic_records(recorded_by_assignment_id);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  enrollment_subject_id uuid not null references public.enrollment_subjects(id) on delete restrict on update restrict,
  attended_on date not null check (isfinite(attended_on)),
  attended_sessions integer not null,
  total_sessions integer not null,
  recorded_by_assignment_id uuid not null references public.teacher_assignments(id) on delete restrict on update restrict,
  released_at timestamptz,
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (attended_sessions >= 0 and attended_sessions <= total_sessions),
  check (voided_at is null or released_at is null)
);
create unique index attendance_records_valid_idx on public.attendance_records(enrollment_subject_id, attended_on) where voided_at is null;
create index attendance_records_registration_idx on public.attendance_records(enrollment_subject_id);
create index attendance_records_assignment_idx on public.attendance_records(recorded_by_assignment_id);

create table public.enrollment_results (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.student_enrollments(id) on delete restrict on update restrict,
  published_on date not null check (isfinite(published_on)),
  result_code text check (char_length(result_code) between 1 and 200 and result_code !~ '[[:cntrl:]]'),
  cgpa numeric,
  cgpa_scale_max numeric,
  sgpa numeric,
  sgpa_scale_max numeric,
  released_at timestamptz,
  voided_at timestamptz,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (result_code is not null or cgpa is not null or sgpa is not null),
  check ((cgpa is null) = (cgpa_scale_max is null)),
  check ((sgpa is null) = (sgpa_scale_max is null)),
  check (cgpa is null or (cgpa >= 0 and cgpa <= cgpa_scale_max and cgpa_scale_max > 0 and cgpa_scale_max < 'Infinity'::numeric)),
  check (sgpa is null or (sgpa >= 0 and sgpa <= sgpa_scale_max and sgpa_scale_max > 0 and sgpa_scale_max < 'Infinity'::numeric)),
  check (voided_at is null or released_at is null)
);
create unique index enrollment_results_valid_idx on public.enrollment_results(enrollment_id) where voided_at is null;
create index enrollment_results_enrollment_idx on public.enrollment_results(enrollment_id);

create function intellilearn_academic.today() returns date
language sql stable set search_path = ''
as $$ select pg_catalog.timezone('Asia/Kolkata', pg_catalog.statement_timestamp())::date $$;

create function intellilearn_academic.advance_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'student_profiles' then
    if new.user_id <> old.user_id then
      raise check_violation using message = 'historical_record';
    end if;
  end if;
  new.revision := old.revision + 1;
  new.updated_at := pg_catalog.statement_timestamp();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['student_profiles','student_enrollments','enrollment_subjects',
      'assessments','academic_records','attendance_records','enrollment_results'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', table_name);
    execute format('create trigger advance_revision before update on public.%I for each row execute function intellilearn_academic.advance_revision()', table_name);
  end loop;
end;
$$;

-- The parent locks also serialize a new academic reference against a hierarchy correction.
create function intellilearn_academic.check_scope(p_division uuid, p_subject uuid)
returns public.academic_years
language plpgsql set search_path = '' as $$
declare
  division public.divisions%rowtype;
  subject public.subjects%rowtype;
  session public.academic_years%rowtype;
begin
  if p_subject is not null then
    select * into strict subject from public.subjects where id = p_subject for share;
  end if;
  select * into strict division from public.divisions where id = p_division for share;
  select * into strict session from public.academic_years where id = division.academic_year_id for share;
  if p_subject is not null and (subject.branch_id <> division.branch_id or subject.semester_id <> division.semester_id) then
    raise check_violation using message = 'academic_scope';
  end if;
  return session;
end;
$$;

create function intellilearn_academic.check_placement() returns trigger
language plpgsql set search_path = '' as $$
declare
  session public.academic_years%rowtype;
begin
  session := intellilearn_academic.check_scope(new.division_id, null);
  if new.starts_on < session.starts_on or new.ends_before > session.ends_on + 1 then
    raise check_violation using message = 'academic_dates';
  end if;
  if tg_op = 'UPDATE' then
    if new.student_id <> old.student_id or new.division_id <> old.division_id or old.voided_at is not null then
      raise check_violation using message = 'historical_record';
    end if;
    if exists (
      select from public.enrollment_subjects es
      join public.academic_records ar on ar.enrollment_subject_id = es.id
      join public.assessments a on a.id = ar.assessment_id
      where es.enrollment_id = old.id and ar.voided_at is null
        and (new.voided_at is not null or a.assessed_on < new.starts_on or a.assessed_on >= new.ends_before)
      union all
      select from public.enrollment_subjects es
      join public.attendance_records ar on ar.enrollment_subject_id = es.id
      where es.enrollment_id = old.id and ar.voided_at is null
        and (new.voided_at is not null or ar.attended_on < new.starts_on or ar.attended_on >= new.ends_before)
      union all
      select from public.enrollment_results er where er.enrollment_id = old.id and er.voided_at is null
        and (new.voided_at is not null or er.published_on < new.starts_on)
    ) then
      raise check_violation using message = 'referenced_record';
    end if;
  end if;
  return new;
end;
$$;
create trigger check_placement before insert or update on public.student_enrollments
for each row execute function intellilearn_academic.check_placement();

create function intellilearn_academic.check_registration() returns trigger
language plpgsql set search_path = '' as $$
declare
  placement public.student_enrollments%rowtype;
begin
  select * into strict placement from public.student_enrollments where id = new.enrollment_id for share;
  perform intellilearn_academic.check_scope(placement.division_id, new.subject_id);
  if tg_op = 'INSERT' then
    if placement.voided_at is not null or exists (select from public.subjects where id = new.subject_id and archived_at is not null) then
      raise check_violation using message = 'historical_record';
    end if;
  else
    if (new.enrollment_id, new.subject_id) <> (old.enrollment_id, old.subject_id) or old.voided_at is not null then
      raise check_violation using message = 'historical_record';
    end if;
    if new.voided_at is not null and exists (
      select from public.academic_records where enrollment_subject_id = old.id and voided_at is null
      union all
      select from public.attendance_records where enrollment_subject_id = old.id and voided_at is null
    ) then
      raise check_violation using message = 'referenced_record';
    end if;
  end if;
  return new;
end;
$$;
create trigger check_registration before insert or update on public.enrollment_subjects
for each row execute function intellilearn_academic.check_registration();

create function intellilearn_academic.check_assessment() returns trigger
language plpgsql set search_path = '' as $$
declare
  session public.academic_years%rowtype;
begin
  session := intellilearn_academic.check_scope(new.division_id, new.subject_id);
  if new.assessed_on not between session.starts_on and session.ends_on then
    raise check_violation using message = 'academic_dates';
  end if;
  if tg_op = 'INSERT' and (session.ends_on < intellilearn_academic.today() or exists (
    select from public.subjects where id = new.subject_id and archived_at is not null
  )) then
    raise check_violation using message = 'historical_record';
  end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null or exists (select from public.academic_records where assessment_id = old.id) then
      raise check_violation using message = 'referenced_record';
    end if;
  end if;
  return new;
end;
$$;
create trigger check_assessment before insert or update on public.assessments
for each row execute function intellilearn_academic.check_assessment();

create function intellilearn_academic.freeze_hierarchy() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'divisions' then
    if (old.academic_year_id, old.branch_id, old.semester_id, old.label)
      is distinct from (new.academic_year_id, new.branch_id, new.semester_id, new.label)
      and exists (select from public.student_enrollments where division_id = old.id
        union all select from public.assessments where division_id = old.id) then
      raise check_violation using message = 'referenced_record';
    end if;
  elsif tg_table_name = 'subjects' then
    if (old.branch_id, old.semester_id, old.name, old.code)
      is distinct from (new.branch_id, new.semester_id, new.name, new.code)
      and exists (select from public.enrollment_subjects where subject_id = old.id
        union all select from public.assessments where subject_id = old.id) then
      raise check_violation using message = 'referenced_record';
    end if;
  elsif (old.teacher_id, old.division_id, old.subject_id, old.academic_year_id, old.branch_id, old.semester_id)
    is distinct from (new.teacher_id, new.division_id, new.subject_id, new.academic_year_id, new.branch_id, new.semester_id)
    and exists (select from public.academic_records where recorded_by_assignment_id = old.id
      union all select from public.attendance_records where recorded_by_assignment_id = old.id) then
    raise check_violation using message = 'referenced_record';
  end if;
  return new;
end;
$$;
create trigger freeze_academic_division before update on public.divisions
for each row execute function intellilearn_academic.freeze_hierarchy();
create trigger freeze_academic_subject before update on public.subjects
for each row execute function intellilearn_academic.freeze_hierarchy();
create trigger freeze_academic_assignment before update on public.teacher_assignments
for each row execute function intellilearn_academic.freeze_hierarchy();

create function intellilearn_academic.check_observation() returns trigger
language plpgsql set search_path = '' as $$
declare
  placement public.student_enrollments%rowtype;
  registration public.enrollment_subjects%rowtype;
  allocation public.teacher_assignments%rowtype;
  assessment public.assessments%rowtype;
  observed date;
begin
  select * into strict allocation from public.teacher_assignments where id = new.recorded_by_assignment_id for share;
  select * into strict registration from public.enrollment_subjects where id = new.enrollment_subject_id for share;
  select * into strict placement from public.student_enrollments where id = registration.enrollment_id for share;
  if registration.voided_at is not null or placement.voided_at is not null
    or (allocation.division_id, allocation.subject_id) <> (placement.division_id, registration.subject_id) then
    raise check_violation using message = 'academic_scope';
  end if;
  if tg_op = 'UPDATE' and (old.voided_at is not null or
    (old.enrollment_subject_id, old.recorded_by_assignment_id) <> (new.enrollment_subject_id, new.recorded_by_assignment_id)) then
    raise check_violation using message = 'historical_record';
  end if;
  if tg_table_name = 'academic_records' then
    if tg_op = 'UPDATE' and new.assessment_id <> old.assessment_id then
      raise check_violation using message = 'historical_record';
    end if;
    select * into strict assessment from public.assessments where id = new.assessment_id for share;
    if assessment.voided_at is not null
      or (assessment.division_id, assessment.subject_id) <> (placement.division_id, registration.subject_id)
      or new.obtained_marks > assessment.maximum_marks then
      raise check_violation using message = 'invalid_marks';
    end if;
    observed := assessment.assessed_on;
  else
    if tg_op = 'UPDATE' and new.attended_on <> old.attended_on then
      raise check_violation using message = 'historical_record';
    end if;
    observed := new.attended_on;
  end if;
  if observed < placement.starts_on or observed >= placement.ends_before or observed > intellilearn_academic.today() then
    raise check_violation using message = 'academic_dates';
  end if;
  return new;
end;
$$;
create trigger check_observation before insert or update on public.academic_records
for each row execute function intellilearn_academic.check_observation();
create trigger check_observation before insert or update on public.attendance_records
for each row execute function intellilearn_academic.check_observation();

create function intellilearn_academic.check_result() returns trigger
language plpgsql set search_path = '' as $$
declare
  placement public.student_enrollments%rowtype;
begin
  select * into strict placement from public.student_enrollments where id = new.enrollment_id for share;
  if placement.voided_at is not null or new.published_on < placement.starts_on or new.published_on > intellilearn_academic.today() then
    raise check_violation using message = 'academic_dates';
  end if;
  if tg_op = 'UPDATE' and (old.voided_at is not null or old.enrollment_id <> new.enrollment_id) then
    raise check_violation using message = 'historical_record';
  end if;
  return new;
end;
$$;
create trigger check_result before insert or update on public.enrollment_results
for each row execute function intellilearn_academic.check_result();

-- Read policies evaluate the signed password session through the existing role helper.
create function intellilearn_academic.owns_placement(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.student_enrollments e join public.student_profiles p on p.id = e.student_id
    where e.id = p_id and e.voided_at is null and p.user_id = (select auth.uid())
      and (select intellilearn_private.current_active_role()) = 'student'
  )
$$;

create function intellilearn_academic.can_read_registration(p_id uuid, p_student boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.enrollment_subjects es join public.student_enrollments e on e.id = es.enrollment_id
    where es.id = p_id and es.voided_at is null and e.voided_at is null and (
      (p_student and intellilearn_academic.owns_placement(e.id))
      or ((select intellilearn_academic.today()) >= e.starts_on
        and (select intellilearn_academic.today()) < e.ends_before and exists (
          select from public.teacher_assignments a
          where a.subject_id = es.subject_id and a.division_id = e.division_id
            and a.id in (select intellilearn_private.current_teacher_assignment_ids())
        ))
    )
  )
$$;

grant select (id, user_id, enrollment_number, revision) on public.student_profiles to authenticated;
grant select (id, student_id, division_id, starts_on, ends_before, roll_number, end_reason, voided_at, revision)
  on public.student_enrollments to authenticated;
grant select (id, enrollment_id, subject_id, voided_at, revision) on public.enrollment_subjects to authenticated;
grant select (id, division_id, subject_id, assessment_key, assessment_type, title, assessed_on, maximum_marks, voided_at, revision)
  on public.assessments to authenticated;
grant select (id, enrollment_subject_id, assessment_id, observation, obtained_marks, released_at, voided_at, revision)
  on public.academic_records to authenticated;
grant select (id, enrollment_subject_id, attended_on, attended_sessions, total_sessions, released_at, voided_at, revision)
  on public.attendance_records to authenticated;
grant select (id, enrollment_id, published_on, result_code, cgpa, cgpa_scale_max, sgpa, sgpa_scale_max, released_at, voided_at, revision)
  on public.enrollment_results to authenticated;

create policy academic_profiles_read on public.student_profiles for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or ((select intellilearn_private.current_active_role()) = 'student' and user_id = (select auth.uid()))
);
create policy academic_placements_read on public.student_enrollments for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator' or intellilearn_academic.owns_placement(id)
);
create policy academic_registrations_read on public.enrollment_subjects for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or intellilearn_academic.can_read_registration(id, true)
);
create policy academic_assessments_read on public.assessments for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or (voided_at is null and exists (
    select from public.teacher_assignments a where a.division_id = assessments.division_id
      and a.subject_id = assessments.subject_id and a.id in (select intellilearn_private.current_teacher_assignment_ids())
  ))
);
create policy academic_marks_read on public.academic_records for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or (voided_at is null and intellilearn_academic.can_read_registration(enrollment_subject_id, released_at is not null))
);
create policy academic_attendance_read on public.attendance_records for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or (voided_at is null and intellilearn_academic.can_read_registration(enrollment_subject_id, released_at is not null))
);
create policy academic_results_read on public.enrollment_results for select to authenticated using (
  (select intellilearn_private.current_active_role()) = 'administrator'
  or (voided_at is null and released_at is not null and intellilearn_academic.owns_placement(enrollment_id))
);

alter table intellilearn_accounts.audit_logs drop constraint audit_logs_action_check,
  add constraint audit_logs_action_check check (action in (
    'staff_provisioned', 'staff_activated', 'account_approved', 'account_suspended', 'administrator_bootstrapped',
    'session_created', 'session_corrected', 'division_created', 'division_corrected', 'subject_created', 'subject_corrected',
    'subject_archived', 'assignment_created', 'assignment_activated', 'assignment_deactivated',
    'academic_student_create', 'academic_student_correct', 'academic_enrollment_create', 'academic_enrollment_correct',
    'academic_enrollment_close', 'academic_enrollment_void', 'academic_registration_create', 'academic_registration_void',
    'academic_assessment_create', 'academic_assessment_correct', 'academic_assessment_void',
    'academic_mark_enter', 'academic_mark_correct', 'academic_mark_release', 'academic_mark_void',
    'academic_attendance_enter', 'academic_attendance_correct', 'academic_attendance_release', 'academic_attendance_void',
    'academic_result_create', 'academic_result_correct', 'academic_result_release', 'academic_result_void'
  ));

create function intellilearn_academic.actor_role(p_actor uuid, p_session uuid, p_lock boolean)
returns text language plpgsql set search_path = '' as $$
declare
  actor_role text;
begin
  if p_lock then
    perform 1 from auth.sessions s join auth.users u on u.id = s.user_id
    join public.profiles p on p.id = u.id join public.user_roles r on r.user_id = p.id
    where s.id = p_session and p.id = p_actor for share of s, u, p, r;
  end if;
  select r.role_code into actor_role from public.user_roles r join public.profiles p on p.id = r.user_id
    where p.id = p_actor and p.account_status = 'active';
  if actor_role is null or actor_role not in ('student', 'teacher', 'administrator')
    or not intellilearn_accounts.valid_session(p_actor, p_session) then
    raise insufficient_privilege;
  end if;
  return actor_role;
end;
$$;

create function intellilearn_academic.require_allocation(p_actor uuid, p_assignment uuid, p_lock boolean)
returns public.teacher_assignments language plpgsql set search_path = '' as $$
declare
  allocation public.teacher_assignments%rowtype;
begin
  if p_lock then
    perform 1 from public.teacher_assignments where id = p_assignment and teacher_id = p_actor for share;
  end if;
  select a.* into strict allocation from public.teacher_assignments a
    join public.academic_years ay on ay.id = a.academic_year_id join public.subjects s on s.id = a.subject_id
    where a.id = p_assignment and a.teacher_id = p_actor and a.active and s.archived_at is null
      and intellilearn_academic.today() between ay.starts_on and ay.ends_on;
  return allocation;
end;
$$;

create function intellilearn_academic.change_placement(p_action text, p_target uuid, p_input jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  placement public.student_enrollments%rowtype;
  successor_id uuid;
  successor jsonb := p_input -> 'successor';
  division_id uuid;
  begin_date date;
  end_date date;
  session public.academic_years%rowtype;
begin
  if p_action = 'enrollment_create' then
    select id into strict p_target from public.student_profiles where id = p_target;
    division_id := (p_input ->> 'divisionId')::uuid;
    begin_date := (p_input ->> 'startsOn')::date;
    end_date := (p_input ->> 'endsBefore')::date;
    session := intellilearn_academic.check_scope(division_id, null);
    if session.ends_on < intellilearn_academic.today() then
      raise check_violation using message = 'historical_record';
    end if;
    insert into public.student_enrollments(student_id, division_id, starts_on, ends_before, roll_number)
      values (p_target, division_id, begin_date, end_date, p_input ->> 'rollNumber')
      returning id into p_target;
    return p_target;
  end if;

  select * into strict placement from public.student_enrollments where id = p_target for update;
  if placement.revision is distinct from (p_input ->> 'expectedRevision')::integer then
    raise check_violation using message = 'stale_record';
  end if;
  case p_action
    when 'enrollment_correct' then
      if exists (
        select from public.enrollment_subjects es join public.academic_records m on m.enrollment_subject_id = es.id where es.enrollment_id = placement.id
        union all select from public.enrollment_subjects es join public.attendance_records a on a.enrollment_subject_id = es.id where es.enrollment_id = placement.id
        union all select from public.enrollment_results where enrollment_id = placement.id
      ) then raise check_violation using message = 'referenced_record'; end if;
      update public.student_enrollments set starts_on = (p_input ->> 'startsOn')::date,
        ends_before = (p_input ->> 'endsBefore')::date, roll_number = p_input ->> 'rollNumber' where id = p_target;
    when 'enrollment_close' then
      end_date := (p_input ->> 'endsBefore')::date;
      if end_date is null or end_date > placement.ends_before or p_input ->> 'endReason' is null then
        raise check_violation using message = 'academic_dates';
      end if;
      update public.student_enrollments set ends_before = end_date, end_reason = p_input ->> 'endReason' where id = p_target;
      if successor is not null then
        successor_id := intellilearn_academic.change_placement('enrollment_create', placement.student_id,
          successor || jsonb_build_object('startsOn', end_date));
      end if;
    when 'enrollment_void' then
      update public.student_enrollments set voided_at = statement_timestamp() where id = p_target;
    else raise insufficient_privilege;
  end case;
  return coalesce(successor_id, p_target);
end;
$$;

create function intellilearn_academic.change_observation(
  p_action text, p_target uuid, p_input jsonb, p_assignment uuid
) returns uuid language plpgsql set search_path = '' as $$
declare
  expected integer := (p_input ->> 'expectedRevision')::integer;
  operation text := split_part(p_action, '_', 2);
  marks boolean := p_action like 'mark_%';
  edited boolean;
begin
  if operation = 'enter' then
    if marks then
      insert into public.academic_records(enrollment_subject_id, assessment_id, observation, obtained_marks, recorded_by_assignment_id)
      values (p_target, (p_input ->> 'assessmentId')::uuid, p_input ->> 'observation', (p_input ->> 'obtainedMarks')::numeric, p_assignment)
      returning id into p_target;
    else
      insert into public.attendance_records(enrollment_subject_id, attended_on, attended_sessions, total_sessions, recorded_by_assignment_id)
      values (p_target, (p_input ->> 'attendedOn')::date, (p_input ->> 'attendedSessions')::integer, (p_input ->> 'totalSessions')::integer, p_assignment)
      returning id into p_target;
    end if;
    return p_target;
  end if;

  if marks then
    update public.academic_records set
      observation = case when operation = 'correct' then p_input ->> 'observation' else observation end,
      obtained_marks = case when operation = 'correct' then (p_input ->> 'obtainedMarks')::numeric else obtained_marks end,
      released_at = case when operation = 'release' then statement_timestamp() end,
      voided_at = case when operation = 'void' then statement_timestamp() end
      where id = p_target and revision = expected and voided_at is null and (operation <> 'release' or released_at is null);
  else
    update public.attendance_records set
      attended_sessions = case when operation = 'correct' then (p_input ->> 'attendedSessions')::integer else attended_sessions end,
      total_sessions = case when operation = 'correct' then (p_input ->> 'totalSessions')::integer else total_sessions end,
      released_at = case when operation = 'release' then statement_timestamp() end,
      voided_at = case when operation = 'void' then statement_timestamp() end
      where id = p_target and revision = expected and voided_at is null and (operation <> 'release' or released_at is null);
  end if;
  edited := found;
  if not edited then raise check_violation using message = 'stale_record'; end if;
  return p_target;
end;
$$;


create function intellilearn_academic.change_record(
  p_actor uuid, p_session uuid, p_action text, p_target uuid, p_request uuid, p_input jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  role_code text := intellilearn_academic.actor_role(p_actor, p_session, true);
  entity text := split_part(p_action, '_', 1);
  operation text := split_part(p_action, '_', 2);
  event_action text := 'academic_' || p_action;
  expected integer := (p_input ->> 'expectedRevision')::integer;
  source text := p_input ->> 'sourceReference';
  reason text := p_input ->> 'reason';
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(p_target, p_input)::text, 'UTF8')), 'hex');
  event intellilearn_accounts.audit_logs%rowtype;
  allocation public.teacher_assignments%rowtype;
  registration public.enrollment_subjects%rowtype;
  placement public.student_enrollments%rowtype;
  registration_id uuid;
  original_assignment uuid;
  target_id uuid := p_target;
  result_id uuid;
  account_id uuid;
  relation_name text;
  before_row jsonb;
  after_row jsonb;
  successor_row jsonb;
  edited integer;
begin
  if p_action = 'profile_edit' then
    if role_code <> 'student' then raise insufficient_privilege; end if;
    if jsonb_typeof(p_input -> 'skills') is distinct from 'array'
      or jsonb_typeof(p_input -> 'interests') is distinct from 'array'
      or exists (select from jsonb_array_elements((p_input -> 'skills') || (p_input -> 'interests')) v
        where jsonb_typeof(v) <> 'string' or char_length(v #>> '{}') not between 1 and 80
          or (v #>> '{}') ~ '[[:cntrl:]]' or (v #>> '{}') <> btrim(v #>> '{}')) then
      raise check_violation using message = 'invalid_input';
    end if;
    update public.student_profiles set
      skills = array(select jsonb_array_elements_text(p_input -> 'skills')),
      interests = array(select jsonb_array_elements_text(p_input -> 'interests')),
      career_goals = p_input ->> 'careerGoals'
    where user_id = p_actor and revision = expected returning id into target_id;
    if not found then raise check_violation using message = 'stale_record'; end if;
    return target_id;
  end if;

  if p_action is null or p_action not in (
    'student_create', 'student_correct', 'enrollment_create', 'enrollment_correct', 'enrollment_close', 'enrollment_void',
    'registration_create', 'registration_void', 'assessment_create', 'assessment_correct', 'assessment_void',
    'mark_enter', 'mark_correct', 'mark_release', 'mark_void',
    'attendance_enter', 'attendance_correct', 'attendance_release', 'attendance_void',
    'result_create', 'result_correct', 'result_release', 'result_void'
  ) then raise insufficient_privilege; end if;

  if role_code = 'teacher' then
    if p_action not in ('mark_enter', 'mark_correct', 'attendance_enter', 'attendance_correct') then
      raise insufficient_privilege;
    end if;
    allocation := intellilearn_academic.require_allocation(p_actor, (p_input ->> 'assignmentId')::uuid, true);
    if operation = 'enter' then
      registration_id := p_target;
    elsif entity = 'mark' then
      select enrollment_subject_id, recorded_by_assignment_id into strict registration_id, original_assignment
        from public.academic_records where id = p_target and voided_at is null;
    else
      select enrollment_subject_id, recorded_by_assignment_id into strict registration_id, original_assignment
        from public.attendance_records where id = p_target and voided_at is null;
    end if;
    select e.* into strict placement from public.student_enrollments e
      join public.enrollment_subjects es on es.enrollment_id = e.id where es.id = registration_id for update of e;
    select * into strict registration from public.enrollment_subjects where id = registration_id for share;
    if registration.voided_at is not null or placement.voided_at is not null
      or intellilearn_academic.today() < placement.starts_on or intellilearn_academic.today() >= placement.ends_before
      or (allocation.division_id, allocation.subject_id) <> (placement.division_id, registration.subject_id)
      or (operation = 'correct' and original_assignment is distinct from allocation.id) then
      raise insufficient_privilege;
    end if;
  elsif role_code <> 'administrator' or operation = 'enter' then
    raise insufficient_privilege;
  end if;

  if p_request is null or p_input -> 'verified' is distinct from 'true'::jsonb
    or source is null or source <> btrim(source) or char_length(source) not between 1 and 200 or source ~ '[[:cntrl:]]'
    or (operation in ('correct', 'close', 'void') and (
      reason is null or reason <> btrim(reason) or char_length(reason) not between 1 and 200 or reason ~ '[[:cntrl:]]'
    )) then raise check_violation using message = 'invalid_input'; end if;

  perform pg_advisory_xact_lock(hashtextextended(event_action || p_request::text, 0));
  select * into event from intellilearn_accounts.audit_logs where action = event_action and request_id = p_request;
  if found then
    if event.actor_id <> p_actor or event.details ->> 'fingerprint' is distinct from fingerprint then
      raise check_violation using message = 'request_conflict';
    end if;
    return (event.details ->> 'responseId')::uuid;
  end if;

  relation_name := case entity when 'student' then 'student_profiles' when 'enrollment' then 'student_enrollments'
    when 'registration' then 'enrollment_subjects' when 'assessment' then 'assessments'
    when 'mark' then 'academic_records' when 'attendance' then 'attendance_records' when 'result' then 'enrollment_results' end;
  -- Lock the placement before its child, as in the Teacher and transfer paths.
  if operation not in ('create', 'enter') then
    case entity
      when 'mark' then
        perform 1 from public.student_enrollments e join public.enrollment_subjects es on es.enrollment_id = e.id
          join public.academic_records m on m.enrollment_subject_id = es.id where m.id = p_target for update of e;
      when 'attendance' then
        perform 1 from public.student_enrollments e join public.enrollment_subjects es on es.enrollment_id = e.id
          join public.attendance_records a on a.enrollment_subject_id = es.id where a.id = p_target for update of e;
      when 'registration' then
        perform 1 from public.student_enrollments e join public.enrollment_subjects es on es.enrollment_id = e.id
          where es.id = p_target for update of e;
      when 'result' then
        perform 1 from public.student_enrollments e join public.enrollment_results er on er.enrollment_id = e.id
          where er.id = p_target for update of e;
      else null;
    end case;
    execute format('select to_jsonb(r) from public.%I r where id = $1 for update', relation_name) into before_row using p_target;
    if before_row is null then raise no_data_found; end if;
    if (before_row ->> 'revision')::integer is distinct from expected or before_row ->> 'voided_at' is not null then
      raise check_violation using message = 'stale_record';
    end if;
  end if;

  case entity
    when 'student' then
      if operation = 'create' then
        select p.id into strict account_id from public.profiles p
          join public.user_roles r on r.user_id = p.id join auth.users u on u.id = p.id
          where p.id = p_target and p.account_status = 'active' and r.role_code = 'student'
            and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false) for share of p, r, u;
        insert into public.student_profiles(user_id, enrollment_number)
          values (account_id, p_input ->> 'enrollmentNumber') returning id into target_id;
      else
        update public.student_profiles set enrollment_number = p_input ->> 'enrollmentNumber' where id = p_target;
      end if;
    when 'enrollment' then
      result_id := intellilearn_academic.change_placement(p_action, p_target, p_input);
      if operation = 'create' then target_id := result_id; end if;
      if operation = 'void' and p_input -> 'successor' is not null then
        result_id := intellilearn_academic.change_placement('enrollment_create',
          (p_input #>> '{successor,studentId}')::uuid, p_input -> 'successor');
      end if;
      if result_id <> target_id then
        select to_jsonb(e) into successor_row from public.student_enrollments e where e.id = result_id;
      end if;
    when 'registration' then
      if operation = 'create' then
        select * into strict placement from public.student_enrollments where id = p_target for update;
        if placement.ends_before <= intellilearn_academic.today() then
          raise check_violation using message = 'historical_record';
        end if;
        insert into public.enrollment_subjects(enrollment_id, subject_id)
          values (p_target, (p_input ->> 'subjectId')::uuid) returning id into target_id;
      else
        update public.enrollment_subjects set voided_at = statement_timestamp() where id = p_target;
      end if;
    when 'assessment' then
      if operation = 'create' then
        insert into public.assessments(division_id, subject_id, assessment_key, assessment_type, title, assessed_on, maximum_marks)
          values ((p_input ->> 'divisionId')::uuid, (p_input ->> 'subjectId')::uuid, p_input ->> 'assessmentKey',
            p_input ->> 'assessmentType', p_input ->> 'title', (p_input ->> 'assessedOn')::date, (p_input ->> 'maximumMarks')::numeric)
          returning id into target_id;
      elsif operation = 'correct' then
        update public.assessments set assessment_key = p_input ->> 'assessmentKey', assessment_type = p_input ->> 'assessmentType',
          title = p_input ->> 'title', assessed_on = (p_input ->> 'assessedOn')::date,
          maximum_marks = (p_input ->> 'maximumMarks')::numeric where id = p_target;
      else
        update public.assessments set voided_at = statement_timestamp() where id = p_target;
      end if;
    when 'mark', 'attendance' then
      target_id := intellilearn_academic.change_observation(p_action, p_target, p_input, allocation.id);
    when 'result' then
      if operation = 'create' then
        insert into public.enrollment_results(enrollment_id, published_on, result_code, cgpa, cgpa_scale_max, sgpa, sgpa_scale_max)
          values (p_target, (p_input ->> 'publishedOn')::date, p_input ->> 'resultCode', (p_input ->> 'cgpa')::numeric,
            (p_input ->> 'cgpaScaleMax')::numeric, (p_input ->> 'sgpa')::numeric, (p_input ->> 'sgpaScaleMax')::numeric)
          returning id into target_id;
      elsif operation = 'correct' then
        update public.enrollment_results set published_on = (p_input ->> 'publishedOn')::date, result_code = p_input ->> 'resultCode',
          cgpa = (p_input ->> 'cgpa')::numeric, cgpa_scale_max = (p_input ->> 'cgpaScaleMax')::numeric,
          sgpa = (p_input ->> 'sgpa')::numeric, sgpa_scale_max = (p_input ->> 'sgpaScaleMax')::numeric, released_at = null where id = p_target;
      elsif operation = 'release' then
        update public.enrollment_results set released_at = statement_timestamp() where id = p_target and released_at is null;
        if not found then raise check_violation using message = 'stale_record'; end if;
      else
        update public.enrollment_results set released_at = null, voided_at = statement_timestamp() where id = p_target;
      end if;
  end case;

  execute format('select to_jsonb(r) from public.%I r where id = $1', relation_name) into after_row using target_id;
  if entity = 'student' then
    before_row := before_row - array['skills','interests','career_goals'];
    after_row := after_row - array['skills','interests','career_goals'];
  end if;
  result_id := coalesce(result_id, target_id);
  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action, details)
    values (p_request, p_actor, target_id, event_action, jsonb_strip_nulls(jsonb_build_object(
      'fingerprint', fingerprint, 'responseId', result_id, 'sourceReference', source, 'reason', reason,
      'before', before_row, 'after', after_row, 'successor', successor_row)));
  return result_id;
end;
$$;


-- These projections keep roster names and catalog labels out of broader Data API grants.
create function intellilearn_academic.read_records(
  p_actor uuid, p_session uuid, p_resource text, p_scope uuid, p_offset integer, p_query text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  role_code text := intellilearn_academic.actor_role(p_actor, p_session, false);
  allocation public.teacher_assignments%rowtype;
  owned_profile uuid;
  items jsonb;
begin
  if p_offset is null or p_offset not between 0 and 100000 or p_query is null or char_length(p_query) > 100 then
    raise check_violation using message = 'invalid_input';
  end if;

  if role_code = 'student' then
    select id into owned_profile from public.student_profiles where user_id = p_actor;
    if p_resource = 'profile' then
      return (select jsonb_build_object('full_name', p.full_name, 'email', u.email,
        'enrollment_number', s.enrollment_number, 'skills', s.skills, 'interests', s.interests,
        'career_goals', s.career_goals, 'revision', s.revision)
        from public.profiles p join auth.users u on u.id = p.id
        left join public.student_profiles s on s.user_id = p.id where p.id = p_actor);
    elsif p_resource = 'enrollments' then
      p_scope := owned_profile;
    elsif p_resource not in ('registrations', 'marks', 'attendance', 'attendance-totals', 'results') then
      raise insufficient_privilege;
    elsif not exists (select from public.student_enrollments where id = p_scope
      and student_id = owned_profile and voided_at is null) then
      raise no_data_found;
    end if;
  elsif role_code = 'teacher' then
    if p_resource not in ('allocations', 'roster', 'assessments', 'marks', 'attendance') then
      raise insufficient_privilege;
    end if;
    if p_resource <> 'allocations' then
      allocation := intellilearn_academic.require_allocation(p_actor, p_scope, false);
    end if;
  elsif p_resource not in ('student-options', 'students', 'enrollments', 'divisions', 'subjects',
    'registrations', 'assessments', 'marks', 'attendance', 'results') then
    raise insufficient_privilege;
  end if;

  case p_resource
    when 'student-options' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select p.id, p.full_name from public.profiles p
        join public.user_roles ur on ur.user_id = p.id join auth.users u on u.id = p.id
        where ur.role_code = 'student' and p.account_status = 'active' and u.email_confirmed_at is not null
          and not coalesce(u.is_anonymous, false) and strpos(lower(p.full_name), lower(p_query)) > 0
          and not exists (select from public.student_profiles s where s.user_id = p.id)
        order by p.full_name, p.id limit 26 offset p_offset
      ) r;
    when 'students' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select s.id, p.full_name, s.enrollment_number, s.revision
        from public.student_profiles s join public.profiles p on p.id = s.user_id
        where strpos(lower(p.full_name), lower(p_query)) > 0 or strpos(lower(s.enrollment_number), lower(p_query)) > 0
        order by p.full_name, s.id limit 26 offset p_offset
      ) r;
    when 'divisions' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select d.id, d.label, y.name as session, y.starts_on, y.ends_on, b.code as branch, s.number as semester, y.ends_on >= intellilearn_academic.today() as can_place
        from public.divisions d join public.academic_years y on y.id = d.academic_year_id
        join public.branches b on b.id = d.branch_id join public.semesters s on s.id = d.semester_id
        where strpos(lower(concat_ws(' ', y.name, b.code, s.number, d.label)), lower(p_query)) > 0
        order by y.starts_on, b.code, s.number, d.label, d.id limit 26 offset p_offset
      ) r;
    when 'subjects' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select s.id, s.code, s.name from public.divisions d join public.subjects s
          on (s.branch_id, s.semester_id) = (d.branch_id, d.semester_id)
        where d.id = p_scope and s.archived_at is null
        order by s.code, s.id limit 26 offset p_offset
      ) r;
    when 'enrollments' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select e.id, e.division_id, e.starts_on, e.ends_before, e.roll_number, e.end_reason, e.revision,
          d.label, y.name as session, b.code as branch, s.number as semester,
          case when role_code = 'administrator' then not exists (
            select from public.enrollment_subjects es join public.academic_records m on m.enrollment_subject_id = es.id where es.enrollment_id = e.id
            union all select from public.enrollment_subjects es join public.attendance_records a on a.enrollment_subject_id = es.id where es.enrollment_id = e.id
            union all select from public.enrollment_results where enrollment_id = e.id
          ) end as can_correct,
          case when e.voided_at is not null then 'voided' when e.starts_on > intellilearn_academic.today() then 'scheduled'
            when e.ends_before <= intellilearn_academic.today() then 'ended' else 'current' end as status
        from public.student_enrollments e join public.divisions d on d.id = e.division_id
        join public.academic_years y on y.id = d.academic_year_id join public.branches b on b.id = d.branch_id
        join public.semesters s on s.id = d.semester_id
        where e.student_id = p_scope and (role_code = 'administrator' or e.voided_at is null)
        order by (e.voided_at is null and intellilearn_academic.today() >= e.starts_on
          and intellilearn_academic.today() < e.ends_before) desc, e.starts_on desc, e.id limit 26 offset p_offset
      ) r;
    when 'registrations' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select es.id, es.subject_id, s.code, s.name, es.revision, es.voided_at
        from public.enrollment_subjects es join public.subjects s on s.id = es.subject_id
        where es.enrollment_id = p_scope and (role_code = 'administrator' or es.voided_at is null)
        order by s.code, es.id limit 26 offset p_offset
      ) r;
    when 'allocations' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select a.id, d.label, y.name as session, b.code as branch, sem.number as semester, s.code, s.name
        from public.teacher_assignments a join public.subjects s on s.id = a.subject_id
        join public.divisions d on d.id = a.division_id join public.academic_years y on y.id = a.academic_year_id
        join public.branches b on b.id = a.branch_id join public.semesters sem on sem.id = a.semester_id
        where a.teacher_id = p_actor and a.active and s.archived_at is null
          and intellilearn_academic.today() between y.starts_on and y.ends_on
        order by s.code, a.id limit 26 offset p_offset
      ) r;
    when 'roster' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select es.id, p.full_name, e.roll_number from public.enrollment_subjects es
        join public.student_enrollments e on e.id = es.enrollment_id
        join public.student_profiles sp on sp.id = e.student_id join public.profiles p on p.id = sp.user_id
        where es.subject_id = allocation.subject_id and e.division_id = allocation.division_id
          and e.voided_at is null and es.voided_at is null
          and intellilearn_academic.today() >= e.starts_on and intellilearn_academic.today() < e.ends_before
        order by p.full_name, es.id limit 26 offset p_offset
      ) r;
    when 'assessments' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select a.id, a.subject_id, s.code, a.assessment_key, a.assessment_type, a.title, a.assessed_on,
          a.maximum_marks::text, a.voided_at, a.revision, not exists (
            select from public.academic_records where assessment_id = a.id) as unused
        from public.assessments a join public.subjects s on s.id = a.subject_id
        where a.division_id = (case when role_code = 'teacher' then allocation.division_id else p_scope end)
          and (role_code = 'administrator' or (a.subject_id = allocation.subject_id and a.voided_at is null))
        order by a.assessed_on desc, a.title, a.id limit 26 offset p_offset
      ) r;
    when 'marks' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select m.id, es.id as registration_id, a.id as assessment_id, s.code, a.title, a.assessment_type,
          a.assessed_on, a.maximum_marks::text, m.obtained_marks::text, m.observation,
          m.released_at, m.voided_at, m.revision,
          case when role_code = 'teacher' then m.recorded_by_assignment_id = allocation.id end as can_correct,
          case when role_code = 'teacher' then p.full_name end as student_name
        from public.enrollment_subjects es join public.student_enrollments e on e.id = es.enrollment_id
        join public.student_profiles sp on sp.id = e.student_id join public.profiles p on p.id = sp.user_id
        join public.subjects s on s.id = es.subject_id
        join public.assessments a on a.division_id = e.division_id and a.subject_id = es.subject_id
        left join public.academic_records m on m.enrollment_subject_id = es.id and m.assessment_id = a.id and (
          role_code = 'administrator' or (m.voided_at is null and (role_code = 'teacher' or m.released_at is not null))
        )
        where (case when role_code = 'teacher' then
          e.division_id = allocation.division_id and es.subject_id = allocation.subject_id
          and es.voided_at is null and e.voided_at is null and intellilearn_academic.today() >= e.starts_on
          and intellilearn_academic.today() < e.ends_before and m.id is not null
        else e.id = p_scope and (role_code = 'administrator' and m.id is not null or role_code = 'student'
          and es.voided_at is null and a.voided_at is null and a.assessed_on >= e.starts_on and a.assessed_on < e.ends_before) end)
        order by a.assessed_on desc, a.id, es.id, m.id limit 26 offset p_offset
      ) r;
    when 'attendance' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select ar.id, es.id as registration_id, s.code, ar.attended_on, ar.attended_sessions, ar.total_sessions,
          ar.released_at, ar.voided_at, ar.revision,
          case when role_code = 'teacher' then ar.recorded_by_assignment_id = allocation.id end as can_correct,
          case when role_code = 'teacher' then p.full_name end as student_name
        from public.attendance_records ar join public.enrollment_subjects es on es.id = ar.enrollment_subject_id
        join public.student_enrollments e on e.id = es.enrollment_id join public.subjects s on s.id = es.subject_id
        join public.student_profiles sp on sp.id = e.student_id join public.profiles p on p.id = sp.user_id
        where (case when role_code = 'teacher' then
          e.division_id = allocation.division_id and es.subject_id = allocation.subject_id
          and es.voided_at is null and e.voided_at is null and ar.voided_at is null
          and intellilearn_academic.today() >= e.starts_on and intellilearn_academic.today() < e.ends_before
        else e.id = p_scope and (role_code = 'administrator' or (es.voided_at is null and ar.voided_at is null
          and ar.released_at is not null)) end)
        order by ar.attended_on desc, ar.id limit 26 offset p_offset
      ) r;
    when 'attendance-totals' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select s.id, s.code, sum(ar.attended_sessions) as attended_sessions, sum(ar.total_sessions) as total_sessions
        from public.attendance_records ar join public.enrollment_subjects es on es.id = ar.enrollment_subject_id
        join public.subjects s on s.id = es.subject_id
        where es.enrollment_id = p_scope and es.voided_at is null and ar.voided_at is null and ar.released_at is not null
        group by s.id, s.code order by s.code, s.id limit 26 offset p_offset
      ) r;
    when 'results' then
      select jsonb_agg(to_jsonb(r)) into items from (
        select er.id, er.published_on, er.result_code, er.cgpa::text, er.cgpa_scale_max::text, er.sgpa::text, er.sgpa_scale_max::text,
          er.released_at, er.voided_at, er.revision
        from public.enrollment_results er where er.enrollment_id = p_scope
          and (role_code = 'administrator' or (er.voided_at is null and er.released_at is not null))
        order by er.published_on desc, er.id limit 26 offset p_offset
      ) r;
  end case;
  return coalesce(items, '[]'::jsonb);
end;
$$;

create function public.academics_read(
  p_actor uuid, p_session uuid, p_resource text, p_scope uuid, p_offset integer, p_query text
) returns jsonb language sql security invoker set search_path = ''
as $$ select intellilearn_academic.read_records(p_actor, p_session, p_resource, p_scope, p_offset, p_query) $$;

create function public.academics_change(
  p_actor uuid, p_session uuid, p_action text, p_target uuid, p_request uuid, p_input jsonb
) returns uuid language sql security invoker set search_path = ''
as $$ select intellilearn_academic.change_record(p_actor, p_session, p_action, p_target, p_request, p_input) $$;

revoke all on all functions in schema intellilearn_academic from public, anon, authenticated, service_role;
grant execute on function intellilearn_academic.owns_placement(uuid),
  intellilearn_academic.can_read_registration(uuid, boolean) to authenticated;
grant execute on function intellilearn_academic.read_records(uuid, uuid, text, uuid, integer, text),
  intellilearn_academic.change_record(uuid, uuid, text, uuid, uuid, jsonb) to service_role;

revoke all on function public.academics_read(uuid, uuid, text, uuid, integer, text),
  public.academics_change(uuid, uuid, text, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.academics_read(uuid, uuid, text, uuid, integer, text),
  public.academics_change(uuid, uuid, text, uuid, uuid, jsonb) to service_role;
