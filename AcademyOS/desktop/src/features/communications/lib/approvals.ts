import type {AdmissionSiblingStatus} from '@/features/admissions/lib/admission-sibling-priority';

export const approvalWorkflows = {certificate:'Certificates',report:'Report cards'} as const;
export type ApprovalWorkflow = keyof typeof approvalWorkflows;
export const approvalRoles = {principal:'Principal',director:'Director'} as const;
export type ApprovalView = keyof typeof approvalRoles;
export type ApprovalRole = typeof approvalRoles[ApprovalView];
export const approvalTabs = {pending:'Pending',overdue:'Overdue',history:'History'} as const;
export type ApprovalTab = keyof typeof approvalTabs;
export const approvalActions = {
  certificate:['approve','decline'],report:['publish','return','withdraw'],admission_offer:['approve','decline'],
} as const;
export type ReviewWorkflow = keyof typeof approvalActions;
export type ApprovalAction = typeof approvalActions[ReviewWorkflow][number];
export const approvalActionLabels:Record<ApprovalAction,string> = {
  approve:'Approve certificate',decline:'Decline certificate',publish:'Publish report cards',
  return:'Return for changes',withdraw:'Withdraw report cards',
};
export const approvalHistoryLabels:Record<ApprovalAction|'route',string> = {
  approve:'Approved',decline:'Declined',publish:'Published',return:'Returned for changes',withdraw:'Withdrawn',route:'Routing changed',
};
export type ApprovalItem = {
  id:string;workflow:ReviewWorkflow;revision:number|null;title:string;subject:string;note:string|null;campus:string;at:string;
  overdue?:boolean;action?:ApprovalAction|'route';actorRole?:ApprovalRole|'School Admin';actorName?:string|null;
  targetId?:string|null;canWithdraw?:boolean;siblingPriority?:AdmissionSiblingStatus|null;
};
export type ApprovalQueue = {items:ApprovalItem[];hasMore:boolean;pending?:number;overdue?:number;campusMissing?:boolean;timezone:string};
export type ApprovalRouting = {campuses:{id:string;name:string}[];rules:{
  campus_id:string;workflow:ApprovalWorkflow;reviewer:ApprovalRole;revision:number;
}[]};

export function approvalReasonRequired(action:ApprovalAction) {
  return action==='decline' || action==='return' || action==='withdraw';
}
