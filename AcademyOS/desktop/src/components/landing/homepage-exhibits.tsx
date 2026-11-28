'use client';

import Link from 'next/link';
import {ArrowUpRight, Bell, BookOpen, CalendarDays, CircleDollarSign, ClipboardList, GraduationCap, Landmark, MessageSquare, UsersRound} from 'lucide-react';
import {useId, useState} from 'react';
import {campuses, modules} from './homepage-content';
import {Bars, MiniRows, Snapshot} from './homepage-previews';

const schedule = [
 {day:'Monday', lessons:[['08:30','School assembly'],['09:10','Mathematics · 8A'],['11:20','Science · 8B']]},
 {day:'Tuesday', lessons:[['08:30','English · 8A'],['10:00','Library · 8B'],['11:20','Mathematics · 8A']]},
 {day:'Wednesday', lessons:[['08:45','Science · 8A'],['10:00','Mathematics · 8B'],['11:20','Sports · 8A']]},
] as const;

export function SchedulePreview(){
 const [day,setDay]=useState(0);
 return <div className="ah-exhibit-sample">
  <div className="ah-exhibit-cap"><strong>Grade 8 timetable</strong><span>Sample week</span></div>
  <div className="ah-exhibit-days" role="group" aria-label="Timetable day">
   {schedule.map((item,index)=><button key={item.day} type="button" aria-label={item.day} aria-pressed={day===index} onClick={()=>setDay(index)}>{item.day.slice(0,3)}</button>)}
  </div>
  <dl className="ah-exhibit-list" aria-live="polite">
   {schedule[day].lessons.map(([time,name])=><div key={time}><dt>{time}</dt><dd>{name}</dd></div>)}
  </dl>
 </div>;
}

export function NoticesPreview(){
 const id=useId();
 const [open,setOpen]=useState(false);
 const [read,setRead]=useState(false);
 return <div className="ah-exhibit-sample">
  <div className="ah-exhibit-cap"><strong>Family notices</strong><span aria-live="polite">{read?'All read':'1 unread'}</span></div>
  <button className="ah-notice-preview" type="button" aria-expanded={open} aria-controls={id} onClick={()=>{setOpen(!open);setRead(true)}}>
   <Bell size={16} aria-hidden="true"/><span>Term progress review</span><span>{open?'Close':'Read'}</span>
  </button>
  <p id={id} className="ah-notice-detail" hidden={!open}>See your child’s term progress before the parent–teacher meeting.</p>
  <small>Sample notice</small>
 </div>;
}

const reporting = [
 {campus:'All campuses',attendance:'96.8%',collection:'88.6%',due:'34',bars:[85,79,90,82,94,87,96,92,95,98]},
 {campus:campuses[0].name,attendance:campuses[0].attendance,collection:'90.4%',due:'13',bars:[80,86,84,91,89,94,97,94,98,96]},
 {campus:campuses[1].name,attendance:campuses[1].attendance,collection:'84.1%',due:'14',bars:[73,81,83,79,88,91,88,93,94,96]},
 {campus:campuses[2].name,attendance:campuses[2].attendance,collection:'91.2%',due:'7',bars:[84,88,90,94,90,96,92,97,96,99]},
] as const;

export function ReportingPreview(){
 const [campus,setCampus]=useState(0);
 const view=reporting[campus];
 return <div className="ah-report-grid">
  <article className="ah-report-card ah-report-main">
   <div className="ah-exhibit-cap"><h3>Attendance trends</h3><span>Sample data</span></div>
   <div aria-live="polite"><strong className="ah-report-number">{view.attendance}</strong><p>{view.campus} · Current term</p></div>
   <Bars values={view.bars} animate/>
   <div className="ah-dashboard-days" aria-hidden="true"><span>JUL</span><span>AUG</span><span>SEP</span><span>OCT</span><span>NOV</span></div>
  </article>
  <article className="ah-report-card ah-report-filter">
   <h3>Compare campuses</h3>
   <label htmlFor="ah-report-campus">Campus</label>
   <select id="ah-report-campus" value={campus} onChange={event=>setCampus(Number(event.currentTarget.value))}>
    {reporting.map(({campus},index)=><option value={index} key={campus}>{campus}</option>)}
   </select>
  </article>
  <article className="ah-report-card ah-report-fees">
   <h3>Fee collection</h3>
   <dl aria-live="polite"><div><dt>Collected</dt><dd>{view.collection}</dd></div><div><dt>Invoices due</dt><dd>{view.due}</dd></div></dl>
  </article>
 </div>;
}

const rollout=[
 {icon:Landmark,title:'School and campuses',text:'Create your school profile and organize each campus.'},
 {icon:CalendarDays,title:'Academic calendar',text:'Set up the academic year, timetables, and class structure.'},
 {icon:ClipboardList,title:'Student records',text:'Plan how to bring admissions and student records into your workspace.'},
 {icon:UsersRound,title:'Teams and access',text:'Assign responsibilities and invite staff to the right workspaces.'},
 {icon:CircleDollarSign,title:'Fees and reporting',text:'Review fee schedules, collections, and the reports your school needs.'},
 {icon:MessageSquare,title:'Family access',text:'Plan how to share attendance, progress, and notices with families.'},
] as const;

export function RolloutTiles(){
 return <ul className="ah-rollout-tiles">{rollout.map(({icon:TileIcon,title,text})=><li key={title}>
  <TileIcon size={21} aria-hidden="true"/><h3>{title}</h3><p>{text}</p>
 </li>)}</ul>;
}

const workflowIcons=[Landmark,BookOpen,CircleDollarSign,UsersRound,MessageSquare,GraduationCap];
export function ConnectedWorkflows(){
 return <div className="ah-connection-grid">{modules.map(({short,href},index)=>{
  const WorkflowIcon=workflowIcons[index];
  return <Link href={href} key={short}><WorkflowIcon size={21} aria-hidden="true"/><span>{short}</span><ArrowUpRight size={16} aria-hidden="true"/></Link>;
 })}</div>;
}

const examples=[
 {title:'Track an application',href:'/product/school',index:0},
 {title:'Plan the next class',href:'/workspaces/teacher',index:1},
 {title:'Review fee collections',href:'/product/operations',index:2},
 {title:'Check staff attendance',href:'/workspaces/staff',index:3},
 {title:'Prepare for a family meeting',href:'/workspaces/families',index:4},
 {title:'Find the next assignment',href:'/workspaces/students',index:5},
 {title:'Review a campus overview',href:'/workspaces/director',index:6},
] as const;

export function SchoolExamples(){
 return <div className="ah-example-grid">{examples.map(({title,href,index})=><article key={title}>
  <h3><Link href={href}>{title}<ArrowUpRight size={16} aria-hidden="true"/></Link></h3>
  {index===6?<MiniRows title="North campus" rows={[[ 'Students',campuses[0].students ],[ 'Attendance',campuses[0].attendance ]]}/>:<Snapshot index={index}/>}
 </article>)}</div>;
}
