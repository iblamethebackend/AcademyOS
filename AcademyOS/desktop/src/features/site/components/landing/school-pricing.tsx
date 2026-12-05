import {PricingSection,type PricingPlan} from '@/features/site/components/pricing-section';

/** Proposed plans. Rates are quoted per school, so no price is published here. */
const plans = [
 {id:'essential',name:'Essential',description:'The connected foundation for one campus.',accent:'#0a84ff',includes:['Admissions and student records','Attendance, timetable and gradebook','Homework and report cards','Parent and student access']},
 {id:'professional',name:'Professional',description:'Every team on one record.',accent:'#5856d6',recommended:true,includes:['Everything in Essential','Fees, ledgers and Razorpay collections','HR, leave and payroll','Approvals and school-wide reporting']},
 {id:'enterprise',name:'Enterprise',description:'For multi-campus schools and groups.',accent:'#8e8e93',includes:['Everything in Professional','Multi-campus oversight','Campus-specific permissions','Implementation planning']},
];

const schoolPlans:PricingPlan[]=plans.map(({id,name,description,includes,accent,recommended})=>({
 id,name,description,accent,
 price:'Quoted per school',
 featured:recommended,
 badge:recommended?'Recommended':undefined,
 cta:{label:'Book a demo',href:'/book-a-demo'},
 features:includes.map(label=>({label})),
}));

export function SchoolPricing({className,title='Plans for every size of school.'}:{className:string;title?:string}){
 return <PricingSection id="pricing" title={title} className={className} plans={schoolPlans}
  description="Pricing depends on your campuses and modules. We share a written quote after a short call."
  footnote="Plans shown are proposed. Final pricing, features and terms are confirmed in your quote." />;
}
