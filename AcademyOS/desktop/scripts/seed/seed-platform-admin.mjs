// Creates or promotes the first AcademyOS platform admin, and seeds plans, feature flags,
// a subscription and invoices for QA Test School (plus a few demo schools) in a DEV project.
//
// Usage:
//   node scripts/seed/seed-platform-admin.mjs                     # default QA admin + demo data
//   ADMIN_SEED_EMAIL=you@example.com ADMIN_SEED_PASSWORD=... node scripts/seed/seed-platform-admin.mjs
//   node scripts/seed/seed-platform-admin.mjs --no-demo           # admin, plans and flags only
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the environment or .env.local.
// The default admin is admin@qa.academyos.test with the shared QA password. Any other email is
// promoted if the account exists; creating a new one requires ADMIN_SEED_PASSWORD.
import {createClient} from '@supabase/supabase-js';
import {readFileSync, existsSync} from 'node:fs';

const envFile = new URL('../../.env.local', import.meta.url);
if (existsSync(envFile)) for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim();
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
if (url.includes('gbmnaunmwczatheeqjil') && process.env.I_KNOW_THIS_IS_PRODUCTION !== 'yes') throw new Error('Refusing to seed the production project.');

const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
const defaultEmail = 'admin@qa.academyos.test';
const email = (process.env.ADMIN_SEED_EMAIL || defaultEmail).trim().toLowerCase();
const password = process.env.ADMIN_SEED_PASSWORD || (email === defaultEmail ? (process.env.QA_PASSWORD || 'AcademyOS-QA-2026!') : '');
const withDemo = !process.argv.includes('--no-demo');
const must = ({data, error}, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };
const day = 86400000;
const iso = ms => new Date(ms).toISOString();
const date = ms => iso(ms).slice(0, 10);

async function findUser(address) {
  for (let page = 1; page < 100; page++) {
    const list = must(await db.auth.admin.listUsers({page, perPage: 200}), 'list users');
    const found = list.users.find(u => u.email?.toLowerCase() === address);
    if (found) return found;
    if (list.users.length < 200) return null;
  }
  return null;
}
async function ensureUser(address, name, secret) {
  const existing = await findUser(address);
  if (existing) {
    if (secret && address.endsWith('.academyos.test')) must(await db.auth.admin.updateUserById(existing.id, {password: secret, email_confirm: true}), 'update ' + address);
    return existing;
  }
  if (!secret) throw new Error(`${address} has no account yet. Set ADMIN_SEED_PASSWORD to create it, or sign up first and re-run.`);
  return must(await db.auth.admin.createUser({email: address, password: secret, email_confirm: true, user_metadata: {name}}), 'create ' + address).user;
}

// 1. Platform admin ---------------------------------------------------------------------------
const adminUser = await ensureUser(email, 'AcademyOS Operator', password);
must(await db.from('academyos_platform_admins').upsert({
  email, user_id: adminUser.id, name: adminUser.user_metadata?.name || 'AcademyOS Operator', role: 'super_admin', status: 'active',
  activated_at: new Date().toISOString(), revoked_at: null, updated_at: new Date().toISOString(),
}, {onConflict: 'email'}), 'upsert admin');
console.log(`Platform super admin: ${email}`);

async function act(action, args) {
  return must(await db.rpc('academyos_platform_admin_apply', {p_actor: adminUser.id, p_action: action, p_args: args, p_ip: '127.0.0.1', p_user_agent: 'seed-platform-admin'}), action);
}

// 2. Feature flags ----------------------------------------------------------------------------
const flags = [
  ['family.mobile_app', 'Parent mobile app', 'Families can use the AcademyOS mobile app.', true],
  ['finance.online_payments', 'Online fee payments', 'Parents pay fees online through the school portal.', false],
  ['transport.live_tracking', 'Live bus tracking', 'Live vehicle location for transport routes.', false],
  ['reports.ai_comments', 'Report card comment drafts', 'Suggested report card remarks for teachers.', false],
  ['hostel.module', 'Hostel and meals', 'Boarding, roll call and mess planning.', false],
];
const existingFlags = new Set(must(await db.from('academyos_feature_flags').select('key'), 'flags').map(row => row.key));
for (const [key, name, description, on] of flags) if (!existingFlags.has(key)) await act('flag.create', {key, name, description, default_enabled: on});

// 3. Plans ------------------------------------------------------------------------------------
const plans = [
  {code: 'starter', name: 'Starter', description: 'Single-campus schools getting started.', price_monthly_inr: 4999, price_yearly_inr: 49990,
    max_students: 300, max_staff: 30, max_campuses: 1, storage_gb: 10, trial_days: 14, is_default: true, sort_order: 1,
    features: {'family.mobile_app': true}},
  {code: 'growth', name: 'Growth', description: 'Growing schools with several campuses and boarding.', price_monthly_inr: 12999, price_yearly_inr: 129990,
    max_students: 1500, max_staff: 120, max_campuses: 3, storage_gb: 50, trial_days: 14, is_default: false, sort_order: 2,
    features: {'family.mobile_app': true, 'finance.online_payments': true, 'hostel.module': true}},
  {code: 'enterprise', name: 'Enterprise', description: 'School groups with unlimited campuses and priority support.', price_monthly_inr: 29999, price_yearly_inr: 299990,
    max_students: null, max_staff: null, max_campuses: null, storage_gb: 500, trial_days: 30, is_default: false, sort_order: 3,
    features: {'family.mobile_app': true, 'finance.online_payments': true, 'transport.live_tracking': true, 'reports.ai_comments': true, 'hostel.module': true}},
];
const planIds = {};
for (const plan of plans) {
  const found = must(await db.from('academyos_platform_plans').select('id').eq('code', plan.code).maybeSingle(), 'plan ' + plan.code);
  planIds[plan.code] = found ? found.id : (await act('plan.create', {...plan, active: true})).id;
}
console.log('Plans:', Object.keys(planIds).join(', '));

// 4. Subscriptions and invoices ----------------------------------------------------------------
const now = Date.now();
const monthStart = offset => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1)).getTime(); };

async function seedInvoices(workspaceId, history) {
  const seeded = must(await db.from('academyos_platform_invoices').select('id').eq('workspace_id', workspaceId).like('notes', '%Seeded billing history%'), 'invoices');
  if (seeded.length) return;
  for (const item of history) {
    const invoice = await act('invoice.create', {workspace_id: workspaceId, period_start: date(item.start), period_end: date(item.start + 29 * day),
      due_date: date(item.start + 14 * day), notes: 'Seeded billing history.'});
    if (item.state === 'draft') continue;
    await act('invoice.issue', {id: invoice.id, due_date: date(item.due ?? item.start + 14 * day)});
    if (item.state === 'paid') await act('invoice.record_payment', {id: invoice.id, method: item.method ?? 'bank_transfer', reference: 'UTR' + String(item.start).slice(-8), paid_on: date(item.start + 6 * day)});
    // Backdate so revenue and ageing charts show a real history.
    must(await db.from('academyos_platform_invoices').update({
      created_at: iso(item.start), issued_at: iso(item.start + day),
      ...(item.state === 'paid' ? {paid_at: iso(item.start + 6 * day)} : {}),
    }).eq('id', invoice.id), 'backdate invoice');
  }
}

async function subscribe(workspaceId, args) {
  await act('subscription.upsert', {workspace_id: workspaceId, ...args});
}

const qa = must(await db.from('academyos_workspaces').select('id,owner_id').eq('slug', 'qa-test-school').maybeSingle(), 'QA school');
if (qa) {
  await subscribe(qa.id, {plan_id: planIds.growth, status: 'active', billing_cycle: 'monthly', discount_percent: '10',
    current_period_start: date(monthStart(0)), current_period_end: date(monthStart(1) - day), trial_ends_at: '', seats: ''});
  await seedInvoices(qa.id, [
    {start: monthStart(-3), state: 'paid'}, {start: monthStart(-2), state: 'paid', method: 'upi'},
    {start: monthStart(-1), state: 'paid'}, {start: monthStart(0), state: 'issued', due: now + 10 * day},
  ]);
  console.log('QA Test School: Growth plan, 4 invoices');
} else console.log('QA Test School not found. Run scripts/seed/seed-test-users.mjs first.');

// 5. Demo schools so the console has realistic breadth ---------------------------------------
if (withDemo) {
  const demo = [
    {slug: 'sunrise-public-school', name: 'Sunrise Public School', city: 'Pune', months: 9, students: 420, staff: 46, campuses: 2,
      sub: {plan: 'growth', status: 'active', cycle: 'yearly'}, history: [{start: monthStart(-8), state: 'paid'}]},
    {slug: 'lakeview-international', name: 'Lakeview International School', city: 'Bengaluru', months: 7, students: 880, staff: 94, campuses: 3,
      sub: {plan: 'enterprise', status: 'active', cycle: 'monthly'}, history: [-5, -4, -3, -2, -1].map(m => ({start: monthStart(m), state: 'paid'}))},
    {slug: 'green-valley-academy', name: 'Green Valley Academy', city: 'Dehradun', months: 5, students: 260, staff: 28, campuses: 1,
      sub: {plan: 'starter', status: 'past_due', cycle: 'monthly'}, history: [{start: monthStart(-2), state: 'paid'}, {start: monthStart(-1), state: 'issued', due: now - 12 * day}]},
    {slug: 'st-annes-convent', name: 'St. Anne’s Convent School', city: 'Kochi', months: 2, students: 190, staff: 22, campuses: 1,
      sub: {plan: 'starter', status: 'trialing', trialDays: 3}, history: []},
    {slug: 'riverdale-vidyalaya', name: 'Riverdale Vidyalaya', city: 'Jaipur', months: 0, students: 74, staff: 11, campuses: 1,
      sub: {plan: 'growth', status: 'trialing', trialDays: 12}, history: []},
  ];
  const first = ['Aarav', 'Diya', 'Kabir', 'Ira', 'Vivaan', 'Anaya', 'Reyansh', 'Saanvi', 'Arjun', 'Myra', 'Ishaan', 'Kiara'];
  const last = ['Sharma', 'Iyer', 'Menon', 'Kulkarni', 'Reddy', 'Bose', 'Nair', 'Gupta', 'Patel', 'Joshi'];
  for (const school of demo) {
    let row = must(await db.from('academyos_workspaces').select('id').eq('slug', school.slug).maybeSingle(), school.slug);
    if (!row) {
      const owner = await ensureUser(`owner.${school.slug}@demo.academyos.test`, 'Owner, ' + school.name, password || 'AcademyOS-QA-2026!');
      const prefix = school.slug.split('-').map(p => p[0]).join('').toUpperCase();
      const configuration = {
        version: 1,
        school: {name: school.name, legalName: school.name + ' Trust', slug: school.slug, email: `office@${school.slug}.example`, phone: '+91 98450 12345',
          board: 'CBSE', timezone: 'Asia/Kolkata', language: 'English', address: `12, Station Road, ${school.city}`, ownerName: 'Owner, ' + school.name},
        campuses: Array.from({length: school.campuses}, (_, i) => ({id: 'c' + (i + 1), name: i ? ['North', 'East', 'West'][i - 1] + ' campus' : 'Main campus', city: school.city, code: i ? 'C' + (i + 1) : 'MAIN', address: `${i + 4}, Ring Road, ${school.city}`})),
        academic: {name: '2026–27', start: '2026-06-01', end: '2027-03-31', grades: ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6'], subjects: ['English', 'Mathematics', 'Science'], week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], holidays: []},
        members: Array.from({length: school.staff}, (_, i) => ({id: 'm' + i, name: first[i % first.length] + ' ' + last[(i * 3) % last.length], email: `staff${i}@${school.slug}.example`, role: i ? 'Teacher' : 'School Admin', status: 'Active'})),
        students: Array.from({length: school.students}, (_, i) => ({id: 's' + i, name: first[(i * 5) % first.length] + ' ' + last[i % last.length], admissionNo: prefix + '-' + String(i + 1).padStart(4, '0'), grade: 'Grade ' + (1 + (i % 6))})),
        brand: {color: '#28654f', initials: prefix.slice(0, 2), dateFormat: 'DD MMM YYYY', numberFormat: 'Indian (1,00,000)', receiptPrefix: 'RCPT', reportPrefix: 'RPT', parentPortal: true, studentPortal: true},
        completed: ['school'], checks: [], domain: '', domainVerified: false, activated: true, pause: false, deletionScheduled: false, retentionHold: false,
        activity: [{id: 'a1', text: 'School profile prepared'}, {id: 'a2', text: 'Academic year drafted'}],
      };
      const created = now - school.months * 30 * day - 3 * day;
      row = must(await db.from('academyos_workspaces').insert({owner_id: owner.id, slug: school.slug, school_name: school.name, configuration,
        created_at: iso(created), updated_at: iso(created)}).select('id').single(), 'create ' + school.slug);
    }
    const sub = school.sub;
    await subscribe(row.id, {plan_id: planIds[sub.plan], status: sub.status, billing_cycle: sub.cycle ?? 'monthly',
      current_period_start: sub.status === 'trialing' ? '' : date(monthStart(0)),
      current_period_end: sub.status === 'trialing' ? '' : date(sub.cycle === 'yearly' ? monthStart(4) - day : monthStart(1) - day),
      trial_ends_at: sub.status === 'trialing' ? iso(now + sub.trialDays * day) : ''});
    await seedInvoices(row.id, school.history);
  }
  console.log(`Demo schools: ${demo.length}`);
}
console.log(`Done. Sign in at /login as ${email}${email === defaultEmail ? ' (QA password)' : ''} and open /admin.`);
