import 'server-only';
import type {SupabaseClient,User} from '@supabase/supabase-js';
import {adminSupabase} from '@/server/supabase/admin';
export async function checkSessionActivity(client:SupabaseClient,user:User,touch=false):Promise<{active:boolean;expiresAt?:string}>{
 const {data,error}=await client.auth.getClaims();
 const claims=data?.claims,session=claims?.session_id;
 if(error||claims?.sub!==user.id||typeof session!=='string'||!/^[a-f0-9-]{36}$/i.test(session))return {active:false};
 const result=await adminSupabase().rpc('academyos_check_session_activity',{p_session:session,p_user:user.id,p_touch:touch});
 if(result.error)throw new Error('Session activity service unavailable.');
 return result.data;
}

// The proxy checks the session on every request. Parallel requests from one page used to queue on the session row
// (the RPC locks it), so an "active" answer is reused for up to 30 s per session, and concurrent checks share one
// call. Touches still reach the database at most every 30 s, as the RPC itself throttles them. A session revoked
// by an administrator is refused at the latest 30 s later; signing out clears the cookies immediately.
const activeFor=30_000;
const recent=new Map<string,{until:number;touchedAt:number}>();
const pending=new Map<string,Promise<{active:boolean;expiresAt?:string}>>();
export async function recentSessionActivity(client:SupabaseClient,user:User,touch=false):Promise<{active:boolean;expiresAt?:string}>{
 const {data}=await client.auth.getClaims();
 const session=data?.claims?.session_id;
 if(typeof session!=='string')return checkSessionActivity(client,user,touch);
 const key=user.id+':'+session,now=Date.now(),hit=recent.get(key);
 if(hit&&hit.until>now&&(!touch||now-hit.touchedAt<activeFor))return {active:true};
 const inflight=pending.get(key);
 if(inflight&&!touch)return inflight;
 const check=checkSessionActivity(client,user,touch).then(result=>{
  if(result.active){
   if(recent.size>5000)for(const [entry,value] of recent)if(value.until<=Date.now())recent.delete(entry);
   recent.set(key,{until:Date.now()+activeFor,touchedAt:touch?Date.now():hit?.touchedAt??0});
  }else recent.delete(key);
  return result;
 }).finally(()=>{if(pending.get(key)===check)pending.delete(key)});
 pending.set(key,check);
 return check;
}
