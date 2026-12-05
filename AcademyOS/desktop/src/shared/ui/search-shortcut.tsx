'use client';

import {useEffect} from 'react';

function findSearch(scope:ParentNode,selector:string){
 return Array.from(scope.querySelectorAll<HTMLElement>(selector)).find(control=>
  !control.matches(':disabled')&&control.getClientRects().length>0&&getComputedStyle(control).visibility==='visible'
 );
}

export function SearchShortcut(){
 useEffect(()=>{
  function onKeyDown(event:KeyboardEvent){
   const command=(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k';
   const slash=event.key==='/'&&!event.ctrlKey&&!event.metaKey;
   if((!command&&!slash)||event.defaultPrevented||event.repeat||event.isComposing||event.altKey)return;
   const target=event.target;
   if(slash&&target instanceof HTMLElement&&(target.isContentEditable||target.closest('input,textarea,select')))return;
   const dialog=Array.from(document.querySelectorAll('dialog[open]')).at(-1);
   if(command){
    const launcher=!dialog&&findSearch(document,'.app-global-search [data-search-control="trigger"]');
    if(launcher){event.preventDefault();launcher.click();}
    return;
   }
   const currentSection=target instanceof HTMLElement?target.closest('section, form'):null;
   const fieldSelector='[data-search-field]';
   const field=dialog?findSearch(dialog,fieldSelector):currentSection?findSearch(currentSection,fieldSelector):undefined;
   const trigger=dialog?undefined:findSearch(document,'[data-search-control="trigger"]');
   const control=field||trigger||(!dialog&&findSearch(document,fieldSelector));
   if(!control)return;
   event.preventDefault();
   if(control===trigger)control.click();
   else control.focus();
  }
  window.addEventListener('keydown',onKeyDown);
  return ()=>window.removeEventListener('keydown',onKeyDown);
 },[]);
 return null;
}
