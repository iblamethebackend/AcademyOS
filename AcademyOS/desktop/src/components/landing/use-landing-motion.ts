'use client';

import {useEffect,type RefObject} from 'react';

export function useLandingMotion(root:RefObject<HTMLDivElement|null>,paused:boolean){
 useEffect(()=>{
  const element=root.current;
  if(!element||paused||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(entry.isIntersecting){
     entry.target.classList.add('is-visible');
     observer.unobserve(entry.target);
    }
   }
  });
  element.querySelectorAll('[data-lp-reveal]').forEach(node=>observer.observe(node));
  element.dataset.revealsReady='true';
  return ()=>{observer.disconnect();delete element.dataset.revealsReady};
 },[root,paused]);
 useEffect(()=>{
  if(!paused)return;
  const previous=document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior='auto';
  return ()=>{document.documentElement.style.scrollBehavior=previous};
 },[paused]);
}
