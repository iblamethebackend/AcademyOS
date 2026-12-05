import type {NextRequest} from 'next/server';
import type {AdmissionIdCard,AdmissionIdCardStage} from '@/features/admissions/lib/admissions-id-card';
import {certificateSerial} from '@/features/front-office/lib/certificates';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {certificateError} from '@/features/front-office/server/certificates';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

type CardResult = {available:false} | (
  Omit<Extract<AdmissionIdCard,{available:true}>,'card'|'canOpenRegister'> & {
    card:{id:string;status:Exclude<AdmissionIdCardStage,'approval'>|'requested';serial:number|null;issuedOn:string|null}|null;
  }
);

async function admissionCard(workspaceId:string,admissionId:string,submission?:{id:string;note:string}) {
  try {
    const scope = await academicScope(workspaceId,submission?'office':'admissions');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_admissions_id_card',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_admission:admissionId,p_request:submission?.id ?? null,p_note:submission?.note ?? null,
    });
    if (error?.code==='23505') {
      return academicReply({error:'A student ID card request or issued card already exists. Refresh the card status.'},409);
    }
    if (error?.code==='42501') {
      return academicReply({error:'An active assignment at this student’s campus is required.'},403);
    }
    if (error) return certificateError(error);
    const result = data as CardResult|null;
    if (!result) return academicReply({error:'This enrolled student is unavailable. Reload Admissions.'},404);
    if (!result.available) return academicReply(result);
    const {card,...prefill} = result;
    const response:AdmissionIdCard = {
      ...prefill,canOpenRegister:scope.staffRole==='Front office',
      card:card ? {
        id:card.id,stage:card.status==='requested'?'approval':card.status,
        serial:card.serial===null ? null : certificateSerial('id_card',card.serial),issuedOn:card.issuedOn,
      } : null,
    };
    return academicReply(response,submission?201:200);
  } catch (error) {
    return certificateError(error);
  }
}

export function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const admissionId = request.nextUrl.searchParams.get('admissionId') ?? '';
  if (!workspaceIdPattern.test(workspaceId) || !workspaceIdPattern.test(admissionId))
    return academicReply({error:'Choose an enrolled application.'},400);
  return admissionCard(workspaceId,admissionId);
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,admissionId,id,note} = (await request.json().catch(()=>null)) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof admissionId!=='string' || !workspaceIdPattern.test(admissionId) ||
      typeof id!=='string' || !workspaceIdPattern.test(id) ||
      typeof note!=='string' || note.includes('\0') || note.trim().length>300)
    return academicReply({error:'Choose an enrolled application and enter a note of up to 300 characters.'},400);
  return admissionCard(workspaceId,admissionId,{id,note:note.trim()});
}
