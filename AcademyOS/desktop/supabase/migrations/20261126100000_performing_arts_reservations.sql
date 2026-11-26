begin;

alter table public.academyos_arts_performance_links
 add column reserved_at timestamptz,
 add column reservation_revision integer not null default 0 check (reservation_revision>=0),
 add column reservation_changed_by uuid references auth.users(id) on delete set null,
 add check (reserved_at is null or (kind='asset' and removed_at is null));
grant update(reserved_at,reservation_revision,reservation_changed_by) on public.academyos_arts_performance_links to service_role;
create index academyos_arts_reserved_asset on public.academyos_arts_performance_links(workspace_id,asset_id,performance_id)
 where reserved_at is not null;

create function public.academyos_assert_arts_asset_slot(
 p_workspace uuid,p_asset uuid,p_performance uuid,p_date date,p_start time,p_end time
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 asset public.academyos_department_assets;
begin
 -- Ordinary checkout locks this same row before checking and inserting its loan.
 select a.* into asset from public.academyos_department_assets a
  where a.workspace_id=p_workspace and a.id=p_asset and a.department_key='performing-arts' for update;
 if not found then raise exception using errcode='22023',message='Choose an asset on this performance plan.'; end if;
 if asset.condition='needs_repair' then
  raise exception using errcode='40001',message=asset.name||' needs repair before it can be reserved.';
 end if;
 if exists(select 1 from public.academyos_department_asset_loans l where l.workspace_id=p_workspace and l.asset_id=p_asset
  and l.returned_on is null and l.issued_on<=p_date and l.due_on>=p_date) then
  raise exception using errcode='40001',message=asset.name||' is on loan through the performance date.';
 end if;
 if exists(select 1 from public.academyos_arts_performance_links l
  join public.academyos_arts_performances p on p.workspace_id=l.workspace_id and p.id=l.performance_id
  where l.workspace_id=p_workspace and l.asset_id=p_asset and l.reserved_at is not null and p.id<>p_performance
   and p.status='planned' and p.performance_date=p_date and p.starts_at<p_end and p.ends_at>p_start) then
  raise exception using errcode='40001',message=asset.name||' is reserved for an overlapping performance.';
 end if;
end;
$$;

create function public.academyos_set_arts_asset_reservation(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_performance uuid,p_link uuid,
 p_today date,p_reservation_revision integer,p_reserve boolean
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 performance public.academyos_arts_performances;
 link public.academyos_arts_performance_links;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the performance planner.'; end if;
 select p.* into performance from public.academyos_arts_performances p
  where p.workspace_id=p_workspace and p.id=p_performance and exists(
   select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=p.campus_id
    and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
  ) for update;
 if not found then raise exception using errcode='22023',message='Choose a performance at a campus assigned to you.'; end if;
 select l.* into link from public.academyos_arts_performance_links l
  where l.workspace_id=p_workspace and l.performance_id=p_performance and l.id=p_link
   and l.kind='asset' and l.removed_at is null for update;
 if not found then raise exception using errcode='22023',message='Choose equipment on this performance plan.'; end if;

 if (link.reserved_at is not null)=p_reserve and
   (link.reservation_revision=p_reservation_revision or
    (link.reservation_revision=p_reservation_revision+1 and link.reservation_changed_by=p_actor)) then return; end if;
 if link.reservation_revision is distinct from p_reservation_revision then
  raise exception using errcode='40001',message='This reservation changed. Refresh the performance plan.';
 end if;
 if p_reserve then
  if performance.status<>'planned' or performance.performance_date<p_today then
   raise exception using errcode='40001',message='Only upcoming performances can hold equipment.';
  end if;
  perform public.academyos_assert_arts_asset_slot(p_workspace,link.asset_id,performance.id,performance.performance_date,
   performance.starts_at,performance.ends_at);
 else
  perform 1 from public.academyos_department_assets a where a.workspace_id=p_workspace and a.id=link.asset_id for update;
 end if;
 update public.academyos_arts_performance_links set reserved_at=case when p_reserve then now() end,
  reservation_revision=reservation_revision+1,reservation_changed_by=p_actor where id=link.id;
end;
$$;

create function public.academyos_guard_arts_asset_loan()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare
 booked_on date;
begin
 if new.department_key<>'performing-arts' or new.returned_on is not null then return new; end if;
 perform 1 from public.academyos_department_assets a where a.workspace_id=new.workspace_id and a.id=new.asset_id for update;
 select min(p.performance_date) into booked_on from public.academyos_arts_performance_links l
  join public.academyos_arts_performances p on p.workspace_id=l.workspace_id and p.id=l.performance_id
  where l.workspace_id=new.workspace_id and l.asset_id=new.asset_id and l.reserved_at is not null
   and p.status='planned' and p.performance_date between new.issued_on and new.due_on;
 if booked_on is not null then
  raise exception using errcode='40001',message='This asset is reserved on '||booked_on::text||'. Choose a return date before the reservation.';
 end if;
 return new;
end;
$$;
create trigger academyos_arts_asset_loan_reservations before insert on public.academyos_department_asset_loans
 for each row execute function public.academyos_guard_arts_asset_loan();

create function public.academyos_update_arts_reservation_slots()
returns trigger language plpgsql security invoker set search_path=''
as $$
declare
 held record;
begin
 if new.status<>'planned' then
  perform a.id from public.academyos_arts_performance_links l join public.academyos_department_assets a
   on a.workspace_id=l.workspace_id and a.id=l.asset_id
   where l.workspace_id=old.workspace_id and l.performance_id=old.id and l.reserved_at is not null
   order by a.id for update of a;
  update public.academyos_arts_performance_links set reserved_at=null,reservation_revision=reservation_revision+1,
   reservation_changed_by=new.updated_by where workspace_id=old.workspace_id and performance_id=old.id and reserved_at is not null;
 elsif (new.performance_date,new.starts_at,new.ends_at) is distinct from (old.performance_date,old.starts_at,old.ends_at) then
  -- Lock assets in a consistent order when a performance moves with several reservations.
  for held in select asset_id from public.academyos_arts_performance_links
   where workspace_id=old.workspace_id and performance_id=old.id and reserved_at is not null order by asset_id
  loop
   perform public.academyos_assert_arts_asset_slot(old.workspace_id,held.asset_id,old.id,new.performance_date,new.starts_at,new.ends_at);
  end loop;
 end if;
 return new;
end;
$$;
create trigger academyos_arts_performance_reservation_slots
 before update of status,performance_date,starts_at,ends_at on public.academyos_arts_performances
 for each row execute function public.academyos_update_arts_reservation_slots();

create function public.academyos_release_removed_arts_reservation()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if new.removed_at is not null and old.reserved_at is not null then
  perform 1 from public.academyos_department_assets a where a.workspace_id=old.workspace_id and a.id=old.asset_id for update;
  new.reserved_at:=null;
  new.reservation_revision:=old.reservation_revision+1;
  new.reservation_changed_by:=new.removed_by;
 end if;
 return new;
end;
$$;
create trigger academyos_arts_release_removed_reservation before update of removed_at on public.academyos_arts_performance_links
 for each row execute function public.academyos_release_removed_arts_reservation();

create function public.academyos_read_arts_performances_with_reservations(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_today date,p_id uuid,p_kind text,p_query text,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 result jsonb;
 records jsonb;
begin
 result:=public.academyos_read_arts_performances(p_workspace,p_revision,p_member,p_view,p_today,p_id,p_kind,p_query,p_page);
 if p_view<>'plan' then return result; end if;
 select coalesce(jsonb_agg(entry.value || jsonb_build_object('reserved',
   l.reserved_at is not null and p.status='planned' and p.performance_date>=p_today,
   'reservationRevision',l.reservation_revision) order by entry.ordinality),'[]') into records
 from jsonb_array_elements(result->'records') with ordinality entry
 join public.academyos_arts_performance_links l on l.workspace_id=p_workspace and l.id=(entry.value->>'id')::uuid
 join public.academyos_arts_performances p on p.workspace_id=l.workspace_id and p.id=l.performance_id;
 return result || jsonb_build_object('records',records);
end;
$$;

create function public.academyos_read_department_assets_with_reservations(
 p_workspace uuid,p_revision integer,p_department text,p_member text,p_view text,p_page integer,p_query text,
 p_today date,p_campus text,p_kind text
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 result jsonb;
 records jsonb;
begin
 result:=public.academyos_read_department_assets(p_workspace,p_revision,p_department,p_member,p_view,p_page,p_query,p_today,p_campus,p_kind);
 if p_department<>'performing-arts' or p_view not in ('assets','repairs') then return result; end if;
 select coalesce(jsonb_agg(entry.value || jsonb_build_object('nextReservedOn',holds.next_date) order by entry.ordinality),'[]') into records
 from jsonb_array_elements(result->'records') with ordinality entry
 left join lateral (
  select min(p.performance_date) as next_date from public.academyos_arts_performance_links l
  join public.academyos_arts_performances p on p.workspace_id=l.workspace_id and p.id=l.performance_id
  where l.workspace_id=p_workspace and l.asset_id=(entry.value->>'id')::uuid and l.reserved_at is not null
   and p.status='planned' and p.performance_date>=p_today
 ) holds on true;
 return result || jsonb_build_object('records',records);
end;
$$;

revoke all on function public.academyos_assert_arts_asset_slot(uuid,uuid,uuid,date,time,time),
 public.academyos_set_arts_asset_reservation(uuid,integer,uuid,text,uuid,uuid,date,integer,boolean),
 public.academyos_guard_arts_asset_loan(),public.academyos_update_arts_reservation_slots(),
 public.academyos_release_removed_arts_reservation(),
 public.academyos_read_arts_performances_with_reservations(uuid,integer,text,text,date,uuid,text,text,integer),
 public.academyos_read_department_assets_with_reservations(uuid,integer,text,text,text,integer,text,date,text,text)
 from public,anon,authenticated;
grant execute on function public.academyos_assert_arts_asset_slot(uuid,uuid,uuid,date,time,time),
 public.academyos_set_arts_asset_reservation(uuid,integer,uuid,text,uuid,uuid,date,integer,boolean),
 public.academyos_guard_arts_asset_loan(),public.academyos_update_arts_reservation_slots(),
 public.academyos_release_removed_arts_reservation(),
 public.academyos_read_arts_performances_with_reservations(uuid,integer,text,text,date,uuid,text,text,integer),
 public.academyos_read_department_assets_with_reservations(uuid,integer,text,text,text,integer,text,date,text,text)
 to service_role;

commit;
