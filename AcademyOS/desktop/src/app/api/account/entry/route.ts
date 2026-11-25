import {NextResponse,type NextRequest} from 'next/server';
import {auth as clerkAuth} from '@clerk/nextjs/server';
import {cookies} from 'next/headers';
import {clerkAccountMode,clerkAccountConfigured} from '@/lib/clerk-account';
import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {adminSupabase} from '@/lib/supabase/admin';
import {serverSupabase} from '@/lib/supabase/server';
import {googleAuthEnabled,liveSupabase,supabaseConfig} from '@/lib/supabase/config';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {clearPendingSignup,readPendingSignup,setGoogleSignupRole,setPendingSignup} from '@/lib/supabase/pending-signup';
import {rememberSignupRole} from '@/lib/supabase/account-onboarding';
import {signupRole} from '@/lib/account-routing';
import {accountAccess,selectAccountWorkspace} from '@/lib/supabase/account-access';
import {signupMailAvailable,signupVerificationLimit} from '@/lib/supabase/signup-verification';
import {clerkWorkspaceCookie,revokeClerkWorkspaceSession} from '@/lib/supabase/clerk-session';

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

async function providerAllowsSignup(){
 const {url,key}=supabaseConfig();
 const response=await fetch(new URL('/auth/v1/settings',url),{headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(5000)});
 return response.ok&&(await response.json()).disable_signup===false;
}

function signupSource(headers:Headers,origin:string){
 const header=process.env.VERCEL==='1'
  ?'x-vercel-forwarded-for'
  :process.env.TRUSTED_SIGNUP_IP_HEADER?.trim();
 const ip=header?headers.get(header)?.trim():undefined;
 if(ip&&isIP(ip))return ip;
 if(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname))return 'loopback';
 return null;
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
 if(limit.status==='expired')return reply({code:'expired',error:'That code has expired. Request a new one.'},400);
 if(limit.status==='locked')return reply({code:'locked',resendAt:limit.retryAt,error:'Too many attempts. Request a new code.'},429);
 if(limit.status==='sending')return reply({code:'sending',error:'We’re still sending the email. Try again in a moment.'},429);
 return reply({code:'cooldown',resendAt:limit.retryAt,error:'Please wait before requesting another code.'},429);
}

export async function POST(request:NextRequest){
 const origin=request.headers.get('origin');
 const host=request.headers.get('host');
 if(!host||origin!==request.nextUrl.protocol+'//'+host)return reply({error:'Invalid request origin.'},403);
 let body;
 try{body=await request.json()}catch{return reply({error:'Invalid account request.'},400)}
 if(!body||typeof body!=='object')return reply({error:'Invalid account request.'},400);
 const {action}=body;
 const clerkMode=clerkAccountMode();
 if(clerkMode&&action!=='sign-out')return reply({error:'Use Clerk to sign in or create an account.'},410);
 if(!liveSupabase)return reply({error:'Account access requires a connected Supabase project.'},503);
 try{
  const client=await serverSupabase();
  const {auth}=client;
  if(action==='prepare-google'){
   if(!googleAuthEnabled)return reply({error:'Google sign-in is unavailable. Continue with email.'},503);
   const role=signupRole(body.role);
   if(body.role!==null&&!role)return reply({error:'Choose a signup account type.'},400);
   if(role&&!accountSignupsEnabled)return reply({error:'New account signups are temporarily paused.'},403);
   await setGoogleSignupRole(role);
   return reply({ok:true});
  }
  if(action==='sign-out'){
   if(clerkMode==='connected'){
    if(!clerkAccountConfigured())return reply({error:'Sign-out is temporarily unavailable.'},503);
    await revokeClerkWorkspaceSession((await clerkAuth()).sessionId);
    const store=await cookies();
    store.delete(clerkWorkspaceCookie);
    store.delete('academyos-clerk-invitation');
   }
   await clearPendingSignup();
   const {error}=await auth.signOut({scope:'local'});
   if(error&&error.name!=='AuthSessionMissingError')return reply({error:'Sign-out failed. Try again.'},503);
   return reply({destination:'/login'});
  }
  if(action==='cancel-verification'){
   await clearPendingSignup();
   return reply({ok:true});
  }
  if(action==='verification-status'){
   const email=typeof body.email==='string'?body.email.toLowerCase():'';
   if(!email||email.length>254)return reply({verified:false});
   const {data:{user}}=await auth.getUser();
   return user?.email_confirmed_at&&user.email?.toLowerCase()===email
    ?reply({verified:true,destination:'/dashboard'})
    :reply({verified:false});
  }
  if(action==='resend-code'){
   const email=(await readPendingSignup())?.email;
   if(!email)return reply({code:'session-ended',error:'This signup session ended. Sign in or start again.'},401);
   if(!signupMailAvailable(origin))return reply({error:'Local signup email requires a local Supabase project with Mailpit.'},503);
   const source=signupSource(request.headers,origin);
   if(!source)return reply({error:'Verification email is temporarily unavailable.'},503);
   const limit=await signupVerificationLimit('send',email,{source});
   if(limit.status!=='allowed'||!limit.stamp)return verificationLimitReply(limit);
   const delivery=await sendSignupEmail(auth,email,origin,limit.stamp);
   if(delivery==='sent')return reply({sent:true,resendAt:limit.retryAt});
   return reply({code:delivery,resendAt:limit.retryAt,error:delivery==='rate-limited'?
    'Please wait before requesting another code.':'We couldn’t send the email. Try resending the code.'},delivery==='rate-limited'?429:503);
  }
  if(action==='verify-code'){
   const signup=await readPendingSignup();
   const email=signup?.email;
   if(!email)return reply({code:'session-ended',error:'This signup session ended. Sign in or start again.'},401);
   const token=typeof body.code==='string'?body.code.trim():'';
   if(!/^[0-9]{6}$/.test(token))return reply({error:'Enter the six-digit code from your email.'},400);
   const limit=await signupVerificationLimit('attempt',email);
   if(limit.status!=='allowed')return verificationLimitReply(limit);
   const {data,error}=await auth.verifyOtp({email,token,type:'signup'});
   if(error){
    if(error.code==='otp_expired'||error.code==='validation_failed'){
     if(limit.lastTry)return verificationLimitReply({...limit,status:'locked'});
     return reply({code:'wrong-code',error:'That code isn’t right. Try again.'},400);
    }
    await signupVerificationLimit('refund',email,{stamp:limit.stamp});
    if(error.status===429)return reply({code:'try-later',error:'Please wait a moment and try again.'},429);
    return reply({error:'Could not verify your code. Try again in a moment.'},503);
   }
   if(!data.session||!data.user?.email_confirmed_at)return reply({error:'Could not finish verification. Try signing in again.'},503);
   await rememberSignupRole(data.user,signup?.role);
   await clearPendingSignup();
   return reply({destination:'/dashboard'});
  }
  if(action!=='sign-in'&&action!=='sign-up')return reply({error:'Invalid account request.'},400);
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const password=typeof body.password==='string'?body.password:'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!password||password.length>1024)return reply({error:'Enter a valid email address and password.'},400);
  if(action==='sign-up'){
   const role=signupRole(body.role)??'school';
   if(!accountSignupsEnabled)return reply({error:'New account signups are temporarily paused.'},403);
   if(password.length<8||Buffer.byteLength(password)>72||!/[a-z]/i.test(password)||!/[0-9]/.test(password))return reply({error:'Use at least 8 characters, including a letter and a number. Use at most 72 bytes.'},400);
   if(!signupMailAvailable(origin))return reply({error:'Local signup email requires a local Supabase project with Mailpit.'},503);
   if(!await providerAllowsSignup())return reply({error:'New account signups are temporarily paused.'},403);
   const {data:{user}}=await auth.getUser();
   if(user)return reply({error:'Sign out of your current account before creating another.'},409);
   const source=signupSource(request.headers,origin);
   if(!source)return reply({error:'Account creation is temporarily unavailable.'},503);
   const admin=adminSupabase();
   const key=process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
   const bucket=createHmac('sha256',key).update('academyos:signup:'+source).digest('hex');
   const limit=await admin.rpc('academyos_allow_account_signup',{p_bucket:bucket});
   if(limit.error)return reply({error:'Account creation is temporarily unavailable.'},503);
   if(limit.data!==true)return reply({error:'Too many account creation attempts. Try again later.'},429);
   const deliveryLimit=await signupVerificationLimit('send',email,{source});
   if(deliveryLimit.status!=='allowed'||!deliveryLimit.stamp)return verificationLimitReply(deliveryLimit);
   const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:false,app_metadata:{academyos_signup_role:role}});
   if(error?.code!=='email_exists'&&error?.code!=='user_already_exists'&&(error||!data.user)){
    await signupVerificationLimit('failed',email,{stamp:deliveryLimit.stamp});
    return reply({error:'Could not create this account. Please try again.'},400);
   }
   await setPendingSignup(email,role);
   const delivery=await sendSignupEmail(auth,email,origin,deliveryLimit.stamp);
   return reply({verification:{email,role,resendAt:deliveryLimit.retryAt,sent:delivery==='sent'}},201);
  }
  const {data,error}=await auth.signInWithPassword({email,password});
  // Supabase checks the password before returning email_not_confirmed.
  if(error?.code==='email_not_confirmed'){
   const {data:{user}}=await auth.getUser();
   if(user){
    const signOut=await auth.signOut({scope:'local'});
    if(signOut.error)return reply({error:'Sign out before continuing with another account.'},409);
   }
   await setPendingSignup(email);
   return reply({destination:'/signup'});
  }
  if(error)return reply({error:error.status===429?'Too many attempts. Try again in a moment.':'Unable to sign in. Check your email and password.'},error.status===429?429:401);
  await clearPendingSignup();
  if(data.user){
   const access=await accountAccess(client,data.user.id,undefined,data.user.email);
   if(access)await selectAccountWorkspace(access);
  }
  return reply({destination:'/dashboard'});
 }catch{return reply({error:'Account access is temporarily unavailable. Please try again.'},503)}
}
