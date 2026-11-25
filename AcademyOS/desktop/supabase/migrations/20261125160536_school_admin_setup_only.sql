-- Deploy the setup-only application and file routes before applying this migration.
begin;

revoke select on public.academyos_workspaces from public, anon, authenticated;
revoke select (configuration) on public.academyos_workspaces from public, anon, authenticated;
grant select (id, owner_id, slug, school_name, revision, created_at, updated_at)
 on public.academyos_workspaces to authenticated;

-- Service-role routes sign individual setup files. Ownership no longer opens the shared bucket.
drop policy if exists "school_owner_task_file_insert" on storage.objects;
drop policy if exists "school_owner_task_file_read" on storage.objects;

commit;
