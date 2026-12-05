import {ticketStatuses,type ticketPriorities} from '@/features/it/lib/school-it';

export const departmentStaffRole='Department staff';
export const customToolNames={register:'Record register',requests:'Request tracker',inventory:'Inventory',loans:'Issue and Return',bookings:'Booking Calendar',pipeline:'Pipeline',approvals:'Request Approvals',tickets:'Ticketing',compliance:'Compliance Tracker',roster:'Roster and Groups'} as const;
export type CustomTool=keyof typeof customToolNames;
export type CustomTools=Partial<Record<CustomTool,string>>;
export const customToolKeys=Object.keys(customToolNames) as CustomTool[];
export const defaultCustomTools:CustomTools={register:customToolNames.register,requests:customToolNames.requests};
export const inventoryConditions={good:'Good',fair:'Fair',damaged:'Damaged'} as const;
const configurationId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const maxBookingResources=100;
export type BookingResource={id:string;name:string;campusId:string};
export type CustomBooking={id:string;title:string;resourceName:string;date:string;startsAt:string;endsAt:string;canCancel:boolean};
export type CustomRecordTool=Exclude<CustomTool,'loans'|'bookings'|'pipeline'|'approvals'|'compliance'|'roster'>;

export function validBookingResources(value:unknown,campusIds:Set<string>):value is BookingResource[]{
  if(!Array.isArray(value)||value.length>maxBookingResources)return false;
  const ids=new Set<string>();
  const names=new Set<string>();
  for(const resource of value){
    if(!resource||typeof resource!=='object'||Array.isArray(resource))return false;
    const {id,name,campusId}=resource;
    if(typeof id!=='string'||!configurationId.test(id)||ids.has(id)||
      typeof name!=='string'||name.length<1||name.length>80||name!==name.trim()||/[\u0000-\u001f\u007f]/.test(name)||
      typeof campusId!=='string'||!campusIds.has(campusId))return false;
    const nameKey=JSON.stringify([campusId,name.toLowerCase()]);
    if(names.has(nameKey))return false;
    ids.add(id);
    names.add(nameKey);
  }
  return true;
}

export const maxRequestApprovers=100;
export const approvalRequestStatuses={pending_approval:'Pending approval',approved:'Approved',declined:'Declined'} as const;
export type CustomRequestApproval={
  id:string;title:string;details:string;requestedBy:string;submittedAt:string;
  status:'pending'|'approved'|'declined';decisionBy:string|null;decidedAt:string|null;comment:string|null;canDecide:boolean;
};
export type CustomRequestApprovalSnapshot={
  pendingCount:number;historyCount:number;canSubmit:boolean;canReview:boolean;
  rows:CustomRequestApproval[];hasMore:boolean;timezone?:string;
};

export function validRequestApproverIds(value:unknown):value is string[]{
  return Array.isArray(value)&&value.length<=maxRequestApprovers&&
    value.every(id=>typeof id==='string'&&id.length>0&&id.length<=64&&id===id.trim()&&!/[\u0000-\u001f\u007f]/.test(id))&&
    new Set(value).size===value.length;
}

export const maxPipelineStages=12;
export type PipelineStage={id:string;name:string};
export type PipelineStageCount=PipelineStage&{count:number};

export function validPipelineStages(value:unknown):value is PipelineStage[]{
  if(!Array.isArray(value)||value.length<2||value.length>maxPipelineStages)return false;
  const ids=new Set<string>();
  const names=new Set<string>();
  for(const stage of value){
    if(!stage||typeof stage!=='object'||Array.isArray(stage))return false;
    const {id,name}=stage;
    if(typeof id!=='string'||!configurationId.test(id)||ids.has(id)||
      typeof name!=='string'||!name||name.length>60||name!==name.trim()||/[\u0000-\u001f\u007f]/.test(name)||
      names.has(name.toLowerCase()))return false;
    ids.add(id);
    names.add(name.toLowerCase());
  }
  return true;
}

export const loanRecipients={person:'Person',class:'Class',event:'Event'} as const;
export const maxStockQuantity=2147483647;
type InventoryCondition=keyof typeof inventoryConditions;
export const isCustomTool=(value:unknown):value is CustomTool=>typeof value==='string'&&Object.hasOwn(customToolNames,value);
export const customStatuses={
  register:{active:'Active',archived:'Archived'},
  requests:{new:'New',in_progress:'In progress',resolved:'Resolved',cancelled:'Cancelled'},
  inventory:{active:'Active',archived:'Archived'},
  loans:{issued:'Issued',returned:'Returned'},
  tickets:ticketStatuses,
} as const;
export function hasCustomTools(department:{templateId?:string;customTools?:CustomTools}|undefined){
  return department?.templateId==='custom'&&customToolKeys.some(key=>!!department.customTools?.[key]);
}
export function validCustomTools(value:unknown):value is CustomTools{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&
    (!Object.hasOwn(value,'loans')||Object.hasOwn(value,'inventory'))&&
    (!Object.hasOwn(value,'approvals')||Object.hasOwn(value,'requests'))&&Object.entries(value).every(([key,label])=>
    isCustomTool(key)&&typeof label==='string'&&label===label.trim()&&label.length>=1&&label.length<=60&&
    !/[\u0000-\u001f\u007f]/.test(label));
}
export type CustomTicket={
  priority:keyof typeof ticketPriorities;
  assigneeId:string|null;
  assigneeName:string|null;
  resolution:string|null;
};
export type TicketAssignee={id:string;name:string};

export const complianceKinds={expiry:'Expiry',inspection:'Inspection'} as const;
export const inspectionResults={passed:'Passed',needs_follow_up:'Needs follow-up',failed:'Failed'} as const;
export type ComplianceKind=keyof typeof complianceKinds;
export type InspectionResult=keyof typeof inspectionResults;
export type ComplianceEvent={
  id:string;recordedOn:string;previousDueOn:string|null;nextDueOn:string|null;recordedBy:string;
  result:InspectionResult|null;notes:string;
};
export type ComplianceHistory={events:ComplianceEvent[];hasMore:boolean};
export type ComplianceState={timing:'overdue'|'due_soon'|'scheduled'|'completed';latest:ComplianceEvent|null};

export type GroupRosterView='members'|'available';
export type GroupRoster={
  revision:number;students:{id:string;name:string;reference:string}[];hasMore:boolean;
};

export type CustomRecord={
  id:string;title:string;status:string;dueOn:string|null;
}&({
  reference:string;notes:string;revision:number;
  stock?:{quantity:number;minimum:number;condition:InventoryCondition;low:boolean};
  loan?:undefined;ticket?:CustomTicket;compliance?:ComplianceState;roster?:{members:number};
}|{
  reference?:never;notes?:never;revision?:never;stock?:never;ticket?:never;compliance?:never;roster?:never;
  loan:{recipientType:keyof typeof loanRecipients;recipient:string;quantity:number;overdue:boolean;returnedOn:string|null};
});
export type CustomDepartmentSnapshot={
  department:string;tools:CustomTools;campuses:{id:string;name:string}[];campusId:string|null;
  tool:CustomTool;records:CustomRecord[];hasMore:boolean;today?:string|null;
  calendar?:{resources:BookingResource[];bookings:CustomBooking[]};
  pipelineStages?:PipelineStageCount[];
  ticketAssignees?:TicketAssignee[];
  counts:{active:number;open:number;lowStock:number;issued:number;overdue:number;bookingsToday?:number;openTickets?:number;urgentTickets?:number;complianceDueSoon?:number;complianceOverdue?:number;groups?:number;rosterMembers?:number};
};
