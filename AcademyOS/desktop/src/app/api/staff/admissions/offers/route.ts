import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {admissionOfferActions,admissionOfferNumber,type AdmissionOfferAction,type IssuedAdmissionOffer} from '@/features/admissions/lib/admission-offers';
import {buildAdmissionOfferPdf} from '@/features/admissions/server/admission-offer-pdf';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export const runtime = 'nodejs';
const pageSize = 20;

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error))
    return academicReply({error:'Offer letters are waiting for the school database update.'},503);
  return academicReply({error:'Offer letters could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const admission = params.get('admission');
  const page = Number(params.get('page') ?? '0');
  if (!workspaceIdPattern.test(workspaceId) || (admission!==null && !workspaceIdPattern.test(admission)) ||
      !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid offer letter or register page.'},400);
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const offers = scope.admin.from('academyos_admission_offers')
      .select('admission_id,serial,issued_on,document')
      .eq('workspace_id',workspaceId).eq('status','issued');

    if (admission!==null) {
      const {data,error} = await offers.eq('admission_id',admission).maybeSingle();
      if (error) return failure(error);
      if (!data) return academicReply({error:'No issued offer letter was found.'},404);
      const offer = data as IssuedAdmissionOffer;
      const pdf = await buildAdmissionOfferPdf(offer);
      return new Response(pdf,{headers:{
        'Content-Type':'application/pdf',
        'Content-Disposition':`inline; filename="${admissionOfferNumber(offer.serial)}.pdf"`,
        'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff',
      }});
    }

    const {data,error} = await offers.order('serial',{ascending:false}).range(page*pageSize,page*pageSize+pageSize);
    if (error) return failure(error);
    const records = ((data ?? []) as IssuedAdmissionOffer[]).slice(0,pageSize).map(({
      document:{student,grade,campus,issuer},...offer
    })=>({...offer,student,grade,campus,issuer}));
    return academicReply({records,hasMore:(data?.length ?? 0)>pageSize && page<10000});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,revision,action,values} = (await request.json().catch(()=>null)) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof id!=='string' || !workspaceIdPattern.test(id) || !Number.isInteger(revision) ||
      revision<1 || revision>2147483646 || !admissionOfferActions.includes(action as AdmissionOfferAction))
    return academicReply({error:'Choose a valid offer action.'},400);
  const campusId = typeof values?.campusId==='string' ? values.campusId.trim() : '';
  const reason = typeof values?.reason==='string' ? values.reason.trim() : '';
  if (campusId.length>64 || campusId.includes('\0') || reason.includes('\0') || reason.length>300 ||
      (action==='request_exception' && (!campusId || reason.length<5)))
    return academicReply({error:'Choose a campus and explain the exception in 5 to 300 characters.'},400);
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_save_admission_offer',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_admission:id,p_revision:revision,
      p_actor:scope.userId,p_member:scope.memberId,p_action:action,p_timezone:academicTimezone(scope.state),
      p_values:{campusId,reason,standard:values?.standard==='true'},
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
