'use client';

import {useEffect,useRef,useState} from 'react';
import type {MedicalCamp} from '@/lib/medical-camps';
import {useAcademicResource} from './use-academic-resource';

type ExportRecord={id:string;exporter:string;exportedAt:string;students:number};
type HistoryPage={records:ExportRecord[];hasMore:boolean};

export function MedicalConsentExportHistory({workspaceId,camp,timezone}:{
  workspaceId:string;camp:MedicalCamp;timezone:string;
}) {
  const [page,setPage]=useState(0);
  const heading=useRef<HTMLHeadingElement>(null);
  const id='camp-export-history-'+camp.id;
  const params=new URLSearchParams({workspaceId,campus:camp.campusId,camp:camp.id,page:String(page)});
  const {data,loading,error,reload}=useAcademicResource<HistoryPage>(
    '/api/staff/medical-room/camps/consent-register/export-history?'+params
  );
  const timestamp=new Intl.DateTimeFormat('en-IN',{
    day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:timezone,timeZoneName:'short',
  });
  useEffect(()=>{heading.current?.focus()},[]);

  return <section className="medical-camp-register" id={id} aria-labelledby={id+'-heading'} data-ph-no-capture data-ph-no-record>
    <h4 ref={heading} id={id+'-heading'} tabIndex={-1}>Consent register export history</h4>
    <button type="button" className="button" disabled={loading} onClick={reload}>Refresh history</button>
    {loading&&<p role="status">Loading export history…</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {data&&!data.records.length&&<p>{page===0?'No one has exported this register yet.':'No exports on this page.'}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Register exports">
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <strong>{record.exporter}</strong>
          <p><time dateTime={record.exportedAt}>{timestamp.format(new Date(record.exportedAt))}</time></p>
        </div>
        <span>{record.students} {record.students===1?'student':'students'}</span>
      </li>)}
    </ul>}
    {(page>0||data?.hasMore)&&<nav className="arts-assets-pagination" aria-label="Export history pages">
      <button type="button" className="button" disabled={!page||loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </section>;
}
