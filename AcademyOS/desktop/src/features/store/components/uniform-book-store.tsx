'use client';

import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  maxStoreItemName,maxStoreSizeLabel,maxStoreSizes,maxStoreStock,
  type UniformBookStoreCategory as Category,type UniformBookStoreFilter as Filter,
  type UniformBookStoreItem,type UniformBookStoreSnapshot,
} from '@/features/store/lib/uniform-book-store';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {UniformBookStockAlerts} from './uniform-book-stock-alerts';
import {UniformBookStoreOrders} from './uniform-book-store-orders';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './uniform-book-store.css';

const endpoint='/api/staff/uniform-book-store';
const filters=[['all','All items'],['uniform','Uniforms'],['book','Books']] as const;
const categoryLabels={uniform:'Uniform',book:'Book'} as const;
const quantityFormat=new Intl.NumberFormat('en-IN');

type Campus=UniformBookStoreSnapshot['campuses'][number];
type Editor={campus:Campus;id:string;category:Category;item?:UniformBookStoreItem};
type StockDraft={key:number;label:string;quantity:string;minimum:string};

function StockTable({item}:{item:UniformBookStoreItem}) {
  return <table className="uniform-book-stock-table" aria-label={item.name+' stock'}>
    <thead><tr>
      <th scope="col">Size</th>
      <th scope="col">On hand</th>
      <th scope="col">Reorder at</th>
      <th scope="col">Stock status</th>
    </tr></thead>
    <tbody>{item.sizes.map(size=><tr key={size.label}>
      <th scope="row">{size.label}</th>
      <td>{quantityFormat.format(size.quantity)}</td>
      <td>{quantityFormat.format(size.minimum)}</td>
      <td>{size.quantity===0?<Badge tone="rose">Out of stock</Badge>:
        size.quantity<size.minimum?<Badge tone="sand">Low stock</Badge>:<span className="muted">In stock</span>}</td>
    </tr>)}</tbody>
  </table>;
}

export function UniformBookStore({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [page,setPage]=useState(0);
  const [notice,setNotice]=useState('');
  const [alertRefresh,setAlertRefresh]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [lastCampuses,setLastCampuses]=useState<Campus[]>([]);
  const returnFocus=useRef<HTMLButtonElement|null>(null);
  const params=new URLSearchParams({workspaceId,category:filter,page:String(page)});
  if(campus) params.set('campus',campus);
  const {data,error,loading,reload}=useAcademicResource<UniformBookStoreSnapshot>(endpoint+'?'+params,true);
  const campuses=data?.campuses??(loading?lastCampuses:[]);
  const campusId=data?.campusId??(campus||campuses[0]?.id);
  const selected=campuses.find(item=>item.id===campusId);
  const canEdit=Boolean(data && selected && !loading && !error);

  useEffect(()=>{
    if(data) setLastCampuses(data.campuses);
  },[data]);

  function changeCampus(next:string) {
    setCampus(next);
    setPage(0);
    setNotice('');
  }

  function changeFilter(next:Filter) {
    setFilter(next);
    setPage(0);
    setNotice('');
  }

  function openEditor(button:HTMLButtonElement,item?:UniformBookStoreItem) {
    if(!selected || !canEdit) return;
    returnFocus.current=button;
    setNotice('');
    setEditor({campus:selected,id:item?.id??crypto.randomUUID(),category:item?.category??(filter==='book'?'book':'uniform'),item});
  }

  function refreshStock() {
    reload();
    setAlertRefresh(value=>value+1);
  }

  function refreshRecord(category:Category,archived:boolean) {
    setNotice(archived?'Item archived.':editor?.item?'Item updated.':'Item added to the catalogue.');
    if(!editor?.item || archived) setPage(0);
    if(!archived && filter!=='all' && filter!==category) setFilter(category);
    setEditor(undefined);
    refreshStock();
  }

  return <div className="app-data-stack uniform-book-store">
    <WorkspaceSummary context="Uniform and book store overview" title="Uniform and book store"
      description="Track campus orders, book stock, and uniform stock by size."
      action={campuses.length>0 && <Field label="Campus">
        <select value={selected?.id??''} onChange={event=>changeCampus(event.target.value)}>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      stats={[
        {label:'Low stock',value:data?.counts.lowStock??'—',note:'Books and uniform sizes below their reorder level',
          href:'#store-stock-alerts',tone:data?.counts.lowStock?'warning':'neutral'},
        {label:'Catalogue items',value:data?.counts.items??'—',note:'Uniforms and books for sale',href:'#uniform-book-store-catalogue'},
        {label:'Uniforms',value:data?.counts.uniforms??'—',note:'Uniform items in the catalogue'},
        {label:'Books',value:data?.counts.books??'—',note:'Book titles in the catalogue'},
      ]}/>

    {selected && <div className="uniform-book-desk">
      <UniformBookStoreOrders key={workspaceId+':'+selected.id} workspaceId={workspaceId} campus={selected} onFulfilled={refreshStock}/>
      <UniformBookStockAlerts key={'alerts:'+workspaceId+':'+selected.id}
        workspaceId={workspaceId} campusId={selected.id} refresh={alertRefresh}/>
    </div>}

    <section id="uniform-book-store-catalogue" className="arts-assets"
      aria-labelledby="uniform-book-store-title" aria-busy={loading}>
      <header className="arts-assets-heading">
        <div>
          <h2 id="uniform-book-store-title">Item catalogue</h2>
          {selected && <p>{selected.name}</p>}
        </div>
        {selected && <button type="button" className="button" disabled={!canEdit}
          onClick={event=>openEditor(event.currentTarget)}>Add item</button>}
      </header>
      {selected && <div className="arts-assets-tabs uniform-book-filters" role="group" aria-label="Item category">
        {filters.map(([value,label])=><button key={value} type="button" className="button"
          aria-pressed={filter===value} onClick={()=>changeFilter(value)}>{label}</button>)}
      </div>}
      <AppToast message={notice||undefined}/>
      {loading && !data && <AppLoading label="Loading catalogue…" variant="skeleton"/>}
      {error && <AppError message={<>{error}{campus && <> <button type="button" className="text-button"
        onClick={()=>changeCampus('')}>Use my assigned campus</button></>}</>} onRetry={reload}/>}
      {data && !selected && <p className="arts-assets-message">Ask School Admin to assign you to a campus.</p>}
      {data && selected && !data.items.length && <p className="arts-assets-message">
        {page>0?'No items on this page.':filter==='all'?'Add a uniform or book to this campus catalogue.':
          filter==='uniform'?'No uniforms in this campus catalogue.':'No books in this campus catalogue.'}
      </p>}
      {data && data.items.length>0 && <ul className="arts-assets-list uniform-book-list">
        {data.items.map(item=><li key={item.id}>
          <div className="uniform-book-item-heading">
            <div>
              <h3>{item.name}</h3>
              <small>{categoryLabels[item.category]}</small>
            </div>
            <button type="button" className="button" aria-label={'Edit '+item.name} disabled={!canEdit}
              onClick={event=>openEditor(event.currentTarget,item)}>Edit item</button>
          </div>
          {item.category==='uniform'?<StockTable item={item}/>:<p>
            On hand <strong>{quantityFormat.format(item.quantity??0)}</strong>
             · Reorder level {item.minimum??0}
            {item.quantity===0?<Badge tone="rose">Out of stock</Badge>:
              item.quantity<item.minimum?<Badge tone="sand">Low stock</Badge>:null}
          </p>}
        </li>)}
      </ul>}
      {data && (page>0 || data.hasMore) && <nav className="arts-assets-pagination" aria-label="Catalogue pages">
        <button type="button" className="button" disabled={loading || page===0}
          onClick={()=>{setPage(previous=>previous-1);setNotice('')}}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={loading || !data.hasMore}
          onClick={()=>{setPage(previous=>previous+1);setNotice('')}}>Next</button>
      </nav>}
    </section>
    {editor && <ItemEditor workspaceId={workspaceId} editor={editor} returnFocus={returnFocus}
      onClose={()=>{setEditor(undefined);reload()}} onSaved={refreshRecord}/>}
  </div>;
}

function draftStock(key:number,size?:UniformBookStoreItem['sizes'][number]):StockDraft {
  return {key,label:size?.label??'',quantity:String(size?.quantity??0),minimum:String(size?.minimum??0)};
}

function StockFields({row,update}:{
  row:StockDraft;update:(key:'quantity'|'minimum',value:string)=>void;
}) {
  return <>
    <Field label="On hand">
      <input type="number" min={0} max={maxStoreStock} step={1} required value={row.quantity}
        onChange={event=>update('quantity',event.target.value)}/>
    </Field>
    <Field label="Reorder at">
      <input type="number" min={0} max={maxStoreStock} step={1} required value={row.minimum}
        onChange={event=>update('minimum',event.target.value)}/>
    </Field>
  </>;
}

function ItemEditor({workspaceId,editor,returnFocus,onClose,onSaved}:{
  workspaceId:string;editor:Editor;returnFocus:RefObject<HTMLButtonElement|null>;
  onClose:()=>void;onSaved:(category:Category,archived:boolean)=>void;
}) {
  const {item}=editor;
  const [category,setCategory]=useState(editor.category);
  const [name,setName]=useState(item?.name??'');
  const [bookQuantity,setBookQuantity]=useState(String(item?.quantity??0));
  const [bookMinimum,setBookMinimum]=useState(String(item?.minimum??0));
  const [uniformSizes,setUniformSizes]=useState(()=>item?.category==='uniform'?
    item.sizes.map((size,index)=>draftStock(index,size)):[draftStock(0)]);
  const [confirmArchive,setConfirmArchive]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const nextSizeKey=useRef(uniformSizes.length);
  const keepItem=useRef<HTMLButtonElement|null>(null);

  useEffect(()=>{
    if(confirmArchive) keepItem.current?.focus();
  },[confirmArchive]);

  function updateSize(id:number,key:'label'|'quantity'|'minimum',value:string) {
    setUniformSizes(rows=>rows.map(row=>row.key===id?{...row,[key]:value}:row));
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy) return;
    const cleanedName=name.trim();
    const sizes=category==='uniform'?uniformSizes.map(row=>({
      label:row.label.trim(),quantity:Number(row.quantity),minimum:Number(row.minimum),
    })):[];
    if(!confirmArchive) {
      if(!cleanedName) {setError('Enter an item name.');return}
      if(category==='uniform' && (!sizes.length || sizes.some(size=>!size.label) ||
        new Set(sizes.map(size=>size.label.toLowerCase())).size!==sizes.length)) {
        setError('Enter a different label for each uniform size.');
        return;
      }
    }
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          workspaceId,campusId:editor.campus.id,id:editor.id,revision:item?.revision??0,
          ...(confirmArchive?{archive:true}:{category,name:cleanedName,sizes,...(category==='book'?{quantity:Number(bookQuantity),minimum:Number(bookMinimum)}:{})}),
        })});
      onSaved(category,confirmArchive);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The item could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={confirmArchive?'Archive item':item?'Edit '+categoryLabels[item.category].toLowerCase():'Add item'}
    eyebrow="" className="arts-asset-editor uniform-book-editor" wide returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{editor.campus.name}</strong></p>
        {confirmArchive?<p>Archive <strong>{item?.name}</strong> from this campus catalogue?</p>:<>
          {!item && <Field label="Category">
            <select value={category} onChange={event=>setCategory(event.target.value as Category)}>
              <option value="uniform">Uniform</option>
              <option value="book">Book</option>
            </select>
          </Field>}
          <Field label="Item name">
            <input value={name} maxLength={maxStoreItemName} required
              onChange={event=>setName(event.target.value)}/>
          </Field>
          {category==='book' && <><Field label="On hand">
            <input type="number" min={0} max={maxStoreStock} step={1} required value={bookQuantity}
              onChange={event=>setBookQuantity(event.target.value)}/>
          </Field><Field label="Reorder at">
            <input type="number" min={0} max={maxStoreStock} step={1} required value={bookMinimum}
              onChange={event=>setBookMinimum(event.target.value)}/>
          </Field></>}
          {category==='uniform' && <fieldset className="uniform-book-size-editor">
            <legend>Stock by size</legend>
            {uniformSizes.map((row,index)=><fieldset key={row.key} className="uniform-book-size-fields">
              <legend>Size {index+1}</legend>
              <Field label="Size label">
                <input value={row.label} maxLength={maxStoreSizeLabel} required
                  onChange={event=>updateSize(row.key,'label',event.target.value)}/>
              </Field>
              <StockFields row={row} update={(key,value)=>updateSize(row.key,key,value)}/>
              {uniformSizes.length>1 && <button type="button" className="text-button"
                aria-label={'Remove size '+(index+1)} onClick={()=>setUniformSizes(rows=>rows.filter(entry=>entry.key!==row.key))}>
                Remove
              </button>}
            </fieldset>)}
            <button type="button" className="button" disabled={uniformSizes.length>=maxStoreSizes} onClick={()=>{
              const row=draftStock(nextSizeKey.current++);
              setUniformSizes(rows=>[...rows,row]);
            }}>Add size</button>
          </fieldset>}
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        {confirmArchive?<div className="arts-asset-form-actions">
          <button ref={keepItem} type="button" className="button" onClick={()=>{setConfirmArchive(false);setError('')}}>Keep item</button>
          <button type="submit" className="button danger">{busy?'Archiving…':'Archive item'}</button>
        </div>:<div className="arts-asset-form-actions">
          {item && <button type="button" className="text-button danger-text uniform-book-archive"
            onClick={()=>{setConfirmArchive(true);setError('')}}>Archive item</button>}
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':item?'Save changes':'Add item'}</button>
        </div>}
      </fieldset>
    </form>
  </Modal>;
}