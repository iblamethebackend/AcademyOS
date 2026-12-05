'use client';

import { useState, type ReactNode } from 'react';
import { SchoolRegistrationForm } from './school-registration-form';
import { PreregistrationForm } from './preregistration-form';
import { liveSupabase } from '@/shared/lib/supabase/config';
import { LiveLoginForm, LiveResetPasswordForm, LiveJoinForm } from './live-auth';
import { SignupForm } from './signup-form';
import { Modal } from '@/shared/ui/primitives';
import { useTheme } from '@/shared/ui/theme-toggle';
import { PublicNavbar } from '@/features/site/components/landing/public-navbar';
import { SignupVerificationResult } from './signup-email-verification';
import Link from 'next/link';
import { EntryAside, EntryFootnote, EntryHelpButton, EntryLocalBadge, EntrySegmented, EntryWindow, accountSegments, schoolSegments, signInDestinations, signUpSteps } from '@/shared/ui/mac-entry';
import type {Registration} from '@/features/account/lib/school-registration';
import '@/app/login/login.css';

type Variant = 'login' | 'signup' | 'account-signup' | 'register-school' | 'reset-password' | 'signup-paused' | 'signup-result';
const windowTitles: Record<Variant, string> = {
  login: 'Sign in',
  signup: 'Join your school',
  'account-signup': 'Create account',
  'register-school': 'Register your school',
  'reset-password': 'Reset password',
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
  const initialAccount = registrationAccount ? {
    loading: false,
    destination: '/register-school',
    profile: { name: registrationAccount.ownerName, email: registrationAccount.email, imageUrl: '' },
  } : undefined;
  const accountWindow = variant === 'login' || variant === 'account-signup';
  const schoolChoice = variant === 'register-school' || variant === 'signup';
  // The setup assistant carries its school switch in the toolbar, like a macOS window.
  const setupChoice = variant === 'register-school' && !registrationAccount && !accountContent;
  const size = accountWindow ? 'md' : variant === 'register-school' ? 'lg' : variant === 'signup-result' ? 'sm' : 'md';
  const layout = accountWindow ? 'aside' : variant === 'register-school' ? 'setup' : 'single';

  let content: ReactNode;
  if (variant === 'login') content = accountContent ?? <LiveLoginForm/>;
  else if (variant === 'account-signup') content = accountContent ?? <LiveLoginForm signUp pendingSignupEmail={pendingSignupEmail} signupBlocked={signupBlocked} inviteCode={inviteCode} inviteUnavailable={inviteUnavailable} expiredSignupLink={expiredSignupLink}/>;
  else if (variant === 'register-school') content = accountContent ?? <SchoolRegistrationForm account={registrationAccount}/>;
  else if (variant === 'signup') content = liveSupabase ? <LiveJoinForm/> : <SignupForm/>;
  else if (variant === 'signup-result') content = <SignupVerificationResult verified={signupVerified}/>;
  else if (variant === 'signup-paused') content = <PreregistrationForm available={preregistrationAvailable}/>;
  else content = <LiveResetPasswordForm/>;

  return <div data-theme={theme} data-entry-variant={variant} className="app-entry mac-entry academy-auth">
    <PublicNavbar theme={theme} toggleTheme={toggleTheme} initialAccount={initialAccount}/>
    <main className="mac-entry-stage" id="main" data-layout={layout}>
      <EntryWindow title={windowTitles[variant]} size={size}
        toolbarEnd={<>{setupChoice && <EntrySegmented label="Get started" items={schoolSegments} current="/register-school"/>}{!liveSupabase && <EntryLocalBadge/>}<EntryHelpButton onClick={() => setHelp(true)}/></>}>
        {accountWindow && <EntrySegmented label="Account" items={accountSegments} current={variant === 'login' ? '/login' : '/signup'}/>}
        {schoolChoice && !setupChoice && !registrationAccount && <EntrySegmented label="Get started" items={schoolSegments} current={variant === 'signup' ? '/signup/join' : '/register-school'}/>}
        {content}
      </EntryWindow>
      {variant === 'login' && <EntryAside label="Where signing in takes you" display="Sign in once. Start where you work."
        lede="AcademyOS opens the workspace that matches your role at your school." listTitle="Where you’ll land" items={signInDestinations}>
        <p>Invited by your school? Open the link in your invitation email, or <Link href="/signup">create an account</Link> with the email it was sent to.</p>
      </EntryAside>}
      {variant === 'account-signup' && <EntryAside label="What happens after you sign up" display="Your account first. Your school next."
        lede="Use the email your school has on file. Verifying it takes one code." listTitle="After you continue" items={signUpSteps}>
        <p>Not ready to set up? <Link href="/book-a-demo">Book a demo</Link> and we’ll walk your team through it.</p>
      </EntryAside>}
      <EntryFootnote onHelp={() => setHelp(true)}/>
    </main>
    {help && <Modal title="Account help" eyebrow="" onClose={() => setHelp(false)}><div className="modal-body">
      <p>Your school office can send you an invitation or help you recover your account. Sign in with the email address your school has on file.</p>
      <p>Setting up a new school? Register it and you’ll become its owner. Want a walkthrough first? <a href="/book-a-demo">Book a demo</a>.</p>
      {!liveSupabase && <p className="muted">This preview runs in your browser with fictional records, and preview schools stay on this device.</p>}
    </div></Modal>}
  </div>;
}
