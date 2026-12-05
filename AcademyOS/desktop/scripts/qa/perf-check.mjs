// Dashboard performance check: signs in as each QA role on a running (production) server and, for the role's
// home and sidebar sections, records document TTFB, DOMContentLoaded, "content ready" (no spinner, skeleton,
// [aria-busy=true] or workspace loading screen, and no API request in flight), the number and total time of
// API calls and the slowest requests. Writes a table to stdout and JSON to test-results/perf/<label>.json.
// Usage: BASE_URL=http://127.0.0.1:3013 node scripts/qa/perf-check.mjs [role...] [--label=baseline] [--runs=2] [--sections=8]
import {chromium} from 'playwright';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {liveBase as base, qaPassword} from './live-session.mjs';

// Signs in through the same endpoint as the login form, then opens the role's home directly (an account that owns
// several schools would otherwise stop at the school chooser on /dashboard).
async function enter(page, address, home) {
  const blank = base + '/__qa-sign-in';
  await page.route(blank, route => route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>qa</title>'}));
  await page.goto(blank, {waitUntil: 'load', timeout: 30000});
  await page.unroute(blank);
  for (let attempt = 1; ; attempt++) {
    const result = await page.evaluate(async body => {
      const response = await fetch('/api/account/entry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      return {status: response.status, error: (await response.json().catch(() => ({}))).error};
    }, {action: 'sign-in', email: address, password: qaPassword});
    if (result.status === 200) break;
    if (attempt >= 4) throw new Error(`sign-in ${address} -> ${result.status} ${result.error ?? ''}`);
    await page.waitForTimeout(3000 * attempt);
  }
  await page.goto(base + home, {waitUntil: 'domcontentloaded', timeout: 120000});
  return new URL(page.url()).pathname;
}

const args = process.argv.slice(2);
const option = (name, fallback) => (args.find(arg => arg.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=')[1];
const filters = args.filter(arg => !arg.startsWith('--'));
const label = option('label', 'run');
const runs = Math.max(1, Number(option('runs', 2)));
const maxSections = Number(option('sections', 8));
const compare = option('compare', '');

const roles = [
  ['owner', '/workspace'], ['director', '/director'], ['principal', '/staff'], ['teacher', '/teacher'], ['finance', '/staff'],
  ['admissions', '/staff'], ['front-office', '/staff'], ['hr', '/staff'], ['exams', '/staff'], ['library', '/staff'],
  ['labs', '/staff'], ['arts', '/staff'], ['sports', '/staff'], ['facilities', '/staff'], ['transport', '/staff'],
  ['medical', '/staff'], ['counsellor', '/staff'], ['safeguarding', '/staff'], ['it', '/staff'], ['hostel', '/staff'],
  ['canteen', '/staff'], ['store', '/staff'], ['alumni', '/staff'], ['communications', '/staff'], ['department', '/staff'],
  ['parent', '/family'], ['student', '/family'],
].map(([role, home]) => ({role, home, email: `${role}@qa.academyos.test`}))
  .filter(({role}) => !filters.length || filters.includes(role));

const busySelector = '[aria-busy="true"], .app-loading, .app-skeleton, .workspace-loading-shell, .workspace-loading-pending, .workspace-inline-skeleton';

async function measure(page, url) {
  const api = new Map();
  const onRequest = request => {
    const path = request.url().replace(base, '');
    if (path.startsWith('/api/')) api.set(request, {path: path.split('?')[0], query: path.includes('?'), method: request.method(), start: Date.now()});
  };
  const onDone = request => {
    const item = api.get(request);
    if (!item || item.end) return;
    item.end = Date.now();
    // Server time: request sent -> first response byte (excludes the browser's connection queue).
    try { const timing = request.timing(); if (timing.responseStart > 0) item.server = Math.round(timing.responseStart - Math.max(0, timing.requestStart)); } catch {}
  };
  page.on('request', onRequest);
  page.on('requestfinished', onDone);
  page.on('requestfailed', onDone);
  const started = Date.now();
  let status = 0;
  try {
    const response = await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 120000});
    status = response?.status() ?? 0;
  } catch (error) { status = -1; }
  // Content is ready once nothing is busy and no API call has been in flight for 600 ms.
  let readyAt = 0, quietSince = 0;
  const deadline = started + 30000;
  while (Date.now() < deadline) {
    const busy = await page.evaluate(selector => [...document.querySelectorAll(selector)].some(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    }), busySelector).catch(() => true);
    const inflight = [...api.values()].some(item => !item.end);
    const now = Date.now();
    if (!busy && !inflight) {
      if (!quietSince) { quietSince = now; readyAt = now - started; }
      if (now - quietSince >= 600) break;
    } else quietSince = 0;
    await page.waitForTimeout(40);
  }
  if (!quietSince) readyAt = -1;
  const nav = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0];
    return entry ? {ttfb: Math.round(entry.responseStart - entry.requestStart), dcl: Math.round(entry.domContentLoadedEventEnd)} : null;
  }).catch(() => null);
  page.off('request', onRequest); page.off('requestfinished', onDone); page.off('requestfailed', onDone);
  const calls = [...api.values()].map(item => ({path: item.path, method: item.method, ms: (item.end ?? Date.now()) - item.start, server: item.server ?? -1}));
  const landed = new URL(page.url()).pathname;
  return {
    url: url.replace(base, ''), landed, status, ttfb: nav?.ttfb ?? -1, dcl: nav?.dcl ?? -1, ready: readyAt,
    apiCount: calls.length, apiTotal: calls.reduce((sum, call) => sum + call.ms, 0), apiMax: Math.max(0, ...calls.map(call => call.ms)), serverMax: Math.max(0, ...calls.map(call => call.server)),
    slowest: calls.sort((a, b) => b.ms - a.ms).slice(0, 5),
  };
}

async function sections(page, home) {
  const links = await page.$$eval('.app-sidebar nav a[href], .app-sidebar a[href]', anchors => anchors.map(anchor => anchor.getAttribute('href')));
  return [...new Set([home, ...links.filter(href => href && href.startsWith('/') && !href.startsWith('/login'))
    .map(href => href.split('#')[0]).filter(href => href.startsWith(home))])].slice(0, maxSections);
}

const browser = await chromium.launch({channel: 'msedge'});
const results = [];
for (const account of roles) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const row = {role: account.role, pages: []};
  try {
    const landed = await enter(page, account.email, account.home);
    if (!landed.startsWith(account.home)) row.error = `landed on ${landed}`;
    await page.waitForTimeout(500);
    const targets = await sections(page, account.home);
    for (const target of targets) {
      const samples = [];
      for (let run = 0; run < runs; run++) samples.push(await measure(page, base + target));
      // The last run is the warm sample; earlier runs stay in the JSON for cold-start comparisons.
      row.pages.push({...samples.at(-1), samples: samples.map(({ttfb, dcl, ready, apiCount, apiMax, serverMax}) => ({ttfb, dcl, ready, apiCount, apiMax, serverMax}))});
    }
  } catch (error) { row.error = error.message.split('\n')[0].slice(0, 200); }
  await context.close();
  results.push(row);
  for (const item of row.pages) {
    console.log(`${account.role.padEnd(14)} ${item.url.padEnd(34).slice(0, 34)} ttfb ${String(item.ttfb).padStart(5)}  dcl ${String(item.dcl).padStart(5)}  ready ${String(item.ready).padStart(6)}  api ${String(item.apiCount).padStart(3)} max ${String(item.apiMax).padStart(5)} srv ${String(item.serverMax).padStart(5)}  ${item.slowest[0] ? item.slowest[0].path + ' ' + item.slowest[0].ms + '/' + item.slowest[0].server : ''}`);
  }
  if (row.error) console.log(`${account.role.padEnd(14)} ERROR ${row.error}`);
}
await browser.close();
mkdirSync('test-results/perf', {recursive: true});
writeFileSync(`test-results/perf/${label}.json`, JSON.stringify({label, base, at: new Date().toISOString(), runs, results}, null, 1));
const all = results.flatMap(row => row.pages);
const median = values => { const sorted = values.filter(v => v >= 0).sort((a, b) => a - b); return sorted.length ? sorted[Math.floor(sorted.length / 2)] : -1; };
console.log(`\n${label}: ${all.length} pages  median ttfb ${median(all.map(p => p.ttfb))}  median ready ${median(all.map(p => p.ready))}  max ready ${Math.max(...all.map(p => p.ready))}  pages ready >1.5s: ${all.filter(p => p.ready > 1500 || p.ready < 0).length}  requests >800ms: ${all.reduce((n, p) => n + p.slowest.filter(s => s.ms > 800).length, 0)}`);

// Before/after per role: best of the runs for each page (the machine and database are shared, so single samples are noisy).
if (compare && existsSync(`test-results/perf/${compare}.json`)) {
  const before = JSON.parse(readFileSync(`test-results/perf/${compare}.json`, 'utf8')).results;
  const best = (page, key) => Math.min(...(page.samples ?? [page]).map(sample => sample[key]).filter(value => value >= 0));
  const summary = rows => Object.fromEntries(rows.map(row => [row.role, row.pages.length ? {
    pages: row.pages.length,
    ttfb: Math.max(...row.pages.map(page => best(page, 'ttfb'))),
    ready: Math.max(...row.pages.map(page => best(page, 'ready'))),
    apiMax: Math.max(...row.pages.map(page => best(page, 'apiMax'))),
    apiCount: Math.max(...row.pages.map(page => page.apiCount)),
  } : null]));
  const old = summary(before), now = summary(results);
  const lines = ['| role | pages | worst TTFB before -> after (ms) | worst content ready before -> after (ms) | slowest API before -> after (ms) | API calls |', '|---|---|---|---|---|---|'];
  for (const role of Object.keys(now)) {
    const a = old[role], b = now[role];
    if (!b) continue;
    lines.push(`| ${role} | ${b.pages} | ${a ? a.ttfb : '-'} -> ${b.ttfb} | ${a ? a.ready : '-'} -> ${b.ready} | ${a ? a.apiMax : '-'} -> ${b.apiMax} | ${b.apiCount} |`);
  }
  const table = lines.join(String.fromCharCode(10));
  writeFileSync(`test-results/perf/${label}-vs-${compare}.md`, table + String.fromCharCode(10));
  console.log(String.fromCharCode(10) + table);
}
