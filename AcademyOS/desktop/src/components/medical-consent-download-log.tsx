'use client';

import {useEffect, useRef, useState} from 'react';
import type {MedicalCamp} from '@/lib/medical-camps';
import {dateLabel} from '@/lib/teacher/model';
import {Field} from './ui';
import {useAcademicResource} from './use-academic-resource';

type DownloadRecord = {
  id:string; downloadedBy:string; downloadedAt:string; from:string|null; through:string|null;
  exporter:string|null; exports:number;
};
type DownloadPage = {records:DownloadRecord[]; hasMore:boolean; downloaders:{id:string;label:string}[]};
const emptyFilters = {from:'',through:'',downloader:''};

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
  const [draft,setDraft] = useState(emptyFilters);
  const [filters,setFilters] = useState(emptyFilters);
  const filtered = Boolean(filters.from || filters.through || filters.downloader);
  const params = new URLSearchParams({workspaceId,campus:camp.campusId,camp:camp.id,page:String(page)});
  if (filters.from) params.set('from',filters.from);
  if (filters.through) params.set('through',filters.through);
  if (filters.downloader) params.set('downloader',filters.downloader);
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
    <h4 id={id+'-heading'} ref={heading} tabIndex={-1}>Export history CSV downloads</h4>
    <form className="arts-assets-filters medical-filters medical-export-filters" aria-label="Filter CSV downloads"
      onSubmit={event=>{event.preventDefault();setFilters(draft);setPage(0);}}>
      <Field label="Downloaded from"><input type="date" min="0001-01-01" max={draft.through || '9999-12-31'}
        value={draft.from} onChange={event=>setDraft({...draft,from:event.target.value})}/></Field>
      <Field label="Downloaded through"><input type="date" min={draft.from || '0001-01-01'} max="9999-12-31"
        value={draft.through} onChange={event=>setDraft({...draft,through:event.target.value})}/></Field>
      <Field label="Downloaded by"><select value={draft.downloader} disabled={!data}
        onChange={event=>setDraft({...draft,downloader:event.target.value})}>
        <option value="">All downloaders</option>
        {!data && draft.downloader && <option value={draft.downloader}>Selected downloader</option>}
        {data?.downloaders?.map(person=><option key={person.id} value={person.id}>{person.label}</option>)}
      </select></Field>
      <button type="submit" className="button" disabled={loading}>Apply filters</button>
      {(filtered || draft.from || draft.through || draft.downloader) && <button type="button" className="button"
        onClick={()=>{setDraft(emptyFilters);setFilters(emptyFilters);setPage(0);}}>Clear filters</button>}
      <button type="button" className="button" onClick={reload} disabled={loading}>Refresh download log</button>
    </form>
    <p className="medical-visit-meta">Download dates use the school time zone ({timezone.replaceAll('_',' ')}).</p>
    {loading && <p role="status">Loading CSV downloads…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {data && !data.records.length && <p>{page ? 'No downloads on this page.' : filtered ? 'No downloads match these filters.' : 'No one has downloaded the export history CSV for this camp yet.'}</p>}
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
