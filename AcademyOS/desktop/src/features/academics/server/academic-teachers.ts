import 'server-only';
import {eligibleCoverTeachers,type LinkedCoverAccount} from '@/features/front-office/lib/period-cover';
import type {AcademicScope} from '@/server/tenancy/academic-scope';
import {ownedRosterMember} from '@/server/tenancy/staff';

export async function activeAcademicTeachers(scope:AcademicScope,workspaceId:string){
  const accounts:LinkedCoverAccount[] = [];
  // Page the accepted links to match schools with larger rosters.
  const limit = 500;
  for(let offset=0;;offset+=limit){
    const {data,error} = await scope.admin.from('academyos_invitations').select('member_id,user_id,email')
      .eq('workspace_id',workspaceId).eq('status','accepted').not('user_id','is',null)
      .order('member_id').range(offset,offset+limit-1);
    if(error)throw error;
    for(const item of data??[]) accounts.push({memberId:item.member_id,userId:item.user_id,email:item.email,invited:true});
    if((data?.length??0)<limit)break;
  }
  if(scope.state.roleAssignments?.some(item=>item?.userId===scope.ownerId&&item.roles?.includes('Teacher'))){
    const {data,error} = await scope.admin.auth.admin.getUserById(scope.ownerId);
    if(error)throw error;
    if(data.user?.email){
      const member = ownedRosterMember(scope.state,data.user.email);
      if(member)accounts.push({memberId:member.id,userId:scope.ownerId,email:data.user.email,invited:false});
    }
  }
  return eligibleCoverTeachers(scope.state,accounts);
}
