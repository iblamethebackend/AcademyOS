'use client';

import {useState,type FormEvent} from 'react';
import {
  safetyChecks,safetyKinds,safetyOutcomes,safetyViews,
  type SafetyAction,type SafetyAudit,type SafetyFinding,type SafetyPage,type SafetySummary,
} from '@/features/facilities/lib/facilities-safety';
import {dateLabel} from '@/features/teacher/lib/model';
import {FacilitiesError} from './facilities';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './facilities.css';
import './facilities-safety.css';

const endpoint='/api/staff/facilities/safety';
type View=keyof typeof safetyViews;
type Editor =
  | {action:'schedule';id:string}
  | {action:'reschedule'|'cancel'|'complete';audit:SafetyAudit}
  | {action:'resolve';audit:SafetyAudit;finding:SafetyFinding};
const labels:Record<SafetyAction,string>={
  schedule:'Schedule audit',reschedule:'Reschedule audit',cancel:'Cancel audit',complete:'Record results',resolve:'Close corrective action',
};
const feedback:Record<SafetyAction,string>={
  schedule:'Audit scheduled.',reschedule:'Audit rescheduled.',cancel:'Audit cancelled.',complete:'Audit results recorded.',
  resolve:'Corrective action closed.',
};
const displayDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);

function auditUrl(workspaceId:string,view:View|'summary',page=0,campus?:string) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,page:String(page),...(campus?{campus}:{})});
}

export function FacilitiesSafetyAudits({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<View>('schedule');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const resource=useAcademicResource<SafetyPage<SafetyAudit>>(auditUrl(workspaceId,view,page,campus),true);
  const {data}=resource;

  function saved(action:SafetyAction) {
    const next=action==='schedule'?'schedule':action==='complete'?'history':view;
    setEditor(undefined);
    setMessage(feedback[action]);
    setView(next);
    setPage(0);
    resource.reload();
  }

  return <section id="facilities-safety" className="arts-assets safety-audits" aria-labelledby="facilities-safety-title">
    <header className="arts-assets-heading">
      <div><h2 id="facilities-safety-title">Safety audits</h2><p>Schedule site checks and track corrective actions by campus.</p></div>
      {!!data?.campuses.length&&<button type="button" className="button primary"
        onClick={()=>setEditor({action:'schedule',id:crypto.randomUUID()})}>Schedule audit</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Safety audit views">
      {(Object.keys(safetyViews) as View[]).map(option=><button type="button" key={option} className="button" aria-pressed={view===option}
        onClick={()=>{setView(option);setPage(0);setMessage('')}}>{safetyViews[option]}</button>)}
    </nav>
    {!!data?.campuses.length&&<div className="arts-assets-filters">
      <select value={campus} aria-label="Safety audit campus" onChange={event=>{setCampus(event.target.value);setPage(0);setMessage('')}}>
        <option value="">All assigned campuses</option>
        {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>}
    <AppToast message={message||undefined}/>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&!data&&<AppLoading label="Loading safety audits…"/>}
    {data&&data.records.length>0&&<ul className="arts-assets-list" aria-label={safetyViews[view]}>
      {data.records.map(audit=><li key={audit.id} className="arts-asset-row safety-audit-row">
        <div className="arts-asset-main">
          <h3>{safetyKinds[audit.kind]} <small>{audit.location}</small></h3>
          <p>{data.campuses.find(item=>item.id===audit.campusId)?.name} · Due {displayDate(audit.dueOn)}</p>
          {audit.completedOn&&<p>Completed {displayDate(audit.completedOn)}</p>}
          {audit.cancellationReason&&<p className="facilities-note">{audit.cancellationReason}</p>}
        </div>
        <div className="arts-asset-controls">
          {audit.status==='scheduled'?<>
            <Badge tone={audit.dueOn<=data.today?'sand':'neutral'}>
              {audit.dueOn<data.today?'Overdue':audit.dueOn===data.today?'Due today':'Scheduled'}
            </Badge>
            <button type="button" className="text-button" onClick={()=>setEditor({action:'reschedule',audit})}>Reschedule</button>
            <button type="button" className="text-button" onClick={()=>setEditor({action:'cancel',audit})}>Cancel audit</button>
            <button type="button" className="button" onClick={()=>setEditor({action:'complete',audit})}>Record results</button>
          </>:<Badge tone={audit.status==='cancelled'?'neutral':audit.findings.some(finding=>!finding.resolvedOn)?'sand':'sage'}>
            {audit.status==='cancelled'?'Cancelled':audit.findings.some(finding=>!finding.resolvedOn)?'Follow-up open':'Completed'}
          </Badge>}
        </div>
        {audit.status==='completed'&&<div className="safety-audit-details">
          {view==='history'&&<details>
            <summary>Checklist results</summary>
            <ul>{audit.checks.map(check=><li key={check.checkId}>{checkLabel(audit,check.checkId)} · {safetyOutcomes[check.outcome]}</li>)}</ul>
          </details>}
          {audit.findings.some(finding=>view==='history'||!finding.resolvedOn)&&<ul className="arts-assets-list" aria-label="Corrective actions">
            {audit.findings.filter(finding=>view==='history'||!finding.resolvedOn).map(finding=><li key={finding.checkId} className="safety-finding">
              <div className="arts-asset-main">
                <h4>{checkLabel(audit,finding.checkId)}</h4>
                <p className="facilities-note">{finding.finding}</p>
                <p className="facilities-note">Corrective action: {finding.action}</p>
                {finding.resolvedOn?<p className="facilities-note">Closed {displayDate(finding.resolvedOn)} · {finding.resolution}</p>
                  :<p>{finding.dueOn<data.today?'Overdue since':'Due'} {displayDate(finding.dueOn)}</p>}
              </div>
              {!finding.resolvedOn&&<button type="button" className="button" onClick={()=>setEditor({action:'resolve',audit,finding})}>
                Close corrective action
              </button>}
            </li>)}
          </ul>}
        </div>}
      </li>)}
    </ul>}
    {data&&!data.records.length&&<p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :view==='schedule'?'No audits scheduled for these campuses.'
      :view==='followups'?'No open corrective actions for these campuses.'
      :'No completed or cancelled audits for these campuses.'}</p>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {editor&&data&&<AuditEditor workspaceId={workspaceId} editor={editor} data={data} campusId={campus}
      onClose={()=>{setEditor(undefined);resource.reload()}} onSaved={()=>saved(editor.action)}/>}
  </section>;
}

function checkLabel(audit:SafetyAudit,id:string) {
  return safetyChecks[audit.kind].find(check=>check.id===id)?.label??id;
}

function AuditEditor({workspaceId,editor,data,campusId,onClose,onSaved}:{
  workspaceId:string;editor:Editor;data:SafetyPage<SafetyAudit>;campusId:string;onClose:()=>void;onSaved:()=>void;
}) {
  const {action}=editor;
  const audit='audit' in editor?editor.audit:undefined;
  const checks=audit?safetyChecks[audit.kind]:[];
  const [outcomes,setOutcomes]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [conflict,setConflict]=useState(false);
  const location=audit?data.campuses.find(campus=>campus.id===audit.campusId)?.name:undefined;

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const results=action==='complete'?checks.map(check=>({
      checkId:check.id,outcome:outcomes[check.id],finding:values[check.id+'-finding'],
      action:values[check.id+'-action'],dueOn:values[check.id+'-date'],
    })):undefined;
    const payload={
      ...values,workspaceId,action,id:'id' in editor?editor.id:audit?.id,revision:audit?.revision,
      checks:results,checkId:editor.action==='resolve'?editor.finding.checkId:undefined,
    };
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save the audit.');
      if (caught instanceof Error&&caught.message.includes('Reload')) setConflict(true);
    } finally {setBusy(false)}
  }

  return <Modal title={labels[action]} eyebrow="" className="arts-asset-editor safety-audit-editor" closeOnBackdrop={!busy}
    onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {audit&&<p className="arts-asset-context"><strong>{safetyKinds[audit.kind]}</strong> · {location} · {audit.location}</p>}
        {action==='schedule'&&<>
          <Field label="Campus"><select name="campusId" required defaultValue={campusId||(data.campuses.length===1?data.campuses[0].id:'')}>
            <option value="">Choose a campus</option>{data.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>
          <Field label="Audit type"><select name="kind" required defaultValue="">
            <option value="">Choose an audit type</option>{Object.entries(safetyKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Building or area"><input name="location" maxLength={120} placeholder="e.g. Main block" required/></Field>
        </>}
        {(action==='schedule'||action==='reschedule')&&<Field label="Due date">
          <input name="dueOn" type="date" defaultValue={audit?.dueOn??data.today} required/>
        </Field>}
        {action==='cancel'&&<Field label="Reason for cancelling"><textarea name="note" rows={3} maxLength={300} required/></Field>}
        {editor.action==='resolve'&&audit&&<>
          <p className="facilities-note">{editor.finding.action}</p>
          <Field label="How was the issue fixed?"><textarea name="note" rows={3} maxLength={400} required/></Field>
        </>}
        {action==='complete'&&<>
          <p className="arts-asset-context">Issues become open corrective actions. Keep notes about the site and equipment.</p>
          {checks.map(check=><fieldset className="safety-check" key={check.id}>
            <legend>{check.label}</legend>
            <Field label="Result"><select required value={outcomes[check.id]??''}
              onChange={event=>setOutcomes(current=>({...current,[check.id]:event.target.value}))}>
              <option value="">Choose a result</option>{Object.entries(safetyOutcomes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select></Field>
            {outcomes[check.id]==='issue'&&<>
              <Field label="What did you find?"><textarea name={check.id+'-finding'} rows={2} required maxLength={400}/></Field>
              <Field label="Corrective action"><textarea name={check.id+'-action'} rows={2} required maxLength={400}/></Field>
              <Field label="Corrective action due"><input type="date" name={check.id+'-date'} defaultValue={data.today} min={data.today} required/></Field>
            </>}
          </fieldset>)}
        </>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>{conflict?'Back to list':'Back'}</button>
        <button type="submit" className="button primary" disabled={busy||conflict}>{busy?'Saving…':labels[action]}</button>
      </div>
    </form>
  </Modal>;
}

export function DirectorSafetyAudits({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<SafetyPage<SafetySummary>>(auditUrl(workspaceId,'summary'));
  const data=resource.data;
  return <section className="arts-assets" aria-labelledby="director-safety-title">
    <header className="arts-assets-heading"><div><h2 id="director-safety-title">Safety audits by campus</h2>
      <p>Due audits and outstanding corrective actions.</p></div></header>
    <FacilitiesError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading safety audit totals…"/>}
    {data&&data.records.length>0&&<ul className="arts-assets-list facilities-summary">
      {data.records.map(row=><li key={row.campusId} className="arts-asset-row">
        <div className="arts-asset-main"><h3>{data.campuses.find(campus=>campus.id===row.campusId)?.name}</h3></div>
        <dl><div><dt>Due or overdue</dt><dd>{row.due}</dd></div><div><dt>Next 30 days</dt><dd>{row.upcoming}</dd></div>
          <div><dt>Open actions</dt><dd>{row.openFindings}</dd></div><div><dt>Overdue actions</dt><dd>{row.overdueFindings}</dd></div></dl>
      </li>)}
    </ul>}
    {data&&!data.records.length&&<p className="arts-assets-message">No campuses are set up yet.</p>}
  </section>;
}
