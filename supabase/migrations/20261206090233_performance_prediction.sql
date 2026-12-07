-- FR-05 stores only authorized forecasts and their provenance. There is no seed model.
create schema intellilearn_prediction;
revoke all on schema intellilearn_prediction from public, anon, authenticated, service_role;
grant usage on schema intellilearn_prediction to service_role;

create table intellilearn_prediction.prediction_windows (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  regime text not null check (regime ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
  cutoff timestamptz not null,
  closes_at timestamptz not null,
  assessment_map jsonb not null check (jsonb_typeof(assessment_map) = 'object'),
  policy jsonb not null check (jsonb_typeof(policy) = 'object'),
  source_reference text not null check (char_length(source_reference) between 1 and 200),
  created_at timestamptz not null default statement_timestamp(),
  retired_at timestamptz,
  check (isfinite(cutoff) and isfinite(closes_at) and cutoff < closes_at)
);
create unique index prediction_windows_current_idx on intellilearn_prediction.prediction_windows(division_id, subject_id) where retired_at is null;
create index prediction_windows_division_idx on intellilearn_prediction.prediction_windows(division_id);
create index prediction_windows_subject_idx on intellilearn_prediction.prediction_windows(subject_id);

create table intellilearn_prediction.ml_model_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique check (version ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  regime text not null check (regime ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
  feature_schema integer not null check (feature_schema = 1),
  manifest_sha256 text not null check (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  manifest jsonb not null check (jsonb_typeof(manifest) = 'object'),
  dataset_kind text not null check (dataset_kind in ('institutional', 'public_research', 'software_test')),
  state text not null default 'staged' check (state in ('staged', 'active', 'retired')),
  staged_at timestamptz not null default statement_timestamp(),
  check (state <> 'active' or dataset_kind = 'institutional')
);
create unique index ml_model_versions_active_idx on intellilearn_prediction.ml_model_versions(subject_id, regime) where state = 'active';
create index ml_model_versions_subject_idx on intellilearn_prediction.ml_model_versions(subject_id);

create table intellilearn_prediction.performance_predictions (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.enrollment_subjects(id) on delete restrict,
  window_id uuid not null references intellilearn_prediction.prediction_windows(id) on delete restrict,
  model_id uuid not null references intellilearn_prediction.ml_model_versions(id) on delete restrict,
  request_id uuid not null,
  cutoff timestamptz not null,
  feature_schema integer not null check (feature_schema = 1),
  status text not null default 'available' check (status = 'available'),
  estimate numeric not null check (estimate between 0 and 100),
  factors jsonb not null check (jsonb_typeof(factors) = 'object'),
  input_digest text not null check (input_digest ~ '^[a-f0-9]{64}$'),
  input_revisions jsonb not null check (jsonb_typeof(input_revisions) = 'object'),
  created_at timestamptz not null default statement_timestamp(),
  unique (registration_id, request_id)
);
create index performance_predictions_history_idx on intellilearn_prediction.performance_predictions(registration_id, created_at desc, id);
create index performance_predictions_window_idx on intellilearn_prediction.performance_predictions(window_id);
create index performance_predictions_model_idx on intellilearn_prediction.performance_predictions(model_id);

alter table intellilearn_prediction.prediction_windows enable row level security;
alter table intellilearn_prediction.ml_model_versions enable row level security;
alter table intellilearn_prediction.performance_predictions enable row level security;
revoke all on all tables in schema intellilearn_prediction from public, anon, authenticated, service_role;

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
    'prediction_window', 'prediction_window_retire', 'prediction_stage', 'prediction_activate', 'prediction_retire'
  ));

create index prediction_source_revision_idx on intellilearn_accounts.audit_logs(target_id, occurred_at)
  where action in ('academic_assessment_correct', 'academic_assessment_void', 'academic_mark_correct', 'academic_mark_void', 'academic_attendance_correct',
                   'academic_attendance_void', 'academic_result_correct', 'academic_result_void');

create function intellilearn_prediction.inputs(p_registration uuid, p_window uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  w intellilearn_prediction.prediction_windows%rowtype;
  placement public.student_enrollments%rowtype;
  cutoff_day date;
  model intellilearn_prediction.ml_model_versions%rowtype;
  mark_inputs jsonb;
  mark_refs jsonb;
  scored integer;
  attendance_inputs jsonb := '[]';
  attendance_refs jsonb := '[]';
  prior_input jsonb;
  prior_ref jsonb;
  prior_enrollment uuid;
  prior_result public.enrollment_results%rowtype;
  prior_scale numeric;
  stale boolean;
  incompatible boolean;
  refs jsonb;
  slots jsonb;
  result_status text;
begin
  select * into strict w from intellilearn_prediction.prediction_windows where id = p_window;
  select e.* into strict placement from public.student_enrollments e
    join public.enrollment_subjects es on es.enrollment_id = e.id where es.id = p_registration;
  cutoff_day := timezone('Asia/Kolkata', w.cutoff)::date;
  prior_scale := (w.policy ->> 'priorSgpaScale')::numeric;

  select coalesce(jsonb_agg(jsonb_build_object(
           'slot', w.assessment_map -> a.assessment_key ->> 'slot', 'kind', w.assessment_map -> a.assessment_key ->> 'kind',
           'observedOn', a.assessed_on, 'releasedAt', m.released_at, 'observation', coalesce(m.observation, 'missing'),
           'obtained', m.obtained_marks, 'maximum', a.maximum_marks) order by a.id), '[]'),
         coalesce(jsonb_agg(jsonb_build_array(a.id, a.revision, m.id, m.revision) order by a.id), '[]'),
         count(*) filter (where m.observation = 'scored')
    into mark_inputs, mark_refs, scored
    from public.assessments a left join public.academic_records m on m.assessment_id = a.id
      and m.enrollment_subject_id = p_registration and m.voided_at is null and m.released_at <= w.cutoff
    where a.division_id = w.division_id and a.subject_id = w.subject_id and w.assessment_map ? a.assessment_key
      and a.voided_at is null and a.updated_at <= w.cutoff and a.assessed_on <= cutoff_day
      and a.assessed_on >= placement.starts_on and a.assessed_on < placement.ends_before;

  if (w.policy ->> 'useAttendance')::boolean then
    select coalesce(jsonb_agg(jsonb_build_object('observedOn', a.attended_on, 'releasedAt', a.released_at,
             'attended', a.attended_sessions, 'expected', a.total_sessions) order by a.id), '[]'),
           coalesce(jsonb_agg(jsonb_build_array(a.id, a.revision) order by a.id), '[]')
      into attendance_inputs, attendance_refs from public.attendance_records a
      where a.enrollment_subject_id = p_registration and a.voided_at is null and a.released_at <= w.cutoff
        and a.attended_on >= placement.starts_on and a.attended_on < placement.ends_before and a.attended_on <= cutoff_day;
  end if;

  if prior_scale is not null then
    select e.id into prior_enrollment from public.student_enrollments e
      join public.divisions d on d.id = e.division_id join public.divisions current_division on current_division.id = w.division_id
      where e.student_id = placement.student_id and e.voided_at is null and e.end_reason = 'completed'
        and d.branch_id = current_division.branch_id and e.ends_before <= placement.starts_on
      order by e.ends_before desc, e.id limit 1;
    select * into prior_result from public.enrollment_results
      where enrollment_id = prior_enrollment and voided_at is null and released_at <= w.cutoff
        and published_on <= cutoff_day and sgpa_scale_max = prior_scale;
    if found then
      prior_input := jsonb_build_object('issuedOn', prior_result.published_on, 'releasedAt', prior_result.released_at,
        'grade', prior_result.sgpa, 'scale', prior_result.sgpa_scale_max);
      prior_ref := jsonb_build_array(prior_result.id, prior_result.revision);
    end if;
  end if;

  -- A previously visible observation withdrawn after cutoff cannot be treated as a missing value.
  select exists (
    select from public.academic_records m join public.assessments a on a.id = m.assessment_id
      join intellilearn_accounts.audit_logs l on l.target_id = m.id
      where m.enrollment_subject_id = p_registration and w.assessment_map ? a.assessment_key
        and a.assessed_on >= placement.starts_on and a.assessed_on <= cutoff_day
        and l.action in ('academic_mark_correct', 'academic_mark_void') and l.occurred_at > w.cutoff
        and (l.details -> 'before' ->> 'released_at')::timestamptz <= w.cutoff
    union all
    select from public.attendance_records a join intellilearn_accounts.audit_logs l on l.target_id = a.id
      where (w.policy ->> 'useAttendance')::boolean and a.enrollment_subject_id = p_registration
        and a.attended_on >= placement.starts_on and a.attended_on <= cutoff_day
        and l.action in ('academic_attendance_correct', 'academic_attendance_void') and l.occurred_at > w.cutoff
        and (l.details -> 'before' ->> 'released_at')::timestamptz <= w.cutoff
    union all
    select from public.enrollment_results r join intellilearn_accounts.audit_logs l on l.target_id = r.id
      where r.enrollment_id = prior_enrollment and l.action in ('academic_result_correct', 'academic_result_void')
        and l.occurred_at > w.cutoff and (l.details -> 'before' ->> 'released_at')::timestamptz <= w.cutoff
        and (l.details -> 'before' ->> 'sgpa_scale_max')::numeric = prior_scale
    union all
    select from public.assessments a join intellilearn_accounts.audit_logs l on l.target_id = a.id
      where a.division_id = w.division_id and a.subject_id = w.subject_id
        and w.assessment_map ? (l.details -> 'before' ->> 'assessment_key')
        and l.action in ('academic_assessment_correct', 'academic_assessment_void') and l.occurred_at > w.cutoff
        and (l.details -> 'before' ->> 'updated_at')::timestamptz <= w.cutoff
        and (l.details -> 'before' ->> 'assessed_on')::date between placement.starts_on and cutoff_day
  ) into stale;

  select exists (select from public.assessments a where a.division_id = w.division_id and a.subject_id = w.subject_id
    and w.assessment_map ? a.assessment_key and a.voided_at is null and a.updated_at <= w.cutoff
    and a.assessed_on between placement.starts_on and cutoff_day
    and a.assessment_type is distinct from w.assessment_map -> a.assessment_key ->> 'sourceType')
    or exists (select from public.attendance_records a where (w.policy ->> 'useAttendance')::boolean
      and a.enrollment_subject_id = p_registration and a.voided_at is null and a.released_at <= w.cutoff
      and a.attended_on between placement.starts_on and cutoff_day and a.total_sessions > 1000) into incompatible;

  select jsonb_object_agg(value ->> 'slot', value ->> 'kind') into slots from jsonb_each(w.assessment_map);
  select * into model from intellilearn_prediction.ml_model_versions
    where subject_id = w.subject_id and regime = w.regime and state = 'active'
      and manifest -> 'slots' = slots and manifest -> 'policy' = w.policy;
  refs := jsonb_build_object('window', p_window, 'marks', mark_refs, 'attendance', attendance_refs, 'prior', prior_ref);
  result_status := case
    when statement_timestamp() < w.cutoff then 'window_not_open'
    when stale then 'snapshot_changed'
    when statement_timestamp() >= w.closes_at or intellilearn_academic.today() >= placement.ends_before then 'window_closed'
    when incompatible or cutoff_day < placement.starts_on or cutoff_day >= placement.ends_before then 'incompatible_inputs'
    when scored < (w.policy ->> 'minimumScored')::integer then 'insufficient_data'
    when jsonb_array_length(attendance_inputs) > 256 then 'incompatible_inputs'
    when model.id is null then 'model_unavailable'
    else 'ready' end;

  return jsonb_build_object('status', result_status, 'stale', stale, 'incompatible', incompatible, 'modelAvailable', model.id is not null,
    'cutoff', w.cutoff, 'window', p_window,
    'modelId', model.id, 'modelVersion', model.version, 'manifestSha256', model.manifest_sha256, 'scope', model.manifest -> 'scope',
    'inputDigest', encode(sha256(convert_to(refs::text, 'UTF8')), 'hex'), 'inputRevisions', refs,
    'observations', jsonb_build_object('cutoff', w.cutoff, 'marks', mark_inputs, 'attendance', attendance_inputs, 'prior', prior_input));
end;
$$;

create function intellilearn_prediction.student(p_actor uuid, p_session uuid, p_registration uuid, p_prepare boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  registration public.enrollment_subjects%rowtype;
  current_window uuid;
  snapshot jsonb;
  rows jsonb;
begin
  if intellilearn_academic.actor_role(p_actor, p_session, false) <> 'student' then raise insufficient_privilege; end if;
  if p_registration is null then
    select coalesce(jsonb_agg(to_jsonb(r)), '[]') into rows from (
      select es.id, s.code, s.name from public.enrollment_subjects es
      join public.student_enrollments e on e.id = es.enrollment_id
      join public.student_profiles sp on sp.id = e.student_id join public.subjects s on s.id = es.subject_id
      where sp.user_id = p_actor and e.voided_at is null and es.voided_at is null
        and ((intellilearn_academic.today() >= e.starts_on and intellilearn_academic.today() < e.ends_before)
          or exists (select from intellilearn_prediction.performance_predictions pp where pp.registration_id = es.id))
      order by e.starts_on desc, s.code, es.id limit 100
    ) r;
    return rows;
  end if;

  select es.* into strict registration from public.enrollment_subjects es
    join public.student_enrollments e on es.enrollment_id = e.id join public.student_profiles sp on sp.id = e.student_id
    where sp.user_id = p_actor and es.id = p_registration and es.voided_at is null and e.voided_at is null;
  select w.id into current_window from intellilearn_prediction.prediction_windows w
    join public.student_enrollments e on e.division_id = w.division_id
    join public.subjects s on s.id = w.subject_id
    where e.id = registration.enrollment_id and w.subject_id = registration.subject_id and w.retired_at is null
      and s.archived_at is null;
  snapshot := case when current_window is null then jsonb_build_object('status', 'model_unavailable')
    else intellilearn_prediction.inputs(p_registration, current_window) end;
  if p_prepare then return snapshot; end if;
  select coalesce(jsonb_agg(to_jsonb(history) order by history.created_at desc, history.id), '[]') into rows from (
    select pp.id, pp.created_at, pp.cutoff, mv.version,
      case when pp.input_digest = snapshot ->> 'inputDigest' and snapshot ->> 'stale' = 'false'
        and snapshot ->> 'incompatible' = 'false' then pp.estimate end as estimate,
      case when pp.input_digest = snapshot ->> 'inputDigest' and snapshot ->> 'stale' = 'false'
        and snapshot ->> 'incompatible' = 'false' then pp.factors end as factors
    from intellilearn_prediction.performance_predictions pp join intellilearn_prediction.ml_model_versions mv on mv.id = pp.model_id
    where pp.registration_id = p_registration order by pp.created_at desc, pp.id limit 20
  ) history;
  return jsonb_build_object('status', snapshot -> 'status', 'cutoff', snapshot -> 'cutoff',
    'modelAvailable', coalesce(snapshot -> 'modelAvailable', 'false'::jsonb), 'history', rows);
end;
$$;

create function intellilearn_prediction.save(p_actor uuid, p_session uuid, p_registration uuid, p_request uuid,
  p_window uuid, p_model uuid, p_digest text, p_estimate numeric, p_factors jsonb)
returns uuid language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  snapshot jsonb;
  result intellilearn_prediction.performance_predictions%rowtype;
begin
  if intellilearn_academic.actor_role(p_actor, p_session, true) <> 'student' then raise insufficient_privilege; end if;
  if p_request is null or p_registration is null or p_window is null or p_model is null or p_digest is null
     or p_estimate is null or p_estimate not between 0 and 100 or jsonb_typeof(p_factors) is distinct from 'object'
     or octet_length(p_factors::text) > 1024 then raise check_violation using message = 'invalid_input'; end if;

  -- Serialize with the existing academic writer's enrollment locks and with window/model changes.
  perform e.id from public.student_enrollments e join public.enrollment_subjects es on es.enrollment_id = e.id
    join public.student_profiles sp on sp.id = e.student_id
    where es.id = p_registration and sp.user_id = p_actor for update of e, es;
  if not found then raise no_data_found; end if;
  perform 1 from intellilearn_prediction.prediction_windows where id = p_window for share;
  perform 1 from intellilearn_prediction.ml_model_versions where id = p_model for share;
  perform 1 from public.academic_records where enrollment_subject_id = p_registration for share;
  perform 1 from public.attendance_records where enrollment_subject_id = p_registration for share;
  perform r.id from public.enrollment_results r join public.student_enrollments e on e.id = r.enrollment_id
    join public.student_profiles sp on sp.id = e.student_id where sp.user_id = p_actor for share of r;
  snapshot := intellilearn_prediction.student(p_actor, p_session, p_registration, true);
  if snapshot ->> 'status' is distinct from 'ready' or snapshot ->> 'window' is distinct from p_window::text
    or snapshot ->> 'modelId' is distinct from p_model::text or snapshot ->> 'inputDigest' is distinct from p_digest then
    raise check_violation using message = 'snapshot_changed';
  end if;
  select * into result from intellilearn_prediction.performance_predictions
    where registration_id = p_registration and request_id = p_request;
  if found then
    if (result.window_id, result.model_id, result.input_digest) is distinct from (p_window, p_model, p_digest) then
      raise check_violation using message = 'request_conflict';
    end if;
    return result.id;
  end if;
  insert into intellilearn_prediction.performance_predictions(registration_id, window_id, model_id, request_id,
      cutoff, feature_schema, estimate, factors, input_digest, input_revisions)
    values (p_registration, p_window, p_model, p_request, (snapshot ->> 'cutoff')::timestamptz,
      1, p_estimate, p_factors, p_digest, snapshot -> 'inputRevisions') returning * into result;
  return result.id;
end;
$$;

create function intellilearn_prediction.admin(p_actor uuid, p_session uuid, p_action text, p_input jsonb, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  model intellilearn_prediction.ml_model_versions%rowtype;
  existing intellilearn_accounts.audit_logs%rowtype;
  manifest jsonb := p_input -> 'manifest';
  scope jsonb := manifest -> 'scope';
  assignment_map jsonb := p_input -> 'assessmentMap';
  policy jsonb := p_input -> 'policy';
  reference text := p_input ->> 'reference';
  subject uuid;
  target uuid;
  caller_action text;
  fingerprint text;
  previous_model uuid;
  previous_window uuid;
  cutoff_time timestamptz;
  close_time timestamptz;
  audit_detail jsonb;
begin
  if intellilearn_academic.actor_role(p_actor, p_session, p_action <> 'list') <> 'administrator' then
    raise insufficient_privilege;
  end if;
  if p_action = 'list' then
    return jsonb_build_object(
      'models', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select m.version, m.regime, m.state, m.dataset_kind, m.staged_at, s.code, s.name,
          m.manifest -> 'evaluation' as evaluation, m.manifest -> 'dataset' ->> 'source' as source,
          m.manifest ->> 'algorithm' as algorithm
        from intellilearn_prediction.ml_model_versions m join public.subjects s on s.id = m.subject_id
        order by m.staged_at desc, m.version limit 100
      ) r), '[]'),
      'windows', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select w.id, w.regime, w.cutoff, w.closes_at, s.code, d.label, ay.name as session
        from intellilearn_prediction.prediction_windows w join public.subjects s on s.id = w.subject_id
        join public.divisions d on d.id = w.division_id join public.academic_years ay on ay.id = d.academic_year_id
        where w.retired_at is null order by w.cutoff desc, w.id limit 100
      ) r), '[]'),
      'divisions', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select d.id, d.branch_id, d.semester_id, d.label, ay.name, b.code as branch, sm.number as semester
        from public.divisions d join public.academic_years ay on ay.id = d.academic_year_id
        join public.branches b on b.id = d.branch_id join public.semesters sm on sm.id = d.semester_id
        where ay.ends_on >= intellilearn_academic.today() order by ay.starts_on desc, b.code, sm.number, d.label limit 200
      ) r), '[]'),
      'subjects', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select s.id, s.branch_id, s.semester_id, s.code, s.name from public.subjects s
        where s.archived_at is null order by s.code, s.id limit 500
      ) r), '[]'));
  end if;

  if p_action is null or p_action not in ('window', 'window_retire', 'stage', 'activate', 'retire') then raise insufficient_privilege; end if;
  if p_request is null or reference is null or char_length(reference) not between 1 and 200
    or reference <> btrim(reference) or reference ~ '[[:cntrl:]]' then raise check_violation using message = 'invalid_input'; end if;
  caller_action := 'prediction_' || p_action;
  fingerprint := encode(sha256(convert_to(p_input::text, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(caller_action || p_request::text, 0));
  select * into existing from intellilearn_accounts.audit_logs where action = caller_action and request_id = p_request;
  if found then
    if existing.actor_id <> p_actor or existing.details ->> 'fingerprint' is distinct from fingerprint then
      raise check_violation using message = 'request_conflict';
    end if;
    return jsonb_build_object('id', existing.target_id);
  end if;

  if p_action = 'window' then
    cutoff_time := (p_input ->> 'cutoff')::timestamptz;
    close_time := (p_input ->> 'closesAt')::timestamptz;
    subject := (p_input ->> 'subjectId')::uuid;
    if cutoff_time is null or close_time is null or cutoff_time <= statement_timestamp() or cutoff_time >= close_time
      or jsonb_typeof(assignment_map) is distinct from 'object' or jsonb_typeof(policy) is distinct from 'object'
      or (policy ->> 'minimumScored')::integer not between 1 and 64
      or jsonb_typeof(policy -> 'minimumScored') is distinct from 'number'
      or jsonb_typeof(policy -> 'useAttendance') is distinct from 'boolean'
      or coalesce(jsonb_typeof(policy -> 'priorSgpaScale'), '') not in ('null', 'number')
      or (policy ->> 'priorSgpaScale')::numeric not between 0.000001 and 10000
      or (select count(*) from jsonb_each(assignment_map)) not between 1 and 64
      or (select count(*) from jsonb_each(assignment_map)) < (policy ->> 'minimumScored')::integer
      or (select count(distinct value ->> 'slot') from jsonb_each(assignment_map)) <> (select count(*) from jsonb_each(assignment_map))
      or exists (select from jsonb_each(assignment_map) m where char_length(m.key) not between 1 and 200
        or m.key <> btrim(m.key) or m.key ~ '[[:cntrl:]]' or coalesce(m.value ->> 'slot', '') !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'
        or coalesce(m.value ->> 'kind', '') !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'
        or coalesce(char_length(m.value ->> 'sourceType'), 0) not between 1 and 200
        or (m.value ->> 'sourceType') <> btrim(m.value ->> 'sourceType') or (m.value ->> 'sourceType') ~ '[[:cntrl:]]') then
      raise check_violation using message = 'invalid_input';
    end if;
    perform intellilearn_academic.check_scope((p_input ->> 'divisionId')::uuid, subject);
    perform 1 from public.divisions d join public.academic_years ay on ay.id = d.academic_year_id
      join public.subjects s on s.id = subject and s.archived_at is null
      where d.id = (p_input ->> 'divisionId')::uuid
        and timezone('Asia/Kolkata', cutoff_time)::date >= ay.starts_on
        and timezone('Asia/Kolkata', close_time)::date <= ay.ends_on for share of ay, s;
    if not found then raise check_violation using message = 'invalid_window'; end if;
    update intellilearn_prediction.prediction_windows set retired_at = statement_timestamp()
      where division_id = (p_input ->> 'divisionId')::uuid and subject_id = subject and retired_at is null
      returning id into previous_window;
    insert into intellilearn_prediction.prediction_windows(division_id, subject_id, regime, cutoff, closes_at,
      assessment_map, policy, source_reference)
      values ((p_input ->> 'divisionId')::uuid, subject, p_input ->> 'regime', cutoff_time, close_time,
        assignment_map, policy, reference) returning id into target;
  elsif p_action = 'window_retire' then
    update intellilearn_prediction.prediction_windows set retired_at = statement_timestamp()
      where id = (p_input ->> 'windowId')::uuid and retired_at is null returning id into target;
    if not found then raise no_data_found; end if;
  elsif p_action = 'stage' then
    select s.id into strict subject from public.subjects s join public.branches b on b.id = s.branch_id
      join public.semesters sm on sm.id = s.semester_id where b.code = scope ->> 'branch'
        and sm.number = (scope ->> 'semester')::integer and s.code = scope ->> 'subject' and s.archived_at is null;
    if manifest ->> 'target' is distinct from 'final_subject_mark' or manifest ->> 'version' is distinct from p_input ->> 'modelVersion'
      or manifest ->> 'featureSchema' is distinct from '1' then raise check_violation using message = 'model_incompatible'; end if;
    insert into intellilearn_prediction.ml_model_versions(version, subject_id, regime, feature_schema,
      manifest_sha256, manifest, dataset_kind)
      values (manifest ->> 'version', subject, scope ->> 'regime', 1, p_input ->> 'manifestSha256',
        manifest, manifest -> 'dataset' ->> 'kind') returning id into target;
  else
    select * into strict model from intellilearn_prediction.ml_model_versions where version = p_input ->> 'modelVersion';
    perform pg_advisory_xact_lock(hashtextextended(model.subject_id::text || '/' || model.regime, 0));
    select * into strict model from intellilearn_prediction.ml_model_versions where id = model.id for update;
    target := model.id;
    if p_action = 'activate' then
      if model.dataset_kind <> 'institutional' or p_input -> 'operationalEligible' is distinct from 'true'::jsonb
        or model.manifest_sha256 is distinct from p_input ->> 'manifestSha256' or model.manifest is distinct from manifest
        or manifest -> 'gates' is null or manifest -> 'gates' = 'null'::jsonb then
        raise check_violation using message = 'model_ineligible';
      end if;
      perform 1 from intellilearn_prediction.prediction_windows pw join public.subjects s on s.id = pw.subject_id
        where pw.subject_id = model.subject_id and pw.regime = model.regime and pw.retired_at is null
          and s.archived_at is null and pw.closes_at > statement_timestamp()
          and pw.policy = manifest -> 'policy' and (select jsonb_object_agg(value ->> 'slot', value ->> 'kind')
            from jsonb_each(pw.assessment_map)) = manifest -> 'slots' limit 1;
      if not found then raise check_violation using message = 'model_incompatible'; end if;
      update intellilearn_prediction.ml_model_versions set state = 'retired'
        where subject_id = model.subject_id and regime = model.regime and state = 'active' and id <> target
        returning id into previous_model;
      update intellilearn_prediction.ml_model_versions set state = 'active' where id = target;
    else
      update intellilearn_prediction.ml_model_versions set state = 'retired' where id = target;
    end if;
  end if;

  audit_detail := jsonb_strip_nulls(jsonb_build_object('reference', reference, 'fingerprint', fingerprint,
    'previousModel', previous_model, 'previousWindow', previous_window));
  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action, details)
    values (p_request, p_actor, target, caller_action, audit_detail);
  return jsonb_build_object('id', target);
end;
$$;

create function public.prediction_student(p_actor uuid, p_session uuid, p_registration uuid default null, p_prepare boolean default false)
returns jsonb language sql set search_path = '' as $$
  select intellilearn_prediction.student(p_actor, p_session, p_registration, p_prepare)
$$;

create function public.prediction_save(p_actor uuid, p_session uuid, p_registration uuid, p_request uuid,
  p_window uuid, p_model uuid, p_digest text, p_estimate numeric, p_factors jsonb)
returns uuid language sql set search_path = '' as $$
  select intellilearn_prediction.save(p_actor, p_session, p_registration, p_request, p_window, p_model, p_digest, p_estimate, p_factors)
$$;

create function public.prediction_admin(p_actor uuid, p_session uuid, p_action text, p_input jsonb, p_request uuid default null)
returns jsonb language sql set search_path = '' as $$
  select intellilearn_prediction.admin(p_actor, p_session, p_action, p_input, p_request)
$$;

revoke all on all functions in schema intellilearn_prediction from public, anon, authenticated, service_role;
revoke all on function public.prediction_student(uuid, uuid, uuid, boolean),
  public.prediction_save(uuid, uuid, uuid, uuid, uuid, uuid, text, numeric, jsonb),
  public.prediction_admin(uuid, uuid, text, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.prediction_student(uuid, uuid, uuid, boolean),
  public.prediction_save(uuid, uuid, uuid, uuid, uuid, uuid, text, numeric, jsonb),
  public.prediction_admin(uuid, uuid, text, jsonb, uuid) to service_role;
grant execute on function intellilearn_prediction.student(uuid, uuid, uuid, boolean),
  intellilearn_prediction.save(uuid, uuid, uuid, uuid, uuid, uuid, text, numeric, jsonb),
  intellilearn_prediction.admin(uuid, uuid, text, jsonb, uuid) to service_role;
