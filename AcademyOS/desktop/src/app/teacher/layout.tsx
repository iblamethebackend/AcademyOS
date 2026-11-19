import {TeacherProvider,type TeacherAccount} from '@/components/teacher/teacher-context';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {adminSupabase} from '@/lib/supabase/admin';
import {staffAccount} from '@/lib/supabase/staff';
import {teacherPhotoBucket,teacherPhotoPath} from '@/lib/teacher/profile-photo';
import {TeacherShell} from '@/components/teacher/teacher-shell';
import '../workspace/workspace.css';
import '../workspace/workspace-theme.css';
import './teacher.css';
import './teacher-theme.css';
import './teacher-frame.css';
export const metadata={title:'Teacher workspace · AcademyOS',description:'Your classes, lessons and teaching day in one calm workspace. Interactive teacher UI preview.'};
export default async function TeacherLayout({children}:{children:React.ReactNode}){
 let account:TeacherAccount|null=null;
 if(liveSupabase){
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();
  if(!user)redirect('/login?next=/teacher');
  const selected=(await cookies()).get('academyos-staff-workspace')?.value;
  account=await staffAccount(user.id,undefined,selected)||await staffAccount(user.id);
  if(!account||account.member.role!=='Teacher')redirect('/staff');
  const metadata=user.user_metadata;
  const photoPath=teacherPhotoPath(metadata.teacher_photo_path,user.id);
  const photoUrl=photoPath?(await adminSupabase().storage.from(teacherPhotoBucket).createSignedUrl(photoPath,60*60)).data?.signedUrl:undefined;
  const text=(value:unknown)=>typeof value==='string'?value.trim():'';
  account={...account,member:{...account.member,name:text(metadata.teacher_profile_name)||account.member.name,email:user.email||account.member.email},
   profile:{phone:text(metadata.contact_phone),bio:text(metadata.bio),pendingEmail:user.new_email||'',photoPath,photoUrl}};

 }
 return <TeacherProvider account={account}><TeacherShell>{children}</TeacherShell></TeacherProvider>;
}
