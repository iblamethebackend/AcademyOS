begin;

create table public.academyos_it_software_licences (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
 software text not null check (length(btrim(software)) between 1 and 120),
 vendor text check (length(btrim(vendor)) between 1 and 120),
 seats integer check (seats between 1 and 1000000),
 expires_on date not null check (expires_on between date '0001-01-01' and date '9999-12-31'),
 archived boolean not null default false,
 revision integer not null default 1 check (revision > 0),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create index academyos_it_software_licence_expiries
 on public.academyos_it_software_licences(workspace_id,campus_id,archived,expires_on,id);

alter table public.academyos_it_software_licences enable row level security;
revoke all on public.academyos_it_software_licences from public,anon,authenticated,service_role;
grant select,insert,update(software,vendor,seats,expires_on,archived,revision,updated_by,updated_at)
 on public.academyos_it_software_licences to service_role;

create function public.academyos_read_it_software_licences(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_today date,p_filter text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 expiring integer;
 expired integer;
 records jsonb:='[]'::jsonb;
 has_more boolean:=false;
begin
 if p_campus is not null and not (p_campus=any(assigned)) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 if p_today is null or p_page is null or p_page not between 0 and 10000 or p_filter is null
  or p_filter not in ('summary','active','attention','archived') then
  raise exception using errcode='22023',message='Choose a valid licence filter.';
 end if;

 select count(*) filter(where expires_on>=p_today),count(*) filter(where expires_on<p_today)
 into expiring,expired
 from public.academyos_it_software_licences
 where workspace_id=p_workspace and campus_id=any(assigned) and (p_campus is null or campus_id=p_campus)
  and not archived and expires_on<=p_today+30;

 if p_filter<>'summary' then
  with visible as (
   select l.*
   from public.academyos_it_software_licences l
   where l.workspace_id=p_workspace and l.campus_id=any(assigned) and (p_campus is null or l.campus_id=p_campus)
    and l.archived=(p_filter='archived') and (p_filter<>'attention' or l.expires_on<=p_today+30)
   order by l.expires_on,l.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by expires_on,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',l.id,'campusId',l.campus_id,'software',l.software,'vendor',l.vendor,'seats',l.seats,
   'expiresOn',l.expires_on,'daysLeft',l.expires_on-p_today,'archived',l.archived,'revision',l.revision
  ) order by l.n) filter(where l.n<=20),'[]'),count(*)>20
  into records,has_more from numbered l;
 end if;

 return jsonb_build_object('expiring',expiring,'expired',expired,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_save_it_software_licence(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_campus text,p_expected integer,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 previous public.academyos_it_software_licences;
 software_name text:=p_values->>'software';
 vendor_name text:=p_values->>'vendor';
 seat_count integer:=(p_values->>'seats')::integer;
 expiry date:=(p_values->>'expiresOn')::date;
 is_archived boolean:=coalesce((p_values->>'archived')::boolean,false);
 target_campus text:=p_campus;
begin
 if p_expected is not null then
  select * into previous from public.academyos_it_software_licences
   where id=p_id and workspace_id=p_workspace for update;
  target_campus:=previous.campus_id;
 end if;
 if target_campus is null or not exists(
  select 1 from public.academyos_approval_campuses(school.configuration,p_member) c(id) where c.id=target_campus
 ) then raise exception using errcode='42501',message='Choose a licence at an assigned campus.'; end if;

 if p_expected is null then
  insert into public.academyos_it_software_licences(id,workspace_id,campus_id,software,vendor,seats,expires_on,created_by,updated_by)
  values(p_id,p_workspace,target_campus,software_name,vendor_name,seat_count,expiry,p_actor,p_actor)
  on conflict(id) do nothing;
  if found then return; end if;
  if exists(
   select 1 from public.academyos_it_software_licences l
   where l.id=p_id and l.workspace_id=p_workspace and l.campus_id=target_campus and l.created_by=p_actor and not l.archived
    and (l.software,l.vendor,l.seats,l.expires_on) is not distinct from (software_name,vendor_name,seat_count,expiry)
  ) then return; end if;
  raise unique_violation;
 end if;

 if (previous.software,previous.vendor,previous.seats,previous.expires_on,previous.archived)
   is not distinct from (software_name,vendor_name,seat_count,expiry,is_archived) then return; end if;
 if previous.revision is distinct from p_expected then
  raise exception using errcode='40001',message='This licence changed. Refresh and try again.';
 end if;
 update public.academyos_it_software_licences set software=software_name,vendor=vendor_name,seats=seat_count,expires_on=expiry,
  archived=is_archived,revision=revision+1,updated_by=p_actor,updated_at=now()
 where id=p_id and workspace_id=p_workspace;
end;
$$;

revoke all on function public.academyos_read_it_software_licences(uuid,integer,uuid,text,text,date,text,integer),
 public.academyos_save_it_software_licence(uuid,integer,uuid,text,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_it_software_licences(uuid,integer,uuid,text,text,date,text,integer),
 public.academyos_save_it_software_licence(uuid,integer,uuid,text,uuid,text,integer,jsonb) to service_role;

commit;
