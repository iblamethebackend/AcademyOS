// Prints CREATE OR REPLACE statements that re-express single-statement LANGUAGE sql helpers as plpgsql,
// keeping name, arguments, return type, volatility, strictness, SECURITY, SET search_path, owner and grants.
// Why: in this database non-inlinable SQL functions (every helper has SET search_path) called once per row get
// slower with every row of the outer query (0.5 ms -> 9 ms per call at 800 rows); plpgsql helpers stay flat.
// Usage: node scripts/perf/gen-plpgsql.mjs name1,name2,... > out.sql   (reads the live DEV definitions)
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const names = process.argv[2].split(',').map(s => s.trim()).filter(Boolean);
const q = `select p.proname, p.proretset, pg_get_functiondef(p.oid) def, p.prosrc, (select count(*) from pg_proc x where x.proname=p.proname and x.pronamespace=p.pronamespace) overloads,
 t.typtype from pg_proc p join pg_type t on t.oid=p.prorettype join pg_language l on l.oid=p.prolang
 where p.pronamespace='public'::regnamespace and l.lanname='sql' and p.proname = any(array[${names.map(n => `'${n}'`).join(',')}]) order by array_position(array[${names.map(n => `'${n}'`).join(',')}], p.proname::text)`;
const tmp = join(tmpdir(), `aos-genpl-${process.pid}.sql`); writeFileSync(tmp, q);
const r = spawnSync(process.execPath, [fileURLToPath(new URL('./sql.mjs', import.meta.url)), tmp, '--json'], {encoding: 'utf8', maxBuffer: 1 << 26});
const rows = JSON.parse(r.stdout);
for (const row of rows) {
  if (row.overloads > 1) { console.error('skip overloaded', row.proname); continue; }
  let body = row.prosrc.trim().replace(/;\s*$/, '');
  if (body.includes(';')) { console.error('skip multi-statement', row.proname); continue; }
  if (!row.proretset && row.typtype !== 'b' && row.typtype !== 'd') { console.error('skip composite scalar', row.proname); continue; }
  const indented = body.split('\n').map(l => ' ' + l).join('\n');
  const plBody = row.proretset
    ? `\n#variable_conflict use_column\nbegin\n return query\n${indented};\nend;\n`
    : `\n#variable_conflict use_column\nbegin\n -- First row of the query, or null when there is none (same as the LANGUAGE sql version).\n return (select q.v from (\n${indented}\n ) q(v) limit 1);\nend;\n`;
  const start = row.def.indexOf('AS $function$');
  if (start < 0 || !/\n LANGUAGE sql\n/.test(row.def)) { console.error('skip unexpected shape', row.proname); continue; }
  const head = row.def.slice(0, start).replace('\n LANGUAGE sql\n', '\n LANGUAGE plpgsql\n');
  console.log(`${head}AS $function$${plBody}$function$;\n`);
}
