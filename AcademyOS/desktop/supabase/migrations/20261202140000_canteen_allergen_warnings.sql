begin;

alter table public.academyos_care_alerts add column canteen_allergens text[]
  check (public.academyos_valid_canteen_allergens(canteen_allergens));
alter table public.academyos_care_alert_audit drop constraint academyos_care_alert_audit_purpose_check;
alter table public.academyos_care_alert_audit add constraint academyos_care_alert_audit_purpose_check
  check (purpose in ('medical_read','teacher_read','publish','withdraw','classify_allergens'));

alter table public.academyos_canteen_orders
  add column student_id text check (length(student_id) between 1 and 64),
  add column menu_date date check (menu_date between date '0001-01-01' and date '9999-12-31'),
  add constraint academyos_canteen_student_menu_date check ((student_id is null)=(menu_date is null));

create table public.academyos_canteen_allergen_access_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null,
  actor_id uuid not null,
  purpose text not null check (purpose in ('student_lookup','record_order','update_order')),
  order_id uuid,
  student_ids text[] not null,
  alert_ids uuid[] not null default '{}',
  review_signature text,
  occurred_at timestamptz not null default clock_timestamp()
);
create index academyos_canteen_allergen_access_scope
  on public.academyos_canteen_allergen_access_log(workspace_id,campus_id,occurred_at desc);
alter table public.academyos_canteen_allergen_access_log enable row level security;
revoke all on public.academyos_canteen_allergen_access_log from public,anon,authenticated,service_role;

create function public.academyos_classify_care_alert_allergens(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text,
  p_id uuid,p_allergens text[],p_expected text[]
)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.academyos_care_alert_medical_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
  if p_id is null or not public.academyos_valid_canteen_allergens(p_allergens) then
    raise exception using errcode='22023',message='Choose valid Canteen allergen labels.';
  end if;
  update public.academyos_care_alerts set canteen_allergens=p_allergens
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus and student_id=p_student
    and withdrawn_at is null and canteen_allergens is not distinct from p_expected;
  if not found then
    raise exception using errcode='40001',message='This care alert changed. Refresh care alerts and try again.';
  end if;
  insert into public.academyos_care_alert_audit(workspace_id,alert_id,actor_id,purpose)
  values(p_workspace,p_id,p_actor,'classify_allergens');
end;
$$;

create or replace function public.academyos_read_medical_care_alerts(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 result jsonb;
begin
 perform public.academyos_care_alert_medical_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid care alerts page.';
 end if;
 with selected as materialized (
  select id,title,instructions,canteen_allergens,created_at
  from public.academyos_care_alerts
  where workspace_id=p_workspace and campus_id=p_campus and student_id=p_student and withdrawn_at is null
  order by created_at desc,id limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by created_at desc,id) n from selected
 ), logged as (
  insert into public.academyos_care_alert_audit(workspace_id,alert_id,actor_id,purpose)
  select p_workspace,id,p_actor,'medical_read' from numbered where n<=20 order by id
  returning alert_id
 )
 select jsonb_build_object(
  'records',coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'instructions',a.instructions,'canteenAllergens',a.canteen_allergens) order by a.n),'[]'::jsonb),
  'hasMore',(select count(*)>20 from numbered))
 into result from numbered a join logged l on l.alert_id=a.id;
 return result;
end;
$$;

create function public.academyos_canteen_allergen_scope(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text
)
returns jsonb language plpgsql set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_scope(p_workspace,p_revision,p_actor,p_member);
begin
  if not exists (select 1 from public.academyos_approval_campuses(config,p_member) c(id) where c.id=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  return config;
end;
$$;

create function public.academyos_find_canteen_order_students(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_query text
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_allergen_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  query text:=lower(btrim(p_query));
  result jsonb;
  student_ids text[];
begin
  if query is null or length(query) not between 2 and 100 or query ~ '[[:cntrl:]]' then
    raise exception using errcode='22023',message='Enter at least two characters to find a student.';
  end if;
  with found_students as (
    select s->>'id' as id,s->>'name' as name,s->>'admissionNo' as reference
    from jsonb_array_elements(config->'students') s
    where (strpos(lower(s->>'name'),query)>0 or strpos(lower(s->>'admissionNo'),query)>0)
      and public.academyos_certificate_campus(config,s->>'id')->>'id'=p_campus
    order by lower(s->>'name'),s->>'id' limit 12
  )
  select coalesce(jsonb_agg(to_jsonb(found_students) order by lower(name),id),'[]'),
    coalesce(array_agg(id order by id),array[]::text[])
  into result,student_ids from found_students;

  insert into public.academyos_canteen_allergen_access_log(workspace_id,campus_id,actor_id,purpose,student_ids)
  values(p_workspace,p_campus,p_actor,'student_lookup',student_ids);
  return result;
end;
$$;

-- Internal to the checked order RPCs. Never exposes free-text alerts or health profiles.
create function public.academyos_review_canteen_order(
  p_config jsonb,p_workspace uuid,p_actor uuid,p_campus text,p_order uuid,p_student text,
  p_menu_date date,p_items jsonb,p_status text,p_prior_review uuid
)
returns jsonb language plpgsql set search_path=''
as $$
declare
  active_alert_ids uuid[];
  allergy_labels text[];
  unclassified boolean;
  result jsonb;
  signature text;
  accepted boolean;
  new_review uuid;
  reason text:=case when p_status is null then 'record_order' else 'update_order' end;
begin
  if (public.academyos_certificate_campus(p_config,p_student)->>'id') is distinct from p_campus
    or not exists (select 1 from jsonb_array_elements(p_config->'students') s where s->>'id'=p_student) then
    raise exception using errcode='42501',message='This student is no longer on the selected campus roster.';
  end if;

  select coalesce(array_agg(distinct a.id order by a.id),array[]::uuid[]),
    coalesce(array_agg(distinct label order by label) filter (where label is not null),array[]::text[]),
    coalesce(bool_or(a.canteen_allergens is null),false)
  into active_alert_ids,allergy_labels,unclassified
  from public.academyos_care_alerts a left join lateral unnest(a.canteen_allergens) label on true
  where a.workspace_id=p_workspace and a.campus_id=p_campus and a.student_id=p_student and a.withdrawn_at is null;

  -- Compare exact, case-insensitive menu names. Multiple recipes with the same name require a label check.
  with line_reviews as (
    select item.ordinality as position,item.value->>'name' as name,menu.matching,
      menu.dish_count<>1 or menu.unlabelled as unverified
    from jsonb_array_elements(p_items) with ordinality item
    cross join lateral (
      select count(distinct d.id) as dish_count,coalesce(bool_or(d.allergens is null),false) as unlabelled,
        coalesce(array_agg(distinct label order by label) filter (where label=any(allergy_labels)),array[]::text[]) as matching
      from public.academyos_canteen_dishes d left join lateral unnest(d.allergens) label on true
      where d.workspace_id=p_workspace and d.campus_id=p_campus and d.school_date=p_menu_date
        and lower(d.name)=lower(item.value->>'name') and d.archived_at is null
    ) menu
  )
  select jsonb_build_object('unclassified',unclassified,'items',coalesce(jsonb_agg(jsonb_build_object(
    'position',position,'name',name,'matches',matching,'unverified',unverified
  ) order by position) filter (where unverified or cardinality(matching)>0),'[]'))
  into result from line_reviews;

  signature:=md5(jsonb_build_array(p_menu_date,p_status,p_items,active_alert_ids,result)::text);
  select exists (select 1 from public.academyos_canteen_allergen_access_log l
    where l.id=p_prior_review and l.workspace_id=p_workspace and l.campus_id=p_campus and l.actor_id=p_actor
      and l.order_id=p_order and l.purpose=reason and l.student_ids=array[p_student]
      and l.review_signature=signature and l.occurred_at>=clock_timestamp()-interval '10 minutes')
  into accepted;

  insert into public.academyos_canteen_allergen_access_log(
    workspace_id,campus_id,actor_id,purpose,order_id,student_ids,alert_ids,review_signature
  ) values(p_workspace,p_campus,p_actor,reason,p_order,array[p_student],active_alert_ids,signature)
  returning id into new_review;

  if accepted then return null; end if;
  return result||jsonb_build_object('id',new_review);
end;
$$;

create function public.academyos_record_student_canteen_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_reference text,p_items jsonb,p_student text,p_today date,p_prior_review uuid
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_allergen_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  review jsonb;
begin
  if p_id is null or length(p_student) not between 1 and 64 or p_student is null
    or p_today is null or p_today not between date '0001-01-01' and date '9999-12-31'
    or p_reference is null or length(p_reference) not between 1 and 100
    or p_reference<>btrim(p_reference) or p_reference ~ '[[:cntrl:]]'
    or not public.academyos_valid_canteen_order_items(p_items) then
    raise exception using errcode='22023',message='Enter a student, order reference and valid item quantities.';
  end if;

  if exists (select 1 from public.academyos_canteen_orders o where o.id=p_id and o.workspace_id=p_workspace
    and o.campus_id=p_campus and o.created_by=p_actor and o.student_id=p_student
    and o.reference=p_reference and o.items=p_items) then return '{"saved":true}'; end if;

  review:=public.academyos_review_canteen_order(
    config,p_workspace,p_actor,p_campus,p_id,p_student,p_today,p_items,null,p_prior_review);
  if review is not null then return jsonb_build_object('saved',false,'review',review); end if;

  insert into public.academyos_canteen_orders(id,workspace_id,campus_id,reference,items,created_by,updated_by,student_id,menu_date)
  values(p_id,p_workspace,p_campus,p_reference,p_items,p_actor,p_actor,p_student,p_today) on conflict(id) do nothing;
  if found or exists (select 1 from public.academyos_canteen_orders o
    where o.id=p_id and o.workspace_id=p_workspace and o.campus_id=p_campus and o.created_by=p_actor
      and o.student_id=p_student and o.reference=p_reference and o.items=p_items) then return '{"saved":true}'; end if;
  raise exception using errcode='40001',message='This order could not be recorded. Reopen the form and try again.';
end;
$$;

create function public.academyos_set_canteen_order_status(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_status text,p_prior_review uuid,p_legacy boolean default false
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_allergen_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  saved public.academyos_canteen_orders;
  review jsonb;
begin
  if p_id is null or p_expected is null or p_expected not between 1 and 2147483646
    or p_status is null or p_status not in ('pending','preparing','ready','completed','cancelled') then
    raise exception using errcode='22023',message='Choose a valid order status.';
  end if;
  select * into saved from public.academyos_canteen_orders
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
    raise exception using errcode='40001',message='This order is no longer in this queue. Refresh the order list.';
  end if;
  if saved.status=p_status and (
    saved.revision=p_expected or (saved.revision=p_expected+1 and saved.updated_by=p_actor)
  ) then return '{"saved":true}'; end if;
  if saved.revision<>p_expected then
    raise exception using errcode='40001',message='This order changed. Refresh the list and review its latest status.';
  end if;
  if saved.status in ('completed','cancelled') then
    raise exception using errcode='40001',message='This order is closed.';
  end if;

  if saved.student_id is not null and p_status in ('preparing','ready','completed') then
    if p_legacy then raise exception using errcode='40001',message='Reload Canteen to review this order’s allergen warnings.'; end if;
    review:=public.academyos_review_canteen_order(
      config,p_workspace,p_actor,p_campus,p_id,saved.student_id,saved.menu_date,saved.items,p_status,p_prior_review);
    if review is not null then return jsonb_build_object('saved',false,'review',review); end if;
  end if;

  update public.academyos_canteen_orders
  set status=p_status,revision=saved.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=saved.id;
  return '{"saved":true}';
end;
$$;

-- Previous deployments may continue to update unlinked orders during the rollout.
create or replace function public.academyos_update_canteen_order_status(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_status text
)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  perform public.academyos_set_canteen_order_status(
    p_workspace,p_revision,p_actor,p_member,p_campus,p_id,p_expected,p_status,null,true);
end;
$$;

revoke all on function public.academyos_classify_care_alert_allergens(uuid,integer,uuid,text,text,text,uuid,text[],text[]),
  public.academyos_canteen_allergen_scope(uuid,integer,uuid,text,text),
  public.academyos_find_canteen_order_students(uuid,integer,uuid,text,text,text),
  public.academyos_review_canteen_order(jsonb,uuid,uuid,text,uuid,text,date,jsonb,text,uuid),
  public.academyos_record_student_canteen_order(uuid,integer,uuid,text,text,uuid,text,jsonb,text,date,uuid),
  public.academyos_set_canteen_order_status(uuid,integer,uuid,text,text,uuid,integer,text,uuid,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_classify_care_alert_allergens(uuid,integer,uuid,text,text,text,uuid,text[],text[]),
  public.academyos_find_canteen_order_students(uuid,integer,uuid,text,text,text),
  public.academyos_record_student_canteen_order(uuid,integer,uuid,text,text,uuid,text,jsonb,text,date,uuid),
  public.academyos_set_canteen_order_status(uuid,integer,uuid,text,text,uuid,integer,text,uuid,boolean)
  to service_role;

notify pgrst,'reload schema';
commit;
