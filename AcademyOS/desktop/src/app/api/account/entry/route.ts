import {NextResponse,type NextRequest} from 'next/server';
import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {adminSupabase} from '@/lib/supabase/admin';
import {serverSupabase} from '@/lib/supabase/server';
import {liveSupabase,supabaseConfig} from '@/lib/supabase/config';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {clearPendingSignup,readPendingSignup,setPendingSignup} from '@/lib/supabase/pending-signup';
import {accountAccess,selectAccountWorkspace} from '@/lib/supabase/account-access';

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

async function providerAllowsSignup(){
 const {url,key}=supabaseConfig();
 const response=await fetch(new URL('/auth/v1/settings',url),{headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(5000)});
 return response.ok&&(await response.json()).disable_signup===false;
}

function signupSource(headers:Headers,email:string){
 const header=process.env.VERCEL==='1'
  ?'x-vercel-forwarded-for'
  :process.env.TRUSTED_SIGNUP_IP_HEADER?.trim();
 const ip=header?headers.get(header)?.trim():undefined;
 if(ip&&isIP(ip))return ip;
 if(process.env.NODE_ENV==='development')return 'email:'+email;
 return null;
}

export async function POST(request:NextRequest){
 const origin=request.headers.get('origin');
 const host=request.headers.get('host');
 if(!host||origin!==request.nextUrl.protocol+'//'+host)return reply({error:'Invalid request origin.'},403);
 if(!liveSupabase)return reply({error:'Account access requires a connected Supabase project.'},503);
 let body;
 try{body=await request.json()}catch{return reply({error:'Invalid account request.'},400)}
 if(!body||typeof body!=='object')return reply({error:'Invalid account request.'},400);
 const {action}=body;
 try{
  const client=await serverSupabase();
  const {auth}=client;
  if(action==='sign-out'){
   await clearPendingSignup();
   const {error}=await auth.signOut({scope:'local'});
   if(error&&error.name!=='AuthSessionMissingError')return reply({error:'Sign-out failed. Try again.'},503);
   return reply({destination:'/login'});
  }
  if(action==='verify'){
   const email=await readPendingSignup();
   if(!email)return reply({error:'Sign in again to send a verification email.'},401);
   const {error}=await auth.resend({type:'signup',email,options:{emailRedirectTo:new URL('/auth/callback',origin).href}});
   if(error)return reply({error:error.status===429?'Please wait before requesting another email.':'Could not send the verification email. If you already verified, sign in again.'},error.status===429?429:503);
   return reply({sent:true});
  }
  if(action!=='sign-in'&&action!=='sign-up')return reply({error:'Invalid account request.'},400);
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const password=typeof body.password==='string'?body.password:'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!password||password.length>1024)return reply({error:'Enter a valid email address and password.'},400);
  if(action==='sign-up'){
   if(!accountSignupsEnabled||!await providerAllowsSignup())return reply({error:'New account signups are temporarily paused.'},403);
   if(password.length<8||Buffer.byteLength(password)>72||!/[a-z]/i.test(password)||!/[0-9]/.test(password))return reply({error:'Use at least 8 characters, including a letter and a number. Use at most 72 bytes.'},400);
   const {data:{user}}=await auth.getUser();
   if(user)return reply({error:'Sign out of your current account before creating another.'},409);
   const source=signupSource(request.headers,email);
   if(!source)return reply({error:'Account creation is temporarily unavailable.'},503);
   const admin=adminSupabase();
   const key=process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
   const bucket=createHmac('sha256',key).update('academyos:signup:'+source).digest('hex');
   const limit=await admin.rpc('academyos_allow_account_signup',{p_bucket:bucket});
   if(limit.error)return reply({error:'Account creation is temporarily unavailable.'},503);
   if(limit.data!==true)return reply({error:'Too many account creation attempts. Try again later.'},429);
   const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:false});
   if(error||!data.user)return reply({error:'Could not create this account. If you already have an account, sign in or reset your password.'},400);
   await setPendingSignup(email);
   return reply({destination:'/dashboard'},201);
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
   return reply({destination:'/dashboard'});
  }
  if(error)return reply({error:error.status===429?'Too many attempts. Try again in a moment.':'Unable to sign in. Check your email and password.'},error.status===429?429:401);
  await clearPendingSignup();
  if(data.user){
   const access=await accountAccess(client,data.user.id);
   if(access)await selectAccountWorkspace(access);
  }
  return reply({destination:'/dashboard'});
 }catch{return reply({error:'Account access is temporarily unavailable. Please try again.'},503)}
}
