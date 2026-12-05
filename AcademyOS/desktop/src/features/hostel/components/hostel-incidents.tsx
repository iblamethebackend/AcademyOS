'use client';

import {timeZoneName} from '@/shared/lib/time-zone-name';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {HostelCampus} from '@/features/hostel/lib/hostel';
import {
  hostelIncidentViews,maxHostelIncidentBoarders,
  type HostelIncidentDetail,type HostelIncidentFollowup,type HostelIncidentHeader,
  type HostelIncidentPage,type HostelIncidentView,
} from '@/features/hostel/lib/hostel-incidents';
import type {HostelLeaveStudent} from '@/features/hostel/lib/hostel-leave';
import {dateLabel} from '@/features/teacher/lib/model';
import {TransportPagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/hostel/incidents';
type IncidentLink=Pick<HostelIncidentHeader,'id'|'campusId'|'title'>;
type Editor={action:'report';id:string}|{action:'detail';incident:IncidentLink;justReported?:boolean};
type FollowupEditor={action:'add_followup';id:string}|{action:'complete_followup';id:string;task:string};
const dueLabel=(value:string)=>dateLabel(value,{day:'numeric',month:'short',year:'numeric'});
const clock=(timezone:string)=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:timezone});

function incidentUrl(workspaceId:string,campus:string,params:Record<string,string>) {
  return endpoint+'?'+new URLSearchParams({workspaceId,...(campus?{campus}:{}),...params});
}

function schoolNow(timezone:string) {
  const format=new Intl.DateTimeFormat('sv-SE',{
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:timezone,
  });
  return format.format(new Date()).replace(' ','T');
}

function useIncidentSave(workspaceId:string) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function save(payload:Record<string,unknown>,onSaved:()=>void) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...payload,workspaceId})});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The changes could not be saved.');
    } finally {setBusy(false)}
  }
  return {busy,error,save,clearError:()=>setError('')};
}

export function HostelIncidents({workspaceId,campus}:{workspaceId:string;campus:string}) {
  const [view,setView]=useState<HostelIncidentView>('all');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const {data,error,loading,reload}=useAcademicResource<HostelIncidentPage>(
    incidentUrl(workspaceId,campus,{view,page:String(page)}),true);
  const dateTime=clock(data?.timezone??'UTC');

  function refreshList() {
    setPage(0);
    reload();
  }

  return <section id="hostel-incidents" className="arts-assets" aria-labelledby="hostel-incidents-title">
    <header className="arts-assets-heading">
      <div><h2 id="hostel-incidents-title">Boarding incidents</h2>
        <p>Injuries, illness and behaviour in the boarding house, with follow-up and parent contact.</p></div>
      {!!data?.campuses.length && <button type="button" className="button primary"
        onClick={()=>setEditor({action:'report',id:crypto.randomUUID()})}>Log incident</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Boarding incident views">
      {(Object.keys(hostelIncidentViews) as HostelIncidentView[]).map(item=><button key={item} type="button"
        className="button" aria-pressed={view===item} onClick={()=>{setView(item);setPage(0)}}>
        {hostelIncidentViews[item]}{item==='pending' && data && ' · '+data.pendingCount}
      </button>)}
    </nav>
    {loading && !data && <p role="status" className="arts-assets-message">Loading incidents…</p>}
    {error && <p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label={hostelIncidentViews[view]}>
      {data.records.map(record=>{
        const campusName=data.campuses.find(item=>item.id===record.campusId)?.name;
        return <li className="arts-asset-row" key={record.id}>
          <div className="arts-asset-main">
            <h3>{record.title}</h3>
            <p>{campusName}{' · '}<time dateTime={record.occurredAt}>{dateTime.format(new Date(record.occurredAt))}</time></p>
            {record.nextDue && <p>Next follow-up due <time dateTime={record.nextDue}>{dueLabel(record.nextDue)}</time></p>}
          </div>
          <div className="arts-asset-controls">
            {record.openCount>0 && <Badge tone={record.overdueCount?'rose':'sand'}>
              {record.overdueCount>0?record.overdueCount+' overdue':record.openCount+' open'}
            </Badge>}
            <button type="button" className="button" aria-label={'View incident '+record.title}
              onClick={()=>setEditor({action:'detail',incident:record})}>View incident</button>
          </div>
        </li>;
      })}
    </ul>:<p className="arts-assets-message">{!data.campuses.length?'Ask School Admin to assign you to a campus.'
      :page>0?'There are no more incidents on this page.'
      :view==='pending'?'No incidents need follow-up.':'No incidents have been logged.'}</p>)}
    <TransportPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor?.action==='report' && data && <ReportIncident workspaceId={workspaceId} id={editor.id}
      campuses={data.campuses} timezone={data.timezone} onClose={()=>setEditor(undefined)} onSaved={incident=>{
        setView('all');
        refreshList();
        setEditor({action:'detail',incident,justReported:true});
      }}/>}
    {editor?.action==='detail' && <IncidentDetails workspaceId={workspaceId} editor={editor}
      campusName={data?.campuses.find(item=>item.id===editor.incident.campusId)?.name}
      onClose={()=>setEditor(undefined)} onSaved={refreshList}/>}
  </section>;
}

function ReportIncident({workspaceId,id,campuses,timezone,onClose,onSaved}:{
  workspaceId:string;id:string;campuses:HostelCampus[];timezone:string;onClose:()=>void;
  onSaved:(incident:IncidentLink)=>void;
}) {
  const [campus,setCampus]=useState(campuses.length===1?campuses[0].id:'');
  const [initialTime]=useState(()=>schoolNow(timezone));
  const [query,setQuery]=useState('');
  const [boarders,setBoarders]=useState<HostelLeaveStudent[]>([]);
  const search=useDebouncedValue(query.trim());
  const {busy,error,save,clearError}=useIncidentSave(workspaceId);
  const students=useAcademicResource<{records:HostelLeaveStudent[]}>(campus && search.length>=2
    ?'/api/staff/hostel/leave?'+new URLSearchParams({workspaceId,campus,view:'students',q:search}):undefined);
  const choices=students.data?.records.filter(item=>!boarders.some(boarder=>boarder.assignmentId===item.assignmentId));

  function report(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!campus || !boarders.length) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    void save({...fields,action:'report',id,campusId:campus,assignmentIds:boarders.map(item=>item.assignmentId)},
      ()=>onSaved({id,campusId:campus,title:String(fields.title).trim()}));
  }

  return <Modal title="Log boarding incident" eyebrow="" className="arts-asset-editor hostel-editor"
    closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={report}>
      <fieldset disabled={busy}>
        {campuses.length===1 ? <p className="arts-asset-context">{campuses[0].name}</p>
          :<Field label="Incident campus"><select required value={campus} onChange={event=>{
            setCampus(event.target.value);setBoarders([]);setQuery('');clearError();
          }}>
            <option value="">Select campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>}
        <Field label="When it happened" hint={'School time · '+timeZoneName(timezone)}>
          <input type="datetime-local" name="occurredAt" defaultValue={initialTime} required/>
        </Field>
        <Field label="Incident title"><input name="title" maxLength={120} required/></Field>
        {campus && <div>
          {boarders.length>0 && <ul className="arts-assets-list hostel-incident-boarders" aria-label="Boarders involved">
            {boarders.map(item=><li key={item.assignmentId}><span>{item.name}{item.reference && ' · '+item.reference}</span>
              <button type="button" className="text-button" aria-label={'Remove '+item.name}
                onClick={()=>setBoarders(previous=>previous.filter(boarder=>boarder.assignmentId!==item.assignmentId))}>
                Remove
              </button>
            </li>)}
          </ul>}
          {boarders.length<maxHostelIncidentBoarders && <>
            <Field label="Find a boarding student" hint="Search by name or admission number. Enter at least two characters.">
              <input type="search" autoComplete="off" maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/>
            </Field>
            {students.loading && <AppLoading label="Searching boarders…"/>}
            {students.error && <p role="alert" className="error">{students.error}{' '}
              <button type="button" className="text-button" onClick={students.reload}>Retry</button></p>}
            {choices && (choices.length ? <ul className="arts-assets-list hostel-student-results" aria-label="Matching boarders">
              {choices.map(item=><li className="arts-asset-row" key={item.assignmentId}>
                <div className="arts-asset-main"><h3>{item.name}</h3><p>{item.reference}</p></div>
                <button type="button" className="button" aria-label={'Add '+item.name+(item.reference?' '+item.reference:'')}
                  onClick={()=>{setBoarders(previous=>[...previous,item]);setQuery('')}}>Add</button>
              </li>)}
            </ul>:<p className="muted">No matching boarders to add.</p>)}
          </>}
        </div>}
        <Field label="What happened"><textarea name="details" maxLength={2000} rows={4} required/></Field>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={!boarders.length}>{busy?'Saving…':'Save incident'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

function IncidentDetails({workspaceId,editor,campusName,onClose,onSaved}:{
  workspaceId:string;editor:Extract<Editor,{action:'detail'}>;campusName?:string;onClose:()=>void;onSaved:()=>void;
}) {
  const {incident}=editor;
  const [followup,setFollowup]=useState<FollowupEditor>();
  const [notice,setNotice]=useState(editor.justReported?'Incident logged.':'');
  const {data,error,loading,reload}=useAcademicResource<HostelIncidentDetail>(
    incidentUrl(workspaceId,incident.campusId,{id:incident.id}),true);
  const writer=useIncidentSave(workspaceId);
  const dateTime=clock(data?.timezone??'UTC');

  function open(next:FollowupEditor) {
    writer.clearError();
    setNotice('');
    setFollowup(next);
  }

  function update(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!followup) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    void writer.save({...fields,action:followup.action,id:followup.id,incidentId:incident.id},()=>{
      setNotice(followup.action==='add_followup'?'Follow-up added.':'Follow-up completed.');
      setFollowup(undefined);
      reload();
      onSaved();
    });
  }

  function status(item:HostelIncidentFollowup,today:string) {
    if (item.completedAt) return <Badge tone="sage">Complete</Badge>;
    if (item.dueOn<today) return <Badge tone="rose">Overdue</Badge>;
    return <Badge tone="sand">{item.dueOn===today?'Due today':'Open'}</Badge>;
  }

  return <Modal title={data?.title??incident.title} eyebrow="" wide className="arts-asset-editor hostel-editor"
    closeOnBackdrop={!writer.busy} onClose={()=>{if (!writer.busy) onClose()}}>
    <div className="modal-body hostel-incident-detail">
      {notice && <p role="status">{notice}</p>}
      {loading && !data && <p role="status">Loading incident…</p>}
      {error && <p className="error" role="alert">{error}{' '}
        <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
      {data && <>
        <p className="arts-asset-context">{campusName}{campusName && ' · '}
          <time dateTime={data.occurredAt}>{dateTime.format(new Date(data.occurredAt))}</time></p>
        <section aria-label="Boarders involved">
          <h3>Boarders involved</h3>
          <ul className="arts-assets-list hostel-incident-boarders">
            {data.boarders.map(item=><li key={item.id}>{item.name}{item.reference && ' · '+item.reference}</li>)}
          </ul>
        </section>
        <section aria-label="Incident description">
          <h3>What happened</h3>
          <p className="hostel-incident-text">{data.details}</p>
        </section>
        <section aria-label="Follow-ups">
          <header className="arts-assets-heading">
            <h3>Follow-ups</h3>
            {!followup && <button type="button" className="button"
              onClick={()=>open({action:'add_followup',id:crypto.randomUUID()})}>Add follow-up</button>}
          </header>
          {followup && <form onSubmit={update} key={followup.action+followup.id} className="hostel-incident-form">
            <fieldset disabled={writer.busy}>
              {followup.action==='add_followup'?<>
                <Field label="Follow-up task"><textarea name="task" maxLength={500} rows={2} required autoFocus/></Field>
                <Field label="Due date"><input type="date" name="dueOn" defaultValue={data.today} required/></Field>
              </>:<>
                <p className="hostel-incident-text">{followup.task}</p>
                <Field label="Completion note"><textarea name="outcome" maxLength={1000} rows={3} required autoFocus/></Field>
              </>}
              {writer.error && <p className="error" role="alert">{writer.error}</p>}
              <div className="arts-asset-form-actions">
                <button type="button" className="button" onClick={()=>{setFollowup(undefined);reload()}}>Cancel</button>
                <button type="submit" className="button primary">
                  {writer.busy?'Saving…':followup.action==='add_followup'?'Save follow-up':'Complete follow-up'}
                </button>
              </div>
            </fieldset>
          </form>}
          {data.followups.length ? <ul className="arts-assets-list" aria-label="Incident follow-ups">
            {data.followups.map(item=><li className="arts-asset-row" key={item.id}>
              <div className="arts-asset-main">
                <h4 className="hostel-incident-text">{item.task}</h4>
                <p>Due <time dateTime={item.dueOn}>{dueLabel(item.dueOn)}</time></p>
                {item.completedAt && <p>Completed <time dateTime={item.completedAt}>{dateTime.format(new Date(item.completedAt))}</time></p>}
                {item.outcome && <p className="hostel-incident-text">{item.outcome}</p>}
              </div>
              <div className="arts-asset-controls">
                {status(item,data.today)}
                {!item.completedAt && !followup && <button type="button" className="button" aria-label={'Complete '+item.task}
                  onClick={()=>open({action:'complete_followup',id:item.id,task:item.task})}>Mark complete</button>}
              </div>
            </li>)}
          </ul>:<p className="muted">No follow-ups added.</p>}
        </section>
      </>}
    </div>
  </Modal>;
}
