export const navigation = [
 {label:'Platform',href:'#platform-demo'},
 {label:'Solutions',href:'#solutions'},
 {label:'Features',href:'#features'},
 {label:'How It Works',href:'#getting-started'},
 {label:'Pricing',href:'#pricing'},
 {label:'Resources',href:'#faq'},
];

export const modules = [
 {short:'Administration',name:'School Administration',tone:'peach',description:'Manage admissions, student records, departments, infrastructure, and daily operations.',href:'/product/school'},
 {short:'Academics',name:'Academic Management',tone:'lilac',description:'Timetables, curriculum planning, examinations, grading, assignments, and academic analytics.',href:'/product/learning'},
 {short:'Finance',name:'Financial Management',tone:'ink',description:'Fee collection, payment tracking, invoices, expenses, payroll, and financial reporting.',href:'/product/operations'},
 {short:'Human Resources',name:'Staff & HR Management',tone:'white',description:'Employee records, attendance, leave requests, payroll, and performance.',href:'/workspaces/staff'},
 {short:'Parents',name:'Parent Portal',tone:'gold',description:'Real-time access to children’s progress, attendance, fees, announcements, and parent-teacher meetings.',href:'/workspaces/families'},
 {short:'Students',name:'Student Experience',tone:'lilac',description:'Personalized access to assignments, timetables, results, learning resources, and announcements.',href:'/workspaces/students'},
] as const;

export const roles = [
 {id:'teacher',label:'Teacher Workspace',title:'Your classroom, at a glance.',greeting:'Monday, 17 November · Grade 8A',nav:['Classes','Attendance','Assignments','Calendar'],metrics:[['Classes today','4'],['Attendance','97.2%'],['To review','12']],list:'Today’s classroom',items:[['09:00','Mathematics · 8A'],['11:30','Science · 9B'],['14:00','Assignment review']],chart:'Class attendance',bars:[35,52,46,63,58,71,65,77,72,86],note:'Grade 8A assessment added to your calendar.'},
 {id:'parent',label:'Parent Portal',title:'Your child’s school day.',greeting:'Monday, 17 November · Grade 8A',nav:['Progress','Attendance','Fees','Meetings'],metrics:[['Attendance','98%'],['Current grade','A−'],['Next meeting','18 Nov']],list:'Your child’s progress',items:[['A','Mathematics'],['A−','Science'],['18 Nov','Parent meeting']],chart:'Attendance this term',bars:[58,71,69,78,76,88,83,92,88,96],note:'Term progress review is scheduled for 18 November.'},
 {id:'student',label:'Student Dashboard',title:'Your learning, organized.',greeting:'Monday, 17 November · Grade 8A',nav:['Timetable','Assignments','Results','Resources'],metrics:[['Classes today','5'],['Due this week','3'],['Current grade','A−']],list:'Your assignments',items:[['Today','Algebra worksheet'],['Thu','Science project'],['Fri','English reading']],chart:'Assignment activity',bars:[27,42,37,51,62,60,74,66,83,88],note:'Your English reading assignment is ready.'},
 {id:'finance',label:'Finance Dashboard',title:'School finances, in focus.',greeting:'Monday, 17 November · North campus',nav:['Fee collection','Invoices','Expenses','Reports'],metrics:[['Fees collected','₹24.8L'],['Collection rate','88.6%'],['Invoices due','34']],list:'Recent activity',items:[['09:15','Term 02 fee received'],['10:20','Expense approved'],['11:45','Invoice reminder sent']],chart:'Fee collection',bars:[27,38,52,48,66,62,80,73,84,93],note:'The November fee collection report is ready.'},
] as const;

export const workflow = [
 {name:'Set Up Your Institution',description:'Configure your campuses, academic year, teams, and permissions.',detail:'Institution settings',rows:[['Academic year','2025–26'],['North campus','Active']]},
 {name:'Bring Your School Together',description:'Import records and invite staff, students, and parents into one place.',detail:'People & access',rows:[['Staff','88 members'],['Students','1,248 records']]},
 {name:'Simplify Everyday Operations',description:'Connect daily tasks, from taking attendance to collecting fees.',detail:'Today’s workflow',rows:[['Attendance','Recorded'],['Fee receipts','Sent']]},
 {name:'Make Smarter Decisions',description:'See the bigger picture with clear, institution-wide reporting.',detail:'Your reporting view',rows:[['Attendance','96.8%'],['Fee collection','88.6%']]},
] as const;

export const experiences = [
 {name:'For School Administrators',description:'Complete visibility and control over institutional operations.',tone:'peach',detail:'Institution overview',rows:[['Admissions','42 in review'],['Staff attendance','84 / 88'],['Fee collection','₹24.8L']],href:'/workspaces/director'},
 {name:'For Teachers',description:'Less paperwork, better classroom management, more time for teaching.',tone:'lilac',detail:'Today’s classroom',rows:[['09:00','Mathematics · 8A'],['11:30','Science · 9B'],['14:00','Assignment review']],href:'/workspaces/teacher'},
 {name:'For Parents',description:'Stay connected to your child’s education, progress, and school activities.',tone:'white',detail:'Your child’s progress',rows:[['Mathematics','A'],['Science','A−'],['Parent meeting','18 Nov']],href:'/workspaces/families'},
 {name:'For Students',description:'Everything needed for a more organized academic experience.',tone:'gold',detail:'Your learning, organized',rows:[['Algebra worksheet','Today'],['Science project','Thursday'],['English reading','Friday']],href:'/workspaces/students'},
] as const;

export const campuses = [
 {name:'North campus',students:'1,248',attendance:'96.8%',team:'84 / 88'},
 {name:'West campus',students:'862',attendance:'95.4%',team:'58 / 62'},
 {name:'South campus',students:'604',attendance:'97.1%',team:'41 / 43'},
] as const;

export const plans = [
 {name:'Essential',description:'A connected foundation.',includes:['Core school administration','Student and staff records','Attendance and academics','Parent and student access']},
 {name:'Professional',description:'Bring every team together.',recommended:true,includes:['Everything in Essential','Finance and fee workflows','Staff and HR management','Institution-wide reporting']},
 {name:'Enterprise',description:'Built around your organization.',includes:['Everything in Professional','Multi-campus oversight','Campus-specific permissions','Implementation planning']},
];

export const questions = [
 ['How does implementation and onboarding work?','We’ll map your institution’s needs, agree an implementation plan, and guide your team through setup and onboarding. Timelines and scope are confirmed during discovery.'],
 ['Can we migrate our existing school data?','During discovery, we’ll review your existing records and formats, agree what can be imported, and plan how to verify the transferred data.'],
 ['Is AcademyOS suitable for our school size?','AcademyOS is designed for single-campus schools and multi-campus institutions. We can discuss the workflows, roles, and campus structure your school needs.'],
 ['How do parents and students access the platform?','The previews show the information each audience could see. Ask our team about portal availability and how access would be managed for your rollout.'],
 ['How is our school’s data protected?','Workspaces use role-based permissions to control access. Review the privacy and data processing information in our Trust Centre before sharing school records.'],
 ['Can we manage multiple campuses?','Yes. School owners can create campus profiles, assign campus leads, and map staff to their campuses.'],
 ['Can AcademyOS adapt to our workflows?','You can configure your school identity, campuses, academic year, teams, and permissions. We’ll review additional workflow needs with you during discovery.'],
 ['What support is available?','We’ll confirm onboarding and ongoing support as part of your rollout plan. Existing users can visit Help & Support for account and school-record questions.'],
] as const;

export const footer = [
 {label:'Platform',links:[['Administration','/product/school'],['Academics','/product/learning'],['Finance','/product/operations'],['Staff & HR','/workspaces/staff'],['Parent & Student','#solutions']]},
 {label:'Solutions',links:[['Private Schools','#solutions'],['School Groups','#campuses'],['Multi-Campus','#campuses'],['School Leaders','/workspaces/director']]},
 {label:'Company',links:[['About AcademyOS','#ecosystem'],['Contact','/contact']]},
 {label:'Resources',links:[['Product Overview','#platform-demo'],['Implementation','#getting-started'],['Help & Support','/contact'],['Customer Stories','#stories']]},
 {label:'Connect',links:[['Book a Demo','/register-school'],['Contact our team','/contact'],['Register your school','/register-school']]},
] as const;
