'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {RainbowLoader} from '@/shared/ui/rainbow-loader';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {useSetup} from './setup-context';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Badge,Empty,Field,Modal} from '@/shared/ui/primitives';
import {CampusPeoplePanel} from './campus-people-panel';
import {PhoneNumberField} from '@/shared/ui/phone-number-field';
import {id,type Campus} from '@/features/school-setup/lib/model';
import {campusPhotos,createCampusDraft,maxCampusPhotos,saveCampusWithInCharge,removeCampus,validCampusPhoto} from '@/features/school-setup/lib/campuses';
import {readSchoolFile,uploadTaskFile} from '@/features/school-setup/lib/staff-task-files';
import {nameInitials} from '@/shared/lib/initials';
import './workspace-campuses.css';
import '@/features/school-setup/styles/campus-editor.css';
import '@/features/school-setup/styles/campus-card.css';

function CampusPhoto({photo,name}:{photo?:Campus['photo'];name:string}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,objectUrl='';setUrl('');setFailed(false);if(photo)void readSchoolFile(photo).then(blob=>{if(!active)return;objectUrl=URL.createObjectURL(new Blob([blob],{type:photo.name.toLowerCase().endsWith('.png')?'image/png':'image/jpeg'}));setUrl(objectUrl)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[photo]);
 return url&&!failed?<img src={url} alt={name} className="campus-photo" onError={()=>setFailed(true)}/>:<><div className="ws-campus-building"><Icon name="school" size={50}/></div>{failed&&<small className="campus-photo-error">Photo unavailable</small>}</>;
}

function SelectedCampusPhoto({file}:{file:File}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next)},[file]);
 return url?<img src={url} alt={file.name}/>:null;
}

export function CampusCard({campus,onManage}:{campus:Campus;onManage:(focusInCharge?:boolean)=>void}){
 const {state}=useSetup(),inCharge=state.members.find(member=>member.id===campus.inChargeId);
 return <article className="ws-panel campus-tile">
  {campus.photo&&<div className="campus-tile-photo"><CampusPhoto photo={campus.photo} name={campus.name}/>{campusPhotos(campus).length>1&&<span className="campus-tile-photo-count">{campusPhotos(campus).length} photos</span>}</div>}
  <div className="campus-tile-body"><div className="campus-tile-top"><span className="campus-tile-symbol"><Icon name="school" size={23}/></span><span className="campus-tile-code">{campus.code}</span>{state.campuses.length>1&&campus.id===state.campuses[0]?.id&&<span className="campus-tile-primary">Primary</span>}</div>
   <h2>{state.campuses.length===1&&campus.name==='Main campus'?state.school.name:campus.name}</h2><p className="campus-tile-city"><Icon name="globe" size={13}/>{campus.city}</p>
   {campus.address?.trim()&&<p className="campus-tile-address" title={campus.address}>{campus.address}</p>}
   {(campus.phone||campus.email)&&<div className="campus-tile-contact">{campus.phone&&<a href={'tel:'+campus.phone.replace(/\s/g,'')}>{campus.phone}</a>}{campus.email&&<a href={'mailto:'+campus.email}>{campus.email}</a>}</div>}
   <div className="campus-tile-lead">{inCharge?<><span className="campus-tile-avatar" aria-hidden="true">{nameInitials(inCharge.name,{upper:false})}</span><div><small>In-charge</small><strong>{inCharge.name}</strong></div></>:<button type="button" onClick={()=>onManage(true)}><Icon name="addperson" size={16}/>Assign in-charge<Icon name="plus" size={13}/></button>}</div>
  </div><footer className="campus-tile-footer"><div><span><Icon name="people" size={14}/><strong>{campus.staffIds?.length||0}</strong>staff</span><span><Icon name="cap" size={15}/><strong>{campus.studentIds?.length||0}</strong>students</span></div><button type="button" onClick={()=>onManage()} aria-label={'Edit '+campus.name}>Manage<Icon name="arrow" size={15}/></button></footer>
 </article>;
}

export function WorkspaceCampuses(){
 const {state,saving,storageError}=useSetup();
 const [query,setQuery]=useState(''),[draft,setDraft]=useState<Campus|null>(null),[focusInCharge,setFocusInCharge]=useState(false);
 const filtered=state.campuses.filter(campus=>(campus.name+' '+campus.city+' '+campus.code+' '+(campus.address||'')+' '+(state.members.find(member=>member.id===campus.inChargeId)?.name||'')).toLowerCase().includes(query.toLowerCase()));
 return <><div className="ws-page-tools campus-list-tools">{state.campuses.length>1&&<GooeySearch className="search-input" aria-label="Search campuses" placeholder="Search campuses" value={query} onChange={event=>setQuery(event.target.value)}/>}<div><span>{state.campuses.length} {state.campuses.length===1?'campus':'campuses'}</span><button type="button" className="button" aria-haspopup="dialog" disabled={!!saving||storageError} onClick={()=>{setFocusInCharge(false);setQuery('');setDraft(createCampusDraft())}}><Icon name="plus" size={16}/>Add campus</button></div></div><div className="ws-campus-grid campus-list-grid">{filtered.map(campus=><CampusCard key={campus.id} campus={campus} onManage={focus=>{setFocusInCharge(!!focus);setDraft(campus)}}/>)}</div>{!filtered.length&&<Empty title="No matching campuses" body="Try another search."/>}{draft&&<CampusEditor campus={draft} focusInCharge={focusInCharge} onClose={()=>setDraft(null)}/>}</>;
}

export function CampusEditor({campus,onClose,focusInCharge=false}:{campus:Campus;onClose:()=>void;focusInCharge?:boolean}){
 const {state,update,saving,storageError,cloud}=useSetup();
 const [draft,setDraft]=useState<Campus>(()=>({...campus,photos:campusPhotos(campus),address:campus.address||'',inChargeId:campus.inChargeId||'',staffIds:[...(campus.staffIds||[])],studentIds:[...(campus.studentIds||[])]}));
 const [addingInCharge,setAddingInCharge]=useState(false),[newInCharge,setNewInCharge]=useState(()=>({id:id(),name:'',email:''}));
 const [logoFile,setLogoFile]=useState<File|null>(null);
 const [photoError,setPhotoError]=useState('');const fileInput=useRef<HTMLInputElement>(null),inChargeSelect=useRef<HTMLSelectElement>(null),removeConfirmation=useRef<HTMLDivElement>(null),photoHint=useId(),photoErrorId=useId();
 const [photoFiles,setPhotoFiles]=useState<{id:string;file:File}[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmRemove,setConfirmRemove]=useState(false);
 const existing=state.campuses.some(item=>item.id===campus.id),primary=state.campuses[0]?.id===campus.id,blocked=busy||!!saving||storageError;
 useEffect(()=>{if(focusInCharge){inChargeSelect.current?.focus({preventScroll:true});inChargeSelect.current?.scrollIntoView({block:'center'})}},[focusInCharge]);
 useEffect(()=>{if(confirmRemove)removeConfirmation.current?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})},[confirmRemove]);
 function toggle(kind:'staffIds'|'studentIds',personId:string){setDraft(current=>({...current,[kind]:current[kind]?.includes(personId)?current[kind]!.filter(key=>key!==personId):[...(current[kind]||[]),personId]}))}
 function charge(personId:string){setDraft(current=>({...current,inChargeId:personId,staffIds:personId?Array.from(new Set([...(current.staffIds||[]),personId])):current.staffIds}))}
 async function submit(event:FormEvent){
  event.preventDefault();if(blocked)return;
  try{saveCampusWithInCharge(state,draft,addingInCharge?newInCharge:undefined)}catch(error){setError((error as Error).message);return}
  if(photoFiles.some(item=>!validCampusPhoto(item.file))){setPhotoError('Choose JPG or PNG photos, up to 5 MB each.');return}
  if((draft.photos?.length||0)+photoFiles.length>maxCampusPhotos){setPhotoError('Add up to '+maxCampusPhotos+' photos per campus.');return}
  setBusy(true);setError('');
  try{
   for(const [imageFile,label] of [...photoFiles.map(item=>[item.file,'photo'] as const),[logoFile,'logo'] as const]){
    if(!imageFile)continue;
    const image=new window.Image();
    const url=URL.createObjectURL(imageFile);
    try{image.src=url;await image.decode()}
    catch{throw new Error('The campus '+label+' could not be read. Choose a valid JPG or PNG image.')}
    finally{URL.revokeObjectURL(url)}
   }
   const setupTarget={kind:'campus',campusId:draft.id,newCampus:!existing} as const;
   const photos=[...(draft.photos||[])];
   for(const item of photoFiles)photos.push(await uploadTaskFile(item.file,draft.id,state.school.slug,!!cloud,setupTarget));
   const logo=logoFile?await uploadTaskFile(logoFile,draft.id,state.school.slug,!!cloud,setupTarget):draft.logo;
   const value={...draft,photos,photo:photos[0],logo};
   update(current=>saveCampusWithInCharge(current,value,addingInCharge?newInCharge:undefined),'Campus saved: '+draft.name.trim()+'.');onClose();
  }catch(error){setError((error as Error).message)}finally{setBusy(false)}
 }
 function remove(){if(blocked)return;try{const next=removeCampus(state,draft.id);update(current=>({...current,campuses:next.campuses}),'Campus removed: '+draft.name+'.');onClose()}catch(error){setError((error as Error).message)}}

 function choosePhotos(files:FileList|null){
  const next=Array.from(files||[]);
  if(fileInput.current)fileInput.current.value='';
  if(!next.length)return;
  if(next.some(file=>!validCampusPhoto(file))){setPhotoError('Choose JPG or PNG photos, up to 5 MB each.');return}
  if((draft.photos?.length||0)+photoFiles.length+next.length>maxCampusPhotos){setPhotoError('Add up to '+maxCampusPhotos+' photos per campus.');return}
  setPhotoFiles(current=>[...current,...next.map(file=>({id:id(),file}))]);setPhotoError('');setError('');
 }
 function removePhoto(path:string){setDraft(current=>{const photos=(current.photos||[]).filter(photo=>photo.path!==path);return {...current,photos,photo:photos[0]}});setPhotoError('')}
 return <Modal wide className="campus-editor" eyebrow="YOUR SCHOOL / CAMPUS SETTINGS" title={existing?'Manage campus':'Add a campus'} onClose={()=>{if(!busy)onClose()}}>
  <form className="campus-editor-form" onSubmit={submit} aria-busy={busy}>
   <div className="campus-editor-content">
    <div className="campus-editor-summary"><span className="campus-summary-icon"><Icon name="school" size={23}/></span><div><h3>{draft.name.trim()||'Your new campus'}</h3><p>{existing?'Keep this location and its people up to date.':'Start with a name, unique code, city and full address. Contacts, people and images can be added now or later.'}</p></div><Badge tone={primary?'sage':'neutral'}>{primary?'Primary campus':existing?'School campus':'New campus'}</Badge></div>
    <section className="campus-editor-section campus-gallery-section" aria-label="Campus photos">
     <div className="campus-gallery-heading"><div><h3>Campus photos</h3><p>Add views of the buildings, classrooms and facilities.</p></div><button type="button" className="campus-photo-choose" aria-label="Add campus photos" aria-describedby={photoError?photoErrorId:photoHint} disabled={blocked} onClick={()=>fileInput.current?.click()}><Icon name="upload" size={16}/>Add photos</button></div>
     <input ref={fileInput} hidden type="file" multiple accept=".jpg,.jpeg,.png" aria-label="Choose campus photos" disabled={blocked} onChange={event=>choosePhotos(event.target.files)}/>
     {(draft.photos?.length||photoFiles.length)?<div className="campus-photo-gallery">
      {draft.photos?.map((photo,index)=><div className="campus-gallery-item" key={photo.path}><div className="campus-gallery-image"><CampusPhoto photo={photo} name={photo.name}/>{index===0&&<span className="campus-photo-cover">Cover</span>}</div><div className="campus-gallery-caption"><span title={photo.name}>{photo.name}</span><button type="button" aria-label={'Remove campus photo '+photo.name} disabled={blocked} onClick={()=>removePhoto(photo.path)}><Icon name="close" size={14}/></button></div></div>)}
      {photoFiles.map((item,index)=><div className="campus-gallery-item" key={item.id}><div className="campus-gallery-image"><SelectedCampusPhoto file={item.file}/>{!draft.photos?.length&&index===0&&<span className="campus-photo-cover">Cover</span>}</div><div className="campus-gallery-caption"><span title={item.file.name}>{item.file.name}</span><button type="button" aria-label={'Remove selected photo '+item.file.name} disabled={blocked} onClick={()=>{setPhotoFiles(current=>current.filter(photo=>photo.id!==item.id));setPhotoError('')}}><Icon name="close" size={14}/></button></div></div>)}
     </div>:<div className="campus-gallery-empty"><Icon name="upload" size={23}/><span>Select one or more campus photos</span></div>}
     <small id={photoHint} className="campus-photo-hint">JPG or PNG · Up to {maxCampusPhotos} photos · 5 MB each. The first photo is the cover. Photos are saved with the campus.</small>
     {photoError&&<p id={photoErrorId} className="campus-photo-error-message" role="alert">{photoError}</p>}
    </section>
    <section className="campus-editor-section" aria-label="Campus details">
     <div className="campus-section-heading"><span><Icon name="school" size={17}/></span><div><h3>Campus details</h3><p>The essentials for this school location.</p></div></div>
     <div className="campus-editor-basics">
      <Field label="Campus name"><input required autoFocus maxLength={60} placeholder="e.g. Main campus" value={draft.name} disabled={blocked} onChange={event=>setDraft({...draft,name:event.target.value})}/></Field>
      <Field label="Campus code"><input required pattern="[A-Za-z0-9\-]{2,12}" maxLength={12} placeholder="e.g. MAIN" value={draft.code} disabled={blocked} onChange={event=>setDraft({...draft,code:event.target.value.toUpperCase()})}/></Field>
      <Field label="Campus city"><input required maxLength={60} placeholder="e.g. Bengaluru" value={draft.city} disabled={blocked} onChange={event=>setDraft({...draft,city:event.target.value})}/></Field>
      <div className="campus-charge-editor"><Field label="Campus in-charge"><select ref={inChargeSelect} value={addingInCharge?'__new_in_charge__':draft.inChargeId} disabled={blocked} onChange={event=>{setError('');if(event.target.value==='__new_in_charge__'){setAddingInCharge(true);return}setAddingInCharge(false);charge(event.target.value)}}><option value="">Not assigned</option>{state.members.filter(member=>member.status==='Active'||member.id===draft.inChargeId).map(member=><option key={member.id} value={member.id}>{member.name} / {member.role}</option>)}<option value="__new_in_charge__">+ Add new campus in-charge</option></select></Field><button type="button" className="text-button" disabled={blocked} onClick={()=>{setAddingInCharge(!addingInCharge);setError('')}}><Icon name={addingInCharge?'people':'addperson'} size={14}/>{addingInCharge?'Choose existing staff':'Add new in-charge'}</button></div>
      {addingInCharge&&<section className="campus-new-charge campus-editor-full" aria-label="New campus in-charge"><h3><Icon name="addperson" size={16}/>New campus in-charge</h3><div className="campus-editor-basics"><Field label="In-charge full name"><input required minLength={2} maxLength={70} autoComplete="name" value={newInCharge.name} disabled={blocked} onChange={event=>{setNewInCharge({...newInCharge,name:event.target.value});setError('')}} placeholder="e.g. Priya Sharma"/></Field><Field label="In-charge email"><input required type="email" maxLength={254} autoComplete="email" value={newInCharge.email} disabled={blocked} onChange={event=>{setNewInCharge({...newInCharge,email:event.target.value});setError('')}} placeholder="name@school.com"/></Field></div><p>This person will join your school team and lead this campus. No account or invitation is created.</p></section>}
      <div className="campus-editor-full"><Field label="Campus address" hint="Include the street, area, state / region, postal code and country."><textarea required minLength={5} maxLength={500} rows={2} autoComplete="street-address" value={draft.address} disabled={blocked} onChange={event=>setDraft({...draft,address:event.target.value})} placeholder="Street, area, state / region, postal code and country"/></Field></div>
     </div>
    </section>
    <section className="campus-editor-section" aria-label="Campus contact details">
     <div className="campus-section-heading"><span><Icon name="mail" size={17}/></span><div><h3>Campus contact details</h3><p>Optional contact details for this campus office.</p></div></div>
     <div className="campus-editor-basics">
      <PhoneNumberField label="Campus contact number" inputId="campus-contact-phone" value={draft.phone||''} disabled={blocked} onChange={phone=>setDraft(current=>({...current,phone}))}/>
      <Field label="Campus email"><input type="email" maxLength={254} autoComplete="email" placeholder="office@school.com" value={draft.email||''} disabled={blocked} onChange={event=>setDraft({...draft,email:event.target.value})}/></Field>
     </div>
    </section>
    <section className="campus-editor-section" aria-label="Campus logo">
     <div className="campus-section-heading"><span><Icon name="school" size={17}/></span><div><h3>Campus logo</h3><p>Shown when this campus is selected in the sidebar.</p></div></div>
     <Field label="Upload campus logo" hint="JPG or PNG, up to 5 MB">
      <input type="file" accept=".jpg,.jpeg,.png" disabled={blocked} onChange={event=>{
       const next=event.target.files?.[0];
       event.target.value='';
       if(!next)return;
       if(!validCampusPhoto(next)){setError('Choose a JPG or PNG campus logo up to 5 MB.');return}
       setLogoFile(next);setError('');
      }}/>
     </Field>
     {logoFile?<p role="status">{logoFile.name} selected. <button type="button" className="text-button" disabled={blocked} onClick={()=>setLogoFile(null)}>Undo selection</button></p>:draft.logo&&<p>{draft.logo.name} <button type="button" className="text-button" disabled={blocked} onClick={()=>setDraft(current=>({...current,logo:undefined}))}>Remove logo</button></p>}
    </section>
    <section className="campus-editor-section" aria-label="People at this campus">
     <div className="campus-section-heading"><span><Icon name="people" size={18}/></span><div><h3>People at this campus</h3><p>Your campus roster, at a glance. Manage assignments without changing school records.</p></div></div>
     <div className="campus-mapping-grid campus-roster-grid">
      <CampusPeoplePanel kind="staff" people={state.members.filter(person=>person.status!=='Revoked'||draft.staffIds?.includes(person.id)).map(person=>({id:person.id,name:person.name,detail:person.role+(person.status!=='Active'?' / '+person.status:''),locked:!addingInCharge&&draft.inChargeId===person.id,canLead:person.status==='Active'}))} assignedIds={draft.staffIds||[]} onToggle={personId=>toggle('staffIds',personId)} onMakeInCharge={personId=>{setAddingInCharge(false);charge(personId)}} disabled={blocked} pendingName={addingInCharge?(newInCharge.name.trim()||'New campus in-charge'):undefined}/>
      <CampusPeoplePanel kind="students" people={state.students.map(person=>({id:person.id,name:person.name,detail:person.admissionNo+' / '+person.grade}))} assignedIds={draft.studentIds||[]} onToggle={personId=>toggle('studentIds',personId)} disabled={blocked}/>
     </div>
    </section>
    {confirmRemove&&<div ref={removeConfirmation} className="campus-remove-confirm"><p>Remove {campus.name}? Staff and student records will stay in your school, and other campuses will keep their mappings.</p><button type="button" className="button" disabled={blocked} onClick={()=>setConfirmRemove(false)}>Keep campus</button><button type="button" className="button danger" disabled={blocked} onClick={remove}>Confirm removal</button></div>}
   </div>
   <footer className="campus-editor-footer">
    {error&&<p className="campus-editor-save-error" role="alert"><Icon name="warning" size={15}/>{error}</p>}
    <div className="campus-editor-actions">{primary?<p className="campus-primary-note"><Icon name="shield" size={16}/><span>Your primary campus stays part of your school.</span></p>:existing?<button type="button" className="text-button danger-text" disabled={blocked} onClick={()=>setConfirmRemove(true)}>Remove campus</button>:<p className="campus-primary-note"><Icon name="school" size={16}/><span>A new location for your school.</span></p>}<div className="campus-save-actions"><button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={blocked}>{busy?'Saving campus...':'Save campus'}{busy?<RainbowLoader size="inline"/>:<Icon name="check" size={16}/>}</button></div></div>
   </footer>
  </form>
 </Modal>;
}
