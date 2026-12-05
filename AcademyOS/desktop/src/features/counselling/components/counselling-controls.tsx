'use client';

import {academicRequest,type AcademicRequest} from '@/shared/hooks/use-academic-resource';
import '@/features/counselling/styles/counselling.css';
import {dateFormat} from '@/shared/lib/dates';

export const counsellingDateLabel = (date: string) =>
  dateFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));

export function counsellingUrl(endpoint: string, workspaceId: string, params: Record<string,string>) {
  return endpoint+'?'+new URLSearchParams({workspaceId,...params});
}

export function saveCounselling<T={ok:true}>(endpoint: string, values: Record<string,unknown>, request:AcademicRequest=academicRequest) {
  return request<T>(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values),
  });
}

export function CounsellingPages({page,hasMore,disabled,onChange}:{page:number;hasMore?:boolean;disabled?:boolean;onChange:(page:number)=>void}) {
  if (!page && !hasMore) return null;
  return <nav className="counselling-pages" aria-label="Record pages">
    <button type="button" className="button" disabled={disabled||page===0} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={disabled||!hasMore} onClick={()=>onChange(page+1)}>Next</button>
  </nav>;
}

export function CounsellingError({error,retry}:{error?:string;retry?:()=>void}) {
  if (!error) return null;
  return <div className="counselling-error" role="alert">
    <p>{error}</p>{retry&&<button type="button" className="button" onClick={retry}>Retry</button>}
  </div>;
}
