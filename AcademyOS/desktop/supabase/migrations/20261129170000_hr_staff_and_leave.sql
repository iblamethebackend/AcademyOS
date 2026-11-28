begin;

create table public.academyos_hr_staff_profiles (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 member_id text not null,
 designation text not null default '' check (length(designation)<=100),
 work_phone text not null default '' check (length(work_phone)<=32),
 joined_on date,
 revision integer not null default 1 check (revision>0),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key(workspace_id,member_id)
);

create table public.academyos_hr_leave_balances (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 member_id text not null,
 period_start date not null,
 kind text not null check (kind in ('casual','sick','earned')),
 entitled integer not null check (entitled between 0 and 366),
 revision integer not null default 1 check (revision>0),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key(workspace_id,member_id,period_start,kind)
);

create table public.academyos_hr_leave_requests (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 member_id text not null,
 staff_name text not null,
 campus_id text not null,
 reviewer text not null check (reviewer in ('principal','director')),
 period_start date not null,
 kind text not null,
 starts_on date not null,
 ends_on date not null check (ends_on>=starts_on and ends_on-starts_on<=365),
 days integer not null check (days between 1 and 366),
 reason text not null check (length(btrim(reason)) between 1 and 500),
 status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
 requested_by uuid references auth.users(id) on delete set null,
 requested_at timestamptz not null default now(),
 decided_by uuid references auth.users(id) on delete set null,
 decided_at timestamptz,
 decision_note text not null default '' check (length(decision_note)<=300),
 revision integer not null default 1 check (revision>0),
 foreign key (workspace_id,member_id,period_start,kind)
  references public.academyos_hr_leave_balances(workspace_id,member_id,period_start,kind) on delete cascade
);
create index academyos_hr_leave_member on public.academyos_hr_leave_requests(workspace_id,member_id,period_start,kind,requested_at desc,id);
create index academyos_hr_leave_queue on public.academyos_hr_leave_requests(workspace_id,reviewer,campus_id,status,requested_at,id);

alter table public.academyos_hr_staff_profiles enable row level security;
alter table public.academyos_hr_leave_balances enable row level security;
alter table public.academyos_hr_leave_requests enable row level security;
revoke all on public.academyos_hr_staff_profiles,public.academyos_hr_leave_balances,public.academyos_hr_leave_requests
 from public,anon,authenticated,service_role;
grant select,insert,update(designation,work_phone,joined_on,revision,updated_by,updated_at)
 on public.academyos_hr_staff_profiles to service_role;
grant select,insert,update(entitled,revision,updated_by,updated_at) on public.academyos_hr_leave_balances to service_role;
grant select,insert,update(status,decided_by,decided_at,decision_note,revision)
 on public.academyos_hr_leave_requests to service_role;

create function public.academyos_hr_balances(p_workspace uuid,p_member text,p_period date)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_agg(jsonb_build_object('kind',k.kind,'entitled',coalesce(b.entitled,0),'revision',coalesce(b.revision,0),
   'pending',coalesce(t.pending,0),'used',coalesce(t.used,0)) order by k.position)
 from (values ('casual',1),('sick',2),('earned',3)) k(kind,position)
 left join public.academyos_hr_leave_balances b on b.workspace_id=p_workspace and b.member_id=p_member
  and b.period_start=p_period and b.kind=k.kind
 left join lateral (
  select sum(days) filter(where status='pending') pending,sum(days) filter(where status='approved') used
  from public.academyos_hr_leave_requests
  where workspace_id=p_workspace and member_id=p_member and period_start=p_period and kind=k.kind
   and status in ('pending','approved')
 ) t on b.revision is not null;
$$;

create function public.academyos_read_hr(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_query text,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
 campus_ids text[];
 campuses jsonb;
 period_start date;
 period_end date;
 records jsonb;
 more boolean;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload HR.'; end if;
 if p_member is null or p_view is null or p_view not in ('register','hr_history','mine','principal','director') or
  p_query is null or length(p_query)>100 or p_filter is null or p_filter not in ('all','pending') or
  p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid HR view.';
 end if;

 period_start:=nullif(config->'academic'->>'start','')::date;
 period_end:=nullif(config->'academic'->>'end','')::date;
 select coalesce(array_agg(c->>'id'),array[]::text[]),
  coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
 into campus_ids,campuses from jsonb_array_elements(config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(config,p_member));

 if p_view='register' then
  with matched as (
   select m,coverage.names,profile.designation,profile.work_phone,profile.joined_on,profile.revision
   from jsonb_array_elements(config->'members') m
   cross join lateral (
    select jsonb_agg(c->>'name' order by c->>'name',c->>'id') as names
    from jsonb_array_elements(config->'campuses') c
    where c->>'id'=any(campus_ids) and (c->>'inChargeId'=m->>'id' or (c->'staffIds') ? (m->>'id'))
   ) coverage
   left join public.academyos_hr_staff_profiles profile on profile.workspace_id=p_workspace and profile.member_id=m->>'id'
   where coverage.names is not null and
    strpos(lower(concat_ws(' ',m->>'name',m->>'email',m->>'role',profile.designation)),lower(p_query))>0
   order by lower(m->>'name'),m->>'id' limit 21 offset p_page::bigint*20
  ), visible as (
   select *,row_number() over(order by lower(m->>'name'),m->>'id') n from matched
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',m->>'id','name',m->>'name','email',m->>'email','role',m->>'role','status',m->>'status','campuses',names,
   'department',(select d->>'name' from jsonb_array_elements(config->'departments') d where d->>'id'=m->>'departmentId' limit 1),
   'designation',coalesce(designation,''),'workPhone',coalesce(work_phone,''),'joinedOn',joined_on,
   'revision',coalesce(revision,0),'balances',public.academyos_hr_balances(p_workspace,m->>'id',period_start)
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,more from visible;
 else
  with matched as (
   select r.*,
    coalesce((select c->>'name' from jsonb_array_elements(config->'campuses') c where c->>'id'=r.campus_id limit 1),'Campus') as campus
   from public.academyos_hr_leave_requests r
   where r.workspace_id=p_workspace
    and (p_view='mine' and r.member_id=p_member or
         p_view='hr_history' and r.campus_id=any(campus_ids) or
         p_view='principal' and r.reviewer='principal' and r.campus_id=any(campus_ids) or
         p_view='director' and r.reviewer='director')
    and (p_filter='all' or r.status='pending')
   order by r.requested_at desc,r.id limit 21 offset p_page::bigint*20
  ), visible as (
   select *,row_number() over(order by requested_at desc,id) n from matched
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'staffName',staff_name,'campus',campus,'kind',kind,'startsOn',starts_on,'endsOn',ends_on,
   'days',days,'reason',case when p_view='hr_history' then '' else reason end,'status',status,
   'decisionNote',case when p_view='hr_history' then '' else decision_note end,
   'revision',revision,'reviewer',reviewer
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,more from visible;
 end if;

 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',more,
  'periodStart',period_start,'periodEnd',period_end,
  'balances',case when p_view='mine' then public.academyos_hr_balances(p_workspace,p_member,period_start) else '[]'::jsonb end);
end;
$$;

create function public.academyos_write_hr(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_action text,p_id uuid,p_values jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
 person jsonb;
 target text;
 campus text;
 leave_kind text;
 begin_on date;
 end_on date;
 period date;
 period_end date;
 days_requested integer;
 entitled integer;
 expected integer;
 actual integer;
 reserved integer;
 review_role text;
 decision text;
 note text;
 request public.academyos_hr_leave_requests%rowtype;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload HR.'; end if;
 select m into person from jsonb_array_elements(config->'members') m where m->>'id'=p_member and m->>'status'='Active';
 if person is null or p_actor is null or p_role is null or p_action is null then
  raise exception using errcode='42501',message='An active school staff assignment is required.';
 end if;
 expected:=(p_values->>'revision')::integer;
 leave_kind:=p_values->>'kind';
 period:=nullif(config->'academic'->>'start','')::date;
 period_end:=nullif(config->'academic'->>'end','')::date;

 if p_action in ('profile','balance') then
  target:=p_values->>'memberId';
  if p_role<>'hr' or not exists(select 1 from jsonb_array_elements(config->'members') m where m->>'id'=target)
     or not exists(select 1 from public.academyos_approval_campuses(config,p_member) own
      join public.academyos_approval_campuses(config,target) other on own=other) then
   raise exception using errcode='42501',message='Choose a staff member at one of your assigned campuses.';
  end if;
  if p_action='profile' then
   select revision into actual from public.academyos_hr_staff_profiles where workspace_id=p_workspace and member_id=target;
   if coalesce(actual,0) is distinct from expected then
    raise exception using errcode='40001',message='This staff profile changed. Reload it before saving.';
   end if;
   insert into public.academyos_hr_staff_profiles(workspace_id,member_id,designation,work_phone,joined_on,updated_by)
   values(p_workspace,target,p_values->>'designation',p_values->>'workPhone',(p_values->>'joinedOn')::date,p_actor)
   on conflict(workspace_id,member_id) do update set designation=excluded.designation,work_phone=excluded.work_phone,
    joined_on=excluded.joined_on,updated_by=p_actor,updated_at=now(),revision=academyos_hr_staff_profiles.revision+1;
   return;
  end if;
  if period is null or period_end is null or period_end<period or (p_values->>'periodStart')::date is distinct from period then
   raise exception using errcode='40001',message='Choose the current academic year before setting leave balances.';
  end if;
  select b.revision into actual from public.academyos_hr_leave_balances b
   where b.workspace_id=p_workspace and b.member_id=target and b.period_start=period and b.kind=leave_kind;
  if coalesce(actual,0) is distinct from expected then
   raise exception using errcode='40001',message='This leave balance changed. Reload it before saving.';
  end if;
  entitled:=(p_values->>'entitled')::integer;
  select coalesce(sum(r.days),0) into reserved from public.academyos_hr_leave_requests r
   where r.workspace_id=p_workspace and r.member_id=target and r.period_start=period and r.kind=leave_kind
    and r.status in ('pending','approved');
  if entitled<reserved then
   raise exception using errcode='22023',message='Entitlement must cover approved and pending leave.';
  end if;
  insert into public.academyos_hr_leave_balances(workspace_id,member_id,period_start,kind,entitled,updated_by)
  values(p_workspace,target,period,leave_kind,entitled,p_actor)
  on conflict(workspace_id,member_id,period_start,kind) do update set entitled=excluded.entitled,updated_by=p_actor,
   updated_at=now(),revision=academyos_hr_leave_balances.revision+1;
  return;
 end if;

 select * into request from public.academyos_hr_leave_requests where workspace_id=p_workspace and id=p_id;
 if p_action='request' then
  campus:=p_values->>'campus';
  begin_on:=(p_values->>'startsOn')::date;
  end_on:=(p_values->>'endsOn')::date;
  note:=p_values->>'reason';
  if p_role<>'staff' or campus is null or not exists(select 1 from public.academyos_approval_campuses(config,p_member) c where c=campus) then
   raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;
  if request.id is not null then
   if request.member_id=p_member and request.requested_by=p_actor and request.campus_id=campus and request.kind=leave_kind
      and request.starts_on=begin_on and request.ends_on=end_on and request.reason=note then return; end if;
   raise exception using errcode='40001',message='This request already exists. Reload your leave requests.';
  end if;
  if period is null or period_end is null or begin_on is null or end_on is null or begin_on<period or end_on>period_end
     or end_on<begin_on or end_on-begin_on>365 then
   raise exception using errcode='22023',message='Choose dates within the current academic year, up to 366 calendar days.';
  end if;
  select count(*) into days_requested from generate_series(0,end_on-begin_on) offday
   where (config->'academic'->'week') ? (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from begin_on+offday)::integer]
    and not exists(select 1 from jsonb_array_elements(config->'academic'->'holidays') h where h->>'date'=(begin_on+offday)::text);
  if days_requested=0 then
   raise exception using errcode='22023',message='Choose at least one school working day.';
  end if;
  if exists(select 1 from public.academyos_hr_leave_requests r where r.workspace_id=p_workspace and r.member_id=p_member
    and r.status in ('pending','approved') and r.starts_on<=end_on and r.ends_on>=begin_on) then
   raise exception using errcode='22023',message='These dates overlap an existing pending or approved request.';
  end if;

  select b.entitled into entitled from public.academyos_hr_leave_balances b
   where b.workspace_id=p_workspace and b.member_id=p_member and b.period_start=period and b.kind=leave_kind;
  select coalesce(sum(r.days),0) into reserved from public.academyos_hr_leave_requests r
   where r.workspace_id=p_workspace and r.member_id=p_member and r.period_start=period and r.kind=leave_kind
    and r.status in ('pending','approved');
  if coalesce(entitled,0)-reserved<days_requested then
   raise exception using errcode='22023',message='There are not enough available days in this leave balance.';
  end if;
  review_role:=case when person->>'role'='Principal' then 'director' else 'principal' end;
  insert into public.academyos_hr_leave_requests(id,workspace_id,member_id,staff_name,campus_id,reviewer,period_start,
   kind,starts_on,ends_on,days,reason,requested_by)
  values(p_id,p_workspace,p_member,person->>'name',campus,review_role,period,leave_kind,begin_on,end_on,days_requested,note,p_actor);
  return;
 end if;

 if request.id is null then
  raise exception using errcode='42501',message='This leave request is unavailable.';
 end if;
 if p_action='withdraw' and p_role='staff' and request.member_id=p_member then
  decision:='withdrawn';
 elsif p_action in ('approve','decline') and p_role=request.reviewer
   and request.member_id<>p_member and request.requested_by is distinct from p_actor
   and (p_role='director' or exists(select 1 from public.academyos_approval_campuses(config,p_member) c where c=request.campus_id)) then
  decision:=case when p_action='approve' then 'approved' else 'declined' end;
 else
  raise exception using errcode='42501',message='You cannot decide this leave request.';
 end if;
 note:=coalesce(p_values->>'note','');
 if decision='declined' and btrim(note)='' then
  raise exception using errcode='22023',message='Enter the reason for declining this request.';
 end if;
 if request.status=decision and request.decided_by=p_actor and request.decision_note=note then return; end if;
 if request.status<>'pending' or request.revision is distinct from expected then
  raise exception using errcode='40001',message='This request changed. Reload it before continuing.';
 end if;
 update public.academyos_hr_leave_requests set status=decision,decided_by=p_actor,decided_at=now(),
  decision_note=note,revision=request.revision+1 where workspace_id=p_workspace and id=p_id;
end;
$$;

revoke execute on function public.academyos_hr_balances(uuid,text,date),
 public.academyos_read_hr(uuid,integer,text,text,text,text,integer),
 public.academyos_write_hr(uuid,integer,uuid,text,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_hr_balances(uuid,text,date),
 public.academyos_read_hr(uuid,integer,text,text,text,text,integer),
 public.academyos_write_hr(uuid,integer,uuid,text,text,text,uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
