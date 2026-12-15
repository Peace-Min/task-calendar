#!/usr/bin/env node
// =====================================================================================
//  tools/db-rehearsal/rehearse-upgrade-22-24.mjs: 폐쇄망 실제 경로(0.29.0, DB 구조 22)에서 0.30.0 release SQL 로
//  구조 24 까지 한 번에 올리는 MySQL 8.4 리허설(개발 PC 전용, 외부 의존 없음). docs/RELEASE-0.30.0-QA.md 항목 A.
//
//  왜 있나
//    폐쇄망은 0.29.0(커밋 0c074b6, 구조 22)이라 0.30.0 release SQL 이 v23(과제 일정 결과와 참여자), v24(주간 미처리사항)
//    조각을 차례로 돈다. 이 스크립트는 0.29.0 의 정본 파일로 구조 22 DB 를 새로 세우고(setup-taskcalendar.ps1 의 순서:
//    schema-structure.sql, 회사 01-schema-users.sql, schema-calendar.sql) 0.29.0 모양의 가짜 데이터를 넣은 뒤 실제 release SQL 을 돌린다.
//    원본 개발 DB(taskcalendar)는 읽지도 쓰지도 않는다. 모든 일은 일회용 DB(zz_rel030*, zz_canon030)에서 하고 끝나면 지운다.
//
//  하는 일
//    (a) 구조 22 DB 세우기(git show 0c074b6 의 정본 둘 + 회사 01)와 시드(가짜 이름만). 정본 24 DB 세우기(지금 정본 둘 + 회사 01).
//    (b) release SQL 조립(installer/release-sql.ps1, OS 임시 폴더, 구조 = DbGate.AppStructureVersion). 맨 앞에
//        SET SESSION sql_safe_updates = 1 을 붙여 mysql.exe 로 돌린다(Workbench 안전 갱신 모드, 오류에서 멈춤).
//    (c) 처음 돌리기: 구조 24, 열림, 배포 키, information_schema 가 정본 24 와 같음, 데이터 보존(표마다 옛 칸 전부의 해시),
//        새 칸 기본값(notendwork NULL, result NULL, result_by_name '', result_at NULL), cal_project_event_member 빈 표.
//    (d) 다시 돌리기: information_schema, 모든 표 데이터, cal_schema_meta(updated_at 포함)가 그대로.
//    (f) 실패 경로: 22 에서 닫힌 채(db_updating 1), v23 까지 하고 멈춘 23(닫힘), 24 에서 열기 전에 멈춤(닫힘)은 이어서 끝나 (c) 와 같아야 하고,
//        구조 25(앱보다 새 DB)는 확인에서 1146 으로 멈추고 아무것도 바뀌지 않아야 한다. 번호만 23 으로 손댄 DB(v23 칸 없음)는 관찰만 한다.
//
//  실행(개발 PC. 운영 서버에 돌리지 않는다)
//    PowerShell:  $env:TC_DB_PW = '<root 비밀번호>'; node tools\db-rehearsal\rehearse-upgrade-22-24.mjs [--host 127.0.0.1] [--port 3306] [--user root]
//                 [--company-data <회사 데이터 폴더, 기본 db/dummy-company-data(가짜 명부)>] [--keep] [--only d,f] [--sha256 <64자>] [--version 0.30.0]
//    비밀번호는 환경 변수 TC_DB_PW(없으면 TC_TEST_DB_ADMIN_PW)에서만 읽고 자식 mysql.exe 에는 MYSQL_PWD 로만 넘긴다.
//    --sha256 을 주면 그 해시로 조립한다(빌드 뒤 실제 Setup 해시로 한 번 더 돌릴 때). 주지 않으면 0 64개.
//    종료코드: 0 모두 통과, 1 실패가 있음, 2 준비 실패(환경, 인자, 구조 22 세우기 실패).
// =====================================================================================
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fragmentSpan, diffSignatures, groupSignature, SIGNATURE_SQL } from './rehearse-v22.mjs';
import { tableHashSql } from './rehearse-upgrade-20-22.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MYSQL_BIN = process.env.TC_MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.4/bin';
export const BASE_COMMIT = '0c074b6';   // 0.29.0, 마지막 배포(DB 구조 22)
export const FRAGS = ['v23-pc-event-inline.sql', 'v24-weekly-notendwork.sql'];
const SAFE = 'SET SESSION sql_safe_updates = 1;\n';

export function isThrowawayName(n) { return typeof n === 'string' && /^(zz_rel030|zz_canon030)[a-z0-9_]{0,40}$/.test(n); }

export function parseArgs(argv) {
  const o = { host: '127.0.0.1', port: '3306', user: 'root', keep: false, companyData: join(ROOT, 'db', 'dummy-company-data'),
    only: new Set(['d', 'f']), sha256: '0'.repeat(64), version: '0.30.0' };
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
  for (const k of o.only) if (!['d', 'f'].includes(k)) throw new Error(`--only 는 d,f 중에서: ${k}`);
  return o;
}

// ── 시드(0.29.0 모양, 가짜 이름만) ───────────────────────────────────────────
const PA = 'aaaaaaaa-0000-4000-8000-000000000001', PB = 'aaaaaaaa-0000-4000-8000-000000000002', PC = 'aaaaaaaa-0000-4000-8000-000000000003';
const C = (u, n) => `c-${u}${u}${u}${u}${u}${u}${u}${u}-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const TS = "'2026-11-24 01:00:00.000'";
export const SEED_SQL = `
SET NAMES utf8mb4;
INSERT INTO app_user (user_id, login_id, name, view_scope, edit_role, is_active) VALUES
  (1, 'rh_user_a', '시험 사용자 가', 'self', 'viewer', 1), (2, 'rh_user_b', '시험 사용자 나', 'all', 'admin', 1), (3, 'rh_user_c', '시험 사용자 다', 'self', 'viewer', 0);
INSERT INTO cal_user_rev (user_id, rev) VALUES (1, 12), (2, 5), (3, 0);
INSERT INTO customer (customer_id, name) VALUES (1, '가상 발주처 갑');
INSERT INTO project (id, uid, section_id, customer_id, project_name, common_name, status_id, sort_no) VALUES
  (1, '${PA}', 1, 1, '가상과제 알파 사업', '가상과제 알파', 1, 1), (2, '${PB}', 1, 1, '가상과제 베타 사업', '가상과제 베타', 1, 2), (3, '${PC}', 2, 1, '가상과제 감마 사업', '가상과제 감마', 1, 1);
INSERT INTO cal_category (user_id, cat_no, uid, source, name, color, description, project_uid, sort_order, created_at, updated_at) VALUES
  (1, 1, 'db-${PA}', 'db', '가상과제 알파', '#336699', '', '${PA}', 0, ${TS}, ${TS}),
  (1, 2, '${C(1, 2)}', 'local', '개인 과제 하나', '#5b6b7d', '설명', NULL, 1, ${TS}, ${TS}),
  (2, 1, '${C(2, 1)}', 'local', '같은 이름 과제', '#5b6b7d', '', NULL, 0, ${TS}, ${TS}),
  (2, 2, 'db-${PB}', 'db', '가상과제 베타', '#aa3300', '', '${PB}', 1, ${TS}, ${TS}),
  (3, 1, '${C(3, 1)}', 'local', '퇴사자 과제', '#5b6b7d', '', NULL, 0, ${TS}, ${TS});
INSERT INTO cal_entry (user_id, entry_no, uid, cat_no, entry_date, end_date, all_day, start_time, end_time, title, memo, location, remind, recur_freq, recur_interval, recur_until, recur_count, sort_order, created_at, updated_at) VALUES
  (1, 1, 'e-11111111-0000-4000-8000-000000000001', 2, '2026-11-24', NULL, 0, '09:00', '10:00', '회의 준비', '메모 한 줄\\n둘째 줄', '가상 회의실', NULL, NULL, NULL, NULL, NULL, 0, ${TS}, ${TS}),
  (1, 2, 'e-11111111-0000-4000-8000-000000000002', 1, '2026-11-17', NULL, 0, '14:00', '15:00', '주간 점검', '', '', 10, 'weekly', 1, NULL, 0, 1, ${TS}, ${TS}),
  (1, 3, 'e-11111111-0000-4000-8000-000000000003', NULL, '2026-11-25', '2026-11-27', 1, NULL, NULL, '출장', '', '', 0, NULL, NULL, NULL, NULL, 2, ${TS}, ${TS}),
  (2, 1, 'e-22222222-0000-4000-8000-000000000001', 1, '2026-11-24', NULL, 1, NULL, NULL, '교육', '', '', NULL, 'monthly', 2, '2027-03-31', 0, 0, ${TS}, ${TS});
INSERT INTO cal_entry_except (user_id, entry_no, except_date) VALUES (1, 2, '2026-11-24'), (2, 1, '2027-01-24');
INSERT INTO cal_todo (user_id, todo_no, uid, cat_no, todo_text, note, due, end_date, done, prio, completed_at, sort_order, created_at, updated_at) VALUES
  (1, 1, 't-11111111-0000-4000-8000-000000000001', 2, '자료 정리', '설명', '2026-11-25', NULL, 0, 'normal', NULL, 0, ${TS}, ${TS}),
  (1, 2, 't-11111111-0000-4000-8000-000000000002', 1, '검토 회신', '', '2026-11-24', NULL, 1, 'high', '2026-11-24 05:30:00.000', 1, ${TS}, ${TS}),
  (1, 3, 't-11111111-0000-4000-8000-000000000003', NULL, '기간 할 일', '', '2026-11-23', '2026-11-27', 0, 'normal', NULL, 2, ${TS}, ${TS}),
  (2, 1, 't-22222222-0000-4000-8000-000000000001', 1, '보고서 쓰기', '', NULL, NULL, 0, 'normal', NULL, 0, ${TS}, ${TS});
INSERT INTO cal_todo_day_note (user_id, todo_no, note_date, note_text) VALUES (1, 3, '2026-11-24', '둘째 날 메모');
INSERT INTO cal_attendance (user_id, work_date, status, overtime, updated_at) VALUES
  (1, '2026-11-24', '1', 0, ${TS}), (1, '2026-11-25', '2', 2, ${TS}), (2, '2026-11-24', '1', 0, ${TS}), (3, '2026-09-01', '9', 0, ${TS});
INSERT INTO cal_report_daily (user_id, work_date, status, overtime, content, memo, sent_at) VALUES
  (1, '2026-11-24', '1', 0, '[가상과제 알파] : 4.5\\n- 설계 검토\\n[개인 과제 하나] : 3.5\\n- 자료 정리', '메모 칸', '2026-11-24 09:00:00.000'),
  (1, '2026-11-25', '', 1, '[모르는 과제] : 8\\n- 출장 준비', NULL, '2026-11-25 09:00:00.000'),
  (2, '2026-11-24', '1', 0, '[같은 이름 과제] : 8\\n- 교육', '', '2026-11-24 09:10:00.000');
INSERT INTO cal_report_hours (user_id, work_date, line_no, task_name, cat_uid, project_uid, hours, body) VALUES
  (1, '2026-11-24', 0, '가상과제 알파', 'db-${PA}', '${PA}', 4.5, '- 설계 검토'), (1, '2026-11-24', 1, '개인 과제 하나', '${C(1, 2)}', NULL, 3.5, '- 자료 정리'),
  (1, '2026-11-25', 0, '모르는 과제', NULL, NULL, 8, NULL), (2, '2026-11-24', 0, '같은 이름 과제', '${C(2, 1)}', NULL, 8, '- 교육');
INSERT INTO cal_report_weekly (user_id, period_start, period_end, subject, content, endwork, plan, meeting, composed_at) VALUES
  (1, '2026-11-23', '2026-11-28', '11월 넷째주', '과제투입시간 글', '진행사항', '차주계획', '회의내용', ${TS}),
  (1, '2026-11-16', '2026-11-21', '11월 셋째주', '과제투입시간 글', '진행사항', '차주계획', NULL, ${TS}),
  (2, '2026-11-23', '2026-11-28', '11월 넷째주', '과제투입시간 글', '진행사항', '차주계획', '', ${TS});
INSERT INTO cal_report_weekly_hours (user_id, period_start, line_no, task_name, cat_uid, project_uid, hours) VALUES
  (1, '2026-11-23', 0, '가상과제 알파', 'db-${PA}', '${PA}', 8), (1, '2026-11-23', 1, '개인 과제 하나', '${C(1, 2)}', NULL, 4),
  (1, '2026-11-23', 2, '모르는 과제', NULL, NULL, 1.5),
  (2, '2026-11-23', 0, '같은 이름 과제', '${C(2, 1)}', NULL, 5), (2, '2026-11-23', 1, '가상과제 베타', 'db-${PB}', '${PB}', 6),
  (1, '2026-11-16', 0, '개인 과제 하나', '${C(1, 2)}', NULL, 2);
INSERT INTO project_schedule_image (user_id, project_id, seq, mime, bytes, width_px, height_px, sha256, uploaded_at) VALUES
  (1, 1, 1, 'image/png', 0x89504E470D0A1A0A0000000D49484452, 1, 1, '${'0123456789abcdef'.repeat(4)}', ${TS});
INSERT INTO cal_project_event (event_id, uid, project_id, title, start_date, end_date, start_time, end_time, location, memo, recur_freq, row_version, is_deleted, created_by_name, updated_by_name, created_at, updated_at, deleted_at) VALUES
  (1, 'bbbbbbbb-0000-4000-8000-000000000001', 1, '정기 점검', '2026-11-02', NULL, '10:00', '11:00', '가상 회의실', '참여자: 시험 사용자 가', 'weekly', 3, 0, '시험 사용자 가', '시험 사용자 나', ${TS}, ${TS}, NULL),
  (2, 'bbbbbbbb-0000-4000-8000-000000000002', 1, '현장 방문', '2026-11-26', '2026-11-27', NULL, NULL, '', '', NULL, 1, 0, '시험 사용자 나', '시험 사용자 나', ${TS}, ${TS}, NULL),
  (3, 'bbbbbbbb-0000-4000-8000-000000000003', 3, '지운 일정', '2026-11-10', NULL, NULL, NULL, '', '', NULL, 2, 1, '시험 사용자 가', '시험 사용자 가', ${TS}, ${TS}, ${TS});
INSERT INTO cal_project_event_except (event_id, except_date) VALUES (1, '2026-11-09');
INSERT INTO cal_project_change (project_id, event_id, mutation_uid, action, actor_name, title_snapshot, before_json, after_json, changed_at) VALUES
  (1, 1, 'cccccccc-0000-4000-8000-000000000001', 'create', '시험 사용자 가', '정기 점검', NULL, '{"title":"정기 점검"}', ${TS}),
  (3, 3, 'cccccccc-0000-4000-8000-000000000002', 'delete', '시험 사용자 가', '지운 일정', '{"title":"지운 일정"}', NULL, ${TS});
INSERT INTO cal_project_watch (user_id, project_id, added_at) VALUES (1, 2, ${TS}), (2, 3, ${TS});
UPDATE cal_schema_meta SET v = '0.29.0' WHERE k = 'app_latest_version';
UPDATE cal_schema_meta SET v = 'TaskCalendarWidget-Setup-v0.29.0.exe' WHERE k = 'app_installer_file';
UPDATE cal_schema_meta SET v = '${'ab'.repeat(32)}' WHERE k = 'app_installer_sha256';
`;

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

async function body(o, ctx) {
  const { run, must, dumpDb, pass, fail, check, note, createDb, dropDb, tmp } = ctx;
  const q1 = (db, sql) => must(db, sql, '질의').trim();
  const cells = (out) => out.trim().split('\t');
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

  console.log(`22 에서 24 업그레이드 리허설: ${o.user}@${o.host}:${o.port}, 기준 커밋 ${BASE_COMMIT}(0.29.0), 일회용 DB zz_rel030*, zz_canon030`);
  for (const pat of ['zz\\_rel030%', 'zz\\_canon030%']) for (const n of q1(null, `SHOW DATABASES LIKE '${pat}';`).split(/\r?\n/).filter(Boolean)) dropDb(n);

  //  ── (a) 구조 22 와 정본 24 세우기 ──
  const usersFile = join(o.companyData, '01-schema-users.sql');
  if (!existsSync(usersFile)) { console.error(`X 회사 사용자 표 정의가 없다: ${usersFile} (--company-data 로 폴더를 준다)`); return 2; }
  const users = readUtf8(usersFile);
  const oldStruct = gitShow('db/deploy/schema-structure.sql'), oldCal = gitShow('db/deploy/schema-calendar.sql');
  if (!/VALUES \('db_structure_version', '22'/.test(oldCal)) { console.error(`X ${BASE_COMMIT} 의 schema-calendar.sql 이 구조 22 를 시딩하지 않는다`); return 2; }
  const BASE = 'zz_rel030_base';
  createDb(BASE);
  must(BASE, oldStruct, `${BASE} 에 ${BASE_COMMIT} schema-structure.sql`);
  must(BASE, users, `${BASE} 에 01-schema-users.sql`);
  must(BASE, oldCal, `${BASE} 에 ${BASE_COMMIT} schema-calendar.sql`);
  must(BASE, SEED_SQL, `${BASE} 시드`);
  const m0 = meta(BASE);
  if (m0.db_structure_version !== '22' || m0.db_updating !== '0' || m0.app_latest_version !== '0.29.0') { console.error(`X 세운 DB 가 구조 22, 열림, 0.29.0 이 아니다(${JSON.stringify(m0)})`); return 2; }
  const cols0 = tableCols(BASE);
  const before = hashes(BASE, cols0);
  console.log(`구조 22 DB: 표 ${Object.keys(cols0).length}개, 시드 행 ` + Object.keys(before).filter((t) => before[t].n > 0).map((t) => `${t} ${before[t].n}`).join(', '));

  const CANON = 'zz_canon030';
  createDb(CANON);
  must(CANON, readUtf8(join(ROOT, 'db', 'deploy', 'schema-structure.sql')), `${CANON} 에 schema-structure.sql`);
  must(CANON, users, `${CANON} 에 01-schema-users.sql`);
  must(CANON, readUtf8(join(ROOT, 'db', 'deploy', 'schema-calendar.sql')), `${CANON} 에 schema-calendar.sql`);
  const sigCanon = signature(CANON);
  check(meta(CANON).db_structure_version === '24', '(a) 지금 정본이 구조 24 를 시딩한다', JSON.stringify(meta(CANON)));

  //  ── (b) release SQL 조립 ──
  const app = Number(/public const int AppStructureVersion = (\d+);/.exec(readUtf8(join(ROOT, 'widget', 'DbGate.cs')))[1]);
  const inst = `TaskCalendarWidget-Setup-v${o.version}.exe`;
  const relPath = join(tmp, 'release-rehearsal.sql');
  const g = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'installer', 'release-sql.ps1'),
    '-FragmentDir', join(ROOT, 'db', 'deploy', 'migrations'), '-Structure', String(app), '-Version', o.version, '-InstallerFile', inst,
    '-Sha256', o.sha256, '-Notes', '22 to 24 rehearsal', '-OutFile', relPath, '-Stamp', 'rehearsal'], { encoding: 'utf8', windowsHide: true });
  if (g.status !== 0 || !existsSync(relPath)) { console.error(`X release SQL 을 조립하지 못했다(exit ${g.status}): ${(g.stdout || '') + (g.stderr || '')}`); return 2; }
  const relRaw = readFileSync(relPath, 'utf8');
  const rel = SAFE + relRaw;
  console.log(`release SQL: 구조 ${app}, 판 ${o.version}, ${relRaw.length}자, 안전 갱신 모드 켬, 조각 ` + FRAGS.map((f) => `${f}(${fragmentSpan(rel, f).body.length}자)`).join(', '));
  check(app === 24, '(b) 앱 구조 번호(DbGate.AppStructureVersion)가 24', `${app}`);
  check(!/^-- @data version=/m.test(relRaw), `(b) ${o.version} 판 데이터 단계 없음(db/deploy/data 에 그 판 머리가 없다)`, '데이터 단계가 들어 있다');

  const probe = run(BASE, SAFE + "UPDATE cal_schema_meta SET updated_at = updated_at WHERE v = '-';\n");
  check(probe.code !== 0 && /\b1175\b/.test(probe.err), '(b) 안전 갱신 모드가 걸린다(키 없는 UPDATE 는 1175)', `exit ${probe.code} ${lastErr(probe, 1)}`);

  const dump22 = dumpDb(BASE);
  const loadCopy = (n) => { createDb(n); must(n, dump22, `${n} 에 구조 22 붓기`); };

  //  ── (c) 처음 돌리기 ──
  const A = 'zz_rel030';
  loadCopy(A);
  const ra = run(A, rel);
  console.log(`  처음 돌리기 rc=${ra.code}`);
  if (ra.code !== 0) { fail('(c) 구조 22 DB 에 release SQL 처음 돌리기', lastErr(ra)); return 1; }
  pass('(c) 구조 22 DB 에 release SQL 처음 돌리기(오류 없이 끝)');
  console.log('  마지막 결과 표: ' + ra.out.trim().split(/\r?\n/).slice(-6).join(' | '));
  const mA = meta(A);
  check(mA.db_structure_version === '24' && mA.db_updating === '0', '(c) 구조 번호 24, 열림(db_updating 0)', `[${mA.db_structure_version}, ${mA.db_updating}]`);
  check(mA.app_latest_version === o.version && mA.app_installer_file === inst && mA.app_installer_sha256 === o.sha256 && Object.keys(mA).length === 5,
    '(c) 배포 정보 세 키가 새 값, 메타 키 다섯 개', JSON.stringify(mA));
  const sigA = signature(A);
  const allTables = [...new Set([...Object.keys(sigA), ...Object.keys(sigCanon)])].sort();
  const dCanon = diffSignatures(sigCanon, sigA, allTables);
  check(dCanon.length === 0, `(c) information_schema 가 정본 24 로 새로 깐 DB 와 같다(표 ${Object.keys(sigCanon).length}개, 칸 순서, 형, NULL, 기본값, 설명, 색인, FK, CHECK)`, dCanon.join(' ; '));
  check(!!sigA.cal_project_event_member, '(c) cal_project_event_member 가 있다', '없다');
  const keepCols = Object.fromEntries(Object.entries(cols0).filter(([t]) => t !== 'cal_schema_meta'));
  const afterOld = hashes(A, keepCols);
  const lost = diffHashes(hashes(BASE, keepCols), afterOld);
  check(lost.length === 0, `(c) 데이터 보존: 표 ${Object.keys(keepCols).length}개의 옛 칸 전부가 행 하나까지 같다`, lost.join(', '));
  const [wN, wNull, eN, rNull, rbEmpty, raNull, memN] = cells(q1(A, "SELECT (SELECT COUNT(*) FROM cal_report_weekly), (SELECT COUNT(*) FROM cal_report_weekly WHERE notendwork IS NULL), "
    + "(SELECT COUNT(*) FROM cal_project_event), (SELECT COUNT(*) FROM cal_project_event WHERE result IS NULL), (SELECT COUNT(*) FROM cal_project_event WHERE result_by_name = ''), "
    + '(SELECT COUNT(*) FROM cal_project_event WHERE result_at IS NULL), (SELECT COUNT(*) FROM cal_project_event_member);')).map(Number);
  check(wN === before.cal_report_weekly.n && wNull === wN, `(c) 주간보고 ${wN}건 모두 notendwork NULL`, `NULL ${wNull}/${wN}`);
  check(eN === before.cal_project_event.n && rNull === eN && rbEmpty === eN && raNull === eN, `(c) 과제 일정 ${eN}건 모두 result NULL, result_by_name '', result_at NULL`, `${rNull}, ${rbEmpty}, ${raNull} / ${eN}`);
  check(memN === 0, '(c) cal_project_event_member 는 빈 표', `${memN}행`);
  //  새 칸과 새 표가 실제로 쓰인다(앱이 하는 쓰기 꼴, 일회용 사본에서)
  const W = 'zz_rel030_write';
  createDb(W); must(W, dumpDb(A), `${W} 붓기`);
  const wr = run(W, SAFE + "UPDATE cal_report_weekly SET notendwork = '[가상과제 알파]\\n- 남은 일' WHERE user_id = 1 AND period_start = '2026-11-23';\n"
    + "UPDATE cal_project_event SET result = '완료', result_by_name = '시험 사용자 가', result_at = UTC_TIMESTAMP(3) WHERE event_id = 2;\n"
    + 'INSERT INTO cal_project_event_member (event_id, user_id, added_at) VALUES (2, 1, UTC_TIMESTAMP(3)), (2, 2, UTC_TIMESTAMP(3));\n'
    + 'DELETE FROM cal_project_event WHERE event_id = 2;\nSELECT COUNT(*) FROM cal_project_event_member;\n');
  check(wr.code === 0 && wr.out.trim() === '0', '(c) 새 칸 쓰기, 참여자 넣기, 일정 지우면 참여자 CASCADE 로 지워짐(안전 갱신 모드)', `rc ${wr.code} ${wr.out.trim()} ${lastErr(wr, 1)}`);
  const fkU = run(W, "INSERT INTO cal_project_event_member (event_id, user_id, added_at) VALUES (1, 3, UTC_TIMESTAMP(3));\nDELETE FROM app_user WHERE user_id = 3;\n");
  check(fkU.code !== 0 && /\b1451\b/.test(fkU.err), '(c) 참여자가 있는 사람은 app_user 에서 지울 수 없다(RESTRICT 1451)', `rc ${fkU.code} ${lastErr(fkU, 1)}`);
  dropDb(W);

  const colsA = tableCols(A);
  const hashA = hashes(A, colsA);
  const hashAnoTime = hashes(A, colsA, { skipMetaTime: true });
  const metaA = metaFull(A);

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
    const sameAsA = (db) => {
      const d = diffSignatures(sigA, signature(db), allTables);
      const dd = diffHashes(hashAnoTime, hashes(db, tableCols(db), { skipMetaTime: true }));
      return [...d, ...dd];
    };
    //  f1: 22 인데 닫혀 있다(앞 실행이 v23 첫 바꾸기 전에 멈춤)
    const F1 = 'zz_rel030_f1';
    loadCopy(F1);
    must(F1, "UPDATE cal_schema_meta SET v = '1' WHERE k = 'db_updating';\n", 'f1 닫기');
    const r1 = run(F1, rel);
    const d1 = r1.code === 0 ? sameAsA(F1) : ['rc ' + r1.code + ' ' + lastErr(r1)];
    check(r1.code === 0 && d1.length === 0, '(f1) 구조 22, 닫힘(db_updating 1)에서 돌리면 이어서 끝나 (c) 와 같은 구조와 데이터, 열림', d1.join(' ; '));
    dropDb(F1);
    //  f2: v23 까지 하고 멈춘 23(닫힘)
    const F2 = 'zz_rel030_f2';
    loadCopy(F2);
    const s24 = fragmentSpan(rel, FRAGS[1]);
    const r2a = run(F2, rel.slice(0, s24.start));
    const m2 = meta(F2);
    check(r2a.code === 0 && m2.db_structure_version === '23' && m2.db_updating === '1', '(f2) v23 까지 돌리고 끊으면 구조 23, 닫힘', `rc ${r2a.code} ${JSON.stringify(m2)}`);
    const r2 = run(F2, rel);
    const d2 = r2.code === 0 ? sameAsA(F2) : ['rc ' + r2.code + ' ' + lastErr(r2)];
    check(r2.code === 0 && d2.length === 0, '(f2) 구조 23, 닫힘에서 전체를 다시 돌리면 v23 건너뛰고 v24 만 해서 (c) 와 같다', d2.join(' ; '));
    dropDb(F2);
    //  f3: 24 까지 갔는데 열기 전에 멈춤(닫힘)
    const F3 = 'zz_rel030_f3';
    createDb(F3); must(F3, dumpDb(A), `${F3} 붓기`);
    must(F3, "UPDATE cal_schema_meta SET v = '1' WHERE k = 'db_updating';\nUPDATE cal_schema_meta SET v = '0.29.0' WHERE k = 'app_latest_version';\n", 'f3 닫기');
    const r3 = run(F3, rel);
    const d3 = r3.code === 0 ? sameAsA(F3) : ['rc ' + r3.code + ' ' + lastErr(r3)];
    check(r3.code === 0 && d3.length === 0, '(f3) 구조 24, 닫힘, 옛 판 정보에서 다시 돌리면 열기만 하고 끝나 (c) 와 같다', d3.join(' ; '));
    dropDb(F3);
    //  f4: DB 가 앱보다 새다(25). 확인에서 멈추고 아무것도 바꾸지 않는다
    const F4 = 'zz_rel030_f4';
    loadCopy(F4);
    must(F4, "UPDATE cal_schema_meta SET v = '25' WHERE k = 'db_structure_version';\n", 'f4 25');
    const sig4 = signature(F4), h4 = hashes(F4, tableCols(F4));
    const r4 = run(F4, rel);
    const d4 = [...diffSignatures(sig4, signature(F4), allTables), ...diffHashes(h4, hashes(F4, tableCols(F4)))];
    check(r4.code !== 0 && /\b1146\b/.test(r4.err) && d4.length === 0 && meta(F4).db_updating === '0',
      '(f4) 구조 25(앱보다 새 DB)는 1146 으로 멈추고 구조, 데이터, 메타(열림) 그대로', `rc ${r4.code} ${lastErr(r4, 1)} ${d4.join(', ')} ${JSON.stringify(meta(F4))}`);
    console.log(`    f4 멈춘 이유: ${lastErr(r4, 1)}`);
    //  f5: 번호만 23 으로 손댄 22 DB(v23 칸과 표 없음, 열림). 조각은 번호를 믿으므로 v23 을 건너뛴다. 관찰만 한다
    const F5 = 'zz_rel030_f5';
    loadCopy(F5);
    must(F5, "UPDATE cal_schema_meta SET v = '23' WHERE k = 'db_structure_version';\n", 'f5 23');
    const r5 = run(F5, rel);
    const d5 = r5.code === 0 ? diffSignatures(sigCanon, signature(F5), allTables) : [];
    note(`(f5) 번호만 23 인 22 DB: rc ${r5.code}, 메타 ${JSON.stringify(meta(F5))}, 정본 24 와 다른 곳 ${d5.length}건${d5.length ? ': ' + d5.join(' ; ') : ''}${r5.code ? ' ' + lastErr(r5, 1) : ''}`);
    dropDb(F4); dropDb(F5);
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
  const tmp = mkdtempSync(join(tmpdir(), 'tc-rh-u22-'));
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
