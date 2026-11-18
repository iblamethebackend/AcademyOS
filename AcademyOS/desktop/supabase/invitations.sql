begin;
create table if not exists public.academyos_invitations (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 member_id text not null,
 email text not null check(email=lower(email)),
 name text not null,
 role text not null,
 department_id text,
 status text not null default 'pending' check(status in ('pending','accepted','revoked')),
 user_id uuid references auth.users(id) on delete set null,
 delivery_status text not null default 'sending' check(delivery_status in ('sending','sent','failed')),
 expires_at timestamptz not null default now()+interval '24 hours',
 sent_at timestamptz,
 accepted_at timestamptz,
 created_at timestamptz not null default now(),
 unique(workspace_id,email), unique(workspace_id,member_id)
);
alter table public.academyos_invitations enable row level security;
revoke all on public.academyos_invitations from public,anon,authenticated;
grant all on public.academyos_invitations to service_role;
-- The invoker RPC verifies the authenticated account against Auth records.
-- Only the private server role can read the three fields it requires.
grant select (id,email,email_confirmed_at) on auth.users to service_role;
create index if not exists academyos_invitation_user on public.academyos_invitations(user_id);

-- Only server code may prepare invitations. The owner and revision are checked under a row lock.
create or replace function public.academyos_prepare_invitation(p_owner uuid,p_workspace uuid,p_revision integer,p_member jsonb,p_departments jsonb)
returns public.academyos_invitations language plpgsql security invoker set search_path='' as $$
declare w public.academyos_workspaces; i public.academyos_invitations; m jsonb; roster jsonb; mail text;
begin
 select * into w from public.academyos_workspaces where id=p_workspace and owner_id=p_owner for update;
 if not found then raise exception 'Owner access required'; end if;
 if w.revision<>p_revision then raise exception 'Workspace changed. Reload before inviting.'; end if;
 mail:=lower(trim(p_member->>'email'));
 select * into i from public.academyos_invitations where workspace_id=w.id and email=mail for update;
 if found and i.status='accepted' then raise exception 'This person is already a member.'; end if;
 if i.sent_at>now()-interval '60 seconds' then raise exception 'Wait a minute before resending.'; end if;
 select value into m from jsonb_array_elements(w.configuration->'members') where lower(value->>'email')=mail limit 1;
 if m is not null and m->>'status'='Active' then raise exception 'This person is already active.'; end if;
 p_member:=p_member||jsonb_build_object('id',coalesce(m->>'id',p_member->>'id'),'email',mail,'status','Invited');
 select coalesce(jsonb_agg(value),'[]'::jsonb) into roster from jsonb_array_elements(w.configuration->'members') where lower(value->>'email')<>mail;
 update public.academyos_workspaces set configuration=jsonb_set(jsonb_set(configuration,'{members}',roster||jsonb_build_array(p_member)),'{departments}',p_departments),revision=revision+1,updated_at=now() where id=w.id;
 insert into public.academyos_invitations(workspace_id,member_id,email,name,role,department_id,sent_at)
 values(w.id,p_member->>'id',mail,p_member->>'name',p_member->>'role',p_member->>'departmentId',now())
 on conflict(workspace_id,email) do update set member_id=excluded.member_id,name=excluded.name,role=excluded.role,department_id=excluded.department_id,status='pending',delivery_status='sending',expires_at=now()+interval '24 hours',sent_at=now()
 returning * into i;
 return i;
end $$;

create or replace function public.academyos_accept_invitation(p_invitation uuid,p_user uuid)
returns public.academyos_invitations language plpgsql security invoker set search_path='' as $$
declare i public.academyos_invitations; w public.academyos_workspaces; mail text; roster jsonb;
begin
 select workspace_id into i.workspace_id from public.academyos_invitations where id=p_invitation;
 select * into w from public.academyos_workspaces where id=i.workspace_id for update;
 select * into i from public.academyos_invitations where id=p_invitation for update;
 select lower(email) into mail from auth.users where id=p_user and email_confirmed_at is not null;
 if i.id is null or mail is null or i.email<>mail then raise exception 'Invitation does not match this account.'; end if;
 if i.status='accepted' and i.user_id=p_user then return i; end if;
 if i.status<>'pending' or i.expires_at<=now() then raise exception 'Invitation expired or revoked.'; end if;
 if not exists(select 1 from jsonb_array_elements(w.configuration->'members') m where m->>'id'=i.member_id and m->>'status'='Invited' and lower(m->>'email')=mail) then raise exception 'Invitation is no longer available.'; end if;
 select jsonb_agg(case when value->>'id'=i.member_id then value||jsonb_build_object('status','Active') else value end) into roster from jsonb_array_elements(w.configuration->'members');
 update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members}',roster),revision=revision+1,updated_at=now() where id=w.id;
 update public.academyos_invitations set status='accepted',user_id=p_user,accepted_at=now() where id=i.id returning * into i;
 return i;
end $$;
revoke all on function public.academyos_prepare_invitation(uuid,uuid,integer,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.academyos_accept_invitation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.academyos_prepare_invitation(uuid,uuid,integer,jsonb,jsonb) to service_role;
grant execute on function public.academyos_accept_invitation(uuid,uuid) to service_role;
commit;
