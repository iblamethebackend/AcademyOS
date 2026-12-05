'use client';

import {useCallback,useEffect,useState} from 'react';
import {changeSourcesFor,pokeChangeFeed} from '@/shared/lib/change-feed';
import {useWorkspaceChanges} from './change-feed-provider';

export async function academicRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url,{cache:'no-store',...options});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The school records could not be reached.');
  // A saved change refreshes the other panels on screen (and other dashboards) straight away.
  const method = (options?.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && url.startsWith('/api/')) pokeChangeFeed();
  return result;
}

/**
 * Loads `url` and keeps it current: when the school's change feed reports a change to a table this endpoint
 * reads (see lib/change-feed.ts), the data is refetched silently. Current data stays on screen meanwhile and a
 * failed background refresh is ignored. `dependencies` overrides the tables derived from the endpoint.
 */
export function useAcademicResource<T>(url: string | undefined, keepPreviousData = false, dependencies?: readonly string[]) {
  const [attempt,setAttempt] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [result,setResult] = useState<{key:string;url:string;data?:T;error?:string}>();
  const key = url + ':' + attempt;
  useEffect(()=>{
    if (!url) return;
    const controller = new AbortController();
    academicRequest<T>(url,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({key,url,data})})
      .catch((error:Error)=>{if(!controller.signal.aborted)setResult({key,url,error:error.message})});
    return ()=>controller.abort();
  },[key,url]);
  useEffect(()=>{
    if (!url || !refresh) return;
    const controller = new AbortController();
    academicRequest<T>(url,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult(previous=>previous?.key!==key||
        (previous.data!==undefined&&JSON.stringify(previous.data)===JSON.stringify(data))?previous:{key,url,data})})
      .catch(()=>{});
    return ()=>controller.abort();
    // Only a change notification starts a background refresh; the key effect above handles url/reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[refresh]);
  useWorkspaceChanges(url ? dependencies ?? changeSourcesFor(url) : undefined,()=>setRefresh(value=>value+1));
  const current = result?.key === key ? result : undefined;
  const reload = useCallback(()=>setAttempt(value=>value+1),[]);
  const data = keepPreviousData && url && result?.url===url ? result.data : current?.data;
  return {data,error:current?.error,loading:!!url&&!current,reload};
}
