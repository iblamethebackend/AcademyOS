'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {useId,useState} from 'react';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {nameInitials} from '@/shared/lib/initials';

type Person={id:string;name:string;detail:string;locked?:boolean;canLead?:boolean};
export function CampusPeoplePanel({kind,people,assignedIds,onToggle,onMakeInCharge,disabled,pendingName}:{kind:'staff'|'students';people:Person[];assignedIds:string[];onToggle:(id:string)=>void;onMakeInCharge?:(id:string)=>void;disabled:boolean;pendingName?:string}){
 const [managing,setManaging]=useState(false),[query,setQuery]=useState('');
 const listId=useId(),title=kind==='staff'?'Staff':'Students',singular=kind==='staff'?'staff member':'student';
 const assigned=people.filter(person=>assignedIds.includes(person.id));
 const shown=(managing?people:assigned).filter(person=>(person.name+' '+person.detail).toLowerCase().includes(query.trim().toLowerCase()));
 const count=assigned.length+(pendingName?1:0);
 function finish(){setManaging(false);setQuery('')}
 return <section className="campus-roster" aria-label={kind==='staff'?'Campus staff mapping':'Campus student mapping'}>
  <div className="campus-roster-heading"><span className="campus-roster-icon"><Icon name={kind==='staff'?'people':'cap'} size={19}/></span><div><h4>{title}<span>{count}</span></h4><p>{kind==='staff'?'The team at this location':'Learners at this location'}</p></div>{people.length>0&&<button type="button" className="campus-roster-manage" aria-expanded={managing} aria-controls={listId} disabled={disabled} onClick={()=>managing?finish():setManaging(true)}>{managing?'Done':'Manage '+kind}<Icon name={managing?'check':'plus'} size={14}/></button>}</div>
  {managing&&<div className="campus-roster-picker"><p>Add or remove {kind} for this campus. Changes apply when you save.</p><GooeySearch className="campus-search-control" type="search" aria-label={kind==='staff'?'Search staff to map':'Search students to map'} placeholder={'Find a '+singular} value={query} onChange={event=>setQuery(event.target.value)}/></div>}
  <div id={listId} className="campus-roster-list">
   {shown.map(person=>{const included=assignedIds.includes(person.id);return <div className="campus-roster-person" key={person.id}><span className={'campus-person-avatar'+(kind==='students'?' is-student':'')} aria-hidden="true">{nameInitials(person.name,{upper:false})}</span><div><strong>{person.name}</strong><small>{person.detail}</small></div>{person.locked?<span className="campus-person-status"><Icon name="shield" size={12}/>In-charge</span>:managing?<button type="button" className={'campus-roster-toggle'+(included?' is-assigned':'')} aria-label={(included?'Remove ':'Add ')+person.name+(included?' from campus':' to campus')} disabled={disabled} onClick={()=>onToggle(person.id)}><Icon name={included?'close':'plus'} size={13}/>{included?'Remove':'Add'}</button>:kind==='staff'&&person.canLead&&onMakeInCharge?<button type="button" className="campus-roster-toggle" disabled={disabled} aria-label={'Make '+person.name+' campus in-charge'} onClick={()=>onMakeInCharge(person.id)}><Icon name="shield" size={13}/>Make in-charge</button>:<span className="campus-person-status"><Icon name="check" size={13}/>Assigned</span>}</div>})}
   {pendingName&&<div className="campus-roster-person"><span className="campus-person-avatar" aria-hidden="true"><Icon name="addperson" size={18}/></span><div><strong>{pendingName}</strong><small>New in-charge · Added when saved</small></div></div>}
   {!shown.length&&!pendingName&&<div className="campus-roster-empty"><span><Icon name={kind==='staff'?'people':'cap'} size={24}/></span><strong>{managing?'No matching '+kind:count?'No matching '+kind:'No '+kind+' assigned yet'}</strong><p>{managing?'Try another name or clear your search.':people.length?'Choose from your school’s '+(kind==='staff'?'team':'student directory')+' to add people to this campus.':'Add '+kind+' in People & invitations, then assign them here.'}</p>{!managing&&people.length>0&&<button type="button" disabled={disabled} onClick={()=>setManaging(true)}>Assign {kind}<Icon name="arrow" size={14}/></button>}</div>}
  </div>
  {count>0&&!managing&&<div className="campus-roster-caption"><i/>{count} {kind==='staff'?(count===1?'staff member':'staff members'):(count===1?'student':'students')} assigned to this campus</div>}
 </section>;
}
