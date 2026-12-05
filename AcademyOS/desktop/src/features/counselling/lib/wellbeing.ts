export const studentCheckInEndpoint = '/api/family/wellbeing-check-in';
export const wellbeingTrendsEndpoint = '/api/staff/counselling/wellbeing';
export const wellbeingRatings = [1,2,3,4,5] as const;

export function isWellbeingRating(value:unknown) {
  return wellbeingRatings.some(rating=>rating===value);
}

export type WellbeingReceipt = {weekOf:string;submitted:boolean};
export type WellbeingWeek = {weekOf:string;mood:number|null;schoolwork:number|null};
export type WellbeingTrends = {weeks:WellbeingWeek[]};
