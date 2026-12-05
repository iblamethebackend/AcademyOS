import {signupsPaused} from '@/features/account/lib/signup-availability';

/** Public product scope. Keep available workspace features separate from the roadmap. */
export type LandingFeatureStatus='available'|'planned'|'prototype';

export type LandingFeature={
 id:string;
 name:string;
 description:string;
 status:LandingFeatureStatus;
};

export type LandingFeatureGroup={
 id:string;
 name:string;
 label:string;
 description:string;
 icon:string;
 features:LandingFeature[];
};

export const featureStatusLabels:Record<LandingFeatureStatus,string>={
 available:'Available now',
 planned:'Planned',
 prototype:'UI prototype',
};

export const featureGroups:LandingFeatureGroup[]=[
 {
  id:'school',name:'Your school, organised',label:'Your school',icon:'school',
  description:'A clear foundation for your school, its campuses and its people.',
  features:[
   {id:'onboarding',name:'School onboarding & sign-in',description:'School owner registration, email verification, workspace sign-in and password recovery.',status:'available'},
   {id:'campuses',name:'School profile & campuses',description:'School identity, contact details, achievements and campus profiles, with photos, in-charge assignments and people mapping.',status:'available'},
   {id:'appearance',name:'Brand & preferences',description:'School colours, initials, date and number formats, document prefixes and portal preferences.',status:'available'},
   {id:'setup',name:'Guided setup & workspace overview',description:'A foundation checklist, setup progress and school records, alongside owner-managed staff tasks and recorded submissions.',status:'available'},
   {id:'access',name:'Access, approvals & school lifecycle',description:'Planned extensions include approval workflows, custom domains and managed retention.',status:'planned'},
  ],
 },
 {
  id:'students',name:'Every learner, every chapter',label:'Students',icon:'cap',
  description:'Room for every student, from their first enquiry to their next chapter.',
  features:[
   {id:'directories',name:'Student & team directories',description:'Basic student records, staff profiles and school departments, with search, reviewed imports and campus assignments.',status:'available'},
   {id:'admissions',name:'Admissions & enquiries',description:'Enquiries, application forms, follow-ups, assessments, offers, waitlists and enrolment.',status:'planned'},
   {id:'student-lifecycle',name:'Student information & lifecycle',description:'Family relationships, documents, enrolment history, grade progression and alumni records.',status:'planned'},
   {id:'attendance',name:'Attendance & leave',description:'Class registers, leave requests, corrections, absence alerts and attendance trends.',status:'planned'},
  ],
 },
 {
  id:'learning',name:'Learning with a clear plan',label:'Learning',icon:'book',
  description:'Set the year in motion, then build towards connected learning.',
  features:[
   {id:'academic-foundations',name:'Academic foundations',description:'School year dates, grades, subjects, teaching days and holidays.',status:'available'},
   {id:'curriculum',name:'Curriculum & academic planning',description:'Terms, class groups, teacher allocations, board profiles and published calendars.',status:'planned'},
   {id:'timetables',name:'Timetables & substitutions',description:'Class schedules, room and teacher conflict checks, cover assignments and timetable sharing.',status:'planned'},
   {id:'learning-workflows',name:'Teaching, homework & learning',description:'Lesson plans, assignments, student submissions, feedback, learning resources and quizzes.',status:'planned'},
   {id:'examinations',name:'Examinations & report cards',description:'Assessment rules, exam schedules, marks entry, moderation and published report cards.',status:'planned'},
  ],
 },
 {
  id:'operations',name:'The business of a school',label:'Operations',icon:'coins',
  description:'A considered roadmap for school finances and administration.',
  features:[
   {id:'fees',name:'Fees & concessions',description:'Fee plans, instalments, concessions, invoices, dues, receipts and refunds.',status:'planned'},
   {id:'payments',name:'Payments & reconciliation',description:'Online checkout, payment verification, settlements and payment dispute tracking.',status:'planned'},
   {id:'accounts',name:'Accounts & financial controls',description:'Cash controls, expenses, budgets, bank reconciliation and accounting exports.',status:'planned'},
   {id:'payroll',name:'Staff, leave & payroll',description:'Staff records, leave approvals, attendance, pay structures, payroll runs and payslips.',status:'planned'},
  ],
 },
 {
  id:'campus-life',name:'Life beyond the classroom',label:'Campus life',icon:'building',
  description:'The everyday services that help a school community thrive.',
  features:[
   {id:'transport',name:'Transport & pickup',description:'Fleet records, routes, trips, location updates, pickup changes and incident reporting.',status:'planned'},
   {id:'library',name:'Library & circulation',description:'Book catalogues, loans, reservations, fines and stock reviews.',status:'planned'},
   {id:'inventory',name:'Inventory, purchasing & assets',description:'Supplies, purchase orders, receiving, stock movements and asset audits.',status:'planned'},
   {id:'wellbeing',name:'Health, wellbeing & safeguarding',description:'Medical profiles, clinic visits, care permissions and restricted incident records.',status:'planned'},
   {id:'front-office',name:'Front office, events & helpdesk',description:'Visitor check-in, authorised pickup, events, facilities and support requests.',status:'planned'},
   {id:'enrichment',name:'Hostel, meals & enrichment',description:'Residential records, hostel attendance, dining services, clubs and activities.',status:'planned'},
  ],
 },
 {
  id:'community',name:'A connected community',label:'Community',icon:'chat',
  description:'A shared direction for families, teams and school leaders.',
  features:[
   {id:'communication',name:'Communication & engagement',description:'Notices, notification preferences, conversations, meetings and feedback.',status:'planned'},
   {id:'portals',name:'Parent & student portals',description:'Personal school updates, learning, fees, requests and access linked to each family.',status:'planned'},
   {id:'mobile',name:'Mobile app for your school',description:'An interface prototype for parent, student, teacher and department experiences. A released mobile app is still planned.',status:'prototype'},
   {id:'reporting',name:'Analytics & reporting',description:'Operational dashboards, report libraries, drilldowns and scoped exports.',status:'planned'},
   {id:'integrations',name:'Migration, integrations & automation',description:'Reviewed data migration, APIs, connectors and automated school workflows.',status:'planned'},
  ],
 },
];

export const landingFeatures=featureGroups.flatMap(group=>group.features.map(feature=>({
 ...feature,groupId:group.id,groupLabel:group.label,
})));

export const landingFaqs=[
 {question:'What can my school use today?',answer:'The school owner workspace includes school profiles, campuses, academic foundations, student and staff directories, departments, branding, a setup checklist, and owner-managed staff activity records. The feature explorer clearly marks what is available and what is planned.'},
 {question:'How do I register my school?',answer:signupsPaused?'School signups are temporarily paused. Select Register your school for the latest information on pre-registration.':'Choose Register your school, create your school owner account, verify your email and add your school details. Your workspace then guides you through the next setup steps.'},
 {question:'Can parents, students and teachers sign in?',answer:'Invited teachers can verify their email, choose a password and enter the teacher workspace. Other invited staff open their staff dashboard. Parent and student web portals are planned, and the mobile app is a prototype.'},
 {question:'Can I manage more than one campus?',answer:'Yes. Each campus can have its own address, photo, in-charge and selected staff and students. A person can belong to more than one campus, and each location keeps its own assignments.'},
 {question:'When will the planned modules be available?',answer:'AcademyOS is being built module by module. The roadmap separates the available school foundations, planned operational modules and mobile prototype. Release dates have not been announced.'},
];
