begin;

create table public.academyos_medical_camps (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 kind text not null check(kind in ('vaccination','health')),
 title text not null check(length(btrim(title)) between 1 and 100),
 venue text not null check(length(btrim(venue)) between 1 and 120),
 camp_on date not null check(isfinite(camp_on) and camp_on between date '0001-01-01' and date '9999-12-31'),
 starts_at time not null,
 ends_at time not null,
 status text not null default 'scheduled' check(status in ('scheduled','cancelled')),
 revision integer not null default 1 check(revision>0),
 created_by uuid not null,
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 check(starts_at<ends_at and ends_at<time '24:00')
);
create index academyos_medical_camps_schedule
 on public.academyos_medical_camps(workspace_id,campus_id,camp_on,starts_at,id);
alter table public.academyos_medical_camps enable row level security;
revoke all on public.academyos_medical_camps from public,anon,authenticated,service_role;

create function public.academyos_read_medical_camps(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_view text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 campus_ids text[];
 zone text;
 local_now timestamp;
 records jsonb;
 has_more boolean;
begin
 if p_view is null or p_view not in ('upcoming','history') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid camp schedule view.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 select array(select public.academyos_approval_campuses(school,p_member)) into campus_ids;
 if p_campus is not null and (p_campus=any(campus_ids)) is not true then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 zone := coalesce((select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC');
 local_now := statement_timestamp() at time zone zone;

 with matching as (
  select c.* from public.academyos_medical_camps c
  cross join lateral (select c.status='scheduled' and c.camp_on+c.ends_at>local_now as upcoming) state
  where c.workspace_id=p_workspace and c.campus_id=any(campus_ids)
   and (p_campus is null or c.campus_id=p_campus) and state.upcoming=(p_view='upcoming')
 ), page as materialized (
  select * from matching
  order by case when p_view='upcoming' then camp_on+starts_at end,
   case when p_view='history' then camp_on+starts_at end desc,id
  limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by case when p_view='upcoming' then camp_on+starts_at end,
   case when p_view='history' then camp_on+starts_at end desc,id) n from page
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'campusId',campus_id,'kind',kind,'title',title,'venue',venue,'date',camp_on,
  'startsAt',to_char(starts_at,'HH24:MI'),'endsAt',to_char(ends_at,'HH24:MI'),'status',status,'revision',revision
 ) order by n) filter(where n<=20),'[]'::jsonb),count(*)>20 into records,has_more from numbered;
 return jsonb_build_object('records',records,'hasMore',has_more,'today',local_now::date,'timezone',zone);
end;
$$;

create function public.academyos_write_medical_camp(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
 p_action text,p_expected integer,p_values jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 zone text;
 local_now timestamp;
 previous public.academyos_medical_camps;
 camp_kind text:=p_values->>'kind';
 camp_title text:=btrim(p_values->>'title');
 camp_venue text:=btrim(p_values->>'venue');
 camp_date date;
 begins time;
 finishes time;
begin
 if p_id is null or p_action is null or p_action not in ('schedule','reschedule','cancel')
  or (p_action<>'schedule' and (p_expected is null or p_expected not between 1 and 2147483646)) then
  raise exception using errcode='22023',message='Choose a valid camp action.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 if not exists(select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 zone := coalesce((select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC');
 local_now := statement_timestamp() at time zone zone;

 if p_action<>'schedule' then
  select * into previous from public.academyos_medical_camps
   where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
   raise exception using errcode='42501',message='This camp is outside your assigned access.';
  end if;
  if p_action='cancel' and previous.status='cancelled' then return; end if;
  if previous.status<>'scheduled' or previous.revision<>p_expected or previous.camp_on+previous.ends_at<=local_now then
   raise exception using errcode='40001',message='This camp has changed or ended. Refresh the schedule and try again.';
  end if;
  if p_action='cancel' then
   update public.academyos_medical_camps set status='cancelled',revision=revision+1,
    updated_by=p_actor,updated_at=clock_timestamp() where id=p_id;
   return;
  end if;
 end if;

 camp_date := (p_values->>'date')::date;
 begins := (p_values->>'startsAt')::time;
 finishes := (p_values->>'endsAt')::time;
 if camp_kind is null or camp_kind not in ('vaccination','health')
  or camp_title is null or length(camp_title) not between 1 and 100 or camp_venue is null or length(camp_venue) not between 1 and 120
  or camp_date is null or not isfinite(camp_date) or camp_date not between date '0001-01-01' and date '9999-12-31'
  or coalesce(p_values->>'startsAt','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  or coalesce(p_values->>'endsAt','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or begins>=finishes then
  raise exception using errcode='22023',message='Choose a camp type, name, venue, date, and an end time after the start time.';
 end if;
 if p_action='schedule' and exists(select 1 from public.academyos_medical_camps c
   where c.id=p_id and c.workspace_id=p_workspace and c.campus_id=p_campus and c.created_by=p_actor
    and (c.kind,c.title,c.venue,c.camp_on,c.starts_at,c.ends_at)=(camp_kind,camp_title,camp_venue,camp_date,begins,finishes))
 then return; end if;
 if camp_date+begins<date_trunc('minute',local_now) then
  raise exception using errcode='22023',message='Choose a start time in the future, using the school time zone.';
 end if;

 if p_action='schedule' then
  insert into public.academyos_medical_camps(id,workspace_id,campus_id,kind,title,venue,camp_on,starts_at,ends_at,created_by,updated_by)
  values(p_id,p_workspace,p_campus,camp_kind,camp_title,camp_venue,camp_date,begins,finishes,p_actor,p_actor)
  on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_medical_camps c
    where c.id=p_id and c.workspace_id=p_workspace and c.campus_id=p_campus and c.created_by=p_actor
     and (c.kind,c.title,c.venue,c.camp_on,c.starts_at,c.ends_at)=(camp_kind,camp_title,camp_venue,camp_date,begins,finishes))
   then return; end if;
  raise exception using errcode='40001',message='This camp could not be scheduled. Open a new camp and try again.';
 end if;

 update public.academyos_medical_camps set kind=camp_kind,title=camp_title,venue=camp_venue,camp_on=camp_date,
  starts_at=begins,ends_at=finishes,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
 where id=p_id;
end;
$$;

revoke all on function public.academyos_read_medical_camps(uuid,integer,uuid,text,text,text,integer),
 public.academyos_write_medical_camp(uuid,integer,uuid,text,text,uuid,text,integer,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_medical_camps(uuid,integer,uuid,text,text,text,integer),
 public.academyos_write_medical_camp(uuid,integer,uuid,text,text,uuid,text,integer,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
