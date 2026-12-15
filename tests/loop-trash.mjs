#!/usr/bin/env node
/* =====================================================================================
 * tests/loop-trash.mjs — 휴지통(영구 삭제) 실동작 루프 시험 · docs/TRASH-DELETE §8-8
 *
 * ★ 이 파일은 `node tests/run-tests.mjs` 의 기본 스위트에 **포함되지 않는다**.
 *   러너는 `*.test.mjs` 만 모으므로 확장자를 `.mjs` 로 둔 것만으로 자동수집에서 빠진다.
 *   실 DB·실 위젯이 필요한 시험을 상시 게이트에 넣지 않는 이유는 늘 같다 — 없는 실패를 만들지 않기 위해서다.
 *
 * 무엇을 하나:
 *   이미 떠 있는 위젯(TC_DEBUG_PORT=9222, **admin 로그인**)에 CDP 로 붙어, 다섯 표(과제·인력·발주처·구분·상태)를
 *   시험 접두(zzP·zzU·zzC·zzT)로 만들고 → 숨기고 → 휴지통에서 보고 → 복구하고 → 이름을 틀리게 쳐 보고 →
 *   이름을 맞춰 지운다. 화면 경로(#trList 의 실제 버튼 · confirmBox · confirmTyped)와 호스트 계약(메시지 직접
 *   전송)을 **둘 다** 지난다 — 화면이 먼저 막아 주는 것과 호스트가 막는 것은 다른 사실이고, 설계 §4.2 가
 *   "힌트와 판정이 갈리면 판정이 이긴다" 를 못 박았기 때문이다.
 *
 * 케이스(각 케이스 끝에 불변식):
 *   C00 sweep + 스냅샷(실행 수 · schema_version · 로그인 계정 권한 · trashGet 이 admin:true 와 목록 다섯)
 *   C01 과제  — 등록 → 편입 → 숨김 → 휴지통 → **화면으로 복구** → 카탈로그 복귀 → 숨김 →
 *               이름 오타(화면: 버튼 안 켜짐 / 호스트: 거부) → 이름 일치 → DB 0행 · 카탈로그 0 · 편입분 dbGone
 *   C02 인력(기록 0)   — 등록 → 퇴사 → 삭제 ok → app_user, cal_project_watch, cal_user_rev 0행(부속 2표, 구조 22)
 *   C03 인력(기록 2)   — 기록을 심고 퇴사 → deletable:false · why 문장 그대로 → 화면 버튼 disabled+title →
 *                        호스트로 우회해도 같은 문장으로 거부 → 행 유지(is_active=0)
 *   C04 코드 3종       — 숨긴 과제가 쓰는 값은 거부 → 그 과제를 지우면 삭제 가능 → 복구 시 sort_order=MAX+10
 *   C05 활성 항목 거부 — 숨기지 않은 과제에 trashDelete → 거부(화면 우회)
 *   C06 알 수 없는 대상 / 이미 없는 항목
 *   C07 자기 계정      — **활성 관문(②)이 언제나 먼저다.** 자기 계정 문장은 실동작으로 닿지 않는다(§11-22)
 *   C09 이미 복구됨    — 숨김 → 복구 → **한 번 더 복구** → '이미 복구된 항목입니다. 목록을 새로고침합니다.'
 *   C10 확인창 취소    — confirmTyped 의 [data-close] **실클릭** → 호스트로 아무것도 나가지 않는다
 *   C11 사유 가시화    — 기록 있는 퇴사자의 why 가 **보이는 줄**(.set-hint[data-trwhy])로 그려진다(툴팁만으로는 안 보인다)
 *   C12 쓰기 중 잠금   — [복구] → [확인] 그 순간 #trList 의 버튼 전부 disabled + #trashModal[data-busy=1] → 회신 뒤 해제
 *   C13 구분 2(선진행), 상태 2(종료)도 다른 코드와 같다(PROJECT-ADMIN-UX §1.4, 2026-10-26 에 보호와 묶인 규칙을 지웠다):
 *                        zz 과제가 두 행을 붙든 채 숨김 → 휴지통에 보임 → 영구 삭제는 '쓰는 과제' 문장으로 거부(확인 이름도 틀리게,
 *                        시드 행을 지우는 요청은 없다) → 휴지통 복구 → 순번을 SQL 로 원래대로. 구분 2 과제도 날짜와 상태가 그대로 앉고,
 *                        개명 뒤에도 거르기는 상태 체크박스 열쇠(번호)로만 한다('진행중만' 없음, 숨김과 이름은 반드시 되돌린다)
 *
 * v13(docs/CODE-TABLE-IDS.md §3, §4): 코드는 번호로 주고받는다. saveProject 는 sectionId/customerId/statusId,
 *   saveUser 는 titleId, 발주처/코드 관리는 customerId 와 id, 휴지통 키는 과제만 uid 이고 나머지는 번호 문자열이다.
 *   확인 입력(confirm)은 여전히 이름이다.
 *   C08 비관리자       — 로그인 계정을 잠시 editor 로 내린다(**반드시 복원**): #uaTrash 부재 · admin:false · 삭제 거부
 *
 * 진입 문은 **둘**이다(2026-09-18 사용자 결정 · §5.0) — 「사용자 정보」에는 휴지통이 없다:
 *   · 과제·발주처·구분·상태 → 「공식 과제 (DB)」 하단 줄의 #offTrash(위젯에서만 보인다) → openTrash('project')
 *   · 퇴사자·숨긴 소속·직급 → 「구성원 편집」 상단 막대의 「휴지통」(#uaTrash · 관리자에게만 생긴다) → openTrash('user')
 *   들어온 문(__trScope)이 보이는 탭을 정한다: 과제 쪽 넷 · 사람 쪽 셋(구성원 · 직급 · 소속 — ADMIN-HUB-3 M3 · 순서 ADMIN-HUB-4 N6).
 *   ★ 머리말은 두 문 모두 「휴지통」이다(M5 — 예전: 사람 쪽 「퇴사자 휴지통」). 소속·직급 탭의 복구 실동작은 loop-org-title(C04 · C09 · C09b)이 본다.
 *
 * 불변식(케이스마다):
 *   I1 다섯 표의 **실행(zz 아닌 행) 수**가 시작과 같다
 *   I2 실행 내용 해시 불변(과제 is_active · 직원 권한/활성 · 코드 활성·순번까지) — C08 만 스스로 재기준
 *   I3 schema_version 불변
 *   I4 로그인 계정이 활성 admin(C08 안에서만 예외 · 그 케이스가 스스로 되돌리고 읽어서 확인한다)
 *   그리고 종료 뒤 **zz 잔재 0** — 이 시험은 데이터를 남기지 않는다.
 *
 * 전제(이 스크립트가 하지 않는 것):
 *   · 위젯을 띄우거나 닫지 않는다. 9222 에 **admin 으로 로그인된 채** 떠 있어야 한다(아니면 판정 없음 = exit 2).
 *   · 앱 코드를 고치지 않는다. 가로채기는 호스트 왕복(hostRequest)과 푸시 둘(__projectSaved ·
 *     __applyProjects)을 **감싸는** 것뿐이고 원본을 반드시 그대로 호출한다.
 *     ★ 2026-09-14: 직원·휴지통 쓰기의 공용 회신함(__userSaved · __trashDone)이 사라지고 왕복이 됐다 —
 *       그래서 그 둘을 감싸던 자리가 hostRequest 한 곳으로 모였다(u·t 갈래는 명령 이름으로 가른다).
 *     ★ 휴지통 목록 계수기(ta)도 같은 자리에서 센다 — 회신에 `trash` 가 실려 오면 오른다. 옛 판은
 *       푸시(__applyTrash)를 감싸 셌는데, 그 방출부도 수신부도 사라져 감쌀 것이 없다(§11-30).
 *   · 실행(zz 아닌 행)은 만들지도 고치지도 지우지도 않는다. TRUNCATE·스키마 변경 없음.
 *
 * 실행:
 *   $env:TC_TEST_DB_ADMIN_PW='...'   (bash: export TC_TEST_DB_ADMIN_PW=...)
 *   node tests/loop-trash.mjs [--seed=N] [--port=9222] [--budget=120] [-v]
 *
 * 종료코드: 0 = 전부 통과 · 1 = 위반 있음 · 2 = 판정 없음(전제 미충족)
 * 배포 게이트: **무작위 시드 5회 연속 통과**(설계 §8-8). 실패하면 1부터 다시 센다.
 *
 * ★ 2026-12-15 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.8)에서 코드만 읽고 고쳤다. 실위젯으로 돌려 보지 못했다.
 *   관리 창은 web/admin.html?win=admin(core + admin 만)이다. 고친 곳: 사용자 정보의 권한 다시 읽기(loadUserPerm, main.js 몫)와
 *   그 화면의 문(#usUserAdmin, #usTrash) 부재 확인을 메인 창(mainCdp)으로 옮겼다(C00 ③, C08 ①과 복원).
 *   편입과 해제(appSubscribe, appUnsubscribe)는 전부터 메인 창에서 main.js 의 offSubscribeFromCatalog 를 부른다. 앱 화면에는 그 함수를
 *   부르는 길이 없다(공식 과제 단독 찾아보기의 편입 칸이 메인 창 문서에 없다). 그 함수를 지우면 C01 등 편입을 쓰는 케이스가 깨진다.
 * ===================================================================================== */

import { spawnSync } from 'node:child_process';
import { isAdminWinUrl, isMainWinUrl, openAdminWindow, ADMIN_HUB_OPEN_JS, HIDE_HUB_JS, closeAdminWindow } from './loop-adminwin.mjs';

/* ────────────────────────────── 0. 인자·자격증명 ────────────────────────────── */

const ARG = new Map(process.argv.slice(2).map((a) => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? '1'] : [a, '1'];
}));
const OPT = {
  seed: Number(ARG.get('seed') || Date.now() % 100000),
  port: Number(ARG.get('port') || process.env.TC_DEBUG_PORT || 9222),
  budget: Number(ARG.get('budget') || 120),
  verbose: ARG.has('verbose') || ARG.has('v'),
  mysql: process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe',
  db: process.env.TC_TEST_DB_NAME || 'taskcalendar',
  adminUser: process.env.TC_TEST_DB_ADMIN_USER || 'root',
  adminPw: process.env.TC_TEST_DB_ADMIN_PW || '',   // ← 비밀. 소스에 기본값 없음(이 파일은 커밋된다)
};
if (ARG.has('help') || ARG.has('h')) {
  console.log(`사용법: node tests/loop-trash.mjs [옵션]
  --seed=N      무작위 시드(기본: 시각). 같은 시드면 같은 zz 이름이 만들어진다 — 재현은 이것만 맞추면 된다
  --port=N      CDP 포트(기본 ${OPT.port})
  --budget=N    이 초를 넘기면 경고(기본 120)
  -v            케이스별 상세 로그`);
  process.exit(0);
}
if (!OPT.adminPw) {
  console.error('[판정 없음] DB 관리자 비밀번호가 없습니다. 환경변수 TC_TEST_DB_ADMIN_PW 로 지정하세요.');
  console.error("            PowerShell:  $env:TC_TEST_DB_ADMIN_PW = '<비번>'");
  console.error("            bash:        export TC_TEST_DB_ADMIN_PW='<비번>'");
  process.exit(2);
}

const T0 = Date.now();
const el = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's';
const log = (...a) => console.log(el(), ...a);
const vlog = (...a) => { if (OPT.verbose) console.log(el(), '   ·', ...a); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ────────────────────────────── 1. 판정 기록 ────────────────────────────── */

let pass = 0, fail = 0;
const FAILED = [];
const SKIPPED = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; if (OPT.verbose) console.log(el(), `  ✓ ${name}`); return true; }
  fail++; FAILED.push(name + (detail ? ' — ' + detail : ''));
  console.log(el(), `  ✗ ${name}${detail ? ' — ' + String(detail).slice(0, 300) : ''}`);
  return false;
}
function okq(name, cond, detail = '') {   // 통과도 반드시 보이게(케이스 요약용)
  if (cond) { pass++; console.log(el(), `  ✓ ${name}`); return true; }
  return ok(name, cond, detail);
}
function skip(name, why) { SKIPPED.push(`${name} — ${why}`); console.log(el(), `  ↷ [건너뜀] ${name} — ${why}`); }
function note(msg) { console.log(el(), `  · ${msg}`); }

/* ────────────────────────────── 2. MySQL 계층 ────────────────────────────── */
/*  ★ 이 저장소의 함정을 그대로 물려받는다(tests/loop-report-wiring.mjs §머리말 실측):
 *    mysql.exe 는 머신 부하가 있을 때 **종료코드 0 인데도 stdout 을 통째로 잃는다**(≈0.9%).
 *    그런데 문장 자체는 실행된다 — "그냥 재시도" 하면 쓰기가 두 번 적용된다.
 *    재시도 자격은 **다시 적용해도 결과가 같은 문장인가** 로만 가른다:
 *      readOnly(기본)   — 읽기
 *      idempotent:true  — 범위 고정 DELETE · 절대값 UPDATE 처럼 증분이 아닌 쓰기
 *    이 파일의 쓰기는 넷뿐이고 전부 자격이 있다: zz 잔재 DELETE(범위 고정) · 로그인 계정 복원(절대값) ·
 *    C08 강등(절대값) · C03 기록 심기(고정 키 — 같은 키를 먼저 지우고 넣으므로 재적용 결과가 같다).
 *  ★ 비밀번호는 **명령줄에 싣지 않는다**(-p 금지). 자식 프로세스 환경변수 MYSQL_PWD 로만 넘긴다 —
 *    명령줄은 같은 PC 의 다른 사용자에게도 보인다.                                                */
const EOF = '__TCEOF__';
let truncSeen = 0;
function sql(q, { readOnly = true, idempotent = false, what = 'SQL' } = {}) {
  const tries = (readOnly || idempotent) ? 3 : 1;
  for (let i = 1; i <= tries; i++) {
    const r = spawnSync(OPT.mysql,
      [`-u${OPT.adminUser}`, '--default-character-set=utf8mb4', '-N', '-B',
       '--connect-timeout=5', '-D', OPT.db],
      { input: Buffer.from(q + `;\nSELECT '${EOF}';\n`, 'utf8'), maxBuffer: 64 << 20, windowsHide: true,
        timeout: 30000, env: { ...process.env, MYSQL_PWD: OPT.adminPw } });
    if (r.error) throw new Error(`${what} 실행 실패: ${r.error.message}`);
    const out = (r.stdout || Buffer.alloc(0)).toString('utf8');
    const err = (r.stderr || Buffer.alloc(0)).toString('utf8');
    if (r.status !== 0) {
      const line = err.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/Using a password/.test(l))[0] || '(stderr 없음)';
      throw new Error(`${what} 실패: ${line}`);
    }
    if (!out.includes(EOF)) {
      truncSeen++;
      if (i < tries) continue;
      const line = err.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/Using a password/.test(l))[0] || '(없음)';
      throw new Error(`${what}: mysql 이 종결 마커를 내지 않았다 — 결과를 믿을 수 없다 ` +
        `(종료코드=${r.status} · stdout ${out.length}자 · stderr=${line} · 시도 ${i}/${tries}). ` +
        (readOnly || idempotent ? '재시도까지 전부 실패했다.'
          : '★ 재시도 자격이 없어 한 번만 보냈다 — 실측상 문장 자체는 적용됐을 가능성이 높다. DB 를 직접 확인할 것.'));
    }
    //  -B(batch) 출력의 이스케이프 복원: \t \n \r \0 \\ — 한글 이름이 그대로 오도록.
    const unesc = (s) => {
      if (s.indexOf('\\') < 0) return s;
      let o = '';
      for (let k = 0; k < s.length; k++) {
        if (s[k] !== '\\' || k === s.length - 1) { o += s[k]; continue; }
        const c = s[++k];
        o += c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : c === '0' ? '\0' : c;
      }
      return o;
    };
    return out.split(/\r?\n/).filter((l) => l.length && l !== EOF).map((l) => l.split('\t').map(unesc));
  }
}
const esc = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
/** 스칼라 한 개(없으면 0) — COUNT 확인이 이 파일 판정의 절반이라 짧은 이름을 준다. */
const n1 = (q, what = '수 조회') => { const r = sql(q, { what }); return r.length ? Number(r[0][0]) : 0; };
const s1 = (q, what = '값 조회') => { const r = sql(q, { what }); return r.length ? r[0][0] : null; };

/* ── 스냅샷 ────────────────────────────────────────────────────────────────
 *  실행(zz 아닌 행)의 **수**와 **내용 해시**를 함께 뜬다. 수만 보면 "한 줄 지우고 한 줄 넣은" 변화가 통과한다.
 *  ★ GROUP_CONCAT 은 기본 1024 바이트에서 **조용히 잘린다** — 잘린 해시는 앞부분만 보므로 방어가 반쪽이 된다.
 *    그래서 세션 변수를 먼저 올린다. ORDER BY 를 넣는 이유는 행 순서가 바뀌어도 해시가 흔들리지 않게.        */
const SNAP_SQL = (me) => `
SET SESSION group_concat_max_len=8388608;
SELECT 'P', COUNT(*) FROM project      WHERE project_name NOT LIKE 'zzP%';
SELECT 'U', COUNT(*) FROM app_user     WHERE login_id     NOT LIKE 'zzU%';
SELECT 'C', COUNT(*) FROM customer     WHERE name         NOT LIKE 'zzC%';
SELECT 'S', COUNT(*) FROM section_code WHERE name         NOT LIKE 'zzT%';
SELECT 'T', COUNT(*) FROM status_code  WHERE name         NOT LIKE 'zzT%';
SELECT 'V', v FROM cal_schema_meta WHERE k='db_structure_version';
SELECT 'M', edit_role, CAST(is_active AS CHAR), CAST(user_id AS CHAR), name FROM app_user WHERE login_id=${esc(me)};
SELECT 'H', IFNULL(SHA2(GROUP_CONCAT(x ORDER BY x SEPARATOR '|'),256),'(빈집합)') FROM (
            SELECT CONCAT('P/',uid,'/',is_active,'/',section_id,'/',customer_id,'/',IFNULL(status_id,'-')) AS x FROM project WHERE project_name NOT LIKE 'zzP%'
  UNION ALL SELECT CONCAT('U/',user_id,'/',edit_role,'/',is_active,'/',IFNULL(title_id,'-'))  FROM app_user     WHERE login_id     NOT LIKE 'zzU%'
  UNION ALL SELECT CONCAT('C/',customer_id,'/',name,'/',is_active)                           FROM customer     WHERE name         NOT LIKE 'zzC%'
  UNION ALL SELECT CONCAT('S/',section_id,'/',name,'/',is_active,'/',sort_order)             FROM section_code WHERE name         NOT LIKE 'zzT%'
  UNION ALL SELECT CONCAT('T/',status_id,'/',name,'/',is_active,'/',sort_order)              FROM status_code  WHERE name         NOT LIKE 'zzT%'
) z`;
//  ★ v13: 과제와 직원은 이름이 아니라 번호(section_id, customer_id, status_id, title_id)로 코드를 가리킨다.
//    해시에 그 번호를 함께 싣는다(NULL 은 CONCAT 을 통째로 NULL 로 만들어 GROUP_CONCAT 이 그 행을 건너뛰므로 IFNULL).

function dbSnap(me, what = '스냅샷') {
  const rs = sql(SNAP_SQL(me), { what });
  const s = { counts: {}, schemaVersion: null, meRole: null, meActive: null, meUid: 0, meName: '', hash: null };
  for (const c of rs) {
    if (c[0] === 'P') s.counts.project = Number(c[1]);
    else if (c[0] === 'U') s.counts.app_user = Number(c[1]);
    else if (c[0] === 'C') s.counts.customer = Number(c[1]);
    else if (c[0] === 'S') s.counts.section_code = Number(c[1]);
    else if (c[0] === 'T') s.counts.status_code = Number(c[1]);
    else if (c[0] === 'V') s.schemaVersion = c[1];
    else if (c[0] === 'M') { s.meRole = c[1]; s.meActive = c[2] === '1'; s.meUid = Number(c[3]); s.meName = c[4]; }
    else if (c[0] === 'H') s.hash = c[1];
  }
  return s;
}
const countsKey = (c) => `${c.project}/${c.app_user}/${c.customer}/${c.section_code}/${c.status_code}`;

/* ────────────────────────────── 3. 최소 CDP ────────────────────────────── */

class Cdp {
  #ws = null; #id = 0; #p = new Map(); #closed = false;
  static async attach(port, kind = 'main') {
    let list;
    try { list = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(4000) })).json(); }
    catch (e) {
      throw new Error(`CDP 에 붙지 못했다(포트 ${port}).\n` +
        `  → 위젯을 TC_DEBUG_PORT=${port} 로 먼저 띄우세요(이 스크립트는 위젯을 실행하지 않습니다).\n` +
        `  원인: ${e.message}`);
    }
    //  ?peer=1 프레임은 제외한다 — 조종할 것은 **부모** 창이다.
    //  kind: 'main' = 메인 창(열람 창, 관리 창 제외), 'admin' = 관리 창(?win=admin, ADMIN-WINDOW)
    const t = (list || []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl
      && (kind === 'admin' ? isAdminWinUrl(x.url) : isMainWinUrl(x.url)))[0];
    if (!t) throw new Error(kind === 'admin' ? '관리 창(?win=admin) page 타겟이 없다' : '부모 page 타겟이 없다 — 위젯이 떠 있고 로그인돼 있어야 한다');
    const c = new Cdp();
    const ws = new WebSocket(t.webSocketDebuggerUrl); c.#ws = ws;
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('WebSocket 연결 시간 초과')), 10000);
      ws.addEventListener('open', () => { clearTimeout(to); res(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(to); rej(new Error('WebSocket 연결 실패')); }, { once: true });
    });
    ws.addEventListener('close', () => { c.#closed = true; });
    ws.addEventListener('message', (e) => {
      let m; try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.id == null) return;
      const p = c.#p.get(m.id); if (!p) return;
      c.#p.delete(m.id); clearTimeout(p.to);
      m.error ? p.rej(new Error('CDP: ' + m.error.message)) : p.res(m.result);
    });
    return c;
  }
  send(method, params = {}) {
    if (this.#closed) return Promise.reject(new Error('CDP 연결이 끊겼다(위젯 종료?)'));
    const id = ++this.#id;
    return new Promise((res, rej) => {
      const to = setTimeout(() => { this.#p.delete(id); rej(new Error('CDP 시간 초과: ' + method)); }, 40000);
      this.#p.set(id, { res, rej, to });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('페이지 JS 예외: ' + String((d.exception && (d.exception.description || d.exception.value)) || d.text).split('\n')[0]);
    }
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.#ws && this.#ws.close(); } catch { } }
}

//  ★ 2026-10-22(docs/ADMIN-WINDOW.md). 관리 화면은 관리 창(?win=admin)에서만 열린다. 이 루프는 메인 창(mainCdp)에서
//    관리 창을 열고(openAdminHub) 그 창(cdp)에 붙어, 허브를 내린 뒤 지금처럼 단독 흐름(openTrash, openOrgTitle, openUserAdmin)으로 돈다
//    (관리 창의 allowlist 가 단독으로 연 화면도 보여 준다. tests/loop-adminwin.mjs).
let cdp = null;
let mainCdp = null;
const ev = (e) => cdp.ev(e);
const evj = async (e) => JSON.parse(await cdp.ev(e));
const J = (v) => JSON.stringify(v);

/* ── 가로채기 설치 ─────────────────────────────────────────────────────────
 *  회신 네 갈래를 **감싼다**. 원본을 반드시 호출하므로 화면 동작은 시험이 없을 때와 같다.
 *  ★ 페이지가 다시 뜨면 사라진다 — 그래서 매 실행 시작에 설치한다.
 *  ★ 이미 설치돼 있으면(같은 페이지 두 번째 실행) 감싸기를 겹치지 않고 계수기만 비운다.
 *    겹쳐 감으면 회신 하나가 두 번 세어져 '회신을 기다리는' 판정이 조용히 거짓말을 한다.
 *  ★ 판번호 v 는 **감싸는 모양이 바뀌면** 올린다(v3 = __applyTrash 감싸기가 빠진 판) — 옛 판이 심긴
 *    페이지에 새 스크립트가 붙으면 계수기만 비우고 끝나 낡은 감싸기가 그대로 도는데, 그 계수기는
 *    없어진 푸시를 기다린다. */
const INSTALL_JS = `(function(){
  if (window.__tr && window.__tr.v === 3){ var A0=window.__tr; A0.u.length=0; A0.p.length=0; A0.t.length=0; A0.ta=0; A0.pa=0; return 'reset'; }
  var oH=window.hostRequest, oP=window.__projectSaved, oQ=window.__applyProjects;
  if(typeof oH!=='function'||typeof oP!=='function'||typeof oQ!=='function') return 'missing';
  var A={v:3,u:[],p:[],t:[],ta:0,pa:0};
  window.__tr=A;
  var CHAN = { saveUser:'u', setUserActive:'u', saveUserOrder:'u', trashRestore:'t', trashDelete:'t' };
  window.hostRequest = function(cmd, params, timeoutMs){
    var ch = CHAN[String(cmd)], p = oH.apply(this, arguments);
    if(!ch) return p;
    return p.then(function(r){
      A[ch].push({ok:!!(r&&r.ok),msg:String((r&&r.msg)==null?'':r.msg)});
      if(r && r.trash) A.ta++;   // 휴지통 목록이 회신에 실려 왔다 — ta 를 올리는 곳은 여기 하나다
      return r;
    });
  };
  window.__projectSaved = function(ok,msg,nc){ A.p.push({ok:!!ok,msg:String(msg==null?'':msg),needConfirm:!!nc}); return oP.apply(this,arguments); };
  window.__applyProjects= function(j){ A.pa++; return oQ.apply(this,arguments); };
  return 'installed';
})()`;

/** 페이지 상태 한 덩어리 — 폴링은 전부 이걸로 한다(왕복 수를 줄인다). */
const PSTATE = `JSON.stringify({
  u: __tr.u.length, p: __tr.p.length, t: __tr.t.length, ta: __tr.ta, pa: __tr.pa,
  trBusy: !!__trBusy, trSaving: !!__trSaving, trAdmin: !!__trAdmin, trTab: String(__trTab||''),
  trOpen: (function(){ var e=document.getElementById('trashModal'); return !!e && !e.classList.contains('hidden'); })(),
  lines: document.querySelectorAll('#trList .mba-line').length,
  tabs: document.querySelectorAll('#trTabs [data-trtab]').length,
  offTrash: (function(){ var b=document.getElementById('offTrash'); return !!b && b.style.display !== 'none'; })(),
  uaTrash: !!document.getElementById('uaTrash'),
  trScope: String(typeof __trScope==='undefined' ? '' : __trScope),
  trTitle: (function(){ var h=document.getElementById('trTitle'); return h ? String(h.textContent||'') : ''; })(),
  uaOpen: (function(){ var e=document.getElementById('userAdminModal'); return !!e && !e.classList.contains('hidden'); })(),
  //  ★ 2026-10-02(docs/ADMIN-HUB-2.md J5) — 「사용자 정보」의 「구성원 편집」 입구는 없어졌다. usAdmin 은 이제 **그 입구가 없다** 를 본다
  //    (사람 휴지통은 「구성원 편집」(openUserAdmin) 상단 막대의 #uaTrash · 「⚙ 관리」의 👥 사람 › 🗑 휴지통 항목이 연다).
  usAdmin: !document.getElementById('usUserAdmin'),
  cfOpen: (function(){ var e=document.getElementById('confirmModal'); return !!e && !e.classList.contains('hidden'); })(),
  ctOpen: (function(){ var e=document.getElementById('confirmTypedModal'); return !!e && !e.classList.contains('hidden'); })(),
  ctDisabled: (function(){ var b=document.getElementById('ctOk'); return b ? !!b.disabled : null; })(),
  online: !!dbOnline, catalog: (typeof dbCatalog!=='undefined' && dbCatalog) ? dbCatalog.length : 0
})`;
const pstate = () => evj(PSTATE);

async function waitPage(pred, { timeout = 15000, interval = 80 } = {}) {
  const t = Date.now();
  for (;;) {
    const s = await pstate();
    if (pred(s)) return s;
    if (Date.now() - t > timeout) return null;
    await sleep(interval);
  }
}

/* ── 호스트 왕복 세 모양 ──────────────────────────────────────────────────
 *  ① hsend  — 호스트로 곧장 보내고 **회신 계수기**가 오르기를 기다린다(u/p/t 세 갈래).
 *             화면의 가드(uaSend·trSend)를 일부러 건너뛴다: 여기서 보는 것은 **호스트 계약**이다.
 *             ★ 2026-09-14: 직원·휴지통 쓰기(u·t)는 **왕복**이 됐다 — 회신 없는 hpost 로 보내면
 *               호스트가 돌려줄 곳이 없어 계수기가 영영 안 오른다. 그래서 그 둘은 hostRequest 로 보낸다
 *               (가드를 건너뛴다는 뜻은 그대로다 — 화면의 trSend/uaSend 를 부르지 않는다).
 *               과제 쓰기(p)는 아직 푸시형(__projectSaved)이라 예전처럼 hpost 다.
 *  ② hreq   — reqId 왕복(hostRequest). trashGet·발주처·코드 관리가 이 모양이다.
 *  ③ 화면   — 실제 버튼을 누른다(아래 uiTrashClick). 그건 케이스가 직접 한다.                       */
const HSEND_ROUNDTRIP = { u: true, t: true };   // 회신이 Promise 로 돌아오는 갈래(p 는 아직 푸시형이다)
async function hsend(payload, chan, { timeout = 20000, expectPush = null } = {}) {
  const b = await pstate();
  if (HSEND_ROUNDTRIP[chan]) {
    const { cmd, ...rest } = payload;
    //  회신의 명부·목록은 계수기가 이미 세었다 — CDP 로 되가져올 이유가 없어 '끝났다'만 받는다.
    await ev(`hostRequest(${J(cmd)}, ${J(rest)}, ${timeout}).then(function(){ return 1; })`);
  } else {
    await ev(`hpost(${J(payload)})`);
  }
  const s = await waitPage((x) => x[chan] > b[chan], { timeout });
  if (!s) throw new Error(`호스트 회신이 오지 않았다(${chan}): ${J(payload).slice(0, 160)}`);
  const rep = await evj(`JSON.stringify(__tr.${chan}[__tr.${chan}.length-1])`);
  //  성공했으면 갱신 목록이 따라온다(휴지통은 **회신의 trash** · 카탈로그는 푸시 __applyProjects · §4.2·§5.3)
  //  — 그것까지 기다려야 다음 판정이 최신 화면을 본다.
  if (rep.ok && expectPush) await waitPage((x) => x[expectPush] > b[expectPush], { timeout: 12000 });
  vlog(`hsend ${payload.cmd} → ok=${rep.ok} "${rep.msg}"`);
  return rep;
}
async function hreq(cmd, params = {}, timeout = 15000) {
  const r = await evj(`hostRequest(${J(cmd)}, ${J(params)}, ${timeout}).then(function(x){ return JSON.stringify(x==null?null:x); })`);
  vlog(`hreq ${cmd} → ${JSON.stringify(r).slice(0, 200)}`);
  return r;
}
/** trashGet 회신을 목록 다섯이 든 평평한 객체로 — 회신은 {ok, data, msg} 로 감싸여 온다(RunTrashGetAsync). */
async function trashGet() {
  const r = await hreq('trashGet', {}, 15000);
  const d = (r && r.data) ? r.data : r;
  return { reply: r, data: d || null };
}
const trFind = (data, key, k) => {
  const arr = (data && Array.isArray(data[key])) ? data[key] : [];
  return arr.find((x) => x && String(x.key) === String(k)) || null;
};

/* ── 화면 조작 ─────────────────────────────────────────────────────────── */

/** 휴지통을 열고(또는 다시 열고) 회신이 도착할 때까지 기다린다. 탭은 캐시가 아니라 매번 새 조회다.
 *   ★ 2026-09-18 — 문이 둘이라 **어느 문으로 들어가는가**를 여기서 정한다(§5.0). 'user' 는 탭이 아니라
 *     문이다: 사람 쪽 탭(구성원 · 직급 · 소속)은 과제 쪽 탭과 섞이지 않으므로 openTrash('user') 로 들어가야 한다(첫 탭 = 구성원).
 *     들어간 뒤에는 화면이 말하는 __trScope 가 그 문과 같은지 대조한다 — 다르면 이 함수가 거짓말을 한 것이다. */
async function openTrash({ tab = null } = {}) {
  const scope = (tab === 'user') ? 'user' : 'project';
  await ev(`(typeof closeModal==='function' && closeModal('#trashModal'), 1)`);
  await ev(`openTrash(${scope === 'user' ? "'user'" : "'project'"})`);
  let s = await waitPage((x) => x.trOpen && !x.trBusy, { timeout: 20000 });
  if (!s) throw new Error('휴지통이 열리지 않았다(회신이 오지 않음)');
  if (s.trScope !== scope) throw new Error(`휴지통이 다른 문으로 열렸다: 기대 ${scope} · 실제 ${s.trScope}`);
  //  과제 쪽 탭만 눌러 고른다 — 사람 쪽은 openTrash('user') 가 이미 구성원 탭에서 연다(이 루프가 보는 퇴사자는 그 탭이다).
  if (scope === 'project' && tab && s.trTab !== tab) {
    const clicked = await ev(`(function(){var b=document.querySelector('#trTabs [data-trtab=${J(tab)}]'); if(!b) return false; b.click(); return true;})()`);
    if (!clicked) throw new Error(`휴지통 탭 버튼이 없다: ${tab}`);
    await waitPage((x) => x.trTab === tab, { timeout: 5000 });
  }
  s = await pstate();
  if (s.trTab !== (tab || 'project')) throw new Error(`휴지통 탭이 기대와 다르다: 기대 ${tab || 'project'} · 실제 ${s.trTab}`);
  return s;
}
/** 한 행의 두 버튼 상태 — 있는가 · 꺼졌는가 · 사유(title)가 붙었는가. */
const trRow = (key) => evj(`(function(){
  var out = { restore:null, del:null };
  var bs = document.querySelectorAll('#trList [data-top]');
  for(var i=0;i<bs.length;i++){
    var b = bs[i];
    if(String(b.dataset.tkey||'') !== ${J(String(key))}) continue;
    var o = { disabled: !!b.disabled, title: String(b.title||''), text: String(b.textContent||'') };
    if(b.dataset.top === 'restore') out.restore = o; else if(b.dataset.top === 'delete') out.del = o;
  }
  return JSON.stringify(out);
})()`);
/** 행의 버튼을 실제로 누른다. 반환: 'clicked' | 'disabled' | 'notfound' */
const uiTrashClick = (top, key) => ev(`(function(){
  var bs = document.querySelectorAll('#trList [data-top=${J(top)}]');
  for(var i=0;i<bs.length;i++){
    if(String(bs[i].dataset.tkey||'') !== ${J(String(key))}) continue;
    if(bs[i].disabled) return 'disabled';
    bs[i].click(); return 'clicked';
  }
  return 'notfound';
})()`);
/** confirmBox 의 [확인] — 복구 경로가 지나는 문. */
async function clickCfOk() {
  const s = await waitPage((x) => x.cfOpen === true, { timeout: 8000 });
  if (!s) throw new Error('confirmBox 가 열리지 않았다');
  await ev(`(function(){var b=document.getElementById('cfOk'); if(b) b.click(); return 1;})()`);
}
/** confirmTyped 에 이름을 친다 — 입력 이벤트까지 실제로 낸다(oninput 이 버튼을 켠다). */
const ctType = (text) => ev(`(function(){
  var i=document.getElementById('ctInput'); if(!i) return false;
  i.value=${J(String(text))};
  i.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
})()`);
const ctOkClick = () => ev(`(function(){var b=document.getElementById('ctOk'); if(b) b.click(); return 1;})()`);
const ctCancel = () => ev(`(typeof closeModal==='function' && closeModal('#confirmTypedModal'), 1)`);

/* ── 카탈로그·편입(개인 카테고리) ──────────────────────────────────────── */

const catalogHas = (uid) => evj(`JSON.stringify(!!(typeof dbCatalog!=='undefined' && dbCatalog && dbCatalog.some(function(c){ return c && c.id === 'db-' + ${J(uid)}; })))`);
/** state.categories 안의 편입분 — 없으면 null. dbGone 이 이 시험의 관심사다. */
//  편입(내 캘린더의 과제 목록, state.categories)은 메인 창의 것이다(ADMIN-WINDOW). 아래 셋은 메인 창(mainCdp)에서 본다.
const subCat = async (uid) => JSON.parse(await mainCdp.ev(`(function(){
  var c = (state.categories||[]).find(function(x){ return x && x.id === 'db-' + ${J(uid)}; });
  return JSON.stringify(c ? { id:c.id, name:c.name, source:c.source, dbGone: !!c.dbGone } : null);
})()`));
/** 앱 자신의 편입/해제 경로(카탈로그 화면의 [추가]/[제거])를 그대로 부른다.
 *  ★ SQL 로 심지 않는 이유: 앱은 DB 모드라 cal_category 를 스스로 소유한다. 뒤에서 행을 만들거나 지우면
 *    앱의 state 와 갈리고, 다음 저장이 지운 행을 되살리거나 심은 행을 지운다(잔재의 씨앗). */
//  ★ 단계 B 셋째 걸음: 두 함수는 main.js 에 정의가 남아 있어 메인 창에서 그대로 돈다. 다만 앱 화면에는 이것을 부르는 길이 없다
//    (편입 칸 offSubHtml 을 그리는 공식 과제 화면이 메인 창 문서에 없다). 없으면 판정 없이 지나가지 않게 예외로 드러낸다.
const appSubscribe = (uid) => mainCdp.ev(`(function(){ if(typeof offSubscribeFromCatalog !== 'function') throw new Error('메인 창에 offSubscribeFromCatalog 가 없다(편입 경로가 지워졌다)'); offSubscribeFromCatalog('db-' + ${J(uid)}); return 1; })()`);
const appUnsubscribe = (uid) => mainCdp.ev(`(function(){ if(typeof offUnsubscribeFromCatalog !== 'function') throw new Error('메인 창에 offUnsubscribeFromCatalog 가 없다(편입 경로가 지워졌다)'); offUnsubscribeFromCatalog('db-' + ${J(uid)}); return 1; })()`);
//  ★ 단계 B 셋째 걸음: 사용자 정보(권한 회신 loadUserPerm, #userModal)는 main.js 몫이라 관리 창(cdp) 문서에 없다.
//    권한 다시 읽기와 그 화면의 문 부재(#usUserAdmin, #usTrash)는 메인 창에서 본다. 관리 창에서 보면 문서에 그 요소가 원래 없어 늘 참이 된다.
const mainLoadUserPerm = () => mainCdp.ev(`(function(){ if(typeof loadUserPerm !== 'function') throw new Error('메인 창에 loadUserPerm 이 없다'); return Promise.resolve(loadUserPerm()).then(function(){ return 1; }); })()`);
async function mainWaitTrue(expr, { timeout = 15000, interval = 100 } = {}) {
  const t = Date.now();
  for (;;) {
    if (await mainCdp.ev(expr)) return true;
    if (Date.now() - t > timeout) return false;
    await sleep(interval);
  }
}
/** cal_category 가 DB 에 실제로 앉을 때까지 기다린다(dbSave 는 비동기 왕복이다). */
async function waitSqlCount(q, want, { timeout = 15000, what = 'DB 반영 대기' } = {}) {
  const t = Date.now();
  for (;;) {
    if (n1(q, what) === want) return true;
    if (Date.now() - t > timeout) return false;
    await sleep(200);
  }
}

/* ────────────────────────────── 4. 불변식 ────────────────────────────── */

let ME = 'zzd058';   // 위젯 로그인 계정으로 곧 덮는다(main). 기본값은 가짜 명부의 개발 계정(db/dummy-company-data, user_id 58)
let BASE = null;            // 시작 스냅샷
let EXPECT = null;          // 지금 기대되는 모습(정당한 변경을 낸 케이스가 스스로 갱신한다 — C08 뿐이다)

function rebase(why) {
  const s = dbSnap(ME, '기대값 재기준');
  EXPECT = { counts: { ...s.counts }, hash: s.hash, meRole: s.meRole, meActive: s.meActive };
  note(`기대값 재기준: ${why} (해시 ${String(s.hash).slice(0, 12)} · ${ME}=${s.meRole}/${s.meActive ? '활성' : '비활성'})`);
  return s;
}

function invariants(caseId) {
  const s = dbSnap(ME, `불변식(${caseId})`);
  const fail0 = fail;

  ok(`${caseId} I1 다섯 표 실행 수 불변(${countsKey(EXPECT.counts)})`,
    countsKey(s.counts) === countsKey(EXPECT.counts), `실제 ${countsKey(s.counts)}`);
  ok(`${caseId} I2 실행 내용 해시 불변`, s.hash === EXPECT.hash,
    `${String(EXPECT.hash).slice(0, 12)} → ${String(s.hash).slice(0, 12)} — zz 아닌 행이 바뀌었다`);
  ok(`${caseId} I3 schema_version 불변(${BASE.schemaVersion})`, s.schemaVersion === BASE.schemaVersion, `실제 ${s.schemaVersion}`);
  ok(`${caseId} I4 로그인 계정 ${ME} = ${EXPECT.meRole}/${EXPECT.meActive ? '활성' : '비활성'}`,
    s.meRole === EXPECT.meRole && s.meActive === EXPECT.meActive, `실제 ${s.meRole}/${s.meActive}`);

  //  넷이 모두 통과했으면 한 줄로만 말한다 — 케이스마다 네 줄이면 진짜 실패가 묻힌다.
  if (fail === fail0) {
    console.log(el(), `  ✓ ${caseId} 불변식 I1~I4 ` +
      `(실행 ${countsKey(s.counts)} · v${s.schemaVersion} · ${ME}=${s.meRole})`);
  }
  return s;
}

/* ────────────────────────────── 5. 정리(시작·종료 양쪽) ────────────────────────────── */
/*  ★ 2026-09-07 잔재 사고의 교훈: 종료 정리만으로는 부족하다(강제 종료는 어떤 핸들러도 못 받는다).
 *    그래서 **다음 실행이 시작할 때 이전 잔재를 먼저 걷어낸다**. 둘을 합쳐야 닫힌다.
 *  ★ 지우는 순서는 FK 순서다: 자식 캘린더 표 → 부속 2표(cal_project_watch, cal_user_rev) → app_user → project → 코드 3종.
 *    (cal_task_hours, cal_migration_log, cal_user_pref 는 구조 22 에서 없앴다)
 *    (customer/section_code/status_code 는 project 가 먼저 사라져야 지워진다 — FK RESTRICT.)
 *  ★ 편입분(cal_category, source='db')은 **이름으로** 찾는다. 과제 행이 이미 사라진 잔재에는
 *    project_uid 로 되짚을 근거가 없기 때문이다 — 편입분의 name 은 과제명(zzP…)을 그대로 물려받는다. */
/*  ★ C13 은 시드 행(구분 2, 상태 2)의 **이름을 잠시 바꾼다**(이름 + RENAME_MARK + 시드). 실행 중 강제 종료되면
 *    바뀐 이름이 남으므로, 시작과 종료 양쪽에서 표식 앞부분으로 되돌린다. 번호로 고정한 절대값 UPDATE 라 재적용해도 같다.
 *    ★ 표식은 zz 접두가 아니라 **뒤에 붙인다**. 'zzT%' 로 지우는 sweep 이 시드 행을 지우려 들면 안 된다.
 *  ★ C13 은 그 두 행을 **잠시 숨기기도 한다**(2026-10-26 부터 앱이 허용한다). 숨기기 직전에 C13_HIDDEN 에 숨기기 전 순번을
 *    적고, 케이스의 finally 와 종료 정리(sweepZz)가 활성과 그 순번으로 되돌린다. 강제 종료(TerminateProcess)면 이 기억이
 *    사라지므로 그때는 사람이 되살려야 한다(UPDATE section_code/status_code SET is_active=1 WHERE ..._id=2, 순번은 시작 로그의 해시 대조로). */
const RENAME_MARK = '~zzR';
function restoreRenamedCodes(reason) {
  const like = esc('%' + RENAME_MARK + '%'), mark = esc(RENAME_MARK);
  const n = n1(`SELECT (SELECT COUNT(*) FROM section_code WHERE section_id=2 AND name LIKE ${like})
                     + (SELECT COUNT(*) FROM status_code  WHERE status_id=2  AND name LIKE ${like})`, '개명 잔재 수');
  if (!n) return 0;
  sql(`UPDATE section_code SET name=SUBSTRING_INDEX(name, ${mark}, 1) WHERE section_id=2 AND name LIKE ${like};\n` +
      `UPDATE status_code  SET name=SUBSTRING_INDEX(name, ${mark}, 1) WHERE status_id=2  AND name LIKE ${like}`,
    { readOnly: false, idempotent: true, what: '시드 행 이름 복원' });
  console.error(`[cleanup] 시드 행 이름 복원(${reason}): ${n}건`);
  return n;
}
const C13_HIDDEN = [];   // [{table, idCol, sort}] C13 이 숨긴 시드 행(번호 2)과 숨기기 전 순번
function restoreHiddenSeed(reason) {
  if (!C13_HIDDEN.length) return 0;
  const hs = C13_HIDDEN.slice();
  sql(hs.map((h) => `UPDATE ${h.table} SET is_active=1, sort_order=${Number(h.sort)} WHERE ${h.idCol}=2`).join(';\n'),
    { readOnly: false, idempotent: true, what: '시드 행 숨김 되살리기' });
  C13_HIDDEN.length = 0;
  if (!/^C13/.test(String(reason))) console.error(`[cleanup] 시드 행 숨김 되살리기(${reason}): ${hs.map((h) => h.table).join(', ')}`);
  return hs.length;
}
function sweepZz(reason) {
  try { restoreHiddenSeed(reason); } catch (e) { console.error('[cleanup] 시드 행 숨김 되살리기 실패: ' + e.message); }
  try { restoreRenamedCodes(reason); } catch (e) { console.error('[cleanup] 시드 행 이름 복원 실패: ' + e.message); }
  const before = {
    user: n1(`SELECT COUNT(*) FROM app_user WHERE login_id LIKE 'zzU%'`, 'zz 인력 수'),
    proj: n1(`SELECT COUNT(*) FROM project WHERE project_name LIKE 'zzP%'`, 'zz 과제 수'),
    cat: n1(`SELECT COUNT(*) FROM cal_category WHERE source='db' AND name LIKE 'zzP%'`, 'zz 편입분 수'),
    cust: n1(`SELECT COUNT(*) FROM customer WHERE name LIKE 'zzC%'`, 'zz 발주처 수'),
    sec: n1(`SELECT COUNT(*) FROM section_code WHERE name LIKE 'zzT%'`, 'zz 구분 수'),
    st: n1(`SELECT COUNT(*) FROM status_code WHERE name LIKE 'zzT%'`, 'zz 상태 수'),
  };
  const total = Object.values(before).reduce((a, b) => a + b, 0);
  if (total === 0) return { swept: 0, left: 0 };

  const ids = sql(`SELECT user_id FROM app_user WHERE login_id LIKE 'zzU%'`, { what: 'zz 사용자 id' }).map((r) => r[0]);
  const IN = ids.length ? ids.join(',') : '-1';
  const kids = ['cal_entry_except', 'cal_todo_day_note', 'cal_report_hours',
    'cal_attendance', 'cal_report_daily', 'cal_report_weekly',
    'cal_todo', 'cal_entry', 'cal_category', 'cal_project_watch', 'cal_user_rev'];
  const stmts = kids.map((t) => `DELETE FROM ${t} WHERE user_id IN (${IN})`);
  stmts.push(`DELETE FROM cal_category WHERE source='db' AND name LIKE 'zzP%'`);
  stmts.push(`DELETE FROM app_user WHERE login_id LIKE 'zzU%'`);
  stmts.push(`DELETE FROM project WHERE project_name LIKE 'zzP%'`);
  stmts.push(`DELETE FROM customer WHERE name LIKE 'zzC%'`);
  stmts.push(`DELETE FROM section_code WHERE name LIKE 'zzT%'`);
  stmts.push(`DELETE FROM status_code WHERE name LIKE 'zzT%'`);
  //  범위 고정 DELETE — 두 번째는 0행이라 재적용이 무동작이다(idempotent 자격).
  sql(stmts.join(';\n'), { readOnly: false, idempotent: true, what: 'zz 잔재 삭제' });

  const left = zzLeft();
  console.error(`[cleanup] zz 정리(${reason}): 인력 ${before.user} · 과제 ${before.proj} · 편입분 ${before.cat} · ` +
    `발주처 ${before.cust} · 구분 ${before.sec} · 상태 ${before.st}` +
    (left ? ` — ★ ${left}건이 남았다(FK 가 붙들고 있다 — 수동 확인)` : ' — 남은 것 없음'));
  return { swept: total, left };
}
function zzLeft() {
  return n1(`SELECT
      (SELECT COUNT(*) FROM app_user     WHERE login_id LIKE 'zzU%')
    + (SELECT COUNT(*) FROM project      WHERE project_name LIKE 'zzP%')
    + (SELECT COUNT(*) FROM cal_category WHERE source='db' AND name LIKE 'zzP%')
    + (SELECT COUNT(*) FROM customer     WHERE name LIKE 'zzC%')
    + (SELECT COUNT(*) FROM section_code WHERE name LIKE 'zzT%')
    + (SELECT COUNT(*) FROM status_code  WHERE name LIKE 'zzT%')`, 'zz 잔재 수');
}

/** 로그인 계정을 admin/활성으로 되돌린다 — C08 이 잠깐 내리기 때문이다. 절대값 UPDATE(idempotent). */
function restoreMe(loginId) {
  sql(`UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id=${esc(loginId)}`,
    { readOnly: false, idempotent: true, what: '로그인 계정 복원' });
  const r = sql(`SELECT edit_role, CAST(is_active AS CHAR) FROM app_user WHERE login_id=${esc(loginId)}`, { what: '복원 확인' });
  return r.length ? (r[0][0] === 'admin' && r[0][1] === '1') : false;
}

let cleaned = false;
function cleanupAll(reason) {
  if (cleaned) return;
  cleaned = true;
  try { sweepZz(reason); } catch (e) { console.error('[cleanup] zz 정리 실패: ' + e.message); }
  try {
    if (!restoreMe(ME)) {
      console.error(`[cleanup] ★★ ${ME} 복원 실패 — 수동으로 다음을 실행하세요:`);
      console.error(`          UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id='${ME}';`);
    }
  } catch (e) {
    console.error('[cleanup] ★★ 로그인 계정 복원 실패: ' + e.message);
    console.error(`          UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id='${ME}';`);
  }
}
process.on('exit', () => cleanupAll('exit'));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanupAll(sig); process.exit(130); });
process.on('uncaughtException', (e) => { console.error(e); cleanupAll('uncaughtException'); process.exit(1); });

/* ────────────────────────────── 6. 케이스 도우미 ────────────────────────────── */

const caseT = new Map();
function tick(id) { caseT.set(id, Date.now()); }
function tock(id) { const ms = Date.now() - (caseT.get(id) || Date.now()); log(`   [${id}] ${(ms / 1000).toFixed(1)}s`); }

/** 케이스 하나 — 시간을 재고, 끝에 불변식을 돌린다. 예외는 그 케이스만 죽인다(뒤 케이스는 계속). */
async function runCase(id, title, fn) {
  log(`── ${id} ${title} ──`);
  tick(id);
  try { await fn(); }
  catch (e) { ok(`${id} 실행`, false, e.message); }
  try { invariants(id); } catch (e) { ok(`${id} 불변식 조회`, false, e.message); }
  tock(id);
}

/* 시험 이름 — 접두 규약(zzP·zzU·zzC·zzT)을 한 곳에서만 만든다. 같은 시드면 같은 이름이 나온다(재현). */
const NM = {
  proj: (n) => `zzP${OPT.seed}_${n}`,
  user: (n) => `zzU${OPT.seed}_${n}`,           // login_id 형식 ^[A-Za-z0-9._-]{1,50}$ 를 지킨다
  cust: () => `zzC${OPT.seed}발주처`,
  sec: () => `zzT${OPT.seed}구분`,
  stat: () => `zzT${OPT.seed}상태`,
};
/** 과제 하나를 앱 경로(saveProject)로 만들고 uid 를 돌려준다.
 *  ★ v13: 코드는 번호로 보낸다(sectionId, customerId, statusId, 0 = 상태 없음, CODE-TABLE-IDS §4). */
async function makeProject(name, { sectionId, customerId, statusId }) {
  const rep = await hsend({
    cmd: 'saveProject', uid: '', sectionId: Number(sectionId), customerId: Number(customerId), projectName: name,
    contractName: '', commonName: name + '_공통', startDate: '2026-01-01', endDate: '2026-12-31',
    devEndDate: '', statusId: Number(statusId || 0), note: '', confirm: true,   // confirm=true — '비슷한 과제' 소프트 경고를 건너뛴다
  }, 'p', { expectPush: 'pa' });
  if (!rep.ok) throw new Error(`과제 등록 실패: ${rep.msg}`);
  const uid = s1(`SELECT uid FROM project WHERE project_name=${esc(name)}`, '새 과제 uid');
  if (!uid) throw new Error('과제를 만들었는데 DB 에서 uid 를 찾지 못했다');
  return uid;
}
/** 직원 하나를 앱 경로(saveUser)로 만들고 user_id 를 돌려준다. 직급은 번호(titleId, 0 = 없음)로 보낸다. */
async function makeUser(loginId, { titleId, role = 'viewer' }) {
  const rep = await hsend({
    cmd: 'saveUser', userId: 0, loginId, name: loginId, titleId: Number(titleId || 0),
    orgId: 0, viewScope: 'self', editRole: role, includeInactive: false,
  }, 'u');
  if (!rep.ok) throw new Error(`직원 등록 실패: ${rep.msg}`);
  const uid = Number(s1(`SELECT user_id FROM app_user WHERE login_id=${esc(loginId)}`, '새 직원 user_id') || 0);
  if (!uid) throw new Error('직원을 만들었는데 DB 에서 user_id 를 찾지 못했다');
  return uid;
}
const projActive = (uid) => Number(s1(`SELECT CAST(is_active AS CHAR) FROM project WHERE uid=${esc(uid)}`, '과제 활성') || -1);
const projRows = (uid) => n1(`SELECT COUNT(*) FROM project WHERE uid=${esc(uid)}`, '과제 행 수');

/* 거부 문구 — 호스트 상수와 **글자까지 같아야** 한다(ProjectDb.cs §4.3). 여기 적힌 것이 계약이다. */
const MSG = {
  kind: '알 수 없는 대상입니다.',
  gone: '이미 삭제됐거나 없는 항목입니다. 목록을 새로고침합니다.',
  active: '숨긴(퇴사) 항목만 지울 수 있습니다. 먼저 숨기세요.',
  name: '입력한 이름이 다릅니다.',
  self: '자기 계정은 지울 수 없습니다.',
  //  이미 활성인 항목의 복구 — 실패가 아니라 **목록이 낡은 것**이라 문구가 새로고침을 시킨다(ProjectDb.AlreadyActiveMsg — 휴지통 복구와 명부 복구가 나누어 쓰는 한 상수라 이름에 Trash 가 없다).
  already: '이미 복구된 항목입니다. 목록을 새로고침합니다.',
  done: '영구 삭제했습니다.',
  records: (n) => `기록 ${n}건이 있어 지울 수 없습니다. 퇴사 상태로 유지됩니다.`,
  inUse: (n) => `이 값을 쓰는 과제가 ${n}건(숨긴 과제 포함) 있어 지울 수 없습니다.`,
};
/* 옛 보호 문장(구분 2, 상태 2 의 숨김과 삭제 거부, 2026-10-26 에 지움)의 공통 꼬리. 회신에 다시 보이면 보호가 되살아난 것이다. */
const OLD_PROTECT_RE = /숨기거나 지울 수 없습니다/;

/* ────────────────────────────── 7. 본체 ────────────────────────────── */

async function main() {
  log(`휴지통 루프 시험 — 시드 ${OPT.seed} · 포트 ${OPT.port} · DB ${OPT.db}`);

  /* ── 시작 정리 + 전제 확인 ─────────────────────────────────────────── */
  sweepZz('시작');
  const left0 = zzLeft();
  if (left0) { console.error(`[판정 없음] 시작 정리 뒤에도 zz 잔재 ${left0}건이 남았다 — 손으로 확인해야 한다`); process.exit(2); }

  mainCdp = await Cdp.attach(OPT.port);
  try { await openAdminWindow(OPT.port, (e) => mainCdp.ev(e), 'members'); }
  catch (e) { console.error('[판정 없음] ' + e.message); process.exit(2); }
  //  관리 창은 열기 요청 뒤 늦게 뜰 수 있다(seed=4 에서 한 번 못 찾고 중단, 재실행은 통과). 최대 15초 기다리며 다시 붙는다.
  for (let t = 0; ; t++) {
    try { cdp = await Cdp.attach(OPT.port, 'admin'); break; }
    catch (e) { if (t >= 30 || !/page 타겟이 없다/.test(e.message)) { console.error('[판정 없음] ' + e.message); process.exit(2); } await sleep(500); }
  }
  for (let i = 0; i < 100 && !(await ev(ADMIN_HUB_OPEN_JS)); i++) await sleep(150);
  await ev(HIDE_HUB_JS);   // 허브를 내리고 단독 흐름으로(창은 그대로)
  await sleep(300);
  const inst = await ev(INSTALL_JS);
  if (inst === 'missing') { console.error('[판정 없음] 페이지에 휴지통 회신 함수가 없다 — 휴지통 이전 버전의 위젯이다'); process.exit(2); }
  vlog(`가로채기: ${inst}`);

  const who = await evj(`JSON.stringify({host: !!HOST, id: (currentUser&&currentUser.loginId)||''})`);
  if (!who.host || !who.id) { console.error('[판정 없음] 위젯이 로그인 상태가 아니다'); process.exit(2); }
  ME = who.id;

  BASE = dbSnap(ME, '시작 스냅샷');
  if (!BASE.meUid) { console.error(`[판정 없음] 로그인 계정(${ME})이 app_user 에 없다`); process.exit(2); }
  if (BASE.meRole !== 'admin' || !BASE.meActive) {
    console.error(`[판정 없음] 로그인 계정(${ME})이 활성 admin 이 아니다(${BASE.meRole}/${BASE.meActive ? '활성' : '비활성'}) — 휴지통은 admin 으로만 판정된다`);
    process.exit(2);
  }
  EXPECT = { counts: { ...BASE.counts }, hash: BASE.hash, meRole: BASE.meRole, meActive: BASE.meActive };
  log(`로그인 계정 ${ME}(user_id=${BASE.meUid}, 이름 "${BASE.meName}") · 활성 admin 확인`);
  log(`시작 스냅샷: 실행 ${countsKey(BASE.counts)}(과제/직원/발주처/구분/상태) · schema_version=${BASE.schemaVersion} · 해시 ${String(BASE.hash).slice(0, 12)}`);

  //  실행 코드값 — 시험 과제가 빌려 쓴다(값을 고치지 않는다. 참조만 한다).
  //  ★ 구분 2(선진행), 상태 2(종료)는 빌려 쓰지 않는다. 옛 특수 규칙(날짜와 상태 비움, 진행중만)은 2026-10-26 에 지웠지만,
  //    C13 이 그 두 행을 숨기고 쓰는 과제 수를 세므로 다른 케이스의 시험 과제가 거기에 끼지 않게 한다.
  //  ★ v13: 번호로 고른다(이름 글자 비교 없음, CODE-TABLE-IDS §3). saveProject/saveUser 가 번호를 받는다.
  const pick = (q, what) => Number(s1(q, what) || 0);
  const REAL = {
    sectionId: pick(`SELECT section_id FROM section_code WHERE is_active=1 AND section_id<>2 AND name NOT LIKE 'zzT%' ORDER BY sort_order, section_id LIMIT 1`, '실 구분'),
    customerId: pick(`SELECT customer_id FROM customer WHERE is_active=1 AND name NOT LIKE 'zzC%' ORDER BY name, customer_id LIMIT 1`, '실 발주처'),
    statusId: pick(`SELECT status_id FROM status_code WHERE is_active=1 AND status_id<>2 AND name NOT LIKE 'zzT%' ORDER BY sort_order, status_id LIMIT 1`, '실 상태'),
    titleId: pick(`SELECT title_id FROM title_code WHERE is_active=1 ORDER BY sort_order, title_id LIMIT 1`, '실 직급'),
  };
  if (!REAL.sectionId || !REAL.customerId || !REAL.statusId || !REAL.titleId) {
    console.error(`[판정 없음] 시험 과제를 만들 실 코드값이 모자란다: ${JSON.stringify(REAL)}`);
    process.exit(2);
  }
  vlog(`빌려 쓸 실 코드값(번호): 구분=${REAL.sectionId} 발주처=${REAL.customerId} 상태=${REAL.statusId} 직급=${REAL.titleId}`);

  //  진입 문 둘을 각각 열어 확인해 둔다(§5.0) — C08 이 '내려가면 사라진다'를 보려면 먼저 서 있어야 한다.
  //   ① 과제 쪽: 「공식 과제 (DB)」 하단 줄의 #offTrash — 정적 버튼이고 위젯이면 보인다(발주처 관리와 같은 규칙).
  await ev(`openOfficialModal()`);
  const door0 = await waitPage((x) => x.offTrash === true, { timeout: 15000 });
  await ev(`(typeof closeModal==='function' && closeModal('#officialModal'), 1)`);
  //   ② 퇴사자 쪽: 「구성원 편집」 상단 막대의 #uaTrash — 관리자 회신이 와야 **생긴다**(숨김이 아니라 부재).
  await ev(`openUserAdmin()`);
  const door1 = await waitPage((x) => x.uaTrash === true, { timeout: 15000 });
  await ev(`(typeof closeModal==='function' && closeModal('#userAdminModal'), 1)`);
  //   ③ 「사용자 정보」에는 휴지통이 **없다**(2026-09-18) — 권한 회신 뒤에도 그 줄에 문이 나지 않아야 한다.
  //    ★ 단계 B 셋째 걸음: 메인 창에서 권한을 다시 읽고 메인 창 DOM 을 본다(사용자 정보는 메인 창에만 있다).
  await mainLoadUserPerm();
  const entry0 = await mainWaitTrue(`!document.getElementById('usUserAdmin') && !!document.getElementById('usEditRole')`, { timeout: 15000 });
  const usTrashGone = await mainCdp.ev(`(document.getElementById('usTrash') === null && !!document.getElementById('usEditRole'))`);

  /* ── C00 전제 · 회신 모양 ───────────────────────────────────────────── */
  await runCase('C00', '전제 · 진입 문 둘 · trashGet 회신 모양', async () => {
    okq('C00 「🗑 휴지통」 문이 공식 과제 화면에 보인다(위젯)', !!door0,
      '#offTrash 가 없거나 숨겨져 있다 — offSyncExportBtn 이 위젯 여부로 노출을 맞추지 못했다');
    okq('C00 「휴지통」(#uaTrash) 문이 구성원 편집 상단 막대에 생겼다(관리자 회신)', !!door1,
      '#uaTrash 가 없다 — uaAdminBar 가 admin 회신을 admin 으로 읽지 못했다');
    okq('C00 「사용자 정보」에는 휴지통이 없다(§11-32 의 자리로 되돌아가지 않았다)', usTrashGone === true,
      '#usTrash 가 살아 있다 — 휴지통은 그 도메인의 화면이 연다');
    okq('C00 「사용자 정보」에 구성원 입구가 없다(J5 · 2026-10-02)', !!entry0,
      '#usUserAdmin 이 남아 있다 — J5 로 없앤 입구다(편집 화면은 openUserAdmin · 「⚙ 관리」)');
    const { reply, data } = await trashGet();
    if (!okq('C00 trashGet 회신 ok(found)', !!(reply && reply.ok), JSON.stringify(reply).slice(0, 200))) return;
    okq('C00 admin:true', !!(data && data.admin === true), JSON.stringify(data && data.admin));
    const keys = ['projects', 'users', 'customers', 'sections', 'statuses'];
    const miss = keys.filter((k) => !Array.isArray(data && data[k]));
    okq('C00 목록 다섯이 모두 배열로 왔다', miss.length === 0, '없는 키: ' + miss.join(', '));
    if (miss.length === 0) {
      note(`휴지통 기준선: 과제 ${data.projects.length} · 인력 ${data.users.length} · 발주처 ${data.customers.length} · ` +
        `구분 ${data.sections.length} · 상태 ${data.statuses.length}건(전부 실행 — 이 수는 라운드 끝에 그대로 돌아와야 한다)`);
    }
    //  행 모양 계약 — 한 건이라도 있으면 여섯 필드가 다 있어야 한다(§4.2).
    const any = keys.map((k) => (data && data[k] && data[k][0]) || null).find(Boolean);
    if (any) {
      const need = ['key', 'name', 'sub', 'refs', 'deletable', 'why'];
      const lack = need.filter((f) => !(f in any));
      okq('C00 행 모양이 계약대로(key·name·sub·refs·deletable·why)', lack.length === 0, '빠진 필드: ' + lack.join(', '));
    } else note('휴지통이 비어 있어 행 모양은 뒤 케이스에서 본다');
  });

  const P1 = NM.proj(1);

  /* ── C01 과제 — 편입 → 숨김 → 복구 → 삭제 ────────────────────────── */
  await runCase('C01', `과제(${P1}) 등록·편입·숨김·복구·이름대조·삭제`, async () => {
    const uid = await makeProject(P1, REAL);
    okq('C01 과제가 DB 에 활성으로 앉았다', projActive(uid) === 1, `is_active=${projActive(uid)}`);
    let has = false;
    for (let i = 0; i < 40 && !has; i++) { has = await catalogHas(uid); if (!has) await sleep(150); }
    if (!okq('C01 카탈로그에 새 과제가 실렸다(__applyProjects)', has)) return;

    //  ① 편입 — 앱 자신의 경로(카탈로그 [추가])로. 이 한 행이 곧 refs 1 이 된다.
    await appSubscribe(uid);
    const c0 = await subCat(uid);
    okq('C01 편입분이 생겼다(source=db · dbGone 아님)', !!c0 && c0.source === 'db' && c0.dbGone === false, JSON.stringify(c0));
    const seeded = await waitSqlCount(`SELECT COUNT(*) FROM cal_category WHERE project_uid=${esc(uid)}`, 1,
      { what: 'C01 편입분 DB 반영' });
    if (!okq('C01 편입분이 DB(cal_category)에 앉았다', seeded, '15초 안에 dbSave 가 반영되지 않았다')) return;

    //  ①-b 두 번째 편입자 — refs 는 '편입한 **사람 수**'다. 하나만 두면 '1이 나온다'가 우연인지 계약인지 갈리지 않는다.
    //     ★ SQL 로 심는 이유는 C03 과 같다: 이 계정은 한 번도 로그인하지 않으므로(넷커스 자격이 없다) 앱 경로가 없다.
    //     ★ uid 는 반드시 'db-' + project.uid 다 — chk_cal_category_projuid 가 (source='db' · 39자 · 접두 db-)
    //       셋을 함께 강제한다. 어기면 3819 로 막힌다(schema-calendar.sql §5.2).
    const U0 = NM.user(0);
    let u0 = 0;
    try { u0 = await makeUser(U0, { titleId: REAL.titleId }); }
    catch (e) { ok('C01 두 번째 편입자 등록', false, e.message); }
    if (u0) {
      sql(`DELETE FROM cal_category WHERE user_id=${u0};\n` +
        `INSERT INTO cal_category (user_id,cat_no,uid,source,name,color,description,project_uid,sort_order,created_at,updated_at) ` +
        `VALUES (${u0},1,${esc('db-' + uid)},'db',${esc(P1)},'#5b6b7d','',${esc(uid)},10,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        { readOnly: false, idempotent: true, what: 'C01 두 번째 편입분 심기' });
      const n2 = n1(`SELECT COUNT(*) FROM cal_category WHERE project_uid=${esc(uid)}`, 'C01 편입분 수');
      okq('C01 같은 과제를 가리키는 편입분이 둘이 됐다(두 사람)', n2 === 2, `실제 ${n2}`);
    }
    const wantRefs = u0 ? 2 : 1;

    //  ② 숨김 — 여기서부터 휴지통의 세계다.
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C01 숨김 성공 회신', hide.ok, hide.msg)) return;
    okq('C01 DB is_active=0', projActive(uid) === 0, `is_active=${projActive(uid)}`);
    okq('C01 카탈로그에서 사라졌다', (await catalogHas(uid)) === false);
    const c1 = await subCat(uid);
    okq('C01 편입분이 dbGone 으로 바뀌었다(숨김도 "카탈로그에 없음"이다)', !!c1 && c1.dbGone === true, JSON.stringify(c1));

    //  ③ 휴지통 조회 — 힌트(deletable·refs·why)가 설계대로인가.
    const g = (await trashGet()).data;
    const row = trFind(g, 'projects', uid);
    if (!okq('C01 휴지통 「과제」 탭에 보인다', !!row, '목록에 없다')) return;
    okq('C01 이름이 그대로다', row.name === P1, JSON.stringify(row.name));
    okq('C01 deletable:true(과제는 참조가 있어도 지울 수 있다 · §3.1)', row.deletable === true, JSON.stringify(row.deletable));
    okq(`C01 refs = 편입한 개인 카테고리 수(${wantRefs})`, Number(row.refs) === wantRefs, `실제 ${row.refs}`);
    okq('C01 why 는 비어 있다(막을 이유가 없다)', row.why === '', JSON.stringify(row.why));

    //  ④ 화면 — 실제 DOM 의 버튼 둘.
    let s = await openTrash({ tab: 'project' });
    //  ★ 과제 쪽 문은 탭 넷이다(과제·발주처·구분·상태) — 퇴사자는 「구성원 편집」의 다른 문이 연다(2026-09-18).
    okq('C01 휴지통이 관리자 모드로 열렸다(과제 쪽 문 · 탭 4개)', s.trAdmin === true && s.tabs === 4, `admin=${s.trAdmin} tabs=${s.tabs}`);
    okq('C01 머리말이 「휴지통」이다(과제 쪽 문)', s.trTitle === '휴지통', JSON.stringify(s.trTitle));
    const btn = await trRow(uid);
    okq('C01 화면에 [복구]가 있다', !!btn.restore && btn.restore.text === '복구', JSON.stringify(btn.restore));
    okq('C01 화면의 [영구 삭제]가 켜져 있다', !!btn.del && btn.del.disabled === false, JSON.stringify(btn.del));

    //  ⑤ 복구 — 화면 경로 그대로(버튼 → confirmBox → [복구]).
    {
      const b = await pstate();
      const c = await uiTrashClick('restore', uid);
      if (!okq('C01 [복구] 클릭', c === 'clicked', c)) return;
      await clickCfOk();
      const done = await waitPage((x) => x.t > b.t, { timeout: 20000 });
      if (!okq('C01 복구 회신 도착', !!done)) return;
      const rep = await evj(`JSON.stringify(__tr.t[__tr.t.length-1])`);
      if (!okq('C01 복구 성공', rep.ok === true, rep.msg)) return;
      //  ★ 갱신 목록(회신의 trash · 푸시 __applyProjects)은 **성공했을 때만** 온다 — 실패에도 기다리면
      //    한 케이스가 타임아웃 12초를 헛되이 태우고, 그 지연이 원인처럼 보인다.
      await waitPage((x) => x.ta > b.ta && x.pa > b.pa, { timeout: 12000 });
    }
    okq('C01 DB is_active=1 로 돌아왔다', projActive(uid) === 1, `is_active=${projActive(uid)}`);
    okq('C01 카탈로그에 복귀했다', (await catalogHas(uid)) === true);
    const c2 = await subCat(uid);
    okq('C01 편입분의 dbGone 이 풀렸다', !!c2 && c2.dbGone === false, JSON.stringify(c2));

    //  ⑥ 다시 숨기고 — 이름 대조를 화면과 호스트 양쪽에서 본다.
    const hide2 = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C01 다시 숨김', hide2.ok, hide2.msg)) return;
    await openTrash({ tab: 'project' });

    //  ⑥-a 화면: 틀린 이름을 치면 [영구 삭제]가 **켜지지 않는다**.
    {
      const c = await uiTrashClick('delete', uid);
      if (!okq('C01 [영구 삭제] 클릭 → 이름 입력창', c === 'clicked', c)) return;
      const opened = await waitPage((x) => x.ctOpen === true, { timeout: 8000 });
      if (!okq('C01 confirmTyped 가 열렸다', !!opened)) return;
      okq('C01 처음에는 버튼이 꺼져 있다', opened.ctDisabled === true, String(opened.ctDisabled));
      await ctType(P1 + '오타');
      const wrong = await pstate();
      okq('C01 이름이 다르면 버튼이 켜지지 않는다', wrong.ctDisabled === true, String(wrong.ctDisabled));
      await ctType(' ' + P1);   // 앞 공백 한 칸 — TRIM 하지 않는다는 계약(§5.2)
      const pad = await pstate();
      okq('C01 앞뒤 공백도 다른 이름이다(TRIM 없음)', pad.ctDisabled === true, String(pad.ctDisabled));
      await ctCancel();
      await waitPage((x) => x.ctOpen === false, { timeout: 5000 });
    }

    //  ⑥-b 호스트: 화면을 통째로 우회해도 같은 문장으로 거부한다(시험 계약 ⑤).
    {
      const rep = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: 'wrong' }, 't');
      okq('C01 이름 불일치 거부', rep.ok === false, `ok=${rep.ok}`);
      okq('C01 거부 문구가 §4.3 그대로', rep.msg === MSG.name, JSON.stringify(rep.msg));
      okq('C01 DB 행은 그대로다', projRows(uid) === 1, `행 ${projRows(uid)}`);
    }

    //  ⑦ 이름을 맞춰 삭제 — 화면 경로.
    {
      await openTrash({ tab: 'project' });
      const b = await pstate();
      const c = await uiTrashClick('delete', uid);
      if (!okq('C01 [영구 삭제] 다시 클릭', c === 'clicked', c)) return;
      if (!(await waitPage((x) => x.ctOpen === true, { timeout: 8000 }))) { ok('C01 confirmTyped 재오픈', false); return; }
      await ctType(P1);
      const on = await pstate();
      if (!okq('C01 이름이 같으면 버튼이 켜진다', on.ctDisabled === false, String(on.ctDisabled))) return;
      await ctOkClick();
      const done = await waitPage((x) => x.t > b.t, { timeout: 20000 });
      if (!okq('C01 삭제 회신 도착', !!done)) return;
      const rep = await evj(`JSON.stringify(__tr.t[__tr.t.length-1])`);
      const delOk = okq('C01 삭제 성공', rep.ok === true, rep.msg);
      okq('C01 성공 문구', rep.msg === MSG.done, JSON.stringify(rep.msg));
      if (delOk) await waitPage((x) => x.ta > b.ta && x.pa > b.pa, { timeout: 12000 });
    }
    okq('C01 DB 에서 과제 행이 사라졌다(0행)', projRows(uid) === 0, `행 ${projRows(uid)}`);
    okq('C01 카탈로그에도 없다', (await catalogHas(uid)) === false);
    //  ★ 편입분은 **두 사람 몫 다** 남는다 — project_uid 는 FK 가 아니라 문자열 참조라 DB 가 지우지 않는다(§3.1).
    //    '지워야 할 것이 하나 있는데 하나만 남았다' 를 가리려면 수로 봐야 한다.
    okq(`C01 편입분 ${wantRefs}행이 그대로 남는다(문자열 참조 · FK 아님 · §3.1)`,
      n1(`SELECT COUNT(*) FROM cal_category WHERE project_uid=${esc(uid)}`, 'C01 삭제 뒤 편입분') === wantRefs,
      `실제 ${n1(`SELECT COUNT(*) FROM cal_category WHERE project_uid=${esc(uid)}`, 'C01 삭제 뒤 편입분(재)')}`);
    const c3 = await subCat(uid);
    okq('C01 내 편입분은 남고 dbGone 이 파생된다(라벨·일정 보존 · §3.1)', !!c3 && c3.dbGone === true, JSON.stringify(c3));
    const g2 = (await trashGet()).data;
    okq('C01 휴지통 「과제」 탭에서도 사라졌다', !trFind(g2, 'projects', uid));

    //  ⑧ 편입분 정리 — **내 것은 앱 경로**(구독 해제), 남의 것(SQL 로 심은 zzU)은 SQL 로.
    //     SQL 로 내 것을 지우면 앱 상태와 갈려 다음 저장이 되살린다(잔재의 씨앗). 반대로 남의 것은 앱 경로가 없다.
    if (u0) {
      sql(`DELETE FROM cal_category WHERE user_id=${u0};\n` +
        `DELETE FROM cal_project_watch WHERE user_id=${u0};\n` +
        `DELETE FROM cal_user_rev WHERE user_id=${u0};\n` +
        `DELETE FROM app_user WHERE user_id=${u0}`,
        { readOnly: false, idempotent: true, what: 'C01 두 번째 편입자 정리' });
      okq('C01 두 번째 편입자 정리(0행)',
        n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${u0}`, 'C01 두 번째 편입자 확인') === 0);
    }
    await appUnsubscribe(uid);
    const gone = await waitSqlCount(`SELECT COUNT(*) FROM cal_category WHERE source='db' AND name=${esc(P1)}`, 0,
      { what: 'C01 편입분 정리' });
    okq('C01 편입분을 앱 경로로 정리했다(cal_category 0행)', gone, '구독 해제가 DB 에 반영되지 않았다');
  });

  /* ── C02 인력(기록 0) ────────────────────────────────────────────── */
  const U1 = NM.user(1);
  await runCase('C02', `인력 기록 0(${U1}) 등록·퇴사·삭제`, async () => {
    const uid = await makeUser(U1, { titleId: REAL.titleId });
    const off = await hsend({ cmd: 'setUserActive', userId: uid, active: false, includeInactive: false }, 'u');
    if (!okq('C02 퇴사 성공 회신', off.ok, off.msg)) return;

    const g = (await trashGet()).data;
    const row = trFind(g, 'users', uid);
    if (!okq('C02 휴지통 「인력」 탭에 보인다', !!row)) return;
    okq('C02 이름이 그대로다', row.name === U1, JSON.stringify(row.name));
    okq('C02 refs 0(기록이 없다)', Number(row.refs) === 0, `실제 ${row.refs}`);
    okq('C02 deletable:true', row.deletable === true, JSON.stringify(row));
    okq('C02 why 는 비어 있다', row.why === '', JSON.stringify(row.why));

    const rep = await hsend({ cmd: 'trashDelete', kind: 'user', key: String(uid), confirm: U1 }, 't', { expectPush: 'ta' });
    okq('C02 삭제 성공', rep.ok === true, rep.msg);
    okq('C02 성공 문구', rep.msg === MSG.done, JSON.stringify(rep.msg));
    okq('C02 app_user 0행', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${uid}`, 'C02 잔여') === 0);
    okq('C02 cal_project_watch 0행(부속 표를 같은 트랜잭션에서 지웠다, §3.1. 서식 설정 표는 구조 22 에서 없앴다)',
      n1(`SELECT COUNT(*) FROM cal_project_watch WHERE user_id=${uid}`, 'C02 watch') === 0);
    okq('C02 구조 22: 없앤 표(cal_user_pref, cal_task_hours, cal_migration_log)가 DB 에 없다',
      n1(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('cal_user_pref','cal_task_hours','cal_migration_log')`, 'C02 없앤 표') === 0);
    okq('C02 cal_user_rev 0행', n1(`SELECT COUNT(*) FROM cal_user_rev WHERE user_id=${uid}`, 'C02 rev') === 0);
  });

  /* ── C03 인력(기록 2) ────────────────────────────────────────────── */
  const U2 = NM.user(2);
  await runCase('C03', `인력 기록 있음(${U2}) — 거부되고 퇴사 상태로 남는다`, async () => {
    const uid = await makeUser(U2, { titleId: REAL.titleId });
    //  기록을 심는다 — 개인 과제 1 + 일정 1 = §3.2 의 기록 표(구조 22 에서 7개) 합계 2건.
    //  ★ 앱이 만든 것이 아니라 SQL 로 심는 이유: 이 계정은 **한 번도 로그인하지 않는다**(넷커스 자격이 없다).
    //    앱 경로로는 남의 계정에 기록을 만들 길이 없으므로, 여기서만 정본 스키마를 직접 따른다.
    //  ★ 개인 과제(source='local', project_uid NULL)로 두는 이유: 공식 과제였다면
    //    chk_cal_category_projuid 가 uid·project_uid 짝을 강제한다(§5.2). 이 케이스가 보려는 것은
    //    '기록 수' 하나뿐이라 가장 단순한 쪽을 고른다.
    //  ★ 고정 키(cat_no=1 · entry_no=1)로 넣고 앞에서 지운다 — 재적용이 같은 결과라 idempotent 자격이 있다.
    sql(
      `DELETE FROM cal_entry WHERE user_id=${uid};\n` +
      `DELETE FROM cal_category WHERE user_id=${uid};\n` +
      `INSERT INTO cal_category (user_id,cat_no,uid,source,name,color,description,project_uid,sort_order,created_at,updated_at) ` +
      `VALUES (${uid},1,${esc('c-zz' + OPT.seed + '-cat00000001')},'local',${esc('zz기록과제')},'#5b6b7d','',NULL,10,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3));\n` +
      `INSERT INTO cal_entry (user_id,entry_no,uid,cat_no,entry_date,all_day,title,location,sort_order,created_at,updated_at) ` +
      `VALUES (${uid},1,${esc('e-zz' + OPT.seed + '-ent00000001')},1,'2026-09-10',0,${esc('zz기록일정')},'',10,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      { readOnly: false, idempotent: true, what: 'C03 기록 심기' });
    const seeded = n1(`SELECT (SELECT COUNT(*) FROM cal_category WHERE user_id=${uid}) + (SELECT COUNT(*) FROM cal_entry WHERE user_id=${uid})`, 'C03 기록 수');
    if (!okq('C03 기록 2건을 심었다(과제 1 + 일정 1)', seeded === 2, `실제 ${seeded}`)) return;
    const want = MSG.records(seeded);

    const off = await hsend({ cmd: 'setUserActive', userId: uid, active: false, includeInactive: false }, 'u');
    if (!okq('C03 퇴사 성공 회신', off.ok, off.msg)) return;

    const g = (await trashGet()).data;
    const row = trFind(g, 'users', uid);
    if (!okq('C03 휴지통 「구성원」 탭(trashGet users)에 보인다', !!row)) return;
    okq('C03 refs = 기록 수(2)', Number(row.refs) === seeded, `실제 ${row.refs}`);
    okq('C03 deletable:false', row.deletable === false, JSON.stringify(row.deletable));
    okq('C03 why 가 §4.3 문장 그대로', row.why === want, `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(row.why)}`);

    //  화면: 버튼이 꺼지고 사유가 title 로 붙는다(§5.1 — 눌러 봐야 거부되는 버튼은 이유를 알려 주지 않는다).
    //   ★ 퇴사자는 **다른 문**(「구성원 편집」의 #uaTrash)이 연다 — 사람 쪽 탭 셋(구성원 · 직급 · 소속)이고 첫 탭이 구성원이다
    //     (2026-10-02 ADMIN-HUB-3 M3 · 예전: 탭 줄 없이 목록만 · 머리말 「퇴사자 휴지통」 → 이제 두 문 모두 「휴지통」 · M5).
    {
      const su = await openTrash({ tab: 'user' });
      const kinds = await evj(`JSON.stringify([].map.call(document.querySelectorAll('#trTabs [data-trtab]'), function(b){ return b.dataset.trtab; }))`);
      okq('C03 사람 쪽 문의 탭 = 구성원 · 직급 · 소속(M3 · ADMIN-HUB-4 N6)', JSON.stringify(kinds) === JSON.stringify(['user', 'title', 'unit']), JSON.stringify(kinds));
      okq('C03 사람 쪽 문은 구성원 탭에서 연다', su.trTab === 'user', su.trTab);
      okq('C03 머리말이 「휴지통」이다(M5)', su.trTitle === '휴지통', JSON.stringify(su.trTitle));
    }
    const btn = await trRow(uid);
    okq('C03 화면의 [영구 삭제]가 꺼져 있다', !!btn.del && btn.del.disabled === true, JSON.stringify(btn.del));
    okq('C03 꺼진 버튼의 title 이 사유(why)와 같다', !!btn.del && btn.del.title === want, JSON.stringify(btn.del && btn.del.title));
    okq('C03 [복구]는 살아 있다(되돌리기는 막지 않는다)', !!btn.restore && btn.restore.disabled === false, JSON.stringify(btn.restore));
    const clicked = await uiTrashClick('delete', uid);
    okq('C03 화면으로는 삭제를 시작할 수 없다', clicked === 'disabled', clicked);

    //  호스트: 화면을 우회해도 같은 문장으로 거부한다(판정은 트랜잭션 안이다 · §4.2).
    const rep = await hsend({ cmd: 'trashDelete', kind: 'user', key: String(uid), confirm: U2 }, 't');
    okq('C03 호스트도 거부한다', rep.ok === false, `ok=${rep.ok}`);
    okq('C03 거부 문구가 화면 힌트와 글자까지 같다', rep.msg === want, `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(rep.msg)}`);
    okq('C03 행은 남고 is_active=0', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${uid} AND is_active=0`, 'C03 잔존') === 1);

    //  정리 — FK 순서: 일정 → 과제 → 부속 2표 → 사람.
    sql(`DELETE FROM cal_entry WHERE user_id=${uid};\n` +
        `DELETE FROM cal_category WHERE user_id=${uid};\n` +
        `DELETE FROM cal_project_watch WHERE user_id=${uid};\n` +
        `DELETE FROM cal_user_rev WHERE user_id=${uid};\n` +
        `DELETE FROM app_user WHERE user_id=${uid}`,
      { readOnly: false, idempotent: true, what: 'C03 정리' });
    okq('C03 정리 완료(zz 인력 0행)', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${uid}`, 'C03 정리 확인') === 0);
  });

  /* ── C04 코드 3종 ─────────────────────────────────────────────────── */
  const CU = NM.cust(), SE = NM.sec(), STT = NM.stat(), P2 = NM.proj(2);
  await runCase('C04', '발주처·구분·상태 — 쓰는 과제가 있으면 거부, 없으면 삭제', async () => {
    const a1 = await hreq('addCustomer', { name: CU });
    if (!okq('C04 발주처 추가', !!(a1 && a1.ok), JSON.stringify(a1))) return;
    const a2 = await hreq('codeAdd', { kind: 'section', name: SE });
    if (!okq('C04 구분 추가', !!(a2 && a2.ok), JSON.stringify(a2))) return;
    const a3 = await hreq('codeAdd', { kind: 'status', name: STT });
    if (!okq('C04 상태 추가', !!(a3 && a3.ok), JSON.stringify(a3))) return;
    //  ★ v13: 새 행은 AUTO_INCREMENT 번호를 받는다. 추가는 이름으로, 나머지(숨김·복구·삭제·휴지통 키)는 그 번호로 한다.
    const CUid = n1(`SELECT customer_id FROM customer WHERE name=${esc(CU)}`, 'C04 발주처 번호');
    const SEid = n1(`SELECT section_id FROM section_code WHERE name=${esc(SE)}`, 'C04 구분 번호');
    const STid = n1(`SELECT status_id FROM status_code WHERE name=${esc(STT)}`, 'C04 상태 번호');
    if (!okq('C04 새 코드 셋의 번호를 찾았다', CUid > 0 && SEid > 0 && STid > 0, J({ CUid, SEid, STid }))) return;
    //  새 번호가 2 면 시드 행(선진행, 종료)이 없던 DB 다. 이 케이스는 그 번호를 영구 삭제하므로, 시드 번호와 겹치지 않는지 먼저 본다.
    okq('C04 새 구분, 상태 번호가 시드 번호(2)가 아니다', SEid !== 2 && STid !== 2, J({ SEid, STid }));

    const uid = await makeProject(P2, { sectionId: SEid, customerId: CUid, statusId: STid });
    const linked = sql(`SELECT CAST(section_id AS CHAR), CAST(customer_id AS CHAR), CAST(IFNULL(status_id,0) AS CHAR) FROM project WHERE uid=${esc(uid)}`, { what: 'C04 과제 번호' })[0] || [];
    okq('C04 과제가 새 번호 셋을 가리킨다(section_id, customer_id, status_id)',
      J(linked) === J([String(SEid), String(CUid), String(STid)]), J(linked));
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C04 그 과제를 숨겼다(숨긴 과제도 FK 로 붙든다)', hide.ok, hide.msg)) return;

    for (const [kind, id, label] of [['customer', CUid, '발주처'], ['section', SEid, '구분'], ['status', STid, '상태']]) {
      const r = kind === 'customer'
        ? await hreq('setCustomerActive', { customerId: id, active: false })
        : await hreq('codeSetActive', { kind, id, active: false });
      okq(`C04 ${label} 숨김`, !!(r && r.ok), JSON.stringify(r));
    }

    //  ① 쓰는 과제가 1건(숨긴 과제 포함) → 셋 다 지울 수 없다.
    let g = (await trashGet()).data;
    const want1 = MSG.inUse(1);
    for (const [key, id, name, label] of [['customers', CUid, CU, '발주처'], ['sections', SEid, SE, '구분'], ['statuses', STid, STT, '상태']]) {
      const row = trFind(g, key, String(id));   // 휴지통 키 = 번호 문자열
      if (!okq(`C04 휴지통 ${label} 탭에 보인다(키 ${id})`, !!row)) continue;
      okq(`C04 ${label} 이름(라벨)이 그대로다`, row.name === name, JSON.stringify(row.name));
      okq(`C04 ${label} refs 1`, Number(row.refs) === 1, `실제 ${row.refs}`);
      okq(`C04 ${label} deletable:false`, row.deletable === false, JSON.stringify(row.deletable));
      okq(`C04 ${label} why 가 §4.3 문장 그대로`, row.why === want1, `기대 ${JSON.stringify(want1)} / 실제 ${JSON.stringify(row.why)}`);
    }
    {
      const rep = await hsend({ cmd: 'trashDelete', kind: 'customer', key: String(CUid), confirm: CU }, 't');
      okq('C04 발주처 삭제는 거부된다(화면 우회)', rep.ok === false, `ok=${rep.ok}`);
      okq('C04 거부 문구 일치', rep.msg === want1, `기대 ${JSON.stringify(want1)} / 실제 ${JSON.stringify(rep.msg)}`);
      okq('C04 발주처 행은 그대로', n1(`SELECT COUNT(*) FROM customer WHERE customer_id=${CUid}`, 'C04 발주처 잔존') === 1);
    }

    //  ② 그 과제를 휴지통에서 지우면 셋 다 지울 수 있게 된다.
    {
      const rep = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P2 }, 't', { expectPush: 'ta' });
      if (!okq('C04 그 과제를 휴지통에서 삭제', rep.ok === true, rep.msg)) return;
      okq('C04 과제 0행', projRows(uid) === 0);
    }
    g = (await trashGet()).data;
    for (const [key, id, label] of [['customers', CUid, '발주처'], ['sections', SEid, '구분'], ['statuses', STid, '상태']]) {
      const row = trFind(g, key, String(id));
      okq(`C04 ${label} 가 이제 deletable:true`, !!row && row.deletable === true && Number(row.refs) === 0, JSON.stringify(row));
    }

    //  ③ 복구 한 번 — 코드 2종의 복구는 sort_order 를 맨 뒤(MAX+10)로 새로 준다(§4.1 ★).
    //     옛 순번을 들고 돌아오면 활성끼리 겹쳐 드롭다운 순서가 콜레이션에 좌우된다(실측된 결함).
    {
      const maxBefore = n1(`SELECT COALESCE(MAX(sort_order),0) FROM section_code`, 'C04 구분 최대 순번');
      const rep = await hsend({ cmd: 'trashRestore', kind: 'section', key: String(SEid) }, 't', { expectPush: 'ta' });
      if (okq('C04 구분 복구 성공', rep.ok === true, rep.msg)) {
        const now = sql(`SELECT CAST(is_active AS CHAR), CAST(sort_order AS CHAR) FROM section_code WHERE section_id=${SEid}`, { what: 'C04 복구 확인' })[0] || [];
        okq('C04 복구된 구분이 활성이다', now[0] === '1', String(now[0]));
        okq(`C04 복구된 구분의 sort_order = MAX+10 (${maxBefore}+10)`, Number(now[1]) === maxBefore + 10, `실제 ${now[1]}`);
      }
      const r2 = await hreq('codeSetActive', { kind: 'section', id: SEid, active: false });
      okq('C04 다시 숨김(삭제 전제는 숨김이다)', !!(r2 && r2.ok), JSON.stringify(r2));
    }

    //  ④ 셋을 이름 대조로 지운다(오타 한 번씩 먼저).
    //     키는 번호, 확인 입력(confirm)은 여전히 **이름**이다(사람이 화면에서 치는 글자, §5.2).
    for (const [kind, id, name, table, idCol, label] of [
      ['customer', CUid, CU, 'customer', 'customer_id', '발주처'],
      ['section', SEid, SE, 'section_code', 'section_id', '구분'],
      ['status', STid, STT, 'status_code', 'status_id', '상태'],
    ]) {
      const bad = await hsend({ cmd: 'trashDelete', kind, key: String(id), confirm: name + 'X' }, 't');
      okq(`C04 ${label} 이름 오타는 거부`, bad.ok === false && bad.msg === MSG.name, JSON.stringify(bad));
      const byId = await hsend({ cmd: 'trashDelete', kind, key: String(id), confirm: String(id) }, 't');
      okq(`C04 ${label} 확인란에 번호를 쳐도 거부(이름 대조)`, byId.ok === false && byId.msg === MSG.name, JSON.stringify(byId));
      const rep = await hsend({ cmd: 'trashDelete', kind, key: String(id), confirm: name }, 't', { expectPush: 'ta' });
      okq(`C04 ${label} 삭제 성공`, rep.ok === true, rep.msg);
      okq(`C04 ${label} 0행`, n1(`SELECT COUNT(*) FROM ${table} WHERE ${idCol}=${id}`, `C04 ${label} 잔여`) === 0);
    }
  });

  /* ── C05 활성 항목 거부 ──────────────────────────────────────────── */
  const P3 = NM.proj(3);
  await runCase('C05', '활성 항목은 지울 수 없다(화면 우회)', async () => {
    const uid = await makeProject(P3, REAL);
    okq('C05 활성 상태로 서 있다', projActive(uid) === 1, `is_active=${projActive(uid)}`);
    const g = (await trashGet()).data;
    okq('C05 활성이라 휴지통에는 보이지 않는다', !trFind(g, 'projects', uid));
    const rep = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P3 }, 't');
    okq('C05 거부됐다', rep.ok === false, `ok=${rep.ok}`);
    okq('C05 거부 문구가 §4.3 그대로', rep.msg === MSG.active, JSON.stringify(rep.msg));
    okq('C05 DB 행 그대로', projRows(uid) === 1, `행 ${projRows(uid)}`);

    //  정리 — 두 단계(숨김 → 삭제)를 그대로 밟는다. 이 시험도 지름길을 쓰지 않는다.
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C05 숨김', hide.ok, hide.msg)) return;
    const del = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P3 }, 't', { expectPush: 'ta' });
    okq('C05 숨긴 뒤에는 지워진다', del.ok === true, del.msg);
    okq('C05 정리 완료(0행)', projRows(uid) === 0);
  });

  /* ── C06 알 수 없는 대상 / 이미 없는 항목 ───────────────────────── */
  await runCase('C06', '알 수 없는 대상 · 이미 없는 항목', async () => {
    const r1 = await hsend({ cmd: 'trashDelete', kind: 'bogus', key: 'x', confirm: 'x' }, 't');
    okq('C06 알 수 없는 종류는 거부', r1.ok === false, `ok=${r1.ok}`);
    okq('C06 문구 일치', r1.msg === MSG.kind, JSON.stringify(r1.msg));
    const ghost = '00000000-0000-0000-0000-000000000000';
    const r2 = await hsend({ cmd: 'trashDelete', kind: 'project', key: ghost, confirm: 'x' }, 't');
    okq('C06 없는 키는 거부', r2.ok === false, `ok=${r2.ok}`);
    okq('C06 문구 일치(목록 새로고침 안내)', r2.msg === MSG.gone, JSON.stringify(r2.msg));
    okq('C06 유령 uid 는 애초에 DB 에 없다', projRows(ghost) === 0);
  });

  /* ── C07 자기 계정 ────────────────────────────────────────────────── */
  await runCase('C07', '자기 계정은 지울 수 없다', async () => {
    const before = dbSnap(ME, 'C07 전');
    const rep = await hsend({ cmd: 'trashDelete', kind: 'user', key: String(before.meUid), confirm: before.meName }, 't');
    okq('C07 거부됐다', rep.ok === false, `ok=${rep.ok}`);
    //  ★★ 문장은 **하나로 정해져 있다.** 로그인 계정은 반드시 활성이고(비활성이면 애초에 관문을 못 지난다),
    //    §3.4 의 관문 순서는 ② 숨긴 항목만 → ③ 자기 계정이다. 그래서 여기서 나올 수 있는 문장은 ② 하나뿐이다.
    //    '둘 중 하나' 로 두면 관문 순서가 뒤바뀌어도 통과한다 — 그건 판정이 아니라 눈감기다(2026-09-10 검토).
    okq('C07 거부 문구는 「활성 항목」이다(§3.4 의 ②가 ③보다 앞이다)',
      rep.msg === MSG.active, JSON.stringify(rep.msg));
    note('C07 TrashSelfMsg(자기 계정)는 **실동작으로는 닿지 않는다** — 자기 계정은 퇴사 처리할 수 없어서' +
      '(USER-ADMIN §4.4-1) 휴지통에 자기 자신이 실릴 수 없고, 활성 관문(②)이 언제나 먼저 막는다. ' +
      '규칙은 퇴사 규칙과 한 벌이라 지우지 않고 **정적 계약**으로 남긴다 — TRASH-DELETE §11-22.');
    const after = dbSnap(ME, 'C07 확인');
    okq('C07 내 행은 손대지 않았다',
      after.meUid === before.meUid && after.meRole === before.meRole && after.meActive === before.meActive,
      `${after.meRole}/${after.meActive}`);
  });

  /* ── C09 이미 복구된 항목의 재복구 ───────────────────────────────── */
  //  ★ 두 관리자가 같은 항목을 동시에 복구하면 뒤에 온 쪽이 **이미 활성인 행**에 UPDATE 를 걸었고,
  //    구분·상태는 그 자리에서 sort_order 를 MAX+10 으로 다시 매겨 멀쩡히 쓰이던 값이 목록 맨 뒤로 튀었다.
  //    지금은 is_active 를 같은 트랜잭션에서 잠근 채 읽어 **낡은 목록**이라고 말한다(실패가 아니다).
  const P4 = NM.proj(4);
  await runCase('C09', `이미 복구된 항목(${P4}) — 재복구는 「목록이 낡았다」로 거부`, async () => {
    const uid = await makeProject(P4, REAL);
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C09 숨김 성공', hide.ok, hide.msg)) return;
    okq('C09 DB is_active=0', projActive(uid) === 0, `is_active=${projActive(uid)}`);

    const r1 = await hsend({ cmd: 'trashRestore', kind: 'project', key: uid }, 't', { expectPush: 'ta' });
    if (!okq('C09 첫 복구 성공', r1.ok === true, r1.msg)) return;
    okq('C09 DB is_active=1 로 돌아왔다', projActive(uid) === 1, `is_active=${projActive(uid)}`);

    //  ★ 두 번째 복구 — 목록을 새로고침하지 않은 관리자가 같은 버튼을 다시 누른 모양이다.
    const r2 = await hsend({ cmd: 'trashRestore', kind: 'project', key: uid }, 't');
    okq('C09 두 번째 복구는 거부된다', r2.ok === false, `ok=${r2.ok}`);
    okq('C09 거부 문구가 §4.1 그대로(새로고침 안내)', r2.msg === MSG.already, JSON.stringify(r2.msg));
    okq('C09 DB 는 활성 그대로다(두 번 쓰지 않았다)', projActive(uid) === 1, `is_active=${projActive(uid)}`);
    okq('C09 휴지통에는 여전히 보이지 않는다(활성이므로)',
      !trFind((await trashGet()).data, 'projects', uid));

    //  정리 — 숨김 → 이름 대조 삭제. 이 시험도 지름길을 쓰지 않는다.
    const h2 = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C09 정리: 숨김', h2.ok, h2.msg)) return;
    const del = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P4 }, 't', { expectPush: 'ta' });
    okq('C09 정리: 삭제', del.ok === true, del.msg);
    okq('C09 정리 완료(0행)', projRows(uid) === 0);
  });

  /* ── C10 confirmTyped 취소(실클릭) ───────────────────────────────── */
  //  ★ 취소는 '아무 일도 일어나지 않았다'가 계약이다. closeModal() 로 부르면 마크업의 [data-close] 배선이
  //    시험되지 않는다 — × 를 마크업에서 빼먹어도 통과한다. 그래서 **실제 버튼**을 누른다.
  const P5 = NM.proj(5);
  await runCase('C10', `확인창 취소(${P5}) — 호스트로 아무것도 나가지 않는다`, async () => {
    const uid = await makeProject(P5, REAL);
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C10 숨김 성공', hide.ok, hide.msg)) return;
    await openTrash({ tab: 'project' });

    const b = await pstate();
    const c = await uiTrashClick('delete', uid);
    if (!okq('C10 [영구 삭제] 클릭 → 이름 입력창', c === 'clicked', c)) return;
    if (!okq('C10 confirmTyped 가 열렸다',
      !!(await waitPage((x) => x.ctOpen === true, { timeout: 8000 })))) return;

    const x = await ev(`(function(){var b=document.querySelector('#confirmTypedModal [data-close]'); if(!b) return false; b.click(); return true;})()`);
    if (!okq('C10 [data-close] 실클릭', x === true, '확인창에 닫기 손잡이가 없다')) return;
    if (!okq('C10 확인창이 닫혔다', !!(await waitPage((y) => y.ctOpen === false, { timeout: 8000 })))) return;

    await sleep(500);   // 늦게 새어 나오는 요청이 있으면 여기서 잡힌다
    const fin = await pstate();
    okq('C10 호스트 회신이 0건이다(=아무것도 보내지 않았다)', fin.t === b.t, `${b.t} → ${fin.t}`);
    okq('C10 휴지통은 열린 채 잠기지도 않았다', fin.trOpen === true &&
      (await ev(`String((document.getElementById('trashModal')||{dataset:{}}).dataset.busy||'')`)) === '');
    const btn = await trRow(uid);
    okq('C10 행이 그대로 서 있다([영구 삭제] 켜짐)', !!btn.del && btn.del.disabled === false, JSON.stringify(btn.del));
    okq('C10 DB 행 그대로', projRows(uid) === 1, `행 ${projRows(uid)}`);

    //  정리
    const del = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P5 }, 't', { expectPush: 'ta' });
    okq('C10 정리: 삭제', del.ok === true, del.msg);
    okq('C10 정리 완료(0행)', projRows(uid) === 0);
  });

  /* ── C11 사유(why)를 보이는 줄로 낸다 ────────────────────────────── */
  //  ★ 예전에는 사유가 **꺼진 버튼의 title** 에만 있었다. 그런데 Chromium 은 disabled 컨트롤에 툴팁을
  //    띄우지 않는다 — 관리자는 '왜 안 눌리지'를 영영 알 수 없었다(2026-09-10). 지금은 행에 보이는 줄로 낸다.
  //    title 은 그대로 둔다(마우스가 아닌 경로 · 기존 시험의 손잡이) — 둘 다 있는지 함께 본다.
  const U4 = NM.user(4);
  await runCase('C11', `사유 가시화(${U4}) — .set-hint[data-trwhy] 로 보인다`, async () => {
    const uid = await makeUser(U4, { titleId: REAL.titleId });
    //  기록 1건이면 '기록 있음'이 성립한다(C03 과 같은 이유로 SQL 로 심는다 — 이 계정은 로그인하지 않는다).
    sql(`DELETE FROM cal_entry WHERE user_id=${uid};\n` +
      `DELETE FROM cal_category WHERE user_id=${uid};\n` +
      `INSERT INTO cal_category (user_id,cat_no,uid,source,name,color,description,project_uid,sort_order,created_at,updated_at) ` +
      `VALUES (${uid},1,${esc('c-zz' + OPT.seed + '-why00000001')},'local',${esc('zz사유과제')},'#5b6b7d','',NULL,10,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      { readOnly: false, idempotent: true, what: 'C11 기록 심기' });
    const seeded = n1(`SELECT COUNT(*) FROM cal_category WHERE user_id=${uid}`, 'C11 기록 수');
    if (!okq('C11 기록 1건을 심었다', seeded === 1, `실제 ${seeded}`)) return;
    const want = MSG.records(seeded);

    const off = await hsend({ cmd: 'setUserActive', userId: uid, active: false, includeInactive: false }, 'u');
    if (!okq('C11 퇴사 성공 회신', off.ok, off.msg)) return;
    const g = (await trashGet()).data;
    const row = trFind(g, 'users', uid);
    if (!okq('C11 휴지통 「인력」 탭에 보인다', !!row)) return;
    okq('C11 호스트 why 가 §4.3 문장 그대로', row.why === want, `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(row.why)}`);

    await openTrash({ tab: 'user' });
    //  data-trwhy 값은 행의 key(=user_id)라 숫자다 — 셀렉터에 그대로 끼워도 이스케이프가 낄 자리가 없다.
    const why = await evj(`JSON.stringify((function(){
      var e = document.querySelector('#trList [data-trwhy="${uid}"]');
      return e ? { text: String(e.textContent||''), cls: String(e.className||''), tag: e.tagName } : null;
    })())`);
    okq('C11 사유가 보이는 줄로 그려졌다(.set-hint[data-trwhy])',
      !!why && /set-hint/.test(why.cls), JSON.stringify(why));
    okq('C11 그 줄의 글이 호스트 why 와 글자까지 같다',
      !!why && why.text === want, `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(why && why.text)}`);
    const btn = await trRow(uid);
    okq('C11 [영구 삭제]는 꺼져 있다', !!btn.del && btn.del.disabled === true, JSON.stringify(btn.del));
    okq('C11 꺼진 버튼의 title 도 남아 있다(마우스 아닌 경로)',
      !!btn.del && btn.del.title === want, JSON.stringify(btn.del && btn.del.title));

    //  정리 — FK 순서: 과제 → 부속 2표 → 사람.
    sql(`DELETE FROM cal_category WHERE user_id=${uid};\n` +
      `DELETE FROM cal_project_watch WHERE user_id=${uid};\n` +
      `DELETE FROM cal_user_rev WHERE user_id=${uid};\n` +
      `DELETE FROM app_user WHERE user_id=${uid}`,
      { readOnly: false, idempotent: true, what: 'C11 정리' });
    okq('C11 정리 완료(0행)', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${uid}`, 'C11 정리 확인') === 0);
  });

  /* ── C12 쓰기 중 잠금 ─────────────────────────────────────────────── */
  //  ★ 예전에는 가드가 두 번째 클릭을 조용히 버리고 첫 요청도 아무 표시가 없어서, 관리자에게는
  //    [영구 삭제]가 먹지 않는 것처럼 보였다. 지금은 trSetSaving 이 행 버튼 전부 + 모달 busy 를 함께 건다.
  const P6 = NM.proj(6);
  await runCase('C12', `쓰기 중 잠금(${P6}) — 행 버튼 전부 꺼지고 모달이 busy 다`, async () => {
    const uid = await makeProject(P6, REAL);
    const hide = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C12 숨김 성공', hide.ok, hide.msg)) return;
    await openTrash({ tab: 'project' });

    const b = await pstate();
    const c = await uiTrashClick('restore', uid);
    if (!okq('C12 [복구] 클릭', c === 'clicked', c)) return;
    if (!okq('C12 confirmBox 가 열렸다', !!(await waitPage((s) => s.cfOpen === true, { timeout: 8000 })))) return;

    //  ★★ [확인]을 누른 **그 순간**을 본다. confirmBox 의 해소는 MutationObserver(마이크로태스크)라
    //    같은 평가식 안에서 한 틱만 양보하면 trSend 는 이미 돌아 있고, 호스트 회신은 WebView2 IPC 왕복이라
    //    아직 올 수 없다. 그래서 '보내는 중' 이라는 상태가 실재하는지를 이 한 번에 붙잡을 수 있다.
    const lock = await evj(`(async function(){
      var ok = document.getElementById('cfOk'); if(!ok) return JSON.stringify({ err: 'cfOk 없음' });
      ok.click();
      var t0 = Date.now();
      while (Date.now() - t0 < 500){
        await new Promise(function(r){ setTimeout(r, 0); });
        var ov = document.getElementById('trashModal');
        if (ov && ov.dataset.busy === '1'){
          var bs = document.querySelectorAll('#trList [data-top]'), on = 0;
          for (var i=0;i<bs.length;i++) if(!bs[i].disabled) on++;
          return JSON.stringify({ busy: String(ov.dataset.busy), n: bs.length, enabled: on });
        }
      }
      return JSON.stringify({ err: '500ms 안에 busy 가 켜지지 않았다' });
    })()`);
    okq('C12 보내는 동안 #trashModal 이 busy 다(닫기 차단)', lock.busy === '1', JSON.stringify(lock));
    okq('C12 보내는 동안 #trList 의 행 버튼이 하나도 켜져 있지 않다',
      lock.n > 0 && lock.enabled === 0, JSON.stringify(lock));

    const done = await waitPage((s) => s.t > b.t, { timeout: 20000 });
    if (!okq('C12 복구 회신 도착', !!done)) return;
    const rep = await evj(`JSON.stringify(__tr.t[__tr.t.length-1])`);
    if (!okq('C12 복구 성공', rep.ok === true, rep.msg)) return;
    await waitPage((s) => s.ta > b.ta, { timeout: 12000 });

    const after = await evj(`JSON.stringify((function(){
      var ov = document.getElementById('trashModal');
      var bs = document.querySelectorAll('#trList [data-top]'), on = 0;
      for (var i=0;i<bs.length;i++) if(!bs[i].disabled) on++;
      return { busy: String((ov && ov.dataset.busy) || ''), n: bs.length, enabled: on };
    })())`);
    okq('C12 회신 뒤 잠금이 풀린다(busy 없음)', after.busy === '', JSON.stringify(after));
    //  ★ 남은 행이 있으면 켜져 있어야 한다. 복구가 성공하면 그 행은 목록에서 빠지므로 0행일 수도 있다 —
    //    0행을 '전부 꺼짐'으로 읽으면 통과가 거짓말이 된다(그래서 수를 함께 본다).
    okq('C12 회신 뒤 행 버튼이 다시 켜진다(남은 행이 있으면)',
      after.n === 0 || after.enabled > 0, JSON.stringify(after));
    okq('C12 DB is_active=1', projActive(uid) === 1, `is_active=${projActive(uid)}`);

    //  정리
    const h2 = await hsend({ cmd: 'setProjectActive', uid, active: false }, 'p', { expectPush: 'pa' });
    if (!okq('C12 정리: 숨김', h2.ok, h2.msg)) return;
    const del = await hsend({ cmd: 'trashDelete', kind: 'project', key: uid, confirm: P6 }, 't', { expectPush: 'ta' });
    okq('C12 정리: 삭제', del.ok === true, del.msg);
    okq('C12 정리 완료(0행)', projRows(uid) === 0);
  });

  /* ── C13 구분 2(선진행), 상태 2(종료)도 다른 코드와 같다(PROJECT-ADMIN-UX §1.4, 2026-10-26) ── */
  //  옛 보호(숨김, 영구 삭제 거부)와 그 번호에 묶인 규칙(선진행이면 날짜와 상태를 비움, '진행중만')을 지웠다. 이 케이스는
  //  ① 시험 과제 하나(zzP)가 두 행을 붙든 채 ② 숨김 → 휴지통에 보임 → 영구 삭제는 다른 코드처럼 '쓰는 과제' 문장으로 거부
  //  → 휴지통 복구 → 순번을 SQL 로 원래대로, ③ 개명해도 과제의 날짜와 상태는 그대로이고 거르기는 체크박스 열쇠(번호)로만 한다를 본다.
  //  ★ 시드 행(선진행, 종료)을 지우는 요청은 보내지 않는다. 영구 삭제는 '쓰는 과제 있음'(③ 관문)을 보려고 보내되, 시험 과제가
  //    붙들고 있고 확인 이름도 일부러 틀리게 보낸다(쓰는 과제 관문이 깨져도 이름 대조가, 그것도 깨지면 FK RESTRICT 가 막는다).
  //  ★ 숨김과 개명은 반드시 되돌린다(finally, 강제 종료 아닌 종료는 sweepZz 의 restoreHiddenSeed 와 restoreRenamedCodes 가 받친다).
  const P7 = NM.proj(7);
  await runCase('C13', '구분 2, 상태 2: 숨김, 휴지통, 복구가 다른 코드와 같고, 개명해도 날짜와 상태는 그대로다', async () => {
    const orig = {
      section: s1(`SELECT name FROM section_code WHERE section_id=2`, 'C13 구분 2 이름'),
      status: s1(`SELECT name FROM status_code WHERE status_id=2`, 'C13 상태 2 이름'),
    };
    if (!orig.section || !orig.status) { skip('C13', `시드 행이 없다(구분 2=${orig.section}, 상태 2=${orig.status}), v13 시드가 아니다`); return; }
    const T = {
      section: { table: 'section_code', idCol: 'section_id', label: '구분', trKey: 'sections' },
      status: { table: 'status_code', idCol: 'status_id', label: '상태', trKey: 'statuses' },
    };
    const rowOf = (k) => J(sql(`SELECT name, CAST(is_active AS CHAR), CAST(sort_order AS CHAR) FROM ${T[k].table} WHERE ${T[k].idCol}=2`,
      { what: `C13 ${T[k].label} 2 행` })[0] || null);
    const row0 = { section: rowOf('section'), status: rowOf('status') };
    const act0 = {
      section: s1(`SELECT CAST(is_active AS CHAR) FROM section_code WHERE section_id=2`, 'C13 구분 2 활성'),
      status: s1(`SELECT CAST(is_active AS CHAR) FROM status_code WHERE status_id=2`, 'C13 상태 2 활성'),
    };
    if (act0.section !== '1' || act0.status !== '1') { skip('C13', `시드 행이 숨겨져 있다(구분 2=${act0.section}, 상태 2=${act0.status}), 숨김 왕복을 볼 수 없다`); return; }
    const sort0 = {
      section: n1(`SELECT sort_order FROM section_code WHERE section_id=2`, 'C13 구분 2 순번'),
      status: n1(`SELECT sort_order FROM status_code WHERE status_id=2`, 'C13 상태 2 순번'),
    };

    const nm = { section: orig.section + RENAME_MARK + OPT.seed, status: orig.status + RENAME_MARK + OPT.seed };
    let u7 = '';
    try {
      //  ① 시험 과제: 구분 2, 상태 2, 날짜를 실어 보낸다. 옛 선진행 규칙이 없으니 날짜와 상태가 그대로 앉아야 한다.
      u7 = await makeProject(P7, { sectionId: 2, customerId: REAL.customerId, statusId: 2 });
      const r7 = sql(`SELECT IFNULL(DATE_FORMAT(start_date,'%Y-%m-%d'),''), IFNULL(DATE_FORMAT(end_date,'%Y-%m-%d'),''), ` +
        `CAST(IFNULL(status_id,0) AS CHAR), CAST(section_id AS CHAR) FROM project WHERE uid=${esc(u7)}`, { what: 'C13 시험 과제' })[0] || [];
      okq('C13 구분 2 과제도 날짜와 상태가 보낸 그대로다(선진행 규칙 없음)', J(r7) === J(['2026-01-01', '2026-12-31', '2', '2']), J(r7));

      //  ② 숨김 → 휴지통 → 영구 삭제 거부(쓰는 과제) → 복구 → 순번 원래대로. 활성 행의 영구 삭제, 복구 문장도 다른 코드와 같다.
      for (const kind of ['section', 'status']) {
        const { table, idCol, label, trKey } = T[kind];
        const a = await hsend({ cmd: 'trashDelete', kind, key: '2', confirm: orig[kind] + '~X' }, 't');
        okq(`C13 ${label} 2 활성 행의 영구 삭제는 '숨긴 항목만' 문장으로 거부된다(옛 보호 문장 아님)`, a.ok === false && a.msg === MSG.active, J(a));
        const rs0 = await hsend({ cmd: 'trashRestore', kind, key: '2' }, 't');
        okq(`C13 ${label} 2 활성 행의 복구는 '이미 복구됨'`, rs0.ok === false && rs0.msg === MSG.already, J(rs0));

        C13_HIDDEN.push({ table, idCol, sort: sort0[kind] });   // 숨기기 전에 기억한다(숨긴 직후 죽어도 종료 정리가 되살리게)
        try {
          const h = await hreq('codeSetActive', { kind, id: 2, active: false });
          okq(`C13 ${label} 2 숨김이 된다`, !!h && h.ok === true, J(h));
          okq(`C13 ${label} 2 숨김 회신에 옛 보호 문장이 없다`, !OLD_PROTECT_RE.test(String((h && h.msg) || '')), J(h && h.msg));
          const hid = sql(`SELECT CAST(is_active AS CHAR), CAST(sort_order AS CHAR) FROM ${table} WHERE ${idCol}=2`, { what: `C13 ${label} 2 숨김 확인` })[0] || [];
          okq(`C13 ${label} 2 가 DB 에서 숨겨졌고 순번은 그대로다`, hid[0] === '0' && Number(hid[1]) === sort0[kind], J(hid));

          const refs = n1(`SELECT COUNT(*) FROM project WHERE ${idCol}=2`, `C13 ${label} 2 를 쓰는 과제 수`);
          const g = (await trashGet()).data;
          const tr = trFind(g, trKey, '2');
          if (okq(`C13 휴지통 ${label} 탭에 2번이 보인다`, !!tr)) {
            okq(`C13 ${label} 2 휴지통 줄 = refs ${refs}, deletable:false, why 가 '쓰는 과제' 문장`,
              Number(tr.refs) === refs && tr.deletable === false && tr.why === MSG.inUse(refs), J(tr));
          }
          if (refs > 0) {
            const d = await hsend({ cmd: 'trashDelete', kind, key: '2', confirm: orig[kind] + '~X' }, 't');
            okq(`C13 ${label} 2 영구 삭제는 다른 코드처럼 '쓰는 과제 ${refs}건' 문장으로 거부된다`, d.ok === false && d.msg === MSG.inUse(refs), J(d));
          } else note(`C13 ${label} 2 를 쓰는 과제가 0건이다(시험 과제가 사라졌다?), 영구 삭제 요청은 보내지 않는다`);
          okq(`C13 ${label} 2 행이 남아 있다`, n1(`SELECT COUNT(*) FROM ${table} WHERE ${idCol}=2`, `C13 ${label} 2 잔존`) === 1);

          const rs = await hsend({ cmd: 'trashRestore', kind, key: '2' }, 't', { expectPush: 'ta' });
          okq(`C13 ${label} 2 휴지통 복구가 된다`, rs.ok === true, J(rs));
        } finally {
          //  앱의 복구는 순번을 맨 뒤(MAX+10)로 준다. 시드 순서를 지키려고 숨기기 전 순번으로 되돌린다(활성도 함께, 복구가 실패했어도).
          restoreHiddenSeed('C13');
        }
        okq(`C13 ${label} 2 행이 시작과 같다(이름, 활성, 순번)`, rowOf(kind) === row0[kind], `${row0[kind]} → ${rowOf(kind)}`);
      }

      //  ③ 개명: 한 행 UPDATE. 과제 행은 바뀌지 않는다. 지운 규칙은 이름을 바꿔도 돌아오지 않고, 남은 색만 번호를 따른다.
      const refs0 = n1(`SELECT COUNT(*) FROM project WHERE section_id=2 OR status_id=2`, 'C13 2번을 쓰는 과제 수');
      for (const kind of ['section', 'status']) {
        const r = await hreq('codeRename', { kind, id: 2, newName: nm[kind] });
        okq(`C13 ${T[kind].label} 2 개명은 된다`, !!r && r.ok === true, J(r));
        okq(`C13 ${T[kind].label} 2 이름이 바뀌었다(번호 그대로)`,
          s1(`SELECT name FROM ${T[kind].table} WHERE ${T[kind].idCol}=2`, 'C13 개명 확인') === nm[kind]);
      }
      okq('C13 개명해도 과제 행의 번호 참조는 그대로다(CASCADE 없음)',
        n1(`SELECT COUNT(*) FROM project WHERE section_id=2 OR status_id=2`, 'C13 2번을 쓰는 과제 수(후)') === refs0);
      try { await ev(`(hpost({ cmd: 'loadCodes' }), hpost({ cmd: 'loadProjects' }), 1)`); } catch (_) { }

      //  카탈로그: 이름은 표시용으로 따라오고, 거르기는 체크박스 열쇠(번호 문자열)로만 한다. 옛 activeOnly 는 아무 일도 하지 않는다.
      let has = false, f = null;
      for (let i = 0; i < 40; i++) {
        has = await catalogHas(u7);
        if (has) {
          f = await evj(`JSON.stringify((function(){
            var c = dbCatalog.find(function(x){ return x && x.id === 'db-' + ${J(u7)}; }); if(!c) return null;
            var base = { q:'', qRaw:'', customerId:'', customer:'', sectionId:'', section:'', stOff: new Set(), stOffNames: [] };
            var opt = (typeof offStOptions === 'function') ? offStOptions().find(function(o){ return o.k === '2'; }) : null;
            return { statusId: c.statusId, status: c.status, sectionId: c.sectionId, section: c.section, kind: offStatusKind(c.statusId),
                     none: offMatches(c, base),
                     legacy: offMatches(c, Object.assign({}, base, { activeOnly: true })),
                     offMe: offMatches(c, Object.assign({}, base, { stOff: new Set(['2']) })),
                     offOther: offMatches(c, Object.assign({}, base, { stOff: new Set(['1']) })),
                     label: opt ? opt.t : null };
          })())`);
          if (f && f.status === nm.status && f.section === nm.section && f.label === nm.status) break;   // 개명 뒤 다시 받은 카탈로그와 코드표를 기다린다
        }
        await sleep(150);
      }
      if (okq('C13 카탈로그에 시험 과제가 실렸다', has)) {
        okq('C13 카탈로그 행 = sectionId 2, statusId 2, 이름은 바뀐 이름(표시용)',
          !!f && f.statusId === 2 && f.sectionId === 2 && f.status === nm.status && f.section === nm.section, J(f));
        okq('C13 상태 2 거르기: 아무것도 안 끄면 보이고, 옛 activeOnly 로 빠지지 않고, 열쇠 2 를 끄면 빠지고, 열쇠 1 을 꺼도 보인다',
          !!f && f.none === true && f.legacy === true && f.offMe === false && f.offOther === true, J(f));
        okq('C13 상태 2 색 종류는 end, 체크박스 글자는 바뀐 이름', !!f && f.kind === 'end' && f.label === nm.status, J(f));
      }
    } finally {
      //  시험 과제 정리(숨김 → 이름 대조 삭제) → 숨김 되살리기 → 이름 되돌리기(앱 경로 → 안 되면 번호 고정 UPDATE).
      if (u7) {
        try {
          const h = await hsend({ cmd: 'setProjectActive', uid: u7, active: false }, 'p', { expectPush: 'pa' });
          const d = h.ok ? await hsend({ cmd: 'trashDelete', kind: 'project', key: u7, confirm: P7 }, 't', { expectPush: 'ta' }) : h;
          okq(`C13 정리: ${P7} 삭제(0행)`, d.ok === true && projRows(u7) === 0, J(d));
        } catch (e) { ok(`C13 정리: ${P7}`, false, e.message); }
      }
      try { restoreHiddenSeed('C13'); } catch (e) { note('C13 숨김 되살리기 예외: ' + e.message); }
      for (const kind of ['section', 'status']) {
        try {
          const cur = s1(`SELECT name FROM ${T[kind].table} WHERE ${T[kind].idCol}=2`, 'C13 이름 확인');
          if (cur !== orig[kind]) {
            const r = await hreq('codeRename', { kind, id: 2, newName: orig[kind] });
            if (!(r && r.ok)) note(`C13 ${T[kind].label} 2 이름 되돌리기 회신 실패(${J(r)}), 번호 고정 UPDATE 로 되돌린다`);
          }
        } catch (e) { note(`C13 ${T[kind].label} 2 이름 되돌리기 예외: ${e.message}`); }
      }
      try { restoreRenamedCodes('C13'); } catch (e) { note('C13 표식 복원 예외: ' + e.message); }
      okq('C13 정리: 구분 2, 상태 2 행이 시작과 같다(이름, 활성, 순번)',
        rowOf('section') === row0.section && rowOf('status') === row0.status,
        J({ section: rowOf('section'), status: rowOf('status') }));
      //  화면의 드롭다운과 과제 표기를 되돌린 이름으로 다시 받는다(화면 경로 codeSend 가 성공 뒤 하는 일과 같다).
      try { await ev(`(hpost({ cmd: 'loadCodes' }), hpost({ cmd: 'loadProjects' }), 1)`); } catch (_) { }
    }
  });

  /* ── C08 비관리자 ─────────────────────────────────────────────────── */
  //  ★★ 이 케이스만 **로그인 계정의 권한을 실제로 내린다.** 복원 실패는 사람이 DB 로 가야 푸는 상태를
  //    남기므로, finally 에서 반드시 되돌리고 **읽어서 확인**한다(cleanupAll 이 한 겹 더 받친다).
  const U3 = NM.user(3);
  await runCase('C08', '비관리자 — 진입 버튼 부재 · admin:false · 삭제 거부', async () => {
    //  내려가는 동안 '활성 관리자 0' 이 되면 앱에서 되돌릴 길이 사라진다 — 대역 관리자를 먼저 세운다.
    let standIn = 0;
    try { standIn = await makeUser(U3, { titleId: REAL.titleId, role: 'admin' }); }
    catch (e) { skip('C08', `대역 관리자를 만들지 못했다(${e.message}) — 로그인 계정을 내릴 수 없다`); return; }
    const admins = n1(`SELECT COUNT(*) FROM app_user WHERE edit_role='admin' AND is_active=1`, 'C08 활성 admin 수');
    if (admins < 2) { skip('C08', `활성 admin 이 ${admins}명뿐이다 — 내리면 관리자가 0이 된다`); return; }

    let restored = false;
    try {
      sql(`UPDATE app_user SET edit_role='editor' WHERE login_id=${esc(ME)}`,
        { readOnly: false, idempotent: true, what: 'C08 권한 강등' });
      rebase('C08 이 로그인 계정을 editor 로 내렸다 — 시험이 일부러 낸 변경이라 눈감는 대신 기준을 옮긴다');

      //  ① 진입 문이 **DOM 에서 사라진다**(숨김이 아니라 부재 · §5.0).
      //    ★ 퇴사자 쪽 문(#uaTrash)은 「구성원 편집」 안에 있으므로 그 화면을 열어야 볼 수 있다.
      //      '아직 안 생겼을 뿐'과 '나지 않는다'를 가르려고 **기다려 본다** — 기다려도 안 나면 부재다.
      await ev(`(typeof closeModal==='function' && closeModal('#trashModal'), 1)`);
      await ev(`(typeof closeModal==='function' && closeModal('#userAdminModal'), 1)`);
      await ev(`openUserAdmin()`);
      await waitPage((x) => x.uaOpen === true, { timeout: 15000 });
      const stillThere = await waitPage((x) => x.uaTrash === true, { timeout: 6000 });
      okq('C08 「휴지통」(#uaTrash) 문이 비관리자 DOM 에 없다', !stillThere,
        '#uaTrash 가 남아 있다 — 권한이 내려갔는데 문이 그대로다');
      await ev(`(typeof closeModal==='function' && closeModal('#userAdminModal'), 1)`);
      //  ★ 「구성원 편집」 진입 버튼은 권한과 무관하게 그대로 서 있다(2026-09-18 사용자 결정 · 공개 문) —
      //    이 시험이 볼 것은 휴지통 쪽 문과 호스트의 거부다. 문의 유무는 USER-ADMIN 계약⑦-c 가 진다.
      //  ★ 단계 B 셋째 걸음: loadUserPerm 은 메인 창 몫이다(관리 창에서 부르면 예외로 C08 이 중간에 끝났다).
      await mainLoadUserPerm();

      //  ② 버튼이 없다고 경로가 없는 것은 아니다 — 함수를 직접 불러 본다.
      const g = (await trashGet()).data;
      okq('C08 trashGet 은 여전히 found:true 로 답한다(권한 없음은 고장이 아니다)', !!(g && g.found === true), JSON.stringify(g));
      okq('C08 admin:false', !!(g && g.admin === false), JSON.stringify(g && g.admin));
      const lists = ['projects', 'users', 'customers', 'sections', 'statuses'].filter((k) => g && k in g);
      okq('C08 목록을 하나도 싣지 않는다', lists.length === 0, '실린 목록: ' + lists.join(', '));
      //  ★ 이 경로는 **권한 부족**(RoleOnly)이라 msg 를 싣지 않는 것이 계약이다(§11-17).
      okq('C08 권한 부족에는 사유 문장을 싣지 않는다(화면이 자기 문장을 갖고 있다)',
        !(g && typeof g.msg === 'string' && g.msg.length > 0), JSON.stringify(g && g.msg));
      //  ★★ 미판정 하나를 적어 둔다(감추지 않는다): **비활성·미등록 계정**의 trashGet 은
      //    admin:false 와 함께 msg 를 싣는다(§11-17 의 나머지 절반). 그런데 그걸 실동작으로 보려면
      //    로그인 계정을 잠시 is_active=0 으로 내려야 하고, 그 순간 위젯은 자기 세션을 잃어
      //    되돌리는 일이 DB 의 몫이 된다(사람이 SQL 로 가야 푸는 상태 — 이 루프의 금기).
      //    그래서 여기서는 editor 경로(권한 부족)만 판정하고, 나머지 절반은 정적 계약으로 남긴다.
      note('C08 미판정: 비활성·미등록 계정의 trashGet(admin:false + msg 실림 · §11-17)은 이 루프가 보지 않는다 — ' +
        '실 로그인 계정을 비활성으로 내리는 순간 위젯이 세션을 잃고 복구가 DB 몫이 되기 때문이다.');

      //  ③ 화면도 컨트롤이 아니라 안내 한 줄이다.
      const s = await openTrash();
      okq('C08 휴지통은 열리되 __trAdmin=false', s.trAdmin === false, String(s.trAdmin));
      okq('C08 탭도 행도 만들어지지 않는다(부재 계약)', s.tabs === 0 && s.lines === 0, `tabs=${s.tabs} lines=${s.lines}`);

      //  ④ 관문 — 화면을 통째로 우회한 삭제도 거부된다.
      const rep = await hsend({ cmd: 'trashDelete', kind: 'user', key: String(standIn), confirm: U3 }, 't');
      okq('C08 삭제 거부', rep.ok === false, `ok=${rep.ok}`);
      okq('C08 거부 문구가 관문 문장(USER-LOGIN §3.3)', /관리자/.test(String(rep.msg)), JSON.stringify(rep.msg));
      okq('C08 대상 행은 그대로', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${standIn}`, 'C08 대역 잔존') === 1);
    } finally {
      //  ★ 어떤 경로로 빠져나가든 되돌린다. 그리고 되돌렸다고 **믿지 않고 읽는다**.
      try { restored = restoreMe(ME); } catch (e) { restored = false; note('C08 복원 중 예외: ' + e.message); }
      if (!restored) {
        console.error(`\n★★ [치명] ${ME} 의 관리자 권한을 되돌리지 못했다. 지금 바로 수동 복원하세요:`);
        console.error(`    UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id='${ME}';\n`);
        ok('C08 로그인 계정 admin 복원', false, '복원 실패 — 위 SQL 로 수동 복원 필요');
        summary();
        process.exit(1);
      }
      okq('C08 로그인 계정 admin 복원 확인(DB 재조회)', true);
      rebase('C08 복원 — 기준을 시작 상태로 되돌린다');
      //  화면도 관리자 상태로 되돌려 둔다(다음 사람이 위젯을 그대로 쓸 수 있게).
      try {
        await ev(`(typeof closeModal==='function' && closeModal('#trashModal'), 1)`);
        //  ★ 단계 B 셋째 걸음: 권한 다시 읽기는 메인 창에서(관리 창에서는 예외로 아래 문 확인까지 건너뛰었다).
        await mainLoadUserPerm();
        await mainWaitTrue(`!document.getElementById('usUserAdmin')`, { timeout: 15000 });
        //  퇴사자 쪽 문도 다시 서 있어야 한다 — 그래야 아래 대역 관리자 정리가 관리자 경로로 돈다.
        await ev(`openUserAdmin()`);
        await waitPage((x) => x.uaTrash === true, { timeout: 15000 });
        await ev(`(typeof closeModal==='function' && closeModal('#userAdminModal'), 1)`);
      } catch (_) { }
      //  대역 관리자 치우기 — 관리자로 돌아온 지금이라야 휴지통이 연다(퇴사 → 이름 대조 삭제).
      try {
        if (standIn) {
          const off = await hsend({ cmd: 'setUserActive', userId: standIn, active: false, includeInactive: false }, 'u');
          okq('C08 대역 관리자 퇴사', off.ok === true, off.msg);
          const del = await hsend({ cmd: 'trashDelete', kind: 'user', key: String(standIn), confirm: U3 }, 't', { expectPush: 'ta' });
          okq('C08 대역 관리자 삭제(기록 0)', del.ok === true, del.msg);
          okq('C08 대역 관리자 0행', n1(`SELECT COUNT(*) FROM app_user WHERE user_id=${standIn}`, 'C08 정리 확인') === 0);
        }
      } catch (e) { ok('C08 대역 관리자 정리', false, e.message); }
    }
  });

  /* ── 종료 정리 + 전량 대조 ──────────────────────────────────────── */
  log('── 정리 ──');
  try { await ev(`(typeof closeModal==='function' && (closeModal('#confirmTypedModal'), closeModal('#confirmModal'), closeModal('#trashModal')), 1)`); } catch (_) { }

  //  휴지통이 시작과 같은 모습인지 **정리 전에** 본다 — sweep 이 지우고 나면 무엇을 남겼는지 알 수 없다.
  try {
    const g = (await trashGet()).data;
    if (g && g.admin === true) {
      const zz = ['projects', 'users', 'customers', 'sections', 'statuses']
        .flatMap((k) => (g[k] || []).map((r) => String((r && r.name) || '')))
        .filter((n) => /^zz/.test(n));
      okq('정리 전: 휴지통에 zz 항목이 하나도 남지 않았다', zz.length === 0, zz.join(', '));
    }
  } catch (e) { note('종료 휴지통 확인 생략: ' + e.message); }

  cleanupAll('정상 종료');

  const end = dbSnap(ME, '종료 스냅샷');
  const left = zzLeft();
  okq('정리: zz 잔재 0', left === 0, `${left}건 남음`);
  okq(`정리: 다섯 표 실행 수가 시작과 같다(${countsKey(BASE.counts)})`,
    countsKey(end.counts) === countsKey(BASE.counts), `실제 ${countsKey(end.counts)}`);
  okq('정리: 실행 내용 해시가 시작과 같다', end.hash === BASE.hash,
    `${String(BASE.hash).slice(0, 12)} → ${String(end.hash).slice(0, 12)} — zz 아닌 행이 바뀐 채로 끝났다`);
  okq(`정리: ${ME} admin/활성 복원`, end.meRole === 'admin' && end.meActive === true, `${end.meRole}/${end.meActive}`);
  okq(`정리: schema_version ${BASE.schemaVersion} 불변`, end.schemaVersion === BASE.schemaVersion, `실제 ${end.schemaVersion}`);

  try { await closeAdminWindow(OPT.port, (e) => cdp.ev(e)); } catch (_) { }   // 관리 창을 닫는다(허브 닫기 = 창 닫기)
  cdp.close();
  try { mainCdp.close(); } catch (_) { }
}

/* ────────────────────────────── 8. 요약 ────────────────────────────── */

function summary() {
  const secs = (Date.now() - T0) / 1000;
  const line = '─'.repeat(74);
  console.log('\n' + line);
  console.log(`휴지통 루프 시험 요약 — 시드 ${OPT.seed} · 소요 ${secs.toFixed(1)}s` +
    (truncSeen ? ` · mysql 출력 소실 ${truncSeen}회(재시도로 회복)` : ''));
  console.log(line);
  if (FAILED.length) {
    console.log(`실패 ${FAILED.length}건:`);
    for (const f of FAILED.slice(0, 30)) console.log('  ✗ ' + f);
    if (FAILED.length > 30) console.log(`  … 외 ${FAILED.length - 30}건`);
  }
  if (SKIPPED.length) {
    console.log(`건너뜀 ${SKIPPED.length}건(판정 없음):`);
    for (const s of SKIPPED) console.log('  ↷ ' + s);
  }
  if (secs > OPT.budget) console.log(`★ 예산 ${OPT.budget}s 를 넘겼다(${secs.toFixed(1)}s) — 케이스별 시간을 보고 어디가 느린지 확인할 것`);
  console.log(`재현: node tests/loop-trash.mjs --seed=${OPT.seed} --port=${OPT.port}`);
  console.log(`\n통과 ${pass} · 실패 ${fail}`);
  console.log(line);
}

try {
  await main();
  summary();
  process.exit(fail > 0 ? 1 : (SKIPPED.length ? 2 : 0));
} catch (e) {
  console.error('\n[중단] ' + (e && e.message ? e.message : e));
  if (OPT.verbose && e && e.stack) console.error(e.stack);
  cleanupAll('중단');
  summary();
  process.exit(fail > 0 ? 1 : 2);
}
