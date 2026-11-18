begin;
create table if not exists public.academyos_session_activity (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 last_activity_at timestamptz not null,
 expired_at timestamptz
);
create index if not exists academyos_session_activity_user_idx on public.academyos_session_activity(user_id);
alter table public.academyos_session_activity enable row level security;
revoke all on public.academyos_session_activity from public,anon,authenticated;
grant all on public.academyos_session_activity to service_role;
grant select(id,user_id,created_at) on auth.sessions to service_role;
create or replace function public.academyos_check_session_activity(p_session uuid,p_user uuid,p_touch boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare started timestamptz; activity public.academyos_session_activity;
begin
 select created_at into started from auth.sessions where id=p_session and user_id=p_user;
 if started is null then return jsonb_build_object('active',false); end if;
 insert into public.academyos_session_activity(session_id,user_id,last_activity_at) values(p_session,p_user,least(started,now())) on conflict(session_id) do nothing;
 select * into activity from public.academyos_session_activity where session_id=p_session and user_id=p_user for update;
 if activity.session_id is null then return jsonb_build_object('active',false); end if;
 -- Check before updating: returning to an expired session must never revive it.
 if activity.expired_at is not null or activity.last_activity_at<=now()-interval '3 days' then
  update public.academyos_session_activity set expired_at=coalesce(expired_at,now()) where session_id=p_session;
  return jsonb_build_object('active',false);
 end if;
 if p_touch and activity.last_activity_at<now()-interval '30 seconds' then
  update public.academyos_session_activity set last_activity_at=now() where session_id=p_session returning * into activity;
 end if;
 return jsonb_build_object('active',true,'expiresAt',activity.last_activity_at+interval '3 days');
end $$;
revoke all on function public.academyos_check_session_activity(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.academyos_check_session_activity(uuid,uuid,boolean) to service_role;
commit;
