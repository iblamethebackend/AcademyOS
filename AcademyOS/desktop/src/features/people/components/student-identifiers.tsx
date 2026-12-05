'use client';

import {useId,useState,type FormEvent} from 'react';
import {
  examSessionLimit,studentIdentifierKinds,studentIdentifierLabels,studentIdentifierLimits,studentIdentifiersPath,
  type StudentIdentifier,type StudentIdentifierKind,type StudentIdentifiers,
} from '@/features/people/lib/student-identifiers';
import {Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function StudentIdentifierSection({workspaceId,studentId}:{workspaceId:string;studentId:string}) {
  const heading = useId();
  const content = useId();
  const [open,setOpen] = useState(false);
  return <section className="student-identity" aria-labelledby={heading} data-ph-no-capture data-ph-no-record>
    <div className="student-identity-heading">
      <h3 id={heading}>Student identifiers</h3>
      <button className="button" type="button" aria-expanded={open} aria-controls={content} onClick={()=>setOpen(!open)}>
        {open?'Hide identifiers':'View identifiers'}
      </button>
    </div>
    <div id={content} hidden={!open}>{open && <StudentIdentifiersPanel workspaceId={workspaceId} studentId={studentId}/>}</div>
  </section>;
}

type Editor = {action:'add'} | {action:'edit'|'remove';record:StudentIdentifier};
type IdentifierChange = Pick<StudentIdentifier,'kind'|'session'> & {value:string|null;expected:string|null};

function StudentIdentifiersPanel({workspaceId,studentId}:{workspaceId:string;studentId:string}) {
  const query = new URLSearchParams({workspaceId,studentId});
  const resource = useAcademicResource<StudentIdentifiers>(studentIdentifiersPath+'?'+query);
  const [editor,setEditor] = useState<Editor>();
  const [kind,setKind] = useState<StudentIdentifierKind>('board_roll');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const records = resource.data?.records;

  function open(next?:Editor) {
    setError('');
    setEditor(next);
    setKind(next && next.action!=='add'?next.record.kind:'board_roll');
  }

  async function save(change:IdentifierChange) {
    if (busy || !records) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await academicRequest(studentIdentifiersPath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,studentId,...change}),
      });
      open();
      setMessage(change.value===null?'Identifier removed.':'Identifier saved.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The identifier could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const editing = editor && editor.action!=='add' ? editor.record : undefined;
  const addKinds = studentIdentifierKinds.filter(option=>option==='board_roll' || !records?.some(item=>item.kind===option));

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void save({
      kind,session:editing?.session ?? String(fields.get('session') ?? '').trim(),
      value:String(fields.get('value') ?? '').trim(),expected:editing?.revision ?? null,
    });
  }

  return <>
    {message && <p role="status">{message}</p>}
    {resource.loading && <AppLoading label="Loading identifiers…"/>}
    {resource.error && <p role="alert">{resource.error}{' '}
      <button className="text-button" type="button" onClick={resource.reload}>Retry</button>
    </p>}
    {records && <>
      {records.length ? <ul className="student-register-list student-identity-list">
        {records.map(item=><li key={item.kind+'|'+item.session}>
          <div>
            <strong>{studentIdentifierLabels[item.kind]}</strong>
            {item.session && <span className="student-register-meta">{item.session}</span>}
            <span className="student-identity-value">{item.value}</span>
          </div>
          <div className="student-register-controls">
            <button className="text-button" type="button" disabled={busy}
              aria-label={'Edit '+studentIdentifierLabels[item.kind]+(item.session?' for '+item.session:'')}
              onClick={()=>open({action:'edit',record:item})}>Edit</button>
            <button className="text-button" type="button" disabled={busy}
              aria-label={'Remove '+studentIdentifierLabels[item.kind]+(item.session?' for '+item.session:'')}
              onClick={()=>open({action:'remove',record:item})}>Remove</button>
          </div>
        </li>)}
      </ul> : <p>No identifiers recorded.</p>}
      {!editor && <button className="button" type="button" onClick={()=>open({action:'add'})}>Add identifier</button>}
      {editor?.action==='remove' && <div className="student-identity-editor">
        <p>Remove {studentIdentifierLabels[editor.record.kind]}{editor.record.session?' for '+editor.record.session:''} from this record?</p>
        <div className="student-register-controls">
          <button className="button" type="button" disabled={busy} onClick={()=>open()}>Cancel</button>
          <button className="button" type="button" disabled={busy} onClick={()=>void save({
            kind:editor.record.kind,session:editor.record.session,value:null,expected:editor.record.revision,
          })}>{busy?'Removing…':'Remove identifier'}</button>
        </div>
      </div>}
      {editor && editor.action!=='remove' && <form className="student-identity-editor" autoComplete="off"
        key={editing?.revision ?? 'add'} onSubmit={submit}>
        {editing ? <p><strong>{studentIdentifierLabels[kind]}</strong>{editing.session?' · '+editing.session:''}</p>
          : <Field label="Identifier type">
            <select value={kind} onChange={event=>setKind(event.currentTarget.value as StudentIdentifierKind)} disabled={busy}>
              {addKinds.map(option=><option key={option} value={option}>{studentIdentifierLabels[option]}</option>)}
            </select>
          </Field>}
        {kind==='board_roll' && !editing && <Field label="Exam session">
          <input name="session" maxLength={examSessionLimit} placeholder="e.g. Class 10 · March 2026" required disabled={busy}/>
        </Field>}
        <Field label={studentIdentifierLabels[kind]}
          hint={kind==='apaar'?'Enter the 12 digits on the student’s issued APAAR ID.':undefined}>
          <input key={kind} name="value" defaultValue={editing?.value ?? ''} maxLength={studentIdentifierLimits[kind]}
            inputMode={kind==='board_roll'?'text':'numeric'} pattern={kind==='apaar'?'[0-9]{12}':kind==='pen'?'[0-9]+':undefined}
            disabled={busy} spellCheck={false} required/>
        </Field>
        <div className="student-register-controls">
          <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':'Save identifier'}</button>
          <button className="button" type="button" disabled={busy} onClick={()=>open()}>Cancel</button>
        </div>
      </form>}
      {error && <p role="alert" className="error">{error}{' '}
        <button className="text-button" type="button" onClick={()=>{open();resource.reload()}}>Reload identifiers</button>
      </p>}
    </>}
  </>;
}
