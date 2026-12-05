// DEV-only SQL runner for DB performance work.
// Usage: node scripts/perf/sql.mjs <file.sql>   |   node scripts/perf/sql.mjs -e "select 1"
// Reads the Management API token from SUPABASE_ACCESS_TOKEN or the local token file. Never targets production.
import {readFileSync} from 'node:fs';
const ref = process.env.SUPABASE_PROJECT_REF || 'zdfpiatigzjzqcjisyoe';
if (ref === 'gbmnaunmwczatheeqjil') throw new Error('Refusing to run against production.');
const token = process.env.SUPABASE_ACCESS_TOKEN || readFileSync(process.env.SB_TOKEN_FILE || 'C:/Users/tshre/AppData/Local/Temp/aos-tools/sbtoken', 'utf8').trim();
const args = process.argv.slice(2);
const sql = args[0] === '-e' ? args.slice(1).join(' ') : readFileSync(args[0], 'utf8');
const call = () => fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify({query: sql}),
});
let res;
for (let attempt = 0; ; attempt++) { try { res = await call(); if (res.status < 500 || attempt >= 2) break; } catch (error) { if (attempt >= 2) throw error; } await new Promise(r => setTimeout(r, 2000)); }
const text = await res.text();
if (!res.ok) { console.error(res.status, text.slice(0, 2000)); process.exitCode = 1; }
else {
const rows = text ? JSON.parse(text) : [];
if (Array.isArray(rows) && rows.length && 'QUERY PLAN' in rows[0]) console.log(rows.map(r => r['QUERY PLAN']).join('\n'));
else if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
else if (Array.isArray(rows)) for (const r of rows) console.log(Object.values(r).map(v => typeof v === 'object' && v !== null ? JSON.stringify(v) : v).join(' | '));
else console.log(text);
}
