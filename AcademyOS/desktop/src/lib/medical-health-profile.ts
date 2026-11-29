export const healthFields={
  allergies:'Allergies',
  conditions:'Chronic conditions',
  medications:'Medications',
} as const;
export const bloodGroups=['A+','A-','B+','B-','AB+','AB-','O+','O-'] as const;
export type BloodGroup=typeof bloodGroups[number];
export const familyDoctorLimit=200;
export const healthNoteLimit=1000;
export const emergencyContactLimit=5;
export const emergencyContactFields={
  name:{label:'Name',maxLength:100},
  relationship:{label:'Relationship to child',maxLength:60},
  phone:{label:'Phone number',maxLength:32},
} as const;

export type HealthField=keyof typeof healthFields;
export type EmergencyContact=Record<keyof typeof emergencyContactFields,string>;
export type HealthProfileDetails=Record<HealthField,string> & {
  contacts:EmergencyContact[];
  bloodGroup?:BloodGroup|'';
  familyDoctor?:string;
};
export type HealthProfile=Omit<HealthProfileDetails,'contacts'> & {
  contacts:(EmergencyContact & {verifiedAt?:string})[];
  revision:number;
  updatedAt:string;
};
export type MedicalStudentHealthSummary={studentCount:number;verifiedCount:number;activeCareStudentCount?:number};
export type HealthProfileResponse={profile:HealthProfile|null};

const invalidNote=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const invalidContact=/[\u0000-\u001f\u007f]/;
const phonePattern=/^\+?[0-9() .-]+$/;
const contactKeys=Object.keys(emergencyContactFields) as (keyof EmergencyContact)[];
const notes=Object.keys(healthFields) as HealthField[];

export function emergencyPhoneValid(phone:string) {
  const digits=phone.replace(/[^0-9]/g,'').length;
  return phonePattern.test(phone)&&digits>=7&&digits<=15;
}

export function healthProfileInput(value:unknown):HealthProfileDetails|null {
  if(!value||typeof value!=='object')return null;
  const record=value as Record<string,unknown>;
  const {contacts,bloodGroup,familyDoctor}=record;
  if(bloodGroup!==undefined && bloodGroup!=='' && !bloodGroups.some(group=>group===bloodGroup))return null;
  if(familyDoctor!==undefined &&
    (typeof familyDoctor!=='string'||familyDoctor.trim().length>familyDoctorLimit||invalidContact.test(familyDoctor)))return null;
  if(!Array.isArray(contacts)||contacts.length>emergencyContactLimit)return null;
  const fields={} as Record<HealthField,string>;
  for(const key of notes) {
    const input=record[key];
    if(typeof input!=='string'||input.length>healthNoteLimit||invalidNote.test(input))return null;
    fields[key]=input.trim();
  }
  const clean:EmergencyContact[]=[];
  for(const contact of contacts) {
    if(!contact||typeof contact!=='object')return null;
    const row={} as EmergencyContact;
    for(const key of contactKeys) {
      const input=contact[key];
      if(typeof input!=='string'||!input.trim()||input.length>emergencyContactFields[key].maxLength||invalidContact.test(input))
        return null;
      row[key]=input.trim();
    }
    if(!emergencyPhoneValid(row.phone))return null;
    clean.push(row);
  }
  return {
    ...fields,contacts:clean,
    ...(bloodGroup!==undefined?{bloodGroup:bloodGroup as BloodGroup|''}:{}),
    ...(typeof familyDoctor==='string'?{familyDoctor:familyDoctor.trim()}:{}),
  };
}
