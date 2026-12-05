-- Platform admin console: operator accounts, plans, manual billing, feature flags,
-- announcements, support tickets and an append-only audit log.
-- Every table is service-role only. The console reads and writes through server routes
-- that verify an active platform admin first; mutations go through
-- academyos_platform_admin_apply (next migration) so the audit row commits with the change.
begin;

create table if not exists public.academyos_platform_admins (
 id uuid primary key default gen_random_uuid(),
 user_id uuid unique references auth.users(id) on delete set null,
 email text not null unique check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
 name text not null default '' check (length(name) <= 120),
 role text not null check (role in ('super_admin','support','billing','read_only')),
 status text not null default 'pending' check (status in ('pending','active','revoked')),
 invited_by uuid references auth.users(id) on delete set null,
 activated_at timestamptz,
 revoked_at timestamptz,
 last_seen_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.academyos_platform_plans (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(code) between 2 and 40),
 name text not null check (length(trim(name)) between 2 and 60),
 description text not null default '' check (length(description) <= 400),
 price_monthly_inr numeric(12,2) not null default 0 check (price_monthly_inr >= 0),
 price_yearly_inr numeric(12,2) not null default 0 check (price_yearly_inr >= 0),
 max_students integer check (max_students is null or max_students >= 0),
 max_staff integer check (max_staff is null or max_staff >= 0),
 max_campuses integer check (max_campuses is null or max_campuses >= 0),
 storage_gb integer check (storage_gb is null or storage_gb >= 0),
 features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
 trial_days integer not null default 14 check (trial_days between 0 and 365),
 active boolean not null default true,
 is_default boolean not null default false,
 sort_order integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists academyos_platform_plans_one_default on public.academyos_platform_plans(is_default) where is_default;

create table if not exists public.academyos_tenant_subscriptions (
 workspace_id uuid primary key references public.academyos_workspaces(id) on delete cascade,
 plan_id uuid references public.academyos_platform_plans(id) on delete restrict,
 status text not null default 'trialing' check (status in ('trialing','active','past_due','suspended','cancelled')),
 previous_status text check (previous_status in ('trialing','active','past_due')),
 billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','yearly')),
 seats integer check (seats is null or seats >= 0),
 discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
 current_period_start date,
 current_period_end date,
 trial_ends_at timestamptz,
 suspended_reason text check (length(suspended_reason) <= 500),
 suspended_at timestamptz,
 cancelled_at timestamptz,
 deletion_scheduled_for date,
 billing_email text check (billing_email is null or length(billing_email) <= 254),
 notes text not null default '' check (length(notes) <= 2000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (current_period_end is null or current_period_start is null or current_period_end >= current_period_start)
);
create index if not exists academyos_tenant_subscriptions_plan_idx on public.academyos_tenant_subscriptions(plan_id);

create sequence if not exists public.academyos_platform_invoice_seq start 1001;
create table if not exists public.academyos_platform_invoices (
 id uuid primary key default gen_random_uuid(),
 number text not null unique,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 plan_id uuid references public.academyos_platform_plans(id) on delete set null,
 status text not null default 'draft' check (status in ('draft','issued','paid','void')),
 currency text not null default 'INR' check (currency = 'INR'),
 line_items jsonb not null default '[]'::jsonb check (jsonb_typeof(line_items) = 'array'),
 subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
 discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
 gst_rate numeric(5,2) not null default 18 check (gst_rate between 0 and 40),
 gst_amount numeric(12,2) not null default 0 check (gst_amount >= 0),
 total numeric(12,2) not null default 0 check (total >= 0),
 amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
 period_start date,
 period_end date,
 due_date date,
 notes text not null default '' check (length(notes) <= 2000),
 issued_at timestamptz,
 paid_at timestamptz,
 voided_at timestamptz,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists academyos_platform_invoices_workspace_idx on public.academyos_platform_invoices(workspace_id, created_at desc);
create index if not exists academyos_platform_invoices_status_idx on public.academyos_platform_invoices(status, due_date);

create table if not exists public.academyos_platform_payments (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references public.academyos_platform_invoices(id) on delete cascade,
 amount numeric(12,2) not null check (amount > 0),
 method text not null check (method in ('bank_transfer','upi','card','cheque','cash','other')),
 reference text not null default '' check (length(reference) <= 120),
 paid_on date not null default current_date,
 recorded_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists academyos_platform_payments_invoice_idx on public.academyos_platform_payments(invoice_id);

create table if not exists public.academyos_feature_flags (
 key text primary key check (key ~ '^[a-z][a-z0-9_.-]{1,47}$'),
 name text not null check (length(trim(name)) between 2 and 80),
 description text not null default '' check (length(description) <= 400),
 default_enabled boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.academyos_tenant_feature_overrides (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 flag_key text not null references public.academyos_feature_flags(key) on delete cascade,
 enabled boolean not null,
 reason text not null default '' check (length(reason) <= 300),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key (workspace_id, flag_key)
);

create table if not exists public.academyos_platform_announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(trim(title)) between 3 and 120),
 body text not null default '' check (length(body) <= 600),
 severity text not null default 'info' check (severity in ('info','success','warning','critical')),
 audience text not null default 'all' check (audience in ('all','plan','tenants')),
 plan_ids uuid[] not null default '{}',
 workspace_ids uuid[] not null default '{}',
 starts_at timestamptz not null default now(),
 ends_at timestamptz,
 dismissible boolean not null default true,
 active boolean not null default true,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_at is null or ends_at > starts_at)
);
create index if not exists academyos_platform_announcements_live_idx on public.academyos_platform_announcements(active, starts_at, ends_at);

create table if not exists public.academyos_tenant_notes (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 body text not null check (length(trim(body)) between 1 and 4000),
 author_id uuid references auth.users(id) on delete set null,
 author_email text not null default '',
 created_at timestamptz not null default now()
);
create index if not exists academyos_tenant_notes_workspace_idx on public.academyos_tenant_notes(workspace_id, created_at desc);

create sequence if not exists public.academyos_support_ticket_seq start 1001;
create table if not exists public.academyos_support_tickets (
 id uuid primary key default gen_random_uuid(),
 number bigint not null unique default nextval('public.academyos_support_ticket_seq'),
 workspace_id uuid references public.academyos_workspaces(id) on delete set null,
 subject text not null check (length(trim(subject)) between 3 and 160),
 status text not null default 'open' check (status in ('open','pending','resolved','closed')),
 priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
 requester_email text not null default '' check (length(requester_email) <= 254),
 assignee_id uuid references public.academyos_platform_admins(id) on delete set null,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists academyos_support_tickets_status_idx on public.academyos_support_tickets(status, updated_at desc);
create index if not exists academyos_support_tickets_workspace_idx on public.academyos_support_tickets(workspace_id);

create table if not exists public.academyos_support_messages (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.academyos_support_tickets(id) on delete cascade,
 body text not null check (length(trim(body)) between 1 and 6000),
 internal boolean not null default false,
 author_id uuid references auth.users(id) on delete set null,
 author_email text not null default '',
 created_at timestamptz not null default now()
);
create index if not exists academyos_support_messages_ticket_idx on public.academyos_support_messages(ticket_id, created_at);

create table if not exists public.academyos_platform_audit_log (
 id bigint generated always as identity primary key,
 actor_id uuid,
 actor_email text not null default '',
 actor_role text not null default '',
 action text not null,
 target_type text not null default '',
 target_id text not null default '',
 workspace_id uuid,
 before jsonb,
 after jsonb,
 ip text,
 user_agent text,
 created_at timestamptz not null default now()
);
create index if not exists academyos_platform_audit_created_idx on public.academyos_platform_audit_log(created_at desc);
create index if not exists academyos_platform_audit_workspace_idx on public.academyos_platform_audit_log(workspace_id, created_at desc);
create index if not exists academyos_platform_audit_action_idx on public.academyos_platform_audit_log(action, created_at desc);

-- The audit log is append-only, even for the service role.
create or replace function public.academyos_platform_audit_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'The platform audit log is append-only.' using errcode='42501'; end $$;
drop trigger if exists academyos_platform_audit_immutable on public.academyos_platform_audit_log;
create trigger academyos_platform_audit_immutable before update or delete on public.academyos_platform_audit_log
 for each row execute function public.academyos_platform_audit_immutable();

do $$
declare t text;
begin
 foreach t in array array['academyos_platform_admins','academyos_platform_plans','academyos_tenant_subscriptions',
  'academyos_platform_invoices','academyos_platform_payments','academyos_feature_flags','academyos_tenant_feature_overrides',
  'academyos_platform_announcements','academyos_tenant_notes','academyos_support_tickets','academyos_support_messages',
  'academyos_platform_audit_log'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('grant select, insert, update, delete on public.%I to service_role', t);
 end loop;
end $$;
revoke all on sequence public.academyos_platform_invoice_seq, public.academyos_support_ticket_seq from public, anon, authenticated;
grant usage, select on sequence public.academyos_platform_invoice_seq, public.academyos_support_ticket_seq to service_role;
revoke all on function public.academyos_platform_audit_immutable() from public, anon, authenticated;

commit;
