begin;
create table public.academyos_store_purchases (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 item_id uuid not null,
 quantity integer not null check(quantity between 1 and 1000000000),
 estimated_paise bigint not null check(estimated_paise between 0 and 100000000000),
 supplier text not null check(length(btrim(supplier)) between 1 and 120),
 reason text not null check(length(btrim(reason)) between 1 and 300),
 status text not null default 'requested' check(status in ('requested','approved','declined','ordered','received')),
 order_reference text,
 decision_note text,
 requested_by uuid references auth.users(id),
 revision integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,campus_id,item_id) references public.academyos_stores_items(workspace_id,campus_id,id)
);
create table public.academyos_store_purchase_events (
 id uuid primary key,
 workspace_id uuid not null,
 purchase_id uuid not null references public.academyos_store_purchases(id),
 action text not null,
 actor_id uuid not null references auth.users(id),
 note text not null,
 created_at timestamptz not null default now()
);
create index academyos_purchase_queue on public.academyos_store_purchases(workspace_id,campus_id,status,created_at desc);
alter table public.academyos_store_purchases enable row level security;
alter table public.academyos_store_purchase_events enable row level security;
revoke all on public.academyos_store_purchases,public.academyos_store_purchase_events from public,anon,authenticated,service_role;
grant select,insert,update(status,order_reference,decision_note,revision,updated_at) on public.academyos_store_purchases to service_role;
grant select,insert on public.academyos_store_purchase_events to service_role;

create function public.academyos_read_purchases(p_workspace uuid,p_revision integer,p_member text,p_view text,p_page integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare school jsonb; campuses jsonb; campus_ids text[]; records jsonb; more boolean;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload purchases.'; end if;
 if p_view not in ('facilities','finance','director') or p_page<0 or p_page>10000 then raise exception using errcode='22023',message='Choose a valid purchase view.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name)),'[]'),coalesce(array_agg(c.id),array[]::text[])
 into campuses,campus_ids from public.academyos_facilities_campuses(school,p_member,case when p_view='director' then 'summary' else 'facilities' end) c;
 with visible as (
 select p.*,i.name,i.code,i.unit from public.academyos_store_purchases p join public.academyos_stores_items i on i.id=p.item_id
 where p.workspace_id=p_workspace and p.campus_id=any(campus_ids) order by p.created_at desc,p.id limit 21 offset p_page::bigint*20
 ), numbered as (select *,row_number() over(order by created_at desc,id) n from visible)
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'campusId',p.campus_id,'itemId',p.item_id,'name',p.name,'code',p.code,'unit',p.unit,
 'quantity',p.quantity,'estimatedPaise',p.estimated_paise,'supplier',p.supplier,'reason',p.reason,'status',p.status,
 'orderReference',p.order_reference,'decisionNote',p.decision_note,'revision',p.revision,
 'history',(select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'note',e.note,'at',e.created_at) order by e.created_at),'[]')
 from public.academyos_store_purchase_events e where e.workspace_id=p_workspace and e.purchase_id=p.id)) order by n) filter(where n<=20),'[]'),count(*)>20
 into records,more from numbered p;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',more);
end; $$;

create function public.academyos_write_purchase(p_workspace uuid,p_revision integer,p_member text,p_actor uuid,p_role text,p_action text,p_id uuid,p_request uuid,p_values jsonb,p_today date)
returns void language plpgsql security invoker set search_path='' as $$
declare school jsonb; purchase public.academyos_store_purchases; item public.academyos_stores_items; campus text; target_status text;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload purchases.'; end if;
 if p_role is null or p_action is null or p_member is null or not (
 (p_role='facilities' and p_action in ('request','order','receive')) or (p_role='finance' and p_action in ('approve','decline')))
 then raise exception using errcode='42501',message='Your role cannot perform this action.'; end if;
 if p_action='request' then
 select * into item from public.academyos_stores_items where workspace_id=p_workspace and id=(p_values->>'itemId')::uuid;
 campus:=item.campus_id;
 else
 select * into purchase from public.academyos_store_purchases where workspace_id=p_workspace and id=p_id for update;
 campus:=purchase.campus_id;
 end if;
 if campus is null or not exists(select 1 from public.academyos_facilities_campuses(school,p_member,'facilities') c where c.id=campus)
 then raise exception using errcode='42501',message='This purchase belongs to an unassigned campus.'; end if;
 if exists(select 1 from public.academyos_store_purchase_events where id=p_request) then
 if exists(select 1 from public.academyos_store_purchase_events where id=p_request and workspace_id=p_workspace and purchase_id=p_id and action=p_action and actor_id=p_actor and note=p_values::text) then return; end if;
 raise exception using errcode='40001',message='This request identifier was already used. Reload purchases.';
 end if;
 if p_action='request' then
 insert into public.academyos_store_purchases(id,workspace_id,campus_id,item_id,quantity,estimated_paise,supplier,reason,requested_by)
 values(p_id,p_workspace,campus,item.id,(p_values->>'quantity')::integer,(p_values->>'estimatedPaise')::bigint,p_values->>'supplier',p_values->>'reason',p_actor);
 else
 if purchase.revision is distinct from (p_values->>'revision')::integer then raise exception using errcode='40001',message='This purchase changed. Reload before saving.'; end if;
 target_status:=case when p_action='approve' and purchase.status='requested' then 'approved'
 when p_action='decline' and purchase.status='requested' then 'declined'
 when p_action='order' and purchase.status='approved' then 'ordered'
 when p_action='receive' and purchase.status='ordered' then 'received' end;
 if target_status is null then raise exception using errcode='22023',message='This purchase is not ready for that action.'; end if;
 if p_action='order' and coalesce(length(btrim(p_values->>'note')),0)=0 then raise exception using errcode='22023',message='Enter the order reference.'; end if;
 if p_action='receive' then
 select * into item from public.academyos_stores_items where workspace_id=p_workspace and id=purchase.item_id for update;
 perform public.academyos_write_stores(p_workspace,p_revision,p_actor,p_member,'receive',p_request,
 jsonb_build_object('itemId',item.id,'quantity',purchase.quantity,'revision',item.revision,'occurredOn',p_today,'note','Purchase '||purchase.id::text||' / '||purchase.order_reference),p_today);
 end if;
 update public.academyos_store_purchases set status=target_status,revision=revision+1,updated_at=now(),
 order_reference=case when p_action='order' then p_values->>'note' else order_reference end,
 decision_note=case when p_action in ('approve','decline') then p_values->>'note' else decision_note end where id=p_id;
 end if;
 insert into public.academyos_store_purchase_events(id,workspace_id,purchase_id,action,actor_id,note)
 values(p_request,p_workspace,p_id,p_action,p_actor,p_values::text);
end; $$;
revoke execute on function public.academyos_read_purchases(uuid,integer,text,text,integer),public.academyos_write_purchase(uuid,integer,text,uuid,text,text,uuid,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_purchases(uuid,integer,text,text,integer),public.academyos_write_purchase(uuid,integer,text,uuid,text,text,uuid,uuid,jsonb,date) to service_role;
notify pgrst,'reload schema';
commit;
