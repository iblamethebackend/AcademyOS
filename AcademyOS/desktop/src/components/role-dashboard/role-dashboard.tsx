'use client';

import Image from 'next/image';
import Link from 'next/link';
import {useState, type RefObject} from 'react';
import {Modal} from '../ui';
import {dashboardScreens, previewHref, type DashboardScreen} from './model';
import {DashboardWorkPanel, type AccessStatus} from './work-panel';
import './role-dashboard.css';

const asset = '/images/role-dashboards/';
const icons = ['Grid','Users','Book','Calendar','Folder','Chart','Lock','Help'];
function Glyph({name}: {name: string}) {
  return <Image src={asset + name + '.svg'} width={18} height={18} alt=""/>;
}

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
export type OwnerDashboardControls = {
  schoolName:string; academicYear:string; emailStatus:AccessStatus;
  continueHref:string; openAction:(label:string)=>void; openSearch:()=>void;
  openProfile:()=>void; openWorkspaces:()=>void; openActivity:()=>void;
  activityButton:RefObject<HTMLButtonElement|null>; activityOpen:boolean;
};
export function RoleDashboard({screen,owner}: {screen: DashboardScreen; owner?:OwnerDashboardControls}) {
  const [dialog,setDialog] = useState<'roles'|'search'|'record'|'draft'|null>(null);
  const [detail,setDetail] = useState({title:'',lines:[] as string[]});
  const [query,setQuery] = useState('');
  const [menu,setMenu] = useState(false);
  const [draftTitle,setDraftTitle] = useState('');
  const [draftNote,setDraftNote] = useState('');
  const [drafts,setDrafts] = useState<string[][]>([]);
  const {panel,attention,related} = screen;
  const entries = [...drafts,...panel.rows,...attention.items,...(related?.items || [])];
  const matches = entries.filter(row => row.join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const inspect = (title: string,lines: string[]) => {
    if(owner){setMenu(false);owner.openAction(title.replace(/\s*[↗→]\s*$/,''));return;}
    setDetail({title:title.replace(/\s*[↗→]\s*$/,''), lines}); setMenu(false); setDialog('record');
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
  return <div className="rd-app" data-screen={screen.slug}>
    <a className="skip-link" href="#role-overview">Skip to dashboard</a>
    <aside className="rd-side" data-open={menu}>
      <Link className="rd-brand" href="/" aria-label="AcademyOS home"><Image src={asset+'AcademyOsSuppliedConnectedDotMark.png'} alt="" width={28} height={28}/>Academy<span>OS</span></Link>
      <button className="rd-mobile" aria-expanded={menu} aria-controls="role-navigation" onClick={()=>setMenu(!menu)}>Workspace menu</button>
      <div className="rd-side-body" id="role-navigation"><div className="rd-identity"><small>{owner?.schoolName || 'Greenfield School'}</small><strong>{screen.role}</strong></div>
        <nav aria-label="Workspace"><small>Workspace</small>{screen.nav.map((label,i)=>i===0
          ? <a key={label} href="#role-overview" aria-current="page" onClick={()=>setMenu(false)}><Glyph name="GridIcon"/>{label}</a>
          : <button key={label} onClick={()=>showSection(label)}><Glyph name={icons[i]+'Icon'}/>{label}</button>)}</nav>
        <div className="rd-side-foot"><span><Glyph name="LockIcon1"/>Scoped access</span><small>Only what your role permits.</small>
          <button onClick={()=>{setMenu(false);if(owner)owner.openWorkspaces();else setDialog('roles')}}>Switch workspace <span aria-hidden="true">⇄</span></button></div>
      </div>
    </aside>
    <div className="rd-page">
      <header className="rd-bar"><span>{screen.school}</span><small>{owner?.academicYear || '2026–27 · Term 2'}</small>
        <button className="rd-search" onClick={owner?.openSearch || showSearch}><Glyph name="SearchIcon"/>Search your workspace</button>
        <button aria-label={owner?'Workspace activity':'View items needing attention'} ref={owner?.activityButton} aria-expanded={owner?.activityOpen} onClick={owner?.openActivity || (()=>document.getElementById('role-attention')?.scrollIntoView())}><Glyph name="BellIcon"/></button>
        <button className="rd-person" onClick={owner?.openProfile || (()=>setDialog('roles'))}>{screen.account} {screen.slug!=='access' && <span className="rd-demo-label">· Demo</span>}<small>{screen.role} ⌄</small></button>
      </header>
      <main className="rd-main" id="role-overview">
        <header className="rd-heading"><div><small>{screen.eyebrow}</small><h1>{screen.title}</h1><p>{screen.intro}</p></div>
          {owner ? <Link className="rd-primary" href={owner.continueHref}>{screen.cta}</Link> : <button className="rd-primary" onClick={primaryAction}>{screen.cta}</button>}</header>
        <div className="rd-stats">{screen.stats.map(([label,value,note])=><div key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
        <div className="rd-layout" data-wide={screen.wide}><DashboardWorkPanel panel={panel} inspect={inspect} accessStatus={owner?.emailStatus}/>
          {screen.chart && <CollectionChart chart={screen.chart}/>}
          <section className="rd-attention" id="role-attention"><h2>{attention.title}</h2><div>{[...drafts,...attention.items].map(([label,note],index)=><button onClick={()=>inspect(label,[note,attention.note])} key={index}><strong>{label}</strong><small>{note}</small></button>)}</div><small>{attention.note}</small></section>
        </div>
        {related && <section className="rd-related"><h2>{related.title}</h2><div>{related.items.map(([title,body,action])=><article key={title}><h3>{title}</h3><p>{body}</p><button className="rd-link" onClick={()=>inspect(action,[title,body])}>{action}</button></article>)}</div></section>}
        <footer><span>{screen.foot}</span><span>{screen.scope}</span></footer>
      </main>
    </div>
    {dialog && <Modal title={dialog==='roles'?'Switch workspace':dialog==='search'?'Search your workspace':dialog==='draft'?screen.cta:detail.title} eyebrow="ACADEMYOS · ILLUSTRATIVE DATA" onClose={()=>setDialog(null)}>
      <div className="rd-dialog">{dialog==='roles' ? <nav aria-label="Dashboard previews">{dashboardScreens.map(s=><Link key={s.slug} href={previewHref(s.slug)} aria-current={screen.slug===s.slug?'page':undefined} onClick={()=>setDialog(null)}>{s.role}</Link>)}</nav> :
        dialog==='search' ? <><input aria-label="Search sample records" placeholder="Search records, actions and related work" value={query} onChange={e=>setQuery(e.target.value)}/>{matches.map((row,i)=><button key={i} onClick={()=>inspect(row[0],row.slice(1))}>{row[0]}</button>)}{!matches.length && <p>No matching records.</p>}</> :
        dialog==='draft' ? <form onSubmit={event=>{
          event.preventDefault();
          if(!draftTitle.trim())return;
          setDrafts([[draftTitle.trim(),'Preview draft · '+(draftNote.trim() || screen.role)],...drafts]);setDialog(null);
        }}><p>This sample draft stays in the current preview.</p><label>Title<input required maxLength={100} value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}/></label>
        <label>Notes<input maxLength={300} value={draftNote} onChange={e=>setDraftNote(e.target.value)}/></label><button className="rd-primary" type="submit">Add preview draft</button></form> :
        <>{detail.lines.map((line,i)=><p key={i}>{line}</p>)}{accessHref && <Link className="rd-primary" href={accessHref}>{detail.title}</Link>}</>}</div>
    </Modal>}
  </div>;
}
