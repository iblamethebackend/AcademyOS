'use client';

import {useEffect,useState} from 'react';
import {
  transportComplianceFilters,transportDocumentNames,
  type TransportComplianceFilter,type TransportCompliancePage,type TransportExpiry,
} from '@/features/transport/lib/transport';
import {dateLabel} from '@/features/teacher/lib/model';
import {TransportPagination} from '@/shared/ui/pagination';
import {Badge} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';

function expiryStatus(days:number) {
  if(days===0) return 'Expires today';
  const duration=Math.abs(days)+(Math.abs(days)===1?' day':' days');
  return days<0?duration+' overdue':'Expires in '+duration;
}

export function TransportCompliance({workspaceId,active,refresh,onReview,onOpenRegister}:{
  workspaceId:string;active:boolean;refresh:number;onReview:()=>void;onOpenRegister:(record:TransportExpiry)=>void;
}) {
  const [status,setStatus]=useState<TransportComplianceFilter>('all');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const url='/api/staff/transport/compliance?';
  const overview=useAcademicResource<TransportCompliancePage>(url+new URLSearchParams({workspaceId}),true);
  const filteredUrl=active&&(status!=='all'||campus||page>0)
    ?url+new URLSearchParams({workspaceId,status,page:String(page),...(campus?{campus}:{})})
    :undefined;
  const filtered=useAcademicResource<TransportCompliancePage>(filteredUrl,true);
  const reloadOverview=overview.reload;
  const reloadFiltered=filtered.reload;
  useEffect(()=>{
    function update() {
      reloadOverview();
      if(filteredUrl) reloadFiltered();
    }
    function refreshVisible() {if(!document.hidden) update()}
    const timer=window.setInterval(refreshVisible,60_000);
    document.addEventListener('visibilitychange',refreshVisible);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refreshVisible);
    };
  },[filteredUrl,reloadFiltered,reloadOverview]);
  useEffect(()=>{
    if(refresh>0) reloadOverview();
  },[refresh,reloadOverview]);

  const summary=overview.data;
  const list=filteredUrl?filtered:overview;
  const campuses=summary?.campuses??list.data?.campuses;
  const showReminder=!!summary&&(summary.overdue>0||summary.expiring>0);
  return <>
    <div role="status" aria-atomic="true">
      {showReminder&&<div className="transport-expiry-alert" data-overdue={summary.overdue>0}>
        <div><strong>Transport expiry alert</strong>
          <p>{summary.overdue} overdue · {summary.expiring} due within 30 days</p>
        </div>
        {!active&&<button type="button" className="button" onClick={onReview}>Review expiries</button>}
      </div>}
    </div>
    {!active&&overview.error&&<p className="arts-assets-message" role="status">Expiry alerts are temporarily unavailable.{' '}
      <button type="button" className="text-button" onClick={reloadOverview}>Retry</button>
    </p>}
    {active&&<section aria-labelledby="transport-compliance-title">
      <header className="transport-compliance-heading">
        <h3 id="transport-compliance-title">Document and licence expiries</h3>
        <p>Reminders show active vehicles and drivers with dates due within 30 days or already overdue.</p>
      </header>
      {!!campuses?.length&&<div className="arts-assets-filters">
        <select aria-label="Expiry status" value={status} onChange={event=>{
          setStatus(event.target.value as TransportComplianceFilter);setPage(0);
        }}>
          {Object.entries(transportComplianceFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
        {campuses.length>1&&<select aria-label="Compliance campus" value={campus} onChange={event=>{
          setCampus(event.target.value);setPage(0);
        }}>
          <option value="">All assigned campuses</option>
          {campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select>}
      </div>}
      {list.error&&<p className="error" role="alert">{list.error}{' '}
        <button type="button" className="text-button" onClick={list.reload}>Retry</button>
      </p>}
      {list.loading&&!list.data&&<p className="arts-assets-message" role="status">Loading expiries…</p>}
      {list.data&&list.data.records.length>0&&<ul className="arts-assets-list" aria-label="Transport expiry reminders">
        {list.data.records.map(record=><li key={record.register+':'+record.id+':'+record.document} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{transportDocumentNames[record.document]} <small>· {record.label}</small></h3>
            <p>{list.data?.campuses.find(option=>option.id===record.campusId)?.name} ·{' '}
              <time dateTime={record.expiresOn}>{dateLabel(record.expiresOn,{day:'numeric',month:'short',year:'numeric'})}</time></p>
          </div>
          <div className="arts-asset-controls">
            <Badge tone={record.daysLeft<0?'rose':'sand'}>{expiryStatus(record.daysLeft)}</Badge>
            <button type="button" className="button" aria-label={
              'Open '+(record.register==='vehicles'?'vehicle':'driver')+' register for '+record.label
            } onClick={()=>onOpenRegister(record)}>Open register</button>
          </div>
        </li>)}
      </ul>}
      {list.data&&!list.data.records.length&&<p className="arts-assets-message">{
        !list.data.campuses.length?'Ask your School Admin to assign you to a campus.'
        :page>0?'There are no more expiry reminders on this page.'
        :status==='overdue'?'No overdue documents for the selected campuses.'
        :status==='expiring'?'No documents due in the next 30 days for the selected campuses.'
        :'No upcoming or overdue dates. Add or update dates in the vehicle and driver registers.'
      }</p>}
      <TransportPagination page={page} hasMore={list.data?.hasMore} loading={list.loading} onChange={setPage}/>
    </section>}
  </>;
}
