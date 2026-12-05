'use client';

import { useRef, useState, type FormEvent } from 'react';
import {
  earliestLeaveDate, latestLeaveDate, leaveTextLimit,
  type LeaveDecision, type LeaveRequest, type LeaveRequestPage,
} from '@/features/academics/lib/student-leave';
import { dateLabel } from '@/shared/lib/dates';
import { Badge, Field, Modal } from '@/shared/ui/primitives';
import { useAcademicRequest, useAcademicResource } from '@/shared/hooks/use-academic-resource';
import './student-leave-requests.css';

type Viewer = { link: string; child: string; workspaceId?: never; classId?: never } |
  { workspaceId: string; classId: string; link?: never; child?: never };

const states = {
  pending: { label: 'Pending', tone: 'sand' },
  approved: { label: 'Approved', tone: 'sage' },
  declined: { label: 'Declined', tone: 'rose' },
};

function leaveDates(starts: string, ends: string) {
  const format = (date: string) => dateLabel(date, { day: 'numeric', month: 'short', year: 'numeric' });
  return starts === ends ? format(starts) : format(starts) + ' – ' + format(ends);
}

export function StudentLeaveRequests(viewer: Viewer) {
  const [page, setPage] = useState(0);
  const [reviewed, setReviewed] = useState(false);
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<LeaveRequest>();
  const [notice, setNotice] = useState('');
  const returnFocus = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const guardian = viewer.link !== undefined;
  const identity: Record<string, string> = guardian
    ? { link: viewer.link }
    : { workspaceId: viewer.workspaceId, classId: viewer.classId };
  const endpoint = guardian ? '/api/family/student-leave' : '/api/teacher/student-leave';
  const params = new URLSearchParams({ ...identity, page: String(page), review: reviewed ? 'reviewed' : 'pending' });
  const resource = useAcademicResource<LeaveRequestPage>(endpoint + '?' + params, true);

  function saved(message: string) {
    setOpen(false);
    setReview(undefined);
    setNotice(message);
    setPage(0);
    resource.reload();
    if (!guardian) requestAnimationFrame(() => heading.current?.focus());
  }

  return <section className="student-leave-panel" id={guardian ? 'family-leave' : undefined}
    aria-labelledby="student-leave-heading">
    <header className="student-leave-heading">
      <h2 id="student-leave-heading" ref={heading} tabIndex={-1}>{guardian ? 'Leave requests' : 'Student leave requests'}</h2>
      {guardian && resource.data?.canRequest && <button type="button" className="button primary" onClick={event => {
        returnFocus.current = event.currentTarget;
        setOpen(true);
      }}>Request leave</button>}
      {!guardian && <label className="student-leave-filter">
        <span className="small">Show</span>
        <select value={reviewed ? 'reviewed' : 'pending'} onChange={event => {
          setReviewed(event.target.value === 'reviewed');
          setPage(0);
          setNotice('');
        }}>
          <option value="pending">Pending</option>
          <option value="reviewed">Reviewed</option>
        </select>
      </label>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {resource.loading && !resource.data && <p role="status">Loading leave requests…</p>}
    {resource.error && <p role="alert">{resource.error} <button type="button" className="text-button"
      onClick={resource.reload}>Retry</button></p>}
    {resource.data && <>
      {guardian && !resource.data.canRequest && <p>Ask your school to assign a class teacher before requesting leave.</p>}
      {resource.data.requests.length === 0 && <p>{guardian ? 'No requests submitted for this child.' :
        reviewed ? 'No reviewed requests for this class.' : 'No pending requests for this class.'}</p>}
      {resource.data.requests.length > 0 && <ul className="student-leave-list">
        {resource.data.requests.map(item => <li key={item.id}>
          <div className="student-leave-details">
            <strong>{guardian ? leaveDates(item.startsOn, item.endsOn) : item.studentName}</strong>
            {!guardian && <p>{leaveDates(item.startsOn, item.endsOn)}</p>}
            <p className="student-leave-reason">{item.reason}</p>
            {item.decisionNote && <p className="student-leave-reason"><strong>Teacher’s note</strong> {item.decisionNote}</p>}
          </div>
          <div className="student-leave-actions">
            <Badge tone={states[item.status].tone}>{states[item.status].label}</Badge>
            {!guardian && item.status === 'pending' && <button type="button" className="button"
              aria-label={'Review leave request for ' + item.studentName} disabled={resource.loading} onClick={event => {
                returnFocus.current = event.currentTarget;
                setReview(item);
              }}>Review</button>}
          </div>
        </li>)}
      </ul>}
      {(page > 0 || resource.data.hasMore) && <div className="student-leave-pages">
        <button type="button" className="button" disabled={!page || resource.loading} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" className="button" disabled={!resource.data.hasMore || resource.loading} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </>}
    {(open || review) && <LeaveForm endpoint={endpoint} identity={identity} child={viewer.child} review={review}
      returnFocus={returnFocus} onSaved={saved} onClose={() => { setOpen(false); setReview(undefined); }}/>}
  </section>;
}

function LeaveForm({ endpoint, identity, child, review, returnFocus, onClose, onSaved }: {
  endpoint: string;
  identity: Record<string, string>;
  child?: string;
  review?: LeaveRequest;
  returnFocus: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const request=useAcademicRequest();
  const [busy, setBusy] = useState(false);
  const submission = useRef<{ key: string; id: string }>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const note = detail.trim();
    const ends = endsOn || startsOn;
    const decision = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as LeaveDecision | undefined;
    if (review && decision !== 'approved' && decision !== 'declined') return;
    if (!review && (!note || ends < startsOn)) {
      setError('Enter a reason and make sure the last day is on or after the first day.');
      return;
    }
    const payload = review ? { id: review.id, decision, note } : { startsOn, endsOn: ends, reason: note };
    const key = JSON.stringify(payload);
    if (!review && submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
    setError('');
    setBusy(true);
    try {
      await request(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...identity, id: submission.current?.id, ...payload }),
      });
      onSaved(review ? (decision === 'approved' ? 'Leave approved.' : 'Leave declined.') : 'Request sent to the class teacher.');
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }

  return <Modal title={review ? 'Review leave request' : 'Request leave'} eyebrow={child ?? review?.studentName ?? ''}
    className="student-leave-dialog" returnFocus={returnFocus} onClose={() => { if (!busy) onClose(); }} closeOnBackdrop={!busy}>
    <form className="modal-body student-leave-form" onSubmit={save}>
      {review ? <div>
        <strong>{leaveDates(review.startsOn, review.endsOn)}</strong>
        <p className="student-leave-reason">{review.reason}</p>
      </div> : <div className="student-leave-dates">
        <Field label="First day of leave"><input type="date" required value={startsOn} min={earliestLeaveDate} max={latestLeaveDate}
          disabled={busy} onChange={event => setStartsOn(event.target.value)}/></Field>
        <Field label="Last day of leave" hint="Leave blank for one day."><input type="date" value={endsOn}
          min={startsOn || earliestLeaveDate} max={latestLeaveDate} disabled={busy} onChange={event => setEndsOn(event.target.value)}/></Field>
      </div>}
      <Field label={review ? 'Note for the parent (optional)' : 'Reason for leave'}>
        <textarea required={!review} maxLength={leaveTextLimit} rows={3} value={detail} disabled={busy}
          onChange={event => setDetail(event.target.value)}/>
      </Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {review ? <>
          <button className="button" type="submit" value="declined" disabled={busy}>Decline</button>
          <button className="button primary" type="submit" value="approved" disabled={busy}>Approve</button>
          {busy && <span role="status">Saving decision…</span>}
        </> : <button className="button primary" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>}
      </div>
    </form>
  </Modal>;
}
