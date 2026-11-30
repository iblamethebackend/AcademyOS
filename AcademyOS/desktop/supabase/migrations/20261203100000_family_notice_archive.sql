begin;

create index academyos_family_notice_archive_order
 on public.academyos_family_notices(workspace_id,published_at desc,id desc);

create function public.academyos_family_notice_archive(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 query text:=lower(btrim(p_query));
 result jsonb;
begin
 if query is null or length(query)>120 or query ~ '[[:cntrl:]]'
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid notice search and page.';
 end if;

 with family_access as (
  select l.id as link_id,l.workspace_id,l.student_id
  from public.academyos_family_links l
  join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
  where l.id=p_link and l.user_id=p_user and l.email=p_email
   and l.accepted_at is not null and l.revoked_at is null
   and (w.configuration->'students') @> jsonb_build_array(jsonb_build_object('id',l.student_id))
 ), page as materialized (
  select n.id,n.title,n.body,n.published_at,a.link_id
  from family_access a join public.academyos_family_notices n on n.workspace_id=a.workspace_id
  where n.withdrawn_at is null
   and (n.audience_kind='school' or exists(
    select 1 from public.academyos_family_notice_recipients r
    where r.notice_id=n.id and r.student_id=a.student_id
   ))
   and (query='' or strpos(lower(n.title),query)>0 or strpos(lower(n.body),query)>0)
  order by n.published_at desc,n.id desc limit 21 offset p_page*20
 )
 select jsonb_build_object(
  'hasMore',(select count(*)>20 from page),
  'notices',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'body',p.body,'publishedAt',p.published_at,
    'readAt',r.read_at,'acknowledgedAt',r.acknowledged_at) order by p.published_at desc,p.id desc)
   from (select * from page order by published_at desc,id desc limit 20) p
   left join public.academyos_family_notice_receipts r on r.notice_id=p.id and r.link_id=p.link_id
  ),'[]')
 ) into result from family_access;

 return result;
end;
$$;

create function public.academyos_read_family_notice_archive(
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
   select n.id,n.title,n.body,n.published_at,n.withdrawn_at,n.audience_label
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
     from public.academyos_family_notice_receipts r
     join public.academyos_family_links l on l.id=r.link_id and l.workspace_id=p_workspace
     where r.notice_id=p.id
    ) totals
   ),'[]'),
   'audiences',coalesce((
    select jsonb_agg(to_jsonb(a) order by a.kind,lower(a.label),a.key)
    from public.academyos_family_notice_audiences(p_workspace,config) a
   ),'[]')
  )
 );
end;
$$;

revoke all on function public.academyos_family_notice_archive(uuid,uuid,text,integer,text,integer),
 public.academyos_read_family_notice_archive(uuid,integer,uuid,text,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_family_notice_archive(uuid,uuid,text,integer,text,integer),
 public.academyos_read_family_notice_archive(uuid,integer,uuid,text,text,text,integer)
 to service_role;

notify pgrst,'reload schema';
commit;
