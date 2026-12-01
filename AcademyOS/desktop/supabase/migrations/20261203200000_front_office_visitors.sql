begin;

create table public.academyos_visitor_pass_counters (
 workspace_id uuid primary key references public.academyos_workspaces(id) on delete cascade,
 last_number integer not null check (last_number>0)
);

create table public.academyos_visitor_log (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 pass_number integer not null check (pass_number>0),
 visitor_name text not null check (length(btrim(visitor_name)) between 1 and 100 and visitor_name !~ '[[:cntrl:]]'),
 host text not null check (length(btrim(host)) between 1 and 100 and host !~ '[[:cntrl:]]'),
 reason text not null check (length(btrim(reason)) between 1 and 300 and translate(reason,E'\t\n\r','') !~ '[[:cntrl:]]'),
 checked_in_at timestamptz not null default clock_timestamp(),
 checked_in_by uuid not null,
 checked_out_at timestamptz,
 checked_out_by uuid,
 unique (workspace_id,pass_number),
 check ((checked_out_at is null)=(checked_out_by is null)),
 check (checked_out_at is null or checked_out_at>=checked_in_at)
);

create index academyos_visitors_active_campus on public.academyos_visitor_log(workspace_id,campus_id,checked_in_at desc,id desc)
 where checked_out_at is null;
create index academyos_visitors_history_campus on public.academyos_visitor_log(workspace_id,campus_id,checked_out_at desc,id desc)
 where checked_out_at is not null;
alter table public.academyos_visitor_log enable row level security;
alter table public.academyos_visitor_pass_counters enable row level security;
revoke all on public.academyos_visitor_log,public.academyos_visitor_pass_counters from public,anon,authenticated,service_role;

create function public.academyos_visitor_campuses(p_config jsonb,p_member text)
returns table(id text,name text) language sql stable set search_path=''
as $$
 select c->>'id',c->>'name' from jsonb_array_elements(p_config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(p_config,p_member));
$$;

create function public.academyos_read_visitor_log(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_history boolean,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 chosen text;
begin
 if p_history is null or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid visitor log page.';
 end if;
 select id into chosen from public.academyos_visitor_campuses(config,p_member)
 where p_campus is null or id=p_campus order by lower(name),id limit 1;
 if p_campus is not null and chosen is null then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;

 return (
  with entries as materialized (
   select v.id,v.pass_number as "passNumber",v.visitor_name as name,v.host,v.reason,
    v.checked_in_at as "checkedInAt",v.checked_out_at as "checkedOutAt",
    coalesce(v.checked_out_at,v.checked_in_at) as ordered_at
   from public.academyos_visitor_log v
   where v.workspace_id=p_workspace and v.campus_id=chosen and (v.checked_out_at is not null)=p_history
   order by coalesce(v.checked_out_at,v.checked_in_at) desc,v.id desc limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'campusId',chosen,
   'campuses',coalesce((select jsonb_agg(to_jsonb(c) order by lower(c.name),c.id)
    from public.academyos_visitor_campuses(config,p_member) c),'[]'),
   'activeCount',(select count(*) from public.academyos_visitor_log v
    where v.workspace_id=p_workspace and v.campus_id=chosen and v.checked_out_at is null),
   'hasMore',(select count(*)>20 from entries),
   'visits',coalesce((select jsonb_agg(to_jsonb(e)-'ordered_at' order by ordered_at desc,id desc)
    from (select * from entries order by ordered_at desc,id desc limit 20) e),'[]')
  )
 );
end;
$$;

create function public.academyos_change_visitor_log(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
 p_action text,p_name text,p_host text,p_reason text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 visit public.academyos_visitor_log;
 assigned_number integer;
begin
 if p_id is null or p_action is null or p_action not in ('check_in','check_out') then
  raise exception using errcode='22023',message='Choose a valid visit and action.';
 end if;
 if not exists(select 1 from public.academyos_visitor_campuses(config,p_member) c where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;

 if p_action='check_out' then
  select * into visit from public.academyos_visitor_log v
  where v.id=p_id and v.workspace_id=p_workspace and v.campus_id=p_campus for update;
  if not found then
   raise exception using errcode='42501',message='This visit is unavailable for the selected campus.';
  end if;
  if visit.checked_out_at is null then
   update public.academyos_visitor_log v
   set checked_out_at=greatest(clock_timestamp(),visit.checked_in_at),checked_out_by=p_actor
   where v.id=p_id returning * into visit;
  end if;
 else
  p_name:=btrim(p_name,E' \t\n\r');
  p_host:=btrim(p_host,E' \t\n\r');
  p_reason:=btrim(p_reason,E' \t\n\r');
  if p_name is null or length(p_name) not between 1 and 100 or p_name ~ '[[:cntrl:]]'
   or p_host is null or length(p_host) not between 1 and 100 or p_host ~ '[[:cntrl:]]'
   or p_reason is null or length(p_reason) not between 1 and 300 or translate(p_reason,E'\t\n\r','') ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Enter the visitor’s name, their host, and a reason for the visit.';
  end if;
  -- Check retries under the same lock used to allocate each school's next pass.
  perform pg_advisory_xact_lock(hashtextextended('academyos:visitor-pass:'||p_workspace::text,0));
  select * into visit from public.academyos_visitor_log v where v.id=p_id;
  if not found then
   insert into public.academyos_visitor_pass_counters as c(workspace_id,last_number)
   values (p_workspace,1)
   on conflict (workspace_id) do update set last_number=c.last_number+1
   returning last_number into assigned_number;
   insert into public.academyos_visitor_log(id,workspace_id,campus_id,pass_number,visitor_name,host,reason,checked_in_by)
   values(p_id,p_workspace,p_campus,assigned_number,p_name,p_host,p_reason,p_actor) returning * into visit;
  elsif (visit.workspace_id,visit.campus_id,visit.checked_in_by,visit.visitor_name,visit.host,visit.reason)
     is distinct from (p_workspace,p_campus,p_actor,p_name,p_host,p_reason) then
   raise exception using errcode='40001',message='This visit changed. Reopen check-in and try again.';
  end if;
 end if;
 return jsonb_build_object('id',visit.id,'passNumber',visit.pass_number,'checkedOutAt',visit.checked_out_at);
end;
$$;

create function public.academyos_read_visitor_pass(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 pass jsonb;
begin
 select jsonb_build_object(
  'school',w.school_name,'campus',c.name,'number',v.pass_number,'visitor',v.visitor_name,
  'host',v.host,'checkedInAt',v.checked_in_at
 ) into pass
 from public.academyos_visitor_log v
 join public.academyos_visitor_campuses(config,p_member) c on c.id=v.campus_id
 join public.academyos_workspaces w on w.id=v.workspace_id
 where v.workspace_id=p_workspace and v.id=p_id and v.checked_out_at is null;
 if pass is null then
  raise exception using errcode='42501',message='This gate pass is unavailable. Check the campus and whether the visit is still active.';
 end if;
 return pass;
end;
$$;

revoke all on function public.academyos_visitor_campuses(jsonb,text),
 public.academyos_read_visitor_log(uuid,integer,uuid,text,text,boolean,integer),
 public.academyos_change_visitor_log(uuid,integer,uuid,text,text,uuid,text,text,text,text),
 public.academyos_read_visitor_pass(uuid,integer,uuid,text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_visitor_log(uuid,integer,uuid,text,text,boolean,integer),
 public.academyos_change_visitor_log(uuid,integer,uuid,text,text,uuid,text,text,text,text),
 public.academyos_read_visitor_pass(uuid,integer,uuid,text,uuid)
 to service_role;

notify pgrst,'reload schema';
commit;
