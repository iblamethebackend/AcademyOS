'use client';
import Link from 'next/link';
import {createContext,useRef,useState,type ComponentProps,type ComponentType,type ReactNode} from 'react';
import {departmentHref,departmentTemplate} from '@/lib/department-workspaces';
import type {Campus,Department} from '@/lib/model';
import {SchoolLogo} from './school-logo';
import {workspacePages,workspaceHref} from '@/lib/workspace';
import {DashIcon as Icon} from './dashboard-icons';
import {WorkspaceTabIndicator} from './workspace-tab-indicator';
import './workspace-navigation.css';

const groups=[
 {label:'Workspace',pages:['overview','operations']},
 {label:'Your school',pages:['school','campuses','academics']},
 {label:'People & teams',pages:['people','staff-activity','departments']},
 {label:'Manage',pages:['branding','launch','settings']},
];

export const WorkspaceCampusSelection=createContext({campusId:'',selectCampus:(_id:string)=>{}});

export function WorkspaceNavigation({currentId,completed,schoolName,schoolCode,campuses,schoolLogo,schoolInitials,campusId,selectCampus,departments=[],footerAction}:{currentId:string;completed:string[];schoolName:string;schoolCode:string;campuses:Campus[];schoolLogo?:Campus['logo'];schoolInitials:string;campusId:string;selectCampus:(id:string)=>void;departments?:Department[];footerAction?:ReactNode}){
 const campus=campuses.find(item=>item.id===campusId);
 return <WorkspaceSectionNavigation currentId={currentId} schoolName={campus?.name||schoolName||'Your school'} schoolDetail={campus?schoolName:(schoolCode||'School')+' workspace'} campusLogo={campus?campus.logo:schoolLogo} initials={campus?undefined:schoolInitials} showCampusHeader campusPicker={campuses.length>0?<label className="ws-sidebar-campus-picker"><span>School or campus</span><select value={campus?.id||''} onChange={event=>selectCampus(event.target.value)}><option value="">Whole school</option>{campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>:undefined} groups={[...groups.map(group=>({label:group.label,pages:group.pages.map(id=>{const page=workspacePages.find(item=>item.id===id)!;return {...page,href:workspaceHref(page.id),complete:completed.includes(page.id)}})})),...(departments.length?[{label:'Department workspaces',pages:departments.map(d=>({id:'department:'+d.id,label:d.name,icon:departmentTemplate(d).icon,href:departmentHref(d.id)}))}]:[])]} navigationId="workspace-section-navigation" navigationLabel="School workspace sections" footerAction={footerAction} footer={<>Your school.<br/><strong>One connected workspace.</strong></>}/>;
}

type NavigationItem={id:string;label:string;icon:string;href:string;complete?:boolean;count?:number};
export function WorkspaceSectionNavigation({currentId,schoolName,schoolDetail,campusLogo,schoolLogoUrl,showCampusHeader,initials,campusPicker,groups,navigationId,navigationLabel,toggleLabel,footer,footerAction,SectionLink=Link}:{currentId:string;schoolName:string;schoolDetail:string;campusLogo?:Campus['logo'];schoolLogoUrl?:string;showCampusHeader?:boolean;initials?:string;campusPicker?:ReactNode;groups:{label:string;pages:NavigationItem[]}[];navigationId:string;navigationLabel:string;toggleLabel?:string;SectionLink?:ComponentType<ComponentProps<typeof Link>>;footer:ReactNode;footerAction?:ReactNode}){
 const [open,setOpen]=useState(false);
 const [collapsedGroups,setCollapsedGroups]=useState<Record<string,boolean>>({});
 const toggle=useRef<HTMLButtonElement>(null);
 const current=groups.flatMap(group=>group.pages).find(page=>page.id===currentId);
 return <aside className="ws-sidebar" data-open={open} onKeyDown={event=>{if(event.key==='Escape'&&open){setOpen(false);toggle.current?.focus()}}}>
  <div className="ws-sidebar-school" data-campus-header={showCampusHeader}><SchoolLogo logo={campusLogo} signedUrl={schoolLogoUrl} fallback={initials||<Icon name="school" size={23}/>} className="ws-sidebar-emblem"/><div><strong>{schoolName}</strong><small>{schoolDetail}</small></div></div>
  {campusPicker}
  <button ref={toggle} type="button" className="ws-navigation-toggle" aria-label={toggleLabel} aria-expanded={open} aria-controls={navigationId} onClick={()=>setOpen(value=>!value)}><Icon key={currentId} name={current?.icon||'home'} size={19}/><span>{current?.label||'Overview'}</span><Icon name={open?'close':'menu'} size={19}/></button>
  <nav id={navigationId} aria-label={navigationLabel}>
   <WorkspaceTabIndicator currentId={currentId}/>
   {groups.map((group,index)=>{
    const groupId=navigationId+'-group-'+index;
    const expanded=!collapsedGroups[group.label];
    return <div className="ws-navigation-group" key={group.label}>
     <button type="button" className="ws-navigation-group-toggle" aria-expanded={expanded} aria-controls={groupId} onClick={()=>setCollapsedGroups(previous=>({...previous,[group.label]:!previous[group.label]}))}>
      <Icon name={expanded?'down':'chevron'} size={13}/><span>{group.label}</span>
     </button>
     <div id={groupId} className="ws-navigation-links" hidden={!expanded}>
      {group.pages.map(page=><SectionLink key={page.id} href={page.href} aria-label={page.label} aria-current={currentId===page.id?'page':undefined} onClick={()=>{setOpen(false);if(matchMedia('(max-width: 980px)').matches)toggle.current?.focus()}}>
       <Icon name={page.icon} size={18}/><span>{page.label}</span>
       {page.complete&&<span className="ws-navigation-complete" aria-label="Completed"><Icon name="check" size={12}/></span>}
       {!!page.count&&<span className="ws-navigation-badge" aria-label={page.count+' unread'}>{page.count}</span>}
      </SectionLink>)}
     </div>
    </div>;
   })}
  </nav>
  <div className="ws-sidebar-footer">{footerAction??<><Icon name="shield" size={16}/><span>{footer}</span></>}</div>
 </aside>;
}

export function SidebarProfileButton({name,initials,photoUrl,onClick}:{name:string;initials:string;photoUrl?:string;onClick:()=>void}){
 return <button type="button" className="ws-sidebar-profile" aria-label="Open your profile" aria-haspopup="dialog" onClick={onClick}>
  <span className="ws-sidebar-avatar" aria-hidden="true">{initials}{photoUrl&&<ProfilePhoto url={photoUrl}/>}</span>
  <span className="ws-sidebar-profile-label"><strong>{name}</strong><small>My profile</small></span>
  <Icon name="chevron" size={14}/>
 </button>;
}

export function ProfilePhoto({url}:{url:string}){
 return <img key={url} className="ws-profile-photo" src={url} alt="" onError={event=>{event.currentTarget.hidden=true}}/>;
}
