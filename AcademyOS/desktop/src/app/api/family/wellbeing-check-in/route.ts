import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {isWellbeingRating} from '@/features/counselling/lib/wellbeing';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {counsellingBody,counsellingDate,counsellingError} from '@/features/counselling/server/counselling';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

async function checkIn(link:string, input?:{weekOf:string;mood:unknown;schoolwork:unknown}) {
  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    const email = familyEmail(user?.email);
    if (authError || !user?.email_confirmed_at || !email)
      return academicReply({error:'Sign in with your verified student account.'},401);

    const {data,error} = await adminSupabase().rpc('academyos_student_wellbeing',{
      p_link:link,p_actor:user.id,p_email:email,p_week:input?.weekOf??null,
      p_mood:input?.mood??null,p_schoolwork:input?.schoolwork??null,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function GET(request:NextRequest) {
  const link = request.nextUrl.searchParams.get('link');
  return link && workspaceIdPattern.test(link)
    ? checkIn(link) : academicReply({error:'Choose a valid student account.'},400);
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {link,weekOf,mood,schoolwork} = await counsellingBody(request);
  if (typeof link!=='string' || !workspaceIdPattern.test(link) || !counsellingDate(weekOf)
    || !isWellbeingRating(mood) || !isWellbeingRating(schoolwork)) {
    return academicReply({error:'Choose one answer for each check-in question.'},400);
  }
  return checkIn(link,{weekOf,mood,schoolwork});
}
