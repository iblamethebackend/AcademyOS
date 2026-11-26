begin;

create table public.academyos_fee_charges (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 title text not null check (length(btrim(title)) between 3 and 120),
 amount integer not null check (amount between 1 and 100000000),
 due_on date not null,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null
);
create index academyos_fee_charges_student on public.academyos_fee_charges(workspace_id,student_id,created_at desc,id desc);

create table public.academyos_fee_receipts (
 id uuid primary key,
 charge_id uuid not null references public.academyos_fee_charges(id) on delete cascade,
 amount integer not null check (amount between 1 and 100000000),
 method text not null check (method in ('cash','bank_transfer','upi')),
 reference text not null check (length(reference)<=100 and (method='cash' or length(btrim(reference))>=3)),
 recorded_at timestamptz not null default now(),
 recorded_by uuid references auth.users(id) on delete set null,
 reversed_at timestamptz,
 reversed_by uuid references auth.users(id) on delete set null,
 reversal_reason text check (length(btrim(reversal_reason)) between 5 and 300),
 check ((reversed_at is null)=(reversal_reason is null))
);
create index academyos_fee_receipts_charge on public.academyos_fee_receipts(charge_id,recorded_at desc,id desc);
create unique index academyos_fee_reference_active on public.academyos_fee_receipts(charge_id,lower(reference))
 where reference<>'' and reversed_at is null;
alter table public.academyos_fee_charges enable row level security;
alter table public.academyos_fee_receipts enable row level security;
revoke all on public.academyos_fee_charges,public.academyos_fee_receipts from public,anon,authenticated;
grant select,insert on public.academyos_fee_charges to service_role;
grant select,insert,update(reversed_at,reversed_by,reversal_reason) on public.academyos_fee_receipts to service_role;

create function public.academyos_write_fee(p_workspace uuid,p_revision integer,p_actor uuid,p_id uuid,p_action text,p_details jsonb)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 configuration jsonb;
 charge public.academyos_fee_charges;
 receipt public.academyos_fee_receipts;
 amount_value integer;
 paid bigint;
begin
 select w.configuration into configuration from public.academyos_workspaces w
 where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the fee ledger.'; end if;

 if p_action='charge' then
  if not exists(select 1 from jsonb_array_elements(configuration->'students') s where s.value->>'id'=p_details->>'studentId') then
   raise exception using errcode='22023',message='Choose a student on the current school roster.';
  end if;
  insert into public.academyos_fee_charges(id,workspace_id,student_id,title,amount,due_on,created_by)
  values(p_id,p_workspace,p_details->>'studentId',p_details->>'title',(p_details->>'amount')::integer,
   (p_details->>'dueOn')::date,p_actor)
  on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_fee_charges c where c.id=p_id and c.workspace_id=p_workspace
   and c.student_id=p_details->>'studentId' and c.title=p_details->>'title' and c.amount=(p_details->>'amount')::integer
   and c.due_on=(p_details->>'dueOn')::date) then return; end if;
  raise exception using errcode='40001',message='This charge changed. Reload the fee ledger.';
 end if;

 -- Serialize payments and reversals for the same charge so retries and concurrent operators cannot overcredit it.
 perform pg_advisory_xact_lock(hashtextextended('academyos:fee:' || ((p_details->>'chargeId')::uuid)::text,0));
 select * into charge from public.academyos_fee_charges c where c.id=(p_details->>'chargeId')::uuid
  and c.workspace_id=p_workspace;
 if not found then raise exception using errcode='22023',message='Choose a charge from this school.'; end if;
 select * into receipt from public.academyos_fee_receipts r where r.id=p_id and r.charge_id=charge.id;

 if p_action='receipt' then
  amount_value := (p_details->>'amount')::integer;
  if receipt.id is not null then
   if receipt.amount=amount_value and receipt.method=p_details->>'method' and receipt.reference=p_details->>'reference' then return; end if;
   raise exception using errcode='40001',message='This receipt changed. Reload the fee ledger.';
  end if;
  select coalesce(sum(r.amount),0) into paid from public.academyos_fee_receipts r
   where r.charge_id=charge.id and r.reversed_at is null;
  if amount_value is null or amount_value<1 or amount_value>charge.amount-paid then
   raise exception using errcode='22023',message='The payment must be within the outstanding charge balance.';
  end if;
  insert into public.academyos_fee_receipts(id,charge_id,amount,method,reference,recorded_by)
  values(p_id,charge.id,amount_value,p_details->>'method',p_details->>'reference',p_actor);
 elsif p_action='reverse' then
  if receipt.id is null then raise exception using errcode='22023',message='Choose a receipt from this charge.'; end if;
  if receipt.reversed_at is not null then return; end if;
  update public.academyos_fee_receipts set reversed_at=now(),reversed_by=p_actor,
   reversal_reason=p_details->>'reason' where id=p_id;
 else
  raise exception using errcode='22023',message='Choose a valid fee action.';
 end if;
end;
$$;

create function public.academyos_fee_totals(p_workspace uuid,p_student text,p_today date,p_zone text)
returns table(charged bigint,paid bigint,outstanding bigint,overdue bigint,collected_today bigint,collected_month bigint)
language sql stable security invoker set search_path=''
as $$
 select coalesce(sum(c.amount),0),coalesce(sum(p.paid),0),coalesce(sum(c.amount-p.paid),0),
  coalesce(sum(c.amount-p.paid) filter(where c.due_on<p_today),0),
  coalesce(sum(p.today),0),coalesce(sum(p.month),0)
 from public.academyos_fee_charges c
 cross join lateral (
  select coalesce(sum(r.amount),0) as paid,
   sum(r.amount) filter(where timezone(p_zone,r.recorded_at)::date=p_today) as today,
   sum(r.amount) filter(where timezone(p_zone,r.recorded_at)::date between date_trunc('month',p_today::timestamp)::date and p_today) as month
  from public.academyos_fee_receipts r where r.charge_id=c.id and r.reversed_at is null
 ) p
 where c.workspace_id=p_workspace and (p_student is null or c.student_id=p_student);
$$;

create function public.academyos_fee_statement(p_workspace uuid,p_student text,p_today date,p_zone text,p_page integer,p_staff boolean)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with page as (
  select id,title,amount,due_on,created_at from public.academyos_fee_charges
  where workspace_id=p_workspace and student_id=p_student
  order by created_at desc,id desc limit 21 offset (p_page*20)
 )
 select jsonb_build_object(
  'totals',(select to_jsonb(t) - 'collected_today' - 'collected_month' from public.academyos_fee_totals(p_workspace,p_student,p_today,p_zone) t),
  'hasMore',(select count(*)>20 from page),
  'charges',coalesce((select jsonb_agg(jsonb_build_object(
   'id',c.id,'title',c.title,'amount',c.amount,'dueOn',c.due_on,
   'paid',(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r where r.charge_id=c.id and r.reversed_at is null),
   'receiptCount',(select count(*) from public.academyos_fee_receipts r where r.charge_id=c.id),
   'receipts',coalesce((select jsonb_agg((jsonb_build_object('id',r.id,'amount',r.amount,'method',r.method,
    'date',timezone(p_zone,r.recorded_at)::date,'reversed',r.reversed_at is not null)
    || case when p_staff then jsonb_build_object('reference',r.reference,'reason',r.reversal_reason) else '{}'::jsonb end)
    order by r.recorded_at desc,r.id desc)
    from (select id,amount,method,recorded_at,reversed_at,reference,reversal_reason from public.academyos_fee_receipts
     where charge_id=c.id order by recorded_at desc,id desc limit 30) r),'[]'::jsonb)
  ) order by c.created_at desc,c.id desc) from (select * from page order by created_at desc,id desc limit 20) c),'[]'::jsonb)
 );
$$;

create function public.academyos_guardian_fees(p_link uuid,p_user uuid,p_email text,p_revision integer,p_today date,p_zone text,p_page integer)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select public.academyos_fee_statement(link.workspace_id,link.student_id,p_today,p_zone,p_page,false)
 from public.academyos_family_links link
 join public.academyos_workspaces school on school.id=link.workspace_id and school.revision=p_revision
 where link.id=p_link and link.user_id=p_user and link.email=p_email and link.role='guardian'
  and link.accepted_at is not null and link.revoked_at is null
  and (school.configuration->'brand'->'parentPortal')='true'::jsonb
  and exists(select 1 from jsonb_array_elements(school.configuration->'students') s where s.value->>'id'=link.student_id);
$$;

revoke all on function public.academyos_write_fee(uuid,integer,uuid,uuid,text,jsonb),
 public.academyos_fee_totals(uuid,text,date,text),public.academyos_fee_statement(uuid,text,date,text,integer,boolean),
 public.academyos_guardian_fees(uuid,uuid,text,integer,date,text,integer) from public,anon,authenticated;
grant execute on function public.academyos_write_fee(uuid,integer,uuid,uuid,text,jsonb),
 public.academyos_fee_totals(uuid,text,date,text),public.academyos_fee_statement(uuid,text,date,text,integer,boolean),
 public.academyos_guardian_fees(uuid,uuid,text,integer,date,text,integer) to service_role;

commit;
