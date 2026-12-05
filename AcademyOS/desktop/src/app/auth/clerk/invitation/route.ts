import {NextResponse,type NextRequest} from 'next/server';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';

export async function GET(request:NextRequest) {
 const token=request.nextUrl.searchParams.get('code');
 const target=new URL('/auth/invite',request.url);
 if(invitationTokenValid(token))target.searchParams.set('code',token);
 return new NextResponse(null,{status:303,headers:{Location:target.pathname+target.search,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
