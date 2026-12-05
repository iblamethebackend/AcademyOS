'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {FacilitiesCampus} from '@/features/facilities/lib/facilities';
import {facilitiesAssetCategories,facilitiesAssetConditions,facilitiesServiceKinds,type FacilitiesAsset,
  type FacilitiesAssetAction,type FacilitiesAssetPage,type FacilitiesAssetSummary,type FacilitiesService,
} from '@/features/facilities/lib/facilities-assets';
import {dateLabel} from '@/features/teacher/lib/model';
import {FacilitiesError} from './facilities';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './facilities.css';

const endpoint='/api/staff/facilities/assets';
const views={assets:'Assets',schedule:'Service schedule',history:'Service history'} as const;
type View=keyof typeof views;
type Editor =
  | {action:'register';id:string}
  | {action:'edit_asset'|'archive'|'restore'|'schedule';id:string;asset:FacilitiesAsset}
  | {action:'edit_service'|'complete'|'cancel';id:string;service:FacilitiesService};
const labels:Record<FacilitiesAssetAction,string>={
  register:'Register asset',edit_asset:'Edit asset',archive:'Archive asset',restore:'Restore asset',
  schedule:'Schedule service',edit_service:'Edit service',complete:'Complete service',cancel:'Cancel service',
};
const messages:Record<FacilitiesAssetAction,string>={
  register:'Asset registered.',edit_asset:'Asset updated.',archive:'Asset archived.',restore:'Asset restored.',
  schedule:'Service scheduled.',edit_service:'Service updated.',complete:'Service completed.',cancel:'Service cancelled.',
};
const health=(condition:FacilitiesAsset['condition'])=>condition==='operational'?'sage':condition==='out_of_service'?'sand':'neutral';
const serviceDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);

function assetsUrl(workspaceId:string,view:View|'summary',params:Record<string,string>={}) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,...params});
}

export function FacilitiesAssets({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<View>('assets');
  const [campus,setCampus]=useState<FacilitiesCampus>();
  const [assetFilter,setAssetFilter]=useState<Pick<FacilitiesAsset,'id'|'name'>>();
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<FacilitiesAssetPage<FacilitiesAsset|FacilitiesService>>(assetsUrl(workspaceId,view,{
    q:search,page:String(page),...(campus?{campus:campus.id}:{}),...(assetFilter?{asset:assetFilter.id}:{}),
  }),true);
  const {data}=resource;
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  function changeView(next:View,asset?:FacilitiesAsset) {
    setView(next);setAssetFilter(asset);setQuery('');setPage(0);setMessage('');
  }

  return <section id="facilities-assets" className="arts-assets" aria-labelledby="facilities-assets-title">
    <header className="arts-assets-heading">
      <div><h2 id="facilities-assets-title">Asset register &amp; service</h2><p>Track asset condition, scheduled work, and completed service by campus.</p></div>
      {view==='assets' && !!data?.campuses.length && <button type="button" className="button primary"
        onClick={()=>setEditor({action:'register',id:crypto.randomUUID()})}>Register asset</button>}
    </header>
    <nav aria-label="Facilities assets" className="arts-assets-tabs">
      {(Object.keys(views) as View[]).map(item=><button key={item} type="button" className="button" aria-pressed={view===item}
        onClick={()=>changeView(item)}>{views[item]}</button>)}
    </nav>
    <div className="arts-assets-filters">
      <input type="search" aria-label="Search assets and services" placeholder={view==='assets'?'Asset name, tag or location':'Asset, service or location'}
        maxLength={100} value={query} onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
      <select aria-label="Asset campus" value={campus?.id??''} onChange={event=>{
        setCampus(campusOptions.find(item=>item.id===event.target.value));setAssetFilter(undefined);setPage(0);
      }}>
        <option value="">All assigned campuses</option>
        {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    {assetFilter && <p className="arts-assets-message">Showing service for {assetFilter.name}{' '}
      <button type="button" className="text-button" onClick={()=>{setAssetFilter(undefined);setPage(0)}}>Clear asset filter</button></p>}
    <AppToast message={message||undefined}/>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data && <AppLoading label={'Loading '+views[view].toLowerCase()+'…'}/>}
    {data && (data.records.length?<ul className="arts-assets-list" aria-label={views[view]}>
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        {'assetId' in record?<>
          <div className="arts-asset-main">
            <h3>{record.assetName} <small>{record.tag}</small></h3>
            <p>{campusNames.get(record.campusId)} · {record.location}</p>
            <p>{facilitiesServiceKinds[record.kind]} · Due {serviceDate(record.dueOn)}</p>
            <p>{record.purpose}</p>
            {record.completedOn && <p>Completed {serviceDate(record.completedOn)} · {record.conditionAfter&&facilitiesAssetConditions[record.conditionAfter]}</p>}
            {record.completionNote && <p className="facilities-note">{record.completionNote}</p>}
          </div>
          <div className="arts-asset-controls">
            {record.status==='scheduled'?<>
              <Badge tone={record.dueOn<=data.today?'sand':'neutral'}>
                {record.dueOn<data.today?'Overdue':record.dueOn===data.today?'Due today':'Scheduled'}
              </Badge>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'edit_service',id:record.id,service:record})}>Edit service</button>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'cancel',id:record.id,service:record})}>Cancel service</button>
              <button type="button" className="button" onClick={()=>setEditor({action:'complete',id:record.id,service:record})}>Complete service</button>
            </>:<Badge tone={record.status==='completed'?'sage':'neutral'}>{record.status==='completed'?'Completed':'Cancelled'}</Badge>}
          </div>
        </>:<>
          <div className="arts-asset-main">
            <h3>{record.name} <small>{record.tag}</small></h3>
            <p>{facilitiesAssetCategories[record.category]} · {campusNames.get(record.campusId)} · {record.location}</p>
            <p>{record.nextDue?'Next service '+serviceDate(record.nextDue):'No scheduled service'}
              {record.lastService?' · Last serviced '+serviceDate(record.lastService):''}</p>
          </div>
          <div className="arts-asset-controls">
            <Badge tone={record.archived?'neutral':health(record.condition)}>{record.archived?'Archived':facilitiesAssetConditions[record.condition]}</Badge>
            <button type="button" className="text-button" onClick={()=>setEditor({action:'edit_asset',id:record.id,asset:record})}>Edit asset</button>
            <button type="button" className="text-button" onClick={()=>changeView('history',record)}>View history</button>
            <button type="button" className="text-button" onClick={()=>setEditor({
              action:record.archived?'restore':'archive',id:record.id,asset:record,
            })}>{record.archived?'Restore':'Archive'}</button>
            {!record.archived && <button type="button" className="button"
              onClick={()=>setEditor({action:'schedule',id:crypto.randomUUID(),asset:record})}>Schedule service</button>}
          </div>
        </>}
      </li>)}
    </ul>:<p className="arts-assets-message">{!data.campuses.length?'Ask School Admin to assign a campus to manage assets.'
      :search?'No records match your search.':view==='assets'?'Register the first asset at this campus.'
      :view==='schedule'?'To schedule service, open the asset in the register.'
      :'Completed and cancelled service entries appear here.'}</p>)}
    <SportsPagination page={page} hasMore={data?.hasMore} onChange={setPage} loading={resource.loading}/>
    {editor && data && <AssetEditor key={editor.action+editor.id} workspaceId={workspaceId} editor={editor}
      campusId={campus?.id} data={data} onClose={()=>setEditor(undefined)} onSaved={savedCampus=>{
        setEditor(undefined);
        if (editor.action==='schedule') changeView('schedule');
        if (editor.action==='complete'||editor.action==='cancel') changeView('history');
        if (editor.action==='register') {
          changeView('assets');
          if (campus) setCampus(data.campuses.find(item=>item.id===savedCampus));
        }
        setMessage(messages[editor.action]);resource.reload();
      }}/>}
  </section>;
}

function AssetEditor({workspaceId,editor,campusId,data,onSaved,onClose}:{
  workspaceId:string;editor:Editor;campusId?:string;data:FacilitiesAssetPage<FacilitiesAsset|FacilitiesService>;
  onSaved:(campus?:string)=>void;onClose:()=>void;
}) {
  const {action,id}=editor;
  const asset='asset' in editor?editor.asset:undefined;
  const service='service' in editor?editor.service:undefined;
  const isAsset=action==='register'||action==='edit_asset';
  const isSchedule=action==='schedule'||action==='edit_service';
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);setError('');
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,workspaceId,id,action,revision:asset?.revision??service?.revision,
          assetId:asset?.id,assetRevision:service?.assetRevision}),
      });
      onSaved(typeof fields.campusId==='string'?fields.campusId:undefined);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The asset change could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={labels[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {!isAsset && <p className="arts-asset-context"><strong>{asset?.name??service?.assetName}</strong> · {asset?.tag??service?.tag}</p>}
        {action==='register' && <Field label="Campus"><select name="campusId" required
          defaultValue={campusId??(data.campuses.length===1?data.campuses[0].id:'')}>
          <option value="">Choose a campus</option>
          {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        {isAsset && <>
          <Field label="Asset name"><input name="name" maxLength={100} required defaultValue={asset?.name} placeholder="e.g. Classroom projector"/></Field>
          <div className="arts-asset-fields">
            <Field label="Asset tag"><input name="tag" maxLength={48} required defaultValue={asset?.tag}/></Field>
            <Field label="Category"><select name="category" required defaultValue={asset?.category??''}>
              <option value="">Choose a category</option>
              {Object.entries(facilitiesAssetCategories).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select></Field>
          </div>
          <Field label="Building and location"><input name="location" maxLength={100} required defaultValue={asset?.location}/></Field>
        </>}
        {isSchedule && <>
          <Field label="Service type"><select name="kind" defaultValue={service?.kind??'preventive'}>
            {Object.entries(facilitiesServiceKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Due date"><input name="dueOn" type="date" required defaultValue={service?.dueOn??data.today}/></Field>
          <Field label="Work to do"><input name="purpose" required maxLength={160} defaultValue={service?.purpose}/></Field>
        </>}
        {action==='complete' && <>
          <Field label="Completed on"><input name="completedOn" type="date" max={data.today} required defaultValue={data.today}/></Field>
          <Field label="Work performed"><textarea name="note" rows={3} maxLength={400} required/></Field>
        </>}
        {(isAsset||action==='complete') && <Field label="Current asset condition"><select name="condition"
          defaultValue={asset?.condition??service?.assetCondition??'operational'}>
          {Object.entries(facilitiesAssetConditions).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>}
        {action==='archive' && <p>Archive this asset? Its service history will stay available.</p>}
        {action==='restore' && <p>Restore this asset so staff can schedule service again?</p>}
        {action==='cancel' && <p>Cancel the service due {service&&serviceDate(service.dueOn)}? It will stay in the service history.</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':action==='edit_asset'||action==='edit_service'?'Save changes':labels[action]}
        </button>
      </div>
    </form>
  </Modal>;
}

export function DirectorFacilitiesAssets({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<FacilitiesAssetPage<FacilitiesAssetSummary>>(assetsUrl(workspaceId,'summary'),true);
  const data=resource.data;
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  return <section className="arts-assets" aria-labelledby="director-facilities-assets-title">
    <header className="arts-assets-heading">
      <div><h2 id="director-facilities-assets-title">Asset service by campus</h2><p>Active assets, equipment out of service, and maintenance due.</p></div>
    </header>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data&&<AppLoading label="Loading asset service totals…"/>}
    {data && (data.records.length?<ul className="arts-assets-list facilities-summary facilities-asset-summary" aria-label="Campus asset service totals">
      {data.records.map(item=><li className="arts-asset-row" key={item.campusId}>
        <div className="arts-asset-main"><h3>{campusNames.get(item.campusId)}</h3></div>
        <dl>
          <div><dt>Active assets</dt><dd>{item.assets}</dd></div>
          <div><dt>Out of service</dt><dd>{item.outOfService}</dd></div>
          <div><dt>Overdue</dt><dd>{item.overdue}</dd></div>
          <div><dt>Due today</dt><dd>{item.dueToday}</dd></div>
          <div><dt>Next 30 days</dt><dd>{item.upcoming}</dd></div>
        </dl>
      </li>)}
    </ul>:<p className="arts-assets-message">No campuses are set up yet.</p>)}
  </section>;
}
