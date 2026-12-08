create schema intellilearn_learning;
revoke all on schema intellilearn_learning from public, anon, authenticated, service_role;
grant usage on schema intellilearn_learning to service_role;

create table intellilearn_learning.study_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  enrollment_id uuid not null references public.student_enrollments(id),
  starts_on date not null,
  ends_on date not null,
  availability jsonb not null check (jsonb_typeof(availability) = 'array'),
  block_minutes integer not null check (block_minutes between 15 and 60),
  optional_registrations uuid[] not null,
  method_version text not null default 'fr04-revision-v1',
  provenance jsonb not null check (jsonb_typeof(provenance) = 'array'),
  evidence_version text not null,
  unscheduled jsonb not null default '[]',
  created_at timestamptz not null default statement_timestamp(),
  superseded_at timestamptz,
  request_id uuid not null,
  request_fingerprint text not null,
  unique (owner_id, request_id),
  check (isfinite(starts_on) and isfinite(ends_on) and ends_on - starts_on between 0 and 6)
);
create unique index study_plans_current_idx on intellilearn_learning.study_plans(owner_id) where superseded_at is null;
create index study_plans_history_idx on intellilearn_learning.study_plans(owner_id, created_at desc, id desc);
create index study_plans_enrollment_idx on intellilearn_learning.study_plans(enrollment_id);

create table intellilearn_learning.study_tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references intellilearn_learning.study_plans(id),
  registration_id uuid not null references public.enrollment_subjects(id),
  objective text not null check (objective in ('review', 'practice')),
  scheduled_on date not null check (isfinite(scheduled_on)),
  planned_minutes integer not null check (planned_minutes between 15 and 60),
  position integer not null check (position > 0),
  status text not null default 'planned' check (status in ('planned', 'completed')),
  completed_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  request_id uuid unique,
  unique (plan_id, registration_id, objective),
  unique (plan_id, position),
  check ((status = 'completed') = (completed_at is not null))
);
create index study_tasks_registration_idx on intellilearn_learning.study_tasks(registration_id);

create table intellilearn_learning.learning_resources (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id),
  title text not null check (char_length(title) between 1 and 200),
  resource_type text not null check (resource_type in ('reading', 'video', 'practice', 'reference')),
  url text check (char_length(url) <= 1000 and url ~ '^https://[^/@?#[:space:][:cntrl:]]+([/?#][^[:space:][:cntrl:]]*)?$'),
  reference text check (char_length(reference) between 1 and 300),
  source_reference text not null check (char_length(source_reference) between 1 and 200),
  applicability_reference text not null check (char_length(applicability_reference) between 1 and 200),
  verified_by uuid not null references public.profiles(id),
  verified_at timestamptz not null default statement_timestamp(),
  retired_at timestamptz,
  replaces_id uuid unique references intellilearn_learning.learning_resources(id),
  revision integer not null default 1 check (revision > 0),
  check (num_nonnulls(url, reference) = 1)
);
create index learning_resources_subject_idx on intellilearn_learning.learning_resources(subject_id, title, id);
create index learning_resources_verifier_idx on intellilearn_learning.learning_resources(verified_by);

alter table intellilearn_learning.study_plans enable row level security;
alter table intellilearn_learning.study_tasks enable row level security;
alter table intellilearn_learning.learning_resources enable row level security;
revoke all on all tables in schema intellilearn_learning from public, anon, authenticated, service_role;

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
    'academic_result_create', 'academic_result_correct', 'academic_result_release', 'academic_result_void',
    'prediction_window', 'prediction_window_retire', 'prediction_stage', 'prediction_activate', 'prediction_retire',
    'weak_area_target_change', 'learning_resource_change'
  ));

create function intellilearn_learning.resource_json(r intellilearn_learning.learning_resources)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'title', r.title, 'type', r.resource_type, 'subjectId', r.subject_id,
    'url', r.url, 'reference', r.reference, 'sourceReference', r.source_reference,
    'applicabilityReference', r.applicability_reference, 'verifiedAt', r.verified_at,
    'retiredAt', r.retired_at, 'revision', r.revision, 'replacesId', r.replaces_id)
$$;

create function intellilearn_learning.snapshot(p_actor uuid, p_session uuid, p_lock boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  today date := intellilearn_academic.today();
  weak jsonb;
  placement public.student_enrollments%rowtype;
  provenance jsonb;
  dates jsonb;
  last_day date;
begin
  if p_lock then
    select e.* into placement from public.student_enrollments e
    join public.student_profiles s on s.id = e.student_id
    where s.user_id = p_actor and e.voided_at is null and e.starts_on <= today and today < e.ends_before
    for share of e;

    -- Academic writers use the enrollment lock. Coordinate with target changes in subject order.
    perform pg_advisory_xact_lock(hashtextextended('weak_area_offering:' || placement.division_id::text || ':' || es.subject_id::text, 0))
    from public.enrollment_subjects es
    where es.enrollment_id = placement.id and es.voided_at is null
    order by es.subject_id;
  end if;

  weak := intellilearn_weak_area.read_results(p_actor, p_session, null, null);
  select e.* into placement from public.student_enrollments e where e.id = (weak ->> 'enrollmentId')::uuid;
  last_day := case when placement.id is not null then least(today + 6, placement.ends_before - 1) end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'registrationId', item -> 'registrationId', 'status', item -> 'status', 'reason', item -> 'reason',
    'rank', item -> 'rank', 'methodVersion', item -> 'methodVersion', 'target', item -> 'target',
    'benchmark', nullif(item -> 'benchmark', 'null'::jsonb) - 'maximumMarks',
    'evidence', nullif(item -> 'evidence', 'null'::jsonb) - 'earnedMarks'
  ) order by position), '[]') into provenance
  from jsonb_array_elements(weak -> 'items') with ordinality as result(item, position);

  select coalesce(jsonb_agg(today + day_number order by day_number), '[]') into dates
    from generate_series(0, last_day - today) day_number;
  return weak || jsonb_build_object('today', today, 'eligibleDates', dates, 'provenance', provenance,
    'evidenceVersion', encode(sha256(convert_to(jsonb_build_array(placement.id, provenance)::text, 'UTF8')), 'hex'),
    'inputVersion', encode(sha256(convert_to(jsonb_build_array('fr04-revision-v1', placement.id, dates, provenance)::text, 'UTF8')), 'hex'));
end;
$$;

create function intellilearn_learning.plan_summary(p intellilearn_learning.study_plans)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'startsOn', p.starts_on, 'endsOn', p.ends_on,
    'createdAt', p.created_at, 'state', case when p.superseded_at is not null then 'archived'
      when p.ends_on < intellilearn_academic.today() then 'expired' else 'current' end)
$$;

create function intellilearn_learning.task_json(t intellilearn_learning.study_tasks)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'objective', t.objective, 'date', t.scheduled_on,
    'minutes', t.planned_minutes, 'status', t.status, 'completedAt', t.completed_at, 'revision', t.revision)
$$;

create function intellilearn_learning.stale_reason(saved jsonb, current_provenance jsonb)
returns text language sql immutable set search_path = '' as $$
  with changes as (
    select s.item as before, c.item as after
    from jsonb_array_elements(saved) s(item) full join jsonb_array_elements(current_provenance) c(item)
      on s.item ->> 'registrationId' = c.item ->> 'registrationId'
  )
  select case
    when bool_or(before is null or after is null) then 'registrations_changed'
    when bool_or(before -> 'target' is distinct from after -> 'target') then 'target_changed'
    when bool_or(before -> 'benchmark' is distinct from after -> 'benchmark') then 'benchmark_changed'
    when bool_or(before -> 'evidence' is distinct from after -> 'evidence') then 'observation_changed'
    else 'evidence_changed'
  end from changes
$$;

create function intellilearn_learning.plan_detail(p intellilearn_learning.study_plans, p_snapshot jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select intellilearn_learning.plan_summary(p) || jsonb_build_object(
    'availability', p.availability, 'blockMinutes', p.block_minutes, 'methodVersion', p.method_version,
    'today', intellilearn_academic.today(),
    'progress', (
      select jsonb_build_object('totalTasks', count(*),
        'completedTasks', count(*) filter (where t.status = 'completed'),
        'completedPlannedMinutes', coalesce(sum(t.planned_minutes) filter (where t.status = 'completed'), 0))
      from intellilearn_learning.study_tasks t where t.plan_id = p.id
    ),
    'optionalRegistrationIds', to_jsonb(p.optional_registrations),
    'staleReason', case when p.superseded_at is not null or p.ends_on < intellilearn_academic.today() then null
      when p_snapshot is null then 'evidence_unavailable'
      when p.enrollment_id::text is distinct from p_snapshot ->> 'enrollmentId'
        or p.ends_on > coalesce((p_snapshot -> 'eligibleDates' ->> -1)::date, '-infinity'::date) then 'enrollment_changed'
      when p.evidence_version is distinct from p_snapshot ->> 'evidenceVersion' then
        intellilearn_learning.stale_reason(p.provenance, p_snapshot -> 'provenance') end,
    'tasks', coalesce((
      select jsonb_agg(intellilearn_learning.task_json(t) || jsonb_build_object(
        'registrationId', t.registration_id,
        'subjectName', case when e.voided_at is null and es.voided_at is null then s.name end,
        'subjectCode', case when e.voided_at is null and es.voided_at is null then s.code end,
        'provenance', case when exists (
          select from jsonb_array_elements(p_snapshot -> 'provenance') live where live = saved.item
        ) then saved.item end
      ) order by t.position)
      from intellilearn_learning.study_tasks t join public.enrollment_subjects es
        on es.id = t.registration_id and es.enrollment_id = p.enrollment_id
      join public.student_enrollments e on e.id = es.enrollment_id
      join public.subjects s on s.id = es.subject_id
      left join lateral (select item from jsonb_array_elements(p.provenance) item
        where item ->> 'registrationId' = es.id::text) saved on true
      where t.plan_id = p.id
    ), '[]'),
    'unscheduled', coalesce((
      select jsonb_agg(i || jsonb_build_object('subjectName', s.name, 'subjectCode', s.code) order by position)
      from jsonb_array_elements(p.unscheduled) with ordinality as missed(i, position)
      join public.enrollment_subjects es on es.id = (i ->> 'registrationId')::uuid
        and es.enrollment_id = p.enrollment_id and es.voided_at is null
      join public.student_enrollments e on e.id = es.enrollment_id and e.voided_at is null
      join public.subjects s on s.id = es.subject_id
    ), '[]')
  )
$$;

create function intellilearn_learning.generate_plan(
  p_actor uuid, p_request uuid, p_input jsonb, p_snapshot jsonb, p_prior intellilearn_learning.study_plans
) returns jsonb language plpgsql set search_path = '' as $$
declare
  today date := (p_snapshot ->> 'today')::date;
  last_day date := (p_snapshot -> 'eligibleDates' ->> -1)::date;
  availability jsonb := p_input -> 'availability';
  block integer := (p_input ->> 'blockMinutes')::integer;
  optional uuid[];
  generated uuid;
  fingerprint text := encode(sha256(convert_to(p_input::text, 'UTF8')), 'hex');
  missed jsonb;
begin
  if p_snapshot ->> 'status' <> 'ready' then
    raise check_violation using message = 'no_eligible_scope';
  end if;
  if p_input ->> 'inputVersion' is distinct from p_snapshot ->> 'inputVersion' then
    raise check_violation using message = 'inputs_changed';
  end if;
  if p_prior.id is distinct from (p_input ->> 'expectedPlanId')::uuid then
    raise check_violation using message = 'plan_changed';
  end if;
  if p_prior.ends_on >= today and p_input -> 'confirmReplacement' is distinct from 'true'::jsonb then
    raise check_violation using message = 'confirmation_required';
  end if;

  if p_request is null or block is null or block not between 15 and 60
    or jsonb_typeof(availability) is distinct from 'array' or jsonb_array_length(availability) <> last_day - today + 1
    or exists (select from jsonb_array_elements(availability) with ordinality as a(day, ordinal)
      where (day ->> 'date')::date is distinct from today + (ordinal::integer - 1)
        or jsonb_typeof(day -> 'minutes') is distinct from 'number'
        or day ->> 'minutes' !~ '^[0-9]{1,4}$' or (day ->> 'minutes')::integer not between 0 and 1440)
    or jsonb_typeof(p_input -> 'optionalRegistrationIds') is distinct from 'array' then
    raise check_violation using message = 'invalid_input';
  end if;

  select array(select distinct id::uuid from jsonb_array_elements_text(p_input -> 'optionalRegistrationIds') id order by id::uuid)
    into optional;
  if cardinality(optional) <> jsonb_array_length(p_input -> 'optionalRegistrationIds')
    or exists (select from unnest(optional) id where not exists (
      select from jsonb_array_elements(p_snapshot -> 'items') i
      where i ->> 'registrationId' = id::text and i ->> 'status' <> 'weak')) then
    raise check_violation using message = 'inputs_changed';
  end if;

  update intellilearn_learning.study_plans set superseded_at = statement_timestamp() where id = p_prior.id;
  insert into intellilearn_learning.study_plans(owner_id, enrollment_id, starts_on, ends_on, availability, block_minutes,
    optional_registrations, provenance, evidence_version, request_id, request_fingerprint)
  values (p_actor, (p_snapshot ->> 'enrollmentId')::uuid, today, last_day, availability, block,
    optional, p_snapshot -> 'provenance', p_snapshot ->> 'evidenceVersion', p_request, fingerprint)
  returning id into generated;

  with completed as (
    select task.registration_id, task.objective, task.scheduled_on, task.planned_minutes
    from intellilearn_learning.study_tasks task join intellilearn_learning.study_plans plan on plan.id = task.plan_id
    where plan.owner_id = p_actor and task.scheduled_on between today and last_day and task.status = 'completed'
  ), candidates as (
    select registration.id, activity.objective, row_number() over (order by activity.pass, entry.priority) as position
    from jsonb_array_elements(p_snapshot -> 'items') with ordinality as entry(item, priority)
    cross join lateral (select (entry.item ->> 'registrationId')::uuid as id) registration
    cross join (values ('review', 1), ('practice', 2)) activity(objective, pass)
    where (entry.item ->> 'status' = 'weak' or registration.id = any(optional))
      and not exists (select from completed c where c.registration_id = registration.id and c.objective = activity.objective)
  ), days as (
    select (day ->> 'date')::date as study_date, (day ->> 'minutes')::integer as minutes
    from jsonb_array_elements(availability) day
  ), slots as (
    select study_date, row_number() over (order by study_date, slot) as position
    from days
    cross join lateral generate_series(1, greatest(0, minutes - coalesce((
      select sum(c.planned_minutes)::integer from completed c where c.scheduled_on = days.study_date
    ), 0)) / block) slot
  ), saved as (
    insert into intellilearn_learning.study_tasks(plan_id, registration_id, objective, scheduled_on, planned_minutes, position)
    select generated, c.id, c.objective, s.study_date, block, c.position
    from candidates c join slots s using (position)
    returning id
  )
  select coalesce(jsonb_agg(jsonb_build_object('registrationId', c.id, 'objective', c.objective)
    order by c.position) filter (where s.position is null), '[]') into missed
  from candidates c left join slots s using (position);

  if not exists (select from intellilearn_learning.study_tasks where plan_id = generated) then
    raise check_violation using message = 'no_schedulable_tasks';
  end if;
  update intellilearn_learning.study_plans set unscheduled = missed where id = generated;
  return jsonb_build_object('id', generated, 'created', true);
end;
$$;

create function intellilearn_learning.student_operation(
  p_actor uuid, p_session uuid, p_operation text, p_input jsonb, p_request uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  plan intellilearn_learning.study_plans%rowtype;
  prior intellilearn_learning.study_plans%rowtype;
  task intellilearn_learning.study_tasks%rowtype;
  page_anchor intellilearn_learning.study_plans%rowtype;
  snapshot jsonb;
  items jsonb;
  next_cursor uuid;
  current_id uuid;
  new_status text := p_input ->> 'status';
begin
  if intellilearn_academic.actor_role(p_actor, p_session, p_operation in ('generate', 'complete')) <> 'student' then
    raise insufficient_privilege;
  end if;

  if p_operation in ('generate', 'complete') then
    perform pg_advisory_xact_lock(hashtextextended('learning_student:' || p_actor::text, 0));
    perform intellilearn_academic.actor_role(p_actor, p_session, false);
  end if;

  if p_operation = 'recommendations' then
    snapshot := intellilearn_learning.snapshot(p_actor, p_session, false);
    select coalesce(jsonb_agg(i || jsonb_build_object('objectives', jsonb_build_array('review', 'practice'), 'resources', (
      select coalesce(jsonb_agg(intellilearn_learning.resource_json(r) - 'applicabilityReference' - 'retiredAt' - 'replacesId' - 'revision'
        order by r.title, r.id), '[]') from intellilearn_learning.learning_resources r
      where r.subject_id = (i ->> 'subjectId')::uuid and r.retired_at is null
    )) order by priority), '[]') into items
    from jsonb_array_elements(snapshot -> 'items') with ordinality as entries(i, priority);
    return (snapshot - 'provenance' - 'evidenceVersion' - 'today') || jsonb_build_object('items', items);
  end if;

  select * into prior from intellilearn_learning.study_plans where owner_id = p_actor and superseded_at is null;

  if p_operation = 'list' then
    if p_input ->> 'cursor' is not null then
      select * into strict page_anchor from intellilearn_learning.study_plans
      where id = (p_input ->> 'cursor')::uuid and owner_id = p_actor;
    end if;
    if prior.ends_on >= intellilearn_academic.today() then current_id := prior.id; end if;
    with page as (
      select p.*, row_number() over (order by created_at desc, id desc) as position
      from intellilearn_learning.study_plans p
      where owner_id = p_actor and id is distinct from current_id
        and (page_anchor.id is null or (created_at, id) < (page_anchor.created_at, page_anchor.id))
      order by created_at desc, id desc limit 21
    )
    select coalesce(jsonb_agg(intellilearn_learning.plan_summary(p) order by position) filter (where position <= 20), '[]'),
      case when count(*) > 20 then (array_agg(p.id order by position))[20] end
    into items, next_cursor
    from page join intellilearn_learning.study_plans p using (id);
    return jsonb_build_object('latestPlanId', prior.id, 'currentPlanId', current_id,
      'currentPlan', case when current_id is not null then intellilearn_learning.plan_summary(prior) end,
      'items', items, 'nextCursor', next_cursor);
  end if;

  if p_operation = 'generate' then
    select * into plan from intellilearn_learning.study_plans where owner_id = p_actor and request_id = p_request;
    if found then
      if plan.request_fingerprint <> encode(sha256(convert_to(p_input::text, 'UTF8')), 'hex') then
        raise check_violation using message = 'request_conflict';
      end if;
      return jsonb_build_object('id', plan.id, 'created', false);
    end if;
    snapshot := intellilearn_learning.snapshot(p_actor, p_session, true);
    return intellilearn_learning.generate_plan(p_actor, p_request, p_input, snapshot, prior);
  end if;

  select * into strict plan from intellilearn_learning.study_plans
    where id = (p_input ->> 'planId')::uuid and owner_id = p_actor;
  if p_operation = 'detail' then
    begin
      snapshot := intellilearn_learning.snapshot(p_actor, p_session, false);
    exception when insufficient_privilege then raise;
      when others then snapshot := null;
    end;
    return intellilearn_learning.plan_detail(plan, snapshot);
  end if;

  if p_operation = 'complete' then
    select * into strict task from intellilearn_learning.study_tasks
      where id = (p_input ->> 'taskId')::uuid and plan_id = plan.id for update;
    if p_request is null or new_status is null or new_status not in ('planned', 'completed') then
      raise check_violation using message = 'invalid_input';
    end if;
    if task.request_id = p_request then
      if task.status <> new_status or task.revision - 1 is distinct from (p_input ->> 'expectedRevision')::integer then
        raise check_violation using message = 'request_conflict';
      end if;
      return intellilearn_learning.task_json(task);
    end if;
    if task.revision is distinct from (p_input ->> 'expectedRevision')::integer or task.status = new_status then
      raise check_violation using message = 'task_changed';
    end if;
    if plan.id is distinct from prior.id or intellilearn_academic.today() not between task.scheduled_on and plan.ends_on then
      raise check_violation using message = 'task_ineligible';
    end if;
    snapshot := intellilearn_learning.snapshot(p_actor, p_session, true);
    if plan.enrollment_id::text is distinct from snapshot ->> 'enrollmentId'
      or plan.evidence_version is distinct from snapshot ->> 'evidenceVersion'
      or plan.ends_on > coalesce((snapshot -> 'eligibleDates' ->> -1)::date, '-infinity'::date) then
      raise check_violation using message = 'plan_stale';
    end if;
    update intellilearn_learning.study_tasks set status = new_status, revision = revision + 1, request_id = p_request,
      completed_at = case when new_status = 'completed' then statement_timestamp() end
    where id = task.id returning * into task;
    return intellilearn_learning.task_json(task);
  end if;
  raise no_data_found;
end;
$$;

create function intellilearn_learning.admin_operation(
  p_actor uuid, p_session uuid, p_operation text, p_input jsonb, p_request uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  prior intellilearn_learning.learning_resources%rowtype;
  saved intellilearn_learning.learning_resources%rowtype;
  anchor intellilearn_learning.learning_resources%rowtype;
  logged intellilearn_accounts.audit_logs%rowtype;
  subject uuid;
  result_id uuid;
  items jsonb;
  next_cursor uuid;
  action_fingerprint jsonb := jsonb_build_array(p_operation, p_input);
begin
  if intellilearn_academic.actor_role(p_actor, p_session, p_operation <> 'list') <> 'administrator' then
    raise insufficient_privilege;
  end if;
  if p_operation = 'list' then
    subject := (p_input ->> 'subjectId')::uuid;
    perform 1 from public.subjects where id = subject;
    if not found then raise no_data_found; end if;
    if p_input ->> 'cursor' is not null then
      select * into strict anchor from intellilearn_learning.learning_resources
      where id = (p_input ->> 'cursor')::uuid and subject_id = subject;
    end if;
    with page as (
      select r.id, row_number() over (order by r.verified_at desc, r.id desc) as position
      from intellilearn_learning.learning_resources r
      where subject_id = subject and (anchor.id is null or (r.verified_at, r.id) < (anchor.verified_at, anchor.id))
      order by r.verified_at desc, r.id desc limit 21
    )
    select coalesce(jsonb_agg(intellilearn_learning.resource_json(r) || jsonb_build_object('verifiedBy', r.verified_by)
      order by position) filter (where position <= 20), '[]'),
      case when count(*) > 20 then (array_agg(r.id order by position))[20] end
    into items, next_cursor from page join intellilearn_learning.learning_resources r using (id);
    return jsonb_build_object('items', items, 'nextCursor', next_cursor);
  end if;
  if p_operation not in ('create', 'replace', 'retire') or p_request is null
    or p_input -> 'verified' is distinct from 'true'::jsonb
    or p_input ->> 'sourceReference' is null or char_length(p_input ->> 'sourceReference') not between 1 and 200
    or (p_operation <> 'create' and
      (p_input ->> 'reason' is null or char_length(p_input ->> 'reason') not between 1 and 200)) then
    raise check_violation using message = 'invalid_input';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('learning_resource:' || p_request::text, 0));
  select * into logged from intellilearn_accounts.audit_logs
    where action = 'learning_resource_change' and request_id = p_request;
  if found then
    if logged.actor_id <> p_actor or logged.details -> 'fingerprint' is distinct from action_fingerprint then
      raise check_violation using message = 'request_conflict';
    end if;
    return jsonb_build_object('id', logged.target_id, 'requestId', p_request, 'created', false);
  end if;
  if p_operation = 'create' then
    subject := (p_input ->> 'subjectId')::uuid;
  else
    select * into strict prior from intellilearn_learning.learning_resources where id = (p_input ->> 'resourceId')::uuid for update;
    if prior.retired_at is not null or prior.revision is distinct from (p_input ->> 'expectedRevision')::integer then
      raise check_violation using message = 'resource_changed';
    end if;
    subject := prior.subject_id;
    update intellilearn_learning.learning_resources set retired_at = statement_timestamp(), revision = revision + 1 where id = prior.id;
  end if;

  if p_operation <> 'retire' then
    perform 1 from public.subjects where id = subject and archived_at is null for share;
    if not found then raise no_data_found; end if;
    insert into intellilearn_learning.learning_resources(subject_id, title, resource_type, url, reference,
      source_reference, applicability_reference, verified_by, replaces_id)
    values (subject, p_input ->> 'title', p_input ->> 'type', p_input ->> 'url', p_input ->> 'reference',
      p_input ->> 'sourceReference', p_input ->> 'applicabilityReference', p_actor, prior.id)
    returning * into saved;
  end if;
  result_id := coalesce(saved.id, prior.id);
  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action, details)
    values (p_request, p_actor, result_id, 'learning_resource_change', jsonb_build_object(
      'fingerprint', action_fingerprint, 'operation', p_operation, 'sourceReference', p_input -> 'sourceReference',
      'reason', p_input -> 'reason', 'retiredId', prior.id, 'newVersion', saved.id));
  return jsonb_build_object('id', result_id, 'requestId', p_request, 'created', p_operation = 'create');
end;
$$;

create function public.learning_student(p_actor uuid, p_session uuid, p_operation text, p_input jsonb, p_request uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select intellilearn_learning.student_operation(p_actor, p_session, p_operation, p_input, p_request)
$$;

create function public.learning_admin(p_actor uuid, p_session uuid, p_operation text, p_input jsonb, p_request uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select intellilearn_learning.admin_operation(p_actor, p_session, p_operation, p_input, p_request)
$$;

revoke all on all functions in schema intellilearn_learning from public, anon, authenticated, service_role;
grant execute on function intellilearn_learning.student_operation(uuid, uuid, text, jsonb, uuid),
  intellilearn_learning.admin_operation(uuid, uuid, text, jsonb, uuid) to service_role;
revoke all on function public.learning_student(uuid, uuid, text, jsonb, uuid),
  public.learning_admin(uuid, uuid, text, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.learning_student(uuid, uuid, text, jsonb, uuid),
  public.learning_admin(uuid, uuid, text, jsonb, uuid) to service_role;
