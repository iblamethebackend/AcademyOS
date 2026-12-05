import {signupsPaused} from '@/features/account/lib/signup-availability';
import {preregistrationEmailConfig} from '@/features/site/lib/preregistration-email';
import {LoginScreen} from '@/features/account/components/login-screen';
import {redirect} from 'next/navigation';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import type {Registration} from '@/features/account/lib/school-registration';
import '../login/login.css';
import './registration.css';
export const metadata=signupsPaused
 ? {title:'Pre-register your school · AcademyOS',description:'School signups are temporarily paused. Register your interest in AcademyOS.'}
 : {title:'Register your school · AcademyOS',description:'Enter your school details and create your workspace.'};

async function loadRegistration(){
 try{
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error&&(error.name==='AuthRetryableFetchError'||error.status===0||(error.status??0)>=500))return {state:'unavailable'} as const;
  if(!user?.email_confirmed_at||!user.email)return {state:'signup'} as const;

  const workspace=await client.from('academyos_workspaces').select('id').eq('owner_id',user.id).limit(1).maybeSingle();
  if(workspace.error)return {state:'unavailable'} as const;
  if(workspace.data)return {state:'workspace'} as const;

  const {full_name,name}=user.user_metadata;
  const account:Pick<Registration,'email'|'ownerName'>={
   email:user.email,
   ownerName:typeof full_name==='string'&&full_name.trim()?full_name:typeof name==='string'?name:'',
  };
  return {state:'register',account} as const;
 }catch{
  return {state:'unavailable'} as const;
 }
}

export default async function Page(){
 let registrationAccount:Pick<Registration,'email'|'ownerName'>|undefined;
 if(!signupsPaused&&liveSupabase){
  const registration=await loadRegistration();
  if(registration.state==='signup')redirect('/signup');
  if(registration.state==='workspace')redirect('/workspace');
  if(registration.state==='unavailable')return <LoginScreen variant="register-school" accountContent={
   <section className="account-signup-form registration-mac" aria-labelledby="registration-heading">
    <header className="registration-heading">
     <h1 id="registration-heading">We couldn’t open school registration</h1>
     <p>Your account is ready. Please try loading the school details form again.</p>
    </header>
    <a className="account-signup-submit registration-primary" href="/register-school">Try again</a>
   </section>
  }/>;
  registrationAccount=registration.account;
 }
 return <LoginScreen variant={signupsPaused?"signup-paused":"register-school"} preregistrationAvailable={signupsPaused&&!!preregistrationEmailConfig()} registrationAccount={registrationAccount}/>;
}
