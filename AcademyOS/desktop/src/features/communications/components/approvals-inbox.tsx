'use client';

import {useState,type FormEvent} from 'react';
import {approvalActionLabels,approvalHistoryLabels,approvalReasonRequired,approvalTabs,
  type ApprovalAction,type ApprovalItem,type ApprovalQueue,type ApprovalTab,type ApprovalView} from '@/features/communications/lib/approvals';
import {StaffPreview} from '@/features/exams/components/report-cards';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {SiblingPriorityBadge} from '@/features/admissions/components/sibling-priority-badge';
import '@/features/communications/styles/approvals.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint = '/api/staff/approvals';
const savedMessages:Record<ApprovalAction,string> = {
  approve:'Certificate approved.',decline:'Certificate declined.',publish:'Report cards published.',
  return:'Report cards returned for changes.',withdraw:'Report cards withdrawn.',
};

function decisionLabel(item:ApprovalItem,action:ApprovalAction) {
  return item.workflow==='admission_offer' && (action==='approve'||action==='decline')
    ? action==='approve'?'Approve offer exception':'Decline offer exception'
    : approvalActionLabels[action];
}

export function ApprovalsInbox({workspaceId,view,pendingPage}:{
  workspaceId:string;
  view:ApprovalView;
  pendingPage?:ReturnType<typeof useAcademicResource<ApprovalQueue>>;
}) {
  const [tab,setTab] = useState<ApprovalTab>('pending');
  const [page,setPage] = useState(0);
  const [preview,setPreview] = useState('');
  const [editor,setEditor] = useState<{item:ApprovalItem;action:ApprovalAction}>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const query = new URLSearchParams({workspaceId,view});
  const shared = tab==='pending' && page===0 ? pendingPage : undefined;
  const request=useAcademicRequest();
  const requested = useAcademicResource<ApprovalQueue>(shared?undefined:endpoint+'?'+query+'&'+new URLSearchParams({tab,page:String(page)}),true);
  const resource = shared??requested;
  const inbox = resource.data;
  const date = dateFormat('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:inbox?.timezone});
  const isHistory = tab==='history';

  function change(nextTab:ApprovalTab,nextPage:number) {
    setTab(nextTab);setPage(nextPage);setPreview('');
  }
  function open(item:ApprovalItem,action:ApprovalAction) {
    setError('');setEditor({item,action});
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);setMessage('');setError('');
    try {
      const {item,action} = editor;
      const note = new FormData(event.currentTarget).get('note');
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,view,id:item.targetId ?? item.id,workflow:item.workflow,revision:item.revision,action,note,
      })});
      setEditor(undefined);setPreview('');
      setMessage(item.workflow==='admission_offer'
        ? action==='approve'?'Offer exception approved.':'Offer exception declined.'
        : savedMessages[action]);
      if (page) setPage(0);
      resource.reload();
      if (pendingPage && !shared) pendingPage.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The decision could not be saved.');
    } finally {setBusy(false)}
  }

  return <section className="staff-card approvals-panel" id="approvals-inbox" aria-labelledby="approvals-inbox-title">
    <h2 id="approvals-inbox-title">{view==='director'?'Items for review':'Approvals inbox'}</h2>
    {view!=='director'&&<p>Requests that need your decision. Overdue items have waited more than two days.</p>}
    <nav className="approvals-tabs" aria-label="Approval views">
      {(Object.keys(approvalTabs) as ApprovalTab[]).map(key=><button key={key} className="button" type="button" aria-pressed={key===tab}
        onClick={()=>change(key,0)}>
        {approvalTabs[key]}{key==='pending'&&inbox?.pending!==undefined?' ('+inbox.pending+')'
          :key==='overdue'&&inbox?.overdue!==undefined?' ('+inbox.overdue+')':''}
      </button>)}
    </nav>
    {message && <p role="status">{message}</p>}
    {resource.loading && !inbox && <p role="status">Loading approvals…</p>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {inbox && <>
      {inbox.items.length>0 ? <ul className="approval-items">
        {inbox.items.map(item=>{
          const key = item.workflow+':'+item.id;
          return <li key={key}>
            <div className="approval-row">
              <div><h3>{item.title}</h3><p>{item.subject===item.campus?item.campus:item.subject+' · '+item.campus}</p>
                <small>{isHistory?'Recorded':'Ready for review'} <time dateTime={item.at}>{date.format(new Date(item.at))}</time></small></div>
              {item.action ? <Badge tone="neutral">{approvalHistoryLabels[item.action]}</Badge>
                : item.overdue ? <Badge tone="neutral">Overdue</Badge> : null}
            </div>
            <SiblingPriorityBadge status={item.siblingPriority}/>
            {item.actorRole && <p>{item.actorName ? item.actorName+' · ' : ''}{item.actorRole}</p>}
            {item.note && <p className="approval-note">{item.note}</p>}
            {!isHistory && <div className="approval-actions">
              {item.workflow==='report' ? <>
                <button type="button" className="button" aria-expanded={preview===key}
                  onClick={()=>setPreview(preview===key?'':key)}>{preview===key?'Close report preview':'Preview report cards'}</button>
                <button type="button" className="button primary" onClick={()=>open(item,'publish')}>Publish report cards</button>
                <button type="button" className="button" onClick={()=>open(item,'return')}>Return for changes</button>
              </> : <>
                <button type="button" className="button primary" onClick={()=>open(item,'approve')}>{decisionLabel(item,'approve')}</button>
                <button type="button" className="button" onClick={()=>open(item,'decline')}>{decisionLabel(item,'decline')}</button>
              </>}
            </div>}
            {isHistory && item.canWithdraw && item.targetId && item.revision!==null &&
              <button type="button" className="button approval-history-action" onClick={()=>open(item,'withdraw')}>Withdraw report cards</button>}
            {!isHistory && item.workflow==='report' && preview===key &&
              <StaffPreview url={'/api/staff/report-cards?'+new URLSearchParams({workspaceId,view,report:item.id})}/>}
          </li>;
        })}
      </ul> : <p>{inbox.campusMissing?'Ask School Admin to assign you to a campus.'
        : tab==='overdue'?'No approvals have been waiting for two days.'
        : tab==='history'?'No decisions recorded yet. Approvals you complete are listed here.':'Nothing is waiting for your approval. New requests appear here as soon as they are sent to you.'}</p>}
      {(page>0||inbox.hasMore) && <div className="approval-actions">
        <button type="button" className="button" disabled={!page||resource.loading} onClick={()=>change(tab,page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={!inbox.hasMore||page===10000||resource.loading} onClick={()=>change(tab,page+1)}>Next</button>
      </div>}
    </>}
    {editor && <Modal title={decisionLabel(editor.item,editor.action)} eyebrow="" onClose={()=>{if (!busy) setEditor(undefined)}} closeOnBackdrop={!busy}>
      <form className="modal-body approval-form" onSubmit={save}>
        <fieldset disabled={busy}>
          <p><strong>{editor.item.title}</strong> · {editor.item.subject}</p>
          <SiblingPriorityBadge status={editor.item.siblingPriority}/>
          {editor.action==='approve' && <p>{editor.item.workflow==='admission_offer'
            ? 'Admissions can issue the numbered offer letter after approval.'
            : 'Front Office can issue the numbered certificate after approval.'}</p>}
          {editor.action==='publish' && <p>Linked students and guardians will be able to view and print their report cards.</p>}
          {editor.action==='return' && <p>Examinations can prepare a replacement draft after reviewing your feedback.</p>}
          {editor.action==='withdraw' && <p>The report cards will be removed from family portals and kept in the school’s history.</p>}
          {approvalReasonRequired(editor.action) && <Field label={editor.action==='decline'?editor.item.workflow==='admission_offer'?'Reason for Admissions':'Reason for the family'
            : editor.action==='return'?'Changes for Examinations':'Reason for withdrawal'}>
            <textarea name="note" rows={3} minLength={5} maxLength={300} required/>
          </Field>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" onClick={()=>setEditor(undefined)} disabled={busy}>Cancel</button>
          <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':decisionLabel(editor.item,editor.action)}</button>
        </div>
      </form>
    </Modal>}
  </section>;
}
