'use client';

import {GooeySearch} from '../ui/gooey-search';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import {products,schoolTypes,workspaces,workflowSteps} from './marketing-catalog';
import {featureStatusLabels,landingFaqs,landingFeatures,type LandingFeatureStatus} from './feature-catalog';
import {usePublicSettings} from './marketing-shell';
import {departmentTemplates} from '@/lib/department-workspaces';
import {CostWorksheet} from './cost-worksheet';
import {Tabs,TabsContent,TabsList,TabsTrigger} from './workspace-tabs';

export function SectionTitle({label,title,copy}:{label:string;title:string;copy?:string}){
 return <div className="os-section-title" data-lp-reveal="rise"><span className="os-kicker">{label}</span><h2>{title}</h2>{copy&&<p>{copy}</p>}</div>
}
function Switcher({options,selected,onSelect,label}:{options:string[];selected:number;onSelect:(i:number)=>void;label:string}){
 return <div className="os-switch" role="group" aria-label={label}>{options.map((s,i)=><button type="button" key={s} aria-pressed={selected===i} onClick={()=>onSelect(i)}>{s}</button>)}</div>
}
const departmentIds=['academics','administration','admissions','finance','hr','mathematics','science','performing-arts','library','transport'];
const departments=departmentIds.map(id=>departmentTemplates.find(template=>template.id===id)!);
export function DepartmentShowcase(){
 const [selected,setSelected]=useState(departments[0]);
 return <section className="os-section lp-wrap os-department-showcase" aria-label="School departments">
  <SectionTitle label="Departments" title="How each team works."/>
  <div className="os-department-directory"><div role="group" aria-label="Choose a department">{departments.map(item=><button type="button" key={item.id} aria-pressed={selected===item} onClick={()=>setSelected(item)}>{item.name}</button>)}</div>
  <article aria-live="polite"><h3>{selected.name}</h3><p>{selected.description}</p><ul>{selected.modules.map(m=><li key={m.id}>{m.label}</li>)}</ul></article></div>
 </section>;
}
const roles=[
 ['School owner','See which foundations are ready.','Review campus setup, team invitations and the academic year before opening the school workspace.','Setup review','School profile','Academic year','Campus assignments','workspaces/director'],
 ['Campus lead','Put names to each location.','Keep a campus profile with the person in charge, the staff roster and the students assigned there.','Campus roster','Location profile','Campus in-charge','People assignments','product/school'],
 ['Teacher','Start teaching with the right context.','Join through a verified invitation and open the teacher dashboard for your school membership.','Teacher onboarding','Email verified','Password created','Teaching workspace','workspaces/teacher'],
 ['Department head','Turn a handoff into a record.','Choose a department template and track each item through the stages that fit the team.','Department board','New request','In progress','Ready for review','blog/department-handoffs'],
 ['School office','Keep one dependable directory.','Review student records, campus assignments and staff invitations before the school year begins.','Directory review','Student imports','Grade labels','Campus mapping','product/students'],
 ['Support staff','Know what needs attention.','Open the staff dashboard for your assigned campuses, school role and outstanding work.','Assigned work','School membership','Campus assignment','Task list','workspaces/staff'],
];
export function RoleStudio(){
 return <section id="workspace" className="os-section lp-wrap ac-role-section" aria-labelledby="ac-roles-title">
  <header className="ac-section-heading">
   <h2 id="ac-roles-title">One school.<br/>Different working days.</h2>
   <p>Pick a role to see what each team can do in its school workspace.</p>
  </header>
  <Tabs defaultValue="0" className="ac-role-tabs">
   <TabsList aria-label="School role" className="ac-role-list">
    {roles.map(([label],index)=><TabsTrigger value={String(index)} key={label}>{label}</TabsTrigger>)}
   </TabsList>
   {roles.map(([label,title,copy,example,first,second,third,href],index)=>(
    <TabsContent key={label} value={String(index)} className="ac-role-panel">
     <div className="ac-role-copy">
      <h3>{title}</h3><p>{copy}</p>
      <Link href={'/'+href}>Explore this workflow <Icon name="arrow" size={16}/></Link>
     </div>
     <div className="ac-role-example">
      <div><Icon name="grid" size={18}/><strong>{example}</strong><span>Example</span></div>
      <ul>{[first,second,third].map((row,i)=><li key={row}><Icon name={['document','calendar','people'][i]} size={17}/>{row}</li>)}</ul>
     </div>
    </TabsContent>
   ))}
  </Tabs>
 </section>
}
export function WorkspaceOrbit(){
 const [i,set]=useState(0),active=workspaces[i];

 return <section id="workspaces" className="os-section lp-wrap" data-lp-scene="orbit">
  <SectionTitle label="Workspace explorer" title="Five views of the same school." copy="Explore what each person can access and what’s on the roadmap."/>
  <div className="os-orbit-layout"><div className="os-orbit-picker" role="group" aria-label="Explore a workspace"><div className="os-orbit-hub"><Icon name="school" size={32}/></div>{workspaces.map((w,n)=><button key={w.path} type="button" className={'os-orbit-node node-'+n} aria-pressed={n===i} onFocus={()=>set(n)} onPointerEnter={e=>{if(e.pointerType==='mouse')set(n)}} onClick={()=>set(n)}><Icon name={w.icon} size={20}/>{w.label}</button>)}</div>
   <div key={active.path} className="os-orbit-info"><span className="os-kicker">{i>=3?'Planned experience':'School workspace'}</span><h3>{active.title}</h3><p>{active.summary}</p><Link className="os-inline-link" href={'/'+active.path}>Explore {active.label.toLowerCase()} access <Icon name="arrow" size={15}/></Link></div></div>
 </section>
}
const moduleCounts=(['available','prototype','planned'] as const).map((status:LandingFeatureStatus)=>({
 label:featureStatusLabels[status],count:landingFeatures.filter(feature=>feature.status===status).length,
}));
export function ScaleBand(){
 const ref=useRef<HTMLElement>(null),[shown,setShown]=useState(24);const {paused}=usePublicSettings();
 useEffect(()=>{
  const el=ref.current;
  if(!el||paused)return;
  let frame=0;
  const observer=new IntersectionObserver(([entry])=>{
   cancelAnimationFrame(frame);
   if(!entry.isIntersecting)return;
   const start=performance.now();
   function tick(now:number){
    const progress=Math.min(1,(now-start)/850);
    setShown(Math.round(24*(1-(1-progress)**3)));
    if(progress<1)frame=requestAnimationFrame(tick);
   }
   frame=requestAnimationFrame(tick);
  });
  observer.observe(el);
  return()=>{observer.disconnect();cancelAnimationFrame(frame)};
 },[paused]);
 return <section ref={ref} className="os-band" data-lp-scene="scale"><div className="lp-wrap"><div><span className="os-kicker">School operations</span><h2>A different workflow for every department.</h2></div><div className="os-band-count"><strong aria-label="24">{paused?24:shown}</strong><span>predefined department workspaces</span></div>
  <div className="os-module-bars"><h3>Platform modules</h3>{moduleCounts.map(({label,count})=><div key={label}><span>{label}</span><b>{count}</b><div aria-hidden="true"><i style={{width:100*count/landingFeatures.length+'%'}}/></div></div>)}</div>
 </div></section>
}
export function WorkflowStudio(){
 const [i,set]=useState(0),s=workflowSteps[i];
 return <section className="os-section lp-wrap"><SectionTitle label="From setup to daily work" title="Follow a real school handoff."/>
  <div className="os-workflow-grid"><div className="os-rail" role="group" aria-label="Workflow stage">{workflowSteps.map((x,n)=><button type="button" aria-pressed={n===i} key={x[0]} onClick={()=>set(n)}><span>{String(n+1).padStart(2,'0')}</span>{x[0]}<Icon name="arrow" size={15}/></button>)}</div>
  <div className="os-workflow-card" key={s[0]}><Icon name={['school','building','people','grid','calendar'][i]} size={32}/><h3>{s[1]}</h3><dl><dt>Record</dt><dd>{s[2]}</dd><dt>Key details</dt><dd>{s[3]}</dd><dt>Next action</dt><dd>{s[4]}</dd></dl><Link className="os-inline-link" href={'/'+s[5]}>Read the walkthrough →</Link></div></div>
 </section>
}
export function SchoolsAndStories(){
 const [i,set]=useState(0),[story,setStory]=useState(0);
 const examples=[
 ['A director opening a second campus','The director creates the location and assigns an in-charge. Staff who split their week between sites can appear on both rosters.','Campus profile and roster','blog/campus-rollout'],
 ['A teacher joining Performing Arts','The department invites a teacher. After verifying their email and choosing a password, they land in the teacher workspace.','Verified teacher membership','blog/invite-teachers'],
 ['An office preparing the year','The school office confirms grades and subjects, reviews the student import and checks the calendar with the academic lead.','Academic foundations','blog/academic-year'],
 ];
 const s=examples[story];
 return <><section className="os-section lp-wrap"><SectionTitle label="School settings" title="Start where your school is."/><Switcher options={schoolTypes.map(x=>x[0])} label="School setting" selected={i} onSelect={set}/>
 <div className="os-setting" key={i}><Icon name={schoolTypes[i][3]} size={29}/><div><h3>{schoolTypes[i][1]}</h3><p>{schoolTypes[i][2]}</p></div><Link href="/tools/readiness-check" className="os-inline-link">Check readiness →</Link></div></section>
 <section className="os-story lp-wrap" aria-label="Illustrative school stories"><div className="os-story-photo" role="img" aria-label="A school campus building"/><div className="os-story-copy"><span className="os-kicker">School stories · illustrative scenarios</span><div key={story}><h2>{s[0]}</h2><p>{s[1]}</p><Link className="os-inline-link" href={'/'+s[3]}>{s[2]} →</Link></div><div className="os-carousel-controls"><button aria-label="Previous school story" onClick={()=>setStory((story+examples.length-1)%examples.length)}>←</button><span aria-live="polite">{story+1} / {examples.length}</span><button aria-label="Next school story" onClick={()=>setStory((story+1)%examples.length)}>→</button></div></div></section></>
}
const rolloutIds=['campus-pilot','school-rollout','multi-campus'];
const plans=[
 ['Campus pilot','Confirm the basics with one team.','School identity and primary campus','One department board','A verified staff invitation'],
 ['School rollout','Bring teams into one school workspace.','Campus roster checks','Department templates and owners','Academic year and launch checklist'],
 ['Multi-campus rollout','Coordinate more than one site.','An in-charge for each campus','Shared staff assignments','A review with each location lead'],
];
export function RolloutPlanner(){
 const id=useId();
 const [campuses,setCampuses]=useState(1),[staff,setStaff]=useState(12),[chosen,setChosen]=useState<number|null>(null);
 const recommended=campuses>1?2:staff>20?1:0,selected=chosen??recommended;
 return <section className="os-section lp-wrap" id="rollout-planner"><SectionTitle label="Rollout planner" title="Size the first step." copy="Use your campus and team counts to compare rollout options. Public subscription rates have not been announced."/>
  <div className="os-planner"><div>
   <label htmlFor={id+'-campuses'}>Campuses <span aria-hidden="true">{campuses}</span><input id={id+'-campuses'} type="range" min="1" max="20" value={campuses} onChange={e=>{setCampuses(+e.target.value);setChosen(null)}}/></label>
   <label htmlFor={id+'-staff'}>Staff members <span aria-hidden="true">{staff}</span><input id={id+'-staff'} type="range" min="1" max="500" value={staff} onChange={e=>{setStaff(+e.target.value);setChosen(null)}}/></label>
  </div><aside aria-live="polite"><span className="os-kicker">Suggested rollout</span><strong>{plans[recommended][0]}</strong><p>{plans[recommended][1]}</p></aside></div>
  <Switcher label="Compare rollout options" options={plans.map(x=>x[0])} selected={selected} onSelect={setChosen}/>
  <div className="os-plan-details" key={selected}><ul>{plans[selected].slice(2).map(v=><li key={v}><Icon name="check" size={15}/>{v}</li>)}</ul><Link className="os-inline-link" href={'/platform/school-report?campuses='+campuses+'&staff='+staff+'&rollout='+rolloutIds[selected]}>Build my rollout report →</Link></div>
  <details className="os-plan-budget"><summary>Estimate a monthly or annual school budget <Icon name="plus" size={16}/></summary><CostWorksheet/></details>
 </section>
}
const faqRows=[...landingFaqs.map((f,i)=>({...f,group:['Platform','Accounts','Accounts','Platform','Roadmap'][i]})),
 {question:'Does AcademyOS publish subscription prices?',answer:'Public rates and billing intervals have not been announced. The rollout planner helps schools scope their setup.',group:'Rollout'},
 {question:'What does the readiness checker save?',answer:'The checklist runs in this browser. You can download the result yourself. The public tool does not submit your answers to the school workspace.',group:'Rollout'},
 {question:'Can a department have its own workflow?',answer:'Yes. Use a predefined department type or a custom workspace and record the owner, status and next action for each item.',group:'Platform'},
];
export function SearchFAQ(){
 const [query,setQuery]=useState(''),[group,setGroup]=useState(0);
 const groups=['All','Accounts','Platform','Rollout','Roadmap'];
 const filtered=faqRows.filter(q=>(!group||groups[group]===q.group)&&(q.question+' '+q.answer).toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="os-section lp-wrap" id="faq"><SectionTitle label="Help centre" title="What would you like to know?"/><div className="os-faq-tools"><GooeySearch type="search" placeholder="Search questions" aria-label="Search questions" value={query} onChange={e=>setQuery(e.target.value)}/><Switcher options={groups} selected={group} onSelect={setGroup} label="FAQ category"/></div><div className="lp-faq-list">{filtered.map(q=><details key={q.question} className="lp-faq"><summary>{q.question}<span><Icon name="plus" size={16}/></span></summary><p>{q.answer}</p></details>)}{!filtered.length&&<p role="status">No matching questions. <button className="os-inline-link" onClick={()=>{setQuery('');setGroup(0)}}>Clear filters</button></p>}</div></section>
}
export function ReadinessTool({campuses,staff,rollout}:{campuses?:string;staff?:string;rollout?:string}){
 const id=useId(),[checked,set]=useState<number[]>([]),[downloaded,setDownloaded]=useState(false);
 const rows=['Owner email verified','Campus roster reviewed','First teacher joined','Department owner assigned','Academic year confirmed'];
 const scope=[plans[rolloutIds.indexOf(rollout||'')]?.[0],campuses&&campuses+(campuses==='1'?' campus':' campuses'),staff&&staff+(staff==='1'?' staff member':' staff members')].filter(Boolean).join(' · ');
 function download(){
  const text=['AcademyOS school rollout report',scope,'Ready: '+checked.length+' of '+rows.length,'',...rows.map((v,i)=>(checked.includes(i)?'[x] ':'[ ] ')+v),'','Next steps',...workflowSteps.filter((_,i)=>!checked.includes(i)).map(x=>x[4]+' – '+location.origin+'/'+x[5])].filter(Boolean).join('\n');
  const a=document.createElement('a');const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.href=url;a.download='academyos-rollout-report.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setDownloaded(true);
 }
 return <div className="os-tool"><div><span className="os-kicker">{scope||'School launch checklist'}</span><h2>Your rollout readiness</h2><p>Mark the steps your school has completed.</p>{rows.map((v,i)=><label key={v} htmlFor={id+i}><input id={id+i} type="checkbox" checked={checked.includes(i)} onChange={e=>{setDownloaded(false);set(e.target.checked?[...checked,i]:checked.filter(x=>x!==i))}}/>{v}</label>)}</div><aside><strong aria-live="polite">{checked.length*20}%</strong><p>{checked.length} of {rows.length} foundations ready</p><progress max={rows.length} value={checked.length}/><p>{workflowSteps.find((_,i)=>!checked.includes(i))?.[4]||'Your team is ready for a launch review.'}</p><button className="os-button" onClick={download}>Download report <Icon name="down" size={16}/></button>{downloaded&&<small role="status">Report prepared for download.</small>}</aside></div>
}
export function ClosingCheck(){
 const [school,setSchool]=useState('');
 const stage=workflowSteps.find(step=>step[0]===school);
 return <section id="school-readiness" className="os-close lp-wrap" data-lp-scene="closing" aria-labelledby="readiness-title">
  <div className="os-close-copy">
   <span className="os-kicker">School readiness check</span>
   <h2 id="readiness-title">Where will your rollout start?</h2>
   <p>Choose a starting point for your school’s launch checklist.</p>
   <form action="/tools/readiness-check">
    <select name="focus" aria-label="Rollout focus" value={school} onChange={e=>setSchool(e.target.value)} required>
     <option value="" disabled>Choose a foundation</option>
     {workflowSteps.map(([label])=><option key={label}>{label}</option>)}
    </select>
    <button className="os-button">Check readiness →</button>
   </form>
   <div className="os-check-preview" aria-live="polite">{stage&&<p key={school}><Icon name="check" size={15}/>{stage[4]}</p>}</div>
   <Link href="/contact">Get help with your rollout →</Link>
  </div>
 </section>
}
export function ProductLinks(){return <div id="product" className="os-product-links">{products.map(p=><Link href={'/'+p.path} key={p.path}><Icon name={p.icon} size={18}/>{p.label}<span>↗</span></Link>)}</div>}
