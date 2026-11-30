export const departmentStaffRole='Department staff';
export const customToolNames={register:'Record register',requests:'Request tracker',inventory:'Inventory',loans:'Issue and Return'} as const;
export type CustomTool=keyof typeof customToolNames;
export type CustomTools=Partial<Record<CustomTool,string>>;
export const customToolKeys=Object.keys(customToolNames) as CustomTool[];
export const defaultCustomTools:CustomTools={register:customToolNames.register,requests:customToolNames.requests};
export const inventoryConditions={good:'Good',fair:'Fair',damaged:'Damaged'} as const;
export const loanRecipients={person:'Person',class:'Class',event:'Event'} as const;
export const maxStockQuantity=2147483647;
type InventoryCondition=keyof typeof inventoryConditions;
export const isCustomTool=(value:unknown):value is CustomTool=>typeof value==='string'&&Object.hasOwn(customToolNames,value);
export const customStatuses={
  register:{active:'Active',archived:'Archived'},
  requests:{new:'New',in_progress:'In progress',resolved:'Resolved',cancelled:'Cancelled'},
  inventory:{active:'Active',archived:'Archived'},
  loans:{issued:'Issued',returned:'Returned'},
} as const;
export function hasCustomTools(department:{templateId?:string;customTools?:CustomTools}|undefined){
  return department?.templateId==='custom'&&customToolKeys.some(key=>!!department.customTools?.[key]);
}
export function validCustomTools(value:unknown):value is CustomTools{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&
    (!Object.hasOwn(value,'loans')||Object.hasOwn(value,'inventory'))&&Object.entries(value).every(([key,label])=>
    isCustomTool(key)&&typeof label==='string'&&label===label.trim()&&label.length>=1&&label.length<=60&&
    !/[\u0000-\u001f\u007f]/.test(label));
}
export type CustomRecord={
  id:string;title:string;status:string;dueOn:string|null;
}&({
  reference:string;notes:string;revision:number;
  stock?:{quantity:number;minimum:number;condition:InventoryCondition;low:boolean};
  loan?:undefined;
}|{
  reference?:never;notes?:never;revision?:never;stock?:never;
  loan:{recipientType:keyof typeof loanRecipients;recipient:string;quantity:number;overdue:boolean;returnedOn:string|null};
});
export type CustomDepartmentSnapshot={
  department:string;tools:CustomTools;campuses:{id:string;name:string}[];campusId:string|null;
  tool:CustomTool;records:CustomRecord[];hasMore:boolean;today?:string|null;
  counts:{active:number;open:number;lowStock:number;issued:number;overdue:number};
};
