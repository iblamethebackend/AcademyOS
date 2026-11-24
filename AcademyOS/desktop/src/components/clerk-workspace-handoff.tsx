'use client';

import {useEffect,useRef} from 'react';
import {clerkAccount} from '@/lib/clerk-account-routes';

export function ClerkWorkspaceHandoff() {
 const submit=useRef<HTMLFormElement>(null);
 const started=useRef(false);
 useEffect(()=>{
  if(started.current)return;
  started.current=true;
  submit.current?.requestSubmit();
 },[]);
 return <form ref={submit} method="post" action={clerkAccount.session}>
  <button className="button primary" type="submit">Continue to your workspace</button>
 </form>;
}
