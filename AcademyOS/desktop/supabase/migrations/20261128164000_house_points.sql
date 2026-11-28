begin;

create table public.academyos_houses (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 60),
 revision integer not null default 1 check (revision>0),
 archived_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);
create unique index academyos_house_campus_name
 on public.academyos_houses(workspace_id,campus_id,lower(btrim(regexp_replace(name,'[[:space:]]+',' ','g'))));

create table public.academyos_house_points (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 house_id uuid not null,
 points integer not null check (points between -10000 and 10000 and points<>0),
 effective_on date not null,
 reason text not null check (length(btrim(reason)) between 1 and 160),
 reverses uuid,
 check (reverses is distinct from id),
 author_member_id text not null check (length(author_member_id) between 1 and 64),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(workspace_id,campus_id,house_id,id),
 foreign key(workspace_id,campus_id,house_id) references public.academyos_houses(workspace_id,campus_id,id) on delete cascade,
 foreign key(workspace_id,campus_id,house_id,reverses) references public.academyos_house_points(workspace_id,campus_id,house_id,id)
);
create unique index academyos_house_points_one_reversal on public.academyos_house_points(reverses) where reverses is not null;
create index academyos_house_points_history on public.academyos_house_points(workspace_id,effective_on desc,created_at desc,id);
create index academyos_house_points_totals on public.academyos_house_points(workspace_id,house_id,effective_on);

alter table public.academyos_houses enable row level security;
alter table public.academyos_house_points enable row level security;
revoke all on public.academyos_houses,public.academyos_house_points from public,anon,authenticated,service_role;
grant select,insert,update(name,revision,archived_at,updated_by,updated_at) on public.academyos_houses to service_role;
grant select,insert on public.academyos_house_points to service_role;

-- Setup can read house definitions. Directors can read standings. Only campus staff can read entries.
create function public.academyos_read_house_points(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_view text,
 p_campus text,p_from date,p_through date,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 owner_key uuid;
 campuses jsonb;
 campus_ids text[];
 houses jsonb;
 standings jsonb:='[]';
 records jsonb:='[]';
 has_more boolean:=false;
begin
 select configuration,owner_id into school,owner_key from public.academyos_workspaces
  where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload house points.'; end if;
 if p_view not in ('setup','ledger','standings') or (p_view='setup' and p_actor is distinct from owner_key)
  or ((p_view='ledger')<>(p_member is not null)) then
  raise exception using errcode='22023',message='Choose a valid house points view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'campusId',h.campus_id,'name',h.name,
  'archived',h.archived_at is not null,'revision',h.revision) order by h.archived_at is not null,lower(h.name),h.id),'[]')
 into houses from public.academyos_houses h
 where h.workspace_id=p_workspace and h.campus_id=any(campus_ids) and (p_campus is null or h.campus_id=p_campus);

 if p_view<>'setup' then
  with totals as (
   select h.id,h.campus_id,h.name,h.archived_at is not null as archived,coalesce(sum(p.points),0) as points
   from public.academyos_houses h left join public.academyos_house_points p on p.house_id=h.id and p.workspace_id=h.workspace_id
    and (p_from is null or p.effective_on>=p_from) and (p_through is null or p.effective_on<=p_through)
   where h.workspace_id=p_workspace and h.campus_id=any(campus_ids) and (p_campus is null or h.campus_id=p_campus)
   group by h.id having h.archived_at is null or count(p.id)>0
  ), ranked as (
   select *,dense_rank() over(partition by campus_id order by points desc) as rank from totals
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'campusId',campus_id,'name',name,'archived',archived,'points',points,'rank',rank)
   order by campus_id,rank,lower(name),id),'[]') into standings from ranked;
 end if;

 if p_view='ledger' then
  with visible as (
   select p.*,h.name as house_name
   from public.academyos_house_points p join public.academyos_houses h on h.id=p.house_id and h.workspace_id=p.workspace_id
   where p.workspace_id=p_workspace and p.campus_id=any(campus_ids) and (p_campus is null or p.campus_id=p_campus)
    and (p_from is null or p.effective_on>=p_from) and (p_through is null or p.effective_on<=p_through)
   order by p.effective_on desc,p.created_at desc,p.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by effective_on desc,created_at desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'campusId',p.campus_id,'houseName',p.house_name,
   'date',p.effective_on,'recordedAt',p.created_at,'points',p.points,'reason',p.reason,'reverses',p.reverses,
   'reversedReason',(select o.reason from public.academyos_house_points o where o.id=p.reverses),
   'reversed',exists(select 1 from public.academyos_house_points r where r.reverses=p.id),
   'author',(select person->>'name' from jsonb_array_elements(school->'members') person
    where person->>'id'=p.author_member_id limit 1)
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered p;
 end if;

 return jsonb_build_object('campuses',campuses,'houses',case when p_view='standings' then '[]'::jsonb else houses end,'standings',standings,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_house_points(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 owner_key uuid;
 target public.academyos_houses;
 original public.academyos_house_points;
 campus text;
 house_key uuid;
 reverse_key uuid;
 value integer;
 event_day date;
 name_value text:=p_values->>'name';
 reason_value text:=p_values->>'reason';
 expected_revision integer:=(p_values->>'revision')::integer;
 setup boolean:=p_action in ('create_house','rename_house','archive_house','restore_house');
begin
 select configuration,owner_id into school,owner_key from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload house points.'; end if;
 if p_action not in ('create_house','rename_house','archive_house','restore_house','record','reverse')
  or (setup and (p_actor is distinct from owner_key or p_member is not null))
  or (not setup and p_member is null) then
  raise exception using errcode='22023',message='Choose a valid house points action.';
 end if;

 if p_action='reverse' then
  reverse_key:=(p_values->>'entryId')::uuid;
  select * into original from public.academyos_house_points p where p.workspace_id=p_workspace and p.id=reverse_key;
  if not found or original.reverses is not null then
   raise exception using errcode='22023',message='Choose an original point entry to reverse.';
  end if;
  house_key:=original.house_id;
 elsif p_action='record' then
  house_key:=(p_values->>'houseId')::uuid;
 else
  house_key:=p_id;
 end if;

 if p_action='create_house' then
  campus:=p_values->>'campusId';
 else
  select * into target from public.academyos_houses h where h.id=house_key and h.workspace_id=p_workspace;
  campus:=target.campus_id;
 end if;

 if campus is null or not exists(
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (setup or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose a record at an assigned campus.'; end if;

 if p_action='create_house' then
  insert into public.academyos_houses(id,workspace_id,campus_id,name,created_by,updated_by)
   values(p_id,p_workspace,campus,name_value,p_actor,p_actor) on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_houses h where id=p_id and workspace_id=p_workspace
   and campus_id=campus and name=name_value and created_by=p_actor) then raise unique_violation; end if;
  return;
 elsif setup then
  if (p_action='rename_house' and target.name=name_value) or
   (p_action='archive_house' and target.archived_at is not null) or
   (p_action='restore_house' and target.archived_at is null) then return; end if;
  if target.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This house changed. Reload it before saving.';
  end if;
  update public.academyos_houses set name=case when p_action='rename_house' then name_value else name end,
   archived_at=case when p_action='archive_house' then now() when p_action='restore_house' then null else archived_at end,
   revision=revision+1,updated_by=p_actor,updated_at=now() where workspace_id=p_workspace and id=p_id;
  return;
 end if;

 if p_action='reverse' then
  value:=-original.points;
  event_day:=original.effective_on;
 else
  value:=(p_values->>'points')::integer;
  event_day:=(p_values->>'date')::date;
  if not coalesce(event_day<=p_today,false) then
   raise exception using errcode='22023',message='Choose a points date on or before today.';
  end if;
 end if;

 if exists(select 1 from public.academyos_house_points p where p.id=p_id and p.workspace_id=p_workspace
  and p.house_id=house_key and p.points=value and p.effective_on=event_day and p.reason=reason_value
  and p.reverses is not distinct from reverse_key and p.created_by=p_actor) then return; end if;
 if p_action='record' and target.archived_at is not null then
  raise exception using errcode='22023',message='This house is archived. Choose an active house.';
 end if;
 if reverse_key is not null and exists(select 1 from public.academyos_house_points r where r.reverses=reverse_key) then
  raise exception using errcode='40001',message='This entry has already been reversed.';
 end if;
 insert into public.academyos_house_points(id,workspace_id,campus_id,house_id,points,effective_on,reason,reverses,author_member_id,created_by)
  values(p_id,p_workspace,campus,house_key,value,event_day,reason_value,reverse_key,p_member,p_actor);
end;
$$;

revoke execute on function public.academyos_read_house_points(uuid,integer,uuid,text,text,text,date,date,integer),
 public.academyos_write_house_points(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_house_points(uuid,integer,uuid,text,text,text,date,date,integer),
 public.academyos_write_house_points(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
