'use client';
import {SearchTrigger} from '@/shared/ui/gooey-search';
import {TeacherProfile,initials} from './teacher-profile';
import {TeacherTabLink as Link} from './teacher-tab-link';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ApplicationShell} from '@/shared/ui/application-shell';
import {ProfilePhoto} from '@/features/school-setup/components/workspace-navigation';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {classes,teacher,teacherPages,connectedTeacherPages} from '@/features/teacher/lib/model';
import {useTeacher} from './teacher-context';
import {TeacherDialog,TeacherEmpty,TeacherLoading,TeacherSearch} from './teacher-ui';

export function TeacherShell({children,preview}:{children:ReactNode;preview?:{path:string;classTeacher:boolean;actions:ReactNode}}){
 const pathname=usePathname(),{account,state,ready,online,storageError,toast}=useTeacher();
 const path=preview?.path??pathname;
 const [panel,setPanel]=useState<'search'|'profile'|null>(null),[query,setQuery]=useState('');
 const scroll=useRef<HTMLDivElement>(null),toastRef=useRef<HTMLDivElement>(null);
 const allPages=preview?[...connectedTeacherPages.filter(item=>teacherPages.some(page=>page.id===item.id)||item.id==='school-calendar'||item.id==='my-class')]:account?connectedTeacherPages:teacherPages;
 const isClassTeacher=preview?.classTeacher??account?.classes.some(item=>item.role==='Class teacher');
 const pages=allPages.filter(item=>(item.id!=='my-class'&&item.id!=='ptm'&&item.id!=='messages')||isClassTeacher);
 const current=allPages.find(item=>item.path===path)||teacherPages[0],unread=account?0:state.messages.filter(message=>message.unread).length;
 useEffect(()=>{setPanel(null);scroll.current?.scrollTo(0,0)},[path]);
 // The toast lives in the top layer so confirmations stay visible above an open sheet.
 useEffect(()=>{const element=toastRef.current;if(!element?.showPopover)return;try{if(element.matches(':popover-open'))element.hidePopover();if(toast)element.showPopover()}catch{/* Popover is unsupported; the fixed toast still shows. */}},[toast]);
 const navigationGroups=[
  {id:'day',label:'School day',group:'YOUR SCHOOL DAY',icon:'calendar'},
  {id:'academics',label:'Teaching & learning',group:'TEACHING & LEARNING',icon:'book'},
  {id:'workspace',label:'Work & messages',group:'YOUR WORKSPACE',icon:'chat'},
 ].map(group=>({...group,links:pages.filter(item=>item.group===group.group).map(item=>({...item,href:item.path,count:item.id==='inbox'?unread:undefined}))}));
 const searchTerm=query.trim().toLowerCase();
 const matches=pages.filter(item=>item.label.toLowerCase().includes(searchTerm));
 const classMatches=(account?[]:classes).filter(group=>(group.name+' '+group.subject+' '+group.room).toLowerCase().includes(searchTerm));
 return <ApplicationShell
  className="teacher-workspace"
  label={preview?(preview.classTeacher?'Class teacher workspace':'Subject teacher workspace'):account?'Teacher workspace':'Teacher preview · Fictional data'}
  institution={account?.school||teacher.school}
  session={account?.academicYear||teacher.year}
  activeId={current.id}
  sections={navigationGroups}
  brandHref={preview?'/platform/try-now#workspace':'/teacher'}
  contentId="teacher-main"
  link={Link}
  scrollRef={scroll}
  status={preview?'Sample data':account?'Teacher workspace':storageError?'Changes not saved':online?'Local preview':'Offline · Device drafts'}
  search={<SearchTrigger commandKey aria-label="Search teacher workspace" aria-haspopup="dialog" aria-expanded={panel==='search'} onClick={()=>{setQuery('');setPanel('search')}}>Search teacher workspace</SearchTrigger>}
  actions={<>
   <Link href="/teacher/inbox" className="app-icon-button" title="Teacher inbox" aria-label={'Teacher inbox'+(unread?', '+unread+' unread':'')}><Icon name="bell" size={18}/>{unread>0&&<i/>}</Link>
   <button className="app-icon-button app-avatar" title="Account" aria-label={account?'Your teacher account':'About teacher preview'} aria-haspopup="dialog" aria-expanded={panel==='profile'} onClick={()=>setPanel('profile')}>{account?initials(account.member.name):<Icon name="book" size={16}/>} {account?.profile?.photoUrl&&<ProfilePhoto url={account.profile.photoUrl}/>}</button>
  </>}
  overlays={<>
  <div ref={toastRef} popover="manual" className={'tr-toast'+(toast?' is-visible':'')} role="status" aria-live="polite">{toast&&<><Icon name="check" size={17}/>{toast}</>}</div>
  {panel==='search'&&<TeacherDialog title="Find your next step" onClose={()=>setPanel(null)}><TeacherSearch label={account?"Search teacher pages":"Search teacher pages and classes"} placeholder="Attendance, lesson plans, classes…" value={query} onChange={setQuery}/><div className="tr-search-results" data-gooey-results>{matches.map(item=><Link key={item.id} href={item.path} onClick={()=>setPanel(null)}><Icon name={item.icon} size={20}/><span>{item.label}</span><Icon name="arrow" size={16}/></Link>)}{classMatches.map(group=><Link key={group.id} href={'/teacher/classes?class='+group.id} onClick={()=>setPanel(null)}><Icon name="cap" size={20}/><span>{group.name}<small>{group.subject} · {group.room}</small></span><Icon name="arrow" size={16}/></Link>)}{!matches.length&&!classMatches.length&&<TeacherEmpty title="No matching pages" description="Try attendance, classes or assignments."/>}</div></TeacherDialog>}
  {panel==='profile'&&account&&<TeacherProfile account={account} onClose={()=>setPanel(null)}/>}
  {panel==='profile'&&!account&&<TeacherDialog title="About this teaching preview" onClose={()=>setPanel(null)}><div className="tr-profile-details"><span>School<strong>{teacher.school} · {teacher.campus}</strong></span><span>Academic year<strong>{teacher.year}</strong></span><span>Data<strong>{preview?'Fictional classes and learners. Changes last for this preview.':'Fictional classes and learners. Changes stay as drafts on this device.'}</strong></span></div>{preview?.actions??<div className="tr-dialog-actions"><button type="button" className="button" onClick={()=>setPanel(null)}>Keep exploring</button><Link className="button primary" href="/">Exit preview</Link></div>}</TeacherDialog>}
  </>}>
  {storageError&&<div className="tr-storage-error" role="alert">{storageError}</div>}
  <div key={path} className="tr-view">{account||ready?children:<TeacherLoading/>}</div>
 </ApplicationShell>;
}
