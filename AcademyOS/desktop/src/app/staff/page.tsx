import {redirect} from 'next/navigation';
import {serverSupabase} from '@/lib/supabase/server';
import {staffAccount} from '@/lib/supabase/staff';
import {accountAccess,selectedStaffWorkspace} from '@/lib/supabase/account-access';
import {SchoolDirectory} from '@/components/school-directory';
import {WorkspaceSummary} from '@/components/role-dashboard/workspace-summary';
import {Brand} from '@/components/brand';
import {DemoSignOut} from '@/components/demo-session-gate';
import {StaffWorkspaceFrame} from '@/components/staff-workspace-frame';
import {PeriodSubstitutions} from '@/components/period-substitutions';
import {AdmissionsBoard} from '@/components/admissions-board';
import {FinanceLedger} from '@/components/fee-ledger';
import {StaffCertificates} from '@/components/certificate-requests';
import {StaffReportCards} from '@/components/report-cards';
import {ApprovalsInbox} from '@/components/approvals-inbox';
import {LibraryCirculation} from '@/components/library-circulation';
import {ScienceLabs} from '@/components/science-labs';
import {PerformingArtsAssets} from '@/components/performing-arts-assets';
import {PerformingArtsRehearsals} from '@/components/performing-arts-rehearsals';
import {PerformingArtsEnsembles} from '@/components/performing-arts-ensembles';
import {PerformingArtsPerformances} from '@/components/performing-arts-performances';
import {performingArtsRole} from '@/lib/performing-arts';
import {TransportRegister} from '@/components/transport-register';
import {TransportIncidentAlerts,TransportIncidentInbox} from '@/components/transport-incidents';
import {transportRole} from '@/lib/transport';
import './staff.css';
export const metadata={title:'Your school dashboard · AcademyOS'};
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
 const transport=account.member.role===transportRole;
 const principal=account.member.role==='Principal';
 const reports=account.member.role==='Examinations'?'exams':account.member.role==='Principal'?'principal':null;
 const certificates=office?'office':finance?'finance':library?'library':account.member.role==='Principal'?'principal':null;
 return <StaffWorkspaceFrame workspaceId={account.workspaceId} school={account.school} session={account.academicYear} name={account.member.name} role={account.member.role} anchors={[
  ...(principal?[{id:'approvals',label:'Approvals inbox',href:'#approvals-inbox',icon:'check'},
    {id:'transport-incidents',label:'Transport incidents',href:'#transport-incident-inbox',icon:'shield'}]:[]),
  ...(finance?[{id:'fees',label:'Fee ledger',href:'#staff-fees',icon:'coins'}]:[]),
  ...(library?[{id:'library',label:'Library circulation',href:'#library-circulation',icon:'book'}]:[]),
  ...(labs?[{id:'science-labs',label:'Science labs',href:'#science-labs',icon:'flask'}]:[]),
  ...(arts?[{id:'performing-arts',label:'Performing Arts assets',href:'#performing-arts-assets',icon:'palette'},
    {id:'performing-arts-rehearsals',label:'Rehearsal schedule',href:'#performing-arts-rehearsals',icon:'calendar'},
    {id:'performing-arts-ensembles',label:'Ensembles',href:'#performing-arts-ensembles',icon:'people'},
    {id:'performing-arts-performances',label:'Performances',href:'#performing-arts-performances',icon:'calendar'}]:[]),
  ...(transport?[{id:'transport',label:'Transport registers',href:'#transport-register',icon:'building'}]:[]),
  ...(certificates?[{id:'certificates',label:'Certificates',href:'#staff-certificates',icon:'file'}]:[]),
  ...(reports?[{id:'report-cards',label:reports==='exams'?'Report cards':'Campus report cards',href:'#staff-report-cards',icon:'chart'}]:[]),
  ...(admissions?[{id:'admissions',label:'Admissions',href:'#staff-admissions',icon:'addperson'}]:[]),
  ...(office?[{id:'substitutions',label:'Substitutions',href:'#period-substitutions',icon:'calendar'}]:[]),
  {id:'work',label:'Assigned work',href:'#assigned-work',icon:'file'},
  {id:'directory',label:'School directory',href:'#school-directory',icon:'people'},
 ]}><WorkspaceSummary context={account.school+' · '+account.academicYear} title="Staff overview" description={account.member.role+' · '+account.department} action={<a className="button" href="#assigned-work">View assigned work</a>} stats={[
 {label:'Assigned campuses',value:account.campuses.length,note:account.campuses.map(c=>c.name).join(', ')||'No campus assigned'},
 {label:'Assigned classes',value:account.classes.length,note:account.department},
 {label:'Open tasks',value:account.tasks.filter(t=>t.status!=='Completed').length,note:'Work awaiting completion'},
 ]}/>
  {principal&&<><TransportIncidentAlerts workspaceId={account.workspaceId} audience="principal"/><TransportIncidentInbox workspaceId={account.workspaceId} audience="principal"/><ApprovalsInbox workspaceId={account.workspaceId} view="principal"/></>}
  {admissions&&<AdmissionsBoard workspaceId={account.workspaceId}/>}
  {finance&&<FinanceLedger workspaceId={account.workspaceId}/>}
  {library&&<LibraryCirculation workspaceId={account.workspaceId}/>}
  {labs&&<ScienceLabs key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {arts&&<div className="app-data-stack" key={account.workspaceId}>
   <PerformingArtsAssets workspaceId={account.workspaceId}/>
   <PerformingArtsRehearsals workspaceId={account.workspaceId}/>
   <PerformingArtsEnsembles workspaceId={account.workspaceId}/>
   <PerformingArtsPerformances workspaceId={account.workspaceId}/>
  </div>}
  {transport&&<TransportRegister key={account.workspaceId} workspaceId={account.workspaceId}/>}
  {certificates&&<StaffCertificates workspaceId={account.workspaceId} view={certificates}/>}
  {reports&&<StaffReportCards workspaceId={account.workspaceId} view={reports}/>}
  {office&&<PeriodSubstitutions workspaceId={account.workspaceId}/>}
  <div className="staff-overview-columns">
   <section className="staff-card staff-tasks" id="assigned-work">
    <h2>Your assigned work</h2>
    {account.tasks.length ? account.tasks.map(task => <article key={task.id}>
     <div><h3>{task.title}</h3>{task.description && <p>{task.description}</p>}<small>Due {task.dueDate}</small></div>
     <span data-task-status={task.status}>{task.status}</span>
    </article>) : <p>No tasks assigned yet. Work from your school will appear here.</p>}
   </section>
   <aside id="school-directory" aria-label="School directory"><SchoolDirectory school={account.slug}/></aside>
  </div>
 </StaffWorkspaceFrame>;
}
