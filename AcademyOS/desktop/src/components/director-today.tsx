'use client';

import {useEffect,useState} from 'react';
import {directorCampus,directorCampusAttendance,type DirectorAbsences,type DirectorDay,type DirectorPeriod} from '@/lib/director-today';
import {dateLabel} from '@/lib/teacher/model';
import {DashIcon as Icon} from './dashboard-icons';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import {WorkspaceHeader} from './ui/application-shell';
import {Metrics} from './ui/workspace-data';
import {Modal} from './ui';

const endpoint = '/api/staff/director-today';
type PeriodFilter = 'live' | 'all' | 'pending';
const filters: {id: PeriodFilter; label: string}[] = [
  {id:'live',label:'Live now'},{id:'all',label:'Full day'},{id:'pending',label:'Unfinalized'},
];
const periodsPageSize = 12;

export function DirectorToday({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<DirectorDay>(endpoint+'?'+new URLSearchParams({workspaceId}),true);
  const {reload} = resource;
  useEffect(()=>{
    const timer = window.setInterval(()=>{if (!document.hidden) reload()},60_000);
    document.addEventListener('visibilitychange',resume);
    function resume() {if (!document.hidden) reload()}
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);
    };
  },[reload]);
  const day = resource.data;
  return <div className="director-today">
    {!day && <>
      <WorkspaceHeader title="Director Today"/>
      {resource.loading && <div className="staff-card director-section" role="status">Loading school activity…</div>}
      {resource.error && <div className="staff-card director-section" role="alert">
        <p>{resource.error}</p><button className="button" type="button" onClick={resource.reload}>Retry</button>
      </div>}
    </>}
    {day && <DailyOverview day={day} workspaceId={workspaceId} refresh={reload} refreshing={resource.loading}/>}
  </div>;
}

function DailyOverview({day,workspaceId,refresh,refreshing}:{day:DirectorDay;workspaceId:string;refresh:()=>void;refreshing:boolean}) {
  const [preferredCampus,setCampusId] = useState('');
  const [filter,setFilter] = useState<PeriodFilter>('live');
  const [periodLimit,setPeriodLimit] = useState(periodsPageSize);
  const [preferredTeacher,setTeacherId] = useState('');
  const [teacherLimit,setTeacherLimit] = useState(10);
  const [absences,setAbsences] = useState<{period:DirectorPeriod;loading:boolean;result?:DirectorAbsences;error?:string}>();
  const campusId = day.campuses.some(campus=>campus.id===preferredCampus) ? preferredCampus : '';
  const view = directorCampus(day,campusId);
  const teacherId = view.teachers.some(teacher=>teacher.id===preferredTeacher) ? preferredTeacher : '';
  const attendance = view.attendance;
  const onSite = attendance.present + attendance.late;
  const recorded = onSite + attendance.absent + attendance.excused;
  const shownPeriods = filter==='live' ? view.live : filter==='pending' ? view.late : view.periods;
  const shownTeachers = teacherId ? view.teachers.filter(teacher=>teacher.id===teacherId) : view.teachers;
  const className = (classId:string) => day.classes[classId]?.name ?? 'Former class';
  const teacherName = (id:string) => day.teachers[id] ?? 'Former staff member';
  const date = dateLabel(day.date,{weekday:'long',day:'numeric',month:'long'});

  function selectCampus(id:string) {
    setCampusId(id);
    setFilter('live');
    setPeriodLimit(periodsPageSize);
    setTeacherId('');
    setTeacherLimit(10);
  }

  function selectPeriods(value:PeriodFilter) {
    setFilter(value);
    setPeriodLimit(periodsPageSize);
  }

  async function loadAbsences(period:DirectorPeriod) {
    setAbsences({period,loading:true});
    try {
      const result = await academicRequest<DirectorAbsences>(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId,periodId:period.id}),
      });
      setAbsences({period,loading:false,result});
    } catch (caught) {
      setAbsences({period,loading:false,error:caught instanceof Error ? caught.message : 'The absent students list is unavailable.'});
    }
  }

  return <>
    <WorkspaceHeader title="Director Today" description={date+' · '+day.time+' school time'} actions={<>
      {day.campuses.length>0 && <label className="director-campuses">Campus
        <select value={campusId} onChange={event=>selectCampus(event.target.value)}>
          <option value="">All campuses</option>
          {day.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
        </select>
      </label>}
      <button className="button" type="button" disabled={refreshing} onClick={refresh}>{refreshing?'Refreshing…':'Refresh'}</button>
    </>}/>
    <Metrics entries={[
      {label:'Students on site',value:<a href="#director-attendance" aria-label={recorded ? `View attendance for ${onSite} of ${recorded} students on site` : 'View attendance totals'}>
        {recorded ? onSite+' / '+recorded : '—'}</a>,
        note:recorded?Math.round(onSite/recorded*100)+'% of students with recorded attendance':'No finalized attendance yet',icon:'people'},
      {label:'Classes now',value:<a href="#director-live" aria-label={'View live classes ('+view.live.length+')'} onClick={()=>selectPeriods('live')}>{view.live.length}</a>,
        note:view.periods.length+' periods scheduled today',icon:'calendar'},
      {label:'Attendance follow-up',value:<a href="#director-live" aria-label={'View attendance follow-ups ('+view.late.length+')'} onClick={()=>selectPeriods('pending')}>{view.late.length}</a>,
        note:'Ended periods awaiting finalization',icon:'check'},
      {label:'Marks due today',value:<a href="#marks-windows" aria-label={'View marks windows ('+view.marks.due+' due today)'}>{view.marks.due}</a>,
        note:view.marks.overdue+' overdue',icon:'chart'},
    ]}/>

    <div className="director-day-grid">
      <section className="staff-card director-section" id="director-live" aria-labelledby="director-live-title">
        <div className="director-section-heading">
          <h2 id="director-live-title">Classes today</h2>
          <div className="director-filters" aria-label="Period view">
            {filters.map(item=><button key={item.id} type="button" aria-pressed={filter===item.id}
              onClick={()=>selectPeriods(item.id)}>{item.label}</button>)}
          </div>
        </div>
        {!shownPeriods.length && <p>{!view.periods.length?(campusId?'No periods are scheduled for this campus today.':'No periods are scheduled today.')
          : filter==='live'?'No classes are in session at this time.':'All ended periods have finalized registers.'}</p>}
        {!shownPeriods.length && filter==='live' && view.periods.length>0 &&
          <button className="text-button" type="button" onClick={()=>selectPeriods('all')}>View the full day</button>}
        {shownPeriods.length>0 && <ul className="director-list director-periods">
          {shownPeriods.slice(0,periodLimit).map(period=>{
            const instructor = period.coverTeacherId ?? period.teacherId;
            const running = period.startsAt<=day.time && period.endsAt>day.time;
            const register = period.register==='finalized'?'Attendance finalized':period.register==='draft'?'Attendance draft'
              : day.time<period.startsAt?'Scheduled':'Attendance pending';
            return <li key={period.id}>
              <span className="director-period-time">{period.startsAt}–{period.endsAt}</span>
              <div className="director-period-details">
                <strong>{className(period.classId)} · {period.subject}</strong>
                <small>{period.room || 'Room unassigned'}{running?' · In session':''}</small>
                <a className="director-teacher-link" href="#director-teacher-activity" onClick={()=>setTeacherId(instructor)}>
                  {teacherName(instructor)}{period.coverTeacherId?' · Cover':''}
                </a>
              </div>
              <div className="director-period-status">
                <span className="director-state" data-finalized={period.register==='finalized'}>{register}</span>
                {period.register==='finalized' && <small>{period.counts.present} present · {period.counts.late} late · {period.counts.absent} absent · {period.counts.excused} excused</small>}
                {period.register==='finalized' && period.counts.absent>0 && day.classes[period.classId] &&
                  <button className="text-button" type="button" aria-label={'View absences for '+className(period.classId)+' '+period.subject+' at '+period.startsAt}
                    onClick={()=>void loadAbsences(period)}>View absences</button>}
              </div>
            </li>;
          })}
        </ul>}
        {shownPeriods.length>periodLimit && <button className="button" type="button" onClick={()=>setPeriodLimit(limit=>limit+periodsPageSize)}>Show more periods</button>}
      </section>
      <section className="staff-card director-section" aria-labelledby="director-attention-title">
        <h2 id="director-attention-title">Needs attention</h2>
        {!view.late.length && !view.marks.overdue && !view.marks.due && <p>No attendance or marks follow-ups for this view.</p>}
        <ul className="director-list director-alerts">
          {view.late.length>0 && <li><Icon name="clock" size={17}/><a href="#director-live" onClick={()=>selectPeriods('pending')}>
            {view.late.length} ended {view.late.length===1?'period needs':'periods need'} attendance finalized</a></li>}
          {view.marks.overdue>0 && <li><Icon name="warning" size={17}/><a href="#marks-windows">{view.marks.overdue} overdue {view.marks.overdue===1?'marks window':'marks windows'}</a></li>}
          {view.marks.due>0 && <li><Icon name="calendar" size={17}/><a href="#marks-windows">{view.marks.due} {view.marks.due===1?'marks window closes':'marks windows close'} today</a></li>}
        </ul>
        {view.cover>0 && <p><a href="#period-substitutions">{view.cover} {view.cover===1?'period has':'periods have'} cover assigned</a></p>}
        {day.holidays.length>0 && <div className="director-upcoming">
          <h3>Upcoming holidays</h3>
          <ul className="director-list">{day.holidays.map(holiday=><li key={holiday.id}>
            <time dateTime={holiday.date}>{dateLabel(holiday.date)}</time><span>{holiday.name}</span>
          </li>)}</ul>
        </div>}
      </section>
    </div>

    <section className="staff-card director-section" id="director-attendance" aria-labelledby="director-attendance-title">
      <div className="director-section-heading"><h2 id="director-attendance-title">Attendance by campus</h2>
        <span>{view.students} {view.students===1?'student':'students'} on roll{campusId?' at this campus':''}</span>
      </div>
      <dl className="director-inline-counts">
        <div><dt>Present</dt><dd>{attendance.present}</dd></div><div><dt>Late</dt><dd>{attendance.late}</dd></div>
        <div><dt>Absent</dt><dd>{attendance.absent}</dd></div><div><dt>Excused</dt><dd>{attendance.excused}</dd></div>
      </dl>
      <p>Totals use each student’s latest finalized period mark today.</p>
      {day.campuses.length>1 && <ul className="director-list director-campus-list">{day.campuses.map(campus=>{
        const totals = directorCampusAttendance(day,campus.id);
        const marks = totals.attendance;
        return <li key={campus.id}>
          <strong>{campus.name}</strong><span>{totals.students} on roll</span>
          <span>{marks.present} present · {marks.late} late · {marks.absent} absent · {marks.excused} excused</span>
          <button className="text-button" type="button" aria-label={'View periods for '+campus.name}
            onClick={()=>{selectCampus(campus.id);selectPeriods('all');document.getElementById('director-live')?.scrollIntoView({block:'start'})}}>View periods</button>
        </li>;
      })}</ul>}
    </section>

    <section className="staff-card director-section" id="director-teacher-activity" aria-labelledby="director-teacher-title">
      <div className="director-section-heading"><h2 id="director-teacher-title">Teacher activity</h2>
        {view.teachers.length>0 && <label className="director-campuses">Teacher
          <select value={teacherId} onChange={event=>{setTeacherId(event.target.value);setTeacherLimit(10)}}>
            <option value="">All teachers with activity</option>
            {view.teachers.map(teacher=><option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
          </select>
        </label>}
      </div>
      <dl className="director-inline-counts">
        <div><dt>Homework published</dt><dd>{view.homework.published}</dd></div>
        <div><dt>Homework due today</dt><dd>{view.homework.due}</dd></div>
        <div><dt>Homework grades saved</dt><dd>{view.homework.graded}</dd></div>
        <div><dt>Marks sheets submitted</dt><dd>{view.marks.submitted}</dd></div>
      </dl>
      {!shownTeachers.length && <p>Teacher activity will appear when periods, homework or marks windows are recorded.</p>}
      {shownTeachers.slice(0,teacherLimit).map(teacher=><details className="director-teacher" key={teacher.id+':'+teacherId} open={teacherId ? true : undefined}>
        <summary><Icon name="chevron" size={16}/><strong>{teacher.name}</strong>
          <span className="director-task-count">{teacher.finalized} / {teacher.periods} registers</span></summary>
        <dl className="director-inline-counts">
          <div><dt>Finalized by period end</dt><dd>{teacher.onTime}</dd></div>
          <div><dt>Periods covering</dt><dd>{teacher.cover}</dd></div>
          <div><dt>Homework published</dt><dd>{teacher.homework}</dd></div>
          <div><dt>Homework grades saved</dt><dd>{teacher.graded}</dd></div>
          <div><dt>Open marks windows</dt><dd>{teacher.marksOpen}</dd></div>
          <div><dt>Marks sheets submitted</dt><dd>{teacher.marksSubmitted}</dd></div>
        </dl>
      </details>)}
      {shownTeachers.length>teacherLimit && <button className="button" type="button" onClick={()=>setTeacherLimit(limit=>limit+10)}>Show more teachers</button>}
      <p><a href="#director-work">View assigned staff work</a></p>
    </section>

    {absences && <Modal title={'Absent students · '+className(absences.period.classId)} eyebrow="" closeOnBackdrop={!absences.loading}
      onClose={()=>{if (!absences.loading) setAbsences(undefined)}}>
      <div className="modal-body">
        <p>{absences.period.subject} · {absences.period.startsAt}–{absences.period.endsAt}</p>
        {absences.loading && <p role="status">Loading finalized absences…</p>}
        {absences.error && <p role="alert" className="error">{absences.error} <button type="button" className="text-button" onClick={()=>void loadAbsences(absences.period)}>Retry</button></p>}
        {absences.result && (absences.result.students.length ? <ul className="director-list director-absence-list">
          {absences.result.students.map(student=><li key={student.id}><strong>{student.name}</strong><small>{student.admissionNo}</small></li>)}
        </ul> : <p>No recorded absences match the current class roster.</p>)}
        <div className="form-actions"><button type="button" className="button" disabled={absences.loading} onClick={()=>setAbsences(undefined)}>Done</button></div>
      </div>
    </Modal>}
  </>;
}
