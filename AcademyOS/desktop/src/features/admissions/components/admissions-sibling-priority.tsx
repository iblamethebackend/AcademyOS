import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {admissionSiblingPath,type AdmissionSiblingConfirmation} from '@/features/admissions/lib/admission-sibling-priority';
import {studentRegisterPath,studentRegisterSearchLimit,type StudentRegisterRow,type StudentRegisterSearch} from '@/features/people/lib/student-register';
import {SiblingPriorityBadge} from './sibling-priority-badge';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

export function AdmissionsSiblingPriority({workspaceId,admissionId,applicant,refresh}:{
  workspaceId:string;admissionId:string;applicant:string;refresh:()=>void;
}) {
  const params = new URLSearchParams({workspaceId,admissionId});
  const confirmation = useAcademicResource<AdmissionSiblingConfirmation>(admissionSiblingPath+'?'+params,true);
  const data = confirmation.data;
  const [edit,setEdit] = useState<'confirm'|'clear'>();
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');

  function choose(action?:'confirm'|'clear') {
    setError('');
    setEdit(action);
  }

  async function save(studentId?:string) {
    if (busy || confirmation.loading || !data?.canEdit || !edit) return;
    setBusy(true);setError('');setNotice('');
    try {
      await academicRequest(admissionSiblingPath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,admissionId,revision:data.revision,action:edit,studentId,relationshipConfirmed:edit==='confirm'}),
      });
      setNotice(edit==='confirm'?'Sibling priority confirmed.':'Sibling priority cleared.');
      choose();
      confirmation.reload();
      refresh();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'Sibling confirmation could not be saved.');
    } finally {setBusy(false)}
  }

  return <section className="admissions-sibling" aria-label="Sibling priority" data-ph-no-capture data-ph-no-record>
    <div className="admissions-actions">
      <h3>Enrolled sibling</h3>
      <SiblingPriorityBadge status={data?.status}/>
    </div>
    {notice && <p role="status">{notice}</p>}
    {confirmation.loading && !data && <AppLoading label="Loading sibling confirmation…"/>}
    {confirmation.error && <p role="alert">{confirmation.error}{' '}
      <button type="button" className="text-button" onClick={confirmation.reload}>Retry</button>
    </p>}
    {data && <>
      {data.sibling && <p><strong>{data.sibling.name}</strong> · {data.sibling.admissionNo} · {data.sibling.className || data.sibling.grade} · {data.sibling.campus}</p>}
      {data.status==='needs_recheck' && <p>The confirmed student no longer appears on the enrolled roster.</p>}
      {!data.status && <p>No enrolled sibling confirmed.</p>}
      {data.campusMissing && <p>Ask your School Admin to assign you to a campus to confirm siblings.</p>}
      {data.canEdit && <div className="admissions-actions">
        <button type="button" className="button" disabled={confirmation.loading || !!confirmation.error}
          onClick={()=>choose('confirm')}>{data.status?'Change confirmed sibling':'Confirm enrolled sibling'}</button>
        {data.status && <button type="button" className="text-button" disabled={confirmation.loading || !!confirmation.error}
          onClick={()=>choose('clear')}>Clear sibling priority</button>}
      </div>}
    </>}
    {edit && <Modal title={edit==='confirm'?'Confirm enrolled sibling':'Clear sibling priority'} eyebrow=""
      onClose={()=>{if (!busy) choose()}} closeOnBackdrop={!busy}>
      <div className="modal-body admissions-form admissions-sibling-dialog" data-ph-no-capture data-ph-no-record>
        {edit==='confirm'
          ? <><p>Choose the enrolled sibling of <strong>{applicant}</strong>.</p>
            <EnrolledSiblingPicker workspaceId={workspaceId} busy={busy} onConfirm={id=>void save(id)} onCancel={()=>choose()}/></>
          : <>
            <p>Clear the sibling priority flag for <strong>{applicant}</strong>?</p>
            <div className="form-actions">
              <button type="button" className="button" disabled={busy} onClick={()=>choose()}>Keep priority</button>
              <button type="button" className="button primary" disabled={busy} onClick={()=>void save()}>
                {busy?'Saving…':'Clear sibling priority'}
              </button>
            </div>
          </>}
        {error && <p role="alert" className="error">{error}{' '}
          <button type="button" className="text-button" onClick={()=>{choose();confirmation.reload();refresh()}}>Reload application</button>
        </p>}
      </div>
    </Modal>}
  </section>;
}

function EnrolledSiblingPicker({workspaceId,busy,onConfirm,onCancel}:{
  workspaceId:string;busy:boolean;onConfirm:(id:string)=>void;onCancel:()=>void;
}) {
  const [term,setTerm] = useState('');
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState<StudentRegisterRow>();
  const [confirmed,setConfirmed] = useState(false);
  const results = useAcademicResource<StudentRegisterSearch>(term
    ? studentRegisterPath+'?'+new URLSearchParams({workspaceId,q:term,page:String(page)})
    : undefined);

  function resetSelection() {
    setSelected(undefined);setConfirmed(false);
  }

  function search(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    if (query && query===term && page===0) results.reload();
    setTerm(query);setPage(0);resetSelection();
  }

  return <>
    <form className="admissions-sibling-search" onSubmit={search} role="search" aria-label="Find an enrolled sibling">
      <Field label="Find an enrolled sibling">
        <input type="search" name="q" placeholder="Name, admission number or SR number"
          maxLength={studentRegisterSearchLimit} required disabled={busy}/>
      </Field>
      <button type="submit" className="button" disabled={busy}>Search</button>
    </form>
    {results.loading && <AppLoading label="Searching assigned campuses…"/>}
    {results.error && <p role="alert">{results.error}{' '}
      <button type="button" className="text-button" onClick={results.reload}>Retry</button>
    </p>}
    {results.data && (results.data.students.length ? <ul className="admissions-sibling-matches">
      {results.data.students.map(student=><li key={student.id}>
        <div><strong>{student.name}</strong><span>{student.admissionNo} · {student.className || student.grade} · {student.campus}</span></div>
        <button type="button" className="button" disabled={busy} aria-pressed={selected?.id===student.id}
          aria-label={'Select '+student.name} onClick={()=>{setSelected(student);setConfirmed(false)}}>
          {selected?.id===student.id?'Selected':'Select'}
        </button>
      </li>)}
    </ul> : <p>No enrolled students match this search at your assigned campuses.</p>)}
    {(page>0 || results.data?.hasMore) && <nav className="admissions-actions" aria-label="Sibling search pages">
      <button type="button" className="button" disabled={!page || busy || results.loading}
        onClick={()=>{setPage(page-1);resetSelection()}}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!results.data?.hasMore || busy || results.loading}
        onClick={()=>{setPage(page+1);resetSelection()}}>Next</button>
    </nav>}
    {selected && <label className="admissions-confirmation">
      <input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.currentTarget.checked)} disabled={busy}/>
      <span>I verified that <strong>{selected.name}</strong> is the applicant’s sibling.</span>
    </label>}
    <div className="form-actions">
      <button type="button" className="button" onClick={onCancel} disabled={busy}>Cancel</button>
      <button type="button" className="button primary" disabled={busy || !confirmed || !selected || results.loading || !!results.error}
        onClick={()=>{if (selected && confirmed) onConfirm(selected.id)}}>
        {busy?'Saving…':'Confirm sibling priority'}
      </button>
    </div>
  </>;
}
