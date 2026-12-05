'use client';

import {createContext,useCallback,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {changeSourcesFor,pokeChangeFeed} from '@/shared/lib/change-feed';
import {useWorkspaceChanges} from './change-feed-provider';

export type AcademicRequest = <T>(url:string,options?:RequestInit)=>Promise<T>;
export type SampleAcademicSource = {
  request:AcademicRequest;
  read:<T>(url:string)=>T;
  subscribe:(listener:()=>void)=>()=>void;
  version:()=>number;
};
export const SampleAcademicContext = createContext<SampleAcademicSource|null>(null);
const noSubscription = () => () => {};
const initialVersion = () => 0;

export async function academicRequest<T>(url: string, options?: RequestInit): Promise<T> {
  if (typeof window!=='undefined' && window.location.pathname.startsWith('/platform/preview/')) {
    throw new Error('This action is unavailable in the sample workspace.');
  }
  const response = await fetch(url,{cache:'no-store',...options});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The school records could not be reached.');
  const method = (options?.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && url.startsWith('/api/')) pokeChangeFeed();
  return result;
}

export function useAcademicRequest() {
  return useContext(SampleAcademicContext)?.request ?? academicRequest;
}

export function useSampleAcademicData() {
  return useContext(SampleAcademicContext)!==null;
}

export function useAcademicResource<T>(url: string | undefined, keepPreviousData = false, dependencies?: readonly string[]) {
  const request = useAcademicRequest();
  const sample = useContext(SampleAcademicContext);
  const version=useSyncExternalStore(sample?.subscribe??noSubscription,sample?.version??initialVersion,initialVersion);
  const [attempt,setAttempt] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [result,setResult] = useState<{key:string;url:string;data?:T;error?:string}>();
  const key = url + ':' + attempt;
  const local=useMemo(()=>{
    if(!sample||!url) return undefined;
    try {return {data:sample.read<T>(url),error:undefined,version};}
    catch (error) {return {data:undefined,error:(error as Error).message,version};}
  },[sample,url,version,attempt]);
  useEffect(()=>{
    if (!url||sample) return;
    const controller = new AbortController();
    request<T>(url,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({key,url,data})})
      .catch((error:Error)=>{if(!controller.signal.aborted)setResult({key,url,error:error.message})});
    return ()=>controller.abort();
  },[key,url,request,sample]);
  useEffect(()=>{
    if (!url || !refresh || sample) return;
    const controller = new AbortController();
    academicRequest<T>(url,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult(previous=>previous?.key!==key||
        (previous.data!==undefined&&JSON.stringify(previous.data)===JSON.stringify(data))?previous:{key,url,data})})
      .catch(()=>{});
    return ()=>controller.abort();
    // Only a change notification starts a background refresh; the key effect above handles url/reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[refresh]);
  useWorkspaceChanges(url && !sample ? dependencies ?? changeSourcesFor(url) : undefined,()=>setRefresh(value=>value+1));
  const current = result?.key === key ? result : undefined;
  const reload = useCallback(()=>setAttempt(value=>value+1),[]);
  if(sample) return {data:local?.data,error:local?.error,loading:false,reload};
  const data = keepPreviousData && url && result?.url===url ? result.data : current?.data;
  return {data,error:current?.error,loading:!!url&&!current,reload};
}
