import {createServerClient} from '@supabase/ssr';
import {NextResponse,type NextRequest} from 'next/server';
import type {User} from '@supabase/supabase-js';
import {checkSessionActivity} from '@/lib/supabase/session-activity';
import {liveSupabase,supabaseConfig} from '@/lib/supabase/config';
export async function proxy(request:NextRequest){
 // The destination handler verifies both identity and activity on its own client.
 if(!liveSupabase||request.nextUrl.pathname==='/api/account/destination')return NextResponse.next();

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
 let authenticated=false,inactive=false;let user:User|null=null;
 try{const {data,error}=await client.auth.getUser();user=data.user;authenticated=!!user&&!error}
 catch{/* Fail closed when the Auth service is unavailable. */}
 if(authenticated&&user&&request.nextUrl.pathname!=='/api/account/activity'){
  try{
   const touch=request.headers.get('sec-fetch-dest')==='document'&&!request.headers.has('next-router-prefetch')&&request.headers.get('purpose')!=='prefetch';
   const activity=await checkSessionActivity(client,user,touch);
   if(!activity.active){inactive=true;authenticated=false;await client.auth.signOut({scope:'local'})}
  }catch{
   const failed=NextResponse.json({error:'Unable to verify your session. Please retry.'},{status:503});response.cookies.getAll().forEach(c=>failed.cookies.set(c));failed.headers.set('Cache-Control','private, no-store');return failed;
  }
 }
 if(inactive&&request.nextUrl.pathname.startsWith('/api/')){const denied=NextResponse.json({code:'SESSION_INACTIVE',error:'You have been signed out after three days of inactivity.'},{status:401});response.cookies.getAll().forEach(c=>denied.cookies.set(c));denied.headers.set('Cache-Control','private, no-store');return denied}
 // The personal dashboard checks both a verified Auth session and the restricted pending signup cookie.
 const protectedPath=/^\/(workspace|setup|staff|teacher|director)(\/|$)/.test(request.nextUrl.pathname);
 if((protectedPath&&!authenticated)||(inactive&&request.nextUrl.pathname==='/dashboard')){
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
export const config={matcher:[{source:'/',has:[{type:'query',key:'code'}]},'/director/:path*','/teacher/:path*','/staff/:path*','/invite/:path*','/api/invitations/:path*','/api/account/:path*','/workspace/:path*','/setup/:path*','/dashboard/:path*','/login','/register-school','/reset-password','/auth/:path*','/api/workspace/:path*']};
