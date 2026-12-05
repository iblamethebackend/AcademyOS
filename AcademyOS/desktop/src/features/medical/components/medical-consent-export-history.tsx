'use client';

import {useEffect,useRef,useState} from 'react';
import {consentHistoryCsvFilename,type ConsentExportRecord,type MedicalCamp} from '@/features/medical/lib/medical-camps';
import {download} from '@/features/school-setup/lib/model';
import {Field} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/medical-room/camps/consent-register/export-history';
type HistoryPage={records:ConsentExportRecord[];hasMore:boolean;exporters:{id:string;label:string}[]};
const emptyFilters={from:'',through:'',exporter:''};

export function MedicalConsentExportHistory({workspaceId,camp,timezone}:{
  workspaceId:string;camp:MedicalCamp;timezone:string;
}) {
  const [page,setPage]=useState(0);
  const [draft,setDraft]=useState(emptyFilters);
  const [filters,setFilters]=useState(emptyFilters);
  const filtered=Boolean(filters.from||filters.through||filters.exporter);
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const pendingExport=useRef<AbortController|null>(null);
  const filtersChanged=draft.from!==filters.from||draft.through!==filters.through||draft.exporter!==filters.exporter;
  const heading=useRef<HTMLHeadingElement>(null);
  const id='camp-export-history-'+camp.id;
  const params=new URLSearchParams({workspaceId,campus:camp.campusId,camp:camp.id});
  if(filters.from)params.set('from',filters.from);
  if(filters.through)params.set('through',filters.through);
  if(filters.exporter)params.set('exporter',filters.exporter);
  const {data,loading,error,reload}=useAcademicResource<HistoryPage>(
    endpoint+'?'+params+'&page='+page
  );
  const timestamp=dateFormat('en-IN',{
    day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:timezone,timeZoneName:'short',
  });
  useEffect(()=>{
    heading.current?.focus();
    return ()=>pendingExport.current?.abort();
  },[]);

  async function downloadHistory() {
    if(pendingExport.current||!data||filtersChanged)return;
    const controller=new AbortController();
    pendingExport.current=controller;
    setExporting(true);
    setExportError('');
    try {
      const response=await fetch(endpoint+'?'+params,{method:'POST',cache:'no-store',signal:controller.signal});
      if(!response.ok||!response.headers.get('Content-Type')?.startsWith('text/csv')){
        const problem=await response.json().catch(()=>null);
        throw new Error(problem?.error||'The history CSV could not be downloaded.');
      }
      const file=await response.blob();
      if(!controller.signal.aborted)download(consentHistoryCsvFilename(camp.id),file,file.type);
    } catch(caught) {
      if(!controller.signal.aborted)setExportError(caught instanceof Error?caught.message:'The history CSV could not be downloaded.');
    } finally {
      pendingExport.current=null;
      if(!controller.signal.aborted)setExporting(false);
    }
  }

  return <section className="medical-camp-register" id={id} aria-labelledby={id+'-heading'} data-ph-no-capture data-ph-no-record>
    <h4 ref={heading} id={id+'-heading'} tabIndex={-1}>Consent register export history</h4>
    <form className="arts-assets-filters medical-filters medical-export-filters" aria-label="Filter export history"
      onSubmit={event=>{event.preventDefault();setFilters(draft);setPage(0)}}>
      <Field label="From date"><input type="date" value={draft.from} max={draft.through||'9999-12-31'} min="0001-01-01"
        onChange={event=>setDraft({...draft,from:event.target.value})}/></Field>
      <Field label="Through date"><input type="date" value={draft.through} min={draft.from||'0001-01-01'} max="9999-12-31"
        onChange={event=>setDraft({...draft,through:event.target.value})}/></Field>
      <Field label="Exported by"><select value={draft.exporter} disabled={!data}
        onChange={event=>setDraft({...draft,exporter:event.target.value})}>
        <option value="">All exporters</option>
        {!data&&draft.exporter&&<option value={draft.exporter}>Selected exporter</option>}
        {data?.exporters.map(person=><option key={person.id} value={person.id}>{person.label}</option>)}
      </select></Field>
      <button type="submit" className="button" disabled={loading}>Apply filters</button>
      {(filtered||draft.from||draft.through||draft.exporter)&&<button type="button" className="button"
        onClick={()=>{setDraft(emptyFilters);setFilters(emptyFilters);setPage(0)}}>Clear filters</button>}
      <button type="button" className="button" disabled={loading} onClick={reload}>Refresh history</button>
      <button type="button" className="button" disabled={!data||exporting||filtersChanged} onClick={downloadHistory}
        title={filtersChanged?'Apply your filter changes before downloading.':undefined}>
        {exporting?'Downloading…':'Download filtered history (CSV)'}
      </button>
    </form>
    {exportError&&<p role="alert" className="error">{exportError}</p>}
    <p className="medical-visit-meta">Dates use the school time zone ({timezone.replaceAll('_',' ')}).</p>
    {loading&&<p role="status">Loading export history…</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {data&&!data.records.length&&<p>{page>0?'No exports on this page.':filtered?'No exports match these filters.':'No one has exported this register yet.'}</p>}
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
