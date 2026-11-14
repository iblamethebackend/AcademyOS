'use client';
import Link from 'next/link';
import {useRef,useState} from 'react';
import {workspacePages,workspaceHref} from '@/lib/workspace';
import {DashIcon as Icon} from './dashboard-icons';
import './workspace-navigation.css';

const groups=[
 {label:'Workspace',pages:['overview']},
 {label:'Your school',pages:['school','campuses','academics']},
 {label:'People & teams',pages:['people','staff-activity','departments']},
 {label:'Manage',pages:['branding','launch','settings']},
];

export function WorkspaceNavigation({currentId,completed,schoolName,schoolCode}:{currentId:string;completed:string[];schoolName:string;schoolCode:string}){
 const [open,setOpen]=useState(false);
 const toggle=useRef<HTMLButtonElement>(null);
 const current=workspacePages.find(page=>page.id===currentId);
 return <aside className="ws-sidebar" data-open={open} onKeyDown={event=>{if(event.key==='Escape'&&open){setOpen(false);toggle.current?.focus()}}}>
  <div className="ws-sidebar-school"><span className="ws-sidebar-emblem"><Icon name="school" size={23}/></span><div><strong>{schoolName||'Your school'}</strong><small>{schoolCode||'School'} workspace</small></div></div>
  <button ref={toggle} type="button" className="ws-navigation-toggle" aria-expanded={open} aria-controls="workspace-section-navigation" onClick={()=>setOpen(value=>!value)}><Icon name={current?.icon||'home'} size={19}/><span>{current?.label||'Overview'}</span><Icon name={open?'close':'menu'} size={19}/></button>
  <nav id="workspace-section-navigation" aria-label="School workspace sections">
   {groups.map(group=><div className="ws-navigation-group" key={group.label}><p>{group.label}</p>{group.pages.map(id=>{
    const page=workspacePages.find(item=>item.id===id)!;
    return <Link key={page.id} href={workspaceHref(page.id)} aria-label={page.label} aria-current={currentId===page.id?'page':undefined} onClick={()=>{setOpen(false);if(matchMedia('(max-width: 980px)').matches)toggle.current?.focus()}}><Icon name={page.icon} size={18}/><span>{page.label}</span>{completed.includes(page.id)&&<span className="ws-navigation-complete" aria-label="Completed"><Icon name="check" size={12}/></span>}</Link>;
   })}</div>)}
  </nav>
  <div className="ws-sidebar-footer"><Icon name="shield" size={16}/><span>Your school.<br/><strong>One connected workspace.</strong></span></div>
 </aside>;
}
