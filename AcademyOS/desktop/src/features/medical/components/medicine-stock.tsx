
'use client';

import {useRef,useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {MedicalCampus} from '@/features/medical/lib/medical-room';
import {
  medicineQuantityLimit,medicineStockFilters,type MedicineBatch,type MedicineRegisterPage,type MedicineStockFilter,
  type MedicineStockItem,type MedicineStockPage,
} from '@/features/medical/lib/medicine-stock';
import {dateLabel} from '@/shared/lib/dates';
import {Badge,Field} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './medical-room.css';
import './medicine-stock.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/medical-room/medicine-stock';
const stockFilters=Object.keys(medicineStockFilters) as MedicineStockFilter[];
const expiryDate=(date:string)=>dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
const number=new Intl.NumberFormat('en-IN');
const batchId=(id:string)=>'medicine-batches-'+id;

type Editor =
  | {kind:'medicine';id:string;record?:MedicineStockItem}
  | {kind:'batch';id:string;medicine:MedicineStockItem;record?:MedicineBatch};

function StockError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error&&<p className="error" role="alert">{error}{' '}
    <button className="text-button" type="button" onClick={onRetry}>Retry</button></p>;
}

function StockPages({page,hasMore,loading,onChange}:{page:number;hasMore?:boolean;loading:boolean;onChange:(page:number)=>void}) {
  if(!page&&!hasMore)return null;
  return <nav className="arts-assets-pagination" aria-label="Stock pages">
    <button type="button" className="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!hasMore||loading||page>=10000} onClick={()=>onChange(page+1)}>Next</button>
  </nav>;
}

export function MedicineStock({workspaceId,campuses,loading,error,onRetry}:{
  workspaceId:string;campuses:MedicalCampus[];loading:boolean;error?:string;onRetry:()=>void;
}) {
  const [campus,setCampus]=useState('');
  const [filter,setFilter]=useState<MedicineStockFilter>('all');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [open,setOpen]=useState('');
  const [editor,setEditor]=useState<Extract<Editor,{kind:'medicine'}>>();
  const [message,setMessage]=useState('');
  const addButton=useRef<HTMLButtonElement>(null);
  const editButton=useRef<HTMLButtonElement|null>(null);
  const search=useDebouncedValue(query.trim());
  const resource=useAcademicResource<MedicineRegisterPage>(campuses.length?endpoint+'?'+new URLSearchParams({
    workspaceId,filter,q:search,page:String(page),...(campus?{campus}:{}),
  }):undefined,true);
  const data=resource.error?undefined:resource.data;

  function closeEditor() {
    setEditor(undefined);
    requestAnimationFrame(()=>(editButton.current?.isConnected?editButton.current:addButton.current)?.focus());
  }

  function saved(entry:{id:string;campus:string;name:string}) {
    if(!editor?.record) {
      setCampus(entry.campus);setQuery(entry.name);setFilter('all');setPage(0);setOpen(entry.id);
      setMessage('Medicine added. Add a batch to record its stock.');
    } else {
      if(search===editor.record.name) setQuery(entry.name);
      setMessage('Medicine updated.');
    }
    closeEditor();resource.reload();
  }

  return <section id="medical-medicine-stock" className="arts-assets medical-room medicine-stock" aria-labelledby="medicine-stock-title">
    <header className="arts-assets-heading">
      <div><h2 id="medicine-stock-title">Medicine stock</h2><p>Track counts and expiry dates by batch. Expiring soon covers the next 30 days.</p></div>
      <button ref={addButton} type="button" className="button primary" disabled={!campuses.length||!!editor||!!resource.error}
        onClick={()=>{editButton.current=null;setEditor({kind:'medicine',id:crypto.randomUUID()});setMessage('')}}>Add medicine</button>
    </header>
    {editor&&<StockEditor key={editor.id} workspaceId={workspaceId} draft={editor} campuses={campuses}
      campusFilter={campus} onClose={closeEditor} onSaved={saved}/>}
    {!!campuses.length&&<>
      <div className="arts-assets-filters medicine-stock-filters">
        <Field label="Medicine campus"><select value={campus} disabled={!!editor}
          onChange={event=>{setCampus(event.target.value);setPage(0);setOpen('');setMessage('')}}>
          <option value="">All assigned campuses</option>
          {campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select></Field>
        <Field label="Find a medicine"><input type="search" value={query} maxLength={100} disabled={!!editor}
          onChange={event=>{setQuery(event.target.value);setPage(0);setOpen('');setMessage('')}}/></Field>
        <button type="button" className="button" disabled={resource.loading||!!editor} onClick={resource.reload}>Refresh register</button>
      </div>
      <nav className="arts-assets-tabs medicine-stock-tabs" aria-label="Medicine stock filters">
        {stockFilters.map(option=><button type="button" key={option} className="button" disabled={!!editor}
          aria-pressed={filter===option} onClick={()=>{setFilter(option);setPage(0);setOpen('');setMessage('')}}>
          {medicineStockFilters[option]}
          {option!=='all'&&data&&<span className="medicine-filter-count" aria-label={option==='low'?'medicines':'batches'}>{number.format(data.counts[option])}</span>}
        </button>)}
      </nav>
    </>}
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    <StockError error={resource.error||(!campuses.length?error:undefined)} onRetry={resource.error?resource.reload:onRetry}/>
    {(loading||resource.loading)&&!data&&<p className="arts-assets-message" role="status">Loading medicine stock…</p>}
    {!loading&&!campuses.length&&!error&&<p className="arts-assets-message">Ask your School Admin to assign you to a campus.</p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {search||filter!=='all'?'No medicines match this view.':'No medicines registered at these campuses.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Registered medicines">
      {data.records.map(item=><li key={item.id} className="medicine-item">
        <div className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{item.name}</h3>
            <p>{campuses.find(option=>option.id===item.campusId)?.name}</p>
            <p>{number.format(item.available)} {item.unit} unexpired · Minimum {number.format(item.minimum)}</p>
          </div>
          <div className="arts-asset-controls">
            {item.available===0?<Badge tone="rose">Out of stock</Badge>:item.available<item.minimum&&<Badge tone="sand">Low stock</Badge>}
            {item.expiring>0&&<Badge tone="sand">{item.expiring} expiring</Badge>}
            {item.expired>0&&<Badge tone="rose">{item.expired} expired</Badge>}
          </div>
        </div>
        <div className="medicine-item-actions">
          <button type="button" className="button" disabled={!!editor} aria-expanded={open===item.id}
            aria-controls={batchId(item.id)} onClick={()=>{setOpen(open===item.id?'':item.id);setMessage('')}}>
            {open===item.id?'Hide batches':'View batches'}
          </button>
          <button type="button" className="text-button" disabled={!!editor} onClick={event=>{
            editButton.current=event.currentTarget;setEditor({kind:'medicine',id:item.id,record:item});setMessage('');
          }}>Edit medicine</button>
        </div>
        <div id={batchId(item.id)} hidden={open!==item.id}>
          {open===item.id&&<MedicineBatches workspaceId={workspaceId} medicine={item} onChanged={notice=>{
            setMessage(notice);resource.reload();
          }}/>}
        </div>
      </li>)}
    </ul>}
    <StockPages page={page} hasMore={data?.hasMore} loading={resource.loading||!!editor}
      onChange={next=>{setPage(next);setOpen('');setMessage('')}}/>
  </section>;
}

function MedicineBatches({workspaceId,medicine,onChanged}:{
  workspaceId:string;medicine:MedicineStockItem;onChanged:(message:string)=>void;
}) {
  const [page,setPage]=useState(0);
  const [draft,setDraft]=useState<Extract<Editor,{kind:'batch'}>>();
  const addButton=useRef<HTMLButtonElement>(null);
  const editButton=useRef<HTMLButtonElement|null>(null);
  const resource=useAcademicResource<MedicineStockPage<MedicineBatch>>(endpoint+'?'+new URLSearchParams({
    workspaceId,campus:medicine.campusId,medicine:medicine.id,page:String(page),
  }));
  const {data}=resource;

  function close() {
    setDraft(undefined);
    requestAnimationFrame(()=>(editButton.current?.isConnected?editButton.current:addButton.current)?.focus());
  }

  return <div className="medicine-batches">
    <div className="arts-assets-heading">
      <h4>Batches for {medicine.name}</h4>
      <div className="medicine-item-actions">
        <button type="button" ref={addButton} className="button primary" disabled={!!draft||!!resource.error}
          onClick={()=>{editButton.current=null;setDraft({kind:'batch',medicine,id:crypto.randomUUID()})}}>Add batch</button>
        <button type="button" className="text-button" disabled={!!draft||resource.loading} onClick={resource.reload}>Refresh batches</button>
      </div>
    </div>
    {draft&&<StockEditor key={draft.id} workspaceId={workspaceId} draft={draft} onClose={close} onSaved={()=>{
      const edit=!!draft.record;
      close();setPage(0);resource.reload();onChanged(edit?'Batch updated.':'Batch added.');
    }}/>}
    <StockError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading batches…"/>}
    {data&&!data.records.length&&<p>No batches recorded for this medicine.</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Medicine batches">
      {data.records.map(batch=><li key={batch.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h5>Batch {batch.code}</h5>
          <p>{number.format(batch.quantity)} {medicine.unit} · Expires <time dateTime={batch.expiresOn}>{expiryDate(batch.expiresOn)}</time></p>
        </div>
        <div className="arts-asset-controls">
          {batch.status==='expired'&&<Badge tone="rose">Expired</Badge>}
          {batch.status==='expiring'&&<Badge tone="sand">{batch.expiresOn===data.today?'Expires today':'Expiring soon'}</Badge>}
          <button type="button" className="text-button" disabled={!!draft} aria-label={'Edit batch '+batch.code}
            onClick={event=>{editButton.current=event.currentTarget;setDraft({kind:'batch',medicine,id:batch.id,record:batch})}}>
            Edit batch
          </button>
        </div>
      </li>)}
    </ul>}
    <StockPages page={page} hasMore={data?.hasMore} loading={resource.loading||!!draft} onChange={setPage}/>
  </div>;
}

function StockEditor({workspaceId,draft,campuses=[],campusFilter='',onClose,onSaved}:{
  workspaceId:string;draft:Editor;campuses?:MedicalCampus[];campusFilter?:string;onClose:()=>void;
  onSaved:(record:{id:string;campus:string;name:string})=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useAcademicRequest();
  const catalog=draft.kind==='medicine';
  const editing=!!draft.record;
  const label=(editing?'Edit ':'Add ')+draft.kind;
  const form=useRef<HTMLFormElement>(null);

  function focusForm(element:HTMLFormElement|null) {
    if(!element||form.current===element)return;
    form.current=element;
    requestAnimationFrame(()=>element.querySelector<HTMLElement>('input,select')?.focus());
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const campus=catalog?String(draft.record?.campusId??fields.campus??''):draft.medicine.campusId;
    const action=(editing?'edit_':'add_')+draft.kind;
    setBusy(true);setError('');
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,campus,action,id:draft.id,revision:draft.record?.revision,
        ...(catalog?{minimum:Number(fields.minimum)}:{medicine:draft.medicine.id,quantity:Number(fields.quantity)}),
      })});
      onSaved({id:draft.id,campus,name:String(fields.name??'').trim()});
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Stock could not be saved.');
    } finally {setBusy(false)}
  }

  return <form ref={focusForm} className="medical-editor arts-asset-editor medicine-editor" aria-label={label} onSubmit={save}>
    <h4>{label}</h4>
    <fieldset disabled={busy}>
      {catalog?<>
        {!editing&&<Field label="Stock campus"><select name="campus" required defaultValue={campusFilter||(campuses.length===1?campuses[0].id:'')}>
          <option value="">Choose a campus</option>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        <Field label="Medicine name"><input name="name" required maxLength={100} defaultValue={draft.record?.name}/></Field>
        {!editing&&<Field label="Counting unit"><input name="unit" required placeholder="e.g. tablets, bottles" maxLength={32}/></Field>}
        <Field label="Minimum unexpired stock"><input name="minimum" type="number" min={0} max={medicineQuantityLimit}
          step={1} required defaultValue={draft.record?.minimum??0}/></Field>
      </>:<>
        <Field label="Batch number"><input name="code" required maxLength={64} defaultValue={draft.record?.code}/></Field>
        <Field label={'On-hand quantity in '+draft.medicine.unit}><input name="quantity" type="number" required min={0}
          max={medicineQuantityLimit} step={1} defaultValue={draft.record?.quantity}/></Field>
        <Field label="Expiry date"><input name="expiresOn" type="date" required min="0001-01-01" max="9999-12-31"
          defaultValue={draft.record?.expiresOn}/></Field>
      </>}
    </fieldset>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" className="button primary" disabled={busy}>
        {busy?'Saving…':catalog?'Save medicine':'Save batch'}
      </button>
    </div>
  </form>;
}
