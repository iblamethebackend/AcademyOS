begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

create table public.academyos_exam_sessions (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64 and campus_id !~ '[[:cntrl:]]'),
 class_id text not null check (length(class_id) between 1 and 64 and class_id !~ '[[:cntrl:]]'),
 title text not null check (length(btrim(title)) between 3 and 120 and title !~ '[[:cntrl:]]'),
 subject text not null check (length(btrim(subject)) between 1 and 80 and subject !~ '[[:cntrl:]]'),
 school_date date not null check (school_date between date '1900-01-01' and date '2100-12-31'),
 starts_at time not null,
 ends_at time not null,
 room text not null default '' check (length(room)<=120 and room !~ '[[:cntrl:]]'),
 status text not null default 'draft' check (status in ('draft','published','cancelled')),
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 published_at timestamptz,
 cancelled_at timestamptz,
 check (starts_at<ends_at and ends_at<time '24:00'
  and extract(second from starts_at)=0 and extract(second from ends_at)=0),
 check ((status='cancelled')=(cancelled_at is not null) and (status<>'published' or published_at is not null)),
 constraint academyos_exam_no_published_overlap exclude using gist (
  workspace_id with =, class_id with =,
  tsrange(school_date+starts_at,school_date+ends_at,'[)') with &&
 ) where (status='published')
);

create index academyos_exam_datesheet_order on public.academyos_exam_sessions(workspace_id,school_date,starts_at,id);
create index academyos_exam_calendar_order on public.academyos_exam_sessions(workspace_id,school_date,class_id)
 where status='published';
alter table public.academyos_exam_sessions enable row level security;
revoke all on public.academyos_exam_sessions from public,anon,authenticated,service_role;

create function public.academyos_exam_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text
) returns jsonb language plpgsql security invoker set search_path=''
as $$
declare config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,false);
begin
 if not exists(select 1 from jsonb_array_elements(config->'members') m
  join public.academyos_invitations i on i.workspace_id=p_workspace and i.user_id=p_actor
   and i.member_id=p_member and i.status='accepted' and i.email=lower(m->>'email')
  where m->>'id'=p_member and m->>'role'='Examinations') then
  raise exception using errcode='42501',message='An active Examinations assignment is required.';
 end if;
 return config;
end;
$$;

create function public.academyos_read_exam_datesheet(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_today date,p_period text,p_campus text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_exam_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(config,p_member));
begin
 if p_today is null or p_today not between date '1900-01-01' and date '2100-12-31'
  or p_period is null or p_period not in ('upcoming','all')
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid datesheet view.';
 end if;
 if p_campus is not null and not (p_campus=any(assigned)) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;
 return (
  with campuses as materialized (
   select c->>'id' as id,c->>'name' as name from jsonb_array_elements(config->'campuses') c
   where c->>'id'=any(assigned)
  ), classes as materialized (
   select c->>'id' as id,c->>'campusId' as campus_id,btrim(concat_ws(' ',c->>'grade',c->>'section')) as name
   from jsonb_array_elements(coalesce(config->'classes','[]')) c
   where c->>'campusId'=any(assigned)
  ), page as materialized (
   select e.*,campuses.name as campus_name,coalesce(classes.name,'Former class') as class_name
   from public.academyos_exam_sessions e
   join campuses on campuses.id=e.campus_id
   left join classes on classes.id=e.class_id and classes.campus_id=e.campus_id
   where e.workspace_id=p_workspace and (p_campus is null or e.campus_id=p_campus)
    and (p_period='all' or (e.status<>'cancelled' and e.school_date between p_today and p_today+13))
   order by e.school_date,e.starts_at,e.id limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'today',p_today,'through',p_today+13,'hasMore',(select count(*)>20 from page),
   'campuses',coalesce((select jsonb_agg(to_jsonb(c) order by lower(c.name),c.id) from campuses c),'[]'),
   'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'campusId',c.campus_id,'name',c.name)
    order by lower(c.name),c.id) from classes c),'[]'),
   'subjects',coalesce(config#>'{academic,subjects}','[]'),
   'exams',coalesce((select jsonb_agg(jsonb_build_object(
    'id',e.id,'title',e.title,'campusId',e.campus_id,'campusName',e.campus_name,'classId',e.class_id,
    'className',e.class_name,'subject',e.subject,'date',e.school_date,'startsAt',to_char(e.starts_at,'HH24:MI'),
    'endsAt',to_char(e.ends_at,'HH24:MI'),'room',e.room,'status',e.status,'revision',e.revision
   ) order by e.school_date,e.starts_at,e.id) from (select * from page order by school_date,starts_at,id limit 20) e),'[]')
  )
 );
end;
$$;

create function public.academyos_change_exam_session(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_expected integer,p_action text,p_values jsonb
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_exam_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(config,p_member));
 existing public.academyos_exam_sessions;
 title_value text:=btrim(p_values->>'title',E' \t\n\r');
 campus_value text:=p_values->>'campusId';
 class_value text:=p_values->>'classId';
 subject_value text:=p_values->>'subject';
 room_value text:=btrim(p_values->>'room',E' \t\n\r');
 date_value date;
 starts_value time;
 ends_value time;
begin
 if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
  or p_action is null or p_action not in ('save','publish','cancel') or (p_action<>'save' and p_expected=0) then
  raise exception using errcode='22023',message='Choose a valid exam action.';
 end if;

 if p_expected>0 then
  select * into existing from public.academyos_exam_sessions
  where id=p_id and workspace_id=p_workspace and campus_id=any(assigned) for update;
  if not found then raise exception using errcode='42501',message='Choose an exam at a campus assigned to you.'; end if;
  if p_action='cancel' and existing.status='cancelled' then return; end if;
  if p_action='publish' and existing.status='published' and existing.updated_by=p_actor and existing.revision=p_expected+1 then return; end if;
  if existing.revision<>p_expected or existing.status='cancelled' then
   raise exception using errcode='40001',message='This exam changed. Refresh the datesheet and try again.';
  end if;
 end if;

 if p_action='cancel' then
  update public.academyos_exam_sessions
  set status='cancelled',cancelled_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=p_actor,revision=revision+1
  where id=p_id;
  return;
 end if;

 if p_action='publish' then
  if existing.status<>'draft' then raise exception using errcode='22023',message='Choose a draft exam to publish.'; end if;
  campus_value:=existing.campus_id;
  class_value:=existing.class_id;
  subject_value:=existing.subject;
 else
  date_value:=(p_values->>'date')::date;
  starts_value:=(p_values->>'startsAt')::time;
  ends_value:=(p_values->>'endsAt')::time;
  if title_value is null or length(title_value) not between 3 and 120 or title_value ~ '[[:cntrl:]]'
   or room_value is null or length(room_value)>120 or room_value ~ '[[:cntrl:]]'
   or date_value is null or date_value not between date '1900-01-01' and date '2100-12-31'
   or starts_value is null or ends_value is null or starts_value>=ends_value or ends_value>=time '24:00'
   or extract(second from starts_value)<>0 or extract(second from ends_value)<>0 then
   raise exception using errcode='22023',message='Check the exam name, date and times.';
  end if;
 end if;

 if not coalesce(campus_value=any(assigned),false) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;
 if not exists(select 1 from jsonb_array_elements(coalesce(config->'classes','[]')) c
   where c->>'id'=class_value and c->>'campusId'=campus_value)
  or not coalesce((config#>'{academic,subjects}') ? subject_value,false) then
  raise exception using errcode='22023',message='Choose a class at this campus and a school subject.';
 end if;

 if p_action='publish' then
  update public.academyos_exam_sessions
  set status='published',published_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=p_actor,revision=revision+1
  where id=p_id;
 elsif p_expected=0 then
  insert into public.academyos_exam_sessions(id,workspace_id,campus_id,class_id,title,subject,school_date,starts_at,ends_at,room,created_by,updated_by)
  values(p_id,p_workspace,campus_value,class_value,title_value,subject_value,date_value,starts_value,ends_value,room_value,p_actor,p_actor)
  on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_exam_sessions e
   where e.id=p_id and e.workspace_id=p_workspace and e.created_by=p_actor and e.status='draft' and e.revision=1
    and (e.campus_id,e.class_id,e.title,e.subject,e.school_date,e.starts_at,e.ends_at,e.room)=
      (campus_value,class_value,title_value,subject_value,date_value,starts_value,ends_value,room_value)
  ) then raise exception using errcode='40001',message='Start a new exam draft.'; end if;
 else
  update public.academyos_exam_sessions
  set campus_id=campus_value,class_id=class_value,title=title_value,subject=subject_value,school_date=date_value,
   starts_at=starts_value,ends_at=ends_value,room=room_value,updated_at=clock_timestamp(),updated_by=p_actor,revision=revision+1
  where id=p_id;
 end if;
end;
$$;

-- Called after the calendar has authenticated the staff assignment or accepted family link.
create function public.academyos_calendar_exams(
 p_workspace uuid,p_config jsonb,p_month date,p_actor uuid,p_member text,p_student text,p_manage boolean
) returns jsonb language sql stable security invoker set search_path=''
as $$
 with teacher as (
  select 1 from jsonb_array_elements(p_config->'members') m
  where m->>'id'=p_member and m->>'status'='Active'
   and (m->>'role'='Teacher' or exists(
    select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]')) a
    where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Teacher'
   ))
 ), classes as (
  select c->>'id' as id,c->>'campusId' as campus_id,btrim(concat_ws(' ',c->>'grade',c->>'section')) as name,c as record
  from jsonb_array_elements(coalesce(p_config->'classes','[]')) c
 ), campuses as (
  select c->>'id' as id,c->>'name' as name from jsonb_array_elements(p_config->'campuses') c
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',e.id,'title',e.title,'className',c.name,'campusName',u.name,'subject',e.subject,'date',e.school_date,
  'startsAt',to_char(e.starts_at,'HH24:MI'),'endsAt',to_char(e.ends_at,'HH24:MI'),'room',e.room
 ) order by e.school_date,e.starts_at,e.id),'[]')
 from public.academyos_exam_sessions e
 join classes c on c.id=e.class_id and c.campus_id=e.campus_id
 join campuses u on u.id=e.campus_id
 where e.workspace_id=p_workspace and e.status='published'
  and e.school_date>=p_month and e.school_date<p_month+interval '1 month'
  and (p_manage
   or (p_student is not null and (c.record->'studentIds') ? p_student)
   or (exists(select 1 from teacher) and (
    c.record->>'classTeacherId'=p_member or exists(
     select 1 from jsonb_array_elements(coalesce(c.record->'subjectTeachers','[]')) t
     where t->>'memberId'=p_member and t->>'subject'=e.subject
    )
   )));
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
 ));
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
  ));
end;
$$;

revoke all on function public.academyos_exam_scope(uuid,integer,uuid,text),
 public.academyos_calendar_exams(uuid,jsonb,date,uuid,text,text,boolean),
 public.academyos_read_exam_datesheet(uuid,integer,uuid,text,date,text,text,integer),
 public.academyos_change_exam_session(uuid,integer,uuid,text,uuid,integer,text,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_exam_datesheet(uuid,integer,uuid,text,date,text,text,integer),
 public.academyos_change_exam_session(uuid,integer,uuid,text,uuid,integer,text,jsonb)
 to service_role;

notify pgrst,'reload schema';
commit;
