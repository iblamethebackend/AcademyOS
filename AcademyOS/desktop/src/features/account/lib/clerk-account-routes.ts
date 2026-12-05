const complete = '/auth/clerk/complete';
export const clerkSessionEndedStatus = 'session-ended';

export const clerkAccount = {
 signIn: '/login',
 signUp: '/signup',
 complete,
 recover: `${complete}?status=${clerkSessionEndedStatus}`,
 session: '/auth/clerk/session',
};
