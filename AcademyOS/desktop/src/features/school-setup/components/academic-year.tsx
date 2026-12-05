'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { id, type Academic } from '@/features/school-setup/lib/model';
import { canonicalSubject, normalizeSubject } from '@/features/school-setup/lib/subject-suggestions';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { useSetup } from './setup-context';
import { SubjectAutocomplete } from './subject-autocomplete';
import { Field } from '@/shared/ui/primitives';
import { AnimatedCount } from '@/shared/ui/animated-count';
import { RainbowLoader } from '@/shared/ui/rainbow-loader';
import './academic-year.css';

const earlyYears = ['Nursery', 'KG 1', 'KG 2'];
const grades = Array.from({ length: 12 }, (_, index) => `Grade ${index + 1}`);
const allGrades = [...earlyYears, ...grades];
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const emptyHoliday = { name: '', date: '' };
const tipKey = 'academyos.academic-year-tip-dismissed';
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function subscribeMotion(callback: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

function formatDate(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateFormat.format(time) : '';
}

function AcademicCard({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="academic-card" aria-labelledby={id}>
    <header className="academic-card-heading"><h2 id={id}>{title}</h2>{action && <div>{action}</div>}</header>
    {children}
  </section>;
}

function DateField({ label, value, ...props }: Omit<ComponentProps<'input'>, 'type' | 'value'> & { label: string; value: string }) {
  const fieldId = useId();
  return <div className="field academic-date">
    <label htmlFor={fieldId}>{label}</label>
    <div className="academic-date-control" data-input-frame>
      <Icon name="calendar" size={18}/>
      <input {...props} id={fieldId} type="date" value={value}/>
      <span aria-hidden="true">{formatDate(value) || 'Select date'}</span>
    </div>
  </div>;
}

function YearSummary({ draft }: { draft: Academic }) {
  const [dismissed, setDismissed] = useState(false);
  const start = Date.parse(draft.start);
  const duration = Date.parse(draft.end) - start;
  const range = [formatDate(draft.start), formatDate(draft.end)].filter(Boolean).join(' – ');
  const stats = [
    { label: 'Grades', count: draft.grades.length },
    { label: 'Learning areas', count: draft.subjects.length },
    { label: 'Days each week', count: draft.week.length },
    { label: 'School holidays', count: draft.holidays.length },
  ];
  useEffect(() => {
    try { setDismissed(localStorage.getItem(tipKey) === 'true'); } catch { /* Storage may be unavailable. */ }
  }, []);

  return <aside className="academic-rail" aria-label="Academic year summary">
    <div className="academic-card academic-summary">
      <header>
        <span className="academic-summary-icon"><Icon name="calendar" size={20}/></span>
        <div><h2>{draft.name.trim() || 'Academic year'}</h2>{range && <p>{range}</p>}</div>
      </header>
      <div className="academic-timeline" aria-hidden="true">
        {duration > 0 && draft.holidays.map(holiday => {
          const position = (Date.parse(holiday.date) - start) / duration;
          return position >= 0 && position <= 1 ? <span key={holiday.id} title={holiday.name} style={{ left: `${position * 100}%` }}/> : null;
        })}
      </div>
      {duration > 0 && <p className="academic-timeline-caption">{draft.holidays.length ? 'Dots mark school holidays across the year.' : 'Holidays you add appear on this year line.'}</p>}
      <dl>{stats.map(({ label, count }) => <div key={label}><dt>{label}</dt><dd><AnimatedCount value={count}/></dd></div>)}</dl>
    </div>
    {!dismissed && <div className="academic-tip">
      <Icon name="help" size={16}/><p>Set up sections, timetables and lesson plans in their own modules.</p>
      <button type="button" className="app-icon-button" aria-label="Dismiss academic year tip" onClick={() => {
        setDismissed(true);
        try { localStorage.setItem(tipKey, 'true'); } catch { /* The tip stays dismissed on this page. */ }
      }}><Icon name="close" size={15}/></button>
    </div>}
  </aside>;
}

export function AcademicsScreen() {
  const { state, update, saving, storageError } = useSetup();
  const [draft, setDraft] = useState<Academic>(state.academic);
  const [subject, setSubject] = useState('');
  const [subjectError, setSubjectError] = useState('');
  const [subjectStatus, setSubjectStatus] = useState('');
  const [holiday, setHoliday] = useState(emptyHoliday);
  const [addingHoliday, setAddingHoliday] = useState(false);
  const [error, setError] = useState('');
  const [saveRequested, setSaveRequested] = useState(false);
  const holidayName = useRef<HTMLInputElement>(null);
  const endDate = useRef<HTMLInputElement>(null);
  const formId = useId();
  const reducedMotion = useSyncExternalStore(subscribeMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);
  const completed = state.completed.includes('academics');
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.academic) || !!subject.trim();
  const invalidRange = !!draft.start && !!draft.end && draft.start >= draft.end;
  const saveFinished = saveRequested && !saving && !storageError;
  const showSaved = saveFinished && !dirty;
  const showSaveBar = dirty || saving || showSaved || !!error || (storageError && saveRequested);
  const allSelected = allGrades.every(grade => draft.grades.includes(grade));

  useEffect(() => {
    if (!saveFinished) return;
    const timer = setTimeout(() => setSaveRequested(false), 1500);
    return () => clearTimeout(timer);
  }, [saveFinished]);

  useEffect(() => {
    if (addingHoliday) holidayName.current?.focus({ preventScroll: true });
  }, [addingHoliday]);

  function addSubject(selected?: string) {
    if (saving || storageError) return;
    const name = canonicalSubject(selected ?? subject);
    if (!name) { setSubjectError('Enter a subject name.'); return; }
    if (draft.subjects.some(value => normalizeSubject(canonicalSubject(value)) === normalizeSubject(name))) {
      setSubjectError(name + ' is already in your subjects.');
      return;
    }
    setDraft(current => ({ ...current, subjects: [...current.subjects, name] }));
    setSubject('');
    setSubjectError('');
    setSubjectStatus(name + ' added.');
  }

  function toggle(key: 'grades' | 'week', value: string) {
    setDraft(current => ({
      ...current, [key]: current[key].includes(value) ? current[key].filter(item => item !== value) : [...current[key], value],
    }));
  }

  function discard() {
    setDraft(state.academic);
    setSubject('');
    setSubjectError('');
    setSubjectStatus('');
    setHoliday(emptyHoliday);
    setAddingHoliday(false);
    setError('');
    setSaveRequested(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (saving || storageError) return;
    let next = draft;
    const pending = canonicalSubject(subject);
    if (pending) {
      if (draft.subjects.some(value => normalizeSubject(canonicalSubject(value)) === normalizeSubject(pending))) {
        setSubjectError(pending + ' is already in your subjects.');
        return;
      }
      next = { ...draft, subjects: [...draft.subjects, pending] };
    }
    if (JSON.stringify(next) === JSON.stringify(state.academic) && completed) return;
    if (next.start >= next.end) { endDate.current?.focus(); return; }
    if (!next.grades.length || !next.subjects.length || !next.week.length) {
      setError('Choose at least one grade, subject and working day.');
      return;
    }
    if (next.holidays.some(holiday => holiday.date < next.start || holiday.date > next.end)) {
      setError('All holidays must fall within the academic year. Update or remove the holiday before saving.');
      return;
    }
    if (state.students.some(student => !next.grades.includes(student.grade))) {
      setError('A grade used by a student cannot be removed. Keep the existing grade selected.');
      return;
    }
    setError('');
    setSubjectError('');
    setSubjectStatus('');
    setSubject('');
    setDraft(next);
    setSaveRequested(true);
    update(current => ({
      ...current, academic: next, completed: Array.from(new Set([...current.completed, 'academics'])),
    }), 'Academic foundations saved.');
  }

  function gradeButton(grade: string) {
    const selected = draft.grades.includes(grade);
    return <button type="button" key={grade} className="academic-choice" aria-pressed={selected} onClick={() => toggle('grades', grade)}>
      {selected && <Icon name="check" size={12}/>}<span>{grade}</span>
    </button>;
  }

  const holidayOutsideYear = holiday.date < draft.start || holiday.date > draft.end;
  const saveMessage = storageError ? 'Changes could not be saved.' : saving ? 'Saving changes…' : showSaved ? 'Saved' : 'Unsaved changes';
  return <div className="academic-layout">
    <YearSummary draft={draft}/>
    <form className="academic-form" id={formId} onSubmit={save}>
      <AcademicCard id="academic-year-heading" title="Year">
        <div className="academic-fields">
          <div className="academic-field-wide"><Field label="Academic year name"><input required maxLength={40} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })}/></Field></div>
          <DateField label="Starts on" required value={draft.start} onChange={event => {
            setError('');
            setDraft({ ...draft, start: event.target.value });
          }}/>
          <DateField ref={endDate} label="Ends on" required value={draft.end} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? 'academic-date-error' : undefined} onChange={event => {
            setError('');
            setDraft({ ...draft, end: event.target.value });
          }}/>
          {invalidRange && <p className="academic-error academic-field-wide" id="academic-date-error" role="alert">The end date must be after the start date.</p>}
        </div>
      </AcademicCard>
      <AcademicCard id="academic-grades-heading" title="Grades" action={<>
        <span className="academic-count-chip">{draft.grades.length} selected</span>
        <button type="button" className="academic-quiet" onClick={() => setDraft(current => ({
          ...current, grades: allSelected ? [] : [...new Set([...current.grades, ...allGrades])],
        }))}>{allSelected ? 'Clear' : 'Select all'}</button>
      </>}>
        <div className="academic-grade-options" role="group" aria-labelledby="academic-grades-heading">
          <div className="academic-early-years">{earlyYears.map(gradeButton)}</div>
          <div className="academic-grades">{grades.map(gradeButton)}</div>
        </div>
      </AcademicCard>
      <AcademicCard id="academic-subjects-heading" title="Subjects & learning areas" action={<span className="academic-count-chip">{draft.subjects.length} {draft.subjects.length === 1 ? 'subject' : 'subjects'}</span>}>
        <ul className="academic-subjects" aria-label="Selected subjects">
          <AnimatePresence initial={false}>{draft.subjects.map(name => <motion.li key={name} className="academic-subject-chip"
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }} transition={{ duration: 0.15 }}>
            <span>{name}</span>
            <button type="button" aria-label={`Remove ${name}`} onClick={() => {
              setDraft(current => ({ ...current, subjects: current.subjects.filter(value => value !== name) }));
              setSubjectStatus(name + ' removed.');
            }}><Icon name="close" size={14}/></button>
          </motion.li>)}</AnimatePresence>
        </ul>
        <SubjectAutocomplete value={subject} subjects={draft.subjects} disabled={!!saving || storageError} error={!!subjectError}
          onChange={value => { setSubject(value); setSubjectError(''); setSubjectStatus(''); }} onAdd={addSubject}/>
        {subjectError && <p id="subject-error" className="academic-error" role="alert">{subjectError}</p>}
        <span className="summary-sr-only" role="status">{subjectStatus}</span>
      </AcademicCard>
      <AcademicCard id="academic-week-heading" title="School week" action={<span className="academic-count-chip">{draft.week.length} {draft.week.length === 1 ? 'day' : 'days'}</span>}>
        <div className="academic-week" role="group" aria-labelledby="academic-week-heading">
          {days.map(day => <button type="button" key={day} className="academic-choice" aria-pressed={draft.week.includes(day)} onClick={() => toggle('week', day)}>{day}</button>)}
        </div>
      </AcademicCard>
      <AcademicCard id="academic-holidays-heading" title="School holidays & breaks" action={draft.holidays.length > 0 && !addingHoliday &&
        <button type="button" className="academic-quiet" onClick={() => setAddingHoliday(true)}><Icon name="plus" size={16}/>Add holiday</button>}>
        {draft.holidays.length ? <ul className="academic-holidays">
          {draft.holidays.map(holiday => <li key={holiday.id}>
            <time dateTime={holiday.date}>{formatDate(holiday.date)}</time><strong>{holiday.name}</strong>
            <button type="button" className="app-icon-button academic-holiday-remove" aria-label={`Remove ${holiday.name}`} onClick={() => setDraft(current => ({
              ...current, holidays: current.holidays.filter(item => item.id !== holiday.id),
            }))}><Icon name="close" size={16}/></button>
          </li>)}
        </ul> : !addingHoliday && <div className="academic-holiday-empty">
          <span><Icon name="calendar" size={22}/></span><p>No school holidays yet</p>
          <button type="button" className="academic-quiet" onClick={() => setAddingHoliday(true)}><Icon name="plus" size={16}/>Add holiday</button>
        </div>}
        {addingHoliday && <div className="academic-holiday-fields">
          <Field label="Holiday name"><input ref={holidayName} value={holiday.name} maxLength={60} onChange={event => setHoliday({ ...holiday, name: event.target.value })} placeholder="e.g. Founders’ Day"/></Field>
          <DateField label="Date" min={draft.start} max={draft.end} value={holiday.date} onChange={event => setHoliday({ ...holiday, date: event.target.value })}/>
          <button type="button" className="button" disabled={!holiday.name.trim() || !holiday.date || holidayOutsideYear} onClick={() => {
            setDraft(current => ({ ...current, holidays: [...current.holidays, { ...holiday, name: holiday.name.trim(), id: id() }] }));
            setHoliday(emptyHoliday);
            setAddingHoliday(false);
          }}>Add holiday</button>
        </div>}
      </AcademicCard>
      {!completed && !showSaveBar && <div className="academic-completion">
        <button type="submit" className="button" disabled={storageError}>Save & complete step<Icon name="check" size={16}/></button>
      </div>}
    </form>
    <div className="academic-save-position">
      <AnimatePresence initial={false}>
        {showSaveBar && <motion.div className="academic-save-bar" data-saved={showSaved}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
          transition={{ duration: reducedMotion ? 0.15 : 0.25, ease: [0.22, 1, 0.36, 1] }}>
          {error && <p className="academic-error" role="alert">{error}</p>}
          <span className="academic-save-status" role="status">
            {showSaved ? <Icon name="check" size={18}/> : <i aria-hidden="true"/>}{saveMessage}
          </span>
          {!showSaved && <div className="academic-save-actions">
            <button type="button" className="academic-quiet" disabled={saving || (!!storageError && saveRequested)} onClick={discard}>Discard</button>
            <button type="submit" form={formId} className="button primary" disabled={saving || storageError} aria-busy={saving}>
              {saving ? 'Saving…' : 'Save changes'}{saving && <RainbowLoader size="inline"/>}
            </button>
          </div>}
        </motion.div>}
      </AnimatePresence>
    </div>
  </div>;
}
