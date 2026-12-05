'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {signupsPaused} from '@/features/account/lib/signup-availability';
import {trackPublicEvent} from '@/features/site/lib/public-analytics';
import {createContext,useContext,useEffect,useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {MotionConfig} from 'motion/react';
import {useTheme} from '@/shared/ui/theme-toggle';
import {PublicNavbar} from './public-navbar';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {useLandingAccount} from './use-landing-account';
import {SiteFooter} from '@/features/site/components/footer';
import '@/features/site/components/site.css';

type PublicSettings={accountHref:string;accountLabel:string;accountLoading:boolean;signedIn:boolean;guest:boolean;theme:'light'|'dark';toggleTheme:()=>void;paused:boolean;reduced:boolean;toggleMotion:()=>void};
const Settings=createContext<PublicSettings|null>(null);
export function usePublicSettings(){const value=useContext(Settings);if(!value)throw new Error('MarketingShell required');return value}

export function LandingAccountLink({className,label,iconSize=17}:{className?:string;label?:string;iconSize?:number}){
 const {accountHref,accountLabel,accountLoading,signedIn}=usePublicSettings();
 const content=<>{signupsPaused&&!signedIn?accountLabel:label||accountLabel}<Icon name="arrow" size={iconSize}/></>;
 if(accountLoading&&!signupsPaused)return <span className={(className?className+' ':'')+'os-account-slot'} aria-hidden="true">{content}</span>;
 return <Link className={className} href={accountHref}>{content}</Link>;
}

export function MarketingShell({children,layout='marketing'}:{children:ReactNode;layout?:'marketing'|'homepage'|'demo'}){
 const home=layout==='homepage';
 const account=useLandingAccount();
 const accountHref=account.destination||'/register-school';
 const accountLabel=accountHref==='/register-school'
  ? account.destination&&!signupsPaused?'Continue setup':'Register your school'
  : accountHref==='/login'?'Open your account':'Go to dashboard';
 const root=useRef<HTMLDivElement>(null);
 const pathname=usePathname();
 const trackedPath=useRef<string|null>(null);
 const {theme,toggleTheme}=useTheme();
 const [motionOff,setMotionOff]=useState(false),[reduced,setReduced]=useState(false);
 const paused=motionOff||reduced;
 useEffect(()=>{
  if(!paused)return;
  const previous=document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior='auto';
  return ()=>{document.documentElement.style.scrollBehavior=previous};
 },[paused]);
 useEffect(()=>{
  const pref=matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>setReduced(pref.matches);sync();pref.addEventListener('change',sync);
  try{setMotionOff(localStorage.getItem('academyos.public-motion')==='off')}catch{}
  return()=>pref.removeEventListener('change',sync);
 },[]);
 function toggleMotion(){setMotionOff(!motionOff);try{localStorage.setItem('academyos.public-motion',motionOff?'on':'off')}catch{}}
 const guest=!account.loading&&!account.destination;
 useEffect(()=>{
  if(layout==='demo'||trackedPath.current===pathname)return;
  trackedPath.current=pathname;
  trackPublicEvent('$pageview');
 },[layout,pathname]);
 function trackSignup(event:MouseEvent<HTMLDivElement>){
  if(layout==='demo'||!(event.target instanceof Element))return;
  const link=event.target.closest('a');
  if(link?.origin===location.origin&&(link.pathname==='/signup'||(guest&&!signupsPaused&&link.pathname==='/register-school'))){
   trackPublicEvent('signup_clicked');
  }
 }
 const header=<PublicNavbar theme={theme} toggleTheme={toggleTheme} account={account}/>;
 // `.site-page` carries the site tokens (components/site/site.css); `.academy-home` adds the homepage sections;
 // `.lp-root` is kept as a hook for book-a-demo.css, which styles its own dark appearance from it.
 return <Settings.Provider value={{accountHref,accountLabel,accountLoading:account.loading,signedIn:!!account.destination,guest,theme,toggleTheme,paused,reduced,toggleMotion}}>
  <div ref={root} className={'site-page '+(home?'academy-home':'lp-root')+(layout==='demo'?' site-demo':'')} data-theme={theme} data-motion={paused?'off':'on'} onClickCapture={trackSignup}>
   <a href="#landing-main" className="mh-skip">Skip to content</a>
   {header}
   <MotionConfig reducedMotion={paused?'always':'never'}>
    {children}
    <SiteFooter theme={theme} toggleTheme={toggleTheme} paused={paused} reduced={reduced} toggleMotion={toggleMotion}/>
   </MotionConfig>
  </div>
 </Settings.Provider>
}
