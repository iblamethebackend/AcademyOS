export const departmentStaffRole='Department staff';
export const customToolNames={register:'Record register',requests:'Request tracker'} as const;
export type CustomTool=keyof typeof customToolNames;
export type CustomTools=Partial<Record<CustomTool,string>>;
export const customToolKeys:CustomTool[]=['register','requests'];
export const isCustomTool=(value:unknown):value is CustomTool=>typeof value==='string'&&Object.hasOwn(customToolNames,value);
export const customStatuses={
  register:{active:'Active',archived:'Archived'},
  requests:{new:'New',in_progress:'In progress',resolved:'Resolved',cancelled:'Cancelled'},
} as const;
export function hasCustomTools(department:{templateId?:string;customTools?:CustomTools}|undefined){
  return department?.templateId==='custom'&&customToolKeys.some(key=>!!department.customTools?.[key]);
}
export function validCustomTools(value:unknown):value is CustomTools{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([key,label])=>
    isCustomTool(key)&&typeof label==='string'&&label===label.trim()&&label.length>=1&&label.length<=60&&
    !/[\u0000-\u001f\u007f]/.test(label));
}
export type CustomRecord={
  id:string;title:string;reference:string;notes:string;status:string;dueOn:string|null;revision:number;
};
export type CustomDepartmentSnapshot={
  department:string;tools:CustomTools;campuses:{id:string;name:string}[];campusId:string|null;
  tool:CustomTool;records:CustomRecord[];hasMore:boolean;counts:{active:number;open:number};
};
