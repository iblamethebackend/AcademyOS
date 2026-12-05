import type {ItCampus} from './school-it';

export const outageFilters={open:'Open',restored:'Restored',all:'All outages'} as const;
export const backupOutcomes={succeeded:'Succeeded',failed:'Failed'} as const;
export type BackupOutcome=keyof typeof backupOutcomes;
export type OutageFilter=keyof typeof outageFilters;

export type NetworkOutage={
  id:string;
  campusId:string;
  service:string;
  summary:string;
  startedAt:string;
  restoredAt:string|null;
  resolution:string|null;
};

export type BackupJob={
  id:string;
  campusId:string;
  name:string;
  revision:number;
  intervalHours:number;
  lastOutcome:BackupOutcome|null;
  lastRunAt:string|null;
  lastSuccessAt:string|null;
  nextDueAt:string;
  overdue:boolean;
};

export type BackupRun={
  id:string;
  outcome:BackupOutcome;
  finishedAt:string;
  note:string|null;
};

export type BackupCampus=Pick<ItCampus,'id'|'name'>;

export type ItNetworkBackupPage={
  campuses:BackupCampus[];
  records:(NetworkOutage|BackupJob|BackupRun)[];
  counts:{openOutages:number;failedBackups:number;overdueBackups:number};
  hasMore:boolean;
  timezone:string;
};
