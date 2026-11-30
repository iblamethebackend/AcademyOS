import type {ReactNode} from 'react';
import {DirectorFrame} from '@/components/director/frame';
import {directorWorkspace} from './workspace';
import '../staff/staff.css';
import './director.css';

export const metadata = {title:'Director workspace · AcademyOS'};

export default async function Layout({children}:{children:ReactNode}) {
  const {workspaceId,school,year,name,hasCustomDepartment} = await directorWorkspace();
  return <DirectorFrame workspaceId={workspaceId} school={school} year={year} name={name} hasCustomDepartment={hasCustomDepartment}>{children}</DirectorFrame>;
}
