import {StorePurchases} from '@/components/store-purchases';
import {StaffLeave} from '@/components/staff-hr';
import {StaffPayslips} from '@/components/staff-payslips';
import {Recruitment} from '@/components/hr-recruitment';
import {DirectorPayrollApprovals} from '@/components/hr-payroll-approvals';
import {DirectorStores} from '@/components/facilities-stores';
import {notFound,permanentRedirect} from 'next/navigation';
import {DirectorToday} from '@/components/director-today';
import {DirectorApprovals} from '@/components/director/frame';
import {directorPages,legacyDirectorPage} from '@/components/director/navigation';
import {PeriodSubstitutions} from '@/components/period-substitutions';
import {DirectorSafetyAudits} from '@/components/facilities-safety';
import {DirectorFacilitiesAssets} from '@/components/facilities-assets';
import {DirectorFacilities} from '@/components/facilities';
import {HousePointsPanel} from '@/components/house-points';
import {DirectorAwardsTally} from '@/components/sports-awards';
import {SportsFitness} from '@/components/sports-fitness';
import {SportsBookings} from '@/components/sports-bookings';
import {TransportIncidentInbox} from '@/components/transport-incidents';
import {MedicalRoomSummary} from '@/components/medical-room';
import {CounsellingLeadershipTrends} from '@/components/counselling-leadership-trends';
import {DirectorSportsSummary} from '@/components/sports-pe';
import {DirectorMarks} from '@/components/director-marks';
import {DirectorFamilyNotices} from '@/components/director-family-notices';
import {DepartmentNoticeInbox} from '@/components/department-notice-inbox';
import {SchoolCalendar} from '@/components/school-calendar';
import {FamilyNoticeApprovalPanel} from '@/components/family-notice-approval-panel';
import {AdmissionsOverview} from '@/components/admissions-board';
import {AdmissionsConversion} from '@/components/admissions-conversion';
import {DirectorFeeOverview} from '@/components/fee-ledger';
import {CertificateOverview} from '@/components/certificate-requests';
import {ReportOverview} from '@/components/report-cards';
import {Card,EmptyState,PageHeader} from '@/components/ui/workspace-surface';
import {ChevronRight,UsersRound} from 'lucide-react';
import {directorWorkspace} from '../workspace';

type Props = {
  params:Promise<{section:string}>;
  searchParams:Promise<{campus?:string;teacher?:string;view?:string}>;
};

export async function generateMetadata({params}:Props) {
  const {section} = await params;
  const page = directorPages.find(item=>item.id===section);
  return {title:page? page.label+' · AcademyOS' : 'Director workspace · AcademyOS'};
}

export default async function Page({params,searchParams}:Props) {
  const {section} = await params;
  if (section==='today') permanentRedirect('/director');
  const page = directorPages.find(item=>item.id===section);
  if (!page) {
    const legacy = legacyDirectorPage(section);
    if (legacy) permanentRedirect(legacy.href);
    notFound();
  }
  const {workspaceId,teachers} = await directorWorkspace();
  const {campus,teacher,view} = await searchParams;
  if (section==='classes-today' || section==='attendance-by-campus' || section==='teacher-activity') {
    return <DirectorToday key={[section,campus,teacher,view].join(':')} workspaceId={workspaceId} section={section} campus={campus} teacher={teacher} filter={view}/>;
  }
  const panels = {
    'approvals-inbox': <><DirectorApprovals workspaceId={workspaceId}/>
      <FamilyNoticeApprovalPanel workspaceId={workspaceId} view="director"/><StaffLeave workspaceId={workspaceId} view="director"/>
      <Recruitment workspaceId={workspaceId} approvals/>
      <DirectorPayrollApprovals workspaceId={workspaceId}/></>,
    'my-leave': <StaffLeave workspaceId={workspaceId}/>,
    'my-payslips': <StaffPayslips key={workspaceId} workspaceId={workspaceId} title="Approved payslips"/>,
    'admissions-pipeline': <><AdmissionsConversion key={workspaceId} workspaceId={workspaceId} audience="director"/>
      <AdmissionsOverview workspaceId={workspaceId}/></>,
    'fee-collection': <DirectorFeeOverview workspaceId={workspaceId}/>,
    certificates: <CertificateOverview workspaceId={workspaceId}/>,
    'report-cards': <ReportOverview workspaceId={workspaceId}/>,
    substitutions: <PeriodSubstitutions workspaceId={workspaceId} readonly/>,
    'marks-windows': <DirectorMarks workspaceId={workspaceId}/>,
    sports: <><DirectorSportsSummary workspaceId={workspaceId}/><SportsBookings workspaceId={workspaceId} readOnly/><SportsFitness workspaceId={workspaceId} readOnly/><DirectorAwardsTally workspaceId={workspaceId}/><HousePointsPanel workspaceId={workspaceId} view="standings"/></>,
    facilities: <><DirectorFacilities workspaceId={workspaceId}/><DirectorSafetyAudits workspaceId={workspaceId}/><SportsBookings workspaceId={workspaceId} facilities readOnly/><DirectorFacilitiesAssets workspaceId={workspaceId}/><DirectorStores workspaceId={workspaceId}/><StorePurchases workspaceId={workspaceId} view="director"/></>,
    'transport-incidents': <TransportIncidentInbox workspaceId={workspaceId} audience="director"/>,
    'medical-room': <MedicalRoomSummary workspaceId={workspaceId} audience="director"/>,
    'counselling-trends': <CounsellingLeadershipTrends workspaceId={workspaceId} audience="director"/>,
    'family-notices': <DirectorFamilyNotices workspaceId={workspaceId}/>,
    'department-notices': <DepartmentNoticeInbox key={workspaceId} workspaceId={workspaceId}/>,
    'school-calendar': <SchoolCalendar key={workspaceId} workspaceId={workspaceId} manage/>,
  };
  return <div className="director-page">
    <PageHeader title={page.label}/>
    {section==='assigned-work' ? <Card title="Assigned work by teacher">
      {!teachers.length && <EmptyState icon={UsersRound} title="No teachers have joined yet">
        Teachers appear here after they accept their school invitations.
      </EmptyState>}
      {teachers.map(teacher=><details key={teacher.id} className="director-teacher">
        <summary>
          <ChevronRight size={16} aria-hidden="true"/>
          <span><strong>{teacher.name}</strong><small>{teacher.department||'No department assigned'} · {teacher.campuses.join(', ')||'No campus assigned'}</small></span>
          <span className="director-task-count">{teacher.tasks.length} {teacher.tasks.length===1?'task':'tasks'}</span>
        </summary>
        {teacher.tasks.length ? <ul>{teacher.tasks.map(task=><li key={task.id}>
          <strong>{task.title}</strong><small>{task.status} · Due {task.dueDate}</small>{task.description&&<p>{task.description}</p>}
        </li>)}</ul> : <p>No work assigned to this teacher.</p>}
      </details>)}
    </Card> : panels[section as keyof typeof panels]}
  </div>;
}
