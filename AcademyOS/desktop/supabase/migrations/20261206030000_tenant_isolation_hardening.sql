-- Tenant-isolation hardening (docs/SECURITY.md, findings DB-1 to DB-3).
--
-- Every AcademyOS table and function is meant to be reached only through the server (service_role) after the
-- API route has verified the caller's school membership. Supabase's default privileges in the public schema
-- grant ALL on new tables, sequences and functions to anon and authenticated, and Postgres grants EXECUTE on
-- every new function to PUBLIC. Each migration so far revoked those grants by hand; one missed revoke would
-- expose a table or SECURITY DEFINER function to any signed-in user of any school (or to anonymous callers).
-- Make the safe state the default instead, and close the grants that were already missed.

begin;

-- DB-1: new objects created by postgres in public are private unless a migration grants access explicitly.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- EXECUTE for PUBLIC is a global default, so it can only be revoked globally for the role. service_role keeps
-- its explicit default grant in public; extension functions created later in the extensions schema keep the
-- access they have today.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema extensions grant execute on functions to anon, authenticated, service_role;

-- DB-2: identity/serial sequences that inherited the client grants. No client role writes these tables, so
-- client access to their sequences only allows burning ids.
do $$
declare item record;
begin
 for item in
  select c.oid::regclass as seq from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
 loop
  execute format('revoke all on sequence %s from public, anon, authenticated', item.seq);
  execute format('grant usage, select, update on sequence %s to service_role', item.seq);
 end loop;
end $$;

-- DB-3: the migration bookkeeping table is the only public table without row level security.
alter table if exists public._academyos_seed_applied enable row level security;
revoke all on table public._academyos_seed_applied from public, anon, authenticated;

-- Belt and braces for anything already present: no public function except the Realtime topic gate is executable
-- by client roles, and no relation other than the reference time zone list and the owner-scoped columns of
-- academyos_workspaces / academyos_invite_review_requests is readable by them.
do $$
declare item record;
begin
 for item in
  select p.oid::regprocedure as fn from pg_proc p
  where p.pronamespace = 'public'::regnamespace
   and p.proname <> 'academyos_can_receive_transport_incidents'
   and (p.proacl is null or p.proacl::text ~ '(^|[{,])(anon|authenticated)?=X')
 loop
  execute format('revoke all on function %s from public, anon, authenticated', item.fn);
  execute format('grant execute on function %s to service_role', item.fn);
 end loop;
 for item in
  select c.oid::regclass as rel from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')
   and c.relname <> 'academyos_timezone_names'
   and c.relacl::text ~ '(^|[{,])(anon|authenticated)?='
 loop
  execute format('revoke all on table %s from public, anon, authenticated', item.rel);
 end loop;
end $$;

commit;
