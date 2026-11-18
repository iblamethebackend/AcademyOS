'use client';
import {useEffect,useState} from 'react';
import {Icon} from './icons';
import './app-update-notice.css';
const dismissedKey='academyos.dismissed-app-version';
export function AppUpdateNotice({currentVersion,enabled}:{currentVersion:string;enabled:boolean}){
 const [available,setAvailable]=useState(''),[dismissed,setDismissed]=useState(''),[saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!enabled||!currentVersion)return;
  try{setDismissed(sessionStorage.getItem(dismissedKey)||'')}catch{/* Dismissal still works for this page. */}
  let stopped=false,lastCheck=0,request:AbortController|null=null;
  async function check(){
   if(stopped||document.visibilityState!=='visible'||!navigator.onLine||request||Date.now()-lastCheck<15000)return;
   lastCheck=Date.now();const controller=new AbortController();request=controller;
   const timeout=window.setTimeout(()=>controller.abort(),8000);
   try{
    // Native fetch deliberately avoids router/deployment-pinned navigation requests.
    const response=await fetch('/api/version?_='+Date.now(),{cache:'no-store',credentials:'omit',signal:controller.signal});
    if(!response.ok)return;
    const data=await response.json();
    if(!stopped&&typeof data.version==='string'&&/^[a-zA-Z0-9._-]{7,128}$/.test(data.version))setAvailable(data.version===currentVersion?'':data.version);
   }catch{/* Offline, deployment changes and temporary errors never interrupt work. */}
   finally{window.clearTimeout(timeout);if(request===controller)request=null}
  }
  const initial=window.setTimeout(check,5000),interval=window.setInterval(check,60000);
  window.addEventListener('focus',check);window.addEventListener('online',check);document.addEventListener('visibilitychange',check);
  return()=>{stopped=true;request?.abort();window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener('focus',check);window.removeEventListener('online',check);document.removeEventListener('visibilitychange',check)};
 },[currentVersion,enabled]);
 if(!available||available===dismissed)return null;
 function later(){setDismissed(available);try{sessionStorage.setItem(dismissedKey,available)}catch{/* Keep the in-memory dismissal. */}}
 function reload(){
  if(document.querySelector('.ws-save-state[data-saving="true"],form[aria-busy="true"]')){setSaving(true);return}
  window.location.reload();
 }
 return <aside className="app-update-notice" aria-label="Application update"><div className="app-update-symbol"><Icon name="spark" size={21}/></div><div className="app-update-copy"><div role="status" aria-live="polite"><strong>A new version is available</strong><p>{saving?'Changes are still saving. Please try reloading in a moment.':'Save any unfinished work, then reload to get the latest improvements.'}</p></div><div className="app-update-actions"><button type="button" className="app-update-reload" onClick={reload}>Reload now<Icon name="arrow" size={14}/></button><button type="button" className="app-update-later" onClick={later}>Later</button></div></div><button type="button" className="app-update-dismiss" aria-label="Dismiss update notice" onClick={later}><Icon name="close" size={15}/></button></aside>;
}
