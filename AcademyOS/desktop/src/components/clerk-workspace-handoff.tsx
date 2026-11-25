'use client';

import {useEffect,useRef,useState} from 'react';
import {clerkAccount} from '@/lib/clerk-account-routes';

export function ClerkWorkspaceHandoff() {
 const submit=useRef<HTMLFormElement>(null);
 const started=useRef(false);
 const [showRetry,setShowRetry]=useState(false);
 useEffect(()=>{
  if(!started.current){
   started.current=true;
   submit.current?.requestSubmit();
  }
  const timer=window.setTimeout(()=>setShowRetry(true),7000);
  return ()=>window.clearTimeout(timer);
 },[]);
 return <form ref={submit} method="post" action={clerkAccount.session} className="clerk-handoff-retry">
  {showRetry&&<>
   <p role="status">This is taking longer than expected.</p>
   <button className="button" type="submit">Try again</button>
  </>}
  <noscript><button className="button primary" type="submit">Continue</button></noscript>
 </form>;
}
