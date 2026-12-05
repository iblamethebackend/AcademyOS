'use client';

import {useDeferredValue,useId,useState,type FormEvent} from 'react';
import {dateLabel} from '@/lib/teacher/model';
import {sportsCalendarChanged,type SportsAction,type SportsBookingAction,type SportsCalendar,
  type SportsCampusSummary,type SportsFixture,type SportsPage,type SportsRosterMember,type SportsStudent,type SportsTeam,
} from '@/lib/sports-pe';
import {Badge,Field,Modal} from './ui';
import {AppError,AppLoading,AppToast} from './ui/workspace-data';
import {Card,DataTable} from './ui/workspace-surface';
import {academicRequest,useAcademicRequest,useAcademicResource,type AcademicRequest} from './use-academic-resource';
import './performing-arts-assets.css';
import './sports-pe.css';

const endpoint='/api/staff/sports';
const views={teams:'Teams',fixtures:'Fixtures',results:'Results'} as const;
type BoardView=keyof typeof views;

type Editor =
  | {action:'create_team';id:string}
  | {action:'edit_team';id:string;team:SportsTeam}
  | {action:'schedule_fixture';id:string;team:SportsTeam}
  | {action:'edit_fixture'|'record_result'|'cancel_fixture';id:string;fixture:SportsFixture};

const editorTitles = {
  create_team:'Create team',edit_team:'Edit team',schedule_fixture:'Schedule fixture',
  edit_fixture:'Edit fixture',record_result:'Record result',cancel_fixture:'Cancel fixture',
} as const;

const fixtureStatus={scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled'} as const;

export function sportsUrl(workspaceId:string,view:string,params:Record<string,string>={}) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,...params});
}

export function saveSports(workspaceId:string,action:SportsAction|SportsBookingAction,id:string,values:Record<string,unknown>,request:AcademicRequest=academicRequest) {
  return request(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,workspaceId,action,id}),
  });
}

export function SportsError({error,reload}:{error?:string;reload:()=>void}) {
  return error?<AppError message={error} onRetry={reload}/>:null;
}

export function SportsPagination({page,hasMore,onChange,loading}:{
  page:number;hasMore:boolean|undefined;onChange:(next:number)=>void;loading:boolean;
}) {
  if (!page && !hasMore) return null;
  return <div className="arts-assets-pagination">
    <button type="button" className="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!hasMore||loading||page>=10000} onClick={()=>onChange(page+1)}>Next</button>
  </div>;
}

export function SportsBoard({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<BoardView>('teams');
  const [campus,setCampus]=useState('');
  const [campusName,setCampusName]=useState('');
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState('');
  const search=useDeferredValue(query.trim());
  const [editor,setEditor]=useState<Editor>();
  const [roster,setRoster]=useState<SportsTeam>();
  const [message,setMessage]=useState('');
  const resource=useAcademicResource<SportsPage<SportsTeam|SportsFixture>>(sportsUrl(workspaceId,view,{
    page:String(page),q:search,...(campus?{campus}:{}),
  }),true);
  const {data}=resource;
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  function changeView(next:BoardView) {
    setView(next);setPage(0);setQuery('');setMessage('');
  }

  function onSaved(action:Editor['action']) {
    setEditor(undefined);
    if (action==='create_team') changeView('teams');
    if (action==='schedule_fixture') changeView('fixtures');
    if (action==='record_result' || action==='cancel_fixture') changeView('results');
    resource.reload();
    if (action!=='create_team' && action!=='edit_team') {
      window.dispatchEvent(new CustomEvent(sportsCalendarChanged,{detail:workspaceId}));
    }
    const feedback={
      create_team:'Team created.',edit_team:'Team updated.',schedule_fixture:'Fixture scheduled.',
      edit_fixture:'Fixture updated.',record_result:'Result recorded.',cancel_fixture:'Fixture cancelled.',
    };
    setMessage(feedback[action]);
  }

  return <section id="sports-pe" className="arts-assets" aria-labelledby="sports-pe-title">
    <header className="arts-assets-heading">
      <div><h2 id="sports-pe-title">Sports &amp; PE</h2><p>Manage campus teams, student rosters, and fixtures.</p></div>
      {view==='teams' && !!data?.campuses.length &&
        <button type="button" className="button primary" onClick={()=>setEditor({action:'create_team',id:crypto.randomUUID()})}>Create team</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Sports records">
      {(Object.keys(views) as BoardView[]).map(key=><button type="button" key={key} className="button"
        aria-pressed={view===key} onClick={()=>{if(view!==key)changeView(key)}}>{views[key]}</button>)}
    </nav>
    <div className="arts-assets-filters">
      <input type="search" maxLength={100} aria-label={'Search '+views[view].toLowerCase()} value={query}
        placeholder={view==='teams'?'Team or sport':'Team, opponent or venue'} onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
      <select aria-label="Filter by campus" value={campus} disabled={!data?.campuses.length&&!campus}
        onChange={event=>{setCampus(event.target.value);setCampusName(event.target.selectedOptions[0].text);setPage(0)}}>
        <option value="">All assigned campuses</option>
        {data?.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)
          ?? (campus && <option value={campus}>{campusName}</option>)}
      </select>
    </div>
    <AppToast message={message||undefined}/>
    {resource.loading && !data && <AppLoading label={'Loading '+views[view].toLowerCase()+'…'}/>}
    <SportsError error={resource.error} reload={resource.reload}/>
    {resource.error && campus && <button type="button" className="text-button" onClick={()=>{setCampus('');setPage(0)}}>Clear campus filter</button>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label={views[view]}>
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        {'opponent' in record ? <>
          <div className="arts-asset-main">
            <h3>{record.teamName} vs {record.opponent}</h3>
            <p>{record.sport} · {campusNames.get(record.campusId)} · {record.venue}</p>
            <p>{dateLabel(record.date)} · <span className="sports-time">{record.startsAt}–{record.endsAt}</span></p>
            {record.result && <p><strong>Result</strong> {record.result}</p>}
          </div>
          <div className="arts-asset-controls">
            <Badge tone={record.status==='completed'?'sage':record.date<data.today && record.status==='scheduled'?'sand':'neutral'}>
              {record.status==='scheduled' && record.date<data.today?'Result due':fixtureStatus[record.status]}
            </Badge>
            {record.status==='scheduled' && <>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'edit_fixture',id:record.id,fixture:record})}>Edit</button>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'cancel_fixture',id:record.id,fixture:record})}>Cancel fixture</button>
              {record.date<=data.today && <button type="button" className="button"
                onClick={()=>setEditor({action:'record_result',id:record.id,fixture:record})}>Record result</button>}
            </>}
          </div>
        </> : <>
          <div className="arts-asset-main">
            <h3>{record.name}</h3>
            <p>{record.sport} · {campusNames.get(record.campusId)} · {record.size} {record.size===1?'student':'students'}</p>
          </div>
          <div className="arts-asset-controls">
            <button type="button" className="text-button" onClick={()=>setEditor({action:'edit_team',id:record.id,team:record})}>Edit</button>
            <button type="button" className="button" onClick={()=>setRoster(record)}>Manage roster</button>
            <button type="button" className="button" onClick={()=>setEditor({action:'schedule_fixture',id:crypto.randomUUID(),team:record})}>Schedule fixture</button>
          </div>
        </>}
      </li>)}
    </ul> : <p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      : search?'No records match that search.'
      : view==='teams'?'Create a team to start adding students and scheduling fixtures.'
      : view==='fixtures'?'No scheduled fixtures. Open Teams to schedule one.'
      :'Completed and cancelled fixtures will appear here.'}</p>)}
    <SportsPagination page={page} hasMore={data?.hasMore} onChange={setPage} loading={resource.loading}/>
    {editor && data && <SportsEditor key={editor.action+editor.id} workspaceId={workspaceId} editor={editor}
      campuses={data.campuses} campus={campus} today={data.today} onSaved={onSaved} onClose={()=>setEditor(undefined)}/>}
    {roster && <SportsRoster workspaceId={workspaceId} team={roster}
      onChanged={resource.reload} onClose={()=>setRoster(undefined)}/>}
  </section>;
}

function SportsEditor({workspaceId,editor,campuses,campus,today,onSaved,onClose}:{
  workspaceId:string;editor:Editor;campuses:SportsPage<never>['campuses'];campus:string;today:string;
  onSaved:(action:Editor['action'])=>void;onClose:()=>void;
}) {
  const request=useAcademicRequest();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {action,id}=editor;
  const team='team' in editor?editor.team:undefined;
  const fixture='fixture' in editor?editor.fixture:undefined;
  const isTeam=action==='create_team'||action==='edit_team';
  const isSchedule=action==='schedule_fixture'||action==='edit_fixture';
  const subject=fixture?fixture.teamName+' vs '+fixture.opponent:team?.name;
  const venueListId=useId();
  const fixtureCampus=fixture?.campusId??team?.campusId;
  const venues=useAcademicResource<SportsCalendar>(isSchedule&&fixtureCampus
    ?sportsUrl(workspaceId,'bookings',{campus:fixtureCampus}):undefined);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setError('');setBusy(true);
    try {
      await saveSports(workspaceId,action,id,{...fields,teamId:team?.id,revision:fixture?.revision??team?.revision},request);
      onSaved(action);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The change could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={editorTitles[action]} eyebrow="" className="arts-asset-editor"
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <form onSubmit={submit} className="modal-body">
      <fieldset disabled={busy}>
        {!isTeam && <p className="arts-asset-context">{subject}</p>}
        {isTeam && <>
          <Field label="Team name"><input name="name" maxLength={80} required defaultValue={team?.name}/></Field>
          <Field label="Sport"><input name="sport" maxLength={60} required defaultValue={team?.sport}/></Field>
          {action==='create_team' && <Field label="Campus">
            <select name="campusId" required defaultValue={campus || (campuses.length===1?campuses[0].id:'')}>
              <option value="">Choose a campus</option>
              {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>}
        </>}
        {isSchedule && <>
          <Field label="Opponent"><input name="opponent" required maxLength={100} defaultValue={fixture?.opponent}/></Field>
          <Field label="Venue"><input name="venue" required maxLength={100} defaultValue={fixture?.venue} list={venueListId}/></Field>
          <datalist id={venueListId}>{venues.data?.venues.map(venue=><option key={venue.id} value={venue.name}/>)}</datalist>
          <Field label="Fixture date"><input name="date" type="date" required defaultValue={fixture?.date??today}/></Field>
          <div className="arts-asset-fields">
            <Field label="Start time"><input name="startsAt" type="time" required defaultValue={fixture?.startsAt}/></Field>
            <Field label="End time"><input name="endsAt" type="time" required defaultValue={fixture?.endsAt}/></Field>
          </div>
        </>}
        {action==='record_result' && <Field label="Result">
          <input name="result" placeholder="e.g. Won 3–1" required maxLength={160}/>
        </Field>}
        {action==='cancel_fixture' && <p>The fixture will move to Results as cancelled.</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Back</button>
        <button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':action==='edit_team'||action==='edit_fixture'?'Save changes':editorTitles[action]}
        </button>
      </div>
    </form>
  </Modal>;
}

function SportsRoster({workspaceId,team,onChanged,onClose}:{
  workspaceId:string;team:SportsTeam;onChanged:()=>void;onClose:()=>void;
}) {
  const request=useAcademicRequest();
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState('');
  const [student,setStudent]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const search=useDeferredValue(query.trim());
  const roster=useAcademicResource<SportsPage<SportsRosterMember>>(sportsUrl(workspaceId,'roster',{
    teamId:team.id,page:String(page),
  }),true);
  const matches=useAcademicResource<SportsPage<SportsStudent>>(search?sportsUrl(workspaceId,'students',{
    teamId:team.id,q:search,
  }):undefined);

  async function update(action:'add_member'|'remove_member',id:string) {
    if (busy) return;
    setBusy(true);setError('');setMessage('');
    try {
      await saveSports(workspaceId,action,id,{teamId:team.id,studentId:student},request);
      if (action==='add_member') {setStudent('');setQuery('');}
      else if (page>0 && roster.data?.records.length===1) setPage(page-1);
      setMessage(action==='add_member'?'Student added to roster.':'Student removed from roster.');
      roster.reload();matches.reload();onChanged();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The roster change could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={team.name+' roster'} eyebrow="" className="arts-asset-editor"
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <div className="modal-body sports-roster">
      <form onSubmit={event=>{event.preventDefault();if(student)void update('add_member',crypto.randomUUID())}}>
        <fieldset disabled={busy}>
          <Field label="Find a student"><input type="search" maxLength={100} placeholder="Name or admission number"
            value={query} onChange={event=>{setQuery(event.target.value);setStudent('')}}/></Field>
          {search && <Field label="Student"><select required value={student}
            disabled={matches.loading || search!==query.trim()} onChange={event=>setStudent(event.target.value)}>
            <option value="">{matches.loading?'Searching…':matches.data?.records.length?'Choose a student':'No matching students'}</option>
            {matches.data?.records.map(item=><option key={item.id} value={item.id}>{item.name} · {item.reference}</option>)}
          </select></Field>}
          <SportsError error={matches.error} reload={matches.reload}/>
          <button className="button primary" type="submit" disabled={!student||matches.loading||search!==query.trim()}>Add student</button>
        </fieldset>
      </form>
      <AppToast message={message||undefined}/>
      {error && <p className="error" role="alert">{error}</p>}
      <h3>Current roster</h3>
      <SportsError error={roster.error} reload={roster.reload}/>
      {roster.loading && !roster.data&&<AppLoading label="Loading roster…"/>}
      {roster.data && (roster.data.records.length?<ul className="arts-assets-list" aria-label="Current roster">
        {roster.data.records.map(item=><li key={item.id} className="arts-ensemble-member">
          <span>{item.name??'Student no longer assigned to this campus'}</span>
          <button className="text-button" type="button" disabled={busy}
            aria-label={'Remove '+(item.name??'former student')} onClick={()=>void update('remove_member',item.id)}>Remove</button>
        </li>)}
      </ul>:<p>No students are on this roster yet.</p>)}
      <SportsPagination page={page} hasMore={roster.data?.hasMore} onChange={setPage} loading={roster.loading||busy}/>
    </div>
  </Modal>;
}

const summaryColumns=[
  ['teams','Teams'],['participants','Students'],['scheduled','Upcoming fixtures'],
  ['awaitingResults','Results due'],['completed','Completed fixtures'],
  ['onLoan','Equipment on loan'],['needsRepair','Needs repair'],
] as const;

export function DirectorSportsSummary({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<SportsPage<SportsCampusSummary>>(sportsUrl(workspaceId,'summary'),true);
  const data=resource.data;
  const names=new Map(data?.campuses.map(campus=>[campus.id,campus.name]));

  return <Card title="Campus activity">
    {resource.loading && !data&&<AppLoading label="Loading sports activity…"/>}
    <SportsError error={resource.error} reload={resource.reload}/>
    {data && (data.records.length?<>
      <div className="sports-summary-table">
        <DataTable label="Sports activity by campus" headers={['Campus',...summaryColumns.map(([,label])=>label)]}>
          {data.records.map(record=><tr key={record.campusId}>
            <th scope="row">{names.get(record.campusId)}</th>
            {summaryColumns.map(([key])=><td key={key}>{record[key]}</td>)}
          </tr>)}
        </DataTable>
      </div>
      <ul className="sports-summary-campuses" aria-label="Sports activity by campus">
        {data.records.map(record=><li key={record.campusId}>
          <h3>{names.get(record.campusId)}</h3>
          <dl>
            {summaryColumns.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{record[key]}</dd></div>)}
          </dl>
        </li>)}
      </ul>
    </>:<p>Add a campus in School Admin to see sports activity.</p>)}
  </Card>;
}
