-- Performance: API routes resolve the caller's school on every request and used to download the whole
-- configuration (up to ~320 KB for a large school) each time. A stored content hash lets the server keep the
-- configuration in memory and download it again only when it actually changed. The revision is not a safe key on
-- its own: some writers (e.g. academyos_prepare_teaching_invitation) change the configuration without bumping it.
-- The hash is computed by Postgres on every write, so it can never be stale.
begin;
alter table public.academyos_workspaces
 add column if not exists configuration_hash text generated always as (md5(configuration::text)) stored;
commit;
notify pgrst, 'reload schema';
