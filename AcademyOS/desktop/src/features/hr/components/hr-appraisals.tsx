'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {appraisalFilters,type AppraisalFilter,type AppraisalPage,type StaffAppraisal} from '@/features/hr/lib/hr-appraisals';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr/appraisals';
const dateText=(date:string)=>dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
const periodText=(record:StaffAppraisal)=>dateText(record.startsOn)+' – '+dateText(record.endsOn);
type Selection={id:string;name:string};
type Editor=
  | {kind:'create';id:string;staff:Selection;campuses:AppraisalPage['eligibleCampuses']}
  | {kind:'edit'|'finalize'|'read';record:StaffAppraisal};
type Action='save'|'finalize';

export function HrAppraisals({workspaceId,staff,onClearSelection}:{
  workspaceId:string;staff?:Selection;onClearSelection:()=>void;
}) {
  const [filter,setFilter]=useState<AppraisalFilter>('all');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,filter,page:String(page)});
  if(staff)params.set('staff',staff.id);
  const {data,error,loading,reload}=useAcademicResource<AppraisalPage>(endpoint+'?'+params,true);

  return <section id="hr-appraisals" className="arts-assets" aria-labelledby="hr-appraisals-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-appraisals-title">Staff appraisals</h2><p>Record performance feedback and development goals.</p></div>
      {staff&&!!data?.eligibleCampuses.length&&<button type="button" className="button primary"
        onClick={()=>setEditor({kind:'create',id:crypto.randomUUID(),staff,campuses:data.eligibleCampuses})}>New appraisal</button>}
    </header>
    <div className="arts-assets-filters">
      <select aria-label="Appraisal status" value={filter} onChange={event=>{
        setFilter(event.target.value as AppraisalFilter);setPage(0);setMessage('');
      }}>
        {Object.entries(appraisalFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
      {staff?<><span>Showing appraisals for <strong>{staff.name}</strong></span>
        <button type="button" className="text-button" onClick={onClearSelection}>Show all staff</button></>
        :<a className="text-button" href="#hr-register">Choose staff from the register</a>}
    </div>
    {message&&<p role="status" className="arts-assets-message">{message}</p>}
    {error&&<p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Reload appraisals</button></p>}
    {loading&&!data&&<AppLoading label="Loading appraisals…"/>}
    {staff&&data?.assigned&&!data.eligibleCampuses.length&&<p className="arts-assets-message">
      To start an appraisal, choose another active staff member who shares one of your assigned campuses.
    </p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {!data.assigned?'Ask your School Admin to assign you to a campus.'
        :filter==='draft'?'No draft appraisals found.'
        :filter==='finalized'?'No finalized appraisals found.'
        :page>0?'No more appraisals.'
        :'No appraisals recorded yet.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Staff appraisals">
      {data.records.map(record=><li className="arts-asset-row" key={record.id}>
        <div className="arts-asset-main">
          <h3>{record.staffName}</h3>
          <p>{record.campus} · {periodText(record)}</p>
          {record.finalizedOn&&<p>Finalized <time dateTime={record.finalizedOn}>{dateText(record.finalizedOn)}</time></p>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={record.finalizedOn?'sage':'sand'}>{record.finalizedOn?'Finalized':'Draft'}</Badge>
          <button type="button" className="button"
            aria-label={(record.finalizedOn?'View':'Edit')+' appraisal for '+record.staffName}
            onClick={()=>setEditor({kind:record.finalizedOn?'read':'edit',record})}>
            {record.finalizedOn?'View appraisal':'Edit draft'}
          </button>
          {!record.finalizedOn&&!!record.feedback&&!!record.goals&&<button type="button" className="button"
            aria-label={'Finalize appraisal for '+record.staffName}
            onClick={()=>setEditor({kind:'finalize',record})}>Finalize</button>}
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor&&<AppraisalEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)}
      onReload={()=>{setEditor(undefined);reload()}}
      onSaved={action=>{
        setEditor(undefined);setPage(0);setMessage(action==='finalize'?'Appraisal finalized.':'Draft appraisal saved.');
        if(action==='save'&&filter==='finalized')setFilter('all');
        if(action==='finalize'&&filter==='draft')setFilter('finalized');
        reload();
      }}/>}
  </section>;
}

function AppraisalEditor({workspaceId,editor,onClose,onSaved,onReload}:{
  workspaceId:string;editor:Editor;onClose:()=>void;onSaved:(action:Action)=>void;onReload:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const record=editor.kind==='create'?undefined:editor.record;
  const canEdit=editor.kind==='create'||editor.kind==='edit';
  const action=editor.kind==='finalize'?'finalize':'save';
  const title=editor.kind==='read'?'Staff appraisal':editor.kind==='edit'?'Edit appraisal draft'
    :editor.kind==='finalize'?'Finalize appraisal':'New appraisal';
  const name=editor.kind==='create'?editor.staff.name:editor.record.staffName;
  const dismiss=()=>{if(!busy)onClose()};

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||editor.kind==='read')return;
    const fields=new FormData(event.currentTarget);
    const draft=canEdit?{
      startsOn:fields.get('startsOn'),endsOn:fields.get('endsOn'),feedback:fields.get('feedback'),goals:fields.get('goals'),
    }:{};
    const target=editor.kind==='create'?{id:editor.id,staff:editor.staff.id,campus:fields.get('campus'),revision:0}
      :{id:editor.record.id,revision:editor.record.revision};
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,action,...target,...draft})});
      onSaved(action);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save this appraisal.');
    } finally {setBusy(false)}
  }

  return <Modal title={title} className="arts-asset-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{name}</strong>{record&&' · '+record.campus}</p>
        {editor.kind==='create'&&<Field label="Campus"><select name="campus" required defaultValue={
          editor.campuses.length===1?editor.campuses[0].id:''
        }>
          <option value="" disabled>Choose a campus</option>
          {editor.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
        </select></Field>}
        {canEdit?<>
          <div className="arts-asset-fields">
            <Field label="Review period start"><input type="date" name="startsOn" required defaultValue={record?.startsOn}/></Field>
            <Field label="Review period end"><input type="date" name="endsOn" required defaultValue={record?.endsOn}/></Field>
          </div>
          <Field label="Performance feedback"><textarea name="feedback" data-ph-no-capture rows={4} maxLength={2000} defaultValue={record?.feedback}/></Field>
          <Field label="Development goals"><textarea name="goals" data-ph-no-capture rows={4} maxLength={2000} defaultValue={record?.goals}/></Field>
        </>:record&&<>
          <p className="arts-asset-context">{periodText(record)}</p>
          <Field label="Performance feedback"><textarea readOnly data-ph-no-capture rows={4} value={record.feedback}/></Field>
          <Field label="Development goals"><textarea readOnly data-ph-no-capture rows={4} value={record.goals}/></Field>
          {editor.kind==='finalize'&&<p className="arts-asset-context">Finalizing makes this appraisal read-only.</p>}
        </>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload appraisals</button></p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={dismiss}>{editor.kind==='read'?'Close':'Cancel'}</button>
        {editor.kind!=='read'&&<button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':action==='finalize'?'Finalize appraisal':'Save draft'}
        </button>}
      </div>
    </form>
  </Modal>;
}
