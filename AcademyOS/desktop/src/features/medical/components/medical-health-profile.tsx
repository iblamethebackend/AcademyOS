
'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import {
  bloodGroups,emergencyContactFields,emergencyContactLimit,emergencyPhoneValid,familyDoctorLimit,healthFields,healthNoteLimit,
  type EmergencyContact,type HealthField,type HealthProfile,type HealthProfileResponse,
} from '@/features/medical/lib/medical-health-profile';
import type {MedicalCampus,MedicalStudent} from '@/features/medical/lib/medical-room';
import {MedicalStudentSearch} from './medical-student-search';
import {StaffCareAlerts} from './medical-care-alerts';
import {Badge,Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './medical-room.css';
import './medical-health-profile.css';
import {AppLoading} from '@/shared/ui/workspace-data';
import {dateFormat} from '@/shared/lib/dates';

const familyEndpoint='/api/family/medical-room/profile';
const staffEndpoint='/api/staff/medical-room/profile';
const healthKeys=Object.keys(healthFields) as HealthField[];
const contactKeys=Object.keys(emergencyContactFields) as (keyof EmergencyContact)[];

function ProfileError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error&&<p className="error" role="alert">{error}{' '}
    <button type="button" className="text-button" onClick={onRetry}>Retry</button></p>;
}

function ProfileDetails({profile,onVerify,saving}:{profile:HealthProfile;onVerify?:(contact:number,verified:boolean)=>void;saving?:boolean}) {
  const timestamp=dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(new Date(profile.updatedAt));
  return <div className="health-profile-details">
    <dl className="medical-visit-notes health-profile-notes">
      <div><dt>Blood group</dt><dd>{profile.bloodGroup||'Not provided'}</dd></div>
      <div><dt>Family doctor</dt><dd>{profile.familyDoctor||'Not provided'}</dd></div>
      {healthKeys.map(key=><div key={key}><dt>{healthFields[key]}</dt><dd>{profile[key]||'Not provided'}</dd></div>)}
    </dl>
    <h3>Emergency contacts</h3>
    {onVerify&&profile.contacts.length>0&&<p className="medical-visit-meta">Mark a contact verified after reaching them at the listed number.</p>}
    {profile.contacts.length?<ul className="health-profile-contacts">
      {profile.contacts.map((contact,index)=><li key={index}>
        <div><strong>{contact.name}</strong><small>{contact.relationship}</small></div>
        <div className="health-contact-actions">
          <a className="text-button" href={'tel:'+contact.phone.replace(/[^+0-9]/g,'')}>{contact.phone}</a>
          <Badge tone={contact.verifiedAt?'sage':'neutral'}>{contact.verifiedAt?'Verified':'Unverified'}</Badge>
          {onVerify&&<button type="button" className="button" disabled={saving}
            aria-label={'Mark '+contact.name+(contact.verifiedAt?' unverified':' verified')}
            onClick={()=>onVerify(index,!contact.verifiedAt)}>
            {contact.verifiedAt?'Mark unverified':'Mark verified'}
          </button>}
        </div>
      </li>)}
    </ul>:<p>No emergency contacts provided.</p>}
    <p className="medical-visit-meta">Updated <time dateTime={profile.updatedAt}>{timestamp}</time></p>
  </div>;
}

export function FamilyHealthProfile({link}:{link:string}) {
  const [open,setOpen]=useState(false);
  const contentId=useId();
  return <section className="family-panel medical-room health-profile" id="family-health-profile"
    aria-labelledby="family-health-profile-title" data-ph-no-capture data-ph-no-record>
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
    {resource.loading&&<AppLoading label="Loading health profile…"/>}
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
        <Field label="Blood group">
          <select name="bloodGroup" defaultValue={profile?.bloodGroup??''}>
            <option value="">Not provided</option>
            {bloodGroups.map(group=><option key={group} value={group}>{group}</option>)}
          </select>
        </Field>
        <Field label="Family doctor">
          <input name="familyDoctor" maxLength={familyDoctorLimit} defaultValue={profile?.familyDoctor}/>
        </Field>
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
        {contacts.some(contact=>contact.verifiedAt)&&<p className="medical-visit-meta">Changing a verified contact’s details resets its verification.</p>}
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

export function StaffHealthProfiles({workspaceId,campuses,loading,error,onRetry,onStudentHealthChanged}:{
  workspaceId:string;campuses:MedicalCampus[];loading:boolean;error?:string;onRetry:()=>void;onStudentHealthChanged:()=>void;
}) {
  const [selection,setSelection]=useState<{campus:string;student:MedicalStudent}>();
  const [selectedCampus,setSelectedCampus]=useState('');
  const campus=campuses.some(item=>item.id===selectedCampus)?selectedCampus:(campuses.length===1?campuses[0].id:'');
  const student=selection?.campus===campus?selection?.student:undefined;
  const searchInput=useRef<HTMLInputElement>(null);
  return <section className="arts-assets medical-room health-profile" id="medical-health-profiles"
    aria-labelledby="medical-health-profiles-title" data-ph-no-capture data-ph-no-record>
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
      {student&&<StaffStudentCare key={campus+':'+student.id} workspaceId={workspaceId} campus={campus} student={student.id}
        onStudentHealthChanged={onStudentHealthChanged}/>}
    </div>
  </section>;
}

function StaffStudentCare({workspaceId,campus,student,onStudentHealthChanged}:{
  workspaceId:string;campus:string;student:string;onStudentHealthChanged:()=>void;
}) {
  const [view,setView]=useState<'profile'|'alerts'>('profile');
  return <>
    <nav className="arts-assets-tabs health-profile-tabs" aria-label="Student health views">
      <button type="button" className="button" aria-pressed={view==='profile'} onClick={()=>setView('profile')}>Health profile</button>
      <button type="button" className="button" aria-pressed={view==='alerts'} onClick={()=>setView('alerts')}>Care alerts</button>
    </nav>
    {view==='profile'?<StaffProfileContent workspaceId={workspaceId} campus={campus} student={student} onStudentHealthChanged={onStudentHealthChanged}/>
      :<StaffCareAlerts workspaceId={workspaceId} campus={campus} student={student} onChanged={onStudentHealthChanged}/>}
  </>;
}

function StaffProfileContent({workspaceId,campus,student,onStudentHealthChanged}:{
  workspaceId:string;campus:string;student:string;onStudentHealthChanged:()=>void;
}) {
  const resource=useAcademicResource<HealthProfileResponse>(
    staffEndpoint+'?'+new URLSearchParams({workspaceId,campus,student}),
  );
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState('');
  const [message,setMessage]=useState('');
  const profile=resource.data?.profile;

  async function verifyContact(contact:number,verified:boolean) {
    if(saving||!profile)return;
    setSaving(true);
    setSaveError('');
    setMessage('');
    try {
      await academicRequest(staffEndpoint,{
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campus,student,revision:profile.revision,contact,verified}),
      });
      setMessage(verified?'Emergency contact verified.':'Emergency contact marked unverified.');
      resource.reload();
      onStudentHealthChanged();
    } catch(error) {
      setSaveError(error instanceof Error?error.message:'The contact verification could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <ProfileError error={resource.error} onRetry={resource.reload}/>
    {saveError&&<p role="alert" className="error">{saveError}</p>}
    {message&&<p role="status">{message}</p>}
    {resource.loading&&<AppLoading label="Loading health profile…"/>}
    {resource.data&&(profile?<ProfileDetails profile={profile} onVerify={verifyContact} saving={saving}/>
      :<p>No health profile has been submitted for this child.</p>)}
    {resource.data&&<button type="button" className="button" disabled={saving} onClick={()=>{
      setSaveError('');setMessage('');resource.reload();
    }}>Refresh profile</button>}
  </>;
}
