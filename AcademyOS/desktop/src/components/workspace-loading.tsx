'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useState} from 'react';
import {Brand} from './brand';
import {DashIcon as Icon} from './dashboard-icons';
import {useTheme} from './theme-toggle';
import {RainbowLoader} from './ui/rainbow-loader';
import {WorkspaceHeader} from './ui/application-shell';
import {AcademicYearSkeleton} from './academic-year-skeleton';
import {workspacePages} from '@/lib/workspace';
import './school-overview.css';
import './workspace-loading.css';

export function SchoolOverviewSkeleton() {
 return <div role="status">
  <span className="summary-sr-only">Preparing your school workspace…</span>
  <div aria-hidden="true" className="summary-skeleton">
   <div className="summary-skeleton-heading"><span/><span/><span/></div>
   <div className="summary-layout app-page-columns">
    <div className="app-data-stack">
     <div className="summary-skeleton-kpis">{[0, 1, 2].map(index => <div key={index}><span/><span/><span/></div>)}</div>
     <div className="summary-skeleton-workload"><span/><span/><span/></div>
     <div className="app-chart-grid"><div><span/><span/></div><div><span/><span/></div></div>
     <div className="summary-skeleton-workload"><span/><span/></div>
    </div>
    <div className="summary-details summary-skeleton-details"><div><span/><span/><span/><span/></div><div><span/><span/><span/></div></div>
   </div>
  </div>
 </div>;
}

export function WorkspaceLoading({error,onRetry,noWorkspace=false}:{error?:string;onRetry?:()=>void;noWorkspace?:boolean}){
 const [slow,setSlow]=useState(false);
 const path=usePathname();
 const academics=path==='/workspace/academics';
 const {theme}=useTheme();
 useEffect(()=>{setSlow(false);if(error)return;const timer=setTimeout(()=>setSlow(true),8000);return()=>clearTimeout(timer)},[error]);
 if(!error&&!slow&&(academics||path==='/workspace'||path==='/workspace/overview'))return <div className={`app-shell workspace-ui summary-loading-shell ${academics?'academic-workspace':'summary-workspace'}`} data-theme={theme}>
  <header className="app-topbar"><div className="app-top-start"><Brand compact href="/workspace"/></div></header>
  <div className="app-shell-body" data-has-nav="true">
   <div className="summary-loading-rail" aria-hidden="true"/>
   <div className="summary-loading-sidebar" aria-hidden="true"/>
   <div className="app-workspace"><div className="app-content-scroll"><main className="app-content">
    {academics?<><WorkspaceHeader title="Academic year" description={workspacePages.find(page=>page.id==='academics')?.description}/><AcademicYearSkeleton/></>:<SchoolOverviewSkeleton/>}
   </main></div></div>
  </div>
 </div>;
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
