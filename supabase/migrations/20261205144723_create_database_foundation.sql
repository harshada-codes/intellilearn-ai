create schema intellilearn_private;

revoke all on schema intellilearn_private from public, anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (
    char_length(full_name) <= 200 and full_name ~ '[^[:space:]]'
  ),
  account_status text not null default 'pending'
    check (account_status in ('pending', 'active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code in ('student', 'teacher', 'placement_officer', 'recruiter', 'administrator')),
  name text not null unique check (name ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  role_code text not null references public.roles (code) on update restrict on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, role_code)
);

create index user_roles_role_code_idx on public.user_roles (role_code);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('COMP', 'IT', 'AIDS', 'MECH', 'CIVIL', 'ENTC')),
  name text not null unique check (name ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (
    name <> '' and name !~ '^[[:space:]]|[[:space:]]$'
  ),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (isfinite(starts_on) and isfinite(ends_on) and ends_on > starts_on),
  unique (starts_on, ends_on)
);

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  number smallint not null unique check (number between 1 and 8),
  year_level text generated always as (
    case
      when number in (1, 2) then 'FE'
      when number in (3, 4) then 'SE'
      when number in (5, 6) then 'TE'
      else 'BE'
    end
  ) stored not null,
  created_at timestamptz not null default now()
);

create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years (id)
    on update restrict on delete restrict,
  branch_id uuid not null references public.branches (id) on update restrict on delete restrict,
  semester_id uuid not null references public.semesters (id) on update restrict on delete restrict,
  label text not null check (label in ('A', 'B')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (academic_year_id, branch_id, semester_id, label),
  unique (id, academic_year_id, branch_id, semester_id)
);

create index divisions_branch_id_idx on public.divisions (branch_id);
create index divisions_semester_id_idx on public.divisions (semester_id);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) on update restrict on delete restrict,
  semester_id uuid not null references public.semesters (id) on update restrict on delete restrict,
  code text not null check (code <> '' and code !~ '^[[:space:]]|[[:space:]]$'),
  name text not null check (name ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, branch_id, semester_id)
);

create unique index subjects_branch_semester_code_idx
  on public.subjects (branch_id, semester_id, lower(code));
create index subjects_semester_id_idx on public.subjects (semester_id);

-- The composite keys preserve the division's session and match its branch and semester to the subject.
create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null,
  teacher_role_code text generated always as ('teacher'::text) stored not null,
  subject_id uuid not null,
  division_id uuid not null,
  academic_year_id uuid not null,
  branch_id uuid not null,
  semester_id uuid not null,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, teacher_role_code, subject_id, division_id),
  constraint teacher_assignments_teacher_role_fkey
    foreign key (teacher_id, teacher_role_code) references public.user_roles (user_id, role_code)
    on update restrict on delete restrict,
  constraint teacher_assignments_subject_fkey
    foreign key (subject_id, branch_id, semester_id) references public.subjects (id, branch_id, semester_id)
    on update restrict on delete restrict,
  constraint teacher_assignments_division_fkey
    foreign key (division_id, academic_year_id, branch_id, semester_id)
    references public.divisions (id, academic_year_id, branch_id, semester_id)
    on update restrict on delete restrict
);

create index teacher_assignments_subject_idx
  on public.teacher_assignments (subject_id, branch_id, semester_id);
create index teacher_assignments_division_idx
  on public.teacher_assignments (division_id, academic_year_id, branch_id, semester_id);

create function intellilearn_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.statement_timestamp();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function intellilearn_private.set_updated_at();
create trigger user_roles_set_updated_at before update on public.user_roles
  for each row execute function intellilearn_private.set_updated_at();
create trigger academic_years_set_updated_at before update on public.academic_years
  for each row execute function intellilearn_private.set_updated_at();
create trigger divisions_set_updated_at before update on public.divisions
  for each row execute function intellilearn_private.set_updated_at();
create trigger subjects_set_updated_at before update on public.subjects
  for each row execute function intellilearn_private.set_updated_at();
create trigger teacher_assignments_set_updated_at before update on public.teacher_assignments
  for each row execute function intellilearn_private.set_updated_at();

-- Consult the database on each request so a previously issued token cannot preserve access.
create function intellilearn_private.current_active_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select assignment.role_code
  from public.profiles as profile
  join public.user_roles as assignment on assignment.user_id = profile.id
  where profile.id = (select auth.uid())
    and profile.account_status = 'active'
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false';
$$;

-- This lookup breaks the policy dependency between an allocation and its session.
create function intellilearn_private.current_teacher_assignment_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select assignment.id
  from public.teacher_assignments as assignment
  join public.academic_years as academic_year on academic_year.id = assignment.academic_year_id
  where (select intellilearn_private.current_active_role()) = 'teacher'
    and assignment.teacher_id = (select auth.uid())
    and assignment.active
    and (select pg_catalog.timezone('Asia/Kolkata', pg_catalog.statement_timestamp())::date)
      between academic_year.starts_on and academic_year.ends_on;
$$;

revoke all on all functions in schema intellilearn_private
  from public, anon, authenticated, service_role;
grant execute on function intellilearn_private.current_active_role() to authenticated;
grant execute on function intellilearn_private.current_teacher_assignment_ids() to authenticated;

alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.branches enable row level security;
alter table public.academic_years enable row level security;
alter table public.semesters enable row level security;
alter table public.divisions enable row level security;
alter table public.subjects enable row level security;
alter table public.teacher_assignments enable row level security;

revoke all on table public.profiles, public.roles, public.user_roles, public.branches,
  public.academic_years, public.semesters, public.divisions, public.subjects, public.teacher_assignments
  from public, anon, authenticated, service_role;

grant select on table public.profiles, public.roles, public.user_roles, public.branches,
  public.academic_years, public.semesters, public.divisions, public.subjects, public.teacher_assignments
  to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy profiles_read_authorized on public.profiles for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or (id = (select auth.uid()) and (select intellilearn_private.current_active_role()) is not null)
  );

create policy profiles_update_own_name on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    and (select intellilearn_private.current_active_role()) in ('student', 'teacher')
  )
  with check (
    id = (select auth.uid())
    and (select intellilearn_private.current_active_role()) in ('student', 'teacher')
  );

create policy roles_read_authorized on public.roles for select to authenticated
  using (code = (select intellilearn_private.current_active_role())
    or (select intellilearn_private.current_active_role()) = 'administrator');

create policy user_roles_read_authorized on public.user_roles for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or (user_id = (select auth.uid()) and (select intellilearn_private.current_active_role()) is not null)
  );

create policy teacher_assignments_read_authorized on public.teacher_assignments for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select intellilearn_private.current_teacher_assignment_ids())
  );

create policy branches_read_authorized on public.branches for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select branch_id from public.teacher_assignments)
  );

create policy semesters_read_authorized on public.semesters for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select semester_id from public.teacher_assignments)
  );

create policy divisions_read_authorized on public.divisions for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select division_id from public.teacher_assignments)
  );

create policy subjects_read_authorized on public.subjects for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select subject_id from public.teacher_assignments)
  );

create policy academic_years_read_authorized on public.academic_years for select to authenticated
  using (
    (select intellilearn_private.current_active_role()) = 'administrator'
    or id in (select academic_year_id from public.teacher_assignments)
  );
