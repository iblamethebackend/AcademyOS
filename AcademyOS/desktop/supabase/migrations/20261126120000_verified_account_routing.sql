begin;

create table public.academyos_invite_codes (
 id uuid primary key,
 staff_invite uuid unique references public.academyos_invitations(id) on delete cascade,
 family_link uuid unique references public.academyos_family_links(id) on delete cascade,
 code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 check ((staff_invite=id and family_link is null and staff_invite is not null)
     or (family_link=id and staff_invite is null and family_link is not null))
);

create table public.academyos_invite_attempts (
 bucket text primary key check (length(bucket) between 1 and 100),
 failures smallint not null check (failures between 0 and 5),
 reset_at timestamptz not null
);

create table public.academyos_invite_review_requests (
 id uuid primary key default gen_random_uuid(),
 invite_id uuid not null references public.academyos_invite_codes(id) on delete cascade,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 account_id uuid not null references auth.users(id) on delete cascade,
 requested_email text not null,
 created_at timestamptz not null default now(),
 unique (invite_id,account_id)
);
create index academyos_invite_reviews_school on public.academyos_invite_review_requests(workspace_id,created_at);

alter table public.academyos_invite_codes enable row level security;
alter table public.academyos_invite_attempts enable row level security;
alter table public.academyos_invite_review_requests enable row level security;
revoke all on public.academyos_invite_codes,public.academyos_invite_attempts,public.academyos_invite_review_requests from public,anon,authenticated;
grant select,insert,update on public.academyos_invite_codes,public.academyos_invite_attempts to service_role;
grant select,insert,delete on public.academyos_invite_review_requests to service_role;
create policy academyos_invite_reviews_owner_read on public.academyos_invite_review_requests
 for select to authenticated using (
  exists(select 1 from public.academyos_workspaces w where w.id=workspace_id and w.owner_id=(select auth.uid()))
 );
grant select (id,invite_id,workspace_id,requested_email,created_at) on public.academyos_invite_review_requests to authenticated;

-- Match the live invitation and roster, including a staff invite revoked from school setup.
create function public.academyos_open_invites(p_email text, p_id uuid)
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
 and exists(select 1 from jsonb_array_elements(w.configuration->'students') s where s->>'id'=f.student_id and (
  (f.role='guardian' and w.configuration#>>'{brand,parentPortal}'='true') or
  (f.role='student' and w.configuration#>>'{brand,studentPortal}'='true'
   and (substring(lower(btrim(s->>'grade')) from '^(?:(?:grade|class|std\.?|year)\s+)?([1-9]|1[0-2])$'))::int >=
     coalesce(nullif(w.configuration#>>'{brand,studentPortalMinGrade}','')::int,6))
 ));
$$;

create function public.academyos_issue_staff_code(
 p_owner uuid,p_workspace uuid,p_revision integer,p_member jsonb,p_departments jsonb,
 p_campuses jsonb,p_classes jsonb,p_hash text
)
returns public.academyos_invitations language plpgsql security invoker set search_path='' as $$
declare invite public.academyos_invitations;
begin
 if p_campuses is null then
  invite := public.academyos_prepare_invitation(p_owner,p_workspace,p_revision,p_member,p_departments);
 else
  invite := public.academyos_prepare_teaching_invitation(p_owner,p_workspace,p_revision,p_member,p_departments,p_campuses,p_classes);
 end if;
 insert into public.academyos_invite_codes(id,staff_invite,code_hash,expires_at)
 values(invite.id,invite.id,p_hash,invite.expires_at)
 on conflict(id) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at,consumed_at=null
  where academyos_invite_codes.staff_invite=excluded.staff_invite;
 if not found then raise exception 'Invitation ID already in use';end if;
 delete from public.academyos_invite_review_requests where invite_id=invite.id;
 return invite;
end;
$$;

create function public.academyos_issue_family_code(
 p_owner uuid,p_workspace uuid,p_revision integer,p_id uuid,p_student text,p_role text,p_email text,p_hash text
)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.academyos_invitations where id=p_id) then
  raise exception using errcode='22023',message='Choose a new family invitation ID.';
 end if;
 perform public.academyos_add_family_link(p_workspace,p_revision,p_owner,p_id,p_student,p_role,p_email);
 if not exists(select 1 from public.academyos_open_invites(p_email,p_id) o where o.workspace_id=p_workspace and o.kind='family') then
  raise exception using errcode='22023',message='This family invitation is no longer available.';
 end if;
 insert into public.academyos_invite_codes(id,family_link,code_hash,expires_at)
 values(p_id,p_id,p_hash,now()+interval '24 hours')
 on conflict(id) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at,consumed_at=null
  where academyos_invite_codes.family_link=excluded.family_link;
 if not found then raise exception 'Invitation ID already in use';end if;
 delete from public.academyos_invite_review_requests where invite_id=p_id;
end;
$$;

-- Validity only for pre-auth admission. Never returns school, role, recipient or invite ID.
create function public.academyos_invite_admission(p_hash text,p_legacy uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.academyos_invite_codes c
  cross join lateral public.academyos_open_invites(null,c.id) o
  where c.code_hash=p_hash and c.expires_at>now() and c.consumed_at is null)
 or exists(select 1 from public.academyos_open_invites(null,p_legacy) o
  where p_legacy is not null and o.kind='staff'
   and not exists(select 1 from public.academyos_invite_codes c where c.id=o.id));
$$;

create function public.academyos_invite_gate(p_bucket text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare used int;
begin
 insert into public.academyos_invite_attempts(bucket,failures,reset_at) values('gate:'||p_bucket,1,now()+interval '15 minutes')
 on conflict(bucket) do update set
  failures=case when academyos_invite_attempts.reset_at<=now() then 1 else least(academyos_invite_attempts.failures+1,5) end,
  reset_at=case when academyos_invite_attempts.reset_at<=now() then excluded.reset_at else academyos_invite_attempts.reset_at end
 where academyos_invite_attempts.failures<5 or academyos_invite_attempts.reset_at<=now()
 returning failures into used;
 return used is not null;
end;
$$;

revoke execute on function public.academyos_invite_gate(text) from public,anon,authenticated;
grant execute on function public.academyos_invite_gate(text) to service_role;

grant select (banned_until) on auth.users to service_role;

-- Five incorrect codes lock this verified account for fifteen minutes.
create function public.academyos_redeem_invite(p_user uuid,p_hash text,p_invite uuid,p_legacy boolean default false,p_family_consent boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare email text; target uuid; school uuid; entry record; stored public.academyos_invite_codes;
 attempt public.academyos_invite_attempts; bucket_key text := 'user:'||p_user::text; success boolean;
begin
 select lower(u.email) into email from auth.users u
 where u.id=p_user and u.email_confirmed_at is not null and coalesce(u.banned_until,'-infinity')<=now();
 if email is null then return jsonb_build_object('status','unverified'); end if;

 if p_hash is not null or p_legacy then
  insert into public.academyos_invite_attempts(bucket,failures,reset_at) values(bucket_key,0,now()+interval '15 minutes')
   on conflict(bucket) do nothing;
  select * into attempt from public.academyos_invite_attempts a where a.bucket=bucket_key for update;
  if attempt.reset_at<=now() then
   update public.academyos_invite_attempts a set failures=0,reset_at=now()+interval '15 minutes' where a.bucket=bucket_key returning * into attempt;
  end if;
  if attempt.failures=5 then return jsonb_build_object('status','locked','retryAt',attempt.reset_at); end if;
 end if;

 if p_hash is not null then
  select c.id into target from public.academyos_invite_codes c where c.code_hash=p_hash;
 else
  target:=p_invite;
 end if;
 if target is not null then
  select o.workspace_id into school from public.academyos_open_invites(null,target) o limit 1;
  perform 1 from public.academyos_workspaces w where w.id=school for update;
  -- Acquire target row locks before reading eligibility a second time.
  perform 1 from public.academyos_invitations where id=target for update;
  perform 1 from public.academyos_family_links where id=target for update;
  select * into stored from public.academyos_invite_codes c where c.id=target for update;
  select * into entry from public.academyos_open_invites(null,target) o limit 1;
  if entry.id is not null and entry.workspace_id=school
   and (p_hash is null or (stored.code_hash=p_hash and stored.consumed_at is null and stored.expires_at>now()))
   and (not p_legacy or (stored.id is null and entry.kind='staff')) then
   if entry.email<>email and p_hash is not null then
    insert into public.academyos_invite_review_requests(invite_id,workspace_id,account_id,requested_email)
     values(target,school,p_user,email) on conflict (invite_id,account_id) do nothing;
    update public.academyos_invite_codes set consumed_at=now() where id=target;
    return jsonb_build_object('status','pending-approval');
   elsif entry.email=email then
    if entry.kind='staff' then
     perform public.academyos_accept_invitation(target,p_user);
    else
     if not coalesce(p_family_consent,false) then
      return jsonb_build_object('status','confirm-family','school',entry.school_name,'role',entry.role);
     end if;
     success:=public.academyos_accept_family_link(target,school,entry.revision,p_user,email);
     if not success then return jsonb_build_object('status','invalid'); end if;
    end if;
    update public.academyos_invite_codes set consumed_at=coalesce(consumed_at,now()) where id=target;
    if p_hash is not null or p_legacy then
     update public.academyos_invite_attempts a set failures=0 where a.bucket=bucket_key;
    end if;
    return jsonb_build_object('status','accepted','kind',entry.kind,'workspaceId',school,'role',entry.role);
   end if;
  end if;
 end if;
 if p_hash is not null or p_legacy then
  update public.academyos_invite_attempts a set failures=failures+1 where a.bucket=bucket_key returning * into attempt;
  if attempt.failures=5 then return jsonb_build_object('status','locked','retryAt',attempt.reset_at); end if;
 end if;
 return jsonb_build_object('status','invalid');
end;
$$;

revoke execute on function public.academyos_open_invites(text,uuid),
 public.academyos_issue_staff_code(uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb,text),
 public.academyos_issue_family_code(uuid,uuid,integer,uuid,text,text,text,text),
 public.academyos_invite_admission(text,uuid),
 public.academyos_redeem_invite(uuid,text,uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.academyos_open_invites(text,uuid),
 public.academyos_issue_staff_code(uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb,text),
 public.academyos_issue_family_code(uuid,uuid,integer,uuid,text,text,text,text),
 public.academyos_invite_admission(text,uuid),
 public.academyos_redeem_invite(uuid,text,uuid,boolean,boolean) to service_role;
notify pgrst, 'reload schema';
commit;
