import {redirect} from 'next/navigation';
import {Brand} from '@/shared/ui/brand';
import {FamilyPortal} from '@/features/family-portal/components/family-portal';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {FamilyTenantGate} from '@/features/admin/components/tenant-gate';
import '../workspace/workspace.css';
import '../workspace/workspace-theme.css';
import '@/features/family-portal/components/family-portal.css';

export const metadata = {title:'Family portal · AcademyOS',robots:{index:false,follow:false}};

export default async function Page() {
  if (!liveSupabase) return <main className="family-main">
    <Brand href="/" compact/><h1>Family portal</h1><p>Open your school’s connected site to use the family portal.</p>
  </main>;
  const {data:{user}} = await (await serverSupabase()).auth.getUser();
  if (!user?.email_confirmed_at || !familyEmail(user.email)) redirect('/login?next=/family');
  const profile = user.user_metadata as {full_name?:unknown;name?:unknown} | undefined;
  const name = [profile?.full_name,profile?.name].find((value):value is string=>typeof value==='string'&&!!value.trim()) ?? '';
  // Platform lifecycle: the portal locks only when every linked school is suspended.
  const links = await readFamilyLinks(user).catch(() => []);
  const schools = links.filter(item => item.link.accepted_at).map(item => item.link.workspace_id);
  return <FamilyTenantGate workspaceIds={schools}><FamilyPortal account={{name,email:user.email ?? ''}}/></FamilyTenantGate>;
}
