import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {FeeStatement} from '@/features/finance/lib/fees';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {adminSupabase} from '@/server/supabase/admin';

const orderIdPattern = /^order_[a-zA-Z0-9]{1,48}$/;
const paymentIdPattern = /^pay_[a-zA-Z0-9]{1,48}$/;

export function razorpayTestSettings() {
  const workspace = process.env.ACADEMYOS_RAZORPAY_TEST_WORKSPACE_ID ?? '';
  const key = process.env.RAZORPAY_TEST_KEY_ID ?? '';
  const secret = process.env.RAZORPAY_TEST_KEY_SECRET;
  const webhookSecret = process.env.RAZORPAY_TEST_WEBHOOK_SECRET;
  if (process.env.VERCEL_ENV==='production' || !workspaceIdPattern.test(workspace) ||
      !/^rzp_test_[a-zA-Z0-9]+$/.test(key) || !secret || !webhookSecret) return null;
  return {workspace,key,secret,webhookSecret};
}

export async function createTestOrder(key:string,secret:string,attempt:string,amount:number) {
  const response = await fetch('https://api.razorpay.com/v1/orders',{
    method:'POST',
    headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},
    body:JSON.stringify({amount,currency:'INR',receipt:attempt,partial_payment:false}),
    cache:'no-store',
    signal:AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Razorpay test order was unavailable.');
  const order = await response.json();
  if (typeof order?.id!=='string' || !orderIdPattern.test(order.id) || order.currency!=='INR' ||
      order.amount!==amount || order.receipt!==attempt || order.status!=='created') {
    throw new Error('Unexpected Razorpay test order.');
  }
  return order.id as string;
}

export function validTestWebhook(raw:Buffer,signature:string|null,secret:string) {
  if (!signature || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256',secret).update(raw).digest();
  return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}

export function testCapture(event:unknown) {
  const {payload} = event as {payload?:{payment?:{entity?:Record<string,unknown>}}};
  const payment = payload?.payment?.entity;
  if (!payment) return null;
  const {status,captured,order_id,id,amount,currency,method} = payment;
  if (status!=='captured' || captured!==true || typeof order_id!=='string' || !orderIdPattern.test(order_id) ||
      typeof id!=='string' || !paymentIdPattern.test(id) || typeof amount!=='number' ||
      !Number.isInteger(amount) || amount<1 || amount>2147483647 ||
      typeof currency!=='string' || !/^[A-Z]{3}$/.test(currency) ||
      typeof method!=='string' || !/^[a-z_]{2,32}$/.test(method)) return null;
  return {order:order_id,payment:id,amount,currency,method};
}

export async function addTestCheckoutStatus(statement:FeeStatement,staff:boolean) {
  if (!statement.charges.length) return statement;
  const {data,error} = await adminSupabase().from('academyos_razorpay_test_orders')
    .select('charge_id,provider_payment,capture_amount,capture_currency')
    .eq('status','review').in('charge_id',statement.charges.map(charge=>charge.id));
  if (error) throw error;
  const reviews = new Map((data ?? []).map(row=>[row.charge_id,row]));
  return {...statement,charges:statement.charges.map(charge=>{
    const review = reviews.get(charge.id);
    if (!review) return charge;
    return {...charge,testPaymentReview:staff
      ? {payment:review.provider_payment,amount:review.capture_amount,currency:review.capture_currency}
      : true};
  })};
}
