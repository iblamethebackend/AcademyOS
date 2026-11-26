-- Run after schema.sql and 20261126123000_connected_lesson_planning.sql on a test database.
begin;
do $$
declare
 school_id uuid := gen_random_uuid();
 other_school uuid := gen_random_uuid();
 owner_id uuid := gen_random_uuid();
 topic_id uuid := gen_random_uuid();
 other_topic uuid := gen_random_uuid();
 plan_id uuid := gen_random_uuid();
 academic_start date := '2026-04-01';
 draft jsonb;
 result jsonb;
begin
 insert into auth.users(id,email) values(owner_id,owner_id::text||'@example.test');
 insert into public.academyos_workspaces(id,owner_id,slug,school_name,configuration)
 values
 (school_id,owner_id,'lesson-'||left(school_id::text,8),'Lesson planner test',
  jsonb_build_object('version',1,'school',jsonb_build_object('slug','lesson-'||left(school_id::text,8)),
   'academic',jsonb_build_object('start',academic_start,'end','2027-03-31'))),
 (other_school,owner_id,'lesson-'||left(other_school::text,8),'Other lesson planner test',
  jsonb_build_object('version',1,'school',jsonb_build_object('slug','lesson-'||left(other_school::text,8)),
   'academic',jsonb_build_object('start',academic_start,'end','2027-03-31')));

 assert not has_table_privilege('authenticated','public.academyos_syllabus_topics','SELECT');
 assert not has_table_privilege('anon','public.academyos_lesson_plans','SELECT');
 assert not has_table_privilege('service_role','public.academyos_lesson_plans','DELETE');
 assert not has_function_privilege('authenticated',
  'public.academyos_write_lesson_planner(uuid,integer,text,text,text,date,uuid,integer,text,jsonb)','EXECUTE');
 assert not has_function_privilege('authenticated',
  'public.academyos_read_lesson_planner(uuid,integer,text,text,text,date,integer)','EXECUTE');
 assert not has_function_privilege('anon','public.academyos_syllabus_coverage(uuid,integer,date)','EXECUTE');
 assert has_function_privilege('service_role',
  'public.academyos_write_lesson_planner(uuid,integer,text,text,text,date,uuid,integer,text,jsonb)','EXECUTE');
 set local role service_role;

 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  topic_id,0,'save_topic','{"title":"Fractions"}');
 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  topic_id,0,'save_topic','{"title":"Fractions"}');
 perform public.academyos_write_lesson_planner(other_school,1,'teacher-a','class-a','Mathematics',academic_start,
  other_topic,0,'save_topic','{"title":"Decimals"}');

 draft:=jsonb_build_object('topicId',topic_id,'title','Equivalent fractions','date','2026-11-26',
  'objective','Compare equivalent fractions with diagrams.','activities','Work in pairs.','materials','Fraction strips','status','draft');
 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  plan_id,0,'save_plan',draft);
 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  plan_id,0,'save_plan',draft);

 begin
  perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
   plan_id,1,'mark_taught','{}');
  raise exception 'A draft cannot be marked taught';
 exception when serialization_failure then null;
 end;
 begin
  perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
   gen_random_uuid(),0,'save_plan',draft||jsonb_build_object('topicId',other_topic));
  raise exception 'A plan cannot use another school''s topic';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.academyos_write_lesson_planner(school_id,1,'teacher-b','class-a','Mathematics',academic_start,
   topic_id,1,'set_coverage','{"covered":true}');
  raise exception 'A different teacher cannot change topic coverage';
 exception when serialization_failure then null;
 end;

 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  plan_id,1,'save_plan',draft||'{"status":"ready"}'::jsonb);
 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  plan_id,2,'mark_taught','{}');
 begin
  perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
   plan_id,2,'reopen_plan','{}');
  raise exception 'A stale tab cannot overwrite a taught plan';
 exception when serialization_failure then null;
 end;

 result:=public.academyos_read_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,0);
 assert jsonb_array_length(result->'topics')=1;
 assert jsonb_array_length(result->'plans')=1;
 assert result->'plans'->0->>'status'='taught';
 assert result->'topics'->0->>'covered'='false';
 assert public.academyos_read_lesson_planner(school_id,1,'teacher-b','class-a','Mathematics',academic_start,0)->'plans'='[]'::jsonb;
 assert public.academyos_read_lesson_planner(other_school,1,'teacher-a','class-a','Mathematics',academic_start,0)->'plans'='[]'::jsonb;
 assert public.academyos_syllabus_coverage(school_id,1,'2025-04-01')='[]'::jsonb;

 perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
  topic_id,1,'set_coverage','{"covered":true}');
 result:=public.academyos_syllabus_coverage(school_id,1,academic_start);
 assert result->0->>'total'='1';
 assert result->0->>'covered'='1';
 assert not (result->0 ? 'objective');
 assert public.academyos_syllabus_coverage(school_id,2,academic_start) is null;

 update public.academyos_workspaces set revision=2 where id=school_id;
 begin
  perform public.academyos_write_lesson_planner(school_id,1,'teacher-a','class-a','Mathematics',academic_start,
   plan_id,3,'reopen_plan','{}');
  raise exception 'A stale workspace revision cannot update a plan';
 exception when serialization_failure then null;
 end;
 raise notice 'Lesson planning checks passed';
end
$$;
rollback;
