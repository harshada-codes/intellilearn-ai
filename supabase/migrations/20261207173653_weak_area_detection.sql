create schema intellilearn_weak_area;
revoke all on schema intellilearn_weak_area from public, anon, authenticated, service_role;
grant usage on schema intellilearn_weak_area to service_role;

create table intellilearn_weak_area.subject_targets (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  assessment_revision integer not null check (assessment_revision > 0),
  target_percent numeric not null check (target_percent between 0 and 100 and scale(target_percent) <= 2),
  target_kind text not null check (target_kind in ('institutional_threshold', 'learning_target')),
  source_reference text not null check (
    source_reference = btrim(source_reference) and char_length(source_reference) between 1 and 200
    and source_reference !~ '[[:cntrl:]]'
  ),
  version integer not null check (version > 0),
  revision integer not null default 1 check (revision > 0),
  effective_from timestamptz not null,
  effective_until timestamptz not null,
  created_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check (isfinite(effective_from) and isfinite(effective_until) and effective_from <= effective_until),
  unique (division_id, subject_id, version),
  exclude using gist (division_id extensions.gist_uuid_ops with =, subject_id extensions.gist_uuid_ops with =,
    tstzrange(effective_from, effective_until, '[)') with &&)
);
create index subject_targets_assessment_idx on intellilearn_weak_area.subject_targets(assessment_id);
create index subject_targets_subject_idx on intellilearn_weak_area.subject_targets(subject_id);
alter table intellilearn_weak_area.subject_targets enable row level security;
revoke all on intellilearn_weak_area.subject_targets from public, anon, authenticated, service_role;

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
    'weak_area_target_change'
  ));

create function intellilearn_weak_area.read_results(
  p_actor uuid, p_session uuid, p_registration uuid, p_assignment uuid
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor_role text := intellilearn_academic.actor_role(p_actor, p_session, false);
  evaluated_at timestamptz := statement_timestamp();
  today date := intellilearn_academic.today();
  allocation public.teacher_assignments%rowtype;
  current_enrollment uuid;
  items jsonb;
begin
  if p_assignment is null and actor_role = 'student' then
    select e.id into current_enrollment
    from public.student_enrollments e join public.student_profiles sp on sp.id = e.student_id
    where sp.user_id = p_actor and e.voided_at is null and today >= e.starts_on and today < e.ends_before;
  elsif p_assignment is not null and p_registration is not null and actor_role = 'teacher' then
    allocation := intellilearn_academic.require_allocation(p_actor, p_assignment, false);
    select e.id into strict current_enrollment
    from public.enrollment_subjects es join public.student_enrollments e on e.id = es.enrollment_id
    join public.divisions d on d.id = e.division_id
    where es.id = p_registration and es.voided_at is null and e.voided_at is null
      and today >= e.starts_on and today < e.ends_before
      and (d.id, es.subject_id, d.academic_year_id) = (allocation.division_id, allocation.subject_id, allocation.academic_year_id);
  else
    raise insufficient_privilege;
  end if;

  with scoped as (
    select es.id as registration_id, e.id as enrollment_id, es.subject_id, s.code, s.name, d.id as division_id,
      d.academic_year_id as session_id, e.starts_on, e.ends_before
    from public.enrollment_subjects es join public.student_enrollments e on e.id = es.enrollment_id
    join public.subjects s on s.id = es.subject_id join public.divisions d on d.id = e.division_id
    where e.id = current_enrollment and es.voided_at is null and (p_registration is null or es.id = p_registration)
  ), evidence as (
    select sc.*, t.id as target_id, t.target_kind, t.target_percent, t.version, t.effective_from,
      a.id as benchmark_id, a.revision as benchmark_revision, a.title, a.assessment_type, a.assessed_on, a.maximum_marks,
      m.id as record_id, m.revision as mark_revision, m.obtained_marks, m.released_at, m.observation,
      case when t.id is null then 'no_target'
        when a.id is null then 'benchmark_unavailable'
        when a.assessed_on < sc.starts_on or a.assessed_on >= sc.ends_before then 'benchmark_outside_enrollment'
        when a.assessed_on > today then 'benchmark_pending'
        when m.id is null then coalesce(unpublished.state, 'no_observation')
        when m.observation = 'absent' then 'absent'
        when m.observation = 'unavailable' then 'marks_unavailable'
        when m.obtained_marks not between 0 and a.maximum_marks then 'invalid_score'
      end as reason
    from scoped sc
    left join intellilearn_weak_area.subject_targets t on (t.division_id, t.subject_id) = (sc.division_id, sc.subject_id)
      and tstzrange(t.effective_from, t.effective_until, '[)') @> evaluated_at
    left join public.assessments a on a.id = t.assessment_id and (a.division_id, a.subject_id) = (sc.division_id, sc.subject_id)
      and a.voided_at is null and a.revision = t.assessment_revision
    left join public.academic_records m on m.assessment_id = a.id and m.enrollment_subject_id = sc.registration_id
      and m.voided_at is null and m.released_at <= evaluated_at
      and a.assessed_on >= sc.starts_on and a.assessed_on < sc.ends_before and a.assessed_on <= today
    left join lateral (
      select case when ar.voided_at is null then 'unreleased_observation' else 'voided_observation' end as state
      from public.academic_records ar
      where m.id is null and ar.assessment_id = a.id and ar.enrollment_subject_id = sc.registration_id
      order by ar.voided_at nulls first limit 1
    ) unpublished on true
  ), scores as (
    select evidence.*, case when reason is null then greatest(0, target_percent * maximum_marks - 100 * obtained_marks) end as gap_numerator
    from evidence
  ), ranked as (
    select score.*,
      case when p_registration is null and score.gap_numerator > 0 then 1 + (
        select count(*) from scores other where other.gap_numerator > 0 and
          (other.gap_numerator * score.maximum_marks > score.gap_numerator * other.maximum_marks
            or (other.gap_numerator * score.maximum_marks = score.gap_numerator * other.maximum_marks
              and (other.code, other.registration_id) < (score.code, score.registration_id)))
      ) end as rank
    from scores score
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'registrationId', registration_id, 'enrollmentId', enrollment_id, 'subjectId', subject_id,
    'subjectCode', code, 'subjectName', name, 'divisionId', division_id, 'sessionId', session_id, 'assignmentId', p_assignment,
    'status', case when reason in ('no_target', 'benchmark_unavailable') then 'target_unavailable'
      when reason is not null then 'insufficient_evidence' when gap_numerator > 0 then 'weak' else 'target_met' end,
    -- A missing, draft or voided mark has the same public representation.
    'reason', case when reason in ('no_observation', 'unreleased_observation', 'voided_observation')
      then 'no_released_mark' else reason end, 'rank', rank,
    -- Integer quotient with exact nearest-cent rounding. The classification and rank use unrounded products.
    'observedPercent', case when reason is null
      then (div(20000 * obtained_marks + maximum_marks, 2 * maximum_marks) * 0.01)::text end,
    'gapPercentagePoints', case when reason is null
      then (div(200 * gap_numerator + maximum_marks, 2 * maximum_marks) * 0.01)::text end,
    'targetPercent', case when benchmark_id is not null then target_percent::text end,
    'target', case when benchmark_id is not null then jsonb_build_object('id', target_id,
      'kind', target_kind, 'version', version, 'effectiveFrom', effective_from) end,
    'benchmark', case when benchmark_id is not null then jsonb_build_object('id', benchmark_id,
      'revision', benchmark_revision, 'title', title, 'type', assessment_type, 'assessedOn', assessed_on,
      'maximumMarks', maximum_marks::text) end,
    'evidence', case when record_id is not null then jsonb_build_object('id', record_id, 'revision', mark_revision,
      'earnedMarks', obtained_marks::text, 'observation', observation, 'releasedAt', released_at) end,
    'methodVersion', 'fr06-single-assessment-v1', 'evaluatedAt', evaluated_at
  ) order by rank nulls last, code, registration_id), '[]'::jsonb) into items from ranked;

  if p_registration is not null then
    if jsonb_array_length(items) = 0 then raise no_data_found; end if;
    return items -> 0;
  end if;
  return jsonb_build_object('enrollmentId', current_enrollment, 'items', items,
    'status', case when current_enrollment is null then 'no_current_enrollment'
      when jsonb_array_length(items) = 0 then 'no_registrations' else 'ready' end);
end;
$$;

create function intellilearn_weak_area.read_targets(
  p_actor uuid, p_session uuid, p_division uuid, p_subject uuid
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if intellilearn_academic.actor_role(p_actor, p_session, false) <> 'administrator' then raise insufficient_privilege; end if;
  if not exists (select from public.divisions d join public.subjects s
    on (s.branch_id, s.semester_id) = (d.branch_id, d.semester_id)
    where d.id = p_division and s.id = p_subject) then raise no_data_found; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'version', t.version, 'revision', t.revision, 'targetPercent', t.target_percent::text,
      'targetKind', t.target_kind, 'sourceReference', t.source_reference, 'assessmentId', t.assessment_id,
      'assessmentRevision', t.assessment_revision, 'assessmentTitle', a.title, 'effectiveFrom', t.effective_from,
      'effectiveUntil', t.effective_until, 'createdAt', t.created_at, 'updatedAt', t.updated_at,
      'benchmarkAvailable', a.voided_at is null and a.revision = t.assessment_revision,
      'state', case when t.effective_from = t.effective_until then 'cancelled'
        when t.effective_until <= statement_timestamp() then 'ended'
        when t.effective_from > statement_timestamp() then 'scheduled' else 'current' end
    ) order by t.version desc), '[]'::jsonb)
    from intellilearn_weak_area.subject_targets t join public.assessments a on a.id = t.assessment_id
    where (t.division_id, t.subject_id) = (p_division, p_subject)
  );
end;
$$;

create function intellilearn_weak_area.change_target(
  p_actor uuid, p_session uuid, p_action text, p_request uuid, p_input jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  prior intellilearn_weak_area.subject_targets%rowtype;
  saved intellilearn_weak_area.subject_targets%rowtype;
  prior_after jsonb;
  benchmark public.assessments%rowtype;
  offering public.academic_years%rowtype;
  logged intellilearn_accounts.audit_logs%rowtype;
  source text := p_input ->> 'sourceReference';
  reason text := p_input ->> 'reason';
  now_at timestamptz := statement_timestamp();
  starts_at timestamptz;
  ends_at timestamptz;
  division uuid;
  subject uuid;
  version_number integer;
  target_id uuid;
  fingerprint jsonb := jsonb_strip_nulls(jsonb_build_object('action', p_action, 'input', p_input));
begin
  if intellilearn_academic.actor_role(p_actor, p_session, true) <> 'administrator' then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('create', 'replace', 'retire') or p_request is null
    or p_input -> 'verified' is distinct from 'true'::jsonb or source is null
    or source <> btrim(source) or char_length(source) not between 1 and 200 or source ~ '[[:cntrl:]]'
    or (p_action <> 'create' and (reason is null or reason <> btrim(reason)
      or char_length(reason) not between 1 and 200 or reason ~ '[[:cntrl:]]')) then
    raise check_violation using message = 'invalid_target';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('weak_area_request:' || p_request::text, 0));
  select * into logged from intellilearn_accounts.audit_logs where action = 'weak_area_target_change' and request_id = p_request;
  if found then
    if logged.actor_id <> p_actor or logged.details -> 'fingerprint' is distinct from fingerprint then
      raise check_violation using message = 'request_conflict';
    end if;
    return logged.target_id;
  end if;

  if p_action = 'create' then
    division := (p_input ->> 'divisionId')::uuid;
    subject := (p_input ->> 'subjectId')::uuid;
  else
    select division_id, subject_id into strict division, subject from intellilearn_weak_area.subject_targets
      where id = (p_input ->> 'targetId')::uuid;
  end if;
  if division is null or subject is null then raise check_violation using message = 'invalid_target'; end if;
  perform pg_advisory_xact_lock(hashtextextended('weak_area_offering:' || division::text || ':' || subject::text, 0));
  offering := intellilearn_academic.check_scope(division, subject);

  if p_action <> 'create' then
    select * into strict prior from intellilearn_weak_area.subject_targets where id = (p_input ->> 'targetId')::uuid for update;
    if prior.revision is distinct from (p_input ->> 'expectedRevision')::integer
      or prior.effective_until <= now_at or prior.effective_until = prior.effective_from then
      raise check_violation using message = 'stale_target';
    end if;
  end if;

  if p_action <> 'retire' then
    select * into strict benchmark from public.assessments where id = (p_input ->> 'assessmentId')::uuid for share;
    if (benchmark.division_id, benchmark.subject_id) <> (division, subject)
      or benchmark.voided_at is not null
      or benchmark.revision is distinct from (p_input ->> 'assessmentRevision')::integer
      or benchmark.assessed_on not between offering.starts_on and offering.ends_on
      or exists (select from public.subjects where id = subject and archived_at is not null) then
      raise check_violation using message = 'benchmark_unavailable';
    end if;
    starts_at := coalesce((p_input ->> 'effectiveFrom')::timestamptz, now_at);
    ends_at := (offering.ends_on + 1)::timestamp at time zone 'Asia/Kolkata';
    if not isfinite(starts_at) or starts_at < now_at or starts_at >= ends_at
      or starts_at < (offering.starts_on::timestamp at time zone 'Asia/Kolkata') then
      raise check_violation using message = 'invalid_effective_time';
    end if;
    if (p_input ->> 'targetPercent') is null or (p_input ->> 'targetPercent') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$'
      or (p_input ->> 'targetPercent')::numeric not between 0 and 100
      or (p_input ->> 'targetKind') is null or (p_input ->> 'targetKind') not in ('institutional_threshold', 'learning_target') then
      raise check_violation using message = 'invalid_target';
    end if;
  end if;

  if p_action <> 'create' then
    update intellilearn_weak_area.subject_targets
    set effective_until = greatest(prior.effective_from, least(prior.effective_until, coalesce(starts_at, now_at))),
      revision = revision + 1, updated_at = now_at
    where id = prior.id returning to_jsonb(subject_targets) into prior_after;
  end if;

  if p_action <> 'retire' then
    select coalesce(max(version), 0) + 1 into version_number from intellilearn_weak_area.subject_targets
      where (division_id, subject_id) = (division, subject);
    insert into intellilearn_weak_area.subject_targets(division_id, subject_id, assessment_id, assessment_revision,
      target_percent, target_kind, source_reference, version, effective_from, effective_until, created_by)
    values (division, subject, benchmark.id, benchmark.revision, (p_input ->> 'targetPercent')::numeric,
      p_input ->> 'targetKind', source, version_number, starts_at, ends_at, p_actor)
    returning * into saved;
  end if;
  target_id := coalesce(saved.id, prior.id);
  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action, details)
    values (p_request, p_actor, target_id, 'weak_area_target_change', jsonb_strip_nulls(jsonb_build_object(
      'fingerprint', fingerprint, 'sourceReference', source, 'reason', reason,
      'before', case when prior.id is not null then to_jsonb(prior) end, 'closed', prior_after,
      'newVersion', case when saved.id is not null then to_jsonb(saved) end)));
  return target_id;
end;
$$;

create function public.weak_area_results(
  p_actor uuid, p_session uuid, p_registration uuid default null, p_assignment uuid default null
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select intellilearn_weak_area.read_results(p_actor, p_session, p_registration, p_assignment)
$$;
create function public.weak_area_targets(p_actor uuid, p_session uuid, p_division uuid, p_subject uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select intellilearn_weak_area.read_targets(p_actor, p_session, p_division, p_subject)
$$;
create function public.weak_area_target_change(p_actor uuid, p_session uuid, p_action text, p_request uuid, p_input jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select intellilearn_weak_area.change_target(p_actor, p_session, p_action, p_request, p_input)
$$;

revoke all on all functions in schema intellilearn_weak_area from public, anon, authenticated, service_role;
grant execute on function intellilearn_weak_area.read_results(uuid, uuid, uuid, uuid),
  intellilearn_weak_area.read_targets(uuid, uuid, uuid, uuid),
  intellilearn_weak_area.change_target(uuid, uuid, text, uuid, jsonb) to service_role;
revoke all on function public.weak_area_results(uuid, uuid, uuid, uuid), public.weak_area_targets(uuid, uuid, uuid, uuid),
  public.weak_area_target_change(uuid, uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.weak_area_results(uuid, uuid, uuid, uuid), public.weak_area_targets(uuid, uuid, uuid, uuid),
  public.weak_area_target_change(uuid, uuid, text, uuid, jsonb) to service_role;
