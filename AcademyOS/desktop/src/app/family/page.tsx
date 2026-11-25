import {redirect} from 'next/navigation';
import {Brand} from '@/components/brand';
import {DemoSignOut} from '@/components/demo-session-gate';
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
  return <div className="family-shell">
    <a className="skip-link" href="#family-main">Skip to school day</a>
    <header className="family-top"><Brand href="/family" compact/><DemoSignOut/></header>
    <main id="family-main" className="family-main"><FamilyPortal/></main>
  </div>;
}
