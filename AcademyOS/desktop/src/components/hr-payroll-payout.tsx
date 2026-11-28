'use client';

import {useState,type FormEvent} from 'react';
import {payrollPayoutEndpoint,payoutReference,payoutReferenceMaxLength,type PayrollPayout,type PayrollStaff} from '@/lib/hr-payroll';
import {validTaskDate} from '@/lib/staff-tasks';
import {dateLabel} from '@/lib/teacher/model';
import {Badge,Field,Modal} from './ui';
import {academicRequest} from './use-academic-resource';

export function PayoutStatus({payout}:{payout:PayrollPayout}) {
  const label=payout.status==='paid'?'Paid':payout.status==='unpaid'?'Unpaid':'No payout due';
  return <div className="hr-payroll-payout" data-ph-no-capture>
    <Badge tone={payout.status==='paid'?'sage':payout.status==='unpaid'?'sand':'neutral'}>{label}</Badge>
    {payout.status==='paid'&&<>
      <time dateTime={payout.paidOn}>{dateLabel(payout.paidOn,{day:'numeric',month:'short',year:'numeric'})}</time>
      <span>Ref. {payout.reference}</span>
    </>}
  </div>;
}

export function PayrollPayoutEditor({workspaceId,campus,month,today,staff,amount,onClose,onSaved}:{
  workspaceId:string;campus:string;month:string;today:string;staff:PayrollStaff;amount:string;
  onClose:()=>void;onSaved:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const dismiss=()=>{if(!busy)onClose()};

  async function record(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const fields=new FormData(event.currentTarget);
    const paidOn=fields.get('paidOn');
    const reference=payoutReference(fields.get('reference'));
    if(!validTaskDate(paidOn)||paidOn.startsWith('0000')||paidOn>today||!reference) {
      setError('Enter a payment date on or before today and a valid reference.');
      return;
    }
    setBusy(true);setError('');
    try {
      await academicRequest(payrollPayoutEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campus,month,staff:staff.id,paidOn,reference,
      })});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The payout could not be recorded.');
    } finally {setBusy(false)}
  }

  return <Modal title="Record manual payout" className="arts-asset-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={record} data-ph-no-capture>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{staff.name}</strong>{' · '+dateLabel(month+'-01',{month:'long',year:'numeric'})}</p>
        <p>Net pay <strong>{amount}</strong></p>
        <p>Enter the details after you’ve paid this staff member.</p>
        <Field label="Payment date"><input type="date" name="paidOn" min="0001-01-01" max={today} required/></Field>
        <Field label="Payment reference" hint="Use a bank reference, cheque number, or receipt ID.">
          <input name="reference" maxLength={payoutReferenceMaxLength} required/>
        </Field>
      </fieldset>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={dismiss}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':'Record payment'}</button>
      </div>
    </form>
  </Modal>;
}
