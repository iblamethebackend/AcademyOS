'use client';
import {useEffect} from 'react';

/** Motion runs in CSS when an interaction occurs; scrolling stays browser-native. */
export function AppMotion(){
 useEffect(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const root=document.documentElement;
  function sync(){root.dataset.motion=document.hidden?'paused':reduced.matches?'reduced':'ready'}
  sync();
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',sync);
  return()=>{document.removeEventListener('visibilitychange',sync);reduced.removeEventListener('change',sync);delete root.dataset.motion};
 },[]);
 return null;
}
