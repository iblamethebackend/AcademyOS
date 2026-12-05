import {cache} from 'react';
import {redirect} from 'next/navigation';
import {serverSupabase} from '@/server/supabase/server';
import {directorOverview} from '@/server/tenancy/staff';
import {selectedStaffWorkspace} from '@/server/auth/account-access';
import {liveSupabase} from '@/shared/lib/supabase/config';

export const directorWorkspace = cache(async ()=>{
  if (!liveSupabase) redirect('/login');
  const client = await serverSupabase();
  const {data:{user}} = await client.auth.getUser();
  if (!user) redirect('/login?next=/director');
  const {workspaceId} = await selectedStaffWorkspace();
  const overview = await directorOverview(user.id,workspaceId,user.email);
  if (!overview) redirect('/staff');
  return overview;
});
