'use client';

import {useEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from 'react';
import {Check,ChevronsUpDown,Search} from 'lucide-react';

export type MacOption = {value:string;label:string;icon?:ReactNode};

export function MacSelect({id,label,ariaLabel,describedBy,invalid,disabled,options,value,onChange,display}:{
 id?:string;
 label:string;
 ariaLabel?:string;
 describedBy?:string;
 invalid?:boolean;
 disabled?:boolean;
 options:MacOption[];
 value:string;
 onChange:(value:string)=>void;
 display?:ReactNode;
}){
 const listId=useId();
 const trigger=useRef<HTMLButtonElement>(null);
 const search=useRef<HTMLInputElement>(null);
 const list=useRef<HTMLUListElement>(null);
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const [active,setActive]=useState(0);
 const selected=options.find(option=>option.value===value);
 const matches=options.filter(option=>option.label.toLowerCase().includes(query.trim().toLowerCase()));
 const activeId=matches[active]?`${listId}-${active}`:undefined;
 const searchable=options.length>8;

 useEffect(()=>{
  if(open)(search.current??list.current)?.focus({preventScroll:true});
 },[open]);
 useEffect(()=>{
  if(open&&activeId)document.getElementById(activeId)?.scrollIntoView({block:'nearest'});
 },[open,activeId]);

 function show(){
  setQuery('');
  setActive(Math.max(0,options.findIndex(option=>option.value===value)));
  setOpen(true);
 }
 function close(){
  trigger.current?.focus({preventScroll:true});
  setOpen(false);
 }
 function choose(option:MacOption){
  onChange(option.value);
  close();
 }
 function navigate(event:KeyboardEvent){
  if(event.key==='Escape'){
   event.preventDefault();
   event.stopPropagation();
   close();
   return;
  }
  if(event.key==='Enter'){
   event.preventDefault();
   if(matches[active])choose(matches[active]);
  }
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   const offset=event.key==='ArrowDown'?1:-1;
   setActive(index=>matches.length?(index+offset+matches.length)%matches.length:0);
  }
 }
 return <div className="mac-select" onBlur={event=>{
  if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);
 }}>
  <button ref={trigger} id={id} type="button" title={selected?.label} className="mac-select-trigger"
   disabled={disabled} aria-label={ariaLabel??`${label}, ${selected?.label??'Choose an option'}`}
   aria-haspopup="listbox" aria-expanded={open} aria-controls={open?listId:undefined}
   aria-invalid={invalid} aria-describedby={describedBy}
   onClick={()=>open?close():show()} onKeyDown={event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
     event.preventDefault();
     show();
    }
   }}>
   {display??<span className="mac-select-value">{selected?.label??'Choose an option'}</span>}
   <ChevronsUpDown size={12} aria-hidden="true"/>
  </button>
  {open&&<div className="mac-select-panel" onKeyDown={navigate}>
   {searchable&&<div className="mac-select-search">
    <Search size={14} aria-hidden="true"/>
    <input ref={search} role="combobox" aria-expanded="true" aria-controls={listId}
     aria-activedescendant={activeId} aria-autocomplete="list" aria-label={`Search ${label.toLowerCase()}`}
     value={query} placeholder="Search…" onChange={event=>{setQuery(event.target.value);setActive(0);}}/>
   </div>}
   <ul ref={list} id={listId} role="listbox" aria-label={label} tabIndex={searchable?-1:0}
    aria-activedescendant={searchable?undefined:activeId}>
    {matches.map((option,index)=><li key={option.value} id={`${listId}-${index}`} role="option"
     aria-selected={option.value===value} data-active={index===active} onMouseDown={event=>event.preventDefault()}
     onMouseMove={()=>setActive(index)} onClick={()=>choose(option)}>
     <span className="mac-select-check">{option.value===value&&<Check size={14} aria-hidden="true"/>}</span>
     {option.icon}<span>{option.label}</span>
    </li>)}
   </ul>
   {!matches.length&&<p className="mac-select-empty" role="status">No matching options</p>}
  </div>}
 </div>;
}
