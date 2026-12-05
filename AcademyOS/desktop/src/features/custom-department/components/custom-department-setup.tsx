'use client';

import Link from 'next/link';
import {useState,type FormEvent} from 'react';
import type {Campus,Department,Member} from '@/features/school-setup/lib/model';
import {customToolKeys,customToolNames,maxBookingResources,maxPipelineStages,maxRequestApprovers,type BookingResource,type CustomTools,type PipelineStage} from '@/features/custom-department/lib/custom-department';
import {useSetup} from '@/features/school-setup/components/setup-context';
import {Field,Modal} from '@/shared/ui/primitives';

export function CustomToolsEditor({tools,onChange}:{tools:CustomTools;onChange:(tools:CustomTools)=>void}){
  return <fieldset className="custom-tools-setup">
    <legend>Staff tools</legend>
    <p className="muted">Choose the tools staff can use. Turning a tool off keeps its records.</p>
    {customToolKeys.map(tool=><div key={tool}>
      <label className="custom-tools-toggle">
        <input type="checkbox" checked={Object.hasOwn(tools,tool)}
          disabled={(tool==='loans'&&!Object.hasOwn(tools,'inventory'))||
            (tool==='inventory'&&Object.hasOwn(tools,'loans'))||
            (tool==='approvals'&&!Object.hasOwn(tools,'requests'))||
            (tool==='requests'&&Object.hasOwn(tools,'approvals'))} onChange={event=>{
          const next={...tools};
          if(event.target.checked)next[tool]=customToolNames[tool];
          else delete next[tool];
          onChange(next);
        }}/>
        {customToolNames[tool]}
      </label>
      {tool==='loans'&&!Object.hasOwn(tools,'inventory')&&<p className="muted">Enable Inventory to issue and return stock.</p>}
      {tool==='approvals'&&!Object.hasOwn(tools,'requests')&&<p className="muted">Enable Request tracker to use approvals.</p>}
      {tools[tool]!==undefined&&<Field label={customToolNames[tool]+' name'}>
        <input required maxLength={60} value={tools[tool]} onChange={event=>onChange({...tools,[tool]:event.target.value})}/>
      </Field>}
    </div>)}
  </fieldset>;
}

export function BookingResourcesEditor({resources,campuses,onChange}:{
  resources:BookingResource[];campuses:Campus[];onChange:(resources:BookingResource[])=>void;
}){
  function update(id:string,change:Partial<BookingResource>){
    onChange(resources.map(resource=>resource.id===id?{...resource,...change}:resource));
  }

  return <fieldset className="custom-tools-setup">
    <legend>Bookable resources</legend>
    {resources.map((resource,index)=><div className="custom-booking-resource" key={resource.id}>
      <Field label={'Resource name '+(index+1)}>
        <input required maxLength={80} value={resource.name} placeholder="e.g. Seminar room"
          onChange={event=>update(resource.id,{name:event.target.value})}/>
      </Field>
      <Field label={'Resource campus '+(index+1)}>
        <select required value={resource.campusId} onChange={event=>update(resource.id,{campusId:event.target.value})}>
          <option value="" disabled>Choose a campus</option>
          {campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
        </select>
      </Field>
      <button type="button" className="text-button danger-text" aria-label={'Remove resource '+(resource.name||index+1)}
        onClick={()=>onChange(resources.filter(item=>item.id!==resource.id))}>Remove</button>
    </div>)}
    {!campuses.length&&<p className="muted">Add a campus before setting up resources.</p>}
    <button type="button" className="button" disabled={!campuses.length||resources.length>=maxBookingResources}
      onClick={()=>onChange([...resources,{id:crypto.randomUUID(),name:'',campusId:campuses.length===1?campuses[0].id:''}])}>
      Add resource
    </button>
  </fieldset>;
}

export function PipelineStagesEditor({stages,onChange}:{
  stages:PipelineStage[];onChange:(stages:PipelineStage[])=>void;
}){
  function move(index:number,direction:-1|1){
    const next=[...stages];
    const target=index+direction;
    [next[index],next[target]]=[next[target],next[index]];
    onChange(next);
  }

  return <fieldset className="custom-tools-setup">
    <legend>Pipeline stages</legend>
    <p className="muted">Add and reorder stages here. Move any cases out of a stage before removing it.</p>
    {stages.map((stage,index)=><div className="custom-pipeline-stage" key={stage.id}>
      <Field label={'Stage '+(index+1)+' name'}>
        <input required maxLength={60} value={stage.name} onChange={event=>
          onChange(stages.map(item=>item.id===stage.id?{...item,name:event.target.value}:item))}/>
      </Field>
      <div className="custom-pipeline-stage-actions">
        <button type="button" className="button" aria-label={'Move stage '+(index+1)+' up'}
          disabled={index===0} onClick={()=>move(index,-1)}>Up</button>
        <button type="button" className="button" aria-label={'Move stage '+(index+1)+' down'}
          disabled={index===stages.length-1} onClick={()=>move(index,1)}>Down</button>
        <button type="button" className="text-button danger-text" aria-label={'Remove stage '+(index+1)}
          disabled={stages.length<=2} onClick={()=>onChange(stages.filter(item=>item.id!==stage.id))}>Remove</button>
      </div>
    </div>)}
    <button type="button" className="button" disabled={stages.length>=maxPipelineStages}
      onClick={()=>onChange([...stages,{id:crypto.randomUUID(),name:''}])}>Add stage</button>
  </fieldset>;
}

export function RequestApproversEditor({members,campuses,approverIds,onChange}:{
  members:Member[];campuses:Campus[];approverIds:string[];onChange:(approverIds:string[])=>void;
}){
  const [search,setSearch]=useState('');
  const query=search.trim().toLowerCase();
  const selected=new Set(approverIds);
  const atLimit=selected.size>=maxRequestApprovers;
  const visible=members.filter(member=>(member.name+' '+member.email).toLowerCase().includes(query))
    .sort((a,b)=>a.name.localeCompare(b.name));

  return <fieldset className="custom-tools-setup">
    <legend>Request approvers</legend>
    <p className="muted">Selected teammates can decide requests for this department at their assigned campuses.</p>
    {members.length?<>
      <Field label="Find an approver"><input type="search" value={search}
        onChange={event=>setSearch(event.target.value)}/></Field>
      <div className="department-suggestions custom-request-approvers" data-lenis-prevent>
        {visible.map(member=>{
          const assignedCampuses=campuses.filter(campus=>campus.inChargeId===member.id||campus.staffIds?.includes(member.id));
          return <label className="department-suggestion" key={member.id}>
            <input type="checkbox" checked={selected.has(member.id)} disabled={atLimit&&!selected.has(member.id)}
              onChange={event=>onChange(event.target.checked?[...approverIds,member.id]:approverIds.filter(id=>id!==member.id))}/>
            <span>
              <strong>{member.name}</strong>
              <small>{member.email}</small>
              <small>{assignedCampuses.length?assignedCampuses.map(campus=>campus.name).join(', '):'No campus assigned'}</small>
            </span>
          </label>;
        })}
        {!visible.length&&<p className="muted">No teammates match this search.</p>}
      </div>
      {atLimit&&<p className="muted" role="status">This department can have up to {maxRequestApprovers} request approvers.</p>}
    </>:<p className="muted">Assign active staff to this department, then choose approvers here.</p>}
  </fieldset>;
}

export function CustomDepartmentTeam({department,onClose}:{department:Department;onClose:()=>void}){
  const {state,update,saving,storageError}=useSetup();
  const eligible=state.members.filter(member=>member.status!=='Revoked'&&member.role!=='School Admin');
  const [selected,setSelected]=useState(()=>new Set(eligible.filter(member=>member.departmentId===department.id).map(member=>member.id)));
  const [query,setQuery]=useState('');
  const visible=eligible.filter(member=>(member.name+' '+member.email).toLowerCase().includes(query.trim().toLowerCase()));
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(saving||storageError)return;
    update(current=>({...current,members:current.members.map(member=>{
      if(member.status==='Revoked'||member.role==='School Admin')return member;
      if(selected.has(member.id))return {...member,departmentId:department.id};
      return member.departmentId===department.id?{...member,departmentId:undefined}:member;
    })}),'Team updated for '+department.name+'.',false);
    onClose();
  }
  return <Modal title={'Assign staff to '+department.name} eyebrow="" className="department-dialog" onClose={onClose}>
    <form className="modal-body" onSubmit={save}>
      <p className="muted">Staff use the tools at campuses already assigned to them. Selecting someone from another department moves their department assignment.</p>
      <Field label="Find a teammate"><input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></Field>
      <div className="department-suggestions" data-lenis-prevent>
        {visible.map(member=>{
          const campuses=state.campuses.filter(campus=>campus.inChargeId===member.id||campus.staffIds?.includes(member.id));
          const prior=state.departments?.find(item=>item.id===member.departmentId&&item.id!==department.id)?.name;
          return <label key={member.id} className="department-suggestion">
            <input type="checkbox" checked={selected.has(member.id)} onChange={event=>{
              const next=new Set(selected);
              if(event.target.checked)next.add(member.id);
              else next.delete(member.id);
              setSelected(next);
            }}/>
            <span><strong>{member.name}</strong><small>{member.email}{member.status==='Invited'?' · Invitation pending':''}</small>
              <small>{campuses.length?campuses.map(item=>item.name).join(', '):'No campus assigned'}{prior?' · Currently in '+prior:''}</small>
            </span>
          </label>;
        })}
        {!visible.length&&<p className="muted">{query?'No matching teammates.':'Invite a teammate to assign them to this department.'}</p>}
      </div>
      <div className="department-actions">
        <Link href="/workspace/campuses">Manage campuses</Link>
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={!!saving||storageError}>Save team</button>
      </div>
    </form>
  </Modal>;
}
