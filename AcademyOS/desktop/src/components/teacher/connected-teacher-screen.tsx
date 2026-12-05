'use client';
import {Suspense,type ReactNode} from 'react';
import {FacilitiesOrders} from '../facilities';
import {StaffLeave} from '../staff-hr';
import {StaffPayslips} from '../staff-payslips';
import {WorkspaceSummary} from '../role-dashboard/workspace-summary';
import {SchoolDirectory} from '../school-directory';
import {DepartmentNoticeInbox} from '../department-notice-inbox';
import {SchoolCalendar} from '../school-calendar';
import {ParentTeacherMeetings} from '../parent-teacher-meetings';
import {ParentTeacherMessageSummary,ParentTeacherMessaging} from '../parent-teacher-messaging';
import {TeacherTabLink as Link} from './teacher-tab-link';
import type {TeacherAccount} from './teacher-context';
import {connectedTeacherPages,type ConnectedTeacherPageId} from '@/lib/teacher/model';
import {TeacherHeading,TeacherPanel,TeacherEmpty,TeacherBadge} from './teacher-ui';
import {ConnectedAcademicTimetable} from './connected-academic-timetable';
import {ConnectedAttendance} from './connected-attendance';
import {ConnectedHomework} from './connected-homework';
import {ConnectedGradebook} from './connected-gradebook';
import {ConnectedLessonPlanner} from './connected-lesson-planner';
import {ConnectedMyClass} from './connected-my-class';
import {ScienceLabs} from '../science-labs';
import {TeacherParticipation} from '../arts-participation';
import {TeacherCareAlerts} from '../medical-care-alerts';
import {TeacherCounsellingReferrals} from '../teacher-counselling-referrals';
import {useSampleAcademicData} from '../use-academic-resource';
const connectionStatus = 'School messaging is not yet connected.';

type DayAccount=Pick<TeacherAccount,'school'|'department'|'academicYear'|'workspaceId'|'classes'|'campuses'|'member'|'tasks'>;
export function ConnectedTeacherDay({account,beforeDetails,afterDetails}:{account:DayAccount;beforeDetails?:ReactNode;afterDetails?:ReactNode}){
 const sample=useSampleAcademicData();
 const open=account.tasks.filter(task=>task.status!=='Completed');
 const classNote=account.classes.map(group=>group.name).join(', ');
 const campusNote=account.campuses.map(campus=>campus.name).join(', ');
 return <>
  <WorkspaceSummary context={account.school+' · '+account.academicYear} title="My day" description={account.school+' · '+account.academicYear} action={<Link className="button primary" href="/teacher/attendance">Take attendance</Link>} stats={[
   {label:'Assigned classes',value:sample?<Link href="/teacher/classes">{account.classes.length}</Link>:account.classes.length,
    note:classNote||'No classes yet',href:sample?undefined:'/teacher/classes'},
   {label:'Assigned campuses',value:account.campuses.length,note:campusNote||account.member.role},
   {label:'Open work',value:sample?<Link href="/teacher/work">{open.length}</Link>:open.length,note:'Tasks assigned to you',
    href:sample?undefined:'/teacher/work',tone:open.length?'warning':undefined},
  ]}/>
  <ConnectedAcademicTimetable workspaceId={account.workspaceId} todayOnly/>
  {beforeDetails}
  <div className="tr-day-columns"><ConnectedTeacherTasks tasks={account.tasks}/><TeacherPanel title="Your school" description={account.academicYear}><div className="tr-panel-body"><div className="tr-profile-details"><span>Department<strong>{account.department}</strong></span><span>Campuses<strong>{campusNote||'Not assigned yet'}</strong></span><span>Account<strong>{account.member.email}</strong></span></div></div></TeacherPanel></div>
  {afterDetails}
 </>;
}

function ConnectedTeacherTasks({tasks}:{tasks:DayAccount['tasks']}){
 const open=tasks.filter(task=>task.status!=='Completed');
 return <TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge>{open.length} open</TeacherBadge>}>
  {tasks.length?<div className="tr-panel-body">{tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
}

export function ConnectedTeacherScreen({account,screen}:{account:TeacherAccount;screen:ConnectedTeacherPageId}){
 const current=connectedTeacherPages.find(page=>page.id===screen)!;
 const classesView=account.classes.length?<>{account.classes.map(cls=><TeacherPanel key={cls.id} title={cls.name} description={[cls.role,cls.subjects.length?'Teaches '+cls.subjects.join(', '):'',cls.room,cls.campus].filter(Boolean).join(' · ')} action={<TeacherBadge>{cls.students.length} {cls.students.length===1?'student':'students'}</TeacherBadge>}><div className="tr-panel-body">{cls.students.length?<div className="tr-profile-details">{cls.students.map(student=><span key={student.id}>{student.name}<strong>{student.admissionNo} · {student.grade}</strong></span>)}</div>:<p className="tr-form-help">No students have been added to this class roster yet.</p>}</div></TeacherPanel>)}</>:<TeacherPanel title="My classes"><TeacherEmpty icon="people" title="No classes assigned yet" description="When your school creates a class and assigns you as its class teacher or a subject teacher, the class and its roster will appear here."/></TeacherPanel>;
 return <>{screen!=='today'&&<TeacherHeading eyebrow={current.group} title={current.label} description={screen==='lessons'||screen==='my-class'?account.school:account.school+' · '+account.department}/>}
 {screen==='today'?<ConnectedTeacherDay account={account} beforeDetails={account.classes.some(item=>item.role==='Class teacher')&&<ParentTeacherMessageSummary workspaceId={account.workspaceId}>
   <Link className="button" href="/teacher/messages">Open parent messages</Link>
  </ParentTeacherMessageSummary>} afterDetails={<SchoolDirectory school={account.slug}/>}/>
 :screen==='work'?<ConnectedTeacherTasks tasks={account.tasks}/>:screen==='classes'?<>
   {account.classes.some(schoolClass=>schoolClass.role==='Class teacher') && <TeacherParticipation key={account.workspaceId} workspaceId={account.workspaceId}/>}
   {classesView}
  </>
  :screen==='my-class'?<ConnectedMyClass key={account.workspaceId} account={account}/>
  :screen==='care-alerts'?<TeacherPanel title="Active alerts" description="Care instructions for students in your assigned classes.">
   <TeacherCareAlerts key={account.workspaceId} workspaceId={account.workspaceId} classes={account.classes}/>
  </TeacherPanel>
  :screen==='counselling-referrals'?<TeacherPanel title="Refer a student" description="Send a private referral for a student in your assigned classes.">
   <TeacherCounsellingReferrals key={account.workspaceId} workspaceId={account.workspaceId} classes={account.classes}/>
  </TeacherPanel>
  :screen==='timetable'?<><ConnectedAcademicTimetable workspaceId={account.workspaceId}/>
   <ScienceLabs key={account.workspaceId+'-science'} workspaceId={account.workspaceId} teacher/>
   <ScienceLabs key={account.workspaceId+'-computer'} workspaceId={account.workspaceId} teacher computer/></>
  :screen==='attendance'?<Suspense fallback={<p role="status">Loading attendance…</p>}><ConnectedAttendance workspaceId={account.workspaceId}/></Suspense>
  :screen==='assignments'?<ConnectedHomework key={account.workspaceId} workspaceId={account.workspaceId}/>
  :screen==='assessments'?<ConnectedGradebook key={account.workspaceId} workspaceId={account.workspaceId}/>
  :screen==='lessons'?<ConnectedLessonPlanner key={account.workspaceId} workspaceId={account.workspaceId}/>
 :screen==='facilities'?<FacilitiesOrders workspaceId={account.workspaceId} view="mine"/>
 :screen==='leave'?<StaffLeave key={account.workspaceId} workspaceId={account.workspaceId}/>
 :screen==='payslips'?<StaffPayslips key={account.workspaceId} workspaceId={account.workspaceId} title="Approved payslips"/>
 :screen==='inbox'?<DepartmentNoticeInbox key={account.workspaceId} workspaceId={account.workspaceId}/>
 :screen==='school-calendar'?<SchoolCalendar key={account.workspaceId} workspaceId={account.workspaceId}/>
 :screen==='messages'?<ParentTeacherMessaging key={account.workspaceId} workspaceId={account.workspaceId}/>
 :screen==='ptm'?<ParentTeacherMeetings key={account.workspaceId} workspaceId={account.workspaceId}/>
 :<TeacherPanel title={current.label}><TeacherEmpty icon={current.icon} title="School connection pending" description={connectionStatus}/><Link className="button" href="/teacher/work">View assigned work</Link></TeacherPanel>}
 </>;
}
