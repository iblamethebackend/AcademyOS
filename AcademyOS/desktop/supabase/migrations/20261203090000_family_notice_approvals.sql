begin;

create table public.academyos_family_notice_approvals (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 title text not null check (length(title) between 3 and 120 and title !~ '[[:cntrl:]]'),
 body text not null check (length(body) between 1 and 2000),
 submitted_by uuid not null,
 submitter_name text not null,
 submitted_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check (status in ('pending','published','declined')),
 decided_by uuid,
 reviewer_name text,
 reviewer_role text check (reviewer_role in ('Principal','Director')),
 decided_at timestamptz,
 decision_note text,
 check (
  (status='pending' and decided_by is null and reviewer_name is null
    and reviewer_role is null and decided_at is null and decision_note is null)
  or (status in ('published','declined') and decided_by is not null and decided_by<>submitted_by
    and reviewer_name is not null and reviewer_role is not null and decided_at is not null
    and ((status='published' and decision_note is null)
      or (status='declined' and decision_note is not null and length(decision_note) between 5 and 300)))
 )
);
create index academyos_family_notice_approvals_recent
 on public.academyos_family_notice_approvals(workspace_id,submitted_at desc,id desc);
alter table public.academyos_family_notice_approvals enable row level security;
revoke all on public.academyos_family_notice_approvals from public,anon,authenticated,service_role;

-- Publication and withdrawal go through scoped functions.
revoke insert,update on public.academyos_family_notices from public,anon,authenticated,service_role;

create function public.academyos_family_notice_approval_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text
) returns jsonb language plpgsql set search_path=''
as $$
declare config jsonb; member jsonb; can_review boolean;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
 end if;

 perform 1 from public.academyos_invitations i
 where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member and i.status='accepted'
 for share;

 if p_role='Front office' then
  select item into member from jsonb_array_elements(config->'members') item
  where item->>'id'=p_member and item->>'status'='Active' and item->>'role'='Front office'
   and exists(select 1 from public.academyos_invitations i where i.workspace_id=p_workspace
    and i.user_id=p_actor and i.member_id=p_member and i.email=lower(item->>'email') and i.status='accepted');
 else
  member:=public.academyos_approval_member(p_workspace,config,p_actor,p_role,p_member);
 end if;
 if member is null then
  raise exception using errcode='42501',message='An active Front Office, Principal, or Director assignment is required.';
 end if;

 can_review:=p_role='Director' or (
  p_role='Principal' and jsonb_array_length(config->'campuses')>0 and not exists(
   select 1 from jsonb_array_elements(config->'campuses') c
   where not exists(select 1 from public.academyos_approval_campuses(config,p_member) assigned(id) where assigned.id=c->>'id')
  )
 );
 return jsonb_build_object('name',coalesce(nullif(btrim(member->>'name'),''),p_role),'canReview',coalesce(can_review,false));
end;
$$;

create function public.academyos_read_family_notice_approvals(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_tab text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 scope jsonb:=public.academyos_family_notice_approval_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 can_review boolean:=(scope->>'canReview')::boolean;
 result jsonb;
begin
 if p_tab is null or p_tab not in ('pending','history') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid announcement approval view.';
 end if;

 with page as (
  select r.* from public.academyos_family_notice_approvals r
  where r.workspace_id=p_workspace and (can_review or r.submitted_by=p_actor)
   and (r.status='pending')=(p_tab='pending')
  order by case when p_tab='history' then r.decided_at else r.submitted_at end desc,r.id desc
  limit 21 offset p_page*20
 ), ranked as (
  select page.*,row_number() over(
   order by case when p_tab='history' then decided_at else submitted_at end desc,id desc
  ) as position from page
 )
 select jsonb_build_object('canReview',can_review,'hasMore',count(*)>20,'requests',coalesce(jsonb_agg(
  jsonb_build_object('id',r.id,'title',r.title,'body',r.body,'status',r.status,'submitterName',r.submitter_name,
   'submittedAt',r.submitted_at,'reviewerName',r.reviewer_name,'reviewerRole',r.reviewer_role,
   'decidedAt',r.decided_at,'decisionNote',r.decision_note,
   'canDecide',can_review and r.status='pending' and r.submitted_by<>p_actor)
  order by r.position
 ) filter(where r.position<=20),'[]')) into result from ranked r;
 return result;
end;
$$;

create function public.academyos_change_family_notice_approval(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_id uuid,p_action text,
 p_title text,p_body text,p_note text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 scope jsonb:=public.academyos_family_notice_approval_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 request public.academyos_family_notice_approvals;
 title_clean text:=btrim(p_title,E' \t\n\r');
 body_clean text:=btrim(p_body,E' \t\n\r');
 reason text:=btrim(p_note,E' \t\n\r');
 decision_time timestamptz;
 next_status text;
begin
 if p_id is null or p_action is null or p_action not in ('submit','approve','decline') then
  raise exception using errcode='22023',message='Choose a valid announcement approval action.';
 end if;

 if p_action='submit' then
  if p_role not in ('Front office','Director') then
   raise exception using errcode='42501',message='Front Office or Director access is required to submit a notice.';
  end if;
  if title_clean is null or length(title_clean) not between 3 and 120 or title_clean ~ '[[:cntrl:]]'
    or body_clean is null or length(body_clean) not between 1 and 2000
    or translate(body_clean,E'\t\n\r','') ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Enter a notice title and message.';
  end if;
  insert into public.academyos_family_notice_approvals(id,workspace_id,title,body,submitted_by,submitter_name)
   values(p_id,p_workspace,title_clean,body_clean,p_actor,scope->>'name')
   on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_family_notice_approvals r
    where r.id=p_id and r.workspace_id=p_workspace and r.title=title_clean and r.body=body_clean and r.submitted_by=p_actor) then
   return;
  end if;
  raise exception using errcode='40001',message='The request has changed. Start a new notice.';
 end if;

 if not (scope->>'canReview')::boolean then
  raise exception using errcode='42501',message='A Director or a Principal assigned to every campus must review this notice.';
 end if;
 select * into request from public.academyos_family_notice_approvals
 where id=p_id and workspace_id=p_workspace for update;
 if not found or request.submitted_by=p_actor then
  raise exception using errcode='42501',message='Choose a notice submitted by another teammate in this school.';
 end if;

 next_status:=case when p_action='approve' then 'published' else 'declined' end;
 if p_action='approve' then
  reason:=null;
 elsif reason is null or length(reason) not between 5 and 300 or translate(reason,E'\t\n\r','') ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter a reason between 5 and 300 characters.';
 end if;

 if request.status=next_status and request.decided_by=p_actor and request.decision_note is not distinct from reason then
  return;
 end if;
 if request.status<>'pending' then
  raise exception using errcode='40001',message='This notice has already been reviewed. Refresh the approvals list.';
 end if;

 decision_time:=clock_timestamp();
 if p_action='approve' then
  insert into public.academyos_family_notices(id,workspace_id,title,body,published_by,published_at)
   values(request.id,p_workspace,request.title,request.body,p_actor,decision_time) on conflict(id) do nothing;
  if not found then
   raise exception using errcode='40001',message='This notice ID is already in use. Ask the sender to submit a new notice.';
  end if;
 end if;

 update public.academyos_family_notice_approvals
 set status=next_status,decided_by=p_actor,reviewer_name=scope->>'name',reviewer_role=p_role,
  decided_at=decision_time,decision_note=reason
 where id=request.id;
end;
$$;

revoke all on function public.academyos_family_notice_approval_scope(uuid,integer,uuid,text,text),
 public.academyos_read_family_notice_approvals(uuid,integer,uuid,text,text,text,integer),
 public.academyos_change_family_notice_approval(uuid,integer,uuid,text,text,uuid,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_family_notice_approvals(uuid,integer,uuid,text,text,text,integer),
 public.academyos_change_family_notice_approval(uuid,integer,uuid,text,text,uuid,text,text,text,text)
 to service_role;

create or replace function public.academyos_change_family_notice(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_action text,
 p_title text,p_body text,p_kind text,p_key text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 target_label text;
 group_record public.academyos_custom_department_records;
 title_clean text:=btrim(p_title,E' \t\n\r');
 body_clean text:=btrim(p_body,E' \t\n\r');
begin
 if p_id is null or p_action is null or p_action not in ('publish','withdraw') then
  raise exception using errcode='22023',message='Choose a valid notice.';
 end if;

 if p_action='withdraw' then
  update public.academyos_family_notices set withdrawn_at=coalesce(withdrawn_at,clock_timestamp())
  where workspace_id=p_workspace and id=p_id;
  if not found then
   raise exception using errcode='42501',message='Choose a notice from this school.';
  end if;
  return;
 end if;

 if title_clean is null or length(title_clean) not between 3 and 120 or title_clean ~ '[[:cntrl:]]'
  or body_clean is null or length(body_clean) not between 1 and 2000
  or translate(body_clean,E'\t\n\r','') ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter a notice title and message.';
 end if;

 if p_kind='school' then
  raise exception using errcode='42501',message='Submit whole-school notices for approval before publishing.';
 end if;

 -- A repeated request keeps the original audience and recipient list.
 if exists(
  select 1 from public.academyos_family_notices n
  where n.id=p_id and n.workspace_id=p_workspace and n.published_by=p_actor and n.withdrawn_at is null
   and n.title=title_clean and n.body=body_clean and n.audience_kind=p_kind
   and n.audience_key is not distinct from p_key
 ) then return; end if;

 select a.label into target_label from public.academyos_family_notice_audiences(p_workspace,config) a
 where a.kind=p_kind and a.key is not distinct from p_key;
 if target_label is null then
  raise exception using errcode='22023',message='Choose a valid audience from this school.';
 end if;

 if p_kind='group' then
  -- Membership writes lock this group row before changing its roster.
  select * into group_record from public.academyos_custom_department_records g
  where g.id=p_key::uuid and g.workspace_id=p_workspace and g.tool='roster' and g.status='active' for share;
  if not found then
   raise exception using errcode='22023',message='Choose an available custom group.';
  end if;
 end if;

 insert into public.academyos_family_notices(id,workspace_id,title,body,published_by,audience_kind,audience_key,audience_label)
 values(p_id,p_workspace,title_clean,body_clean,p_actor,p_kind,p_key,target_label)
 on conflict(id) do nothing;
 if not found then
  if exists(
   select 1 from public.academyos_family_notices n
   where n.id=p_id and n.workspace_id=p_workspace and n.published_by=p_actor and n.withdrawn_at is null
    and n.title=title_clean and n.body=body_clean and n.audience_kind=p_kind
    and n.audience_key is not distinct from p_key
  ) then return; end if;
  raise exception using errcode='40001',message='The notice could not be published. Start a new notice.';
 end if;

 with students as (
  select s->>'id' as id,s->>'grade' as grade from jsonb_array_elements(config->'students') s
 ), sections as (
  select s->>'id' as id,s->>'grade' as grade,s->'studentIds' as students
  from jsonb_array_elements(coalesce(config->'classes','[]')) s
 )
 insert into public.academyos_family_notice_recipients(notice_id,student_id)
 select distinct p_id,s.id from students s
 where case p_kind
  when 'campus' then public.academyos_certificate_campus(config,s.id)->>'id'=p_key
  when 'grade' then public.academyos_notice_grade_key(coalesce(
   (select cls.grade from sections cls where cls.students ? s.id limit 1),s.grade
  ))=p_key
  when 'section' then exists(select 1 from sections cls where cls.id=p_key and cls.students ? s.id)
  when 'group' then exists(
   select 1 from public.academyos_custom_department_group_members member
   where member.group_id=group_record.id and member.student_id=s.id
  ) and public.academyos_certificate_campus(config,s.id)->>'id'=group_record.campus_id
  else false
 end;
 if not found then
  raise exception using errcode='22023',message='This audience has no enrolled students. Choose another audience.';
 end if;

 -- An audience that covers the whole roster also requires a whole-school review.
 if not exists(
  select 1 from jsonb_array_elements(config->'students') s
  where not exists(select 1 from public.academyos_family_notice_recipients r
    where r.notice_id=p_id and r.student_id=s->>'id')
 ) then
  raise exception using errcode='22023',
   message='This audience covers the whole school. Choose Whole school and submit the notice for review.';
 end if;
end;
$$;

notify pgrst,'reload schema';
commit;
