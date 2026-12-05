import 'server-only';
import {createClient} from '@supabase/supabase-js';
import {InvitationConfigurationError} from '@/features/people/lib/invitations';
export function adminSupabase(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!url)throw new InvitationConfigurationError('INVITATION_PROJECT_URL_MISSING','Set NEXT_PUBLIC_SUPABASE_URL in Vercel Production, then redeploy.');
 if(!key)throw new InvitationConfigurationError('INVITATION_SERVER_KEY_MISSING','Set SUPABASE_SERVICE_ROLE_KEY in Vercel Production, then redeploy. Use the private service_role key from this Supabase project.');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
