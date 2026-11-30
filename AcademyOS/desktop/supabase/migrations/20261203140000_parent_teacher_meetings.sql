begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

create table public.academyos_ptm_slots (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 class_id text not null check (length(class_id) between 1 and 64 and class_id !~ '[[:cntrl:]]'),
 teacher_id text not null check (length(teacher_id) between 1 and 64),
 teacher_user_id uuid not null,
 school_date date not null check (school_date between date '1900-01-01' and date '2100-12-31'),
 starts_at time not null,
 ends_at time not null,
 location text not null default '' check (length(location)<=120 and location !~ '[[:cntrl:]]'),
 booked_link_id uuid,
 booked_user_id uuid,
 student_id text,
 booked_at timestamptz,
 closed_at timestamptz,
 revision integer not null default 1 check (revision>0),
 check (starts_at<ends_at and ends_at<time '24:00' and extract(second from starts_at)=0 and extract(second from ends_at)=0),
 check ((num_nonnulls(booked_link_id,booked_user_id,student_id,booked_at)) in (0,4)),
 constraint academyos_ptm_teacher_no_overlap exclude using gist (
  workspace_id with =,teacher_user_id with =,tsrange(school_date+starts_at,school_date+ends_at,'[)') with &&
 ) where (closed_at is null),
 constraint academyos_ptm_parent_no_overlap exclude using gist (
  workspace_id with =,booked_user_id with =,tsrange(school_date+starts_at,school_date+ends_at,'[)') with &&
 ) where (closed_at is null and booked_user_id is not null),
 constraint academyos_ptm_student_no_overlap exclude using gist (
  workspace_id with =,student_id with =,tsrange(school_date+starts_at,school_date+ends_at,'[)') with &&
 ) where (closed_at is null and student_id is not null)
);
create index academyos_ptm_class_schedule on public.academyos_ptm_slots(workspace_id,class_id,school_date,starts_at,id)
 where closed_at is null;
create index academyos_ptm_guardian_schedule on public.academyos_ptm_slots(workspace_id,booked_link_id,school_date)
 where closed_at is null and booked_link_id is not null;
alter table public.academyos_ptm_slots enable row level security;
revoke all on public.academyos_ptm_slots from public,anon,authenticated,service_role;

create function public.academyos_ptm_local_now(p_config jsonb)
returns timestamp language sql volatile set search_path=''
as $$
 select clock_timestamp() at time zone coalesce(
  (select name from pg_timezone_names where name=p_config#>>'{school,timezone}'),'UTC'
 );
$$;

create function public.academyos_ptm_active_teacher(p_workspace uuid,p_config jsonb,p_member text,p_user uuid)
returns boolean language sql stable set search_path=''
as $$
 select exists(
  select 1 from jsonb_array_elements(p_config->'members') m
  join public.academyos_workspaces w on w.id=p_workspace
  cross join lateral (select exists(
   select 1 from public.academyos_invitations i
   where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_user
    and i.status='accepted' and i.email=lower(m->>'email')
  ) as linked) access
  where m->>'id'=p_member and m->>'status'='Active' and (
   (access.linked and m->>'role'='Teacher') or (
    (access.linked or w.owner_id=p_user) and exists(
     select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]')) a
     where a->>'memberId'=p_member and a->>'userId'=p_user::text and a->'roles' ? 'Teacher'
    )
   )
  )
 );
$$;

create function public.academyos_ptm_teacher_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql set search_path=''
as $$
declare config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,false);
begin
 if not public.academyos_ptm_active_teacher(p_workspace,config,p_member,p_actor) then
  raise exception using errcode='42501',message='An active Teacher assignment is required.';
 end if;
 return config;
end;
$$;

create function public.academyos_ptm_family_scope(p_link uuid,p_actor uuid,p_email text,p_revision integer)
returns table(workspace_id uuid,config jsonb,student_id text) language plpgsql set search_path=''
as $$
begin
 return query
 select w.id,w.configuration,l.student_id
 from public.academyos_family_links l
 join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
 where l.id=p_link and l.user_id=p_actor and l.email=p_email and l.role='guardian'
  and l.accepted_at is not null and l.revoked_at is null
  and (w.configuration->'students') @> jsonb_build_array(jsonb_build_object('id',l.student_id))
 for share of w,l;
 if not found then raise exception using errcode='42501',message='Choose an active parent link for this child.'; end if;
end;
$$;

create function public.academyos_read_teacher_ptm_slots(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_ptm_teacher_scope(p_workspace,p_revision,p_actor,p_member);
 local_now timestamp:=public.academyos_ptm_local_now(config);
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid meeting page.';
 end if;
 return (
  with classes as materialized (
   select c->>'id' as id,btrim(concat_ws(' ',c->>'grade',c->>'section')) as name
   from jsonb_array_elements(coalesce(config->'classes','[]')) c
   where c->>'classTeacherId'=p_member
  ), page as materialized (
   select s.*,c.name as class_name
   from public.academyos_ptm_slots s join classes c on c.id=s.class_id
   where s.workspace_id=p_workspace and s.teacher_id=p_member and s.teacher_user_id=p_actor
    and s.closed_at is null and s.school_date+s.starts_at>local_now
   order by s.school_date,s.starts_at,s.id limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'today',local_now::date,'hasMore',(select count(*)>20 from page),
   'classes',coalesce((select jsonb_agg(to_jsonb(c) order by c.name,c.id) from classes c),'[]'),
   'slots',coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'className',s.class_name,'date',s.school_date,'location',s.location,
    'startsAt',to_char(s.starts_at,'HH24:MI'),'endsAt',to_char(s.ends_at,'HH24:MI'),
    'revision',s.revision,'booked',s.booked_link_id is not null,
    'studentName',(select st->>'name' from jsonb_array_elements(config->'students') st where st->>'id'=s.student_id)
   ) order by s.school_date,s.starts_at,s.id) from (select * from page order by school_date,starts_at,id limit 20) s),'[]')
  )
 );
end;
$$;

create function public.academyos_read_family_ptm_slots(
 p_link uuid,p_actor uuid,p_email text,p_revision integer,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 access record;
 local_now timestamp;
begin
 select * into access from public.academyos_ptm_family_scope(p_link,p_actor,p_email,p_revision);
 local_now:=public.academyos_ptm_local_now(access.config);
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid meeting page.';
 end if;
 return (
  with classes as materialized (
   select c->>'id' as id,c->>'classTeacherId' as teacher_id,
    (c->'studentIds') ? access.student_id as enrolled,btrim(concat_ws(' ',c->>'grade',c->>'section')) as name
   from jsonb_array_elements(coalesce(access.config->'classes','[]')) c
  ), page as materialized (
   select s.*,coalesce(c.name,'Former class') as class_name
   from public.academyos_ptm_slots s left join classes c on c.id=s.class_id
   where s.workspace_id=access.workspace_id and s.closed_at is null and s.school_date+s.starts_at>local_now
    and ((s.booked_link_id=p_link and s.booked_user_id=p_actor and s.student_id=access.student_id)
     or (s.booked_link_id is null and c.enrolled and c.teacher_id=s.teacher_id
      and public.academyos_ptm_active_teacher(s.workspace_id,access.config,s.teacher_id,s.teacher_user_id)))
   order by s.school_date,s.starts_at,s.id limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'hasMore',(select count(*)>20 from page),
   'slots',coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'className',s.class_name,'date',s.school_date,'location',s.location,
    'startsAt',to_char(s.starts_at,'HH24:MI'),'endsAt',to_char(s.ends_at,'HH24:MI'),
    'revision',s.revision,'booked',s.booked_link_id is not null,
    'teacherName',(select t->>'name' from jsonb_array_elements(access.config->'members') t where t->>'id'=s.teacher_id)
   ) order by s.school_date,s.starts_at,s.id) from (select * from page order by school_date,starts_at,id limit 20) s),'[]')
  )
 );
end;
$$;

create function public.academyos_change_teacher_ptm_slot(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_expected integer,p_action text,p_values jsonb
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_ptm_teacher_scope(p_workspace,p_revision,p_actor,p_member);
 saved public.academyos_ptm_slots;
 class_value text:=p_values->>'classId';
 date_value date;
 starts_value time;
 ends_value time;
 location_value text:=btrim(p_values->>'location');
begin
 if p_id is null or p_action is null or p_action not in ('open','close')
  or p_expected is null or p_expected not between 0 and 2147483646
  or (p_action='open')<>(p_expected=0) then
  raise exception using errcode='22023',message='Choose a valid meeting slot action.';
 end if;

 if p_action='open' then
  date_value:=(p_values->>'date')::date;
  starts_value:=(p_values->>'startsAt')::time;
  ends_value:=(p_values->>'endsAt')::time;
  if date_value is null or date_value not between date '1900-01-01' and date '2100-12-31'
   or starts_value is null or ends_value is null or starts_value>=ends_value or ends_value>=time '24:00'
   or extract(second from starts_value)<>0 or extract(second from ends_value)<>0
   or date_value+starts_value<=public.academyos_ptm_local_now(config)
   or location_value is null or length(location_value)>120 or location_value ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Choose a future date and an end time after the start.';
  end if;
  if not exists(select 1 from jsonb_array_elements(coalesce(config->'classes','[]')) c
   where c->>'id'=class_value and c->>'classTeacherId'=p_member) then
   raise exception using errcode='42501',message='Choose a class where you are the class teacher.';
  end if;
  insert into public.academyos_ptm_slots(id,workspace_id,class_id,teacher_id,teacher_user_id,school_date,starts_at,ends_at,location)
  values(p_id,p_workspace,class_value,p_member,p_actor,date_value,starts_value,ends_value,location_value)
  on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_ptm_slots s
   where s.id=p_id and s.workspace_id=p_workspace and s.teacher_user_id=p_actor and s.teacher_id=p_member
    and s.closed_at is null and (s.class_id,s.school_date,s.starts_at,s.ends_at,s.location)=
     (class_value,date_value,starts_value,ends_value,location_value)
  ) then raise exception using errcode='40001',message='Start a new meeting slot.'; end if;
  return;
 end if;

 select * into saved from public.academyos_ptm_slots s
 where s.id=p_id and s.workspace_id=p_workspace and s.teacher_user_id=p_actor and s.teacher_id=p_member for update;
 if not found or not exists(select 1 from jsonb_array_elements(coalesce(config->'classes','[]')) c
  where c->>'id'=saved.class_id and c->>'classTeacherId'=p_member) then
  raise exception using errcode='42501',message='Choose a slot for one of your classes.';
 end if;
 if saved.closed_at is not null then return; end if;
 if saved.revision<>p_expected or saved.school_date+saved.starts_at<=public.academyos_ptm_local_now(config) then
  raise exception using errcode='40001',message='This slot changed or already started. Refresh the meeting list.';
 end if;
 update public.academyos_ptm_slots set closed_at=clock_timestamp(),revision=revision+1 where id=p_id;
end;
$$;

create function public.academyos_change_family_ptm_booking(
 p_link uuid,p_actor uuid,p_email text,p_revision integer,p_id uuid,p_expected integer,p_action text
) returns void language plpgsql security definer set search_path=''
as $$
declare access record; saved public.academyos_ptm_slots; own_booking boolean;
begin
 select * into access from public.academyos_ptm_family_scope(p_link,p_actor,p_email,p_revision);
 if p_id is null or p_action is null or p_action not in ('book','cancel')
  or p_expected is null or p_expected not between 1 and 2147483646 then
  raise exception using errcode='22023',message='Choose a valid meeting booking.';
 end if;
 select * into saved from public.academyos_ptm_slots
 where id=p_id and workspace_id=access.workspace_id for update;
 if not found or saved.closed_at is not null then
  raise exception using errcode='42501',message='This meeting slot is unavailable.';
 end if;
 own_booking:=coalesce(saved.booked_link_id=p_link and saved.booked_user_id=p_actor and saved.student_id=access.student_id,false);

 if p_action='cancel' then
  if not own_booking then
   raise exception using errcode='42501',message='Choose a meeting booked from this parent account.';
  end if;
 else
  if not exists(select 1 from jsonb_array_elements(coalesce(access.config->'classes','[]')) c
   where c->>'id'=saved.class_id and c->>'classTeacherId'=saved.teacher_id and (c->'studentIds') ? access.student_id) then
   raise exception using errcode='42501',message='This meeting slot is unavailable for this child.';
  end if;
  perform 1 from public.academyos_invitations i where i.workspace_id=access.workspace_id
   and i.member_id=saved.teacher_id and i.user_id=saved.teacher_user_id and i.status='accepted' for share;
  if not public.academyos_ptm_active_teacher(access.workspace_id,access.config,saved.teacher_id,saved.teacher_user_id) then
   raise exception using errcode='42501',message='This meeting slot is unavailable.';
  end if;
  if own_booking and saved.revision=p_expected+1 then return; end if;
  if saved.booked_link_id is not null then
   raise exception using errcode='40001',message='This slot is already booked. Choose another time.';
  end if;
 end if;
 if saved.revision<>p_expected or saved.school_date+saved.starts_at<=public.academyos_ptm_local_now(access.config) then
  raise exception using errcode='40001',message='This slot changed or already started. Refresh the meeting list.';
 end if;

 if p_action='book' then
  update public.academyos_ptm_slots set booked_link_id=p_link,booked_user_id=p_actor,
   student_id=access.student_id,booked_at=clock_timestamp(),revision=revision+1 where id=p_id;
 else
  update public.academyos_ptm_slots set booked_link_id=null,booked_user_id=null,
   student_id=null,booked_at=null,revision=revision+1 where id=p_id;
 end if;
end;
$$;

-- Calendar data is limited to the teacher and the guardian who actually booked.
create function public.academyos_ptm_calendar(
 p_workspace uuid,p_config jsonb,p_month date,p_actor uuid,p_member text,p_link uuid,p_student text
) returns jsonb language sql stable set search_path=''
as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'date',s.school_date,'className',btrim(concat_ws(' ',c->>'grade',c->>'section')),
  'startsAt',to_char(s.starts_at,'HH24:MI'),'endsAt',to_char(s.ends_at,'HH24:MI'),'location',s.location,
  'participant',case when p_link is null then
   (select st->>'name' from jsonb_array_elements(p_config->'students') st where st->>'id'=s.student_id)
   else (select m->>'name' from jsonb_array_elements(p_config->'members') m where m->>'id'=s.teacher_id) end
 ) order by s.school_date,s.starts_at,s.id),'[]')
 from public.academyos_ptm_slots s
 join jsonb_array_elements(coalesce(p_config->'classes','[]')) c on c->>'id'=s.class_id and c->>'classTeacherId'=s.teacher_id
 where s.workspace_id=p_workspace and s.closed_at is null and s.booked_link_id is not null
  and s.school_date>=p_month and s.school_date<p_month+interval '1 month'
  and ((p_link is not null and s.booked_link_id=p_link and s.booked_user_id=p_actor and s.student_id=p_student)
   or (p_link is null and s.teacher_id=p_member and s.teacher_user_id=p_actor))
  and public.academyos_ptm_active_teacher(s.workspace_id,p_config,s.teacher_id,s.teacher_user_id);
$$;

create or replace function public.academyos_read_staff_school_calendar(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_manage boolean,p_month date
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,p_manage);
begin
 return public.academyos_school_calendar_snapshot(
  p_workspace,config,p_month,array(select public.academyos_approval_campuses(config,p_member)),true,p_manage
 ) || jsonb_build_object('exams',public.academyos_calendar_exams(
  p_workspace,config,p_month,p_actor,p_member,null,p_manage
 )) || jsonb_build_object('meetings',public.academyos_ptm_calendar(p_workspace,config,p_month,p_actor,p_member,null,null));
end;
$$;

create or replace function public.academyos_read_family_school_calendar(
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
 return public.academyos_school_calendar_snapshot(workspace,config,p_month,array[campus],false,false)
  || jsonb_build_object('exams',public.academyos_calendar_exams(
   workspace,config,p_month,null,null,student_id_value,false
  )) || jsonb_build_object('meetings',public.academyos_ptm_calendar(workspace,config,p_month,p_user,null,p_link,student_id_value));
end;
$$;

revoke all on function public.academyos_ptm_local_now(jsonb),
 public.academyos_ptm_active_teacher(uuid,jsonb,text,uuid),
 public.academyos_ptm_teacher_scope(uuid,integer,uuid,text),
 public.academyos_ptm_family_scope(uuid,uuid,text,integer),
 public.academyos_ptm_calendar(uuid,jsonb,date,uuid,text,uuid,text),
 public.academyos_read_teacher_ptm_slots(uuid,integer,uuid,text,integer),
 public.academyos_read_family_ptm_slots(uuid,uuid,text,integer,integer),
 public.academyos_change_teacher_ptm_slot(uuid,integer,uuid,text,uuid,integer,text,jsonb),
 public.academyos_change_family_ptm_booking(uuid,uuid,text,integer,uuid,integer,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_teacher_ptm_slots(uuid,integer,uuid,text,integer),
 public.academyos_read_family_ptm_slots(uuid,uuid,text,integer,integer),
 public.academyos_change_teacher_ptm_slot(uuid,integer,uuid,text,uuid,integer,text,jsonb),
 public.academyos_change_family_ptm_booking(uuid,uuid,text,integer,uuid,integer,text)
 to service_role;

notify pgrst,'reload schema';
commit;
