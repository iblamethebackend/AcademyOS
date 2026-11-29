export const counsellingLeadershipEndpoint = '/api/staff/counselling/leadership';
export const counsellingCaseThemesEndpoint = '/api/staff/counselling/case-themes';
export const counsellingThemes = {
  academic_pressure:'Academic pressure',
  peer_relationships:'Peer relationships',
  school_adjustment:'School adjustment',
  wellbeing:'Wellbeing',
  career_guidance:'Career guidance',
  other:'Other support',
} as const;
export type CounsellingTheme = keyof typeof counsellingThemes;
export function isCounsellingTheme(value:unknown):value is CounsellingTheme {
  return typeof value==='string' && Object.hasOwn(counsellingThemes,value);
}

export type CounsellingLeadershipTrends = {campuses:{
  campusId:string;campusName:string;caseCount:number|null;
  months:{from:string;count:number|null}[];
  themes:CounsellingTheme[];
}[]};

export type CounsellingCaseTheme = {
  id:string;studentName:string;reference:string|null;theme:CounsellingTheme|null;
};
