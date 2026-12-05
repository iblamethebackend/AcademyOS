'use client';

import Link from 'next/link';
import {Fragment,useEffect,useState,type ComponentProps} from 'react';
import {
  Activity, ArrowRight, CalendarOff, ChevronRight, CircleCheck,
  Clock3, RefreshCw,
} from 'lucide-react';
import {directorCampus,directorCampusAttendance,type DailyAttendance,type DirectorAbsences,type DirectorDay,type DirectorPeriod} from '@/features/director/lib/director-today';
import {dateLabel} from '@/shared/lib/dates';
import {schoolAdminRole} from '@/features/people/lib/workspace-roles';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {Card,DataTable,EmptyState,PageHeader,StatusChip,type StatusTone} from '@/shared/ui/workspace-surface';
import {AppError,AppLoading,SummaryStrip} from '@/shared/ui/workspace-data';
import {Modal} from '@/shared/ui/primitives';
import {DirectorSyllabusCoverage} from './syllabus-coverage';

const endpoint = '/api/staff/director-today';
const sections = {
  today:'Today',
  'classes-today':'Classes today',
  'attendance-by-campus':'Attendance by campus',
  'teacher-activity':'Teacher activity',
};
export type DirectorDaySection = keyof typeof sections;
type DirectorDayPage = Exclude<DirectorDaySection,'today'>|'marks-windows'|'assigned-work';
type DirectorDayHref = (page:DirectorDayPage,params?:Record<string,string>)=>string;
const filters = [
  {id:'all',label:'Full day'},{id:'live',label:'Live now'},{id:'not-submitted',label:'Not submitted'},
] as const;
type PeriodFilter = (typeof filters)[number]['id'];
const periodsPageSize = 12;
const attendanceCategories = ['present','late','absent','excused'] as const;
const recordedCount = (counts:DailyAttendance) => attendanceCategories.reduce((sum,key)=>sum+counts[key],0);

function DirectorLink({href,...props}:Omit<ComponentProps<'a'>,'href'>&{href:string}) {
  const Anchor = href.startsWith('#')?'a':Link;
  return <Anchor href={href} {...props}/>;
}

function ViewLink({href,children}:{href:string;children:string}) {
  return <DirectorLink className="director-view-link" href={href}>{children}<ArrowRight size={15} aria-hidden="true"/></DirectorLink>;
}

export function DirectorToday({workspaceId,section='today',campus,teacher,filter}:{
  workspaceId:string;
  section?:DirectorDaySection;
  campus?:string;
  teacher?:string;
  filter?:string;
}) {
  const resource = useAcademicResource<DirectorDay>(endpoint+'?'+new URLSearchParams({workspaceId}),true);
  const {reload} = resource;
  useEffect(()=>{
    const timer = window.setInterval(()=>{if (!document.hidden) reload()},60_000);
    function resume() {if (!document.hidden) reload()}
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);
    };
  },[reload]);
  return <div className="director-page">
    {resource.data ? <DirectorDayView day={resource.data} section={section}
      campus={campus} teacher={teacher} initialFilter={filter} refresh={reload} refreshing={resource.loading} workspaceId={workspaceId}
      readAbsences={period=>academicRequest<DirectorAbsences>(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId,periodId:period.id}),
      })}/>
      : <PageHeader title={sections[section]}/>}
    {resource.loading && !resource.data && <AppLoading label="Loading school activity…"/>}
    {resource.error && <AppError title="School activity could not be loaded" message={resource.error} onRetry={reload}/>}
  </div>;
}

export function DirectorDayView({day,workspaceId,section,campus,teacher,initialFilter,refresh,refreshing,previewHref,readAbsences}:{
  day:DirectorDay;
  workspaceId?:string;
  section:DirectorDaySection;
  campus?:string;
  teacher?:string;
  initialFilter?:string;
  refresh?:()=>void;
  refreshing?:boolean;
  previewHref?: (page:DirectorDayPage,query:URLSearchParams)=>string;
  readAbsences?: (period:DirectorPeriod)=>Promise<DirectorAbsences>;
}) {
  const [preferredCampus,setCampus] = useState(campus??'');
  const [filter,setFilter] = useState<PeriodFilter>(filters.find(item=>item.id===initialFilter)?.id??'all');
  const [periodLimit,setPeriodLimit] = useState(periodsPageSize);
  const [preferredTeacher,setTeacher] = useState(teacher??'');
  const [teacherLimit,setTeacherLimit] = useState(10);
  const [absences,setAbsences] = useState<{period:DirectorPeriod;loading:boolean;result?:DirectorAbsences;error?:string}>();
  const campusId = day.campuses.some(item=>item.id===preferredCampus)?preferredCampus:'';
  const view = directorCampus(day,campusId);
  const teacherId = view.teachers.some(item=>item.id===preferredTeacher)?preferredTeacher:'';
  const date = dateLabel(day.date,{weekday:'long',day:'numeric',month:'long'});
  const className = (classId:string) => day.classes[classId]?.name??'Former class';
  const teacherName = (id:string) => day.teachers[id]??'Former staff member';
  const matchesCampus = (item:{classId:string}) => !campusId || day.classes[item.classId]?.campusId===campusId;
  const hasAttendance = day.attendance.some(matchesCampus);
  const hasHomework = day.homework.some(matchesCampus);
  const hasMarks = day.marks.some(matchesCampus);

  function href(page:DirectorDayPage,params:Record<string,string>={}) {
    const query = new URLSearchParams(params);
    if (campusId && !query.has('campus')) query.set('campus',campusId);
    if (previewHref) return previewHref(page,query);
    return '/director/'+page+(query.size?'?'+query:'');
  }

  function selectCampus(id:string) {
    setCampus(id);
    setPeriodLimit(periodsPageSize);
    setTeacher('');
    setTeacherLimit(10);
  }

  async function loadAbsences(period:DirectorPeriod) {
    if (!readAbsences) return;
    setAbsences({period,loading:true});
    try {
      const result = await readAbsences(period);
      setAbsences({period,loading:false,result});
    } catch (error) {
      setAbsences({period,loading:false,error:error instanceof Error?error.message:'The absent students list is unavailable.'});
    }
  }

  function renderPeriods(periods:DirectorPeriod[],summary:boolean) {
    return <ul className="director-periods">{periods.map(period=>{
      const instructor = period.coverTeacherId??period.teacherId;
      const running = period.startsAt<=day.time && period.endsAt>day.time;
      const finalized = period.register==='finalized';
      const register = finalized?'Attendance finalized':period.register==='draft'?'Draft attendance':day.time<period.startsAt?'Scheduled':'Attendance not submitted';
      const tone = finalized?'good':day.time>=period.endsAt?'warning':'neutral';
      return <li key={period.id}>
        <span className="director-period-time">{period.startsAt}–{period.endsAt}</span>
        <div className="director-period-detail">
          <strong>{className(period.classId)} · {period.subject}</strong>
          <small>{period.room||'Room unassigned'}{running&&!summary?' · In session':''}</small>
          {!summary && <DirectorLink className="director-text-link" href={href('teacher-activity',{teacher:instructor})}>
            {teacherName(instructor)}{period.coverTeacherId?' · Cover':''}
          </DirectorLink>}
        </div>
        <div className="director-period-status">
          <StatusChip tone={tone} title={finalized?'The teacher submitted this register and its marks are locked.':undefined}>{register}</StatusChip>
          {!summary && finalized && <small>{period.counts.present} present · {period.counts.late} late · {period.counts.absent} absent · {period.counts.excused} excused</small>}
          {!summary && readAbsences && finalized && period.counts.absent>0 && day.classes[period.classId] &&
            <button className="director-text-link" type="button" aria-label={'View absences for '+className(period.classId)+' '+period.subject+' at '+period.startsAt}
              onClick={()=>void loadAbsences(period)}>View absences</button>}
        </div>
      </li>;
    })}</ul>;
  }

  function noPeriods() {
    if (!day.periods.length) return <TimetableEmpty workspaceId={workspaceId} holiday={day.holidays.find(item=>item.date===day.date)?.name}/>;
    return <EmptyState icon={CalendarOff} title="No periods scheduled for this campus">Choose another campus or view all campuses.</EmptyState>;
  }

  const counts = [
    {label:'Homework published',value:hasHomework?view.homework.published:null},
    {label:'Homework due today',value:hasHomework?view.homework.due:null},
    {label:'Homework grades saved',value:hasHomework?view.homework.graded:null},
    {label:'Marks sheets submitted',value:hasMarks?view.marks.submitted:null},
  ];
  const shownPeriods = filter==='live'?view.live:filter==='not-submitted'?view.late:view.periods;
  const shownTeachers = teacherId?view.teachers.filter(item=>item.id===teacherId):view.teachers;
  const recorded = recordedCount(view.attendance);
  const onSite = view.attendance.present+view.attendance.late;
  const followUps = [
    {count:view.late.length,label:'Attendance not submitted',hint:'Ended periods awaiting attendance',tone:'warning',status:'Follow-up',href:href('classes-today',{view:'not-submitted'})},
    {count:view.marks.overdue,label:'Overdue marks windows',hint:'Submission deadline has passed',tone:'critical',status:'Overdue',href:href('marks-windows')},
    {count:view.marks.due,label:'Marks windows closing today',hint:'Submissions are due today',tone:'warning',status:'Due today',href:href('marks-windows')},
  ] as const;
  const alerts = followUps.filter(item=>item.count>0);

  return <>
    <PageHeader title={sections[section]} headingLevel={previewHref?2:1} description={<>{previewHref && <>Sample data · </>}<time dateTime={day.date}>{date}</time> · <time dateTime={day.time}>{day.time}</time> school time</>}
      actions={<>
        {day.campuses.length>0 && <label className="director-filter">Campus
          <select aria-label="Campus" value={campusId} onChange={event=>selectCampus(event.target.value)}>
            <option value="">All campuses</option>
            {day.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        {refresh && <button className="director-button" type="button" disabled={refreshing} onClick={refresh}>
          <RefreshCw size={16} aria-hidden="true"/>{refreshing?'Refreshing…':'Refresh'}
        </button>}
      </>}/>

    {section==='today' && <>
      <SummaryStrip label="Today at a glance" entries={[
        {label:'Students on site',value:hasAttendance?onSite:'—',href:href('attendance-by-campus'),
          note:hasAttendance?`${onSite} of ${recorded} with recorded marks`:'No attendance submitted yet'},
        {label:'Classes in session',value:view.periods.length?view.live.length:'—',href:href('classes-today',{view:'live'}),
          note:view.periods.length?`${view.periods.length} periods scheduled today`:'No periods published for today'},
        {label:'Attendance not submitted',value:view.periods.length?view.late.length:'—',href:href('classes-today',{view:'not-submitted'}),
          tone:view.late.length?'warning':undefined,note:view.periods.length?'Ended periods awaiting attendance':'No periods to check yet'},
        {label:'Marks due today',value:hasMarks?view.marks.due:'—',href:href('marks-windows'),
          tone:view.marks.overdue?'critical':view.marks.due?'warning':undefined,note:hasMarks?`${view.marks.overdue} overdue`:'No marks window activity yet'},
      ]}/>

      <div className="director-summary-row">
        <Card title="Classes now" action={<ViewLink href={href('classes-today')}>View all</ViewLink>}>
          {view.live.length ? renderPeriods(view.live.slice(0,5),true)
            : view.periods.length ? <EmptyState icon={Clock3} title="No classes are in session">See the full day to check upcoming periods.</EmptyState>
            : noPeriods()}
        </Card>
        <Card title="Needs attention" tone={alerts.length?'warning':'neutral'}>
          {alerts.length ? <ul className="director-alerts">{alerts.map(item=><li key={item.label}>
            <DirectorLink className="director-alert-link" href={item.href}>
              <span><strong>{item.count} · {item.label}</strong><small>{item.hint}</small></span>
              <StatusChip tone={item.tone}>{item.status}</StatusChip>
            </DirectorLink>
          </li>)}</ul> : <EmptyState icon={CircleCheck} title="All clear">
            {view.periods.length||hasMarks?'There are no attendance or marks follow-ups in this view.':'Follow-ups will appear once classes or marks windows are scheduled.'}
          </EmptyState>}
        </Card>
      </div>

      <Card title="Attendance by campus" action={<ViewLink href={href('attendance-by-campus')}>View attendance</ViewLink>}>
        <CampusAttendance day={day} campusId={campusId}/>
      </Card>
      <Card title="Teacher activity" action={<ViewLink href={href('teacher-activity')}>View teacher activity</ViewLink>}>
        <ActivityCounts counts={counts}/>
      </Card>
    </>}

    {section==='classes-today' && <>
      <Card title="Period schedule" action={<div className="director-filters" role="group" aria-label="Period view">
        {filters.map(item=><button key={item.id} type="button" aria-pressed={filter===item.id}
          onClick={()=>{setFilter(item.id);setPeriodLimit(periodsPageSize)}}>{item.label}</button>)}
      </div>}>
        {shownPeriods.length ? renderPeriods(shownPeriods.slice(0,periodLimit),false)
          : !view.periods.length ? noPeriods()
          : filter==='live' ? <EmptyState icon={Clock3} title="No classes are in session" action={
            <button type="button" className="director-text-link" onClick={()=>setFilter('all')}>View the full day</button>}>
            Check the full schedule for the next period.
          </EmptyState>
          : <EmptyState icon={CircleCheck} title="No attendance follow-ups">There are no ended periods waiting for attendance to be submitted.</EmptyState>}
        {shownPeriods.length>periodLimit && <button className="director-button" type="button" onClick={()=>setPeriodLimit(limit=>limit+periodsPageSize)}>Show more periods</button>}
      </Card>
      {day.holidays.length>0 && <Card title="Upcoming holidays"><ul className="director-holidays">
        {day.holidays.map(item=><li key={item.id}><time dateTime={item.date}>{dateLabel(item.date)}</time>{item.name}</li>)}
      </ul></Card>}
    </>}

    {section==='attendance-by-campus' && <Card title="Attendance totals" action={<small>{view.students} students on roll</small>}>
      <CampusAttendance day={day} campusId={campusId} periodHref={id=>href('classes-today',id?{campus:id}:{})}/>
      <p className="director-table-note">Totals use each student’s latest finalized mark today. Finalized marks are locked for the teacher.</p>
    </Card>}

    {section==='teacher-activity' && <>
      <Card title="Activity totals"><ActivityCounts counts={counts}/></Card>
      {workspaceId && <DirectorSyllabusCoverage workspaceId={workspaceId} campusId={campusId}/>}
      <Card title="Activity by teacher" action={view.teachers.length>0 && <label className="director-filter">Teacher
        <select value={teacherId} onChange={event=>{setTeacher(event.target.value);setTeacherLimit(10)}}>
          <option value="">All teachers with activity</option>
          {view.teachers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}>
        {!shownTeachers.length && <EmptyState icon={Activity} title="No teacher activity recorded yet">Activity appears when periods, homework or marks windows are recorded.</EmptyState>}
        {shownTeachers.slice(0,teacherLimit).map(item=><details className="director-teacher" key={item.id+':'+teacherId} open={teacherId?true:undefined}>
          <summary><ChevronRight size={16} aria-hidden="true"/><strong>{item.name}</strong>
            <span className="director-task-count">{item.finalized} of {item.periods} registers finalized</span></summary>
          <ActivityCounts counts={[
            {label:'Attendance submitted on time',value:item.onTime},
            {label:'Periods covered',value:item.cover},
            {label:'Homework published',value:item.homework},
            {label:'Homework grades saved',value:item.graded},
            {label:'Open marks windows',value:item.marksOpen},
            {label:'Marks sheets submitted',value:item.marksSubmitted},
          ]}/>
        </details>)}
        {shownTeachers.length>teacherLimit && <button className="director-button" type="button" onClick={()=>setTeacherLimit(limit=>limit+10)}>Show more teachers</button>}
        <ViewLink href={href('assigned-work')}>View assigned work</ViewLink>
      </Card>
    </>}

    {absences && <Modal title={'Absent students · '+className(absences.period.classId)} eyebrow="" closeOnBackdrop={!absences.loading}
      onClose={()=>{if (!absences.loading) setAbsences(undefined)}}>
      <div className="modal-body">
        <p>{absences.period.subject} · {absences.period.startsAt}–{absences.period.endsAt}</p>
        {absences.loading && <AppLoading label="Loading recorded absences…"/>}
        {absences.error && <p role="alert" className="error">{absences.error} <button type="button" className="text-button" onClick={()=>void loadAbsences(absences.period)}>Retry</button></p>}
        {absences.result && (absences.result.students.length ? <ul className="director-absence-list">
          {absences.result.students.map(item=><li key={item.id}><strong>{item.name}</strong><small>{item.admissionNo}</small></li>)}
        </ul> : <p>No recorded absences match the current class roster.</p>)}
        <div className="form-actions"><button type="button" className="button" disabled={absences.loading} onClick={()=>setAbsences(undefined)}>Done</button></div>
      </div>
    </Modal>}
  </>;
}

function TimetableEmpty({workspaceId,holiday}:{workspaceId?:string;holiday?:string}) {
  const access = useAcademicResource<{roles:string[]}>(holiday||!workspaceId?undefined:'/api/account/roles?'+new URLSearchParams({workspaceId}));
  const canManage = access.data?.roles.includes(schoolAdminRole);
  return <EmptyState icon={CalendarOff} title={holiday?'No classes scheduled':'No timetable published for today'} action={
    !holiday&&canManage?<ViewLink href="/workspace/timetable">Open school timetable</ViewLink>:undefined}>
    {holiday?`${holiday} is on the school calendar.`:canManage?'Open the school timetable to schedule periods.':'Ask School Admin to check today’s schedule if classes are expected.'}
  </EmptyState>;
}

function CampusAttendance({day,campusId,periodHref}:{day:DirectorDay;campusId:string;periodHref?:(campusId:string)=>string}) {
  const campuses = day.campuses.filter(item=>!campusId||item.id===campusId);
  const rows = campuses.length?campuses:[{id:'',name:'School total'}];
  return <>
    <DataTable label="Student attendance by campus" headers={['Campus','Present','Late','Absent','Excused','Distribution']}>
      {rows.map(campus=>{
        const {attendance,students} = directorCampusAttendance(day,campus.id);
        const hasData = day.attendance.some(row=>!campus.id||day.classes[row.classId]?.campusId===campus.id);
        const recorded = recordedCount(attendance);
        const distribution = recorded>0 ? <div className="director-stacked" aria-hidden="true">
          {attendanceCategories.map(key=>attendance[key]>0 && <span key={key} data-category={key} style={{flexGrow:attendance[key]}}/>)}
        </div> : <small>{hasData?'0 marks recorded':'No marks submitted'}</small>;
        return <Fragment key={campus.id}>
          <tr>
            <th scope="row"><span>{campus.name}</span><small>{students} on roll</small>
              {periodHref && <div className="director-campus-periods">
                <ViewLink href={periodHref(campus.id)}>View periods</ViewLink>
              </div>}
            </th>
            {attendanceCategories.map(key=><td key={key}>{hasData?attendance[key]:'—'}</td>)}
            <td className="director-distribution">{distribution}</td>
          </tr>
          <tr className="director-mobile-distribution" aria-hidden={recorded>0?true:undefined}><td colSpan={5}>{distribution}</td></tr>
        </Fragment>;
      })}
    </DataTable>
    <p className="director-table-note">
      {day.attendance.some(row=>!campusId||day.classes[row.classId]?.campusId===campusId)
        ? 'Distribution follows the order of the attendance columns.'
        : 'Attendance totals appear after teachers finalize their registers.'}
    </p>
  </>;
}

function ActivityCounts({counts}:{counts:{label:string;value:number|null}[]}) {
  return <>
    <dl className="director-activity-counts">{counts.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value??'—'}</dd></div>)}</dl>
    {counts.some(item=>item.value===null) && <p className="director-table-note">A dash means there are no records for that activity today.</p>}
  </>;
}
