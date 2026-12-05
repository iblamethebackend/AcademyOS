'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {storesCategories,storesMovementLabels,type StoresAction,type StoresItem,type StoresMovement,type StoresPage,type StoresSummary} from '@/features/facilities/lib/facilities-stores';
import {FacilitiesError} from './facilities';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Field,Modal,Badge} from '@/shared/ui/primitives';
import {dateLabel} from '@/features/teacher/lib/model';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './facilities.css';

import {PurchaseRequestButton} from './store-purchases';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/facilities/stores';
const labels={register:'Add item',edit:'Edit item',receive:'Receive stock',issue:'Issue stock',count:'Record stock count'};
type Editor={action:StoresAction;id:string;item?:StoresItem};

export function FacilitiesStores({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState('stock');
  const [campus,setCampus]=useState('');
  const [filter,setFilter]=useState('all');
  const [item,setItem]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,view,filter,page:String(page)});
  if(campus) params.set('campus',campus);
  if(item) params.set('item',item);
  const resource=useAcademicResource<StoresPage<StoresItem|StoresMovement>>(endpoint+'?'+params,true);
  useEffect(()=>{window.addEventListener('academyos-stock-updated',resource.reload);return ()=>window.removeEventListener('academyos-stock-updated',resource.reload)},[resource.reload]);
  const data=resource.data;
  function open(action:StoresAction,record?:StoresItem) {
    setEditor({action,item:record,id:action==='edit'?record!.id:crypto.randomUUID()});
  }
  return <section id="facilities-stores" className="arts-assets" aria-labelledby="stores-title">
    <header className="arts-assets-heading"><div><h2 id="stores-title">Stores stock ledger</h2><p>Stock received, issued, and counted by campus.</p></div>
      {!!data?.campuses.length&&<button className="button primary" onClick={()=>open('register')}>Add item</button>}</header>
    <nav className="arts-assets-tabs" aria-label="Stock views">{['stock','history'].map(value=><button className="button" key={value} aria-pressed={view===value}
      onClick={()=>{setView(value);setItem('');setPage(0)}}>{value==='stock'?'Stock on hand':'Movement history'}</button>)}</nav>
    <div className="arts-assets-filters"><select aria-label="Stock campus" value={campus} onChange={e=>{setCampus(e.target.value);setPage(0);setItem('')}}>
      <option value="">All assigned campuses</option>{data?.campuses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      {view==='stock'&&<select aria-label="Stock level" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>
        <option value="all">All stock levels</option><option value="low">Below minimum</option><option value="out">Out of stock</option></select>}
      {item&&<button className="text-button" onClick={()=>{setItem('');setPage(0)}}>Show all items</button>}</div>
    <AppToast message={message||undefined}/>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data&&<AppLoading label="Loading stock…"/>}
    {data&&<ul className="arts-assets-list">{data.records.map(record=><li className="arts-asset-row" key={record.id}>
      <div className="arts-asset-main"><h3>{record.name} <small>{record.code}</small></h3><p>{data.campuses.find(c=>c.id===record.campusId)?.name}</p>
        {'kind' in record?<><p>{storesMovementLabels[record.kind]} · {dateLabel(record.occurredOn,{day:'numeric',month:'short',year:'numeric'})} · {record.delta>0?'+':''}{record.delta} {record.unit}</p>
          <p>Balance after posting {record.balanceAfter} {record.unit}</p><p>{record.note?record.note+' · ':''}Recorded by {record.recordedBy}</p></>
          :<p>{record.quantity} {record.unit} on hand · Minimum {record.minimum}</p>}</div>
      {!('kind' in record)&&<div className="arts-asset-controls">
        <PurchaseRequestButton workspaceId={workspaceId} item={record}/><Badge tone={record.quantity<record.minimum||record.quantity===0?'sand':'sage'}>{record.quantity===0?'Out of stock':record.quantity<record.minimum?'Below minimum':'In stock'}</Badge>
        {(['receive','issue','count','edit'] as const).map(action=><button key={action} className="text-button" onClick={()=>open(action,record)}>{labels[action]}</button>)}
        <button className="text-button" onClick={()=>{setItem(record.id);setView('history');setPage(0)}}>View history</button></div>}
    </li>)}</ul>}
    {data&&!data.records.length&&<p className="arts-assets-message">{data.campuses.length?view==='stock'?(filter==='all'?'No stock items yet. Use Add item to start the stores ledger.':'No items at this stock level.'):'No stock movements recorded yet.':'Ask School Admin to assign your campus.'}</p>}
    <SportsPagination loading={resource.loading} page={page} hasMore={data?.hasMore} onChange={setPage}/>
    {editor&&data&&<StockEditor workspaceId={workspaceId} editor={editor} data={data} onClose={()=>setEditor(undefined)}
      onSaved={()=>{setEditor(undefined);setMessage('Stock ledger updated.');resource.reload()}}/>}
  </section>;
}

function StockEditor({workspaceId,editor,data,onClose,onSaved}:{workspaceId:string;editor:Editor;data:StoresPage<StoresItem|StoresMovement>;onClose:()=>void;onSaved:()=>void}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {action,item,id}=editor;
  const catalog=action==='register'||action==='edit';
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...values,workspaceId,action,id,itemId:item?.id,revision:item?.revision,
        ...(catalog?{minimum:Number(values.minimum)}:{quantity:Number(values.quantity)}),
      })});onSaved();
    } catch(caught) {setError(caught instanceof Error?caught.message:'Could not save stock.')} finally {setBusy(false)}
  }
  return <Modal title={labels[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}><fieldset disabled={busy}>
      {action==='register'&&<><Field label="Campus"><select name="campusId" required defaultValue={data.campuses.length===1?data.campuses[0].id:''}>
        <option value="">Choose campus</option>{data.campuses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Item code"><input name="code" required maxLength={48}/></Field>
        <Field label="Category"><select name="category">{Object.entries(storesCategories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Counting unit"><input name="unit" required maxLength={24} placeholder="e.g. reams, bottles, pieces"/></Field>
        <p>Items start at zero. Receive stock to record the opening balance. Quantities use whole counting units.</p></>}
      {catalog?<><Field label="Item name"><input name="name" required maxLength={100} defaultValue={item?.name}/></Field>
        <Field label="Minimum stock"><input name="minimum" type="number" min={0} max={1000000000} step={1} required defaultValue={item?.minimum??0}/></Field></>
        :<><p>{item?.name} · {item?.quantity} {item?.unit} on hand</p>
          <Field label={action==='count'?'Actual stock counted':'Quantity'}><input name="quantity" type="number" required step={1} min={action==='count'?0:1} max={action==='issue'?item?.quantity:1000000000}/></Field>
          <Field label="Date"><input name="occurredOn" type="date" required defaultValue={data.today} max={data.today} min={action==='count'?data.today:undefined}/></Field>
          <Field label="Reason or recipient"><input name="note" required maxLength={240}/></Field>
          {action==='count'&&<p>This sets today's balance to the count entered and records the difference in history.</p>}</>}
    </fieldset>{error&&<p role="alert" className="error">{error}</p>}<div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="button primary" disabled={busy}>{busy?'Saving…':labels[action]}</button></div></form>
  </Modal>;
}

export function DirectorStores({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<StoresPage<StoresSummary>>(endpoint+'?'+new URLSearchParams({workspaceId,view:'summary'}));
  return <section className="arts-assets" aria-labelledby="stores-summary-title"><header className="arts-assets-heading"><div>
    <h2 id="stores-summary-title">Stores by campus</h2><p>Item counts and stock shortages.</p></div></header>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading stock totals…"/>}
    <ul className="arts-assets-list facilities-summary">{resource.data?.records.map(row=><li className="arts-asset-row" key={row.campusId}>
      <div className="arts-asset-main"><h3>{resource.data?.campuses.find(c=>c.id===row.campusId)?.name}</h3></div><dl>
        <div><dt>Items</dt><dd>{row.items}</dd></div><div><dt>Below minimum</dt><dd>{row.lowStock}</dd></div><div><dt>Out of stock</dt><dd>{row.outOfStock}</dd></div>
      </dl></li>)}</ul>{resource.data&&!resource.data.records.length&&<p>No campuses are set up yet.</p>}</section>;
}
