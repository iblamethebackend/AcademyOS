'use client';

import {useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  guardianLinkLabels,srNumberLimit,studentRegisterPath,studentRegisterSearchLimit,
  type StudentRegisterAction,type StudentRegisterRecord,type StudentRegisterRow,type StudentRegisterSearch,
} from '@/features/people/lib/student-register';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {StudentIdentifierSection} from './student-identifiers';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './student-master-register.css';
import {AppLoading} from '@/shared/ui/workspace-data';

function registerUrl(workspaceId:string,params:Record<string,string>) {
  return studentRegisterPath+'?'+new URLSearchParams({workspaceId,...params});
}

function RegisterSearch({label,onSearch}:{label:string;onSearch:(query:string)=>void}) {
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim());
  }
  return <form className="student-register-controls" role="search" aria-label={label} onSubmit={submit}>
    <Field label={label}>
      <input type="search" name="q" maxLength={studentRegisterSearchLimit} placeholder="Name, admission number or SR number"/>
    </Field>
    <button className="button" type="submit">Search</button>
  </form>;
}

function RegisterPages({page,hasMore,loading,setPage}:{
  page:number;hasMore:boolean;loading:boolean;setPage:(page:number)=>void;
}) {
  if (!page && !hasMore) return null;
  return <nav className="student-register-controls" aria-label="Student results pages">
    <button className="button" type="button" disabled={page===0 || loading} onClick={()=>setPage(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={!hasMore || loading} onClick={()=>setPage(page+1)}>Next</button>
  </nav>;
}

function StudentLocation({student}:{student:Pick<StudentRegisterRow,'className'|'grade'|'campus'>}) {
  return <span className="student-register-meta">{student.className || student.grade} · {student.campus}</span>;
}

export function StudentMasterRegister({workspaceId,campuses}:{
  workspaceId:string;campuses:StudentRegisterSearch['campuses'];
}) {
  const [term,setTerm] = useState('');
  const [campus,setCampus] = useState('');
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState<Pick<StudentRegisterRow,'id'|'name'>>();
  const trigger = useRef<HTMLButtonElement>(null);
  const result = useAcademicResource<StudentRegisterSearch>(registerUrl(workspaceId,{
    q:term,page:String(page),...(campus ? {campus} : {}),
  }),true);
  const data = result.data;

  return <section className="staff-card student-register" id="student-master-register" aria-labelledby="student-register-title"
    data-ph-no-capture data-ph-no-record>
    <h2 id="student-register-title">Student Master Register</h2>
    <p>Every enrolled student with their admission and SR numbers. Open a record to see or update their details.</p>
    <div className="student-register-controls">
      <RegisterSearch label="Search enrolled students" onSearch={query=>{
        if (query===term && !page) result.reload();
        setTerm(query);setPage(0);
      }}/>
      {campuses.length>1 && <Field label="Campus">
        <select value={campus} onChange={event=>{setCampus(event.currentTarget.value);setPage(0)}}>
          <option value="">All assigned campuses</option>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
    </div>
    {result.loading && <AppLoading label="Loading student records…"/>}
    {result.error && <p role="alert">{result.error} <button type="button" className="text-button" onClick={result.reload}>Retry</button></p>}
    {data && !data.campuses.length && <p>Ask your School Admin to assign you to a campus.</p>}
    {data && data.campuses.length>0 && (data.students.length ? <ul className="student-register-list">
      {data.students.map(student=><li key={student.id}>
        <div>
          <strong>{student.name}</strong>
          <StudentLocation student={student}/>
        </div>
        <dl className="student-register-numbers">
          <div><dt>Admission number</dt><dd>{student.admissionNo}</dd></div>
          <div><dt>SR number</dt><dd>{student.srNumber || 'Not set'}</dd></div>
        </dl>
        <button className="button" type="button" aria-label={'Open record for '+student.name} onClick={event=>{
          trigger.current=event.currentTarget;
          setSelected({id:student.id,name:student.name});
        }}>Open record</button>
      </li>)}
    </ul> : <p>{term?'No enrolled students match this search.':'No enrolled students at the selected campuses.'}</p>)}
    <RegisterPages page={page} hasMore={!!data?.hasMore} loading={result.loading} setPage={setPage}/>
    {selected && <StudentRegisterDetails key={selected.id} workspaceId={workspaceId} student={selected} trigger={trigger}
      onClose={()=>setSelected(undefined)} onSaved={result.reload}/>}
  </section>;
}

function StudentRegisterDetails({workspaceId,student,trigger,onClose,onSaved}:{
  workspaceId:string;student:Pick<StudentRegisterRow,'id'|'name'>;trigger:RefObject<HTMLButtonElement|null>;
  onClose:()=>void;onSaved:()=>void;
}) {
  const record = useAcademicResource<StudentRegisterRecord>(registerUrl(workspaceId,{studentId:student.id}),true);
  const [edit,setEdit] = useState<'sr'|'sibling'>();
  const [remove,setRemove] = useState<StudentRegisterRecord['siblings'][number]>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const data = record.data;
  const canEdit = !record.loading && !record.error && !busy;

  function reset() {
    setEdit(undefined);setRemove(undefined);setError('');
  }

  async function save(values:StudentRegisterAction) {
    if (!canEdit) return;
    setBusy(true);setError('');setMessage('');
    try {
      await academicRequest(studentRegisterPath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,studentId:student.id,...values}),
      });
      setMessage(values.action==='set_sr'?'SR number saved.':values.action==='link_sibling'?'Sibling linked.':'Sibling link removed.');
      reset();record.reload();onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The student record could not be saved.');
    } finally {setBusy(false)}
  }

  const saveError = error && <p role="alert" className="error">{error}{' '}
    <button className="text-button" type="button" onClick={()=>{reset();record.reload()}}>Reload record</button>
  </p>;

  return <Modal title={data?.name ?? student.name} eyebrow="Student record" returnFocus={trigger}
    className="student-register-dialog" closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <div className="modal-body student-register-detail" data-ph-no-capture data-ph-no-record>
      {record.loading && !data && <AppLoading label="Loading student record…"/>}
      {record.error && <p role="alert">{record.error} <button type="button" className="text-button" onClick={record.reload}>Retry</button></p>}
      {message && <p role="status">{message}</p>}
      {data && <>
        <StudentLocation student={data}/>
        <dl className="student-register-numbers">
          <div><dt>Admission number</dt><dd>{data.admissionNo}</dd></div>
          <div><dt>Scholar Register number</dt><dd>{data.srNumber || 'Not set'}</dd></div>
        </dl>
        {edit==='sr' ? <form onSubmit={event=>{
          event.preventDefault();
          const srNumber=String(new FormData(event.currentTarget).get('sr') ?? '').trim();
          if (!srNumber) {setError('Enter a Scholar Register number.');return}
          void save({action:'set_sr',srNumber,previousSr:data.srNumber});
        }}>
          <Field label="Scholar Register number">
            <input name="sr" maxLength={srNumberLimit} defaultValue={data.srNumber ?? ''} disabled={busy} required autoFocus/>
          </Field>
          {saveError}
          <div className="student-register-controls">
            <button type="submit" className="button primary" disabled={!canEdit}>Save SR number</button>
            <button type="button" className="button" disabled={busy} onClick={reset}>Cancel</button>
          </div>
        </form> : <button type="button" className="button" disabled={!canEdit} onClick={()=>{reset();setEdit('sr')}}>
          {data.srNumber?'Edit SR number':'Set SR number'}
        </button>}

        {!record.error && <StudentIdentifierSection workspaceId={workspaceId} studentId={student.id}/>}

        <section aria-labelledby="student-register-guardians">
          <h3 id="student-register-guardians">Guardian links</h3>
          {data.guardians.length ? <ul className="student-register-list">
            {data.guardians.map(guardian=><li key={guardian.email}>
              <span>{guardian.email}</span><Badge tone="neutral">{guardianLinkLabels[guardian.status]}</Badge>
            </li>)}
          </ul> : <p>No guardian links on this record.</p>}
        </section>

        <section aria-labelledby="student-register-siblings">
          <h3 id="student-register-siblings">Siblings</h3>
          {data.siblings.length ? <ul className="student-register-list">
            {data.siblings.map(sibling=><li key={sibling.id}>
              <div><strong>{sibling.name}</strong><StudentLocation student={sibling}/></div>
              <button type="button" className="text-button" disabled={!canEdit}
                aria-label={'Remove sibling link for '+sibling.name} onClick={()=>{reset();setRemove(sibling)}}>Remove link</button>
            </li>)}
          </ul> : <p>No sibling links at your assigned campuses.</p>}
          {remove && <div>
            <p>Remove the sibling link with <strong>{remove.name}</strong>?</p>
            <div className="student-register-controls">
              <button type="button" className="button" disabled={!canEdit} onClick={()=>
                void save({action:'unlink_sibling',siblingId:remove.id})}>Remove sibling link</button>
              <button type="button" className="button" disabled={busy} onClick={reset}>Keep link</button>
            </div>
          </div>}
          {edit!=='sr' && saveError}
          {edit==='sibling' ? <SiblingSearch workspaceId={workspaceId} studentId={student.id} busy={!canEdit}
            onCancel={reset} onLink={siblingId=>void save({action:'link_sibling',siblingId})}/>
            : <button type="button" className="button" disabled={!canEdit} onClick={()=>{reset();setEdit('sibling')}}>Link sibling</button>}
        </section>
      </>}
      {busy && <p role="status">Saving…</p>}
    </div>
  </Modal>;
}

function SiblingSearch({workspaceId,studentId,busy,onCancel,onLink}:{
  workspaceId:string;studentId:string;busy:boolean;onCancel:()=>void;onLink:(id:string)=>void;
}) {
  const [term,setTerm] = useState('');
  const [page,setPage] = useState(0);
  const [candidate,setCandidate] = useState<StudentRegisterRow>();
  const results = useAcademicResource<StudentRegisterSearch>(term ? registerUrl(workspaceId,{
    q:term,page:String(page),excludeStudent:studentId,
  }) : undefined);

  return <div className="student-register-picker">
    <RegisterSearch label="Find an enrolled sibling" onSearch={query=>{
      if (query && query===term && !page) results.reload();
      setTerm(query);setPage(0);setCandidate(undefined);
    }}/>
    {results.loading && <AppLoading label="Searching students…"/>}
    {results.error && <p role="alert">{results.error} <button type="button" className="text-button" onClick={results.reload}>Retry</button></p>}
    {results.data && (results.data.students.length ? <ul className="student-register-list">
      {results.data.students.map(student=><li key={student.id}>
        <div>
          <strong>{student.name}</strong>
          <StudentLocation student={student}/>
          <span className="student-register-meta">{student.admissionNo}</span>
        </div>
        <button type="button" className="button" aria-pressed={candidate?.id===student.id} disabled={busy}
          aria-label={'Select '+student.name} onClick={()=>setCandidate(student)}>
          {candidate?.id===student.id?'Selected':'Select'}
        </button>
      </li>)}
    </ul> : <p>No available students match this search.</p>)}
    <RegisterPages page={page} hasMore={!!results.data?.hasMore} loading={results.loading || busy}
      setPage={next=>{setPage(next);setCandidate(undefined)}}/>
    <div className="student-register-controls">
      <button type="button" className="button primary" disabled={busy || !candidate || results.loading || !!results.error}
        onClick={()=>{if (candidate) onLink(candidate.id)}}>Confirm sibling link</button>
      <button type="button" className="button" disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}
