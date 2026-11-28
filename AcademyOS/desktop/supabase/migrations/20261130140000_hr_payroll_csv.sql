begin;

-- Export the approved roster and current manual payment receipts from one read snapshot.
create function public.academyos_export_hr_payroll(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,p_today date
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  campus_name text;
  approved_snapshot jsonb;
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Refresh payroll and try again.'; end if;
  if p_member is null or p_campus is null or not exists(
    select 1 from public.academyos_approval_campuses(config,p_member) id where id=p_campus
  ) then raise exception using errcode='42501',message='Choose one of your assigned campuses.'; end if;
  if p_period is null or not isfinite(p_period) or extract(day from p_period)<>1
    or p_today is null or not isfinite(p_today) or p_period>date_trunc('month',p_today)::date
  then raise exception using errcode='22023',message='Choose the current month or an earlier payroll month.'; end if;

  select item->>'name' into campus_name from jsonb_array_elements(config->'campuses') item
  where item->>'id'=p_campus limit 1;
  select snapshot into approved_snapshot from public.academyos_hr_payroll_drafts
  where workspace_id=p_workspace and campus_id=p_campus and period=p_period and status='approved';
  if not found then
    raise exception using errcode='40001',message='Only approved payroll can be exported.';
  end if;

  return (
    select jsonb_build_object(
      'campus',coalesce(campus_name,p_campus),
      'records',coalesce(jsonb_agg(jsonb_build_object(
        'id',r.record->>'id',
        'name',r.record->>'name',
        'role',r.record->>'role',
        'netPaise',(r.record->>'grossPaise')::integer+(r.record->>'extrasPaise')::integer-(r.record->>'deductionsPaise')::integer,
        'paidOn',p.paid_on,
        'reference',p.reference
      ) order by r.position),'[]'::jsonb)
    )
    from jsonb_array_elements(approved_snapshot->'records') with ordinality r(record,position)
    left join public.academyos_hr_payroll_payouts p
      on p.workspace_id=p_workspace and p.campus_id=p_campus and p.period=p_period and p.member_id=r.record->>'id'
  );
end;
$$;

revoke execute on function public.academyos_export_hr_payroll(uuid,integer,text,text,date,date)
  from public,anon,authenticated;
grant execute on function public.academyos_export_hr_payroll(uuid,integer,text,text,date,date)
  to service_role;

notify pgrst,'reload schema';
commit;
