'use client';

import {useEffect,useState} from 'react';
import type {TransportAlert,TransportAlertPage} from '@/features/transport/lib/transport';
import {Badge} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/family/transport/alerts';
const refreshInterval=15_000;

function alertTitle(alert:TransportAlert) {
  if(alert.state==='withdrawn') return alert.direction==='pickup'?'Pickup mark withdrawn':'Drop-off mark withdrawn';
  return alert.direction==='pickup'?'Picked up':'Dropped off';
}

export function FamilyTransportAlerts({link}:{link:string}) {
  const [page,setPage]=useState(0);
  const [pending,setPending]=useState('');
  const [saveError,setSaveError]=useState('');
  const {data,loading,error,reload}=useAcademicResource<TransportAlertPage>(
    endpoint+'?'+new URLSearchParams({link,page:String(page)}),true,
  );

  useEffect(()=>{
    if(page!==0||loading||pending)return;
    function refresh() {
      if(document.visibilityState==='visible')reload();
    }
    const timer=window.setInterval(refresh,refreshInterval);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[page,loading,pending,reload]);

  async function markRead(alert:TransportAlert) {
    if(pending)return;
    setPending(alert.id);
    setSaveError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({link,id:alert.id,revision:alert.revision}),
      });
    } catch(caught) {
      setSaveError(caught instanceof Error?caught.message:'Could not mark the alert as read.');
    } finally {
      setPending('');
      reload();
    }
  }

  const dateTime=data&&dateFormat('en-IN',{timeZone:data.timezone,dateStyle:'medium',timeStyle:'short'});
  return <section className="family-panel" id="family-ride-alerts" aria-labelledby="family-ride-alerts-title">
    <header className="family-transport-heading">
      <h2 id="family-ride-alerts-title">Ride alerts</h2>
      <span role="status">{data&&data.unread>0&&<Badge tone="sage">{data.unread} unread</Badge>}</span>
    </header>
    {loading&&!data&&<p role="status">Loading ride alerts…</p>}
    {error&&<p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {saveError&&<p role="alert" className="error">{saveError}</p>}
    {data&&data.records.length===0&&<p>No ride alerts for this child.</p>}
    {data&&data.records.length>0&&<ul className="family-list" aria-label="Transport notifications">
      {data.records.map(alert=><li className="family-ride-alert" key={alert.id}>
        <div>
          <h3>{alertTitle(alert)}</h3>
          <p><time dateTime={alert.at}>{dateTime?.format(new Date(alert.at))}</time> · {alert.stopName}</p>
        </div>
        {alert.unread&&<button className="button" type="button" disabled={!!pending}
          aria-label={'Mark '+alertTitle(alert).toLowerCase()+' alert as read'} onClick={()=>void markRead(alert)}>
          {pending===alert.id?'Saving…':'Mark as read'}
        </button>}
      </li>)}
    </ul>}
    {(page>0||data?.hasMore)&&<div className="family-ride-alert-pages" aria-label="Ride alert pages">
      <button className="button" type="button" disabled={page===0||loading||!!pending}
        onClick={()=>{setSaveError('');setPage(value=>value-1)}}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={!data?.hasMore||loading||!!pending||page>=10000}
        onClick={()=>{setSaveError('');setPage(value=>value+1)}}>Next</button>
    </div>}
  </section>;
}
