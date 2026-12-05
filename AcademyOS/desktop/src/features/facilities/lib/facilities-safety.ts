import type {FacilitiesCampus} from './facilities';

export const safetyKinds = {
  fire_drill:'Fire drill',
  cctv:'CCTV check',
  water_tank:'Water tank check',
} as const;

export type SafetyKind = keyof typeof safetyKinds;
export const safetyChecks: Record<SafetyKind,readonly {id:string;label:string}[]> = {
  fire_drill:[
    {id:'alarm',label:'Alarm heard in the areas involved'},
    {id:'routes',label:'Exits and evacuation routes clear'},
    {id:'assembly',label:'Assembly and headcount completed'},
  ],
  cctv:[
    {id:'coverage',label:'Cameras cover the intended areas'},
    {id:'recording',label:'Recording and playback work'},
    {id:'access',label:'Access to recordings is restricted'},
  ],
  water_tank:[
    {id:'condition',label:'Tank and lid are intact'},
    {id:'leaks',label:'No visible leaks or contamination'},
    {id:'cleaning',label:'Cleaning record is up to date'},
  ],
};

export const safetyViews = {schedule:'Scheduled',followups:'Open follow-ups',history:'History'} as const;
export const safetyActions = ['schedule','reschedule','cancel','complete','resolve'] as const;
export type SafetyAction = typeof safetyActions[number];
export const safetyOutcomes = {pass:'Pass',issue:'Issue found',na:'Not applicable'} as const;

export type SafetyCheck = {checkId:string;outcome:keyof typeof safetyOutcomes;finding?:string;action?:string;dueOn?:string};
export type SafetyFinding = {
  checkId:string;finding:string;action:string;dueOn:string;
  resolvedOn:string|null;resolution:string|null;
};
export type SafetyAudit = {
  id:string;campusId:string;kind:SafetyKind;location:string;dueOn:string;
  status:'scheduled'|'completed'|'cancelled';revision:number;completedOn:string|null;
  cancellationReason:string|null;checks:SafetyCheck[];findings:SafetyFinding[];
};
export type SafetySummary = {campusId:string;due:number;upcoming:number;openFindings:number;overdueFindings:number};
export type SafetyPage<T> = {campuses:FacilitiesCampus[];records:T[];hasMore:boolean;today:string};
