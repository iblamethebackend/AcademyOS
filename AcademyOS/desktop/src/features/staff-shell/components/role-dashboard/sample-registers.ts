import {admissionDocumentKeys,admissionStages} from '@/features/admissions/lib/admissions';
import {addDays} from '@/features/teacher/lib/model';
import type {SampleAcademicSource} from '@/shared/hooks/use-academic-resource';
import {sampleCampuses as campuses,sampleClasses,sampleDate as today,sampleNotice,samplePeriods,sampleStaff,sampleStudents,sampleZone as timezone} from './sample-school';

type Fields = Record<string, unknown>;
type Row = Fields & {id:string};
const stamp = today+'T04:00:00Z';
const yes = {ok:true};
const campusName = (id:unknown) => campuses.find(campus=>campus.id===id)?.name;
const value = (fields:Fields,key:string) => String(fields[key]??'');

function saveRow(rows:Row[], fields:Fields, extra:Fields={}) {
  const id = value(fields,'id');
  if (!id) throw new Error('This sample record has no reference.');
  const index = rows.findIndex(row=>row.id===id);
  const revision = index<0 ? 1 : Number(rows[index].revision??0)+1;
  const saved = {...rows[index],...fields,...extra,id,revision};
  if (index<0) rows.unshift(saved);
  else rows[index] = saved;
  return saved;
}

function page(records:Row[],params:URLSearchParams) {
  const campus = params.get('campus');
  const query = (params.get('q')??'').toLowerCase().trim();
  return {
    today,campuses,hasMore:false,
    records:records.filter(row=>(!campus || !row.campusId || row.campusId===campus)
      && (!query || Object.values(row).some(field=>typeof field==='string'&&field.toLowerCase().includes(query)))),
  };
}

const initialRegisters:Record<string,Row[]> = {
  visits:[
    {id:'visit-1',campusId:'c1',passNumber:101,name:'Priya Sen',host:'Maya Rao',reason:'Scheduled parent meeting',checkedInAt:stamp,checkedOutAt:null},
    {id:'visit-2',campusId:'c1',passNumber:102,name:'Arun Thomas',host:'Front Office',reason:'Delivery',checkedInAt:stamp,checkedOutAt:today+'T04:30:00Z'},
    {id:'visit-3',campusId:'c2',passNumber:103,name:'Leela Nair',host:'Arts department',reason:'Rehearsal planning',checkedInAt:stamp,checkedOutAt:null},
  ],
  approvals:[
    {id:'approval-1',workflow:'certificate',title:'Bonafide certificate',subject:'Aarav Mehta · Grade 6 A',note:'Address verification for a school activity.',campus:'Main campus',at:stamp,revision:1},
    {id:'approval-2',workflow:'report',title:'Term 2 report cards',subject:'Grade 7 B',note:'Ready for final review.',campus:'Main campus',at:stamp,overdue:true,revision:1},
  ],
  exams:[
    {id:'exam-1',revision:1,status:'draft',campusId:'c1',campusName:'Main campus',classId:'6a',className:'Grade 6 A',title:'Mathematics term assessment',subject:'Mathematics',date:addDays(today,2),startsAt:'09:00',endsAt:'10:30',room:'Room 201'},
    {id:'exam-2',revision:1,status:'published',campusId:'c2',campusName:'North campus',classId:'8a',className:'Grade 8 A',title:'Science practical',subject:'Science',date:addDays(today,4),startsAt:'10:00',endsAt:'11:30',room:'Science lab'},
  ],
  books:[
    {id:'book-1',title:'The Wild Robot',author:'Peter Brown',isbn:null,revision:1,copies:2,onLoan:1},
    {id:'book-2',title:'A Little Princess',author:'Frances Hodgson Burnett',isbn:null,revision:1,copies:1,onLoan:0},
  ],
  copies:[
    {id:'copy-1',bookId:'book-1',code:'GF-1048',dueOn:today},
    {id:'copy-2',bookId:'book-1',code:'GF-1049',dueOn:null},
    {id:'copy-3',bookId:'book-2',code:'GF-1050',dueOn:null},
  ],
  loans:[
    {id:'loan-1',copyId:'copy-1',title:'The Wild Robot',code:'GF-1048',studentName:'Aarav Mehta',admissionNumber:'GF-001',issuedOn:addDays(today,-14),dueOn:today,returnedOn:null,overdue:false},
  ],
  teams:[
    {id:'team-1',campusId:'c1',name:'Under-14 Football',sport:'Football',revision:1,size:1},
    {id:'team-2',campusId:'c2',name:'North campus Badminton',sport:'Badminton',revision:1,size:0},
  ],
  fixtures:[
    {id:'fixture-1',campusId:'c1',teamId:'team-1',teamName:'Under-14 Football',sport:'Football',opponent:'Northview School',venue:'Main field',date:today,startsAt:'14:00',endsAt:'15:00',status:'scheduled',result:null,revision:1},
    {id:'fixture-2',campusId:'c2',teamId:'team-2',teamName:'North campus Badminton',sport:'Badminton',opponent:'Lakeside School',venue:'Indoor court',date:addDays(today,-2),startsAt:'11:00',endsAt:'12:00',status:'completed',result:'Won 3–1',revision:1},
  ],
  rosters:[{id:'s1',name:'Aarav Mehta',teamId:'team-1'}],
  venues:[{id:'field-1',campusId:'c1',name:'Main field',kind:'ground'},{id:'hall-1',campusId:'c2',name:'Indoor court',kind:'court'}],
  facilities:[
    {id:'work-1',campusId:'c1',title:'Projector flickers',location:'Room 201',description:'The display cuts out after the first period.',priority:'urgent',status:'reported',date:today,revision:1,assignedTo:null,assignee:null,reporter:'Maya Rao',resolution:null,hasPhoto:false,history:[]},
    {id:'work-2',campusId:'c2',title:'Library door closer',location:'North library',description:'The door does not latch.',priority:'normal',status:'assigned',date:today,revision:1,assignedTo:'tech2',assignee:'Vikram Das',reporter:'Fatima Khan',resolution:null,hasPhoto:false,history:[]},
  ],
  vehicles:[
    {id:'bus-1',campusId:'c1',registration:'GF-BUS-12',type:'bus',capacity:32,gpsReference:'GPS-012',active:true,revision:1,fitnessUntil:addDays(today,28),insuranceUntil:addDays(today,60),pollutionUntil:null,permitUntil:null},
    {id:'bus-2',campusId:'c2',registration:'GF-BUS-15',type:'minibus',capacity:18,gpsReference:'GPS-015',active:true,revision:1,fitnessUntil:null,insuranceUntil:null,pollutionUntil:null,permitUntil:null},
  ],
  drivers:[{id:'driver-1',campusId:'c1',name:'Arjun Nair',phone:'',licence:'DEMO-LIC-001',licenceUntil:addDays(today,20),verificationOn:today,active:true,revision:1}],
  routes:[
    {id:'route-1',campusId:'c1',code:'M-02',name:'North loop',vehicleId:'bus-1',driverId:'driver-1',vehicleLabel:'GF-BUS-12',driverLabel:'Arjun Nair',active:true,revision:1,
      stops:[{id:'stop-1',name:'Lake Road',landmark:'Community hall',pickup:'07:40',dropoff:'15:20'},{id:'stop-2',name:'Meadow Park',landmark:'East gate',pickup:'07:55',dropoff:'15:05'}]},
  ],
  rehearsalRooms:[{id:'music',name:'Music studio',campusId:'c1'},{id:'auditorium',name:'Auditorium',campusId:'c2'}],
  ensembles:[{id:'choir',campusId:'c1',name:'Junior choir',kind:'Choir',active:true,revision:1,size:12}],
  rehearsals:[
    {id:'rehearsal-1',roomId:'music',title:'Winter concert rehearsal',group:'Junior choir',date:today,startsAt:'14:00',endsAt:'14:45',revision:1,cancelled:false,ensembleId:null},
    {id:'rehearsal-2',roomId:'auditorium',title:'Stage blocking',group:'Drama club',date:addDays(today,1),startsAt:'13:15',endsAt:'14:00',revision:1,cancelled:false,ensembleId:null},
  ],
  tickets:[
    {id:'ticket-1',campusId:'c1',revision:1,title:'Classroom display loses signal',description:'The Room 201 screen disconnects after startup.',priority:'urgent',status:'open',assigneeId:null,assigneeName:null,resolution:null},
    {id:'ticket-2',campusId:'c2',revision:1,title:'Lab headset replacement',description:'Two headsets in the computer lab need replacement.',priority:'normal',status:'in_progress',assigneeId:'tech2',assigneeName:'Vikram Das',resolution:null},
  ],
  devices:[
    {id:'device-1',campusId:'c1',revision:1,assetTag:'GF-IT-012',name:'Classroom display',deviceType:'Display',serialNumber:'DEMO-012',location:'Room 201',warrantyUntil:addDays(today,55),status:'needs_repair'},
    {id:'device-2',campusId:'c2',revision:1,assetTag:'GF-IT-018',name:'Lab desktop',deviceType:'Desktop',serialNumber:'DEMO-018',location:'Computer lab',warrantyUntil:null,status:'in_service'},
  ],
  medical:[
    {id:'medical-1',campusId:'c1',studentName:'Aarav Mehta',visitedAt:stamp,reason:'Headache after assembly',careGiven:'Rest and water',sentHome:false,callback:'pending',contactedAt:null},
    {id:'medical-2',campusId:'c2',studentName:'Diya Rao',visitedAt:stamp,reason:'Scraped knee',careGiven:'Cleaned and dressed the scrape',sentHome:false,callback:'not_needed',contactedAt:null},
  ],
  sessions:[
    {id:'session-1',studentName:'Aarav Mehta',sessionOn:today,startsAt:'10:30',status:'scheduled',followUpOn:null,followUpDone:false,revision:1,notes:''},
    {id:'session-2',studentName:'Anika Mehta',sessionOn:addDays(today,-3),startsAt:'11:30',status:'completed',followUpOn:today,followUpDone:false,revision:1,notes:'Agreed to check in again after the group activity.'},
  ],
  referrals:[{id:'referral-1',studentName:'Diya Rao',status:'pending',createdAt:stamp,reason:'Settling into a new class.',teacherName:'Maya Rao'}],
  labs:[
    {id:'lab-1',roomId:'science-main',roomName:'Main science lab',className:'Grade 6 A',teacherName:'Maya Rao',title:'Observing plant cells',date:today,startsAt:'10:15',endsAt:'10:55',status:'approved',declineReason:null,canCancel:true},
    {id:'comp-1',roomId:'computer-main',roomName:'Computer lab',className:'Grade 7 B',teacherName:'Maya Rao',title:'Spreadsheet practice',date:today,startsAt:'11:05',endsAt:'11:45',status:'pending',declineReason:null,canCancel:true},
  ],
  equipment:[{id:'equipment-1',roomId:'science-main',name:'Microscope',code:'GF-LAB-01',quantity:12,available:10,minimum:4}],
  practicals:[{id:'practical-1',roomId:'science-main',title:'Observing plant cells',syllabus:'Cell structure',grade:'Grade 6',active:true,revision:1,equipment:[{id:'equipment-1',name:'Microscope',code:'GF-LAB-01',quantity:4}]}],
  issues:[],
  leave:[
    {id:'leave-1',staffName:'Maya Rao',campus:'Main campus',kind:'casual',startsOn:addDays(today,4),endsOn:addDays(today,4),days:1,reason:'Personal leave',status:'pending',decisionNote:'',revision:1,reviewer:'principal'},
  ],
  studentLeave:[{id:'student-leave-1',link:'s1',studentName:'Aarav Mehta',startsOn:addDays(today,2),endsOn:addDays(today,2),reason:'Family appointment',status:'pending',decisionNote:null}],
  camps:[{id:'camp-1',campusId:'c1',kind:'health',title:'Annual health check',venue:'Infirmary',date:addDays(today,10),startsAt:'10:00',endsAt:'12:00',status:'scheduled',revision:1}],
  medicines:[{id:'medicine-1',campusId:'c1',name:'Oral rehydration salts',unit:'sachets',minimum:10,revision:1,available:8,expiring:0,expired:0}],
  batches:[{id:'batch-1',medicineId:'medicine-1',code:'GF-ORS-01',quantity:8,expiresOn:'2027-03-15',revision:1,status:'current'}],
  licences:[{id:'licence-1',campusId:'c1',software:'Classroom drawing tools',vendor:'Sample vendor',seats:24,expiresOn:addDays(today,12),daysLeft:12,archived:false,revision:1}],
  outages:[{id:'outage-1',campusId:'c1',service:'Staff Wi-Fi',summary:'Connection intermittent in the east wing.',startedAt:stamp,restoredAt:null,resolution:null}],
  backups:[{id:'backup-1',campusId:'c1',name:'School file backups',revision:1,intervalHours:24,lastOutcome:'failed',lastRunAt:stamp,lastSuccessAt:addDays(today,-2)+'T04:00:00Z',nextDueAt:addDays(today,-1)+'T04:00:00Z',overdue:true}],
  backupRuns:[{id:'run-1',jobId:'backup-1',outcome:'failed',finishedAt:stamp,note:'The destination was unavailable.'}],
  resetRequests:[{id:'reset-1',campusId:'c1',campusName:'Main campus',requesterName:'Maya Rao',requesterEmail:'maya@greenfield.example',reason:'forgot_password',createdAt:stamp,reviewedAt:null,resolvedAt:null,outcome:null}],
  events:[
    {id:'concert',revision:1,title:'Winter concert',kind:'event',campusId:'c1',campusName:'Main campus',date:addDays(today,4),startsAt:'14:30',endsAt:'16:00',location:'Auditorium',details:'Doors open 15 minutes before the performance.'},
    {id:'staff-meeting',revision:1,title:'Term review meeting',kind:'staff_meeting',campusId:null,campusName:null,date:addDays(today,2),startsAt:'15:00',endsAt:'15:45',location:'Staff room',details:'Review the term calendar.'},
  ],
  attendance:[],
  periods:samplePeriods,
  admissions:[
    {id:'enquiry-1',campusId:'c1',student_name:'Ishaan Roy',guardian_name:'Meera Roy',guardian_email:'meera.roy@example.com',grade:'Grade 6',source:'Website',stage:'enquiry',follow_up_on:today,receipt_reference:null,admission_number:null,revision:1,document_checklist:{},appointments:[],offer:null,created_at:stamp,first_response_at:null,first_response_channel:null},
    {id:'enquiry-2',campusId:'c2',student_name:'Sara Khan',guardian_name:'Farah Khan',guardian_email:'farah.khan@example.com',grade:'Grade 8',source:'School tour',stage:'applied',follow_up_on:addDays(today,2),receipt_reference:null,admission_number:null,revision:1,document_checklist:{birth_certificate:'verified',address_proof:'received'},appointments:[],offer:null,created_at:stamp,first_response_at:stamp,first_response_channel:'email'},
  ],
};

const technicians = [{id:'tech1',name:'Rohan Iyer',campusId:'c1'},{id:'tech2',name:'Vikram Das',campusId:'c2'}];
const labRooms = [{id:'science-main',name:'Main science lab',campusId:'c1'},{id:'computer-main',name:'Computer lab',campusId:'c1'},{id:'science-north',name:'North science lab',campusId:'c2'}];
const notAvailable = () => new Error('This workflow is outside the sample workspace.');

/** Every request is served from one preview's memory. Unknown routes and actions fail closed. */
export function createSampleAcademicSource(): SampleAcademicSource {
  const data = structuredClone(initialRegisters);
  const listeners=new Set<()=>void>();
  let version=0;
  const notices = new Map<string,{readAt:string|null;acknowledgedAt:string|null}>();
  const staff = sampleStaff.map(row=>({...row,campuses:['Main campus'],department:row.role,designation:row.role,workPhone:'',joinedOn:'2025-06-01',revision:1,balances:[]}));
  const recordsForNotice = (key:string) => ({...sampleNotice,...notices.get(key),audienceLabel:'Main campus staff'});

  function read(path:string,params:URLSearchParams) {
    const view = params.get('view')??'';
    const id = params.get('id');
    const campus = params.get('campus') || 'c1';
    const actionDate = params.get('date') || today;
    const archive = {hasMore:false,notices:[recordsForNotice(params.get('link')??'staff')].filter(notice=>
      (notice.title+' '+notice.body).toLowerCase().includes((params.get('q')??'').toLowerCase()))};
    switch (path) {
      case '/api/staff/visitors': {
        const atCampus = data.visits.filter(visit=>visit.campusId===campus);
        return {campusId:campus,campuses,timezone,hasMore:false,activeCount:atCampus.filter(visit=>!visit.checkedOutAt).length,
          visits:atCampus.filter(visit=>Boolean(visit.checkedOutAt)===(view==='history'))};
      }
      case '/api/staff/approvals': {
        const tab = params.get('tab');
        const pending = data.approvals.filter(row=>!row.action);
        return {items:data.approvals.filter(row=>tab==='history'?row.action:!row.action&&(tab!=='overdue'||row.overdue)),
          hasMore:false,timezone,pending:pending.length,overdue:pending.filter(row=>row.overdue).length};
      }
      case '/api/staff/admissions': {
        if (view==='appointments') return {records:[],hasMore:false};
        const summary = admissionStages.map(stage=>{
          const records = data.admissions.filter(row=>row.stage===stage);
          return {stage,total:records.length,due:records.filter(row=>row.follow_up_on===today).length};
        });
        const stage = params.get('stage');
        const current = page(data.admissions.filter(row=>!stage||row.stage===stage),params);
        return {...current,summary,timezone,responseCutoff:addDays(today,-1)+'T04:00:00Z',
          responseMetrics:{newToday:data.admissions.filter(row=>row.created_at===stamp).length,overdueEnquiries:0,averageResponseSeconds:2100},
          grades:sampleClasses.map(group=>group.grade),classes:sampleClasses.map(group=>({...group,campus:campusName(group.campusId),
            capacity:30,occupied:22,available:8,rteReserved:2,rteAvailable:2,generalAvailable:6,full:false}))};
      }
      case '/api/staff/exam-datesheets': {
        const exams = page(data.exams,params).records.filter(row=>params.get('period')==='all'||row.status!=='cancelled');
        return {exams,today,through:addDays(today,13),timezone,hasMore:false,campuses,classes:sampleClasses,subjects:['Mathematics','Science','English']};
      }
      case '/api/staff/library': {
        if (view==='students') return {students:page(sampleStudents,params).records};
        if (view==='copies') return page(data.copies.filter(row=>row.bookId===params.get('book')),params);
        if (view==='loans'||view==='overdue'||view==='returns') return page(data.loans.filter(row=>view==='returns'?row.returnedOn:
          !row.returnedOn&&(view!=='overdue'||row.overdue)),params);
        return page(data.books,params);
      }
      case '/api/staff/facilities':
        if(view==='summary') return {campuses,staff:technicians,hasMore:false,records:campuses.map(c=>({
          campusId:c.id,open:data.facilities.filter(row=>row.campusId===c.id&&['reported','assigned'].includes(String(row.status))).length,
          urgent:data.facilities.filter(row=>row.campusId===c.id&&row.priority==='urgent'&&row.status==='reported').length,older:0,awaiting:0,oldest:today,
        }))};
        return {...page(data.facilities.filter(row=>{
          const filter = params.get('filter')??'open';
          return filter==='all'||filter===row.status||filter==='open'&&['reported','assigned'].includes(String(row.status));
        }),params),staff:technicians};
      case '/api/staff/transport':
        if (view==='options') return {vehicles:page(data.vehicles,params).records.map(row=>({...row,label:row.registration})),
          drivers:page(data.drivers,params).records.map(row=>({...row,label:row.name}))};
        return page(data[view]??data.vehicles,params);
      case '/api/staff/performing-arts/rehearsals':
        return {...page(data.rehearsals.filter(row=>String(row.date)>=actionDate&&String(row.date)<=addDays(actionDate,6)
          && (!params.get('campus')||data.rehearsalRooms.some(room=>room.id===row.roomId&&room.campusId===campus))),params),
          rooms:data.rehearsalRooms,from:actionDate,through:addDays(actionDate,6)};
      case '/api/staff/performing-arts/ensembles':
        return page(data.ensembles,params);
      case '/api/staff/sports':
        if (view==='bookings') return {day:actionDate,campuses,venues:page(data.venues,params).records,records:[],hasMore:false};
        if (view==='students') return page(sampleStudents.map(row=>({...row,reference:row.admissionNo})),params);
        if (view==='roster') return page(data.rosters.filter(row=>row.teamId===params.get('teamId')),params);
        return page(view==='results'?data.fixtures.filter(row=>row.status==='completed'):view==='fixtures'?data.fixtures.filter(row=>row.status!=='completed'):data.teams,params);
      case '/api/staff/labs':
      case '/api/staff/it/computer-labs': {
        const computer = path.endsWith('/computer-labs');
        const rooms = labRooms.filter(room=>room.id.startsWith(computer?'computer':'science'));
        const bookings = data.labs.filter(row=>row.date===actionDate&&rooms.some(room=>room.id===row.roomId&&(!params.get('campus')||room.campusId===campus)));
        return {rooms,campuses,classes:sampleClasses,grades:sampleClasses.map(row=>row.grade),today,
          bookings:bookings.filter(row=>!params.has('pending')||row.status==='pending'),
          equipment:page(data.equipment,params).records,practicals:page(data.practicals,params).records,issues:data.issues,hasMore:false,
          computerSummary:{todayBookings:bookings.filter(row=>row.status==='approved').length,pending:bookings.filter(row=>row.status==='pending').length}};
      }
      case '/api/staff/it': {
        const status=params.get('status');
        const tickets=page(data.tickets,new URLSearchParams(params.has('campus')?{campus}:{})).records;
        const devices=page(data.devices,new URLSearchParams(params.has('campus')?{campus}:{})).records;
        return {...page((view==='devices'?devices:tickets).filter(row=>!status||status==='all'||row.status===status||
          status==='active'&&row.status!=='resolved'),params),campuses:campuses.map(option=>({...option,technicians:technicians.filter(t=>t.campusId===option.id)})),
          counts:{openTickets:tickets.filter(row=>row.status!=='resolved').length,urgentTickets:tickets.filter(row=>row.priority==='urgent'&&row.status!=='resolved').length,
            inService:devices.filter(row=>row.status==='in_service').length,needsRepair:devices.filter(row=>row.status==='needs_repair').length,outOfService:devices.filter(row=>row.status==='out_of_service').length,retired:0}};
      }
      case '/api/staff/medical-room': {
        if (view==='students') return {records:page(sampleStudents.filter(student=>sampleClasses.some(group=>group.id===student.classId&&group.campusId===campus)),params)
          .records.map(student=>({...student,reference:student.admissionNo}))};
        const scoped=page(data.medical,params);
        const counts={today:scoped.records.length,callbacks:scoped.records.filter(row=>row.callback==='pending').length};
        if (view==='summary') return {today,campuses,counts,campusMetrics:campuses.filter(row=>!params.has('campus')||row.id===campus).map((row,index)=>({
          campusId:row.id,campusName:row.name,students:120-index*25,vaccinated:108-index*26,
          visitWeeks:[3,5,4,2].map((visits,week)=>({from:addDays(today,-28+week*7),through:addDays(today,-22+week*7),visits:visits+index})),
        }))};
        return {...scoped,timezone,counts,records:scoped.records.filter(row=>view==='callbacks'?row.callback==='pending':
          !params.get('on')||String(row.visitedAt).startsWith(params.get('on')!))};
      }
      case '/api/staff/medical-room/emergency-contact-summary':
        return {studentCount:3,verifiedCount:2,activeCareStudentCount:1};
      case '/api/staff/medical-room/camps':
        return {...page(data.camps.filter(row=>view==='history'?row.status==='cancelled'||String(row.date)<today:
          row.status!=='cancelled'&&String(row.date)>=today),params),timezone};
      case '/api/staff/medical-room/medicine-stock': {
        const scoped=page(data.medicines,params).records;
        if(params.has('medicine')) return page(data.batches.filter(row=>row.medicineId===params.get('medicine')),params);
        const low=scoped.filter(row=>Number(row.available)<Number(row.minimum));
        const expiring=scoped.filter(row=>Number(row.expiring)>0);
        const expired=scoped.filter(row=>Number(row.expired)>0);
        const filter=params.get('filter');
        return {...page(filter==='low'?low:filter==='expired'?expired:filter==='expiring'?expiring:scoped,params),
          counts:{low:low.length,expiring:expiring.length,expired:expired.length}};
      }
      case '/api/staff/it/licences': {
        const current=data.licences.filter(row=>Boolean(row.archived)===(params.get('filter')==='archived'));
        const expiring=current.filter(row=>Number(row.daysLeft)>=0&&Number(row.daysLeft)<=30).length;
        return {...page(params.get('filter')==='attention'?current.filter(row=>Number(row.daysLeft)<=30):current,params),
          expiring,expired:current.filter(row=>Number(row.daysLeft)<0).length};
      }
      case '/api/staff/it/network-backups': {
        const outages=page(data.outages,params).records;
        const backups=page(data.backups,params).records;
        const records=view==='backups'?backups:view==='runs'?data.backupRuns.filter(row=>row.jobId===params.get('job')):outages.filter(row=>
          params.get('filter')==='all'||Boolean(row.restoredAt)===(params.get('filter')==='restored'));
        return {...page(records,params),timezone,counts:{openOutages:outages.filter(row=>!row.restoredAt).length,
          failedBackups:backups.filter(row=>row.lastOutcome==='failed').length,overdueBackups:backups.filter(row=>row.overdue).length}};
      }
      case '/api/staff/it/password-reset-requests':
        return {...page(data.resetRequests.filter(row=>Boolean(row.resolvedAt)===(params.get('filter')==='resolved')),params),
          timezone,pending:data.resetRequests.filter(row=>!row.resolvedAt).length};
      case '/api/staff/counselling/leadership':
        return {campuses:campuses.map((row,index)=>({campusId:row.id,campusName:row.name,caseCount:9-index*3,
          months:[{from:'2026-08-01',count:5},{from:'2026-09-01',count:6},{from:'2026-10-01',count:7},{from:'2026-11-01',count:index?null:5}],
          themes:index?['school_adjustment']:['academic_pressure','peer_relationships'],
        }))};
      case '/api/staff/counselling': {
        if (id) {
          const record=[...data.sessions,...data.referrals].find(row=>row.id===id);
          if(!record) throw notAvailable();
          return record;
        }
        const referrals=data.referrals.filter(row=>row.status==='pending');
        const current=data.sessions.filter(row=>row.sessionOn===today&&row.status==='scheduled');
        const followups=data.sessions.filter(row=>row.followUpOn&&!row.followUpDone);
        const records=view==='referrals'?referrals:view==='followups'?followups:view==='upcoming'?data.sessions.filter(row=>String(row.sessionOn)>today&&row.status==='scheduled'):
          view==='past'?data.sessions.filter(row=>row.status==='completed'):view==='caseload'?sampleStudents.map(row=>({...row,studentName:row.name,reference:row.admissionNo})):current;
        return {date:today,counts:{today:current.length,followups:followups.length,referrals:referrals.length},hasMore:false,records};
      }
      case '/api/staff/hr':
        return {...page(view==='register'?staff:data.leave.filter(row=>!params.get('filter')||params.get('filter')==='all'||row.status===params.get('filter')),params),
          periodStart:'2026-06-01',periodEnd:'2027-03-31',balances:[]};
      case '/api/workspace/timetable':
        return {periods:data.periods.filter(row=>row.date===actionDate),today,from:actionDate,through:actionDate};
      case '/api/teacher/timetable':
        return {periods:data.periods.filter(row=>String(row.date)>=actionDate&&String(row.date)<=addDays(actionDate,6)),today,from:actionDate,through:addDays(actionDate,6)};
      case '/api/teacher/attendance': {
        const period=data.periods.find(row=>row.id===params.get('periodId'));
        if (!period) throw notAvailable();
        const saved=data.attendance.find(row=>row.id===period.id);
        return {period,students:sampleStudents.filter(row=>row.classId===period.classId),today,revision:saved?.revision??0,
          entries:saved?.entries??[],status:saved?.status??'draft',finalizedAt:saved?.finalizedAt??null};
      }
      case '/api/staff/school-calendar':
      case '/api/family/school-calendar': {
        const month=params.get('month')||today.slice(0,7);
        return {month,today,timezone,campuses,academic:{name:'2026–27',start:'2026-06-01',end:'2027-03-31'},
          holidays:[{id:'break',name:'Winter break begins',date:'2026-12-24'}].filter(row=>row.date.startsWith(month)),
          events:data.events.filter(row=>String(row.date).startsWith(month)&&(path!=='/api/family/school-calendar'||row.kind!=='staff_meeting'))};
      }
      case '/api/family':
      case '/api/staff/department-notices':
        return archive;
      case '/api/family/student-leave':
      case '/api/teacher/student-leave':
        return {requests:data.studentLeave.filter(row=>params.has('link')?row.link===params.get('link'):
          (params.get('review')==='reviewed')===(row.status!=='pending')&&sampleStudents.some(student=>student.id===row.link&&student.classId===params.get('classId'))),
          hasMore:false,canRequest:params.has('link')};
      case '/api/teacher/my-class': {
        const month=params.get('month')||today.slice(0,7);
        const from=month+'-01';
        const through=month===today.slice(0,7)?today:new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
        return {today,from,through,students:sampleStudents.filter(row=>row.classId===params.get('classId')).map(row=>({...row,
          marks:[{date:through,status:'Present'},{date:addDays(through,-3),status:'Late'}],
          guardianEmails:['aditi@greenfield.example'],
        }))};
      }
      case '/api/family/wellbeing-check-in':
        return {weekOf:today,submitted:data.checkIns?.some(row=>row.id===params.get('link'))??false};
      case '/api/staff/admissions/offers':
        return {records:[],hasMore:false,timezone};
      case '/api/staff/fees': {
        if (!params.has('student') && !params.has('studentId')) return {today,students:sampleStudents};
        const charges=[{id:'fee-1',title:'Term 2 tuition',amount:420000,paid:200000,dueOn:addDays(today,4),receiptCount:1,
          receipts:[{id:'receipt-1',amount:200000,method:'bank_transfer',date:addDays(today,-2),reversed:false,reference:'SAMPLE-128'}]}];
        return {charges,totals:{charged:420000,paid:200000,outstanding:220000,overdue:0},hasMore:false,today};
      }
      default: throw notAvailable();
    }
  }

  function write(path:string,fields:Fields) {
    const {id,action}=fields;
    switch (path) {
      case '/api/staff/visitors':
        if (action==='check_out') return saveRow(data.visits,{id},{checkedOutAt:stamp});
        if (action==='check_in') return saveRow(data.visits,fields,{campusId:fields.campus,passNumber:101+data.visits.length,checkedInAt:stamp,checkedOutAt:null});
        break;
      case '/api/staff/approvals':
        return saveRow(data.approvals,fields,{actorName:'Riya Shah',actorRole:'Principal',at:stamp,overdue:false});
      case '/api/staff/library': {
        const book=data.books.find(row=>row.id===fields.bookId);
        const copy=data.copies.find(row=>row.id===fields.copyId);
        if (action==='add_book') return saveRow(data.books,fields,{copies:0,onLoan:0});
        if (action==='edit_book') return saveRow(data.books,fields);
        if (action==='add_copy'&&book) {
          if(data.copies.some(row=>String(row.code).toLowerCase()===value(fields,'code').toLowerCase())) throw new Error('This copy code is already in use.');
          saveRow(data.copies,fields,{dueOn:null});
          return saveRow(data.books,book,{copies:Number(book.copies)+1});
        }
        if (action==='checkout'&&copy&&book) {
          if (copy.dueOn) throw new Error('This copy is already on loan.');
          const student=sampleStudents.find(row=>row.id===fields.studentId);
          if(!student) break;
          saveRow(data.copies,copy,{dueOn:fields.dueOn});
          saveRow(data.books,book,{onLoan:Number(book.onLoan)+1});
          return saveRow(data.loans,fields,{title:book.title,code:copy.code,studentName:student.name,
            admissionNumber:student.admissionNo,issuedOn:today,returnedOn:null,overdue:false});
        }
        if (action==='return') {
          const loan=data.loans.find(row=>row.id===id);
          if(!loan||loan.returnedOn) break;
          const returnedCopy=data.copies.find(row=>row.id===loan.copyId);
          const returnedBook=data.books.find(row=>row.id===returnedCopy?.bookId);
          if(returnedCopy) saveRow(data.copies,returnedCopy,{dueOn:null});
          if(returnedBook) saveRow(data.books,returnedBook,{onLoan:Math.max(0,Number(returnedBook.onLoan)-1)});
          return saveRow(data.loans,loan,{returnedOn:today,overdue:false});
        }
        break;
      }
      case '/api/staff/admissions': {
        const values=(fields.values??{}) as Fields;
        const old=data.admissions.find(row=>row.id===id);
        if (action==='create') return saveRow(data.admissions,{id},{student_name:values.studentName,guardian_name:values.guardianName,
          guardian_email:values.email,grade:values.grade,source:values.source,follow_up_on:values.followUpOn||null,
          receipt_reference:null,admission_number:null,stage:'enquiry',document_checklist:{},appointments:[],offer:null,created_at:stamp,
          first_response_at:null,first_response_channel:null});
        if (action==='first_response') return saveRow(data.admissions,{id},{first_response_at:stamp,first_response_channel:values.channel});
        if (action==='follow_up') return saveRow(data.admissions,{id},{follow_up_on:values.followUpOn||null});
        if (action==='documents') return saveRow(data.admissions,{id},{document_checklist:Object.fromEntries(admissionDocumentKeys.filter(key=>
          values[key]==='received'||values[key]==='verified').map(key=>[key,values[key]]))});
        if (action==='withdraw') return saveRow(data.admissions,{id},{stage:'withdrawn'});
        if (action==='advance'&&old?.stage==='enquiry') return saveRow(data.admissions,{id},{stage:'applied'});
        break;
      }
      case '/api/staff/exam-datesheets': {
        if (action==='cancel'||action==='publish') return saveRow(data.exams,fields,{status:action==='publish'?'published':'cancelled'});
        if (action==='save') {
          const exam=fields.exam as Fields;
          return saveRow(data.exams,{...exam,id},{campusName:campusName(exam.campusId),className:sampleClasses.find(row=>row.id===exam.classId)?.name,
            status:data.exams.find(row=>row.id===id)?.status??'draft'});
        }
        break;
      }
      case '/api/staff/facilities': {
        const status={report:'reported',assign:'assigned',resolve:'resolved',close:'closed',reopen:'reported'}[String(action)];
        if (!status) break;
        const old=data.facilities.find(row=>row.id===id);
        const assignee=technicians.find(row=>row.id===fields.assignedTo||row.id===fields.assigneeId);
        return saveRow(data.facilities,fields,{status,date:old?.date??today,reporter:old?.reporter??'Riya Shah',
          assignee:assignee?.name??old?.assignee??null,hasPhoto:false,history:[...(old?.history as Row[]??[]),{action,at:stamp,detail:null}]});
      }
      case '/api/staff/transport':
        if (['routes','drivers','vehicles'].includes(String(fields.kind))) return saveRow(data[String(fields.kind)],fields,
          fields.kind==='routes'?{vehicleLabel:data.vehicles.find(row=>row.id===fields.vehicleId)?.registration??null,driverLabel:data.drivers.find(row=>row.id===fields.driverId)?.name??null}:{});
        break;
      case '/api/staff/performing-arts/rehearsals':
        if (action==='add_room') return saveRow(data.rehearsalRooms,fields);
        if (action!=='cancel'&&data.rehearsals.some(row=>row.id!==id&&!row.cancelled&&row.roomId===fields.roomId&&row.date===fields.date&&
          String(row.startsAt)<value(fields,'endsAt')&&String(row.endsAt)>value(fields,'startsAt'))) throw new Error('That rehearsal room is already booked.');
        return saveRow(data.rehearsals,fields,{cancelled:action==='cancel',ensembleId:fields.ensembleId||null});
      case '/api/staff/sports': {
        const team=data.teams.find(row=>row.id===fields.teamId);
        if (action==='create_team'||action==='edit_team') return saveRow(data.teams,fields,action==='create_team'?{size:0}:{});
        if (action==='schedule_fixture'&&team) return saveRow(data.fixtures,fields,{teamName:team.name,sport:team.sport,campusId:team.campusId,
          venue:data.venues.find(row=>row.id===fields.venueId)?.name??fields.venue,status:'scheduled',result:null});
        if (action==='edit_fixture') return saveRow(data.fixtures,fields,{venue:data.venues.find(row=>row.id===fields.venueId)?.name??fields.venue});
        if (action==='cancel_fixture'||action==='record_result') return saveRow(data.fixtures,fields,{status:action==='cancel_fixture'?'cancelled':'completed'});
        if ((action==='add_member'||action==='remove_member')&&team) {
          const student=sampleStudents.find(row=>row.id===fields.studentId);
          if(!student) break;
          data.rosters=data.rosters.filter(row=>row.teamId!==team.id||row.id!==student.id);
          if(action==='add_member') data.rosters.push({id:student.id,name:student.name,teamId:team.id});
          return saveRow(data.teams,team,{size:data.rosters.filter(row=>row.teamId===team.id).length});
        }
        break;
      }
      case '/api/staff/labs':
      case '/api/staff/it/computer-labs': {
        if (['approve_booking','decline_booking','cancel_booking'].includes(String(action))) {
          const booking=data.labs.find(row=>row.id===id);
          if(!booking) break;
          if(action==='approve_booking'&&data.labs.some(row=>row.id!==id&&row.status==='approved'&&row.roomId===booking.roomId&&row.date===booking.date&&
            String(row.startsAt)<String(booking.endsAt)&&String(row.endsAt)>String(booking.startsAt))) throw new Error('The lab is already booked for that time.');
          return saveRow(data.labs,fields,{status:action==='approve_booking'?'approved':action==='cancel_booking'?'cancelled':'declined',declineReason:fields.reason??null,canCancel:action==='approve_booking'});
        }
        if (action==='add_equipment') return saveRow(data.equipment,fields,{quantity:Number(fields.quantity),available:Number(fields.quantity),minimum:Number(fields.minimum)});
        if (action==='restock') {
          const equipment=data.equipment.find(row=>row.id===fields.equipmentId);
          if(!equipment) break;
          return saveRow(data.equipment,equipment,{quantity:Number(equipment.quantity)+Number(fields.quantity),available:Number(equipment.available)+Number(fields.quantity)});
        }
        break;
      }
      case '/api/staff/it':
        if (fields.kind==='ticket'||fields.kind==='device') return saveRow(fields.kind==='ticket'?data.tickets:data.devices,fields,
          fields.kind==='ticket'?{assigneeName:technicians.find(row=>row.id===fields.assigneeId)?.name??null}:{});
        break;
      case '/api/staff/it/licences': {
        const old=data.licences.find(row=>row.id===id);
        const expiresOn=value(fields,'expiresOn')||String(old?.expiresOn??today);
        return saveRow(data.licences,fields,{expiresOn,daysLeft:Math.round((Date.parse(expiresOn)-Date.parse(today))/86400000),
          archived:fields.archived??old?.archived??false});
      }
      case '/api/staff/it/network-backups':
        if(action==='report') return saveRow(data.outages,fields,{startedAt:fields.actualAt??stamp,restoredAt:null,resolution:null});
        if(action==='restore') return saveRow(data.outages,fields,{restoredAt:stamp});
        if(action==='add_job') return saveRow(data.backups,fields,{lastOutcome:null,lastRunAt:null,lastSuccessAt:null,nextDueAt:today+'T20:00:00Z',overdue:false});
        if(action==='edit_job') return saveRow(data.backups,{...fields,id:fields.jobId??id});
        if(action==='record_run') {
          const job=data.backups.find(row=>row.id===fields.jobId);
          if(!job) break;
          const finishedAt=fields.actualAt??stamp;
          saveRow(data.backupRuns,fields,{finishedAt});
          return saveRow(data.backups,job,{lastOutcome:fields.outcome,lastRunAt:finishedAt,
            lastSuccessAt:fields.outcome==='succeeded'?finishedAt:job.lastSuccessAt,nextDueAt:addDays(today,1)+'T04:00:00Z',overdue:false});
        }
        break;
      case '/api/staff/it/password-reset-requests':
        if(action==='review'||action==='resolve') return saveRow(data.resetRequests,fields,action==='review'?{reviewedAt:stamp}:{reviewedAt:stamp,resolvedAt:stamp});
        break;
      case '/api/staff/medical-room/medicine-stock':
        if(action==='add_medicine'||action==='edit_medicine') return saveRow(data.medicines,fields,
          action==='add_medicine'?{campusId:fields.campus,available:0,expiring:0,expired:0}:{campusId:fields.campus});
        if(action==='add_batch'||action==='edit_batch') {
          const medicine=data.medicines.find(row=>row.id===fields.medicine);
          if(!medicine) break;
          const expiry=value(fields,'expiresOn');
          saveRow(data.batches,fields,{medicineId:medicine.id,status:expiry<today?'expired':expiry<=addDays(today,30)?'expiring':'current'});
          const batches=data.batches.filter(row=>row.medicineId===medicine.id);
          return saveRow(data.medicines,medicine,{available:batches.filter(row=>row.status!=='expired').reduce((sum,row)=>sum+Number(row.quantity),0),
            expiring:batches.filter(row=>row.status==='expiring').length,expired:batches.filter(row=>row.status==='expired').length});
        }
        break;
      case '/api/staff/medical-room/camps':
        if (['schedule','reschedule','cancel'].includes(String(action))) return saveRow(data.camps,fields,{campusId:fields.campus,
          status:action==='cancel'?'cancelled':'scheduled'});
        break;
      case '/api/staff/hr':
        if (action==='profile') return saveRow(staff,{...fields,id:fields.memberId});
        break;
      case '/api/staff/medical-room':
        if (action==='complete_callback') return saveRow(data.medical,fields,{callback:'contacted',contactedAt:stamp});
        if (action==='record') return saveRow(data.medical,fields,{studentName:sampleStudents.find(row=>row.id===fields.studentId)?.name,
          visitedAt:stamp,contactedAt:null,callback:fields.callback??'pending'});
        break;
      case '/api/staff/counselling':
        if (action==='schedule') return saveRow(data.sessions,fields,{studentName:sampleStudents.find(row=>row.id===fields.studentId)?.name,status:'scheduled',followUpDone:false,followUpOn:null,notes:''});
        if (action==='complete'||action==='cancel') return saveRow(data.sessions,fields,{status:action==='complete'?'completed':'cancelled'});
        if (action==='finish_followup') return saveRow(data.sessions,fields,{followUpDone:true});
        if (action==='accept_referral'||action==='close_referral') return saveRow(data.referrals,fields,{status:action==='accept_referral'?'accepted':'closed'});
        break;
      case '/api/workspace/timetable': {
        const periodId=value(fields,'periodId');
        if (fields.operation==='delete') {
          data.periods=data.periods.filter(row=>row.id!==periodId);
          return yes;
        }
        const period=(fields.details??{}) as Fields;
        return saveRow(data.periods,{...period,id:periodId||crypto.randomUUID()},{className:sampleClasses.find(row=>row.id===period.classId)?.name,
          teacherName:sampleStaff.find(row=>row.id===period.teacherId)?.name});
      }
      case '/api/staff/school-calendar':
        if (action==='cancel') { data.events=data.events.filter(row=>row.id!==id); return yes; }
        if (action==='save') {
          const event=fields.event as Fields;
          return saveRow(data.events,{...event,id},{campusName:campusName(event.campusId)??null});
        }
        break;
      case '/api/family/student-leave':
        return saveRow(data.studentLeave,fields,{status:'pending',decisionNote:null,studentName:sampleStudents.find(row=>row.id===fields.link)?.name});
      case '/api/teacher/student-leave':
        if(fields.decision==='approved'||fields.decision==='declined') return saveRow(data.studentLeave,fields,{status:fields.decision,decisionNote:fields.note});
        break;
      case '/api/family/wellbeing-check-in':
        saveRow(data.checkIns??=[],{id:fields.link});
        return {weekOf:today,submitted:true};
      case '/api/teacher/attendance': {
        const period=data.periods.find(row=>row.id===fields.periodId);
        const previous=data.attendance.find(row=>row.id===fields.periodId);
        if (!period||previous?.status==='finalized') throw new Error('This register is locked.');
        return saveRow(data.attendance,{...fields,id:fields.periodId},{finalizedAt:fields.status==='finalized'?stamp:null});
      }
      case '/api/family':
      case '/api/staff/department-notices': {
        if (action!=='acknowledge'&&action!=='read') break;
        const key=value(fields,'link')||'staff';
        const receipt={readAt:stamp,acknowledgedAt:action==='acknowledge'?stamp:notices.get(key)?.acknowledgedAt??null};
        notices.set(key,receipt);
        return receipt;
      }
      default: break;
    }
    throw notAvailable();
  }

  function localUrl(url:string) {
    const request = new URL(url,'https://sample.invalid');
    if (request.origin!=='https://sample.invalid') throw notAvailable();
    return request;
  }
  function readSample<T>(url:string):T {
    const request=localUrl(url);
    return read(request.pathname,request.searchParams) as T;
  }
  return {
    read:readSample,
    version:()=>version,
    subscribe(listener) {listeners.add(listener);return ()=>listeners.delete(listener);},
    async request<T>(url:string,options?:RequestInit):Promise<T> {
      if(options?.signal?.aborted) throw notAvailable();
      if (!options?.method||options.method==='GET') return readSample<T>(url);
      if (options.method!=='POST') throw notAvailable();
      const {pathname}=localUrl(url);
      const body=options.body;
      const fields=body instanceof FormData?Object.fromEntries(body):typeof body==='string'?JSON.parse(body) as Fields:{};
      const saved=write(pathname,fields);
      version++;
      listeners.forEach(listener=>listener());
      return saved as T;
    },
  };
}
