import {TenantGate} from '@/features/admin/components/tenant-gate';
import {redirect} from 'next/navigation';
import {serverSupabase} from '@/lib/supabase/server';
import {selectedStaffWorkspace} from '@/lib/supabase/account-access';
import {staffAccount} from '@/lib/supabase/staff';
import {staffDestination} from '@/lib/account-routing';
import {CustomDepartmentWorkspace} from '@/components/custom-department-workspace';
import {StaffWorkspaceFrame} from '@/components/staff-workspace-frame';
import '../staff.css';

export const metadata={title:'Department tools · AcademyOS',robots:{index:false,follow:false}};

export default async function Page(){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(!user?.email_confirmed_at)redirect('/login');
  const {workspaceId,role}=await selectedStaffWorkspace();
  const account=await staffAccount(user.id,undefined,workspaceId,{email:user.email,preferredRole:role});
  if(!account)redirect('/dashboard');
  const back=staffDestination(account.member.role);
  if(!account.hasCustomDepartment||back==='/staff')redirect(back);
  return <TenantGate workspaceId={account.workspaceId} audience="staff"><StaffWorkspaceFrame workspaceId={account.workspaceId} school={account.school} session={account.academicYear}
    name={account.member.name} role={account.member.role} anchors={[]} overviewLabel="Department tools">
    <a className="button" href={back}>Back to my dashboard</a>
    <CustomDepartmentWorkspace workspaceId={account.workspaceId}/>
  </StaffWorkspaceFrame></TenantGate>;
}
