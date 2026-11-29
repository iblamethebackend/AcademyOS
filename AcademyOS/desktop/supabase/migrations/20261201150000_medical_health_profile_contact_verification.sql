begin;

alter table public.academyos_health_profiles
 add column blood_group text not null default '' check (blood_group in ('','A+','A-','B+','B-','AB+','AB-','O+','O-')),
 add column family_doctor text not null default '' check (length(family_doctor)<=200 and family_doctor !~ '[[:cntrl:]]');

alter table public.academyos_health_profile_audit
 drop constraint academyos_health_profile_audit_purpose_check,
 add column contact_index integer,
 add constraint academyos_health_profile_audit_purpose_check check (
  purpose in ('guardian_read','medical_staff_read','guardian_update','emergency_contact_verified','emergency_contact_unverified')
 ),
 add constraint academyos_health_profile_audit_contact_check check (
  (purpose in ('emergency_contact_verified','emergency_contact_unverified') and contact_index is not null and contact_index between 0 and 4)
  or (purpose in ('guardian_read','medical_staff_read','guardian_update') and contact_index is null)
 );

create or replace function public.academyos_read_health_profile(p_workspace uuid,p_student text,p_actor uuid,p_purpose text)
returns jsonb language plpgsql set search_path='' as $$
declare
 profile public.academyos_health_profiles;
begin
 select * into profile from public.academyos_health_profiles
 where workspace_id=p_workspace and student_id=p_student;
 -- Record the exact revision disclosed. An audit failure prevents any response containing a profile.
 insert into public.academyos_health_profile_audit(workspace_id,student_id,actor_id,purpose,revision)
 values(p_workspace,p_student,p_actor,p_purpose,coalesce(profile.revision,0));
 if not found then raise exception 'Could not audit health profile access'; end if;

 return jsonb_build_object('profile',case when profile.revision is not null then jsonb_build_object(
  'allergies',profile.allergies,'conditions',profile.conditions,'medications',profile.medications,
  'bloodGroup',profile.blood_group,'familyDoctor',profile.family_doctor,
  'contacts',profile.emergency_contacts,'revision',profile.revision,'updatedAt',profile.updated_at
 ) end);
end;
$$;

create function public.academyos_staff_health_profile_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text
) returns void language plpgsql set search_path='' as $$
declare
 school jsonb;
begin
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 if not exists (select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=p_campus)
  or (public.academyos_certificate_campus(school,p_student)->>'id') is distinct from p_campus
  or not exists (select 1 from jsonb_array_elements(school->'students') s where s.value->>'id'=p_student)
 then
  raise exception using errcode='42501',message='This health profile is outside your assigned access.';
 end if;
end;
$$;

create or replace function public.academyos_staff_read_health_profile(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.academyos_staff_health_profile_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
 return public.academyos_read_health_profile(p_workspace,p_student,p_actor,'medical_staff_read');
end;
$$;

-- Omitted fields preserve existing data when an older client saves the profile.
drop function public.academyos_guardian_update_health_profile(uuid,uuid,text,integer,text,text,text,jsonb);
create function public.academyos_guardian_update_health_profile(
 p_link uuid,p_actor uuid,p_email text,p_expected integer,
 p_allergies text,p_conditions text,p_medications text,p_contacts jsonb,
 p_blood_group text default null,p_family_doctor text default null
) returns boolean language plpgsql security definer set search_path='' as $$
declare
 guardian record;
 saved_revision integer;
 contact_list jsonb;
begin
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return false; end if;

 if p_expected is null or p_expected not between 0 and 2147483646
  or p_allergies is null or length(p_allergies)>1000
  or p_conditions is null or length(p_conditions)>1000
  or p_medications is null or length(p_medications)>1000
  or p_blood_group not in ('','A+','A-','B+','B-','AB+','AB-','O+','O-')
  or length(btrim(p_family_doctor))>200 or p_family_doctor ~ '[[:cntrl:]]'
  or jsonb_typeof(p_contacts) is distinct from 'array' then
  raise exception using errcode='22023',message='Check the health profile details.';
 end if;
 if jsonb_array_length(p_contacts)>5 or exists (
  select 1 from jsonb_array_elements(p_contacts) c
  where jsonb_typeof(c.value->'name') is distinct from 'string'
   or jsonb_typeof(c.value->'relationship') is distinct from 'string'
   or jsonb_typeof(c.value->'phone') is distinct from 'string'
   or length(btrim(c.value->>'name')) not between 1 and 100
   or length(btrim(c.value->>'relationship')) not between 1 and 60
   or length(btrim(c.value->>'phone'))>32
   or btrim(c.value->>'phone') !~ '^\+?[0-9() .-]+$'
   or length(regexp_replace(c.value->>'phone','[^0-9]','','g')) not between 7 and 15
 ) then
  raise exception using errcode='22023',message='Check the emergency contact names, relationships and phone numbers.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('name',btrim(c.value->>'name'),
  'relationship',btrim(c.value->>'relationship'),'phone',btrim(c.value->>'phone')) order by c.position),'[]'::jsonb)
 into contact_list from jsonb_array_elements(p_contacts) with ordinality c(value,position);

 if p_expected=0 then
  insert into public.academyos_health_profiles(workspace_id,student_id,allergies,conditions,medications,emergency_contacts,revision,blood_group,family_doctor)
  values(guardian.workspace,guardian.child,btrim(p_allergies),btrim(p_conditions),btrim(p_medications),contact_list,1,coalesce(p_blood_group,''),coalesce(btrim(p_family_doctor),''))
  on conflict (workspace_id,student_id) do nothing
  returning revision into saved_revision;
 else
  update public.academyos_health_profiles h
  set allergies=btrim(p_allergies),conditions=btrim(p_conditions),medications=btrim(p_medications),
   blood_group=coalesce(p_blood_group,h.blood_group),family_doctor=coalesce(btrim(p_family_doctor),h.family_doctor),
   -- Only matching, previously verified contact details retain the staff-recorded timestamp.
   emergency_contacts=(
    select coalesce(jsonb_agg(case when verified.at is null then c.value
      else jsonb_set(c.value,'{verifiedAt}',verified.at) end order by c.position),'[]'::jsonb)
    from jsonb_array_elements(contact_list) with ordinality c(value,position)
    left join lateral (
     select old.value->'verifiedAt' as at from jsonb_array_elements(h.emergency_contacts) old
     where old.value-'verifiedAt'=c.value and jsonb_typeof(old.value->'verifiedAt')='string'
     order by old.value->>'verifiedAt' desc limit 1
    ) verified on true
   ),revision=h.revision+1,updated_at=clock_timestamp()
  where workspace_id=guardian.workspace and student_id=guardian.child and revision=p_expected
  returning revision into saved_revision;
 end if;
 if saved_revision is null then
  raise exception using errcode='40001',message='This health profile has changed. Reload it before saving.';
 end if;

 insert into public.academyos_health_profile_audit(workspace_id,student_id,actor_id,purpose,revision)
 values(guardian.workspace,guardian.child,p_actor,'guardian_update',saved_revision);
 if not found then raise exception 'Could not audit health profile update'; end if;
 return true;
end;
$$;

create function public.academyos_verify_emergency_contact(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text,
 p_expected integer,p_contact integer,p_verified boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare
 contacts jsonb;
 selected_contact jsonb;
 saved_revision integer;
 verified_at timestamptz:=clock_timestamp();
begin
 perform public.academyos_staff_health_profile_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
 if p_expected is null or p_expected not between 1 and 2147483646 or p_contact is null or p_contact not between 0 and 4 or p_verified is null then
  raise exception using errcode='22023',message='Choose a valid emergency contact.';
 end if;

 select emergency_contacts into contacts from public.academyos_health_profiles
 where workspace_id=p_workspace and student_id=p_student and revision=p_expected for update;
 if not found then
  raise exception using errcode='40001',message='This health profile has changed. Refresh it before verifying a contact.';
 end if;
 selected_contact:=contacts->p_contact;
 if selected_contact is null then
  raise exception using errcode='22023',message='Choose a valid emergency contact.';
 end if;

 -- Identical contact details share a verification. The profile revision protects against edits or reordering.
 update public.academyos_health_profiles
 set emergency_contacts=(
  select jsonb_agg(case when c.value-'verifiedAt'=selected_contact-'verifiedAt' then
    case when p_verified then jsonb_set(c.value,'{verifiedAt}',coalesce(c.value->'verifiedAt',to_jsonb(verified_at)))
      else c.value-'verifiedAt' end
   else c.value end order by c.position)
  from jsonb_array_elements(contacts) with ordinality c(value,position)
 ),revision=revision+1,updated_at=verified_at
 where workspace_id=p_workspace and student_id=p_student and revision=p_expected
 returning revision into saved_revision;
 if not found then
  raise exception using errcode='40001',message='This health profile has changed. Refresh it before verifying a contact.';
 end if;
 insert into public.academyos_health_profile_audit(workspace_id,student_id,actor_id,purpose,revision,contact_index)
 values(p_workspace,p_student,p_actor,case when p_verified then 'emergency_contact_verified'
  else 'emergency_contact_unverified' end,saved_revision,p_contact);
 if not found then raise exception 'Could not audit emergency contact verification'; end if;
 return true;
end;
$$;

create table public.academyos_emergency_contact_summary_audit (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 actor_id uuid not null,
 member_id text not null,
 campus_ids text[] not null,
 student_count integer not null check (student_count>=0),
 verified_count integer not null check (verified_count between 0 and student_count),
 read_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_emergency_contact_summary_audit enable row level security;
revoke all on public.academyos_emergency_contact_summary_audit from public,anon,authenticated,service_role;

create function public.academyos_medical_emergency_contact_summary(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 campuses text[];
 student_count integer;
 verified_count integer;
begin
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 select coalesce(array_agg(distinct c.id order by c.id),'{}'::text[]) into campuses
 from public.academyos_approval_campuses(school,p_member) c(id)
 where p_campus is null or c.id=p_campus;
 if p_campus is not null and cardinality(campuses)=0 then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 if cardinality(campuses)=0 then
  student_count:=0;
  verified_count:=0;
 else
  with scoped_students as materialized (
   select distinct s.value->>'id' as id from jsonb_array_elements(school->'students') s
   where (public.academyos_certificate_campus(school,s.value->>'id')->>'id')=any(campuses)
  )
  select count(*),count(*) filter (where exists (
   select 1 from jsonb_array_elements(h.emergency_contacts) c
   where jsonb_typeof(c.value->'verifiedAt')='string'
  )) into student_count,verified_count
  from scoped_students s left join public.academyos_health_profiles h
   on h.workspace_id=p_workspace and h.student_id=s.id;
 end if;

 insert into public.academyos_emergency_contact_summary_audit(
  workspace_id,actor_id,member_id,campus_ids,student_count,verified_count
 ) values(p_workspace,p_actor,p_member,campuses,student_count,verified_count);
 if not found then raise exception 'Could not audit emergency contact summary access'; end if;
 return jsonb_build_object('studentCount',student_count,'verifiedCount',verified_count);
end;
$$;

revoke all on function public.academyos_staff_health_profile_scope(uuid,integer,uuid,text,text,text),
 public.academyos_guardian_update_health_profile(uuid,uuid,text,integer,text,text,text,jsonb,text,text),
 public.academyos_verify_emergency_contact(uuid,integer,uuid,text,text,text,integer,integer,boolean),
 public.academyos_medical_emergency_contact_summary(uuid,integer,uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_guardian_update_health_profile(uuid,uuid,text,integer,text,text,text,jsonb,text,text),
 public.academyos_verify_emergency_contact(uuid,integer,uuid,text,text,text,integer,integer,boolean),
 public.academyos_medical_emergency_contact_summary(uuid,integer,uuid,text,text)
 to service_role;

notify pgrst,'reload schema';
commit;
