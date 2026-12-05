import {notFound} from 'next/navigation';
import {teacherPages,connectedTeacherPages,classById,type ClassId} from '@/features/teacher/lib/model';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {TeacherScreen} from '@/features/teacher/components/teacher-screen';
export default async function Page({params,searchParams}:{params:Promise<{section?:string[]}>;searchParams:Promise<{class?:string}>}){
 const [{section=[]},query]=await Promise.all([params,searchParams]);
 const page=(liveSupabase?connectedTeacherPages:teacherPages).find(item=>item.path==='/teacher'+(section.length?'/'+section.join('/'):''));
 if(!page)notFound();
 return <TeacherScreen screen={page.id} initialClass={classById(query.class||'')?.id as ClassId|undefined}/>;
}
