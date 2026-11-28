
'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import {
  emergencyContactFields,emergencyContactLimit,emergencyPhoneValid,healthFields,healthNoteLimit,
  type EmergencyContact,type HealthField,type HealthProfile,type HealthProfileResponse,
} from '@/lib/medical-health-profile';
import type {MedicalCampus,MedicalStudent} from '@/lib/medical-room';
import {MedicalStudentSearch} from './medical-student-search';
import {StaffCareAlerts} from './medical-care-alerts';
import {Field} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './performing-arts-assets.css';
import './medical-room.css';
import './medical-health-profile.css';

const familyEndpoint='/api/family/medical-room/profile';
const healthKeys=Object.keys(healthFields) as HealthField[];
const contactKeys=Object.keys(emergencyContactFields) as (keyof EmergencyContact)[];

function ProfileError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error&&<p className="error" role="alert">{error}{' '}
    <button type="button" className="text-button" onClick={onRetry}>Retry</button></p>;
}

function ProfileDetails({profile}:{profile:HealthProfile}) {
  const timestamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(new Date(profile.updatedAt));
  return <div className="health-profile-details">
    <dl className="medical-visit-notes health-profile-notes">
      {healthKeys.map(key=><div key={key}><dt>{healthFields[key]}</dt><dd>{profile[key]||'Not provided'}</dd></div>)}
    </dl>
    <h3>Emergency contacts</h3>
    {profile.contacts.length?<ul className="health-profile-contacts">
      {profile.contacts.map((contact,index)=><li key={index}>
        <div><strong>{contact.name}</strong><small>{contact.relationship}</small></div>
        <a className="text-button" href={'tel:'+contact.phone.replace(/[^+0-9]/g,'')}>{contact.phone}</a>
      </li>)}
    </ul>:<p>No emergency contacts provided.</p>}
    <p className="medical-visit-meta">Updated <time dateTime={profile.updatedAt}>{timestamp}</time></p>
  </div>;
}

export function FamilyHealthProfile({link}:{link:string}) {
  const [open,setOpen]=useState(false);
  const contentId=useId();
  return <section className="family-panel medical-room health-profile" id="family-health-profile"
    aria-labelledby="family-health-profile-title" data-ph-no-capture>
    <header className="arts-assets-heading">
      <h2 id="family-health-profile-title">Health profile</h2>
      <button type="button" className="button" aria-controls={contentId} aria-expanded={open} onClick={()=>setOpen(!open)}>
        {open?'Hide health profile':'View health profile'}
      </button>
    </header>
    <div id={contentId} hidden={!open}>
      {open&&<FamilyProfileContent link={link}/>}
    </div>
  </section>;
}

function FamilyProfileContent({link}:{link:string}) {
  const [editing,setEditing]=useState(false);
  const [saved,setSaved]=useState(false);
  const resource=useAcademicResource<HealthProfileResponse>(familyEndpoint+'?'+new URLSearchParams({link}));
  const profile=resource.data?.profile;
  return <div className="health-profile-body">
    <ProfileError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<p role="status">Loading health profile…</p>}
    {saved&&<p role="status">Health profile saved.</p>}
    {resource.data&&(editing?<ProfileEditor link={link} profile={profile??null} onCancel={()=>{
      setEditing(false);resource.reload();
    }} onSaved={()=>{
      setEditing(false);setSaved(true);resource.reload();
    }}/>:<>
      {profile?<ProfileDetails profile={profile}/>:<p>No health profile has been submitted for this child.</p>}
      <button type="button" className="button primary" onClick={()=>{setSaved(false);setEditing(true)}}>
        {profile?'Edit health profile':'Add health profile'}
      </button>
    </>)}
  </div>;
}

function ProfileEditor({link,profile,onCancel,onSaved}:{
  link:string;profile:HealthProfile|null;onCancel:()=>void;onSaved:()=>void;
}) {
  const [contacts,setContacts]=useState(()=>(profile?.contacts??[]).map((contact,id)=>({...contact,id})));
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const rowNumber=useRef(contacts.length);
  const idPrefix=useId();
  const addButton=useRef<HTMLButtonElement>(null);

  function addContact() {
    const id=rowNumber.current++;
    setContacts([...contacts,{id,name:'',relationship:'',phone:''}]);
    requestAnimationFrame(()=>document.getElementById(idPrefix+'-contact-'+id+'-name')?.focus());
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(saving)return;
    const malformed=contacts.find(contact=>!contact.name.trim()||!contact.relationship.trim()
      ||!emergencyPhoneValid(contact.phone.trim()));
    if(malformed) {
      setError('Enter a name, relationship and valid phone number for each emergency contact.');
      return;
    }
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');
    try {
      const data={...fields,link,revision:profile?.revision??0,contacts:contacts.map(({name,relationship,phone})=>({name,relationship,phone}))};
      await academicRequest(familyEndpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The health profile could not be saved.');
      setSaving(false);
    }
  }

  return <form className="health-profile-form arts-asset-editor" onSubmit={save} autoComplete="off">
    <p>Linked guardians and assigned Medical Room staff can view this information.</p>
    <fieldset disabled={saving}>
      <div className="health-profile-fields">
        {healthKeys.map(key=><Field label={healthFields[key]} key={key}>
          <textarea name={key} rows={3} maxLength={healthNoteLimit} defaultValue={profile?.[key]}/>
        </Field>)}
      </div>
      <div className="health-profile-emergency">
        <div className="arts-assets-heading">
          <h3>Emergency contacts</h3>
          <button type="button" className="button" ref={addButton} disabled={contacts.length>=emergencyContactLimit}
            onClick={addContact}>Add emergency contact</button>
        </div>
        {contacts.map((contact,index)=><fieldset key={contact.id} className="health-contact-fields">
          <legend>Contact {index+1}</legend>
          <div className="health-contact-inputs">
            {contactKeys.map(key=>{
              const field=emergencyContactFields[key];
              return <Field label={field.label} key={key}><input id={idPrefix+'-contact-'+contact.id+'-'+key}
                required type={key==='phone'?'tel':'text'} maxLength={field.maxLength} value={contact[key]}
                onChange={event=>setContacts(contacts.map(row=>row.id===contact.id?{...row,[key]:event.target.value}:row))}/></Field>;
            })}
          </div>
          <button type="button" className="text-button" aria-label={'Remove contact '+(index+1)} onClick={()=>{
            setContacts(contacts.filter(row=>row.id!==contact.id));
            requestAnimationFrame(()=>addButton.current?.focus());
          }}>Remove contact</button>
        </fieldset>)}
      </div>
    </fieldset>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={saving} onClick={onCancel}>Cancel</button>
      <button type="submit" className="button primary" disabled={saving}>{saving?'Saving…':'Save health profile'}</button>
    </div>
  </form>;
}

export function StaffHealthProfiles({workspaceId,campuses,loading,error,onRetry}:{
  workspaceId:string;campuses:MedicalCampus[];loading:boolean;error?:string;onRetry:()=>void;
}) {
  const [selection,setSelection]=useState<{campus:string;student:MedicalStudent}>();
  const [selectedCampus,setSelectedCampus]=useState('');
  const campus=campuses.some(item=>item.id===selectedCampus)?selectedCampus:(campuses.length===1?campuses[0].id:'');
  const student=selection?.campus===campus?selection?.student:undefined;
  const searchInput=useRef<HTMLInputElement>(null);
  return <section className="arts-assets medical-room health-profile" id="medical-health-profiles"
    aria-labelledby="medical-health-profiles-title" data-ph-no-capture>
    <header className="arts-assets-heading"><div>
      <h2 id="medical-health-profiles-title">Health profiles</h2>
      <p>Look up guardian-provided health details and manage alerts for teachers.</p>
    </div></header>
    <div className="health-profile-body">
      {campuses.length?<div className="health-profile-search">
        <Field label="Student’s campus"><select value={campus} onChange={event=>{
          setSelectedCampus(event.target.value);setSelection(undefined);
        }}>
          <option value="">Choose a campus</option>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        {student?<div className="medical-student">
          <div><h3>{student.name}</h3><small>{student.reference}</small></div>
          <button type="button" className="text-button" onClick={()=>{
            setSelection(undefined);requestAnimationFrame(()=>searchInput.current?.focus());
          }}>Close profile</button>
        </div>:<MedicalStudentSearch key={campus} workspaceId={workspaceId} campus={campus}
          inputRef={searchInput} onSelect={student=>setSelection({campus,student})} viewProfile/>}
      </div>:loading?<p role="status">Loading campuses…</p>
        :error?<ProfileError error={error} onRetry={onRetry}/>
        :<p>Ask your School Admin to assign you to a campus.</p>}
      {student&&<StaffStudentCare key={campus+':'+student.id} workspaceId={workspaceId} campus={campus} student={student.id}/>}
    </div>
  </section>;
}

function StaffStudentCare({workspaceId,campus,student}:{workspaceId:string;campus:string;student:string}) {
  const [view,setView]=useState<'profile'|'alerts'>('profile');
  return <>
    <nav className="arts-assets-tabs health-profile-tabs" aria-label="Student health views">
      <button type="button" className="button" aria-pressed={view==='profile'} onClick={()=>setView('profile')}>Health profile</button>
      <button type="button" className="button" aria-pressed={view==='alerts'} onClick={()=>setView('alerts')}>Care alerts</button>
    </nav>
    {view==='profile'?<StaffProfileContent workspaceId={workspaceId} campus={campus} student={student}/>
      :<StaffCareAlerts workspaceId={workspaceId} campus={campus} student={student}/>}
  </>;
}

function StaffProfileContent({workspaceId,campus,student}:{workspaceId:string;campus:string;student:string}) {
  const resource=useAcademicResource<HealthProfileResponse>(
    '/api/staff/medical-room/profile?'+new URLSearchParams({workspaceId,campus,student}),
  );
  return <>
    <ProfileError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<p role="status">Loading health profile…</p>}
    {resource.data&&(resource.data.profile?<ProfileDetails profile={resource.data.profile}/>:<p>No health profile has been submitted for this child.</p>)}
    {resource.data&&<button type="button" className="button" onClick={resource.reload}>Refresh profile</button>}
  </>;
}
