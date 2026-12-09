create schema intellilearn_hackathons;
revoke all on schema intellilearn_hackathons from public, anon, authenticated, service_role;
grant usage on schema intellilearn_hackathons to service_role;

create table intellilearn_hackathons.opportunities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  organizer text not null check (char_length(btrim(organizer)) between 1 and 200),
  domain text not null check (char_length(btrim(domain)) between 1 and 80),
  eligibility text not null check (char_length(btrim(eligibility)) between 1 and 1000),
  mode text not null check (mode in ('online', 'in_person', 'hybrid')),
  opens_at timestamptz,
  deadline timestamptz,
  registration_url text not null unique check (registration_url ~ '^https://[^[:space:]]+$' and length(registration_url) <= 2048),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$' and length(source_url) <= 2048),
  topics text[] not null default '{}' check (cardinality(topics) <= 20 and array_position(topics, null) is null),
  role_codes text[] not null default '{}' check (cardinality(role_codes) <= 10 and array_position(role_codes, null) is null),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  closed_early boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  check (opens_at is null or deadline is null or opens_at < deadline),
  check (verified_at is null or deadline is not null)
);

create table intellilearn_hackathons.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references intellilearn_hackathons.opportunities(id) on delete cascade,
  primary key (user_id, opportunity_id)
);
create index hackathon_bookmarks_opportunity_idx on intellilearn_hackathons.bookmarks (opportunity_id);
create index hackathon_opportunities_verified_by_idx on intellilearn_hackathons.opportunities (verified_by);

alter table intellilearn_hackathons.opportunities enable row level security;
alter table intellilearn_hackathons.bookmarks enable row level security;
revoke all on all tables in schema intellilearn_hackathons from public, anon, authenticated, service_role;

create function intellilearn_hackathons.manage(
  p_actor uuid, p_session uuid, p_action text, p_input jsonb
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  expected_role text;
  event_id uuid;
  event_row intellilearn_hackathons.opportunities;
  reviewed_at timestamptz;
begin
  expected_role := case
    when p_action in ('student', 'bookmark') then 'student'
    when p_action in ('administrator', 'save') then 'administrator'
  end;
  if expected_role is null or intellilearn_academic.actor_role(p_actor, p_session, p_action in ('save', 'bookmark'))
      is distinct from expected_role then
    raise insufficient_privilege;
  end if;

  if p_action = 'student' then
    return (
      select coalesce(jsonb_agg((to_jsonb(o) - 'verified_by' - 'revision' -
        case when o.verified_at is null then array['registration_url', 'source_url'] else array[]::text[] end)
        || jsonb_build_object('bookmarked', b.user_id is not null) order by o.deadline, o.name, o.id), '[]'::jsonb)
      from intellilearn_hackathons.opportunities o
      left join intellilearn_hackathons.bookmarks b on b.opportunity_id = o.id and b.user_id = p_actor
      where o.verified_at is not null or b.user_id is not null
    );
  elsif p_action = 'administrator' then
    return (select coalesce(jsonb_agg(to_jsonb(o) order by o.name, o.id), '[]'::jsonb)
      from intellilearn_hackathons.opportunities o);
  end if;

  event_id := (p_input->>'id')::uuid;
  if p_action = 'bookmark' then
    if (p_input->>'bookmarked')::boolean then
      perform 1 from intellilearn_hackathons.opportunities where id = event_id and verified_at is not null for share;
      if not found then raise no_data_found; end if;
      insert into intellilearn_hackathons.bookmarks values (p_actor, event_id) on conflict do nothing;
    else
      delete from intellilearn_hackathons.bookmarks where user_id = p_actor and opportunity_id = event_id;
    end if;
    return jsonb_build_object('bookmarked', (p_input->>'bookmarked')::boolean);
  end if;

  event_row := jsonb_populate_record(null::intellilearn_hackathons.opportunities, p_input);
  if (p_input->>'verified')::boolean then reviewed_at := now(); end if;
  if event_id is null then
    insert into intellilearn_hackathons.opportunities (name, organizer, domain, eligibility, mode,
      opens_at, deadline, registration_url, source_url, topics, role_codes, verified_at, verified_by, closed_early)
    values (event_row.name, event_row.organizer, event_row.domain, event_row.eligibility, event_row.mode,
      event_row.opens_at, event_row.deadline, event_row.registration_url, event_row.source_url,
      event_row.topics, event_row.role_codes, reviewed_at, case when reviewed_at is not null then p_actor end,
      event_row.closed_early)
    returning * into event_row;
  else
    update intellilearn_hackathons.opportunities o set
      name = event_row.name, organizer = event_row.organizer, domain = event_row.domain,
      eligibility = event_row.eligibility, mode = event_row.mode, opens_at = event_row.opens_at,
      deadline = event_row.deadline, registration_url = event_row.registration_url,
      source_url = event_row.source_url, topics = event_row.topics, role_codes = event_row.role_codes,
      verified_at = reviewed_at, verified_by = case when reviewed_at is not null then p_actor end,
      closed_early = event_row.closed_early, revision = o.revision + 1
    where o.id = event_id and o.revision = event_row.revision
    returning o.* into event_row;
    if not found then raise check_violation using message = 'stale_opportunity'; end if;
  end if;
  return to_jsonb(event_row);
end;
$$;

create function public.hackathon_opportunities(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language sql set search_path = ''
as $$
  select intellilearn_hackathons.manage(p_actor, p_session, p_action, p_input);
$$;

revoke all on function intellilearn_hackathons.manage(uuid, uuid, text, jsonb),
  public.hackathon_opportunities(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function intellilearn_hackathons.manage(uuid, uuid, text, jsonb),
  public.hackathon_opportunities(uuid, uuid, text, jsonb) to service_role;
