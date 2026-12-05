'use client';
import {useEffect} from 'react';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {getDemoSession,touchDemoSession,clearDemoSession} from '@/features/account/lib/demo-auth';
import {ConnectedSessionActivity} from './connected-session-activity';
export function SessionActivity({clerkManaged=false}:{clerkManaged?:boolean}){
 useEffect(()=>{
  if(clerkManaged)return;
  if(!liveSupabase){
   let lastTouch=0;
   function check(touch=false){
    const session=getDemoSession();
    if(!session){clearDemoSession();window.dispatchEvent(new Event('academyos-session-changed'));if(/^\/(workspace|setup|dashboard)(\/|$)/.test(location.pathname))location.replace('/login?reason=inactive');return}
    if(touch&&Date.now()-lastTouch>=60000){touchDemoSession();lastTouch=Date.now()}
   }
   function activity(event:Event){if(event.isTrusted&&document.visibilityState==='visible')check(true)}
   function visible(){if(document.visibilityState==='visible')check(true)}
   visible();const timer=setInterval(()=>check(false),60000);
   for(const event of ['pointerdown','keydown','wheel','touchstart'])window.addEventListener(event,activity,{passive:true});
   window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
   return()=>{clearInterval(timer);for(const event of ['pointerdown','keydown','wheel','touchstart'])window.removeEventListener(event,activity);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible)};
  }
  const client=browserSupabase();let stopped=false,present=false,busy=false,signingOut=false,lastTouch=0,sessionKey='',expiryTimer:ReturnType<typeof setTimeout>|undefined;
  let request:AbortController|null=null;
  async function signOut(inactive:boolean){
   if(signingOut||stopped)return;signingOut=true;present=false;
   try{await client.auth.signOut({scope:'local'})}catch{/* The server has already blocked the expired session. */}
   window.dispatchEvent(new Event('academyos-session-changed'));
   if(/^\/(workspace|setup|dashboard|teacher|staff|director)(\/|$)/.test(location.pathname))location.replace('/login'+(inactive?'?reason=inactive':''));
   signingOut=false;
  }
  async function check(touch:boolean){
   if(stopped||!present||busy||!navigator.onLine)return;
   if(touch&&Date.now()-lastTouch<60000)return;
   busy=true;const controller=new AbortController();request=controller;const timeout=setTimeout(()=>controller.abort(),10000);
   try{
    const response=await fetch('/api/account/activity',{method:touch?'POST':'GET',cache:'no-store',signal:controller.signal});
    const data=await response.json();
    if(stopped)return;
    if(response.status===401){await signOut(data.code==='SESSION_INACTIVE');return}
    if(response.ok&&data.active&&typeof data.expiresAt==='string'){
     if(touch)lastTouch=Date.now();clearTimeout(expiryTimer);
     const remaining=Date.parse(data.expiresAt)-Date.now();
     if(Number.isFinite(remaining))expiryTimer=setTimeout(()=>void check(false),Math.max(1000,Math.min(remaining,2147483647)));
    }
   }catch{/* A network failure does not count as a sign-out or user activity. */}
   finally{clearTimeout(timeout);busy=false;if(request===controller)request=null}
  }
  function activity(event:Event){if(event.isTrusted&&document.visibilityState==='visible')void check(true)}
  function visible(){if(document.visibilityState==='visible')void check(true)}
  // Avoid calling Auth methods from inside its synchronous event callback.
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
   present=!!session;
   const key=session?session.user.id+'|'+session.user.last_sign_in_at:'',changed=key!==sessionKey;sessionKey=key;
   if(event==='SIGNED_IN'&&changed){lastTouch=0;setTimeout(()=>{if(!stopped&&document.visibilityState==='visible')void check(true)},0)}
   if(event==='SIGNED_OUT'){clearTimeout(expiryTimer);setTimeout(()=>{if(!stopped){window.dispatchEvent(new Event('academyos-session-changed'));if(!signingOut&&/^\/(workspace|setup|dashboard|teacher|staff|director)(\/|$)/.test(location.pathname))location.replace('/login')}},0)}
  });
  void client.auth.getUser().then(({data:{user}})=>{if(stopped)return;present=!!user;if(present&&document.visibilityState==='visible')void check(true)}).catch(()=>{});
  for(const event of ['pointerdown','keydown','wheel','touchstart'])window.addEventListener(event,activity,{passive:true});
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);window.addEventListener('online',visible);
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void check(false)},60000);
  return()=>{stopped=true;request?.abort();subscription.unsubscribe();clearTimeout(expiryTimer);clearInterval(timer);for(const event of ['pointerdown','keydown','wheel','touchstart'])window.removeEventListener(event,activity);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible);window.removeEventListener('online',visible)};
 },[clerkManaged]);
 return clerkManaged?<ConnectedSessionActivity/>:null;
}
