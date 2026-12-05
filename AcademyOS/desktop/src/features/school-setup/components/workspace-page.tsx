'use client';

import dynamic from 'next/dynamic';
import { WorkspaceHeader } from '@/shared/ui/application-shell';
import { SchoolOverview, SchoolOverviewPanel } from './school-overview';
import { AcademicYearSkeleton } from './academic-year-skeleton';
import { workspacePages } from '@/features/school-setup/lib/workspace';
import {WorkspaceApprovalRouting} from '@/features/communications/components/workspace-approval-routing';
import {useSetup} from './setup-context';

function SectionLoading() {
  return <div className="workspace-inline-skeleton" role="status">
    <span className="summary-sr-only">Opening section…</span>
    <div aria-hidden="true"/><div aria-hidden="true"/><div aria-hidden="true"/>
  </div>;
}
const loading = SectionLoading;
const SchoolScreen = dynamic(() => import('./setup-forms').then(module => module.SchoolScreen), { loading });
const AcademicsScreen = dynamic(() => import('./academic-year').then(module => module.AcademicsScreen), { loading: AcademicYearSkeleton });
const BrandingScreen = dynamic(() => import('./setup-forms').then(module => module.BrandingScreen), { loading });
const PeopleScreen = dynamic(() => import('./setup-people').then(module => module.PeopleScreen), { loading });
const LifecycleScreen = dynamic(() => import('./setup-launch').then(module => module.LifecycleScreen), { loading });
const WorkspaceDepartments = dynamic(() => import('./workspace-departments').then(module => module.WorkspaceDepartments), { loading });
const WorkspaceCampuses = dynamic(() => import('./workspace-campuses').then(module => module.WorkspaceCampuses), { loading });
const WorkspaceStaffActivity = dynamic(() => import('@/features/people/components/workspace-staff-activity').then(module => module.WorkspaceStaffActivity), { loading });
const HousePointsPanel = dynamic(() => import('./house-points').then(module => module.HousePointsPanel), { loading });
const WorkspaceTimetable = dynamic(() => import('@/features/academics/components/workspace-timetable').then(module => module.WorkspaceTimetable), { loading });

const screens = {
  school: SchoolScreen,
  campuses: WorkspaceCampuses,
  academics: AcademicsScreen,
  timetable: WorkspaceTimetable,
  'staff-activity': WorkspaceStaffActivity,
  departments: WorkspaceDepartments,
  branding: BrandingScreen,
  settings: LifecycleScreen,
};

export function WorkspacePage({ section, view, record, initialClass }: {
  section: string;
  view?: string;
  record?: string;
  initialClass?: string;
}) {
  const {workspaceId,cloud} = useSetup();
  if (section === 'overview' || section === 'operations') return <SchoolOverview administration={section === 'operations'}/>;
  if (section === 'people') return <PeopleScreen key={JSON.stringify([view, record, initialClass])} initialView={view} initialRecord={record} initialClass={initialClass}/>;
  const meta = workspacePages.find(page => page.id === section)!;
  const Screen = screens[section as keyof typeof screens];
  if (section === 'staff-activity') return <SchoolOverviewPanel current={2}><Screen/></SchoolOverviewPanel>;
  return <><WorkspaceHeader title={meta.label} description={meta.description}/>{section==='settings'&&<WorkspaceApprovalRouting/>}<Screen/>
    {section==='academics'&&cloud&&workspaceId&&<HousePointsPanel key={workspaceId} workspaceId={workspaceId} view="setup"/>}</>;
}
