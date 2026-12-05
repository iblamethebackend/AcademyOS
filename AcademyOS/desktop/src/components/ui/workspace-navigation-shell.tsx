'use client';

import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {ChevronRight, Menu, PanelLeft, Search, type LucideIcon} from 'lucide-react';
import {useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {Brand} from '../brand';
import {Modal} from '../ui';
import {useTheme} from '../theme-toggle';
import {AppearanceSwitch, HistoryControls, TrafficLights} from './mac-chrome';
import './workspace-navigation-shell.css';

export type NavigationItem = {
  id:string;
  label:string;
  href:string;
  icon:LucideIcon;
  badge?:number;
};

export type NavigationGroup = {label?:string; items:readonly NavigationItem[]};

const mobileQuery = '(width < 768px)';
function subscribeViewport(update:()=>void) {
  const query = matchMedia(mobileQuery);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

/** Path-routed macOS window used by the director workspace. Shares its chrome with ApplicationShell. */
export function WorkspaceNavigationShell({label,school,year,groups,avatar,account,theme,children,embeddedHref,closeHref}:{
  label:string;
  school:string;
  year:string;
  groups:readonly NavigationGroup[];
  avatar:string;
  account:ReactNode;
  theme:'light'|'dark';
  children:ReactNode;
  embeddedHref?:string;
  closeHref?:string;
}) {
  const pathname = usePathname();
  const embedded = embeddedHref !== undefined;
  const currentHref = embeddedHref ?? pathname;
  const router = useRouter();
  const sidebarId = useId();
  const contentId = embedded ? sidebarId+'-content' : 'workspace-content';
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const content = useRef<HTMLElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const {toggleTheme} = useTheme();
  const mobile = useSyncExternalStore(subscribeViewport, ()=>matchMedia(mobileQuery).matches, ()=>false);
  const [collapsed,setCollapsed] = useState(false);
  const [drawer,setDrawer] = useState(false);
  const [dialog,setDialog] = useState<'search'|'account'>();
  const [query,setQuery] = useState('');
  const open = mobile && drawer;
  const group = groups.find(entry=>entry.items.some(item=>item.href===currentHref));
  const active = group?.items.find(item=>item.href===currentHref);
  const results = groups.flatMap(entry=>entry.items).filter(item=>item.label.toLowerCase().includes(query.trim().toLowerCase()));
  const initials = school.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
  const Content = embedded ? 'section' : 'main';
  const NavLink = embedded ? 'a' : Link;
  const navLinkProps = embedded ? {} : {scroll:false,prefetch:false};

  useEffect(()=>{
    content.current?.scrollTo(0,0);
  },[currentHref]);

  useEffect(()=>{
    if (!open) return;
    const current = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    current?.focus({preventScroll:true});
    current?.scrollIntoView({block:'nearest'});
  },[open]);

  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (open && event.key==='Escape') { event.preventDefault(); closeDrawer(); return; }
      if (embedded && !root.current?.contains(document.activeElement)) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase()!=='k' || open) return;
      event.preventDefault();
      setQuery('');
      setDialog('search');
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[open,embedded]);

  function closeDrawer() {
    setDrawer(false);
    menu.current?.focus({preventScroll:true});
  }
  function toggleSidebar() {
    if (mobile) setDrawer(value=>!value);
    else setCollapsed(value=>!value);
  }

  const lights = <TrafficLights onClose={embedded&&!closeHref?undefined:()=>router.push(closeHref??'/')} closeLabel="Close workspace"
    onMinimize={toggleSidebar} minimizeLabel={mobile?'Close sidebar':collapsed?'Show sidebar':'Hide sidebar'}/>;

  return <div ref={root} className="app-shell workspace-navigation-shell workspace-ui" data-theme={theme} data-sidebar-collapsed={collapsed} data-sidebar-open={open}>
    <a href={'#'+contentId} className="skip-link" inert={open} onClick={embedded?event=>{
      event.preventDefault();
      content.current?.focus();
    }:undefined}>Skip to workspace</a>
    <div className="mac-window" data-has-nav="true">
      {open && <button type="button" className="app-nav-scrim" aria-label="Dismiss workspace navigation" tabIndex={-1} onClick={closeDrawer}/>}
      <aside id={sidebarId} className="app-sidebar" aria-label={`${label} sidebar`}>
        <div className="mac-sidebar-titlebar">
          {lights}
          <button type="button" className="mac-tool-button mac-sidebar-toggle" aria-label={mobile?'Close sidebar':'Hide sidebar'} aria-controls={sidebarId}
            aria-expanded={mobile?open:!collapsed} onClick={toggleSidebar}><PanelLeft size={17} strokeWidth={1.8}/></button>
        </div>
        <span className="app-institution mac-account" title={school}><span className="app-school-initials" aria-hidden="true">{initials}</span><span className="app-school-name">{school}</span></span>
        <nav ref={nav} className="mac-source-list" aria-label={label}>
          {groups.map((entry,index)=><div className="mac-source-group" key={entry.label??entry.items[0].id}>
            {entry.label && <h2 className="app-sidebar-group wn-group-label" id={sidebarId+'-group-'+index}><span>{entry.label}</span></h2>}
            <ul className="app-sidebar-links" aria-labelledby={entry.label?sidebarId+'-group-'+index:undefined}>
              {entry.items.map(item=>{
                const Icon = item.icon;
                return <li key={item.id}><NavLink href={item.href} className="wn-link" aria-label={item.label}
                  aria-describedby={item.badge!==undefined?sidebarId+'-'+item.id+'-badge':undefined}
                  aria-current={item.href===currentHref?'page':undefined} {...navLinkProps}
                  onClick={()=>{if (open) closeDrawer()}}>
                  <Icon size={17} strokeWidth={1.75} aria-hidden="true"/>
                  <span>{item.label}</span>
                  {item.badge!==undefined && <small aria-hidden="true">{item.badge>99?'99+':item.badge}</small>}
                  {item.badge!==undefined && <span id={sidebarId+'-'+item.id+'-badge'} className="wn-sr">{item.badge} pending</span>}
                </NavLink></li>;
              })}
            </ul>
          </div>)}
        </nav>
        <div className="app-drawer-actions"><div>{year}</div></div>
        <div className="app-sidebar-footer">
          <Brand compact href="/"/>
          <AppearanceSwitch theme={theme} onToggle={toggleTheme}/>
        </div>
      </aside>
      <div className="app-workspace" inert={open}>
        <header className="app-topbar mac-toolbar">
          <div className="app-top-start">
            {(collapsed || mobile) && <span className="mac-toolbar-lights">{lights}</span>}
            <button ref={menu} type="button" className="mac-tool-button app-nav-toggle" aria-controls={sidebarId}
              aria-expanded={mobile?open:!collapsed} aria-label={mobile?'Open sidebar':'Show sidebar'} onClick={toggleSidebar}>
              {mobile?<Menu size={18} strokeWidth={1.8}/>:<PanelLeft size={17} strokeWidth={1.8}/>}
            </button>
            <HistoryControls/>
            <div className="mac-toolbar-title">
              <strong>{active?.label ?? label}</strong>
              {active && <span>{group?.label ?? label}</span>}
            </div>
          </div>
          <button ref={searchButton} type="button" className="wn-search" aria-label="Search school pages" aria-haspopup="dialog"
            onClick={()=>{setQuery('');setDialog('search')}}><Search size={15} aria-hidden="true"/><span>Search school pages</span><kbd>⌘K</kbd></button>
          <div className="app-top-actions">
            <span className="app-session">{year}</span>
            <button ref={accountButton} type="button" className="app-icon-button app-avatar" aria-label="Your account" aria-haspopup="dialog"
              onClick={()=>setDialog('account')}>{avatar}</button>
          </div>
        </header>
        <Content id={contentId} className="app-content-scroll wn-main" ref={content} tabIndex={-1} aria-label={embedded?label:undefined}>
          <div className="app-content wn-content">{children}</div>
        </Content>
      </div>
    </div>
    {dialog==='account' && <Modal title="Your account" eyebrow="" anchor={accountButton} returnFocus={accountButton} onClose={()=>setDialog(undefined)}>
      {account}
    </Modal>}
    {dialog==='search' && <Modal title="Search school pages" eyebrow="" className="wn-search-dialog" returnFocus={searchButton} onClose={()=>setDialog(undefined)}>
      <div className="modal-body">
        <input className="wn-input" type="search" aria-label="Find a page" placeholder="Find a page" value={query} onChange={event=>setQuery(event.target.value)}/>
        <div className="wn-search-results">{results.map(item=><NavLink href={item.href} key={item.id} onClick={()=>setDialog(undefined)}>
          <item.icon size={17} aria-hidden="true"/>{item.label}<ChevronRight size={15} aria-hidden="true"/>
        </NavLink>)}</div>
        {!results.length && <p role="status">No matching pages.</p>}
      </div>
    </Modal>}
  </div>;
}
