'use client';

import {useAcademicResource} from '@/shared/hooks/use-academic-resource';

type Review={id:string;email:string;invitedEmail:string;role:string};

export function InvitationReviews({workspaceId}:{workspaceId:string}) {
 const {data,error,loading,reload}=useAcademicResource<{requests:Review[]}>(
  '/api/invitations/reviews?'+new URLSearchParams({workspaceId}),
 );
 return <section className="people-results" aria-labelledby="invite-reviews-title">
  <div className="people-tools"><h2 id="invite-reviews-title">Invite requests to review</h2></div>
  {loading?<p role="status">Checking invite requests…</p>:error?<p role="alert">{error} <button className="text-button" onClick={reload}>Retry</button></p>:
   data?.requests.length?<>
    <p>Verify the requester with your school. To approve access, revoke the old invitation and issue a new one to their verified email.</p>
    <ul className="family-list">
     {data.requests.map(request=><li key={request.id} className="family-link-row">
      <div><strong>{request.email}</strong><small>Originally sent to {request.invitedEmail} · {request.role}</small></div>
     </li>)}
    </ul>
   </>:<p>No invite requests are waiting for review.</p>}
 </section>;
}
