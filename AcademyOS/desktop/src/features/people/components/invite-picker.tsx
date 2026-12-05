'use client';
import {Fragment,useLayoutEffect,useId,useRef,useState} from 'react';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {GooeySearch} from '@/shared/ui/gooey-search';

type Option={value:string;label:string;group?:string;disabled?:boolean};
type Props={label:string;listLabel:string;options:Option[];value:string;onChange:(value:string)=>void;disabled:boolean;optional?:boolean};
export function InvitePicker({label,listLabel,options,value,onChange,disabled,optional}:Props){
 const id=useId(), input=useRef<HTMLInputElement>(null), list=useRef<HTMLUListElement>(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0);
 const [placement,setPlacement]=useState({above:false,height:190});
 const matches=options.filter(option=>option.label.toLowerCase().includes(query.trim().toLowerCase()));
 const selectedLabel=options.find(option=>option.value===value)?.label??value;
 function expand(){
  setQuery('');setActive(Math.max(0,options.findIndex(option=>option.value===value)));setOpen(true);
 }
 function choose(role:string){onChange(role);setOpen(false);setQuery('')}
 useLayoutEffect(()=>{
  const field=input.current?.closest('.invite-role-box'),dialog=input.current?.closest('dialog');
  if(!open||!field||!dialog)return;
  function position(){
   const anchor=field!.getBoundingClientRect(),bounds=dialog!.getBoundingClientRect();
   const below=Math.max(0,Math.min(bounds.bottom,window.innerHeight)-anchor.bottom-10);
   const above=Math.max(0,anchor.top-Math.max(0,bounds.top)-10);
   const flip=below<190&&above>below;
   setPlacement({above:flip,height:Math.min(190,flip?above:below)});
  }
  position();dialog.addEventListener('scroll',position);window.addEventListener('resize',position);
  return ()=>{dialog.removeEventListener('scroll',position);window.removeEventListener('resize',position)};
 },[open]);
 useLayoutEffect(()=>{
  const menu=list.current,option=menu?.querySelectorAll('[role=option]')[active];
  if(!open||!menu||!option)return;
  const item=option.getBoundingClientRect(),box=menu.getBoundingClientRect();
  if(item.bottom>box.bottom)menu.scrollTop+=item.bottom-box.bottom;
  else if(item.top<box.top)menu.scrollTop+=item.top-box.top;
 },[open,active,placement.height]);
 return <div className="invite-field invite-role-field" onBlur={event=>{
  if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);
 }}>
  <label htmlFor={id}>{label}{optional&&<small>Optional</small>}</label>
  <div className="invite-role-box" data-open={open} data-input-frame>
   <div className="invite-control">
    <GooeySearch ref={input} id={id} type="text" role="combobox" autoComplete="off" aria-autocomplete="list"
     aria-expanded={open} aria-controls={open?id+'-list':undefined}
     aria-activedescendant={open&&matches[active]?id+'-'+active:undefined}
     disabled={disabled} value={open?query:selectedLabel} placeholder={`Search ${listLabel.toLowerCase()}…`}
     onClick={()=>{if(!open)expand()}}
     onChange={event=>{setOpen(true);setQuery(event.target.value);setActive(0)}}
     onFocus={event=>event.target.select()}
     onKeyDown={event=>{
      if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false)}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
       event.preventDefault();
       if(!open)expand();
       else {
        const direction=event.key==='ArrowDown'?1:-1;
        let next=active+direction;
        while(matches[next]?.disabled)next+=direction;
        if(matches[next])setActive(next);
       }
      }else if(event.key==='Enter'){
       event.preventDefault();if(!open)expand();else if(matches[active]&&!matches[active].disabled)choose(matches[active].value);
      }
     }}/>
    <button type="button" tabIndex={-1} disabled={disabled} aria-label={(open?'Close ':'Show ')+listLabel.toLowerCase()}
     onMouseDown={e=>e.preventDefault()} onClick={()=>{input.current?.focus();if(open)setOpen(false);else expand()}}>
     <Icon name="down" size={15}/>
    </button>
   </div>
   {open&&<div className="invite-options" data-above={placement.above}><ul style={{maxHeight:placement.height}} id={id+'-list'} ref={list} role="listbox" aria-label={listLabel}>
    {matches.map((option,index)=><Fragment key={option.value}>
     {option.group&&option.group!==matches[index-1]?.group&&<li role="presentation" className="invite-group-title">{option.group}</li>}
     <li role="option" id={id+'-'+index} aria-selected={option.value===value} aria-disabled={!!option.disabled}
      aria-label={option.group?option.label+', '+option.group:option.label} data-active={active===index}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{if(!option.disabled)choose(option.value)}}>
      {option.label}{option.value===value&&<Icon name="check" size={15}/>}
     </li>
    </Fragment>)}
   </ul>{!matches.length&&<p role="status">No matching {listLabel.toLowerCase()}</p>}</div>}
  </div>
 </div>;
}
