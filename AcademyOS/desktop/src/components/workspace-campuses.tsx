'use client';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {useSetup} from './setup-context';
import {DashIcon as Icon} from './dashboard-icons';
import {Badge,Empty,Field,Modal} from './ui';
import {id,type Campus} from '@/lib/model';
import {saveCampusWithInCharge,removeCampus,validCampusPhoto} from '@/lib/campuses';
import {readSchoolFile,uploadTaskFile} from '@/lib/staff-task-files';
import './workspace-campuses.css';
import './campus-editor.css';

function CampusPhoto({photo,name}:{photo?:Campus['photo'];name:string}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,objectUrl='';setUrl('');setFailed(false);if(photo)void readSchoolFile(photo).then(blob=>{if(!active)return;objectUrl=URL.createObjectURL(new Blob([blob],{type:photo.name.toLowerCase().endsWith('.png')?'image/png':'image/jpeg'}));setUrl(objectUrl)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[photo]);
 return url&&!failed?<img src={url} alt={name} className="campus-photo" onError={()=>setFailed(true)}/>:<><div className="ws-campus-building"><Icon name="school" size={50}/></div>{failed&&<small className="campus-photo-error">Photo unavailable</small>}</>;
}

export function CampusCard({campus,onManage}:{campus:Campus;onManage:()=>void}){
 const {state}=useSetup(),inCharge=state.members.find(member=>member.id===campus.inChargeId);
 return <article className="ws-panel ws-campus-card campus-details-card"><div className="ws-campus-card-art"><CampusPhoto photo={campus.photo} name={campus.name}/><span>{campus.id===state.campuses[0]?.id?'PRIMARY CAMPUS':'SCHOOL CAMPUS'}</span></div><div className="ws-campus-card-copy"><div className="between"><h2>{campus.name}</h2><Badge>{campus.code}</Badge></div><p><Icon name="globe" size={15}/>{campus.city}</p><p className="campus-address">{campus.address?.trim()||'Campus address not added yet.'}</p><div className="campus-charge"><span className="campus-charge-icon"><Icon name="people" size={18}/></span><div><small>Campus in-charge</small><strong>{inCharge?.name||'Not assigned'}</strong>{inCharge&&<small>{inCharge.role}</small>}</div></div><div className="campus-roster-counts"><span><strong>{campus.staffIds?.length||0}</strong> staff mapped</span><span><strong>{campus.studentIds?.length||0}</strong> students mapped</span></div><button type="button" className="button" onClick={onManage} aria-label={'Edit '+campus.name}>Manage campus<Icon name="arrow" size={16}/></button></div></article>;
}

export function WorkspaceCampuses(){
 const {state,saving,storageError}=useSetup();
 const [query,setQuery]=useState(''),[draft,setDraft]=useState<Campus|null>(null);
 const filtered=state.campuses.filter(campus=>(campus.name+' '+campus.city+' '+campus.code+' '+(campus.address||'')+' '+(state.members.find(member=>member.id===campus.inChargeId)?.name||'')).toLowerCase().includes(query.toLowerCase()));
 function add(){setDraft({id:id(),name:'',city:'',code:'',address:'',staffIds:[],studentIds:[]})}
 return <><div className="ws-page-tools"><label className="search-input"><Icon name="search" size={17}/><input aria-label="Search campuses" placeholder="Find a campus, address or in-charge" value={query} onChange={event=>setQuery(event.target.value)}/></label><div><span>{state.campuses.length} school locations</span><button type="button" className="button primary" disabled={!!saving||storageError} onClick={add}><Icon name="plus" size={17}/>Add campus</button></div></div><div className="ws-campus-grid">{filtered.map(campus=><CampusCard key={campus.id} campus={campus} onManage={()=>setDraft(campus)}/>)}<button type="button" className="ws-add-campus-card" disabled={!!saving||storageError} onClick={add}><span><Icon name="plus" size={29}/></span><h3>Room for another beginning.</h3><p>Add your next school location.</p></button></div>{!filtered.length&&<Empty title="No matching campuses" body="Try another name, city, address or in-charge."/>}{draft&&<CampusEditor campus={draft} onClose={()=>setDraft(null)}/>}</>;
}

export function CampusEditor({campus,onClose}:{campus:Campus;onClose:()=>void}){
 const {state,update,saving,storageError,cloud}=useSetup();
 const [draft,setDraft]=useState<Campus>(()=>({...campus,address:campus.address||'',inChargeId:campus.inChargeId||'',staffIds:[...(campus.staffIds||[])],studentIds:[...(campus.studentIds||[])]}));
 const [addingInCharge,setAddingInCharge]=useState(false),[newInCharge,setNewInCharge]=useState(()=>({id:id(),name:'',email:''}));
 const [photoError,setPhotoError]=useState('');const fileInput=useRef<HTMLInputElement>(null),removeConfirmation=useRef<HTMLDivElement>(null),photoHint=useId(),photoErrorId=useId();
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[staffQuery,setStaffQuery]=useState(''),[studentQuery,setStudentQuery]=useState(''),[confirmRemove,setConfirmRemove]=useState(false);
 const existing=state.campuses.some(item=>item.id===campus.id),primary=state.campuses[0]?.id===campus.id,blocked=busy||!!saving||storageError;
 const staff=state.members.filter(member=>(member.status!=='Revoked'||draft.staffIds?.includes(member.id))&&(member.name+' '+member.email+' '+member.role).toLowerCase().includes(staffQuery.toLowerCase()));
 const students=state.students.filter(student=>(student.name+' '+student.admissionNo+' '+student.grade).toLowerCase().includes(studentQuery.toLowerCase()));
 useEffect(()=>{if(!file){setPreview('');return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>{if(confirmRemove)removeConfirmation.current?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})},[confirmRemove]);
 function toggle(kind:'staffIds'|'studentIds',personId:string){setDraft(current=>({...current,[kind]:current[kind]?.includes(personId)?current[kind]!.filter(key=>key!==personId):[...(current[kind]||[]),personId]}))}
 function charge(personId:string){setDraft(current=>({...current,inChargeId:personId,staffIds:personId?Array.from(new Set([...(current.staffIds||[]),personId])):current.staffIds}))}
 async function submit(event:FormEvent){
  event.preventDefault();if(blocked)return;
  try{saveCampusWithInCharge(state,draft,addingInCharge?newInCharge:undefined)}catch(error){setError((error as Error).message);return}
  if(file&&!validCampusPhoto(file)){setError('Choose a JPG or PNG campus photo, up to 5 MB.');return}
  setBusy(true);setError('');
  try{
   if(file){const image=new window.Image();const url=URL.createObjectURL(file);try{image.src=url;await image.decode()}catch{throw new Error('This file could not be read as a photo. Choose a valid JPG or PNG image.')}finally{URL.revokeObjectURL(url)}}
   const photo=file?await uploadTaskFile(file,draft.id,state.school.slug,!!cloud):draft.photo;
   const value={...draft,...(photo?{photo}:{})};
   update(current=>saveCampusWithInCharge(current,value,addingInCharge?newInCharge:undefined),'Campus saved: '+draft.name.trim()+'.');onClose();
  }catch(error){setError((error as Error).message)}finally{setBusy(false)}
 }
 function remove(){if(blocked)return;try{const next=removeCampus(state,draft.id);update(current=>({...current,campuses:next.campuses}),'Campus removed: '+draft.name+'.');onClose()}catch(error){setError((error as Error).message)}}

 function choosePhoto(next:File|null){
  if(!next)return;
  if(!validCampusPhoto(next)){setPhotoError('Choose a JPG or PNG image, up to 5 MB.');if(fileInput.current)fileInput.current.value='';return}
  setFile(next);setPhotoError('');setError('');
 }
 function clearPhoto(){setFile(null);setPhotoError('');if(fileInput.current)fileInput.current.value=''}
 return <Modal wide className="campus-editor" eyebrow="YOUR SCHOOL / CAMPUS SETTINGS" title={existing?'Manage campus':'Add a campus'} onClose={()=>{if(!busy)onClose()}}>
  <form className="campus-editor-form" onSubmit={submit} aria-busy={busy}>
   <div className="campus-editor-content">
    <div className="campus-editor-summary"><span className="campus-summary-icon"><Icon name="school" size={23}/></span><div><h3>{draft.name.trim()||'Your new campus'}</h3><p>{existing?'Keep this location and its people up to date.':'A new home for your school community.'}</p></div><Badge tone={primary?'sage':'neutral'}>{primary?'Primary campus':existing?'School campus':'New campus'}</Badge></div>
    <section className="campus-editor-section" aria-label="Campus details">
     <div className="campus-section-heading"><span><Icon name="school" size={17}/></span><div><h3>Campus details</h3><p>The essentials for this school location.</p></div></div>
     <div className="campus-editor-basics">
      <Field label="Campus name"><input required autoFocus maxLength={60} placeholder="e.g. Main campus" value={draft.name} disabled={blocked} onChange={event=>setDraft({...draft,name:event.target.value})}/></Field>
      <Field label="Campus code"><input required pattern="[A-Za-z0-9\-]{2,12}" maxLength={12} placeholder="e.g. MAIN" value={draft.code} disabled={blocked} onChange={event=>setDraft({...draft,code:event.target.value.toUpperCase()})}/></Field>
      <Field label="Campus city"><input required maxLength={60} placeholder="e.g. Bengaluru" value={draft.city} disabled={blocked} onChange={event=>setDraft({...draft,city:event.target.value})}/></Field>
      <div className="campus-charge-editor"><Field label="Campus in-charge"><select value={addingInCharge?'__new_in_charge__':draft.inChargeId} disabled={blocked} onChange={event=>{setError('');if(event.target.value==='__new_in_charge__'){setAddingInCharge(true);return}setAddingInCharge(false);charge(event.target.value)}}><option value="">Not assigned</option>{state.members.filter(member=>member.status==='Active'||member.id===draft.inChargeId).map(member=><option key={member.id} value={member.id}>{member.name} / {member.role}</option>)}<option value="__new_in_charge__">+ Add new campus in-charge</option></select></Field><button type="button" className="text-button" disabled={blocked} onClick={()=>{setAddingInCharge(!addingInCharge);setError('')}}><Icon name={addingInCharge?'people':'addperson'} size={14}/>{addingInCharge?'Choose existing staff':'Add new in-charge'}</button></div>
      {addingInCharge&&<section className="campus-new-charge campus-editor-full" aria-label="New campus in-charge"><h3><Icon name="addperson" size={16}/>New campus in-charge</h3><div className="campus-editor-basics"><Field label="In-charge full name"><input required minLength={2} maxLength={70} autoComplete="name" value={newInCharge.name} disabled={blocked} onChange={event=>{setNewInCharge({...newInCharge,name:event.target.value});setError('')}} placeholder="e.g. Priya Sharma"/></Field><Field label="In-charge email"><input required type="email" maxLength={254} autoComplete="email" value={newInCharge.email} disabled={blocked} onChange={event=>{setNewInCharge({...newInCharge,email:event.target.value});setError('')}} placeholder="name@school.com"/></Field></div><p>This person will join your school team and lead this campus. No account or invitation is created.</p></section>}
      <div className="campus-editor-full"><Field label="Campus address"><textarea required minLength={5} maxLength={500} rows={2} autoComplete="street-address" value={draft.address} disabled={blocked} onChange={event=>setDraft({...draft,address:event.target.value})} placeholder="Street, area, state / region, postal code and country"/></Field></div>
     </div>
    </section>
    <section className="campus-editor-section campus-editor-photo-section" aria-label="Campus photo">
     <div className="campus-photo-preview">{preview?<img src={preview} alt="Selected campus photo"/>:<CampusPhoto photo={draft.photo} name={draft.name||'Your school'}/>}</div>
     <div className="campus-photo-copy"><h3>Campus photo</h3><p>A familiar view to help everyone recognise this location.</p><div className="campus-photo-controls"><label className={'campus-photo-choose'+(blocked?' is-disabled':'')}><input ref={fileInput} type="file" accept=".jpg,.jpeg,.png" aria-label={draft.photo?'Replace campus photo':'Upload campus photo'} aria-invalid={!!photoError} aria-describedby={photoError?photoErrorId:photoHint} disabled={blocked} onChange={event=>choosePhoto(event.target.files?.[0]||null)}/><Icon name="upload" size={15}/><span>{file||draft.photo?'Change photo':'Choose photo'}</span></label>{file&&<button type="button" className="text-button campus-photo-reset" aria-label="Clear selected photo" disabled={blocked} onClick={clearPhoto}>Undo</button>}</div><small id={photoHint} className="campus-photo-hint">JPG or PNG / Up to 5 MB</small>{(file||draft.photo)&&<span className="campus-photo-filename" role="status">{file?.name||draft.photo?.name}</span>}{photoError&&<p id={photoErrorId} className="campus-photo-error-message" role="alert">{photoError}</p>}</div>
    </section>
    <section className="campus-editor-section" aria-label="People at this campus">
     <div className="campus-section-heading"><span><Icon name="people" size={18}/></span><div><h3>People at this campus</h3><p>Choose who belongs here. People can be part of more than one campus.</p></div></div>
     <div className="campus-mapping-grid">
      <section className="campus-mapping" aria-label="Campus staff mapping"><div className="campus-mapping-title"><span><Icon name="people" size={17}/><h4>Staff</h4></span><Badge>{(draft.staffIds?.length||0)+(addingInCharge?1:0)} selected</Badge></div><label className="campus-search-control"><Icon name="search" size={15}/><input type="search" className="campus-people-search" aria-label="Search staff to map" placeholder="Find a staff member" value={staffQuery} onChange={event=>setStaffQuery(event.target.value)}/></label><div className="campus-people-list">
       {staff.map(person=><label key={person.id} className={'campus-person'+(draft.staffIds?.includes(person.id)?' is-selected':'')}><input type="checkbox" aria-label={'Assign staff '+person.name} checked={draft.staffIds?.includes(person.id)||false} disabled={blocked||(!addingInCharge&&draft.inChargeId===person.id)} onChange={()=>toggle('staffIds',person.id)}/><span><strong>{person.name}</strong><small>{person.role}{person.status!=='Active'?' / '+person.status:''}</small></span>{!addingInCharge&&draft.inChargeId===person.id&&<Badge>In-charge</Badge>}</label>)}
       {addingInCharge&&<div className="campus-pending-charge"><Icon name="addperson" size={17}/><span><strong>{newInCharge.name.trim()||'New campus in-charge'}</strong><small>Added to campus staff when saved</small></span></div>}
       {!staff.length&&<div className="campus-mapping-empty"><Icon name="people" size={25}/><strong>{state.members.length?'No matching staff':'Your team starts here'}</strong><p>{state.members.length?'Try another name, email or role.':'Add staff in People & invitations to choose them here.'}</p></div>}
      </div></section>
      <section className="campus-mapping" aria-label="Campus student mapping"><div className="campus-mapping-title"><span><Icon name="cap" size={18}/><h4>Students</h4></span><Badge>{draft.studentIds?.length||0} selected</Badge></div><label className="campus-search-control"><Icon name="search" size={15}/><input type="search" className="campus-people-search" aria-label="Search students to map" placeholder="Find a student" value={studentQuery} onChange={event=>setStudentQuery(event.target.value)}/></label><div className="campus-people-list">
       {students.map(person=><label key={person.id} className={'campus-person'+(draft.studentIds?.includes(person.id)?' is-selected':'')}><input type="checkbox" aria-label={'Assign student '+person.name} checked={draft.studentIds?.includes(person.id)||false} disabled={blocked} onChange={()=>toggle('studentIds',person.id)}/><span><strong>{person.name}</strong><small>{person.admissionNo} / {person.grade}</small></span></label>)}
       {!students.length&&<div className="campus-mapping-empty"><Icon name="cap" size={26}/><strong>{state.students.length?'No matching students':'No students added yet'}</strong><p>{state.students.length?'Try another name, admission number or grade.':'Add students in People & invitations to choose them here.'}</p></div>}
      </div></section>
     </div>
    </section>
    {confirmRemove&&<div ref={removeConfirmation} className="campus-remove-confirm"><p>Remove {campus.name}? Staff and student records will stay in your school, and other campuses will keep their mappings.</p><button type="button" className="button" disabled={blocked} onClick={()=>setConfirmRemove(false)}>Keep campus</button><button type="button" className="button danger" disabled={blocked} onClick={remove}>Confirm removal</button></div>}
   </div>
   <footer className="campus-editor-footer">
    {error&&<p className="campus-editor-save-error" role="alert"><Icon name="warning" size={15}/>{error}</p>}
    <div className="campus-editor-actions">{primary?<p className="campus-primary-note"><Icon name="shield" size={16}/><span>Your primary campus stays part of your school.</span></p>:existing?<button type="button" className="text-button danger-text" disabled={blocked} onClick={()=>setConfirmRemove(true)}>Remove campus</button>:<p className="campus-primary-note"><Icon name="school" size={16}/><span>A new location for your school.</span></p>}<div className="campus-save-actions"><button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={blocked}>{busy?'Saving campus...':'Save campus'}{busy?<span className="save-action-spinner" aria-hidden="true"/>:<Icon name="check" size={16}/>}</button></div></div>
   </footer>
  </form>
 </Modal>;
}
