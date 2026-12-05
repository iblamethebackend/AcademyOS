#!/usr/bin/env node
// Codemod: move files per scripts/refactor/move-map.json and rewrite every import that points at them.
//
//   node scripts/refactor/apply-moves.mjs                     # dry run (default): prints the plan, touches nothing
//   node scripts/refactor/apply-moves.mjs --apply             # git mv (or plain rename outside git) + rewrite imports
//   options: --root <appDir>  --map <move-map.json>  --domains hr,finance  --skip-dead  --no-git  --verbose
//            --report <file.json>
//
// What gets rewritten (all files under src/**, moved or not):
//   static import / export-from / import() / require() / import('x').T type queries / CSS @import
//   relative and '@/' specifiers, with or without extension, directory (index) imports
//   path strings 'src/…', './src/…', '../src/…' in src/**, scripts/**, next.config.ts (fonts, JSON manifests)
//   components.json shadcn aliases when lib/utils.ts moves
// Specifier style: '@/' stays '@/'. A relative specifier that needs rewriting stays relative only if the target ends
// up in the same folder or below ('./x'); otherwise it becomes an '@/' alias (no '../' chains across features).
// CSS @import and path strings always stay relative / literal (bundler CSS aliases are not guaranteed).
// Specifiers whose resolution does not change are left byte-identical.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DEFAULT_ROOT, loadTs, walk, makeResolver, extractSpecifiers, isCode, isCss, parse, PATH_STRING_RE, externalTextFiles} from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const arg = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const root = path.resolve(arg('--root') ?? DEFAULT_ROOT);
const mapFile = path.resolve(arg('--map') ?? path.join(here, 'move-map.json'));
const APPLY = flag('--apply');
const VERBOSE = flag('--verbose');
const onlyDomains = arg('--domains')?.split(',').map(s => s.trim()).filter(Boolean);
const TS_EXT = /\.(d\.ts|tsx?|jsx?|mts|cts|mjs|cjs)$/;

function inGit() {
  if (flag('--no-git')) return false;
  try { return execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8'}).trim() === 'true'; } catch { return false; }
}

function loadMoves() {
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
  const moves = [];
  for (const [domain, list] of Object.entries(map.domains)) {
    if (onlyDomains && !onlyDomains.includes(domain)) continue;
    for (const e of list) {
      if (e.from === e.to) continue;
      if (flag('--skip-dead') && e.status === 'dead') continue;
      moves.push({...e, domain});
    }
  }
  return moves;
}

function main() {
  const ts = loadTs(root);
  const warnings = [];
  const files = walk(root, 'src');
  const fileSet = new Set(files);
  const lowerSet = new Map(files.map(f => [f.toLowerCase(), f]));
  const moves = [];
  for (const m of loadMoves()) {
    if (fileSet.has(m.from)) moves.push(m);
    else if (lowerSet.has(m.from.toLowerCase())) { warnings.push(`case differs on disk: ${m.from} is ${lowerSet.get(m.from.toLowerCase())}`); moves.push({...m, from: lowerSet.get(m.from.toLowerCase())}); }
    else if (fileSet.has(m.to)) warnings.push(`already moved: ${m.to}`);
    else warnings.push(`source missing (skipped): ${m.from}`);
  }
  const moveOf = new Map(moves.map(m => [m.from, m.to]));
  const finalOf = f => moveOf.get(f) ?? f;
  const targets = new Map();
  for (const m of moves) {
    const k = m.to.toLowerCase();
    if (targets.has(k)) throw new Error(`two files move to ${m.to}`);
    if (lowerSet.has(k) && !moveOf.has(lowerSet.get(k))) throw new Error(`target exists and is not moving away: ${m.to}`);
    targets.set(k, m.from);
  }
  const resolve = makeResolver(files);
  const stats = {moves: moves.length, filesEdited: 0, specifiers: 0, pathStrings: 0, unresolved: 0};
  const edits = new Map(); // old path -> new content
  const samples = [];

  const newSpecifier = (importerNew, targetNew, orig, r, literal) => {
    let p = targetNew;
    if (r.index) p = /\/index\.[^/]+$/.test(targetNew) ? targetNew.replace(/\/index\.[^/]+$/, '') : targetNew.replace(TS_EXT, '');
    else if (r.ext !== '' || r.jsToTs) p = targetNew.replace(TS_EXT, ''); // spec omitted the extension
    let rel = path.posix.relative(path.posix.dirname(importerNew), p);
    if (!rel.startsWith('.')) rel = './' + rel;
    if (literal) return rel; // CSS @import
    if (orig.startsWith('@/')) return '@/' + p.slice(4);
    return rel.startsWith('./') ? rel : '@/' + p.slice(4);
  };

  const rewritePathStrings = (text, onHit) => text.replace(PATH_STRING_RE, (whole, prefix, p) => {
    const to = moveOf.get(p);
    if (!to) return whole;
    onHit(p, to);
    return prefix + to;
  });

  for (const f of files) {
    if (!isCode(f) && !isCss(f)) continue;
    const abs = path.join(root, f);
    const text = fs.readFileSync(abs, 'utf8');
    const importerNew = finalOf(f);
    const sf = isCode(f) ? parse(ts, f, text) : undefined;
    const specs = extractSpecifiers(ts, f, text, sf);
    const reps = [];
    for (const s of specs) {
      const r = resolve(f, s.spec);
      if (!r) continue;
      if (r.unresolved) { stats.unresolved++; warnings.push(`unresolved (left as is): ${f} -> ${s.spec}`); continue; }
      if (r.caseMismatch) warnings.push(`case mismatch fixed: ${f} -> ${s.spec} (${r.file})`);
      const targetNew = finalOf(r.file);
      if (importerNew === f && targetNew === r.file && !r.caseMismatch) continue;
      const next = newSpecifier(importerNew, targetNew, s.spec, r, s.kind === 'css-import');
      if (next === s.spec) continue;
      const quote = text[s.start];
      reps.push({start: s.start, end: s.end, value: quote + next + quote});
      if (samples.length < 25 || VERBOSE) samples.push(`${f}: '${s.spec}' -> '${next}'`);
    }
    let out = text;
    for (const r of reps.sort((a, b) => b.start - a.start)) out = out.slice(0, r.start) + r.value + out.slice(r.end);
    stats.specifiers += reps.length;
    out = rewritePathStrings(out, (p, to) => { stats.pathStrings++; samples.push(`${f}: path '${p}' -> '${to}'`); });
    if (/\bimport\(\s*`/.test(text)) warnings.push(`template-literal import() not rewritten: ${f}`);
    if (out !== text) edits.set(f, out);
  }
  // Path strings outside src/ (review scripts, next.config.ts) and shadcn aliases.
  const outside = new Map();
  for (const f of externalTextFiles(root)) {
    const abs = path.join(root, f);
    let text = fs.readFileSync(abs, 'utf8');
    let out = rewritePathStrings(text, (p, to) => { stats.pathStrings++; if (VERBOSE) samples.push(`${f}: path '${p}' -> '${to}'`); });
    if (f === 'components.json' && moveOf.has('src/lib/utils.ts')) {
      const cfg = JSON.parse(out);
      const utils = '@/' + moveOf.get('src/lib/utils.ts').slice(4).replace(TS_EXT, '');
      cfg.aliases = {...cfg.aliases, utils, lib: utils.replace(/\/[^/]+$/, ''), ...(moveOf.has('src/components/ui/mac-chrome.tsx') ? {ui: '@/shared/ui', components: '@/shared/ui', hooks: '@/shared/hooks'} : {})};
      out = JSON.stringify(cfg, null, 2) + '\n';
    }
    if (out !== text) outside.set(f, out);
  }
  // tsconfig: '@/*' -> './src/*' already covers @/features, @/shared and @/server. Only add it if missing.
  const tsconfigPath = path.join(root, 'tsconfig.json');
  let tsconfigNote = 'tsconfig.json: "@/*" -> "./src/*" covers @/features/*, @/shared/*, @/server/* (no change)';
  let tsconfigOut;
  if (fs.existsSync(tsconfigPath)) {
    const raw = fs.readFileSync(tsconfigPath, 'utf8');
    const cfg = JSON.parse(raw);
    const paths = cfg.compilerOptions?.paths ?? {};
    if (!paths['@/*']?.some(p => p.replace(/^\.\//, '') === 'src/*')) {
      cfg.compilerOptions = {...cfg.compilerOptions, paths: {...paths, '@/*': ['./src/*']}};
      tsconfigOut = JSON.stringify(cfg, null, 2) + '\n';
      tsconfigNote = 'tsconfig.json: added "@/*" -> "./src/*"';
    }
  }
  stats.filesEdited = edits.size + outside.size;

  // ---- report ----
  const byDomain = {};
  for (const m of moves) byDomain[m.domain] = (byDomain[m.domain] ?? 0) + 1;
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'}  root=${root}`);
  console.log(`moves ${stats.moves}  files edited ${stats.filesEdited} (src ${edits.size}, outside src ${outside.size})  specifiers rewritten ${stats.specifiers}  path strings ${stats.pathStrings}  unresolved left ${stats.unresolved}`);
  console.log('by domain: ' + Object.entries(byDomain).sort().map(([k, v]) => `${k}=${v}`).join(' '));
  console.log(tsconfigNote);
  for (const s of samples.slice(0, VERBOSE ? Infinity : 25)) console.log('  ' + s);
  if (!VERBOSE && samples.length > 25) console.log(`  … ${samples.length - 25} more (--verbose)`);
  for (const w of warnings) console.log('WARN ' + w);
  const reportFile = arg('--report');
  if (reportFile) fs.writeFileSync(path.resolve(reportFile), JSON.stringify({stats, byDomain, warnings, moves: moves.map(m => [m.from, m.to]), edited: [...edits.keys(), ...outside.keys()]}, null, 1));
  if (!APPLY) { console.log('dry run only: re-run with --apply'); return; }

  // ---- apply: move first (so git records renames), then write rewritten content at the new location ----
  const git = inGit();
  console.log(git ? 'moving with git mv' : 'moving with fs.renameSync (not a git work tree)');
  for (const m of moves) {
    const fromAbs = path.join(root, m.from);
    const toAbs = path.join(root, m.to);
    fs.mkdirSync(path.dirname(toAbs), {recursive: true});
    if (git) execFileSync('git', ['mv', '-k', '--', m.from, m.to], {cwd: root, stdio: ['ignore', 'ignore', 'pipe']});
    if (fs.existsSync(fromAbs) && !fs.existsSync(toAbs)) fs.renameSync(fromAbs, toAbs); // untracked files: git mv -k skips them
    if (!fs.existsSync(toAbs)) throw new Error(`move failed: ${m.from} -> ${m.to}`);
  }
  for (const [f, content] of edits) fs.writeFileSync(path.join(root, finalOf(f)), content);
  for (const [f, content] of outside) fs.writeFileSync(path.join(root, f), content);
  if (tsconfigOut) fs.writeFileSync(tsconfigPath, tsconfigOut);
  // Remove folders emptied by the moves.
  const dirs = [...new Set(moves.map(m => path.posix.dirname(m.from)))].sort((a, b) => b.length - a.length);
  for (const d of dirs) {
    for (let cur = d; cur.startsWith('src/') && cur !== 'src'; cur = path.posix.dirname(cur)) {
      const abs = path.join(root, cur);
      if (fs.existsSync(abs) && fs.readdirSync(abs).length === 0) fs.rmdirSync(abs); else break;
    }
  }
  // Post-check: every local specifier must still resolve.
  const after = walk(root, 'src');
  const resolveAfter = makeResolver(after);
  let broken = 0;
  for (const f of after) {
    if (!isCode(f) && !isCss(f)) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const s of extractSpecifiers(ts, f, text)) {
      const r = resolveAfter(f, s.spec);
      if (r?.unresolved) { broken++; console.log(`BROKEN ${f} -> ${s.spec}`); }
    }
  }
  console.log(`done: ${moves.length} moved, ${stats.filesEdited} files rewritten, ${broken} unresolved specifiers after apply (before: ${stats.unresolved})`);
  if (broken > stats.unresolved) process.exitCode = 1;
}

main();
