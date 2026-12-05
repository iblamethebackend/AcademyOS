'use client';

import {useState,type FormEvent,type RefObject} from 'react';
import {complianceKinds,inspectionResults,type ComplianceHistory,type ComplianceKind,
  type CustomRecord,type InspectionResult} from '@/features/custom-department/lib/custom-department';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const formatter=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'});
const dateText=(date:string)=>formatter.format(new Date(date));
const timingLabels={overdue:'Overdue',due_soon:'Due soon',scheduled:'Scheduled',completed:'Completed'} as const;
const tones={overdue:'rose',due_soon:'sand',scheduled:'neutral',completed:'sage'} as const;

export type ComplianceEditorState={
  id:string;record?:CustomRecord;campus:{id:string;name:string};today:string;action:'edit'|'record'|'history';eventId?:string;
};
type DialogProps={
  workspaceId:string;editor:ComplianceEditorState;endpoint:string;
  returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;
};

export function ComplianceRecordSummary({record}:{record:CustomRecord}){
  const compliance=record.compliance;
  if(!compliance)return null;
  const latest=compliance.latest;
  return <>
    <Badge tone={tones[compliance.timing]}>{timingLabels[compliance.timing]}</Badge>
    {latest&&<p className="custom-compliance-result">
      {latest.result?inspectionResults[latest.result]:'Renewed'} on <time dateTime={latest.recordedOn}>{dateText(latest.recordedOn)}</time>
    </p>}
  </>;
}

export function ComplianceEditor({workspaceId,editor,endpoint,returnFocus,onClose,onSaved}:DialogProps&{onSaved:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [kind,setKind]=useState<ComplianceKind>(editor.record?.status==='inspection'?'inspection':'expiry');
  const [result,setResult]=useState<InspectionResult>('passed');
  const {id,campus,today,record,action,eventId}=editor;
  const recording=action==='record';
  const inspecting=kind==='inspection';
  const title=recording?(inspecting?'Record inspection result':'Record renewal'):(record?'Edit compliance item':'Add compliance item');
  const dueLabel=inspecting?'Inspection due date':'Expiry date';

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        signal:AbortSignal.timeout(15_000),body:JSON.stringify({
          ...values,workspaceId,campusId:campus.id,id,kind,revision:record?.revision??0,
          action:recording?'record_compliance':'save_compliance',
          dueOn:!recording&&record?.compliance?.latest?record.dueOn:values.dueOn||null,
          eventId,result:recording&&inspecting?result:null,
        })});
      onSaved();
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save. Try again.');
      setBusy(false);
    }
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{campus.name}{recording&&record?' · '+record.title:''}</p>
        {recording?<>
          {record?.dueOn&&<p>Current {inspecting?'due date':'expiry date'} <time dateTime={record.dueOn}>{dateText(record.dueOn)}</time></p>}
          <Field label={inspecting?'Inspection date':'Renewal date'}>
            <input name="recordedOn" type="date" min={record?.compliance?.latest?.recordedOn??'1900-01-01'} max={today} defaultValue={today} required/>
          </Field>
          {inspecting&&<Field label="Result"><select value={result} onChange={event=>setResult(event.target.value as InspectionResult)}>
            {Object.entries(inspectionResults).map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></Field>}
          <Field label={inspecting?(result==='passed'?'Next inspection date (optional)':'Follow-up due date'):'New expiry date'}
            hint={inspecting&&result==='passed'?'Leave blank for a completed one-off inspection.':undefined}>
            <input name="dueOn" type="date" min="1900-01-01" max="2100-12-31" required={!inspecting||result!=='passed'}/>
          </Field>
        </>:<>
          {!record&&<Field label="Item type"><select value={kind} onChange={event=>setKind(event.target.value as ComplianceKind)}>
            {Object.entries(complianceKinds).map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></Field>}
          <Field label="Title"><input name="title" required maxLength={120} defaultValue={record?.title}/></Field>
          <Field label="Reference (optional)"><input name="reference" maxLength={80} defaultValue={record?.reference}/></Field>
          {record?.compliance?.latest?
            <p className="muted">{record.dueOn?dueLabel+' '+dateText(record.dueOn):'Completed'}. Record {inspecting?'an inspection result':'a renewal'} to change it.</p>:
            <Field label={dueLabel}><input name="dueOn" type="date" min="1900-01-01" max="2100-12-31" defaultValue={record?.dueOn??''} required/></Field>}
        </>}
        <Field label="Notes (optional)"><textarea name="notes" maxLength={1200} rows={3} defaultValue={recording?'':record?.notes}/></Field>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':recording?(inspecting?'Save result':'Save renewal'):'Save item'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

export function ComplianceHistoryDialog({workspaceId,editor,endpoint,returnFocus,onClose}:DialogProps){
  const [page,setPage]=useState(0);
  const params=new URLSearchParams({workspaceId,campus:editor.campus.id,complianceHistory:editor.id,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<ComplianceHistory>(endpoint+'?'+params);

  return <Modal title="Compliance history" eyebrow="" className="arts-asset-editor" returnFocus={returnFocus} onClose={onClose}>
    <div className="modal-body">
      <p className="arts-asset-context">{editor.record?.title} · {editor.campus.name}</p>
      {loading&&<p role="status" className="arts-assets-message">Loading history…</p>}
      {error&&<p role="alert" className="error">{error} <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
      {data&&(data.events.length?<ul className="arts-assets-list custom-department-list">
        {data.events.map(event=><li key={event.id}><div>
          <h3>{event.result?inspectionResults[event.result]:'Renewed'}</h3>
          <p><time dateTime={event.recordedOn}>{dateText(event.recordedOn)}</time> · Recorded by {event.recordedBy}</p>
          {event.previousDueOn&&<p>Previous due date <time dateTime={event.previousDueOn}>{dateText(event.previousDueOn)}</time></p>}
          {event.nextDueOn?<p>Next due date <time dateTime={event.nextDueOn}>{dateText(event.nextDueOn)}</time></p>:<p>No next inspection scheduled</p>}
          {event.notes&&<p className="custom-department-notes">{event.notes}</p>}
        </div></li>)}
      </ul>:<p className="arts-assets-message">No activity recorded yet.</p>)}
      {(page>0||data?.hasMore)&&<nav aria-label="Compliance history pages" className="arts-assets-pagination">
        <button type="button" className="button" disabled={loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={loading||!data?.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
      </nav>}
    </div>
  </Modal>;
}
