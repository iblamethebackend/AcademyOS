'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {TransportAllocation,TransportRoster,TransportRoute,TransportStop,TransportStudent} from '@/features/transport/lib/transport';
import {TransportPagination} from '@/shared/ui/pagination';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/transport/allocations';
type Editor =
  | {action:'assign';id:string}
  | {action:'edit'|'remove';id:string;record:TransportAllocation};

function allocationUrl(workspaceId:string,routeId:string,view:'roster'|'students',page=0,query='') {
  return endpoint+'?'+new URLSearchParams({workspaceId,routeId,view,page:String(page),q:query});
}

export function TransportAllocations({workspaceId,route,onClose}:{
  workspaceId:string;route:TransportRoute;onClose:()=>void;
}) {
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const roster=useAcademicResource<TransportRoster>(allocationUrl(workspaceId,route.id,'roster',page),true);
  const {data}=roster;
  const canAssign=data?.active&&data.stops.some(stop=>stop.pickup)&&data.stops.some(stop=>stop.dropoff);
  const stopById=new Map(data?.stops.map(stop=>[stop.id,stop]));

  return <Modal title="Manage students" eyebrow="" className="arts-asset-editor transport-editor transport-allocation-modal"
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <div className="modal-body transport-allocation">
      <p className="arts-asset-context"><strong>{route.name}</strong> · {route.code}</p>
      {message&&<p role="status" className="arts-assets-message">{message}</p>}
      {roster.error&&<p role="alert" className="error">{roster.error}{' '}
        <button type="button" className="text-button" onClick={roster.reload}>Retry</button></p>}
      {roster.loading&&!data&&<p role="status">Loading route roster…</p>}

      {data&&editor&&<AllocationEditor key={editor.action+editor.id} workspaceId={workspaceId} routeId={route.id}
        editor={editor} stops={data.stops} busy={busy} setBusy={setBusy}
        onBack={()=>{setEditor(undefined);roster.reload()}} onSaved={()=>{
          setMessage(editor.action==='remove'?'Allocation removed.':editor.action==='assign'?'Student allocated.':'Stops updated.');
          setEditor(undefined);setPage(0);roster.reload();
        }}/>}
      {data&&!editor&&<>
        {canAssign?<button type="button" className="button primary"
          onClick={()=>{setEditor({action:'assign',id:crypto.randomUUID()});setMessage('')}}>Assign student</button>
          :<p className="arts-asset-context">{!data.active?'Activate the route to assign students or edit their stops.'
            :'Add a timed pickup and drop-off stop to this route before assigning students.'}</p>}
        {data.records.length>0?<ul className="arts-assets-list transport-student-roster" aria-label="Allocated students">
          {data.records.map(record=><li className="arts-asset-row" key={record.id}>
            <div className="arts-asset-main">
              <h3>{record.studentName??'Student no longer at this campus'}{record.reference&&<> <small>{record.reference}</small></>}</h3>
              <p>{describeStop('Pickup',stopById.get(record.pickupId),'pickup')}</p>
              <p>{describeStop('Drop-off',stopById.get(record.dropoffId),'dropoff')}</p>
            </div>
            <div className="arts-asset-controls">
              {canAssign&&record.studentName&&<button type="button" className="text-button"
                onClick={()=>{setEditor({action:'edit',id:record.id,record});setMessage('')}}>Edit stops</button>}
              <button type="button" className="text-button"
                onClick={()=>{setEditor({action:'remove',id:record.id,record});setMessage('')}}>Remove allocation</button>
            </div>
          </li>)}
        </ul>:<p className="arts-assets-message">No students allocated to this route yet.</p>}
        <TransportPagination page={page} onChange={setPage} loading={roster.loading} hasMore={data.hasMore}/>
      </>}
    </div>
  </Modal>;
}

function describeStop(label:string,stop:TransportStop|undefined,direction:'pickup'|'dropoff') {
  return stop?label+' '+stop.name+(stop[direction]?' · '+stop[direction]:''):label+' stop unavailable';
}

function AllocationEditor({workspaceId,routeId,editor,stops,busy,setBusy,onBack,onSaved}:{
  workspaceId:string;routeId:string;editor:Editor;stops:TransportStop[];busy:boolean;setBusy:(busy:boolean)=>void;
  onBack:()=>void;onSaved:()=>void;
}) {
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [student,setStudent]=useState<TransportStudent>();
  const [error,setError]=useState('');
  const students=useAcademicResource<{records:TransportStudent[]}>(editor.action==='assign'&&!student&&search.length>=2
    ?allocationUrl(workspaceId,routeId,'students',0,search):undefined);
  const record='record' in editor?editor.record:undefined;

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||(editor.action==='assign'&&!student))return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...values,workspaceId,routeId,id:editor.id,action:editor.action,studentId:student?.id,revision:record?.revision,
      })});
      onSaved();
    } catch(caught) {setError(caught instanceof Error?caught.message:'Could not save this allocation.')}
    finally {setBusy(false)}
  }

  return <form onSubmit={save} className="transport-allocation-edit">
    <fieldset disabled={busy}>
      {editor.action==='assign'&&!student&&<>
        <Field label="Find student by name or admission number"><input type="search" autoComplete="off" maxLength={100}
          value={query} onChange={event=>setQuery(event.target.value)}/></Field>
        {search.length<2&&<p className="arts-asset-context">Enter at least two characters to search this campus.</p>}
        {students.loading&&<AppLoading label="Searching…"/>}
        {students.error&&<p className="error" role="alert">{students.error}{' '}
          <button type="button" className="text-button" onClick={students.reload}>Retry</button></p>}
        {students.data&&(students.data.records.length?<ul className="arts-assets-list transport-student-picker" aria-label="Matching students">
          {students.data.records.map(item=><li className="arts-asset-row" key={item.id}>
            <div className="arts-asset-main"><h3>{item.name} <small>{item.reference}</small></h3></div>
            {item.allocated?<span>Already allocated</span>:<button type="button" className="button" aria-label={'Select '+item.name+' '+item.reference}
              onClick={()=>setStudent(item)}>Select</button>}
          </li>)}
        </ul>:<p className="arts-asset-context">No students match this search.</p>)}
      </>}
      {student&&<div className="arts-asset-controls">
        <strong>{student.name} {student.reference}</strong><button type="button" className="text-button" onClick={()=>setStudent(undefined)}>Change student</button>
      </div>}
      {record&&<p className="arts-asset-context">{record.studentName??'Student no longer at this campus'}</p>}
      {editor.action==='remove'?<p>Remove this student from the route?</p>
        :(student||record)&&<div className="arts-asset-fields">
          <StopField label="Pickup stop" direction="pickup" stops={stops} selected={record?.pickupId}/>
          <StopField label="Drop-off stop" direction="dropoff" stops={stops} selected={record?.dropoffId}/>
        </div>}
    </fieldset>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={busy} onClick={onBack}>Back to roster</button>
      {(student||record)&&<button type="submit" className="button primary" disabled={busy}>
        {busy?'Saving…':editor.action==='remove'?'Remove allocation':editor.action==='edit'?'Save stops':'Assign student'}
      </button>}
    </div>
  </form>;
}

function StopField({direction,label,stops,selected}:{
  direction:'pickup'|'dropoff';label:string;stops:TransportStop[];selected?:string;
}) {
  return <Field label={label}><select name={direction+'Id'} required defaultValue={selected??''}>
    <option value="">Choose a stop</option>
    {stops.filter(stop=>stop[direction]).map(stop=><option key={stop.id} value={stop.id}>
      {stop.name}{stop.landmark?' · '+stop.landmark:''} · {stop[direction]}
    </option>)}
  </select></Field>;
}
