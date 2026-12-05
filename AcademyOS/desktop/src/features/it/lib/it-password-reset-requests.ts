export const passwordResetReasons = {
  forgot_password:'Forgot password',
  reset_email_missing:'Reset email didn’t arrive',
  other:'Other password reset issue',
} as const;

export const passwordResetOutcomes = {
  instructions_provided:'Reset instructions provided',
  referred:'Referred to the account administrator',
  no_reset_needed:'No reset needed',
} as const;

export const passwordResetFilters = {open:'Open requests',resolved:'Resolved requests'} as const;

export type PasswordResetRequest = {
  id:string;
  campusId:string;
  campusName:string;
  reason:keyof typeof passwordResetReasons;
  createdAt:string;
  reviewedAt:string|null;
  resolvedAt:string|null;
  outcome:keyof typeof passwordResetOutcomes|null;
};

export type PasswordResetReview = PasswordResetRequest & {
  requesterName:string;
  requesterEmail:string;
};

export type PasswordResetPage<T extends PasswordResetRequest = PasswordResetRequest> = {
  campuses:{id:string;name:string}[];
  records:T[];
  pending:number;
  hasMore:boolean;
  timezone:string;
};
