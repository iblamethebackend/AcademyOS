export const pickupNameLimit = 100;
export const pickupRelationshipLimit = 60;

export type PickupPerson = {id:string;name:string;relationship:string;expiresOn:string|null};
export type FamilyPickup = {today:string;people:PickupPerson[]};
export type PickupStudent = {id:string;name:string;admissionNo:string;campus:string};
export type PickupStudentSearch = {students:PickupStudent[];campusMissing:boolean;hasMore:boolean};
export type PickupCheck = {student:PickupStudent;people:PickupPerson[];checkedAt:string;timezone:string};
