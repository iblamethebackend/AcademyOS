'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {
  payrollReviewEndpoint,payrollStatusLabels,type PayrollReviewDetail,type PayrollReviewItem,type PayrollReviewQueue,
} from '@/features/hr/lib/hr-payroll';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './hr-payroll.css';

const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const money=(paise:number)=>currency.format(paise/100);
const monthName=(month:string)=>dateLabel(month+'-01',{month:'long',year:'numeric'});

export function DirectorPayrollApprovals({workspaceId}:{workspaceId:string}) {
  const [status,setStatus]=useState<'submitted'|'approved'>('submitted');
  const [page,setPage]=useState(0);
  const [review,setReview]=useState<PayrollReviewItem>();
  const [message,setMessage]=useState('');
  const {data,error,loading,reload}=useAcademicResource<PayrollReviewQueue>(
    payrollReviewEndpoint+'?'+new URLSearchParams({workspaceId,status,page:String(page)}),true,
  );

  return <section className="arts-assets" aria-labelledby="payroll-approval-title">
    <header className="arts-assets-heading">
      <div><h2 id="payroll-approval-title">Payroll approvals</h2><p>Review the amounts submitted by HR for each campus.</p></div>
      <button type="button" className="button" onClick={reload} disabled={loading}>Refresh</button>
    </header>
    <div className="arts-assets-filters">
      <select aria-label="Payroll approval status" value={status} onChange={event=>{
        setStatus(event.target.value==='approved'?'approved':'submitted');setPage(0);setMessage('');
      }}>
        <option value="submitted">Awaiting approval</option>
        <option value="approved">Approved</option>
      </select>
    </div>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {loading&&!data&&<AppLoading label="Loading payroll approvals…"/>}
    {error&&<p className="error" role="alert">{error}</p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {status==='submitted'?'No payroll drafts are awaiting approval.':'No approved payroll yet.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Payroll submissions">
      {data.records.map(row=><li key={row.campusId+':'+row.month} className="arts-asset-row">
        <div className="arts-asset-main"><h3>{row.campus} · {monthName(row.month)}</h3>
          <p>{row.entries} {row.entries===1?'staff member':'staff members'} · {money(row.totalPaise)}</p></div>
        <div className="arts-asset-controls">
          <Badge tone={status==='approved'?'sage':'sand'}>{payrollStatusLabels[status]}</Badge>
          <button type="button" className="button" aria-label={'Review payroll for '+row.campus+', '+monthName(row.month)}
            onClick={()=>setReview(row)}>{status==='approved'?'View payroll':'Review payroll'}</button>
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {review&&<PayrollReview workspaceId={workspaceId} item={review} status={status} onClose={()=>setReview(undefined)}
      onSaved={action=>{
        setReview(undefined);setPage(0);setMessage(action==='approve'?'Payroll approved and locked.':'Payroll returned to HR.');reload();
      }}/>}
  </section>;
}

function PayrollReview({workspaceId,item,status,onClose,onSaved}:{
  workspaceId:string;item:PayrollReviewItem;status:'submitted'|'approved';onClose:()=>void;
  onSaved:(action:'approve'|'return')=>void;
}) {
  const [page,setPage]=useState(0);
  const [decision,setDecision]=useState<'approve'|'return'>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const params=new URLSearchParams({workspaceId,status,campus:item.campusId,month:item.month,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<PayrollReviewDetail>(payrollReviewEndpoint+'?'+params);
  const dismiss=()=>{if(!busy)onClose()};

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!decision||!data?.canDecide||busy)return;
    const note=new FormData(event.currentTarget).get('note');
    setBusy(true);setFailure('');
    try {
      await academicRequest(payrollReviewEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campus:item.campusId,month:item.month,action:decision,revision:data.reviewRevision,
        ...(decision==='return'?{note}:{}),
      })});
      onSaved(decision);
    } catch(caught) {
      setFailure(caught instanceof Error?caught.message:'Could not save the payroll decision.');
    } finally {setBusy(false)}
  }

  return <Modal title="Review monthly payroll" wide className="arts-asset-editor hr-payroll-review" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save}>
      <p className="arts-asset-context"><strong>{item.campus}</strong> · {monthName(item.month)}</p>
      {loading&&<AppLoading label="Loading submitted amounts…"/>}
      {(error||failure)&&<p className="error" role="alert">{error||failure}{' '}
        <button type="button" className="text-button" onClick={()=>{setDecision(undefined);setFailure('');reload()}}>Refresh review</button>
      </p>}
      {data&&<>
        <p className="arts-assets-message"><Badge tone={data.status==='approved'?'sage':'sand'}>{payrollStatusLabels[data.status]}</Badge>
          {' '}<strong>{money(data.totalPaise)}</strong> for {data.entries} {data.entries===1?'staff member':'staff members'}</p>
        <p className="arts-assets-message">Attendance through {dateLabel(data.through,{day:'numeric',month:'short',year:'numeric'})}.</p>
        <ul className="arts-assets-list" aria-label="Submitted payroll amounts">
          {data.records.map(row=><li key={row.id} className="arts-asset-row">
            <div className="arts-asset-main"><h3>{row.name}</h3>
              <p>{row.role} · {row.present} present · {row.absent} absent · {row.approvedLeave} on approved leave · {row.unmarked} unmarked</p>
              <p>Base {money(row.grossPaise??0)} · Other earnings {money(row.extrasPaise)} · Deductions {money(row.deductionsPaise)}</p></div>
            <strong>{money((row.grossPaise??0)+row.extrasPaise-row.deductionsPaise)}</strong>
          </li>)}
        </ul>
        <SportsPagination page={page} hasMore={data.hasMore} loading={busy||!!decision} onChange={setPage}/>
        {data.status==='submitted'&&!data.canDecide&&<p className="arts-assets-message">A different Director must review this payroll.</p>}
        {decision==='approve'&&<p className="arts-assets-message">Approval locks the amounts. Payouts are manual.</p>}
        {decision==='return'&&<Field label="Reason for returning payroll">
          <textarea name="note" rows={3} maxLength={500} required disabled={busy}/>
        </Field>}
      </>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>{
          if(decision){setDecision(undefined);setFailure('')}else dismiss();
        }}>{decision?'Back to review':'Close'}</button>
        {data?.canDecide&&!decision&&<>
          <button type="button" className="button" onClick={()=>setDecision('return')}>Return to HR</button>
          <button type="button" className="button primary" onClick={()=>setDecision('approve')}>Approve</button>
        </>}
        {data?.canDecide&&decision&&<button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':decision==='approve'?'Approve and lock':'Return payroll'}
        </button>}
      </div>
    </form>
  </Modal>;
}
