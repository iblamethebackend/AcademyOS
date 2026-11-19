'use client';
import Link from 'next/link';
import {useRef,useState,type ComponentProps,type ComponentType,type ReactNode} from 'react';
import {departmentHref,departmentTemplate} from '@/lib/department-workspaces';
import type {Department} from '@/lib/model';
import {workspacePages,workspaceHref} from '@/lib/workspace';
import {DashIcon as Icon} from './dashboard-icons';
import './workspace-navigation.css';

const groups=[
 {label:'Workspace',pages:['overview']},
 {label:'Your school',pages:['school','campuses','academics']},
 {label:'People & teams',pages:['people','staff-activity','departments']},
 {label:'Manage',pages:['branding','launch','settings']},
];

export function WorkspaceNavigation({currentId,completed,schoolName,schoolCode,departments=[]}:{currentId:string;completed:string[];schoolName:string;schoolCode:string;departments?:Department[]}){
 return <WorkspaceSectionNavigation currentId={currentId} schoolName={schoolName||'Your school'} schoolDetail={(schoolCode||'School')+' workspace'} groups={[...groups.map(group=>({label:group.label,pages:group.pages.map(id=>{const page=workspacePages.find(item=>item.id===id)!;return {...page,href:workspaceHref(page.id),complete:completed.includes(page.id)}})})),...(departments.length?[{label:'Department workspaces',pages:departments.map(d=>({id:'department:'+d.id,label:d.name,icon:departmentTemplate(d).icon,href:departmentHref(d.id)}))}]:[])]} navigationId="workspace-section-navigation" navigationLabel="School workspace sections" footer={<>Your school.<br/><strong>One connected workspace.</strong></>}/>;
}

type NavigationItem={id:string;label:string;icon:string;href:string;complete?:boolean;count?:number};
export function WorkspaceSectionNavigation({currentId,schoolName,schoolDetail,groups,navigationId,navigationLabel,toggleLabel,footer,SectionLink=Link}:{currentId:string;schoolName:string;schoolDetail:string;groups:{label:string;pages:NavigationItem[]}[];navigationId:string;navigationLabel:string;toggleLabel?:string;SectionLink?:ComponentType<ComponentProps<typeof Link>>;footer:ReactNode}){
 const [open,setOpen]=useState(false);
 const toggle=useRef<HTMLButtonElement>(null);
 const current=groups.flatMap(group=>group.pages).find(page=>page.id===currentId);
 return <aside className="ws-sidebar" data-open={open} onKeyDown={event=>{if(event.key==='Escape'&&open){setOpen(false);toggle.current?.focus()}}}>
  <div className="ws-sidebar-school"><span className="ws-sidebar-emblem"><Icon name="school" size={23}/></span><div><strong>{schoolName}</strong><small>{schoolDetail}</small></div></div>
  <button ref={toggle} type="button" className="ws-navigation-toggle" aria-label={toggleLabel} aria-expanded={open} aria-controls={navigationId} onClick={()=>setOpen(value=>!value)}><Icon name={current?.icon||'home'} size={19}/><span>{current?.label||'Overview'}</span><Icon name={open?'close':'menu'} size={19}/></button>
  <nav id={navigationId} aria-label={navigationLabel}>
   {groups.map(group=><div className="ws-navigation-group" key={group.label}><p>{group.label}</p>{group.pages.map(page=>{
    return <SectionLink key={page.id} href={page.href} aria-label={page.label} aria-current={currentId===page.id?'page':undefined} onClick={()=>{setOpen(false);if(matchMedia('(max-width: 980px)').matches)toggle.current?.focus()}}><Icon name={page.icon} size={18}/><span>{page.label}</span>{page.complete&&<span className="ws-navigation-complete" aria-label="Completed"><Icon name="check" size={12}/></span>}{!!page.count&&<span className="ws-navigation-badge" aria-label={page.count+' unread'}>{page.count}</span>}</SectionLink>;
   })}</div>)}
  </nav>
  <div className="ws-sidebar-footer"><Icon name="shield" size={16}/><span>{footer}</span></div>
 </aside>;
}
