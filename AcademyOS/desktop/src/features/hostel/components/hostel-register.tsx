'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {
  hostelBedFilters,type HostelBed,type HostelBedFilter,type HostelCampus,type HostelPage,type HostelRegister,type HostelRoom,type HostelStudent,
} from '@/features/hostel/lib/hostel';
import {HostelIncidents} from './hostel-incidents';
import {HostelLeave} from './hostel-leave';
import {HostelMessAttendance} from './hostel-mess-attendance';
import {HostelMessPlanning} from './hostel-mess-planning';
import {HostelNightRollCall} from './hostel-roll-call';
import {TransportPagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {WorkspaceHeader} from '@/shared/ui/application-shell';
import {Metrics} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './hostel-register.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/hostel';
type Editor=
  | {action:'add_room';id:string}
  | {action:'add_bed';id:string;room:HostelRoom}
  | {action:'assign';id:string;room:HostelRoom;bed:HostelBed}
  | {action:'release';id:string;room:HostelRoom;bed:HostelBed};
const titles={add_room:'Add room',add_bed:'Add bed',assign:'Assign student',release:'Release bed'};
const notices={add_room:'Room added.',add_bed:'Bed added.',assign:'Student assigned.',release:'Bed released.'};

export function HostelBoard({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [bedPage,setBedPage]=useState(0);
  const [filter,setFilter]=useState<HostelBedFilter>('all');
  const [selectedRoom,setSelectedRoom]=useState<HostelRoom>();
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  const focusHeading=useRef(false);
  const params=new URLSearchParams({workspaceId,page:String(page)});
  if (campus) params.set('campus',campus);
  const rooms=useAcademicResource<HostelRegister>(endpoint+'?'+params,true);
  const room=rooms.data?.records.find(item=>item.id===selectedRoom?.id)??selectedRoom;
  const beds=useAcademicResource<HostelPage<HostelBed>>(room?endpoint+'?'+new URLSearchParams({
    workspaceId,view:'beds',roomId:room.id,filter,page:String(bedPage),
  }):undefined,true);
  const {counts,campuses}=rooms.data??{};
  const current=room?beds:rooms;
  const canManageRoom=Boolean(room && beds.data && !beds.error);

  useEffect(()=>{
    if (focusHeading.current) {
      focusHeading.current=false;
      heading.current?.focus();
    }
  },[selectedRoom]);

  function visitRoom(next?:HostelRoom,moveFocus=true) {
    focusHeading.current=moveFocus;
    setSelectedRoom(next);setBedPage(0);setFilter('all');setNotice('');
  }

  function saved() {
    if (!editor) return;
    setNotice(notices[editor.action]);
    if (editor.action==='add_room') {
      setPage(0);
    } else {
      // Keep new assignments visible if they leave the current status filter.
      setFilter('all');setBedPage(0);beds.reload();
    }
    setEditor(undefined);
    rooms.reload();
  }

  return <div className="app-data-stack hostel-workspace">
    <section className="app-summary">
      <WorkspaceHeader title="Hostel and boarding" description="Manage room capacity and student bed assignments." actions={
        <Field label="Campus">
          <select value={campus} onChange={event=>{
            setCampus(event.target.value);setPage(0);visitRoom(undefined,false);
          }}>
            <option value="">All assigned campuses</option>
            {campuses?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
      }/>
      <Metrics entries={[
        {label:'Rooms',value:counts?.rooms??'—',note:'On the boarding register'},
        {label:'Total beds',value:counts?.beds??'—',note:'Across all rooms'},
        {label:'Occupied beds',value:counts?.occupied??'—',note:'Allocated to boarders'},
        {label:'Free beds',value:counts?.free??'—',note:'Ready to allocate'},
      ]}/>
    </section>
    <section id="hostel-rooms" className="arts-assets" aria-labelledby="hostel-register-title">
      <header className="arts-assets-heading">
        <div>
          {room && <button type="button" className="text-button" onClick={()=>visitRoom()}>Back to rooms</button>}
          <h2 ref={heading} id="hostel-register-title" tabIndex={-1}>
            {room?.name??'Room and bed register'}
          </h2>
          {room ? <p>{campuses?.find(item=>item.id===room.campusId)?.name} · {room.occupied} occupied · {room.free} free</p>
            : <p>Rooms, their beds and which boarder sleeps where.</p>}
        </div>
        {room ? (canManageRoom && <button type="button" className="button primary"
          onClick={()=>setEditor({action:'add_bed',id:crypto.randomUUID(),room})}>Add bed</button>)
          : Boolean(campuses?.length) && <button type="button" className="button primary"
            onClick={()=>setEditor({action:'add_room',id:crypto.randomUUID()})}>Add room</button>}
      </header>
      {room && <div className="arts-assets-filters">
        <select aria-label="Bed status" value={filter} onChange={event=>{
          setFilter(event.target.value as HostelBedFilter);setBedPage(0);setNotice('');
        }}>
          {Object.entries(hostelBedFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </div>}
      {notice && <p role="status" className="arts-assets-message">{notice}</p>}
      {current.loading && !current.data && <p role="status" className="arts-assets-message">Loading {room?'beds':'rooms'}…</p>}
      {current.error && <p role="alert" className="error">{current.error}{' '}
        <button type="button" className="text-button" onClick={current.reload}>Retry</button>
      </p>}
      {room ? beds.data && <>
        {beds.data.records.length ? <ul className="arts-assets-list" aria-label="Beds">
          {beds.data.records.map(bed=>{
            const assignmentId=bed.assignmentId;
            return <li key={bed.id} className="arts-asset-row">
              <div className="arts-asset-main">
                <h3>{bed.label}</h3>
                {bed.assignmentId && <p>{bed.studentName??'Student no longer at this campus'}
                  {bed.reference && <> · {bed.reference}</>}</p>}
              </div>
              <div className="arts-asset-controls">
                <Badge tone={bed.assignmentId?'blue':'sage'}>{bed.assignmentId?'Occupied':'Free'}</Badge>
                {assignmentId ? <button type="button" className="button" aria-label={'Release '+bed.label}
                  onClick={()=>setEditor({action:'release',id:assignmentId,room,bed})}>Release bed</button>
                  : <button type="button" className="button" aria-label={'Assign student to '+bed.label}
                    onClick={()=>setEditor({action:'assign',id:crypto.randomUUID(),room,bed})}>Assign student</button>}
              </div>
            </li>;
          })}
        </ul> : <p className="arts-assets-message">{filter==='all' && bedPage===0
          ? 'Add a bed to start assigning students.' : 'No beds match this view.'}</p>}
        <TransportPagination page={bedPage} hasMore={beds.data.hasMore} loading={beds.loading} onChange={setBedPage}/>
      </> : rooms.data && <>
        {rooms.data.records.length ? <ul className="arts-assets-list hostel-room-list" aria-label="Hostel rooms">
          {rooms.data.records.map(item=><li key={item.id} className="arts-asset-row">
            <div className="arts-asset-main">
              <h3>{item.name}</h3>
              <p>{campuses?.find(entry=>entry.id===item.campusId)?.name}</p>
            </div>
            <div className="hostel-room-occupancy">
              <span>{item.occupied} occupied · {item.free} free</span>
              {item.total>0 && <meter aria-label={item.name+' occupancy'} value={item.occupied} max={item.total}/>}
            </div>
            <button type="button" className="button" aria-label={'View beds in '+item.name}
              onClick={()=>visitRoom(item)}>View beds</button>
          </li>)}
        </ul> : <p className="arts-assets-message">{!campuses?.length
          ? 'Ask School Admin to assign you to a campus.'
          : page>0?'There are no more rooms on this page.':'Add a room to start your bed register.'}</p>}
        <TransportPagination page={page} hasMore={rooms.data.hasMore} loading={rooms.loading} onChange={setPage}/>
      </>}
    </section>
    <HostelLeave key={'leave:'+campus} workspaceId={workspaceId} campus={campus}/>
    <HostelNightRollCall key={'roll-call:'+campus} workspaceId={workspaceId} campus={campus}/>
    <HostelIncidents key={'incidents:'+campus} workspaceId={workspaceId} campus={campus}/>
    <HostelMessPlanning key={'menu:'+campus} workspaceId={workspaceId} campus={campus}/>
    <HostelMessAttendance key={'mess:'+campus} workspaceId={workspaceId} campus={campus}/>
    {editor && <HostelEditor key={editor.action+editor.id} workspaceId={workspaceId} editor={editor}
      campuses={campus?(campuses??[]).filter(item=>item.id===campus):campuses??[]}
      onClose={()=>{setEditor(undefined);beds.reload();rooms.reload()}} onSaved={saved}/>}
  </div>;
}

function HostelEditor({workspaceId,editor,campuses,onClose,onSaved}:{
  workspaceId:string;editor:Editor;campuses:HostelCampus[];onClose:()=>void;onSaved:()=>void;
}) {
  const [query,setQuery]=useState('');
  const [student,setStudent]=useState<HostelStudent>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const search=useDebouncedValue(query.trim());
  const room='room' in editor?editor.room:undefined;
  const bed='bed' in editor?editor.bed:undefined;
  const students=useAcademicResource<{records:HostelStudent[]}>(
    editor.action==='assign' && room && !student && search.length>=2?endpoint+'?'+new URLSearchParams({
      workspaceId,view:'students',roomId:room.id,q:search,
    }):undefined
  );

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (editor.action==='assign' && !student)) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,action:editor.action,id:editor.id,roomId:room?.id,bedId:bed?.id,studentId:student?.id,
      })});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The hostel register could not be updated.');
    } finally {setBusy(false)}
  }

  return <Modal title={titles[editor.action]} eyebrow="" className="arts-asset-editor hostel-editor"
    closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {room && <p className="arts-asset-context"><strong>{room.name}</strong>{bed && ' · '+bed.label}</p>}
        {editor.action==='add_room' && <>
          <Field label="Campus"><select name="campusId" required defaultValue={campuses.length===1?campuses[0].id:''}>
            <option value="">Choose a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Room name"><input name="name" maxLength={80} required placeholder="e.g. Block A, room 12"/></Field>
        </>}
        {editor.action==='add_bed' && <Field label="Bed label"><input name="label" maxLength={48} required placeholder="e.g. Bed A"/></Field>}
        {editor.action==='release' && <p>{bed?.studentName?'End '+bed.studentName+'’s assignment and make this bed available?'
          :'End the current assignment and make this bed available?'}</p>}
        {editor.action==='assign' && (student?<div className="arts-asset-controls">
          <strong>{student.name}{student.reference && ' · '+student.reference}</strong>
          <button type="button" className="text-button" onClick={()=>setStudent(undefined)}>Change student</button>
        </div>:<>
          <Field label="Find student by name or admission number" hint="Enter at least two characters.">
            <input type="search" autoComplete="off" maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/>
          </Field>
          {students.loading && <AppLoading label="Searching students…"/>}
          {students.error && <p className="error" role="alert">{students.error}{' '}
            <button type="button" className="text-button" onClick={students.reload}>Retry</button>
          </p>}
          {students.data && (students.data.records.length ? <ul className="arts-assets-list hostel-student-results" aria-label="Matching students">
            {students.data.records.map(item=><li key={item.id} className="arts-asset-row">
              <div className="arts-asset-main"><h3>{item.name}</h3>{item.reference && <p>{item.reference}</p>}</div>
              {item.assigned?<span>Already assigned</span>:<button type="button" className="button"
                aria-label={'Select '+item.name+(item.reference?' '+item.reference:'')} onClick={()=>setStudent(item)}>Select</button>}
            </li>)}
          </ul> : <p>No students at this campus match your search.</p>)}
        </>)}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit" disabled={editor.action==='assign' && !student}>
            {busy?'Saving…':titles[editor.action]}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
