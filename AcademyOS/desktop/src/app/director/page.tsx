import {redirect} from 'next/navigation';
import {WorkspaceSummary} from '@/components/role-dashboard/workspace-summary';
import {StaffWorkspaceFrame} from '@/components/staff-workspace-frame';
import {PeriodSubstitutions} from '@/components/period-substitutions';
import {DirectorMarks} from '@/components/director-marks';
import {DashIcon as Icon} from '@/components/dashboard-icons';
import {serverSupabase} from '@/lib/supabase/server';
import {directorOverview} from '@/lib/supabase/staff';
import {selectedStaffWorkspace} from '@/lib/supabase/account-access';
import {liveSupabase} from '@/lib/supabase/config';
import '../staff/staff.css';
import './director.css';

export const metadata={title:'Director workspace · AcademyOS'};

export default async function DirectorPage(){
 if(!liveSupabase)redirect('/login');
 const client=await serverSupabase();
 const {data:{user}}=await client.auth.getUser();
 if(!user)redirect('/login?next=/director');
 const {workspaceId}=await selectedStaffWorkspace();
 const overview=await directorOverview(user.id,workspaceId,user.email);
 if(!overview)redirect('/staff');
 const {school,year,name,teachers}=overview;
 const tasks=teachers.flatMap(teacher=>teacher.tasks);
 return <StaffWorkspaceFrame workspaceId={overview.workspaceId} school={school} session={year} name={name} role="Director" anchors={[
  {id:'work',label:'Teachers & assigned work',href:'#director-work',icon:'people'},
  {id:'substitutions',label:'Substitutions',href:'#period-substitutions',icon:'calendar'},
  {id:'marks',label:'Marks windows',href:'#marks-windows',icon:'chart'},
 ]}>
   <WorkspaceSummary context={school+' · '+year} title="Director overview" description="Your school's teachers and their assigned work." action={<a className="button" href="#director-work">Review assigned work</a>} stats={[
    {label:'Active teachers',value:teachers.length,note:'School-wide teaching team'},
    {label:'Open teacher tasks',value:tasks.filter(t=>t.status!=='Completed').length,note:'Awaiting completion'},
    {label:'Completed tasks',value:tasks.filter(t=>t.status==='Completed').length,note:'Across assigned teachers'},
   ]}/>
   <section className="staff-card" id="director-work"><h2>Teachers and assigned work</h2>
    {!teachers.length&&<p>Teachers appear here once they accept their school invitation.</p>}
    {teachers.map(teacher=><details key={teacher.id} className="director-teacher">
     <summary>
      <Icon name="chevron" size={16}/>
      <span className="director-teacher-identity"><strong>{teacher.name}</strong><small>{teacher.department||'No department assigned'} · {teacher.campuses.join(', ')||'No campus assigned'}</small></span>
      <span className="director-task-count">{teacher.tasks.length} {teacher.tasks.length===1?'task':'tasks'}</span>
     </summary>
     {teacher.tasks.length?<ul>{teacher.tasks.map(task=><li key={task.id}><strong>{task.title}</strong><small>{task.status} · Due {task.dueDate}</small>{task.description&&<p>{task.description}</p>}</li>)}</ul>:<p>No work assigned.</p>}
    </details>)}
   </section>
   <PeriodSubstitutions workspaceId={overview.workspaceId} readonly/>
   <DirectorMarks workspaceId={overview.workspaceId}/>
 </StaffWorkspaceFrame>;
}
