import {DepartmentWorkspace} from '@/features/school-setup/components/department-workspace';
import {notFound,redirect} from 'next/navigation';
import {workspacePages} from '@/features/school-setup/lib/workspace';
import {WorkspacePage} from '@/features/school-setup/components/workspace-page';
import {liveSupabase} from '@/shared/lib/supabase/config';
export default async function Page({params,searchParams}:{params:Promise<{section?:string[]}>;searchParams:Promise<{view?:string;record?:string;class?:string}>}){
 const {section=[]}=await params;
 const key=section[0]||'overview';
 if(key==='launch'&&section.length===1)redirect('/workspace/operations');
 if(key==='staff-activity'&&section.length===1&&liveSupabase)redirect('/workspace');
 if(key==='departments'&&section.length===2){
  if(liveSupabase)redirect('/workspace/departments');
  return <DepartmentWorkspace departmentId={section[1]}/>;
 }
 if(section.length>1||!workspacePages.some(s=>s.id===key))notFound();
 if(key==='people'){
  const query=await searchParams;
  return <WorkspacePage section={key} view={query.view==='students'?'students':undefined} record={typeof query.record==='string'?query.record:undefined} initialClass={typeof query.class==='string'?query.class:undefined}/>;
 }
 return <WorkspacePage section={key}/>;
}
