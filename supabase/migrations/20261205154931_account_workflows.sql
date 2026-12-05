
create schema intellilearn_accounts;
revoke all on schema intellilearn_accounts from public, anon, authenticated, service_role;

create table intellilearn_accounts.onboarding (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
  full_name text not null check (length(btrim(full_name)) between 1 and 200),
  requested_role text not null references public.roles(code) on delete restrict,
  organization text check (length(btrim(organization)) between 1 and 200),
  actor_id uuid,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  setup_at timestamptz,
  check ((requested_role = 'recruiter') = (organization is not null)),
  check ((requested_role in ('teacher', 'placement_officer')) = (actor_id is not null))
);

create unique index onboarding_one_administrator
  on intellilearn_accounts.onboarding(requested_role) where requested_role = 'administrator';
create index onboarding_role_idx on intellilearn_accounts.onboarding(requested_role);

create table intellilearn_accounts.audit_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  actor_id uuid not null,
  target_id uuid not null,
  action text not null check (action in (
    'staff_provisioned', 'staff_activated', 'account_approved', 'account_suspended', 'administrator_bootstrapped'
  )),
  occurred_at timestamptz not null default now(),
  unique (action, request_id)
);

create table intellilearn_accounts.rate_buckets (
  bucket text primary key,
  attempts integer not null check (attempts > 0),
  expires_at timestamptz not null
);
create index rate_buckets_expiration_idx on intellilearn_accounts.rate_buckets(expires_at);

alter table intellilearn_accounts.onboarding enable row level security;
alter table intellilearn_accounts.audit_logs enable row level security;
alter table intellilearn_accounts.rate_buckets enable row level security;
revoke all on all tables in schema intellilearn_accounts from public, anon, authenticated, service_role;

-- Check live Auth state alongside the foundation role and status. A revoked
-- password session or an OTP-only session cannot read foundation data.
create or replace function intellilearn_private.current_active_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select assignment.role_code
  from public.profiles as profile
  join public.user_roles as assignment on assignment.user_id = profile.id
  join auth.users as identity on identity.id = profile.id
  join auth.sessions as session on session.user_id = profile.id
    and session.id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
  where profile.id = (select auth.uid())
    and profile.account_status = 'active'
    and identity.email_confirmed_at is not null
    and (select (auth.jwt() ->> 'exp')::double precision) > extract(epoch from pg_catalog.statement_timestamp())
    and (session.not_after is null or session.not_after > pg_catalog.statement_timestamp())
    and ((select auth.jwt() -> 'amr') @> '[{"method":"password"}]'::jsonb)
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'false';
$$;

create function intellilearn_accounts.valid_session(p_user uuid, p_session uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select from auth.sessions s
    join auth.users u on u.id = s.user_id
    where s.id = p_session and u.id = p_user and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
      and (s.not_after is null or s.not_after > pg_catalog.statement_timestamp())
  );
$$;

create function intellilearn_accounts.require_admin(p_actor uuid, p_session uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.profiles p join public.user_roles r on r.user_id = p.id
  where p.id = p_actor and p.account_status = 'active' and r.role_code = 'administrator'
  for update of p, r;
  if not found or not intellilearn_accounts.valid_session(p_actor, p_session) then
    raise sqlstate '42501' using message = 'Administrator access required';
  end if;
end;
$$;

create function intellilearn_accounts.reserve_account(
  p_email text, p_name text, p_role text, p_org text, p_actor uuid, p_session uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  request intellilearn_accounts.onboarding%rowtype;
begin
  if p_role in ('teacher', 'placement_officer') then
    perform intellilearn_accounts.require_admin(p_actor, p_session);
  elsif p_role not in ('student', 'recruiter') or p_actor is not null or p_role is null then
    raise sqlstate '42501' using message = 'Invalid provisioning operation';
  end if;

  insert into intellilearn_accounts.onboarding(email, full_name, requested_role, organization, actor_id)
  values (p_email, p_name, p_role, p_org, p_actor)
  on conflict (email) do nothing;

  select * into request from intellilearn_accounts.onboarding where email = p_email;
  if request.requested_role <> p_role or request.actor_id is distinct from p_actor
     or request.setup_at is not null then
    return null;
  end if;
  return request.id;
end;
$$;

create function intellilearn_accounts.attach_account(p_request uuid, p_actor uuid, p_session uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  request intellilearn_accounts.onboarding%rowtype;
  identity_id uuid;
begin
  if p_actor is not null then
    perform intellilearn_accounts.require_admin(p_actor, p_session);
  end if;
  select * into request from intellilearn_accounts.onboarding where id = p_request for update;
  if not found or request.requested_role = 'administrator' or request.actor_id is distinct from p_actor then
    raise sqlstate '42501' using message = 'Provisioning request unavailable';
  end if;
  if request.user_id is not null then
    return request.user_id;
  end if;

  select u.id into identity_id from auth.users u
  where lower(u.email) = request.email and u.raw_app_meta_data ->> 'onboarding_request' = p_request::text;
  if identity_id is null then
    return null;
  end if;

  insert into public.profiles(id, full_name) values (identity_id, request.full_name);
  update intellilearn_accounts.onboarding set user_id = identity_id where id = p_request;
  if request.actor_id is not null then
    insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action)
    values (p_request, request.actor_id, identity_id, 'staff_provisioned');
  end if;
  return identity_id;
end;
$$;

create function intellilearn_accounts.finish_setup(p_user uuid, p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request intellilearn_accounts.onboarding%rowtype;
  status text;
begin
  if not intellilearn_accounts.valid_session(p_user, p_session) then
    raise sqlstate '42501' using message = 'Verified email session required';
  end if;
  select account_status into status from public.profiles where id = p_user for update;
  select * into request from intellilearn_accounts.onboarding where user_id = p_user for update;
  if not found or status is distinct from 'pending' or request.setup_at is not null then
    return;
  end if;
  if not exists (select from auth.users where id = p_user and lower(email) = request.email) then
    raise sqlstate '42501' using message = 'Setup email has changed';
  end if;

  update intellilearn_accounts.onboarding set setup_at = pg_catalog.statement_timestamp()
  where id = request.id;
  if request.requested_role in ('teacher', 'placement_officer') then
    insert into public.user_roles(user_id, role_code) values (p_user, request.requested_role);
    update public.profiles set account_status = 'active' where id = p_user;
    insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action)
    values (request.id, request.actor_id, p_user, 'staff_activated');
  end if;
end;
$$;

create function intellilearn_accounts.account_context(p_user uuid, p_session uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', coalesce(p.account_status, 'unassigned'),
    'role', case when p.account_status = 'active' then r.role_code end
  )
  from (values (p_user)) as caller(id)
  left join public.profiles p on p.id = caller.id
  left join public.user_roles r on r.user_id = p.id
  where intellilearn_accounts.valid_session(p_user, p_session);
$$;

create function intellilearn_accounts.admin_accounts(p_actor uuid, p_session uuid, p_offset integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  perform intellilearn_accounts.require_admin(p_actor, p_session);
  select coalesce(jsonb_agg(to_jsonb(account)), '[]'::jsonb) into result
  from (
    select p.id, p.full_name, u.email, p.account_status, r.role_code,
      o.requested_role, o.organization, o.setup_at is not null
        and u.email_confirmed_at is not null and lower(u.email) = o.email as verified
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.user_roles r on r.user_id = p.id
    left join intellilearn_accounts.onboarding o on o.user_id = p.id
    order by (p.account_status = 'pending') desc, p.created_at desc, p.id
    limit 25 offset greatest(0, least(p_offset, 100000))
  ) account;
  return result;
end;
$$;

create function intellilearn_accounts.admin_change(
  p_actor uuid, p_session uuid, p_target uuid, p_action text, p_request uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  status text;
  role text;
  application intellilearn_accounts.onboarding%rowtype;
begin
  perform intellilearn_accounts.require_admin(p_actor, p_session);
  select p.account_status, r.role_code into status, role
  from public.profiles p left join public.user_roles r on r.user_id = p.id
  where p.id = p_target for update of p;
  if not found then
    raise sqlstate 'P0002' using message = 'Account unavailable';
  end if;
  if p_target = p_actor or role = 'administrator' then
    raise sqlstate '42501' using message = 'Administrator account is protected';
  end if;
  if exists (select from intellilearn_accounts.audit_logs
    where action = p_action and request_id = p_request and actor_id = p_actor and target_id = p_target) then
    return;
  end if;

  select * into application from intellilearn_accounts.onboarding where user_id = p_target for update;
  if application.requested_role = 'administrator' then
    raise sqlstate '42501' using message = 'Administrator account is protected';
  end if;

  if p_action = 'account_approved' then
    if status <> 'pending' or role is not null or application.setup_at is null
       or application.requested_role not in ('student', 'recruiter')
       or not exists (select from auth.users u where u.id = p_target
         and u.email_confirmed_at is not null and lower(u.email) = application.email for share) then
      raise sqlstate '23514' using message = 'Account is not eligible for approval';
    end if;
    insert into public.user_roles(user_id, role_code) values (p_target, application.requested_role);
    update public.profiles set account_status = 'active' where id = p_target;
  elsif p_action = 'account_suspended' then
    if status not in ('active', 'pending') then
      raise sqlstate '23514' using message = 'Account is not eligible for suspension';
    end if;
    update public.profiles set account_status = 'suspended' where id = p_target;
  else
    raise sqlstate '42501' using message = 'Invalid account operation';
  end if;

  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action)
  values (p_request, p_actor, p_target, p_action);
end;
$$;

create function intellilearn_accounts.take_limit(p_bucket text, p_limit integer, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_time_at_request timestamptz := pg_catalog.statement_timestamp();
  updated_attempts integer;
begin
  delete from intellilearn_accounts.rate_buckets where expires_at <= current_time_at_request;
  insert into intellilearn_accounts.rate_buckets as bucket(bucket, attempts, expires_at)
  values (p_bucket, 1, current_time_at_request + pg_catalog.make_interval(secs => p_seconds))
  on conflict (bucket) do update set attempts = least(bucket.attempts + 1, p_limit + 1)
  returning attempts into updated_attempts;
  return updated_attempts <= p_limit;
end;
$$;

-- These two operator functions are deliberately absent from the Data API.
create function intellilearn_accounts.bootstrap_request(p_email text, p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare request_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(154931);
  if exists (select from public.user_roles where role_code = 'administrator')
     or exists (select from intellilearn_accounts.audit_logs where action = 'administrator_bootstrapped') then
    raise sqlstate '42501' using message = 'Administrator bootstrap has already completed';
  end if;
  if exists (select from auth.users where lower(email) = p_email)
     and not exists (select from intellilearn_accounts.onboarding
       where email = p_email and requested_role = 'administrator') then
    raise sqlstate '23514' using message = 'Administrator bootstrap requires a dedicated identity';
  end if;
  insert into intellilearn_accounts.onboarding(email, full_name, requested_role)
  values (p_email, p_name, 'administrator') on conflict do nothing;
  select id into request_id from intellilearn_accounts.onboarding
  where email = p_email and requested_role = 'administrator';
  if request_id is null then
    raise sqlstate '23514' using message = 'Another account or bootstrap already uses this request';
  end if;
  return request_id;
end;
$$;

create function intellilearn_accounts.bootstrap_apply(p_request uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  request intellilearn_accounts.onboarding%rowtype;
  identity_id uuid;
  confirmed boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(154931);
  if exists (select from public.user_roles where role_code = 'administrator')
     or exists (select from intellilearn_accounts.audit_logs where action = 'administrator_bootstrapped') then
    raise sqlstate '42501' using message = 'Administrator bootstrap has already completed';
  end if;
  select * into request from intellilearn_accounts.onboarding
  where id = p_request and requested_role = 'administrator' for update;
  select u.id, u.email_confirmed_at is not null into identity_id, confirmed
  from auth.users u where lower(u.email) = request.email
    and u.raw_app_meta_data ->> 'onboarding_request' = p_request::text for share;
  if identity_id is null then
    return 'identity_required';
  end if;
  if request.user_id is null then
    insert into public.profiles(id, full_name) values (identity_id, request.full_name);
    update intellilearn_accounts.onboarding set user_id = identity_id where id = request.id;
  end if;
  if not confirmed or request.setup_at is null then
    return 'setup_required';
  end if;

  insert into public.user_roles(user_id, role_code) values (identity_id, 'administrator');
  update public.profiles set account_status = 'active'
  where id = identity_id and account_status = 'pending';
  if not found then
    raise sqlstate '23514' using message = 'Administrator account is not pending';
  end if;
  insert into intellilearn_accounts.audit_logs(request_id, actor_id, target_id, action)
  values (request.id, identity_id, identity_id, 'administrator_bootstrapped');
  return 'activated';
end;
$$;

revoke all on all functions in schema intellilearn_accounts from public, anon, authenticated, service_role;
grant usage on schema intellilearn_accounts to service_role;
grant execute on function
  intellilearn_accounts.reserve_account(text, text, text, text, uuid, uuid),
  intellilearn_accounts.attach_account(uuid, uuid, uuid),
  intellilearn_accounts.finish_setup(uuid, uuid),
  intellilearn_accounts.account_context(uuid, uuid),
  intellilearn_accounts.admin_accounts(uuid, uuid, integer),
  intellilearn_accounts.admin_change(uuid, uuid, uuid, text, uuid),
  intellilearn_accounts.take_limit(text, integer, integer)
to service_role;

create function public.auth_reserve_account(
  p_email text, p_name text, p_role text, p_org text default null, p_actor uuid default null, p_session uuid default null
) returns uuid language sql set search_path = ''
as $$ select intellilearn_accounts.reserve_account(p_email, p_name, p_role, p_org, p_actor, p_session); $$;
create function public.auth_attach_account(p_request uuid, p_actor uuid default null, p_session uuid default null)
returns uuid language sql set search_path = ''
as $$ select intellilearn_accounts.attach_account(p_request, p_actor, p_session); $$;
create function public.auth_finish_setup(p_user uuid, p_session uuid)
returns void language sql set search_path = ''
as $$ select intellilearn_accounts.finish_setup(p_user, p_session); $$;
create function public.auth_account_context(p_user uuid, p_session uuid)
returns jsonb language sql set search_path = ''
as $$ select intellilearn_accounts.account_context(p_user, p_session); $$;
create function public.auth_admin_accounts(p_actor uuid, p_session uuid, p_offset integer)
returns jsonb language sql set search_path = ''
as $$ select intellilearn_accounts.admin_accounts(p_actor, p_session, p_offset); $$;
create function public.auth_admin_change(p_actor uuid, p_session uuid, p_target uuid, p_action text, p_request uuid)
returns void language sql set search_path = ''
as $$ select intellilearn_accounts.admin_change(p_actor, p_session, p_target, p_action, p_request); $$;
create function public.auth_take_limit(p_bucket text, p_limit integer, p_seconds integer)
returns boolean language sql set search_path = ''
as $$ select intellilearn_accounts.take_limit(p_bucket, p_limit, p_seconds); $$;

revoke all on function
  public.auth_reserve_account(text, text, text, text, uuid, uuid),
  public.auth_attach_account(uuid, uuid, uuid),
  public.auth_finish_setup(uuid, uuid),
  public.auth_account_context(uuid, uuid),
  public.auth_admin_accounts(uuid, uuid, integer),
  public.auth_admin_change(uuid, uuid, uuid, text, uuid),
  public.auth_take_limit(text, integer, integer)
from public, anon, authenticated, service_role;
grant execute on function
  public.auth_reserve_account(text, text, text, text, uuid, uuid),
  public.auth_attach_account(uuid, uuid, uuid),
  public.auth_finish_setup(uuid, uuid),
  public.auth_account_context(uuid, uuid),
  public.auth_admin_accounts(uuid, uuid, integer),
  public.auth_admin_change(uuid, uuid, uuid, text, uuid),
  public.auth_take_limit(text, integer, integer)
to service_role;
