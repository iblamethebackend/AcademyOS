begin;

create table public.academyos_report_runs (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 class_id text not null check (length(class_id) between 1 and 64),
 campus_id text not null check (length(campus_id) between 1 and 64),
 school_name text not null,
 class_name text not null,
 campus_name text not null,
 title text not null check (length(btrim(title)) between 3 and 80),
 academic_year text not null,
 year_start date not null,
 year_end date not null,
 window_ids uuid[] not null check (cardinality(window_ids) between 1 and 16),
 student_count integer not null check (student_count between 1 and 1000),
 status text not null default 'draft' check (status in ('draft','published','withdrawn','discarded')),
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 published_at timestamptz,
 published_on date,
 published_by uuid references auth.users(id) on delete set null,
 publisher_name text,
 closed_at timestamptz,
 closed_by uuid references auth.users(id) on delete set null,
 withdrawal_reason text check (length(btrim(withdrawal_reason)) between 5 and 300),
 check ((status in ('published','withdrawn'))=(published_on is not null and publisher_name is not null)),
 check ((status='withdrawn')=(withdrawal_reason is not null))
);
create unique index academyos_report_runs_open on public.academyos_report_runs(workspace_id,class_id,year_start,lower(title))
 where status in ('draft','published');
create index academyos_report_runs_school on public.academyos_report_runs(workspace_id,created_at desc,id desc);
create index academyos_report_runs_campus on public.academyos_report_runs(workspace_id,campus_id,created_at desc);

create table public.academyos_report_cards (
 run_id uuid not null references public.academyos_report_runs(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 student_name text not null,
 admission_number text not null,
 marks jsonb not null check (jsonb_typeof(marks)='array' and jsonb_array_length(marks) between 1 and 16),
 primary key (run_id,student_id)
);
create index academyos_report_cards_student on public.academyos_report_cards(student_id,run_id);

alter table public.academyos_report_runs enable row level security;
alter table public.academyos_report_cards enable row level security;
revoke all on public.academyos_report_runs,public.academyos_report_cards from public,anon,authenticated;
grant select,insert,update on public.academyos_report_runs to service_role;
grant select,insert on public.academyos_report_cards to service_role;

create function public.academyos_update_report_run(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_role text,p_member text,
 p_action text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 batch public.academyos_report_runs;
 cls jsonb;
 campus jsonb;
 principal jsonb;
 title_value text := btrim(p_values->>'title');
 class_value text := p_values->>'classId';
 academic_start date;
 academic_end date;
 chosen uuid[];
 roster text[];
 rows_inserted integer;
begin
 select * into school from public.academyos_workspaces
 where id=p_workspace and revision=p_setup_revision for share;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload report cards and try again.';
 end if;
 academic_start := (school.configuration->'academic'->>'start')::date;
 academic_end := (school.configuration->'academic'->>'end')::date;

 if p_action='draft' and p_role='Examinations' and p_revision=0 then
  if jsonb_typeof(p_values->'windowIds') is distinct from 'array' or jsonb_array_length(p_values->'windowIds') not between 1 and 16 then
   raise exception using errcode='22023',message='Select between one and sixteen submitted marks windows.';
  end if;
  select array_agg(distinct w.value::uuid order by w.value::uuid) into chosen
   from jsonb_array_elements_text(p_values->'windowIds') w;
  if cardinality(chosen)<>jsonb_array_length(p_values->'windowIds') then
   raise exception using errcode='22023',message='Select each marks window once.';
  end if;

  if exists(select 1 from public.academyos_report_runs r where r.id=p_id and r.workspace_id=p_workspace and r.class_id=class_value
    and r.title=title_value and r.created_by=p_actor and r.window_ids=chosen and r.year_start=academic_start) then return; end if;
  select c.value into cls from jsonb_array_elements(school.configuration->'classes') c where c.value->>'id'=class_value;
  select c.value into campus from jsonb_array_elements(school.configuration->'campuses') c where c.value->>'id'=cls->>'campusId';
  if campus is null or academic_start is null or academic_end is null or academic_end<academic_start then
   raise exception using errcode='22023',message='Choose a class assigned to a campus and an active academic year.';
  end if;
  select array(select student_id from public.academyos_marks_roster(school.configuration,class_value) order by student_id) into roster;
  if cardinality(roster) not between 1 and 1000 then
   raise exception using errcode='22023',message='Choose a class with students on the current roster.';
  end if;
  if (select count(*) from public.academyos_marks_windows w where w.id=any(chosen)
    and w.workspace_id=p_workspace and w.class_id=class_value and w.submitted_at is not null
    and w.opens_on>=academic_start and w.closes_on<=academic_end)<>cardinality(chosen) then
   raise exception using errcode='22023',message='Choose submitted marks windows from this class and academic year.';
  end if;
  if exists(
   select 1 from unnest(roster) s(student_id) cross join unnest(chosen) w(window_id)
   left join public.academyos_marks_entries e on e.window_id=w.window_id and e.student_id=s.student_id and e.included_in_submission
   where e.student_id is null
  ) then
   raise exception using errcode='22023',message='A selected marks window is missing submitted marks for a student on the current roster.';
  end if;

  insert into public.academyos_report_runs (
   id,workspace_id,class_id,campus_id,school_name,class_name,campus_name,title,academic_year,year_start,year_end,window_ids,student_count,created_by
  ) values(p_id,p_workspace,class_value,campus->>'id',school.school_name,btrim(concat_ws(' ',cls->>'grade',cls->>'section')),
    campus->>'name',title_value,school.configuration->'academic'->>'name',academic_start,academic_end,chosen,cardinality(roster),p_actor)
  on conflict(id) do nothing;
  if not found then
   if exists(select 1 from public.academyos_report_runs r where r.id=p_id and r.workspace_id=p_workspace and r.class_id=class_value
    and r.title=title_value and r.created_by=p_actor and r.window_ids=chosen and r.year_start=academic_start) then return; end if;
   raise exception using errcode='40001',message='This draft ID is already in use. Start a new draft.';
  end if;
  -- Preserve the results as submitted and keep internal teacher remarks private.
  insert into public.academyos_report_cards(run_id,student_id,student_name,admission_number,marks)
  select p_id,s.value->>'id',s.value->>'name',s.value->>'admissionNo',
   jsonb_agg(jsonb_build_object('subject',w.subject,'assessment',w.title,'maxScore',w.max_score,'kind',e.kind,'score',e.score)
    order by w.subject,w.opens_on,w.title,w.id)
  from jsonb_array_elements(school.configuration->'students') s
  join public.academyos_marks_entries e on e.student_id=s.value->>'id' and e.included_in_submission and e.window_id=any(chosen)
  join public.academyos_marks_windows w on w.id=e.window_id
  where (s.value->>'id')=any(roster)
  group by s.value;
  get diagnostics rows_inserted = row_count;
  if rows_inserted<>cardinality(roster) then
   raise exception using errcode='40001',message='The roster changed during preparation. Reload report cards and try again.';
  end if;
  return;
 end if;

 select * into batch from public.academyos_report_runs where id=p_id and workspace_id=p_workspace for update;
 if not found or batch.revision<>p_revision then
  raise exception using errcode='40001',message='This report changed. Reload it and try again.';
 end if;

 if p_role='Principal' then
  select m.value into principal from jsonb_array_elements(school.configuration->'members') m
   where m.value->>'id'=p_member and m.value->>'role'='Principal' and m.value->>'status'='Active';
  if principal is null or not exists(select 1 from jsonb_array_elements(school.configuration->'campuses') c
    where c.value->>'id'=batch.campus_id and (c.value->>'inChargeId'=p_member or (c.value->'staffIds') ? p_member)) then
   raise exception using errcode='42501',message='This report is outside your campus access.';
  end if;
 end if;
 if p_action='publish' and p_role='Principal' and batch.status='draft' then
  select c.value into cls from jsonb_array_elements(school.configuration->'classes') c where c.value->>'id'=batch.class_id;
  if cls->>'campusId' is distinct from batch.campus_id or academic_start is distinct from batch.year_start or academic_end is distinct from batch.year_end
     or btrim(concat_ws(' ',cls->>'grade',cls->>'section'))<>batch.class_name then
   raise exception using errcode='40001',message='The class or academic year changed. Ask Examinations to prepare a new draft.';
  end if;
  if exists(
   with live as (
    select s.value->>'id' as student_id,s.value->>'name' as name,s.value->>'admissionNo' as admission_number
    from public.academyos_marks_roster(school.configuration,batch.class_id) roster
    join jsonb_array_elements(school.configuration->'students') s on s.value->>'id'=roster.student_id
   ), snapshot as (
    select student_id,student_name,admission_number from public.academyos_report_cards where run_id=p_id
   )
   select 1 from live full join snapshot using (student_id)
   where live.name is distinct from snapshot.student_name or live.admission_number is distinct from snapshot.admission_number
  ) then
   raise exception using errcode='40001',message='The class roster changed. Ask Examinations to prepare a new draft.';
  end if;
  update public.academyos_report_runs set status='published',published_at=now(),published_on=(p_values->>'today')::date,
   published_by=p_actor,publisher_name=principal->>'name',revision=revision+1 where id=p_id;
 elsif p_action='discard' and p_role='Examinations' and batch.status='draft' then
  update public.academyos_report_runs set status='discarded',closed_at=now(),closed_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action='withdraw' and p_role='Principal' and batch.status='published' then
  update public.academyos_report_runs set status='withdrawn',closed_at=now(),closed_by=p_actor,
   withdrawal_reason=btrim(p_values->>'reason'),revision=revision+1 where id=p_id;
 else
  raise exception using errcode='22023',message='This action is unavailable for this report.';
 end if;
end;
$$;

create function public.academyos_family_report_cards(p_link uuid,p_user uuid,p_email text,p_revision integer,p_report uuid,p_page integer)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with eligible as (
  select l.workspace_id,l.student_id
  from public.academyos_family_links l
  join public.academyos_workspaces s on s.id=l.workspace_id and s.revision=p_revision
  where l.id=p_link and l.user_id=p_user and l.email=p_email and l.accepted_at is not null and l.revoked_at is null
   and exists(select 1 from jsonb_array_elements(s.configuration->'students') student where student.value->>'id'=l.student_id)
   and ((l.role='guardian' and s.configuration->'brand'->'parentPortal'='true'::jsonb) or
        (l.role='student' and s.configuration->'brand'->'studentPortal'='true'::jsonb))
 ), reports as (
  select r.id,r.title,r.class_name,r.campus_name,r.school_name,r.published_on,r.academic_year,r.publisher_name,r.published_at,
   case when p_report is not null then jsonb_build_object('studentName',c.student_name,'admissionNumber',c.admission_number,'marks',c.marks) end as card
  from eligible l join public.academyos_report_runs r on r.workspace_id=l.workspace_id and r.status='published'
  join public.academyos_report_cards c on c.run_id=r.id and c.student_id=l.student_id
  where p_report is null or r.id=p_report
  order by r.published_at desc,r.id desc limit 21 offset p_page*20
 )
 select jsonb_build_object('reports',coalesce((select jsonb_agg(to_jsonb(page)-'published_at' order by page.published_at desc,page.id desc) from (select * from reports limit 20) page),'[]'::jsonb),
  'hasMore',(select count(*)>20 from reports))
 where exists(select 1 from eligible);
$$;

revoke all on function public.academyos_update_report_run(uuid,integer,uuid,integer,uuid,text,text,text,jsonb),
 public.academyos_family_report_cards(uuid,uuid,text,integer,uuid,integer) from public,anon,authenticated;
grant execute on function public.academyos_update_report_run(uuid,integer,uuid,integer,uuid,text,text,text,jsonb),
 public.academyos_family_report_cards(uuid,uuid,text,integer,uuid,integer) to service_role;

commit;
