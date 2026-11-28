begin;

create function public.academyos_sports_venue_key(p_name text)
returns text language sql immutable strict security invoker set search_path=''
as $$ select lower(btrim(regexp_replace(p_name,'[[:space:]]+',' ','g'))); $$;

create table public.academyos_sports_venues (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 100),
 name_key text generated always as (public.academyos_sports_venue_key(name)) stored check (name_key<>''),
 kind text not null check (kind in ('ground','court','indoor')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique (workspace_id,campus_id,id),
 unique (workspace_id,campus_id,name_key)
);

create table public.academyos_sports_bookings (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 venue_id uuid not null,
 booking_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at>starts_at),
 activity text not null check (activity in ('pe','training','event','maintenance')),
 title text not null check (length(btrim(title)) between 1 and 100),
 cancelled_at timestamptz,
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 foreign key (workspace_id,campus_id,venue_id)
  references public.academyos_sports_venues(workspace_id,campus_id,id) on delete cascade
);

create index academyos_sports_booking_calendar
 on public.academyos_sports_bookings(workspace_id,campus_id,booking_date,venue_id,starts_at)
 where cancelled_at is null;
create index academyos_sports_fixture_venue_calendar
 on public.academyos_sports_fixtures(workspace_id,campus_id,public.academyos_sports_venue_key(venue),fixture_date,starts_at)
 where status<>'cancelled';

alter table public.academyos_sports_venues enable row level security;
alter table public.academyos_sports_bookings enable row level security;
revoke all on public.academyos_sports_venues,public.academyos_sports_bookings from public,anon,authenticated;
grant select,insert on public.academyos_sports_venues to service_role;
grant select,insert,update(venue_id,booking_date,starts_at,ends_at,activity,title,cancelled_at,revision,updated_by,updated_at)
 on public.academyos_sports_bookings to service_role;

-- Both mutation paths lock the workspace before checking the shared calendar.
-- This trigger also covers previously deployed fixture clients.
create function public.academyos_check_sports_fixture_booking()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare
 venue_key text;
begin
 if new.status='cancelled' then return new; end if;
 if tg_op='UPDATE' and old.status<>'cancelled' and (old.venue,old.fixture_date,old.starts_at,old.ends_at)
  is not distinct from (new.venue,new.fixture_date,new.starts_at,new.ends_at) then return new; end if;
 perform 1 from public.academyos_workspaces where id=new.workspace_id for no key update;
 venue_key:=public.academyos_sports_venue_key(new.venue);
 if exists(
  select 1 from public.academyos_sports_venues v
  join public.academyos_sports_bookings b on b.workspace_id=v.workspace_id and b.campus_id=v.campus_id and b.venue_id=v.id
  where v.workspace_id=new.workspace_id and v.campus_id=new.campus_id and v.name_key=venue_key
   and b.booking_date=new.fixture_date and b.cancelled_at is null and b.starts_at<new.ends_at and b.ends_at>new.starts_at
 ) or exists(
  select 1 from public.academyos_sports_fixtures f
   where f.workspace_id=new.workspace_id and f.campus_id=new.campus_id and f.id<>new.id
    and public.academyos_sports_venue_key(f.venue)=venue_key and f.fixture_date=new.fixture_date
    and f.status<>'cancelled' and f.starts_at<new.ends_at and f.ends_at>new.starts_at
 ) then
  raise exception using errcode='40001',message='This venue is already booked at that time.';
 end if;
 return new;
end;
$$;

create trigger academyos_sports_fixture_checks_bookings
 before insert or update of venue,fixture_date,starts_at,ends_at,status on public.academyos_sports_fixtures
 for each row execute function public.academyos_check_sports_fixture_booking();

create function public.academyos_read_sports_bookings(
 p_workspace uuid,p_revision integer,p_member text,p_campus text,p_date date,p_page integer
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
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'campusId',v.campus_id,'name',v.name,'kind',v.kind)
  order by v.name_key,v.id),'[]') into venues from public.academyos_sports_venues v
 where v.workspace_id=p_workspace and v.campus_id=any(campus_ids) and (p_campus is null or v.campus_id=p_campus);

 with visible_venues as materialized (
  select * from public.academyos_sports_venues v
  where v.workspace_id=p_workspace and v.campus_id=any(campus_ids) and (p_campus is null or v.campus_id=p_campus)
 ), slots as (
  select b.id,b.campus_id as "campusId",b.venue_id as "venueId",v.name as venue,b.booking_date as date,
   b.starts_at,b.ends_at,b.activity,case when p_member is not null then b.title end as title,b.revision
  from visible_venues v join public.academyos_sports_bookings b on b.workspace_id=v.workspace_id and b.campus_id=v.campus_id and b.venue_id=v.id
  where b.booking_date=p_date and b.cancelled_at is null
  union all
  select f.id,f.campus_id,v.id,v.name,f.fixture_date,f.starts_at,f.ends_at,'fixture',t.name||' vs '||f.opponent,null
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
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb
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

 if p_action='register_venue' then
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

revoke execute on function public.academyos_sports_venue_key(text),public.academyos_check_sports_fixture_booking(),
 public.academyos_read_sports_bookings(uuid,integer,text,text,date,integer),
 public.academyos_write_sports_booking(uuid,integer,uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_sports_venue_key(text),
 public.academyos_read_sports_bookings(uuid,integer,text,text,date,integer),
 public.academyos_write_sports_booking(uuid,integer,uuid,text,text,uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
