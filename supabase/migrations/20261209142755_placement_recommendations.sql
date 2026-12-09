create schema intellilearn_placements;
revoke all on schema intellilearn_placements from public, anon, authenticated, service_role;
grant usage on schema intellilearn_placements to service_role;

create table intellilearn_placements.opportunities (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  company text not null check (char_length(btrim(company)) between 1 and 200),
  location text check (char_length(btrim(location)) between 1 and 200),
  academic_eligibility text check (char_length(btrim(academic_eligibility)) between 1 and 1000),
  branch_names text check (char_length(btrim(branch_names)) between 1 and 200),
  branch_codes text[] not null default '{}' check (branch_codes <@ array['COMP','IT','AIDS','MECH','CIVIL','ENTC']),
  graduation_batches integer[] not null default '{}' check (cardinality(graduation_batches) <= 10
    and array_position(graduation_batches, null) is null and 1900 <= all(graduation_batches)
    and 9999 >= all(graduation_batches)),
  min_cgpa numeric check (min_cgpa >= 0 and min_cgpa <= cgpa_scale),
  cgpa_scale numeric check (cgpa_scale > 0 and cgpa_scale <= 100),
  criteria_complete boolean not null default false,
  required_skills text[] not null default '{}' check (cardinality(required_skills) <= 20 and array_position(required_skills, null) is null),
  role_codes text[] not null default '{}' check (cardinality(role_codes) <= 10 and array_position(role_codes, null) is null),
  deadline_on date,
  deadline_at timestamptz,
  application_state text not null check (application_state in ('accepting', 'closed', 'unknown')),
  application_url text check (application_url ~ '^https://[^[:space:]]+$' and length(application_url) <= 2048),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$' and length(source_url) <= 2048),
  compensation text check (char_length(btrim(compensation)) between 1 and 200),
  compensation_source_url text check (compensation_source_url ~ '^https://[^[:space:]]+$' and length(compensation_source_url) <= 2048),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'verified', 'published', 'withdrawn')),
  verified_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  unique (source_url, title),
  check (deadline_on is null or deadline_at is null),
  check ((min_cgpa is null) = (cgpa_scale is null)),
  check ((compensation is null) = (compensation_source_url is null)),
  check ((status in ('verified', 'published')) = (verified_at is not null))
);
create index placement_opportunities_recruiter_idx on intellilearn_placements.opportunities (recruiter_id);

create table intellilearn_placements.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references intellilearn_placements.opportunities(id) on delete cascade,
  primary key (user_id, opportunity_id)
);
create index placement_bookmarks_opportunity_idx on intellilearn_placements.bookmarks (opportunity_id);

create table intellilearn_placements.events (
  opportunity_id uuid not null references intellilearn_placements.opportunities(id),
  revision integer not null,
  actor_id uuid,
  action text not null check (action in ('save', 'submit', 'verify', 'publish', 'withdraw', 'official_import')),
  occurred_at timestamptz not null default statement_timestamp(),
  primary key (opportunity_id, revision),
  check ((action = 'official_import') = (actor_id is null))
);

alter table intellilearn_placements.opportunities enable row level security;
alter table intellilearn_placements.bookmarks enable row level security;
alter table intellilearn_placements.events enable row level security;
revoke all on all tables in schema intellilearn_placements from public, anon, authenticated, service_role;

create function intellilearn_placements.manage(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor_role text;
  organization text;
  listing_id uuid;
  listing intellilearn_placements.opportunities;
  changes intellilearn_placements.opportunities;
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
          (case when o.status = 'published' then to_jsonb(o) - 'recruiter_id' - 'revision'
            else jsonb_build_object('id', o.id, 'title', 'Unavailable placement', 'verified_at', null)
          end) || jsonb_build_object('bookmarked', b.user_id is not null) order by o.title, o.id
        ), '[]'::jsonb)
        from intellilearn_placements.opportunities o
        left join intellilearn_placements.bookmarks b on b.opportunity_id = o.id and b.user_id = p_actor
        where o.status = 'published' or b.user_id is not null
      );
    end if;

    listing_id := (p_input->>'id')::uuid;
    if (p_input->>'bookmarked')::boolean then
      perform 1 from intellilearn_placements.opportunities where id = listing_id and status = 'published' for share;
      if not found then raise no_data_found; end if;
      insert into intellilearn_placements.bookmarks values (p_actor, listing_id) on conflict do nothing;
    else
      delete from intellilearn_placements.bookmarks where user_id = p_actor and opportunity_id = listing_id;
    end if;
    return jsonb_build_object('bookmarked', (p_input->>'bookmarked')::boolean);
  end if;

  if actor_role = 'recruiter' then
    select o.organization into organization from intellilearn_accounts.onboarding o
    where o.user_id = p_actor and o.requested_role = 'recruiter' and o.setup_at is not null;
    if organization is null or p_action not in ('manage', 'save', 'submit') then raise insufficient_privilege; end if;
  elsif actor_role not in ('placement_officer', 'administrator')
    or p_action not in ('manage', 'save', 'verify', 'publish', 'withdraw') then
    raise insufficient_privilege;
  end if;

  if p_action = 'manage' then
    return jsonb_build_object('company', organization, 'listings', (
      select coalesce(jsonb_agg(to_jsonb(o) - 'recruiter_id' order by o.title, o.id), '[]'::jsonb)
      from intellilearn_placements.opportunities o
      where actor_role <> 'recruiter' or o.recruiter_id = p_actor
    ));
  end if;

  changes := jsonb_populate_record(null::intellilearn_placements.opportunities, p_input);
  listing_id := changes.id;
  if listing_id is not null then
    select * into listing from intellilearn_placements.opportunities o
    where o.id = listing_id and (actor_role <> 'recruiter' or o.recruiter_id = p_actor)
    for update;
    if not found then raise no_data_found; end if;
    if listing.revision is distinct from changes.revision then
      raise check_violation using message = 'stale_opportunity';
    end if;
  elsif p_action <> 'save' then
    raise no_data_found;
  end if;

  if p_action = 'save' then
    if listing.status in ('verified', 'published') then
      raise check_violation using message = 'invalid_transition';
    end if;
    changes.recruiter_id := case when listing_id is not null then listing.recruiter_id
      when actor_role = 'recruiter' then p_actor end;
    changes.company := coalesce(organization, case when changes.recruiter_id is not null then listing.company end, changes.company);

    if listing_id is null then
      insert into intellilearn_placements.opportunities (
        recruiter_id, title, company, location, academic_eligibility, branch_names, branch_codes,
        graduation_batches, min_cgpa, cgpa_scale, criteria_complete, required_skills, role_codes,
        deadline_on, deadline_at, application_state, application_url, source_url, compensation, compensation_source_url
      ) values (
        changes.recruiter_id, changes.title, changes.company, changes.location, changes.academic_eligibility,
        changes.branch_names, changes.branch_codes, changes.graduation_batches, changes.min_cgpa, changes.cgpa_scale,
        changes.criteria_complete, changes.required_skills, changes.role_codes, changes.deadline_on, changes.deadline_at,
        changes.application_state, changes.application_url, changes.source_url, changes.compensation, changes.compensation_source_url
      ) returning * into listing;
    else
      update intellilearn_placements.opportunities o set
        title = changes.title, company = changes.company, location = changes.location,
        academic_eligibility = changes.academic_eligibility, branch_names = changes.branch_names,
        branch_codes = changes.branch_codes, graduation_batches = changes.graduation_batches,
        min_cgpa = changes.min_cgpa, cgpa_scale = changes.cgpa_scale, criteria_complete = changes.criteria_complete,
        required_skills = changes.required_skills, role_codes = changes.role_codes,
        deadline_on = changes.deadline_on, deadline_at = changes.deadline_at, application_state = changes.application_state,
        application_url = changes.application_url, source_url = changes.source_url, compensation = changes.compensation,
        compensation_source_url = changes.compensation_source_url, status = case
          when actor_role <> 'recruiter' and listing.status = 'submitted' then 'submitted' else 'draft' end,
        revision = o.revision + 1
      where o.id = listing_id returning * into listing;
    end if;
  else
    if p_action = 'verify' and listing.status in ('draft', 'submitted')
      and (listing.recruiter_id is null or listing.status = 'submitted') then
      if (p_input->>'source_confirmed')::boolean is distinct from true
        or (listing.compensation is not null and (p_input->>'compensation_confirmed')::boolean is distinct from true) then
        raise check_violation using message = 'verification_required';
      end if;
      listing.status := 'verified';
      listing.verified_at := statement_timestamp();
    elsif p_action = 'submit' and listing.status = 'draft' then
      listing.status := 'submitted';
    elsif p_action = 'publish' and listing.status = 'verified' then
      listing.status := 'published';
    elsif p_action = 'withdraw' and listing.status in ('submitted', 'verified', 'published') then
      listing.status := 'withdrawn';
      listing.verified_at := null;
    else
      raise check_violation using message = 'invalid_transition';
    end if;
    update intellilearn_placements.opportunities o
    set status = listing.status, verified_at = listing.verified_at, revision = o.revision + 1
    where o.id = listing_id returning * into listing;
  end if;

  insert into intellilearn_placements.events (opportunity_id, revision, actor_id, action)
  values (listing.id, listing.revision, p_actor, p_action);
  return to_jsonb(listing) - 'recruiter_id';
end;
$$;

create function public.placement_opportunities(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$
  select intellilearn_placements.manage(p_actor, p_session, p_action, p_input);
$$;

revoke all on function intellilearn_placements.manage(uuid, uuid, text, jsonb),
  public.placement_opportunities(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function intellilearn_placements.manage(uuid, uuid, text, jsonb),
  public.placement_opportunities(uuid, uuid, text, jsonb) to service_role;
