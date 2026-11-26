begin;

alter table public.academyos_fee_receipts drop constraint academyos_fee_receipts_method_check;
alter table public.academyos_fee_receipts add constraint academyos_fee_receipts_method_check
 check (method in ('cash','bank_transfer','upi','upi_test'));

create table public.academyos_razorpay_test_orders (
 id uuid primary key,
 charge_id uuid not null references public.academyos_fee_charges(id) on delete cascade,
 amount integer not null check (amount between 100 and 100000000),
 status text not null default 'creating' check (status in ('creating','ready','posted','review')),
 created_at timestamptz not null default now(),
 provider_order text unique,
 provider_payment text unique,
 capture_amount integer,
 capture_currency text,
 capture_method text,
 check ((provider_order is null)=(status='creating')),
 check ((provider_payment is not null)=(status in ('posted','review')))
);
create unique index academyos_razorpay_test_active_charge on public.academyos_razorpay_test_orders(charge_id)
 where status in ('creating','ready','review');
alter table public.academyos_razorpay_test_orders enable row level security;
revoke all on public.academyos_razorpay_test_orders from public,anon,authenticated;
grant select,insert,delete,update on public.academyos_razorpay_test_orders to service_role;

create function public.academyos_reserve_razorpay_test_order(
 p_workspace uuid,p_revision integer,p_link uuid,p_user uuid,p_email text,p_charge uuid,p_attempt uuid
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 linked_student text;
 balance bigint;
 existing public.academyos_razorpay_test_orders;
begin
 select configuration into school from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for share;
 if school is null or school->'brand'->'parentPortal' is distinct from 'true'::jsonb then return null; end if;
 select link.student_id into linked_student from public.academyos_family_links link
 where link.id=p_link and link.workspace_id=p_workspace and link.user_id=p_user and link.email=p_email
  and link.role='guardian' and link.accepted_at is not null and link.revoked_at is null for share;
 if not found or not exists(select 1 from jsonb_array_elements(school->'students') s where s.value->>'id'=linked_student)
 then return null; end if;

 perform pg_advisory_xact_lock(hashtextextended('academyos:fee:' || p_charge::text,0));
 select c.amount-(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r
  where r.charge_id=c.id and r.reversed_at is null) into balance
 from public.academyos_fee_charges c where c.id=p_charge and c.workspace_id=p_workspace and c.student_id=linked_student;
 if not found then return null; end if;

 select * into existing from public.academyos_razorpay_test_orders
 where charge_id=p_charge and status in ('creating','ready','review') for update;
 if existing.status='review' then return jsonb_build_object('status','review'); end if;
 if balance<100 then return jsonb_build_object('status','below_minimum'); end if;
 if existing.status='ready' then
  if existing.amount<>balance then return jsonb_build_object('status','changed'); end if;
  return jsonb_build_object('status','ready','orderId',existing.provider_order,'amount',existing.amount);
 end if;
 if existing.status='creating' and existing.created_at>now()-interval '30 seconds' then
  return jsonb_build_object('status','creating');
 end if;
 -- Unattached orders could not have been opened by a guardian. Only these reservations can expire.
 delete from public.academyos_razorpay_test_orders where id=existing.id and status='creating';
 insert into public.academyos_razorpay_test_orders(id,charge_id,amount) values(p_attempt,p_charge,balance);
 return jsonb_build_object('status','create','amount',balance);
end;
$$;

create function public.academyos_post_razorpay_test_capture(
 p_workspace uuid,p_order text,p_payment text,p_amount integer,p_currency text,p_method text
)
returns text language plpgsql security invoker set search_path=''
as $$
declare
 charge public.academyos_fee_charges;
 checkout public.academyos_razorpay_test_orders;
 balance bigint;
begin
 select c.* into charge from public.academyos_fee_charges c
 join public.academyos_razorpay_test_orders o on o.charge_id=c.id
 where o.provider_order=p_order and c.workspace_id=p_workspace;
 if not found then return 'unknown'; end if;
 perform pg_advisory_xact_lock(hashtextextended('academyos:fee:' || charge.id::text,0));
 select * into checkout from public.academyos_razorpay_test_orders where provider_order=p_order for update;
 if not found then return 'unknown'; end if;
 if checkout.status in ('posted','review') then return 'duplicate'; end if;

 select charge.amount-coalesce(sum(r.amount),0) into balance
 from public.academyos_fee_receipts r where r.charge_id=charge.id and r.reversed_at is null;
 if p_amount=checkout.amount and p_amount<=balance and p_currency='INR' and p_method='upi' then
  insert into public.academyos_fee_receipts(id,charge_id,amount,method,reference)
  values(checkout.id,charge.id,p_amount,'upi_test',p_payment)
  on conflict do nothing;
  if found then
   update public.academyos_razorpay_test_orders set status='posted',provider_payment=p_payment,
    capture_amount=p_amount,capture_currency=p_currency,capture_method=p_method where id=checkout.id;
   return 'posted';
  end if;
 end if;
 -- Preserve verified captures that conflict with the ledger for Finance to reconcile.
 update public.academyos_razorpay_test_orders set status='review',provider_payment=p_payment,
  capture_amount=p_amount,capture_currency=p_currency,capture_method=p_method where id=checkout.id;
 return 'review';
end;
$$;

revoke all on function public.academyos_reserve_razorpay_test_order(uuid,integer,uuid,uuid,text,uuid,uuid),
 public.academyos_post_razorpay_test_capture(uuid,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.academyos_reserve_razorpay_test_order(uuid,integer,uuid,uuid,text,uuid,uuid),
 public.academyos_post_razorpay_test_capture(uuid,text,text,integer,text,text) to service_role;

commit;
