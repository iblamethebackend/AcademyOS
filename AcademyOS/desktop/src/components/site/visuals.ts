import {
  BadgeIndianRupee, BookOpen, Building2, ClipboardList, FileCheck2, FileText, GraduationCap, KeyRound, LockKeyhole,
  MessagesSquare, Receipt, Scale, School, ScrollText, ShieldCheck, Sparkles, Truck, Users, type LucideIcon,
} from 'lucide-react';
import {dockModules} from '../landing/home/content';

type Visual = {icon: LucideIcon; tint: [string, string]; shot?: {image: string; alt: string}};

/** App icon, tint and real dashboard capture for each product module page. */
export const productVisuals: Record<string, Visual> = {
  school: {icon: School, tint: ['#7d7aff', '#5856d6'], shot: {image: 'director', alt: 'AcademyOS director dashboard showing enrolment, attendance and syllabus delivery across three campuses'}},
  students: {icon: Users, tint: ['#5ac8fa', '#007aff'], shot: {image: 'principal', alt: 'AcademyOS principal dashboard showing campus attendance, class coverage and teacher absences'}},
  learning: {icon: GraduationCap, tint: ['#ff6482', '#ff2d55'], shot: {image: 'class-teacher', alt: 'AcademyOS class teacher dashboard with the Grade 8A attendance register and family queries'}},
  operations: {icon: BadgeIndianRupee, tint: ['#30d158', '#1f9d55'], shot: {image: 'finance', alt: 'AcademyOS finance dashboard with monthly collections, outstanding dues and a reconciliation table in rupees'}},
  'campus-life': {icon: Building2, tint: ['#ffb340', '#f28c00']},
  community: {icon: MessagesSquare, tint: ['#0a84ff', '#0060df'], shot: {image: 'guardian', alt: 'AcademyOS family home showing a child’s attendance, the next fee instalment and an upcoming parent meeting'}},
};

/** Dock apps (from the homepage) that belong to each product page. */
export function appsFor(productPath: string) {
  return dockModules.flat().filter(module => module.href === '/' + productPath);
}

/** Workspace pages: capture, live preview dashboard and availability. */
export const workspaceVisuals: Record<string, {preview: string; status: 'available' | 'planned'; shot?: {image: string; alt: string}}> = {
  director: {preview: 'director', status: 'available', shot: productVisuals.school.shot},
  teacher: {preview: 'class-teacher', status: 'available', shot: productVisuals.learning.shot},
  staff: {preview: 'school-office', status: 'available', shot: productVisuals.operations.shot},
  families: {preview: 'guardian', status: 'planned', shot: productVisuals.community.shot},
  students: {preview: 'student', status: 'planned'},
};

/** Trust centre grouping and icons. */
export const trustGroups: {label: string; slugs: string[]}[] = [
  {label: 'Policies', slugs: ['privacy', 'terms', 'refunds', 'delivery']},
  {label: 'Data protection', slugs: ['dpa', 'dpdp']},
  {label: 'Security and assurance', slugs: ['security', 'soc2-readiness', 'ai-transparency']},
];
export const trustIcons: Record<string, Visual> = {
  privacy: {icon: LockKeyhole, tint: ['#64d2ff', '#0a84ff']},
  terms: {icon: Scale, tint: ['#98989d', '#636366']},
  refunds: {icon: Receipt, tint: ['#30d158', '#1f9d55']},
  delivery: {icon: Truck, tint: ['#ffb340', '#ff9500']},
  dpa: {icon: FileText, tint: ['#7d7aff', '#5856d6']},
  dpdp: {icon: ClipboardList, tint: ['#5ac8fa', '#007aff']},
  'ai-transparency': {icon: Sparkles, tint: ['#da8fff', '#af52de']},
  'soc2-readiness': {icon: FileCheck2, tint: ['#66d4cf', '#00a5a0']},
  security: {icon: KeyRound, tint: ['#ff9f0a', '#ff6b00']},
};
export const guideIcon: Visual = {icon: BookOpen, tint: ['#ff9f0a', '#ff6b00']};
export const legalIcon: Visual = {icon: ShieldCheck, tint: ['#30d158', '#248a3d']};
export const reportIcon: Visual = {icon: ScrollText, tint: ['#7d7aff', '#5856d6']};
