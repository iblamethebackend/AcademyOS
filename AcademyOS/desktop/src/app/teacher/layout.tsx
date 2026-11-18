import {TeacherProvider} from '@/components/teacher/teacher-context';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {staffAccount} from '@/lib/supabase/staff';
import {TeacherShell} from '@/components/teacher/teacher-shell';
import '../workspace/workspace.css';
import '../workspace/workspace-theme.css';
import './teacher.css';
import './teacher-theme.css';
import './teacher-frame.css';
export const metadata={title:'Teacher workspace · AcademyOS',description:'Your classes, lessons and teaching day in one calm workspace. Interactive teacher UI preview.'};
export default async function TeacherLayout({children}:{children:React.ReactNode}){
 let account=null;
 if(liveSupabase){
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();
  if(!user)redirect('/login?next=/teacher');
  const selected=(await cookies()).get('academyos-staff-workspace')?.value;
  account=await staffAccount(user.id,undefined,selected)||await staffAccount(user.id);
  if(!account||account.member.role!=='Teacher')redirect('/staff');
 }
 return <TeacherProvider account={account}><TeacherShell>{children}</TeacherShell></TeacherProvider>;
}
