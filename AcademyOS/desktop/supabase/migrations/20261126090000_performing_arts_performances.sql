begin;

create table public.academyos_arts_performances (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 title text not null check (length(btrim(title)) between 1 and 120),
 venue text not null check (length(btrim(venue)) between 1 and 100),
 performance_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at>starts_at),
 status text not null default 'planned' check (status in ('planned','completed','cancelled')),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create index academyos_arts_performances_by_date on public.academyos_arts_performances(workspace_id,performance_date,starts_at,id);

create table public.academyos_arts_performance_links (
 id uuid primary key,
 workspace_id uuid not null,
 performance_id uuid not null,
 kind text not null check (kind in ('ensemble','asset','rehearsal')),
 ensemble_id uuid,
 asset_id uuid,
 rehearsal_id uuid,
 asset_department text generated always as ('performing-arts'::text) stored,
 added_by uuid references auth.users(id) on delete set null,
 added_at timestamptz not null default now(),
 removed_by uuid references auth.users(id) on delete set null,
 removed_at timestamptz,
 check (num_nonnulls(ensemble_id,asset_id,rehearsal_id)=1 and
   ((kind='ensemble')=(ensemble_id is not null)) and ((kind='asset')=(asset_id is not null))),
 foreign key(workspace_id,performance_id) references public.academyos_arts_performances(workspace_id,id) on delete cascade,
 foreign key(workspace_id,ensemble_id) references public.academyos_arts_ensembles(workspace_id,id) on delete cascade,
 foreign key(workspace_id,asset_department,asset_id) references public.academyos_department_assets(workspace_id,department_key,id) on delete cascade,
 foreign key(rehearsal_id) references public.academyos_rehearsals(id) on delete cascade
);
create unique index academyos_arts_performance_active_resource
 on public.academyos_arts_performance_links(workspace_id,performance_id,kind,coalesce(ensemble_id,asset_id,rehearsal_id)) where removed_at is null;

alter table public.academyos_arts_performances enable row level security;
alter table public.academyos_arts_performance_links enable row level security;
revoke all on public.academyos_arts_performances,public.academyos_arts_performance_links from public,anon,authenticated;
grant select,insert,update(title,venue,performance_date,starts_at,ends_at,status,revision,updated_by,updated_at)
 on public.academyos_arts_performances to service_role;
grant select,insert,update(removed_by,removed_at) on public.academyos_arts_performance_links to service_role;

create function public.academyos_read_arts_performances(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_today date,p_id uuid,p_kind text,p_query text,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 performance public.academyos_arts_performances;
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the performance planner.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_view in ('upcoming','history') then
  with visible as (
   select p.*,case when p_view='history' then p_today-p.performance_date else p.performance_date-p_today end as sort_date
   from public.academyos_arts_performances p
   where p.workspace_id=p_workspace and p.campus_id=any(campus_ids)
    and ((p_view='upcoming')=(p.status='planned' and p.performance_date>=p_today))
   order by sort_date,p.starts_at,p.id limit 21 offset p_page::bigint*20
  ), page as (select *,row_number() over(order by sort_date,starts_at,id) as position from visible)
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'campusId',p.campus_id,'title',p.title,'venue',p.venue,
   'date',p.performance_date,'startsAt',to_char(p.starts_at,'HH24:MI'),'endsAt',to_char(p.ends_at,'HH24:MI'),
   'status',p.status,'revision',p.revision) order by p.position) filter(where p.position<=20),'[]'),count(*)>20
  into records,has_more from page p;
 elsif p_view in ('plan','choices') then
  select p.* into performance from public.academyos_arts_performances p
   where p.workspace_id=p_workspace and p.id=p_id and p.campus_id=any(campus_ids);
  if not found then raise exception using errcode='22023',message='Choose a performance at a campus assigned to you.'; end if;

  if p_view='plan' then
   select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'kind',l.kind,'name',case when l.kind='rehearsal' and room.campus_id is distinct from performance.campus_id
     then 'Rehearsal moved to another campus' else coalesce(e.name,a.name,r.title) end,
    'code',a.code,'onLoanUntil',loan.due_on,'needsRepair',a.condition='needs_repair','archived',not e.active,
    'date',case when room.campus_id=performance.campus_id then r.rehearsal_date end,
    'startsAt',case when room.campus_id=performance.campus_id then to_char(r.starts_at,'HH24:MI') end,
    'endsAt',case when room.campus_id=performance.campus_id then to_char(r.ends_at,'HH24:MI') end,
    'cancelled',room.campus_id=performance.campus_id and r.cancelled_at is not null,
    'room',case when room.campus_id=performance.campus_id then room.name end,'sameCampus',coalesce(room.campus_id=performance.campus_id,true))
    order by l.added_at,l.id),'[]') into records
   from public.academyos_arts_performance_links l
   left join public.academyos_arts_ensembles e on e.workspace_id=l.workspace_id and e.id=l.ensemble_id
   left join public.academyos_department_assets a on a.workspace_id=l.workspace_id and a.department_key=l.asset_department and a.id=l.asset_id
   left join public.academyos_department_asset_loans loan on loan.asset_id=a.id and loan.returned_on is null
   left join public.academyos_rehearsals r on r.workspace_id=l.workspace_id and r.id=l.rehearsal_id
   left join public.academyos_rehearsal_rooms room on room.workspace_id=r.workspace_id and room.id=r.room_id
   where l.workspace_id=p_workspace and l.performance_id=performance.id and l.removed_at is null;
  else
   with candidates as (
    select e.id,e.name,e.kind as detail,null::date as date
     from public.academyos_arts_ensembles e where p_kind='ensemble' and e.workspace_id=p_workspace
      and e.campus_id=performance.campus_id and e.active
    union all
    select a.id,a.name,a.code,null::date
     from public.academyos_department_assets a where p_kind='asset' and a.workspace_id=p_workspace
      and a.department_key='performing-arts' and a.campus_id=performance.campus_id
    union all
    select r.id,r.title,room.name,r.rehearsal_date
     from public.academyos_rehearsals r
     join public.academyos_rehearsal_rooms room on room.workspace_id=r.workspace_id and room.id=r.room_id
     where p_kind='rehearsal' and r.workspace_id=p_workspace and room.campus_id=performance.campus_id
      and r.cancelled_at is null
   ), visible as (
    select c.* from candidates c where
     (p_query='' or strpos(lower(c.name),lower(p_query))>0 or strpos(lower(c.detail),lower(p_query))>0)
     and not exists(select 1 from public.academyos_arts_performance_links l where l.workspace_id=p_workspace
      and l.performance_id=performance.id and l.kind=p_kind and l.removed_at is null
      and coalesce(l.ensemble_id,l.asset_id,l.rehearsal_id)=c.id)
    order by c.date desc nulls last,lower(c.name),c.id limit 21 offset p_page::bigint*20
   ), page as (select *,row_number() over(order by date desc nulls last,lower(name),id) as position from visible)
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'detail',detail,'date',date)
    order by position) filter(where position<=20),'[]'),count(*)>20 into records,has_more from page;
  end if;
 else
  raise exception using errcode='22023',message='Choose a valid performance view.';
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_arts_performance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 campus_ids text[];
 performance public.academyos_arts_performances;
 event_id uuid:=(p_values->>'performanceId')::uuid;
 campus_value text:=p_values->>'campusId';
 title_value text:=p_values->>'title';
 venue_value text:=p_values->>'venue';
 date_value date:=(p_values->>'date')::date;
 start_value time:=(p_values->>'startsAt')::time;
 end_value time:=(p_values->>'endsAt')::time;
 status_value text:=p_values->>'status';
 revision_value integer:=(p_values->>'revision')::integer;
 kind_value text:=p_values->>'kind';
 target_value uuid:=(p_values->>'targetId')::uuid;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the performance planner.'; end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]) into campus_ids
 from jsonb_array_elements(school->'campuses') c where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_action='create' then
  if not coalesce(campus_value=any(campus_ids),false) then
   raise exception using errcode='22023',message='Choose a campus assigned to you.';
  end if;
  if date_value<p_today then raise exception using errcode='22023',message='Choose today or a future date for the performance.'; end if;
  insert into public.academyos_arts_performances(id,workspace_id,campus_id,title,venue,performance_date,starts_at,ends_at,created_by,updated_by)
   values(p_id,p_workspace,campus_value,title_value,venue_value,date_value,start_value,end_value,p_actor,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_arts_performances p where p.id=p_id and p.workspace_id=p_workspace
   and p.campus_id=campus_value and p.title=title_value and p.venue=venue_value and p.performance_date=date_value
   and p.starts_at=start_value and p.ends_at=end_value and p.created_by=p_actor and p.revision=1) then return; end if;
  raise exception using errcode='40001',message='This request conflicts with a saved performance.';
 end if;

 if p_action='edit' then event_id:=p_id; end if;
 select p.* into performance from public.academyos_arts_performances p
  where p.workspace_id=p_workspace and p.id=event_id and p.campus_id=any(campus_ids) for update;
 if not found then raise exception using errcode='22023',message='Choose a performance at a campus assigned to you.'; end if;

 if p_action='edit' then
  if performance.title=title_value and performance.venue=venue_value and performance.performance_date=date_value
   and performance.starts_at=start_value and performance.ends_at=end_value and performance.status=status_value and
   (performance.revision=revision_value or (performance.revision=revision_value+1 and performance.updated_by=p_actor)) then return; end if;
  if performance.revision is distinct from revision_value then
   raise exception using errcode='40001',message='This performance changed. Reopen it before editing.';
  end if;
  update public.academyos_arts_performances set title=title_value,venue=venue_value,performance_date=date_value,
   starts_at=start_value,ends_at=end_value,status=status_value,revision=revision+1,updated_by=p_actor,updated_at=now() where id=performance.id;
  return;
 end if;

 if p_action='add_link' and exists(select 1 from public.academyos_arts_performance_links l where l.id=p_id
  and l.workspace_id=p_workspace and l.performance_id=performance.id and l.kind=kind_value and l.added_by=p_actor
  and coalesce(l.ensemble_id,l.asset_id,l.rehearsal_id)=target_value) then return; end if;
 if p_action='remove_link' and exists(select 1 from public.academyos_arts_performance_links l where l.id=p_id
  and l.workspace_id=p_workspace and l.performance_id=performance.id and l.removed_at is not null) then return; end if;
 if performance.status<>'planned' then
  raise exception using errcode='40001',message='Reopen this performance before changing its plan.';
 end if;

 if p_action='remove_link' then
  update public.academyos_arts_performance_links set removed_by=p_actor,removed_at=now()
   where id=p_id and workspace_id=p_workspace and performance_id=performance.id and removed_at is null;
  if not found then raise exception using errcode='22023',message='Choose a resource on this performance plan.'; end if;
 elsif p_action='add_link' then
  if kind_value='ensemble' then
   perform 1 from public.academyos_arts_ensembles e where e.workspace_id=p_workspace and e.id=target_value
    and e.campus_id=performance.campus_id and e.active for share;
  elsif kind_value='asset' then
   perform 1 from public.academyos_department_assets a where a.workspace_id=p_workspace and a.id=target_value
    and a.campus_id=performance.campus_id and a.department_key='performing-arts';
  elsif kind_value='rehearsal' then
   perform 1 from public.academyos_rehearsals r join public.academyos_rehearsal_rooms room
    on room.workspace_id=r.workspace_id and room.id=r.room_id
   where r.workspace_id=p_workspace and r.id=target_value and room.campus_id=performance.campus_id and r.cancelled_at is null for share of r;
  else
   raise exception using errcode='22023',message='Choose an ensemble, asset or rehearsal.';
  end if;
  if not found then raise exception using errcode='22023',message='Choose a resource at this performance’s campus.'; end if;

  insert into public.academyos_arts_performance_links(id,workspace_id,performance_id,kind,ensemble_id,asset_id,rehearsal_id,added_by)
   values(p_id,p_workspace,performance.id,kind_value,case when kind_value='ensemble' then target_value end,
    case when kind_value='asset' then target_value end,case when kind_value='rehearsal' then target_value end,p_actor)
   on conflict(id) do nothing;
  if not found then raise exception using errcode='40001',message='This request conflicts with a saved plan resource.'; end if;
 else
  raise exception using errcode='22023',message='Choose a valid performance action.';
 end if;
end;
$$;

revoke all on function public.academyos_read_arts_performances(uuid,integer,text,text,date,uuid,text,text,integer),
 public.academyos_write_arts_performance(uuid,integer,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_arts_performances(uuid,integer,text,text,date,uuid,text,text,integer),
 public.academyos_write_arts_performance(uuid,integer,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
