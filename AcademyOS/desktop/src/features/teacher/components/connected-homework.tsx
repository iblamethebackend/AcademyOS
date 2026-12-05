'use client';

import {useState,type FormEvent} from 'react';
import {type Homework, type HomeworkDetail, type HomeworkDraft, type HomeworkList, type HomeworkReview, type HomeworkScope, type HomeworkStudent} from '@/features/academics/lib/homework';
import {dateLabel} from '@/features/teacher/lib/model';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {Modal} from '@/shared/ui/primitives';
import {TeacherBadge,TeacherEmpty,TeacherPanel} from './teacher-ui';
import './connected-homework.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const homeworkLabels = {draft:'Draft',published:'Published',closed:'Closed'};
const reviewLabels = {not_received:'Not received',received:'Received',graded:'Graded'};
const scopeKey = (scope: Pick<HomeworkScope,'classId' | 'subject'>) => JSON.stringify([scope.classId,scope.subject]);
type View = {type:'detail';id:string} | {type:'editor';id:string;draft:HomeworkDraft;revision:number};

export function ConnectedHomework({workspaceId}:{workspaceId:string}) {
  const [filter,setFilter] = useState<HomeworkScope>();
  const [page,setPage] = useState(0);
  const [view,setView] = useState<View>();
  const [studentId,setStudentId] = useState('');
  const [confirmation,setConfirmation] = useState<'publish' | 'close'>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const listParams = new URLSearchParams({workspaceId,page:String(page)});
  if (filter) {
    listParams.set('classId',filter.classId);
    listParams.set('subject',filter.subject);
  }
  const list = useAcademicResource<HomeworkList>('/api/teacher/homework?'+listParams);
  const detail = useAcademicResource<HomeworkDetail>(view?.type === 'detail'
    ? '/api/teacher/homework?'+new URLSearchParams({workspaceId,homeworkId:view.id})
    : undefined);
  const current = detail.data;
  const selected = list.data?.selected;
  const student = current?.students.find(item => item.id === studentId) ?? current?.students[0];
  const homework = current?.homework;
  const resource = view?.type === 'detail' ? detail : list;

  function open(next?: View) {
    setView(next);
    if (next?.type === 'detail') detail.reload();
    setError('');
    setMessage('');
    setStudentId('');
  }

  async function write(values: Record<string,unknown>, success: string) {
    if (pending) return false;
    setPending(true);
    setError('');
    setMessage('');
    try {
      await academicRequest('/api/teacher/homework',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId,...values}),
      });
      setMessage(success);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Homework could not be saved.');
      return false;
    } finally {
      setPending(false);
    }
  }

  async function saveDraft(draft: HomeworkDraft) {
    if (view?.type !== 'editor') return;
    if (!await write({action:'save',id:view.id,revision:view.revision,draft},'Draft saved.')) return;
    setFilter(list.data?.scopes.find(scope => scopeKey(scope) === scopeKey(draft)));
    setPage(0);
    setView({type:'detail',id:view.id});
    detail.reload();
    list.reload();
  }

  async function changeStatus() {
    if (!homework || !confirmation) return;
    if (!await write({action:confirmation,id:homework.id,revision:homework.revision},
      confirmation === 'publish' ? 'Homework published.' : 'Homework closed.')) return;
    setConfirmation(undefined);
    detail.reload();
    list.reload();
  }

  async function saveReview(review: HomeworkReview) {
    if (!homework || !student) return;
    if (await write({action:'review',id:homework.id,studentId:student.id,revision:student.review?.revision ?? 0,review},'Work record saved.'))
      detail.reload();
  }

  return <TeacherPanel className="homework-panel"
    title={view?.type === 'editor' ? (view.revision ? 'Edit draft' : 'New homework') : homework?.title ?? (view ? 'Homework details' : 'Class homework')}
    action={!view && selected ? <button className="button primary" type="button" onClick={() => open({
      type:'editor',id:crypto.randomUUID(),revision:0,draft:{...selected,title:'',instructions:'',dueDate:list.data!.today,maxPoints:10},
    })}><Icon name="plus" size={15}/>New homework</button> : undefined}>
    <div className="homework-content">
      {view && <button type="button" className="text-button homework-back" disabled={pending}
        onClick={() => open(view.type === 'editor' && view.revision ? {type:'detail',id:view.id} : undefined)}>Back to {view.type === 'editor' && view.revision ? 'homework details' : 'class homework'}</button>}
      <div role="status">{message && <p className="homework-feedback">{message}</p>}</div>
      {resource.loading && <AppLoading label="Loading homework…"/>}
      {resource.error && <div className="homework-error" role="alert"><p>{resource.error}</p>
        <button className="button" type="button" onClick={resource.reload}>Retry</button>
        {!view && filter && <button className="text-button" type="button" onClick={() => {setFilter(undefined);setPage(0)}}>Reset class filter</button>}
      </div>}

      {!view && list.data && (selected ? <>
        <label className="tr-field homework-filter">Class and subject
          <select value={scopeKey(selected)} onChange={event => {
            setFilter(list.data!.scopes.find(scope => scopeKey(scope) === event.target.value));
            setPage(0);
            setMessage('');
          }}>
            {list.data.scopes.map(scope => <option key={scopeKey(scope)} value={scopeKey(scope)}>{scope.className} · {scope.subject}</option>)}
          </select>
        </label>
        {list.data.items.length ? <ul className="homework-list">
          {list.data.items.map(item => <li key={item.id}>
            <button type="button" className="homework-item" onClick={() => open({type:'detail',id:item.id})}>
              <span className="homework-item-title">{item.title}<small>Due {dateLabel(item.dueDate)} · {item.maxPoints} points</small></span>
              <TeacherBadge tone={item.status === 'published' ? 'sage' : 'neutral'}>{homeworkLabels[item.status]}</TeacherBadge>
              <Icon name="arrow" size={16}/>
            </button>
          </li>)}
        </ul> : <TeacherEmpty icon="file" title="No homework yet" description="Create a draft for this class and subject."/>}
        {(page > 0 || list.data.hasMore) && <div className="homework-pagination" aria-label="Homework pages">
          <button type="button" className="button" disabled={page === 0} onClick={() => setPage(page-1)}>Previous</button>
          <span>Page {page+1}</span>
          <button type="button" className="button" disabled={!list.data.hasMore} onClick={() => setPage(page+1)}>Next</button>
        </div>}
      </> : <TeacherEmpty icon="book" title="No subjects assigned" description="Homework becomes available once your school assigns you a subject for a class." />)}

      {view?.type === 'editor' && list.data && <DraftEditor key={view.id} initial={view.draft}
        scopes={list.data.scopes} pending={pending} error={error} save={saveDraft}/>}

      {view?.type === 'detail' && current && homework && <>
        <div className="homework-detail-meta">
          <span>{current.scope.className} · {homework.subject} · Due {dateLabel(homework.dueDate)} · {homework.maxPoints} points</span>
          <TeacherBadge tone={homework.status === 'published' ? 'sage' : 'neutral'}>{homeworkLabels[homework.status]}</TeacherBadge>
        </div>
        <p className="homework-instructions">{homework.instructions}</p>
        {error && !confirmation && <p className="tr-error" role="alert">{error} <button type="button" className="text-button" onClick={() => {setError('');detail.reload()}}>Reload record</button></p>}
        {homework.status === 'draft' && <div className="homework-actions">
          <button type="button" className="button" onClick={() => open({type:'editor',id:homework.id,revision:homework.revision,draft:homework})}>Edit draft</button>
          <button type="button" className="button primary" onClick={() => {setError('');setConfirmation('publish')}}>Publish homework</button>
        </div>}
        {homework.status !== 'draft' && <section className="homework-review">
          <div className="homework-review-heading">
            <div><h3>Student work</h3><p>{current.students.filter(item => item.review?.status === 'graded').length} of {current.students.length} graded</p></div>
            {homework.status === 'published' && <button type="button" className="button" disabled={pending}
              onClick={() => {setError('');setConfirmation('close')}}>Close homework</button>}
          </div>
          {student ? <>
            <label className="tr-field homework-filter">Student
              <select value={student.id} disabled={pending} onChange={event => {setStudentId(event.target.value);setError('');setMessage('')}}>
                {current.students.map(item => <option value={item.id} key={item.id}>{item.name} · {item.admissionNo} · {reviewLabels[item.review?.status ?? 'not_received']}</option>)}
              </select>
            </label>
            <ReviewEditor key={student.id+':'+(student.review?.revision ?? 0)} student={student} maxPoints={homework.maxPoints} pending={pending} save={saveReview}/>
          </> : <TeacherEmpty icon="people" title="No students on this roster" description="Your school can add students to this class to make work records available."/>}
        </section>}
      </>}
    </div>
    {confirmation && homework && <Modal title={confirmation === 'publish' ? 'Publish homework?' : 'Close homework?'}
      eyebrow="" className="teacher-dialog" closeOnBackdrop={!pending} onClose={() => {if (!pending) {setConfirmation(undefined);setError('')}}}>
      <div className="modal-body">
        <p>{confirmation === 'publish'
          ? 'Publishing fixes the instructions, due date and points. You can then record handed-in work and grades.'
          : 'This marks the homework closed. You can still grade work you collected.'}</p>
        {error && <p className="tr-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button" disabled={pending} onClick={() => {setConfirmation(undefined);setError('')}}>Cancel</button>
          <button type="button" className="button primary" disabled={pending} onClick={() => void changeStatus()}>
            {pending ? 'Saving…' : confirmation === 'publish' ? 'Publish homework' : 'Close homework'}
          </button>
        </div>
      </div>
    </Modal>}
  </TeacherPanel>;
}

function DraftEditor({initial,scopes,pending,error,save}:{
  initial: HomeworkDraft; scopes: HomeworkScope[]; pending: boolean; error: string;
  save: (draft: HomeworkDraft) => Promise<void>;
}) {
  const [draft,setDraft] = useState(initial);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(draft);
  }
  return <form className="homework-form" onSubmit={submit}>
    <fieldset disabled={pending}>
      <label className="tr-field homework-full">Title<input value={draft.title} onChange={event => setDraft({...draft,title:event.target.value})} required minLength={3} maxLength={120}/></label>
      <label className="tr-field homework-full">Class and subject
        <select value={scopeKey(draft)} onChange={event => {
          const scope = scopes.find(item => scopeKey(item) === event.target.value);
          if (scope) setDraft({...draft,classId:scope.classId,subject:scope.subject});
        }}>
          {scopes.map(scope => <option key={scopeKey(scope)} value={scopeKey(scope)}>{scope.className} · {scope.subject}</option>)}
        </select>
      </label>
      <label className="tr-field">Due date<input type="date" max="9999-12-31" required value={draft.dueDate} onChange={event => setDraft({...draft,dueDate:event.target.value})}/></label>
      <label className="tr-field">Maximum points<input type="number" required min={1} max={1000} value={Number.isNaN(draft.maxPoints) ? '' : draft.maxPoints} onChange={event => setDraft({...draft,maxPoints:event.target.valueAsNumber})}/></label>
      <label className="tr-field homework-full">Instructions<textarea value={draft.instructions} onChange={event => setDraft({...draft,instructions:event.target.value})} rows={5} maxLength={3000} required/></label>
    </fieldset>
    {error && <p className="tr-error" role="alert">{error}</p>}
    <div className="homework-actions"><button className="button primary" disabled={pending} type="submit">{pending ? 'Saving…' : 'Save draft'}</button></div>
  </form>;
}

function ReviewEditor({student,maxPoints,pending,save}:{
  student: HomeworkStudent; maxPoints: number; pending: boolean; save: (review: HomeworkReview) => Promise<void>;
}) {
  const previous = student.review;
  const [status,setStatus] = useState<HomeworkReview['status']>(previous?.status ?? 'not_received');
  const [score,setScore] = useState(previous?.score?.toString() ?? '');
  const [feedback,setFeedback] = useState(previous?.feedback ?? '');
  const changed = status !== (previous?.status ?? 'not_received') ||
    (status === 'graded' && (score !== previous?.score?.toString() || feedback !== previous?.feedback));
  return <form className="homework-form" onSubmit={event => {
    event.preventDefault();
    if (changed) void save({status,score:status === 'graded' ? Number(score) : null,feedback:status === 'graded' ? feedback : ''});
  }}>
    <fieldset disabled={pending}>
      <label className="tr-field">Work status<select value={status} onChange={event => setStatus(event.target.value as HomeworkReview['status'])}>
        {Object.entries(reviewLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      {status === 'graded' && <>
        <label className="tr-field">Score (out of {maxPoints})<input type="number" min={0} max={maxPoints} required value={score} onChange={event => setScore(event.target.value)}/></label>
        <label className="tr-field homework-full">Private feedback<textarea rows={3} maxLength={2000} value={feedback} onChange={event => setFeedback(event.target.value)}/></label>
      </>}
    </fieldset>
    <div className="homework-actions"><button className="button primary" disabled={pending || !changed} type="submit">{pending ? 'Saving…' : 'Save work record'}</button></div>
  </form>;
}
