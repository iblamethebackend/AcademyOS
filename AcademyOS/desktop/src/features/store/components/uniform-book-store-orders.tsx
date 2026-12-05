'use client';

import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  maxStoreOrderItems,maxStoreOrderQuantity,maxStoreOrderReference,
  type UniformBookStoreOrder,type UniformBookStoreOrderChoice,type UniformBookStoreOrderInput,
  type UniformBookStoreOrderQueue,type UniformBookStoreOrderView,
} from '@/features/store/lib/uniform-book-store-orders';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './uniform-book-store-orders.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/uniform-book-store/orders';
const views=[['pending','Pending'],['fulfilled','Fulfilled']] as const;
const categoryLabels={uniform:'Uniform',book:'Book'} as const;

type Campus={id:string;name:string};
type OrderDraft={key:number;item:UniformBookStoreOrderChoice;size:string;quantity:string};
type FocusTarget=RefObject<HTMLButtonElement|null>;

function OrderItems({order}:{order:UniformBookStoreOrder}) {
  return <ul className="uniform-order-items" aria-label="Order items">
    {order.items.map(item=><li key={item.itemId+':'+(item.size??'')}>
      <span>{item.quantity} ×</span> {item.name}{item.size && <small> · Size {item.size}</small>}
      {item.quantity>remainingQuantity(order,item) && <small> · {item.quantity-remainingQuantity(order,item)} returned</small>}
    </li>)}
  </ul>;
}

export function UniformBookStoreOrders({workspaceId,campus,onFulfilled}:{workspaceId:string;campus:Campus;onFulfilled:()=>void}) {
  const [view,setView]=useState<UniformBookStoreOrderView>('pending');
  const [page,setPage]=useState(0);
  const [draftId,setDraftId]=useState<string>();
  const [fulfillment,setFulfillment]=useState<UniformBookStoreOrder>();
  const [notice,setNotice]=useState('');
  const [returnOrder,setReturnOrder]=useState<UniformBookStoreOrder>();
  const returnButton=useRef<HTMLButtonElement|null>(null);
  const recordButton=useRef<HTMLButtonElement|null>(null);
  const fulfillmentButton=useRef<HTMLButtonElement|null>(null);
  const pendingButton=useRef<HTMLButtonElement|null>(null);
  const params=new URLSearchParams({workspaceId,campus:campus.id,view,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<UniformBookStoreOrderQueue>(endpoint+'?'+params,true);
  const formatter=data && dateFormat('en-IN',{
    dateStyle:'medium',timeStyle:'short',timeZone:data.timezone,
  });

  function changeView(next:UniformBookStoreOrderView) {
    setView(next);
    setPage(0);
    setNotice('');
  }

  function changePage(next:number) {
    setPage(next);
    setNotice('');
  }

  const pendingCount=data?.pendingCount;
  return <section id="uniform-book-store-orders" className="arts-assets uniform-book-orders" aria-labelledby="uniform-book-store-orders-title">
    <header className="arts-assets-heading">
      <div>
        <h2 id="uniform-book-store-orders-title">Store orders</h2>
        <p>{campus.name}{pendingCount!==undefined && ' · '+pendingCount+' pending '+(pendingCount===1?'order':'orders')}</p>
      </div>
      <button ref={recordButton} type="button" className="button primary" disabled={!data || loading || Boolean(error)}
        onClick={()=>{setNotice('');setDraftId(crypto.randomUUID())}}>Record order</button>
    </header>
    <div className="dept-tab-row"><div className="arts-assets-tabs uniform-order-views" role="group" aria-label="Order status">
      {views.map(([value,label])=><button key={value} ref={value==='pending'?pendingButton:undefined} type="button" className="button"
        aria-pressed={view===value} onClick={()=>changeView(value)}>{label}</button>)}
    </div>
      {data && <button type="button" className="text-button uniform-order-refresh" disabled={loading}
        onClick={()=>{setNotice('');reload()}}>Refresh orders</button>}
    </div>
    {notice && <p className="arts-assets-message" role="status">{notice}</p>}
    {error && <p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {loading && !data && <p className="arts-assets-message" role="status">Loading orders…</p>}
    {data && !data.orders.length && <p className="arts-assets-message">
      {page>0?'No orders on this page.':view==='pending'?'No pending orders at this campus.':'No fulfilled orders at this campus.'}
    </p>}
    {data && formatter && data.orders.length>0 && <ul className="arts-assets-list uniform-order-list" aria-busy={loading}>
      {data.orders.map(order=>{
        const fulfilled=order.status==='fulfilled';
        const timestamp=fulfilled?order.updatedAt:order.createdAt;
        return <li key={order.id} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{order.reference}</h3>
            <small>{fulfilled?'Fulfilled ':'Recorded '}<time dateTime={timestamp}>{formatter.format(new Date(timestamp))}</time></small>
            <OrderItems order={order}/>
          </div>
          <Badge tone={fulfilled?'sage':'sand'}>{fulfilled?'Fulfilled':'Pending'}</Badge>
          {fulfilled && <button type="button" className="button"
            disabled={loading || !order.items.some(item=>remainingQuantity(order,item)>0)}
            aria-label={'Record return for '+order.reference} onClick={event=>{
              returnButton.current=event.currentTarget;
              setNotice('');
              setReturnOrder(order);
            }}>Record return</button>}
          {!fulfilled && <button type="button" className="button" disabled={loading}
            aria-label={'Mark '+order.reference+' fulfilled'} onClick={event=>{
              fulfillmentButton.current=event.currentTarget;
              setNotice('');
              setFulfillment(order);
            }}>Mark fulfilled</button>}
        </li>;
      })}
    </ul>}
    {(page>0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="Order pages">
      <button type="button" className="button" disabled={loading || page===0} onClick={()=>changePage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={loading || !data?.hasMore} onClick={()=>changePage(page+1)}>Next</button>
    </nav>}
    {draftId && <RecordOrder workspaceId={workspaceId} campus={campus} orderId={draftId} returnFocus={recordButton}
      onClose={()=>setDraftId(undefined)} onSaved={()=>{
        setDraftId(undefined);
        changeView('pending');
        setNotice('Order recorded.');
        requestAnimationFrame(()=>pendingButton.current?.focus({preventScroll:true}));
        reload();
      }}/>}
    {returnOrder && <ReturnOrder workspaceId={workspaceId} campus={campus} order={returnOrder} returnFocus={returnButton}
      onClose={()=>{setReturnOrder(undefined);reload()}} onSaved={()=>{
        setReturnOrder(undefined);
        setNotice('Return recorded and stock restored.');
        reload();
        onFulfilled();
      }}/>}
    {fulfillment && <FulfillOrder workspaceId={workspaceId} campus={campus} order={fulfillment} returnFocus={fulfillmentButton}
      onClose={()=>{setFulfillment(undefined);reload()}} onSaved={()=>{
        setFulfillment(undefined);
        if(page>0 && data?.orders.length===1) changePage(page-1);
        setNotice('Order fulfilled and stock updated.');
        onFulfilled();
        reload();
        requestAnimationFrame(()=>pendingButton.current?.focus({preventScroll:true}));
      }}/>}
  </section>;
}

function CataloguePicker({workspaceId,campus,focusOnOpen,onSelect}:{
  workspaceId:string;campus:Campus;focusOnOpen:boolean;onSelect:(item:UniformBookStoreOrderChoice)=>void;
}) {
  const [query,setQuery]=useState('');
  const [term,setTerm]=useState('');

  useEffect(()=>{
    const timer=window.setTimeout(()=>setTerm(query.trim()),200);
    return ()=>window.clearTimeout(timer);
  },[query]);

  const params=new URLSearchParams({workspaceId,campus:campus.id,q:term});
  const {data,error,loading,reload}=useAcademicResource<{items:UniformBookStoreOrderChoice[]}>(endpoint+'/catalogue?'+params);
  const searching=loading || term!==query.trim();
  return <div className="uniform-order-picker">
    <Field label="Search campus catalogue">
      <input autoFocus={focusOnOpen} type="search" maxLength={100} value={query}
        onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{
          if(event.key==='Enter') {event.preventDefault();setTerm(query.trim())}
        }}/>
    </Field>
    {searching && <p className="muted" role="status">Loading catalogue…</p>}
    {!searching && error && <p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {!searching && data && !data.items.length && <p className="muted" role="status">
      {term?'No catalogue items match your search.':'No active catalogue items at this campus.'}
    </p>}
    {!searching && !!data?.items.length && <ul className="uniform-order-choices" aria-label="Catalogue results">
      {data.items.map(item=><li key={item.id}>
        <button type="button" className="button" aria-label={'Add '+item.name+' ('+categoryLabels[item.category]+')'}
          onClick={()=>onSelect(item)}>
          <span>{item.name}</span><small>{categoryLabels[item.category]}</small>
        </button>
      </li>)}
    </ul>}
  </div>;
}

function RecordOrder({workspaceId,campus,orderId,returnFocus,onClose,onSaved}:{
  workspaceId:string;campus:Campus;orderId:string;returnFocus:FocusTarget;onClose:()=>void;onSaved:()=>void;
}) {
  const [lines,setLines]=useState<OrderDraft[]>([]);
  const [adding,setAdding]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const nextLine=useRef(0);

  function addItem(item:UniformBookStoreOrderChoice) {
    const key=nextLine.current++;
    setLines(previous=>[...previous,{key,item,size:'',quantity:'1'}]);
    setAdding(false);
    setError('');
  }

  function updateLine(key:number,field:'size'|'quantity',value:string) {
    setLines(previous=>previous.map(line=>line.key===key?{...line,[field]:value}:line));
    setError('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy || !lines.length) return;
    const reference=String(new FormData(event.currentTarget).get('reference')??'').trim();
    const items:UniformBookStoreOrderInput[]=lines.map(({item,size,quantity})=>({
      itemId:item.id,size:item.category==='uniform'?size:null,quantity:Number(quantity),
    }));
    if(!reference) {setError('Enter an order reference.');return}
    if(lines.some(line=>line.item.category==='uniform' && !line.item.sizes.some(size=>size.label===line.size))) {
      setError('Choose a size for each uniform.');
      return;
    }
    if(new Set(items.map(item=>item.itemId+':'+(item.size?.toLowerCase()??''))).size!==items.length) {
      setError('Enter the total quantity on one line for each item and size.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId:campus.id,id:orderId,reference,items}),
      });
      onSaved();
    } catch(caught) {setError(caught instanceof Error?caught.message:'The order could not be recorded.')}
    finally {setBusy(false)}
  }

  return <Modal title="Record order" eyebrow="" className="arts-asset-editor uniform-order-editor"
    wide returnFocus={returnFocus} closeOnBackdrop={!busy} onClose={()=>{if(!busy) onClose()}}>
    <form className="modal-body" onSubmit={save} data-ph-no-capture autoComplete="off">
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{campus.name}</strong></p>
        <Field label="Order reference"><input name="reference" maxLength={maxStoreOrderReference} required placeholder="e.g. Counter slip 12"/></Field>
        <fieldset className="uniform-order-lines">
          <legend>Order items</legend>
          {lines.map((line,index)=><fieldset key={line.key} className="uniform-order-line">
            <legend>Item {index+1}</legend>
            <strong>{line.item.name}</strong>
            <div className="uniform-order-line-fields">
              {line.item.category==='uniform' && <Field label="Size">
                <select required autoFocus value={line.size} onChange={event=>updateLine(line.key,'size',event.target.value)}>
                  <option value="">Choose size</option>
                  {line.item.sizes.map(size=><option key={size.label} value={size.label}>{size.label}</option>)}
                </select>
              </Field>}
              <Field label="Quantity">
                <input type="number" required min={1} max={maxStoreOrderQuantity} step={1} value={line.quantity}
                  autoFocus={line.item.category==='book'} onChange={event=>updateLine(line.key,'quantity',event.target.value)}/>
              </Field>
              <button type="button" className="text-button" aria-label={'Remove item '+(index+1)} onClick={()=>{
                setLines(previous=>previous.filter(item=>item.key!==line.key));
                setError('');
              }}>Remove</button>
            </div>
          </fieldset>)}
          {(adding || !lines.length) && lines.length<maxStoreOrderItems?
            <CataloguePicker workspaceId={workspaceId} campus={campus} focusOnOpen={lines.length>0} onSelect={addItem}/>:
            <button type="button" className="button" disabled={lines.length>=maxStoreOrderItems}
              onClick={()=>setAdding(true)}>Add another item</button>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={!lines.length}>{busy?'Recording…':'Record order'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

function FulfillOrder({workspaceId,campus,order,returnFocus,onClose,onSaved}:{
  workspaceId:string;campus:Campus;order:UniformBookStoreOrder;returnFocus:FocusTarget;onClose:()=>void;onSaved:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy) return;
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId:campus.id,id:order.id,revision:order.revision}),
      });
      onSaved();
    } catch(caught) {setError(caught instanceof Error?caught.message:'The order could not be marked fulfilled.')}
    finally {setBusy(false)}
  }

  return <Modal title="Mark order fulfilled" eyebrow="" className="arts-asset-editor uniform-order-editor"
    returnFocus={returnFocus} closeOnBackdrop={!busy} onClose={()=>{if(!busy) onClose()}}>
    <form className="modal-body" onSubmit={save} data-ph-no-capture>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{order.reference}</strong> · {campus.name}</p>
        <OrderItems order={order}/>
        <p className="muted">Confirm all items have been handed over. Their quantities will be deducted from campus stock.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':'Confirm fulfillment'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

function remainingQuantity(order:UniformBookStoreOrder,item:UniformBookStoreOrder['items'][number]) {
  const returned=(order.returnedItems??[]).find(entry=>entry.itemId.toLowerCase()===item.itemId.toLowerCase()
    && (entry.size?.toLowerCase()??null)===(item.size?.toLowerCase()??null));
  return Math.max(0,item.quantity-(returned?.quantity??0));
}

function ReturnOrder({workspaceId,campus,order,returnFocus,onClose,onSaved}:{
  workspaceId:string;campus:Campus;order:UniformBookStoreOrder;returnFocus:FocusTarget;
  onClose:()=>void;onSaved:()=>void;
}) {
  const [id]=useState(()=>crypto.randomUUID());
  const [quantities,setQuantities]=useState(()=>order.items.map(()=>0));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy) return;
    const items=order.items.flatMap((item,index)=>quantities[index]>0?[{
      itemId:item.itemId,size:item.size,quantity:quantities[index],
    }]:[]);
    if(!items.length) {setError('Enter at least one returned quantity.');return}
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint+'/returns',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId:campus.id,orderId:order.id,revision:order.revision,id,items})});
      onSaved();
    } catch(caught) {setError(caught instanceof Error?caught.message:'The return could not be recorded.')}
    finally {setBusy(false)}
  }
  return <Modal title="Record return" eyebrow="" className="arts-asset-editor uniform-order-editor"
    returnFocus={returnFocus} closeOnBackdrop={!busy} onClose={()=>{if(!busy) onClose()}}>
    <form className="modal-body" onSubmit={save} data-ph-no-capture>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{order.reference}</strong> · {campus.name}</p>
        <p className="muted">Enter the items received back. Their quantities will be restored to campus stock.</p>
        {order.items.map((item,index)=>{
          const remaining=remainingQuantity(order,item);
          return <Field key={item.itemId+':'+item.size}
            label={item.name+(item.size?' · Size '+item.size:'')+' · '+remaining+' returnable'}>
            <input type="number" min={0} max={remaining} step={1} required disabled={remaining===0}
              value={quantities[index]} onChange={event=>setQuantities(previous=>
                previous.map((value,position)=>position===index?Number(event.target.value):value))}/>
          </Field>;
        })}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={!quantities.some(quantity=>quantity>0)}>
            {busy?'Recording…':'Confirm return'}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
