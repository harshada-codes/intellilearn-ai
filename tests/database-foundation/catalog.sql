-- Read-only contract check for a newly migrated local stack.
begin read only;

do $$
declare
  foundation_tables text[] := array[
    'academic_years', 'branches', 'divisions', 'profiles', 'roles', 'semesters',
    'subjects', 'teacher_assignments', 'user_roles'
  ];
  foundation_table regclass;
begin
  if (select array_agg(table_name::text order by table_name)
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' and table_name = any(foundation_tables)) is distinct from foundation_tables then
    raise exception 'Expected all nine foundation tables';
  end if;

  foreach foundation_table in array (
    select array_agg(('public.' || name)::regclass) from unnest(foundation_tables) as names(name)
  ) loop
    if not exists (
      select 1
      from pg_catalog.pg_class as relation
      join pg_catalog.pg_constraint as primary_key
        on primary_key.conrelid = relation.oid and primary_key.contype = 'p'
      join pg_catalog.pg_attribute as column_info
        on column_info.attrelid = relation.oid and column_info.attname = 'id'
      where relation.oid = foundation_table and relation.relrowsecurity
        and column_info.atttypid = 'uuid'::regtype and column_info.attnotnull
        and primary_key.conkey = array[column_info.attnum]
    ) then
      raise exception 'Missing UUID primary key or RLS on %', foundation_table;
    end if;
    if has_any_column_privilege('anon', foundation_table, 'SELECT,INSERT,UPDATE,REFERENCES')
      or has_any_column_privilege('service_role', foundation_table, 'SELECT,INSERT,UPDATE,REFERENCES')
      or has_table_privilege('anon', foundation_table, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
      or has_table_privilege('service_role', foundation_table, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
      or not has_table_privilege('authenticated', foundation_table, 'SELECT')
      or has_table_privilege('authenticated', foundation_table, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
      or has_any_column_privilege('authenticated', foundation_table, 'INSERT,REFERENCES')
      or has_any_column_privilege('authenticated', foundation_table, 'UPDATE') <>
         (foundation_table = 'public.profiles'::regclass) then
      raise exception 'Unexpected API grants on %', foundation_table;
    end if;
  end loop;

  if not has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE')
    or exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name <> 'full_name'
        and has_column_privilege('authenticated', 'public.profiles', column_name, 'UPDATE')
    ) then
    raise exception 'Only profiles.full_name must be editable';
  end if;

  if (select array_agg((conrelid::regclass::text || '->' || confrelid::regclass::text ||
                        ':' || confdeltype::text) order by conrelid::regclass::text, confrelid::regclass::text)
      from pg_catalog.pg_constraint
      where contype = 'f' and connamespace = 'public'::regnamespace
        and conrelid in (select ('public.' || name)::regclass from unnest(foundation_tables) as names(name))) is distinct from array[
        'divisions->academic_years:r', 'divisions->branches:r', 'divisions->semesters:r',
        'profiles->auth.users:c', 'subjects->branches:r', 'subjects->semesters:r',
        'teacher_assignments->divisions:r', 'teacher_assignments->subjects:r',
        'teacher_assignments->user_roles:r', 'user_roles->profiles:c', 'user_roles->roles:r'
      ] then
    raise exception 'Unexpected foundation foreign keys or delete actions';
  end if;

  if exists (
    select 1 from pg_catalog.pg_proc
    where pronamespace = 'intellilearn_private'::regnamespace
      and (has_function_privilege('anon', oid, 'EXECUTE')
        or has_function_privilege('service_role', oid, 'EXECUTE')
        or ('search_path=""' = any(proconfig)) is distinct from true
        or has_function_privilege('authenticated', oid, 'EXECUTE') <> prosecdef)
  ) or has_schema_privilege('authenticated', 'intellilearn_private', 'USAGE')
    or (select count(*) from pg_catalog.pg_proc
        where pronamespace = 'intellilearn_private'::regnamespace and prosecdef) <> 2 then
    raise exception 'Unexpected permissions or search path on private functions';
  end if;

  if (select array_agg(code || ':' || name order by code) from public.roles) is distinct from array[
    'administrator:Administrator', 'placement_officer:Placement Officer',
    'recruiter:Recruiter', 'student:Student', 'teacher:Teacher'
  ] then
    raise exception 'Unexpected configured roles';
  end if;

  if (select array_agg(code || ':' || name order by code) from public.branches) is distinct from array[
    'AIDS:Artificial Intelligence and Data Science', 'CIVIL:Civil Engineering',
    'COMP:Computer Engineering', 'ENTC:Electronics and Telecommunication',
    'IT:Information Technology', 'MECH:Mechanical Engineering'
  ] then
    raise exception 'Unexpected configured branches';
  end if;

  if (select array_agg(number || ':' || year_level order by number) from public.semesters) is distinct from
    array['1:FE', '2:FE', '3:SE', '4:SE', '5:TE', '6:TE', '7:BE', '8:BE'] then
    raise exception 'Unexpected semester/year-level configuration';
  end if;

  if exists (select from public.profiles) or exists (select from public.user_roles)
    or exists (select from public.academic_years) or exists (select from public.divisions)
    or exists (select from public.subjects) or exists (select from public.teacher_assignments) then
    raise exception 'Expected no accounts or academic data on a freshly migrated stack';
  end if;
end;
$$;

select 'PASS: 9 UUID primary keys, 11 foreign keys, RLS and grants, 5 roles, 6 branches, 8 semesters, empty operational tables';
rollback;
