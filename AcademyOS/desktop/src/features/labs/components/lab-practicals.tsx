'use client';

import {useState} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import type {LabPage,LabPractical,LabRequirement} from '@/features/labs/lib/science-labs';
import {Field} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';

export function LabEquipmentPlan({equipment,stock=false}:{equipment:LabRequirement[];stock?:boolean}) {
  if (!equipment.length) return <p>No equipment listed.</p>;
  return <ul className="science-lab-plan">
    {equipment.map(item=>{
      const remaining=Math.max(0,item.quantity-(item.issued ?? 0));
      const short=Math.max(0,remaining-(item.available ?? 0));
      return <li key={item.id}>
        <span><strong>{item.name}</strong> <small>{item.code}</small></span>
        <span>{item.quantity} needed{stock && <> · {item.issued ?? 0} on issue
          {short ? <strong className="science-lab-short"> · {short} short</strong> : ' · '+(item.available ?? 0)+' available'}
        </>}</span>
      </li>;
    })}
  </ul>;
}

export function LabPracticalChoice({endpoint,workspaceId,roomId,classId,title,setTitle}:{
  endpoint:string;workspaceId:string;roomId:string;classId:string;title:string;setTitle:(value:string)=>void;
}) {
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<LabPractical>();
  const resource=useAcademicResource<LabPage>(endpoint+'?'+new URLSearchParams({
    workspaceId,view:'practicals',room:roomId,class:classId,q:search,page:String(page),
  }));
  const results=resource.data?.practicals ?? [];
  const options=selected && !results.some(item=>item.id===selected.id)?[selected,...results]:results;

  return <div className="science-lab-practical-choice">
    <Field label="Find a practical"><input type="search" value={query} maxLength={100} placeholder="Title or syllabus reference"
      onChange={event=>{setPage(0);setQuery(event.target.value)}}/></Field>
    <Field label="Practical"><select value={selected?.id ?? ''} onChange={event=>setSelected(options.find(item=>item.id===event.target.value))}>
      <option value="">Custom session</option>
      {options.map(item=><option key={item.id} value={item.id}>{item.title}{item.syllabus?' · '+item.syllabus:''}</option>)}
    </select></Field>
    <PickerStatus resource={resource} page={page} setPage={setPage}
      empty={!results.length} emptyText={query?'No practicals match this search.':'No saved practicals for this class and lab.'}/>
    {selected ? <>
      <input type="hidden" name="practicalId" value={selected.id}/>
      <input type="hidden" name="practicalRevision" value={selected.revision}/>
      <LabEquipmentPlan equipment={selected.equipment}/>
    </> : <SessionTitle title={title} setTitle={setTitle}/>}
  </div>;
}

export function SessionTitle({title,setTitle,placeholder='e.g. Light and lenses'}:{
  title:string;setTitle:(value:string)=>void;placeholder?:string;
}) {
  return <Field label="Session title"><input name="title" maxLength={120} required value={title}
    onChange={event=>setTitle(event.target.value)} placeholder={placeholder}/></Field>;
}

export function LabPracticalFields({data,practical,endpoint,workspaceId}:{
  data:LabPage;practical?:LabPractical;endpoint:string;workspaceId:string;
}) {
  const [roomId,setRoomId]=useState(practical?.roomId ?? (data.rooms.length===1?data.rooms[0].id:''));
  const [kit,setKit]=useState<LabRequirement[]>(practical?.equipment ?? []);
  const room=data.rooms.find(item=>item.id===roomId);
  const grades=practical?.grade && !data.grades.includes(practical.grade)?[...data.grades,practical.grade]:data.grades;
  return <>
    <Field label="Practical title"><input name="title" maxLength={120} required defaultValue={practical?.title} placeholder="e.g. Light and lenses"/></Field>
    {practical ? <><input type="hidden" name="roomId" value={roomId}/><p>Lab <strong>{room?.name}</strong></p></>
      : <Field label="Lab"><select name="roomId" required value={roomId} onChange={event=>{setRoomId(event.target.value);setKit([])}}>
        <option value="">Select a lab</option>
        {data.rooms.map(item=><option key={item.id} value={item.id}>{item.name} · {data.campuses.find(campus=>campus.id===item.campusId)?.name}</option>)}
      </select></Field>}
    <div className="science-lab-field-row">
      <Field label="Grade"><select name="grade" defaultValue={practical?.grade ?? ''}>
        <option value="">All grades</option>
        {grades.map(grade=><option key={grade} value={grade}>{grade}{!data.grades.includes(grade)?' (removed)':''}</option>)}
      </select></Field>
      <Field label="Syllabus reference (optional)"><input name="syllabus" maxLength={100} defaultValue={practical?.syllabus}/></Field>
    </div>
    <input type="hidden" name="practicalRevision" value={practical?.revision ?? 0}/>
    {practical && <Field label="Availability"><select name="availability" defaultValue={practical.active?'active':'archived'}>
      <option value="active">Available for bookings</option><option value="archived">Archived</option>
    </select></Field>}
    {roomId && <fieldset className="science-lab-fields science-lab-kit">
      <legend>Equipment per booking</legend>
      {kit.map(item=><div key={item.id} className="science-lab-kit-row">
        <span><strong>{item.name}</strong> <small>{item.code}</small></span>
        <input type="hidden" name="kitId" value={item.id}/>
        <Field label={'Quantity for '+item.name}><input name="kitQuantity" type="number" min="1" max="100000"
          required step="1" defaultValue={item.quantity}/></Field>
        <button type="button" className="text-button" aria-label={'Remove '+item.name}
          onClick={()=>setKit(current=>current.filter(entry=>entry.id!==item.id))}>Remove</button>
      </div>)}
      {kit.length<20 && <PracticalEquipmentPicker key={roomId} endpoint={endpoint} workspaceId={workspaceId} roomId={roomId}
        entries={kit} onAdd={item=>setKit(current=>current.some(entry=>entry.id===item.id)?current:[...current,item])}/>}
    </fieldset>}
  </>;
}

function PracticalEquipmentPicker({endpoint,workspaceId,roomId,entries,onAdd}:{
  endpoint:string;workspaceId:string;roomId:string;entries:LabRequirement[];onAdd:(item:LabRequirement)=>void;
}) {
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState('');
  const resource=useAcademicResource<LabPage>(endpoint+'?'+new URLSearchParams({
    workspaceId,view:'practical_equipment',room:roomId,q:search,page:String(page),
  }));
  const results=resource.data?.equipment ?? [];
  const available=results.filter(item=>!entries.some(entry=>entry.id===item.id));
  const chosen=available.find(item=>item.id===selected);
  return <div className="science-lab-practical-choice">
    <Field label="Find equipment"><input type="search" value={query} placeholder="Equipment name or code" maxLength={100}
      onChange={event=>{setQuery(event.target.value);setPage(0);setSelected('')}}/></Field>
    <div className="science-lab-picker-line">
      <Field label="Equipment"><select value={chosen?.id ?? ''} onChange={event=>setSelected(event.target.value)}>
        <option value="">Choose equipment</option>
        {available.map(item=><option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
      </select></Field>
      <button type="button" className="button" disabled={!chosen} onClick={()=>{
        if (chosen) onAdd({id:chosen.id,name:chosen.name,code:chosen.code,quantity:1});
        setSelected('');
      }}>Add to list</button>
    </div>
    <PickerStatus resource={resource} page={page} setPage={value=>{setPage(value);setSelected('')}}
      empty={!available.length} emptyText={query?'No additional equipment matches this search.':'No additional equipment on this page.'}/>
  </div>;
}

function PickerStatus({resource,page,setPage,empty,emptyText}:{
  resource:ReturnType<typeof useAcademicResource<LabPage>>;page:number;setPage:(page:number)=>void;empty:boolean;emptyText:string;
}) {
  return <>
    {resource.loading && <span className="science-lab-count" role="status">Loading results…</span>}
    {resource.error && <p className="error" role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data && empty && <span className="science-lab-count">{emptyText}</span>}
    {(page>0||resource.data?.hasMore) && <div className="science-lab-pagination">
      <button type="button" className="button" disabled={page===0||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!resource.data?.hasMore||resource.loading} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
  </>;
}
