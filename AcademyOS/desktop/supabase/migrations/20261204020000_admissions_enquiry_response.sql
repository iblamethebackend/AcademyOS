begin;

alter table public.academyos_admissions
 add column first_response_at timestamptz,
 add column first_response_channel text check (first_response_channel in ('phone','email','whatsapp','in_person','other')),
 add column first_response_by uuid references auth.users(id) on delete set null,
 add constraint academyos_admissions_first_response_check check (
  (first_response_at is null and first_response_channel is null and first_response_by is null)
  or (first_response_at is not null and first_response_at>=created_at and first_response_channel is not null)
 );

create function public.academyos_admissions_response_metrics(p_workspace uuid,p_timezone text,p_as_of timestamptz)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with day_bounds as (
  select timezone(p_timezone,timezone(p_timezone,p_as_of)::date::timestamp) as starts_at
 )
 select jsonb_build_object(
  'dayStartsAt',(select starts_at from day_bounds),
  'newToday',count(*) filter (where a.created_at between d.starts_at and p_as_of),
  'overdueEnquiries',count(*) filter (
   where a.stage='enquiry' and a.first_response_at is null and a.created_at<=p_as_of-interval '24 hours'
  ),
  'averageResponseSeconds',round(avg(extract(epoch from (a.first_response_at-a.created_at))) filter (
   where a.first_response_at between d.starts_at and p_as_of
  ))
 )
 from public.academyos_admissions a cross join day_bounds d where a.workspace_id=p_workspace;
$$;

revoke all on function public.academyos_admissions_response_metrics(uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.academyos_admissions_response_metrics(uuid,text,timestamptz) to service_role;

create or replace function public.academyos_update_admission(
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
 seat_category text;
 seat_capacity integer;
 occupied integer;
 rte_reserved integer;
 rte_occupied integer;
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
 if p_action='first_response' then
  if application.first_response_at is not null then
   raise exception using errcode='40001',message='A first response has already been logged. Reload the admissions list.';
  end if;
  if not coalesce((p_values->>'channel') in ('phone','email','whatsapp','in_person','other'),false) then
   raise exception using errcode='22023',message='Choose how you first responded.';
  end if;
  update public.academyos_admissions
  set first_response_at=greatest(clock_timestamp(),application.created_at),first_response_channel=p_values->>'channel',
   first_response_by=p_actor,revision=revision+1
  where id=p_id;
  return;
 end if;
 if p_action='documents' then
  if jsonb_typeof(p_values->'documentChecklist') is distinct from 'object' then
   raise exception using errcode='22023',message='Choose a valid status for each admission document.';
  end if;
  update public.academyos_admissions
  set document_checklist=p_values->'documentChecklist',revision=revision+1
  where id=p_id and document_checklist is distinct from p_values->'documentChecklist';
  return;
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
  if not found or jsonb_array_length(school.configuration->'students')>=2000 then
   raise exception using errcode='22023',message='Choose an available section for the requested grade.';
  end if;
  seat_category := coalesce(p_values->>'seatCategory','general');
  if seat_category not in ('general','rte') then
   raise exception using errcode='22023',message='Choose a valid admission seat type.';
  end if;
  -- The workspace lock protects both seat counts and the roster update.
  seat_capacity := coalesce((class_row->>'seatCapacity')::integer,1000);
  occupied := jsonb_array_length(coalesce(class_row->'studentIds','[]'));
  rte_reserved := coalesce((class_row->>'rteReservedSeats')::integer,0);
  rte_occupied := jsonb_array_length(coalesce(class_row->'rteStudentIds','[]'));
  if occupied>=seat_capacity then
   raise exception using errcode='22023',message='This section is full. Choose another section.';
  end if;
  if seat_category='rte' then
   if rte_occupied>=rte_reserved then
    raise exception using errcode='22023',message='There are no reserved RTE seats available in this section.';
   end if;
   class_row := jsonb_set(class_row,'{rteStudentIds}',coalesce(class_row->'rteStudentIds','[]') || to_jsonb(p_id::text));
  elsif occupied-rte_occupied>=seat_capacity-rte_reserved then
   raise exception using errcode='22023',message='There are no general seats available in this section.';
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
    array['classes',class_index::text],
    jsonb_set(class_row,'{studentIds}',coalesce(class_row->'studentIds','[]') || to_jsonb(p_id::text))),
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

notify pgrst,'reload schema';
commit;
