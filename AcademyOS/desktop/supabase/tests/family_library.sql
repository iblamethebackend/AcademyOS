-- Run on a test database after applying the workspace schema and migrations through family_library.
begin;

do $$
declare
 school uuid := gen_random_uuid();
 other_school uuid := gen_random_uuid();
 guardian uuid := gen_random_uuid();
 student_account uuid := gen_random_uuid();
 guardian_link uuid := gen_random_uuid();
 student_link uuid := gen_random_uuid();
 unaccepted_link uuid := gen_random_uuid();
 checked_out_book uuid := gen_random_uuid();
 available_book uuid := gen_random_uuid();
 sibling_book uuid := gen_random_uuid();
 other_book uuid := gen_random_uuid();
 active_copy uuid := gen_random_uuid();
 returned_copy uuid := gen_random_uuid();
 sibling_copy uuid := gen_random_uuid();
 other_copy uuid := gen_random_uuid();
 active_loan uuid := gen_random_uuid();
 setup jsonb := '{"version":1,"brand":{"parentPortal":true,"studentPortal":true},
  "students":[{"id":"child-a","grade":"Grade 8"},{"id":"child-b","grade":"Grade 9"}]}';
 today date := '2026-11-26';
 result jsonb;
begin
 insert into auth.users(id,email) values
 (guardian,guardian::text||'@example.test'),(student_account,student_account::text||'@example.test');
 insert into public.academyos_workspaces(id,owner_id,slug,school_name,configuration) values
 (school,guardian,'library-'||left(school::text,8),'Library test school',setup),
 (other_school,guardian,'library-'||left(other_school::text,8),'Another school',setup);
 insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version) values
 (guardian_link,school,'child-a','guardian',guardian::text||'@example.test',guardian,now(),'family-portal-v1'),
 (student_link,school,'child-a','student',student_account::text||'@example.test',student_account,now(),'family-portal-v1'),
 (unaccepted_link,school,'child-b','guardian',guardian::text||'@example.test',null,null,null);
 insert into public.academyos_library_books(id,workspace_id,title,author) values
 (checked_out_book,school,'Science Reader','N. Ray'),(available_book,school,'Mathematics Reader','N. Ray'),
 (sibling_book,school,'Sibling Book',''),(other_book,other_school,'Different School Book','N. Ray');
 insert into public.academyos_library_copies(id,workspace_id,book_id,code) values
 (active_copy,school,checked_out_book,'SCIENCE-1'),(returned_copy,school,available_book,'MATH-1'),
 (sibling_copy,school,sibling_book,'SIBLING-1'),(other_copy,other_school,other_book,'OTHER-1');
 insert into public.academyos_library_loans(id,workspace_id,copy_id,student_id,student_name,admission_number,issued_on,due_on,returned_at,returned_on) values
 (active_loan,school,active_copy,'child-a','Child A','A1',today-8,today-1,null,null),
 (gen_random_uuid(),school,returned_copy,'child-a','Child A','A1',today-10,today-2,now(),today-3),
 (gen_random_uuid(),school,sibling_copy,'child-b','Child B','B1',today-8,today+1,null,null),
 (gen_random_uuid(),other_school,other_copy,'child-a','Another Child','OTHER',today-8,today+1,null,null);

 assert not has_function_privilege('anon','public.academyos_family_library(uuid,uuid,text,integer,text,text,integer,date)','EXECUTE');
 assert not has_function_privilege('authenticated','public.academyos_family_library(uuid,uuid,text,integer,text,text,integer,date)','EXECUTE');
 set local role service_role;

 result := public.academyos_family_library(guardian_link,guardian,guardian::text||'@example.test',1,'loans','',0,today);
 assert result = jsonb_build_object('records',jsonb_build_array(jsonb_build_object(
  'id',active_loan,'title','Science Reader','author','N. Ray','dueOn',today-1
 )),'hasMore',false,'today',today), 'only the selected child’s open loan and family-visible fields should be returned';
 assert public.academyos_family_library(student_link,student_account,student_account::text||'@example.test',1,'loans','',0,today)=result;
 assert public.academyos_family_library(guardian_link,guardian,guardian::text||'@example.test',1,'catalogue','',0,today) is null;
 assert public.academyos_family_library(guardian_link,student_account,guardian::text||'@example.test',1,'loans','',0,today) is null;
 assert public.academyos_family_library(guardian_link,guardian,'other@example.test',1,'loans','',0,today) is null;
 assert public.academyos_family_library(unaccepted_link,guardian,guardian::text||'@example.test',1,'loans','',0,today) is null;
 assert public.academyos_family_library(guardian_link,guardian,guardian::text||'@example.test',2,'loans','',0,today) is null;

 result := public.academyos_family_library(student_link,student_account,student_account::text||'@example.test',1,'catalogue','n. rAy',0,today);
 assert result->'records'=jsonb_build_array(
  jsonb_build_object('id',available_book,'title','Mathematics Reader','author','N. Ray','available',true),
  jsonb_build_object('id',checked_out_book,'title','Science Reader','author','N. Ray','available',false)
 ), 'search must be case insensitive and scoped to the school, with no borrower or copy identifiers';

 reset role;
 insert into public.academyos_library_books(id,workspace_id,title)
 select gen_random_uuid(),school,'Fixture title '||lpad(value::text,2,'0') from generate_series(1,21) value;
 set local role service_role;
 result := public.academyos_family_library(student_link,student_account,student_account::text||'@example.test',1,'catalogue','fixture',0,today);
 assert jsonb_array_length(result->'records')=20 and result->'hasMore'='true'::jsonb;
 result := public.academyos_family_library(student_link,student_account,student_account::text||'@example.test',1,'catalogue','fixture',1,today);
 assert jsonb_array_length(result->'records')=1 and result->'records'->0->>'title'='Fixture title 21'
  and result->'hasMore'='false'::jsonb;

 reset role;
 update public.academyos_family_links set revoked_at=now() where id=guardian_link;
 update public.academyos_workspaces set revision=2,configuration=jsonb_set(configuration,'{brand,studentPortal}','false')
 where id=school;
 set local role service_role;
 assert public.academyos_family_library(guardian_link,guardian,guardian::text||'@example.test',2,'loans','',0,today) is null;
 assert public.academyos_family_library(student_link,student_account,student_account::text||'@example.test',2,'catalogue','',0,today) is null;
end;
$$;

rollback;
