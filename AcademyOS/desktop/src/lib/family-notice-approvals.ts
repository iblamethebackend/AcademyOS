export const familyNoticeApprovalRoles = {office:'Front office',principal:'Principal',director:'Director'} as const;
export type FamilyNoticeApprovalView = keyof typeof familyNoticeApprovalRoles;
export type FamilyNoticeApprovalStatus = 'pending'|'published'|'declined';

export type FamilyNoticeApprovalRequest = {
  id:string; title:string; body:string; status:FamilyNoticeApprovalStatus;
  submitterName:string; submittedAt:string; reviewerName:string|null; reviewerRole:'Principal'|'Director'|null;
  decidedAt:string|null; decisionNote:string|null; canDecide:boolean;
};

export type FamilyNoticeApprovalPage = {
  canReview:boolean; hasMore:boolean; requests:FamilyNoticeApprovalRequest[]; timezone:string;
};
