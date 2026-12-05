import {quoteCsvText} from '@/shared/lib/csv';

export const medicalCampKinds={vaccination:'Vaccination camp',health:'Health camp'} as const;
export const medicalCampViews={upcoming:'Upcoming',history:'Past & cancelled'} as const;
export const medicalCampActions=['schedule','reschedule','cancel'] as const;

export type MedicalCampKind=keyof typeof medicalCampKinds;
export type MedicalCampView=keyof typeof medicalCampViews;
export type MedicalCamp={
  id:string;
  campusId:string;
  kind:MedicalCampKind;
  title:string;
  venue:string;
  date:string;
  startsAt:string;
  endsAt:string;
  status:'scheduled'|'cancelled';
  revision:number;
};
export type MedicalCampPage={records:MedicalCamp[];hasMore:boolean;today:string;timezone:string};

export const medicalAttendanceStatuses={attended:'Attended',vaccinated:'Vaccinated',voided:'Voided'} as const;
export type MedicalAttendanceStatus=keyof typeof medicalAttendanceStatuses;
export type MedicalAttendanceRecord={
  id:string;
  name:string;
  reference:string;
  status:MedicalAttendanceStatus;
  vaccine:string;
  batch:string;
  revision:number;
};
export type MedicalAttendancePage={records:MedicalAttendanceRecord[];hasMore:boolean;canEdit:boolean};

export type GuardianCampHistoryEntry=Pick<MedicalCamp,'id'|'title'|'kind'|'date'> &
  Pick<MedicalAttendanceRecord,'vaccine'|'batch'> & {status:Exclude<MedicalAttendanceStatus,'voided'>};
export type GuardianCampHistoryPage={records:GuardianCampHistoryEntry[];hasMore:boolean};
export type GuardianVaccinationAlert={id:string;campId:string};

export const consentLabels={pending:'Awaiting response',approved:'Approved',declined:'Declined'} as const;
export type ConsentStatus=keyof typeof consentLabels;
export const registerConsentLabels={approved:'Approved',declined:'Declined',pending:'Pending'} satisfies Record<ConsentStatus,string>;
export const consentCsvFilename=(camp:string)=>'vaccination-consent-'+camp+'.csv';
export type ConsentExportRecord={id:string;exporter:string;exportedAt:string;students:number};
export const consentHistoryCsvFilename=(camp:string)=>'vaccination-consent-export-history-'+camp+'.csv';

export function consentHistoryCsv(records:ConsentExportRecord[]) {
  const rows=[['Exported by','Exported at (UTC)','Students included'],
    ...records.map(record=>[record.exporter,new Date(record.exportedAt).toISOString(),String(record.students)])];
  return '\ufeff'+rows.map(row=>row.map(quoteCsvText).join(',')).join('\r\n')+'\r\n';
}

export type ConsentDownloadRecord = {
  id:string; downloadedBy:string; downloadedAt:string; from:string|null; through:string|null;
  exporter:string|null; exports:number;
};

export const consentDownloadLogCsvFilename = (camp:string) => 'vaccination-consent-download-log-'+camp+'.csv';

export function consentDownloadLogCsv(records:ConsentDownloadRecord[]) {
  const rows = [
    ['Downloaded by','Downloaded at (UTC)','Original filter: export date from','Original filter: export date through','Original filter: exported by','Exports included'],
    ...records.map(record=>[
      record.downloadedBy, new Date(record.downloadedAt).toISOString(), record.from ?? '', record.through ?? '',
      record.exporter ?? 'All exporters', String(record.exports),
    ]),
  ];
  return '\ufeff'+rows.map(row=>row.map(quoteCsvText).join(',')).join('\r\n')+'\r\n';
}

export type ConsentDownloadLogExport = {
  id:string; exportedBy:string; exportedAt:string; from:string|null; through:string|null;
  downloader:string|null; entries:number;
};
export const consentDownloadLogExportCsvFilename = (camp:string) => 'vaccination-consent-download-log-export-history-'+camp+'.csv';

export function consentDownloadLogExportCsv(records:ConsentDownloadLogExport[]) {
  const rows = [
    ['Exported by','Exported at (UTC)','Original filter: download date from','Original filter: download date through','Original filter: downloaded by','Entries included'],
    ...records.map(record=>[
      record.exportedBy, new Date(record.exportedAt).toISOString(), record.from ?? '', record.through ?? '',
      record.downloader ?? 'All downloaders', String(record.entries),
    ]),
  ];
  return '\ufeff'+rows.map(row=>row.map(quoteCsvText).join(',')).join('\r\n')+'\r\n';
}

export type ConsentHistoryCsvDownload = {
  id:string; downloadedBy:string; downloadedAt:string; from:string|null; through:string|null;
  exporter:string|null; rows:number;
};
export const consentHistoryCsvDownloadsFilename = (camp:string) => 'vaccination-consent-history-csv-downloads-'+camp+'.csv';

export function consentHistoryCsvDownloadsCsv(records:ConsentHistoryCsvDownload[]) {
  const rows = [
    ['Downloaded by','Downloaded at (UTC)','Original filter: export date from','Original filter: export date through','Original filter: exported by','Rows included'],
    ...records.map(record=>[
      record.downloadedBy, new Date(record.downloadedAt).toISOString(), record.from ?? '', record.through ?? '',
      record.exporter ?? 'All exporters', String(record.rows),
    ]),
  ];
  return '\ufeff'+rows.map(row=>row.map(quoteCsvText).join(',')).join('\r\n')+'\r\n';
}

export type ConsentDecision=Exclude<ConsentStatus,'pending'>;
export type GuardianConsentCamp=Pick<MedicalCamp,'id'|'revision'|'title'|'venue'|'date'|'startsAt'|'endsAt'> &
  {decision:ConsentStatus;responseRevision:number;recorded:boolean};
