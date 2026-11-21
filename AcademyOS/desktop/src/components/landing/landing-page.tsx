'use client';

import Link from 'next/link';
import {signupsPaused} from '@/lib/signup-availability';
import Image from 'next/image';
import {useRef,useState,type CSSProperties,type KeyboardEvent,type ReactNode} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import {CampusExplorer} from './campus-3d/explorer';
import {ProductPreview} from './product-preview';
import {featureGroups,featureStatusLabels,landingFeatures,type LandingFeatureStatus} from './feature-catalog';
import {LandingAccountLink,MarketingShell,usePublicSettings} from './marketing-shell';
import {ClosingCheck,DepartmentShowcase,ProductLinks,RoleStudio,RolloutPlanner,ScaleBand,SchoolsAndStories,SearchFAQ,WorkflowStudio,WorkspaceOrbit} from './platform-sections';

function MotionLines({first,second}:{first:ReactNode;second:ReactNode}) {
 return <><span className="lp-title-line"><span>{first}</span></span><span className="lp-title-line"><span>{second}</span></span></>;
}
const stagger=(index:number)=>({'--lp-order':index} as CSSProperties);

const steps=[
 {title:'Make it official.',label:'Create your owner account',copy:signupsPaused?'When registration opens, you’ll create an owner account and verify your email.':'Register your school and verify your email. Your school workspace begins with you.',icon:'shield',detail:'A clear first step',items:['School owner account','Email verification','Your school workspace']},
 {title:'Make it your school.',label:'Shape your foundations',copy:'Add your identity, campuses, people and academic year. Bring the details together at your own pace.',icon:'palette',detail:'Built around your school',items:['Your school identity','Every campus and team','Academic foundations']},
 {title:'Bring the day together.',label:'Find your next step',copy:'Use your setup checklist to see what is ready and what needs attention. One considered step at a time.',icon:'check',detail:'A confident beginning',items:['A shared overview','Your setup progress','A place for every next step']},
];
const filters:{value:'all'|LandingFeatureStatus;label:string}[]=[{value:'all',label:'All modules'},{value:'available',label:'Available now'},{value:'planned',label:'On the roadmap'},{value:'prototype',label:'In prototype'}];

export function LandingPage(){return <MarketingShell><HomeContent/></MarketingShell>}

function HomeContent(){
 const {signedIn}=usePublicSettings();
 const root=useRef<HTMLElement>(null);
 const [step,setStep]=useState(0),[groupId,setGroupId]=useState(featureGroups[0].id),[query,setQuery]=useState(''),[filter,setFilter]=useState<'all'|LandingFeatureStatus>('all');
 const group=featureGroups.find(item=>item.id===groupId)!;
 const candidates=query.trim()?landingFeatures:landingFeatures.filter(feature=>feature.groupId===groupId);
 const matches=candidates.filter(feature=>(filter==='all'||feature.status===filter)&&(feature.name+' '+feature.description+' '+feature.groupLabel).toLowerCase().includes(query.trim().toLowerCase()));

 function selectGroup(id:string){setGroupId(id);setQuery('');setFilter('all')}
 function tabKey(event:KeyboardEvent<HTMLButtonElement>,index:number){let next:number|undefined;if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(index+1)%featureGroups.length;if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(index+featureGroups.length-1)%featureGroups.length;if(event.key==='Home')next=0;if(event.key==='End')next=featureGroups.length-1;if(next!==undefined){event.preventDefault();selectGroup(featureGroups[next].id);root.current?.querySelector<HTMLButtonElement>('#lp-category-'+featureGroups[next].id)?.focus()}}

 return <main ref={root} id="landing-main" className="lp-main" tabIndex={-1}>
   <section className="os-hero" data-lp-scene="hero" aria-labelledby="lp-hero-title">
    <div className="os-campus-panorama" aria-hidden="true">
     <Image src="/images/campus.png" alt="" fill sizes="100vw" preload className="os-campus-landscape"/>
    </div>
    <div className="os-hero-copy lp-hero-copy" data-lp-reveal="hero">
     <span className="os-hero-tag"><i/> School operations platform</span>
     <h1 id="lp-hero-title"><MotionLines first="Your school." second={<em>One connected system.</em>}/></h1>
     <p>Manage academics, operations, people and parent engagement in one place.</p>
     <div className="lp-hero-actions"><LandingAccountLink className="os-button"/><a className="lp-text-link" href="#platform-demo">Explore AcademyOS <Icon name="down" size={14}/></a></div>
    </div>
    <div className="os-demo-frame" id="platform-demo" tabIndex={-1}><ProductPreview/></div>
   </section>
   <section id="campus-map" className="os-section lp-wrap os-campus-showcase" aria-labelledby="campus-showcase-title">
    <div className="os-section-title"><h2 id="campus-showcase-title">Explore a connected campus.</h2><p>Take a walk through the school. Explore its buildings and meet the people behind each department.</p></div><CampusExplorer/>
   </section>
   <DepartmentShowcase/><RoleStudio/><WorkspaceOrbit/><ScaleBand/><WorkflowStudio/><SchoolsAndStories/>
   <section id="features" className="lp-features lp-section" data-lp-scene="features" aria-labelledby="lp-features-title"><div className="lp-feature-orbits" aria-hidden="true"><span/><span/><span/></div><div className="lp-wrap">
    <div className="lp-section-heading" data-lp-reveal="heading"><div><span className="lp-eyebrow">PRODUCT CATALOGUE</span><h2 id="lp-features-title"><MotionLines first="Explore the platform." second={<em>Module by module.</em>}/></h2></div><p>Start with the foundations available today. Explore the bigger picture, with a clear distinction between what is ready and what is on the roadmap.</p></div>
    <div className="lp-catalog-tools" data-lp-reveal="rise"><label className="lp-feature-search"><Icon name="search" size={19}/><input type="search" aria-label="Search all features" placeholder="Find attendance, campuses, fees..." value={query} onChange={event=>setQuery(event.target.value)}/><span>29 modules</span></label><div className="lp-feature-filters" aria-label="Filter features by availability">{filters.map(item=><button key={item.value} type="button" aria-pressed={filter===item.value} onClick={()=>setFilter(item.value)}>{item.label}</button>)}</div></div>
    <div className="lp-catalog" data-lp-reveal="catalog"><div className="lp-category-tabs" role="tablist" aria-label="Feature categories" aria-orientation="vertical">{featureGroups.map((item,index)=><button type="button" role="tab" id={'lp-category-'+item.id} key={item.id} aria-selected={groupId===item.id} aria-controls="lp-feature-panel" tabIndex={groupId===item.id?0:-1} onKeyDown={event=>tabKey(event,index)} onClick={()=>selectGroup(item.id)}><Icon name={item.icon} size={19}/><span>{item.label}</span><small>{String(item.features.length).padStart(2,'0')}</small><Icon name="chevron" size={13}/></button>)}</div>
     <div className="lp-feature-panel" id="lp-feature-panel" role="tabpanel" aria-labelledby={'lp-category-'+groupId} tabIndex={0}><div className="lp-catalog-heading"><div><span>{query.trim()?'SEARCH RESULTS':group.label.toUpperCase()}</span><h3>{query.trim()?'A place for what you need.':group.name}</h3><p>{query.trim()?`Results across all ${landingFeatures.length} school modules.`:group.description}</p></div><span className="lp-result-count" role="status">{matches.length} {matches.length===1?'module':'modules'}</span></div>
      <div className="lp-module-grid" key={groupId+filter}>{matches.map((feature,index)=><details className="lp-module" key={feature.id} style={stagger(index)} data-status={feature.status}><summary><span className="lp-module-icon"><Icon name={featureGroups.find(item=>item.id===feature.groupId)?.icon||'grid'} size={20}/></span><span className="lp-module-summary"><span className={'lp-status lp-status-'+feature.status}><i/>{featureStatusLabels[feature.status]}</span><strong>{feature.name}</strong></span><span className="lp-module-plus" aria-hidden="true"><Icon name="plus" size={17}/></span></summary><p>{feature.description}</p></details>)}</div>
      {!matches.length&&<div className="lp-empty"><Icon name="search" size={27}/><h3>No modules found.</h3><p>Try another search or availability filter.</p><button type="button" onClick={()=>{setQuery('');setFilter('all')}}>Clear filters<Icon name="arrow" size={15}/></button></div>}
     </div>
    </div>
    <ProductLinks/><div className="lp-roadmap-note" data-lp-reveal="rise"><Icon name="clock" size={17}/><p>Growing with your school. Planned modules and mobile experiences are part of our direction; release dates have not been announced.</p></div>
   </div></section>

   <section id="getting-started" className="lp-journey lp-wrap lp-section" data-lp-scene="journey" aria-labelledby="lp-journey-title"><div className="lp-section-heading" data-lp-reveal="heading"><div><span className="lp-eyebrow">GETTING STARTED</span><h2 id="lp-journey-title"><MotionLines first="A big step for your school." second={<em>Three small steps for you.</em>}/></h2></div><p>Begin with what matters today. Your school workspace helps you find your footing, without having to figure everything out at once.</p></div>
    <div className="lp-journey-grid"><div className="lp-journey-steps" aria-label="School setup steps">{steps.map((item,index)=><button type="button" key={item.title} data-lp-reveal="slide" style={stagger(index)} aria-pressed={step===index} onClick={()=>setStep(index)}><span className="lp-step-number">0{index+1}</span><span><small>{item.label}</small><strong>{item.title}</strong>{step===index&&<p>{item.copy}</p>}</span><Icon name="arrow" size={19}/></button>)}</div><div className="lp-journey-visual" data-lp-reveal="turn" data-step={step}><div className="lp-journey-chrome"><span/><span/><span/><small>YOUR NEXT CHAPTER</small></div><div key={step} className="lp-step-card"><span className="lp-step-symbol"><Icon name={steps[step].icon} size={35}/></span><span className="lp-eyebrow">STEP 0{step+1} / YOUR SCHOOL WORKSPACE</span><h3>{steps[step].detail}</h3><div className="lp-step-checks">{steps[step].items.map((item,index)=><div key={item} style={stagger(index)}><span><Icon name="check" size={13}/></span>{item}<small>0{index+1}</small></div>)}</div><LandingAccountLink label={signedIn?'Open your workspace':'Make your first move'}/></div></div></div>
   </section>

   <RolloutPlanner/><SearchFAQ/><ClosingCheck/>
  </main>;
}
