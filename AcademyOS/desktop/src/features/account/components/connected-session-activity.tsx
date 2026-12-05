'use client';

import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {clerkAccount} from '@/features/account/lib/clerk-account-routes';
import {DemoSignOut} from './demo-session-gate';
import './connected-session-activity.css';

const workspacePath=/^\/(workspace|setup|dashboard|teacher|staff|director|family)(\/|$)/;

export function ConnectedSessionActivity(){
 const pathname=usePathname();
 const [attempt,setAttempt]=useState(0);
 const [issue,setIssue]=useState('');

 useEffect(()=>{
  if(!workspacePath.test(pathname))return;
  let stopped=false,busy=false,blocked=false,repaired=false,signingOut=false,lastTouch=0;
  let request:AbortController|undefined;
  let expiryTimer:ReturnType<typeof setTimeout>|undefined;
  setIssue('');

  async function check(touch:boolean){
   if(stopped||busy||blocked||!navigator.onLine||document.visibilityState!=='visible')return;
   if(touch&&Date.now()-lastTouch<60_000)return;
   if(touch)lastTouch=Date.now();
   busy=true;
   const controller=new AbortController();
   request=controller;
   const timeout=setTimeout(()=>controller.abort(),15_000);
   try{
    let response=await fetch('/api/account/activity',{
     method:touch?'POST':'GET',cache:'no-store',signal:controller.signal,
    });
    let data=await response.json();
    if(stopped||signingOut)return;

    if(response.status===401&&data.code==='WORKSPACE_SESSION_REQUIRED'){
     if(!repaired){
      repaired=true;
      const repair=await fetch(clerkAccount.session,{
       method:'POST',headers:{Accept:'application/json'},redirect:'error',signal:controller.signal,
      });
      if(!repair.ok)throw new Error('Workspace reconnect failed.');
      const {destination}=await repair.json();
      if(destination!=='/dashboard')throw new Error('Workspace reconnect was not accepted.');
      response=await fetch('/api/account/activity',{cache:'no-store',signal:controller.signal});
      data=await response.json();
      if(stopped||signingOut)return;
     }
     if(response.status===401){
      blocked=true;
      setIssue('Your school session needs to reconnect.');
      return;
     }
    }

    if(response.status===401&&(data.code==='SIGNED_OUT'||data.code==='SESSION_INACTIVE')){
     blocked=true;
     window.location.replace(clerkAccount.signIn+(data.code==='SESSION_INACTIVE'?'?reason=inactive':''));
     return;
    }
    if(response.ok&&data.active){
     if(typeof data.expiresAt==='string'){
      clearTimeout(expiryTimer);
      const remaining=Date.parse(data.expiresAt)-Date.now();
      if(Number.isFinite(remaining))expiryTimer=setTimeout(()=>void check(false),Math.max(1000,Math.min(remaining,2147483647)));
     }
    }
   }catch{
    if(!stopped&&!signingOut&&repaired){
     blocked=true;
     setIssue('Your school session needs to reconnect.');
    }
   }finally{
    clearTimeout(timeout);
    busy=false;
    if(request===controller)request=undefined;
   }
  }

  function activity(event:Event){if(event.isTrusted)void check(true);}
  function visible(){void check(true);}
  function pause(){
   signingOut=true;blocked=true;
   request?.abort();
   clearTimeout(expiryTimer);
  }
  function resume(){signingOut=false;blocked=false;lastTouch=0;void check(true);}
  window.addEventListener('academyos-signout-started',pause);
  window.addEventListener('academyos-signout-failed',resume);
  void check(true);
  for(const event of ['pointerdown','keydown','wheel','touchstart'])window.addEventListener(event,activity,{passive:true});
  window.addEventListener('focus',visible);
  window.addEventListener('online',visible);
  document.addEventListener('visibilitychange',visible);
  const interval=setInterval(()=>void check(false),60_000);
  return()=>{
   stopped=true;
   request?.abort();
   clearTimeout(expiryTimer);
   clearInterval(interval);
   for(const event of ['pointerdown','keydown','wheel','touchstart'])window.removeEventListener(event,activity);
   window.removeEventListener('academyos-signout-started',pause);
   window.removeEventListener('academyos-signout-failed',resume);
   window.removeEventListener('focus',visible);
   window.removeEventListener('online',visible);
   document.removeEventListener('visibilitychange',visible);
  };
 },[pathname,attempt]);

 return issue?<aside className="session-reconnect-notice" role="alert">
  <p>{issue}</p>
  <div>
   <button className="button primary" type="button" onClick={()=>setAttempt(value=>value+1)}>Reconnect</button>
   <DemoSignOut clerkManaged/>
  </div>
 </aside>:null;
}
