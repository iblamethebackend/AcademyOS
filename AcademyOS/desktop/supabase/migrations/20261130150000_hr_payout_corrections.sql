begin;

create table public.academyos_hr_payroll_payout_events (
  workspace_id uuid not null,
  campus_id text not null,
  period date not null,
  member_id text not null,
  revision integer not null check (revision>0),
  action text not null check (action in ('record','correct','undo')),
  changed_by uuid references auth.users(id) on delete set null,
  changed_member text not null,
  changed_name text not null,
  changed_at timestamptz not null default clock_timestamp(),
  reason text check (reason=btrim(reason) and char_length(reason) between 1 and 500 and reason !~ '[[:cntrl:]]'),
  before_receipt jsonb,
  after_receipt jsonb,
  primary key (workspace_id,campus_id,period,member_id,revision),
  foreign key (workspace_id,campus_id,period,member_id)
    references public.academyos_hr_payroll_entries(workspace_id,campus_id,period,member_id) on delete cascade,
  check (
    (action='record' and reason is null and before_receipt is null and after_receipt is not null)
    or (action='correct' and reason is not null and before_receipt is not null and after_receipt is not null)
    or (action='undo' and reason is not null and before_receipt is not null and after_receipt is null)
  )
);

alter table public.academyos_hr_payroll_payout_events enable row level security;
revoke all on public.academyos_hr_payroll_payout_events from public,anon,authenticated,service_role;
grant select on public.academyos_hr_payroll_payout_events to service_role;

-- Present legacy receipts as an initial event. The first change persists that
-- event before changing the receipt, preserving the original recorder and date.
create view public.academyos_hr_payroll_payout_history with (security_invoker=true) as
  select * from public.academyos_hr_payroll_payout_events
  union all
  select p.workspace_id,p.campus_id,p.period,p.member_id,1,'record',p.recorded_by,p.recorded_member,
    coalesce(actor.name,p.recorded_member),p.recorded_at,null::text,null::jsonb,
    jsonb_build_object('paidOn',p.paid_on,'reference',p.reference)
  from public.academyos_hr_payroll_payouts p
  join public.academyos_workspaces w on w.id=p.workspace_id
  left join lateral (
    select item->>'name' as name from jsonb_array_elements(w.configuration->'members') item
    where item->>'id'=p.recorded_member limit 1
  ) actor on true
  where not exists (
    select 1 from public.academyos_hr_payroll_payout_events e
    where (e.workspace_id,e.campus_id,e.period,e.member_id)=(p.workspace_id,p.campus_id,p.period,p.member_id)
  );

revoke all on public.academyos_hr_payroll_payout_history from public,anon,authenticated,service_role;
grant select on public.academyos_hr_payroll_payout_history to service_role;

create function public.academyos_hr_payroll_payout_context(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,p_today date,p_staff text
) returns text language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  net_paise integer;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Refresh payroll and try again.'; end if;
  if p_member is null or p_campus is null or not exists (
    select 1 from public.academyos_approval_campuses(config,p_member) campus where campus=p_campus
  ) then raise exception using errcode='42501',message='Choose one of your assigned campuses.'; end if;
  if p_period is null or not isfinite(p_period) or extract(day from p_period)<>1
    or p_today is null or not isfinite(p_today) or p_period>date_trunc('month',p_today)::date
  then raise exception using errcode='22023',message='Choose the current month or an earlier payroll month.'; end if;

  select (r.record->>'grossPaise')::integer+(r.record->>'extrasPaise')::integer-(r.record->>'deductionsPaise')::integer
  into net_paise
  from public.academyos_hr_payroll_drafts d
  cross join lateral jsonb_array_elements(d.snapshot->'records') r(record)
  where d.workspace_id=p_workspace and d.campus_id=p_campus and d.period=p_period and d.status='approved'
    and r.record->>'id'=p_staff;
  if not found then
    raise exception using errcode='40001',message='This staff member has no approved payroll for this campus and month.';
  end if;
  if net_paise is null or net_paise<=0 then
    raise exception using errcode='22023',message='This staff member has no payout due.';
  end if;

  return coalesce((
    select item->>'name' from jsonb_array_elements(config->'members') item where item->>'id'=p_member limit 1
  ),p_member);
end;
$$;

create function public.academyos_read_hr_payroll_payout_detail(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,p_today date,p_staff text
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  perform public.academyos_hr_payroll_payout_context(p_workspace,p_revision,p_member,p_campus,p_period,p_today,p_staff);
  return (
    select jsonb_build_object(
      'revision',coalesce(max(e.revision),0),
      'receipt',(
        select jsonb_build_object('paidOn',p.paid_on,'reference',p.reference)
        from public.academyos_hr_payroll_payouts p
        where p.workspace_id=p_workspace and p.campus_id=p_campus and p.period=p_period and p.member_id=p_staff
      ),
      'history',coalesce(jsonb_agg(jsonb_build_object(
        'revision',e.revision,'action',e.action,'actor',e.changed_name,'changedAt',e.changed_at,
        'reason',e.reason,'before',e.before_receipt,'after',e.after_receipt
      ) order by e.revision desc),'[]'::jsonb)
    )
    from public.academyos_hr_payroll_payout_history e
    where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period and e.member_id=p_staff
  );
end;
$$;

create function public.academyos_change_hr_payroll_payout(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_period date,p_today date,
  p_staff text,p_action text,p_expected integer,p_paid_on date,p_reference text,p_reason text
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor_name text;
  current_revision integer;
  prior_receipt jsonb;
  next_receipt jsonb;
begin
  if p_actor is null then raise exception using errcode='42501',message='An active HR assignment is required.'; end if;
  if p_action is null or p_action not in ('record','correct','undo')
    or (p_expected is null and p_action<>'record') or p_expected<0 or p_expected>=2147483647
    or (p_action='record' and p_reason is not null)
    or (p_action<>'record' and (p_reason is null or p_reason<>btrim(p_reason)
      or char_length(p_reason) not between 1 and 500 or p_reason ~ '[[:cntrl:]]'))
  then raise exception using errcode='22023',message='Enter a reason for the payout correction.'; end if;

  if p_action='undo' then
    if p_paid_on is not null or p_reference is not null then
      raise exception using errcode='22023',message='Use the saved receipt when undoing a payment record.';
    end if;
  else
    if p_paid_on is null or not isfinite(p_paid_on) or p_paid_on>p_today
      or p_reference is null or char_length(p_reference) not between 1 and 120
      or p_reference<>btrim(p_reference) or p_reference ~ '[[:cntrl:]]'
    then raise exception using errcode='22023',message='Enter a payment date on or before today and a valid reference.'; end if;
    next_receipt:=jsonb_build_object('paidOn',p_paid_on,'reference',p_reference);
  end if;

  perform 1 from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  actor_name:=public.academyos_hr_payroll_payout_context(p_workspace,p_revision,p_member,p_campus,p_period,p_today,p_staff);
  -- Serialize all actions for this approved entry, including after its receipt is removed.
  perform 1 from public.academyos_hr_payroll_entries
  where workspace_id=p_workspace and campus_id=p_campus and period=p_period and member_id=p_staff for update;
  if not found then raise exception using errcode='40001',message='This approved payroll entry is no longer available.'; end if;

  select jsonb_build_object('paidOn',p.paid_on,'reference',p.reference) into prior_receipt
  from public.academyos_hr_payroll_payouts p
  where p.workspace_id=p_workspace and p.campus_id=p_campus and p.period=p_period and p.member_id=p_staff;
  select coalesce(max(e.revision),0) into current_revision from public.academyos_hr_payroll_payout_history e
  where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period and e.member_id=p_staff;

  -- Keep recordings from an older deployed client safe across the rollout.
  if p_expected is null and prior_receipt=next_receipt then return; end if;
  if coalesce(p_expected,0)<>current_revision then
    if p_expected is not null and exists (
      select 1 from public.academyos_hr_payroll_payout_events e
      where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period and e.member_id=p_staff
        and e.revision=p_expected+1 and e.action=p_action and e.changed_by=p_actor and e.changed_member=p_member
        and e.after_receipt is not distinct from next_receipt and e.reason is not distinct from p_reason
    ) then return; end if;
    raise exception using errcode='40001',message='This payment record changed. Reload the payment details before continuing.';
  end if;

  if (p_action='record')<>(prior_receipt is null) then
    raise exception using errcode='40001',message='This payment record changed. Reload the payment details before continuing.';
  end if;
  if p_action='correct' and prior_receipt=next_receipt then
    raise exception using errcode='22023',message='Change the payment date or reference before saving.';
  end if;

  if prior_receipt is not null and current_revision=1 then
    insert into public.academyos_hr_payroll_payout_events(
      workspace_id,campus_id,period,member_id,revision,action,changed_by,changed_member,changed_name,changed_at,after_receipt
    )
    select e.workspace_id,e.campus_id,e.period,e.member_id,e.revision,e.action,
      e.changed_by,e.changed_member,e.changed_name,e.changed_at,e.after_receipt
    from public.academyos_hr_payroll_payout_history e
    where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period and e.member_id=p_staff and e.revision=1
    on conflict (workspace_id,campus_id,period,member_id,revision) do nothing;
  end if;

  if p_action='record' then
    insert into public.academyos_hr_payroll_payouts(
      workspace_id,campus_id,period,member_id,paid_on,reference,recorded_by,recorded_member
    ) values (p_workspace,p_campus,p_period,p_staff,p_paid_on,p_reference,p_actor,p_member);
  elsif p_action='correct' then
    update public.academyos_hr_payroll_payouts set paid_on=p_paid_on,reference=p_reference
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period and member_id=p_staff;
  else
    delete from public.academyos_hr_payroll_payouts
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period and member_id=p_staff;
  end if;

  insert into public.academyos_hr_payroll_payout_events(
    workspace_id,campus_id,period,member_id,revision,action,changed_by,changed_member,changed_name,reason,before_receipt,after_receipt
  ) values (
    p_workspace,p_campus,p_period,p_staff,current_revision+1,p_action,p_actor,p_member,
    actor_name,p_reason,prior_receipt,next_receipt
  );
end;
$$;

create or replace function public.academyos_record_hr_payroll_payout(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_period date,
  p_today date,p_staff text,p_paid_on date,p_reference text
) returns void language sql security definer set search_path='' as $$
  select public.academyos_change_hr_payroll_payout(
    p_workspace,p_revision,p_actor,p_member,p_campus,p_period,p_today,p_staff,'record',null,p_paid_on,p_reference,null
  );
$$;

revoke execute on function public.academyos_hr_payroll_payout_context(uuid,integer,text,text,date,date,text),
  public.academyos_read_hr_payroll_payout_detail(uuid,integer,text,text,date,date,text),
  public.academyos_change_hr_payroll_payout(uuid,integer,uuid,text,text,date,date,text,text,integer,date,text,text)
  from public,anon,authenticated;
grant execute on function public.academyos_hr_payroll_payout_context(uuid,integer,text,text,date,date,text),
  public.academyos_read_hr_payroll_payout_detail(uuid,integer,text,text,date,date,text),
  public.academyos_change_hr_payroll_payout(uuid,integer,uuid,text,text,date,date,text,text,integer,date,text,text)
  to service_role;

notify pgrst,'reload schema';
commit;
