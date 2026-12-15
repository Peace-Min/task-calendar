#!/usr/bin/env node
// =====================================================================================
//  tools/db-rehearsal/rehearse-project-refresh.mjs: 과제 최신화 틀(db/deploy/project-refresh/project-refresh.sql)의
//  MySQL 8.4 리허설(개발 PC 전용, 외부 의존 없음). 문서 docs/PROJECT-REFRESH.md.
//
//  왜 있나
//    틀은 폐쇄망 Workbench 에서 실제 과제 장표를 붙여 넣어 돈다. 그 전에 가짜 장표로 끝까지 돌려 본다.
//    붙여 넣기 글은 HTML 도구(db/deploy/project-refresh/project-refresh.html)의 함수가 가짜 장표의 엑셀 복사 글
//    (tests/fixtures/project-refresh/projects.tsv, customers.tsv)로 만든 것을 그대로 쓰고, 멈춤 경우는 그 글을 JS 로 고친다.
//    원본 DB(taskcalendar, taskmgr)는 읽지도 쓰지도 않는다.
//    모든 일은 일회용 DB(zz_prf*)에서 하고 끝나면 지운다.
//
//  하는 일(시나리오마다 SET SESSION sql_safe_updates = 1 을 맨 앞에 붙이고 mysql.exe 가 오류에서 멈춘다)
//    준비  정본 schema-structure.sql + 회사 01-schema-users.sql + schema-calendar.sql 로 구조 24 DB 를 세우고 가짜 과제, 발주처,
//          개인 과제 연결, 과제 일정, 개발 일정 그림을 넣는다.
//    a  미리보기(@apply 0): 모든 표 데이터 해시가 그대로, 결과 탭(요약, 새로, 바뀜, 숨김, 발주처)이 기대와 같다.
//    b  적용(@apply 1): 새 과제와 개발 날짜 규칙, 바뀐 칸만 바뀜, 그대로인 행의 updated_at 그대로, DB 에만 있는 과제 숨김,
//       숨긴 과제 되살림, uid 와 개발 날짜와 비고 그대로, 구분 안 순서, 발주처 넣기와 숨기기, ' " \ 와 겹친 공백이 글자 그대로,
//       대소문자만 다른 것도 바뀜으로 잡는다.
//    c  같은 붙여 넣기로 다시 적용: 바뀐 행 0, 모든 표 해시(updated_at 포함) 그대로.
//    d  멈춤마다 중단 메시지로 멈추고 아무것도 바뀌지 않는다: 자리 글 남음, 빈 붙여 넣기, 깨진 JSON(엑셀이 따옴표로 감싼 칸),
//       줄 수 머리 없음, 잘린 글(줄 수가 맞지 않음), 머리글만 붙인 장표(과제 0 건), 발주처 0 건, 장표 안 중복, DB 안 중복, 모르는 구분, 모르는 상태, 이상한 날짜, 발주처 빈칸, 글자 수 초과, 절반 넘게 숨김.
//       절반 넘게 숨김은 @allow_mass_hide 1 이면 적용된다. 장표 666줄(600줄 넘음)도 줄 수 한도 없이 미리보기와 적용이 된다.
//    e  달력 표가 없는 구조만 DB 에서도 미리보기와 적용이 돈다(숨길 과제 탭의 연결 수는 빈칸).
//
//  실행(개발 PC. 운영 서버에 돌리지 않는다)
//    PowerShell:  $env:TC_DB_PW = '<root 비밀번호>'; node tools\db-rehearsal\rehearse-project-refresh.mjs [--host 127.0.0.1] [--port 3306] [--user root]
//                 [--company-data <회사 데이터 폴더, 기본 db/dummy-company-data(가짜 명부)>] [--keep] [--only a,b,c,d,e]
//    DB 없이 순수 함수만:  node tools\db-rehearsal\rehearse-project-refresh.mjs --selftest
//    비밀번호는 환경 변수 TC_DB_PW(없으면 TC_TEST_DB_ADMIN_PW)에서만 읽고 자식 mysql.exe 에는 MYSQL_PWD 로만 넘긴다.
//    종료코드: 0 모두 통과, 1 실패가 있음, 2 준비 실패(환경, 인자, DB 세우기 실패).
// =====================================================================================
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tableHashSql } from './rehearse-upgrade-20-22.mjs';
import { loadCore, OUT_PATH as HTML_PATH } from '../project-refresh/build-html.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MYSQL_BIN = process.env.TC_MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.4/bin';
export const SAFE = 'SET SESSION sql_safe_updates = 1;\n';
export const TEMPLATE_PATH = join(ROOT, 'db', 'deploy', 'project-refresh', 'project-refresh.sql');
export const FIX_DIR = join(ROOT, 'tests', 'fixtures', 'project-refresh');
export const SLOT = '(붙여 넣는 자리: project-refresh.html 이 채운다)';
//  HTML 도구가 만든 붙여 넣기 글을 SQL 이 읽는 대로 풀어 본다(작은따옴표 겹침 풀기, 줄바꿈 걷기, 끝 쉼표 떼기, [ ] 로 감싸 JSON)
export function decodePaste(paste) {
  if (paste.replace(/''/g, '').includes("'")) throw new Error('겹치지 않은 작은따옴표가 있다(SQL 글이 깨진다)');
  let s = paste.replace(/''/g, "'").replace(/[\r\n]/g, '').trim();
  if (s.endsWith(',')) s = s.slice(0, -1);
  return JSON.parse('[' + s + ']');
}
//  HTML 도구의 함수로 가짜 장표 TSV 를 붙여 넣기 글로(화면에서 두 칸에 붙여 넣은 것과 같다)
export const loadToolCore = () => loadCore(readUtf8(HTML_PATH));
export function toolPaste(core, pTsv, cTsv) {
  const a = core.analyze(pTsv, cTsv);
  if (!a.ok) throw new Error('HTML 도구가 머리글을 찾지 못했다: ' + a.problems.join(', '));
  return a.paste;
}
const ALL = ['a', 'b', 'c', 'd', 'e'];

export function isThrowawayName(n) { return typeof n === 'string' && /^zz_prf[a-z0-9_]{0,40}$/.test(n); }

export function parseArgs(argv) {
  const o = { host: '127.0.0.1', port: '3306', user: 'root', keep: false, selftest: false,
    companyData: join(ROOT, 'db', 'dummy-company-data'), only: new Set(ALL) };
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift();
    if (a === '--keep') o.keep = true;
    else if (a === '--selftest') o.selftest = true;
    else if (['--host', '--port', '--user'].includes(a)) { const v = rest.shift(); if (!v) throw new Error(`${a} 뒤에 값이 없다`); o[a.slice(2)] = v; }
    else if (a === '--company-data') { const v = rest.shift(); if (!v) throw new Error('--company-data 뒤에 값이 없다'); o.companyData = resolve(v); }
    else if (a === '--only') { const v = rest.shift() || ''; o.only = new Set(v.split(',').map((x) => x.trim()).filter(Boolean)); }
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!/^\d{1,5}$/.test(o.port)) throw new Error(`포트가 이상하다: ${o.port}`);
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(o.host) || !/^[A-Za-z0-9_.@-]{1,64}$/.test(o.user)) throw new Error('호스트나 사용자 이름이 이상하다');
  for (const k of o.only) if (!ALL.includes(k)) throw new Error(`--only 는 a,b,c,d,e 중에서: ${k}`);
  return o;
}

// ── 틀 채우기(사용자가 하는 일: 자리 글 줄을 지우고 붙여 넣기, @apply 와 @allow_mass_hide 고치기) ──
const replaceOnce = (s, from, to) => {
  const at = s.indexOf(from);
  if (at < 0 || at !== s.lastIndexOf(from)) throw new Error(`틀에서 [${from}] 를 한 번 찾지 못했다`);
  return s.slice(0, at) + to + s.slice(at + from.length);
};
export function fillTemplate(tpl, { paste, apply = 0, allowMassHide = 0 } = {}) {
  let s = tpl;
  if (paste !== undefined) s = replaceOnce(s, SLOT, paste);
  s = replaceOnce(s, 'SET @apply := 0;', `SET @apply := ${apply ? 1 : 0};`);
  s = replaceOnce(s, 'SET @allow_mass_hide := 0;', `SET @allow_mass_hide := ${allowMassHide ? 1 : 0};`);
  return SAFE + s;
}

// 도우미 결과 칸과 같은 모양의 붙여 넣기 글(멈춤 경우용). 객체마다 한 줄, 맨 앞은 줄 수 머리(header 로 바꿀 수 있다).
// JSON.stringify 는 \ 를 \\ 로, " 를 \" 로 바꾸고 작은따옴표는 SQL 글 안이라 '' 로 겹친다(엑셀 수식과 같은 규칙)
export const objLine = (o) => JSON.stringify(o).replace(/'/g, "''") + ',';
export function buildPaste(objs, { header, noHeader = false } = {}) {
  const cnt = (t) => objs.filter((o) => o.t === t).length;
  const h = { t: 'n', p: cnt('p'), s: cnt('s'), c: cnt('c'), ...(header || {}) };
  return [...(noHeader ? [] : [objLine(h)]), ...objs.filter((o) => o.t !== 'n').map(objLine)].join('\r\n') + '\r\n';
}
// 엑셀이 줄바꿈 든 칸을 복사할 때처럼 칸 글을 큰따옴표로 감싸고 안의 큰따옴표를 겹친다
export const excelQuoted = (line) => '"' + line.replace(/"/g, '""') + '"';

// mysql --xml 출력에서 결과 탭들을 읽는다
const xmlUn = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
export function parseXmlResults(xml) {
  const sets = [];
  for (const m of xml.matchAll(/<resultset statement="([^"]*)"[^>]*?(?:\/>|>([\s\S]*?)<\/resultset>)/g)) {
    const rows = [];
    for (const rm of (m[2] || '').matchAll(/<row>([\s\S]*?)<\/row>/g)) {
      const row = {};
      for (const f of rm[1].matchAll(/<field name="([^"]*)"(\s+xsi:nil="true")?\s*(?:\/>|>([\s\S]*?)<\/field>)/g)) row[xmlUn(f[1])] = f[2] ? null : xmlUn(f[3] ?? '');
      rows.push(row);
    }
    sets.push({ statement: xmlUn(m[1]), rows });
  }
  return sets;
}
// 틀의 결과 탭 이름 붙이기(순서: [문제 줄], 1 요약, 2 새로, 3 바뀜, 4 숨김, 5 발주처, 6 결과)
export function tabsOf(sets) {
  const i = sets.findIndex((s) => /AS 방식/.test(s.statement));
  if (i < 0) return { problems: sets[0] && sets[0].statement.startsWith('EXECUTE') ? sets[0].rows : null };
  const t = { summary: sets[i].rows[0], added: sets[i + 1].rows, changed: sets[i + 2].rows, hidden: sets[i + 3].rows, customers: sets[i + 4].rows };
  if (i === 1) t.problems = sets[0].rows;
  const last = sets.find((s) => /AS 결과/.test(s.statement));
  if (last) t.result = last.rows[0];
  return t;
}

// ── 시드(가짜 이름만). 장표는 tests/fixtures/project-refresh 의 가짜 TSV ──────────────────
const U = (n) => `dddddddd-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const TS = "'2026-01-01 00:00:00.000'";
//  [id, uid번호, 구분, 발주처, 사업명, 계약명, 통상명칭, 시작, 종료, 개발시작, 개발종료, 상태, 순서, 비고, 보임, 경우]
export const SEED_PROJECTS = [
  [1, 1, 1, 1, '자르반 2세 정복 작전', '빛의 검 강화 용역', '자르반의 검', '2023-01-10', '2024-06-30', '2023-02-01', '2024-05-01', 2, 1, '비고 유지', 1, '그대로'],
  [2, 2, 1, 2, '스윈의 침략 방어 체계 구축', '전쟁 여신 무기 개발 용역', '노克萨斯의 분노', '2023-03-15', '2025-01-31', '2023-05-05', '2024-12-01', 2, 2, '노트', 1, '상태와 종료일 바뀜'],
  [3, 3, 1, 3, '바르드 하모니 복원 사업', '고요의 음악 수집 용역 ', '바르드의 노래', '2022-07-01', '2023-12-31', null, null, 2, 3, '', 1, '계약명 끝 공백'],
  [4, 4, 1, 4, '아리 그림자 무술 훈련소 건립', '키스사기 기술 이전 용역', '아리의 키스', '2024-01-05', '2026-08-20', '2024-02-05', '2026-07-20', 1, 4, '', 0, '숨김에서 되살림'],
  [5, 5, 3, 5, '아리 고국 방벽 강화', '그림자 무술 교육 용역', '아이오니아 방패', '2023-06-01', '2025-05-31', null, null, 3, 7, '', 1, '구분과 순서 바뀜'],
  [6, 6, 1, 6, '트런드 해골 검 수리', '피마신 유지보수 용역', '트런드의 톱', '2022-11-10', '2023-11-09', null, null, 2, null, '', 1, '순서만 비었음'],
  [7, 7, 1, 1, '가렌의 "정의" 방패 \'두 번째\' 사업 \\ 1차', '방패  강화 용역', '데마시아\\방패', '2025-03-01', '2026-01-01', null, null, 1, 9, '', 1, '겹친 공백, 종료일 비움'],
  [8, 8, 1, 12, 'ZAUN LAB UPGRADE', 'Zaun Lab 용역', 'ZL', '2024-05-01', '2025-04-30', null, null, 3, 11, '', 1, '대소문자만 다름'],
  [9, 9, 1, 1, '가렌 방패 업그레이드', '빛의 검 2차 강화 용역', '가렌의 방패', null, null, null, null, null, 1, '', 1, '구분 일반에서 선진행, 상태 빈'],
  [10, 10, 3, 1, '리안돈 성벽 보수', '성벽 설계 용역', '리안돈 성벽', '2023-05-01', '2024-04-30', null, null, 2, 1, '', 1, '그대로'],
  [11, 11, 3, 1, '타리온 빛의 검 연마', '쌍검 동기화 용역', '타리온의 검 ', '2023-09-01', '2024-08-31', null, null, 2, 3, '', 1, '통상명칭 끝 공백'],
  [12, 12, 1, 9, '폐기될 과제', '폐기 용역', '폐기', '2020-01-01', '2020-12-31', null, null, 2, 12, '', 1, 'DB 에만(숨김), 연결 있음'],
  [13, 13, 1, 1, 'DB 에만 있는 과제 둘', '혼자 용역', '혼자', null, null, null, null, 1, 13, '', 1, 'DB 에만(숨김)'],
  [14, 14, 1, 1, '이미 숨긴 옛 과제', '옛 용역', '옛', null, null, null, null, 2, null, '', 0, '숨김 그대로'],
];
//  [id, 이름, 보임]
export const SEED_CUSTOMERS = [[1, '데마시아', 1], [2, '노克萨斯', 1], [3, '요르드', 1], [4, '필리오니아', 0], [5, '아이오니아', 1], [6, '빌지조트', 1],
  [7, '셔마야', 1], [8, '불타오르는 대지', 1], [9, '옛 발주처', 1], [10, '쓰지 않는 발주처', 1], [11, '숨은 옛 발주처', 0], [12, '자운 상회', 0]];
const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
export function seedSql({ calendar }) {
  const lines = ['SET NAMES utf8mb4;',
    `INSERT INTO customer (customer_id, name, is_active, created_at, updated_at) VALUES\n  ${SEED_CUSTOMERS.map(([id, n, a]) => `(${id}, ${q(n)}, ${a}, ${TS}, ${TS})`).join(',\n  ')};`,
    'INSERT INTO project (id, uid, section_id, customer_id, project_name, contract_name, common_name, start_date, end_date, dev_start_date, dev_end_date, status_id, sort_no, note, is_active, created_at, updated_at) VALUES\n  '
    + SEED_PROJECTS.map((p) => `(${p[0]}, '${U(p[1])}', ${p[2]}, ${p[3]}, ${q(p[4])}, ${q(p[5])}, ${q(p[6])}, ${q(p[7])}, ${q(p[8])}, ${q(p[9])}, ${q(p[10])}, ${q(p[11])}, ${q(p[12])}, ${q(p[13])}, ${p[14]}, ${TS}, ${TS})`).join(',\n  ') + ';'];
  if (calendar) {
    lines.push("INSERT INTO app_user (user_id, login_id, name, view_scope, edit_role, is_active) VALUES (1, 'rh_prf_a', '시험 사용자 가', 'self', 'viewer', 1);",
      `INSERT INTO cal_category (user_id, cat_no, uid, source, name, color, description, project_uid, sort_order, created_at, updated_at) VALUES (1, 1, 'db-${U(12)}', 'db', '폐기', '#336699', '', '${U(12)}', 0, ${TS}, ${TS});`,
      'INSERT INTO cal_project_event (event_id, uid, project_id, title, start_date, memo, is_deleted, created_by_name, updated_by_name, created_at, updated_at) VALUES '
      + `(1, 'eeeeeeee-0000-4000-8000-000000000001', 12, '점검', '2026-11-02', '', 0, '시험 사용자 가', '시험 사용자 가', ${TS}, ${TS}), `
      + `(2, 'eeeeeeee-0000-4000-8000-000000000002', 12, '지운 일정', '2026-11-03', '', 1, '시험 사용자 가', '시험 사용자 가', ${TS}, ${TS});`,
      `INSERT INTO project_schedule_image (user_id, project_id, seq, mime, bytes, width_px, height_px, sha256, uploaded_at) VALUES (1, 12, 1, 'image/png', 0x89504E47, 1, 1, '${'0123456789abcdef'.repeat(4)}', ${TS});`);
  }
  return lines.join('\n') + '\n';
}
//  적용 뒤 기대: 장표 줄(엑셀 행) 마다 [구분 이름, 순서, 상태 이름, 개발시작, 개발종료, 시드 id(있던 과제) 또는 null(새 과제), 바뀌었나]
export const EXPECT_ROWS = {
  2: ['일반계약', 1, '종료', '2023-02-01', '2024-05-01', 1, false],
  3: ['일반계약', 2, '진행중', '2023-05-05', '2024-12-01', 2, true],
  4: ['일반계약', 3, '종료', null, null, 3, true],
  5: ['일반계약', 4, '진행중', '2024-02-05', '2026-07-20', 4, true],
  6: ['일반계약', 5, '1차 납품완료', null, null, 5, true],
  7: ['일반계약', 6, '종료', null, null, 6, true],
  8: ['일반계약', 7, '진행중', '2024-05-01', '2026-02-28', null, true],
  9: ['일반계약', 8, '미정', '2025-02-15', '2027-11-30', null, true],
  10: ['일반계약', 9, '진행중', null, null, 7, true],
  12: ['일반계약', 10, '미정', null, null, null, true],
  13: ['일반계약', 11, '1차 납품완료', null, null, 8, true],
  15: ['선진행', 1, '진행중', null, null, 9, true],
  16: ['선진행', 2, '진행중', null, null, null, true],
  18: ['사업부관리', 1, '종료', null, null, 10, false],
  19: ['사업부관리', 2, '진행중', '2024-03-01', '2025-12-31', null, true],
  20: ['사업부관리', 3, '종료', null, null, 11, true],
};
export const EXPECT_CUSTOMERS_VISIBLE = ['데마시아', '노克萨斯', '요르드', '필리오니아', '아이오니아', '빌지조트', '셔마야', '불타오르는 대지', "빌지'워터", '슈리마 "사막" \\ 지부', '자운 상회'];

// ── MySQL 실행 ─────────────────────────────────────────────────────────────────
function makeRunner(o, pw) {
  const env = { ...process.env, MYSQL_PWD: pw };
  delete env.TC_DB_PW; delete env.TC_TEST_DB_ADMIN_PW;
  const base = ['--host', o.host, '--port', o.port, '--user', o.user, '--default-character-set=utf8mb4'];
  const mysql = join(MYSQL_BIN, 'mysql.exe'), dump = join(MYSQL_BIN, 'mysqldump.exe');
  const run = (db, sql, extra = ['--batch', '--skip-column-names']) => {
    const r = spawnSync(mysql, [...base, ...extra, ...(db ? [db] : [])], { input: Buffer.from(sql, 'utf8'), env, maxBuffer: 1 << 30, windowsHide: true, timeout: 300000 });
    if (r.error) throw new Error(`mysql.exe 를 실행하지 못했다: ${r.error.message}`);
    return { code: r.status, out: (r.stdout || Buffer.alloc(0)).toString('utf8'), err: (r.stderr || Buffer.alloc(0)).toString('utf8').trim() };
  };
  const must = (db, sql, what) => {
    const r = run(db, sql);
    if (r.code !== 0) throw new Error(`${what} 실패: ${r.err.split('\n').slice(-3).join(' / ')}`);
    return r.out;
  };
  const dumpDb = (db) => {
    const args = [...base, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', '--hex-blob', '--skip-comments', db];
    const r = spawnSync(dump, args, { env, maxBuffer: 1 << 30, windowsHide: true, timeout: 300000 });
    if (r.error) throw new Error(`mysqldump.exe 를 실행하지 못했다: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`mysqldump 실패: ${(r.stderr || '').toString('utf8').trim().split('\n').slice(-3).join(' / ')}`);
    return r.stdout.toString('utf8');
  };
  return { run, must, dumpDb };
}
const readUtf8 = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');

async function body(o, ctx) {
  const { run, must, dumpDb, check, note, createDb, dropDb } = ctx;
  const q1 = (db, sql) => must(db, sql, '질의').trim();
  const lastErr = (r, n = 2) => r.err.split('\n').filter(Boolean).slice(-n).join(' / ');
  const tableCols = (db) => {
    const m = {};
    for (const line of q1(db, "SELECT c.TABLE_NAME, IF(c.DATA_TYPE IN ('blob', 'tinyblob', 'mediumblob', 'longblob', 'binary', 'varbinary'), CONCAT('b:', c.COLUMN_NAME), c.COLUMN_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME "
      + "WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;").split(/\r?\n/).filter(Boolean)) {
      const [t, c] = line.split('\t'); (m[t] ||= []).push(c);
    }
    return m;
  };
  const hashes = (db) => {
    const cols = tableCols(db);
    const out = {};
    for (const line of must(db, Object.keys(cols).sort().map((t) => tableHashSql(t, cols[t])).join(' UNION ALL\n') + ';\n', `${db} 데이터 해시`).split(/\r?\n/).filter(Boolean)) {
      const [t, n, h1, h2] = line.split('\t'); out[t] = { n: Number(n), h: `${h1}:${h2}` };
    }
    return out;
  };
  const diffHashes = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((t) => !a[t] || !b[t] || a[t].h !== b[t].h || a[t].n !== b[t].n);
  const tpl = readUtf8(TEMPLATE_PATH);
  const runTpl = (db, opts) => run(db, fillTemplate(tpl, opts), ['--xml']);
  const runTool = (db, paste, apply) => run(db, SAFE + core.buildSql(paste, apply), ['--xml']);
  const projRows = (db) => q1(db, 'SELECT p.id, HEX(p.uid), s.name, p.sort_no, IFNULL(st.name, \'\'), HEX(c.name), HEX(p.project_name), HEX(p.contract_name), HEX(p.common_name), '
    + "IFNULL(p.start_date, ''), IFNULL(p.end_date, ''), IFNULL(p.dev_start_date, ''), IFNULL(p.dev_end_date, ''), HEX(p.note), p.is_active, p.updated_at "
    + 'FROM project p JOIN customer c ON c.customer_id = p.customer_id JOIN section_code s ON s.section_id = p.section_id LEFT JOIN status_code st ON st.status_id = p.status_id ORDER BY p.id;')
    .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const hex = (s) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

  console.log(`과제 최신화 틀 리허설: ${o.user}@${o.host}:${o.port}, 일회용 DB 접두 zz_prf`);
  for (const n of q1(null, "SHOW DATABASES LIKE 'zz\\_prf%';").split(/\r?\n/).filter(Boolean)) dropDb(n);

  // ── 붙여 넣기 글(HTML 도구의 함수가 가짜 장표 TSV 로 만든 것) ──
  const core = loadToolCore();
  const P_TSV = readFileSync(join(FIX_DIR, 'projects.tsv'), 'utf8'), C_TSV = readFileSync(join(FIX_DIR, 'customers.tsv'), 'utf8');
  const pasteP = toolPaste(core, P_TSV, C_TSV);
  const objs = decodePaste(pasteP);
  const sheet = objs.filter((x) => x.t === 'p');
  if (sheet.length !== Object.keys(EXPECT_ROWS).length) throw new Error(`장표 과제 수 ${sheet.length} 가 기대 ${Object.keys(EXPECT_ROWS).length} 와 다르다(fixture 를 다시 만들었나)`);

  // ── 준비: 구조 24 + 시드 ──
  const structure = readUtf8(join(ROOT, 'db', 'deploy', 'schema-structure.sql'));
  const usersFile = join(o.companyData, '01-schema-users.sql');
  if (!existsSync(usersFile)) throw new Error(`회사 사용자 표 정의가 없다: ${usersFile} (--company-data 로 폴더를 준다)`);
  const BASE = 'zz_prf_base';
  createDb(BASE);
  must(BASE, structure, `${BASE} 에 schema-structure.sql`);
  must(BASE, readUtf8(usersFile), `${BASE} 에 01-schema-users.sql`);
  must(BASE, readUtf8(join(ROOT, 'db', 'deploy', 'schema-calendar.sql')), `${BASE} 에 schema-calendar.sql`);
  must(BASE, seedSql({ calendar: true }), `${BASE} 시드`);
  const baseDump = dumpDb(BASE);
  const copyOf = (n) => { createDb(n); must(n, baseDump, `${n} 붓기`); return n; };
  const before = projRows(BASE);
  const beforeById = Object.fromEntries(before.map((r) => [r[0], r]));

  // ── a 미리보기 ──
  if (o.only.has('a') || o.only.has('b') || o.only.has('c')) {
    const A = copyOf('zz_prf_a');
    const h0 = hashes(A);
    const ra = runTool(A, pasteP, false);
    if (o.only.has('a')) {
      check(ra.code === 0, '(a) 미리보기가 오류 없이 끝난다', `rc ${ra.code} ${lastErr(ra)}`);
      const d = diffHashes(h0, hashes(A));
      check(d.length === 0, '(a) 미리보기 뒤 모든 표 데이터(updated_at 포함)가 그대로다', d.join(', '));
      const t = tabsOf(parseXmlResults(ra.out));
      const s = t.summary || {};
      const want = { 방식: '미리보기(바꾸지 않음)', 장표_과제: '16', 구분별: '일반계약 11, 선진행 2, 사업부관리 3', 새로_넣음: '5', 바뀜: '9', 그중_다시_보임: '1', 숨김: '2', 그대로: '2',
        새_발주처: '2', 다시_보일_발주처: '2', 숨길_발주처: '2', 지금_보이는_과제: '12', 바뀐_뒤_보이는_과제: '16' };
      const bad = Object.keys(want).filter((k) => s[k] !== want[k]).map((k) => `${k} ${s[k]} 기대 ${want[k]}`);
      check(bad.length === 0, '(a) 1 요약 숫자가 기대와 같다', bad.join(', '));
      check(t.problems === undefined, '(a) 문제 줄 탭이 없다', JSON.stringify(t.problems));
      const added = (t.added || []).map((r) => `${r.엑셀_행}:${r.발주처}:${r.개발시작일 ?? ''}:${r.개발종료일 ?? ''}:${r.비고}`).join(' ');
      check(added === "8:셔마야:2024-05-01:2026-02-28: 9:불타오르는 대지:2025-02-15:2027-11-30: 12:빌지'워터:::새 발주처 16:요르드::: 19:데마시아:2024-03-01:2025-12-31:",
        '(a) 2 새로 넣을 과제: 줄, 발주처, 개발 날짜 기본값, 새 발주처 표시', added);
      const ch = (t.changed || []).map((r) => `${r.엑셀_행}:${r.칸}`).join(' ');
      check(ch === '3:계약종료일 3:상태 4:계약명 5:숨김 해제 6:구분 6:순서 7:순서 10:사업명 10:계약종료일 13:사업명 13:계약명 15:구분 15:상태 20:통상명칭',
        '(a) 3 바뀌는 과제: 바뀌는 칸마다 한 줄(대소문자만, 끝 공백만, 겹친 공백도 잡는다)', ch);
      const caseRow = (t.changed || []).find((r) => r.엑셀_행 === '13' && r.칸 === '사업명');
      check(caseRow && caseRow.지금_값 === 'ZAUN LAB UPGRADE' && caseRow.장표_값 === 'Zaun Lab Upgrade', '(a) 3 탭의 지금 값과 장표 값이 글자 그대로다', JSON.stringify(caseRow));
      const hid = (t.hidden || []).map((r) => `${r.계약명}:${r.연결된_개인_과제}:${r.과제_일정}:${r.개발_일정_그림}`).join(' ');
      check(hid === '폐기 용역:1:1:1 혼자 용역:0:0:0', '(a) 4 숨길 과제와 연결 수(개인 과제, 지우지 않은 과제 일정, 개발 일정 그림)', hid);
      const cu = (t.customers || []).map((r) => `${r.변화}:${r.발주처}`).join(' | ');
      check(cu === '새로 넣음:빌지\'워터 | 새로 넣음:슈리마 "사막" \\ 지부 | 다시 보임:자운 상회 | 다시 보임:필리오니아 | 숨김:쓰지 않는 발주처 | 숨김:옛 발주처', '(a) 5 발주처 변화', cu);
      check(t.result && /미리보기만/.test(t.result.결과) && t.result.고침 === '0', '(a) 6 결과는 미리보기 안내와 0', JSON.stringify(t.result));
    }

    // ── b 적용 ──
    if (o.only.has('b') || o.only.has('c')) {
      const rb = runTool(A, pasteP, true);
      const tb = tabsOf(parseXmlResults(rb.out));
      if (o.only.has('b')) {
        check(rb.code === 0, '(b) 적용이 오류 없이 끝난다(안전 갱신 모드 켠 채로)', `rc ${rb.code} ${lastErr(rb)}`);
        const res = tb.result || {};
        check(res.결과 === '적용했다' && res.새로_넣음 === '5' && res.고침 === '9' && res.숨김 === '2' && res.새_발주처 === '2' && res.다시_보인_발주처 === '2' && res.숨긴_발주처 === '2' && res.보이는_과제 === '16',
          '(b) 6 결과: 새로 5, 고침 9, 숨김 2, 발주처 새로 2, 다시 보임 2, 숨김 2, 보이는 과제 16', JSON.stringify(res));
        const after = projRows(A);
        const byId = Object.fromEntries(after.map((r) => [r[0], r]));
        const vis = after.filter((r) => r[14] === '1');
        const probs = [];
        for (const row of sheet) {
          const e = EXPECT_ROWS[row.line];
          const m = vis.filter((r) => r[5] === hex(row.cust.trim()) && r[7] === hex(row.cname.trim()) && r[9] === (row.sd === '미정' || row.sd === '-' ? '' : row.sd.replace(/[./]/g, '-')));
          if (m.length !== 1) { probs.push(`${row.line}행: 맞는 보이는 과제 ${m.length}개`); continue; }
          const r = m[0];
          const ed = (row.ed === '미정' || row.ed === '-') ? '' : row.ed.replace(/[./]/g, '-');
          const got = [r[2], Number(r[3]), r[4], r[6], r[8], r[10], r[11] || null, r[12] || null];
          const exp = [e[0], e[1], e[2], hex(row.pname.trim()), hex(row.common.trim()), ed, e[3], e[4]];
          if (JSON.stringify(got) !== JSON.stringify(exp)) probs.push(`${row.line}행: ${JSON.stringify(got)} 기대 ${JSON.stringify(exp)}`);
          if (e[5] !== null) {
            const b = beforeById[String(e[5])];
            if (r[0] !== String(e[5]) || r[1] !== b[1] || r[13] !== b[13]) probs.push(`${row.line}행: 있던 과제 번호, uid, 비고가 바뀌었다`);
            if (r[11] !== b[11] || r[12] !== b[12]) probs.push(`${row.line}행: 있던 과제의 개발 날짜가 바뀌었다`);
            if ((r[15] === b[15]) === e[6]) probs.push(`${row.line}행: updated_at ${e[6] ? '이 그대로다(바뀌어야 한다)' : '이 바뀌었다(그대로여야 한다)'}`);
          }
        }
        check(probs.length === 0, '(b) 장표 16줄마다 보이는 과제가 하나이고 구분, 순서, 상태, 사업명, 통상명칭, 종료일, 개발 날짜가 기대와 같으며 있던 과제의 uid, 비고, 개발 날짜는 그대로, 그대로인 행만 updated_at 그대로', probs.join(' ; '));
        check(vis.length === 16, '(b) 보이는 과제 수 = 장표 16', String(vis.length));
        check(byId['12'][14] === '0' && byId['13'][14] === '0' && byId['12'][1] === beforeById['12'][1], '(b) DB 에만 있던 보이는 과제 둘은 숨김(지우지 않음)', `${byId['12'] && byId['12'][14]} ${byId['13'] && byId['13'][14]}`);
        check(JSON.stringify(byId['14']) === JSON.stringify(beforeById['14']), '(b) 이미 숨긴 옛 과제는 행 전체(updated_at 포함)가 그대로', JSON.stringify(byId['14']));
        check(after.length === before.length + 5, '(b) 과제 행 수 = 시드 + 5(지운 행 없음)', `${after.length}`);
        const nasty = vis.find((r) => r[8] === hex('데마시아\\방패'));
        check(nasty && nasty[6] === hex('가렌의 "정의" 방패 \'두 번째\'  사업 \\ 1차') && nasty[7] === hex('방패  강화 용역') && nasty[10] === '',
          "(b) ' \" \\ 와 가운데 겹친 공백이 바이트 그대로 들어가고 - 종료일은 비었다", JSON.stringify(nasty));
        const zaun = byId['8'];
        check(zaun && zaun[6] === hex('Zaun Lab Upgrade') && zaun[7] === hex('Zaun LAB 용역'), '(b) 대소문자만 다른 사업명과 계약명도 장표 글자로 바뀐다(같은 과제로 이어짐)', JSON.stringify(zaun));
        const bilge = vis.find((r) => r[5] === hex("빌지'워터"));
        check(bilge && bilge[7] === hex('화약고 점검 용역') && bilge[8] === hex('타릭의 보석') && bilge[9] === '' && bilge[11] === '' && bilge[12] === '',
          '(b) 새 과제: 앞뒤 공백 뗀 계약명, 칸 안 줄바꿈은 공백, 미정 시작일은 비움, 개발 날짜 비움', JSON.stringify(bilge));
        const cust = q1(A, 'SELECT HEX(name), is_active FROM customer ORDER BY customer_id;').split(/\r?\n/).map((l) => l.split('\t'));
        const visC = cust.filter((c) => c[1] === '1').map((c) => c[0]).sort();
        check(JSON.stringify(visC) === JSON.stringify(EXPECT_CUSTOMERS_VISIBLE.map(hex).sort()), '(b) 보이는 발주처 = 발주처 장표 + 과제 줄의 발주처(이름 바이트 그대로)', visC.length + '곳');
        check(cust.length === SEED_CUSTOMERS.length + 2 && cust.find((c) => c[0] === hex('숨은 옛 발주처'))[1] === '0', '(b) 발주처는 지우지 않고(2곳 더함) 숨은 옛 발주처는 그대로 숨김', `${cust.length}`);
        const cuTs = q1(A, "SELECT COUNT(*) FROM customer WHERE customer_id IN (1, 2, 3, 5, 6, 7, 8, 11) AND updated_at = '2026-01-01 00:00:00.000';");
        check(cuTs === '8', '(b) 바뀌지 않은 발주처 8곳은 updated_at 그대로', cuTs);
      }
      // ── c 다시 적용 ──
      if (o.only.has('c')) {
        const h1 = hashes(A);
        const rc = runTpl(A, { paste: pasteP, apply: 1 });
        const tc = tabsOf(parseXmlResults(rc.out));
        const r = tc.result || {};
        check(rc.code === 0 && r.새로_넣음 === '0' && r.고침 === '0' && r.숨김 === '0' && r.새_발주처 === '0' && r.다시_보인_발주처 === '0' && r.숨긴_발주처 === '0',
          '(c) 같은 붙여 넣기로 다시 적용하면 바뀐 행이 0', `rc ${rc.code} ${lastErr(rc)} ${JSON.stringify(r)}`);
        const d = diffHashes(h1, hashes(A));
        check(d.length === 0, '(c) 다시 적용 뒤 모든 표 데이터(updated_at 포함)가 그대로', d.join(', '));
        const s = tc.summary || {};
        check(s.바뀜 === '0' && s.새로_넣음 === '0' && s.숨김 === '0' && s.그대로 === '16', '(c) 다시 돌린 요약: 바뀜 0, 새로 0, 숨김 0, 그대로 16', JSON.stringify(s));
      }
      dropDb(A);
    }
  }

  // ── d 멈춤 ──
  if (o.only.has('d')) {
    const D = copyOf('zz_prf_d');
    const h0 = hashes(D);
    const lines = pasteP.split(/\r?\n/).filter(Boolean);
    const mk = (rows) => rows.join('\r\n') + '\r\n';
    const body = objs.filter((x) => x.t !== 'n');
    const base = { t: 'p', no: '1', cust: '데마시아', pname: '시험 과제', cname: '[QA] 시험 용역', common: '[QA] 시험 과제', sd: '2025-01-01', ed: '2025-12-31', st: '', line: 90 };
    const withExtra = (extra) => buildPaste([...body, ...extra.map((r) => (r.t === 's' ? r : { ...base, ...r }))]);
    const massHide = () => buildPaste([body.find((x) => x.t === 'p'), ...body.filter((x) => x.t === 'c')]);
    const cases = [
      ['자리 글 남음', {}, /붙여 넣는 자리 글이 남아/],
      ['빈 붙여 넣기', { paste: '\r\n\r\n' }, /붙여 넣은 것이 없다/],
      ['깨진 JSON(엑셀이 따옴표로 감싼 칸)', { paste: mk([lines[0], excelQuoted(lines[1]), ...lines.slice(2)]) }, /붙여 넣기가 깨졌다/],
      ['줄 수 머리 없음', { paste: buildPaste(body, { noHeader: true }) }, /줄 수 머리가 없다/],
      ['글이 잘림(마지막 줄 빠짐)', { paste: mk(lines.slice(0, -1)) }, /줄 수 다름\(과제 16\/16, 소제목 2\/2, 발주처 9\/10\)/],
      ['줄 수 머리가 더 큼', { paste: buildPaste(body, { header: { p: 17 } }) }, /줄 수 다름\(과제 16\/17/],
      ['머리글만 붙인 장표(HTML 도구)', { paste: toolPaste(core, P_TSV.split('\r\n')[0] + '\r\n', C_TSV) }, /과제가 0 건/],
      ['머리글만 붙인 발주처(HTML 도구)', { paste: toolPaste(core, P_TSV, C_TSV.split('\r\n')[0] + '\r\n') }, /발주처가 0 건/],
      ['장표 안 중복', { paste: buildPaste([...body, { ...body.find((x) => x.t === 'p'), line: 99 }]) }, /장표 안에 같은 과제/, /장표 안에 같은 과제/],
      ['모르는 구분', { paste: withExtra([{ t: 's', label: '이상한 구분', line: 89 }, {}]) }, /모르는 구분/, /모르는 구분: 이상한 구분/],
      ['모르는 상태', { paste: withExtra([{ st: '보류' }]) }, /모르는 상태/, /모르는 상태: 보류/],
      ['이상한 날짜(13월)', { paste: withExtra([{ sd: '2024-13-01' }]) }, /날짜로 읽을 수 없는/, /이상한 계약시작일: 2024-13-01/],
      ['이상한 날짜(글)', { paste: withExtra([{ ed: '2024년 1월' }]) }, /날짜로 읽을 수 없는/, /이상한 계약종료일/],
      ['발주처 빈칸', { paste: withExtra([{ cust: '' }]) }, /발주처가 빈/, /발주처 빈칸/],
      ['글자 수 초과', { paste: withExtra([{ pname: '가'.repeat(201) }]) }, /글자 수가/, /글자 수 초과/],
      ['절반 넘게 숨김', { paste: massHide() }, /절반 넘게/],
    ];
    for (const [label, opts, msg, probRe] of cases) {
      const r = runTpl(D, { ...opts, apply: 1 });
      const d = diffHashes(h0, hashes(D));
      const ok = r.code !== 0 && /\b1146\b/.test(r.err) && msg.test(r.err) && d.length === 0;
      check(ok, `(d) ${label}: 중단 메시지로 멈추고(적용 모드에서도) 아무것도 바뀌지 않는다`, `rc ${r.code} ${lastErr(r, 1)} 바뀐 표 ${d.join(', ')}`);
      if (probRe) {
        const t = tabsOf(parseXmlResults(r.out));
        const txt = (t.problems || []).map((x) => `${x.엑셀_행}:${x.문제}`).join(' | ');
        check(probRe.test(txt), `(d) ${label}: 멈추기 전에 문제 줄 탭에 그 줄과 이유가 나온다`, txt || '(문제 줄 탭 없음)');
      }
    }
    //  DB 안 중복(장표 줄과 맞는 과제가 DB 에 둘)
    const D2 = copyOf('zz_prf_d2');
    must(D2, "INSERT INTO project (section_id, customer_id, project_name, contract_name, common_name, start_date, end_date, status_id, sort_no, is_active) VALUES (1, 1, '겹친 과제', '빛의 검 강화 용역 ', '', '2023-01-10', NULL, 1, NULL, 0);\n", 'DB 중복 넣기');
    const h2 = hashes(D2);
    const r2 = runTpl(D2, { paste: pasteP, apply: 1 });
    check(r2.code !== 0 && /DB 에 같은 과제가 둘 이상/i.test(r2.err) && diffHashes(h2, hashes(D2)).length === 0,
      '(d) DB 안 중복(숨긴 행과 끝 공백 계약명 포함): 중단 메시지로 멈추고 아무것도 바뀌지 않는다', `rc ${r2.code} ${lastErr(r2, 1)}`);
    dropDb(D2);
    //  절반 넘게 숨김은 @allow_mass_hide 1 이면 적용된다
    const r3 = runTpl(D, { paste: massHide(), apply: 1, allowMassHide: 1 });
    const vis3 = q1(D, 'SELECT COUNT(*) FROM project WHERE is_active = 1;');
    check(r3.code === 0 && vis3 === '1', '(d) 절반 넘게 숨김: @allow_mass_hide 1 이면 멈추지 않고 적용한다(보이는 과제 1)', `rc ${r3.code} ${lastErr(r3, 1)} 보이는 ${vis3}`);
    dropDb(D);
    //  600줄 넘는 장표(줄 수 한도 없음): 가짜 장표 16줄 뒤에 650줄을 더한 TSV 를 HTML 도구 함수로
    const D3 = copyOf('zz_prf_d3');
    const extra = Array.from({ length: 650 }, (_, i) => [String(100 + i), '데마시아', `[QA] 시험 과제 ${i + 1}`, `[QA] 시험 용역 ${i + 1}`, '', '2025. 1. 2.', '2025/12/31', '진행중'].join('\t'));
    const bigPaste = toolPaste(core, P_TSV + extra.join('\r\n') + '\r\n', C_TSV);
    const t0 = Date.now();
    const r4 = runTool(D3, bigPaste, false);
    const s4 = (tabsOf(parseXmlResults(r4.out)).summary || {});
    const sec4 = (Date.now() - t0) / 1000;
    check(r4.code === 0 && s4.장표_과제 === '666' && s4.새로_넣음 === '655', `(d) 장표 666줄(600줄 넘음)도 미리보기가 끝난다(${sec4.toFixed(1)}초)`, `rc ${r4.code} ${lastErr(r4, 1)} 장표_과제 ${s4.장표_과제} 새로 ${s4.새로_넣음}`);
    const r5 = runTool(D3, bigPaste, true);
    const vis5 = q1(D3, 'SELECT COUNT(*) FROM project WHERE is_active = 1;');
    const sd5 = q1(D3, "SELECT COUNT(*) FROM project WHERE project_name LIKE '[QA] 시험 과제 %' AND start_date = '2025-01-02' AND end_date = '2025-12-31';");
    check(r5.code === 0 && vis5 === '666' && sd5 === '650', '(d) 장표 666줄 적용: 보이는 과제 666, 2025. 1. 2. 와 2025/12/31 날짜가 들어간다', `rc ${r5.code} ${lastErr(r5, 1)} 보이는 ${vis5} 날짜 맞음 ${sd5}`);
    dropDb(D3);
  }

  // ── e 달력 표 없는 구조만 DB ──
  if (o.only.has('e')) {
    const E = 'zz_prf_e';
    createDb(E);
    must(E, structure, `${E} 에 schema-structure.sql`);
    must(E, seedSql({ calendar: false }), `${E} 시드`);
    const re = runTool(E, pasteP, false);
    const te = tabsOf(parseXmlResults(re.out));
    const hid = (te.hidden || []).map((r) => `${r.계약명}:${r.연결된_개인_과제}:${r.과제_일정}:${r.개발_일정_그림}`).join(' ');
    check(re.code === 0 && hid === '폐기 용역:null:null:null 혼자 용역:null:null:null', '(e) 달력 표가 없으면 4 숨길 과제 탭의 연결 수는 빈칸이고 미리보기는 끝난다', `rc ${re.code} ${lastErr(re, 1)} ${hid}`);
    const re2 = runTool(E, pasteP, true);
    check(re2.code === 0 && q1(E, 'SELECT COUNT(*) FROM project WHERE is_active = 1;') === '16', '(e) 구조만 DB 에서도 적용이 끝난다(보이는 과제 16)', `rc ${re2.code} ${lastErr(re2, 1)}`);
    dropDb(E);
    //  2026-12-03 서버에서 '모르는 구분' 으로 멈춤: 관리 화면에서 코드 이름을 바꾼 서버. 번호는 고정이라 번호로 찾아야 한다
    const N = 'zz_prf_e2';
    createDb(N);
    must(N, structure, `${N} 에 schema-structure.sql`);
    must(N, seedSql({ calendar: false }), `${N} 시드`);
    must(N, "UPDATE section_code SET name = CONCAT('[바꾼 이름] ', name) WHERE section_id > 0;\nUPDATE status_code SET name = CONCAT('[바꾼 이름] ', name) WHERE status_id > 0;\n", `${N} 코드 이름 바꾸기`);
    const rn = runTool(N, pasteP, true);
    const secs = q1(N, "SELECT GROUP_CONCAT(CONCAT(section_id, ':', n) ORDER BY section_id) FROM (SELECT section_id, COUNT(*) n FROM project WHERE is_active = 1 GROUP BY section_id) g;");
    const sts = q1(N, "SELECT COUNT(*) FROM project WHERE is_active = 1 AND status_id IS NULL;");
    check(rn.code === 0 && q1(N, 'SELECT COUNT(*) FROM project WHERE is_active = 1;') === '16' && sts === '0',
      '(e) 코드 이름을 바꾼 서버에서도 구분과 상태를 정본 번호로 찾아 적용한다', `rc ${rn.code} ${lastErr(rn, 1)} 구분 ${secs} 상태없음 ${sts}`);
    dropDb(N);
  }
  dropDb(BASE);
  return 0;
}

function selftest() {
  const res = [];
  const t = (cond, label) => { res.push(!!cond); console.log(`  ${cond ? 'PASS' : 'FAIL'} ${label}`); };
  t(isThrowawayName('zz_prf_a') && isThrowawayName('zz_prf_base') && !isThrowawayName('taskcalendar') && !isThrowawayName('zz_prf_A') && !isThrowawayName('zz_prf_a;drop') && !isThrowawayName('taskmgr'), '일회용 DB 이름 판정');
  const d = parseArgs([]);
  t(d.host === '127.0.0.1' && d.port === '3306' && d.only.size === 5, '인자 기본값');
  let threw = false; try { parseArgs(['--password', 'x']); } catch (_) { threw = true; }
  t(threw, '비밀번호 인자는 받지 않는다');
  const tpl = readUtf8(TEMPLATE_PATH);
  const filled = fillTemplate(tpl, { paste: 'P', apply: 1, allowMassHide: 1 });
  t(filled.startsWith(SAFE) && filled.includes("SET @rows_sheet := '\nP\n';") && filled.includes('SET @apply := 1;') && filled.includes('SET @allow_mass_hide := 1;'), '틀 채우기(안전 갱신 모드 머리, 자리, @apply, @allow_mass_hide)');
  const core = loadToolCore();
  const paste = toolPaste(core, readFileSync(join(FIX_DIR, 'projects.tsv'), 'utf8'), readFileSync(join(FIX_DIR, 'customers.tsv'), 'utf8'));
  t(SAFE + core.buildSql(paste, false) === fillTemplate(tpl, { paste }) && SAFE + core.buildSql(paste, true) === fillTemplate(tpl, { paste, apply: 1 }), 'HTML 도구의 SQL 이 틀 채우기와 같다(미리보기, 적용)');
  const objs = decodePaste(paste);
  const rows = objs.filter((r) => r.t === 'p');
  const hd = objs.filter((r) => r.t === 'n');
  t(rows.length === Object.keys(EXPECT_ROWS).length && rows.every((r) => EXPECT_ROWS[r.line]), 'HTML 도구가 만든 과제 줄이 기대 줄과 같다');
  t(hd.length === 1 && hd[0].p === 16 && hd[0].s === 2 && hd[0].c === 10 && objs.filter((r) => r.t === 'c').length === 10, 'HTML 도구가 만든 줄 수 머리(과제 16, 소제목 2, 발주처 10)');
  const one = { t: 'p', no: '1', cust: "a'b", pname: 'x"y\\z', cname: 'c', common: '', sd: '', ed: '', st: '', line: 5 };
  const ln = buildPaste([one]);
  const back = decodePaste(ln);
  t(back.length === 2 && JSON.stringify(back[1]) === JSON.stringify(one) && back[0].p === 1, 'JS 붙여 넣기 글이 SQL 이 읽는 대로 풀린다(머리 포함)');
  let bad = false; try { decodePaste(excelQuoted(ln)); } catch (_) { bad = true; }
  t(bad, '엑셀이 따옴표로 감싼 줄은 JSON 이 아니다');
  const x = parseXmlResults('<?xml version="1.0"?>\n<resultset statement="SELECT 1 AS 방식" xmlns:xsi="x">\n  <row>\n\t<field name="방식">a &amp; b</field>\n\t<field name="n" xsi:nil="true" />\n  </row>\n</resultset>\n<resultset statement="EXECUTE _g" xmlns:xsi="x">\n</resultset>\n');
  t(x.length === 2 && x[0].rows[0].방식 === 'a & b' && x[0].rows[0].n === null && x[1].rows.length === 0, 'mysql --xml 결과 읽기');
  const bads = res.filter((v) => !v).length;
  console.log(bads ? `결과: FAIL (실패 ${bads}건)` : `결과: PASS (${res.length}건)`);
  return bads ? 1 : 0;
}

async function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`X 인자: ${e.message}`); return 2; }
  if (o.selftest) { try { return selftest(); } catch (e) { console.error(`X ${e.message}`); return 2; } }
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
  const dropDb = (n) => { if (isThrowawayName(n)) { if (o.keep) return; run(null, `DROP DATABASE IF EXISTS \`${n}\`;\n`); made.delete(n); } };
  let code;
  try {
    code = await body(o, { run, must, dumpDb, pass, fail, check, note, createDb, dropDb });
  } catch (e) {
    console.error(`X ${e.message}`);
    code = 2;
  } finally {
    if (!o.keep) for (const n of [...made]) dropDb(n);
    else if (made.size) console.log(`남긴 일회용 DB(--keep): ${[...made].join(', ')}`);
  }
  const bad = results.filter((x) => !x).length;
  if (code === 0 && bad) code = 1;
  console.log(code === 0 ? `결과: PASS (${results.length}건)` : `결과: FAIL (실패 ${bad}건${code === 2 ? ', 준비 실패' : ''})`);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c));
