'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import type {
  CounsellingCase,CounsellingDashboard as DashboardData,CounsellingReferral,CounsellingReferralDetail,
  CounsellingSession,CounsellingSessionDetail,CounsellingView,
} from '@/features/counselling/lib/counselling';
import {CounsellingError,CounsellingPages,counsellingDateLabel as dateLabel,counsellingUrl,saveCounselling} from './counselling-controls';
import {CounsellingCareerGuidance} from './counselling-career-guidance';
import {CounsellingSafeguarding} from './counselling-safeguarding';
import {CounsellingWellbeingTrends} from './counselling-wellbeing-trends';
import {CounsellingParentSummaries} from './counselling-parent-summaries';
import {CounsellingCaseThemes} from './counselling-case-themes';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource,useSampleAcademicData} from '@/shared/hooks/use-academic-resource';
import {AppEmpty,AppLoading,SummaryStrip} from '@/shared/ui/workspace-data';
import {WorkspaceHeader} from '@/shared/ui/application-shell';

const endpoint = '/api/staff/counselling';
type ExtraView = 'career'|'safeguarding'|'wellbeing'|'parent-summaries'|'case-themes';
const views: Record<Exclude<CounsellingView,'caseload'>|ExtraView,string> = {
  today:'Today’s sessions',followups:'Pending follow-ups',referrals:'Teacher referrals',
  upcoming:'Upcoming sessions',past:'Session history',career:'Career guidance',safeguarding:'Safeguarding',wellbeing:'Wellbeing','parent-summaries':'Parent summaries','case-themes':'Case themes',
};
const empty: Record<Exclude<keyof typeof views,ExtraView>,[string,string]> = {
  today:['No sessions today','Use Schedule a session to book private time with a student.'],
  followups:['No follow-ups pending','Follow-ups you agree after a completed session appear here.'],
  referrals:['No teacher referrals','Referrals from teachers land here for your review.'],
  upcoming:['No upcoming sessions','Use Schedule a session to book the next one.'],
  past:['No session history yet','Completed and cancelled sessions are kept here.'],
};
const statusLabels = {scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled',pending:'Pending review',accepted:'Accepted',closed:'Closed'};
type RecordSelection = {kind:'session'|'referral';id:string};

export function CounsellingDashboard({workspaceId}:{workspaceId:string}) {
  const sample=useSampleAcademicData();
  const [view,setView] = useState<keyof typeof views>('today');
  const [page,setPage] = useState(0);
  const [editor,setEditor] = useState<string>();
  const [record,setRecord] = useState<RecordSelection>();
  const [message,setMessage] = useState('');
  const [counts,setCounts] = useState<DashboardData<CounsellingSession|CounsellingReferral>['counts']>();
  const opener = useRef<HTMLButtonElement>(null);
  const standardView = view!=='career' && view!=='safeguarding' && view!=='wellbeing' && view!=='parent-summaries' && view!=='case-themes';
  const resource = useAcademicResource<DashboardData<CounsellingSession|CounsellingReferral>>(
    standardView?counsellingUrl(endpoint,workspaceId,{view,page:String(page)}):undefined);
  const data = resource.data;
  const target = record && counsellingUrl(endpoint,workspaceId,record);

  function changed(nextMessage: string) {
    setRecord(undefined);
    setEditor(undefined);
    setMessage(nextMessage);
    resource.reload();
  }

  if (data && data.counts!==counts) setCounts(data.counts);
  const viewButton = (option: keyof typeof views) => <button key={option} type="button" className="button" aria-pressed={view===option}
    onClick={()=>{setView(option);setPage(0);setMessage('')}}>{views[option]}</button>;

  return <><div className="app-summary">
    <WorkspaceHeader title="Counselling" description={(data?dateLabel(data.date)+' · ':'')+'Your caseload, teacher referrals and safeguarding concerns.'}
      actions={standardView&&<button type="button" className="button primary" disabled={!data} onClick={event=>{
        opener.current=event.currentTarget;setMessage('');setEditor(crypto.randomUUID());
      }}>Schedule a session</button>}/>
    <SummaryStrip label="Caseload today" entries={[
      {label:'Sessions today',value:counts?counts.today:'—',note:'Private sessions on your calendar'},
      {label:'Pending follow-ups',value:counts?counts.followups:'—',tone:counts?.followups?'warning':undefined,note:'Agreed after completed sessions'},
      {label:'New referrals',value:counts?counts.referrals:'—',tone:counts?.referrals?'warning':undefined,note:'Waiting for your review'},
    ]}/>
  </div>
  <section id="counselling" className="arts-assets counselling-workspace counselling-desk" aria-labelledby="counselling-title" data-ph-no-capture data-ph-no-record>
    <nav className="counselling-views" aria-label="Counselling views">
      <div role="group" aria-labelledby="counselling-group-caseload">
        <h3 id="counselling-group-caseload">Caseload</h3>
        {(['today','followups','referrals','upcoming','past'] as const).map(viewButton)}
      </div>
      {!sample&&<><div role="group" aria-labelledby="counselling-group-care">
        <h3 id="counselling-group-care">Safeguarding and care</h3>
        {(['safeguarding','wellbeing','case-themes'] as const).map(viewButton)}
      </div>
      <div role="group" aria-labelledby="counselling-group-guidance">
        <h3 id="counselling-group-guidance">Guidance</h3>
        {(['career','parent-summaries'] as const).map(viewButton)}
      </div></>}
    </nav>
    <div className="counselling-pane">
    <header className="counselling-heading">
      <div><h2 id="counselling-title">{views[view]}</h2></div>
    </header>
    {view==='career'&&<CounsellingCareerGuidance workspaceId={workspaceId}/>}
    {view==='safeguarding'&&<CounsellingSafeguarding workspaceId={workspaceId} audience="counsellor"/>}
    {view==='wellbeing'&&<CounsellingWellbeingTrends workspaceId={workspaceId}/>}
    {view==='parent-summaries'&&<CounsellingParentSummaries workspaceId={workspaceId}/>}
    {view==='case-themes'&&<CounsellingCaseThemes workspaceId={workspaceId}/>}
    {standardView&&<>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {message&&<p role="status" className="counselling-message">{message}</p>}
    {resource.loading&&<AppLoading label="Loading your caseload…"/>}
    {data?.records.length===0&&<AppEmpty compact title={empty[view][0]}>{empty[view][1]}</AppEmpty>}
    {!!data?.records.length&&<ul className="counselling-rows" aria-label={views[view]}>
      {data.records.map(item=>{
        const session = 'sessionOn' in item;
        return <li className="counselling-row" key={item.id}>
          <div><h3>{item.studentName}</h3>
            <p>{session ? view==='followups' && item.followUpOn
              ? (item.followUpOn<data.date?'Overdue · ':'Due ')+dateLabel(item.followUpOn)
              : dateLabel(item.sessionOn)+' · '+item.startsAt
              : new Date(item.createdAt).toLocaleDateString('en-IN',{dateStyle:'medium'})}</p>
          </div>
          <div className="counselling-actions">
            <span className="counselling-status">{statusLabels[item.status]}</span>
            <button type="button" className="button" aria-label={(session?'Open session for ':'Open referral for ')+item.studentName} onClick={event=>{
              opener.current=event.currentTarget;setMessage('');setRecord({kind:session?'session':'referral',id:item.id});
            }}>{session?'Open session':'Open referral'}</button>
          </div>
        </li>;
      })}
    </ul>}
    <div className="counselling-actions">
      <CounsellingPages page={page} hasMore={data?.hasMore} disabled={resource.loading} onChange={setPage}/>
      {data&&<button className="button" type="button" onClick={resource.reload}>Refresh</button>}
    </div>
    {editor&&data&&<Modal title="Schedule a private session" eyebrow="" className="counselling-dialog" onClose={()=>setEditor(undefined)} returnFocus={opener}>
      <Schedule workspaceId={workspaceId} id={editor} today={data.date} onSaved={()=>changed('Session scheduled.')}/>
    </Modal>}
    {record&&target&&data&&<Modal title={record.kind==='session'?'Private session':'Teacher referral'} eyebrow="" className="counselling-dialog"
      onClose={()=>setRecord(undefined)} returnFocus={opener}>
      <RecordDetails key={record.id} url={target} workspaceId={workspaceId} today={data.date} onSaved={changed}/>
    </Modal>}
    </>}
    </div>
  </section></>;
}

function Schedule({workspaceId,id,today,onSaved}:{workspaceId:string;id:string;today:string;onSaved:()=>void}) {
  const request=useAcademicRequest();
  const [page,setPage] = useState(0);
  const studentFieldId = useId();
  const [studentId,setStudent] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const cases = useAcademicResource<DashboardData<CounsellingCase>>(counsellingUrl(endpoint,workspaceId,{view:'caseload',page:String(page)}));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !studentId) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id,action:'schedule',studentId,sessionOn:form.get('sessionOn'),startsAt:form.get('startsAt')},request);
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The session could not be scheduled.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="counselling-form" onSubmit={submit} data-ph-no-capture data-ph-no-record>
    <CounsellingError error={cases.error} retry={cases.reload}/>
    {cases.loading&&<AppLoading label="Loading assigned students…"/>}
    {cases.data?.records.length===0&&<p>No students are assigned. A teacher referral can start a new case.</p>}
    <fieldset disabled={busy||!cases.data?.records.length}>
      <div className="counselling-field"><label htmlFor={studentFieldId}>Student</label><select id={studentFieldId} value={studentId} onChange={event=>setStudent(event.target.value)} required>
        <option value="">Choose an assigned student</option>
        {cases.data?.records.map(item=><option value={item.id} key={item.id}>
          {item.studentName}{item.reference ? ' ('+item.reference+')' : ''}
        </option>)}
      </select></div>
      <div className="counselling-field-pair">
        <label>Date<input type="date" name="sessionOn" defaultValue={today} required/></label>
        <label>Start time<input type="time" name="startsAt" required/></label>
      </div>
    </fieldset>
    <CounsellingPages page={page} hasMore={cases.data?.hasMore} disabled={busy||cases.loading} onChange={next=>{setPage(next);setStudent('')}}/>
    <CounsellingError error={error}/>
    <div><button className="button primary" disabled={busy||!studentId}>{busy?'Scheduling…':'Schedule session'}</button></div>
  </form>;
}

function RecordDetails({url,workspaceId,today,onSaved}:{url:string;workspaceId:string;today:string;onSaved:(message:string)=>void}) {
  const request=useAcademicRequest();
  const resource = useAcademicResource<CounsellingReferralDetail|CounsellingSessionDetail>(url);
  const data = resource.data;
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  async function change(action:string,message:string,values:Record<string,unknown>={}) {
    if (!data || busy) return;
    setBusy(true);
    setError('');
    try {
      const revision = 'revision' in data ? data.revision : undefined;
      await saveCounselling(endpoint,{workspaceId,id:data.id,action,revision,...values},request);
      onSaved(message);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The record could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change('complete','Session completed.',{notes:form.get('notes'),followUpOn:form.get('followUpOn')||null});
  }

  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<AppLoading label="Opening the private record…"/>}
    {data&&<><div><h3 className="counselling-header">{data.studentName}</h3><p>{statusLabels[data.status]}</p></div>
      <CounsellingError error={error}/>
      {'sessionOn' in data ? <div className="counselling-form">
        <p className="counselling-header">{dateLabel(data.sessionOn)} at {data.startsAt}</p>
        {data.status==='scheduled'&&data.sessionOn<=today&&<form className="counselling-form" onSubmit={complete} autoComplete="off">
          <fieldset disabled={busy}>
            <label>Private notes<textarea name="notes" maxLength={3000}/></label>
            <label>Follow-up date (optional)<input type="date" name="followUpOn" min={data.sessionOn}/></label>
          </fieldset>
          <div><button className="button primary" disabled={busy}>Complete session</button></div>
        </form>}
        {data.status==='completed'&&<div>
          <strong>Private notes</strong><p className="counselling-note">{data.notes||'No notes recorded.'}</p>
          {data.followUpOn&&<p>{data.followUpDone?'Follow-up completed':'Follow-up due '+dateLabel(data.followUpOn)}</p>}
        </div>}
        <div className="counselling-actions">
          {data.status==='scheduled'&&<button type="button" className="button" disabled={busy}
            onClick={()=>void change('cancel','Session cancelled.')}>Cancel session</button>}
          {data.followUpOn&&!data.followUpDone&&<button type="button" className="button primary" disabled={busy}
            onClick={()=>void change('finish_followup','Follow-up completed.')}>Mark follow-up complete</button>}
        </div>
      </div> : <div>
        {data.teacherName&&<p>Referred by {data.teacherName}</p>}
        <strong>Reason for referral</strong><p className="counselling-note">{data.reason}</p>
        <div className="counselling-actions">
          {data.status==='pending'&&<button type="button" className="button primary" disabled={busy}
            onClick={()=>void change('accept_referral','Referral accepted.')}>Accept referral</button>}
          {data.status!=='closed'&&<button type="button" className="button" disabled={busy}
            onClick={()=>void change('close_referral','Referral closed.')}>Close referral</button>}
        </div>
      </div>}
    </>}
  </div>;
}
