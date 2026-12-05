import {createServerClient} from '@supabase/ssr';
import {clerkMiddleware} from '@clerk/nextjs/server';
import {NextResponse,type NextFetchEvent,type NextRequest} from 'next/server';
import type {User} from '@supabase/supabase-js';
import {clerkPreview,clerkPreviewEnabled} from '@/features/account/lib/clerk-preview';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/features/account/server/clerk-account';
import {clerkSessionEndedStatus} from '@/features/account/lib/clerk-account-routes';
import {clerkWorkspaceCookie,revokeClerkWorkspaceSession,validClerkWorkspaceSession} from '@/server/auth/clerk-session';
import {signupsPaused} from '@/features/account/lib/signup-availability';
import {checkSessionActivity,recentSessionActivity} from '@/server/auth/session-activity';
import {sessionCookieDigest,sessionProof,verifiedSessionHeader} from '@/server/auth/verified-session';
import {liveSupabase,supabaseConfig} from '@/shared/lib/supabase/config';
import {CLERK_ENABLED} from '@/features/account/lib/auth-providers';
// Clerk middleware is only built while Clerk is enabled (see lib/auth-providers.ts).
const clerkPreviewMiddleware=CLERK_ENABLED?clerkMiddleware({signInUrl:clerkPreview.signIn,signUpUrl:clerkPreview.signUp}):null;
const clerkEntryPath=(path:string)=>path==='/login'||path.startsWith('/login/')||
 (path==='/signup'||path.startsWith('/signup/'))&&!['/signup/join','/signup/verified'].includes(path)||path.startsWith('/auth/clerk/');
const clerkAccountMiddleware=CLERK_ENABLED?clerkMiddleware(async (auth,request)=>{
 const path=request.nextUrl.pathname;
 if(clerkEntryPath(path)||path==='/api/account/entry'||path==='/api/account/invite'||path==='/auth/invite'||path==='/invite/accept'||path==='/register-school'&&signupsPaused)return;
 if(path==='/auth/callback'||path==='/signup/verified'||path==='/reset-password')return NextResponse.redirect(new URL('/login',request.url));
 const {userId,sessionId}=await auth();
 return supabaseProxy(request,{userId,sessionId});
},{signInUrl:clerkAccount.signIn,signUpUrl:clerkAccount.signUp}):null;

const withoutClerkSelfRewrite=(request:NextRequest,response:Response|null|void)=>{
  // Clerk forwards session headers with a self-rewrite. Keep the headers, while
  // avoiding a loopback proxy when Next normalizes 127.0.0.1 to localhost.
 if(response?.headers.get('x-middleware-rewrite')===request.url){
  response.headers.delete('x-middleware-rewrite');
  response.headers.set('x-middleware-next','1');
 }
 return response;
};

export async function proxy(request:NextRequest,event:NextFetchEvent){
 const path=request.nextUrl.pathname;
 if(path===clerkPreview.home||path.startsWith(clerkPreview.home+'/')){
  return clerkPreviewEnabled()&&clerkPreviewMiddleware?withoutClerkSelfRewrite(request,await clerkPreviewMiddleware(request,event)):NextResponse.next();
 }
 const mode=clerkAccountMode();
 // Recovery must render even when Clerk cannot resolve the browser's session.
 const statuses=request.nextUrl.searchParams.getAll('status');
 if(mode==='connected'&&path===clerkAccount.complete&&statuses.length===1&&statuses[0]===clerkSessionEndedStatus){
  return NextResponse.next({headers:{'Cache-Control':'private, no-store'}});
 }
 if(mode==='connected'||mode==='preview'&&(clerkEntryPath(path)||path==='/api/account/entry'||path==='/auth/callback')){
  if(clerkAccountConfigured()&&clerkAccountMiddleware)return withoutClerkSelfRewrite(request,await clerkAccountMiddleware(request,event));
  return clerkEntryPath(path)?NextResponse.next():new NextResponse('Account access is temporarily unavailable.',{status:503});
 }
 return supabaseProxy(request);
}

async function supabaseProxy(request:NextRequest,clerk?:{userId:string|null;sessionId:string|null}){
 // The destination handler verifies both identity and activity on its own client.
 if(clerk&&!liveSupabase)return new NextResponse('Workspace storage is temporarily unavailable.',{status:503});
 if(!liveSupabase||!clerk&&request.nextUrl.pathname==='/api/account/destination')return NextResponse.next();

 // Supabase can return PKCE codes to the Site URL when a callback URL is unavailable.
 if(request.nextUrl.pathname==='/'){
  const code=request.nextUrl.searchParams.get('code');
  if(!code)return NextResponse.next();
  const callback=new URL('/auth/callback',request.url);
  callback.searchParams.set('code',code);
  if(request.nextUrl.searchParams.get('type')==='recovery')callback.searchParams.set('type','recovery');
  const response=NextResponse.redirect(callback);
  response.headers.set('Cache-Control','private, no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  return response;
 }

 // Only this proxy may vouch for a verified session (see lib/supabase/verified-session.ts).
 request.headers.delete(verifiedSessionHeader);
 let response=NextResponse.next({request});
 const {url,key}=supabaseConfig();
 const client=createServerClient(url,key,{
  cookies:{
   getAll:()=>request.cookies.getAll(),
   setAll:(values,headers)=>{
    values.forEach(({name,value})=>request.cookies.set(name,value));
    response=NextResponse.next({request});
    values.forEach(({name,value,options})=>response.cookies.set(name,value,options));
    Object.entries(headers).forEach(([name,value])=>response.headers.set(name,value));
   }
  }
 });
 let authenticated=false,inactive=false,authUnavailable=false;let user:User|null=null;
 try{
  if(clerk){
   const {data,error}=await client.auth.getUser();
   user=data.user;authenticated=!!user&&!error;
   authUnavailable=!!error&&(error.name==='AuthRetryableFetchError'||(error.status??0)>=500);
  }else{
   // Verify the JWT locally against the project's asymmetric signing keys (refreshing an expired session first)
   // instead of a Supabase Auth round trip; checkSessionActivity below confirms the session row still exists.
   const {data,error}=await client.auth.getClaims();
   const claims=data?.claims;
   if(!error&&claims&&typeof claims.sub==='string'&&claims.sub){
    user={id:claims.sub,email:typeof claims.email==='string'?claims.email:undefined,app_metadata:claims.app_metadata??{},user_metadata:claims.user_metadata??{},aud:String(claims.aud??''),created_at:''} as User;
    authenticated=true;
   }
   authUnavailable=!!error&&(error.name==='AuthRetryableFetchError'||(error.status??0)>=500);
  }
 }catch{authUnavailable=true}
 if(clerk&&authUnavailable){
  return NextResponse.json({error:'Account access is temporarily unavailable. Please retry.'},{status:503,headers:{'Cache-Control':'private, no-store'}});
 }
 if(clerk){
  const linked=authenticated&&user&&clerk.userId&&clerk.sessionId&&await validClerkWorkspaceSession(client,user,clerk.userId,clerk.sessionId,request.cookies.get(clerkWorkspaceCookie)?.value);
  if(!linked){
   if(request.nextUrl.pathname.startsWith('/api/'))return NextResponse.json({code:clerk.userId?'WORKSPACE_SESSION_REQUIRED':'SIGNED_OUT'},{status:401,headers:{'Cache-Control':'private, no-store'}});
   return NextResponse.redirect(new URL(clerk.userId?clerkAccount.complete:clerkAccount.signIn,request.url));
  }
 }
 if(authenticated&&user&&(clerk||request.nextUrl.pathname!=='/api/account/activity')){
  try{
   const touch=request.headers.get('sec-fetch-dest')==='document'&&!request.headers.has('next-router-prefetch')&&request.headers.get('purpose')!=='prefetch';
   const activity=clerk?await checkSessionActivity(client,user,touch):await recentSessionActivity(client,user,touch);
   if(!activity.active){
    inactive=true;authenticated=false;
    if(clerk)await revokeClerkWorkspaceSession(clerk.sessionId);
    await client.auth.signOut({scope:'local'});
    if(clerk)response.cookies.delete(clerkWorkspaceCookie);
   }else{
    const digest=sessionCookieDigest(request.cookies.getAll()),proof=digest&&sessionProof(digest,user.id);
    if(proof){
     request.headers.set(verifiedSessionHeader,proof);
     const verified=NextResponse.next({request});
     response.cookies.getAll().forEach(c=>verified.cookies.set(c));
     response.headers.forEach((value,name)=>{if(!name.startsWith('x-middleware-')&&name!=='set-cookie')verified.headers.set(name,value)});
     response=verified;
    }
   }
  }catch{
   const failed=NextResponse.json({error:'Unable to verify your session. Please retry.'},{status:503});response.cookies.getAll().forEach(c=>failed.cookies.set(c));failed.headers.set('Cache-Control','private, no-store');return failed;
  }
 }
 if(inactive&&request.nextUrl.pathname.startsWith('/api/')){const denied=NextResponse.json({code:'SESSION_INACTIVE',error:'You have been signed out after three days of inactivity.'},{status:401});response.cookies.getAll().forEach(c=>denied.cookies.set(c));denied.headers.set('Cache-Control','private, no-store');return denied}
 // The personal dashboard redirects pending signups to email verification.
 const protectedPath=/^\/(workspace|setup|staff|teacher|director|family|admin)(\/|$)/.test(request.nextUrl.pathname);
 if((protectedPath&&!authenticated)||(inactive&&(clerk||request.nextUrl.pathname==='/dashboard'))){
  const target=new URL('/login',request.url);target.searchParams.set('next',request.nextUrl.pathname);if(inactive)target.searchParams.set('reason','inactive');
  const redirect=NextResponse.redirect(target);
  response.cookies.getAll().forEach(c=>redirect.cookies.set(c));
  redirect.headers.set('Cache-Control','private, no-store');return redirect;
 }
 // Remember the workspace the member actually opened. Authorization still uses verified membership.
 if(user&&authenticated&&request.method==='GET'&&/^\/(teacher|staff|director)(\/|$)/.test(request.nextUrl.pathname)
  &&!request.headers.has('next-router-prefetch')&&!request.headers.has('next-router-segment-prefetch')&&request.headers.get('purpose')!=='prefetch'){
  response.cookies.set('academyos-staff-view',user.id,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800});
 }
 response.headers.set('Cache-Control','private, no-store');return response;
}
export const config={matcher:[{source:'/',has:[{type:'query',key:'code'}]},'/director/:path*','/teacher/:path*','/staff/:path*','/family/:path*','/invite/:path*','/api/invitations/:path*','/api/account/:path*','/api/teacher/:path*','/api/staff/:path*','/api/family/:path*','/workspace/:path*','/setup/:path*','/dashboard/:path*','/login/:path*','/signup/:path*','/register-school','/reset-password','/auth/:path*','/api/workspace/:path*','/admin/:path*','/api/admin/:path*','/clerk-preview/:path*']};
