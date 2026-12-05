'use client';

import {useEffect,useState} from 'react';
import {clerkAccount} from '@/features/account/lib/clerk-account-routes';
import {clearBrowserClerkSessionCookies} from '@/features/account/lib/clerk-session-cookies';
import {DemoSignOut} from './demo-session-gate';
import {Brand} from '@/shared/ui/brand';
import {WorkspaceLoadingShell,WorkspaceLoadingStatus} from '@/shared/ui/workspace-loading';

const timeoutMs=12_000;

export function ClerkWorkspaceHandoff() {
 const [attempt,setAttempt]=useState(0);
 const [error,setError]=useState('');

 useEffect(()=>{
  const controller=new AbortController();
  let disposed=false;
  const timeout=window.setTimeout(()=>controller.abort(),timeoutMs);

  async function openWorkspace(){
   try{
    const response=await fetch(clerkAccount.session,{
     method:'POST',headers:{Accept:'application/json'},redirect:'error',signal:controller.signal,
    });
    if(!response.ok)throw new Error('Workspace handoff failed.');
    const {destination}=await response.json();
    if(typeof destination!=='string'||
      destination!=='/dashboard'&&destination!==clerkAccount.signIn&&
      !destination.startsWith(clerkAccount.complete+'?status='))throw new Error('Invalid handoff destination.');
    if(!disposed){
     const target=destination===clerkAccount.signIn?clerkAccount.recover:destination;
     if(target===clerkAccount.recover)clearBrowserClerkSessionCookies();
     window.location.replace(target);
    }
   }catch{
    if(!disposed)setError(controller.signal.aborted
     ? 'The school session didn’t respond in time.'
     : 'We couldn’t connect your school session.');
   }finally{window.clearTimeout(timeout);}
  }

  queueMicrotask(()=>{if(!disposed)void openWorkspace();});
  return ()=>{disposed=true;controller.abort();window.clearTimeout(timeout);};
 },[attempt]);

 if(error)return <main className="clerk-handoff-shell">
  <Brand href="/" compact/>
  <section className="clerk-handoff" aria-labelledby="clerk-handoff-title">
   <h1 id="clerk-handoff-title">We couldn’t open your workspace</h1>
   <p role="alert">{error}</p>
   <div className="clerk-handoff-actions">
    <button className="button primary" type="button" onClick={()=>{setError('');setAttempt(value=>value+1);}}>Try again</button>
    <DemoSignOut clerkManaged/>
   </div>
  </section>
 </main>;

 return <WorkspaceLoadingShell>
  <WorkspaceLoadingStatus label="Opening your workspace…" actions={<noscript>
   <form className="workspace-loading-actions" method="post" action={clerkAccount.session}>
    <button className="button primary" type="submit">Continue to workspace</button>
   </form>
  </noscript>}/>
 </WorkspaceLoadingShell>;
}
