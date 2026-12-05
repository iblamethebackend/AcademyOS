'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import type {ReactNode} from 'react';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Modal} from '@/shared/ui/primitives';
import {classes,type ClassId} from '@/features/teacher/lib/model';
import {nameInitials} from '@/shared/lib/initials';

/** Page title for the content pane. macOS panes carry one title; the toolbar already names the section and academic year, so `eyebrow` is not rendered. */
export function TeacherHeading({title,description,children}:{eyebrow?:string;title:string;description:string;children?:ReactNode}){return <div className="tr-page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children&&<div className="tr-heading-actions">{children}</div>}</div>}
export function TeacherBadge({children,tone='sage'}:{children:ReactNode;tone?:string}){return <span className={'tr-badge '+tone}>{children}</span>}
export function TeacherPanel({title,description,action,children,className=''}:{title:string;description?:string;action?:ReactNode;children:ReactNode;className?:string}){return <section className={'tr-panel '+className}><div className="tr-panel-heading"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action}</div>{children}</section>}
export function TeacherClassSelect({value,onChange,all=false,label='Class'}:{value:string;onChange:(value:ClassId|'all')=>void;all?:boolean;label?:string}){return <label className="tr-select"><span>{label}</span><select aria-label={label} value={value} onChange={event=>onChange(event.target.value as ClassId|'all')}>{all&&<option value="all">All my classes</option>}{classes.map(group=><option key={group.id} value={group.id}>{group.name} · {group.subject}</option>)}</select></label>}
export function TeacherEmpty({title,description,icon='search',children}:{title:string;description:string;icon?:string;children?:ReactNode}){return <div className="tr-empty"><span><Icon name={icon} size={25}/></span><h3>{title}</h3><p>{description}</p>{children}</div>}
export function TeacherSearch({value,onChange,label,placeholder}:{value:string;onChange:(value:string)=>void;label:string;placeholder?:string}){return <GooeySearch className="tr-search" type="search" aria-label={label} value={value} onChange={event=>onChange(event.target.value)} placeholder={placeholder||label}/>}
export function TeacherDialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){return <Modal className="teacher-dialog" title={title} eyebrow="" wide={wide} onClose={onClose}><div className="tr-dialog-body">{children}</div></Modal>}
export function TeacherNotice({children,tone='sage'}:{children:ReactNode;tone?:string}){return <div className={'tr-notice '+tone}><Icon name={tone==='sand'?'warning':'shield'} size={17}/><p>{children}</p></div>}
export function TeacherAvatar({name,tone='sage'}:{name:string;tone?:string}){return <span className={'tr-avatar '+tone} aria-hidden="true">{nameInitials(name,{upper:false})}</span>}
export function TeacherLoading(){return <div className="tr-loading" role="status" aria-live="polite"><span className="tr-spinner" aria-hidden="true"/><p>Preparing your teaching workspace…</p></div>}
