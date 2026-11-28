import {PricingSection,type PricingPlan} from '../ui/pricing-section';
import {plans} from './homepage-content';
import {schoolInquiryRecipient} from '@/lib/school-inquiry-contact';

const salesEmail=process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim()||schoolInquiryRecipient;
const schoolPlans:PricingPlan[]=plans.map(({id,name,description,includes,accent,recommended})=>({
 id,name,description,accent,
 price:'Contact sales',
 featured:recommended,
 badge:recommended?'Recommended':undefined,
 cta:{
  label:'Talk to our team',
  href:`mailto:${salesEmail}?subject=${encodeURIComponent('AcademyOS '+name+' plan')}`,
 },
 features:includes.map(label=>({label})),
}));

export function SchoolPricing({className,title='Find the right plan for your school'}:{className:string;title?:string}){
 return <PricingSection id="pricing" title={title} className={className} plans={schoolPlans}
  footnote="These are proposed plans. Confirm pricing, features, and terms with AcademyOS." />;
}
