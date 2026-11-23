'use client';
import Link from 'next/link';
import {sections,setupSteps,readiness} from '@/lib/model';
import {Icon} from './icons';
import {useSetup} from './setup-context';
import {Badge} from './ui';
import {SchoolScreen,BrandingScreen} from './setup-forms';
import {AcademicsScreen} from './academic-year';
import {PeopleScreen} from './setup-people';
import {LaunchScreen,LifecycleScreen} from './setup-launch';
export function SetupScreen({section}:{section:string}){
 const meta=sections.find(candidate=>candidate.id===section);
 if(!meta)return <p>This setup page could not be found.</p>;
 if(section==='people')return <PeopleScreen/>;

 return <>
  <div className="page-heading">
   <div>
    <div className="eyebrow">A THOUGHTFUL START · MODULE 01</div>
    <h1>{meta.description}</h1>
    <p>{section==='overview'?'A few simple steps to make AcademyOS feel like your school.':'School setup / '+meta.label}</p>
   </div>
   <span className="year-label"><Icon name="book" size={16}/> 2026–27</span>
  </div>
  {section==='overview'?<Overview/>:section==='school'?<SchoolScreen/>:section==='academics'?<AcademicsScreen/>:section==='branding'?<BrandingScreen/>:section==='launch'?<LaunchScreen/>:<LifecycleScreen/>}
 </>;
}
function Overview(){const {state}=useSetup();const done=setupSteps.filter(s=>state.completed.includes(s.id)).length;const next=setupSteps.find(s=>!state.completed.includes(s.id));return <><div className="overview-grid"><div className="hero"><div className="hero-copy"><Badge tone="glass"><span className="live-dot"/> YOUR NEXT CHAPTER</Badge><h2>Great school days<br/>start here.</h2><p>A home for your people, your plans,<br/>and all the possibilities ahead.</p><Link href={'/setup/'+(next?.id||'launch')} className="button dark">{next?'Continue setup':'Review your launch'}<Icon name="arrow" size={18}/></Link><span className="hero-caption"><Icon name="clock" size={14}/> Your progress is saved as you go</span></div><div className="hero-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="arch back"/><div className="arch front"><Icon name="leaf" size={90}/></div><div className="floating-note"><span className="tiny-check"><Icon name="check" size={13}/></span> A little more possibility.</div><span className="art-star">✳</span><span className="art-dot"/></div></div><div className="progress-card"><div className="between"><span className="eyebrow">YOUR PROGRESS</span><Icon name="spark" size={19}/></div><div className="progress-ring" style={{background:`conic-gradient(var(--green) ${done*90}deg, #e8eddf 0)`}}><div><strong>{done*25}<span>%</span></strong><small>coming together</small></div></div><h3>{done===4?'Ready for the final checks.':'A lovely beginning.'}</h3><p>{done} of 4 foundations complete.<br/>Every step brings your school closer.</p><Link href="/setup/launch" className="text-button">View launch checklist <Icon name="arrow" size={15}/></Link></div></div>
 <div className="content-columns"><section><div className="section-title"><div><h2>Build your foundation</h2><p>Small steps. A workspace that feels just right.</p></div><span className="muted small">{4-done} steps remaining</span></div><div className="step-list">{setupSteps.map((s,i)=><Link key={s.id} href={'/setup/'+s.id} className="setup-step"><span className={'step-icon tone-'+i}><Icon name={s.icon} size={24}/></span><div className="step-copy"><span className="step-kicker">STEP 0{i+1}</span><h3>{s.label}</h3><p>{['Your school identity, contact details and campuses.','Academic year, grades, subjects and the school week.','Welcome your team and bring student records together.','Your colours, documents and family portal preferences.'][i]}</p></div><Badge tone={state.completed.includes(s.id)?'sage':'neutral'}>{state.completed.includes(s.id)?'Complete':i===1?'Up next':'To do'}</Badge><Icon name="arrow" size={18}/></Link>)}</div><div className="quiet-banner"><Icon name="shield" size={25}/><div><strong>A safe space to get things just right.</strong><p>This is your demo workspace. Explore freely with fictional data.</p></div></div></section><aside className="right-rail"><div className="card launch-preview"><span className="eyebrow">LOOKING AHEAD</span><div className="mini-symbol"><Icon name="spark" size={28}/></div><h2>A confident<br/>first day.</h2><p>Before you open the doors, we’ll help you check the little things.</p><div className="mini-checks">{readiness.slice(0,3).map(r=><div key={r.id}><span className={'check-dot '+(state.checks.includes(r.id)?'checked':'')}><Icon name="check" size={12}/></span>{r.title}</div>)}</div><Link className="text-button" href="/setup/launch">Explore launch readiness <Icon name="arrow" size={15}/></Link></div><div className="quote-card"><Icon name="leaf" size={24}/><p>Less time setting things up.<br/>More time helping<br/>people grow.</p><span className="eyebrow">THAT’S THE IDEA.</span></div></aside></div></>}
