'use client';
import {useEffect,useState} from 'react';
import {liveSupabase} from '@/lib/supabase/config';
import {browserSupabase} from '@/lib/supabase/browser';
import {getDemoSession,SESSION_KEY} from '@/lib/demo-auth';
export function useLandingAccount(){
 const [account,setAccount]=useState<{loading:boolean;destination:string|null}>({loading:true,destination:null});
 useEffect(()=>{
  let stopped=false,sequence=0;
  async function refresh(){
   const current=++sequence;
   if(!liveSupabase){if(!stopped)setAccount({loading:false,destination:getDemoSession()?'/workspace':null});return}
   try{
    const response=await fetch('/api/account/destination',{cache:'no-store'}),data=await response.json();
    if(stopped||current!==sequence)return;
    if(response.ok&&['/workspace','/teacher','/director','/staff','/dashboard','/register-school'].includes(data.destination))setAccount({loading:false,destination:data.destination});
    else if(response.status===401)setAccount({loading:false,destination:null});
    else setAccount({loading:false,destination:'/login'});
   }catch{if(!stopped&&current===sequence)setAccount({loading:false,destination:'/login'})}
  }
  void refresh();
  const auth=liveSupabase?browserSupabase().auth.onAuthStateChange(event=>{if(['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))setTimeout(()=>{if(!stopped)void refresh()},0)}).data.subscription:null;
  function storage(event:StorageEvent){if(event.key===SESSION_KEY)void refresh()}
  window.addEventListener('focus',refresh);window.addEventListener('academyos-session-changed',refresh);window.addEventListener('storage',storage);
  return()=>{stopped=true;auth?.unsubscribe();window.removeEventListener('focus',refresh);window.removeEventListener('academyos-session-changed',refresh);window.removeEventListener('storage',storage)};
 },[]);
 return account;
}
