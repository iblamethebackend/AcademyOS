'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {artsReservationChangeEvent,performanceKinds,performanceStatuses,type Performance,type PerformanceAction,type PerformanceChoice,
  type PerformanceKind,type PerformancePage,type PerformanceResource} from '@/features/arts/lib/arts-performances';
import type {AssetCampus} from '@/features/arts/lib/performing-arts';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {StaffParticipation} from './arts-participation';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/performing-arts/performances';
const viewLabels={upcoming:'Upcoming',history:'Past and closed'} as const;
const singular={ensemble:'ensemble',asset:'equipment',rehearsal:'rehearsal'} as const;
const copy:Record<PerformanceAction,[title:string,button:string,success:string]> = {
  create:['Plan a performance','Create performance','Performance created.'],
  edit:['Edit performance','Save changes','Performance updated.'],
  add_link:['Add to performance','Add to plan','Resource added to the plan.'],
  remove_link:['Remove from performance','Remove from plan','Resource removed from the plan.'],
  reserve_asset:['Reserve equipment','Reserve equipment','Equipment reserved.'],
  release_asset:['Release reservation','Release reservation','Reservation released.'],
};
type View = keyof typeof viewLabels;
type Editor = {action:PerformanceAction;id:string;performance?:Performance;kind?:PerformanceKind;resource?:PerformanceResource};
const fullDate=(date:string)=>dateLabel(date,{day:'numeric',month:'short',year:'numeric'});

export function PerformingArtsPerformances({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<View>('upcoming');
  const [page,setPage]=useState(0);
  const [selectedId,setSelectedId]=useState('');
  const [planVersion,setPlanVersion]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const listing=useAcademicResource<PerformancePage<Performance>>(endpoint+'?'+new URLSearchParams({
    workspaceId,view,page:String(page),
  }),true);
  const data=listing.data;
  const selected=data?.records.find(performance=>performance.id===selectedId);
  const plan=useAcademicResource<PerformancePage<PerformanceResource>>(selected?endpoint+'?'+new URLSearchParams({
    workspaceId,view:'plan',performance:selected.id,
  }):undefined,true);
  const campuses=new Map(data?.campuses.map(campus=>[campus.id,campus.name]));

  function refreshPlan() {
    plan.reload();setPlanVersion(value=>value+1);
  }

  function open(action:PerformanceAction,details:Pick<Editor,'performance'|'kind'|'resource'>={}) {
    const id=(action==='edit'?details.performance?.id:details.resource?.id) ?? crypto.randomUUID();
    setError('');setEditor({id,action,...details});
  }

  function showView(next:View) {
    setView(next);setPage(0);setSelectedId('');setMessage('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const {id,action,performance,kind}=editor;
    setBusy(true);setError('');setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,id,action,performanceId:performance?.id,revision:performance?.revision,kind,
        reservationRevision:editor.resource?.reservationRevision,
      })});
      if (action==='create') {showView('upcoming');setSelectedId(id)}
      if (action==='edit') {
        const nextView=fields.status==='planned' && String(fields.date)>=(data?.today ?? '')?'upcoming':'history';
        if (nextView!==view) {showView(nextView);setSelectedId(id)}
      }
      if (action==='edit'||action==='reserve_asset'||action==='release_asset'||(action==='remove_link'&&kind==='asset'))
        window.dispatchEvent(new CustomEvent(artsReservationChangeEvent,{detail:workspaceId}));
      setMessage(copy[action][2]);setEditor(undefined);listing.reload();refreshPlan();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The performance change could not be saved.');
    } finally {setBusy(false)}
  }

  return <section id="performing-arts-performances" className="arts-assets" aria-labelledby="arts-performances-title">
    <header className="arts-assets-heading">
      <div><h2 id="arts-performances-title">Performances</h2><p>Plan events, assign ensembles, and check rehearsal and equipment readiness.</p></div>
      {!!data?.campuses.length && <button className="button primary" type="button" onClick={()=>open('create')}>Plan performance</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Performance views">
      {(Object.keys(viewLabels) as View[]).map(name=><button type="button" className="button" key={name} aria-pressed={view===name}
        onClick={()=>{if (view!==name) showView(name)}}>{viewLabels[name]}</button>)}
    </nav>
    <AppToast message={message||undefined}/>
    {listing.loading && !data&&<AppLoading label="Loading performances…"/>}
    {listing.error && <LoadError message={listing.error} retry={listing.reload}/>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label={viewLabels[view]+' performances'}>
      {data.records.map(performance=><li className="arts-asset-row" key={performance.id}>
        <div className="arts-asset-main">
          <h3>{performance.title}</h3>
          <p>{fullDate(performance.date)} · {performance.startsAt}–{performance.endsAt}</p>
          <p>{performance.venue} · {campuses.get(performance.campusId)}</p>
        </div>
        <div className="arts-asset-controls">
          <Badge tone="neutral">{performanceStatuses[performance.status]}</Badge>
          <button type="button" className="text-button" onClick={()=>open('edit',{performance})}>Edit</button>
          <button type="button" className="button" aria-expanded={selected?.id===performance.id}
            onClick={()=>setSelectedId(selectedId===performance.id?'':performance.id)}>{selected?.id===performance.id?'Close plan':'View plan'}</button>
        </div>
        {selected?.id===performance.id && <section className="arts-performance-plan" aria-labelledby="arts-plan-title">
          <div className="arts-assets-heading">
            <h4 id="arts-plan-title">{performance.title} plan</h4>
            <button className="text-button" type="button" onClick={refreshPlan} disabled={plan.loading}>Refresh plan</button>
          </div>
          {plan.error && <LoadError message={plan.error} retry={plan.reload}/>}
          {plan.loading && !plan.data&&<AppLoading label="Loading performance plan…"/>}
          {plan.data && <div className="arts-performance-sections">
            {(Object.keys(performanceKinds) as PerformanceKind[]).map(kind=><PlanSection key={kind} kind={kind}
              performance={performance} records={plan.data?.records.filter(record=>record.kind===kind) ?? []}
              onAdd={()=>open('add_link',{performance,kind})} onRemove={resource=>open('remove_link',{performance,kind,resource})}
              canReserve={performance.date>=data.today}
              onReservation={resource=>open(resource.reserved?'release_asset':'reserve_asset',{performance,kind,resource})}/>)}
          </div>}
          <StaffParticipation key={performance.id+':'+planVersion} workspaceId={workspaceId} performanceId={performance.id}
            cancelled={performance.status==='cancelled'}/>
        </section>}
      </li>)}
    </ul> : <p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :view==='upcoming'?'No upcoming performances.':'No past or closed performances.'}</p>)}
    <PerformancePaging page={page} more={data?.hasMore} loading={listing.loading}
      setPage={next=>{setPage(next);setSelectedId('')}}/>
    {editor && data && <PerformanceEditor key={editor.action+editor.id} editor={editor} workspaceId={workspaceId} campuses={data.campuses}
      today={data.today} busy={busy} error={error} onSave={save} onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function PlanSection({kind,performance,records,onAdd,onRemove,canReserve,onReservation}:{
  kind:PerformanceKind;performance:Performance;records:PerformanceResource[];canReserve:boolean;
  onAdd:()=>void;onRemove:(resource:PerformanceResource)=>void;onReservation:(resource:PerformanceResource)=>void;
}) {
  return <section aria-label={performanceKinds[kind]}>
    <div className="arts-assets-heading arts-performance-section-heading">
      <h5>{performanceKinds[kind]}</h5>
      {performance.status==='planned' && <button className="button" type="button" onClick={onAdd}>Add {singular[kind]}</button>}
    </div>
    {kind==='asset' && records.length>0 && <p className="arts-performance-meta">Equipment status reflects current loans and condition.</p>}
    {records.length ? <ul className="arts-assets-list">
      {records.map(item=><li className="arts-performance-link" key={item.id}>
        <div>
          <strong>{item.name}</strong>
          <ResourceDetails resource={item} performance={performance}/>
        </div>
        {performance.status==='planned' && <div className="arts-performance-link-actions">
          {kind==='asset' && canReserve && <button type="button" className="text-button"
            aria-label={(item.reserved?'Release reservation for ':'Reserve ')+item.name} onClick={()=>onReservation(item)}>
            {item.reserved?'Release':'Reserve'}</button>}
          <button type="button" className="text-button" aria-label={'Remove '+item.name} onClick={()=>onRemove(item)}>Remove</button>
        </div>}
      </li>)}
    </ul> : <p className="arts-performance-meta">{kind==='asset'?'No equipment added.':kind==='ensemble'?'No ensembles added.':'No rehearsals added.'}</p>}
  </section>;
}

function ResourceDetails({resource,performance}:{resource:PerformanceResource;performance:Performance}) {
  if (resource.kind==='ensemble') return resource.archived?<p className="arts-performance-meta"><Badge tone="neutral">Archived</Badge></p>:null;
  if (resource.kind==='asset') {
    const label=resource.needsRepair?'Needs repair':resource.onLoanUntil?'On loan':'Available now';
    return <><p className="arts-performance-meta">{resource.code}{resource.onLoanUntil && ' · Due back '+dateLabel(resource.onLoanUntil)}</p>
      <div className="arts-performance-badges">
        <Badge tone={resource.needsRepair||resource.onLoanUntil?'sand':'sage'}>{label}</Badge>
        {resource.reserved && <Badge tone="neutral">Reserved for this event</Badge>}
      </div></>;
  }
  if (!resource.sameCampus || !resource.date) return null;
  const late=resource.date>performance.date || (resource.date===performance.date && (resource.endsAt ?? '')>performance.startsAt);
  return <><p className="arts-performance-meta">{dateLabel(resource.date)} · {resource.startsAt}–{resource.endsAt} · {resource.room}</p>
    {resource.cancelled?<Badge tone="neutral">Cancelled</Badge>:late && <Badge tone="sand">Ends after performance starts</Badge>}</>;
}

function LoadError({message,retry}:{message:string;retry:()=>void}) {
  return <AppError message={message} onRetry={retry}/>;
}

function PerformancePaging({page,more,loading,setPage}:{page:number;more?:boolean;loading:boolean;setPage:(page:number)=>void}) {
  if (!page && !more) return null;
  return <div className="arts-assets-pagination">
    <button className="button" type="button" disabled={!page||loading} onClick={()=>setPage(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={!more||loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
  </div>;
}

function PerformanceEditor({editor,workspaceId,campuses,today,busy,error,onSave,onClose}:{
  editor:Editor;workspaceId:string;campuses:AssetCampus[];today:string;busy:boolean;error:string;
  onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,performance,kind,resource}=editor;
  const [title,button]=copy[action];
  return <Modal title={action==='add_link' && kind?'Add '+singular[kind]:title} eyebrow="" className="arts-asset-editor"
    onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {(action==='create'||action==='edit') && <>
          <Field label="Performance title"><input name="title" maxLength={120} required defaultValue={performance?.title} placeholder="e.g. Annual Day"/></Field>
          {action==='create' && <Field label="Campus"><select name="campusId" required defaultValue={campuses.length===1?campuses[0].id:''}>
            <option value="">Choose a campus</option>{campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>}
          <Field label="Venue"><input name="venue" maxLength={100} required defaultValue={performance?.venue} placeholder="e.g. Main auditorium"/></Field>
          <Field label="Performance date"><input name="date" type="date" min={action==='create'?today:undefined} required defaultValue={performance?.date ?? today}/></Field>
          <div className="arts-asset-fields">
            <Field label="Start time"><input name="startsAt" type="time" required defaultValue={performance?.startsAt}/></Field>
            <Field label="End time"><input name="endsAt" type="time" required defaultValue={performance?.endsAt}/></Field>
          </div>
          {action==='edit' && <Field label="Performance status"><select name="status" defaultValue={performance?.status}>
            {Object.entries(performanceStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>}
        </>}
        {action==='add_link' && performance && kind && <ResourcePicker workspaceId={workspaceId} performance={performance} kind={kind}/>}
        {action==='remove_link' && <p className="arts-asset-context">
          Remove <strong>{resource?.name}</strong> from {performance?.title}?{resource?.reserved && ' This also releases its reservation.'}
        </p>}
        {(action==='reserve_asset'||action==='release_asset') && performance && resource && <>
          <p className="arts-asset-context"><strong>{resource.name}</strong> · {performance.title} · {fullDate(performance.date)} · {performance.startsAt}–{performance.endsAt}</p>
          <p className="arts-asset-context">{action==='reserve_asset'
            ?'Loans must be due before the performance date while this reservation is active.'
            :'Release this item for other bookings and loans.'}</p>
        </>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':button}</button>
      </div>
    </form>
  </Modal>;
}

function ResourcePicker({workspaceId,performance,kind}:{workspaceId:string;performance:Performance;kind:PerformanceKind}) {
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState('');
  const search=useDebouncedValue(query.trim());
  const choices=useAcademicResource<PerformancePage<PerformanceChoice>>(endpoint+'?'+new URLSearchParams({
    workspaceId,view:'choices',performance:performance.id,kind,q:search,page:String(page),
  }));
  return <>
    <p className="arts-asset-context">{performance.title}</p>
    <Field label="Find a resource"><input type="search" maxLength={100} value={query} placeholder={kind==='asset'?'Equipment name or code':'Name'}
      onChange={event=>{setQuery(event.target.value);setPage(0);setSelected('')}}/></Field>
    {choices.error && <LoadError message={choices.error} retry={choices.reload}/>}
    <Field label="Resource"><select name="targetId" required value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">{choices.loading?'Loading resources…':choices.data?.records.length?'Choose a resource':'No matching resources'}</option>
      {choices.data?.records.map(item=><option key={item.id} value={item.id}>{[item.name,item.detail,item.date&&dateLabel(item.date)].filter(Boolean).join(' · ')}</option>)}
    </select></Field>
    <PerformancePaging page={page} more={choices.data?.hasMore} loading={choices.loading} setPage={next=>{setPage(next);setSelected('')}}/>
  </>;
}
