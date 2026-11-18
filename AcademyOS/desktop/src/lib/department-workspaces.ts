export type DepartmentField={key:string;label:string;type?:'text'|'date'|'number'|'money';required?:boolean};
export type DepartmentModule={id:string;label:string;singular:string;description:string;statuses:string[];fields:DepartmentField[]};
export type DepartmentTemplate={id:string;name:string;icon:string;tone:string;headline:string;description:string;modules:DepartmentModule[]};
export type DepartmentRecord={id:string;departmentId:string;moduleId:string;title:string;status:string;ownerId:string;dueDate:string;notes:string;values:Record<string,string>;createdAt:string};
const field=(key:string,label:string,type:DepartmentField['type']='text',required=false):DepartmentField=>({key,label,type,required});
const module=(id:string,label:string,singular:string,description:string,statuses:string[],fields:DepartmentField[]=[]):DepartmentModule=>({id,label,singular,description,statuses,fields});
const workflow=['Planned','In progress','Completed'];
const template=(id:string,name:string,icon:string,tone:string,headline:string,description:string,modules:DepartmentModule[]):DepartmentTemplate=>({id,name,icon,tone,headline,description,modules});
export const departmentTemplates:DepartmentTemplate[]=[
 template('mathematics','Mathematics','book','blue','Build understanding, one concept at a time.','Coordinate numeracy, curriculum coverage and targeted practice.',[
  module('units','Curriculum map','teaching unit','Track concepts, learning objectives and coverage by grade.',workflow,[field('grade','Grade', 'text',true),field('objective','Learning objective'),field('periods','Planned periods','number')]),
  module('practice','Practice & enrichment','practice plan','Plan problem-solving clinics, numeracy support and Olympiad preparation.',workflow,[field('grade','Grade'),field('focus','Concept focus'),field('format','Clinic / competition / enrichment')]),
  module('reviews','Assessment reviews','review','Review common misconceptions and agree the next teaching intervention.',['To review','Action planned','Closed'],[field('assessment','Assessment'),field('misconception','Common misconception'),field('intervention','Teaching response')])]),
 template('science','Science','flask','blue','Make room for discovery.','Coordinate practical learning, lab readiness and scientific enquiry.',[
  module('practicals','Practical planner','practical','Prepare experiments, apparatus and safety instructions.',workflow,[field('grade','Grade'),field('apparatus','Apparatus required'),field('safety','Safety precautions','text',true)]),
  module('lab','Lab readiness','lab check','Track equipment inspections and replenishment.',['To inspect','Action required','Ready'],[field('lab','Laboratory'),field('equipment','Equipment'),field('quantity','Quantity','number')]),
  module('projects','Science projects','project','Plan investigations and science-fair milestones.',workflow,[field('question','Research question'),field('grade','Grade'),field('showcase','Showcase date','date')])]),
 template('languages','Languages','book','lilac','Every voice deserves to grow.','Organise literacy, language teaching and speaking practice.',[
  module('reading','Reading programmes','reading plan','Build reading lists and literacy milestones.',workflow,[field('language','Language'),field('grade','Grade'),field('texts','Reading selection')]),
  module('speaking','Speaking & listening','session','Plan debates, presentations and language activities.',workflow,[field('language','Language'),field('format','Activity format'),field('rubric','Success criteria')]),
  module('writing','Writing moderation','moderation','Coordinate writing rubrics and feedback standards.',['Draft','Reviewing','Agreed'],[field('language','Language'),field('genre','Writing genre'),field('rubric','Rubric reference')])]),
 template('performing-arts','Performing Arts','spark','lilac','A stage for every kind of talent.','Bring rehearsals, productions and performance resources together.',[
  module('productions','Productions','production','Plan concerts, plays, dance and school showcases.',['Concept','Rehearsing','Performance ready','Completed'],[field('discipline','Music / drama / dance'),field('venue','Venue'),field('performance','Performance date','date')]),
  module('rehearsals','Rehearsal schedule','rehearsal','Coordinate rehearsal spaces and session goals.',workflow,[field('production','Production'),field('venue','Room / stage'),field('time','Time slot')]),
  module('resources','Costumes & equipment','resource request','Prepare props, costumes, instruments and technical requirements.',['Requested','Sourcing','Ready','Returned'],[field('category','Resource category'),field('quantity','Quantity','number'),field('production','Production')])]),
 template('sports','Sports & Physical Education','cap','sand','Healthy habits. Stronger teams.','Coordinate fixtures, training and sports equipment.',[
  module('fixtures','Fixtures & events','fixture','Prepare school matches and inter-school events.',['Proposed','Confirmed','Completed','Cancelled'],[field('sport','Sport'),field('opponent','Opponent / event'),field('venue','Venue')]),
  module('training','Training plans','training plan','Build age-appropriate skills and fitness sessions.',workflow,[field('sport','Sport'),field('group','Grade / squad'),field('goal','Training goal')]),
  module('equipment','Equipment checks','equipment check','Inspect playing equipment and flag replacements.',['To check','Repair required','Ready'],[field('item','Equipment'),field('quantity','Quantity','number'),field('location','Storage location')])]),
 template('counselling','Counselling','people','lilac','A thoughtful approach to wellbeing.','Coordinate wellbeing programmes and referral procedures without recording private case notes here.',[
  module('programmes','Wellbeing programmes','programme','Plan school-wide wellbeing workshops and campaigns.',workflow,[field('audience','Audience'),field('focus','Wellbeing topic'),field('facilitator','Facilitator')]),
  module('capacity','Counsellor availability','availability plan','Plan service availability using aggregate capacity.',['Draft','Confirmed','Completed'],[field('location','Campus'),field('slots','Available sessions','number'),field('period','Week / term')]),
  module('protocols','Referral procedures','procedure review','Review escalation routes and referral guidance.',['Draft','In review','Approved'],[field('policy','Policy reference'),field('review','Review date','date')])]),
 template('learning-support','Learning Support','shield','lilac','Make learning more accessible.','Coordinate inclusive teaching resources and staff preparation.',[
  module('resources','Accessible resources','resource plan','Prepare accessible materials without private student plans.',workflow,[field('format','Accessible format'),field('subject','Subject'),field('grade','Grade')]),
  module('training','Staff enablement','workshop','Plan inclusive-teaching workshops and guidance.',workflow,[field('topic','Teaching strategy'),field('audience','Staff audience')]),
  module('access','Accessibility reviews','review','Review environments and learning materials.',['To review','Action required','Resolved'],[field('area','Environment / resource'),field('barrier','Access barrier'),field('adjustment','Proposed adjustment')])]),
 template('administration','Administration','building','sage','Keep the everyday running smoothly.','Coordinate campus services, maintenance and operational procedures.',[
  module('requests','Service requests','service request','Track internal operational requests.',['New','Assigned','Resolved'],[field('campus','Campus'),field('category','Service category')]),
  module('maintenance','Maintenance planner','maintenance job','Plan preventative maintenance and repairs.',workflow,[field('asset','Asset / area'),field('contractor','Contractor'),field('inspection','Inspection date','date')]),
  module('procedures','Operating procedures','procedure','Maintain procedure reviews and responsibilities.',['Draft','In review','Published'],[field('reference','Procedure reference'),field('review','Next review','date')])]),
 template('leadership','School leader','school','sage','Turn school priorities into progress.','Coordinate strategic priorities, decisions and leadership reviews.',[
  module('priorities','School priorities','priority','Track strategic initiatives and success measures.',workflow,[field('outcome','Expected outcome'),field('measure','Success measure')]),
  module('decisions','Decision register','decision','Record leadership decisions and follow-up actions.',['Proposed','Under review','Decided'],[field('meeting','Meeting reference'),field('decision','Decision / rationale')]),
  module('reviews','School reviews','review','Plan policy, compliance and operational review cycles.',workflow,[field('area','Review area'),field('evidence','Evidence reference')])]),
 template('teaching','Teacher','cap','blue','Give every lesson a clear direction.','Coordinate teaching preparation and classroom practice.',[
  module('planning','Teaching plans','teaching plan','Coordinate learning objectives and preparation.',workflow,[field('subject','Subject'),field('grade','Grade'),field('objective','Learning objective')]),
  module('observation','Peer observations','observation','Plan classroom observations and agreed feedback.',['Scheduled','Observed','Feedback complete'],[field('focus','Observation focus'),field('class','Class')]),
  module('resources','Shared resources','resource','Catalogue teaching materials and review quality.',['Draft','In review','Ready'],[field('subject','Subject'),field('reference','Resource reference')])]),
 template('admissions','Admissions','addperson','blue','A welcoming start for every family.','Coordinate application intake, open days and enrolment readiness.',[
  module('intake','Intake planning','intake plan','Plan seat availability and application windows.',workflow,[field('grade','Grade'),field('capacity','Available seats','number'),field('opens','Applications open','date')]),
  module('visits','Open days & visits','visit plan','Organise family information events and campus tours.',['Proposed','Scheduled','Completed'],[field('campus','Campus'),field('time','Time slot'),field('capacity','Places','number')]),
  module('readiness','Application readiness','checklist','Prepare document requirements and review steps.',['Draft','Reviewing','Ready'],[field('intake','Intake / grade'),field('documents','Required documents')])]),
 template('student-office','Student office','people','sage','Keep student services connected.','Coordinate records, certificates and family service requests.',[
  module('records','Record audits','audit','Plan enrolment and record completeness reviews.',workflow,[field('grade','Grade'),field('scope','Audit scope')]),
  module('certificates','Certificate requests','certificate request','Track requests using school-approved references.',['Requested','Preparing','Issued'],[field('reference','Request reference'),field('type','Certificate type')]),
  module('services','Family services','service request','Coordinate routine school-office requests.',['New','In progress','Resolved'],[field('reference','Request reference'),field('category','Service category')])]),
 template('academics','Academics','book','blue','A connected academic year.','Coordinate curriculum, timetable preparation and term reviews.',[
  module('curriculum','Curriculum coordination','curriculum plan','Align teaching scope across grades.',workflow,[field('subject','Subject'),field('grade','Grade'),field('term','Term')]),
  module('timetable','Timetable requests','timetable request','Coordinate teaching-period and room requirements.',['Requested','Reviewing','Resolved'],[field('subject','Subject'),field('grade','Grade'),field('periods','Periods required','number')]),
  module('reviews','Term reviews','term review','Organise academic review milestones.',workflow,[field('term','Term'),field('focus','Review focus')])]),
 template('examinations','Examinations','file','blue','Assess with clarity and care.','Prepare assessment cycles, moderation and report release checklists.',[
  module('cycles','Exam cycles','exam cycle','Coordinate examination windows and requirements.',['Draft','Preparing','Ready','Completed'],[field('term','Term'),field('grades','Grades'),field('start','First exam','date')]),
  module('moderation','Paper moderation','moderation review','Track question-paper review without storing paper content.',['Pending','In review','Approved'],[field('subject','Subject'),field('grade','Grade'),field('reference','Paper reference')]),
  module('reports','Report readiness','release checklist','Review report generation and publication readiness.',['Preparing','Checking','Ready'],[field('term','Term'),field('grade','Grade'),field('release','Planned release','date')])]),
 template('finance','Finance','coins','sand','Clear plans. Accountable spending.','Manage budget proposals, purchase reviews and reconciliation checklists.',[
  module('budgets','Budget proposals','budget proposal','Plan expenditure and track review decisions.',['Draft','Submitted','Approved','Declined'],[field('category','Budget category','text',true),field('amount','Requested amount','money',true),field('period','Financial period')]),
  module('purchases','Purchase reviews','purchase review','Review supplier quotes and planned purchasing.',['Requested','Reviewing','Approved','Declined'],[field('supplier','Supplier'),field('amount','Quoted amount','money',true),field('reference','Quote reference')]),
  module('reconciliation','Reconciliation checklist','reconciliation check','Coordinate bank and collection reconciliation work.',['To reconcile','Investigating','Reconciled'],[field('period','Statement period'),field('account','Account reference'),field('reference','Statement reference')])]),
 template('hr','HR','people','lilac','Support the people behind your school.','Coordinate recruitment, onboarding and payroll preparation.',[
  module('hiring','Recruitment plans','vacancy','Track hiring needs without private candidate records.',['Requested','Recruiting','Filled','Closed'],[field('role','Role'),field('positions','Positions','number'),field('start','Target start','date')]),
  module('onboarding','Staff onboarding','onboarding checklist','Coordinate induction milestones and readiness.',workflow,[field('role','Role'),field('cohort','Joining cohort'),field('induction','Induction date','date')]),
  module('payroll','Payroll readiness','payroll checklist','Track payroll preparation, not salaries or bank details.',['Preparing','Checking','Ready'],[field('period','Payroll period'),field('check','Review item')])]),
 template('communications','Communications','chat','lilac','The right message, at the right moment.','Plan notices, campaigns and editorial reviews.',[
  module('notices','Notice planner','notice draft','Prepare school communications for review.',['Draft','In review','Approved','Published'],[field('audience','Audience'),field('channel','Channel'),field('publish','Planned publication','date')]),
  module('campaigns','Campaign calendar','campaign','Coordinate school campaigns and outreach.',workflow,[field('audience','Audience'),field('goal','Campaign goal')]),
  module('reviews','Editorial reviews','editorial review','Coordinate language, accessibility and approval checks.',['To review','Changes requested','Approved'],[field('reference','Content reference'),field('check','Review focus')])]),
 template('transport','Transport','building','sand','A better journey to school.','Coordinate route planning, vehicle inspections and service issues.',[
  module('routes','Route planning','route plan','Plan route coverage and capacity.',['Proposed','Reviewing','Ready'],[field('route','Route code'),field('area','Service area'),field('capacity','Seats','number')]),
  module('vehicles','Vehicle readiness','inspection','Track vehicle safety checks and maintenance.',['Due','Action required','Cleared'],[field('vehicle','Vehicle reference'),field('check','Inspection type'),field('expiry','Validity ends','date')]),
  module('issues','Journey issues','service issue','Track school-transport service follow-ups.',['Reported','Investigating','Resolved'],[field('route','Route code'),field('category','Issue category')])]),
 template('library','Library','book','sand','More room for discovery.','Plan acquisitions, reading activities and circulation follow-ups.',[
  module('acquisitions','Acquisition requests','acquisition request','Collect book and resource suggestions.',['Suggested','Reviewing','Ordered','Received'],[field('author','Author / publisher'),field('isbn','ISBN / reference'),field('copies','Copies','number')]),
  module('reading','Reading events','reading event','Plan author visits, reading clubs and library sessions.',workflow,[field('audience','Audience'),field('theme','Reading theme')]),
  module('circulation','Circulation follow-ups','follow-up','Track cataloguing, returns and stock-check actions.',['Open','In progress','Resolved'],[field('reference','Catalogue / issue reference'),field('action','Required action')])]),
 template('inventory','Inventory','grid','sand','Know what your school needs.','Coordinate stock checks, replenishment and asset servicing.',[
  module('stock','Stock checks','stock check','Track counted stock and discrepancies.',['To count','Discrepancy','Verified'],[field('item','Item'),field('location','Location'),field('quantity','Counted quantity','number')]),
  module('replenishment','Replenishment','stock request','Prepare supply requests and receiving checks.',['Requested','Ordered','Received'],[field('item','Item'),field('quantity','Quantity','number'),field('supplier','Supplier')]),
  module('assets','Asset servicing','service job','Plan maintenance for school assets.',workflow,[field('asset','Asset tag'),field('location','Location'),field('service','Service required')])]),
 template('health','Health & wellbeing','shield','sage','Care begins with preparation.','Plan health-service readiness without storing medical or safeguarding case details.',[
  module('readiness','Clinic readiness','clinic check','Review clinic equipment and supplies.',['To check','Action required','Ready'],[field('campus','Campus'),field('item','Equipment / supply'),field('expiry','Expiry date','date')]),
  module('programmes','Health programmes','programme','Plan health education and school awareness activities.',workflow,[field('topic','Health topic'),field('audience','Audience')]),
  module('protocols','Care protocols','protocol review','Review school emergency and care procedures.',['Draft','Reviewing','Approved'],[field('reference','Protocol reference'),field('review','Review date','date')])]),
 template('front-office','Front office','school','sage','A welcoming, well-organised front desk.','Coordinate appointments, visitor processes and office requests.',[
  module('appointments','Appointments','appointment','Plan school-office meetings.',['Requested','Confirmed','Completed','Cancelled'],[field('purpose','Meeting purpose'),field('time','Time slot'),field('location','Location')]),
  module('visitors','Visitor readiness','visitor procedure','Prepare visitor instructions and access arrangements.',workflow,[field('event','Visit / event reference'),field('host','Host team')]),
  module('requests','Office requests','office request','Track day-to-day front-office service requests.',['New','In progress','Resolved'],[field('category','Request category'),field('reference','Request reference')])]),
 template('hostel','Hostel & meals','building','sand','Everyday comfort, thoughtfully organised.','Coordinate residential readiness, menus and dining operations.',[
  module('residential','Residential readiness','residential check','Inspect residential spaces and service readiness.',['To inspect','Action required','Ready'],[field('block','Block / house'),field('area','Area / room')]),
  module('menus','Meal planning','menu plan','Plan dining menus and capacity.',workflow,[field('meal','Meal / service'),field('menu','Menu summary'),field('servings','Planned servings','number')]),
  module('hygiene','Dining checks','hygiene check','Track kitchen inspections and food-service follow-ups.',['Due','Action required','Cleared'],[field('area','Kitchen / dining area'),field('check','Inspection item')])]),
 template('it','School IT','settings','blue','Keep your school connected.','Coordinate support, device readiness and system changes.',[
  module('support','Support tickets','support ticket','Track technical issues and service restoration.',['New','Investigating','Resolved'],[field('system','Affected system'),field('impact','Impact / priority')]),
  module('devices','Device readiness','device check','Plan device setup, patching and inspections.',['To check','Updating','Ready'],[field('asset','Device / asset tag'),field('location','Location'),field('check','Required check')]),
  module('changes','System changes','change request','Review proposed IT changes and rollout plans.',['Proposed','Reviewing','Scheduled','Completed'],[field('system','System'),field('rollback','Rollback plan'),field('window','Maintenance window')])]),
 template('custom','Custom department','grid','sage','A workspace shaped around your team.','Coordinate the projects, requests and resources your department needs.',[
  module('projects','Projects','project','Plan department goals and track progress.',workflow,[field('outcome','Expected outcome')]),
  module('requests','Requests','request','Coordinate requests from across your school.',['New','In progress','Resolved'],[field('category','Category')]),
  module('resources','Resources','resource plan','Track resources and preparation.',workflow,[field('resource','Resource'),field('quantity','Quantity','number')])]),
];
export function departmentTemplate(department:{name:string;templateId?:string}){return departmentTemplates.find(t=>t.id===department.templateId)||departmentTemplates.find(t=>t.name.toLowerCase()===department.name.trim().toLowerCase())||departmentTemplates[departmentTemplates.length-1]}
export function departmentHref(id:string){return '/workspace/departments/'+encodeURIComponent(id)}
export function terminalStatus(status:string){return ['Completed','Closed','Resolved','Ready','Approved','Declined','Cancelled','Returned','Agreed','Published','Filled','Reconciled','Received','Verified','Cleared','Issued','Feedback complete','Performance ready'].includes(status)}
