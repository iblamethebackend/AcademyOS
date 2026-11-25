-- Deploy the updated workspace API before applying this migration to an existing environment.
begin;

revoke all on public.academyos_workspaces from public, anon, authenticated;
-- Table-level revokes do not remove the column grants in the original schema.
revoke insert (id, owner_id, slug, school_name, configuration, revision, created_at, updated_at),
       update (id, owner_id, slug, school_name, configuration, revision, created_at, updated_at)
 on public.academyos_workspaces from public, anon, authenticated;
grant select on public.academyos_workspaces to authenticated;
grant select, insert, update on public.academyos_workspaces to service_role;

drop policy if exists "owner_create" on public.academyos_workspaces;
drop policy if exists "owner_update" on public.academyos_workspaces;

commit;
