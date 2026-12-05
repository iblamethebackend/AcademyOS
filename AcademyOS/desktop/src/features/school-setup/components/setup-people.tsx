'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {useState} from 'react';
import '@/features/people/styles/people-directory.css';
import {DirectoryProfile,useSchoolDirectory} from '@/features/people/components/school-directory';
import {id,download,type Member} from '@/features/school-setup/lib/model';
import {reviewCSV,type ImportRow} from '@/features/school-setup/lib/imports';
import {departmentInfo} from '@/features/school-setup/lib/workspace';
import {invitationDepartment,normalizeDepartmentName} from '@/features/people/lib/invitation-department';
import {InvitationCode,WorkspaceInvite} from '@/features/people/components/workspace-invite';
import {WorkspaceClasses} from './workspace-classes';
import {WorkspaceFamilyAccess} from '@/features/family-portal/components/workspace-family-access';
import {InvitationReviews} from '@/features/people/components/invitation-reviews';
import {useSetup} from './setup-context';
import {Icon} from '@/shared/ui/icons';
import {PeopleRosterTable} from '@/features/people/components/people-roster-table';
import {WorkspaceRoleAssignment} from '@/features/people/components/workspace-role-assignment';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
export function PeopleScreen({initialView,initialRecord,initialClass}:{initialView?:string;initialRecord?:string;initialClass?:string}={}){
 const {state,update,saving,storageError,cloud,workspaceId,revision,syncCloud,notify}=useSetup();const departments=state.departments||[];const suggestions=Object.keys(departmentInfo).filter(name=>!departments.some(department=>normalizeDepartmentName(department.name)===normalizeDepartmentName(name)));const [departmentError,setDepartmentError]=useState('');const [tab,setTab]=useState<'staff'|'students'>(initialView==='students'?'students':'staff'),[query,setQuery]=useState(()=>(initialView==='students'?state.students:state.members).find(person=>person.id===initialRecord)?.name||''),[modal,setModal]=useState<'invite'|'import'|null>(null),[error,setError]=useState(''),[csv,setCSV]=useState(''),[rows,setRows]=useState<ImportRow[]|null>(null),[filter,setFilter]=useState('All');
 const [sending,setSending]=useState(false);
 const [renewedInvite,setRenewedInvite]=useState<{code:string;email:string;error?:string}|null>(null);
 const [selectedProfile,setSelectedProfile]=useState('');
 const [roleMember,setRoleMember]=useState<Member|null>(null);
 const directory=useSchoolDirectory(cloud&&tab==='staff'?state.school.slug:'');
 const activeIds=new Set(state.members.filter(member=>member.status==='Active').map(member=>member.id));
 const profiles=new Map(directory.profiles.filter(profile=>activeIds.has(profile.memberId)).map(profile=>[profile.memberId,profile]));
 const selected=profiles.get(selectedProfile);
 async function resend(member:(typeof state.members)[number]){
  if(sending||saving||storageError)return;
  if(!cloud){
   update(state=>({...state,members:state.members.map(person=>person.id===member.id?{...person,status:'Invited'}:person)}),'Invitation preview renewed. No email sent.');
   return;
  }
  setSending(true);
  setDepartmentError('');
  try{
   const response=await fetch('/api/invitations',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...member,departmentId:member.departmentId||'',workspaceId,revision}),
   });
   const result=await response.json();
   if(result.workspace)syncCloud?.(result.workspace);
   if(typeof result.inviteCode==='string'){
    setRenewedInvite({code:result.inviteCode,email:member.email,error:response.ok?undefined:result.error});
   }else if(!response.ok){
    throw new Error(result.error||'The invitation could not be sent.');
   }
   if(response.ok)notify(result.message);
  }catch(error){setDepartmentError((error as Error).message);}
  finally{setSending(false);}
 }
 const members=state.members.filter(m=>((profiles.get(m.id)?.name||m.name)+' '+m.name+' '+m.email+' '+m.role).toLowerCase().includes(query.trim().toLowerCase())&&(filter==='All'||m.status===filter));const students=state.students.filter(s=>(s.name+' '+s.admissionNo+' '+s.grade).toLowerCase().includes(query.trim().toLowerCase()));
 function assignDepartment(memberId:string,selection:string,name:string){if(saving||storageError)return;try{const assignment=invitationDepartment(departments,selection);setDepartmentError('');update(current=>({...current,departments:assignment.departments,members:current.members.map(person=>person.id===memberId?{...person,departmentId:assignment.departmentId}:person)}),'Department assignment updated for '+name+'.',false)}catch(error){setDepartmentError((error as Error).message)}}
 function openImport(){setCSV('');setRows(null);setError('');setModal('import')}
 function review(){try{setRows(reviewCSV(csv,tab,state));setError('')}catch(e){setRows(null);setError((e as Error).message)}}
 function commit(){try{const checked=reviewCSV(csv,tab,state);if(checked.some(r=>r.errors.length)){setRows(checked);setError('Resolve every row error before importing this batch.');return}update(s=>tab==='staff'?{...s,members:[...s.members,...checked.map(r=>({id:id(),name:r.name,email:r.key.toLowerCase(),role:r.detail,status:'Active' as const}))]}:{...s,students:[...s.students,...checked.map(r=>({id:id(),name:r.name,admissionNo:r.key,grade:r.detail}))]},`${checked.length} ${tab==='staff'?'staff':'student'} records imported.`);setRows(null);setCSV('');setModal(null)}catch(e){setError((e as Error).message)}}
 function template(){download(tab+'-template.csv',tab==='staff'?'name,email,role\nMeera Shah,meera@greenfield.example,Teacher\n':'name,admissionNo,grade\nDiya Rao,GF-003,Grade 3\n','text/csv')}
 const invitations=state.members.filter(member=>member.status==='Invited');
 const view=tab==='students'?'students':filter==='Invited'?'pending':'team';
 const views=[
  {id:'team',label:'Your team',count:state.members.length,icon:'people'},
  {id:'pending',label:'Pending invitations',count:invitations.length,icon:'mail'},
  {id:'students',label:'Students',count:state.students.length,icon:'book'},
 ] as const;
 const resultCount=tab==='staff'?members.length:students.length;
 const totalCount=view==='students'?state.students.length:view==='pending'?invitations.length:state.members.length;
 const filtered=!!query.trim()||(view==='team'&&filter!=='All');
 const canComplete=state.members.some(member=>member.status==='Active')&&state.students.length>0;
 function chooseView(value:typeof view){
  setTab(value==='students'?'students':'staff');
  setFilter(value==='pending'?'Invited':'All');
  setQuery('');
  setDepartmentError('');
 }
 function invite(){setError('');setModal('invite')}
 return <><section className="people-hub" aria-labelledby="people-title">
  <header className="people-header">
   <div>
    <p className="people-context"><Icon name="school" size={15}/>{state.school.name}<span aria-hidden="true">/</span>{state.academic.name}</p>
    <h1 id="people-title">People &amp; invitations</h1>
    <p className="people-subtitle">Manage your school team, invitations and student records.</p>
   </div>
   <div className="people-actions">
    <button type="button" className={'button'+(tab==='students'?' primary':'')} onClick={openImport}><Icon name="upload" size={16}/>Import CSV</button>
    {tab==='staff'&&<button type="button" className="button primary" onClick={invite}><Icon name="plus" size={17}/>Invite a teammate</button>}
   </div>
  </header>
  <div className="people-views" role="group" aria-label="Directory views">
   {views.map(item=><button key={item.id} type="button" aria-pressed={view===item.id} aria-controls="people-results" onClick={()=>chooseView(item.id)}>
    <span className="people-view-label"><Icon name={item.icon} size={18}/>{item.label}</span>
    <strong>{item.count.toLocaleString()}</strong>
   </button>)}
  </div>
  <section className="people-results" id="people-results" aria-labelledby="directory-title">
   <div className="people-tools">
    <h2 id="directory-title">{view==='students'?'Student records':view==='pending'?'Pending invitations':'Team directory'}</h2>
    <div className="people-filters">
     <GooeySearch className="people-query" type="search" aria-label="Search people" placeholder={tab==='students'?'Search name, admission no. or grade':'Search name, email or role'} value={query} onChange={e=>setQuery(e.target.value)}/>
     {tab==='staff'&&<label className="people-filter" data-input-frame><select aria-label="Filter team status" value={filter} onChange={e=>setFilter(e.target.value)}>
      {['All','Active','Invited','Revoked'].map(status=><option key={status} value={status}>{status==='All'?'All statuses':status}</option>)}
     </select><Icon name="down" size={14}/></label>}
    </div>
   </div>
   {departmentError&&<p className="people-message error" role="alert">{departmentError}</p>}
   {tab==='staff'&&directory.error&&<p className="people-message" role="status">{directory.error} <button type="button" className="text-button" onClick={directory.refresh}>Retry</button></p>}
   {resultCount>0?<PeopleRosterTable key={JSON.stringify([view,query,filter])} tab={tab} members={members} students={students} profiles={profiles}
    departments={departments} suggestions={suggestions} disabled={!!saving||storageError} sending={sending}
    onProfile={setSelectedProfile} onAssign={assignDepartment} onResend={resend} onManageRoles={cloud?setRoleMember:undefined}
    onRevoke={member=>update(s=>({...s,members:s.members.map(m=>m.id===member.id?{...m,status:'Revoked'}:m)}),'Invitation revoked for '+member.name+'.')}/>
    :<div className="people-empty">
      <span className="people-empty-icon"><Icon name={filtered?'search':view==='students'?'book':view==='pending'?'mail':'people'}/></span>
      <h3>{filtered?'No matching people':view==='students'?'No student records yet':view==='pending'?'No pending invitations':'No team members yet'}</h3>
      <p>{filtered?'Try a different search or clear your filters.':view==='students'?'Import a CSV to add your first students.':view==='pending'?'New invitations will appear here until they are accepted.':'Invite a teammate to start your school directory.'}</p>
      {filtered&&<button type="button" className="text-button" onClick={()=>chooseView(view)}>Clear filters</button>}
    </div>}
   <footer className="people-list-footer" role="status">{resultCount.toLocaleString()} of {totalCount.toLocaleString()} {view==='students'?(totalCount===1?'student':'students'):view==='pending'?(totalCount===1?'invitation':'invitations'):(totalCount===1?'team member':'team members')}</footer>
  </section>
  {view==='pending'&&cloud&&workspaceId&&<InvitationReviews workspaceId={workspaceId}/>}
  {view==='pending'&&<p className="people-invite-note"><Icon name="clock" size={16}/>{cloud?'Invitations expire after 24 hours. Resend an invitation if its verification link expires sooner.':'Invitations in this preview are saved in this browser. No email is sent.'}</p>}
  <section className="people-review" aria-labelledby="people-review-title">
   <span className="people-review-icon"><Icon name="shield" size={20}/></span>
   <div><h2 id="people-review-title">People setup</h2><p>{canComplete?'Your team and student records are ready to review.':'Add at least one active team member and one student to complete setup.'}</p></div>
   <button type="button" className="button" disabled={!canComplete||!!saving||storageError} onClick={()=>update(s=>({...s,completed:Array.from(new Set([...s.completed,'people']))}),'People and imports step completed.')}><Icon name="check" size={16}/>{state.completed.includes('people')?'Confirm people reviewed':'Complete people setup'}</button>
  </section>
 </section>
 {tab==='students'&&cloud&&workspaceId&&<WorkspaceFamilyAccess key={workspaceId} workspaceId={workspaceId} students={state.students}/>}
 {tab==='staff'&&selected&&<DirectoryProfile profile={selected} onClose={()=>setSelectedProfile('')}/>}
 {roleMember&&workspaceId&&revision!==undefined&&<WorkspaceRoleAssignment key={roleMember.id} member={roleMember} workspaceId={workspaceId} revision={revision}
  onClose={()=>setRoleMember(null)} onSaved={workspace=>{syncCloud?.(workspace);notify('Role assignments saved.');setRoleMember(null);}}/>}
 {modal==='invite'&&<WorkspaceInvite onClose={()=>setModal(null)}/> }
 {renewedInvite&&<Modal title="School invitation code" onClose={()=>setRenewedInvite(null)} className="workspace-invite-modal">
  <div className="invite-body">
   {renewedInvite.error&&<p role="alert" className="invite-error">{renewedInvite.error}</p>}
   <InvitationCode code={renewedInvite.code} email={renewedInvite.email}/>
  </div>
  <div className="invite-actions"><button className="invite-submit" type="button" onClick={()=>setRenewedInvite(null)}>Done</button></div>
 </Modal>}
 {modal==='import'&&<Modal wide title={'Bring your '+(tab==='staff'?'team':'students')+' together'} onClose={()=>setModal(null)}><div className="modal-body"><div className="between"><p className="muted">Upload or paste a CSV. Review every row before importing.</p><button className="text-button" onClick={template}><Icon name="download" size={16}/>Template</button></div><label className="file-drop"><Icon name="upload" size={25}/><strong>Choose a CSV file</strong><span>Up to 500 rows · Maximum 1 MB</span><input type="file" accept=".csv,text/csv" aria-label="Upload CSV" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>1024*1024){setError('Choose a CSV smaller than 1 MB.');return}try{setCSV(await f.text());setRows(null);setError('')}catch{setError('The file could not be read. Try pasting its contents.')}e.target.value=''}}/></label><Field label="CSV contents" hint={tab==='staff'?'Columns: name, email, role':'Columns: name, admissionNo, grade'}><textarea rows={5} value={csv} onChange={e=>{setCSV(e.target.value);setRows(null)}} placeholder={tab==='staff'?'name,email,role\nMeera Shah,meera@greenfield.example,Teacher':'name,admissionNo,grade\nDiya Rao,GF-003,Grade 3'}/></Field>{error&&<p className="error" role="alert">{error}</p>}{rows&&<><div className="between"><Badge>{rows.filter(r=>!r.errors.length).length} valid rows</Badge><Badge tone={rows.some(r=>r.errors.length)?'rose':'sage'}>{rows.filter(r=>r.errors.length).length} need attention</Badge></div><div className="table-scroll import-table"><table><thead><tr><th>ROW</th><th>NAME</th><th>{tab==='staff'?'EMAIL':'ADMISSION'}</th><th>RESULT</th></tr></thead><tbody>{rows.map(r=><tr key={r.line}><td>{r.line}</td><td>{r.name||'—'}</td><td>{r.key||'—'}</td><td>{r.errors.length?<span className="error-text">{r.errors.join(' · ')}</span>:<Badge>Ready</Badge>}</td></tr>)}</tbody></table></div></>}<div className="form-actions"><button className="button" disabled={!csv.trim()} onClick={review}>Review rows<Icon name="search" size={16}/></button><button className="button primary" disabled={!rows?.length||rows.some(r=>r.errors.length>0)} onClick={commit}>Import {rows?.length||''} records<Icon name="arrow" size={17}/></button></div></div></Modal>}
 <WorkspaceClasses initialClass={initialClass}/></>
}
