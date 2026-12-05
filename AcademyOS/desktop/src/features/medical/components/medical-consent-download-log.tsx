'use client';

import {useEffect, useRef, useState} from 'react';
import {
  consentDownloadLogCsvFilename, consentDownloadLogExportCsvFilename,
  consentHistoryCsvDownloadsFilename, type ConsentHistoryCsvDownload,
  type ConsentDownloadLogExport, type ConsentDownloadRecord, type MedicalCamp,
} from '@/features/medical/lib/medical-camps';
import {download} from '@/features/school-setup/lib/model';
import {dateLabel} from '@/features/teacher/lib/model';
import {Field} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint = '/api/staff/medical-room/camps/consent-register/export-history/downloads';
type LogExportPage = {records:ConsentDownloadLogExport[]; hasMore:boolean; exporters:{id:string;label:string}[]};
type ExportHistoryDownloadPage = {records:ConsentHistoryCsvDownload[]; hasMore:boolean; downloaders:{id:string;label:string}[]};
const emptyExportFilters = {from:'',through:'',exporter:''};
type DownloadPage = {records:ConsentDownloadRecord[]; hasMore:boolean; downloaders:{id:string;label:string}[]};
const emptyFilters = {from:'',through:'',downloader:''};

function dateRange(from:string|null, through:string|null) {
  const fullDate = (date:string) => dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
  if (from && through) return from === through ? fullDate(from) : fullDate(from)+' – '+fullDate(through);
  if (from) return 'From '+fullDate(from);
  if (through) return 'Through '+fullDate(through);
  return 'All dates';
}

function useMedicalCsvDownload(url:string,filename:string,ready:boolean) {
  const [exporting,setExporting] = useState(false);
  const [exportError,setExportError] = useState('');
  const pending = useRef<AbortController|null>(null);

  async function downloadCsv() {
    if (pending.current || !ready) return;
    const controller = new AbortController();
    pending.current = controller;
    setExporting(true);
    setExportError('');
    try {
      const response = await fetch(url,{method:'POST',cache:'no-store',signal:controller.signal});
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/csv')) {
        const problem = await response.json().catch(()=>null);
        throw new Error(problem?.error || 'The CSV could not be downloaded.');
      }
      const file = await response.blob();
      if (!controller.signal.aborted) download(filename,file,file.type);
    } catch (caught) {
      if (!controller.signal.aborted) setExportError(caught instanceof Error ? caught.message : 'The CSV could not be downloaded.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  useEffect(()=>()=>pending.current?.abort(),[]);
  return {exporting,exportError,downloadCsv};
}

export function MedicalConsentDownloadLog({workspaceId,camp,timezone}:{
  workspaceId:string; camp:MedicalCamp; timezone:string;
}) {
  const [page,setPage] = useState(0);
  const [draft,setDraft] = useState(emptyFilters);
  const [showExports,setShowExports] = useState(false);
  const [filters,setFilters] = useState(emptyFilters);
  const filtered = Boolean(filters.from || filters.through || filters.downloader);
  const filtersChanged = draft.from !== filters.from || draft.through !== filters.through || draft.downloader !== filters.downloader;
  const scopeParams = new URLSearchParams({workspaceId,campus:camp.campusId,camp:camp.id});
  const params = new URLSearchParams(scopeParams);
  if (filters.from) params.set('from',filters.from);
  if (filters.through) params.set('through',filters.through);
  if (filters.downloader) params.set('downloader',filters.downloader);
  const {data,loading,error,reload} = useAcademicResource<DownloadPage>(
    endpoint+'?'+params+'&page='+page
  );
  const timestamp = new Intl.DateTimeFormat('en-IN',{
    day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:timezone,timeZoneName:'short',
  });
  const id = 'camp-download-log-'+camp.id;
  const heading = useRef<HTMLHeadingElement>(null);
  const {exporting,exportError,downloadCsv} = useMedicalCsvDownload(
    endpoint+'?'+params,consentDownloadLogCsvFilename(camp.id),Boolean(data) && !filtersChanged
  );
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
      <button type="button" className="button" onClick={downloadCsv} disabled={!data || exporting || filtersChanged}
        title={filtersChanged ? 'Apply your filter changes before downloading.' : undefined}>
        {exporting ? 'Downloading…' : 'Download filtered log (CSV)'}
      </button>
      <button type="button" className="button" aria-expanded={showExports}
        aria-controls={showExports ? id+'-exports' : undefined} onClick={()=>setShowExports(open=>!open)}>
        {showExports ? 'Hide log export history' : 'Log export history'}
      </button>
    </form>
    {exportError && <p role="alert" className="error">{exportError}</p>}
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
    {showExports && <DownloadLogExportHistory id={id+'-exports'} campId={camp.id} query={scopeParams.toString()} timestamp={timestamp}/>}
  </section>;
}

function DownloadLogExportHistory({id,campId,query,timestamp}:{
  id:string;campId:string;query:string;timestamp:Intl.DateTimeFormat;
}) {
  const [page,setPage] = useState(0);
  const [draft,setDraft] = useState(emptyExportFilters);
  const [showDownloads,setShowDownloads] = useState(false);
  const [filters,setFilters] = useState(emptyExportFilters);
  const filtered = Boolean(filters.from || filters.through || filters.exporter);
  const heading = useRef<HTMLHeadingElement>(null);
  const filtersChanged = draft.from !== filters.from || draft.through !== filters.through || draft.exporter !== filters.exporter;
  const params = new URLSearchParams(query);
  if (filters.from) params.set('from',filters.from);
  if (filters.through) params.set('through',filters.through);
  if (filters.exporter) params.set('exporter',filters.exporter);
  const historyUrl = endpoint+'/exports?'+params;
  const {data,loading,error,reload} = useAcademicResource<LogExportPage>(historyUrl+'&page='+page);
  const {exporting,exportError,downloadCsv} = useMedicalCsvDownload(
    historyUrl,consentDownloadLogExportCsvFilename(campId),Boolean(data) && !filtersChanged
  );
  useEffect(()=>{ heading.current?.focus(); },[]);

  return <section id={id} aria-labelledby={id+'-heading'} className="medical-camp-register" data-ph-no-capture data-ph-no-record>
    <h5 id={id+'-heading'} ref={heading} tabIndex={-1}>Download log export history</h5>
    <form className="arts-assets-filters medical-filters medical-export-filters" aria-label="Filter log exports"
      onSubmit={event=>{event.preventDefault();setFilters(draft);setPage(0);}}>
      <Field label="Exported from"><input type="date" min="0001-01-01" max={draft.through || '9999-12-31'}
        value={draft.from} onChange={event=>setDraft({...draft,from:event.target.value})}/></Field>
      <Field label="Exported through"><input type="date" min={draft.from || '0001-01-01'} max="9999-12-31"
        value={draft.through} onChange={event=>setDraft({...draft,through:event.target.value})}/></Field>
      <Field label="Exported by"><select value={draft.exporter} disabled={!data}
        onChange={event=>setDraft({...draft,exporter:event.target.value})}>
        <option value="">All exporters</option>
        {draft.exporter && !data?.exporters?.some(person=>person.id===draft.exporter) &&
          <option value={draft.exporter}>Selected exporter</option>}
        {data?.exporters?.map(person=><option key={person.id} value={person.id}>{person.label}</option>)}
      </select></Field>
      <button type="submit" className="button" disabled={loading}>Apply filters</button>
      {(filtered || draft.from || draft.through || draft.exporter) && <button type="button" className="button"
        onClick={()=>{setDraft(emptyExportFilters);setFilters(emptyExportFilters);setPage(0);}}>Clear filters</button>}
      <button type="button" className="button" onClick={reload} disabled={loading}>Refresh log export history</button>
      <button type="button" className="button" onClick={downloadCsv} disabled={!data || exporting || filtersChanged}
        title={filtersChanged ? 'Apply your filter changes before downloading.' : undefined}>
        {exporting ? 'Downloading…' : 'Download filtered log export history (CSV)'}
      </button>
      <button type="button" className="button" aria-expanded={showDownloads}
        aria-controls={showDownloads ? id+'-downloads' : undefined} onClick={()=>setShowDownloads(open=>!open)}>
        {showDownloads ? 'Hide history CSV downloads' : 'History CSV downloads'}
      </button>
    </form>
    {exportError && <p role="alert" className="error">{exportError}</p>}
    <p className="medical-visit-meta">Export dates use the school time zone ({timestamp.resolvedOptions().timeZone.replaceAll('_',' ')}).</p>
    {loading && <p role="status">Loading download log exports…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {data && !data.records.length && <p>{page ? 'No log exports on this page.' :
      filtered ? 'No log exports match these filters.' : 'No one has exported this camp’s download log yet.'}</p>}
    {!!data?.records.length && <ul aria-label="Download log exports" className="arts-assets-list">
      {data.records.map(entry=><li key={entry.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <strong>{entry.exportedBy}</strong>
          <p><time dateTime={entry.exportedAt}>{timestamp.format(new Date(entry.exportedAt))}</time></p>
          <p>{dateRange(entry.from,entry.through)} · {entry.downloader ? 'Downloaded by '+entry.downloader : 'All downloaders'}</p>
        </div>
        <span>{entry.entries} {entry.entries === 1 ? 'entry' : 'entries'} included</span>
      </li>)}
    </ul>}
    {(page > 0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="Download log export history pages">
      <button type="button" className="button" disabled={!page || loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore || loading || page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
    {showDownloads && <ExportHistoryDownloads id={id+'-downloads'} campId={campId} query={query} timestamp={timestamp}/>}
  </section>;
}

function ExportHistoryDownloads({id,campId,query,timestamp}:{
  id:string;campId:string;query:string;timestamp:Intl.DateTimeFormat;
}) {
  const [page,setPage] = useState(0);
  const [draft,setDraft] = useState(emptyFilters);
  const [filters,setFilters] = useState(emptyFilters);
  const filtered = Boolean(filters.from || filters.through || filters.downloader);
  const heading = useRef<HTMLHeadingElement>(null);
  const filtersChanged = draft.from !== filters.from || draft.through !== filters.through || draft.downloader !== filters.downloader;
  const params = new URLSearchParams(query);
  if (filters.from) params.set('from',filters.from);
  if (filters.through) params.set('through',filters.through);
  if (filters.downloader) params.set('downloader',filters.downloader);
  const downloadsUrl = endpoint+'/exports/downloads?'+params;
  const {data,loading,error,reload} = useAcademicResource<ExportHistoryDownloadPage>(downloadsUrl+'&page='+page);
  const {exporting,exportError,downloadCsv} = useMedicalCsvDownload(
    downloadsUrl,consentHistoryCsvDownloadsFilename(campId),Boolean(data) && !filtersChanged
  );
  useEffect(()=>{ heading.current?.focus(); },[]);

  return <section id={id} aria-labelledby={id+'-heading'} className="medical-camp-register" data-ph-no-capture data-ph-no-record>
    <h5 id={id+'-heading'} ref={heading} tabIndex={-1}>Log export history CSV downloads</h5>
    <form className="arts-assets-filters medical-filters medical-export-filters" aria-label="Filter history CSV downloads"
      onSubmit={event=>{event.preventDefault();setFilters(draft);setPage(0);}}>
      <Field label="Downloaded from"><input type="date" min="0001-01-01" max={draft.through || '9999-12-31'}
        value={draft.from} onChange={event=>setDraft({...draft,from:event.target.value})}/></Field>
      <Field label="Downloaded through"><input type="date" min={draft.from || '0001-01-01'} max="9999-12-31"
        value={draft.through} onChange={event=>setDraft({...draft,through:event.target.value})}/></Field>
      <Field label="Downloaded by"><select value={draft.downloader} disabled={!data}
        onChange={event=>setDraft({...draft,downloader:event.target.value})}>
        <option value="">All downloaders</option>
        {draft.downloader && !data?.downloaders?.some(person=>person.id===draft.downloader) &&
          <option value={draft.downloader}>Selected downloader</option>}
        {data?.downloaders?.map(person=><option key={person.id} value={person.id}>{person.label}</option>)}
      </select></Field>
      <button type="submit" className="button" disabled={loading}>Apply filters</button>
      {(filtered || draft.from || draft.through || draft.downloader) && <button type="button" className="button"
        onClick={()=>{setDraft(emptyFilters);setFilters(emptyFilters);setPage(0);}}>Clear filters</button>}
      <button type="button" className="button" onClick={reload} disabled={loading}>Refresh history CSV downloads</button>
      <button type="button" className="button" onClick={downloadCsv} disabled={!data || exporting || filtersChanged}
        title={filtersChanged ? 'Apply your filter changes before exporting.' : undefined}>
        {exporting ? 'Exporting…' : 'Export download log (CSV)'}
      </button>
    </form>
    {exportError && <p role="alert" className="error">{exportError}</p>}
    <p className="medical-visit-meta">Download dates use the school time zone ({timestamp.resolvedOptions().timeZone.replaceAll('_',' ')}).</p>
    {loading && <p role="status">Loading history CSV downloads…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {data && !data.records.length && <p>{page ? 'No history CSV downloads on this page.' :
      filtered ? 'No history CSV downloads match these filters.' : 'No one has downloaded this camp’s log export history CSV yet.'}</p>}
    {!!data?.records.length && <ul aria-label="Log export history CSV downloads" className="arts-assets-list">
      {data.records.map(entry=><li key={entry.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <strong>{entry.downloadedBy}</strong>
          <p><time dateTime={entry.downloadedAt}>{timestamp.format(new Date(entry.downloadedAt))}</time></p>
          <p>Export dates · {dateRange(entry.from,entry.through)} · {entry.exporter ? 'Exported by '+entry.exporter : 'All exporters'}</p>
        </div>
        <span>{entry.rows} {entry.rows === 1 ? 'row' : 'rows'} included</span>
      </li>)}
    </ul>}
    {(page > 0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="History CSV download pages">
      <button type="button" className="button" disabled={!page || loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore || loading || page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </section>;
}
