'use client';
import {useLayoutEffect,useRef} from 'react';

export function WorkspaceTabIndicator({currentId}:{currentId:string}){
 const indicator=useRef<HTMLSpanElement>(null);
 const previous=useRef<HTMLAnchorElement|null>(null);
 const flight=useRef<Animation|null>(null);
 useLayoutEffect(()=>{
  const drop=indicator.current;
  const nav=drop?.parentElement;
  const target=nav?.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
  if(!drop||!nav||!target)return;
  const source=previous.current;
  previous.current=target;
  const from=flight.current?drop.getBoundingClientRect():source?.getBoundingClientRect();
  flight.current?.cancel();
  flight.current=null;
  nav.removeAttribute('data-tab-flow');
  if(typeof drop.animate!=='function'||!from?.height||source===target||!nav.clientHeight||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const to=target.getBoundingClientRect(),bounds=nav.getBoundingClientRect();
  const dx=from.x+from.width/2-to.x-to.width/2,dy=from.y+from.height/2-to.y-to.height/2;
  if(!to.height||!to.width||Math.hypot(dx,dy)<1)return;
  Object.assign(drop.style,{left:to.left-bounds.left+nav.scrollLeft+'px',top:to.top-bounds.top+nav.scrollTop+'px',width:to.width+'px',height:to.height+'px'});
  nav.setAttribute('data-tab-flow','');
  const pose=(x:number,y:number,w:number,h:number)=>'translate('+x+'px,'+y+'px) scale('+w+','+h+')';
  const animation=drop.animate([
   {transform:pose(dx,dy,from.width/to.width,from.height/to.height),borderRadius:'10px'},
   {offset:.44,transform:pose(dx*.52,dy*.52,.38,1+Math.min(.7,Math.abs(dy)/200)),borderRadius:'50%'},
   {offset:.83,transform:pose(0,dy*-.012,1.035,.92),borderRadius:'14px'},
   {transform:pose(0,0,1,1),borderRadius:'10px'}
  ],{duration:300,easing:'cubic-bezier(.35,0,.2,1)'});
  flight.current=animation;
  animation.onfinish=()=>{if(flight.current===animation){flight.current=null;nav.removeAttribute('data-tab-flow')}};
 },[currentId]);
 useLayoutEffect(()=>()=>{flight.current?.cancel();flight.current=null},[]);
 return <span ref={indicator} className="ws-tab-drop" aria-hidden="true"/>;
}
