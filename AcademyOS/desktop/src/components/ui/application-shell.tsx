'use client';

import Link from 'next/link';
import { useId, useRef, useSyncExternalStore, useState, type ComponentType, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { Brand } from '../brand';
import { DashIcon as Icon } from '../dashboard-icons';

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
const compactLayout = '(max-width: 760px)';
function isCompact() { return window.matchMedia(compactLayout).matches; }
function subscribeLayout(callback: () => void) {
  const media = window.matchMedia(compactLayout);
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

export function ApplicationShell({ label, institution, session, activeId, sections, brandHref = '/', switcher, search, actions,
  contentId = 'application-main', status, children, overlays, scrollRef, link: RouteLink = Link, className = '' }: {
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
}) {
  const sidebarId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const compact = useSyncExternalStore(subscribeLayout, isCompact, () => false);
  const savedCollapsed = useSyncExternalStore(subscribe, readPreference, () => false);
  const [temporaryCollapse, setTemporaryCollapse] = useState<boolean>();
  const [drawer, setDrawer] = useState(false);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const section = sections.find(group => group.links.some(item => item.id === activeId)) ?? sections[0];
  const active = section?.links.find(item => item.id === activeId) ?? section?.links[0];
  const collapsed = temporaryCollapse ?? savedCollapsed;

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

  return <div className={`app-shell ${className}`} data-sidebar-collapsed={collapsed} data-sidebar-open={drawer} onKeyDown={event => {
    if (event.key === 'Escape' && compact && drawer && !(event.target instanceof Element && event.target.closest('dialog'))) {
      navigate();
      menuButton.current?.focus();
    }
  }}>
    <a className="skip-link" href={`#${contentId}`}>Skip to workspace</a>
    <header className="app-topbar">
      <div className="app-top-start">
        {section && <button ref={menuButton} type="button" className="app-icon-button app-nav-toggle" aria-label="Toggle workspace sidebar" aria-controls={sidebarId} aria-expanded={compact ? drawer : !collapsed}
          onClick={toggleSidebar}><Icon name="menu" size={18}/></button>}
        <Brand compact href={brandHref}/>
        {switcher ? <button type="button" className="app-institution" aria-haspopup="dialog" onClick={switcher}><span>{institution}</span><Icon name="down" size={14}/></button>
          : <span className="app-institution"><span>{institution}</span></span>}
      </div>
      {search && <div className="app-global-search">{search}</div>}
      <div className="app-top-actions">{session && <span className="app-session">{session}</span>}{actions}</div>
    </header>
    <div className="app-shell-body" data-has-nav={!!section}>
      {section && <>
        <nav className="app-icon-rail" aria-label="Workspace modules">
          {sections.map(group => <RouteLink key={group.id} href={group.links[0].href} title={group.label} aria-label={group.label}
            aria-current={group.id === section.id ? 'true' : undefined} onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              setClosedGroups(list => list.filter(id => id !== group.id));
              if (group.links[0].onSelect) { event.preventDefault(); group.links[0].onSelect(); }
              if (compact) setDrawer(true);
            }}><Icon name={group.icon} size={19}/></RouteLink>)}
        </nav>
        {drawer && <button type="button" className="app-nav-scrim" aria-label="Dismiss workspace navigation" onClick={navigate}/>}
        <aside className="app-sidebar" id={sidebarId}>
          <div className="app-sidebar-heading"><Icon name={section.icon} size={16}/><strong>{section.label}</strong></div>
          <nav aria-label={`${section.label} navigation`}>
            <button type="button" className="app-sidebar-group" aria-expanded={!closedGroups.includes(section.id)} aria-controls={`${sidebarId}-pages`}
              onClick={() => setClosedGroups(previous => previous.includes(section.id) ? previous.filter(id => id !== section.id) : [...previous, section.id])}>
              Workspace pages <Icon name={closedGroups.includes(section.id) ? 'chevron' : 'down'} size={13}/>
            </button>
            <div className="app-sidebar-links" id={`${sidebarId}-pages`} hidden={closedGroups.includes(section.id)}>
              {section.links.map(item => <RouteLink href={item.href} key={item.id} onClick={event => {
                navigate();
                if (item.onSelect && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); item.onSelect(); }
              }} aria-current={item.id === activeId ? 'page' : undefined}>
                <Icon name={item.icon} size={16}/><span>{item.label}</span>{!!item.count && <small aria-label={`${item.count} unread`}>{item.count}</small>}
              </RouteLink>)}
            </div>
          </nav>
          <div className="app-sidebar-footer"><Icon name="shield" size={15}/><span>{label}</span></div>
        </aside>
      </>}
      <div className="app-workspace" inert={compact && drawer}>
        {(section || status) && <div className="app-breadcrumbs">
          {section && <div><span>{section.label}</span>{active && <><Icon name="chevron" size={12}/><strong>{active.label}</strong></>}</div>}
          {status && <span className="app-workspace-status" role="status">{status}</span>}
        </div>}
        <div className="app-content-scroll" ref={scrollRef}>
          <main id={contentId} tabIndex={-1} className="app-content">{children}</main>
        </div>
      </div>
    </div>
    {overlays}
  </div>;
}

export function WorkspaceHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="app-page-header">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="app-page-actions">{actions}</div>}
  </header>;
}

export function WorkspaceTabs({ items, label }: { items: { href: string; label: string; current?: boolean }[]; label: string }) {
  return <nav className="app-page-tabs" aria-label={label}>
    {items.map(item => <Link key={item.href} href={item.href} aria-current={item.current ? 'page' : undefined}>{item.label}</Link>)}
  </nav>;
}

export function ContextPanel({ title, children }: { title: string; children: ReactNode }) {
  return <details className="app-context-panel" open>
    <summary>{title}<Icon name="down" size={15}/></summary>
    <div className="app-context-body">{children}</div>
  </details>;
}
