import {redirect} from 'next/navigation';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {accountAccess} from '@/server/auth/account-access';
import {ownerWorkspaceSnapshot} from '@/features/school-setup/server/owner-workspace';
import type {CloudWorkspace} from '@/features/school-setup/lib/cloud-workspace';
import {DemoSessionGate} from '@/features/account/components/demo-session-gate';
import {SetupProvider} from '@/features/school-setup/components/setup-context';
import {WorkspaceShell} from '@/features/school-setup/components/workspace-shell';
import {ChangeFeedProvider} from '@/shared/hooks/change-feed-provider';
import {TenantGate} from '@/features/admin/components/tenant-gate';
import './workspace.css';
import './workspace-theme.css';
export const metadata={title:'School workspace · AcademyOS',description:'Your school community, setup and everyday essentials in one place.'};
export default async function Layout({children}:{children:React.ReactNode}){
 let ownerAccount:{email:string;emailConfirmed:boolean;photoUrl?:string}|undefined,workspaceId:string|undefined,initialWorkspace:CloudWorkspace|null=null;
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user)redirect('/login?next=/workspace');
  const access=await accountAccess(client,user.id,undefined,user.email);
  if(!access)redirect('/dashboard');
  if(access.kind!=='owner')redirect(access.destination);
  workspaceId=access.workspaceId;
  initialWorkspace=await ownerWorkspaceSnapshot(user.id,user.email,access.workspaceId).catch(()=>null);
  const photo=user.user_metadata.avatar_url??user.user_metadata.picture;
  ownerAccount={email:user.email||'',emailConfirmed:!!user.email_confirmed_at,
   photoUrl:typeof photo==='string'&&photo.startsWith('https://')?photo:undefined};
 }
 return <TenantGate workspaceId={workspaceId} audience="owner"><DemoSessionGate><ChangeFeedProvider workspaceId={workspaceId} refreshOn={[]}><SetupProvider initialWorkspace={initialWorkspace}><WorkspaceShell ownerAccount={ownerAccount}>{children}</WorkspaceShell></SetupProvider></ChangeFeedProvider></DemoSessionGate></TenantGate>}
