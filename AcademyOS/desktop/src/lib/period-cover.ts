import type { Member } from './model';
import { operationalRoles, type WorkspaceRoleConfiguration } from './workspace-roles';

export type LinkedCoverAccount = {memberId:string;userId:string;email:string;invited:boolean};

export function eligibleCoverTeachers(state:WorkspaceRoleConfiguration,accounts:readonly LinkedCoverAccount[]) {
  const byMemberId = new Map(accounts.map(account=>[account.memberId,account]));
  return state.members.filter((member:Member)=>{
    const account = byMemberId.get(member.id);
    return account && member.email.toLowerCase() === account.email.toLowerCase() &&
      operationalRoles(state,member,account.userId,account.invited).includes('Teacher');
  }).map(({id,name})=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name));
}
