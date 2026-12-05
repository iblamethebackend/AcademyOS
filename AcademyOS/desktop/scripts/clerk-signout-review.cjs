const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');

const source=ts.transpileModule(fs.readFileSync('src/features/account/lib/clerk-session-cookies.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const writes=[];
const document={};
Object.defineProperty(document,'cookie',{
 get:()=>'__session=old; __session_abcd=old; __refresh_abcd=old; __client_uat_abcd=1; theme=dark; __clerk_db_jwt=development-marker',
 set:value=>writes.push(value),
});
const output={exports:{},document,window:{location:{hostname:'www.academy-os.live',protocol:'https:'}}};
vm.runInNewContext(source,output);
const {clerkSessionCookieNames,clearBrowserClerkSessionCookies}=output.exports;
const names=clerkSessionCookieNames(['theme','__session_abcd','__refresh_abcd','__client_uat_abcd','__clerk_db_jwt']);
assert.equal(names.includes('theme'),false);
assert.equal(names.includes('__clerk_db_jwt'),false);
assert(names.includes('__session_abcd'));
clearBrowserClerkSessionCookies();
assert(writes.includes('__session=; Path=/; Max-Age=0; SameSite=Lax; Secure'));
assert(writes.includes('__session=; Path=/; Max-Age=0; SameSite=Lax; Domain=academy-os.live; Secure'));
assert(writes.some(cookie=>cookie.startsWith('__session_abcd=;')&&cookie.includes('Domain=academy-os.live')));
assert(writes.some(cookie=>cookie.startsWith('__refresh_abcd=;')));
assert(writes.includes('__client_uat_abcd=; Path=/; Max-Age=0; SameSite=Lax; Secure'));
assert(writes.includes('__client_uat_abcd=; Path=/; Max-Age=0; SameSite=Lax; Domain=academy-os.live; Secure'));
assert(writes.every(cookie=>!/^__client_uat[^=]*=0;/.test(cookie)));
assert(writes.every(cookie=>!cookie.startsWith('theme=')&&!cookie.startsWith('__clerk_db_jwt=')));
console.log('PASS: Clerk host and parent-domain session cleanup, suffixed cookies, signed-out marker expiry, and unrelated cookie preservation.');
