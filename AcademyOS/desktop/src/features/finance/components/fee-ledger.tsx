'use client';

import {useState,type FormEvent} from 'react';
import {feeAmount,feeMethods,type FeeCharge,type FeeMethod,type FeeOverview,type FeeReceipt,type FeeStatement,type FeeTotals} from '@/features/finance/lib/fees';
import {dateLabel} from '@/shared/lib/dates';
import type {Student} from '@/features/school-setup/lib/model';
import {RazorpayTestButton} from './razorpay-test-button';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource,useSampleAcademicData} from '@/shared/hooks/use-academic-resource';
import './fee-ledger.css';
import {AppEmpty,AppLoading,AppError,AppSection,AppToast,SummaryStrip} from '@/shared/ui/workspace-data';

const endpoint = '/api/staff/fees';
type Edit = {action:'charge'|'receipt'|'reverse';id:string;charge?:FeeCharge;receipt?:FeeReceipt};

function Totals({totals,overview}:{totals:FeeTotals;overview?:FeeOverview}) {
  const metrics = overview ? [['Collected today',overview.collected_today],['Collected this month',overview.collected_month],
    ['Outstanding',overview.outstanding],['Overdue',overview.overdue]] as const
    : [['Charged',totals.charged],['Paid',totals.paid],['Outstanding',totals.outstanding],['Overdue',totals.overdue]] as const;
  return <div className="fee-summary"><SummaryStrip label={overview?'Collections and balances':'Statement totals'}
    entries={metrics.map(([label,value])=>({label,value:feeAmount(value),
      tone:label==='Overdue'&&Number(value)>0?'critical' as const:'neutral' as const}))}/></div>;
}

export function DirectorFeeOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{totals:FeeOverview}>(endpoint+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <AppSection id="director-fees" className="fee-panel" title="Collections and balances">
    {resource.loading && <AppLoading label="Loading fee totals…"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.data?.totals && <Totals totals={resource.data.totals} overview={resource.data.totals}/>}
  </AppSection>;
}

export function FinanceLedger({workspaceId}:{workspaceId:string}) {
  const sample=useSampleAcademicData();
  const [student,setStudent] = useState('');
  const roster = useAcademicResource<{today:string;students:Student[]}>(endpoint+'?'+new URLSearchParams({workspaceId}));
  return <AppSection id="staff-fees" className="fee-panel" title="Fee ledger"
    description={sample?"Open a student's sample statement to review charges and receipts.":"Open a student's statement to issue charges, record payments and reverse receipts."}>
    {roster.loading && <AppLoading label="Loading student records…"/>}
    {roster.error && <AppError message={roster.error} onRetry={roster.reload}/>}
    {roster.data && (roster.data.students.length ? <div className="app-toolbar fee-toolbar"><Field label="Student">
      <select value={student} onChange={event=>setStudent(event.target.value)}>
        <option value="">Select a student</option>{roster.data.students.map(person=><option key={person.id} value={person.id}>
          {person.name} · {person.admissionNo} · {person.grade}
        </option>)}
      </select>
    </Field></div> : <AppEmpty compact title="No students yet">Add students to the school roster before issuing charges.</AppEmpty>)}
    {!student && !!roster.data?.students.length && <AppEmpty compact title="No statement open">Choose a student to see their charges, receipts and balance.</AppEmpty>}
    {student && roster.data && <StudentStatement key={student} url={endpoint+'?'+new URLSearchParams({workspaceId,studentId:student})}
      finance={sample?undefined:{workspaceId,student,today:roster.data.today}}/>}
  </AppSection>;
}

export function GuardianFeeStatement({link}:{link:string}) {
  return <section className="family-panel fee-panel" id="family-fees" aria-labelledby="family-fees-title">
    <h2 id="family-fees-title">Fees and receipts</h2>
    <StudentStatement key={link} url={'/api/family/fees?'+new URLSearchParams({link})} guardianLink={link}/>
  </section>;
}

function StudentStatement({url,finance,guardianLink}:{
  url:string;finance?:{workspaceId:string;student:string;today:string};guardianLink?:string;
}) {
  const [page,setPage] = useState(0);
  const [edit,setEdit] = useState<Edit>();
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const resource = useAcademicResource<FeeStatement>(url+'&page='+page,Boolean(guardianLink));
  const statement = resource.data;
  function open(next?:Edit) {setError('');setEdit(next)}
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!finance || !edit || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId:finance.workspaceId,action:edit.action,id:edit.id,
        details:{...Object.fromEntries(new FormData(event.currentTarget)),studentId:finance.student,chargeId:edit.charge?.id},
      })});
      if (edit.action==='charge') setPage(0);
      setMessage(edit.action==='charge'?'Charge issued.':edit.action==='receipt'?'Payment recorded.':'Receipt reversed.');
      setEdit(undefined);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The fee change could not be saved.');
    } finally {setBusy(false)}
  }

  return <div className="fee-statement">
    <AppToast message={message||undefined}/>
    {resource.loading && <AppLoading label="Loading the fee statement…"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {statement && <>
      <Totals totals={statement.totals}/>
      {statement.testCheckout && <p className="fee-test-note">Test mode. UPI payments here are simulated.</p>}
      {finance && <button type="button" className="button primary" onClick={()=>open({action:'charge',id:crypto.randomUUID()})}>Issue charge</button>}
      {statement.charges.length>0 ? <ul className="fee-charges">{statement.charges.map(charge=><li key={charge.id}>
        <div className="fee-row"><div><strong>{charge.title}</strong><small>Due {dateLabel(charge.dueOn,{day:'numeric',month:'short',year:'numeric'})} · {feeAmount(charge.amount)} charged</small></div>
          <strong>{charge.paid===charge.amount?'Paid':feeAmount(charge.amount-charge.paid)+' due'}</strong>
        </div>
        {finance && charge.paid<charge.amount && <button type="button" className="button" onClick={()=>open({action:'receipt',id:crypto.randomUUID(),charge})}>Record payment</button>}
        {guardianLink && statement.testCheckout && !charge.testPaymentReview && charge.amount-charge.paid>=100 &&
          <RazorpayTestButton link={guardianLink} chargeId={charge.id} refresh={resource.reload}/>}
        {charge.testPaymentReview && <div className="fee-test-note">
          <strong>Test payment under review</strong>
          {typeof charge.testPaymentReview==='object' && <>
            <small>Razorpay reference {charge.testPaymentReview.payment}</small>
            <small>{charge.testPaymentReview.currency==='INR'
              ? feeAmount(charge.testPaymentReview.amount)+' captured'
              : 'Captured in '+charge.testPaymentReview.currency}. Check this payment in the Razorpay test dashboard.</small>
          </>}
        </div>}
        {charge.receipts.length>0 && <details className="fee-receipts"><summary>Receipts ({charge.receiptCount})</summary>
          {charge.receiptCount>charge.receipts.length && <p>Showing the latest {charge.receipts.length} receipts for this charge.</p>}
          <ul>{charge.receipts.map(receipt=><li key={receipt.id} className="fee-row">
            <div><strong>{feeAmount(receipt.amount)} · {receipt.method==='upi_test'?'UPI test payment':feeMethods[receipt.method]}{receipt.reversed?' · Reversed':''}</strong>
              <small>{dateLabel(receipt.date,{day:'numeric',month:'short',year:'numeric'})} · Receipt {receipt.id}</small>
              {receipt.reference && <small>Payment reference {receipt.reference}</small>}
              {receipt.reason && <small>{receipt.reason}</small>}
            </div>
            {finance && !receipt.reversed && <button type="button" className="text-button" onClick={()=>open({action:'reverse',id:receipt.id,charge,receipt})}>Reverse receipt</button>}
          </li>)}</ul>
        </details>}
      </li>)}</ul> : <p>No fee charges have been issued for this student.</p>}
      {(page>0 || statement.hasMore) && <div className="fee-row fee-navigation">
        <button className="button" type="button" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!statement.hasMore||page===10000} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {finance && edit && <FeeEditor edit={edit} today={finance.today} busy={busy} error={error} save={save}
      close={()=>{if (!busy) open()}}/>}
  </div>;
}

function FeeEditor({edit,today,busy,error,save,close}:{
  edit:Edit;today:string;busy:boolean;error:string;save:(event:FormEvent<HTMLFormElement>)=>void;close:()=>void;
}) {
  const [method,setMethod] = useState<FeeMethod>('cash');
  const charging = edit.action==='charge';
  const reversing = edit.action==='reverse';
  const title = charging?'Issue charge':reversing?'Reverse receipt':'Record payment';
  return <Modal title={title} eyebrow="" onClose={close} closeOnBackdrop={!busy}>
    <form className="modal-body fee-form" onSubmit={save}>
      <fieldset disabled={busy}>
        {edit.charge && <p><strong>{edit.charge.title}</strong>{edit.receipt?' · '+feeAmount(edit.receipt.amount):' · '+feeAmount(edit.charge.amount-edit.charge.paid)+' outstanding'}</p>}
        {charging && <Field label="Charge description"><input name="title" required minLength={3} maxLength={120}/></Field>}
        {!reversing && <Field label="Amount in rupees"><input name="amount" type="number" min="0.01" max={edit.charge?(edit.charge.amount-edit.charge.paid)/100:1000000} step="0.01" required/></Field>}
        {charging && <Field label="Due date"><input name="dueOn" type="date" defaultValue={today} required/></Field>}
        {edit.action==='receipt' && <>
          <Field label="Payment method"><select name="method" value={method} onChange={event=>setMethod(event.target.value as FeeMethod)}>
            {Object.entries(feeMethods).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field label={method==='cash'?'External reference (optional)':'External reference'}>
            <input name="reference" required={method!=='cash'} maxLength={100} minLength={method==='cash'?0:3}/>
          </Field>
          <p>Record a payment the school has already received.</p>
        </>}
        {reversing && <>
          <p>This restores the outstanding balance and keeps the original receipt in history. Any refund must be handled separately.</p>
          <Field label="Reason for reversal"><textarea name="reason" required minLength={5} maxLength={300} rows={3}/></Field>
        </>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':title}</button>
      </div>
    </form>
  </Modal>;
}
