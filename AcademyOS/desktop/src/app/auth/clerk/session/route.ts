import {auth,clerkClient} from '@clerk/nextjs/server';
import {cookies} from 'next/headers';
import {NextRequest,NextResponse} from 'next/server';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/lib/clerk-account';
import {invitationIdValid} from '@/lib/invitations';
import {liveSupabase} from '@/lib/supabase/config';
import {ClerkWorkspaceAccessError,ClerkWorkspaceSessionError,openClerkWorkspaceSession} from '@/lib/supabase/clerk-session';
import {serverSupabase} from '@/lib/supabase/server';

function go(path:string) {
 return new NextResponse(null,{status:303,headers:{Location:path,'Cache-Control':'private, no-store'}});
}

export async function POST(request:NextRequest) {
 if(clerkAccountMode()!=='connected'||!clerkAccountConfigured()||!liveSupabase)return new Response(null,{status:404});
 const host=request.headers.get('host');
 if(!host||request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return new Response(null,{status:403});
 const {userId,sessionId}=await auth();
 if(!userId||!sessionId)return go(clerkAccount.signIn);
 let stage='load-clerk-account';
 try {
  const account=await (await clerkClient()).users.getUser(userId);
  const primary=account.emailAddresses.find(address=>address.id===account.primaryEmailAddressId);
  if(account.banned||account.locked||primary?.verification?.status!=='verified')throw new ClerkWorkspaceAccessError('verify-email');
  stage='open-workspace-session';
  await openClerkWorkspaceSession(await serverSupabase(),{
   id:userId,externalId:account.externalId,email:primary.emailAddress.toLowerCase(),
   name:[account.firstName,account.lastName].filter(Boolean).join(' '),intent:account.unsafeMetadata.academyosSignupIntent,
  },sessionId);
  const store=await cookies();
  const invitation=store.get('academyos-clerk-invitation')?.value;
  if(invitationIdValid(invitation)){
   store.delete('academyos-clerk-invitation');
   return go('/signup/join?invitation='+encodeURIComponent(invitation));
  }
  return go('/dashboard');
 }catch(error) {
  const reason=error instanceof ClerkWorkspaceAccessError?error.reason:'unavailable';
  if(reason==='unavailable'){
   console.error('Clerk workspace handoff failed',{stage:error instanceof ClerkWorkspaceSessionError?error.stage:stage});
  }
  return go(clerkAccount.complete+'?status='+reason);
 }
}
