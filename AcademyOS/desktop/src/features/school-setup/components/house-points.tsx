'use client';

import {useState,type FormEvent} from 'react';
import {housePointLimit,type House,type HouseCampus,type HousePeriod,type HousePointAction,
  type HousePointEntry,type HousePointsData,type HousePointView,
} from '@/features/school-setup/lib/house-points';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsError} from '@/features/sports/components/sports-pe';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/workspace/houses';
type Editor =
  | {action:'create_house'|'record';id:string}
  | {action:'rename_house'|'archive_house'|'restore_house';id:string;house:House}
  | {action:'reverse';id:string;entry:HousePointEntry};

const titles:Record<HousePointAction,string>={
  create_house:'Add house',rename_house:'Rename house',archive_house:'Archive house',restore_house:'Restore house',
  record:'Record points',reverse:'Reverse entry',
};
const messages:Record<HousePointAction,string>={
  create_house:'House added.',rename_house:'House renamed.',archive_house:'House archived.',restore_house:'House restored.',
  record:'Points recorded.',reverse:'Entry reversed.',
};
const headings:Record<HousePointView,string>={setup:'Houses',ledger:'House points',standings:'House standings'};
const descriptions:Record<HousePointView,string>={
  setup:'Set up the houses that compete at each campus.',
  ledger:'Record points and review changes to campus standings.',
  standings:'Compare house points within each campus.',
};

const pointsLabel=(points:number)=>points>0?'+'+points.toLocaleString('en-IN'):points.toLocaleString('en-IN');
const yearDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);

export function HousePointsPanel({workspaceId,view}:{workspaceId:string;view:HousePointView}) {
  const [campus,setCampus]=useState<HouseCampus>();
  const [period,setPeriod]=useState<HousePeriod>('year');
  const [page,setPage]=useState(0);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const resource=useAcademicResource<HousePointsData>(endpoint+'?'+new URLSearchParams({
    workspaceId,view,period,page:String(page),...(campus?{campus:campus.id}:{}),
  }),true);
  const {data}=resource;
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));
  const setup=view==='setup';
  const ledger=view==='ledger';
  const canCreate=setup?!!data?.campuses.length:ledger&&!!data?.houses.some(house=>!house.archived);

  return <section id="house-points" className="arts-assets" aria-labelledby="house-points-title">
    <header className="arts-assets-heading">
      <div><h2 id="house-points-title">{headings[view]}</h2><p>{descriptions[view]}</p></div>
      {canCreate && <button type="button" className="button primary" onClick={()=>setEditor({
        action:setup?'create_house':'record',id:crypto.randomUUID(),
      })}>{setup?'Add house':'Record points'}</button>}
    </header>
    <div className="arts-assets-filters">
      <select aria-label="House campus" value={campus?.id??''} onChange={event=>{
        setCampus(campusOptions.find(item=>item.id===event.target.value));setPage(0);setMessage('');
      }}>
        <option value="">{ledger?'All assigned campuses':'All campuses'}</option>
        {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      {!setup && <select aria-label="Points period" value={data&&!data.academicYear?'all':period} disabled={!!data&&!data.academicYear} onChange={event=>{
        setPeriod(event.target.value as HousePeriod);setPage(0);setMessage('');
      }}>
        {(!data||data.academicYear) && <option value="year">{data?.academicYear?.name||'Current'} academic year</option>}
        <option value="all">All dates</option>
      </select>}
    </div>
    <AppToast message={message||undefined}/>
    <SportsError error={resource.error} reload={resource.reload}/>
    {resource.loading && !data&&<AppLoading label="Loading houses…"/>}
    {data && (setup?<ul className="arts-assets-list" aria-label="Configured houses">
      {data.houses.map(house=><li className="arts-asset-row" key={house.id}>
        <div className="arts-asset-main"><h3>{house.name}</h3><p>{campusNames.get(house.campusId)}</p></div>
        <div className="arts-asset-controls">
          <Badge tone="neutral">{house.archived?'Archived':'Active'}</Badge>
          <button type="button" className="text-button" aria-label={'Rename '+house.name+' at '+campusNames.get(house.campusId)}
            onClick={()=>setEditor({action:'rename_house',id:house.id,house})}>Rename</button>
          <button type="button" className="text-button" aria-label={(house.archived?'Restore ':'Archive ')+house.name+' at '+campusNames.get(house.campusId)}
            onClick={()=>setEditor({action:house.archived?'restore_house':'archive_house',id:house.id,house})}>
            {house.archived?'Restore':'Archive'}
          </button>
        </div>
      </li>)}
      {!data.houses.length && <li className="arts-assets-message">{data.campuses.length
        ?'Add the first house at this campus.':'Create a campus before adding houses.'}</li>}
    </ul>:<>
      {data.standings.length?<div className="house-standings">
        {data.campuses.map(item=>{
          const rows=data.standings.filter(row=>row.campusId===item.id);
          return rows.length>0 && <div key={item.id}>
            <h3>{item.name}</h3>
            <ol className="arts-assets-list" aria-label={item.name+' standings'}>
              {rows.map(row=><li key={row.id} className="house-standing">
                <span aria-label={'Rank '+row.rank}>{row.rank}</span>
                <strong>{row.name}</strong>
                {row.archived && <Badge tone="neutral">Archived</Badge>}
                <span>{row.points.toLocaleString('en-IN')} pts</span>
              </li>)}
            </ol>
          </div>;
        })}
      </div>:<p className="arts-assets-message">{ledger && !data.campuses.length
        ?'Ask your School Admin to assign you to a campus.':'Houses appear after School Admin sets them up for a campus.'}</p>}
      {ledger && <div className="house-history">
        <h3>Point history</h3>
        {data.records.length?<ul className="arts-assets-list" aria-label="House point entries">
          {data.records.map(entry=><li className="arts-asset-row" key={entry.id}>
            <div className="arts-asset-main">
              <h4>{pointsLabel(entry.points)} · {entry.houseName}</h4>
              <p>{entry.reason}</p>
              {entry.reversedReason && <p>Reverses “{entry.reversedReason}”</p>}
              <p>{campusNames.get(entry.campusId)} · {yearDate(entry.date)}</p>
              <p>{entry.author??'Former staff'} · <time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString('en-IN',{
                day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',
              })}</time></p>
            </div>
            <div className="arts-asset-controls">
              {entry.reverses?<Badge tone="sand">Reversal</Badge>:entry.reversed?<Badge tone="neutral">Reversed</Badge>
                :<button type="button" className="text-button" aria-label={'Reverse '+entry.reason+' for '+entry.houseName}
                  onClick={()=>setEditor({action:'reverse',id:crypto.randomUUID(),entry})}>Reverse</button>}
            </div>
          </li>)}
        </ul>:<p className="arts-assets-message">No point entries for this period.</p>}
        <Pagination page={page} hasMore={data.hasMore} onChange={setPage} loading={resource.loading}/>
      </div>}
    </>)}
    {editor && data && <HouseEditor key={editor.action+editor.id} editor={editor} workspaceId={workspaceId}
      data={data} campusId={campus?.id} onClose={()=>setEditor(undefined)} onSaved={date=>{
        if (date && data.academicYear && (date<data.academicYear.start || date>data.academicYear.end)) setPeriod('all');
        setMessage(messages[editor.action]);setEditor(undefined);setPage(0);resource.reload();
      }}/>}
  </section>;
}

function HouseEditor({workspaceId,editor,data,campusId,onClose,onSaved}:{
  workspaceId:string;editor:Editor;data:HousePointsData;campusId?:string;onClose:()=>void;onSaved:(date?:string)=>void;
}) {
  const {action,id}=editor;
  const house='house' in editor?editor.house:undefined;
  const entry='entry' in editor?editor.entry:undefined;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const active=data.houses.filter(item=>!item.archived);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,workspaceId,id,action,revision:house?.revision,entryId:entry?.id,
          ...(action==='record'?{points:Number(fields.points)*(fields.direction==='deduct'?-1:1)}:{})}),
      });
      onSaved(typeof fields.date==='string'?fields.date:undefined);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The house points change could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={titles[action]} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {action==='create_house' && <Field label="Campus"><select name="campusId" required
          defaultValue={campusId??(data.campuses.length===1?data.campuses[0].id:'')}>
          <option value="">Choose a campus</option>
          {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        {(action==='create_house'||action==='rename_house') && <Field label="House name">
          <input name="name" required maxLength={60} defaultValue={house?.name}/>
        </Field>}
        {action==='archive_house' && <p>Archive {house?.name}? Its point history will stay available.</p>}
        {action==='restore_house' && <p>Restore {house?.name} so staff can record new points?</p>}
        {action==='record' && <>
          <Field label="House"><select name="houseId" required defaultValue={active.length===1?active[0].id:''}>
            <option value="">Choose a house</option>
            {data.campuses.map(item=>{
              const houses=active.filter(candidate=>candidate.campusId===item.id);
              return houses.length>0 && <optgroup key={item.id} label={item.name}>
                {houses.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
              </optgroup>;
            })}
          </select></Field>
          <div className="arts-asset-fields">
            <Field label="Entry"><select name="direction"><option value="add">Add points</option><option value="deduct">Deduct points</option></select></Field>
            <Field label="Points"><input name="points" type="number" required min={1} max={housePointLimit} step={1} inputMode="numeric"/></Field>
          </div>
          <Field label="Effective date"><input name="date" required type="date" max={data.today} defaultValue={data.today}/></Field>
        </>}
        {entry && <p>Apply {pointsLabel(-entry.points)} points to {entry.houseName} on {yearDate(entry.date)} to reverse “{entry.reason}”.</p>}
        {(action==='record'||action==='reverse') && <Field label={action==='reverse'?'Correction reason':'Reason'}>
          <input name="reason" required maxLength={160} placeholder={action==='record'?'e.g. Won the inter-house relay':undefined}/>
        </Field>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':titles[action]}</button>
      </div>
    </form>
  </Modal>;
}
