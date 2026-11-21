import {describe,expect,it} from 'vitest';
import {departmentInfo,workspaceHref,workspacePages} from './workspace';

describe('workspaceHref',()=>{
 it('maps the overview page to the workspace root',()=>{
  expect(workspaceHref('overview')).toBe('/workspace');
 });
 it('maps every other page to a nested workspace path',()=>{
  expect(workspaceHref('campuses')).toBe('/workspace/campuses');
  expect(workspaceHref('staff-activity')).toBe('/workspace/staff-activity');
  expect(workspaceHref('settings')).toBe('/workspace/settings');
 });
});

describe('workspacePages',()=>{
 it('has unique page ids',()=>{
  const ids=workspacePages.map(page=>page.id);
  expect(new Set(ids).size).toBe(ids.length);
 });
 it('covers the expected workspace sections in order',()=>{
  expect(workspacePages.map(page=>page.id)).toEqual([
   'overview','school','campuses','academics','people',
   'staff-activity','departments','branding','launch','settings',
  ]);
 });
 it('gives every page a label, title and description',()=>{
  for(const page of workspacePages){
   expect(page.label.length).toBeGreaterThan(0);
   expect(page.title.length).toBeGreaterThan(0);
   expect(page.description.length).toBeGreaterThan(0);
   expect(page.icon.length).toBeGreaterThan(0);
  }
 });
 it('has an href for every page',()=>{
  for(const page of workspacePages){
   expect(workspaceHref(page.id)).toMatch(/^\/workspace/);
  }
 });
});

describe('departmentInfo',()=>{
 it('describes the well-known departments and roles',()=>{
  for(const name of ['Mathematics','Science','Finance','HR','Admissions','Teacher','School leader']){
   expect(departmentInfo[name]?.description.length).toBeGreaterThan(0);
   expect(departmentInfo[name]?.icon.length).toBeGreaterThan(0);
  }
 });
 it('gives every entry an icon and a description',()=>{
  for(const info of Object.values(departmentInfo)){
   expect(info.icon.length).toBeGreaterThan(0);
   expect(info.description.length).toBeGreaterThan(0);
  }
 });
});
