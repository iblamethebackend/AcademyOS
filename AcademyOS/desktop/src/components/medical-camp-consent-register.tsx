'use client';

import {useEffect,useRef,useState} from 'react';
import type {ConsentStatus,MedicalCamp} from '@/lib/medical-camps';
import type {MedicalStudent} from '@/lib/medical-room';
import {Badge,Field} from './ui';
import {useAcademicResource} from './use-academic-resource';

const labels={approved:'Approved',declined:'Declined',pending:'Pending'} satisfies Record<ConsentStatus,string>;
type RegisterPage={records:(MedicalStudent & {status:ConsentStatus})[];hasMore:boolean};

export function MedicalCampConsentRegister({workspaceId,camp}:{workspaceId:string;camp:MedicalCamp}) {
  const [filter,setFilter]=useState('all');
  const [page,setPage]=useState(0);
  const heading=useRef<HTMLHeadingElement>(null);
  const id='camp-consent-'+camp.id;
  const resource=useAcademicResource<RegisterPage>('/api/staff/medical-room/camps/consent-register?'+new URLSearchParams({
    workspaceId,campus:camp.campusId,camp:camp.id,status:filter,page:String(page),
  }));
  useEffect(()=>{heading.current?.focus()},[]);

  return <section className="medical-camp-register" id={id} aria-labelledby={id+'-heading'} data-ph-no-capture data-ph-no-record>
    <h4 ref={heading} id={id+'-heading'} tabIndex={-1}>Consent register</h4>
    <div className="arts-assets-filters medical-filters">
      <Field label="Consent status"><select value={filter} onChange={event=>{setFilter(event.target.value);setPage(0)}}>
        <option value="all">All students</option>
        {Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}
      </select></Field>
      <button type="button" className="button" disabled={resource.loading} onClick={resource.reload}>Refresh register</button>
    </div>
    {resource.loading&&<p role="status">Loading consent register…</p>}
    {resource.error&&<p role="alert" className="error">{resource.error}</p>}
    {resource.data&&!resource.data.records.length&&<p>{filter==='all'?'No students on this page.':'No students on this page with that consent status.'}</p>}
    {!!resource.data?.records.length&&<ul className="arts-assets-list" aria-label="Student consent">
      {resource.data.records.map(student=><li key={student.id} className="arts-asset-row">
        <div className="arts-asset-main"><strong>{student.name}</strong>
          {student.reference&&<p>Admission no. {student.reference}</p>}
        </div>
        <Badge tone={student.status==='approved'?'sage':student.status==='declined'?'rose':'neutral'}>{labels[student.status]}</Badge>
      </li>)}
    </ul>}
    {(page>0||resource.data?.hasMore)&&<nav className="arts-assets-pagination" aria-label="Consent register pages">
      <button type="button" className="button" disabled={page===0||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!resource.data?.hasMore||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </section>;
}
