// Prints a markdown before/after table of medians: node scripts/perf/table.mjs before.txt after.txt [n]
import {readFileSync} from 'node:fs';
const parse = f => { const m = new Map(); for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) { const c = line.split(' | '); if (c.length >= 5 && /^[a-z_]+$/.test(c[0]) && !m.has(c[0])) m.set(c[0], c[4] ? 'error' : c[3]); } return m; };
const [a, b] = [parse(process.argv[2]), parse(process.argv[3])];
const rows = [...a].filter(([k, v]) => b.has(k) && v !== 'error' && b.get(k) !== 'error').map(([k, v]) => [k, +v, +b.get(k)]);
rows.sort((x, y) => y[1] - x[1]);
for (const [k, x, y] of rows.slice(0, +(process.argv[4] || 20))) console.log(`| ${k} | ${x.toFixed(1)} | ${y.toFixed(1)} | ${(x / y).toFixed(1)}x |`);
