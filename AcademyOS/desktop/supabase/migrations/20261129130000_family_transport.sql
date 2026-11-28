begin;

create index academyos_transport_trip_riders_student
 on public.academyos_transport_trip_riders(workspace_id,student_id,trip_id);

create function public.academyos_family_transport(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_today date
) returns jsonb language sql stable security invoker set search_path='' as $$
 with access as materialized (
  select l.workspace_id,l.student_id,public.academyos_certificate_campus(w.configuration,l.student_id)->>'id' as campus_id
  from public.academyos_family_links l
  join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
  where l.id=p_link and l.role='guardian' and l.user_id=p_user and l.email=p_email
   and l.accepted_at is not null and l.revoked_at is null and p_today is not null
   and w.configuration->'brand'->'parentPortal'='true'::jsonb
   and exists(select 1 from jsonb_array_elements(w.configuration->'students') s where s->>'id'=l.student_id)
 ), assignment as (
  select jsonb_build_object('routeName',r.name,'routeCode',r.code,'active',r.active,
   'pickup',jsonb_build_object('name',ps.name,'landmark',ps.landmark,'time',to_char(ps.pickup,'HH24:MI')),
   'dropoff',jsonb_build_object('name',ds.name,'landmark',ds.landmark,'time',to_char(ds.dropoff,'HH24:MI'))) as data
  from access x
  join public.academyos_transport_allocations a on a.workspace_id=x.workspace_id and a.campus_id=x.campus_id and a.student_id=x.student_id
  join public.academyos_transport_routes r on r.workspace_id=a.workspace_id and r.campus_id=a.campus_id and r.id=a.route_id
  join public.academyos_transport_stops ps on ps.workspace_id=a.workspace_id and ps.route_id=r.id and ps.id=a.pickup_id
  join public.academyos_transport_stops ds on ds.workspace_id=a.workspace_id and ds.route_id=r.id and ds.id=a.dropoff_id
 ), today_runs as (
  select distinct on (t.direction) t.direction,
   jsonb_build_object('stopName',rider.stop_name,'markedAt',rider.marked_at,'completedAt',t.completed_at) as data
  from access x
  join public.academyos_transport_trip_riders rider on rider.workspace_id=x.workspace_id and rider.student_id=x.student_id
  join public.academyos_transport_trips t on t.workspace_id=rider.workspace_id and t.id=rider.trip_id
  where t.campus_id=x.campus_id and t.service_on=p_today
  -- A later unmarked run must not hide a confirmed pickup or drop-off from the same day.
  order by t.direction,rider.marked_at desc nulls last,t.started_at desc,t.id
 )
 select jsonb_build_object('today',p_today,'assignment',(select data from assignment),'runs',
  coalesce((select jsonb_object_agg(direction,data) from today_runs),'{}'::jsonb))
 from access;
$$;

revoke all on function public.academyos_family_transport(uuid,uuid,text,integer,date) from public,anon,authenticated;
grant execute on function public.academyos_family_transport(uuid,uuid,text,integer,date) to service_role;
notify pgrst,'reload schema';
commit;
