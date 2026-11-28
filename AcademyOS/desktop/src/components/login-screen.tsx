'use client';

import { useState, type ReactNode } from 'react';
import { SchoolRegistrationForm } from './school-registration-form';
import { PreregistrationForm } from './preregistration-form';
import { liveSupabase } from '@/lib/supabase/config';
import { LiveLoginForm, LiveResetPasswordForm, LiveJoinForm } from './live-auth';
import { SignupForm } from './signup-form';
import { Modal } from './ui';
import { useTheme } from './theme-toggle';
import { PublicNavbar } from './landing/public-navbar';
import { SignupBrandPanel } from './account-signup-form';
import { SignupVerificationResult } from './signup-email-verification';
import type {Registration} from '@/lib/school-registration';

type Variant = 'login' | 'signup' | 'account-signup' | 'register-school' | 'reset-password' | 'signup-paused' | 'signup-result';
const pageTitles: Record<Variant, string> = {
  login: 'Sign in',
  signup: 'Join your school',
  'account-signup': 'Create your account',
  'register-school': 'Register your school',
  'reset-password': 'Account recovery',
  'signup-paused': 'School registration',
  'signup-result': 'Email verification',
};

export function LoginScreen({
  variant = 'login', preregistrationAvailable = false, pendingSignupEmail = null, signupBlocked, inviteCode, inviteUnavailable, expiredSignupLink = false, signupVerified = false, accountContent, registrationAccount,
}: {
  variant?: Variant;
  preregistrationAvailable?: boolean;
  pendingSignupEmail?: string | null;
  signupBlocked?: boolean;
  inviteCode?: string;
  inviteUnavailable?: boolean;
  expiredSignupLink?: boolean;
  signupVerified?: boolean;
  accountContent?: ReactNode;
  registrationAccount?: Pick<Registration, 'email' | 'ownerName'>;
}) {
  const [help, setHelp] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const isAccountSignup = variant === 'account-signup';
  const isSchoolJoin = variant === 'signup' && liveSupabase;
  const useSignupLayout = isAccountSignup || isSchoolJoin || (variant==='login'&&!!accountContent);
  const isRegistration = variant === 'register-school';
  const showFooter = variant !== 'login' && !isAccountSignup;
  const initialAccount = registrationAccount ? {
    loading: false,
    destination: '/register-school',
    profile: { name: registrationAccount.ownerName, email: registrationAccount.email, imageUrl: '' },
  } : undefined;
  const entryStyle = isRegistration ? ' app-entry--signup app-entry--registration' : useSignupLayout || variant === 'signup-result' ? ' app-entry--signup' : variant === 'login' ? ' app-entry--signin' : '';
  return <div data-theme={theme} data-entry-variant={variant} className={'app-entry academy-auth' + entryStyle}>
    <PublicNavbar theme={theme} toggleTheme={toggleTheme} initialAccount={initialAccount}/>
    {useSignupLayout ? <main className="account-signup-layout">
      <div className="account-signup-form-wrap">{accountContent ?? (isSchoolJoin ? <LiveJoinForm/> : <LiveLoginForm signUp pendingSignupEmail={pendingSignupEmail} signupBlocked={signupBlocked} inviteCode={inviteCode} inviteUnavailable={inviteUnavailable} expiredSignupLink={expiredSignupLink}/>)}</div>
      <SignupBrandPanel/>
    </main> : variant === 'signup-result' ? <main className="account-signup-form-wrap signup-result-wrap">
      <SignupVerificationResult verified={signupVerified}/>
    </main> : variant === 'login' ? <main className="app-signin-main"><LiveLoginForm/></main>
    : isRegistration ? <main className="registration-layout">{accountContent ?? <SchoolRegistrationForm account={registrationAccount}/>}</main> : <main className="app-entry-main">
      <section className="app-entry-card" data-registration={variant === 'signup-paused'} aria-label={pageTitles[variant]}>
        {!liveSupabase && variant !== 'signup-paused' && <p className="app-entry-status">Local preview</p>}
        {variant === 'signup-paused' ? <PreregistrationForm available={preregistrationAvailable}/>
          : variant === 'signup' ? <SignupForm/>
          : <LiveResetPasswordForm/>}
      </section>
    </main>}
    {showFooter && <footer className="app-entry-footer"><span>{useSignupLayout ? '© 2026 AcademyOS' : 'AcademyOS'}</span><button className="text-button" onClick={() => setHelp(true)}>Get sign-in help</button></footer>}
    {help && <Modal title="Account help" eyebrow="" onClose={() => setHelp(false)}><div className="modal-body">
      <p>Your school office can send an invitation or help recover your account. Sign in using the email address your school has on file.</p>
      {!liveSupabase && <p className="muted">This preview runs locally using fictional records.</p>}
    </div></Modal>}
  </div>;
}
