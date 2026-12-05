import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {razorpayTestSettings,testCapture,validTestWebhook} from '@/features/finance/server/razorpay-test';

export const runtime = 'nodejs';

export async function POST(request:Request) {
  const settings = razorpayTestSettings();
  if (!settings) return academicReply({error:'Test payments are unavailable.'},404);
  if (Number(request.headers.get('content-length'))>65536)
    return academicReply({error:'Webhook payload is too large.'},413);

  const buffer = await request.arrayBuffer().catch(()=>null);
  if (!buffer) return academicReply({error:'Invalid webhook body.'},400);
  if (buffer.byteLength>65536) return academicReply({error:'Webhook payload is too large.'},413);
  const raw = Buffer.from(buffer);
  if (!validTestWebhook(raw,request.headers.get('x-razorpay-signature'),settings.webhookSecret))
    return academicReply({error:'Invalid webhook signature.'},401);

  let body;
  try {body = JSON.parse(raw.toString('utf8'))} catch {
    return academicReply({error:'Invalid webhook body.'},400);
  }
  if (body?.event!=='payment.captured') return academicReply({received:true});
  const capture = testCapture(body);
  // Other uses of the same Razorpay test instance can report captures without an order.
  if (!capture && body?.payload?.payment?.entity?.order_id===null) return academicReply({received:true});
  if (!capture) return academicReply({error:'Invalid payment capture.'},400);

  try {
    const {error} = await adminSupabase().rpc('academyos_post_razorpay_test_capture',{
      p_workspace:settings.workspace,p_order:capture.order,p_payment:capture.payment,p_amount:capture.amount,
      p_currency:capture.currency,p_method:capture.method,
    });
    if (!error) return academicReply({received:true});
  } catch {
    // A non-2xx response lets Razorpay retry when the ledger is temporarily unavailable.
  }
  return academicReply({error:'Payment capture could not be stored. Retry delivery.'},503);
}
