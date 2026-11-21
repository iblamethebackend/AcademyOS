'use client';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Brand} from './brand';
import {DashIcon as Icon} from './dashboard-icons';
import {useSetup} from './setup-context';
import {useActivityUnread} from './use-activity-unread';
import {OwnerHomeContext} from './role-dashboard/owner-access-home';
import {Modal} from './ui';

import {departmentHref,departmentTemplate} from '@/lib/department-workspaces';
import {workspacePages,workspaceHref} from '@/lib/workspace';
import {SidebarProfileButton,WorkspaceCampusSelection,WorkspaceNavigation} from './workspace-navigation';
const WorkspaceInvite=dynamic(()=>import('./workspace-invite').then(module=>module.WorkspaceInvite));
const WorkspaceActivityPopup=dynamic(()=>import('./workspace-activity-popup').then(module=>module.WorkspaceActivityPopup));
const WorkspaceProfile=dynamic(()=>import('./workspace-profile').then(module=>module.WorkspaceProfile));
export function WorkspaceShell({children,ownerAccount}:{children:ReactNode;ownerAccount?:{email:string;emailConfirmed:boolean}}){
 const {state,ready,toast,storageError,cloud,saving}=useSetup(),path=usePathname();const [panel,setPanel]=useState(''),[query,setQuery]=useState('');const scroll=useRef<HTMLDivElement>(null),activityButton=useRef<HTMLButtonElement>(null);const current=workspacePages.find(p=>workspaceHref(p.id)===path||(p.id!=='overview'&&path.startsWith(workspaceHref(p.id)+'/')))||workspacePages[0];const owner=ownerAccount?state.members.find(m=>m.email.toLowerCase()===ownerAccount.email.toLowerCase()):state.members.find(m=>m.role==='School leader'),name=owner?.name||ownerAccount?.email||'School owner',initials=name.split(/\s+/).map(n=>n[0]).slice(0,2).join('');
 const [campusSelection,setCampusSelection]=useState({school:state.school.slug,id:''});
 const campusId=campusSelection.school===state.school.slug&&state.campuses.some(campus=>campus.id===campusSelection.id)?campusSelection.id:'';
 const selectCampus=(id:string)=>setCampusSelection({school:state.school.slug,id});
 const unreadActivity=useActivityUnread(state.school.slug+':'+(owner?.email||''),state.activity,panel==='activity');
 useEffect(()=>{scroll.current?.scrollTo(0,0);setPanel('');},[path]);
 useEffect(()=>{const listener=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();setQuery('');setPanel('search')}};window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener)},[]);
 const onHome=path==='/workspace'||path==='/workspace/overview';
 const openSearch=()=>{setQuery('');setPanel('search')};
 return <WorkspaceCampusSelection.Provider value={{campusId,selectCampus}}><div className={onHome?'owner-access-workspace':'school-workspace'}>{onHome?<OwnerHomeContext.Provider value={{
  name,emailConfirmed:ownerAccount?.emailConfirmed??null,openSearch,openProfile:()=>setPanel('profile'),
  openWorkspaces:()=>setPanel('workspaces'),openVerification:()=>setPanel('verification'),openHelp:()=>setPanel('help'),
  openActivity:()=>setPanel(p=>p==='activity'?'':'activity'),activityButton,activityOpen:panel==='activity',
 }}>
  {storageError&&<p className="ws-storage-warning" role="alert">Your changes could not be saved.</p>}
  {ready?children:<div className="loading" role="status">Preparing your school workspace…</div>}
 </OwnerHomeContext.Provider>:<><svg className="ws-background" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H400C190 210 95 80 0 390Z" fill="#a7c7b0" opacity=".28"/><path d="M0 155C230 180 160 30 400 0M0 390C95 80 190 210 400 0" fill="none" stroke="white"/><path d="M0 820c480 220 720-190 1100-50s360-80 500-190v420H0Z" fill="#a7c7b0" opacity=".26"/><path d="M0 820c480 220 720-190 1100-50s360-80 500-190" fill="none" stroke="white"/></svg><a className="skip-link" href="#workspace-main">Skip to school workspace</a><header className="ws-header"><Brand/><nav className="ws-primary" aria-label="Main workspace navigation"><Link href="/workspace" aria-current="page"><Icon name="school" size={17}/>School workspace</Link></nav><div className="ws-header-tools"><button className="ws-search" aria-label="Search school workspace" onClick={()=>{setQuery('');setPanel('search')}}><Icon name="search" size={17}/><span>Find something…</span><kbd>⌘ K</kbd></button><button ref={activityButton} className="ws-icon-button ws-activity-trigger" aria-label="Workspace activity" aria-haspopup="dialog" aria-expanded={panel==='activity'} aria-controls={panel==='activity'?'workspace-activity-popup':undefined} onClick={()=>setPanel(current=>current==='activity'?'':'activity')}><Icon name="bell" size={21}/>{unreadActivity&&<i aria-hidden="true"/>}</button><button className="ws-owner" onClick={()=>setPanel('profile')} aria-label="Open owner profile"><span>{initials}</span><div><strong>{name}</strong><small>School owner</small></div><Icon name="down" size={13}/></button></div></header>
 <div className="ws-body"><WorkspaceNavigation currentId={current.id==='departments'&&path.split('/')[3]?'department:'+decodeURIComponent(path.split('/')[3]):current.id} departments={state.departments} completed={state.completed} schoolName={state.school.name} schoolCode={state.school.slug} campuses={state.campuses} campusId={campusId} selectCampus={selectCampus} schoolLogo={state.brand.logo} schoolInitials={state.brand.initials} footerAction={<SidebarProfileButton name={name} initials={initials} onClick={()=>setPanel('profile')}/>}/><section className="ws-main-area"><div className="ws-context-bar"><div><span>School workspace</span><Icon name="chevron" size={12}/><strong>{current.label}</strong>{current.id==='departments'&&path.split('/')[3]&&<><Icon name="chevron" size={12}/><strong>{state.departments?.find(d=>encodeURIComponent(d.id)===path.split('/')[3])?.name||'Department'}</strong></>}</div><span className="ws-save-state" data-saving={saving}><i/>{storageError?'Changes not saved':saving?'Saving...':cloud?'Saved to school workspace':'Saved in this browser'}</span></div>{storageError&&<p className="ws-storage-warning" role="alert">Some changes could not be saved. Keep this page open and check the connection message.</p>}<div className="ws-page-scroll" ref={scroll} data-smooth-scroll><div className="ws-scroll-content"><main id="workspace-main" tabIndex={-1} className="ws-page-content"><div key={path} className="ws-route-content">{ready?children:<div className="loading" role="status">Preparing your school workspace…</div>}</div></main><footer className="ws-footer"><span>AcademyOS · School workspace</span><span>{cloud?'Your school workspace':'Local preview \u00b7 Fictional data'}</span></footer></div></div></section></div></>}<div className={'toast ws-toast '+(toast?'show':'')} role="status" aria-live="polite">{toast&&<><Icon name="check" size={17}/>{toast}</>}</div>
 {panel==='workspaces'&&<Modal title="Switch workspace" eyebrow={state.school.name} onClose={()=>setPanel('')}><nav className="rd-dialog" aria-label="School workspaces">
  <Link className="button" href="/workspace/operations">School administration</Link>
  {(state.departments||[]).map(d=><Link className="button" key={d.id} href={departmentHref(d.id)}>{d.name}</Link>)}
 </nav></Modal>}
 {panel==='verification'&&<Modal title="Review verification" eyebrow={state.school.name} onClose={()=>setPanel('')}><div className="modal-body">
  <h3>Owner email</h3><p>{ownerAccount ? (ownerAccount.emailConfirmed?'Verified':'Pending verification')+' · '+ownerAccount.email : 'Email verification is available for connected school accounts.'}</p>
  <h3>School verification</h3><p>Contact review required.</p><Link className="button" href="/workspace/school">Review school contact</Link>
 </div></Modal>}
 {panel==='activity'&&<WorkspaceActivityPopup activity={state.activity} anchor={activityButton} onClose={()=>setPanel('')}/>}
 {panel==='invite'&&<WorkspaceInvite onClose={()=>setPanel('')}/>}
 {['profile','search','help'].includes(panel)&&<Modal className={panel==='profile'?'workspace-profile-dialog':panel==='search'?'workspace-search-dialog':''} eyebrow={panel==='profile'?'SCHOOL WORKSPACE':undefined} title={{profile:'Your account',search:'Find your next step',activity:'A little progress, every day',help:'A thoughtful start'}[panel]||''} onClose={()=>setPanel('')}>
 {panel==='profile'&&<WorkspaceProfile name={name} email={ownerAccount?.email||owner?.email} school={state.school.name} onClose={()=>setPanel('')}/>}
 {panel==='search'&&<><label className="search-input"><Icon name="search" size={17}/><input autoFocus aria-label="Search workspace pages" placeholder="School profile, campuses, people…" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="search-results">{workspacePages.filter(p=>(p.id+' '+p.label+' '+p.description).toLowerCase().includes(query.toLowerCase())).map(p=><Link key={p.id} href={workspaceHref(p.id)} onClick={()=>setPanel('')}><Icon name={p.icon}/><span>{p.label}<small>{p.description}</small></span><Icon name="arrow" size={15}/></Link>)}{!workspacePages.some(p=>(p.id+' '+p.label+' '+p.description).toLowerCase().includes(query.toLowerCase()))&&!(state.departments||[]).some(d=>(d.name+' '+d.description).toLowerCase().includes(query.toLowerCase()))&&<p className="ws-search-empty">No matching pages. Try “campuses” or “people”.</p>}{(state.departments||[]).filter(d=>(d.name+' '+d.description).toLowerCase().includes(query.toLowerCase())).map(d=><Link key={'dept:'+d.id} href={departmentHref(d.id)} onClick={()=>setPanel('')}><Icon name={departmentTemplate(d).icon} size={20}/><div><strong>{d.name}</strong><small>Department workspace</small></div><Icon name="arrow" size={16}/></Link>)}</div></>}

 {panel==='help'&&<div className="modal-body"><p>Complete your school profile, academic foundations, people review and branding. Your overview tracks each saved step.</p><ol className="guide-list"><li>Review your school details and campuses.</li><li>Set the academic year, subjects and grades.</li><li>Invite your team and bring in student records.</li><li>Preview your school’s branding and launch checks.</li></ol><div className="info-note"><Icon name="shield" size={19}/><p>{cloud?'Your actions apply to your school workspace. Review the campus and role before sending an invitation.':'This local workspace uses preview data. Invitations are simulated.'}</p></div><button className="button primary" onClick={()=>setPanel('invite')}>Invite your first teammate<Icon name="arrow" size={16}/></button></div>}
 </Modal>}</div></WorkspaceCampusSelection.Provider>
}
