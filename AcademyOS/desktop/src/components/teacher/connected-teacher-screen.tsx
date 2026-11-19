'use client';
import {SchoolDirectory} from '../school-directory';
import {TeacherTabLink as Link} from './teacher-tab-link';
import type {StaffAccount} from '@/lib/supabase/staff';
import {teacherPages,type TeacherPageId} from '@/lib/teacher/model';
import {DashIcon as Icon} from '../dashboard-icons';
import {TeacherHeading,TeacherPanel,TeacherEmpty,TeacherBadge} from './teacher-ui';
const emptyPages:Record<string,{title:string;description:string}>={
 classes:{title:'Your classes will appear here',description:'Your school has not assigned any teaching classes yet. Contact your academic coordinator to arrange your classes.'},
 timetable:{title:'Your timetable is being prepared',description:'Your school will share your teaching periods once class and subject assignments are ready.'},
 attendance:{title:'No class registers assigned',description:'Attendance registers become available when your school assigns teaching classes.'},
 lessons:{title:'Start with your teaching assignments',description:'Your school needs to assign your classes and subjects before you can plan lessons here.'},
 assignments:{title:'No assignments yet',description:'Class assignments will be available once your school connects your teaching classes.'},
 assessments:{title:'No assessment sheets assigned',description:'Your school will assign assessment sheets for your classes.'},
 inbox:{title:'You’re all caught up',description:'No school messages have been shared with your account yet.'},
};
export function ConnectedTeacherScreen({account,screen}:{account:StaffAccount;screen:TeacherPageId}){
 const current=teacherPages.find(page=>page.id===screen)!;
 const open=account.tasks.filter(task=>task.status!=='Completed');
 const tasks=<TeacherPanel title="Your assigned work" description="Work shared with you by your school" action={<TeacherBadge>{open.length} open</TeacherBadge>}>
  {account.tasks.length?<div className="tr-panel-body">{account.tasks.map(task=><article className="tr-connected-task" key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><TeacherBadge tone={task.status==='Completed'?'sage':'sand'}>{task.status}</TeacherBadge></article>)}</div>:<TeacherEmpty icon="check" title="A clear start" description="No tasks assigned yet. Work from your school will appear here."/>}
 </TeacherPanel>;
 return <><TeacherHeading eyebrow={screen==='today'?'YOUR TEACHING WORKSPACE':current.group} title={screen==='today'?'Welcome, '+account.member.name.split(' ')[0]+'.':current.label} description={account.school+' / '+account.department}><span className="tr-year"><Icon name="book" size={16}/>{account.academicYear}</span></TeacherHeading>
 {screen==='today'?<>
  <section className="tr-day-focus tr-connected-welcome"><div className="tr-focus-content"><span className="tr-focus-kicker"><span/>YOUR PLACE AT {account.school.toUpperCase()}</span><h2>Your school day, together.</h2><p>{account.member.role} / {account.department}</p><Link href="/teacher/work" className="button tr-focus-button">View your work<Icon name="arrow" size={16}/></Link></div></section>
  <div className="tr-stat-grid">{[{icon:'people',value:account.member.role,label:'Your role'},{icon:'grid',value:account.department,label:'Department'},{icon:'school',value:account.campuses.length,label:'Assigned campuses'},{icon:'check',value:open.length,label:'Open tasks'}].map(item=><div className="tr-stat" key={item.label}><span><Icon name={item.icon}/></span><div><strong style={{fontSize:typeof item.value==='string'?17:24}}>{item.value}</strong><small>{item.label}</small></div></div>)}</div>
  <div className="tr-grid-two">{tasks}<TeacherPanel title="Your school" description={account.academicYear}><div className="tr-panel-body"><div className="tr-profile-details"><span>Department<strong>{account.department}</strong></span><span>Campuses<strong>{account.campuses.map(c=>c.name).join(', ')||'Not assigned yet'}</strong></span><span>Account<strong>{account.member.email}</strong></span></div></div></TeacherPanel></div>
  <SchoolDirectory school={account.slug}/>
 </>:screen==='work'?tasks:<TeacherPanel title={current.label}><TeacherEmpty icon={current.icon} title={emptyPages[screen].title} description={emptyPages[screen].description}/></TeacherPanel>}
 </>;
}
