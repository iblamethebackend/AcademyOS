'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {
  payrollCsvFilename,payrollExportEndpoint,payrollMonthValid,payrollPaise,payrollReviewEndpoint,payrollStatusLabels,
  payoutFilterLabels,payoutFilterValid,
  type PayrollAmounts,type PayrollPage,type PayrollStaff,type PayoutFilter,
} from '@/features/hr/lib/hr-payroll';
import {dateLabel} from '@/features/teacher/lib/model';
import {download} from '@/features/school-setup/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {PayrollPayoutEditor,PayoutStatus} from './hr-payroll-payout';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './hr-payroll.css';

const endpoint='/api/staff/hr/payroll';
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const money=(paise:number)=>currency.format(paise/100);
const attendanceLabels={present:'Present',absent:'Absent',approvedLeave:'Approved leave',unmarked:'Unmarked'} as const;
const attendanceKeys=Object.keys(attendanceLabels) as (keyof typeof attendanceLabels)[];

function AttendanceCounts({staff}:{staff:PayrollStaff}) {
  return <dl className="hr-payroll-counts" aria-label="Recorded workdays">
    {attendanceKeys.map(key=><div key={key}><dt>{attendanceLabels[key]}</dt><dd>{staff[key]}</dd></div>)}
  </dl>;
}

export function HrPayroll({workspaceId}:{workspaceId:string}) {
  const [month,setMonth]=useState('');
  const [campus,setCampus]=useState('');
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [payoutStatus,setPayoutStatus]=useState<PayoutFilter>('all');
  const [message,setMessage]=useState('');
  const [createError,setCreateError]=useState('');
  const [exportError,setExportError]=useState('');
  const [exporting,setExporting]=useState(false);
  const [creating,setCreating]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const [editing,setEditing]=useState<PayrollStaff>();
  const [recording,setRecording]=useState<PayrollStaff>();
  const [controls,setControls]=useState<Pick<PayrollPage,'campuses'|'campusId'|'month'|'today'|'status'>>();
  const params=new URLSearchParams({workspaceId,q:search,page:String(page),payout:payoutStatus});
  if(campus)params.set('campus',campus);
  if(month)params.set('month',month);
  const {data,error,loading,reload}=useAcademicResource<PayrollPage>(endpoint+'?'+params,true);

  useEffect(()=>{
    if(data)setControls({campuses:data.campuses,campusId:data.campusId,month:data.month,today:data.today,status:data.status});
  },[data]);

  function resetList() {
    setPage(0);setMessage('');setCreateError('');setExportError('');
  }

  async function createDraft() {
    if(creating||loading||!data?.campusId)return;
    setCreating(true);setCreateError('');
    const payload={workspaceId,campus:data.campusId,month:data.month,action:'create'};
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      setMessage('Monthly draft created.');reload();
    } catch(caught) {
      setCreateError(caught instanceof Error?caught.message:'Could not create the draft.');
    } finally {setCreating(false)}
  }

  async function submitDraft() {
    if(submitting||loading||!data?.campusId||!data.reviewRevision)return;
    setSubmitting(true);setCreateError('');
    try {
      await academicRequest(payrollReviewEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campus:data.campusId,month:data.month,action:'submit',revision:data.reviewRevision,
      })});
      setMessage('Payroll submitted for Director approval.');
    }catch(caught){
      setCreateError(caught instanceof Error?caught.message:'Could not submit payroll.');
    }finally{
      setConfirming(false);setSubmitting(false);reload();
    }
  }

  async function exportCsv() {
    if(exporting||loading||data?.status!=='approved'||!data.campusId)return;
    setExporting(true);setExportError('');
    const {campusId,month}=data;
    const params=new URLSearchParams({workspaceId,campus:campusId,month});
    try {
      const response=await fetch(payrollExportEndpoint+'?'+params,{cache:'no-store'});
      if(!response.ok||!response.headers.get('Content-Type')?.toLowerCase().startsWith('text/csv')) {
        const problem=await response.json().catch(()=>null);
        throw new Error(problem?.error||'Payroll could not be exported. Try again shortly.');
      }
      const csv=await response.blob();
      download(payrollCsvFilename(campusId,month),csv,csv.type);
    } catch(caught) {
      setExportError(caught instanceof Error?caught.message:'Payroll could not be exported.');
    } finally {setExporting(false)}
  }

  const selected=controls??data;
  const locked=data?.status==='submitted'||data?.status==='approved';
  return <section id="hr-payroll" className="arts-assets hr-payroll" aria-labelledby="hr-payroll-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-payroll-title">Monthly payroll</h2>
        <p>Review attendance and approved leave, then enter pay amounts for a manual payout.</p></div>
      {data?.campusId&&!data.hasDraft&&<button type="button" className="button primary" disabled={creating||loading}
        onClick={()=>void createDraft()}>{creating?'Creating…':'Create monthly draft'}</button>}
      {data?.hasDraft&&<div className="arts-asset-controls">
        <button type="button" className="button" disabled={loading||creating||submitting} onClick={reload}>Refresh records</button>
        {data.status==='approved'&&data.campusId&&<button type="button" className="button" disabled={loading||exporting}
          onClick={()=>void exportCsv()}>{exporting?'Exporting…':'Export campus CSV'}</button>}
        {!locked&&data.entries>0&&<button type="button" className="button primary" disabled={loading||submitting}
          onClick={()=>{setCreateError('');setConfirming(true)}}>Submit for approval</button>}
      </div>}
    </header>
    {selected&&<div className="arts-assets-filters">
      <Field label="Payroll month"><input type="month" value={month||selected.month} max={selected.today.slice(0,7)}
        disabled={creating||exporting} onChange={event=>{
          if(payrollMonthValid(event.target.value)){setMonth(event.target.value);setPayoutStatus('all');resetList()}
        }}/></Field>
      {!!selected.campuses.length&&<Field label="Payroll campus">
        <select value={campus||selected.campusId||''} disabled={creating||exporting} onChange={event=>{
          setCampus(event.target.value);setPayoutStatus('all');resetList();
        }}>
          {selected.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      <Field label="Find staff"><input type="search" maxLength={100} value={query} placeholder="Name or role"
        onChange={event=>{setQuery(event.target.value);resetList()}}/></Field>
      {selected.status==='approved'&&<Field label="Payout status">
        <select value={payoutStatus} onChange={event=>{
          const status=event.target.value;
          if(payoutFilterValid(status)){setPayoutStatus(status);resetList()}
        }}>
          {Object.entries(payoutFilterLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </Field>}
    </div>}
    {message&&<p role="status" className="arts-assets-message">{message}</p>}
    {exportError&&<p role="alert" className="error">{exportError}</p>}
    {(error||createError)&&<p role="alert" className="error">{error||createError}{' '}
      <button type="button" className="text-button" onClick={()=>{
        setCreateError('');setMonth('');setCampus('');setPage(0);setPayoutStatus('all');reload();
      }}>Reload payroll</button></p>}
    {loading&&!data&&<AppLoading label="Loading payroll…"/>}
    {data&&!data.campusId&&<p className="arts-assets-message">Ask your School Admin to assign you to a campus.</p>}
    {data?.campusId&&!data.hasDraft&&<p className="arts-assets-message">No payroll draft for this campus and month yet. Create the monthly draft to start entering pay.</p>}
    {data?.hasDraft&&<div className="hr-payroll-summary">
      <div><Badge tone={data.status==='approved'?'sage':'sand'}>{payrollStatusLabels[data.status??'draft']}</Badge><strong>{money(data.totalPaise)}</strong>
        <span>{locked?'Payroll total':'Draft total'} for {data.entries} {data.entries===1?'staff member':'staff members'}</span></div>
      <p>{data.workdays} school workdays through {dateLabel(data.through,{day:'numeric',month:'short',year:'numeric'})}.
        {' '}{locked?'Attendance and amounts were saved at submission.':'Attendance uses the current school calendar. Pay adjustments are entered manually.'}</p>
      {data.status==='approved'&&<p>Approved amounts are locked. Record each payout after you make the payment.</p>}
      {data.payoutCounts&&<p>
        <strong>{data.payoutCounts.unpaid}</strong> unpaid · <strong>{data.payoutCounts.paid}</strong> paid
        {data.payoutCounts.notDue>0&&<> · {data.payoutCounts.notDue} with no payout due</>}
      </p>}
      {data.status==='submitted'&&<p>The Director can approve this payroll or return it to HR for changes.</p>}
      {data.status==='returned'&&<p data-ph-no-capture><strong>Director feedback</strong> · {data.decisionNote}</p>}
      {!data.calendarReady&&<p>Ask School Admin to set the working week so attendance days can be counted.</p>}
    </div>}
    {data?.hasDraft&&!data.records.length&&<p className="arts-assets-message">
      {page?'No more staff on this page.'
        :data.status==='approved'&&payoutStatus!=='all'?`No ${payoutStatus} payouts match this view.`
        :search?'No staff match this search.':'No staff records for this campus and month.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Monthly payroll register">
      {data.records.map(staff=><li key={staff.id} className="arts-asset-row hr-payroll-row">
        <div className="arts-asset-main"><h3>{staff.name}</h3><p>{staff.role}</p>
          {staff.historical&&<p>Historical campus record</p>}
          {staff.sharedCampus&&<p>Shared campus staff. Review the other campus attendance before setting amounts.</p>}
        </div>
        <AttendanceCounts staff={staff}/>
        <div className="arts-asset-controls hr-payroll-actions">
          {staff.grossPaise===null?<span>Amounts pending</span>:<strong>{money(staff.grossPaise+staff.extrasPaise-staff.deductionsPaise)}</strong>}
          <button type="button" className="button" disabled={loading||creating||submitting}
            aria-label={(locked?'View':'Edit')+' payroll amounts for '+staff.name}
            onClick={()=>setEditing(staff)}>{locked?'View amounts':staff.grossPaise===null?'Enter amounts':'Edit amounts'}</button>
          {staff.payout&&<PayoutStatus payout={staff.payout}/>}
          {staff.payout?.status==='unpaid'&&<button type="button" className="button" disabled={loading}
            aria-label={'Mark '+staff.name+' as paid'} onClick={()=>setRecording(staff)}>Mark as paid</button>}
          {staff.payout?.status==='paid'&&<button type="button" className="button" disabled={loading}
            aria-label={'Manage payout for '+staff.name} onClick={()=>setRecording(staff)}>Manage payout</button>}
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {confirming&&data?.hasDraft&&<Modal title="Submit payroll for approval" className="arts-asset-editor"
      onClose={()=>{if(!submitting)setConfirming(false)}} closeOnBackdrop={!submitting}>
      <div className="modal-body">
        <p><strong>{money(data.totalPaise)}</strong> for {data.entries} {data.entries===1?'staff member':'staff members'}.</p>
        <p>Only staff with saved amounts are included. The payroll becomes read-only while the Director reviews it.</p>
        <div className="arts-asset-form-actions">
          <button type="button" className="button" disabled={submitting} onClick={()=>setConfirming(false)}>Cancel</button>
          <button type="button" className="button primary" disabled={submitting} onClick={()=>void submitDraft()}>
            {submitting?'Submitting…':'Submit payroll'}
          </button>
        </div>
      </div>
    </Modal>}
    {recording&&data?.campusId&&data.status==='approved'&&<PayrollPayoutEditor
      workspaceId={workspaceId} campus={data.campusId} month={data.month} today={data.today} staff={recording}
      amount={money((recording.grossPaise??0)+recording.extrasPaise-recording.deductionsPaise)}
      onClose={()=>setRecording(undefined)} onSaved={action=>{
        setRecording(undefined);
        setMessage(action==='undo'?'Payment record undone. Staff member marked unpaid.'
          :action==='correct'?'Payment details corrected.':'Payment recorded.');
        reload();
      }}/>}
    {editing&&data?.campusId&&<PayrollAmountEditor readOnly={locked} workspaceId={workspaceId} campus={data.campusId} month={data.month} staff={editing}
      onClose={()=>setEditing(undefined)} onReload={()=>{setEditing(undefined);reload()}} onSaved={action=>{
        setEditing(undefined);setMessage(action==='clear'?'Payroll amounts cleared.':'Draft payroll amounts saved.');reload();
      }}/>}
  </section>;
}

function PayrollAmountEditor({workspaceId,campus,month,staff,readOnly,onClose,onReload,onSaved}:{
  workspaceId:string;campus:string;month:string;staff:PayrollStaff;readOnly:boolean;onClose:()=>void;onReload:()=>void;
  onSaved:(action:'save'|'clear')=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<{message:string;reload?:boolean}>();
  const dismiss=()=>{if(!busy)onClose()};
  const fieldAmount=(paise:number|null)=>paise===null?'':(paise/100).toFixed(2);

  async function save(action:'save'|'clear',amounts?:PayrollAmounts) {
    if(busy||readOnly)return;
    setBusy(true);setError(undefined);
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campus,month,action,staff:staff.id,revision:staff.revision,...amounts,
      })});
      onSaved(action);
    } catch(caught) {
      setError({message:caught instanceof Error?caught.message:'Could not save payroll amounts.',reload:true});
    } finally {setBusy(false)}
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const grossPaise=payrollPaise(fields.get('gross'));
    const extrasPaise=payrollPaise(fields.get('extras')||'0');
    const deductionsPaise=payrollPaise(fields.get('deductions')||'0');
    if(grossPaise===null||extrasPaise===null||deductionsPaise===null){
      setError({message:'Enter rupee amounts with up to two decimal places.'});return;
    }
    if(deductionsPaise>grossPaise+extrasPaise){
      setError({message:'Deductions must not exceed earnings.'});return;
    }
    void save('save',{grossPaise,extrasPaise,deductionsPaise});
  }

  return <Modal title={readOnly?'Payroll amounts':'Edit draft payroll'} className="arts-asset-editor hr-payroll-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit} onInput={()=>{if(error&&!error.reload)setError(undefined)}}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{staff.name}</strong>{' · '+dateLabel(month+'-01',{month:'long',year:'numeric'})}</p>
        <AttendanceCounts staff={staff}/>
        <Field label="Base monthly pay (₹)"><input inputMode="decimal" name="gross" required readOnly={readOnly} maxLength={10}
          defaultValue={fieldAmount(staff.grossPaise)}/></Field>
        <Field label="Other earnings (₹)"><input inputMode="decimal" name="extras" readOnly={readOnly} maxLength={10} defaultValue={fieldAmount(staff.extrasPaise)}/></Field>
        <Field label="Manual deductions (₹)"><input inputMode="decimal" name="deductions" readOnly={readOnly} maxLength={10}
          defaultValue={fieldAmount(staff.deductionsPaise)}/></Field>
        <p className="arts-asset-context">Draft pay equals base pay plus other earnings minus deductions.</p>
      </fieldset>
      {error&&<p role="alert" className="error">{error.message}{error.reload&&<>{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload draft</button></>}</p>}
      <div className="arts-asset-form-actions">
        {!readOnly&&staff.grossPaise!==null&&<button type="button" className="text-button danger-text" disabled={busy}
          onClick={()=>void save('clear')}>Clear amounts</button>}
        <button type="button" className="button" disabled={busy} onClick={dismiss}>{readOnly?'Close':'Cancel'}</button>
        {!readOnly&&<button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':'Save amounts'}</button>}
      </div>
    </form>
  </Modal>;
}
