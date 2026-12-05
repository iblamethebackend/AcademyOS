'use client';

import {AnimatePresence, animate, motion, useInView} from 'motion/react';
import {BadgeIndianRupee, BookOpenCheck, CalendarDays, Check, IndianRupee, RotateCcw} from 'lucide-react';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Reveal, SectionHeading, spring} from '@/features/site/components/primitives';

export function FeatureBento() {
  return <section className="mh-section mh-bento-section" id="features" aria-labelledby="mh-bento-title">
    <div className="mh-bento-glow" aria-hidden="true"/>
    <div className="mh-wrap">
      <SectionHeading id="mh-bento-title" title="Built around a real school day.">
        The work that usually lives in registers, spreadsheets and WhatsApp groups, on one record your whole team trusts.
      </SectionHeading>
      <div className="mh-bento">
        <Tile className="mh-tile--fees" tone="mint" title="Fees that reconcile themselves" delay={0}
          body="Razorpay payments post straight to each student’s ledger, with receipts ready for parents.">
          <FeeLedger/>
        </Tile>
        <Tile className="mh-tile--attendance" title="Attendance in a few taps" delay={0.05}
          body="Tap a name to mark it. Absences go to the class teacher for a reason.">
          <AttendanceRoll/>
        </Tile>
        <Tile className="mh-tile--reports" title="From gradebook to report card" delay={0}
          body="Marks entered once become the report card. Publish to families when you are ready.">
          <ReportCard/>
        </Tile>
        <Tile className="mh-tile--campus" tone="indigo" title="Every campus, one login" delay={0.05}
          body="Switch campus or see the whole school. Permissions follow each person’s assignment.">
          <CampusSwitcher/>
        </Tile>
        <Tile className="mh-tile--approvals" title="Approvals with an owner" delay={0}
          body="Leave, purchases and refunds wait for the right person, not a group chat.">
          <Approvals/>
        </Tile>
        <Tile className="mh-tile--family" tone="sunset" title="Families stay in the loop" delay={0.05}
          body="Parents see homework, fee dues and meetings for their own child, and nothing else.">
          <FamilyStack/>
        </Tile>
      </div>
      <p className="mh-footnote">Product views use sample school data.</p>
    </div>
  </section>;
}

function Tile({title, body, children, className, tone, delay}: {
  title: string; body: string; children: ReactNode; className: string; tone?: 'mint' | 'indigo' | 'sunset'; delay: number;
}) {
  return <Reveal as="article" className={`mh-tile ${className}`} data-tone={tone} delay={delay} y={36}>
    <div className="mh-tile-copy"><h3>{title}</h3><p>{body}</p></div>
    <div className="mh-tile-visual">{children}</div>
  </Reveal>;
}

const payments = [
  {name: 'Aarav Mehta', grade: '8A', amount: 4200, ref: 'Term 2 · Inst. 2'},
  {name: 'Anaya Shah', grade: '8A', amount: 6800, ref: 'Term 2 · Inst. 2'},
  {name: 'Ishaan Verma', grade: '9B', amount: 8400, ref: 'Term 2'},
  {name: 'Sana Ali', grade: '7A', amount: 5600, ref: 'Transport · Q3'},
];
const rupees = new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 0});

function FeeLedger() {
  const ref = useRef<HTMLDivElement>(null);
  const total = useRef<HTMLElement>(null);
  const inView = useInView(ref, {once: true, amount: 0.4});
  useEffect(() => {
    if (!inView || !total.current) return;
    const node = total.current;
    const controls = animate(818000, 842000, {duration: 1.6, ease: [0.22, 1, 0.36, 1], onUpdate: value => { node.textContent = rupees.format(Math.round(value / 100) * 100); }});
    return () => controls.stop();
  }, [inView]);
  return <div className="mh-ledger mh-glass-panel" ref={ref}>
    <div className="mh-ledger-head">
      <span className="mh-ledger-label"><BadgeIndianRupee size={15} aria-hidden="true"/>Collected this month</span>
      <strong ref={total} className="mh-ledger-total">{rupees.format(842000)}</strong>
    </div>
    <ul>
      {payments.map((payment, index) => <motion.li key={payment.name} initial={{opacity: 0, x: -14}} animate={inView ? {opacity: 1, x: 0} : undefined}
        transition={{...spring, delay: 0.15 + index * 0.12}}>
        <span className="mh-avatar" aria-hidden="true">{payment.name.split(' ').map(part => part[0]).join('')}</span>
        <span className="mh-ledger-who"><strong>{payment.name}</strong><small>Grade {payment.grade} · {payment.ref}</small></span>
        <span className="mh-ledger-amount">{rupees.format(payment.amount)}</span>
        <motion.span className="mh-chip" data-tone="ok" initial={{scale: 0.6, opacity: 0}} animate={inView ? {scale: 1, opacity: 1} : undefined}
          transition={{...spring, delay: 0.45 + index * 0.12}}><Check size={12} strokeWidth={3} aria-hidden="true"/>Matched</motion.span>
      </motion.li>)}
    </ul>
  </div>;
}

const roll = ['Aarav Mehta', 'Anaya Shah', 'Ishaan Verma', 'Sana Ali', 'Kabir Rao', 'Meera Iyer'];

function AttendanceRoll() {
  const [absent, setAbsent] = useState<string[]>(['Sana Ali']);
  const present = roll.length - absent.length;
  return <div className="mh-roll mh-glass-panel">
    <div className="mh-roll-head"><strong>Grade 8A</strong><span aria-live="polite">{present} of {roll.length} present</span></div>
    <ul>
      {roll.map(name => {
        const away = absent.includes(name);
        return <li key={name}>
          <button type="button" className="mh-roll-item" aria-pressed={!away} data-away={away}
            onClick={() => setAbsent(list => away ? list.filter(item => item !== name) : [...list, name])}>
            <span className="mh-roll-mark" aria-hidden="true">
              <AnimatePresence initial={false} mode="wait">
                {away ? <motion.span key="a" initial={{scale: 0.4, opacity: 0}} animate={{scale: 1, opacity: 1}} exit={{scale: 0.4, opacity: 0}} transition={spring}>A</motion.span>
                  : <motion.span key="p" initial={{scale: 0.4, opacity: 0}} animate={{scale: 1, opacity: 1}} exit={{scale: 0.4, opacity: 0}} transition={spring}><Check size={13} strokeWidth={3}/></motion.span>}
              </AnimatePresence>
            </span>
            <span>{name}</span>
            <span className="mh-sr">{away ? ', marked absent' : ', marked present'}</span>
          </button>
        </li>;
      })}
    </ul>
  </div>;
}

const marks = [['Mathematics', 'A1', 94], ['Science', 'A2', 88], ['English', 'A1', 91], ['Social Science', 'B1', 79]] as const;

function ReportCard() {
  const [published, setPublished] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, {once: true, amount: 0.5});
  return <div className="mh-report mh-glass-panel" ref={ref}>
    <div className="mh-report-head"><span><BookOpenCheck size={15} aria-hidden="true"/>Aarav Mehta · Term 2</span><span className="mh-muted">Grade 8A</span></div>
    <ul>
      {marks.map(([subject, grade, score], index) => <li key={subject}>
        <span>{subject}</span>
        <span className="mh-report-bar" aria-hidden="true"><motion.span initial={{scaleX: 0}} animate={inView ? {scaleX: score / 100} : undefined} transition={{...spring, delay: 0.1 + index * 0.08}}/></span>
        <span className="mh-report-score">{score}</span>
        <strong>{grade}</strong>
      </li>)}
    </ul>
    <label className="mh-report-publish">
      <span>{published ? 'Published to families' : 'Publish to families'}</span>
      <input type="checkbox" role="switch" className="mh-switch" checked={published} onChange={event => setPublished(event.currentTarget.checked)}/>
    </label>
  </div>;
}

const campuses = [
  {name: 'All campuses', students: '2,486', attendance: '96.4%', delivery: '78%'},
  {name: 'Main campus', students: '1,248', attendance: '96.8%', delivery: '82%'},
  {name: 'Junior campus', students: '862', attendance: '97.2%', delivery: '79%'},
  {name: 'Senior campus', students: '376', attendance: '94.2%', delivery: '71%'},
];

function CampusSwitcher() {
  const [index, setIndex] = useState(0);
  const campus = campuses[index];
  return <div className="mh-campus">
    <div className="mh-menu mh-campus-menu" role="radiogroup" aria-label="Campus">
      <span className="mh-menu-title">Campus</span>
      {campuses.map((item, itemIndex) => <button type="button" role="radio" aria-checked={itemIndex === index} key={item.name}
        className="mh-menu-item" onClick={() => setIndex(itemIndex)}>
        <span className="mh-menu-check">{itemIndex === index && <Check size={13} strokeWidth={2.6} aria-hidden="true"/>}</span>{item.name}
      </button>)}
    </div>
    <dl className="mh-campus-stats mh-glass-panel" aria-live="polite">
      {([['Students', campus.students], ['Attendance today', campus.attendance], ['Syllabus delivered', campus.delivery]] as const).map(([label, value]) => <div key={label}>
        <dt>{label}</dt>
        <dd><AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={value + label} initial={{y: 14, opacity: 0}} animate={{y: 0, opacity: 1}} exit={{y: -14, opacity: 0}} transition={spring}>{value}</motion.span>
        </AnimatePresence></dd>
      </div>)}
    </dl>
  </div>;
}

const requests = [
  {id: 'leave', title: 'Casual leave · Ms. Kavya Nair', meta: 'Thu 20 Nov · cover arranged'},
  {id: 'library', title: 'Library procurement', meta: '₹18,000 · recommendation attached'},
];

function Approvals() {
  const [approved, setApproved] = useState<string[]>([]);
  const done = approved.length === requests.length;
  return <div className="mh-approvals mh-glass-panel">
    <AnimatePresence initial={false} mode="popLayout">
      {done ? <motion.div key="done" className="mh-approvals-done" initial={{opacity: 0, scale: 0.94}} animate={{opacity: 1, scale: 1}} exit={{opacity: 0}} transition={spring}>
        <span className="mh-done-mark" aria-hidden="true"><Check size={20} strokeWidth={3}/></span>
        <strong>All caught up</strong>
        <button type="button" className="mh-text-link" onClick={() => setApproved([])}><RotateCcw size={14} aria-hidden="true"/>Reset sample</button>
      </motion.div> : requests.map(request => {
        const isApproved = approved.includes(request.id);
        return <motion.div layout key={request.id} className="mh-request" exit={{opacity: 0, x: 30}} transition={spring}>
          <span><strong>{request.title}</strong><small>{request.meta}</small></span>
          <button type="button" className="mh-mini-btn" data-done={isApproved} disabled={isApproved}
            onClick={() => setApproved(list => [...list, request.id])}>
            {isApproved ? <><Check size={13} strokeWidth={3} aria-hidden="true"/>Approved</> : 'Approve'}
          </button>
        </motion.div>;
      })}
    </AnimatePresence>
  </div>;
}

const familyNotes = [
  {icon: BookOpenCheck, app: 'Homework', title: 'Algebra worksheet', body: 'Due today · Mathematics'},
  {icon: IndianRupee, app: 'Fees', title: '₹4,200 instalment', body: 'Due 25 November · pay online'},
  {icon: CalendarDays, app: 'PTM', title: 'Parent meeting confirmed', body: 'Friday 14:30 · Mathematics'},
];

function FamilyStack() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, {once: true, amount: 0.5});
  return <div className="mh-family" ref={ref}>
    {familyNotes.map(({icon: Icon, app, title, body}, index) => <motion.div key={app} className="mh-family-note"
      initial={{opacity: 0, y: 30, scale: 0.94}} animate={inView ? {opacity: 1, y: 0, scale: 1} : undefined}
      transition={{...spring, delay: 0.1 + index * 0.14}}>
      <span className="mh-family-icon" aria-hidden="true"><Icon size={16} strokeWidth={2.2}/></span>
      <span className="mh-family-body"><span className="mh-notice-meta"><strong>{app}</strong><span>{index === 0 ? 'now' : `${index * 2}h ago`}</span></span>
        <strong>{title}</strong><span>{body}</span></span>
    </motion.div>)}
  </div>;
}
