#!/usr/bin/env node
/* =====================================================================================
 * tests/loop-user-admin.mjs — 직원 관리(USER-ADMIN) 실동작 루프 시험
 *
 * ★ 이 파일은 `node tests/run-tests.mjs` 의 기본 스위트에 **포함되지 않는다**.
 *   러너는 `readdirSync(tests).filter(f => f.endsWith('.test.mjs'))` 로만 수집하므로
 *   확장자를 `.mjs`(≠ `.test.mjs`)로 둔 것만으로 자동수집에서 빠진다(러너 수정 없음).
 *   실 DB 와 실 위젯이 필요한 시험은 상시 게이트에 넣지 않는다 — 없는 실패를 만들지 않기 위해서다.
 *
 * 무엇을 하나:
 *   이미 떠 있는 위젯(TC_DEBUG_PORT=9222)에 CDP 로 붙어, **실제 화면의 함수·DOM 을 그대로 써서**
 *   직원 등록 → 수정 → 열람범위 → 권한 → 순서 → 퇴사 → 복구 → 잠금 방지 → 검증 → 비관리자 뷰까지
 *   한 라운드(C01~C21)를 왕복하고, **매 케이스 뒤에 MySQL 을 직접 읽어 불변식 다섯**을 본다.
 *
 *   ★ 2026-09-10(3차) 호스트·화면이 셋 바뀌어 케이스가 다섯 늘었다:
 *     · `SaveUserOrderAsync` 가 §7-1a 를 닫았다 → C15 가 '보고만' 하던 자리에서 **진짜 판정**으로 올라섰다.
 *       ★ 2026-09-11 적대 검토(R3) 로 **닫는 자리가 옮겨졌다**: 비우기는 저장이 아니라 **복구**가 한다
 *         (USER-ADMIN §11-29). 그래서 C15 는 '목록 밖은 그대로다' 를, C07 은 '복구가 NULL 로 비우고
 *         그 사람이 명부 맨 뒤에 선다' 를 판정한다.
 *     · 순서 편집 중 도착한 **무관한 명부 푸시**를 미뤄 둔다(`__uaPendingData` · `uaFlushPending`) → C20.
 *     · ▲▼ 가 스크롤 자리와 포커스를 지킨다(`uaMove`) → C21. 검색칸 잠금은 C18, 닫기 되돌리기는 C19.
 *     · 마지막 관리자 규칙(§4.4-3)이 앱 경로로 어디까지 닿는지 → C17(결론은 그 케이스 머리말에).
 *
 *   ★★ 2026-09-10 사용자 결정으로 화면이 둘로 갈렸다:
 *     · 「구성원 보기」(#membersModal, openMembers) = **순수 보기**. 관리자에게도 편집 컨트롤이 없다.
 *     · 「구성원 편집」(#userAdminModal, openUserAdmin) = 관리자 전용 관리 화면. 조작은 전부 여기다.
 *     그래서 편집 케이스는 전부 openUserAdmin() 경로로 돌고(C16 이 보기 화면을 따로 본다),
 *     C13 은 「진입 버튼은 그대로(2026-09-18 공개 문) + 모달은 열리되 컨트롤 0 + 관문 거부」 셋을 함께 본다.
 *
 *   ★ 2026-09-10(2차) 버튼 자리가 옮겨졌다: 행에는 [편집]뿐이고 퇴사·복구는 **편집 폼 하단 왼쪽**
 *     버튼(#userEdActive)이며, 「＋ 직원 등록」은 상단 막대가 아니라 하단(#uaFoot)의 주 버튼이다.
 *     C06·C07 은 쓰기 자체를 여전히 setUserActive 로 보내되(호스트 계약), 그 **앞에서** 폼을 열어
 *     버튼이 어떤 모습(퇴사 처리/복구 · danger 유무 · 대상 uid)으로 서는지를 함께 본다.
 *
 * 불변식(케이스마다):
 *   I1 활성 admin ≥ 1                       — 0 이 되는 순간 "앱에서만 관리한다"가 깨진다(DB 로 가야 푼다)
 *   I2 활성 사용자 중 sort_order NULL 은 **아직 순서 저장을 안 거친 계정**뿐 — 새로 등록한 zzU,
 *      그리고 **막 복구된 계정**(복구가 서열을 비운다 · §11-29). 둘 다 다음 순서 저장이 숫자를 준다.
 *   I3 app_user 총원 = 시작 총원 + 이번 라운드 zzU 수
 *   I4 zzU 외 행은 **기대값과 글자까지 같다**(login_id·name·title_id·org_id·view_scope·edit_role·is_active·sort_order)
 *      ★ '기대값' 은 시작 스냅샷에서 출발해, **정당한 변경을 낸 케이스가 스스로 갱신**한다
 *        (순서 저장은 전원을 다시 쓰고, C13 은 로그인 계정을 잠깐 editor 로 내린다).
 *        플래그로 검사를 끄지 않는 이유: 끄면 그 구간의 **다른** 변화도 함께 눈이 먼다.
 *   I5 schema_version 불변
 *   그리고 종료 뒤 **원본 스냅샷과 전량 대조**(sort_order 포함) — 이 시험은 데이터를 남기지 않는다.
 *
 * 전제(이 스크립트가 하지 않는 것):
 *   · 위젯을 띄우거나 닫지 않는다. 9222 에 이미 붙어 있어야 한다.
 *   · 로그인을 대신하지 않는다. **admin 계정으로 로그인된** 위젯이어야 한다(아니면 판정 없음 = exit 2).
 *   · 앱 코드를 고치지 않는다. 가로채기는 호스트 왕복(hostRequest)을 **감싸는** 것뿐이고
 *     원본을 반드시 그대로 호출한다 — 화면은 시험이 없을 때와 똑같이 움직인다.
 *
 * 실행:
 *   $env:TC_TEST_DB_ADMIN_PW='...'   (bash: export TC_TEST_DB_ADMIN_PW=...)
 *   node tests/loop-user-admin.mjs [--seed=N] [--port=9222] [--budget=60] [-v]
 *
 * 종료코드: 0 = 전부 통과 · 1 = 위반 있음 · 2 = 판정 없음(전제 미충족)
 *
 * ★ 2026-12-15 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.8)에서 코드만 읽고 고쳤다. 실위젯으로 돌려 보지 못했다.
 *   관리 창은 web/admin.html?win=admin(core + admin 만), 메인 창 문서에는 관리 이름이 없다. 고친 곳:
 *   PSTATE 를 두 창에서 평가할 수 있게 typeof 로 감쌌다(관리 창에 __mbBusy, __mbMembers 가 없고 메인 창에 __ua* 가 없다).
 *   사용자 정보(loadUserPerm, #usUserAdmin, #usMembers, #usMemberBtns, #usTrash)는 메인 창에서 본다(관리 창에서는 요소가 원래 없어 늘 참이었다).
 * ===================================================================================== */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isAdminWinUrl, isMainWinUrl, openAdminWindow, ADMIN_HUB_OPEN_JS, HIDE_HUB_JS, closeAdminWindow } from './loop-adminwin.mjs';

/* ────────────────────────────── 0. 인자·자격증명 ────────────────────────────── */

const ARG = new Map(process.argv.slice(2).map((a) => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? '1'] : [a, '1'];
}));
const OPT = {
  seed: Number(ARG.get('seed') || Date.now() % 100000),
  port: Number(ARG.get('port') || process.env.TC_DEBUG_PORT || 9222),
  budget: Number(ARG.get('budget') || 60),
  verbose: ARG.has('verbose') || ARG.has('v'),
  mysql: process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe',
  db: process.env.TC_TEST_DB_NAME || 'taskcalendar',
  adminUser: process.env.TC_TEST_DB_ADMIN_USER || 'root',
  adminPw: process.env.TC_TEST_DB_ADMIN_PW || '',   // ← 비밀. 소스에 기본값 없음(이 파일은 커밋된다)
};
if (ARG.has('help') || ARG.has('h')) {
  console.log(`사용법: node tests/loop-user-admin.mjs [옵션]
  --seed=N      무작위 시드(기본: 시각). 같은 시드면 같은 이동 횟수·같은 zzU 이름
  --port=N      CDP 포트(기본 ${OPT.port})
  --budget=N    이 초를 넘기면 경고(기본 60)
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

/* 시드 고정 RNG — 실패 재현은 --seed 만 맞추면 된다 */
let _s = OPT.seed >>> 0;
const rnd = () => ((_s = (_s * 1664525 + 1013904223) >>> 0) / 4294967296);
const rint = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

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
 *    그런데 문장 자체는 실행된다 — 그래서 "그냥 재시도" 하면 쓰기가 두 번 적용된다.
 *    재시도 자격은 **다시 적용해도 결과가 같은 문장인가** 로만 가른다:
 *      readOnly(기본)   — 읽기
 *      idempotent:true  — 범위 고정 DELETE · 절대값 UPDATE 처럼 증분이 아닌 쓰기
 *    이 파일의 쓰기는 셋뿐이고 전부 절대값/범위 고정이라 자격이 있다(sweep · 로그인 계정 복원 · sort_order 복원).
 *    INSERT·증분 UPDATE 는 이 파일에 없다 — 데이터를 만드는 일은 전부 **위젯**이 한다.              */
const EOF = '__TCEOF__';
let truncSeen = 0;
function sql(q, { readOnly = true, idempotent = false, what = 'SQL' } = {}) {
  const tries = (readOnly || idempotent) ? 3 : 1;
  for (let i = 1; i <= tries; i++) {
    const r = spawnSync(OPT.mysql,
      [`-u${OPT.adminUser}`, `-p${OPT.adminPw}`, '--default-character-set=utf8mb4', '-N', '-B',
       '--connect-timeout=5', '-D', OPT.db],
      { input: Buffer.from(q + `;\nSELECT '${EOF}';\n`, 'utf8'), maxBuffer: 64 << 20, windowsHide: true, timeout: 30000 });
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

/* ── 스냅샷 ────────────────────────────────────────────────────────────────
 *  ORDER BY 는 **앱의 「구성원 편집」 조회(flatOrder)와 글자까지 같다**(ProjectDb.LoadMembersJsonAsync · USER-ADMIN §5.3).
 *  2026-09-10 — 편집 화면은 팀과 무관한 전사 서열이라 소속을 첫 키로 두지 않는다(사용자 결정). 이 스냅샷은 #uaList 와 비교한다.
 *  다르면 '화면 순서 = DB 순서' 비교가 JS 콜레이션 차이로 가짜 실패를 낸다.                     */
const SNAP_SQL = `
SELECT 'U', u.user_id, u.login_id, u.name, IFNULL(t.name,''), IFNULL(CAST(u.org_id AS CHAR),''),
       IFNULL(o.name,''), u.view_scope, u.edit_role, CAST(u.is_active AS CHAR),
       IFNULL(CAST(u.sort_order AS CHAR),'~'),    -- '~' = NULL. sort_order 는 숫자라 값과 겹칠 수 없다
       IFNULL(CAST(u.title_id AS CHAR),'')        -- v13: 직급은 번호(title_id), 이름은 title_code 조인
  FROM app_user u LEFT JOIN org_unit o ON o.org_id = u.org_id
                  LEFT JOIN title_code t ON t.title_id = u.title_id
 ORDER BY u.sort_order IS NULL, u.sort_order, u.name;
SELECT 'V', v FROM cal_schema_meta WHERE k='db_structure_version'`;

const isTemp = (lid) => /^zzU/.test(lid || '');

function dbSnap(what = '스냅샷') {
  const rs = sql(SNAP_SQL, { what });
  const users = [];
  let schemaVersion = null;
  for (const c of rs) {
    if (c[0] === 'U') {
      users.push({
        uid: Number(c[1]), loginId: c[2], name: c[3], title: c[4],
        orgId: c[5] === '' ? null : Number(c[5]), org: c[6],
        viewScope: c[7], editRole: c[8], active: c[9] === '1',
        sort: c[10] === '~' ? null : Number(c[10]),
        titleId: c[11] === '' ? null : Number(c[11]),
      });
    } else if (c[0] === 'V') schemaVersion = c[1];
  }
  return { users, schemaVersion, byId: new Map(users.map((u) => [u.uid, u])) };
}
/** I4 가 비교하는 8필드 — 이 목록이 곧 '무엇을 지키는가' 다.
 *  v13: 직급은 번호(titleId)로 지킨다. 이름(title)은 조인 결과라 표시와 메시지용으로만 둔다. */
const identity = (u) => [u.loginId, u.name, u.titleId, u.orgId, u.viewScope, u.editRole, u.active, u.sort];
const idHash = (rows) => createHash('sha256')
  .update(JSON.stringify(rows.slice().sort((a, b) => a.uid - b.uid).map((u) => [u.uid, ...identity(u)])))
  .digest('hex').slice(0, 16);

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

//  ★ 2026-10-22(docs/ADMIN-WINDOW.md). 구성원 편집은 관리 창(?win=admin)에서만 열린다. 이 루프는 메인 창(mainCdp)에서
//    관리 창을 열고(openAdminHub) 그 창(cdp)에 붙어, 허브를 내린 뒤 지금처럼 openUserAdmin() 단독 흐름으로 돈다
//    (관리 창의 allowlist 가 단독으로 연 화면도 보여 준다. tests/loop-adminwin.mjs). 메인 창의 구성원 보기(C16)만 메인 창에서 본다.
let cdp = null;
let mainCdp = null;
const ev = (e) => cdp.ev(e);
const evj = async (e) => JSON.parse(await cdp.ev(e));

/* ── 가로채기 설치 ─────────────────────────────────────────────────────────
 *  ★ 2026-09-14: 직원 쓰기 셋(saveUser·setUserActive·saveUserOrder)이 **왕복**이 되면서 공용 회신함
 *    (window.__userSaved)이 사라졌다. 회신은 이제 hostRequest 의 Promise 로 돌아오므로, 감싸는 자리도
 *    거기로 옮긴다 — 원본을 반드시 호출하고 결과도 그대로 흘려보내므로 화면 동작은 그대로다.
 *  ★ 계수기 둘의 뜻은 그대로다:
 *      replies — 쓰기 회신이 몇 번 왔나(화면 버튼을 눌러 시작한 왕복도 여기 잡힌다).
 *      applies — 갱신 명부가 몇 번 **도착했나**. 이제 길은 하나다 — 어떤 왕복의 회신에 실려서(r.roster)
 *                온다(옛 푸시 __applyMembers 는 2026-09-14 에 사라졌고, 그래서 감쌀 자리도 하나다).
 *                ★ '도착했나'와 '앉았나'는 **다른 물음**이다(2026-09-14 좌석 일원화). 앉히는 일은
 *                  uaSend/trSend 안에서 끝나고, 순서 편집 중에 온 무관한 명부는 도착해도 **미뤄진다**.
 *                  그래서 이 계수기를 '앉았다'로 읽으면 안 된다 — 화면 반영을 기다리는 자리(send)는
 *                  계수기가 아니라 **그 왕복의 Promise** 를 기다린다.
 *  ★ 페이지가 다시 뜨면 가로채기는 사라진다 — 그래서 **매 실행 시작에** 설치한다.
 *  ★ 이미 설치돼 있으면(같은 페이지에서 두 번째 실행) 감싸기를 겹치지 않고 계수기만 비운다.
 *    겹쳐 감으면 회신 하나가 두 번 세어져 C14(재진입 가드)가 조용히 거짓말을 한다.               */
const INSTALL_JS = `(function(){
  if (window.__ua && window.__ua.v === 2){ window.__ua.replies.length = 0; window.__ua.applies = 0; return 'reset'; }
  var oH = window.hostRequest;
  if (typeof oH !== 'function') return 'missing';
  var A = { v:2, replies: [], applies: 0 };
  window.__ua = A;
  var WRITES = { saveUser:1, setUserActive:1, saveUserOrder:1, trashRestore:1, trashDelete:1 };
  window.hostRequest = function(cmd, params, timeoutMs){
    var p = oH.apply(this, arguments);
    if (!WRITES[String(cmd)]) return p;
    return p.then(function(r){
      A.replies.push({ ok: !!(r && r.ok), msg: String((r && r.msg) == null ? '' : r.msg) });
      if (r && r.roster) A.applies++;
      return r;
    });
  };
  return 'installed';
})()`;

/** 페이지 상태 한 덩어리 — 폴링은 전부 이걸로 한다(왕복 수를 줄인다). */
//  ★ 단계 B 셋째 걸음: 이 식은 관리 창(구성원 편집)과 메인 창(C16 구성원 보기, 사용자 정보)에서 함께 평가한다.
//    __ua*(admin.js)는 메인 창에, __mb*(main.js)는 관리 창에 없다. 없는 이름은 typeof 로 '없음' 값이 된다.
//    hasUserInfo 는 사용자 정보 화면(#usEditRole)이 이 문서에 있는가. 없으면 entryBtn 판정은 뜻이 없다(관리 창).
const PSTATE = `JSON.stringify({
  r: (typeof __ua !== 'undefined' && __ua) ? __ua.replies.length : 0, a: (typeof __ua !== 'undefined' && __ua) ? __ua.applies : 0,
  saving: typeof __uaSaving !== 'undefined' && !!__uaSaving, busy: typeof __uaBusy !== 'undefined' && !!__uaBusy,
  admin: typeof __uaAdmin !== 'undefined' && !!__uaAdmin, inact: typeof __uaInactive !== 'undefined' && !!__uaInactive,
  order: typeof __uaOrder !== 'undefined' && !!__uaOrder,
  n: typeof __uaMembers !== 'undefined' ? __uaMembers.length : 0,
  hasUserInfo: !!document.getElementById('usEditRole'),
  uaOpen: (function(){ var e=document.getElementById('userAdminModal'); return !!e && !e.classList.contains('hidden'); })(),
  lines: document.querySelectorAll('#uaList .mba-line').length,
  barBtns: document.querySelectorAll('#uaAdmin button').length,
  //  ★ 2026-10-02(docs/ADMIN-HUB-2.md J5) — 「사용자 정보」의 구성원 줄(#usMemberBtns · #usMembers · #usUserAdmin)은 없어졌다.
  //    entryBtn 은 이제 '그 입구가 **없다**' 를 본다(있으면 J5 회귀) · 편집 화면은 openUserAdmin() 으로 연다(「⚙ 관리」의 구성원 항목과 같은 함수).
  entryBtn: !document.getElementById('usUserAdmin') && !document.getElementById('usMembers'),
  memberRowKids: (function(){ var e=document.getElementById('usMemberBtns'); return e ? e.children.length : 0; })(),
  ueOpen: (function(){ var e=document.getElementById('userEditModal'); return !!e && !e.classList.contains('hidden'); })(),
  mbOpen: (function(){ var e=document.getElementById('membersModal'); return !!e && !e.classList.contains('hidden'); })(),
  mbBusy: typeof __mbBusy !== 'undefined' && !!__mbBusy, mbN: typeof __mbMembers !== 'undefined' ? __mbMembers.length : 0,
  mbLines: document.querySelectorAll('#mbList .mba-line').length,
  mbUops: document.querySelectorAll('#mbList [data-uop]').length,
  mbHasBar: !!document.getElementById('mbAdmin')
})`;
const pstate = () => evj(PSTATE);
/** 명부(호스트가 준 그대로 · 화면 필터 전) — 「구성원 편집」 화면의 상태다 */
const members = () => evj(`JSON.stringify(__uaMembers.map(function(m){return {uid:m.userId,loginId:m.loginId,name:m.name,title:m.title,titleId:m.titleId,org:m.orgUnit,orgId:m.orgId,scope:m.viewScope,role:m.editRole,active:m.isActive,sort:m.sortOrder};}))`);
/** 화면에 실제로 그려진 행 순서(「구성원 편집」의 .mba-line) */
const screenIds = () => evj(`JSON.stringify(Array.prototype.map.call(document.querySelectorAll('#uaList .mba-line'), function(l){ var b=l.querySelector('[data-uid]'); return b?Number(b.getAttribute('data-uid')):0; }))`);
/** 편집 폼 하단 왼쪽 버튼(#userEdActive) — 2026-09-10 퇴사·복구가 행에서 이 자리로 옮겨 왔다.
 *  ★ 행에 off/on 이 하나라도 남았는지 함께 센다: 같은 동작이 두 자리에 있으면 어느 쪽이 참인지 갈린다. */
const edActive = () => evj(`JSON.stringify({
  act: (function(){ var b=document.getElementById('userEdActive');
        return b ? { hidden: !!b.hidden, uop: String(b.dataset.uop||''), uid: String(b.dataset.uid||''),
                     text: String(b.textContent||''), danger: b.classList.contains('danger') } : null; })(),
  rowOff: document.querySelectorAll('#uaList [data-uop="off"],#uaList [data-uop="on"]').length
})`);

async function waitPage(pred, { timeout = 15000, interval = 80, desc = '' } = {}) {
  const t = Date.now();
  for (;;) {
    const s = await pstate();
    if (pred(s)) return s;
    if (Date.now() - t > timeout) return null;
    await sleep(interval);
  }
}
//  ★ 단계 B 셋째 걸음: 사용자 정보(권한 회신 loadUserPerm, main.js 몫)는 메인 창에만 있다. 같은 PSTATE 를 메인 창에서 읽는다.
const mainState = async () => JSON.parse(await mainCdp.ev(PSTATE));
async function mainWaitPage(pred, { timeout = 15000, interval = 80 } = {}) {
  const t = Date.now();
  for (;;) {
    const s = await mainState();
    if (pred(s)) return s;
    if (Date.now() - t > timeout) return null;
    await sleep(interval);
  }
}
const mainLoadUserPerm = () => mainCdp.ev(`(function(){ if(typeof loadUserPerm !== 'function') throw new Error('메인 창에 loadUserPerm 이 없다'); return Promise.resolve(loadUserPerm()).then(function(){ return 1; }); })()`);

/** 호스트 쓰기 1건 — uaSend 로 보내고 **그 왕복이 끝날 때까지** 기다린다.
 *  ★ 2026-09-14(좌석 일원화) — 기다릴 것이 **하나**로 줄었다. cdp.ev 는 awaitPromise 라 이 await 는
 *    uaSend 의 Promise 가 풀릴 때까지 멈춰 있고, uaSend 는 회신의 명부를 **자기 안에서** 처리한다
 *    (uaSeatReply: 앉히거나 · 순서 편집 중이면 미뤄 두거나). 그러니 '명부가 앉기를' 따로 기다릴 것이
 *    없다 — 이 줄을 지나면 화면은 이미 그 회신을 반영한 상태다.
 *    (예전에는 여기서 계수기 a 가 오르기를 기다렸는데, 그 계수기가 세는 것은 '명부가 **도착**했나'라
 *     '앉았나'가 아니다. 그 둘을 같은 것으로 읽던 기다림은 1단계 전환 뒤 아무것도 보증하지 못했다.)
 *  ★ 회신 안의 명부(89명짜리 문자열)는 CDP 로 되가져오지 않는다 — 결과는 계수기(__ua.replies)에서 읽는다. */
async function send(payload) {
  const b = await waitPage((s) => !s.saving && !s.busy, { timeout: 14000, desc: 'idle' });
  if (!b) throw new Error('직전 조작이 끝나지 않았다(__uaSaving/__uaBusy 가 안 내려간다)');
  await ev(`uaSend(${JSON.stringify(payload)}).then(function(){ return 1; })`);
  const s = await pstate();
  //  '못 보냈다(null)' 도 여기로 온다 — 회신이 하나도 안 쌓였으면 그것이다(가드에 걸렸거나 위젯이 아니다).
  if (!(s.r > b.r)) throw new Error(`호스트 회신이 오지 않았다: ${JSON.stringify(payload).slice(0, 160)}`);
  if (s.saving) throw new Error('회신이 왔는데 잠금이 풀리지 않았다 — 왕복 끝에서 푸는 자리가 하나뿐이어야 한다');
  const rep = await evj(`JSON.stringify(__ua.replies[__ua.replies.length-1])`);
  vlog(`send ${payload.cmd} → ok=${rep.ok} "${rep.msg}"`);
  return rep;
}

/* ────────────────────────────── 4. 불변식 ────────────────────────────── */

let BASE = null;              // 시작 스냅샷(원본 · 끝에서 전량 대조한다)
let BASE_TOTAL = 0;
let SCHEMA_V = null;
/** 기대값 — zzU 가 아닌 행이 지금 어떤 모습이어야 하는가. 정당한 변경은 케이스가 스스로 갱신한다. */
let expect = new Map();       // uid → identity 배열
/** 아직 순서 저장을 거치지 않은 계정들(I2 의 예외 집합) — 새로 등록한 zzU + **막 복구된 계정**(§11-29) */
const pendingOrder = new Set();
const madeUids = new Set();   // 이번 라운드가 만든 zzU

function syncExpect(snap) {   // 정당한 변경 뒤 기대값 재기준(호출한 케이스가 이유를 로그로 남긴다)
  expect = new Map(snap.users.filter((u) => !isTemp(u.loginId)).map((u) => [u.uid, identity(u)]));
}

function invariants(caseId) {
  const snap = dbSnap(`불변식(${caseId})`);
  const temps = snap.users.filter((u) => isTemp(u.loginId));
  const fail0 = fail;

  // I1
  const admins = snap.users.filter((u) => u.editRole === 'admin' && u.active);
  ok(`${caseId} I1 활성 admin ≥ 1`, admins.length >= 1,
    '활성 관리자가 0명이다 — 앱에서 권한을 되돌릴 길이 사라졌다(DB 직접 조작 필요)');

  // I2
  const nulls = snap.users.filter((u) => u.active && u.sort === null);
  const bad2 = nulls.filter((u) => !pendingOrder.has(u.uid));
  ok(`${caseId} I2 활성 sort_order NULL 은 순서 저장 전(신규·복구 직후)뿐`, bad2.length === 0,
    bad2.map((u) => `${u.loginId}(uid=${u.uid})`).join(', '));

  // I3
  ok(`${caseId} I3 총원 = ${BASE_TOTAL} + zzU ${temps.length}`, snap.users.length === BASE_TOTAL + temps.length,
    `실제 ${snap.users.length}`);

  // I4
  const real = snap.users.filter((u) => !isTemp(u.loginId));
  const diffs = [];
  for (const u of real) {
    const e = expect.get(u.uid);
    if (!e) { diffs.push(`새 행 uid=${u.uid}(${u.loginId})`); continue; }
    const a = identity(u);
    for (let i = 0; i < e.length; i++) {
      if (JSON.stringify(e[i]) !== JSON.stringify(a[i])) {
        diffs.push(`uid=${u.uid}(${u.loginId}) 필드${i}: ${JSON.stringify(e[i])} → ${JSON.stringify(a[i])}`);
        break;
      }
    }
  }
  if (real.length !== expect.size) diffs.push(`행 수 ${expect.size} → ${real.length}`);
  ok(`${caseId} I4 zzU 외 행 불변`, diffs.length === 0, diffs.slice(0, 5).join(' | '));

  // I5
  ok(`${caseId} I5 schema_version 불변(${SCHEMA_V})`, snap.schemaVersion === SCHEMA_V, `실제 ${snap.schemaVersion}`);

  //  다섯이 모두 통과했으면 한 줄로만 말한다 — 케이스마다 다섯 줄이면 진짜 실패가 묻힌다.
  if (fail === fail0) {
    console.log(el(), `  ✓ ${caseId} 불변식 I1~I5 ` +
      `(활성admin ${admins.length} · zzU ${temps.length} · 총원 ${snap.users.length} · v${snap.schemaVersion})`);
  }
  return snap;
}

/* ────────────────────────────── 5. 정리(시작·종료 양쪽) ────────────────────────────── */
/*  ★ 2026-09-07 잔재 사고의 교훈: 종료 정리만으로는 부족하다(강제 종료는 어떤 핸들러도 못 받는다).
 *    그래서 **다음 실행이 시작할 때 이전 잔재를 먼저 걷어낸다**. 둘을 합쳐야 닫힌다.
 *  ★ zzU 계정은 로그인한 적이 없어 cal_* 참조가 없다 — root DELETE 로 지워진다.
 *    혹시 참조가 생겼다면(1451) 조용히 남기지 않고 **보고**한다.                                  */
function sweepTemp(reason) {
  const rows = sql(`SELECT login_id FROM app_user WHERE login_id LIKE 'zzU%'`, { what: '잔재 조회' });
  if (!rows.length) return { deleted: 0, kept: [] };
  //  범위 고정 DELETE — 두 번째는 0행이라 재적용이 무동작이다(idempotent 자격).
  sql(`DELETE FROM app_user WHERE login_id LIKE 'zzU%'`, { readOnly: false, idempotent: true, what: '잔재 삭제' });
  const left = sql(`SELECT login_id FROM app_user WHERE login_id LIKE 'zzU%'`, { what: '잔재 재확인' }).map((r) => r[0]);
  console.error(`[cleanup] zzU 정리(${reason}): 삭제 ${rows.length - left.length}건` +
    (left.length ? ` · 남음 ${left.length}건: ${left.join(', ')} (cal_* 가 참조 중일 수 있다 — 수동 확인)` : ''));
  return { deleted: rows.length - left.length, kept: left };
}

/** 로그인 계정(ME, 가짜 명부에서는 zzd058)을 admin/활성으로 되돌린다 — C13 이 잠깐 내리기 때문이다. 절대값 UPDATE(idempotent). */
function restoreMe(loginId) {
  sql(`UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id=${esc(loginId)}`,
    { readOnly: false, idempotent: true, what: '로그인 계정 복원' });
  const r = sql(`SELECT edit_role, CAST(is_active AS CHAR) FROM app_user WHERE login_id=${esc(loginId)}`, { what: '복원 확인' });
  return r.length ? (r[0][0] === 'admin' && r[0][1] === '1') : false;
}

/** 순서 저장이 전원의 sort_order 를 다시 썼으므로 시작값으로 되돌린다. 절대값 CASE UPDATE(idempotent). */
function restoreSortOrder() {
  const real = BASE.users.filter((u) => !isTemp(u.loginId));
  if (!real.length) return;
  const cases = real.map((u) => `WHEN ${u.uid} THEN ${u.sort === null ? 'NULL' : u.sort}`).join(' ');
  sql(`UPDATE app_user SET sort_order = CASE user_id ${cases} ELSE sort_order END ` +
      `WHERE user_id IN (${real.map((u) => u.uid).join(',')})`,
    { readOnly: false, idempotent: true, what: 'sort_order 복원' });
}

let ME = 'zzd058';   // 위젯 로그인 계정으로 곧 덮는다(main). 기본값은 가짜 명부의 개발 계정(db/dummy-company-data, user_id 58)
let cleaned = false;
function cleanupAll(reason) {
  if (cleaned) return;
  cleaned = true;
  try { sweepTemp(reason); } catch (e) { console.error('[cleanup] zzU 정리 실패: ' + e.message); }
  try {
    if (BASE) restoreSortOrder();
  } catch (e) { console.error('[cleanup] sort_order 복원 실패: ' + e.message); }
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

let tempSeq = 0;
const tmpId = () => `zzU${OPT.seed}_${++tempSeq}`;   // login_id 형식 ^[A-Za-z0-9._-]{1,50}$ 를 지킨다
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

/** 편집 폼을 거쳐 저장하기 — '실제 화면 경로'가 필요한 케이스용(등록·수정). */
//  v13: titleId = 직급 번호(#userEdTitle 의 option value 가 번호 문자열이다).
async function formSave({ uid = 0, loginId, name, titleId, orgId, scope, role }) {
  await ev(`userEdOpen(${uid})`);
  await sleep(80);
  //  ★ 신규 등록에는 퇴사시킬 대상이 없다 — 폼 하단 왼쪽 버튼은 감춰져 있어야 한다(2026-09-10).
  if (uid === 0) {
    const p = await edActive();
    okq('신규 등록 폼에 [퇴사 처리]가 서지 않는다(대상 없음)', !!p.act && p.act.hidden === true, JSON.stringify(p.act));
  }
  const setv = async (sel, v) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.value=${JSON.stringify(String(v))};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return e.value===${JSON.stringify(String(v))};})()`);
  //  ★ 서열 번호 칸(#userEdSort)은 **읽기전용**이고 명부가 준 값을 그대로 보여야 한다(2026-09-10).
  //    신규(uid 0)면 빈 칸(placeholder '미지정 — 명부 맨 뒤')이다. 여기서 보는 이유는, 폼을 여는 경로가 이 하나라서다.
  const so = await evj(`(function(){var e=document.getElementById('userEdSort');var m=${uid}?(__uaMembers||[]).find(function(x){return x&&Number(x.userId)===${uid};}):null;return JSON.stringify({v:e?String(e.value):null,ro:e?!!e.readOnly:false,exp:(m&&m.sortOrder!=null)?String(m.sortOrder):''});})()`);
  okq(`서열 번호 칸이 명부 값과 같다(uid=${uid})`, so.v === so.exp && so.ro === true, `보임=${JSON.stringify(so.v)} 기대=${JSON.stringify(so.exp)} readonly=${so.ro}`);
  if (loginId != null) await setv('#userEdLogin', loginId);
  await setv('#userEdName', name);
  if (!(await setv('#userEdTitle', titleId))) throw new Error(`직급 드롭다운에 값이 붙지 않았다(titleId=${titleId}), 옵션에 없는 번호다`);
  await setv('#userEdOrg', orgId == null ? '' : String(orgId));
  //  ★ 열람 범위·편집 권한은 드롭다운이다(2026-09-10 · 라디오 3개 × 2묶음 → <select> 2칸).
  //    값이 안 붙으면 **크게 실패**시킨다: 옵션에 없는 값을 조용히 흘리면 '저장은 성공인데 권한은 딴 값'이 통과한다.
  const okScope = await setv('#userEdScope', scope);
  const okRole = await setv('#userEdRole', role);
  if (!okScope || !okRole) throw new Error(`권한 드롭다운에 값이 붙지 않았다(scope=${scope}:${okScope} role=${role}:${okRole}) — 옵션에 없는 값이다`);
  const b = await pstate();
  await ev(`userEdSaveNow()`);
  const s = await waitPage((x) => x.r > b.r, { timeout: 15000 });
  if (!s) throw new Error('편집 폼 저장의 회신이 오지 않았다');
  const rep = await evj(`JSON.stringify(__ua.replies[__ua.replies.length-1])`);
  if (rep.ok) await waitPage((x) => x.a > b.a, { timeout: 10000 });
  await waitPage((x) => !x.saving, { timeout: 8000 });
  return rep;
}

/** 「퇴사자 보기」 토글 — 관리자 막대의 실제 체크박스를 누른다(조회 조건이라 호스트 왕복이 있다). */
async function setInactiveView(on) {
  const s0 = await pstate();
  if (!!s0.inact === !!on) return s0;
  const r = await ev(`(function(){var c=document.getElementById('uaInactive'); if(!c) return false; c.click(); return true;})()`);
  if (!r) throw new Error('「퇴사자 보기」 체크박스가 없다');
  const s = await waitPage((x) => !x.busy && !!x.inact === !!on, { timeout: 12000 });
  if (!s) throw new Error(`「퇴사자 보기」 ${on ? '켜기' : '끄기'} 가 반영되지 않았다`);
  return s;
}

/* ── 순서 편집 손잡이 ──────────────────────────────────────────────────────
 *  ★ 전부 **실제 버튼 클릭**이다. uaOrderToggle() 을 직접 부르면 막대를 다시 그리는 경로(uaAdminBar)와
 *    버튼이 실제로 서 있는지가 함께 시험되지 않는다 — 그건 C18~C21 이 보려는 바로 그 자리다.               */
async function orderOn() {
  const t = await ev(`(function(){var b=document.getElementById('uaOrderEdit'); if(!b||b.disabled) return false; b.click(); return true;})()`);
  if (!t) return null;
  return await waitPage((x) => x.order === true, { timeout: 8000 });
}
async function orderCancel() {
  const t = await ev(`(function(){var b=document.getElementById('uaOrderCancel'); if(!b) return false; b.click(); return true;})()`);
  if (!t) return null;
  return await waitPage((x) => x.order === false, { timeout: 8000 });
}
/** 「순서 저장」 클릭 → 회신까지. 반환은 send() 와 같은 {ok,msg} 모양이다. */
async function orderSave() {
  const b0 = await pstate();
  const t = await ev(`(function(){var b=document.getElementById('uaOrderSave'); if(!b) return false; b.click(); return true;})()`);
  if (!t) return { ok: false, msg: '「순서 저장」 버튼이 없다' };
  const sv = await waitPage((x) => x.r > b0.r, { timeout: 15000 });
  if (!sv) return { ok: false, msg: '순서 저장 회신이 오지 않았다' };
  const rep = await evj(`JSON.stringify(__ua.replies[__ua.replies.length-1])`);
  if (rep.ok) await waitPage((x) => x.a > b0.a, { timeout: 10000 });
  await waitPage((x) => !x.saving && !x.order, { timeout: 8000 });
  return rep;
}
/** 검색칸 한 덩어리 — 값·잠금·보이는 수·전체 수. 넷이 한 판정에 함께 쓰인다(§11-8). */
const searchState = () => evj(`JSON.stringify((function(){
  var q = document.getElementById('uaSearch');
  return { val: q ? String(q.value) : null, dis: q ? !!q.disabled : null,
           vis: (typeof uaVisible === 'function') ? uaVisible().length : -1, n: __uaMembers.length };
})())`);
/** 검색어를 실제로 친다(input 이벤트까지 — uaFilter 가 그 이벤트로 돈다) */
const typeSearch = (t) => ev(`(function(){var q=document.getElementById('uaSearch'); if(!q) return false;
  q.value=${JSON.stringify(String(t))}; q.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
/** 관리자 막대의 안내 문구 전부(둘 이상일 수 있다 — 순서 편집 안내 + 미뤄 둔 갱신 안내) */
const barHints = () => ev(`Array.prototype.map.call(document.querySelectorAll('#uaAdmin .mba-hint'), function(e){ return String(e.textContent||''); }).join(' | ')`);
/** 활성자만 sort_order 순으로 — DB 가 아는 '화면에 나올 순서'다(퇴사자 보기 OFF 기준). */
const dbActiveOrder = (snap) => snap.users.filter((u) => u.active)
  .slice().sort((x, y) => (x.sort ?? 1e9) - (y.sort ?? 1e9)).map((u) => u.uid);

/* ────────────────────────────── 7. 본체 ────────────────────────────── */

async function main() {
  log(`직원 관리 루프 시험 — 시드 ${OPT.seed} · 포트 ${OPT.port} · DB ${OPT.db}`);

  /* ── 시작 정리 + 전제 확인 ─────────────────────────────────────────── */
  sweepTemp('시작');
  BASE = dbSnap('시작 스냅샷');
  BASE_TOTAL = BASE.users.length;
  SCHEMA_V = BASE.schemaVersion;
  const leftovers = BASE.users.filter((u) => isTemp(u.loginId));
  if (leftovers.length) {
    console.error(`[판정 없음] 시작 정리 뒤에도 zzU 잔재 ${leftovers.length}건이 남았다: ${leftovers.map((u) => u.loginId).join(', ')}`);
    process.exit(2);
  }
  syncExpect(BASE);
  log(`시작 스냅샷: app_user ${BASE_TOTAL}명 · schema_version=${SCHEMA_V} · 해시 ${idHash(BASE.users.filter((u) => !isTemp(u.loginId)))}`);
  if (BASE_TOTAL !== 89) note(`★ 총원이 89 가 아니다(${BASE_TOTAL}) — 이 시험은 '시작 총원 + zzU' 로 판정하므로 계속하되, 개발 DB 가 예상과 다르다는 뜻이다`);

  mainCdp = await Cdp.attach(OPT.port);
  const mainWho = JSON.parse(await mainCdp.ev(`JSON.stringify({host: !!HOST, id: (currentUser&&currentUser.loginId)||''})`));
  if (!mainWho.host || !mainWho.id) { console.error('[판정 없음] 위젯이 로그인 상태가 아니다'); process.exit(2); }
  try { await openAdminWindow(OPT.port, (e) => mainCdp.ev(e), 'members'); }
  catch (e) { console.error('[판정 없음] ' + e.message); process.exit(2); }
  cdp = await Cdp.attach(OPT.port, 'admin');
  for (let i = 0; i < 100 && !(await ev(ADMIN_HUB_OPEN_JS)); i++) await sleep(150);
  await ev(HIDE_HUB_JS);   // 허브를 내리고 단독 흐름으로(창은 그대로)
  await sleep(300);
  const inst = await ev(INSTALL_JS);
  if (inst === 'missing') { console.error('[판정 없음] 페이지에 hostRequest 가 없다 — 구버전 위젯이다'); process.exit(2); }
  vlog(`가로채기: ${inst}`);

  const who = await evj(`JSON.stringify({host: !!HOST, id: (currentUser&&currentUser.loginId)||''})`);
  if (!who.host || !who.id) { console.error('[판정 없음] 위젯이 로그인 상태가 아니다'); process.exit(2); }
  ME = who.id;
  const meRow = BASE.users.find((u) => u.loginId === ME);
  if (!meRow) { console.error(`[판정 없음] 로그인 계정(${ME})이 app_user 에 없다`); process.exit(2); }
  if (meRow.editRole !== 'admin' || !meRow.active) {
    console.error(`[판정 없음] 로그인 계정(${ME})이 활성 admin 이 아니다(${meRow.editRole}/${meRow.active ? '활성' : '비활성'}) — 직원 관리는 admin 으로만 판정된다`);
    process.exit(2);
  }
  log(`로그인 계정 ${ME}(uid=${meRow.uid}) · 활성 admin 확인`);
  //  ★ 2026-12-15. 활성 admin 수는 **시작 값에 대한 상대값**으로 본다(C17, C05, C06). 명부에 관리자가
  //    로그인 계정 말고도 있을 수 있다(앱은 관리자 여럿을 허용한다). 그때 절대값 2, 1 로 비교하면 앱이 맞게 돌아도
  //    실패가 난다. 다만 C17-③ 의 '활성 admin 1명' 순간은 로그인 계정 하나뿐일 때만 만들 수 있다(그 밖이면 건너뜀).
  const ADMIN0 = BASE.users.filter((u) => u.editRole === 'admin' && u.active).length;
  log(`시작 시 활성 admin ${ADMIN0}명`);

  /* 「구성원 편집」 열기 — 관리자 회신을 받아야 편집 컨트롤이 생긴다(진입 자체가 관리자 전용이다) */
  await ev(`openUserAdmin()`);
  let s = await waitPage((x) => x.uaOpen && !x.busy && x.n > 0, { timeout: 20000 });
  if (!s) { console.error('[판정 없음] 「구성원 편집」 화면을 열지 못했다'); process.exit(2); }
  if (!s.admin) { console.error('[판정 없음] 회신에 admin 이 없다 — 호스트가 이 계정을 관리자로 보지 않는다'); process.exit(2); }
  //  자리 계약(2026-09-10 2차) — 「＋ 직원 등록」은 하단(#uaFoot)의 주 버튼이고 상단 막대에는 없다.
  //  ★ 여기서 한 번 본다: 자리가 틀리면 아래 케이스들이 셀렉터 실패로 뭉개져 원인이 보이지 않는다.
  const foot0 = await evj(`JSON.stringify({ foot: !!document.querySelector('#uaFoot #uaNew'), bar: !!document.querySelector('#uaAdmin #uaNew') })`);
  okq('「＋ 직원 등록」이 하단(#uaFoot)에 있고 상단 막대에는 없다', foot0.foot === true && foot0.bar === false, JSON.stringify(foot0));
  //  자리 계약(2026-09-18) — 상단 막대는 「순서 편집」 · 「휴지통」 · 「직급·소속 관리」 셋이고 그 뒤가 「퇴사자 보기」다.
  //   (2026-10-02 ADMIN-HUB-3 M5 — 「퇴사자 휴지통」→「휴지통」: 안에 구성원 · 소속 · 직급 탭이 있다. 동작 이름 「퇴사자 보기」는 그대로.)
  //   ★ 퇴사자의 복구·영구 삭제는 **이 화면 안에서 끝난다**(TRASH-DELETE §5.0) — 「사용자 정보」에는 문이 없다.
  const bar0 = await evj(`JSON.stringify({
    ids: Array.prototype.map.call(document.querySelectorAll('#uaAdmin button'), function(b){ return String(b.id||''); }),
    trashText: (function(){ var b=document.getElementById('uaTrash'); return b ? String(b.textContent||'') : ''; })(),
    check: !!document.querySelector('#uaAdmin #uaInactive') })`);
  //  ★ 단계 B 셋째 걸음: #usTrash 는 사용자 정보(메인 창)의 자리다. 관리 창 문서에서 보면 늘 없어 판정이 비었다. 메인 창에서 본다.
  bar0.usTrash = await mainCdp.ev(`!!document.getElementById('usTrash')`);
  if (!(await mainCdp.ev(`!!document.getElementById('usEditRole')`))) note('메인 창 문서에 사용자 정보(#usEditRole)가 없다. #usTrash 부재 판정이 뜻을 잃는다');
  okq('상단 막대는 「순서 편집」 · 「휴지통」 · 「직급·소속 관리」 셋이다', JSON.stringify(bar0.ids) === JSON.stringify(['uaOrderEdit', 'uaTrash', 'uaOrgTitle']), JSON.stringify(bar0.ids));
  okq('「휴지통」 문구가 계약대로다(M5)', bar0.trashText === '휴지통', JSON.stringify(bar0.trashText));
  okq('「퇴사자 보기」 체크박스가 그 뒤에 남아 있다', bar0.check === true, String(bar0.check));
  okq('「사용자 정보」에는 휴지통이 없다(문은 이 화면 안이다 · §11-32)', bar0.usTrash === false, String(bar0.usTrash));
  const meta = await evj(`JSON.stringify({titles: __uaTitles.slice(), units: __uaUnits.filter(function(u){return u&&u.orgId!=null;}).map(function(u){return {orgId:u.orgId,name:u.name};})})`);
  if (meta.titles.length < 2 || meta.units.length < 2) {
    console.error('[판정 없음] 직급 또는 조직이 2개 미만이다 — 수정 케이스를 만들 수 없다');
    process.exit(2);
  }
  //  ★ 2026-10-02(docs/ADMIN-HUB-2.md J5) — 「사용자 정보」의 「구성원 편집」 입구(#usUserAdmin)는 없어졌다. 편집 화면은
  //    openUserAdmin() 으로 연다(「⚙ 관리」의 구성원 항목이 부르는 그 함수). 여기서는 그 입구가 **없는지**만 본다(되살아나면 J5 회귀).
  //  ★ 단계 B 셋째 걸음: 사용자 정보는 메인 창에만 있다. 권한을 메인 창에서 다시 읽고 메인 창 DOM 을 본다.
  await mainLoadUserPerm();
  const entry0 = await mainWaitPage((x) => x.hasUserInfo && x.entryBtn === true, { timeout: 15000 });
  if (!entry0) { console.error("[위반] 「사용자 정보」에 구성원 입구(#usUserAdmin/#usMembers)가 남아 있다 — J5 로 없앴다"); process.exit(1); }
  log('「사용자 정보」에 구성원 입구 없음 확인(J5) — 편집 화면은 openUserAdmin() 으로 연다');

  //  v13: __uaTitles 는 [{id, name}] 이다. T1, T2 는 그 객체(메시지는 .id, 비교는 titleId).
  const T1 = meta.titles[0], T2 = meta.titles[1];
  if (!T1 || !T2 || !(Number(T1.id) > 0) || !(Number(T2.id) > 0)) {
    console.error(`[판정 없음] __uaTitles 가 [{id, name}] 모양이 아니다: ${JSON.stringify(meta.titles.slice(0, 2))} (v13 이전 위젯?)`);
    process.exit(2);
  }
  const O1 = meta.units[rint(0, meta.units.length - 1)];
  const O2 = meta.units.find((u) => u.orgId !== O1.orgId) || meta.units[0];
  log(`직급 ${meta.titles.length}종 · 조직 ${meta.units.length}개 · 명부 ${s.n}명 (T1=${T1.name}#${T1.id} T2=${T2.name}#${T2.id} O1=${O1.name} O2=${O2.name})`);

  const A = { lid: tmpId(), uid: 0 };   // C01 이 만드는 계정(소속 없음)
  const B = { lid: tmpId(), uid: 0 };   // C02 가 만드는 계정(소속 있음 · 나중에 admin 이 된다)

  /* ── C01 등록(최소: 직급만) ─────────────────────────────────────────── */
  await runCase('C01', '등록(최소 · 직급만)', async () => {
    const rep = await formSave({ uid: 0, loginId: A.lid, name: A.lid, titleId: T1.id, orgId: null, scope: 'self', role: 'viewer' });
    if (!okq('C01 등록 성공 회신', rep.ok, rep.msg)) return;
    const ms = await members();
    const row = ms.find((m) => m.loginId === A.lid);
    if (!okq('C01 명부에 나타남', !!row)) return;
    okq('C01 회신에 userId 부여', Number.isInteger(row.uid) && row.uid > 0, JSON.stringify(row.uid));
    A.uid = row.uid;
    madeUids.add(A.uid); pendingOrder.add(A.uid);
    const db = dbSnap('C01 확인').byId.get(A.uid);
    okq('C01 DB sort_order NULL(=맨 뒤)', !!db && db.sort === null, db ? String(db.sort) : '행 없음');
    okq('C01 소속 없음(org_id NULL)', !!db && db.orgId === null, db ? String(db.orgId) : '');
    //  '맨 뒤' = 전사 서열의 맨 뒤(편집 화면 ORDER BY 는 순번(NULL 은 뒤) → 이름 — 2026-09-10). 같은 소속 안에서도 당연히 마지막이다.
    const sameOrg = ms.filter((m) => String(m.org || '') === String(row.org || ''));
    okq('C01 같은 소속 안에서 맨 뒤', sameOrg[sameOrg.length - 1].uid === A.uid,
      sameOrg.slice(-3).map((m) => m.loginId).join(' → '));
  });

  /* ── C02 등록(직급·소속·unit_tree·editor) ───────────────────────────── */
  await runCase('C02', '등록(직급·소속·unit_tree·editor)', async () => {
    const rep = await formSave({ uid: 0, loginId: B.lid, name: B.lid, titleId: T2.id, orgId: O1.orgId, scope: 'unit_tree', role: 'editor' });
    if (!okq('C02 등록 성공 회신', rep.ok, rep.msg)) return;
    const ms = await members();
    const row = ms.find((m) => m.loginId === B.lid);
    if (!okq('C02 명부에 나타남', !!row)) return;
    B.uid = row.uid;
    madeUids.add(B.uid); pendingOrder.add(B.uid);
    const db = dbSnap('C02 확인').byId.get(B.uid);
    okq('C02 DB 값 일치(title_id·org_id·view_scope·edit_role)',
      !!db && db.titleId === T2.id && db.title === T2.name && db.orgId === O1.orgId && db.viewScope === 'unit_tree' && db.editRole === 'editor',
      db ? `${db.titleId}(${db.title})/${db.orgId}/${db.viewScope}/${db.editRole}` : '행 없음');
    okq('C02 신규도 sort_order NULL', !!db && db.sort === null, db ? String(db.sort) : '');
  });

  if (!A.uid || !B.uid) {
    console.error('[판정 없음] 시험 계정 두 개를 만들지 못했다 — 이후 케이스를 판정할 수 없다');
    cleanupAll('등록 실패');
    summary();
    process.exit(2);
  }

  /* ── C03 수정: 이름·직급·소속 ───────────────────────────────────────── */
  await runCase('C03', '수정(이름·직급·소속)', async () => {
    const nm = B.lid + '_r';
    const rep = await formSave({ uid: B.uid, name: nm, titleId: T1.id, orgId: O2.orgId, scope: 'unit_tree', role: 'editor' });
    if (!okq('C03 수정 성공 회신', rep.ok, rep.msg)) return;
    const db = dbSnap('C03 확인').byId.get(B.uid);
    okq('C03 DB 반영(name·title_id·org_id)', !!db && db.name === nm && db.titleId === T1.id && db.title === T1.name && db.orgId === O2.orgId,
      db ? `${db.name}/${db.titleId}(${db.title})/${db.orgId}` : '행 없음');
    okq('C03 login_id 는 바뀌지 않는다(넷커스 소유 · §6)', !!db && db.loginId === B.lid, db ? db.loginId : '');
    const row = (await members()).find((m) => m.uid === B.uid);
    okq('C03 명부 반영(관리자 행에 titleId, 표시는 이름)', !!row && row.name === nm && row.titleId === T1.id && row.title === T1.name && row.orgId === O2.orgId,
      row ? `${row.name}/${row.titleId}(${row.title})/${row.orgId}` : '명부에 없음');
    B.name = nm;
  });

  /* ── C04 열람 범위 self → all → unit_tree ───────────────────────────── */
  await runCase('C04', '열람 범위 self → all → unit_tree', async () => {
    for (const sc of ['self', 'all', 'unit_tree']) {
      const rep = await send({ cmd: 'saveUser', userId: B.uid, loginId: B.lid, name: B.name, titleId: T1.id, orgId: O2.orgId, viewScope: sc, editRole: 'editor' });
      if (!okq(`C04 view_scope=${sc} 저장`, rep.ok, rep.msg)) return;
      const db = dbSnap(`C04 ${sc}`).byId.get(B.uid);
      okq(`C04 DB view_scope=${sc}`, !!db && db.viewScope === sc, db ? db.viewScope : '행 없음');
    }
  });

  /* ── C17 마지막 관리자 규칙(§4.4-3) — 앱 경로로 어디까지 닿는가 ───────── */
  //  ★★ 결론부터 적는다(읽는 사람이 케이스 이름만 보고 '왜 자기 퇴사를 보나' 하지 않도록):
  //    호스트 판정은 두 곳에서 **글자까지 같다**(ProjectDb.UpsertUserAsync ③ · SetUserActiveAsync (3)):
  //        대상이 admin && 대상이 활성 && LockedActiveAdminCountAsync(conn,tx) <= 1
  //    그런데 요청을 보내려면 **행위자 자신이 활성 admin** 이어야 관문(OpenAdminAsync)을 통과한다.
  //    · 대상이 **남**이면 행위자 + 대상 = 최소 2 → 수 조건이 참이 될 수 없다.
  //    · 대상이 **자기 자신**이면 수가 1 일 수 있지만, 그때는 §4.4-1(자기 퇴사)·§4.4-2(자기 권한)가
  //      **먼저** 거부한다(코드 순서: 자기 규칙이 위, 마지막 관리자 규칙이 아래).
  //    남는 경로는 관리자 둘이 **동시에** 서로를 강등하는 경합뿐이고 — 그래서 그 COUNT 가 FOR UPDATE 다 —
  //    이 루프는 그 경합을 결정론적으로 세울 수 없다. 그래서 이 케이스가 실제로 증명하는 것은 둘이다:
  //      ① 규칙이 **과잉 차단하지 않는다**(관리자 둘일 때 남을 강등하는 것은 성공한다)
  //      ② 활성 admin 이 하나뿐인 순간에도 **자기 규칙이 먼저** 선다(문구가 §4.4-1 이다)
  //    나머지(경합 분기)는 정적 계약으로 남긴다 — USER-ADMIN §11-24.
  const AD = { lid: tmpId(), uid: 0 };
  await runCase('C17', '마지막 관리자 규칙(§4.4-3) — 과잉 차단 없음 + 자기 규칙이 먼저다', async () => {
    //  ① 대역 관리자 하나(zzU) — 활성 admin 을 2 로 만든다. 실 관리자는 절대 건드리지 않는다.
    const mk = await send({
      cmd: 'saveUser', userId: 0, loginId: AD.lid, name: AD.lid, titleId: T1.id,
      orgId: null, viewScope: 'self', editRole: 'admin',
    });
    if (!okq('C17 대역 관리자 등록 성공', mk.ok, mk.msg)) return;
    const made = dbSnap('C17 등록 확인').users.find((u) => u.loginId === AD.lid);
    if (!okq('C17 대역 관리자가 DB 에 admin/활성으로 앉았다',
      !!made && made.editRole === 'admin' && made.active === true,
      made ? `${made.editRole}/${made.active}` : '행 없음')) return;
    AD.uid = made.uid; madeUids.add(AD.uid); pendingOrder.add(AD.uid);
    const n2 = Number(sql(`SELECT COUNT(*) FROM app_user WHERE edit_role='admin' AND is_active=1`, { what: 'C17 admin 수' })[0][0]);
    okq(`C17 활성 admin 이 시작(${ADMIN0})보다 하나 늘었다`, n2 === ADMIN0 + 1, `실제 ${n2}`);

    //  ② 관리자가 둘이면 **남을 강등하는 것은 성공해야 한다** — 규칙이 과잉 차단하지 않는다는 증명.
    const dn = await send({
      cmd: 'saveUser', userId: AD.uid, loginId: AD.lid, name: AD.lid, titleId: T1.id,
      orgId: null, viewScope: 'self', editRole: 'viewer',
    });
    okq('C17 관리자가 둘일 때 남(admin)의 강등은 성공한다(§4.4-3 은 과잉 차단하지 않는다)', dn.ok === true, dn.msg);
    const aft = dbSnap('C17 강등 확인').byId.get(AD.uid);
    okq('C17 DB edit_role=viewer 로 내려갔다', !!aft && aft.editRole === 'viewer', aft ? aft.editRole : '행 없음');

    //  ③ 이제 활성 admin 은 로그인 계정 하나뿐이다 — 그 순간 자기 퇴사를 시도한다.
    //     §4.4-3 의 수 조건(<=1)이 **이미 참**인데도 문구는 §4.4-1 이어야 한다(순서가 뒤바뀌지 않았다).
    const admins = sql(`SELECT login_id FROM app_user WHERE edit_role='admin' AND is_active=1`,
      { what: 'C17 활성 admin 목록' }).map((r) => r[0]);
    if (admins.length !== 1 || admins[0] !== ME) {
      //  ★ 실 관리자가 더 있으면 '수 1' 을 만들 길이 없다 — 남의 권한을 내리는 짓은 하지 않는다.
      skip('C17-③', `활성 admin 이 ${admins.length}명(${admins.join(', ')}) — 실 관리자를 내리지 않으므로 '수 1' 상황을 만들 수 없다`);
      return;
    }
    okq('C17 활성 admin 이 로그인 계정 하나뿐이다(§4.4-3 의 수 조건이 참인 순간)', true);
    const rep = await send({ cmd: 'setUserActive', userId: meRow.uid, active: false });
    okq('C17 거부됐다', rep.ok === false, `ok=${rep.ok}`);
    okq('C17 문구는 §4.4-1(자기 퇴사)이다 — 자기 규칙이 마지막 관리자 규칙보다 앞이다',
      rep.msg === '자기 계정은 퇴사 처리할 수 없습니다.', JSON.stringify(rep.msg));
    const me2 = dbSnap('C17 확인').byId.get(meRow.uid);
    okq('C17 DB 불변(본인 admin/활성 유지)', !!me2 && me2.editRole === 'admin' && me2.active === true,
      me2 ? `${me2.editRole}/${me2.active}` : '행 없음');
    note('C17 증명한 것: ① 과잉 차단 없음 ② 자기 규칙이 먼저. 증명하지 못한 것: §4.4-3 자체의 발화 — ' +
      '앱 경로로는 대상이 남이면 수가 2 이상이고 대상이 자기면 §4.4-1·2 가 먼저 막아, 남는 경로는 ' +
      '관리자 둘이 동시에 서로를 강등하는 **경합**뿐이다(그래서 그 COUNT 가 FOR UPDATE 다). ' +
      '이 루프는 그 경합을 결정론적으로 세울 수 없어 정적 계약으로 남긴다 — USER-ADMIN §11-24.');
  });

  /* ── C05 편집 권한 viewer → editor → admin (대상은 zzU · 본인 아님) ──── */
  await runCase('C05', '편집 권한 viewer → editor → admin', async () => {
    for (const role of ['viewer', 'editor', 'admin']) {
      const rep = await send({ cmd: 'saveUser', userId: B.uid, loginId: B.lid, name: B.name, titleId: T1.id, orgId: O2.orgId, viewScope: 'unit_tree', editRole: role });
      if (!okq(`C05 edit_role=${role} 저장`, rep.ok, rep.msg)) return;
      const db = dbSnap(`C05 ${role}`).byId.get(B.uid);
      okq(`C05 DB edit_role=${role}`, !!db && db.editRole === role, db ? db.editRole : '행 없음');
    }
    const n = Number(sql(`SELECT COUNT(*) FROM app_user WHERE edit_role='admin' AND is_active=1`, { what: 'C05 admin 수' })[0][0]);
    okq(`C05 활성 admin 이 시작(${ADMIN0})보다 하나 늘었다`, n === ADMIN0 + 1, `실제 ${n}`);
  });

  /* ── C08 순서 편집: [위로]/[아래로] → 순서 저장 ──────────────────────── */
  //  ★ 여기서 하는 이유: 두 zzU 가 모두 서 있는 가장 이른 시점이고, 뒤의 퇴사(C06)가
  //    §7-1a 의 사각지대(C15)를 만들려면 **그 전에 한 번은 전량 재작성이 있어야** 하기 때문이다.
  await runCase('C08', '순서 편집(위로/아래로) → 순서 저장', async () => {
    const t = await ev(`(function(){var b=document.getElementById('uaOrderEdit'); if(!b) return false; b.click(); return true;})()`);
    if (!okq('C08 「순서 편집」 켜기', !!t)) return;
    const s1 = await waitPage((x) => x.order === true, { timeout: 8000 });
    if (!okq('C08 순서 편집 모드 진입', !!s1)) return;
    const before = await screenIds();
    okq('C08 순서 편집 중에는 전 명부가 보인다(검색·조직 잠금 · §11-8)', before.length === s1.n, `화면 ${before.length} / 명부 ${s1.n}`);

    const down = rint(1, 3), up = rint(1, 3);
    const moved = await evj(`JSON.stringify({
      down: (function(){var n=0;for(var i=0;i<${down};i++){var b=document.querySelector('#uaList [data-uop="down"][data-uid="${A.uid}"]');if(!b||b.disabled)break;b.click();n++;}return n;})(),
      up:   (function(){var n=0;for(var i=0;i<${up};i++){var b=document.querySelector('#uaList [data-uop="up"][data-uid="${B.uid}"]');if(!b||b.disabled)break;b.click();n++;}return n;})()
    })`);
    note(`[아래로] ${moved.down}회(uid=${A.uid}) · [위로] ${moved.up}회(uid=${B.uid})`);
    const after = await screenIds();
    okq('C08 화면 순서가 실제로 바뀌었다', JSON.stringify(before) !== JSON.stringify(after),
      '▲▼ 를 눌렀는데 순서가 그대로다 — 이 케이스는 아무것도 증명하지 못한다');

    const b0 = await pstate();
    await ev(`(function(){var b=document.getElementById('uaOrderSave'); if(b) b.click(); return 1;})()`);
    const sv = await waitPage((x) => x.r > b0.r, { timeout: 15000 });
    if (!okq('C08 「순서 저장」 회신', !!sv)) return;
    const rep = await evj(`JSON.stringify(__ua.replies[__ua.replies.length-1])`);
    if (!okq('C08 순서 저장 성공', rep.ok, rep.msg)) return;
    await waitPage((x) => x.a > b0.a, { timeout: 10000 });
    await waitPage((x) => !x.saving && !x.order, { timeout: 8000 });

    const snap = dbSnap('C08 확인');
    const act = snap.users.filter((u) => u.active).slice().sort((x, y) => (x.sort ?? 1e9) - (y.sort ?? 1e9));
    okq('C08 DB sort_order 순서 = 저장 직전 화면 순서', JSON.stringify(act.map((u) => u.uid)) === JSON.stringify(after),
      `db ${act.slice(0, 6).map((u) => u.uid).join(',')} / 화면 ${after.slice(0, 6).join(',')}`);
    okq('C08 10 간격 전량 재작성', act.every((u, i) => u.sort === (i + 1) * 10),
      act.slice(0, 6).map((u) => u.sort).join(','));
    const nullN = snap.users.filter((u) => u.active && u.sort === null).length;
    okq('C08 활성 전원 sort_order NULL 0', nullN === 0, `실제 ${nullN}`);

    //  전량 재작성은 **정당한 변경**이다 — 기대값을 여기서 다시 기준 잡는다(끝에서 원본으로 되돌린다).
    pendingOrder.clear();
    syncExpect(snap);
    note('I4 기대값 재기준: 순서 저장이 전원의 sort_order 를 다시 썼다(종료 시 원본 복원 후 전량 대조)');
  });

  /* ── C18 검색 + 순서 편집(§11-8) ───────────────────────────────────── */
  //  ★ 왜 여기서 보나: 걸러진 목록에서 ▲▼ 를 누르면 '보이지 않는 사람 위로' 올라가는 셈이라 결과를
  //    예측할 수 없다. 그래서 순서 편집을 켜면 검색어를 **비우고 칸을 잠근다**. 잠금 해제가 한 곳
  //    (uaOrderReset)에 모여 있는지는 **나가는 길 둘(취소·저장)** 을 모두 밟아야 드러난다.
  await runCase('C18', '검색 + 순서 편집(검색칸 잠금 · 전 명부 펼침 · 두 경로 모두 해제)', async () => {
    if (!okq('C18 시작 시 순서 편집이 꺼져 있다', (await pstate()).order === false)) return;
    if (!okq('C18 검색어 입력', (await typeSearch('김')) === true)) return;
    const f = await searchState();
    okq('C18 검색이 목록을 줄였다(전제 — 안 줄면 이 케이스는 아무것도 증명하지 못한다)',
      f.val === '김' && f.vis < f.n, JSON.stringify(f));

    //  ① 켜면: 검색어가 비고, 칸이 잠기고, 보이는 목록 = 전 명부.
    if (!okq('C18 「순서 편집」 진입', !!(await orderOn()))) return;
    const on = await searchState();
    okq('C18 검색어가 비워졌다', on.val === '', JSON.stringify(on.val));
    okq('C18 검색칸이 잠겼다', on.dis === true, String(on.dis));
    okq('C18 보이는 목록 = 전 명부', on.vis === on.n, `${on.vis} / ${on.n}`);
    const lines = (await pstate()).lines;
    okq('C18 그려진 행 수도 전 명부와 같다', lines === on.n, `행 ${lines} / 명부 ${on.n}`);

    //  ② 나가는 길 ㉠ [취소].
    if (!okq('C18 「취소」로 순서 편집 종료', !!(await orderCancel()))) return;
    okq('C18 취소 뒤 검색칸이 다시 열린다', (await searchState()).dis === false);

    //  ③ 나가는 길 ㉡ [순서 저장] — 이동이 없어도 잠금은 풀려야 한다.
    if (!okq('C18 「순서 편집」 재진입', !!(await orderOn()))) return;
    const rep = await orderSave();
    if (!okq('C18 이동 없이 「순서 저장」 성공', rep.ok === true, rep.msg)) return;
    okq('C18 저장 뒤 검색칸이 다시 열린다', (await searchState()).dis === false);
    okq('C18 저장 뒤 순서 편집이 꺼졌다', (await pstate()).order === false);

    const snap = dbSnap('C18 확인');
    const act = snap.users.filter((u) => u.active).slice().sort((x, y) => (x.sort ?? 1e9) - (y.sort ?? 1e9));
    okq('C18 활성 전원이 10 간격으로 다시 매겨졌다', act.every((u, i) => u.sort === (i + 1) * 10),
      act.slice(0, 6).map((u) => u.sort).join(','));
    pendingOrder.clear();
    syncExpect(snap);
    note('I4 기대값 재기준: C18 의 순서 저장이 전원의 sort_order 를 다시 썼다');
  });

  /* ── C19 순서 편집 중 닫기(× · Esc)는 저장하지 않은 이동을 버린다 ────── */
  //  ★ 닫기는 '확정'이 아니다. 화면을 닫고 다시 열면 openUserAdmin 이 호스트에서 새로 읽으므로
  //    옮겨만 두고 닫은 순서는 **없던 일**이 되어야 한다. 나가는 길이 둘(× · Esc)이라 둘 다 밟는다.
  await runCase('C19', '순서 편집 중 × / Esc 로 닫으면 이동이 되돌아간다', async () => {
    const pre = dbSnap('C19 전제');
    if (!okq('C19 전제: 활성 전원이 서열 숫자를 갖는다(순서 비교가 모호하지 않다)',
      pre.users.filter((u) => u.active && u.sort === null).length === 0)) return;
    const base = dbActiveOrder(pre);

    for (const [how, closeJs] of [
      ['×', `(function(){var b=document.querySelector('#userAdminModal [data-close]'); if(!b) return false; b.click(); return true;})()`],
      ['Esc', `(document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})), true)`],
    ]) {
      if (!okq(`C19 「순서 편집」 진입(${how})`, !!(await orderOn()))) return;
      const before = await screenIds();
      const moved = await evj(`JSON.stringify((function(){var n=0;
        for(var i=0;i<2;i++){ var b=document.querySelector('#uaList [data-uop="up"][data-uid="${A.uid}"]');
          if(!b || b.disabled) break; b.click(); n++; }
        return n;})())`);
      const after = await screenIds();
      if (!okq(`C19 ▲ 로 화면 순서가 실제로 바뀌었다(${how} · ${moved}회)`,
        moved > 0 && JSON.stringify(before) !== JSON.stringify(after), `이동 ${moved}회`)) return;

      if (!okq(`C19 모달 닫기 실행(${how})`, (await ev(closeJs)) === true)) return;
      if (!okq(`C19 「구성원 편집」이 닫혔다(${how})`,
        !!(await waitPage((x) => x.uaOpen === false, { timeout: 8000 })))) return;

      await ev(`openUserAdmin()`);
      const re = await waitPage((x) => x.uaOpen && !x.busy && x.n > 0, { timeout: 20000 });
      if (!okq(`C19 다시 열렸다(${how})`, !!re)) return;
      okq(`C19 순서 편집이 꺼진 채로 열린다(${how})`, re.order === false, String(re.order));
      okq(`C19 검색칸이 잠기지 않았다(${how})`, (await searchState()).dis === false);
      const now = await screenIds();
      okq(`C19 화면 순서 = DB 순서 — 저장하지 않은 이동은 버려졌다(${how})`,
        JSON.stringify(now) === JSON.stringify(base),
        `화면 ${now.slice(0, 6).join(',')} / DB ${base.slice(0, 6).join(',')}`);
      okq(`C19 DB 도 그대로다(${how})`, JSON.stringify(dbActiveOrder(dbSnap(`C19 ${how} 확인`))) === JSON.stringify(base));
    }
  });

  /* ── C20 순서 편집 중 도착한 무관한 명부 ────────────────────────────── */
  //  ★ 다른 관리자의 저장·휴지통 복구가 그 순간 명부를 바꾸면, 예전에는 편집 중인 순서가 통째로 날아갔다.
  //    지금은 미뤄 두고(__uaPendingData) 편집을 마칠 때 반영한다 — 그리고 **미뤄 뒀다고 말한다**.
  //    말하지 않으면 관리자는 자기 화면이 낡은 줄 모른 채 순서를 정한다.
  //  ★ 2026-09-14 — 그 명부가 오는 **길이 바뀌었다**: 쓰기가 왕복이 되면서 이제 그 쓰기의 **회신**에
  //    실려 온다(푸시가 아니다). 그래서 이 케이스는 지금 '회신으로 온 남의 갱신도 미뤄지는가'를 본다 —
  //    미뤄 두기가 푸시 쪽에만 남아 있던 동안 여기 셋이 모두 무너졌다(좌석 일원화가 닫은 자리다).
  await runCase('C20', '순서 편집 중 무관한 푸시 — 미뤄 두고, 말하고, 마칠 때 반영', async () => {
    if (!okq('C20 「순서 편집」 진입', !!(await orderOn()))) return;
    const before = await screenIds();
    const moved = await evj(`JSON.stringify((function(){
      var b=document.querySelector('#uaList [data-uop="up"][data-uid="${A.uid}"]');
      if(!b || b.disabled) return 0; b.click(); return 1;})())`);
    const afterMove = await screenIds();
    if (!okq('C20 ▲ 한 번으로 화면 순서가 바뀌었다',
      moved === 1 && JSON.stringify(before) !== JSON.stringify(afterMove), `이동 ${moved}회`)) return;

    //  ★ 다른 zzU(B)의 **이름만** 바꾼다. 나머지 필드는 DB 가 지금 아는 값을 그대로 되돌려 보낸다 —
    //    권한을 흘려 바꾸면 뒤 케이스(C05 가 세운 admin 수 · C13 의 전제)가 조용히 무너진다.
    const cur = dbSnap('C20 전').byId.get(B.uid);
    if (!okq('C20 대상(B) 행을 읽었다', !!cur)) return;
    const newName = B.lid + '_p20';
    const rep = await send({
      cmd: 'saveUser', userId: B.uid, loginId: cur.loginId, name: newName, titleId: cur.titleId,
      orgId: cur.orgId, viewScope: cur.viewScope, editRole: cur.editRole,
    });
    if (!okq('C20 무관한 저장이 성공했다(회신에 갱신 명부가 실려 온다)', rep.ok === true, rep.msg)) return;

    const s = await pstate();
    okq('C20 순서 편집이 유지된다(푸시가 편집을 끝내지 않는다)', s.order === true, String(s.order));
    okq('C20 옮겨 둔 화면 순서가 그대로다',
      JSON.stringify(await screenIds()) === JSON.stringify(afterMove), '푸시가 편집 중인 순서를 덮었다');
    const hint = await barHints();
    okq('C20 「명부가 갱신되었습니다」 안내가 막대에 선다', /명부가 갱신되었습니다/.test(String(hint)), JSON.stringify(hint));
    okq('C20 푸시가 __uaPendingData 에 미뤄져 있다', (await ev(`!!__uaPendingData`)) === true);
    okq('C20 아직 화면 명부에는 새 이름이 없다(미뤄 뒀으므로)',
      !(await members()).some((m) => m.uid === B.uid && m.name === newName));

    //  ★ 마칠 때는 **미뤄 둔 갱신이 이긴다** — 스냅샷으로 되돌리면 그 사이의 진짜 변경이 사라진다.
    if (!okq('C20 「취소」로 순서 편집 종료', !!(await orderCancel()))) return;
    const ms = await members();
    okq('C20 취소 뒤 미뤄 둔 갱신이 반영된다(새 이름이 보인다)',
      ms.some((m) => m.uid === B.uid && m.name === newName),
      JSON.stringify((ms.find((m) => m.uid === B.uid) || {}).name));
    okq('C20 미뤄 둔 갱신은 비워졌다', (await ev(`!!__uaPendingData`)) === false);
    const db = dbSnap('C20 확인').byId.get(B.uid);
    okq('C20 DB 는 이름만 바뀌었다(순서는 저장하지 않았다)',
      !!db && db.name === newName && db.editRole === cur.editRole && db.active === cur.active,
      db ? `${db.name}/${db.editRole}/${db.active}` : '행 없음');
  });

  /* ── C21 ▲ 가 스크롤 자리와 포커스를 지킨다 ─────────────────────────── */
  //  ★ 예전에는 uaMove 가 uaApply() 로 #uaList 를 통째로 다시 만들고, 맨 위로 튄 스크롤과 사라진 버튼을
  //    손으로 되돌렸다(2026-09-10). 2026-09-14 부터는 **다시 만들지 않는다** — 이웃 행 노드를 한 칸
  //    옮길 뿐이라 스크롤도 포커스도 브라우저가 그대로 들고 있다(되돌릴 것이 없다).
  //    이 케이스는 그 결과를 실제 클릭으로 본다: 자리가 그대로인가 · 포커스가 남았는가 ·
  //    **누르던 버튼 노드가 그대로 살아 있는가**(살아 있지 않다면 목록을 다시 만든 것이다).
  //  ★ 2026-09-14(W1) 정정 — 이 넷 중 **판별력을 지는 것은 markKept 하나**다. 렌더가 보던 자리와 쥔
  //    컨트롤을 되돌리게 된 지금(uaRender), uaMove 가 다시 uaApply() 를 부르더라도 스크롤과 포커스는
  //    **되돌려져서** 그대로처럼 보이기 때문이다. 노드 자신에 붙인 표(tcMark)만이 '다시 만들었는가'를
  //    가른다 — 앞의 셋은 그대로 두되(사용자가 보는 결과다) 이 한 줄이 계약의 뼈대라는 것을 적어 둔다.
  await runCase('C21', '순서 편집 ▲ — 스크롤 자리와 포커스가 유지된다', async () => {
    if (!okq('C21 「순서 편집」 진입', !!(await orderOn()))) return;
    let measured = false;
    try {
      //  아래로 굴린 뒤, **그 화면에 온전히 보이는 마지막 행**을 고른다. 안 보이는 행을 고르면
      //  focus() 가 스스로 스크롤을 옮겨(브라우저 기본 동작) '자리를 지켰나' 를 물을 수 없다.
      const pick = await evj(`JSON.stringify((function(){
        var l = document.getElementById('uaList'); if(!l) return null;
        l.scrollTop = 600;
        var lr = l.getBoundingClientRect(), lines = l.querySelectorAll('.mba-line'), best = '';
        for(var i=0;i<lines.length;i++){
          var r = lines[i].getBoundingClientRect();
          if(r.top >= lr.top && r.bottom <= lr.bottom){
            var b = lines[i].querySelector('[data-uop="up"]');
            if(b && !b.disabled) best = String(b.dataset.uid || '');
          }
        }
        return { top: l.scrollTop, max: l.scrollHeight - l.clientHeight, rows: lines.length, uid: best };
      })())`);
      if (!pick || pick.max <= 0 || pick.top <= 0 || !pick.uid) {
        skip('C21', `#uaList 를 굴릴 수 없거나 보이는 행이 없다(max=${pick ? pick.max : '?'} top=${pick ? pick.top : '?'} uid=${pick ? pick.uid : '?'}) — 창이 작아 이 결함을 재현할 수 없다`);
        return;
      }
      okq('C21 목록을 아래로 굴렸다', pick.top > 0, `scrollTop=${pick.top} / max=${pick.max} / 행 ${pick.rows}`);
      //  uid 는 숫자 문자열이라(data-uid) 셀렉터에 그대로 끼워도 이스케이프가 낄 자리가 없다.
      const tUid = String(pick.uid).replace(/[^0-9]/g, '');
      //  ★ 누른 버튼에 표를 하나 붙여 둔다 — 목록을 다시 만들었다면 그 노드가 버려져 표도 함께 사라진다.
      //    (data-* 이므로 시험이 붙였다는 사실이 화면 어디에도 드러나지 않는다)
      //  ★ focus() 를 먼저 부르는 이유(2026-09-14): 사람이 마우스로 누르면 브라우저가 **누르는 순간
      //    그 버튼에 포커스를 준다.** 그런데 JS 의 el.click() 은 이벤트만 쏘고 포커스는 옮기지 않는다.
      //    옛 코드는 목록을 통째로 다시 그린 뒤 focus() 로 **되돌려** 놓았기에 이 차이가 가려졌고,
      //    지금은 노드를 안 버리고 그대로 두므로 '지킬 포커스'가 애초에 없으면 지킬 것도 없다.
      //    그래서 실제 클릭과 같은 순서(포커스 → 누름)로 맞춘다 — 그래야 이 케이스가 재는 것이
      //    '코드가 포커스를 도로 넣어 주나' 가 아니라 '노드를 안 버려서 포커스가 그대로 남나' 가 된다.
      //    위에서 **화면에 온전히 보이는 행**만 고르므로 focus() 가 스크롤을 옮기지 않는다.
      const clicked = await ev(`(function(){
        var b=document.querySelector('#uaList [data-uop="up"][data-uid="${tUid}"]');
        if(!b || b.disabled) return false; b.dataset.tcMark='1'; b.focus(); b.click(); return true;})()`);
      if (!okq('C21 보이는 아래쪽 행의 ▲ 를 눌렀다', clicked === true, `uid=${pick.uid}`)) return;
      await sleep(150);
      const st = await evj(`JSON.stringify((function(){
        var l = document.getElementById('uaList'), a = document.activeElement;
        var b = document.querySelector('#uaList [data-uop="up"][data-uid="${tUid}"]');
        return { top: l ? l.scrollTop : -1,
                 uop: (a && a.dataset) ? String(a.dataset.uop || '') : '',
                 uid: (a && a.dataset) ? String(a.dataset.uid || '') : '',
                 markKept: !!(b && b.dataset && b.dataset.tcMark === '1'),
                 inList: !!(l && a && l.contains(a)) };
      })())`);
      okq('C21 스크롤이 맨 위로 튀지 않았다', st.top > 0, `scrollTop=${st.top}`);
      okq('C21 스크롤 자리가 그대로다(±2px)', Math.abs(st.top - pick.top) <= 2, `${pick.top} → ${st.top}`);
      okq('C21 목록을 다시 만들지 않았다(누르던 버튼 노드가 그대로다)', st.markKept === true, JSON.stringify(st));
      okq('C21 포커스가 옮긴 행의 ▲▼ 에 남는다(body 로 떨어지지 않는다)',
        st.inList === true && (st.uop === 'up' || st.uop === 'down') && st.uid === String(pick.uid),
        JSON.stringify(st));
      measured = true;
    } finally {
      //  ★ 저장하지 않는다 — [취소]가 이동을 되돌린다(이 케이스는 DB 를 건드리지 않는다).
      await orderCancel();
    }
    if (measured) {
      const nulls = dbSnap('C21 확인').users.filter((u) => u.active && u.sort === null).length;
      okq('C21 DB 는 손대지 않았다(활성 sort_order NULL 0)', nulls === 0, `실제 ${nulls}`);
    }
  });

  /* ── C06 퇴사 ───────────────────────────────────────────────────────── */
  await runCase('C06', '퇴사(대상: admin 인 zzU)', async () => {
    //  ★ 화면 경로 먼저 본다(2026-09-10): 행에는 [편집]뿐이고, 퇴사는 폼을 연 뒤 하단 왼쪽 버튼이다.
    //    쓰기 자체는 아래 send 가 호스트 계약으로 판정한다 — 여기서 보는 것은 '버튼이 어디에 어떤 모습으로 서는가'다.
    await ev(`userEdOpen(${B.uid})`);
    await sleep(80);
    {
      const s0 = await pstate();
      const p = await edActive();
      okq('C06 편집 폼이 열렸다', s0.ueOpen === true);
      okq('C06 폼 하단에 [퇴사 처리]가 선다(danger · uop=off · 대상 uid)',
        !!p.act && p.act.hidden === false && p.act.uop === 'off' && p.act.uid === String(B.uid)
          && p.act.text === '퇴사 처리' && p.act.danger === true, JSON.stringify(p.act));
      okq('C06 행에는 퇴사·복구 버튼이 없다(자리는 하나여야 한다)', p.rowOff === 0, `실제 ${p.rowOff}개`);
    }
    await ev(`closeModal('#userEditModal')`);
    await sleep(80);
    const rep = await send({ cmd: 'setUserActive', userId: B.uid, active: false });
    if (!okq('C06 퇴사 성공 회신', rep.ok, rep.msg)) return;
    const ms = await members();
    okq('C06 기본 명부에서 사라짐', !ms.some((m) => m.uid === B.uid));
    const db = dbSnap('C06 확인').byId.get(B.uid);
    okq('C06 행은 남고 is_active=0(§3.3)', !!db && db.active === false, db ? String(db.active) : '행이 사라졌다');
    const n = Number(sql(`SELECT COUNT(*) FROM app_user WHERE edit_role='admin' AND is_active=1`, { what: 'C06 admin 수' })[0][0]);
    okq(`C06 활성 admin 이 시작 값(${ADMIN0})으로 돌아왔다`, n === ADMIN0, `실제 ${n}`);
    await setInactiveView(true);
    const ms2 = await members();
    okq('C06 「퇴사자 보기」 재조회에서 보임', ms2.some((m) => m.uid === B.uid));
    //  기대값 갱신은 없다 — B 는 zzU 라 I4 대상이 아니다.
  });

  /* ── C15 순서 저장은 목록 **밖**을 건드리지 않는다(§7-1a 는 복구 쪽에서 닫힌다) ──── */
  //  ★★ 2026-09-10 이 케이스는 '보고만' 하던 자리에서 **판정**으로 올라섰고,
  //     2026-09-11 적대 검토(R3)에서 **판정의 방향이 뒤집혔다**.
  //    옛 동작: 「퇴사자 보기」를 끈 채 순서를 저장하면 퇴사자는 목록에 없어 옛 숫자를 그대로 들고 남았고,
  //             복구하면 그 숫자가 새 서열 사이에 끼어들었다(§7-1a).
  //    2026-09-10~11(R1) 판: 그 비우기를 **저장 쪽**에 두었다 — 목록 밖이면 sort_order=NULL.
  //             그런데 낡은 명부 판정(COUNT)과 재작성(CASE) 사이에 남이 그 퇴사자를 복구하면, 그 사람은
  //             그 순간 **활성**이라 비우기 갈래(is_active=0)를 빠져나가 옛 숫자를 지켰다 — 구멍이 남았다.
  //    지금(R3): 비우는 **시점**이 '저장할 때' 가 아니라 **'돌아올 때'** 다(USER-ADMIN §11-29).
  //             그래서 이 케이스가 보는 것은 뒤집힌 셋이다:
  //             ① 목록 밖 퇴사자의 서열은 **그대로다**(저장은 받은 목록만 쓴다)
  //             ② 활성 서열은 받은 순서대로 10·20·30… 으로 다시 써졌다
  //             ③ 그 옛 숫자가 활성 숫자와 **겹칠 수 있다** — 그래서 복구(C07)가 비워야 한다(그쪽이 판정한다).
  await runCase('C15', '순서 저장은 목록 밖 사람의 서열을 건드리지 않는다(비우기는 복구의 몫 · §11-29)', async () => {
    const beforeRow = dbSnap('C15 전').byId.get(B.uid);
    await setInactiveView(false);   // 퇴사자를 감춘 채 저장하는 것이 바로 그 구멍의 조건이다
    await ev(`(function(){var b=document.getElementById('uaOrderEdit'); if(b) b.click(); return 1;})()`);
    await waitPage((x) => x.order === true, { timeout: 8000 });
    const b0 = await pstate();
    await ev(`(function(){var b=document.getElementById('uaOrderSave'); if(b) b.click(); return 1;})()`);
    const sv = await waitPage((x) => x.r > b0.r, { timeout: 15000 });
    if (!okq('C15 「순서 저장」 회신 도착', !!sv)) return;
    const rep = await evj(`JSON.stringify(__ua.replies[__ua.replies.length-1])`);
    if (!okq('C15 순서 저장 성공', rep.ok === true, rep.msg)) return;
    await waitPage((x) => x.a > b0.a, { timeout: 10000 });
    await waitPage((x) => !x.saving && !x.order, { timeout: 10000 });

    const snap = dbSnap('C15 확인');
    const after = snap.byId.get(B.uid);
    const actives = snap.users.filter((u) => u.active && u.sort !== null).map((u) => u.sort);
    note(`C15 퇴사자(uid=${B.uid}) sort_order ${beforeRow ? beforeRow.sort : '?'} → ${after ? String(after.sort) : '?'} ` +
      `(활성 범위 ${Math.min(...actives)}~${Math.max(...actives)})`);
    //  ① 목록 밖(퇴사자 보기 OFF 라 빠져 있었다)이라 **아무도 건드리지 않았다**.
    //     저장의 WHERE 는 받은 PK 들뿐이다 — 이 사람은 그 안에 없었다.
    okq('C15 퇴사자의 서열이 그대로다(저장은 받은 목록만 쓴다 · §11-29)',
      !!after && !!beforeRow && after.sort === beforeRow.sort,
      `전 ${beforeRow ? String(beforeRow.sort) : '?'} / 후 ${after ? String(after.sort) : '행 없음'}`);
    //  ② 활성 서열은 받은 순서대로 10·20·30… 으로 전량 재작성됐다(그 축이 이 저장의 계약이다).
    const sortedActives = [...actives].sort((x, y) => x - y);
    okq('C15 활성 서열이 10 간격으로 다시 써졌다',
      sortedActives.length > 0 && sortedActives.every((v, i) => v === (i + 1) * 10),
      `실제 [${sortedActives.join(',')}]`);
    //  ③ 그 옛 숫자는 활성 숫자와 **겹칠 수 있다** — 이 판은 그것을 막지 않는다(막는 자리는 복구다).
    //     겹쳤는지 여부는 판정이 아니라 기록이다: 겹쳤다면 C07 의 비우기가 정확히 그 사고를 막아 준다.
    note(`C15 퇴사자의 옛 숫자 ${after ? String(after.sort) : '?'} 는 활성 서열과 ` +
      `${after && after.sort !== null && actives.includes(after.sort) ? '겹친다' : '겹치지 않는다'} — ` +
      '어느 쪽이든 복구(C07)가 비운다');

    //  ★ I2 의 예외 집합: 순서 저장이 **받은 목록 전원**에 숫자를 줬으므로 예외는 지금 0 이다.
    //    퇴사자 B 는 여전히 숫자를 들고 있지만 **비활성**이라 I2(활성만 본다)의 대상이 아니다.
    //    B 가 예외가 되는 시점은 C07 이 그를 **활성 + NULL** 로 되살리는 순간이다(거기서 다시 넣는다).
    pendingOrder.clear();
    syncExpect(snap);
    note('I4 기대값 재기준: 순서 저장이 받은 목록 전원을 다시 썼다(목록 밖 퇴사자는 옛 숫자를 그대로 지녔다)');
  });

  /* ── C07 복구 ───────────────────────────────────────────────────────── */
  await runCase('C07', '복구', async () => {
    await setInactiveView(true);
    //  ★ 같은 버튼이 퇴사자에게는 [복구]로 선다 — danger 를 벗는다(되돌리기는 파괴적이지 않다).
    await ev(`userEdOpen(${B.uid})`);
    await sleep(80);
    {
      const p = await edActive();
      okq('C07 폼 하단이 [복구]로 바뀐다(uop=on · danger 없음)',
        !!p.act && p.act.hidden === false && p.act.uop === 'on' && p.act.uid === String(B.uid)
          && p.act.text === '복구' && p.act.danger === false, JSON.stringify(p.act));
      okq('C07 행에는 여전히 퇴사·복구 버튼이 없다', p.rowOff === 0, `실제 ${p.rowOff}개`);
    }
    await ev(`closeModal('#userEditModal')`);
    await sleep(80);
    const beforeSort = dbSnap('C07 전').byId.get(B.uid);
    const rep = await send({ cmd: 'setUserActive', userId: B.uid, active: true });
    if (!okq('C07 복구 성공 회신', rep.ok, rep.msg)) return;
    const snap = dbSnap('C07 확인');
    const db = snap.byId.get(B.uid);
    okq('C07 DB is_active=1', !!db && db.active === true, db ? String(db.active) : '행 없음');
    //  ★ 2026-09-11 적대 검토(R3) — **복구가 서열을 비운다**(USER-ADMIN §7-1a · §11-29).
    //    C15 에서 이 사람은 옛 숫자를 그대로 들고 있었다. 그 숫자를 들고 돌아오면 활성 서열
    //    (10·20·30…) 사이에 끼어든다 — 그래서 돌아오는 그 문장이 sort_order 를 NULL 로 만든다.
    note(`C07 복구 전 sort_order ${beforeSort ? String(beforeSort.sort) : '?'} → 후 ${db ? String(db.sort) : '?'}`);
    okq('C07 복구가 서열을 비웠다(sort_order = NULL · §11-29)', !!db && db.sort === null,
      db ? String(db.sort) : '행 없음');
    const ms = await members();
    okq('C07 명부 복귀', ms.some((m) => m.uid === B.uid));
    await setInactiveView(false);
    const ms2 = await members();
    okq('C07 「퇴사자 보기」를 꺼도 보인다(다시 활성이므로)', ms2.some((m) => m.uid === B.uid));
    //  ★ NULL 은 명부 ORDER BY 에서 맨 뒤다(§5.3) — 복구한 사람은 **끼어들지 않고 맨 뒤**에 선다.
    //    '마지막 한 명' 이 아니라 '꼬리 뭉치(숫자 없는 사람들)' 로 본다 — 그 안의 순서는 이름이 정한다.
    const firstNull = ms2.findIndex((m) => m.sort == null);
    const bIdx = ms2.findIndex((m) => m.uid === B.uid);
    okq('C07 서열 없는 사람은 숫자 있는 사람보다 **뒤**에 온다(NULL = 맨 뒤)',
      firstNull < 0 || ms2.slice(firstNull).every((m) => m.sort == null),
      `첫 NULL 자리 ${firstNull} / 명부 ${ms2.length}명`);
    okq('C07 복구한 사람이 그 꼬리 뭉치 안에 있다(끼어들지 않았다)',
      bIdx >= 0 && firstNull >= 0 && bIdx >= firstNull, `복구자 자리 ${bIdx} / 첫 NULL ${firstNull}`);
    //  ★ I2 예외: 지금 이 사람은 **활성 + NULL** 이다. 결함이 아니라 §7-1a 가 의도한 상태이고,
    //    다음 순서 저장이 숫자를 준다(관리자가 그때 한 번 끌어올리면 끝난다).
    pendingOrder.add(B.uid);
    note('I2 예외 추가: 복구한 사람은 서열이 비어 있다(다음 순서 저장이 숫자를 준다)');
  });

  /* ── C09 잠금 방지① 자기 퇴사 ───────────────────────────────────────── */
  await runCase('C09', '잠금 방지① 자기 계정 퇴사 거부', async () => {
    const rep = await send({ cmd: 'setUserActive', userId: meRow.uid, active: false });
    okq('C09 거부됐다', rep.ok === false, `ok=${rep.ok}`);
    okq('C09 거부 문구가 §4.4-1 그대로', rep.msg === '자기 계정은 퇴사 처리할 수 없습니다.', JSON.stringify(rep.msg));
    const db = dbSnap('C09 확인').byId.get(meRow.uid);
    okq('C09 DB 불변(본인 활성 유지)', !!db && db.active === true && db.editRole === 'admin',
      db ? `${db.editRole}/${db.active}` : '행 없음');
  });

  /* ── C10 잠금 방지② 자기 권한 변경 ──────────────────────────────────── */
  await runCase('C10', '잠금 방지② 자기 권한 변경 거부(admin→editor)', async () => {
    const me = dbSnap('C10 전').byId.get(meRow.uid);
    const rep = await send({
      cmd: 'saveUser', userId: meRow.uid, loginId: me.loginId, name: me.name, titleId: me.titleId,
      orgId: me.orgId, viewScope: me.viewScope, editRole: 'editor',
    });
    okq('C10 거부됐다', rep.ok === false, `ok=${rep.ok}`);
    okq('C10 거부 문구가 §4.4-2 그대로',
      rep.msg === '자기 권한은 바꿀 수 없습니다. 다른 관리자가 바꿔야 합니다.', JSON.stringify(rep.msg));
    const db = dbSnap('C10 확인').byId.get(meRow.uid);
    okq('C10 DB 불변(edit_role=admin)', !!db && db.editRole === 'admin', db ? db.editRole : '행 없음');
  });

  /* ── C11 검증 5종 ───────────────────────────────────────────────────── */
  await runCase('C11', '입력 검증 5종(§4.3)', async () => {
    const base = { cmd: 'saveUser', userId: 0, name: 'zz검증', titleId: T1.id, orgId: O1.orgId, viewScope: 'self', editRole: 'viewer' };
    const cases = [
      ['잘못된 ID', { ...base, loginId: 'zz U@x' }, '로그인 ID 는 영문·숫자·._- 만 쓸 수 있습니다.'],
      ['중복 ID(대소문자 무시)', { ...base, loginId: ME.toUpperCase() }, '이미 등록된 ID 입니다.'],
      ['빈 이름', { ...base, loginId: tmpId(), name: '' }, '이름을 입력하세요.'],
      //  v13: 없는 번호로 보낸다(MAX(title_id)+1000 은 어느 행도 아니다).
      ['미등록 직급', { ...base, loginId: tmpId(), titleId: Number(sql(`SELECT COALESCE(MAX(title_id),0)+1000 FROM title_code`, { what: 'C11 없는 직급 번호' })[0][0]) }, '등록되지 않은 직급입니다.'],
      ['도메인 밖 viewScope', { ...base, loginId: tmpId(), viewScope: 'galaxy' }, '열람 범위 값이 올바르지 않습니다.'],
    ];
    const before = dbSnap('C11 전');
    for (const [label, payload, want] of cases) {
      const rep = await send(payload);
      okq(`C11 ${label} 거부`, rep.ok === false, `ok=${rep.ok} msg=${JSON.stringify(rep.msg)}`);
      okq(`C11 ${label} 문구 일치`, rep.msg === want, `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(rep.msg)}`);
    }
    const after = dbSnap('C11 확인');
    okq('C11 다섯 번 모두 DB 불변(행이 늘지 않았다)', after.users.length === before.users.length,
      `${before.users.length} → ${after.users.length}`);
    okq('C11 다섯 번 모두 DB 불변(내용 해시 동일)', idHash(after.users) === idHash(before.users));
  });

  /* ── C12 정수 null 내성(2026-09-10 회귀) ─────────────────────────────── */
  //  ★ 어제 고친 결함: GetInt 가 ValueKind 를 보지 않아 null 에서 예외가 났고, 바깥 catch 가
  //    메시지를 통째로 삼켜 **회신도 로그도 없이** 화면이 '저장 중'으로 굳었다.
  //    그래서 이 케이스의 판정은 값이 아니라 **회신이 오는가** 다.
  const C = { lid: tmpId(), uid: 0 };
  await runCase('C12', '정수 null 내성(orgId:null · userId:null → 회신이 온다)', async () => {
    const rep = await send({
      cmd: 'saveUser', userId: null, loginId: C.lid, name: C.lid, titleId: T1.id,
      orgId: null, viewScope: 'self', editRole: 'viewer',
    });
    okq('C12 회신이 왔다(굳지 않았다)', rep && typeof rep.ok === 'boolean', JSON.stringify(rep));
    okq('C12 저장 성공(null = 없음으로 읽힌다)', rep.ok === true, rep.msg);
    const db = dbSnap('C12 확인').users.find((u) => u.loginId === C.lid);
    if (okq('C12 DB 에 신규 행이 생겼다', !!db)) {
      C.uid = db.uid; madeUids.add(C.uid); pendingOrder.add(C.uid);
      okq('C12 org_id 가 NULL(0 이 아니다)', db.orgId === null, String(db.orgId));
    }
  });

  /* ── C14 재진입 가드 ────────────────────────────────────────────────── */
  await runCase('C14', '재진입 가드(uaSend 연타 → 한 번만 반영)', async () => {
    const idle = await waitPage((x) => !x.saving && !x.busy, { timeout: 12000 });
    if (!okq('C14 시작 시 유휴', !!idle)) return;
    const n1 = A.lid + '_x1', n2 = A.lid + '_x2';
    const mk = (nm) => ({ cmd: 'saveUser', userId: A.uid, loginId: A.lid, name: nm, titleId: T1.id, orgId: null, viewScope: 'self', editRole: 'viewer' });
    //  같은 평가 안에서 연달아 두 번 — 두 번째는 __uaSaving 으로 막혀야 한다.
    await ev(`(uaSend(${JSON.stringify(mk(n1))}), uaSend(${JSON.stringify(mk(n2))}), 1)`);
    const s = await waitPage((x) => x.r > idle.r, { timeout: 15000 });
    if (!okq('C14 회신 도착', !!s)) return;
    await waitPage((x) => x.a > idle.a, { timeout: 10000 });
    await waitPage((x) => !x.saving, { timeout: 8000 });
    await sleep(1200);   // 두 번째가 늦게 새어 나오는지 본다(늦은 회신이 있으면 여기서 잡힌다)
    const fin = await pstate();
    okq('C14 회신은 정확히 1건', fin.r - idle.r === 1, `실제 ${fin.r - idle.r}건`);
    const db = dbSnap('C14 확인').byId.get(A.uid);
    okq('C14 DB 에는 첫 번째만 반영', !!db && db.name === n1, db ? db.name : '행 없음');
    okq('C14 두 번째(막힌 쪽)는 반영되지 않았다', !!db && db.name !== n2, db ? db.name : '');
  });

  /* ── C13 비관리자 뷰 ────────────────────────────────────────────────── */
  //  ★★ 이 케이스만 **로그인 계정의 권한을 실제로 내린다.** 복원 실패는 사람이 DB 로 가야 푸는
  //    상태를 남기므로(판번호 사고와 같은 규율), finally 에서 반드시 되돌리고 **읽어서 확인**한다.
  await runCase('C13', '비관리자 뷰(진입 버튼은 공개 문 + 편집 화면은 거절 한 줄 + 관문 거부)', async () => {
    const admins = Number(sql(`SELECT COUNT(*) FROM app_user WHERE edit_role='admin' AND is_active=1`, { what: 'C13 전 admin 수' })[0][0]);
    if (admins < 2) {
      skip('C13', `활성 admin 이 ${admins}명뿐이라 ${ME} 를 내리면 관리자가 0이 된다 — 앞 케이스(C05/C07)가 깨졌다는 뜻`);
      return;
    }
    let restored = false;
    try {
      sql(`UPDATE app_user SET edit_role='editor' WHERE login_id=${esc(ME)}`,
        { readOnly: false, idempotent: true, what: 'C13 권한 강등' });
      //  I4 기대값도 함께 내린다 — 이건 **시험이 일부러 낸 변경**이라 불변식이 눈감을 자리가 아니다.
      const e = expect.get(meRow.uid); if (e) e[5] = 'editor';

      //  ① 진입 버튼은 **그대로 서 있다**(2026-09-18 사용자 결정 · 문은 공개, 방은 호스트가 지킨다).
      //    권한 회신을 다시 받아도 문은 사라지지 않고, 그 줄의 자식도 보기+편집 둘 그대로다.
      await ev(`(typeof closeModal === 'function' && closeModal('#userAdminModal'), 1)`);
      //  ★ 단계 B 셋째 걸음: 사용자 정보는 메인 창 몫이다(관리 창에서 loadUserPerm 을 부르면 예외로 C13 이 여기서 끝났다).
      await mainLoadUserPerm();
      const gs = (await mainWaitPage((x) => x.hasUserInfo && x.entryBtn === true, { timeout: 15000 })) || (await mainState());
      //  ★ J5(2026-10-02) — 사용자 정보의 구성원 줄은 없다(관리자든 아니든). 그 사실이 권한 회신 뒤에도 그대로인지 본다.
      okq('C13 「사용자 정보」에 구성원 입구가 없다(J5 — 비관리자 회신 뒤에도)', gs.hasUserInfo === true && gs.entryBtn === true,
        gs.entryBtn === true ? '' : '#usUserAdmin/#usMembers 가 되살아났다 — J5 로 없앤 입구다');
      okq('C13 구성원 줄(#usMemberBtns)이 없다(J5)', gs.memberRowKids === 0, `자식 ${gs.memberRowKids}개 — 0 이어야 한다`);

      //  ② 그 문을 실제로 드러간다(문이 공개라도 방은 호스트가 지킨다).
      //     호스트가 admin:false 로 답하므로 컨트롤이 하나도 만들어지지 않아야 한다.
      await ev(`openUserAdmin()`);
      const s2 = await waitPage((x) => x.uaOpen && !x.busy, { timeout: 20000 });
      if (!okq('C13 비관리자로 「구성원 편집」 화면이 열림(진입 시도는 된다)', !!s2)) return;
      okq('C13 __uaAdmin = false', s2.admin === false, String(s2.admin));
      okq('C13 편집 화면에 컨트롤 DOM 부재(.mba-line 0 · §5)', s2.lines === 0, `실제 ${s2.lines}`);
      okq('C13 관리자 막대도 비어 있다(#uaAdmin button 0)', s2.barBtns === 0, `실제 ${s2.barBtns}`);
      //  ③ 편집 폼에도 닿을 수 없다 — userEdOpen 이 __uaAdmin 을 먼저 본다.
      await ev(`userEdOpen(${A.uid})`);
      await sleep(200);
      const s3 = await pstate();
      okq('C13 편집 폼에 닿을 수 없다(#userEditModal 안 열림)', s3.ueOpen === false, String(s3.ueOpen));

      const rep = await send({
        cmd: 'saveUser', userId: A.uid, loginId: A.lid, name: A.lid + '_nope', titleId: T1.id,
        orgId: null, viewScope: 'self', editRole: 'viewer',
      });
      okq('C13 쓰기 거부', rep.ok === false, `ok=${rep.ok}`);
      okq('C13 거부 문구가 관문 문장 그대로',
        rep.msg === '직원 정보는 관리자만 고칠 수 있습니다.', JSON.stringify(rep.msg));
      const db = dbSnap('C13 확인').byId.get(A.uid);
      okq('C13 DB 불변(이름이 바뀌지 않았다)', !!db && db.name !== A.lid + '_nope', db ? db.name : '행 없음');
    } finally {
      //  ★ 어떤 경로로 빠져나가든 되돌린다. 그리고 되돌렸다고 **믿지 않고 읽는다**.
      try { restored = restoreMe(ME); } catch (e) { restored = false; note('C13 복원 중 예외: ' + e.message); }
      const e = expect.get(meRow.uid); if (e) { e[5] = 'admin'; e[6] = true; }
      if (!restored) {
        console.error(`\n★★ [치명] ${ME} 의 관리자 권한을 되돌리지 못했다. 지금 바로 수동 복원하세요:`);
        console.error(`    UPDATE app_user SET edit_role='admin', is_active=1 WHERE login_id='${ME}';\n`);
        ok('C13 로그인 계정 admin 복원', false, '복원 실패 — 위 SQL 로 수동 복원 필요');
        summary();
        process.exit(1);
      }
      okq('C13 로그인 계정 admin 복원 확인(DB 재조회)', true);
      //  화면도 관리자 상태로 되돌려 둔다(다음 사람이 위젯을 그대로 쓸 수 있게).
      //  ★ 진입 버튼도 함께 되살린다 — loadUserPerm 이 다시 admin 을 읽어야 버튼이 돌아온다.
      try {
        //  ★ 단계 B 셋째 걸음: 권한 다시 읽기는 메인 창에서. 관리 창의 구성원 편집은 다시 열어 관리자 회신을 받는다.
        try { await mainLoadUserPerm(); } catch (_) { }
        await ev(`openUserAdmin()`);
        await waitPage((x) => x.uaOpen && !x.busy && x.admin === true && x.entryBtn === true, { timeout: 15000 });
      } catch (_) { }
    }
  });

  /* ── C16 「구성원 보기」는 관리자에게도 순수 보기다(2026-09-10 결정) ──── */
  //  ★ 여기가 이 판의 핵심 계약이다. 관리자로 로그인한 채 보기 화면을 열어 **컨트롤이 0** 인지 본다.
  //    앞의 계약들은 "비관리자에게 없다"였지만, 이제는 "관리자에게도 없다"가 판정 기준이다.
  await runCase('C16', '「구성원 보기」는 관리자에게도 편집 컨트롤이 0', async () => {
    await ev(`(typeof closeModal === 'function' && closeModal('#userAdminModal'), 1)`);
    //  구성원 보기(#membersModal)는 메인 창의 화면이다(ADMIN-WINDOW: 관리 창으로 옮긴 것은 관리 화면뿐). 이 케이스만 메인 창에서 본다.
    const adminCdp = cdp;
    cdp = mainCdp;
    try {
    await ev(INSTALL_JS);
    await ev(`openMembers()`);
    const sv = await waitPage((x) => x.mbOpen && !x.mbBusy && x.mbN > 0, { timeout: 20000 });
    if (!okq('C16 구성원 보기 열림', !!sv)) return;
    okq('C16 명부가 실제로 그려졌다(전제)', sv.mbN > 0, `명부 ${sv.mbN}명`);
    okq('C16 보기 화면에 .mba-line 0(편집 행 구조 없음)', sv.mbLines === 0, `실제 ${sv.mbLines}`);
    okq('C16 보기 화면에 data-uop 버튼 0(편집·퇴사·▲▼ 없음)', sv.mbUops === 0, `실제 ${sv.mbUops}`);
    okq('C16 옛 관리자 막대 자리(#mbAdmin) 자체가 없다', sv.mbHasBar === false, String(sv.mbHasBar));
    //  ★ 그런데 관리자 상태는 여전히 참이다 — 즉 "권한이 없어서 안 보이는 것"이 아니라
    //    "보기 화면에는 원래 없는 것"임을 같은 순간에 확인한다.
    const admin = JSON.parse(await adminCdp.ev(`JSON.stringify({ ua: !!__uaAdmin })`));   // 관리자 상태는 관리 창의 구성원 편집이 받은 회신이다
    okq('C16 같은 순간에 관리자 상태는 참이다(권한 때문이 아니다)', admin.ua === true, String(admin.ua));
    await ev(`(typeof closeModal === 'function' && closeModal('#membersModal'), 1)`);
    } finally { cdp = adminCdp; }
  });

  /* ── 종료 정리 + 전량 대조 ──────────────────────────────────────────── */
  log('── 정리 ──');
  cleanupAll('정상 종료');
  const end = dbSnap('종료 스냅샷');
  const leftU = end.users.filter((u) => isTemp(u.loginId));
  okq('정리: zzU 잔재 0', leftU.length === 0, leftU.map((u) => u.loginId).join(', '));
  okq(`정리: app_user 총원 ${BASE_TOTAL} 복귀`, end.users.length === BASE_TOTAL, `실제 ${end.users.length}`);
  const meEnd = end.users.find((u) => u.loginId === ME);
  okq(`정리: ${ME} admin/활성 복원`, !!meEnd && meEnd.editRole === 'admin' && meEnd.active === true,
    meEnd ? `${meEnd.editRole}/${meEnd.active}` : '행 없음');
  okq(`정리: schema_version ${SCHEMA_V} 불변`, end.schemaVersion === SCHEMA_V, `실제 ${end.schemaVersion}`);
  //  ★ 마지막 관문 — sort_order 까지 포함해 **시작 스냅샷과 전량 대조**. 이 시험은 데이터를 남기지 않는다.
  const h0 = idHash(BASE.users.filter((u) => !isTemp(u.loginId)));
  const h1 = idHash(end.users.filter((u) => !isTemp(u.loginId)));
  if (!okq('정리: 실 직원 89행이 시작과 글자까지 같다(sort_order 포함)', h0 === h1, `${h0} → ${h1}`)) {
    const b = new Map(BASE.users.map((u) => [u.uid, identity(u)]));
    const d = end.users.filter((u) => !isTemp(u.loginId))
      .filter((u) => JSON.stringify(b.get(u.uid)) !== JSON.stringify(identity(u)))
      .slice(0, 6).map((u) => `uid=${u.uid}(${u.loginId}) ${JSON.stringify(b.get(u.uid))} → ${JSON.stringify(identity(u))}`);
    for (const line of d) console.log('        ' + line);
  }

  try { await ev(`(typeof closeModal==='function' && (closeModal('#membersModal'), closeModal('#userAdminModal')), 1)`); } catch (_) { }
  try { await closeAdminWindow(OPT.port, (e) => cdp.ev(e)); } catch (_) { }   // 관리 창을 닫는다(허브 닫기 = 창 닫기)
  cdp.close();
  try { mainCdp.close(); } catch (_) { }
}

/* ────────────────────────────── 8. 요약 ────────────────────────────── */

function summary() {
  const secs = (Date.now() - T0) / 1000;
  const line = '─'.repeat(74);
  console.log('\n' + line);
  console.log(`직원 관리 루프 시험 요약 — 시드 ${OPT.seed} · 소요 ${secs.toFixed(1)}s` +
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
