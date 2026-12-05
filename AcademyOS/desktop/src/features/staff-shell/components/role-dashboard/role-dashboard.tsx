'use client';

import {GooeySearch,SearchTrigger} from '@/shared/ui/gooey-search';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {Modal} from '@/shared/ui/primitives';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {ApplicationShell,ContextPanel,WorkspaceHeader,type NavigationSection} from '@/shared/ui/application-shell';
import {Metrics} from '@/shared/ui/workspace-data';
import {dashboardScreens, previewHref, type DashboardScreen} from './model';
import {DashboardWorkPanel} from './work-panel';
import './role-dashboard.css';

const icons = ['grid','people','book','calendar','file','chart','lock','help'];

function CollectionChart({chart}: {chart: NonNullable<DashboardScreen['chart']>}) {
  return <section className="rd-collections"><div><h2>{chart.title}</h2><p>{chart.subtitle}</p>
    <div className="rd-bars" aria-hidden="true">{chart.values.map((height,i)=><i key={i} style={{height}}/>)}</div>
    <div className="rd-axis">{chart.ticks.map(tick=><small key={tick}>{tick}</small>)}</div></div>
    <div><h3>{chart.agingTitle}</h3>{chart.aging.map(([label,val])=><p key={label}>{label} <strong>{val}</strong></p>)}</div></section>;
}

const accessLinks: Record<string,string> = {
  'Register school':'/register-school', 'Start school registration':'/register-school',
  'Enter invitation details':'/signup/join', 'Join a school':'/signup/join', 'Accept invitation':'/signup/join',
  'Recovery options':'/reset-password', 'Account recovery':'/reset-password', 'Continue setup':'/register-school',
};
export function RoleDashboard({screen}: {screen: DashboardScreen}) {
  const [dialog,setDialog] = useState<'roles'|'search'|'record'|'draft'|null>(null);
  const [detail,setDetail] = useState({title:'',lines:[] as string[]});
  const [query,setQuery] = useState('');
  const [active,setActive] = useState('0');
  const [draftTitle,setDraftTitle] = useState('');
  const [draftNote,setDraftNote] = useState('');
  const [drafts,setDrafts] = useState<string[][]>([]);
  const [toast,setToast] = useState('');
  const toastRef = useRef<HTMLDivElement>(null);
  const notify = (message: string) => setToast(message);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  // Keep the toast in the top layer so it also shows above an open sheet.
  useEffect(() => {
    const element = toastRef.current;
    if (!element?.showPopover) return;
    try { if (element.matches(':popover-open')) element.hidePopover(); if (toast) element.showPopover(); } catch { /* Fixed toast fallback. */ }
  }, [toast]);
  function showAttention() {
    const target = document.getElementById('role-attention');
    const panel = target?.closest('details');
    if (panel) panel.open = true;
    target?.scrollIntoView({block:'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    panel?.classList.remove('rd-flash');
    requestAnimationFrame(() => panel?.classList.add('rd-flash'));
    target?.querySelector<HTMLElement>('button, a')?.focus({preventScroll: true});
  }
  const {panel,attention,related} = screen;
  const entries = [...drafts,...panel.rows,...attention.items,...(related?.items || [])];
  const matches = entries.filter(row => row.join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const inspect = (title: string,lines: string[]) => {
    setDetail({title:title.replace(/\s*[↗→]\s*$/,''), lines}); setDialog('record');
  };
  function showSection(label: string) {
    const words = label.toLowerCase().split(/\W+/).filter(w=>w.length>3);
    const rows = entries.filter(row=>words.some(word=>row.join(' ').toLowerCase().includes(word.replace(/s$/,''))));
    inspect(label,rows.length ? rows.map(row=>row.join(' · ')) : [screen.role + ' · Illustrative workspace', 'No additional sample records for this view.']);
  }
  function showSearch() {setQuery('');setDialog('search');}
  function primaryAction() {
    if (/^(create|draft|book|schedule|log|record|invite|add|assign|issue)\b/i.test(screen.cta)) {
      setDraftTitle(''); setDraftNote(''); setDialog('draft');
    } else if (screen.slug === 'access') {
      inspect(screen.cta, [panel.title, panel.note]);
    } else {
      inspect(screen.cta, [panel.title, ...panel.rows.map(row=>row.join(' · '))]);
    }
  }
  const accessHref = screen.slug === 'access' ? accessLinks[detail.title] : undefined;
  const links = screen.nav.map((label,index)=>({
    id:String(index),label,icon:icons[index]||'file',href:index===0?'#role-overview':'#dashboard-work',
    onSelect:()=>{setActive(String(index));if(index===0)document.getElementById('role-overview')?.scrollIntoView();else showSection(label);},
  }));
  const split=Math.max(2,links.length-2);
  const navigation:NavigationSection[]=[
    {id:'overview',label:'Overview',icon:'grid',links:links.slice(0,split)},
    {id:'resources',label:'Workspace resources',icon:'file',links:links.slice(split)},
  ].filter(group=>group.links.length);
  return <ApplicationShell
    className="role-preview-workspace"
    label="Illustrative data"
    institution="Greenfield School"
    session="2026–27 · Term 2"
    activeId={active}
    sections={navigation}
    contentId="role-overview"
    status="Illustrative workspace"
    switcher={()=>setDialog('roles')}
    search={<SearchTrigger commandKey onClick={showSearch} aria-label="Search your workspace" aria-haspopup="dialog">Search preview</SearchTrigger>}
    actions={<>
      <button className="app-icon-button" type="button" title="View items needing attention" aria-label={'View items needing attention, '+(attention.items.length+drafts.length)+' items'} onClick={showAttention}><Icon name="bell" size={18}/><i/></button>
      <button className="app-icon-button app-avatar" type="button" aria-label="Switch dashboard preview" title="Switch dashboard preview" aria-haspopup="dialog" onClick={()=>setDialog('roles')}>{screen.account.split(/\s+/).slice(0,2).map(word=>word[0]).join('')}</button>
    </>}
    overlays={<>
    {dialog && <Modal title={dialog==='roles'?'Switch workspace':dialog==='search'?'Search your workspace':dialog==='draft'?screen.cta:detail.title} eyebrow="AcademyOS · Illustrative data" onClose={()=>setDialog(null)}>
      <div className="rd-dialog">{dialog==='roles' ? <nav aria-label="Dashboard previews">{dashboardScreens.map(s=><Link key={s.slug} href={previewHref(s.slug)} aria-current={screen.slug===s.slug?'page':undefined} onClick={()=>setDialog(null)}>{s.role}</Link>)}</nav> :
        dialog==='search' ? <><GooeySearch aria-label="Search sample records" placeholder="Find records or actions…" value={query} onChange={e=>setQuery(e.target.value)}/>{matches.map((row,i)=><button type="button" key={i} onClick={()=>inspect(row[0],row.slice(1))}>{row[0]}</button>)}{!matches.length && <p className="rd-empty" role="status">No matching records.</p>}</> :
        dialog==='draft' ? <form onSubmit={event=>{
          event.preventDefault();
          if(!draftTitle.trim())return;
          setDrafts([[draftTitle.trim(),'Preview draft · '+(draftNote.trim() || screen.role)],...drafts]);setDialog(null);
          notify('“'+draftTitle.trim()+'” added to '+attention.title.toLowerCase()+'. Nothing was sent.');
        }}><p>This sample draft stays in the current preview. Nothing is saved or sent.</p><label>Title<input required maxLength={100} value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}/></label>
        <label>Notes<input maxLength={300} value={draftNote} onChange={e=>setDraftNote(e.target.value)}/></label>
        <div className="rd-form-actions"><button className="button" type="button" onClick={()=>setDialog(null)}>Cancel</button><button className="button primary" type="submit">Add preview draft</button></div></form> :
        <>{detail.lines.map((line,i)=><p key={i}>{line}</p>)}{accessHref && <Link className="rd-primary" href={accessHref}>{detail.title}</Link>}</>}</div>
    </Modal>}
    <div ref={toastRef} popover="manual" className={'rd-toast'+(toast?' is-visible':'')} role="status" aria-live="polite">{toast&&<><Icon name="check" size={17}/>{toast}</>}</div>
    </>}>
    <WorkspaceHeader title={screen.title} description={screen.intro}
      actions={<button type="button" className="button primary" onClick={primaryAction}>{screen.cta}</button>}/>
    <p className="app-preview-label">{screen.role} · Illustrative data</p>
    <Metrics entries={screen.stats.map(([label,value,note],index)=>({label,value,note,icon:icons[index]}))}/>
    <div className="app-page-columns app-preview-columns">
      <div className="app-data-stack"><DashboardWorkPanel panel={panel} inspect={inspect} notify={notify}/>
        {screen.chart && <CollectionChart chart={screen.chart}/>}
        {related && <section className="rd-related"><h2>{related.title}</h2><div>{related.items.map(([title,body,action])=><article key={title}><h3>{title}</h3><p>{body}</p><button type="button" className="rd-link" onClick={()=>inspect(action,[title,body])}>{action}</button></article>)}</div></section>}
      </div>
      <ContextPanel title={attention.title}>
        <div className="rd-attention" id="role-attention"><div>{[...drafts,...attention.items].map(([label,note],index)=><button type="button" className={index<drafts.length?'rd-draft':undefined} onClick={()=>inspect(label,[note,attention.note])} key={index}><strong>{label}</strong><small>{note}</small></button>)}</div><small>{attention.note}</small></div>
        <p className="app-preview-scope">{screen.scope}</p>
      </ContextPanel>
    </div>
  </ApplicationShell>;
}
