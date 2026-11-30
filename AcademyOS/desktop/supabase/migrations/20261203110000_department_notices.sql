begin;

alter table public.academyos_family_notices drop constraint family_notice_audience;
alter table public.academyos_family_notices add constraint family_notice_audience check (
 (audience_kind='school' and audience_key is null)
 or (audience_kind in ('campus','grade','section','group','department') and audience_key is not null
  and length(btrim(audience_key)) between 1 and 64 and audience_key !~ '[[:cntrl:]]')
);

-- Freeze recipients and their displayed identity at publication. Revocation and reassignment
-- affect access, while previously recorded responses remain in the Director archive.
create table public.academyos_department_notice_recipients (
 notice_id uuid not null references public.academyos_family_notices(id) on delete cascade,
 member_id text not null,
 user_id uuid not null,
 recipient_name text not null,
 recipient_email text not null,
 read_at timestamptz,
 acknowledged_at timestamptz check (acknowledged_at is null or (read_at is not null and acknowledged_at>=read_at)),
 primary key (notice_id,member_id)
);
create index academyos_department_notice_reader on public.academyos_department_notice_recipients(user_id,member_id,notice_id);
alter table public.academyos_department_notice_recipients enable row level security;
revoke all on public.academyos_department_notice_recipients from public,anon,authenticated,service_role;

create function public.academyos_department_notice_staff(
 p_workspace uuid,p_config jsonb,p_department text,p_member text default null
) returns table(member_id text,user_id uuid,recipient_name text,recipient_email text)
language sql stable security invoker set search_path=''
as $$
 select m->>'id',identity.user_id,coalesce(nullif(btrim(m->>'name'),''),m->>'email'),lower(m->>'email')
 from jsonb_array_elements(p_config->'members') m
 join public.academyos_workspaces w on w.id=p_workspace
 left join public.academyos_invitations i on i.workspace_id=w.id
  and i.member_id=m->>'id' and i.email=lower(m->>'email') and i.status='accepted'
 cross join lateral (select coalesce(i.user_id,w.owner_id) as user_id) identity
 where m->>'departmentId'=p_department and m->>'status'='Active'
  and (p_member is null or m->>'id'=p_member)
  and ((i.user_id is not null and m->>'role'<>'School Admin') or exists(
   select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]')) assignment
   where assignment->>'memberId'=m->>'id' and assignment->>'userId'=identity.user_id::text
    and jsonb_array_length(assignment->'roles')>0
  ));
$$;

create function public.academyos_publish_department_notice(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,
 p_title text,p_body text,p_department text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 title_clean text:=btrim(p_title,E' \t\n\r');
 body_clean text:=btrim(p_body,E' \t\n\r');
 department_name text;
begin
 if p_id is null or title_clean is null or length(title_clean) not between 3 and 120 or title_clean ~ '[[:cntrl:]]'
  or body_clean is null or length(body_clean) not between 1 and 2000
  or translate(body_clean,E'\t\n\r','') ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter a notice title and message.';
 end if;

 select d->>'name' into department_name
 from jsonb_array_elements(coalesce(config->'departments','[]')) d where d->>'id'=p_department;
 if department_name is null then
  raise exception using errcode='22023',message='Choose a department from this school.';
 end if;

 insert into public.academyos_family_notices(id,workspace_id,title,body,published_by,audience_kind,audience_key,audience_label)
 values(p_id,p_workspace,title_clean,body_clean,p_actor,'department',p_department,'Department: '||department_name)
 on conflict(id) do nothing;
 if not found then
  if exists(select 1 from public.academyos_family_notices n
   where n.id=p_id and n.workspace_id=p_workspace and n.published_by=p_actor and n.withdrawn_at is null
    and n.title=title_clean and n.body=body_clean and n.audience_kind='department' and n.audience_key=p_department
  ) then return; end if;
  raise exception using errcode='40001',message='The notice could not be published. Start a new notice.';
 end if;

 insert into public.academyos_department_notice_recipients(notice_id,member_id,user_id,recipient_name,recipient_email)
 select p_id,member_id,user_id,recipient_name,recipient_email
 from public.academyos_department_notice_staff(p_workspace,config,p_department);
 if not found then
  raise exception using errcode='22023',message='This department has no active staff who can receive notices.';
 end if;
end;
$$;

create function public.academyos_department_notice_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text
) returns text language plpgsql security invoker set search_path=''
as $$
declare config jsonb; department text;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
 end if;
 select d->>'id' into department
 from jsonb_array_elements(config->'members') m
 join jsonb_array_elements(coalesce(config->'departments','[]')) d on d->>'id'=m->>'departmentId'
 where m->>'id'=p_member and m->>'status'='Active';
 if department is null then return null; end if;

 perform 1 from public.academyos_invitations i
 where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member and i.status='accepted'
 for share;
 if not exists(select 1 from public.academyos_department_notice_staff(p_workspace,config,department,p_member) s
  where s.user_id=p_actor) then
  raise exception using errcode='42501',message='An active department assignment is required.';
 end if;
 return department;
end;
$$;

create function public.academyos_read_department_notices(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare department text:=public.academyos_department_notice_scope(p_workspace,p_revision,p_actor,p_member);
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid notice page.';
 end if;
 return (
  with page as materialized (
   select n.id,n.title,n.body,n.published_at,n.audience_label,r.read_at,r.acknowledged_at
   from public.academyos_family_notices n
   join public.academyos_department_notice_recipients r on r.notice_id=n.id
    and r.user_id=p_actor and r.member_id=p_member
   where n.workspace_id=p_workspace and n.audience_kind='department'
    and n.audience_key=department and n.withdrawn_at is null
   order by n.published_at desc,n.id desc limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'hasMore',(select count(*)>20 from page),
   'notices',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'body',p.body,'publishedAt',p.published_at,
     'audienceLabel',p.audience_label,'readAt',p.read_at,'acknowledgedAt',p.acknowledged_at) order by p.published_at desc,p.id desc)
    from (select * from page order by published_at desc,id desc limit 20) p
   ),'[]')
  )
 );
end;
$$;

create function public.academyos_record_department_notice_receipt(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_action text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 department text:=public.academyos_department_notice_scope(p_workspace,p_revision,p_actor,p_member);
 receipt public.academyos_department_notice_recipients;
 recorded_at timestamptz;
begin
 if p_action is null or p_action not in ('read','acknowledge') then
  raise exception using errcode='22023',message='Choose a valid notice response.';
 end if;
 perform 1 from public.academyos_family_notices n
 where n.id=p_id and n.workspace_id=p_workspace and n.audience_kind='department'
  and n.audience_key=department and n.withdrawn_at is null
 for share;
 if not found then
  raise exception using errcode='42501',message='This department notice is unavailable.';
 end if;

 recorded_at:=clock_timestamp();
 update public.academyos_department_notice_recipients r
 set read_at=coalesce(r.read_at,recorded_at),
  acknowledged_at=case when p_action='acknowledge' then
   coalesce(r.acknowledged_at,greatest(r.read_at,recorded_at)) else r.acknowledged_at end
 where r.notice_id=p_id and r.user_id=p_actor and r.member_id=p_member
 returning * into receipt;
 if not found then
  raise exception using errcode='42501',message='This department notice is unavailable.';
 end if;
 return jsonb_build_object('readAt',receipt.read_at,'acknowledgedAt',receipt.acknowledged_at);
end;
$$;

create or replace function public.academyos_read_family_notice_archive(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_query text,p_status text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 query text:=lower(btrim(p_query));
begin
 if query is null or length(query)>120 or query ~ '[[:cntrl:]]'
  or p_status is null or p_status not in ('all','published','withdrawn')
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid notice search and page.';
 end if;

 return (
  with page as materialized (
   select n.id,n.title,n.body,n.published_at,n.withdrawn_at,n.audience_kind,n.audience_label
   from public.academyos_family_notices n
   where n.workspace_id=p_workspace
    and (p_status='all' or (n.withdrawn_at is null)=(p_status='published'))
    and (query='' or strpos(lower(n.title),query)>0 or strpos(lower(n.body),query)>0)
   order by n.published_at desc,n.id desc limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'hasMore',(select count(*)>20 from page),
   'notices',coalesce((
    select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'body',p.body,
     'publishedAt',p.published_at,'withdrawnAt',p.withdrawn_at,'audienceLabel',p.audience_label,
     'readCount',totals.read_count,'acknowledgedCount',totals.acknowledged_count
    ) order by p.published_at desc,p.id desc)
    from (select * from page order by published_at desc,id desc limit 20) p
    cross join lateral (
     select count(*) as read_count,count(r.acknowledged_at) as acknowledged_count
     from (
      select f.acknowledged_at
      from public.academyos_family_notice_receipts f
      join public.academyos_family_links l on l.id=f.link_id and l.workspace_id=p_workspace
      where f.notice_id=p.id and p.audience_kind<>'department'
      union all
      select s.acknowledged_at
      from public.academyos_department_notice_recipients s
      where s.notice_id=p.id and p.audience_kind='department' and s.read_at is not null
     ) r
    ) totals
   ),'[]'),
   'audiences',coalesce((
    select jsonb_agg(to_jsonb(a) order by a.kind,lower(a.label),a.key)
    from (
    select * from public.academyos_family_notice_audiences(p_workspace,config)
    union all
    select 'department',d->>'id',d->>'name'
    from jsonb_array_elements(coalesce(config->'departments','[]')) d
   ) a
   ),'[]')
  )
 );
end;
$$;

create or replace function public.academyos_read_family_notice_receipts(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_notice uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_family_notice_scope(p_workspace,p_revision,p_actor,p_member);
 notice_kind text;
 result jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid receipts page.';
 end if;
 select audience_kind into notice_kind from public.academyos_family_notices
 where id=p_notice and workspace_id=p_workspace;
 if not found then
  raise exception using errcode='42501',message='Choose a notice from this school.';
 end if;

 with receipts as materialized (
  select r.link_id::text as recipient_id,r.read_at,r.acknowledged_at,link.email,link.role,link.student_id,null::text as staff_name
  from public.academyos_family_notice_receipts r
  join public.academyos_family_links link on link.id=r.link_id and link.workspace_id=p_workspace
  where r.notice_id=p_notice and notice_kind<>'department'
  union all
  select r.member_id,r.read_at,r.acknowledged_at,r.recipient_email,'staff',null,r.recipient_name
  from public.academyos_department_notice_recipients r
  where r.notice_id=p_notice and notice_kind='department' and r.read_at is not null
 ), page as (
  select * from receipts order by read_at desc,recipient_id limit 25 offset p_page*24
 ), ranked as (
  select page.*,row_number() over(order by read_at desc,recipient_id) as position from page
 )
 select jsonb_build_object(
  'readCount',(select count(*) from receipts),
  'acknowledgedCount',(select count(*) from receipts where acknowledged_at is not null),
  'receipts',coalesce((
   select jsonb_agg(jsonb_build_object(
    'email',r.email,'role',r.role,'readAt',r.read_at,'acknowledgedAt',r.acknowledged_at
   ) || case when r.role='staff' then jsonb_build_object('memberId',r.recipient_id,'staffName',r.staff_name)
    else jsonb_build_object(
     'linkId',r.recipient_id,
     'studentName',(select s->>'name' from jsonb_array_elements(config->'students') s where s->>'id'=r.student_id limit 1)
    ) end order by r.position)
   from ranked r where r.position<=24
  ),'[]'),
  'hasMore',(select count(*)>24 from ranked)
 ) into result;
 return result;
end;
$$;

revoke all on function public.academyos_department_notice_staff(uuid,jsonb,text,text),
 public.academyos_department_notice_scope(uuid,integer,uuid,text),
 public.academyos_publish_department_notice(uuid,integer,uuid,text,uuid,text,text,text),
 public.academyos_read_department_notices(uuid,integer,uuid,text,integer),
 public.academyos_record_department_notice_receipt(uuid,integer,uuid,text,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_publish_department_notice(uuid,integer,uuid,text,uuid,text,text,text),
 public.academyos_read_department_notices(uuid,integer,uuid,text,integer),
 public.academyos_record_department_notice_receipt(uuid,integer,uuid,text,uuid,text)
 to service_role;

notify pgrst,'reload schema';
commit;
