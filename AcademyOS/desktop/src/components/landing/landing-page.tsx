'use client';

import Link from 'next/link';
import {useEffect,useRef,useState,type CSSProperties,type KeyboardEvent,type ReactNode} from 'react';
import {Brand} from '../brand';
import {DashIcon as Icon} from '../dashboard-icons';
import {ProductPreview} from './product-preview';
import {LandingVisual,ThreeUiButton} from './threeui-visuals';
import {featureGroups,featureStatusLabels,landingFaqs,landingFeatures,type LandingFeatureStatus} from './feature-catalog';
import {useLandingAccount} from './use-landing-account';
import {useLandingMotion} from './use-landing-motion';
import './landing-page.css';
import './landing-motion.css';

function MotionLines({first,second}:{first:ReactNode;second:ReactNode}) {
 return <><span className="lp-title-line"><span>{first}</span></span><span className="lp-title-line"><span>{second}</span></span></>;
}
const stagger=(index:number)=>({'--lp-order':index} as CSSProperties);

const connections=[
 {label:'Your school',icon:'school',title:'Every campus. One community.',copy:'Give each location a home, with its own profile, photo, people and campus in-charge.'},
 {label:'Your people',icon:'people',title:'Good people. Great beginnings.',copy:'Bring your school team and student records together, organised around the way your school works.'},
 {label:'Your year',icon:'book',title:'A little clarity for the year ahead.',copy:'Set your academic year, grades, subjects and school calendar. Build on a thoughtful foundation.'},
];
const steps=[
 {title:'Make it official.',label:'Create your owner account',copy:'Register your school and verify your email. Your school workspace begins with you.',icon:'shield',detail:'A clear first step',items:['School owner account','Email verification','Your school workspace']},
 {title:'Make it your school.',label:'Shape your foundations',copy:'Add your identity, campuses, people and academic year. Bring the details together at your own pace.',icon:'palette',detail:'Built around your school',items:['Your school identity','Every campus and team','Academic foundations']},
 {title:'Bring the day together.',label:'Find your next step',copy:'Use your setup checklist to see what is ready and what needs attention. One considered step at a time.',icon:'check',detail:'A confident beginning',items:['A shared overview','Your setup progress','A place for every next step']},
];
const filters:{value:'all'|LandingFeatureStatus;label:string}[]=[{value:'all',label:'All modules'},{value:'available',label:'Available now'},{value:'planned',label:'On the roadmap'},{value:'prototype',label:'In prototype'}];

export function LandingPage(){
 const account=useLandingAccount(),accountHref=account.loading?'/login':account.destination||'/register-school',accountLabel=account.loading?'Your workspace':account.destination?(account.destination==='/register-school'?'Continue setup':account.destination==='/login'?'Open your account':'Go to dashboard'):'Register your school';
 const root=useRef<HTMLDivElement>(null),menuToggle=useRef<HTMLButtonElement>(null);
 const [theme,setTheme]=useState<'light'|'dark'>('light'),[menuOpen,setMenuOpen]=useState(false),[motionOff,setMotionOff]=useState(false),[reduced,setReduced]=useState(false);
 const [connection,setConnection]=useState(0),[step,setStep]=useState(0),[groupId,setGroupId]=useState(featureGroups[0].id),[query,setQuery]=useState(''),[filter,setFilter]=useState<'all'|LandingFeatureStatus>('all');
 const [activeSection,setActiveSection]=useState('workspace');
 const paused=motionOff||reduced,group=featureGroups.find(item=>item.id===groupId)!;
 const candidates=query.trim()?landingFeatures:landingFeatures.filter(feature=>feature.groupId===groupId);
 const matches=candidates.filter(feature=>(filter==='all'||feature.status===filter)&&(feature.name+' '+feature.description+' '+feature.groupLabel).toLowerCase().includes(query.trim().toLowerCase()));

 useEffect(()=>{
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const sync=()=>setReduced(preference.matches);sync();preference.addEventListener('change',sync);
  try{const saved=localStorage.getItem('academyos.landing-theme');if(saved==='light'||saved==='dark')setTheme(saved)}catch{}
  return()=>preference.removeEventListener('change',sync);
 },[]);
 useLandingMotion(root,paused);
 useEffect(()=>{
  if(!('IntersectionObserver' in window))return;
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting)setActiveSection(entry.target.id)}},{rootMargin:'-15% 0px -65% 0px',threshold:0});
  root.current?.querySelectorAll('#workspace,#features,#getting-started').forEach(section=>observer.observe(section));
  return()=>observer.disconnect();
 },[]);
 function switchTheme(){const next=theme==='light'?'dark':'light';setTheme(next);try{localStorage.setItem('academyos.landing-theme',next)}catch{}}
 function closeMenu(){setMenuOpen(false)}
 function selectGroup(id:string){setGroupId(id);setQuery('');setFilter('all')}
 function tabKey(event:KeyboardEvent<HTMLButtonElement>,index:number){let next:number|undefined;if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(index+1)%featureGroups.length;if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(index+featureGroups.length-1)%featureGroups.length;if(event.key==='Home')next=0;if(event.key==='End')next=featureGroups.length-1;if(next!==undefined){event.preventDefault();selectGroup(featureGroups[next].id);root.current?.querySelector<HTMLButtonElement>('#lp-category-'+featureGroups[next].id)?.focus()}}

 return <div ref={root} className="lp-root" data-theme={theme} data-motion={paused?'off':'on'}>
  <a className="lp-skip" href="#landing-main">Skip to content</a>
  <div className="lp-reading-progress" aria-hidden="true"/>
  <header className="lp-header" onKeyDown={event=>{if(event.key==='Escape'&&menuOpen){closeMenu();menuToggle.current?.focus()}}}>
   <div className="lp-header-inner"><Brand href="/" compact/>
    <nav id="lp-navigation" className={'lp-nav'+(menuOpen?' is-open':'')} aria-label="Main navigation" onKeyDown={event=>{if(event.key==='Escape'){closeMenu();menuToggle.current?.focus()}}}>
     <a href="#workspace" aria-current={activeSection==='workspace'?'location':undefined} onClick={()=>{setActiveSection('workspace');closeMenu()}}>The workspace</a><a href="#features" aria-current={activeSection==='features'?'location':undefined} onClick={()=>{setActiveSection('features');closeMenu()}}>What connects us</a><a href="#getting-started" aria-current={activeSection==='getting-started'?'location':undefined} onClick={()=>{setActiveSection('getting-started');closeMenu()}}>Getting started</a>
     <Link className="lp-mobile-register" href={accountHref}>{accountLabel}<Icon name="arrow" size={16}/></Link>
    </nav>
    <div className="lp-header-actions"><button type="button" className="lp-theme-toggle" onClick={switchTheme} aria-label={theme==='light'?'Switch to dark theme':'Switch to light theme'}><Icon name={theme==='light'?'spark':'leaf'} size={17}/></button>{!account.loading&&!account.destination&&<Link className="lp-signin" href="/login">Sign in<Icon name="arrow" size={14}/></Link>}<Link className="lp-header-cta" href={accountHref}>{accountLabel}<Icon name="arrow" size={15}/></Link><button ref={menuToggle} type="button" className="lp-menu-toggle" aria-label={menuOpen?'Close navigation':'Open navigation'} aria-expanded={menuOpen} aria-controls="lp-navigation" onClick={()=>setMenuOpen(value=>!value)}><Icon name={menuOpen?'close':'menu'} size={21}/></button></div>
   </div>
  </header>

  <main id="landing-main" className="lp-main" tabIndex={-1}>
   <section className="lp-hero lp-wrap" data-lp-scene="hero" aria-labelledby="lp-hero-title">
    <div className="lp-hero-copy" data-lp-reveal="hero"><span className="lp-eyebrow"><i/> A SMARTER CAMPUS. A CALMER DAY.</span><h1 id="lp-hero-title"><MotionLines first="The whole school." second={<>One <em>clear view.</em></>}/></h1><p>Your campuses, your people, your plans.<br className="lp-desktop-break"/> A thoughtful place to bring it all together.</p><div className="lp-hero-actions"><ThreeUiButton href={accountHref} mode={theme}>{accountLabel}<Icon name="arrow" size={17}/></ThreeUiButton><a className="lp-text-link" href="#workspace">Take a look around<Icon name="down" size={16}/></a></div><div className="lp-hero-note"><span><Icon name="shield" size={15}/></span>Built around your school. Ready for your next chapter.</div></div>
    <div className="lp-hero-art" data-lp-tilt data-connection={connection} aria-label="An interactive view of your connected school">
     <div className="lp-visual-frame"><LandingVisual mode={theme} paused={paused}/></div>
     <div className="lp-hero-orbits" aria-hidden="true"><span/><span/><span/></div>
     <div className="lp-art-topline"><span><i/> ONE CONNECTED COMMUNITY</span><span aria-hidden="true">{String(connection+1).padStart(2,'0')} / 03</span></div>
     <div className="lp-connection-nodes" aria-label="Explore your school connections">{connections.map((item,index)=><button type="button" key={item.label} className={'lp-node lp-node-'+index+(connection===index?' is-active':'')} aria-pressed={connection===index} onClick={()=>setConnection(index)}><span><Icon name={item.icon} size={18}/></span>{item.label}<i/></button>)}</div>
     <div className="lp-connection-caption" key={connection}><span>EVERY DETAIL, CONNECTED</span><h2>{connections[connection].title}</h2><p>{connections[connection].copy}</p></div>
     <button type="button" className="lp-motion-toggle" aria-pressed={paused} onClick={()=>setMotionOff(value=>!value)} disabled={reduced} aria-label={paused?'Turn animations on':'Turn animations off'}><span aria-hidden="true">{paused?'▶':'Ⅱ'}</span>{paused?'Motion paused':'Pause motion'}</button>
    </div>
    <div className="lp-hero-bottom"><span>GOOD MORNINGS. BETTER BEGINNINGS.</span><a href="#workspace">Discover a more connected school day<Icon name="down" size={16}/></a></div>
   </section>

   <div className="lp-principles"><div className="lp-wrap">{[{icon:'school',title:'Every campus',text:'A place to belong'},{icon:'people',title:'Every team',text:'Room for everyone'},{icon:'book',title:'Every school year',text:'A thoughtful foundation'},{icon:'leaf',title:'One shared purpose',text:'More time for what matters'}].map((item,index)=><div key={item.title} data-lp-reveal="rise" style={stagger(index)}><Icon name={item.icon} size={23}/><span><strong>{item.title}</strong><small>{item.text}</small></span></div>)}</div></div>

   <section id="workspace" className="lp-workspace-section lp-wrap lp-section" data-lp-scene="workspace" aria-labelledby="lp-workspace-title">
    <div className="lp-section-heading" data-lp-reveal="heading"><div><span className="lp-eyebrow">01 / A LITTLE CLARITY, EVERY DAY</span><h2 id="lp-workspace-title"><MotionLines first="Less looking for things." second={<em>More moving forward.</em>}/></h2></div><p>A shared home for the everyday details. Explore a sample workspace, switch campuses, and see how your people and plans come together.</p></div>
    <div className="lp-depth-wrap" data-lp-depth><div className="lp-product-stage"><div className="lp-preview-annotation"><span className="lp-annotation-dot"/><span>Go on, make yourself at home.</span><Icon name="arrow" size={16}/></div><ProductPreview/></div></div>
    <div className="lp-preview-footnotes" data-lp-reveal="rise"><span><Icon name="check" size={15}/>Your school, at a glance</span><span><Icon name="check" size={15}/>Every campus, in context</span><span><Icon name="check" size={15}/>A clear place to start</span></div>
   </section>

   <section id="features" className="lp-features lp-section" data-lp-scene="features" aria-labelledby="lp-features-title"><div className="lp-feature-orbits" aria-hidden="true"><span/><span/><span/></div><div className="lp-wrap">
    <div className="lp-section-heading" data-lp-reveal="heading"><div><span className="lp-eyebrow">02 / THE MANY PARTS OF ONE SCHOOL</span><h2 id="lp-features-title"><MotionLines first="Everything has a place." second={<em>And a way forward.</em>}/></h2></div><p>Start with the foundations available today. Explore the bigger picture, with a clear distinction between what is ready and what is on the roadmap.</p></div>
    <div className="lp-catalog-tools" data-lp-reveal="rise"><label className="lp-feature-search"><Icon name="search" size={19}/><input type="search" aria-label="Search all features" placeholder="Find attendance, campuses, fees..." value={query} onChange={event=>setQuery(event.target.value)}/><span>29 modules</span></label><div className="lp-feature-filters" aria-label="Filter features by availability">{filters.map(item=><button key={item.value} type="button" aria-pressed={filter===item.value} onClick={()=>setFilter(item.value)}>{item.label}</button>)}</div></div>
    <div className="lp-catalog" data-lp-reveal="catalog"><div className="lp-category-tabs" role="tablist" aria-label="Feature categories" aria-orientation="vertical">{featureGroups.map((item,index)=><button type="button" role="tab" id={'lp-category-'+item.id} key={item.id} aria-selected={groupId===item.id} aria-controls="lp-feature-panel" tabIndex={groupId===item.id?0:-1} onKeyDown={event=>tabKey(event,index)} onClick={()=>selectGroup(item.id)}><Icon name={item.icon} size={19}/><span>{item.label}</span><small>{String(item.features.length).padStart(2,'0')}</small><Icon name="chevron" size={13}/></button>)}</div>
     <div className="lp-feature-panel" id="lp-feature-panel" role="tabpanel" aria-labelledby={'lp-category-'+groupId} tabIndex={0}><div className="lp-catalog-heading"><div><span>{query.trim()?'SEARCH RESULTS':group.label.toUpperCase()}</span><h3>{query.trim()?'A place for what you need.':group.name}</h3><p>{query.trim()?`Results across all ${landingFeatures.length} school modules.`:group.description}</p></div><span className="lp-result-count" role="status">{matches.length} {matches.length===1?'module':'modules'}</span></div>
      <div className="lp-module-grid" key={groupId+filter}>{matches.map((feature,index)=><details className="lp-module" key={feature.id} style={stagger(index)} data-status={feature.status}><summary><span className="lp-module-icon"><Icon name={featureGroups.find(item=>item.id===feature.groupId)?.icon||'grid'} size={20}/></span><span className="lp-module-summary"><span className={'lp-status lp-status-'+feature.status}><i/>{featureStatusLabels[feature.status]}</span><strong>{feature.name}</strong></span><span className="lp-module-plus" aria-hidden="true"><Icon name="plus" size={17}/></span></summary><p>{feature.description}</p></details>)}</div>
      {!matches.length&&<div className="lp-empty"><Icon name="search" size={27}/><h3>No modules found.</h3><p>Try another search or availability filter.</p><button type="button" onClick={()=>{setQuery('');setFilter('all')}}>Clear filters<Icon name="arrow" size={15}/></button></div>}
     </div>
    </div>
    <div className="lp-roadmap-note" data-lp-reveal="rise"><Icon name="clock" size={17}/><p>Growing with your school. Planned modules and mobile experiences are part of our direction; release dates have not been announced.</p></div>
   </div></section>

   <section id="getting-started" className="lp-journey lp-wrap lp-section" data-lp-scene="journey" aria-labelledby="lp-journey-title"><div className="lp-section-heading" data-lp-reveal="heading"><div><span className="lp-eyebrow">03 / A GOOD BEGINNING</span><h2 id="lp-journey-title"><MotionLines first="A big step for your school." second={<em>Three small steps for you.</em>}/></h2></div><p>Begin with what matters today. Your school workspace helps you find your footing, without having to figure everything out at once.</p></div>
    <div className="lp-journey-grid"><div className="lp-journey-steps" aria-label="School setup steps">{steps.map((item,index)=><button type="button" key={item.title} data-lp-reveal="slide" style={stagger(index)} aria-pressed={step===index} onClick={()=>setStep(index)}><span className="lp-step-number">0{index+1}</span><span><small>{item.label}</small><strong>{item.title}</strong>{step===index&&<p>{item.copy}</p>}</span><Icon name="arrow" size={19}/></button>)}</div><div className="lp-journey-visual" data-lp-reveal="turn" data-step={step}><div className="lp-journey-chrome"><span/><span/><span/><small>YOUR NEXT CHAPTER</small></div><div key={step} className="lp-step-card"><span className="lp-step-symbol"><Icon name={steps[step].icon} size={35}/></span><span className="lp-eyebrow">STEP 0{step+1} / YOUR SCHOOL WORKSPACE</span><h3>{steps[step].detail}</h3><div className="lp-step-checks">{steps[step].items.map((item,index)=><div key={item} style={stagger(index)}><span><Icon name="check" size={13}/></span>{item}<small>0{index+1}</small></div>)}</div><Link href={accountHref}>{account.destination?'Open your workspace':'Make your first move'}<Icon name="arrow" size={17}/></Link></div></div></div>
   </section>

   <section className="lp-faq-section lp-wrap lp-section" data-lp-scene="faq" aria-labelledby="lp-faq-title"><div className="lp-faq-intro" data-lp-reveal="heading"><span className="lp-eyebrow">A LITTLE MORE CLARITY</span><h2 id="lp-faq-title"><MotionLines first="Good questions." second={<em>Clear answers.</em>}/></h2><p>A few things you might be wondering before your school’s next chapter.</p></div><div className="lp-faq-list">{landingFaqs.map((item,index)=><details className="lp-faq" key={item.question} data-lp-reveal="slide" style={stagger(index)}><summary>{item.question}<span><Icon name="plus" size={18}/></span></summary><p>{item.answer}</p></details>)}</div></section>

   <section className="lp-closing lp-wrap" data-lp-scene="closing" aria-labelledby="lp-closing-title"><div className="lp-closing-art" aria-hidden="true"><div/><div/><div/><span className="lp-closing-core"><Icon name="book" size={72}/></span></div><div className="lp-closing-copy" data-lp-reveal="heading"><span className="lp-eyebrow">ONE SCHOOL. EVERY POSSIBILITY.</span><h2 id="lp-closing-title"><MotionLines first={<>Here’s to a more</>} second={<em>connected school day.</em>}/></h2><p>Your people. Your plans. A place to bring it all together.</p><ThreeUiButton href={accountHref} mode={theme}>{accountLabel}<Icon name="arrow" size={17}/></ThreeUiButton>{!account.loading&&!account.destination&&<span className="lp-closing-signin">Already part of AcademyOS? <Link href="/login">Come on in<Icon name="arrow" size={13}/></Link></span>}</div></section>
  </main>
  <footer className="lp-footer lp-wrap" data-lp-reveal="rise"><div><Brand href="/" compact/><p>A smarter campus. A calmer day.</p></div><nav aria-label="Footer navigation"><a href="#workspace">The workspace</a><a href="#features">Features & roadmap</a><Link href={accountHref}>{accountLabel}</Link>{!account.loading&&!account.destination&&<Link href="/login">Sign in</Link>}</nav><div className="lp-footer-bottom"><span>© {new Date().getFullYear()} AcademyOS. Made for your school community.</span><div><a href="https://threeui.com" target="_blank" rel="noreferrer">Crafted with ThreeUI<Icon name="arrow" size={12}/></a><button type="button" onClick={()=>setMotionOff(value=>!value)} disabled={reduced}>{paused?'Motion reduced':'Reduce motion'}<Icon name="spark" size={13}/></button></div></div></footer>
 </div>;
}
