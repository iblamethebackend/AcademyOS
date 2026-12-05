import type {NextRequest} from 'next/server';
import {certificateRoles,type CertificateStaffView} from '@/features/front-office/lib/certificates';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {certificateError,certificateScope,readCertificateQueue,writeCertificate} from '@/features/front-office/server/certificates';

function staffView(view:unknown): view is CertificateStaffView {
  return typeof view==='string' && Object.hasOwn(certificateRoles,view);
}

export async function GET(request:NextRequest) {
  const {searchParams} = request.nextUrl;
  const view = searchParams.get('view');
  if (!staffView(view)) return academicReply({error:'Choose a certificate workspace view.'},400);
  try {
    const access = await certificateScope(searchParams.get('workspaceId') ?? '',view);
    return access.failure ?? await readCertificateQueue(request,access.scope);
  } catch (error) {
    return certificateError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if (!staffView(body?.view) || typeof body.workspaceId!=='string')
    return academicReply({error:'Choose a certificate workspace view.'},400);
  try {
    const access = await certificateScope(body.workspaceId,body.view);
    return access.failure ?? await writeCertificate(access.scope,body);
  } catch (error) {
    return certificateError(error);
  }
}
