import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {certificateError,certificateScope,readCertificateQueue,writeCertificate} from '@/features/front-office/server/certificates';

export async function GET(request:NextRequest) {
  try {
    const access = await certificateScope(request.nextUrl.searchParams.get('link') ?? '','guardian');
    return access.failure ?? await readCertificateQueue(request,access.scope);
  } catch (error) {
    return certificateError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if (typeof body?.link!=='string') return academicReply({error:'Choose a linked student.'},400);
  try {
    const access = await certificateScope(body.link,'guardian');
    return access.failure ?? await writeCertificate(access.scope,body);
  } catch (error) {
    return certificateError(error);
  }
}
