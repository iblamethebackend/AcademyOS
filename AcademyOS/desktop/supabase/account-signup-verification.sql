create table if not exists public.academyos_signup_verification_limits (
  bucket text primary key,
  window_started_at timestamptz not null default now(),
  sends integer not null default 0,
  reserved_at timestamptz,
  sending boolean not null default false,
  sent_at timestamptz,
  attempts integer not null default 0
);

alter table public.academyos_signup_verification_limits enable row level security;
revoke all on public.academyos_signup_verification_limits from public, anon, authenticated;

create or replace function public.academyos_signup_verification(
  p_action text,
  p_email_bucket text,
  p_ip_bucket text default null,
  p_stamp timestamptz default null,
  p_expiry_seconds integer default 3600
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_email public.academyos_signup_verification_limits%rowtype;
  v_ip public.academyos_signup_verification_limits%rowtype;
  v_retry_at timestamptz;
begin
  if p_email_bucket is null or p_email_bucket !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid email bucket';
  end if;

  -- All sends lock the IP row before the email row. Verification only locks the email row.
  if p_action = 'send' then
    if p_ip_bucket is null or p_ip_bucket !~ '^[a-f0-9]{64}$' or p_ip_bucket = p_email_bucket then
      raise exception 'Invalid IP bucket';
    end if;
    insert into public.academyos_signup_verification_limits (bucket) values (p_ip_bucket)
      on conflict do nothing;
    select * into v_ip from public.academyos_signup_verification_limits
      where bucket = p_ip_bucket for update;
  end if;

  insert into public.academyos_signup_verification_limits (bucket) values (p_email_bucket)
    on conflict do nothing;
  select * into v_email from public.academyos_signup_verification_limits
    where bucket = p_email_bucket for update;
  v_now := clock_timestamp();
  v_retry_at := v_email.reserved_at + interval '30 seconds';

  case p_action
    when 'send' then
      if v_email.sends >= 5 and v_email.window_started_at > v_now - interval '1 hour' then
        v_retry_at := greatest(v_retry_at, v_email.window_started_at + interval '1 hour');
      end if;
      if v_ip.sends >= 20 and v_ip.window_started_at > v_now - interval '1 hour' then
        v_retry_at := greatest(v_retry_at, v_ip.window_started_at + interval '1 hour');
      end if;
      if v_retry_at > v_now then
        return jsonb_build_object('status', 'cooldown', 'retryAt', v_retry_at);
      end if;

      update public.academyos_signup_verification_limits
        set window_started_at = case when window_started_at <= v_now - interval '1 hour' then v_now else window_started_at end,
            sends = case when window_started_at <= v_now - interval '1 hour' then 1 else sends + 1 end
        where bucket in (p_email_bucket, p_ip_bucket);
      update public.academyos_signup_verification_limits
        set reserved_at = v_now, sending = true where bucket = p_email_bucket;
      return jsonb_build_object('status', 'allowed', 'stamp', v_now, 'retryAt', v_now + interval '30 seconds');
    when 'sent' then
      update public.academyos_signup_verification_limits
        set sent_at = v_now, attempts = 0, sending = false
        where bucket = p_email_bucket and reserved_at = p_stamp and sending;
    when 'failed' then
      update public.academyos_signup_verification_limits set sending = false
        where bucket = p_email_bucket and reserved_at = p_stamp;
    when 'attempt' then
      if v_email.sending and v_retry_at > v_now then
        return jsonb_build_object('status', 'sending', 'retryAt', v_retry_at);
      end if;
      if v_email.sent_at is not null and v_email.sent_at + make_interval(secs => p_expiry_seconds) <= v_now then
        return jsonb_build_object('status', 'expired');
      end if;
      if v_email.attempts >= 5 then
        return jsonb_build_object('status', 'locked', 'retryAt', v_retry_at);
      end if;

      -- Reserve the attempt before calling Auth, so parallel requests share the five-try limit.
      update public.academyos_signup_verification_limits set attempts = attempts + 1
        where bucket = p_email_bucket;
      return jsonb_build_object('status', 'allowed', 'stamp', v_email.sent_at, 'lastTry', v_email.attempts = 4, 'retryAt', v_retry_at);
    when 'refund' then
      update public.academyos_signup_verification_limits set attempts = greatest(attempts - 1, 0)
        where bucket = p_email_bucket and sent_at is not distinct from p_stamp;
    else
      raise exception 'Invalid verification action';
  end case;

  return jsonb_build_object('status', 'ok');
end;
$$;

revoke all on function public.academyos_signup_verification(text, text, text, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.academyos_signup_verification(text, text, text, timestamptz, integer)
  to service_role;
