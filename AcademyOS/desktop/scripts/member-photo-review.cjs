const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const {NextRequest}=require('next/server');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,filename);
const {initialState}=require('../src/features/school-setup/lib/model.ts');
const {passportPhotoCrop,passportPhotoSize,validMemberPhotoFile,validMemberPhoto,validMemberPhotos,memberPhotoObjectPath}=require('../src/features/people/lib/member-photos.ts');
const {setupFileFolder,validSetupFileChanges,hasSetupFile}=require('../src/features/school-setup/lib/school-admin.ts');
const workspaceId='01234567-1000-4000-8000-000000000001';
const memberId='01234567-1000-4000-8000-000000000002';
const photo={id:'01234567-1000-4000-8000-000000000003',name:'portrait.jpg',type:'image/jpeg',size:1024,
 path:workspaceId+'/member-'+memberId+'/01234567-1000-4000-8000-000000000003.jpg',storage:'cloud'};
const fixture=structuredClone(initialState);
assert(validMemberPhotoFile({name:'portrait.png',size:5*1024*1024}));
for(const file of [{name:'photo.svg',size:100},{name:'photo.jpg',size:0},{name:'photo.png',size:5*1024*1024+1}])assert.equal(validMemberPhotoFile(file),false);
assert(validMemberPhoto(photo));assert(validMemberPhoto(undefined));assert.equal(validMemberPhoto(null),false);
assert.equal(memberPhotoObjectPath(photo,workspaceId,memberId),photo.path);
assert.equal(memberPhotoObjectPath(photo,'another-school',memberId),undefined);
assert.equal(memberPhotoObjectPath(photo,workspaceId,'another-member'),undefined);
assert.equal(memberPhotoObjectPath({...photo,path:workspaceId+'/member-'+memberId+'/../portrait.jpg'},workspaceId,memberId),undefined);
assert.equal(setupFileFolder(fixture,{kind:'member',memberId}),'member-'+memberId);
assert.equal(setupFileFolder(fixture,{kind:'member',memberId:'../other-school'}),undefined);
const pending={id:memberId,name:'Review Member',email:'member@example.invalid',role:'Teacher',status:'Invited',photo};
const draft={...fixture,members:[...fixture.members,pending]};
assert(validMemberPhotos(JSON.parse(JSON.stringify(draft))));
assert(validSetupFileChanges(fixture,draft,workspaceId));
assert.equal(hasSetupFile(fixture,photo.path,workspaceId),false);
assert.equal(hasSetupFile(draft,photo.path,workspaceId),true);
assert.equal(hasSetupFile(draft,photo.path,'another-school'),false);
assert.equal(validSetupFileChanges(fixture,{...draft,members:[{...pending,photo:{...photo,path:'another-school/member-'+memberId+'/'+photo.id+'.jpg'}}]},workspaceId),false);
for(const [width,height] of [[1200,800],[800,1200],[800,800]]){
 const crop=passportPhotoCrop(width,height);
 assert(Math.abs(crop.width/crop.height-7/9)<1e-10);
 assert(crop.x>=0&&crop.y>=0&&crop.x+crop.width<=width+1e-10&&crop.y+crop.height<=height+1e-10);
}
assert.throws(()=>passportPhotoCrop(0,100));
assert.throws(()=>passportPhotoCrop(NaN,100));

let user={id:'owner',email:'owner@example.invalid',email_confirmed_at:'2026-11-01T00:00:00Z'};
let row,prepared,deliveries;
function reset(members=fixture.members){row={id:workspaceId,owner_id:'owner',slug:'review-school',school_name:'Review School',revision:1,configuration:{...structuredClone(fixture),members:structuredClone(members)}};prepared=null;deliveries=0;}
const admin={from:table=>{
 if(table==='academyos_invitations')return {update:()=>({eq:async()=>({error:null})})};
 const filters={};const query={select:()=>query,eq:(key,value)=>{filters[key]=value;return query},single:async()=>({data:filters.id===workspaceId&&filters.owner_id==='owner'?row:null,error:null})};return query;
},rpc:async(name,args)=>{
 assert.equal(name,'academyos_issue_staff_code');prepared=args.p_member;
 row={...row,revision:2,configuration:{...row.configuration,members:[...row.configuration.members.filter(member=>member.email!==prepared.email),prepared]}};
 return {data:{id:'fixture-invitation'},error:null};
},auth:{admin:{inviteUserByEmail:async()=>{deliveries++;return {error:null}}}}};
const mocks={
 'next/headers':{cookies:async()=>({get:()=>({value:workspaceId})})},
 '@/lib/supabase/server':{serverSupabase:async()=>({auth:{getUser:async()=>({data:{user},error:null})}})},
 '@/lib/supabase/admin':{adminSupabase:()=>admin},
 '@/lib/invitations':{invitationSite:()=> 'https://example.invalid',InvitationConfigurationError:class extends Error{}},
 '@/lib/supabase/invite-codes':{newInviteCode:()=> 'fixture-code',hashInviteCode:()=> 'fixture-hash'},
 '@/lib/clerk-account':{clerkAccountMode:()=>undefined},
};
const compiled=ts.transpileModule(fs.readFileSync('src/app/api/invitations/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const output={exports:{}};
new Function('require','module','exports',compiled)(name=>name in mocks?mocks[name]:name.startsWith('@/')?require(path.join('..','src',name.slice(2)+'.ts')):require(name),output,output.exports);
const request=changes=>new NextRequest('http://localhost:3000/api/invitations',{method:'POST',headers:{host:'localhost:3000',origin:'http://localhost:3000','Content-Type':'application/json'},body:JSON.stringify({name:pending.name,email:pending.email,role:'Teacher',departmentId:'',memberId,photo,workspaceId,revision:1,...changes})});

(async()=>{
 reset();let response=await output.exports.POST(request());assert.equal(response.status,200,JSON.stringify(await response.json()));
 assert.equal(prepared.id,memberId);assert.deepEqual(prepared.photo,photo);assert.equal(deliveries,1);
 for(const invalid of [{...photo,path:'another-school/member-'+memberId+'/'+photo.id+'.jpg'},{...photo,path:workspaceId+'/member-another-member/'+photo.id+'.jpg'},{...photo,size:6*1024*1024},null]){
  reset();assert.equal((await output.exports.POST(request({photo:invalid}))).status,400);assert.equal(prepared,null);assert.equal(deliveries,0);
 }
 reset();response=await output.exports.POST(request({photo:undefined,memberId:undefined}));assert.equal(response.status,200);assert.equal(prepared.photo,undefined);
 reset([...fixture.members,pending]);response=await output.exports.POST(request({photo:undefined,memberId:undefined}));assert.equal(response.status,200);assert.equal(prepared.id,memberId);assert.deepEqual(prepared.photo,photo,'Resending must preserve the saved portrait.');
 reset();response=await output.exports.POST(request({memberId:fixture.members[0].id,photo:undefined}));assert([400,409].includes(response.status));assert.equal(prepared,null);
 reset();user={...user,id:'another-owner'};response=await output.exports.POST(request());assert.equal(response.status,403);assert.equal(prepared,null);
 user=null;assert.equal((await output.exports.POST(request())).status,401);

 const originalWindow=global.window,originalDocument=global.document;
 const createUrl=URL.createObjectURL,revokeUrl=URL.revokeObjectURL;
 let revoked=0,drawn;
 try{
  URL.createObjectURL=()=> 'blob:fixture';URL.revokeObjectURL=()=>{revoked++};
  global.window={Image:class{naturalWidth=1200;naturalHeight=800;async decode(){}}};
  global.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},drawImage(...args){drawn=args}}),toBlob:callback=>callback(new Blob(['portrait'],{type:'image/jpeg'}))})};
  const {preparePassportPhoto}=require('../src/shared/lib/prepare-passport-photo.ts');
  const portrait=await preparePassportPhoto(new File(['image'],'input.png',{type:'image/png'}));
  assert.equal(portrait.type,'image/jpeg');assert.equal(drawn[7],passportPhotoSize.width);assert.equal(drawn[8],passportPhotoSize.height);assert.equal(revoked,1);
  global.window.Image=class{async decode(){throw Object.assign(new Error('decode failed'),{name:'EncodingError'})}};
  await assert.rejects(()=>preparePassportPhoto(new File(['invalid'],'input.png',{type:'image/png'})),/readable JPG or PNG/);assert.equal(revoked,2);
 }finally{global.window=originalWindow;global.document=originalDocument;URL.createObjectURL=createUrl;URL.revokeObjectURL=revokeUrl;}
 console.log('PASS: portrait cropping, file validation, private storage boundaries, invitation persistence, photo-free invites, resend preservation, owner checks and preview cleanup. No real invitations were sent.');
})().catch(error=>{console.error(error);process.exitCode=1});
