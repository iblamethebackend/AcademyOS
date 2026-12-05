import { AppLoading } from '@/shared/ui/workspace-data';
import type {FormEvent} from 'react';
import {admissionOfferNumber,admissionOffersPath,type AdmissionOfferRegister as OfferRegister} from '@/features/admissions/lib/admission-offers';
import type {Admission,AdmissionBoard} from '@/features/admissions/lib/admissions';
import {SiblingPriorityBadge} from './sibling-priority-badge';
import {dateLabel} from '@/features/teacher/lib/model';
import {Field,Modal} from '@/shared/ui/primitives';

export type OfferEdit = {action:'issue_offer'|'request_offer_exception';record:Admission};

export function OfferPdfLink({workspaceId,admission,serial}:{workspaceId:string;admission:string;serial:number}) {
  const url = admissionOffersPath+'?'+new URLSearchParams({workspaceId,admission});
  return <a className="button" href={url} target="_blank" rel="noreferrer"
    aria-label={'Open offer '+admissionOfferNumber(serial)+' PDF'}>Open PDF</a>;
}

export function AdmissionOfferRegister({workspaceId,open,onOpen,register,page,onPage}:{
  workspaceId:string;open:boolean;onOpen:(open:boolean)=>void;
  register:{data?:OfferRegister;loading:boolean;error?:string;reload:()=>void};
  page:number;onPage:(page:number)=>void;
}) {
  const data = register.data;
  return <details className="admissions-offer-register" open={open} onToggle={event=>onOpen(event.currentTarget.open)}>
    <summary>Offer register</summary>
    {register.loading && <AppLoading label="Loading issued offers…"/>}
    {register.error && <p role="alert">{register.error} <button type="button" className="text-button" onClick={register.reload}>Retry</button></p>}
    {data && (data.records.length ? <ul className="admissions-appointment-list">
      {data.records.map(offer=><li key={offer.admission_id}>
        <div>
          <strong>{admissionOfferNumber(offer.serial)} · {offer.student}</strong>
          <span>{offer.grade} · {offer.campus}</span>
          <span>{dateLabel(offer.issued_on,{day:'numeric',month:'short',year:'numeric'})} · {offer.issuer}</span>
        </div>
        <OfferPdfLink workspaceId={workspaceId} admission={offer.admission_id} serial={offer.serial}/>
      </li>)}
    </ul> : <p>No offer letters have been issued.</p>)}
    {data && (page>0 || data.hasMore) && <div className="admissions-actions">
      <button type="button" className="button" disabled={!page} onClick={()=>onPage(page-1)}>Previous offers</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data.hasMore} onClick={()=>onPage(page+1)}>Next offers</button>
    </div>}
  </details>;
}

export function AdmissionOfferForm({edit,campuses,busy,error,save,close,reload}:{
  edit:OfferEdit;campuses:AdmissionBoard['campuses'];busy:boolean;error:string;
  save:(event:FormEvent<HTMLFormElement>)=>void;close:()=>void;reload:()=>void;
}) {
  const {record} = edit;
  const request = edit.action==='request_offer_exception';
  const approved = record.offer?.status==='approved';
  const campus = campuses.find(item=>item.id===record.offer?.campus_id);
  const title = request?'Request offer exception approval':'Issue offer letter';
  return <Modal title={title} eyebrow="" onClose={close} closeOnBackdrop={!busy}>
    <form className="modal-body admissions-form" onSubmit={save}>
      <p><strong>{record.student_name}</strong> · {record.grade}</p>
      {record.siblingPriority && <div><SiblingPriorityBadge status={record.siblingPriority}/>
        <p>Review sibling priority alongside the school’s offer criteria.</p></div>}
      <fieldset disabled={busy}>
        {approved
          ? <p>Approved campus · {campus?.name ?? 'Campus unavailable'}</p>
          : <Field label="Offer campus"><select name="campusId" defaultValue={campus?.id ?? (campuses.length===1?campuses[0].id:'')} required>
            <option value="">Choose a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>}
        {request && <Field label="Reason for the exception" hint="A Principal for this campus or a Director will review the request.">
          <textarea name="reason" minLength={5} maxLength={300} rows={3} required/>
        </Field>}
        {!request && !approved && <label className="admissions-confirmation">
          <input type="checkbox" name="standard" value="true" required/>
          <span>This offer meets our school’s normal admissions criteria.</span>
        </label>}
        {!request && <p>Issuing assigns an offer number and moves the application to Offered.</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error} <button className="text-button" type="button" onClick={reload}>Reload applications</button></p>}
      <div className="form-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy || (approved ? !campus : !campuses.length)}>
          {busy?'Saving…':request?'Send for approval':'Issue offer letter'}
        </button>
      </div>
    </form>
  </Modal>;
}
