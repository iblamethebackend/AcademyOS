'use client';

import {useState} from 'react';
import {canteenAllergens} from '@/features/canteen/lib/canteen';
import type {CanteenOrderReview,CanteenOrderStudent} from '@/features/canteen/lib/canteen-orders';
import {Field} from '@/shared/ui/primitives';
import {academicRequest} from '@/shared/hooks/use-academic-resource';

export function CanteenOrderStudentPicker({workspaceId,campusId,selected,onSelect}:{
  workspaceId:string;campusId:string;selected:CanteenOrderStudent|null;onSelect:(student:CanteenOrderStudent|null)=>void;
}) {
  const [query,setQuery]=useState('');
  const [students,setStudents]=useState<CanteenOrderStudent[]>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function search() {
    if (busy || query.trim().length<2) return;
    setBusy(true);
    setError('');
    setStudents(undefined);
    try {
      const data=await academicRequest<{students:CanteenOrderStudent[]}>('/api/staff/canteen/orders/students',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId,query}),
      });
      setStudents(data.students);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Student search failed.');
    } finally {setBusy(false)}
  }

  return <fieldset className="canteen-order-student">
    <legend>Student</legend>
    {selected ? <div className="canteen-student-actions">
      <p><strong>{selected.name}</strong>{selected.reference && ' · '+selected.reference}</p>
      <button type="button" className="text-button" onClick={()=>onSelect(null)}>Choose a different student</button>
    </div> : <>
      <div className="canteen-student-actions">
        <Field label="Name or admission number"><input type="search" value={query} maxLength={100}
          disabled={busy} autoComplete="off" onChange={event=>{setQuery(event.target.value);setStudents(undefined);setError('')}}
          onKeyDown={event=>{if (event.key==='Enter') {event.preventDefault();void search()}}}/></Field>
        <button type="button" className="button" disabled={busy || query.trim().length<2}
          onClick={()=>void search()}>{busy?'Searching…':'Find student'}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {students?.length===0 && <p className="muted" role="status">No matching students at this campus.</p>}
      {!!students?.length && <ul className="canteen-student-results" aria-label="Matching students">
        {students.map(student=><li key={student.id}>
          <button type="button" className="button" onClick={()=>onSelect(student)}>
            {student.name}{student.reference && ' · '+student.reference}
          </button>
        </li>)}
      </ul>}
    </>}
  </fieldset>;
}

export function CanteenAllergenReview({review}:{review:CanteenOrderReview}) {
  const needsReview=review.unclassified || review.items.length>0;
  return <div className="canteen-allergen-review" data-needs-review={needsReview}
    role={needsReview?'alert':'status'} data-ph-no-capture>
    <strong>{needsReview?'Review allergen warnings':'No matching active allergy alerts'}</strong>
    {review.unclassified && <p>Medical Room review is needed before relying on this allergy check.</p>}
    {!!review.items.length && <ul>{review.items.map(item=><li key={item.position}>
      <strong>{item.name}</strong>
      {!!item.matches.length && <span>Matches an active allergy alert for {item.matches.map(label=>canteenAllergens[label]).join(', ')}.</span>}
      {item.unverified && <span>Menu allergen labels could not be verified for this item.</span>}
    </li>)}</ul>}
  </div>;
}
