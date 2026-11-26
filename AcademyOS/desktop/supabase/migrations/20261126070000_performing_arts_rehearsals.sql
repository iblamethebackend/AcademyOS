begin;

create table public.academyos_rehearsal_rooms (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 80),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 unique (workspace_id,id)
);
create unique index academyos_rehearsal_room_name on public.academyos_rehearsal_rooms(workspace_id,campus_id,lower(name));

create table public.academyos_rehearsals (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 title text not null check (length(btrim(title)) between 1 and 120),
 group_name text not null default '' check (length(group_name)<=80),
 rehearsal_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at>starts_at),
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 cancelled_at timestamptz,
 foreign key (workspace_id,room_id) references public.academyos_rehearsal_rooms(workspace_id,id) on delete cascade
);
create index academyos_rehearsal_schedule on public.academyos_rehearsals(workspace_id,rehearsal_date,starts_at,id);
create index academyos_rehearsal_room_slots on public.academyos_rehearsals(workspace_id,room_id,rehearsal_date,starts_at) where cancelled_at is null;

alter table public.academyos_rehearsal_rooms enable row level security;
alter table public.academyos_rehearsals enable row level security;
revoke all on public.academyos_rehearsal_rooms,public.academyos_rehearsals from public,anon,authenticated;
grant select,insert on public.academyos_rehearsal_rooms to service_role;
grant select,insert,update(room_id,title,group_name,rehearsal_date,starts_at,ends_at,revision,updated_at,updated_by,cancelled_at)
 on public.academyos_rehearsals to service_role;

create function public.academyos_read_rehearsals(
 p_workspace uuid,p_revision integer,p_member text,p_from date,p_through date,p_campus text,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 result jsonb;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the rehearsal schedule.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 with rooms as materialized (
  select id,campus_id,name from public.academyos_rehearsal_rooms
   where workspace_id=p_workspace and campus_id=any(campus_ids)
 ), visible as (
  select r.* from public.academyos_rehearsals r join rooms room on room.id=r.room_id
   where r.workspace_id=p_workspace and r.rehearsal_date between p_from and p_through
    and (p_campus is null or room.campus_id=p_campus)
   order by r.rehearsal_date,r.starts_at,r.id limit 21 offset p_page::bigint*20
 ), page as (
  select *,row_number() over(order by rehearsal_date,starts_at,id) as position from visible
 )
 select jsonb_build_object('campuses',campuses,
  'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'campusId',campus_id) order by name,id) from rooms),'[]'),
  'records',coalesce(jsonb_agg(jsonb_build_object('id',p.id,'roomId',p.room_id,'title',p.title,'group',p.group_name,
   'date',p.rehearsal_date,'startsAt',to_char(p.starts_at,'HH24:MI'),'endsAt',to_char(p.ends_at,'HH24:MI'),'revision',p.revision,
   'cancelled',p.cancelled_at is not null) order by p.position) filter(where p.position<=20),'[]'),
  'hasMore',count(*)>20) into result
 from page p;
 return result;
end;
$$;

create function public.academyos_write_rehearsal(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 campus_ids text[];
 previous public.academyos_rehearsals;
 requested_room uuid:=(p_values->>'roomId')::uuid;
 requested_campus text:=p_values->>'campusId';
 requested_date date:=(p_values->>'date')::date;
 requested_start time:=(p_values->>'startsAt')::time;
 requested_end time:=(p_values->>'endsAt')::time;
 expected_revision integer:=(p_values->>'revision')::integer;
 title_value text:=p_values->>'title';
 group_value text:=coalesce(p_values->>'group','');
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the rehearsal schedule.'; end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]) into campus_ids
  from jsonb_array_elements(school->'campuses') c
  where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_action='add_room' then
  if not coalesce(requested_campus=any(campus_ids),false) then
   raise exception using errcode='22023',message='Choose a campus assigned to you.';
  end if;
  insert into public.academyos_rehearsal_rooms(id,workspace_id,campus_id,name,created_by)
   values(p_id,p_workspace,requested_campus,p_values->>'name',p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_rehearsal_rooms r where r.id=p_id and r.workspace_id=p_workspace
   and r.campus_id=requested_campus and r.name=p_values->>'name' and r.created_by=p_actor) then return; end if;
  raise exception using errcode='40001',message='This room conflicts with a saved record. Reload the schedule.';
 end if;

 if p_action not in ('schedule','reschedule','cancel') then
  raise exception using errcode='22023',message='Choose a valid rehearsal action.';
 end if;
 -- A move can affect two rooms or dates. Serialize schedule changes within the school.
 perform pg_advisory_xact_lock(hashtextextended('academyos:rehearsal:'||p_workspace::text,0));
 select r.* into previous from public.academyos_rehearsals r
  join public.academyos_rehearsal_rooms room on room.workspace_id=r.workspace_id and room.id=r.room_id
  where r.workspace_id=p_workspace and r.id=p_id and room.campus_id=any(campus_ids) for update of r;
 if p_action='cancel' then
  if previous.id is not null and previous.cancelled_at is not null then return; end if;
  if previous.id is null or previous.revision is distinct from expected_revision or previous.rehearsal_date<p_today then
   raise exception using errcode='40001',message='This rehearsal changed or has passed. Reload the schedule.';
  end if;
  update public.academyos_rehearsals set cancelled_at=now(),updated_at=now(),updated_by=p_actor,revision=revision+1 where id=p_id;
  return;
 end if;

 if not exists(select 1 from public.academyos_rehearsal_rooms r where r.id=requested_room and r.workspace_id=p_workspace
  and r.campus_id=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a room at a campus assigned to you.';
 end if;
 if previous.id is not null and previous.cancelled_at is null and previous.room_id=requested_room and previous.title=title_value
  and previous.group_name=group_value and previous.rehearsal_date=requested_date and previous.starts_at=requested_start and
  previous.ends_at=requested_end and (
   (p_action='schedule' and previous.revision=1 and previous.created_by=p_actor) or
   (p_action='reschedule' and (previous.revision=expected_revision or
    (previous.revision=expected_revision+1 and previous.updated_by=p_actor)))
 ) then return; end if;
 if p_action='reschedule' and (previous.id is null or previous.cancelled_at is not null or
    previous.revision is distinct from expected_revision or previous.rehearsal_date<p_today) then
  raise exception using errcode='40001',message='This rehearsal changed or has passed. Reload the schedule.';
 end if;
 if requested_date is null or requested_date<p_today or requested_start is null or requested_end is null or requested_start>=requested_end then
  raise exception using errcode='22023',message='Choose an upcoming date and an end time after the start time.';
 end if;
 if exists(select 1 from public.academyos_rehearsals r where r.workspace_id=p_workspace and r.room_id=requested_room
  and r.rehearsal_date=requested_date and r.cancelled_at is null and r.id<>p_id and
  r.starts_at<requested_end and r.ends_at>requested_start) then
  raise exception using errcode='40001',message='This room is already booked during that time.';
 end if;

 if p_action='schedule' then
  insert into public.academyos_rehearsals(id,workspace_id,room_id,title,group_name,rehearsal_date,starts_at,ends_at,created_by,updated_by)
   values(p_id,p_workspace,requested_room,title_value,group_value,requested_date,requested_start,requested_end,p_actor,p_actor)
   on conflict(id) do nothing;
  if found then return; end if;
  raise exception using errcode='40001',message='This request conflicts with a saved rehearsal. Reload the schedule.';
 end if;
 update public.academyos_rehearsals set room_id=requested_room,title=title_value,group_name=group_value,
  rehearsal_date=requested_date,starts_at=requested_start,ends_at=requested_end,updated_at=now(),updated_by=p_actor,revision=revision+1
  where id=p_id;
end;
$$;

revoke all on function public.academyos_read_rehearsals(uuid,integer,text,date,date,text,integer),
 public.academyos_write_rehearsal(uuid,integer,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_rehearsals(uuid,integer,text,date,date,text,integer),
 public.academyos_write_rehearsal(uuid,integer,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
