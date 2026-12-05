export type TransportCampus={id:string;name:string};

export const transportRole='Transport';
export const transportViews={vehicles:'Vehicles',drivers:'Drivers',routes:'Routes & stops'} as const;
export type TransportView=keyof typeof transportViews;
export const vehicleTypes={bus:'Bus',minibus:'Minibus',van:'Van',other:'Other'} as const;
export const vehicleDates={
  fitnessUntil:'Fitness expiry',insuranceUntil:'Insurance expiry',pollutionUntil:'Pollution certificate expiry',permitUntil:'Permit expiry',
} as const;

type RegisterRecord={id:string;campusId:string;active:boolean;revision:number};
export type TransportVehicle=RegisterRecord&{
  registration:string;type:keyof typeof vehicleTypes;capacity:number;gpsReference:string;
}&Record<keyof typeof vehicleDates,string|null>;
export type TransportDriver=RegisterRecord&{
  name:string;phone:string;licence:string;licenceUntil:string|null;verificationOn:string|null;
};
export type TransportStop={id:string;name:string;landmark:string;pickup:string;dropoff:string};
export type TransportRoute=RegisterRecord&{
  code:string;name:string;vehicleId:string|null;driverId:string|null;vehicleLabel:string|null;driverLabel:string|null;stops:TransportStop[];
};
export type TransportRecord=TransportVehicle|TransportDriver|TransportRoute;
export type TransportPage={campuses:TransportCampus[];records:TransportRecord[];hasMore:boolean};
export type TransportOptions={
  vehicles:{id:string;label:string;active:boolean}[];
  drivers:{id:string;label:string;active:boolean}[];
};
export const transportComplianceFilters={all:'All reminders',expiring:'Due within 30 days',overdue:'Overdue'} as const;
export const transportDocumentNames={
  fitnessUntil:'Fitness certificate',insuranceUntil:'Insurance',pollutionUntil:'Pollution certificate',
  permitUntil:'Vehicle permit',licenceUntil:'Driver licence',
} as const;
export type TransportComplianceFilter=keyof typeof transportComplianceFilters;
export type TransportExpiry={
  id:string;campusId:string;label:string;register:'vehicles'|'drivers';
  document:keyof typeof transportDocumentNames;expiresOn:string;daysLeft:number;
};
export type TransportCompliancePage={
  campuses:TransportCampus[];records:TransportExpiry[];overdue:number;expiring:number;hasMore:boolean;
};
export const stopLimit=60;

export type TransportAllocation={id:string;revision:number;studentName:string|null;reference:string|null;pickupId:string;dropoffId:string};
export type TransportStudent={id:string;name:string;reference:string;allocated:boolean};
export type TransportRoster={records:TransportAllocation[];stops:TransportStop[];active:boolean;hasMore:boolean};

export const tripDirections={pickup:'Pickup run',dropoff:'Drop-off run'} as const;
export type TripDirection=keyof typeof tripDirections;
export type TransportTrip={
  id:string;direction:TripDirection;date:string;startedAt:string;completedAt:string|null;
};
export type TransportRider={
  id:string;revision:number;studentName:string|null;reference:string|null;stopName:string;stopTime:string;markedAt:string|null;
};
export type TransportTripList={
  activeTrip:TransportTrip|null;routeActive:boolean;records:TransportTrip[];hasMore:boolean;timezone:string;
};
export type TransportTripDetail=TransportTrip&{
  revision:number;records:TransportRider[];hasMore:boolean;total:number;marked:number;timezone:string;
};

export type FamilyTransportStop={name:string;landmark:string;time:string};
export type FamilyTransportRun={stopName:string;markedAt:string|null;completedAt:string|null};
export type FamilyTransportDay={
  today:string;timezone:string;
  assignment:{routeName:string;routeCode:string;active:boolean;pickup:FamilyTransportStop;dropoff:FamilyTransportStop}|null;
  runs:Partial<Record<TripDirection,FamilyTransportRun>>;
};

export type TransportAlert={
  id:string;direction:TripDirection;state:'marked'|'withdrawn';at:string;stopName:string;unread:boolean;revision:number;
};
export type TransportAlertPage={records:TransportAlert[];hasMore:boolean;unread:number;timezone:string};
