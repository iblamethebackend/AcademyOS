'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import type {CounsellingCase,CounsellingPage} from '@/features/counselling/lib/counselling';
import {
  breakGlassLimits,safeguardingDetailsLimit,safeguardingEndpoint as endpoint,safeguardingStatuses,safeguardingUrgencies,
  type SafeguardingAudience,type SafeguardingDetails,type SafeguardingEscalation,type SafeguardingLead,
} from '@/features/counselling/lib/safeguarding';
import {CounsellingError,CounsellingPages,counsellingUrl,saveCounselling} from './counselling-controls';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';
import {dateFormat} from '@/shared/lib/dates';

const reference = (id:string) => id.slice(-8).toUpperCase();
const sentAt = (iso:string) => dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));

export function CounsellingSafeguarding({workspaceId,audience}:{workspaceId:string;audience:SafeguardingAudience}) {
  const [page,setPage] = useState(0);
  const [editor,setEditor] = useState<string>();
  const [selected,setSelected] = useState<SafeguardingEscalation>();
  const [message,setMessage] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const counsellor = audience==='counsellor';
  const inbox = useAcademicResource<CounsellingPage<SafeguardingEscalation>>(
    counsellingUrl(endpoint,workspaceId,{audience,page:String(page)}));

  function saved(message:string) {
    setSelected(undefined);
    setEditor(undefined);
    setPage(0);
    setMessage(message);
    inbox.reload();
  }

  return <section id="safeguarding" className={'counselling-workspace'+(counsellor?'':' arts-assets')}
    aria-labelledby="safeguarding-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading">
      <div>{counsellor?<h3 id="safeguarding-title">Safeguarding escalations</h3>:<h2 id="safeguarding-title">Safeguarding inbox</h2>}
        <p>{counsellor?'Send a case from your caseload to a designated lead.':'Concerns that counsellors have escalated to you as a designated safeguarding lead.'}</p></div>
      {counsellor&&<button type="button" ref={newButton} className="button primary"
        onClick={()=>{setEditor(crypto.randomUUID());setMessage('')}}>Escalate a case</button>}
    </header>
    <CounsellingError error={inbox.error} retry={inbox.reload}/>
    {inbox.loading&&<p className="counselling-message" role="status">Loading safeguarding escalations…</p>}
    {message&&<p className="counselling-message" role="status">{message}</p>}
    {inbox.data?.records.length===0&&<p className="counselling-message">{counsellor?'No escalations sent yet. Escalate a case from a student’s session when it needs a designated lead.':'No escalations are waiting for you. New concerns from counsellors appear here.'}</p>}
    {!!inbox.data?.records.length&&<ul className="counselling-rows" aria-label="Escalations">
      {inbox.data.records.map(record=><li className="counselling-row" key={record.id}>
        <div><h3>{record.studentName??'Escalation '+reference(record.id)}</h3>
          <p>{record.leadName&&record.leadName+' · '}<time dateTime={record.createdAt}>{sentAt(record.createdAt)}</time></p></div>
        <div className="counselling-actions">
          <span className={record.urgency==='urgent'?'safeguarding-urgent':'counselling-status'}>{safeguardingUrgencies[record.urgency]}</span>
          <span className="counselling-status">{safeguardingStatuses[record.status]}</span>
          <button type="button" className="button" aria-label={'Review escalation '+reference(record.id)}
            onClick={event=>{opener.current=event.currentTarget;setSelected(record);setMessage('')}}>Review</button>
        </div>
      </li>)}
    </ul>}
    <div className="counselling-actions">
      <CounsellingPages page={page} hasMore={inbox.data?.hasMore} disabled={inbox.loading} onChange={setPage}/>
      {inbox.data&&<button type="button" className="button" onClick={inbox.reload}>Refresh</button>}
    </div>
    {editor&&<Modal title="Escalate a case" eyebrow="" className="counselling-dialog"
      returnFocus={newButton} onClose={()=>setEditor(undefined)}>
      <EscalationForm workspaceId={workspaceId} id={editor} onSent={()=>saved('Escalation sent to the safeguarding lead.')}/>
    </Modal>}
    {selected&&<Modal title={'Escalation '+reference(selected.id)} eyebrow="" className="counselling-dialog"
      returnFocus={opener} onClose={()=>setSelected(undefined)}>
      {counsellor?<CounsellorEscalation workspaceId={workspaceId} id={selected.id}/>
        :<LeadEscalation workspaceId={workspaceId} record={selected} onStatus={saved}/>}
    </Modal>}
  </section>;
}

function EscalationForm({workspaceId,id,onSent}:{workspaceId:string;id:string;onSent:()=>void}) {
  const fieldId = useId();
  const [page,setPage] = useState(0);
  const [studentId,setStudent] = useState('');
  const [leadId,setLead] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const cases = useAcademicResource<CounsellingPage<CounsellingCase>>(
    counsellingUrl('/api/staff/counselling',workspaceId,{view:'caseload',page:String(page)}));
  const leads = useAcademicResource<SafeguardingLead[]>(studentId
    ? counsellingUrl(endpoint,workspaceId,{audience:'counsellor',view:'leads',studentId}) : undefined);

  function changeStudent(student:string) {
    setStudent(student);setLead('');setError('');
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||!studentId||!leadId) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id,action:'escalate',studentId,leadId,urgency:form.get('urgency'),details:form.get('details')});
      onSent();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The escalation could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="counselling-form" onSubmit={submit} autoComplete="off" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={cases.error} retry={cases.reload}/>
    {cases.loading&&<AppLoading label="Loading your caseload…"/>}
    {cases.data?.records.length===0&&<p>No students are assigned on this page.</p>}
    <fieldset disabled={busy||!cases.data?.records.length}>
      <div className="counselling-field">
        <label htmlFor={fieldId+'-student'}>Student</label>
        <select id={fieldId+'-student'} required value={studentId} onChange={event=>changeStudent(event.target.value)}>
          <option value="">Choose a student in your caseload</option>
          {cases.data?.records.map(student=><option key={student.id} value={student.id}>
            {student.studentName}{student.reference?' ('+student.reference+')':''}
          </option>)}
        </select>
      </div>
      <CounsellingPages page={page} hasMore={cases.data?.hasMore} disabled={busy||cases.loading}
        onChange={next=>{changeStudent('');setPage(next)}}/>
      {studentId&&<div className="counselling-field">
        <label htmlFor={fieldId+'-lead'}>Safeguarding lead</label>
        <select id={fieldId+'-lead'} required value={leadId} disabled={!leads.data?.length} onChange={event=>setLead(event.target.value)}>
          <option value="">{leads.loading?'Finding campus leads…':'Choose a lead'}</option>
          {leads.data?.map(lead=><option key={lead.id} value={lead.id}>{lead.name}</option>)}
        </select>
      </div>}
      {leads.data?.length===0&&<p>Ask your School Admin to designate a safeguarding lead at this campus.</p>}
      <CounsellingError error={leads.error} retry={leads.reload}/>
      <div className="counselling-field">
        <label htmlFor={fieldId+'-urgency'}>Urgency</label>
        <select id={fieldId+'-urgency'} name="urgency" defaultValue="standard">
          <option value="standard">Standard</option><option value="urgent">Urgent</option>
        </select>
      </div>
      <label>Case details<textarea name="details" maxLength={safeguardingDetailsLimit} required/></label>
    </fieldset>
    <CounsellingError error={error}/>
    <div><button className="button primary" disabled={busy||!leadId}>{busy?'Sending…':'Send escalation'}</button></div>
  </form>;
}

function EscalationDetails({record}:{record:SafeguardingDetails}) {
  return <div>
    <h3 className="counselling-header">{record.studentName??'Assigned student'}</h3>
    <p>{safeguardingUrgencies[record.urgency]} · {safeguardingStatuses[record.status]}</p>
    {record.counsellorName&&<p>Raised by {record.counsellorName}</p>}
    {record.leadName&&<p>Assigned to {record.leadName}</p>}
    <strong>Case details</strong>
    <p className="counselling-note">{record.details}</p>
  </div>;
}

function CounsellorEscalation({workspaceId,id}:{workspaceId:string;id:string}) {
  const resource = useAcademicResource<SafeguardingDetails>(counsellingUrl(endpoint,workspaceId,{audience:'counsellor',view:'detail',id}));
  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<AppLoading label="Opening the private escalation…"/>}
    {resource.data&&<EscalationDetails record={resource.data}/>}
  </div>;
}

function LeadEscalation({workspaceId,record,onStatus}:{workspaceId:string;record:SafeguardingEscalation;onStatus:(message:string)=>void}) {
  const [opened,setOpened] = useState<SafeguardingDetails>();
  const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  async function open(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||reason.trim().length<breakGlassLimits.min) return;
    setBusy(true);setError('');
    try {
      const result = await saveCounselling<SafeguardingDetails>(endpoint,{workspaceId,id:record.id,action:'break_glass',reason});
      setOpened(result);setReason('');
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The private escalation could not be opened.');
    } finally {
      setBusy(false);
    }
  }

  async function advance(action:'acknowledge'|'resolve') {
    if (busy) return;
    setBusy(true);setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id:record.id,action});
      onStatus(action==='acknowledge'?'Escalation acknowledged.':'Escalation resolved.');
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The escalation status could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={error}/>
    {opened?<><EscalationDetails record={opened}/>
      <div className="counselling-actions">
        {opened.status==='new'&&<button type="button" className="button primary" disabled={busy}
          onClick={()=>void advance('acknowledge')}>Acknowledge escalation</button>}
        {opened.status==='acknowledged'&&<button type="button" className="button primary" disabled={busy}
          onClick={()=>void advance('resolve')}>Resolve escalation</button>}
      </div>
    </>:<form className="counselling-form" autoComplete="off" onSubmit={open}>
      <p className="counselling-message">{safeguardingUrgencies[record.urgency]} · {safeguardingStatuses[record.status]}</p>
      <p className="counselling-message">Break-glass access opens this private escalation once. The audit log records your identity, time and reason.</p>
      <label>Reason for access<textarea required minLength={breakGlassLimits.min} maxLength={breakGlassLimits.max}
        value={reason} onChange={event=>setReason(event.target.value)} disabled={busy}/></label>
      <div><button className="button primary" disabled={busy||reason.trim().length<breakGlassLimits.min}>
        {busy?'Opening…':'Open private details'}
      </button></div>
    </form>}
  </div>;
}
