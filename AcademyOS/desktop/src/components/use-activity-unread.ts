'use client';

import {useCallback,useEffect,useState} from 'react';

function readSeenIds(key:string):string[]{
  try{
    const stored=JSON.parse(localStorage.getItem(key)||'[]');
    if(Array.isArray(stored))return stored.filter(id=>typeof id==='string').slice(0,100);
  }catch{/* Use this tab's read state if storage is unavailable. */}
  return [];
}

export function useActivityUnread(scope:string,activity:{id:string}[]){
  const [seen,setSeen]=useState<{scope:string;ids:string[]}|null>(null);
  const key='academyos.activity-seen.v1:'+scope;

  useEffect(()=>{
    function sync(event:StorageEvent){
      if(event.key===key)setSeen({scope,ids:readSeenIds(key)});
    }
    setSeen({scope,ids:readSeenIds(key)});
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key,scope]);

  useEffect(()=>{
    if(seen?.scope!==scope)return;
    const stored=readSeenIds(key);
    if(seen.ids.every(id=>stored.includes(id)))return;
    const ids=[...new Set([...seen.ids,...stored])].slice(0,100);
    try{localStorage.setItem(key,JSON.stringify(ids))}catch{/* The badge still updates in this tab. */}
  },[key,scope,seen]);

  const markSeen=useCallback((ids:string[])=>setSeen(previous=>{
    if(previous?.scope!==scope||ids.every(id=>previous.ids.includes(id)))return previous;
    return {scope,ids:[...new Set([...ids,...previous.ids])].slice(0,100)};
  }),[scope]);
  const seenIds=seen?.scope===scope?seen.ids:null;
  return {seenIds,markSeen,hasUnread:seenIds!==null&&activity.some(item=>!seenIds.includes(item.id))};
}
