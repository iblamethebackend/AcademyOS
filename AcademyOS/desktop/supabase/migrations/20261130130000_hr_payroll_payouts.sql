begin;

-- Payment receipts are independent of the locked payroll snapshot.
create table public.academyos_hr_payroll_payouts (
  workspace_id uuid not null,
  campus_id text not null,
  period date not null,
  member_id text not null,
  paid_on date not null check (isfinite(paid_on)),
  reference text not null check (
    char_length(reference) between 1 and 120 and reference=btrim(reference) and reference !~ '[[:cntrl:]]'
  ),
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_member text not null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id,campus_id,period,member_id),
  foreign key (workspace_id,campus_id,period,member_id)
    references public.academyos_hr_payroll_entries(workspace_id,campus_id,period,member_id) on delete cascade
);

alter table public.academyos_hr_payroll_payouts enable row level security;
revoke all on public.academyos_hr_payroll_payouts from public,anon,authenticated,service_role;
grant select on public.academyos_hr_payroll_payouts to service_role;

create function public.academyos_read_hr_payroll_payouts(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,
  p_today date,p_query text,p_page integer,p_payout_status text
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  result jsonb;
  draft public.academyos_hr_payroll_drafts%rowtype;
begin
  if p_payout_status is null or p_payout_status not in ('all','unpaid','paid') then
    raise exception using errcode='22023',message='Choose a valid payout status.';
  end if;

  -- Reuse workspace revision, assigned campus, date and paging checks.
  result:=public.academyos_read_hr_payroll_period(p_workspace,p_revision,p_member,p_campus,p_period,p_today,p_query,p_page);
  if result->>'status' is distinct from 'approved' then return result; end if;

  select * into draft from public.academyos_hr_payroll_drafts
  where workspace_id=p_workspace and campus_id=result->>'campusId' and period=((result->>'month')||'-01')::date;

  return (
    with payouts as (
      select r.record,r.position,p.paid_on,p.reference,
        case when p.paid_on is not null then 'paid'
          when (r.record->>'grossPaise')::integer+(r.record->>'extrasPaise')::integer-(r.record->>'deductionsPaise')::integer=0
            then 'not_due'
          else 'unpaid'
        end as payout_status
      from jsonb_array_elements(draft.snapshot->'records') with ordinality r(record,position)
      left join public.academyos_hr_payroll_payouts p
        on p.workspace_id=draft.workspace_id and p.campus_id=draft.campus_id
        and p.period=draft.period and p.member_id=r.record->>'id'
    ), page as (
      select * from payouts
      where (p_payout_status='all' or payout_status=p_payout_status)
        and strpos(lower(concat_ws(' ',record->>'name',record->>'role')),lower(p_query))>0
      order by position limit 21 offset p_page::bigint*20
    ), visible as (
      select *,row_number() over(order by position) as n from page
    )
    select result||jsonb_build_object(
      'payoutCounts',(select jsonb_build_object(
        'paid',count(*) filter(where payout_status='paid'),
        'unpaid',count(*) filter(where payout_status='unpaid'),
        'notDue',count(*) filter(where payout_status='not_due')
      ) from payouts),
      'hasMore',count(*)>20,
      'records',coalesce(jsonb_agg(record||jsonb_build_object(
        'payout',jsonb_strip_nulls(jsonb_build_object('status',payout_status,'paidOn',paid_on,'reference',reference))
      ) order by position) filter(where n<=20),'[]'::jsonb)
    ) from visible
  );
end;
$$;

create function public.academyos_record_hr_payroll_payout(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_period date,
  p_today date,p_staff text,p_paid_on date,p_reference text
) returns void language plpgsql security definer set search_path='' as $$
declare
  config jsonb;
  net_paise integer;
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for share;
  if not found then raise exception using errcode='40001',message='School setup changed. Refresh payroll and try again.'; end if;
  if p_actor is null or p_member is null or not exists(
    select 1 from public.academyos_approval_campuses(config,p_member) id where id=p_campus
  ) then raise exception using errcode='42501',message='Choose one of your assigned campuses.'; end if;
  if p_period is null or not isfinite(p_period) or extract(day from p_period)<>1
    or p_today is null or not isfinite(p_today) or p_period>date_trunc('month',p_today)::date
    or p_paid_on is null or not isfinite(p_paid_on) or p_paid_on>p_today
    or p_reference is null or char_length(p_reference) not between 1 and 120
    or p_reference<>btrim(p_reference) or p_reference ~ '[[:cntrl:]]'
  then raise exception using errcode='22023',message='Enter a payment date on or before today and a valid reference.'; end if;

  select (r.record->>'grossPaise')::integer+(r.record->>'extrasPaise')::integer-(r.record->>'deductionsPaise')::integer
  into net_paise
  from public.academyos_hr_payroll_drafts d
  cross join lateral jsonb_array_elements(d.snapshot->'records') r(record)
  where d.workspace_id=p_workspace and d.campus_id=p_campus and d.period=p_period and d.status='approved'
    and r.record->>'id'=p_staff;
  if not found then
    raise exception using errcode='40001',message='This staff member has no approved payroll for this campus and month.';
  end if;
  if net_paise<=0 then raise exception using errcode='22023',message='This staff member has no payout due.'; end if;

  insert into public.academyos_hr_payroll_payouts(
    workspace_id,campus_id,period,member_id,paid_on,reference,recorded_by,recorded_member
  ) values (p_workspace,p_campus,p_period,p_staff,p_paid_on,p_reference,p_actor,p_member)
  on conflict (workspace_id,campus_id,period,member_id) do nothing;
  if found then return; end if;

  -- An identical retry succeeds while a different receipt cannot overwrite the first.
  if exists(select 1 from public.academyos_hr_payroll_payouts
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period and member_id=p_staff
      and paid_on=p_paid_on and reference=p_reference
  ) then return; end if;
  raise exception using errcode='40001',message='This payout has already been recorded. Refresh payroll to see the payment details.';
end;
$$;

revoke execute on function public.academyos_read_hr_payroll_payouts(uuid,integer,text,text,date,date,text,integer,text),
  public.academyos_record_hr_payroll_payout(uuid,integer,uuid,text,text,date,date,text,date,text)
  from public,anon,authenticated;
grant execute on function public.academyos_read_hr_payroll_payouts(uuid,integer,text,text,date,date,text,integer,text),
  public.academyos_record_hr_payroll_payout(uuid,integer,uuid,text,text,date,date,text,date,text)
  to service_role;

notify pgrst,'reload schema';
commit;
