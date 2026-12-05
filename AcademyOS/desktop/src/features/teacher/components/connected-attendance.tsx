'use client';

import {useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {attendanceMarks,type AttendanceMark,type AttendanceRegister,type RegisterStatus} from '@/features/academics/lib/academic-timetable';
import {dateLabel} from '@/shared/lib/dates';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {useTeacher} from './teacher-context';
import {ConnectedAcademicTimetable} from './connected-academic-timetable';
import {TeacherBadge,TeacherEmpty,TeacherPanel} from './teacher-ui';
import {TeacherTabLink as Link} from './teacher-tab-link';
import '@/features/academics/styles/academic-loop.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/teacher/attendance';

export function ConnectedAttendance({workspaceId}:{workspaceId:string}){
  return <AttendanceView workspaceId={workspaceId} periodId={useSearchParams().get('period')}/>;
}

export function AttendanceView({workspaceId,periodId}:{workspaceId:string;periodId:string|null}){
  const params = new URLSearchParams({workspaceId,periodId:periodId??''});
  const resource = useAcademicResource<AttendanceRegister>(periodId ? endpoint+'?'+params : undefined);
  if (!periodId) return <ConnectedAcademicTimetable workspaceId={workspaceId} attendance/>;
  return <>
    <Link className="text-button academic-register-back" href="/teacher/attendance">Choose another period</Link>
    {resource.loading&&<AppLoading label="Loading the class register…"/>}
    {resource.error&&<p className="tr-error" role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data&&<RegisterEditor key={periodId+':'+resource.data.revision} register={resource.data}
      workspaceId={workspaceId} onSaved={resource.reload}/>}
  </>;
}

function RegisterEditor({register,workspaceId,onSaved}:{register:AttendanceRegister;workspaceId:string;onSaved:()=>void}){
  const request=useAcademicRequest();
  const {online,notify} = useTeacher();
  const initial = new Map(register.entries.map(entry=>[entry.studentId,entry.status]));
  const [marks,setMarks] = useState<Record<string,AttendanceMark>>(()=>Object.fromEntries(
    register.students.map(student=>[student.id,initial.get(student.id)??'Unmarked']),
  ));
  const [busy,setBusy] = useState(false);
  const [review,setReview] = useState(false);
  const [error,setError] = useState('');
  const {period,students} = register;
  const finalized = register.status === 'finalized';
  const future = period.date > register.today;
  const locked = finalized || future;
  const counts = Object.fromEntries(attendanceMarks.map(mark=>[mark,Object.values(marks).filter(value=>value===mark).length]));
  const changed = students.some(student=>marks[student.id] !== (initial.get(student.id)??'Unmarked'));

  function markPresent(){
    setMarks(current=>Object.fromEntries(Object.entries(current).map(([id,mark])=>[id,mark==='Unmarked'?'Present':mark])));
    setError('');
  }
  async function save(status:RegisterStatus){
    if (locked || busy || !online || (status === 'finalized' && counts.Unmarked)) return;
    setBusy(true);
    setError('');
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,periodId:period.id,periodRevision:period.revision,revision:register.revision,status,
        entries:students.map(student=>({studentId:student.id,status:marks[student.id]})),
      })});
      notify(status==='finalized'?'Attendance finalized.':'Attendance draft saved.');
      onSaved();
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }

  return <TeacherPanel title={period.className+' · '+period.subject} className="academic-loop-panel"
    description={dateLabel(period.date,{weekday:'long',day:'numeric',month:'long'})+' · '+period.startsAt+'–'+period.endsAt+
      (period.cover?' · Covering for '+period.teacherName:'')}
    action={<TeacherBadge tone={finalized?'sage':'neutral'}>{finalized?'Finalized':future?'Upcoming':register.revision?'Saved draft':'New register'}</TeacherBadge>}>
    {future&&<p>Attendance opens on the day of the period.</p>}
    {!online&&!locked&&<p role="status">Reconnect to save attendance. Your current edits are in this tab.</p>}
    <dl className="academic-register-totals" aria-label="Attendance totals">
      {attendanceMarks.map(mark=><div key={mark}><dt>{mark}</dt><dd>{counts[mark]}</dd></div>)}
    </dl>
    {!students.length?<TeacherEmpty title="No students in this register" description="Check the class roster with your school." icon="people"/>
    :<ul className="academic-register-list">{students.map(student=><li key={student.id}>
      <div><strong>{student.name}</strong><small>{student.admissionNo}</small>
        {student.approvedLeave && <TeacherBadge tone="lilac">Approved leave</TeacherBadge>}
      </div>
      {locked?<span>{marks[student.id]}</span>:<select aria-label={'Attendance for '+student.name} value={marks[student.id]} disabled={busy}
        onChange={event=>{setMarks({...marks,[student.id]:event.target.value as AttendanceMark});setError('')}}>
        {attendanceMarks.map(mark=><option key={mark}>{mark}</option>)}
      </select>}
    </li>)}</ul>}
    {error&&!review&&<p className="tr-error" role="alert">{error}</p>}
    {!locked&&!!students.length&&<div className="academic-register-actions">
      <button className="text-button" type="button" onClick={markPresent} disabled={busy||!counts.Unmarked}>Mark unmarked present</button>
      <div className="academic-period-actions">
        <button className="button" type="button" disabled={busy||!changed||!online} onClick={()=>void save('draft')}>Save draft</button>
        <button className="button primary" type="button" disabled={busy||!!counts.Unmarked||!online} onClick={()=>{setError('');setReview(true)}}>Review attendance</button>
      </div>
    </div>}
    {review&&<Modal className="teacher-dialog" title="Finalize attendance" eyebrow={period.className} onClose={()=>{if(!busy)setReview(false)}} closeOnBackdrop={!busy}>
      <div className="modal-body">
        <p>This will lock the register for {period.subject} on {dateLabel(period.date)}.</p>
        <p>{counts.Present} present · {counts.Absent} absent · {counts.Late} late · {counts.Excused} excused · {counts['Not scheduled']} not scheduled</p>
        {error&&<p className="tr-error" role="alert">{error}</p>}
        <div className="form-actions"><button className="button" type="button" disabled={busy} onClick={()=>setReview(false)}>Keep reviewing</button>
          <button className="button primary" type="button" disabled={busy||!online} onClick={()=>void save('finalized')}>{busy?'Finalizing…':'Finalize attendance'}</button></div>
      </div>
    </Modal>}
  </TeacherPanel>;
}
