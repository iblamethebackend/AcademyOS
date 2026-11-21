import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {WorkspaceSummary} from '@/components/role-dashboard/workspace-summary';
import {Brand} from '@/components/brand';
import {DemoSignOut} from '@/components/demo-session-gate';
import {serverSupabase} from '@/lib/supabase/server';
import {directorOverview} from '@/lib/supabase/staff';
import {liveSupabase} from '@/lib/supabase/config';
import '../staff/staff.css';
import './director.css';

export const metadata={title:'Director workspace · AcademyOS'};

export default async function DirectorPage(){
 if(!liveSupabase)redirect('/login');
 const client=await serverSupabase();
 const {data:{user}}=await client.auth.getUser();
 if(!user)redirect('/login?next=/director');
 const selected=(await cookies()).get('academyos-staff-workspace')?.value;
 const overview=await directorOverview(user.id,selected);
 if(!overview)redirect('/staff');
 const {school,year,name,teachers}=overview;
 const tasks=teachers.flatMap(teacher=>teacher.tasks);
 return <div className="staff-dashboard director-workspace">
  <header><Brand href="/"/><span>{name}</span><DemoSignOut/></header>
  <main>
   <WorkspaceSummary context={school+' · '+year} title="The whole school, without the noise." description="Your school's teachers and their assigned work." action={<a href="#director-work">Review assigned work</a>} stats={[
    {label:'Active teachers',value:teachers.length,note:'School-wide teaching team'},
    {label:'Open teacher tasks',value:tasks.filter(t=>t.status!=='Completed').length,note:'Awaiting completion'},
    {label:'Completed tasks',value:tasks.filter(t=>t.status==='Completed').length,note:'Across assigned teachers'},
   ]}/>
   <section className="staff-card" id="director-work"><h2>Teachers and assigned work</h2>
    {!teachers.length&&<p>Teachers appear here once they accept their school invitation.</p>}
    {teachers.map(teacher=><details key={teacher.id} className="director-teacher">
     <summary><span><strong>{teacher.name}</strong><small>{teacher.department||'No department assigned'} · {teacher.campuses.join(', ')||'No campus assigned'}</small></span><span>{teacher.tasks.length} {teacher.tasks.length===1?'task':'tasks'}</span></summary>
     {teacher.tasks.length?<ul>{teacher.tasks.map(task=><li key={task.id}><strong>{task.title}</strong><small>{task.status} · Due {task.dueDate}</small>{task.description&&<p>{task.description}</p>}</li>)}</ul>:<p>No work assigned.</p>}
    </details>)}
   </section>
  </main>
 </div>;
}
