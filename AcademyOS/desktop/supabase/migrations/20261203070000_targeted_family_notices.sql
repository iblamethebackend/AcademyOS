begin;

alter table public.academyos_family_notices
 add column audience_kind text not null default 'school',
 add column audience_key text,
 add column audience_label text not null default 'Whole school',
 add constraint family_notice_audience check (
  (audience_kind='school' and audience_key is null)
  or (audience_kind in ('campus','grade','section','group') and audience_key is not null
   and length(btrim(audience_key)) between 1 and 64 and audience_key !~ '[[:cntrl:]]')
 );

-- Targeted notices keep the recipient list as it stood when the notice was published.
create table public.academyos_family_notice_recipients (
 notice_id uuid not null references public.academyos_family_notices(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 primary key (notice_id,student_id)
);
alter table public.academyos_family_notice_recipients enable row level security;
revoke all on public.academyos_family_notice_recipients from public,anon,authenticated,service_role;
grant select on public.academyos_family_notice_recipients to service_role;

create function public.academyos_notice_grade_key(p_grade text)
returns text language sql immutable strict set search_path=''
as $$
 select regexp_replace(
  lower(btrim(regexp_replace(p_grade,'[[:space:]]+',' ','g'))),
  '^(?:class|grade|std\.?|year) ([1-9]|1[0-2])$','\1'
 );
$$;

create function public.academyos_family_notice_audiences(p_workspace uuid,p_config jsonb)
returns table(kind text,key text,label text) language sql stable set search_path=''
as $$
 with campuses as (
  select c->>'id' as id,c->>'name' as name from jsonb_array_elements(p_config->'campuses') c
 ), sections as (
  select c->>'id' as id,c->>'grade' as grade,c->>'section' as section,c->>'campusId' as campus_id
  from jsonb_array_elements(coalesce(p_config->'classes','[]')) c
 ), grades as (
  select grade from sections
  union all select s->>'grade' from jsonb_array_elements(p_config->'students') s
 ), grade_options as (
  select public.academyos_notice_grade_key(grade) as key,min(btrim(grade)) as label
  from grades group by 1
 )
 select 'school',null,'Whole school'
 union all select 'campus',id,name from campuses
 union all select 'grade',key,case when key ~ '^([1-9]|1[0-2])$' then 'Class '||key else label end
  from grade_options where key<>'' and length(key)<=64 and key !~ '[[:cntrl:]]'
 union all select 'section',s.id,concat_ws(' · ',btrim(concat_ws(' ',s.grade,s.section)),c.name)
  from sections s left join campuses c on c.id=s.campus_id
 union all select 'group',g.id::text,concat_ws(' · ',g.title,d->>'name',c.name)
  from public.academyos_custom_department_records g
  join campuses c on c.id=g.campus_id
  join jsonb_array_elements(coalesce(p_config->'departments','[]')) d on d->>'id'=g.department_id
   and d->>'templateId'='custom' and (d->'customTools') ? 'roster'
  where g.workspace_id=p_workspace and g.tool='roster' and g.status='active';
$$;

create function public.academyos_family_notice_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text
) returns jsonb language plpgsql set search_path=''
as $$
declare config jsonb;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
 end if;
 perform 1 from public.academyos_invitations i
 where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member and i.status='accepted'
 for share;
 if public.academyos_approval_member(p_workspace,config,p_actor,'Director',p_member) is null then
  raise exception using errcode='42501',message='An active Director assignment is required to manage notices.';
 end if;
 return config;
end;
$$;

create function public.academyos_read_family_notices(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
begin
 return jsonb_build_object(
  'notices',coalesce((
   select jsonb_agg(to_jsonb(n) order by n."publishedAt" desc,n.id desc)
   from (
    select id,title,body,published_at as "publishedAt",audience_label as "audienceLabel"
    from public.academyos_family_notices where workspace_id=p_workspace and withdrawn_at is null
    order by published_at desc,id desc limit 20
   ) n
  ),'[]'),
  'audiences',coalesce((
   select jsonb_agg(to_jsonb(a) order by a.kind,lower(a.label),a.key)
   from public.academyos_family_notice_audiences(p_workspace,config) a
  ),'[]')
 );
end;
$$;

create function public.academyos_change_family_notice(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_action text,
 p_title text,p_body text,p_kind text,p_key text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 target_label text;
 group_record public.academyos_custom_department_records;
 title_clean text:=btrim(p_title,E' \t\n\r');
 body_clean text:=btrim(p_body,E' \t\n\r');
begin
 if p_id is null or p_action is null or p_action not in ('publish','withdraw') then
  raise exception using errcode='22023',message='Choose a valid notice.';
 end if;

 if p_action='withdraw' then
  update public.academyos_family_notices set withdrawn_at=coalesce(withdrawn_at,clock_timestamp())
  where workspace_id=p_workspace and id=p_id;
  if not found then
   raise exception using errcode='42501',message='Choose a notice from this school.';
  end if;
  return;
 end if;

 if title_clean is null or length(title_clean) not between 3 and 120 or title_clean ~ '[[:cntrl:]]'
  or body_clean is null or length(body_clean) not between 1 and 2000
  or translate(body_clean,E'\t\n\r','') ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter a notice title and message.';
 end if;

 -- A repeated request keeps the original audience and recipient list.
 if exists(
  select 1 from public.academyos_family_notices n
  where n.id=p_id and n.workspace_id=p_workspace and n.published_by=p_actor and n.withdrawn_at is null
   and n.title=title_clean and n.body=body_clean and n.audience_kind=p_kind
   and n.audience_key is not distinct from p_key
 ) then return; end if;

 select a.label into target_label from public.academyos_family_notice_audiences(p_workspace,config) a
 where a.kind=p_kind and a.key is not distinct from p_key;
 if target_label is null then
  raise exception using errcode='22023',message='Choose a valid audience from this school.';
 end if;

 if p_kind='group' then
  -- Membership writes lock this group row before changing its roster.
  select * into group_record from public.academyos_custom_department_records g
  where g.id=p_key::uuid and g.workspace_id=p_workspace and g.tool='roster' and g.status='active' for share;
  if not found then
   raise exception using errcode='22023',message='Choose an available custom group.';
  end if;
 end if;

 insert into public.academyos_family_notices(id,workspace_id,title,body,published_by,audience_kind,audience_key,audience_label)
 values(p_id,p_workspace,title_clean,body_clean,p_actor,p_kind,p_key,target_label)
 on conflict(id) do nothing;
 if not found then
  if exists(
   select 1 from public.academyos_family_notices n
   where n.id=p_id and n.workspace_id=p_workspace and n.published_by=p_actor and n.withdrawn_at is null
    and n.title=title_clean and n.body=body_clean and n.audience_kind=p_kind
    and n.audience_key is not distinct from p_key
  ) then return; end if;
  raise exception using errcode='40001',message='The notice could not be published. Start a new notice.';
 end if;

 if p_kind='school' then return; end if;

 with students as (
  select s->>'id' as id,s->>'grade' as grade from jsonb_array_elements(config->'students') s
 ), sections as (
  select s->>'id' as id,s->>'grade' as grade,s->'studentIds' as students
  from jsonb_array_elements(coalesce(config->'classes','[]')) s
 )
 insert into public.academyos_family_notice_recipients(notice_id,student_id)
 select distinct p_id,s.id from students s
 where case p_kind
  when 'campus' then public.academyos_certificate_campus(config,s.id)->>'id'=p_key
  when 'grade' then public.academyos_notice_grade_key(coalesce(
   (select cls.grade from sections cls where cls.students ? s.id limit 1),s.grade
  ))=p_key
  when 'section' then exists(select 1 from sections cls where cls.id=p_key and cls.students ? s.id)
  when 'group' then exists(
   select 1 from public.academyos_custom_department_group_members member
   where member.group_id=group_record.id and member.student_id=s.id
  ) and public.academyos_certificate_campus(config,s.id)->>'id'=group_record.campus_id
  else false
 end;
 if not found then
  raise exception using errcode='22023',message='This audience has no enrolled students. Choose another audience.';
 end if;
end;
$$;

revoke all on function public.academyos_notice_grade_key(text),
 public.academyos_family_notice_audiences(uuid,jsonb),
 public.academyos_family_notice_scope(uuid,integer,uuid,text),
 public.academyos_read_family_notices(uuid,integer,uuid,text),
 public.academyos_change_family_notice(uuid,integer,uuid,text,uuid,text,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_family_notices(uuid,integer,uuid,text),
 public.academyos_change_family_notice(uuid,integer,uuid,text,uuid,text,text,text,text,text)
 to service_role;

create or replace function public.academyos_family_day(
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
   'id',id,'title',title,'body',body,'date',school_date
  ) order by published_at desc,id desc) from notices),'[]'::jsonb)
 )
 from access;
$$;

notify pgrst,'reload schema';
commit;
