'use client';

import { AppEmpty, AppError, AppLoading, AppSection, AppToast } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {leaveKinds,leaveStatuses,type HrPage,type HrStaffRecord,type LeaveBalance,type LeaveRequest} from '@/features/hr/lib/hr';
import {dateLabel} from '@/features/teacher/lib/model';
import {HrAppraisals} from './hr-appraisals';
import {HrDocuments} from './hr-documents';
import {HrStaffExits} from './hr-staff-exits';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr';
const dateText=(date:string)=>dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
const available=(balance:LeaveBalance)=>balance.entitled-balance.used-balance.pending;
const defaults={profile:'Edit staff profile',balance:'Set leave entitlement',request:'Request leave',
  withdraw:'Withdraw request',approve:'Approve leave',decline:'Decline leave'};
type Editor =
  | {action:'profile';staff:HrStaffRecord}
  | {action:'balance';staff:HrStaffRecord;balance:LeaveBalance;periodStart:string}
  | {action:'request';id:string;campuses:HrPage<LeaveRequest>['campuses'];balances:LeaveBalance[];start:string;end:string}
  | {action:'withdraw'|'approve'|'decline';request:LeaveRequest};
type View='mine'|'hr_history'|'principal'|'director';

function HrFeedback({message,error,onRetry,loading}:{message:string;error?:string;onRetry:()=>void;loading:boolean}) {
  return <>
    <AppToast message={message||undefined}/>
    {loading&&<AppLoading label="Loading HR records…"/>}
    {error&&<AppError message={error} onRetry={onRetry}/>}
  </>;
}

export function HrRegister({workspaceId}:{workspaceId:string}) {
  const [documentStaff,setDocumentStaff]=useState<Pick<HrStaffRecord,'id'|'name'>>();
  const [appraisalStaff,setAppraisalStaff]=useState<Pick<HrStaffRecord,'id'|'name'>>();
  const [exitingStaff,setExitingStaff]=useState<Pick<HrStaffRecord,'id'|'name'>>();
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<HrPage<HrStaffRecord>>(
    endpoint+'?'+new URLSearchParams({workspaceId,view:'register',q:search,page:String(page)}),true,
  );
  const {data}=resource;
  return <>
    <AppSection id="hr-register" className="arts-assets hr-register" title="Staff register"
      description="Manage work details and leave entitlements at your assigned campuses.">
    <div className="app-toolbar">
      <input type="search" aria-label="Search staff" placeholder="Name, email, role or designation" maxLength={100}
        value={query} onChange={event=>{setQuery(event.target.value);setPage(0);setMessage('')}}/>
    </div>
    <HrFeedback message={message} error={resource.error} onRetry={resource.reload} loading={resource.loading&&!data}/>
    {data&&!data.records.length&&<AppEmpty compact title={data.campuses.length?'No matching staff':'No campus assigned'}>{data.campuses.length
      ?'No staff match this search.':'Ask your School Admin to assign you to a campus.'}</AppEmpty>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Staff register">
      {data.records.map(staff=><li className="arts-asset-row" key={staff.id}>
        <div className="arts-asset-main">
          <h3>{staff.name}</h3>
          <p>{staff.role}{staff.designation&&staff.designation!==staff.role?' · '+staff.designation:''} · {staff.campuses.join(', ')}</p>
          <p>{[staff.email,staff.department,staff.workPhone,staff.joinedOn&&'Joined '+dateText(staff.joinedOn)].filter(Boolean).join(' · ')}</p>
          {data.periodStart&&data.periodEnd&&<details className="transport-details">
            <summary>Leave balances</summary>
            <p>{dateText(data.periodStart)} – {dateText(data.periodEnd)}</p>
            <ul>{staff.balances.map(balance=><li key={balance.kind}>
              {leaveKinds[balance.kind]} · {available(balance)} available of {balance.entitled} · {balance.used} used · {balance.pending} pending{' '}
              <button type="button" className="text-button" aria-label={'Set '+leaveKinds[balance.kind].toLowerCase()+' entitlement for '+staff.name}
                onClick={()=>setEditor({action:'balance',staff,balance,periodStart:data.periodStart!})}>Set entitlement</button>
            </li>)}</ul>
          </details>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={staff.status==='Active'?'sage':'neutral'}>{staff.status}</Badge>
          <button type="button" className="button" aria-label={'Edit staff profile for '+staff.name}
            onClick={()=>setEditor({action:'profile',staff})}>Edit profile</button>
          <a href="#hr-documents" className="text-button" aria-label={'Documents for '+staff.name}
            onClick={()=>setDocumentStaff({id:staff.id,name:staff.name})}>Documents</a>
          <a href="#hr-appraisals" className="text-button" aria-label={'Appraisals for '+staff.name}
            onClick={()=>setAppraisalStaff({id:staff.id,name:staff.name})}>Appraisals</a>
          <a href="#hr-staff-exits" className="text-button" aria-label={'Exits for '+staff.name}
            onClick={()=>setExitingStaff({id:staff.id,name:staff.name})}>Exits</a>
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {editor&&<HrEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)}
      onSaved={()=>{setEditor(undefined);setMessage('Staff record saved.');resource.reload()}}/>}
    </AppSection>
    <div className="dept-grid hr-records">
      <HrDocuments key={documentStaff?'documents:'+documentStaff.id:'documents'} workspaceId={workspaceId}
        staff={documentStaff} onClearSelection={()=>setDocumentStaff(undefined)}/>
      <HrAppraisals key={'appraisals:'+(appraisalStaff?.id??'all')} workspaceId={workspaceId}
        staff={appraisalStaff} onClearSelection={()=>setAppraisalStaff(undefined)}/>
      <HrStaffExits key={'exits:'+(exitingStaff?.id??'all')} workspaceId={workspaceId}
        staff={exitingStaff} onClearSelection={()=>setExitingStaff(undefined)}/>
    </div>
  </>;
}

export function StaffLeave({workspaceId,view='mine'}:{workspaceId:string;view?:View}) {
  const mine=view==='mine';
  const hrHistory=view==='hr_history';
  const [filter,setFilter]=useState(mine||hrHistory?'all':'pending');
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<HrPage<LeaveRequest>>(
    endpoint+'?'+new URLSearchParams({workspaceId,view,filter,page:String(page)}),true,
  );
  const {data}=resource;
  const title=mine?'My leave':hrHistory?'Staff leave':'Leave approvals';
  const id=mine?'staff-leave':hrHistory?'hr-leave':'leave-approvals';
  const balances=data?.balances.filter(balance=>available(balance)>0)??[];
  return <section id={id} className="arts-assets" aria-labelledby={id+'-title'}>
    <header className="arts-assets-heading">
      <div><h2 id={id+'-title'}>{title}</h2><p>{mine?'Check your balance and follow your leave requests.'
        :view==='director'?'Review leave requests from Principals.'
        :hrHistory?'Track leave dates and decisions at your assigned campuses.'
        :'Review leave requests for your assigned campuses.'}</p></div>
      {mine&&!!balances.length&&!!data?.campuses.length&&data.periodStart&&data.periodEnd&&
        <button type="button" className="button primary" onClick={()=>setEditor({
          action:'request',id:crypto.randomUUID(),campuses:data.campuses,balances,start:data.periodStart!,end:data.periodEnd!,
        })}>Request leave</button>}
    </header>
    {mine&&data&&<div className="arts-assets-message">
      {data.periodStart&&data.periodEnd?<p>Leave year {dateText(data.periodStart)} – {dateText(data.periodEnd)}</p>
        :<p>Ask your School Admin to set the academic year.</p>}
      {!data.campuses.length&&<p>Ask your School Admin to assign you to a campus before requesting leave.</p>}
      {!!data.balances.length&&<dl className="leave-balance-strip" aria-label="Leave balance">
        {data.balances.map(balance=><div key={balance.kind}>
          <dt>{leaveKinds[balance.kind]}</dt>
          <dd>{available(balance)} <span>{available(balance)===1?'day':'days'} left</span></dd>
          <dd><small>of {balance.entitled} · {balance.used} used · {balance.pending} pending</small></dd>
        </div>)}
      </dl>}
      {data.periodStart&&data.periodEnd&&data.campuses.length>0&&!balances.length&&
        <p>Contact HR if your leave entitlement needs to be added or updated.</p>}
    </div>}
    {!mine&&<div className="arts-assets-filters"><select aria-label="Leave request status" value={filter}
      onChange={event=>{setFilter(event.target.value);setPage(0)}}>
      <option value="pending">Awaiting approval</option><option value="all">All requests</option>
    </select></div>}
    <HrFeedback message={message} error={resource.error} onRetry={resource.reload} loading={resource.loading&&!data}/>
    {data&&!data.records.length&&<p className="arts-assets-message">{filter==='pending'?'No leave requests awaiting approval.':'No leave requests yet.'}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label={title}>
      {data.records.map(request=><li key={request.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{mine?leaveKinds[request.kind]:request.staffName+' · '+leaveKinds[request.kind]}</h3>
          <p>{request.campus} · {dateText(request.startsOn)}{request.startsOn!==request.endsOn?' – '+dateText(request.endsOn):''}
            {' · '+request.days+(request.days===1?' school day':' school days')}</p>
          {request.reason&&<p>{request.reason}</p>}
          {request.decisionNote&&<p><strong>Decision note</strong>{' '}{request.decisionNote}</p>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={request.status==='approved'?'sage':request.status==='pending'?'sand':request.status==='declined'?'rose':'neutral'}>
            {leaveStatuses[request.status]}
          </Badge>
          {!hrHistory&&request.status==='pending'&&(mine
            ?<button type="button" className="button" onClick={()=>setEditor({action:'withdraw',request})}>Withdraw</button>
            :<><button type="button" className="button" onClick={()=>setEditor({action:'decline',request})}>Decline</button>
              <button type="button" className="button primary" onClick={()=>setEditor({action:'approve',request})}>Approve</button></>)}
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {editor&&<HrEditor workspaceId={workspaceId} editor={editor} onClose={()=>setEditor(undefined)} onSaved={()=>{
      setEditor(undefined);setMessage(editor.action==='request'?'Leave request submitted.':'Leave request updated.');
      if(editor.action==='request')setPage(0);
      resource.reload();
    }}/>}
  </section>;
}

function HrEditor({workspaceId,editor,onClose,onSaved}:{workspaceId:string;editor:Editor;onClose:()=>void;onSaved:()=>void}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {action}=editor;
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const context=editor.action==='profile'?{memberId:editor.staff.id,revision:editor.staff.revision}
      :editor.action==='balance'?{memberId:editor.staff.id,revision:editor.balance.revision,kind:editor.balance.kind,
        periodStart:editor.periodStart,entitled:Number(fields.entitled)}
      :editor.action==='request'?{id:editor.id}
      :{id:editor.request.id,revision:editor.request.revision,reviewer:editor.request.reviewer};
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,...context,action,workspaceId})});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save the HR record.');
    } finally {setBusy(false)}
  }
  const onDismiss=()=>{if(!busy)onClose()};
  return <Modal title={defaults[action]} eyebrow="" className="arts-asset-editor" onClose={onDismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {editor.action==='profile'&&<>
          <p className="arts-asset-context">{editor.staff.name}</p>
          <Field label="Designation"><input name="designation" maxLength={100} defaultValue={editor.staff.designation}/></Field>
          <Field label="Work phone"><input name="workPhone" type="tel" maxLength={32} defaultValue={editor.staff.workPhone}/></Field>
          <Field label="Joining date"><input name="joinedOn" type="date" defaultValue={editor.staff.joinedOn??''}/></Field>
        </>}
        {editor.action==='balance'&&<>
          <p className="arts-asset-context">{editor.staff.name} · {leaveKinds[editor.balance.kind]}</p>
          <Field label="Entitlement in days"><input name="entitled" type="number" required step="1" max={366}
            min={editor.balance.used+editor.balance.pending} defaultValue={editor.balance.entitled}/></Field>
          <p className="arts-asset-context">{editor.balance.used} approved · {editor.balance.pending} pending</p>
        </>}
        {editor.action==='request'&&<>
          <Field label="Campus"><select name="campus" defaultValue={editor.campuses.length===1?editor.campuses[0].id:''} required>
            <option value="">Choose a campus</option>
            {editor.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>
          <Field label="Leave type"><select name="kind">{editor.balances.map(balance=><option key={balance.kind} value={balance.kind}>
            {leaveKinds[balance.kind]} · {available(balance)} available
          </option>)}</select></Field>
          <div className="arts-asset-fields">
            <Field label="First day"><input name="startsOn" type="date" min={editor.start} max={editor.end} required/></Field>
            <Field label="Last day"><input name="endsOn" type="date" min={editor.start} max={editor.end} required/></Field>
          </div>
          <p className="arts-asset-context">Only school working days count. Pending requests reserve those days.</p>
          <Field label="Reason"><input name="reason" required maxLength={500}/></Field>
        </>}
        {'request' in editor&&<>
          <p className="arts-asset-context">{editor.request.staffName} · {leaveKinds[editor.request.kind]} · {editor.request.days}
            {editor.request.days===1?' school day':' school days'}</p>
          {editor.action==='withdraw'?<p>Withdrawing will release the days reserved for this request.</p>:
            <Field label={editor.action==='decline'?'Reason for declining':'Decision note (optional)'}>
              <input name="note" maxLength={300} required={editor.action==='decline'}/>
            </Field>}
        </>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" onClick={onDismiss} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':action==='request'?'Submit request':
          action==='balance'||action==='profile'?'Save':defaults[action]}</button>
      </div>
    </form>
  </Modal>;
}
