create schema intellilearn_companies;
revoke all on schema intellilearn_companies from public, anon, authenticated, service_role;
grant usage on schema intellilearn_companies to service_role;

create table intellilearn_companies.profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  domains text[] not null check (cardinality(domains) between 1 and 10 and array_position(domains, null) is null),
  summary text not null check (length(btrim(summary)) between 1 and 1500),
  website_url text not null check (website_url ~ '^https://[^[:space:]]+$' and length(website_url) <= 2048),
  careers_url text not null check (careers_url ~ '^https://[^[:space:]]+$' and length(careers_url) <= 2048),
  profile_source_url text not null check (profile_source_url ~ '^https://[^[:space:]]+$' and length(profile_source_url) <= 2048),
  hiring_scope text check (length(btrim(hiring_scope)) between 1 and 200),
  hiring_process text check (length(btrim(hiring_process)) between 1 and 1500),
  hiring_source_url text check (hiring_source_url ~ '^https://[^[:space:]]+$' and length(hiring_source_url) <= 2048),
  preparation text not null check (length(btrim(preparation)) between 1 and 1500),
  status text not null default 'draft' check (status in ('draft', 'verified', 'published', 'withdrawn')),
  verified_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  check (num_nonnulls(hiring_scope, hiring_process, hiring_source_url) in (0, 3)),
  check ((status in ('verified', 'published')) = (verified_at is not null))
);
create unique index company_profiles_name_idx on intellilearn_companies.profiles (lower(btrim(name)));

create table intellilearn_companies.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  company_id uuid not null references intellilearn_companies.profiles(id),
  primary key (user_id, company_id)
);
create index company_bookmarks_company_idx on intellilearn_companies.bookmarks (company_id);

create table intellilearn_companies.events (
  company_id uuid not null references intellilearn_companies.profiles(id),
  revision integer not null,
  actor_id uuid,
  action text not null check (action in ('save', 'verify', 'publish', 'withdraw', 'official_import')),
  occurred_at timestamptz not null default statement_timestamp(),
  primary key (company_id, revision),
  check ((action = 'official_import') = (actor_id is null))
);

alter table intellilearn_companies.profiles enable row level security;
alter table intellilearn_companies.bookmarks enable row level security;
alter table intellilearn_companies.events enable row level security;
revoke all on all tables in schema intellilearn_companies from public, anon, authenticated, service_role;

create function intellilearn_companies.catalog(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor_role text;
  target_id uuid;
  company intellilearn_companies.profiles;
  changes intellilearn_companies.profiles;
begin
  if not intellilearn_accounts.valid_session(p_actor, p_session) then raise insufficient_privilege; end if;
  if p_action in ('student', 'manage') then
    select r.role_code into actor_role from public.user_roles r join public.profiles p on p.id = r.user_id
    where p.id = p_actor and p.account_status = 'active';
  else
    select r.role_code into actor_role from public.user_roles r join public.profiles p on p.id = r.user_id
    where p.id = p_actor and p.account_status = 'active' for share of p, r;
    if not intellilearn_accounts.valid_session(p_actor, p_session) then raise insufficient_privilege; end if;
  end if;
  if actor_role is null or p_action is null then raise insufficient_privilege; end if;

  if p_action in ('student', 'bookmark') then
    if actor_role <> 'student' then raise insufficient_privilege; end if;
    if p_action = 'student' then
      return (
        select coalesce(jsonb_agg(
          (case when c.status = 'published' then to_jsonb(c) - 'revision' - 'status'
            else jsonb_build_object('id', c.id, 'name', 'Unavailable company', 'verified_at', null)
          end) || jsonb_build_object('bookmarked', b.user_id is not null)
          order by case when c.status = 'published' then lower(c.name) end nulls last, c.id
        ), '[]'::jsonb)
        from intellilearn_companies.profiles c
        left join intellilearn_companies.bookmarks b on b.company_id = c.id and b.user_id = p_actor
        where c.status = 'published' or b.user_id is not null
      );
    end if;

    target_id := (p_input->>'id')::uuid;
    if jsonb_typeof(p_input->'bookmarked') is distinct from 'boolean' or target_id is null then
      raise invalid_parameter_value;
    end if;
    if (p_input->>'bookmarked')::boolean then
      perform 1 from intellilearn_companies.profiles where id = target_id and status = 'published' for share;
      if not found then raise no_data_found; end if;
      insert into intellilearn_companies.bookmarks values (p_actor, target_id) on conflict do nothing;
    else
      delete from intellilearn_companies.bookmarks where user_id = p_actor and company_id = target_id;
    end if;
    return jsonb_build_object('bookmarked', p_input->'bookmarked');
  end if;

  if actor_role not in ('administrator', 'placement_officer')
    or p_action not in ('manage', 'save', 'verify', 'publish', 'withdraw') then raise insufficient_privilege; end if;
  if p_action = 'manage' then
    return (select coalesce(jsonb_agg(to_jsonb(c) order by lower(c.name), c.id), '[]'::jsonb)
      from intellilearn_companies.profiles c);
  end if;

  changes := jsonb_populate_record(null::intellilearn_companies.profiles, p_input);
  target_id := changes.id;
  if target_id is not null then
    select * into company from intellilearn_companies.profiles where id = target_id for update;
    if not found then raise no_data_found; end if;
    if company.revision is distinct from changes.revision then
      raise check_violation using message = 'stale_company';
    end if;
  elsif p_action <> 'save' then
    raise no_data_found;
  end if;

  if p_action = 'save' then
    if company.status in ('verified', 'published') then
      raise check_violation using message = 'invalid_transition';
    end if;
    if target_id is null then
      insert into intellilearn_companies.profiles (
        name, domains, summary, website_url, careers_url, profile_source_url,
        hiring_scope, hiring_process, hiring_source_url, preparation
      ) values (
        changes.name, changes.domains, changes.summary, changes.website_url, changes.careers_url,
        changes.profile_source_url, changes.hiring_scope, changes.hiring_process, changes.hiring_source_url,
        changes.preparation
      ) returning * into company;
    else
      update intellilearn_companies.profiles set
        name = changes.name, domains = changes.domains, summary = changes.summary, website_url = changes.website_url,
        careers_url = changes.careers_url, profile_source_url = changes.profile_source_url,
        hiring_scope = changes.hiring_scope, hiring_process = changes.hiring_process,
        hiring_source_url = changes.hiring_source_url, preparation = changes.preparation,
        status = 'draft', revision = company.revision + 1
      where id = target_id returning * into company;
    end if;
  else
    if p_action = 'verify' and company.status = 'draft' then
      if p_input->'source_confirmed' is distinct from 'true'::jsonb then
        raise check_violation using message = 'verification_required';
      end if;
      company.status := 'verified';
      company.verified_at := statement_timestamp();
    elsif p_action = 'publish' and company.status = 'verified' then
      company.status := 'published';
    elsif p_action = 'withdraw' and company.status in ('verified', 'published') then
      company.status := 'withdrawn';
      company.verified_at := null;
    else
      raise check_violation using message = 'invalid_transition';
    end if;
    update intellilearn_companies.profiles
    set status = company.status, verified_at = company.verified_at, revision = company.revision + 1
    where id = target_id returning * into company;
  end if;

  insert into intellilearn_companies.events (company_id, revision, actor_id, action)
  values (company.id, company.revision, p_actor, p_action);
  return to_jsonb(company);
end;
$$;

create function public.company_knowledge(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$
  select intellilearn_companies.catalog(p_actor, p_session, p_action, p_input);
$$;

revoke all on function intellilearn_companies.catalog(uuid, uuid, text, jsonb),
  public.company_knowledge(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function intellilearn_companies.catalog(uuid, uuid, text, jsonb),
  public.company_knowledge(uuid, uuid, text, jsonb) to service_role;
