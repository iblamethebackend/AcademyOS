'use client';
import {useEffect,useRef,useId,cloneElement,isValidElement,type ReactElement,type ReactNode} from 'react';
import {Icon} from './icons';
export function Modal({title,children,onClose,wide=false,className='',eyebrow='ACADEMYOS WORKSPACE',closeOnBackdrop=true}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean;className?:string;eyebrow?:string;closeOnBackdrop?:boolean}){
 const titleId=useId(),closing=useRef(false),ref=useRef<HTMLDialogElement>(null),closeAnimation=useRef<Animation|null>(null);
 useEffect(()=>{
  const el=ref.current;
  if(el&&!el.open)el.showModal();
  el?.querySelector<HTMLElement>('input:not([disabled]):not([hidden]):not([type=hidden]),textarea:not([disabled]),select:not([disabled])')?.focus({preventScroll:true});
  return()=>{const animation=closeAnimation.current;closeAnimation.current=null;animation?.cancel();el?.close()};
 },[]);
 function close(){
  const el=ref.current;
  if(closing.current)return;
  if(!el||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches){onClose();return}
  closing.current=true;el.classList.add('is-closing');
  const animation=el.animate([{opacity:1,translate:'0 0',scale:1},{opacity:0,translate:'0 6px',scale:.99}],{duration:150,easing:'ease-in',fill:'forwards'});
  closeAnimation.current=animation;
  function finish(){
   if(closeAnimation.current!==animation)return;
   closeAnimation.current=null;animation.cancel();el!.classList.remove('is-closing');closing.current=false;
   if(el!.isConnected)onClose();
  }
  void animation.finished.then(finish,finish);
 }
 return <dialog ref={ref} className={'modal'+(wide?' wide':'')+(className?' '+className:'')} aria-labelledby={titleId} data-lenis-prevent onCancel={event=>{event.preventDefault();close()}} onClick={event=>{if(!closeOnBackdrop||event.target!==event.currentTarget)return;const bounds=event.currentTarget.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close()}}><div className="modal-head"><div><span className="eyebrow">{eyebrow}</span><h2 id={titleId}>{title}</h2></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><Icon name="close"/></button></div>{children}</dialog>
}
export function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}){const hintId=useId();const control=isValidElement(children)?cloneElement(children as ReactElement<Record<string,unknown>>,{'aria-label':label,'aria-describedby':hint?hintId:undefined}):children;return <label className="field"><span>{label}</span>{control}{hint&&<small id={hintId} aria-hidden="true">{hint}</small>}</label>}
export function Badge({children,tone='sage'}:{children:ReactNode;tone?:string}){return <span className={'badge '+tone}>{children}</span>}
export function SectionTitle({title,description,children}:{title:string;description?:string;children?:ReactNode}){return <div className="section-title"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{children}</div>}
export function Empty({title,body}:{title:string;body:string}){return <div className="empty"><Icon name="search" size={28}/><h3>{title}</h3><p>{body}</p></div>}
