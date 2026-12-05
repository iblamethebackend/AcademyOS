'use client';

import {useRef,useState,type FormEvent,type MouseEvent} from 'react';
import type {CustomRequestApproval,CustomRequestApprovalSnapshot} from '@/features/custom-department/lib/custom-department';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './custom-department-request-approvals.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/custom-department/approvals';
const approvalViews={pending:'Pending',history:'Decision history'} as const;
const statusLabel={pending:'Pending',approved:'Approved',declined:'Declined'} as const;
const statusTone={pending:'sand',approved:'sage',declined:'rose'} as const;
type ApprovalView=keyof typeof approvalViews;
type Editor={action:'submit';id:string}|{action:'decide';request:CustomRequestApproval};

export function CustomDepartmentRequestApprovals({workspaceId,campusId,readOnly,onChanged}:{
  workspaceId:string;campusId:string;readOnly:boolean;onChanged?:()=>void;
}){
  const [tab,setTab]=useState<ApprovalView>('pending');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const returnFocus=useRef<HTMLButtonElement|null>(null);
  const params=new URLSearchParams({workspaceId,campus:campusId,tab,page:String(page)});
  const inbox=useAcademicResource<CustomRequestApprovalSnapshot>(endpoint+'?'+params,true);
  const data=inbox.data;
  const dateLabel=dateFormat('en-IN',{
    dateStyle:'medium',timeStyle:'short',timeZone:data?.timezone??'UTC',
  });
  const blocked=readOnly||inbox.loading||!!inbox.error;

  function switchView(next:ApprovalView){
    setTab(next);
    setPage(0);
    setMessage('');
  }

  function open(event:MouseEvent<HTMLButtonElement>,next:Editor){
    returnFocus.current=event.currentTarget;
    setError('');
    setEditor(next);
  }

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!editor||saving||readOnly)return;
    const fields=new FormData(event.currentTarget);
    const action=editor.action;
    const decision=fields.get('decision');
    const comment=String(fields.get('comment')??'').trim();
    const title=String(fields.get('title')??'').trim();
    if(action==='submit'&&!title){
      setError('Enter a request title.');
      return;
    }
    if(action==='decide'&&((decision!=='approved'&&decision!=='declined')||!comment)){
      setError('Choose a decision and enter a comment.');
      return;
    }
    const body=editor.action==='submit'
      ? {action,id:editor.id,title,details:String(fields.get('details')??'').trim()}
      : {action,id:editor.request.id,decision,comment};
    setSaving(true);
    setError('');
    setMessage('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        signal:AbortSignal.timeout(15_000),body:JSON.stringify({workspaceId,campusId,...body})});
      setEditor(undefined);
      setTab(action==='submit'?'pending':'history');
      setPage(0);
      setMessage(action==='submit'?'Request submitted.':decision==='approved'?'Request approved.':'Request declined.');
      inbox.reload();
      onChanged?.();
    }catch(caught){
      const fallback=action==='submit'?'Could not submit the request. Try again.':'Could not save the decision. Try again.';
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:fallback);
    }finally{
      setSaving(false);
    }
  }

  return <div className="custom-approvals" aria-busy={inbox.loading}>
    <div className="custom-approvals-controls">
      <nav className="custom-approvals-view-tabs" aria-label="Request approval views">
        {(Object.keys(approvalViews) as ApprovalView[]).map(view=><button key={view} type="button" className="button"
          aria-pressed={tab===view} onClick={()=>switchView(view)}>
          {approvalViews[view]}{data?' ('+(view==='pending'?data.pendingCount:data.historyCount)+')':''}
        </button>)}
      </nav>
      <button type="button" className="button primary" disabled={blocked||!data?.canSubmit}
        onClick={event=>open(event,{action:'submit',id:crypto.randomUUID()})}>Submit request</button>
    </div>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {inbox.loading&&!data&&<p className="arts-assets-message" role="status">Loading requests…</p>}
    {inbox.error&&<p className="error" role="alert">{inbox.error} <button type="button" className="text-button"
      onClick={inbox.reload}>Retry</button></p>}
    {data&&!data.canSubmit&&<p className="arts-assets-message">
      Another eligible approver must be assigned at this campus before you can submit a request.
    </p>}
    {data&&<>
      {data.rows.length>0?<ul className="custom-approval-list">
        {data.rows.map(request=><li key={request.id}>
          <div className="custom-approval-heading">
            <div>
              <h3>{request.title}</h3>
              <p className="custom-approval-meta">
                <span>Requested by {request.requestedBy}</span>
                <time dateTime={request.submittedAt}>{dateLabel.format(new Date(request.submittedAt))}</time>
              </p>
            </div>
            {data.canReview&&request.canDecide?<button type="button" className="button" disabled={blocked}
              onClick={event=>open(event,{action:'decide',request})}
              aria-label={'Review '+request.title}>Review request</button>:<div>
              <Badge tone={statusTone[request.status]}>{statusLabel[request.status]}</Badge>
            </div>}
          </div>
          {request.details&&<p className="custom-approval-description">{request.details}</p>}
          {request.decidedAt&&<p className="custom-approval-meta">
            {request.decisionBy&&<span>Decision by {request.decisionBy}</span>}
            <time dateTime={request.decidedAt}>{dateLabel.format(new Date(request.decidedAt))}</time>
          </p>}
          {request.comment&&<p className="custom-approval-comment">{request.comment}</p>}
        </li>)}
      </ul>:<p className="arts-assets-message">{page>0?'No requests on this page.':
        tab==='pending'?'No pending requests at this campus.':'No decisions recorded at this campus.'}</p>}
      {(page>0||data.hasMore)&&<nav className="custom-approval-pagination" aria-label="Request approval pages">
        <button type="button" className="button" disabled={inbox.loading||page===0} onClick={()=>setPage(value=>value-1)}>
          Previous
        </button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={inbox.loading||!data.hasMore} onClick={()=>setPage(value=>value+1)}>
          Next
        </button>
      </nav>}
    </>}
    {editor&&<Modal title={editor.action==='submit'?'Submit request':'Review request'} eyebrow=""
      className="arts-asset-editor custom-approval-editor" returnFocus={returnFocus} closeOnBackdrop={!saving}
      onClose={()=>{if(!saving)setEditor(undefined)}}>
      <form className="modal-body" onSubmit={save}>
        <fieldset disabled={saving}>
          {editor.action==='submit'?<>
            <Field label="Request title"><input name="title" required maxLength={120}/></Field>
            <Field label="Details (optional)"><textarea name="details" rows={4} maxLength={1200}/></Field>
          </>:<>
            <p><strong>{editor.request.title}</strong></p>
            {editor.request.details&&<p className="custom-approval-description">{editor.request.details}</p>}
            <Field label="Decision"><select name="decision" defaultValue="" required>
              <option value="" disabled>Choose a decision</option>
              <option value="approved">Approve</option>
              <option value="declined">Decline</option>
            </select></Field>
            <Field label="Comment"><textarea name="comment" rows={4} maxLength={600} required/></Field>
          </>}
          {error&&<p className="error" role="alert">{error}</p>}
          <div className="arts-asset-form-actions">
            <button type="button" className="button" onClick={()=>setEditor(undefined)}>Cancel</button>
            <button type="submit" className="button primary" disabled={readOnly}>
              {saving?'Saving…':editor.action==='submit'?'Submit request':'Save decision'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>}
  </div>;
}
