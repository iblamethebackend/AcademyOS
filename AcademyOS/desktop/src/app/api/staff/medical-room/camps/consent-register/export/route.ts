import type {NextRequest} from 'next/server';
import {quoteCsvText} from '@/shared/lib/csv';
import {medicalRecordKey} from '@/features/medical/lib/medical-room';
import {registerConsentLabels,consentCsvFilename,type ConsentStatus} from '@/features/medical/lib/medical-camps';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

type ExportRow={name:string;reference:string;status:ConsentStatus};

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,camp}=await request.json().catch(()=>null)??{};
  if(typeof workspaceId!=='string'||!workspaceIdPattern.test(workspaceId)||!medicalRecordKey(campus)||
    typeof camp!=='string'||!workspaceIdPattern.test(camp))
    return academicReply({error:'Choose a valid campus and vaccination camp.'},400);
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_export_medical_camp_consent',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_camp:camp,
    });
    if(error?.code==='42501')return academicReply({error:'This camp is outside your assigned access.'},403);
    if(error?.code==='40001')return academicReply({error:error.message},409);
    if(error||!Array.isArray(data))throw new Error('Consent export unavailable');
    const rows=[['Student name','Admission number','Consent status'],
      ...data.map((r:ExportRow)=>[r.name,r.reference,registerConsentLabels[r.status]])];
    const csv='\ufeff'+rows.map(row=>row.map(quoteCsvText).join(',')).join('\r\n')+'\r\n';
    return new Response(csv,{headers:{
      'Content-Type':'text/csv; charset=utf-8',
      'Content-Disposition':'attachment; filename="'+consentCsvFilename(camp)+'"',
      'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    }});
  } catch {return academicReply({error:'The consent register could not be exported. Try again shortly.'},503)}
}
