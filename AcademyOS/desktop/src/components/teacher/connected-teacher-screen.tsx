'use client';
import {Suspense} from 'react';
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
import {DashIcon as Icon} from '../dashboard-icons';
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
const connectionStatus = 'School messaging is not yet connected.';

export function ConnectedTeacherScreen({account,screen}:{account:TeacherAccount;screen:ConnectedTeacherPageId}){
 const current=connectedTeacherPages.find(page=>page.id===screen)!;
 const open=account.tasks.filter(task=>task.status!=='Completed');
 const classesView=account.classes.length?<>{account.classes.map(cls=><TeacherPanel key={cls.id} title={cls.name} description={[cls.role,cls.subjects.length?'Teaches '+cls.subjects.join(', '):'',cls.room,cls.campus].filter(Boolean).join(' · ')} action={<TeacherBadge>{cls.students.length} {cls.students.length===1?'student':'students'}</TeacherBadge>}><div className="tr-panel-body">{cls.students.length?<div className="tr-profile-details">{cls.students.map(student=><span key={student.id}>{student.name}<strong>{student.admissionNo} · {student.grade}</strong></span>)}</div>:<p className="tr-form-help">No students have been added to this class roster yet.</p>}</div></TeacherPanel>)}</>:<TeacherPanel title="My classes"><TeacherEmpty icon="people" title="No classes assigned yet" description="When your school creates a class and assigns you as its class teacher or a subject teacher, the class and its roster will appear here."/></TeacherPanel>;
 const tasks=<TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge>{open.length} open</TeacherBadge>}>
  {account.tasks.length?<div className="tr-panel-body">{account.tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
 return <>{screen!=='today'&&<TeacherHeading eyebrow={current.group} title={current.label} description={screen==='lessons'||screen==='my-class'?account.school:account.school+' / '+account.department}><span className="tr-year"><Icon name="book" size={16}/>{account.academicYear}</span></TeacherHeading>}
 {screen==='today'?<>
  <WorkspaceSummary context={account.school+' · '+account.academicYear} title="Make room for great teaching." description="Your assigned classes and the work shared with you by your school." action={<Link href="/teacher/work">View assigned work</Link>} stats={[
   {label:'Assigned classes',value:account.classes.length,note:account.department},
   {label:'Assigned campuses',value:account.campuses.length,note:account.member.role},
   {label:'Work to review',value:open.length,note:'Open tasks assigned to you'},
  ]}/>
  {account.classes.some(item=>item.role==='Class teacher')&&<ParentTeacherMessageSummary workspaceId={account.workspaceId}>
   <Link className="button" href="/teacher/messages">Open parent messages</Link>
  </ParentTeacherMessageSummary>}
  <ConnectedAcademicTimetable workspaceId={account.workspaceId} todayOnly/>
  <div className="tr-grid-two">{tasks}<TeacherPanel title="Your school" description={account.academicYear}><div className="tr-panel-body"><div className="tr-profile-details"><span>Department<strong>{account.department}</strong></span><span>Campuses<strong>{account.campuses.map(c=>c.name).join(', ')||'Not assigned yet'}</strong></span><span>Account<strong>{account.member.email}</strong></span></div></div></TeacherPanel></div>
  <SchoolDirectory school={account.slug}/>
 </>:screen==='work'?tasks:screen==='classes'?<>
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
