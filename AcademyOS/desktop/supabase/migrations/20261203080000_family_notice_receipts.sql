begin;

create table public.academyos_family_notice_receipts (
 notice_id uuid not null references public.academyos_family_notices(id) on delete cascade,
 link_id uuid not null references public.academyos_family_links(id) on delete cascade,
 read_at timestamptz not null,
 acknowledged_at timestamptz check (acknowledged_at>=read_at),
 primary key (notice_id,link_id)
);
alter table public.academyos_family_notice_receipts enable row level security;
revoke all on public.academyos_family_notice_receipts from public,anon,authenticated,service_role;
grant select on public.academyos_family_notice_receipts to service_role;

create function public.academyos_record_family_notice_receipt(
 p_workspace uuid,p_revision integer,p_link uuid,p_user uuid,p_email text,p_notice uuid,p_action text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb;
 student_id_value text;
 recorded_at timestamptz;
 receipt public.academyos_family_notice_receipts;
begin
 if p_action is null or p_action not in ('read','acknowledge') then
  raise exception using errcode='22023',message='Choose a valid response to this notice.';
 end if;
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='This student link changed. Reload the family portal.';
 end if;

 select link.student_id into student_id_value from public.academyos_family_links link
 where link.id=p_link and link.workspace_id=p_workspace and link.user_id=p_user and link.email=p_email
  and link.accepted_at is not null and link.revoked_at is null
 for share;
 if not found or not coalesce((config->'students') @> jsonb_build_array(jsonb_build_object('id',student_id_value)),false) then
  raise exception using errcode='42501',message='This notice is unavailable for this student link.';
 end if;

 perform 1 from public.academyos_family_notices n
 where n.id=p_notice and n.workspace_id=p_workspace and n.withdrawn_at is null
  and (n.audience_kind='school' or exists (
   select 1 from public.academyos_family_notice_recipients recipient
   where recipient.notice_id=n.id and recipient.student_id=student_id_value
  ))
 for share;
 if not found then
  raise exception using errcode='42501',message='This notice is unavailable for this student link.';
 end if;

 recorded_at:=clock_timestamp();
 insert into public.academyos_family_notice_receipts as r (notice_id,link_id,read_at,acknowledged_at)
 values(p_notice,p_link,recorded_at,case when p_action='acknowledge' then recorded_at end)
 on conflict(notice_id,link_id) do update
  set acknowledged_at=greatest(r.read_at,excluded.acknowledged_at)
  where r.acknowledged_at is null and excluded.acknowledged_at is not null;

 select * into receipt from public.academyos_family_notice_receipts where notice_id=p_notice and link_id=p_link;
 return jsonb_build_object('readAt',receipt.read_at,'acknowledgedAt',receipt.acknowledged_at);
end;
$$;

create function public.academyos_read_family_notice_receipts(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_notice uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 result jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid receipts page.';
 end if;
 if not exists(select 1 from public.academyos_family_notices n where n.id=p_notice and n.workspace_id=p_workspace) then
  raise exception using errcode='42501',message='Choose a notice from this school.';
 end if;

 with receipts as materialized (
  select r.link_id,r.read_at,r.acknowledged_at,link.email,link.role,link.student_id
  from public.academyos_family_notice_receipts r
  join public.academyos_family_links link on link.id=r.link_id and link.workspace_id=p_workspace
  where r.notice_id=p_notice
 ), page as (
  select * from receipts order by read_at desc,link_id limit 25 offset p_page*24
 ), ranked as (
  select page.*,row_number() over(order by read_at desc,link_id) as position from page
 )
 select jsonb_build_object(
  'readCount',(select count(*) from receipts),
  'acknowledgedCount',(select count(*) from receipts where acknowledged_at is not null),
  'receipts',coalesce((
   select jsonb_agg(jsonb_build_object(
    'linkId',r.link_id,'email',r.email,'role',r.role,'readAt',r.read_at,'acknowledgedAt',r.acknowledged_at,
    'studentName',(select s->>'name' from jsonb_array_elements(config->'students') s where s->>'id'=r.student_id limit 1)
   ) order by r.position)
   from ranked r where r.position<=24
  ),'[]'),
  'hasMore',(select count(*)>24 from ranked)
 ) into result;
 return result;
end;
$$;

revoke all on function public.academyos_record_family_notice_receipt(uuid,integer,uuid,uuid,text,uuid,text),
 public.academyos_read_family_notice_receipts(uuid,integer,uuid,text,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_record_family_notice_receipt(uuid,integer,uuid,uuid,text,uuid,text),
 public.academyos_read_family_notice_receipts(uuid,integer,uuid,text,uuid,integer)
 to service_role;

create or replace function public.academyos_family_day(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_class text,p_date date,p_start date,p_timezone text
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
 with access as (
  select link.workspace_id,link.student_id,link.id as link_id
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
  select n.id,n.title,n.body,n.published_at,timezone(p_timezone,n.published_at)::date as school_date,
   r.read_at,r.acknowledged_at
  from access join public.academyos_family_notices n on n.workspace_id=access.workspace_id
  left join public.academyos_family_notice_receipts r on r.notice_id=n.id and r.link_id=access.link_id
  where n.withdrawn_at is null
   and (n.audience_kind='school' or exists (
    select 1 from public.academyos_family_notice_recipients recipient
    where recipient.notice_id=n.id and recipient.student_id=access.student_id
   ))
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
   'id',id,'title',title,'body',body,'date',school_date,'readAt',read_at,'acknowledgedAt',acknowledged_at
  ) order by published_at desc,id desc) from notices),'[]'::jsonb)
 )
 from access;
$$;

notify pgrst,'reload schema';
commit;
