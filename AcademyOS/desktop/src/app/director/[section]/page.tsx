import {StorePurchases} from '@/features/facilities/components/store-purchases';
import {StaffLeave} from '@/features/hr/components/staff-hr';
import {StaffPayslips} from '@/features/hr/components/staff-payslips';
import {Recruitment} from '@/features/hr/components/hr-recruitment';
import {DirectorPayrollApprovals} from '@/features/hr/components/hr-payroll-approvals';
import {DirectorStores} from '@/features/facilities/components/facilities-stores';
import {notFound,permanentRedirect} from 'next/navigation';
import {DirectorToday} from '@/features/director/components/director-today';
import {DirectorApprovals} from '@/features/director/components/frame';
import {directorPages,legacyDirectorPage} from '@/features/director/components/navigation';
import {PeriodSubstitutions} from '@/features/front-office/components/period-substitutions';
import {DirectorSafetyAudits} from '@/features/facilities/components/facilities-safety';
import {DirectorFacilitiesAssets} from '@/features/facilities/components/facilities-assets';
import {DirectorFacilities} from '@/features/facilities/components/facilities';
import {HousePointsPanel} from '@/features/school-setup/components/house-points';
import {DirectorAwardsTally} from '@/features/sports/components/sports-awards';
import {SportsFitness} from '@/features/sports/components/sports-fitness';
import {SportsBookings} from '@/features/sports/components/sports-bookings';
import {TransportIncidentInbox} from '@/features/transport/components/transport-incidents';
import {MedicalRoomSummary} from '@/features/medical/components/medical-room';
import {CounsellingLeadershipTrends} from '@/features/counselling/components/counselling-leadership-trends';
import {DirectorSportsSummary} from '@/features/sports/components/sports-pe';
import {DirectorMarks} from '@/features/director/components/director-marks';
import {DirectorFamilyNotices} from '@/features/director/components/director-family-notices';
import {DepartmentNoticeInbox} from '@/features/communications/components/department-notice-inbox';
import {SchoolCalendar} from '@/features/academics/components/school-calendar';
import {FamilyNoticeApprovalPanel} from '@/features/communications/components/family-notice-approval-panel';
import {AdmissionsOverview} from '@/features/admissions/components/admissions-board';
import {AdmissionsConversion} from '@/features/admissions/components/admissions-conversion';
import {DirectorFeeOverview} from '@/features/finance/components/fee-ledger';
import {CertificateOverview} from '@/features/front-office/components/certificate-requests';
import {ReportOverview} from '@/features/exams/components/report-cards';
import {Card,EmptyState,PageHeader} from '@/shared/ui/workspace-surface';
import {ChevronRight,UsersRound} from 'lucide-react';
import {directorWorkspace} from '../workspace';

type Props = {
  params:Promise<{section:string}>;
  searchParams:Promise<{campus?:string;teacher?:string;view?:string}>;
};

// One sentence under each title saying what the page is for.
const descriptions:Record<string,string> = {
  'school-calendar':'Term dates, holidays, exams and events for every campus.',
  'marks-windows':'When teachers can enter marks for each assessment, by class.',
  'report-cards':'Class reports waiting for your approval, and the ones already published.',
  'assigned-work':'Work assigned to each teacher and where it stands.',
  substitutions:'Cover arranged for absent teachers, period by period.',
  'family-notices':'Announcements to families, including the ones waiting for your approval.',
  certificates:'Certificate requests from families and how far each has got.',
  'admissions-pipeline':'Enquiries and applications, from first contact to admission.',
  'fee-collection':'Fees billed, collected and still due across the school.',
  sports:'Teams, bookings, fitness records, awards and house points.',
  facilities:'Maintenance, safety audits, assets and stores across campuses.',
  'transport-incidents':'Incidents reported on school transport and how they were handled.',
  'medical-room':'Medical room visits and follow-ups, without private health details.',
  'counselling-trends':'Anonymous counselling themes across the school, with no student names.',
  'approvals-inbox':'Everything waiting for your decision in one place.',
  'department-notices':'Notices sent to you by school departments.',
  'my-leave':'Your leave balance and the requests you have made.',
  'my-payslips':'Your payslips, available once payroll is approved.',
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
    <PageHeader title={page.label} description={descriptions[section]}/>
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
