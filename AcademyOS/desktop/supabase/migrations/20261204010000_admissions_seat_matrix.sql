begin;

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
