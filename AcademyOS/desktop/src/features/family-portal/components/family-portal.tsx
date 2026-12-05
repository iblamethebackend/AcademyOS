'use client';

import {useState,type FormEvent} from 'react';
import {familyRoleLabels,type FamilyChoice,type FamilyDay} from '@/features/family-portal/lib/family-portals';
import {dateLabel} from '@/shared/lib/dates';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Badge} from '@/shared/ui/primitives';
import {FamilyStudentAccessConsent} from './family-student-access-consent';
import {FamilySchoolNotices} from './family-school-notices';
import {SchoolCalendar} from '@/features/academics/components/school-calendar';
import {FamilyPermissionSlips} from '@/features/academics/components/calendar-permission-slips';
import {FamilyAuthorisedPickup} from '@/features/front-office/components/authorised-pickup';
import {ParentTeacherMeetings} from '@/features/communications/components/parent-teacher-meetings';
import {ParentTeacherMessaging} from '@/features/communications/components/parent-teacher-messaging';
import {StudentLeaveRequests} from '@/features/academics/components/student-leave-requests';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {GuardianFeeStatement} from '@/features/finance/components/fee-ledger';
import {GuardianCertificates,StudentDocuments} from '@/features/front-office/components/certificate-requests';
import {FamilyReportCards} from '@/features/exams/components/report-cards';
import {FamilyLibrary} from './family-library';
import {FamilyTransport} from './family-transport';
import {FamilyHostelBoarding} from './family-hostel-boarding';
import {FamilyTransportAlerts} from './family-transport-alerts';
import {FamilyMedicalVisits} from '@/features/medical/components/medical-room';
import {FamilyCampConsent,FamilyConsentReminders} from './family-camp-consent';
import {FamilyCampHistory} from './family-camp-history';
import {FamilyVaccinationAlert} from './family-vaccination-alert';
import {FamilyHealthProfile} from '@/features/medical/components/medical-health-profile';
import {StudentWellbeingCheckIn} from './student-wellbeing-check-in';
import {GuardianCounsellingSummaries} from './guardian-counselling-summaries';
import {FamilyPortalFrame} from './family-portal-frame';
import {ChangeFeedProvider} from '@/shared/hooks/change-feed-provider';
import {AppEmpty,AppError,AppLoading,SummaryStrip} from '@/shared/ui/workspace-data';

const endpoint = '/api/family';
const homeworkStatus = {not_received:'Not received',received:'Received',graded:'Graded'};

export function FamilyPortal({account}:{account:{name:string;email:string}}) {
  const access = useAcademicResource<{choices:FamilyChoice[]}>(endpoint,false,['family_links','workspaces']);
  const [selected,setSelected] = useState('');
  const [review,setReview]=useState<{link:string;camp:string;attempt:number}>();
  const active = access.data?.choices.filter(choice=>choice.student) ?? [];
  const pending = access.data?.choices.filter(choice=>!choice.student) ?? [];
  const current = active.find(choice=>choice.id===selected) ?? active[0];
  return <FamilyPortalFrame account={account} school={current?.school ?? pending[0]?.school ?? ''} student={current?.student?.name}
    role={current ? current.role==='student' ? 'student' : 'guardian' : null}>
    {current && <ChangeFeedProvider key={current.id} link={current.id} refreshOn={[]}/>}
    <div className="family-heading">
      <div>
        <h1>{current?.role==='student' ? 'My school day' : current ? 'Parent home' : 'Family portal'}</h1>
        {current?.student && <p>{[current.student.name,current.student.className || current.student.grade,current.student.campus,current.school].filter(Boolean).join(' · ')}</p>}
      </div>
      {active.length>1 && <label className="family-switch">Switch student
        <select value={current?.id ?? ''} onChange={event=>{setReview(undefined);setSelected(event.target.value)}}>
          {active.map(choice=><option key={choice.id} value={choice.id}>{choice.student!.name} · {choice.school}{choice.student!.campus?' · '+choice.student!.campus:''}</option>)}
        </select>
      </label>}
    </div>
    {access.loading && <AppLoading label="Checking your school access…"/>}
    {access.error && <AppError title="School access could not be checked" message={access.error} onRetry={access.reload}/>}
    {access.data && !current && !pending.length && <section className="family-panel">
      <AppEmpty title="No school access yet">Ask your school office to link your verified email to the student record.</AppEmpty>
    </section>}
    {pending.length>0 && <section className="family-panel" aria-labelledby="family-invitations">
      <h2 id="family-invitations">School access to accept</h2>
      {pending.map(choice=><AcceptAccess key={choice.id} choice={choice} onAccepted={()=>{
        setSelected(choice.id);
        access.reload();
      }}/>)}
    </section>}
    {current?.role==='guardian'&&active.filter(choice=>choice.role==='guardian').map(choice=>
      <FamilyConsentReminders key={"reminders-"+choice.id} link={choice.id} child={choice.student!.name} onReview={camp=>{
        setSelected(choice.id);
        setReview(previous=>({link:choice.id,camp,attempt:(previous?.attempt??0)+1}));
      }}/>)}
    {current?.role==='guardian' && current.student &&
      <FamilyStudentAccessConsent key={"consent-"+current.id} link={current.id} child={current.student.name}/>}
    {current && <StudentDay review={review?.link===current.id?review:undefined} key={"day-"+current.id} link={current.id} child={current.student!.name} guardian={current.role==='guardian'}/>}
  </FamilyPortalFrame>;
}

function AcceptAccess({choice,onAccepted}:{choice:FamilyChoice;onAccepted:()=>void}) {
  const [accepted,setAccepted] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted || busy) return;
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({link:choice.id,accepted})});
      onAccepted();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Access could not be accepted.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="family-consent" onSubmit={submit}>
    <h3>{choice.school} · {familyRoleLabels[choice.role]}</h3>
    <label className="family-check">
      <input type="checkbox" checked={accepted} onChange={event=>setAccepted(event.target.checked)} disabled={busy}/>
      <span>I agree to use this portal for the student records my school has assigned to my account.</span>
    </label>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="button primary" type="submit" disabled={!accepted || busy}>{busy?'Accepting…':'Accept access'}</button>
  </form>;
}

function ratio(present:number,total:number) {
  return total ? Math.round(100*present/total)+'%' : 'Not yet';
}

function StudentDay({link,guardian,child,review}:{link:string;guardian:boolean;child:string;review?:{camp:string;attempt:number}}) {
  const [campHistory,setCampHistory]=useState({open:false,camp:''});
  const [calendarRefresh,setCalendarRefresh]=useState(0);
  const resource = useAcademicResource<FamilyDay>(endpoint+'?'+new URLSearchParams({link}));
  const day = resource.data;
  if (resource.loading) return <AppLoading variant="skeleton" rows={4} label="Loading this school day…"/>;
  if (resource.error) return <AppError title="This school day could not load" message={resource.error} onRetry={resource.reload}/>;
  if (!day) return null;
  return <>
    <FamilyDayDate date={day.date}/>
    {guardian && <><FamilyVaccinationAlert link={link} onView={camp=>{
      setCampHistory({open:true,camp});
      requestAnimationFrame(()=>document.getElementById('family-camp-history-title')?.focus());
    }}/><FamilyTransportAlerts link={link}/></>}
    <FamilyDayOverview day={day} notices={<FamilySchoolNotices link={link} recent={day.notices}/>}/>
    {guardian && <StudentLeaveRequests link={link} child={child}/>}
    {guardian && <ParentTeacherMessaging link={link}/>}
    {guardian ? <GuardianCounsellingSummaries link={link}/> : <StudentWellbeingCheckIn link={link}/>}
    {guardian&&<ParentTeacherMeetings link={link} onChanged={()=>setCalendarRefresh(value=>value+1)}/>}
    <SchoolCalendar link={link} refresh={calendarRefresh}/>
    {guardian&&<FamilyPermissionSlips link={link} child={child}/>}
    {guardian&&<FamilyAuthorisedPickup link={link} child={child}/>}
    {guardian && <><FamilyTransport link={link}/><FamilyHostelBoarding link={link}/><FamilyMedicalVisits key={link} link={link}/><FamilyCampConsent key={review?.attempt??0} target={review?.camp} link={link} child={child}/><FamilyCampHistory link={link} open={campHistory.open} camp={campHistory.camp}
      onToggle={open=>setCampHistory({open,camp:''})}/><FamilyHealthProfile link={link}/></>}
    <FamilyReportCards link={link}/>
    {!guardian && <StudentDocuments link={link}/>}
    <FamilyLibrary link={link} guardian={guardian}/>
    {guardian && <><GuardianFeeStatement link={link}/><GuardianCertificates link={link}/></>}
  </>;
}

export function FamilyDayDate({date}:{date:string}) {
  return <p className="family-date"><Icon name="calendar" size={16}/>{dateLabel(date,{weekday:'long',day:'numeric',month:'long'})}</p>;
}

export function FamilyDayOverview({day,notices}:{day:FamilyDay;notices:React.ReactNode}) {
  const attendance = day.attendance;
  return <>
    <section className="family-today" id="family-attendance" aria-labelledby="family-attendance-title">
      <h2 id="family-attendance-title" className="app-sr-only">Attendance</h2>
      <SummaryStrip entries={[
        {label:'Attendance today',value:attendance.today ?? 'Awaiting register'},
        {label:'Attendance this month',value:ratio(attendance.monthOnSite,attendance.monthRecorded),note:attendance.monthRecorded?`${attendance.monthOnSite} of ${attendance.monthRecorded} school days present`:'No registers finalized this month'},
        ...(day.yearLabel?[{label:'Attendance this year',value:ratio(attendance.yearOnSite,attendance.yearRecorded),note:attendance.yearRecorded?`${day.yearLabel} · ${attendance.yearOnSite} of ${attendance.yearRecorded} days`:day.yearLabel+' · no registers yet'}]:[]),
        {label:'Periods today',value:day.periods.length,note:day.periods.length?`${day.periods[0].startsAt} to ${day.periods[day.periods.length-1].endsAt}`:'No periods scheduled'},
        {label:'Homework',value:day.homework.length,note:day.homework.length?'Open assignments from your class':'Nothing set right now'},
      ]}/>
      <p className="family-footnote">Attendance uses the latest finalized mark each day. Late counts as present and excused days are excluded from percentages.</p>
    </section>
    <div className="family-day-grid">
      <section className="family-panel" id="family-timetable" aria-labelledby="family-timetable-title">
        <h2 id="family-timetable-title">Today’s timetable</h2>
        {day.periods.length ? <ul className="family-list">{day.periods.map(period=><li className="family-period" key={period.id}>
          <time>{period.startsAt}–{period.endsAt}</time>
          <div><strong>{period.subject}</strong><small>{[period.teacher,period.room].filter(Boolean).join(' · ')}</small></div>
          {period.covered && <Badge tone="neutral">Cover</Badge>}
        </li>)}</ul> : <p>No periods scheduled today.</p>}
      </section>
      <section className="family-panel" id="family-homework" aria-labelledby="family-homework-title">
        <h2 id="family-homework-title">Homework</h2>
        {day.homework.length ? <ul className="family-list">{day.homework.map(item=><li key={item.id}>
          <details><summary><span><strong>{item.title}</strong><small>{item.subject} · Due {dateLabel(item.dueDate)}</small></span>
            <Badge tone="neutral">{item.status==='closed'?'Closed':homeworkStatus[item.progress]}</Badge></summary>
            <p className="family-long">{item.instructions}</p>
          </details>
        </li>)}</ul> : <p>No current homework from your class.</p>}
      </section>
      {notices}
    </div>
  </>;
}
