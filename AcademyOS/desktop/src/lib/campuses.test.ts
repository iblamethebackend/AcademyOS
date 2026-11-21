import {describe,expect,it} from 'vitest';
import {initialState,type Campus,type State} from './model';
import {removeCampus,saveCampus,saveCampusWithInCharge,schoolLogoObjectPath,validCampusConfiguration,validCampusPhoto,validSchoolImage} from './campuses';

const base=():State=>JSON.parse(JSON.stringify(initialState)) as State;

const newCampus=():Campus=>({
 id:'c3',name:'  East campus ',city:' Bengaluru ',code:'east',
 address:'  12, River Road, Bengaluru ',staffIds:['m3','m3'],studentIds:['s1'],
});

describe('validCampusPhoto',()=>{
 it('accepts png and jpg files within the size limit',()=>{
  expect(validCampusPhoto({name:'photo.png',size:1024})).toBe(true);
  expect(validCampusPhoto({name:'photo.JPG',size:5*1024*1024})).toBe(true);
  expect(validCampusPhoto({name:'photo.jpeg',size:1})).toBe(true);
 });
 it('rejects other extensions, empty and oversized files',()=>{
  expect(validCampusPhoto({name:'photo.gif',size:1024})).toBe(false);
  expect(validCampusPhoto({name:'photo',size:1024})).toBe(false);
  expect(validCampusPhoto({name:'photo.png',size:0})).toBe(false);
  expect(validCampusPhoto({name:'photo.png',size:5*1024*1024+1})).toBe(false);
 });
 it('rejects non-integer sizes and very long names',()=>{
  expect(validCampusPhoto({name:'photo.png',size:1.5})).toBe(false);
  expect(validCampusPhoto({name:'a'.repeat(181)+'.png',size:10})).toBe(false);
 });
});

describe('validSchoolImage',()=>{
 const logo={id:'l1',name:'logo.png',size:100,type:'image/png',path:'ws1/school-logo/x.png',storage:'local' as const};
 it('treats a missing image as valid',()=>{
  expect(validSchoolImage(undefined)).toBe(true);
  expect(validSchoolImage(null)).toBe(true);
 });
 it('accepts a well-formed image record',()=>{
  expect(validSchoolImage(logo)).toBe(true);
  expect(validSchoolImage({...logo,storage:'cloud'})).toBe(true);
 });
 it('rejects malformed records',()=>{
  expect(validSchoolImage('logo.png')).toBe(false);
  expect(validSchoolImage({...logo,storage:'dropbox'})).toBe(false);
  expect(validSchoolImage({...logo,id:''})).toBe(false);
  expect(validSchoolImage({...logo,name:'logo.bmp'})).toBe(false);
  expect(validSchoolImage({...logo,path:''})).toBe(false);
 });
});

describe('schoolLogoObjectPath',()=>{
 const uuid='123e4567-e89b-12d3-a456-426614174000';
 const logo={id:'l1',name:'logo.png',size:100,type:'image/png',path:`ws1/school-logo/${uuid}.png`,storage:'cloud' as const};
 it('returns the object path for a cloud logo in the workspace folder',()=>{
  expect(schoolLogoObjectPath(logo,'ws1')).toBe(`ws1/school-logo/${uuid}.png`);
 });
 it('rejects local logos, other workspaces and non-uuid filenames',()=>{
  expect(schoolLogoObjectPath({...logo,storage:'local'},'ws1')).toBeUndefined();
  expect(schoolLogoObjectPath(logo,'ws2')).toBeUndefined();
  expect(schoolLogoObjectPath({...logo,path:'ws1/school-logo/logo.png'},'ws1')).toBeUndefined();
  expect(schoolLogoObjectPath(undefined,'ws1')).toBeUndefined();
 });
});

describe('validCampusConfiguration',()=>{
 it('accepts the initial workspace state',()=>{
  expect(validCampusConfiguration(base())).toBe(true);
 });
 it('rejects an empty or malformed campus list',()=>{
  expect(validCampusConfiguration(null)).toBe(false);
  expect(validCampusConfiguration({...base(),campuses:[]})).toBe(false);
 });
 it('rejects duplicate campus codes, ignoring case',()=>{
  const state=base();
  state.campuses.push({id:'c9',name:'Extra',city:'Bengaluru',code:'main'});
  expect(validCampusConfiguration(state)).toBe(false);
 });
 it('rejects codes outside the allowed pattern',()=>{
  const state=base();
  state.campuses[1].code='N';
  expect(validCampusConfiguration(state)).toBe(false);
  state.campuses[1].code='NORTH CAMPUS!';
  expect(validCampusConfiguration(state)).toBe(false);
 });
 it('rejects staff and student ids that do not exist',()=>{
  const state=base();
  state.campuses[0].staffIds=['ghost'];
  expect(validCampusConfiguration(state)).toBe(false);
  const state2=base();
  state2.campuses[0].studentIds=['ghost'];
  expect(validCampusConfiguration(state2)).toBe(false);
 });
 it('requires the campus in-charge to be assigned to that campus',()=>{
  const state=base();
  state.campuses[0].inChargeId='m3';
  expect(validCampusConfiguration(state)).toBe(false);
  state.campuses[0].staffIds=['m3'];
  expect(validCampusConfiguration(state)).toBe(true);
 });
});

describe('saveCampus',()=>{
 it('adds a campus, trimming text and normalising the code',()=>{
  const next=saveCampus(base(),newCampus());
  expect(next.campuses).toHaveLength(3);
  const saved=next.campuses[2];
  expect(saved.name).toBe('East campus');
  expect(saved.city).toBe('Bengaluru');
  expect(saved.code).toBe('EAST');
  expect(saved.address).toBe('12, River Road, Bengaluru');
 });
 it('deduplicates staff and student ids',()=>{
  const next=saveCampus(base(),newCampus());
  expect(next.campuses[2].staffIds).toEqual(['m3']);
  expect(next.campuses[2].studentIds).toEqual(['s1']);
 });
 it('adds the in-charge to the campus staff list',()=>{
  const campus={...newCampus(),inChargeId:'m3',staffIds:[]};
  const next=saveCampus(base(),campus);
  expect(next.campuses[2].staffIds).toEqual(['m3']);
 });
 it('updates an existing campus instead of duplicating it',()=>{
  const state=base();
  const next=saveCampus(state,{...state.campuses[1],address:'45, Hill Street, Bengaluru'});
  expect(next.campuses).toHaveLength(2);
  expect(next.campuses[1].address).toBe('45, Hill Street, Bengaluru');
 });
 it('rejects a short address and a duplicate code',()=>{
  expect(()=>saveCampus(base(),{...newCampus(),address:'  abc '})).toThrow(/full campus address/);
  expect(()=>saveCampus(base(),{...newCampus(),code:'MAIN'})).toThrow(/already used/);
 });
 it('does not mutate the original state',()=>{
  const state=base();
  saveCampus(state,newCampus());
  expect(state.campuses).toHaveLength(2);
 });
});

describe('removeCampus',()=>{
 it('removes a non-primary campus',()=>{
  const next=removeCampus(base(),'c2');
  expect(next.campuses.map(campus=>campus.id)).toEqual(['c1']);
 });
 it('refuses to remove the primary campus',()=>{
  expect(()=>removeCampus(base(),'c1')).toThrow(/primary campus cannot be removed/);
 });
});

describe('saveCampusWithInCharge',()=>{
 it('behaves like saveCampus when no new person is given',()=>{
  const next=saveCampusWithInCharge(base(),newCampus());
  expect(next.campuses).toHaveLength(3);
  expect(next.members).toHaveLength(1);
 });
 it('creates the in-charge as a team member and assigns them',()=>{
  const next=saveCampusWithInCharge(base(),newCampus(),{id:'m9',name:' Priya Nair ',email:' Priya@Example.com '});
  const member=next.members.find(person=>person.id==='m9');
  expect(member).toMatchObject({name:'Priya Nair',email:'priya@example.com',role:'Campus in-charge',status:'Active'});
  expect(next.campuses[2].inChargeId).toBe('m9');
  expect(next.campuses[2].staffIds).toContain('m9');
 });
 it('rejects duplicate emails, invalid emails and short names',()=>{
  const campus=newCampus();
  expect(()=>saveCampusWithInCharge(base(),campus,{id:'m9',name:'Priya Nair',email:'arjun@greenfield.example'})).toThrow(/already belongs to your school team/);
  expect(()=>saveCampusWithInCharge(base(),campus,{id:'m9',name:'Priya Nair',email:'not-an-email'})).toThrow(/valid email/);
  expect(()=>saveCampusWithInCharge(base(),campus,{id:'m9',name:'P',email:'priya@example.com'})).toThrow(/full name/);
 });
});
