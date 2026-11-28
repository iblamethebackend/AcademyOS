begin;

create table public.academyos_hr_probation_events (
  workspace_id uuid not null,
  candidate_id uuid not null,
  revision integer not null check (revision > 0),
  action text not null check (action in ('schedule','extend','confirm')),
  due_on date not null check (isfinite(due_on)),
  note text not null default '' check (char_length(note) <= 500),
  recorded_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null,
  primary key (workspace_id,candidate_id,revision),
  foreign key (workspace_id,candidate_id)
    references public.academyos_hr_candidates(workspace_id,id) on delete cascade,
  check (action <> 'extend' or btrim(note) <> ''),
  check (action <> 'schedule' or note = '')
);

alter table public.academyos_hr_probation_events enable row level security;
revoke all on public.academyos_hr_probation_events from public,anon,authenticated,service_role;
grant select,insert on public.academyos_hr_probation_events to service_role;

create function public.academyos_read_hr_probation(
  p_workspace uuid,p_revision integer,p_member text,p_campus text,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  config jsonb;
  campus_ids text[];
  campuses jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload probation reviews.'; end if;
  if p_member is null or p_filter is null or p_filter not in ('open','attention','confirmed')
     or p_page is null or p_page not between 0 and 10000 then
    raise exception using errcode='22023',message='Choose a valid probation review view.';
  end if;

  select coalesce(array_agg(c->>'id'),array[]::text[]),
    coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
  into campus_ids,campuses from jsonb_array_elements(config->'campuses') c
  where c->>'id' in (select public.academyos_approval_campuses(config,p_member));
  if p_campus is not null and not (p_campus=any(campus_ids)) then
    raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;

  return (
    with hires as (
      select c.id,c.name,v.title,v.campus_id,o.joining_on,e.due_on,coalesce(e.revision,0) as revision,
        case
          when e.action='confirm' then 'confirmed'
          when e.due_on is null then 'unscheduled'
          when e.due_on<today then 'overdue'
          when e.due_on<=today+14 then 'due_soon'
          else 'scheduled'
        end as status
      from public.academyos_hr_candidates c
      join public.academyos_hr_vacancies v on v.workspace_id=c.workspace_id and v.id=c.vacancy_id
      join public.academyos_hr_onboarding o on o.workspace_id=c.workspace_id and o.candidate_id=c.id
      left join lateral (
        select revision,due_on,action from public.academyos_hr_probation_events e
        where e.workspace_id=c.workspace_id and e.candidate_id=c.id
        order by revision desc limit 1
      ) e on true
      where c.workspace_id=p_workspace and c.stage='hired' and v.campus_id=any(campus_ids)
        and (p_campus is null or v.campus_id=p_campus)
        and (o.joining_on is not null or e.revision is not null)
    ), page as (
      select *,
        case status when 'overdue' then 0 when 'due_soon' then 1 when 'unscheduled' then 2 else 3 end as priority
      from hires
      where (p_filter='open' and status<>'confirmed')
        or (p_filter='attention' and status in ('overdue','due_soon'))
        or (p_filter='confirmed' and status='confirmed')
      order by priority,due_on,joining_on,id
      limit 21 offset p_page::bigint*20
    ), display as (
      select *,row_number() over(order by priority,due_on,joining_on,id) as n from page
    )
    select jsonb_build_object(
      'campuses',campuses,'today',today,
      'overdue',(select count(*) from hires where status='overdue'),
      'dueSoon',(select count(*) from hires where status='due_soon'),
      'hasMore',(select count(*)>20 from page),
      'records',(
        select coalesce(jsonb_agg(jsonb_build_object(
          'id',d.id,'name',d.name,'job',d.title,
          'campus',(select c->>'name' from jsonb_array_elements(campuses) c where c->>'id'=d.campus_id),
          'joiningOn',d.joining_on,'dueOn',d.due_on,'status',d.status,'revision',d.revision,
          'history',(select coalesce(jsonb_agg(jsonb_build_object(
            'revision',e.revision,'action',e.action,'dueOn',e.due_on,'note',e.note,
            'date',(e.recorded_at at time zone 'Asia/Kolkata')::date
          ) order by e.revision desc),'[]') from (
            select revision,action,due_on,note,recorded_at from public.academyos_hr_probation_events
            where workspace_id=p_workspace and candidate_id=d.id order by revision desc limit 5
          ) e)
        ) order by d.n),'[]')
        from display d where d.n<=20
      )
    )
  );
end;
$$;

create function public.academyos_write_hr_probation(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_candidate uuid,p_expected integer,
  p_joining date,p_action text,p_due date,p_note text
) returns void language plpgsql security invoker set search_path='' as $$
declare
  config jsonb;
  joining date;
  latest public.academyos_hr_probation_events%rowtype;
  due date;
  note text := btrim(coalesce(p_note,''));
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select configuration into config from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for no key update;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload probation reviews.'; end if;

  select o.joining_on into joining
  from public.academyos_hr_candidates c
  join public.academyos_hr_vacancies v on v.workspace_id=c.workspace_id and v.id=c.vacancy_id
  join public.academyos_hr_onboarding o on o.workspace_id=c.workspace_id and o.candidate_id=c.id
  where c.workspace_id=p_workspace and c.id=p_candidate and c.stage='hired'
    and v.campus_id in (select public.academyos_approval_campuses(config,p_member));
  if not found or p_actor is null or p_member is null then
    raise exception using errcode='42501',message='Choose a hire at an assigned campus with an onboarding checklist.';
  end if;
  if joining is null or p_joining is distinct from joining then
    raise exception using errcode='40001',message='The joining date changed. Check onboarding and reload before saving.';
  end if;
  if p_expected is null or p_expected not between 0 and 2147483646
     or p_action is null or p_action not in ('schedule','extend','confirm')
     or (p_action='confirm' and p_due is not null)
     or (p_action<>'confirm' and (p_due is null or not isfinite(p_due) or p_due<joining))
     or char_length(note)>500 or (p_action='schedule' and note<>'')
     or (p_action='extend' and note='') then
    raise exception using errcode='22023',message='Check the review action, date and notes.';
  end if;

  select * into latest from public.academyos_hr_probation_events
  where workspace_id=p_workspace and candidate_id=p_candidate order by revision desc limit 1;
  due := coalesce(p_due,latest.due_on);

  if coalesce(latest.revision,0)<>p_expected then
    if latest.revision-1=p_expected and latest.recorded_by=p_actor
       and (latest.action,latest.due_on,latest.note) is not distinct from (p_action,due,note) then return; end if;
    raise exception using errcode='40001',message='This review changed. Reload before saving.';
  end if;
  if latest.action='confirm' then
    raise exception using errcode='22023',message='Probation has already been confirmed.';
  end if;
  if p_action<>'schedule' and (latest.revision is null or joining>today) then
    raise exception using errcode='22023',message='Schedule the review first and record a decision after the hire joins.';
  end if;
  if p_action='extend' and p_due<=greatest(today,latest.due_on) then
    raise exception using errcode='22023',message='The extended date must be after today and the current review date.';
  end if;
  if p_action='confirm' and due<joining then
    raise exception using errcode='22023',message='Update the review date to match the new joining date before recording a decision.';
  end if;
  if p_action='schedule' and due=latest.due_on then return; end if;

  insert into public.academyos_hr_probation_events(workspace_id,candidate_id,revision,action,due_on,note,recorded_by)
  values(p_workspace,p_candidate,p_expected+1,p_action,due,note,p_actor);
end;
$$;

revoke execute on function public.academyos_read_hr_probation(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_probation(uuid,integer,uuid,text,uuid,integer,date,text,date,text) from public,anon,authenticated;
grant execute on function public.academyos_read_hr_probation(uuid,integer,text,text,text,integer),
  public.academyos_write_hr_probation(uuid,integer,uuid,text,uuid,integer,date,text,date,text) to service_role;

notify pgrst,'reload schema';
commit;
