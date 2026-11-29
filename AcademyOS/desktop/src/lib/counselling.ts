export const counsellorRole = 'Counsellor';
export const counsellingViews = ['today', 'followups', 'referrals', 'upcoming', 'past', 'caseload'] as const;
export type CounsellingView = typeof counsellingViews[number];
export type ReferralStatus = 'pending' | 'accepted' | 'closed';

export type CounsellingReferral = {
  id: string;
  studentName: string;
  status: ReferralStatus;
  createdAt: string;
};
export type CounsellingReferralDetail = CounsellingReferral & {reason: string; teacherName: string | null};
export type CounsellingSession = {
  id: string;
  studentName: string;
  sessionOn: string;
  startsAt: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  followUpOn: string | null;
  followUpDone: boolean;
  revision: number;
};
export type CounsellingSessionDetail = CounsellingSession & {notes: string};
export type CounsellingCase = {id: string; studentName: string; campusId: string; reference: string | null};
export type CounsellingPage<T> = {records: T[]; hasMore: boolean};
export type CounsellingDashboard<T> = CounsellingPage<T> & {
  date: string;
  counts: {today: number; followups: number; referrals: number};
};
export type TeacherReferralsPage = CounsellingPage<CounsellingReferral> & {
  counsellors: {id: string; name: string}[];
};
