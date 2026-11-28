'use client';

import {useDeferredValue,useEffect,useState,type FormEvent} from 'react';
import {payrollMonthValid,payrollPaise,type PayrollAmounts,type PayrollPage,type PayrollStaff} from '@/lib/hr-payroll';
import {dateLabel} from '@/lib/teacher/model';
import {SportsPagination} from './sports-pe';
import {Badge,Field,Modal} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './performing-arts-assets.css';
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
  const search=useDeferredValue(query.trim());
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [createError,setCreateError]=useState('');
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState<PayrollStaff>();
  const [controls,setControls]=useState<Pick<PayrollPage,'campuses'|'campusId'|'month'|'today'>>();
  const params=new URLSearchParams({workspaceId,q:search,page:String(page)});
  if(campus)params.set('campus',campus);
  if(month)params.set('month',month);
  const {data,error,loading,reload}=useAcademicResource<PayrollPage>(endpoint+'?'+params,true);

  useEffect(()=>{
    if(data)setControls({campuses:data.campuses,campusId:data.campusId,month:data.month,today:data.today});
  },[data]);

  function resetList() {
    setPage(0);setMessage('');setCreateError('');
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

  const selected=controls??data;
  return <section id="hr-payroll" className="arts-assets hr-payroll" aria-labelledby="hr-payroll-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-payroll-title">Monthly payroll</h2>
        <p>Review attendance and approved leave, then enter pay amounts for a manual payout.</p></div>
      {data?.campusId&&!data.hasDraft&&<button type="button" className="button primary" disabled={creating||loading}
        onClick={()=>void createDraft()}>{creating?'Creating…':'Create monthly draft'}</button>}
      {data?.hasDraft&&<button type="button" className="button" disabled={loading||creating} onClick={reload}>Refresh records</button>}
    </header>
    {selected&&<div className="arts-assets-filters">
      <Field label="Payroll month"><input type="month" value={month||selected.month} max={selected.today.slice(0,7)}
        disabled={creating} onChange={event=>{
          if(payrollMonthValid(event.target.value)){setMonth(event.target.value);resetList()}
        }}/></Field>
      {!!selected.campuses.length&&<Field label="Payroll campus">
        <select value={campus||selected.campusId||''} disabled={creating} onChange={event=>{
          setCampus(event.target.value);resetList();
        }}>
          {selected.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      <Field label="Find staff"><input type="search" maxLength={100} value={query} placeholder="Name or role"
        onChange={event=>{setQuery(event.target.value);resetList()}}/></Field>
    </div>}
    {message&&<p role="status" className="arts-assets-message">{message}</p>}
    {(error||createError)&&<p role="alert" className="error">{error||createError}{' '}
      <button type="button" className="text-button" onClick={()=>{
        setCreateError('');setMonth('');setCampus('');setPage(0);reload();
      }}>Reload payroll</button></p>}
    {loading&&!data&&<p role="status" className="arts-assets-message">Loading payroll…</p>}
    {data&&!data.campusId&&<p className="arts-assets-message">Ask your School Admin to assign you to a campus.</p>}
    {data?.campusId&&!data.hasDraft&&<p className="arts-assets-message">This campus has no draft for the selected month.</p>}
    {data?.hasDraft&&<div className="hr-payroll-summary">
      <div><Badge tone="sand">Draft</Badge><strong>{money(data.totalPaise)}</strong>
        <span>Draft total for {data.entries} {data.entries===1?'staff member':'staff members'}</span></div>
      <p>{data.workdays} school workdays through {dateLabel(data.through,{day:'numeric',month:'short',year:'numeric'})}.
        {' '}Attendance uses the current school calendar. Pay adjustments are entered manually.</p>
      {!data.calendarReady&&<p>Ask School Admin to set the working week so attendance days can be counted.</p>}
    </div>}
    {data?.hasDraft&&!data.records.length&&<p className="arts-assets-message">
      {search?'No staff match this search.':page?'No more staff on this page.':'No staff records for this campus and month.'}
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
          <button type="button" className="button" disabled={loading||creating} aria-label={'Edit payroll amounts for '+staff.name}
            onClick={()=>setEditing(staff)}>{staff.grossPaise===null?'Enter amounts':'Edit amounts'}</button>
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editing&&data?.campusId&&<PayrollAmountEditor workspaceId={workspaceId} campus={data.campusId} month={data.month} staff={editing}
      onClose={()=>setEditing(undefined)} onReload={()=>{setEditing(undefined);reload()}} onSaved={action=>{
        setEditing(undefined);setMessage(action==='clear'?'Payroll amounts cleared.':'Draft payroll amounts saved.');reload();
      }}/>}
  </section>;
}

function PayrollAmountEditor({workspaceId,campus,month,staff,onClose,onReload,onSaved}:{
  workspaceId:string;campus:string;month:string;staff:PayrollStaff;onClose:()=>void;onReload:()=>void;
  onSaved:(action:'save'|'clear')=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<{message:string;reload?:boolean}>();
  const dismiss=()=>{if(!busy)onClose()};
  const fieldAmount=(paise:number|null)=>paise===null?'':(paise/100).toFixed(2);

  async function save(action:'save'|'clear',amounts?:PayrollAmounts) {
    if(busy)return;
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

  return <Modal title="Edit draft payroll" className="arts-asset-editor hr-payroll-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit} onInput={()=>{if(error&&!error.reload)setError(undefined)}}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{staff.name}</strong>{' · '+dateLabel(month+'-01',{month:'long',year:'numeric'})}</p>
        <AttendanceCounts staff={staff}/>
        <Field label="Base monthly pay (₹)"><input inputMode="decimal" name="gross" required maxLength={10}
          defaultValue={fieldAmount(staff.grossPaise)}/></Field>
        <Field label="Other earnings (₹)"><input inputMode="decimal" name="extras" maxLength={10} defaultValue={fieldAmount(staff.extrasPaise)}/></Field>
        <Field label="Manual deductions (₹)"><input inputMode="decimal" name="deductions" maxLength={10}
          defaultValue={fieldAmount(staff.deductionsPaise)}/></Field>
        <p className="arts-asset-context">Draft pay equals base pay plus other earnings minus deductions.</p>
      </fieldset>
      {error&&<p role="alert" className="error">{error.message}{error.reload&&<>{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload draft</button></>}</p>}
      <div className="arts-asset-form-actions">
        {staff.grossPaise!==null&&<button type="button" className="text-button danger-text" disabled={busy}
          onClick={()=>void save('clear')}>Clear amounts</button>}
        <button type="button" className="button" disabled={busy} onClick={dismiss}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':'Save amounts'}</button>
      </div>
    </form>
  </Modal>;
}
