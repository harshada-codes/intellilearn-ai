create schema intellilearn_internships;
revoke all on schema intellilearn_internships from public, anon, authenticated, service_role;
grant usage on schema intellilearn_internships to service_role;

create table intellilearn_internships.opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  company text not null check (char_length(btrim(company)) between 1 and 200),
  domain text not null check (char_length(btrim(domain)) between 1 and 80),
  location text check (char_length(btrim(location)) between 1 and 200),
  mode text check (mode in ('remote', 'in_person', 'hybrid')),
  duration text check (char_length(btrim(duration)) between 1 and 100),
  eligibility text check (char_length(btrim(eligibility)) between 1 and 1000),
  required_skills text[] not null check (cardinality(required_skills) <= 20 and array_position(required_skills, null) is null),
  topics text[] not null check (cardinality(topics) <= 20 and array_position(topics, null) is null),
  role_codes text[] not null check (cardinality(role_codes) <= 10 and array_position(role_codes, null) is null),
  deadline_on date,
  deadline_at timestamptz,
  application_state text not null check (application_state in ('accepting', 'closed', 'unknown')),
  application_url text check (application_url ~ '^https://[^[:space:]]+$' and length(application_url) <= 2048),
  source_url text not null check (source_url ~ '^https://[^[:space:]]+$' and length(source_url) <= 2048),
  stipend text check (char_length(btrim(stipend)) between 1 and 200),
  stipend_source_url text check (stipend_source_url ~ '^https://[^[:space:]]+$' and length(stipend_source_url) <= 2048),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  revision integer not null default 1 check (revision > 0),
  unique (source_url, title),
  check (deadline_on is null or deadline_at is null),
  check ((stipend is null) = (stipend_source_url is null))
);

create table intellilearn_internships.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references intellilearn_internships.opportunities(id) on delete cascade,
  primary key (user_id, opportunity_id)
);
create index internship_bookmarks_opportunity_idx on intellilearn_internships.bookmarks (opportunity_id);
create index internship_opportunities_verified_by_idx on intellilearn_internships.opportunities (verified_by);

alter table intellilearn_internships.opportunities enable row level security;
alter table intellilearn_internships.bookmarks enable row level security;
revoke all on all tables in schema intellilearn_internships from public, anon, authenticated, service_role;

create function intellilearn_internships.manage(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  expected_role text;
  listing_id uuid;
  listing intellilearn_internships.opportunities;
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
      select coalesce(jsonb_agg(
        (case when o.verified_at is not null then to_jsonb(o) - 'verified_by' - 'revision'
          else jsonb_build_object('id', o.id, 'title', o.title, 'verified_at', null)
        end) || jsonb_build_object('bookmarked', b.user_id is not null) order by o.title, o.id
      ), '[]'::jsonb)
      from intellilearn_internships.opportunities o
      left join intellilearn_internships.bookmarks b on b.opportunity_id = o.id and b.user_id = p_actor
      where o.verified_at is not null or b.user_id is not null
    );
  elsif p_action = 'administrator' then
    return (select coalesce(jsonb_agg(to_jsonb(o) order by o.title, o.id), '[]'::jsonb)
      from intellilearn_internships.opportunities o);
  end if;

  listing_id := (p_input->>'id')::uuid;
  if p_action = 'bookmark' then
    if (p_input->>'bookmarked')::boolean then
      perform 1 from intellilearn_internships.opportunities where id = listing_id and verified_at is not null for share;
      if not found then raise no_data_found; end if;
      insert into intellilearn_internships.bookmarks values (p_actor, listing_id) on conflict do nothing;
    else
      delete from intellilearn_internships.bookmarks where user_id = p_actor and opportunity_id = listing_id;
    end if;
    return jsonb_build_object('bookmarked', (p_input->>'bookmarked')::boolean);
  end if;

  listing := jsonb_populate_record(null::intellilearn_internships.opportunities, p_input);
  if (p_input->>'verified')::boolean then reviewed_at := now(); end if;

  if (p_input->>'withdraw')::boolean then
    update intellilearn_internships.opportunities o
    set verified_at = null, verified_by = null, revision = o.revision + 1
    where o.id = listing_id and o.revision = listing.revision and o.verified_at is not null
    returning o.* into listing;
  elsif listing_id is null then
    insert into intellilearn_internships.opportunities (
      title, company, domain, location, mode, duration, eligibility, required_skills, topics, role_codes,
      deadline_on, deadline_at, application_state, application_url, source_url, stipend, stipend_source_url,
      verified_at, verified_by
    ) values (
      listing.title, listing.company, listing.domain, listing.location, listing.mode, listing.duration, listing.eligibility,
      listing.required_skills, listing.topics, listing.role_codes, listing.deadline_on, listing.deadline_at,
      listing.application_state, listing.application_url, listing.source_url, listing.stipend, listing.stipend_source_url,
      reviewed_at, case when reviewed_at is not null then p_actor end
    ) returning * into listing;
  else
    update intellilearn_internships.opportunities o set
      title = listing.title, company = listing.company, domain = listing.domain, location = listing.location,
      mode = listing.mode, duration = listing.duration, eligibility = listing.eligibility,
      required_skills = listing.required_skills, topics = listing.topics, role_codes = listing.role_codes,
      deadline_on = listing.deadline_on, deadline_at = listing.deadline_at, application_state = listing.application_state,
      application_url = listing.application_url, source_url = listing.source_url,
      stipend = listing.stipend, stipend_source_url = listing.stipend_source_url,
      verified_at = reviewed_at, verified_by = case when reviewed_at is not null then p_actor end,
      revision = o.revision + 1
    where o.id = listing_id and o.revision = listing.revision
    returning o.* into listing;
  end if;
  if not found then raise check_violation using message = 'stale_opportunity'; end if;
  return to_jsonb(listing);
end;
$$;

create function public.internship_opportunities(p_actor uuid, p_session uuid, p_action text, p_input jsonb)
returns jsonb language sql set search_path = ''
as $$
  select intellilearn_internships.manage(p_actor, p_session, p_action, p_input);
$$;

revoke all on function intellilearn_internships.manage(uuid, uuid, text, jsonb),
  public.internship_opportunities(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function intellilearn_internships.manage(uuid, uuid, text, jsonb),
  public.internship_opportunities(uuid, uuid, text, jsonb) to service_role;
