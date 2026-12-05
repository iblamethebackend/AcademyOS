import {alumniRole} from './alumni-outreach';
import {uniformBookStoreRole} from './uniform-book-store';

export const workspacePages=[
 {id:'overview',label:'Summary',icon:'home',title:'School overview',description:'School enrollment, staffing and recent activity.'},
 {id:'operations',label:'School administration',icon:'grid',title:'School administration',description:'School setup, access and workspace settings.'},
 {id:'school',label:'School profile',icon:'school',title:'A place to call your own.',description:'Your school identity, contact details and workspace address.'},
 {id:'campuses',label:'School location',icon:'building',title:'School location',description:'Manage your school address and campus details.'},
 {id:'academics',label:'Academic year',icon:'book',title:'A thoughtful start to the year.',description:'Grades, subjects, working days and your academic calendar.'},
 {id:'timetable',label:'Timetable',icon:'calendar',title:'School timetable',description:'Schedule periods for classes and their assigned teachers.'},
 {id:'people',label:'People & invitations',icon:'people',title:'The people who make it possible.',description:'Your team, student records and invitations, together.'},
 {id:'staff-activity',label:'Staff activity',icon:'check',title:'Every task. Every contribution.',description:'Assigned work, recorded submissions and your team’s progress.'},
 {id:'departments',label:'Departments',icon:'grid',title:'Your teams. Your way.',description:'Create the departments that make sense for your school.'},
 {id:'branding',label:'School appearance & settings',icon:'palette',title:'School appearance & settings',description:'Choose your school colours, monogram and document formats.'},
 {id:'settings',label:'Workspace settings',icon:'settings',title:'Your workspace, on your terms.',description:'Approval routing, data exports and who can pause or close this workspace.'},
];
export const workspaceHref=(id:string)=>'/workspace'+(id==='overview'?'':'/'+id);
export const departmentInfo:Record<string,{icon:string;description:string}>={
 Canteen:{icon:'grid',description:'Daily menus, allergen labels and kitchen stock.'},
 [alumniRole]:{icon:'people',description:'Alumni directory and campus outreach events.'},
 [uniformBookStoreRole]:{icon:'book',description:'Uniform and book catalogue with stock by uniform size.'},
 'Mathematics':{icon:'book',description:'Numeracy, mathematics teaching and subject planning.'},'Science':{icon:'spark',description:'Science teaching, laboratories and practical learning.'},'Languages':{icon:'book',description:'Language learning, literacy and communication.'},'Performing Arts':{icon:'spark',description:'Music, drama, dance and creative performance.'},'Sports & Physical Education':{icon:'cap',description:'Physical education, school sports and fitness.'},'Counselling':{icon:'people',description:'Student guidance, wellbeing and family support.'},'Learning Support':{icon:'shield',description:'Inclusive education and additional learning support.'},'Administration':{icon:'building',description:'School administration, coordination and everyday operations.'},
 Principal:{icon:'school',description:'Campus leadership and certificate approval.'},'School leader':{icon:'school',description:'School direction, approvals and oversight.'},Teacher:{icon:'cap',description:'Classroom learning, attendance and feedback.'},Admissions:{icon:'addperson',description:'Enquiries, applications and new beginnings.'},'Student office':{icon:'people',description:'Student records and family relationships.'},Academics:{icon:'book',description:'Curriculum, calendars and timetables.'},Examinations:{icon:'file',description:'Assessments, moderation and report cards.'},Finance:{icon:'coins',description:'School fees, collections and accounts.'},HR:{icon:'people',description:'Staff records, leave and payroll.'},Communications:{icon:'chat',description:'Notices and school conversations.'},Transport:{icon:'building',description:'School journeys, routes and pickup.'},Library:{icon:'book',description:'Books, discovery and circulation.'},'Science Labs':{icon:'flask',description:'Practical bookings, equipment and returns.'},'Facilities & Stores':{icon:'building',description:'Campus maintenance, work orders and school stores.'},Inventory:{icon:'grid',description:'Supplies, purchasing and school assets.'},'Medical Room':{icon:'shield',description:'Infirmary visits and parent callbacks.'},'Health & wellbeing':{icon:'shield',description:'Student care and confidential support.'},'Front office':{icon:'school',description:'Visitors, appointments and campus requests.'},'Hostel & meals':{icon:'building',description:'Residential life and dining services.'},'School IT':{icon:'settings',description:'School devices, imports and support.'}
};
