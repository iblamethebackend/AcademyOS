'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useState,type FormEvent} from 'react';
import {hrDocumentKinds,hrDocumentViews,type HrDocument,type HrDocumentPage,type HrDocumentView} from '@/features/hr/lib/hr';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr/documents';
type StaffSelection={id:string;name:string};
type DocumentEdit={id:string;staff:StaffSelection;record?:HrDocument};

function statusText(record:HrDocument) {
  if(record.archived) return 'Archived';
  if(record.daysLeft===0) return 'Expires today';
  if(record.daysLeft>30) return 'Current';
  const days=Math.abs(record.daysLeft);
  const duration=days+(days===1?' day':' days');
  return record.daysLeft<0?duration+' overdue':'Expires in '+duration;
}

export function HrDocuments({workspaceId,staff,onClearSelection}:{
  workspaceId:string;staff?:StaffSelection;onClearSelection:()=>void;
}) {
  const [view,setView]=useState<HrDocumentView>(staff?'active':'reminders');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<DocumentEdit>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,view,page:String(page),...(staff?{staffId:staff.id}:{})});
  const {data,error,loading,reload}=useAcademicResource<HrDocumentPage>(endpoint+'?'+params,true);

  useEffect(()=>{
    function refreshVisible() {if(!document.hidden) reload()}
    const timer=window.setInterval(refreshVisible,60_000);
    document.addEventListener('visibilitychange',refreshVisible);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refreshVisible);
    };
  },[reload]);

  return <section id="hr-documents" className="arts-assets" aria-labelledby="hr-documents-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-documents-title">Staff documents</h2>
        <p>{staff?staff.name:'Track contract, police verification, and certification expiries.'}</p></div>
      <div className="arts-asset-controls">
        {staff&&<>
          <button type="button" className="button" onClick={onClearSelection}>Show all staff</button>
          {data?.assigned&&<button type="button" className="button primary"
            onClick={()=>setEditor({id:crypto.randomUUID(),staff})}>Add document</button>}
        </>}
        {!staff&&<a className="button" href="#hr-register">Open staff register</a>}
      </div>
    </header>
    <div role="status" aria-atomic="true" className="arts-assets-message">
      {data&&(data.overdue>0||data.dueSoon>0)&&<div className="arts-asset-controls">
        <strong>Expiry reminders</strong>
        <Badge tone={data.overdue?'rose':'neutral'}>{data.overdue} overdue</Badge>
        <Badge tone={data.dueSoon?'sand':'neutral'}>{data.dueSoon} due within 30 days</Badge>
      </div>}
    </div>
    {!!data?.assigned&&<div className="arts-assets-filters">
      <select value={view} aria-label="Document status" onChange={event=>{
        setView(event.target.value as HrDocumentView);setPage(0);setMessage('');
      }}>
        {Object.entries(hrDocumentViews).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      <button type="button" className="button" disabled={loading} onClick={reload}>Refresh</button>
    </div>}
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {loading&&!data&&<AppLoading label="Loading staff documents…"/>}
    {error&&<p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {!data.assigned?'Ask your School Admin to assign you to a campus.'
        :page>0?'No more documents on this page.'
        :view==='archived'?'No archived documents.'
        :view==='reminders'?'No overdue documents or documents due within 30 days for active staff.'
        :staff?'No tracked documents. Use Add document to record an expiry date.'
        :'Open a person’s Documents from the staff register to record an expiry date.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Staff document expiries">
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{record.title}</h3>
          <p>{[hrDocumentKinds[record.kind],!staff&&record.staffName,...record.campuses].filter(Boolean).join(' · ')}</p>
          <p>Expires <time dateTime={record.expiresOn}>{dateLabel(record.expiresOn,{day:'numeric',month:'short',year:'numeric'})}</time></p>
        </div>
        <div className="arts-asset-controls">
          <Badge tone={record.archived?'neutral':record.daysLeft<0?'rose':record.daysLeft<=30?'sand':'sage'}>{statusText(record)}</Badge>
          <button type="button" className="button" aria-label={'Edit '+record.title+' for '+record.staffName}
            onClick={()=>setEditor({id:record.id,staff:{id:record.staffId,name:record.staffName},record})}>Edit</button>
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor&&<HrDocumentEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)}
      onSaved={()=>{setEditor(undefined);setPage(0);setMessage('Staff document saved.');reload()}}/>}
  </section>;
}

function HrDocumentEditor({workspaceId,editor,onClose,onSaved}:{
  workspaceId:string;editor:DocumentEdit;onClose:()=>void;onSaved:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {record,staff,id}=editor;
  const title=record?'Edit staff document':'Add staff document';
  const dismiss=()=>{if(!busy)onClose()};

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,workspaceId,id,staffId:staff.id,revision:record?.revision??0,
          archived:fields.status==='archived'})});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save this document.');
    } finally {setBusy(false)}
  }

  return <Modal title={title} eyebrow={staff.name} className="arts-asset-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <Field label="Document type"><select name="kind" defaultValue={record?.kind??''} required>
          <option value="">Choose a type</option>
          {Object.entries(hrDocumentKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Document name"><input name="title" defaultValue={record?.title??''} maxLength={100}
          placeholder="e.g. First aid certification" required/></Field>
        <Field label="Expiry date"><input name="expiresOn" type="date" defaultValue={record?.expiresOn??''} required/></Field>
        {record&&<Field label="Tracking status"><select name="status" defaultValue={record.archived?'archived':'active'}>
          <option value="active">Track expiry</option>
          <option value="archived">Archive</option>
        </select></Field>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={dismiss}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':'Save document'}</button>
      </div>
    </form>
  </Modal>;
}
