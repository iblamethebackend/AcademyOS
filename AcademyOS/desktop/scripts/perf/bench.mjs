// DEV-only RPC micro-benchmark. Usage: node scripts/perf/bench.mjs scripts/perf/calls-all.txt [runs=5] [filter] [--chunk=15] [--noseq]
// calls.txt: one "label<TAB>sql expression" per line. Placeholders: :W workspace, :REV revision, :LINK guardian link,
// :PUSER/:PEMAIL guardian user/email, @member-id -> accepted user id for that QA member.
import {readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const [file, runs = '5', filter = ''] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const noSeq = process.argv.includes('--noseq'); // plan with enable_seqscan=off and report tables that still got sequential scans
const W = process.env.BENCH_W || '82a94828-1f37-47fa-b1a6-fb8ca0638f97';
const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#') && l.includes('\t') && l.includes(filter));
const q = s => `'${s.replace(/'/g, "''")}'`;
const calls = lines.map(l => { const [label, ...rest] = l.split('\t'); return [label.trim(), rest.join('\t').trim()]; });
const chunk = Number((process.argv.find(a => a.startsWith('--chunk=')) || '--chunk=15').slice(8));
for (let at = 0; at < calls.length; at += chunk) {
const part = calls.slice(at, at + chunk);
const sql = `${noSeq ? 'set enable_seqscan=off;' : ''}
create or replace function pg_temp.bench(p_label text, p_sql text, p_n int) returns table(label text, first_ms numeric, min_ms numeric, med_ms numeric, err text, seq text, hash text) language plpgsql as $b$
declare before jsonb; t0 timestamptz; times numeric[]:='{}'; i int; s text:=p_sql; rev int; e text;
begin
 select revision::text::int into rev from public.academyos_workspaces where id='${W}';
 s:=replace(replace(replace(replace(replace(s,':REV',rev::text),':W','''${W}''::uuid'),':LINK','''${process.env.BENCH_LINK || 'ff1ac24d-585a-4697-b7bf-01db8576a6e2'}''::uuid'),':PUSER','''eb6ba478-de0f-4de4-958b-2850156aeb99''::uuid'),':PEMAIL','''parent@qa.academyos.test''');
 for i in 1..20 loop
  exit when position('@' in s)=0 or s !~ '@qa-[a-z0-9-]+';
  s:=regexp_replace(s,'@(qa-[a-z0-9-]+)', coalesce((select '''' || user_id || '''::uuid' from public.academyos_invitations where workspace_id='${W}' and member_id=substring(s from '@(qa-[a-z0-9-]+)') and status='accepted' limit 1),'NULL::uuid'));
 end loop;
 label:=p_label;
 select coalesce(jsonb_object_agg(relname, seq_scan),'{}') into before from pg_stat_xact_user_tables;
 begin
  t0:=clock_timestamp(); execute 'select md5(('||s||')::text)' into hash; first_ms:=round((extract(epoch from clock_timestamp()-t0)*1000)::numeric,2);
  select string_agg(relname||'x'||(seq_scan-coalesce((before->>relname)::int,0)),' ' order by relname) into seq from pg_stat_xact_user_tables where seq_scan>coalesce((before->>relname)::int,0) and relname<>'academyos_timezone_names';
  for i in 1..p_n loop t0:=clock_timestamp(); execute 'select ('||s||') is null'; times:=times||round((extract(epoch from clock_timestamp()-t0)*1000)::numeric,2); end loop;
  select min(x), percentile_cont(0.5) within group (order by x) into min_ms, med_ms from unnest(times) x;
 exception when others then err:=left(sqlerrm,140);
 end;
 return next;
end $b$;
${part.map(([l, c]) => `select * from pg_temp.bench(${q(l)}, ${q(c)}, ${Number(runs)})`).join('\nunion all\n')};`;
const tmp = join(tmpdir(), `aos-bench-${process.pid}.sql`); writeFileSync(tmp, sql);
const r = spawnSync(process.execPath, [fileURLToPath(new URL('./sql.mjs', import.meta.url)), tmp], {encoding: 'utf8', maxBuffer: 1 << 26});
process.stdout.write(r.stdout); process.stderr.write(r.stderr.slice(0, 300));
}
