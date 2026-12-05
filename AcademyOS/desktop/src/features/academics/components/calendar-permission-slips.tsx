'use client';

import {useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  permissionLabels,permissionSlipLimit,permissionTones,
  type FamilyPermissionSlip,type PermissionDecision,type PermissionRegister,type PermissionStatus,
} from '@/features/academics/lib/permission-slips';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './calendar-permission-slips.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const staffEndpoint='/api/staff/permission-slips';
const familyEndpoint='/api/family/permission-slips';
const dateFormat={day:'numeric',month:'short',year:'numeric'} as const;
const filters=['pending','approved','declined','all'] as const;

function ResponseBadge({status}:{status:PermissionStatus}) {
  return <Badge tone={permissionTones[status]}>{permissionLabels[status]}</Badge>;
}

function PermissionPages({page,hasMore,loading,onChange}:{
  page:number;hasMore:boolean;loading:boolean;onChange:(page:number)=>void;
}) {
  if (!page&&!hasMore) return null;
  return <div className="permission-slip-actions">
    <button className="button" type="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={!hasMore||page===10000||loading} onClick={()=>onChange(page+1)}>Next</button>
  </div>;
}

export function CalendarPermissionSlipDialog({workspaceId,event,title,returnFocus,onClose}:{
  workspaceId:string;event:string;title:string;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;
}) {
  const [status,setStatus]=useState<(typeof filters)[number]>('pending');
  const [page,setPage]=useState(0);
  const [edit,setEdit]=useState<PermissionRegister>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const resource=useAcademicResource<PermissionRegister>(
    staffEndpoint+'?'+new URLSearchParams({workspaceId,event,status,page:String(page)}),true,
  );
  const data=resource.data;
  const form=edit??(data?.canEdit&&!data.slip&&data.classes.length?data:undefined);

  async function save(submit:FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    if (!form||busy) return;
    const fields=new FormData(submit.currentTarget);
    const classIds=fields.getAll('class');
    const instructions=String(fields.get('instructions')??'').trim();
    if (!classIds.length||!instructions) {
      setError('Select at least one class and enter instructions for families.');
      return;
    }
    setBusy(true);setError('');setNotice('');
    try {
      await academicRequest(staffEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,event,eventRevision:form.eventRevision,expected:form.slip?.revision??0,
        classIds,instructions,dueOn:fields.get('dueOn'),
      })});
      setEdit(undefined);
      setStatus('pending');
      setPage(0);
      setNotice(form.slip?'Permission slip saved.':'Permission slip published.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The permission slip could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title="Permission slip" eyebrow="" className="permission-slip-dialog" returnFocus={returnFocus}
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <div className="modal-body permission-slip-body" data-ph-no-capture data-ph-no-record>
      <div className="permission-slip-summary">
        <h3>{data?.title??title}</h3>
        {data&&<p>{dateLabel(data.date,dateFormat)}</p>}
      </div>
      {resource.loading&&!data&&<p role="status">Loading permission slip…</p>}
      {resource.error&&<p role="alert" className="error">{resource.error} <button className="text-button" type="button"
        onClick={resource.reload}>Retry</button></p>}
      {notice&&<p role="status">{notice}</p>}
      {form?<form className="permission-slip-body" onSubmit={save}>
        <fieldset className="permission-slip-classes" disabled={busy}>
          <legend>Classes</legend>
          {form.classes.map(group=><label key={group.id}>
            <input type="checkbox" name="class" value={group.id} defaultChecked={form.slip?.classIds.includes(group.id)}/>
            {group.name}
          </label>)}
        </fieldset>
        <Field label="Instructions for families"><textarea name="instructions" required maxLength={permissionSlipLimit}
          rows={4} defaultValue={form.slip?.instructions??''} disabled={busy}/></Field>
        <Field label="Reply by"><input type="date" name="dueOn" required min={form.today} max={form.date}
          defaultValue={form.slip?.dueOn && form.slip.dueOn>=form.today?form.slip.dueOn:form.date} disabled={busy}/></Field>
        {form.slip&&<p>Changes to the slip or event ask families to respond again.</p>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          {edit&&<button className="button" type="button" disabled={busy}
            onClick={()=>{setEdit(undefined);setError('');resource.reload()}}>Back to responses</button>}
          <button className="button primary" type="submit" disabled={busy||resource.loading}>
            {busy?'Saving…':form.slip?'Save and ask again':'Publish slip'}
          </button>
        </div>
      </form>:data&&(!data.slip?<p>{data.canEdit?'Add classes for this event’s campus before publishing a slip.':'This event has ended.'}</p>:<>
        <div className="permission-slip-heading">
          <p>Reply by <time dateTime={data.slip.dueOn}>{dateLabel(data.slip.dueOn,dateFormat)}</time></p>
          {data.canEdit&&data.classes.length>0&&<button className="button" type="button" disabled={resource.loading}
            onClick={()=>{setEdit(data);setError('');setNotice('')}}>Edit slip</button>}
        </div>
        <div className="permission-slip-actions" role="group" aria-label="Filter responses">
          {filters.map(filter=><button key={filter} className={'button'+(filter===status?' primary':'')} type="button"
            aria-pressed={filter===status} onClick={()=>{setPage(0);setStatus(filter)}}>
            {filter==='all'?'All':permissionLabels[filter]+' '+data.counts[filter]}
          </button>)}
        </div>
        {resource.loading&&<AppLoading label="Updating responses…"/>}
        {!!data.records.length?<ul className="permission-slip-list">
          {data.records.map(row=><li key={row.id} className="permission-slip-heading">
            <div><strong>{row.name}</strong><p>{[row.className,row.reference].filter(Boolean).join(' · ')}</p></div>
            <ResponseBadge status={row.status}/>
          </li>)}
        </ul>:!resource.loading&&<p>{status==='all'?'No students in the selected classes.':'No '+status+' responses.'}</p>}
        <PermissionPages page={page} hasMore={data.hasMore} loading={resource.loading} onChange={setPage}/>
      </>)}
    </div>
  </Modal>;
}

export function FamilyPermissionSlips({link,child}:{link:string;child:string}) {
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<FamilyPermissionSlip>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const button=useRef<HTMLButtonElement>(null);
  const resource=useAcademicResource<{records:FamilyPermissionSlip[];hasMore:boolean}>(
    familyEndpoint+'?'+new URLSearchParams({link,page:String(page)}),true,
  );
  const data=resource.data;

  async function respond(decision:PermissionDecision) {
    if (!selected||!selected.canRespond||busy) return;
    setBusy(true);setError('');setNotice('');
    try {
      await academicRequest(familyEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        link,event:selected.id,eventRevision:selected.eventRevision,slipRevision:selected.slipRevision,
        responseRevision:selected.responseRevision,decision,
      })});
      setNotice('Participation '+decision+' for '+child+'.');
      setSelected(undefined);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The response could not be saved.');
    } finally {setBusy(false)}
  }

  return <section id="family-permission-slips" className="family-panel permission-slip-panel" aria-labelledby="family-permission-slips-title"
    data-ph-no-capture data-ph-no-record>
    <h2 id="family-permission-slips-title">Permission slips</h2>
    {notice&&<p role="status">{notice}</p>}
    {resource.loading&&!data&&<AppLoading label="Loading permission slips…"/>}
    {resource.error&&<p role="alert" className="error">{resource.error} <button className="text-button" type="button"
      onClick={resource.reload}>Retry</button></p>}
    {data&&(data.records.length?<ul className="permission-slip-list">
      {data.records.map(slip=><li key={slip.id}>
        <div className="permission-slip-heading">
          <div><h3>{slip.title}</h3><p>{dateLabel(slip.date,dateFormat)}</p></div>
          <ResponseBadge status={slip.status}/>
        </div>
        <div className="permission-slip-heading">
          <p>{slip.canRespond?'Reply by '+dateLabel(slip.dueOn,dateFormat):'Responses closed'}</p>
          <button className="button" type="button" disabled={resource.loading}
            aria-label={'View permission slip for '+slip.title}
            onClick={event=>{button.current=event.currentTarget;setError('');setSelected(slip)}}>View slip</button>
        </div>
      </li>)}
    </ul>:<p>No permission slips for {child}.</p>)}
    {data&&<PermissionPages page={page} hasMore={data.hasMore} loading={resource.loading} onChange={setPage}/>}
    {selected&&<Modal title={selected.title} eyebrow="" returnFocus={button} className="permission-slip-dialog" closeOnBackdrop={!busy}
      onClose={()=>{if(!busy){setSelected(undefined);if(error)resource.reload()}}}>
      <div className="modal-body permission-slip-body" data-ph-no-capture data-ph-no-record>
        <div className="permission-slip-summary">
          <p>{[dateLabel(selected.date,dateFormat),selected.startsAt,selected.location].filter(Boolean).join(' · ')}</p>
          <p>Permission for <strong>{child}</strong></p>
        </div>
        <p className="permission-slip-instructions">{selected.instructions}</p>
        <div className="permission-slip-heading">
          <p>{selected.canRespond?'Reply by '+dateLabel(selected.dueOn,dateFormat):'Responses closed'}</p>
          <ResponseBadge status={selected.status}/>
        </div>
        {error&&<p role="alert" className="error">{error}</p>}
        {selected.canRespond&&<div className="form-actions">
          <button type="button" className="button" disabled={busy||selected.status==='declined'}
            onClick={()=>void respond('declined')}>Decline participation</button>
          <button type="button" className="button primary" disabled={busy||selected.status==='approved'}
            onClick={()=>void respond('approved')}>Approve participation</button>
          {busy&&<span role="status">Saving response…</span>}
        </div>}
      </div>
    </Modal>}
  </section>;
}
