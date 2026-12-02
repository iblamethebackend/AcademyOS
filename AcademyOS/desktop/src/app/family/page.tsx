import {redirect} from 'next/navigation';
import {Brand} from '@/components/brand';
import {FamilyPortal} from '@/components/family-portal';
import {familyEmail} from '@/lib/family-portals';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import '../workspace/workspace.css';
import '../workspace/workspace-theme.css';
import '@/components/family-portal.css';

export const metadata = {title:'Family portal · AcademyOS',robots:{index:false,follow:false}};

export default async function Page() {
  if (!liveSupabase) return <main className="family-main">
    <Brand href="/" compact/><h1>Family portal</h1><p>Open your school’s connected site to use the family portal.</p>
  </main>;
  const {data:{user}} = await (await serverSupabase()).auth.getUser();
  if (!user?.email_confirmed_at || !familyEmail(user.email)) redirect('/login?next=/family');
  const profile = user.user_metadata as {full_name?:unknown;name?:unknown} | undefined;
  const name = [profile?.full_name,profile?.name].find((value):value is string=>typeof value==='string'&&!!value.trim()) ?? '';
  return <FamilyPortal account={{name,email:user.email ?? ''}}/>;
}
