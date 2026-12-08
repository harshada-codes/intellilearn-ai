create schema intellilearn_tutor;
revoke all on schema intellilearn_tutor from public, anon, authenticated, service_role;

create table intellilearn_tutor.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  expires_at timestamptz not null
);
create index ai_conversations_student_idx
  on intellilearn_tutor.ai_conversations (student_id, updated_at desc, id desc);
create index ai_conversations_expiry_idx on intellilearn_tutor.ai_conversations (expires_at);

create table intellilearn_tutor.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references intellilearn_tutor.ai_conversations(id) on delete cascade,
  request_id uuid not null,
  turn integer not null check (turn between 1 and 100),
  role text not null check (role in ('user', 'assistant')),
  status text not null check (status in ('pending', 'completed', 'failed', 'blocked')),
  content text check (char_length(content) <= 12000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  model text,
  model_version text check (char_length(model_version) <= 100),
  context_used text not null check (context_used in ('general', 'subject', 'weak')),
  context_scope text not null check (char_length(context_scope) <= 64),
  error_code text,
  lease_until timestamptz,
  unique (conversation_id, turn, role),
  unique (conversation_id, request_id, role),
  check ((status = 'completed') = (content is not null)),
  check ((status = 'pending') = (lease_until is not null)),
  check ((status in ('failed', 'blocked')) = (error_code is not null)),
  check ((role = 'assistant') = (model is not null)),
  check (role = 'assistant' or (status = 'completed' and char_length(content) between 1 and 4000))
);

-- Keep quota and idempotency receipts independently of chat deletion. They contain no transcript.
create table intellilearn_tutor.request_receipts (
  student_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  operation text not null check (operation in ('create', 'begin')),
  conversation_id uuid not null,
  digest text not null check (length(digest) = 64),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  lease_until timestamptz,
  primary key (student_id, request_id)
);
create index tutor_receipts_quota_idx
  on intellilearn_tutor.request_receipts (student_id, operation, created_at desc);
create index tutor_receipts_expiry_idx on intellilearn_tutor.request_receipts (expires_at);

alter table intellilearn_tutor.ai_conversations enable row level security;
alter table intellilearn_tutor.ai_messages enable row level security;
alter table intellilearn_tutor.request_receipts enable row level security;
revoke all on all tables in schema intellilearn_tutor from public, anon, authenticated, service_role;

create policy tutor_conversations_owner on intellilearn_tutor.ai_conversations
  for select to authenticated using (
    student_id = (select auth.uid()) and expires_at > statement_timestamp()
    and (select intellilearn_private.current_active_role()) = 'student'
  );
create policy tutor_messages_owner on intellilearn_tutor.ai_messages
  for select to authenticated using (
    exists (select from intellilearn_tutor.ai_conversations c where c.id = conversation_id
      and c.student_id = (select auth.uid()) and c.expires_at > statement_timestamp())
    and (select intellilearn_private.current_active_role()) = 'student'
  );

create function intellilearn_tutor.conversation_json(c intellilearn_tutor.ai_conversations)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'title', c.title, 'createdAt', c.created_at,
    'updatedAt', c.updated_at, 'expiresAt', c.expires_at);
$$;

create function intellilearn_tutor.message_json(m intellilearn_tutor.ai_messages)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'requestId', m.request_id, 'turn', m.turn,
    'role', m.role, 'content', m.content, 'contextUsed', m.context_used,
    'status', case when m.status = 'pending' and m.lease_until <= statement_timestamp()
      then 'failed' else m.status end,
    'errorCode', case when m.status = 'pending' and m.lease_until <= statement_timestamp()
      then 'provider_timeout' else m.error_code end,
    'createdAt', m.created_at, 'model', m.model, 'modelVersion', m.model_version);
$$;

create function intellilearn_tutor.turn_json(p_conversation uuid, p_request uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'userMessage', intellilearn_tutor.message_json(u),
    'assistantMessage', intellilearn_tutor.message_json(a),
    'contextUsed', a.context_used
  ) from intellilearn_tutor.ai_messages u join intellilearn_tutor.ai_messages a
    using (conversation_id, request_id)
  where u.conversation_id = p_conversation and u.request_id = p_request
    and u.role = 'user' and a.role = 'assistant';
$$;

create function intellilearn_tutor.operate(
  p_actor uuid, p_session uuid, p_operation text, p_conversation uuid, p_input jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  now_at timestamptz := statement_timestamp();
  conversation intellilearn_tutor.ai_conversations;
  receipt intellilearn_tutor.request_receipts;
  request_key uuid := (p_input ->> 'requestId')::uuid;
  digest text := p_input ->> 'digest';
  read_only boolean := p_operation in ('list', 'history', 'replay', 'context', 'private_identifiers');
  cursor_id uuid := (p_input ->> 'cursorId')::uuid;
  cursor_time timestamptz := (p_input ->> 'cursorTime')::timestamptz;
  before_turn int := (p_input ->> 'beforeTurn')::int;
  next_turn int;
  recent jsonb;
  lease timestamptz;
  output jsonb;
  per_minute int := (p_input ->> 'perMinute')::int;
  per_day int := (p_input ->> 'perDay')::int;
begin
  if intellilearn_academic.actor_role(p_actor, p_session, not read_only) is distinct from 'student' then
    raise insufficient_privilege;
  end if;
  if not read_only then
    -- Serialize this Student's reservations across conversations. Hold the lock only for this transaction.
    perform pg_advisory_xact_lock(hashtextextended('intellilearn_tutor:' || p_actor::text, 0));
    now_at := clock_timestamp();
  end if;

  if p_operation = 'context' then
    select coalesce(jsonb_agg(jsonb_build_object('registrationId', es.id, 'subject', s.name, 'semester', sem.number)
        order by s.code, es.id), '[]'::jsonb) into output
    from public.student_profiles sp
    join public.student_enrollments e on e.student_id = sp.id
    join public.enrollment_subjects es on es.enrollment_id = e.id
    join public.subjects s on s.id = es.subject_id
    join public.divisions d on d.id = e.division_id
    join public.semesters sem on sem.id = d.semester_id
    join public.academic_years y on y.id = d.academic_year_id
    where sp.user_id = p_actor and e.voided_at is null and es.voided_at is null
      and s.archived_at is null
      and intellilearn_academic.today() >= greatest(e.starts_on, y.starts_on)
      and intellilearn_academic.today() < e.ends_before
      and intellilearn_academic.today() <= y.ends_on;
    return output;
  end if;
  if p_operation = 'private_identifiers' then
    select coalesce(jsonb_agg(distinct value), '[]'::jsonb) into output
    from (
      select p.full_name as value from public.profiles p where p.id = p_actor
      union all select u.email from auth.users u where u.id = p_actor
      union all select sp.enrollment_number from public.student_profiles sp where sp.user_id = p_actor
      union all select e.roll_number from public.student_enrollments e
        join public.student_profiles sp on sp.id = e.student_id where sp.user_id = p_actor
    ) identifiers where value is not null;
    return output;
  end if;

  if p_operation = 'list' then
    select coalesce(jsonb_agg(intellilearn_tutor.conversation_json(c) order by c.updated_at desc, c.id desc), '[]'::jsonb)
      into output from (
        select * from intellilearn_tutor.ai_conversations c
        where c.student_id = p_actor and c.expires_at > now_at
          and (cursor_time is null or (c.updated_at, c.id) < (cursor_time, cursor_id))
        order by c.updated_at desc, c.id desc limit 21
      ) c;
    return output;
  end if;

  if p_operation in ('create', 'replay', 'begin') then
    if request_key is null or digest is null or digest !~ '^[0-9a-f]{64}$' then
      raise exception using errcode = '22023', message = 'invalid_request';
    end if;
    select * into receipt from intellilearn_tutor.request_receipts r
      where r.student_id = p_actor and r.request_id = request_key;
    if found then
      if receipt.operation <> (case when p_operation = 'create' then 'create' else 'begin' end)
        or receipt.digest <> digest
        or (p_operation <> 'create' and receipt.conversation_id <> p_conversation) then
        raise exception using errcode = '23514', message = 'request_conflict';
      end if;
      p_conversation := receipt.conversation_id;
    elsif p_operation = 'create' then
      if (select count(*) from intellilearn_tutor.ai_conversations c
          where c.student_id = p_actor and c.expires_at > now_at) >= 30 then
        raise exception using errcode = '23514', message = 'conversation_limit';
      end if;
      insert into intellilearn_tutor.ai_conversations
        (student_id, title, created_at, updated_at, expires_at)
      values (p_actor, p_input ->> 'title', now_at, now_at, now_at + interval '90 days')
      returning * into conversation;
      insert into intellilearn_tutor.request_receipts
        (student_id, request_id, operation, conversation_id, digest, created_at, expires_at)
      values (p_actor, request_key, 'create', conversation.id, digest, now_at, now_at + interval '91 days');
      return jsonb_build_object('created', true, 'conversation', intellilearn_tutor.conversation_json(conversation));
    end if;
  end if;

  select * into conversation from intellilearn_tutor.ai_conversations c
    where c.id = p_conversation and c.student_id = p_actor and c.expires_at > now_at;
  if not found then raise no_data_found; end if;

  case p_operation
    when 'create' then
      return jsonb_build_object('created', false, 'conversation', intellilearn_tutor.conversation_json(conversation));
    when 'history' then
      select coalesce(jsonb_agg(intellilearn_tutor.message_json(m) order by m.turn, m.role desc), '[]'::jsonb)
      into recent from (
        select * from intellilearn_tutor.ai_messages m
        where m.conversation_id = conversation.id and (before_turn is null or m.turn < before_turn)
        order by m.turn desc, m.role limit 22
      ) m;
      return jsonb_build_object('conversation', intellilearn_tutor.conversation_json(conversation), 'messages', recent);
    when 'rename' then
      update intellilearn_tutor.ai_conversations c set title = p_input ->> 'title'
        where c.id = conversation.id returning * into conversation;
      return intellilearn_tutor.conversation_json(conversation);
    when 'delete' then
      delete from intellilearn_tutor.ai_conversations c where c.id = conversation.id;
      return 'true'::jsonb;
    when 'replay' then
      return coalesce(intellilearn_tutor.turn_json(conversation.id, request_key), 'null'::jsonb);
    when 'begin' then
      if receipt.request_id is not null then
        return jsonb_build_object('started', false, 'turn', intellilearn_tutor.turn_json(conversation.id, request_key));
      end if;
      if exists (select from intellilearn_tutor.request_receipts r
        where r.student_id = p_actor and r.operation = 'begin' and r.lease_until > now_at) then
        raise exception using errcode = '23514', message = 'generation_pending';
      end if;
      if per_minute is null or per_minute not between 1 and 20 or per_day is null or per_day not between 1 and 200
        or coalesce((p_input ->> 'leaseSeconds')::int, 0) not between 10 and 180 then
        raise exception using errcode = '22023', message = 'invalid_budget';
      end if;
      if (select count(*) from intellilearn_tutor.request_receipts r
          where r.student_id = p_actor and r.operation = 'begin' and r.created_at > now_at - interval '1 day') >= per_day
        or (select count(*) from intellilearn_tutor.request_receipts r
          where r.student_id = p_actor and r.operation = 'begin' and r.created_at > now_at - interval '1 minute') >= per_minute then
        raise exception using errcode = 'P0001', message = 'tutor_rate_limit';
      end if;
      select coalesce(max(m.turn), 0) + 1 into next_turn from intellilearn_tutor.ai_messages m
        where m.conversation_id = conversation.id;
      if next_turn > 100 then raise exception using errcode = '23514', message = 'turn_limit'; end if;
      select coalesce(jsonb_agg(jsonb_build_object('question', h.question, 'answer', h.answer) order by h.turn), '[]'::jsonb)
      into recent from (
        select u.turn, u.content as question, a.content as answer
        from intellilearn_tutor.ai_messages u join intellilearn_tutor.ai_messages a using (conversation_id, turn)
        where u.conversation_id = conversation.id and u.role = 'user' and a.role = 'assistant'
          and a.status = 'completed' and a.context_scope = (p_input ->> 'contextScope')
        order by u.turn desc limit 5
      ) h;
      lease := now_at + make_interval(secs => (p_input ->> 'leaseSeconds')::int);
      insert into intellilearn_tutor.request_receipts
        (student_id, request_id, operation, conversation_id, digest, created_at, expires_at, lease_until)
      values (p_actor, request_key, 'begin', conversation.id, digest, now_at, now_at + interval '91 days', lease);
      insert into intellilearn_tutor.ai_messages
        (conversation_id, request_id, turn, role, status, content, created_at, updated_at, model, context_used, context_scope, lease_until)
      values
        (conversation.id, request_key, next_turn, 'user', 'completed', p_input ->> 'text',
          now_at, now_at, null, p_input ->> 'contextUsed', p_input ->> 'contextScope', null),
        (conversation.id, request_key, next_turn, 'assistant', 'pending', null,
          now_at, now_at, p_input ->> 'model', p_input ->> 'contextUsed', p_input ->> 'contextScope', lease);
      update intellilearn_tutor.ai_conversations c set updated_at = now_at, expires_at = now_at + interval '90 days'
        where c.id = conversation.id;
      return jsonb_build_object('started', true, 'history', recent);
    when 'finish' then
      update intellilearn_tutor.ai_messages m set status = p_input ->> 'status', content = p_input ->> 'content',
        model_version = p_input ->> 'modelVersion', error_code = p_input ->> 'errorCode',
        updated_at = now_at, lease_until = null
      where m.conversation_id = conversation.id and m.request_id = request_key
        and m.role = 'assistant' and m.status = 'pending' and m.lease_until > now_at
        and (p_input ->> 'status') in ('completed', 'failed', 'blocked');
      if not found then raise exception using errcode = '23514', message = 'generation_expired'; end if;
      update intellilearn_tutor.request_receipts r set lease_until = null
        where r.student_id = p_actor and r.request_id = request_key;
      return intellilearn_tutor.turn_json(conversation.id, request_key);
    else
      raise exception using errcode = '22023', message = 'invalid_operation';
  end case;
end;
$$;

create function public.ai_tutor_operation(
  p_actor uuid, p_session uuid, p_operation text, p_conversation uuid, p_input jsonb
)
returns jsonb language sql set search_path = '' as $$
  select intellilearn_tutor.operate(p_actor, p_session, p_operation, p_conversation, p_input);
$$;

create function intellilearn_tutor.purge_expired()
returns void language sql set search_path = '' as $$
  delete from intellilearn_tutor.ai_conversations where expires_at <= statement_timestamp();
  delete from intellilearn_tutor.request_receipts r where r.expires_at <= statement_timestamp()
    and not exists (select from intellilearn_tutor.ai_conversations c where c.id = r.conversation_id);
$$;

revoke all on all functions in schema intellilearn_tutor from public, anon, authenticated, service_role;
grant usage on schema intellilearn_tutor to service_role;
grant execute on function intellilearn_tutor.operate(uuid, uuid, text, uuid, jsonb) to service_role;
revoke all on function public.ai_tutor_operation(uuid, uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.ai_tutor_operation(uuid, uuid, text, uuid, jsonb) to service_role;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('intellilearn-tutor-retention', '17 2 * * *',
  'select intellilearn_tutor.purge_expired()');

