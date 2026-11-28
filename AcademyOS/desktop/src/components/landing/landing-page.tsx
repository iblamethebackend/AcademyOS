'use client';

import Link from 'next/link';
import {motion} from 'motion/react';
import {ArrowDown, ArrowUpRight, BookOpen, Check, CircleDollarSign, ClipboardList, GraduationCap, Landmark, MessageSquare, UsersRound} from 'lucide-react';
import {useId, useState, type ReactNode} from 'react';
import {BrandMark, BrandWordmark} from '../brand';
import {DashIcon as Icon} from '../dashboard-icons';
import {AnimatedGroup} from './animated-group';
import {campuses, experiences, footer, modules, questions, roles, workflow} from './homepage-content';
import {Dashboard, MiniRows, Snapshot} from './homepage-previews';
import {ConnectedWorkflows, NoticesPreview, ReportingPreview, RolloutTiles, SchedulePreview, SchoolExamples} from './homepage-exhibits';
import {MarketingShell, usePublicSettings} from './marketing-shell';
import {SchoolPricing} from './school-pricing';
import {Tabs, TabsContent, TabsList, TabsTrigger} from './workspace-tabs';
import './homepage.css';
import './homepage-dark.css';
import './homepage-refresh.css';
import './homepage-exhibits.css';

const ease = [.22, 1, .36, 1] as const;
const demoHref = '/book-a-demo';
const campusBenefits = ['Campus switching','Consolidated reporting','Centralized oversight','Campus-specific permissions','Unified financial visibility'];
const schoolTeams = [
 { label: 'School leaders', icon: Landmark },
 { label: 'Teachers', icon: GraduationCap },
 { label: 'Office teams', icon: ClipboardList },
 { label: 'Finance teams', icon: CircleDollarSign },
 { label: 'Families', icon: UsersRound },
 { label: 'Students', icon: BookOpen },
] as const;

function Arrow({down=false}:{down?:boolean}){
 return down ? <ArrowDown size={16} aria-hidden="true"/> : <ArrowUpRight size={17} aria-hidden="true"/>;
}

function Action({href,children,tone='coral'}:{href:string;children:ReactNode;tone?:'coral'|'white'|'neutral'}){
 return <Link className="ah-action" data-tone={tone} href={href}>{children}<Arrow/></Link>;
}

function HomeBrand(){
 return <Link href="/" className="ah-brand" aria-label="AcademyOS home"><BrandMark/><BrandWordmark/></Link>;
}

function Hero(){
 const {paused}=usePublicSettings();
 const outlineMask=useId();
 const outlineBounds={x:1,y:1,width:598,height:148,rx:74};
 return <section className="ah-hero" aria-labelledby="ah-hero-title">
  <div className="ah-hero-copy">
   <AnimatedGroup className="ah-hero-intro" paused={paused}>
    <h1 id="ah-hero-title">
     <span>Your Entire School.</span>
     <span>One <em>Powerful OS.<svg className="ah-hero-outline" viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
       <mask id={outlineMask} maskUnits="userSpaceOnUse" x="-10" y="-10" width="620" height="170">
        <rect className="ah-hero-outline-trace" {...outlineBounds} pathLength="1" stroke="white" strokeWidth="10"/>
       </mask>
      </defs>
      <rect {...outlineBounds} mask={`url(#${outlineMask})`} vectorEffect="non-scaling-stroke"/>
     </svg></em></span>
    </h1>
    <p className="ah-hero-summary">Run admissions, teaching, fees, and family communication from one connected school workspace.</p>
    <div className="ah-hero-actions">
     <Action href={demoHref}>Book a demo</Action>
     <a className="ah-preview-link" href="#platform-demo">Try the workspace preview <Arrow down/></a>
    </div>
   </AnimatedGroup>
  </div>
 </section>;
}

function Heading({title,children,mode='left'}:{title:ReactNode;children?:ReactNode;mode?:'left'|'center'|'split'}){
 return <header className="ah-heading" data-align={mode}>
  <div><h2>{title}</h2></div>
  {children&&<p className="ah-heading-summary">{children}</p>}
 </header>;
}

function Reveal({children,className,offset=24}:{children:ReactNode;className?:string;offset?:number}){
 const {paused}=usePublicSettings();
 return <motion.div className={className} data-ah-reveal="" initial={paused?false:{y:offset,opacity:.75}} whileInView={{y:0,opacity:1}} viewport={{once:true,amount:.16}} transition={{duration:paused?0:.7,ease}}>{children}</motion.div>;
}

function ProductReveal(){
 const [role,setRole]=useState('overview');
 const {paused}=usePublicSettings();
 const selected=roles.find(view=>view.id===role);
 return <section id="platform-demo" className="ah-live-preview" aria-label="AcademyOS workspace preview">
  <div className="ah-wrap">
   <Tabs value={role} onValueChange={setRole} className="ah-preview-frame" onPointerMove={event=>{
    if(paused||event.pointerType!=='mouse')return;
    const frame=event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--preview-x',(event.clientX-frame.left)+'px');
    event.currentTarget.style.setProperty('--preview-y',(event.clientY-frame.top)+'px');
   }}>
    <div className="ah-preview-toolbar">
     <div className="ah-preview-name"><BrandMark/><strong>Workspace preview</strong></div>
     <TabsList className="ah-preview-tabs" aria-label="Choose a workspace">
      <TabsTrigger value="overview">Overview</TabsTrigger>
      {roles.map(view=><TabsTrigger key={view.id} value={view.id}>{view.label.split(' ')[0]}</TabsTrigger>)}
     </TabsList>
    </div>
    {['overview', ...roles.map(view=>view.id)].map(value=><TabsContent key={value} value={value} className="ah-preview-panel">
     {role===value&&<motion.div key={value} initial={paused?false:{opacity:.86,y:5}} animate={{opacity:1,y:0}} transition={{duration:paused?0:.24,ease}}>
      <Dashboard role={selected}/>
     </motion.div>}
    </TabsContent>)}
   </Tabs>
  </div>
 </section>;
}

function Ecosystem(){
 const [still,setStill]=useState(false);
 const {paused}=usePublicSettings();
 return <section id="ecosystem" className="ah-team-band" aria-label="Connected school teams">
  <div className="ah-wrap">
   <div className="ah-team-header"><p>One workspace for your entire school</p>
    <button type="button" disabled={paused} onClick={()=>setStill(!still)}>{paused?'Role strip paused':still?'Resume role strip':'Pause role strip'}</button>
   </div>
   <div className="ah-team-track" data-still={still||paused}>
    {[false,true].map(duplicate=><ul key={String(duplicate)} aria-hidden={duplicate||undefined}>
     {schoolTeams.map(({label,icon:TeamIcon})=><li key={label}><TeamIcon size={20} aria-hidden="true"/>{label}</li>)}
    </ul>)}
   </div>
  </div>
 </section>;
}

function SampleChecklist(){
 const tasks=['Review an application','Record morning attendance','Send a fee reminder'];
 const [checked,setChecked]=useState<boolean[]>([true,false,false]);
 const count=checked.filter(Boolean).length;
 return <div className="ah-sample-checklist">
  <div className="ah-checklist-header"><strong>Morning handoff</strong><span aria-live="polite">{count} of {tasks.length} complete</span></div>
  <div className="ah-checklist-progress" aria-hidden="true"><span style={{width:(count/tasks.length)*100+'%'}}/></div>
  {tasks.map((task,index)=><label key={task}>
   <input type="checkbox" className="ah-sr" checked={checked[index]} onChange={event=>{
    const done=event.currentTarget.checked;
    setChecked(prev=>prev.map((item,i)=>i===index?done:item));
   }}/>
   <span className="ah-checklist-mark" aria-hidden="true"><Check size={14}/></span>
   <span>{task}</span>
  </label>)}
  <small>Interactive preview · Sample tasks</small>
 </div>;
}

function Features(){
 const [admissions,academics,finance,staff,families,students]=modules;
 const featureCards=[
  {title:admissions.name,href:admissions.href,description:admissions.description,preview:<Snapshot index={0}/>},
  {title:'Timetables',href:academics.href,description:'See what’s on the schedule by day and class.',preview:<SchedulePreview/>},
  {title:'School handoffs',href:'/product/school',description:'Keep track of the work that needs to move between teams each morning.',preview:<SampleChecklist/>},
  {title:finance.name,href:finance.href,description:finance.description,preview:<Snapshot index={2}/>},
  {title:staff.name,href:staff.href,description:staff.description,preview:<Snapshot index={3}/>},
  {title:families.name,href:families.href,description:families.description,preview:<Snapshot index={4}/>},
  {title:students.name,href:students.href,description:students.description,preview:<Snapshot index={5}/>},
  {title:'School notices',href:'/product/community',description:'Keep families up to date when the school day changes.',preview:<NoticesPreview/>},
 ];
 return <section id="features" className="ah-section ah-feature-section" aria-label="Features"><div className="ah-wrap">
  <Heading mode="center" title="A clear view of the school day.">Explore the tools your teams use for admissions, timetables, finance, and family updates.</Heading>
  <Reveal className="ah-exhibit-grid">
   {featureCards.map(({title,description,href,preview})=><article className="ah-exhibit-card" key={title}>
    <h3><Link href={href}>{title}<Arrow/></Link></h3>
    <p>{description}</p>
    {preview}
   </article>)}
  </Reveal>
 </div></section>;
}

function Showcase(){
 return <section id="workspace" className="ah-workspace-callout" aria-label="Explore a sample school">
  <div className="ah-wrap">
   <div><h2>Walk through a school workspace.</h2><p>Explore sample dashboards by role and see how the same school day looks from each seat.</p></div>
   <Action href="/platform/try-now" tone="white">Open the sample school</Action>
  </div>
 </section>;
}

function Workflow(){
 return <section id="getting-started" className="ah-section" aria-label="How it works" data-node-id="4:37"><div className="ah-wrap">
  <Heading mode="center" title="Plan your school’s rollout.">A practical path from school setup to the first day your staff and families use AcademyOS.</Heading>
  <Reveal className="ah-rollout"><RolloutTiles/></Reveal>
  <Reveal><ol className="ah-workflow">{workflow.map(({name,description,detail,rows})=><li key={name}>
   <h3>{name}</h3><p>{description}</p><MiniRows title={detail} rows={rows}/>
  </li>)}</ol></Reveal>
 </div></section>;
}

function Experiences(){
 return <section className="ah-section" id="solutions" aria-label="Solutions for school roles" data-node-id="4:38"><div className="ah-wrap">
  <Heading title={<>Everyone sees<br/>what matters to them.</>}/>
  <Reveal className="ah-experiences">
   {experiences.map(({name,tone,description,detail,rows,href})=><article className="ah-role-card" data-tone={tone} key={name}>
    <h3><Link href={href}>{name}<Arrow/></Link></h3><p>{description}</p><MiniRows title={detail} rows={rows}/>
   </article>)}
  </Reveal>
 </div></section>;
}

function Analytics(){
 return <section className="ah-section ah-analytics" id="analytics" aria-label="School analytics"><div className="ah-wrap">
  <Heading mode="center" title="See how each campus is doing.">Try the campus filter to compare attendance and fee collection using sample data.</Heading>
  <Reveal><ReportingPreview/></Reveal>
 </div></section>;
}

function Campuses(){
 const [selected,setSelected]=useState<number|null>(null);
 return <section className="ah-section" id="campuses" aria-label="Multi-campus management" data-node-id="4:40"><div className="ah-wrap ah-campus-grid">
  <div><Heading title={<>Keep every campus<br/>connected.</>}>Keep every campus connected, without losing what makes each one unique.</Heading>
   <ul className="ah-check-list">{campusBenefits.map(benefit=><li key={benefit}><Icon name="check" size={15}/>{benefit}</li>)}</ul>
  </div>
  <Reveal className="ah-campus-frame"><div className="ah-campus-list">
   <h3>All campuses</h3><p className="ah-caption">Academic year 2025–26 · Sample data</p>
   {campuses.map((campus,index)=><div key={campus.name} className="ah-campus-row" data-active={index===(selected??0)}>
    <button type="button" aria-expanded={selected===index} aria-controls={'ah-campus-'+index} onClick={()=>setSelected(selected===index?null:index)}>
     <span className="ah-campus-row-number" aria-hidden="true">0{index+1}</span>
     <span><strong>{campus.name}</strong><small>{campus.students} students · {campus.attendance} attendance</small></span>
     <Icon name={selected===index?'close':'down'} size={15}/>
    </button>
    <div className="ah-campus-detail" id={'ah-campus-'+index} hidden={selected!==index}>Staff present <strong>{campus.team}</strong></div>
   </div>)}
  </div></Reveal>
 </div></section>;
}

function Stories(){
 return <section className="ah-section ah-school-story" id="stories" aria-label="Sample school workflows"><div className="ah-wrap">
  <Heading mode="center" title="What AcademyOS looks like at work.">Seven examples from a sample school, from admissions to the final class of the day.</Heading>
  <Reveal><SchoolExamples/></Reveal>
  <div className="ah-example-action"><Action href="/platform/try-now" tone="white">Open the sample school</Action></div>
 </div></section>;
}

function Integrations(){
 return <section className="ah-section ah-connections" id="integrations" aria-label="Connected workflows"><div className="ah-wrap">
  <div className="ah-connection-intro">
   <BrandMark/>
   <Heading title="One system for the work your teams share.">Follow a workflow to see how its part of the school connects to the rest.</Heading>
  </div>
  <Reveal><ConnectedWorkflows/></Reveal>
 </div></section>;
}

function Pricing(){
 return <SchoolPricing className="ah-section ah-wrap"/>;
}

function Faq(){
 return <section className="ah-section ah-faq" id="faq" aria-label="Frequently asked questions" data-node-id="4:43"><div className="ah-wrap ah-faq-grid">
  <div><Heading title={<>Good Questions.<br/>Clear Answers.</>}/>
   <div className="ah-faq-contact"><p>Still have questions?</p><Link href="/contact">Let’s talk about your school. <Arrow/></Link></div>
  </div>
  <div className="ah-questions">
   {questions.map(([question,answer])=><details key={question}>
    <summary>{question}<span aria-hidden="true"><Icon name="plus" size={16}/></span></summary>
    <p>{answer}</p>
   </details>)}
  </div>
 </div></section>;
}

function Closing(){
 return <section className="ah-wrap ah-contact-band" aria-labelledby="ah-contact-title">
  <div><h2 id="ah-contact-title">Keep up with AcademyOS.</h2><p>Ask what’s new or talk to us about bringing AcademyOS to your school.</p></div>
  <div className="ah-contact-actions"><Action href="/contact" tone="white">Contact our team</Action><Action href={demoHref}>Book a demo</Action></div>
 </section>;
}

function HomeFooter(){
 const {paused,reduced,toggleMotion}=usePublicSettings();
 return <footer className="ah-footer" data-node-id="4:45"><div className="ah-wrap">
  <div className="ah-footer-grid">
   <div className="ah-footer-summary"><HomeBrand/><p>One Operating System.<br/>Every Part of Your School.</p><p>From classrooms to administration, bring your entire school ecosystem together in one beautifully connected platform.</p></div>
   {footer.map(group=><nav key={group.label} aria-label={group.label+' links'}>
    <h2>{group.label}</h2>
    {group.links.map(([label,href])=><Link key={label} className={label==='Register your school'?'ah-register':undefined} href={href} prefetch={false}>{label}</Link>)}
   </nav>)}
  </div>
  <div className="ah-footer-legal"><span>© {new Date().getFullYear()} AcademyOS</span><div>
   <Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link>
   <button type="button" disabled={reduced} onClick={toggleMotion}>{paused?'Motion reduced':'Reduce motion'}</button>
  </div></div>
 </div></footer>;
}

export function LandingPage(){
 return <MarketingShell layout="homepage">
  <a href="#landing-main" className="ah-skip">Skip to content</a>
  <main id="landing-main" tabIndex={-1}>
   <Hero/><ProductReveal/><Ecosystem/><Features/><Analytics/><Workflow/><Pricing/><Stories/><Integrations/><Experiences/><Showcase/><Campuses/><Faq/><Closing/>
  </main>
  <HomeFooter/>
 </MarketingShell>;
}
