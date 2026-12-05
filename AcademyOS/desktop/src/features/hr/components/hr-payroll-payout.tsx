'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {
  payrollPayoutEndpoint,payoutReason,payoutReasonMaxLength,payoutReference,payoutReferenceMaxLength,
  type PayrollPayout,type PayrollStaff,type PayoutAction,type PayoutDetail,type PayoutReceipt,
} from '@/features/hr/lib/hr-payroll';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

function Receipt({receipt}:{receipt:PayoutReceipt}) {
  return <><time dateTime={receipt.paidOn}>{dateLabel(receipt.paidOn,{day:'numeric',month:'short',year:'numeric'})}</time>
    {' · '}<span>Ref. {receipt.reference}</span></>;
}

export function PayoutStatus({payout}:{payout:PayrollPayout}) {
  const label=payout.status==='paid'?'Paid':payout.status==='unpaid'?'Unpaid':'No payout due';
  return <div className="hr-payroll-payout" data-ph-no-capture>
    <Badge tone={payout.status==='paid'?'sage':payout.status==='unpaid'?'sand':'neutral'}>{label}</Badge>
    {payout.status==='paid'&&<span><Receipt receipt={payout}/></span>}
  </div>;
}

const historyLabels={record:'Payment recorded',correct:'Payment corrected',undo:'Payment record undone'} as const;

function PayoutHistory({detail}:{detail:PayoutDetail}) {
  if(!detail.history.length)return null;
  const timestamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:detail.timeZone});
  return <details className="hr-payroll-history">
    <summary>Payment history</summary>
    <ol>
      {detail.history.map(event=><li key={event.revision}>
        <strong>{historyLabels[event.action]}</strong>
        <p>{event.actor} · <time dateTime={event.changedAt}>{timestamp.format(new Date(event.changedAt))}</time></p>
        {event.reason&&<p><strong>Reason</strong> · {event.reason}</p>}
        {event.before&&<p><strong>Previous</strong> · <Receipt receipt={event.before}/></p>}
        <p><strong>{event.after?'Recorded':'Status'}</strong> · {event.after?<Receipt receipt={event.after}/>:'Unpaid'}</p>
      </li>)}
    </ol>
  </details>;
}

type EditorProps={
  workspaceId:string;campus:string;month:string;today:string;staff:PayrollStaff;amount:string;
  onClose:()=>void;onSaved:(action:PayoutAction)=>void;
};

export function PayrollPayoutEditor({workspaceId,campus,month,today,staff,amount,onClose,onSaved}:EditorProps) {
  const [busy,setBusy]=useState(false);
  const params=new URLSearchParams({workspaceId,campus,month,staff:staff.id});
  const {data,error,loading,reload}=useAcademicResource<PayoutDetail>(payrollPayoutEndpoint+'?'+params);
  const dismiss=()=>{if(!busy)onClose()};
  const hasReceipt=data?!!data.receipt:staff.payout?.status==='paid';

  return <Modal title={hasReceipt?'Manage manual payout':'Record manual payout'} className="arts-asset-editor"
    onClose={dismiss} closeOnBackdrop={!busy}>
    <div className="modal-body" data-ph-no-capture>
      <p className="arts-asset-context"><strong>{staff.name}</strong>{' · '+dateLabel(month+'-01',{month:'long',year:'numeric'})}</p>
      <p>Net pay <strong>{amount}</strong></p>
      {loading&&<AppLoading label="Loading payment details…"/>}
      {error&&<p role="alert" className="error">{error}{' '}
        <button type="button" className="text-button" onClick={reload}>Try again</button>
      </p>}
      {data&&<PayoutForm key={data.revision} detail={data} today={today} busy={busy} onBusy={setBusy}
        selection={{workspaceId,campus,month,staff:staff.id}} onClose={dismiss} onSaved={onSaved} onReload={reload}/>}
    </div>
  </Modal>;
}

function PayoutForm({detail,today,busy,onBusy,selection,onClose,onSaved,onReload}:{
  detail:PayoutDetail;today:string;busy:boolean;onBusy:(value:boolean)=>void;
  selection:{workspaceId:string;campus:string;month:string;staff:string};
  onClose:()=>void;onSaved:(action:PayoutAction)=>void;onReload:()=>void;
}) {
  const [undo,setUndo]=useState(false);
  const [error,setError]=useState('');
  const action=detail.receipt?(undo?'undo':'correct'):'record';

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const fields=new FormData(event.currentTarget);
    const reason=payoutReason(fields.get('reason'));
    const paidOn=fields.get('paidOn');
    const reference=payoutReference(fields.get('reference'));
    if(action!=='record'&&!reason){setError('Enter a reason for the correction.');return}
    if(action!=='undo'&&(!validTaskDate(paidOn)||paidOn.startsWith('0000')||paidOn>today||!reference)){
      setError('Enter a payment date on or before today and a valid reference.');return;
    }
    onBusy(true);setError('');
    try {
      await academicRequest(payrollPayoutEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...selection,action,revision:detail.revision,
        ...(action==='record'?{}:{reason}),
        ...(action==='undo'?{}:{paidOn,reference}),
      })});
      onSaved(action);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The payment record could not be saved.');
    } finally {onBusy(false)}
  }

  function toggleUndo() {
    setUndo(value=>!value);
    setError('');
  }

  return <form onSubmit={save}>
    {action==='record'&&<p>Enter the details after you’ve paid this staff member.</p>}
    {action==='correct'&&<p>Correct the date or reference for the recorded payment.</p>}
    {action==='undo'&&<p>This sets the payout status to <strong>Unpaid</strong>. Handle any money movement separately.</p>}
    <fieldset key={action} disabled={busy}>
      {action!=='undo'&&<>
        <Field label="Payment date"><input type="date" name="paidOn" min="0001-01-01" max={today}
          defaultValue={detail.receipt?.paidOn} required/></Field>
        <Field label="Payment reference" hint="Use a bank reference, cheque number, or receipt ID.">
          <input name="reference" maxLength={payoutReferenceMaxLength} defaultValue={detail.receipt?.reference} required/>
        </Field>
      </>}
      {action!=='record'&&<Field label="Reason for correction">
        <input name="reason" maxLength={payoutReasonMaxLength} required/>
      </Field>}
    </fieldset>
    <PayoutHistory detail={detail}/>
    {error&&<p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={onReload}>Reload details</button>
    </p>}
    <div className="arts-asset-form-actions">
      {detail.receipt&&<button type="button" className="text-button" disabled={busy} onClick={toggleUndo}>
        {undo?'Back to correction':'Undo payment record'}
      </button>}
      <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" className={undo?'button danger':'button primary'} disabled={busy}>
        {busy?'Saving…':action==='record'?'Record payment':action==='correct'?'Save correction':'Mark as unpaid'}
      </button>
    </div>
  </form>;
}
