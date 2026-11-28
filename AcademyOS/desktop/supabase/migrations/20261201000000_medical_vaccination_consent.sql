begin;

create table public.academyos_vaccination_consents (
 camp_id uuid not null references public.academyos_medical_camps on delete cascade,
 camp_revision integer not null,
 student_id text not null,
 guardian_link_id uuid not null references public.academyos_family_links on delete cascade,
 actor_id uuid not null,
 decision text not null check (decision in ('approved','declined')),
 revision integer not null default 1 check (revision>0),
 primary key (camp_id,camp_revision,student_id,guardian_link_id)
);

create table public.academyos_vaccination_consent_audit (
 id bigint generated always as identity primary key,
 camp_id uuid not null,
 camp_revision integer not null,
 student_id text not null,
 actor_id uuid not null,
 guardian_link_id uuid,
 purpose text not null check (purpose in ('guardian_read','guardian_decision','staff_read','vaccination_record')),
 status text not null check (status in ('pending','approved','declined')),
 occurred_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_vaccination_consents enable row level security;
alter table public.academyos_vaccination_consent_audit enable row level security;
revoke all on public.academyos_vaccination_consents,public.academyos_vaccination_consent_audit
 from public,anon,authenticated,service_role;
revoke all on sequence public.academyos_vaccination_consent_audit_id_seq from public,anon,authenticated,service_role;

create function public.academyos_vaccination_consent_status(p_camp public.academyos_medical_camps,p_student text)
 returns text language sql stable set search_path='' as $$
 select case when bool_or(d.decision='declined') then 'declined'
             when bool_or(d.decision='approved') then 'approved' else 'pending' end
 from public.academyos_vaccination_consents d
 join public.academyos_family_links l on l.id=d.guardian_link_id and l.workspace_id=p_camp.workspace_id
  and l.student_id=p_student and l.user_id=d.actor_id and l.role='guardian'
  and l.accepted_at is not null and l.revoked_at is null
 where d.camp_id=p_camp.id and d.student_id=p_student and d.camp_revision=p_camp.revision;
$$;

create function public.academyos_guardian_camp_consents(p_link uuid,p_actor uuid,p_email text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 campus text;
 local_now timestamp;
 result jsonb;
begin
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return null; end if;
 select public.academyos_certificate_campus(configuration,guardian.child)->>'id',
  statement_timestamp() at time zone coalesce((select name from pg_timezone_names where name=configuration->'school'->>'timezone'),'UTC')
 into campus,local_now from public.academyos_workspaces where id=guardian.workspace;

 with eligible as materialized (
  select c.id,c.revision,c.title,c.venue,c.camp_on,c.starts_at,c.ends_at,
   coalesce(d.decision,'pending') as decision,coalesce(d.revision,0) as response_revision,
   exists(select from public.academyos_medical_camp_attendance a
     where a.camp_id=c.id and a.student_id=guardian.child and a.status='vaccinated') as recorded
  from public.academyos_medical_camps c left join public.academyos_vaccination_consents d
   on d.camp_id=c.id and d.camp_revision=c.revision and d.student_id=guardian.child
   and d.guardian_link_id=p_link and d.actor_id=p_actor
  where c.workspace_id=guardian.workspace and c.campus_id=campus and c.kind='vaccination'
   and c.status='scheduled' and c.camp_on+c.ends_at>local_now
 ), audited as (
  insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,guardian_link_id,purpose,status)
  select id,revision,guardian.child,p_actor,p_link,'guardian_read',decision from eligible returning camp_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'revision',e.revision,'title',e.title,'venue',e.venue,
   'date',e.camp_on,'startsAt',to_char(e.starts_at,'HH24:MI'),'endsAt',to_char(e.ends_at,'HH24:MI'),
   'decision',e.decision,'responseRevision',e.response_revision,'recorded',e.recorded)
   order by e.camp_on,e.starts_at,e.id),'[]'::jsonb) into result from eligible e join audited a on a.camp_id=e.id;
 return jsonb_build_object('records',result);
end;
$$;

create function public.academyos_set_guardian_camp_consent(p_link uuid,p_actor uuid,p_email text,p_camp uuid,
 p_camp_revision integer,p_expected integer,p_decision text)
 returns boolean language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 camp public.academyos_medical_camps;
 local_now timestamp;
 current_response public.academyos_vaccination_consents;
begin
 if p_decision is null or p_decision not in ('approved','declined') or p_expected is null or p_expected<0
  or p_camp_revision is null or p_camp_revision<1 then raise exception using errcode='22023',message='Invalid consent response.'; end if;
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return false; end if;
 select c.* into camp from public.academyos_medical_camps c join public.academyos_workspaces w on w.id=c.workspace_id
 where c.id=p_camp and w.id=guardian.workspace and c.campus_id=public.academyos_certificate_campus(w.configuration,guardian.child)->>'id'
  and c.kind='vaccination' for share of c;
 if not found then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_camp::text||':'||guardian.child,0));
 select clock_timestamp() at time zone coalesce((select name from pg_timezone_names where name=configuration->'school'->>'timezone'),'UTC')
 into local_now from public.academyos_workspaces where id=guardian.workspace;
 if camp.revision<>p_camp_revision or camp.status<>'scheduled' or camp.camp_on+camp.ends_at<=local_now
  or exists(select from public.academyos_medical_camp_attendance where camp_id=p_camp and student_id=guardian.child and status='vaccinated') then
  raise exception using errcode='40001',message='This camp changed or closed for responses. Refresh the camp list.';
 end if;
 select * into current_response from public.academyos_vaccination_consents
 where camp_id=p_camp and camp_revision=camp.revision and student_id=guardian.child and guardian_link_id=p_link;
 if coalesce(current_response.revision,0)<>p_expected then
  raise exception using errcode='40001',message='Your response changed. Refresh the camp list.';
 end if;
 insert into public.academyos_vaccination_consents(camp_id,camp_revision,student_id,guardian_link_id,actor_id,decision)
 values(p_camp,camp.revision,guardian.child,p_link,p_actor,p_decision)
 on conflict(camp_id,camp_revision,student_id,guardian_link_id) do update
 set actor_id=excluded.actor_id,decision=excluded.decision,revision=academyos_vaccination_consents.revision+1;
 insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,guardian_link_id,purpose,status)
 values(p_camp,camp.revision,guardian.child,p_actor,p_link,'guardian_decision',p_decision);
 return true;
end;
$$;

create function public.academyos_medical_student_consent(p_workspace uuid,p_revision integer,p_actor uuid,
 p_member text,p_campus text,p_camp uuid,p_student text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 consent text;
begin
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' or not exists(select from public.academyos_department_asset_borrowers(school,p_campus,'student','',p_student)) then
  raise exception using errcode='42501',message='Consent is unavailable for this student and camp.';
 end if;
 consent:=public.academyos_vaccination_consent_status(camp,p_student);
 insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,purpose,status)
 values(p_camp,camp.revision,p_student,p_actor,'staff_read',consent);
 return jsonb_build_object('status',consent);
end;
$$;

create function public.academyos_require_vaccination_consent()
 returns trigger language plpgsql security definer set search_path='' as $$
declare
 camp public.academyos_medical_camps;
begin
 if new.status<>'vaccinated' then return new; end if;
 if tg_op='UPDATE' and old.status='vaccinated' then return new; end if;
 select * into strict camp from public.academyos_medical_camps where id=new.camp_id for share;
 perform pg_advisory_xact_lock(hashtextextended(new.camp_id::text||':'||new.student_id,0));
 if camp.kind<>'vaccination' or not exists(select from public.academyos_workspaces w
    where w.id=camp.workspace_id and public.academyos_certificate_campus(w.configuration,new.student_id)->>'id'=camp.campus_id)
   or public.academyos_vaccination_consent_status(camp,new.student_id)<>'approved' then
  raise exception using errcode='40001',message='A vaccination camp with current parent approval is required. Refresh consent before recording.';
 end if;
 insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,purpose,status)
 values(camp.id,camp.revision,new.student_id,new.updated_by,'vaccination_record','approved');
 return new;
end;
$$;

create trigger academyos_require_vaccination_consent before insert or update of status on public.academyos_medical_camp_attendance
 for each row execute function public.academyos_require_vaccination_consent();

revoke all on function public.academyos_vaccination_consent_status(public.academyos_medical_camps,text),
 public.academyos_require_vaccination_consent(),public.academyos_guardian_camp_consents(uuid,uuid,text),
 public.academyos_set_guardian_camp_consent(uuid,uuid,text,uuid,integer,integer,text),
 public.academyos_medical_student_consent(uuid,integer,uuid,text,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.academyos_guardian_camp_consents(uuid,uuid,text),
 public.academyos_set_guardian_camp_consent(uuid,uuid,text,uuid,integer,integer,text),
 public.academyos_medical_student_consent(uuid,integer,uuid,text,text,uuid,text) to service_role;

notify pgrst,'reload schema';
commit;
