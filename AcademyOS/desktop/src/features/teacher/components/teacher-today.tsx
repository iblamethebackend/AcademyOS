'use client';

import {TeacherTabLink as Link} from './teacher-tab-link';
import {classes,classById,roster,schedule,personalTasks,attendanceCounts,registerKey,addDays,teacher} from '@/features/teacher/lib/model';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {useTeacher} from './teacher-context';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {TeacherBadge,TeacherPanel} from './teacher-ui';
import {dateLabel} from '@/shared/lib/dates';

export function TeacherToday() {
  const {state,update}=useTeacher();
  const day=(new Date(state.referenceDate+'T12:00:00Z').getUTCDay()+6)%7;
  const teachingDate=day<5?state.referenceDate:addDays(state.referenceDate,7-day);
  const sessions=schedule.flatMap(slot=>{
    const group=classById(slot.classes[day<5?day:0]||'');
    return group?[{...slot,group}]:[];
  });
  const register=state.registers[registerKey('6a',state.referenceDate,'Morning')];
  const remaining=register?attendanceCounts(register).Unmarked:roster('6a').length;
  const finalized=register?.status==='Finalized';
  const reviewCount=state.submissions.filter(submission=>!submission.released&&submission.score==='').length;
  const prepared=sessions.filter(session=>state.lessons.some(lesson=>lesson.classId===session.group.id&&lesson.date===teachingDate&&lesson.status!=='Draft')).length;
  const preparation=sessions.length?Math.round(prepared/sessions.length*100):0;
  const taskCount=personalTasks.filter(task=>!state.completedTasks.includes(task.id)).length;
  return <>
    <WorkspaceSummary context={dateLabel(state.referenceDate,{weekday:'long',day:'numeric',month:'long'})} title="My teaching day"
      description="Class schedule, attendance and work to review."
      action={<Link className="button primary" href="/teacher/attendance?class=6a">{finalized?'View attendance':'Take attendance'}</Link>}
      stats={[
        {label:'Classes today',value:sessions.length,note:prepared+' lessons prepared · '+preparation+'% ready'},
        {label:'Attendance to submit',value:finalized?'Complete':remaining,note:'Grade 6 A · morning register'},
        {label:'Work to review',value:reviewCount,note:'Submissions awaiting feedback'},
      ]}/>
    <div className="tr-grid-two tr-dashboard-grid">
      <TeacherPanel title={day<5?'Today’s schedule':'Monday’s schedule'} description={sessions.length+' lessons · '+teacher.subject} action={<Link href="/teacher/timetable">Full timetable<Icon name="arrow" size={14}/></Link>}>
        <div className="tr-schedule-list">{sessions.map(session=>{
          const plan=state.lessons.find(lesson=>lesson.classId===session.group.id&&lesson.date===teachingDate&&lesson.status!=='Draft');
          return <div className="tr-schedule-row" key={session.time}>
            <div className="tr-schedule-time">{session.time}<small>{session.end}</small></div>
            <div className={'tr-schedule-detail '+session.group.tone}><strong>{session.group.name}<span>{session.group.room}</span></strong><p>{plan?.title||session.group.unit}</p></div>
            <TeacherBadge tone={plan?'sage':'neutral'}>{plan?'Ready':'Plan lesson'}</TeacherBadge>
            <Link href={'/teacher/lessons?class='+session.group.id} aria-label={'Prepare '+session.group.name+' lesson'}><Icon name="arrow" size={16}/></Link>
          </div>;
        })}</div>
        <Link className="tr-panel-footer-link" href="/teacher/classes"><Icon name="people" size={16}/>Manage your classrooms<Icon name="arrow" size={14}/></Link>
      </TeacherPanel>

      <TeacherPanel title="Your priorities" description={taskCount+' tasks remaining'} action={<Link href="/teacher/work">View all<Icon name="arrow" size={14}/></Link>}>
        <div className="tr-task-list">{personalTasks.map(task=><div key={task.id} className={'tr-task-item'+(state.completedTasks.includes(task.id)?' is-done':'')}>
          <label className="tr-task-check-target"><input className="tr-check-task" type="checkbox" aria-label={'Complete '+task.title} checked={state.completedTasks.includes(task.id)} onChange={()=>update(current=>({...current,completedTasks:current.completedTasks.includes(task.id)?current.completedTasks.filter(id=>id!==task.id):[...current.completedTasks,task.id]}))}/></label>
          <Link href={task.href}><strong>{task.title}</strong><p>{task.id==='t1'?`Grade 6 A · ${reviewCount} submissions to review`:task.detail}</p></Link><Icon name="chevron" size={13}/>
        </div>)}</div>
        <div className="tr-mini-notice"><span className="tr-meeting-icon"><Icon name="calendar" size={18}/></span><div><strong>Team check-in</strong><p>{dateLabel(addDays(state.referenceDate,1))} · 14:30 · Staff room</p></div><TeacherBadge tone="neutral">Tomorrow</TeacherBadge></div>
      </TeacherPanel>
    </div>

    <section className="tr-dashboard-classes tr-section-space" aria-labelledby="tr-classrooms-title">
      <div className="tr-section-heading"><div><h2 id="tr-classrooms-title">Your classrooms</h2><span>{classes.length} active classes</span></div><Link href="/teacher/classes">View all classes<Icon name="arrow" size={14}/></Link></div>
      <div className="tr-class-grid">{classes.map(group=><Link href={'/teacher/classes?class='+group.id} className="tr-classroom-link" key={group.id}>
        <span className={'tr-class-symbol '+group.tone}><Icon name="cap" size={22}/></span>
        <div><h3>{group.name}</h3><p>{group.subject} · {roster(group.id).length} students</p><span>{group.room}</span></div><Icon name="arrow" size={16}/>
      </Link>)}</div>
    </section>
  </>;
}
