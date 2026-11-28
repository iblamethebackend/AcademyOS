begin;

create table public.academyos_hr_vacancies (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 title text not null check (length(btrim(title)) between 1 and 100),
 positions integer not null check (positions between 1 and 100),
 open boolean not null default true,
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 unique(workspace_id,id)
);
create index academyos_hr_vacancies_campus on public.academyos_hr_vacancies(workspace_id,campus_id,open,created_at,id);

create table public.academyos_hr_candidates (
 id uuid primary key,
 workspace_id uuid not null,
 vacancy_id uuid not null,
 name text not null check (length(btrim(name)) between 1 and 100),
 email text not null check (length(email) between 3 and 254),
 stage text not null default 'applied'
  check (stage in ('applied','shortlisted','interview','offer_pending','offer_approved','hired','closed')),
 interview_on date,
 revision integer not null default 1 check (revision>0),
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id),
 foreign key(workspace_id,vacancy_id) references public.academyos_hr_vacancies(workspace_id,id) on delete cascade
);
create unique index academyos_hr_candidate_email on public.academyos_hr_candidates(workspace_id,vacancy_id,lower(email));
create index academyos_hr_candidate_queue on public.academyos_hr_candidates(workspace_id,stage,updated_at,id);

create table public.academyos_hr_recruitment_events (
 workspace_id uuid not null,
 candidate_id uuid not null,
 revision integer not null check (revision>0),
 action text not null check (action in ('shortlist','interview','request_offer','approve_offer','return_offer','hire','close_candidate')),
 note text not null default '' check (length(note)<=300),
 actor_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 primary key(workspace_id,candidate_id,revision),
 foreign key(workspace_id,candidate_id) references public.academyos_hr_candidates(workspace_id,id) on delete cascade
);

alter table public.academyos_hr_vacancies enable row level security;
alter table public.academyos_hr_candidates enable row level security;
alter table public.academyos_hr_recruitment_events enable row level security;
revoke all on public.academyos_hr_vacancies,public.academyos_hr_candidates,public.academyos_hr_recruitment_events
 from public,anon,authenticated,service_role;
grant select,insert,update(title,positions,open,revision,updated_by) on public.academyos_hr_vacancies to service_role;
grant select,insert,update(name,email,stage,interview_on,revision,updated_by,updated_at) on public.academyos_hr_candidates to service_role;
grant select,insert on public.academyos_hr_recruitment_events to service_role;

create function public.academyos_read_hr_recruitment(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_vacancy uuid,p_stage text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
 campus_ids text[];
 campuses jsonb;
 opening jsonb;
 records jsonb;
 more boolean;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload recruitment.'; end if;
 if p_member is null or p_view is null or p_view not in ('vacancies','candidates','offers')
    or (p_view='candidates')<>(p_vacancy is not null)
    or (p_stage is not null and (p_view<>'candidates' or p_stage not in
        ('applied','shortlisted','interview','offer_pending','offer_approved','hired','closed')))
    or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid recruitment view.';
 end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]),
  coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
 into campus_ids,campuses from jsonb_array_elements(config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(config,p_member));

 if p_view='candidates' then
  select jsonb_build_object('id',v.id,'title',v.title,'open',v.open) into opening
   from public.academyos_hr_vacancies v
   where v.workspace_id=p_workspace and v.id=p_vacancy and v.campus_id=any(campus_ids);
  if not found then raise exception using errcode='42501',message='Choose a vacancy at an assigned campus.'; end if;
 end if;

 if p_view='vacancies' then
  with visible as (
   select *,row_number() over(order by open desc,created_at desc,id) n from (
    select v.* from public.academyos_hr_vacancies v where v.workspace_id=p_workspace and v.campus_id=any(campus_ids)
    order by v.open desc,v.created_at desc,v.id limit 21 offset p_page::bigint*20
   ) page
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'campusId',v.campus_id,'title',v.title,'positions',v.positions,'open',v.open,'revision',v.revision,
   'campus',(select c->>'name' from jsonb_array_elements(campuses) c where c->>'id'=v.campus_id),
   'candidates',counts.total,'hired',counts.hired,'reserved',counts.reserved
  ) order by v.n) filter(where v.n<=20),'[]'),count(*)>20 into records,more
  from visible v
  cross join lateral (
   select count(*) total,count(*) filter(where c.stage='hired') hired,
    count(*) filter(where c.stage in ('offer_pending','offer_approved')) reserved
   from public.academyos_hr_candidates c where c.workspace_id=p_workspace and c.vacancy_id=v.id
  ) counts;
 else
  with visible as (
   select *,row_number() over(order by sort_at desc,id) n from (
    select c.*,v.title as vacancy,v.campus_id,
     case when p_view='offers' then c.updated_at else c.created_at end as sort_at
    from public.academyos_hr_candidates c join public.academyos_hr_vacancies v
     on v.workspace_id=c.workspace_id and v.id=c.vacancy_id
    where c.workspace_id=p_workspace and
     ((p_view='offers' and c.stage='offer_pending') or
      (p_view='candidates' and c.vacancy_id=p_vacancy and (p_stage is null or c.stage=p_stage)))
    order by sort_at desc,c.id limit 21 offset p_page::bigint*20
   ) page
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.name,'email',case when p_view='candidates' then c.email end,
   'stage',c.stage,'interviewOn',c.interview_on,'vacancy',c.vacancy,'vacancyId',c.vacancy_id,'revision',c.revision,
   'campus',(select a->>'name' from jsonb_array_elements(config->'campuses') a where a->>'id'=c.campus_id),
   'directorNote',case when p_view='candidates' then (
    select e.note from public.academyos_hr_recruitment_events e
    where e.workspace_id=p_workspace and e.candidate_id=c.id and e.action in ('approve_offer','return_offer')
    order by e.revision desc limit 1
   ) end
  ) order by c.n) filter(where c.n<=20),'[]'),count(*)>20 into records,more from visible c;
 end if;
 return jsonb_build_object('campuses',case when p_view='offers' then '[]'::jsonb else campuses end,
  'opening',opening,'records',records,'hasMore',more);
end;
$$;

create function public.academyos_write_hr_recruitment(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_audience text,p_action text,
 p_id uuid,p_vacancy uuid,p_expected integer,p_values jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
 opening public.academyos_hr_vacancies%rowtype;
 applicant public.academyos_hr_candidates%rowtype;
 campus text;
 label text;
 positions_count integer;
 is_open boolean;
 contact text;
 scheduled date;
 decision_note text;
 target_stage text;
 seats_used integer;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload recruitment.'; end if;
 if p_actor is null or p_member is null or p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_action is null or p_action not in ('save_vacancy','save_candidate','shortlist','interview','request_offer',
      'approve_offer','return_offer','hire','close_candidate') or p_audience is distinct from
      (case when p_action in ('approve_offer','return_offer') then 'director' else 'hr' end) then
  raise exception using errcode='42501',message='You cannot perform this recruitment action.';
 end if;

 select * into opening from public.academyos_hr_vacancies
 where workspace_id=p_workspace and id=case when p_action='save_vacancy' then p_id else p_vacancy end;
 campus:=case when p_action='save_vacancy' and opening.id is null then p_values->>'campus' else opening.campus_id end;
 if campus is null or (p_audience='hr' and not exists(
   select 1 from public.academyos_approval_campuses(config,p_member) c where c=campus
 )) then
  raise exception using errcode='42501',message='Choose a vacancy at an assigned campus.';
 end if;

 if p_action='save_vacancy' then
  label:=btrim(p_values->>'title');
  positions_count:=(p_values->>'positions')::integer;
  is_open:=(p_values->>'open')::boolean;
  if label is null or length(label) not between 1 and 100 or positions_count is null or
     positions_count not between 1 and 100 or is_open is null then
   raise exception using errcode='22023',message='Enter a vacancy title and a position count from 1 to 100.';
  end if;
  if opening.revision=1 and p_expected=0 and opening.updated_by=p_actor and opening.title=label
     and opening.positions=positions_count and opening.open=is_open and opening.campus_id=p_values->>'campus' then return; end if;
  if coalesce(opening.revision,0)<>p_expected then
   raise exception using errcode='40001',message='This vacancy changed. Reload before saving.';
  end if;
  select count(*) into seats_used from public.academyos_hr_candidates
  where workspace_id=p_workspace and vacancy_id=p_id and stage in ('offer_pending','offer_approved','hired');
  if positions_count<seats_used then
   raise exception using errcode='22023',message='Positions must cover existing offers and hires.';
  end if;
  if seats_used>0 and opening.title is distinct from label then
   raise exception using errcode='22023',message='The job title is locked once an offer is requested.';
  end if;
  if not is_open and exists(select 1 from public.academyos_hr_candidates
   where workspace_id=p_workspace and vacancy_id=p_id and stage in ('offer_pending','offer_approved')) then
   raise exception using errcode='22023',message='Resolve active offers before closing this vacancy.';
  end if;
  if opening.id is null then
   insert into public.academyos_hr_vacancies(id,workspace_id,campus_id,title,positions,open,updated_by)
   values(p_id,p_workspace,campus,label,positions_count,is_open,p_actor);
  else
   update public.academyos_hr_vacancies set title=label,positions=positions_count,open=is_open,
    revision=opening.revision+1,updated_by=p_actor where workspace_id=p_workspace and id=p_id;
  end if;
  return;
 end if;

 select * into applicant from public.academyos_hr_candidates
 where workspace_id=p_workspace and vacancy_id=p_vacancy and id=p_id;
 if p_action='save_candidate' then
  label:=btrim(p_values->>'name');
  contact:=lower(btrim(p_values->>'email'));
  if label is null or length(label) not between 1 and 100 or contact is null or length(contact) not between 3 and 254 then
   raise exception using errcode='22023',message='Enter the candidate name and email.';
  end if;
  if applicant.revision=1 and p_expected=0 and applicant.updated_by=p_actor and applicant.name=label and applicant.email=contact then
   return;
  end if;
  if coalesce(applicant.revision,0)<>p_expected then
   raise exception using errcode='40001',message='This candidate changed. Reload before saving.';
  end if;
  if applicant.stage in ('offer_pending','offer_approved','hired') then
   raise exception using errcode='22023',message='Candidate details are locked while an offer or hire is recorded.';
  end if;
  if applicant.id is null then
   if not opening.open then raise exception using errcode='22023',message='Reopen the vacancy before adding a candidate.'; end if;
   insert into public.academyos_hr_candidates(id,workspace_id,vacancy_id,name,email,updated_by)
    values(p_id,p_workspace,p_vacancy,label,contact,p_actor);
  else
   update public.academyos_hr_candidates set name=label,email=contact,revision=applicant.revision+1,
    updated_by=p_actor,updated_at=now() where workspace_id=p_workspace and id=p_id;
  end if;
  return;
 end if;

 if applicant.id is null then raise exception using errcode='42501',message='This candidate is unavailable.'; end if;
 if applicant.revision<>p_expected then
  raise exception using errcode='40001',message='This candidate changed. Reload before continuing.';
 end if;

 target_stage:=case
  when p_action='shortlist' and applicant.stage='applied' then 'shortlisted'
  when p_action='interview' and applicant.stage in ('shortlisted','interview') then 'interview'
  when p_action='request_offer' and applicant.stage='interview' then 'offer_pending'
  when p_action='approve_offer' and applicant.stage='offer_pending' then 'offer_approved'
  when p_action='return_offer' and applicant.stage='offer_pending' then 'interview'
  when p_action='hire' and applicant.stage='offer_approved' then 'hired'
  when p_action='close_candidate' and applicant.stage not in ('hired','closed') then 'closed'
 end;
 if target_stage is null or (not opening.open and p_action<>'close_candidate') then
  raise exception using errcode='22023',message='This action is unavailable at the current recruitment stage.';
 end if;
 scheduled:=case when p_action='interview' then (p_values->>'interviewOn')::date else applicant.interview_on end;
 decision_note:=coalesce(btrim(p_values->>'note'),'');
 if (p_action='interview' and scheduled is null) or (p_action='return_offer' and decision_note='') or length(decision_note)>300 then
  raise exception using errcode='22023',message='Enter the interview date or the required decision note.';
 end if;
 if p_action='request_offer' and (
  select count(*) from public.academyos_hr_candidates where workspace_id=p_workspace and vacancy_id=p_vacancy
   and stage in ('offer_pending','offer_approved','hired')
 )>=opening.positions then
  raise exception using errcode='22023',message='All positions are reserved by offers or filled by hires.';
 end if;

 update public.academyos_hr_candidates set stage=target_stage,interview_on=scheduled,revision=applicant.revision+1,
  updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and id=p_id;
 insert into public.academyos_hr_recruitment_events(workspace_id,candidate_id,revision,action,note,actor_id)
 values(p_workspace,p_id,applicant.revision+1,p_action,decision_note,p_actor);
end;
$$;

revoke execute on function public.academyos_read_hr_recruitment(uuid,integer,text,text,uuid,text,integer),
 public.academyos_write_hr_recruitment(uuid,integer,uuid,text,text,text,uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_hr_recruitment(uuid,integer,text,text,uuid,text,integer),
 public.academyos_write_hr_recruitment(uuid,integer,uuid,text,text,text,uuid,uuid,integer,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
