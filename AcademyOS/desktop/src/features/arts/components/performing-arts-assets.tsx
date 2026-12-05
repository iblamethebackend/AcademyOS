'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {artsReservationChangeEvent} from '@/features/arts/lib/arts-performances';
import {sportsEquipmentCategories} from '@/features/sports/lib/sports-pe';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {assetCategories,assetConditions,assetViews,type AssetAction,type AssetBorrower,type AssetCampus,
  type AssetCondition,type AssetPage,type AssetView,type BorrowerKind,type DepartmentAsset,type DepartmentAssetLoan} from '@/features/arts/lib/performing-arts';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const equipment = {
  arts: {endpoint:'/api/staff/performing-arts',id:'performing-arts-assets',title:'Performing arts assets',
    description:'Track instruments, costumes, props, and stage equipment across your assigned campuses.',
    categories:assetCategories,example:'e.g. Student violin',empty:'Register an instrument, costume, prop, or piece of stage equipment.'},
  sports: {endpoint:'/api/staff/sports/equipment',id:'sports-equipment',title:'Sports equipment',
    description:'Track equipment loans, returns, and condition at your assigned campuses.',
    categories:sportsEquipmentCategories,example:'e.g. Match football',empty:'Register the first piece of sports equipment.'},
} as const;
type Equipment = (typeof equipment)[keyof typeof equipment];
const actionCopy:Record<AssetAction,[title:string,button:string,success:string]> = {
  add:['Register an asset','Register asset','Asset registered.'],
  edit:['Edit asset','Save changes','Asset updated.'],
  checkout:['Check out asset','Check out','Asset checked out.'],
  return:['Record a return','Record return','Return recorded.'],
  condition:['Update condition','Save condition','Condition updated.'],
};
const emptyCopy:Record<Exclude<AssetView,'assets'>,string> = {
  loans:'No assets are on loan.',
  overdue:'No overdue loans.',
  repairs:'No assets need repair.',
  returns:'Returned assets will appear here.',
};
type Editor = {id:string;action:AssetAction;asset?:DepartmentAsset;loan?:DepartmentAssetLoan};

export function DepartmentAssets({workspaceId,department='arts'}:{workspaceId:string;department?:keyof typeof equipment}) {
  const config=equipment[department];
  const {endpoint}=config;
  const headingId=department==='arts'?'arts-assets-title':config.id+'-title';
  const [view,setView]=useState<AssetView>('assets');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,view,page:String(page),q:search,...(campus?{campus}:{})});
  const resource=useAcademicResource<AssetPage<DepartmentAsset|DepartmentAssetLoan>>(endpoint+'?'+params,true);
  const {reload}=resource;
  useEffect(()=>{
    if (department!=='arts') return;
    function refresh(event:Event) {
      if (event instanceof CustomEvent && event.detail===workspaceId) reload();
    }
    window.addEventListener(artsReservationChangeEvent,refresh);
    return ()=>window.removeEventListener(artsReservationChangeEvent,refresh);
  },[workspaceId,reload,department]);
  const data=resource.data;
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));

  function open(action:AssetAction,details:Pick<Editor,'asset'|'loan'>={}) {
    const id=(action==='edit'?details.asset?.id:details.loan?.id) ?? crypto.randomUUID();
    setError('');setEditor({id,action,...details});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setError('');setMessage('');setBusy(true);
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,id:editor.id,action:editor.action,assetId:editor.asset?.id,revision:editor.asset?.revision,
      })});
      setMessage(actionCopy[editor.action][2]);setEditor(undefined);
      if (page>0 && data?.records.length===1 && (editor.action==='return' || (editor.action==='condition' && view==='repairs' && fields.condition!=='needs_repair'))) setPage(page-1);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The asset change could not be saved.');
    } finally {setBusy(false)}
  }

  return <section id={config.id} className="arts-assets" aria-labelledby={headingId}>
    <header className="arts-assets-heading">
      <div><h2 id={headingId}>{config.title}</h2><p>{config.description}</p></div>
      {!!data?.campuses.length && view==='assets' && <button className="button primary" type="button" onClick={()=>open('add')}>Register asset</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Asset views">
      {(Object.keys(assetViews) as AssetView[]).map(item=><button key={item} className="button" type="button" aria-pressed={view===item} onClick={()=>{
        if (item!==view) {setView(item);setPage(0);setQuery('');setMessage('')}
      }}>{assetViews[item]}</button>)}
    </nav>
    <div className="arts-assets-filters">
      <input type="search" aria-label="Search assets and loans" value={query} maxLength={100}
        placeholder={view==='assets'||view==='repairs'?'Asset name or code':'Asset, code or borrower'}
        onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
      {!!data?.campuses.length && <select aria-label="Filter by campus" value={campus} onChange={event=>{setCampus(event.target.value);setPage(0)}}>
        <option value="">All assigned campuses</option>
        {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>}
    </div>
    <AppToast message={message||undefined}/>
    {resource.loading && !data&&<AppLoading label="Loading asset records…"/>}
    {resource.error && <AppError message={<>{resource.error}{campus && <> <button type="button" className="text-button"
        onClick={()=>{setCampus('');setPage(0)}}>Clear campus filter</button></>}</>} onRetry={resource.reload}/>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label={assetViews[view]}>
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{record.name} <small>{record.code}</small></h3>
          {'category' in record ? <>
            <p>{[record.category,campusNames.get(record.campusId),record.location].filter(Boolean).join(' · ')}</p>
            {record.nextReservedOn && <p>{record.nextReservedOn===data.today?'Reserved today':'Reserved '+dateLabel(record.nextReservedOn)}</p>}
            {record.conditionNote && <p>{record.conditionNote}</p>}
          </> : <>
            <p>{record.borrowerName} · {record.borrowerKind==='student'?'Student':'Staff'} · {campusNames.get(record.campusId)}</p>
            <p>Issued {dateLabel(record.issuedOn)} · Due {dateLabel(record.dueOn)}{record.returnedOn && ' · Returned '+dateLabel(record.returnedOn)}</p>
            {record.returnNote && <p>{record.returnNote}</p>}
          </>}
        </div>
        <div className="arts-asset-controls">
          {'category' in record ? <>
            {record.onLoan ? <Badge tone="neutral">On loan</Badge> :
              <Badge tone={record.condition==='needs_repair'?'sand':'neutral'}>{assetConditions[record.condition]}</Badge>}
            <button type="button" className="text-button" onClick={()=>open('edit',{asset:record})}>Edit</button>
            {!record.onLoan && <button type="button" className="text-button" onClick={()=>open('condition',{asset:record})}>Update condition</button>}
            {!record.onLoan && record.condition!=='needs_repair' && record.nextReservedOn!==data.today &&
              <button type="button" className="button" onClick={()=>open('checkout',{asset:record})}>Check out</button>}
          </> : record.conditionIn ? <Badge tone={record.conditionIn==='needs_repair'?'sand':'neutral'}>{assetConditions[record.conditionIn]}</Badge>
            : <>{record.overdue && <Badge tone="sand">Overdue</Badge>}
              <button type="button" className="button" onClick={()=>open('return',{loan:record})}>Record return</button></>}
        </div>
      </li>)}
    </ul> : <p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus to manage its assets.'
      : search?'No records match that search.':view==='assets'?config.empty:emptyCopy[view]}</p>)}
    {(page>0 || data?.hasMore) && <div className="arts-assets-pagination">
      <button className="button" type="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={!data?.hasMore||resource.loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
    {editor && data && <AssetEditor key={editor.action+editor.id} editor={editor} config={config} workspaceId={workspaceId} campuses={data.campuses}
      campus={campus} today={data.today} busy={busy} error={error} onSave={save} onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function BorrowerFields({endpoint,workspaceId,campus,today,reservedOn}:{endpoint:string;workspaceId:string;campus:string;today:string;reservedOn:string|null}) {
  const usualDue=shiftSchoolDate(today,7);
  const maxDue=reservedOn?shiftSchoolDate(reservedOn,-1):undefined;
  const [kind,setKind]=useState<BorrowerKind>('student');
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [borrower,setBorrower]=useState('');
  const resource=useAcademicResource<AssetPage<AssetBorrower>>(endpoint+'?'+new URLSearchParams({
    workspaceId,view:'borrowers',campus,kind,q:search,
  }));
  return <>
    <Field label="Borrower type"><select name="borrowerKind" value={kind} onChange={event=>{
      setKind(event.target.value as BorrowerKind);setQuery('');setBorrower('');
    }}><option value="student">Student</option><option value="staff">Staff</option></select></Field>
    <Field label="Find a borrower"><input type="search" value={query} maxLength={100}
      placeholder={kind==='student'?'Name or admission number':'Staff name'}
      onChange={event=>{setQuery(event.target.value);setBorrower('')}}/></Field>
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    <Field label="Borrower"><select name="borrowerId" required value={borrower} onChange={event=>setBorrower(event.target.value)}>
      <option value="">{resource.loading?'Loading borrowers…':resource.data?.records.length?'Choose a borrower':'No matching borrowers'}</option>
      {resource.data?.records.map(person=><option key={person.id} value={person.id}>{[person.name,person.reference].filter(Boolean).join(' · ')}</option>)}
    </select></Field>
    <Field label="Due date" hint={reservedOn?'Return before the '+dateLabel(reservedOn)+' reservation.':undefined}>
      <input name="dueOn" type="date" required min={today} max={maxDue} defaultValue={maxDue&&maxDue<usualDue?maxDue:usualDue}/>
    </Field>
  </>;
}

function AssetEditor({editor,config,workspaceId,campuses,campus,today,busy,error,onSave,onClose}:{
  editor:Editor;config:Equipment;workspaceId:string;campuses:AssetCampus[];campus:string;today:string;busy:boolean;error:string;
  onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,asset,loan}=editor;
  const [condition,setCondition]=useState<AssetCondition>(asset?.condition ?? loan?.conditionOut ?? 'good');
  const [title,button]=actionCopy[action];
  const assetForm=action==='add'||action==='edit';
  const requireNote=action==='condition'||condition==='needs_repair';

  return <Modal title={title} eyebrow="" className="arts-asset-editor" onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {!assetForm && <p className="arts-asset-context"><strong>{asset?.name ?? loan?.name}</strong> · {asset?.code ?? loan?.code}{loan && ' · '+loan.borrowerName}</p>}
        {assetForm && <>
          <Field label="Asset name"><input name="name" required maxLength={100} defaultValue={asset?.name} placeholder={config.example}/></Field>
          <div className="arts-asset-fields">
            <Field label="Asset code"><input name="code" required maxLength={48} defaultValue={asset?.code}/></Field>
            <Field label="Category"><select name="category" required defaultValue={asset?.category ?? config.categories[0]}>
              {config.categories.map(category=><option key={category}>{category}</option>)}
            </select></Field>
          </div>
          {action==='add' && <Field label="Campus"><select name="campusId" required defaultValue={campus || (campuses.length===1?campuses[0].id:'')}>
            <option value="">Select a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>}
          <Field label="Storage location (optional)"><input name="location" maxLength={100} defaultValue={asset?.location}/></Field>
        </>}
        {action==='checkout' && asset && <BorrowerFields endpoint={config.endpoint} workspaceId={workspaceId} campus={asset.campusId} today={today} reservedOn={asset.nextReservedOn}/>}
        {(action==='add'||action==='return'||action==='condition') && <Field label={action==='return'?'Return condition':'Condition'}>
          <select name="condition" value={condition} onChange={event=>setCondition(event.target.value as AssetCondition)}>
            {(Object.keys(assetConditions) as AssetCondition[]).map(value=><option key={value} value={value}>{assetConditions[value]}</option>)}
          </select>
        </Field>}
        {(action==='return'||action==='condition') && <Field label={requireNote?'Condition note':'Condition note (optional)'}>
          <textarea name="note" maxLength={240} rows={3} required={requireNote}/>
        </Field>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':button}</button>
      </div>
    </form>
  </Modal>;
}
