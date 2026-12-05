'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ChevronRight} from 'lucide-react';
import {lessonStatuses,type LessonAction,type LessonDraft,type LessonPlan,type LessonPlanner,type SyllabusTopic} from '@/features/academics/lib/lesson-planner';
import {dateLabel} from '@/features/teacher/lib/model';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {TeacherBadge,TeacherEmpty,TeacherPanel} from './teacher-ui';
import './connected-lesson-planner.css';

const endpoint = '/api/teacher/lessons';
type Editor = {kind:'topic';id:string;revision:number;title:string}
  | {kind:'plan';id:string;revision:number;draft:LessonDraft};

export function ConnectedLessonPlanner({workspaceId}:{workspaceId:string}) {
  const [scope,setScope] = useState<{classId:string;subject:string}>();
  const [page,setPage] = useState(0);
  const params = new URLSearchParams({workspaceId,page:String(page),...scope});
  const resource = useAcademicResource<LessonPlanner>(endpoint+'?'+params,true);
  const data = resource.data;
  const selected = data?.selected;
  const year = data?.year;

  return <>
    {resource.loading&&!data && <TeacherPanel title="Lesson planner"><p className="tr-panel-body" role="status">Loading your teaching assignments…</p></TeacherPanel>}
    {resource.error && <TeacherPanel title="Lesson planner unavailable">
      <div className="tr-panel-body lesson-error"><p role="alert">{resource.error}</p>
        <button className="button" type="button" onClick={resource.reload}>Retry</button>
        {scope && <button className="button" type="button" onClick={()=>{setScope(undefined);setPage(0)}}>Reset class filter</button>}
      </div>
    </TeacherPanel>}
    {data && <div className="lesson-planner">
      {!selected && <TeacherPanel title="Lesson planner"><TeacherEmpty title="No teaching assignments yet" icon="book"
        description="Your School Admin can assign a class and subject to open its lesson planner."/></TeacherPanel>}
      {selected && !year && <TeacherPanel title="Academic year required"><TeacherEmpty title="Set the academic year first" icon="calendar"
        description="Ask School Admin to add valid start and end dates for this academic year."/></TeacherPanel>}
      {selected && year && <Planner key={JSON.stringify([selected.classId,selected.subject,year.start])}
        workspaceId={workspaceId} data={{...data,selected,year}} page={page} setPage={setPage} reload={resource.reload} loading={resource.loading}
        onScopeChange={choice=>{setScope({classId:choice.classId,subject:choice.subject});setPage(0)}}/>}
    </div>}
  </>;
}

function Planner({workspaceId,data,page,setPage,reload,loading,onScopeChange}:{
  workspaceId:string;
  data:LessonPlanner & {selected:NonNullable<LessonPlanner['selected']>;year:NonNullable<LessonPlanner['year']>};
  page:number;
  setPage:(page:number)=>void;
  reload:()=>void;
  loading:boolean;
  onScopeChange:(scope:NonNullable<LessonPlanner['selected']>)=>void;
}) {
  const [editor,setEditor] = useState<Editor>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const firstField = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLElement|null>(null);
  const formKind = editor?.kind;
  const formId = editor?.id;
  const {topics,plans,year,selected} = data;
  const covered = topics.filter(topic=>topic.covered).length;
  const topicTitles = new Map(topics.map(topic=>[topic.id,topic.title]));

  useEffect(()=>{
    if (formKind) firstField.current?.focus();
  },[formKind,formId]);

  function open(next:Editor) {
    trigger.current = document.activeElement instanceof HTMLElement?document.activeElement:null;
    setError('');
    setNotice('');
    setEditor(next);
  }

  function close() {
    setEditor(undefined);
    setError('');
    requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));
  }

  function editTopic(topic?:SyllabusTopic) {
    open({kind:'topic',id:topic?.id??crypto.randomUUID(),revision:topic?.revision??0,title:topic?.title??''});
  }

  function editPlan(plan?:LessonPlan) {
    const date = data.today<year.start?year.start:data.today>year.end?year.end:data.today;
    open({kind:'plan',id:plan?.id??crypto.randomUUID(),revision:plan?.revision??0,draft:plan
      ? {topicId:plan.topicId,title:plan.title,date:plan.date,objective:plan.objective,activities:plan.activities,
        materials:plan.materials,status:plan.status==='ready'?'ready':'draft'}
      : {topicId:topics[0].id,title:'',date,objective:'',activities:'',materials:'',status:'draft'}});
  }

  async function write(action:LessonAction,id:string,revision:number,change:object,message:string,submitted=false) {
    if (busy||loading) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,classId:selected.classId,subject:selected.subject,yearStart:year.start,id,revision,action,data:change}),
      });
      if (submitted) close();
      setNotice(message);
      reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The change could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editor?.kind==='topic') {
      void write('save_topic',editor.id,editor.revision,{title:editor.title},'Syllabus topic saved.',true);
    } else if (editor?.kind==='plan') {
      void write('save_plan',editor.id,editor.revision,editor.draft,editor.draft.status==='ready'?'Lesson plan marked ready.':'Lesson draft saved.',true);
    }
  }

  function changePlan(patch:Partial<LessonDraft>) {
    setEditor(current=>current?.kind==='plan'?{...current,draft:{...current.draft,...patch}}:current);
  }

  const disabled = busy||loading;
  const formError = error&&<p className="tr-error" role="alert">{error}</p>;

  return <>
    <label className="tr-field lesson-scope">Class and subject
      <select disabled={disabled||!!editor} value={data.scopes.findIndex(item=>item.classId===selected.classId && item.subject===selected.subject)}
        onChange={event=>{
          const choice = data.scopes[Number(event.target.value)];
          if (choice) onScopeChange(choice);
        }}>
        {data.scopes.map((item,index)=><option key={JSON.stringify([item.classId,item.subject])} value={index}>
          {item.className} · {item.subject}
        </option>)}
      </select>
    </label>
    {notice && <p className="lesson-notice" role="status">{notice}</p>}
    {!editor && formError}
    <div className="lesson-panels" aria-busy={disabled}>
      <TeacherPanel title="Syllabus coverage" description={year.name} className="lesson-panel"
        action={<button className="button" type="button" onClick={()=>editTopic()} disabled={disabled||!!editor}>Add topic</button>}>
        <div className="tr-panel-body lesson-panel-body">
          {topics.length ? <>
            <div className="lesson-progress">
              <strong>{covered} of {topics.length} topics covered</strong>
              <progress aria-label="Syllabus topics covered" value={covered} max={topics.length}/>
            </div>
            <ul className="lesson-records">{topics.map(topic=><li key={topic.id}>
              <div className="lesson-record-main"><strong>{topic.title}</strong><TeacherBadge tone={topic.covered?'sage':'neutral'}>{topic.covered?'Covered':'Not covered'}</TeacherBadge></div>
              <div className="lesson-actions">
                <button type="button" className="text-button" disabled={disabled||!!editor} onClick={()=>editTopic(topic)} aria-label={'Edit topic '+topic.title}>Edit</button>
                <button type="button" className="text-button" disabled={disabled||!!editor} onClick={()=>void write(
                  'set_coverage',topic.id,topic.revision,{covered:!topic.covered},topic.covered?'Topic marked not covered.':'Topic marked covered.',
                )} aria-label={(topic.covered?'Mark not covered: ':'Mark covered: ')+topic.title}>{topic.covered?'Mark not covered':'Mark covered'}</button>
              </div>
            </li>)}</ul>
          </> : !editor && <TeacherEmpty title="No topics added yet" description="Add the topics you plan to teach to track this syllabus." icon="book"/>}
          {editor?.kind==='topic' && <form className="lesson-editor" onSubmit={save} aria-label={editor.revision?'Edit syllabus topic':'New syllabus topic'}>
            <h3>{editor.revision?'Edit topic':'New topic'}</h3>
            <fieldset disabled={disabled}>
              <label className="tr-field">Topic name<input ref={firstField} required maxLength={120} value={editor.title}
                onChange={event=>setEditor({...editor,title:event.target.value})}/></label>
            </fieldset>
            {formError}
            <div className="lesson-actions"><button type="button" className="button" onClick={close} disabled={disabled}>Cancel</button>
              <button type="submit" className="button primary" disabled={disabled}>{busy?'Saving…':'Save topic'}</button></div>
          </form>}
        </div>
      </TeacherPanel>

      <TeacherPanel title="Saved lesson plans" description={selected.className+' · '+selected.subject} className="lesson-panel"
        action={<button type="button" className="button primary" disabled={disabled||!!editor||!topics.length} onClick={()=>editPlan()}>New lesson plan</button>}>
        <div className="tr-panel-body lesson-panel-body">
          {editor?.kind==='plan' && <form className="lesson-editor" onSubmit={save} aria-label={editor.revision?'Edit lesson plan':'New lesson plan'}>
            <h3>{editor.revision?'Edit lesson plan':'New lesson plan'}</h3>
            <fieldset className="lesson-fields" disabled={disabled}>
              <label className="tr-field lesson-full">Lesson title<input ref={firstField} required minLength={3} maxLength={120}
                value={editor.draft.title} onChange={event=>changePlan({title:event.target.value})}/></label>
              <label className="tr-field">Syllabus topic<select value={editor.draft.topicId} onChange={event=>changePlan({topicId:event.target.value})}>
                {topics.map(topic=><option key={topic.id} value={topic.id}>{topic.title}</option>)}
              </select></label>
              <label className="tr-field">Lesson date<input type="date" required min={year.start} max={year.end}
                value={editor.draft.date} onChange={event=>changePlan({date:event.target.value})}/></label>
              <label className="tr-field lesson-full">Learning objective<textarea required minLength={10} maxLength={700} rows={3}
                value={editor.draft.objective} onChange={event=>changePlan({objective:event.target.value})}/></label>
              <label className="tr-field lesson-full">Activities and timing<textarea maxLength={2500} rows={3}
                value={editor.draft.activities} onChange={event=>changePlan({activities:event.target.value})}/></label>
              <label className="tr-field">Materials<input maxLength={300} value={editor.draft.materials}
                onChange={event=>changePlan({materials:event.target.value})}/></label>
              <label className="tr-field">Plan status<select value={editor.draft.status} onChange={event=>changePlan({status:event.target.value==='ready'?'ready':'draft'})}>
                <option value="draft">Draft</option><option value="ready">Ready</option>
              </select></label>
            </fieldset>
            {formError}
            <div className="lesson-actions"><button type="button" className="button" onClick={close} disabled={disabled}>Cancel</button>
              <button type="submit" className="button primary" disabled={disabled}>{busy?'Saving…':'Save lesson plan'}</button></div>
          </form>}
          {plans.length ? <ul className="lesson-records">{plans.map(plan=><li key={plan.id}>
            <details>
              <summary>
                <ChevronRight className="lesson-plan-disclosure" size={16} aria-hidden="true"/>
                <span className="lesson-plan-title"><strong>{plan.title}</strong><small>{dateLabel(plan.date)} · {topicTitles.get(plan.topicId)}</small></span>
                <TeacherBadge tone={plan.status==='taught'?'sage':plan.status==='ready'?'neutral':'sand'}>{lessonStatuses[plan.status]}</TeacherBadge>
              </summary>
              <dl className="lesson-plan-details">
                <div><dt>Learning objective</dt><dd>{plan.objective}</dd></div>
                {plan.activities && <div><dt>Activities and timing</dt><dd>{plan.activities}</dd></div>}
                {plan.materials && <div><dt>Materials</dt><dd>{plan.materials}</dd></div>}
              </dl>
              <div className="lesson-actions">
                {plan.status!=='taught' && <button type="button" className="button" disabled={disabled||!!editor} onClick={()=>editPlan(plan)}>Edit plan</button>}
                {plan.status==='ready' && <button type="button" className="button primary" disabled={disabled||!!editor}
                  onClick={()=>void write('mark_taught',plan.id,plan.revision,{},'Lesson marked as taught.')}>Mark taught</button>}
                {plan.status==='taught' && <button type="button" className="button" disabled={disabled||!!editor}
                  onClick={()=>void write('reopen_plan',plan.id,plan.revision,{},'Lesson moved back to ready.')}>Reopen plan</button>}
              </div>
            </details>
          </li>)}</ul> : !editor && <TeacherEmpty title="No lesson plans yet" icon="calendar"
            description={topics.length?'Create a plan for a syllabus topic.':'Add your first syllabus topic to start a lesson plan.'}/>}
          {(page>0||data.hasMore) && <div className="lesson-actions" aria-label="Lesson plan pages">
            <button type="button" className="button" onClick={()=>setPage(page-1)} disabled={disabled||!!editor||page===0}>Previous</button>
            <span>Page {page+1}</span>
            <button type="button" className="button" onClick={()=>setPage(page+1)} disabled={disabled||!!editor||!data.hasMore}>Next</button>
          </div>}
        </div>
      </TeacherPanel>
    </div>
  </>;
}
