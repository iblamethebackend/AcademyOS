'use client';
import {WorkspaceSummary} from '../role-dashboard/workspace-summary';
import {SchoolDirectory} from '../school-directory';
import {TeacherTabLink as Link} from './teacher-tab-link';
import type {TeacherAccount} from './teacher-context';
import {connectedTeacherPages,type TeacherPageId} from '@/lib/teacher/model';
import {DashIcon as Icon} from '../dashboard-icons';
import {TeacherHeading,TeacherPanel,TeacherEmpty,TeacherBadge} from './teacher-ui';
const connectionStatus: Record<Exclude<TeacherPageId, 'today' | 'work'>, string> = {
 classes: 'Class rosters and subject assignments are not yet connected.',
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
 const tasks=<TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge>{open.length} open</TeacherBadge>}>
  {account.tasks.length?<div className="tr-panel-body">{account.tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
 return <>{screen!=='today'&&<TeacherHeading eyebrow={current.group} title={current.label} description={account.school+' / '+account.department}><span className="tr-year"><Icon name="book" size={16}/>{account.academicYear}</span></TeacherHeading>}
 {screen==='today'?<>
  <WorkspaceSummary context={account.school+' · '+account.academicYear} title="Make room for great teaching." description="Your teaching workspace and the work shared with you by your school." action={<Link href="/teacher/work">View assigned work</Link>} stats={[
   {label:'Department',value:account.department,note:account.school},
   {label:'Assigned campuses',value:account.campuses.length,note:account.member.role},
   {label:'Work to review',value:open.length,note:'Open tasks assigned to you'},
  ]}/>
  <div className="tr-grid-two">{tasks}<TeacherPanel title="Your school" description={account.academicYear}><div className="tr-panel-body"><div className="tr-profile-details"><span>Department<strong>{account.department}</strong></span><span>Campuses<strong>{account.campuses.map(c=>c.name).join(', ')||'Not assigned yet'}</strong></span><span>Account<strong>{account.member.email}</strong></span></div></div></TeacherPanel></div>
  <SchoolDirectory school={account.slug}/>
 </>:screen==='work'?tasks:<TeacherPanel title={current.label}><TeacherEmpty icon={current.icon} title="School connection pending" description={connectionStatus[screen]}/><Link className="button" href="/teacher/work">View assigned work</Link></TeacherPanel>}
 </>;
}
