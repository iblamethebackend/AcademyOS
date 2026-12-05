'use client';

import Link from 'next/link';
import {useId,useState,type ComponentPropsWithoutRef,type CSSProperties,type PointerEvent,type ReactNode} from 'react';
import {DashIcon} from '@/shared/ui/dashboard-icons';
import './pricing-section.css';

export type BillingCycle='monthly'|'annually';
export type PricingPlan={
 id:string;
 name:string;
 description:string;
 price:Record<BillingCycle,number>|string;
 accent?:string;
 featured?:boolean;
 badge?:string;
 cta:{label:string;href:string};
 features:{label:string;icon?:ReactNode}[];
};

type PricingSectionProps=Omit<ComponentPropsWithoutRef<'section'>,'title'>&{
 title:ReactNode;
 description?:ReactNode;
 plans:PricingPlan[];
 footnote?:ReactNode;
 currency?:string;
 onBillingChange?:(billing:BillingCycle)=>void;
};

const billingLabels={monthly:'Monthly',annually:'Annually'} as const;

function moveSpotlight(event:PointerEvent<HTMLElement>){
 if(event.pointerType!=='mouse')return;
 const card=event.currentTarget;
 const rect=card.getBoundingClientRect();
 card.style.setProperty('--spot-x',`${event.clientX-rect.left}px`);
 card.style.setProperty('--spot-y',`${event.clientY-rect.top}px`);
}

// Adapted from VengeanceUI's MIT-licensed Pricing Section for AcademyOS's CSS and plan data.
export function PricingSection({title,description,plans,footnote,currency='INR',onBillingChange,className='',...sectionProps}:PricingSectionProps){
 const id=useId();
 const [billing,setBilling]=useState<BillingCycle>('monthly');
 const hasPublishedRates=plans.some(plan=>typeof plan.price==='object');
 const amount=new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:2,minimumFractionDigits:0});

 return <section {...sectionProps} aria-labelledby={id} className={`pricing-section ${className}`}>
  <header className="pricing-heading">
   <h2 id={id}>{title}</h2>
   {description&&<p>{description}</p>}
  </header>
  {hasPublishedRates&&<fieldset className="pricing-billing">
   <legend className="pricing-sr">Billing cycle</legend>
   {(Object.keys(billingLabels) as BillingCycle[]).map(cycle=><label key={cycle}>
    <input className="pricing-sr" type="radio" name={id+'-billing'} checked={billing===cycle} onChange={()=>{
     setBilling(cycle);
     onBillingChange?.(cycle);
    }}/>
    <span>{billingLabels[cycle]}</span>
   </label>)}
  </fieldset>}
  <div className="pricing-grid">
   {plans.map(plan=><article className="pricing-card" key={plan.id} data-featured={plan.featured||undefined}
    style={plan.accent?{'--plan-accent':plan.accent} as CSSProperties:undefined} onPointerMove={moveSpotlight}>
    <div className="pricing-card-top">
     <span className="pricing-plan-mark" aria-hidden="true"><DashIcon name={plan.featured?'spark':'building'} size={19}/></span>
     {plan.badge&&<span className="pricing-plan-badge">{plan.badge}</span>}
    </div>
    <h3>{plan.name}</h3>
    <p>{plan.description}</p>
    <div className="pricing-price" aria-live={hasPublishedRates?'polite':undefined}>
     {typeof plan.price==='string'?<strong>{plan.price}</strong>:<>
      <strong>{amount.format(plan.price[billing])}</strong>
      <small>per month, billed {billing}</small>
     </>}
    </div>
    <Link className="pricing-cta" href={plan.cta.href} aria-label={plan.cta.label+' about '+plan.name}>
     {plan.cta.label}<DashIcon name="arrow" size={16}/>
    </Link>
    <ul className="pricing-features">
     {plan.features.map(feature=><li key={feature.label}>
      <span aria-hidden="true">{feature.icon??<DashIcon name="check" size={15}/>}</span>{feature.label}
     </li>)}
    </ul>
   </article>)}
  </div>
  {footnote&&<p className="pricing-footnote">{footnote}</p>}
 </section>;
}
