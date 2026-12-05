'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  pickupNameLimit,pickupRelationshipLimit,type FamilyPickup,
  type PickupCheck,type PickupPerson,type PickupStudent,type PickupStudentSearch,
} from '@/features/front-office/lib/authorised-pickup';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './authorised-pickup.css';

const familyEndpoint='/api/family/authorised-pickup';
const staffEndpoint='/api/staff/authorised-pickup';
const expiryFormat={day:'numeric',month:'short',year:'numeric'} as const;

function PickupPersonDetails({person}:{person:PickupPerson}) {
  return <div>
    <h3>{person.name}</h3>
    <p>{person.relationship}</p>
    <p>{person.expiresOn?<>Through <time dateTime={person.expiresOn}>{dateLabel(person.expiresOn,expiryFormat)}</time></>:'Until revoked'}</p>
  </div>;
}

export function FamilyAuthorisedPickup({link,child}:{link:string;child:string}) {
  const register=useAcademicResource<FamilyPickup>(familyEndpoint+'?'+new URLSearchParams({link}),true);
  const [editor,setEditor]=useState<{action:'add'}|{action:'revoke';person:PickupPerson}>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const button=useRef<HTMLButtonElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const submission=useRef<{key:string;id:string}>(null);

  function open(trigger:HTMLButtonElement,person?:PickupPerson) {
    button.current=trigger;
    submission.current=null;
    setError('');setMessage('');
    setEditor(person?{action:'revoke',person}:{action:'add'});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor||busy) return;
    const fields=new FormData(event.currentTarget);
    const name=String(fields.get('name')??'').trim();
    const relationship=String(fields.get('relationship')??'').trim();
    const expiresOn=fields.get('expiresOn')||null;
    if (editor.action==='add'&&(!name||!relationship)) {
      setError('Enter the pickup person’s full name and relationship.');
      return;
    }
    const key=JSON.stringify({name,relationship,expiresOn});
    if (editor.action==='add'&&submission.current?.key!==key) submission.current={key,id:crypto.randomUUID()};
    setBusy(true);setError('');
    try {
      await academicRequest(familyEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        link,action:editor.action,id:editor.action==='revoke'?editor.person.id:submission.current?.id,
        name,relationship,expiresOn,
      })});
      setMessage(editor.action==='add'?'Pickup permission added.':'Pickup permission revoked.');
      setEditor(undefined);
      register.reload();
      if (editor.action==='revoke') requestAnimationFrame(()=>heading.current?.focus());
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The pickup permission could not be saved.');
    } finally {setBusy(false)}
  }

  return <section id="family-authorised-pickup" className="family-panel authorised-pickup-panel" aria-labelledby="family-pickup-title"
    data-ph-no-capture data-ph-no-record>
    <div className="pickup-row">
      <h2 id="family-pickup-title" ref={heading} tabIndex={-1}>Authorised pickup</h2>
      {register.data&&<button className="button primary" type="button" disabled={register.loading}
        onClick={event=>open(event.currentTarget)}>Add pickup person</button>}
    </div>
    {message&&<p role="status">{message}</p>}
    {register.loading&&!register.data&&<AppLoading label="Loading pickup permissions…"/>}
    {register.error&&<p className="error" role="alert">{register.error} <button className="text-button"
      type="button" onClick={register.reload}>Retry</button></p>}
    {register.data&&(register.data.people.length?<ul className="pickup-list">
      {register.data.people.map(person=><li className="pickup-row" key={person.id}>
        <PickupPersonDetails person={person}/>
        <button className="button" type="button" disabled={register.loading} aria-label={'Revoke pickup permission for '+person.name}
          onClick={event=>open(event.currentTarget,person)}>Revoke</button>
      </li>)}
    </ul>:<p>No pickup permissions for {child}.</p>)}
    {editor&&<Modal title={editor.action==='add'?'Add pickup person':'Revoke pickup permission'} eyebrow=""
      className="pickup-dialog" returnFocus={button} closeOnBackdrop={!busy} onClose={()=>{if(!busy)setEditor(undefined)}}>
      <form className="modal-body pickup-form" onSubmit={save} data-ph-no-capture data-ph-no-record>
        {editor.action==='add'?<>
          <p>Who can collect <strong>{child}</strong>?</p>
          <Field label="Full name"><input name="name" required maxLength={pickupNameLimit} disabled={busy}/></Field>
          <Field label="Relationship to the child"><input name="relationship" required maxLength={pickupRelationshipLimit}
            placeholder="For example, aunt" disabled={busy}/></Field>
          <Field label="Expiry date (optional)" hint="Leave blank to allow pickup until revoked.">
            <input name="expiresOn" type="date" min={register.data?.today} max="2100-12-31" disabled={busy}/>
          </Field>
        </>:<p>Remove <strong>{editor.person.name}</strong> from {child}’s authorised pickup list?</p>}
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={busy} onClick={()=>setEditor(undefined)}>Cancel</button>
          <button className={'button '+(editor.action==='revoke'?'danger':'primary')} type="submit" disabled={busy}>
            {busy?'Saving…':editor.action==='add'?'Add person':'Revoke permission'}
          </button>
        </div>
      </form>
    </Modal>}
  </section>;
}

export function FrontOfficeAuthorisedPickup({workspaceId}:{workspaceId:string}) {
  const [results,setResults]=useState<PickupStudentSearch>();
  const [selected,setSelected]=useState<PickupStudent>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);

  async function search(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const query=String(new FormData(event.currentTarget).get('query')??'').trim();
    if (query.length<2) {setError('Enter at least two characters.');return}
    setBusy(true);setError('');setResults(undefined);
    try {
      setResults(await academicRequest<PickupStudentSearch>(staffEndpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),
        body:JSON.stringify({workspaceId,query}),
      }));
    } catch (caught) {
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Student search timed out. Try again.');
    } finally {setBusy(false)}
  }

  return <section id="staff-authorised-pickup" className="staff-card authorised-pickup-panel" aria-labelledby="staff-pickup-title"
    data-ph-no-capture data-ph-no-record>
    <h2 id="staff-pickup-title">Authorised pickup</h2>
    <p>Look up a student to see who their family has authorised to collect them before you release them.</p>
    <form className="pickup-search" onSubmit={search}>
      <Field label="Student name or admission number"><input type="search" name="query" required minLength={2} maxLength={100}
        autoComplete="off" disabled={busy}/></Field>
      <button className="button primary" type="submit" disabled={busy}>{busy?'Searching…':'Find student'}</button>
    </form>
    {busy&&<AppLoading label="Searching assigned campuses…"/>}
    {error&&<p className="error" role="alert">{error}</p>}
    {results&&(results.students.length?<ul className="pickup-list">
      {results.students.map(student=><li key={student.id} className="pickup-row">
        <div><h3>{student.name}</h3><p>{[student.admissionNo,student.campus].filter(Boolean).join(' · ')}</p></div>
        <button className="button" type="button" aria-label={'Check pickup permissions for '+student.name}
          onClick={event=>{trigger.current=event.currentTarget;setSelected(student)}}>Check permissions</button>
      </li>)}
    </ul>:<p>{results.campusMissing?'Ask your School Admin to assign you to a campus.':'No students found at your assigned campuses.'}</p>)}
    {results?.hasMore&&<p>More students match. Search by admission number to narrow the list.</p>}
    {selected&&<PickupCheckDialog workspaceId={workspaceId} studentId={selected.id} returnFocus={trigger}
      onClose={()=>setSelected(undefined)}/>}
  </section>;
}

function PickupCheckDialog({workspaceId,studentId,returnFocus,onClose}:{
  workspaceId:string;studentId:string;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;
}) {
  const {data,error,loading,reload}=useAcademicResource<PickupCheck>(
    staffEndpoint+'?'+new URLSearchParams({workspaceId,studentId}),
  );
  useEffect(()=>{
    function refresh() {if(document.visibilityState==='visible')reload()}
    const timer=window.setInterval(refresh,30000);
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    window.addEventListener('offline',reload);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('online',refresh);
      window.removeEventListener('offline',reload);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[reload]);
  return <Modal title="Pickup permissions" eyebrow="" className="pickup-dialog" returnFocus={returnFocus} onClose={onClose}>
    <div className="modal-body pickup-form" data-ph-no-capture data-ph-no-record>
      {loading&&<AppLoading label="Checking current pickup permissions…"/>}
      {error&&<p className="error" role="alert">{error} <button className="text-button" type="button" onClick={reload}>Retry</button></p>}
      {data&&<>
        <div className="pickup-row">
          <div><h3>{data.student.name}</h3><p>{[data.student.admissionNo,data.student.campus].filter(Boolean).join(' · ')}</p></div>
          <Badge tone="neutral">{data.people.length} authorised</Badge>
        </div>
        {data.people.length?<ul className="pickup-list">
          {data.people.map(person=><li key={person.id}><PickupPersonDetails person={person}/></li>)}
        </ul>:<p>There are no current pickup permissions for this student.</p>}
        <div className="pickup-row">
          <p>Checked <time dateTime={data.checkedAt}>{new Intl.DateTimeFormat('en-IN',{
            hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:data.timezone,
          }).format(new Date(data.checkedAt))}</time></p>
          <button type="button" className="button" onClick={reload}>Refresh permissions</button>
        </div>
      </>}
    </div>
  </Modal>;
}
