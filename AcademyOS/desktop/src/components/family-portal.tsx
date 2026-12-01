'use client';

import {useState,type FormEvent} from 'react';
import {familyRoleLabels,type FamilyChoice,type FamilyDay} from '@/lib/family-portals';
import {dateLabel} from '@/lib/teacher/model';
import {DashIcon as Icon} from './dashboard-icons';
import {Badge} from './ui';
import {FamilyStudentAccessConsent} from './family-student-access-consent';
import {FamilySchoolNotices} from './family-school-notices';
import {SchoolCalendar} from './school-calendar';
import {FamilyPermissionSlips} from './calendar-permission-slips';
import {FamilyAuthorisedPickup} from './authorised-pickup';
import {ParentTeacherMeetings} from './parent-teacher-meetings';
import {ParentTeacherMessaging} from './parent-teacher-messaging';
import {StudentLeaveRequests} from './student-leave-requests';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import {GuardianFeeStatement} from './fee-ledger';
import {GuardianCertificates,StudentDocuments} from './certificate-requests';
import {FamilyReportCards} from './report-cards';
import {FamilyLibrary} from './family-library';
import {FamilyTransport} from './family-transport';
import {FamilyHostelBoarding} from './family-hostel-boarding';
import {FamilyTransportAlerts} from './family-transport-alerts';
import {FamilyMedicalVisits} from './medical-room';
import {FamilyCampConsent,FamilyConsentReminders} from './family-camp-consent';
import {FamilyCampHistory} from './family-camp-history';
import {FamilyVaccinationAlert} from './family-vaccination-alert';
import {FamilyHealthProfile} from './medical-health-profile';
import {StudentWellbeingCheckIn} from './student-wellbeing-check-in';
import {GuardianCounsellingSummaries} from './guardian-counselling-summaries';

const endpoint = '/api/family';
const homeworkStatus = {not_received:'Not received',received:'Received',graded:'Graded'};

export function FamilyPortal() {
  const access = useAcademicResource<{choices:FamilyChoice[]}>(endpoint);
  const [selected,setSelected] = useState('');
  const [review,setReview]=useState<{link:string;camp:string;attempt:number}>();
  const active = access.data?.choices.filter(choice=>choice.student) ?? [];
  const pending = access.data?.choices.filter(choice=>!choice.student) ?? [];
  const current = active.find(choice=>choice.id===selected) ?? active[0];
  return <>
    <div className="family-heading">
      <div>
        <h1>{current?.role==='student' ? 'Student Today' : current ? 'Parent Home' : 'Family portal'}</h1>
        {current?.student && <p>{[current.student.name,current.student.className || current.student.grade,current.student.campus,current.school].filter(Boolean).join(' · ')}</p>}
      </div>
      {active.length>1 && <label className="family-switch">Switch student
        <select value={current?.id ?? ''} onChange={event=>{setReview(undefined);setSelected(event.target.value)}}>
          {active.map(choice=><option key={choice.id} value={choice.id}>{choice.student!.name} · {choice.school}{choice.student!.campus?' · '+choice.student!.campus:''}</option>)}
        </select>
      </label>}
    </div>
    {access.loading && <p role="status">Checking your school access…</p>}
    {access.error && <p role="alert" className="error">{access.error} <button className="text-button" type="button" onClick={access.reload}>Retry</button></p>}
    {access.data && !current && !pending.length && <section className="family-panel">
      <h2>No school access yet</h2><p>Ask your school office to link your verified email to the student record.</p>
    </section>}
    {pending.length>0 && <section className="family-panel" aria-labelledby="family-invitations">
      <h2 id="family-invitations">School access to accept</h2>
      {pending.map(choice=><AcceptAccess key={choice.id} choice={choice} onAccepted={()=>{
        setSelected(choice.id);
        access.reload();
      }}/>)}
    </section>}
    {current?.role==='guardian'&&active.filter(choice=>choice.role==='guardian').map(choice=>
      <FamilyConsentReminders key={choice.id} link={choice.id} child={choice.student!.name} onReview={camp=>{
        setSelected(choice.id);
        setReview(previous=>({link:choice.id,camp,attempt:(previous?.attempt??0)+1}));
      }}/>)}
    {current?.role==='guardian' && current.student &&
      <FamilyStudentAccessConsent key={current.id} link={current.id} child={current.student.name}/>}
    {current && <StudentDay review={review?.link===current.id?review:undefined} key={current.id} link={current.id} child={current.student!.name} guardian={current.role==='guardian'}/>}
  </>;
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
  return total ? Math.round(100*present/total)+'%' : '—';
}

function StudentDay({link,guardian,child,review}:{link:string;guardian:boolean;child:string;review?:{camp:string;attempt:number}}) {
  const [campHistory,setCampHistory]=useState({open:false,camp:''});
  const [calendarRefresh,setCalendarRefresh]=useState(0);
  const resource = useAcademicResource<FamilyDay>(endpoint+'?'+new URLSearchParams({link}));
  const day = resource.data;
  if (resource.loading) return <p role="status">Loading this school day…</p>;
  if (resource.error) return <p role="alert" className="error">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>;
  if (!day) return null;
  const attendance = day.attendance;
  return <>
    <p className="family-date"><Icon name="calendar" size={16}/>{dateLabel(day.date,{weekday:'long',day:'numeric',month:'long'})}</p>
    <nav className="family-jump" aria-label="School day sections">
      <a href="#family-attendance">Attendance</a>{guardian && <a href="#family-leave">Leave</a>}<a href="#family-timetable">Timetable</a>
      <a href="#family-homework">Homework</a><a href="#family-notices">Notices</a><a href="#school-calendar">Calendar</a>
      {guardian&&<a href="#family-permission-slips">Permission slips</a>}
      {guardian&&<a href="#family-authorised-pickup">Authorised pickup</a>}
      {guardian&&<a href="#parent-teacher-messages">Messages</a>}
      {guardian&&<a href="#parent-teacher-meetings" aria-label="Parent–teacher meetings">Meetings</a>}
      <a href="#family-report-cards">Report cards</a><a href="#family-library">Library</a>
      {!guardian&&<><a href="#family-documents">My documents</a><a href="#family-wellbeing">Wellbeing check-in</a></>}
      {guardian && <><a href="#family-counselling-summaries">Counselling summaries</a><a href="#family-ride-alerts">Ride alerts</a><a href="#family-transport">Transport</a><a href="#family-hostel-boarding">Hostel and Boarding</a><a href="#family-medical-visits">Medical Room</a><a href="#family-camp-consent">Vaccination consent</a><a href="#family-camp-history">Camp history</a><a href="#family-health-profile">Health profile</a><a href="#family-fees">Fees</a><a href="#family-certificates">Certificates</a></>}
    </nav>
    {guardian && <><FamilyVaccinationAlert link={link} onView={camp=>{
      setCampHistory({open:true,camp});
      requestAnimationFrame(()=>document.getElementById('family-camp-history-title')?.focus());
    }}/><FamilyTransportAlerts link={link}/></>}
    {guardian && <StudentLeaveRequests link={link} child={child}/>}
    {guardian && <ParentTeacherMessaging link={link}/>}
    {guardian ? <GuardianCounsellingSummaries link={link}/> : <StudentWellbeingCheckIn link={link}/>}
    <div className="family-day-grid">
      <section className="family-panel" id="family-attendance" aria-labelledby="family-attendance-title">
        <h2 id="family-attendance-title">Attendance</h2>
        <dl className="family-stats">
          <div><dt>Today</dt><dd>{attendance.today ?? 'Awaiting register'}</dd></div>
          <div><dt>This month</dt><dd>{ratio(attendance.monthOnSite,attendance.monthRecorded)}</dd></div>
          {day.yearLabel && <div><dt>Academic year</dt><dd>{ratio(attendance.yearOnSite,attendance.yearRecorded)}</dd></div>}
        </dl>
        <p>Based on the latest finalized mark each day. Late counts as present and excused days are excluded from percentages.</p>
      </section>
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
      <FamilySchoolNotices link={link} recent={day.notices}/>
    </div>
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
