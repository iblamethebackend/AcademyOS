'use client';

import {useCallback,useEffect,useState} from 'react';

export async function academicRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url,{cache:'no-store',...options});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The school records could not be reached.');
  return result;
}

export function useAcademicResource<T>(url: string | undefined, keepPreviousData = false) {
  const [attempt,setAttempt] = useState(0);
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
  const current = result?.key === key ? result : undefined;
  const reload = useCallback(()=>setAttempt(value=>value+1),[]);
  const data = keepPreviousData && url && result?.url===url ? result.data : current?.data;
  return {data,error:current?.error,loading:!!url&&!current,reload};
}
