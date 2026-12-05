'use client';

import {useRef,useState,type FormEvent,type RefObject} from 'react';
import type {GroupRoster,GroupRosterView} from '@/features/custom-department/lib/custom-department';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

type RosterDialogProps={
  workspaceId:string; campus:{id:string;name:string}; groupId:string; endpoint:string;
  returnFocus:RefObject<HTMLButtonElement|null>; onClose:()=>void; onChanged:()=>void;
};

export function CreateGroupDialog({workspaceId,campus,groupId,endpoint,returnFocus,onClose,onChanged}:RosterDialogProps){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try{
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({workspaceId,campusId:campus.id,id:groupId,action:'create_group',
          title:values.get('title'),notes:values.get('notes')}),
      });
      onChanged();
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save the group. Try again.');
      setBusy(false);
    }
  }

  return <Modal title="Create group" eyebrow="" className="arts-asset-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{campus.name}</p>
        <Field label="Group name"><input name="title" required maxLength={120} placeholder="e.g. Robotics Club"/></Field>
        <Field label="Description (optional)"><textarea name="notes" rows={3} maxLength={1200}/></Field>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Creating…':'Create group'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

export function GroupRosterDialog({workspaceId,campus,groupId,endpoint,returnFocus,onClose,onChanged,title}:RosterDialogProps&{title:string}){
  const [view,setView]=useState<GroupRosterView>('members');
  const [input,setInput]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const searchInput=useRef<HTMLInputElement>(null);
  const params=new URLSearchParams({workspaceId,campus:campus.id,group:groupId,rosterView:view,query,page:String(page)});
  const {data,loading,error:readError,reload}=useAcademicResource<GroupRoster>(endpoint+'?'+params);
  const adding=view==='available';

  function switchView(next:GroupRosterView){
    if(next===view)return;
    setView(next);
    setInput('');
    setQuery('');
    setPage(0);
    setError('');
    setNotice('');
  }

  async function changeStudent(student:GroupRoster['students'][number]){
    if(!data||busy)return;
    setBusy(student.id);
    setError('');
    setNotice('');
    try{
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({workspaceId,campusId:campus.id,id:groupId,revision:data.revision,
          action:adding?'add_group_student':'remove_group_student',studentId:student.id}),
      });
      setNotice(adding?'Added '+student.name+' to the group.':'Removed '+student.name+' from the group.');
      if(page>0&&data.students.length===1&&!data.hasMore)setPage(value=>value-1);
      reload();
      onChanged();
      searchInput.current?.focus({preventScroll:true});
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not update the roster. Try again.');
    }finally{setBusy('')}
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor custom-roster-dialog" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <div className="modal-body">
      <p className="arts-asset-context">{campus.name}</p>
      <div className="arts-assets-tabs" role="group" aria-label="Group roster views">
        <button type="button" className="button" aria-pressed={!adding} disabled={!!busy} onClick={()=>switchView('members')}>Members</button>
        <button type="button" className="button" aria-pressed={adding} disabled={!!busy} onClick={()=>switchView('available')}>Add students</button>
      </div>
      <form className="custom-department-search" onSubmit={event=>{
        event.preventDefault();if(busy)return;
        setQuery(input.trim());setPage(0);setNotice('');setError('');
      }}>
        <Field label="Search by student name or admission number">
          <input ref={searchInput} type="search" value={input} maxLength={100}
            onChange={event=>setInput(event.target.value)}/>
        </Field>
        <button type="submit" className="button" disabled={!!busy}>Search</button>
        {query&&<button type="button" className="text-button" disabled={!!busy}
          onClick={()=>{setInput('');setQuery('');setPage(0)}}>Clear search</button>}
      </form>
      {notice&&<p role="status" className="arts-assets-message">{notice}</p>}
      {loading&&<p role="status" className="arts-assets-message">Loading students…</p>}
      {(error||readError)&&<p role="alert" className="error">{error||readError}{' '}
        <button type="button" className="text-button" onClick={()=>{setError('');reload();onChanged()}}>Refresh roster</button>
      </p>}
      {data&&(data.students.length?<ul className="arts-assets-list custom-department-list" aria-label={adding?'Available students':'Group members'}>
        {data.students.map(student=><li key={student.id}>
          <div><strong>{student.name}</strong>{student.reference&&<p>Admission no. {student.reference}</p>}</div>
          <button type="button" className="button" disabled={!!busy}
            aria-label={adding?'Add '+student.name:'Remove '+student.name}
            onClick={()=>void changeStudent(student)}>
            {busy===student.id?(adding?'Adding…':'Removing…'):adding?'Add':'Remove'}
          </button>
        </li>)}
      </ul>:<p className="arts-assets-message">{query?'No students match this search.':page>0?'No students on this page.':
        adding?'No more students at this campus are available to add.':'No students in this group yet.'}</p>)}
      {(page>0||data?.hasMore)&&<nav aria-label="Student roster pages" className="arts-assets-pagination">
        <button type="button" className="button" disabled={!!busy||loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={!!busy||loading||!data?.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
      </nav>}
    </div>
  </Modal>;
}
