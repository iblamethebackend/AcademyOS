'use client';
import {Suspense,type ReactNode} from 'react';
import {FacilitiesOrders} from '@/features/facilities/components/facilities';
import {StaffLeave} from '@/features/hr/components/staff-hr';
import {StaffPayslips} from '@/features/hr/components/staff-payslips';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {SchoolDirectory} from '@/features/people/components/school-directory';
import {DepartmentNoticeInbox} from '@/features/communications/components/department-notice-inbox';
import {SchoolCalendar} from '@/features/academics/components/school-calendar';
import {ParentTeacherMeetings} from '@/features/communications/components/parent-teacher-meetings';
import {ParentTeacherMessageSummary,ParentTeacherMessaging} from '@/features/communications/components/parent-teacher-messaging';
import {TeacherTabLink as Link} from './teacher-tab-link';
import type {TeacherAccount} from './teacher-context';
import {connectedTeacherPages,type ConnectedTeacherPageId} from '@/features/teacher/lib/model';
import {TeacherHeading,TeacherPanel,TeacherEmpty,TeacherBadge} from './teacher-ui';
import {AppLoading} from '@/shared/ui/workspace-data';
import {ConnectedAcademicTimetable} from './connected-academic-timetable';
import {ConnectedAttendance} from './connected-attendance';
import {ConnectedHomework} from './connected-homework';
import {ConnectedGradebook} from './connected-gradebook';
import {ConnectedLessonPlanner} from './connected-lesson-planner';
import {ConnectedMyClass} from './connected-my-class';
import {ScienceLabs} from '@/features/labs/components/science-labs';
import {TeacherParticipation} from '@/features/arts/components/arts-participation';
import {TeacherCareAlerts} from '@/features/medical/components/medical-care-alerts';
import {TeacherCounsellingReferrals} from './teacher-counselling-referrals';
import {useSampleAcademicData} from '@/shared/hooks/use-academic-resource';
const connectionStatus = 'School messaging is not yet connected.';
// One plain sentence per page saying what it is for (the toolbar already names the school and year).
const pageDescriptions:Partial<Record<ConnectedTeacherPageId,string>>={
 classes:'The classes you teach this year and the students in each.',
 timetable:'Your teaching week, plus lab bookings for your classes.',
 attendance:'Pick a period from your week to open its register.',
 lessons:'Plan lessons and track syllabus coverage for each class and subject.',
 assignments:'Set homework for a class and follow submissions.',
 assessments:'Enter marks while your school’s marks windows are open.',
 inbox:'Notices sent to your department by school leaders.',
 work:'Tasks your school has assigned to you, with their due dates.',
 'school-calendar':'Term dates, holidays, exams and events for the year.',
 messages:'Private conversations with the families of your class.',
 ptm:'Meeting times you open for parents to book.',
 'my-class':'Leave, certificates, parent contact and attendance for the class you lead.',
 'care-alerts':'Medical and care instructions for students you teach.',
 'counselling-referrals':'Refer a student to the school counsellor in confidence.',
 facilities:'Report something that needs fixing and follow it until it is done.',
 leave:'Your leave balance and the requests you have made.',
 payslips:'Your payslips, available once payroll is approved.',
};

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
 return <TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge tone={open.length?'sand':'neutral'}>{open.length} open</TeacherBadge>}>
  {tasks.length?<div className="tr-panel-body">{tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
}

export function ConnectedTeacherScreen({account,screen}:{account:TeacherAccount;screen:ConnectedTeacherPageId}){
 const current=connectedTeacherPages.find(page=>page.id===screen)!;
 const classesView=account.classes.length?<>{account.classes.map(cls=><TeacherPanel key={cls.id} title={cls.name} description={[cls.role,cls.subjects.length?'Teaches '+cls.subjects.join(', '):'',cls.room,cls.campus].filter(Boolean).join(' · ')} action={<TeacherBadge tone="neutral">{cls.students.length} {cls.students.length===1?'student':'students'}</TeacherBadge>}><div className="tr-panel-body">{cls.students.length?<ul className="tr-class-roster" aria-label={cls.name+' roster'}>{cls.students.map(student=><li key={student.id}><strong>{student.name}</strong><small>Admission no. {student.admissionNo} · {student.grade}</small></li>)}</ul>:<p className="tr-form-help">No students have been added to this class roster yet.</p>}</div></TeacherPanel>)}</>:<TeacherPanel title="My classes"><TeacherEmpty icon="people" title="No classes assigned yet" description="When your school creates a class and assigns you as its class teacher or a subject teacher, the class and its roster will appear here."/></TeacherPanel>;
 return <>{screen!=='today'&&<TeacherHeading eyebrow={current.group} title={current.label} description={pageDescriptions[screen]??[account.school,account.department&&account.department!=='Not assigned'?account.department:account.academicYear].join(' · ')}/>}
 {screen==='today'?<ConnectedTeacherDay account={account} beforeDetails={account.classes.some(item=>item.role==='Class teacher')&&<ParentTeacherMessageSummary workspaceId={account.workspaceId}>
   <Link className="button" href="/teacher/messages">Open parent messages</Link>
  </ParentTeacherMessageSummary>} afterDetails={<SchoolDirectory school={account.slug}/>}/>
 :screen==='work'?<ConnectedTeacherTasks tasks={account.tasks}/>:screen==='classes'?<>
   {classesView}
   {account.classes.some(schoolClass=>schoolClass.role==='Class teacher') && <TeacherParticipation key={account.workspaceId} workspaceId={account.workspaceId}/>}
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
  :screen==='attendance'?<Suspense fallback={<AppLoading label="Loading attendance…"/>}><ConnectedAttendance workspaceId={account.workspaceId}/></Suspense>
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
