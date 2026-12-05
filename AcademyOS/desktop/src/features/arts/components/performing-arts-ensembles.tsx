'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {ensembleKinds,type AssetCampus,type Ensemble,type EnsembleAction,type EnsembleMember,type EnsemblePage} from '@/features/arts/lib/performing-arts';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/performing-arts/ensembles';
const copy:Record<EnsembleAction,[title:string,submit:string,success:string]> = {
  create:['New ensemble','Create ensemble','Ensemble created.'],
  edit:['Edit ensemble','Save changes','Ensemble updated.'],
  add_member:['Add a student','Add student','Student added to the roster.'],
  remove_member:['Remove student','Remove student','Student removed from the roster.'],
};
type Editor = {action:EnsembleAction;id:string;ensemble?:Ensemble;member?:EnsembleMember};

export function PerformingArtsEnsembles({workspaceId}:{workspaceId:string}) {
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [selectedId,setSelectedId]=useState('');
  const [rosterPage,setRosterPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const search=useDebouncedValue(query.trim());
  const groups=useAcademicResource<EnsemblePage<Ensemble>>(endpoint+'?'+new URLSearchParams({
    workspaceId,q:search,page:String(page),
  }),true);
  const selected=groups.data?.records.find(item=>item.id===selectedId);
  const roster=useAcademicResource<EnsemblePage<EnsembleMember>>(selected?endpoint+'?'+new URLSearchParams({
    workspaceId,view:'roster',ensemble:selected.id,page:String(rosterPage),
  }):undefined,true);
  const campuses=new Map(groups.data?.campuses.map(campus=>[campus.id,campus.name]));

  function open(action:EnsembleAction,ensemble?:Ensemble,member?:EnsembleMember) {
    setError('');setEditor({action,id:(action==='edit'?ensemble?.id:member?.id) ?? crypto.randomUUID(),ensemble,member});
  }

  function showRoster(id:string) {
    setSelectedId(id===selectedId?'':id);setRosterPage(0);setMessage('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const {action,id,ensemble}=editor;
    setBusy(true);setError('');setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,action,id,ensembleId:ensemble?.id,revision:ensemble?.revision,active:fields.availability!=='archived',
      })});
      if (action==='create') {setPage(0);setQuery('');setSelectedId('')}
      if (action==='remove_member' && rosterPage>0 && roster.data?.records.length===1) setRosterPage(rosterPage-1);
      if (action==='add_member') setRosterPage(0);
      setMessage(copy[action][2]);setEditor(undefined);groups.reload();roster.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The ensemble change could not be saved.');
    } finally {setBusy(false)}
  }

  const data=groups.data;
  return <section id="performing-arts-ensembles" className="arts-assets" aria-labelledby="arts-ensembles-title">
    <header className="arts-assets-heading">
      <div><h2 id="arts-ensembles-title">Ensembles</h2><p>Manage campus rosters for choirs, bands, dance, and drama.</p></div>
      {!!data?.campuses.length && <button type="button" className="button primary" onClick={()=>open('create')}>New ensemble</button>}
    </header>
    <div className="arts-assets-filters"><input type="search" aria-label="Search ensembles" placeholder="Ensemble name" maxLength={100} value={query}
      onChange={event=>{setQuery(event.target.value);setPage(0);setSelectedId('')}}/></div>
    <AppToast message={message||undefined}/>
    {groups.loading && !data&&<AppLoading label="Loading ensembles…"/>}
    {groups.error && <EnsembleError message={groups.error} retry={groups.reload}/>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label="Ensembles">
      {data.records.map(group=><li key={group.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{group.name}</h3>
          <p>{group.kind} · {campuses.get(group.campusId)} · {group.size} {group.size===1?'member':'members'}</p>
        </div>
        <div className="arts-asset-controls">
          {!group.active && <Badge tone="neutral">Archived</Badge>}
          <button type="button" className="text-button" onClick={()=>open('edit',group)}>Edit</button>
          <button type="button" className="button" aria-expanded={selected?.id===group.id}
            onClick={()=>showRoster(group.id)}>{selected?.id===group.id?'Close roster':'View roster'}</button>
        </div>
        {selected?.id===group.id && <section className="arts-ensemble-roster" aria-labelledby="ensemble-roster-title">
          <div className="arts-assets-heading">
            <h4 id="ensemble-roster-title">{group.name} roster</h4>
            {group.active && <button className="button" type="button" onClick={()=>open('add_member',group)}>Add student</button>}
          </div>
          {roster.error && <EnsembleError message={roster.error} retry={roster.reload}/>}
          {roster.loading && !roster.data&&<AppLoading label="Loading roster…"/>}
          {roster.data && (roster.data.records.length ? <ul className="arts-assets-list" aria-label="Roster members">
            {roster.data.records.map(member=><li key={member.id} className="arts-ensemble-member">
              <span>{member.name ?? 'Student no longer at this campus'}</span>
              <button type="button" className="text-button" aria-label={'Remove '+(member.name ?? 'former campus member')}
                onClick={()=>open('remove_member',group,member)}>Remove</button>
            </li>)}
          </ul> : <p>No students have been added.</p>)}
          <EnsemblePaging page={rosterPage} more={roster.data?.hasMore} loading={roster.loading} setPage={setRosterPage}/>
        </section>}
      </li>)}
    </ul> : <p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :search?'No ensembles match that name.':'Create an ensemble to start its roster.'}</p>)}
    <EnsemblePaging page={page} more={data?.hasMore} loading={groups.loading}
      setPage={next=>{setSelectedId('');setPage(next)}}/>
    {editor && data && <EnsembleEditor key={editor.action+editor.id} workspaceId={workspaceId}
      editor={editor} campuses={data.campuses} campusName={campuses.get(editor.ensemble?.campusId ?? '')}
      busy={busy} error={error} onSave={save} onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function EnsembleError({message,retry}:{message:string;retry:()=>void}) {
  return <AppError message={message} onRetry={retry}/>;
}

function EnsemblePaging({page,more,loading,setPage}:{page:number;more?:boolean;loading:boolean;setPage:(page:number)=>void}) {
  if (!page && !more) return null;
  return <div className="arts-assets-pagination">
    <button type="button" className="button" disabled={!page||loading} onClick={()=>setPage(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!more||loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
  </div>;
}

function EnsembleEditor({workspaceId,editor,campuses,campusName,busy,error,onSave,onClose}:{
  workspaceId:string;editor:Editor;campuses:AssetCampus[];campusName?:string;busy:boolean;error:string;
  onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,ensemble,member}=editor;
  const [title,submit]=copy[action];
  return <Modal title={title} eyebrow="" className="arts-asset-editor" onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {(action==='create'||action==='edit') && <>
          <Field label="Ensemble name"><input name="name" required maxLength={80} defaultValue={ensemble?.name} placeholder="e.g. Senior choir"/></Field>
          <Field label="Ensemble type"><select name="kind" defaultValue={ensemble?.kind ?? 'Choir'}>
            {ensembleKinds.map(kind=><option key={kind}>{kind}</option>)}
          </select></Field>
          {action==='create' ? <Field label="Campus"><select name="campusId" required defaultValue={campuses.length===1?campuses[0].id:''}>
            <option value="">Select a campus</option>{campuses.map(campus=><option value={campus.id} key={campus.id}>{campus.name}</option>)}
          </select></Field> : <>
            <p className="arts-asset-context">{campusName}</p>
            <Field label="Availability"><select name="availability" defaultValue={ensemble?.active?'active':'archived'}>
              <option value="active">Active</option><option value="archived">Archived</option>
            </select></Field>
          </>}
        </>}
        {action==='add_member' && ensemble && <StudentPicker workspaceId={workspaceId} ensemble={ensemble}/>}
        {action==='remove_member' && <p className="arts-asset-context">
          Remove <strong>{member?.name ?? 'this student'}</strong> from {ensemble?.name}?
        </p>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':submit}</button>
      </div>
    </form>
  </Modal>;
}

function StudentPicker({workspaceId,ensemble}:{workspaceId:string;ensemble:Ensemble}) {
  const [query,setQuery]=useState('');
  const [studentId,setStudentId]=useState('');
  const search=useDebouncedValue(query.trim());
  const students=useAcademicResource<EnsemblePage<EnsembleMember>>(search?endpoint+'?'+new URLSearchParams({
    workspaceId,view:'students',ensemble:ensemble.id,q:search,
  }):undefined);
  return <>
    <p className="arts-asset-context">{ensemble.name}</p>
    <Field label="Find a student"><input type="search" value={query} maxLength={100} placeholder="Name or admission number"
      onChange={event=>{setQuery(event.target.value);setStudentId('')}}/></Field>
    {students.error && <EnsembleError message={students.error} retry={students.reload}/>}
    <Field label="Student"><select name="studentId" required value={studentId} onChange={event=>setStudentId(event.target.value)}>
      <option value="">{!search?'Enter a name or admission number':students.loading?'Loading students…':students.data?.records.length?'Choose a student':'No matching students'}</option>
      {students.data?.records.map(student=><option key={student.id} value={student.id}>{student.name}</option>)}
    </select></Field>
  </>;
}

export function RehearsalEnsembleFields({workspaceId,campusId,current,groupLabel,setGroupLabel}:{
  workspaceId:string;campusId?:string;current?:{id:string;name:string};groupLabel:string;setGroupLabel:(value:string)=>void;
}) {
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [selected,setSelected]=useState(current);
  const resource=useAcademicResource<EnsemblePage<Ensemble>>(campusId?endpoint+'?'+new URLSearchParams({
    workspaceId,campus:campusId,active:'1',q:search,
  }):undefined);
  const options=resource.data?.records ?? [];
  const chosen=selected && !options.some(group=>group.id===selected.id)?[selected,...options]:options;
  return <>
    {(resource.data?.hasMore || query) && <Field label="Find an ensemble"><input type="search" maxLength={100} value={query}
      onChange={event=>setQuery(event.target.value)} placeholder="Ensemble name"/></Field>}
    {(chosen.length>0 || query) && <Field label="Ensemble (optional)"><select name="ensembleId" value={selected?.id ?? ''}
      onChange={event=>setSelected(chosen.find(group=>group.id===event.target.value))}>
      <option value="">No ensemble</option>
      {chosen.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
    </select></Field>}
    {!chosen.length && !query && <input type="hidden" name="ensembleId" value=""/>}
    {resource.error && <EnsembleError message={resource.error} retry={resource.reload}/>}
    {!selected && <Field label="Group (optional)"><input name="group" maxLength={80} value={groupLabel} onChange={event=>setGroupLabel(event.target.value)} placeholder="e.g. Senior choir"/></Field>}
  </>;
}
