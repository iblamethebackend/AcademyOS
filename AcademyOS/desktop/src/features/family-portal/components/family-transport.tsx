'use client';

import type {FamilyTransportDay,FamilyTransportRun,FamilyTransportStop,TripDirection} from '@/features/transport/lib/transport';
import {dateLabel} from '@/features/teacher/lib/model';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const directions=['pickup','dropoff'] as const;
const labels={pickup:'Pickup',dropoff:'Drop-off'} as const;

export function FamilyTransport({link}:{link:string}) {
  const resource=useAcademicResource<FamilyTransportDay>('/api/family/transport?'+new URLSearchParams({link}),true);
  const {data,loading,error,reload}=resource;
  const assignment=data?.assignment;

  return <section className="family-panel" id="family-transport" aria-labelledby="family-transport-title">
    <header className="family-transport-heading">
      <h2 id="family-transport-title">Transport</h2>
      <button className="button" type="button" disabled={loading} onClick={reload}>
        {loading&&data?'Refreshing…':error?'Retry':'Refresh status'}
      </button>
    </header>
    {loading&&!data&&<AppLoading label="Loading your child’s transport…"/>}
    {error&&<p role="alert" className="error">{error}</p>}
    {data&&<div className="family-transport-body">
      {assignment?<div>
        <h3>{assignment.routeName} <small>{assignment.routeCode}</small></h3>
        {!assignment.active&&<p>This route is currently inactive.</p>}
        <dl className="family-transport-columns">
          {directions.map(direction=><AssignedStop key={direction} direction={direction} stop={assignment[direction]}/>)}
        </dl>
      </div>:<p>No transport route is currently assigned to this child.</p>}
      {(assignment||data.runs.pickup||data.runs.dropoff)&&<div aria-live="polite" aria-atomic="true">
        <h3>Today’s ride <small>{dateLabel(data.today,{weekday:'short',day:'numeric',month:'short'})}</small></h3>
        <dl className="family-transport-columns">
          {directions.map(direction=><RideStatus key={direction} direction={direction} run={data.runs[direction]} timezone={data.timezone}/>)}
        </dl>
      </div>}
    </div>}
  </section>;
}

function AssignedStop({direction,stop}:{direction:TripDirection;stop:FamilyTransportStop}) {
  return <div>
    <dt>{labels[direction]} stop</dt>
    <dd><strong>{stop.name}</strong>
      <p>Scheduled <time dateTime={stop.time}>{stop.time}</time>{stop.landmark&&' · '+stop.landmark}</p>
    </dd>
  </div>;
}

function RideStatus({direction,run,timezone}:{direction:TripDirection;run?:FamilyTransportRun;timezone:string}) {
  const status=run?.markedAt?(direction==='pickup'?'Picked up':'Dropped off')
    :!run?'No run recorded':run.completedAt?'Run ended · No mark recorded':'Run in progress · Awaiting mark';
  return <div>
    <dt>{labels[direction]} status</dt>
    <dd>
      <strong>{status}</strong>
      {run?.markedAt&&<p><time dateTime={run.markedAt}>{new Intl.DateTimeFormat('en-GB',{
        timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23',
      }).format(new Date(run.markedAt))}</time> · {run.stopName}</p>}
    </dd>
  </div>;
}
