begin;

alter table public.academyos_transport_stops add constraint academyos_transport_stop_route_key unique(route_id,id);

create table public.academyos_transport_allocations (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 route_id uuid not null,
 student_id text not null check(length(student_id) between 1 and 64),
 pickup_id uuid not null,
 dropoff_id uuid not null,
 revision integer not null default 1 check(revision>0),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique(workspace_id,student_id),
 foreign key(workspace_id,campus_id,route_id) references public.academyos_transport_routes(workspace_id,campus_id,id) on delete cascade,
 foreign key(route_id,pickup_id) references public.academyos_transport_stops(route_id,id),
 foreign key(route_id,dropoff_id) references public.academyos_transport_stops(route_id,id)
);

create index academyos_transport_allocations_route on public.academyos_transport_allocations(route_id,id);
create index academyos_transport_allocations_pickup on public.academyos_transport_allocations(route_id,pickup_id);
create index academyos_transport_allocations_dropoff on public.academyos_transport_allocations(route_id,dropoff_id);
alter table public.academyos_transport_allocations enable row level security;
revoke all on public.academyos_transport_allocations from public,anon,authenticated,service_role;
grant select,insert,delete,update(pickup_id,dropoff_id,revision,updated_by,updated_at) on public.academyos_transport_allocations to service_role;

-- Route edits replace the submitted stop list. The foreign keys protect referenced stops from deletion.
-- A stop can still serve the opposite direction after an edit, so check removal of individual timings separately.
create function public.academyos_check_allocated_stop()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if (new.pickup is null and old.pickup is not null and exists(
   select 1 from public.academyos_transport_allocations a where a.route_id=old.route_id and a.pickup_id=old.id
 )) or (new.dropoff is null and old.dropoff is not null and exists(
   select 1 from public.academyos_transport_allocations a where a.route_id=old.route_id and a.dropoff_id=old.id
 )) then
  raise exception using errcode='40001',message='Move the students assigned to this stop before removing its pickup or drop-off time.';
 end if;
 return new;
end;
$$;
create trigger academyos_check_allocated_stop before update of pickup,dropoff on public.academyos_transport_stops
 for each row execute function public.academyos_check_allocated_stop();
revoke execute on function public.academyos_check_allocated_stop() from public,anon,authenticated;
grant execute on function public.academyos_check_allocated_stop() to service_role;

create function public.academyos_read_transport_allocations(
 p_workspace uuid,p_revision integer,p_member text,p_route uuid,p_view text,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 route public.academyos_transport_routes;
 records jsonb;
 stops jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the route.'; end if;
 if p_member is null or p_view is null or p_view not in ('roster','students')
    or p_page is null or p_page not between 0 and 10000 or p_query is null or length(p_query)>100 then
  raise exception using errcode='22023',message='Choose a valid allocation view.';
 end if;
 select * into route from public.academyos_transport_routes where workspace_id=p_workspace and id=p_route;
 if not found or not exists(select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=route.campus_id
  and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)) then
  raise exception using errcode='42501',message='Choose a route at a campus assigned to you.';
 end if;

 if p_view='students' then
  if not route.active or length(p_query)<2 then return jsonb_build_object('records','[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'reference',b.reference,
   'allocated',a.id is not null) order by lower(b.name),b.id),'[]') into records
  from public.academyos_department_asset_borrowers(school,route.campus_id,'student',p_query,null) b
  left join public.academyos_transport_allocations a
   on a.workspace_id=p_workspace and a.student_id=b.id and a.campus_id=route.campus_id;
  return jsonb_build_object('records',records);
 end if;

 with scoped as (
  select a.id,a.revision,a.pickup_id,a.dropoff_id,
   case when public.academyos_certificate_campus(school,a.student_id)->>'id'=route.campus_id then s->>'name' end student_name,
   case when public.academyos_certificate_campus(school,a.student_id)->>'id'=route.campus_id then s->>'admissionNo' end reference
  from public.academyos_transport_allocations a
  left join jsonb_array_elements(school->'students') s on s->>'id'=a.student_id
  where a.workspace_id=p_workspace and a.route_id=p_route
 ), visible as (
  select * from scoped order by lower(student_name) nulls last,id limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by lower(student_name) nulls last,id) n from visible
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'studentName',student_name,'reference',reference,
  'pickupId',pickup_id,'dropoffId',dropoff_id) order by n) filter(where n<=20),'[]'),count(*)>20
 into records,has_more from numbered;

 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'landmark',s.landmark,
  'pickup',coalesce(to_char(s.pickup,'HH24:MI'),''),'dropoff',coalesce(to_char(s.dropoff,'HH24:MI'),'')) order by s.position),'[]')
 into stops from public.academyos_transport_stops s where s.workspace_id=p_workspace and s.route_id=p_route;
 return jsonb_build_object('records',records,'stops',stops,'active',route.active,'hasMore',has_more);
end;
$$;

create function public.academyos_write_transport_allocation(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_route uuid,p_id uuid,p_action text,p_values jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 school jsonb;
 route public.academyos_transport_routes;
 allocation public.academyos_transport_allocations;
 prior public.academyos_transport_allocations;
 student_key text;
 pickup_key uuid:=(p_values->>'pickupId')::uuid;
 dropoff_key uuid:=(p_values->>'dropoffId')::uuid;
 expected integer:=(p_values->>'revision')::integer;
begin
 -- Use the same workspace lock as route edits and roster updates.
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the route.'; end if;
 if p_actor is null or p_member is null or p_action is null or p_action not in ('assign','edit','remove') then
  raise exception using errcode='22023',message='Choose a valid allocation action.';
 end if;
 select * into route from public.academyos_transport_routes where workspace_id=p_workspace and id=p_route;
 if not found or not exists(select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=route.campus_id
  and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)) then
  raise exception using errcode='42501',message='Choose a route at a campus assigned to you.';
 end if;

 if p_action in ('edit','remove') then
  select * into allocation from public.academyos_transport_allocations
   where workspace_id=p_workspace and route_id=p_route and id=p_id;
  if not found or allocation.revision is distinct from expected then
   raise exception using errcode='40001',message='This allocation changed. Reload the route roster.';
  end if;
  if p_action='remove' then
   delete from public.academyos_transport_allocations where workspace_id=p_workspace and route_id=p_route and id=p_id;
   return;
  end if;
 end if;

 if not route.active then raise exception using errcode='22023',message='Activate this route before adding or editing allocations.'; end if;
 student_key:=case when p_action='assign' then p_values->>'studentId' else allocation.student_id end;
 if student_key is null or not exists(
   select 1 from jsonb_array_elements(school->'students') s where s->>'id'=student_key
 ) or public.academyos_certificate_campus(school,student_key)->>'id' is distinct from route.campus_id then
  raise exception using errcode='22023',message='Choose a student enrolled at this route’s campus.';
 end if;
 if not exists(select 1 from public.academyos_transport_stops where workspace_id=p_workspace and route_id=p_route
  and id=pickup_key and pickup is not null) or not exists(select 1 from public.academyos_transport_stops
  where workspace_id=p_workspace and route_id=p_route and id=dropoff_key and dropoff is not null) then
  raise exception using errcode='22023',message='Choose a timed pickup stop and drop-off stop on this route.';
 end if;

 if p_action='assign' then
  select * into prior from public.academyos_transport_allocations where workspace_id=p_workspace and student_id=student_key;
  if found then
   if (prior.id,prior.route_id,prior.pickup_id,prior.dropoff_id,prior.updated_by)
      is not distinct from (p_id,p_route,pickup_key,dropoff_key,p_actor) then return; end if;
   if prior.campus_id=route.campus_id then
    raise exception using errcode='40001',message='This student is already allocated. Remove the existing allocation before assigning a different route.';
   end if;
   -- Current enrollment is verified above. A transfer makes the allocation at the old campus obsolete.
   delete from public.academyos_transport_allocations where workspace_id=p_workspace and id=prior.id;
  end if;
  insert into public.academyos_transport_allocations(id,workspace_id,campus_id,route_id,student_id,pickup_id,dropoff_id,updated_by)
  values(p_id,p_workspace,route.campus_id,p_route,student_key,pickup_key,dropoff_key,p_actor);
 else
  update public.academyos_transport_allocations set pickup_id=pickup_key,dropoff_id=dropoff_key,
   revision=revision+1,updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and route_id=p_route and id=p_id;
 end if;
end;
$$;

revoke execute on function public.academyos_read_transport_allocations(uuid,integer,text,uuid,text,text,integer),
 public.academyos_write_transport_allocation(uuid,integer,uuid,text,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_transport_allocations(uuid,integer,text,uuid,text,text,integer),
 public.academyos_write_transport_allocation(uuid,integer,uuid,text,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
