'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MotionConfig } from 'motion/react';
import { ChevronDown, Menu, PanelLeft } from 'lucide-react';
import { useEffect, useId, useRef, useSyncExternalStore, useState, type ComponentType, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { dashboardIndicator, dashboardMotionStyles, dashboardTransition } from '@/shared/lib/motion';
import { Brand } from './brand';
import { DashIcon as Icon } from './dashboard-icons';
import { AnimatedBackground } from './motion/animated-background';
import { useTheme } from './theme-toggle';
import { AppearanceSwitch, HistoryControls, TrafficLights } from './mac-chrome';
import '@/shared/styles/workspace-motion.css';

export type WorkspaceLink = {
  id: string;
  label: string;
  icon: string;
  href: string;
  count?: number;
  onSelect?: () => void;
};

export type NavigationSection = {
  id: string;
  label: string;
  icon: string;
  links: WorkspaceLink[];
};

const sidebarKey = 'academyos.workspace-sidebar';
const sidebarEvent = 'academyos-sidebar-change';
const compactQuery = '(width < 768px)';
function isCompact() { return window.matchMedia(compactQuery).matches; }
function subscribeLayout(callback: () => void) {
  const media = window.matchMedia(compactQuery);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}
function readPreference() {
  try { return localStorage.getItem(sidebarKey) === 'collapsed'; } catch { return false; }
}
function subscribe(callback: () => void) {
  window.addEventListener(sidebarEvent, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(sidebarEvent, callback);
    window.removeEventListener('storage', callback);
  };
}

/** A macOS-style window: frosted source-list sidebar, unified toolbar and a scrolling content pane. */
export function ApplicationShell({ label, institution, session, activeId, sections, brandHref = '/', switcher, search, actions,
  contentId = 'application-main', status, children, overlays, scrollRef, link: RouteLink = Link, className = '',
  hideBreadcrumb = false, sessionHref, drawerActions }: {
  label: string;
  institution: string;
  session?: string;
  activeId: string;
  sections: NavigationSection[];
  brandHref?: string;
  switcher?: () => void;
  search?: ReactNode;
  actions?: ReactNode;
  contentId?: string;
  status?: ReactNode;
  children: ReactNode;
  overlays?: ReactNode;
  scrollRef?: RefObject<HTMLDivElement | null>;
  link?: ComponentType<ComponentProps<typeof Link>>;
  className?: string;
  hideBreadcrumb?: boolean;
  sessionHref?: string;
  drawerActions?: ReactNode;
}) {
  const sidebarId = useId();
  const router = useRouter();
  const menuButton = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLElement>(null);
  const { theme, toggleTheme } = useTheme();
  const compact = useSyncExternalStore(subscribeLayout, isCompact, () => false);
  const savedCollapsed = useSyncExternalStore(subscribe, readPreference, () => false);
  const [temporaryCollapse, setTemporaryCollapse] = useState<boolean>();
  const [drawer, setDrawer] = useState(false);
  const [toggledGroups, setToggledGroups] = useState<string[]>([]);
  const section = sections.find(group => group.links.some(item => item.id === activeId)) ?? sections[0];
  const active = section?.links.find(item => item.id === activeId) ?? section?.links[0];
  // Long navigation trees start with only the current group expanded, like a Finder sidebar.
  const linkCount = sections.reduce((total, group) => total + group.links.length, 0);
  const groupOpen = (id: string) => (linkCount <= 24 || id === section?.id) !== toggledGroups.includes(id);
  const collapsed = temporaryCollapse ?? savedCollapsed;
  const drawerOpen = compact && drawer;
  const schoolInitials = institution.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

  useEffect(() => {
    if (!drawerOpen) return;
    rail.current?.querySelector<HTMLAnchorElement>('[aria-current]')?.focus({ preventScroll: true });
    // Escape closes the drawer even when focus has left the shell (e.g. after a tap on the page).
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || (event.target instanceof Element && event.target.closest('dialog'))) return;
      setDrawer(false);
      menuButton.current?.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [drawerOpen]);

  function toggleSidebar() {
    if (compact) {
      setDrawer(value => !value);
      return;
    }
    const next = !collapsed;
    try {
      localStorage.setItem(sidebarKey, next ? 'collapsed' : 'expanded');
      window.dispatchEvent(new Event(sidebarEvent));
    } catch { setTemporaryCollapse(next); }
  }

  function navigate() {
    setDrawer(false);
    if (compact && drawer) menuButton.current?.focus({ preventScroll: true });
  }

  const school = <><span className="app-school-initials" aria-hidden="true">{schoolInitials}</span><span className="app-school-name">{institution}</span></>;
  const academicYear = session && <><Icon name="calendar" size={15}/><span>{session}</span></>;
  const lights = <TrafficLights onClose={() => router.push(brandHref)} closeLabel="Close workspace"
    onMinimize={section ? toggleSidebar : undefined} minimizeLabel={compact ? 'Close sidebar' : collapsed ? 'Show sidebar' : 'Hide sidebar'}/>;

  return <MotionConfig reducedMotion="user" transition={dashboardTransition.base}>
  <div className={`app-shell workspace-ui ${className}`} style={dashboardMotionStyles} data-theme={theme} data-sidebar-collapsed={collapsed} data-sidebar-open={drawerOpen} onKeyDown={event => {
    if (event.key === 'Escape' && drawerOpen && !(event.target instanceof Element && event.target.closest('dialog'))) {
      navigate();
      event.preventDefault();
    }
  }}>
    <a className="skip-link" href={`#${contentId}`}>Skip to workspace</a>
    <div className="mac-window" data-has-nav={!!section}>
      {section && <>
        {drawerOpen && <button type="button" className="app-nav-scrim" aria-label="Dismiss workspace navigation" tabIndex={-1} onClick={navigate}/>}
        <aside className="app-sidebar" id={sidebarId} aria-label={`${label} sidebar`}>
          <div className="mac-sidebar-titlebar">
            {lights}
            <button type="button" className="mac-tool-button mac-sidebar-toggle" aria-label={compact ? 'Close sidebar' : 'Hide sidebar'} aria-controls={sidebarId}
              aria-expanded={compact ? drawer : !collapsed} onClick={toggleSidebar}><PanelLeft size={17} strokeWidth={1.8}/></button>
          </div>
          {switcher
            ? <button type="button" className="app-institution mac-account" aria-haspopup="dialog" title={institution} onClick={() => { navigate(); switcher(); }}>{school}<ChevronDown size={14} aria-hidden="true"/></button>
            : <span className="app-institution mac-account" title={institution}>{school}</span>}
          <nav ref={rail} className="mac-source-list" aria-label="Workspace navigation">
            {sections.map(group => {
              const open = groupOpen(group.id);
              return <div className="mac-source-group" key={group.id} data-current={group.id === section.id || undefined}>
                {sections.length > 1 && <button type="button" className="app-sidebar-group" aria-expanded={open} aria-controls={`${sidebarId}-${group.id}`}
                  onClick={() => setToggledGroups(list => list.includes(group.id) ? list.filter(id => id !== group.id) : [...list, group.id])}>
                  <span>{group.label}</span><ChevronDown size={13} aria-hidden="true"/>
                </button>}
                <div className="app-sidebar-links" id={`${sidebarId}-${group.id}`} hidden={!open}>
                  <AnimatedBackground enableHover value={activeId} transition={dashboardIndicator}>
                  {group.links.map(item => <RouteLink href={item.href} key={item.id} data-id={item.id} onClick={event => {
                    navigate();
                    if (item.onSelect && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); item.onSelect(); }
                  }} aria-current={item.id === activeId ? 'page' : undefined}>
                    <Icon name={item.icon} size={17}/><span>{item.label}</span>{!!item.count && <small aria-label={`${item.count} unread`}>{item.count}</small>}
                  </RouteLink>)}
                  </AnimatedBackground>
                </div>
              </div>;
            })}
          </nav>
          <div className="app-drawer-actions">
            {academicYear && (sessionHref
              ? <RouteLink href={sessionHref} aria-label={`Academic year ${session}`} onClick={navigate}>{academicYear}</RouteLink>
              : <div>{academicYear}</div>)}
            {drawerActions && <div className="app-drawer-shortcuts" onClick={navigate}>{drawerActions}</div>}
          </div>
          <div className="app-sidebar-footer">
            <Brand compact href={brandHref}/>
            <AppearanceSwitch theme={theme} onToggle={toggleTheme}/>
          </div>
        </aside>
      </>}
      <div className="app-workspace" inert={drawerOpen}>
        <header className="app-topbar mac-toolbar">
          <div className="app-top-start">
            {(!section || collapsed || compact) && <span className="mac-toolbar-lights">{lights}</span>}
            {section && <button ref={menuButton} type="button" className="mac-tool-button app-nav-toggle" aria-label={compact ? 'Open sidebar' : 'Show sidebar'} aria-controls={sidebarId}
              aria-expanded={compact ? drawer : !collapsed} onClick={toggleSidebar}>{compact ? <Menu size={18} strokeWidth={1.8}/> : <PanelLeft size={17} strokeWidth={1.8}/>}</button>}
            <HistoryControls/>
            <div className="mac-toolbar-title">
              {section && active
                ? <><strong>{active.label}</strong>{!hideBreadcrumb && section.label !== active.label && <span>{section.label}</span>}</>
                : <Brand compact href={brandHref}/>}
            </div>
          </div>
          {search && <div className="app-global-search">{search}</div>}
          <div className="app-top-actions">
            {status && <span className="app-workspace-status" role="status">{status}</span>}
            {session && (sessionHref
              ? <RouteLink className="app-session" href={sessionHref} aria-label={`Academic year ${session}`}>{academicYear}</RouteLink>
              : <span className="app-session">{academicYear}</span>)}
            {actions}
          </div>
        </header>
        <div className="app-content-scroll" ref={scrollRef}>
          <main id={contentId} tabIndex={-1} className="app-content">{children}</main>
        </div>
      </div>
    </div>
    {overlays}
  </div>
  </MotionConfig>;
}

export function WorkspaceHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="app-page-header">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="app-page-actions">{actions}</div>}
  </header>;
}

export function WorkspaceTabs({ items, label, panelId }: { items: { href: string; label: string; current?: boolean }[]; label: string; panelId: string }) {
  const current = items.findIndex(item => item.current);
  const [focused, setFocused] = useState<number>();

  return <div className="app-page-tabs app-segmented-tabs" role="tablist" aria-label={label}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined); }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="tab"]'));
      const index = tabs.indexOf(event.target as HTMLAnchorElement);
      if (index < 0) return;
      let next: number;
      switch (event.key) {
        case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
        case 'ArrowRight': next = (index + 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        case ' ': event.preventDefault(); tabs[index].click(); return;
        default: return;
      }
      event.preventDefault();
      tabs[next].focus();
    }}>
    <AnimatedBackground value={String(Math.max(0, current))} transition={dashboardIndicator}>
    {items.map((item, index) => <Link key={item.href} data-id={String(index)} href={item.href} id={`${panelId}-tab-${index}`} role="tab" aria-controls={panelId}
      aria-selected={item.current === true} aria-current={item.current ? 'page' : undefined} tabIndex={(focused ?? current) === index ? 0 : -1}
      onFocus={() => setFocused(index)}>{item.label}</Link>)}
    </AnimatedBackground>
  </div>;
}

export function ContextPanel({ title, children }: { title: string; children: ReactNode }) {
  return <details className="app-context-panel" open>
    <summary>{title}<Icon name="down" size={15}/></summary>
    <div className="app-context-body">{children}</div>
  </details>;
}
