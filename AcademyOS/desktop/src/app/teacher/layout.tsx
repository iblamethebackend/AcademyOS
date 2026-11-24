import {TeacherProvider,type TeacherAccount} from '@/components/teacher/teacher-context';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {adminSupabase} from '@/lib/supabase/admin';
import {staffAccount} from '@/lib/supabase/staff';
import {schoolLogoObjectPath} from '@/lib/campuses';
import {schoolFilesBucket} from '@/lib/staff-tasks';
import {teacherPhotoBucket,teacherPhotoPath} from '@/lib/teacher/profile-photo';
import {TeacherShell} from '@/components/teacher/teacher-shell';
import {clerkAccountMode} from '@/lib/clerk-account';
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
  const staff=await staffAccount(user.id,undefined,selected)||(selected?await staffAccount(user.id):null);
  if(!staff||staff.member.role!=='Teacher')redirect('/staff');
  const {schoolLogo,...teacher}=staff;
  const metadata=user.user_metadata;
  const photoPath=teacherPhotoPath(metadata.teacher_photo_path,user.id);
  const schoolLogoPath=schoolLogoObjectPath(schoolLogo,teacher.workspaceId);
  const storage=adminSupabase().storage;
  const [photo,logo]=await Promise.all([
   photoPath?storage.from(teacherPhotoBucket).createSignedUrl(photoPath,3600):undefined,
   schoolLogoPath?storage.from(schoolFilesBucket).createSignedUrl(schoolLogoPath,3600):undefined,
  ]);
  const photoUrl=photo?.data?.signedUrl;
  const schoolLogoUrl=logo?.data?.signedUrl;
  const text=(value:unknown)=>typeof value==='string'?value.trim():'';
  account={...teacher,schoolLogoUrl,clerkManagedEmail:clerkAccountMode()==='connected',member:{...teacher.member,name:text(metadata.teacher_profile_name)||teacher.member.name,email:user.email||teacher.member.email},
   profile:{phone:text(metadata.contact_phone),bio:text(metadata.bio),pendingEmail:user.new_email||'',photoPath,photoUrl}};

 }
 return <TeacherProvider account={account}><TeacherShell>{children}</TeacherShell></TeacherProvider>;
}
