begin;

create table public.academyos_it_network_outages (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null,
 service text not null check (length(btrim(service)) between 1 and 120),
 summary text not null check (length(btrim(summary)) between 1 and 500),
 started_at timestamptz not null,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 restored_at timestamptz,
 restored_by uuid,
 resolution text check (length(btrim(resolution)) between 1 and 500),
 check ((restored_at is null and restored_by is null and resolution is null) or
        (restored_at >= started_at and restored_at is not null and restored_by is not null and resolution is not null))
);

create index academyos_it_outages_by_campus
 on public.academyos_it_network_outages(workspace_id,campus_id,(restored_at is null),started_at desc,id desc);

create table public.academyos_it_backup_jobs (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null,
 name text not null check (length(btrim(name)) between 1 and 120),
 interval_hours integer not null check (interval_hours between 1 and 8760),
 revision integer not null default 1 check (revision > 0),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);

create table public.academyos_it_backup_runs (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 job_id uuid not null,
 outcome text not null check (outcome in ('succeeded','failed')),
 finished_at timestamptz not null,
 note text check (length(btrim(note)) between 1 and 500),
 recorded_by uuid not null,
 recorded_at timestamptz not null default now(),
 foreign key(workspace_id,campus_id,job_id)
  references public.academyos_it_backup_jobs(workspace_id,campus_id,id) on delete cascade
);

create index academyos_it_backup_runs_by_job
 on public.academyos_it_backup_runs(workspace_id,campus_id,job_id,finished_at desc,recorded_at desc,id desc);
create index academyos_it_backup_last_success
 on public.academyos_it_backup_runs(workspace_id,campus_id,job_id,finished_at desc) where outcome='succeeded';

alter table public.academyos_it_network_outages enable row level security;
alter table public.academyos_it_backup_jobs enable row level security;
alter table public.academyos_it_backup_runs enable row level security;
revoke all on public.academyos_it_network_outages,public.academyos_it_backup_jobs,public.academyos_it_backup_runs
 from public,anon,authenticated,service_role;
grant select,insert,update(restored_at,restored_by,resolution) on public.academyos_it_network_outages to service_role;
grant select,insert,update(name,interval_hours,revision,updated_by,updated_at) on public.academyos_it_backup_jobs to service_role;
grant select,insert on public.academyos_it_backup_runs to service_role;

create function public.academyos_read_it_network_backups(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,
 p_campus text,p_view text,p_filter text,p_job uuid,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 campuses jsonb;
 open_outages integer;
 failed_backups integer;
 overdue_backups integer;
 records jsonb;
 has_more boolean;
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_view is null or p_view not in ('outages','backups','runs')
  or p_filter is null or p_filter not in ('open','restored','all')
  or p_page is null or p_page not between 0 and 10000
  or (p_view='runs')<>(p_job is not null) then
  raise exception using errcode='22023',message='Choose a valid status view.';
 end if;
 if p_job is not null and not exists (
  select 1 from public.academyos_it_backup_jobs
  where id=p_job and workspace_id=p_workspace and campus_id=any(assigned)
 ) then
  raise exception using errcode='42501',message='Choose a backup job at an assigned campus.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
 into campuses from jsonb_array_elements(school.configuration->'campuses') c where (c->>'id')=any(assigned);

 select count(*) into open_outages from public.academyos_it_network_outages
 where workspace_id=p_workspace and campus_id=any(assigned) and restored_at is null;

 with health as materialized (
  select j.id,j.campus_id,j.name,j.revision,j.interval_hours,recent.outcome,
   recent.finished_at as last_run_at,success.finished_at as last_success_at,
   coalesce(success.finished_at,j.created_at)+make_interval(hours=>j.interval_hours) as next_due_at
  from public.academyos_it_backup_jobs j
  left join lateral (
   select r.outcome,r.finished_at from public.academyos_it_backup_runs r
   where r.workspace_id=j.workspace_id and r.campus_id=j.campus_id and r.job_id=j.id
   order by r.finished_at desc,r.recorded_at desc,r.id desc limit 1
  ) recent on true
  left join lateral (
   select r.finished_at from public.academyos_it_backup_runs r
   where r.workspace_id=j.workspace_id and r.campus_id=j.campus_id and r.job_id=j.id and r.outcome='succeeded'
   order by r.finished_at desc limit 1
  ) success on true
  where j.workspace_id=p_workspace and j.campus_id=any(assigned)
 ), visible as (
  select *, coalesce(outcome='failed',false) or next_due_at<=now() as attention
  from health where p_view='backups'
  order by attention desc,lower(name),id limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by attention desc,lower(name),id) n from visible
 )
 select (select count(*) from health where outcome='failed'),
        (select count(*) from health where next_due_at<=now()),
        coalesce(jsonb_agg(jsonb_build_object(
         'id',id,'campusId',campus_id,'name',name,'revision',revision,'intervalHours',interval_hours,
         'lastOutcome',outcome,'lastRunAt',last_run_at,'lastSuccessAt',last_success_at,
         'nextDueAt',next_due_at,'overdue',next_due_at<=now()
        ) order by n) filter(where n<=20),'[]'),count(*)>20
 into failed_backups,overdue_backups,records,has_more from numbered;

 if p_view='outages' then
  with visible as (
   select id,campus_id,service,summary,started_at,restored_at,resolution
   from public.academyos_it_network_outages
   where workspace_id=p_workspace and campus_id=any(assigned)
    and (p_filter='all' or (restored_at is null)=(p_filter='open'))
   order by started_at desc,id desc limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by started_at desc,id desc) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'campusId',campus_id,'service',service,'summary',summary,
   'startedAt',started_at,'restoredAt',restored_at,'resolution',resolution
  ) order by n) filter(where n<=20),'[]'),count(*)>20
  into records,has_more from numbered;
 elsif p_view='runs' then
  with visible as (
   select id,outcome,finished_at,note,recorded_at from public.academyos_it_backup_runs
   where workspace_id=p_workspace and campus_id=any(assigned) and job_id=p_job
   order by finished_at desc,recorded_at desc,id desc limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by finished_at desc,recorded_at desc,id desc) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'outcome',outcome,'finishedAt',finished_at,'note',note)
   order by n) filter(where n<=20),'[]'),count(*)>20
  into records,has_more from numbered;
 end if;

 return jsonb_build_object('campuses',campuses,'counts',jsonb_build_object(
  'openOutages',open_outages,'failedBackups',failed_backups,'overdueBackups',overdue_backups),
  'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_it_network_backups(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,
 p_action text,p_id uuid,p_campus text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 actual_at timestamptz:=(p_values->>'actualAt')::timestamptz;
 outage public.academyos_it_network_outages;
 job public.academyos_it_backup_jobs;
 job_name text:=p_values->>'name';
 cadence integer:=(p_values->>'intervalHours')::integer;
 expected integer:=(p_values->>'expectedRevision')::integer;
begin
 if p_id is null or p_action is null or p_action not in ('report','restore','add_job','edit_job','record_run')
  or (actual_at is not null and (not isfinite(actual_at) or actual_at>now())) then
  raise exception using errcode='22023',message='Check the status details and use a time in the past.';
 end if;

 if p_action in ('report','add_job') and (p_campus is null or not (p_campus=any(assigned))) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 case p_action
 when 'report' then
  insert into public.academyos_it_network_outages(id,workspace_id,campus_id,service,summary,started_at,created_by)
  values(p_id,p_workspace,p_campus,p_values->>'service',p_values->>'summary',coalesce(actual_at,now()),p_actor)
  on conflict(id) do nothing;
  if found or exists (
   select 1 from public.academyos_it_network_outages
   where id=p_id and workspace_id=p_workspace and campus_id=p_campus and created_by=p_actor
    and service=p_values->>'service' and summary=p_values->>'summary' and (actual_at is null or started_at=actual_at)
  ) then return; end if;
 when 'restore' then
  select * into outage from public.academyos_it_network_outages
  where id=p_id and workspace_id=p_workspace and campus_id=any(assigned) for update;
  if not found then raise exception using errcode='42501',message='Choose an outage at an assigned campus.'; end if;
  if outage.restored_at is not null then
   if outage.restored_by=p_actor and outage.resolution=p_values->>'resolution' then return; end if;
   raise exception using errcode='40001',message='This outage has already been restored. Refresh the register.';
  end if;
  update public.academyos_it_network_outages set restored_at=now(),restored_by=p_actor,resolution=p_values->>'resolution'
  where id=outage.id;
  return;
 when 'add_job' then
  insert into public.academyos_it_backup_jobs(id,workspace_id,campus_id,name,interval_hours,created_by,updated_by)
  values(p_id,p_workspace,p_campus,job_name,cadence,p_actor,p_actor)
  on conflict(id) do nothing;
  if found or exists (
   select 1 from public.academyos_it_backup_jobs
   where id=p_id and workspace_id=p_workspace and campus_id=p_campus and created_by=p_actor
    and name=job_name and interval_hours=cadence and revision=1
  ) then return; end if;
 when 'edit_job' then
  select * into job from public.academyos_it_backup_jobs
  where id=p_id and workspace_id=p_workspace and campus_id=any(assigned) for update;
  if not found then raise exception using errcode='42501',message='Choose a backup job at an assigned campus.'; end if;
  if expected is null or expected not between 1 and 2147483646 then
   raise exception using errcode='22023',message='Check the backup job revision.';
  end if;
  if job.revision<>expected then
   if job.revision=expected+1 and job.updated_by=p_actor and job.name=job_name and job.interval_hours=cadence then return; end if;
   raise exception using errcode='40001',message='This backup job changed. Refresh the register.';
  end if;
  update public.academyos_it_backup_jobs
  set name=job_name,interval_hours=cadence,revision=revision+1,updated_by=p_actor,updated_at=now()
  where id=job.id;
  return;
 when 'record_run' then
  select * into job from public.academyos_it_backup_jobs
  where id=(p_values->>'jobId')::uuid and workspace_id=p_workspace and campus_id=any(assigned) for share;
  if not found then raise exception using errcode='42501',message='Choose a backup job at an assigned campus.'; end if;
  insert into public.academyos_it_backup_runs(id,workspace_id,campus_id,job_id,outcome,finished_at,note,recorded_by)
  values(p_id,p_workspace,job.campus_id,job.id,p_values->>'outcome',coalesce(actual_at,now()),p_values->>'note',p_actor)
  on conflict(id) do nothing;
  if found or exists (
   select 1 from public.academyos_it_backup_runs
   where id=p_id and workspace_id=p_workspace and campus_id=job.campus_id and job_id=job.id and recorded_by=p_actor
    and outcome=p_values->>'outcome' and note is not distinct from (p_values->>'note')
    and (actual_at is null or finished_at=actual_at)
  ) then return; end if;
 end case;
 raise exception using errcode='23505',message='This record ID has already been used.';
end;
$$;

revoke all on function public.academyos_read_it_network_backups(uuid,integer,uuid,text,text,text,text,uuid,integer),
 public.academyos_write_it_network_backups(uuid,integer,uuid,text,text,uuid,text,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_it_network_backups(uuid,integer,uuid,text,text,text,text,uuid,integer),
 public.academyos_write_it_network_backups(uuid,integer,uuid,text,text,uuid,text,jsonb)
 to service_role;

notify pgrst, 'reload schema';
commit;
