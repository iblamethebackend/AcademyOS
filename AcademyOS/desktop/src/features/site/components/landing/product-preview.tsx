'use client';

import {GooeySearch} from '@/shared/ui/gooey-search';
import {useId,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react';
import {BrandMark,BrandWordmark} from '@/shared/ui/brand';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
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
 {title:'Confirm the school profile',detail:'School name, profile and contact details',complete:true},
 {title:'Approve the academic calendar',detail:'Academic dates, grades and subjects',complete:true},
 {title:'Review pending staff invitations',detail:'Review your team and school invitations',complete:false},
];

const subjects=[
 {name:'Mathematics',icon:'book',detail:'A clear place for every subject in your school year.',color:'sage'},
 {name:'Science',icon:'flask',detail:'Learning areas, brought together in one academic foundation.',color:'blue'},
 {name:'Languages',icon:'chat',detail:'Your school’s subjects, named and organised your way.',color:'sand'},
 {name:'Arts',icon:'palette',detail:'Make room for creative learning alongside every core subject.',color:'lilac'},
];

// Illustrative entries for the public preview, scoped to the selected campus.
const campusDay={
 main:{schedule:[['09:00','Academic planning meeting'],['11:30','Admissions review']],activity:[['Academics','Term calendar updated'],['Library','Reading list shared']]},
 north:{schedule:[['09:30','Campus team briefing'],['13:00','Science lab review']],activity:[['Science','Practical schedule published'],['HR','Teacher invitation accepted']]},
};
const attendance = {
 main: [90, 94, 92, 96, 97],
 north: [92, 91, 95, 93, 96],
};

function AttendancePreview({campus}:{campus:'main'|'north'}) {
 const values=attendance[campus];
 const days=['Mon','Tue','Wed','Thu','Fri'];
 const gradient=useId();
 const width=250;
 const step=width/days.length;
 const points=values.map((value,index)=>[(index+.5)*step,100-(value-85)*6]);
 const start=points[0][0],end=points[points.length-1][0];
 const line=points.slice(1).reduce((path,[x,y],index)=>{
  const [px,py]=points[index];
  return path+` C ${px+step/2},${py} ${x-step/2},${y} ${x},${y}`;
 },'M '+points[0].join(','));
 return <figure className="lp-attendance">
  <figcaption><strong>Attendance</strong><span>Sample week</span></figcaption>
  <div className="lp-attendance-value">{values[4]}% <small>on Friday</small></div>
  <svg viewBox={`0 0 ${width} 110`} preserveAspectRatio="none" role="img" aria-label={days.map((day,index)=>day+' '+values[index]+' percent').join(', ')}>
   <defs>
    <linearGradient id={gradient} x2="0" y2="1"><stop stopColor="#ae57e9" stopOpacity=".38"/><stop offset="1" stopColor="#ff6b6b" stopOpacity=".03"/></linearGradient>
    <linearGradient id={gradient+'-line'}><stop stopColor="#db630d"/><stop offset=".52" stopColor="#dc356e"/><stop offset="1" stopColor="#8e3edf"/></linearGradient>
   </defs>
   {[30,60,90].map(y=><path key={y} d={`M ${start} ${y} H ${end}`} stroke="var(--lp-line)" vectorEffect="non-scaling-stroke"/>)}
   <path d={`${line} L ${end},106 H ${start} Z`} fill={`url(#${gradient})`}/>
   <path d={line} stroke={`url(#${gradient}-line)`} strokeWidth="2.5" fill="none" vectorEffect="non-scaling-stroke"/>
  </svg>
  <div className="lp-chart-days" aria-hidden="true">{days.map(day=><span key={day}>{day}</span>)}</div>
 </figure>;
}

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
  if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(index+1)%tabs.length;
  else if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(index+tabs.length-1)%tabs.length;
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=tabs.length-1;
  else return;
  event.preventDefault();changeTab(tabs[next].id);tabRefs.current[next]?.focus();
 }

 return <section className="lp-demo" data-direction={direction} aria-label="AcademyOS Director Workspace preview">
  <div className="lp-demo-window">
   <div className="lp-demo-shell">
    <div className="lp-demo-sidebar">
     <div className="lp-demo-wordmark"><BrandMark/><BrandWordmark/></div>
     <div className="lp-demo-tablist" role="tablist" aria-label="Explore the school workspace" style={{'--preview-tab':tabs.findIndex(item=>item.id===tab)} as CSSProperties}>
      {tabs.map((item,index)=><button key={item.id} type="button" role="tab" id={instanceId+'-tab-'+item.id} aria-controls={instanceId+'-panel-'+item.id} aria-selected={tab===item.id} tabIndex={tab===item.id?0:-1} ref={element=>{tabRefs.current[index]=element}} onClick={()=>changeTab(item.id)} onKeyDown={event=>moveTab(event,index)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>)}
     </div>
    </div>
    <div className="lp-demo-main">
     <div className="lp-demo-topline"><span><Icon name="school" size={14}/> Greenfield School</span><span className="lp-demo-example">Illustrative demo data</span></div>
     <div className="lp-demo-campus-bar"><span><Icon name="building" size={15}/>Your campuses</span><div aria-label="Choose a preview campus">{campuses.map(item=><button key={item.id} type="button" aria-pressed={campusId===item.id} onClick={()=>setCampusId(item.id)}>{item.name}<span aria-hidden="true" className="lp-demo-campus-dot"/></button>)}</div></div>
     <div className="lp-demo-panel" key={tab} role="tabpanel" id={instanceId+'-panel-'+tab} aria-labelledby={instanceId+'-tab-'+tab} tabIndex={0}>
      {tab==='overview'&&<>
       <div className="lp-demo-page-heading"><div><h3>Director workspace</h3><p>School overview · {campus.name}</p></div><span className="lp-demo-year"><Icon name="book" size={15}/>2026–27</span></div>
       <div className="lp-demo-metrics"><div><span className="lp-demo-metric-icon sage"><Icon name="cap" size={20}/></span><strong key={campus.students}>{campus.students}</strong><span>Student records</span></div><div><span className="lp-demo-metric-icon lilac"><Icon name="people" size={20}/></span><strong key={campus.team}>{campus.team}</strong><span>Team members</span></div><div><span className="lp-demo-metric-icon sand"><Icon name="check" size={20}/></span><strong key={completed}>{completed}<small>/3</small></strong><span>Actions complete</span></div></div>
       <div className="lp-demo-overview-grid"><AttendancePreview campus={campusId}/><section className="lp-demo-checklist"><div className="lp-demo-card-heading"><h4>Administrative actions</h4><span aria-live="polite">{completed} of 3 complete</span></div><div className="lp-demo-progress" role="progressbar" aria-label="Administrative actions complete" aria-valuenow={completed} aria-valuemin={0} aria-valuemax={3}><span style={{transform:`scaleX(${completed/3})`}}/></div><div>{tasks.map((task,index)=><label className={'lp-demo-task'+(task.complete?' is-complete':'')} key={task.title}><input type="checkbox" checked={task.complete} onChange={()=>setTasks(current=>current.map((item,itemIndex)=>itemIndex===index?{...item,complete:!item.complete}:item))}/><span><strong>{task.title}</strong><small>{task.detail}</small></span></label>)}</div></section></div>
       <div className="lp-demo-agenda"><section><h4>Today’s schedule</h4><dl>{campusDay[campusId].schedule.map(([time,event])=><div key={time}><dt>{time}</dt><dd>{event}</dd></div>)}</dl></section>
        <section><h4>Recent school activity</h4><dl>{campusDay[campusId].activity.map(([team,update])=><div key={team}><dt>{team}</dt><dd>{update}</dd></div>)}</dl></section></div>
      </>}
      {tab==='people'&&<>
       <div className="lp-demo-page-heading"><div><span>YOUR SCHOOL COMMUNITY</span><h3>People directory</h3><p>A place for everyone at {campus.name.toLowerCase()}.</p></div><span className="lp-demo-team-total">{campus.team} team members</span></div>
       <div className="lp-demo-people-search"><GooeySearch type="search" aria-label="Search the example school team" placeholder="Find a name or role" value={peopleQuery} onChange={event=>setPeopleQuery(event.target.value)}/><span>{campus.city}</span></div>
       <section className="lp-demo-directory" aria-label="Illustrative team directory"><div className="lp-demo-directory-label"><span>Your team</span><span>School role</span></div>{team.map(person=><div className="lp-demo-person" key={person.name}><span className={'lp-demo-avatar '+person.tone}>{person.initials}</span><div><strong>{person.name}</strong><small>{campus.name}</small></div><span className="lp-demo-role">{person.role}</span></div>)}{!team.length&&<div className="lp-demo-empty"><Icon name="search" size={25}/><strong>No matching people</strong><p>Try another name or school role.</p></div>}</section>
       <div className="lp-demo-insight"><span><Icon name="people" size={19}/></span><div><strong>One team. Room for everyone.</strong><p>Organise your staff, campus in-charges and school departments in one place.</p></div></div>
      </>}
      {tab==='academics'&&<>
       <div className="lp-demo-page-heading"><div><span>THE SHAPE OF YOUR YEAR</span><h3>Academic year</h3><p>The foundations for learning at {campus.name.toLowerCase()}.</p></div><span className="lp-demo-year"><Icon name="calendar" size={15}/>Academic year</span></div>
       <div className="lp-demo-year-summary"><span className="lp-demo-year-icon"><Icon name="book" size={30}/></span><div><span>ACADEMIC YEAR</span><strong>2026–27</strong><small>1 April 2026 — 31 March 2027</small></div><span className="lp-demo-year-chip">{campus.grades}</span></div>
       <section className="lp-demo-subjects"><div className="lp-demo-card-heading"><h4>Subjects</h4><span>Explore a subject</span></div><div className="lp-demo-subject-list">{subjects.map((item,index)=><button key={item.name} type="button" aria-pressed={subject===index} onClick={()=>setSubject(index)}><span className={item.color}><Icon name={item.icon} size={18}/></span>{item.name}</button>)}</div><div className="lp-demo-subject-detail" key={subject}><Icon name={subjects[subject].icon} size={22}/><div><strong>{subjects[subject].name}</strong><p>{subjects[subject].detail}</p></div><Icon name="check" size={17}/></div></section>
      </>}
     </div>

    </div>
   </div>
  </div>

 </section>;
}
