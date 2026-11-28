begin;

create index academyos_hr_payroll_staff_periods
  on public.academyos_hr_payroll_entries(workspace_id,member_id,period desc)
  where gross_paise is not null;

-- The API supplies the member from the authenticated staff membership.
-- Read only that member's immutable row from an approved payroll snapshot.
create function public.academyos_read_hr_payslips(
  p_workspace uuid,p_revision integer,p_member text,p_period date,p_page integer
) returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'payslips',coalesce(jsonb_agg(slip order by period desc) filter(where ordinal<=12),'[]'::jsonb),
    'hasMore',count(period)>12
  )
  from public.academyos_workspaces w
  left join lateral (
    select page.*,row_number() over(order by page.period desc) as ordinal
    from (
      select e.period,jsonb_build_object(
        'month',to_char(e.period,'YYYY-MM'),
        'approvedAt',d.decided_at,
        'school',w.school_name,
        'campus',coalesce(campus.name,e.campus_id),
        'name',record->>'name',
        'role',record->>'role',
        'grossPaise',record->'grossPaise',
        'extrasPaise',record->'extrasPaise',
        'deductionsPaise',record->'deductionsPaise'
      ) as slip
      from public.academyos_hr_payroll_entries e
      join public.academyos_hr_payroll_drafts d using(workspace_id,campus_id,period)
      cross join lateral jsonb_array_elements(d.snapshot->'records') as rows(record)
      left join lateral (
        select item->>'name' as name
        from jsonb_array_elements(w.configuration->'campuses') item
        where item->>'id'=e.campus_id
        limit 1
      ) campus on true
      where e.workspace_id=w.id and e.member_id=p_member and e.gross_paise is not null
        and d.status='approved' and record->>'id'=p_member
        and (p_period is null or e.period=p_period)
      order by e.period desc
      limit 13 offset p_page::bigint*12
    ) page
  ) slips on true
  where w.id=p_workspace and w.revision=p_revision
  group by w.id;
$$;

revoke execute on function public.academyos_read_hr_payslips(uuid,integer,text,date,integer)
  from public,anon,authenticated;
grant execute on function public.academyos_read_hr_payslips(uuid,integer,text,date,integer)
  to service_role;

commit;
