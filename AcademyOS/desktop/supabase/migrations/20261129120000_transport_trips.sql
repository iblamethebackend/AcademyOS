begin;

create table public.academyos_transport_trips (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 route_id uuid not null,
 service_on date not null,
 direction text not null check(direction in ('pickup','dropoff')),
 started_at timestamptz not null default now(),
 started_by uuid references auth.users(id) on delete set null,
 completed_at timestamptz check(completed_at>=started_at),
 completed_by uuid references auth.users(id) on delete set null,
 revision integer not null default 1 check(revision>0),
 unique(workspace_id,id),
 foreign key(workspace_id,campus_id,route_id) references public.academyos_transport_routes(workspace_id,campus_id,id) on delete cascade
);

create unique index academyos_transport_one_open_trip on public.academyos_transport_trips(route_id) where completed_at is null;
create index academyos_transport_trip_history on public.academyos_transport_trips(workspace_id,route_id,started_at desc,id)
 where completed_at is not null;

create table public.academyos_transport_trip_riders (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 trip_id uuid not null,
 student_id text not null check(length(student_id) between 1 and 64),
 stop_name text not null,
 stop_position integer not null,
 stop_time time not null,
 marked_at timestamptz,
 marked_by uuid references auth.users(id) on delete set null,
 revision integer not null default 1 check(revision>0),
 unique(trip_id,student_id),
 foreign key(workspace_id,trip_id) references public.academyos_transport_trips(workspace_id,id) on delete cascade
);
create index academyos_transport_trip_roster on public.academyos_transport_trip_riders(trip_id,stop_time,stop_position,id);

alter table public.academyos_transport_trips enable row level security;
alter table public.academyos_transport_trip_riders enable row level security;
revoke all on public.academyos_transport_trips,public.academyos_transport_trip_riders from public,anon,authenticated,service_role;
grant select,insert,update(completed_at,completed_by,revision) on public.academyos_transport_trips to service_role;
grant select,insert,update(marked_at,marked_by,revision) on public.academyos_transport_trip_riders to service_role;

create function public.academyos_read_transport_trips(
 p_workspace uuid,p_revision integer,p_member text,p_route uuid,p_trip uuid,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 route public.academyos_transport_routes;
 trip public.academyos_transport_trips;
 active_trip jsonb;
 records jsonb;
 has_more boolean;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload trips.'; end if;
 if p_member is null or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid trip view.';
 end if;
 select * into route from public.academyos_transport_routes where workspace_id=p_workspace and id=p_route;
 if not found or not exists(select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=route.campus_id
  and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)) then
  raise exception using errcode='42501',message='Choose a route at a campus assigned to you.';
 end if;

 if p_trip is null then
  select jsonb_build_object('id',t.id,'direction',t.direction,'date',t.service_on,'startedAt',t.started_at,'completedAt',null)
   into active_trip from public.academyos_transport_trips t
   where t.workspace_id=p_workspace and t.route_id=p_route and t.completed_at is null;
  with visible as (
   select t.* from public.academyos_transport_trips t
   where t.workspace_id=p_workspace and t.route_id=p_route and t.completed_at is not null
   order by t.started_at desc,t.id limit 21 offset p_page::bigint*20
  ), numbered as (select *,row_number() over(order by started_at desc,id) n from visible)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'direction',direction,'date',service_on,
   'startedAt',started_at,'completedAt',completed_at) order by n) filter(where n<=20),'[]'),count(*)>20
   into records,has_more from numbered;
  return jsonb_build_object('activeTrip',active_trip,'routeActive',route.active,'records',records,'hasMore',has_more);
 end if;

 select * into trip from public.academyos_transport_trips where workspace_id=p_workspace and route_id=p_route and id=p_trip;
 if not found then raise exception using errcode='22023',message='Choose a trip on this route.'; end if;
 with visible as (
  select r.* from public.academyos_transport_trip_riders r
  where r.workspace_id=p_workspace and r.trip_id=p_trip
  order by r.stop_time,r.stop_position,r.id limit 31 offset p_page::bigint*30
 ), scoped as (
  select r.*,s->>'name' student_name,s->>'admissionNo' reference
  from visible r left join jsonb_array_elements(school->'students') s
   on s->>'id'=r.student_id and public.academyos_certificate_campus(school,r.student_id)->>'id'=route.campus_id
 ), numbered as (select *,row_number() over(order by stop_time,stop_position,id) n from scoped)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'studentName',student_name,'reference',reference,
  'stopName',stop_name,'stopTime',to_char(stop_time,'HH24:MI'),'markedAt',marked_at) order by n) filter(where n<=30),'[]'),
  count(*)>30 into records,has_more from numbered;
 return jsonb_build_object('id',trip.id,'direction',trip.direction,'date',trip.service_on,'startedAt',trip.started_at,
  'completedAt',trip.completed_at,'revision',trip.revision,'records',records,'hasMore',has_more,
  'total',(select count(*) from public.academyos_transport_trip_riders where workspace_id=p_workspace and trip_id=p_trip),
  'marked',(select count(*) from public.academyos_transport_trip_riders where workspace_id=p_workspace and trip_id=p_trip and marked_at is not null));
end;
$$;

create function public.academyos_write_transport_trip(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_route uuid,p_trip uuid,p_action text,p_values jsonb,p_today date
) returns void language plpgsql security invoker set search_path='' as $$
declare
 school jsonb;
 route public.academyos_transport_routes;
 trip public.academyos_transport_trips;
 rider public.academyos_transport_trip_riders;
 direction_value text:=p_values->>'direction';
 expected integer:=(p_values->>'revision')::integer;
 target_mark boolean:=(p_values->>'marked')::boolean;
begin
 -- Starting snapshots the same route and allocations that other Transport writes protect with this lock.
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload trips.'; end if;
 if p_actor is null or p_member is null or p_today is null or p_action is null or p_action not in ('start','mark','complete') then
  raise exception using errcode='22023',message='Choose a valid trip action.';
 end if;
 select * into route from public.academyos_transport_routes where workspace_id=p_workspace and id=p_route;
 if not found or not exists(select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=route.campus_id
  and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)) then
  raise exception using errcode='42501',message='Choose a route at a campus assigned to you.';
 end if;
 select * into trip from public.academyos_transport_trips where workspace_id=p_workspace and route_id=p_route and id=p_trip;

 if p_action='start' then
  if direction_value is null or direction_value not in ('pickup','dropoff') then
   raise exception using errcode='22023',message='Choose a pickup or drop-off run.';
  end if;
  if trip.id is not null and trip.direction=direction_value and trip.started_by=p_actor then return; end if;
  if not route.active then raise exception using errcode='22023',message='Activate the route before starting a trip.'; end if;
  if exists(select 1 from public.academyos_transport_trips where route_id=p_route and completed_at is null) then
   raise exception using errcode='40001',message='This route already has a trip in progress. Open that trip to continue.';
  end if;
  insert into public.academyos_transport_trips(id,workspace_id,campus_id,route_id,service_on,direction,started_by)
   values(p_trip,p_workspace,route.campus_id,p_route,p_today,direction_value,p_actor);
  insert into public.academyos_transport_trip_riders(workspace_id,trip_id,student_id,stop_name,stop_position,stop_time)
   select p_workspace,p_trip,a.student_id,s.name,s.position,case direction_value when 'pickup' then s.pickup else s.dropoff end
   from public.academyos_transport_allocations a join public.academyos_transport_stops s
    on s.route_id=a.route_id and s.id=case direction_value when 'pickup' then a.pickup_id else a.dropoff_id end
   where a.workspace_id=p_workspace and a.route_id=p_route
    and public.academyos_certificate_campus(school,a.student_id)->>'id'=route.campus_id
    and exists(select 1 from jsonb_array_elements(school->'students') student where student->>'id'=a.student_id);
  return;
 end if;

 if trip.id is null then raise exception using errcode='22023',message='Choose a trip on this route.'; end if;
 if p_action='complete' and trip.completed_at is not null and trip.completed_by=p_actor then return; end if;
 if trip.completed_at is not null then raise exception using errcode='40001',message='This trip is already complete.'; end if;

 if p_action='complete' then
  if trip.revision is distinct from expected then
   raise exception using errcode='40001',message='The trip roster changed. Review the latest marks before completing it.';
  end if;
  update public.academyos_transport_trips set completed_at=clock_timestamp(),completed_by=p_actor,revision=revision+1
   where workspace_id=p_workspace and id=p_trip;
  return;
 end if;

 select * into rider from public.academyos_transport_trip_riders where workspace_id=p_workspace and trip_id=p_trip
  and id=(p_values->>'riderId')::uuid;
 if not found or target_mark is null or not exists(select 1 from jsonb_array_elements(school->'students') s where s->>'id'=rider.student_id)
    or public.academyos_certificate_campus(school,rider.student_id)->>'id' is distinct from route.campus_id then
  raise exception using errcode='22023',message='Choose a student on the trip who is still enrolled at this campus.';
 end if;
 if (rider.marked_at is not null)=target_mark then return; end if;
 if rider.revision is distinct from expected then raise exception using errcode='40001',message='This student’s mark changed. Review the trip again.'; end if;
 update public.academyos_transport_trip_riders
  set marked_at=case when target_mark then clock_timestamp() end,marked_by=case when target_mark then p_actor end,revision=revision+1
  where workspace_id=p_workspace and trip_id=p_trip and id=rider.id;
 update public.academyos_transport_trips set revision=revision+1 where workspace_id=p_workspace and id=p_trip;
end;
$$;

revoke execute on function public.academyos_read_transport_trips(uuid,integer,text,uuid,uuid,integer),
 public.academyos_write_transport_trip(uuid,integer,uuid,text,uuid,uuid,text,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_transport_trips(uuid,integer,text,uuid,uuid,integer),
 public.academyos_write_transport_trip(uuid,integer,uuid,text,uuid,uuid,text,jsonb,date) to service_role;
notify pgrst,'reload schema';
commit;
