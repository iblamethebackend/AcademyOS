'use client';

import {useId,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import './product-preview.css';

const tabs=[
 {id:'overview',label:'School overview',icon:'home'},
 {id:'people',label:'People',icon:'people'},
 {id:'academics',label:'Academic year',icon:'book'},
] as const;
type PreviewTab=typeof tabs[number]['id'];

const campuses=[
 {id:'main',name:'Main campus',city:'Bengaluru',students:248,team:24,grades:'Grades 1–12'},
 {id:'north',name:'North campus',city:'Mysuru',students:126,team:12,grades:'Grades 1–8'},
] as const;

const people={
 main:[
  {name:'School leader',role:'School leadership',initials:'SL',tone:'sage'},
  {name:'Class teacher',role:'Teaching team',initials:'CT',tone:'lilac'},
  {name:'Arjun Rao',role:'School office',initials:'AR',tone:'sand'},
 ],
 north:[
  {name:'Rohan Iyer',role:'Campus in-charge',initials:'RI',tone:'sage'},
  {name:'Aditi Rao',role:'Teacher',initials:'AR',tone:'lilac'},
  {name:'Meera Shah',role:'School office',initials:'MS',tone:'sand'},
 ],
};

const initialTasks=[
 {title:'Give your school its identity',detail:'School name, profile and contact details',complete:true},
 {title:'Shape the year ahead',detail:'Academic dates, grades and subjects',complete:true},
 {title:'Make room for your people',detail:'Review your team and school invitations',complete:false},
];

const subjects=[
 {name:'Mathematics',icon:'book',detail:'A clear place for every subject in your school year.',color:'sage'},
 {name:'Science',icon:'flask',detail:'Learning areas, brought together in one academic foundation.',color:'blue'},
 {name:'Languages',icon:'chat',detail:'Your school’s subjects, named and organised your way.',color:'sand'},
 {name:'Arts',icon:'palette',detail:'Make room for creative learning alongside every core subject.',color:'lilac'},
];

/** A browser-local demonstration, separate from the visitor's school records. */
export function ProductPreview(){
 const instanceId='lp-demo-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const [tab,setTab]=useState<PreviewTab>('overview');
 const [direction,setDirection]=useState<'forward'|'backward'>('forward');
 const [campusId,setCampusId]=useState<typeof campuses[number]['id']>('main');
 const [tasks,setTasks]=useState(initialTasks);
 const [peopleQuery,setPeopleQuery]=useState('');
 const [subject,setSubject]=useState(0);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const campus=campuses.find(item=>item.id===campusId)!;
 const completed=tasks.filter(task=>task.complete).length;
 const team=people[campusId].filter(person=>(person.name+' '+person.role).toLowerCase().includes(peopleQuery.trim().toLowerCase()));

 function changeTab(next:PreviewTab){setDirection(tabs.findIndex(item=>item.id===next)<tabs.findIndex(item=>item.id===tab)?'backward':'forward');setTab(next);setPeopleQuery('')}
 function moveTab(event:KeyboardEvent<HTMLButtonElement>,index:number){
  let next=index;
  if(event.key==='ArrowRight')next=(index+1)%tabs.length;
  else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=tabs.length-1;
  else return;
  event.preventDefault();changeTab(tabs[next].id);tabRefs.current[next]?.focus();
 }

 return <section className="lp-demo" data-direction={direction} aria-label="Interactive AcademyOS product preview">
  <div className="lp-demo-window">
   <div className="lp-demo-chrome"><span className="lp-demo-window-dots" aria-hidden="true"><i/><i/><i/></span><span className="lp-demo-address"><Icon name="shield" size={12}/>greenfield.academyos.app</span><span className="lp-demo-live"><i aria-hidden="true"/>Interactive preview</span></div>
   <div className="lp-demo-shell">
    <aside className="lp-demo-sidebar" aria-hidden="true"><div className="lp-demo-wordmark"><Icon name="book" size={24}/><strong>AcademyOS</strong></div><div className="lp-demo-school"><span>G</span><div><strong>Greenfield School</strong><small>One school. Every possibility.</small></div></div><p>Your workspace</p>{tabs.map(item=><div className={'lp-demo-sidebar-item'+(tab===item.id?' is-active':'')} key={item.id}><Icon name={item.icon} size={17}/>{item.label}</div>)}<div className="lp-demo-sidebar-bottom"><Icon name="shield" size={16}/><span>Your people.<br/>Beautifully connected.</span></div></aside>
    <div className="lp-demo-main">
     <div className="lp-demo-topline"><span>Greenfield School <Icon name="chevron" size={10}/> {tabs.find(item=>item.id===tab)!.label}</span><span className="lp-demo-example">Illustrative data</span></div>
     <div className="lp-demo-tablist" role="tablist" aria-label="Explore the school workspace" style={{'--preview-tab':tabs.findIndex(item=>item.id===tab)} as CSSProperties}>
      {tabs.map((item,index)=><button key={item.id} type="button" role="tab" id={instanceId+'-tab-'+item.id} aria-controls={instanceId+'-panel-'+item.id} aria-selected={tab===item.id} tabIndex={tab===item.id?0:-1} ref={element=>{tabRefs.current[index]=element}} onClick={()=>changeTab(item.id)} onKeyDown={event=>moveTab(event,index)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>)}
     </div>
     <div className="lp-demo-campus-bar"><span><Icon name="building" size={15}/>Your campuses</span><div aria-label="Choose a preview campus">{campuses.map(item=><button key={item.id} type="button" aria-pressed={campusId===item.id} onClick={()=>setCampusId(item.id)}>{item.name}<span aria-hidden="true" className="lp-demo-campus-dot"/></button>)}</div></div>
     <div className="lp-demo-panel" key={tab} role="tabpanel" id={instanceId+'-panel-'+tab} aria-labelledby={instanceId+'-tab-'+tab} tabIndex={0}>
      {tab==='overview'&&<>
       <div className="lp-demo-page-heading"><div><span>A LITTLE CLARITY FOR EVERY DAY</span><h3>Your school at a glance<span aria-hidden="true">✦</span></h3><p>Small steps. A wonderful school year.</p></div><span className="lp-demo-year"><Icon name="book" size={15}/>2026–27</span></div>
       <div className="lp-demo-metrics"><div><span className="lp-demo-metric-icon sage"><Icon name="cap" size={20}/></span><strong key={campus.students}>{campus.students}</strong><span>Student records</span></div><div><span className="lp-demo-metric-icon lilac"><Icon name="people" size={20}/></span><strong key={campus.team}>{campus.team}</strong><span>Team members</span></div><div><span className="lp-demo-metric-icon sand"><Icon name="check" size={20}/></span><strong key={completed}>{completed}<small>/3</small></strong><span>Foundations ready</span></div></div>
       <div className="lp-demo-overview-grid"><section className="lp-demo-checklist"><div className="lp-demo-card-heading"><h4>A confident beginning.</h4><span aria-live="polite">{completed} of 3 complete</span></div><div className="lp-demo-progress" role="progressbar" aria-label="Example school setup progress" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={3}><span style={{transform:`scaleX(${completed/3})`}}/></div><div>{tasks.map((task,index)=><label className={'lp-demo-task'+(task.complete?' is-complete':'')} key={task.title}><input type="checkbox" checked={task.complete} onChange={()=>setTasks(current=>current.map((item,itemIndex)=>itemIndex===index?{...item,complete:!item.complete}:item))}/><span><strong>{task.title}</strong><small>{task.detail}</small></span></label>)}</div></section><section className="lp-demo-location" key={campusId}><span className="lp-demo-location-icon"><Icon name="school" size={35}/></span><span className="lp-demo-location-label">A PLACE TO BELONG</span><h4>{campus.name}</h4><p>{campus.city}</p><div><span>{campus.grades}</span><span>CBSE</span></div><span className="lp-demo-location-note"><i aria-hidden="true"/>Part of one school community</span></section></div>
      </>}
      {tab==='people'&&<>
       <div className="lp-demo-page-heading"><div><span>YOUR SCHOOL COMMUNITY</span><h3>Good people. Great beginnings.</h3><p>A place for everyone at {campus.name.toLowerCase()}.</p></div><span className="lp-demo-team-total">{campus.team} team members</span></div>
       <label className="lp-demo-people-search"><Icon name="search" size={17}/><input type="search" aria-label="Search the example school team" placeholder="Find a name or role" value={peopleQuery} onChange={event=>setPeopleQuery(event.target.value)}/><span>{campus.city}</span></label>
       <section className="lp-demo-directory" aria-label="Illustrative team directory"><div className="lp-demo-directory-label"><span>Your team</span><span>School role</span></div>{team.map(person=><div className="lp-demo-person" key={person.name}><span className={'lp-demo-avatar '+person.tone}>{person.initials}</span><div><strong>{person.name}</strong><small>{campus.name}</small></div><span className="lp-demo-role">{person.role}</span></div>)}{!team.length&&<div className="lp-demo-empty"><Icon name="search" size={25}/><strong>No matching people</strong><p>Try another name or school role.</p></div>}</section>
       <div className="lp-demo-insight"><span><Icon name="people" size={19}/></span><div><strong>One team. Room for everyone.</strong><p>Organise your staff, campus in-charges and school departments in one place.</p></div></div>
      </>}
      {tab==='academics'&&<>
       <div className="lp-demo-page-heading"><div><span>THE SHAPE OF YOUR YEAR</span><h3>A thoughtful start to 2026–27.</h3><p>The foundations for learning at {campus.name.toLowerCase()}.</p></div><span className="lp-demo-year"><Icon name="calendar" size={15}/>Academic year</span></div>
       <div className="lp-demo-year-summary"><span className="lp-demo-year-icon"><Icon name="book" size={30}/></span><div><span>ACADEMIC YEAR</span><strong>2026–27</strong><small>1 April 2026 — 31 March 2027</small></div><span className="lp-demo-year-chip">{campus.grades}</span></div>
       <section className="lp-demo-subjects"><div className="lp-demo-card-heading"><h4>Make room for every kind of learning.</h4><span>Explore a subject</span></div><div className="lp-demo-subject-list">{subjects.map((item,index)=><button key={item.name} type="button" aria-pressed={subject===index} onClick={()=>setSubject(index)}><span className={item.color}><Icon name={item.icon} size={18}/></span>{item.name}</button>)}</div><div className="lp-demo-subject-detail" key={subject}><Icon name={subjects[subject].icon} size={22}/><div><strong>{subjects[subject].name}</strong><p>{subjects[subject].detail}</p></div><Icon name="check" size={17}/></div></section>
      </>}
     </div>
     <div className="lp-demo-bottom-line"><span><i aria-hidden="true"/>Your school, beautifully connected.</span><span>Preview only</span></div>
    </div>
   </div>
  </div>
  <p className="lp-demo-instruction"><Icon name="arrow" size={14}/><span>Make yourself at home. Try the tabs, switch campuses, or check off a task.</span></p>
 </section>;
}
