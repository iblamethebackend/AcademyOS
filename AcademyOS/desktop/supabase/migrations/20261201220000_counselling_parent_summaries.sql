create table public.academyos_counselling_parent_summaries (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null,
 author_id uuid not null,
 author_member_id text not null,
 title text not null check(length(title) between 1 and 120),
 body text not null check(length(body) between 1 and 3000),
 published_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz
);

create table public.academyos_counselling_summary_recipients (
 summary_id uuid not null references public.academyos_counselling_parent_summaries(id) on delete cascade,
 link_id uuid not null references public.academyos_family_links(id) on delete cascade,
 actor_id uuid not null,
 primary key(summary_id,link_id)
);
create index on public.academyos_counselling_parent_summaries(workspace_id,author_id,author_member_id,published_at desc,id);
create index on public.academyos_counselling_summary_recipients(link_id,actor_id,summary_id);

alter table public.academyos_counselling_parent_summaries enable row level security;
alter table public.academyos_counselling_summary_recipients enable row level security;
revoke all on public.academyos_counselling_parent_summaries,public.academyos_counselling_summary_recipients
 from public,anon,authenticated,service_role;

create function public.academyos_list_counselling_summary_recipients(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 choices jsonb;
 disclosed jsonb;
begin
 if not exists(select 1 from public.academyos_counselling_caseload(school,p_actor,p_member) where student_id=p_student) then
  raise exception using errcode='42501',message='Choose a student in your current caseload.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'email',l.email) order by l.email,l.id),'[]'),
  coalesce(jsonb_agg(l.id order by l.email,l.id),'[]')
 into choices,disclosed
 from public.academyos_family_links l
 where l.workspace_id=p_workspace and l.student_id=p_student and l.role='guardian' and l.user_id is not null
  and l.accepted_at is not null and l.revoked_at is null
  and school.configuration#>'{brand,parentPortal}'='true'::jsonb;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'parent_summary.recipients',
  jsonb_build_object('studentId',p_student,'links',disclosed));
 return choices;
end;
$$;

create function public.academyos_read_staff_parent_summaries(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 result jsonb;
 disclosed jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 or (p_id is not null and p_page<>0) then
  raise exception using errcode='22023',message='Choose a valid parent summary view.';
 end if;

 if p_id is not null then
  select jsonb_build_object('id',s.id,'title',s.title,'body',s.body,'studentName',c.student_name,
   'publishedAt',s.published_at,'withdrawn',s.withdrawn_at is not null,
   'recipients',coalesce((
    select jsonb_agg(jsonb_build_object('email',l.email,'active',l.revoked_at is null and l.accepted_at is not null
     and l.user_id is not distinct from r.actor_id and l.role='guardian'
     and coalesce(school.configuration#>'{brand,parentPortal}'='true'::jsonb,false)) order by l.email,l.id)
    from public.academyos_counselling_summary_recipients r
    join public.academyos_family_links l on l.id=r.link_id and l.workspace_id=s.workspace_id and l.student_id=s.student_id
    where r.summary_id=s.id and l.user_id=r.actor_id
   ),'[]'))
  into result
  from public.academyos_counselling_parent_summaries s
  join public.academyos_counselling_caseload(school,p_actor,p_member) c using(student_id)
  where s.id=p_id and s.workspace_id=p_workspace and s.author_id=p_actor and s.author_member_id=p_member;
  if not found then
   raise exception using errcode='42501',message='This summary is outside your assigned access.';
  end if;
  perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'parent_summary.staff_detail',jsonb_build_array(p_id));
  return result;
 end if;

 with selected as (
  select s.id,s.title,c.student_name,s.published_at,s.withdrawn_at
  from public.academyos_counselling_parent_summaries s
  join public.academyos_counselling_caseload(school,p_actor,p_member) c using(student_id)
  where s.workspace_id=p_workspace and s.author_id=p_actor and s.author_member_id=p_member
  order by s.published_at desc,s.id
  limit 26 offset p_page::bigint*25
 ), numbered as (
  select *,row_number() over(order by published_at desc,id) as n from selected
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'studentName',student_name,
   'publishedAt',published_at,'withdrawn',withdrawn_at is not null) order by n) filter(where n<=25),'[]'),'hasMore',count(*)>25),
   coalesce(jsonb_agg(id order by n) filter(where n<=25),'[]')
 into result,disclosed from numbered;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'parent_summary.staff_list',
  jsonb_build_object('page',p_page,'rows',disclosed));
 return result;
end;
$$;

create function public.academyos_read_guardian_parent_summaries(
 p_link uuid,p_actor uuid,p_email text,p_id uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 scope record;
 result jsonb;
 disclosed jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 or (p_id is not null and p_page<>0) then
  raise exception using errcode='22023',message='Choose a valid parent summary view.';
 end if;
 -- Uses the same accepted, unrevoked, portal-enabled guardian link check as health profiles.
 select * into scope from public.academyos_health_profile_guardian_scope(p_link,p_actor,p_email);
 if not found then
  raise exception using errcode='42501',message='An active guardian portal link is required.';
 end if;

 if p_id is not null then
  select jsonb_build_object('id',s.id,'title',s.title,'body',s.body,'publishedAt',s.published_at)
  into result
  from public.academyos_counselling_summary_recipients r
  join public.academyos_counselling_parent_summaries s on s.id=r.summary_id
  where r.link_id=p_link and r.actor_id=p_actor and s.workspace_id=scope.workspace and s.student_id=scope.child
   and s.withdrawn_at is null and s.id=p_id for share of s;
  if not found then
   raise exception using errcode='42501',message='This summary is unavailable for this guardian link.';
  end if;
  perform public.academyos_counselling_log(scope.workspace,p_actor,p_link::text,'parent_summary.guardian_detail',jsonb_build_array(p_id));
  return result;
 end if;

 with selected as (
  select s.id,s.title,s.published_at
  from public.academyos_counselling_summary_recipients r
  join public.academyos_counselling_parent_summaries s on s.id=r.summary_id
  where r.link_id=p_link and r.actor_id=p_actor and s.workspace_id=scope.workspace and s.student_id=scope.child
   and s.withdrawn_at is null
  order by s.published_at desc,s.id
  limit 26 offset p_page::bigint*25
 ), numbered as (
  select *,row_number() over(order by published_at desc,id) as n from selected
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'publishedAt',published_at)
   order by n) filter(where n<=25),'[]'),'hasMore',count(*)>25),
   coalesce(jsonb_agg(id order by n) filter(where n<=25),'[]')
 into result,disclosed from numbered;
 perform public.academyos_counselling_log(scope.workspace,p_actor,p_link::text,'parent_summary.guardian_list',
  jsonb_build_object('page',p_page,'rows',disclosed));
 return result;
end;
$$;

create function public.academyos_change_parent_summary(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,
 p_student text,p_title text,p_body text,p_links uuid[]
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 requested uuid[];
 bound_links uuid[];
 bound_actors uuid[];
begin
 if p_id is null or p_action is null or p_action not in ('share','withdraw') then
  raise exception using errcode='22023',message='Choose a valid summary action.';
 end if;
 if p_action='withdraw' then
  update public.academyos_counselling_parent_summaries s set withdrawn_at=coalesce(s.withdrawn_at,clock_timestamp())
  where s.id=p_id and s.workspace_id=p_workspace and s.author_id=p_actor and s.author_member_id=p_member
   and exists(select 1 from public.academyos_counselling_caseload(school,p_actor,p_member) c where c.student_id=s.student_id);
  if not found then
   raise exception using errcode='42501',message='This summary is outside your assigned access.';
  end if;
 else
  p_title := btrim(p_title);
  p_body := btrim(p_body);
  if p_title is null or length(p_title) not between 1 and 120 or p_body is null or length(p_body) not between 1 and 3000
   or p_links is null or cardinality(p_links) not between 1 and 20 or array_position(p_links,null) is not null then
   raise exception using errcode='22023',message='Enter a title, a summary, and at least one linked parent.';
  end if;
  if not exists(select 1 from public.academyos_counselling_caseload(school,p_actor,p_member) where student_id=p_student) then
   raise exception using errcode='42501',message='Choose a student in your current caseload.';
  end if;
  if school.configuration#>'{brand,parentPortal}' is distinct from 'true'::jsonb then
   raise exception using errcode='40001',message='The parent portal is currently disabled.';
  end if;

  requested := array(select distinct id from unnest(p_links) id order by id);
  select array_agg(l.id order by l.id),array_agg(l.user_id order by l.id) into bound_links,bound_actors
  from (
   select id,user_id from public.academyos_family_links
   where id=any(requested) and workspace_id=p_workspace and student_id=p_student and role='guardian'
    and user_id is not null and accepted_at is not null and revoked_at is null
   order by id for share
  ) l;
  if bound_links is distinct from requested then
   raise exception using errcode='40001',message='A selected parent link changed. Reload the form and choose the recipients again.';
  end if;

  insert into public.academyos_counselling_parent_summaries(id,workspace_id,student_id,author_id,author_member_id,title,body)
  values(p_id,p_workspace,p_student,p_actor,p_member,p_title,p_body)
  on conflict(id) do nothing;
  if not found then
   if exists(
    select 1 from public.academyos_counselling_parent_summaries s
    where s.id=p_id and s.workspace_id=p_workspace and s.student_id=p_student and s.author_id=p_actor
     and s.author_member_id=p_member and s.title=p_title and s.body=p_body and s.withdrawn_at is null
     and (select array_agg(r.link_id order by r.link_id) from public.academyos_counselling_summary_recipients r where r.summary_id=s.id)=bound_links
     and (select array_agg(r.actor_id order by r.link_id) from public.academyos_counselling_summary_recipients r where r.summary_id=s.id)=bound_actors
   ) then return; end if;
   raise exception using errcode='40001',message='This summary could not be shared. Reopen the form and try again.';
  end if;
  insert into public.academyos_counselling_summary_recipients(summary_id,link_id,actor_id)
  select p_id,r.link_id,r.actor_id from unnest(bound_links,bound_actors) r(link_id,actor_id);
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'parent_summary.'||p_action,
  jsonb_strip_nulls(jsonb_build_object('summaryId',p_id,'links',bound_links)));
end;
$$;

revoke all on function
 public.academyos_list_counselling_summary_recipients(uuid,integer,uuid,text,text),
 public.academyos_read_staff_parent_summaries(uuid,integer,uuid,text,uuid,integer),
 public.academyos_read_guardian_parent_summaries(uuid,uuid,text,uuid,integer),
 public.academyos_change_parent_summary(uuid,integer,uuid,text,text,uuid,text,text,text,uuid[])
 from public,anon,authenticated;
grant execute on function
 public.academyos_list_counselling_summary_recipients(uuid,integer,uuid,text,text),
 public.academyos_read_staff_parent_summaries(uuid,integer,uuid,text,uuid,integer),
 public.academyos_read_guardian_parent_summaries(uuid,uuid,text,uuid,integer),
 public.academyos_change_parent_summary(uuid,integer,uuid,text,text,uuid,text,text,text,uuid[])
 to service_role;
