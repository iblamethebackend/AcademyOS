'use client';

import {useState} from 'react';

export function CostWorksheet() {
 const [quote,setQuote]=useState(''),[annual,setAnnual]=useState(false);
 const total=Number(quote)*(annual?12:1);
 const valid=quote.trim()!==''&&Number.isFinite(total)&&total>=0&&Number(quote)<=100000000;
 return <div className="os-budget"><div><h2>Compare a school quote</h2><p>Enter your own monthly quote to estimate the cost over a year.</p></div><div>
  <label>Monthly quote (INR)<input type="number" min="0" max="100000000" step="0.01" value={quote} onChange={e=>setQuote(e.target.value)} placeholder="Enter an amount"/></label>
  <div className="os-switch" role="group" aria-label="Budget period">{['Monthly','Annual'].map((n,i)=><button type="button" key={n} aria-pressed={annual===Boolean(i)} onClick={()=>setAnnual(Boolean(i))}>{n}</button>)}</div>
  <output>{valid?new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(total):'—'}</output></div></div>;
}
