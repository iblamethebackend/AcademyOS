'use client';

import {useEffect,useState} from 'react';
import {Badge} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

type StockAlert={id:string;name:string;size:string|null;quantity:number;minimum:number;seen:boolean};
type Alerts={alerts:StockAlert[];unreadCount:number;hasMore:boolean};
const endpoint='/api/staff/uniform-book-store/alerts';

export function UniformBookStockAlerts({workspaceId,campusId,refresh}:{
  workspaceId:string;campusId:string;refresh:number;
}) {
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const params=new URLSearchParams({workspaceId,campus:campusId,page:String(page)});
  const {data,error:readError,loading,reload}=useAcademicResource<Alerts>(endpoint+'?'+params,true);
  useEffect(()=>{reload()},[refresh,reload]);
  useEffect(()=>{
    const update=()=>{if(document.visibilityState==='visible') reload()};
    const timer=window.setInterval(update,60000);
    document.addEventListener('visibilitychange',update);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',update)};
  },[reload]);
  async function markSeen(id:string) {
    if(busy) return;
    setBusy(id);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId,id})});
      setPage(0);
      reload();
    } catch(caught) {setError(caught instanceof Error?caught.message:'The alert could not be updated.')}
    finally {setBusy('')}
  }
  return <section id="store-stock-alerts" className="arts-assets uniform-book-alerts" aria-labelledby="store-stock-alerts-title" aria-busy={loading}>
    <header className="arts-assets-heading">
      <div><h2 id="store-stock-alerts-title">Low-stock alerts</h2>
        <p role="status">{data?data.unreadCount+' unread':'Checking stock alerts…'}</p></div>
      <button type="button" className="button" disabled={loading} onClick={reload}>Refresh alerts</button>
    </header>
    {(readError || error) && <p className="error" role="alert">{readError || error}</p>}
    {data && !data.alerts.length && <p className="arts-assets-message">
      {page?'No alerts on this page.':'Stock is at or above its reorder levels.'}</p>}
    {!!data?.alerts.length && <ul className="arts-assets-list">
      {data.alerts.map(alert=><li key={alert.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{alert.name}{alert.size?' · Size '+alert.size:''}</h3>
          <p>{alert.quantity} on hand · Reorder level {alert.minimum}</p>
        </div>
        {!alert.seen && <Badge tone="sand">New</Badge>}
        {!alert.seen && <button type="button" className="button" disabled={!!busy || loading}
          aria-label={'Mark '+alert.name+(alert.size?' size '+alert.size:'')+' alert seen'}
          onClick={()=>markSeen(alert.id)}>{busy===alert.id?'Saving…':'Mark seen'}</button>}
      </li>)}
    </ul>}
    {(page>0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="Stock alert pages">
      <button type="button" className="button" disabled={loading || page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={loading || !data?.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
    </nav>}
  </section>;
}
