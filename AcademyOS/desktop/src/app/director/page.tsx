import {DirectorToday} from '@/features/director/components/director-today';
import {directorWorkspace} from './workspace';

export default async function Page({searchParams}:{
  searchParams:Promise<{campus?:string}>
}) {
  const {workspaceId} = await directorWorkspace();
  const {campus} = await searchParams;
  return <DirectorToday workspaceId={workspaceId} campus={campus}/>;
}
