begin;

create table public.academyos_admissions (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_name text not null check (length(btrim(student_name)) between 2 and 120),
 guardian_name text not null check (length(btrim(guardian_name)) between 2 and 120),
 guardian_email text not null check (length(btrim(guardian_email)) between 3 and 254),
 grade text not null check (length(btrim(grade)) between 1 and 40),
 source text not null default '' check (length(source)<=80),
 follow_up_on date,
 stage text not null default 'enquiry' check (stage in ('enquiry','applied','interaction','offered','fee_verified','admitted','withdrawn')),
 receipt_reference text check (length(btrim(receipt_reference)) between 3 and 100),
 enrolled_class_id text,
 admission_number text,
 created_at timestamptz not null default now(),
 revision integer not null default 1,
 check (stage not in ('fee_verified','admitted') or receipt_reference is not null),
 check ((stage='admitted')=(admission_number is not null and enrolled_class_id is not null))
);
create index academyos_admissions_list on public.academyos_admissions (workspace_id,created_at desc,id desc);
create index academyos_admissions_stage_list on public.academyos_admissions (workspace_id,stage,created_at desc,id desc);
create table public.academyos_admission_events (
 admission_id uuid references public.academyos_admissions(id) on delete cascade,
 revision integer,
 stage text not null,
 actor uuid references auth.users(id) on delete set null,
 recorded_at timestamptz not null default now(),
 primary key (admission_id,revision)
);
alter table public.academyos_admissions enable row level security;
alter table public.academyos_admission_events enable row level security;
revoke all on public.academyos_admissions,public.academyos_admission_events from public,anon,authenticated;
grant select,insert,update on public.academyos_admissions to service_role;
grant select,insert on public.academyos_admission_events to service_role;

create function public.academyos_admissions_summary(p_workspace uuid,p_today date)
returns table(stage text,total integer,due integer)
language sql stable security invoker set search_path=''
as $$
 select a.stage,count(*)::integer,count(*) filter (
  where a.follow_up_on<=p_today and a.stage not in ('admitted','withdrawn')
 )::integer
 from public.academyos_admissions a where a.workspace_id=p_workspace group by a.stage;
$$;

create function public.academyos_update_admission(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_action text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 application public.academyos_admissions;
 next_stage text;
 class_index integer;
 class_row jsonb;
 number_value text;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_setup_revision for update;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload admissions and try again.';
 end if;

 if p_action='create' and p_revision=0 then
  if not coalesce((school.configuration->'academic'->'grades') ? (p_values->>'grade'),false) then
   raise exception using errcode='22023',message='Choose a grade configured by your school.';
  end if;
  insert into public.academyos_admissions (id,workspace_id,student_name,guardian_name,guardian_email,grade,source,follow_up_on)
  values (p_id,p_workspace,p_values->>'studentName',p_values->>'guardianName',p_values->>'email',
   p_values->>'grade',p_values->>'source',(p_values->>'followUpOn')::date)
  on conflict (id) do nothing;
  if found then
   insert into public.academyos_admission_events(admission_id,revision,stage,actor) values (p_id,1,'enquiry',p_actor);
  elsif not exists (select 1 from public.academyos_admissions where id=p_id and workspace_id=p_workspace
   and student_name=p_values->>'studentName' and guardian_name=p_values->>'guardianName'
   and guardian_email=p_values->>'email' and grade=p_values->>'grade') then
   raise exception using errcode='40001',message='This enquiry already exists. Reload the admissions list.';
  end if;
  return;
 end if;

 select * into application from public.academyos_admissions
 where id=p_id and workspace_id=p_workspace and revision=p_revision for update;
 if not found or application.stage in ('admitted','withdrawn') then
  raise exception using errcode='40001',message='This application changed or closed. Reload the admissions list.';
 end if;
 if p_action='follow_up' then
  update public.academyos_admissions set follow_up_on=(p_values->>'followUpOn')::date,revision=revision+1 where id=p_id;
  return;
 end if;

 next_stage := case when p_action='withdraw' then 'withdrawn'
  when p_action='advance' then case application.stage
   when 'enquiry' then 'applied' when 'applied' then 'interaction' when 'interaction' then 'offered'
   when 'offered' then 'fee_verified' when 'fee_verified' then 'admitted'
  end end;
 if next_stage is null then raise exception using errcode='22023',message='Choose an available admissions action.'; end if;
 if next_stage='fee_verified' and not coalesce(length(btrim(p_values->>'receiptReference')) between 3 and 100,false) then
  raise exception using errcode='22023',message='Enter the receipt reference from Finance before continuing.';
 end if;

 if next_stage='admitted' then
  select (cls.ordinality-1)::integer,cls.value into class_index,class_row
  from jsonb_array_elements(school.configuration->'classes') with ordinality cls(value,ordinality)
  where cls.value->>'id'=p_values->>'classId' and cls.value->>'grade'=application.grade;
  if not found or jsonb_array_length(coalesce(class_row->'studentIds','[]'))>=1000
   or jsonb_array_length(school.configuration->'students')>=2000 then
   raise exception using errcode='22023',message='Choose an available section for the requested grade.';
  end if;
  number_value := btrim(p_values->>'admissionNumber');
  if number_value is null or length(number_value) not between 1 and 64 then
   raise exception using errcode='22023',message='Enter a valid admission number.';
  end if;
  if exists (select 1 from jsonb_array_elements(school.configuration->'students') student
    where lower(btrim(student.value->>'admissionNo'))=lower(number_value) or student.value->>'id'=p_id::text) then
   raise exception using errcode='23505',message='This admission number or student record already exists.';
  end if;
  update public.academyos_workspaces
  set configuration=jsonb_set(
    jsonb_set(school.configuration,'{students}',(school.configuration->'students') ||
      jsonb_build_array(jsonb_build_object('id',p_id::text,'name',application.student_name,'admissionNo',number_value,'grade',application.grade))),
    array['classes',class_index::text,'studentIds'],coalesce(class_row->'studentIds','[]') || to_jsonb(p_id::text)),
   revision=revision+1,updated_at=now()
  where id=p_workspace;
 end if;

 update public.academyos_admissions set stage=next_stage,revision=revision+1,
  receipt_reference=case when next_stage='fee_verified' then nullif(btrim(p_values->>'receiptReference'),'') else receipt_reference end,
  enrolled_class_id=case when next_stage='admitted' then class_row->>'id' end,
  admission_number=number_value,
  follow_up_on=case when next_stage not in ('admitted','withdrawn') then follow_up_on end
 where id=p_id;
 insert into public.academyos_admission_events(admission_id,revision,stage,actor)
 values(p_id,p_revision+1,next_stage,p_actor);
end;
$$;

revoke all on function public.academyos_admissions_summary(uuid,date), public.academyos_update_admission(uuid,integer,uuid,integer,uuid,text,jsonb)
 from public,anon,authenticated;
grant execute on function public.academyos_admissions_summary(uuid,date), public.academyos_update_admission(uuid,integer,uuid,integer,uuid,text,jsonb)
 to service_role;

commit;
