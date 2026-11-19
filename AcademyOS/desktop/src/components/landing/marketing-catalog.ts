import {featureGroups,type LandingFeatureStatus} from './feature-catalog';

export type Reading = {title:string; body:string; status?:LandingFeatureStatus};
export type WorkflowComparison = {headings:[string,string]; rows:[string,string,string][]};
export type MarketingPage = {path:string; label:string; title:string; summary:string; group:string; icon:string; sections:Reading[]; comparison?:WorkflowComparison};
const reading=(title:string,body:string):Reading=>({title,body});
const page=(path:string,label:string,title:string,summary:string,group:string,icon:string,sections:Reading[]):MarketingPage=>({path,label,title,summary,group,icon,sections});

export const products=featureGroups.map((group,index)=>page('product/'+group.id,
 ['School management','People & admissions','Teaching & learning','School operations','Campus services','Community & reporting'][index],
 ['One home for every campus.','A directory your whole school can work from.','Build the year around the classroom.','Give every request an owner.','Keep the campus running.','Bring the school community closer.'][index],
 group.description,'Product',group.icon,group.features.map(f=>({title:f.name,body:f.description,status:f.status}))));

export const workspaces=[
 page('workspaces/director','Director','See the whole school day.','Follow campus setup, staff assignments and the work moving through each department.','Workspaces','school',[
 reading('Open the school overview','See campus, team and department totals together. Follow the setup checklist to the next unfinished foundation.'),reading('Review department work','Open a department to see its own planning boards, assigned people and records.'),reading('Make the handoff','Assign work to a teammate and review submissions in Staff activity.')]),
 page('workspaces/teacher','Teacher','Start with the teaching day.','Invited teachers get a dedicated dashboard for their school role.','Workspaces','book',[
 reading('Accept the school invitation','Use the invitation sent to your work email, verify the link and set your password.'),reading('Find your teaching workspace','An active Teacher membership opens the teacher panel. Your school manages your department and campus assignments.'),reading('Explore classroom tools','Preview the timetable, lesson planning, attendance and assessment interfaces. Some classroom tools still use local drafts or sample data.')]),
 page('workspaces/staff','Staff','Find the work assigned to you.','A focused view of your school role, campus assignments and tasks.','Workspaces','people',[
 reading('Join the right team','Accept your invitation using the same email address the director used.'),reading('Check your campuses','Your dashboard lists the locations your school has assigned to you. One person may belong to several campuses.'),reading('Review work','Find the tasks assigned to your membership and use your school’s submission process.')]),
 page('workspaces/families','Families','A window into the school day.','Explore the planned family experience and the mobile interface prototype.','Workspaces','chat',[
 reading('School updates','The planned family space brings school notices together with the learner they concern.'),reading('Learning and requests','Attendance, learning updates and family requests are planned workflows. Timing depends on the school rollout.'),reading('Mobile preview','The mobile prototype demonstrates navigation and fictional family records. Family accounts are on the roadmap.')]),
 page('workspaces/students','Students','Give learners a clear next step.','Explore how the planned learner experience brings classes, assignments and feedback together.','Workspaces','cap',[
 reading('Start with the school record','School teams can maintain a student record, grade and campus assignment today.'),reading('Plan learning access','Upcoming learner workflows cover class schedules, homework submissions and assessment feedback.'),reading('Explore the prototype','The student mobile interface uses sample records. A school-linked learner sign-in is planned.')]),
];

export const guides=[
 page('blog/launch-a-school','School launch guide','Open your first school workspace.','A practical sequence for the person setting up AcademyOS.','Field guides','school',[
 reading('Start with a verified owner','Register with the email your school owner can access. Finish verification before setting up the school.'),reading('Enter the essentials','Save the display name, board and contact details. Check the workspace address with your team.'),reading('Review before inviting','Add the primary campus and academic year. Invite one colleague and confirm their dashboard before adding the wider team.')]),
 page('blog/campus-rollout','Campus rollout','Bring a second campus online.','Keep local ownership clear as your workspace grows.','Field guides','building',[
 reading('Create a location','Choose Campuses and add the site name, short code, city and address.'),reading('Assign the campus lead','Select a staff member as the campus in-charge. Campus leadership and roster membership serve different purposes.'),reading('Check the roster','Assign people, save the campus and reopen its card to confirm the lead and staff counts.')]),
 page('blog/invite-teachers','Teacher onboarding','From invitation to first sign-in.','Help a teacher reach the right department and dashboard.','Field guides','addperson',[
 reading('Prepare the invitation','In People & invitations, check the work email, department and Teacher role with the department lead. Two colleagues with similar names should still have separate invitations.'),
 reading('Test the first sign-in','Ask the invited teacher to open their own email link, set a password and confirm the school shown in their teacher dashboard. If the invitation has expired, resend it from the school workspace.'),
 reading('Confirm the handoff','Return to the department as its administrator and check the new member appears on the team. In Campuses, assign the location where they teach and confirm the campus roster separately.')]),
 page('blog/department-handoffs','Department handoffs','Make department work easy to pick up.','Build a repeatable handoff between an owner and the next person responsible.','Field guides','grid',[
 reading('Choose a workspace type','Select the department template that matches the team’s work. The department name can be changed independently.'),reading('Record the next action','Create a record in the appropriate module, choose its status, and add an owner and date when needed.'),reading('Review the outcome','Return to the department board and update the record as the work progresses.')]),
 page('blog/academic-year','Academic year checklist','Set the foundations for a new year.','Agree the dates and labels your school will use before teams begin planning.','Field guides','calendar',[
 reading('Confirm dates','Enter the academic year name and its start and end dates.'),reading('Agree the structure','Choose grades, subjects and teaching days. Include school holidays in the calendar.'),reading('Share with staff','Review the saved academic foundations with campus and department leads before they plan their term.')]),
];
function comparisonPage(slug:string,label:string,title:string,summary:string,headings:WorkflowComparison['headings'],rows:WorkflowComparison['rows']):MarketingPage {
 return {...page('compare/'+slug,label,title,summary,'Comparisons','grid',[]),comparison:{headings,rows}};
}

export const comparisons = [
 comparisonPage('spreadsheets','Spreadsheets','Which records belong in a spreadsheet?','Choose where campus teams should maintain rosters, review imports and run occasional calculations.',['AcademyOS','Shared spreadsheet'],[
  ['Maintain the roster','Assign a person to their campuses and department in the school directory.','Give each person a stable row identifier and agree who can edit each column.'],
  ['Prepare an import','Review the student import before adding records to the school.','Clean up inconsistent grade labels and duplicate rows before uploading a file.'],
  ['Calculate a scenario','Use the school workspace to check the current roster and campus context.','Use formulas to model a hypothetical class split or staffing allocation.'],
 ]),
 comparisonPage('group-chats','Group chats','When should a message become a task?','Follow a staff request from the first conversation through assignment and review.',['AcademyOS','Group chat'],[
  ['Ask for help','Create a department record once the request has a clear outcome.','Ask a quick question to agree what the team needs.'],
  ['Assign responsibility','Choose the person responsible and record a deadline in Staff activity.','Mention the person who should read a message and agree the next action.'],
  ['Review the outcome','Review the submission and update the task status in the workspace.','Share a brief update and direct colleagues to the school record.'],
 ]),
 comparisonPage('shared-drives','Shared drives','Give campus files a home and an owner.','Decide where a campus lead should find the working record and its supporting documents.',['AcademyOS','Shared drive'],[
  ['Identify a location','Open the campus to see its address, assigned lead and roster.','Organise supporting documents in a folder with an agreed naming scheme.'],
  ['Update the campus photo','Attach a supported campus photo to the location where staff will see it.','Keep the approved original image and historical versions in the school archive.'],
  ['Hand over a department','Record the current owner, status and next review in the department.','Store source documents with the access permissions your school requires.'],
 ]),
 comparisonPage('separate-campus-tools','Separate campus tools','How will two campuses share a roster?','Compare how teams track staff who work across more than one school location.',['Shared school workspace','Separate campus tools'],[
  ['Assign a shared teacher','Keep a single staff membership and map it to each relevant campus.','Agree which campus maintains the master contact details and how the other site gets updates.'],
  ['Name local leads','Each campus can have its own in-charge in the location register.','Keep a local owner in each system and maintain a directory of those owners.'],
  ['Review school setup','The owner can review campuses, departments and school setup together.','Ask each lead for an update and reconcile naming and reporting periods.'],
 ]),
 comparisonPage('rollout-options','Rollout options','One campus first, or a coordinated launch?','Compare two ways to introduce the same school workspace to your team.',['Single-campus pilot','Coordinated rollout'],[
  ['Prepare','Name one campus lead, agree the first department and review a small roster.','Ask each campus lead to check its location, staff list and department names before launch.'],
  ['Test invitations','Have one teacher complete the email invitation and verify their dashboard.','Choose one teacher per campus to check the sign-in and campus assignments.'],
  ['Decide when to expand','Record what changed during the pilot and repeat the verified steps at the next campus.','Review issues with all campus leads and assign an owner for each outstanding item.'],
 ]),
];

const trustRows=[
 ['privacy','Privacy','What information enters the workspace','The school provides identity and contact details, campus assignments and the records its authorised team enters.','Questions about a record','Ask your school administrator about access to, correction of, or removal of a school record. Avoid sending student details through public channels.'],
 ['terms','Terms','Workspace access','An owner creates a school workspace and invites staff. Access depends on the account and membership assigned by the school.','Commercial arrangements','Ask the operator for the applicable agreement before committing your school to a paid rollout.'],
 ['refunds','Refunds','Before a purchase','Public subscription prices and refund conditions have not been published. Review any written order before making a payment.','Payment enquiries','For an existing order, use the contact on its invoice and include the order reference. Keep bank details out of general support messages.'],
 ['delivery','Service delivery','Getting access','School onboarding runs in the browser. Staff access begins with an emailed invitation from the school.','Rollout readiness','School setup and department records are available today. The product catalogue identifies planned modules and prototype experiences.'],
 ['dpa','Data processing','Procurement review','Ask the operator for an applicable data processing agreement before importing personal school records.','Prepare the review','List the intended data categories, users, retention needs and contact responsible for the school’s review.'],
 ['dpdp','Data requests','School data requests','Start with the school that maintains the record. Identify the affected workspace and the type of request.','Handling a request','Use a private channel and the school’s identity verification process. The school can coordinate with the platform operator when necessary.'],
 ['ai-transparency','AI transparency','Product demonstrations','Public demonstrations use illustrative school records. Dashboard preview counts, charts and school scenarios are examples.','Automated decisions','The tools shown here demonstrate school workflows. The public readiness checker calculates a score directly from the answers you select.'],
 ['soc2-readiness','Assurance','Security review','AcademyOS makes no public SOC 2 certification claim. Ask for current evidence during a school procurement review.','Review scope','Confirm which service, controls, dates and providers a supplied assurance document covers.'],
 ['security','Security','Authentication and membership','The live app verifies sign-in and school membership. The director and teacher workspaces have different access checks.','Session activity','The app checks active sessions and expires them after three days of inactivity. Sign out when using a shared device.'],
];
const trustSummaries:Record<string,string>={
 privacy:'Review the kinds of school records the workspace holds and where to raise a question about a record.',
 terms:'Prepare your school’s access and contract questions before a rollout.',
 refunds:'Check payment terms before making a school purchase and find the right contact for an existing order.',
 delivery:'Trace the steps from school setup to staff access and review which modules are available.',
 dpa:'Prepare the data inventory and questions your school needs for its procurement review.',
 dpdp:'Find the right starting point for a request about a student or staff record.',
 'ai-transparency':'Understand the sample records, dashboards and readiness scoring used in public demonstrations.',
 'soc2-readiness':'Scope the security evidence your procurement team needs when assessing AcademyOS.',
 security:'Review how school membership, role-specific access and session activity affect sign-in.',
};
export const trustPages=trustRows.map(([slug,label,a,b,c,d])=>page(slug,label,label,trustSummaries[slug],'Trust centre','shield',[reading(a,b),reading(c,d)]));
const indexPage=(path:string,label:string,title:string,summary:string,icon:string)=>page(path,label,title,summary,'Resources',icon,[]);
export const resources=[
 indexPage('pricing','Pricing','Plan your school rollout.','Size your setup and explore the available product scope. Public subscription rates have not been announced.','coins'),
 indexPage('how-it-works','How it works','From school setup to daily work.','Follow the same sequence your owner, campus lead and invited teacher will use.','grid'),
 indexPage('faq','FAQ','Questions from school teams.','Find answers about accounts, rollout and product availability.','chat'),
 indexPage('blog','Field guides','The school operations field guide.','Practical walkthroughs for the people setting up and running their school.','book'),
 indexPage('compare','Compare','Choose the right tool for the job.','Compare everyday school workflows and decide where to keep each record.','grid'),
 indexPage('tools/readiness-check','Readiness checker','Is your school ready to launch?','Check the foundations in your own browser and take a rollout checklist to your next team meeting.','check'),
 indexPage('platform/school-report','School report','Build your rollout report.','Create a downloadable briefing with the setup steps your school still needs.','document'),
 indexPage('contact','Contact','Find the right help.','Choose a route for an account question, school record or rollout discussion.','chat'),
 page('about','About','A shared workspace for school operations.','AcademyOS connects the people who run a school with the records and decisions they need each day.','Company','school',[reading('Where it starts','A director creates the school, configures campuses and departments, and invites staff into the appropriate workspace.'),reading('What we are building','The longer-term platform brings teaching, operations and family services together. The product catalogue identifies what you can use and what is still planned.')]),
 indexPage('legal','Trust centre','Review AcademyOS for your school.','Find product disclosures and topics to review before bringing school records into the workspace.','shield'),
];
export const marketingPages=[...products,...workspaces,...guides,...comparisons,...trustPages,...resources];
export const schoolTypes=[
 ['Independent schools','Start with the school office','Set up the primary campus, choose your academic year and invite a teacher.','school'],
 ['Multi-campus schools','Coordinate across locations','Give each campus an in-charge and map the people who work at more than one site.','building'],
 ['Primary schools','Organise class records','Agree grade labels, review student imports and confirm the campus roster before launch.','book'],
 ['Secondary schools','Plan by department','Set the academic foundations and give subject leads their own department records.','cap'],
 ['Residential schools','Prepare campus services','Use hostel and meals planning records to coordinate menus, inspections and residential readiness.','home'],
 ['School groups','Pilot before expanding','Start with one school workspace and document the rollout before onboarding the next school.','grid'],
];
export const workflowSteps=[
 ['Profile','Establish school identity','School profile','Display name, board, contact information','Review with the school owner','blog/launch-a-school'],
 ['Campuses','Map the school’s locations','Campus register','Location, campus lead, assigned roster','Confirm each site’s in-charge','blog/campus-rollout'],
 ['People','Bring your team into the workspace','Staff invitation','Role, department, verified work email','Verify the first teacher sign-in','blog/invite-teachers'],
 ['Departments','Give the team a working board','Department record','Owner, due date, workflow status','Check the next review date','blog/department-handoffs'],
 ['Academic year','Open the academic year','Academic foundations','Dates, grades, subjects, working days','Review the calendar with staff','blog/academic-year'],
];
