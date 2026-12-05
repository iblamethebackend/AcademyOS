'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {AnimatePresence, motion, useMotionValueEvent, useScroll} from 'motion/react';
import {
  ArrowRight, BookOpen, Check, ChevronDown, CircleCheck, Coins, FileText, GitCompare, Info, LayoutDashboard, LayoutGrid,
  Mail, Menu, MessageCircle, MonitorPlay, ShieldCheck, X, type LucideIcon,
} from 'lucide-react';
import {useEffect, useId, useRef, useState, type KeyboardEvent} from 'react';
import {BrandMark, BrandWordmark} from '@/shared/ui/brand';
import {DemoSignOut} from '@/features/account/components/demo-session-gate';
import {AppearanceSwitch} from '@/shared/ui/mac-chrome';
import {resources} from './marketing-catalog';
import {useLandingAccount, type LandingAccount} from './use-landing-account';
import './public-navbar.css';

const announcementText = process.env.NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT?.trim();
const announcementLink = process.env.NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT_URL?.trim();
const announcement = announcementText ? {
  text: announcementText,
  href: announcementLink && /^(\/(?!\/)|https:\/\/)/.test(announcementLink) ? announcementLink : undefined,
} : undefined;

const destinations = [
  {label: 'Product', href: '/#product'},
  {label: 'How it works', href: '/#how-it-works'},
  {label: 'Pricing', href: '/pricing'},
];

const iconFor: Record<string, LucideIcon> = {
  'how-it-works': LayoutGrid, faq: MessageCircle, blog: BookOpen, compare: GitCompare, 'tools/readiness-check': CircleCheck,
  'platform/school-report': FileText, contact: Mail, about: Info, legal: ShieldCheck, pricing: Coins,
};
const page = (path: string) => resources.find(item => item.path === path);
const resourceGroups = [
  {label: 'Explore', items: [{href: '/platform/try-now', label: 'Try the sample school', icon: MonitorPlay}]},
  {label: 'Guides & tools', items: ['how-it-works', 'blog', 'compare', 'tools/readiness-check', 'platform/school-report', 'faq']
    .map(path => ({href: '/' + path, label: page(path)?.label ?? path, icon: iconFor[path] ?? FileText}))},
  {label: 'Company', items: ['about', 'contact', 'legal'].map(path => ({href: '/' + path, label: page(path)?.label ?? path, icon: iconFor[path] ?? Info}))},
];
const resourcePaths = resourceGroups.flatMap(group => group.items.map(item => item.href));
const menuSpring = {type: 'spring', stiffness: 420, damping: 32, mass: 0.8} as const;

export function PublicNavbar({theme, toggleTheme, account, initialAccount}: {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  account?: LandingAccount;
  initialAccount?: LandingAccount;
}) {
  const path = usePathname();
  const detectedAccount = useLandingAccount(!account, initialAccount);
  const {loading, destination, profile} = account ?? detectedAccount;
  const signedIn = Boolean(destination && destination !== '/login');
  const initials = profile?.name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase() ||
    profile?.email?.charAt(0).toLocaleUpperCase() || 'A';
  const id = useId();
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const resourcesMenu = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [failedImage, setFailedImage] = useState('');
  const [focusEdge, setFocusEdge] = useState<'first' | 'last' | null>(null);
  const previous = useRef(0);
  const {scrollY} = useScroll();

  useMotionValueEvent(scrollY, 'change', value => {
    const node = header.current;
    if (!node) return;
    const delta = value - previous.current;
    node.dataset.scrolled = String(value > 12);
    if (Math.abs(delta) > 6) {
      node.dataset.scrollHidden = String(value > 160 && delta > 0);
      previous.current = value;
    }
  });

  function dismiss() {
    setMenuOpen(false);
    setResourcesOpen(false);
    setAccountOpen(false);
    setFocusEdge(null);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const root = document.documentElement;
    const before = {overflow: root.style.overflow, gutter: root.style.scrollbarGutter};
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
    root.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>('a,button')?.focus({preventScroll: true}));
    return () => {
      cancelAnimationFrame(frame);
      root.style.overflow = before.overflow;
      root.style.scrollbarGutter = before.gutter;
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen && !resourcesOpen && !accountOpen) return;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!header.current?.contains(target)) dismiss();
      else {
        if (resourcesOpen && !resourcesMenu.current?.contains(target) && !resourcesButton.current?.contains(target)) setResourcesOpen(false);
        if (accountOpen && !accountButton.current?.parentElement?.contains(target)) setAccountOpen(false);
      }
    }
    const desktop = matchMedia('(min-width: 1024px)');
    const onChange = () => setMenuOpen(false);
    document.addEventListener('pointerdown', outside);
    desktop.addEventListener('change', onChange);
    return () => {
      document.removeEventListener('pointerdown', outside);
      desktop.removeEventListener('change', onChange);
    };
  }, [menuOpen, resourcesOpen, accountOpen]);

  useEffect(() => {
    if (!resourcesOpen || !focusEdge) return;
    const frame = requestAnimationFrame(() => {
      const items = resourcesMenu.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]');
      items?.[focusEdge === 'first' ? 0 : items.length - 1]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [resourcesOpen, focusEdge]);

  function menuKeys(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]'));
    const index = items.indexOf(document.activeElement as HTMLAnchorElement);
    const moves: Record<string, number> = {ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1};
    if (event.key === 'Tab') { setResourcesOpen(false); return; }
    if (!(event.key in moves)) return;
    event.preventDefault();
    items[(moves[event.key] + items.length) % items.length]?.focus();
  }

  const showGuestActions = !signedIn && !loading;
  const current = (href: string) => href === path ? 'page' as const : undefined;
  const resourceItems = (variant: 'menu' | 'sheet') => resourceGroups.map((group, groupIndex) => <div key={group.label} role={variant === 'menu' ? 'group' : undefined}
    aria-labelledby={variant === 'menu' ? `${id}-${variant}-${groupIndex}` : undefined} className="pn-menu-group">
    {variant === 'menu' && groupIndex > 0 && <span className="pn-menu-separator" role="separator"/>}
    <span className="pn-menu-heading" id={`${id}-${variant}-${groupIndex}`}>{group.label}</span>
    {group.items.map(({href, label, icon: Icon}) => <Link key={href} href={href} role={variant === 'menu' ? 'menuitem' : undefined}
      tabIndex={variant === 'menu' ? -1 : undefined} aria-current={current(href)} className="pn-menu-item">
      {variant === 'menu' && <span className="pn-menu-check" aria-hidden="true">{href === path && <Check size={13} strokeWidth={2.8}/>}</span>}
      <Icon size={15} strokeWidth={2} aria-hidden="true" className="pn-menu-icon"/>
      <span>{label}</span>
    </Link>)}
  </div>);

  return <header className="public-navbar" data-theme={theme} ref={header} data-menu-open={menuOpen} data-scrolled="false" data-scroll-hidden="false"
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      if (accountOpen) { event.preventDefault(); setAccountOpen(false); accountButton.current?.focus(); }
      else if (resourcesOpen) { event.preventDefault(); setResourcesOpen(false); resourcesButton.current?.focus(); }
      else if (menuOpen) { event.preventDefault(); setMenuOpen(false); menuButton.current?.focus(); }
    }}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss(); }}
    onClick={event => { if ((event.target as Element).closest('a')) dismiss(); }}>
    <div className="pn-float">
      {announcement && <div className="pn-announcement">
        {announcement.href ? <Link href={announcement.href}>{announcement.text}<ArrowRight size={14} aria-hidden="true"/></Link> : <span>{announcement.text}</span>}
      </div>}
      <div className="pn-bar">
        <Link href="/" className="pn-brand" aria-label="AcademyOS home"><BrandMark/><BrandWordmark/></Link>

        <nav className="pn-links" aria-label="Main">
          {destinations.map(item => <Link key={item.href} href={item.href} className="pn-link" aria-current={current(item.href)}>{item.label}</Link>)}
          <div className="pn-resources">
            <button ref={resourcesButton} type="button" className="pn-link" aria-haspopup="menu" aria-expanded={resourcesOpen} aria-controls={`${id}-resources`}
              data-current={resourcePaths.includes(path)}
              onClick={event => { setAccountOpen(false); setResourcesOpen(!resourcesOpen); setFocusEdge(!resourcesOpen && event.detail === 0 ? 'first' : null); }}
              onKeyDown={event => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                event.preventDefault();
                setResourcesOpen(true);
                setFocusEdge(event.key === 'ArrowDown' ? 'first' : 'last');
              }}>
              Resources<ChevronDown size={14} strokeWidth={2.4} aria-hidden="true" className="pn-caret"/>
            </button>
            <AnimatePresence>
              {resourcesOpen && <motion.div ref={resourcesMenu} id={`${id}-resources`} role="menu" aria-label="Resources" className="pn-menu pn-resources-menu"
                initial={{opacity: 0, scale: 0.96, y: -6}} animate={{opacity: 1, scale: 1, y: 0}} exit={{opacity: 0, scale: 0.98, transition: {duration: 0.12}}}
                transition={menuSpring} onKeyDown={menuKeys}>
                {resourceItems('menu')}
              </motion.div>}
            </AnimatePresence>
          </div>
        </nav>

        <div className="pn-actions">
          <span className="pn-appearance"><AppearanceSwitch theme={theme} onToggle={toggleTheme}/></span>
          {showGuestActions && <>
            <Link href="/login" className="pn-link pn-login" aria-current={current('/login')}>Log in</Link>
            <Link href="/book-a-demo" className="pn-btn pn-demo" data-tone="glass" aria-current={current('/book-a-demo')}>Book a demo</Link>
            <Link href="/signup" className="pn-btn pn-start" data-tone="primary" aria-current={current('/signup')}>Get started</Link>
          </>}
          {loading && <span className="pn-account-placeholder" aria-hidden="true"/>}
          {signedIn && destination && <div className="pn-account">
            <button type="button" ref={accountButton} className="pn-avatar" aria-label="Your account" aria-haspopup="true" aria-expanded={accountOpen} aria-controls={`${id}-account`}
              onClick={() => { const opening = !accountOpen; dismiss(); setAccountOpen(opening); }}>
              {profile?.imageUrl && failedImage !== profile.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={profile.imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailedImage(profile.imageUrl)}/>
                : <span aria-hidden="true">{initials}</span>}
            </button>
            <AnimatePresence>
              {accountOpen && <motion.div id={`${id}-account`} className="pn-menu pn-account-menu" initial={{opacity: 0, scale: 0.96, y: -6}} animate={{opacity: 1, scale: 1, y: 0}}
                exit={{opacity: 0, transition: {duration: 0.12}}} transition={menuSpring}>
                <div className="pn-account-identity"><strong>{profile?.name || 'Your account'}</strong>{profile?.email && <span>{profile.email}</span>}</div>
                <span className="pn-menu-separator" role="separator"/>
                <Link className="pn-menu-item" href={path === '/register-school' && destination === '/dashboard' ? path : destination}>
                  <LayoutDashboard size={15} aria-hidden="true" className="pn-menu-icon"/>
                  <span>{path === '/register-school' || destination === '/register-school' ? 'School setup' : 'Go to dashboard'}</span>
                </Link>
                <DemoSignOut className="pn-menu-item pn-signout" showProgress/>
              </motion.div>}
            </AnimatePresence>
          </div>}
          <button type="button" ref={menuButton} className="pn-toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-controls={`${id}-sheet`} aria-expanded={menuOpen} onClick={() => { const opening = !menuOpen; dismiss(); setMenuOpen(opening); }}>
            <AnimatePresence initial={false} mode="wait">
              <motion.span key={menuOpen ? 'x' : 'menu'} initial={{rotate: -45, opacity: 0}} animate={{rotate: 0, opacity: 1}} exit={{rotate: 45, opacity: 0}} transition={{duration: 0.15}}>
                {menuOpen ? <X size={20} strokeWidth={2.2}/> : <Menu size={20} strokeWidth={2.2}/>}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && <motion.div ref={sheet} id={`${id}-sheet`} className="pn-sheet" data-lenis-prevent
          initial={{opacity: 0, y: -12, scale: 0.98}} animate={{opacity: 1, y: 0, scale: 1}} exit={{opacity: 0, y: -8, scale: 0.98, transition: {duration: 0.15}}} transition={menuSpring}>
          <nav aria-label="Mobile" className="pn-sheet-links">
            {destinations.map(item => <Link key={item.href} href={item.href} className="pn-sheet-link" aria-current={current(item.href)}>{item.label}</Link>)}
          </nav>
          <div className="pn-sheet-resources">{resourceItems('sheet')}</div>
          <div className="pn-sheet-foot">
            <span className="pn-sheet-appearance"><span>Appearance</span><AppearanceSwitch theme={theme} onToggle={toggleTheme}/></span>
            {showGuestActions && <div className="pn-sheet-ctas">
              <Link href="/login" className="pn-btn" data-tone="glass">Log in</Link>
              <Link href="/book-a-demo" className="pn-btn" data-tone="glass">Book a demo</Link>
              <Link href="/signup" className="pn-btn" data-tone="primary">Get started</Link>
            </div>}
          </div>
        </motion.div>}
      </AnimatePresence>
    </div>
  </header>;
}
