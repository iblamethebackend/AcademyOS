'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {staffAttendanceMarks,staffAttendanceStatuses,type StaffAttendanceDay,type StaffAttendanceRow} from '@/features/hr/lib/hr';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr/attendance';
const tones={present:'sage',absent:'rose',on_leave:'sand',unmarked:'neutral'} as const;
type View='hr'|'principal';

export function StaffAttendance({workspaceId,view}:{workspaceId:string;view:View}) {
  const [date,setDate]=useState('');
  const [campus,setCampus]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editing,setEditing]=useState<StaffAttendanceRow>();
  const search=useDebouncedValue(query.trim());
  const params=new URLSearchParams({workspaceId,view,q:search,page:String(page)});
  if(campus)params.set('campus',campus);
  if(date)params.set('date',date);
  const resource=useAcademicResource<StaffAttendanceDay>(endpoint+'?'+params,true);
  const {data}=resource;

  function resetList() {
    setPage(0);
    setMessage('');
  }

  return <section id="staff-attendance" className="arts-assets" aria-labelledby="staff-attendance-title">
    <header className="arts-assets-heading">
      <div><h2 id="staff-attendance-title">Staff attendance</h2>
        <p>Mark daily attendance. Approved leave appears automatically.</p></div>
      <button type="button" className="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>
    </header>
    <div className="arts-assets-filters">
      <label className="field"><span>Attendance date</span>
        <input type="date" value={date||data?.date||''} max={data?.today}
          onChange={event=>{if(validTaskDate(event.target.value)){setDate(event.target.value);resetList()}}}/>
      </label>
      {!!data?.campuses.length&&<Field label="Campus">
        <select value={campus||data.campusId||''} onChange={event=>{setCampus(event.target.value);resetList()}}>
          {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      <label className="field"><span>Find staff</span>
        <input type="search" value={query} placeholder="Name or role" maxLength={100}
          onChange={event=>{setQuery(event.target.value);resetList()}}/>
      </label>
    </div>
    {data?.campusId&&<div className="arts-asset-controls" aria-label="Attendance totals">
      {(['present','absent','on_leave','unmarked'] as const).map(status=><Badge key={status} tone={tones[status]}>
        {staffAttendanceStatuses[status]} {data.counts[status]}
      </Badge>)}
    </div>}
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {resource.loading&&!data&&<AppLoading label="Loading staff attendance…"/>}
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={()=>{
        if(campus){setCampus('');resetList()}
        resource.reload();
      }}>Reload attendance</button></p>}
    {data&&!data.records.length&&<p className="arts-assets-message">{!data.campuses.length
      ?'Ask your School Admin to assign you to a campus.'
      :search?'No staff match this search.':'No active staff on this campus register.'}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Staff attendance register">
      {data.records.map(row=><li className="arts-asset-row" key={row.id}>
        <div className="arts-asset-main"><h3>{row.name}</h3><p>{row.role}</p></div>
        <div className="arts-asset-controls">
          <Badge tone={tones[row.status]}>{staffAttendanceStatuses[row.status]}</Badge>
          {row.editable&&row.status!=='on_leave'&&<button className="button" type="button" disabled={resource.loading}
            aria-label={'Mark attendance for '+row.name} onClick={()=>setEditing(row)}>
            {row.status==='unmarked'?'Mark attendance':'Edit mark'}
          </button>}
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {editing&&data?.campusId&&<AttendanceEditor workspaceId={workspaceId} view={view} row={editing}
      campus={data.campusId} date={data.date} onClose={()=>setEditing(undefined)}
      onSaved={()=>{setEditing(undefined);setMessage('Attendance saved.');resource.reload()}}
      onReload={()=>{setEditing(undefined);resource.reload()}}/>}
  </section>;
}

function AttendanceEditor({workspaceId,view,row,campus,date,onClose,onSaved,onReload}:{
  workspaceId:string;view:View;row:StaffAttendanceRow;campus:string;date:string;
  onClose:()=>void;onSaved:()=>void;onReload:()=>void;
}) {
  const [mark,setMark]=useState<keyof typeof staffAttendanceMarks>(row.status==='absent'?'absent':'present');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||mark===row.status)return;
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,view,staffId:row.id,campus,date,mark,revision:row.revision})});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not update attendance.');
    } finally {setBusy(false)}
  }

  return <Modal title="Mark staff attendance" eyebrow={row.name} className="arts-asset-editor"
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save}>
      <Field label="Attendance mark"><select value={mark} disabled={busy}
        onChange={event=>{setMark(event.target.value as keyof typeof staffAttendanceMarks);setError('')}}>
        {Object.entries(staffAttendanceMarks).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></Field>
      {error&&<p role="alert" className="error">{error}{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload register</button></p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy||mark===row.status}>{busy?'Saving…':'Save mark'}</button>
      </div>
    </form>
  </Modal>;
}
