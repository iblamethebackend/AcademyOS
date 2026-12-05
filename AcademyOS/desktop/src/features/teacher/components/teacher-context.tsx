'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {createTeacherState,removeLegacyTeacherIdentity,validTeacherState,type TeacherState} from '@/features/teacher/lib/model';

import type {StaffAccount} from '@/server/tenancy/staff';

export type TeacherAccount=Omit<StaffAccount,'schoolLogo'|'schoolInitials'> & {schoolLogoUrl?:string;schoolInitials?:string;clerkManagedEmail?:boolean;profile?:{phone:string;bio:string;pendingEmail:string;photoPath?:string;photoUrl?:string}};
const storageKey='academyos.teacher-preview.v1';
type Store={account:TeacherAccount|null;state:TeacherState;ready:boolean;online:boolean;storageError:string;toast:string;sample:boolean;update:(change:(state:TeacherState)=>TeacherState,message?:string)=>void;notify:(message:string)=>void};
const Context=createContext<Store|null>(null);
export function TeacherProvider({children,account=null,sample=false}:{children:ReactNode;account?:TeacherAccount|null;sample?:boolean}){
 const [state,setState]=useState(createTeacherState),[ready,setReady]=useState(sample),[online,setOnline]=useState(true),[storageError,setStorageError]=useState(''),[toast,notify]=useState('');
 useEffect(()=>{
  if(account||sample){setReady(true);return}
  try{const raw=localStorage.getItem(storageKey);if(raw){const saved=JSON.parse(raw);if(validTeacherState(saved))setState(removeLegacyTeacherIdentity(saved));else notify('An older teacher preview could not be restored. A fresh sample workspace is ready.')}}catch{setStorageError('Device storage is unavailable. Changes will last for this tab only.')}
  setReady(true);
 },[account,sample]);
 useEffect(()=>{const connection=()=>setOnline(navigator.onLine);connection();window.addEventListener('online',connection);window.addEventListener('offline',connection);return()=>{window.removeEventListener('online',connection);window.removeEventListener('offline',connection)}},[]);
 useEffect(()=>{if(ready&&!account&&!sample)try{localStorage.setItem(storageKey,JSON.stringify(state));setStorageError('')}catch{setStorageError('Your changes could not be saved on this device. Keep this tab open.')}},[state,ready,account,sample]);
 useEffect(()=>{if(toast){const timer=setTimeout(()=>notify(''),4200);return()=>clearTimeout(timer)}},[toast]);
 function update(change:(current:TeacherState)=>TeacherState,message=''){setState(current=>change(current));if(message)notify(message)}
 return <Context.Provider value={{account,state,ready,online,storageError,toast,sample,update,notify}}>{children}</Context.Provider>;
}
export function useTeacher(){const store=useContext(Context);if(!store)throw new Error('TeacherProvider is missing');return store}
