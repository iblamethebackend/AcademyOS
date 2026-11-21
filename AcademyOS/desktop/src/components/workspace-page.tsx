'use client';
import {OwnerAccessHome} from './role-dashboard/owner-access-home';
import {WorkspaceSummary} from './role-dashboard/workspace-summary';
import dynamic from 'next/dynamic';
import {StaffActivityOverview} from './staff-activity-overview';
import Link from 'next/link';
import {useContext,useState} from 'react';
import {WorkspaceCampusSelection} from './workspace-navigation';
import {useSetup} from './setup-context';
import {DashIcon as Icon} from './dashboard-icons';
import {workspacePages,workspaceHref} from '@/lib/workspace';
import {setupSteps} from '@/lib/model';
import {Badge} from './ui';
const WorkspaceInvite=dynamic(()=>import('./workspace-invite').then(module=>module.WorkspaceInvite));

function SectionLoading(){return <div className="ws-section-loading" role="status"><span aria-hidden="true"/>Opening this section...</div>}
const SchoolScreen=dynamic(()=>import('./setup-forms').then(module=>module.SchoolScreen),{loading:SectionLoading});
const AcademicsScreen=dynamic(()=>import('./setup-forms').then(module=>module.AcademicsScreen),{loading:SectionLoading});
const BrandingScreen=dynamic(()=>import('./setup-forms').then(module=>module.BrandingScreen),{loading:SectionLoading});
const PeopleScreen=dynamic(()=>import('./setup-people').then(module=>module.PeopleScreen),{loading:SectionLoading});
const LaunchScreen=dynamic(()=>import('./setup-launch').then(module=>module.LaunchScreen),{loading:SectionLoading});
const LifecycleScreen=dynamic(()=>import('./setup-launch').then(module=>module.LifecycleScreen),{loading:SectionLoading});
const WorkspaceDepartments=dynamic(()=>import('./workspace-departments').then(module=>module.WorkspaceDepartments),{loading:SectionLoading});
const WorkspaceCampuses=dynamic(()=>import('./workspace-campuses').then(module=>module.WorkspaceCampuses),{loading:SectionLoading});
const WorkspaceStaffActivity=dynamic(()=>import('./workspace-staff-activity').then(module=>module.WorkspaceStaffActivity),{loading:SectionLoading});

export function WorkspacePage({section}:{section:string}){const {state}=useSetup();const meta=workspacePages.find(p=>p.id===section)!;if(section==='overview')return <OwnerAccessHome/>;return <>{section!=='operations'&&<div className="ws-page-heading"><div><span className="ws-eyebrow">YOUR SCHOOL · {meta.label.toUpperCase()}</span><h1>{meta.title}</h1><p>{meta.description}</p></div><span className="ws-year"><Icon name="book" size={15}/>{state.academic.name}</span></div>}{section==='operations'?<WorkspaceOverview/>:section==='school'?<SchoolScreen/>:section==='campuses'?<WorkspaceCampuses/>:section==='academics'?<AcademicsScreen/>:section==='people'?<PeopleScreen/>:section==='staff-activity'?<WorkspaceStaffActivity/>:section==='departments'?<WorkspaceDepartments/>:section==='branding'?<BrandingScreen/>:section==='launch'?<LaunchScreen basePath="/workspace"/>:<LifecycleScreen/>}</>}
function WorkspaceOverview(){
 const {state}=useSetup();const [invite,setInvite]=useState(false);const {campusId,selectCampus}=useContext(WorkspaceCampusSelection);const campus=state.campuses.find(c=>c.id===campusId)||state.campuses[0];const complete=setupSteps.filter(s=>state.completed.includes(s.id)).length;const next=setupSteps.find(s=>!state.completed.includes(s.id));const active=state.members.filter(m=>m.status==='Active').length,pending=state.members.filter(m=>m.status==='Invited').length;const departments=state.departments||[];
 return <><WorkspaceSummary context={state.school.name+' · '+state.academic.name} title="Your institution, in good order." description="Configuration, access and governance. Keep the foundations healthy." action={<button onClick={()=>setInvite(true)}>Invite staff</button>} stats={[
   {label:'Configuration readiness',value:complete+' of '+setupSteps.length,note:'School setup checklist'},
   {label:'Active campuses',value:state.campuses.length,note:departments.length+' school departments'},
   {label:'Pending invitations',value:pending,note:active+' active team members'},
 ]}/>
 <section className="ws-panel"><div className="ws-section-heading"><div><h2>Finish the foundations</h2><p>{state.students.length} student records · {state.checks.length} launch previews reviewed</p></div><Link href={workspaceHref(next?.id||'launch')}>{next?'Continue school setup':'Review launch checklist'} ↗</Link></div></section>
 <StaffActivityOverview/><div className="ws-overview-bottom"><section className="ws-panel ws-foundations"><div className="ws-section-heading"><div><h2>Make the everyday easier.</h2><p>Your school’s essentials, one thoughtful step at a time.</p></div><span>{complete}/4 complete</span></div><div className="ws-foundation-list">{setupSteps.map((s,i)=><Link href={workspaceHref(s.id)} key={s.id}><span className={'ws-foundation-icon tone-'+i}><Icon name={s.icon} size={20}/></span><div><h3>{s.label}</h3><p>{['Identity, contact details and school locations','The year ahead, grades and learning areas','Staff invitations and your student roster','Colours, documents and portal preferences'][i]}</p></div><Badge tone={state.completed.includes(s.id)?'sage':'neutral'}>{state.completed.includes(s.id)?'Complete':'To do'}</Badge><Icon name={state.completed.includes(s.id)?'check':'arrow'} size={16}/></Link>)}</div></section><aside className="ws-overview-right"><section className="ws-panel ws-campus-preview"><div className="ws-section-heading"><h2>School location</h2><Icon name="building" size={21}/></div><label className="ws-campus-select"><span className="sr-only">Preview a campus</span><select aria-label="Preview a campus" value={campus?.id||''} onChange={e=>selectCampus(e.target.value)}>{state.campuses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><Icon name="down" size={13}/></label><div className="ws-campus-location"><span><Icon name="school" size={24}/></span><div><strong>{campus?.city||'Your campus city'}</strong><small>{state.school.board} · {campus?.code}</small></div></div><Link className="text-button" href="/workspace/campuses">Manage your campuses<Icon name="arrow" size={14}/></Link></section><section className="ws-panel ws-recent-activity"><div className="ws-section-heading"><h2>A little progress.</h2><Icon name="clock" size={19}/></div>{state.activity.slice(0,3).map((a,i)=><div className="ws-activity-item" key={a.id}><i/><div><p>{a.text}</p><small>{i===0?'Latest update':'School activity'}</small></div></div>)}</section></aside></div>{invite&&<WorkspaceInvite onClose={()=>setInvite(false)}/>}</>
}
