'use client';

import {useEffect,useRef,useState} from 'react';
import {academicRequest} from '@/shared/hooks/use-academic-resource';

type TestOrder = {key:string;orderId:string;amount:number};
type Checkout = {open:()=>void;close:()=>void};
type Razorpay = new(options:{
  key:string;order_id:string;amount:number;currency:'INR';name:string;description:string;
  handler:()=>void;modal:{ondismiss:()=>void};
  config:{display:{blocks:Record<string,{name:string;instruments:{method:string}[]}>;
    sequence:string[];preferences:{show_default_blocks:boolean}}};
})=>Checkout;

let loadingScript:Promise<Razorpay>|undefined;

function loadCheckout() {
  const browser = window as Window & {Razorpay?:Razorpay};
  if (browser.Razorpay) return Promise.resolve(browser.Razorpay);
  if (!loadingScript) loadingScript = new Promise<Razorpay>((resolve,reject)=>{
    const script = document.createElement('script');
    function failed() {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error('Razorpay checkout could not load. Try again.'));
    }
    const timeout = window.setTimeout(failed,12000);
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onerror = failed;
    script.onload = ()=>{
      window.clearTimeout(timeout);
      if (browser.Razorpay) resolve(browser.Razorpay);
      else failed();
    };
    document.head.appendChild(script);
  }).catch(error=>{loadingScript=undefined;throw error});
  return loadingScript;
}

export function RazorpayTestButton({link,chargeId,refresh}:{link:string;chargeId:string;refresh:()=>void}) {
  const [status,setStatus] = useState<'idle'|'opening'|'submitted'>('idle');
  const [error,setError] = useState('');
  const active = useRef<AbortController|null>(null);
  const checkout = useRef<Checkout|null>(null);

  useEffect(()=>()=>{
    active.current?.abort();
    checkout.current?.close();
  },[]);

  useEffect(()=>{
    if (status!=='submitted') return;
    const checks = [1500,4000,9000].map(delay=>window.setTimeout(refresh,delay));
    return ()=>checks.forEach(timer=>window.clearTimeout(timer));
  },[status,refresh]);

  async function pay() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus('opening');
    setError('');
    try {
      const Razorpay = await loadCheckout();
      if (controller.signal.aborted) return;
      const order = await academicRequest<TestOrder>('/api/family/fees',{
        method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({link,chargeId}),
      });
      if (controller.signal.aborted) return;
      checkout.current = new Razorpay({
        key:order.key,order_id:order.orderId,amount:order.amount,currency:'INR',
        name:'AcademyOS',description:'School fee test payment',
        config:{display:{
          blocks:{upi:{name:'UPI',instruments:[{method:'upi'}]}},
          sequence:['block.upi'],preferences:{show_default_blocks:false},
        }},
        handler:()=>{
          if (controller.signal.aborted) return;
          checkout.current=null;
          setStatus('submitted');
          refresh();
        },
        modal:{ondismiss:()=>{
          if (controller.signal.aborted) return;
          checkout.current=null;
          active.current=null;
          setStatus(current=>current==='opening'?'idle':current);
          refresh();
        }},
      });
      checkout.current.open();
    } catch (caught) {
      if (controller.signal.aborted) return;
      checkout.current=null;
      active.current=null;
      setStatus('idle');
      setError(caught instanceof Error ? caught.message : 'Checkout could not open. Try again.');
    }
  }

  return <div className="fee-test-payment">
    {status==='submitted' ? <>
      <p role="status">Waiting for Razorpay to confirm this test payment.</p>
      <button className="text-button" type="button" onClick={refresh}>Check payment status</button>
    </> : <button className="button" type="button" onClick={pay} disabled={status==='opening'}>
      {status==='opening'?'Opening checkout…':'Test UPI payment'}
    </button>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
