-- Run on a test database after applying the workspace schema, attendance,
-- homework, family portals, and My Class migrations.
begin;

do $$
declare
 school_id uuid := gen_random_uuid();
 other_school uuid := gen_random_uuid();
 owner_id uuid := gen_random_uuid();
 earlier uuid := gen_random_uuid();
 latest uuid := gen_random_uuid();
 draft uuid := gen_random_uuid();
 other_class uuid := gen_random_uuid();
 other_workspace uuid := gen_random_uuid();
 setup jsonb := '{
  "version":1,
  "brand":{"parentPortal":true},
  "classes":[
   {"id":"section-a","classTeacherId":"teacher-a","studentIds":["student-a","orphan"]},
   {"id":"section-b","classTeacherId":"teacher-b","subjectTeachers":[{"memberId":"teacher-a","subject":"Math"}],"studentIds":["student-b"]}
  ],
  "students":[{"id":"student-a"},{"id":"student-b"}]
 }';
 result jsonb;
begin
 insert into auth.users(id,email) values(owner_id,owner_id::text||'@example.test');
 insert into public.academyos_workspaces(id,owner_id,slug,school_name,configuration) values
 (school_id,owner_id,'class-'||left(school_id::text,8),'Main school',setup),
 (other_school,owner_id,'class-'||left(other_school::text,8),'Other school',setup);

 insert into public.academyos_timetable_periods
  (id,workspace_id,class_id,teacher_member_id,subject,school_date,starts_at,ends_at)
 values
 (earlier,school_id,'section-a','teacher-b','English','2026-11-10','08:00','09:00'),
 (latest,school_id,'section-a','teacher-b','Math','2026-11-10','10:00','11:00'),
 (draft,school_id,'section-a','teacher-a','English','2026-11-10','12:00','13:00'),
 (other_class,school_id,'section-b','teacher-a','Math','2026-11-10','14:00','15:00'),
 (other_workspace,other_school,'section-a','teacher-a','Math','2026-11-10','16:00','17:00');
 insert into public.academyos_attendance_registers(period_id,status,finalized_at) values
 (earlier,'finalized',now()),(latest,'finalized',now()),(draft,'draft',null),
 (other_class,'finalized',now()),(other_workspace,'finalized',now());
 insert into public.academyos_attendance_entries(period_id,student_id,status) values
 (earlier,'student-a','Absent'),(latest,'student-a','Late'),(draft,'student-a','Excused'),
 (latest,'student-b','Present'),(latest,'orphan','Present'),
 (other_class,'student-a','Absent'),(other_workspace,'student-a','Present');

 insert into public.academyos_family_links
  (id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version,revoked_at)
 values
 (gen_random_uuid(),school_id,'student-a','guardian','active@example.test',owner_id,now(),'family-portal-v1',null),
 (gen_random_uuid(),school_id,'student-a','guardian','invited@example.test',null,null,null,null),
 (gen_random_uuid(),school_id,'student-a','guardian','revoked@example.test',owner_id,now(),'family-portal-v1',now()),
 (gen_random_uuid(),school_id,'student-a','guardian','deleted@example.test',null,now(),'family-portal-v1',null),
 (gen_random_uuid(),school_id,'student-a','student','self@example.test',owner_id,now(),'family-portal-v1',null),
 (gen_random_uuid(),school_id,'student-b','guardian','other-student@example.test',owner_id,now(),'family-portal-v1',null),
 (gen_random_uuid(),other_school,'student-a','guardian','other-school@example.test',owner_id,now(),'family-portal-v1',null);

 assert not has_function_privilege('anon',
  'public.academyos_class_teacher_overview(uuid,integer,text,text,date,date)','EXECUTE');
 assert not has_function_privilege('authenticated',
  'public.academyos_class_teacher_overview(uuid,integer,text,text,date,date)','EXECUTE');
 set local role service_role;

 result := public.academyos_class_teacher_overview(school_id,1,'teacher-a','section-a','2026-11-01','2026-11-30');
 assert result = '{
  "marks":[{"studentId":"student-a","date":"2026-11-10","status":"Late"}],
  "contacts":[{"studentId":"student-a","email":"active@example.test"}]
 }'::jsonb, 'only the latest finalized mark and active current guardian should be returned';

 assert public.academyos_class_teacher_overview(school_id,1,'teacher-a','section-b','2026-11-01','2026-11-30') is null,
  'subject teaching alone must not grant access';
 assert public.academyos_class_teacher_overview(school_id,2,'teacher-a','section-a','2026-11-01','2026-11-30') is null,
  'a mismatched workspace revision must not grant access';
 assert public.academyos_class_teacher_overview(school_id,1,'teacher-a','section-a','2026-10-01','2026-11-30') is null,
  'a range exceeding one month must not be read';

 update public.academyos_workspaces set revision=2,configuration=jsonb_set(configuration,'{brand,parentPortal}','false')
  where id=school_id;
 result := public.academyos_class_teacher_overview(school_id,2,'teacher-a','section-a','2026-11-01','2026-11-30');
 assert jsonb_array_length(result->'marks')=1 and result->'contacts'='[]'::jsonb,
  'disabling the parent portal must hide contacts and preserve attendance';
end;
$$;

rollback;
