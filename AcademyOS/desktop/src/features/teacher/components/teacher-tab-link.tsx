'use client';
import Link from 'next/link';
import type {ComponentProps} from 'react';
import {connectedTeacherPages} from '@/features/teacher/lib/model';
import {useTeacher} from './teacher-context';

export function TeacherTabLink(props:ComponentProps<typeof Link>){
 const {account,sample}=useTeacher();
 const href=props.href;
 if(sample&&typeof href==='string'&&(href==='/teacher'||href.startsWith('/teacher/'))){
  const target='#sample-'+(href.slice('/teacher'.length).replace(/^\//,'')||'today');
  return <Link {...props} href={target} prefetch={false} onNavigate={event=>{event.preventDefault();window.location.hash=target}}/>;
 }
 if(!account||typeof href!=='string'||!connectedTeacherPages.some(page=>page.path===href))return <Link {...props}/>;
 // Connected tabs are views of the account already loaded by the teacher layout.
 return <Link {...props} prefetch={false} onNavigate={event=>{
  event.preventDefault();
  if(location.pathname+location.search+location.hash!==href)window.history.pushState(null,'',href);
 }}/>;
}
