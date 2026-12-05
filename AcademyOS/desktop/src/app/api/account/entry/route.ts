import type {NextRequest} from 'next/server';
import {auth as clerkAuth} from '@clerk/nextjs/server';
import {clerkAccountMode,clerkAccountConfigured} from '@/features/account/server/clerk-account';
import {createHmac} from 'node:crypto';
import {adminSupabase} from '@/server/supabase/admin';
import {serverSupabase} from '@/server/supabase/server';
import {googleAuthEnabled,liveSupabase,supabaseConfig} from '@/shared/lib/supabase/config';
import {accountSignupsEnabled} from '@/features/account/lib/signup-availability';
import {clearPendingSignup,readPendingSignup,setPendingSignup} from '@/features/account/server/pending-signup';
import {clearInviteCode,permitsInvitedSignup,publicOrInvitedSignup} from '@/features/people/server/invite-codes';
import {signupSource} from '@/features/account/server/signup-source';
import {signupMailAvailable,signupVerificationLimit} from '@/features/account/server/signup-verification';
import {clearClerkWorkspaceCookies,revokeClerkWorkspaceSession} from '@/server/auth/clerk-session';
import {academicReply} from '@/server/http/reply';


async function providerAllowsSignup(){
 const {url,key}=supabaseConfig();
 const response=await fetch(new URL('/auth/v1/settings',url),{headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(5000)});
 return response.ok&&(await response.json()).disable_signup===false;
}

type AccountAuth=Awaited<ReturnType<typeof serverSupabase>>['auth'];

async function sendSignupEmail(auth:AccountAuth,email:string,origin:string,stamp:string){
 try{
  const {error}=await auth.resend({type:'signup',email,options:{emailRedirectTo:new URL('/auth/callback',origin).href}});
  if(error){
   await signupVerificationLimit('failed',email,{stamp});
   return error.status===429?'rate-limited':'mail-failed';
  }
  await signupVerificationLimit('sent',email,{stamp});
  return 'sent';
 }catch{
  await signupVerificationLimit('failed',email,{stamp}).catch(()=>{});
  return 'mail-failed';
 }
}

function verificationLimitReply(limit:Awaited<ReturnType<typeof signupVerificationLimit>>){
 if(limit.status==='expired')return academicReply({code:'expired',error:'That code has expired. Request a new one.'},400);
 if(limit.status==='locked')return academicReply({code:'locked',resendAt:limit.retryAt,error:'Too many attempts. Request a new code.'},429);
 if(limit.status==='sending')return academicReply({code:'sending',error:'We’re still sending the email. Try again in a moment.'},429);
 return academicReply({code:'cooldown',resendAt:limit.retryAt,error:'Please wait before requesting another code.'},429);
}

export async function POST(request:NextRequest){
 const origin=request.headers.get('origin');
 const host=request.headers.get('host');
 if(!host||origin!==request.nextUrl.protocol+'//'+host)return academicReply({error:'Invalid request origin.'},403);
 let body;
 try{body=await request.json()}catch{return academicReply({error:'Invalid account request.'},400)}
 if(!body||typeof body!=='object')return academicReply({error:'Invalid account request.'},400);
 const {action}=body;
 const clerkMode=clerkAccountMode();
 if(clerkMode&&action!=='sign-out')return academicReply({error:'Use Clerk to sign in or create an account.'},410);
 if(!liveSupabase)return academicReply({error:'Account access requires a connected Supabase project.'},503);
 try{
  const client=await serverSupabase();
  const {auth}=client;
  if(action==='prepare-google'){
   if(!googleAuthEnabled)return academicReply({error:'Google sign-in is unavailable. Continue with email.'},503);
   if(body.signup===true&&!await publicOrInvitedSignup(accountSignupsEnabled))return academicReply({error:'Public signups are paused. Use a valid school invite.'},403);
   return academicReply({ok:true});
  }
  if(action==='sign-out'){
   if(clerkMode==='connected'){
    if(!clerkAccountConfigured())return academicReply({error:'Sign-out is temporarily unavailable.'},503);
    await revokeClerkWorkspaceSession((await clerkAuth()).sessionId);
    await clearClerkWorkspaceCookies();
   }
   await clearPendingSignup();
   await clearInviteCode();
   const {error}=await auth.signOut({scope:'local'});
   if(error&&error.name!=='AuthSessionMissingError')return academicReply({error:'Sign-out failed. Try again.'},503);
   return academicReply({destination:'/login'});
  }
  if(action==='cancel-verification'){
   await clearPendingSignup();
   return academicReply({ok:true});
  }
  if(action==='verification-status'){
   const email=typeof body.email==='string'?body.email.toLowerCase():'';
   if(!email||email.length>254)return academicReply({verified:false});
   const {data:{user}}=await auth.getUser();
   return user?.email_confirmed_at&&user.email?.toLowerCase()===email
    ?academicReply({verified:true,destination:'/dashboard'})
    :academicReply({verified:false});
  }
  if(action==='resend-code'){
   const email=(await readPendingSignup())?.email;
   if(!email)return academicReply({code:'session-ended',error:'This signup session ended. Sign in or start again.'},401);
   if(!signupMailAvailable(origin))return academicReply({error:'Local signup email requires a local Supabase project with Mailpit.'},503);
   const source=signupSource(request.headers,origin);
   if(!source)return academicReply({error:'Verification email is temporarily unavailable.'},503);
   const limit=await signupVerificationLimit('send',email,{source});
   if(limit.status!=='allowed'||!limit.stamp)return verificationLimitReply(limit);
   const delivery=await sendSignupEmail(auth,email,origin,limit.stamp);
   if(delivery==='sent')return academicReply({sent:true,resendAt:limit.retryAt});
   return academicReply({code:delivery,resendAt:limit.retryAt,error:delivery==='rate-limited'?
    'Please wait before requesting another code.':'We couldn’t send the email. Try resending the code.'},delivery==='rate-limited'?429:503);
  }
  if(action==='verify-code'){
   const signup=await readPendingSignup();
   const email=signup?.email;
   if(!email)return academicReply({code:'session-ended',error:'This signup session ended. Sign in or start again.'},401);
   const token=typeof body.code==='string'?body.code.trim():'';
   if(!/^[0-9]{6}$/.test(token))return academicReply({error:'Enter the six-digit code from your email.'},400);
   const limit=await signupVerificationLimit('attempt',email);
   if(limit.status!=='allowed')return verificationLimitReply(limit);
   const {data,error}=await auth.verifyOtp({email,token,type:'signup'});
   if(error){
    if(error.code==='otp_expired'||error.code==='validation_failed'){
     if(limit.lastTry)return verificationLimitReply({...limit,status:'locked'});
     return academicReply({code:'wrong-code',error:'That code isn’t right. Try again.'},400);
    }
    await signupVerificationLimit('refund',email,{stamp:limit.stamp});
    if(error.status===429)return academicReply({code:'try-later',error:'Please wait a moment and try again.'},429);
    return academicReply({error:'Could not verify your code. Try again in a moment.'},503);
   }
   if(!data.session||!data.user?.email_confirmed_at)return academicReply({error:'Could not finish verification. Try signing in again.'},503);
   await clearPendingSignup();
   return academicReply({destination:'/dashboard'});
  }
  if(action!=='sign-in'&&action!=='sign-up')return academicReply({error:'Invalid account request.'},400);
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const password=typeof body.password==='string'?body.password:'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!password||password.length>1024)return academicReply({error:'Enter a valid email address and password.'},400);
  if(action==='sign-up'){
   const invited=await permitsInvitedSignup();
   if(!accountSignupsEnabled&&!invited)return academicReply({error:'New account signups are temporarily paused.'},403);
   if(password.length<8||Buffer.byteLength(password)>72||!/[a-z]/i.test(password)||!/[0-9]/.test(password))return academicReply({error:'Use at least 8 characters, including a letter and a number. Use at most 72 bytes.'},400);
   if(!signupMailAvailable(origin))return academicReply({error:'Local signup email requires a local Supabase project with Mailpit.'},503);
   if(!invited&&!await providerAllowsSignup())return academicReply({error:'New account signups are temporarily paused.'},403);
   const {data:{user}}=await auth.getUser();
   if(user)return academicReply({error:'Sign out of your current account before creating another.'},409);
   const source=signupSource(request.headers,origin);
   if(!source)return academicReply({error:'Account creation is temporarily unavailable.'},503);
   const admin=adminSupabase();
   const key=process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
   const bucket=createHmac('sha256',key).update('academyos:signup:'+source).digest('hex');
   const limit=await admin.rpc('academyos_allow_account_signup',{p_bucket:bucket});
   if(limit.error)return academicReply({error:'Account creation is temporarily unavailable.'},503);
   if(limit.data!==true)return academicReply({error:'Too many account creation attempts. Try again later.'},429);
   const deliveryLimit=await signupVerificationLimit('send',email,{source});
   if(deliveryLimit.status!=='allowed'||!deliveryLimit.stamp)return verificationLimitReply(deliveryLimit);
   const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:false});
   if(error?.code!=='email_exists'&&error?.code!=='user_already_exists'&&(error||!data.user)){
    await signupVerificationLimit('failed',email,{stamp:deliveryLimit.stamp});
    return academicReply({error:'Could not create this account. Please try again.'},400);
   }
   await setPendingSignup(email);
   const delivery=await sendSignupEmail(auth,email,origin,deliveryLimit.stamp);
   return academicReply({verification:{email,resendAt:deliveryLimit.retryAt,sent:delivery==='sent'}},201);
  }
  const {error}=await auth.signInWithPassword({email,password});
  // Supabase checks the password before returning email_not_confirmed.
  if(error?.code==='email_not_confirmed'){
   const {data:{user}}=await auth.getUser();
   if(user){
    const signOut=await auth.signOut({scope:'local'});
    if(signOut.error)return academicReply({error:'Sign out before continuing with another account.'},409);
   }
   await setPendingSignup(email);
   return academicReply({destination:'/signup'});
  }
  if(error){
   if(process.env.NODE_ENV!=='production')console.warn('[account:sign-in]',{name:error.name,status:error.status,code:error.code});
   if(error.name==='AuthRetryableFetchError'||!error.status||error.status>=500){
    return academicReply({error:'The sign-in service is temporarily unavailable. Please try again in a moment.'},503);
   }
   return academicReply({error:error.status===429?'Too many attempts. Try again in a moment.':'Unable to sign in. Check your email and password.'},error.status===429?429:401);
  }
  await clearPendingSignup();
  return academicReply({destination:'/dashboard'});
 }catch{return academicReply({error:'Account access is temporarily unavailable. Please try again.'},503)}
}
