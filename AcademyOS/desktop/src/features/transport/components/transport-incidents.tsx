'use client';

import Link from 'next/link';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {
  incidentKinds,incidentSeverities,transportIncidentsChanged,type IncidentAudience,type IncidentBanner,
  type IncidentPage,
} from '@/features/transport/lib/transport-incidents';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {tripDirections} from '@/features/transport/lib/transport';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './transport-incidents.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/transport/incidents';
const fallbackRefresh=10_000;

function incidentUrl(workspaceId:string,params:Record<string,string>) {
  return endpoint+'?'+new URLSearchParams({workspaceId,...params});
}
function writeIncident(values:Record<string,unknown>) {
  return academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
}
function refreshInbox(workspaceId:string,audience:IncidentAudience) {
  window.dispatchEvent(new CustomEvent(transportIncidentsChanged,{detail:{workspaceId,audience}}));
}

export function TransportIncidentAlerts({workspaceId,audience}:{workspaceId:string;audience:IncidentAudience}) {
  const resource=useAcademicResource<IncidentBanner>(incidentUrl(workspaceId,{view:'banner',audience}),true);
  const {data,reload}=resource;
  const topicKey=JSON.stringify(data?.topics??[]);

  useEffect(()=>{
    function refresh() {
      refreshInbox(workspaceId,audience);
    }
    function localRefresh(event:Event) {
      if(event instanceof CustomEvent&&event.detail?.workspaceId===workspaceId&&event.detail?.audience===audience)reload();
    }
    function visibleRefresh() {
      if(document.visibilityState==='visible')refresh();
    }
    const timer=window.setInterval(visibleRefresh,fallbackRefresh);
    document.addEventListener('visibilitychange',visibleRefresh);
    window.addEventListener(transportIncidentsChanged,localRefresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',visibleRefresh);
      window.removeEventListener(transportIncidentsChanged,localRefresh);
    };
  },[workspaceId,audience,reload]);

  useEffect(()=>{
    const topics=JSON.parse(topicKey) as string[];
    if(!topics.length)return;
    let closed=false;
    let release=()=>{};
    function changed() {
      if(closed)return;
      refreshInbox(workspaceId,audience);
    }
    async function subscribe() {
      try {
        const client=browserSupabase();
        await client.realtime.setAuth();
        if(closed)return;
        const channels=topics.map(topic=>client.channel(topic,{config:{private:true}})
          .on('broadcast',{event:'changed'},changed)
          .subscribe(status=>{if(status==='SUBSCRIBED')changed()}));
        release=()=>{for(const channel of channels)void client.removeChannel(channel)};
      } catch { /* The periodic refresh continues when Realtime is unavailable. */ }
    }
    void subscribe();
    return ()=>{closed=true;release()};
  },[topicKey,workspaceId,audience,reload]);

  return <div aria-live="polite" aria-atomic="true">
    {!!data?.outstanding&&data.latest&&<aside className="transport-alert-banner" data-urgent={data.urgent>0}>
      <div><strong>{data.outstanding} unacknowledged transport {data.outstanding===1?'incident':'incidents'}{data.urgent>0?' · '+data.urgent+' urgent':''}</strong>
        <p>{data.latest.title} · {data.latest.routeName}</p></div>
      <Link className="button" href={audience==='director'?'/director/transport-incidents':'#transport-incident-inbox'}>Review incidents</Link>
    </aside>}
  </div>;
}

export function TransportIncidentInbox({workspaceId,audience}:{workspaceId:string;audience:IncidentAudience}) {
  const [page,setPage]=useState(0);
  const [filter,setFilter]=useState<'outstanding'|'all'>('outstanding');
  const [pending,setPending]=useState('');
  const [saveError,setSaveError]=useState('');
  const [message,setMessage]=useState('');
  const resource=useAcademicResource<IncidentPage>(incidentUrl(workspaceId,{view:'inbox',audience,filter,page:String(page)}),true);
  const {data,reload}=resource;

  useEffect(()=>{
    function onRefresh(event:Event) {
      if(event instanceof CustomEvent&&event.detail?.workspaceId===workspaceId&&event.detail?.audience===audience)reload();
    }
    window.addEventListener(transportIncidentsChanged,onRefresh);
    return ()=>window.removeEventListener(transportIncidentsChanged,onRefresh);
  },[workspaceId,audience,reload]);

  async function acknowledge(id:string) {
    if(pending)return;
    setPending(id);
    setSaveError('');
    setMessage('');
    try {
      await writeIncident({workspaceId,audience,action:'acknowledge',id});
      setMessage('Incident acknowledged.');
      if(filter==='outstanding'&&page>0&&data?.records.length===1)setPage(page-1);
      refreshInbox(workspaceId,audience);
    } catch(caught) {
      setSaveError(caught instanceof Error?caught.message:'Could not acknowledge this incident.');
    } finally {setPending('')}
  }

  return <section id="transport-incident-inbox" className="arts-assets" aria-labelledby="transport-incident-title">
    <header className="arts-assets-heading"><div><h2 id="transport-incident-title">Transport incidents</h2>
      <p>Acknowledge reports so school staff can see that leadership has reviewed them.</p></div>
      <button type="button" className="button" disabled={resource.loading} onClick={reload}>Refresh</button>
    </header>
    <nav className="arts-assets-tabs" aria-label="Incident views">
      <button type="button" className="button" aria-pressed={filter==='outstanding'}
        onClick={()=>{setFilter('outstanding');setPage(0);setMessage('')}}>Awaiting acknowledgement</button>
      <button type="button" className="button" aria-pressed={filter==='all'}
        onClick={()=>{setFilter('all');setPage(0);setMessage('')}}>All reports</button>
    </nav>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {saveError&&<p className="error" role="alert">{saveError}</p>}
    <IncidentList resource={resource} empty={filter==='all'?'No incidents reported.':'No incidents awaiting acknowledgement.'}
      onAcknowledge={acknowledge} pending={pending}/>
    <Pagination page={page} hasMore={data?.hasMore} loading={resource.loading||!!pending} onChange={setPage}/>
  </section>;
}

export function TripIncidents({workspaceId,tripId,disabled,onSaving}:{
  workspaceId:string;tripId:string;disabled:boolean;onSaving:(busy:boolean)=>void;
}) {
  const [page,setPage]=useState(0);
  const [formId,setFormId]=useState<string>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const titleRef=useRef<HTMLInputElement>(null);
  const formLabel=useId();
  const resource=useAcademicResource<IncidentPage>(incidentUrl(workspaceId,{view:'trip',tripId,page:String(page)}),true);

  useEffect(()=>{if(formId)titleRef.current?.focus()},[formId]);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!formId||busy||disabled)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    onSaving(true);
    setError('');
    try {
      await writeIncident({...values,workspaceId,tripId,id:formId,action:'report'});
      setMessage('Incident logged and added to leadership’s inbox.');
      setFormId(undefined);setPage(0);resource.reload();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save the incident.');
    } finally {
      setBusy(false);
      onSaving(false);
    }
  }

  return <section className="trip-incidents" aria-label="Trip incidents">
    <header className="arts-assets-heading">
      <h3 className="transport-trip-heading">Incidents</h3>
      {!formId&&<button type="button" className="button" disabled={disabled}
        onClick={()=>{setFormId(crypto.randomUUID());setMessage('');setError('')}}>Report incident</button>}
    </header>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {formId?<form className="trip-incident-form" aria-labelledby={formLabel} onSubmit={submit}>
      <h4 id={formLabel}>Report incident</h4>
      <fieldset disabled={busy}>
        <div className="arts-asset-fields">
          <Field label="Type"><select name="kind" required defaultValue="">
            <option value="">Choose a type</option>{Object.entries(incidentKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field label="Urgency"><select name="severity" defaultValue="standard">
            {Object.entries(incidentSeverities).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></Field>
        </div>
        <Field label="Title"><input ref={titleRef} name="title" required maxLength={100}/></Field>
        <Field label="Location (optional)"><input name="location" maxLength={160}/></Field>
        <Field label="What happened?"><textarea name="details" rows={4} required maxLength={1200}/></Field>
      </fieldset>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>setFormId(undefined)}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy||disabled}>{busy?'Reporting…':'Report and alert leadership'}</button>
      </div>
    </form>:<>
      <IncidentList resource={resource} empty="No incidents reported for this trip."/>
      <Pagination page={page} hasMore={resource.data?.hasMore} loading={resource.loading} onChange={setPage}/>
    </>}
  </section>;
}

function IncidentList({resource,empty,onAcknowledge,pending}:{
  resource:ReturnType<typeof useAcademicResource<IncidentPage>>;empty:string;onAcknowledge?:(id:string)=>void;pending?:string;
}) {
  const {data,loading,error,reload}=resource;
  const dateTime=data&&dateFormat('en-IN',{timeZone:data.timezone,dateStyle:'medium',timeStyle:'short'});
  return <>
    {loading&&!data&&<p className="arts-assets-message" role="status">Loading incidents…</p>}
    {error&&<p role="alert" className="error">{error}{' '}<button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {data&&!data.records.length&&<p className="arts-assets-message">{empty}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Incident reports">
      {data.records.map(incident=><li className="arts-asset-row transport-incident-row" key={incident.id}>
        <div className="arts-asset-main">
          <h3>{incident.title}</h3>
          <p>{incidentKinds[incident.kind]} · {incident.routeName} ({incident.routeCode}) · {incident.campusName} · {tripDirections[incident.direction]}</p>
          <p>Reported <time dateTime={incident.reportedAt}>{dateTime?.format(new Date(incident.reportedAt))}</time>
            {incident.location&&' · '+incident.location}</p>
          <p className="transport-incident-details">{incident.details}</p>
        </div>
        <div className="arts-asset-controls">
          <Badge tone={incident.severity==='urgent'?'rose':'neutral'}>{incidentSeverities[incident.severity]}</Badge>
          {incident.acknowledgedAt?<Badge tone="sage">Acknowledged</Badge>:onAcknowledge?
            <button type="button" className="button" disabled={!!pending}
              onClick={()=>onAcknowledge(incident.id)}>{pending===incident.id?'Acknowledging…':'Acknowledge'}</button>
            :<Badge tone="sand">Awaiting acknowledgement</Badge>}
        </div>
      </li>)}
    </ul>}
  </>;
}
