begin;

create table public.academyos_health_profiles (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 allergies text not null check (length(allergies)<=1000),
 conditions text not null check (length(conditions)<=1000),
 medications text not null check (length(medications)<=1000),
 emergency_contacts jsonb not null check (jsonb_typeof(emergency_contacts)='array' and jsonb_array_length(emergency_contacts)<=5),
 revision integer not null check (revision>0),
 updated_at timestamptz not null default clock_timestamp(),
 primary key (workspace_id,student_id)
);

create table public.academyos_health_profile_audit (
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null,
 actor_id uuid not null,
 purpose text not null check (purpose in ('guardian_read','medical_staff_read','guardian_update')),
 revision integer not null check (revision>=0),
 occurred_at timestamptz not null default clock_timestamp()
);
create index academyos_health_profile_audit_student
 on public.academyos_health_profile_audit(workspace_id,student_id,occurred_at desc);

alter table public.academyos_health_profiles enable row level security;
alter table public.academyos_health_profile_audit enable row level security;
revoke all on public.academyos_health_profiles,public.academyos_health_profile_audit
 from public,anon,authenticated,service_role;
revoke all on sequence public.academyos_health_profile_audit_id_seq from public,anon,authenticated,service_role;

-- Use the same link and workspace lock order as the guardian visit history.
create function public.academyos_health_profile_guardian_scope(p_link uuid,p_actor uuid,p_email text)
returns table (workspace uuid,child text) language plpgsql set search_path='' as $$
declare
 school jsonb;
begin
 select l.workspace_id into workspace from public.academyos_family_links l
 where l.id=p_link and l.user_id=p_actor and l.email=p_email and l.role='guardian'
  and l.accepted_at is not null and l.revoked_at is null;
 if not found then return; end if;

 select w.configuration into school from public.academyos_workspaces w where w.id=workspace for share;
 if not found or school->'brand'->'parentPortal' is distinct from 'true'::jsonb then return; end if;

 select l.student_id into child from public.academyos_family_links l
 where l.id=p_link and l.workspace_id=workspace and l.user_id=p_actor and l.email=p_email and l.role='guardian'
  and l.accepted_at is not null and l.revoked_at is null for share;
 if found and exists (select 1 from jsonb_array_elements(school->'students') s where s.value->>'id'=child)
 then return next; end if;
end;
$$;

create function public.academyos_read_health_profile(p_workspace uuid,p_student text,p_actor uuid,p_purpose text)
returns jsonb language plpgsql set search_path='' as $$
declare
 profile public.academyos_health_profiles;
begin
 select * into profile from public.academyos_health_profiles
 where workspace_id=p_workspace and student_id=p_student;
 -- Record the exact revision disclosed. An audit failure prevents any response containing a profile.
 insert into public.academyos_health_profile_audit(workspace_id,student_id,actor_id,purpose,revision)
 values(p_workspace,p_student,p_actor,p_purpose,coalesce(profile.revision,0));

 return jsonb_build_object('profile',case when profile.revision is not null then jsonb_build_object(
  'allergies',profile.allergies,'conditions',profile.conditions,'medications',profile.medications,
  'contacts',profile.emergency_contacts,'revision',profile.revision,'updatedAt',profile.updated_at
 ) end);
end;
$$;

create function public.academyos_guardian_read_health_profile(p_link uuid,p_actor uuid,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 guardian record;
begin
 select * into guardian from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then return null; end if;
 return public.academyos_read_health_profile(guardian.workspace,guardian.child,p_actor,'guardian_read');
end;
$$;

create function public.academyos_staff_read_health_profile(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text
) returns jsonb language plpgsql security definer set search_path='' as $$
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
 return public.academyos_read_health_profile(p_workspace,p_student,p_actor,'medical_staff_read');
end;
$$;

create function public.academyos_guardian_update_health_profile(
 p_link uuid,p_actor uuid,p_email text,p_expected integer,
 p_allergies text,p_conditions text,p_medications text,p_contacts jsonb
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
  insert into public.academyos_health_profiles(workspace_id,student_id,allergies,conditions,medications,emergency_contacts,revision)
  values(guardian.workspace,guardian.child,btrim(p_allergies),btrim(p_conditions),btrim(p_medications),contact_list,1)
  on conflict (workspace_id,student_id) do nothing
  returning revision into saved_revision;
 else
  update public.academyos_health_profiles
  set allergies=btrim(p_allergies),conditions=btrim(p_conditions),medications=btrim(p_medications),
   emergency_contacts=contact_list,revision=revision+1,updated_at=clock_timestamp()
  where workspace_id=guardian.workspace and student_id=guardian.child and revision=p_expected
  returning revision into saved_revision;
 end if;
 if saved_revision is null then
  raise exception using errcode='40001',message='This health profile has changed. Reload it before saving.';
 end if;

 insert into public.academyos_health_profile_audit(workspace_id,student_id,actor_id,purpose,revision)
 values(guardian.workspace,guardian.child,p_actor,'guardian_update',saved_revision);
 return true;
end;
$$;

revoke all on function public.academyos_health_profile_guardian_scope(uuid,uuid,text),
 public.academyos_read_health_profile(uuid,text,uuid,text),
 public.academyos_guardian_read_health_profile(uuid,uuid,text),
 public.academyos_staff_read_health_profile(uuid,integer,uuid,text,text,text),
 public.academyos_guardian_update_health_profile(uuid,uuid,text,integer,text,text,text,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_guardian_read_health_profile(uuid,uuid,text),
 public.academyos_staff_read_health_profile(uuid,integer,uuid,text,text,text),
 public.academyos_guardian_update_health_profile(uuid,uuid,text,integer,text,text,text,jsonb)
 to service_role;

notify pgrst,'reload schema';
commit;
