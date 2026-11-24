import {auth} from '@clerk/nextjs/server';
import {NextRequest,NextResponse} from 'next/server';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/lib/clerk-account';
import {invitationIdValid} from '@/lib/invitations';
import {signupsPaused} from '@/lib/signup-availability';

export async function GET(request:NextRequest) {
 if(clerkAccountMode()!=='connected'||!clerkAccountConfigured()||signupsPaused)return new Response(null,{status:404});
 const code=request.nextUrl.searchParams.get('code');
 if(!invitationIdValid(code))return new Response(null,{status:400});
 const {userId}=await auth();
 const response=new NextResponse(null,{status:303,headers:{Location:userId?clerkAccount.complete:clerkAccount.signIn,'Cache-Control':'private, no-store'}});
 response.cookies.set('academyos-clerk-invitation',code,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:1800});
 return response;
}
