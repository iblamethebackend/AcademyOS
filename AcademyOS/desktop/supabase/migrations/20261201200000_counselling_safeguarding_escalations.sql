create table public.academyos_safeguarding_escalations (
 id uuid primary key,
 workspace_id uuid not null,
 student_id text not null,
 campus_id text not null,
 counsellor_actor_id uuid not null,
 counsellor_member_id text not null,
 lead_actor_id uuid not null check(lead_actor_id<>counsellor_actor_id),
 lead_member_id text not null,
 urgency text not null check(urgency in ('urgent','standard')),
 details text not null check(length(details) between 1 and 3000),
 status text not null default 'new' check(status in ('new','acknowledged','resolved')),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,student_id) references public.academyos_counselling_cases(workspace_id,student_id) on delete cascade
);
create index on public.academyos_safeguarding_escalations(workspace_id,counsellor_actor_id,counsellor_member_id,created_at desc);
create index on public.academyos_safeguarding_escalations(workspace_id,lead_actor_id,lead_member_id,created_at desc);
create index on public.academyos_safeguarding_escalations(workspace_id,student_id);

alter table public.academyos_safeguarding_escalations enable row level security;
revoke all on public.academyos_safeguarding_escalations from public,anon,authenticated,service_role;

-- Recheck actor, campus and current student roster for each read or change. The recipient can still
-- respond if the reporting counsellor leaves, but reassignment of a staff link never moves access.
create function public.academyos_safeguarding_visible(
 p_school public.academyos_workspaces,p_actor uuid,p_member text,p_role text,p_id uuid
) returns setof public.academyos_safeguarding_escalations
language sql stable set search_path='' as $$
 select e.* from public.academyos_safeguarding_escalations e
 where e.workspace_id=p_school.id and (p_id is null or e.id=p_id)
  and e.campus_id in (select public.academyos_approval_campuses(p_school.configuration,p_member))
  and exists(select 1 from jsonb_array_elements(p_school.configuration->'students') s where s->>'id'=e.student_id)
  and e.campus_id=public.academyos_certificate_campus(p_school.configuration,e.student_id)->>'id'
  and (
   (p_role='Safeguarding Lead' and e.lead_actor_id=p_actor and e.lead_member_id=p_member)
   or (p_role='Counsellor' and e.counsellor_actor_id=p_actor and e.counsellor_member_id=p_member
    and exists(select 1 from public.academyos_counselling_cases c
     where c.workspace_id=p_school.id and c.student_id=e.student_id and c.campus_id=e.campus_id
      and c.counsellor_actor_id=p_actor and c.counsellor_member_id=p_member))
  );
$$;

create function public.academyos_safeguarding_leads(
 p_school public.academyos_workspaces,p_reporter uuid,p_campus text
) returns table(member_id text,actor_id uuid,member_name text)
language sql stable set search_path='' as $$
 with roles as materialized (
  select * from public.academyos_counselling_roles(p_school,'Safeguarding Lead')
 ), eligible as (
  select member_id from roles group by member_id having count(*)=1
 )
 select r.member_id,r.actor_id,r.member_name
 from roles r join eligible e using(member_id)
 where r.actor_id<>p_reporter and p_campus in (select public.academyos_approval_campuses(p_school.configuration,r.member_id));
$$;

create function public.academyos_list_safeguarding(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 records jsonb;
 disclosed jsonb;
 has_more boolean;
begin
 if p_role is null or p_role not in ('Counsellor','Safeguarding Lead') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid safeguarding view.';
 end if;
 school := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 with selected as materialized (
  select e.id,e.created_at,e.urgency,e.status,
   case when p_role='Counsellor' then e.student_id end as student_id,
   case when p_role='Counsellor' then e.lead_member_id end as lead_id
  from public.academyos_safeguarding_visible(school,p_actor,p_member,p_role,null) e
  order by (e.status='resolved'),(e.urgency='urgent') desc,e.created_at desc,e.id
  limit 26 offset p_page::bigint*25
 ), numbered as (
  select *, row_number() over(order by (status='resolved'),(urgency='urgent') desc,created_at desc,id) n
  from selected
 )
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',id,'urgency',urgency,'status',status,'createdAt',created_at,
  'studentName',(select s->>'name' from jsonb_array_elements(school.configuration->'students') s where s->>'id'=student_id limit 1),
  'leadName',(select l->>'name' from jsonb_array_elements(school.configuration->'members') l where l->>'id'=lead_id limit 1)))
  order by n) filter(where n<=25),'[]'),coalesce(jsonb_agg(id order by n) filter(where n<=25),'[]'),count(*)>25
 into records,disclosed,has_more from numbered;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'safeguarding.inbox',
  jsonb_build_object('role',p_role,'rows',disclosed,'page',p_page));
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_list_safeguarding_leads(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 campus text;
 result jsonb;
 leads jsonb;
begin
 select campus_id into campus from public.academyos_counselling_caseload(school,p_actor,p_member) where student_id=p_student;
 if not found then
  raise exception using errcode='42501',message='Choose a student in your current caseload.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',member_id,'name',member_name) order by member_name,member_id),'[]'),
  coalesce(jsonb_agg(member_id order by member_name,member_id),'[]')
 into result,leads from public.academyos_safeguarding_leads(school,p_actor,campus);
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'safeguarding.recipients',
  jsonb_build_object('studentId',p_student,'rows',leads));
 return result;
end;
$$;

-- A lead's break-glass request discloses exactly one assigned escalation in the same transaction
-- that records who opened it and why. It grants no continuing permission or access to case notes.
create function public.academyos_read_safeguarding(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 escalation public.academyos_safeguarding_escalations;
 student_name text;
 sender_name text;
 recipient_name text;
begin
 if p_id is null or p_role is null or p_role not in ('Counsellor','Safeguarding Lead') then
  raise exception using errcode='22023',message='Choose a valid safeguarding escalation.';
 end if;
 school := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 if p_role='Safeguarding Lead' and (p_reason is null or length(btrim(p_reason)) not between 15 and 500) then
  raise exception using errcode='22023',message='Enter an access reason of 15 to 500 characters.';
 end if;
 select * into escalation from public.academyos_safeguarding_visible(school,p_actor,p_member,p_role,p_id);
 if not found then
  raise exception using errcode='42501',message='This escalation is outside your assigned access.';
 end if;
 select s->>'name' into student_name
 from jsonb_array_elements(school.configuration->'students') s where s->>'id'=escalation.student_id;
 select m->>'name' into sender_name
 from jsonb_array_elements(school.configuration->'members') m where m->>'id'=escalation.counsellor_member_id;
 select m->>'name' into recipient_name
 from jsonb_array_elements(school.configuration->'members') m where m->>'id'=escalation.lead_member_id;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,
  case when p_role='Counsellor' then 'safeguarding.detail' else 'safeguarding.break_glass' end,
  jsonb_strip_nulls(jsonb_build_object('escalationId',p_id,
   'reason',case when p_role='Safeguarding Lead' then btrim(p_reason) end)));
 return jsonb_build_object('id',escalation.id,'studentName',student_name,'counsellorName',sender_name,'leadName',recipient_name,
  'details',escalation.details,'urgency',escalation.urgency,'status',escalation.status,'createdAt',escalation.created_at);
end;
$$;

create function public.academyos_change_safeguarding(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_action text,p_id uuid,
 p_student text,p_lead text,p_urgency text,p_details text
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 campus text;
 recipient uuid;
 current_status text;
 target_status text;
begin
 if p_id is null or p_action is null or (
   (p_role='Counsellor' and p_action='escalate') or
   (p_role='Safeguarding Lead' and p_action in ('acknowledge','resolve'))
 ) is not true then
  raise exception using errcode='22023',message='Choose a valid safeguarding action.';
 end if;
 school := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,p_role);

 if p_action='escalate' then
  p_details := btrim(p_details);
  if p_urgency is null or p_urgency not in ('urgent','standard') or p_details is null or length(p_details) not between 1 and 3000 then
   raise exception using errcode='22023',message='Choose an urgency and enter the details needed for the escalation.';
  end if;
  select campus_id into campus from public.academyos_counselling_caseload(school,p_actor,p_member) where student_id=p_student;
  if not found then
   raise exception using errcode='42501',message='Choose a student in your current caseload.';
  end if;
  perform 1 from public.academyos_invitations where workspace_id=p_workspace and member_id=p_lead and status='accepted' for share;
  select actor_id into recipient from public.academyos_safeguarding_leads(school,p_actor,campus) where member_id=p_lead;
  if not found then
   raise exception using errcode='22023',message='Choose a designated safeguarding lead at the student’s campus.';
  end if;

  insert into public.academyos_safeguarding_escalations(
   id,workspace_id,student_id,campus_id,counsellor_actor_id,counsellor_member_id,lead_actor_id,lead_member_id,urgency,details)
  values(p_id,p_workspace,p_student,campus,p_actor,p_member,recipient,p_lead,p_urgency,p_details)
  on conflict(id) do nothing;
  if not found then
   if exists(select 1 from public.academyos_safeguarding_visible(school,p_actor,p_member,p_role,p_id) e
    where e.student_id=p_student and e.lead_actor_id=recipient and e.lead_member_id=p_lead
     and e.urgency=p_urgency and e.details=p_details) then return; end if;
   raise exception using errcode='40001',message='The escalation could not be sent. Reopen the form and try again.';
  end if;
 else
  select e.status into current_status from public.academyos_safeguarding_escalations e
  where e.id=p_id and exists(select 1 from public.academyos_safeguarding_visible(school,p_actor,p_member,p_role,p_id)) for update;
  if not found then
   raise exception using errcode='42501',message='This escalation is outside your assigned access.';
  end if;
  target_status := case p_action when 'acknowledge' then 'acknowledged' else 'resolved' end;
  if current_status=target_status then return; end if;
  if (p_action='acknowledge' and current_status<>'new') or (p_action='resolve' and current_status<>'acknowledged') then
   raise exception using errcode='40001',message='The escalation status changed. Refresh and try again.';
  end if;
  update public.academyos_safeguarding_escalations set status=target_status where id=p_id;
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'safeguarding.'||p_action,jsonb_build_array(p_id));
end;
$$;

revoke all on function
 public.academyos_safeguarding_visible(public.academyos_workspaces,uuid,text,text,uuid),
 public.academyos_safeguarding_leads(public.academyos_workspaces,uuid,text)
 from public,anon,authenticated,service_role;
revoke all on function
 public.academyos_list_safeguarding(uuid,integer,uuid,text,text,integer),
 public.academyos_list_safeguarding_leads(uuid,integer,uuid,text,text),
 public.academyos_read_safeguarding(uuid,integer,uuid,text,text,uuid,text),
 public.academyos_change_safeguarding(uuid,integer,uuid,text,text,text,uuid,text,text,text,text)
 from public,anon,authenticated;
grant execute on function
 public.academyos_list_safeguarding(uuid,integer,uuid,text,text,integer),
 public.academyos_list_safeguarding_leads(uuid,integer,uuid,text,text),
 public.academyos_read_safeguarding(uuid,integer,uuid,text,text,uuid,text),
 public.academyos_change_safeguarding(uuid,integer,uuid,text,text,text,uuid,text,text,text,text)
 to service_role;
