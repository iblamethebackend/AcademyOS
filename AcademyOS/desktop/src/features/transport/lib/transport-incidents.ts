export const incidentKinds={
  delay:'Delay',breakdown:'Vehicle breakdown',safety:'Safety concern',other:'Other',
} as const;
export const incidentSeverities={urgent:'Urgent',standard:'Standard'} as const;
export type IncidentKind=keyof typeof incidentKinds;
export type IncidentSeverity=keyof typeof incidentSeverities;
export type IncidentAudience='director'|'principal';
export type TransportIncident={
  id:string;title:string;details:string;location:string;kind:IncidentKind;severity:IncidentSeverity;
  routeName:string;routeCode:string;campusName:string;direction:'pickup'|'dropoff';serviceOn:string;
  reportedAt:string;acknowledgedAt:string|null;
};
export type IncidentPage={records:TransportIncident[];hasMore:boolean;timezone:string};
export type IncidentBanner={
  outstanding:number;urgent:number;topics:string[];
  latest:{title:string;routeName:string;severity:IncidentSeverity}|null;
};
export const transportIncidentsChanged='academyos:transport-incidents-changed';
