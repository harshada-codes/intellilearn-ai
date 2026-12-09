create table intellilearn_tutor.eligibility (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  granted_at timestamptz not null default statement_timestamp(),
  granted_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null
);
alter table intellilearn_tutor.eligibility enable row level security;
revoke all on table intellilearn_tutor.eligibility from public, anon, authenticated, service_role;

create function intellilearn_tutor.manage_eligibility(
  p_actor uuid, p_session uuid, p_action text, p_targets uuid[], p_confirmed boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  target uuid := p_targets[1];
begin
  if p_action = 'self' then
    if intellilearn_academic.actor_role(p_actor, p_session, false) is distinct from 'student' then
      raise insufficient_privilege;
    end if;
    return to_jsonb(exists (select from intellilearn_tutor.eligibility e
      where e.student_id = p_actor and e.revoked_at is null));
  end if;

  if intellilearn_academic.actor_role(p_actor, p_session, p_action in ('grant','revoke')) is distinct from 'administrator' then
    raise insufficient_privilege;
  end if;
  if p_action = 'list' and cardinality(p_targets) between 0 and 25 then
    return coalesce((select jsonb_agg(e.student_id) from intellilearn_tutor.eligibility e
      where e.student_id = any(p_targets) and e.revoked_at is null), '[]'::jsonb);
  end if;

  if p_action is null or p_action not in ('grant','revoke') or cardinality(p_targets) is distinct from 1
    or target is null or p_confirmed is distinct from true then
    raise exception using errcode = '22023', message = 'invalid_eligibility_change';
  end if;
  if p_action = 'grant' then
    perform 1 from public.profiles p
    join public.user_roles r on r.user_id = p.id
    join auth.users u on u.id = p.id
    where p.id = target and p.account_status = 'active' and r.role_code = 'student'
      and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
    for share of p, r, u;
    if not found then
      raise exception using errcode = '23514', message = 'ineligible_student_account';
    end if;

    insert into intellilearn_tutor.eligibility as e (student_id, granted_by)
      values (target, p_actor)
      on conflict (student_id) do update
      set granted_at = statement_timestamp(), granted_by = p_actor, revoked_at = null, revoked_by = null
      where e.revoked_at is not null;
  else
    update intellilearn_tutor.eligibility e
      set revoked_at = statement_timestamp(), revoked_by = p_actor
      where e.student_id = target and e.revoked_at is null;
  end if;
  return to_jsonb(p_action = 'grant');
end;
$$;

create function public.ai_tutor_eligibility(
  p_actor uuid, p_session uuid, p_action text, p_targets uuid[], p_confirmed boolean
)
returns jsonb language sql set search_path = '' as $$
  select intellilearn_tutor.manage_eligibility(p_actor, p_session, p_action, p_targets, p_confirmed);
$$;

create function intellilearn_tutor.operate_if_eligible(
  p_actor uuid, p_session uuid, p_operation text, p_conversation uuid, p_input jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- Hold eligibility for each write transaction, never across a provider request.
  if p_operation in ('create','rename','delete','begin','finish') then
    perform 1 from intellilearn_tutor.eligibility e
      where e.student_id = p_actor and e.revoked_at is null for share;
  else
    perform 1 from intellilearn_tutor.eligibility e
      where e.student_id = p_actor and e.revoked_at is null;
  end if;
  if not found then
    raise exception using errcode = '42501', message = 'tutor_eligibility_required';
  end if;
  return intellilearn_tutor.operate(p_actor, p_session, p_operation, p_conversation, p_input);
end;
$$;

create or replace function public.ai_tutor_operation(
  p_actor uuid, p_session uuid, p_operation text, p_conversation uuid, p_input jsonb
)
returns jsonb language sql set search_path = '' as $$
  select intellilearn_tutor.operate_if_eligible(p_actor, p_session, p_operation, p_conversation, p_input);
$$;

revoke execute on function intellilearn_tutor.operate(uuid, uuid, text, uuid, jsonb) from service_role;
revoke all on function intellilearn_tutor.manage_eligibility(uuid, uuid, text, uuid[], boolean),
  intellilearn_tutor.operate_if_eligible(uuid, uuid, text, uuid, jsonb),
  public.ai_tutor_eligibility(uuid, uuid, text, uuid[], boolean)
  from public, anon, authenticated, service_role;
grant execute on function intellilearn_tutor.manage_eligibility(uuid, uuid, text, uuid[], boolean),
  intellilearn_tutor.operate_if_eligible(uuid, uuid, text, uuid, jsonb),
  public.ai_tutor_eligibility(uuid, uuid, text, uuid[], boolean) to service_role;

