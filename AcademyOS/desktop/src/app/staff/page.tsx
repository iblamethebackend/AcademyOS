import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {serverSupabase} from '@/lib/supabase/server';
import {staffAccount} from '@/lib/supabase/staff';
import {SchoolDirectory} from '@/components/school-directory';
import {Brand} from '@/components/brand';
import {DemoSignOut} from '@/components/demo-session-gate';
import './staff.css';
export const metadata={title:'Your school dashboard · AcademyOS'};
export default async function Page(){
 const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();if(!user)redirect('/login?next=/staff');
 const selected=(await cookies()).get('academyos-staff-workspace')?.value;
 const account=await staffAccount(user.id,undefined,selected);
 if(!account)return <main className="staff-dashboard"><Brand href="/"/><section className="staff-card"><h1>Your school access is not active.</h1><p>Open your invitation email to finish joining, or contact your school administrator.</p><DemoSignOut/></section></main>;
 if(account.member.role==='Director')redirect('/director');
 if(account.member.role==='Teacher')redirect('/teacher');
 return <div className="staff-dashboard"><header><Brand href="/"/><span>{account.member.name}</span><DemoSignOut/></header><main><div className="staff-heading"><span>YOUR SCHOOL WORKSPACE</span><h1>Welcome, {account.member.name.split(' ')[0]}.</h1><p>{account.school} · {account.academicYear}</p></div><div className="staff-summary"><section className="staff-card"><small>Your role</small><h2>{account.member.role}</h2><p>{account.department}</p></section><section className="staff-card"><small>Your campuses</small><h2>{account.campuses.length}</h2><p>{account.campuses.map(c=>c.name).join(', ')||'Your school will assign your campus.'}</p></section><section className="staff-card"><small>Assigned work</small><h2>{account.tasks.filter(t=>t.status!=='Completed').length}</h2><p>Tasks awaiting completion</p></section></div><section className="staff-card staff-tasks"><h2>Your assigned work</h2>{account.tasks.length?account.tasks.map(task=><article key={task.id}><div><h3>{task.title}</h3><p>{task.description}</p><small>Due {task.dueDate}</small></div><span>{task.status}</span></article>):<p>No tasks assigned yet. Work from your school will appear here.</p>}</section><SchoolDirectory school={account.slug}/><footer>Signed in as {account.member.email} · {account.school}</footer></main></div>;
}
