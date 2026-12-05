'use client';

import {useState} from 'react';
import {medicalCampKinds,type GuardianCampHistoryPage} from '@/features/medical/lib/medical-camps';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import '@/features/medical/components/medical-room.css';

export function FamilyCampHistory({link,open,camp,onToggle}:{
  link:string;open:boolean;camp:string;onToggle:(open:boolean)=>void;
}) {

  return <section className="family-panel medical-room" id="family-camp-history" aria-labelledby="family-camp-history-title"
    data-ph-no-capture data-ph-no-record>
    <header className="arts-assets-heading">
      <h2 id="family-camp-history-title" tabIndex={-1}>Camp &amp; vaccination history</h2>
      <button type="button" className="button" aria-expanded={open} aria-controls="family-camp-history-content"
        onClick={()=>onToggle(!open)}>{open?'Hide camp history':'View camp history'}</button>
    </header>
    <div id="family-camp-history-content" hidden={!open}>
      {open&&<CampHistory key={link+':'+camp} link={link} camp={camp}/>}
      {open&&camp&&<button type="button" className="button" onClick={()=>onToggle(true)}>View all camp history</button>}
    </div>
  </section>;
}

function CampHistory({link,camp}:{link:string;camp:string}) {
  const [page,setPage]=useState(0);
  const history=useAcademicResource<GuardianCampHistoryPage>('/api/family/medical-room/camps?'+new URLSearchParams({
    link,page:String(page),...(camp?{camp}:{}),
  }));
  const {data,error,loading}=history;

  return <>
    {error&&<p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={history.reload}>Retry</button>
    </p>}
    {loading&&<p role="status">Loading camp history…</p>}
    {data&&!data.records.length&&<p>{camp?'This camp record is no longer available.':'No camp attendance or vaccinations have been recorded for this child.'}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Your child’s camp history">
      {data.records.map(record=><li key={record.id} className="medical-visit">
        <div className="medical-visit-header">
          <div>
            <h3>{record.title}</h3>
            <p className="medical-visit-meta">{medicalCampKinds[record.kind]} ·{' '}
              <time dateTime={record.date}>{dateLabel(record.date,{day:'numeric',month:'short',year:'numeric'})}</time>
            </p>
          </div>
          <Badge tone={record.status==='vaccinated'?'sage':'neutral'}>
            {record.status==='vaccinated'?'Attended and vaccinated':'Attended'}
          </Badge>
        </div>
        {record.status==='vaccinated'&&(record.vaccine||record.batch)&&<dl className="medical-visit-notes">
          {record.vaccine&&<div><dt>Vaccine</dt><dd>{record.vaccine}</dd></div>}
          {record.batch&&<div><dt>Batch or lot</dt><dd>{record.batch}</dd></div>}
        </dl>}
      </li>)}
    </ul>}
    {(page>0||data?.hasMore)&&<nav className="arts-assets-pagination" aria-label="Camp history pages">
      <button type="button" className="button" disabled={!page||loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore||loading||page>=10000}
        onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </>;
}
