begin;

create table public.academyos_school_calendar_events (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text check (length(btrim(campus_id)) between 1 and 64 and campus_id !~ '[[:cntrl:]]'),
 kind text not null check (kind in ('event','staff_meeting')),
 title text not null check (length(btrim(title)) between 3 and 120 and title !~ '[[:cntrl:]]'),
 location text not null default '' check (length(location)<=120 and location !~ '[[:cntrl:]]'),
 details text not null default '' check (length(details)<=1000 and translate(details,E'\t\n\r','') !~ '[[:cntrl:]]'),
 school_date date not null check (school_date between date '1900-01-01' and date '2100-12-31'),
 starts_at time,
 ends_at time,
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 cancelled_at timestamptz,
 check ((starts_at is null and ends_at is null) or
  (starts_at is not null and ends_at is not null and starts_at<ends_at and ends_at<time '24:00'
   and extract(second from starts_at)=0 and extract(second from ends_at)=0))
);

create index academyos_school_calendar_month
 on public.academyos_school_calendar_events(workspace_id,school_date,starts_at,id) where cancelled_at is null;
alter table public.academyos_school_calendar_events enable row level security;
revoke all on public.academyos_school_calendar_events from public,anon,authenticated,service_role;

create function public.academyos_school_calendar_staff_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_manage boolean
) returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 member jsonb;
 linked boolean;
begin
 select * into school from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
 end if;
 select m into member from jsonb_array_elements(school.configuration->'members') m
 where m->>'id'=p_member and m->>'status'='Active';
 if member is null or p_actor is null or p_manage is null then
  raise exception using errcode='42501',message='An active school assignment is required.';
 end if;
 perform 1 from public.academyos_invitations i
 where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member
  and i.email=lower(member->>'email') and i.status='accepted'
 for share;
 linked:=found;
 if p_manage then
  if public.academyos_approval_member(p_workspace,school.configuration,p_actor,'Director',p_member) is null then
   raise exception using errcode='42501',message='An active Director assignment is required to manage the school calendar.';
  end if;
 elsif not coalesce((linked and member->>'role'<>'School Admin') or (
  (linked or school.owner_id=p_actor) and exists(
   select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
   where a->>'memberId'=p_member and a->>'userId'=p_actor::text and jsonb_array_length(a->'roles')>0
  )
 ),false) then
  raise exception using errcode='42501',message='An active staff assignment is required for this calendar.';
 end if;
 return school.configuration;
end;
$$;

create function public.academyos_school_calendar_snapshot(
 p_workspace uuid,p_config jsonb,p_month date,p_campuses text[],p_staff boolean,p_manage boolean
) returns jsonb language plpgsql stable security invoker set search_path=''
as $$
begin
 if p_month is null or p_month not between date '1900-01-01' and date '2100-12-01'
  or extract(day from p_month)<>1 then
  raise exception using errcode='22023',message='Choose a valid calendar month.';
 end if;
 return (
  with campuses as materialized (
   select c->>'id' as id,c->>'name' as name from jsonb_array_elements(p_config->'campuses') c
  )
  select jsonb_build_object(
   'academic',jsonb_build_object('name',p_config#>>'{academic,name}',
    'start',p_config#>>'{academic,start}','end',p_config#>>'{academic,end}'),
   'holidays',coalesce((
    select jsonb_agg(jsonb_build_object('id',h->>'id','name',h->>'name','date',h->>'date')
     order by h->>'date',h->>'name',h->>'id')
    from jsonb_array_elements(coalesce(p_config#>'{academic,holidays}','[]')) h
    where left(h->>'date',7)=to_char(p_month,'YYYY-MM')
   ),'[]'),
   'events',coalesce((
    select jsonb_agg(jsonb_build_object(
     'id',e.id,'title',e.title,'kind',e.kind,'date',e.school_date,'campusId',e.campus_id,
     'campusName',case when e.campus_id is not null then coalesce(c.name,'Former campus') end,
     'startsAt',to_char(e.starts_at,'HH24:MI'),'endsAt',to_char(e.ends_at,'HH24:MI'),
     'location',e.location,'details',e.details,'revision',e.revision
    ) order by e.school_date,e.starts_at nulls first,e.id)
    from public.academyos_school_calendar_events e
    left join campuses c on c.id=e.campus_id
    where e.workspace_id=p_workspace and e.cancelled_at is null
     and e.school_date>=p_month and e.school_date<p_month+interval '1 month'
     and (p_staff or e.kind='event')
     and (e.campus_id is null or p_manage or (c.id is not null and e.campus_id=any(p_campuses)))
   ),'[]'),
   'campuses',case when p_manage then coalesce((
    select jsonb_agg(to_jsonb(c) order by lower(c.name),c.id) from campuses c
   ),'[]') else '[]'::jsonb end
  )
 );
end;
$$;

create function public.academyos_read_staff_school_calendar(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_manage boolean,p_month date
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,p_manage);
begin
 return public.academyos_school_calendar_snapshot(
  p_workspace,config,p_month,array(select public.academyos_approval_campuses(config,p_member)),true,p_manage
 );
end;
$$;

create function public.academyos_read_family_school_calendar(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_month date
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare workspace uuid; config jsonb; student_id_value text; campus text;
begin
 select w.id,w.configuration,l.student_id into workspace,config,student_id_value
 from public.academyos_family_links l
 join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
 where l.id=p_link and l.user_id=p_user and l.email=p_email
  and l.accepted_at is not null and l.revoked_at is null
  and (w.configuration->'students') @> jsonb_build_array(jsonb_build_object('id',l.student_id))
 for share of w,l;
 if not found then return null; end if;
 campus:=public.academyos_certificate_campus(config,student_id_value)->>'id';
 return public.academyos_school_calendar_snapshot(workspace,config,p_month,array[campus],false,false);
end;
$$;

create function public.academyos_change_school_calendar_event(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_action text,p_expected integer,p_event jsonb
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,true);
 title_value text:=btrim(p_event->>'title',E' \t\n\r');
 kind_value text:=p_event->>'kind';
 campus_value text:=p_event->>'campusId';
 location_value text:=btrim(p_event->>'location',E' \t\n\r');
 details_value text:=btrim(p_event->>'details',E' \t\n\r');
 date_value date;
 starts_value time;
 ends_value time;
 existing public.academyos_school_calendar_events;
begin
 if p_id is null or p_action is null or p_action not in ('save','cancel')
  or p_expected is null or p_expected not between 0 and 2147483646 then
  raise exception using errcode='22023',message='Choose a valid calendar event.';
 end if;

 if p_action='save' then
  date_value:=(p_event->>'date')::date;
  starts_value:=(p_event->>'startsAt')::time;
  ends_value:=(p_event->>'endsAt')::time;
  if title_value is null or length(title_value) not between 3 and 120 or title_value ~ '[[:cntrl:]]'
   or kind_value is null or kind_value not in ('event','staff_meeting')
   or location_value is null or length(location_value)>120 or location_value ~ '[[:cntrl:]]'
   or details_value is null or length(details_value)>1000 or translate(details_value,E'\t\n\r','') ~ '[[:cntrl:]]'
   or date_value is null or date_value not between date '1900-01-01' and date '2100-12-31'
   or (starts_value is null)<>(ends_value is null)
   or (starts_value is not null and (starts_value>=ends_value or ends_value>=time '24:00'
    or extract(second from starts_value)<>0 or extract(second from ends_value)<>0))
   or (campus_value is not null and not exists(
    select 1 from jsonb_array_elements(config->'campuses') c where c->>'id'=campus_value
   )) then
   raise exception using errcode='22023',message='Check the event title, campus, date and time.';
  end if;
  if p_expected=0 then
   insert into public.academyos_school_calendar_events(
    id,workspace_id,title,kind,campus_id,location,details,school_date,starts_at,ends_at,created_by,updated_by
   ) values(p_id,p_workspace,title_value,kind_value,campus_value,location_value,details_value,
    date_value,starts_value,ends_value,p_actor,p_actor)
   on conflict(id) do nothing;
   if found then return; end if;
  end if;
 end if;

 select * into existing from public.academyos_school_calendar_events
 where workspace_id=p_workspace and id=p_id for update;
 if not found then
  raise exception using errcode='42501',message='Choose an event from this school calendar.';
 end if;
 if p_action='cancel' and existing.cancelled_at is not null then return; end if;
 if p_action='save' and p_expected=0 and existing.revision=1 and existing.created_by=p_actor
  and (existing.title,existing.kind,existing.campus_id,existing.location,existing.details,existing.school_date,
   existing.starts_at,existing.ends_at) is not distinct from
  (title_value,kind_value,campus_value,location_value,details_value,date_value,starts_value,ends_value) then return; end if;
 if existing.cancelled_at is not null or existing.revision<>p_expected then
  raise exception using errcode='40001',message='This event changed. Refresh the calendar and try again.';
 end if;

 if p_action='cancel' then
  update public.academyos_school_calendar_events
   set cancelled_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=p_actor,revision=existing.revision+1
   where id=p_id;
 else
  update public.academyos_school_calendar_events
   set title=title_value,kind=kind_value,campus_id=campus_value,location=location_value,details=details_value,
    school_date=date_value,starts_at=starts_value,ends_at=ends_value,
    updated_at=clock_timestamp(),updated_by=p_actor,revision=existing.revision+1
   where id=p_id;
 end if;
end;
$$;

revoke all on function public.academyos_school_calendar_staff_scope(uuid,integer,uuid,text,boolean),
 public.academyos_school_calendar_snapshot(uuid,jsonb,date,text[],boolean,boolean),
 public.academyos_read_staff_school_calendar(uuid,integer,uuid,text,boolean,date),
 public.academyos_read_family_school_calendar(uuid,uuid,text,integer,date),
 public.academyos_change_school_calendar_event(uuid,integer,uuid,text,uuid,text,integer,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_staff_school_calendar(uuid,integer,uuid,text,boolean,date),
 public.academyos_read_family_school_calendar(uuid,uuid,text,integer,date),
 public.academyos_change_school_calendar_event(uuid,integer,uuid,text,uuid,text,integer,jsonb)
 to service_role;

notify pgrst,'reload schema';
commit;
