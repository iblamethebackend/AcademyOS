'use client';

import { AppError, AppLoading, AppSection, AppToast } from '@/shared/ui/workspace-data';
import {useRef,useState,type FormEvent} from 'react';
import type {FamilyNoticeApprovalPage,FamilyNoticeApprovalRequest,FamilyNoticeApprovalView} from '@/features/communications/lib/family-notice-approvals';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/family-portal/components/family-portal.css';
import '@/features/communications/styles/approvals.css';
import { dateFormat } from '@/shared/lib/dates';

const endpoint='/api/staff/family-notices/approvals';
const statusLabels={pending:'Pending review',published:'Published',declined:'Declined'} as const;
const successLabels={submit:'Notice submitted for review.',approve:'Notice approved and published.',decline:'Notice declined.'} as const;

type Decision='approve'|'decline';
type Action=Decision|'submit';

export function FamilyNoticeApprovalPanel({workspaceId,view}:{workspaceId:string;view:FamilyNoticeApprovalView}){
  const [tab,setTab]=useState<'pending'|'history'>('pending');
  const [page,setPage]=useState(0);
  const [draft,setDraft]=useState('');
  const [decision,setDecision]=useState<{action:Decision;request:FamilyNoticeApprovalRequest}>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const reviewTrigger=useRef<HTMLButtonElement>(null);
  const resource=useAcademicResource<FamilyNoticeApprovalPage>(
    endpoint+'?'+new URLSearchParams({workspaceId,view,tab,page:String(page)}),true,
  );
  const data=resource.data;
  const date=dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:data?.timezone});
  const office=view==='office';
  const decisionLabel=decision?.action==='decline'?'Decline notice':'Approve and publish';

  function changeTab(value:'pending'|'history'){
    setTab(value);setPage(0);setError('');setMessage('');
  }

  async function save(event:FormEvent<HTMLFormElement>,id:string,action:Action){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    setBusy(true);setError('');setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        signal:AbortSignal.timeout(15_000),body:JSON.stringify({
          workspaceId,view,id,action,title:values.get('title'),body:values.get('body'),note:values.get('note'),
        }),
      });
      setDraft('');setDecision(undefined);setMessage(successLabels[action]);
      setPage(0);resource.reload();
    } catch (caught) {
      setError(caught instanceof Error && caught.name!=='TimeoutError'?caught.message:'The notice could not be saved. Try again.');
    } finally {setBusy(false)}
  }

  function review(button:HTMLButtonElement,request:FamilyNoticeApprovalRequest,action:Decision){
    reviewTrigger.current=button;
    setError('');
    setDecision({request,action});
  }

  return <AppSection className="approvals-panel family-admin" id="announcement-approvals"
    title={office?'Announcement requests':'Announcement approvals'}
    description={office?'Whole-school notices you have sent for review.':'Whole-school notices waiting for your decision.'}
    actions={office&&data&&!draft&&<button className="button primary" type="button" onClick={()=>{
      setDraft(crypto.randomUUID());setError('');setMessage('');
    }}>New whole-school notice</button>}>
    {draft&&<form className="family-admin-form" onSubmit={event=>void save(event,draft,'submit')}>
      <fieldset disabled={busy}>
        <p>All linked parents and students will see this notice after approval.</p>
        <Field label="Notice title"><input name="title" required minLength={3} maxLength={120}/></Field>
        <Field label="Notice message"><textarea name="body" required rows={4} maxLength={2000}/></Field>
      </fieldset>
      <div className="family-admin-actions">
        <button className="button" type="button" disabled={busy} onClick={()=>{setDraft('');setError('')}}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Submitting…':'Submit for review'}</button>
      </div>
    </form>}
    <AppToast message={message||undefined}/>
    {!decision&&error&&<p role="alert" className="error">{error}</p>}
    {resource.error&&<AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.loading&&!data&&<AppLoading label="Loading announcement approvals…"/>}
    {data&&(office||data.canReview?<>
      <nav className="approvals-tabs" aria-label="Announcement approval views">
        <button className="button" type="button" aria-pressed={tab==='pending'} onClick={()=>changeTab('pending')}>Pending</button>
        <button className="button" type="button" aria-pressed={tab==='history'} onClick={()=>changeTab('history')}>History</button>
      </nav>
      {data.requests.length>0?<ul className="approval-items">{data.requests.map(request=><li key={request.id}>
        <div className="approval-row">
          <div>
            <h3>{request.title}</h3>
            <small>Submitted by {request.submitterName} · <time dateTime={request.submittedAt}>{date.format(new Date(request.submittedAt))}</time></small>
          </div>
          <Badge tone="neutral">{statusLabels[request.status]}</Badge>
        </div>
        {request.decidedAt&&<p>{request.reviewerName} · {request.reviewerRole} ·{' '}
          <time dateTime={request.decidedAt}>{date.format(new Date(request.decidedAt))}</time></p>}
        {request.decisionNote&&<p className="approval-note">{request.decisionNote}</p>}
        {request.canDecide?<div className="approval-actions">
          <button className="button primary" type="button" aria-haspopup="dialog" disabled={resource.loading}
            onClick={event=>review(event.currentTarget,request,'approve')}>Review and approve</button>
          <button className="button" type="button" aria-haspopup="dialog" disabled={resource.loading}
            onClick={event=>review(event.currentTarget,request,'decline')}>Decline</button>
        </div>:tab==='pending'&&!office&&<p>Another approver must review your notice.</p>}
      </li>)}</ul>:<p>{tab==='pending'?'No whole-school notices are waiting for review.':'No decisions recorded yet.'}</p>}
      {(page>0||data.hasMore)&&<nav className="approval-actions" aria-label="Announcement approval pages">
        <button className="button" type="button" disabled={resource.loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={resource.loading||!data.hasMore||page>=10000} onClick={()=>setPage(value=>value+1)}>Next</button>
      </nav>}
    </>:<p>Whole-school notices require a Director or a Principal assigned to every campus.</p>)}
    {decision&&<Modal title={decisionLabel} eyebrow="" className="family-notice-review-dialog" returnFocus={reviewTrigger}
      closeOnBackdrop={!busy} onClose={()=>{if(!busy)setDecision(undefined)}}>
      <form className="modal-body approval-form" onSubmit={event=>void save(event,decision.request.id,decision.action)}>
        <fieldset disabled={busy}>
          <div><h3>{decision.request.title}</h3><p className="muted">Whole school · {decision.request.submitterName}</p></div>
          <p className="family-notice-review-message">{decision.request.body}</p>
          {decision.action==='decline'?<Field label="Reason for declining">
            <textarea name="note" required rows={3} minLength={5} maxLength={300}/>
          </Field>:<p>Approving publishes this notice to all linked parents and students.</p>}
        </fieldset>
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={busy} onClick={()=>setDecision(undefined)}>Cancel</button>
          <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':decisionLabel}</button>
        </div>
      </form>
    </Modal>}
  </AppSection>;
}
