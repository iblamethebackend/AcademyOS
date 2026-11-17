'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Brand} from '../brand';
import {WorkspaceSectionNavigation} from '../workspace-navigation';
import {DashIcon as Icon} from '../dashboard-icons';
import {classes,teacher,teacherPages} from '@/lib/teacher/model';
import {useTeacher} from './teacher-context';
import {TeacherAvatar,TeacherDialog,TeacherEmpty,TeacherLoading,TeacherSearch} from './teacher-ui';

export function TeacherShell({children}:{children:ReactNode}){
 const path=usePathname(),{state,ready,online,storageError,toast}=useTeacher();
 const [panel,setPanel]=useState<'search'|'profile'|null>(null),[query,setQuery]=useState('');
 const scroll=useRef<HTMLDivElement>(null);
 const current=teacherPages.find(item=>item.path===path)||teacherPages[0],unread=state.messages.filter(message=>message.unread).length;
 useEffect(()=>{setPanel(null);scroll.current?.scrollTo(0,0)},[path]);
 useEffect(()=>{function shortcut(event:KeyboardEvent){if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setQuery('');setPanel('search')}}window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut)},[]);
 const navigationGroups=['YOUR SCHOOL DAY','TEACHING & LEARNING','YOUR WORKSPACE'].map(label=>({label,pages:teacherPages.filter(item=>item.group===label).map(item=>({...item,href:item.path,count:item.id==='inbox'?unread:undefined}))}));
 const searchTerm=query.trim().toLowerCase();
 const matches=teacherPages.filter(item=>item.label.toLowerCase().includes(searchTerm));
 const classMatches=classes.filter(group=>(group.name+' '+group.subject+' '+group.room).toLowerCase().includes(searchTerm));
 return <div className="school-workspace teacher-app"><a className="skip-link" href="#teacher-main">Skip to teacher workspace</a>
  <header className="ws-header">
   <Brand href="/"/>
   <nav className="ws-primary" aria-label="Main teacher navigation"><Link href="/teacher" aria-current="page"><Icon name="school" size={17}/>Teacher workspace</Link></nav>
   <div className="ws-header-tools">
    <button className="ws-search" aria-label="Search teacher workspace" aria-haspopup="dialog" aria-expanded={panel==='search'} onClick={()=>{setQuery('');setPanel('search')}}><Icon name="search" size={17}/><span>Find something…</span><kbd>Ctrl K</kbd></button>
    <Link href="/teacher/inbox" className="ws-icon-button" aria-label={'Teacher inbox'+(unread?', '+unread+' unread':'')}><Icon name="bell" size={21}/>{unread>0&&<i/>}</Link>
    <button className="ws-owner" aria-label="Open teacher profile" aria-haspopup="dialog" aria-expanded={panel==='profile'} onClick={()=>setPanel('profile')}><span>{teacher.initials}</span><div><strong>{teacher.name}</strong><small>Mathematics teacher</small></div><Icon name="down" size={13}/></button>
   </div>
  </header>
  <div className="ws-body">
   <WorkspaceSectionNavigation currentId={current.id} schoolName={teacher.school} schoolDetail={teacher.campus+' / '+teacher.year} groups={navigationGroups} navigationId="teacher-section-navigation" navigationLabel="Teacher navigation" toggleLabel="Open teacher navigation" footer={<>Teacher UI preview.<br/><strong>Sample data. Device-only drafts.</strong></>}/>
   <section className="ws-main-area">
    <div className="ws-context-bar"><div><span>Teacher workspace</span><Icon name="chevron" size={12}/><strong>{current.label}</strong></div><span className="ws-save-state" role="status"><i className={online?'':'offline'}/>{storageError?'Changes not saved':online?'Saved on this device':'Offline / device drafts'}</span></div>
    {storageError&&<div className="tr-storage-error" role="alert">{storageError}</div>}
    <div className="ws-page-scroll" ref={scroll}><div className="ws-scroll-content">
     <main id="teacher-main" className="tr-main ws-page-content" tabIndex={-1}><div key={path} className="tr-view">{ready?children:<TeacherLoading/>}</div></main>
     <footer className="ws-footer"><span>AcademyOS · Teacher workspace</span><span>UI preview · Fictional data</span></footer>
    </div></div>
   </section>
  </div>
  <div className={'tr-toast'+(toast?' is-visible':'')} role="status" aria-live="polite">{toast&&<><Icon name="check" size={17}/>{toast}</>}</div>
  {panel==='search'&&<TeacherDialog title="Find your next step" onClose={()=>setPanel(null)}><TeacherSearch label="Search teacher pages and classes" placeholder="Attendance, lesson plans, classes…" value={query} onChange={setQuery}/><div className="tr-search-results">{matches.map(item=><Link key={item.id} href={item.path} onClick={()=>setPanel(null)}><Icon name={item.icon} size={20}/><span>{item.label}</span><Icon name="arrow" size={16}/></Link>)}{classMatches.map(group=><Link key={group.id} href={'/teacher/classes?class='+group.id} onClick={()=>setPanel(null)}><Icon name="cap" size={20}/><span>{group.name}<small>{group.subject} · {group.room}</small></span><Icon name="arrow" size={16}/></Link>)}{!matches.length&&!classMatches.length&&<TeacherEmpty title="No matching pages" description="Try attendance, classes or assignments."/>}</div></TeacherDialog>}
  {panel==='profile'&&<TeacherDialog title="Your teaching space" onClose={()=>setPanel(null)}><div className="tr-profile-summary"><TeacherAvatar name={teacher.name}/><div><h3>{teacher.name}</h3><p>{teacher.subject} teacher · {teacher.campus}</p></div></div><div className="tr-profile-details"><span>School<strong>{teacher.school}</strong></span><span>Academic year<strong>{teacher.year}</strong></span><span>Teaching assignments<strong>{classes.map(group=>group.name).join(' · ')}</strong></span><span>Preview identity<strong>{teacher.email}</strong></span></div><p className="tr-form-help">This is a sample teaching workspace. Live teacher accounts will be linked to school-managed invitations and class assignments.</p><div className="tr-dialog-actions"><Link className="button" href="/" onClick={()=>setPanel(null)}>Exit preview<Icon name="logout" size={16}/></Link><Link className="button primary" href="/teacher/work" onClick={()=>setPanel(null)}>My tasks & leave<Icon name="arrow" size={16}/></Link></div></TeacherDialog>}
 </div>;
}
