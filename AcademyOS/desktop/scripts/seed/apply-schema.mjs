// Applies the AcademyOS schema to a FRESH Supabase project in dependency order.
// Usage: SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=abcd node scripts/seed/apply-schema.mjs
//        node scripts/seed/apply-schema.mjs --print > setup.sql   (paste into the SQL editor instead)
// Never point this at production: migrations are not idempotent and are meant to run once.
import {readFileSync, readdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase');
const ordered = [
  'schema.sql',
  'invitations.sql',
  'session-activity.sql',
  'staff-task-storage.sql',
  'teacher-profile-photos.sql',
  'account-signup-rate.sql',
  'account-signup-verification.sql',
  ...readdirSync(join(root, 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => join('migrations', f)),
];
const files = ordered.map(name => ({name, sql: readFileSync(join(root, name), 'utf8').replace(/^﻿/, '')}));

if (process.argv.includes('--print')) {
  for (const {name, sql} of files) process.stdout.write(`-- >>> ${name}\n${sql}\n\n`);
  process.exit(0);
}

const token = process.env.SUPABASE_ACCESS_TOKEN, ref = process.env.SUPABASE_PROJECT_REF;
if (!token || !ref) throw new Error('Set SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF (or use --print).');
if (ref === 'gbmnaunmwczatheeqjil' && process.env.I_KNOW_THIS_IS_PRODUCTION !== 'yes') throw new Error('Refusing to apply to the production project.');

async function query(sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify({query: sql}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : null;
}

// Track applied files so a re-run resumes instead of failing on existing objects.
await query('create table if not exists public._academyos_seed_applied (name text primary key, applied_at timestamptz not null default now()); alter table public._academyos_seed_applied enable row level security; revoke all on public._academyos_seed_applied from anon, authenticated;');
const applied = new Set((await query('select name from public._academyos_seed_applied')).map(r => r.name));
let count = 0;
for (const {name, sql} of files) {
  if (applied.has(name)) continue;
  process.stdout.write(`applying ${name} ... `);
  await query(sql);
  await query(`insert into public._academyos_seed_applied(name) values ('${name.replace(/'/g, "''")}')`);
  count++;
  console.log('ok');
}
console.log(`Applied ${count} file(s); ${applied.size} already present.`);
