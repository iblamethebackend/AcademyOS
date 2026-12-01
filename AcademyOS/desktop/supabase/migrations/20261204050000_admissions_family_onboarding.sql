begin;

alter table public.academyos_family_links
 add column source_admission uuid references public.academyos_admissions(id) on delete cascade,
 add column student_consent_at timestamptz,
 add column student_consent_by uuid references auth.users(id) on delete set null,
 add constraint academyos_admissions_family_link_child check (source_admission is null or source_admission::text=student_id),
 add constraint academyos_admissions_family_student_consent check (
  (student_consent_at is null and student_consent_by is null)
  or (student_consent_at is not null and source_admission is not null and role='student')
 ),
 add constraint academyos_admissions_family_student_acceptance check (
  source_admission is null or role<>'student' or accepted_at is null or student_consent_at is not null
 );
create index academyos_admissions_family_links_source on public.academyos_family_links(source_admission)
 where source_admission is not null;

create function public.academyos_family_invite_eligible(p_config jsonb,p_student text,p_role text)
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists (
  select 1 from jsonb_array_elements(p_config->'students') s where s->>'id'=p_student and (
   (p_role='guardian' and p_config#>>'{brand,parentPortal}'='true') or
   (p_role='student' and p_config#>>'{brand,studentPortal}'='true' and
    (substring(lower(btrim(s->>'grade')) from '^(?:(?:grade|class|std[.]?|year)[[:space:]]+)?([1-9]|1[0-2])$'))::int>=
     coalesce(nullif(p_config#>>'{brand,studentPortalMinGrade}','')::int,6))
  )
 );
$$;

create function public.academyos_admissions_family_invite_ready(p_id uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists (
  select 1 from public.academyos_family_links f
  join public.academyos_admissions a on a.id=f.source_admission and a.workspace_id=f.workspace_id and a.stage='admitted'
  join public.academyos_invite_codes c on c.family_link=f.id
  where f.id=p_id and f.revoked_at is null and f.accepted_at is null and f.user_id is null
   and (f.role='guardian' or f.student_consent_at is not null)
   and c.consumed_at is null and c.expires_at>now()
 );
$$;

-- Pending admissions requests appear to the invitee only once a usable invitation exists.
create view public.academyos_visible_family_links with (security_invoker=true) as
 select id,workspace_id,student_id,role,email,user_id,accepted_at,revoked_at,approved_at
 from public.academyos_family_links
 where source_admission is null or accepted_at is not null or public.academyos_admissions_family_invite_ready(id);

revoke all on public.academyos_visible_family_links from public,anon,authenticated;
grant select on public.academyos_visible_family_links to service_role;

create or replace function public.academyos_open_invites(p_email text, p_id uuid)
returns table(id uuid,workspace_id uuid,school_name text,role text,kind text,email text,revision int)
language sql stable security invoker set search_path='' as $$
 select i.id,w.id,w.school_name,i.role,'staff'::text,i.email,w.revision
 from public.academyos_invitations i join public.academyos_workspaces w on w.id=i.workspace_id
 where (p_id is null or i.id=p_id) and (p_email is null or i.email=p_email)
 and i.status='pending' and i.expires_at>now()
 and exists(select 1 from jsonb_array_elements(w.configuration->'members') m
  where m->>'id'=i.member_id and m->>'status'='Invited' and lower(m->>'email')=i.email)
 union all
 select f.id,w.id,w.school_name,f.role,'family'::text,f.email,w.revision
 from public.academyos_family_links f join public.academyos_workspaces w on w.id=f.workspace_id
 where (p_id is null or f.id=p_id) and (p_email is null or f.email=p_email)
 and f.revoked_at is null and f.accepted_at is null and f.user_id is null
 and public.academyos_family_invite_eligible(w.configuration,f.student_id,f.role)
 and (f.source_admission is null or public.academyos_admissions_family_invite_ready(f.id));
$$;

create or replace function public.academyos_accept_family_link(
 p_id uuid,p_workspace uuid,p_revision integer,p_user uuid,p_email text
)
returns boolean language plpgsql security invoker set search_path=''
as $$
declare link public.academyos_family_links;
begin
 if not exists(select 1 from auth.users u where u.id=p_user and lower(u.email)=p_email and u.email_confirmed_at is not null
   and coalesce(u.banned_until,'-infinity')<=now()) then return false; end if;
 perform 1 from public.academyos_workspaces where id=p_workspace and revision=p_revision for update;
 if not found then
  raise exception using errcode='40001',message='The school setup changed. Reload the family portal.';
 end if;
 select * into link from public.academyos_family_links
  where id=p_id and workspace_id=p_workspace and email=p_email and revoked_at is null for update;
 if not found then return false; end if;
 if link.accepted_at is not null then return coalesce(link.user_id=p_user,false); end if;
 if link.user_id is not null or not exists(select 1 from public.academyos_open_invites(p_email,p_id)
   where workspace_id=p_workspace and kind='family') then return false; end if;

 update public.academyos_family_links set user_id=p_user,accepted_at=now(),consent_version='family-portal-v1' where id=p_id;
 if link.source_admission is not null then
  update public.academyos_invite_codes set consumed_at=now() where family_link=p_id;
 end if;
 return true;
end;
$$;

create function public.academyos_read_admissions_family_onboarding(p_workspace uuid,p_revision integer,p_admission uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select jsonb_build_object(
  'guardianEmail',lower(btrim(a.guardian_email)),
  'guardianEligible',public.academyos_family_invite_eligible(w.configuration,a.id::text,'guardian'),
  'studentEligible',public.academyos_family_invite_eligible(w.configuration,a.id::text,'student'),
  'links',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',f.id,'email',f.email,'role',f.role,'managed',f.source_admission is not null,'consentAt',f.student_consent_at,
    'status',case
     when f.accepted_at is not null then case when f.user_id is null then 'account_removed' else 'accepted' end
     when f.source_admission is null then 'awaiting_acceptance'
     when f.role='student' and f.student_consent_at is null then 'awaiting_consent'
     when c.id is null then 'ready_to_invite'
     when c.consumed_at is not null then 'needs_new_code'
     when c.expires_at<=now() then 'expired'
     else 'awaiting_acceptance' end
   ) order by f.approved_at,f.id)
   from public.academyos_family_links f left join public.academyos_invite_codes c on c.family_link=f.id
   where f.workspace_id=p_workspace and f.student_id=a.id::text and f.revoked_at is null
  ),'[]'::jsonb)
 )
 from public.academyos_admissions a
 join public.academyos_workspaces w on w.id=a.workspace_id and w.revision=p_revision
 where a.workspace_id=p_workspace and a.id=p_admission and a.stage='admitted'
  and exists(select 1 from jsonb_array_elements(w.configuration->'students') s where s->>'id'=a.id::text);
$$;

create function public.academyos_write_admissions_family_invite(
 p_workspace uuid,p_revision integer,p_admission uuid,p_actor uuid,p_id uuid,
 p_action text,p_role text,p_email text,p_hash text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 application public.academyos_admissions;
 invite public.academyos_family_links;
begin
 select w.configuration into school from public.academyos_workspaces w
  where w.id=p_workspace and w.revision=p_revision for update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload this application.'; end if;
 select * into application from public.academyos_admissions a
  where a.id=p_admission and a.workspace_id=p_workspace and a.stage='admitted';
 if not found or not exists(select 1 from jsonb_array_elements(school->'students') s where s->>'id'=p_admission::text) then
  raise exception using errcode='22023',message='Enrol the student before setting up family access.';
 end if;

 if p_action='create' then
  if p_role='student' and school#>>'{brand,parentPortal}' is distinct from 'true' then
   raise exception using errcode='22023',message='Enable the parent portal so a linked guardian can consent.';
  end if;
  if not public.academyos_family_invite_eligible(school,p_admission::text,p_role) then
   raise exception using errcode='22023',message='This portal is unavailable for the student under the school settings.';
  end if;
  if not coalesce(length(p_email)<=254 and p_email=lower(btrim(p_email))
   and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$',false) then
   raise exception using errcode='22023',message='Enter a valid email for the invitation.';
  end if;
  if p_role='guardian' and p_email is distinct from lower(btrim(application.guardian_email)) then
   raise exception using errcode='22023',message='Use the guardian email on the enrolled application.';
  end if;
  if p_role='student' and (p_email=lower(btrim(application.guardian_email)) or exists(
   select 1 from public.academyos_family_links where workspace_id=p_workspace and student_id=p_admission::text
    and role='guardian' and email=p_email and revoked_at is null
  )) then
   raise exception using errcode='22023',message='Use a separate email for the student invitation.';
  end if;
  if (select count(*) from public.academyos_family_links where workspace_id=p_workspace
   and student_id=p_admission::text and revoked_at is null)>=20 then
   raise exception using errcode='22023',message='This student already has 20 portal links.';
  end if;
  if exists(select 1 from public.academyos_invitations where id=p_id) then
   raise exception using errcode='22023',message='Choose a new family invitation ID.';
  end if;

  insert into public.academyos_family_links(id,workspace_id,student_id,role,email,approved_by,source_admission)
  values(p_id,p_workspace,p_admission::text,p_role,p_email,p_actor,p_admission)
  returning * into invite;
  if p_role='student' then return; end if;
 elsif p_action in ('send','cancel') then
  select * into invite from public.academyos_family_links where id=p_id and workspace_id=p_workspace
   and source_admission=p_admission and revoked_at is null and accepted_at is null and user_id is null for update;
  if not found then raise exception using errcode='40001',message='This pending invitation has changed. Reload the application.'; end if;
  if p_action='cancel' then
   update public.academyos_family_links set revoked_at=now(),revoked_by=p_actor where id=p_id;
   return;
  end if;
  if not public.academyos_family_invite_eligible(school,p_admission::text,invite.role) then
   raise exception using errcode='22023',message='This portal is unavailable for the student under the school settings.';
  end if;
  if invite.role='student' and invite.student_consent_at is null then
   raise exception using errcode='22023',message='A linked guardian must consent to this student email before you can issue an invitation.';
  end if;
 else
  raise exception using errcode='22023',message='Choose an available invitation action.';
 end if;

 if not coalesce(p_hash ~ '^[0-9a-f]{64}$',false) then
  raise exception using errcode='22023',message='Generate a new invitation code.';
 end if;
 insert into public.academyos_invite_codes(id,family_link,code_hash,expires_at)
 values(p_id,p_id,p_hash,now()+interval '24 hours')
 on conflict(id) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at,consumed_at=null
  where academyos_invite_codes.family_link=excluded.family_link;
 if not found then raise exception using errcode='40001',message='This invitation ID is already in use.'; end if;
 delete from public.academyos_invite_review_requests where invite_id=p_id;
end;
$$;

create function public.academyos_read_student_access_consent(
 p_workspace uuid,p_revision integer,p_link uuid,p_actor uuid,p_email text
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select jsonb_build_object('request',(
  select jsonb_build_object('id',f.id,'email',f.email,'consented',f.student_consent_at is not null)
  from public.academyos_family_links f
  join public.academyos_admissions a on a.id=f.source_admission and a.workspace_id=f.workspace_id and a.stage='admitted'
  where f.workspace_id=g.workspace_id and f.student_id=g.student_id and f.role='student'
   and f.revoked_at is null and f.accepted_at is null
   and public.academyos_family_invite_eligible(w.configuration,f.student_id,'student')
 ))
 from public.academyos_family_links g
 join public.academyos_workspaces w on w.id=g.workspace_id and w.revision=p_revision
 where g.id=p_link and g.workspace_id=p_workspace and g.user_id=p_actor and g.email=p_email and g.role='guardian'
  and g.accepted_at is not null and g.revoked_at is null and w.configuration#>>'{brand,parentPortal}'='true'
  and exists(select 1 from auth.users u where u.id=p_actor and lower(u.email)=p_email and u.email_confirmed_at is not null
   and coalesce(u.banned_until,'-infinity')<=now());
$$;

create function public.academyos_record_student_access_consent(
 p_workspace uuid,p_revision integer,p_link uuid,p_actor uuid,p_email text,p_invite uuid
)
returns void language plpgsql security invoker set search_path=''
as $$
declare consent jsonb;
begin
 perform 1 from public.academyos_workspaces where id=p_workspace and revision=p_revision for update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload student access.'; end if;
 consent:=public.academyos_read_student_access_consent(p_workspace,p_revision,p_link,p_actor,p_email);
 if consent is null or consent#>>'{request,id}' is distinct from p_invite::text then
  raise exception using errcode='42501',message='This student access request is unavailable.';
 end if;
 update public.academyos_family_links set student_consent_at=now(),student_consent_by=p_actor
  where id=p_invite and student_consent_at is null;
end;
$$;

revoke all on function public.academyos_family_invite_eligible(jsonb,text,text),
 public.academyos_admissions_family_invite_ready(uuid),
 public.academyos_read_admissions_family_onboarding(uuid,integer,uuid),
 public.academyos_write_admissions_family_invite(uuid,integer,uuid,uuid,uuid,text,text,text,text),
 public.academyos_read_student_access_consent(uuid,integer,uuid,uuid,text),
 public.academyos_record_student_access_consent(uuid,integer,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.academyos_family_invite_eligible(jsonb,text,text),
 public.academyos_admissions_family_invite_ready(uuid),
 public.academyos_read_admissions_family_onboarding(uuid,integer,uuid),
 public.academyos_write_admissions_family_invite(uuid,integer,uuid,uuid,uuid,text,text,text,text),
 public.academyos_read_student_access_consent(uuid,integer,uuid,uuid,text),
 public.academyos_record_student_access_consent(uuid,integer,uuid,uuid,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
