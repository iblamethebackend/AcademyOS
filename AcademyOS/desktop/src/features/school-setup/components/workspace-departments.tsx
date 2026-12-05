'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {useState,type FormEvent} from 'react';
import Link from 'next/link';
import {departmentTemplates,departmentTemplate,departmentHref} from '@/features/school-setup/lib/department-workspaces';
import {id,type Department} from '@/features/school-setup/lib/model';
import {departmentInfo} from '@/features/school-setup/lib/workspace';
import {useSetup} from './setup-context';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Badge,Empty,Field,Modal} from '@/shared/ui/primitives';
import {defaultCustomTools,departmentStaffRole,hasCustomTools,validBookingResources,validCustomTools,validPipelineStages} from '@/features/custom-department/lib/custom-department';
import {BookingResourcesEditor,CustomDepartmentTeam,CustomToolsEditor,PipelineStagesEditor,RequestApproversEditor} from '@/features/custom-department/components/custom-department-setup';
import {WorkspaceInvite} from '@/features/people/components/workspace-invite';
import './workspace-departments.css';

export function WorkspaceDepartments(){
 const {state,update,saving,storageError,cloud,lockedDepartmentIds}=useSetup();const departments=state.departments||[];
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('name-asc'),[mode,setMode]=useState<'custom'|'suggested'|null>(null),[draft,setDraft]=useState<Department>({id:'',name:'',description:''}),[selected,setSelected]=useState<string[]>([]),[suggestionQuery,setSuggestionQuery]=useState(''),[error,setError]=useState(''),[invite,setInvite]=useState<string|null>(null),[remove,setRemove]=useState<Department|null>(null),[deleteName,setDeleteName]=useState('');
 const [team,setTeam]=useState<Department|null>(null);
 const normalized=(name:string)=>name.trim().replace(/\s+/g,' ').toLowerCase();
 const exists=(name:string)=>departments.some(d=>normalized(d.name)===normalized(name));
 const people=(departmentId:string)=>state.members.filter(m=>m.departmentId===departmentId&&m.status!=='Revoked');
 const hasRecords=(departmentId:string)=>cloud
  ? !!lockedDepartmentIds?.includes(departmentId)
  : !!state.departmentRecords?.some(record=>record.departmentId===departmentId);
 const locked=hasRecords(draft.id);
 const draftTemplate=draft.templateId||departmentTemplate(draft).id;
 const tools=draft.customTools??(draft.id?{}:defaultCustomTools);
 const approverCandidates=draft.id?state.members.filter(member=>member.departmentId===draft.id&&
  member.status==='Active'&&member.role!=='School Admin'):[];
 const requestApproverIds=draft.requestApproverIds?.filter(memberId=>approverCandidates.some(member=>member.id===memberId));
 const teamSizes=new Map(departments.map(d=>[d.id,state.members.filter(m=>m.departmentId===d.id&&m.status==='Active').length]));
 const filtered=departments.filter(d=>(d.name+' '+d.description).toLowerCase().includes(query.toLowerCase())&&(filter==='all'||(filter==='staffed'?people(d.id).some(m=>m.status==='Active'):!people(d.id).some(m=>m.status==='Active')))).sort((a,b)=>{const order=departments.indexOf(a)-departments.indexOf(b),name=a.name.localeCompare(b.name,undefined,{sensitivity:'base',numeric:true});if(sort==='newest')return -order;if(sort==='oldest')return order;if(sort==='team-most'||sort==='team-least'){const count=(teamSizes.get(b.id)||0)-(teamSizes.get(a.id)||0);return (sort==='team-most'?count:-count)||name||order}return (sort==='name-desc'?-name:name)||order});
 function open(){setDraft({id:'',name:'',description:''});setSelected([]);setError('');setSuggestionQuery('');setMode('custom')}
 function save(e:FormEvent){e.preventDefault();if(!draft.id&&departments.length>=100){setError('A school can have up to 100 departments.');return;}if(saving||storageError)return;const name=draft.name.trim().replace(/\s+/g,' ');if(name.length<2){setError('Enter a department name with at least two characters.');return}if(departments.some(d=>d.id!==draft.id&&normalized(d.name)===normalized(name))){setError('Your school already has a department with this name.');return}const customTools=draftTemplate==='custom'&&cloud
   ?Object.fromEntries(Object.entries(tools).map(([key,label])=>[key,label.trim()])):undefined;
  if(customTools&&!validCustomTools(customTools)){setError('Enter a name for each enabled staff tool.');return}
  const bookingResources=cloud&&draftTemplate==='custom'?draft.bookingResources?.map(resource=>({...resource,name:resource.name.trim()})):undefined;
  if(bookingResources&&!validBookingResources(bookingResources,new Set(state.campuses.map(campus=>campus.id)))){
   setError('Give each resource a unique name at its campus.');return;
  }
  const pipelineStages=customTools?.pipeline?draft.pipelineStages?.map(stage=>({...stage,name:stage.name.trim()})):
   cloud&&draftTemplate==='custom'?departments.find(department=>department.id===draft.id)?.pipelineStages:undefined;
  if(customTools?.pipeline&&!validPipelineStages(pipelineStages)){
   setError('Give each pipeline stage a unique name and keep at least two stages.');return;
  }
  const next={...draft,id:draft.id||id(),name,description:draft.description.trim(),templateId:draftTemplate,customTools,bookingResources,pipelineStages,
   requestApproverIds:cloud&&draftTemplate==='custom'?requestApproverIds:undefined};update(s=>({...s,departments:draft.id?(s.departments||[]).map(d=>d.id===draft.id?next:d):[...(s.departments||[]),next]}),'Department saved: '+name+'.',false);setMode(null)}
 function addSuggested(){if(saving||storageError)return;const choices=selected.filter(name=>!exists(name));if(!choices.length)return;if(departments.length+choices.length>100){setError('A school can have up to 100 departments.');return;}update(s=>({...s,departments:[...(s.departments||[]),...choices.map(name=>({id:id(),name,description:departmentInfo[name].description,templateId:departmentTemplate({name}).id}))]}),choices.length+' department'+(choices.length===1?'':'s')+' added.',false);setMode(null)}
 return <>
  <div className="ws-page-tools department-toolbar"><GooeySearch className="search-input" aria-label="Search departments" placeholder="Find a department…" value={query} onChange={e=>setQuery(e.target.value)}/><div><select className="workspace-filter-select" aria-label="Filter department staffing" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All departments</option><option value="staffed">Staffed departments</option><option value="unassigned">Awaiting a teammate</option></select><select className="workspace-filter-select" aria-label="Sort departments" value={sort} onChange={e=>setSort(e.target.value)}><option value="name-asc">Name: A to Z</option><option value="name-desc">Name: Z to A</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="team-most">Largest team first</option><option value="team-least">Smallest team first</option></select><button className="button primary" onClick={open}><Icon name="plus" size={17}/>Add department</button></div></div>
  {!departments.length?<section className="ws-panel department-empty"><span className="department-empty-icon"><Icon name="grid" size={32}/></span><span className="ws-eyebrow">BUILT AROUND YOUR SCHOOL</span><h2>Start with the teams you need.</h2><p>Create a department from scratch, or choose from suggested school teams. You decide what belongs here.</p><button className="button primary" onClick={open}><Icon name="plus" size={17}/>Add your first department</button></section>:<><p className="department-count">{filtered.length===departments.length?departments.length:filtered.length+' of '+departments.length} department{departments.length===1?'':'s'}{!cloud&&<span>Open a workspace to manage its team and tools.</span>}</p><div className="ws-department-grid department-card-grid">{filtered.map(department=>{const members=people(department.id),active=members.filter(m=>m.status==='Active'),pending=members.filter(m=>m.status==='Invited'),template=departmentTemplate(department),recordCount=(state.departmentRecords||[]).filter(r=>r.departmentId===department.id).length;return <article key={department.id} className="department-card" data-motion-panel><div className="department-card-top"><span className="department-card-symbol"><Icon name={template.icon} size={23}/></span><span className={'department-card-status'+(active.length?' is-active':'')}><i/>{active.length?'Active team':pending.length?'Invitations pending':'Team unassigned'}</span><button type="button" className="department-card-edit" title={'Edit '+department.name} aria-label={'Edit '+department.name} onClick={()=>{setDraft({...department,templateId:template.id});setError('');setMode('custom')}}><Icon name="settings" size={17}/></button></div><h2>{cloud?department.name:<Link href={departmentHref(department.id)}>{department.name}</Link>}</h2><p>{department.description||template.description}</p><div className="department-card-stats"><span><Icon name="people" size={14}/><strong>{active.length}</strong>{active.length===1?'teammate':'teammates'}</span>{cloud&&hasCustomTools(department)&&<span>{Object.keys(department.customTools??{}).length} staff tools</span>}{!cloud&&<span><Icon name="file" size={14}/><strong>{recordCount}</strong>{recordCount===1?'record':'records'}</span>}</div><footer><button type="button" className="department-card-invite" aria-label={'Invite teammate to '+department.name} disabled={!!saving||storageError} onClick={()=>setInvite(department.id)}><Icon name="addperson" size={15}/>Invite</button>{cloud&&hasCustomTools(department)&&
    <button type="button" className="department-card-invite" disabled={!!saving||storageError} onClick={()=>setTeam(department)}>Assign staff</button>}{!cloud&&<Link className="department-card-open" aria-label={'Open '+department.name+' department'} href={departmentHref(department.id)}>Open workspace<Icon name="arrow" size={16}/></Link>}</footer></article>})}</div>{!filtered.length&&<Empty title="No matching departments" body="Try another search or staffing filter."/>}</>}
  {mode&&<Modal title={draft.id?'Edit department':'Add a department'} eyebrow="YOUR SCHOOL, YOUR STRUCTURE" className="department-dialog" onClose={()=>setMode(null)}>
   {!draft.id && (
    <div className="department-mode" role="group" aria-label="Department creation method">
     <button type="button" aria-pressed={mode==='custom'} onClick={()=>{setMode('custom');setError('')}}>
      <Icon name="plus" size={16}/><span>Create custom</span>
     </button>
     <button type="button" aria-pressed={mode==='suggested'} onClick={()=>{setMode('suggested');setError('')}}>
      <Icon name="grid" size={16}/><span>Choose suggestions</span>
     </button>
    </div>
   )}
   <div key={mode} data-motion-panel>{mode==='custom'?<form className="modal-body" onSubmit={save}><Field label="Department name"><input required minLength={2} maxLength={60} placeholder="e.g. Performing Arts" value={draft.name} onChange={e=>{setDraft({...draft,name:e.target.value});setError('')}}/></Field><Field label="Workspace type" hint={locked?'Departments with records can be renamed. Their workspace type stays fixed.':'Choose the tools this team needs.'}><select disabled={locked} value={draftTemplate} onChange={e=>setDraft({...draft,templateId:e.target.value})}>{departmentTemplates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>{cloud&&draftTemplate==='custom'&&
    <CustomToolsEditor tools={tools} onChange={customTools=>{
      const pipelineStages=draft.pipelineStages??(customTools.pipeline?['New','In progress','Done'].map(name=>({id:crypto.randomUUID(),name})):undefined);
      setDraft({...draft,customTools,pipelineStages});setError('');
    }}/>}
    {cloud&&draftTemplate==='custom'&&(tools.bookings||!!draft.bookingResources?.length)&&
      <BookingResourcesEditor resources={draft.bookingResources??[]} campuses={state.campuses}
        onChange={bookingResources=>{setDraft({...draft,bookingResources});setError('')}}/>}
    {cloud&&draftTemplate==='custom'&&tools.approvals&&
      <RequestApproversEditor members={approverCandidates} campuses={state.campuses} approverIds={requestApproverIds??[]}
        onChange={requestApproverIds=>{setDraft({...draft,requestApproverIds});setError('')}}/>}
    {cloud&&draftTemplate==='custom'&&tools.pipeline&&
      <PipelineStagesEditor stages={draft.pipelineStages??[]} onChange={pipelineStages=>{setDraft({...draft,pipelineStages});setError('')}}/>}
    <Field label="Description" hint="Optional"><textarea rows={3} maxLength={240} placeholder="What does this team look after?" value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></Field>{error&&<p role="alert" className="error">{error}</p>}<div className="department-actions">{draft.id&&(!cloud||!locked)&&<button type="button" className="text-button danger-text" onClick={()=>{setMode(null);setDeleteName('');setRemove(draft)}}>Remove department</button>}<button type="button" className="button" onClick={()=>setMode(null)}>Cancel</button><button className="button primary" disabled={!!saving||storageError}>{draft.id?'Save department':'Create department'}<Icon name="check" size={16}/></button></div></form>:<div className="modal-body"><p className="muted">Choose the teams you want. You can rename them later.</p><GooeySearch className="search-input" aria-label="Search suggested departments" placeholder="Search suggestions…" value={suggestionQuery} onChange={e=>setSuggestionQuery(e.target.value)}/><div className="department-suggestions" data-lenis-prevent>{Object.keys(departmentInfo).filter(name=>(name+' '+departmentInfo[name].description).toLowerCase().includes(suggestionQuery.toLowerCase())).map(name=><label key={name} className={'department-suggestion'+(exists(name)?' is-added':'')}><input type="checkbox" disabled={exists(name)} checked={exists(name)||selected.includes(name)} onChange={e=>setSelected(choices=>e.target.checked?[...choices,name]:choices.filter(choice=>choice!==name))}/><span><strong>{name}</strong><small>{exists(name)?'Already added':departmentInfo[name].description}</small></span></label>)}</div>{error&&<p role="alert" className="error">{error}</p>}<div className="department-actions"><button type="button" className="button" onClick={()=>setMode(null)}>Cancel</button><button className="button primary" disabled={!selected.length||!!saving||storageError} onClick={addSuggested}>Add {selected.length||''} selected department{selected.length===1?'':'s'}<Icon name="plus" size={16}/></button></div></div>}</div>
  </Modal>}
  {remove&&<Modal title="Delete department" eyebrow="PERMANENT ACTION" className="department-delete-dialog" closeOnBackdrop={false} onClose={()=>{setRemove(null);setDeleteName('')}}><form className="modal-body" onSubmit={event=>{event.preventDefault();if(saving||storageError||deleteName!==remove.name||(cloud&&hasRecords(remove.id)))return;update(s=>({...s,departments:(s.departments||[]).filter(d=>d.id!==remove.id),members:s.members.map(m=>m.departmentId===remove.id?{...m,departmentId:undefined}:m),...(!cloud?{departmentRecords:(s.departmentRecords||[]).filter(r=>r.departmentId!==remove.id)}:{})}),'Department removed: '+remove.name+'.',false);setRemove(null);setDeleteName('')}}><div className="department-delete-warning"><Icon name="warning" size={22}/><div><strong>{cloud?'This department will be deleted.':'This department and its records will be deleted.'}</strong><p>Teammates will remain in your school, with no department assigned. This cannot be undone.</p></div></div><div className="department-delete-summary"><span>Department<strong>{remove.name}</strong></span>{!cloud&&<span>Records to delete<strong>{(state.departmentRecords||[]).filter(r=>r.departmentId===remove.id).length}</strong></span>}</div><Field label="Confirm department name" hint={'Type or paste '+remove.name+' exactly to confirm deletion.'}><input autoComplete="off" spellCheck={false} required value={deleteName} onChange={e=>setDeleteName(e.target.value)} placeholder={remove.name}/></Field><div className="form-actions"><button className="button" type="button" onClick={()=>{setRemove(null);setDeleteName('')}}>Keep department</button><button className="button danger" type="submit" disabled={!!saving||storageError||deleteName!==remove.name}>Delete department<Icon name="close" size={15}/></button></div></form></Modal>}
  {team&&<CustomDepartmentTeam department={team} onClose={()=>setTeam(null)}/>}
  {invite&&<WorkspaceInvite departmentId={invite} role={hasCustomTools(departments.find(item=>item.id===invite))?departmentStaffRole:undefined} onClose={()=>setInvite(null)}/>}
 </>;
}
