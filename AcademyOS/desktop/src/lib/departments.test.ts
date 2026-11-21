import {describe,expect,it} from 'vitest';
import {validDepartmentConfiguration} from './departments';

const dept={id:'d1',name:'Mathematics',description:'Maths department',templateId:'mathematics'};

const validRecord={
 id:'r1',departmentId:'d1',moduleId:'units',title:'Grade 5 fractions',status:'Planned',
 ownerId:'m3',dueDate:'2026-12-01',notes:'',createdAt:'2026-11-01T10:00:00.000Z',
 values:{grade:'Grade 5',periods:'12'},
};

describe('validDepartmentConfiguration — departments',()=>{
 it('accepts an empty configuration with a member list',()=>{
  expect(validDepartmentConfiguration({members:[]})).toBe(true);
  expect(validDepartmentConfiguration({departments:[],members:[]})).toBe(true);
 });
 it('rejects malformed top-level values',()=>{
  expect(validDepartmentConfiguration(null)).toBe(false);
  expect(validDepartmentConfiguration('departments')).toBe(false);
  expect(validDepartmentConfiguration({})).toBe(false); // members is required
  expect(validDepartmentConfiguration({departments:'Maths',members:[]})).toBe(false);
 });
 it('accepts a well-formed department',()=>{
  expect(validDepartmentConfiguration({departments:[dept],members:[]})).toBe(true);
  expect(validDepartmentConfiguration({departments:[{id:'d2',name:'Science',description:''}],members:[]})).toBe(true);
 });
 it('rejects duplicate ids and duplicate names, ignoring case and spacing',()=>{
  expect(validDepartmentConfiguration({departments:[dept,{...dept,name:'Science'}],members:[]})).toBe(false);
  expect(validDepartmentConfiguration({departments:[dept,{...dept,id:'d2',name:'  mathematics '}],members:[]})).toBe(false);
 });
 it('rejects out-of-range names, descriptions and unknown templates',()=>{
  expect(validDepartmentConfiguration({departments:[{...dept,name:' M '}],members:[]})).toBe(false);
  expect(validDepartmentConfiguration({departments:[{...dept,description:'x'.repeat(241)}],members:[]})).toBe(false);
  expect(validDepartmentConfiguration({departments:[{...dept,templateId:'alchemy'}],members:[]})).toBe(false);
 });
 it('rejects more than 100 departments',()=>{
  const departments=Array.from({length:101},(_,i)=>({id:`d${i}`,name:`Department ${i}`,description:''}));
  expect(validDepartmentConfiguration({departments,members:[]})).toBe(false);
 });
});

describe('validDepartmentConfiguration — members',()=>{
 it('requires member department ids to reference a real department',()=>{
  expect(validDepartmentConfiguration({departments:[dept],members:[{id:'m1',departmentId:'d1'}]})).toBe(true);
  expect(validDepartmentConfiguration({departments:[dept],members:[{id:'m1',departmentId:'missing'}]})).toBe(false);
  expect(validDepartmentConfiguration({departments:[dept],members:[{id:'m1'}]})).toBe(true);
 });
});

describe('validDepartmentConfiguration — records',()=>{
 const withRecord=(record:unknown)=>({departments:[dept],members:[],departmentRecords:[record]});
 it('accepts a well-formed record for a template module',()=>{
  expect(validDepartmentConfiguration(withRecord(validRecord))).toBe(true);
  expect(validDepartmentConfiguration(withRecord({...validRecord,dueDate:''}))).toBe(true);
 });
 it('rejects records for unknown departments or modules, or with a bad status',()=>{
  expect(validDepartmentConfiguration(withRecord({...validRecord,departmentId:'nope'}))).toBe(false);
  expect(validDepartmentConfiguration(withRecord({...validRecord,moduleId:'nope'}))).toBe(false);
  expect(validDepartmentConfiguration(withRecord({...validRecord,status:'Bogus'}))).toBe(false);
 });
 it('rejects values that fail the module field rules',()=>{
  // grade is a required field on the mathematics "units" module
  expect(validDepartmentConfiguration(withRecord({...validRecord,values:{periods:'12'}}))).toBe(false);
  // periods is a number field
  expect(validDepartmentConfiguration(withRecord({...validRecord,values:{grade:'Grade 5',periods:'abc'}}))).toBe(false);
  expect(validDepartmentConfiguration(withRecord({...validRecord,values:{grade:'Grade 5',periods:'1000001'}}))).toBe(false);
  // unknown value keys are not allowed
  expect(validDepartmentConfiguration(withRecord({...validRecord,values:{grade:'Grade 5',surprise:'x'}}))).toBe(false);
 });
 it('rejects impossible dates',()=>{
  expect(validDepartmentConfiguration(withRecord({...validRecord,dueDate:'2026-02-30'}))).toBe(false);
  expect(validDepartmentConfiguration(withRecord({...validRecord,dueDate:'01/12/2026'}))).toBe(false);
  expect(validDepartmentConfiguration(withRecord({...validRecord,createdAt:'not a date'}))).toBe(false);
 });
 it('rejects duplicate record ids',()=>{
  const state={departments:[dept],members:[],departmentRecords:[validRecord,{...validRecord,title:'Another'}]};
  expect(validDepartmentConfiguration(state)).toBe(false);
 });
});
