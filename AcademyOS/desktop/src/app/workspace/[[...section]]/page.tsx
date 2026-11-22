import {DepartmentWorkspace} from '@/components/department-workspace';
import {notFound,redirect} from 'next/navigation';
import {workspacePages} from '@/lib/workspace';
import {WorkspacePage} from '@/components/workspace-page';
export default async function Page({params,searchParams}:{params:Promise<{section?:string[]}>;searchParams:Promise<{view?:string;record?:string;class?:string}>}){
 const {section=[]}=await params;
 const key=section[0]||'overview';
 if(key==='launch'&&section.length===1)redirect('/workspace/operations');
 if(key==='departments'&&section.length===2)return <DepartmentWorkspace departmentId={section[1]}/>;
 if(section.length>1||!workspacePages.some(s=>s.id===key))notFound();
 if(key==='people'){
  const query=await searchParams;
  return <WorkspacePage section={key} view={query.view==='students'?'students':undefined} record={typeof query.record==='string'?query.record:undefined} initialClass={typeof query.class==='string'?query.class:undefined}/>;
 }
 return <WorkspacePage section={key}/>;
}
