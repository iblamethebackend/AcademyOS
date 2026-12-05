'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import {
  passwordResetFilters,passwordResetOutcomes,passwordResetReasons,
  type PasswordResetPage,type PasswordResetRequest,type PasswordResetReview,
} from '@/features/it/lib/it-password-reset-requests';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicRequest,useAcademicResource,type AcademicRequest} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './it-password-reset-requests.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/it/password-reset-requests';

function saveRequest(workspaceId:string,values:Record<string,unknown>,request:AcademicRequest=academicRequest) {
  return request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({workspaceId,...values})});
}

function RequestStatus({record}:{record:PasswordResetRequest}) {
  return <Badge tone={record.resolvedAt?'sage':record.reviewedAt?'sand':'neutral'}>
    {record.resolvedAt?'Resolved':record.reviewedAt?'In review':'Submitted'}
  </Badge>;
}

function RequestDates({record,timezone}:{record:PasswordResetRequest;timezone:string}) {
  const date=dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:timezone});
  return <>
    <p>Submitted <time dateTime={record.createdAt}>{date.format(new Date(record.createdAt))}</time></p>
    {record.resolvedAt && <p>Resolved <time dateTime={record.resolvedAt}>{date.format(new Date(record.resolvedAt))}</time></p>}
    {record.outcome && <p>{passwordResetOutcomes[record.outcome]}</p>}
  </>;
}

export function PasswordResetHelp({workspaceId}:{workspaceId:string}) {
  const [open,setOpen]=useState(false);
  return <details className="it-reset-help" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Password reset help</summary>
    {open && <MyRequests key={workspaceId} workspaceId={workspaceId}/>}
  </details>;
}

function MyRequests({workspaceId}:{workspaceId:string}) {
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState<{message:string;failed:boolean}>();
  const idempotency=useRef<{id:string;campus:string;reason:string}|null>(null);
  const params=new URLSearchParams({workspaceId,view:'mine',page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<PasswordResetPage>(endpoint+'?'+params);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values=new FormData(event.currentTarget);
    const campus=String(values.get('campus')??''),reason=String(values.get('reason')??'');
    if (idempotency.current?.campus!==campus || idempotency.current.reason!==reason) {
      idempotency.current={id:crypto.randomUUID(),campus,reason};
    }
    setBusy(true);setFeedback(undefined);
    try {
      await saveRequest(workspaceId,{id:idempotency.current.id,action:'submit',campusId:campus,reason});
      idempotency.current=null;
      setPage(0);reload();
      setFeedback({message:'Request sent to School IT.',failed:false});
    } catch (caught) {
      setFeedback({message:caught instanceof Error?caught.message:'The request could not be sent.',failed:true});
      reload();
    } finally {setBusy(false)}
  }

  return <div className="it-reset-my">
    {loading && <p role="status">Loading your requests…</p>}
    {error && <p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button>
    </p>}
    {data && (data.pending>0?<p>You have an open request. Its status appears below.</p>
      :data.campuses.length>0?<form onSubmit={submit} aria-label="Request password reset help">
        <fieldset disabled={busy}>
          <Field label="Campus"><select name="campus" required defaultValue={data.campuses.length===1?data.campuses[0].id:''}>
            <option value="">Choose a campus</option>
            {data.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>
          <Field label="Reason"><select name="reason" required defaultValue="">
            <option value="">Choose a reason</option>
            {Object.entries(passwordResetReasons).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <button type="submit" className="button primary">{busy?'Sending…':'Send request to School IT'}</button>
        </fieldset>
      </form>:<p>Ask School Admin to assign you to a campus before requesting help.</p>)}
    {feedback && <p role={feedback.failed?'alert':'status'} className={feedback.failed?'error':undefined}>{feedback.message}</p>}
    {!!data?.records.length && <ul className="arts-assets-list" aria-label="Your password reset requests">
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main"><h3>{passwordResetReasons[record.reason]}</h3>
          <p>{record.campusName}</p><RequestDates record={record} timezone={data.timezone}/>
        </div>
        <RequestStatus record={record}/>
      </li>)}
    </ul>}
    <Pagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
  </div>;
}

export function ItPasswordResetQueue({workspaceId}:{workspaceId:string}) {
  const id=useId();
  const [campus,setCampus]=useState('');
  const [filter,setFilter]=useState<keyof typeof passwordResetFilters>('open');
  const [page,setPage]=useState(0);
  const [action,setAction]=useState<{kind:'review'|'resolve';record:PasswordResetReview}>();
  const [notice,setNotice]=useState('');
  const params=new URLSearchParams({workspaceId,view:'queue',filter,page:String(page)});
  if (campus) params.set('campus',campus);
  const {data,error,loading,reload}=useAcademicResource<PasswordResetPage<PasswordResetReview>>(endpoint+'?'+params);
  const campuses=data?.campuses??[];

  return <section id="it-password-reset-requests" className="arts-assets it-reset-queue" aria-labelledby={id}>
    <header className="arts-assets-heading">
      <h2 id={id}>Password reset requests</h2>
      {data && <Badge tone={data.pending?'sand':'neutral'}>{data.pending} open</Badge>}
    </header>
    <div className="arts-assets-filters">
      <select aria-label="Request status" value={filter} onChange={event=>{
        setFilter(event.target.value as typeof filter);setPage(0);setNotice('');
      }}>
        {Object.entries(passwordResetFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
      <select aria-label="Password reset campus" value={campus} onChange={event=>{
        setCampus(event.target.value);setPage(0);setNotice('');
      }}>
        <option value="">All assigned campuses</option>
        {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    {loading && <p className="arts-assets-message" role="status">Loading password reset requests…</p>}
    {error && <p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button>
    </p>}
    {notice && <p className="arts-assets-message" role="status">{notice}</p>}
    {data && (data.records.length>0?<ul className="arts-assets-list" aria-label={passwordResetFilters[filter]}>
      {data.records.map(record=><li className="arts-asset-row" key={record.id}>
        <div className="arts-asset-main">
          <h3>{record.requesterName}</h3>
          <p>{record.requesterEmail}</p>
          <p>{record.campusName} · {passwordResetReasons[record.reason]}</p>
          <RequestDates record={record} timezone={data.timezone}/>
        </div>
        <div className="arts-asset-controls">
          <RequestStatus record={record}/>
          {!record.resolvedAt && <button type="button" className="button" onClick={()=>{
            setNotice('');setAction({kind:record.reviewedAt?'resolve':'review',record});
          }}>{record.reviewedAt?'Resolve request':'Review request'}</button>}
        </div>
      </li>)}
    </ul>:<p className="arts-assets-message">{!campuses.length?'Ask School Admin to assign you to a campus.'
      :page>0?'There are no more requests on this page.':filter==='resolved'?'No resolved requests.':'No open requests.'}</p>)}
    <Pagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {action && <ReviewRequest key={action.record.id} workspaceId={workspaceId} action={action} onClose={()=>setAction(undefined)}
      onRefresh={()=>{setAction(undefined);reload()}} onSaved={()=>{
        setAction(undefined);
        setNotice(action.kind==='review'?'Request marked in review.':'Request resolved.');
        reload();
      }}/>}
  </section>;
}

function ReviewRequest({workspaceId,action,onClose,onRefresh,onSaved}:{
  workspaceId:string;action:{kind:'review'|'resolve';record:PasswordResetReview};
  onClose:()=>void;onRefresh:()=>void;onSaved:()=>void;
}) {
  const request=useAcademicRequest();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {kind,record}=action;

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const outcome=new FormData(event.currentTarget).get('outcome');
    setBusy(true);setError('');
    try {
      await saveRequest(workspaceId,{id:record.id,action:kind,outcome},request);
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The request could not be updated.');
    } finally {setBusy(false)}
  }

  return <Modal title={kind==='review'?'Review password reset request':'Resolve password reset request'} eyebrow=""
    className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{record.requesterName}</strong> · {record.requesterEmail}</p>
        <p className="arts-asset-context">{record.campusName} · {passwordResetReasons[record.reason]}</p>
        {kind==='resolve' && <>
          <p className="arts-asset-context">Record how you handled the request. Passwords are changed through the account provider.</p>
          <Field label="Outcome"><select name="outcome" required defaultValue="">
            <option value="">Choose an outcome</option>
            {Object.entries(passwordResetOutcomes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
        </>}
        {error && <p role="alert" className="error">{error}{' '}
          <button type="button" className="text-button" onClick={onRefresh}>Refresh queue</button>
        </p>}
        <div className="arts-asset-form-actions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit">{busy?'Saving…':kind==='review'?'Mark in review':'Confirm resolution'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
