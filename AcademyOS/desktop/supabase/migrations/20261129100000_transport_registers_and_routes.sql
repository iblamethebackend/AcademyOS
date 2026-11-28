begin;

create table public.academyos_transport_vehicles (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 registration text not null check(length(btrim(registration)) between 1 and 32),
 vehicle_type text not null check(vehicle_type in ('bus','minibus','van','other')),
 capacity integer not null check(capacity between 1 and 1000),
 gps_reference text not null default '' check(length(gps_reference)<=80),
 fitness_until date,
 insurance_until date,
 pollution_until date,
 permit_until date,
 active boolean not null default true,
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 unique(workspace_id,campus_id,id)
);
create unique index academyos_transport_vehicle_registration
 on public.academyos_transport_vehicles(workspace_id,upper(regexp_replace(registration,'[[:space:]-]+','','g')));
create index academyos_transport_vehicle_campus on public.academyos_transport_vehicles(workspace_id,campus_id,registration,id);

create table public.academyos_transport_drivers (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 name text not null check(length(btrim(name)) between 1 and 100),
 phone text not null default '' check(length(phone)<=32),
 licence text not null check(length(btrim(licence)) between 1 and 48),
 licence_until date,
 verification_on date,
 active boolean not null default true,
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 unique(workspace_id,campus_id,id)
);
create unique index academyos_transport_driver_licence
 on public.academyos_transport_drivers(workspace_id,upper(regexp_replace(licence,'[[:space:]-]+','','g')));
create index academyos_transport_driver_campus on public.academyos_transport_drivers(workspace_id,campus_id,name,id);

create table public.academyos_transport_routes (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 code text not null check(length(btrim(code)) between 1 and 32),
 name text not null check(length(btrim(name)) between 1 and 100),
 vehicle_id uuid,
 driver_id uuid,
 active boolean not null default true,
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 unique(workspace_id,campus_id,id),
 foreign key(workspace_id,campus_id,vehicle_id) references public.academyos_transport_vehicles(workspace_id,campus_id,id),
 foreign key(workspace_id,campus_id,driver_id) references public.academyos_transport_drivers(workspace_id,campus_id,id)
);
create unique index academyos_transport_route_code on public.academyos_transport_routes(workspace_id,campus_id,upper(btrim(code)));
create index academyos_transport_route_vehicle on public.academyos_transport_routes(vehicle_id) where active and vehicle_id is not null;
create index academyos_transport_route_driver on public.academyos_transport_routes(driver_id) where active and driver_id is not null;

create table public.academyos_transport_stops (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 route_id uuid not null,
 position integer not null check(position between 1 and 60),
 name text not null check(length(btrim(name)) between 1 and 100),
 landmark text not null default '' check(length(landmark)<=180),
 pickup time,
 dropoff time,
 check(pickup is not null or dropoff is not null),
 unique(route_id,position) deferrable initially deferred,
 foreign key(workspace_id,campus_id,route_id) references public.academyos_transport_routes(workspace_id,campus_id,id) on delete cascade
);

alter table public.academyos_transport_vehicles enable row level security;
alter table public.academyos_transport_drivers enable row level security;
alter table public.academyos_transport_routes enable row level security;
alter table public.academyos_transport_stops enable row level security;
revoke all on public.academyos_transport_vehicles,public.academyos_transport_drivers,public.academyos_transport_routes,
 public.academyos_transport_stops from public,anon,authenticated,service_role;
grant select,insert,update(registration,vehicle_type,capacity,gps_reference,fitness_until,insurance_until,pollution_until,
 permit_until,active,revision,updated_at,updated_by) on public.academyos_transport_vehicles to service_role;
grant select,insert,update(name,phone,licence,licence_until,verification_on,active,revision,updated_at,updated_by)
 on public.academyos_transport_drivers to service_role;
grant select,insert,update(code,name,vehicle_id,driver_id,active,revision,updated_at,updated_by)
 on public.academyos_transport_routes to service_role;
grant select,insert,delete,update(position,name,landmark,pickup,dropoff) on public.academyos_transport_stops to service_role;

create function public.academyos_read_transport(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 records jsonb;
 has_more boolean;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Transport.'; end if;
 if p_member is null or p_view is null or p_view not in ('vehicles','drivers','routes','options')
    or p_page is null or p_page not between 0 and 10000 or p_query is null or length(p_query)>100
    or (p_view='options' and p_campus is null) then
  raise exception using errcode='22023',message='Choose a valid Transport view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;

 if p_view='options' then
  return jsonb_build_object('vehicles',(
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',registration,'active',active) order by registration,id),'[]')
   from public.academyos_transport_vehicles where workspace_id=p_workspace and campus_id=p_campus
  ),'drivers',(
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name,'active',active) order by name,id),'[]')
   from public.academyos_transport_drivers where workspace_id=p_workspace and campus_id=p_campus
  ));
 end if;

 with matching as (
  select v.id,v.active,v.registration label from public.academyos_transport_vehicles v
  where p_view='vehicles' and v.workspace_id=p_workspace and v.campus_id=any(campus_ids)
   and (p_campus is null or v.campus_id=p_campus) and strpos(lower(v.registration),lower(p_query))>0
  union all
  select d.id,d.active,d.name from public.academyos_transport_drivers d
  where p_view='drivers' and d.workspace_id=p_workspace and d.campus_id=any(campus_ids)
   and (p_campus is null or d.campus_id=p_campus) and strpos(lower(d.name),lower(p_query))>0
  union all
  select r.id,r.active,r.name from public.academyos_transport_routes r
  where p_view='routes' and r.workspace_id=p_workspace and r.campus_id=any(campus_ids)
   and (p_campus is null or r.campus_id=p_campus) and strpos(lower(r.code||' '||r.name),lower(p_query))>0
 ), visible as (
  select *,row_number() over(order by active desc,lower(label),id) as n from (
   select * from matching order by active desc,lower(label),id limit 21 offset p_page::bigint*20
  ) page
 ), details as (
  select n,case p_view when 'vehicles' then (
    select jsonb_build_object('id',v.id,'campusId',v.campus_id,'registration',v.registration,'type',v.vehicle_type,
     'capacity',v.capacity,'gpsReference',v.gps_reference,'fitnessUntil',v.fitness_until,'insuranceUntil',v.insurance_until,
     'pollutionUntil',v.pollution_until,'permitUntil',v.permit_until,'active',v.active,'revision',v.revision)
    from public.academyos_transport_vehicles v where v.id=m.id
   ) when 'drivers' then (
    select jsonb_build_object('id',d.id,'campusId',d.campus_id,'name',d.name,'phone',d.phone,'licence',d.licence,
     'licenceUntil',d.licence_until,'verificationOn',d.verification_on,'active',d.active,'revision',d.revision)
    from public.academyos_transport_drivers d where d.id=m.id
   ) else (
    select jsonb_build_object('id',r.id,'campusId',r.campus_id,'name',r.name,'code',r.code,'vehicleId',v.id,
     'vehicleLabel',v.registration,'driverId',d.id,'driverLabel',d.name,'active',r.active,'revision',r.revision,
     'stops',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'landmark',s.landmark,
       'pickup',coalesce(to_char(s.pickup,'HH24:MI'),''),'dropoff',coalesce(to_char(s.dropoff,'HH24:MI'),'')) order by s.position),'[]')
      from public.academyos_transport_stops s where s.route_id=r.id))
    from public.academyos_transport_routes r
    left join public.academyos_transport_vehicles v on v.id=r.vehicle_id
    left join public.academyos_transport_drivers d on d.id=r.driver_id
    where r.id=m.id
   ) end as item from visible m
 )
 select coalesce(jsonb_agg(item order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from details;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_transport(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_kind text,p_id uuid,p_values jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 school jsonb;
 campus text:=p_values->>'campusId';
 expected integer:=(p_values->>'revision')::integer;
 current_revision integer;
 active_value boolean:=(p_values->>'active')::boolean;
 vehicle_key uuid:=(p_values->>'vehicleId')::uuid;
 driver_key uuid:=(p_values->>'driverId')::uuid;
 stops jsonb:=p_values->'stops';
 stop jsonb;
 stop_ids uuid[];
 stop_id uuid;
 ordinal integer:=0;
begin
 -- Prevent assignments, status changes, and campus configuration edits from racing.
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Transport.'; end if;
 if p_member is null or p_actor is null or p_kind is null or p_kind not in ('vehicles','drivers','routes') or active_value is null then
  raise exception using errcode='22023',message='Choose a valid Transport record.';
 end if;

 if expected is not null then
  case p_kind
  when 'vehicles' then select campus_id,revision into campus,current_revision
   from public.academyos_transport_vehicles where id=p_id and workspace_id=p_workspace;
  when 'drivers' then select campus_id,revision into campus,current_revision
   from public.academyos_transport_drivers where id=p_id and workspace_id=p_workspace;
  else select campus_id,revision into campus,current_revision
   from public.academyos_transport_routes where id=p_id and workspace_id=p_workspace;
  end case;
 end if;
 if campus is null or not exists(select 1 from jsonb_array_elements(school->'campuses') c
  where c->>'id'=campus and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)) then
  raise exception using errcode='42501',message='Choose a record at a campus assigned to you.';
 end if;
 if expected is not null and current_revision is distinct from expected then
  raise exception using errcode='40001',message='This record changed. Reload Transport before saving.';
 end if;

 if p_kind='vehicles' then
  if not active_value and exists(select 1 from public.academyos_transport_routes where vehicle_id=p_id and active) then
   raise exception using errcode='40001',message='Reassign or pause the active routes using this vehicle first.';
  end if;
  if expected is null then
   insert into public.academyos_transport_vehicles(id,workspace_id,campus_id,registration,vehicle_type,capacity,
    gps_reference,fitness_until,insurance_until,pollution_until,permit_until,active,updated_by)
   values(p_id,p_workspace,campus,p_values->>'registration',p_values->>'type',(p_values->>'capacity')::integer,p_values->>'gpsReference',
    (p_values->>'fitnessUntil')::date,(p_values->>'insuranceUntil')::date,(p_values->>'pollutionUntil')::date,
    (p_values->>'permitUntil')::date,active_value,p_actor);
  else
   update public.academyos_transport_vehicles set registration=p_values->>'registration',vehicle_type=p_values->>'type',
    capacity=(p_values->>'capacity')::integer,gps_reference=p_values->>'gpsReference',fitness_until=(p_values->>'fitnessUntil')::date,
    insurance_until=(p_values->>'insuranceUntil')::date,pollution_until=(p_values->>'pollutionUntil')::date,permit_until=(p_values->>'permitUntil')::date,
    active=active_value,revision=revision+1,updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and id=p_id;
  end if;
  return;
 end if;

 if p_kind='drivers' then
  if not active_value and exists(select 1 from public.academyos_transport_routes where driver_id=p_id and active) then
   raise exception using errcode='40001',message='Reassign or pause the active routes using this driver first.';
  end if;
  if expected is null then
   insert into public.academyos_transport_drivers(id,workspace_id,campus_id,name,phone,licence,licence_until,verification_on,active,updated_by)
   values(p_id,p_workspace,campus,p_values->>'name',p_values->>'phone',p_values->>'licence',(p_values->>'licenceUntil')::date,
    (p_values->>'verificationOn')::date,active_value,p_actor);
  else
   update public.academyos_transport_drivers set name=p_values->>'name',phone=p_values->>'phone',licence=p_values->>'licence',
    licence_until=(p_values->>'licenceUntil')::date,verification_on=(p_values->>'verificationOn')::date,
    active=active_value,revision=revision+1,updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and id=p_id;
  end if;
  return;
 end if;

 if vehicle_key is not null and not exists(select 1 from public.academyos_transport_vehicles
  where workspace_id=p_workspace and campus_id=campus and id=vehicle_key and (active or not active_value)) then
  raise exception using errcode='22023',message='Choose an available vehicle at this campus.';
 end if;
 if driver_key is not null and not exists(select 1 from public.academyos_transport_drivers
  where workspace_id=p_workspace and campus_id=campus and id=driver_key and (active or not active_value)) then
  raise exception using errcode='22023',message='Choose an available driver at this campus.';
 end if;
 if jsonb_typeof(stops) is distinct from 'array' then
  raise exception using errcode='22023',message='Enter the route stops in order.';
 end if;
 if jsonb_array_length(stops) not between 1 and 60 then
  raise exception using errcode='22023',message='Add between 1 and 60 stops.';
 end if;
 select array_agg((s->>'id')::uuid) into stop_ids from jsonb_array_elements(stops) s;
 if array_position(stop_ids,null) is not null or cardinality(stop_ids)<>(select count(distinct x) from unnest(stop_ids) x) then
  raise exception using errcode='22023',message='Each stop needs its own record.';
 end if;

 if expected is null then
  insert into public.academyos_transport_routes(id,workspace_id,campus_id,code,name,vehicle_id,driver_id,active,updated_by)
  values(p_id,p_workspace,campus,p_values->>'code',p_values->>'name',vehicle_key,driver_key,active_value,p_actor);
 else
  update public.academyos_transport_routes set code=p_values->>'code',name=p_values->>'name',vehicle_id=vehicle_key,driver_id=driver_key,
   active=active_value,revision=revision+1,updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and id=p_id;
 end if;

 delete from public.academyos_transport_stops where workspace_id=p_workspace and route_id=p_id and id<>all(stop_ids);
 for stop in select value from jsonb_array_elements(stops) loop
  ordinal:=ordinal+1;
  stop_id:=(stop->>'id')::uuid;
  insert into public.academyos_transport_stops as saved(id,workspace_id,campus_id,route_id,position,name,landmark,pickup,dropoff)
  values(stop_id,p_workspace,campus,p_id,ordinal,stop->>'name',stop->>'landmark',(stop->>'pickup')::time,(stop->>'dropoff')::time)
  on conflict(id) do update set position=excluded.position,name=excluded.name,landmark=excluded.landmark,pickup=excluded.pickup,dropoff=excluded.dropoff
  where saved.workspace_id=p_workspace and saved.route_id=p_id;
  if not found then raise exception using errcode='22023',message='Choose stops belonging to this route.'; end if;
 end loop;
end;
$$;

revoke execute on function public.academyos_read_transport(uuid,integer,text,text,text,text,integer),
 public.academyos_write_transport(uuid,integer,uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_transport(uuid,integer,text,text,text,text,integer),
 public.academyos_write_transport(uuid,integer,uuid,text,text,uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
