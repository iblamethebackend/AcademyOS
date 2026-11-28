begin;

alter table public.academyos_transport_trips
 add constraint academyos_transport_trips_route_key unique(workspace_id,campus_id,route_id,id);

create table public.academyos_transport_incidents (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 route_id uuid not null,
 trip_id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 100),
 details text not null check(length(btrim(details)) between 1 and 1200),
 location text not null default '' check(length(location)<=160),
 kind text not null check(kind in ('delay','breakdown','safety','other')),
 severity text not null check(severity in ('standard','urgent')),
 route_name text not null,
 route_code text not null,
 campus_name text not null,
 reported_at timestamptz not null default now(),
 reported_by uuid references auth.users(id) on delete set null,
 acknowledged_at timestamptz,
 acknowledged_by uuid references auth.users(id) on delete set null,
 foreign key(workspace_id,campus_id,route_id,trip_id) references public.academyos_transport_trips(workspace_id,campus_id,route_id,id) on delete cascade
);
create index academyos_transport_incident_trip on public.academyos_transport_incidents(workspace_id,trip_id,reported_at desc,id);
create index academyos_transport_incident_inbox on public.academyos_transport_incidents(workspace_id,reported_at desc,id);
create index academyos_transport_incident_unacknowledged on public.academyos_transport_incidents(workspace_id,campus_id,reported_at desc,id)
 where acknowledged_at is null;
alter table public.academyos_transport_incidents enable row level security;
revoke all on public.academyos_transport_incidents from public,anon,authenticated,service_role;
grant select,insert,update(acknowledged_at,acknowledged_by) on public.academyos_transport_incidents to service_role;

create function public.academyos_read_transport_incidents(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_audience text,p_view text,p_trip uuid,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 campus_ids text[];
 topics jsonb;
 records jsonb;
 has_more boolean;
 outstanding bigint;
 urgent bigint;
 latest jsonb;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload transport incidents.'; end if;
 if p_actor is null or p_member is null or p_view is null or p_view not in ('trip','inbox','banner')
    or p_audience is null or p_audience not in ('transport','director','principal')
    or (p_view='trip')<>(p_audience='transport') or (p_view='trip')<>(p_trip is not null)
    or p_filter is null or p_filter not in ('outstanding','all') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid incident view.';
 end if;
 if p_audience<>'transport' and public.academyos_approval_member(
  p_workspace,school,p_actor,initcap(p_audience),p_member) is null then
  raise exception using errcode='42501',message='Your role cannot review these incidents.';
 end if;
 select coalesce(array_agg(c),array[]::text[]) into campus_ids
  from public.academyos_approval_campuses(school,p_member) c;
 if p_view='trip' and not exists(select 1 from public.academyos_transport_trips
  where workspace_id=p_workspace and id=p_trip and campus_id=any(campus_ids)) then
  raise exception using errcode='42501',message='Choose a trip at a campus assigned to you.';
 end if;

 if p_view='banner' then
  select count(*),count(*) filter(where i.severity='urgent') into outstanding,urgent
  from public.academyos_transport_incidents i
  where i.workspace_id=p_workspace and i.acknowledged_at is null and (p_audience='director' or i.campus_id=any(campus_ids));
  select jsonb_build_object('title',i.title,'routeName',i.route_name,'severity',i.severity) into latest
  from public.academyos_transport_incidents i
  where i.workspace_id=p_workspace and i.acknowledged_at is null and (p_audience='director' or i.campus_id=any(campus_ids))
  order by (i.severity='urgent') desc,i.reported_at desc,i.id limit 1;
  if p_audience='director' then
   topics:=jsonb_build_array('transport-incidents:'||p_workspace::text);
  else
   select coalesce(jsonb_agg('transport-incidents:'||p_workspace::text||':'||c order by c),'[]') into topics from unnest(campus_ids) c;
  end if;
  return jsonb_build_object('outstanding',outstanding,'urgent',urgent,'topics',topics,'latest',latest);
 end if;

 with visible as (
  select i.*,t.direction,t.service_on
  from public.academyos_transport_incidents i
  join public.academyos_transport_trips t on t.workspace_id=i.workspace_id and t.id=i.trip_id
  where i.workspace_id=p_workspace
   and (p_audience='director' or i.campus_id=any(campus_ids))
   and (p_trip is null or i.trip_id=p_trip)
   and (p_view='trip' or p_filter='all' or i.acknowledged_at is null)
  order by (i.acknowledged_at is null) desc,(i.severity='urgent') desc,i.reported_at desc,i.id
  limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by (acknowledged_at is null) desc,(severity='urgent') desc,reported_at desc,id) n from visible
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'details',details,'location',location,'kind',kind,'severity',severity,
  'routeName',route_name,'routeCode',route_code,'campusName',campus_name,'direction',direction,'serviceOn',service_on,
  'reportedAt',reported_at,'acknowledgedAt',acknowledged_at) order by n) filter(where n<=20),'[]'),count(*)>20
  into records,has_more from numbered;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_transport_incident(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_audience text,p_action text,p_id uuid,p_trip uuid,p_values jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 school jsonb;
 route public.academyos_transport_routes;
 trip public.academyos_transport_trips;
 incident public.academyos_transport_incidents;
 campus_label text;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload transport incidents.'; end if;
 if p_actor is null or p_member is null or p_audience is null or p_action is null
    or not ((p_action='report' and p_audience='transport') or (p_action='acknowledge' and p_audience in ('director','principal'))) then
  raise exception using errcode='42501',message='Your role cannot perform this incident action.';
 end if;

 if p_action='report' then
  select * into trip from public.academyos_transport_trips where workspace_id=p_workspace and id=p_trip;
  if not found or trip.campus_id not in (select public.academyos_approval_campuses(school,p_member)) then
   raise exception using errcode='42501',message='Choose a trip at a campus assigned to you.';
  end if;
  select * into route from public.academyos_transport_routes where workspace_id=p_workspace and id=trip.route_id;
  select coalesce(nullif(c->>'name',''),trip.campus_id) into campus_label from jsonb_array_elements(school->'campuses') c
   where c->>'id'=trip.campus_id;
  insert into public.academyos_transport_incidents(id,workspace_id,campus_id,route_id,trip_id,title,details,location,
   kind,severity,route_name,route_code,campus_name,reported_by)
  values(p_id,p_workspace,trip.campus_id,route.id,trip.id,p_values->>'title',p_values->>'details',p_values->>'location',
   p_values->>'kind',p_values->>'severity',route.name,route.code,campus_label,p_actor)
  on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_transport_incidents i
    where i.id=p_id and i.workspace_id=p_workspace and i.trip_id=p_trip and i.reported_by=p_actor
     and (i.title,i.details,i.location,i.kind,i.severity)=(p_values->>'title',p_values->>'details',p_values->>'location',
      p_values->>'kind',p_values->>'severity')) then raise unique_violation; end if;
  return;
 end if;

 select * into incident from public.academyos_transport_incidents where workspace_id=p_workspace and id=p_id;
 if not found or public.academyos_approval_member(p_workspace,school,p_actor,initcap(p_audience),p_member) is null
    or (p_audience='principal' and incident.campus_id not in (select public.academyos_approval_campuses(school,p_member))) then
  raise exception using errcode='42501',message='Your role cannot acknowledge this incident.';
 end if;
 update public.academyos_transport_incidents set acknowledged_at=clock_timestamp(),acknowledged_by=p_actor
  where workspace_id=p_workspace and id=p_id and acknowledged_at is null;
end;
$$;

-- A broadcast contains no incident details. The dashboard fetches them from the authenticated API.
create function public.academyos_broadcast_transport_incident()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
  begin
   perform realtime.send('{}'::jsonb,'changed','transport-incidents:'||new.workspace_id::text,true);
   perform realtime.send('{}'::jsonb,'changed','transport-incidents:'||new.workspace_id::text||':'||new.campus_id,true);
  exception when others then
   -- A temporary delivery failure must never discard a saved incident. The dashboard also refreshes from storage.
   raise warning 'Transport incident broadcast unavailable (%)',sqlstate;
  end;
 end if;
 return new;
end;
$$;
create trigger academyos_transport_incident_broadcast after insert or update of acknowledged_at on public.academyos_transport_incidents
 for each row execute function public.academyos_broadcast_transport_incident();

-- Expose only a membership boolean for the caller's own authenticated identity.
create function public.academyos_can_receive_transport_incidents(p_topic text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
 prefix constant text:='transport-incidents:';
 actor uuid:=auth.uid();
 suffix text;
 school_key text;
 campus text;
 audience text;
 school jsonb;
 actor_email text;
begin
 if actor is null or p_topic is null or left(p_topic,length(prefix))<>prefix then return false; end if;
 suffix:=substr(p_topic,length(prefix)+1);
 school_key:=split_part(suffix,':',1);
 if school_key !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return false; end if;
 campus:=nullif(substr(suffix,38),'');
 if campus is null and suffix<>school_key then return false; end if;
 audience:=case when campus is null then 'Director' else 'Principal' end;
 select lower(email) into actor_email from auth.users where id=actor and email_confirmed_at is not null;
 if actor_email is null then return false; end if;
 select configuration into school from public.academyos_workspaces where id=school_key::uuid;
 if not found then return false; end if;
 return exists(select 1 from jsonb_array_elements(school->'members') m
  where lower(m->>'email')=actor_email
   and public.academyos_approval_member(school_key::uuid,school,actor,audience,m->>'id') is not null
   and (campus is null or campus in (select public.academyos_approval_campuses(school,m->>'id'))));
end;
$$;

do $$
begin
 if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
  execute 'create policy academyos_transport_incident_receivers on realtime.messages for select to authenticated
   using (extension = ''broadcast'' and public.academyos_can_receive_transport_incidents((select realtime.topic())))';
 end if;
end;
$$;

revoke execute on function public.academyos_read_transport_incidents(uuid,integer,uuid,text,text,text,uuid,text,integer),
 public.academyos_write_transport_incident(uuid,integer,uuid,text,text,text,uuid,uuid,jsonb),
 public.academyos_broadcast_transport_incident(),public.academyos_can_receive_transport_incidents(text) from public,anon,authenticated;
grant execute on function public.academyos_read_transport_incidents(uuid,integer,uuid,text,text,text,uuid,text,integer),
 public.academyos_write_transport_incident(uuid,integer,uuid,text,text,text,uuid,uuid,jsonb),
 public.academyos_broadcast_transport_incident() to service_role;
grant execute on function public.academyos_can_receive_transport_incidents(text) to authenticated;
notify pgrst,'reload schema';
commit;
