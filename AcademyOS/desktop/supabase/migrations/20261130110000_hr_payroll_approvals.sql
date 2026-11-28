begin;

alter table public.academyos_hr_payroll_drafts
  add column status text not null default 'draft' check (status in ('draft','submitted','returned','approved')),
  add column review_revision integer not null default 1 check (review_revision>0),
  add column submitted_by uuid references auth.users(id) on delete set null,
  add column submitted_member text,
  add column submitted_at timestamptz,
  add column decided_by uuid references auth.users(id) on delete set null,
  add column decided_at timestamptz,
  add column decision_note text not null default '' check (char_length(decision_note)<=500),
  add column snapshot jsonb,
  add constraint academyos_payroll_review_state check (
    (status in ('submitted','approved'))=(snapshot is not null)
    and (status='draft')=(submitted_at is null)
    and (status='draft')=(submitted_member is null)
    and (status in ('returned','approved'))=(decided_at is not null)
    and (status='returned')=(decision_note<>'')
  );

create index academyos_hr_payroll_review_queue
  on public.academyos_hr_payroll_drafts(workspace_id,status,period desc,campus_id)
  where status in ('submitted','approved');

-- Every changed amount invalidates the version HR is about to submit. The old write RPC also uses this guard.
create function public.academyos_guard_hr_payroll_review()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.academyos_hr_payroll_drafts set review_revision=review_revision+1
  where workspace_id=new.workspace_id and campus_id=new.campus_id and period=new.period
    and status in ('draft','returned');
  if not found then raise exception using errcode='40001',message='This payroll is locked for Director review. Refresh to check its status.'; end if;
  return null;
end;
$$;
revoke execute on function public.academyos_guard_hr_payroll_review() from public,anon,authenticated,service_role;

create trigger academyos_guard_hr_payroll_review
  after insert or update of gross_paise,extras_paise,deductions_paise on public.academyos_hr_payroll_entries
  for each row execute function public.academyos_guard_hr_payroll_review();

create function public.academyos_hr_payroll_snapshot(
  p_workspace uuid,p_config jsonb,p_campus text,p_period date,p_today date
) returns jsonb language sql stable security invoker set search_path='' as $$
  with cutoff as (
    select least(p_today,(p_period+interval '1 month - 1 day')::date) as through_day
  ), workdays as (
    select p_period+offset_day as workday from cutoff
    cross join lateral generate_series(0,through_day-p_period) offset_day
    where (p_config->'academic'->'week') ?
      (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from p_period+offset_day)::integer]
      and not exists(select 1 from jsonb_array_elements(p_config->'academic'->'holidays') h
        where h->>'date'=(p_period+offset_day)::text)
  ), approved as (
    select w.workday,l.member_id from workdays w
    cross join lateral public.academyos_hr_approved_leave_on(p_workspace,p_config,w.workday) l
  ), paid as (
    select e.*,r.current_staff,r.shared_campus,r.joined_on,r.last_working_on,
      coalesce(r.staff_name,e.staff_name) as name,coalesce(r.staff_role,e.staff_role) as role
    from public.academyos_hr_payroll_entries e
    cross join cutoff
    join public.academyos_hr_payroll_roster(p_workspace,p_config,p_campus,p_period,cutoff.through_day) r
      on r.member_id=e.member_id
    where e.workspace_id=p_workspace and e.campus_id=p_campus and e.period=p_period and e.gross_paise is not null
  ), records as (
    select e.*,counts.* from paid e
    cross join lateral (
      select count(*) filter(where l.member_id is null and a.mark='present') as present,
        count(*) filter(where l.member_id is null and a.mark='absent') as absent,
        count(*) filter(where l.member_id is not null) as approved_leave,
        count(*) filter(where e.current_staff and l.member_id is null and coalesce(a.mark,'unmarked')='unmarked') as unmarked
      from workdays w
      left join approved l on l.workday=w.workday and l.member_id=e.member_id
      left join public.academyos_hr_staff_attendance a on a.workspace_id=p_workspace and a.campus_id=p_campus
        and a.school_date=w.workday and a.member_id=e.member_id
      where (e.joined_on is null or w.workday>=e.joined_on)
        and (e.last_working_on is null or w.workday<=e.last_working_on)
    ) counts
  )
  select jsonb_build_object(
    'through',(select through_day from cutoff),
    'workdays',(select count(*) from workdays),
    'calendarReady',coalesce((p_config->'academic'->'week') ?| array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],false),
    'entries',count(*),'totalPaise',coalesce(sum(gross_paise+extras_paise-deductions_paise),0),
    'records',coalesce(jsonb_agg(jsonb_build_object(
      'id',member_id,'name',name,'role',role,'historical',not current_staff,'sharedCampus',shared_campus,
      'present',present,'absent',absent,'approvedLeave',approved_leave,'unmarked',unmarked,
      'grossPaise',gross_paise,'extrasPaise',extras_paise,'deductionsPaise',deductions_paise,'revision',revision
    ) order by lower(name),member_id),'[]')
  ) from records;
$$;
revoke execute on function public.academyos_hr_payroll_snapshot(uuid,jsonb,text,date,date)
  from public,anon,authenticated,service_role;

create function public.academyos_hr_payroll_snapshot_page(p_snapshot jsonb,p_query text,p_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select (p_snapshot-'records')||jsonb_build_object(
    'records',coalesce(jsonb_agg(record order by position) filter(where n<=20),'[]'),'hasMore',count(*)>20
  ) from (
    select record,position,row_number() over(order by position) as n from (
      select record,position from jsonb_array_elements(p_snapshot->'records') with ordinality rows(record,position)
      where strpos(lower(concat_ws(' ',record->>'name',record->>'role')),lower(p_query))>0
      order by position limit 21 offset p_page::bigint*20
    ) page
  ) visible;
$$;
revoke execute on function public.academyos_hr_payroll_snapshot_page(jsonb,text,integer) from public,anon,authenticated;

create function public.academyos_read_hr_payroll_period(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_period date,p_today date,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  result jsonb;
  draft public.academyos_hr_payroll_drafts%rowtype;
begin
  result:=public.academyos_read_hr_payroll(p_workspace,p_revision,p_member,p_campus,p_period,p_today,p_query,p_page);
  select * into draft from public.academyos_hr_payroll_drafts where workspace_id=p_workspace
    and campus_id=result->>'campusId' and period=((result->>'month')||'-01')::date;
  if draft.snapshot is not null then
    result:=result||public.academyos_hr_payroll_snapshot_page(draft.snapshot,p_query,p_page);
  end if;
  return result||jsonb_build_object(
    'status',draft.status,'reviewRevision',draft.review_revision,'decisionNote',draft.decision_note
  );
end;
$$;

create function public.academyos_read_hr_payroll_approvals(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_status text,p_campus text,p_period date,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  draft public.academyos_hr_payroll_drafts%rowtype;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload payroll approvals.'; end if;
  if p_actor is null or p_member is null or p_status is null or p_status not in ('submitted','approved')
    or (p_campus is null)<>(p_period is null) or p_page is null or p_page not between 0 and 10000 then
    raise exception using errcode='22023',message='Choose a valid payroll approval view.';
  end if;

  if p_campus is not null then
    select * into draft from public.academyos_hr_payroll_drafts
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period and status in ('submitted','approved');
    if not found then raise exception using errcode='40001',message='This payroll is no longer in the approval queue.'; end if;
    return public.academyos_hr_payroll_snapshot_page(draft.snapshot,'',p_page)||jsonb_build_object(
      'status',draft.status,'reviewRevision',draft.review_revision,
      'canDecide',draft.status='submitted' and draft.submitted_by is distinct from p_actor and draft.submitted_member<>p_member
    );
  end if;

  return (
    with page as (
      select d.*,coalesce(c.value->>'name',d.campus_id) as campus_name
      from public.academyos_hr_payroll_drafts d
      left join lateral (
        select value from jsonb_array_elements(config->'campuses') where value->>'id'=d.campus_id limit 1
      ) c on true
      where d.workspace_id=p_workspace and d.status=p_status
      order by d.period desc,d.campus_id limit 21 offset p_page::bigint*20
    ), visible as (
      select *,row_number() over(order by period desc,campus_id) n from page
    )
    select jsonb_build_object('hasMore',count(*)>20,'records',coalesce(jsonb_agg(jsonb_build_object(
      'campusId',campus_id,'campus',campus_name,'month',to_char(period,'YYYY-MM'),
      'entries',snapshot->'entries','totalPaise',snapshot->'totalPaise'
    ) order by n) filter(where n<=20),'[]')) from visible
  );
end;
$$;

create function public.academyos_review_hr_payroll(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_audience text,p_campus text,p_period date,
  p_today date,p_action text,p_expected integer,p_note text
) returns void language plpgsql security definer set search_path='' as $$
declare
  config jsonb;
  draft public.academyos_hr_payroll_drafts%rowtype;
  submission jsonb;
  next_status text;
  note text := regexp_replace(coalesce(p_note,''),'^[[:space:]]+|[[:space:]]+$','','g');
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload payroll.'; end if;
  if p_actor is null or p_member is null or p_action is null or p_action not in ('submit','return','approve')
    or p_audience is distinct from (case when p_action='submit' then 'hr' else 'director' end)
    or (p_audience='hr' and not exists(
      select 1 from public.academyos_approval_campuses(config,p_member) id where id=p_campus
    )) then raise exception using errcode='42501',message='You do not have access to this payroll action.'; end if;
  if p_period is null or p_today is null or not isfinite(p_period) or not isfinite(p_today)
    or extract(day from p_period)<>1 or p_period>date_trunc('month',p_today)::date
    or p_expected is null or p_expected not between 1 and 2147483646
    or char_length(note)>500 or (p_action='return')<>(note<>'') then
    raise exception using errcode='22023',message='Check the payroll review details.';
  end if;

  select * into draft from public.academyos_hr_payroll_drafts
  where workspace_id=p_workspace and campus_id=p_campus and period=p_period;
  if not found or (p_audience='director' and draft.status='draft') then
    raise exception using errcode='40001',message='This payroll is no longer available. Reload before continuing.';
  end if;
  if p_audience='director' and (draft.submitted_by=p_actor or draft.submitted_member=p_member) then
    raise exception using errcode='42501',message='A different Director must review this payroll.';
  end if;

  next_status:=case p_action when 'submit' then 'submitted' when 'approve' then 'approved' else 'returned' end;
  if draft.review_revision=p_expected+1 and draft.status=next_status
    and (case when p_action='submit' then draft.submitted_by else draft.decided_by end)=p_actor
    and draft.decision_note=note then return; end if;
  if draft.review_revision<>p_expected or
    (p_action='submit' and draft.status not in ('draft','returned')) or
    (p_action<>'submit' and draft.status<>'submitted') then
    raise exception using errcode='40001',message='This payroll changed. Refresh the review before continuing.';
  end if;

  if p_action='submit' then
    submission:=public.academyos_hr_payroll_snapshot(p_workspace,config,p_campus,p_period,p_today);
    if (submission->>'entries')::integer=0 then
      raise exception using errcode='22023',message='Enter at least one staff member’s pay amounts before submitting.';
    end if;
    update public.academyos_hr_payroll_drafts set status='submitted',review_revision=review_revision+1,
      snapshot=submission,submitted_by=p_actor,submitted_member=p_member,submitted_at=now(),
      decided_by=null,decided_at=null,decision_note=''
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period;
  else
    update public.academyos_hr_payroll_drafts set status=next_status,review_revision=review_revision+1,
      snapshot=case when p_action='approve' then snapshot else null end,
      decided_by=p_actor,decided_at=now(),decision_note=note
    where workspace_id=p_workspace and campus_id=p_campus and period=p_period;
  end if;
end;
$$;

revoke execute on function public.academyos_read_hr_payroll_period(uuid,integer,text,text,date,date,text,integer),
  public.academyos_read_hr_payroll_approvals(uuid,integer,uuid,text,text,text,date,integer),
  public.academyos_review_hr_payroll(uuid,integer,uuid,text,text,text,date,date,text,integer,text)
  from public,anon,authenticated;
grant execute on function public.academyos_hr_payroll_snapshot_page(jsonb,text,integer),
  public.academyos_read_hr_payroll_period(uuid,integer,text,text,date,date,text,integer),
  public.academyos_read_hr_payroll_approvals(uuid,integer,uuid,text,text,text,date,integer),
  public.academyos_review_hr_payroll(uuid,integer,uuid,text,text,text,date,date,text,integer,text)
  to service_role;

notify pgrst,'reload schema';
commit;
