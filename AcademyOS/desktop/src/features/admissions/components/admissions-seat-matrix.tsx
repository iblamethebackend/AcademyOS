'use client';

import {useState} from 'react';
import type {AdmissionSection} from '@/features/admissions/lib/admissions';
import {Badge,Field} from '@/shared/ui/primitives';

export function AdmissionsSeatMatrix({sections}:{sections:AdmissionSection[]}) {
  const [campus,setCampus] = useState('');
  const [grade,setGrade] = useState('');
  const campuses = new Map(sections.map(section=>['campus:'+section.campusId,section.campus]));
  const grades = [...new Set(sections.map(section=>section.grade))];
  const visible = sections.filter(section=>(!campus || campus==='campus:'+section.campusId) && (!grade || grade===section.grade));
  return <section className="admissions-seat-matrix">
    <h3>Seat matrix</h3>
    {sections.length ? <>
      <div className="admissions-seat-filters">
        <Field label="Campus"><select value={campus} onChange={event=>setCampus(event.target.value)}>
          <option value="">All campuses</option>
          {[...campuses].map(([id,name])=><option value={id} key={id}>{name}</option>)}
        </select></Field>
        <Field label="Grade"><select value={grade} onChange={event=>setGrade(event.target.value)}>
          <option value="">All grades</option>
          {grades.map(name=><option value={name} key={name}>{name}</option>)}
        </select></Field>
      </div>
      {visible.length ? <div className="admissions-seat-scroll" role="region" aria-label="Seat matrix by section" tabIndex={0}>
        <table className="admissions-seat-table" aria-label="Seat availability">
          <thead><tr>
            <th scope="col">Campus</th><th scope="col">Class and section</th><th scope="col">Capacity</th>
            <th scope="col">Occupied</th><th scope="col">Available</th><th scope="col">Reserved RTE</th>
          </tr></thead>
          <tbody>{visible.map(section=><tr key={section.id}>
            <td>{section.campus}</td>
            <th scope="row">{section.grade} {section.section}{section.stream && <small>{section.stream}</small>}</th>
            <td>{section.capacity ?? 'Not set'}</td>
            <td>{section.occupied}</td>
            <td>{section.full ? <Badge tone="sand">Full</Badge> : section.available ?? <small>Set capacity to track</small>}
              {section.rteReserved>0 && !section.full && <small>{section.generalAvailable} general</small>}
            </td>
            <td>{section.rteReserved}{section.rteReserved>0 && <small>{section.rteAvailable} available</small>}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No sections match these filters.</p>}
    </> : <p>Sections appear here after School Admin creates them in Classes &amp; rosters.</p>}
  </section>;
}
