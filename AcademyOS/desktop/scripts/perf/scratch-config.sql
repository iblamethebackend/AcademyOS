-- DEV-only: creates the perf-scratch-db workspace, a clone of qa-test-school with a large-school configuration
-- (2,500 students, 64 classes, ~180 staff). Delete with scripts/perf/scratch-drop.sql.
do $$
declare
 qa constant uuid:='82a94828-1f37-47fa-b1a6-fb8ca0638f97';
 ws constant uuid:='dbdbdbdb-0000-4000-8000-000000000001';
 cfg jsonb; students jsonb; classes jsonb; members jsonb; sids jsonb; tids jsonb;
begin
 select configuration into cfg from public.academyos_workspaces where id=qa;
 select jsonb_agg(jsonb_build_object('id','ps-'||lpad(g::text,4,'0'),'name','Student '||g,'grade','Grade '||(5+(g%4)),'admissionNo','PS-'||lpad(g::text,4,'0')) order by g)
  into students from generate_series(1,2500) g;
 select jsonb_agg(jsonb_build_object('id','pt-'||lpad(g::text,3,'0'),'name','Teacher '||g,'role','Teacher','email','pt'||g||'@perf.academyos.test','status','Active') order by g)
  into members from generate_series(1,150) g;
 select jsonb_agg(jsonb_build_object('id','pc-'||lpad(c::text,2,'0'),'grade','Grade '||(5+(c%4)),'section',chr(65+(c/4)),'campusId','qa-main',
   'studentIds',(select jsonb_agg('ps-'||lpad(s::text,4,'0') order by s) from generate_series((c-1)*39+1, least(c*39,2500)) s),
   'classTeacherId','pt-'||lpad(c::text,3,'0'),
   'subjectTeachers',jsonb_build_array(jsonb_build_object('subject','Mathematics','memberId','pt-'||lpad((c+64)::text,3,'0')),
                                       jsonb_build_object('subject','Science','memberId','qa-teacher-2'))) order by c)
  into classes from generate_series(1,64) c;
 -- qa-teacher's own classes grow to 40 students each so teacher scopes see realistic rosters.
 cfg:=jsonb_set(cfg,'{classes}',(select jsonb_agg(case when x->>'id' like 'qa-%' then jsonb_set(x,'{studentIds}',(x->'studentIds')||(select jsonb_agg('ps-'||lpad(s::text,4,'0')) from generate_series(1,36) s)) else x end) from jsonb_array_elements(cfg->'classes') x)||classes);
 cfg:=jsonb_set(cfg,'{students}',(cfg->'students')||students);
 cfg:=jsonb_set(cfg,'{members}',(cfg->'members')||members);
 select jsonb_agg('pt-'||lpad(g::text,3,'0')) into tids from generate_series(1,150) g;
 select jsonb_agg('ps-'||lpad(g::text,4,'0')) into sids from generate_series(1,2500) g;
 cfg:=jsonb_set(cfg,'{campuses,0,staffIds}',(cfg#>'{campuses,0,staffIds}')||tids);
 cfg:=jsonb_set(cfg,'{campuses,0,studentIds}',(cfg#>'{campuses,0,studentIds}')||sids);
 cfg:=jsonb_set(cfg,'{school,slug}','"perf-scratch-db"');
 insert into public.academyos_workspaces(id,owner_id,slug,school_name,configuration,revision)
 select ws,owner_id,'perf-scratch-db','Perf Scratch School',cfg,1 from public.academyos_workspaces where id=qa;
 insert into public.academyos_invitations(workspace_id,member_id,email,name,role,department_id,status,user_id,delivery_status,expires_at,sent_at,accepted_at)
 select ws,member_id,email,name,role,department_id,status,user_id,delivery_status,expires_at,sent_at,accepted_at from public.academyos_invitations where workspace_id=qa and status='accepted';
 insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,approved_by,approved_at,accepted_at,consent_version,student_consent_at,student_consent_by)
 select ('dbdbdbdb-0000-4000-8000-'||lpad((row_number() over ())::text,12,'0'))::uuid,ws,student_id,role,email,user_id,approved_by,approved_at,accepted_at,consent_version,student_consent_at,student_consent_by
 from public.academyos_family_links where workspace_id=qa;
end $$;
select id, pg_column_size(configuration) from public.academyos_workspaces where slug='perf-scratch-db';
