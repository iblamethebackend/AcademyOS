'use client';

import {timeZoneName} from '@/shared/lib/time-zone-name';

import {useEffect,useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {hostelLeaveViews,type HostelLeaveAction,type HostelLeavePage,type HostelLeaveRecord,type HostelLeaveStudent,type HostelLeaveView} from '@/features/hostel/lib/hostel-leave';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/hostel/leave';
const labels:Record<HostelLeaveAction,string>={
  request:'Record leave request',approve:'Approve leave',decline:'Decline leave',depart:'Record departure',return:'Record return',
};
const messages:Record<HostelLeaveAction,string>={
  request:'Leave request recorded.',approve:'Leave approved.',decline:'Leave declined.',
  depart:'Departure recorded.',return:'Return recorded.',
};
const empty:Record<HostelLeaveView,string>={
  pending:'No leave requests are waiting for review.',out:'No students are currently out.',
  tonight:'No students are expected to be out tonight.',history:'No leave requests have been recorded.',
};
type Editor={id:string;action:'request'}|{id:string;action:Exclude<HostelLeaveAction,'request'>;record:HostelLeaveRecord};

function leaveUrl(workspaceId:string,campus:string,view:HostelLeaveView|'students',page=0,query='') {
  const params=new URLSearchParams({workspaceId,view,page:String(page)});
  if (campus) params.set('campus',campus);
  if (query) params.set('q',query);
  return endpoint+'?'+params;
}

function leaveStatus(record:HostelLeaveRecord,view:HostelLeaveView) {
  if (record.returnedAt) return {label:'Returned',tone:'sage'};
  if (record.overdue) return {label:'Overdue',tone:'rose'};
  if (record.departedAt) return {label:'Out',tone:'blue'};
  if (record.status==='approved') return {label:view==='tonight'?'Expected out':'Approved',tone:'sage'};
  if (record.status==='declined') return {label:'Declined',tone:'neutral'};
  return {label:'Pending',tone:'sand'};
}

export function HostelLeave({workspaceId,campus}:{workspaceId:string;campus:string}) {
  const [view,setView]=useState<HostelLeaveView>('pending');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const {data,error,loading,reload}=useAcademicResource<HostelLeavePage>(leaveUrl(workspaceId,campus,view,page),true);
  const clock=dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:data?.timezone??'UTC'});
  const time=(value:string)=><time dateTime={value}>{clock.format(new Date(value))}</time>;

  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) reload()};
    const timer=window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[reload]);

  function open(action:Exclude<HostelLeaveAction,'request'>,record:HostelLeaveRecord) {
    setNotice('');setEditor({action,id:record.id,record});
  }

  function saved() {
    if (!editor) return;
    setNotice(messages[editor.action]);
    setPage(0);
    if (editor.action==='request') setView('pending');
    if (editor.action==='depart') setView('out');
    setEditor(undefined);
    reload();
  }

  return <section id="hostel-leave" className="arts-assets" aria-labelledby="hostel-leave-title">
    <header className="arts-assets-heading">
      <div><h2 id="hostel-leave-title">Leave approvals</h2>
        <p>Boarders’ requests to leave campus, who is out now and who returns tonight.</p></div>
      {Boolean(data?.campuses.length) && <button className="button primary" type="button" onClick={()=>{
        setNotice('');setEditor({action:'request',id:crypto.randomUUID()});
      }}>{labels.request}</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Hostel leave views">
      {(Object.keys(hostelLeaveViews) as HostelLeaveView[]).map(item=>{
        const count=item==='history'?undefined:data?.counts[item];
        return <button key={item} className="button" type="button" aria-pressed={view===item} onClick={()=>{
          setView(item);setPage(0);setNotice('');
        }}>{hostelLeaveViews[item]}{count!==undefined && ' · '+count}</button>;
      })}
    </nav>
    {view==='tonight' && <p className="arts-assets-message">8 pm to 6 am school time. Includes students still out past their expected return.</p>}
    {notice && <p role="status" className="arts-assets-message">{notice}</p>}
    {loading && !data && <p role="status" className="arts-assets-message">Loading hostel leave…</p>}
    {error && <p role="alert" className="error">{error}{' '}
      <button className="text-button" type="button" onClick={reload}>Retry</button></p>}
    {data && (data.records.length>0 ? <ul className="arts-assets-list" aria-label={hostelLeaveViews[view]}>
      {data.records.map(record=>{
        const student=record.studentName??'Student no longer at this campus';
        const status=leaveStatus(record,view);
        return <li key={record.id} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{student}{record.reference && <> <small>{record.reference}</small></>}</h3>
            <p>{data.campuses.find(item=>item.id===record.campusId)?.name}</p>
            <p>Planned departure {time(record.startsAt)} · Expected return {time(record.expectedReturnAt)}</p>
            {record.departedAt && <p>Left {time(record.departedAt)}{record.returnedAt && <> · Returned {time(record.returnedAt)}</>}</p>}
            {record.reason && <p>{record.reason}</p>}
            {record.declineReason && <p>Declined because {record.declineReason}</p>}
          </div>
          <div className="arts-asset-controls">
            <Badge tone={status.tone}>{status.label}</Badge>
            {record.status==='pending' && <button className="text-button" type="button"
              aria-label={'Decline leave for '+student} onClick={()=>open('decline',record)}>Decline</button>}
            {record.canApprove && <button className="button" type="button"
              aria-label={'Approve leave for '+student} onClick={()=>open('approve',record)}>Approve</button>}
            {record.canDepart && <button className="button" type="button"
              aria-label={'Record departure for '+student} onClick={()=>open('depart',record)}>Record departure</button>}
            {record.departedAt && !record.returnedAt && <button className="button" type="button"
              aria-label={'Record return for '+student} onClick={()=>open('return',record)}>Record return</button>}
          </div>
        </li>;
      })}
    </ul>:<p className="arts-assets-message">{!data.campuses.length?'Ask School Admin to assign you to a campus.'
      :page>0?'There are no more requests on this page.':empty[view]}</p>)}
    <Pagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor && <LeaveEditor key={editor.action+editor.id} workspaceId={workspaceId} campus={campus} editor={editor}
      timezone={data?.timezone??'UTC'} onClose={()=>{setEditor(undefined);reload()}} onSaved={saved}/>}
  </section>;
}

function LeaveEditor({workspaceId,campus,editor,timezone,onClose,onSaved}:{
  workspaceId:string;campus:string;editor:Editor;timezone:string;onClose:()=>void;onSaved:()=>void;
}) {
  const [query,setQuery]=useState('');
  const [student,setStudent]=useState<HostelLeaveStudent>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const search=useDebouncedValue(query.trim());
  const request=editor.action==='request';
  const record='record' in editor?editor.record:undefined;
  const students=useAcademicResource<{records:HostelLeaveStudent[]}>(request && !student && search.length>=2
    ?leaveUrl(workspaceId,campus,'students',0,search):undefined);
  const clock=dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:timezone});

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (request && !student)) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,action:editor.action,id:editor.id,assignmentId:student?.assignmentId,
      })});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The leave request could not be updated.');
    } finally {setBusy(false)}
  }

  return <Modal title={labels[editor.action]} eyebrow="" className="arts-asset-editor hostel-editor"
    closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {record && <p className="arts-asset-context"><strong>{record.studentName??'Student no longer at this campus'}</strong>
          {' · Expected return '}{clock.format(new Date(record.expectedReturnAt))}</p>}
        {request && <>
          {student?<div className="arts-asset-controls">
            <strong>{student.name} · {student.campusName}</strong>
            <button type="button" className="text-button" onClick={()=>setStudent(undefined)}>Change student</button>
          </div>:<>
            <Field label="Find a boarding student" hint="Search by name or admission number. Enter at least two characters.">
              <input type="search" autoComplete="off" maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/>
            </Field>
            {students.loading && <AppLoading label="Searching students…"/>}
            {students.error && <p role="alert" className="error">{students.error}{' '}
              <button className="text-button" type="button" onClick={students.reload}>Retry</button></p>}
            {students.data && (students.data.records.length ? <ul className="arts-assets-list hostel-student-results" aria-label="Matching students">
              {students.data.records.map(item=><li key={item.assignmentId} className="arts-asset-row">
                <div className="arts-asset-main"><h3>{item.name}</h3><p>{item.campusName}{item.reference && ' · '+item.reference}</p></div>
                <button type="button" className="button" aria-label={'Select '+item.name+(item.reference?' '+item.reference:'')}
                  onClick={()=>setStudent(item)}>Select</button>
              </li>)}
            </ul>:<p>No students with active bed assignments match your search.</p>)}
          </>}
          <Field label="Planned departure" hint={'School time · '+timeZoneName(timezone)}>
            <input type="datetime-local" name="startsAt" required/>
          </Field>
          <Field label="Expected return" hint={'School time · '+timeZoneName(timezone)}>
            <input type="datetime-local" name="expectedReturnAt" required/>
          </Field>
          <Field label="Reason for leave"><input name="reason" maxLength={300} required/></Field>
        </>}
        {editor.action==='decline' && <Field label="Reason for declining"><input name="reason" maxLength={300} required/></Field>}
        {editor.action==='depart' && <p>Mark the student as out now.</p>}
        {editor.action==='return' && <p>Mark the student as returned now.</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit" disabled={request && !student}>{busy?'Saving…':labels[editor.action]}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
