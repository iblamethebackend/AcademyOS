// Tenant offboarding check (DEV Supabase project only): deleting a school must remove every row it owns.
// Creates a throwaway school "QA Offboarding Probe" owned by a dedicated probe account, writes records into the
// tables whose foreign keys used to block the workspace cascade (stores purchases, sports awards, transport
// routes and allocations), deletes the school and verifies nothing is left behind. Only the probe school is touched.
// Usage: set -a; . ./.env.staged; set +a; node scripts/qa/workspace-offboarding-check.mjs
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Load .env.staged first.');
if (url.includes('gbmnaunmwczatheeqjil')) throw new Error('Refusing to run against production.');
const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
const slug = 'qa-offboarding-probe', email = 'offboarding-probe@rival.academyos.test';
const must = ({data, error}, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

async function probeOwner() {
  const created = await db.auth.admin.createUser({email, password: randomUUID() + 'aA1!', email_confirm: true});
  if (!created.error) return created.data.user;
  for (let page = 1; page < 50; page++) {
    const list = must(await db.auth.admin.listUsers({page, perPage: 200}), 'list users');
    const found = list.users.find(user => user.email === email);
    if (found) return found;
    if (list.users.length < 200) break;
  }
  throw created.error;
}

const owner = await probeOwner();
// A previous failed run can leave the probe school behind; removing it is part of the check.
const leftover = must(await db.from('academyos_workspaces').select('id').eq('slug', slug).maybeSingle(), 'find leftover probe');
if (leftover) {
  const {error} = await db.from('academyos_workspaces').delete().eq('id', leftover.id);
  if (error) { console.log(`FAIL leftover probe school could not be deleted: ${error.message}`); process.exit(1); }
}

const campus = 'op-main';
const configuration = {
  version: 1,
  school: {name: 'QA Offboarding Probe', slug, email, phone: '+91 90000 00000', board: 'CBSE', timezone: 'Asia/Kolkata', language: 'English',
    address: '1 Probe Lane, Pune, Maharashtra 411001'},
  campuses: [{id: campus, name: 'Probe campus', city: 'Pune', code: 'OPB', address: '1 Probe Lane, Pune, Maharashtra 411001', staffIds: [], studentIds: ['op-s1']}],
  academic: {name: '2026–27', start: '2026-06-01', end: '2027-03-31', grades: ['Grade 6'], subjects: ['English'], week: ['Mon'], holidays: []},
  members: [{id: 'op-owner', name: 'Probe Owner', email, role: 'School Admin', status: 'Active'}],
  students: [{id: 'op-s1', name: 'Probe Student', admissionNo: 'OP-001', grade: 'Grade 6'}],
  classes: [], departments: [], brand: {color: '#444444', initials: 'OP'}, completed: [], checks: [], activity: [], staffTasks: [], roleAssignments: [],
};
const ws = must(await db.from('academyos_workspaces').insert({owner_id: owner.id, slug, school_name: 'QA Offboarding Probe', configuration}).select('id').single(), 'create probe school').id;
const base = {workspace_id: ws, campus_id: campus};
const ids = {item: randomUUID(), purchase: randomUUID(), team: randomUUID(), fixture: randomUUID(), vehicle: randomUUID(), driver: randomUUID(),
  route: randomUUID(), pickup: randomUUID(), dropoff: randomUUID()};
const rows = [
  ['academyos_stores_items', {...base, id: ids.item, code: 'OP-1', name: 'Chalk', category: 'stationery', unit: 'box', minimum: 1}],
  ['academyos_store_purchases', {...base, id: ids.purchase, item_id: ids.item, quantity: 2, estimated_paise: 5000, supplier: 'Probe Supplies', reason: 'Offboarding probe'}],
  ['academyos_store_purchase_events', {id: randomUUID(), workspace_id: ws, purchase_id: ids.purchase, action: 'request', actor_id: owner.id, note: 'probe'}],
  ['academyos_sports_teams', {...base, id: ids.team, name: 'Probe XI', sport: 'Cricket'}],
  ['academyos_sports_fixtures', {...base, id: ids.fixture, team_id: ids.team, opponent: 'Rivals', venue: 'Ground', fixture_date: '2027-01-10', starts_at: '09:00', ends_at: '11:00'}],
  ['academyos_sports_awards', {...base, id: randomUUID(), team_id: ids.team, fixture_id: ids.fixture, title: 'Winners', event_name: 'Probe Cup', sport: 'Cricket', kind: 'gold', awarded_on: '2027-01-10'}],
  ['academyos_transport_vehicles', {...base, id: ids.vehicle, registration: 'MH12 OP 0001', vehicle_type: 'bus', capacity: 40}],
  ['academyos_transport_drivers', {...base, id: ids.driver, name: 'Probe Driver', licence: 'OP-LIC-1'}],
  ['academyos_transport_routes', {...base, id: ids.route, code: 'OP1', name: 'Probe route', vehicle_id: ids.vehicle, driver_id: ids.driver}],
  ['academyos_transport_stops', {...base, id: ids.pickup, route_id: ids.route, position: 1, name: 'Gate', pickup: '07:30'}],
  ['academyos_transport_stops', {...base, id: ids.dropoff, route_id: ids.route, position: 2, name: 'Square', dropoff: '15:30'}],
  ['academyos_transport_allocations', {...base, id: randomUUID(), route_id: ids.route, student_id: 'op-s1', pickup_id: ids.pickup, dropoff_id: ids.dropoff}],
];
const written = [];
for (const [table, row] of rows) {
  const {error} = await db.from(table).insert(row);
  if (error) console.log(`  note: ${table} probe row not written (${error.message})`); else written.push(table);
}
console.log(`Probe school ${ws}: wrote ${written.length}/${rows.length} rows (${[...new Set(written)].join(', ')})`);

// The deferred foreign keys must still protect referenced rows inside a school: an allocated stop stays.
if (written.includes('academyos_transport_allocations')) {
  const {error} = await db.from('academyos_transport_stops').delete().eq('id', ids.pickup);
  const kept = must(await db.from('academyos_transport_stops').select('id').eq('id', ids.pickup), 'read stop');
  if (!error || error.code !== '23503' || !kept.length) {
    console.log(`FAIL deleting an allocated stop was not refused (${error?.code ?? 'no error'})`);
    process.exitCode = 1;
  } else console.log('PASS an allocated stop cannot be deleted on its own (23503)');
}

const {error: deleteError} = await db.from('academyos_workspaces').delete().eq('id', ws);
if (deleteError) {
  console.log(`FAIL deleting the probe school: ${deleteError.message}`);
  process.exit(1);
}
let remaining = 0;
for (const table of [...new Set(written)]) {
  const {count, error} = await db.from(table).select('id', {count: 'exact', head: true}).eq('workspace_id', ws);
  if (error) throw new Error(`count ${table}: ${error.message}`);
  if (count) { remaining += count; console.log(`FAIL ${table}: ${count} rows left after the school was deleted`); }
}
console.log(remaining ? 'FAIL rows remained' : 'PASS school deleted and every probe row removed');
process.exitCode = remaining ? 1 : process.exitCode ?? 0;
