// Uses an existing Auth session inside a transaction; all test writes roll back.
const query=`begin;
set local role service_role;
do $$
declare sid uuid; uid uuid; result jsonb; stamp timestamptz;
begin
 select id,user_id into sid,uid from auth.sessions limit 1;
 if sid is null then raise exception 'An existing authenticated session is required'; end if;
 insert into public.academyos_session_activity(session_id,user_id,last_activity_at) values(sid,uid,now()-interval '2 days') on conflict(session_id) do update set last_activity_at=excluded.last_activity_at,expired_at=null;
 select last_activity_at into stamp from public.academyos_session_activity where session_id=sid;
 result:=public.academyos_check_session_activity(sid,uid,false);
 if not (result->>'active')::boolean then raise exception 'Active session rejected'; end if;
 if stamp<>(select last_activity_at from public.academyos_session_activity where session_id=sid) then raise exception 'Background check extended inactivity'; end if;
 result:=public.academyos_check_session_activity(sid,uid,true);
 if not (result->>'active')::boolean or (result->>'expiresAt')::timestamptz<now()+interval '2 days 23 hours' then raise exception 'Activity did not extend session'; end if;
 result:=public.academyos_check_session_activity(sid,gen_random_uuid(),true);
 if (result->>'active')::boolean then raise exception 'Wrong user accepted'; end if;
 update public.academyos_session_activity set last_activity_at=now()-interval '3 days',expired_at=null where session_id=sid;
 result:=public.academyos_check_session_activity(sid,uid,true);
 if (result->>'active')::boolean then raise exception 'Expired session revived by activity'; end if;
 update public.academyos_session_activity set last_activity_at=now() where session_id=sid;
 result:=public.academyos_check_session_activity(sid,uid,true);
 if (result->>'active')::boolean then raise exception 'Expired marker was ignored'; end if;
 if has_table_privilege('authenticated','public.academyos_session_activity','SELECT') or has_function_privilege('authenticated','public.academyos_check_session_activity(uuid,uuid,boolean)','EXECUTE') then raise exception 'Activity tracking exposed to client'; end if;
end $$;
rollback;`;
(async()=>{const ref=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];const response=await fetch('https://api.supabase.com/v1/projects/'+ref+'/database/query',{method:'POST',headers:{Authorization:'Bearer '+process.env.SUPABASE_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query})});if(!response.ok)throw Error(await response.text());console.log('PASS: real server role, three-day boundary, activity extends expiry, background checks do not extend expiry, expired sessions cannot revive, user binding and restricted permissions. Test writes rolled back.');})().catch(error=>{console.error(error.message);process.exit(1)});
