import type {ReactNode} from 'react';
import {Check} from 'lucide-react';
import './mac-stepper.css';

export function MacStepper({steps,current,label,renderLabel}:{
 steps:readonly string[];
 current:number;
 label:string;
 renderLabel?:(step:string,index:number)=>ReactNode;
}){
 return <div className="mac-stepper">
  <ol role="list" aria-label={label}>
   {steps.map((step,index)=><li key={step} data-reached={index<=current} data-complete={index<current}
    aria-current={index===current?'step':undefined}>
    <span className="mac-stepper-node" aria-hidden="true">{index<current?<Check size={12} strokeWidth={2.4}/>:index+1}</span>
    <span className="mac-stepper-label">
     {renderLabel
      ?<><span className="mac-stepper-desktop-label">{renderLabel(step,index)}</span><span className="mac-stepper-compact-label">{step}</span></>
      :step}
     {index<current&&<span className="mac-stepper-announcement"> completed</span>}
    </span>
   </li>)}
  </ol>
  <p className="mac-stepper-summary" aria-hidden="true">Step {current+1} of {steps.length} · {steps[current]}</p>
  <span className="mac-stepper-announcement" role="status">Step {current+1} of {steps.length}. {steps[current]}</span>
 </div>;
}
