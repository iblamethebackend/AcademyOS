'use client';
import {TeacherProfile,initials} from './teacher-profile';
import {TeacherTabLink as Link} from './teacher-tab-link';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Brand} from '../brand';
import {ProfilePhoto,SidebarProfileButton,WorkspaceSectionNavigation} from '../workspace-navigation';
import {DashIcon as Icon} from '../dashboard-icons';
import {classes,teacher,teacherPages,connectedTeacherPages} from '@/lib/teacher/model';
import {useTeacher} from './teacher-context';
import {TeacherDialog,TeacherEmpty,TeacherLoading,TeacherSearch} from './teacher-ui';

export function TeacherShell({children}:{children:ReactNode}){
 const path=usePathname(),{account,state,ready,online,storageError,toast}=useTeacher();
 const [panel,setPanel]=useState<'search'|'profile'|null>(null),[query,setQuery]=useState('');
 const scroll=useRef<HTMLDivElement>(null);
 const pages=account?connectedTeacherPages:teacherPages;
 const current=pages.find(item=>item.path===path)||teacherPages[0],unread=account?0:state.messages.filter(message=>message.unread).length;
 useEffect(()=>{setPanel(null);scroll.current?.scrollTo(0,0)},[path]);
 useEffect(()=>{function shortcut(event:KeyboardEvent){if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setQuery('');setPanel('search')}}window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut)},[]);
 const navigationGroups=['YOUR SCHOOL DAY','TEACHING & LEARNING','YOUR WORKSPACE'].map(label=>({label,pages:pages.filter(item=>item.group===label).map(item=>({...item,href:item.path,count:item.id==='inbox'?unread:undefined}))})).filter(group=>group.pages.length);
 const searchTerm=query.trim().toLowerCase();
 const matches=pages.filter(item=>item.label.toLowerCase().includes(searchTerm));
 const classMatches=(account?[]:classes).filter(group=>(group.name+' '+group.subject+' '+group.room).toLowerCase().includes(searchTerm));
 return <div className="school-workspace teacher-app"><a className="skip-link" href="#teacher-main">Skip to teacher workspace</a>
  <header className="ws-header">
   <Brand href="/"/>
   <nav className="ws-primary" aria-label="Main teacher navigation"><Link href="/teacher" aria-current="page"><Icon name="school" size={17}/>Teacher workspace</Link></nav>
   <div className="ws-header-tools">
    <button className="ws-search" aria-label="Search teacher workspace" aria-haspopup="dialog" aria-expanded={panel==='search'} onClick={()=>{setQuery('');setPanel('search')}}><Icon name="search" size={17}/><span>Find something…</span><kbd>Ctrl K</kbd></button>
    <Link href="/teacher/inbox" className="ws-icon-button" aria-label={'Teacher inbox'+(unread?', '+unread+' unread':'')}><Icon name="bell" size={21}/>{unread>0&&<i/>}</Link>
    <button className="ws-owner" aria-label={account?'Your teacher account':'About teacher preview'} aria-haspopup="dialog" aria-expanded={panel==='profile'} onClick={()=>setPanel('profile')}><span className="ws-profile-picture">{account?initials(account.member.name):<Icon name="book" size={20}/>} {account?.profile?.photoUrl&&<ProfilePhoto url={account.profile.photoUrl}/>}</span><div><strong>{account?.member.name||'Teacher preview'}</strong><small>{account?.department||'No account connected'}</small></div><Icon name="down" size={13}/></button>
   </div>
  </header>
  <div className="ws-body">
   <WorkspaceSectionNavigation SectionLink={Link} schoolLogoUrl={account?.schoolLogoUrl} initials={account?.schoolInitials} showCampusHeader={!!account} currentId={current.id} schoolName={account?.school||teacher.school} schoolDetail={account?account.department+' / '+account.academicYear:teacher.campus+' / '+teacher.year} groups={navigationGroups} navigationId="teacher-section-navigation" navigationLabel="Teacher navigation" toggleLabel="Open teacher navigation" footerAction={account?<SidebarProfileButton name={account.member.name} initials={initials(account.member.name)} photoUrl={account.profile?.photoUrl} onClick={()=>setPanel('profile')}/>:undefined} footer={<>Teacher UI preview.<br/><strong>Sample data. Device-only drafts.</strong></>}/>
   <section className="ws-main-area">
    <div className="ws-context-bar"><div><span>Teacher workspace</span><Icon name="chevron" size={12}/><strong>{current.label}</strong></div><span className="ws-save-state" role="status"><i className={online?'':'offline'}/>{account?'School workspace':storageError?'Changes not saved':online?'Saved on this device':'Offline / device drafts'}</span></div>
    {storageError&&<div className="tr-storage-error" role="alert">{storageError}</div>}
    <div className="ws-page-scroll" ref={scroll}><div className="ws-scroll-content">
     <main id="teacher-main" className="tr-main ws-page-content" tabIndex={-1}><div key={path} className="tr-view">{account||ready?children:<TeacherLoading/>}</div></main>
     <footer className="ws-footer"><span>AcademyOS · Teacher workspace</span><span>{account?account.school:'UI preview · Fictional data'}</span></footer>
    </div></div>
   </section>
  </div>
  <div className={'tr-toast'+(toast?' is-visible':'')} role="status" aria-live="polite">{toast&&<><Icon name="check" size={17}/>{toast}</>}</div>
  {panel==='search'&&<TeacherDialog title="Find your next step" onClose={()=>setPanel(null)}><TeacherSearch label={account?"Search teacher pages":"Search teacher pages and classes"} placeholder="Attendance, lesson plans, classes…" value={query} onChange={setQuery}/><div className="tr-search-results">{matches.map(item=><Link key={item.id} href={item.path} onClick={()=>setPanel(null)}><Icon name={item.icon} size={20}/><span>{item.label}</span><Icon name="arrow" size={16}/></Link>)}{classMatches.map(group=><Link key={group.id} href={'/teacher/classes?class='+group.id} onClick={()=>setPanel(null)}><Icon name="cap" size={20}/><span>{group.name}<small>{group.subject} · {group.room}</small></span><Icon name="arrow" size={16}/></Link>)}{!matches.length&&!classMatches.length&&<TeacherEmpty title="No matching pages" description="Try attendance, classes or assignments."/>}</div></TeacherDialog>}
  {panel==='profile'&&account&&<TeacherProfile account={account} onClose={()=>setPanel(null)}/>}
  {panel==='profile'&&!account&&<TeacherDialog title="About this teaching preview" onClose={()=>setPanel(null)}><p>{teacher.school} ? {teacher.year}</p><Link className="button" href="/">Exit preview</Link></TeacherDialog>}
 </div>;
}
