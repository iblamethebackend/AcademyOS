'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {awardKinds,type AwardFixture,type AwardKind,type AwardPage,type AwardRecipient,
  type AwardRecipientKind,type AwardTally,type SportsAward,
} from '@/features/sports/lib/sports-awards';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsError} from './sports-pe';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/sports/awards';
type Campus=AwardPage<never>['campuses'][number];
type Editor =
  | {action:'create';id:string}
  | {action:'edit'|'void';id:string;award:SportsAward};
const editorTitles={create:'Record sports award',edit:'Edit sports award',void:'Void sports award'} as const;
const activityMessages={create:'Award recorded.',edit:'Award updated.',void:'Award voided.'} as const;

function awardUrl(workspaceId:string,view:string,params:Record<string,string>={}) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,...params});
}

export function SportsAwards({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState<Campus>();
  const [kind,setKind]=useState('');
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<AwardPage<SportsAward>>(awardUrl(workspaceId,'awards',{
    page:String(page),q:search,...(campus?{campus:campus.id}:{}),...(kind?{kind}:{}),
  }),true);
  const {data}=resource;
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  return <section id="sports-awards" className="arts-assets" aria-labelledby="sports-awards-title">
    <header className="arts-assets-heading">
      <div><h2 id="sports-awards-title">Medals &amp; achievements</h2><p>Record awards for students and teams at your assigned campuses.</p></div>
      {!!data?.campuses.length && <button type="button" className="button primary"
        onClick={()=>setEditor({action:'create',id:crypto.randomUUID()})}>Record award</button>}
    </header>
    <div className="arts-assets-filters">
      <input type="search" aria-label="Search sports awards" placeholder="Award, event, sport or recipient" maxLength={100}
        value={query} onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
      <select aria-label="Award campus" value={campus?.id??''} onChange={event=>{
        setCampus(campusOptions.find(item=>item.id===event.target.value));setPage(0);
      }}>
        <option value="">All assigned campuses</option>
        {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <select aria-label="Award type filter" value={kind} onChange={event=>{setKind(event.target.value);setPage(0)}}>
        <option value="">All award types</option>
        {Object.entries(awardKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <AppToast message={message||undefined}/>
    <SportsError error={resource.error} reload={resource.reload}/>
    {resource.loading && !data&&<AppLoading label="Loading awards…"/>}
    {data && (data.records.length?<ul className="arts-assets-list" aria-label="Sports awards">
      {data.records.map(award=><li key={award.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{award.title}</h3>
          <p>{award.recipient} · {award.recipientKind==='team'?'Team':'Student'} · {campusNames.get(award.campusId)}</p>
          <p>{award.sport} · {award.event} · {dateLabel(award.date)}</p>
          {award.fixture && <p>Fixture vs {award.fixture.opponent} · {dateLabel(award.fixture.date)}</p>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={award.kind==='gold'?'sand':'neutral'}>{awardKinds[award.kind]}</Badge>
          <button type="button" className="text-button" aria-label={'Edit '+award.title+' for '+award.recipient}
            onClick={()=>setEditor({action:'edit',id:award.id,award})}>Edit</button>
          <button type="button" className="text-button" aria-label={'Void '+award.title+' for '+award.recipient}
            onClick={()=>setEditor({action:'void',id:award.id,award})}>Void</button>
        </div>
      </li>)}
    </ul>:<p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :search||kind?'No awards match your filters.':'Record the first award for this selection.'}</p>)}
    <Pagination page={page} onChange={setPage} hasMore={data?.hasMore} loading={resource.loading}/>
    {editor && data && <AwardEditor key={editor.action+editor.id} editor={editor} workspaceId={workspaceId}
      data={data} campusId={campus?.id} onClose={()=>setEditor(undefined)} onSaved={()=>{
        setEditor(undefined);
        if (editor.action==='create') {setQuery('');setKind('');setCampus(undefined);setPage(0);}
        else if (page>0 && data.records.length===1) setPage(page-1);
        setMessage(activityMessages[editor.action]);resource.reload();
      }}/>}
  </section>;
}

function AwardEditor({editor,workspaceId,data,campusId,onSaved,onClose}:{
  editor:Editor;workspaceId:string;data:AwardPage<SportsAward>;campusId?:string;onSaved:()=>void;onClose:()=>void;
}) {
  const {id,action}=editor;
  const award='award' in editor?editor.award:undefined;
  const [campus,setCampus]=useState(campusId??(data.campuses.length===1?data.campuses[0].id:''));
  const [recipientKind,setRecipientKind]=useState<AwardRecipientKind>('student');
  const [query,setQuery]=useState('');
  const [recipient,setRecipient]=useState('');
  const [sport,setSport]=useState(award?.sport??'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const search=useDebouncedValue(query.trim());
  const creating=action==='create';
  const voiding=action==='void';
  const lookup=useAcademicResource<AwardPage<AwardRecipient>>(creating&&campus&&(recipientKind==='team'||search)
    ?awardUrl(workspaceId,recipientKind==='team'?'teams':'students',{campus,q:search}):undefined);
  const fixtures=useAcademicResource<AwardPage<AwardFixture>>(creating&&recipientKind==='team'&&recipient
    ?awardUrl(workspaceId,'fixtures',{campus,team:recipient}):undefined);
  const deferred=search!==query.trim();

  function resetRecipient() {setQuery('');setRecipient('');}

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (creating&&(!recipient||deferred||lookup.loading))) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setError('');setBusy(true);
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,workspaceId,awardId:id,action,revision:award?.revision,
          campusId:campus,recipientKind,recipientId:recipient}),
      });
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The award could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={editorTitles[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {creating && <>
          <div className="arts-asset-fields">
            <Field label="Campus"><select required value={campus} onChange={event=>{setCampus(event.target.value);resetRecipient()}}>
              <option value="">Choose a campus</option>
              {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select></Field>
            <Field label="Recipient type"><select value={recipientKind} onChange={event=>{
              setRecipientKind(event.target.value as AwardRecipientKind);resetRecipient();
            }}>
              <option value="student">Student</option><option value="team">Team</option>
            </select></Field>
          </div>
          {campus && <>
            <Field label={recipientKind==='team'?'Find a team':'Find a student'}><input type="search" maxLength={100}
              placeholder={recipientKind==='team'?'Team or sport':'Name or admission number'} value={query}
              onChange={event=>{setQuery(event.target.value);setRecipient('')}}/></Field>
            {(search||recipientKind==='team') && <Field label={recipientKind==='team'?'Team':'Student'}>
              <select required value={recipient} disabled={lookup.loading||deferred} onChange={event=>{
                setRecipient(event.target.value);
                if (recipientKind==='team') setSport(lookup.data?.records.find(item=>item.id===event.target.value)?.reference??'');
              }}>
                <option value="">{lookup.loading?'Searching…':lookup.data?.records.length?'Choose a recipient':'No matches'}</option>
                {lookup.data?.records.map(item=><option key={item.id} value={item.id}>{item.name} · {item.reference}</option>)}
              </select>
            </Field>}
            <SportsError error={lookup.error} reload={lookup.reload}/>
          </>}
          {!!fixtures.data?.records.length && <Field label="Completed fixture (optional)">
            <select name="fixtureId" key={recipient}><option value="">No linked fixture</option>
              {fixtures.data.records.map(fixture=><option key={fixture.id} value={fixture.id}>vs {fixture.opponent} · {dateLabel(fixture.date)}</option>)}
            </select>
          </Field>}
          <SportsError error={fixtures.error} reload={fixtures.reload}/>
        </>}
        {award && <p className="arts-asset-context"><strong>{award.recipient}</strong> · {award.event}</p>}
        {voiding?<p>Void {award?.title}? It will be removed from the register and medal tally.</p>:<>
          <Field label="Award title"><input required name="title" maxLength={100} defaultValue={award?.title} placeholder="e.g. District runners-up"/></Field>
          <Field label="Event"><input required name="event" maxLength={100} defaultValue={award?.event}/></Field>
          <Field label="Sport"><input required name="sport" maxLength={60} value={sport} onChange={event=>setSport(event.target.value)}/></Field>
          <div className="arts-asset-fields">
            <Field label="Award type"><select name="kind" required defaultValue={award?.kind??''}>
              <option value="">Choose an award</option>
              {Object.entries(awardKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select></Field>
            <Field label="Award date"><input name="date" type="date" required max={data.today} defaultValue={award?.date??data.today}/></Field>
          </div>
        </>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy||(creating&&(!recipient||lookup.loading||deferred))}>
          {busy?'Saving…':voiding?'Void award':creating?'Record award':'Save changes'}
        </button>
      </div>
    </form>
  </Modal>;
}

export function DirectorAwardsTally({workspaceId}:{workspaceId:string}) {
  const resource=useAcademicResource<AwardPage<AwardTally>>(awardUrl(workspaceId,'summary'),true);
  const data=resource.data;
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  return <section className="arts-assets" aria-labelledby="director-awards-title">
    <header className="arts-assets-heading">
      <div><h2 id="director-awards-title">Medal tally</h2><p>Recorded sports medals and recognitions by campus.</p></div>
    </header>
    <SportsError error={resource.error} reload={resource.reload}/>
    {resource.loading && !data&&<AppLoading label="Loading medal tally…"/>}
    {data && (data.records.length?<ul className="arts-assets-list awards-tally" aria-label="Campus medal totals">
      {data.records.map(row=><li key={row.campusId} className="arts-asset-row">
        <h3>{campusNames.get(row.campusId)}</h3>
        <dl>{(Object.keys(awardKinds) as AwardKind[]).map(kind=><div key={kind}>
          <dt>{awardKinds[kind]}</dt><dd>{row[kind]}</dd>
        </div>)}</dl>
      </li>)}
    </ul>:<p className="arts-assets-message">No campuses are set up yet.</p>)}
  </section>;
}
