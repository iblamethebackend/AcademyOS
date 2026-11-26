import {redirect} from 'next/navigation';
import {StaffWorkspaceFrame} from '@/components/staff-workspace-frame';
import {PeriodSubstitutions} from '@/components/period-substitutions';
import {DirectorMarks} from '@/components/director-marks';
import {DirectorToday} from '@/components/director-today';
import {DirectorFamilyNotices} from '@/components/director-family-notices';
import {AdmissionsOverview} from '@/components/admissions-board';
import {DirectorFeeOverview} from '@/components/fee-ledger';
import {CertificateOverview} from '@/components/certificate-requests';
import {ReportOverview} from '@/components/report-cards';
import {ApprovalsInbox} from '@/components/approvals-inbox';
import {DashIcon as Icon} from '@/components/dashboard-icons';
import {serverSupabase} from '@/lib/supabase/server';
import {directorOverview} from '@/lib/supabase/staff';
import {selectedStaffWorkspace} from '@/lib/supabase/account-access';
import {liveSupabase} from '@/lib/supabase/config';
import '../staff/staff.css';
import './director.css';

export const metadata={title:'Director workspace · AcademyOS'};

export default async function DirectorPage(){
 if(!liveSupabase)redirect('/login');
 const client=await serverSupabase();
 const {data:{user}}=await client.auth.getUser();
 if(!user)redirect('/login?next=/director');
 const {workspaceId}=await selectedStaffWorkspace();
 const overview=await directorOverview(user.id,workspaceId,user.email);
 if(!overview)redirect('/staff');
 const {school,year,name,teachers}=overview;
 return <StaffWorkspaceFrame workspaceId={overview.workspaceId} school={school} session={year} name={name} role="Director" overviewLabel="Today" anchors={[
  {id:'classes-today',label:'Classes today',href:'#director-live',icon:'calendar'},
  {id:'attendance-today',label:'Attendance by campus',href:'#director-attendance',icon:'check'},
  {id:'teacher-activity',label:'Teacher activity',href:'#director-teacher-activity',icon:'chart'},
  {id:'approvals',label:'Approvals inbox',href:'#approvals-inbox',icon:'check'},
  {id:'work',label:'Teachers & assigned work',href:'#director-work',icon:'people'},
  {id:'substitutions',label:'Substitutions',href:'#period-substitutions',icon:'calendar'},
  {id:'marks',label:'Marks windows',href:'#marks-windows',icon:'chart'},
  {id:'family-notices',label:'Family notices',href:'#director-family-notices',icon:'mail'},
  {id:'admissions',label:'Admissions pipeline',href:'#director-admissions',icon:'addperson'},
  {id:'fee-collection',label:'Fee collection',href:'#director-fees',icon:'coins'},
  {id:'certificates',label:'Certificates',href:'#director-certificates',icon:'file'},
  {id:'report-cards',label:'Report cards',href:'#director-report-cards',icon:'chart'},
 ]}>
   <DirectorToday workspaceId={overview.workspaceId}/>
   <ApprovalsInbox workspaceId={overview.workspaceId} view="director"/>
   <AdmissionsOverview workspaceId={overview.workspaceId}/>
   <DirectorFeeOverview workspaceId={overview.workspaceId}/>
   <CertificateOverview workspaceId={overview.workspaceId}/>
   <ReportOverview workspaceId={overview.workspaceId}/>
   <section className="staff-card" id="director-work"><h2>Teachers and assigned work</h2>
    {!teachers.length&&<p>Teachers appear here once they accept their school invitation.</p>}
    {teachers.map(teacher=><details key={teacher.id} className="director-teacher">
     <summary>
      <Icon name="chevron" size={16}/>
      <span className="director-teacher-identity"><strong>{teacher.name}</strong><small>{teacher.department||'No department assigned'} · {teacher.campuses.join(', ')||'No campus assigned'}</small></span>
      <span className="director-task-count">{teacher.tasks.length} {teacher.tasks.length===1?'task':'tasks'}</span>
     </summary>
     {teacher.tasks.length?<ul>{teacher.tasks.map(task=><li key={task.id}><strong>{task.title}</strong><small>{task.status} · Due {task.dueDate}</small>{task.description&&<p>{task.description}</p>}</li>)}</ul>:<p>No work assigned.</p>}
    </details>)}
   </section>
   <PeriodSubstitutions workspaceId={overview.workspaceId} readonly/>
   <DirectorMarks workspaceId={overview.workspaceId}/>
   <DirectorFamilyNotices workspaceId={overview.workspaceId}/>
 </StaffWorkspaceFrame>;
}
