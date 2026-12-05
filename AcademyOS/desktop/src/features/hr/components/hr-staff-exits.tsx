'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {
  staffExitChecklist,staffExitStatuses,type StaffExitAction,type StaffExitPage,type StaffExitRecord,type StaffExitStatus,
} from '@/features/hr/lib/hr-staff-exits';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './hr-staff-exits.css';

const endpoint='/api/staff/hr/exits';
const dateText=(date:string)=>dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
const checklistKeys=Object.keys(staffExitChecklist) as (keyof typeof staffExitChecklist)[];
const messages={save:'Exit checklist saved.',clear:'Exit clearance completed.',cancel:'Staff exit cancelled.'};
type StaffSelection={id:string;name:string};
type Editor=
  | {kind:'create';id:string;staff:StaffSelection;campuses:StaffExitPage['eligibleCampuses']}
  | {kind:'edit'|'clear'|'cancel'|'read';record:StaffExitRecord};

export function HrStaffExits({workspaceId,staff,onClearSelection}:{
  workspaceId:string;staff?:StaffSelection;onClearSelection:()=>void;
}) {
  const [filter,setFilter]=useState<StaffExitStatus>('open');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,filter,page:String(page)});
  if(staff)params.set('staff',staff.id);
  const {data,error,loading,reload}=useAcademicResource<StaffExitPage>(endpoint+'?'+params,true);

  return <section id="hr-staff-exits" className="arts-assets" aria-labelledby="hr-staff-exits-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-staff-exits-title">Staff exits</h2><p>Track last working days and clearance.</p></div>
      {staff&&!!data?.eligibleCampuses.length&&!(filter==='open'&&data.records.length>0)&&
        <button type="button" className="button primary"
          onClick={()=>setEditor({kind:'create',id:crypto.randomUUID(),staff,campuses:data.eligibleCampuses})}>Record exit</button>}
    </header>
    <div className="arts-assets-filters">
      <select aria-label="Staff exit status" value={filter} onChange={event=>{
        setFilter(event.target.value as StaffExitStatus);setPage(0);setMessage('');
      }}>
        {Object.entries(staffExitStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
      {staff?<><span>Showing exits for <strong>{staff.name}</strong></span>
        <button type="button" className="text-button" onClick={onClearSelection}>Show all staff</button></>
        :<a className="text-button" href="#hr-register">Choose staff from the register</a>}
    </div>
    {message&&<p role="status" className="arts-assets-message">{message}</p>}
    {error&&<p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Reload staff exits</button></p>}
    {loading&&!data&&<AppLoading label="Loading staff exits…"/>}
    {staff&&data?.assigned&&!data.eligibleCampuses.length&&<p className="arts-assets-message">
      Choose another staff member at one of your assigned campuses to record an exit.
    </p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {!data.assigned?'Ask your School Admin to assign you to a campus.'
        :page>0?'No more staff exits.'
        :filter==='open'?'No exits in progress.':filter==='cleared'?'No completed clearances.':'No cancelled exits.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Staff exit records">
      {data.records.map(record=>{
        const checked=checklistKeys.filter(key=>record[key]).length;
        const ready=checked===checklistKeys.length;
        return <li className="arts-asset-row" key={record.id}>
          <div className="arts-asset-main">
            <h3>{record.staffName}</h3>
            <p>{record.campus} · Last working day <time dateTime={record.lastWorkingOn}>{dateText(record.lastWorkingOn)}</time></p>
            {record.closedOn&&<p>{staffExitStatuses[record.status]} <time dateTime={record.closedOn}>{dateText(record.closedOn)}</time></p>}
            {record.status==='open'&&ready&&record.lastWorkingOn>data.today&&<p>Clearance can close on the last working day.</p>}
          </div>
          <div className="arts-asset-controls">
            <Badge tone={record.status==='cleared'?'sage':record.status==='cancelled'?'neutral':'sand'}>
              {record.status==='open'?checked+' of '+checklistKeys.length+' checked':staffExitStatuses[record.status]}
            </Badge>
            <button type="button" className="button"
              aria-label={(record.status==='open'?'Edit':'View')+' clearance for '+record.staffName}
              onClick={()=>setEditor({kind:record.status==='open'?'edit':'read',record})}>
              {record.status==='open'?'Edit checklist':'View checklist'}
            </button>
            {record.status==='open'&&ready&&record.lastWorkingOn<=data.today&&<button type="button" className="button"
              aria-label={'Close clearance for '+record.staffName}
              onClick={()=>setEditor({kind:'clear',record})}>Close clearance</button>}
          </div>
        </li>;
      })}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor&&<StaffExitEditor key={editor.kind} workspaceId={workspaceId} editor={editor}
      onCancelExit={record=>setEditor({kind:'cancel',record})}
      onClose={()=>setEditor(undefined)} onReload={()=>{setEditor(undefined);reload()}}
      onSaved={action=>{
        setEditor(undefined);setPage(0);setMessage(messages[action]);
        setFilter(action==='save'?'open':action==='clear'?'cleared':'cancelled');
        reload();
      }}/>}
  </section>;
}

const editorTitles={
  create:'Record staff exit',edit:'Edit clearance checklist',clear:'Close exit clearance',cancel:'Cancel staff exit',read:'Exit clearance',
};

function StaffExitEditor({workspaceId,editor,onClose,onSaved,onReload,onCancelExit}:{
  workspaceId:string;editor:Editor;onClose:()=>void;onSaved:(action:StaffExitAction)=>void;onReload:()=>void;
  onCancelExit:(record:StaffExitRecord)=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const record=editor.kind==='create'?undefined:editor.record;
  const name=editor.kind==='create'?editor.staff.name:editor.record.staffName;
  const action=editor.kind==='clear'||editor.kind==='cancel'?editor.kind:'save';
  const editing=editor.kind==='create'||editor.kind==='edit';
  const dismiss=()=>{if(!busy)onClose()};

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||editor.kind==='read')return;
    const fields=new FormData(event.currentTarget);
    const details=editing?{
      lastWorkingOn:fields.get('lastWorkingOn'),
      checklist:Object.fromEntries(checklistKeys.map(key=>[key,fields.has(key)])),
    }:{};
    const target=editor.kind==='create'?{id:editor.id,staff:editor.staff.id,campus:fields.get('campus'),revision:0}
      :{id:editor.record.id,revision:editor.record.revision};
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,action,...target,...details})});
      onSaved(action);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save this exit.');
    } finally {setBusy(false)}
  }

  return <Modal title={editorTitles[editor.kind]} className="arts-asset-editor hr-exit-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{name}</strong>{record&&' · '+record.campus}</p>
        {editor.kind==='create'&&<Field label="Campus"><select name="campus" required defaultValue={
          editor.campuses.length===1?editor.campuses[0].id:''
        }>
          <option value="" disabled>Choose a campus</option>
          {editor.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
        </select></Field>}
        {editing?<Field label="Last working day">
          <input type="date" name="lastWorkingOn" required defaultValue={record?.lastWorkingOn}/>
        </Field>:record&&<p className="arts-asset-context">Last working day <time dateTime={record.lastWorkingOn}>
          {dateText(record.lastWorkingOn)}</time></p>}
        {editor.kind==='cancel'?<p>Cancel this exit if the departure is no longer going ahead.</p>:<>
          {checklistKeys.map(key=><label key={key} className="hr-exit-checklist-item">
            <input type="checkbox" name={key} disabled={!editing} defaultChecked={record?.[key]}/>
            <span>{staffExitChecklist[key]}</span>
          </label>)}
          {(editing||editor.kind==='clear')&&<p className="arts-asset-context">School Admin manages account access separately.</p>}
        </>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload staff exits</button></p>}
      <div className="arts-asset-form-actions">
        {editor.kind==='edit'&&<button type="button" className="text-button danger-text hr-exit-cancel" disabled={busy}
          onClick={()=>onCancelExit(editor.record)}>Cancel exit</button>}
        <button type="button" className="button" disabled={busy} onClick={dismiss}>
          {editor.kind==='read'?'Close':editor.kind==='cancel'?'Keep exit open':'Cancel'}
        </button>
        {editor.kind!=='read'&&<button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':action==='clear'?'Close clearance':action==='cancel'?'Cancel exit':'Save checklist'}
        </button>}
      </div>
    </form>
  </Modal>;
}
