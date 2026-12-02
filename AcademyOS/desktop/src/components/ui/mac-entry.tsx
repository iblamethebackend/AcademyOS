'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useSyncExternalStore, type ReactNode} from 'react';
import {CalendarCheck, CircleHelp, LoaderCircle, MessagesSquare, ShieldCheck, Wallet} from 'lucide-react';
import {BrandMark} from '../brand';
import {useTheme} from '../theme-toggle';
import {AppearanceSwitch, TrafficLights} from './mac-chrome';
import './mac-entry.css';

type WindowSize = 'sm' | 'md' | 'lg' | 'split';

/**
 * A single macOS window floating on the wallpaper. Close returns to the home page;
 * minimise has no meaning for a single window and stays inactive; zoom toggles full screen.
 */
export function EntryWindow({title, children, size = 'md', sidebar, toolbarEnd, closeHref = '/', className = '', label}: {
  title: string;
  children: ReactNode;
  size?: WindowSize;
  sidebar?: ReactNode;
  toolbarEnd?: ReactNode;
  closeHref?: string;
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  return <section className={'mac-entry-window ' + className} data-size={size} data-sidebar={!!sidebar} aria-label={label ?? title}>
    <TrafficLights className="mac-entry-lights" closeLabel="Close window and go to the home page" onClose={() => router.push(closeHref)}/>
    {sidebar && <aside className="mac-entry-sidebar" aria-label="About AcademyOS">{sidebar}</aside>}
    <div className="mac-entry-pane">
      <header className="mac-entry-toolbar">
        <span className="mac-entry-title">{title}</span>
        {toolbarEnd && <div className="mac-entry-toolbar-end">{toolbarEnd}</div>}
      </header>
      <div className="mac-entry-content">{children}</div>
    </div>
  </section>;
}

/** Navigation rendered as a macOS segmented control. */
export function EntrySegmented({label, items, current}: {
  label: string;
  items: readonly {href: string; label: string}[];
  current: string;
}) {
  return <nav className="mac-segmented" aria-label={label}>
    {items.map(item => <Link key={item.href} href={item.href} className="mac-segment" aria-current={item.href === current ? 'page' : undefined}>
      {item.label}
    </Link>)}
  </nav>;
}

export const accountSegments = [
  {href: '/login', label: 'Sign in'},
  {href: '/signup', label: 'Create account'},
] as const;

export const schoolSegments = [
  {href: '/register-school', label: 'Register a school'},
  {href: '/signup/join', label: 'Join a school'},
] as const;

/** macOS help button: a round “?” in the toolbar. */
export function EntryHelpButton({onClick, label = 'Account help'}: {onClick: () => void; label?: string}) {
  return <button type="button" className="mac-help-button" aria-label={label} title={label} onClick={onClick}>
    <CircleHelp size={17} strokeWidth={1.8} aria-hidden="true"/>
  </button>;
}

export function EntryLocalBadge() {
  return <span className="mac-entry-badge" title="This preview runs in your browser with fictional records.">Local preview</span>;
}

const noSubscription = () => () => {};
/**
 * False on the server and during hydration, true once React owns the page. Submit buttons
 * stay disabled until then so an early click can never trigger a native form post.
 */
export function useHydrated() {
  return useSyncExternalStore(noSubscription, () => true, () => false);
}

/** macOS-style indeterminate spinner for push buttons. */
export function MacSpinner({size = 15}: {size?: number}) {
  return <LoaderCircle className="mac-spinner" size={size} strokeWidth={2.2} aria-hidden="true"/>;
}

/** Small print under the window. */
export function EntryFootnote({onHelp}: {onHelp?: () => void}) {
  return <footer className="mac-entry-footnote">
    <span>© {new Date().getFullYear()} AcademyOS</span>
    <Link href="/privacy">Privacy</Link>
    <Link href="/terms">Terms</Link>
    <Link href="/book-a-demo">Book a demo</Link>
    {onHelp && <button type="button" onClick={onHelp}>Sign-in help</button>}
  </footer>;
}

const features = [
  {label: 'Attendance and timetables', icon: CalendarCheck, tone: 'blue'},
  {label: 'Admissions and fees', icon: Wallet, tone: 'green'},
  {label: 'Parent and staff messages', icon: MessagesSquare, tone: 'orange'},
  {label: 'School-managed access', icon: ShieldCheck, tone: 'purple'},
] as const;

/** Frosted sidebar used by the sign-in and account windows. */
export function EntrySidebar() {
  return <div className="mac-entry-sidebar-body">
    <Link href="/" className="mac-entry-brand" aria-label="AcademyOS home"><BrandMark/><span>AcademyOS</span></Link>
    <p className="mac-entry-sidebar-lede">Your school.<br/>One connected system.</p>
    <p className="mac-entry-sidebar-copy">Run the school day, from the front office to the classroom, in one workspace.</p>
    <h2 className="mac-entry-sidebar-heading">Included</h2>
    <ul className="mac-entry-source-list">
      {features.map(({label, icon: Icon, tone}) => <li key={label}>
        <span className="mac-entry-source-icon" data-tone={tone}><Icon size={14} strokeWidth={2} aria-hidden="true"/></span>{label}
      </li>)}
    </ul>
    <figure className="mac-entry-sample" aria-label="Illustrative sample: attendance today 98 percent">
      <figcaption>Sample school · Today</figcaption>
      <div><strong>98%</strong><span>attendance</span></div>
      <svg viewBox="0 0 100 28" fill="none" aria-hidden="true"><path d="M2 24L18 20L32 22L47 12L63 15L79 7L98 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </figure>
  </div>;
}

/**
 * Wallpaper scene with a slim macOS menu bar, for entry pages without the public navbar.
 */
export function EntryScene({children, menuEnd, className = ''}: {children: ReactNode; menuEnd?: ReactNode; className?: string}) {
  const {theme, toggleTheme} = useTheme();
  return <div className={'app-entry mac-entry ' + className} data-theme={theme}>
    <header className="mac-entry-menubar">
      <Link href="/" className="mac-entry-menubar-brand" aria-label="AcademyOS home"><BrandMark/><span>AcademyOS</span></Link>
      <nav className="mac-entry-menubar-links" aria-label="AcademyOS">
        <Link href="/">Home</Link>
        <Link href="/book-a-demo">Book a demo</Link>
      </nav>
      <div className="mac-entry-menubar-end">
        {menuEnd}
        <AppearanceSwitch theme={theme} onToggle={toggleTheme}/>
      </div>
    </header>
    {children}
  </div>;
}
