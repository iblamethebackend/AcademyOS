import {auth,clerkClient} from '@clerk/nextjs/server';
import {NextRequest,NextResponse} from 'next/server';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/features/account/server/clerk-account';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {ClerkWorkspaceAccessError,ClerkWorkspaceSessionError,clearClerkWorkspaceCookies,openClerkWorkspaceSession} from '@/server/auth/clerk-session';
import {serverSupabase} from '@/server/supabase/server';

function go(request:NextRequest,path:string) {
 const headers={'Cache-Control':'private, no-store'};
 if(request.headers.get('accept')==='application/json')return NextResponse.json({destination:path},{headers});
 return new NextResponse(null,{status:303,headers:{...headers,Location:path}});
}

export async function POST(request:NextRequest) {
 if(clerkAccountMode()!=='connected'||!clerkAccountConfigured()||!liveSupabase)return new Response(null,{status:404});
 const host=request.headers.get('host');
 if(!host||request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return new Response(null,{status:403});
 const {userId,sessionId}=await auth();
 if(!userId||!sessionId)return go(request,clerkAccount.recover);
 let stage='verify-clerk-session';
 try {
  const clerk=await clerkClient();
  const [sessionResult,accountResult]=await Promise.allSettled([
   clerk.sessions.getSession(sessionId),
   clerk.users.getUser(userId),
  ]);
  if(sessionResult.status==='rejected')throw sessionResult.reason;
  const session=sessionResult.value;
  if(session.status!=='active'||session.userId!==userId){
   await clearClerkWorkspaceCookies();
   return go(request,clerkAccount.recover);
  }
  stage='load-clerk-account';
  if(accountResult.status==='rejected')throw accountResult.reason;
  const account=accountResult.value;
  const primary=account.emailAddresses.find(address=>address.id===account.primaryEmailAddressId);
  if(account.banned||account.locked||primary?.verification?.status!=='verified')throw new ClerkWorkspaceAccessError('verify-email');
  stage='open-workspace-session';
  await openClerkWorkspaceSession(await serverSupabase(),{
   id:userId,externalId:account.externalId,email:primary.emailAddress.toLowerCase(),
   name:[account.firstName,account.lastName].filter(Boolean).join(' '),
  },sessionId);
  return go(request,'/dashboard');
 }catch(error) {
  const reason=error instanceof ClerkWorkspaceAccessError?error.reason:'unavailable';
  if(reason==='unavailable'){
   console.error('Clerk workspace handoff failed',{stage:error instanceof ClerkWorkspaceSessionError?error.stage:stage});
  }
  return go(request,clerkAccount.complete+'?status='+reason);
 }
}
