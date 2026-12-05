-- Platform admin functions. All are SECURITY DEFINER, service-role only, and re-check
-- the acting admin's role inside the database (defence in depth behind the server routes).
begin;

create or replace function public.academyos_platform_can(p_role text, p_action text) returns boolean
language sql immutable set search_path='' as $$
 select case
  when p_role = 'super_admin' then true
  when p_role = 'billing' then p_action like 'plan.%' or p_action like 'subscription.%' or p_action like 'invoice.%'
   or p_action in ('tenant.change_plan','tenant.extend_trial','tenant.note_add','tenant.export')
  when p_role = 'support' then p_action like 'ticket.%'
   or p_action in ('tenant.note_add','tenant.resend_owner_invite','tenant.export','user.sign_out')
  else false end
$$;

-- Resolves the signed-in account's admin row. A pending invitation activates on first
-- verified sign-in with the invited address.
create or replace function public.academyos_platform_admin_session(p_user uuid, p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.academyos_platform_admins; v_email text := lower(trim(coalesce(p_email,'')));
begin
 select * into v from public.academyos_platform_admins where user_id = p_user;
 if v.id is null and v_email <> '' then
  select * into v from public.academyos_platform_admins where email = v_email and user_id is null and status = 'pending' for update;
  if v.id is not null then
   update public.academyos_platform_admins set user_id = p_user, status = 'active', activated_at = now(), updated_at = now()
    where id = v.id returning * into v;
   insert into public.academyos_platform_audit_log(actor_id, actor_email, actor_role, action, target_type, target_id, after)
    values (p_user, v.email, v.role, 'admin.activated', 'admin', v.id::text, to_jsonb(v));
  end if;
 end if;
 if v.id is null or v.status <> 'active' then return null; end if;
 if v.last_seen_at is null or v.last_seen_at < now() - interval '5 minutes' then
  update public.academyos_platform_admins set last_seen_at = now() where id = v.id;
 end if;
 return jsonb_build_object('id', v.id, 'user_id', v.user_id, 'email', v.email, 'name', v.name, 'role', v.role);
end $$;

create or replace function public.academyos_platform_money(p numeric) returns numeric
language sql immutable set search_path='' as $$ select round(coalesce(p,0), 2) $$;

-- Recomputes invoice totals from line items: subtotal - discount + GST.
create or replace function public.academyos_platform_invoice_totals(p_items jsonb, p_discount_percent numeric, p_gst_rate numeric)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v_sub numeric := 0; v_item jsonb; v_disc numeric; v_gst numeric;
begin
 if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
  raise exception 'Add between one and thirty invoice lines.' using errcode = '22023';
 end if;
 for v_item in select * from jsonb_array_elements(p_items) loop
  if length(trim(coalesce(v_item->>'description',''))) not between 1 and 200
   or coalesce((v_item->>'quantity')::numeric, -1) <= 0 or coalesce((v_item->>'unit_amount')::numeric, -1) < 0 then
   raise exception 'Each invoice line needs a description, a quantity above zero and an amount.' using errcode = '22023';
  end if;
  v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_amount')::numeric;
 end loop;
 v_sub := public.academyos_platform_money(v_sub);
 v_disc := public.academyos_platform_money(v_sub * coalesce(p_discount_percent,0) / 100);
 v_gst := public.academyos_platform_money((v_sub - v_disc) * coalesce(p_gst_rate,18) / 100);
 return jsonb_build_object('subtotal', v_sub, 'discount_amount', v_disc, 'gst_amount', v_gst, 'total', v_sub - v_disc + v_gst);
end $$;

create or replace function public.academyos_platform_admin_apply(
 p_actor uuid, p_action text, p_args jsonb default '{}'::jsonb, p_ip text default null, p_user_agent text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a jsonb := coalesce(p_args, '{}'::jsonb);
 v_admin public.academyos_platform_admins;
 v_before jsonb; v_after jsonb; v_target_type text := ''; v_target_id text := ''; v_workspace uuid; v_result jsonb;
 v_plan public.academyos_platform_plans; v_sub public.academyos_tenant_subscriptions; v_inv public.academyos_platform_invoices;
 v_flag public.academyos_feature_flags; v_ann public.academyos_platform_announcements; v_target_admin public.academyos_platform_admins;
 v_ticket public.academyos_support_tickets; v_note public.academyos_tenant_notes; v_pay public.academyos_platform_payments;
 v_totals jsonb; v_items jsonb; v_amount numeric; v_days integer; v_uuid uuid; v_text text; v_count integer;
begin
 select * into v_admin from public.academyos_platform_admins where user_id = p_actor and status = 'active';
 if v_admin.id is null then raise exception 'Platform admin access is required.' using errcode = '42501'; end if;
 if not public.academyos_platform_can(v_admin.role, p_action) then
  raise exception 'Your admin role cannot perform this action.' using errcode = '42501';
 end if;
 if nullif(a->>'workspace_id','') is not null then
  v_workspace := (a->>'workspace_id')::uuid;
  if not exists (select 1 from public.academyos_workspaces where id = v_workspace) then
   raise exception 'That school was not found.' using errcode = 'P0002';
  end if;
 end if;

 case p_action
 -- Plans --------------------------------------------------------------------------
 when 'plan.create', 'plan.update' then
  if p_action = 'plan.update' then
   select * into v_plan from public.academyos_platform_plans where id = (a->>'id')::uuid for update;
   if v_plan.id is null then raise exception 'That plan was not found.' using errcode = 'P0002'; end if;
   v_before := to_jsonb(v_plan);
  end if;
  if coalesce((a->>'is_default')::boolean, false) then
   update public.academyos_platform_plans set is_default = false, updated_at = now() where is_default and id is distinct from v_plan.id;
  end if;
  if p_action = 'plan.create' then
   insert into public.academyos_platform_plans(code, name, description, price_monthly_inr, price_yearly_inr, max_students, max_staff,
    max_campuses, storage_gb, features, trial_days, active, is_default, sort_order)
   values (lower(trim(a->>'code')), trim(a->>'name'), coalesce(a->>'description',''), coalesce((a->>'price_monthly_inr')::numeric,0),
    coalesce((a->>'price_yearly_inr')::numeric,0), nullif(a->>'max_students','')::int, nullif(a->>'max_staff','')::int,
    nullif(a->>'max_campuses','')::int, nullif(a->>'storage_gb','')::int, coalesce(a->'features','{}'::jsonb),
    coalesce((a->>'trial_days')::int, 14), coalesce((a->>'active')::boolean, true), coalesce((a->>'is_default')::boolean, false),
    coalesce((a->>'sort_order')::int, 0))
   returning * into v_plan;
  else
   update public.academyos_platform_plans set
    name = trim(a->>'name'), description = coalesce(a->>'description',''),
    price_monthly_inr = coalesce((a->>'price_monthly_inr')::numeric,0), price_yearly_inr = coalesce((a->>'price_yearly_inr')::numeric,0),
    max_students = nullif(a->>'max_students','')::int, max_staff = nullif(a->>'max_staff','')::int,
    max_campuses = nullif(a->>'max_campuses','')::int, storage_gb = nullif(a->>'storage_gb','')::int,
    features = coalesce(a->'features', features), trial_days = coalesce((a->>'trial_days')::int, trial_days),
    active = coalesce((a->>'active')::boolean, active), is_default = coalesce((a->>'is_default')::boolean, is_default),
    sort_order = coalesce((a->>'sort_order')::int, sort_order), updated_at = now()
   where id = v_plan.id returning * into v_plan;
  end if;
  v_after := to_jsonb(v_plan); v_target_type := 'plan'; v_target_id := v_plan.id::text;
 when 'plan.delete' then
  select * into v_plan from public.academyos_platform_plans where id = (a->>'id')::uuid for update;
  if v_plan.id is null then raise exception 'That plan was not found.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.academyos_tenant_subscriptions where plan_id = v_plan.id) then
   raise exception 'Move schools off this plan before deleting it, or mark it inactive.' using errcode = '22023';
  end if;
  v_before := to_jsonb(v_plan);
  delete from public.academyos_platform_plans where id = v_plan.id;
  v_target_type := 'plan'; v_target_id := v_plan.id::text;

 -- Subscriptions and tenant lifecycle ----------------------------------------------
 when 'subscription.upsert', 'tenant.change_plan', 'tenant.extend_trial', 'tenant.suspend', 'tenant.reactivate',
      'tenant.schedule_deletion', 'tenant.cancel_deletion' then
  if v_workspace is null then raise exception 'Choose a school.' using errcode = '22023'; end if;
  select * into v_sub from public.academyos_tenant_subscriptions where workspace_id = v_workspace for update;
  v_before := to_jsonb(v_sub);
  if v_sub.workspace_id is null then
   insert into public.academyos_tenant_subscriptions(workspace_id, plan_id, status, trial_ends_at)
   values (v_workspace, (select id from public.academyos_platform_plans where is_default limit 1), 'trialing', now() + interval '14 days')
   returning * into v_sub;
  end if;
  v_target_type := 'tenant'; v_target_id := v_workspace::text;
  if p_action = 'subscription.upsert' then
   if coalesce(nullif(a->>'status',''), v_sub.status) <> v_sub.status and (coalesce(nullif(a->>'status',''), v_sub.status) in ('suspended','cancelled')
    or v_sub.status in ('suspended','cancelled')) and v_admin.role <> 'super_admin' then
    raise exception 'Only a super admin can suspend, cancel or restore a school.' using errcode = '42501';
   end if;
   if nullif(a->>'plan_id','') is not null and not exists (select 1 from public.academyos_platform_plans where id = (a->>'plan_id')::uuid) then
    raise exception 'That plan was not found.' using errcode = 'P0002';
   end if;
   update public.academyos_tenant_subscriptions set
    plan_id = coalesce(nullif(a->>'plan_id','')::uuid, plan_id),
    status = coalesce(nullif(a->>'status',''), status),
    previous_status = case when coalesce(nullif(a->>'status',''), status) in ('suspended','cancelled') then previous_status else null end,
    billing_cycle = coalesce(nullif(a->>'billing_cycle',''), billing_cycle),
    seats = case when a ? 'seats' then nullif(a->>'seats','')::int else seats end,
    discount_percent = coalesce(nullif(a->>'discount_percent','')::numeric, discount_percent),
    current_period_start = case when a ? 'current_period_start' then nullif(a->>'current_period_start','')::date else current_period_start end,
    current_period_end = case when a ? 'current_period_end' then nullif(a->>'current_period_end','')::date else current_period_end end,
    trial_ends_at = case when a ? 'trial_ends_at' then nullif(a->>'trial_ends_at','')::timestamptz else trial_ends_at end,
    billing_email = case when a ? 'billing_email' then nullif(lower(trim(a->>'billing_email')),'') else billing_email end,
    notes = coalesce(a->>'notes', notes),
    suspended_reason = case when coalesce(nullif(a->>'status',''), status) = 'suspended' then coalesce(suspended_reason, 'Suspended by billing') else null end,
    suspended_at = case when coalesce(nullif(a->>'status',''), status) = 'suspended' then coalesce(suspended_at, now()) else null end,
    updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.change_plan' then
   select * into v_plan from public.academyos_platform_plans where id = (a->>'plan_id')::uuid;
   if v_plan.id is null then raise exception 'That plan was not found.' using errcode = 'P0002'; end if;
   update public.academyos_tenant_subscriptions set plan_id = v_plan.id, updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.extend_trial' then
   v_days := coalesce((a->>'days')::int, 0);
   if v_days not between 1 and 90 then raise exception 'Extend a trial by 1 to 90 days.' using errcode = '22023'; end if;
   update public.academyos_tenant_subscriptions set
    trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => v_days),
    status = case when status in ('trialing','past_due') then 'trialing' else status end, updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.suspend' then
   v_text := trim(coalesce(a->>'reason',''));
   if length(v_text) not between 3 and 500 then raise exception 'Give a reason for the suspension.' using errcode = '22023'; end if;
   if v_sub.status = 'suspended' then raise exception 'This school is already suspended.' using errcode = '22023'; end if;
   update public.academyos_tenant_subscriptions set
    previous_status = case when status in ('trialing','active','past_due') then status else previous_status end,
    status = 'suspended', suspended_reason = v_text, suspended_at = now(), updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.reactivate' then
   if v_sub.status not in ('suspended','cancelled') then raise exception 'This school is not suspended.' using errcode = '22023'; end if;
   update public.academyos_tenant_subscriptions set status = coalesce(previous_status, 'active'), previous_status = null,
    suspended_reason = null, suspended_at = null, cancelled_at = null, deletion_scheduled_for = null, updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.schedule_deletion' then
   v_days := coalesce((a->>'days')::int, 30);
   if v_days not between 7 and 365 then raise exception 'Schedule deletion between 7 and 365 days out.' using errcode = '22023'; end if;
   update public.academyos_tenant_subscriptions set
    previous_status = case when status in ('trialing','active','past_due') then status else previous_status end,
    status = 'cancelled', cancelled_at = now(), deletion_scheduled_for = current_date + v_days,
    suspended_reason = coalesce(nullif(trim(coalesce(a->>'reason','')),''), 'Subscription cancelled'), updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  elsif p_action = 'tenant.cancel_deletion' then
   if v_sub.deletion_scheduled_for is null then raise exception 'No deletion is scheduled for this school.' using errcode = '22023'; end if;
   update public.academyos_tenant_subscriptions set status = coalesce(previous_status, 'active'), previous_status = null,
    cancelled_at = null, deletion_scheduled_for = null, suspended_reason = null, suspended_at = null, updated_at = now()
   where workspace_id = v_workspace returning * into v_sub;
  end if;
  v_after := to_jsonb(v_sub);

 -- Invoices -------------------------------------------------------------------------
 when 'invoice.create' then
  if v_workspace is null then raise exception 'Choose a school.' using errcode = '22023'; end if;
  select * into v_sub from public.academyos_tenant_subscriptions where workspace_id = v_workspace;
  select * into v_plan from public.academyos_platform_plans where id = v_sub.plan_id;
  v_items := a->'line_items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
   if v_plan.id is null then raise exception 'Add invoice lines or assign a plan first.' using errcode = '22023'; end if;
   v_items := jsonb_build_array(jsonb_build_object(
    'description', v_plan.name || ' plan, ' || case when v_sub.billing_cycle = 'yearly' then 'yearly' else 'monthly' end || ' subscription',
    'quantity', 1,
    'unit_amount', case when v_sub.billing_cycle = 'yearly' then v_plan.price_yearly_inr else v_plan.price_monthly_inr end));
  end if;
  v_totals := public.academyos_platform_invoice_totals(v_items, coalesce(nullif(a->>'discount_percent','')::numeric, v_sub.discount_percent, 0),
   coalesce(nullif(a->>'gst_rate','')::numeric, 18));
  insert into public.academyos_platform_invoices(number, workspace_id, plan_id, line_items, subtotal, discount_amount, gst_rate, gst_amount, total,
   period_start, period_end, due_date, notes, created_by)
  values ('AOS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.academyos_platform_invoice_seq')::text, 5, '0'),
   v_workspace, v_plan.id, v_items, (v_totals->>'subtotal')::numeric, (v_totals->>'discount_amount')::numeric,
   coalesce(nullif(a->>'gst_rate','')::numeric, 18), (v_totals->>'gst_amount')::numeric, (v_totals->>'total')::numeric,
   coalesce(nullif(a->>'period_start','')::date, v_sub.current_period_start), coalesce(nullif(a->>'period_end','')::date, v_sub.current_period_end),
   nullif(a->>'due_date','')::date, coalesce(a->>'notes',''), p_actor)
  returning * into v_inv;
  v_after := to_jsonb(v_inv); v_target_type := 'invoice'; v_target_id := v_inv.id::text;
 when 'invoice.update', 'invoice.issue', 'invoice.void', 'invoice.record_payment' then
  select * into v_inv from public.academyos_platform_invoices where id = (a->>'id')::uuid for update;
  if v_inv.id is null then raise exception 'That invoice was not found.' using errcode = 'P0002'; end if;
  v_before := to_jsonb(v_inv); v_workspace := v_inv.workspace_id; v_target_type := 'invoice'; v_target_id := v_inv.id::text;
  if p_action = 'invoice.update' then
   if v_inv.status <> 'draft' then raise exception 'Only draft invoices can be edited.' using errcode = '22023'; end if;
   v_items := coalesce(a->'line_items', v_inv.line_items);
   v_totals := public.academyos_platform_invoice_totals(v_items,
    coalesce(nullif(a->>'discount_percent','')::numeric, case when v_inv.subtotal > 0 then round(v_inv.discount_amount * 100 / v_inv.subtotal, 2) else 0 end),
    coalesce(nullif(a->>'gst_rate','')::numeric, v_inv.gst_rate));
   update public.academyos_platform_invoices set line_items = v_items, subtotal = (v_totals->>'subtotal')::numeric,
    discount_amount = (v_totals->>'discount_amount')::numeric, gst_rate = coalesce(nullif(a->>'gst_rate','')::numeric, gst_rate),
    gst_amount = (v_totals->>'gst_amount')::numeric, total = (v_totals->>'total')::numeric,
    due_date = case when a ? 'due_date' then nullif(a->>'due_date','')::date else due_date end,
    period_start = case when a ? 'period_start' then nullif(a->>'period_start','')::date else period_start end,
    period_end = case when a ? 'period_end' then nullif(a->>'period_end','')::date else period_end end,
    notes = coalesce(a->>'notes', notes), updated_at = now()
   where id = v_inv.id returning * into v_inv;
  elsif p_action = 'invoice.issue' then
   if v_inv.status <> 'draft' then raise exception 'Only draft invoices can be issued.' using errcode = '22023'; end if;
   update public.academyos_platform_invoices set status = 'issued', issued_at = now(),
    due_date = coalesce(nullif(a->>'due_date','')::date, due_date, current_date + 14), updated_at = now()
   where id = v_inv.id returning * into v_inv;
  elsif p_action = 'invoice.void' then
   if v_inv.status not in ('draft','issued') or v_inv.amount_paid > 0 then
    raise exception 'Only unpaid draft or issued invoices can be voided.' using errcode = '22023';
   end if;
   update public.academyos_platform_invoices set status = 'void', voided_at = now(),
    notes = case when coalesce(trim(a->>'reason'),'') = '' then notes else trim(notes || E'\nVoided: ' || trim(a->>'reason')) end, updated_at = now()
   where id = v_inv.id returning * into v_inv;
  else
   if v_inv.status <> 'issued' then raise exception 'Payments can be recorded on issued invoices only.' using errcode = '22023'; end if;
   v_amount := coalesce(nullif(a->>'amount','')::numeric, v_inv.total - v_inv.amount_paid);
   if v_amount <= 0 or v_amount > v_inv.total - v_inv.amount_paid then
    raise exception 'Enter an amount up to the balance due.' using errcode = '22023';
   end if;
   insert into public.academyos_platform_payments(invoice_id, amount, method, reference, paid_on, recorded_by)
   values (v_inv.id, public.academyos_platform_money(v_amount), coalesce(nullif(a->>'method',''), 'bank_transfer'),
    left(coalesce(a->>'reference',''), 120), coalesce(nullif(a->>'paid_on','')::date, current_date), p_actor)
   returning * into v_pay;
   update public.academyos_platform_invoices set amount_paid = amount_paid + v_pay.amount,
    status = case when amount_paid + v_pay.amount >= total then 'paid' else status end,
    paid_at = case when amount_paid + v_pay.amount >= total then now() else paid_at end, updated_at = now()
   where id = v_inv.id returning * into v_inv;
   v_result := jsonb_build_object('invoice', to_jsonb(v_inv), 'payment', to_jsonb(v_pay));
  end if;
  v_after := to_jsonb(v_inv);

 -- Feature flags -----------------------------------------------------------------------
 when 'flag.create', 'flag.update' then
  if p_action = 'flag.update' then
   select * into v_flag from public.academyos_feature_flags where key = a->>'key' for update;
   if v_flag.key is null then raise exception 'That feature flag was not found.' using errcode = 'P0002'; end if;
   v_before := to_jsonb(v_flag);
   update public.academyos_feature_flags set name = coalesce(nullif(trim(a->>'name'),''), name),
    description = coalesce(a->>'description', description), default_enabled = coalesce((a->>'default_enabled')::boolean, default_enabled),
    updated_at = now()
   where key = v_flag.key returning * into v_flag;
  else
   insert into public.academyos_feature_flags(key, name, description, default_enabled)
   values (lower(trim(a->>'key')), trim(a->>'name'), coalesce(a->>'description',''), coalesce((a->>'default_enabled')::boolean, false))
   returning * into v_flag;
  end if;
  v_after := to_jsonb(v_flag); v_target_type := 'flag'; v_target_id := v_flag.key;
 when 'flag.delete' then
  select * into v_flag from public.academyos_feature_flags where key = a->>'key' for update;
  if v_flag.key is null then raise exception 'That feature flag was not found.' using errcode = 'P0002'; end if;
  v_before := to_jsonb(v_flag);
  update public.academyos_platform_plans set features = features - v_flag.key, updated_at = now() where features ? v_flag.key;
  delete from public.academyos_feature_flags where key = v_flag.key;
  v_target_type := 'flag'; v_target_id := v_flag.key;
 when 'tenant.flag_set' then
  if v_workspace is null then raise exception 'Choose a school.' using errcode = '22023'; end if;
  if not exists (select 1 from public.academyos_feature_flags where key = a->>'key') then
   raise exception 'That feature flag was not found.' using errcode = 'P0002';
  end if;
  select to_jsonb(o) into v_before from public.academyos_tenant_feature_overrides o where workspace_id = v_workspace and flag_key = a->>'key';
  if a->'enabled' is null or jsonb_typeof(a->'enabled') = 'null' then
   delete from public.academyos_tenant_feature_overrides where workspace_id = v_workspace and flag_key = a->>'key';
   v_after := null;
  else
   insert into public.academyos_tenant_feature_overrides as o (workspace_id, flag_key, enabled, reason, updated_by)
   values (v_workspace, a->>'key', (a->>'enabled')::boolean, left(coalesce(a->>'reason',''), 300), p_actor)
   on conflict (workspace_id, flag_key) do update set enabled = excluded.enabled, reason = excluded.reason,
    updated_by = excluded.updated_by, updated_at = now()
   returning to_jsonb(o.*) into v_after;
  end if;
  v_target_type := 'tenant'; v_target_id := v_workspace::text;

 -- Announcements --------------------------------------------------------------------------
 when 'announcement.create', 'announcement.update' then
  if p_action = 'announcement.update' then
   select * into v_ann from public.academyos_platform_announcements where id = (a->>'id')::uuid for update;
   if v_ann.id is null then raise exception 'That announcement was not found.' using errcode = 'P0002'; end if;
   v_before := to_jsonb(v_ann);
  end if;
  if coalesce(a->>'audience','all') = 'plan' and jsonb_array_length(coalesce(a->'plan_ids','[]'::jsonb)) = 0 then
   raise exception 'Choose at least one plan for this announcement.' using errcode = '22023';
  end if;
  if coalesce(a->>'audience','all') = 'tenants' and jsonb_array_length(coalesce(a->'workspace_ids','[]'::jsonb)) = 0 then
   raise exception 'Choose at least one school for this announcement.' using errcode = '22023';
  end if;
  if p_action = 'announcement.create' then
   insert into public.academyos_platform_announcements(title, body, severity, audience, plan_ids, workspace_ids, starts_at, ends_at, dismissible, active, created_by)
   values (trim(a->>'title'), coalesce(a->>'body',''), coalesce(nullif(a->>'severity',''),'info'), coalesce(nullif(a->>'audience',''),'all'),
    coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(a->'plan_ids','[]'::jsonb))), '{}'),
    coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(a->'workspace_ids','[]'::jsonb))), '{}'),
    coalesce(nullif(a->>'starts_at','')::timestamptz, now()), nullif(a->>'ends_at','')::timestamptz,
    coalesce((a->>'dismissible')::boolean, true), coalesce((a->>'active')::boolean, true), p_actor)
   returning * into v_ann;
  else
   update public.academyos_platform_announcements set title = trim(a->>'title'), body = coalesce(a->>'body',''),
    severity = coalesce(nullif(a->>'severity',''), severity), audience = coalesce(nullif(a->>'audience',''), audience),
    plan_ids = coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(a->'plan_ids','[]'::jsonb))), '{}'),
    workspace_ids = coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(a->'workspace_ids','[]'::jsonb))), '{}'),
    starts_at = coalesce(nullif(a->>'starts_at','')::timestamptz, starts_at), ends_at = nullif(a->>'ends_at','')::timestamptz,
    dismissible = coalesce((a->>'dismissible')::boolean, dismissible), active = coalesce((a->>'active')::boolean, active), updated_at = now()
   where id = v_ann.id returning * into v_ann;
  end if;
  v_after := to_jsonb(v_ann); v_target_type := 'announcement'; v_target_id := v_ann.id::text;
 when 'announcement.delete' then
  select * into v_ann from public.academyos_platform_announcements where id = (a->>'id')::uuid for update;
  if v_ann.id is null then raise exception 'That announcement was not found.' using errcode = 'P0002'; end if;
  v_before := to_jsonb(v_ann);
  delete from public.academyos_platform_announcements where id = v_ann.id;
  v_target_type := 'announcement'; v_target_id := v_ann.id::text;

 -- Admin team -------------------------------------------------------------------------------
 when 'admin.invite' then
  v_text := lower(trim(coalesce(a->>'email','')));
  select * into v_target_admin from public.academyos_platform_admins where email = v_text for update;
  if v_target_admin.id is not null and v_target_admin.status <> 'revoked' then
   raise exception 'That email is already on the admin team.' using errcode = '23505';
  end if;
  v_before := to_jsonb(v_target_admin);
  insert into public.academyos_platform_admins(email, name, role, status, invited_by, user_id)
  values (v_text, left(trim(coalesce(a->>'name','')), 120), coalesce(nullif(a->>'role',''),'read_only'), 'pending', p_actor, null)
  on conflict (email) do update set role = excluded.role, name = excluded.name, status = 'pending', invited_by = p_actor,
   user_id = null, revoked_at = null, activated_at = null, updated_at = now()
  returning * into v_target_admin;
  v_after := to_jsonb(v_target_admin); v_target_type := 'admin'; v_target_id := v_target_admin.id::text;
 when 'admin.set_role', 'admin.revoke', 'admin.reinstate' then
  select * into v_target_admin from public.academyos_platform_admins where id = (a->>'id')::uuid for update;
  if v_target_admin.id is null then raise exception 'That admin was not found.' using errcode = 'P0002'; end if;
  if v_target_admin.id = v_admin.id and p_action <> 'admin.reinstate' then
   raise exception 'You cannot change your own admin access.' using errcode = '22023';
  end if;
  v_before := to_jsonb(v_target_admin);
  if p_action = 'admin.set_role' then
   update public.academyos_platform_admins set role = a->>'role', updated_at = now() where id = v_target_admin.id returning * into v_target_admin;
  elsif p_action = 'admin.revoke' then
   update public.academyos_platform_admins set status = 'revoked', revoked_at = now(), updated_at = now() where id = v_target_admin.id returning * into v_target_admin;
  else
   update public.academyos_platform_admins set status = case when user_id is null then 'pending' else 'active' end, revoked_at = null, updated_at = now()
   where id = v_target_admin.id returning * into v_target_admin;
  end if;
  select count(*) into v_count from public.academyos_platform_admins where role = 'super_admin' and status = 'active';
  if v_count = 0 then raise exception 'Keep at least one active super admin.' using errcode = '22023'; end if;
  v_after := to_jsonb(v_target_admin); v_target_type := 'admin'; v_target_id := v_target_admin.id::text;

 -- Support -----------------------------------------------------------------------------------
 when 'ticket.create' then
  insert into public.academyos_support_tickets(workspace_id, subject, priority, requester_email, assignee_id, created_by)
  values (v_workspace, trim(a->>'subject'), coalesce(nullif(a->>'priority',''),'normal'), lower(trim(coalesce(a->>'requester_email',''))),
   coalesce(nullif(a->>'assignee_id','')::uuid, v_admin.id), p_actor)
  returning * into v_ticket;
  if length(trim(coalesce(a->>'body',''))) > 0 then
   insert into public.academyos_support_messages(ticket_id, body, internal, author_id, author_email)
   values (v_ticket.id, trim(a->>'body'), coalesce((a->>'internal')::boolean, false), p_actor, v_admin.email);
  end if;
  v_after := to_jsonb(v_ticket); v_target_type := 'ticket'; v_target_id := v_ticket.id::text;
 when 'ticket.update', 'ticket.reply' then
  select * into v_ticket from public.academyos_support_tickets where id = (a->>'id')::uuid for update;
  if v_ticket.id is null then raise exception 'That ticket was not found.' using errcode = 'P0002'; end if;
  v_before := to_jsonb(v_ticket); v_workspace := v_ticket.workspace_id; v_target_type := 'ticket'; v_target_id := v_ticket.id::text;
  if p_action = 'ticket.update' then
   if a ? 'assignee_id' and nullif(a->>'assignee_id','') is not null
    and not exists (select 1 from public.academyos_platform_admins where id = (a->>'assignee_id')::uuid and status = 'active') then
    raise exception 'Assign the ticket to an active admin.' using errcode = '22023';
   end if;
   update public.academyos_support_tickets set status = coalesce(nullif(a->>'status',''), status),
    priority = coalesce(nullif(a->>'priority',''), priority),
    assignee_id = case when a ? 'assignee_id' then nullif(a->>'assignee_id','')::uuid else assignee_id end, updated_at = now()
   where id = v_ticket.id returning * into v_ticket;
   v_after := to_jsonb(v_ticket);
  else
   if length(trim(coalesce(a->>'body',''))) = 0 then raise exception 'Write a reply first.' using errcode = '22023'; end if;
   insert into public.academyos_support_messages(ticket_id, body, internal, author_id, author_email)
   values (v_ticket.id, trim(a->>'body'), coalesce((a->>'internal')::boolean, false), p_actor, v_admin.email);
   update public.academyos_support_tickets set updated_at = now(),
    status = case when status in ('resolved','closed') then 'open' else status end
   where id = v_ticket.id returning * into v_ticket;
   v_before := null; v_after := jsonb_build_object('internal', coalesce((a->>'internal')::boolean, false), 'length', length(trim(a->>'body')));
  end if;

 -- Tenant notes -------------------------------------------------------------------------------
 when 'tenant.note_add' then
  if v_workspace is null then raise exception 'Choose a school.' using errcode = '22023'; end if;
  insert into public.academyos_tenant_notes(workspace_id, body, author_id, author_email)
  values (v_workspace, trim(a->>'body'), p_actor, v_admin.email) returning * into v_note;
  v_after := to_jsonb(v_note); v_target_type := 'tenant'; v_target_id := v_workspace::text;
 when 'tenant.note_delete' then
  select * into v_note from public.academyos_tenant_notes where id = (a->>'id')::uuid for update;
  if v_note.id is null then raise exception 'That note was not found.' using errcode = 'P0002'; end if;
  v_before := to_jsonb(v_note); v_workspace := v_note.workspace_id;
  delete from public.academyos_tenant_notes where id = v_note.id;
  v_target_type := 'tenant'; v_target_id := v_workspace::text;

 -- Recorded-only actions (the server performs the side effect after this commits) --------------
 when 'tenant.export', 'tenant.resend_owner_invite' then
  if v_workspace is null then raise exception 'Choose a school.' using errcode = '22023'; end if;
  v_target_type := 'tenant'; v_target_id := v_workspace::text;
  v_after := a - 'workspace_id';

 -- Accounts ------------------------------------------------------------------------------------
 when 'user.sign_out', 'user.disable', 'user.enable' then
  v_uuid := (a->>'user_id')::uuid;
  select jsonb_build_object('id', id, 'email', email, 'banned_until', banned_until) into v_before from auth.users where id = v_uuid;
  if v_before is null then raise exception 'That account was not found.' using errcode = 'P0002'; end if;
  if v_uuid = p_actor and p_action <> 'user.enable' then raise exception 'Use sign out to end your own session.' using errcode = '22023'; end if;
  if p_action = 'user.disable' then
   update auth.users set banned_until = now() + interval '100 years', updated_at = now() where id = v_uuid;
  elsif p_action = 'user.enable' then
   update auth.users set banned_until = null, updated_at = now() where id = v_uuid;
  end if;
  if p_action in ('user.sign_out','user.disable') then
   update public.academyos_session_activity set expired_at = coalesce(expired_at, now()) where user_id = v_uuid;
   delete from auth.sessions where user_id = v_uuid;
   get diagnostics v_count = row_count;
  end if;
  select jsonb_build_object('id', id, 'email', email, 'banned_until', banned_until, 'sessions_revoked', coalesce(v_count, 0))
   into v_after from auth.users where id = v_uuid;
  v_target_type := 'user'; v_target_id := v_uuid::text;
 else
  raise exception 'Unknown admin action.' using errcode = '22023';
 end case;

 insert into public.academyos_platform_audit_log(actor_id, actor_email, actor_role, action, target_type, target_id, workspace_id, before, after, ip, user_agent)
 values (p_actor, v_admin.email, v_admin.role, p_action, v_target_type, v_target_id, v_workspace, v_before, v_after,
  left(p_ip, 64), left(p_user_agent, 300));
 return coalesce(v_result, v_after, '{}'::jsonb);
end $$;

-- Tenant directory with usage, plan, billing and activity in one pass.
drop function if exists public.academyos_platform_tenants();
create or replace function public.academyos_platform_tenants(p_workspace uuid default null) returns table(
 id uuid, slug text, school_name text, created_at timestamptz, updated_at timestamptz, owner_id uuid, owner_email text, owner_name text,
 campuses integer, staff integer, students integer, plan_id uuid, plan_name text, plan_code text, status text, billing_cycle text,
 trial_ends_at timestamptz, current_period_end date, deletion_scheduled_for date, discount_percent numeric, monthly_value numeric,
 last_active_at timestamptz, active_users_30d integer, users integer, overdue_invoices integer, outstanding numeric)
language sql stable security definer set search_path='' as $$
 with members as (
  select w.id workspace_id, w.owner_id user_id from public.academyos_workspaces w where p_workspace is null or w.id = p_workspace
  union select i.workspace_id, i.user_id from public.academyos_invitations i
   where i.status = 'accepted' and i.user_id is not null and (p_workspace is null or i.workspace_id = p_workspace)
  union select f.workspace_id, f.user_id from public.academyos_family_links f
   where f.user_id is not null and f.accepted_at is not null and f.revoked_at is null and (p_workspace is null or f.workspace_id = p_workspace)
 ), seen as (
  select s.user_id, max(s.last_activity_at) last_activity_at from public.academyos_session_activity s
  where s.user_id in (select user_id from members) group by s.user_id
 ), activity as (
  select m.workspace_id, max(s.last_activity_at) last_active_at, count(distinct m.user_id) users,
   count(distinct s.user_id) filter (where s.last_activity_at > now() - interval '30 days') active30
  from members m left join seen s on s.user_id = m.user_id group by m.workspace_id
 ), billing as (
  select workspace_id, count(*) filter (where status = 'issued' and due_date < current_date) overdue,
   coalesce(sum(total - amount_paid) filter (where status = 'issued'), 0) outstanding
  from public.academyos_platform_invoices where p_workspace is null or workspace_id = p_workspace group by workspace_id
 ), shape as materialized (
  select w.id, w.slug, w.school_name, w.created_at, w.updated_at, w.owner_id,
   w.configuration->'campuses' campuses, w.configuration->'members' members, w.configuration->'students' students,
   w.configuration->'school'->>'ownerName' owner_name
  from public.academyos_workspaces w where p_workspace is null or w.id = p_workspace
 )
 select w.id, w.slug, w.school_name, w.created_at, w.updated_at, w.owner_id, u.email::text,
  coalesce(nullif(u.raw_user_meta_data->>'full_name',''), nullif(u.raw_user_meta_data->>'name',''), w.owner_name, '')::text,
  coalesce(jsonb_array_length(case when jsonb_typeof(w.campuses) = 'array' then w.campuses end), 0),
  coalesce(jsonb_array_length(case when jsonb_typeof(w.members) = 'array' then w.members end), 0),
  coalesce(jsonb_array_length(case when jsonb_typeof(w.students) = 'array' then w.students end), 0),
  p.id, p.name, p.code, coalesce(s.status, 'none'), s.billing_cycle, s.trial_ends_at, s.current_period_end, s.deletion_scheduled_for,
  s.discount_percent,
  case when s.status in ('active','past_due') and p.id is not null then round(
   (case when s.billing_cycle = 'yearly' then p.price_yearly_inr / 12 else p.price_monthly_inr end) * (1 - coalesce(s.discount_percent,0) / 100), 2)
   else 0 end,
  a.last_active_at, coalesce(a.active30, 0)::int, coalesce(a.users, 0)::int, coalesce(b.overdue, 0)::int, coalesce(b.outstanding, 0)
 from shape w
 left join auth.users u on u.id = w.owner_id
 left join public.academyos_tenant_subscriptions s on s.workspace_id = w.id
 left join public.academyos_platform_plans p on p.id = s.plan_id
 left join activity a on a.workspace_id = w.id
 left join billing b on b.workspace_id = w.id
 order by w.created_at desc
$$;

create or replace function public.academyos_platform_activity_stats() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'active_7d', (select count(distinct user_id) from public.academyos_session_activity where last_activity_at > now() - interval '7 days'),
  'active_30d', (select count(distinct user_id) from public.academyos_session_activity where last_activity_at > now() - interval '30 days'),
  'accounts', (select count(*) from auth.users),
  'signups_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'))
$$;

-- Members of one school with their linked account and last activity.
create or replace function public.academyos_platform_tenant_members(p_workspace uuid) returns table(
 member_id text, name text, email text, role text, status text, user_id uuid, kind text, last_active_at timestamptz, banned boolean)
language sql stable security definer set search_path='' as $$
 with w as (select * from public.academyos_workspaces where id = p_workspace),
 roster as (
  select m->>'id' member_id, coalesce(m->>'name','') name, lower(coalesce(m->>'email','')) email, coalesce(m->>'role','') role, coalesce(m->>'status','') status
  from w, jsonb_array_elements(case when jsonb_typeof(w.configuration->'members') = 'array' then w.configuration->'members' else '[]'::jsonb end) m
 ), linked as (
  select r.*, coalesce(i.user_id, case when lower(o.email) = r.email then w.owner_id end) uid,
   case when lower(o.email) = r.email then 'owner' else 'staff' end kind
  from roster r cross join w left join auth.users o on o.id = w.owner_id
  left join lateral (select user_id from public.academyos_invitations where workspace_id = p_workspace and member_id = r.member_id and status = 'accepted' order by accepted_at desc nulls last limit 1) i on true
 ), family as (
  select f.id::text member_id, coalesce(u.raw_user_meta_data->>'name', '') name, lower(f.email) email,
   case when f.role = 'guardian' then 'Parent / guardian' else 'Student' end role, 'Active' status, f.user_id uid, 'family' kind
  from public.academyos_family_links f left join auth.users u on u.id = f.user_id
  where f.workspace_id = p_workspace and f.revoked_at is null and f.accepted_at is not null
 ), everyone as (
  select member_id, name, email, role, status, uid, kind from linked union all select * from family
 )
 select e.member_id, e.name, e.email, e.role, e.status, e.uid, e.kind,
  (select max(last_activity_at) from public.academyos_session_activity s where s.user_id = e.uid),
  coalesce((select banned_until > now() from auth.users where id = e.uid), false)
 from everyone e order by e.kind = 'owner' desc, e.kind, e.name
$$;

-- Cross-tenant account search for the Users screen.
create or replace function public.academyos_platform_user_search(p_query text, p_limit integer default 50) returns table(
 user_id uuid, email text, name text, created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean, banned boolean,
 last_active_at timestamptz, active_sessions integer, memberships jsonb, platform_role text)
language sql stable security definer set search_path='' as $$
 with q as (select '%' || replace(replace(replace(lower(trim(coalesce(p_query,''))), '\', '\\'), '%', '\%'), '_', '\_') || '%' pattern),
 found as (
  select u.* from auth.users u, q
  where lower(u.email) like q.pattern or lower(coalesce(u.raw_user_meta_data->>'name','')) like q.pattern
   or lower(coalesce(u.raw_user_meta_data->>'full_name','')) like q.pattern
  order by u.last_sign_in_at desc nulls last limit least(greatest(coalesce(p_limit,50),1),200)
 )
 select f.id, f.email::text, coalesce(nullif(f.raw_user_meta_data->>'full_name',''), f.raw_user_meta_data->>'name', '')::text,
  f.created_at, f.last_sign_in_at, f.email_confirmed_at is not null, coalesce(f.banned_until > now(), false),
  (select max(last_activity_at) from public.academyos_session_activity s where s.user_id = f.id),
  (select count(*)::int from auth.sessions s where s.user_id = f.id),
  coalesce((select jsonb_agg(m order by m->>'school') from (
    select jsonb_build_object('workspace_id', w.id, 'school', w.school_name, 'role', 'School Admin') m from public.academyos_workspaces w where w.owner_id = f.id
    union all
    select jsonb_build_object('workspace_id', w.id, 'school', w.school_name, 'role', i.role) from public.academyos_invitations i
     join public.academyos_workspaces w on w.id = i.workspace_id where i.user_id = f.id and i.status = 'accepted'
    union all
    select jsonb_build_object('workspace_id', w.id, 'school', w.school_name, 'role', case when l.role = 'guardian' then 'Parent / guardian' else 'Student' end)
     from public.academyos_family_links l join public.academyos_workspaces w on w.id = l.workspace_id
     where l.user_id = f.id and l.accepted_at is not null and l.revoked_at is null
  ) x), '[]'::jsonb),
  (select role from public.academyos_platform_admins pa where pa.user_id = f.id and pa.status = 'active')
 from found f
$$;

-- Session security events for one school's accounts.
create or replace function public.academyos_platform_tenant_security(p_workspace uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with people as (
  select owner_id user_id from public.academyos_workspaces where id = p_workspace
  union select user_id from public.academyos_invitations where workspace_id = p_workspace and status = 'accepted' and user_id is not null
  union select user_id from public.academyos_family_links where workspace_id = p_workspace and user_id is not null and revoked_at is null
 )
 select jsonb_build_object(
  'expired_sessions', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
    select jsonb_build_object('at', s.expired_at, 'email', u.email, 'kind', 'Session expired after inactivity') x
    from public.academyos_session_activity s join people p on p.user_id = s.user_id join auth.users u on u.id = s.user_id
    where s.expired_at is not null order by s.expired_at desc limit 15) e), '[]'::jsonb),
  'recent_sign_ins', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
    select jsonb_build_object('at', u.last_sign_in_at, 'email', u.email, 'kind', 'Signed in') x
    from auth.users u join people p on p.user_id = u.id where u.last_sign_in_at is not null order by u.last_sign_in_at desc limit 15) r), '[]'::jsonb),
  'disabled_accounts', (select count(*) from auth.users u join people p on p.user_id = u.id where u.banned_until > now())
 )
$$;

create or replace function public.academyos_platform_system_stats() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'database_bytes', pg_database_size(current_database()),
  'postgres_version', current_setting('server_version'),
  'table_count', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
  'tables', coalesce((select jsonb_agg(t order by (t->>'bytes')::bigint desc) from (
    select jsonb_build_object('name', c.relname, 'rows', greatest(c.reltuples, 0)::bigint, 'bytes', pg_total_relation_size(c.oid)) t
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'
    order by pg_total_relation_size(c.oid) desc limit 12) x), '[]'::jsonb),
  'signup_verification', (select jsonb_build_object('buckets', count(*), 'sends_24h', coalesce(sum(sends) filter (where window_started_at > now() - interval '24 hours'), 0),
    'attempts_24h', coalesce(sum(attempts) filter (where window_started_at > now() - interval '24 hours'), 0),
    'in_flight', count(*) filter (where sending)) from public.academyos_signup_verification_limits),
  'account_signups', (select jsonb_build_object('buckets', count(*), 'attempts_24h', coalesce(sum(attempts) filter (where window_started_at > now() - interval '24 hours'), 0))
    from public.academyos_account_signup_limits),
  'invite_lockouts', (select count(*) from public.academyos_invite_attempts where reset_at > now() and failures >= 5),
  'sessions', jsonb_build_object('active', (select count(*) from public.academyos_session_activity where expired_at is null and last_activity_at > now() - interval '3 days'),
    'expired_7d', (select count(*) from public.academyos_session_activity where expired_at > now() - interval '7 days')),
  'cron_installed', exists (select 1 from pg_extension where extname = 'pg_cron')
 )
$$;

-- Bytes stored for one school (objects are keyed "<workspace id>/...").
create or replace function public.academyos_platform_tenant_storage(p_workspace uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint from storage.objects o where o.name like p_workspace::text || '/%'
$$;
revoke all on function public.academyos_platform_tenant_storage(uuid) from public, anon, authenticated;
grant execute on function public.academyos_platform_tenant_storage(uuid) to service_role;

-- Effective feature flags for one school: global default, then plan, then school override.
create or replace function public.academyos_tenant_features(p_workspace uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(f.key, coalesce(o.enabled, (p.features->>f.key)::boolean, f.default_enabled)), '{}'::jsonb)
 from public.academyos_feature_flags f
 left join public.academyos_tenant_subscriptions s on s.workspace_id = p_workspace
 left join public.academyos_platform_plans p on p.id = s.plan_id
 left join public.academyos_tenant_feature_overrides o on o.workspace_id = p_workspace and o.flag_key = f.key
$$;

-- What the school app needs to enforce: lifecycle state, limits and live announcements.
create or replace function public.academyos_tenant_access(p_workspace uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'status', coalesce(s.status, 'none'),
  'trial_ends_at', s.trial_ends_at,
  'trial_expired', coalesce(s.status = 'trialing' and s.trial_ends_at < now(), false),
  'reason', s.suspended_reason,
  'deletion_scheduled_for', s.deletion_scheduled_for,
  'plan', case when p.id is null then null else jsonb_build_object('id', p.id, 'name', p.name, 'max_students', p.max_students,
   'max_staff', coalesce(s.seats, p.max_staff), 'max_campuses', p.max_campuses, 'storage_gb', p.storage_gb) end,
  'announcements', coalesce((select jsonb_agg(jsonb_build_object('id', an.id, 'title', an.title, 'body', an.body, 'severity', an.severity,
    'dismissible', an.dismissible, 'starts_at', an.starts_at) order by an.starts_at desc)
   from public.academyos_platform_announcements an
   where an.active and an.starts_at <= now() and (an.ends_at is null or an.ends_at > now())
    and (an.audience = 'all' or (an.audience = 'plan' and s.plan_id = any(an.plan_ids)) or (an.audience = 'tenants' and p_workspace = any(an.workspace_ids)))), '[]'::jsonb)
 )
 from (select p_workspace id) w
 left join public.academyos_tenant_subscriptions s on s.workspace_id = w.id
 left join public.academyos_platform_plans p on p.id = s.plan_id
$$;

-- New schools start on the default plan's trial.
create or replace function public.academyos_platform_start_trial() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_plan public.academyos_platform_plans;
begin
 begin
  select * into v_plan from public.academyos_platform_plans where is_default and active limit 1;
  insert into public.academyos_tenant_subscriptions(workspace_id, plan_id, status, trial_ends_at)
  values (new.id, v_plan.id, 'trialing', now() + make_interval(days => coalesce(v_plan.trial_days, 14)))
  on conflict (workspace_id) do nothing;
 exception when others then null; -- Never block school creation on billing setup.
 end;
 return new;
end $$;
drop trigger if exists academyos_platform_start_trial on public.academyos_workspaces;
create trigger academyos_platform_start_trial after insert on public.academyos_workspaces
 for each row execute function public.academyos_platform_start_trial();

do $$
declare f text;
begin
 foreach f in array array[
  'academyos_platform_can(text,text)', 'academyos_platform_admin_session(uuid,text)', 'academyos_platform_money(numeric)',
  'academyos_platform_invoice_totals(jsonb,numeric,numeric)', 'academyos_platform_admin_apply(uuid,text,jsonb,text,text)',
  'academyos_platform_tenants(uuid)', 'academyos_platform_activity_stats()', 'academyos_platform_tenant_members(uuid)',
  'academyos_platform_user_search(text,integer)', 'academyos_platform_tenant_security(uuid)', 'academyos_platform_system_stats()',
  'academyos_tenant_features(uuid)', 'academyos_tenant_access(uuid)', 'academyos_platform_start_trial()'] loop
  execute format('revoke all on function public.%s from public, anon, authenticated', f);
  execute format('grant execute on function public.%s to service_role', f);
 end loop;
end $$;

commit;
