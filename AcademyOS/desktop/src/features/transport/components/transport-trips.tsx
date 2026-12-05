'use client';

import {useRef,useState,type FormEvent} from 'react';
import {tripDirections,type TransportRoute,type TransportTripDetail,type TransportTripList,type TripDirection} from '@/features/transport/lib/transport';
import {dateLabel} from '@/features/teacher/lib/model';
import {TransportPagination} from '@/shared/ui/pagination';
import {TripIncidents} from './transport-incidents';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/transport/trips';
const displayDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);
function time(timestamp:string,timezone:string) {
  return new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .format(new Date(timestamp));
}

export function TransportTrips({workspaceId,route,onClose}:{
  workspaceId:string;route:TransportRoute;onClose:()=>void;
}) {
  const [tripId,setTripId]=useState('');
  const [historyPage,setHistoryPage]=useState(0);
  const [riderPage,setRiderPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [incidentBusy,setIncidentBusy]=useState(false);
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const startAttempt=useRef<{id:string;direction:TripDirection}|null>(null);
  const params=new URLSearchParams({workspaceId,routeId:route.id});
  const history=useAcademicResource<TransportTripList>(tripId?undefined:endpoint+'?'+params+'&page='+historyPage,true);
  const detail=useAcademicResource<TransportTripDetail>(tripId?endpoint+'?'+params+'&tripId='+tripId+'&page='+riderPage:undefined,true);
  const resource=tripId?detail:history;
  const current=detail.data;

  function openTrip(id:string) {
    setRiderPage(0);setConfirm(false);setError('');setTripId(id);
  }

  async function save(action:'start'|'mark'|'complete',id:string,values:Record<string,unknown>) {
    if(busy||incidentBusy||resource.loading)return;
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,routeId:route.id,tripId:id,action,...values,
      })});
      if(action==='start') {
        startAttempt.current=null;
        openTrip(id);
      } else {
        setConfirm(false);
        detail.reload();
      }
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save the trip.');
      setConfirm(false);
      resource.reload();
    } finally {setBusy(false)}
  }

  function start(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const direction=new FormData(event.currentTarget).get('direction');
    if(direction!=='pickup'&&direction!=='dropoff')return;
    if(startAttempt.current?.direction!==direction)startAttempt.current={id:crypto.randomUUID(),direction};
    void save('start',startAttempt.current.id,{direction});
  }

  const controlsDisabled=busy||incidentBusy||resource.loading||!!resource.error;
  return <Modal title="Route trips" eyebrow="" className="arts-asset-editor transport-editor" closeOnBackdrop={!busy&&!incidentBusy}
    onClose={()=>{if(!busy&&!incidentBusy)onClose()}}>
    <div className="modal-body transport-allocation">
      <p className="arts-asset-context"><strong>{route.name}</strong> · {route.code}</p>
      {tripId&&<button type="button" className="text-button" disabled={busy||incidentBusy} onClick={()=>{
        openTrip('');setHistoryPage(0);history.reload();
      }}>Back to trip list</button>}
      {(error||resource.error)&&<p role="alert" className="error">{error||resource.error}{' '}
        {resource.error&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setError('');resource.reload()}}>Retry</button>}</p>}
      {resource.loading&&!resource.data&&<p role="status">Loading trips…</p>}
      {!tripId&&history.data&&<>
        {history.data.activeTrip?<div className="transport-trip-active">
          <div><strong>{tripDirections[history.data.activeTrip.direction]} in progress</strong>
            <p className="arts-asset-context">{displayDate(history.data.activeTrip.date)} · Started {time(history.data.activeTrip.startedAt,history.data.timezone)}</p></div>
          <button type="button" className="button primary" disabled={controlsDisabled}
            onClick={()=>{if(history.data?.activeTrip)openTrip(history.data.activeTrip.id)}}>Open trip</button>
        </div>:history.data.routeActive?<form className="transport-trip-active" onSubmit={start}>
          <Field label="Run type"><select name="direction" required defaultValue="">
            <option value="">Choose pickup or drop-off</option>
            {Object.entries(tripDirections).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <button type="submit" className="button primary" disabled={controlsDisabled}>{busy?'Starting…':'Start trip'}</button>
        </form>:<p className="arts-asset-context">Activate this route to start a new trip.</p>}
        <h3 className="transport-trip-heading">Completed trips</h3>
        {history.data.records.length>0?<ul className="arts-assets-list">
          {history.data.records.map(trip=><li className="arts-asset-row" key={trip.id}>
            <div className="arts-asset-main"><h3>{tripDirections[trip.direction]}</h3>
              <p>{displayDate(trip.date)} · Started {time(trip.startedAt,history.data!.timezone)}</p></div>
            <button type="button" className="button" disabled={busy} onClick={()=>openTrip(trip.id)}>View trip</button>
          </li>)}
        </ul>:<p className="arts-asset-context">No completed trips for this route yet.</p>}
        <TransportPagination page={historyPage} hasMore={history.data.hasMore} loading={history.loading||busy} onChange={setHistoryPage}/>
      </>}
      {tripId&&current&&<>
        <div className="transport-trip-active">
          <div><h3 className="transport-trip-heading">{tripDirections[current.direction]}</h3>
            <p className="arts-asset-context">{displayDate(current.date)} · Started {time(current.startedAt,current.timezone)}</p>
            {current.completedAt&&<p className="arts-asset-context">Completed {time(current.completedAt,current.timezone)}</p>}</div>
          <Badge tone={current.completedAt?'sage':'neutral'}>{current.completedAt?'Completed':'In progress'}</Badge>
        </div>
        <p role="status" className="arts-asset-context">{current.marked} of {current.total} students {current.direction==='pickup'?'picked up':'dropped off'}</p>
        {!current.completedAt&&(confirm?<div className="transport-trip-confirm">
          <p>{current.total-current.marked>0
            ?`Complete this trip with ${current.total-current.marked} unmarked? Their marks will stay blank.`
            :'Complete this trip and lock its marks?'}</p>
          <div className="arts-asset-controls">
            <button type="button" className="button" disabled={busy} onClick={()=>setConfirm(false)}>Keep trip open</button>
            <button type="button" className="button primary" disabled={controlsDisabled}
              onClick={()=>void save('complete',current.id,{revision:current.revision})}>{busy?'Completing…':'Confirm completion'}</button>
          </div>
        </div>:<button type="button" className="button" disabled={controlsDisabled} onClick={()=>setConfirm(true)}>Complete trip</button>)}
        <TripIncidents key={current.id} workspaceId={workspaceId} tripId={current.id} disabled={busy||confirm} onSaving={setIncidentBusy}/>
        {current.records.length>0?<ul className="arts-assets-list transport-trip-roster" aria-label="Trip roster">
          {current.records.map(rider=><li className="arts-asset-row" key={rider.id}>
            <div className="arts-asset-main">
              <h3>{rider.studentName??'Student no longer at this campus'}{rider.reference&&<> <small>{rider.reference}</small></>}</h3>
              <p>{rider.stopName} · Scheduled {rider.stopTime}</p>
              <p>{rider.markedAt?(current.direction==='pickup'?'Picked up':'Dropped off')+' at '+time(rider.markedAt,current.timezone):'Unmarked'}</p>
            </div>
            {!current.completedAt&&rider.studentName&&<button type="button" className="button" disabled={controlsDisabled||confirm}
              onClick={()=>void save('mark',current.id,{riderId:rider.id,revision:rider.revision,marked:!rider.markedAt})}>
              {rider.markedAt?'Undo mark':current.direction==='pickup'?'Mark picked up':'Mark dropped off'}
            </button>}
          </li>)}
        </ul>:<p className="arts-asset-context">No students were allocated when this trip started.</p>}
        <TransportPagination page={riderPage} hasMore={current.hasMore} loading={detail.loading||busy} onChange={setRiderPage}/>
      </>}
    </div>
  </Modal>;
}
