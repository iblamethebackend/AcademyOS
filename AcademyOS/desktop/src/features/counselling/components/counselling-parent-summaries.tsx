'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import type {CounsellingCase,CounsellingPage} from '@/features/counselling/lib/counselling';
import {
  parentSummaryLimits,staffParentSummariesEndpoint as endpoint,
  type ParentSummaryRecipient,type StaffParentSummary,type StaffParentSummaryDetail,
} from '@/features/counselling/lib/counselling-parent-summaries';
import {CounsellingError,CounsellingPages,counsellingUrl,saveCounselling} from './counselling-controls';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';
import {dateFormat} from '@/shared/lib/dates';

const sentOn = (value:string) => dateFormat('en-IN',{dateStyle:'medium'}).format(new Date(value));

export function CounsellingParentSummaries({workspaceId}:{workspaceId:string}) {
  const [page,setPage] = useState(0);
  const [editor,setEditor] = useState<string>();
  const [selected,setSelected] = useState<string>();
  const [message,setMessage] = useState('');
  const shareButton = useRef<HTMLButtonElement>(null);
  const closeFocus = useRef<HTMLButtonElement>(null);
  const resource = useAcademicResource<CounsellingPage<StaffParentSummary>>(
    counsellingUrl(endpoint,workspaceId,{page:String(page)}));

  function updated(message:string) {
    setEditor(undefined);
    setSelected(undefined);
    setPage(0);
    setMessage(message);
    resource.reload();
  }

  return <section className="counselling-workspace" aria-labelledby="parent-summary-staff-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading">
      <div><h3 id="parent-summary-staff-title">Parent summaries</h3><p>Share a separate update with selected parents.</p></div>
      <button ref={shareButton} className="button primary" type="button" onClick={()=>{
        setMessage('');setEditor(crypto.randomUUID());
      }}>Write a summary</button>
    </header>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {message&&<p role="status" className="counselling-message">{message}</p>}
    {resource.loading&&<p role="status" className="counselling-message">Loading parent summaries…</p>}
    {resource.data?.records.length===0&&<p className="counselling-message">No parent summaries shared yet.</p>}
    {!!resource.data?.records.length&&<ul className="counselling-rows" aria-label="Shared summaries">
      {resource.data.records.map(item=><li className="counselling-row" key={item.id}>
        <div><h3>{item.title}</h3>
          <p>{item.studentName} · <time dateTime={item.publishedAt}>{sentOn(item.publishedAt)}</time></p></div>
        <div className="counselling-actions">
          <span className="counselling-status">{item.withdrawn?'Withdrawn':'Shared'}</span>
          <button type="button" className="button" aria-label={'Review '+item.title} onClick={event=>{
            closeFocus.current=event.currentTarget;setMessage('');setSelected(item.id);
          }}>Review</button>
        </div>
      </li>)}
    </ul>}
    <CounsellingPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading} onChange={setPage}/>
    {editor&&<Modal title="Write a parent summary" eyebrow="" className="counselling-dialog" returnFocus={shareButton} onClose={()=>setEditor(undefined)}>
      <ParentSummaryForm workspaceId={workspaceId} id={editor} onSaved={()=>updated('Summary shared in Parent Home.')}/>
    </Modal>}
    {selected&&<Modal title="Parent summary" eyebrow="" className="counselling-dialog" returnFocus={closeFocus} onClose={()=>setSelected(undefined)}>
      <SummaryReview workspaceId={workspaceId} id={selected} onWithdrawn={()=>updated('Summary withdrawn from Parent Home.')}/>
    </Modal>}
  </section>;
}

function ParentSummaryForm({workspaceId,id,onSaved}:{workspaceId:string;id:string;onSaved:()=>void}) {
  const fieldId = useId();
  const [student,setStudent] = useState('');
  const [selected,setSelected] = useState<string[]>([]);
  const [page,setPage] = useState(0);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const cases = useAcademicResource<CounsellingPage<CounsellingCase>>(
    counsellingUrl('/api/staff/counselling',workspaceId,{view:'caseload',page:String(page)}));
  const recipients = useAcademicResource<ParentSummaryRecipient[]>(student
    ? counsellingUrl(endpoint,workspaceId,{studentId:student}) : undefined);
  const canShare = !busy && !!recipients.data && selected.length>0 && selected.every(id=>recipients.data!.some(item=>item.id===id));

  function changeStudent(value:string) {
    setStudent(value);setSelected([]);setError('');
  }

  async function share(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canShare) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id,action:'share',studentId:student,recipients:selected,
        title:form.get('title'),body:form.get('summary')});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The summary could not be shared.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="counselling-form" onSubmit={share} autoComplete="off" data-ph-no-capture data-ph-no-record>
    <p className="counselling-message">Write only what the selected parents should see in Parent Home.</p>
    <CounsellingError error={cases.error} retry={cases.reload}/>
    {cases.loading&&<AppLoading label="Loading your caseload…"/>}
    {cases.data?.records.length===0&&<p>No students are assigned on this page.</p>}
    <fieldset disabled={busy||!cases.data?.records.length}>
      <div className="counselling-field">
        <label htmlFor={fieldId}>Student</label>
        <select id={fieldId} required value={student} onChange={event=>changeStudent(event.target.value)}>
          <option value="">Choose a student in your caseload</option>
          {cases.data?.records.map(item=><option value={item.id} key={item.id}>
            {item.studentName}{item.reference?' ('+item.reference+')':''}
          </option>)}
        </select>
      </div>
      <CounsellingPages page={page} hasMore={cases.data?.hasMore} disabled={busy||cases.loading}
        onChange={next=>{changeStudent('');setPage(next)}}/>
      <CounsellingError error={recipients.error} retry={recipients.reload}/>
      {recipients.loading&&<AppLoading label="Loading linked parents…"/>}
      {recipients.data?.length===0&&<p>No active parent links for this student. Check with your school office.</p>}
      {!!recipients.data?.length&&<fieldset className="counselling-choice-group">
        <legend>Share with</legend>
        <div className="counselling-checkboxes">
          {recipients.data.map(item=>{
            const checked=selected.includes(item.id);
            return <label key={item.id}><input type="checkbox" checked={checked} onChange={event=>{
              setSelected(event.target.checked?[...selected,item.id]:selected.filter(id=>id!==item.id));
            }}/><span>{item.email}</span></label>;
          })}
        </div>
      </fieldset>}
      <label>Title<input name="title" type="text" required maxLength={parentSummaryLimits.title}/></label>
      <label>Summary for parents<textarea name="summary" required maxLength={parentSummaryLimits.body}/></label>
    </fieldset>
    <CounsellingError error={error}/>
    <div className="counselling-actions">
      <button className="button primary" type="submit" disabled={!canShare}>{busy?'Sharing…':'Share summary'}</button>
      {error&&<button className="button" type="button" onClick={()=>{setSelected([]);recipients.reload();setError('')}}>Refresh recipients</button>}
    </div>
  </form>;
}

function SummaryReview({workspaceId,id,onWithdrawn}:{workspaceId:string;id:string;onWithdrawn:()=>void}) {
  const detail = useAcademicResource<StaffParentSummaryDetail>(counsellingUrl(endpoint,workspaceId,{id}));
  const [confirm,setConfirm] = useState(false);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const data = detail.data;

  async function withdraw() {
    if (busy) return;
    setBusy(true);setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id,action:'withdraw'});
      onWithdrawn();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The summary could not be withdrawn.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={detail.error} retry={detail.reload}/>
    {detail.loading&&<AppLoading label="Opening the parent summary…"/>}
    {data&&<>
      <div><h3 className="counselling-header">{data.title}</h3>
        <p>{data.studentName} · {sentOn(data.publishedAt)}{data.withdrawn?' · Withdrawn':''}</p>
        <p className="counselling-note">{data.body}</p></div>
      {!!data.recipients.length&&<div><strong>Recipients</strong>
        <ul>{data.recipients.map(item=><li key={item.email}>{item.email}{item.active?'':' (link inactive)'}</li>)}</ul>
      </div>}
      <CounsellingError error={error}/>
      {!data.withdrawn&&(confirm ? <div className="counselling-workspace">
        <p className="counselling-message">Withdraw this summary from all selected parents’ portals?</p>
        <div className="counselling-actions">
          <button className="button danger" type="button" disabled={busy} onClick={()=>void withdraw()}>{busy?'Withdrawing…':'Confirm withdrawal'}</button>
          <button className="button" type="button" disabled={busy} onClick={()=>setConfirm(false)}>Keep summary</button>
        </div>
      </div> : <div><button className="button" type="button" onClick={()=>setConfirm(true)}>Withdraw summary</button></div>)}
    </>}
  </div>;
}
