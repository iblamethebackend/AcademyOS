export function staffDestination(role:string){if(role==='Director')return '/director';return role==='Teacher'?'/teacher':'/staff'}

export type WorkspaceOption = {
 workspaceId:string;
 school:string;
 destination:string;
 role:string;
 kind:'owner'|'staff'|'family'|'platform';
};

export type PendingSchoolInvite = {
 id:string;
 school:string;
 role:string;
 kind:'staff'|'family';
};

export function accountRouting(verified:boolean,options:WorkspaceOption[],invites:PendingSchoolInvite[],code?:string,pendingReview=false) {
 if(!verified)return {kind:'sign-in'} as const;
 if(options.length===1&&!code)return {kind:'workspace',option:options[0]} as const;
 if(options.length)return {kind:'picker',options} as const;
 if(invites.length)return {kind:'invitation',invites} as const;
 if(pendingReview&&!code)return {kind:'pending-approval'} as const;
 return {kind:'purpose'} as const;
}
