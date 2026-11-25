import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';
import {DemoSessionGate} from '@/components/demo-session-gate';
import {SetupProvider} from '@/components/setup-context';
import {WorkspaceShell} from '@/components/workspace-shell';
import './workspace.css';
import './workspace-theme.css';
export const metadata={title:'School workspace · AcademyOS',description:'Your school community, setup and everyday essentials in one place.'};
export default async function Layout({children}:{children:React.ReactNode}){
 let ownerAccount:{email:string;emailConfirmed:boolean;photoUrl?:string}|undefined;
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user)redirect('/login?next=/workspace');
  const access=await accountAccess(client,user.id,undefined,user.email);
  if(!access)redirect('/dashboard');
  if(access.kind!=='owner')redirect(access.destination);
  const photo=user.user_metadata.avatar_url??user.user_metadata.picture;
  ownerAccount={email:user.email||'',emailConfirmed:!!user.email_confirmed_at,
   photoUrl:typeof photo==='string'&&photo.startsWith('https://')?photo:undefined};
 }
 return <DemoSessionGate><SetupProvider><WorkspaceShell ownerAccount={ownerAccount}>{children}</WorkspaceShell></SetupProvider></DemoSessionGate>}
