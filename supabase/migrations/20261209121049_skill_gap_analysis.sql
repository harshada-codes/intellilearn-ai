create schema intellilearn_skills;
revoke all on schema intellilearn_skills from public, anon, authenticated, service_role;
grant usage on schema intellilearn_skills to service_role;

create table intellilearn_skills.skills (
  code text primary key check (code ~ '^[a-z][a-z0-9-]{0,79}$'),
  name text not null unique check (char_length(btrim(name)) between 1 and 80)
);

create table intellilearn_skills.career_roles (
  code text primary key check (code ~ '^[a-z0-9][a-z0-9.-]{0,79}$'),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  source_label text not null check (char_length(btrim(source_label)) between 1 and 250),
  source_url text not null check (source_url ~ '^https://[a-zA-Z0-9.-]+(/[^[:space:][:cntrl:]]*)?$'),
  verified_on date not null,
  retired_at timestamptz
);

create table intellilearn_skills.role_skills (
  role_code text not null references intellilearn_skills.career_roles(code),
  skill_code text not null references intellilearn_skills.skills(code),
  primary key (role_code, skill_code)
);
create index role_skills_skill_idx on intellilearn_skills.role_skills (skill_code);

create table intellilearn_skills.resources (
  skill_code text not null references intellilearn_skills.skills(code),
  url text not null check (url ~ '^https://[a-zA-Z0-9.-]+(/[^[:space:][:cntrl:]]*)?$'),
  title text not null check (char_length(btrim(title)) between 1 and 150),
  publisher text not null check (char_length(btrim(publisher)) between 1 and 100),
  verified_on date not null,
  retired_at timestamptz,
  primary key (skill_code, url)
);

create table intellilearn_skills.student_competencies (
  user_id uuid not null references public.profiles(id) on delete cascade,
  skill_code text not null references intellilearn_skills.skills(code),
  issuer text not null check (char_length(btrim(issuer)) between 1 and 150),
  evidence_reference text not null check (char_length(btrim(evidence_reference)) between 1 and 250),
  verified_on date not null,
  revoked_at timestamptz,
  primary key (user_id, skill_code)
);
create index student_competencies_skill_idx on intellilearn_skills.student_competencies (skill_code);

create table intellilearn_skills.student_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  skills text[] not null check (cardinality(skills) <= 20),
  role_codes text[] not null check (cardinality(role_codes) <= 10),
  revision integer not null check (revision > 0)
);

alter table intellilearn_skills.skills enable row level security;
alter table intellilearn_skills.career_roles enable row level security;
alter table intellilearn_skills.role_skills enable row level security;
alter table intellilearn_skills.resources enable row level security;
alter table intellilearn_skills.student_competencies enable row level security;
alter table intellilearn_skills.student_preferences enable row level security;
revoke all on all tables in schema intellilearn_skills from public, anon, authenticated, service_role;

create function intellilearn_skills.student_workspace(
  p_actor uuid, p_session uuid, p_revision integer, p_skills text[], p_role_codes text[]
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if intellilearn_academic.actor_role(p_actor, p_session, p_revision is not null) is distinct from 'student' then
    raise insufficient_privilege;
  end if;

  if p_revision is not null then
    if p_revision < 0 or p_skills is null or p_role_codes is null
      or cardinality(p_skills) > 20 or cardinality(p_role_codes) > 10
      or exists (select from unnest(p_skills) as s(value) where
        value is null or value <> btrim(value) or char_length(value) not between 1 and 80 or value ~ '[[:cntrl:]]')
      or (select count(distinct code) from unnest(p_role_codes) as r(code)) <> cardinality(p_role_codes) then
      raise invalid_parameter_value;
    end if;
    if exists (
      select from unnest(p_role_codes) as chosen(code) where not exists (
        select from intellilearn_skills.career_roles r
        join intellilearn_skills.role_skills rs on rs.role_code = r.code
        where r.code = chosen.code and r.retired_at is null and r.verified_on <= current_date
      )
    ) then
      raise check_violation using message = 'role_unavailable';
    end if;

    if p_revision = 0 then
      insert into intellilearn_skills.student_preferences (user_id, skills, role_codes, revision)
      values (p_actor, p_skills, p_role_codes, 1) on conflict (user_id) do nothing;
    else
      update intellilearn_skills.student_preferences
        set skills = p_skills, role_codes = p_role_codes, revision = revision + 1
        where user_id = p_actor and revision = p_revision;
    end if;
    if not found then raise check_violation using message = 'stale_preference'; end if;
  end if;

  return (
    select jsonb_build_object(
      'skills', coalesce(p.skills, legacy.skills, '{}'::text[]),
      'roleCodes', coalesce(p.role_codes, '{}'::text[]),
      'revision', coalesce(p.revision, 0),
      'competencies', coalesce((
        select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'issuer', c.issuer,
          'reference', c.evidence_reference, 'verifiedOn', c.verified_on) order by s.name, s.code)
        from intellilearn_skills.student_competencies c
        join intellilearn_skills.skills s on s.code = c.skill_code
        where c.user_id = p_actor and c.revoked_at is null and c.verified_on <= current_date
      ), '[]'::jsonb),
      'roles', coalesce((
        select jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'sourceLabel', r.source_label,
          'sourceUrl', r.source_url, 'verifiedOn', r.verified_on, 'requirements', (
            select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'resources', (
              select coalesce(jsonb_agg(jsonb_build_object('title', l.title, 'url', l.url,
                'publisher', l.publisher, 'verifiedOn', l.verified_on) order by l.title, l.url), '[]'::jsonb)
              from intellilearn_skills.resources l
              where l.skill_code = s.code and l.retired_at is null and l.verified_on <= current_date
            )) order by s.name, s.code)
            from intellilearn_skills.role_skills rs
            join intellilearn_skills.skills s on s.code = rs.skill_code
            where rs.role_code = r.code
          )) order by r.name, r.code)
        from intellilearn_skills.career_roles r
        where r.retired_at is null and r.verified_on <= current_date and exists (
          select from intellilearn_skills.role_skills rs where rs.role_code = r.code
        )
      ), '[]'::jsonb)
    )
    from (values (p_actor)) as actor(id)
    left join intellilearn_skills.student_preferences p on p.user_id = actor.id
    left join public.student_profiles legacy on legacy.user_id = actor.id
  );
end;
$$;

create function public.skill_gap_student(
  p_actor uuid, p_session uuid, p_revision integer default null,
  p_skills text[] default null, p_role_codes text[] default null
) returns jsonb language sql set search_path = ''
as $$
  select intellilearn_skills.student_workspace(p_actor, p_session, p_revision, p_skills, p_role_codes);
$$;

revoke all on function intellilearn_skills.student_workspace(uuid, uuid, integer, text[], text[]),
  public.skill_gap_student(uuid, uuid, integer, text[], text[]) from public, anon, authenticated, service_role;
grant execute on function intellilearn_skills.student_workspace(uuid, uuid, integer, text[], text[]),
  public.skill_gap_student(uuid, uuid, integer, text[], text[]) to service_role;
