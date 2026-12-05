import {NextResponse,type NextRequest} from 'next/server';
import {serverSupabase} from '@/server/supabase/server';
import {googleAuthEnabled,liveSupabase} from '@/shared/lib/supabase/config';
import {safeDestination} from '@/features/account/lib/demo-auth';
import {clearPendingSignup} from '@/features/account/server/pending-signup';
import {verifiedAccountEmail} from '@/features/account/server/account-onboarding';

function googleRedirect(request:NextRequest,path:string,error?:string) {
 const target=new URL(path,request.url);
 if(error)target.searchParams.set('google',error);
 return redirectToCallbackTarget(target);
}

function redirectToCallbackTarget(target:URL){
 return new NextResponse(null,{status:303,headers:{
  Location:target.pathname+target.search,
  'Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer',
 }});
}

async function finishGoogleSignIn(request:NextRequest) {
 const query=request.nextUrl.searchParams;
 const code=query.get('code');
 if(!googleAuthEnabled||!code||query.has('error')||query.has('error_code'))return googleRedirect(request,'/login','failed');
 try{
  const client=await serverSupabase();
  const {data,error}=await client.auth.exchangeCodeForSession(code);
  if(error||!data.user)return googleRedirect(request,'/login','failed');
  if(!verifiedAccountEmail(data.user)){
   await client.auth.signOut({scope:'local'});
   return googleRedirect(request,'/login','failed');
  }
  await clearPendingSignup();
  return googleRedirect(request,'/dashboard');
 }catch{
  return googleRedirect(request,'/login','failed');
 }
}

export async function GET(request:NextRequest){
 const url=request.nextUrl;
 if(url.searchParams.get('flow')==='google')return finishGoogleSignIn(request);
 const next=url.searchParams.get('next');
 const type=url.searchParams.get('type');
 const signupLink=type==='signup'&&url.searchParams.has('token_hash')&&!next;
 if(signupLink&&url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)){
  return redirectToCallbackTarget(new URL('/signup/verified?status=expired',request.url));
 }
 const destination=next==='/reset-password'||type==='recovery'?'/reset-password':!next||next==='/dashboard'?'/dashboard':next==='/teacher'?'/teacher':safeDestination(next);
 let success=false;
 if(liveSupabase){
  try{
   const client=await serverSupabase();
   const code=url.searchParams.get('code'),hash=url.searchParams.get('token_hash');
   if(code){const {error}=await client.auth.exchangeCodeForSession(code);success=!error}
   else if(hash&&(type==='signup'||type==='email_change'||type==='email'||type==='recovery')){
    const {data,error}=await client.auth.verifyOtp({token_hash:hash,type});
    success=!error&&(!signupLink||!!data.user?.email_confirmed_at);
   }
   // A reused link may still have a valid session in this browser.
   if(!success&&!code&&!hash&&!url.searchParams.has('error')&&!url.searchParams.has('error_code')){const {data,error}=await client.auth.getUser();success=!error&&!!data.user?.email_confirmed_at}
   if(success&&destination!=='/reset-password')await clearPendingSignup();
  }catch{/* Show an actionable recovery screen without exposing tokens or Auth errors. */}
 }
 if(signupLink)return redirectToCallbackTarget(new URL(success?'/signup/verified':'/signup/verified?status=expired',request.url));
 const target=new URL(success||destination==='/dashboard'||destination==='/register-school'?destination:'/login',request.url);
 if(!success){target.searchParams.set('confirmation','expired');if(destination!=='/register-school')target.searchParams.set('next',destination)}
 return redirectToCallbackTarget(target);
}
