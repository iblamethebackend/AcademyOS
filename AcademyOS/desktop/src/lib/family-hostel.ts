export type FamilyHostelLeave={
  status:'pending'|'approved'|'declined'|'expired'|'on_leave'|'overdue'|'returned';
  startsAt:string;
  expectedReturnAt:string;
  returnedAt:string|null;
};

export type FamilyHostelRollCall={
  date:string;
  status:'present'|'absent'|'on_leave'|'awaiting_recheck';
};

export type FamilyHostelBoarding={
  timezone:string;
  assignment:{campusName:string;roomName:string;bedLabel:string}|null;
  leave:FamilyHostelLeave|null;
  rollCall:FamilyHostelRollCall|null;
};
