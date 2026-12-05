'use client';
import {useEffect,useState} from 'react';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {getDemoSession,SESSION_KEY} from '@/features/account/lib/demo-auth';
type LandingProfile={name:string;email:string;imageUrl:string};
export type LandingAccount={loading:boolean;destination:string|null;profile?:LandingProfile};
export function useLandingAccount(enabled=true,initialAccount?:LandingAccount){
 const [account,setAccount]=useState<LandingAccount>(initialAccount??{loading:true,destination:null});
 useEffect(()=>{
  if(!enabled)return;
  let stopped=false,sequence=0;
  function unavailable(){
   setAccount(previous=>previous.loading?{loading:false,destination:'/login'}:previous);
  }
  async function refresh(){
   const current=++sequence;
   if(!liveSupabase){
    const session=getDemoSession();
    if(!stopped)setAccount(session?{loading:false,destination:'/workspace',profile:{name:'',email:session.email,imageUrl:''}}:{loading:false,destination:null});
    return;
   }
   try{
    const response=await fetch('/api/account/destination',{cache:'no-store'}),data=await response.json();
    if(stopped||current!==sequence)return;
    if(response.ok&&['/workspace','/teacher','/director','/staff','/dashboard','/register-school'].includes(data.destination))setAccount({loading:false,destination:data.destination,profile:data.profile});
    else if(response.status===401)setAccount({loading:false,destination:null});
    else unavailable();
   }catch{if(!stopped&&current===sequence)unavailable()}
  }
  void refresh();
  const auth=liveSupabase&&document.documentElement.dataset.clerkAuth!=='connected'?browserSupabase().auth.onAuthStateChange(event=>{if(['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))setTimeout(()=>{if(!stopped)void refresh()},0)}).data.subscription:null;
  function storage(event:StorageEvent){if(event.key===SESSION_KEY)void refresh()}
  window.addEventListener('focus',refresh);window.addEventListener('academyos-session-changed',refresh);window.addEventListener('storage',storage);
  return()=>{stopped=true;auth?.unsubscribe();window.removeEventListener('focus',refresh);window.removeEventListener('academyos-session-changed',refresh);window.removeEventListener('storage',storage)};
 },[enabled]);
 return account;
}
