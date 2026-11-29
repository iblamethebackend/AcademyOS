'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { Brand } from '../brand';
import { DemoSignOut } from '../demo-session-gate';
import { DashIcon as Icon } from '../dashboard-icons';
import { ThemeToggle } from '../theme-toggle';
import { resources } from './marketing-catalog';
import { useLandingAccount, type LandingAccount } from './use-landing-account';
import './public-navbar.css';

const announcementText = process.env.NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT?.trim();
const announcementLink = process.env.NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT_URL?.trim();
const announcement = announcementText ? {
  text: announcementText,
  href: announcementLink && /^(\/(?!\/)|https:\/\/)/.test(announcementLink) ? announcementLink : undefined,
} : undefined;

const destinations = [
  { label: 'Product', href: '/#platform-demo' },
  { label: 'Solutions', href: '/#solutions' },
  { label: 'Pricing', href: '/pricing' },
];
const resourceLinks = resources.filter(page => page.path !== 'pricing');
const supportPaths = new Set(['faq', 'contact', 'about', 'legal']);
const resourceGroups = [
  { label: 'Guides & tools', pages: resourceLinks.filter(page => !supportPaths.has(page.path)) },
  { label: 'Company & support', pages: resourceLinks.filter(page => supportPaths.has(page.path)) },
];

export function PublicNavbar({ theme, toggleTheme, account, initialAccount }: {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  account?: LandingAccount;
  initialAccount?: LandingAccount;
}) {
  const path = usePathname();
  const detectedAccount = useLandingAccount(!account, initialAccount);
  const { loading, destination, profile } = account ?? detectedAccount;
  const signedIn = Boolean(destination && destination !== '/login');
  const initials = profile?.name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase() ||
    profile?.email?.charAt(0).toLocaleUpperCase() || 'A';
  const id = useId();
  const header = useRef<HTMLElement>(null);
  const announcementElement = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const resourcesList = useRef<HTMLDivElement>(null);
  const accountMenu = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [failedImage, setFailedImage] = useState('');
  const [resourceFocus, setResourceFocus] = useState<'first' | 'last' | null>(null);

  function dismiss() {
    setMenuOpen(false);
    setResourcesOpen(false);
    setAccountOpen(false);
    setResourceFocus(null);
  }

  useEffect(() => {
    const navbar = header.current;
    if (!navbar) return;
    const { dataset } = navbar;
    let previous = Math.max(0, window.scrollY);
    let scrolled = previous >= 80;
    let hidden = false;
    let frame = 0;
    dataset.scrolled = String(scrolled);
    dataset.scrollHidden = 'false';

    function update() {
      frame = 0;
      const position = Math.max(0, window.scrollY);
      const pastTop = position >= 80;
      const delta = position - previous;
      if (pastTop !== scrolled) {
        scrolled = pastTop;
        dataset.scrolled = String(scrolled);
      }
      if (pastTop && Math.abs(delta) < 8) return;
      previous = position;
      const hide = pastTop && delta > 0;
      if (hide !== hidden) {
        hidden = hide;
        dataset.scrollHidden = String(hidden);
      }
    }

    function onScroll() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const element = header.current;
    const banner = announcementElement.current;
    if (!element || !banner) return;
    const measure = () => element.style.setProperty('--nav-announcement-height', `calc(${banner.offsetHeight}px + var(--nav-gap))`);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(banner);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const root = document.documentElement;
    const previousGutter = root.style.scrollbarGutter;
    const previousOverflow = root.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previousOverflow;
      root.style.scrollbarGutter = previousGutter;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen && !resourcesOpen && !accountOpen) return;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!header.current?.contains(target)) {
        dismiss();
      } else if (resourcesOpen && !resourcesButton.current?.parentElement?.contains(target)) {
        setResourcesOpen(false);
        setResourceFocus(null);
      }
      if (accountOpen && !accountMenu.current?.contains(target)) setAccountOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    const desktop = matchMedia('(width > 1080px)');
    desktop.addEventListener('change', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside);
      desktop.removeEventListener('change', dismiss);
    };
  }, [menuOpen, resourcesOpen, accountOpen]);

  useEffect(() => {
    if (menuOpen) nav.current?.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
  }, [menuOpen]);

  function focusResource(edge: 'first' | 'last') {
    const links = resourcesList.current?.querySelectorAll<HTMLAnchorElement>('a');
    links?.[edge === 'first' ? 0 : links.length - 1]?.focus();
  }

  useEffect(() => {
    if (resourcesOpen && resourceFocus) focusResource(resourceFocus);
  }, [resourcesOpen, resourceFocus]);

  const showGuestActions = !signedIn && !loading;
  const cta = showGuestActions && <Link href="/signup" className="public-navbar-cta" aria-current={path === '/signup' ? 'page' : undefined}>
    <span>Get Started</span><Icon name="arrow" size={15}/>
  </Link>;
  const bookDemo = <Link className="public-navbar-link public-navbar-demo" href="/book-a-demo" aria-current={path === '/book-a-demo' ? 'page' : undefined}><Icon name="calendar" size={16}/>Book a Demo</Link>;
  const login = <Link className="public-navbar-link public-navbar-login" href="/login" aria-current={path === '/login' ? 'page' : undefined}>Log in</Link>;

  return <header className="public-navbar" data-theme={theme} ref={header} data-menu-open={menuOpen} data-resources-open={resourcesOpen} data-account-open={accountOpen} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss();
  }} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    if (accountOpen) {
      event.preventDefault();
      setAccountOpen(false);
      accountButton.current?.focus();
    } else if (resourcesOpen) {
      event.preventDefault();
      setResourcesOpen(false);
      setResourceFocus(null);
      resourcesButton.current?.focus();
    } else if (menuOpen) {
      event.preventDefault();
      dismiss();
      menuButton.current?.focus();
    }
  }} onClick={event => {
    if ((event.target as Element).closest('a')) {
      if (menuOpen) menuButton.current?.focus({ preventScroll: true });
      dismiss();
    }
  }}>
    <div className="public-navbar-float">
    {announcement && <div ref={announcementElement} className="public-announcement">
      {announcement.href ? <Link href={announcement.href}>{announcement.text}<Icon name="arrow" size={14}/></Link> : <span>{announcement.text}</span>}
    </div>}
    <div className="public-navbar-row">
      <nav ref={nav} className="public-navbar-navigation" aria-label="Main navigation" id={`${id}-navigation`} data-lenis-prevent>
        <div className="public-navbar-destinations">
          {destinations.map(item => <Link className="public-navbar-link" key={item.href} href={item.href} aria-current={item.href === path ? 'page' : undefined}>{item.label}</Link>)}
          <div className="public-navbar-group" onBlur={event => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
              setResourcesOpen(false);
              setResourceFocus(null);
            }
          }}>
            <button ref={resourcesButton} type="button" className="public-navbar-link" data-current={resourceLinks.some(page => path === '/' + page.path)} aria-haspopup="menu" aria-expanded={resourcesOpen} aria-controls={`${id}-resources`}
              onClick={event => {
                setResourcesOpen(!resourcesOpen);
                setResourceFocus(!resourcesOpen && event.detail === 0 ? 'first' : null);
              }} onKeyDown={event => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                event.preventDefault();
                const edge = event.key === 'ArrowDown' ? 'first' : 'last';
                if (resourcesOpen) focusResource(edge);
                else { setResourcesOpen(true); setResourceFocus(edge); }
              }}>Resources<Icon name="down" size={13}/></button>
            <div ref={resourcesList} id={`${id}-resources`} className="public-navbar-resources" role="menu" aria-label="Resources" hidden={!resourcesOpen} onKeyDown={event => {
              if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault();
                focusResource(event.key === 'Home' ? 'first' : 'last');
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const links = Array.from(event.currentTarget.querySelectorAll('a'));
                const index = links.indexOf(document.activeElement as HTMLAnchorElement);
                const step = event.key === 'ArrowDown' ? 1 : -1;
                links[(index + step + links.length) % links.length]?.focus();
              }
            }}>
              {resourceGroups.map(group => <div key={group.label} role="group" aria-label={group.label} className="public-navbar-resource-column">
                <span className="public-navbar-resource-title" aria-hidden="true">{group.label}</span>
                {group.pages.map(page => <Link key={page.path} href={'/' + page.path} role="menuitem" tabIndex={-1} aria-current={path === '/' + page.path ? 'page' : undefined}>
                  <Icon name={page.icon === 'document' ? 'file' : page.icon} size={16}/>{page.label}
                </Link>)}
              </div>)}
            </div>
          </div>
          <div className="public-navbar-theme"><span aria-hidden="true">Dark mode</span><ThemeToggle theme={theme} onToggle={toggleTheme}/></div>
        </div>
        {showGuestActions && <div className="public-navbar-mobile-actions">{bookDemo}{login}{cta}</div>}
      </nav>
      <div className="public-navbar-brand"><Brand compact href="/"/></div>
      <div className="public-navbar-actions">
        {showGuestActions && <div className="public-navbar-desktop-actions">{bookDemo}<span className="public-navbar-divider" aria-hidden="true"/>{login}</div>}
        {loading && <span className="public-navbar-account-placeholder" aria-hidden="true"/>}
        {signedIn && destination ? <div className="public-navbar-account" ref={accountMenu} onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setAccountOpen(false);
        }}>
          <button type="button" ref={accountButton} className="public-navbar-avatar"
            aria-label="Your account" aria-expanded={accountOpen} aria-controls={`${id}-account`} onClick={() => {
              const opening = !accountOpen;
              dismiss();
              setAccountOpen(opening);
            }}>
            <span className="public-navbar-avatar-inner" aria-hidden="true">
              {profile?.imageUrl && failedImage !== profile.imageUrl
                ? <img src={profile.imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailedImage(profile.imageUrl)}/>
                : initials}
            </span>
          </button>
          <div id={`${id}-account`} className="public-navbar-account-panel" hidden={!accountOpen}>
            <div className="public-navbar-account-identity">
              <strong>{profile?.name || 'Your account'}</strong>
              {profile?.email && <span>{profile.email}</span>}
            </div>
            <Link className="public-navbar-link" href={path === '/register-school' && destination === '/dashboard' ? path : destination}>
              {path === '/register-school' || destination === '/register-school' ? 'School setup' : 'Go to dashboard'}
              <Icon name="arrow" size={15}/>
            </Link>
            <DemoSignOut className="public-navbar-link" showProgress/>
          </div>
        </div> : cta}
        <button type="button" ref={menuButton} className="public-navbar-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-controls={`${id}-navigation`} aria-expanded={menuOpen} onClick={() => { const opening = !menuOpen; dismiss(); setMenuOpen(opening); }}><Icon name={menuOpen ? 'close' : 'menu'} size={21}/></button>
      </div>
    </div>
    </div>
  </header>;
}
