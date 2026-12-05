'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import type {StaffAccount} from '@/server/tenancy/staff';
import type {TeacherReferralsPage} from '@/features/counselling/lib/counselling';
import {CounsellingError,CounsellingPages,counsellingUrl,saveCounselling} from '@/features/counselling/components/counselling-controls';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/teacher/counselling-referrals';

export function TeacherCounsellingReferrals({workspaceId,classes}:{workspaceId:string;classes:StaffAccount['classes']}) {
  const formId = useId();
  const [classId,setClass] = useState('');
  const [studentId,setStudent] = useState('');
  const [counsellorId,setCounsellor] = useState('');
  const [reason,setReason] = useState('');
  const [page,setPage] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const requestId = useRef<string>(undefined);
  const students = classes.find(entry=>entry.id===classId)?.students ?? [];
  const referrals = useAcademicResource<TeacherReferralsPage>(counsellingUrl(endpoint,workspaceId,{page:String(page)}));
  const choices = useAcademicResource<TeacherReferralsPage>(classId && studentId
    ? counsellingUrl(endpoint,workspaceId,{classId,studentId}) : undefined);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !counsellorId || !reason.trim()) return;
    setBusy(true);
    setError('');
    setMessage('');
    requestId.current ??= crypto.randomUUID();
    try {
      await saveCounselling(endpoint,{workspaceId,id:requestId.current,classId,studentId,counsellorId,reason});
      requestId.current = undefined;
      setClass('');
      setStudent('');
      setCounsellor('');
      setReason('');
      setPage(0);
      referrals.reload();
      setMessage('Referral sent.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The referral could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="tr-panel-body counselling-workspace" data-ph-no-capture data-ph-no-record>
    {classes.length ? <form className="counselling-form" onSubmit={send} autoComplete="off">
      <fieldset disabled={busy}>
        <div className="counselling-field-pair">
          <div className="counselling-field"><label htmlFor={formId+'-class'}>Class</label><select id={formId+'-class'} required value={classId} onChange={event=>{
            setClass(event.target.value);setStudent('');setCounsellor('');requestId.current=undefined;
          }}>
            <option value="">Choose a class</option>
            {classes.map(entry=><option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></div>
          <div className="counselling-field"><label htmlFor={formId+'-student'}>Student</label><select id={formId+'-student'} required disabled={!classId} value={studentId} onChange={event=>{
            setStudent(event.target.value);setCounsellor('');requestId.current=undefined;
          }}>
            <option value="">Choose a student</option>
            {students.map(student=><option key={student.id} value={student.id}>
              {student.name}{student.admissionNo ? ' ('+student.admissionNo+')' : ''}
            </option>)}
          </select></div>
        </div>
        {studentId&&<div className="counselling-field"><label htmlFor={formId+'-counsellor'}>Campus counsellor</label><select id={formId+'-counsellor'} required disabled={!choices.data?.counsellors.length} value={counsellorId}
          onChange={event=>{setCounsellor(event.target.value);requestId.current=undefined}}>
          <option value="">{choices.loading?'Loading counsellors…':'Choose a counsellor'}</option>
          {choices.data?.counsellors.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select></div>}
        {choices.data?.counsellors.length===0&&<p className="counselling-message">Ask your school to assign a counsellor to this campus.</p>}
        <label>Reason for referral<textarea value={reason} required maxLength={1500} onChange={event=>{
          setReason(event.target.value);requestId.current=undefined;
        }}/></label>
      </fieldset>
      <CounsellingError error={choices.error} retry={choices.reload}/>
      <CounsellingError error={error}/>
      <div><button className="button primary" disabled={busy||!counsellorId||!reason.trim()}>
        {busy ? 'Sending…' : 'Send referral'}
      </button></div>
    </form> : <p className="counselling-message">You can refer students once a class is assigned to you.</p>}
    {message&&<p role="status" className="counselling-message">{message}</p>}
    <section className="counselling-forms-separator" aria-labelledby="teacher-referral-status">
      <h3 id="teacher-referral-status" className="counselling-header">Your referral statuses</h3>
      <CounsellingError error={referrals.error} retry={referrals.reload}/>
      {referrals.loading&&<AppLoading label="Loading referral statuses…"/>}
      {referrals.data?.records.length===0&&<p>No referrals to show.</p>}
      <ul className="counselling-rows">
        {referrals.data?.records.map(record=><li key={record.id} className="counselling-row">
          <div><strong>{record.studentName}</strong>
            <p>{new Date(record.createdAt).toLocaleDateString('en-IN',{dateStyle:'medium'})}</p></div>
          <span className="counselling-status">{record.status==='pending'?'Pending review':record.status==='accepted'?'Accepted':'Closed'}</span>
        </li>)}
      </ul>
      <CounsellingPages page={page} hasMore={referrals.data?.hasMore} disabled={referrals.loading} onChange={setPage}/>
      {referrals.data&&<button className="button" type="button" onClick={referrals.reload}>Refresh statuses</button>}
    </section>
  </div>;
}
