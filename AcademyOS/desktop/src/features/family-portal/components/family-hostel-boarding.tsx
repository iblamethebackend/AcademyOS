'use client';

import type {FamilyHostelBoarding,FamilyHostelLeave,FamilyHostelRollCall} from '@/features/hostel/lib/family-hostel';
import {dateLabel} from '@/features/teacher/lib/model';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const leaveLabels:Record<FamilyHostelLeave['status'],string>={
  pending:'Awaiting approval',approved:'Approved',declined:'Declined',expired:'Leave window passed',
  on_leave:'Out on approved leave',overdue:'Return overdue',returned:'Returned to hostel',
};
const rollCallLabels:Record<FamilyHostelRollCall['status'],string>={
  present:'Present',absent:'Absent',on_leave:'Out on approved leave',awaiting_recheck:'Awaiting recheck after return',
};

export function FamilyHostelBoarding({link}:{link:string}) {
  const url='/api/family/hostel?'+new URLSearchParams({link});
  const {data,error,loading,reload}=useAcademicResource<FamilyHostelBoarding>(url,true);
  const assignment=data?.assignment;

  return <section className="family-panel" id="family-hostel-boarding" aria-labelledby="family-hostel-boarding-title">
    <header className="family-boarding-heading">
      <h2 id="family-hostel-boarding-title">Hostel and boarding</h2>
      <button type="button" className="button" disabled={loading} onClick={reload}>
        {loading && data?'Refreshing…':error?'Retry':'Refresh status'}
      </button>
    </header>
    {loading && !data && <AppLoading label="Loading boarding details…"/>}
    {error && <p role="alert" className="error">{error}</p>}
    {data && (assignment?<dl className="family-boarding-summary" aria-live="polite">
      <div>
        <dt>Room and bed</dt>
        <dd><strong>{assignment.roomName} · {assignment.bedLabel}</strong>
          <p>{assignment.campusName}</p>
        </dd>
      </div>
      <div>
        <dt>Leave status</dt>
        <dd><LeaveStatus leave={data.leave} timezone={data.timezone}/></dd>
      </div>
      <div>
        <dt>Latest night roll call</dt>
        <dd>{data.rollCall?<>
          <strong>{rollCallLabels[data.rollCall.status]}</strong>
          <p>Night of <time dateTime={data.rollCall.date}>
            {dateLabel(data.rollCall.date,{day:'numeric',month:'short',year:'numeric'})}
          </time></p>
        </>:<strong>No roll call recorded yet</strong>}</dd>
      </div>
    </dl>:<p>Your child has no current room and bed assignment.</p>)}
  </section>;
}

function LeaveStatus({leave,timezone}:{leave:FamilyHostelLeave|null;timezone:string}) {
  if (!leave) return <strong>No leave recorded</strong>;
  const clock=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:timezone});
  const time=(value:string)=><time dateTime={value}>{clock.format(new Date(value))}</time>;
  const scheduled=leave.status==='approved' || leave.status==='pending';

  return <>
    <strong>{leaveLabels[leave.status]}</strong>
    {scheduled && <p>Starts {time(leave.startsAt)}</p>}
    {(scheduled || leave.status==='on_leave' || leave.status==='overdue') && <p>Expected return {time(leave.expectedReturnAt)}</p>}
    {leave.returnedAt && <p>{time(leave.returnedAt)}</p>}
    {(leave.status==='expired' || leave.status==='declined') && <p>Requested start {time(leave.startsAt)}</p>}
  </>;
}
