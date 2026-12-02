'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useSyncExternalStore, type ReactNode} from 'react';
import {BookOpen, Building2, CircleHelp, KeyRound, LayoutGrid, LoaderCircle, MailCheck, Users, type LucideIcon} from 'lucide-react';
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

type AsideItem = {icon: LucideIcon; title: string; detail: string};

/**
 * Supporting column beside an entry window on wide screens (below it on phones):
 * one display line, a short lede and a Settings-style grouped list that answers the
 * question a visitor has on this page. It is placed after the window in the DOM so
 * keyboard and screen-reader users reach the form first.
 */
export function EntryAside({label, display, lede, listTitle, items, children}: {
  label: string;
  display: ReactNode;
  lede: ReactNode;
  listTitle: string;
  items: readonly AsideItem[];
  children?: ReactNode;
}) {
  return <aside className="mac-entry-aside" aria-label={label}>
    <p className="mac-entry-display">{display}</p>
    <p className="mac-entry-lede">{lede}</p>
    <div className="mac-entry-group">
      <h2 className="mac-entry-group-title">{listTitle}</h2>
      <ul role="list">
        {items.map(({icon: Icon, title, detail}) => <li key={title}>
          <span className="mac-entry-group-icon" aria-hidden="true"><Icon size={16} strokeWidth={1.9}/></span>
          <span className="mac-entry-group-text"><strong>{title}</strong><span>{detail}</span></span>
        </li>)}
      </ul>
    </div>
    {children && <div className="mac-entry-aside-foot">{children}</div>}
  </aside>;
}

export const signInDestinations: readonly AsideItem[] = [
  {icon: Building2, title: 'Owners and administrators', detail: 'Open the school workspace'},
  {icon: BookOpen, title: 'Teachers', detail: 'Go straight to your classes'},
  {icon: Users, title: 'Parents and guardians', detail: 'Open the family portal'},
  {icon: LayoutGrid, title: 'More than one role', detail: 'Choose a workspace after you sign in'},
];

export const signUpSteps: readonly AsideItem[] = [
  {icon: MailCheck, title: 'Verify your email', detail: 'Enter the six-digit code we send you'},
  {icon: KeyRound, title: 'Join your school', detail: 'Use the invite code your school shared'},
  {icon: Building2, title: 'Or register a new school', detail: 'You become its owner and invite your team'},
];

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
