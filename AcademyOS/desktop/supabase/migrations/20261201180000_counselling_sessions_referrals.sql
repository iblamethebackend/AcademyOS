-- A caseload assignment is pinned to the linked account as well as the staff record.
create table public.academyos_counselling_cases (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null,
 campus_id text not null,
 counsellor_member_id text not null,
 counsellor_actor_id uuid not null,
 primary key(workspace_id,student_id)
);
create index on public.academyos_counselling_cases(workspace_id,counsellor_actor_id,counsellor_member_id);

create table public.academyos_counselling_referrals (
 id uuid primary key,
 workspace_id uuid not null,
 student_id text not null,
 class_id text not null,
 teacher_member_id text not null,
 teacher_actor_id uuid not null,
 reason text not null check(length(reason) between 1 and 1500),
 status text not null default 'pending' check(status in ('pending','accepted','closed')),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,student_id) references public.academyos_counselling_cases(workspace_id,student_id) on delete cascade
);
create index on public.academyos_counselling_referrals(workspace_id,student_id);
create index on public.academyos_counselling_referrals(workspace_id,teacher_actor_id,created_at desc);

create table public.academyos_counselling_sessions (
 id uuid primary key,
 workspace_id uuid not null,
 student_id text not null,
 session_on date not null,
 starts_at time not null,
 status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
 notes text not null default '' check(length(notes)<=3000),
 follow_up_on date check(follow_up_on>=session_on),
 follow_up_done_at timestamptz,
 revision integer not null default 1,
 foreign key(workspace_id,student_id) references public.academyos_counselling_cases(workspace_id,student_id) on delete cascade
);
create index on public.academyos_counselling_sessions(workspace_id,student_id,session_on);
create index on public.academyos_counselling_sessions(workspace_id,student_id,follow_up_on)
 where follow_up_on is not null and follow_up_done_at is null;

create table public.academyos_counselling_audit (
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 actor_id uuid not null,
 member_id text not null,
 purpose text not null,
 disclosed jsonb not null,
 accessed_at timestamptz not null default clock_timestamp()
);
create index on public.academyos_counselling_audit(workspace_id,accessed_at desc);

alter table public.academyos_counselling_cases enable row level security;
alter table public.academyos_counselling_referrals enable row level security;
alter table public.academyos_counselling_sessions enable row level security;
alter table public.academyos_counselling_audit enable row level security;
revoke all on public.academyos_counselling_cases,public.academyos_counselling_referrals,
 public.academyos_counselling_sessions,public.academyos_counselling_audit from public,anon,authenticated,service_role;

-- Use only active linked staff, or a school owner explicitly assigned an operational role.
create function public.academyos_counselling_roles(
 p_school public.academyos_workspaces,p_role text,p_member text default null
) returns table(member_id text,actor_id uuid,member_name text)
language sql stable set search_path='' as $$
 select distinct m.value->>'id',i.user_id,m.value->>'name'
 from jsonb_array_elements(p_school.configuration->'members') m
 join public.academyos_invitations i on i.workspace_id=p_school.id
  and i.member_id=m.value->>'id' and i.email=lower(m.value->>'email')
  and i.status='accepted' and i.user_id is not null
 where m.value->>'status'='Active' and (p_member is null or m.value->>'id'=p_member)
  and (m.value->>'role'=p_role or exists(
   select 1 from jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
   where a.value->>'memberId'=i.member_id and a.value->>'userId'=i.user_id::text and a.value->'roles' ? p_role
  ))
 union
 select m.value->>'id',p_school.owner_id,m.value->>'name'
 from jsonb_array_elements(p_school.configuration->'members') m
 join jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
  on a.value->>'memberId'=m.value->>'id'
 where m.value->>'status'='Active' and (p_member is null or m.value->>'id'=p_member)
  and a.value->>'userId'=p_school.owner_id::text and a.value->'roles' ? p_role;
$$;

create function public.academyos_counselling_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text
) returns public.academyos_workspaces language plpgsql set search_path='' as $$
declare
 school public.academyos_workspaces;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
 end if;
 perform 1 from public.academyos_invitations
 where workspace_id=p_workspace and user_id=p_actor and member_id=p_member and status='accepted' for share;
 if not exists(select 1 from public.academyos_counselling_roles(school,p_role,p_member) r where r.actor_id=p_actor) then
  raise exception using errcode='42501',message='An active school role is required.';
 end if;
 return school;
end;
$$;

create function public.academyos_counselling_caseload(
 p_school public.academyos_workspaces,p_actor uuid,p_member text
) returns table(student_id text,student_name text,campus_id text,student_reference text)
language sql stable set search_path='' as $$
 select c.student_id,s.value->>'name',c.campus_id,nullif(s.value->>'admissionNo','')
 from public.academyos_counselling_cases c
 join jsonb_array_elements(p_school.configuration->'students') s on s.value->>'id'=c.student_id
 where c.workspace_id=p_school.id and c.counsellor_actor_id=p_actor and c.counsellor_member_id=p_member
  and c.campus_id in (select public.academyos_approval_campuses(p_school.configuration,p_member))
  and c.campus_id=public.academyos_certificate_campus(p_school.configuration,c.student_id)->>'id';
$$;

create function public.academyos_counselling_teacher_roster(p_config jsonb,p_member text)
returns table(class_id text,student_id text,student_name text,campus_id text)
language sql stable set search_path='' as $$
 select c.value->>'id',s.value->>'id',s.value->>'name',c.value->>'campusId'
 from jsonb_array_elements(p_config->'classes') c
 join jsonb_array_elements(p_config->'students') s on c.value->'studentIds' ? (s.value->>'id')
 where (c.value->>'classTeacherId'=p_member or exists(
  select 1 from jsonb_array_elements(coalesce(c.value->'subjectTeachers','[]'::jsonb)) t where t.value->>'memberId'=p_member
 )) and (c.value->>'campusId')=public.academyos_certificate_campus(p_config,s.value->>'id')->>'id';
$$;

create function public.academyos_counselling_log(
 p_workspace uuid,p_actor uuid,p_member text,p_purpose text,p_records jsonb
) returns void language plpgsql set search_path='' as $$
begin
 insert into public.academyos_counselling_audit(workspace_id,actor_id,member_id,purpose,disclosed)
 values(p_workspace,p_actor,p_member,p_purpose,p_records);
 if not found then
  raise exception using errcode='55000',message='Counselling activity could not be audited.';
 end if;
end;
$$;


create function public.academyos_read_counselling_dashboard(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_view text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 zone text;
 today date;
 summary jsonb;
 rows jsonb;
 disclosed jsonb;
 has_more boolean;
begin
 if p_view is null or p_view not in ('today','upcoming','followups','referrals','caseload','past')
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid Counselling view.';
 end if;
 select name into zone from pg_timezone_names where name=school.configuration->'school'->>'timezone';
 today := (statement_timestamp() at time zone coalesce(zone,'Asia/Kolkata'))::date;

 with cases as materialized (
  select * from public.academyos_counselling_caseload(school,p_actor,p_member)
 ), sessions as materialized (
  select s.id,s.session_on,s.starts_at,s.status,s.follow_up_on,s.follow_up_done_at,s.revision,c.student_name
  from public.academyos_counselling_sessions s join cases c using(student_id)
  where s.workspace_id=p_workspace
 ), referrals as materialized (
  select r.id,r.status,r.created_at,c.student_name
  from public.academyos_counselling_referrals r join cases c using(student_id)
  where r.workspace_id=p_workspace
 ), records as (
  select s.id::text as id,s.student_name,
   case when p_view='followups' then s.follow_up_on::text else s.session_on::text||'T'||s.starts_at::text end as sort_key,
   jsonb_build_object('id',s.id,'studentName',s.student_name,'sessionOn',s.session_on,'startsAt',left(s.starts_at::text,5),
    'status',s.status,'followUpOn',s.follow_up_on,'followUpDone',s.follow_up_done_at is not null,'revision',s.revision) as value
  from sessions s
  where (p_view='today' and s.session_on=today and s.status<>'cancelled')
     or (p_view='upcoming' and s.session_on>today and s.status='scheduled')
     or (p_view='past' and (s.session_on<today or s.status='cancelled'))
     or (p_view='followups' and s.status='completed' and s.follow_up_on is not null and s.follow_up_done_at is null)
  union all
  select r.id::text,r.student_name,r.created_at::text,
   jsonb_build_object('id',r.id,'studentName',r.student_name,'status',r.status,'createdAt',r.created_at)
  from referrals r where p_view='referrals'
  union all
  select c.student_id,c.student_name,c.student_name,jsonb_build_object('id',c.student_id,'studentName',c.student_name,'campusId',c.campus_id,'reference',c.student_reference)
  from cases c where p_view='caseload'
 ), numbered as (
  select *,row_number() over(order by
   case when p_view in ('past','referrals') then sort_key end desc,
   case when p_view not in ('past','referrals') then sort_key end,id) n from records
 ), page as (
  select * from numbered where n between p_page::bigint*25+1 and p_page::bigint*25+26
 )
 select jsonb_build_object(
   'today',(select count(*) from sessions where session_on=today and status<>'cancelled'),
   'followups',(select count(*) from sessions where status='completed' and follow_up_on is not null and follow_up_done_at is null),
   'referrals',(select count(*) from referrals where status='pending')),
  coalesce(jsonb_agg(value order by n) filter(where n<=p_page::bigint*25+25),'[]'),
  coalesce(jsonb_agg(id order by n) filter(where n<=p_page::bigint*25+25),'[]'),
  count(*)>25
 into summary,rows,disclosed,has_more from page;

 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'dashboard.'||p_view,
  jsonb_build_object('rows',disclosed,'counts',summary,'page',p_page));
 return jsonb_build_object('date',today,'counts',summary,'records',rows,'hasMore',has_more);
end;
$$;

create function public.academyos_read_counselling_record(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_kind text,p_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 result jsonb;
begin
 if p_kind='session' then
  select jsonb_build_object('id',s.id,'studentName',c.student_name,'sessionOn',s.session_on,'startsAt',left(s.starts_at::text,5),
   'status',s.status,'notes',s.notes,'followUpOn',s.follow_up_on,'followUpDone',s.follow_up_done_at is not null,'revision',s.revision)
  into result from public.academyos_counselling_sessions s
  join public.academyos_counselling_caseload(school,p_actor,p_member) c using(student_id)
  where s.workspace_id=p_workspace and s.id=p_id;
 elsif p_kind='referral' then
  select jsonb_build_object('id',r.id,'studentName',c.student_name,'status',r.status,'createdAt',r.created_at,'reason',r.reason,
   'teacherName',(select m->>'name' from jsonb_array_elements(school.configuration->'members') m where m->>'id'=r.teacher_member_id limit 1))
  into result from public.academyos_counselling_referrals r
  join public.academyos_counselling_caseload(school,p_actor,p_member) c using(student_id)
  where r.workspace_id=p_workspace and r.id=p_id;
 else
  raise exception using errcode='22023',message='Choose a valid Counselling record.';
 end if;
 if result is null then
  raise exception using errcode='42501',message='This Counselling record is outside your assigned access.';
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'read.'||p_kind,jsonb_build_array(p_id));
 return result;
end;
$$;

create function public.academyos_read_teacher_referrals(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_class text,p_student text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Teacher');
 choices jsonb := '[]';
 campus text;
 rows jsonb;
 disclosed jsonb;
 has_more boolean;
begin
 if (p_class is null)<>(p_student is null) or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid referral view.';
 end if;
 if p_class is not null then
  select campus_id into campus from public.academyos_counselling_teacher_roster(school.configuration,p_member)
  where class_id=p_class and student_id=p_student;
  if not found then
   raise exception using errcode='42501',message='Choose a student in your assigned classes.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',r.member_id,'name',r.member_name) order by r.member_name,r.member_id),'[]')
  into choices from public.academyos_counselling_roles(school,'Counsellor') r
  where r.member_id in (select member_id from public.academyos_counselling_roles(school,'Counsellor') group by member_id having count(*)=1)
   and campus in (select public.academyos_approval_campuses(school.configuration,r.member_id));
  return jsonb_build_object('counsellors',choices,'records','[]'::jsonb,'hasMore',false);
 end if;
 with numbered as (
  select r.id,r.status,r.created_at,c.student_name,row_number() over(order by r.created_at desc,r.id) n
  from public.academyos_counselling_referrals r
  join public.academyos_counselling_teacher_roster(school.configuration,p_member) c using(student_id,class_id)
  where r.workspace_id=p_workspace and r.teacher_actor_id=p_actor and r.teacher_member_id=p_member
 ), page as (
  select * from numbered where n between p_page::bigint*25+1 and p_page::bigint*25+26
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'studentName',student_name,'status',status,'createdAt',created_at)
    order by n) filter(where n<=p_page::bigint*25+25),'[]'),
  coalesce(jsonb_agg(id order by n) filter(where n<=p_page::bigint*25+25),'[]'),count(*)>25
 into rows,disclosed,has_more from page;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'teacher.status',
  jsonb_build_object('rows',disclosed,'page',p_page));
 return jsonb_build_object('counsellors',choices,'records',rows,'hasMore',has_more);
end;
$$;


create function public.academyos_submit_counselling_referral(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,
 p_class text,p_student text,p_recipient text,p_reason text
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Teacher');
 campus text;
 assigned public.academyos_counselling_cases;
 recipient uuid;
begin
 p_reason := btrim(p_reason);
 if p_id is null or p_reason is null or length(p_reason) not between 1 and 1500 then
  raise exception using errcode='22023',message='Enter a referral reason of up to 1,500 characters.';
 end if;
 select campus_id into campus from public.academyos_counselling_teacher_roster(school.configuration,p_member)
 where class_id=p_class and student_id=p_student;
 if not found then
  raise exception using errcode='42501',message='Choose a student in your assigned classes.';
 end if;
 if exists(select 1 from public.academyos_counselling_referrals where id=p_id and workspace_id=p_workspace
  and student_id=p_student and class_id=p_class and teacher_actor_id=p_actor and teacher_member_id=p_member and reason=p_reason) then
  return;
 end if;

 -- A first referral establishes the caseload. The unique key serializes concurrent first referrals.
 perform 1 from public.academyos_invitations where workspace_id=p_workspace and member_id=p_recipient
  and status='accepted' for share;
 select (array_agg(r.actor_id))[1] into recipient from public.academyos_counselling_roles(school,'Counsellor',p_recipient) r
 where r.member_id=p_recipient and campus in (select public.academyos_approval_campuses(school.configuration,p_recipient))
 having count(*)=1;
 if recipient is null then
  raise exception using errcode='22023',message='Choose an active counsellor assigned to the student’s campus.';
 end if;
 insert into public.academyos_counselling_cases(workspace_id,student_id,campus_id,counsellor_member_id,counsellor_actor_id)
 values(p_workspace,p_student,campus,p_recipient,recipient)
 on conflict(workspace_id,student_id) do nothing;
 select * into strict assigned from public.academyos_counselling_cases
 where workspace_id=p_workspace and student_id=p_student for update;

 -- Preserve existing continuity without disclosing the student's caseload or assignee to the teacher.
 perform 1 from public.academyos_invitations where workspace_id=p_workspace
  and member_id=assigned.counsellor_member_id and user_id=assigned.counsellor_actor_id and status='accepted' for share;
 if assigned.campus_id<>campus
  or campus not in (select public.academyos_approval_campuses(school.configuration,assigned.counsellor_member_id))
  or not exists(select 1 from public.academyos_counselling_roles(school,'Counsellor',assigned.counsellor_member_id) r
   where r.actor_id=assigned.counsellor_actor_id) then
  raise exception using errcode='40001',message='The referral could not be routed. Contact your school’s Counselling team.';
 end if;
 insert into public.academyos_counselling_referrals(id,workspace_id,student_id,class_id,teacher_member_id,teacher_actor_id,reason)
 values(p_id,p_workspace,p_student,p_class,p_member,p_actor,p_reason)
 on conflict(id) do nothing;
 if not found then
  if exists(select 1 from public.academyos_counselling_referrals where id=p_id and workspace_id=p_workspace
   and student_id=p_student and class_id=p_class and teacher_actor_id=p_actor and teacher_member_id=p_member and reason=p_reason) then
   return;
  end if;
  raise exception using errcode='40001',message='The referral could not be sent. Reload the form and try again.';
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'referral.sent',jsonb_build_array(p_id));
end;
$$;

create function public.academyos_change_counselling_record(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,
 p_action text,p_values jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 student text := p_values->>'studentId';
 record_revision integer;
 session_date date;
 session_time time;
 followup date;
 private_notes text;
 zone text;
begin
 if p_id is null or p_action is null or p_action not in ('schedule','complete','cancel','finish_followup','accept_referral','close_referral')
  or jsonb_typeof(p_values) is distinct from 'object' then
  raise exception using errcode='22023',message='Choose a valid Counselling action.';
 end if;
 if p_action in ('accept_referral','close_referral') then
  update public.academyos_counselling_referrals r
  set status=case when p_action='accept_referral' then 'accepted' else 'closed' end
  from public.academyos_counselling_caseload(school,p_actor,p_member) c
  where r.id=p_id and r.workspace_id=p_workspace and r.student_id=c.student_id
   and (r.status='pending' or (p_action='close_referral' and r.status='accepted'));
 elsif p_action='schedule' then
  session_date := (p_values->>'sessionOn')::date;
  session_time := (p_values->>'startsAt')::time;
  if session_date is null or not isfinite(session_date) or session_time is null or session_time=time '24:00' then
   raise exception using errcode='22023',message='Choose a session date and time.';
  end if;
  insert into public.academyos_counselling_sessions(id,workspace_id,student_id,session_on,starts_at)
  select p_id,p_workspace,c.student_id,session_date,session_time
  from public.academyos_counselling_caseload(school,p_actor,p_member) c where c.student_id=student
  on conflict(id) do nothing;
  if not found and exists(select 1 from public.academyos_counselling_sessions s
   join public.academyos_counselling_caseload(school,p_actor,p_member) c using(student_id)
   where s.id=p_id and s.workspace_id=p_workspace and s.student_id=student and s.session_on=session_date and s.starts_at=session_time)
  then return; end if;
 else
  record_revision := (p_values->>'revision')::integer;
  followup := (p_values->>'followUpOn')::date;
  private_notes := btrim(coalesce(p_values->>'notes',''));
  if length(private_notes)>3000 or (followup is not null and not isfinite(followup)) then
   raise exception using errcode='22023',message='Check your notes and follow-up date.';
  end if;
  select name into zone from pg_timezone_names where name=school.configuration->'school'->>'timezone';
  update public.academyos_counselling_sessions s set
   status=case p_action when 'complete' then 'completed' when 'cancel' then 'cancelled' else s.status end,
   notes=case when p_action='complete' then private_notes else s.notes end,
   follow_up_on=case when p_action='complete' then followup else s.follow_up_on end,
   follow_up_done_at=case when p_action='finish_followup' then clock_timestamp() else s.follow_up_done_at end,
   revision=s.revision+1
  from public.academyos_counselling_caseload(school,p_actor,p_member) c
  where s.id=p_id and s.workspace_id=p_workspace and s.student_id=c.student_id and s.revision=record_revision
   and ((p_action='complete' and s.status='scheduled'
     and s.session_on<=(statement_timestamp() at time zone coalesce(zone,'Asia/Kolkata'))::date
     and (followup is null or followup>=s.session_on))
    or (p_action='cancel' and s.status='scheduled')
    or (p_action='finish_followup' and s.status='completed' and s.follow_up_on is not null and s.follow_up_done_at is null));
 end if;
 if not found then
  raise exception using errcode='40001',message='This record changed or is outside your assigned access. Refresh and try again.';
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'change.'||p_action,jsonb_build_array(p_id));
end;
$$;

revoke all on function
 public.academyos_counselling_roles(public.academyos_workspaces,text,text),
 public.academyos_counselling_scope(uuid,integer,uuid,text,text),
 public.academyos_counselling_caseload(public.academyos_workspaces,uuid,text),
 public.academyos_counselling_teacher_roster(jsonb,text),
 public.academyos_counselling_log(uuid,uuid,text,text,jsonb)
 from public,anon,authenticated,service_role;

revoke all on function
 public.academyos_read_counselling_dashboard(uuid,integer,uuid,text,text,integer),
 public.academyos_read_counselling_record(uuid,integer,uuid,text,text,uuid),
 public.academyos_read_teacher_referrals(uuid,integer,uuid,text,text,text,integer),
 public.academyos_submit_counselling_referral(uuid,integer,uuid,text,uuid,text,text,text,text),
 public.academyos_change_counselling_record(uuid,integer,uuid,text,uuid,text,jsonb)
 from public,anon,authenticated;

grant execute on function
 public.academyos_read_counselling_dashboard(uuid,integer,uuid,text,text,integer),
 public.academyos_read_counselling_record(uuid,integer,uuid,text,text,uuid),
 public.academyos_read_teacher_referrals(uuid,integer,uuid,text,text,text,integer),
 public.academyos_submit_counselling_referral(uuid,integer,uuid,text,uuid,text,text,text,text),
 public.academyos_change_counselling_record(uuid,integer,uuid,text,uuid,text,jsonb)
 to service_role;
