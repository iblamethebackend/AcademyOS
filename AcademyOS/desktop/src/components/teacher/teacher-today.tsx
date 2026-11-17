'use client';

import Link from 'next/link';
import {classes,classById,students,roster,schedule,personalTasks,attendanceCounts,registerKey,dateLabel,addDays,teacher} from '@/lib/teacher/model';
import {DashIcon as Icon} from '../dashboard-icons';
import {useTeacher} from './teacher-context';
import {TeacherBadge,TeacherHeading,TeacherPanel} from './teacher-ui';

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
  const first=sessions[0];
  const stats=[
    {value:classes.length,label:'Assigned classes',note:'This academic year',icon:'school',href:'classes',tone:'sage'},
    {value:students.length,label:'Total students',note:teacher.subject,icon:'people',href:'classes',tone:'lilac'},
    {value:reviewCount,label:'Submissions to review',note:reviewCount?'Awaiting your feedback':'All caught up',icon:'file',href:'assignments',tone:'sand'},
    {value:state.lessons.filter(lesson=>lesson.status==='Draft').length,label:'Lesson drafts',note:'Continue where you left off',icon:'book',href:'lessons',tone:'blue'},
  ];

  return <>
    <TeacherHeading eyebrow="YOUR DAILY OVERVIEW" title="Your teaching workspace" description="Explore a typical teaching day in this anonymous preview.">
      <span className="tr-date-pill"><Icon name="calendar" size={16}/>{dateLabel(state.referenceDate,{weekday:'short',day:'numeric',month:'short'})}</span>
      <Link className="button" href="/teacher/timetable">Timetable<Icon name="arrow" size={15}/></Link>
    </TeacherHeading>

    <div className="tr-focus-grid">
      <section className="tr-day-focus" aria-label="Morning attendance">
        <div className="tr-focus-content">
          <span className="tr-focus-kicker"><span/>{finalized?'REGISTER COMPLETE':'START WITH YOUR CLASS'}</span>
          <h2>{finalized?'Attendance, taken care of.':'A great day starts here.'}</h2>
          <p>{finalized?'Your Grade 6 A morning register is finalized.':remaining?`${remaining} students left to mark in your Grade 6 A register.`:'Your Grade 6 A register is ready for review.'}</p>
          <Link href="/teacher/attendance?class=6a" className="button tr-focus-button">{finalized?'View attendance':remaining?'Take attendance':'Review attendance'}<Icon name="arrow" size={16}/></Link>
        </div>
        {first&&<Link href={'/teacher/lessons?class='+first.group.id} className="tr-first-lesson">
          <span className="tr-first-label"><Icon name="clock" size={14}/>{day<5?'FIRST LESSON':'MONDAY’S FIRST LESSON'}</span>
          <strong>{first.time}<small>– {first.end}</small></strong>
          <span className="tr-first-class">{first.group.name}<Icon name="arrow" size={16}/></span>
          <span className="tr-first-room">{first.group.subject} · {first.group.room}</span>
        </Link>}
      </section>

      <section className="tr-preparation-card" aria-label="Lesson preparation">
        <div className="tr-preparation-heading"><span className="tr-preparation-icon"><Icon name="book" size={18}/></span><h2>Lesson preparation</h2><span>{preparation}%</span></div>
        <p><strong>{prepared} of {sessions.length}</strong> scheduled lessons ready</p>
        <div className="tr-preparation-progress" role="progressbar" aria-label="Scheduled lessons prepared" aria-valuemin={0} aria-valuemax={sessions.length||1} aria-valuenow={prepared}><span style={{width:preparation+'%'}}/></div>
        <div className="tr-preparation-bottom"><span>{day<5?'For today':'For Monday'}</span><Link href="/teacher/lessons">View lesson plans<Icon name="arrow" size={14}/></Link></div>
      </section>
    </div>

    <div className="tr-stat-grid">{stats.map(stat=><Link href={'/teacher/'+stat.href} className="tr-stat" key={stat.label}>
      <div className="tr-stat-label"><span>{stat.label}</span><span className={'tr-stat-icon '+stat.tone}><Icon name={stat.icon} size={18}/></span></div>
      <strong>{stat.value}</strong><div className="tr-stat-caption"><span>{stat.note}</span><Icon name="arrow" size={15}/></div>
    </Link>)}</div>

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
