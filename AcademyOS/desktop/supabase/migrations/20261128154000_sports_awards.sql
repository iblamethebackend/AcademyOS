begin;

alter table public.academyos_sports_fixtures add unique (workspace_id,campus_id,team_id,id);

create table public.academyos_sports_awards (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 student_id text check (length(student_id) between 1 and 64),
 team_id uuid,
 fixture_id uuid,
 check ((student_id is null)<>(team_id is null)),
 check (fixture_id is null or team_id is not null),
 title text not null check (length(btrim(title)) between 1 and 100),
 event_name text not null check (length(btrim(event_name)) between 1 and 100),
 sport text not null check (length(btrim(sport)) between 1 and 60),
 kind text not null check (kind in ('gold','silver','bronze','recognition')),
 awarded_on date not null,
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 voided_at timestamptz,
 voided_by uuid references auth.users(id) on delete set null,
 foreign key (workspace_id,campus_id,team_id)
  references public.academyos_sports_teams(workspace_id,campus_id,id),
 foreign key (workspace_id,campus_id,team_id,fixture_id)
  references public.academyos_sports_fixtures(workspace_id,campus_id,team_id,id)
);

create unique index academyos_sports_award_recipient_once on public.academyos_sports_awards(
 workspace_id,campus_id,coalesce(student_id,''),coalesce(team_id::text,''),kind,awarded_on,lower(title),lower(event_name))
 where voided_at is null;
create index academyos_sports_award_register on public.academyos_sports_awards(workspace_id,awarded_on desc,created_at desc,id);

alter table public.academyos_sports_awards enable row level security;
revoke all on public.academyos_sports_awards from public,anon,authenticated;
grant select,insert,update(title,event_name,sport,kind,awarded_on,revision,updated_at,updated_by,voided_at,voided_by)
 on public.academyos_sports_awards to service_role;

create function public.academyos_read_sports_awards(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,p_team uuid,
 p_query text,p_kind text,p_page integer,p_today date
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload sports awards.'; end if;
 if (p_member is null)<>(p_view='summary') then raise exception using errcode='22023',message='Choose a valid sports awards view.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object('campusId',c.id,'gold',counts.gold,'silver',counts.silver,
   'bronze',counts.bronze,'recognition',counts.recognition) order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text)
  cross join lateral (
   select count(*) filter(where a.kind='gold') gold,count(*) filter(where a.kind='silver') silver,
    count(*) filter(where a.kind='bronze') bronze,count(*) filter(where a.kind='recognition') recognition
   from public.academyos_sports_awards a
   where a.workspace_id=p_workspace and a.campus_id=c.id and a.voided_at is null
  ) counts where p_campus is null or p_campus=c.id;
 elsif p_view='students' and p_campus is not null and p_query<>'' then
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'reference',b.reference) order by lower(b.name),b.id),'[]')
   into records from public.academyos_department_asset_borrowers(school,p_campus,'student',p_query,null) b;
 elsif p_view='teams' and p_campus is not null then
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'reference',t.sport) order by lower(t.name),t.id),'[]')
   into records from (
    select t.id,t.name,t.sport from public.academyos_sports_teams t where t.workspace_id=p_workspace and t.campus_id=p_campus
     and (p_query='' or strpos(lower(t.name||' '||t.sport),lower(p_query))>0)
    order by lower(t.name),t.id limit 25
   ) t;
 elsif p_view='fixtures' and p_campus is not null then
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'opponent',f.opponent,'date',f.fixture_date) order by f.fixture_date desc,f.id),'[]')
   into records from (
    select f.id,f.opponent,f.fixture_date from public.academyos_sports_fixtures f where f.workspace_id=p_workspace
     and f.campus_id=p_campus and f.team_id=p_team and f.status='completed' order by f.fixture_date desc,f.id limit 25
   ) f;
 elsif p_view='awards' then
  with visible as (
   select a.*,coalesce(t.name,s->>'name') as recipient,f.opponent as fixture_opponent,f.fixture_date
   from public.academyos_sports_awards a
   left join public.academyos_sports_teams t on t.workspace_id=a.workspace_id and t.campus_id=a.campus_id and t.id=a.team_id
   left join public.academyos_sports_fixtures f on f.id=a.fixture_id and f.workspace_id=a.workspace_id
   left join jsonb_array_elements(school->'students') s on s->>'id'=a.student_id
   where a.workspace_id=p_workspace and a.campus_id=any(campus_ids) and (p_campus is null or a.campus_id=p_campus)
    and a.voided_at is null and (p_kind is null or a.kind=p_kind)
    and (a.student_id is null or (s is not null and public.academyos_certificate_campus(school,a.student_id)->>'id'=a.campus_id))
    and (p_query='' or strpos(lower(concat_ws(' ',a.title,a.event_name,a.sport,t.name,s->>'name')),lower(p_query))>0)
   order by a.awarded_on desc,a.created_at desc,a.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by awarded_on desc,created_at desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'campusId',a.campus_id,'recipient',a.recipient,
    'recipientKind',case when a.team_id is null then 'student' else 'team' end,
    'title',a.title,'event',a.event_name,'sport',a.sport,'kind',a.kind,'date',a.awarded_on,'revision',a.revision,
    'fixture',case when a.fixture_id is not null then jsonb_build_object('opponent',a.fixture_opponent,'date',a.fixture_date) end)
    order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered a;
 else
  raise exception using errcode='22023',message='Choose a valid sports awards view.';
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_sports_award(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_award uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 award public.academyos_sports_awards;
 campus text;
 student_key text;
 team_key uuid;
 fixture_key uuid;
 fixture_day date;
 title_value text:=p_values->>'title';
 event_value text:=p_values->>'event';
 sport_value text:=p_values->>'sport';
 kind_value text:=p_values->>'kind';
 date_value date:=(p_values->>'date')::date;
 expected_revision integer:=(p_values->>'revision')::integer;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload sports awards.'; end if;
 if p_action not in ('create','edit','void') or p_member is null then
  raise exception using errcode='22023',message='Choose a valid sports award action.';
 end if;
 if p_action='create' then
  campus:=p_values->>'campusId';
  if p_values->>'recipientKind'='student' then student_key:=p_values->>'recipientId';
  elsif p_values->>'recipientKind'='team' then
   team_key:=(p_values->>'recipientId')::uuid;
   fixture_key:=(p_values->>'fixtureId')::uuid;
  end if;
 else
  select * into award from public.academyos_sports_awards a where a.workspace_id=p_workspace and a.id=p_award;
  campus:=award.campus_id; student_key:=award.student_id; team_key:=award.team_id; fixture_key:=award.fixture_id;
 end if;
 if campus is null or not exists (
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose an award at a campus assigned to you.'; end if;
 if student_key is not null and not exists (
  select 1 from public.academyos_department_asset_borrowers(school,campus,'student','',student_key)
 ) then raise exception using errcode='22023',message='Choose a student at this campus.'; end if;

 if p_action='void' then
  if award.voided_at is not null then return; end if;
  if award.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This award changed. Reload before voiding it.';
  end if;
  update public.academyos_sports_awards set voided_at=now(),voided_by=p_actor,revision=revision+1,updated_at=now(),updated_by=p_actor
   where workspace_id=p_workspace and id=p_award;
  return;
 end if;
 if not coalesce(date_value<=p_today,false) then raise exception using errcode='22023',message='Choose an award date on or before today.'; end if;
 if team_key is not null and not exists (
  select 1 from public.academyos_sports_teams t where t.workspace_id=p_workspace and t.campus_id=campus and t.id=team_key
 ) then raise exception using errcode='22023',message='Choose a team at this campus.'; end if;
 if fixture_key is not null then
  select f.fixture_date into fixture_day from public.academyos_sports_fixtures f where f.workspace_id=p_workspace
   and f.campus_id=campus and f.team_id=team_key and f.id=fixture_key and f.status='completed';
  if not found then raise exception using errcode='22023',message='Choose a completed fixture for the selected team.'; end if;
  if date_value<fixture_day then raise exception using errcode='22023',message='The award date cannot be before its fixture.'; end if;
 end if;
 if p_action='create' then
  insert into public.academyos_sports_awards(id,workspace_id,campus_id,student_id,team_id,fixture_id,title,event_name,sport,kind,awarded_on,created_by,updated_by)
   values(p_award,p_workspace,campus,student_key,team_key,fixture_key,title_value,event_value,sport_value,kind_value,date_value,p_actor,p_actor)
   on conflict(id) do nothing;
  if not found and not exists (
   select 1 from public.academyos_sports_awards a where a.id=p_award and a.workspace_id=p_workspace and a.created_by=p_actor
    and a.voided_at is null and (a.campus_id,a.student_id,a.team_id,a.fixture_id,a.title,a.event_name,a.sport,a.kind,a.awarded_on)
      is not distinct from (campus,student_key,team_key,fixture_key,title_value,event_value,sport_value,kind_value,date_value)
  ) then raise unique_violation; end if;
 else
  if award.voided_at is not null then raise exception using errcode='40001',message='This award was voided.'; end if;
  if (award.title,award.event_name,award.sport,award.kind,award.awarded_on)
   is not distinct from (title_value,event_value,sport_value,kind_value,date_value) then return; end if;
  if award.revision is distinct from expected_revision then raise exception using errcode='40001',message='This award changed. Reload before editing.'; end if;
  update public.academyos_sports_awards set title=title_value,event_name=event_value,sport=sport_value,kind=kind_value,awarded_on=date_value,
   revision=revision+1,updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and id=p_award;
 end if;
end;
$$;

revoke execute on function public.academyos_read_sports_awards(uuid,integer,text,text,text,uuid,text,text,integer,date),
 public.academyos_write_sports_award(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_sports_awards(uuid,integer,text,text,text,uuid,text,text,integer,date),
 public.academyos_write_sports_award(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
