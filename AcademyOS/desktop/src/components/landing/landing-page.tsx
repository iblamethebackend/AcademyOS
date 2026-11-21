'use client';

import Link from 'next/link';
import {motion, scroll, useInView} from 'motion/react';
import {useEffect, useId, useRef, useState, type ReactNode} from 'react';
import {BrandMark, BrandWordmark} from '../brand';
import {DashIcon as Icon} from '../dashboard-icons';
import {AnimatedGroup} from './animated-group';
import {campuses, experiences, footer, modules, navigation, plans, questions, roles, workflow} from './homepage-content';
import {Bars, Dashboard, MiniRows, Snapshot} from './homepage-previews';
import {MarketingShell, usePublicSettings} from './marketing-shell';
import {Tabs, TabsContent, TabsList, TabsTrigger} from './workspace-tabs';
import './homepage.css';

const ease = [.22, 1, .36, 1] as const;
const demoHref = '/register-school';
const salesEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim();
const salesHref = salesEmail ? `mailto:${salesEmail}?subject=AcademyOS%20school%20plans` : demoHref;
const community = ['Administrators','Teachers','Finance teams','HR teams','Parents','Students'];
const campusBenefits = ['Campus switching','Consolidated reporting','Centralized oversight','Campus-specific permissions','Unified financial visibility'];
const ribbons = [
 {name:'violet',x:-28,y:24,rotate:-3},
 {name:'coral',x:24,y:-18,rotate:3},
 {name:'gold',x:-28,y:24,rotate:-3},
 {name:'luminous',x:24,y:-18,rotate:3},
];

function Arrow({down=false}:{down?:boolean}){
 return <span aria-hidden="true">{down?'↓':'↗'}</span>;
}

function Action({href,children,tone='coral'}:{href:string;children:ReactNode;tone?:'coral'|'white'|'neutral'}){
 return <Link className="ah-action" data-tone={tone} href={href}>{children}<Arrow/></Link>;
}

function HomeBrand(){
 return <Link href="/" className="ah-brand" aria-label="AcademyOS home"><BrandMark/><BrandWordmark/></Link>;
}

function HomeNav(){
 const [open,setOpen]=useState(false);
 const menuButton=useRef<HTMLButtonElement>(null);
 const header=useRef<HTMLElement>(null);
 const {accountHref,accountLabel,signedIn}=usePublicSettings();
 const signInHref=signedIn?accountHref:'/login';
 const signInLabel=signedIn?accountLabel:'Sign in';

 useEffect(()=>{
  if(!open)return;
  function dismiss(event:PointerEvent){
   if(!header.current?.contains(event.target as Node))setOpen(false);
  }
  document.addEventListener('pointerdown',dismiss);
  return ()=>document.removeEventListener('pointerdown',dismiss);
 },[open]);

 return <header ref={header} className="ah-nav" onBlur={event=>{
  if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);
 }} onKeyDown={event=>{
  if(event.key==='Escape'&&open){setOpen(false);menuButton.current?.focus();}
 }}>
  <HomeBrand/>
  <button type="button" className="ah-menu-button" ref={menuButton} aria-label={open?'Close navigation':'Open navigation'} aria-controls="ah-main-navigation" aria-expanded={open} onClick={()=>setOpen(!open)}>
   <Icon name={open?'close':'menu'} size={19}/>
  </button>
  <nav className="ah-nav-links" data-open={open} id="ah-main-navigation" aria-label="Main navigation">
   <div className="ah-nav-destinations">{navigation.map(({label,href})=><a key={href} href={href} onClick={()=>setOpen(false)}>{label}</a>)}</div>
   <div className="ah-nav-mobile">
    <Link className="ah-sign-in" href={signInHref}>{signInLabel}</Link>
    <Link className="ah-nav-demo" href={demoHref}>Book a Demo <Arrow/></Link>
    <Link className="ah-nav-register" href="/register-school">Register your school</Link>
   </div>
  </nav>
  <div className="ah-nav-actions">
   <Link className="ah-sign-in" href={signInHref}>{signInLabel}</Link>
   <Link className="ah-nav-demo" href={demoHref}>Book a Demo <Arrow/></Link>
  </div>
 </header>;
}

function Atmosphere(){
 const ref=useRef<HTMLDivElement>(null);
 const {paused}=usePublicSettings();
 const inView=useInView(ref);
 return <div className="ah-atmosphere" ref={ref} aria-hidden="true">
  {ribbons.map(({name,x,y,rotate})=><div className={'ah-ribbon ah-ribbon-'+name} key={name}>
   <motion.div
    initial={false}
    animate={inView&&!paused?{x:[0,x,0],y:[0,y,0],rotate:[0,rotate,0]}:{x:0,y:0,rotate:0}}
    transition={{duration:inView&&!paused?8:0,times:[0,.5,1],ease:'easeInOut',repeat:inView&&!paused?Infinity:0}}
   ><span/></motion.div>
  </div>)}
 </div>;
}

function Hero(){
 const {paused}=usePublicSettings();
 const outlineMask=useId();
 const outlineBounds={x:1,y:1,width:598,height:148,rx:74};
 return <section className="ah-hero" aria-labelledby="ah-hero-title" data-node-id="4:33">
  <Atmosphere/>
  <HomeNav/>
  <div className="ah-hero-copy">
   <AnimatedGroup className="ah-hero-intro" paused={paused}>
    <p className="ah-hero-badge"><i/>The next generation of school management</p>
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
    <p className="ah-hero-summary">AcademyOS connects academics, administration, finances, staff, students, and parents in one intelligent platform, built for the way modern schools operate.</p>
    <div className="ah-hero-actions">
     <Action href={demoHref}>Book a Demo</Action>
     <Action href="#platform-demo" tone="white">Explore the Platform</Action>
    </div>
   </AnimatedGroup>
  </div>
  <div className="ah-community ah-wrap">
   <p>One Connected Community</p>
   <ul>{community.map(label=><li key={label}>{label}</li>)}</ul>
  </div>
  <a className="ah-scroll-cue" href="#platform-demo">Scroll to see your school, connected <Arrow down/></a>
 </section>;
}

function Heading({eyebrow,title,children,mode='left'}:{eyebrow:string;title:ReactNode;children?:ReactNode;mode?:'left'|'center'|'split'}){
 return <header className="ah-heading" data-align={mode}>
  <div><p className="ah-eyebrow">{eyebrow}</p><h2>{title}</h2></div>
  {children&&<p className="ah-heading-summary">{children}</p>}
 </header>;
}

function Reveal({children,className,offset=24}:{children:ReactNode;className?:string;offset?:number}){
 const {paused}=usePublicSettings();
 return <motion.div className={className} data-ah-reveal="" initial={paused?false:{y:offset,opacity:.75}} whileInView={{y:0,opacity:1}} viewport={{once:true,amount:.16}} transition={{duration:paused?0:.7,ease}}>{children}</motion.div>;
}

function ProductReveal(){
 return <section id="platform-demo" className="ah-reveal ah-section" aria-label="AcademyOS product preview" data-node-id="4:2746">
  <div className="ah-wrap">
   <Heading mode="center" eyebrow="The big picture. Beautifully connected." title="Clarity, from the first click.">Your people, your operations, your next decision. In one place.</Heading>
   <Reveal className="ah-reveal-stage" offset={64}>
    <Dashboard/>
    <div className="ah-insight ah-insight-attendance"><small>Attendance today</small><strong>96.8%</strong><span>● Across all classes</span></div>
    <div className="ah-insight ah-insight-academic"><div><small>Academic performance</small><strong>84.2%</strong><span>Term average · Sample data</span></div><Bars values={[45,75,62,83,100]} accent={4}/></div>
    <div className="ah-insight ah-insight-fees"><small>Fees collected</small><strong>₹24.8L</strong><span>November · Sample data</span></div>
   </Reveal>
   <p className="ah-caption">AcademyOS workspace / Illustrative product data</p>
  </div>
 </section>;
}

function Ecosystem(){
 const orbit = useRef<HTMLDivElement>(null);
 const {paused} = usePublicSettings();

 useEffect(() => {
  const diagram = orbit.current;
  if (!diagram) return;
  const core = diagram.querySelector<HTMLElement>('.ah-orbit-core')!;
  const cards = Array.from(diagram.querySelectorAll<HTMLElement>('article'));
  const wires = Array.from(diagram.querySelectorAll<SVGPathElement>('path[data-wire]'));
  const mobile = matchMedia('(max-width: 620px)');
  let stopScroll: (() => void) | undefined;

  function measure() {
   stopScroll?.();
   const centerX = core.offsetLeft + core.offsetWidth / 2;
   const centerY = core.offsetTop + core.offsetHeight / 2;
   const origins = cards.map((card, index) => {
    const x = card.offsetLeft + card.offsetWidth / 2;
    const y = card.offsetTop + card.offsetHeight / 2;
    const bend = (centerX + x) / 2;
    wires[index].setAttribute('d', `M ${centerX} ${centerY} C ${bend} ${centerY}, ${bend} ${y}, ${x} ${y}`);
    return {x: centerX - x, y: centerY - y};
   });
   if (paused) return;

   // Opposite branches open in pairs, keeping the logo visually anchored.
   const delays = [0.07, 0, 0.14, 0.14, 0.07, 0];
   stopScroll = scroll(progress => {
    cards.forEach((card, index) => {
     const delay = mobile.matches ? index * 0.055 : delays[index];
     const phase = Math.max(0, Math.min(1, (progress - delay) / (1 - delay)));
     const remaining = (1 - phase) ** 2;
     const origin = origins[index];
     card.style.transform = phase === 1 ? '' :
      `translate3d(${origin.x * remaining}px, ${origin.y * remaining}px, 0) scale(${1 - 0.85 * remaining})`;
     card.style.opacity = phase === 1 ? '' : String(Math.min(1, phase * 3));
     wires[index].style.strokeDashoffset = String(remaining);
    });
   }, {target: diagram!, offset: mobile.matches ? ['start 0.86', 'start 0.34'] : ['0.58 end', 'end 0.97']});
  }

  const observer = new ResizeObserver(measure);
  [diagram, core, ...cards].forEach(element => observer.observe(element));
  return () => {
   stopScroll?.();
   observer.disconnect();
   cards.forEach(card => {card.style.removeProperty('transform'); card.style.removeProperty('opacity');});
   wires.forEach(wire => wire.style.removeProperty('stroke-dashoffset'));
  };
 }, [paused]);

 return <section className="ah-section ah-ecosystem" id="ecosystem" aria-label="Connected school" data-node-id="4:34"><div className="ah-wrap">
  <Heading mode="split" eyebrow="The connected school" title={<>One School.<br/>Infinite Possibilities.</>}>Every department, every classroom, every connection. Finally working together.</Heading>
  <div className="ah-orbit" ref={orbit}>
   <svg className="ah-orbit-lines" fill="none" aria-hidden="true">
    {modules.map(({short}) => <path key={short} data-wire="" pathLength="1" strokeDasharray="1" stroke="currentColor"/>)}
   </svg>
   <div className="ah-orbit-core"><BrandMark/><BrandWordmark/></div>
   {modules.map(({short},index)=><article className="ah-orbit-node" key={short} data-position={index}>
    <h3><Icon name={['building','cap','coins','addperson','chat','calendar'][index]} size={16}/>{short}</h3>
    <Snapshot index={index}/>
   </article>)}
  </div>
 </div></section>;
}

function Features(){
 return <section id="features" className="ah-section" aria-label="Features" data-node-id="4:35"><div className="ah-wrap">
  <Heading eyebrow="Everything, connected" title={<>Powerful by Design.<br/>Simple by Nature.</>}>The right tools. One beautiful rhythm.</Heading>
  <Reveal className="ah-bento">
   {modules.map(({name,tone,description,href},index)=><article className="ah-feature-card" data-tone={tone} key={name}>
    <h3><Link href={href}>{name}<Arrow/></Link></h3>
    <p>{description}</p>
    <Snapshot index={index}/>
   </article>)}
  </Reveal>
 </div></section>;
}

function Showcase(){
 const [role,setRole]=useState<string>(roles[0].id);
 return <section id="workspace" className="ah-dark ah-section ah-showcase" aria-label="Workspace showcase" data-node-id="4:36"><div className="ah-wrap">
  <Heading eyebrow="Meet your new workspace" title={<>Beautifully Simple.<br/>Incredibly Powerful.</>}>A familiar place for everyone. A connected view of everything.</Heading>
  <Tabs value={role} onValueChange={setRole}>
   <TabsList className="ah-role-tabs" aria-label="Choose a workspace">
    {roles.map(view=><TabsTrigger key={view.id} value={view.id}>{view.label}</TabsTrigger>)}
   </TabsList>
   {roles.map(view=><TabsContent key={view.id} value={view.id} className="ah-role-panel">
    {role===view.id&&<Dashboard role={view}/>}
   </TabsContent>)}
  </Tabs>
  <p className="ah-caption">Designed for clarity. Built for your school. / Sample interface</p>
 </div></section>;
}

function Workflow(){
 return <section id="getting-started" className="ah-section" aria-label="How it works" data-node-id="4:37"><div className="ah-wrap">
  <Heading eyebrow="A better way together" title="From Chaos to Clarity."/>
  <Reveal><ol className="ah-workflow">{workflow.map(({name,description,detail,rows},index)=><li key={name}>
   <span className="ah-step-index" aria-hidden="true">0{index+1}</span>
   <h3>{name}</h3><p>{description}</p><MiniRows title={detail} rows={rows}/>
  </li>)}</ol></Reveal>
 </div></section>;
}

function Experiences(){
 return <section className="ah-section" id="solutions" aria-label="Solutions for school roles" data-node-id="4:38"><div className="ah-wrap">
  <Heading eyebrow="Different roles. Shared possibilities." title={<>Built for Everyone.<br/>Designed Around You.</>}/>
  <Reveal className="ah-experiences">
   {experiences.map(({name,tone,description,detail,rows,href})=><article className="ah-role-card" data-tone={tone} key={name}>
    <h3><Link href={href}>{name}<Arrow/></Link></h3><p>{description}</p><MiniRows title={detail} rows={rows}/>
   </article>)}
  </Reveal>
 </div></section>;
}

function Analytics(){
 return <section className="ah-section ah-dark ah-analytics" id="analytics" aria-label="School analytics" data-node-id="4:39"><div className="ah-wrap">
  <Heading mode="split" eyebrow="See the whole picture" title={<>Turn School Data<br/>Into Better Decisions.</>}>A clear view of your institution.<br/>No spreadsheets between you and the bigger picture.</Heading>
  <Reveal className="ah-analytics-grid">
   <article className="ah-analytics-chart"><h3>Institution-wide reporting</h3><p>Attendance trends / Current term</p>
    <Bars values={[28,34,31,50,43,64,57,79,71,89,82,100]} animate/>
    <div className="ah-dashboard-days" aria-hidden="true"><span>JUL</span><span>AUG</span><span>SEP</span><span>OCT</span><span>NOV</span></div>
    <p>Sample reporting data</p>
   </article>
   <div className="ah-analytics-metrics">
    <article><h3>Fee collection insights</h3><strong>₹24.8L</strong><p>88.6% collection rate</p></article>
    <article><h3>Academic performance</h3><strong>A−</strong><p>Current term overview</p></article>
   </div>
  </Reveal>
  <div className="ah-analytics-links">
   <Link href="/product/operations">Staff productivity <Arrow/></Link>
   <Link href="/product/students">Enrollment analytics <Arrow/></Link>
   <Link href="/product/community">Institution-wide reporting <Arrow/></Link>
  </div>
 </div></section>;
}

function Campuses(){
 const [selected,setSelected]=useState<number|null>(null);
 return <section className="ah-section" id="campuses" aria-label="Multi-campus management" data-node-id="4:40"><div className="ah-wrap ah-campus-grid">
  <div><Heading eyebrow="Grow without growing complexity" title={<>One Platform.<br/>Every Campus.</>}>Keep every campus connected, without losing what makes each one unique.</Heading>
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
 return <section className="ah-section" id="stories" aria-label="Customer stories" data-node-id="4:41"><div className="ah-wrap">
  <Heading mode="split" eyebrow="Good schools deserve great systems" title={<>Real Schools.<br/>Real Possibilities.</>}>A space for the stories we’ll build together.</Heading>
  <Reveal className="ah-stories">
   <article data-tone="peach"><span aria-hidden="true">“</span><h3>Customer stories<br/>are coming soon.</h3></article>
   <article data-tone="lilac"><p className="ah-eyebrow">Product preview</p><h3>A closer look at<br/>a connected school.</h3><Link href="/platform/try-now">Explore the sample workspace <Arrow/></Link></article>
  </Reveal>
 </div></section>;
}

function Pricing(){
 return <section className="ah-section" id="pricing" aria-label="Pricing" data-node-id="4:42"><div className="ah-wrap">
  <Heading eyebrow="A plan for your next chapter" title={<>Built to Grow<br/>With Your Institution.</>}>Let’s find the right fit for your school.</Heading>
  <Reveal className="ah-plans">
   {plans.map(plan=><article key={plan.name} data-recommended={!!plan.recommended}>
    <div className="ah-plan-intro">{plan.recommended&&<span className="ah-plan-recommended">Recommended</span>}<h3>{plan.name}</h3><p>{plan.description}</p></div>
    <strong>Contact Sales</strong><p>Pricing tailored to your institution</p>
    <Action href={salesHref} tone={plan.recommended?'coral':'neutral'}>Talk to our team<span className="ah-sr"> about {plan.name}</span></Action>
    <ul className="ah-check-list">{plan.includes.map(item=><li key={item}><Icon name="check" size={14}/>{item}</li>)}</ul>
   </article>)}
  </Reveal>
  <p className="ah-pricing-note">Illustrative plan structure. Final pricing, features, and terms to be confirmed with AcademyOS.</p>
 </div></section>;
}

function Faq(){
 return <section className="ah-section ah-faq" id="faq" aria-label="Frequently asked questions" data-node-id="4:43"><div className="ah-wrap ah-faq-grid">
  <div><Heading eyebrow="A little more clarity" title={<>Good Questions.<br/>Clear Answers.</>}/>
   <div className="ah-faq-contact"><p>Still have questions?</p><Link href="/contact">Let’s talk about your school. <Arrow/></Link></div>
  </div>
  <div className="ah-questions">
   {questions.map(([question,answer],index)=><details key={question} name="academyos-home-faq" open={index===0}>
    <summary>{question}<span aria-hidden="true"><Icon name="plus" size={16}/></span></summary>
    <p>{answer}</p>
   </details>)}
  </div>
 </div></section>;
}

function Closing(){
 return <section className="ah-dark ah-closing" aria-label="Book a demo" data-node-id="4:44"><div className="ah-wrap">
  <div className="ah-closing-card">
   <Heading mode="center" eyebrow="Your school’s next chapter" title={<>The Future of Your School<br/>Starts Here.</>}>Bring your people, processes, and possibilities together with AcademyOS.</Heading>
   <Action href={demoHref}>Book Your Demo</Action>
   <a className="ah-closing-explore" href="#platform-demo">Explore AcademyOS <Arrow/></a>
   <div className="ah-closing-orbits" aria-hidden="true"><span/><span/><span/><div><BrandMark/><small>One connected OS</small></div></div>
  </div>
 </div></section>;
}

function HomeFooter(){
 const {paused,reduced,toggleMotion}=usePublicSettings();
 return <footer className="ah-dark ah-footer" data-node-id="4:45"><div className="ah-wrap">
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
  <div className="ah-footer-wordmark" aria-hidden="true"><BrandMark/><BrandWordmark/></div>
  <p className="ah-caption">Connected by design. / Ready for what’s next.</p>
 </div></footer>;
}

export function LandingPage(){
 return <MarketingShell layout="homepage">
  <a href="#landing-main" className="ah-skip">Skip to content</a>
  <main id="landing-main" tabIndex={-1}>
   <Hero/><ProductReveal/><Ecosystem/><Features/><Showcase/><Workflow/><Experiences/><Analytics/><Campuses/><Stories/><Pricing/><Faq/><Closing/>
  </main>
  <HomeFooter/>
 </MarketingShell>;
}
