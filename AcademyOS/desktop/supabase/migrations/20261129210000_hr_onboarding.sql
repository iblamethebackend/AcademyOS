begin;

create table public.academyos_hr_onboarding (
 workspace_id uuid not null,
 candidate_id uuid not null,
 joining_on date,
 paperwork boolean not null default false,
 checks boolean not null default false,
 induction boolean not null default false,
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 primary key(workspace_id,candidate_id),
 foreign key(workspace_id,candidate_id) references public.academyos_hr_candidates(workspace_id,id) on delete cascade
);
alter table public.academyos_hr_onboarding enable row level security;
revoke all on public.academyos_hr_onboarding from public,anon,authenticated,service_role;
grant select,insert,update(joining_on,paperwork,checks,induction,revision,updated_at,updated_by)
 on public.academyos_hr_onboarding to service_role;

create function public.academyos_read_hr_onboarding(
 p_workspace uuid,p_revision integer,p_member text,p_campus text,p_filter text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
 campus_ids text[];
 campuses jsonb;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload onboarding.'; end if;
 if p_member is null or p_filter is null or p_filter not in ('in_progress','complete','all')
    or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid onboarding view.';
 end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]),
  coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
 into campus_ids,campuses from jsonb_array_elements(config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(config,p_member));
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 return (
  with hired as (
   select c.id,c.name,c.email,c.updated_at as hired_at,v.title,v.campus_id,o.joining_on,
    coalesce(o.paperwork,false) as paperwork,coalesce(o.checks,false) as checks,coalesce(o.induction,false) as induction,
    coalesce(o.revision,0) as revision,
    num_nonnulls(o.joining_on)+coalesce(o.paperwork::integer+o.checks::integer+o.induction::integer,0) as steps
   from public.academyos_hr_candidates c
   join public.academyos_hr_vacancies v on v.workspace_id=c.workspace_id and v.id=c.vacancy_id
   left join public.academyos_hr_onboarding o on o.workspace_id=c.workspace_id and o.candidate_id=c.id
   where c.workspace_id=p_workspace and c.stage='hired' and v.campus_id=any(campus_ids)
    and (p_campus is null or v.campus_id=p_campus)
  ), visible as (
   select *,row_number() over(order by hired_at desc,id) n from (
    select * from hired where p_filter='all' or (p_filter='complete')=(steps=4)
    order by hired_at desc,id limit 21 offset p_page::bigint*20
   ) page
  ), rows as (
   select h.n,jsonb_build_object(
    'id',h.id,'name',h.name,'job',h.title,
    'campus',(select c->>'name' from jsonb_array_elements(campuses) c where c->>'id'=h.campus_id),
    'joiningOn',h.joining_on,'paperwork',h.paperwork,'checks',h.checks,'induction',h.induction,
    'steps',h.steps,'revision',h.revision,
    'access',case
     when member.value is null then 'not_on_roster'
     when member.value->>'status'='Revoked' or i.status='revoked' then 'revoked'
     when member.value->>'status'='Active' and i.status='accepted' and i.user_id is not null then 'accepted'
     when i.status='pending' and i.delivery_status='failed' then 'delivery_failed'
     when i.status='pending' and i.expires_at<=now() then 'expired'
     when i.status='pending' then 'pending'
     else 'needs_invite'
    end
   ) item
   from visible h
   left join lateral (
    select m.value from jsonb_array_elements(config->'members') m
    where lower(m.value->>'email')=h.email and h.campus_id in
      (select public.academyos_approval_campuses(config,m.value->>'id'))
    order by (m.value->>'status'='Active') desc,m.value->>'id' limit 1
   ) member on true
   left join public.academyos_invitations i on i.workspace_id=p_workspace
    and i.member_id=member.value->>'id' and i.email=h.email
   where h.n<=20
  )
  select jsonb_build_object('campuses',campuses,'hasMore',(select count(*)>20 from visible),
   'records',(select coalesce(jsonb_agg(item order by n),'[]') from rows),
   'inProgress',(select count(*) from hired where steps<4),'complete',(select count(*) from hired where steps=4))
 );
end;
$$;

create function public.academyos_write_hr_onboarding(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_candidate uuid,p_expected integer,
 p_joining date,p_paperwork boolean,p_checks boolean,p_induction boolean
) returns void language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
 existing public.academyos_hr_onboarding%rowtype;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload onboarding.'; end if;
 if p_actor is null or p_member is null or not exists(
  select 1 from public.academyos_hr_candidates c join public.academyos_hr_vacancies v
   on v.workspace_id=c.workspace_id and v.id=c.vacancy_id
  where c.workspace_id=p_workspace and c.id=p_candidate and c.stage='hired'
   and v.campus_id in (select public.academyos_approval_campuses(config,p_member))
 ) then
  raise exception using errcode='42501',message='Choose a recorded hire at an assigned campus.';
 end if;
 if p_expected is null or p_expected not between 0 and 2147483646
    or p_paperwork is null or p_checks is null or p_induction is null then
  raise exception using errcode='22023',message='Check the onboarding details before saving.';
 end if;

 select * into existing from public.academyos_hr_onboarding
 where workspace_id=p_workspace and candidate_id=p_candidate;
 if coalesce(existing.revision,0)<>p_expected then
  if existing.revision-1=p_expected and existing.updated_by=p_actor and
     (existing.joining_on,existing.paperwork,existing.checks,existing.induction)
     is not distinct from (p_joining,p_paperwork,p_checks,p_induction) then return; end if;
  raise exception using errcode='40001',message='This checklist changed. Reload before saving.';
 end if;
 insert into public.academyos_hr_onboarding(workspace_id,candidate_id,joining_on,paperwork,checks,induction,updated_by)
 values(p_workspace,p_candidate,p_joining,p_paperwork,p_checks,p_induction,p_actor)
 on conflict(workspace_id,candidate_id) do update set
  joining_on=excluded.joining_on,paperwork=excluded.paperwork,checks=excluded.checks,induction=excluded.induction,
  updated_by=p_actor,updated_at=now(),revision=academyos_hr_onboarding.revision+1;
end;
$$;

revoke execute on function public.academyos_read_hr_onboarding(uuid,integer,text,text,text,integer),
 public.academyos_write_hr_onboarding(uuid,integer,uuid,text,uuid,integer,date,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.academyos_read_hr_onboarding(uuid,integer,text,text,text,integer),
 public.academyos_write_hr_onboarding(uuid,integer,uuid,text,uuid,integer,date,boolean,boolean,boolean) to service_role;

notify pgrst,'reload schema';
commit;
