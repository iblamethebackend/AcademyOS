begin;

-- Both departments use the same venue IDs and workspace lock, including conflicts with fixtures.
alter table public.academyos_sports_venues drop constraint academyos_sports_venues_kind_check,
 add constraint academyos_sports_venues_kind_check check(kind in ('ground','court','indoor','hall','room'));
alter table public.academyos_sports_bookings drop constraint academyos_sports_bookings_activity_check,
 add constraint academyos_sports_bookings_activity_check
 check(activity in ('pe','training','event','maintenance','school_event','meeting','room_maintenance'));

drop function public.academyos_read_sports_bookings(uuid,integer,text,text,date,integer);
drop function public.academyos_write_sports_booking(uuid,integer,uuid,text,text,uuid,jsonb);

create function public.academyos_read_sports_bookings(
 p_workspace uuid,p_revision integer,p_member text,p_campus text,p_date date,p_page integer,p_department text default 'sports'
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 venues jsonb;
 records jsonb;
 has_more boolean;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the booking calendar.'; end if;
 if p_department is null or p_department not in ('sports','facilities') then
  raise exception using errcode='22023',message='Choose a valid booking calendar.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'campusId',v.campus_id,'name',v.name,'kind',v.kind)
  order by v.name_key,v.id),'[]') into venues from public.academyos_sports_venues v
 where v.workspace_id=p_workspace and v.campus_id=any(campus_ids) and (p_campus is null or v.campus_id=p_campus)
  and (p_department='sports' or v.kind in ('indoor','hall','room'));

 with visible_venues as materialized (
  select * from public.academyos_sports_venues v
  where v.workspace_id=p_workspace and v.campus_id=any(campus_ids) and (p_campus is null or v.campus_id=p_campus)
  and (p_department='sports' or v.kind in ('indoor','hall','room'))
 ), slots as (
  select b.id,b.campus_id as "campusId",b.venue_id as "venueId",v.name as venue,b.booking_date as date,
   b.starts_at,b.ends_at,b.activity,
   case when p_member is not null and (p_department='facilities')=(b.activity in ('school_event','meeting','room_maintenance')) then b.title end as title,b.revision
  from visible_venues v join public.academyos_sports_bookings b on b.workspace_id=v.workspace_id and b.campus_id=v.campus_id and b.venue_id=v.id
  where b.booking_date=p_date and b.cancelled_at is null
  union all
  select f.id,f.campus_id,v.id,v.name,f.fixture_date,f.starts_at,f.ends_at,'fixture',case when p_department='sports' then t.name||' vs '||f.opponent end,null
  from visible_venues v join public.academyos_sports_fixtures f on f.workspace_id=v.workspace_id and f.campus_id=v.campus_id
   and public.academyos_sports_venue_key(f.venue)=v.name_key
  join public.academyos_sports_teams t on t.workspace_id=f.workspace_id and t.campus_id=f.campus_id and t.id=f.team_id
  where f.fixture_date=p_date and f.status<>'cancelled'
 ), visible as (
  select * from slots order by starts_at,venue,activity,id limit 31 offset p_page::bigint*30
 ), numbered as (
  select *,row_number() over(order by starts_at,venue,activity,id) n from visible
 )
 select coalesce(jsonb_agg(to_jsonb(v)-'n'-'starts_at'-'ends_at'||
  jsonb_build_object('startsAt',to_char(v.starts_at,'HH24:MI'),'endsAt',to_char(v.ends_at,'HH24:MI')) order by n)
  filter(where n<=30),'[]'),count(*)>30 into records,has_more from numbered v;

 return jsonb_build_object('campuses',campuses,'venues',venues,'records',records,'hasMore',has_more,'day',p_date);
end;
$$;

create function public.academyos_write_sports_booking(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_department text default 'sports'
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 campus text;
 venue public.academyos_sports_venues;
 booking public.academyos_sports_bookings;
 day_value date;
 start_value time;
 end_value time;
 activity_value text:=p_values->>'activity';
 title_value text:=p_values->>'title';
 expected_revision integer:=(p_values->>'revision')::integer;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the booking calendar.'; end if;
 if p_department is null or p_department not in ('sports','facilities') then
  raise exception using errcode='22023',message='Choose a valid booking calendar.';
 end if;
 if p_action not in ('register_venue','book_venue','edit_booking','cancel_booking') then
  raise exception using errcode='22023',message='Choose a valid venue action.';
 end if;

 if p_action='register_venue' then
  campus:=p_values->>'campusId';
 elsif p_action='book_venue' then
  select * into venue from public.academyos_sports_venues where workspace_id=p_workspace and id=(p_values->>'venueId')::uuid;
  campus:=venue.campus_id;
 else
  select * into booking from public.academyos_sports_bookings where workspace_id=p_workspace and id=p_id;
  campus:=booking.campus_id;
 end if;

 if p_member is null or campus is null or not exists (
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose a venue or booking at a campus assigned to you.'; end if;

 if p_action in ('edit_booking','cancel_booking') and
    (p_department='facilities')<>(booking.activity in ('school_event','meeting','room_maintenance')) then
  raise exception using errcode='42501',message='This booking is managed by another department.';
 end if;

 if p_action='register_venue' then
  if p_department='facilities' and (p_values->>'kind' is null or p_values->>'kind' not in ('hall','room')) then
   raise exception using errcode='22023',message='Choose hall or room.';
  end if;
  insert into public.academyos_sports_venues(id,workspace_id,campus_id,name,kind,created_by)
   values(p_id,p_workspace,campus,p_values->>'name',p_values->>'kind',p_actor) on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_sports_venues v
   where v.id=p_id and v.workspace_id=p_workspace and v.campus_id=campus and v.name=p_values->>'name'
    and v.kind=p_values->>'kind' and v.created_by=p_actor) then raise unique_violation; end if;
  return;
 end if;

 if p_action='cancel_booking' then
  if booking.cancelled_at is not null then return; end if;
  if booking.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This booking changed. Reload before cancelling it.';
  end if;
  update public.academyos_sports_bookings set cancelled_at=now(),revision=revision+1,updated_by=p_actor,updated_at=now()
   where id=p_id and workspace_id=p_workspace;
  return;
 end if;

 if p_action='edit_booking' then
  if booking.cancelled_at is not null then
   raise exception using errcode='40001',message='This booking was cancelled. Reload the schedule.';
  end if;
  select * into venue from public.academyos_sports_venues
   where workspace_id=p_workspace and campus_id=campus and id=(p_values->>'venueId')::uuid;
  if not found then raise exception using errcode='22023',message='Choose a venue at the same campus.'; end if;
 end if;

 if activity_value is null or (p_department='facilities' and
    (venue.kind not in ('indoor','hall','room') or activity_value not in ('school_event','meeting','room_maintenance')))
    or (p_department='sports' and activity_value not in ('pe','training','event','maintenance')) then
  raise exception using errcode='22023',message='Choose a space and activity available to your department.';
 end if;

 day_value:=(p_values->>'date')::date;
 start_value:=(p_values->>'startsAt')::time;
 end_value:=(p_values->>'endsAt')::time;
 if exists(select 1 from public.academyos_sports_bookings b where b.id=p_id and b.workspace_id=p_workspace
  and b.venue_id=venue.id and b.booking_date=day_value and b.starts_at=start_value and b.ends_at=end_value
  and b.activity=activity_value and b.title=title_value and b.cancelled_at is null
  and (p_action='edit_booking' or b.created_by=p_actor)) then return; end if;

 if p_action='edit_booking' and booking.revision is distinct from expected_revision then
  raise exception using errcode='40001',message='This booking changed. Reload before editing it.';
 end if;
 if exists(
  select 1 from public.academyos_sports_bookings b where b.workspace_id=p_workspace and b.campus_id=campus and b.venue_id=venue.id
   and b.id<>p_id and b.cancelled_at is null and b.booking_date=day_value and b.starts_at<end_value and b.ends_at>start_value
 ) or exists(
  select 1 from public.academyos_sports_fixtures f where f.workspace_id=p_workspace and f.campus_id=campus
   and public.academyos_sports_venue_key(f.venue)=venue.name_key and f.status<>'cancelled' and f.fixture_date=day_value
   and f.starts_at<end_value and f.ends_at>start_value
 ) then raise exception using errcode='40001',message='This venue is already booked at that time.'; end if;

 if p_action='book_venue' then
  insert into public.academyos_sports_bookings(id,workspace_id,campus_id,venue_id,booking_date,starts_at,ends_at,activity,title,created_by,updated_by)
   values(p_id,p_workspace,campus,venue.id,day_value,start_value,end_value,activity_value,title_value,p_actor,p_actor);
 else
  update public.academyos_sports_bookings set venue_id=venue.id,booking_date=day_value,starts_at=start_value,ends_at=end_value,
   activity=activity_value,title=title_value,revision=revision+1,updated_by=p_actor,updated_at=now()
   where id=p_id and workspace_id=p_workspace;
 end if;
end;
$$;

revoke execute on function public.academyos_read_sports_bookings(uuid,integer,text,text,date,integer,text), public.academyos_write_sports_booking(uuid,integer,uuid,text,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.academyos_read_sports_bookings(uuid,integer,text,text,date,integer,text), public.academyos_write_sports_booking(uuid,integer,uuid,text,text,uuid,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
