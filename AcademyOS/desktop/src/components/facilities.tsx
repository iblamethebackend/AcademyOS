'use client';

import {useState,type FormEvent} from 'react';
import {facilitiesFilters,facilitiesPhotoLimit,facilitiesPriorities,facilitiesStatuses,
  type FacilitiesAction,type FacilitiesCampus,type FacilitiesFilter,type FacilitiesOrder,
  type FacilitiesPage,type FacilitiesSummary,type FacilitiesView,
} from '@/lib/facilities';
import {dateLabel} from '@/lib/teacher/model';
import {Badge,Field,Modal} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './performing-arts-assets.css';
import './facilities.css';

const endpoint='/api/staff/facilities';
type Editor =
  | {action:'report';id:string;requestId:string}
  | {action:Exclude<FacilitiesAction,'report'>;id:string;requestId:string;order:FacilitiesOrder};

const titles:Record<FacilitiesAction,string>={
  report:'Report issue',assign:'Assign work',resolve:'Mark resolved',close:'Confirm repair',reopen:'Reopen request',
};
const messages:Record<FacilitiesAction,string>={
  report:'Maintenance request sent.',assign:'Work assigned.',resolve:'Repair is awaiting confirmation.',
  close:'Repair confirmed and request closed.',reopen:'Maintenance request reopened.',
};
const eventNames:Record<FacilitiesAction,string>={
  report:'Reported',assign:'Assigned',resolve:'Resolved',close:'Confirmed and closed',reopen:'Reopened',
};

function facilitiesUrl(workspaceId:string,view:FacilitiesView,params:Record<string,string>={}) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,...params});
}

export function FacilitiesError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error?<p role="alert" className="error">{error} <button type="button" className="text-button" onClick={onRetry}>Retry</button></p>:null;
}

export function FacilitiesOrders({workspaceId,view}:{workspaceId:string;view:Exclude<FacilitiesView,'summary'>}) {
  const teacher=view==='mine';
  const [campus,setCampus]=useState<FacilitiesCampus>();
  const [filter,setFilter]=useState<FacilitiesFilter>(teacher?'all':'open');
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<FacilitiesPage<FacilitiesOrder>>(facilitiesUrl(workspaceId,view,{
    page:String(page),filter,...(campus?{campus:campus.id}:{}),
  }),true);
  const {data}=resource;
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));
  const heading=teacher?'My maintenance requests':'Maintenance work orders';

  function open(action:Exclude<FacilitiesAction,'report'>,order:FacilitiesOrder) {
    setEditor({action,id:order.id,requestId:crypto.randomUUID(),order});
  }

  return <section id="facilities-orders" className="arts-assets facilities-orders" aria-labelledby="facilities-orders-title">
    <header className="arts-assets-heading">
      <div><h2 id="facilities-orders-title">{heading}</h2><p>{teacher
        ?'Tell Facilities what needs attention and confirm when repairs are complete.'
        :'Assign repairs and track completion at your campuses.'}</p></div>
      {teacher && !!data?.campuses.length && <button type="button" className="button primary"
        onClick={()=>setEditor({action:'report',id:crypto.randomUUID(),requestId:crypto.randomUUID()})}>Report issue</button>}
    </header>
    <div className="arts-assets-filters">
      <select aria-label="Maintenance campus" value={campus?.id??''} onChange={event=>{
        setCampus(campusOptions.find(item=>item.id===event.target.value));setPage(0);setMessage('');
      }}>
        <option value="">All assigned campuses</option>
        {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <select aria-label="Request status filter" value={filter} onChange={event=>{
        setFilter(event.target.value as FacilitiesFilter);setPage(0);setMessage('');
      }}>
        {Object.entries(facilitiesFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    {message && <p role="status" className="arts-assets-message">{message}</p>}
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data && <p role="status" className="arts-assets-message">Loading maintenance requests…</p>}
    {data && (data.records.length?<ul className="arts-assets-list" aria-label={heading}>
      {data.records.map(order=><li className="arts-asset-row facilities-order" key={order.id}>
        <div className="arts-asset-main">
          <h3>{order.title}</h3>
          <p>{campusNames.get(order.campusId)} · {order.location} · {dateLabel(order.date)} {order.date.slice(0,4)}</p>
          {!teacher && order.reporter && <p>Reported by {order.reporter}</p>}
          <p className="facilities-note">{order.description}</p>
          {order.assignedTo && <p>Assigned to {order.assignee??'a former staff member'}</p>}
          {order.resolution && <p className="facilities-note"><strong>Resolution</strong> {order.resolution}</p>}
          {order.hasPhoto && <p><a className="text-button" href={facilitiesUrl(workspaceId,view,{photo:order.id})}
            target="_blank" rel="noreferrer">Open completion photo</a></p>}
          {order.history.length>1 && <details>
            <summary>Recent activity</summary>
            <ul>{order.history.map(event=><li key={event.action+event.at}>
              {eventNames[event.action]} · {new Date(event.at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}
              {event.detail && <> · {event.detail}</>}
            </li>)}</ul>
          </details>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={order.priority==='urgent'?'sand':'neutral'}>{facilitiesPriorities[order.priority]}</Badge>
          <Badge tone={order.status==='closed'?'sage':'neutral'}>{facilitiesStatuses[order.status]}</Badge>
          {!teacher && (order.status==='reported'||order.status==='assigned') &&
            <button className="button" type="button" onClick={()=>open('assign',order)}>{order.status==='assigned'?'Update assignment':'Assign work'}</button>}
          {!teacher && order.status==='assigned' && <button className="button" type="button" onClick={()=>open('resolve',order)}>Mark resolved</button>}
          {teacher && order.status==='resolved' && <>
            <button className="button" type="button" onClick={()=>open('close',order)}>Confirm repair</button>
            <button className="text-button" type="button" onClick={()=>open('reopen',order)}>Reopen request</button>
          </>}
        </div>
      </li>)}
    </ul>:<p className="arts-assets-message">{data.campuses.length?'No maintenance requests match these filters.'
      :'Ask your School Admin to assign a campus before using maintenance requests.'}</p>)}
    {(page>0||data?.hasMore) && <div className="arts-assets-pagination">
      <button type="button" className="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore||resource.loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
    {editor && data && <FacilitiesEditor key={editor.requestId} editor={editor} data={data} workspaceId={workspaceId}
      campusId={campus?.id} onClose={()=>setEditor(undefined)} onSaved={selectedCampus=>{
        setEditor(undefined);setPage(0);setMessage(messages[editor.action]);
        if (editor.action==='report') {
          setFilter('all');
          if (campus) setCampus(campusOptions.find(item=>item.id===selectedCampus));
        }
        if (editor.action==='resolve') setFilter('resolved');
        if (editor.action==='close') setFilter('closed');
        if (editor.action==='reopen') setFilter('open');
        resource.reload();
      }}/>}
  </section>;
}

function FacilitiesEditor({workspaceId,editor,data,campusId,onClose,onSaved}:{
  workspaceId:string;editor:Editor;data:FacilitiesPage<FacilitiesOrder>;campusId?:string;
  onClose:()=>void;onSaved:(campusId?:string)=>void;
}) {
  const {action,id,requestId}=editor;
  const order='order' in editor?editor.order:undefined;
  const staff=data.staff.filter(item=>item.campusId===order?.campusId);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=new FormData(event.currentTarget);
    const fields=Object.fromEntries(form);
    if (action==='resolve') {
      const photo=form.get('photo');
      if (!(photo instanceof File) || !photo.size || photo.size>facilitiesPhotoLimit) {
        setError('Add a JPEG, PNG, or WebP completion photo up to 3 MB.');
        return;
      }
    }
    setBusy(true);setError('');
    try {
      const values={workspaceId,id,action,requestId,revision:order?.revision};
      if (action==='resolve') {
        for (const [key,value] of Object.entries(values)) form.set(key,String(value));
        await academicRequest(endpoint,{method:'POST',body:form});
      } else {
        await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,...values})});
      }
      onSaved(typeof fields.campusId==='string'?fields.campusId:undefined);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The maintenance request could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={titles[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {order && <p className="arts-asset-context"><strong>{order.title}</strong> · {order.location}</p>}
        {action==='report' && <>
          <Field label="Campus"><select name="campusId" required defaultValue={campusId??(data.campuses.length===1?data.campuses[0].id:'')}>
            <option value="">Choose a campus</option>
            {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Issue title"><input name="title" required maxLength={100} placeholder="e.g. Projector won’t turn on"/></Field>
          <Field label="Building and location"><input name="location" required maxLength={100} placeholder="e.g. Main block, Room 12"/></Field>
          <Field label="Issue description"><textarea name="description" required rows={3} maxLength={600}/></Field>
        </>}
        {action==='assign' && <Field label="Assignee"><select name="assignee" required
          defaultValue={staff.some(item=>item.id===order?.assignedTo)?order?.assignedTo??'':staff.length===1?staff[0].id:''}>
          <option value="">{staff.length?'Choose a staff member':'No Facilities staff assigned at this campus'}</option>
          {staff.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        {(action==='report'||action==='assign') && <Field label="Priority"><select name="priority" defaultValue={order?.priority??'normal'}>
          {Object.entries(facilitiesPriorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>}
        {(action==='resolve'||action==='reopen') && <Field label={action==='resolve'?'Resolution note':'What still needs attention?'}>
          <textarea name="note" required rows={3} maxLength={400}/>
        </Field>}
        {action==='resolve' && <Field label="Completion photo" hint="JPEG, PNG, or WebP up to 3 MB.">
          <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp"/>
        </Field>}
        {action==='close' && <p>Confirm the repair is complete to close this request.</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Back</button>
        <button type="submit" className="button primary" disabled={busy||(action==='assign'&&!staff.length)}>{busy?'Saving…':titles[action]}</button>
      </div>
    </form>
  </Modal>;
}

export function DirectorFacilities({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<FacilitiesPage<FacilitiesSummary>>(facilitiesUrl(workspaceId,'summary'),true);
  const data=resource.data;
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  return <section className="arts-assets facilities-orders" aria-labelledby="director-facilities-title">
    <header className="arts-assets-heading">
      <div><h2 id="director-facilities-title">Maintenance by campus</h2><p>Open work, urgent issues, and repairs waiting for confirmation.</p></div>
    </header>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data && <p role="status" className="arts-assets-message">Loading maintenance totals…</p>}
    {data && (data.records.length?<ul className="arts-assets-list facilities-summary" aria-label="Campus maintenance totals">
      {data.records.map(row=><li className="arts-asset-row" key={row.campusId}>
        <div className="arts-asset-main"><h3>{campusNames.get(row.campusId)}</h3>
          {row.oldest && <p>Oldest open since {dateLabel(row.oldest)} {row.oldest.slice(0,4)}</p>}
        </div>
        <dl>
          <div><dt>Open</dt><dd>{row.open}</dd></div>
          <div><dt>Urgent</dt><dd>{row.urgent}</dd></div>
          <div><dt>7+ days open</dt><dd>{row.older}</dd></div>
          <div><dt>Awaiting confirmation</dt><dd>{row.awaiting}</dd></div>
        </dl>
      </li>)}
    </ul>:<p className="arts-assets-message">No campuses are set up yet.</p>)}
  </section>;
}
