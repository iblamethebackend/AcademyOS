import {
  Activity, ArrowLeftRight, Award, CalendarDays, ClipboardCheck, FileChartColumn, FileText, House,
  Inbox, Megaphone, MessageCircle, NotebookPen, Trophy, TriangleAlert, UserRoundPlus, UsersRound, WalletCards, Wrench,
} from 'lucide-react';
import type {NavigationGroup,NavigationItem} from '@/shared/ui/workspace-navigation-shell';

type DirectorGroup = Omit<NavigationGroup,'items'> & {items:readonly (NavigationItem & {legacy:readonly string[]})[]};

export const directorGroups = [
  {items: [
    {id:'today',label:'Today',href:'/director',icon:House,legacy:['staff-overview','overview']},
  ]},
  {label:'Academics',items:[
    {id:'school-calendar',label:'School calendar',href:'/director/school-calendar',icon:CalendarDays,legacy:[]},
    {id:'classes-today',label:'Classes today',href:'/director/classes-today',icon:CalendarDays,legacy:['director-live']},
    {id:'attendance-by-campus',label:'Attendance by campus',href:'/director/attendance-by-campus',icon:ClipboardCheck,legacy:['director-attendance','attendance-today']},
    {id:'marks-windows',label:'Marks windows',href:'/director/marks-windows',icon:NotebookPen,legacy:['marks-windows','marks']},
    {id:'report-cards',label:'Report cards',href:'/director/report-cards',icon:FileChartColumn,legacy:['director-report-cards']},
  ]},
  {label:'Teachers',items:[
    {id:'teacher-activity',label:'Teacher activity',href:'/director/teacher-activity',icon:Activity,legacy:['director-teacher-activity']},
    {id:'assigned-work',label:'Teachers & assigned work',href:'/director/assigned-work',icon:UsersRound,legacy:['director-work','work']},
    {id:'substitutions',label:'Substitutions',href:'/director/substitutions',icon:ArrowLeftRight,legacy:['period-substitutions']},
  ]},
  {label:'Students and families',items:[
    {id:'family-notices',label:'Announcements',href:'/director/family-notices',icon:Megaphone,legacy:['director-family-notices']},
    {id:'certificates',label:'Certificates',href:'/director/certificates',icon:Award,legacy:['director-certificates']},
  ]},
  {label:'Operations',items:[
    {id:'admissions-pipeline',label:'Admissions pipeline',href:'/director/admissions-pipeline',icon:UserRoundPlus,legacy:['director-admissions','admissions']},
    {id:'fee-collection',label:'Fee collection',href:'/director/fee-collection',icon:WalletCards,legacy:['director-fees']},
    {id:'sports',label:'Sports & PE',href:'/director/sports',icon:Trophy,legacy:[]},
    {id:'facilities',label:'Facilities & stores',href:'/director/facilities',icon:Wrench,legacy:[]},
    {id:'transport-incidents',label:'Transport incidents',href:'/director/transport-incidents',icon:TriangleAlert,legacy:[]},
    {id:'medical-room',label:'Medical room',href:'/director/medical-room',icon:Activity,legacy:[]},
    {id:'counselling-trends',label:'Counselling trends',href:'/director/counselling-trends',icon:MessageCircle,legacy:[]},
  ]},
  {items:[
    {id:'approvals-inbox',label:'Approvals inbox',href:'/director/approvals-inbox',icon:Inbox,legacy:['approvals-inbox','approvals']},
    {id:'department-notices',label:'Department inbox',href:'/director/department-notices',icon:Megaphone,legacy:[]},
    {id:'my-leave',label:'My leave',href:'/director/my-leave',icon:CalendarDays,legacy:[]},
    {id:'my-payslips',label:'My payslips',href:'/director/my-payslips',icon:FileText,legacy:[]},
  ]},
] as const satisfies readonly DirectorGroup[];

export const directorPages = directorGroups.flatMap<(typeof directorGroups)[number]['items'][number]>(group=>group.items);

export function legacyDirectorPage(section:string) {
  return directorPages.find(item => (item.legacy as readonly string[]).includes(section));
}
