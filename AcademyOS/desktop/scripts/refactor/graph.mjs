#!/usr/bin/env node
// Import graph for AcademyOS `src/**`.
//
//   node scripts/refactor/graph.mjs [--root <appDir>] [--out <file.json>] [--quiet]
//
// Parses every .ts/.tsx/.js/.mjs/.css file with the TypeScript compiler API (no type-checking, so it is cheap)
// and records static imports, `export … from`, dynamic `import()`, `require()`, `import('x').T` type imports and
// CSS `@import`. Specifiers are resolved like tsconfig `moduleResolution: bundler` + `@/* -> src/*`.
// Also records plain path strings such as `src/lib/fonts/x.ttf` found in src/, scripts/ and next.config.ts, so
// files that are only loaded from disk (fonts, JSON manifests, review scripts) are never reported as dead.
//
// The module is also imported by apply-moves.mjs and build-move-map.mjs (helpers are exported).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(here, '..', '..');
export const CODE_EXT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
export const RESOLVE_EXT = ['', ...CODE_EXT, '.d.ts', '.json', '.css'];
const SKIP_DIRS = new Set(['node_modules', '.next', '.next-preview', '.git', 'test-results']);
// Next.js file conventions that are framework entry points (never "imported" by our code).
const NEXT_ENTRY = /(^|\/)(page|layout|route|loading|error|global-error|not-found|template|default|forbidden|unauthorized|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.(tsx?|jsx?)$/;

export const toPosix = p => p.split(path.sep).join('/');
export const isCode = f => CODE_EXT.some(e => f.endsWith(e));
export const isCss = f => f.endsWith('.css');

export function loadTs(root = DEFAULT_ROOT) {
  for (const base of [root, DEFAULT_ROOT]) {
    try { return createRequire(path.join(base, 'package.json'))('typescript'); } catch {}
  }
  throw new Error('typescript not found (run npm install in the app)');
}

/** Sorted root-relative posix paths of every file under `dir` (default `src`). */
export function walk(root, dir = 'src') {
  const out = [];
  const visit = rel => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, {withFileTypes: true})) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(child); else if (entry.isFile()) out.push(child);
    }
  };
  visit(dir);
  return out.sort();
}

function scriptKind(ts, file) {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.(m|c)?js$/.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function parse(ts, file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(ts, file));
}

/**
 * Every module specifier in a file with its exact string-literal span (quotes included).
 * names: imported binding names ('default', 'x', …) or ['*'] when everything may be used; [] for side-effect imports.
 */
export function extractSpecifiers(ts, file, text, sf) {
  const out = [];
  if (isCss(file)) {
    const re = /@import\s+(?:url\(\s*)?(['"])([^'"]+)\1/g;
    for (let m; (m = re.exec(text));) {
      const start = m.index + m[0].lastIndexOf(m[1] + m[2]);
      out.push({spec: m[2], start, end: start + m[2].length + 2, kind: 'css-import', names: [], typeOnly: false});
    }
    return out;
  }
  if (!isCode(file)) return out;
  sf ??= parse(ts, file, text);
  const add = (lit, kind, names, typeOnly = false) => {
    if (!lit || !ts.isStringLiteralLike(lit)) return;
    out.push({spec: lit.text, start: lit.getStart(sf), end: lit.getEnd(), kind, names, typeOnly});
  };
  const visit = node => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const names = [];
      if (clause) {
        if (clause.name) names.push('default');
        const b = clause.namedBindings;
        if (b && ts.isNamespaceImport(b)) names.push('*');
        else if (b) for (const el of b.elements) names.push((el.propertyName ?? el.name).text);
      }
      add(node.moduleSpecifier, clause ? 'import' : 'side-effect', names, !!clause?.isTypeOnly);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const c = node.exportClause;
      const names = !c || ts.isNamespaceExport(c) ? ['*'] : c.elements.map(el => (el.propertyName ?? el.name).text);
      add(node.moduleSpecifier, 're-export', names, node.isTypeOnly);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node.moduleReference.expression, 'import-equals', ['*']);
    } else if (ts.isCallExpression(node) && node.arguments.length) {
      const callee = node.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0], 'dynamic', ['*']);
      else if (ts.isIdentifier(callee) && callee.text === 'require') add(node.arguments[0], 'require', ['*']);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      const q = node.qualifier;
      const first = q ? (ts.isIdentifier(q) ? q.text : firstIdent(ts, q)) : '*';
      add(node.argument.literal, 'import-type', [first], true);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function firstIdent(ts, q) {
  while (q && !ts.isIdentifier(q)) q = q.left;
  return q ? q.text : '*';
}

/** Top-level exports of a module: [{name, type: boolean}] plus star re-export specifiers. */
export function extractExports(ts, sf) {
  const names = [];
  const has = (n, k) => n.modifiers?.some(m => m.kind === k);
  const bindNames = (b, acc) => {
    if (ts.isIdentifier(b)) acc.push(b.text);
    else for (const el of b.elements) if (!ts.isOmittedExpression(el)) bindNames(el.name, acc);
    return acc;
  };
  for (const st of sf.statements) {
    if (ts.isExportAssignment(st)) { names.push({name: 'default', type: false}); continue; }
    if (ts.isExportDeclaration(st)) {
      const c = st.exportClause;
      if (c && ts.isNamedExports(c)) for (const el of c.elements) names.push({name: el.name.text, type: st.isTypeOnly || el.isTypeOnly});
      else if (c && ts.isNamespaceExport(c)) names.push({name: c.name.text, type: false});
      continue;
    }
    if (!has(st, ts.SyntaxKind.ExportKeyword)) continue;
    if (has(st, ts.SyntaxKind.DefaultKeyword)) { names.push({name: 'default', type: false}); continue; }
    const type = ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st);
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) for (const n of bindNames(d.name, [])) names.push({name: n, type: false});
    else if (st.name && ts.isIdentifier(st.name)) names.push({name: st.name.text, type});
  }
  return names;
}

/** Resolver bound to the real file list: exact-case first, then a case-insensitive fallback that is flagged. */
export function makeResolver(fileList) {
  const set = new Set(fileList);
  const lower = new Map(fileList.map(f => [f.toLowerCase(), f]));
  const tryBase = base => {
    for (const ext of RESOLVE_EXT) if (set.has(base + ext)) return {file: base + ext, ext};
    for (const ext of CODE_EXT) if (set.has(`${base}/index${ext}`)) return {file: `${base}/index${ext}`, index: true};
    const js = base.match(/^(.*)\.(m|c)?jsx?$/);
    if (js) for (const ext of ['.ts', '.tsx', '.mts', '.cts']) if (set.has(js[1] + ext)) return {file: js[1] + ext, jsToTs: true};
    return null;
  };
  return function resolve(fromFile, spec) {
    let base;
    if (spec.startsWith('@/')) base = 'src/' + spec.slice(2);
    else if (spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../')) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
    else return null; // package import
    base = base.replace(/\/$/, '');
    const hit = tryBase(base);
    if (hit) return hit;
    for (const ext of RESOLVE_EXT) {
      const real = lower.get((base + ext).toLowerCase());
      if (real) return {file: real, caseMismatch: true};
    }
    return {unresolved: true, base};
  };
}

// Path strings like 'src/lib/fonts/x.ttf', './src/lib/model.ts' or '../src/lib/x.json' (fs reads, next.config
// tracing, review scripts). Group 1 is the optional ./ or ../ prefix, group 2 the root-relative src path.
export const PATH_STRING_RE = /(?<![\w@.\-/])((?:\.{1,2}\/)*)(src\/[\w@()[\].\-/]*[\w)\]]\.[A-Za-z0-9]+)/g;
export function externalTextFiles(root) {
  const files = walk(root, 'scripts').filter(f => /\.(c|m)?[jt]sx?$/.test(f) && !f.startsWith('scripts/refactor/'));
  for (const f of ['next.config.ts', 'next.config.mjs', 'postcss.config.mjs', 'components.json', 'package.json']) if (fs.existsSync(path.join(root, f))) files.push(f);
  return files;
}

export function buildGraph(root = DEFAULT_ROOT) {
  const ts = loadTs(root);
  const files = walk(root, 'src');
  const resolve = makeResolver(files);
  const nodes = Object.fromEntries(files.map(f => [f, {imports: [], importedBy: [], exports: [], starFrom: [], client: false, serverOnly: false, entry: false, pathRefs: []}]));
  const edges = [];
  const unresolved = [];
  const caseMismatches = [];
  for (const f of files) {
    if (!isCode(f) && !isCss(f)) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const node = nodes[f];
    let sf;
    if (isCode(f)) {
      sf = parse(ts, f, text);
      node.client = /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(text);
      node.exports = extractExports(ts, sf);
      node.entry = f.startsWith('src/app/') && NEXT_ENTRY.test(f) || /^src\/(proxy|middleware|instrumentation(-client)?)\.(ts|js)$/.test(f);
      for (const m of text.matchAll(PATH_STRING_RE)) {
        const target = m[2];
        if (nodes[target] && target !== f) edges.push({from: f, to: target, kind: 'path-string', names: ['*'], typeOnly: false, spec: m[0]});
      }
    }
    for (const s of extractSpecifiers(ts, f, text, sf)) {
      if (s.spec === 'server-only') node.serverOnly = true;
      if (s.spec === 'client-only') node.client = true;
      const r = resolve(f, s.spec);
      if (!r) continue;
      if (r.unresolved) { unresolved.push({from: f, spec: s.spec}); continue; }
      if (r.caseMismatch) caseMismatches.push({from: f, spec: s.spec, file: r.file});
      if (s.kind === 're-export' && s.names[0] === '*') node.starFrom.push(r.file);
      edges.push({from: f, to: r.file, kind: s.kind, names: s.names, typeOnly: s.typeOnly, spec: s.spec});
    }
  }
  const external = [];
  for (const f of externalTextFiles(root)) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const hits = new Set();
    for (const m of text.matchAll(PATH_STRING_RE)) {
      const target = m[2];
      if (nodes[target]) hits.add(target);
    }
    for (const t of hits) { external.push({from: f, to: t}); nodes[t].pathRefs.push(f); }
  }
  for (const e of edges) {
    nodes[e.from].imports.push(e.to);
    nodes[e.to].importedBy.push(e.from);
  }
  for (const n of Object.values(nodes)) { n.imports = [...new Set(n.imports)].sort(); n.importedBy = [...new Set(n.importedBy)].sort(); }

  const entries = files.filter(f => nodes[f].entry);
  const out = new Map(files.map(f => [f, []]));
  const outRuntime = new Map(files.map(f => [f, []]));
  for (const e of edges) { out.get(e.from).push(e.to); if (!e.typeOnly) outRuntime.get(e.from).push(e.to); }
  const bfs = (starts, adj) => {
    const seen = new Set(starts);
    const queue = [...starts];
    while (queue.length) for (const n of adj.get(queue.shift()) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    return seen;
  };
  const reachable = bfs(entries, out);
  const runtimeReachable = bfs(entries, outRuntime);
  const routesUsing = Object.fromEntries(files.map(f => [f, []]));
  for (const entry of entries) for (const f of bfs([entry], out)) if (f !== entry) routesUsing[f].push(entry);

  // Unused exports: names never imported (namespace/dynamic/star imports count as "everything used").
  const used = new Map(files.map(f => [f, new Set()]));
  for (const e of edges) for (const n of e.names) used.get(e.to).add(n);
  for (let changed = true; changed;) { // propagate through `export * from`
    changed = false;
    for (const f of files) for (const src of nodes[f].starFrom) for (const n of used.get(f)) if (!used.get(src).has(n)) { used.get(src).add(n); changed = true; }
  }
  const unusedExports = {};
  for (const f of files) {
    const n = nodes[f];
    if (n.entry || !isCode(f) || used.get(f).has('*') || n.pathRefs.length) continue;
    const dead = n.exports.filter(x => !used.get(f).has(x.name)).map(x => x.type ? `type ${x.name}` : x.name);
    if (dead.length) unusedExports[f] = dead;
  }
  const deadFiles = files.filter(f => !reachable.has(f) && !nodes[f].pathRefs.length);
  const scriptOnly = files.filter(f => !reachable.has(f) && nodes[f].pathRefs.length);
  const typeOnlyReachable = files.filter(f => reachable.has(f) && !runtimeReachable.has(f) && isCode(f));
  return {root, files, nodes, edges, external, entries, unresolved, caseMismatches, deadFiles, scriptOnly, typeOnlyReachable, unusedExports, routesUsing};
}

/** Route key for an app entry file, e.g. src/app/api/staff/hr/route.ts -> /api/staff/hr */
export const routeOf = f => '/' + f.replace(/^src\/app\/?/, '').replace(/(^|\/)[^/]+\.(tsx?|jsx?)$/, '').replace(/\([^)]*\)\/?/g, '');

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const root = path.resolve(arg('--root') ?? DEFAULT_ROOT);
  const outFile = path.resolve(arg('--out') ?? path.join(here, 'out', 'graph.json'));
  const g = buildGraph(root);
  fs.mkdirSync(path.dirname(outFile), {recursive: true});
  const slim = {
    generatedAt: new Date().toISOString(), entries: g.entries, deadFiles: g.deadFiles, scriptOnly: g.scriptOnly,
    typeOnlyReachable: g.typeOnlyReachable, unresolved: g.unresolved, caseMismatches: g.caseMismatches, unusedExports: g.unusedExports,
    files: Object.fromEntries(g.files.map(f => [f, {
      client: g.nodes[f].client, serverOnly: g.nodes[f].serverOnly, entry: g.nodes[f].entry,
      imports: g.nodes[f].imports, importedBy: g.nodes[f].importedBy, pathRefs: g.nodes[f].pathRefs,
      routes: [...new Set(g.routesUsing[f].map(routeOf))].sort(),
    }])),
  };
  fs.writeFileSync(outFile, JSON.stringify(slim, null, 1));
  if (!process.argv.includes('--quiet')) {
    console.log(`files ${g.files.length}  edges ${g.edges.length}  entries ${g.entries.length}`);
    console.log(`unresolved local specifiers ${g.unresolved.length}  case mismatches ${g.caseMismatches.length}`);
    console.log(`dead files (unreachable from src/app entries + proxy, no path refs): ${g.deadFiles.length}`);
    for (const f of g.deadFiles) console.log('  dead  ' + f);
    console.log(`script-only files: ${g.scriptOnly.length}`);
    for (const f of g.scriptOnly) console.log('  script-only  ' + f + '  <- ' + g.nodes[f].pathRefs.join(', '));
    console.log(`files with never-imported exports: ${Object.keys(g.unusedExports).length} (${Object.values(g.unusedExports).flat().length} exports)`);
    for (const u of g.unresolved) console.log('  unresolved  ' + u.from + '  ' + u.spec);
    console.log('wrote ' + toPosix(path.relative(process.cwd(), outFile)));
  }
}
