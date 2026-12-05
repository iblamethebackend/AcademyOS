import { dateFormat } from '@/shared/lib/dates';
// "Asia/Kolkata" reads as a system id; show the zone's everyday name ("India Standard Time") instead.
export function timeZoneName(timezone:string) {
  try {
    return dateFormat('en-IN',{timeZone:timezone,timeZoneName:'long'}).formatToParts(new Date(Date.UTC(2026,0,15)))
      .find(part=>part.type==='timeZoneName')?.value ?? timezone.replaceAll('_',' ');
  } catch { return timezone.replaceAll('_',' '); }
}
