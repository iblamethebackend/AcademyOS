-- Read-only checks to run after applying schema.sql to the intended project.
select current_database(), current_user;
select schemaname, tablename, rowsecurity
from pg_tables where schemaname='public' and tablename='academyos_workspaces';
select policyname,cmd,roles,qual,with_check
from pg_policies where schemaname='public' and tablename='academyos_workspaces';
select grantee,privilege_type from information_schema.role_table_grants
where table_schema='public' and table_name='academyos_workspaces';
select grantee,column_name,privilege_type from information_schema.role_column_grants
where table_schema='public' and table_name='academyos_workspaces' and privilege_type='UPDATE';
select role_name,
 has_column_privilege(role_name, 'public.academyos_workspaces', 'id', 'SELECT') as can_read_workspace_metadata,
 has_column_privilege(role_name, 'public.academyos_workspaces', 'configuration', 'SELECT') as can_read_full_configuration,
 has_any_column_privilege(role_name, 'public.academyos_workspaces', 'INSERT') as can_insert,
 has_any_column_privilege(role_name, 'public.academyos_workspaces', 'UPDATE') as can_update,
 has_table_privilege(role_name, 'public.academyos_workspaces', 'DELETE') as can_delete
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name);
select policyname,cmd,roles from pg_policies
where schemaname='storage' and tablename='objects'
 and policyname in ('school_owner_task_file_insert','school_owner_task_file_read');
