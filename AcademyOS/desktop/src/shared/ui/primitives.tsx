'use client';
import {useEffect,useLayoutEffect,useRef,useId,cloneElement,isValidElement,type PointerEvent,type ReactElement,type ReactNode,type RefObject} from 'react';
import {dashboardDuration,dashboardEase} from '@/shared/lib/motion';
import {Icon} from './icons';
export function Modal({title,children,onClose,wide=false,className='',eyebrow='AcademyOS workspace',closeOnBackdrop=true,mobileSheet=false,returnFocus,anchor,dialogId,workspaceMotion=false}:{
 title:string;children:ReactNode;onClose:()=>void;wide?:boolean;className?:string;eyebrow?:string;closeOnBackdrop?:boolean;
 mobileSheet?:boolean;returnFocus?:RefObject<HTMLElement|null>;
 anchor?:RefObject<HTMLElement|null>;dialogId?:string;workspaceMotion?:boolean;
}){
 const titleId=useId(),closing=useRef(false),ref=useRef<HTMLDialogElement>(null),closeAnimation=useRef<Animation|null>(null);
 const closeControl=useRef<HTMLButtonElement>(null);
 const dragStart=useRef<number|null>(null);
 useLayoutEffect(()=>{
  if(!anchor)return;
  function position(){
   const element=ref.current;
   const bounds=anchor?.current?.getBoundingClientRect();
   const anchored=Boolean(bounds?.width)&&matchMedia('(width >= 768px)').matches;
   element?.classList.toggle('workspace-anchored-dialog',anchored);
   if(anchored&&bounds){
    element?.style.setProperty('--workspace-panel-top',`${bounds.bottom+8}px`);
    element?.style.setProperty('--workspace-panel-right',`${Math.max(12,innerWidth-bounds.right)}px`);
   }
  }
  position();
  window.addEventListener('resize',position);
  return()=>window.removeEventListener('resize',position);
 },[anchor]);
 useEffect(()=>{
  const el=ref.current;
  const focusTarget=returnFocus?.current;
  if(el&&!el.open)el.showModal();
  const firstControl=mobileSheet ? closeControl.current : el?.querySelector<HTMLElement>('input:not([disabled]):not([hidden]):not([type=hidden]),textarea:not([disabled]),select:not([disabled])');
  firstControl?.focus({preventScroll:true});
  return()=>{
   const animation=closeAnimation.current;
   closeAnimation.current=null;
   animation?.cancel();
   el?.close();
   focusTarget?.focus({preventScroll:true});
  };
 },[mobileSheet,returnFocus]);
 function close(){
  const el=ref.current;
  if(closing.current)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!el||document.hidden||(reduced&&!mobileSheet)){onClose();return}
  closing.current=true;el.classList.add('is-closing');
  const sheet=mobileSheet&&matchMedia('(width < 640px)').matches;
  const dragged=el.style.getPropertyValue('--sheet-drag')||'0px';
  const frames=reduced ? [{opacity:1},{opacity:0}] : workspaceMotion&&!sheet ? [
   {opacity:1,scale:1},{opacity:0,scale:.98},
  ] : [
   {opacity:1,translate:`0 ${dragged}`,scale:1},
   {opacity:0,translate:sheet ? '0 100%' : mobileSheet ? '0 8px' : '0 6px',scale:sheet ? 1 : mobileSheet ? 0.96 : 0.99},
  ];
  const animation=el.animate(frames,{duration:workspaceMotion?dashboardDuration.base:150,easing:workspaceMotion?`cubic-bezier(${dashboardEase.join(',')})`:'ease-in',fill:'forwards'});
  closeAnimation.current=animation;
  function finish(){
   if(closeAnimation.current!==animation)return;
   closeAnimation.current=null;animation.cancel();el!.classList.remove('is-closing');closing.current=false;
   if(el!.isConnected)onClose();
  }
  void animation.finished.then(finish,finish);
 }
 function drag(event:PointerEvent<HTMLDivElement>){
  if(dragStart.current===null)return;
  const offset=Math.max(0,event.clientY-dragStart.current);
  ref.current?.style.setProperty('--sheet-drag',`${offset}px`);
 }
 function endDrag(event:PointerEvent<HTMLDivElement>){
  const started=dragStart.current;
  dragStart.current=null;
  if(event.type==='pointerup'&&started!==null&&event.clientY-started>56)close();
  else ref.current?.style.removeProperty('--sheet-drag');
 }
 return <dialog ref={ref} id={dialogId} className={'modal'+(wide?' wide':'')+(className?' '+className:'')} aria-modal="true" aria-labelledby={titleId} data-lenis-prevent
  onCancel={event=>{event.preventDefault();close()}} onClick={event=>{
   if(!closeOnBackdrop||event.target!==event.currentTarget)return;
   const bounds=event.currentTarget.getBoundingClientRect();
   if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close();
  }}>
  {mobileSheet&&<div className="modal-sheet-handle" aria-hidden="true" onPointerDown={event=>{
   if(!event.isPrimary||event.button!==0||closing.current)return;
   dragStart.current=event.clientY;
   event.currentTarget.setPointerCapture(event.pointerId);
  }} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag}/>}
  <div className="modal-head">
   <div>{eyebrow&&<span className="eyebrow">{eyebrow}</span>}<h2 id={titleId}>{title}</h2></div>
   <button ref={closeControl} type="button" className="icon-button" aria-label={mobileSheet?'Close':'Close dialog'} onClick={close}><Icon name="close"/></button>
  </div>
  {children}
 </dialog>;
}
export function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}){const hintId=useId();const control=isValidElement(children)?cloneElement(children as ReactElement<Record<string,unknown>>,{'aria-label':label,'aria-describedby':hint?hintId:undefined}):children;return <label className="field"><span>{label}</span>{control}{hint&&<small id={hintId} aria-hidden="true">{hint}</small>}</label>}
export function Badge({children,tone='sage'}:{children:ReactNode;tone?:string}){return <span className={'badge '+tone}>{children}</span>}
export function SectionTitle({title,description,children}:{title:string;description?:string;children?:ReactNode}){return <div className="section-title"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{children}</div>}
export function Empty({title,body}:{title:string;body:string}){return <div className="empty"><Icon name="search" size={28}/><h3>{title}</h3><p>{body}</p></div>}
