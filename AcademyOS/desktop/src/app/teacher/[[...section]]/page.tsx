import {notFound} from 'next/navigation';
import {teacherPages,classById,type ClassId} from '@/lib/teacher/model';
import {TeacherScreen} from '@/components/teacher/teacher-screen';
export default async function Page({params,searchParams}:{params:Promise<{section?:string[]}>;searchParams:Promise<{class?:string}>}){
 const [{section=[]},query]=await Promise.all([params,searchParams]);
 const page=teacherPages.find(item=>item.path==='/teacher'+(section.length?'/'+section.join('/'):''));
 if(!page)notFound();
 return <TeacherScreen screen={page.id} initialClass={classById(query.class||'')?.id as ClassId|undefined}/>;
}
