import type {SportsPage} from './sports-pe';

export const awardKinds = {gold:'Gold',silver:'Silver',bronze:'Bronze',recognition:'Recognition'} as const;
export type AwardKind = keyof typeof awardKinds;
export type AwardRecipientKind = 'student'|'team';
export type AwardRecipient = {id:string;name:string;reference:string};
export type AwardFixture = {id:string;opponent:string;date:string};
export type SportsAward = {
  id:string;campusId:string;recipient:string;recipientKind:AwardRecipientKind;
  title:string;event:string;sport:string;kind:AwardKind;date:string;revision:number;
  fixture:Omit<AwardFixture,'id'>|null;
};
export type AwardTally = {campusId:string}&Record<AwardKind,number>;
export type AwardPage<T> = SportsPage<T>;
