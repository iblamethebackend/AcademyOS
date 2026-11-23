'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Brand } from './brand';
import { SchoolRegistrationForm } from './school-registration-form';
import { PreregistrationForm } from './preregistration-form';
import { liveSupabase } from '@/lib/supabase/config';
import { LiveLoginForm, LiveResetPasswordForm, LiveJoinForm } from './live-auth';
import { SignupForm } from './signup-form';
import { Modal } from './ui';
import { ThemeToggle, useTheme } from './theme-toggle';
import { PublicNavbar } from './landing/public-navbar';
import { SignupBrandPanel } from './account-signup-form';

type Variant = 'login' | 'signup' | 'account-signup' | 'register-school' | 'reset-password' | 'signup-paused';
const pageTitles: Record<Variant, string> = {
  login: 'Sign in',
  signup: 'Join your school',
  'account-signup': 'Create your account',
  'register-school': 'Register your school',
  'reset-password': 'Account recovery',
  'signup-paused': 'School registration',
};

export function LoginScreen({ variant = 'login', preregistrationAvailable = false }: {
  variant?: Variant;
  preregistrationAvailable?: boolean;
}) {
  const [help, setHelp] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const isAccountSignup = variant === 'account-signup';
  const entryStyle = isAccountSignup ? ' app-entry--signup' : variant === 'login' ? ' app-entry--signin' : '';
  return <div data-theme={theme} className={'app-entry academy-auth' + entryStyle}>
    {!isAccountSignup && <PublicNavbar theme={theme} toggleTheme={toggleTheme}/>}
    {isAccountSignup ? <main className="account-signup-layout">
      <div className="account-signup-left">
        <header className="account-signup-header">
          <Brand href="/" compact/>
          <div className="account-signup-header-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme}/>
            <p><span>Already have an account? </span><Link href="/login">Sign in</Link></p>
          </div>
        </header>
        <div className="account-signup-form-wrap"><LiveLoginForm signUp/></div>
      </div>
      <SignupBrandPanel/>
    </main> : variant === 'login' ? <main className="app-signin-main"><LiveLoginForm/></main> : <main className="app-entry-main">
      <section className="app-entry-card" data-registration={variant === 'register-school' || variant === 'signup-paused'} aria-label={pageTitles[variant]}>
        {!liveSupabase && variant !== 'signup-paused' && <p className="app-entry-status">Local preview</p>}
        {variant === 'signup-paused' ? <PreregistrationForm available={preregistrationAvailable}/>
          : variant === 'register-school' ? <SchoolRegistrationForm/>
          : variant === 'signup' ? (liveSupabase ? <LiveJoinForm/> : <SignupForm/>)
          : <LiveResetPasswordForm/>}
      </section>
    </main>}
    <footer className="app-entry-footer"><span>{isAccountSignup ? '© 2026 AcademyOS' : 'AcademyOS'}</span><button className="text-button" onClick={() => setHelp(true)}>Get sign-in help</button></footer>
    {help && <Modal title="Account help" eyebrow="" onClose={() => setHelp(false)}><div className="modal-body">
      <p>Your school office can send an invitation or help recover your account. Sign in using the email address your school has on file.</p>
      {!liveSupabase && <p className="muted">This preview runs locally using fictional records.</p>}
    </div></Modal>}
  </div>;
}
