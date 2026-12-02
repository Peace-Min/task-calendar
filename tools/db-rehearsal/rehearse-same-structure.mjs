// 구조 번호가 그대로인 판(이관 조각 없음)의 배포 SQL 리허설. 0.31.0(구조 24 그대로) 때 만들었다.
//
// 하는 일:
//   1) installer\release-sql.ps1 로 release SQL 을 조립한다(--sha256 이 없으면 임시 해시 0 64개).
//   2) 개발 DB(--src, 기본 taskcalendar)를 일회용 zz_relsame 으로 덤프 복사하고 app_latest_version 을 --prev 로 둔다.
//   3) SET SESSION sql_safe_updates = 1 을 붙여 mysql.exe 로 두 번 돌린다(Workbench 안전 갱신 모드).
//   4) 매번 뒤: 구조 번호, db_updating 0, 판, 파일 이름, sha, 키 다섯 개. meta 밖 모든 표 CHECKSUM 과
//      information_schema(칸, 색인) 서명이 처음과 같은지. 두 번째 뒤 meta 도 첫 번째 뒤와 같은지.
//   5) 사본을 지운다.
// 비밀번호는 환경 변수 TC_DB_PW(없으면 TC_TEST_DB_ADMIN_PW)에서만 읽고 자식에는 MYSQL_PWD 로만 넘긴다.
// 사용: node tools/db-rehearsal/rehearse-same-structure.mjs --version 0.31.0 --prev 0.30.0 --structure 24 [--sha256 <hex>] [--src taskcalendar]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MYSQL_BIN = process.env.TC_MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.4/bin';
const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const VERSION = arg('version'), PREV = arg('prev'), STRUCT = arg('structure'), SRC = arg('src', 'taskcalendar');
const SHA = (arg('sha256') || '0'.repeat(64)).toLowerCase();
const USER = process.env.TC_DB_USER || 'root';
const PW = process.env.TC_DB_PW || process.env.TC_TEST_DB_ADMIN_PW || '';
const DB = 'zz_relsame';
if (!VERSION || !PREV || !STRUCT) { console.error('--version, --prev, --structure 가 필요하다'); process.exit(2); }
if (!PW) { console.error('비밀번호 환경 변수가 없다'); process.exit(2); }

const env = { ...process.env, MYSQL_PWD: PW };
const mysql = join(MYSQL_BIN, 'mysql.exe'), dump = join(MYSQL_BIN, 'mysqldump.exe');
const run = (args, input) => {
  const r = spawnSync(mysql, ['-u', USER, '--default-character-set=utf8mb4', ...args], { env, input, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { rc: r.status, out: r.stdout || '', err: r.stderr || '' };
};
const q = (db, sql) => { const r = run(['-N', '-B', db], sql); if (r.rc !== 0) throw new Error(sql.slice(0, 80) + ': ' + r.err); return r.out.replace(/\r/g, '').trim(); };
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); } };

const tmp = mkdtempSync(join(tmpdir(), 'relsame-'));
const installer = `TaskCalendarWidget-Setup-v${VERSION}.exe`;
const sqlFile = join(tmp, `release-v${VERSION}.sql`);
console.log('1) release SQL 조립, sha ' + SHA.slice(0, 8) + '...');
const ps = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'installer', 'release-sql.ps1'),
  '-FragmentDir', join(ROOT, 'db', 'deploy', 'migrations'), '-Structure', STRUCT, '-Version', VERSION,
  '-InstallerFile', installer, '-Sha256', SHA, '-OutFile', sqlFile], { encoding: 'utf8' });
if (ps.status !== 0) { console.error(ps.stdout + ps.stderr); process.exit(1); }
const releaseSql = readFileSync(sqlFile, 'utf8');
if (process.argv.includes('--save')) { writeFileSync(arg('save'), releaseSql); }

console.log('2) ' + SRC + ' 를 ' + DB + ' 로 복사');
run([], `DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`);
const d = spawnSync(dump, ['-u', USER, '--single-transaction', '--no-tablespaces', '--skip-triggers', SRC], { env, encoding: 'utf8', maxBuffer: 1 << 30 });
if (d.status !== 0) { console.error(d.stderr); process.exit(1); }
const ld = run([DB], d.stdout); if (ld.rc !== 0) { console.error(ld.err); process.exit(1); }
q(DB, `UPDATE cal_schema_meta SET v='${PREV}' WHERE k='app_latest_version';`);

const META = () => q(DB, `SELECT k, v FROM cal_schema_meta ORDER BY k;`);
const metaMap = () => Object.fromEntries(META().split('\n').filter(Boolean).map(l => l.split('\t')));
const tables = () => q(DB, `SELECT table_name FROM information_schema.tables WHERE table_schema='${DB}' AND table_name <> 'cal_schema_meta' ORDER BY table_name;`).split('\n').filter(Boolean);
const sums = () => tables().map(t => q(DB, `CHECKSUM TABLE \`${t}\`;`)).join('\n');
const schemaSig = () => q(DB, `SELECT table_name, column_name, ordinal_position, column_type, is_nullable, IFNULL(column_default,'~'), column_key, extra FROM information_schema.columns WHERE table_schema='${DB}' ORDER BY table_name, ordinal_position;`)
  + '\n' + q(DB, `SELECT table_name, index_name, seq_in_index, column_name, non_unique FROM information_schema.statistics WHERE table_schema='${DB}' ORDER BY table_name, index_name, seq_in_index;`);
const sum0 = sums(), sig0 = schemaSig();

const apply = () => run(['--safe-updates', DB], 'SET SESSION sql_safe_updates = 1;\n' + releaseSql);
let meta1 = null;
for (const round of [1, 2]) {
  console.log(`3) ${round} 번째 실행`);
  const r = apply();
  ok(`rc 0 (${round})`, r.rc === 0, r.err.trim());
  const m = metaMap();
  ok(`구조 ${STRUCT} (${round})`, m.db_structure_version === STRUCT, m.db_structure_version);
  ok(`db_updating 0 (${round})`, m.db_updating === '0', m.db_updating);
  ok(`판 ${VERSION} (${round})`, m.app_latest_version === VERSION, m.app_latest_version);
  ok(`파일 이름 (${round})`, m.app_installer_file === installer, m.app_installer_file);
  ok(`sha (${round})`, (m.app_installer_sha256 || '').toLowerCase() === SHA, m.app_installer_sha256);
  ok(`옛 키 없음 (${round})`, !('schema_version' in m));
  ok(`meta 밖 표 CHECKSUM 그대로 (${round})`, sums() === sum0);
  ok(`칸과 색인 그대로 (${round})`, schemaSig() === sig0);
  if (round === 1) meta1 = META(); else ok('두 번째 뒤 meta 변화 없음(updated_at 포함)', META() === meta1);
}
run([], `DROP DATABASE IF EXISTS ${DB};`);
console.log(`사본 지움. 결과: PASS ${pass}, FAIL ${fail}`);
process.exit(fail ? 1 : 0);
