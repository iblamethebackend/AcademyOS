begin;

create table public.academyos_hr_staff_exits (
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  id uuid not null,
  member_id text not null,
  staff_name text not null,
  campus_id text not null,
  last_working_on date not null check (isfinite(last_working_on)),
  handover boolean not null default false,
  property boolean not null default false,
  finance boolean not null default false,
  access boolean not null default false,
  status text not null default 'open' check (status in ('open','cleared','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  closed_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz,
  revision integer not null default 1 check (revision>0),
  primary key(workspace_id,id),
  check ((status='open')=(closed_at is null)),
  check (status<>'cleared' or (handover and property and finance and access))
);

create unique index academyos_hr_staff_exits_one_open
  on public.academyos_hr_staff_exits(workspace_id,member_id) where status='open';
create unique index academyos_hr_staff_exits_day
  on public.academyos_hr_staff_exits(workspace_id,member_id,last_working_on) where status<>'cancelled';
create index academyos_hr_staff_exits_campus_idx
  on public.academyos_hr_staff_exits(workspace_id,campus_id,status,last_working_on,id);
alter table public.academyos_hr_staff_exits enable row level security;
revoke all on public.academyos_hr_staff_exits from public,anon,authenticated,service_role;
grant select on public.academyos_hr_staff_exits to service_role;

create function public.academyos_read_hr_staff_exits(
  p_workspace uuid,p_revision integer,p_member text,p_staff text,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  scope_ids text[];
  eligible jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload staff exits.'; end if;
  if p_member is null or p_filter is null or p_filter not in ('open','cleared','cancelled')
     or p_page is null or p_page not between 0 and 10000 then
    raise exception using errcode='22023',message='Choose a valid staff exit view.';
  end if;
  select coalesce(array_agg(id),array[]::text[]) into scope_ids
  from public.academyos_approval_campuses(config,p_member) id;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
  into eligible from jsonb_array_elements(config->'campuses') c
  where c->>'id'=any(scope_ids)
    and c->>'id' in (select public.academyos_approval_campuses(config,p_staff))
    and p_staff<>p_member
    and exists(
      select 1 from jsonb_array_elements(config->'members') m
      where m->>'id'=p_staff and m->>'status' in ('Active','Revoked')
    );

  return (
    with page as (
      select e.*,c.value->>'name' as campus_name
      from public.academyos_hr_staff_exits e
      left join lateral (
        select value from jsonb_array_elements(config->'campuses') where value->>'id'=e.campus_id limit 1
      ) c on true
      where e.workspace_id=p_workspace and e.campus_id=any(scope_ids) and e.member_id<>p_member
        and (p_staff is null or e.member_id=p_staff) and e.status=p_filter
      order by e.closed_at desc nulls last,e.last_working_on,e.id limit 21 offset p_page::bigint*20
    ), numbered as (
      select *,row_number() over(order by closed_at desc nulls last,last_working_on,id) as n from page
    )
    select jsonb_build_object(
      'eligibleCampuses',eligible,'assigned',cardinality(scope_ids)>0,'hasMore',count(*)>20,'today',today,
      'records',coalesce(jsonb_agg(jsonb_build_object(
        'id',id,'staffName',staff_name,'campus',campus_name,'lastWorkingOn',last_working_on,'status',status,
        'handover',handover,'property',property,'finance',finance,'access',access,
        'closedOn',(closed_at at time zone 'Asia/Kolkata')::date,'revision',revision
      ) order by n) filter(where n<=20),'[]')
    ) from numbered
  );
end;
$$;

create function public.academyos_write_hr_staff_exit(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_expected integer,
  p_action text,p_staff text,p_campus text,p_day date,p_checklist jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
  config jsonb;
  record public.academyos_hr_staff_exits%rowtype;
  person_name text;
  joining date;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  next_status text;
  checklist_changed boolean;
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload staff exits.'; end if;
  if p_actor is null or p_member is null or p_id is null or p_expected is null
     or p_expected not between 0 and 2147483646 or p_action is null or p_action not in ('save','clear','cancel') then
    raise exception using errcode='22023',message='Check the last working day and clearance details.';
  end if;

  select * into record from public.academyos_hr_staff_exits
  where workspace_id=p_workspace and id=p_id;
  if not found then
    if p_expected<>0 or p_action<>'save' then
      raise exception using errcode='42501',message='Choose an exit at an assigned campus.';
    end if;
    select m->>'name' into person_name from jsonb_array_elements(config->'members') m
    where m->>'id'=p_staff and m->>'status' in ('Active','Revoked');
    if person_name is null or p_staff=p_member or p_campus is null
       or not exists(select 1 from public.academyos_approval_campuses(config,p_member) id where id=p_campus)
       or not exists(select 1 from public.academyos_approval_campuses(config,p_staff) id where id=p_campus) then
      raise exception using errcode='42501',message='Choose a staff member at an assigned campus.';
    end if;
  elsif record.member_id=p_member
     or not exists(select 1 from public.academyos_approval_campuses(config,p_member) id where id=record.campus_id) then
    raise exception using errcode='42501',message='Choose an exit at an assigned campus.';
  end if;

  if p_action='save' then
    if p_day is null or not isfinite(p_day)
       or jsonb_typeof(p_checklist->'handover') is distinct from 'boolean'
       or jsonb_typeof(p_checklist->'property') is distinct from 'boolean'
       or jsonb_typeof(p_checklist->'finance') is distinct from 'boolean'
       or jsonb_typeof(p_checklist->'access') is distinct from 'boolean' then
      raise exception using errcode='22023',message='Enter a last working day and a valid checklist.';
    end if;
    if record.last_working_on is distinct from p_day then
      select joined_on into joining from public.academyos_hr_staff_profiles
      where workspace_id=p_workspace and member_id=coalesce(record.member_id,p_staff);
      if p_day<joining then
        raise exception using errcode='22023',message='The last working day must be on or after the joining date.';
      end if;
    end if;
    checklist_changed := (record.last_working_on,record.handover,record.property,record.finance,record.access)
      is distinct from (p_day,(p_checklist->>'handover')::boolean,(p_checklist->>'property')::boolean,
        (p_checklist->>'finance')::boolean,(p_checklist->>'access')::boolean);
  end if;

  if record.id is null then
    insert into public.academyos_hr_staff_exits(workspace_id,id,member_id,staff_name,campus_id,last_working_on,
      handover,property,finance,access,created_by,updated_by)
    values(p_workspace,p_id,p_staff,person_name,p_campus,p_day,
      (p_checklist->>'handover')::boolean,(p_checklist->>'property')::boolean,
      (p_checklist->>'finance')::boolean,(p_checklist->>'access')::boolean,p_actor,p_actor);
    return;
  end if;

  next_status := case p_action when 'clear' then 'cleared' when 'cancel' then 'cancelled' else 'open' end;
  if record.revision=p_expected+1 and record.updated_by=p_actor and record.status=next_status
     and (p_action<>'save' or (not checklist_changed and
       (p_expected<>0 or (record.member_id,record.campus_id) is not distinct from (p_staff,p_campus)))) then
    return;
  end if;
  if record.revision<>p_expected then
    raise exception using errcode='40001',message='This exit changed. Reload it before saving.';
  end if;
  if record.status<>'open' then
    raise exception using errcode='22023',message='This exit is closed.';
  end if;

  if p_action='save' then
    if not checklist_changed then return; end if;
    update public.academyos_hr_staff_exits set last_working_on=p_day,
      handover=(p_checklist->>'handover')::boolean,property=(p_checklist->>'property')::boolean,
      finance=(p_checklist->>'finance')::boolean,access=(p_checklist->>'access')::boolean,
      updated_by=p_actor,updated_at=now(),revision=revision+1
    where workspace_id=p_workspace and id=p_id;
  else
    if p_action='clear' and (record.last_working_on>today or not (record.handover and record.property and record.finance and record.access)) then
      raise exception using errcode='22023',message='Complete every item and wait until the last working day to close clearance.';
    end if;
    update public.academyos_hr_staff_exits set status=next_status,closed_at=now(),closed_by=p_actor,
      updated_by=p_actor,updated_at=now(),revision=revision+1
    where workspace_id=p_workspace and id=p_id;
  end if;
end;
$$;

revoke execute on function public.academyos_read_hr_staff_exits(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_staff_exit(uuid,integer,uuid,text,uuid,integer,text,text,text,date,jsonb)
  from public,anon,authenticated;
grant execute on function public.academyos_read_hr_staff_exits(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_staff_exit(uuid,integer,uuid,text,uuid,integer,text,text,text,date,jsonb)
  to service_role;

notify pgrst,'reload schema';
commit;
