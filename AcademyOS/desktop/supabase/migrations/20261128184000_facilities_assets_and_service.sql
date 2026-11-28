begin;

create table public.academyos_facilities_assets (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 tag text not null check (length(btrim(tag)) between 1 and 48),
 name text not null check (length(btrim(name)) between 1 and 100),
 category text not null check (category in ('av','electrical','furniture','plumbing','safety','other')),
 location text not null check (length(btrim(location)) between 1 and 100),
 condition text not null check (condition in ('operational','needs_service','out_of_service')),
 archived_at timestamptz,
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);
create unique index academyos_facilities_asset_tags
 on public.academyos_facilities_assets(workspace_id,campus_id,lower(btrim(tag)));

create table public.academyos_facilities_services (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 asset_id uuid not null,
 due_on date not null,
 kind text not null check (kind in ('preventive','inspection','repair')),
 purpose text not null check (length(btrim(purpose)) between 1 and 160),
 status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
 completed_on date,
 completion_note text check (length(btrim(completion_note)) between 1 and 400),
 condition_after text check (condition_after in ('operational','needs_service','out_of_service')),
 check ((status='completed')=(completed_on is not null and completion_note is not null and condition_after is not null)),
 check (status='completed' or (completed_on is null and completion_note is null and condition_after is null)),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,campus_id,asset_id) references public.academyos_facilities_assets(workspace_id,campus_id,id) on delete cascade
);
create unique index academyos_facilities_service_slot
 on public.academyos_facilities_services(workspace_id,asset_id,due_on,kind) where status='scheduled';
create index academyos_facilities_service_queue
 on public.academyos_facilities_services(workspace_id,campus_id,status,due_on,id);
create index academyos_facilities_service_asset
 on public.academyos_facilities_services(workspace_id,asset_id,status,due_on,id);

alter table public.academyos_facilities_assets enable row level security;
alter table public.academyos_facilities_services enable row level security;
revoke all on public.academyos_facilities_assets,public.academyos_facilities_services
 from public,anon,authenticated,service_role;
grant select,insert,update(tag,name,category,location,condition,archived_at,revision,updated_by,updated_at)
 on public.academyos_facilities_assets to service_role;
grant select,insert,update(due_on,kind,purpose,status,completed_on,completion_note,condition_after,revision,updated_by,updated_at)
 on public.academyos_facilities_services to service_role;

create function public.academyos_read_facilities_assets(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,p_asset uuid,p_query text,p_page integer,p_today date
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
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the asset register.'; end if;
 if p_view not in ('assets','schedule','history','summary') or (p_view='summary')<>(p_member is null) then
  raise exception using errcode='22023',message='Choose a valid facilities view.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id),'[]'),
  coalesce(array_agg(c.id),array[]::text[]) into campuses,campus_ids
 from public.academyos_facilities_campuses(school,p_member,case when p_view='summary' then 'summary' else 'facilities' end) c;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;
 if p_asset is not null and not exists(
  select 1 from public.academyos_facilities_assets a where a.workspace_id=p_workspace and a.id=p_asset and a.campus_id=any(campus_ids)
 ) then raise exception using errcode='22023',message='Choose an asset at an assigned campus.'; end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object('campusId',c.id,'assets',inventory.assets,'outOfService',inventory.unavailable,
   'overdue',schedule.overdue,'dueToday',schedule.due_today,'upcoming',schedule.upcoming) order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text)
  cross join lateral (
   select count(*) assets,count(*) filter(where a.condition='out_of_service') unavailable
   from public.academyos_facilities_assets a where a.workspace_id=p_workspace and a.campus_id=c.id and a.archived_at is null
  ) inventory
  cross join lateral (
   select count(*) filter(where s.due_on<p_today) overdue,count(*) filter(where s.due_on=p_today) due_today,
    count(*) filter(where s.due_on>p_today and s.due_on<=p_today+30) upcoming
   from public.academyos_facilities_services s where s.workspace_id=p_workspace and s.campus_id=c.id and s.status='scheduled'
  ) schedule where p_campus is null or p_campus=c.id;
 elsif p_view='assets' then
  with visible as (
   select a.* from public.academyos_facilities_assets a
   where a.workspace_id=p_workspace and a.campus_id=any(campus_ids) and (p_campus is null or a.campus_id=p_campus)
    and (p_asset is null or a.id=p_asset)
    and (p_query='' or strpos(lower(concat_ws(' ',a.name,a.tag,a.location,a.category)),lower(p_query))>0)
   order by a.archived_at is not null,lower(a.name),a.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by archived_at is not null,lower(name),id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'campusId',a.campus_id,'tag',a.tag,'name',a.name,
   'category',a.category,'location',a.location,'condition',a.condition,'archived',a.archived_at is not null,'revision',a.revision,
   'nextDue',(select min(s.due_on) from public.academyos_facilities_services s where s.workspace_id=p_workspace and s.asset_id=a.id and s.status='scheduled'),
   'lastService',(select max(s.completed_on) from public.academyos_facilities_services s where s.workspace_id=p_workspace and s.asset_id=a.id and s.status='completed')
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered a;
 else
  with visible as (
   select s.*,a.name as asset_name,a.tag as asset_tag,a.location,a.condition as asset_condition,a.revision as asset_revision
   from public.academyos_facilities_services s join public.academyos_facilities_assets a
    on a.workspace_id=s.workspace_id and a.campus_id=s.campus_id and a.id=s.asset_id
   where s.workspace_id=p_workspace and s.campus_id=any(campus_ids) and (p_campus is null or s.campus_id=p_campus)
    and (p_asset is null or s.asset_id=p_asset) and ((p_view='schedule')=(s.status='scheduled'))
    and (p_query='' or strpos(lower(concat_ws(' ',a.name,a.tag,a.location,s.purpose,s.kind)),lower(p_query))>0)
   order by case when p_view='schedule' then s.due_on end,
    case when p_view='history' then s.updated_at end desc,s.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by case when p_view='schedule' then due_on end,
    case when p_view='history' then updated_at end desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'campusId',s.campus_id,'assetId',s.asset_id,'assetName',s.asset_name,
   'tag',s.asset_tag,'location',s.location,'assetCondition',s.asset_condition,'assetRevision',s.asset_revision,
   'dueOn',s.due_on,'kind',s.kind,'purpose',s.purpose,'status',s.status,'completedOn',s.completed_on,
   'completionNote',s.completion_note,'conditionAfter',s.condition_after,'revision',s.revision
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered s;
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_facilities_asset(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 asset public.academyos_facilities_assets;
 service public.academyos_facilities_services;
 campus text;
 asset_key uuid;
 expected_revision integer:=(p_values->>'revision')::integer;
 asset_revision integer:=(p_values->>'assetRevision')::integer;
 tag_value text:=p_values->>'tag';
 name_value text:=p_values->>'name';
 category_value text:=p_values->>'category';
 location_value text:=p_values->>'location';
 condition_value text:=p_values->>'condition';
 kind_value text:=p_values->>'kind';
 purpose_value text:=p_values->>'purpose';
 due_value date:=(p_values->>'dueOn')::date;
 completed_value date:=(p_values->>'completedOn')::date;
 note_value text:=p_values->>'note';
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload facilities assets.'; end if;
 if p_action not in ('register','edit_asset','archive','restore','schedule','edit_service','complete','cancel') or p_member is null then
  raise exception using errcode='22023',message='Choose a valid facilities action.';
 end if;
 if p_action in ('edit_service','complete','cancel') then
  select * into service from public.academyos_facilities_services s where s.id=p_id and s.workspace_id=p_workspace;
  asset_key:=service.asset_id;
 elsif p_action='schedule' then
  asset_key:=(p_values->>'assetId')::uuid;
 else
  asset_key:=p_id;
 end if;

 if p_action='register' then
  campus:=p_values->>'campusId';
 else
  select * into asset from public.academyos_facilities_assets a where a.id=asset_key and a.workspace_id=p_workspace;
  campus:=asset.campus_id;
 end if;
 if campus is null or not exists(select 1 from public.academyos_facilities_campuses(school,p_member,'facilities') c where c.id=campus)
 then raise exception using errcode='22023',message='Choose a record at an assigned campus.'; end if;

 if p_action='register' then
  insert into public.academyos_facilities_assets(id,workspace_id,campus_id,tag,name,category,location,condition,created_by,updated_by)
   values(p_id,p_workspace,campus,tag_value,name_value,category_value,location_value,condition_value,p_actor,p_actor)
   on conflict(id) do nothing;
  if not found and not exists(
   select 1 from public.academyos_facilities_assets a where a.id=p_id and a.workspace_id=p_workspace and a.created_by=p_actor
    and (a.campus_id,a.tag,a.name,a.category,a.location,a.condition)
     is not distinct from (campus,tag_value,name_value,category_value,location_value,condition_value)
  ) then raise unique_violation; end if;
  return;
 elsif p_action in ('edit_asset','archive','restore') then
  if (p_action='archive' and asset.archived_at is not null) or (p_action='restore' and asset.archived_at is null)
   or (p_action='edit_asset' and (asset.tag,asset.name,asset.category,asset.location,asset.condition)
    is not distinct from (tag_value,name_value,category_value,location_value,condition_value)) then return; end if;
  if asset.revision is distinct from expected_revision then raise exception using errcode='40001',message='This asset changed. Reload before saving.'; end if;
  if p_action='archive' and exists(select 1 from public.academyos_facilities_services s where s.workspace_id=p_workspace
   and s.asset_id=asset.id and s.status='scheduled') then
   raise exception using errcode='40001',message='Complete or cancel scheduled service before archiving this asset.';
  end if;
  if p_action='edit_asset' then
   update public.academyos_facilities_assets set tag=tag_value,name=name_value,category=category_value,location=location_value,
    condition=condition_value,revision=revision+1,updated_by=p_actor,updated_at=now() where workspace_id=p_workspace and id=p_id;
  else
   update public.academyos_facilities_assets set archived_at=case when p_action='archive' then now() end,
    revision=revision+1,updated_by=p_actor,updated_at=now() where workspace_id=p_workspace and id=p_id;
  end if;
  return;
 end if;

 if p_action='schedule' then
  if exists(select 1 from public.academyos_facilities_services s where s.id=p_id and s.workspace_id=p_workspace
   and s.asset_id=asset.id and s.created_by=p_actor and s.status='scheduled'
   and (s.due_on,s.kind,s.purpose) is not distinct from (due_value,kind_value,purpose_value)) then return; end if;
  if asset.archived_at is not null then raise exception using errcode='22023',message='Restore this asset before scheduling service.'; end if;
  insert into public.academyos_facilities_services(id,workspace_id,campus_id,asset_id,due_on,kind,purpose,created_by,updated_by)
   values(p_id,p_workspace,campus,asset.id,due_value,kind_value,purpose_value,p_actor,p_actor);
  return;
 end if;

 if (p_action='cancel' and service.status='cancelled') or
  (p_action='complete' and service.status='completed' and (service.completed_on,service.completion_note,service.condition_after)
   is not distinct from (completed_value,note_value,condition_value)) or
  (p_action='edit_service' and service.status='scheduled' and (service.due_on,service.kind,service.purpose)
   is not distinct from (due_value,kind_value,purpose_value)) then return; end if;
 if service.status<>'scheduled' or service.revision is distinct from expected_revision then
  raise exception using errcode='40001',message='This service entry changed. Reload before saving.';
 end if;
 if p_action='edit_service' then
  update public.academyos_facilities_services set due_on=due_value,kind=kind_value,purpose=purpose_value,
   revision=revision+1,updated_by=p_actor,updated_at=now() where workspace_id=p_workspace and id=p_id;
 elsif p_action='cancel' then
  update public.academyos_facilities_services set status='cancelled',revision=revision+1,updated_by=p_actor,updated_at=now()
   where workspace_id=p_workspace and id=p_id;
 elsif p_action='complete' then
  if not coalesce(completed_value<=p_today,false) then
   raise exception using errcode='22023',message='Choose a completion date on or before today.';
  end if;
  if asset.revision is distinct from asset_revision then
   raise exception using errcode='40001',message='The asset condition changed. Reload before completing service.';
  end if;
  update public.academyos_facilities_services set status='completed',completed_on=completed_value,
   completion_note=note_value,condition_after=condition_value,revision=revision+1,updated_by=p_actor,updated_at=now()
   where workspace_id=p_workspace and id=p_id;
  if asset.condition is distinct from condition_value then
   update public.academyos_facilities_assets set condition=condition_value,revision=revision+1,updated_by=p_actor,
    updated_at=now() where workspace_id=p_workspace and id=asset.id;
  end if;
 end if;
end;
$$;

revoke execute on function public.academyos_read_facilities_assets(uuid,integer,text,text,text,uuid,text,integer,date),
 public.academyos_write_facilities_asset(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_facilities_assets(uuid,integer,text,text,text,uuid,text,integer,date),
 public.academyos_write_facilities_asset(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
