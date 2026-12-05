const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file);
{const Module=require('node:module'),path=require('node:path'),resolve=Module._resolveFilename;Module._resolveFilename=function(request,...rest){if(request.startsWith('@/')){const base=path.join(__dirname,'..','src',request.slice(2));for(const ext of ['.ts','.tsx'])if(fs.existsSync(base+ext))return base+ext}return resolve.call(this,request,...rest)}}
const {createTeacherState,validTeacherState,roster,emptyRegister,attendanceCounts,finalizeRegister,submitMarks,validateMarks,registerKey,addDays,monday}=require('../src/features/teacher/lib/model.ts');
const state=createTeacherState('2026-11-16');
assert(validTeacherState(state));assert.equal(state.registers[registerKey('6a',state.referenceDate,'Morning')].entries['6a-3'].status,'Excused');
const register=emptyRegister('6a',state.referenceDate,'Morning');
assert.equal(attendanceCounts(register).Absent,0);assert.equal(attendanceCounts(register).Unmarked,12);
assert.throws(()=>finalizeRegister(register,true),/Mark every/);assert.throws(()=>finalizeRegister(register,false),/offline/);
const marked={...register,entries:Object.fromEntries(Object.keys(register.entries).map(id=>[id,{status:'Present',note:''}]))};
marked.entries['6a-3']={status:'Excused',note:'Approved leave'};marked.entries['6a-4']={status:'Not scheduled',note:'Not enrolled for this session'};
const finalized=finalizeRegister(marked,true);assert.equal(finalized.status,'Finalized');assert.equal(marked.status,'Draft');assert.equal(attendanceCounts(finalized).Present,10);assert.equal(attendanceCounts(finalized).Excused,1);assert.equal(attendanceCounts(finalized)['Not scheduled'],1);
const sheet=structuredClone(state.sheets['6a']);assert.equal(validateMarks(sheet).missing.length,1);assert.throws(()=>submitMarks(sheet),/missing/);
sheet.marks['6a-4']={kind:'Score',value:'0',remark:''};assert.equal(validateMarks(sheet).missing.length,0);assert.equal(submitMarks(sheet).status,'Submitted');assert.equal(sheet.status,'Draft');assert.equal(sheet.marks['6a-4'].value,'0');
sheet.marks['6a-1'].value='21';assert.throws(()=>submitMarks(sheet),/between 0 and 20/);sheet.marks['6a-1'].value='-1';assert.throws(()=>submitMarks(sheet),/between 0 and 20/);sheet.marks['6a-1'].value='abc';assert.throws(()=>submitMarks(sheet),/between 0 and 20/);
for(const kind of ['Absent','Exempt']){sheet.marks['6a-1']={kind,value:'',remark:''};assert.equal(validateMarks(sheet).missing.length,0);assert.equal(submitMarks(sheet).status,'Submitted')}
sheet.marks['6a-1']={kind:'Missing',value:'',remark:''};assert.equal(validateMarks(sheet).missing.length,1);
assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(monday('2026-11-22'),'2026-11-16');assert.equal(roster('unassigned').length,0);
const broken=structuredClone(state);delete broken.registers[registerKey('6a',state.referenceDate,'Morning')].entries['6a-1'];assert.equal(validTeacherState(broken),false);
const unassigned=structuredClone(state);unassigned.assignments[0].classId='unassigned';assert.equal(validTeacherState(unassigned),false);
const crossClass=structuredClone(state);crossClass.submissions[0].studentId='7b-1';assert.equal(validTeacherState(crossClass),false);
assert.equal(validTeacherState({...state,completedTasks:'bad'}),false);assert.equal(validTeacherState(null),false);
console.log('PASS: teacher preview seed, unmarked vs absent, six attendance statuses, offline/review guards, immutable finalization, zero/missing/absent/exempt marks, range checks, submission lock state, assigned class scope and saved-state validation.');
