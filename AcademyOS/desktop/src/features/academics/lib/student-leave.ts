export const leaveTextLimit = 500;
export const earliestLeaveDate = '1900-01-01';
export const latestLeaveDate = '2100-12-31';

export type LeaveDecision = 'approved' | 'declined';
export type LeaveRequest = {
  id: string;
  studentName: string | null;
  startsOn: string;
  endsOn: string;
  reason: string;
  status: 'pending' | LeaveDecision;
  decisionNote: string | null;
};

export type LeaveRequestPage = {
  canRequest: boolean;
  requests: LeaveRequest[];
  hasMore: boolean;
};
