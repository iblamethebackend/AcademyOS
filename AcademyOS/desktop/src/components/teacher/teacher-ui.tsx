'use client';
import {GooeySearch} from '../ui/gooey-search';
import type {ReactNode} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import {Modal} from '../ui';
import {RainbowLoader} from '../ui/rainbow-loader';
import {useTeacher} from './teacher-context';
import {classes,teacher,type ClassId} from '@/lib/teacher/model';

export function TeacherHeading({eyebrow,title,description,children}:{eyebrow:string;title:string;description:string;children?:ReactNode}){return <div className="tr-page-heading"><div><span className="tr-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div><div className="tr-heading-actions">{children||<span className="tr-year"><Icon name="book" size={16}/>{teacher.year}</span>}</div></div>}
export function TeacherBadge({children,tone='sage'}:{children:ReactNode;tone?:string}){return <span className={'tr-badge '+tone}>{children}</span>}
export function TeacherPanel({title,description,action,children,className=''}:{title:string;description?:string;action?:ReactNode;children:ReactNode;className?:string}){return <section className={'tr-panel '+className}><div className="tr-panel-heading"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action}</div>{children}</section>}
export function TeacherClassSelect({value,onChange,all=false,label='Class'}:{value:string;onChange:(value:ClassId|'all')=>void;all?:boolean;label?:string}){return <label className="tr-select"><span>{label}</span><select aria-label={label} value={value} onChange={event=>onChange(event.target.value as ClassId|'all')}>{all&&<option value="all">All my classes</option>}{classes.map(group=><option key={group.id} value={group.id}>{group.name} · {group.subject}</option>)}</select></label>}
export function TeacherEmpty({title,description,icon='search',children}:{title:string;description:string;icon?:string;children?:ReactNode}){return <div className="tr-empty"><span><Icon name={icon} size={25}/></span><h3>{title}</h3><p>{description}</p>{children}</div>}
export function TeacherSearch({value,onChange,label,placeholder}:{value:string;onChange:(value:string)=>void;label:string;placeholder?:string}){return <GooeySearch className="tr-search" type="search" aria-label={label} value={value} onChange={event=>onChange(event.target.value)} placeholder={placeholder||label}/>}
export function TeacherDialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}){const {account}=useTeacher();return <Modal className="teacher-dialog" title={title} eyebrow="TEACHER WORKSPACE · PREVIEW" wide={wide} onClose={onClose}>{children}</Modal>}
export function TeacherNotice({children,tone='sage'}:{children:ReactNode;tone?:string}){return <div className={'tr-notice '+tone}><Icon name={tone==='sand'?'warning':'shield'} size={17}/><p>{children}</p></div>}
export function TeacherAvatar({name,tone='sage'}:{name:string;tone?:string}){return <span className={'tr-avatar '+tone} aria-hidden="true">{name.trim().split(/\s+/).map(word=>word[0]).slice(0,2).join('')}</span>}
export function TeacherLoading(){return <div className="tr-loading" role="status"><RainbowLoader size="section"/><p>Preparing your teaching workspace…</p></div>}
