#!/usr/bin/env node
// =====================================================================================
//  tools/db-rehearsal/rehearse-upgrade-24-27.mjs: 폐쇄망 실제 경로(0.32.0, DB 구조 26)와 그 앞 경로(0.31.0, 구조 24)에서
//  다음 판(0.33.0) release SQL 로 구조 27 까지 올리는 MySQL 8.4 리허설(개발 PC 전용, 외부 의존 없음). docs/RELEASE-<다음 판>-QA.md 항목 A.
//
//  왜 있나
//    폐쇄망은 0.32.0(구조 26)이라 다음 판 release SQL 은 v27(휴가 계산기, 새 표 셋 cal_leave_kind, cal_leave_year, cal_leave_day) 하나만 돈다
//    (docs/LEAVE-CALC.md 3절). 0.31.0(구조 24)에 머문 DB 가 한 번에 오는 경로(v25, v26, v27 연달아)도 본다.
//    구조 24 DB 는 rehearse-upgrade-24-25.mjs 와 같은 방법(0.31.0 의 정본 둘 + 회사 01 + 같은 가짜 시드)으로 세운다.
//    구조 26 DB 는 그 24 DB 에 v27 을 뺀 조각 사슬로 조립한 release SQL(구조 26, 판 0.32.0)을 돌려 만든다
//    (rehearse-upgrade-24-26.mjs 가 그 결과가 정본 26 과 같음을 이미 본다).
//    원본 개발 DB(taskcalendar)는 읽지도 쓰지도 않는다. 모든 일은 일회용 DB(zz_rel034*, zz_canon034)에서 하고 끝나면 지운다.
//
//  하는 일
//    (a) 구조 24 DB 세우기와 시드, 정본 27 DB 세우기(지금 정본 둘 + 회사 01).
//    (b) release SQL 조립 둘(구조 27 전체 사슬, 구조 26 까지의 사슬). 맨 앞에 SET SESSION sql_safe_updates = 1.
//        GRANT, REVOKE 가 없고 v27 조각에 DELETE 가 없는지도 본다.
//    (c) 26 에서 27(폐쇄망 경로): 구조 27, 열림, 배포 키, information_schema 가 정본 27 과 같음, 옛 칸 데이터 보존(해시),
//        옛 표의 칸 목록은 그대로, 휴가 종류 표는 두 줄(연차, 반차)이고 나머지 휴가 표 둘은 빈 표. 일회용 사본에서 앱이 하는 쓰기
//        (전체 넣기와 바꾸기, 휴가 줄 넣기와 바꾸기, 보고 연결의 종류 고르기와 넣기(메모 그대로), 키 칸 지우기, 안전 갱신 모드)와
//        CHECK(전체 100, 출처 3 은 거절), FK(없는 사람, 없는 종류, 쓰는 종류 지우기는 거절), 쓴 일수 읽기(종류 일수 합)도 본다.
//    (e) 24 에서 27: 구조 24 DB 에 같은 release SQL 을 돌리면 v25, v26, v27 이 연달아 돌아 (c) 와 같은 구조와 데이터(메타 시각 빼고)가 된다.
//    (d) 다시 돌리기: information_schema, 모든 표 데이터, cal_schema_meta(updated_at 포함)가 그대로.
//    (f) 실패 경로: 26 에서 닫힌 채, v27 이 표를 만들고 번호를 올리기 전에 멈춘 26(닫힘), 27 에서 열기 전에 멈춤(닫힘)은
//        이어서 끝나 (c) 와 같아야 하고, 구조 28(앱보다 새 DB)은 확인에서 1146 으로 멈추고 아무것도 바뀌지 않아야 한다.
//        같은 이름의 다른 모양 표(cal_leave_year 칸 셋)가 이미 있는 26 DB 는 v27 검증에서 1146 으로 멈추고 닫힌 채 구조 26 이다.
//        번호만 27 로 손댄 26 DB(표 없음, 옛 0.33.0 빌드가 돈 DB 와 같은 꼴)는 v27 건너뛰기 확인에서 1146 으로 멈추고 구조 27 이다.
//
//  실행(개발 PC. 운영 서버에 돌리지 않는다)
//    PowerShell:  $env:TC_DB_PW = '<root 비밀번호>'; node tools\db-rehearsal\rehearse-upgrade-24-27.mjs [--host 127.0.0.1] [--port 3306] [--user root]
//                 [--company-data <회사 데이터 폴더, 기본 db/dummy-company-data(가짜 명부)>] [--keep] [--only d,e,f] [--sha256 <64자>] [--version 0.33.0]
//    비밀번호는 환경 변수 TC_DB_PW(없으면 TC_TEST_DB_ADMIN_PW)에서만 읽고 자식 mysql.exe 에는 MYSQL_PWD 로만 넘긴다.
//    --sha256 을 주면 그 해시로 조립한다(빌드 뒤 실제 Setup 해시로 한 번 더 돌릴 때). 주지 않으면 0 64개.
//    종료코드: 0 모두 통과, 1 실패가 있음, 2 준비 실패(환경, 인자, 구조 24 또는 26 세우기 실패).
// =====================================================================================
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fragmentSpan, diffSignatures, groupSignature, SIGNATURE_SQL } from './rehearse-v22.mjs';
import { tableHashSql } from './rehearse-upgrade-20-22.mjs';
import { SEED_SQL, BASE_COMMIT, BASE_VERSION, codeOnly } from './rehearse-upgrade-24-25.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MYSQL_BIN = process.env.TC_MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.4/bin';
const FRAG_DIR = join(ROOT, 'db', 'deploy', 'migrations');
export const FRAGS = ['v25-notice.sql', 'v26-project-ident.sql', 'v27-leave.sql'];
export const LEAVE_TABLES = ['cal_leave_kind', 'cal_leave_year', 'cal_leave_day'];
export const MID_VERSION = '0.32.0';   // 구조 26 DB 를 만드는 release SQL 의 판(폐쇄망에 올라간 판)
const SAFE = 'SET SESSION sql_safe_updates = 1;\n';

export function isThrowawayName(n) { return typeof n === 'string' && /^(zz_rel034|zz_canon034)[a-z0-9_]{0,40}$/.test(n); }

//  v27 조각 안에서 구조 번호를 올리는 UPDATE 바로 앞까지 자른 release SQL(표는 만들었고 번호는 26, 닫힘에서 멈춘 실행)
export function cutBeforeBump(releaseSql, span) {
  const i = span.body.indexOf("UPDATE cal_schema_meta SET v = '27'");
  if (i < 0) throw new Error('v27 조각에서 구조 번호 UPDATE 를 찾지 못했다');
  return releaseSql.slice(0, span.start + i);
}

export function parseArgs(argv) {
  const o = { host: '127.0.0.1', port: '3306', user: 'root', keep: false, companyData: join(ROOT, 'db', 'dummy-company-data'),
    only: new Set(['d', 'e', 'f']), sha256: '0'.repeat(64), version: '0.33.0' };
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift();
    if (a === '--keep') o.keep = true;
    else if (['--host', '--port', '--user', '--sha256', '--version'].includes(a)) { const v = rest.shift(); if (!v) throw new Error(`${a} 뒤에 값이 없다`); o[a.slice(2)] = v; }
    else if (a === '--company-data') { const v = rest.shift(); if (!v) throw new Error('--company-data 뒤에 값이 없다'); o.companyData = resolve(v); }
    else if (a === '--only') { const v = rest.shift() || ''; o.only = new Set(v.split(',').map((x) => x.trim()).filter(Boolean)); }
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!/^\d{1,5}$/.test(o.port)) throw new Error(`포트가 이상하다: ${o.port}`);
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(o.host) || !/^[A-Za-z0-9_.@-]{1,64}$/.test(o.user)) throw new Error('호스트나 사용자 이름이 이상하다');
  if (!/^[0-9a-f]{64}$/.test(o.sha256)) throw new Error('--sha256 은 소문자 16진 64자');
  if (!/^\d+\.\d+\.\d+$/.test(o.version)) throw new Error('--version 은 X.Y.Z');
  if (o.version === MID_VERSION) throw new Error(`--version 은 지금 판 ${MID_VERSION} 과 달라야 한다`);
  for (const k of o.only) if (!['d', 'e', 'f'].includes(k)) throw new Error(`--only 는 d,e,f 중에서: ${k}`);
  return o;
}

// ── MySQL 실행 ─────────────────────────────────────────────────────────────────
function makeRunner(o, pw) {
  const env = { ...process.env, MYSQL_PWD: pw };
  delete env.TC_DB_PW; delete env.TC_TEST_DB_ADMIN_PW;
  const base = ['--host', o.host, '--port', o.port, '--user', o.user, '--default-character-set=utf8mb4'];
  const mysql = join(MYSQL_BIN, 'mysql.exe'), dump = join(MYSQL_BIN, 'mysqldump.exe');
  const run = (db, sql) => {
    const r = spawnSync(mysql, [...base, '--batch', '--skip-column-names', ...(db ? [db] : [])], { input: Buffer.from(sql, 'utf8'), env, maxBuffer: 1 << 30, windowsHide: true });
    if (r.error) throw new Error(`mysql.exe 를 실행하지 못했다: ${r.error.message}`);
    return { code: r.status, out: (r.stdout || Buffer.alloc(0)).toString('utf8'), err: (r.stderr || Buffer.alloc(0)).toString('utf8').trim() };
  };
  const must = (db, sql, what) => {
    const r = run(db, sql);
    if (r.code !== 0) throw new Error(`${what} 실패: ${r.err.split('\n').slice(-3).join(' / ')}`);
    return r.out;
  };
  const dumpDb = (db) => {
    const args = [...base, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', '--triggers', '--routines', '--hex-blob', '--skip-comments', db];
    const r = spawnSync(dump, args, { env, maxBuffer: 1 << 30, windowsHide: true });
    if (r.error) throw new Error(`mysqldump.exe 를 실행하지 못했다: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`mysqldump 실패: ${(r.stderr || '').toString('utf8').trim().split('\n').slice(-3).join(' / ')}`);
    return r.stdout.toString('utf8');
  };
  return { run, must, dumpDb };
}

function gitShow(path) {
  const r = spawnSync('git', ['-C', ROOT, 'show', `${BASE_COMMIT}:${path}`], { maxBuffer: 1 << 28, windowsHide: true });
  if (r.status !== 0) throw new Error(`git show ${BASE_COMMIT}:${path} 실패: ${(r.stderr || '').toString('utf8').trim()}`);
  return r.stdout.toString('utf8').replace(/^\uFEFF/, '');
}
const readUtf8 = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');

//  release-sql.ps1 로 조립한다. 돌려주는 값: { code, sql, log }
function assemble(fragDir, structure, version, sha256, outPath, notes) {
  const g = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'installer', 'release-sql.ps1'),
    '-FragmentDir', fragDir, '-Structure', String(structure), '-Version', version, '-InstallerFile', `TaskCalendarWidget-Setup-v${version}.exe`,
    '-Sha256', sha256, '-Notes', notes, '-OutFile', outPath, '-Stamp', 'rehearsal'], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  return { code: g.status, sql: existsSync(outPath) ? readFileSync(outPath, 'utf8') : null, log: (g.stdout || '') + (g.stderr || '') };
}

async function body(o, ctx) {
  const { run, must, dumpDb, pass, fail, check, note, createDb, dropDb, tmp } = ctx;
  const q1 = (db, sql) => must(db, sql, '질의').trim();
  const lastErr = (r, n = 3) => r.err.split('\n').slice(-n).join(' / ');
  const signature = (db) => groupSignature(must(db, SIGNATURE_SQL, `${db} 서명`));
  const tableCols = (db) => {
    const m = {};
    for (const line of q1(db, "SELECT c.TABLE_NAME, IF(c.DATA_TYPE IN ('blob', 'tinyblob', 'mediumblob', 'longblob', 'binary', 'varbinary'), CONCAT('b:', c.COLUMN_NAME), c.COLUMN_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME "
      + "WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;").split(/\r?\n/).filter(Boolean)) {
      const [t, c] = line.split('\t'); (m[t] ||= []).push(c);
    }
    return m;
  };
  const hashes = (db, colsMap, { skipMetaTime = false } = {}) => {
    const parts = Object.keys(colsMap).sort().map((t) => tableHashSql(t, (skipMetaTime && t === 'cal_schema_meta') ? colsMap[t].filter((c) => c !== 'updated_at') : colsMap[t]));
    const out = {};
    for (const line of must(db, parts.join(' UNION ALL\n') + ';\n', `${db} 데이터 해시`).split(/\r?\n/).filter(Boolean)) {
      const [t, n, h1, h2] = line.split('\t'); out[t] = { n: Number(n), h: `${h1}:${h2}` };
    }
    return out;
  };
  const diffHashes = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((t) => !a[t] || !b[t] || a[t].h !== b[t].h || a[t].n !== b[t].n)
    .map((t) => `${t}(${a[t] ? a[t].n : '없음'} 에서 ${b[t] ? b[t].n : '없음'})`);
  const meta = (db) => Object.fromEntries(q1(db, 'SELECT k, v FROM cal_schema_meta ORDER BY k;').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')));
  const metaFull = (db) => q1(db, 'SELECT k, v, updated_at FROM cal_schema_meta ORDER BY k;');
  const hasLeave = (db) => LEAVE_TABLES.filter((t) => !!tableCols(db)[t]);

  console.log(`24, 26 에서 27 업그레이드 리허설: ${o.user}@${o.host}:${o.port}, 기준 커밋 ${BASE_COMMIT}(${BASE_VERSION}), 지금 판 ${MID_VERSION}, 일회용 DB zz_rel034*, zz_canon034`);
  for (const pat of ['zz\\_rel034%', 'zz\\_canon034%']) for (const n of q1(null, `SHOW DATABASES LIKE '${pat}';`).split(/\r?\n/).filter(Boolean)) dropDb(n);

  //  ── (a) 구조 24 와 정본 27 세우기 ──
  const usersFile = join(o.companyData, '01-schema-users.sql');
  if (!existsSync(usersFile)) { console.error(`X 회사 사용자 표 정의가 없다: ${usersFile} (--company-data 로 폴더를 준다)`); return 2; }
  const users = readUtf8(usersFile);
  const oldStruct = gitShow('db/deploy/schema-structure.sql'), oldCal = gitShow('db/deploy/schema-calendar.sql');
  if (!/VALUES \('db_structure_version', '24'/.test(oldCal)) { console.error(`X ${BASE_COMMIT} 의 schema-calendar.sql 이 구조 24 를 시딩하지 않는다`); return 2; }
  const BASE = 'zz_rel034_base';
  createDb(BASE);
  must(BASE, oldStruct, `${BASE} 에 ${BASE_COMMIT} schema-structure.sql`);
  must(BASE, users, `${BASE} 에 01-schema-users.sql`);
  must(BASE, oldCal, `${BASE} 에 ${BASE_COMMIT} schema-calendar.sql`);
  must(BASE, SEED_SQL, `${BASE} 시드`);
  //  근태 읽기를 볼 보낸 일간 보고(휴가 '6', 반차 '12', 다른 해의 휴가 하나). 가짜 사용자 1 의 2026 년
  must(BASE, "INSERT INTO cal_report_daily (user_id, work_date, status, overtime, content, memo, sent_at) VALUES\n"
    + "  (1, '2026-03-03', '6', 0, '', NULL, '2026-03-03 09:00:00.000'), (1, '2026-03-05', '12', 0, '[가상과제 알파] : 4', NULL, '2026-03-05 09:00:00.000'),\n"
    + "  (1, '2025-12-31', '6', 0, '', NULL, '2025-12-31 09:00:00.000');\n", `${BASE} 휴가 근태 시드`);
  const m0 = meta(BASE);
  if (m0.db_structure_version !== '24' || m0.db_updating !== '0' || m0.app_latest_version !== BASE_VERSION) { console.error(`X 세운 DB 가 구조 24, 열림, ${BASE_VERSION} 이 아니다(${JSON.stringify(m0)})`); return 2; }
  const cols0 = tableCols(BASE);
  if (LEAVE_TABLES.some((t) => cols0[t])) { console.error('X 구조 24 DB 에 벌써 휴가 표가 있다(기준 커밋이 틀렸다)'); return 2; }
  const before = hashes(BASE, cols0);
  console.log(`구조 24 DB: 표 ${Object.keys(cols0).length}개, 시드 행 ` + Object.keys(before).filter((t) => before[t].n > 0).map((t) => `${t} ${before[t].n}`).join(', '));

  const CANON = 'zz_canon034';
  createDb(CANON);
  must(CANON, readUtf8(join(ROOT, 'db', 'deploy', 'schema-structure.sql')), `${CANON} 에 schema-structure.sql`);
  must(CANON, users, `${CANON} 에 01-schema-users.sql`);
  must(CANON, readUtf8(join(ROOT, 'db', 'deploy', 'schema-calendar.sql')), `${CANON} 에 schema-calendar.sql`);
  const sigCanon = signature(CANON);
  check(meta(CANON).db_structure_version === '27', '(a) 지금 정본이 구조 27 을 시딩한다', JSON.stringify(meta(CANON)));
  check(hasLeave(CANON).length === 3, '(a) 지금 정본에 휴가 표 셋(cal_leave_kind, cal_leave_year, cal_leave_day)이 있다', hasLeave(CANON).join(', '));

  //  ── (b) release SQL 조립 둘 ──
  const app = Number(/public const int AppStructureVersion = (\d+);/.exec(readUtf8(join(ROOT, 'widget', 'DbGate.cs')))[1]);
  check(app === 27, '(b) 앱 구조 번호(DbGate.AppStructureVersion)가 27', `${app}`);
  const inst = `TaskCalendarWidget-Setup-v${o.version}.exe`;
  const g27 = assemble(FRAG_DIR, app, o.version, o.sha256, join(tmp, 'release-27.sql'), '24 or 26 to 27 rehearsal');
  if (g27.code !== 0 || !g27.sql) { console.error(`X release SQL(구조 ${app})을 조립하지 못했다(exit ${g27.code}): ${g27.log}`); return 2; }
  const relRaw = g27.sql, rel = SAFE + relRaw;
  const span27 = fragmentSpan(rel, FRAGS[2]);
  for (const f of FRAGS) check(rel.includes(f), `(b) release SQL 에 ${f} 가 들어 있다`, '없다');
  //  구조 26 까지의 사슬(v27 을 뺀 조각 폴더). 폐쇄망에 올라간 0.32.0 과 같은 사슬이다
  const frag26 = join(tmp, 'frags-26');
  mkdirSync(frag26);
  for (const f of readdirSync(FRAG_DIR).filter((x) => x.endsWith('.sql') && !x.startsWith('v27-'))) copyFileSync(join(FRAG_DIR, f), join(frag26, f));
  const g26 = assemble(frag26, 26, MID_VERSION, 'cd'.repeat(32), join(tmp, 'release-26.sql'), '24 to 26 for rehearsal');
  if (g26.code !== 0 || !g26.sql) { console.error(`X 구조 26 release SQL 을 조립하지 못했다(exit ${g26.code}): ${g26.log}`); return 2; }
  const rel26 = SAFE + g26.sql;
  console.log(`release SQL: 구조 ${app}, 판 ${o.version}, ${relRaw.length}자, 안전 갱신 모드 켬, 조각 ` + FRAGS.map((f) => `${f}(${fragmentSpan(rel, f).body.length}자)`).join(', ') + `. 지금 판 구조 26 ${g26.sql.length}자`);
  check(!/^-- @data version=/m.test(relRaw), `(b) ${o.version} 판 데이터 단계 없음(db/deploy/data 에 그 판 머리가 없다)`, '데이터 단계가 들어 있다');
  check(!/\b(GRANT|REVOKE)\b/i.test(codeOnly(relRaw)), '(b) release SQL 에 GRANT, REVOKE 가 없다(권한은 배포 SQL 의 일이 아니다)', 'GRANT 나 REVOKE 가 있다');
  //  FK 의 ON DELETE RESTRICT 는 문장이 아니다
  check(!/\bDELETE\s+FROM\b/i.test(codeOnly(span27.body)), '(b) v27 조각에 DELETE 가 없다', 'DELETE 가 있다');
  const probe = run(BASE, SAFE + "UPDATE cal_schema_meta SET updated_at = updated_at WHERE v = '-';\n");
  check(probe.code !== 0 && /\b1175\b/.test(probe.err), '(b) 안전 갱신 모드가 걸린다(키 없는 UPDATE 는 1175)', `exit ${probe.code} ${lastErr(probe, 1)}`);

  const dump24 = dumpDb(BASE);
  const loadCopy24 = (n) => { createDb(n); must(n, dump24, `${n} 에 구조 24 붓기`); };
  //  구조 26 DB(열림, 0.32.0 정보). 폐쇄망의 지금 상태
  const B26 = 'zz_rel034_b26';
  loadCopy24(B26);
  const r26 = run(B26, rel26);
  if (r26.code !== 0) { console.error(`X 구조 26 DB 를 만들지 못했다: ${lastErr(r26)}`); return 2; }
  const m26 = meta(B26);
  if (m26.db_structure_version !== '26' || m26.db_updating !== '0' || hasLeave(B26).length) { console.error(`X 중간 DB 가 구조 26, 열림, 휴가 표 없음이 아니다(${JSON.stringify(m26)})`); return 2; }
  const cols26 = tableCols(B26);
  const dump26 = dumpDb(B26);
  const loadCopy26 = (n) => { createDb(n); must(n, dump26, `${n} 에 구조 26 붓기`); };

  //  ── (c) 26 에서 27 처음 돌리기(폐쇄망 경로) ──
  const A = 'zz_rel034';
  loadCopy26(A);
  const ra = run(A, rel);
  console.log(`  26 에서 처음 돌리기 rc=${ra.code}`);
  if (ra.code !== 0) { fail('(c) 구조 26 DB 에 release SQL 처음 돌리기', lastErr(ra)); return 1; }
  pass('(c) 구조 26 DB 에 release SQL 처음 돌리기(오류 없이 끝, v27 하나)');
  console.log('  마지막 결과 표: ' + ra.out.trim().split(/\r?\n/).slice(-6).join(' | '));
  const mA = meta(A);
  check(mA.db_structure_version === '27' && mA.db_updating === '0', '(c) 구조 번호 27, 열림(db_updating 0)', `[${mA.db_structure_version}, ${mA.db_updating}]`);
  check(mA.app_latest_version === o.version && mA.app_installer_file === inst && mA.app_installer_sha256 === o.sha256 && Object.keys(mA).length === 5,
    '(c) 배포 정보 세 키가 새 값, 메타 키 다섯 개', JSON.stringify(mA));
  const sigA = signature(A);
  const allTables = [...new Set([...Object.keys(sigA), ...Object.keys(sigCanon)])].sort();
  const dCanon = diffSignatures(sigCanon, sigA, allTables);
  check(dCanon.length === 0, `(c) information_schema 가 정본 27 로 새로 깐 DB 와 같다(표 ${Object.keys(sigCanon).length}개, 칸 순서, 형, NULL, 기본값, 설명, 색인, FK, CHECK)`, dCanon.join(' ; '));
  const keepCols = Object.fromEntries(Object.entries(cols26).filter(([t]) => t !== 'cal_schema_meta'));
  const lost = diffHashes(hashes(B26, keepCols), hashes(A, keepCols));
  check(lost.length === 0, `(c) 데이터 보존: 표 ${Object.keys(keepCols).length}개의 옛 칸 전부가 행 하나까지 같다`, lost.join(', '));
  const colsAfter = tableCols(A);
  const changedCols = Object.keys(keepCols).filter((t) => (colsAfter[t] || []).join(',') !== keepCols[t].join(','));
  check(changedCols.length === 0, '(c) 옛 표의 칸 목록은 그대로(새 표만 생긴다)', changedCols.join(', '));
  const [nK, nY, nD] = q1(A, 'SELECT (SELECT COUNT(*) FROM cal_leave_kind), (SELECT COUNT(*) FROM cal_leave_year), (SELECT COUNT(*) FROM cal_leave_day);').split('\t').map(Number);
  const kindsA = q1(A, "SELECT GROUP_CONCAT(CONCAT(kind_code, ':', name, ':', days, ':', hours, ':', is_active) ORDER BY kind_code SEPARATOR ',') FROM cal_leave_kind;");
  check(hasLeave(A).length === 3 && nK === 2 && nY === 0 && nD === 0 && kindsA === '1:연차:1.00:8.00:1,2:반차:0.50:4.00:1',
    '(c) 휴가 표 셋이 있고 종류 표는 두 줄(연차 1일 8시간, 반차 0.5일 4시간), 나머지 둘은 빈 표', `${hasLeave(A).join(', ')} ${nK}, ${nY}, ${nD}행 [${kindsA}]`);
  //  앱이 하는 쓰기와 읽기(LeaveDb.cs, LeaveReportHook.cs 와 같은 문장, 안전 갱신 모드, 일회용 사본에서)
  const W = 'zz_rel034_write';
  createDb(W); must(W, dumpDb(A), `${W} 붓기`);
  const NOW = 'UTC_TIMESTAMP(3)';
  const dayIns = (d, k, memo, src) => `INSERT INTO cal_leave_day (user_id, leave_date, kind_code, memo, src, created_at, updated_at) VALUES (1, '${d}', ${k}, '${memo}', ${src}, ${NOW}, ${NOW}) `;
  const wr = run(W, SAFE
    + `INSERT INTO cal_leave_year (user_id, leave_year, total_days, updated_at) VALUES (1, 2026, 15, ${NOW}) ON DUPLICATE KEY UPDATE total_days=15, updated_at=${NOW};\n`
    + `INSERT INTO cal_leave_year (user_id, leave_year, total_days, updated_at) VALUES (1, 2026, 16.5, ${NOW}) ON DUPLICATE KEY UPDATE total_days=16.5, updated_at=${NOW};\n`
    //  계산기 넣기(출처 직접 2)
    + dayIns('2026-01-02', 1, '여행', 2) + `ON DUPLICATE KEY UPDATE kind_code=1, memo='여행', src=2, updated_at=${NOW};\n`
    + dayIns('2026-01-05', 1, '여행', 2) + `ON DUPLICATE KEY UPDATE kind_code=1, memo='여행', src=2, updated_at=${NOW};\n`
    //  보고 연결: [휴가] 4시간 → 종류 고르기, 그날 줄 바꾸기(출처 근태 1, 메모 그대로), 8시간 → 새 줄
    + "SELECT kind_code FROM cal_leave_kind WHERE is_active = 1 AND hours = 4.00 ORDER BY sort_order, kind_code LIMIT 1;\n"
    + dayIns('2026-01-05', 2, '', 1) + `ON DUPLICATE KEY UPDATE kind_code=2, src=1, updated_at=${NOW};\n`
    + dayIns('2026-01-06', 1, '', 1) + `ON DUPLICATE KEY UPDATE kind_code=1, src=1, updated_at=${NOW};\n`
    //  지우기(키 칸 user_id 와 leave_date, 없는 날이 섞여도 된다)
    + "DELETE FROM cal_leave_day WHERE user_id=1 AND leave_date IN ('2026-01-06', '2026-01-07');\n"
    + "SELECT total_days FROM cal_leave_year WHERE user_id=1 AND leave_year=2026;\n"
    + "SELECT COUNT(*), SUM(k.days) FROM cal_leave_day d JOIN cal_leave_kind k ON k.kind_code = d.kind_code WHERE d.user_id=1 AND d.leave_date >= '2026-01-01' AND d.leave_date < '2027-01-01';\n"
    + "SELECT kind_code, src, memo FROM cal_leave_day WHERE user_id=1 AND leave_date='2026-01-05';\n"
    + "SELECT COUNT(*) FROM cal_leave_kind WHERE is_active = 1 AND hours = 2.00;\n");
  const wOut = wr.out.trim().split(/\r?\n/);
  check(wr.code === 0 && wOut.join(',') === '2,16.5,2\t1.50,2\t1\t여행,0',
    '(c) 앱의 쓰기(전체, 휴가 줄 넣기와 바꾸기, 보고 연결의 종류 고르기와 메모 지키기, 키 칸 지우기, 안전 갱신 모드)와 읽기(쓴 일수는 종류 일수 합, 2시간 종류 없음)',
    `rc ${wr.code} [${wOut.join(',')}] ${lastErr(wr, 1)}`);
  const ck1 = run(W, `INSERT INTO cal_leave_year (user_id, leave_year, total_days, updated_at) VALUES (2, 2026, 100, ${NOW});\n`);
  const ck2 = run(W, dayIns('2026-02-02', 1, '', 3) + ';\n');
  const ck3 = run(W, dayIns('2026-02-03', 1, '', 2).replace('VALUES (1,', 'VALUES (99,') + ';\n');
  const ck4 = run(W, dayIns('2026-02-04', 9, '', 2) + ';\n');
  const ck5 = run(W, 'DELETE FROM cal_leave_kind WHERE kind_code = 2;\n');
  check(ck1.code !== 0 && /\b3819\b/.test(ck1.err) && ck2.code !== 0 && /\b3819\b/.test(ck2.err) && ck3.code !== 0 && /\b1452\b/.test(ck3.err)
    && ck4.code !== 0 && /\b1452\b/.test(ck4.err) && ck5.code !== 0 && /\b1451\b/.test(ck5.err),
    '(c) CHECK 가 전체 100 과 출처 3 을 막고(3819), 없는 사람과 없는 종류는 FK 가 막고(1452), 쓰는 종류는 지울 수 없다(1451)',
    [ck1, ck2, ck3, ck4, ck5].map((x) => lastErr(x, 1)).join(' / '));
  dropDb(W);

  const colsA = tableCols(A);
  const hashA = hashes(A, colsA);
  const hashAnoTime = hashes(A, colsA, { skipMetaTime: true });
  const metaA = metaFull(A);
  const sameAsA = (db) => {
    const d = diffSignatures(sigA, signature(db), allTables);
    const dd = diffHashes(hashAnoTime, hashes(db, tableCols(db), { skipMetaTime: true }));
    return [...d, ...dd];
  };

  //  ── (e) 24 에서 27 ──
  if (o.only.has('e')) {
    const E = 'zz_rel034_e';
    loadCopy24(E);
    const re = run(E, rel);
    console.log(`  24 에서 처음 돌리기 rc=${re.code}`);
    const de = re.code === 0 ? sameAsA(E) : ['rc ' + re.code + ' ' + lastErr(re)];
    check(re.code === 0 && de.length === 0, '(e) 구조 24 DB 에 같은 release SQL 을 돌리면 v25, v26, v27 이 연달아 돌아 (c) 와 같은 구조와 데이터(정본 27, 배포 키), 열림', de.join(' ; '));
    const keep24 = Object.fromEntries(Object.entries(cols0).filter(([t]) => t !== 'cal_schema_meta' && t !== 'project'));
    const lost24 = diffHashes(hashes(BASE, keep24), hashes(E, keep24));
    check(lost24.length === 0, '(e) 데이터 보존: 구조 24 DB 의 옛 칸 전부가 그대로(project 는 (c) 대조로 본다)', lost24.join(', '));
    const re2 = run(E, rel);
    check(re2.code === 0 && sameAsA(E).length === 0, '(e) 24 에서 올린 DB 에 다시 돌려도 그대로', `rc ${re2.code} ${lastErr(re2, 1)}`);
    dropDb(E);
  }

  //  ── (d) 다시 돌리기 ──
  if (o.only.has('d')) {
    const rb = run(A, rel);
    console.log(`  다시 돌리기 rc=${rb.code}`);
    if (rb.code !== 0) fail('(d) 같은 release SQL 다시 돌리기', lastErr(rb));
    else {
      pass('(d) 같은 release SQL 다시 돌리기(오류 없이 끝)');
      const d = diffSignatures(sigA, signature(A), allTables);
      check(d.length === 0, '(d) 다시 돌려도 information_schema 가 그대로', d.slice(0, 5).join(' ; '));
      const dd = diffHashes(hashA, hashes(A, tableCols(A)));
      check(dd.length === 0, `(d) 다시 돌려도 표 ${Object.keys(hashA).length}개 데이터와 cal_schema_meta(updated_at 포함)가 그대로`, dd.join(', '));
      check(metaFull(A) === metaA, '(d) cal_schema_meta 키, 값, 시각 그대로', metaFull(A));
    }
  }

  //  ── (f) 실패 경로 ──
  if (o.only.has('f')) {
    //  f1: 26 인데 닫혀 있다(앞 실행이 닫기 뒤, 첫 바꾸기 전에 멈춤)
    const F1 = 'zz_rel034_f1';
    loadCopy26(F1);
    must(F1, "UPDATE cal_schema_meta SET v = '1' WHERE k = 'db_updating';\n", 'f1 닫기');
    const r1 = run(F1, rel);
    const d1 = r1.code === 0 ? sameAsA(F1) : ['rc ' + r1.code + ' ' + lastErr(r1)];
    check(r1.code === 0 && d1.length === 0, '(f1) 구조 26, 닫힘(db_updating 1)에서 돌리면 이어서 끝나 (c) 와 같은 구조와 데이터, 열림', d1.join(' ; '));
    dropDb(F1);
    //  f2: v27 이 표를 만들고 구조 번호를 올리기 전에 멈춤(26, 닫힘, 표 있음)
    const F2 = 'zz_rel034_f2';
    loadCopy26(F2);
    const r2a = run(F2, cutBeforeBump(rel, span27));
    const m2 = meta(F2);
    check(r2a.code === 0 && m2.db_structure_version === '26' && m2.db_updating === '1' && hasLeave(F2).length === 3,
      '(f2) v27 의 번호 올리기 앞에서 끊으면 구조 26, 닫힘, 휴가 표 셋은 있음', `rc ${r2a.code} ${JSON.stringify(m2)} ${lastErr(r2a, 1)}`);
    const r2 = run(F2, rel);
    const d2 = r2.code === 0 ? sameAsA(F2) : ['rc ' + r2.code + ' ' + lastErr(r2)];
    check(r2.code === 0 && d2.length === 0, '(f2) 그 상태에서 전체를 다시 돌리면 IF NOT EXISTS 로 이어 가 (c) 와 같다', d2.join(' ; '));
    dropDb(F2);
    //  f3: 27 까지 갔는데 열기 전에 멈춤(닫힘, 옛 판 정보)
    const F3 = 'zz_rel034_f3';
    createDb(F3); must(F3, dumpDb(A), `${F3} 붓기`);
    must(F3, `UPDATE cal_schema_meta SET v = '1' WHERE k = 'db_updating';\nUPDATE cal_schema_meta SET v = '${MID_VERSION}' WHERE k = 'app_latest_version';\n`, 'f3 닫기');
    const r3 = run(F3, rel);
    const d3 = r3.code === 0 ? sameAsA(F3) : ['rc ' + r3.code + ' ' + lastErr(r3)];
    check(r3.code === 0 && d3.length === 0, '(f3) 구조 27, 닫힘, 옛 판 정보에서 다시 돌리면 열기만 하고 끝나 (c) 와 같다', d3.join(' ; '));
    dropDb(F3);
    //  f4: DB 가 앱보다 새다(28). 확인에서 멈추고 아무것도 바꾸지 않는다
    const F4 = 'zz_rel034_f4';
    loadCopy26(F4);
    must(F4, "UPDATE cal_schema_meta SET v = '28' WHERE k = 'db_structure_version';\n", 'f4 28');
    const sig4 = signature(F4), h4 = hashes(F4, tableCols(F4)), mf4 = metaFull(F4);
    const r4 = run(F4, rel);
    const d4 = [...diffSignatures(sig4, signature(F4), allTables), ...diffHashes(h4, hashes(F4, tableCols(F4)))];
    check(r4.code !== 0 && /\b1146\b/.test(r4.err) && d4.length === 0 && metaFull(F4) === mf4 && meta(F4).db_updating === '0',
      '(f4) 구조 28(앱보다 새 DB)은 1146 으로 멈추고 구조, 데이터, 메타(시각 포함, 열림) 그대로', `rc ${r4.code} ${lastErr(r4, 1)} ${d4.join(', ')} ${JSON.stringify(meta(F4))}`);
    console.log(`    f4 멈춘 이유: ${lastErr(r4, 1)}`);
    dropDb(F4);
    //  f5: 같은 이름의 다른 모양 표(cal_leave_year 칸 셋, FK 없음)가 이미 있는 26 DB. v27 은 만들기를 건너뛰고 검증에서 멈춘다
    const F5 = 'zz_rel034_f5';
    loadCopy26(F5);
    must(F5, 'CREATE TABLE cal_leave_year (user_id SMALLINT UNSIGNED NOT NULL, leave_year SMALLINT UNSIGNED NOT NULL, total_days DECIMAL(4,1) NOT NULL, PRIMARY KEY (user_id, leave_year)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;\n', 'f5 다른 모양 표');
    const sig5 = signature(F5), h5 = hashes(F5, tableCols(F5));
    const r5 = run(F5, rel);
    const m5 = meta(F5);
    const d5 = [...diffSignatures(sig5, signature(F5), allTables), ...diffHashes(h5, hashes(F5, tableCols(F5), {}))].filter((x) => !/^cal_schema_meta|^cal_leave_(kind|day)/.test(x));
    check(r5.code !== 0 && /\b1146\b/.test(r5.err) && /v27 조각 검증 실패/.test(r5.err) && m5.db_structure_version === '26' && m5.db_updating === '1' && d5.length === 0,
      '(f5) 다른 모양의 cal_leave_year(칸 셋, FK 없음)가 있으면 v27 검증에서 1146 으로 멈추고 닫힌 채 구조 26, 그 표와 데이터 그대로', `rc ${r5.code} ${lastErr(r5, 1)} ${JSON.stringify(m5)} ${d5.join(', ')}`);
    console.log(`    f5 멈춘 이유: ${lastErr(r5, 1)}`);
    dropDb(F5);
    //  f6: 번호만 27 로 손댄 26 DB(표 없음, 열림). 옛 0.33.0 빌드가 돈 DB 와 같은 꼴이다(구조 27, 새 휴가 표 없음).
    //  v27 은 만들기를 건너뛰지만 건너뛰기 확인(세 표와 종류 줄)에서 1146 으로 멈추고 구조 번호는 27 그대로다
    const F6 = 'zz_rel034_f6';
    loadCopy26(F6);
    must(F6, "UPDATE cal_schema_meta SET v = '27' WHERE k = 'db_structure_version';\n", 'f6 27');
    const r6 = run(F6, rel);
    const m6 = meta(F6);
    check(r6.code !== 0 && /\b1146\b/.test(r6.err) && /구조 27 인데 새 휴가 표가 없다/.test(r6.err) && m6.db_structure_version === '27' && hasLeave(F6).length === 0,
      '(f6) 번호만 27 인 26 DB(새 휴가 표 없음)는 v27 건너뛰기 확인에서 1146 으로 멈추고 구조 27, 휴가 표를 만들지 않는다', `rc ${r6.code} ${lastErr(r6, 1)} ${JSON.stringify(m6)}`);
    console.log(`    f6 멈춘 이유: ${lastErr(r6, 1)}`);
    dropDb(F6);
  }
  return 0;
}

async function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`X 인자: ${e.message}`); return 2; }
  const pw = process.env.TC_DB_PW || process.env.TC_TEST_DB_ADMIN_PW;
  if (!pw) { console.error('X 환경 변수 TC_DB_PW(root 비밀번호)가 없다. 비밀번호는 환경 변수로만 받는다.'); return 2; }
  for (const f of ['mysql.exe', 'mysqldump.exe']) if (!existsSync(join(MYSQL_BIN, f))) { console.error(`X ${join(MYSQL_BIN, f)} 가 없다(TC_MYSQL_BIN 으로 폴더를 줄 수 있다)`); return 2; }
  const { run, must, dumpDb } = makeRunner(o, pw);
  const results = [];
  const pass = (label) => { results.push(true); console.log(`  PASS ${label}`); };
  const fail = (label, detail) => { results.push(false); console.log(`  FAIL ${label}: ${detail}`); };
  const check = (cond, label, detail) => (cond ? pass(label) : fail(label, detail));
  const note = (text) => console.log(`  NOTE ${text}`);
  const made = new Set();
  const createDb = (n) => {
    if (!isThrowawayName(n)) throw new Error(`일회용 DB 이름이 아니다: ${n}`);
    must(null, `DROP DATABASE IF EXISTS \`${n}\`;\nCREATE DATABASE \`${n}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n`, `${n} 만들기`);
    made.add(n);
  };
  const dropDb = (n) => { if (isThrowawayName(n)) { run(null, `DROP DATABASE IF EXISTS \`${n}\`;\n`); made.delete(n); } };
  const tmp = mkdtempSync(join(tmpdir(), 'tc-rh-u2427-'));
  let code;
  try {
    code = await body(o, { run, must, dumpDb, pass, fail, check, note, createDb, dropDb, tmp });
  } catch (e) {
    console.error(`X ${e.message}`);
    code = 2;
  } finally {
    if (!o.keep) for (const n of [...made]) dropDb(n);
    else if (made.size) console.log(`남긴 일회용 DB(--keep): ${[...made].join(', ')}`);
    try { rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 임시 폴더 */ }
  }
  const bad = results.filter((x) => !x).length;
  if (code === 0 && bad) code = 1;
  console.log(code === 0 ? `결과: PASS (${results.length}건)` : `결과: FAIL (실패 ${bad}건${code === 2 ? ', 준비 실패' : ''})`);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c));
