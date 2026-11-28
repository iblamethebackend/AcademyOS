begin;

alter table public.academyos_medical_camp_attendance_audit
 alter column member_id drop not null,
 add column guardian_link_id uuid,
 drop constraint academyos_medical_camp_attendance_audit_purpose_check,
 add constraint academyos_medical_camp_attendance_audit_purpose_check
  check(purpose in ('register_read','student_lookup','record','correction','void','guardian_history')),
 add constraint academyos_medical_camp_attendance_audit_identity_check
  check((purpose='guardian_history' and guardian_link_id is not null and member_id is null)
     or (purpose<>'guardian_history' and guardian_link_id is null and member_id is not null));

create index academyos_medical_camp_attendance_child
 on public.academyos_medical_camp_attendance(student_id,camp_id)
 where status in ('attended','vaccinated');

create function public.academyos_guardian_medical_camp_history(
 p_link uuid,p_actor uuid,p_email text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 records jsonb;
 has_more boolean;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid camp history page.';
 end if;
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return null; end if;

 -- A record is disclosed only after the matching revision is logged for this guardian link.
 with page as materialized (
  select c.id,c.title,c.kind,c.camp_on,c.starts_at,a.status,a.vaccine,a.batch,a.revision
  from public.academyos_medical_camp_attendance a
  join public.academyos_medical_camps c on c.id=a.camp_id
  where c.workspace_id=guardian.workspace and a.student_id=guardian.child
   and c.status='scheduled' and a.status in ('attended','vaccinated')
  order by c.camp_on desc,c.starts_at desc,c.id
  limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by camp_on desc,starts_at desc,id) n from page
 ), logged as (
  insert into public.academyos_medical_camp_attendance_audit
   (workspace_id,camp_id,student_id,actor_id,guardian_link_id,purpose,record_revision)
  select guardian.workspace,id,guardian.child,p_actor,p_link,'guardian_history',revision
  from numbered where n<=20 order by id
  returning camp_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'title',p.title,'kind',p.kind,'date',p.camp_on,'status',p.status,
  'vaccine',p.vaccine,'batch',p.batch
 ) order by p.n),'[]'::jsonb),(select count(*)>20 from numbered)
 into records,has_more from numbered p join logged l on l.camp_id=p.id;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

revoke all on function public.academyos_guardian_medical_camp_history(uuid,uuid,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_guardian_medical_camp_history(uuid,uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
