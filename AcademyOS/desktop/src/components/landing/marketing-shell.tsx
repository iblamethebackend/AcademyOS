'use client';

import Link from 'next/link';
import {signupsPaused} from '@/lib/signup-availability';
import {usePathname} from 'next/navigation';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {Brand} from '../brand';
import {DashIcon as Icon} from '../dashboard-icons';
import {useLandingAccount} from './use-landing-account';
import {useLandingMotion} from './use-landing-motion';
import {products,workspaces,resources,trustPages,type MarketingPage} from './marketing-catalog';
import './landing-page.css';
import './landing-motion.css';
import './connected-school.css';
import './school-platform.css';
import './public-theme.css';

type PublicSettings={accountHref:string;accountLabel:string;accountLoading:boolean;signedIn:boolean;guest:boolean;theme:'light'|'dark';paused:boolean;reduced:boolean;toggleMotion:()=>void};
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
 const pathname=usePathname();
 const account=useLandingAccount();
 const accountHref=account.destination||'/register-school';
 const accountLabel=accountHref==='/register-school'
  ? account.destination&&!signupsPaused?'Continue setup':'Register your school'
  : accountHref==='/login'?'Open your account':'Go to dashboard';
 const root=useRef<HTMLDivElement>(null),header=useRef<HTMLElement>(null),menuButton=useRef<HTMLButtonElement>(null);
 const [theme,setTheme]=useState<'light'|'dark'>('light'),[motionOff,setMotionOff]=useState(false),[reduced,setReduced]=useState(false);
 const [menu,setMenu]=useState(false),[group,setGroup]=useState(''),[showDock,setShowDock]=useState(false);
 const paused=motionOff||reduced;
 useLandingMotion(root,paused);
 useEffect(()=>{
  const pref=matchMedia('(prefers-reduced-motion: reduce)');const sync=()=>setReduced(pref.matches);sync();pref.addEventListener('change',sync);
  try{if(!home&&localStorage.getItem('academyos.landing-theme')==='dark')setTheme('dark');setMotionOff(localStorage.getItem('academyos.public-motion')==='off')}catch{}
  if(home)return()=>pref.removeEventListener('change',sync);
  const observer=new IntersectionObserver(([e])=>setShowDock(!e.isIntersecting&&e.boundingClientRect.top<0));
  const hero=root.current?.querySelector('main>section:first-child');if(hero)observer.observe(hero);
  function outside(e:PointerEvent){if(!header.current?.contains(e.target as Node)){setGroup('');setMenu(false)}}
  document.addEventListener('pointerdown',outside);
  return()=>{pref.removeEventListener('change',sync);observer.disconnect();document.removeEventListener('pointerdown',outside)};
 },[home]);
 function toggleMotion(){setMotionOff(!motionOff);try{localStorage.setItem('academyos.public-motion',motionOff?'on':'off')}catch{}}
 function toggleTheme(){const next=theme==='light'?'dark':'light';setTheme(next);try{localStorage.setItem('academyos.landing-theme',next)}catch{}}
 const guest=!account.loading&&!account.destination;
 const showSignIn=guest||(signupsPaused&&account.loading);
 return <Settings.Provider value={{accountHref,accountLabel,accountLoading:account.loading,signedIn:!!account.destination,guest,theme,paused,reduced,toggleMotion}}>
  {home?<div ref={root} className="academy-home" data-motion={paused?'off':'on'}>{children}</div>:<div ref={root} className={'lp-root os-public'+(layout==='demo'?' ac-home-shell':'')} data-theme={theme} data-motion={paused?'off':'on'}>
   <a href="#landing-main" className="lp-skip">Skip to content</a><div className="lp-reading-progress" aria-hidden="true"/>
   <header className="lp-header" ref={header} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)){setGroup('');setMenu(false)}}} onKeyDown={e=>{if(e.key==='Escape'){if(group){header.current?.querySelector<HTMLButtonElement>('[aria-controls="public-menu-'+group+'"]')?.focus();setGroup('')}else{setMenu(false);menuButton.current?.focus()}}}}>
    <div className="lp-header-inner"><Brand href="/" compact/>
     <nav id="lp-navigation" aria-label="Main navigation" className={'lp-nav'+(menu?' is-open':'')} onClick={e=>{if((e.target as Element).closest('a')){setMenu(false);setGroup('')}}}>
      {navGroups.map(g=><div className="os-nav-group" key={g.label}><button type="button" aria-expanded={g.label===group} data-current={g.pages.some(page=>pathname==='/'+page.path)} aria-controls={'public-menu-'+g.label} onClick={()=>setGroup(group===g.label?'':g.label)}>{g.label}<Icon name="down" size={12}/></button>
       <div id={'public-menu-'+g.label} className="os-nav-menu" hidden={g.label!==group}>{g.pages.map(p=><Link href={'/'+p.path} aria-current={pathname==='/'+p.path?'page':undefined} key={p.path}><Icon name={p.icon} size={16}/>{p.label}</Link>)}</div></div>)}
      <Link href="/pricing" aria-current={pathname==='/pricing'?'page':undefined}>Pricing</Link><Link href="/faq" aria-current={pathname==='/faq'?'page':undefined}>FAQ</Link><LandingAccountLink className="lp-mobile-register" iconSize={16}/>
     </nav>
     <div className="lp-header-actions"><button type="button" className="lp-theme-toggle" onClick={toggleTheme} aria-label={theme==='light'?'Switch to dark theme':'Switch to light theme'}><Icon name={theme==='light'?'spark':'leaf'} size={16}/></button>{showSignIn&&<Link className="lp-signin" href="/login">Sign in</Link>}<LandingAccountLink className="lp-header-cta" iconSize={15}/><button ref={menuButton} type="button" className="lp-menu-toggle" aria-label={menu?'Close navigation':'Open navigation'} aria-controls="lp-navigation" aria-expanded={menu} onClick={()=>{setMenu(!menu);setGroup('')}}><Icon name={menu?'close':'menu'} size={20}/></button></div>
    </div>
   </header>
   {children}
   <footer className="lp-footer lp-wrap os-footer"><div><Brand href="/" compact/><p>School operations, teaching and campus life.</p><Link href="/platform/try-now">Explore the platform →</Link></div>
    {footerGroups.map(g=><nav key={g.label} aria-label={g.label+' pages'}><strong>{g.label}</strong><SiteLinks pages={g.pages}/>{g.label==='Resources'&&<Link href="/pricing">Pricing</Link>}</nav>)}
    <div className="lp-footer-bottom"><span>© {new Date().getFullYear()} AcademyOS</span><div><Link href="/legal">Trust centre</Link><button type="button" disabled={reduced} onClick={toggleMotion}>{paused?'Motion reduced':'Reduce motion'}<Icon name="spark" size={13}/></button></div></div>
   </footer>
   {showDock&&!menu&&!account.loading&&<LandingAccountLink className="os-mobile-dock" iconSize={15}/>}
  </div>}
 </Settings.Provider>
}
