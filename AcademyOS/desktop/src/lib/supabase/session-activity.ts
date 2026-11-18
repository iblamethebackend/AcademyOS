import 'server-only';
import type {SupabaseClient,User} from '@supabase/supabase-js';
import {adminSupabase} from './admin';
export async function checkSessionActivity(client:SupabaseClient,user:User,touch=false):Promise<{active:boolean;expiresAt?:string}>{
 const {data,error}=await client.auth.getClaims();
 const claims=data?.claims,session=claims?.session_id;
 if(error||claims?.sub!==user.id||typeof session!=='string'||!/^[a-f0-9-]{36}$/i.test(session))return {active:false};
 const result=await adminSupabase().rpc('academyos_check_session_activity',{p_session:session,p_user:user.id,p_touch:touch});
 if(result.error)throw new Error('Session activity service unavailable.');
 return result.data;
}
