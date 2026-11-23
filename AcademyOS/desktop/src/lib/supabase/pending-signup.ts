import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {cookies} from 'next/headers';
import {signupRole,type SignupRole} from '@/lib/account-routing';

const cookieName='academyos-pending-signup';
const lifetime=60*60*24;

function signature(value:string){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!key)throw new Error('Pending signup is unavailable.');
 return createHmac('sha256',key).update('academyos:pending-signup:'+value).digest();
}

export async function setPendingSignup(email:string,role?:SignupRole){
 const value=Buffer.from(JSON.stringify({email,role,expires:Date.now()+lifetime*1000})).toString('base64url');
 (await cookies()).set(cookieName,`${value}.${signature(value).toString('base64url')}`,{
  path:'/',httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:lifetime,
 });
}

export async function readPendingSignup(){
 const cookie=(await cookies()).get(cookieName)?.value;
 if(!cookie)return null;
 try{
  const [value,mac,extra]=cookie.split('.');
  if(!value||!mac||extra!==undefined)return null;
  const supplied=Buffer.from(mac,'base64url'),expected=signature(value);
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return null;
  const {email,role,expires}=JSON.parse(Buffer.from(value,'base64url').toString());
  return typeof email==='string'&&typeof expires==='number'&&expires>Date.now()?{email,role:signupRole(role)}:null;
 }catch{return null}
}

export async function clearPendingSignup(){(await cookies()).delete(cookieName)}

const googleRoleCookie = 'academyos-google-signup-role';

export async function setGoogleSignupRole(role?: SignupRole) {
 const store = await cookies();
 store.set(googleRoleCookie,role??'',{path:'/auth/callback',httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:role?900:0});
}

export async function takeGoogleSignupRole() {
 const store = await cookies();
 const role = signupRole(store.get(googleRoleCookie)?.value);
 await setGoogleSignupRole();
 return role;
}
