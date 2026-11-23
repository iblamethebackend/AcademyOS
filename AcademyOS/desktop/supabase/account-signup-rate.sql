-- Required for password signup alongside account-signup-verification.sql.
create table if not exists public.academyos_account_signup_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  attempts integer not null
);

alter table public.academyos_account_signup_limits enable row level security;
revoke all on public.academyos_account_signup_limits from public, anon, authenticated;

create or replace function public.academyos_allow_account_signup(p_bucket text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_attempts integer;
begin
  if p_bucket is null or p_bucket !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  insert into public.academyos_account_signup_limits as limits
    (bucket, window_started_at, attempts)
  values (p_bucket, v_now, 1)
  on conflict (bucket) do update
    set attempts = case when limits.window_started_at < v_now - interval '15 minutes'
                        then 1 else limits.attempts + 1 end,
        window_started_at = case when limits.window_started_at < v_now - interval '15 minutes'
                                 then v_now else limits.window_started_at end
    where limits.window_started_at < v_now - interval '15 minutes' or limits.attempts < 8
  returning attempts into v_attempts;

  delete from public.academyos_account_signup_limits
    where window_started_at < v_now - interval '1 day';
  return v_attempts is not null;
end;
$$;

revoke all on function public.academyos_allow_account_signup(text) from public, anon, authenticated;
grant execute on function public.academyos_allow_account_signup(text) to service_role;
