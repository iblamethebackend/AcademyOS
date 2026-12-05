#!/usr/bin/env node
// Builds scripts/refactor/move-map.json from the live import graph plus the explicit rules below.
//
//   node scripts/refactor/build-move-map.mjs [--root <appDir>] [--out <file>] [--check]
//
// Rule order: OVERRIDES (exact file, with a reason) > TREE rules (whole folders) > STEM rules (file-name prefix).
// Every file under src/ outside src/app/** must match exactly one rule; unmatched files or colliding targets abort.
// Re-run after other branches land: new files fail loudly instead of being silently skipped.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildGraph, DEFAULT_ROOT} from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// ---- exact-file overrides: [from (relative to src/), to (relative to src/), reason] -------------------------------
const OVERRIDES = [
  // shared design system
  ['components/ui.tsx', 'shared/ui/primitives.tsx', 'Generic Modal/Field/Badge/SectionTitle/Empty used by 142 files; renamed because shared/ui/ui.tsx says nothing'],
  ['components/icons.tsx', 'shared/ui/icons.tsx'],
  ['components/dashboard-icons.tsx', 'shared/ui/dashboard-icons.tsx', 'Icon set used by 46 files across every shell'],
  ['components/brand.tsx', 'shared/ui/brand.tsx'],
  ['components/theme-toggle.tsx', 'shared/ui/theme-toggle.tsx'],
  ['components/theme-toggle.css', 'shared/ui/theme-toggle.css'],
  ['components/workspace-loading.tsx', 'shared/ui/workspace-loading.tsx', 'Loading state used by 14 route groups (not school-setup specific despite the name)'],
  ['components/workspace-loading.css', 'shared/ui/workspace-loading.css'],
  ['components/app-motion.tsx', 'shared/ui/app-motion.tsx', 'Mounted once by the root layout'],
  ['components/search-shortcut.tsx', 'shared/ui/search-shortcut.tsx', 'Mounted once by the root layout'],
  ['components/app-update-notice.tsx', 'shared/ui/app-update-notice.tsx', 'Mounted once by the root layout'],
  ['components/app-update-notice.css', 'shared/ui/app-update-notice.css'],
  ['components/phone-number-field.tsx', 'shared/ui/phone-number-field.tsx', 'Form control used by account entry and workspace setup'],
  ['components/phone-number-field.css', 'shared/ui/phone-number-field.css'],
  ['components/glass-ribbon.tsx', 'shared/ui/glass-ribbon.tsx', 'DEAD: no importers (delete instead of moving, see REDUNDANCY.md)'],
  ['components/transport-pagination.tsx', 'shared/ui/pagination.tsx', 'TransportPagination is the de-facto shared pager (11 importers in 6 domains); survivor for the pagination merge'],
  ['components/landing/animated-group.tsx', 'shared/ui/motion/animated-group.tsx', 'Motion primitive; only importer is school-overview (workspace), not the landing page'],
  ['components/site/system-page.tsx', 'shared/ui/system-page.tsx', 'Used by app/error, app/global-error and app/not-found'],
  ['components/site/system-page.css', 'shared/ui/system-page.css'],
  ['components/performing-arts-assets.css', 'shared/styles/department-surface.css', 'Imported by 35 components in 14 domains: it is the shared department record/table stylesheet, not an arts sheet'],
  ['components/ui/sign-in.tsx', 'features/account/components/sign-in.tsx', 'Only used by the account entry screens'],
  ['components/ui/sign-in.css', 'features/account/components/sign-in.css'],
  ['components/ui/sign-in-loader.tsx', 'features/account/components/sign-in-loader.tsx'],
  ['components/ui/sign-in-loader.css', 'features/account/components/sign-in-loader.css'],
  ['components/ui/pricing-section.tsx', 'features/site/components/pricing-section.tsx', 'Only used by marketing pages'],
  ['components/ui/pricing-section.css', 'features/site/components/pricing-section.css'],
  ['components/ui/workspace-design.css', 'shared/styles/workspace-design.css', 'Global sheet imported by app/layout.tsx'],
  ['components/ui/workspace-patterns.css', 'shared/styles/workspace-patterns.css', 'Global sheet imported by app/layout.tsx'],
  ['components/ui/macos-controls.css', 'shared/styles/macos-controls.css', 'Global sheet imported by app/layout.tsx'],
  ['components/ui/workspace-motion.css', 'shared/styles/workspace-motion.css', 'Global motion sheet used by every shell'],
  ['components/ui/entry-theme.css', 'shared/styles/entry-theme.css', 'Theme sheet for public entry windows (home + book-a-demo)'],
  // shared client libs / hooks
  ['lib/utils.ts', 'shared/lib/utils.ts', 'shadcn cn(); components.json alias is updated by the codemod'],
  ['lib/motion.ts', 'shared/lib/motion.ts'],
  ['lib/csv.ts', 'shared/lib/csv.ts', 'Survivor for the CSV helper merge (hr, medical, role-dashboard copies)'],
  ['lib/phone-input.ts', 'shared/lib/phone-input.ts'],
  ['lib/school-timezones.ts', 'shared/lib/school-timezones.ts', 'Timezone list used by registration and academic scope'],
  ['lib/time-zone-name.ts', 'shared/lib/time-zone-name.ts', 'Timezone display helper next to school-timezones'],
  ['lib/prepare-passport-photo.ts', 'shared/lib/prepare-passport-photo.ts', 'Browser image helper (canvas), no domain knowledge'],
  ['lib/change-feed.ts', 'shared/lib/change-feed.ts', 'Realtime change-feed client used by every workspace shell'],
  ['components/change-feed-provider.tsx', 'shared/hooks/change-feed-provider.tsx', 'Context provider + hook pair for the change feed'],
  ['components/use-debounced-value.ts', 'shared/hooks/use-debounced-value.ts', 'Debounce hook used by search inputs'],
  ['lib/supabase/workspace-config.ts', 'server/tenancy/workspace-config.ts', 'Hash-keyed workspace configuration cache (server-only)'],
  ['components/use-academic-resource.ts', 'shared/hooks/use-academic-resource.ts', 'The data-fetching hook (129 importers); survivor for the fetch-hook consolidation'],
  ['lib/supabase/browser.ts', 'shared/lib/supabase/browser.ts', 'Browser Supabase client (client components only)'],
  ['lib/supabase/config.ts', 'shared/lib/supabase/config.ts', 'Public env config read by both browser and server clients'],
  // server-only infrastructure
  ['lib/supabase/server.ts', 'server/supabase/server.ts'],
  ['lib/supabase/admin.ts', 'server/supabase/admin.ts', 'Service-role client: must never reach a client bundle'],
  ['lib/supabase/verified-session.ts', 'server/auth/verified-session.ts'],
  ['lib/workspace-database-error.ts', 'server/supabase/workspace-database-error.ts'],
  ['lib/supabase/staff.ts', 'server/tenancy/staff.ts', 'Staff membership / campus scoping for every staff API'],
  ['lib/supabase/family-access.ts', 'server/tenancy/family-access.ts', 'Guardian-to-student access checks used by 97 files'],
  ['lib/supabase/academic-timetable.ts', 'server/tenancy/academic-scope.ts', 'academicScope/academicReply are the tenant scope + JSON reply for ~150 API routes; the period helpers inside move to academics/server in phase 3'],
  ['lib/supabase/account-access.ts', 'server/auth/account-access.ts'],
  ['lib/supabase/clerk-session.ts', 'server/auth/clerk-session.ts'],
  ['lib/supabase/session-activity.ts', 'server/auth/session-activity.ts'],
  ['lib/request-origin.ts', 'server/http/request-origin.ts', 'Same-origin (CSRF) guard for 119 mutating routes'],
  ['lib/supabase/department-asset-route.ts', 'server/http/department-asset-route.ts', 'Generic asset CRUD route factory shared by arts and sports'],
  ['lib/print-document.ts', 'server/documents/print-document.ts', 'HTML print/PDF shell used by admin, admissions, certificates, report cards'],
  // domain-specific placements that the prefix rules would get wrong
  ['lib/supabase/workspace.ts', 'features/school-setup/lib/cloud-workspace.ts', 'Client-side cloud sync for the setup store; renamed to avoid clashing with lib/workspace.ts'],
  ['lib/supabase/account-onboarding.ts', 'features/account/server/account-onboarding.ts'],
  ['lib/supabase/department-summary.ts', 'features/staff-shell/server/department-summary.ts', 'Summary numbers for the staff dashboard (app/staff/page.tsx only)'],
  ['lib/supabase/care-alerts.ts', 'features/medical/server/care-alerts.ts', 'Medical care alerts (also read by the teacher API)'],
  ['lib/family-hostel.ts', 'features/hostel/lib/family-hostel.ts', 'Hostel data shaped for families; domain logic stays with hostel'],
  ['lib/class-teacher.ts', 'features/teacher/lib/class-teacher.ts', 'Only used by /api/teacher/my-class and the teacher screens'],
  ['lib/staff-task-files.ts', 'features/school-setup/lib/staff-task-files.ts', 'Client upload helper for the school files bucket; all importers are setup/workspace screens'],
  ['lib/staff-tasks.ts', 'features/staff-shell/lib/staff-tasks.ts', 'Staff task inbox model. NOTE: validTaskDate/schoolDate (67 importers) move to shared/lib/dates.ts in phase 3'],
  ['lib/imports.ts', 'features/school-setup/lib/imports.ts', 'CSV import of roster data during setup'],
  ['lib/invite-code-format.ts', 'features/people/lib/invite-code-format.ts'],
  ['lib/workspace-roles.ts', 'features/people/lib/workspace-roles.ts', 'Role model. NOTE: workspaceIdPattern (140 importers) moves to shared/lib/ids.ts in phase 3'],
  ['lib/model.ts', 'features/school-setup/lib/model.ts', 'Setup state model (School/Member/Department); cross-feature types imported via @/features/school-setup/lib/model'],
  ['lib/director-today.ts', 'features/director/lib/director-today.ts'],
  ['lib/dashboard-data.ts', 'features/account/lib/dashboard-data.ts', 'DEAD: only imported by dead components/dashboard.tsx'],
  ['lib/private-message-translation-assets.json', 'features/communications/lib/private-message-translation-assets.json', 'Read by scripts/prepare-message-translation.cjs (path string rewritten by the codemod)'],
  ['components/dashboard.tsx', 'features/account/components/dashboard.tsx', 'DEAD: legacy demo dashboard, no importers'],
  ['components/shell.tsx', 'features/school-setup/components/shell.tsx', 'DEAD: legacy setup shell, no importers'],
  ['components/setup-screen.tsx', 'features/school-setup/components/setup-screen.tsx', 'DEAD: legacy setup screen, only imported by dead shell.tsx'],
  ['components/signup-choice.tsx', 'features/account/components/signup-choice.tsx', 'DEAD: no importers'],
  ['components/staff-activity-overview.tsx', 'features/people/components/staff-activity-overview.tsx', 'DEAD: no importers'],
  ['components/invitation-accept.tsx', 'features/account/components/invitation-accept.tsx', 'Entry flow for /invite/accept (account), not people admin'],
  ['components/workspace-role-switcher.tsx', 'features/staff-shell/components/workspace-role-switcher.tsx', 'Role switcher in the director/staff/teacher/workspace shells'],
  ['components/workspace-tab-indicator.tsx', 'features/school-setup/components/workspace-tab-indicator.tsx', 'Only used by workspace-navigation.tsx'],
  ['components/workspace-family-access.tsx', 'features/family-portal/components/workspace-family-access.tsx', 'Workspace settings screen for the family portal; uses family-portals lib'],
  ['components/teacher-counselling-referrals.tsx', 'features/teacher/components/teacher-counselling-referrals.tsx', 'Teacher-only screen (audience rule); domain logic stays in counselling'],
  ['components/store-purchases.tsx', 'features/facilities/components/store-purchases.tsx', 'Facilities purchase requests (/api/staff/facilities/purchases), not the uniform/book store'],
  ['components/house-points.tsx', 'features/school-setup/components/house-points.tsx', 'Houses are configured in the workspace (/api/workspace/houses)'],
  ['lib/house-points.ts', 'features/school-setup/lib/house-points.ts'],
  ['components/razorpay-test-button.tsx', 'features/finance/components/razorpay-test-button.tsx'],
  ['components/academic-loop.css', 'features/academics/styles/academic-loop.css', 'Shared by timetable, attendance and substitutions screens'],
  ['components/gradebook.css', 'features/academics/styles/gradebook.css', 'Used by director marks and teacher gradebook'],
  ['components/account-signup.css', 'features/account/styles/account-signup.css'],
  ['components/account-signup-mac.css', 'features/account/styles/account-signup-mac.css'],
  ['components/wellbeing-check-in.css', 'features/counselling/styles/wellbeing-check-in.css', 'Used by staff wellbeing trends and the family check-in'],
  ['components/parent-teacher-reply-hours-settings.tsx', 'features/communications/components/parent-teacher-reply-hours-settings.tsx'],
  ['components/parent-teacher-reply-hours-settings.css', 'features/communications/components/parent-teacher-reply-hours-settings.css'],
];

// ---- whole-folder rules: [fromPrefix, toPrefix, reason] (sub-paths are preserved) ---------------------------------
const TREES = [
  ['features/', 'features/', 'Already in the target layout'],
  ['components/ui/', 'shared/ui/', 'Design-system primitives and shells'],
  ['components/motion-primitives/', 'shared/ui/motion/', 'motion-primitives.com registry components'],
  ['components/landing/', 'features/site/components/landing/', 'Public marketing site'],
  ['components/site/', 'features/site/components/', 'Public marketing site pages'],
  ['components/teacher/', 'features/teacher/components/', 'Teacher workspace'],
  ['components/director/', 'features/director/components/', 'Director workspace'],
  ['components/role-dashboard/', 'features/staff-shell/components/role-dashboard/', 'Role dashboards rendered by the staff shell and /platform/preview'],
  ['lib/teacher/', 'features/teacher/lib/', 'Teacher model'],
  ['lib/fonts/', 'server/documents/fonts/', 'PDF fonts; next.config.ts outputFileTracingIncludes and fs paths are rewritten by the codemod'],
];

// ---- file-stem rules for the flat components/, lib/ and lib/supabase/ folders (first match wins) ---------------
const STEMS = [
  [/^(staff-workspace-frame)$/, 'staff-shell'],
  [/^(admission|admissions)(-|$)|^sibling-priority-badge$/, 'admissions'],
  [/^alumni-/, 'alumni'],
  [/^(approvals|approvals-inbox|workspace-approval-routing)$/, 'communications'],
  [/^(arts-|performing-arts)/, 'arts'],
  [/^(authorised-pickup|certificate-requests|certificates|front-office-mail|front-office-mail-register|office-visitor-log|office-visitors|period-substitutions|period-cover)$/, 'front-office'],
  [/^(calendar-permission-slips|permission-slips|school-calendar|student-leave|student-leave-requests|academic-timetable|academic-teachers|workspace-timetable|homework|lesson-planner|gradebook)$/, 'academics'],
  [/^canteen/, 'canteen'],
  [/^(counselling|safeguarding$|wellbeing$)/, 'counselling'],
  [/^custom-department/, 'custom-department'],
  [/^director-/, 'director'],
  [/^(exam-datesheets|report-cards)$/, 'exams'],
  [/^facilities/, 'facilities'],
  [/^family-notice-/, 'communications'],
  [/^(family-|guardian-counselling-summaries$|student-wellbeing-check-in$)/, 'family-portal'],
  [/^(fee-ledger|fees|fee-response|razorpay-test)$/, 'finance'],
  [/^hostel/, 'hostel'],
  [/^(hr(-|$)|staff-hr$|staff-payslips$|staff-attendance$)/, 'hr'],
  [/^(it-|school-it)/, 'it'],
  [/^(lab-practicals|science-labs)$/, 'labs'],
  [/^library/, 'library'],
  [/^(medical-|medicine-stock)/, 'medical'],
  [/^(parent-teacher-|private-message-translation$|department-notice-inbox$|notice-archive-pagination$)/, 'communications'],
  [/^sports-/, 'sports'],
  [/^transport/, 'transport'],
  [/^uniform-book-/, 'store'],
  [/^(clerk-|live-auth$|login-screen$|signup-|account-|school-registration|school-board-field$|school-boards$|preregistration-form$|demo-auth$|demo-session-gate$|session-|connected-session-activity$|auth-providers$|retired-preview-accounts$|preview-account-cleanup$|pending-signup$|signup-source$|signup-verification$|signup-availability$)/, 'account'],
  [/^(school-inquiry|school-inquiry-contact|preregistration-email|public-analytics)$/, 'site'],
  [/^(invitation-|invitations$|invite-|workspace-invite$|teaching-invitation$|workspace-add-staff$|workspace-role-|workspace-roles$|people-|school-directory$|member-photos$|staff-members$|student-identifiers$|student-master-register$|student-register$|workspace-staff-activity$|workspace-activity-popup$|use-activity-unread$|invite-codes$)/, 'people'],
  [/^(school-achievements|school-logo|school-overview|school-profile|workspace-profile|academic-year|setup-|live-setup-context$|workspace-(campuses|classes|departments|page|shell|navigation)$|campus-|department-workspace|departments$|campuses$|classes$|workspace$|owner-workspace$|school-admin$|subject-autocomplete$|subject-suggestions$)/, 'school-setup'],
];

const CODE = /\.(tsx?|jsx?|mjs|cjs)$/;

export function buildMoveMap(root = DEFAULT_ROOT) {
  const graph = buildGraph(root);
  const all = graph.files.filter(f => !f.startsWith('src/app/'));
  const overrides = new Map(OVERRIDES.map(([from, to, reason]) => [`src/${from}`, {to: `src/${to}`, reason}]));
  const entries = [];
  const unmatched = [];
  const stemDomain = new Map(); // "src/components/<stem>" -> domain (for CSS co-location)
  const place = rel => {
    const o = overrides.get(rel);
    if (o) return {...o, rule: 'override'};
    for (const [from, to, reason] of TREES) if (rel.startsWith(`src/${from}`)) return {to: `src/${to}${rel.slice(4 + from.length)}`, reason: from === 'features/' ? undefined : reason, rule: 'tree'};
    if (rel === 'src/proxy.ts' || /^src\/(middleware|instrumentation(-client)?)\.(ts|js)$/.test(rel)) return {to: rel, reason: 'Next.js convention file: must stay at src/', rule: 'convention'};
    const m = rel.match(/^src\/(components|lib|lib\/supabase)\/([^/]+)$/);
    if (!m) return null;
    const [, dir, file] = m;
    const stem = file.replace(/\.[^.]+$/, '');
    const rule = STEMS.find(([re]) => re.test(stem));
    if (!rule) return null;
    const domain = rule[1];
    const node = graph.nodes[rel];
    let sub;
    if (file.endsWith('.css')) sub = null; // decided after all components are placed
    else if (dir === 'components') sub = /^use-.*\.ts$/.test(file) ? 'hooks' : 'components';
    else if (dir === 'lib/supabase') sub = 'server';
    else sub = node?.serverOnly ? 'server' : 'lib';
    return {domain, sub, file, stem, dir, rule: 'stem'};
  };
  const pending = [];
  for (const rel of all) {
    const p = place(rel);
    if (!p) { unmatched.push(rel); continue; }
    if (p.rule === 'stem') {
      if (p.sub) {
        const to = `src/features/${p.domain}/${p.sub}/${p.file}`;
        if (p.sub === 'components') stemDomain.set(`${p.dir}/${p.stem}`, p.domain);
        entries.push({from: rel, to, domain: p.domain});
      } else pending.push({rel, p});
    } else entries.push({from: rel, to: p.to, domain: domainOf(p.to), ...(p.reason ? {reason: p.reason} : {})});
  }
  // CSS: co-locate next to the same-stem component of the same domain, otherwise the domain styles/ folder.
  for (const {rel, p} of pending) {
    const owner = stemDomain.get(`${p.dir}/${p.stem}`);
    const to = owner === p.domain ? `src/features/${p.domain}/components/${p.file}` : `src/features/${p.domain}/styles/${p.file}`;
    entries.push({from: rel, to, domain: p.domain});
  }
  // Annotate dead / script-referenced files and the routes that use each file.
  const dead = new Set(graph.deadFiles);
  for (const e of entries) {
    if (dead.has(e.from)) e.status = 'dead';
    const refs = graph.nodes[e.from]?.pathRefs ?? [];
    if (refs.length) e.pathRefs = refs;
  }
  // Validate: unique targets, no target equal to an existing file that is not itself moving away.
  const errors = [];
  const byTarget = new Map();
  for (const e of entries) {
    const k = e.to.toLowerCase();
    if (byTarget.has(k)) errors.push(`collision: ${byTarget.get(k)} and ${e.from} -> ${e.to}`);
    byTarget.set(k, e.from);
  }
  const moving = new Set(entries.filter(e => e.from !== e.to).map(e => e.from.toLowerCase()));
  const existing = new Set(graph.files.map(f => f.toLowerCase()));
  for (const e of entries) if (e.from !== e.to && existing.has(e.to.toLowerCase()) && !moving.has(e.to.toLowerCase())) errors.push(`target exists: ${e.to}`);
  for (const u of unmatched) errors.push(`unmatched: ${u}`);
  return {graph, entries, errors};
}

function domainOf(to) {
  let m = to.match(/^src\/features\/([^/]+)\//);
  if (m) return m[1];
  m = to.match(/^src\/(shared|server)\/([^/]+)\//);
  if (m) return `${m[1]}/${m[2]}`;
  return 'root';
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const root = path.resolve(arg('--root') ?? DEFAULT_ROOT);
  const out = path.resolve(arg('--out') ?? path.join(here, 'move-map.json'));
  const {entries, errors} = buildMoveMap(root);
  if (errors.length) { for (const e of errors) console.error('ERROR ' + e); process.exit(1); }
  const domains = {};
  for (const e of entries.sort((a, b) => a.from.localeCompare(b.from))) {
    const {domain, ...rest} = e;
    (domains[domain] ??= []).push(rest);
  }
  const sorted = Object.fromEntries(Object.keys(domains).sort().map(k => [k, domains[k]]));
  const moves = entries.filter(e => e.from !== e.to).length;
  const map = {
    version: 1,
    generatedBy: 'node scripts/refactor/build-move-map.mjs',
    note: 'Paths are relative to the app root (AcademyOS/desktop). src/app/** route files are not listed: they stay and only get import updates. Entries with from === to are listed for completeness and are skipped by apply-moves. status "dead" = unreachable from any route/proxy (delete instead of moving).',
    stats: {files: entries.length, moves, unchanged: entries.length - moves, dead: entries.filter(e => e.status === 'dead').length,
      byDomain: Object.fromEntries(Object.entries(sorted).map(([k, v]) => [k, v.filter(e => e.from !== e.to).length]))},
    domains: sorted,
  };
  if (process.argv.includes('--check')) { console.log(JSON.stringify(map.stats, null, 1)); process.exit(0); }
  fs.writeFileSync(out, JSON.stringify(map, null, 1) + '\n');
  console.log(`move-map: ${entries.length} files, ${moves} moves, ${map.stats.dead} dead -> ${path.relative(process.cwd(), out)}`);
  for (const [k, v] of Object.entries(map.stats.byDomain)) console.log(`  ${k.padEnd(22)} ${v}`);
}
