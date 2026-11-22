'use client';

import {GooeySearch} from '../ui/gooey-search';
import Link from 'next/link';
import {useState} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import {featureStatusLabels,type LandingFeatureStatus} from './feature-catalog';
import {comparisons,guides,products,trustPages,workspaces,workflowSteps,type MarketingPage,type WorkflowComparison} from './marketing-catalog';
import {LandingAccountLink,MarketingShell} from './marketing-shell';
import {ReadinessTool,RolloutPlanner,SearchFAQ,WorkflowStudio} from './platform-sections';
import {SchoolPricing} from './school-pricing';
import './marketing-detail.css';

const groupIndex:Record<string,{items:MarketingPage[];href:string}> = {
 Product:{items:products,href:'/#features'}, Workspaces:{items:workspaces,href:'/#workspace'},
 'Field guides':{items:guides,href:'/blog'}, Comparisons:{items:comparisons,href:'/compare'},
 'Trust centre':{items:trustPages,href:'/legal'},
};
const resourceIndexes:Record<string,{items:MarketingPage[];label:string;action:string}> = {
 blog:{items:guides,label:'guides',action:'Read guide'},
 compare:{items:comparisons,label:'comparisons',action:'View comparison'},
 legal:{items:trustPages,label:'topics',action:'Review topic'},
};

function ResourceIndex({index}:{index:(typeof resourceIndexes)[string]}) {
 const [query,setQuery]=useState('');
 const matches=index.items.filter(item=>(item.label+' '+item.title+' '+item.summary).toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="lp-wrap os-detail-body md-library">
  <div className="md-library-bar">
   <GooeySearch className="md-search" type="search" aria-label={'Search '+index.label} placeholder={'Search '+index.label} value={query} onChange={e=>setQuery(e.target.value)}/>
   <span role="status">{matches.length} of {index.items.length} {index.label}</span>
  </div>
  <div className="os-index">{matches.map(item=><Link href={'/'+item.path} key={item.path}>
   <i className="md-icon"><Icon name={item.icon} size={22}/></i><h2>{item.label}</h2><p>{item.summary}</p><span>{index.action} <Icon name="arrow" size={15}/></span>
  </Link>)}</div>
  {!matches.length&&<div className="md-empty"><p>No matching {index.label}.</p><button type="button" className="os-inline-link" onClick={()=>setQuery('')}>Clear search</button></div>}
 </section>;
}

function ProductModules({page}:{page:MarketingPage}) {
 const [filter,setFilter]=useState<LandingFeatureStatus|'all'>('all');
 const states=(Object.keys(featureStatusLabels) as LandingFeatureStatus[]).filter(status=>page.sections.some(item=>item.status===status));
 const displayed=page.sections.filter(item=>filter==='all'||filter===item.status);
 return <section className="lp-wrap os-detail-body md-modules">
  <div className="md-tools"><h2>Module availability</h2><div className="os-switch" role="group" aria-label="Filter modules by availability">
   <button type="button" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All modules</button>
   {states.map(status=><button key={status} type="button" aria-pressed={filter===status} onClick={()=>setFilter(status)}>{featureStatusLabels[status]}</button>)}
  </div></div>
  <div className="md-module-list">{displayed.map(item=><article key={item.title}>
   {item.status&&<span className={'lp-status lp-status-'+item.status}><i/>{featureStatusLabels[item.status]}</span>}
   <h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
 </section>;
}

function CompareWorkflows({comparison}:{comparison:WorkflowComparison}) {
 return <section className="lp-wrap os-detail-body md-comparison"><h2>How the work gets done</h2>
  <table><caption className="md-sr">School workflows compared across {comparison.headings.join(' and ')}</caption>
   <thead><tr><th scope="col">School workflow</th>{comparison.headings.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{comparison.rows.map(([task,left,right])=><tr key={task}><th scope="row">{task}</th><td><b aria-hidden="true">{comparison.headings[0]}</b>{left}</td><td><b aria-hidden="true">{comparison.headings[1]}</b>{right}</td></tr>)}</tbody>
  </table>
 </section>;
}

function WorkspaceBrief({page}:{page:MarketingPage}) {
 const [current,setCurrent]=useState(0);
 const step=page.sections[current];
 return <section className="lp-wrap os-detail-body md-role"><div className="md-role-layout">
  <div><h2>{page.label} workflow</h2><div role="group" aria-label="Workflow stages">{page.sections.map((item,index)=><button type="button" key={item.title} aria-pressed={current===index} onClick={()=>setCurrent(index)}>{item.title}<Icon name="arrow" size={15}/></button>)}</div></div>
  <article key={step.title}><i className="md-icon"><Icon name={page.icon} size={28}/></i><h3>{step.title}</h3><p>{step.body}</p><div className="md-progress" aria-hidden="true">{page.sections.map((item,index)=><i key={item.title} data-current={current===index}/>)}</div></article>
 </div></section>;
}

function ReadingPage({page}:{page:MarketingPage}) {
 const guide=page.group==='Field guides';
 return <section className={'lp-wrap os-detail-body os-reading'+(guide?' md-guide':'')}>
  <aside><strong>{guide?'In this guide':'On this page'}</strong>{page.sections.map((r,i)=><a key={r.title} href={'#topic-'+(i+1)}>{r.title}</a>)}</aside>
  <div>{page.sections.map((r,i)=><article id={'topic-'+(i+1)} key={r.title} data-lp-reveal="rise">
   {guide&&<span className="md-step" aria-label={'Step '+(i+1)}>{i+1}</span>}
   <div><h2>{r.title}</h2><p>{r.body}</p></div>
  </article>)}</div>
 </section>;
}

const contactTopics=[
 {name:'Account access',body:'Recover a password for an existing account. Your school administrator can resend an expired invitation.',href:'/reset-password',link:'Recover password'},
 {name:'School records',body:'Your school administrator manages roster corrections, role changes and campus assignments.',href:'/dpdp',link:'Read the data request guide'},
 {name:'Rollout planning',body:'Explore the sample campus with colleagues, then prepare a rollout brief for your school lead.',href:'/platform/school-report',link:'Build a school report'},
];
function ContactPage() {
 const [topic,setTopic]=useState(0),[notes,setNotes]=useState('');
 const selected=contactTopics[topic];
 const subject='AcademyOS | '+selected.name;
 const body='Hello,\n\n'+notes.trim()+'\n\nThank you.';
 const recipient=process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim()||'';
 return <section className="lp-wrap os-detail-body md-contact">
  <div><h2>What do you need help with?</h2><div className="md-topic-list" role="group" aria-label="Contact topic">{contactTopics.map((t,i)=><button key={t.name} type="button" aria-pressed={topic===i} onClick={()=>setTopic(i)}>{t.name}<Icon name="arrow" size={16}/></button>)}</div></div>
  <article><h3>{selected.name}</h3><p>{selected.body}</p><Link className="os-inline-link" href={selected.href}>{selected.link} <Icon name="arrow" size={15}/></Link>
   <div className="md-draft"><label htmlFor="request-notes">Draft an email</label><textarea id="request-notes" rows={4} maxLength={1200} placeholder="Describe what you need help with…" value={notes} onChange={e=>setNotes(e.target.value)}/>
   <small>{recipient?'Your email app will open a draft addressed to '+recipient+'.':'Add your school administrator as the recipient in your email app.'}</small>
   <a className="os-button" href={'mailto:'+encodeURIComponent(recipient)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)}>Open email draft <Icon name="arrow" size={15}/></a></div>
  </article>
 </section>;
}

type DetailProps={page:MarketingPage;scope:{campuses?:string;staff?:string;rollout?:string};focus?:string};
function PageBody({page,scope,focus}:DetailProps) {
 const index=resourceIndexes[page.path];
 if(index) return <ResourceIndex index={index}/>;
 if(page.comparison) return <CompareWorkflows comparison={page.comparison}/>;
 if(page.group==='Product') return <ProductModules page={page}/>;
 if(page.group==='Workspaces') return <WorkspaceBrief page={page}/>;
 switch(page.path) {
  case 'pricing': return <><SchoolPricing className="os-section lp-wrap" title="Compare AcademyOS plans"/><RolloutPlanner/></>;
  case 'faq': return <SearchFAQ/>;
  case 'how-it-works': return <WorkflowStudio/>;
  case 'contact': return <ContactPage/>;
  case 'tools/readiness-check':
  case 'platform/school-report': {
   const topic=workflowSteps.find(s=>s[0]===focus);
   return <section className="lp-wrap os-detail-body">{topic&&<p className="os-focus-note"><Icon name="grid" size={16}/>Your starting point · {topic[0]} · {topic[4]}</p>}<ReadinessTool {...scope}/></section>;
  }
  default: return <ReadingPage page={page}/>;
 }
}

function DetailContent(props:DetailProps) {
 const {page}=props;
 const group=groupIndex[page.group];
 return <main id="landing-main" className="lp-main os-detail" tabIndex={-1}>
  <section className="os-detail-hero lp-wrap" data-lp-scene="detail"><div data-lp-reveal="rise">
   <nav aria-label="Breadcrumb"><Link href="/">AcademyOS</Link><span aria-hidden="true">/</span>{group?<Link href={group.href}>{page.group}</Link>:<span>{page.group}</span>}</nav><h1>{page.title}</h1><p>{page.summary}</p>
  </div><div aria-hidden="true" className="os-detail-mark"><Icon name={page.icon} size={48}/></div></section>
  <PageBody key={page.path} {...props}/>
  {group&&<section className="lp-wrap os-related"><h2>Continue exploring</h2><div>{group.items.filter(r=>r.path!==page.path).slice(0,3).map(r=><Link href={'/'+r.path} key={r.path}>{r.label}<Icon name="arrow" size={14}/></Link>)}</div></section>}
  <section className="os-detail-cta lp-wrap"><h2>Explore a school workspace.</h2><div><LandingAccountLink className="os-button" iconSize={15}/><Link className="os-inline-link" href="/platform/try-now#campus-map">Explore the campus map <Icon name="arrow" size={15}/></Link></div></section>
 </main>;
}
export function MarketingDetail(props:DetailProps){return <MarketingShell><DetailContent {...props}/></MarketingShell>;}
