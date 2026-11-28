begin;

create table public.academyos_transport_alerts (
 id uuid primary key default gen_random_uuid(),
 family_link_id uuid not null references public.academyos_family_links(id) on delete cascade,
 rider_id uuid not null references public.academyos_transport_trip_riders(id) on delete cascade,
 state text not null check(state in ('marked','withdrawn')),
 event_at timestamptz not null,
 seen_at timestamptz,
 revision integer not null default 1 check(revision>0),
 unique(family_link_id,rider_id)
);
create index academyos_transport_alerts_feed on public.academyos_transport_alerts(family_link_id,event_at desc,id);
create index academyos_transport_alerts_rider on public.academyos_transport_alerts(rider_id);
alter table public.academyos_transport_alerts enable row level security;
revoke all on public.academyos_transport_alerts from public,anon,authenticated,service_role;
grant select,insert,update(state,event_at,seen_at,revision) on public.academyos_transport_alerts to service_role;

-- Write the alert in the same transaction as the trip mark. A retried mark does not create a second alert.
create function public.academyos_notify_transport_guardians()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.marked_at is not distinct from old.marked_at then return new; end if;
 if new.marked_at is null then
  update public.academyos_transport_alerts set state='withdrawn',event_at=clock_timestamp(),seen_at=null,revision=revision+1
  where rider_id=new.id and state='marked';
 else
  insert into public.academyos_transport_alerts(family_link_id,rider_id,state,event_at)
   select l.id,new.id,'marked',new.marked_at
   from public.academyos_family_links l
   join public.academyos_workspaces w on w.id=l.workspace_id
   where l.workspace_id=new.workspace_id and l.student_id=new.student_id and l.role='guardian'
    and l.accepted_at is not null and l.revoked_at is null and l.user_id is not null
    and w.configuration->'brand'->'parentPortal'='true'::jsonb
  on conflict(family_link_id,rider_id) do update set state='marked',event_at=excluded.event_at,
   seen_at=null,revision=academyos_transport_alerts.revision+1;
 end if;
 return new;
end;
$$;
create trigger academyos_transport_guardian_alert after update of marked_at on public.academyos_transport_trip_riders
 for each row execute function public.academyos_notify_transport_guardians();

create function public.academyos_transport_alert_scope(p_link uuid,p_user uuid,p_email text,p_revision integer)
returns table(workspace_id uuid,student_id text,campus_id text) language sql stable security invoker set search_path='' as $$
 select l.workspace_id,l.student_id,public.academyos_certificate_campus(w.configuration,l.student_id)->>'id'
 from public.academyos_family_links l
 join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
 where l.id=p_link and l.role='guardian' and l.user_id=p_user and l.email=p_email
  and l.accepted_at is not null and l.revoked_at is null
  and w.configuration->'brand'->'parentPortal'='true'::jsonb
  and exists(select 1 from jsonb_array_elements(w.configuration->'students') s where s->>'id'=l.student_id);
$$;

create function public.academyos_read_transport_alerts(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_page integer
) returns jsonb language sql stable security invoker set search_path='' as $$
 with access as materialized (
  select * from public.academyos_transport_alert_scope(p_link,p_user,p_email,p_revision)
  where p_page between 0 and 10000
 ), matching as (
  select a.id,a.state,a.event_at,a.seen_at,a.revision,t.direction,rider.stop_name
  from access x
  join public.academyos_transport_alerts a on a.family_link_id=p_link
  join public.academyos_transport_trip_riders rider on rider.workspace_id=x.workspace_id and rider.student_id=x.student_id and rider.id=a.rider_id
  join public.academyos_transport_trips t on t.workspace_id=rider.workspace_id and t.id=rider.trip_id and t.campus_id=x.campus_id
 ), visible as (
  select *,row_number() over(order by event_at desc,id) n
  from (select * from matching order by event_at desc,id limit 21 offset greatest(0,least(p_page,10000))::bigint*20) page
 )
 select jsonb_build_object('records',coalesce((
  select jsonb_agg(jsonb_build_object('id',id,'direction',direction,'state',state,
   'at',event_at,'stopName',stop_name,'unread',seen_at is null,'revision',revision) order by n) from visible where n<=20
 ),'[]'::jsonb),'hasMore',(select count(*)>20 from visible),'unread',(select count(*) from matching where seen_at is null))
 from access;
$$;

create function public.academyos_see_transport_alert(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_alert uuid,p_alert_revision integer
) returns boolean language sql volatile security invoker set search_path='' as $$
 with changed as (
  update public.academyos_transport_alerts a set seen_at=coalesce(a.seen_at,clock_timestamp())
  from public.academyos_transport_alert_scope(p_link,p_user,p_email,p_revision) x
  join public.academyos_transport_trip_riders rider on rider.workspace_id=x.workspace_id and rider.student_id=x.student_id
  join public.academyos_transport_trips t on t.workspace_id=rider.workspace_id and t.id=rider.trip_id and t.campus_id=x.campus_id
  where a.id=p_alert and a.family_link_id=p_link and a.rider_id=rider.id and a.revision=p_alert_revision
  returning a.id
 )
 select exists(select 1 from changed);
$$;

revoke execute on function public.academyos_notify_transport_guardians(),
 public.academyos_transport_alert_scope(uuid,uuid,text,integer),public.academyos_read_transport_alerts(uuid,uuid,text,integer,integer),
 public.academyos_see_transport_alert(uuid,uuid,text,integer,uuid,integer) from public,anon,authenticated;
grant execute on function public.academyos_notify_transport_guardians(),
 public.academyos_transport_alert_scope(uuid,uuid,text,integer),public.academyos_read_transport_alerts(uuid,uuid,text,integer,integer),
 public.academyos_see_transport_alert(uuid,uuid,text,integer,uuid,integer) to service_role;
notify pgrst,'reload schema';
commit;
