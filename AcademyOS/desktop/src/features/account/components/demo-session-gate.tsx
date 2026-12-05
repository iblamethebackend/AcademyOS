'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {useRouter,usePathname} from 'next/navigation';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {WorkspaceLoading} from '@/shared/ui/workspace-loading';
import {getDemoSession,clearDemoSession,SESSION_KEY} from '@/features/account/lib/demo-auth';
import {clearBrowserClerkSessionCookies} from '@/features/account/lib/clerk-session-cookies';
export function DemoSessionGate({children}:{children:ReactNode}){
 const router=useRouter(),path=usePathname();const [allowed,setAllowed]=useState(false);
 useEffect(()=>{if(liveSupabase)return;function check(){if(getDemoSession()){setAllowed(true)}else{setAllowed(false);router.replace('/login?next='+encodeURIComponent(path))}}function sync(e:StorageEvent){if(e.key===SESSION_KEY&&!e.newValue)clearDemoSession();check()}check();window.addEventListener('focus',check);window.addEventListener('storage',sync);const timer=setInterval(check,60000);return()=>{window.removeEventListener('focus',check);window.removeEventListener('storage',sync);clearInterval(timer)}},[path,router]);
 return (liveSupabase||allowed)?children:<WorkspaceLoading/>;
}
export function DemoSignOut({className='button',showProgress=false,clerkManaged=false,endClerkClientSession}:{
 className?:string;showProgress?:boolean;clerkManaged?:boolean;endClerkClientSession?:()=>Promise<void>;
}){
 const router=useRouter();
 const [signingOut,setSigningOut]=useState(false);
 const [error,setError]=useState('');
 const icon=<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 3H3v18h6m1-9h12m-5-5 5 5-5 5"/></svg>;
 const label=liveSupabase?'Sign out':'Sign out of demo';
 async function signOut(){
  if(signingOut)return;
  setSigningOut(true);setError('');
  window.dispatchEvent(new Event('academyos-signout-started'));
  let navigated=false;
  try{
   if(clerkManaged||document.documentElement.dataset.clerkAuth==='connected'){
    await endClerkClientSession?.().catch(()=>{});
    const response=await fetch('/api/account/entry',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action:'sign-out'}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('Sign-out failed. Try again.');
    clearBrowserClerkSessionCookies();
    location.replace('/login');
    navigated=true;
    return;
   }
   if(liveSupabase){const {error}=await browserSupabase().auth.signOut();if(error)throw error}
   clearDemoSession();
   router.replace('/login');
   router.refresh();
   navigated=true;
  }catch{setError('Sign-out failed. Check your connection and try again.');}
  finally{
   if(!navigated){
    setSigningOut(false);
    window.dispatchEvent(new Event('academyos-signout-failed'));
   }
  }
 }
 return <><button type="button" className={className} disabled={signingOut} aria-busy={signingOut} onClick={signOut}>
  {showProgress&&signingOut?<span className="workspace-signout-spinner" aria-hidden="true"/>:icon}
  {signingOut?'Signing out…':label}
 </button>{error&&<p role="alert" className="error">{error}</p>}</>;
}
