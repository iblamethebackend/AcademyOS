begin;

create table public.academyos_hr_appraisals (
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  id uuid not null,
  member_id text not null,
  staff_name text not null,
  campus_id text not null,
  period_start date not null check (isfinite(period_start)),
  period_end date not null check (isfinite(period_end) and period_end>=period_start),
  feedback text not null default '' check (length(feedback)<=2000),
  goals text not null default '' check (length(goals)<=2000),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  finalized_by uuid references auth.users(id) on delete set null,
  finalized_at timestamptz,
  revision integer not null default 1 check (revision>0),
  primary key(workspace_id,id),
  unique(workspace_id,campus_id,member_id,period_start,period_end),
  check (finalized_at is null or (btrim(feedback)<>'' and btrim(goals)<>''))
);

create index academyos_hr_appraisals_campus_idx
  on public.academyos_hr_appraisals(workspace_id,campus_id,period_end desc,id);
alter table public.academyos_hr_appraisals enable row level security;
revoke all on public.academyos_hr_appraisals from public,anon,authenticated,service_role;
grant select on public.academyos_hr_appraisals to service_role;

create function public.academyos_read_hr_appraisals(
  p_workspace uuid,p_revision integer,p_member text,p_staff text,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  scope_ids text[];
  eligible jsonb;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload appraisals.'; end if;
  if p_member is null or p_filter is null or p_filter not in ('all','draft','finalized')
     or p_page is null or p_page not between 0 and 10000 then
    raise exception using errcode='22023',message='Choose a valid appraisal view.';
  end if;
  select coalesce(array_agg(id),array[]::text[]) into scope_ids
  from public.academyos_approval_campuses(config,p_member) id;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
  into eligible from jsonb_array_elements(config->'campuses') c
  where c->>'id'=any(scope_ids)
    and c->>'id' in (select public.academyos_approval_campuses(config,p_staff))
    and p_staff<>p_member
    and exists(select 1 from jsonb_array_elements(config->'members') m where m->>'id'=p_staff and m->>'status'='Active');

  return (
    with page as (
      select a.*,coalesce(c.value->>'name','Campus') as campus_name
      from public.academyos_hr_appraisals a
      left join lateral (
        select value from jsonb_array_elements(config->'campuses') where value->>'id'=a.campus_id limit 1
      ) c on true
      where a.workspace_id=p_workspace and a.campus_id=any(scope_ids)
        and a.member_id<>p_member
        and (p_staff is null or a.member_id=p_staff)
        and (p_filter='all' or (p_filter='finalized')=(a.finalized_at is not null))
      order by a.period_end desc,a.id limit 21 offset p_page::bigint*20
    ), numbered as (
      select *,row_number() over(order by period_end desc,id) as n from page
    )
    select jsonb_build_object('eligibleCampuses',eligible,'assigned',cardinality(scope_ids)>0,'hasMore',count(*)>20,
      'records',coalesce(jsonb_agg(jsonb_build_object('id',id,'staffName',staff_name,'campus',campus_name,
        'startsOn',period_start,'endsOn',period_end,'feedback',feedback,'goals',goals,
        'finalizedOn',(finalized_at at time zone 'Asia/Kolkata')::date,'revision',revision
      ) order by n) filter(where n<=20),'[]'))
    from numbered
  );
end;
$$;

create function public.academyos_write_hr_appraisal(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_expected integer,
  p_action text,p_staff text,p_campus text,p_start date,p_end date,p_feedback text,p_goals text
) returns void language plpgsql security definer set search_path='' as $$
declare
  config jsonb;
  appraisal public.academyos_hr_appraisals%rowtype;
  person_name text;
  feedback_text text := regexp_replace(coalesce(p_feedback,''),'^[[:space:]]+|[[:space:]]+$','','g');
  goals_text text := regexp_replace(coalesce(p_goals,''),'^[[:space:]]+|[[:space:]]+$','','g');
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload appraisals.'; end if;
  if p_actor is null or p_member is null or p_id is null or p_expected is null
     or p_expected not between 0 and 2147483646 or p_action is null
     or p_action not in ('save','finalize') or length(feedback_text)>2000 or length(goals_text)>2000 then
    raise exception using errcode='22023',message='Check the appraisal details before saving.';
  end if;

  select * into appraisal from public.academyos_hr_appraisals
  where workspace_id=p_workspace and id=p_id;
  if not found then
    if p_expected<>0 or p_action<>'save' then
      raise exception using errcode='42501',message='Choose an appraisal at an assigned campus.';
    end if;
    select m->>'name' into person_name from jsonb_array_elements(config->'members') m
    where m->>'id'=p_staff and m->>'status'='Active';
    if person_name is null or p_staff=p_member or p_campus is null
       or not exists(select 1 from public.academyos_approval_campuses(config,p_member) id where id=p_campus)
       or not exists(select 1 from public.academyos_approval_campuses(config,p_staff) id where id=p_campus) then
      raise exception using errcode='42501',message='Choose an active staff member at a campus you both belong to.';
    end if;
  elsif appraisal.member_id=p_member or not exists(select 1 from public.academyos_approval_campuses(config,p_member) id where id=appraisal.campus_id) then
    raise exception using errcode='42501',message='Choose an appraisal at an assigned campus.';
  end if;

  if p_action='save' and (p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<p_start) then
    raise exception using errcode='22023',message='Enter a review period with a start date on or before its end date.';
  end if;

  if appraisal.id is null then
    insert into public.academyos_hr_appraisals(workspace_id,id,member_id,staff_name,campus_id,
      period_start,period_end,feedback,goals,created_by,updated_by)
    values(p_workspace,p_id,p_staff,person_name,p_campus,p_start,p_end,feedback_text,goals_text,p_actor,p_actor);
    return;
  end if;

  if p_action='save' and appraisal.revision=p_expected+1 and appraisal.updated_by=p_actor and appraisal.finalized_at is null
     and (appraisal.period_start,appraisal.period_end,appraisal.feedback,appraisal.goals)
         is not distinct from (p_start,p_end,feedback_text,goals_text)
     and (p_expected<>0 or (appraisal.member_id,appraisal.campus_id) is not distinct from (p_staff,p_campus)) then
    return;
  end if;
  if p_action='finalize' and appraisal.revision=p_expected+1 and appraisal.finalized_by=p_actor then
    return;
  end if;
  if appraisal.revision<>p_expected then
    raise exception using errcode='40001',message='This appraisal changed. Reload it before saving.';
  end if;
  if appraisal.finalized_at is not null then
    raise exception using errcode='22023',message='This appraisal is finalized.';
  end if;

  if p_action='finalize' then
    if btrim(appraisal.feedback)='' or btrim(appraisal.goals)='' then
      raise exception using errcode='22023',message='Save feedback and development goals before finalizing.';
    end if;
    update public.academyos_hr_appraisals set finalized_by=p_actor,finalized_at=now(),
      updated_by=p_actor,updated_at=now(),revision=revision+1
    where workspace_id=p_workspace and id=p_id;
  else
    update public.academyos_hr_appraisals set period_start=p_start,period_end=p_end,feedback=feedback_text,
      goals=goals_text,updated_by=p_actor,updated_at=now(),revision=revision+1
    where workspace_id=p_workspace and id=p_id;
  end if;
end;
$$;

revoke execute on function public.academyos_read_hr_appraisals(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_appraisal(uuid,integer,uuid,text,uuid,integer,text,text,text,date,date,text,text)
  from public,anon,authenticated;
grant execute on function public.academyos_read_hr_appraisals(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_appraisal(uuid,integer,uuid,text,uuid,integer,text,text,text,date,date,text,text)
  to service_role;

notify pgrst,'reload schema';
commit;
