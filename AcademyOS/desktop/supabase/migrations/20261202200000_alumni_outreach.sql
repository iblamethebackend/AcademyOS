begin;

create table public.academyos_alumni_people (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(campus_id) between 1 and 64),
  name text not null check (length(name) between 1 and 100),
  batch integer not null check (batch between 1900 and 2100),
  email text not null check (length(email)<=254 and (email='' or email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')),
  phone text not null check (phone='' or phone ~ '^[+0-9() .-]{5,32}$'),
  occupation text not null check (length(occupation)<=120),
  organisation text not null check (length(organisation)<=160),
  city text not null check (length(city)<=100),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);
create unique index academyos_alumni_people_email
  on public.academyos_alumni_people(workspace_id,campus_id,lower(email))
  where archived_at is null and email<>'';
create index academyos_alumni_people_directory
  on public.academyos_alumni_people(workspace_id,campus_id,lower(name),id)
  where archived_at is null;

create table public.academyos_alumni_events (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(campus_id) between 1 and 64),
  title text not null check (length(title) between 1 and 160),
  starts_at timestamptz not null check (isfinite(starts_at)),
  ends_at timestamptz not null check (isfinite(ends_at) and ends_at>starts_at),
  venue text not null check (length(venue) between 1 and 200),
  description text not null check (length(description)<=1000),
  status text not null check (status in ('scheduled','completed','cancelled')),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
create index academyos_alumni_events_schedule
  on public.academyos_alumni_events(workspace_id,campus_id,starts_at,id);

alter table public.academyos_alumni_people enable row level security;
alter table public.academyos_alumni_events enable row level security;
revoke all on public.academyos_alumni_people,public.academyos_alumni_events from public,anon,authenticated,service_role;

create function public.academyos_alumni_campuses(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  linked boolean;
begin
  select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  if not found then
    raise exception using errcode='40001',message='School assignments changed. Refresh Alumni & Outreach and try again.';
  end if;

  select m into member from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active';
  if member is null or p_actor is null then
    raise exception using errcode='42501',message='An active Alumni & Outreach assignment is required.';
  end if;

  perform 1 from public.academyos_invitations i
  where i.workspace_id=p_workspace and i.member_id=p_member
    and i.user_id=p_actor and i.email=lower(member->>'email') and i.status='accepted' for share;
  linked:=found;

  if not coalesce((linked and member->>'role'='Alumni & Outreach') or (
    (linked or school.owner_id=p_actor) and exists (
      select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
      where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Alumni & Outreach'
    )
  ),false) then
    raise exception using errcode='42501',message='An active Alumni & Outreach assignment is required.';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member))
  );
end;
$$;

create function public.academyos_require_alumni_campus(p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  if not exists(select 1 from jsonb_array_elements(public.academyos_alumni_campuses(p_workspace,p_revision,p_actor,p_member)) c
    where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
end;
$$;

create function public.academyos_read_alumni(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_view text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  campuses jsonb:=public.academyos_alumni_campuses(p_workspace,p_revision,p_actor,p_member);
  campus text:=coalesce(p_campus,campuses->0->>'id');
  people jsonb:='[]';
  events jsonb:='[]';
  upcoming jsonb;
  person_count bigint;
  upcoming_count bigint;
  has_more boolean;
begin
  if p_view is null or p_view not in ('directory','events') or p_query is null or length(p_query)>100
    or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid register and page.';
  end if;
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;

  select count(*) into person_count from public.academyos_alumni_people
    where workspace_id=p_workspace and campus_id=campus and archived_at is null;
  with scheduled as materialized (
    select id,title,starts_at as "startsAt",ends_at as "endsAt",venue,description,status,revision
    from public.academyos_alumni_events
    where workspace_id=p_workspace and campus_id=campus and status='scheduled' and starts_at>=statement_timestamp()
  )
  select (select count(*) from scheduled),coalesce(jsonb_agg(to_jsonb(e) order by e."startsAt",e.id),'[]')
  into upcoming_count,upcoming
  from (select * from scheduled order by "startsAt",id limit 5) e;

  if p_view='directory' then
    select coalesce(jsonb_agg(to_jsonb(r)-'position' order by position) filter(where position<=24),'[]'),count(*)>24
    into people,has_more from (
      select page.*,row_number() over(order by lower(name),id) as position from (
        select id,name,batch,email,phone,occupation,organisation,city,revision
        from public.academyos_alumni_people
        where workspace_id=p_workspace and campus_id=campus and archived_at is null
          and (p_query='' or strpos(lower(name),lower(p_query))>0 or batch::text=p_query)
        order by lower(name),id limit 25 offset p_page*24
      ) page
    ) r;
  else
    select coalesce(jsonb_agg(to_jsonb(r)-'position' order by position) filter(where position<=24),'[]'),count(*)>24
    into events,has_more from (
      select page.*,row_number() over(order by "startsAt" desc,id) as position from (
        select id,title,starts_at as "startsAt",ends_at as "endsAt",venue,description,status,revision
        from public.academyos_alumni_events
        where workspace_id=p_workspace and campus_id=campus
          and (p_query='' or strpos(lower(title),lower(p_query))>0)
        order by starts_at desc,id limit 25 offset p_page*24
      ) page
    ) r;
  end if;
  return jsonb_build_object('campuses',campuses,'campusId',campus,'people',people,'events',events,
    'upcoming',upcoming,'counts',jsonb_build_object('alumni',person_count,'upcoming',upcoming_count),'hasMore',has_more);
end;
$$;

create function public.academyos_save_alumni_person(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_data jsonb,p_archive boolean
) returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.academyos_require_alumni_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_archive is null or (p_archive and p_expected=0) then
    raise exception using errcode='22023',message='Choose a valid alumni record.';
  end if;
  if p_archive then
    update public.academyos_alumni_people set archived_at=clock_timestamp(),revision=revision+1,
      updated_by=p_actor,updated_at=clock_timestamp()
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus and revision=p_expected and archived_at is null;
  elsif p_expected=0 then
    insert into public.academyos_alumni_people(id,workspace_id,campus_id,name,batch,email,phone,occupation,organisation,city,updated_by)
    values(p_id,p_workspace,p_campus,btrim(p_data->>'name'),(p_data->>'batch')::integer,lower(btrim(p_data->>'email')),
      btrim(p_data->>'phone'),btrim(p_data->>'occupation'),btrim(p_data->>'organisation'),btrim(p_data->>'city'),p_actor)
    on conflict(id) do nothing;
  else
    update public.academyos_alumni_people set name=btrim(p_data->>'name'),batch=(p_data->>'batch')::integer,
      email=lower(btrim(p_data->>'email')),phone=btrim(p_data->>'phone'),occupation=btrim(p_data->>'occupation'),
      organisation=btrim(p_data->>'organisation'),city=btrim(p_data->>'city'),revision=revision+1,
      updated_by=p_actor,updated_at=clock_timestamp()
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus and revision=p_expected and archived_at is null;
  end if;
  if not found then raise exception using errcode='40001',message='Refresh the alumni record and try again.'; end if;
end;
$$;

create function public.academyos_save_alumni_event(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,p_expected integer,p_data jsonb
) returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.academyos_require_alumni_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646 then
    raise exception using errcode='22023',message='Choose a valid event.';
  end if;
  if p_expected=0 then
    insert into public.academyos_alumni_events(id,workspace_id,campus_id,title,starts_at,ends_at,venue,description,status,updated_by)
    values(p_id,p_workspace,p_campus,btrim(p_data->>'title'),(p_data->>'startsAt')::timestamptz,(p_data->>'endsAt')::timestamptz,
      btrim(p_data->>'venue'),btrim(p_data->>'description'),p_data->>'status',p_actor) on conflict(id) do nothing;
  else
    update public.academyos_alumni_events set title=btrim(p_data->>'title'),starts_at=(p_data->>'startsAt')::timestamptz,
      ends_at=(p_data->>'endsAt')::timestamptz,venue=btrim(p_data->>'venue'),description=btrim(p_data->>'description'),
      status=p_data->>'status',revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus and revision=p_expected;
  end if;
  if not found then raise exception using errcode='40001',message='Refresh the event and try again.'; end if;
end;
$$;

revoke all on function public.academyos_alumni_campuses(uuid,integer,uuid,text),
  public.academyos_require_alumni_campus(uuid,integer,uuid,text,text),
  public.academyos_read_alumni(uuid,integer,uuid,text,text,text,text,integer),
  public.academyos_save_alumni_person(uuid,integer,uuid,text,text,uuid,integer,jsonb,boolean),
  public.academyos_save_alumni_event(uuid,integer,uuid,text,text,uuid,integer,jsonb)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_alumni(uuid,integer,uuid,text,text,text,text,integer),
  public.academyos_save_alumni_person(uuid,integer,uuid,text,text,uuid,integer,jsonb,boolean),
  public.academyos_save_alumni_event(uuid,integer,uuid,text,text,uuid,integer,jsonb)
to service_role;

notify pgrst,'reload schema';
commit;
