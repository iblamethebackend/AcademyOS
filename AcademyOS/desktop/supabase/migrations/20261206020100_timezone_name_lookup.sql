-- Performance: pg_timezone_names reads the whole time zone database on every query (~300-400 ms on Supabase).
-- Two dozen school RPCs (medical room, counselling, PTM, front office mail, custom departments, the workspace
-- configuration trigger) only use it to check that the school's configured time zone name exists.
-- Keep the names in an indexed table and point those functions at it. Behaviour is unchanged: the same names
-- validate, and unknown names still fall back to each function's default.
begin;

create table if not exists public.academyos_timezone_names (name text primary key);
insert into public.academyos_timezone_names(name) select name from pg_catalog.pg_timezone_names on conflict do nothing;
alter table public.academyos_timezone_names enable row level security;
-- Time zone names are public reference data (pg_timezone_names is readable by every role).
drop policy if exists academyos_timezone_names_read on public.academyos_timezone_names;
create policy academyos_timezone_names_read on public.academyos_timezone_names for select using (true);
revoke all on public.academyos_timezone_names from public,anon,authenticated;
grant select on public.academyos_timezone_names to anon,authenticated,service_role;

-- Refreshes the list after a Postgres upgrade ships new tzdata: select public.academyos_refresh_timezone_names();
create or replace function public.academyos_refresh_timezone_names()
returns integer language sql security definer set search_path='' as $$
 with added as (
  insert into public.academyos_timezone_names(name) select name from pg_catalog.pg_timezone_names on conflict do nothing returning 1
 ) select count(*)::integer from added;
$$;
revoke all on function public.academyos_refresh_timezone_names() from public,anon,authenticated;

-- Rewrite every public function that reads pg_timezone_names. CREATE OR REPLACE keeps owners and grants.
do $$
declare item record; definition text;
begin
 for item in
  select p.oid,p.proname from pg_proc p
  where p.pronamespace='public'::regnamespace and p.prokind='f' and p.prosrc like '%pg_timezone_names%'
 loop
  definition := pg_get_functiondef(item.oid);
  definition := replace(definition,'pg_catalog.pg_timezone_names','public.academyos_timezone_names');
  definition := regexp_replace(definition,'(?<![.\w])pg_timezone_names(?!\w)','public.academyos_timezone_names','g');
  execute definition;
 end loop;
end $$;

commit;
