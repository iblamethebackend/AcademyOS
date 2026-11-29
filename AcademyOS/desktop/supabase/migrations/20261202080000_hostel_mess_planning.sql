begin;

create table public.academyos_hostel_mess_menus (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
 school_date date not null check (school_date between date '0001-01-01' and date '9999-12-31'),
 meal text not null check (meal in ('breakfast','lunch','dinner')),
 menu text not null check (length(btrim(menu)) between 1 and 1000 and menu ~ '[^[:space:]]'),
 revision integer not null default 1 check (revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,campus_id,school_date,meal)
);

alter table public.academyos_hostel_mess_menus enable row level security;
revoke all on public.academyos_hostel_mess_menus from public,anon,authenticated,service_role;
grant select,insert,update(menu,revision,updated_by,updated_at) on public.academyos_hostel_mess_menus to service_role;

create function public.academyos_read_hostel_mess_menus(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_today date,p_date date
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 menu_date date:=coalesce(p_date,p_today);
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_today is null or not isfinite(p_today) or menu_date not between date '0001-01-01' and date '9999-12-31' then
  raise exception using errcode='22023',message='Choose a valid menu date.';
 end if;

 return jsonb_build_object('today',p_today,'date',menu_date,
  'campuses',(select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name')
   order by c->>'name',c->>'id'),'[]') from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),
  'menus',(select coalesce(jsonb_agg(jsonb_build_object('campusId',m.campus_id,'meal',m.meal,'menu',m.menu,'revision',m.revision)
   order by m.campus_id,m.meal),'[]') from public.academyos_hostel_mess_menus m
   where m.workspace_id=p_workspace and m.campus_id=any(assigned) and m.school_date=menu_date)
 );
end;
$$;

create function public.academyos_save_hostel_mess_menu(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,
 p_campus text,p_today date,p_date date,p_meal text,p_menu text,p_expected integer
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 saved public.academyos_hostel_mess_menus;
begin
 if p_campus is null or not exists (
  select 1 from public.academyos_approval_campuses(school.configuration,p_member) c(id) where c.id=p_campus
 ) then raise exception using errcode='42501',message='Choose a campus assigned to you.'; end if;
 if p_today is null or not isfinite(p_today)
  or p_date is null or p_date not between date '0001-01-01' and date '9999-12-31'
  or p_meal is null or p_meal not in ('breakfast','lunch','dinner')
  or p_menu is null or length(btrim(p_menu)) not between 1 and 1000 or p_menu !~ '[^[:space:]]'
  or p_expected is null or p_expected not between 0 and 2147483646 then
  raise exception using errcode='22023',message='Choose a meal and enter a menu.';
 end if;
 if p_date<p_today then
  raise exception using errcode='40001',message='This menu date has passed. Choose today or a future date to make changes.';
 end if;

 if p_expected=0 then
  insert into public.academyos_hostel_mess_menus(workspace_id,campus_id,school_date,meal,menu,updated_by)
  values(p_workspace,p_campus,p_date,p_meal,p_menu,p_actor)
  on conflict(workspace_id,campus_id,school_date,meal) do nothing;
  if found then return; end if;
 end if;

 select * into saved from public.academyos_hostel_mess_menus m
 where m.workspace_id=p_workspace and m.campus_id=p_campus and m.school_date=p_date and m.meal=p_meal for update;
 if found and saved.menu=p_menu
  and (saved.revision=p_expected or (saved.revision=p_expected+1 and saved.updated_by=p_actor)) then return; end if;
 if saved.revision is distinct from p_expected then
  raise exception using errcode='40001',message='Another warden changed this menu. Review the latest version before saving.';
 end if;

 update public.academyos_hostel_mess_menus
 set menu=p_menu,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
 where workspace_id=p_workspace and campus_id=p_campus and school_date=p_date and meal=p_meal;
end;
$$;

revoke all on function public.academyos_read_hostel_mess_menus(uuid,integer,uuid,text,text,date,date),
 public.academyos_save_hostel_mess_menu(uuid,integer,uuid,text,text,date,date,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_hostel_mess_menus(uuid,integer,uuid,text,text,date,date),
 public.academyos_save_hostel_mess_menu(uuid,integer,uuid,text,text,date,date,text,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
