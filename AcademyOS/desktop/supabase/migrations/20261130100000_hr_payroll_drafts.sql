begin;

create table public.academyos_hr_payroll_drafts (
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null,
  period date not null check (isfinite(period) and extract(day from period)=1),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  primary key (workspace_id,campus_id,period)
);

create table public.academyos_hr_payroll_entries (
  workspace_id uuid not null,
  campus_id text not null,
  period date not null,
  member_id text not null,
  staff_name text not null,
  staff_role text not null,
  gross_paise integer check (gross_paise between 0 and 999999999),
  extras_paise integer not null default 0 check (extras_paise between 0 and 999999999),
  deductions_paise integer not null default 0 check (deductions_paise between 0 and 999999999),
  revision integer not null default 1 check (revision>0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (workspace_id,campus_id,period,member_id),
  foreign key (workspace_id,campus_id,period)
    references public.academyos_hr_payroll_drafts(workspace_id,campus_id,period) on delete cascade,
  check ((gross_paise is null and extras_paise=0 and deductions_paise=0)
    or (gross_paise is not null and deductions_paise<=gross_paise+extras_paise))
);

-- Staff can appear on multiple campus registers but can only have one set of draft amounts per month.
create unique index academyos_hr_payroll_one_entry_per_month
  on public.academyos_hr_payroll_entries(workspace_id,period,member_id) where gross_paise is not null;

alter table public.academyos_hr_payroll_drafts enable row level security;
alter table public.academyos_hr_payroll_entries enable row level security;
revoke all on public.academyos_hr_payroll_drafts,public.academyos_hr_payroll_entries
  from public,anon,authenticated,service_role;
grant select on public.academyos_hr_payroll_drafts,public.academyos_hr_payroll_entries to service_role;

create function public.academyos_hr_payroll_roster(
  p_workspace uuid,p_config jsonb,p_campus text,p_period date,p_through date
) returns table(member_id text,staff_name text,staff_role text,current_staff boolean,shared_campus boolean,joined_on date,last_working_on date)
language sql stable security invoker set search_path='' as $$
  with sources as (
    select m->>'id' as member_id,m->>'name' as staff_name,m->>'role' as staff_role,1 as priority,p_through as activity_on
    from jsonb_array_elements(p_config->'members') m
    where m->>'status'='Active' and p_campus in (select public.academyos_approval_campuses(p_config,m->>'id'))
    union all
    select a.member_id,a.staff_name,a.staff_role,2,a.school_date
    from public.academyos_hr_staff_attendance a
    where a.workspace_id=p_workspace and a.campus_id=p_campus and a.school_date between p_period and p_through
    union all
    select l.member_id,l.staff_name,coalesce(m.value->>'role','Staff'),3,l.ends_on
    from public.academyos_hr_leave_requests l
    left join lateral (
      select value from jsonb_array_elements(p_config->'members') where value->>'id'=l.member_id limit 1
    ) m on true
    where l.workspace_id=p_workspace and l.campus_id=p_campus and l.status='approved'
      and l.starts_on<=p_through and l.ends_on>=p_period
    union all
    select e.member_id,e.staff_name,e.staff_role,4,p_through
    from public.academyos_hr_payroll_entries e
    where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period
  ), roster as (
    select distinct on (s.member_id) s.*
    from sources s order by s.member_id,s.priority,s.activity_on desc,s.staff_name
  )
  select r.member_id,r.staff_name,r.staff_role,r.priority=1,
    exists(select 1 from public.academyos_approval_campuses(p_config,r.member_id) id where id<>p_campus),
    profile.joined_on,departure.last_working_on
  from roster r
  left join public.academyos_hr_staff_profiles profile
    on profile.workspace_id=p_workspace and profile.member_id=r.member_id
  left join lateral (
    select max(e.last_working_on) as last_working_on from public.academyos_hr_staff_exits e
    where e.workspace_id=p_workspace and e.member_id=r.member_id and e.status='cleared'
      and e.last_working_on<=p_through and (profile.joined_on is null or e.last_working_on>=profile.joined_on)
  ) departure on true;
$$;

create function public.academyos_read_hr_payroll(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,p_today date,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  campuses jsonb;
  selected_campus text;
  selected_period date;
  through_day date;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload payroll.'; end if;
  if p_member is null or p_today is null or not isfinite(p_today)
     or p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 10000
     or (p_period is not null and (
       not isfinite(p_period) or extract(day from p_period)<>1 or p_period>date_trunc('month',p_today)::date
     )) then raise exception using errcode='22023',message='Choose the current month or an earlier payroll month.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
  into campuses from jsonb_array_elements(config->'campuses') c
  where c->>'id' in (select public.academyos_approval_campuses(config,p_member));
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;
  selected_campus:=coalesce(p_campus,campuses->0->>'id');
  selected_period:=coalesce(p_period,date_trunc('month',p_today)::date);
  through_day:=least(p_today,(selected_period+interval '1 month - 1 day')::date);

  return (
    with draft as (
      select 1 from public.academyos_hr_payroll_drafts
      where workspace_id=p_workspace and campus_id=selected_campus and period=selected_period
    ), entries as (
      select member_id,gross_paise,extras_paise,deductions_paise,revision
      from public.academyos_hr_payroll_entries
      where workspace_id=p_workspace and campus_id=selected_campus and period=selected_period
    ), workdays as (
      select selected_period+offset_day as workday from generate_series(0,through_day-selected_period) offset_day
      where (config->'academic'->'week') ?
        (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from selected_period+offset_day)::integer]
        and not exists(select 1 from jsonb_array_elements(config->'academic'->'holidays') h
          where h->>'date'=(selected_period+offset_day)::text)
    ), approved as (
      select w.workday,l.member_id from workdays w
      cross join lateral public.academyos_hr_approved_leave_on(p_workspace,config,w.workday) l
    ), visible as (
      select r.*,row_number() over(order by lower(r.staff_name),r.member_id) as n
      from draft
      cross join lateral public.academyos_hr_payroll_roster(p_workspace,config,selected_campus,selected_period,through_day) r
      where strpos(lower(concat_ws(' ',r.staff_name,r.staff_role)),lower(p_query))>0
      order by lower(r.staff_name),r.member_id limit 21 offset p_page::bigint*20
    ), records as (
      select r.n,jsonb_build_object(
        'id',r.member_id,'name',r.staff_name,'role',r.staff_role,'historical',not r.current_staff,'sharedCampus',r.shared_campus,
        'present',days.present,'absent',days.absent,'approvedLeave',days.approved_leave,'unmarked',days.unmarked,
        'grossPaise',e.gross_paise,'extrasPaise',coalesce(e.extras_paise,0),'deductionsPaise',coalesce(e.deductions_paise,0),
        'revision',coalesce(e.revision,0)
      ) as item
      from visible r
      left join entries e on e.member_id=r.member_id
      cross join lateral (
        select count(*) filter(where l.member_id is null and a.mark='present') as present,
          count(*) filter(where l.member_id is null and a.mark='absent') as absent,
          count(*) filter(where l.member_id is not null) as approved_leave,
          count(*) filter(where r.current_staff and l.member_id is null and coalesce(a.mark,'unmarked')='unmarked') as unmarked
        from workdays w
        left join approved l on l.workday=w.workday and l.member_id=r.member_id
        left join public.academyos_hr_staff_attendance a on a.workspace_id=p_workspace and a.campus_id=selected_campus
          and a.school_date=w.workday and a.member_id=r.member_id
        where (r.joined_on is null or w.workday>=r.joined_on)
          and (r.last_working_on is null or w.workday<=r.last_working_on)
      ) days
      where r.n<=20
    )
    select jsonb_build_object(
      'campuses',campuses,'campusId',selected_campus,'month',to_char(selected_period,'YYYY-MM'),'today',p_today,
      'through',through_day,'hasDraft',exists(select 1 from draft),'hasMore',(select count(*)>20 from visible),
      'workdays',(select count(*) from workdays),
      'calendarReady',coalesce((config->'academic'->'week') ?| array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],false),
      'entries',(select count(gross_paise) from entries),
      'totalPaise',(select coalesce(sum(gross_paise+extras_paise-deductions_paise),0) from entries),
      'records',(select coalesce(jsonb_agg(item order by n),'[]') from records)
    )
  );
end;
$$;

create function public.academyos_write_hr_payroll(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_period date,p_today date,
  p_action text,p_staff text,p_expected integer,p_gross integer,p_extras integer,p_deductions integer
) returns void language plpgsql security definer set search_path='' as $$
declare
  config jsonb;
  existing public.academyos_hr_payroll_entries%rowtype;
  staff_name text;
  staff_role text;
  through_day date;
  same_amounts boolean;
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload payroll.'; end if;
  if p_actor is null or p_member is null or p_campus is null
     or not exists(select 1 from public.academyos_approval_campuses(config,p_member) c where c=p_campus) then
    raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;
  if p_period is null or p_today is null or not isfinite(p_period) or not isfinite(p_today)
     or extract(day from p_period)<>1 or p_period>date_trunc('month',p_today)::date
     or p_action is null or p_action not in ('create','save','clear') then
    raise exception using errcode='22023',message='Choose a valid payroll month and action.';
  end if;
  if p_action='create' then
    insert into public.academyos_hr_payroll_drafts(workspace_id,campus_id,period,created_by)
    values(p_workspace,p_campus,p_period,p_actor) on conflict do nothing;
    return;
  end if;
  if not exists (
    select 1 from public.academyos_hr_payroll_drafts
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period
  ) then raise exception using errcode='40001',message='Create the monthly draft before adding amounts.'; end if;
  if p_staff is null or p_expected is null or p_expected not between 0 and 2147483646
     or (p_action='save' and (
       p_gross is null or p_gross not between 0 and 999999999
       or p_extras is null or p_extras not between 0 and 999999999
       or p_deductions is null or p_deductions not between 0 and 999999999
       or p_deductions::bigint>p_gross::bigint+p_extras::bigint
     )) or (p_action='clear' and (p_gross is not null or p_extras is distinct from 0 or p_deductions is distinct from 0 or p_expected=0)) then
    raise exception using errcode='22023',message='Enter valid amounts. Deductions must not exceed earnings.';
  end if;

  select * into existing from public.academyos_hr_payroll_entries
  where workspace_id=p_workspace and campus_id=p_campus and period=p_period and member_id=p_staff;
  if not found then
    through_day:=least(p_today,(p_period+interval '1 month - 1 day')::date);
    select r.staff_name,r.staff_role into staff_name,staff_role
    from public.academyos_hr_payroll_roster(p_workspace,config,p_campus,p_period,through_day) r where r.member_id=p_staff;
    if not found then raise exception using errcode='42501',message='Choose staff on this campus payroll draft.'; end if;
  end if;
  same_amounts := (existing.gross_paise,existing.extras_paise,existing.deductions_paise)
     is not distinct from (p_gross,p_extras,p_deductions);
  if coalesce(existing.revision,0)<>p_expected then
    if existing.revision=p_expected+1 and existing.updated_by=p_actor and same_amounts then return; end if;
    raise exception using errcode='40001',message='These payroll amounts changed. Reload the draft before saving.';
  end if;
  if same_amounts then return; end if;
  insert into public.academyos_hr_payroll_entries(workspace_id,campus_id,period,member_id,staff_name,staff_role,
    gross_paise,extras_paise,deductions_paise,updated_by)
  values(p_workspace,p_campus,p_period,p_staff,coalesce(existing.staff_name,staff_name),
    coalesce(existing.staff_role,staff_role),p_gross,p_extras,p_deductions,p_actor)
  on conflict (workspace_id,campus_id,period,member_id) do update
  set gross_paise=excluded.gross_paise,extras_paise=excluded.extras_paise,deductions_paise=excluded.deductions_paise,
    updated_by=p_actor,updated_at=now(),revision=academyos_hr_payroll_entries.revision+1;
end;
$$;

revoke execute on function public.academyos_hr_payroll_roster(uuid,jsonb,text,date,date),
  public.academyos_read_hr_payroll(uuid,integer,text,text,date,date,text,integer),
  public.academyos_write_hr_payroll(uuid,integer,uuid,text,text,date,date,text,text,integer,integer,integer,integer)
  from public,anon,authenticated;
grant execute on function public.academyos_hr_payroll_roster(uuid,jsonb,text,date,date),
  public.academyos_read_hr_payroll(uuid,integer,text,text,date,date,text,integer),
  public.academyos_write_hr_payroll(uuid,integer,uuid,text,text,date,date,text,text,integer,integer,integer,integer)
  to service_role;

notify pgrst,'reload schema';
commit;
