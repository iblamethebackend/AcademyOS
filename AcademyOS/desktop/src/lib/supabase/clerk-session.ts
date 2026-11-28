import 'server-only';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {clerkClient} from '@clerk/nextjs/server';
import {isClerkAPIResponseError} from '@clerk/nextjs/errors';
import {clerkSessionCookieNames} from '@/lib/clerk-session-cookies';
import {createClient,type SupabaseClient,type User} from '@supabase/supabase-js';
import {cookies} from 'next/headers';
import {publicOrInvitedSignup} from './invite-codes';
import {invitationIdValid} from '@/lib/invitations';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {adminSupabase} from './admin';
import {supabaseConfig} from './config';

export const clerkWorkspaceCookie='academyos-clerk-workspace-session';
const linkField='academyos_clerk_user_id';

export class ClerkWorkspaceAccessError extends Error {
 constructor(public readonly reason:'verify-email'|'migration'|'paused'|'identity-changed') {super(reason)}
}

export class ClerkWorkspaceSessionError extends Error {
 constructor(public readonly stage:'link-workspace-identity'|'issue-workspace-token'|'exchange-workspace-token'|'persist-workspace-session') {super(stage)}
}

function signature(clerkSessionId:string,userId:string,workspaceSessionId:string) {
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!key)throw new Error('Missing workspace session configuration.');
 return createHmac('sha256',key).update('academyos:clerk-workspace:'+JSON.stringify([clerkSessionId,userId,workspaceSessionId])).digest('hex');
}

function linkedUserId(clerkUserId:string) {
 const digest=createHash('sha256').update('academyos:clerk-user:'+clerkUserId).digest('hex');
 return `${digest.slice(0,8)}-${digest.slice(8,12)}-8${digest.slice(13,16)}-a${digest.slice(17,20)}-${digest.slice(20,32)}`;
}

async function sessionId(client:SupabaseClient,userId:string) {
 const {data,error}=await client.auth.getClaims();
 const claims=data?.claims;
 return !error&&claims?.sub===userId&&invitationIdValid(claims.session_id)?claims.session_id:null;
}

export async function validClerkWorkspaceSession(client:SupabaseClient,user:User,clerkUserId:string,clerkSessionId:string,proof?:string) {
 if(user.app_metadata[linkField]!==clerkUserId||!proof||!(/^[a-f0-9]{64}$/).test(proof))return false;
 const id=await sessionId(client,user.id);
 return !!id&&timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(signature(clerkSessionId,user.id,id),'hex'));
}

export async function revokeClerkWorkspaceSession(clerkSessionId?:string|null) {
 if(!clerkSessionId)return;
 try{
  const client=await clerkClient();
  const session=await client.sessions.getSession(clerkSessionId);
  if(session.status==='active'||session.status==='pending')await client.sessions.revokeSession(clerkSessionId);
 }catch(error){
  if(!isClerkAPIResponseError(error)||error.status!==404)throw error;
 }
}

export async function clearClerkWorkspaceCookies(){
 const store=await cookies();
 for(const name of clerkSessionCookieNames(store.getAll().map(cookie=>cookie.name))){
  if(name.startsWith('__client_uat'))store.set(name,'0',{
   path:'/',sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:604800,
  });
  else store.delete(name);
 }
 store.delete(clerkWorkspaceCookie);
 store.delete('academyos-clerk-invitation');
}

type ClerkIdentity={id:string;externalId:string|null;email:string;name:string};

async function findOrCreateUser(identity:ClerkIdentity) {
 const admin=adminSupabase();
 const imported=invitationIdValid(identity.externalId)?identity.externalId:undefined;
 if(identity.externalId&&!imported)throw new ClerkWorkspaceAccessError('migration');
 const id=imported??linkedUserId(identity.id);
 const {data,error}=await admin.auth.admin.getUserById(id);
 if(error&&error.status!==404)throw error;
 let user=data?.user;
 if(!user&&!imported){
  const {data:invitedId,error:inviteError}=await admin.rpc('academyos_clerk_invited_identity',{p_email:identity.email,p_clerk_id:identity.id});
  if(inviteError)throw inviteError;
  if(invitationIdValid(invitedId)){
   const invited=await admin.auth.admin.getUserById(invitedId);
   if(invited.error)throw invited.error;
   user=invited.data.user;
  }else{
   if(!await publicOrInvitedSignup(accountSignupsEnabled)){
    const {data:matches,error:matchError}=await admin.rpc('academyos_open_invites',{p_email:identity.email,p_id:null});
    if(matchError)throw matchError;
    if(!matches?.length)throw new ClerkWorkspaceAccessError('paused');
   }
   const created=await admin.auth.admin.createUser({id,email:identity.email,email_confirm:true,
    app_metadata:{[linkField]:identity.id},
    user_metadata:{full_name:identity.name},
   });
   if(created.error){
    // A simultaneous handoff can win the insert. Read back the deterministic identity.
    const existing=await admin.auth.admin.getUserById(id);
    user=existing.data?.user;
    if(!user){
     if(['email_exists','user_already_exists'].includes(created.error.code??''))throw new ClerkWorkspaceAccessError('migration');
     throw created.error;
    }
   }else user=created.data.user;
  }
 }
 if(!user)throw new ClerkWorkspaceAccessError('migration');
 if(user.banned_until&&Date.parse(user.banned_until)>Date.now())throw new Error('Workspace account unavailable.');
 if(user.email?.toLowerCase()!==identity.email)throw new ClerkWorkspaceAccessError('identity-changed');
 const bound=user.app_metadata[linkField];
 if(bound&&bound!==identity.id)throw new ClerkWorkspaceAccessError('migration');
 if(!bound&&!imported&&user.id===id)throw new ClerkWorkspaceAccessError('migration');
 if(!bound||!user.email_confirmed_at){
  const update=await admin.auth.admin.updateUserById(user.id,{email_confirm:true,app_metadata:{[linkField]:identity.id,
  }});
  if(update.error||!update.data.user)throw update.error??new Error('Cannot save the workspace identity.');
  user=update.data.user;
 }
 return user;
}

export async function openClerkWorkspaceSession(client:SupabaseClient,identity:ClerkIdentity,clerkSessionId:string) {
 const store=await cookies();
 const {data:{user:existing}}=await client.auth.getUser();
 if(existing&&existing.email?.toLowerCase()===identity.email&&
  await validClerkWorkspaceSession(client,existing,identity.id,clerkSessionId,store.get(clerkWorkspaceCookie)?.value))return;

 const user=await findOrCreateUser(identity).catch(error=>{
  if(error instanceof ClerkWorkspaceAccessError)throw error;
  throw new ClerkWorkspaceSessionError('link-workspace-identity');
 });
 const {data,error}=await adminSupabase().auth.admin.generateLink({type:'magiclink',email:identity.email});
 if(error||data.user?.id!==user.id||!data.properties?.hashed_token)throw new ClerkWorkspaceSessionError('issue-workspace-token');

 // Exchange off-cookie first; only persist the resulting session for the expected UUID.
 const {url,key}=supabaseConfig();
 const exchange=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const verified=await exchange.auth.verifyOtp({type:'email',token_hash:data.properties.hashed_token});
 const session=verified.data.session;
 if(verified.error||!session||verified.data.user?.id!==user.id)throw new ClerkWorkspaceSessionError('exchange-workspace-token');
 const set=await client.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
 const id=await sessionId(client,user.id);
 if(set.error||set.data.user?.id!==user.id||!id)throw new ClerkWorkspaceSessionError('persist-workspace-session');
 store.set(clerkWorkspaceCookie,signature(clerkSessionId,user.id,id),{
  httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:60*60*24*7,
 });
}
