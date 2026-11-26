'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {ChevronRight, Menu, Search, X, type LucideIcon} from 'lucide-react';
import {useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {Brand} from '../brand';
import {Modal} from '../ui';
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
const compactQuery = '(768px <= width < 1280px)';
function subscribeViewport(update:()=>void) {
  const queries = [matchMedia(mobileQuery), matchMedia(compactQuery)];
  for (const query of queries) query.addEventListener('change', update);
  return () => {
    for (const query of queries) query.removeEventListener('change', update);
  };
}
function viewport() {
  return matchMedia(mobileQuery).matches ? 'mobile' : matchMedia(compactQuery).matches ? 'compact' : 'wide';
}

export function WorkspaceNavigationShell({label,school,year,groups,avatar,account,theme,children}:{
  label:string;
  school:string;
  year:string;
  groups:readonly NavigationGroup[];
  avatar:string;
  account:ReactNode;
  theme:'light'|'dark';
  children:ReactNode;
}) {
  const pathname = usePathname();
  const sidebarId = useId();
  const menu = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const content = useRef<HTMLElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const size = useSyncExternalStore(subscribeViewport, viewport, ()=>'wide' as const);
  const [preference,setPreference] = useState<'icons'|'expanded'>();
  const [drawer,setDrawer] = useState(false);
  const [dialog,setDialog] = useState<'search'|'account'>();
  const [query,setQuery] = useState('');
  const mobile = size==='mobile';
  const open = mobile && drawer;
  const compact = !mobile && (preference ? preference==='icons' : size==='compact');
  const group = groups.find(entry=>entry.items.some(item=>item.href===pathname));
  const active = group?.items.find(item=>item.href===pathname);
  const results = groups.flatMap(entry=>entry.items).filter(item=>item.label.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(()=>{
    content.current?.scrollTo(0,0);
  },[pathname]);

  useEffect(()=>{
    if (!open) return;
    const current = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    current?.focus({preventScroll:true});
    current?.scrollIntoView({block:'nearest'});
  },[open]);

  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase()!=='k' || open) return;
      event.preventDefault();
      setQuery('');
      setDialog('search');
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[open]);

  function closeDrawer() {
    setDrawer(false);
    menu.current?.focus({preventScroll:true});
  }

  return <div className="workspace-navigation-shell workspace-ui" data-theme={theme} data-sidebar={preference} data-drawer-open={open}
    onKeyDown={event=>{
      if (open && event.key==='Escape') {
        event.preventDefault();
        closeDrawer();
      }
    }}>
    <a href="#workspace-content" className="skip-link" inert={open}>Skip to workspace</a>
    <header className="wn-topbar">
      <div className="wn-top-start">
        <button ref={menu} type="button" className="wn-icon-button" aria-controls={sidebarId}
          aria-expanded={mobile?open:!compact}
          aria-label={mobile?(open?'Close workspace navigation':'Open workspace navigation'):(compact?'Expand workspace navigation':'Collapse workspace navigation')}
          onClick={()=>mobile ? setDrawer(!open) : setPreference(compact?'expanded':'icons')}>
          {open?<X size={20}/>:<Menu size={20}/>}
        </button>
        <div inert={open}><Brand compact href="/"/></div>
        <span className="wn-school" title={school}>{school}</span>
      </div>
      <button ref={searchButton} type="button" className="wn-search" aria-label="Search school pages" aria-haspopup="dialog" inert={open}
        onClick={()=>{setQuery('');setDialog('search')}}><Search size={17}/><span>Search school pages</span><kbd>Ctrl / ⌘ K</kbd></button>
      <div className="wn-top-end" inert={open}>
        <span className="wn-year">{year}</span>
        <button ref={accountButton} type="button" className="wn-icon-button wn-avatar" aria-label="Your account" aria-haspopup="dialog"
          onClick={()=>setDialog('account')}>{avatar}</button>
      </div>
    </header>
    {open && <div className="wn-scrim" aria-hidden="true" onClick={closeDrawer}/>}
    <aside id={sidebarId} className="wn-sidebar">
      <nav ref={nav} aria-label={label}>
        {groups.map((entry,index)=><div className="wn-group" key={entry.label??entry.items[0].id}>
          {entry.label && <h2 className="wn-group-label" id={sidebarId+'-group-'+index}>{entry.label}</h2>}
          <ul aria-labelledby={entry.label?sidebarId+'-group-'+index:undefined}>
            {entry.items.map(item=>{
              const Icon = item.icon;
              return <li key={item.id}><Link href={item.href} className="wn-link" aria-label={item.label}
                aria-describedby={item.badge!==undefined?sidebarId+'-'+item.id+'-badge':undefined}
                aria-current={item.href===pathname?'page':undefined} scroll={false} prefetch={false}
                onClick={()=>{if (open) closeDrawer()}}>
                <Icon size={19} aria-hidden="true"/>
                <span className="wn-link-label">{item.label}</span>
                {item.badge!==undefined && <span className="wn-badge" aria-hidden="true">{item.badge>99?'99+':item.badge}</span>}
                {item.badge!==undefined && <span id={sidebarId+'-'+item.id+'-badge'} className="wn-sr">{item.badge} pending</span>}
                <span className="wn-tooltip" aria-hidden="true">{item.label}</span>
              </Link></li>;
            })}
          </ul>
        </div>)}
      </nav>
    </aside>
    <main id="workspace-content" className="wn-main" ref={content} tabIndex={-1} inert={open}>
      <div className="wn-content">
        {active && <nav className="wn-breadcrumb" aria-label="Breadcrumb">
          <span>{group?.label??label}</span><ChevronRight size={14} aria-hidden="true"/><span aria-current="page">{active.label}</span>
        </nav>}
        {children}
      </div>
    </main>
    {dialog==='account' && <Modal title="Your account" eyebrow="" anchor={accountButton} returnFocus={accountButton} onClose={()=>setDialog(undefined)}>
      {account}
    </Modal>}
    {dialog==='search' && <Modal title="Search school pages" eyebrow="" className="wn-search-dialog" returnFocus={searchButton} onClose={()=>setDialog(undefined)}>
      <div className="modal-body">
        <input className="wn-input" type="search" aria-label="Find a page" placeholder="Find a page" value={query} onChange={event=>setQuery(event.target.value)}/>
        <div className="wn-search-results">{results.map(item=><Link href={item.href} key={item.id} onClick={()=>setDialog(undefined)}>
          <item.icon size={18} aria-hidden="true"/>{item.label}<ChevronRight size={15} aria-hidden="true"/>
        </Link>)}</div>
        {!results.length && <p role="status">No matching pages.</p>}
      </div>
    </Modal>}
  </div>;
}
