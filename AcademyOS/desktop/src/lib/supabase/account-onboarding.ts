import 'server-only';
import type {User} from '@supabase/supabase-js';
import {signupRole,type SignupRole} from '@/lib/account-routing';
import {adminSupabase} from './admin';

export function hasGoogleIdentity(user: User) {
 const {provider,providers}=user.app_metadata;
 return provider==='google'||(Array.isArray(providers)&&providers.includes('google'))||
  user.identities?.some(identity=>identity.provider==='google')===true;
}

export function shouldMatchInvitation(user: User) {
 const role = signupRole(user.app_metadata.academyos_signup_role);
 return role === 'employee' || (!role && !!user.invited_at && !hasGoogleIdentity(user));
}

export function accountOnboardingDestination(user: User) {
 const role = signupRole(user.app_metadata.academyos_signup_role);
 if (role === 'school') return '/register-school';
 if (role === 'family') return '/family';
 return shouldMatchInvitation(user) || hasGoogleIdentity(user) ? '/signup/join' : '/register-school';
}

export async function rememberSignupRole(user: User, role?: SignupRole) {
 if (!role || signupRole(user.app_metadata.academyos_signup_role)) return;
 const {error} = await adminSupabase().auth.admin.updateUserById(user.id,{app_metadata:{academyos_signup_role:role}});
 if (error) throw error;
}
