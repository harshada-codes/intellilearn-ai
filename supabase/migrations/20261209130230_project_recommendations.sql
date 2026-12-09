create schema intellilearn_projects;
revoke all on schema intellilearn_projects from public, anon, authenticated, service_role;
grant usage on schema intellilearn_projects to service_role;

create table intellilearn_projects.saved_projects (
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_code text not null check (project_code ~ '^[a-z][a-z0-9-]{0,79}$'),
  completed text[] not null default '{}' check (cardinality(completed) <= 10 and array_position(completed, null) is null),
  revision integer not null default 1 check (revision > 0),
  primary key (user_id, project_code)
);
alter table intellilearn_projects.saved_projects enable row level security;
revoke all on intellilearn_projects.saved_projects from public, anon, authenticated, service_role;

create function intellilearn_projects.student_projects(
  p_actor uuid, p_session uuid, p_project text, p_revision integer, p_completed text[]
) returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if intellilearn_academic.actor_role(p_actor, p_session, p_project is not null) is distinct from 'student' then
    raise insufficient_privilege;
  end if;

  if p_project is not null then
    if p_revision is null then
      insert into intellilearn_projects.saved_projects (user_id, project_code)
      values (p_actor, p_project) on conflict (user_id, project_code) do nothing;
    else
      update intellilearn_projects.saved_projects
      set completed = p_completed, revision = revision + 1
      where user_id = p_actor and project_code = p_project and revision = p_revision;
      if not found then
        raise check_violation using message = 'stale_project';
      end if;
    end if;
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object('code', project_code,
      'completed', completed, 'revision', revision) order by project_code), '[]'::jsonb)
    from intellilearn_projects.saved_projects
    where user_id = p_actor and (p_project is null or project_code = p_project)
  );
end;
$$;

create function public.project_recommendations_student(
  p_actor uuid, p_session uuid, p_project text default null,
  p_revision integer default null, p_completed text[] default null
) returns jsonb language sql set search_path = ''
as $$
  select intellilearn_projects.student_projects(p_actor, p_session, p_project, p_revision, p_completed);
$$;

revoke all on function intellilearn_projects.student_projects(uuid, uuid, text, integer, text[]),
  public.project_recommendations_student(uuid, uuid, text, integer, text[]) from public, anon, authenticated, service_role;
grant execute on function intellilearn_projects.student_projects(uuid, uuid, text, integer, text[]),
  public.project_recommendations_student(uuid, uuid, text, integer, text[]) to service_role;
