begin;

create table public.academyos_calendar_permission_slips (
 event_id uuid primary key references public.academyos_school_calendar_events(id) on delete cascade,
 class_ids text[] not null check (cardinality(class_ids) between 1 and 200),
 instructions text not null check (length(btrim(instructions)) between 1 and 2000
  and translate(instructions,E'\t\n\r','') !~ '[[:cntrl:]]'),
 due_on date not null check (due_on between date '1900-01-01' and date '2100-12-31'),
 revision integer not null default 1 check (revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);

create table public.academyos_calendar_permission_responses (
 event_id uuid not null references public.academyos_calendar_permission_slips(event_id) on delete cascade,
 event_revision integer not null check (event_revision>0),
 slip_revision integer not null check (slip_revision>0),
 student_id text not null check (length(student_id) between 1 and 64),
 decision text not null check (decision in ('approved','declined')),
 revision integer not null default 1 check (revision>0),
 guardian_link_id uuid not null,
 responded_by uuid not null,
 responded_at timestamptz not null default now(),
 primary key (event_id,event_revision,slip_revision,student_id)
);

alter table public.academyos_calendar_permission_slips enable row level security;
alter table public.academyos_calendar_permission_responses enable row level security;
revoke all on public.academyos_calendar_permission_slips,public.academyos_calendar_permission_responses
 from public,anon,authenticated,service_role;

create function public.academyos_calendar_permission_classes(p_config jsonb,p_campus text)
returns setof jsonb language sql immutable set search_path=''
as $$
 select c from jsonb_array_elements(coalesce(p_config->'classes','[]')) c
 where p_campus is null or c->>'campusId'=p_campus;
$$;

create function public.academyos_read_calendar_permission_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_event uuid,p_status text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,true);
 local_now timestamp:=public.academyos_ptm_local_now(config);
 event_record public.academyos_school_calendar_events;
 slip public.academyos_calendar_permission_slips;
begin
 if p_status is null or p_status not in ('pending','approved','declined','all')
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid response filter and page.';
 end if;
 select * into event_record from public.academyos_school_calendar_events e
 where e.id=p_event and e.workspace_id=p_workspace and e.kind='event' and e.cancelled_at is null for share;
 if not found then
  raise exception using errcode='42501',message='Choose an active school event from this calendar.';
 end if;
 select * into slip from public.academyos_calendar_permission_slips s where s.event_id=p_event;

 return (
  with classes as materialized (
   select c->>'id' as id,btrim(concat_ws(' ',c->>'grade',c->>'section')) as name,c->'studentIds' as students
   from public.academyos_calendar_permission_classes(config,event_record.campus_id) c
  ), roster as materialized (
   select st->>'id' as id,st->>'name' as name,coalesce(st->>'admissionNo','') as reference,
    c.name as "className",coalesce(r.decision,'pending') as status
   from classes c join jsonb_array_elements(coalesce(config->'students','[]')) st on c.students ? (st->>'id')
   left join public.academyos_calendar_permission_responses r
    on r.event_id=p_event and r.event_revision=event_record.revision and r.slip_revision=slip.revision and r.student_id=st->>'id'
   where c.id=any(slip.class_ids)
  ), page as materialized (
   select * from roster where p_status='all' or status=p_status
   order by lower(name),id limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'title',event_record.title,'date',event_record.school_date,'eventRevision',event_record.revision,'today',local_now::date,
   'canEdit',event_record.school_date>=local_now::date and
    (event_record.starts_at is null or event_record.school_date+event_record.starts_at>local_now),
   'classes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id) from classes),'[]'),
   'slip',case when slip.event_id is not null then jsonb_build_object(
    'instructions',slip.instructions,'dueOn',least(slip.due_on,event_record.school_date),
    'classIds',slip.class_ids,'revision',slip.revision) end,
   'counts',jsonb_build_object(
    'pending',(select count(*) from roster where status='pending'),
    'approved',(select count(*) from roster where status='approved'),
    'declined',(select count(*) from roster where status='declined')),
   'records',coalesce((select jsonb_agg(to_jsonb(r) order by lower(r.name),r.id)
    from (select * from page order by lower(name),id limit 20) r),'[]'),
   'hasMore',(select count(*)>20 from page)
  )
 );
end;
$$;

create function public.academyos_save_calendar_permission_slip(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_event uuid,p_event_revision integer,
 p_expected integer,p_classes text[],p_instructions text,p_due date
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,true);
 local_now timestamp;
 event_record public.academyos_school_calendar_events;
 slip public.academyos_calendar_permission_slips;
 classes text[];
begin
 p_instructions:=btrim(p_instructions,E' \t\n\r');
 if p_expected is null or p_expected not between 0 and 2147483646
  or p_event_revision is null or p_event_revision<1
  or p_classes is null or cardinality(p_classes) not between 1 and 200
  or p_due is null or p_instructions is null or length(p_instructions) not between 1 and 2000
  or translate(p_instructions,E'\t\n\r','') ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Choose classes, instructions and a reply date.';
 end if;
 select * into event_record from public.academyos_school_calendar_events e
 where e.id=p_event and e.workspace_id=p_workspace and e.kind='event' and e.cancelled_at is null for update;
 if not found then
  raise exception using errcode='42501',message='Choose an active school event from this calendar.';
 end if;
 if event_record.revision<>p_event_revision then
  raise exception using errcode='40001',message='This event changed. Reload the permission slip.';
 end if;
 select array_agg(c->>'id' order by c->>'id') into classes
 from public.academyos_calendar_permission_classes(config,event_record.campus_id) c
 where c->>'id'=any(p_classes);
 if cardinality(classes) is distinct from cardinality(p_classes) then
  raise exception using errcode='22023',message='Choose classes available for this event’s campus.';
 end if;

 select * into slip from public.academyos_calendar_permission_slips s where s.event_id=p_event;
 if (slip.instructions,slip.due_on,slip.class_ids) is not distinct from (p_instructions,p_due,classes) then return; end if;
 if coalesce(slip.revision,0)<>p_expected then
  raise exception using errcode='40001',message='This permission slip changed. Reload it before saving.';
 end if;
 local_now:=public.academyos_ptm_local_now(config);
 if p_due not between local_now::date and event_record.school_date
  or (event_record.starts_at is not null and event_record.school_date+event_record.starts_at<=local_now) then
  raise exception using errcode='22023',message='Choose a reply date from today through the event date before the event starts.';
 end if;

 insert into public.academyos_calendar_permission_slips(event_id,class_ids,instructions,due_on,updated_by)
 values(p_event,classes,p_instructions,p_due,p_actor)
 on conflict (event_id) do update set class_ids=excluded.class_ids,instructions=excluded.instructions,due_on=excluded.due_on,
  updated_by=excluded.updated_by,updated_at=now(),revision=slip.revision+1;
end;
$$;

create function public.academyos_read_family_calendar_permission_slips(
 p_link uuid,p_actor uuid,p_email text,p_revision integer,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 access record;
 local_now timestamp;
 class_record jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid permission slips page.';
 end if;
 select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
 local_now:=public.academyos_ptm_local_now(access.config);
 class_record:=public.academyos_student_leave_class(access.config,access.student_id);
 return (
  with slips as (
   select e.id,e.title,e.school_date as date,e.location,to_char(e.starts_at,'HH24:MI') as "startsAt",
    least(s.due_on,e.school_date) as "dueOn",s.instructions,e.revision as "eventRevision",s.revision as "slipRevision",
    coalesce(r.decision,'pending') as status,coalesce(r.revision,0) as "responseRevision",
    least(s.due_on,e.school_date)>=local_now::date and
      (e.starts_at is null or e.school_date+e.starts_at>local_now) as "canRespond"
   from public.academyos_calendar_permission_slips s
   join public.academyos_school_calendar_events e on e.id=s.event_id
   left join public.academyos_calendar_permission_responses r
    on r.event_id=e.id and r.event_revision=e.revision and r.slip_revision=s.revision and r.student_id=access.student_id
   where e.workspace_id=access.workspace_id and e.kind='event' and e.cancelled_at is null
    and (class_record->>'id')=any(s.class_ids) and (e.campus_id is null or e.campus_id=class_record->>'campusId')
  ), ranked as (
   select *,row_number() over (order by "canRespond" desc,
    case when "canRespond" then "dueOn" end,date desc,id) as position from slips
  ), page as materialized (
   select * from ranked order by position limit 21 offset p_page*20
  )
  select jsonb_build_object('hasMore',(select count(*)>20 from page),
   'records',coalesce((select jsonb_agg(to_jsonb(r)-'position' order by position)
    from (select * from page order by position limit 20) r),'[]'))
 );
end;
$$;

create function public.academyos_respond_calendar_permission_slip(
 p_link uuid,p_actor uuid,p_email text,p_revision integer,p_event uuid,p_event_revision integer,
 p_slip_revision integer,p_expected integer,p_decision text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 access record;
 local_now timestamp;
 class_record jsonb;
 event_record public.academyos_school_calendar_events;
 slip public.academyos_calendar_permission_slips;
 saved public.academyos_calendar_permission_responses;
begin
 if p_event_revision is null or p_event_revision<1 or p_slip_revision is null or p_slip_revision<1
  or p_expected is null or p_expected not between 0 and 2147483646
  or p_decision is null or p_decision not in ('approved','declined') then
  raise exception using errcode='22023',message='Choose a valid permission slip and response.';
 end if;
 select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
 class_record:=public.academyos_student_leave_class(access.config,access.student_id);
 -- The event lock serializes responses against edits to either the event or its slip.
 select * into event_record from public.academyos_school_calendar_events e
 where e.id=p_event and e.workspace_id=access.workspace_id and e.kind='event' and e.cancelled_at is null
  and (e.campus_id is null or e.campus_id=class_record->>'campusId') for share;
 select * into slip from public.academyos_calendar_permission_slips s
 where s.event_id=event_record.id and (class_record->>'id')=any(s.class_ids);
 if not found then
  raise exception using errcode='42501',message='This permission slip is unavailable for this child.';
 end if;
 if event_record.revision<>p_event_revision or slip.revision<>p_slip_revision then
  raise exception using errcode='40001',message='The event or slip changed. Read the updated details before responding.';
 end if;
 local_now:=public.academyos_ptm_local_now(access.config);
 if least(slip.due_on,event_record.school_date)<local_now::date
  or (event_record.starts_at is not null and event_record.school_date+event_record.starts_at<=local_now) then
  raise exception using errcode='22023',message='Responses are closed for this event.';
 end if;

 if p_expected=0 then
  insert into public.academyos_calendar_permission_responses
   (event_id,event_revision,slip_revision,student_id,decision,guardian_link_id,responded_by)
  values(p_event,p_event_revision,p_slip_revision,access.student_id,p_decision,p_link,p_actor)
  on conflict do nothing;
  if found then return; end if;
 end if;
 select * into saved from public.academyos_calendar_permission_responses r
 where r.event_id=p_event and r.event_revision=p_event_revision and r.slip_revision=p_slip_revision
  and r.student_id=access.student_id for update;
 if found and saved.decision=p_decision then return; end if;
 if saved.revision is distinct from p_expected then
  raise exception using errcode='40001',message='A response has changed. Reload the slip before responding again.';
 end if;
 update public.academyos_calendar_permission_responses
 set decision=p_decision,guardian_link_id=p_link,responded_by=p_actor,responded_at=now(),revision=saved.revision+1
 where event_id=p_event and event_revision=p_event_revision and slip_revision=p_slip_revision and student_id=access.student_id;
end;
$$;

revoke all on function public.academyos_calendar_permission_classes(jsonb,text),
 public.academyos_read_calendar_permission_register(uuid,integer,uuid,text,uuid,text,integer),
 public.academyos_save_calendar_permission_slip(uuid,integer,uuid,text,uuid,integer,integer,text[],text,date),
 public.academyos_read_family_calendar_permission_slips(uuid,uuid,text,integer,integer),
 public.academyos_respond_calendar_permission_slip(uuid,uuid,text,integer,uuid,integer,integer,integer,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_calendar_permission_register(uuid,integer,uuid,text,uuid,text,integer),
 public.academyos_save_calendar_permission_slip(uuid,integer,uuid,text,uuid,integer,integer,text[],text,date),
 public.academyos_read_family_calendar_permission_slips(uuid,uuid,text,integer,integer),
 public.academyos_respond_calendar_permission_slip(uuid,uuid,text,integer,uuid,integer,integer,integer,text)
 to service_role;

notify pgrst,'reload schema';
commit;
