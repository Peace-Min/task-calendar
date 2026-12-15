#!/usr/bin/env node
/* =====================================================================================
 * tests/loop-ui-integrity.mjs — 라이브 위젯 루프 UI 정합성 테스트(실배포 전 게이트)
 *
 * ★ 이 파일은 `node tests/run-tests.mjs`의 기본 스위트에 포함되지 않는다.
 *   러너는 `readdirSync(tests).filter(f => f.endsWith('.test.mjs'))`로만 수집하므로
 *   확장자를 `.mjs`(≠ `.test.mjs`)로 둔 것만으로 자동수집에서 빠진다(러너 수정 없음).
 *
 * 무엇을 하나:
 *   이미 떠 있는 위젯(TC_DEBUG_PORT=9222)에 CDP로 붙어 **실제 DOM을 클릭·입력**해
 *   구분/상태 코드값(#codeModal)과 발주처(#customerModal)를 무작위 시퀀스로 반복 편집하고,
 *   매 조작 뒤 MySQL을 직접 조회해 정합성 불변식(I1~I8)을 검사한다.
 *   v13(docs/CODE-TABLE-IDS.md): 코드표와 과제 참조는 번호(id)로 본다. 끝에서 구분 2, 상태 2 를 따로 본다(P).
 *   2026-10-26(PROJECT-ADMIN-UX §1.4): 그 둘의 보호(숨김, 영구 삭제 거부)와 묶인 규칙(선진행 잠금, 진행중만)을 지웠다.
 *     P 는 이제 '다른 코드와 똑같이 숨기고 되살릴 수 있고, 이름을 바꿔도 남은 동작(상태 색)만 번호를 따른다'를 본다.
 *   중간중간 DB 계정을 잠가 온라인→오프라인→온라인 전환(시나리오 A/B/C)을 주입한다.
 *
 * 전제(이 스크립트가 하지 않는 것):
 *   · 위젯 실행/종료를 하지 않는다. 9222에 이미 붙어 있어야 한다(없으면 친절한 에러로 종료).
 *   · 로그인을 대신하지 않는다. 시작 시 로그인 상태(currentUser)인지 **확인만** 하고 아니면 중단.
 * · 편집 권한은 호스트가 쓰기 요청 시점에 app_user.edit_role로 판정한다(USER-LOGIN §3.3) —
 *   그래서 이 테스트는 **edit_role이 editor/admin인 계정으로 로그인된 위젯**에 붙어야 한다.
 *   · DB 데이터를 스스로 복원하지 않는다(운영자가 스냅샷 보유). 단 **자기가 건 ACCOUNT LOCK은 반드시 푼다**.
 *
 * 실행:
 *   node tests/loop-ui-integrity.mjs                       # 기본 60조작, 고정 시드
 *   node tests/loop-ui-integrity.mjs --ops=120 --seed=42
 *   node tests/loop-ui-integrity.mjs --selfcheck           # 위젯 없이 DB 계층/불변식 계산만 점검(읽기 전용)
 *   node tests/loop-ui-integrity.mjs --no-offline          # 오프라인 시나리오 생략(계정 잠금 권한 없을 때)
 *
 * 종료코드: 위반 0 → 0, 아니면 1.
 *
 * ★ 2026-12-15 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.8)에서 코드만 읽고 고쳤다. 실위젯으로 돌려 보지 못했다.
 *   관리 화면(구분, 상태, 발주처, 휴지통, 구성원 편집)은 이제 관리 창 문서(web/admin.html?win=admin, core + admin)에만 있다.
 *   메인 창 문서에는 #codeModal, #customerModal, #offCodeMgr 등이 없다. 그래서 이 루프는 두 창에 붙는다:
 *     cdp     = 관리 창. 코드값, 발주처, 휴지통, 구성원 편집 조작과 판정(전에 메인 창에서 하던 것)은 여기서 한다.
 *     mainCdp = 메인 창. 관리 창을 여는 입구(openAdminHub), 구성원 보기(#membersModal), 관계 고르기의 #rlpStChecks 를 본다.
 *   관리 창은 관리자에게만 열린다. 열리지 않으면 판정 없음(exit 2)이다(editor 계정으로는 이제 관리 화면 자체가 없다).
 *   관리 창에는 설정 창의 '지금 새로고침'(#dbReload)이 없다. forceReload 는 그 단추가 보내는 명령(loadProjects)을 관리 창에서 보낸다.
 *   드롭다운 소스 판정(I6)은 편집한 창(관리 창)의 것을 본다(전에도 편집한 창의 것이었다). 메인 창 전파는 보지 않는다.
 * ===================================================================================== */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAdminWinUrl, isMainWinUrl, openAdminWindow, ADMIN_HUB_OPEN_JS, HIDE_HUB_JS, closeAdminWindow } from './loop-adminwin.mjs';

/* ────────────────────────────── 0. 설정·인자 ────────────────────────────── */

// ★ 자격증명은 소스에 박지 않는다 — 이 파일은 커밋된다.
//   DB 관리자(DDL/계정잠금 권한) 비번은 환경변수로만 받는다. 없으면 실행을 거부한다.
//     PowerShell:  $env:TC_TEST_DB_ADMIN_PW = '...'
//     bash:        export TC_TEST_DB_ADMIN_PW='...'
//   앱 계정 기본값은 배포 구성(widget/DeployConfig.cs)에 이미 공개된 값이라 기본값을 두되, 역시 환경변수로 덮을 수 있다.
const DEFAULTS = {
  port: 9222,
  ops: 60,
  seed: 20260727,
  mysql: process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe',
  dbHost: '127.0.0.1',
  dbPort: 3306,
  dbName: process.env.TC_TEST_DB_NAME || 'taskcalendar',
  adminUser: process.env.TC_TEST_DB_ADMIN_USER || 'root',
  adminPw: process.env.TC_TEST_DB_ADMIN_PW || '',     // ← 비밀. 소스에 기본값 없음
  appUser: process.env.TC_TEST_APP_USER || 'taskmgr_app',
  appPw: process.env.TC_TEST_APP_PW || 'taskmgr1234', // 배포 구성 공개 기본값
  appHostPattern: '%',      // mysql.user의 host — ALTER USER 'app'@'<이 값>'
};

function parseArgs(argv) {
  const o = { ...DEFAULTS, selfcheck: false, offline: true, verbose: false };
  for (const a of argv) {
    let m;
    if ((m = /^--ops=(\d+)$/.exec(a))) o.ops = Number(m[1]);
    else if ((m = /^--seed=(-?\d+)$/.exec(a))) o.seed = Number(m[1]);
    else if ((m = /^--port=(\d+)$/.exec(a))) o.port = Number(m[1]);
    else if ((m = /^--mysql=(.+)$/.exec(a))) o.mysql = m[1];
    else if ((m = /^--db-host=(.+)$/.exec(a))) o.dbHost = m[1];
    else if ((m = /^--db-port=(\d+)$/.exec(a))) o.dbPort = Number(m[1]);
    else if (a === '--selfcheck') o.selfcheck = true;
    else if (a === '--no-offline') o.offline = false;
    else if (a === '--verbose' || a === '-v') o.verbose = true;
    else if ((m = /^--admin-user=(.+)$/.exec(a))) o.adminUser = m[1];
    else if ((m = /^--db-name=(.+)$/.exec(a))) o.dbName = m[1];
    else if (a === '--help' || a === '-h') { printHelp(); process.exit(0); }
    else { console.error('알 수 없는 인자: ' + a); printHelp(); process.exit(2); }
  }
  // 자격증명은 환경변수로만 — 소스/명령행(프로세스 목록 노출)에 비번을 두지 않는다.
  if (!o.adminPw) {
    console.error('[중단] DB 관리자 비밀번호가 없습니다. 환경변수 TC_TEST_DB_ADMIN_PW 로 지정하세요.');
    console.error("        PowerShell:  $env:TC_TEST_DB_ADMIN_PW = '<비번>'");
    console.error("        bash:        export TC_TEST_DB_ADMIN_PW='<비번>'");
    console.error('        계정명 기본값은 root — 다르면 TC_TEST_DB_ADMIN_USER 또는 --admin-user= 로 지정.');
    process.exit(2);
  }
  return o;
}
function printHelp() {
  console.log(`사용법: node tests/loop-ui-integrity.mjs [옵션]
  --ops=N          조작 횟수(기본 ${DEFAULTS.ops})
  --seed=N         RNG 시드(기본 ${DEFAULTS.seed}) — 같은 시드+ops면 같은 시퀀스
  --port=N         CDP 포트(기본 ${DEFAULTS.port})
  --mysql=PATH     mysql.exe 경로
  --db-host/--db-port
  --no-offline     오프라인 시나리오(A/B/C) 생략
  --selfcheck      위젯 없이 DB 계층만 읽기 전용 점검
  -v, --verbose    조작별 상세 로그`);
}

const OPT = parseArgs(process.argv.slice(2));

/* ────────────────────────────── 1. 로그·위반 기록 ────────────────────────────── */

const T0 = Date.now();
const el = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's';
const log = (...a) => console.log(el(), ...a);
const vlog = (...a) => { if (OPT.verbose) console.log(el(), '   ·', ...a); };

/** 위반 누적 — {inv, op, phase, desc, detail} */
const violations = [];
let curOp = 0, curPhase = 'init';
function violate(inv, desc, detail) {
  const v = { inv, op: curOp, phase: curPhase, seed: OPT.seed, desc, detail };
  violations.push(v);
  console.log(el(), `  ✗ [${inv}] op#${curOp} (${curPhase}) ${desc}`);
  if (detail !== undefined) console.log('        ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1400));
  return v;
}
function ok(msg) { console.log(el(), `  ✓ ${msg}`); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ────────────────────────────── 2. 시드 고정 RNG ────────────────────────────── */
// mulberry32 — 32bit 시드 하나로 결정론적 시퀀스. 실패 재현은 --seed/--ops만 맞추면 된다.
function mulberry32(a) {
  let s = a >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(OPT.seed);
const rint = (n) => Math.floor(rnd() * n);
const pick = (arr) => arr[rint(arr.length)];
/** 가중 선택 — [[weight, value], ...] */
function pickWeighted(pairs) {
  const total = pairs.reduce((a, p) => a + p[0], 0);
  let r = rnd() * total;
  for (const [w, v] of pairs) { r -= w; if (r <= 0) return v; }
  return pairs[pairs.length - 1][1];
}

/* ────────────────────────────── 3. MySQL 계층 ────────────────────────────── */
// 드라이버 설치 금지 → mysql.exe를 child_process로. **SQL은 stdin(UTF-8 바이트)** 으로 넘긴다.
// (argv로 넘기면 Windows ANSI 코드페이지 변환에 한글이 깨진다 — stdin은 안전.)

const MYSQL = OPT.mysql;

function mysqlRun(sql, { user = OPT.adminUser, pw = OPT.adminPw, db = OPT.dbName, timeout = 30000 } = {}) {
  const args = [
    `-u${user}`, `-p${pw}`, `-h${OPT.dbHost}`, `-P${OPT.dbPort}`,
    '--default-character-set=utf8mb4', '-N', '-B', '--connect-timeout=5',
  ];
  if (db) args.push('-D', db);
  const r = spawnSync(MYSQL, args, {
    input: Buffer.from(sql, 'utf8'), maxBuffer: 64 * 1024 * 1024, timeout, windowsHide: true,
  });
  if (r.error) return { ok: false, status: -1, out: '', err: String(r.error.message), errno: null };
  const out = (r.stdout || Buffer.alloc(0)).toString('utf8');
  const err = (r.stderr || Buffer.alloc(0)).toString('utf8');
  const m = /ERROR (\d+)/.exec(err);
  return { ok: r.status === 0, status: r.status, out, err, errno: m ? Number(m[1]) : null };
}

/** -B(batch) 출력의 이스케이프 복원: \t \n \r \0 \\ */
function unesc(s) {
  if (s.indexOf('\\') < 0) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\' || i === s.length - 1) { out += s[i]; continue; }
    const c = s[++i];
    out += c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : c === '0' ? '\0' : c;
  }
  return out;
}
/** 배치 출력 → 행 배열(탭 분리, 이스케이프 복원). 빈 줄 제거. */
function rows(out) {
  return out.split(/\r?\n/).filter((l) => l.length > 0).map((l) => l.split('\t').map(unesc));
}

function mustQuery(sql, what) {
  const r = mysqlRun(sql);
  if (!r.ok) throw new Error(`MySQL 조회 실패(${what}): ${r.err.trim().split('\n').filter((l) => !/Warning/.test(l)).join(' ')}`);
  return rows(r.out);
}

/* ── 전체 스냅샷 — 앱과 **동일한 ORDER BY**로 뽑아 UI 비교에 JS 콜레이션이 끼지 않게 한다 ──
 *   C: customer            ORDER BY is_active DESC, name        (LoadCustomersFullJsonAsync)
 *   S: section_code        ORDER BY is_active DESC, sort_order, name  (LoadCodesFullJsonAsync)
 *   T: status_code         동일
 *   P: project             ORDER BY uid (해시·불변식용)
 *   컬럼 수를 7로 통일해 한 배치에서 태그로 구분 파싱한다.
 *   ★ v13(docs/CODE-TABLE-IDS.md): 코드표 셋은 번호(id)가 열쇠이고 과제는 번호로 참조한다. 이름은 표시용이다.
 *     그래서 행마다 id 를 같이 뽑고, 과제 참조는 section_id/status_id/customer_id 로 본다. */
const SNAP_SQL = `
SELECT 'C', CAST(customer_id AS CHAR), name, CAST(is_active AS CHAR), '', '', '' FROM customer ORDER BY is_active DESC, name;
SELECT 'S', CAST(section_id AS CHAR), name, CAST(is_active AS CHAR), CAST(sort_order AS CHAR), '', '' FROM section_code ORDER BY is_active DESC, sort_order, name;
SELECT 'T', CAST(status_id AS CHAR), name, CAST(is_active AS CHAR), CAST(sort_order AS CHAR), '', '' FROM status_code ORDER BY is_active DESC, sort_order, name;
SELECT 'P', uid, CAST(is_active AS CHAR), CAST(section_id AS CHAR), IFNULL(CAST(status_id AS CHAR),''), CAST(status_id IS NULL AS CHAR), CAST(customer_id AS CHAR) FROM project ORDER BY uid;
`;

function snapshot() {
  const rs = mustQuery(SNAP_SQL, 'snapshot');
  const snap = { customers: [], sections: [], statuses: [], projects: [] };
  for (const c of rs) {
    const tag = c[0];
    if (tag === 'C') snap.customers.push({ id: Number(c[1]), name: c[2], active: c[3] === '1' });
    else if (tag === 'S') snap.sections.push({ id: Number(c[1]), name: c[2], active: c[3] === '1', sort: Number(c[4]) });
    else if (tag === 'T') snap.statuses.push({ id: Number(c[1]), name: c[2], active: c[3] === '1', sort: Number(c[4]) });
    else if (tag === 'P') snap.projects.push({ uid: c[1], active: c[2] === '1', sectionId: Number(c[3]), statusId: c[5] === '1' ? null : Number(c[4]), customerId: Number(c[6]) });
  }
  snap.hash = snapHash(snap);
  return snap;
}
/** 정렬 무관 해시(코드포인트 정렬로 정규화) — 오프라인 구간 '비트 단위 불변' 비교용 */
function snapHash(s) {
  const norm = {
    customers: s.customers.map((x) => [x.id, x.name, x.active]).sort(cmpArr),
    sections: s.sections.map((x) => [x.id, x.name, x.active, x.sort]).sort(cmpArr),
    statuses: s.statuses.map((x) => [x.id, x.name, x.active, x.sort]).sort(cmpArr),
    projects: s.projects.map((x) => [x.uid, x.active, x.sectionId, x.statusId, x.customerId]).sort(cmpArr),
  };
  return createHash('sha256').update(JSON.stringify(norm)).digest('hex').slice(0, 16);
}
const cmpArr = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);

/** 스냅샷의 코드/발주처 리스트 접근자 */
const listOf = (snap, table) => (table === 'section_code' ? snap.sections : table === 'status_code' ? snap.statuses : snap.customers);
const findRow = (snap, table, name) => listOf(snap, table).find((x) => x.name === name) || null;
const findRowById = (snap, table, id) => listOf(snap, table).find((x) => x.id === Number(id)) || null;
/** 앱의 드롭다운 소스와 같은 순서(활성만, sort_order·name) */
const activeIds = (snap, table) => listOf(snap, table).filter((x) => x.active).map((x) => x.id);
/** 과제가 코드표를 가리키는 열(번호) */
const projKeyOf = (table) => (table === 'section_code' ? 'sectionId' : table === 'status_code' ? 'statusId' : 'customerId');
/** 표마다 번호 열 이름(SQL) */
const idColOf = (table) => (table === 'section_code' ? 'section_id' : table === 'status_code' ? 'status_id' : 'customer_id');
/* 구분 2(선진행), 상태 2(종료). 2026-10-26(PROJECT-ADMIN-UX §1.4)부터 앱은 이 둘을 따로 막지 않는다(숨김, 영구 삭제 모두 허용).
 * 그래도 무작위 조작과 I7 은 이 둘을 숨기거나 지울 후보로 고르지 않는다: 끝의 P 구간이 둘을 활성으로 찾아 숨김 왕복을 직접 하고,
 * 개발 DB 의 시드 행(선진행, 종료)을 시험이 잃거나 숨긴 채 남기지 않게 하려는 것이다(앱의 규칙이 아니라 시험의 몸가짐). 발주처는 해당 없음. */
const SEED_KEEP_ID = { section_code: 2, status_code: 2 };
const isSeedKeep = (table, id) => SEED_KEEP_ID[table] != null && Number(id) === SEED_KEEP_ID[table];
/* 옛 보호 문장(2026-10-26 에 지움)의 공통 꼬리. 호스트 회신에 다시 보이면 보호가 되살아난 것이다. */
const OLD_PROTECT_RE = /숨기거나 지울 수 없습니다/;
/* P 구간이 숨긴 시드 행 [{table, id, sort}]. 되살리기 전에 죽으면 종료 정리(sweepTemp 5)가 되살린다. */
let __pHidden = [];

/* ── 직원 명부 스냅샷(USER-ADMIN §8-8) ────────────────────────────────────────
 *  ★ 위 snapshot() 에 합치지 않는다. 그 해시는 오프라인 구간의 '비트 단위 불변' 비교에 쓰이는데,
 *    거기에 app_user 를 끼워 넣으면 이 판에서 새로 생긴 조작이 옛 시나리오 A/B/C 의 판정을
 *    바꿔 버린다(무엇이 왜 깨졌는지 알 수 없게 된다). 관심사가 다르면 스냅샷도 따로 둔다.
 *  ★ ORDER BY 는 **앱의 「구성원 편집」 조회(flatOrder)와 글자까지 같다**(ProjectDb.LoadMembersJsonAsync · §5.3).
 *    2026-09-10 — 편집 화면은 팀과 무관한 전사 서열이라 소속을 첫 키로 두지 않는다. 이 스냅샷은 그 화면(#uaList)과 비교한다.
 *    U2(소속 안 단조)는 JS 에서 소속별로 묶어 보므로 순서가 전사 서열이어도 그대로 성립한다.
 *    다르면 '화면 순서 = DB 순서' 불변식이 JS 콜레이션 차이로 가짜 실패를 낸다.                */
const USER_SNAP_SQL = `
SELECT u.user_id, u.login_id, u.name, IFNULL(o.name,'') AS org, CAST(u.is_active AS CHAR),
       IFNULL(CAST(u.sort_order AS CHAR),''), u.edit_role
  FROM app_user u LEFT JOIN org_unit o ON o.org_id = u.org_id
 ORDER BY u.sort_order IS NULL, u.sort_order, u.name;
`;
function userSnapshot() {
  const rs = mustQuery(USER_SNAP_SQL, 'user snapshot');
  return rs.map((c) => ({
    uid: Number(c[0]), loginId: c[1], name: c[2], org: c[3],
    active: c[4] === '1', sort: c[5] === '' ? null : Number(c[5]), role: c[6],
  }));
}
const isTempUser = (s) => /^zzU\d+_/.test(s || '');

/** 불변식 U1~U4 — 매 조작 뒤에 돈다(USER-ADMIN §8-8).
 *  U1 활성 관리자 ≥ 1  — 이게 0 이 되는 순간 "앱에서만 관리한다"는 요구가 깨진다(DB 로 가야 푼다).
 *  U2 sort_order 가 소속 안에서 단조 — 앱이 전량 재작성하므로 겹치거나 뒤집히면 재작성이 샌 것이다.
 *     활성 직원만 본다(퇴사자의 옛 숫자는 순서 저장이 건드리지 않는다, USER-ADMIN §11-29).
 *  U3 퇴사자가 명부 화면에 없다(「퇴사자 보기」가 꺼져 있을 때).
 *  U4 화면 순서 = DB 순서 — 화면이 다시 정렬하지 않는다는 계약의 실측판(§5.3).
 *  U6 「구성원 보기」에는 편집 컨트롤이 0 — **관리자에게도** 없다(2026-09-10 사용자 결정).
 *     같은 번호로 「구성원 편집」의 **자리 계약**도 본다: 행은 [편집]·▲▼ 뿐이고(퇴사·복구는 폼 하단),
 *     「＋ 직원 등록」은 상단 막대가 아니라 하단(#uaFoot)에 있다.
 *     invUsers 가 아니라 phaseUserAdmin 이 시작할 때 한 번 본다(조작마다 볼 값이 아니다).      */
function invUsers(users, screenRows, opts = {}) {
  const admins = users.filter((u) => u.role === 'admin' && u.active);
  if (admins.length < 1) violate('U1', '활성 관리자가 0명이다 — 앱에서 권한을 되돌릴 길이 사라졌다(DB 직접 조작 필요)');

  //  ★ U2 는 **활성 직원만** 본다(2026-12-15). 순서 저장은 받은 목록(활성)만 10, 20, 30 으로 다시 쓰고
  //    목록 밖 퇴사자의 옛 숫자는 손대지 않는다. 그 숫자는 복구될 때 NULL 이 된다(USER-ADMIN §11-29, R3).
  //    그래서 퇴사자가 있는 소속에서는 퇴사자의 옛 숫자와 새 서열이 같아질 수 있고, 그건 결함이 아니다.
  //    (가짜 명부 db/dummy-company-data 의 퇴사자 15 가 시험3팀에 있어 처음 드러났다.)
  const byOrg = new Map();
  for (const u of users) {
    if (!u.active) continue;
    if (!byOrg.has(u.org)) byOrg.set(u.org, []);
    byOrg.get(u.org).push(u);
  }
  for (const [org, list] of byOrg) {
    let prev = -1, seenNull = false;
    for (const u of list) {
      if (u.sort === null) { seenNull = true; continue; }
      if (seenNull) { violate('U2', `소속 '${org}': NULL 뒤에 값이 있는 사람이 나왔다(NULL 은 맨 뒤여야 한다)`, u.loginId); break; }
      if (u.sort <= prev) { violate('U2', `소속 '${org}': sort_order 가 단조가 아니다(${prev} → ${u.sort})`, u.loginId); break; }
      prev = u.sort;
    }
  }

  if (!screenRows) return;
  const shown = screenRows.map((r) => r.uid).filter((n) => n > 0);
  if (!opts.includeInactive) {
    const offOnScreen = users.filter((u) => !u.active && shown.includes(u.uid));
    if (offOnScreen.length) violate('U3', `퇴사자가 명부에 남아 있다 ${offOnScreen.length}명`, offOnScreen.map((u) => u.loginId));
  }
  if (shown.length) {
    const expect = users.filter((u) => (opts.includeInactive ? true : u.active)).map((u) => u.uid);
    if (JSON.stringify(shown) !== JSON.stringify(expect)) {
      violate('U4', '화면 명부 순서가 DB 순서와 다르다 — 화면이 다시 정렬하고 있다(§5.3)',
        { screen: shown.slice(0, 12), db: expect.slice(0, 12) });
    }
  }
}

/* ────────────────────────────── 4. 오프라인 제어 ────────────────────────────── */
// LOCK → (있으면) KILL → 앱 계정 접속 시도로 **실제 차단 확인**. 풀은 Pooling=false지만
// 조작 직전에 새 커넥션이 열려 있을 수 있으므로 KILL은 방어적으로(0개여도 정상 진행).

let offlineActive = false;

function appProbe() {
  const r = mysqlRun('SELECT 1;', { user: OPT.appUser, pw: OPT.appPw, timeout: 15000 });
  return { connected: r.ok, errno: r.errno, err: r.err.trim() };
}
function killAppSessions() {
  const ids = mustQuery(`SELECT id FROM information_schema.PROCESSLIST WHERE user='${OPT.appUser}';`, 'processlist').map((r) => r[0]);
  let killed = 0;
  for (const id of ids) {
    if (!/^\d+$/.test(id)) continue;
    const r = mysqlRun(`KILL ${id};`);   // 이미 끊긴 세션이면 1094 — 무시(방어적)
    if (r.ok) killed++;
  }
  return { found: ids.length, killed };
}
function goOffline() {
  const a = mysqlRun(`ALTER USER '${OPT.appUser}'@'${OPT.appHostPattern}' ACCOUNT LOCK;`);
  if (!a.ok) throw new Error('ACCOUNT LOCK 실패(migadmin 권한 확인): ' + a.err.trim());
  offlineActive = true;
  const k = killAppSessions();
  let probe = appProbe();
  for (let i = 0; i < 3 && probe.connected; i++) { killAppSessions(); probe = appProbe(); }
  vlog(`오프라인 진입: KILL ${k.killed}/${k.found}, 앱계정 접속=${probe.connected ? '아직 됨(!)' : '차단(errno=' + probe.errno + ')'}`);
  if (probe.connected) violate('OFF', '오프라인 시뮬레이션 실패 — 잠금 후에도 앱 계정이 접속됨', probe);
  return probe;
}
function goOnline() {
  const a = mysqlRun(`ALTER USER '${OPT.appUser}'@'${OPT.appHostPattern}' ACCOUNT UNLOCK;`);
  offlineActive = false;
  if (!a.ok) { violate('OFF', 'ACCOUNT UNLOCK 실패 — 수동 복구 필요', a.err.trim()); return { connected: false }; }
  const probe = appProbe();
  vlog(`온라인 복귀: 앱계정 접속=${probe.connected}`);
  if (!probe.connected) violate('OFF', '언락 후에도 앱 계정 접속 실패', probe);
  return probe;
}
/** 비정상 종료해도 계정 잠금은 반드시 푼다(우리가 건 것만 되돌린다 — 데이터 복원 아님). */
function emergencyUnlock() {
  if (!offlineActive) return;
  try {
    spawnSync(MYSQL, [`-u${OPT.adminUser}`, `-p${OPT.adminPw}`, `-h${OPT.dbHost}`, `-P${OPT.dbPort}`, '--default-character-set=utf8mb4', '-N', '-B'],
      { input: Buffer.from(`ALTER USER '${OPT.appUser}'@'${OPT.appHostPattern}' ACCOUNT UNLOCK;`, 'utf8'), windowsHide: true });
    console.error('[cleanup] taskmgr_app ACCOUNT UNLOCK 수행');
  } catch (_) { console.error('[cleanup] UNLOCK 실패 — 수동으로 ALTER USER ... ACCOUNT UNLOCK 하세요'); }
  offlineActive = false;
}
/** 테스트가 만든 임시값을 걷어낸다 — 어느 경로로 끝나든(정상·예외·신호), 그리고 **시작할 때 먼저**.
 *  ★ 2026-09-07 실측: 정리가 I7(phaseHardDelete) 단계 안에만 있어서, 거기 닿기 전에 죽으면
 *    zzC/zzT 행이 그대로 남았다(개발 DB 에 18건 누적 — 09-03~09-07). 재현: 시작 2초 뒤 강제 종료 → 19건.
 *    강제 종료(TerminateProcess)는 어떤 핸들러도 못 받으므로, 종료 정리만으로는 부족하다 —
 *    그래서 **다음 실행이 시작할 때 이전 잔재를 먼저 걷어낸다**(선행 정리). 둘을 합쳐야 닫힌다.
 *  - `_zzR<seed>` 개명 중 죽은 행은 원래 이름으로 되돌린다(v13: project 는 번호로 참조하므로 그 행 한 줄만 바뀐다).
 *  · `zzT<seed>_*` · `zzC<seed>_*` 는 지운다. project 가 참조 중이면(FK RESTRICT/NO ACTION → 1451) 지우지 않고 보고한다.
 *  · 동기(spawnSync)라 process.on('exit') 안에서도 돈다. isTemp 는 뒤에서 선언되는 const 라(TDZ) 여기선 안 쓴다. */
function sweepTemp(reason) {
  const seed = String(OPT.seed || '');
  if (!seed || !OPT.adminPw) return;
  const report = { renamed: 0, deleted: 0, kept: [], failed: [] };
  const esc = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
  for (const table of ['section_code', 'status_code', 'customer']) {
    // 1) 개명 중 죽은 행 복원 — 접미사만 떼면 원래 이름이다
    const q = mysqlRun(`SELECT name FROM ${table} WHERE name LIKE '%\\_zzR${seed}';`);
    if (q.ok) for (const line of q.out.split(/\r?\n/).filter(Boolean)) {
      const orig = line.slice(0, line.length - ('_zzR' + seed).length);
      const u = mysqlRun(`UPDATE ${table} SET name=${esc(orig)} WHERE name=${esc(line)};`);
      if (u.ok) report.renamed++; else report.failed.push(`${table} ${line} → ${orig} (errno ${u.errno})`);
    }
    // 2) 임시 행 삭제 — 참조 중이면 남기고 보고
    const t = mysqlRun(`SELECT name FROM ${table} WHERE name LIKE 'zzT${seed}\\_%' OR name LIKE 'zzC${seed}\\_%';`);
    if (t.ok) for (const nm of t.out.split(/\r?\n/).filter(Boolean)) {
      const d = mysqlRun(`DELETE FROM ${table} WHERE name=${esc(nm)};`);
      if (d.ok) report.deleted++;
      else if (d.errno === 1451) report.kept.push(`${table} ${nm}`);
      else report.failed.push(`${table} ${nm} (errno ${d.errno})`);
    }
  }
  // 3) 직원 명부의 임시 계정(USER-ADMIN §8-8) — zzU<seed>_* 만. 실명은 절대 건드리지 않는다.
  //    ★ app_user 는 cal_* 11개 표가 RESTRICT 로 붙들고 있다. 시험이 만든 계정은 로그인한 적이
  //      없어 참조가 없지만, 혹시 생겼다면(1451) 지우지 않고 **보고**한다 — 조용히 남기면
  //      다음 실행의 U1/U4 가 이유 없이 흔들린다.
  const uq = mysqlRun(`SELECT login_id FROM app_user WHERE login_id LIKE 'zzU${seed}\\_%';`);
  if (uq.ok) for (const lid of uq.out.split(/\r?\n/).filter(Boolean)) {
    const d = mysqlRun(`DELETE FROM app_user WHERE login_id=${esc(lid)};`);
    if (d.ok) report.deleted++;
    else if (d.errno === 1451) report.kept.push(`app_user ${lid}`);
    else report.failed.push(`app_user ${lid} (errno ${d.errno})`);
  }

  // 4) 실직원 sort_order 복원(U(3) 순서 저장 뒤) — 스냅샷이 있을 때만
  report.orderRestored = 0;
  restoreOrderSnapshot(report);

  // 5) P 구간이 숨긴 시드 행(구분 2, 상태 2)을 되살린다. 숨김은 순번을 건드리지 않으므로 숨기기 전 순번 그대로 돌린다.
  //    ★ 이 실행이 숨긴 것만 기억한다(옛 DB 에서 원래 숨겨져 있던 행은 건드리지 않는다). 강제 종료면 이 기억도 사라진다.
  report.reactivated = 0;
  for (const h of __pHidden.splice(0)) {
    const u = mysqlRun(`UPDATE ${h.table} SET is_active=1, sort_order=${Number(h.sort)} WHERE ${h.idCol}=${Number(h.id)} AND is_active=0;`);
    if (u.ok) report.reactivated++; else report.failed.push(`${h.table} ${h.idCol}=${h.id} 되살리기 (errno ${u.errno})`);
  }

  // 6) 구분, 상태의 실제 행 sort_order 복원(무작위 코드순서 ▲▼ 뒤). 5) 뒤에 둬서 시작 스냅샷 값이 마지막에 이긴다.
  report.codeOrderChanged = 0;
  restoreCodeOrderSnapshot(report);

  const any = report.renamed || report.deleted || report.kept.length || report.failed.length || report.orderRestored || report.reactivated || report.codeOrderChanged;
  if (any) console.error(`[cleanup] 임시값 정리(${reason}): 개명 복원 ${report.renamed}, 삭제 ${report.deleted}, 서열 복원 ${report.orderRestored}명, 시드 되살림 ${report.reactivated}, 코드 순서 되돌림 ${report.codeOrderChanged}행`
    + (report.kept.length ? ` · 참조 중이라 남김 ${report.kept.length}: ${report.kept.join(', ')}` : '')
    + (report.failed.length ? ` · 실패 ${report.failed.length}: ${report.failed.join(', ')}` : ''));
  return report;
}
/* ── 4) 실직원 sort_order 복원(2026-09-10) — U(3) 「순서 저장」이 전원의 서열을 다시 쓴다. ────────────
 *  이 파일의 옛 정책("DB 데이터를 스스로 복원하지 않는다")대로 두면 실직원 89명의 서열이 시험이 만든 순서로
 *  남는다(실측: 소속별로 묶인 값이 개발 DB 에 남아 편집 화면이 팀별로 보였다). 시작 스냅샷(user_id → sort_order)을
 *  절대값 CASE UPDATE 로 되돌린다(idempotent). updated_at 을 명시해 ON UPDATE 발화를 막는다.               */
let __uOrderSnap = null;   // [[user_id, sort_order|'NULL'], …] — phaseUserAdmin 진입 시 1회 캡처
function captureOrderSnapshot() {
  const seed = String(OPT.seed || '');
  const q = mysqlRun(`SELECT user_id, IFNULL(sort_order,'NULL') FROM app_user WHERE login_id NOT LIKE 'zzU${seed}\_%' ORDER BY user_id;`);
  if (!q.ok) { console.error('[cleanup] sort_order 스냅샷 실패 — 순서 복원 불가(errno ' + q.errno + ')'); return; }
  __uOrderSnap = q.out.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
}
function restoreOrderSnapshot(report) {
  if (!__uOrderSnap || !__uOrderSnap.length) return;
  const cases = __uOrderSnap.map(([id, v]) => `WHEN ${Number(id)} THEN ${v === 'NULL' ? 'NULL' : Number(v)}`).join(' ');
  const ids = __uOrderSnap.map(([id]) => Number(id)).join(',');
  const u = mysqlRun(`UPDATE app_user SET sort_order = CASE user_id ${cases} ELSE sort_order END, updated_at = updated_at WHERE user_id IN (${ids});`);
  if (u.ok) report.orderRestored = __uOrderSnap.length; else report.failed.push(`sort_order 복원 (errno ${u.errno})`);
}
/* ── 6) 구분, 상태 sort_order 복원(2026-10-26). 무작위 조작의 코드순서(codeReorder)가 실제 행의 순번을 다시 쓴다.
 *  위의 직원 서열 복원이 없던 때와 같은 사고다. 실측: 실행 뒤 개발 DB 에서 구분 일반계약/사업부관리,
 *  상태 1차 납품완료/미정의 순서가 바뀐 채 남았다. 선행 정리 직후 스냅샷(번호 → sort_order)을 떠 두고
 *  절대값 CASE UPDATE 로 되돌린다(idempotent, updated_at 을 명시해 ON UPDATE 발화를 막는다).
 *  sweepTemp 안에서 돌므로 정상 종료, 예외, 신호(SIGINT 등) 어느 경로든 되돌린다.
 *  ★ 메모리에만 있어서 강제 종료(TerminateProcess)면 사라진다. 직원 서열 스냅샷과 같은 한계다.
 *  ★ 실행 중 sweepTemp 가 여러 번 돌 수 있어(직원 관리 구간 끝, 최종) 되돌린 행 수는 누적해 요약에 낸다. */
let __codeOrderSnap = null;   // { section_code: [[id, sort], ...], status_code: [...] }, main 의 선행 정리 직후 1회
const __codeOrderStat = { changed: 0, failed: [] };
const CODE_ORDER_TABLES = [['section_code', 'section_id', 'sections'], ['status_code', 'status_id', 'statuses']];
function captureCodeOrderSnapshot(snap) {
  __codeOrderSnap = {};
  for (const [table, , key] of CODE_ORDER_TABLES) __codeOrderSnap[table] = snap[key].map((x) => [x.id, x.sort]);
}
function restoreCodeOrderSnapshot(report) {
  if (!__codeOrderSnap) return;
  for (const [table, idCol] of CODE_ORDER_TABLES) {
    const list = __codeOrderSnap[table];
    if (!list || !list.length) continue;
    const cases = list.map(([id, v]) => `WHEN ${Number(id)} THEN ${Number(v)}`).join(' ');
    const ids = list.map(([id]) => Number(id)).join(',');
    // ROW_COUNT 는 값이 실제로 바뀐 행만 센다(mysql 클라이언트 기본). 0 이면 이미 시작 순서 그대로였다.
    const u = mysqlRun(`UPDATE ${table} SET sort_order = CASE ${idCol} ${cases} ELSE sort_order END, updated_at = updated_at WHERE ${idCol} IN (${ids}); SELECT ROW_COUNT();`);
    if (u.ok) {
      const n = Number(u.out.trim().split(/\r?\n/).pop()) || 0;
      report.codeOrderChanged += n;
      __codeOrderStat.changed += n;
    } else {
      report.failed.push(`${table} sort_order 복원 (errno ${u.errno})`);
      __codeOrderStat.failed.push(`${table} (errno ${u.errno})`);
    }
  }
}
let __swept = false;
function sweepOnce(reason) { if (__swept) return; __swept = true; try { sweepTemp(reason); } catch (e) { console.error('[cleanup] 임시값 정리 실패: ' + (e && e.message)); } }
process.on('exit', () => { emergencyUnlock(); sweepOnce('exit'); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { emergencyUnlock(); sweepOnce(sig); process.exit(130); });
process.on('uncaughtException', (e) => { console.error(e); emergencyUnlock(); sweepOnce('uncaughtException'); process.exit(1); });

/* ────────────────────────────── 5. CDP 클라이언트 ────────────────────────────── */
// node v24 전역 WebSocket 사용(ws 모듈 없음 · 설치 금지). Runtime.evaluate로 페이지 JS 실행.

class Cdp {
  #ws = null; #id = 0; #pending = new Map(); #handlers = new Map(); #closed = false;

  //  ★ 단계 B 셋째 걸음: kind 'admin' = 관리 창(web/admin.html?win=admin). 'main' 은 예전 고르기 그대로다.
  static async attach(port, kind = 'main') {
    let list;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(5000) });
      list = await res.json();
    } catch (e) {
      throw new Error(
        `CDP 엔드포인트(http://127.0.0.1:${port}/json)에 붙지 못했습니다.\n` +
        `  → 위젯을 TC_DEBUG_PORT=${port} 환경변수와 함께 먼저 띄운 뒤 다시 실행하세요.\n` +
        `  (이 스크립트는 위젯을 직접 실행하지 않습니다.)  원인: ${e.message}`);
    }
    if (kind === 'admin') {
      const ta = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && t.webSocketDebuggerUrl && isAdminWinUrl(t.url));
      if (!ta) throw new Error(`관리 창(?win=admin) page 타겟이 없습니다(포트 ${port}).`);
      const ca = new Cdp();
      await ca.#connect(ta.webSocketDebuggerUrl);
      ca.target = ta;
      return ca;
    }
    const pages = (Array.isArray(list) ? list : []).filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && !/peerwin=1|[?&]win=/.test(t.url || ''));   // 열람 창(?peerwin=1, WINDOW-UI §4)은 메인 창이 아니다
    if (!pages.length) throw new Error(`CDP page 타겟이 없습니다(포트 ${port}). 위젯 WebView2가 준비됐는지 확인하세요.`);
    const t = pages.find((p) => isMainWinUrl(p.url)) || pages[0];
    const c = new Cdp();
    await c.#connect(t.webSocketDebuggerUrl);
    c.target = t;
    return c;
  }

  async #connect(url) {
    const ws = new WebSocket(url);
    this.#ws = ws;
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('WebSocket 연결 시간 초과: ' + url)), 10000);
      ws.addEventListener('open', () => { clearTimeout(to); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(to); reject(new Error('WebSocket 연결 실패: ' + url)); }, { once: true });
    });
    ws.addEventListener('close', () => { this.#closed = true; });
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch (_) { return; }
      if (m.id != null) {
        const p = this.#pending.get(m.id); if (!p) return;
        this.#pending.delete(m.id); clearTimeout(p.to);
        if (m.error) p.reject(new Error(`CDP 오류(${m.error.code}): ${m.error.message}`));
        else p.resolve(m.result);
      } else if (m.method) {
        for (const h of (this.#handlers.get(m.method) || [])) { try { h(m.params); } catch (_) { } }
      }
    });
  }

  on(method, fn) { const a = this.#handlers.get(method) || []; a.push(fn); this.#handlers.set(method, a); }

  send(method, params = {}) {
    if (this.#closed) return Promise.reject(new Error('CDP 연결이 끊겼습니다(위젯 종료?)'));
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => { this.#pending.delete(id); reject(new Error('CDP 응답 시간 초과: ' + method)); }, 40000);
      this.#pending.set(id, { resolve, reject, to });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** 페이지 전역 스코프에서 식 평가. 최상위 let(dbOnline·offSections 등)도 그대로 참조된다. */
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true, replMode: false,
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      const msg = (d.exception && (d.exception.description || d.exception.value)) || d.text || '알 수 없는 예외';
      throw new Error('페이지 JS 예외: ' + String(msg).split('\n').slice(0, 2).join(' | '));
    }
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.#ws && this.#ws.close(); } catch (_) { } }
}

/* ────────────────────────────── 6. 페이지 헬퍼(__lt) 주입 ────────────────────────────── */
// 앱 코드는 건드리지 않는다. 관측(토스트 MutationObserver·에러 리스너)과 **실제 DOM 조작**만 제공.
// ★ confirmBox는 가로채지 않는다 — 확인창이 뜨면 #cfOk/#cfAlt를 실제로 클릭해서 넘긴다.

const INSTALL_JS = `(function(){
  if (window.__lt && window.__lt.v === 1) return 'already';
  var L = { v:1, toasts: [], errors: [], seq: 0 };
  window.__lt = L;

  function watchToast(id){
    var box = document.getElementById(id); if(!box) return;
    new MutationObserver(function(muts){
      for (var i=0;i<muts.length;i++){
        var an = muts[i].addedNodes;
        for (var j=0;j<an.length;j++){
          var n = an[j];
          if (!n || n.nodeType !== 1 || !n.classList || !n.classList.contains('toast')) continue;
          var kind = n.classList.contains('error') ? 'error'
                   : n.classList.contains('warn') ? 'warn'
                   : n.classList.contains('info') ? 'info' : 'success';
          var t = n.querySelector('.t-msg');
          L.toasts.push({ n: ++L.seq, kind: kind, msg: (t ? t.textContent : n.textContent) || '' });
        }
      }
    }).observe(box, { childList: true });
  }
  watchToast('toastStack'); watchToast('toastStackErr');

  window.addEventListener('error', function(e){
    L.errors.push({ type:'error', msg: String((e && e.message) || e), where: String((e&&e.filename)||'') + ':' + String((e&&e.lineno)||'') });
  });
  window.addEventListener('unhandledrejection', function(e){
    var r = e && e.reason;
    L.errors.push({ type:'unhandledrejection', msg: String((r && r.message) || r) });
  });

  L.isOpen = function(sel){ var e = document.querySelector(sel); return !!e && !e.classList.contains('hidden') && !e.classList.contains('closing'); };
  L.txt = function(sel){ var e = document.querySelector(sel); return e ? String(e.textContent||'').trim() : null; };

  /* 실제 엘리먼트 클릭 — 앱의 위임 핸들러를 그대로 탄다 */
  L.click = function(sel){
    var e = document.querySelector(sel);
    if(!e) return { ok:false, err:'요소 없음: '+sel };
    if(e.disabled) return { ok:false, err:'비활성 요소: '+sel };
    e.click();
    return { ok:true };
  };
  /* 목록 행 버튼 클릭: 속성값 비교로 찾는다(한글/특수문자 셀렉터 이스케이프 회피)
     v13: 코드값·발주처 행 버튼의 속성값은 번호(id 문자열)다. 부르는 쪽이 String(id) 를 넘긴다. */
  L.rowBtn = function(boxSel, attr, name){
    var box = document.querySelector(boxSel);
    if(!box) return { ok:false, err:'목록 없음: '+boxSel };
    var els = Array.prototype.slice.call(box.querySelectorAll('['+attr+']'));
    var el = null;
    for (var i=0;i<els.length;i++){ if (els[i].getAttribute(attr) === name){ el = els[i]; break; } }
    if(!el) return { ok:false, err:'버튼 없음: '+attr+'="'+name+'"' };
    if(el.disabled) return { ok:false, err:'버튼 비활성: '+attr+'="'+name+'"' };
    el.click();
    return { ok:true };
  };
  /* 입력칸: 값 설정 + input/change 디스패치 */
  L.setVal = function(sel, v){
    var e = document.querySelector(sel);
    if(!e) return { ok:false, err:'입력칸 없음: '+sel };
    try{ e.focus(); }catch(_){}
    e.value = v;
    e.dispatchEvent(new Event('input', { bubbles:true }));
    e.dispatchEvent(new Event('change', { bubbles:true }));
    return { ok:true, value: e.value };
  };
  /* 인라인 개명 입력칸(codeBeginRename/custBeginRename이 만든 행 안의 input)
     v13: 행은 data-id(번호 문자열)로 찾는다. 개명 모드에서 행의 안쪽만 바뀌고 data-id 는 남는다. */
  L.setRowInput = function(boxSel, id, v){
    var box = document.querySelector(boxSel);
    if(!box) return { ok:false, err:'목록 없음: '+boxSel };
    var rs = Array.prototype.slice.call(box.querySelectorAll('.cust-row'));
    var row = null;
    for (var i=0;i<rs.length;i++){ if (rs[i].getAttribute('data-id') === String(id)){ row = rs[i]; break; } }
    if(!row) return { ok:false, err:'행 없음: id='+id };
    var inp = row.querySelector('input');
    if(!inp) return { ok:false, err:'인라인 입력칸 없음(개명 모드 진입 실패): id='+id };
    try{ inp.focus(); inp.select(); }catch(_){}
    inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles:true }));
    inp.dispatchEvent(new Event('change', { bubbles:true }));
    return { ok:true };
  };
  /* 「구성원 편집」(#userAdminModal) 행 — **화면에 그려진 순서 그대로** 돌려준다(USER-ADMIN §8-8).
     ★★ 2026-09-10 결정으로 목록이 옮겨 갔다: 편집 행은 #uaList 에만 있다.
       「구성원 보기」(#mbList)에는 관리자에게도 조작 버튼이 없으므로 여기서 읽을 것이 없다.
     ★ 관리자 회신을 받았을 때만 행이 .mba-line 으로 묶이고 조작 버튼에 data-uid 가 붙는다.
       admin:false 면 그 래퍼도 버튼도 **없다**(숨김이 아니라 부재) — 그때는 빈 배열이다.
     ★ 이름이 아니라 번호(user_id)를 손잡이로 쓴다: 동명이인이 있고, 한글 셀렉터 이스케이프도 피한다. */
  L.uRows = function(){
    var box = document.getElementById('uaList'); if(!box) return [];
    var out = [], i;
    var lines = box.querySelectorAll('.mba-line');
    for (i=0;i<lines.length;i++){
      var b = lines[i].querySelector('[data-uid]');
      var nm = lines[i].querySelector('.mb-row b');
      out.push({ uid: b ? Number(b.getAttribute('data-uid')) : 0,
                 name: nm ? String(nm.textContent||'') : '',
                 off: lines[i].classList.contains('is-off') });
    }
    return out;
  };
  /* 「구성원 보기」에 편집 컨트롤이 새어 들어왔는지 세는 자 — 0 이어야 한다(관리자에게도). */
  L.mbEditControls = function(){
    var box = document.getElementById('mbList');
    return {
      lines: box ? box.querySelectorAll('.mba-line').length : 0,
      uops: box ? box.querySelectorAll('[data-uop]').length : 0,
      bar: !!document.getElementById('mbAdmin')
    };
  };
  /* 드롭다운의 n 번째 옵션 고르기 — 직급·소속은 DB 마스터라 값 목록을 시험이 알 수 없다. */
  L.pickOption = function(sel, idx){
    var e = document.querySelector(sel);
    if(!e) return { ok:false, err:'드롭다운 없음: '+sel };
    var opts = Array.prototype.filter.call(e.options, function(o){ return o.value !== ''; });
    if(!opts.length) return { ok:false, err:'고를 옵션이 없음: '+sel };
    e.value = opts[Math.min(idx, opts.length-1)].value;
    e.dispatchEvent(new Event('change', { bubbles:true }));
    return { ok:true, value: e.value };
  };
  /* (L.pickRadio 삭제 — 편집 폼의 라디오 묶음이 드롭다운이 되면서 부르는 곳이 사라졌다. 2026-09-10) */
  L.rowNames = function(boxSel){
    var box = document.querySelector(boxSel); if(!box) return [];
    return Array.prototype.slice.call(box.querySelectorAll('.cust-row')).map(function(r){ return r.getAttribute('data-name'); });
  };
  /* 행에 붙은 버튼 종류(이름변경/숨김/복구/▲▼ 가용성) — 조작 후보 선정용 */
  L.rowCaps = function(boxSel){
    var box = document.querySelector(boxSel); if(!box) return [];
    return Array.prototype.slice.call(box.querySelectorAll('.cust-row')).map(function(r){
      var g = function(a){ var b = r.querySelector('['+a+']'); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; };
      /* 2026-10-26(PROJECT-ADMIN-UX §1.4): 고정 번호 행 잠금(data-codelock)은 없어졌다. 모든 행의 [숨김]이 같은 버튼이다.
         lock 은 '옛 잠금 표식이 남았는가'를 P 구간이 보려고 그대로 센다(늘 false 여야 한다). */
      var lock = !!r.querySelector('[data-codelock]');
      return { id: r.getAttribute('data-id'), name: r.getAttribute('data-name'), hidden: r.classList.contains('hidden-cust'),
               up: g('data-codeup'), down: g('data-codedown'),
               edit: g('data-codeedit') || g('data-custedit'),
               hide: g('data-codehide') || g('data-custhide'),
               lock: lock,
               show: g('data-codeshow') || g('data-custshow') };
    });
  };

  L.state = function(){
    var s = {};
    s.host       = (typeof HOST !== 'undefined') ? !!HOST : null;
    s.loginId    = (typeof currentUser !== 'undefined' && currentUser) ? (currentUser.loginId || '') : '';
    s.dbOnline   = (typeof dbOnline !== 'undefined') ? !!dbOnline : null;
    s.catalogN   = (typeof dbCatalog !== 'undefined' && dbCatalog) ? dbCatalog.length : null;
    s.codeBusy   = (typeof codeBusy !== 'undefined') ? !!codeBusy : null;
    s.custBusy   = (typeof custBusy !== 'undefined') ? !!custBusy : null;
    s.codeKind   = (typeof codeKind !== 'undefined') ? codeKind : null;
    s.codeShowHidden = (typeof codeShowHidden !== 'undefined') ? !!codeShowHidden : null;
    s.custShowHidden = (typeof custShowHidden !== 'undefined') ? !!custShowHidden : null;
    /* v13: 드롭다운 소스는 [{id, name}] 이다. 비교가 키 순서에 흔들리지 않게 같은 모양으로 다시 만든다. */
    var idName = function(o){ return { id: Number(o && o.id), name: String((o && o.name) || '') }; };
    s.offSections = (typeof offSections !== 'undefined' && offSections) ? offSections.map(idName) : null;
    s.offStatuses = (typeof offStatuses !== 'undefined' && offStatuses) ? offStatuses.map(idName) : null;
    s.dbCustomers = (typeof dbCustomers !== 'undefined' && dbCustomers) ? dbCustomers.map(idName) : null;
    s.codeList = (typeof codeList !== 'undefined' && codeList)
      ? codeList.map(function(c){ return { id:Number(c.id), name:c.name, active:!!c.active, sort:c.sort }; }) : null;
    s.custList = (typeof custList !== 'undefined' && custList)
      ? custList.map(function(c){ return { id:Number(c.id), name:c.name, active:!!c.active }; }) : null;
    s.codeRows = L.rowNames('#codeList');
    s.custRows = L.rowNames('#custList');
    var cl = document.getElementById('codeList'), ul = document.getElementById('custList');
    s.codeListText = cl ? String(cl.textContent||'').trim().slice(0,300) : '';
    s.custListText = ul ? String(ul.textContent||'').trim().slice(0,300) : '';
    s.codeMsg = L.txt('#codeMsg'); s.custMsg = L.txt('#custMsg');
    s.codeOpen = L.isOpen('#codeModal'); s.custOpen = L.isOpen('#customerModal');
    s.confirmOpen = L.isOpen('#confirmModal');
    /* 휴지통·이름대조 확인창(docs/TRASH-DELETE §5) — 이 둘도 **모달 목록**의 일원이다.
       ★ 여기 없으면 '조작이 끝났는데 확인창이 남아 있다'가 이 시험의 눈에 보이지 않는다:
         뒤 조작은 그 확인창 위에서 클릭을 잃고, 원인은 엉뚱한 케이스에서 터진다. */
    s.trOpen = L.isOpen('#trashModal');
    s.ctOpen = L.isOpen('#confirmTypedModal');
    s.cfTitle = L.txt('#cfTitle'); s.cfMsg = L.txt('#cfMsg');
    /* 구성원 보기·구성원 편집(USER-ADMIN §8-8) — 없는 페이지(구버전)에서는 전부 null 이다.
       ★ 두 화면이 갈렸다(2026-09-10): mb* 는 보기, ua* 는 편집이다. 섞어 읽지 않는다. */
    s.mbOpen   = L.isOpen('#membersModal');
    s.uaOpen   = L.isOpen('#userAdminModal');
    s.ueOpen   = L.isOpen('#userEditModal');
    //  ★ 2026-10-02(docs/ADMIN-HUB-2.md J5) — 「사용자 정보」의 입구(#usUserAdmin · #usMembers)는 없어졌다. 같은 화면을 **함수로** 연다
    //    (openUserAdmin = 「⚙ 관리」의 구성원 항목이 부르는 그 함수 · openMembers = 남겨 둔 구성원 보기). 관리자 여부는 회신(uaAdmin)이 정한다.
    s.entryBtn = (typeof openUserAdmin === 'function');
    s.mbBusy   = (typeof __mbBusy   !== 'undefined') ? !!__mbBusy   : null;
    s.mbEdit   = L.mbEditControls();
    s.uaAdmin  = (typeof __uaAdmin  !== 'undefined') ? !!__uaAdmin  : null;
    s.uaOrder  = (typeof __uaOrder  !== 'undefined') ? !!__uaOrder  : null;
    s.uaSaving = (typeof __uaSaving !== 'undefined') ? !!__uaSaving : null;
    s.uaBusy   = (typeof __uaBusy   !== 'undefined') ? !!__uaBusy   : null;
    s.mbRows   = L.uRows();
    s.ueMsg    = L.txt('#userEdMsg');
    s.toastN = L.seq; s.errN = L.errors.length;
    s.lastToasts = L.toasts.slice(-5);
    return s;
  };
  L.toastsSince = function(n){ return L.toasts.filter(function(t){ return t.n > n; }); };
  L.errsSince = function(n){ return L.errors.slice(n); };
  return 'installed';
})()`;

/* ────────────────────────────── 7. 페이지 드라이버 ────────────────────────────── */

let cdp = null;        // 관리 창(단계 B 셋째 걸음부터. 관리 화면 조작과 판정)
let mainCdp = null;    // 메인 창(관리 창 입구, 구성원 보기, 관계 고르기)
const consoleErrors = [];   // CDP Runtime/Log 채널로 수집한 콘솔 에러(페이지 리스너와 별도)

const ev = (expr) => cdp.evaluate(expr);
const jstr = (v) => JSON.stringify(v);   // 페이지로 넘길 문자열 리터럴(한글·따옴표 안전)
const state = () => ev('__lt.state()');
//  ★ 단계 B 셋째 걸음: 메인 창에서 평가한다(구성원 보기 #membersModal, #rlpStChecks 는 메인 창 문서에만 있다).
const mev = (expr) => mainCdp.evaluate(expr);
const mstate = () => mev('__lt.state()');

async function waitFor(pred, { timeout = 25000, interval = 120, desc = '' } = {}) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    last = await state();
    if (pred(last)) return last;
    if (Date.now() - t0 > timeout) return null;
    await sleep(interval);
  }
}

/** 조작 후 '정지' 판정: 확인창 없음 + busy 아님 + 목록이 로딩중 아님 */
//  ★ uaSaving 은 직원 쓰기 왕복 중이라는 뜻이다(USER-ADMIN §8-8). 구버전 페이지에서는 null 이고,
//    !null === true 라 옛 동작이 그대로 유지된다 — 새 플래그가 옛 조작을 막지 않는다.
const isIdle = (s) =>
  !s.confirmOpen && !s.codeBusy && !s.custBusy && !s.uaSaving && !s.uaBusy && !s.mbBusy &&
  !/불러오는 중/.test(s.codeListText || '') && !/불러오는 중/.test(s.custListText || '');

/**
 * 쓰기 조작 1건 실행 — 트리거(실제 DOM 클릭) → 확인창 실버튼 클릭 → 정지 대기 → 결과(토스트) 수집.
 * opts.confirm: 'ok'(승인·기본) | 'alt'(취소)
 * opts.expectToast: 토스트가 안 뜨는 조작(UI 전용)이면 false
 */
async function doWrite(desc, triggerExpr, opts = {}) {
  const confirmChoice = opts.confirm === 'alt' ? 'alt' : 'ok';
  const expectToast = opts.expectToast !== false;
  const s0 = await state();
  const rec = { desc, outcome: 'none', toasts: [], confirm: null, denied: false, trigger: null };

  const tr = await ev(triggerExpr);
  rec.trigger = tr;
  if (!tr || tr.ok === false) { rec.outcome = 'trigger-failed'; return rec; }

  const deadline = Date.now() + (opts.timeout || 35000);
  const tTrig = Date.now();
  let settled = false;
  while (Date.now() < deadline) {
    const s = await state();

    if (s.confirmOpen) {
      if (!rec.confirm) {
        rec.confirm = { title: s.cfTitle, msg: s.cfMsg, choice: confirmChoice };
        await sleep(60);
        await ev(`__lt.click('#cf${confirmChoice === 'ok' ? 'Ok' : 'Alt'}')`);   // ★ 실제 버튼 클릭
        await sleep(150);
      }
      await sleep(100);
      continue;
    }

    const newToasts = s.toastN - s0.toastN;
    if (isIdle(s)) {
      const cancelled = rec.confirm && rec.confirm.choice === 'alt';
      if (newToasts > 0) { settled = true; break; }
      if ((!expectToast || cancelled) && Date.now() - tTrig > 900) { settled = true; break; }
    }
    await sleep(120);
  }

  rec.toasts = await ev(`__lt.toastsSince(${s0.toastN})`);
  // 권한 거부는 호스트가 쓰기 관문에서 판정해 msg로 돌려보낸다(USER-LOGIN §3.3).
  // 사전조건 위반(편집 권한 없는 계정으로 돌림)을 '그냥 실패'로 묻지 않게 따로 표시한다.
  rec.denied = (rec.toasts || []).some((t) => /편집 권한이 없습니다|비활성 처리된 계정|로그인이 필요합니다|사용자 정보가 등록되어 있지 않습니다/.test(t.msg || ''));
  rec.errs = await ev(`__lt.errsSince(${s0.errN})`);
  const kinds = rec.toasts.map((t) => t.kind);
  rec.outcome = !settled ? 'timeout'
    : kinds.includes('success') ? 'success'
      : kinds.includes('error') ? 'error'
        : kinds.includes('warn') ? 'warn' : 'none';
  if (kinds.includes('success') && (kinds.includes('error') || kinds.includes('warn'))) rec.mixed = true;
  return rec;
}

/** 조작 없이 목록/드롭다운이 DB와 수렴할 때까지 잠시 기다린다(hpost loadCodes/loadCustomers는 fire-and-forget) */
async function waitConverge(pred, ms = 3000) {
  const s = await waitFor(pred, { timeout: ms, interval: 120 });
  return s || (await state());
}

/* ────────────────────────────── 8. 기대 DB 모델 ────────────────────────────── */
// 핵심 계약: **UI가 성공이라 말하면 DB가 그만큼 바뀌어야 하고, 실패라 말하면 DB는 그대로여야 한다.**
// (시나리오 C의 '겉으로 성공, DB엔 없음'을 일반화한 검사)

function cloneSnap(s) { return JSON.parse(JSON.stringify({ customers: s.customers, sections: s.sections, statuses: s.statuses, projects: s.projects })); }

/** plan = {table, kind:'add'|'rename'|'hide'|'show'|'reorder', id, name, newName, order:[id...]}
 *  v13: 행은 번호(id)로 찾는다. 'add' 는 번호를 AUTO_INCREMENT 가 정하므로 after 에서 이름으로 찾아 채운다
 *  (after 를 안 넘기면 null 이고, 그때 해시는 비교용이 아니라 검산용이다). */
function expectAfter(before, plan, success, after) {
  const exp = cloneSnap(before);
  if (!success || !plan) { exp.hash = snapHash(exp); return exp; }
  const list = plan.table === 'section_code' ? exp.sections : plan.table === 'status_code' ? exp.statuses : exp.customers;
  const row = plan.id != null ? (list.find((x) => x.id === Number(plan.id)) || null) : null;

  if (plan.kind === 'add') {
    const maxSort = list.reduce((a, x) => Math.max(a, x.sort || 0), 0);
    const got = after ? findRow(after, plan.table, plan.name) : null;
    //  새 번호는 기존 번호와 겹치면 안 된다(겹치면 null 로 두어 해시 불일치로 드러나게 한다)
    const newId = got && !list.some((x) => x.id === got.id) ? got.id : null;
    const nu = { id: newId, name: plan.name, active: true };
    if (plan.table !== 'customer') nu.sort = maxSort + 10;      // AddCodeAsync: MAX(sort_order)+10
    list.push(nu);
  } else if (plan.kind === 'rename') {
    //  v13: 개명은 그 행 한 줄 UPDATE 다. 과제는 번호로 가리키므로 바뀌지 않는다(CASCADE 없음)
    if (row) row.name = plan.newName;
  } else if (plan.kind === 'hide') {
    if (row) row.active = false;
  } else if (plan.kind === 'show') {
    // SetCodeActiveAsync(active=true)는 sort_order를 MAX+10으로 재부여해 '맨 뒤'로 보낸다.
    // (옛 순번을 들고 복구되면 재부여된 활성 값과 겹쳐 드롭다운 순서가 불안정해지던 결함 수정 — I5)
    // 발주처(customer)는 sort_order 컬럼이 없어 해당 없음.
    if (row) {
      row.active = true;
      if (plan.table !== 'customer') {
        const maxSort = list.reduce((a, x) => Math.max(a, x.sort || 0), 0);
        row.sort = maxSort + 10;
      }
    }
  } else if (plan.kind === 'reorder') {
    plan.order.forEach((id, i) => { const r = list.find((x) => x.id === Number(id)); if (r) r.sort = (i + 1) * 10; });  // ReorderCodesAsync(번호 배열)
  }
  exp.hash = snapHash(exp);
  return exp;
}

/** 스냅샷 두 개의 차이를 사람이 읽는 형태로 */
function diffSnap(a, b) {
  const out = [];
  const key = { customers: 'id', sections: 'id', statuses: 'id', projects: 'uid' };   // v13: 코드표는 번호가 열쇠
  for (const g of ['customers', 'sections', 'statuses', 'projects']) {
    const ma = new Map(a[g].map((x) => [x[key[g]], x])), mb = new Map(b[g].map((x) => [x[key[g]], x]));
    for (const [k, v] of ma) {
      if (!mb.has(k)) out.push(`-${g}:${k}`);
      else if (JSON.stringify(v) !== JSON.stringify(mb.get(k))) out.push(`~${g}:${k} ${JSON.stringify(v)} → ${JSON.stringify(mb.get(k))}`);
    }
    for (const k of mb.keys()) if (!ma.has(k)) out.push(`+${g}:${k} ${JSON.stringify(mb.get(k))}`);
  }
  return out;
}

/* ────────────────────────────── 9. 불변식 검사 ────────────────────────────── */

let PROJECT_N0 = null;    // 시작 시점 과제 행수(기대: 14 고정)

/** I1 FK 무결성·고아 0 (v13: 번호로 본다) */
function invFk(snap) {
  const secs = new Set(snap.sections.map((x) => x.id));
  const sts = new Set(snap.statuses.map((x) => x.id));
  const cus = new Set(snap.customers.map((x) => x.id));
  const bad = [];
  for (const p of snap.projects) {
    if (!secs.has(p.sectionId)) bad.push(`uid=${p.uid} section_id=${p.sectionId} 고아`);
    if (p.statusId !== null && !sts.has(p.statusId)) bad.push(`uid=${p.uid} status_id=${p.statusId} 고아`);
    if (!cus.has(p.customerId)) bad.push(`uid=${p.uid} customer_id=${p.customerId} 고아`);
  }
  if (bad.length) violate('I1', `FK 고아 ${bad.length}건`, bad.slice(0, 10));
  return bad.length === 0;
}

/** I2 데이터 무손실 — project 행수 고정 */
function invProjectCount(snap) {
  if (PROJECT_N0 === null) return true;
  if (snap.projects.length !== PROJECT_N0) {
    violate('I2', `project 행수 변동: ${PROJECT_N0} → ${snap.projects.length} (코드/발주처 편집이 과제를 지우거나 늘렸다)`);
    return false;
  }
  return true;
}

/** I5 정렬 무결성 — 활성 코드값 sort_order 중복 없음 */
function invSortDistinct(snap) {
  let bad = false;
  for (const [label, list] of [['section_code', snap.sections], ['status_code', snap.statuses]]) {
    const act = list.filter((x) => x.active);
    const seen = new Map();
    for (const r of act) {
      if (seen.has(r.sort)) { violate('I5', `${label} 활성 sort_order 중복(${r.sort}): '${seen.get(r.sort)}' vs '${r.name}'`); bad = true; }
      seen.set(r.sort, r.name);
    }
  }
  return !bad;
}

/** 매 조작 뒤 공통 검사(I1·I2·I5) */
function invCommon(snap) {
  const a = invFk(snap), b = invProjectCount(snap), c = invSortDistinct(snap);
  return a && b && c;
}

/** I3 개명(v13): 그 번호의 행 이름만 바뀌고, 옛 이름의 행은 남지 않으며, 과제 참조는 한 줄도 바뀌지 않는다.
 *  (v12 의 CASCADE 전파 검사를 대신한다. 번호로 가리키므로 과제가 따라올 것이 없다.) */
function invRenameCascade(before, after, plan) {
  const f = projKeyOf(plan.table);
  let good = true;
  const row = findRowById(after, plan.table, plan.id);
  if (!row || row.name !== plan.newName) { violate('I3', `개명 후 ${plan.table} id=${plan.id} 의 이름이 '${plan.newName}' 이 아니다`, row); good = false; }
  if (findRow(after, plan.table, plan.name)) { violate('I3', `개명 후에도 옛 이름 '${plan.name}' 행이 남아 있다(${plan.table})`); good = false; }
  const refB = before.projects.filter((p) => p[f] === Number(plan.id)).map((p) => p.uid).join(',');
  const refA = after.projects.filter((p) => p[f] === Number(plan.id)).map((p) => p.uid).join(',');
  if (refB !== refA) { violate('I3', `개명이 과제 참조를 바꿨다(${f}=${plan.id})`, { 전: refB, 후: refA }); good = false; }
  return good;
}

/** I4 숨김 보존: 숨겨도 그 값을 쓰던 과제의 값은 그대로(NULL화, 소실 금지). v13: 번호로 본다 */
function invHidePreserve(before, after, plan) {
  const f = projKeyOf(plan.table);
  const id = Number(plan.id);
  const users = before.projects.filter((p) => p[f] === id).map((p) => p.uid);
  const map = new Map(after.projects.map((p) => [p.uid, p]));
  const lost = [];
  for (const uid of users) {
    const p = map.get(uid);
    if (!p) lost.push(`${uid}: 행 소실`);
    else if (p[f] !== id) lost.push(`${uid}: ${f} ${id} → ${JSON.stringify(p[f])}`);
  }
  if (lost.length) { violate('I4', `숨김/복구 후 참조 값 변형 ${lost.length}건 (${plan.table} id=${id} '${plan.name}')`, lost.slice(0, 8)); return false; }
  return true;
}

/** I5b 정렬 결과 일치: ▲▼ 후 활성 순서(번호)가 의도한 순서와 같은가 */
function invOrderMatches(after, plan) {
  const got = activeIds(after, plan.table);
  const want = plan.order;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    violate('I5', `정렬 결과 불일치(${plan.table})`, { 기대: want, 실제: got });
    return false;
  }
  return true;
}

/**
 * I6 UI↔DB 일치.
 *  - offSections/offStatuses = DB 활성 코드값 [{id, name}](sort_order 순)  ← LoadActiveCodeNamesJsonAsync
 *  - codeList = DB 전체 [{id, name, active, sort}](is_active DESC, sort_order, name)  ← LoadCodesFullJsonAsync
 *  - dbCustomers = DB 활성 발주처 [{id, name}](name 순), custList = 전체 [{id, name, active}]
 *  ※ 스냅샷을 DB의 ORDER BY 그대로 뽑았으므로 배열을 그대로 비교한다(JS 콜레이션 개입 없음).
 *  ※ hpost(loadCodes/loadCustomers)는 fire-and-forget이라 잠시 기다렸다 비교한다.
 */
async function invUiMatchesDb(snap, { codeOpen, custOpen, kind }) {
  let good = true;
  const idName = (x) => ({ id: x.id, name: x.name });
  const wantSec = snap.sections.filter((x) => x.active).map(idName);
  const wantSt = snap.statuses.filter((x) => x.active).map(idName);
  const wantCustAct = snap.customers.filter((x) => x.active).map(idName);
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const s = await waitConverge((x) => eq(x.offSections, wantSec) && eq(x.offStatuses, wantSt), 3500);
  if (!eq(s.offSections, wantSec)) { violate('I6', '드롭다운 소스(offSections)가 DB 활성 구분과 불일치', { UI: s.offSections, DB: wantSec }); good = false; }
  if (!eq(s.offStatuses, wantSt)) { violate('I6', '드롭다운 소스(offStatuses)가 DB 활성 상태와 불일치', { UI: s.offStatuses, DB: wantSt }); good = false; }

  if (codeOpen && s.codeOpen && s.codeList) {
    const table = (kind || s.codeKind) === 'status' ? 'status_code' : 'section_code';
    const want = listOf(snap, table).map((x) => ({ id: x.id, name: x.name, active: x.active, sort: x.sort }));
    const got = s.codeList;
    if (!eq(got, want)) { violate('I6', `관리 목록(codeList/${table})이 DB와 불일치`, { UI: got, DB: want }); good = false; }
    // 화면에 실제로 그려진 행 = 목록 중 (숨김표시 여부에 따른) 필터 결과
    const wantRows = want.filter((x) => s.codeShowHidden || x.active).map((x) => x.name);
    if (!eq(s.codeRows, wantRows)) { violate('I6', '코드 목록 DOM 행이 기대와 불일치', { DOM: s.codeRows, 기대: wantRows }); good = false; }
  }
  if (custOpen && s.custOpen && s.custList) {
    const want = snap.customers.map((x) => ({ id: x.id, name: x.name, active: x.active }));
    if (!eq(s.custList, want)) { violate('I6', '관리 목록(custList)이 DB와 불일치', { UI: s.custList, DB: want }); good = false; }
    const wantRows = want.filter((x) => s.custShowHidden || x.active).map((x) => x.name);
    if (!eq(s.custRows, wantRows)) { violate('I6', '발주처 목록 DOM 행이 기대와 불일치', { DOM: s.custRows, 기대: wantRows }); good = false; }
    const s2 = await waitConverge((x) => eq(x.dbCustomers, wantCustAct), 2000);
    if (!eq(s2.dbCustomers, wantCustAct)) { violate('I6', '발주처 드롭다운 소스(dbCustomers)가 DB 활성 발주처와 불일치', { UI: s2.dbCustomers, DB: wantCustAct }); good = false; }
  }
  return good;
}

/* ────────────────────────────── 10. 모달 진입/이탈(실제 클릭) ────────────────────────────── */

const CODE_BOX = '#codeList', CUST_BOX = '#custList';

/* 넘겨받은 모달을 그대로 보고 닫는다. 닫혔으면(원래 닫혀 있었으면) true.
 *  ★ 2026-10-26 까지는 #codeModal 이 아니면 전부 발주처 창(custOpen)을 봤다. 그래서 구성원 편집, 직원 폼,
 *    구성원 보기는 닫히지 않고 남았고, 다음 실행이 지난 실행의 명부와 켜진 퇴사자 보기로 U3, U4 를 냈다.
 *    모든 모달은 하단에 [data-close] 버튼이 있다(닫기 또는 취소). */
//  ★ 단계 B 셋째 걸음: evf 로 어느 창에서 닫을지 고른다(기본 관리 창. 메인 창의 #membersModal 은 mev).
async function closeIfOpen(modalSel, evf = ev) {
  const isOpen = () => evf(`__lt.isOpen(${jstr(modalSel)})`);
  if (!(await isOpen())) return true;
  await evf(`__lt.click(${jstr(modalSel + ' .modal-foot [data-close]')})`);
  for (const t0 = Date.now(); Date.now() - t0 < 4000; await sleep(120)) if (!(await isOpen())) return true;
  return false;
}

/** 구분·상태 관리 모달 진입 — 공식 과제 화면 **하단 줄**의 「구분·상태 관리」(#offCodeMgr)를 실제 클릭.
 *  ★ 2026-09-18 사용자 결정으로 편집 폼(#officialEditModal) 안의 '구분·상태 관리…' 링크는 없어졌다.
 *    그 링크는 offEditGuard를 지나지 않는 유일한 문이었다 — 이제 문은 이 버튼 하나이고 **가드를 지난다**
 *    (위젯·온라인). 그래서 오프라인에서는 이 헬퍼로 모달을 열 수 없다(그게 정상이다 · 시나리오 A). */
async function openCodeModal(kind) {
  let s = await state();
  if (!s.codeOpen) {
    await closeIfOpen('#customerModal');
    await ev("__lt.click('#offCodeMgr')");
    s = await waitFor((x) => x.codeOpen && !/불러오는 중/.test(x.codeListText || ''), { timeout: 25000 }) || (await state());
  }
  if (kind && s.codeKind !== kind) {
    await ev(`__lt.click('#codeTab${kind === 'status' ? 'Status' : 'Section'}')`);
    s = await waitFor((x) => x.codeKind === kind && !/불러오는 중/.test(x.codeListText || ''), { timeout: 20000 }) || (await state());
  }
  return s;
}

/** 발주처 관리 모달 진입 — 공식 과제 화면 하단 줄의 「발주처 관리」(#offCustMgr) · offEditGuard 경유.
 *  (편집 폼 안의 '발주처 관리…' 링크는 2026-09-18 에 없어졌다 — 문은 이 버튼 하나다.) */
async function openCustModal() {
  let s = await state();
  if (!s.custOpen) {
    await closeIfOpen('#codeModal');
    await ev("__lt.click('#offCustMgr')");
    s = await waitFor((x) => x.custOpen && !/불러오는 중/.test(x.custListText || ''), { timeout: 25000 }) || (await state());
  }
  return s;
}

/* ────────────────────────────── 11. 조작(op) 구현 ────────────────────────────── */

let tempSeq = 0;
const tmpCode = () => `zzT${OPT.seed}_${++tempSeq}`;          // 코드값(maxlength 50)
const tmpCust = () => `zzC${OPT.seed}_${++tempSeq}`;          // 발주처(maxlength 100)
const isTemp = (n) => /^zz[TC]\d+_/.test(n || '');
const TABLE_OF = (kind) => (kind === 'status' ? 'status_code' : 'section_code');

/** 후보 선정은 **화면에 실제로 그려진 행**에서 한다(클릭 가능한 것만) */
async function codeCaps() { return ev(`__lt.rowCaps(${jstr(CODE_BOX)})`); }
async function custCaps() { return ev(`__lt.rowCaps(${jstr(CUST_BOX)})`); }

/** 숨김표시 체크박스 — ★ 2026-10-06(docs/ADMIN-HUB-4.md 후속) 발주처·구분·상태 편집 화면에서 「숨긴 값도 표시」가 없어졌다
 *  (편집 화면은 쓰는 항목과 [숨김]뿐 · 복구는 회사 과제 휴지통). 호출부를 그대로 두려고 이름만 남긴 무동작이다 — 목록은 늘 활성만 그린다. */
async function setShowHidden(_which, _want) { return state(); }

/** 숨긴 코드값·발주처 복구 — 편집 화면에는 [복구]가 없다(ADMIN-HUB-4 후속). 공식 과제 화면 하단 줄의 「🗑 휴지통」(#offTrash)을
 *  **실클릭** → 그 탭(section · status · customer) → 그 줄의 [복구] → 확인 [복구]. doWrite 가 확인창·토스트·회신을 본다.
 *  끝나면 휴지통을 닫는다(검증은 DB·드롭다운 소스를 본다 — 편집 모달은 닫힌 채로 ctx 에 알린다). */
async function untilEv(expr, timeout = 20000) {
  const t = Date.now();
  for (;;) { if (await ev(`!!(${expr})`)) return true; if (Date.now() - t > timeout) return false; await sleep(150); }
}
async function opTrashRestore(tab, key, desc) {
  //  v13: 휴지통 줄의 data-tkey 는 코드값·발주처 모두 번호 문자열이다(trashGet 의 key)
  key = String(key);
  await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal');
  await ev("__lt.click('#offTrash')");
  if (!(await untilEv("isOverlayOpen(document.getElementById('trashModal')) && !__trBusy && __trData && __trAdmin"))) {
    return { desc, outcome: 'trigger-failed', toasts: [], trigger: { ok: false, err: '휴지통이 열리지 않았다' } };
  }
  await ev(`__lt.click('#trTabs [data-trtab="${tab}"]')`);
  await untilEv(`__trTab === ${jstr(tab)}`, 5000);
  const rec = await doWrite(desc, `(function(){ var b = [].find.call(document.querySelectorAll('#trList [data-top="restore"]'), function(x){ return x.dataset.tkey === ${jstr(key)}; });
    if(!b) return { ok:false, err:'복구 버튼 없음: ' + ${jstr(key)} }; if(b.disabled) return { ok:false, err:'복구 버튼 비활성' }; b.click(); return { ok:true }; })()`);
  await ev(`(function(){ var m = document.getElementById('trashModal'); if(m && isOverlayOpen(m)) closeModal('#trashModal'); return 1; })()`);
  await untilEv("!isOverlayOpen(document.getElementById('trashModal'))", 5000);
  return rec;
}

/* ── 코드값 조작 ──
 *  v13: 행 버튼(data-codeedit/codehide/codeup/codedown/codesave)의 값은 번호다. 이름은 로그와 기대 모델용으로만 든다. */

async function opCodeAdd(kind, name) {
  await openCodeModal(kind);
  await ev(`__lt.setVal('#codeNewName', ${jstr(name)})`);
  const rec = await doWrite(`코드추가(${kind}) '${name}'`, "__lt.click('#codeAddBtn')");
  return { rec, plan: { table: TABLE_OF(kind), kind: 'add', name } };
}

async function opCodeRename(kind, id, oldName, newName) {
  await openCodeModal(kind);
  const key = String(id);
  const begin = await ev(`__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codeedit', ${jstr(key)})`);
  if (!begin || begin.ok === false) return { rec: { desc: `코드개명 '${oldName}'(id=${key})`, outcome: 'trigger-failed', trigger: begin, toasts: [] }, plan: null };
  await sleep(80);
  const set = await ev(`__lt.setRowInput(${jstr(CODE_BOX)}, ${jstr(key)}, ${jstr(newName)})`);
  if (!set || set.ok === false) return { rec: { desc: `코드개명 '${oldName}'(id=${key})`, outcome: 'trigger-failed', trigger: set, toasts: [] }, plan: null };
  const rec = await doWrite(`코드개명(${kind}) id=${key} '${oldName}' → '${newName}'`,
    `__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codesave', ${jstr(key)})`);
  return { rec, plan: { table: TABLE_OF(kind), kind: 'rename', id: Number(id), name: oldName, newName } };
}

async function opCodeHide(kind, id, name, confirmChoice = 'ok') {
  await openCodeModal(kind);
  const rec = await doWrite(`코드숨김(${kind}) id=${id} '${name}'`,
    `__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codehide', ${jstr(String(id))})`, { confirm: confirmChoice });
  const applied = rec.outcome === 'success';
  return { rec, plan: { table: TABLE_OF(kind), kind: 'hide', id: Number(id), name }, cancelled: rec.confirm && rec.confirm.choice === 'alt' && !applied };
}

async function opCodeShow(kind, id, name) {
  //  복구는 휴지통에서(ADMIN-HUB-4 후속 — 편집 화면의 제자리 [복구]는 없어졌다)
  const rec = await opTrashRestore(kind === 'status' ? 'status' : 'section', id, `코드복구(${kind}) id=${id} '${name}' (🗑 휴지통)`);
  return { rec, plan: { table: TABLE_OF(kind), kind: 'show', id: Number(id), name } };
}

/** curActiveOrder = DB 활성 순서의 번호 배열 */
async function opCodeMove(kind, id, name, dir, curActiveOrder) {
  await openCodeModal(kind);
  const nid = Number(id);
  const i = curActiveOrder.indexOf(nid);
  const j = i + (dir === 'up' ? -1 : 1);
  if (i < 0 || j < 0 || j >= curActiveOrder.length) {
    return { rec: { desc: `코드순서(${kind}) '${name}' ${dir}`, outcome: 'trigger-failed', toasts: [], trigger: { ok: false, err: 'UI 순서와 DB 순서가 어긋남' } }, plan: null };
  }
  const order = curActiveOrder.slice();
  order[i] = order[j]; order[j] = nid;
  const rec = await doWrite(`코드순서(${kind}) id=${nid} '${name}' ${dir === 'up' ? '▲' : '▼'}`,
    `__lt.rowBtn(${jstr(CODE_BOX)}, 'data-code${dir === 'up' ? 'up' : 'down'}', ${jstr(String(nid))})`);
  return { rec, plan: { table: TABLE_OF(kind), kind: 'reorder', id: nid, name, order } };
}

/* ── 발주처 조작 ── (v13: data-custedit/custhide/custsave 의 값은 customer_id) */

async function opCustAdd(name) {
  await openCustModal();
  await ev(`__lt.setVal('#custNewName', ${jstr(name)})`);
  const rec = await doWrite(`발주처추가 '${name}'`, "__lt.click('#custAddBtn')");
  return { rec, plan: { table: 'customer', kind: 'add', name } };
}

async function opCustRename(id, oldName, newName) {
  await openCustModal();
  const key = String(id);
  const begin = await ev(`__lt.rowBtn(${jstr(CUST_BOX)}, 'data-custedit', ${jstr(key)})`);
  if (!begin || begin.ok === false) return { rec: { desc: `발주처개명 '${oldName}'(id=${key})`, outcome: 'trigger-failed', trigger: begin, toasts: [] }, plan: null };
  await sleep(80);
  const set = await ev(`__lt.setRowInput(${jstr(CUST_BOX)}, ${jstr(key)}, ${jstr(newName)})`);
  if (!set || set.ok === false) return { rec: { desc: `발주처개명 '${oldName}'(id=${key})`, outcome: 'trigger-failed', trigger: set, toasts: [] }, plan: null };
  const rec = await doWrite(`발주처개명 id=${key} '${oldName}' → '${newName}'`,
    `__lt.rowBtn(${jstr(CUST_BOX)}, 'data-custsave', ${jstr(key)})`);
  return { rec, plan: { table: 'customer', kind: 'rename', id: Number(id), name: oldName, newName } };
}

async function opCustHide(id, name, confirmChoice = 'ok') {
  await openCustModal();
  const rec = await doWrite(`발주처숨김 id=${id} '${name}'`,
    `__lt.rowBtn(${jstr(CUST_BOX)}, 'data-custhide', ${jstr(String(id))})`, { confirm: confirmChoice });
  return { rec, plan: { table: 'customer', kind: 'hide', id: Number(id), name } };
}

async function opCustShow(id, name) {
  //  복구는 휴지통에서(ADMIN-HUB-4 후속 — 편집 화면의 제자리 [복구]는 없어졌다)
  const rec = await opTrashRestore('customer', id, `발주처복구 id=${id} '${name}' (🗑 휴지통)`);
  return { rec, plan: { table: 'customer', kind: 'show', id: Number(id), name } };
}

/* ────────────────────────────── 12. 조작 결과 검증 ────────────────────────────── */

const opLog = [];   // {n, phase, desc, outcome, confirm, note}

/** 실패한 인라인 개명이 열린 채 남지 않게 취소 버튼을 실제 클릭(다음 조작 오염 방지) */
async function cancelInline(which) {
  const box = which === 'code' ? CODE_BOX : CUST_BOX;
  const attr = which === 'code' ? 'data-codecancel' : 'data-custcancel';
  const r = await ev(`__lt.rowBtn(${jstr(box)}, ${jstr(attr)}, '1')`);
  if (r && r.ok) await sleep(150);
}

/**
 * 조작 1건 검증.
 *  · UI 성공 → DB가 기대대로 정확히 바뀌었는가(+ I3/I4/I5b)
 *  · UI 실패/차단 → DB가 **전혀** 바뀌지 않았는가  ← stale-online의 부분반영 탐지
 */
async function verifyOp(before, plan, rec, ctx) {
  const after = snapshot();
  invCommon(after);

  const success = rec.outcome === 'success';
  const expected = expectAfter(before, plan, success, after);   // add 의 새 번호는 after 에서 채운다
  const changed = before.hash !== after.hash;

  if (after.hash !== expected.hash) {
    if (!success) {
      violate('DB', `UI가 '${rec.outcome}'인데 DB가 바뀌었다(부분반영 의심)`,
        { 조작: rec.desc, 토스트: rec.toasts, diff: diffSnap(before, after) });
    } else {
      violate('DB', 'UI는 성공인데 DB 변화가 기대와 다르다',
        { 조작: rec.desc, 기대차이: diffSnap(before, expected), 실제차이: diffSnap(before, after) });
    }
  } else if (success && plan && !changed && plan.kind !== 'reorder') {
    // 성공 토스트인데 DB가 그대로 = '겉으로만 성공'(시나리오 C 핵심 신호)
    violate('DB', 'UI는 성공이라 했는데 DB에 반영이 없다', { 조작: rec.desc, 토스트: rec.toasts });
  }

  if (success && plan) {
    if (plan.kind === 'rename') invRenameCascade(before, after, plan);
    if (plan.kind === 'hide' || plan.kind === 'show') invHidePreserve(before, after, plan);
    if (plan.kind === 'reorder') invOrderMatches(after, plan);
  }

  await invUiMatchesDb(after, ctx);

  if (rec.errs && rec.errs.length) violate('ERR', `조작 중 페이지 예외 ${rec.errs.length}건`, rec.errs.slice(0, 5));
  if (rec.mixed) violate('UI', '한 조작에서 성공·실패 토스트가 함께 떴다', rec.toasts);
  if (rec.denied) violate('PRE', '호스트가 쓰기를 권한 없음으로 거부했다 — 로그인 계정의 app_user.edit_role(editor/admin)을 확인하세요', rec.toasts);

  opLog.push({ n: curOp, phase: curPhase, desc: rec.desc, outcome: rec.outcome, confirm: rec.confirm ? rec.confirm.choice : null });
  vlog(`${rec.desc} → ${rec.outcome}${rec.confirm ? ' (확인창:' + rec.confirm.choice + ')' : ''}`);
  return after;
}

/* ────────────────────────────── 13. 랜덤 조작 선택·실행 ────────────────────────────── */

async function runRandomOp(before) {
  const family = pickWeighted([[6, 'code'], [4, 'cust']]);

  if (family === 'code') {
    const kind = pickWeighted([[5, 'section'], [5, 'status']]);
    const table = TABLE_OF(kind);
    await openCodeModal(kind);
    if (rnd() < 0.25) await setShowHidden('code', rnd() < 0.5);

    const dbList = listOf(before, table);
    const act = dbList.filter((x) => x.active), hid = dbList.filter((x) => !x.active);
    const activeOrder = act.map((x) => x.id);   // v13: 순서는 번호 배열(codeReorder ids)
    const caps = await codeCaps();
    //  v13: 후보는 {id, name}. 구분 2, 상태 2 는 숨김 후보에서 뺀다(앱은 허용한다. P 구간이 직접 숨기고 되살린다, SEED_KEEP_ID 주석)
    const renamable = caps.filter((c) => c.edit).map((c) => ({ id: Number(c.id), name: c.name }));
    const hideable = caps.filter((c) => c.hide && !isSeedKeep(table, c.id)).map((c) => ({ id: Number(c.id), name: c.name }));
    const movable = caps.filter((c) => c.up || c.down);

    const opts = [[3, 'add'], [1, 'addDup']];   // 「숨김표시 토글」은 없다(ADMIN-HUB-4 후속 — 편집 화면은 활성만)
    if (renamable.some((c) => isTemp(c.name))) opts.push([2, 'renameTemp']);
    if (renamable.some((c) => !isTemp(c.name))) opts.push([2, 'renameRound']);
    if (act.length > 2 && hideable.length) opts.push([2, 'hide']);
    if (act.length > 2 && hideable.length) opts.push([1, 'hideCancel']);
    if (hid.length) opts.push([3, 'show']);
    if (movable.length) opts.push([3, 'move']);
    if (act.length >= 2) opts.push([1, 'renameCollide']);
    const act2 = pickWeighted(opts);
    const ctx = { codeOpen: true, custOpen: false, kind };

    if (act2 === 'add') { const r = await opCodeAdd(kind, tmpCode()); return verifyOp(before, r.plan, r.rec, ctx); }
    if (act2 === 'addDup') {
      const dup = pick(dbList).name;
      const r = await opCodeAdd(kind, dup);
      if (r.rec.outcome === 'success') violate('NEG', `중복 코드값 '${dup}' 추가가 성공했다(PK 중복이 막히지 않음)`);
      return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
    }
    if (act2 === 'toggleHidden') {
      const s = await state();
      const rec = await doWrite(`숨김표시 토글(code, ${!s.codeShowHidden})`, "__lt.click('#codeShowHidden')", { expectToast: false });
      return verifyOp(before, null, rec, ctx);
    }
    if (act2 === 'renameTemp') {
      const from = pick(renamable.filter((c) => isTemp(c.name)));
      const r = await opCodeRename(kind, from.id, from.name, tmpCode());
      if (r.rec.outcome !== 'success') await cancelInline('code');
      return verifyOp(before, r.plan, r.rec, ctx);
    }
    if (act2 === 'renameRound') {
      // 시드 값은 반드시 왕복 — 최종 상태가 해석 가능하게(운영자 요청)
      const orig = pick(renamable.filter((c) => !isTemp(c.name)));
      const via = `${orig.name}_zzR${OPT.seed}`;
      const r1 = await opCodeRename(kind, orig.id, orig.name, via);
      if (r1.rec.outcome !== 'success') await cancelInline('code');
      const mid = await verifyOp(before, r1.plan, r1.rec, ctx);
      if (!findRow(mid, table, via)) return mid;                  // 1단계 실패 → 되돌릴 것이 없다(같은 이름 재개명 = 무토스트 정체 회피)
      const r2 = await opCodeRename(kind, orig.id, via, orig.name);
      if (r2.rec.outcome !== 'success') await cancelInline('code');
      return verifyOp(mid, r2.plan, r2.rec, ctx);
    }
    if (act2 === 'renameCollide') {
      const a = pick(act);
      const b = pick(act.filter((x) => x.id !== a.id));
      const r = await opCodeRename(kind, a.id, a.name, b.name);
      if (r.rec.outcome === 'success') violate('NEG', `'${a.name}' → 이미 있는 '${b.name}' 개명이 성공했다(UNIQUE 중복이 막히지 않음)`);
      if (r.rec.outcome !== 'success') await cancelInline('code');
      return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
    }
    if (act2 === 'hide' || act2 === 'hideCancel') {
      const choice = act2 === 'hideCancel' ? 'alt' : 'ok';
      const t = pick(hideable);
      const r = await opCodeHide(kind, t.id, t.name, choice);
      const applied = r.rec.outcome === 'success';
      return verifyOp(before, applied ? r.plan : null, r.rec, ctx);
    }
    if (act2 === 'show') {
      const t = pick(hid);
      const r = await opCodeShow(kind, t.id, t.name);
      return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
    }
    if (act2 === 'move') {
      const c = pick(movable);
      const dir = c.up && c.down ? (rnd() < 0.5 ? 'up' : 'down') : (c.up ? 'up' : 'down');
      const r = await opCodeMove(kind, c.id, c.name, dir, activeOrder);
      return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
    }
    return before;
  }

  /* ── 발주처 ── */
  await openCustModal();
  if (rnd() < 0.25) await setShowHidden('cust', rnd() < 0.5);
  const act = before.customers.filter((x) => x.active), hid = before.customers.filter((x) => !x.active);
  const caps = await custCaps();
  const renamable = caps.filter((c) => c.edit).map((c) => ({ id: Number(c.id), name: c.name }));
  const hideable = caps.filter((c) => c.hide).map((c) => ({ id: Number(c.id), name: c.name }));
  const ctx = { codeOpen: false, custOpen: true };

  const opts = [[3, 'add'], [1, 'addDup']];   // 「숨김표시 토글」은 없다(ADMIN-HUB-4 후속 — 편집 화면은 활성만)
  if (renamable.some((c) => isTemp(c.name))) opts.push([2, 'renameTemp']);
  if (renamable.some((c) => !isTemp(c.name))) opts.push([2, 'renameRound']);
  if (act.length > 2 && hideable.length) opts.push([3, 'hide']);
  if (hid.length) opts.push([3, 'show']);
  const a2 = pickWeighted(opts);

  if (a2 === 'add') { const r = await opCustAdd(tmpCust()); return verifyOp(before, r.plan, r.rec, ctx); }
  if (a2 === 'addDup') {
    const dup = pick(before.customers).name;
    const r = await opCustAdd(dup);
    if (r.rec.outcome === 'success') violate('NEG', `중복 발주처 '${dup}' 추가가 성공했다`);
    return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
  }
  if (a2 === 'toggleHidden') {
    const s = await state();
    const rec = await doWrite(`숨김표시 토글(cust, ${!s.custShowHidden})`, "__lt.click('#custShowHidden')", { expectToast: false });
    return verifyOp(before, null, rec, ctx);
  }
  if (a2 === 'renameTemp') {
    const from = pick(renamable.filter((c) => isTemp(c.name)));
    const r = await opCustRename(from.id, from.name, tmpCust());
    if (r.rec.outcome !== 'success') await cancelInline('cust');
    return verifyOp(before, r.plan, r.rec, ctx);
  }
  if (a2 === 'renameRound') {
    const orig = pick(renamable.filter((c) => !isTemp(c.name)));
    const via = `${orig.name}_zzR${OPT.seed}`;
    const r1 = await opCustRename(orig.id, orig.name, via);
    if (r1.rec.outcome !== 'success') await cancelInline('cust');
    const mid = await verifyOp(before, r1.plan, r1.rec, ctx);
    if (!findRow(mid, 'customer', via)) return mid;               // 1단계 실패 → 되돌릴 것 없음
    const r2 = await opCustRename(orig.id, via, orig.name);
    if (r2.rec.outcome !== 'success') await cancelInline('cust');
    return verifyOp(mid, r2.plan, r2.rec, ctx);
  }
  if (a2 === 'hide') {
    const t = pick(hideable);
    const r = await opCustHide(t.id, t.name, rnd() < 0.25 ? 'alt' : 'ok');
    return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
  }
  if (a2 === 'show') {
    const t = pick(hid);
    const r = await opCustShow(t.id, t.name);
    return verifyOp(before, r.rec.outcome === 'success' ? r.plan : null, r.rec, ctx);
  }
  return before;
}

/* ────────────────────────────── 14. 오프라인 시나리오 A/B/C ────────────────────────────── */

const GUARD_MSG = '편집하려면 서버 연결이 필요합니다';
const scenariosRun = new Set();

/** 앱이 '연결 안 됨'을 인지하게 만든다 — 설정의 '지금 새로고침' 실제 클릭 */
//  ★ 단계 B 셋째 걸음: 판정하는 창은 관리 창인데, 관리 창에는 설정 창(#dbReload)이 없다. 그 단추가 하는 일은
//    hpost({cmd:'loadProjects'}) 하나다(main.js 의 #dbReload 처리, admin.js 의 adminWinLoadCatalog 도 같은 명령).
//    단추가 있는 문서면 예전처럼 실제로 누르고, 없으면 같은 명령을 관리 창에서 보낸다. 판정(dbOnline 이 바뀌는가)은 그대로다.
//    온라인으로 되돌릴 때는 메인 창도 한 번 새로고침해 둔다(판정에는 쓰지 않는다. 다음 루프가 끊긴 메인 창을 받지 않게).
async function forceReload(wantOnline, timeout = 40000) {
  const clicked = await ev(`(function(){ var b = document.getElementById('dbReload'); if(b){ b.click(); return true; } hpost({ cmd: 'loadProjects' }); return false; })()`);
  vlog(`forceReload(${wantOnline}): ${clicked ? '#dbReload 클릭' : '관리 창에서 loadProjects 전송'}`);
  if (wantOnline && mainCdp) { try { await mev(`(function(){ var b = document.getElementById('dbReload'); if(b) b.click(); return 1; })()`); } catch (_) { } }
  const s = await waitFor((x) => x.dbOnline === wantOnline, { timeout });
  return s;
}

/** 오프라인 구간 전후 DB 비트 불변 확인(I8) */
function assertFrozen(tag, a, b) {
  if (a.hash !== b.hash) { violate('I8', `${tag}: 오프라인 구간에서 DB가 변경됐다`, diffSnap(a, b)); return false; }
  ok(`I8 ${tag}: DB 불변(hash=${a.hash})`);
  return true;
}

async function scenarioA() {
  curPhase = 'A-known-offline'; scenariosRun.add('A');
  log('── 시나리오 A: 알려진 오프라인 — offEditGuard가 편집을 막아야 한다 ──');
  // ★ 직전 조작이 열어 둔 모달을 반드시 닫는다 — 안 닫으면 '진입 차단' 판정이 오탐(이미 열려 있음)이 된다.
  await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal');

  // ★ 2026-09-18 사용자 결정: 기준 정보 관리 문 둘이 공식 과제 화면 하단 줄로 모였고 **둘 다 offEditGuard**를
  //   지난다(편집 폼 안의 가드 없는 링크는 없어졌다). 그래서 이 시나리오는 두 층을 나눠 본다:
  //     · 진입 자체 — 오프라인에서 두 문이 모두 안 열려야 한다((1)·(3))
  //     · 이미 열린 모달 안의 쓰기 — '추가'가 막혀야 한다((2))
  //   (2)를 보려면 모달을 **온라인일 때 미리 열어 두고** 끊어야 한다. #dbReload 는 페이지 재로드가 아니라
  //   재연결 시도라, 열어 둔 모달은 끊긴 뒤에도 그대로 남는다.
  {
    const pre0 = await state();
    if (pre0.dbOnline !== true) await forceReload(true);
    await ev("__lt.click('#offCodeMgr')");
    const so = await waitFor((x) => x.codeOpen && !/불러오는 중/.test(x.codeListText || ''), { timeout: 30000 });
    if (!so || !so.codeOpen) violate('A', '(하네스) 온라인인데 구분·상태 관리 모달이 열리지 않았다 — 추가 차단 판정 불가');
  }

  goOffline();
  const s = await forceReload(false);
  if (!s) violate('A', '재로드해도 dbOnline이 false가 되지 않았다(오프라인 인지 실패)');
  else ok(`dbOnline=false 인지(카탈로그 ${s.catalogN}건)`);

  const snap0 = snapshot();

  // (1) 발주처 관리 진입 — offEditGuard 경유 버튼
  const pre = await state();
  if (pre.custOpen) violate('A', '(하네스) 발주처 모달을 닫지 못했다 — 진입 차단 판정 불가');
  const r1 = await doWrite('A:발주처 관리 진입(#offCustMgr)', "__lt.click('#offCustMgr')", { timeout: 10000 });
  const s1 = await state();
  if (!pre.custOpen && s1.custOpen) violate('A', '오프라인인데 발주처 관리 모달이 열렸다(offEditGuard 통과)');
  if (!r1.toasts.some((t) => t.kind === 'warn' && t.msg.includes(GUARD_MSG)))
    violate('A', `가드 토스트('${GUARD_MSG}')가 뜨지 않았다 — 발주처 관리 진입`, r1.toasts);
  else ok('발주처 관리 진입 차단 + 안내 토스트');
  opLog.push({ n: curOp, phase: curPhase, desc: r1.desc, outcome: r1.outcome, confirm: null });

  // (2) 코드 추가 — 모달은 위에서 **온라인에 열어 뒀다**. 끊긴 지금 '추가'는 막혀야 한다.
  const nm = tmpCode();
  await ev(`__lt.setVal('#codeNewName', ${jstr(nm)})`);
  const r2 = await doWrite(`A:코드추가 '${nm}'`, "__lt.click('#codeAddBtn')", { timeout: 15000 });
  if (r2.outcome === 'success') violate('A', '오프라인인데 코드 추가가 성공했다', r2.toasts);
  else if (!r2.toasts.some((t) => t.kind === 'warn' && t.msg.includes(GUARD_MSG)))
    violate('A', `가드 토스트('${GUARD_MSG}')가 뜨지 않았다 — 코드 추가`, r2.toasts);
  else ok('코드 추가 차단 + 안내 토스트');
  opLog.push({ n: curOp, phase: curPhase, desc: r2.desc, outcome: r2.outcome, confirm: null });

  // (3) 그 모달을 닫고 나면 오프라인에서는 **다시 열리지 않아야** 한다 — 새 문도 발주처와 같은 관문이다.
  await ev("__lt.click('#codeModal .modal-foot [data-close]')");
  await waitFor((x) => !x.codeOpen, { timeout: 4000 });
  const r3 = await doWrite('A:구분·상태 관리 진입(#offCodeMgr)', "__lt.click('#offCodeMgr')", { timeout: 10000 });
  const s3 = await state();
  if (s3.codeOpen) violate('A', '오프라인인데 구분·상태 관리 모달이 열렸다(offEditGuard 통과)');
  else if (!r3.toasts.some((t) => t.kind === 'warn' && t.msg.includes(GUARD_MSG)))
    violate('A', `가드 토스트('${GUARD_MSG}')가 뜨지 않았다 — 구분·상태 관리 진입`, r3.toasts);
  else ok('구분·상태 관리 진입 차단 + 안내 토스트');
  opLog.push({ n: curOp, phase: curPhase, desc: r3.desc, outcome: r3.outcome, confirm: null });

  const snap1 = snapshot();
  assertFrozen('시나리오 A', snap0, snap1);
  invCommon(snap1);

  goOnline();
  const back = await forceReload(true);
  if (!back) violate('A', '언락 후 재로드해도 dbOnline이 true로 돌아오지 않았다');
  else ok('재연결 확인(dbOnline=true)');
  return await reconverge();
}

async function scenarioB() {
  curPhase = 'B-offline-browse'; scenariosRun.add('B');
  log('── 시나리오 B: 오프라인 중 조회·열람 — 우아한 실패인가 ──');
  await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal');

  // ★ 2026-09-18 사용자 결정으로 관리 모달의 문이 둘 다 offEditGuard 뒤로 들어갔다(편집 폼 안의
  //   가드 없는 링크 제거). 그래서 **오프라인에서는 관리 모달이 아예 안 열린다** — 그 차단 자체는
  //   시나리오 A가 본다. 여기서 볼 것은 그다음 층이다: 이미 열려 있던 목록이 끊긴 뒤 다시 왕복할 때
  //   무한 로딩·예외로 죽지 않고 안내 문구로 떨어지는가. 그래서 **온라인에 열어 두고** 끊는다.
  //   (#dbReload 는 페이지 재로드가 아니라 재연결 시도라, 열어 둔 모달은 그대로 남는다.)
  {
    const pre0 = await state();
    if (pre0.dbOnline !== true) await forceReload(true);
  }
  await ev("__lt.click('#offCodeMgr')");
  let s = await waitFor((x) => x.codeOpen && !/불러오는 중/.test(x.codeListText || ''), { timeout: 30000 });
  if (!s || !s.codeOpen) violate('B', '(하네스) 온라인인데 구분·상태 관리 모달이 열리지 않았다 — 폴백 판정 불가', s);

  goOffline();
  await forceReload(false);
  const snap0 = snapshot();
  const e0 = (await state()).errN;

  // 탭 전환 = switchCodeKind → reloadCodeList 재왕복. 끊긴 뒤에도 빈 목록 + 안내로 떨어져야 하고,
  // 예외로 UI가 죽거나 스피너에 멈춰 있으면 안 된다.
  await ev("__lt.click('#codeTabStatus')");
  s = await waitFor((x) => x.codeKind === 'status' && !/불러오는 중/.test(x.codeListText || ''), { timeout: 30000 });
  if (!s) violate('B', '오프라인에서 상태 탭 전환이 정지하지 않았다(무한 로딩?)');
  else if (!/불러오지 못했습니다/.test(s.codeListText || '')) violate('B', '오프라인 코드 목록이 안내문구로 떨어지지 않았다', s.codeListText);
  else ok('코드 관리 목록: 끊긴 뒤 재왕복도 안내 문구로 우아하게 폴백');

  // 반대편 탭으로 돌아오는 길도 같은 경로를 탄다(한쪽만 고쳐 놓는 회귀를 막는다)
  await ev("__lt.click('#codeTabSection')");
  s = await waitFor((x) => x.codeKind === 'section' && !/불러오는 중/.test(x.codeListText || ''), { timeout: 30000 });
  if (!s) violate('B', '오프라인에서 구분 탭 복귀가 정지하지 않았다(무한 로딩?)');
  else if (!/불러오지 못했습니다/.test(s.codeListText || '')) violate('B', '오프라인 구분 목록이 안내문구로 떨어지지 않았다', s.codeListText);
  else ok('탭 전환도 정상 폴백');

  // 페이지가 살아 있는지(스크립트 정지 여부)
  const alive = await ev('1+1');
  if (alive !== 2) violate('B', '페이지 JS가 응답하지 않는다');
  const errs = await ev(`__lt.errsSince(${e0})`);
  if (errs.length) violate('B', `오프라인 열람 중 페이지 예외 ${errs.length}건`, errs.slice(0, 5));
  else ok('오프라인 열람 중 페이지 예외 0건');

  const snap1 = snapshot();
  assertFrozen('시나리오 B', snap0, snap1);

  await ev("__lt.click('#codeModal .modal-foot [data-close]')");
  goOnline();
  await forceReload(true);
  return await reconverge();
}

async function scenarioC(before) {
  curPhase = 'C-stale-online'; scenariosRun.add('C');
  log('── 시나리오 C: stale-online 창 — dbOnline=true인 채 DB만 끊고 즉시 편집 ──');

  // 목록이 온라인 상태로 로드돼 있어야 행 버튼이 존재한다
  await closeIfOpen('#customerModal'); await closeIfOpen('#codeModal');
  await openCodeModal('section');
  await setShowHidden('code', false);
  let s = await state();
  if (s.dbOnline !== true) { await forceReload(true); s = await state(); }
  const caps = await codeCaps();
  const snap0 = snapshot();

  goOffline();   // ★ 재로드하지 않는다 — dbOnline은 true로 남는다

  const stale = await state();
  if (stale.dbOnline !== true) {
    log('   (주의) stale-online 창이 이미 닫혔다 — dbOnline=false. 이 실행에선 C를 게이트 검증으로 격하한다.');
  } else {
    ok('stale-online 창 확보(dbOnline=true인데 DB는 끊김)');
  }

  const attempts = [];
  // C-1) 추가
  const nm = tmpCode();
  await ev(`__lt.setVal('#codeNewName', ${jstr(nm)})`);
  attempts.push(await doWrite(`C:코드추가 '${nm}'`, "__lt.click('#codeAddBtn')", { timeout: 30000 }));

  // C-2) 개명(행 버튼이 있으면)
  //  v13: 행 버튼은 번호(data-id)로 누른다
  const target = caps.find((c) => c.edit) || null;
  if (target) {
    const begin = await ev(`__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codeedit', ${jstr(String(target.id))})`);
    if (begin && begin.ok) {
      await sleep(80);
      await ev(`__lt.setRowInput(${jstr(CODE_BOX)}, ${jstr(String(target.id))}, ${jstr(target.name + '_zzC')})`);
      attempts.push(await doWrite(`C:코드개명 id=${target.id} '${target.name}'`, `__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codesave', ${jstr(String(target.id))})`, { timeout: 30000 }));
      await cancelInline('code');
    }
  }
  // C-3) 숨김(refCount 왕복이 먼저 실패 → 확인창 없이 setActive 실패로 가야 한다)
  //   구분 2 는 후보에서 뺀다(앱은 막지 않지만, 혹시 끊김 판정이 새어 숨겨지면 시드 행이 숨은 채 남는다. SEED_KEEP_ID 주석)
  const hideT = caps.find((c) => c.hide && !isSeedKeep('section_code', c.id)) || null;
  if (hideT) attempts.push(await doWrite(`C:코드숨김 id=${hideT.id} '${hideT.name}'`, `__lt.rowBtn(${jstr(CODE_BOX)}, 'data-codehide', ${jstr(String(hideT.id))})`, { timeout: 30000 }));

  // C-4) 발주처 추가(다른 모달 경로도 한 번)
  await ev("__lt.click('#codeModal .modal-foot [data-close]')"); await sleep(200);
  // ★ 이 문도 이제 offEditGuard 를 지난다(2026-09-18). stale-online 창이 이미 닫혔다면(dbOnline=false)
  //   모달이 안 열리는 것이 정상이고, 그때도 아래 추가 시도는 가드 토스트로 실패해야 한다(성공 위장 금지).
  await ev("__lt.click('#offCustMgr')");
  await waitFor((x) => x.custOpen && !/불러오는 중/.test(x.custListText || ''), { timeout: 30000 });
  const cn = tmpCust();
  await ev(`__lt.setVal('#custNewName', ${jstr(cn)})`);
  attempts.push(await doWrite(`C:발주처추가 '${cn}'`, "__lt.click('#custAddBtn')", { timeout: 30000 }));

  const snap1 = snapshot();
  for (const a of attempts) {
    opLog.push({ n: curOp, phase: curPhase, desc: a.desc, outcome: a.outcome, confirm: a.confirm ? a.confirm.choice : null });
    if (a.outcome === 'success') violate('C', `DB가 끊겼는데 UI가 성공을 표시했다 — ${a.desc}`, a.toasts);
    else if (a.outcome === 'none' || a.outcome === 'timeout')
      violate('C', `실패가 사용자에게 표시되지 않았다(토스트 없음/무응답) — ${a.desc}`, { outcome: a.outcome, toasts: a.toasts });
    else ok(`${a.desc} → ${a.outcome} (실패가 명확히 표시됨)`);
  }
  assertFrozen('시나리오 C(부분반영 없음)', snap0, snap1);
  invCommon(snap1);

  await ev("__lt.click('#customerModal .modal-foot [data-close]')");
  goOnline();
  const back = await forceReload(true);
  if (!back) violate('C', '재연결 후에도 dbOnline이 true로 돌아오지 않았다');
  return await reconverge();
}

/** 오프라인 구간 종료 후 재수렴 — 관리 목록을 다시 열어 DB와 일치하는지 확인 */
async function resyncDropdowns() {
  const snap = snapshot();
  await ev(`(hpost({cmd:'loadCodes'}), hpost({cmd:'loadCustomers'}), 1)`);
  const secN = snap.sections.filter((x) => x.active).length, stN = snap.statuses.filter((x) => x.active).length, cuN = snap.customers.filter((x) => x.active).length;
  await waitFor((x) => (x.offSections || []).length === secN && (x.offStatuses || []).length === stN && (x.dbCustomers || []).length === cuN, { timeout: 8000, desc: '드롭다운 재조회 수렴(시작)' });
}

async function reconverge() {
  const snap = snapshot();
  await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal');
  // 드롭다운 소스(offSections/offStatuses/dbCustomers)는 loadCodes/loadCustomers로만 갱신된다.
  // 모달 목록(getCodesFull)만 다시 읽으면 드롭다운은 그대로 → I7이 migadmin으로 앱 몰래 지운 행이
  // 유령으로 남는다(앱이 알 방법이 없는 정상 staleness). 최종 비교 전에 명시적으로 재조회시킨다.
  await ev(`(hpost({cmd:'loadCodes'}), hpost({cmd:'loadCustomers'}), 1)`);
  const secN = snap.sections.filter((x) => x.active).length;
  const stN = snap.statuses.filter((x) => x.active).length;
  const cuN = snap.customers.filter((x) => x.active).length;
  await waitFor((x) => (x.offSections || []).length === secN && (x.offStatuses || []).length === stN
    && (x.dbCustomers || []).length === cuN, { timeout: 8000, desc: '드롭다운 재조회 수렴' });
  await openCodeModal('section');
  await invUiMatchesDb(snap, { codeOpen: true, custOpen: false, kind: 'section' });
  await openCodeModal('status');
  await invUiMatchesDb(snap, { codeOpen: true, custOpen: false, kind: 'status' });
  await closeIfOpen('#codeModal');
  await openCustModal();
  await invUiMatchesDb(snap, { codeOpen: false, custOpen: true });
  ok('재수렴 확인(UI ↔ DB 일치)');
  return snap;
}

/* ────────────────────────────── 14.5 구분 2, 상태 2 도 다른 코드와 같다(PROJECT-ADMIN-UX §1.4) ──────────────────────────────
 *  2026-10-26 까지 구분 2(선진행), 상태 2(종료)는 숨김과 영구 삭제가 막혀 있었고(옛 CODE-TABLE-IDS §3), 그 번호에 규칙이
 *  묶여 있었다(선진행이면 계약 날짜와 상태를 비우고 잠금, '진행중만'이면 종료를 뺌). 셋 다 지웠다. 값싸게 다섯을 본다.
 *   (0) 페이지: 옛 함수와 표(offEdApplySectionRule, CODE_PROTECT_WHY, codeProtectedWhy)와 옛 필터 칸(#offActiveOnly,
 *       #rlpActiveOnly, #offStatus, #rlpStatus)이 없고, 상태 체크박스 묶음(#offStChecks, #rlpStChecks)이 있다.
 *   (1) 화면: 그 행의 [숨김]은 다른 행과 같은 버튼이다(data-codelock, aria-disabled, disabled, title, aria-describedby 없음).
 *   (2) 호스트: 활성인 그 행에 trashDelete 를 보내면 '숨긴 항목만' 문장으로 거부한다(옛 보호 문장이 아니다). DB 는 그대로다.
 *       ★ 영구 삭제 자체는 하지 않는다. 개발 DB 의 시드 행(선진행, 종료)을 잃지 않게, 활성인 채로, 확인 이름도 틀리게 보내 거부만 본다.
 *   (3) 숨김 왕복: [숨김]을 실제로 눌러(참조가 있으면 확인창 승인) 성공 토스트와 DB is_active=0 을 본다(verifyOp).
 *       그다음 시험이 SQL 로 숨기기 전 순번 그대로 되살리고(앱의 복구는 맨 뒤로 보내 시드 순서를 바꾼다), DB 가 숨기기 전과
 *       비트 단위로 같은지 본다. 되살리기 전에 죽으면 종료 정리(sweepTemp 5)가 되살린다.
 *   (4) 개명 왕복: 이름을 바꿔도
 *       구분 2: 편집 폼에서 그 구분을 골라도(change) 계약 날짜, 개발 날짜, 상태 칸이 꺼지거나 비지 않는다(잠금 규칙 없음).
 *       상태 2: 색은 여전히 번호를 따른다(offStatusKind = 'end'). 거르기는 체크박스 열쇠(번호 문자열)로만 한다:
 *               아무것도 끄지 않으면 보이고, 옛 activeOnly:true 를 넘겨도 빠지지 않고, 열쇠 '2' 를 끄면 빠지고,
 *               체크박스 후보(offStOptions)의 그 열쇠 글자는 새 이름이다.
 *       바꾼 이름은 `_zzR<seed>` 라 중간에 죽어도 sweepTemp 가 되돌린다. 끝나면 원래 이름으로 돌린다.
 *  권한 거부(편집 권한 없는 계정)는 결함이 아니라 사전조건 미충족이라 건너뜀으로 적는다. */
const DENY_RE = /편집 권한이 없습니다|관리자만|관리자 인증|로그인이 필요합니다|비활성 처리된 계정|사용자 정보가 등록되어 있지 않습니다/;
const TRASH_ACTIVE_MSG = '숨긴(퇴사) 항목만 지울 수 있습니다. 먼저 숨기세요.';   // ProjectDb.TrashActiveMsg 와 글자까지 같다

async function hostCall(cmd, params, timeout = 15000) {
  try {
    return await ev(`hostRequest(${jstr(cmd)}, ${jstr(params)}, ${Number(timeout)})`);
  } catch (e) { return { ok: false, error: String(e && e.message) }; }
}

/** DB 가 바뀌었으면 위반으로 적고, 숨겨졌으면 원래 활성 순번으로 되돌린다(지워졌으면 되돌릴 수 없어 보고만 한다). */
function mustBeFrozen(tag, before, table, id) {
  const after = snapshot();
  if (before.hash === after.hash) return after;
  violate('P', `${tag}: 거부돼야 할 요청 뒤에 DB가 바뀌었다`, diffSnap(before, after));
  const b = findRowById(before, table, id), a = findRowById(after, table, id);
  if (b && a && b.active && !a.active) {
    const r = mysqlRun(`UPDATE ${table} SET is_active=1, sort_order=${Number(b.sort)} WHERE ${idColOf(table)}=${Number(id)};`);
    console.error(`[복구] ${table} ${idColOf(table)}=${id} 다시 활성(${r.ok ? '성공' : '실패 errno ' + r.errno})`);
  } else if (b && !a) {
    console.error(`[복구 불가] ${table} ${idColOf(table)}=${id} '${b.name}' 행이 지워졌다. 시드에서 다시 넣어야 한다.`);
  }
  return snapshot();
}

/** P(3) 이 숨긴 시드 행을 숨기기 전 순번 그대로 되살린다. 되살렸으면 종료 정리의 기억(__pHidden)에서 뺀다. */
function reactivateSeed(table, id, sort) {
  const r = mysqlRun(`UPDATE ${table} SET is_active=1, sort_order=${Number(sort)} WHERE ${idColOf(table)}=${Number(id)} AND is_active=0;`);
  if (r.ok) __pHidden = __pHidden.filter((h) => !(h.table === table && h.id === Number(id)));
  return r;
}

async function phaseFixedCodes(snap) {
  curPhase = 'P-fixed-codes';
  log('── P: 구분 2(선진행), 상태 2(종료)도 다른 코드와 같다(PROJECT-ADMIN-UX §1.4) ──');
  await closeIfOpen('#customerModal');

  // (0) 페이지 전체: 지운 것은 없고, 새 체크박스 묶음은 있다
  //  ★ 단계 B 셋째 걸음: '페이지'가 두 문서로 갈렸다. 지운 이름과 칸, 잠금 표식은 두 창 모두에 없어야 하고,
  //    체크박스 묶음은 제 창에 있어야 한다(#offStChecks 는 공식 과제 화면이라 관리 창, #rlpStChecks 는 관계 고르기라 메인 창).
  {
    const PAGE_JS = (need) => `(function(){
      var gone = { offEdApplySectionRule: typeof offEdApplySectionRule, CODE_PROTECT_WHY: typeof CODE_PROTECT_WHY,
                   codeProtectedWhy: typeof codeProtectedWhy };
      var left = ['offActiveOnly', 'rlpActiveOnly', 'offStatus', 'rlpStatus'].filter(function(id){ return !!document.getElementById(id); });
      var boxes = ${jstr(need)}.filter(function(id){ return !document.getElementById(id); });
      return { gone: gone, left: left, missing: boxes, locks: document.querySelectorAll('[data-codelock]').length };
    })()`;
    const ga = await ev(PAGE_JS(['offStChecks']));
    const gm = await mev(PAGE_JS(['rlpStChecks']));
    const g = { gone: {}, left: [], missing: [], locks: 0 };
    for (const [w, x] of [['관리 창', ga], ['메인 창', gm]]) {
      if (!x) { g.missing.push(`(${w} 판정 실패)`); continue; }
      for (const [k, t] of Object.entries(x.gone || {})) if (t !== 'undefined') g.gone[`${w}:${k}`] = t;
      g.left.push(...(x.left || []).map((id) => `${w}:${id}`));
      g.missing.push(...(x.missing || []).map((id) => `${w}:${id}`));
      g.locks += x.locks || 0;
    }
    const back = Object.keys(g.gone);
    const left = g.left, missing = g.missing, locks = g.locks;
    if (back.length) violate('P', `지운 보호와 잠금 코드가 페이지에 남아 있다: ${back.join(', ')}`, g.gone);
    if (left.length) violate('P', `지운 필터 칸(진행중만, 상태 드롭다운)이 남아 있다: ${left.join(', ')}`);
    if (missing.length) violate('P', `상태 체크박스 묶음이 없다: ${missing.join(', ')}`);
    if (locks) violate('P', `페이지에 data-codelock 표식이 ${locks}개 있다`);
    if (!back.length && !left.length && !missing.length && !locks) ok('옛 보호, 선진행 잠금, 진행중만, 상태 드롭다운이 없고 상태 체크박스 묶음이 있다');
  }

  for (const kind of ['section', 'status']) {
    const table = TABLE_OF(kind);
    const pid = SEED_KEEP_ID[table];
    let cur = snapshot();
    const row = findRowById(cur, table, pid);
    if (!row) { violate('P', `${table} ${idColOf(table)}=${pid} 행이 없다(시드 행 누락)`); continue; }
    if (!row.active) { log(`   [건너뜀] ${table} id=${pid} '${row.name}' 가 숨겨져 있다. 화면 행이 없어 이 구간을 볼 수 없다.`); continue; }
    const ctx = { codeOpen: true, custOpen: false, kind };

    // (1) 화면: 다른 행과 같은 [숨김]
    await openCodeModal(kind);
    const ui = await ev(`(function(){
      var box = document.getElementById('codeList'); if(!box) return { ok:false, err:'목록 없음' };
      var r = [].find.call(box.querySelectorAll('.cust-row'), function(x){ return x.getAttribute('data-id') === ${jstr(String(pid))}; });
      if(!r) return { ok:false, err:'행 없음' };
      var b = r.querySelector('[data-codehide]'); if(!b) return { ok:false, err:'숨김 버튼 없음' };
      return { ok:true, lock: b.getAttribute('data-codelock'), rowLock: !!r.querySelector('[data-codelock]'), aria: b.getAttribute('aria-disabled'),
               disabled: !!b.disabled, title: b.getAttribute('title'), desc: b.getAttribute('aria-describedby') };
    })()`);
    if (!ui || !ui.ok) violate('P', `(${kind}) id=${pid} 행의 [숨김]을 찾지 못했다`, ui);
    else {
      const bad = [];
      if (ui.lock != null || ui.rowLock) bad.push('data-codelock');
      if (ui.aria === 'true') bad.push('aria-disabled');
      if (ui.disabled) bad.push('disabled');
      if (ui.title) bad.push('title');
      if (ui.desc) bad.push('aria-describedby');
      if (bad.length) violate('P', `(${kind}) id=${pid} [숨김]에 옛 잠금 표식이 남아 있다: ${bad.join(', ')}`, ui);
      else ok(`(${kind}) id=${pid} [숨김]이 다른 행과 같은 버튼이다(잠금 표식 없음)`);
    }

    // (2) 호스트: 활성 행의 영구 삭제는 다른 코드처럼 '숨긴 항목만'으로 거부한다(지우지 않는다)
    {
      const b0 = snapshot();
      //  확인 이름은 일부러 틀리게 보낸다: 활성 관문(②)이 이름 대조(④)보다 먼저라 기대 문장은 같고, 관문이 깨져도 이름 대조가 지우지 못하게 막는다
      const res = await hostCall('trashDelete', { kind, key: String(pid), confirm: row.name + '~X' });
      const rmsg = String((res && (res.msg || res.error)) || '');
      if (res && res.ok) violate('P', `(${kind}) 활성 행 id=${pid} 의 영구 삭제를 호스트가 받아들였다(숨긴 항목만 지워야 한다)`, res);
      else if (OLD_PROTECT_RE.test(rmsg)) violate('P', `(${kind}) 호스트가 옛 보호 문장으로 거부했다(보호가 되살아났다)`, rmsg);
      else if (rmsg === TRASH_ACTIVE_MSG) ok(`(${kind}) 호스트 trashDelete(활성 행) 거부 = '숨긴 항목만' 문장(다른 코드와 같다)`);
      else if (DENY_RE.test(rmsg)) log(`   [건너뜀] (${kind}) trashDelete 가 권한으로 먼저 거부됐다: ${rmsg}`);
      else violate('P', `(${kind}) 호스트 trashDelete(활성 행) 거부 문장이 '숨긴 항목만' 문장이 아니다`, { 기대: TRASH_ACTIVE_MSG, 실제: rmsg });
      cur = mustBeFrozen(`(${kind}) 호스트 trashDelete(활성 행)`, b0, table, pid);
      opLog.push({ n: curOp, phase: curPhase, desc: `P:(${kind}) host trashDelete(활성) id=${pid}`, outcome: res && res.ok ? 'success' : 'error', confirm: null });
    }
    // 호스트 휴지통 회신이 목록을 다시 밀었을 수 있다. 화면을 다시 맞추고 넘어간다
    await ev(`(hpost({cmd:'loadCodes'}), 1)`);

    // (3) 숨김 왕복: 실제 [숨김] 클릭 → 숨기기 전 순번 그대로 SQL 로 되살림
    {
      const b0 = cur;
      const sort0 = (findRowById(b0, table, pid) || row).sort;
      __pHidden.push({ table, idCol: idColOf(table), id: pid, sort: sort0 });   // 누르기 전에 기억한다(눌린 직후 죽어도 종료 정리가 되살리게)
      const h = await opCodeHide(kind, pid, row.name, 'ok');
      const mid = await verifyOp(b0, h.plan, h.rec, ctx);
      const hr = findRowById(mid, table, pid);
      if (h.rec.outcome !== 'success') {
        if (h.rec.denied) log(`   [건너뜀] (${kind}) 숨김이 권한으로 거부됐다`);
        else violate('P', `(${kind}) id=${pid} 숨김이 되지 않았다(다른 코드처럼 숨겨져야 한다)`, { outcome: h.rec.outcome, toasts: h.rec.toasts, trigger: h.rec.trigger, codeMsg: (await state()).codeMsg });
      } else if (!hr || hr.active) violate('P', `(${kind}) 숨김 성공 토스트인데 id=${pid} 가 DB 에서 활성이다`, hr);
      else ok(`(${kind}) id=${pid} [숨김] 성공(${h.rec.confirm ? '확인창 승인 뒤, ' : ''}DB is_active=0)`);
      const rr = reactivateSeed(table, pid, sort0);
      if (!rr.ok) violate('P', `(${kind}) id=${pid} 되살리기 SQL 이 실패했다(errno ${rr.errno}). 종료 정리가 다시 해 본다`);
      const back = snapshot();
      if (back.hash !== b0.hash) violate('P', `(${kind}) 숨김 왕복 뒤 DB 가 숨기기 전과 다르다`, diffSnap(b0, back));
      else if (h.rec.outcome === 'success') ok(`(${kind}) id=${pid} 를 숨기기 전 순번(${sort0}) 그대로 되살렸다`);
      cur = back;
      // 시험이 앱 몰래 되살렸다. 드롭다운 소스를 다시 읽히고, 편집 목록은 닫아 다음 열기에서 새로 그리게 한다
      await ev(`(hpost({cmd:'loadCodes'}), 1)`);
      await waitConverge((x) => ((kind === 'section' ? x.offSections : x.offStatuses) || []).some((o) => o.id === pid), 4000);
      await closeIfOpen('#codeModal');
    }

    // (4) 개명 왕복. 남은 동작(상태 색)은 번호를 따르고, 지운 규칙은 이름을 바꿔도 돌아오지 않는다
    const orig = row.name;
    const via = `${orig}_zzR${OPT.seed}`;
    const r1 = await opCodeRename(kind, pid, orig, via);
    if (r1.rec.outcome !== 'success') await cancelInline('code');
    const mid = await verifyOp(cur, r1.plan, r1.rec, ctx);
    if (r1.rec.outcome !== 'success' || !findRow(mid, table, via)) {
      if (r1.rec.denied) log(`   [건너뜀] (${kind}) 개명이 권한으로 거부됐다`);
      else violate('P', `(${kind}) id=${pid} 행의 개명이 되지 않았다(개명은 허용이어야 한다)`, { outcome: r1.rec.outcome, toasts: r1.rec.toasts });
      continue;
    }
    await waitConverge((x) => (x.offSections || []).concat(x.offStatuses || []).some((o) => o.id === pid && o.name === via), 4000);
    const caps = await codeCaps();
    const cap = caps.find((c) => Number(c.id) === pid);
    if (!cap || cap.lock || !cap.hide) violate('P', `(${kind}) 개명 뒤 목록 행의 [숨김]이 다른 행과 다르다(잠금 표식이 생겼거나 꺼졌다)`, cap);
    if (kind === 'section') {
      //  닫힌 편집 폼에서 본다. 날짜와 상태에 값을 넣고 구분을 그 번호로 바꿔(change) 아무 칸도 꺼지거나 비지 않는지 본 뒤 원래 값으로 돌린다
      const r = await ev(`(function(){
        var sec = document.getElementById('offEdSection');
        if(!sec || typeof offEdFillEnums !== 'function') return { ok:false, err:'편집 폼 요소나 함수 없음' };
        var ids = ['offEdStart', 'offEdEnd', 'offEdDevStart', 'offEdDevEnd', 'offEdStatus'];
        var els = ids.map(function(id){ return document.getElementById(id); }).filter(Boolean);
        var st0 = document.getElementById('offEdStatus');
        var keepSec = sec.innerHTML, keepSecV = sec.value, keepSt = st0 ? st0.innerHTML : null, keepV = els.map(function(e){ return e.value; });
        offEdFillEnums(${jstr(String(pid))}, '', ${jstr(via)}, '');
        var other = [].find.call(sec.options, function(o){ return o.value !== ${jstr(String(pid))}; });
        if(other) sec.value = other.value;
        var put = { offEdStart:'2026-01-05', offEdEnd:'2026-12-20', offEdDevStart:'2026-02-05', offEdDevEnd:'2026-11-20' };
        var st = document.getElementById('offEdStatus');
        var stOpt = st ? [].find.call(st.options, function(o){ return o.value !== ''; }) : null;
        els.forEach(function(e){ if(e.id === 'offEdStatus'){ if(stOpt) e.value = stOpt.value; } else e.value = put[e.id]; });
        var set = els.map(function(e){ return e.value; });
        sec.value = ${jstr(String(pid))};
        sec.dispatchEvent(new Event('input', { bubbles:true }));
        sec.dispatchEvent(new Event('change', { bubbles:true }));
        var out = { ok:true, value: sec.value, label: sec.options[sec.selectedIndex] ? String(sec.options[sec.selectedIndex].textContent||'') : '',
                    disabled: els.filter(function(e){ return !!e.disabled; }).map(function(e){ return e.id; }),
                    cleared: els.filter(function(e, i){ return e.value !== set[i]; }).map(function(e){ return e.id; }) };
        sec.innerHTML = keepSec; sec.value = keepSecV;   // 닫힌 폼이지만 원래 값으로 돌려 둔다(열 때 다시 채운다)
        if(st0 && keepSt != null) st0.innerHTML = keepSt;
        els.forEach(function(e, i){ e.value = keepV[i]; });
        return out;
      })()`);
      if (!r || !r.ok) violate('P', '(section) 편집 폼 판정을 돌리지 못했다', r);
      else if (r.disabled.length || r.cleared.length) violate('P', `(section) 구분 '${via}'(id=${pid}) 를 고르자 칸이 꺼지거나 비었다(지운 선진행 잠금이 남아 있다)`, r);
      else ok(`(section) 이름을 '${via}' 로 바꾸고 그 구분을 골라도 날짜와 상태 칸이 그대로다(잠금 없음)`);
    } else {
      const r = await ev(`(function(){
        if(typeof offMatches !== 'function') return { ok:false, err:'offMatches 없음' };
        var blank = { name:'', projectName:'', contractName:'', customer:'' };
        var row = Object.assign({ statusId: ${pid} }, blank);
        var none = offMatches(row, { q:'', stOff: new Set() });
        var legacy = offMatches(row, { q:'', activeOnly:true, stOff: new Set() });
        var offMe = offMatches(row, { q:'', stOff: new Set([${jstr(String(pid))}]) });
        var offOther = offMatches(row, { q:'', stOff: new Set(['1']) });
        var kindOf = (typeof offStatusKind === 'function') ? offStatusKind(${pid}) : null;
        var opt = (typeof offStOptions === 'function') ? offStOptions().find(function(o){ return o.k === ${jstr(String(pid))}; }) : null;
        return { ok:true, none: none, legacy: legacy, offMe: offMe, offOther: offOther, kind: kindOf, label: opt ? opt.t : null };
      })()`);
      if (!r || !r.ok) violate('P', '(status) 상태 거르기 판정을 돌리지 못했다', r);
      else {
        const bad = [];
        if (r.none !== true) bad.push('아무것도 안 껐는데 빠짐');
        if (r.legacy !== true) bad.push('옛 activeOnly:true 로 빠짐(진행중만이 남아 있다)');
        if (r.offMe !== false) bad.push(`열쇠 '${pid}' 를 꺼도 보임`);
        if (r.offOther !== true) bad.push(`다른 열쇠 '1' 을 끄자 빠짐`);
        if (r.kind !== 'end') bad.push(`색 종류 ${r.kind}(end 여야 한다)`);
        if (r.label !== via) bad.push(`체크박스 글자 '${r.label}'(새 이름 '${via}' 여야 한다)`);
        if (bad.length) violate('P', `(status) 이름을 '${via}' 로 바꾼 id=${pid} 의 거르기나 색이 어긋났다: ${bad.join(', ')}`, r);
        else ok(`(status) 이름을 바꿔도 id=${pid} 는 체크박스 열쇠로만 걸러지고(진행중만 없음) 종료 색이다`);
      }
    }
    const r2 = await opCodeRename(kind, pid, via, orig);
    if (r2.rec.outcome !== 'success') await cancelInline('code');
    const back = await verifyOp(mid, r2.plan, r2.rec, ctx);
    if (!findRow(back, table, orig)) violate('P', `(${kind}) 원래 이름 '${orig}' 로 되돌리지 못했다(종료 정리가 _zzR 접미사로 되돌린다)`);
    await closeIfOpen('#codeModal');
  }
  return snapshot();
}

/* ────────────────────────────── 15. I7 하드삭제 정책(migadmin 직접) ────────────────────────────── */

const sqlStr = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";

async function phaseHardDelete(snap) {
  curPhase = 'I7-hard-delete';
  log('── I7: 하드삭제 정책(UI엔 삭제 없음 → DB에서 직접 확인) ──');

  // (a) 사용 중인 값 DELETE → FK RESTRICT로 거부돼야 한다(시드 값은 삭제되지 않으므로 안전)
  //   v13: 번호로 지운다. 구분 2, 상태 2 는 FK 가 막더라도 후보로 고르지 않는다(혹시 FK 가 빠졌을 때 시드 행을 잃지 않게, SEED_KEEP_ID 주석)
  const usedOf = (table) => {
    const k = projKeyOf(table);
    const v = snap.projects.map((p) => p[k]).find((id) => id != null && !isSeedKeep(table, id));
    return v == null ? null : v;
  };
  for (const t of ['section_code', 'status_code', 'customer']) {
    const v = usedOf(t);
    if (v == null) continue;
    const label = `${idColOf(t)}=${v}('${(findRowById(snap, t, v) || {}).name || '?'}')`;
    const b = snapshot();
    const r = mysqlRun(`DELETE FROM ${t} WHERE ${idColOf(t)}=${Number(v)};`);
    const a = snapshot();
    if (r.ok) violate('I7', `사용 중인 ${t} ${label} DELETE가 거부되지 않았다(FK RESTRICT 미작동)`, diffSnap(b, a));
    else if (r.errno !== 1451) violate('I7', `사용 중인 ${t} ${label} DELETE가 1451이 아닌 오류로 실패`, { errno: r.errno, err: r.err.trim().split('\n').pop() });
    else ok(`사용 중 ${t} ${label} DELETE 거부(errno 1451)`);
    if (b.hash !== a.hash) violate('I7', `거부된 DELETE인데 DB가 변경됐다(${t} ${label})`, diffSnap(b, a));
  }

  // (b) 미사용 임시값 DELETE → 성공해야 한다. **테스트가 만든 zz* 만** 대상으로 한다. (v13: 참조는 번호로 센다)
  const refd = new Set();
  for (const p of snap.projects) { refd.add('S:' + p.sectionId); if (p.statusId != null) refd.add('T:' + p.statusId); refd.add('C:' + p.customerId); }
  const targets = [];
  const pickTemp = (list, tag, table) => {
    const t = list.find((x) => isTemp(x.name) && !isSeedKeep(table, x.id) && !refd.has(tag + ':' + x.id));
    if (t) targets.push({ table, name: t.name });
  };
  pickTemp(snap.sections, 'S', 'section_code');
  pickTemp(snap.statuses, 'T', 'status_code');
  pickTemp(snap.customers, 'C', 'customer');

  if (!targets.length) {
    log('   임시값이 없어 성공 케이스를 만들 수 없음 → UI로 임시 코드값 1개 생성 후 삭제');
    const nm = tmpCode();
    const r = await opCodeAdd('section', nm);
    if (r.rec.outcome === 'success') targets.push({ table: 'section_code', name: nm });
    else violate('I7', '성공 케이스용 임시 코드값 생성 실패', r.rec.toasts);
  }
  for (const t of targets) {
    const b = snapshot();
    const r = mysqlRun(`DELETE FROM ${t.table} WHERE name=${sqlStr(t.name)};\nSELECT ROW_COUNT();`);
    const a = snapshot();
    const n = r.ok ? Number((rows(r.out)[0] || ['0'])[0]) : -1;
    if (!r.ok) violate('I7', `미사용 임시값 ${t.table} '${t.name}' DELETE가 실패했다`, { errno: r.errno, err: r.err.trim().split('\n').pop() });
    else if (n !== 1) violate('I7', `미사용 임시값 DELETE의 영향 행수가 1이 아니다(${n}) — ${t.table} '${t.name}'`);
    else ok(`미사용 임시값 ${t.table} '${t.name}' DELETE 성공(1행)`);
    if (a.projects.length !== b.projects.length) violate('I7', 'DELETE로 project 행수가 변했다', diffSnap(b, a));
  }
  const after = snapshot();
  invCommon(after);
  return after;
}

/* ───────────────── 15.5 직원 관리 5종(USER-ADMIN §8-8) ─────────────────
 *  등록 → 편집 → 순서 → 퇴사 → 복구 를 **실제 클릭**으로 왕복하고, 매 조작 뒤 U1~U4 를 본다.
 *
 *  ★★ 2026-09-10 결정으로 조작 화면이 「구성원 편집」(#userAdminModal)으로 옮겨 갔다.
 *    진입은 「사용자 정보」의 「구성원 편집」 버튼(#usUserAdmin)이고, 그 버튼은 edit_role='admin'
 *    회신일 때만 DOM 에 생긴다 — 그래서 '버튼이 없다'가 곧 '관리자가 아니다'이고 건너뛰기 조건이다.
 *    그리고 이 구간은 시작할 때 「구성원 보기」가 **관리자에게도** 순수 보기인지 먼저 본다(U6).
 *
 *  ★ 2026-09-10(2차) 버튼 자리가 옮겨져 **클릭 경로가 바뀌었다**: 행에는 [편집]·▲▼ 만 있고,
 *    퇴사·복구는 편집 폼 하단 왼쪽 버튼(#userEdActive)이다 — 그래서 (4)(5) 는 '폼 열기 → 누르기'
 *    두 걸음이고, 성공하면 폼이 닫혔는지까지 본다. 「＋ 직원 등록」은 하단(#uaFoot)으로 내려갔다.
 *
 *  ★ 이 구간은 로그인 계정이 **admin** 일 때만 의미가 있다. editor 로 돌면 첫 조작에서
 *    "직원 정보는 관리자만 고칠 수 있습니다"가 돌아오는데, 그건 결함이 아니라 사전조건 미충족이다 —
 *    그래서 위반이 아니라 **건너뜀**으로 기록한다(없는 실패를 만들어 내지 않는다).
 *  ★ 만드는 계정은 전부 zzU<seed>_* 다. 실명을 새로 넣지 않고, 정리는 sweepTemp 가 시작·종료 양쪽에서 한다.
 *  ★ 마지막 관리자 규칙 때문에 **자기 계정과 실명 계정에는 손대지 않는다** — 조작 대상은 자기가 만든 zzU 뿐이다. */
const tmpUser = () => `zzU${OPT.seed}_${++tempSeq}`;   // login_id 형식 ^[A-Za-z0-9._-]{1,50}$ 를 지킨다

// 「구성원 편집」 열기 — 진입 버튼 자체가 관리자에게만 생기므로, 없으면 그 사실을 그대로 돌려준다.
//   ★ 버튼을 만드는 것은 「사용자 정보」의 권한 조회다(loadUserPerm). 그래서 #btnUser 를 먼저 누른다.
//   ★ 이미 열려 있으면 닫고 다시 연다. 열린 창은 그때의 명부와 「퇴사자 보기」 상태를 들고 있어서
//     (지난 실행이 남긴 창이면 지운 임시 계정까지 든다) 그대로 쓰면 U3, U4 가 화면이 아닌 낡은 상태를 판정한다.
async function openUserAdminModal() {
  const s0 = await state();
  if (s0.uaOpen) {
    await closeIfOpen('#userEditModal');
    if (!(await closeIfOpen('#userAdminModal'))) return await state();   // 못 닫았다: 호출부가 판정 못 함으로 다룬다
  }
  const s1 = await state();
  if (s1.entryBtn !== true) return s1;   // 구버전 페이지(함수 없음) — 호출한 쪽이 건너뛴다
  await ev(`(openUserAdmin(), 1)`);   // J5 — 사용자 정보 입구 대신 같은 함수(관리자 판정은 회신 uaAdmin)
  const s = await waitFor((x) => x.uaOpen && !x.uaBusy, { timeout: 20000, desc: '구성원 편집 열림' });
  return s || (await state());
}

// 「구성원 보기」 열기 — 이 화면에는 편집 컨트롤이 하나도 없어야 한다(관리자에게도).
//  ★ 단계 B 셋째 걸음: 구성원 보기(openMembers, #membersModal)는 main.js 몫이라 메인 창에서 연다.
async function openMembersModal() {
  const s0 = await mstate();
  if (s0.mbOpen) return s0;
  await mev(`(openMembers(), 1)`);   // J5 — 「구성원 보기」 입구는 없어졌다(창·함수는 남음)
  const t0 = Date.now();
  for (;;) {
    const s = await mstate();
    if (s.mbOpen && !s.mbBusy) return s;
    if (Date.now() - t0 > 20000) return s;
    await sleep(120);
  }
}

/** 조작 뒤 공통 검증 — DB 와 화면을 같은 시점에 본다. */
async function verifyUserOp(desc, rec, opts = {}) {
  const users = userSnapshot();
  const s = await waitConverge((x) => !x.uaBusy && !x.uaSaving, 4000);
  invUsers(users, s.mbRows, opts);
  if (rec.outcome === 'success') ok(`직원 조작 성공: ${desc}`);
  else if (rec.denied || /관리자만 고칠 수 있습니다/.test((rec.toasts || []).map((t) => t.msg).join(' '))) {
    log(`   [건너뜀] ${desc} — 권한 거부(로그인 계정이 admin 이 아니다)`);
  } else {
    violate('U0', `직원 조작이 성공하지 않았다: ${desc}`, { outcome: rec.outcome, toasts: rec.toasts });
  }
  return { users, s };
}

async function phaseUserAdmin() {
  curPhase = 'U-user-admin';
  log('── U: 직원 관리 5종(등록·편집·순서·퇴사·복구) ──');
  captureOrderSnapshot();   // (3) 순서 저장이 실직원 서열을 다시 쓴다 — 종료 시 되돌리기 위해 먼저 찍는다

  /* (0) 「구성원 보기」는 관리자에게도 순수 보기다 — 이 구간에서 가장 먼저 본다(2026-09-10 결정). */
  {
    const sv = await openMembersModal();
    if (!sv.mbOpen) violate('U0', '구성원 보기를 열지 못했다');
    else {
      const e = sv.mbEdit || {};
      if (e.bar) violate('U6', '「구성원 보기」에 옛 관리자 막대(#mbAdmin)가 남아 있다 — 편집은 별도 화면이다');
      if (e.lines > 0) violate('U6', `「구성원 보기」에 편집 행 구조(.mba-line)가 ${e.lines}개 있다 — 관리자에게도 없어야 한다`);
      if (e.uops > 0) violate('U6', `「구성원 보기」에 조작 버튼(data-uop)이 ${e.uops}개 있다 — 관리자에게도 없어야 한다`);
      if (!e.bar && !e.lines && !e.uops) ok('「구성원 보기」에 편집 컨트롤 0(관리자에게도)');
    }
    await closeIfOpen('#membersModal', mev);   // 단계 B 셋째 걸음: 메인 창의 창
  }

  let s = await openUserAdminModal();
  if (s.entryBtn !== true) {
    log('   [건너뜀] 「구성원 편집」 진입 버튼이 없다(관리자가 아니다) — 이 구간은 admin 계정으로만 판정된다.');
    return;
  }
  if (!s.uaOpen) { violate('U0', '「구성원 편집」 화면을 열지 못했다 — 이 구간을 판정할 수 없다'); return; }
  invUsers(userSnapshot(), s.mbRows);
  if (s.uaAdmin !== true) {
    log('   [건너뜀] 로그인 계정이 관리자가 아니다(회신에 admin 없음) — 직원 관리 구간은 admin 계정으로만 판정된다.');
    await closeIfOpen('#userAdminModal');
    return;
  }

  const lid = tmpUser();
  let uid = 0;

  /* (0-b) 자리 계약 — 2026-09-10 사용자 결정으로 두 버튼이 자리를 옮겼다.
     「＋ 직원 등록」은 하단(#uaFoot)의 주 버튼이고, 행에는 [편집]뿐이다(퇴사·복구는 편집 폼 하단).
     ★ 클릭 경로보다 **먼저** 본다: 자리가 틀리면 아래 (1)(4)(5) 가 셀렉터 실패로 뭉개져 원인이 안 보인다. */
  {
    const p = await ev(`(function(){ return { foot: !!document.querySelector('#uaFoot #uaNew'),
      barNew: !!document.querySelector('#uaAdmin #uaNew'),
      rowOff: document.querySelectorAll('#uaList [data-uop="off"],#uaList [data-uop="on"]').length }; })()`);
    if (!p || p.foot !== true) violate('U6', '「＋ 직원 등록」이 하단(#uaFoot)에 없다 — 상단 막대에 두면 관리자가 찾지 못한다(2026-09-10)', p);
    else if (p.barNew === true) violate('U6', '「＋ 직원 등록」이 상단 막대에도 남아 있다 — 자리는 하나여야 한다', p);
    else if (p.rowOff > 0) violate('U6', `행에 퇴사·복구 버튼이 ${p.rowOff}개 남아 있다 — 파괴적 동작은 편집 폼 하단으로 옮겼다`, p);
    else ok('직원 관리 자리 계약: 등록=하단 · 행=[편집]만');
  }

  /* (1) 등록 — 「＋ 직원 등록」 → 폼 채우기 → 저장 */
  {
    const t = await ev(`__lt.click('#uaNew')`);
    if (!t || t.ok === false) { violate('U0', '「직원 등록」 버튼을 누르지 못했다', t); return; }
    await waitFor((x) => x.ueOpen, { timeout: 8000, desc: '편집 폼 열림' });
    await ev(`__lt.setVal('#userEdLogin', ${jstr(lid)})`);
    await ev(`__lt.setVal('#userEdName', ${jstr(lid)})`);
    await ev(`__lt.pickOption('#userEdTitle', 0)`);
    await ev(`__lt.pickOption('#userEdOrg', 0)`);
    { const r = await ev(`__lt.setVal('#userEdScope', 'self')`); if (!r || r.value !== 'self') violate('U0', "열람 범위 드롭다운에 'self' 가 붙지 않았다 — 옵션이 없으면 조용히 딴 값이 저장된다", r); }
    { const r = await ev(`__lt.setVal('#userEdRole', 'viewer')`); if (!r || r.value !== 'viewer') violate('U0', "편집 권한 드롭다운에 'viewer' 가 붙지 않았다 — 옵션이 없으면 조용히 딴 값이 저장된다", r); }
    const rec = await doWrite(`직원 등록 ${lid}`, `__lt.click('#userEdSave')`);
    const { users } = await verifyUserOp(`등록 ${lid}`, rec);
    const made = users.find((u) => u.loginId === lid);
    if (rec.outcome === 'success' && !made) violate('U0', `등록이 성공이라 했는데 DB 에 ${lid} 가 없다`);
    if (made) {
      uid = made.uid;
      // 신규는 sort_order 가 NULL 이어야 한다(= 그 소속의 맨 뒤). 관리자가 끌어올리기 전 상태다(§3.1).
      if (made.sort !== null) violate('U0', `신규 등록에 sort_order 가 매겨졌다(${made.sort}) — 신규는 NULL(맨 뒤)이어야 한다`);
    }
  }
  if (!uid) { await closeIfOpen('#userEditModal'); await closeIfOpen('#userAdminModal'); return; }

  /* (2) 편집 — 이름만 바꾼다(권한은 건드리지 않는다: 자기 권한 규칙과 무관한 계정이라도 범위를 좁힌다) */
  {
    const t = await ev(`__lt.click('#uaList [data-uop="edit"][data-uid="${uid}"]')`);
    if (!t || t.ok === false) violate('U0', `편집 버튼을 누르지 못했다(uid=${uid})`, t);
    else {
      await waitFor((x) => x.ueOpen, { timeout: 8000, desc: '편집 폼 열림' });
      await ev(`__lt.setVal('#userEdName', ${jstr(lid + '_r')})`);
      const rec = await doWrite(`직원 수정 ${lid}`, `__lt.click('#userEdSave')`);
      const { users } = await verifyUserOp(`수정 ${lid}`, rec);
      const row = users.find((u) => u.uid === uid);
      if (rec.outcome === 'success' && row && row.name !== lid + '_r') violate('U0', `수정이 성공이라 했는데 이름이 그대로다: ${row.name}`);
      // 로그인 ID 는 넷커스 소유라 바뀌지 않아야 한다(§6).
      if (row && row.loginId !== lid) violate('U0', `수정으로 login_id 가 바뀌었다: ${lid} → ${row.loginId}`);
    }
  }

  /* (3) 순서 — 「순서 편집」 → ▲ 한 번 → 「순서 저장」. 전량 재작성이라 전원이 10 간격이 된다. */
  {
    const t = await ev(`__lt.click('#uaOrderEdit')`);
    if (!t || t.ok === false) violate('U0', '「순서 편집」을 켜지 못했다', t);
    else {
      const s1 = await waitConverge((x) => x.uaOrder === true, 4000);
      const idx = (s1.mbRows || []).findIndex((r) => r.uid === uid);
      if (idx <= 0) log(`   순서: uid=${uid} 가 이미 맨 위이거나 화면에 없다(idx=${idx}) — ▲ 를 건너뛴다`);
      else await ev(`__lt.click('#uaList [data-uop="up"][data-uid="${uid}"]')`);
      const before = (await state()).mbRows.map((r) => r.uid);
      const rec = await doWrite('명부 순서 저장', `__lt.click('#uaOrderSave')`);
      const { users } = await verifyUserOp('순서 저장', rec);
      if (rec.outcome === 'success') {
        const after = users.filter((u) => u.active).map((u) => u.uid);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          violate('U0', '저장한 순서와 DB 순서가 다르다 — 전량 재작성이 화면 순서를 그대로 옮기지 않았다',
            { screen: before.slice(0, 12), db: after.slice(0, 12) });
        }
        const gaps = users.filter((u) => u.active && u.sort !== null).map((u) => u.sort);
        if (gaps.some((v, i) => v !== (i + 1) * 10)) {
          violate('U0', '순서 저장 뒤 sort_order 가 10·20·30… 이 아니다(전량 재작성 계약)', gaps.slice(0, 12));
        }
      }
      if ((await state()).uaOrder === true) await ev(`__lt.click('#uaOrderCancel')`);
    }
  }

  /* (4) 퇴사 — 편집 폼을 열고 하단 왼쪽 [퇴사 처리] → 확인창 한 번. 행은 남고 명부에서만 사라진다.
     ★ 경로가 두 걸음이 됐다(2026-09-10): 행에는 [편집]뿐이라 폼을 먼저 열어야 대상이 정해진다. */
  {
    const t = await ev(`__lt.click('#uaList [data-uop="edit"][data-uid="${uid}"]')`);
    if (!t || t.ok === false) { violate('U0', `퇴사하려고 편집 폼을 열지 못했다(uid=${uid})`, t); }
    else if (!(await waitFor((x) => x.ueOpen, { timeout: 8000, desc: '편집 폼 열림(퇴사)' }))) {
      violate('U0', `편집 버튼을 눌렀는데 폼이 열리지 않았다(uid=${uid})`);
    } else {
      const rec = await doWrite(`퇴사 처리 ${lid}`, `__lt.click('#userEditModal [data-uop="off"][data-uid="${uid}"]')`);
      const { users, s: sc } = await verifyUserOp(`퇴사 ${lid}`, rec);
      const row = users.find((u) => u.uid === uid);
      if (!row) violate('U0', `퇴사 처리로 행이 사라졌다(uid=${uid}) — 퇴사는 is_active=0 이고 행은 남는다(§3.3)`);
      else if (rec.outcome === 'success' && row.active) violate('U0', `퇴사가 성공이라 했는데 is_active 가 1 이다(uid=${uid})`);
      if ((sc.mbRows || []).some((r) => r.uid === uid)) violate('U3', `퇴사 처리했는데 명부에 그대로 보인다(uid=${uid})`);
      //  성공하면 폼이 닫혀야 한다 — 열린 채 남으면 방금 퇴사시킨 사람의 폼에서 [저장]을 또 누를 수 있다.
      if (rec.outcome === 'success' && (await state()).ueOpen !== false) {
        violate('U0', '퇴사 성공 뒤 편집 폼이 닫히지 않았다');
      }
      await closeIfOpen('#userEditModal');
    }
  }

  /* (5) 복구 — 「퇴사자 보기」를 켜야 대상이 보인다. */
  {
    const t = await ev(`__lt.click('#uaInactive')`);
    if (!t || t.ok === false) violate('U0', '「퇴사자 보기」를 켜지 못했다', t);
    else {
      const s1 = await waitFor((x) => (x.mbRows || []).some((r) => r.uid === uid), { timeout: 12000, desc: '퇴사자 표시' });
      if (!s1) violate('U0', `「퇴사자 보기」를 켰는데 대상이 나타나지 않는다(uid=${uid})`);
      else {
        //  복구도 같은 두 걸음이다 — 폼을 열면 같은 버튼이 [복구]로 서 있다(data-uop="on").
        const te = await ev(`__lt.click('#uaList [data-uop="edit"][data-uid="${uid}"]')`);
        if (!te || te.ok === false) violate('U0', `복구하려고 편집 폼을 열지 못했다(uid=${uid})`, te);
        else if (!(await waitFor((x) => x.ueOpen, { timeout: 8000, desc: '편집 폼 열림(복구)' }))) {
          violate('U0', `편집 버튼을 눌렀는데 폼이 열리지 않았다(uid=${uid})`);
        } else {
          const rec = await doWrite(`복구 ${lid}`, `__lt.click('#userEditModal [data-uop="on"][data-uid="${uid}"]')`);
          const { users } = await verifyUserOp(`복구 ${lid}`, rec, { includeInactive: true });
          const row = users.find((u) => u.uid === uid);
          if (rec.outcome === 'success' && row && !row.active) violate('U0', `복구가 성공이라 했는데 is_active 가 0 이다(uid=${uid})`);
          if (rec.outcome === 'success' && (await state()).ueOpen !== false) {
            violate('U0', '복구 성공 뒤 편집 폼이 닫히지 않았다');
          }
          await closeIfOpen('#userEditModal');
        }
      }
    }
  }

  await closeIfOpen('#userEditModal');
  await closeIfOpen('#userAdminModal');

  /* 잔재 0 — 정리는 sweepTemp 가 하지만, **이 구간이 스스로도 확인한다**(09-07 잔재 사고의 교훈). */
  sweepTemp('직원 관리 구간 종료');
  const left = userSnapshot().filter((u) => isTempUser(u.loginId));
  if (left.length) violate('U5', `직원 관리 시험 잔재 ${left.length}건 — 정리가 새고 있다`, left.map((u) => u.loginId));
  else ok('직원 관리 임시 계정 잔재 0');
}

/* ────────────────────────────── 16. 요약 ────────────────────────────── */

function printSummary(finalSnap) {
  const line = '─'.repeat(74);
  console.log('\n' + line);
  console.log('루프 UI 정합성 테스트 요약');
  console.log(line);
  console.log(`시드=${OPT.seed} · 요청 조작수=${OPT.ops} · 실제 기록된 조작=${opLog.length} · 소요 ${((Date.now() - T0) / 1000).toFixed(1)}s`);

  const byOutcome = {};
  for (const o of opLog) byOutcome[o.outcome] = (byOutcome[o.outcome] || 0) + 1;
  console.log('조작 결과 분포: ' + (Object.entries(byOutcome).map(([k, v]) => `${k}=${v}`).join(' · ') || '(없음)'));
  const bad = opLog.filter((o) => o.outcome === 'timeout' || o.outcome === 'trigger-failed' || o.outcome === 'admin-gate');
  if (bad.length) {
    console.log(`\n주의가 필요한 조작 ${bad.length}건:`);
    for (const o of bad.slice(0, 20)) console.log(`  · op#${o.n} [${o.phase}] ${o.desc} → ${o.outcome}`);
  }
  console.log(`오프라인 시나리오 실행: ${['A', 'B', 'C'].map((s) => s + (scenariosRun.has(s) ? '✓' : '✗')).join(' ')}`);

  console.log('\n콘솔 에러 수집(CDP Runtime/Log 채널): ' + consoleErrors.length + '건');
  for (const e of consoleErrors.slice(0, 15)) console.log(`  · [${e.phase}/op#${e.op}] ${e.src}: ${String(e.text).slice(0, 200)}`);
  if (consoleErrors.length > 15) console.log(`  · … 외 ${consoleErrors.length - 15}건`);

  console.log('\n최종 DB 상태:');
  if (finalSnap) {
    console.log(`  project ${finalSnap.projects.length}행 (시작 ${PROJECT_N0}행)`);
    console.log(`  section_code : ${finalSnap.sections.map((x) => `${x.name}(${x.sort}${x.active ? '' : ',숨김'})`).join(', ')}`);
    console.log(`  status_code  : ${finalSnap.statuses.map((x) => `${x.name}(${x.sort}${x.active ? '' : ',숨김'})`).join(', ')}`);
    console.log(`  customer     : ${finalSnap.customers.map((x) => x.name + (x.active ? '' : '(숨김)')).join(', ')}`);
    const leftovers = [...finalSnap.sections, ...finalSnap.statuses, ...finalSnap.customers].filter((x) => isTemp(x.name) || /_zzR\d+$/.test(x.name));
    console.log(`  테스트 잔여 임시값: ${leftovers.length ? leftovers.map((x) => x.name).join(', ') : '없음'}`);
    //  ★ 출력만 하면 아무도 안 읽는다 — 2026-09-07 까지 18건이 그렇게 쌓였다. 잔재는 **위반**이다.
    if (leftovers.length) violate('FIN', `테스트 잔여 임시값 ${leftovers.length}건 — 정리가 새고 있다`, leftovers.map((x) => x.name));
    console.log(`  스냅샷 해시: ${finalSnap.hash}`);
  }
  /* 코드 순서 복원(sweepTemp 6). 최종 스냅샷이 있으면 시작 순번과 다시 대조한다. 어긋나면 개발 DB 가 섞인 채 남은 것이라 위반이다. */
  if (__codeOrderSnap) {
    const n = (t) => (__codeOrderSnap[t] || []).length;
    console.log(`  코드 순서 복원: 스냅샷 구분 ${n('section_code')}행, 상태 ${n('status_code')}행, 되돌린 행 ${__codeOrderStat.changed}`
      + (__codeOrderStat.failed.length ? `, 실패 ${__codeOrderStat.failed.join(', ')}` : ''));
    if (__codeOrderStat.failed.length) violate('FIN', `코드 순서 복원 실패 ${__codeOrderStat.failed.length}건, 개발 DB 순서가 섞인 채 남았을 수 있다`, __codeOrderStat.failed);
    if (finalSnap) {
      const off = [];
      for (const [table, , key] of CODE_ORDER_TABLES) {
        const now = new Map(finalSnap[key].map((x) => [x.id, x.sort]));
        for (const [id, sort] of __codeOrderSnap[table]) if (now.has(id) && now.get(id) !== sort) off.push(`${table}:${id} ${sort} → ${now.get(id)}`);
      }
      if (off.length) violate('FIN', `코드 순서가 시작 스냅샷과 다르다 ${off.length}행, 복원이 새고 있다`, off);
    }
  } else {
    console.log('  코드 순서 복원: 스냅샷 없음(선행 정리 전에 끝남)');
  }

  console.log('\n' + line);
  if (violations.length === 0) {
    console.log('위반된 불변식: 없음  ✓');
  } else {
    console.log(`위반된 불변식: ${violations.length}건`);
    for (const v of violations) console.log(`  ✗ [${v.inv}] op#${v.op} (${v.phase}) ${v.desc}`);
  }
  console.log(line);
  console.log(`재현: node tests/loop-ui-integrity.mjs --seed=${OPT.seed} --ops=${OPT.ops}${OPT.offline ? '' : ' --no-offline'}`);
  console.log(line);
}

/* ────────────────────────────── 17. 진입점 ────────────────────────────── */

async function selfcheck() {
  log('--selfcheck: DB 계층만 읽기 전용 점검(위젯 불필요, 쓰기 없음)');
  if (!existsSync(MYSQL)) { console.error(`mysql.exe를 찾을 수 없습니다: ${MYSQL} (--mysql=경로)`); process.exit(2); }
  const s = snapshot();
  PROJECT_N0 = s.projects.length;
  log(`스냅샷 OK — project ${s.projects.length} · customer ${s.customers.length} · section ${s.sections.length} · status ${s.statuses.length} · hash ${s.hash}`);
  invCommon(s);
  const probe = appProbe();
  log(`앱 계정(${OPT.appUser}) 접속 가능=${probe.connected}${probe.errno ? ' errno=' + probe.errno : ''}`);
  const pl = mustQuery(`SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE user='${OPT.appUser}';`, 'processlist');
  log(`앱 계정 세션 수=${pl[0][0]}`);
  // 기대모델 계산이 도는지 확인(쓰기 없음)
  const plan = { table: 'section_code', kind: 'add', name: 'zzSelfCheck' };
  const exp = expectAfter(s, plan, true);
  log(`기대모델 검산: add 후 section_code ${exp.sections.length}행, 새 sort=${exp.sections[exp.sections.length - 1].sort}`);
  //  v13: P 구간이 보는 시드 행 둘(구분 2, 상태 2)이 있는지(읽기만)
  for (const t of ['section_code', 'status_code']) {
    const r = findRowById(s, t, SEED_KEEP_ID[t]);
    if (!r) violate('P', `${t} ${idColOf(t)}=${SEED_KEEP_ID[t]} 행이 없다(시드 행 누락)`);
    else log(`시드 행 ${t} ${SEED_KEEP_ID[t]} = '${r.name}'${r.active ? '' : ' (숨김)'}`);
  }
  printSummary(s);
  process.exit(violations.length ? 1 : 0);
}

async function main() {
  if (!existsSync(MYSQL)) { console.error(`mysql.exe를 찾을 수 없습니다: ${MYSQL}\n  → --mysql=<경로>로 지정하세요.`); process.exit(2); }
  if (OPT.selfcheck) return selfcheck();

  log(`루프 UI 정합성 테스트 시작 — seed=${OPT.seed} ops=${OPT.ops} port=${OPT.port} offline=${OPT.offline}`);

  //  ★ 단계 B 셋째 걸음: 메인 창에 붙어 관리 창을 열고(openAdminHub), 관리 창에 따로 붙는다. 조작과 판정은 관리 창(cdp)에서 한다.
  //    허브는 내리고(HIDE_HUB_JS) 단독 흐름으로 돈다(loop-trash, loop-user-admin 과 같은 길, tests/loop-adminwin.mjs).
  mainCdp = await Cdp.attach(OPT.port, 'main');
  log(`CDP 연결(메인 창): ${mainCdp.target.url}`);
  try { await openAdminWindow(OPT.port, (e) => mainCdp.evaluate(e), 'section'); }
  catch (e) { console.error('\n[판정 없음] ' + e.message + '\n  관리 화면(구분, 상태, 발주처)은 관리 창에만 있다. 관리자(admin) 계정으로 로그인해 돌린다.'); process.exit(2); }
  for (let t = 0; ; t++) {
    try { cdp = await Cdp.attach(OPT.port, 'admin'); break; }
    catch (e) { if (t >= 30) { console.error('\n[판정 없음] ' + e.message); process.exit(2); } await sleep(500); }
  }
  for (let i = 0; i < 100 && !(await ev(ADMIN_HUB_OPEN_JS)); i++) await sleep(150);
  await ev(HIDE_HUB_JS);
  //  허브를 내리면 붙어 있던 화면(구분·상태)이 단독으로 열린 채 남는다. 예전처럼 모달이 닫힌 상태에서 시작한다(허브는 이미 숨어 있어 건드리지 않는다).
  await ev(`(function(){ document.querySelectorAll('.overlay').forEach(function(o){ if(o.id !== 'adminHub' && isOverlayOpen(o)) closeOverlay(o); }); return 1; })()`);
  await sleep(300);
  log(`CDP 연결(관리 창): ${cdp.target.url}`);
  cdp.on('Runtime.exceptionThrown', (p) => {
    const d = (p && p.exceptionDetails) || {};
    consoleErrors.push({ src: 'exceptionThrown', phase: curPhase, op: curOp, text: `${d.text || ''} ${(d.exception && (d.exception.description || d.exception.value)) || ''}`.trim() });
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (!p || (p.type !== 'error' && p.type !== 'warning')) return;
    consoleErrors.push({ src: 'console.' + p.type, phase: curPhase, op: curOp, text: (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type)).join(' ') });
  });
  cdp.on('Log.entryAdded', (p) => {
    const e = (p && p.entry) || {};
    if (e.level !== 'error' && e.level !== 'warning') return;
    consoleErrors.push({ src: 'log.' + e.level, phase: curPhase, op: curOp, text: `${e.text || ''} ${e.url || ''}`.trim() });
  });
  await cdp.send('Runtime.enable');
  try { await cdp.send('Log.enable'); } catch (_) { /* WebView2 버전에 따라 없을 수 있음 */ }

  const installed = await ev(INSTALL_JS);
  log(`페이지 헬퍼 __lt 주입(관리 창): ${installed}`);
  log(`페이지 헬퍼 __lt 주입(메인 창): ${await mev(INSTALL_JS)}`);   // 단계 B 셋째 걸음: 구성원 보기, 관계 고르기 판정용

  /* ── 사전조건 확인(인증은 하지 않는다 — 확인만) ── */
  curPhase = 'preflight';
  let s = await state();
  if (s.host !== true) { console.error('\n[중단] 위젯(HOST) 컨텍스트가 아닙니다. 브라우저가 아니라 TaskCalendarWidget에 붙어야 합니다.'); process.exit(2); }
  if (!s.loginId) {
    console.error('\n[중단] 로그인 상태가 아닙니다(currentUser 없음).');
    console.error('  이 테스트는 로그인 UI 왕복을 수행하지 않습니다 — 위젯에서 먼저 로그인해 두세요.');
    console.error('  → 그 계정의 taskmgr.app_user.edit_role이 editor 또는 admin이어야 합니다(쓰기 관문 판정 기준).');
    process.exit(2);
  }
  ok(`사전조건 OK — HOST=true, 로그인=${s.loginId}`);

  if (s.dbOnline !== true) {
    log('dbOnline=false → 지금 새로고침으로 온라인 확보 시도');
    s = (await forceReload(true)) || (await state());
  }
  if (s.dbOnline !== true) { console.error('\n[중단] DB에 연결되지 않았습니다(dbOnline=false). MySQL/계정 잠금 상태를 확인하세요.'); process.exit(2); }

  const swept = sweepTemp('선행 정리 — 이전 실행 잔재');   // ★ 강제 종료된 이전 실행이 남긴 zz* 를 먼저 걷어낸다(시작 해시가 오염되지 않게)
  //  ★ DB 를 밖에서 바꿨으면 위젯의 코드표 캐시도 다시 맞춘다 — 안 맞추면 첫 op 의 I6 가 지운 zzT* 를 아직 든
  //    드롭다운과 비교해 '불일치' 로 운다(2026-09-07 실측: 선행 정리 19건 뒤 I6 2건).
  //  ★ 위젯의 드롭다운 소스(offSections/offStatuses/dbCustomers)는 #dbReload 가 아니라 loadCodes/loadCustomers 로만 갱신된다
  //    (reconverge 의 주석 참조). 직전 실행이 종료 정리로 DB 만 바꾸고 끝났거나 강제 종료됐으면 위젯은 유령을 들고 있다 —
  //    그래서 정리한 게 없어도 **항상** 재조회시킨다. 안 하면 op#1 의 I6 가 유령 목록과 비교해 운다(2026-09-07 실측).
  await resyncDropdowns();
  let snap = snapshot();
  captureCodeOrderSnapshot(snap);   // 선행 정리 뒤라 이번 시드의 임시 행은 없다. 종료 정리(sweepTemp 6)가 이 순서로 되돌린다.
  PROJECT_N0 = snap.projects.length;
  log(`시작 DB — project ${snap.projects.length} · customer ${snap.customers.length} · section ${snap.sections.length} · status ${snap.statuses.length} · hash ${snap.hash}`);
  if (PROJECT_N0 !== 14) log(`  (참고) 과제 행수가 14가 아닙니다(${PROJECT_N0}) — 이 값을 기준선으로 고정합니다.`);
  invCommon(snap);

  /* ── 오프라인 시나리오 주입 지점(시드·ops에 의해 결정론적) ── */
  const inject = new Map();
  if (OPT.offline) {
    const put = (pos, tag) => { let p = Math.max(1, Math.min(OPT.ops, pos)); while (inject.has(p)) p++; if (p <= OPT.ops) inject.set(p, tag); };
    put(Math.floor(OPT.ops * 0.25), 'A');
    put(Math.floor(OPT.ops * 0.50), 'C');
    put(Math.floor(OPT.ops * 0.75), 'B');
  }

  /* ── 메인 루프 ── */
  curPhase = 'loop';
  for (let i = 1; i <= OPT.ops; i++) {
    curOp = i;
    curPhase = 'loop';
    try {
      snap = await runRandomOp(snap);
    } catch (e) {
      violate('RUN', `조작 실행 중 예외: ${e.message}`);
      snap = snapshot();
      try { await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal'); } catch (_) { }
    }
    if (i % 10 === 0 || OPT.verbose) log(`진행 ${i}/${OPT.ops} · 위반 누적 ${violations.length}`);

    const tag = inject.get(i);
    if (tag) {
      try {
        snap = tag === 'A' ? await scenarioA() : tag === 'B' ? await scenarioB() : await scenarioC(snap);
      } catch (e) {
        violate(tag, `시나리오 ${tag} 실행 중 예외: ${e.message}`);
        goOnline();
        snap = snapshot();
      }
      curPhase = 'loop';
    }
  }

  /* ── 루프에서 못 넣은 시나리오는 끝에서 반드시 한 번 ── */
  if (OPT.offline) {
    for (const tag of ['A', 'B', 'C']) {
      if (scenariosRun.has(tag)) continue;
      try {
        snap = tag === 'A' ? await scenarioA() : tag === 'B' ? await scenarioB() : await scenarioC(snap);
      } catch (e) { violate(tag, `시나리오 ${tag} 실행 중 예외: ${e.message}`); goOnline(); snap = snapshot(); }
    }
  }

  /* ── P 구분 2, 상태 2 도 다른 코드와 같다(PROJECT-ADMIN-UX §1.4) ── */
  curOp = OPT.ops;
  try { snap = await phaseFixedCodes(snap); }
  catch (e) { violate('P', `구분 2, 상태 2 검사 중 예외: ${e.message}`); snap = snapshot(); try { await closeIfOpen('#codeModal'); } catch (_) { } }

  /* ── I7 하드삭제 정책 ── */
  try { snap = await phaseHardDelete(snap); }
  catch (e) { violate('I7', `하드삭제 검사 중 예외: ${e.message}`); snap = snapshot(); }

  /* ── U 직원 관리 5종(USER-ADMIN §8-8) ── */
  //  ★ 코드값·발주처 구간 **뒤에** 둔다: 이 구간은 모달을 갈아타므로 앞 구간의 화면 상태를 흔든다.
  //    그리고 실패해도 앞 구간의 판정이 이미 끝나 있어야 원인이 섞이지 않는다.
  try { await phaseUserAdmin(); }
  catch (e) { violate('U0', `직원 관리 검사 중 예외: ${e.message}`); }

  /* ── 최종 재수렴 ── */
  curPhase = 'final';
  sweepOnce('정상 종료');                      // ★ 재수렴 **앞**에서 — 뒤에 두면 DB 만 바뀌고 위젯은 유령을 든 채 끝난다(실측: 다음 실행 op#1 I6)
  try { snap = await reconverge(); } catch (e) { violate('FIN', `최종 재수렴 중 예외: ${e.message}`); snap = snapshot(); }
  try { await closeIfOpen('#codeModal'); await closeIfOpen('#customerModal'); } catch (_) { }
  /* ★ 모달 누수 — 라운드가 끝났는데 휴지통·이름대조 확인창이 열린 채면 다음 실행의 첫 클릭이 그 위에서
     사라진다(그리고 원인은 엉뚱한 케이스에서 터진다). 닫지 않고 **보고만** 한다: 닫아 버리면
     '누가 열어 두었나'가 영영 안 보인다. */
  try {
    const leak = await state();
    if (leak && (leak.trOpen || leak.ctOpen)) {
      violate('FIN', `종료 시 모달이 열린 채로 남았다(휴지통=${leak.trOpen} · 이름대조 확인창=${leak.ctOpen})`);
    }
    //  직원 관리 창도 본다. 남으면 다음 실행의 직원 관리 구간이 낡은 명부로 시작한다(2026-10-26 U3, U4 의 원인).
    //  단계 B 셋째 걸음: 구성원 보기는 메인 창에 있다. 메인 창 상태에서 읽는다.
    let mbLeak = false; try { mbLeak = !!(await mstate()).mbOpen; } catch (_) { }
    if (leak && (leak.uaOpen || leak.ueOpen || mbLeak)) {
      violate('FIN', `종료 시 직원 관리 창이 열린 채로 남았다(구성원 편집=${leak.uaOpen}, 직원 폼=${leak.ueOpen}, 구성원 보기=${mbLeak})`);
    }
    //  누수가 없으면 관리 창을 닫는다(허브 닫기 = 창 닫기). 누수가 있으면 '누가 열어 두었나'를 보게 그대로 둔다.
    else if (leak && !leak.trOpen && !leak.ctOpen) { try { await closeAdminWindow(OPT.port, (e) => cdp.evaluate(e)); } catch (_) { } }
  } catch (_) { }

  printSummary(snap);
  cdp.close();
  try { mainCdp.close(); } catch (_) { }
  process.exit(violations.length ? 1 : 0);
}

main().catch((e) => {
  console.error('\n[치명] ' + (e && e.stack ? e.stack : e));
  emergencyUnlock();
  sweepOnce('치명 예외');
  printSummary(null);
  process.exit(1);
});
