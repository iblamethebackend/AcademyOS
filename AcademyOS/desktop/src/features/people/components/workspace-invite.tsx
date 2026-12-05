'use client';
import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {InvitePicker} from './invite-picker';
import {id,roles,type Member} from '@/features/school-setup/lib/model';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {assignInvitedTeacher,maxTeachingAssignments,type TeachingInvitation} from '@/features/people/lib/teaching-invitation';
import {departmentInfo} from '@/features/school-setup/lib/workspace';
import {invitationDepartment,normalizeDepartmentName,suggestedDepartmentPrefix} from '@/features/people/lib/invitation-department';
import {useSetup} from '@/features/school-setup/components/setup-context';
import {Modal} from '@/shared/ui/primitives';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {preparePassportPhoto} from '@/shared/lib/prepare-passport-photo';
import {uploadTaskFile} from '@/features/school-setup/lib/staff-task-files';
import './workspace-invite.css';

type TeachingDraft=Omit<TeachingInvitation,'subjects'>&{
 subjects:(TeachingInvitation['subjects'][number]&{key:string})[];
};
const emptyTeaching:TeachingDraft={campusId:'',classTeacherOf:'',subjects:[]};

export function InvitationCode({code,email}:{code:string;email:string}){
 const [copied,setCopied]=useState(false);
 return <div className="invite-code">
  <p>Share this code with <strong>{email}</strong>. They’ll need to sign in with that address.</p>
  <label htmlFor="staff-invitation-code">School invitation code</label>
  <div className="invite-code-controls">
   <input id="staff-invitation-code" value={code} readOnly onFocus={event=>event.currentTarget.select()}/>
   <button className="invite-cancel" type="button" onClick={async()=>{
    try{await navigator.clipboard.writeText(code);setCopied(true);}
    catch{document.getElementById('staff-invitation-code')?.focus();}
   }}>{copied?'Copied':'Copy code'}</button>
  </div>
  <span className="sr-only" role="status">{copied?'Invitation code copied':''}</span>
 </div>;
}
export function WorkspaceInvite({role='Teacher',departmentId='',onClose,anchor,returnFocus,dialogId}:{
 role?:string;departmentId?:string;onClose:()=>void;
 anchor?:RefObject<HTMLElement|null>;returnFocus?:RefObject<HTMLElement|null>;dialogId?:string;
}){
 const {state,update,saving,storageError,cloud,workspaceId,revision,syncCloud,notify}=useSetup();
 const departments=state.departments||[];
 const suggestions=Object.keys(departmentInfo).filter(name=>!departments.some(department=>normalizeDepartmentName(department.name)===normalizeDepartmentName(name)));
 const [draft,setDraft]=useState({name:'',email:'',role,departmentId});
 const [teaching,setTeaching]=useState<TeachingDraft>(emptyTeaching);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [code,setCode]=useState('');
 const [newMemberId]=useState(id);
 const [photo,setPhoto]=useState<File|null>(null),[photoPreview,setPhotoPreview]=useState(''),[photoError,setPhotoError]=useState('');
 const [preparingPhoto,setPreparingPhoto]=useState(false),[uploadingPhoto,setUploadingPhoto]=useState(false);
 const photoPicker=useRef<HTMLInputElement>(null),photoVersion=useRef(0);
 useEffect(()=>{if(!photo){setPhotoPreview('');return}const url=URL.createObjectURL(photo);setPhotoPreview(url);return()=>URL.revokeObjectURL(url)},[photo]);
 useEffect(()=>()=>{photoVersion.current++},[]);
 async function choosePhoto(file:File|null){
  if(!file)return;
  const version=++photoVersion.current;setPreparingPhoto(true);setPhotoError('');
  try{const portrait=await preparePassportPhoto(file);if(version===photoVersion.current)setPhoto(portrait)}
  catch(error){if(version===photoVersion.current){setPhoto(null);setPhotoError(error instanceof Error?error.message:'Choose a readable JPG or PNG photo.')}}
  finally{if(version===photoVersion.current)setPreparingPhoto(false)}
 }
 const email=draft.email.trim().toLowerCase();
 const existing=state.members.find(member=>member.email.toLowerCase()===email);
 const classes=state.classes??[];
 const classTeacherOptions=classes.filter(schoolClass=>!schoolClass.classTeacherId||schoolClass.classTeacherId===existing?.id);
 const subjects=state.academic.subjects;
 function changeTeaching(next:TeachingDraft){
  setTeaching(next);
  setError('');
 }
 async function submit(event:FormEvent){
  event.preventDefault();
  if(saving||storageError||busy||preparingPhoto||code)return;
  if(photoError){setError('Choose a valid passport photo or remove the selection.');return}
  if(!draft.name.trim()){setError('Enter your teammate’s name.');return;}
  if(existing?.status==='Active'){
   setError('This email is already in the school roster. Review its existing invitation in People & invitations.');
   return;
  }
  const scope=draft.role==='Teacher'?{
   campusId:teaching.campusId,
   classTeacherOf:teaching.classTeacherOf,
   subjects:teaching.subjects.map(({classId,subject})=>({classId,subject})),
  }:undefined;
  setBusy(true);setError('');
  try{
   const memberId=existing?.id??newMemberId;
   let portrait=existing?.photo;
   if(photo){
    setUploadingPhoto(true);
    try{portrait=await uploadTaskFile(photo,memberId,state.school.slug,!!cloud,{kind:'member',memberId})}
    finally{setUploadingPhoto(false)}
   }
   if(cloud){
    const response=await fetch('/api/invitations',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({...draft,memberId,photo:portrait,teaching:scope,workspaceId,revision}),
    });
    const result=await response.json();
    if(result.workspace)syncCloud?.(result.workspace);
    if(typeof result.inviteCode==='string')setCode(result.inviteCode);
    if(!response.ok)throw new Error(result.error||'The invitation could not be sent.');
    notify(result.message);
    if(!result.inviteCode)onClose();
    return;
   }
   const assignment=invitationDepartment(departments,draft.departmentId);
   const member:Member={
    id:memberId,name:draft.name.trim(),email,role:draft.role,photo:portrait,
    departmentId:assignment.departmentId,status:'Invited',
   };
   const assignments=assignInvitedTeacher(state,member,scope);
   update(current=>({
    ...current,...assignments,departments:assignment.departments,
    members:existing?current.members.map(person=>person.id===member.id?member:person):[...current.members,member],
   }),'Invitation prepared for '+member.name+'. No email sent.');
   onClose();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 const departmentOptions=[
  {value:'',label:'No department assigned'},
  ...departments.map(d=>({value:d.id,label:d.name,group:'School departments'})),
  ...suggestions.map(name=>({value:suggestedDepartmentPrefix+name,label:name,group:'Suggested departments',disabled:departments.length>=100})),
 ];
 return <Modal title={code?'School invitation code':'Invite a teammate'} eyebrow={state.school.name} className="workspace-invite-modal" onClose={()=>{if(!busy&&!preparingPhoto)onClose()}} closeOnBackdrop={!!anchor&&!busy&&!preparingPhoto} anchor={anchor} returnFocus={returnFocus} dialogId={dialogId} workspaceMotion={!!anchor}>
  {code?<><div className="invite-body">
   {error&&<p className="invite-error" role="alert"><Icon name="warning" size={17}/>{error}</p>}
   <InvitationCode email={draft.email.trim()} code={code}/>
  </div><div className="invite-actions"><button className="invite-submit" type="button" onClick={onClose}>Done</button></div></>
  :<form className="invite-form" onSubmit={submit} aria-busy={busy}>
   <div className="invite-body"><fieldset><legend>Contact details</legend><div className="invite-field-grid">
   <label className="invite-field"><span>Full name</span><div className="invite-control" data-input-frame><Icon name="people" size={17}/><input disabled={busy} aria-label="Teammate name" autoFocus autoComplete="name" required maxLength={70} placeholder="e.g. Priya Sharma" value={draft.name} onChange={e=>{setDraft({...draft,name:e.target.value});setError('')}}/></div></label>
   <label className="invite-field"><span>Work email</span><div className="invite-control" data-input-frame><Icon name="mail" size={17}/><input disabled={busy} aria-label="Teammate email" required type="email" autoComplete="email" maxLength={254} placeholder="name@school.com" value={draft.email} onChange={e=>{setDraft({...draft,email:e.target.value});setError('')}}/></div></label>
   </div><div className="invite-photo-field">
    <div className="invite-photo-preview">{photoPreview?<img src={photoPreview} alt="Passport photo preview"/>:<Icon name="people" size={27}/>}</div>
    <div className="invite-photo-copy"><h3>Passport-size photo <span>Optional</span></h3><p>JPG or PNG, up to 5 MB. Cropped to passport proportions.</p>
     <input ref={photoPicker} hidden type="file" accept=".jpg,.jpeg,.png" aria-label="Choose teammate passport photo" disabled={busy||preparingPhoto} onChange={event=>{void choosePhoto(event.target.files?.[0]||null);event.target.value=''}}/>
     <div className="invite-photo-actions"><button type="button" className="invite-cancel" disabled={busy||preparingPhoto} onClick={()=>photoPicker.current?.click()}><Icon name="upload" size={15}/>{preparingPhoto?'Preparing photo...':photo?'Change photo':'Upload photo'}</button>
      {(photo||photoError)&&<button type="button" className="invite-photo-remove" disabled={busy||preparingPhoto} onClick={()=>{photoVersion.current++;setPhoto(null);setPhotoError('');setError('')}}>Remove</button>}
     </div>{photoError&&<p className="invite-photo-error" role="alert">{photoError}</p>}
    </div>
   </div></fieldset>
   <fieldset><legend>School access</legend><div className="invite-field-grid">
   <InvitePicker label="Workspace role" listLabel="Workspace roles" options={roles.map(role=>({value:role,label:role}))} value={draft.role} disabled={busy} onChange={role=>{
    setDraft({...draft,role});
    if(role!=='Teacher')setTeaching(emptyTeaching);
    setError('');
   }}/>
   <InvitePicker label="Department" listLabel="Departments" optional options={departmentOptions}
    value={draft.departmentId} disabled={busy||!!saving||storageError} onChange={departmentId=>{setDraft({...draft,departmentId});setError('')}}/>
   </div>
   {draft.role==='Director'&&<p className="invite-department-note">Directors can view teachers and their assigned work across the school.</p>}
   {draft.departmentId.startsWith(suggestedDepartmentPrefix)&&<p className="invite-department-note">This department will be added to your school with the invitation.</p>}
   </fieldset>
   {draft.role==='Teacher'&&<details className="invite-teaching">
    <summary>Teaching assignments <span>Optional</span></summary>
    <div className="invite-teaching-fields">
     <div className="invite-field-grid">
      <label className="invite-field">
       <span>Campus</span>
       <select disabled={busy} value={teaching.campusId} onChange={event=>changeTeaching({...teaching,campusId:event.target.value})}>
        <option value="">No campus selected</option>
        {state.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
       </select>
      </label>
      <label className="invite-field">
       <span>Class teacher of</span>
       <select disabled={busy||!classTeacherOptions.length} value={teaching.classTeacherOf} onChange={event=>changeTeaching({...teaching,classTeacherOf:event.target.value})}>
        <option value="">{classTeacherOptions.length?'No class selected':'No available classes'}</option>
        {classTeacherOptions.map(schoolClass=><option key={schoolClass.id} value={schoolClass.id}>{schoolClassName(schoolClass)}</option>)}
       </select>
      </label>
     </div>
     {teaching.subjects.map((assignment,index)=><div key={assignment.key} className="invite-teaching-row">
      <label className="invite-field">
       <span>Class</span>
       <select aria-label={`Class for assignment ${index+1}`} disabled={busy} value={assignment.classId} onChange={event=>{
        const classId=event.target.value;
        changeTeaching({...teaching,subjects:teaching.subjects.map(item=>item.key===assignment.key?{...item,classId}:item)});
       }}>
        <option value="">Choose a class</option>
        {classes.map(schoolClass=><option key={schoolClass.id} value={schoolClass.id}>{schoolClassName(schoolClass)}</option>)}
       </select>
      </label>
      <label className="invite-field">
       <span>Subject</span>
       <select aria-label={`Subject for assignment ${index+1}`} disabled={busy} value={assignment.subject} onChange={event=>{
        const subject=event.target.value;
        changeTeaching({...teaching,subjects:teaching.subjects.map(item=>item.key===assignment.key?{...item,subject}:item)});
       }}>
        <option value="">Choose a subject</option>
        {subjects.map(subject=><option key={subject} value={subject}>{subject}</option>)}
       </select>
      </label>
      <button className="invite-cancel invite-remove-assignment" type="button" aria-label={`Remove assignment ${index+1}`} disabled={busy} onClick={()=>changeTeaching({...teaching,subjects:teaching.subjects.filter(item=>item.key!==assignment.key)})}><Icon name="close" size={16}/></button>
     </div>)}
     {classes.length>0&&subjects.length>0
      ?<button className="invite-cancel invite-add-assignment" type="button" disabled={busy||teaching.subjects.length>=maxTeachingAssignments} onClick={()=>changeTeaching({...teaching,subjects:[...teaching.subjects,{key:id(),classId:'',subject:''}]})}><Icon name="plus" size={16}/>Add class and subject</button>
      :<p className="invite-department-note">Set up classes and subjects to assign subject teaching.</p>}
    </div>
   </details>}
   {error&&<p className="invite-error" role="alert"><Icon name="warning" size={17}/>{error}</p>}
   <p className="invite-preview-note"><Icon name="mail" size={16}/>{cloud?'Your teammate will receive an email to verify their address and set a password.':'Preview mode saves the invitation in this browser. No email is sent.'}</p>
   </div>
   <div className="invite-actions"><button className="invite-cancel" type="button" disabled={busy||preparingPhoto} onClick={onClose}>Cancel</button><button className="invite-submit" type="submit" disabled={busy||preparingPhoto||!!saving||storageError}>{uploadingPhoto?'Uploading photo...':busy?'Sending invitation...':cloud?'Send invitation':'Prepare invitation'}<Icon name="arrow" size={16}/></button></div>
  </form>}
 </Modal>
}
