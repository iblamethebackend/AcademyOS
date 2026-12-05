'use client';
import {useEffect,useState,type FormEvent} from 'react';
import type {StoresItem} from '@/features/facilities/lib/facilities-stores';
import {Field,Modal,Badge} from '@/shared/ui/primitives';
import {AppLoading} from '@/shared/ui/workspace-data';
import {FacilitiesError} from './facilities';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/facilities/purchases';
type Purchase={id:string;campusId:string;name:string;quantity:number;unit:string;estimatedPaise:number;supplier:string;reason:string;
 status:string;revision:number;orderReference?:string;decisionNote?:string;history:{action:string;at:string;note:string|null}[]};
type Action='request'|'principal_approve'|'principal_decline'|'approve'|'decline'|'order'|'receive';
const labels={request:'Request purchase',principal_approve:'Send to Finance',principal_decline:'Decline purchase',approve:'Approve purchase',decline:'Decline purchase',order:'Record order',receive:'Receive goods'};
const statuses:Record<string,string>={requested:'Awaiting Principal',principal_approved:'Awaiting Finance',
 approved:'Approved',declined:'Declined',ordered:'Ordered',received:'Received'};
const historyLabels:Record<string,string>={request:'Purchase requested',principal_approve:'Principal approved',
 principal_decline:'Principal declined',approve:'Finance approved',decline:'Finance declined',order:'Order recorded',receive:'Goods received'};
type Editor={action:Action;id:string;requestId:string;purchase?:Purchase;item?:StoresItem};
const money=(amount:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount/100);

export function PurchaseRequestButton({workspaceId,item}:{workspaceId:string;item:StoresItem}) {
 const [editor,setEditor]=useState<Editor>();const [saved,setSaved]=useState(false);
 return <><button className="text-button" onClick={()=>{setSaved(false);setEditor({action:'request',id:crypto.randomUUID(),requestId:crypto.randomUUID(),item})}}>Request purchase</button>
 {saved&&<span role="status">Purchase requested.</span>}
 {editor&&<PurchaseEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)} onSaved={()=>{setEditor(undefined);setSaved(true);window.dispatchEvent(new Event('academyos-purchase-requested'))}}/>}</>;
}

export function StorePurchases({workspaceId,view}:{workspaceId:string;view:'facilities'|'principal'|'finance'|'director'}) {
 const [page,setPage]=useState(0);const [editor,setEditor]=useState<Editor>();
 const resource=useAcademicResource<{records:Purchase[];campuses:{id:string;name:string}[];hasMore:boolean}>(endpoint+'?'+new URLSearchParams({workspaceId,view,page:String(page)}),true);
 useEffect(()=>{
   window.addEventListener('academyos-purchase-requested',resource.reload);
   return ()=>window.removeEventListener('academyos-purchase-requested',resource.reload);
 },[resource.reload]);
 const data=resource.data;
 return <section id="store-purchases" className="arts-assets" aria-labelledby="purchases-title"><header className="arts-assets-heading"><div>
 <h2 id="purchases-title">Store purchases</h2><p>{view==='facilities'?'Request purchases from an item in the stock ledger. Record orders and receive approved goods here.':view==='principal'?'Review requests before they go to Finance.':'Review campus purchasing and receiving progress.'}</p></div></header>
 <FacilitiesError error={resource.error} onRetry={resource.reload}/>{resource.loading&&!data&&<AppLoading label="Loading purchases…"/>}
 {!!data?.records.length&&<ul className="arts-assets-list">{data.records.map(purchase=><li key={purchase.id} className="arts-asset-row"><div className="arts-asset-main">
 <h3>{purchase.name}</h3><p>{data.campuses.find(c=>c.id===purchase.campusId)?.name} · {purchase.quantity} {purchase.unit} · Estimated {money(purchase.estimatedPaise)}</p>
 <p>{purchase.supplier} · {purchase.reason}</p>{purchase.orderReference&&<p>Order reference {purchase.orderReference}</p>}{purchase.decisionNote&&<p>{purchase.decisionNote}</p>}
 <details><summary>Purchase history</summary><ul>{purchase.history.map((event,index)=><li key={index}>{historyLabels[event.action]??event.action} · {new Date(event.at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}{event.note&&<> · {event.note}</>}</li>)}</ul></details></div>
 <div className="arts-asset-controls"><Badge>{statuses[purchase.status]??purchase.status}</Badge>
 {(view==='principal'&&purchase.status==='requested'?['principal_approve','principal_decline']:view==='finance'&&purchase.status==='principal_approved'?['approve','decline']:view==='facilities'&&purchase.status==='approved'?['order']:view==='facilities'&&purchase.status==='ordered'?['receive']:[]).map(action=><button key={action} className="button"
 onClick={()=>setEditor({action:action as Action,id:purchase.id,requestId:crypto.randomUUID(),purchase})}>{labels[action as Action]}</button>)}</div></li>)}</ul>}
 {data&&!data.records.length&&<p className="arts-assets-message">{view==='facilities'?'No purchase requests yet. Request one from an item in the stores stock ledger.':view==='principal'?'No purchase requests are waiting for you. Facilities requests appear here for your review first.':view==='finance'?'No purchase requests are waiting for Finance. Requests arrive here after the Principal approves them.':'No purchase requests at your assigned campuses yet.'}</p>}
 <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
 {editor&&<PurchaseEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)} onSaved={()=>{setEditor(undefined);resource.reload();window.dispatchEvent(new Event('academyos-stock-updated'))}}/>}</section>;
}

function PurchaseEditor({workspaceId,editor,onClose,onSaved}:{workspaceId:string;editor:Editor;onClose:()=>void;onSaved:()=>void}) {
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const {action,item,purchase}=editor;
 async function submit(event:FormEvent<HTMLFormElement>) {
 event.preventDefault();if(busy)return;const fields=Object.fromEntries(new FormData(event.currentTarget));setBusy(true);setError('');
 try {await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,workspaceId,
 id:editor.id,requestId:editor.requestId,action,itemId:item?.id,revision:purchase?.revision,
 quantity:Number(fields.quantity),estimatedPaise:Math.round(Number(fields.estimated)*100)})});onSaved();}
 catch(caught){setError(caught instanceof Error?caught.message:'Could not save purchase.')}finally{setBusy(false)}
 }
 return <Modal title={labels[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}><form className="modal-body" onSubmit={submit}>
 <fieldset disabled={busy}><p>{item?.name??purchase?.name}</p>{action==='request'?<>
 <Field label="Quantity"><input name="quantity" type="number" min={1} max={1000000000} step={1} required/></Field>
 <Field label="Estimated total (INR)"><input name="estimated" type="number" min={0} max={1000000000} step="0.01" required/></Field>
 <Field label="Proposed supplier"><input name="supplier" maxLength={120} required/></Field>
 <Field label="Reason"><input name="reason" maxLength={300} required/></Field></>
 :action==='receive'?<p>Confirm receipt of all {purchase?.quantity} {purchase?.unit}. This adds them to the stock ledger today.</p>
 :<Field label={action==='order'?'Order reference':'Decision note'}><input name="note" maxLength={160} required={action!=='approve'&&action!=='principal_approve'}/></Field>}</fieldset>
 {error&&<p className="error" role="alert">{error}</p>}<div className="arts-asset-form-actions"><button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
 <button className="button primary" disabled={busy}>{busy?'Saving…':labels[action]}</button></div></form></Modal>;
}
