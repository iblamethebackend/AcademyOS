import {StorePurchases} from '@/features/facilities/components/store-purchases';
import {TenantGate} from '@/features/admin/components/tenant-gate';
import {FacilitiesStores} from '@/features/facilities/components/facilities-stores';
import {redirect} from 'next/navigation';
import {serverSupabase} from '@/server/supabase/server';
import {staffAccount} from '@/server/tenancy/staff';
import {accountAccess,selectedStaffWorkspace} from '@/server/auth/account-access';
import {SchoolDirectory} from '@/features/people/components/school-directory';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {Brand} from '@/shared/ui/brand';
import {DemoSignOut} from '@/features/account/components/demo-session-gate';
import {StaffWorkspaceFrame} from '@/features/staff-shell/components/staff-workspace-frame';
import {PeriodSubstitutions} from '@/features/front-office/components/period-substitutions';
import {FrontOfficeAuthorisedPickup} from '@/features/front-office/components/authorised-pickup';
import {OfficeVisitorLog} from '@/features/front-office/components/office-visitor-log';
import {FrontOfficeMailRegister} from '@/features/front-office/components/front-office-mail-register';
import {AdmissionsBoard} from '@/features/admissions/components/admissions-board';
import {AdmissionsConversion} from '@/features/admissions/components/admissions-conversion';
import {StudentMasterRegister} from '@/features/people/components/student-master-register';
import {FinanceLedger} from '@/features/finance/components/fee-ledger';
import {StaffCertificates} from '@/features/front-office/components/certificate-requests';
import {StaffReportCards} from '@/features/exams/components/report-cards';
import {ApprovalsInbox} from '@/features/communications/components/approvals-inbox';
import {FamilyNoticeApprovalPanel} from '@/features/communications/components/family-notice-approval-panel';
import {DepartmentNoticeInbox} from '@/features/communications/components/department-notice-inbox';
import {SchoolCalendar} from '@/features/academics/components/school-calendar';
import {ExamDatesheets} from '@/features/exams/components/exam-datesheets';
import {LibraryCirculation} from '@/features/library/components/library-circulation';
import {ScienceLabs} from '@/features/labs/components/science-labs';
import {DepartmentAssets} from '@/features/arts/components/performing-arts-assets';
import {PerformingArtsRehearsals} from '@/features/arts/components/performing-arts-rehearsals';
import {PerformingArtsEnsembles} from '@/features/arts/components/performing-arts-ensembles';
import {PerformingArtsPerformances} from '@/features/arts/components/performing-arts-performances';
import {performingArtsRole} from '@/features/arts/lib/performing-arts';
import {FacilitiesSafetyAudits} from '@/features/facilities/components/facilities-safety';
import {FacilitiesAssets} from '@/features/facilities/components/facilities-assets';
import {FacilitiesOrders} from '@/features/facilities/components/facilities';
import {facilitiesRole} from '@/features/facilities/lib/facilities';
import {HousePointsPanel} from '@/features/school-setup/components/house-points';
import {SportsAwards} from '@/features/sports/components/sports-awards';
import {SportsFitness} from '@/features/sports/components/sports-fitness';
import {SportsBookings} from '@/features/sports/components/sports-bookings';
import {SportsBoard} from '@/features/sports/components/sports-pe';
import {sportsRole} from '@/features/sports/lib/sports-pe';
import {TransportRegister} from '@/features/transport/components/transport-register';
import {TransportIncidentAlerts,TransportIncidentInbox} from '@/features/transport/components/transport-incidents';
import {transportRole} from '@/features/transport/lib/transport';
import {HrRegister,StaffLeave} from '@/features/hr/components/staff-hr';
import {StaffPayslips} from '@/features/hr/components/staff-payslips';
import {HrRecruitmentAndOnboarding} from '@/features/hr/components/hr-onboarding';
import {StaffAttendance} from '@/features/hr/components/staff-attendance';
import {HrPayroll} from '@/features/hr/components/hr-payroll';
import {hrRole} from '@/features/hr/lib/hr';
import {MedicalRoom,MedicalRoomSummary} from '@/features/medical/components/medical-room';
import {CounsellingLeadershipTrends} from '@/features/counselling/components/counselling-leadership-trends';
import {medicalRole} from '@/features/medical/lib/medical-room';
import {CounsellingDashboard} from '@/features/counselling/components/counselling-dashboard';
import {counsellorRole} from '@/features/counselling/lib/counselling';
import {CounsellingSafeguarding} from '@/features/counselling/components/counselling-safeguarding';
import {safeguardingLeadRole} from '@/features/counselling/lib/safeguarding';
import {SchoolIt} from '@/features/it/components/school-it';
import {schoolItRole} from '@/features/it/lib/school-it';
import {HostelBoard} from '@/features/hostel/components/hostel-register';
import {hostelRole} from '@/features/hostel/lib/hostel';
import {Canteen} from '@/features/canteen/components/canteen';
import {canteenRole} from '@/features/canteen/lib/canteen';
import {CustomDepartmentWorkspace} from '@/features/custom-department/components/custom-department-workspace';
import {AlumniOutreach} from '@/features/alumni/components/alumni-outreach';
import {alumniRole} from '@/features/alumni/lib/alumni-outreach';
import {UniformBookStore} from '@/features/store/components/uniform-book-store';
import {uniformBookStoreRole} from '@/features/store/lib/uniform-book-store';
import {AppEmpty,AppSection} from '@/shared/ui/workspace-data';
import {WorkspaceHeader} from '@/shared/ui/application-shell';
import {departmentSummary} from '@/features/staff-shell/server/department-summary';
import './staff.css';
import './department.css';
import {dateFormat} from '@/shared/lib/dates';
export const metadata={title:'Your school dashboard · AcademyOS'};
// Each department opens on its own name and purpose rather than a generic "Staff overview".
const departmentHeadings:Record<string,{title:string;description:string}>={
 'Front office':{title:'Front office',description:'Visitors on site, authorised pickup, substitutions and the mail register.'},
 Admissions:{title:'Admissions',description:'Move enquiries through the pipeline and keep the student register complete.'},
 Finance:{title:'Finance',description:'The fee ledger, collections and store purchase approvals.'},
 Library:{title:'Library',description:'The circulation desk, catalogue and library clearance.'},
 'Science Labs':{title:'Science labs',description:'Lab bookings, practical sessions and stock across your campuses.'},
 [performingArtsRole]:{title:'Performing arts',description:'Rehearsals, performances, ensembles and the instrument and costume store.'},
 [sportsRole]:{title:'Sports & PE',description:'Teams and fixtures, venue bookings, fitness tests, awards and house points.'},
 [facilitiesRole]:{title:'Facilities & stores',description:'Work orders, safety audits, room bookings, stores and assets.'},
 [transportRole]:{title:'Transport',description:'Vehicles, drivers, routes and trips across your campuses.'},
 [hrRole]:{title:'People & HR',description:'The staff register, recruitment, leave, attendance and payroll.'},
 Examinations:{title:'Examinations',description:'Datesheets and report cards for this session.'},
 Principal:{title:'Principal',description:'Approvals, campus activity and staff across your school.'},
 Communications:{title:'Communications',description:'Department notices and the school calendar.'},
};
// Summary notes arrive with ISO dates ("Due back 2026-12-05"); show them the way people read dates.
const isoDate=/\b(\d{4})-(\d{2})-(\d{2})\b/g;
const readableNote=(note:string)=>note.replace(isoDate,(_,y,m,d)=>dateFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
 .format(new Date(Date.UTC(+y,+m-1,+d))));
export default async function Page(){
 const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();if(!user)redirect('/login?next=/staff');
 const {workspaceId,role}=await selectedStaffWorkspace();
 const account=await staffAccount(user.id,undefined,workspaceId,{email:user.email,preferredRole:role});
 if(!account){
  const access=await accountAccess(client,user.id,undefined,user.email);
  if(access?.kind==='owner')redirect(access.destination);
  return <main className="staff-dashboard app-entry"><Brand href="/"/><section className="staff-card"><h1>Your school access is not active.</h1><p>Open your invitation email to finish joining, or contact your school administrator.</p><DemoSignOut/></section></main>;
 }
 if(account.member.role==='Director')redirect('/director');
 if(account.member.role==='Teacher')redirect('/teacher');
 const office=account.member.role==='Front office';
 const admissions=office||account.member.role==='Admissions';
 const finance=account.member.role==='Finance';
 const library=account.member.role==='Library';
 const labs=account.member.role==='Science Labs';
 const arts=account.member.role===performingArtsRole;
 const sports=account.member.role===sportsRole;
 const facilities=account.member.role===facilitiesRole;
 const transport=account.member.role===transportRole;
 const principal=account.member.role==='Principal';
 const medical=account.member.role===medicalRole;
 const counsellor=account.member.role===counsellorRole;
 const safeguardingLead=account.member.role===safeguardingLeadRole;
 const it=account.member.role===schoolItRole;
 const hostel=account.member.role===hostelRole;
 const canteen=account.member.role===canteenRole;
 const alumni=account.member.role===alumniRole;
 const uniformBookStore=account.member.role===uniformBookStoreRole;
 const reports=account.member.role==='Examinations'?'exams':account.member.role==='Principal'?'principal':null;
 const heading=departmentHeadings[account.member.role]??{title:account.department&&account.department!=='Not assigned'?account.department:'Staff overview',description:'Your department notices, the school calendar, your leave and pay, and work assigned to you.'};
 const certificates=office?'office':finance?'finance':library?'library':account.member.role==='Principal'?'principal':null;
 // Department numbers replace the generic strip for department roles; null keeps the generic strip.
 const departmentStats=await departmentSummary(account.member.role,{workspaceId:account.workspaceId,memberId:account.member.id,
  userId:user.id,verified:!!user.email_confirmed_at});
 const ownPanels=office||admissions||finance||library||labs||arts||sports||facilities||transport||principal||medical||counsellor||safeguardingLead||it||hostel||canteen||alumni||uniformBookStore||account.member.role===hrRole||!!reports||!!certificates||account.hasCustomDepartment;
 return <TenantGate workspaceId={account.workspaceId} audience="staff"><StaffWorkspaceFrame workspaceId={account.workspaceId} school={account.school} session={account.academicYear} name={account.member.name} role={account.member.role} anchors={[
  ...(reports==='exams'?[{id:'exam-datesheets',label:'Exam datesheets',href:'#exam-datesheets',icon:'calendar'}]:[]),
  ...(principal?[{id:'approvals',label:'Approvals inbox',href:'#approvals-inbox',icon:'check'},
    {id:'transport-incidents',label:'Transport incidents',href:'#transport-incident-inbox',icon:'shield'},
    {id:'medical-room-summary',label:'Medical Room activity',href:'#medical-room-summary',icon:'shield'},
    {id:'counselling-trends',label:'Counselling trends',href:'#counselling-leadership-trends',icon:'chat'},
    {id:'admissions-conversion',label:'Admissions conversion',href:'#admissions-conversion',icon:'chart'}]:[]),
  ...(office?[{id:'visitors',label:'Visitor log',href:'#staff-visitors',icon:'people'},
    {id:'authorised-pickup',label:'Authorised pickup',href:'#staff-authorised-pickup',icon:'people'},
    {id:'substitutions',label:'Substitutions',href:'#period-substitutions',icon:'calendar'},
    {id:'mail-register',label:'Inward and dispatch',href:'#staff-mail-register',icon:'file'}]:[]),
  ...(office||principal?[{id:'announcement-approvals',label:office?'Announcement requests':'Announcement approvals',href:'#announcement-approvals',icon:'file'}]:[]),
  ...(account.hasCustomDepartment?[{id:'custom-department',label:'Department tools',href:'#custom-department',icon:'file'}]:[]),
  ...(alumni?[{id:'alumni-upcoming',label:'Upcoming events',href:'#alumni-upcoming',icon:'calendar'},
    {id:'alumni-register',label:'Directory & events',href:'#alumni-register',icon:'people'},
    {id:'alumni-mentoring',label:'Mentoring requests',href:'#alumni-mentoring',icon:'file'}]:[]),
  ...(uniformBookStore?[{id:'uniform-book-store-orders',label:'Orders',href:'#uniform-book-store-orders',icon:'file'},
    {id:'uniform-book-store',label:'Item catalogue',href:'#uniform-book-store-catalogue',icon:'book'}]:[]),
  ...(canteen?[{id:'canteen-orders',label:'Orders',href:'#canteen-orders',icon:'file'},
    {id:'canteen-menu',label:'Daily menu',href:'#canteen-menu',icon:'calendar'},
    {id:'canteen-stock',label:'Stock register',href:'#canteen-stock',icon:'grid'}]:[]),
  ...(hostel?[{id:'hostel-rooms',label:'Room and bed register',href:'#hostel-rooms',icon:'building'},
    {id:'hostel-leave',label:'Leave approvals',href:'#hostel-leave',icon:'calendar'},
    {id:'hostel-roll-call',label:'Night roll call',href:'#hostel-roll-call',icon:'check'},
    {id:'hostel-incidents',label:'Boarding incidents',href:'#hostel-incidents',icon:'shield'},
    {id:'hostel-mess-planning',label:'Mess planning',href:'#hostel-mess-planning',icon:'calendar'},
    {id:'hostel-mess-attendance',label:'Mess attendance',href:'#hostel-mess-attendance',icon:'check'}]:[]),
  ...(it?[{id:'it-register',label:'Helpdesk, devices & licences',href:'#it-register',icon:'settings'},
    {id:'it-network-backups',label:'Network and backups',href:'#it-network-backups',icon:'shield'},
    {id:'it-computer-labs',label:'Computer-lab bookings',href:'#it-computer-labs',icon:'calendar'},
    {id:'it-password-reset-requests',label:'Password reset requests',href:'#it-password-reset-requests',icon:'shield'}]:[]),
  ...(counsellor?[{id:'counselling',label:'Counselling',href:'#counselling',icon:'chat'}]:[]),
  ...(safeguardingLead?[{id:'safeguarding',label:'Safeguarding inbox',href:'#safeguarding',icon:'shield'}]:[]),
  ...(medical?[{id:'medical-room',label:'Medical Room',href:'#medical-room',icon:'shield'},
    {id:'medical-camps',label:'Vaccination & health camps',href:'#medical-camps',icon:'calendar'},
    {id:'medical-health-profiles',label:'Health profiles & care alerts',href:'#medical-health-profiles',icon:'file'},
    {id:'medical-medicine-stock',label:'Medicine stock',href:'#medical-medicine-stock',icon:'grid'}]:[]),
  ...(finance?[{id:'fees',label:'Fee ledger',href:'#staff-fees',icon:'coins'}]:[]),
  ...((finance||facilities||principal)?[{id:'purchases',label:'Store purchases',href:'#store-purchases',icon:'coins'}]:[]),
  ...(library?[{id:'library',label:'Library circulation',href:'#library-circulation',icon:'book'}]:[]),
  ...(labs?[{id:'science-labs',label:'Science labs',href:'#science-labs',icon:'flask'}]:[]),
  ...(arts?[{id:'performing-arts-rehearsals',label:'Rehearsal schedule',href:'#performing-arts-rehearsals',icon:'calendar'},
    {id:'performing-arts-performances',label:'Performances',href:'#performing-arts-performances',icon:'calendar'},
    {id:'performing-arts-ensembles',label:'Ensembles',href:'#performing-arts-ensembles',icon:'people'},
    {id:'performing-arts',label:'Performing arts assets',href:'#performing-arts-assets',icon:'palette'}]:[]),
  ...(sports?[{id:'sports',label:'Teams & fixtures',href:'#sports-pe',icon:'cap'},
    {id:'sports-bookings',label:'Venue bookings',href:'#sports-bookings',icon:'calendar'},
    {id:'sports-fitness',label:'Fitness tests',href:'#sports-fitness',icon:'chart'},
    {id:'sports-awards',label:'Medals & achievements',href:'#sports-awards',icon:'spark'},
    {id:'house-points',label:'House points',href:'#house-points',icon:'chart'},
    {id:'sports-equipment',label:'Sports equipment',href:'#sports-equipment',icon:'grid'}]:[]),
  ...(transport?[{id:'transport',label:'Transport registers',href:'#transport-register',icon:'building'}]:[]),
  ...(account.member.role===hrRole?[{id:'hr-register',label:'Staff register',href:'#hr-register',icon:'people'},
    {id:'hr-documents',label:'Staff documents',href:'#hr-documents',icon:'file'},
    {id:'hr-appraisals',label:'Staff appraisals',href:'#hr-appraisals',icon:'file'},
    {id:'hr-staff-exits',label:'Staff exits',href:'#hr-staff-exits',icon:'file'},
    {id:'hr-payroll',label:'Monthly payroll',href:'#hr-payroll',icon:'coins'},
    {id:'hr-recruitment',label:'Recruitment',href:'#hr-recruitment',icon:'addperson'},
    {id:'hr-onboarding',label:'Onboarding',href:'#hr-onboarding',icon:'check'},
    {id:'hr-probation',label:'Probation reviews',href:'#hr-probation',icon:'calendar'},
    {id:'hr-leave',label:'Staff leave',href:'#hr-leave',icon:'calendar'}]:[]),
  ...(principal?[{id:'leave-approvals',label:'Leave approvals',href:'#leave-approvals',icon:'check'}]:[]),
  ...(principal||account.member.role===hrRole?[{id:'staff-attendance',label:'Staff attendance',href:'#staff-attendance',icon:'calendar'}]:[]),
  ...(facilities?[{id:'facilities-orders',label:'Maintenance work orders',href:'#facilities-orders',icon:'building'},
    {id:'facilities-safety',label:'Safety audits',href:'#facilities-safety',icon:'shield'},
    {id:'facilities-bookings',label:'Hall and room bookings',href:'#facilities-bookings',icon:'calendar'},
    {id:'facilities-stores',label:'Stores stock ledger',href:'#facilities-stores',icon:'grid'},
    {id:'facilities-assets',label:'Asset register & service',href:'#facilities-assets',icon:'grid'}]:[]),
  ...(admissions?[{id:'admissions',label:'Admissions',href:'#staff-admissions',icon:'addperson'},
    {id:'student-master-register',label:'Student Master Register',href:'#student-master-register',icon:'people'}]:[]),
  ...(reports?[{id:'report-cards',label:reports==='exams'?'Report cards':'Campus report cards',href:'#staff-report-cards',icon:'chart'}]:[]),
  ...(certificates?[{id:'certificates',label:'Certificates',href:'#staff-certificates',icon:'file'}]:[]),
  {id:'department-notices',label:'Department notices',href:'#department-notices',icon:'file'},
  {id:'school-calendar',label:'School calendar',href:'#school-calendar',icon:'calendar'},
  {id:'staff-leave',label:'My leave',href:'#staff-leave',icon:'calendar'},
  {id:'staff-payslips',label:'My payslips',href:'#staff-payslips',icon:'file'},
  {id:'work',label:'Assigned work',href:'#assigned-work',icon:'file'},
  {id:'directory',label:'School directory',href:'#school-directory',icon:'people'},
 ]}>{alumni?<AlumniOutreach key={account.workspaceId} workspaceId={account.workspaceId}/>:uniformBookStore?<UniformBookStore key={account.workspaceId} workspaceId={account.workspaceId}/>:canteen?<Canteen key={account.workspaceId} workspaceId={account.workspaceId}/>:hostel?<HostelBoard key={account.workspaceId} workspaceId={account.workspaceId}/>:it?<SchoolIt key={account.workspaceId} workspaceId={account.workspaceId}/>:medical?<MedicalRoom key={account.workspaceId} workspaceId={account.workspaceId}/>:counsellor?<CounsellingDashboard key={account.workspaceId} workspaceId={account.workspaceId}/>:safeguardingLead?<><WorkspaceHeader title="Safeguarding" description="Escalated wellbeing and safety concerns that need a designated lead’s attention."/><CounsellingSafeguarding key={account.workspaceId} workspaceId={account.workspaceId} audience="lead"/></>:<WorkspaceSummary context={account.school+' · '+account.academicYear} title={heading.title} description={heading.description} action={<a className="button" href="#assigned-work">View assigned work</a>} stats={departmentStats?.map(stat=>({...stat,note:readableNote(stat.note)}))??[
 {label:'Assigned campuses',value:account.campuses.length,note:account.campuses.map(c=>c.name).join(', ')||'No campus assigned'},
 ...(account.classes.length?[{label:'Assigned classes',value:account.classes.length,note:account.department}]:[]),
 {label:'Open tasks',value:account.tasks.filter(t=>t.status!=='Completed').length,note:'Work awaiting completion',href:'#assigned-work'},
 {label:'Overdue tasks',value:account.tasks.filter(t=>t.status!=='Completed'&&t.dueDate&&t.dueDate<new Date().toISOString().slice(0,10)).length,
  note:'Past their due date',href:'#assigned-work'},
 ]}/>}
  {reports==='exams'&&<ExamDatesheets key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {account.hasCustomDepartment&&<CustomDepartmentWorkspace key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {principal&&<><MedicalRoomSummary workspaceId={account.workspaceId} audience="principal"/><CounsellingLeadershipTrends workspaceId={account.workspaceId} audience="principal"/><TransportIncidentAlerts workspaceId={account.workspaceId} audience="principal"/><TransportIncidentInbox workspaceId={account.workspaceId} audience="principal"/><ApprovalsInbox workspaceId={account.workspaceId} view="principal"/><StorePurchases workspaceId={account.workspaceId} view="principal"/></>}
  {principal&&<AdmissionsConversion key={account.workspaceId} workspaceId={account.workspaceId} audience="principal"/>}
  {office&&<OfficeVisitorLog key={'visitors-'+account.workspaceId} workspaceId={account.workspaceId}/>}
  {office&&<div className="dept-columns">
    <FrontOfficeAuthorisedPickup key={'pickup-'+account.workspaceId} workspaceId={account.workspaceId}/>
    <PeriodSubstitutions workspaceId={account.workspaceId}/>
  </div>}
  {office&&<FrontOfficeMailRegister key={'mail-'+account.workspaceId} workspaceId={account.workspaceId}/>}
  {(office||principal)&&<FamilyNoticeApprovalPanel workspaceId={account.workspaceId} view={office?'office':'principal'}/>}
  {admissions&&<><AdmissionsBoard workspaceId={account.workspaceId}/>
    <StudentMasterRegister key={account.workspaceId} workspaceId={account.workspaceId} campuses={account.campuses}/></>}
  {finance&&<><FinanceLedger workspaceId={account.workspaceId}/><StorePurchases workspaceId={account.workspaceId} view="finance"/></>}
  {library&&<LibraryCirculation workspaceId={account.workspaceId}/>}
  {labs&&<ScienceLabs key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {arts&&<div className="app-data-stack" key={account.workspaceId}>
   <PerformingArtsRehearsals workspaceId={account.workspaceId}/>
   <PerformingArtsPerformances workspaceId={account.workspaceId}/>
   <div className="dept-grid"><PerformingArtsEnsembles workspaceId={account.workspaceId}/>
   <DepartmentAssets workspaceId={account.workspaceId}/></div>
  </div>}
  {sports&&<div className="app-data-stack" key={account.workspaceId}>
   <SportsBoard workspaceId={account.workspaceId}/>
   <SportsBookings workspaceId={account.workspaceId}/>
   <SportsFitness workspaceId={account.workspaceId}/>
   <div className="dept-grid"><SportsAwards workspaceId={account.workspaceId}/>
   <HousePointsPanel workspaceId={account.workspaceId} view="ledger"/></div>
   <DepartmentAssets workspaceId={account.workspaceId} department="sports"/>
  </div>}
  {transport&&<TransportRegister key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {account.member.role===hrRole&&<><HrRegister key={account.workspaceId} workspaceId={account.workspaceId}/>
    <div className="dept-grid"><HrRecruitmentAndOnboarding key={account.workspaceId+'-recruitment'} workspaceId={account.workspaceId}/></div>
    <StaffLeave key={account.workspaceId+'-hr'} workspaceId={account.workspaceId} view="hr_history"/>
    <HrPayroll key={account.workspaceId+'-payroll'} workspaceId={account.workspaceId}/></>}
  {principal&&<StaffLeave key={account.workspaceId+'-review'} workspaceId={account.workspaceId} view="principal"/>}
  {(principal||account.member.role===hrRole)&&<StaffAttendance key={account.workspaceId+account.member.role}
    workspaceId={account.workspaceId} view={principal?'principal':'hr'}/>}
  {facilities&&<div className="app-data-stack" key={account.workspaceId}>
    <FacilitiesOrders workspaceId={account.workspaceId} view="facilities"/>
    <FacilitiesSafetyAudits workspaceId={account.workspaceId}/>
    <SportsBookings workspaceId={account.workspaceId} facilities/>
    <FacilitiesStores workspaceId={account.workspaceId}/><FacilitiesAssets workspaceId={account.workspaceId}/><StorePurchases workspaceId={account.workspaceId} view="facilities"/>
  </div>}
  {reports&&<StaffReportCards workspaceId={account.workspaceId} view={reports}/>}
  {certificates&&<StaffCertificates workspaceId={account.workspaceId} view={certificates}/>}
  {ownPanels&&<header className="dept-band"><h2>Around school</h2></header>}
  <DepartmentNoticeInbox key={'notices-'+account.workspaceId} workspaceId={account.workspaceId}/>
  <SchoolCalendar key={'calendar-'+account.workspaceId} workspaceId={account.workspaceId}/>
  <header className="dept-band"><h2>Your leave, pay and tasks</h2></header>
  <StaffLeave key={account.workspaceId+'-leave'} workspaceId={account.workspaceId}/>
  <StaffPayslips key={account.workspaceId+'-payslips'} workspaceId={account.workspaceId}/>
  <div className="staff-overview-columns">
   <AppSection id="assigned-work" className="staff-tasks" title="Your assigned work"
    description={account.tasks.length ? `${account.tasks.filter(t=>t.status!=='Completed').length} open of ${account.tasks.length}` : undefined}>
    {account.tasks.length ? account.tasks.map(task => <article key={task.id}>
     <div><h3>{task.title}</h3>{task.description && <p>{task.description}</p>}{task.dueDate&&<small>Due {readableNote(task.dueDate)}</small>}</div>
     <span data-task-status={task.status}>{task.status}</span>
    </article>) : <AppEmpty compact title="No tasks assigned yet">Work from your school will appear here.</AppEmpty>}
   </AppSection>
   <aside id="school-directory" aria-label="School directory"><SchoolDirectory school={account.slug}/></aside>
  </div>
 </StaffWorkspaceFrame></TenantGate>;
}
