-- Tenant offboarding: deleting a school removes every row it owns (docs/SECURITY.md DB-4, DB-5).
--
-- DB-4: a school could not be deleted once it had (for example) a stores purchase request. Thirteen foreign keys
-- between two tenant tables are NO ACTION (store purchases -> stores items, purchase events -> purchases,
-- rehearsals -> ensembles, sports awards -> teams/fixtures, house point reversals, transport routes ->
-- vehicles/drivers, transport allocations -> stops, hostel incident boarders -> assignments, alumni mentoring
-- requests -> mentors, vaccination consent audit -> exports). When the workspace cascade reaches the parent before
-- the child, the NO ACTION check fails and the whole delete is refused. Making them DEFERRABLE INITIALLY DEFERRED
-- moves the check to commit, after the cascade has removed both sides. Deleting a referenced row on its own (an
-- item with purchase history, a route stop still allocated) is still refused, just at commit instead of mid-statement.
--
-- DB-5: some tenant tables were never reached by the workspace cascade at all, so a deleted school's stores
-- purchases and its vaccination-consent export and download history (student and guardian ids) would have been
-- left behind. Give them the same ON DELETE CASCADE path every other tenant table has.

begin;

do $$
declare item record;
begin
 for item in
  select c.conrelid::regclass as rel, c.conname
  from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
   and c.confdeltype = 'a' and not c.condeferrable
   and c.conrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
   and exists (select 1 from pg_attribute a where a.attrelid = c.confrelid and a.attname = 'workspace_id' and not a.attisdropped)
 loop
  execute format('alter table %s alter constraint %I deferrable initially deferred', item.rel, item.conname);
 end loop;
end $$;

-- Cascade paths for tables the workspace delete did not reach. NOT VALID first so the migration never fails on
-- historical rows; validated right after when there are none (DEV has none).
do $$
declare item record; fk text;
begin
 for item in
  select t as rel from unnest(array[
   'academyos_store_purchases', 'academyos_store_purchase_events', 'academyos_vaccination_consent_exports',
   'academyos_vaccination_download_log_export_reads', 'academyos_vaccination_download_log_reads',
   'academyos_vaccination_export_history_reads', 'academyos_vaccination_log_export_csv_download_reads']) t
  where to_regclass('public.' || t) is not null
 loop
  fk := left(item.rel || '_workspace_cascade_fkey', 63); -- identifiers are truncated to 63 bytes
  if not exists (select 1 from pg_constraint where conname = fk) then
   execute format('alter table public.%I add constraint %I foreign key (workspace_id) references public.academyos_workspaces(id) on delete cascade not valid', item.rel, fk);
   begin
    execute format('alter table public.%I validate constraint %I', item.rel, fk);
   exception when foreign_key_violation then
    raise notice '% keeps % NOT VALID: it has rows of schools that no longer exist', item.rel, fk;
   end;
  end if;
 end loop;
 if to_regclass('public.academyos_vaccination_consent_audit') is not null
  and not exists (select 1 from pg_constraint where conname = 'academyos_vaccination_consent_audit_camp_cascade_fkey') then
  alter table public.academyos_vaccination_consent_audit add constraint academyos_vaccination_consent_audit_camp_cascade_fkey
   foreign key (camp_id) references public.academyos_medical_camps(id) on delete cascade not valid;
  begin
   alter table public.academyos_vaccination_consent_audit validate constraint academyos_vaccination_consent_audit_camp_cascade_fkey;
  exception when foreign_key_violation then
   raise notice 'academyos_vaccination_consent_audit keeps its camp cascade NOT VALID: it has rows of deleted camps';
  end;
 end if;
end $$;

-- Supporting indexes for the new cascades (store purchases and consent exports already lead with workspace_id).
create index if not exists academyos_store_purchase_events_workspace_idx on public.academyos_store_purchase_events(workspace_id);
create index if not exists academyos_vaccination_consent_audit_camp_idx on public.academyos_vaccination_consent_audit(camp_id);

commit;
