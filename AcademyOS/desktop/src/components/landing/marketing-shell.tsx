'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {trackPublicEvent} from '@/lib/public-analytics';
import {createContext,useContext,useEffect,useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {Brand} from '../brand';
import {useTheme} from '../theme-toggle';
import {PublicNavbar} from './public-navbar';
import {DashIcon as Icon} from '../dashboard-icons';
import {useLandingAccount} from './use-landing-account';
import {useLandingMotion} from './use-landing-motion';
import {products,workspaces,resources,trustPages,type MarketingPage} from './marketing-catalog';
import './landing-page.css';
import './landing-motion.css';
import './connected-school.css';
import './school-platform.css';
import './public-theme.css';
import './public-mac.css';

type PublicSettings={accountHref:string;accountLabel:string;accountLoading:boolean;signedIn:boolean;guest:boolean;theme:'light'|'dark';toggleTheme:()=>void;paused:boolean;reduced:boolean;toggleMotion:()=>void};
const Settings=createContext<PublicSettings|null>(null);
export function usePublicSettings(){const value=useContext(Settings);if(!value)throw new Error('MarketingShell required');return value}
const navGroups=[{label:'Product',pages:products},{label:'Workspaces',pages:workspaces},{label:'Resources',pages:resources.filter(p=>!['pricing','legal'].includes(p.path))}];
const footerGroups=[...navGroups,{label:'Trust',pages:[resources.find(p=>p.path==='legal')!,...trustPages]}];

export function LandingAccountLink({className,label,iconSize=17}:{className?:string;label?:string;iconSize?:number}){
 const {accountHref,accountLabel,accountLoading,signedIn}=usePublicSettings();
 const content=<>{signupsPaused&&!signedIn?accountLabel:label||accountLabel}<Icon name="arrow" size={iconSize}/></>;
 if(accountLoading&&!signupsPaused)return <span className={(className?className+' ':'')+'os-account-slot'} aria-hidden="true">{content}</span>;
 return <Link className={className} href={accountHref}>{content}</Link>;
}

function SiteLinks({pages}:{pages:MarketingPage[]}){return <>{pages.map(p=><Link key={p.path} prefetch={false} href={'/'+p.path}>{p.label}</Link>)}</>}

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
 useLandingMotion(root,paused);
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
 return <Settings.Provider value={{accountHref,accountLabel,accountLoading:account.loading,signedIn:!!account.destination,guest,theme,toggleTheme,paused,reduced,toggleMotion}}>
  {home?<div ref={root} className="academy-home" data-theme={theme} data-motion={paused?'off':'on'} onClickCapture={trackSignup}><a href="#landing-main" className="mh-skip">Skip to content</a>{header}{children}</div>:<div ref={root} className={'lp-root os-public'+(layout==='demo'?' ac-home-shell':'')} data-theme={theme} data-motion={paused?'off':'on'} onClickCapture={trackSignup}>
   <a href="#landing-main" className="lp-skip">Skip to content</a><div className="lp-reading-progress" aria-hidden="true"/>
   {header}
   {children}
   <footer className="lp-footer lp-wrap os-footer"><div><Brand href="/" compact/><p>School operations, teaching and campus life.</p><Link href="/platform/try-now">Explore the platform →</Link></div>
    {footerGroups.map(g=><nav key={g.label} aria-label={g.label+' pages'}><strong>{g.label}</strong><SiteLinks pages={g.pages}/>{g.label==='Resources'&&<Link href="/pricing">Pricing</Link>}</nav>)}
    <div className="lp-footer-bottom"><span>© {new Date().getFullYear()} AcademyOS</span><div><Link href="/legal">Trust centre</Link><button type="button" disabled={reduced} onClick={toggleMotion}>{paused?'Motion reduced':'Reduce motion'}<Icon name="spark" size={13}/></button></div></div>
   </footer>
  </div>}
 </Settings.Provider>
}
