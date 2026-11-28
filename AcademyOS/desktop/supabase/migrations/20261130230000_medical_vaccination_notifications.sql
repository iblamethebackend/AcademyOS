begin;

create table public.academyos_medical_vaccination_alerts (
 id uuid primary key default gen_random_uuid(),
 family_link_id uuid not null references public.academyos_family_links(id) on delete cascade,
 camp_id uuid not null,
 student_id text not null,
 created_at timestamptz not null default clock_timestamp(),
 seen_at timestamptz,
 unique(family_link_id,camp_id,student_id),
 foreign key(camp_id,student_id) references public.academyos_medical_camp_attendance(camp_id,student_id) on delete cascade
);
create index academyos_medical_vaccination_alerts_unread
 on public.academyos_medical_vaccination_alerts(family_link_id,created_at desc,id) where seen_at is null;
create index academyos_medical_vaccination_alerts_camp
 on public.academyos_medical_vaccination_alerts(camp_id,student_id);
alter table public.academyos_medical_vaccination_alerts enable row level security;
revoke all on public.academyos_medical_vaccination_alerts from public,anon,authenticated,service_role;

alter table public.academyos_medical_camp_attendance_audit
 drop constraint academyos_medical_camp_attendance_audit_purpose_check,
 drop constraint academyos_medical_camp_attendance_audit_identity_check,
 add constraint academyos_medical_camp_attendance_audit_purpose_check
  check(purpose in ('register_read','student_lookup','record','correction','void','guardian_history','guardian_notification')),
 add constraint academyos_medical_camp_attendance_audit_identity_check
  check((purpose in ('guardian_history','guardian_notification') and guardian_link_id is not null and member_id is null)
     or (purpose not in ('guardian_history','guardian_notification') and guardian_link_id is null and member_id is not null));

-- The alert and the attendance change commit together.
create function public.academyos_notify_vaccination_guardians()
 returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.status=old.status then return new; end if;
  if old.status='vaccinated' then
   delete from public.academyos_medical_vaccination_alerts where camp_id=new.camp_id and student_id=new.student_id;
   return new;
  end if;
 end if;
 if new.status<>'vaccinated' then return new; end if;

 insert into public.academyos_medical_vaccination_alerts(family_link_id,camp_id,student_id)
 select l.id,new.camp_id,new.student_id
 from public.academyos_medical_camps c
 join public.academyos_workspaces w on w.id=c.workspace_id
 join public.academyos_family_links l on l.workspace_id=w.id and l.student_id=new.student_id
 where c.id=new.camp_id and c.status='scheduled' and w.configuration->'brand'->'parentPortal'='true'::jsonb
  and l.role='guardian' and l.accepted_at is not null and l.revoked_at is null and l.user_id is not null
 on conflict(family_link_id,camp_id,student_id) do nothing;
 return new;
end;
$$;

create trigger academyos_notify_vaccination_guardians
 after insert or update of status on public.academyos_medical_camp_attendance
 for each row execute function public.academyos_notify_vaccination_guardians();

create function public.academyos_read_guardian_vaccination_alert(
 p_link uuid,p_actor uuid,p_email text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 alert record;
begin
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return null; end if;

 select n.id,n.camp_id,a.revision into alert
 from public.academyos_medical_vaccination_alerts n
 join public.academyos_medical_camp_attendance a on a.camp_id=n.camp_id and a.student_id=n.student_id
 join public.academyos_medical_camps c on c.id=n.camp_id
 where n.family_link_id=p_link and n.student_id=guardian.child and c.workspace_id=guardian.workspace
  and n.seen_at is null and a.status='vaccinated' and c.status='scheduled'
 order by n.created_at desc,n.id limit 1;
 if not found then return jsonb_build_object('alert',null); end if;

 insert into public.academyos_medical_camp_attendance_audit
  (workspace_id,camp_id,student_id,actor_id,guardian_link_id,purpose,record_revision)
 values(guardian.workspace,alert.camp_id,guardian.child,p_actor,p_link,'guardian_notification',alert.revision);
 return jsonb_build_object('alert',jsonb_build_object('id',alert.id,'campId',alert.camp_id));
end;
$$;

create function public.academyos_see_guardian_vaccination_alert(
 p_link uuid,p_actor uuid,p_email text,p_alert uuid
) returns boolean language plpgsql security definer set search_path='' as $$
declare
 guardian record;
begin
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return false; end if;

 update public.academyos_medical_vaccination_alerts n set seen_at=coalesce(n.seen_at,clock_timestamp())
 from public.academyos_medical_camps c
 where n.id=p_alert and n.family_link_id=p_link and n.student_id=guardian.child and n.camp_id=c.id
  and c.workspace_id=guardian.workspace;
 return found;
end;
$$;

-- Keep the existing full-history call and add a scoped view of the camp linked from an alert.
create function public.academyos_guardian_medical_camp_history(
 p_link uuid,p_actor uuid,p_email text,p_page integer,p_camp uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 records jsonb;
 has_more boolean;
begin
 if p_page is null or p_page not between 0 and 10000 or (p_camp is not null and p_page<>0) then
  raise exception using errcode='22023',message='Choose a valid camp history page.';
 end if;
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return null; end if;

 with page as materialized (
  select c.id,c.title,c.kind,c.camp_on,c.starts_at,a.status,a.vaccine,a.batch,a.revision
  from public.academyos_medical_camp_attendance a
  join public.academyos_medical_camps c on c.id=a.camp_id
  where c.workspace_id=guardian.workspace and a.student_id=guardian.child
   and c.status='scheduled' and a.status in ('attended','vaccinated') and (p_camp is null or c.id=p_camp)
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
  'id',p.id,'title',p.title,'kind',p.kind,'date',p.camp_on,'status',p.status,'vaccine',p.vaccine,'batch',p.batch
 ) order by p.n),'[]'::jsonb),(select count(*)>20 from numbered)
 into records,has_more from numbered p join logged l on l.camp_id=p.id;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

create or replace function public.academyos_guardian_medical_camp_history(
 p_link uuid,p_actor uuid,p_email text,p_page integer
) returns jsonb language sql security definer set search_path='' as $$
 select public.academyos_guardian_medical_camp_history(p_link,p_actor,p_email,p_page,null::uuid);
$$;

revoke all on function public.academyos_notify_vaccination_guardians(),
 public.academyos_read_guardian_vaccination_alert(uuid,uuid,text),
 public.academyos_see_guardian_vaccination_alert(uuid,uuid,text,uuid),
 public.academyos_guardian_medical_camp_history(uuid,uuid,text,integer,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_guardian_vaccination_alert(uuid,uuid,text),
 public.academyos_see_guardian_vaccination_alert(uuid,uuid,text,uuid),
 public.academyos_guardian_medical_camp_history(uuid,uuid,text,integer,uuid) to service_role;

notify pgrst,'reload schema';
commit;
