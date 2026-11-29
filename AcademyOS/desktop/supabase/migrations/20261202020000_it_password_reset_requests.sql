begin;

create table public.academyos_it_password_reset_requests (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
 requester_id uuid not null,
 requester_name text not null,
 requester_email text not null,
 reason text not null check (reason in ('forgot_password','reset_email_missing','other')),
 created_at timestamptz not null default now(),
 reviewed_by uuid,
 reviewed_at timestamptz,
 resolved_by uuid,
 resolved_at timestamptz,
 outcome text check (outcome in ('instructions_provided','referred','no_reset_needed')),
 check ((reviewed_at is null)=(reviewed_by is null)),
 check ((resolved_at is null)=(resolved_by is null) and (resolved_at is null)=(outcome is null)),
 check (resolved_at is null or reviewed_at is not null)
);
create unique index academyos_it_password_reset_open_request
 on public.academyos_it_password_reset_requests(workspace_id,requester_id) where resolved_at is null;
create index academyos_it_password_reset_own_history
 on public.academyos_it_password_reset_requests(workspace_id,requester_id,created_at desc,id);
create index academyos_it_password_reset_queue
 on public.academyos_it_password_reset_requests(workspace_id,campus_id,created_at desc,id);

alter table public.academyos_it_password_reset_requests enable row level security;
revoke all on public.academyos_it_password_reset_requests from public,anon,authenticated,service_role;
grant select,insert,update(reviewed_by,reviewed_at,resolved_by,resolved_at,outcome)
 on public.academyos_it_password_reset_requests to service_role;

create function public.academyos_it_password_reset_staff_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns public.academyos_workspaces language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School assignments changed. Refresh and try again.'; end if;
 perform 1 from public.academyos_invitations
 where workspace_id=p_workspace and member_id=p_member and user_id=p_actor and status='accepted' for share;
 if not exists(
  select 1 from jsonb_array_elements(school.configuration->'members') m
  where m.value->>'id'=p_member and m.value->>'status'='Active' and (
   (m.value->>'role'<>'School Admin' and exists(
    select 1 from public.academyos_invitations i
    where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_actor
     and i.status='accepted' and i.email=lower(m.value->>'email')
   ))
   or (school.owner_id=p_actor and exists(
    select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]'::jsonb)) a
    where a.value->>'memberId'=p_member and a.value->>'userId'=p_actor::text
     and jsonb_array_length(a.value->'roles')>0
   ))
  )
 ) then
  raise exception using errcode='42501',message='An active staff assignment is required.';
 end if;
 return school;
end;
$$;

create function public.academyos_read_it_password_reset_requests(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_view text,p_campus text,p_filter text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 assigned text[];
 campuses jsonb;
 records jsonb;
 has_more boolean;
 pending integer;
begin
 if p_view is null or p_view not in ('mine','queue') or p_filter is null or p_filter not in ('open','resolved')
  or p_page is null or p_page not between 0 and 10000 or (p_view='mine' and p_campus is not null) then
  raise exception using errcode='22023',message='Choose a valid password-reset request view.';
 end if;
 if p_view='queue' then
  school:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
  assigned:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 else
  school:=public.academyos_it_password_reset_staff_scope(p_workspace,p_revision,p_actor,p_member);
  assigned:=array(select c.id from public.academyos_facilities_campuses(school.configuration,p_member,'mine') c);
 end if;
 if p_campus is not null and not (p_campus=any(assigned)) then
  raise exception using errcode='42501',message='Choose an assigned campus.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c.value->>'id','name',c.value->>'name')
  order by c.value->>'name',c.value->>'id'),'[]') into campuses
 from jsonb_array_elements(school.configuration->'campuses') c where c.value->>'id'=any(assigned);

 select count(*) into pending from public.academyos_it_password_reset_requests r
 where r.workspace_id=p_workspace and r.resolved_at is null
  and ((p_view='mine' and r.requester_id=p_actor) or
       (p_view='queue' and r.campus_id=any(assigned) and (p_campus is null or r.campus_id=p_campus)));

 with visible as (
  select r.* from public.academyos_it_password_reset_requests r
  where r.workspace_id=p_workspace and (
   (p_view='mine' and r.requester_id=p_actor) or
   (p_view='queue' and r.campus_id=any(assigned) and (p_campus is null or r.campus_id=p_campus)
    and ((p_filter='open')=(r.resolved_at is null)))
  )
  order by (r.resolved_at is not null),r.created_at desc,r.id limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by (resolved_at is not null),created_at desc,id) n from visible
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'campusId',r.campus_id,
  'campusName',coalesce((select c.value->>'name' from jsonb_array_elements(school.configuration->'campuses') c
   where c.value->>'id'=r.campus_id limit 1),'Former campus'),
  'reason',r.reason,'createdAt',r.created_at,'reviewedAt',r.reviewed_at,'resolvedAt',r.resolved_at,'outcome',r.outcome
 ) || case when p_view='queue' then jsonb_build_object('requesterName',r.requester_name,'requesterEmail',r.requester_email)
  else '{}'::jsonb end order by r.n) filter(where r.n<=20),'[]'),count(*)>20 into records,has_more from numbered r;

 return jsonb_build_object('campuses',campuses,'pending',pending,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_submit_it_password_reset_request(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_campus text,p_reason text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_password_reset_staff_scope(p_workspace,p_revision,p_actor,p_member);
 requester jsonb;
begin
 if not exists(select 1 from public.academyos_facilities_campuses(school.configuration,p_member,'mine') c where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose an assigned campus.';
 end if;
 select m.value into requester from jsonb_array_elements(school.configuration->'members') m
  where m.value->>'id'=p_member and m.value->>'status'='Active';
 insert into public.academyos_it_password_reset_requests(id,workspace_id,campus_id,requester_id,requester_name,requester_email,reason)
 values(p_id,p_workspace,p_campus,p_actor,requester->>'name',lower(requester->>'email'),p_reason)
 on conflict do nothing;
 if found then return; end if;
 if exists(select 1 from public.academyos_it_password_reset_requests r where r.id=p_id and r.workspace_id=p_workspace
  and r.requester_id=p_actor and r.campus_id=p_campus and r.reason=p_reason) then return; end if;
 raise exception using errcode='23505',message='You already have an open password-reset request. Check its status in your account.';
end;
$$;

create function public.academyos_review_it_password_reset_request(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_action text,p_outcome text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 request public.academyos_it_password_reset_requests;
begin
 select r.* into request from public.academyos_it_password_reset_requests r
 where r.workspace_id=p_workspace and r.id=p_id
  and r.campus_id in (select public.academyos_approval_campuses(school.configuration,p_member))
 for update;
 if not found then raise exception using errcode='42501',message='Choose a request at an assigned campus.'; end if;
 if p_action='review' then
  if request.reviewed_by=p_actor then return; end if;
  if request.reviewed_at is not null then
   raise exception using errcode='40001',message='This request has already been reviewed. Refresh the queue.';
  end if;
  update public.academyos_it_password_reset_requests set reviewed_by=p_actor,reviewed_at=now()
   where id=p_id and workspace_id=p_workspace;
 elsif p_action='resolve' and p_outcome in ('instructions_provided','referred','no_reset_needed') then
  if request.resolved_by=p_actor and request.outcome=p_outcome then return; end if;
  if request.reviewed_at is null or request.resolved_at is not null then
   raise exception using errcode='40001',message='This request is no longer ready to resolve. Refresh the queue.';
  end if;
  update public.academyos_it_password_reset_requests set resolved_by=p_actor,resolved_at=now(),outcome=p_outcome
   where id=p_id and workspace_id=p_workspace;
 else
  raise exception using errcode='22023',message='Choose a valid review action or outcome.';
 end if;
end;
$$;

revoke all on function public.academyos_it_password_reset_staff_scope(uuid,integer,uuid,text),
 public.academyos_read_it_password_reset_requests(uuid,integer,uuid,text,text,text,text,integer),
 public.academyos_submit_it_password_reset_request(uuid,integer,uuid,text,uuid,text,text),
 public.academyos_review_it_password_reset_request(uuid,integer,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.academyos_it_password_reset_staff_scope(uuid,integer,uuid,text),
 public.academyos_read_it_password_reset_requests(uuid,integer,uuid,text,text,text,text,integer),
 public.academyos_submit_it_password_reset_request(uuid,integer,uuid,text,uuid,text,text),
 public.academyos_review_it_password_reset_request(uuid,integer,uuid,text,uuid,text,text) to service_role;

commit;
