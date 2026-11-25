begin;

create table public.academyos_family_links (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 role text not null check (role in ('guardian','student')),
 email text not null check (length(email) between 3 and 254 and email = lower(btrim(email))),
 user_id uuid references auth.users(id) on delete set null,
 approved_by uuid references auth.users(id) on delete set null,
 approved_at timestamptz not null default now(),
 accepted_at timestamptz,
 consent_version text,
 revoked_at timestamptz,
 revoked_by uuid references auth.users(id) on delete set null,
 check ((accepted_at is null) = (consent_version is null))
);
create unique index academyos_family_active_link on public.academyos_family_links (workspace_id,student_id,role,email)
 where revoked_at is null;
create unique index academyos_student_portal_one_link on public.academyos_family_links (workspace_id,student_id)
 where revoked_at is null and role = 'student';
create unique index academyos_student_portal_one_child on public.academyos_family_links (workspace_id,email)
 where revoked_at is null and role = 'student';
create index academyos_family_active_email on public.academyos_family_links (email)
 where revoked_at is null;
create index academyos_attendance_student_period on public.academyos_attendance_entries (student_id,period_id);

create table public.academyos_family_notices (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 title text not null check (length(btrim(title)) between 3 and 120),
 body text not null check (length(btrim(body)) between 1 and 2000),
 published_by uuid references auth.users(id) on delete set null,
 published_at timestamptz not null default now(),
 withdrawn_at timestamptz
);
create index academyos_family_notices_active on public.academyos_family_notices (workspace_id,published_at desc,id desc)
 where withdrawn_at is null;

alter table public.academyos_family_links enable row level security;
alter table public.academyos_family_notices enable row level security;
revoke all on public.academyos_family_links, public.academyos_family_notices from public, anon, authenticated;
grant select, insert, update on public.academyos_family_links, public.academyos_family_notices to service_role;

create function public.academyos_add_family_link(
 p_workspace uuid, p_revision integer, p_owner uuid, p_id uuid, p_student text, p_role text, p_email text
)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
 perform 1 from public.academyos_workspaces
 where id = p_workspace and revision = p_revision and owner_id = p_owner for update;
 if not found then
  raise exception using errcode = '40001', message = 'The school setup changed. Reload the student record.';
 end if;
 if exists (select 1 from public.academyos_family_links where id=p_id and workspace_id=p_workspace and student_id=p_student
  and role=p_role and email=p_email and revoked_at is null) then return; end if;
 if (select count(*) from public.academyos_family_links where workspace_id=p_workspace and student_id=p_student and revoked_at is null) >= 20 then
  raise exception using errcode = '22023', message = 'This student already has 20 portal links.';
 end if;
 insert into public.academyos_family_links (id,workspace_id,student_id,role,email,approved_by)
 values (p_id,p_workspace,p_student,p_role,p_email,p_owner);
end;
$$;

create function public.academyos_accept_family_link(
 p_id uuid,p_workspace uuid,p_revision integer,p_user uuid,p_email text
)
returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
 perform 1 from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'The school setup changed. Reload the family portal.';
 end if;
 update public.academyos_family_links set user_id=p_user,accepted_at=now(),consent_version='family-portal-v1'
 where id=p_id and workspace_id=p_workspace and email=p_email and revoked_at is null and user_id is null and accepted_at is null;
 if found then return true; end if;
 return exists (select 1 from public.academyos_family_links where id=p_id and workspace_id=p_workspace
  and user_id=p_user and email=p_email and revoked_at is null and accepted_at is not null);
end;
$$;

create function public.academyos_family_day(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_class text,p_date date,p_start date,p_timezone text
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
 with access as (
  select link.workspace_id,link.student_id
  from public.academyos_family_links link
  join public.academyos_workspaces school on school.id=link.workspace_id and school.revision=p_revision
  where link.id=p_link and link.user_id=p_user and link.email=p_email and link.accepted_at is not null and link.revoked_at is null
   and exists (select 1 from jsonb_array_elements(school.configuration->'students') student where student.value->>'id'=link.student_id)
   and (p_class is null or exists (
    select 1 from jsonb_array_elements(school.configuration->'classes') cls
    where cls.value->>'id'=p_class and cls.value->'studentIds' ? link.student_id
   ))
 ), daily_marks as (
  select distinct on (period.school_date) period.school_date,entry.status
  from access
  join public.academyos_attendance_entries entry on entry.student_id=access.student_id
  join public.academyos_timetable_periods period on period.id=entry.period_id and period.workspace_id=access.workspace_id
  join public.academyos_attendance_registers register on register.period_id=period.id and register.status='finalized'
  where period.school_date between least(p_start,date_trunc('month',p_date::timestamp)::date) and p_date
   and entry.status in ('Present','Late','Absent','Excused')
  order by period.school_date,period.starts_at desc,period.id desc
 ), homework as (
  select h.id,h.title,h.subject,h.instructions,h.due_date,h.status,
   coalesce(review.status,'not_received') as progress
  from access join public.academyos_homework h on h.workspace_id=access.workspace_id and h.class_id=p_class
  left join public.academyos_homework_reviews review on review.homework_id=h.id and review.student_id=access.student_id
  where h.published_at is not null and h.due_date>=p_date-14
  order by (h.status='closed'), h.due_date, h.id limit 30
 ), notices as (
  select n.id,n.title,n.body,n.published_at,timezone(p_timezone,n.published_at)::date as school_date
  from access join public.academyos_family_notices n on n.workspace_id=access.workspace_id
  where n.withdrawn_at is null
  order by n.published_at desc,n.id desc limit 20
 )
 select jsonb_build_object(
  'attendance', jsonb_build_object(
   'today',(select status from daily_marks where school_date=p_date),
   'monthOnSite',(select count(*) from daily_marks where school_date>=date_trunc('month',p_date::timestamp)::date and status in ('Present','Late')),
   'monthRecorded',(select count(*) from daily_marks where school_date>=date_trunc('month',p_date::timestamp)::date and status<>'Excused'),
   'yearOnSite',(select count(*) from daily_marks where school_date>=p_start and status in ('Present','Late')),
   'yearRecorded',(select count(*) from daily_marks where school_date>=p_start and status<>'Excused')
  ),
  'periods', coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',p.id,'subject',p.subject,'startsAt',to_char(p.starts_at,'HH24:MI'),'endsAt',to_char(p.ends_at,'HH24:MI'),
    'room',p.room,'teacherId',coalesce(p.cover_teacher_member_id,p.teacher_member_id),'covered',p.cover_teacher_member_id is not null
   ) order by p.starts_at,p.id)
   from public.academyos_timetable_periods p
   where p.workspace_id=access.workspace_id and p.class_id=p_class and p.school_date=p_date
  ),'[]'::jsonb),
  'homework', coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'title',title,'subject',subject,'instructions',instructions,'dueDate',due_date,'status',status,'progress',progress
  ) order by (status='closed'),due_date,id) from homework),'[]'::jsonb),
  'notices', coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'title',title,'body',body,'date',school_date
  ) order by published_at desc,id desc) from notices),'[]'::jsonb)
 )
 from access;
$$;

revoke all on function public.academyos_add_family_link(uuid,integer,uuid,uuid,text,text,text),
 public.academyos_accept_family_link(uuid,uuid,integer,uuid,text),
 public.academyos_family_day(uuid,uuid,text,integer,text,date,date,text)
 from public,anon,authenticated;
grant execute on function public.academyos_add_family_link(uuid,integer,uuid,uuid,text,text,text),
 public.academyos_accept_family_link(uuid,uuid,integer,uuid,text),
 public.academyos_family_day(uuid,uuid,text,integer,text,date,date,text) to service_role;

commit;
