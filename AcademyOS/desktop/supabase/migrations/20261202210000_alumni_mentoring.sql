begin;

-- Enforce the request-to-mentor campus boundary even for writes outside the application.
create unique index academyos_alumni_people_campus_identity
  on public.academyos_alumni_people(workspace_id,campus_id,id);

create table public.academyos_alumni_mentoring_requests (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(campus_id) between 1 and 64),
  requester text not null check (length(btrim(requester)) between 1 and 120 and requester !~ '[[:cntrl:]]'),
  topic text not null check (length(btrim(topic)) between 1 and 160 and topic !~ '[[:cntrl:]]'),
  details text not null default '' check (length(details)<=1000),
  status text not null default 'requested' check (status in ('requested','matched','in_progress','completed','cancelled')),
  mentor_id uuid,
  revision integer not null default 1 check (revision>0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid not null,
  foreign key (workspace_id,campus_id,mentor_id) references public.academyos_alumni_people(workspace_id,campus_id,id),
  check (
    (status='requested' and mentor_id is null) or
    (status in ('matched','in_progress','completed') and mentor_id is not null) or
    status='cancelled'
  )
);

create index academyos_alumni_mentoring_recent
  on public.academyos_alumni_mentoring_requests(workspace_id,campus_id,updated_at desc,id);
create index academyos_alumni_mentoring_status
  on public.academyos_alumni_mentoring_requests(workspace_id,campus_id,status,updated_at desc,id);
create index academyos_alumni_mentoring_mentor
  on public.academyos_alumni_mentoring_requests(workspace_id,campus_id,mentor_id) where mentor_id is not null;

alter table public.academyos_alumni_mentoring_requests enable row level security;
revoke all on public.academyos_alumni_mentoring_requests from public,anon,authenticated,service_role;

create function public.academyos_read_alumni_mentoring(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_status text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  request_list jsonb;
  has_more boolean;
  counts jsonb;
begin
  perform public.academyos_require_alumni_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_status is null or p_status not in ('all','requested','matched','in_progress','completed','cancelled')
    or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid status and page.';
  end if;

  with page as (
    select r.id,r.requester,r.topic,r.details,r.status,r.revision,r.updated_at as "updatedAt",
      case when a.id is not null then jsonb_build_object('id',a.id,'name',a.name,'batch',a.batch,
        'occupation',a.occupation,'archived',a.archived_at is not null) end as mentor
    from public.academyos_alumni_mentoring_requests r
    left join public.academyos_alumni_people a
      on (a.workspace_id,a.campus_id,a.id)=(r.workspace_id,r.campus_id,r.mentor_id)
    where r.workspace_id=p_workspace and r.campus_id=p_campus and (p_status='all' or r.status=p_status)
    order by r.updated_at desc,r.id limit 25 offset p_page*24
  ), ranked as (
    select page.*,row_number() over(order by "updatedAt" desc,id) as position from page
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)-'position' order by position) filter(where position<=24),'[]'),count(*)>24
  into request_list,has_more from ranked;

  select jsonb_build_object(
    'waiting',count(*) filter(where status='requested'),
    'active',count(*) filter(where status in ('matched','in_progress'))
  ) into counts from public.academyos_alumni_mentoring_requests
    where workspace_id=p_workspace and campus_id=p_campus;

  return jsonb_build_object('requests',request_list,'counts',counts,'hasMore',has_more);
end;
$$;

create function public.academyos_find_alumni_mentors(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare result jsonb;
begin
  perform public.academyos_require_alumni_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid search and page.';
  end if;
  with page as (
    select id,name,batch,occupation from public.academyos_alumni_people
    where workspace_id=p_workspace and campus_id=p_campus and archived_at is null
      and (p_query='' or strpos(lower(name),lower(p_query))>0 or batch::text=p_query
        or strpos(lower(occupation),lower(p_query))>0)
    order by lower(name),id limit 13 offset p_page*12
  ), ranked as (
    select page.*,row_number() over(order by lower(name),id) as position from page
  )
  select jsonb_build_object('mentors',
    coalesce(jsonb_agg(to_jsonb(ranked)-'position' order by position) filter(where position<=12),'[]'),
    'hasMore',count(*)>12)
  into result from ranked;
  return result;
end;
$$;

create function public.academyos_save_alumni_mentoring(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_requester text,p_topic text,p_details text,p_status text,p_mentor uuid
) returns void language plpgsql security definer set search_path=''
as $$
declare request public.academyos_alumni_mentoring_requests;
begin
  perform public.academyos_require_alumni_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_requester is null or p_topic is null or p_details is null
    or length(btrim(p_requester)) not between 1 and 120 or length(btrim(p_topic)) not between 1 and 160
    or p_requester ~ '[[:cntrl:]]' or p_topic ~ '[[:cntrl:]]' or length(p_details)>1000
    or p_status is null or p_status not in ('requested','matched','in_progress','completed','cancelled')
    or (p_status='requested' and p_mentor is not null)
    or (p_status in ('matched','in_progress','completed') and p_mentor is null) then
    raise exception using errcode='22023',message='Check the mentoring details and select a mentor for this status.';
  end if;

  select * into request from public.academyos_alumni_mentoring_requests
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if found and request.revision=p_expected+1 and request.updated_by=p_actor
    and request.requester=btrim(p_requester) and request.topic=btrim(p_topic)
    and request.details=p_details and request.status=p_status and request.mentor_id is not distinct from p_mentor then
    return;
  end if;
  if (request.id is null and p_expected<>0) or (request.id is not null and request.revision<>p_expected) then
    raise exception using errcode='40001',message='This mentoring request changed. Refresh and try again.';
  end if;

  if p_mentor is not null then
    -- Serialize selection with archiving and keep recorded matches visible in history.
    perform 1 from public.academyos_alumni_people a
      where a.id=p_mentor and a.workspace_id=p_workspace and a.campus_id=p_campus
        and (a.archived_at is null or (request.mentor_id=p_mentor and p_status in ('completed','cancelled')))
      for share;
    if not found then
      raise exception using errcode='22023',message='Choose an active alumnus from this campus.';
    end if;
  end if;

  if p_expected=0 then
    insert into public.academyos_alumni_mentoring_requests(
      id,workspace_id,campus_id,requester,topic,details,status,mentor_id,updated_by
    ) values(p_id,p_workspace,p_campus,btrim(p_requester),btrim(p_topic),p_details,p_status,p_mentor,p_actor)
    on conflict(id) do nothing;
    if not found then
      raise exception using errcode='40001',message='This mentoring request changed. Refresh and try again.';
    end if;
  else
    update public.academyos_alumni_mentoring_requests set
      requester=btrim(p_requester),topic=btrim(p_topic),details=p_details,status=p_status,mentor_id=p_mentor,
      updated_by=p_actor,updated_at=clock_timestamp(),revision=revision+1
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus;
  end if;
end;
$$;

revoke all on function public.academyos_read_alumni_mentoring(uuid,integer,uuid,text,text,text,integer),
  public.academyos_find_alumni_mentors(uuid,integer,uuid,text,text,text,integer),
  public.academyos_save_alumni_mentoring(uuid,integer,uuid,text,text,uuid,integer,text,text,text,text,uuid)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_alumni_mentoring(uuid,integer,uuid,text,text,text,integer),
  public.academyos_find_alumni_mentors(uuid,integer,uuid,text,text,text,integer),
  public.academyos_save_alumni_mentoring(uuid,integer,uuid,text,text,uuid,integer,text,text,text,text,uuid)
to service_role;

notify pgrst,'reload schema';
commit;
