-- Keep existing identities, institutional rows, and audit events on upgrade.
alter table public.academic_years
  add column source_reference text check (
    source_reference = btrim(source_reference) and char_length(source_reference) between 1 and 200
      and source_reference !~ '[[:cntrl:]]'
  ),
  add constraint academic_years_no_overlap
    exclude using gist (daterange(starts_on, ends_on, '[]') with &&);

alter table public.divisions add column source_reference text check (
  source_reference = btrim(source_reference) and char_length(source_reference) between 1 and 200
    and source_reference !~ '[[:cntrl:]]'
);
alter table public.subjects
  add column archived_at timestamptz,
  add column source_reference text check (
    source_reference = btrim(source_reference) and char_length(source_reference) between 1 and 200
      and source_reference !~ '[[:cntrl:]]'
  );
alter table public.teacher_assignments add column source_reference text check (
  source_reference = btrim(source_reference) and char_length(source_reference) between 1 and 200
    and source_reference !~ '[[:cntrl:]]'
);

alter table intellilearn_accounts.audit_logs
  add column details jsonb,
  drop constraint audit_logs_action_check,
  add constraint audit_logs_action_check check (action in (
    'staff_provisioned', 'staff_activated', 'account_approved', 'account_suspended', 'administrator_bootstrapped',
    'session_created', 'session_corrected', 'division_created', 'division_corrected',
    'subject_created', 'subject_corrected', 'subject_archived',
    'assignment_created', 'assignment_activated', 'assignment_deactivated'
  ));

create or replace function intellilearn_private.current_teacher_assignment_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select assignment.id
  from public.teacher_assignments as assignment
  join public.academic_years as academic_year on academic_year.id = assignment.academic_year_id
  join public.subjects as subject on subject.id = assignment.subject_id
  where (select intellilearn_private.current_active_role()) = 'teacher'
    and assignment.teacher_id = (select auth.uid())
    and assignment.active
    and subject.archived_at is null
    and (select pg_catalog.timezone('Asia/Kolkata', pg_catalog.statement_timestamp())::date)
      between academic_year.starts_on and academic_year.ends_on;
$$;

-- Shared Teacher eligibility for selection and writes. Lock target details in the
-- write path so account suspension and assignment creation or activation serialize.
create function intellilearn_accounts.institution_require_teacher(p_teacher uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.profiles p
    join public.user_roles r on r.user_id = p.id
    join auth.users u on u.id = p.id
  where p.id = p_teacher and p.account_status = 'active' and r.role_code = 'teacher'
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
  for share of p, r, u;
  if not found then
    raise sqlstate '23514' using message = 'teacher_ineligible';
  end if;
end;
$$;

create function intellilearn_accounts.institution_teacher_options(
  p_actor uuid, p_session uuid, p_search text, p_offset integer
) returns table (id uuid, full_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform intellilearn_accounts.require_admin(p_actor, p_session);
  return query select p.id, p.full_name
    from public.profiles p
    join public.user_roles r on r.user_id = p.id
    join auth.users u on u.id = p.id
    where p.account_status = 'active' and r.role_code = 'teacher'
      and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
      and pg_catalog.strpos(lower(p.full_name), lower(coalesce(p_search, ''))) > 0
    order by p.full_name, p.id
    limit 26 offset greatest(0, least(p_offset, 100000));
end;
$$;

create function intellilearn_accounts.institution_change(
  p_actor uuid, p_session uuid, p_action text, p_target uuid, p_request uuid, p_input jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
<<institution_fields>>
declare
  today date := pg_catalog.timezone('Asia/Kolkata', pg_catalog.statement_timestamp())::date;
  change_event intellilearn_accounts.audit_logs%rowtype;
  year_row public.academic_years%rowtype;
  division_row public.divisions%rowtype;
  subject_row public.subjects%rowtype;
  assignment_row public.teacher_assignments%rowtype;
  name text;
  code text;
  label text;
  source text;
  starts_on date;
  ends_on date;
  branch uuid;
  semester uuid;
  year_id uuid;
  teacher uuid;
  subject_id uuid;
  division_id uuid;
  expected timestamptz;
  target uuid;
  before_values jsonb;
  after_values jsonb;
begin
  perform intellilearn_accounts.require_admin(p_actor, p_session);
  if p_action is null or p_action not in (
      'session_created', 'session_corrected', 'division_created', 'division_corrected',
      'subject_created', 'subject_corrected', 'subject_archived',
      'assignment_created', 'assignment_activated', 'assignment_deactivated'
    ) or p_request is null or jsonb_typeof(p_input) is distinct from 'object'
      or (p_target is null) <> (p_action in ('session_created', 'division_created', 'subject_created', 'assignment_created'))
  then
    raise sqlstate '22023' using message = 'invalid_input';
  end if;

  select * into change_event from intellilearn_accounts.audit_logs
    where action = p_action and request_id = p_request;
  if found then
    if change_event.actor_id = p_actor
      and (p_target is null or change_event.target_id = p_target)
      and change_event.details -> 'request' = p_input then
      return change_event.target_id;
    end if;
    raise sqlstate '23505' using message = 'request_conflict';
  end if;

  if p_action in ('subject_archived', 'assignment_activated', 'assignment_deactivated')
     and (p_input -> 'confirmed') is distinct from 'true'::jsonb then
    raise sqlstate '22023' using message = 'invalid_input';
  end if;
  if p_action not in ('subject_archived', 'assignment_deactivated') then
    source := p_input ->> 'sourceReference';
    if (p_input -> 'verified') is distinct from 'true'::jsonb or source is null
      or char_length(source) not between 1 and 200 or source <> btrim(source)
      or source ~ '[[:cntrl:]]' then
      raise sqlstate '22023' using message = 'invalid_source';
    end if;
  end if;
  expected := (p_input ->> 'expectedUpdatedAt')::timestamptz;

  case p_action
    when 'session_created', 'session_corrected' then
      name := p_input ->> 'name';
      starts_on := (p_input ->> 'startsOn')::date;
      ends_on := (p_input ->> 'endsOn')::date;
      if name is null or char_length(name) not between 1 and 200 or name <> btrim(name)
        or name ~ '[[:cntrl:]]' or starts_on is null or ends_on is null
        or not isfinite(starts_on) or not isfinite(ends_on) or ends_on <= starts_on then
        raise sqlstate '22023' using message = 'invalid_session';
      end if;
      if ends_on < today then
        raise sqlstate '23514' using message = 'ended_session';
      end if;
      if p_target is null then
        insert into public.academic_years (name, starts_on, ends_on, source_reference)
        values (name, starts_on, ends_on, source) returning id into target;
      else
        select * into year_row from public.academic_years y where y.id = p_target for update;
        if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
        if year_row.updated_at is distinct from expected then
          raise sqlstate '23514' using message = 'stale_record';
        end if;
        if year_row.ends_on < today then
          raise sqlstate '23514' using message = 'ended_session';
        end if;
        if exists (select from public.divisions d where d.academic_year_id = p_target) then
          raise sqlstate '23514' using message = 'referenced_record';
        end if;
        before_values := jsonb_build_object('name', year_row.name, 'startsOn', year_row.starts_on,
          'endsOn', year_row.ends_on, 'sourceReference', year_row.source_reference);
        update public.academic_years y set
          name = institution_fields.name, starts_on = institution_fields.starts_on,
          ends_on = institution_fields.ends_on, source_reference = source
        where y.id = p_target returning y.id into target;
      end if;
      after_values := jsonb_build_object('name', name, 'startsOn', starts_on, 'endsOn', ends_on,
        'sourceReference', source);

    when 'division_created', 'division_corrected' then
      year_id := (p_input ->> 'academicYearId')::uuid;
      branch := (p_input ->> 'branchId')::uuid;
      semester := (p_input ->> 'semesterId')::uuid;
      label := p_input ->> 'label';
      if year_id is null or branch is null or semester is null or label is null or label not in ('A', 'B') then
        raise sqlstate '22023' using message = 'invalid_input';
      end if;
      if p_target is not null then
        select * into division_row from public.divisions d where d.id = p_target for update;
        if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
        if division_row.updated_at is distinct from expected then
          raise sqlstate '23514' using message = 'stale_record';
        end if;
        if exists (select from public.teacher_assignments a where a.division_id = p_target) then
          raise sqlstate '23514' using message = 'referenced_record';
        end if;
        perform y.id from public.academic_years y
          where y.id in (year_id, division_row.academic_year_id) order by y.id for share;
        if exists (select from public.academic_years y
            where y.id = division_row.academic_year_id and y.ends_on < today) then
          raise sqlstate '23514' using message = 'ended_session';
        end if;
      end if;
      perform y.id from public.academic_years y where y.id = year_id and y.ends_on >= today for share;
      if not found then raise sqlstate '23514' using message = 'session_ineligible'; end if;
      if p_target is null then
        insert into public.divisions (academic_year_id, branch_id, semester_id, label, source_reference)
        values (year_id, branch, semester, label, source) returning id into target;
      else
        before_values := jsonb_build_object('academicYearId', division_row.academic_year_id,
          'branchId', division_row.branch_id, 'semesterId', division_row.semester_id,
          'label', division_row.label, 'sourceReference', division_row.source_reference);
        update public.divisions d set academic_year_id = year_id, branch_id = branch,
          semester_id = semester, label = institution_fields.label, source_reference = source
        where d.id = p_target returning d.id into target;
      end if;
      after_values := jsonb_build_object('academicYearId', year_id, 'branchId', branch,
        'semesterId', semester, 'label', label, 'sourceReference', source);

    when 'subject_created', 'subject_corrected', 'subject_archived' then
      if p_target is not null then
        select * into subject_row from public.subjects s where s.id = p_target for update;
        if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
        if subject_row.updated_at is distinct from expected then
          raise sqlstate '23514' using message = 'stale_record';
        end if;
        if subject_row.archived_at is not null then
          raise sqlstate '23514' using message = 'subject_archived';
        end if;
      end if;
      if p_action = 'subject_archived' then
        if exists (select from public.teacher_assignments a
            join public.academic_years y on y.id = a.academic_year_id
            where a.subject_id = p_target and a.active and y.ends_on >= today) then
          raise sqlstate '23514' using message = 'subject_has_active_allocations';
        end if;
        before_values := jsonb_build_object('archivedAt', subject_row.archived_at);
        update public.subjects s set archived_at = pg_catalog.statement_timestamp()
          where s.id = p_target returning s.id, s.archived_at into target, subject_row.archived_at;
        after_values := jsonb_build_object('archivedAt', subject_row.archived_at);
      else
        branch := (p_input ->> 'branchId')::uuid;
        semester := (p_input ->> 'semesterId')::uuid;
        code := p_input ->> 'code';
        name := p_input ->> 'name';
        if branch is null or semester is null or code is null or name is null
          or char_length(code) not between 1 and 200 or char_length(name) not between 1 and 200
          or code <> btrim(code) or name <> btrim(name) or code ~ '[[:cntrl:]]' or name ~ '[[:cntrl:]]' then
          raise sqlstate '22023' using message = 'invalid_input';
        end if;
        if p_target is null then
          insert into public.subjects (branch_id, semester_id, code, name, source_reference)
          values (branch, semester, code, name, source) returning id into target;
        else
          if exists (select from public.teacher_assignments a where a.subject_id = p_target) then
            raise sqlstate '23514' using message = 'referenced_record';
          end if;
          before_values := jsonb_build_object('branchId', subject_row.branch_id, 'semesterId',
            subject_row.semester_id, 'code', subject_row.code, 'name', subject_row.name,
            'sourceReference', subject_row.source_reference);
          update public.subjects s set branch_id = branch, semester_id = semester,
            code = institution_fields.code, name = institution_fields.name, source_reference = source
          where s.id = p_target returning s.id into target;
        end if;
        after_values := jsonb_build_object('branchId', branch, 'semesterId', semester, 'code', code,
          'name', name, 'sourceReference', source);
      end if;

    when 'assignment_created', 'assignment_activated', 'assignment_deactivated' then
      if p_target is null then
        teacher := (p_input ->> 'teacherId')::uuid;
        subject_id := (p_input ->> 'subjectId')::uuid;
        division_id := (p_input ->> 'divisionId')::uuid;
      else
        select * into assignment_row from public.teacher_assignments a where a.id = p_target for update;
        if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
        if assignment_row.updated_at is distinct from expected then
          raise sqlstate '23514' using message = 'stale_record';
        end if;
        if assignment_row.active = (p_action = 'assignment_activated') then
          raise sqlstate '23514' using message = 'assignment_state';
        end if;
        teacher := assignment_row.teacher_id;
        subject_id := assignment_row.subject_id;
        division_id := assignment_row.division_id;
      end if;
      if p_action <> 'assignment_deactivated' then
        perform intellilearn_accounts.institution_require_teacher(teacher);
        select * into subject_row from public.subjects s where s.id = subject_id for share;
        if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
        if subject_row.archived_at is not null then
          raise sqlstate '23514' using message = 'subject_archived';
        end if;
      end if;
      select * into division_row from public.divisions d where d.id = division_id for share;
      if not found then raise sqlstate 'P0002' using message = 'record_missing'; end if;
      select * into year_row from public.academic_years y where y.id = division_row.academic_year_id for share;
      if year_row.ends_on < today then
        raise sqlstate '23514' using message = 'ended_session';
      end if;
      if p_action = 'assignment_activated' and year_row.starts_on > today then
        raise sqlstate '23514' using message = 'session_not_started';
      end if;
      if p_action <> 'assignment_deactivated' and
        (subject_row.branch_id, subject_row.semester_id) <> (division_row.branch_id, division_row.semester_id) then
        raise sqlstate '23514' using message = 'allocation_mismatch';
      end if;
      if p_target is null then
        insert into public.teacher_assignments
          (teacher_id, subject_id, division_id, academic_year_id, branch_id, semester_id, source_reference)
        values (teacher, subject_id, division_id, division_row.academic_year_id,
          division_row.branch_id, division_row.semester_id, source)
        returning id into target;
        after_values := jsonb_build_object('teacherId', teacher, 'subjectId', subject_id,
          'divisionId', division_id, 'academicYearId', division_row.academic_year_id,
          'branchId', division_row.branch_id, 'semesterId', division_row.semester_id,
          'active', false, 'sourceReference', source);
      else
        before_values := jsonb_build_object('active', assignment_row.active);
        update public.teacher_assignments a set active = (p_action = 'assignment_activated')
          where a.id = p_target returning a.id into target;
        after_values := jsonb_build_object('active', p_action = 'assignment_activated');
        if source is not null then
          after_values := after_values || jsonb_build_object('sourceReference', source);
        end if;
      end if;
  end case;

  insert into intellilearn_accounts.audit_logs (request_id, actor_id, target_id, action, details)
    values (p_request, p_actor, target, p_action,
      jsonb_build_object('request', p_input, 'before', before_values, 'after', after_values));
  return target;
end;
$$;

create function public.institution_change(
  p_actor uuid, p_session uuid, p_action text, p_request uuid, p_input jsonb, p_target uuid default null
) returns uuid language sql set search_path = ''
as $$ select intellilearn_accounts.institution_change(p_actor, p_session, p_action, p_target, p_request, p_input); $$;

create function public.institution_teacher_options(
  p_actor uuid, p_session uuid, p_search text, p_offset integer
) returns table (id uuid, full_name text) language sql set search_path = ''
as $$ select * from intellilearn_accounts.institution_teacher_options(p_actor, p_session, p_search, p_offset); $$;

revoke all on function intellilearn_accounts.institution_require_teacher(uuid)
  from public, anon, authenticated, service_role;
revoke all on function
  intellilearn_accounts.institution_change(uuid, uuid, text, uuid, uuid, jsonb),
  intellilearn_accounts.institution_teacher_options(uuid, uuid, text, integer),
  public.institution_change(uuid, uuid, text, uuid, jsonb, uuid),
  public.institution_teacher_options(uuid, uuid, text, integer)
from public, anon, authenticated, service_role;

grant execute on function
  intellilearn_accounts.institution_change(uuid, uuid, text, uuid, uuid, jsonb),
  intellilearn_accounts.institution_teacher_options(uuid, uuid, text, integer),
  public.institution_change(uuid, uuid, text, uuid, jsonb, uuid),
  public.institution_teacher_options(uuid, uuid, text, integer)
to service_role;
