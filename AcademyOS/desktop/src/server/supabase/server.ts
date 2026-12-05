import 'server-only';
import {createServerClient} from '@supabase/ssr';
import type {UserResponse} from '@supabase/supabase-js';
import {cookies,headers} from 'next/headers';
import {supabaseConfig} from '@/shared/lib/supabase/config';
import {sessionCookieDigest,validSessionProof,verifiedSessionHeader} from '@/server/auth/verified-session';

// Recently verified users by session-cookie digest. An entry is only reused for a request the proxy has verified
// for these exact cookies (JWT signature and expiry, plus an active session row checked within the last 30 s; see
// recentSessionActivity). Profile changes rewrite the session cookie and so miss the cache.
const userTtl = 30_000;
const users = new Map<string,{at:number;result:Promise<UserResponse>}>();

export async function serverSupabase(){
 const store=await cookies();
 const {url,key}=supabaseConfig();
 const client=createServerClient(url,key,{
  cookies:{
   getAll:()=>store.getAll(),
   setAll:(values)=>{
    try{values.forEach(({name,value,options})=>store.set(name,value,options))}
    catch{/* Server Component cookie writes are handled by proxy. */}
   }
  }
 });
 const getUser=client.auth.getUser.bind(client.auth);
 client.auth.getUser=(async (jwt?:string)=>{
  if(jwt)return getUser(jwt);
  const digest=sessionCookieDigest(store.getAll());
  if(!digest)return getUser();
  const now=Date.now(),hit=users.get(digest);
  if(hit&&now-hit.at<userTtl){
   const cached=await hit.result.catch(()=>null);
   const proof=(await headers()).get(verifiedSessionHeader);
   if(cached?.data.user&&!cached.error&&validSessionProof(proof,digest,cached.data.user.id))return cached;
  }
  const result=getUser();
  users.set(digest,{at:now,result});
  result.then(value=>{if(value.error||!value.data.user)users.delete(digest)},()=>users.delete(digest));
  if(users.size>2000)for(const [entry,value] of users)if(now-value.at>=userTtl)users.delete(entry);
  return result;
 }) as typeof client.auth.getUser;
 return client;
}
