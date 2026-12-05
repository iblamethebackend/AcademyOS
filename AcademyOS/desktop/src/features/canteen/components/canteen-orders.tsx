'use client';

import {useId,useRef,useState,type FormEvent,type RefObject} from 'react';
import type {CanteenCampus} from '@/features/canteen/lib/canteen';
import {canteenOrderStatuses,maxCanteenOrderLines,maxCanteenOrderQuantity,
  type CanteenOrder,type CanteenOrderQueue,type CanteenOrderReview,type CanteenOrderSave,
  type CanteenOrderStatus,type CanteenOrderStudent,type CanteenOrderView} from '@/features/canteen/lib/canteen-orders';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {CanteenAllergenReview,CanteenOrderStudentPicker} from './canteen-order-allergens';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/canteen/orders';
const statuses=Object.entries(canteenOrderStatuses) as [CanteenOrderStatus,string][];
const statusTone: Record<CanteenOrderStatus,string> = {
  pending:'sand',preparing:'neutral',ready:'sage',completed:'sage',cancelled:'neutral',
};

type Editor={id:string;order?:CanteenOrder};

export function CanteenOrders({workspaceId,campus,suggestions}:{
  workspaceId:string;campus:CanteenCampus;suggestions:string[];
}) {
  const [view,setView]=useState<CanteenOrderView>('open');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const returnFocus=useRef<HTMLButtonElement|null>(null);
  const params=new URLSearchParams({workspaceId,campus:campus.id,view,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<CanteenOrderQueue>(endpoint+'?'+params,true);
  const formatter=data && dateFormat('en-IN',{
    dateStyle:'medium',timeStyle:'short',timeZone:data.timezone,
  });

  function changeView(next:CanteenOrderView) {
    setView(next);
    setPage(0);
    setNotice('');
  }

  function openEditor(button:HTMLButtonElement,order?:CanteenOrder) {
    returnFocus.current=button;
    setNotice('');
    setEditor({id:order?.id??crypto.randomUUID(),order});
  }

  const openCount=data?.openCount;
  return <section id="canteen-orders" className="arts-assets" aria-labelledby="canteen-orders-title">
    <header className="arts-assets-heading">
      <div>
        <h2 id="canteen-orders-title">Orders</h2>
        <p>{campus.name}{openCount!==undefined && ' · '+openCount+' open '+(openCount===1?'order':'orders')}</p>
      </div>
      <button type="button" className="button primary" disabled={!data || loading || Boolean(error)}
        onClick={event=>openEditor(event.currentTarget)}>Record order</button>
    </header>
    <div className="dept-tab-row"><div className="arts-assets-tabs canteen-order-views" role="group" aria-label="Order views">
      <button type="button" className="button" aria-pressed={view==='open'} onClick={()=>changeView('open')}>Open orders</button>
      <button type="button" className="button" aria-pressed={view==='closed'} onClick={()=>changeView('closed')}>Order history</button>
    </div>
      {data && <button type="button" className="text-button canteen-order-refresh" disabled={loading}
        onClick={()=>{setNotice('');reload()}}>Refresh orders</button>}
    </div>
    <AppToast message={notice||undefined}/>
    {error && <AppError message={error} onRetry={reload}/>}
    {loading && !data && <AppLoading label="Loading orders…" variant="skeleton"/>}
    {data && !data.orders.length && <p className="arts-assets-message">
      {page>0?'No orders on this page.':view==='open'?'No open orders at this campus.':'No completed or cancelled orders yet.'}
    </p>}
    {data && formatter && data.orders.length>0 && <ul className="arts-assets-list canteen-order-list" aria-busy={loading}>
      {data.orders.map(order=>{
        const timestamp=view==='open'?order.createdAt:order.updatedAt;
        return <li key={order.id} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{order.reference}</h3>
            <small>{view==='open'?'Recorded ':'Closed '}<time dateTime={timestamp}>{formatter.format(new Date(timestamp))}</time></small>
            <ul className="canteen-order-items" aria-label="Items">
              {order.items.map((item,index)=><li key={index}><span>{item.quantity} ×</span> {item.name}</li>)}
            </ul>
          </div>
          <Badge tone={statusTone[order.status]}>{canteenOrderStatuses[order.status]}</Badge>
          {view==='open' && <button type="button" className="button" disabled={loading}
            aria-label={'Update status for '+order.reference}
            onClick={event=>openEditor(event.currentTarget,order)}>Update status</button>}
        </li>;
      })}
    </ul>}
    {(page>0 || data?.hasMore) && <nav className="arts-assets-pagination" aria-label="Order pages">
      <button type="button" className="button" disabled={loading || page===0}
        onClick={()=>setPage(value=>value-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={loading || !data?.hasMore}
        onClick={()=>setPage(value=>value+1)}>Next</button>
    </nav>}
    {editor && <OrderEditor workspaceId={workspaceId} campus={campus} suggestions={suggestions}
      editor={editor} returnFocus={returnFocus} onClose={()=>{setEditor(undefined);reload()}}
      onSaved={message=>{
        setEditor(undefined);
        setNotice(message);
        if (!editor.order) {setView('open');setPage(0)}
        reload();
      }}/>}
  </section>;
}

function OrderEditor({workspaceId,campus,suggestions,editor,returnFocus,onClose,onSaved}:{
  workspaceId:string;campus:CanteenCampus;suggestions:string[];editor:Editor;
  returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;onSaved:(message:string)=>void;
}) {
  const {order}=editor;
  const [lines,setLines]=useState([0]);
  const nextLine=useRef(1);
  const [status,setStatus]=useState('');
  const [linkStudent,setLinkStudent]=useState(false);
  const [student,setStudent]=useState<CanteenOrderStudent|null>(null);
  const [review,setReview]=useState<CanteenOrderReview>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const suggestionsId=useId();

  function addLine() {
    setReview(undefined);
    const line=nextLine.current++;
    setLines(previous=>[...previous,line]);
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (order && !status) || (linkStudent && !student)) return;
    const fields=new FormData(event.currentTarget);
    const values=order?{revision:order.revision,status}:{
      reference:fields.get('reference'),studentId:student?.id??null,
      items:lines.map(line=>({name:fields.get('item-'+line),quantity:Number(fields.get('quantity-'+line))})),
    };
    setBusy(true);
    setError('');
    try {
      const result=await academicRequest<CanteenOrderSave>(endpoint,{
        method:order?'PATCH':'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId:campus.id,id:editor.id,reviewId:review?.id??null,...values}),
      });
      if (result.saved) onSaved(order?'Order status updated.':'Order recorded.');
      else setReview(result.review);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The order could not be saved.');
    } finally {setBusy(false)}
  }

  const statusLabel=status==='completed'?'Complete order':status==='cancelled'?'Cancel order':'Save status';
  const saveLabel=review?(order?'Confirm status update':'Record reviewed order'):
    order?statusLabel:student?'Check allergens':'Record order';
  return <Modal title={order?'Update order status':'Record order'} eyebrow="" className="arts-asset-editor canteen-editor canteen-order-editor"
    returnFocus={returnFocus} closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save} onChange={()=>setReview(undefined)} data-ph-no-capture autoComplete="off">
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{campus.name}</strong>{order && ' · '+order.reference}</p>
        {order ? <>
          <p className="canteen-order-current">Current status <Badge tone={statusTone[order.status]}>{canteenOrderStatuses[order.status]}</Badge></p>
          <Field label="New status">
            <select required value={status} onChange={event=>setStatus(event.target.value)}>
              <option value="">Choose status</option>
              {statuses.filter(([value])=>value!==order.status).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          {(status==='completed'||status==='cancelled') && <p className="muted canteen-order-current">
            This closes the order and moves it to order history.
          </p>}
        </> : <>
          <Field label="Order reference"><input name="reference" maxLength={100} required placeholder="e.g. Counter slip 12"/></Field>
          <div className="canteen-order-student-link">
            {linkStudent && <CanteenOrderStudentPicker workspaceId={workspaceId} campusId={campus.id}
              selected={student} onSelect={next=>{setStudent(next);setReview(undefined)}}/>}
            <button type="button" className="text-button" onClick={()=>{
              setLinkStudent(!linkStudent);setStudent(null);setReview(undefined);
            }}>{linkStudent?'Remove student link':'Link student for allergy check'}</button>
          </div>
          <fieldset className="canteen-order-lines">
            <legend>Items</legend>
            <datalist id={suggestionsId}>{suggestions.map(name=><option key={name} value={name}/>)}</datalist>
            {lines.map((line,index)=><div className="canteen-order-line" key={line}>
              <Field label={'Item '+(index+1)}><input name={'item-'+line} maxLength={100} required list={suggestionsId}/></Field>
              <Field label={'Quantity '+(index+1)}><input name={'quantity-'+line} type="number" min={1}
                max={maxCanteenOrderQuantity} step={1} defaultValue={1} required/></Field>
              {lines.length>1 && <button type="button" className="text-button" aria-label={'Remove item '+(index+1)}
                onClick={()=>{setReview(undefined);setLines(previous=>previous.filter(id=>id!==line))}}>Remove</button>}
            </div>)}
            <button type="button" className="button" disabled={lines.length>=maxCanteenOrderLines}
              onClick={addLine}>Add item</button>
          </fieldset>
        </>}
        {review && <CanteenAllergenReview review={review}/>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>{status==='cancelled'?'Back':'Cancel'}</button>
          <button type="submit" className="button primary" disabled={Boolean((order && !status) || (linkStudent && !student))}>{busy?'Saving…':saveLabel}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
