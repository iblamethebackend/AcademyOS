import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {feePage} from '@/features/finance/lib/fees';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {feeError} from '@/features/finance/server/fee-response';
import {addTestCheckoutStatus,createTestOrder,razorpayTestSettings} from '@/features/finance/server/razorpay-test';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

async function guardianFeesAccess(link:string) {
  const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
  const email = familyEmail(user?.email);
  if (authError || !user?.email_confirmed_at || !email)
    return {failure:academicReply({error:'Sign in with a verified email to see fees.'},401)} as const;
  const [access] = await readFamilyLinks(user,link);
  if (!access?.choice.student || access.link.role!=='guardian')
    return {failure:academicReply({error:'This fee statement is unavailable for your account.'},404)} as const;
  return {access,identity:{p_link:link,p_user:user.id,p_email:email,p_revision:access.revision}} as const;
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const link = params.get('link') ?? '';
  const page = feePage(params);
  if (!workspaceIdPattern.test(link) || page===null) return academicReply({error:'Choose a valid guardian link.'},400);
  try {
    const scope = await guardianFeesAccess(link);
    if (scope.failure) return scope.failure;
    const {data,error} = await adminSupabase().rpc('academyos_guardian_fees',{
      ...scope.identity,p_today:academicToday(scope.access.state),p_zone:academicTimezone(scope.access.state),p_page:page,
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This fee statement is unavailable for your account.'},404);
    if (razorpayTestSettings()?.workspace!==scope.access.link.workspace_id) return academicReply(data);
    return academicReply({...await addTestCheckoutStatus(data,false),testCheckout:true});
  } catch (error) {
    return feeError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const settings = razorpayTestSettings();
  if (!settings) return academicReply({error:'Test payments are unavailable.'},404);
  const {link,chargeId} = await request.json().catch(()=>null) ?? {};
  if (typeof link!=='string' || !workspaceIdPattern.test(link) ||
      typeof chargeId!=='string' || !workspaceIdPattern.test(chargeId))
    return academicReply({error:'Choose a valid fee charge.'},400);

  try {
    const scope = await guardianFeesAccess(link);
    if (scope.failure) return scope.failure;
    if (scope.access.link.workspace_id!==settings.workspace)
      return academicReply({error:'Test payments are unavailable for this school.'},404);
    const attempt = crypto.randomUUID();
    const admin = adminSupabase();
    const {data,error} = await admin.rpc('academyos_reserve_razorpay_test_order',{
      ...scope.identity,p_workspace:settings.workspace,p_charge:chargeId,p_attempt:attempt,
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This fee charge is unavailable for your account.'},404);
    if (data.status==='ready') return academicReply({key:settings.key,orderId:data.orderId,amount:data.amount});
    if (data.status==='below_minimum')
      return academicReply({error:'The outstanding balance must be at least ₹1 for a test payment.'},409);
    if (data.status==='review')
      return academicReply({error:'Finance is reviewing a test payment for this charge.'},409);
    if (data.status==='changed')
      return academicReply({error:'The balance changed after checkout opened. Ask your school’s Finance team for help.'},409);
    if (data.status==='creating') return academicReply({error:'Checkout is being prepared. Try again shortly.'},409);
    if (data.status!=='create') throw new Error('Unexpected test checkout state.');

    const orderId = await createTestOrder(settings.key,settings.secret,attempt,data.amount);
    const {data:stored,error:storeError} = await admin.from('academyos_razorpay_test_orders')
      .update({provider_order:orderId,status:'ready'}).eq('id',attempt).eq('status','creating').select('id').maybeSingle();
    if (storeError || !stored) throw storeError ?? new Error('Test checkout reservation expired.');
    return academicReply({key:settings.key,orderId,amount:data.amount});
  } catch (error) {
    return feeError(error);
  }
}
