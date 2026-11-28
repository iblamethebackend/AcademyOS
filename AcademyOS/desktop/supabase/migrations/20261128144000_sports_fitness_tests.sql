begin;

create table public.academyos_fitness_tests (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 class_id text not null check (length(class_id) between 1 and 64),
 class_name text not null,
 name text not null check (length(btrim(name)) between 1 and 80),
 test_date date not null,
 unit text not null check (unit in ('s','min','cm','m','km','reps','laps')),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique (workspace_id,id)
);
create unique index academyos_fitness_test_name
 on public.academyos_fitness_tests(workspace_id,campus_id,class_id,test_date,lower(name));
create index academyos_fitness_test_calendar
 on public.academyos_fitness_tests(workspace_id,test_date desc,campus_id,id);

create table public.academyos_fitness_results (
 workspace_id uuid not null,
 test_id uuid not null,
 student_id text not null check (length(student_id) between 1 and 64),
 status text not null check (status in ('measured','absent','excused','pending')),
 value numeric check (value between 0 and 1000000 and value=round(value,2)),
 check ((status='measured')=(value is not null)),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key (workspace_id,test_id,student_id),
 foreign key (workspace_id,test_id) references public.academyos_fitness_tests(workspace_id,id) on delete cascade
);

alter table public.academyos_fitness_tests enable row level security;
alter table public.academyos_fitness_results enable row level security;
revoke all on public.academyos_fitness_tests,public.academyos_fitness_results from public,anon,authenticated;
grant select,insert,update(name,test_date,unit,revision,updated_by,updated_at) on public.academyos_fitness_tests to service_role;
grant select,insert,update(status,value,updated_by,updated_at) on public.academyos_fitness_results to service_role;

create function public.academyos_fitness_class(p_school jsonb,p_campus text,p_class text)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select c from jsonb_array_elements(coalesce(p_school->'classes','[]'::jsonb)) c
 where c->>'id'=p_class and c->>'campusId'=p_campus;
$$;

create function public.academyos_read_fitness(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_test uuid,p_campus text,p_page integer,p_today date
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 options jsonb:='[]';
 records jsonb;
 has_more boolean;
 selected_test public.academyos_fitness_tests;
 roster jsonb;
 scores jsonb;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload fitness tests.'; end if;
 if p_view not in ('tests','sheet','summary') or (p_member is null)<>(p_view='summary') then
  raise exception using errcode='22023',message='Choose a valid fitness view.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where p_member is null or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='sheet' then
  select * into selected_test from public.academyos_fitness_tests t
   where t.workspace_id=p_workspace and t.id=p_test and t.campus_id=any(campus_ids);
  if not found then raise exception using errcode='22023',message='Choose a fitness test at a campus assigned to you.'; end if;
  roster:=public.academyos_fitness_class(school,selected_test.campus_id,selected_test.class_id);
  select coalesce(jsonb_agg(jsonb_build_object('id',s->>'id','name',s->>'name','admissionNo',s->>'admissionNo',
   'status',coalesce(r.status,'pending'),'value',r.value) order by lower(s->>'name'),s->>'id'),'[]') into scores
  from jsonb_array_elements(school->'students') s left join public.academyos_fitness_results r
   on r.workspace_id=p_workspace and r.test_id=p_test and r.student_id=s->>'id'
  where (roster->'studentIds') ? (s->>'id');
  return jsonb_build_object(
   'test',jsonb_build_object('id',selected_test.id,'campusId',selected_test.campus_id,'classId',selected_test.class_id,
    'className',coalesce(nullif(btrim(concat_ws(' ',roster->>'grade',roster->>'section')),''),selected_test.class_name),'name',selected_test.name,'date',selected_test.test_date,
    'unit',selected_test.unit,'revision',selected_test.revision),
   'today',p_today,'classAvailable',roster is not null,'students',scores);
 end if;

 if p_view='tests' then
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','campusId',c->>'campusId',
   'name',btrim(concat_ws(' ',c->>'grade',c->>'section'))) order by c->>'grade',c->>'section',c->>'id'),'[]')
   into options from jsonb_array_elements(coalesce(school->'classes','[]'::jsonb)) c
   where (c->>'campusId')=any(campus_ids) and jsonb_array_length(coalesce(c->'studentIds','[]'::jsonb))>0;
 end if;

 with visible as materialized (
  select t.id,t.campus_id,t.class_id,t.class_name,t.name,t.test_date,t.unit,t.revision
  from public.academyos_fitness_tests t
  where t.workspace_id=p_workspace and t.campus_id=any(campus_ids) and (p_campus is null or t.campus_id=p_campus)
  order by t.test_date desc,t.id limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by test_date desc,id) n from visible
 ), student_ids as materialized (
  select distinct s->>'id' as id from jsonb_array_elements(school->'students') s
 ), test_rows as (
  select t.*,c.roster,counts.total,counts.recorded
  from numbered t
  cross join lateral (select public.academyos_fitness_class(school,t.campus_id,t.class_id) roster) c
  cross join lateral (
   select count(*) total,count(*) filter(where r.status<>'pending') recorded
   from jsonb_array_elements_text(coalesce(c.roster->'studentIds','[]'::jsonb)) e(id)
   join student_ids s on s.id=e.id
   left join public.academyos_fitness_results r on r.workspace_id=p_workspace and r.test_id=t.id and r.student_id=e.id
  ) counts
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'campusId',t.campus_id,'classId',t.class_id,
  'className',coalesce(nullif(btrim(concat_ws(' ',t.roster->>'grade',t.roster->>'section')),''),t.class_name),
  'name',t.name,'date',t.test_date,'unit',t.unit,'revision',t.revision,
  'recorded',t.recorded,'total',t.total,'classAvailable',t.roster is not null,
  'settingsLocked',p_member is not null and exists(select 1 from public.academyos_fitness_results r
   where r.workspace_id=p_workspace and r.test_id=t.id and r.status<>'pending'))
  order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from test_rows t;
 return jsonb_build_object('today',p_today,'campuses',campuses,'classes',options,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_fitness(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_test uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 selected_test public.academyos_fitness_tests;
 class_record jsonb;
 campus text;
 class_key text;
 test_name text:=p_values->>'name';
 test_day date:=(p_values->>'date')::date;
 unit_value text:=p_values->>'unit';
 expected_revision integer:=(p_values->>'revision')::integer;
 entries jsonb:=p_values->'entries';
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload fitness tests.'; end if;
 if p_action not in ('create','edit','save_results') then
  raise exception using errcode='22023',message='Choose a valid fitness action.';
 end if;

 if p_action='create' then
  campus:=p_values->>'campusId';
  class_key:=p_values->>'classId';
 else
  select * into selected_test from public.academyos_fitness_tests where id=p_test and workspace_id=p_workspace;
  campus:=selected_test.campus_id;
  class_key:=selected_test.class_id;
 end if;
 if campus is null or p_member is null or not exists (
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose a test at a campus assigned to you.'; end if;
 class_record:=public.academyos_fitness_class(school,campus,class_key);

 if p_action='create' then
  if class_record is null or jsonb_array_length(coalesce(class_record->'studentIds','[]'::jsonb))=0 then
   raise exception using errcode='22023',message='Choose a class with students at the selected campus.';
  end if;
  insert into public.academyos_fitness_tests(id,workspace_id,campus_id,class_id,class_name,name,test_date,unit,created_by,updated_by)
   values(p_test,p_workspace,campus,class_key,btrim(concat_ws(' ',class_record->>'grade',class_record->>'section')),
    test_name,test_day,unit_value,p_actor,p_actor) on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_fitness_tests t where t.id=p_test and t.workspace_id=p_workspace
   and t.campus_id=campus and t.class_id=class_key and t.name=test_name and t.test_date=test_day
   and t.unit=unit_value and t.created_by=p_actor) then raise unique_violation; end if;
  return;
 end if;

 if p_action='edit' then
  if (selected_test.name,selected_test.test_date,selected_test.unit) is not distinct from (test_name,test_day,unit_value) then return; end if;
  if selected_test.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This fitness test changed. Reload it before editing.';
  end if;
  if (selected_test.test_date,selected_test.unit) is distinct from (test_day,unit_value) and exists(
   select 1 from public.academyos_fitness_results r where r.workspace_id=p_workspace and r.test_id=p_test and r.status<>'pending'
  ) then raise exception using errcode='22023',message='The test date and unit are locked while results are recorded.'; end if;
  update public.academyos_fitness_tests set name=test_name,test_date=test_day,unit=unit_value,
   revision=revision+1,updated_by=p_actor,updated_at=now() where id=p_test and workspace_id=p_workspace;
  return;
 end if;

 if selected_test.test_date>p_today or class_record is null then
  raise exception using errcode='22023',message='Results require a class at this campus and a test date on or before today.';
 end if;
 if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 1000 then
  raise exception using errcode='22023',message='Enter results for students in this class.';
 end if;
 if exists(
  select 1 from jsonb_to_recordset(entries) e("studentId" text,status text,value numeric)
  left join jsonb_array_elements(school->'students') s on s->>'id'=e."studentId"
  where s is null or not coalesce((class_record->'studentIds') ? e."studentId",false)
   or e.status is null or e.status not in ('measured','absent','excused','pending')
   or (e.status='measured')<>(e.value is not null)
   or (e.value is not null and (e.value not between 0 and 1000000 or e.value<>round(e.value,2)
    or (selected_test.unit in ('reps','laps') and e.value<>trunc(e.value))))
 ) or exists(
  select 1 from jsonb_to_recordset(entries) e("studentId" text) group by e."studentId" having count(*)>1
 ) then raise exception using errcode='22023',message='Check the results and class roster before saving.'; end if;

 if not exists(
  select 1 from jsonb_to_recordset(entries) e("studentId" text,status text,value numeric)
  left join public.academyos_fitness_results r on r.workspace_id=p_workspace and r.test_id=p_test and r.student_id=e."studentId"
  where (coalesce(r.status,'pending'),r.value) is distinct from (e.status,e.value)
 ) then return; end if;
 if selected_test.revision is distinct from expected_revision then
  raise exception using errcode='40001',message='This fitness test changed. Reload results before saving.';
 end if;
 insert into public.academyos_fitness_results(workspace_id,test_id,student_id,status,value,updated_by)
 select p_workspace,p_test,e."studentId",e.status,e.value,p_actor
 from jsonb_to_recordset(entries) e("studentId" text,status text,value numeric)
 left join public.academyos_fitness_results r on r.workspace_id=p_workspace and r.test_id=p_test and r.student_id=e."studentId"
 where (coalesce(r.status,'pending'),r.value) is distinct from (e.status,e.value)
 on conflict(workspace_id,test_id,student_id) do update set status=excluded.status,value=excluded.value,
  updated_by=excluded.updated_by,updated_at=now();
 update public.academyos_fitness_tests set revision=revision+1,updated_by=p_actor,updated_at=now()
  where id=p_test and workspace_id=p_workspace;
end;
$$;

revoke execute on function public.academyos_fitness_class(jsonb,text,text),
 public.academyos_read_fitness(uuid,integer,text,text,uuid,text,integer,date),
 public.academyos_write_fitness(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_fitness_class(jsonb,text,text),
 public.academyos_read_fitness(uuid,integer,text,text,uuid,text,integer,date),
 public.academyos_write_fitness(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
