
'use client';

import {useState,type RefObject} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {MedicalStudent} from '@/features/medical/lib/medical-room';
import {Field} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function MedicalStudentSearch({workspaceId,campus,inputRef,onSelect,viewProfile=false,campId}:{
  workspaceId:string;campus:string;inputRef:RefObject<HTMLInputElement|null>;
  onSelect:(student:MedicalStudent)=>void;viewProfile?:boolean;campId?:string;
}) {
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const endpoint=campId?'/api/staff/medical-room/camps/attendance':'/api/staff/medical-room';
  const results=useAcademicResource<{records:MedicalStudent[]}>(campus&&search.length>=2
    ? endpoint+'?'+new URLSearchParams({workspaceId,view:'students',campus,q:search,...(campId?{camp:campId}:{})}):undefined);
  return <div>
    <Field label="Find a student"><input ref={inputRef} type="search" disabled={!campus} value={query} autoComplete="off"
      placeholder="Name or admission number" maxLength={100} onChange={event=>setQuery(event.target.value)}/></Field>
    {results.error&&<p className="error" role="alert">{results.error}{' '}
      <button type="button" className="text-button" onClick={results.reload}>Retry</button></p>}
    {results.loading&&<AppLoading label="Finding students…"/>}
    {results.data&&search===query.trim()&&(results.data.records.length
      ?<ul className="medical-student-results" aria-label="Matching students">{results.data.records.map(item=>{
        const label=item.name+(item.reference?' · '+item.reference:'');
        return <li key={item.id}><button type="button" className="button" onClick={()=>onSelect(item)}
          aria-label={viewProfile?'View health profile for '+label:undefined}>{label}</button></li>;
      })}</ul>:<p>{campId?'No students available to add. If a student already has an entry, search the register.'
        :'No students match this search at the selected campus.'}</p>)}
  </div>;
}
