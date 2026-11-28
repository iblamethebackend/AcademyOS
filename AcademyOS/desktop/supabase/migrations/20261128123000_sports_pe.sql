begin;

create table public.academyos_sports_teams (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 80),
 sport text not null check (length(btrim(sport)) between 1 and 60),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique (workspace_id,campus_id,id)
);
create unique index academyos_sports_team_name
 on public.academyos_sports_teams(workspace_id,campus_id,lower(sport),lower(name));

create table public.academyos_sports_team_members (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 team_id uuid not null,
 student_id text not null check (length(student_id) between 1 and 64),
 added_by uuid references auth.users(id) on delete set null,
 added_at timestamptz not null default now(),
 removed_by uuid references auth.users(id) on delete set null,
 removed_at timestamptz,
 foreign key (workspace_id,campus_id,team_id)
  references public.academyos_sports_teams(workspace_id,campus_id,id) on delete cascade
);
create unique index academyos_sports_team_active_member
 on public.academyos_sports_team_members(workspace_id,team_id,student_id) where removed_at is null;

create table public.academyos_sports_fixtures (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 team_id uuid not null,
 opponent text not null check (length(btrim(opponent)) between 1 and 100),
 venue text not null check (length(btrim(venue)) between 1 and 100),
 fixture_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at>starts_at),
 status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
 result text check (length(btrim(result)) between 1 and 160),
 check ((status='completed')=(result is not null)),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 foreign key (workspace_id,campus_id,team_id)
  references public.academyos_sports_teams(workspace_id,campus_id,id) on delete cascade
);
create index academyos_sports_fixture_calendar
 on public.academyos_sports_fixtures(workspace_id,campus_id,status,fixture_date,starts_at,id);

alter table public.academyos_sports_teams enable row level security;
alter table public.academyos_sports_team_members enable row level security;
alter table public.academyos_sports_fixtures enable row level security;
revoke all on public.academyos_sports_teams,public.academyos_sports_team_members,public.academyos_sports_fixtures
 from public,anon,authenticated;
grant select,insert,update(name,sport,revision,updated_by,updated_at) on public.academyos_sports_teams to service_role;
grant select,insert,update(removed_by,removed_at) on public.academyos_sports_team_members to service_role;
grant select,insert,update(opponent,venue,fixture_date,starts_at,ends_at,status,result,revision,updated_by,updated_at)
 on public.academyos_sports_fixtures to service_role;

-- The API resolves verified membership before calling these service-only functions.
-- A null member is reserved for Director summaries. Staff data always requires an assigned campus.
create function public.academyos_read_sports(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,
 p_team uuid,p_query text,p_page integer,p_today date
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 team_campus text;
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Sports & PE.'; end if;
 if (p_member is null) <> (p_view='summary') then
  raise exception using errcode='22023',message='Choose a valid Sports & PE view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object(
   'campusId',c.id,
   'teams',(select count(*) from public.academyos_sports_teams t where t.workspace_id=p_workspace and t.campus_id=c.id),
   'participants',(select count(distinct m.student_id) from public.academyos_sports_team_members m
    where m.workspace_id=p_workspace and m.campus_id=c.id and m.removed_at is null
     and public.academyos_certificate_campus(school,m.student_id)->>'id'=c.id),
   'scheduled',(select count(*) from public.academyos_sports_fixtures f where f.workspace_id=p_workspace
    and f.campus_id=c.id and f.status='scheduled' and f.fixture_date>=p_today),
   'awaitingResults',(select count(*) from public.academyos_sports_fixtures f where f.workspace_id=p_workspace
    and f.campus_id=c.id and f.status='scheduled' and f.fixture_date<p_today),
   'completed',(select count(*) from public.academyos_sports_fixtures f where f.workspace_id=p_workspace
    and f.campus_id=c.id and f.status='completed'),
   'onLoan',(select count(*) from public.academyos_department_assets a join public.academyos_department_asset_loans l on l.asset_id=a.id
    where a.workspace_id=p_workspace and a.department_key='sports' and a.campus_id=c.id and l.returned_on is null),
   'needsRepair',(select count(*) from public.academyos_department_assets a
    where a.workspace_id=p_workspace and a.department_key='sports' and a.campus_id=c.id and a.condition='needs_repair')
  ) order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text)
  where p_campus is null or p_campus=c.id;

 elsif p_view='teams' then
  with visible as (
   select t.id,t.campus_id as "campusId",t.name,t.sport,t.revision,
    (select count(*) from public.academyos_sports_team_members m where m.workspace_id=p_workspace and m.team_id=t.id
      and m.removed_at is null and public.academyos_certificate_campus(school,m.student_id)->>'id'=t.campus_id) as size
   from public.academyos_sports_teams t where t.workspace_id=p_workspace and t.campus_id=any(campus_ids)
    and (p_campus is null or t.campus_id=p_campus)
    and (p_query='' or strpos(lower(t.name||' '||t.sport),lower(p_query))>0)
   order by lower(t.name),t.id limit 21 offset p_page::bigint*20
  ), numbered as (select *,row_number() over(order by lower(name),id) n from visible)
  select coalesce(jsonb_agg(to_jsonb(v)-'n' order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered v;

 elsif p_view in ('roster','students') then
  select t.campus_id into team_campus from public.academyos_sports_teams t
   where t.workspace_id=p_workspace and t.id=p_team and t.campus_id=any(campus_ids);
  if not found then raise exception using errcode='22023',message='Choose a team at a campus assigned to you.'; end if;

  if p_view='students' then
   select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'reference',b.reference) order by lower(b.name),b.id),'[]') into records
   from public.academyos_department_asset_borrowers(school,team_campus,'student',p_query,null) b
   where not exists(select 1 from public.academyos_sports_team_members m where m.workspace_id=p_workspace
    and m.team_id=p_team and m.student_id=b.id and m.removed_at is null);
  else
   with visible as (
    select m.id,case when public.academyos_certificate_campus(school,m.student_id)->>'id'=team_campus
     then student->>'name' end as name
    from public.academyos_sports_team_members m
    left join jsonb_array_elements(school->'students') student on student->>'id'=m.student_id
    where m.workspace_id=p_workspace and m.team_id=p_team and m.removed_at is null
    order by lower(case when public.academyos_certificate_campus(school,m.student_id)->>'id'=team_campus
     then student->>'name' end) nulls last,m.id limit 21 offset p_page::bigint*20
   ), numbered as (select *,row_number() over(order by lower(name) nulls last,id) n from visible)
   select coalesce(jsonb_agg(to_jsonb(v)-'n' order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered v;
  end if;

 elsif p_view in ('fixtures','results') then
  with visible as (
   select f.id,f.campus_id as "campusId",f.team_id as "teamId",t.name as "teamName",t.sport,f.opponent,f.venue,
    f.fixture_date as date,to_char(f.starts_at,'HH24:MI') as "startsAt",to_char(f.ends_at,'HH24:MI') as "endsAt",
    f.status,f.result,f.revision
   from public.academyos_sports_fixtures f
   join public.academyos_sports_teams t on t.id=f.team_id and t.workspace_id=f.workspace_id and t.campus_id=f.campus_id
   where f.workspace_id=p_workspace and f.campus_id=any(campus_ids) and (p_campus is null or f.campus_id=p_campus)
    and ((p_view='fixtures')=(f.status='scheduled'))
    and (p_query='' or strpos(lower(t.name||' '||f.opponent||' '||f.venue),lower(p_query))>0)
   order by case when p_view='fixtures' then f.fixture_date end,
    case when p_view='results' then f.fixture_date end desc,f.starts_at,f.id limit 21 offset p_page::bigint*20
  ), numbered as (select *,row_number() over(order by case when p_view='fixtures' then date end,
   case when p_view='results' then date end desc,"startsAt",id) n from visible)
  select coalesce(jsonb_agg(to_jsonb(v)-'n' order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered v;
 else
  raise exception using errcode='22023',message='Choose a valid Sports & PE view.';
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_sports(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 team public.academyos_sports_teams;
 fixture public.academyos_sports_fixtures;
 campus text;
 team_key uuid;
 fixture_day date;
 start_time time;
 end_time time;
 opponent_name text;
 venue_name text;
 expected_revision integer:=(p_values->>'revision')::integer;
begin
 -- Serialize fixture overlap checks and mutations within a school and prevent scope changes mid-write.
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Sports & PE.'; end if;
 if p_member is null then raise exception using errcode='22023',message='A Sports & PE assignment is required.'; end if;

 if p_action in ('edit_fixture','record_result','cancel_fixture') then
  select * into fixture from public.academyos_sports_fixtures where workspace_id=p_workspace and id=p_id;
  team_key:=fixture.team_id;
 elsif p_action in ('add_member','remove_member','schedule_fixture') then
  team_key:=(p_values->>'teamId')::uuid;
 else
  team_key:=p_id;
 end if;

 if p_action='create_team' then
  campus:=p_values->>'campusId';
 else
  select * into team from public.academyos_sports_teams where workspace_id=p_workspace and id=team_key;
  campus:=team.campus_id;
 end if;
 if campus is null or not exists (
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose a record at a campus assigned to you.'; end if;

 if p_action='create_team' then
  insert into public.academyos_sports_teams(id,workspace_id,campus_id,name,sport,created_by,updated_by)
   values(p_id,p_workspace,campus,p_values->>'name',p_values->>'sport',p_actor,p_actor) on conflict(id) do nothing;
  if not found and not exists (select 1 from public.academyos_sports_teams t where t.id=p_id and t.workspace_id=p_workspace
   and t.campus_id=campus and t.name=p_values->>'name' and t.sport=p_values->>'sport') then raise unique_violation; end if;
 elsif p_action='edit_team' then
  if team.name=p_values->>'name' and team.sport=p_values->>'sport' then return; end if;
  if team.revision is distinct from expected_revision then raise exception using errcode='40001',message='This team changed. Reload before editing.'; end if;
  update public.academyos_sports_teams set name=p_values->>'name',sport=p_values->>'sport',revision=revision+1,
   updated_by=p_actor,updated_at=now() where id=p_id and workspace_id=p_workspace;
 elsif p_action='add_member' then
  if not exists (select 1 from public.academyos_department_asset_borrowers(school,campus,'student','',p_values->>'studentId')) then
   raise exception using errcode='22023',message='Choose an enrolled student from this campus.';
  end if;
  insert into public.academyos_sports_team_members(id,workspace_id,campus_id,team_id,student_id,added_by)
   values(p_id,p_workspace,campus,team.id,p_values->>'studentId',p_actor) on conflict(id) do nothing;
  if not found and not exists (select 1 from public.academyos_sports_team_members m where m.id=p_id and m.workspace_id=p_workspace
   and m.team_id=team.id and m.student_id=p_values->>'studentId' and m.removed_at is null) then raise unique_violation; end if;
 elsif p_action='remove_member' then
  update public.academyos_sports_team_members set removed_at=now(),removed_by=p_actor
   where id=p_id and workspace_id=p_workspace and team_id=team.id and removed_at is null;
 elsif p_action in ('schedule_fixture','edit_fixture') then
  fixture_day:=(p_values->>'date')::date;
  start_time:=(p_values->>'startsAt')::time;
  end_time:=(p_values->>'endsAt')::time;
  opponent_name:=p_values->>'opponent';
  venue_name:=p_values->>'venue';
  if p_action='edit_fixture' and fixture.status<>'scheduled' then
   raise exception using errcode='40001',message='Only scheduled fixtures can be edited.';
  end if;
  if exists (select 1 from public.academyos_sports_fixtures f where f.id=p_id and f.workspace_id=p_workspace
   and f.team_id=team.id and f.status='scheduled' and f.fixture_date=fixture_day and f.starts_at=start_time
   and f.ends_at=end_time and f.opponent=opponent_name and f.venue=venue_name) then return; end if;
  if p_action='edit_fixture' and fixture.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This fixture changed. Reload before editing.';
  end if;
  if exists (select 1 from public.academyos_sports_fixtures f where f.workspace_id=p_workspace and f.id<>p_id
   and f.campus_id=campus and f.fixture_date=fixture_day and f.status='scheduled'
   and (f.team_id=team.id or lower(f.venue)=lower(venue_name))
   and f.starts_at<end_time and f.ends_at>start_time) then
   raise exception using errcode='40001',message='The team or venue already has a fixture at this time.';
  end if;
  if p_action='schedule_fixture' then
   insert into public.academyos_sports_fixtures(id,workspace_id,campus_id,team_id,opponent,venue,fixture_date,starts_at,ends_at,created_by,updated_by)
    values(p_id,p_workspace,campus,team.id,opponent_name,venue_name,fixture_day,start_time,end_time,p_actor,p_actor);
  else
   update public.academyos_sports_fixtures set opponent=opponent_name,venue=venue_name,fixture_date=fixture_day,
    starts_at=start_time,ends_at=end_time,revision=revision+1,updated_by=p_actor,updated_at=now()
    where id=p_id and workspace_id=p_workspace;
  end if;
 elsif p_action in ('record_result','cancel_fixture') then
  if (p_action='cancel_fixture' and fixture.status='cancelled') or
   (p_action='record_result' and fixture.status='completed' and fixture.result=p_values->>'result') then return; end if;
  if fixture.status<>'scheduled' or fixture.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This fixture changed. Reload before updating it.';
  end if;
  if p_action='record_result' and fixture.fixture_date>p_today then
   raise exception using errcode='22023',message='Record the result on or after the fixture date.';
  end if;
  update public.academyos_sports_fixtures set status=case when p_action='cancel_fixture' then 'cancelled' else 'completed' end,
   result=case when p_action='record_result' then p_values->>'result' end,
   revision=revision+1,updated_by=p_actor,updated_at=now() where id=p_id and workspace_id=p_workspace;
 else
  raise exception using errcode='22023',message='Choose a valid Sports & PE action.';
 end if;
end;
$$;

revoke execute on function public.academyos_read_sports(uuid,integer,text,text,text,uuid,text,integer,date),
 public.academyos_write_sports(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_sports(uuid,integer,text,text,text,uuid,text,integer,date),
 public.academyos_write_sports(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
