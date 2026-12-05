import 'server-only';
import {createHash,createHmac,randomInt} from 'node:crypto';
import {signupSource} from '@/features/account/server/signup-source';
import {cookies} from 'next/headers';
import {inviteCodeValid,invitationTokenValid} from '@/features/people/lib/invite-code-format';
import {invitationIdValid} from '@/features/people/lib/invitations';
import {adminSupabase} from '@/server/supabase/admin';

const cookieName='academyos-invite-code';

export function hashInviteCode(code:string) {
 return createHash('sha256').update('academyos:invite:'+code).digest('hex');
}

export function newInviteCode() {
 return Array.from({length:4},()=>String(randomInt(1_000_000)).padStart(6,'0')).join('');
}

export async function pendingInviteCode() {
 const value=(await cookies()).get(cookieName)?.value;
 return invitationTokenValid(value)?value:undefined;
}

export async function rememberInviteCode(code:string) {
 (await cookies()).set(cookieName,code,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:3600});
}

export async function clearInviteCode() {
 (await cookies()).delete(cookieName);
}

export async function allowInviteLookup(headers:Headers,origin:string) {
 const source=signupSource(headers,origin);
 if(!source)return false;
 const bucket=createHmac('sha256',process.env.SUPABASE_SERVICE_ROLE_KEY!.trim()).update('academyos:invite-admission:'+source).digest('hex');
 const {data,error}=await adminSupabase().rpc('academyos_invite_gate',{p_bucket:bucket});
 if(error)throw error;
 return data===true;
}

export async function publicOrInvitedSignup(publicSignupsEnabled:boolean) {
 return publicSignupsEnabled||await permitsInvitedSignup();
}

export async function permitsInvitedSignup(token?:string) {
 const code=token??await pendingInviteCode();
 if(!invitationTokenValid(code))return false;
 const {data,error}=await adminSupabase().rpc('academyos_invite_admission',{
  p_hash:inviteCodeValid(code)?hashInviteCode(code):null,p_legacy:invitationIdValid(code)?code:null,
 });
 if(error)throw error;
 return data===true;
}
