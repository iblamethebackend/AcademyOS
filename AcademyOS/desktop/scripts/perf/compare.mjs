// Compares two bench outputs: node scripts/perf/compare.mjs before.txt after.txt  -> label | before med | after med | hash equal
import {readFileSync} from 'node:fs';
const parse = f => { const m = new Map(); for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) { const c = line.split(' | '); if (c.length >= 7 && /^[a-z_]+$/.test(c[0])) m.set(c[0], {med: c[3], err: c[4], hash: c[6].trim()}); } return m; };
const [a, b] = [parse(process.argv[2]), parse(process.argv[3])];
const rows = [];
for (const [k, x] of a) { const y = b.get(k); if (!y) continue; rows.push([k, x.med || x.err.slice(0, 30), y.med || y.err.slice(0, 30), x.hash === y.hash ? 'same' : (x.hash && y.hash ? 'DIFF' : (x.err === y.err ? 'same-err' : 'ERRDIFF'))]); }
rows.sort((p, q) => (parseFloat(q[1]) || 0) - (parseFloat(p[1]) || 0));
for (const r of rows) if (process.argv.includes('--all') || r[3] !== 'same' && r[3] !== 'same-err' || parseFloat(r[1]) > 3) console.log(r.join(' | '));
