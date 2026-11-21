'use client';
import {SchoolDirectory} from '../school-directory';
import {TeacherTabLink as Link} from './teacher-tab-link';
import type {TeacherAccount} from './teacher-context';
import {connectedTeacherPages,type TeacherPageId} from '@/lib/teacher/model';
import {DashIcon as Icon} from '../dashboard-icons';
import {TeacherHeading,TeacherPanel,TeacherEmpty,TeacherBadge} from './teacher-ui';
const connectionStatus: Record<Exclude<TeacherPageId, 'today' | 'work' | 'classes'>, string> = {
 timetable: 'Teaching periods and room schedules are not yet connected.',
 attendance: 'Attendance registers are not yet connected. Attendance cannot be recorded here yet.',
 lessons: 'Lesson plan drafting and publishing are not yet available for school accounts.',
 assignments: 'Creating classroom assignments and reviewing student submissions are not yet connected.',
 assessments: 'Assessment sheets and grade entry are not yet connected.',
 inbox: 'School messaging is not yet connected.',
};

export function ConnectedTeacherScreen({account,screen}:{account:TeacherAccount;screen:TeacherPageId}){
 const current=connectedTeacherPages.find(page=>page.id===screen)!;
 const open=account.tasks.filter(task=>task.status!=='Completed');
 const classesView=account.classes.length?<>{account.classes.map(cls=><TeacherPanel key={cls.id} title={cls.name} description={[cls.role,cls.subjects.length?'Teaches '+cls.subjects.join(', '):'',cls.room,cls.campus].filter(Boolean).join(' · ')} action={<TeacherBadge>{cls.students.length} {cls.students.length===1?'student':'students'}</TeacherBadge>}><div className="tr-panel-body">{cls.students.length?<div className="tr-profile-details">{cls.students.map(student=><span key={student.id}>{student.name}<strong>{student.admissionNo} · {student.grade}</strong></span>)}</div>:<p className="tr-form-help">No students have been added to this class roster yet.</p>}</div></TeacherPanel>)}</>:<TeacherPanel title="My classes"><TeacherEmpty icon="people" title="No classes assigned yet" description="When your school creates a class and assigns you as its class teacher or a subject teacher, the class and its roster will appear here."/></TeacherPanel>;
 const tasks=<TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge>{open.length} open</TeacherBadge>}>
  {account.tasks.length?<div className="tr-panel-body">{account.tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
 return <><TeacherHeading eyebrow={screen==='today'?'YOUR TEACHING WORKSPACE':current.group} title={screen==='today'?'Welcome, '+account.member.name.split(' ')[0]+'.':current.label} description={account.school+' / '+account.department}><span className="tr-year"><Icon name="book" size={16}/>{account.academicYear}</span></TeacherHeading>
 {screen==='today'?<>
  <section className="tr-day-focus tr-connected-welcome"><div className="tr-focus-content"><span className="tr-focus-kicker"><span/>YOUR PLACE AT {account.school.toUpperCase()}</span><h2>Your school day, together.</h2><p>{account.member.role} / {account.department}</p><Link href="/teacher/work" className="button tr-focus-button">View your work<Icon name="arrow" size={16}/></Link></div></section>
  <div className="tr-stat-grid">{[{icon:'people',value:account.member.role,label:'Your role'},{icon:'grid',value:account.department,label:'Department'},{icon:'school',value:account.campuses.length,label:'Assigned campuses'},{icon:'check',value:open.length,label:'Open tasks'}].map(item=><div className="tr-stat" key={item.label}><span><Icon name={item.icon}/></span><div><strong style={{fontSize:typeof item.value==='string'?17:24}}>{item.value}</strong><small>{item.label}</small></div></div>)}</div>
  <div className="tr-grid-two">{tasks}<TeacherPanel title="Your school" description={account.academicYear}><div className="tr-panel-body"><div className="tr-profile-details"><span>Department<strong>{account.department}</strong></span><span>Campuses<strong>{account.campuses.map(c=>c.name).join(', ')||'Not assigned yet'}</strong></span><span>Account<strong>{account.member.email}</strong></span></div></div></TeacherPanel></div>
  <SchoolDirectory school={account.slug}/>
 </>:screen==='work'?tasks:screen==='classes'?classesView:<TeacherPanel title={current.label}><TeacherEmpty icon={current.icon} title="School connection pending" description={connectionStatus[screen]}/><Link className="button" href="/teacher/work">View assigned work</Link></TeacherPanel>}
 </>;
}
