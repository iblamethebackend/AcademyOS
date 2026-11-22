'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {DashIcon as Icon} from './dashboard-icons';
import {RainbowLoader} from './ui/rainbow-loader';
import './workspace-loading.css';

export function WorkspaceLoading({error,onRetry,noWorkspace=false}:{error?:string;onRetry?:()=>void;noWorkspace?:boolean}){
 const [slow,setSlow]=useState(false);
 useEffect(()=>{setSlow(false);if(error)return;const timer=setTimeout(()=>setSlow(true),8000);return()=>clearTimeout(timer)},[error]);
 return <main className="workspace-loading-screen">
  <section className={'workspace-loading-card'+(error?' has-error':'')} aria-labelledby="workspace-loading-title">
   {error?<span className="workspace-loading-indicator" aria-hidden="true"><Icon name="warning" size={21}/></span>:<RainbowLoader/>}
   <div className="workspace-loading-copy" role={error?'alert':'status'} aria-live="polite" aria-atomic="true">
    <h1 id="workspace-loading-title">{error?'Unable to open your workspace':'Opening your workspace…'}</h1>
    <p>{error||(slow?'Still connecting. Thanks for your patience.':'Getting your school ready for the day.')}</p>
   </div>
   {(error||slow)&&<div className="workspace-loading-actions">{onRetry&&<button type="button" onClick={onRetry}>Try again<Icon name="arrow" size={14}/></button>}{noWorkspace?<Link href="/register-school">Set up your school</Link>:<Link href="/login">Back to sign in</Link>}</div>}
  </section>
 </main>;
}
