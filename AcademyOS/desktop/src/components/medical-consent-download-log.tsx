'use client';

import {useEffect, useRef, useState} from 'react';
import type {MedicalCamp} from '@/lib/medical-camps';
import {dateLabel} from '@/lib/teacher/model';
import {useAcademicResource} from './use-academic-resource';

type DownloadRecord = {
  id:string; downloadedBy:string; downloadedAt:string; from:string|null; through:string|null;
  exporter:string|null; exports:number;
};
type DownloadPage = {records:DownloadRecord[]; hasMore:boolean};

function dateRange(from:string|null, through:string|null) {
  const fullDate = (date:string) => dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
  if (from && through) return from === through ? fullDate(from) : fullDate(from)+' – '+fullDate(through);
  if (from) return 'From '+fullDate(from);
  if (through) return 'Through '+fullDate(through);
  return 'All dates';
}

export function MedicalConsentDownloadLog({workspaceId,camp,timezone}:{
  workspaceId:string; camp:MedicalCamp; timezone:string;
}) {
  const [page,setPage] = useState(0);
  const params = new URLSearchParams({workspaceId,campus:camp.campusId,camp:camp.id,page:String(page)});
  const {data,loading,error,reload} = useAcademicResource<DownloadPage>(
    '/api/staff/medical-room/camps/consent-register/export-history/downloads?'+params
  );
  const timestamp = new Intl.DateTimeFormat('en-IN',{
    day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:timezone,timeZoneName:'short',
  });
  const id = 'camp-download-log-'+camp.id;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{ heading.current?.focus(); },[]);

  return <section id={id} aria-labelledby={id+'-heading'} className="medical-camp-register" data-ph-no-capture data-ph-no-record>
    <div className="arts-asset-controls">
      <h4 id={id+'-heading'} ref={heading} tabIndex={-1}>Export history CSV downloads</h4>
      <button type="button" className="button" onClick={reload} disabled={loading}>Refresh download log</button>
    </div>
    {loading && <p role="status">Loading CSV downloads…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {data && !data.records.length && <p>{page ? 'No downloads on this page.' : 'No one has downloaded the export history CSV for this camp yet.'}</p>}
    {!!data?.records.length && <ul aria-label="CSV downloads" className="arts-assets-list">
      {data.records.map(entry=><li key={entry.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <strong>{entry.downloadedBy}</strong>
          <p><time dateTime={entry.downloadedAt}>{timestamp.format(new Date(entry.downloadedAt))}</time></p>
          <p>{dateRange(entry.from,entry.through)} · {entry.exporter ? 'Exported by '+entry.exporter : 'All exporters'}</p>
        </div>
        <span>{entry.exports} {entry.exports === 1 ? 'export' : 'exports'} included</span>
      </li>)}
    </ul>}
    {(page > 0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="CSV download log pages">
      <button type="button" className="button" disabled={!page || loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore || loading || page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </section>;
}
