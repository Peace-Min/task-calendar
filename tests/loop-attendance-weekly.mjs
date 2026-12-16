#!/usr/bin/env node
/* =====================================================================================
 *  tests/loop-attendance-weekly.mjs: 근태 주간보고 **실동작** 루프(docs/ATTENDANCE-PLAN.md §13.5 실제 위젯)
 * -------------------------------------------------------------------------------------
 *  계약 시험(attendance-weekly-web.test.mjs, attendance-host 주간⑫)은 jsdom 과 정적 검사로 규칙을 잠근다. 이 루프는 실제 위젯(Debug, TC_DEBUG_PORT)에 붙어
 *  메인 창 근태 탭의 [주간] 목록과, 따로 뜨는 근태 창(web/attend.html?win=attend)의 주간 모드를 함께 다룬다. loop-attendance.mjs 와 같은 CDP 틀이다.
 *
 *  케이스:
 *    O0   전제: 로그인, conn ok, bootOk, 새 빌드(awOpen, ATTENDWIN_CMD 의 reportWeeklyList), 지난 실행 잔재(tc_attWDraft:*:2099-*, 떠 있는 근태 창) 정리
 *    W1   [일간][주간]: 근태 탭 머리의 [주간]을 누르면 월별 주간보고(#awList, F23)가 보이고 그 달 범위 reportWeeklyList(읽기만)를 성공으로 읽는다. tc_attKind 기억
 *    W2   열기: 메인 창 awOpen(2099-12-07) 이 그 주의 기록을 읽고(reportWeeklyList 하루) attendOpen(kind week). 근태 창이 주간 편집만 보이고
 *         처음 여는 주라 두 가져오기를 한 번 해 둔다(2099 라 기록 없음 안내), 고친 것 없음
 *    W3   편집(결정 14): 진행사항, 차주계획은 자유 글, 과제투입시간은 따로 움직이는 목록([+ 과제 추가], 숫자 칸, 합계), 회의내용, 미리보기(인트라넷 폼 모양) = 조립 글
 *    W4   임시 저장: 2초 안에 tc_attWDraft:<who>:2099-12-07 이 생기고 메인 창 목록에 작성 중으로 보인다
 *    W5   이동: › 는 그 주 기록을 읽어 2099-12-14 를 열고(넘기기 전에 임시 저장), ‹ 로 돌아오면 글이 되살아난다. 주 고르기 달력이 그 달 줄을 보인다
 *    W6   보내기(가로채기, 실제 전송 없음): 과제투입시간 0개는 막고, payload(기간, 제목, 네 칸, resultwork, &nbsp;, hours 구조), 잠금, 연속 클릭 한 번,
 *         실패 회신 흉내 = 공통 안내, 성공 회신 흉내 = 처음 상태(임시 저장은 남음), 저장 알림 흉내 = 임시 저장 지움
 *    W7   창 안 목록: [‹ 목록]이 창 안의 목록(reportWeeklyList)을 보이고 [일간][주간]은 없다. [작성]은 이번 주를 그 자리에서 연다
 *    W6b  과제별 입력(docs/WEEKLY-BLOCKS.md, 2026-11-25): 설정 톱니가 여는 근태 보고 설정 창(docs/ATTEND-SETTINGS.md)의 주간 입력 방식으로 과제별로 바꾸기(기억), 과제 추가와 세 칸, 미리보기의 미처리사항,
 *         가져오기(W7: 기본 지난주, 없음과 꺼진 [전체 가져오기], 캐시에 흉내 기록을 넣고 눌러 과제마다 칸 끝에 붙기, 되돌림), 보내기 흉내 payload 의 notendwork(&nbsp;), 다시 열기와 나누기(awBlkFromSaved),
 *         자유 입력으로 돌아오면 자유 입력 글 그대로
 *    W6d  가져오기 일간 보고(F12): 출처 메뉴로 일간 보고(기억), 기본 주는 편집 중인 주와 › 꺼짐, 2099 주는 없음과 꺼짐, 지난주 일간 캐시에 흉내 줄을 넣고
 *         폼(메모 맨 앞, 같은 줄은 한 번, 시간 합계)과 넣기(진행사항과 시간, 시간은 그 주 합계로 바꾸고 다른 과제는 그대로, F20) 확인, 되돌리고 주간 보고로
 *    W6e  주간 자동 가져오기(docs/ATTEND-SETTINGS.md 7.2): 설정 창 주간 분류에서 미사용을 고르고 처음 여는 주(2099-12-21)를 열면 자유 입력은 빈칸, 과제별은
 *         고정 과제 빈 과제만(지난주 보고를 읽지 않음). 이전 보고를 고르고 2099-12-28 을 열면 지난주(12-21) 주간 보고 읽기 하나만 흉내 기록으로 돌려주고
 *         (읽기 가로채기, DB 에 쓰지 않음) 가져오기 패널 주간 보고와 같은 규칙으로 두 입력 방식에 채운다. 일간 보고로 되돌리고 시험 주로 돌아온다
 *    W8   닫기: 고친 글이 있어도 __winCloseRequest() = close(묻지 않는다), [닫기]면 창이 숨겨지고(0.25.1, 대상은 남는다) 키는 남는다
 *    정리 근태 창 닫기(숨김)와 숨겨 둔 창의 기록기 걷기, 두 창의 2099 주간 임시 저장 키 삭제, 탭과 [일간][주간] 기억, 근태 보고 설정(tc_attSet)과 가져오기 출처 기억 되돌리기, 잔재 0 확인
 *
 *  ★ 실제로 회사에 보내지 않는다(두 겹, loop-attendance 와 같은 방식): 근태 창의 Platform.report.submitWeekly 를 가로채 payload 만 붙잡고,
 *    두 창의 hpost 를 감싸 'netcus' 로 시작하는 명령은 호스트로 넘기지 않고 기록만 한다. 회신은 __netcusResult 를 직접 불러 흉내 낸다.
 *    __reportWeeklySaved 흉내는 근태 창에서만 부른다(DB 에 쓰지 않는다. 임시 저장을 지우는 웹 동작만 본다).
 *  ★ DB 에 쓰지 않는다. 읽는 것은 reportWeeklyList(목록, 2099 주, 지난주)와 reportDailyList(2099 주 7일)뿐이다.
 *  ★ 과제투입시간은 이 계정의 실제 캘린더 과제(payload.projects) 앞의 둘로 만든다. 셋이 안 되면 W3 이후를 판정 불가로 둔다.
 *  ★ 보내기를 가로채므로 시간 줄이 DB 에 남는지는 이 루프가 볼 수 없다. 대신 W7 에서 reportWeeklyList 가 오류 없이 돌아오는지(시간 줄 표를 읽는 질의 포함) 읽기만 확인한다.
 *
 *  실행:
 *    TC_DEBUG_PORT=9222 로 위젯을 로그인된 채 띄운 뒤
 *    node tests/loop-attendance-weekly.mjs [--port=9222] [-v]
 *    종료코드: 0 통과, 1 실패, 2 판정 불가(전제가 안 서서 증명하지 못함, 초록 아님)
 * ===================================================================================== */

const ARG = new Map(process.argv.slice(2).map((a) => {
  const m = /^--?([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? '1'] : [a, '1'];
}));
const OPT = {
  port: Number(ARG.get('port') || process.env.TC_DEBUG_PORT || 9222),
  verbose: ARG.has('verbose') || ARG.has('v'),
};
if (ARG.has('help') || ARG.has('h')) {
  console.log(`사용법: node tests/loop-attendance-weekly.mjs [--port=${OPT.port}] [-v]`);
  process.exit(0);
}
const W = '2099-12-07', W2 = '2099-12-14', WL = '2099-11-30';   // 시험 주(월요일). 지난주 = 11-30
const FAIL_MSG = '처리를 완료하지 못했습니다. 다시 시도해 주세요.';
const nbsp = (t) => t.split('\n').map((l) => { const n = /^ */.exec(l)[0].length; return '&nbsp;'.repeat(n) + l.slice(n); }).join('\n');

//  CDP 틀과 판정 도우미는 loop-attendance.mjs 와 같다(그 파일에서 옮겨 왔다).
const T0 = Date.now();
const el = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vlog = (...a) => { if (OPT.verbose) console.log(el(), '   >', ...a); };

let pass = 0, fail = 0, undecided = 0;
const F = [], UD = [];
const ok = (n, c, d = '') => {
  if (c) { pass++; console.log(`${el()}   ✓ ${n}${d && OPT.verbose ? ' : ' + d : ''}`); return true; }
  fail++; F.push(n + (d ? ' : ' + d : ''));
  console.log(`${el()}   ✗ ${n}${d ? ' : ' + String(d).slice(0, 300) : ''}`); return false;
};
const undecide = (n, d = '') => { undecided++; UD.push(n + (d ? ' : ' + d : '')); console.log(`${el()}   ? ${n}, 판정 불가${d ? ': ' + d : ''}`); };
const note = (m) => console.log(`${el()}   > ${m}`);
const head = (m) => console.log(`\n${el()} [${m}]`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ── 최소 CDP(대상 하나에 붙는다. 대상이 닫히면 기다리던 호출을 바로 실패시킨다) ── */
const isMainUrl = (u) => /tcapp\.local/i.test(u || '') && !/peer(win)?=1/.test(u || '') && !/[?&]win=/.test(u || '');
const isAttendUrl = (u) => /tcapp\.local/i.test(u || '') && /[?&]win=attend\b/.test(u || '');
async function pageTargets() {
  const list = await (await fetch(`http://127.0.0.1:${OPT.port}/json`, { signal: AbortSignal.timeout(4000) })).json();
  return (Array.isArray(list) ? list : []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl);
}
class Cdp {
  #ws = null; #id = 0; #p = new Map();
  closed = false; targetId = '';
  static async attach(t) {
    const c = new Cdp(); c.targetId = t.id;
    const ws = new WebSocket(t.webSocketDebuggerUrl); c.#ws = ws;
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('WS 시간 초과')), 10000);
      ws.addEventListener('open', () => { clearTimeout(to); res(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(to); rej(new Error('WS 실패')); }, { once: true });
    });
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.id == null) return;
      const p = c.#p.get(m.id); if (!p) return;
      c.#p.delete(m.id); clearTimeout(p.to);
      m.error ? p.rej(new Error('CDP: ' + m.error.message)) : p.res(m.result);
    });
    ws.addEventListener('close', () => {
      c.closed = true;
      for (const [, p] of c.#p) { clearTimeout(p.to); p.rej(new Error('대상이 닫혔다')); }
      c.#p.clear();
    });
    return c;
  }
  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error('대상이 닫혔다'));
    const id = ++this.#id;
    return new Promise((res, rej) => {
      const to = setTimeout(() => { this.#p.delete(id); rej(new Error('CDP 시간 초과: ' + method)); }, 60000);
      this.#p.set(id, { res, rej, to });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('페이지 JS 예외: ' + String((d.exception && (d.exception.description || d.exception.value)) || d.text));
    }
    return r.result ? r.result.value : undefined;
  }
  J(expr) { return this.ev(`Promise.resolve(${expr}).then(function(v){ return JSON.stringify(v); })`).then((s) => (s == null ? null : JSON.parse(s))); }
  async waitFor(expr, ms, every = 200) {
    const t = Date.now();
    for (;;) {
      let v = false;
      try { v = await this.ev(`!!(${expr})`); } catch (_) { v = false; }
      if (v) return true;
      if (this.closed || Date.now() - t >= ms) return false;
      await sleep(every);
    }
  }
  close() { try { this.#ws.close(); } catch { } }
}

let M = null;   // 메인 창
let A = null;   // 근태 창

async function attendTargets() { try { return (await pageTargets()).filter((x) => isAttendUrl(x.url)); } catch (_) { return []; } }
//  근태 창은 닫으면 없애지 않고 숨겨 두었다가 다시 쓴다(0.25.1, AppWindow ReuseOnClose). 그래서 CDP 대상은 남는다.
//    숨김 = 호스트가 Hide 직전에 __attendWinHidden 을 불러 화면을 비웠다(html.at-idle, ATE.p, AWE.p 없음)이고 문서가 hidden 이다.
const HIDDEN_JS = `(document.visibilityState === 'hidden' && document.documentElement.classList.contains('at-idle') && typeof ATE === 'object' && !ATE.p && typeof AWE === 'object' && !AWE.p)`;
async function isHiddenTarget(t) {
  if (A && !A.closed && A.targetId === t.id) { try { return !!(await A.ev(HIDDEN_JS)); } catch (_) { return false; } }
  let c = null;
  try { c = await Cdp.attach(t); return !!(await c.ev(HIDDEN_JS)); } catch (_) { return false; } finally { if (c) c.close(); }
}
//  보이는(숨기지 않은) 근태 창 대상
async function shownAttendTargets() { const out = []; for (const t of await attendTargets()) if (!(await isHiddenTarget(t))) out.push(t); return out; }
//  근태 창 대상이 뜰 때까지 기다린다. gone 이면 보이는 근태 창이 없어질 때까지(숨겨졌거나 대상이 사라졌다) 기다린다.
async function waitAttendTarget({ timeout = 20000, gone = false } = {}) {
  const t0 = Date.now();
  for (;;) {
    const L = gone ? await shownAttendTargets() : await attendTargets();
    if (gone ? !L.length : L.length) return gone ? true : L[0];
    if (Date.now() - t0 > timeout) return gone ? false : null;
    await sleep(200);
  }
}
//  근태 창에 붙어 주간 편집이 그 주로 열리고 가져오기와 이동이 끝날 때까지 기다린다.
async function attachWeek(mon, timeout = 20000) {
  const t = await waitAttendTarget({ timeout });
  if (!t) return null;
  if (!A || A.closed || A.targetId !== t.id) { if (A) A.close(); A = await Cdp.attach(t); }
  const ready = await A.waitFor(`typeof AWE === 'object' && AWE.mon === ${JSON.stringify(mon)} && !AWE.busy && !AWE.nav && ATW.view === 'wedit'`, timeout);
  return ready ? t : null;
}

/* ── 기록기와 전송 차단(loop-attendance 와 같다. 주간 전송도 붙잡는다) ── */
const INSTALL_M = `(function(){
  if (window.__awLoop) return 'already';
  const R = window.__awLoop = { log: [], blocked: [], orig: { hostRequest: hostRequest, hpost: hpost, submitDaily: Platform.report.submitDaily, submitWeekly: Platform.report.submitWeekly } };
  hostRequest = function(cmd, params, t){
    const p = params || {}, rec = { t: Date.now(), req: cmd, from: p.from, to: p.to, kind: p.payload && p.payload.kind, mon: p.payload && p.payload.mon };
    R.log.push(rec);
    return R.orig.hostRequest(cmd, params, t).then(function(res){ rec.ok = !!(res && res.ok); rec.n = res && Array.isArray(res.rows) ? res.rows.length : null; return res; });
  };
  hpost = function(o){ if (o && /^netcus/i.test(String(o.cmd || ''))) { R.blocked.push(String(o.cmd)); return; } return R.orig.hpost(o); };
  Platform.report.submitDaily = function(){ R.blocked.push('submitDaily(main)'); };
  Platform.report.submitWeekly = function(){ R.blocked.push('submitWeekly(main)'); };
  return 'ok';
})()`;
const UNINSTALL_M = `(function(){
  const R = window.__awLoop; if (!R) return 'none';
  hostRequest = R.orig.hostRequest; hpost = R.orig.hpost; Platform.report.submitDaily = R.orig.submitDaily; Platform.report.submitWeekly = R.orig.submitWeekly;
  delete window.__awLoop; return 'ok';
})()`;
const INSTALL_A = `(function(){
  if (window.__awLoopW) return 'already';
  const R = window.__awLoopW = { posts: [], blocked: [], cap: [], log: [], orig: { hpost: hpost, hostRequest: hostRequest, submitDaily: Platform.report.submitDaily, submitWeekly: Platform.report.submitWeekly } };
  hpost = function(o){ const c = String((o && o.cmd) || ''); R.posts.push({ cmd: c, date: o && o.date, refresh: o && o.refresh });
    if (/^netcus/i.test(c)) { R.blocked.push(c); return; } return R.orig.hpost(o); };   // netcus 명령은 하나도 통과시키지 않는다
  hostRequest = function(cmd, params, t){ const p = params || {}, rec = { req: cmd, from: p.from, to: p.to }; R.log.push(rec);
    if (/^netcus/i.test(String(cmd))) { R.blocked.push(String(cmd)); return Promise.resolve({ ok: false, error: 'loop-blocked' }); }
    return R.orig.hostRequest(cmd, params, t).then(function(res){ rec.ok = !!(res && res.ok); rec.n = res && Array.isArray(res.rows) ? res.rows.length : null; return res; }); };
  Platform.report.submitDaily = function(p){ R.blocked.push('submitDaily'); };
  Platform.report.submitWeekly = function(p){ R.cap.push(JSON.parse(JSON.stringify(p))); };
  return 'ok';
})()`;
const interceptOkA = () => A.ev(`!!window.__awLoopW && Platform.report.submitWeekly !== window.__awLoopW.orig.submitWeekly && hpost !== window.__awLoopW.orig.hpost`);
const markM = () => M.ev('__awLoop.log.length');
const sinceM = (m) => M.J(`__awLoop.log.slice(${Number(m)})`);

/* ── 앱 조작 ── */
const isHealthy = 'conn === "ok" && bootOk === true && !unsaved && !document.getElementById("dsError") && !document.getElementById("dbUnsaved")';
const storedIn = (C, key) => C.J(`(function(){ try { return JSON.parse(localStorage.getItem(${JSON.stringify(key)}) || 'null'); } catch (_) { return 'ERR'; } })()`);
const LOOP_KEYS_JS = `(function(){ const a = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('tc_attWDraft:') === 0 && k.indexOf(':2099-') > 0) a.push(k); } return a; })()`;
const loopKeys = (C) => C.J(LOOP_KEYS_JS);
const dropLoopKeys = (C) => C.ev(`(function(){ const a = ${LOOP_KEYS_JS}; a.forEach(function(k){ localStorage.removeItem(k); });
  if (typeof __awDraftMem !== 'undefined') [...__awDraftMem.keys()].forEach(function(k){ if (k.indexOf(':2099-') > 0) __awDraftMem.delete(k); });
  return a.length; })()`);
const click = (C, id) => C.ev(`(function(){ const b = document.getElementById(${JSON.stringify(id)}); if (!b) return 'none'; if (b.disabled) return 'disabled'; b.click(); return 'ok'; })()`);
const shown = (C, id) => C.ev(`(function(){ const e = document.getElementById(${JSON.stringify(id)}); if (!e || e.classList.contains('hidden')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`);
//  근태 창 안에서 주간 칸을 채운다(모두 실제 처리기, 결정 14). list = { prog:'글', plan:'글', hours:[{name, hours}] }, meet = 회의내용.
//    과제투입시간은 ✕ 로 모두 빼고 [+ 과제 추가] 메뉴로 다시 더한 뒤 숫자 칸에 쓴다.
const setWeek = (list, meet) => A.ev(`(function(){
  let g = 50; while (AWE.hrs.length && g--) document.querySelector('#awHours [data-whx="0"]').click();
  const L = ${JSON.stringify(list)};
  const put = function(id, v){ const t = document.getElementById(id); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
  put('awProg', L.prog); put('awPlan', L.plan);
  //  [+ 과제 추가]는 열어 둔 채 체크로 넣는 패널이다(2026-10-30). 한 번 열고 이어서 체크한 뒤 [닫기]
  if (document.getElementById('awAddMenu').classList.contains('hidden')) document.querySelector('#awEd [data-awadd="hours"]').click();
  for (const b of L.hours) {
    const it = [].find.call(document.querySelectorAll('#awAddList [data-awaddname]'), function(x){ return x.dataset.awaddname === b.name; });
    if (!it || it.getAttribute('aria-checked') === 'true') return 'noitem:' + b.name; it.click();
  }
  document.getElementById('awAddDone').click();
  L.hours.forEach(function(b){ const i = AWE.hrs.indexOf(b.name); const h = document.querySelector('#awHours input[data-wh="' + i + '"]');
    h.value = String(b.hours); h.dispatchEvent(new Event('input', { bubbles: true })); h.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  put('awMeet', ${JSON.stringify(meet)});
  return 'ok'; })()`);
const curWeek = () => A.J(`({ prog: AWE.prog, plan: AWE.plan, hrs: AWE.hrs.slice(), hours: awHoursFor(AWE.hrs, AWE.hours), meet: AWE.meet })`);
//  근태 창을 강제로 닫는다(정리, 전제). window.close() 면 호스트가 숨긴다. 숨겨 둔 창은 페이지가 살아 있으므로
//    이 루프의 기록기(__awLoopW)를 걷어 원래 hpost, hostRequest, submitDaily, submitWeekly 로 되돌린다.
async function forceCloseAttend() {
  for (const t of await attendTargets()) {
    try {
      if (!A || A.closed || A.targetId !== t.id) { if (A) A.close(); A = await Cdp.attach(t); }
      await A.ev(`(function(){ const hid = ${HIDDEN_JS};
        if (!hid) {
          try { AWE.armed = false; AWE.sending = false; clearTimeout(AWE.wd); clearTimeout(AWE.timer); AWE.timer = null; AWE.p = null; } catch (_) {}
          try { ATE.armed = false; ATE.sending = false; clearTimeout(ATE.timer); ATE.timer = null; ATE.p = null; } catch (_) {}
        }
        ${LOOP_KEYS_JS}.forEach(function(k){ localStorage.removeItem(k); });
        const R = window.__awLoopW; if (R) { hpost = R.orig.hpost; hostRequest = R.orig.hostRequest; Platform.report.submitDaily = R.orig.submitDaily; Platform.report.submitWeekly = R.orig.submitWeekly; delete window.__awLoopW; }
        if (!hid) { try { window.close(); } catch (_) {} } return 1; })()`).catch(() => 0);
    } catch (_) { /* 붙지 못했다 */ }
  }
  return await waitAttendTarget({ gone: true, timeout: 8000 });
}

/* ── 본체 ── */
console.log('═'.repeat(74));
console.log(`근태 주간보고 실동작 루프, 포트 ${OPT.port}, 시험 주 ${W}, ${W2}`);
console.log('═'.repeat(74));

let started = false, healthyAtEnd = null, cleaned = null, notReady = false;
let tab0 = 'personal', pcalKey = '', pcalRaw0 = undefined, kind0 = null, formWho = '', formKey = '', form0 = null, srcKey = '', src0 = null;

async function main() {
  let mt;
  try { mt = (await pageTargets()).find((x) => isMainUrl(x.url)); }
  catch (e) { throw new Error(`CDP 에 붙지 못했다(포트 ${OPT.port}). 위젯을 TC_DEBUG_PORT=${OPT.port} 로 띄웠나요? (${e.message})`); }
  if (!mt) throw new Error(`메인 창 page 대상이 없습니다(포트 ${OPT.port})`);
  M = await Cdp.attach(mt);

  /* ── O0 전제 ── */
  head('O0 전제: 로그인, 정상 연결, 새 빌드(주간보고), 지난 실행 잔재 정리');
  if (await M.ev("typeof awOpen !== 'function' || typeof awEdOpen !== 'function' || !ATTENDWIN_CMD.has('reportWeeklyList') || !ATTENDWIN_CMD.has('netcusWeekSubmit') || !document.getElementById('awList')")) {
    notReady = true; undecide('O0 기능 존재', '위젯에 awOpen, #awList, 근태 창 허용 목록의 주간 명령이 없다. 낡은 빌드다(빌드 후 재시작)'); return;
  }
  const user = await M.ev("(typeof currentUser !== 'undefined' && currentUser && currentUser.loginId) || ''");
  if (!user) { notReady = true; undecide('O0 로그인', '위젯이 로그인 상태가 아니다'); return; }
  if (!(await M.waitFor(isHealthy, 30000, 250))) {
    notReady = true; undecide('O0 정상 연결', '시작 상태가 정상이 아니다: ' + JSON.stringify(await M.J('({ conn: conn, bootOk: bootOk, unsaved: unsaved })'))); return;
  }
  ok('O0 로그인, conn ok, bootOk', true, `login=${user}`);
  tab0 = await M.ev('PCAL.tab');
  pcalKey = await M.ev('pcPrefsKey()');
  pcalRaw0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(pcalKey)}); } catch (_) { return null; } })()`);
  kind0 = await M.ev(`(function(){ try { return localStorage.getItem('tc_attKind'); } catch (_) { return null; } })()`);
  //  입력 방식은 근태 보고 설정(tc_attSet:<계정> 의 weekly.form, docs/ATTEND-SETTINGS.md). W2~W6 은 자유 입력으로 보므로 처음엔 자유 입력으로 두고 끝에 저장 통째로 되돌린다
  formWho = await M.ev('rptDraftWho()');
  formKey = 'tc_attSet:' + formWho;
  form0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(formKey)}); } catch (_) { return null; } })()`);
  await M.ev(`(function(){ atsSet('weekly.form', 'free', ${JSON.stringify(formWho)}); atsSet('weekly.auto', 'daily', ${JSON.stringify(formWho)}); return 1; })()`);   // 자동 가져오기도 처음 값(일간 보고, W2 가 본다)
  //  가져오기 출처 기억(tc_awImSrc:<계정>, F12): W6b 는 주간 보고로 보므로 처음엔 주간 보고로 두고 끝에 되돌린다
  srcKey = 'tc_awImSrc:' + (await M.ev('rptDraftWho()'));
  src0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(srcKey)}); } catch (_) { return null; } })()`);
  await M.ev(`(function(){ try { localStorage.setItem(${JSON.stringify(srcKey)}, 'weekly'); } catch (_) {} return 1; })()`);
  vlog('기록기:', await M.ev(INSTALL_M));
  ok('O0 메인 창 netcus 명령 차단(hpost)과 보고서 전송 가로채기 설치', await M.ev(`!!window.__awLoop && hpost !== window.__awLoop.orig.hpost`));
  started = true;
  if ((await attendTargets()).length) {
    if ((await shownAttendTargets()).length) note('근태 창이 떠 있어 닫는다(호스트가 숨긴다)');
    ok('O0 근태 창은 숨김(떠 있던 창은 닫고, 숨겨 둔 창에 남은 기록기는 걷었다)', await forceCloseAttend());
  }
  const left0 = await dropLoopKeys(M);
  if (left0) note(`지난 실행의 2099 주간 임시 저장 키 ${left0}건을 지웠다`);
  ok('O0 잔재 없음(보이는 근태 창 없음, 2099 키 없음)', !(await shownAttendTargets()).length && !(await loopKeys(M)).length);

  /* ── W1 [일간][주간] ── */
  head('W1 [일간][주간]: [주간]을 누르면 주간 목록이 보이고 reportWeeklyList 를 읽는다');
  await M.ev(`(function(){ if (ATT.screen === 'edit' || ATT.screen === 'wedit') { ATT.screen = 'month'; } ATT.kind = 'day'; pcSetTab('attend', { force: true }); return 1; })()`);
  const m1 = await markM();
  //  9e4be87 부터 머리 단추는 [일간][주간][월간] 셋이다(월간 = 취합 화면, 기억하지 않는다)
  //  2026-11-26 부터 [일간][주간][월간]은 상단바 이동 줄(#atKindTop, 개인의 [월간 | 주간] 자리)에 있다. 근태 화면 안의 둘째 줄은 없다
  ok('W1 상단바에 [일간][주간][월간](근태 화면 안에는 없음)', same(await M.J(`[].map.call(document.querySelectorAll('#atKindTop [data-atkind]'), function(b){ return b.textContent; })`), ['일간', '주간', '월간'])
    && (await M.ev(`!!document.getElementById('atKindTop').offsetParent && !document.querySelector('#atMonth [data-atkind], #atMonth .at-bar')`)));
  await M.ev(`(function(){ document.querySelector('#atKindTop [data-atkind="week"]').click(); return 1; })()`);
  const got1 = await M.waitFor(`!AWL.loading && !!AWL.from`, 15000);
  ok('W1 주간 목록이 보이고 달력은 숨김', (await shown(M, 'awList')) && !(await shown(M, 'atMonth')));
  ok('W1 [주간]을 기억한다(tc_attKind)', (await M.ev(`localStorage.getItem('tc_attKind')`)) === 'week');
  const L1 = (await sinceM(m1)).filter((x) => x.req === 'reportWeeklyList');
  ok('W1 reportWeeklyList(그 달, 걸친 주 포함)를 성공으로 읽었다', got1 && L1.some((x) => x.ok === true) && (await M.ev('AWL.err')) === '', JSON.stringify(L1));
  //  F23(2026-11-27): 목록 표 대신 그 달 달력 줄마다 카드(제목, 기간, 상태). 예전 기대: 표 줄 다섯 칸(번호, 제목, 기간, 상태, 날짜)
  ok('W1 카드 = 그 달 달력 줄마다 하나(제목, 기간, 상태)', await M.ev(`(function(){ const c = document.querySelectorAll('#awCards .aw-card'), W = awListMonth().weeks; return c.length === W.length && [].every.call(c, function(x, i){ return x.dataset.awmon === W[i].mon && !!x.querySelector('.aw-ct') && !!x.querySelector('.aw-cp') && !!x.querySelector('.aw-badge'); }); })()`));
  ok('W1 맨 위 이동 줄이 보이고(at-nodate 아님) 제목이 그 달, 보기 단추와 찾기 칸은 없다', await M.ev(`!document.body.classList.contains('at-nodate') && document.getElementById('btnTitle').textContent === atRangeLabel() && !document.getElementById('awFb') && !document.getElementById('awfQ')`));
  ok('W1 목록 아래 안내 줄이 없고 [작성] title 의 규칙 설명도 없다(UI-COPY-AUDIT-1201 2.6), [작성]은 기본 크기 주요 단추(F22)', await M.ev(`(function(){ const b = document.querySelector('#awList [data-awact="new"]'); return !document.querySelector('#awList .aw-lnote') && !!b && !b.classList.contains('sm') && b.classList.contains('primary') && !b.title; })()`));

  /* ── W2 열기 ── */
  head('W2 열기: awOpen(2099-12-07) 이 근태 창을 주간 모드로 연다. 처음 여는 주라 두 가져오기를 해 둔다');
  const m2 = await markM();
  await M.ev(`awOpen(${JSON.stringify(W)}); 1`);
  const t2 = await attachWeek(W, 25000);
  ok('W2 근태 창이 그 주의 주간 편집으로 열렸다', !!t2);
  if (!t2) { notReady = true; undecide('W2 이후', '근태 창에 붙지 못해 나머지를 증명하지 못한다'); return; }
  const L2 = await sinceM(m2);
  ok('W2 메인 창이 그 주 기록을 읽고(reportWeeklyList 하루) attendOpen(kind week)', L2.some((x) => x.req === 'reportWeeklyList' && x.from === W && x.to === W && x.ok) && L2.some((x) => x.req === 'attendOpen' && x.kind === 'week' && x.mon === W && x.ok),
    JSON.stringify(L2.map((x) => [x.req, x.from || x.mon, x.ok])));
  vlog('근태 창 기록기:', await A.ev(INSTALL_A));
  const v2 = await A.J(`({ view: ATW.view, title: document.title, head: document.getElementById('awTitle').textContent, h2: document.getElementById('awHead').textContent, subj: document.getElementById('awSubj').value,
    msg: document.getElementById('awMsg').textContent, msgCls: document.getElementById('awMsg').className, form: AWE.form, oldImp: !!document.getElementById('awImpMsg') || !!document.getElementById('awImpDaily'), dirty: awDirty(),
    back: document.getElementById('awBack').textContent, backIc: !!document.querySelector('#awBack svg.ic'), seg: !!document.querySelector('#awEd [data-atkind]'),
    resetInHead: document.getElementById('awReset').parentElement === document.querySelector('#awEd .at-ed-head') && !!document.querySelector('#awEd .at-ed-head #awWeekBtn') && !!document.querySelector('#awEd .at-ed-head #awSubj') && !document.querySelector('#awEd .aw-meta'), how: !!document.getElementById('awSubjHow') || !!document.getElementById('awStat') || !!document.getElementById('awPvStat') })`);
  ok('W2 주간 편집만 보인다(일간 보고 화면과 목록은 숨김)', (await shown(A, 'awEd')) && !(await shown(A, 'atEd')) && !(await shown(A, 'awList')) && v2.view === 'wedit');
  //  05380e1(11/02) 부터 머리의 기간은 회사 보고 기간 월~토다(payload sdate~edate 와 같다)
  ok('W2 제목 = 월요일이 든 달 기준(12월 둘째주), 머리에 기간(월~토), 문서 제목', v2.subj === '12월 둘째주' && v2.head === '12월 둘째주 (12/7~12/12)' && v2.title === '주간보고 12월 둘째주 (12/7~12/12)', JSON.stringify(v2));
  ok('W2 머리 한 줄 = [‹ 목록](아이콘) | 주간 보고 ‹ [기간 ▾] › 제목, [전체 초기화]도 같은 줄(아래 기간 줄 없음, F8)', v2.back === '목록' && v2.backIc && v2.h2 === '주간 보고' && v2.resetInHead, JSON.stringify({ back: v2.back, h2: v2.h2 }));
  ok('W2 보이는 것을 되풀이하는 안내 글이 없다(제목 기준, 개수, 미리보기 줄 수)', !v2.how);
  ok('W2 처음 여는 주의 가져오기 결과: 바닥은 한 문장(흐린 색), 자유 입력, 옛 가져오기 단추와 패널 안내 없음, 고친 것 없음', v2.msg === '이번 주 일간 보고가 없습니다.' && v2.msgCls === 'at-msg' && v2.form === 'free' && !v2.oldImp && !v2.dirty, JSON.stringify({ msg: v2.msg, form: v2.form }));

  /* ── W3 편집 ── */
  head('W3 편집: 자유 글 두 칸, 과제투입시간 목록(진행사항과 따로), 합계, 회의내용, 미리보기(인트라넷 폼 모양)');
  const P = await A.J('ATW.ctx.projects.map(function(x){ return x.name; })');
  ok('W3 payload 과제 목록 = 메인 창 내 과제 목록', same(P, await M.J('state.categories.map(function(c){ return c.name; })')), JSON.stringify(P.slice(0, 4)));
  if (P.length < 3) { undecide('W3 이후', `이 계정의 캘린더 과제가 ${P.length}개라 블록 셋을 만들 수 없다`); return; }
  const LIST = { prog: `[${P[2]}](~'28/12)\n- 루프 진행 줄\n  - 들여 쓴 줄`, plan: '- 루프 다음 주 계획', hours: [{ name: P[0], hours: 12.5 }, { name: P[1], hours: 3 }] };
  const MEET = '- 루프 회의내용';
  //  보이는 블록만 센다: 같은 창에서 과제별을 쓴 뒤 다시 돌리면 숨은 과제별 영역(#awPa)에 블록이 남아 있다(자유 입력 화면에는 안 보임)
  ok('W3 주간에 과제 블록이 없다(진행사항, 차주계획은 자유 글)', await A.ev(`![].some.call(document.querySelectorAll('#awEd .at-blk'), function(b){ return b.offsetParent !== null; }) && document.getElementById('awProg').tagName === 'TEXTAREA' && document.getElementById('awPlan').tagName === 'TEXTAREA'`));
  ok('W3 칸을 채웠다(자유 글, 과제 추가 메뉴, 시간 칸, 회의내용)', (await setWeek(LIST, MEET)) === 'ok');
  const c3 = await curWeek();
  ok('W3 과제투입시간 = 고른 과제(진행사항 글의 [과제]와 상관없다)', same(c3.hrs, [P[0], P[1]]) && same(c3.hours, { [P[0]]: 12.5, [P[1]]: 3 }), JSON.stringify(c3.hours));
  ok('W3 합계 줄', (await A.ev(`document.getElementById('awHSum').textContent`)) === '합계 15.5시간');
  await A.ev(`(function(){ awPTabSet('pv', false); awPvRender(); return 1; })()`);
  const pv3 = await A.J(`(function(){ const c = awCompose(awCur()); const box = function(k){ const e = document.querySelector('#awNf .nf-box[data-nf="' + k + '"]'); return e ? e.textContent : null; };
    return { ok: box('진행사항') === c.endwork && box('과제투입시간') === c.content && box('차주계획') === c.planwork && box('회의내용') === c.resultwork && box('미처리사항') === '' && box('문제점 및건의사항') === '',
      bg: getComputedStyle(document.getElementById('awNf')).backgroundColor, th: [].map.call(document.querySelectorAll('#awNf th'), function(t){ return t.textContent; }), c: c }; })()`);
  ok('W3 미리보기 칸 = 조립 글(미처리사항, 문제점은 빈칸)', pv3.ok, JSON.stringify(pv3.c));
  ok('W3 미리보기는 흰 바탕(테마와 상관없음)과 인트라넷 항목 여덟', pv3.bg === 'rgb(255, 255, 255)' && pv3.th.length === 8, JSON.stringify(pv3.th));
  ok('W3 진행사항 조립 = 칸의 글 그대로', pv3.c.endwork === LIST.prog);
  ok('W3 과제투입시간 조립(----- 와 합계)', pv3.c.content === `[${P[0]}] : 12.5\n[${P[1]}] : 3\n-----\n합계 : 15.5`);

  /* ── W4 임시 저장 ── */
  head('W4 임시 저장: 2초 안에 키가 생기고 메인 창 목록에 작성 중');
  const KEY = await A.ev(`awDraftKey(${JSON.stringify(W)})`);
  ok('W4 키 이름이 두 창에서 같다(tc_attWDraft:<who>:월요일)', KEY === `tc_attWDraft:${await M.ev('rptDraftWho()')}:${W}`, KEY);
  const got4 = await A.waitFor(`localStorage.getItem(${JSON.stringify(KEY)}) !== null`, 2500, 100);
  const s4 = await storedIn(M, KEY);
  ok('W4 키가 생겼고 값 = {v:3, form free, prog, plan, hrs, hours, meet}', got4 && !!s4 && s4.v === 3 && s4.form === 'free' && s4.prog === LIST.prog && s4.plan === LIST.plan && same(s4.hrs, [P[0], P[1]]) && s4.meet === MEET, JSON.stringify(s4));
  //  목록은 월별(F23, 달은 일간과 같은 ATT.anchor). 2099 주를 보려고 2099년 12월로 옮겨 읽고(읽기만) 본 뒤 원래 달로 되돌린다
  const anc4 = await M.ev(`ATT.anchor || ''`);
  await M.ev(`(function(){ ATT.anchor = '2099-12-01'; awListLoad(); return 1; })()`);
  await M.waitFor(`!AWL.loading && AWL.ym === '2099-12'`, 15000);
  const b4 = await M.J(`(function(){ const r = document.querySelector('#awCards .aw-card[data-awmon="${W}"] .aw-badge'); return r ? { t: r.textContent, draft: r.classList.contains('draft') } : null; })()`);
  await M.ev(`(function(){ ATT.anchor = ${JSON.stringify(String(anc4 || ''))}; awListLoad(); return 1; })()`);
  ok('W4 메인 창 목록(2099년 12월)에 그 주 카드가 작성 중', !!b4 && b4.t === '작성 중' && b4.draft, JSON.stringify(b4));

  /* ── W5 이동 ── */
  head('W5 이동: › 로 다음 주(그 주 기록 읽기), ‹ 로 돌아오면 글이 그대로, 주 고르기 달력');
  ok('W5 › 를 눌렀다', (await click(A, 'awNext')) === 'ok');
  ok('W5 다음 주(2099-12-14)가 같은 창에 열렸다', !!(await attachWeek(W2, 20000)));
  ok('W5 다음 주는 깨끗하다(진행사항, 과제투입시간 없음)', (await A.ev('AWE.prog')) === '' && (await A.ev('AWE.hrs.length')) === 0);
  ok('W5 그 주 기록을 읽었다(reportWeeklyList 하루)', (await A.J('__awLoopW.log')).some((x) => x.req === 'reportWeeklyList' && x.from === W2 && x.to === W2 && x.ok));
  await click(A, 'awPrev');
  ok('W5 ‹ 로 돌아오면 글이 그대로(임시 저장)', !!(await attachWeek(W, 20000)) && same(await curWeek(), c3) && (await A.ev('AWE.meet')) === MEET);
  await click(A, 'awWeekBtn');
  const cal5 = await A.J(`({ open: !document.getElementById('awWCal').classList.contains('hidden'), head: (document.querySelector('#awWCal .aw-cmh b') || {}).textContent,
    rows: [].map.call(document.querySelectorAll('#awWCal tr.aw-cw'), function(r){ return r.dataset.awpick + '|' + r.dataset.awttl + (r.classList.contains('sel') ? '*' : ''); }) })`);
  ok('W5 주 고르기 달력 = 2099년 12월, 월요일 시작 줄, 지금 주 표시', cal5.open && cal5.head === '2099년 12월' && cal5.rows.includes(`${W}|12월 둘째주*`) && cal5.rows[0] === '2099-11-30|12월 첫째주', JSON.stringify(cal5));
  await A.ev(`(function(){ document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 1; })()`);
  ok('W5 Esc 는 달력만 닫는다', (await A.ev(`document.getElementById('awWCal').classList.contains('hidden')`)) && (await shown(A, 'awEd')));

  /* ── W6 보내기(가로채기) ── */
  head('W6 보내기: 실제로 보내지 않고 막기, payload, 잠금, 연속 클릭, 실패와 성공 회신, 저장 알림');
  ok('W6 근태 창 가로채기(submitWeekly)와 netcus 차단(hpost)이 제자리', await interceptOkA());
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  const keep6 = await curWeek();
  await A.ev(`(function(){ let g = 50; while (AWE.hrs.length && g--) document.querySelector('#awHours [data-whx="0"]').click(); return 1; })()`);
  const n6a = await A.ev('__awLoopW.cap.length');
  await click(A, 'awSend'); await sleep(100);
  ok('W6 과제투입시간에 과제가 없으면 보내지 않고 안내', (await A.ev('__awLoopW.cap.length')) === n6a && /과제투입시간에 과제가 없습니다/.test(await A.ev(`document.getElementById('awMsg').textContent`)) && !(await A.ev('AWE.sending')));
  ok('W6 칸을 다시 채웠다', (await setWeek(LIST, MEET)) === 'ok' && same(await curWeek(), keep6));
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  const n6 = await A.ev('__awLoopW.cap.length');
  const r6 = await A.J(`(function(){ const b = document.getElementById('awSend'); b.click(); const busy = { disabled: b.disabled, label: b.textContent, msg: document.getElementById('awMsg').textContent, meet: document.getElementById('awMeet').disabled,
    back: document.getElementById('awBack').disabled, next: document.getElementById('awNext').disabled, sending: AWE.sending }; b.click(); awSubmit(); return busy; })()`);
  //  단추 글자는 그대로 [보고](흐림만), 진행은 안내 줄(docs/UI-SHIFT-FIX-1202.md 2번)
  ok('W6 처리 중 잠금(단추 글자 그대로 보고, 안내 줄 보고하는 중…, 회의내용, 목록, 이동)', r6.disabled && r6.label === '보고' && r6.msg === '보고하는 중…' && r6.meet && r6.back && r6.next && r6.sending, JSON.stringify(r6));
  ok('W6 연속 클릭과 다시 부르기에도 한 번만 붙잡았다', (await A.ev('__awLoopW.cap.length')) === n6 + 1);
  const cap6 = await A.J('__awLoopW.cap[__awLoopW.cap.length - 1]');
  ok('W6 payload kind weekly, 기간(월~토), 제목', !!cap6 && cap6.kind === 'weekly' && cap6.fields.sdate === W && cap6.fields.edate === '2099-12-12' && cap6.fields.subject === '12월 둘째주', JSON.stringify(cap6 && cap6.fields));
  ok('W6 네 칸(endwork, content, planwork, resultwork), 줄 앞 공백은 &nbsp;', !!cap6 && cap6.fields.endwork === nbsp(pv3.c.endwork) && cap6.fields.content === pv3.c.content
    && cap6.fields.planwork === LIST.plan && cap6.fields.resultwork === MEET, JSON.stringify(cap6 && cap6.fields));
  const PK = await A.J('ATW.ctx.projects.slice(0, 2).map(function(x){ return x.key; })');
  const uidOf = (k) => (/^db-([0-9a-fA-F-]{36})$/.exec(k || '') || [])[1] || '';
  //  구조 22: 줄마다 과제 id(catUid = 캘린더 과제 키)도 싣는다(공식 과제 이관의 열쇠)
  ok('W6 hours 구조 = 과제투입시간(이름, 과제 id, 공식 과제 uid, 시간)', !!cap6 && PK.every((k) => !!k) && same(cap6.hours, [{ name: P[0], catUid: PK[0], projectUid: uidOf(PK[0]), hours: 12.5 }, { name: P[1], catUid: PK[1], projectUid: uidOf(PK[1]), hours: 3 }]), JSON.stringify(cap6 && cap6.hours));
  ok('W6 netcus 명령은 하나도 호스트로 나가지 않았다(두 창)', same(await A.J('__awLoopW.blocked'), []) && same(await M.J('__awLoop.blocked'), []));
  ok('W6 보내는 중에는 창 닫기 요청 = busy', (await A.ev('window.__winCloseRequest()')) === 'busy');
  await A.ev(`window.__netcusResult(false, '시험 실패 회신(루프)'); 1`);
  await sleep(200);
  const f6 = await A.J(`({ msg: document.getElementById('awMsg').textContent, title: document.getElementById('awMsg').title, send: document.getElementById('awSend').disabled, sending: AWE.sending })`);
  ok('W6 실패 회신 흉내 = 공통 안내(원래 문구는 title), 잠금 풀림', f6.msg === FAIL_MSG && f6.title === '시험 실패 회신(루프)' && !f6.send && !f6.sending, JSON.stringify(f6));
  ok('W6 실패해도 임시 저장이 남는다', !!(await storedIn(M, KEY)));
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  await click(A, 'awSend'); await sleep(150);
  await A.ev(`window.__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.(루프, 실제 전송 아님)'); 1`);
  await sleep(200);
  ok('W6 성공 회신 흉내 = 창은 남고 고친 것 없음, 임시 저장은 아직 남는다(DB 저장 알림 전)', (await shownAttendTargets()).length === 1 && !(await A.ev('awDirty()')) && !!(await storedIn(M, KEY)));
  //  2026-11-16 결함 고침: 보낸 모양({sig, s})을 기억해 DB 저장 알림 전에는 그 모양의 임시 저장을 지우지 않는다(그 사이 다시 열면 처음 여는 주로 열리던 결함)
  ok('W6 보낸 모양을 기억한다(__awSentSig 의 {sig, s}, awSentKeep), 임시 저장 쓰기를 다시 불러도 남는다', await A.ev(`(function(){ const x = __awSentSig.get(${JSON.stringify(W)}); if (!x || typeof x.sig !== 'string' || !x.s || x.sig !== awSig(awCur()) || !awSentKeep(${JSON.stringify(W)})) return false;
    awDraftFlushNow(); return localStorage.getItem(${JSON.stringify(KEY)}) !== null; })()`));
  await A.ev(`window.__reportWeeklySaved({ periodStart: ${JSON.stringify(W)} }); 1`);
  await sleep(200);
  ok('W6 저장 알림 흉내 = 보낸 모양 그대로인 임시 저장을 지웠다, 작성한 시각', (await storedIn(M, KEY)) === null && /^작성한 시각 /.test(await A.ev(`document.getElementById('awSent').textContent`)));

  /* ── W6b 과제별 입력(docs/WEEKLY-BLOCKS.md) ── */
  head('W6b 과제별: 설정 톱니로 바꾸기, 과제 추가와 세 칸, 전체 가져오기, 보내기 흉내의 notendwork, 다시 열기와 나누기, 자유 입력으로 돌아오기');
  const free6b = await curWeek();
  const g6 = await A.J(`(function(){ const g = document.getElementById('awGear'); g.click(); const ov = document.getElementById('atsModal'); const open = isOverlayOpen(ov);
    const tab = (document.querySelector('#atsTabs .ats-t.on') || {}).dataset;
    const items = [].map.call(document.querySelectorAll('#atsPane [data-atskey="weekly.form"]'), function(b){ return b.textContent + ':' + b.getAttribute('aria-checked'); });
    document.querySelector('#atsPane [data-atskey="weekly.form"][data-atsval="blk"]').click();
    closeModal(ov);
    return { open: open, tab: tab ? tab.atstab : '', items: items, closed: !isOverlayOpen(ov), form: AWE.form, mem: atsGet('weekly.form', awWho()),
      blkShown: !document.getElementById('awPa').classList.contains('hidden'), freeHidden: document.getElementById('awScroll').classList.contains('hidden'),
      tabs: [].map.call(document.querySelectorAll('#awPanel [data-awtab]'), function(b){ return b.textContent; }) }; })()`);
  ok('W6b 설정 톱니가 근태 보고 설정 창을 주간 분류로 열고(입력 방식 두 선택지, 지금 방식 표시) 과제별을 고르면 바로 바뀌고 기억한다, 창은 닫힌다', g6.open && g6.tab === 'weekly' && same(g6.items, ['자유 입력:true', '과제별:false']) && g6.closed && g6.form === 'blk' && g6.mem === 'blk', JSON.stringify(g6));
  //  닫히는 애니메이션이 끝날 때까지 뒤 화면은 커서를 받지 않는다(머리 글 칸 검사가 그 틈에 들면 실패한다)
  await A.waitFor(`!document.getElementById('atsModal').classList.contains('closing') && !(document.activeElement && document.activeElement.closest('#atsModal'))`, 3000);
  ok('W6b 과제별 화면이 보이고 자유 입력 칸은 숨김, 오른쪽 탭은 그대로', g6.blkShown && g6.freeHidden && same(g6.tabs, ['미리보기', '가져오기']));
  //  처음 여는 주의 과제별 상태(W8)는 W2 의 자동 채움이 만들었다: 2099 라 일간 보고가 없으므로 고정 과제의 빈 0시간 블록만(없으면 빈 목록)
  const t6 = await A.J('AWE.blk.tasks.map(function(t){ return [t.name, t.hours, t.prog + t.todo + t.plan]; })');
  ok('W6b 처음 여는 주의 과제별 상태 = 일간 보고(없음)와 고정 과제 빈 블록뿐(W8, 자유 입력 글과 따로)', t6.every((x) => x[1] === 0 && x[2] === ''), JSON.stringify(t6));
  //  [+ 과제 추가] 체크 목록으로 P[0] 을 넣는다(이미 고정 과제로 있으면 그대로)
  const add6 = await A.ev(`(function(){
    if (!AWE.blk.tasks.some(function(t){ return t.name === ${JSON.stringify(P[0])}; })) {
      document.querySelector('#awPa [data-awadd="blk"]').click();
      const it = [].find.call(document.querySelectorAll('#awAddList [data-awaddname]'), function(x){ return x.dataset.awaddname === ${JSON.stringify(P[0])}; });
      if (!it) return 'noitem'; it.click(); document.getElementById('awAddDone').click();
    }
    return AWE.blk.tasks.some(function(t){ return t.name === ${JSON.stringify(P[0])}; }) && !!document.querySelector('#awPaRows [data-awpick]') ? 'ok' : 'none'; })()`);
  ok('W6b [+ 과제 추가]로 과제를 넣었다(목록 줄이 생긴다)', add6 === 'ok', add6);
  const r6b = await A.J(`(function(){
    const put = function(sel, v){ const t = document.querySelector(sel); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
    document.querySelector('#awPaRows [data-awpick="' + CSS.escape(${JSON.stringify(P[0])}) + '"]').click();
    put('#awPaEd textarea[data-awf="prog"]', '- 루프 과제별 진행');
    put('#awPaEd textarea[data-awf="todo"]', '  - 루프 미처리');
    put('#awPaEd textarea[data-awf="plan"]', '- 루프 과제별 계획');
    awPTabSet('pv', false); awPvRender();
    const box = function(k){ const e = document.querySelector('#awNf .nf-box[data-nf="' + k + '"]'); return e ? e.textContent : null; };
    return { todo: box('미처리사항'), prog: box('진행사항'), rows: [].map.call(document.querySelectorAll('#awPaRows [data-awpick]'), function(b){ return b.dataset.awpick + '|' + b.getAttribute('aria-pressed'); }) }; })()`);
  ok('W6b 고른 과제의 세 칸을 쓰면 미리보기 미처리사항, 진행사항이 그 과제 머리로 채워진다', r6b.todo === `[${P[0]}]\n  - 루프 미처리` && r6b.prog.includes(`[${P[0]}]\n- 루프 과제별 진행`), JSON.stringify(r6b));
  //  머리 글(W4, F21): 빈 머리 글 줄은 없고 블록 머리(핀 앞)에 `+ 머리 글`. 머리 글이 없는 과제면 눌러 칸이 열리고 커서가 가는지만 보고 × 로 닫는다(글을 쓰지 않아 사람 기억은 그대로)
  const h6 = await A.J(`(function(){ const q = function(s){ return document.querySelector(s); };
    const b = q('#awPaEd .at-bh [data-awhead]'), had = !!awHeadsLoad()[awHeadKey(awBlkTask(AWE.cur))];
    const r = { oldLine: !!q('#awPaEd .aw-hd'), btn: !!b && b.textContent === '+ 머리 글', beforePin: !!b && !!b.nextElementSibling && b.nextElementSibling.classList.contains('at-pin'), had: had,
      field: !!q('#awPaEd .aw-hdf'), hidden: !!b && b.hidden };
    if (!had && b) {
      b.click();
      const i = q('#awPaEd input[data-awhd]');
      r.opened = !!i && document.activeElement === i && !!q('#awPaEd .aw-hdf') && q('#awPaEd .aw-hdf').nextElementSibling === q('#awPaEd .aw-wfs') && q('#awPaEd .at-bh [data-awhead]').hidden;
      q('#awPaEd [data-awhdx]').click();
      r.closed = !q('#awPaEd .aw-hdf') && !q('#awPaEd .at-bh [data-awhead]').hidden && !awHeadsLoad()[awHeadKey(awBlkTask(AWE.cur))];
    }
    return r; })()`);
  ok('W6b 머리 글: 빈 줄 없이 블록 머리 핀 앞에 + 머리 글, 머리 글이 있으면 칸이 보이고 단추는 숨음', !h6.oldLine && h6.btn && h6.beforePin && (h6.had ? h6.field && h6.hidden : !h6.field && !h6.hidden), JSON.stringify(h6));
  if (!h6.had) ok('W6b 머리 글: + 머리 글을 누르면 세 칸 위에 칸과 커서, × 로 닫히고 단추가 돌아온다(기억은 비어 있는 그대로)', h6.opened && h6.closed, JSON.stringify(h6));
  //  가져오기(W7): 2099 라 지난주 기록이 없다. 기본 주 = 지난주(11/30~12/5), 없음과 꺼진 [전체 가져오기]. 단추는 ‹ › 와 그것 하나
  await A.ev(`(function(){ awPTabSet('imp', false); return 1; })()`);
  await A.waitFor(`AWE.im.cache.has('${WL}') && AWE.im.cache.get('${WL}') !== null`, 10000);
  const i6 = await A.J(`({ wk: document.getElementById('awImWk').textContent, none: !document.getElementById('awImNone').classList.contains('hidden'),
    nf: !document.getElementById('awImNf').classList.contains('hidden'), off: document.getElementById('awImAll').disabled,
    btns: [].map.call(document.querySelectorAll('#awImp button, #awImFoot button'), function(b){ return b.textContent; }),
    gone: !document.querySelector('[data-awsrc], [data-awins], #awImpFoot, #awImWkMenu') })`);
  ok('W6b 가져오기: 기본 주는 지난주, 보고가 없으면 없음과 꺼진 [전체 가져오기], 단추는 출처 글자 단추와 메뉴 두 줄, ‹ [기간 ▾] › 와 하나뿐(출처 세그, 칸별 넣기, 주 목록 없음)', i6.wk === '11/30~12/5' && i6.none && !i6.nf && i6.off && same(i6.btns, ['주간 보고 ▾', '✓주간 보고', '✓일간 보고', '‹', '11/30~12/5 ▾', '›', '전체 가져오기']) && i6.gone, JSON.stringify(i6));
  ok('W6b 가져오기가 고른 주(지난주)를 읽었다(읽기만)', (await A.J('__awLoopW.log')).some((x) => x.req === 'reportWeeklyList' && x.from === WL && x.to === WL && x.ok));
  //  가져오기 주 고르기(F10): 맨 위와 같은 달력. 12월 달력에서 편집 중인 주(12/7)와 뒤는 꺼짐, 9월로 가서 10주 전(9/28)을 고르면 그 주를 읽는다. 끝에 지난주로 되돌린다
  await click(A, 'awImWkBtn');
  const c6 = await A.J(`(function(){ const q = function(s){ return document.querySelector(s); };
    const open = !q('#awImCal').classList.contains('hidden'), head = !!q('#awWCal') && q('#awWCal').classList.contains('hidden');
    q('#awImCal [data-awcm="1"]').click();
    const dec = [].map.call(document.querySelectorAll('#awImCal .cal-pk tbody tr'), function(r){ return (r.dataset.awpick || '-') + (r.classList.contains('aw-cx') ? 'x' : ''); });
    q('#awImCal [data-awcm="-1"]').click(); q('#awImCal [data-awcm="-1"]').click(); q('#awImCal [data-awcm="-1"]').click();
    const m = q('#awImCal .aw-cmh b').textContent;
    q('#awImCal td[data-pd="2099-09-29"]').click();
    return { open: open, head: head, dec: dec, m: m, mon: AWE.im.mon, edit: AWE.mon, closed: q('#awImCal').classList.contains('hidden'), wk: q('#awImWk').textContent }; })()`);
  ok('W6c 가져오기 주 고르기: 열리고(맨 위 달력은 닫힘), 12월 달력에서 11/30 만 고를 수 있고 12/7 과 뒤는 꺼짐', c6.open && c6.head && c6.dec[0] === '2099-11-30' && c6.dec.slice(1).every((x) => x === '-x'), JSON.stringify(c6));
  ok('W6c 가져오기 주 고르기: 10주 전(9/28)을 고르면 닫히고 그 주가 보이며 편집 중인 주는 그대로', c6.m === '2099년 9월' && c6.mon === '2099-09-28' && c6.edit === W && c6.closed && c6.wk === '9/28~10/3', JSON.stringify(c6));
  await A.waitFor(`AWE.im.cache.has('2099-09-28') && AWE.im.cache.get('2099-09-28') !== null`, 10000);
  ok('W6c 가져오기가 고른 주(10주 전)를 읽었다(읽기만)', (await A.J('__awLoopW.log')).some((x) => x.req === 'reportWeeklyList' && x.from === '2099-09-28' && x.to === '2099-09-28' && x.ok));
  await A.ev(`(function(){ AWE.im.mon = ${JSON.stringify(WL)}; awImRender(); return 1; })()`);
  //  누르기: DB 에 쓰지 않으려고 지난주 캐시에 흉내 기록을 넣고 실제 단추를 누른다. 과제마다 칸 끝, 공통 글은 맨 앞 과제, 회의내용, 시간은 그 주 시간 줄 값으로 바꾸고 다른 과제는 그대로(F20). 끝에 되돌린다
  const im6 = await A.J(`(function(){
    const P0 = ${JSON.stringify(P[0])}, snap = awBlkCopy(AWE.blk), meet = AWE.meet, cur = AWE.cur;
    const hrs = function(){ return AWE.blk.tasks.map(function(t){ return t.name + ':' + t.hours; }).join('|'); };
    const h1 = AWE.blk.tasks.map(function(t){ return t.name + ':' + (t.name === P0 ? 7.5 : t.hours); }).join('|');
    AWE.im.cache.set(${JSON.stringify(WL)}, { ok: true, row: awRowNorm({ periodStart: ${JSON.stringify(WL)}, subject: '', content: '', hours: [{ name: P0, projectUid: '', hours: 7.5 }],
      endwork: '루프 머리 없는 글\\n[' + P0 + ']\\n- 루프 가져온 진행', notendwork: '[' + P0 + ']\\n- 루프 가져온 미처리', plan: '[' + P0 + ']\\n- 루프 가져온 계획', meeting: '- 루프 가져온 회의' }) });
    AWE.im.html = ''; awImRender();
    const shown = !document.getElementById('awImNf').classList.contains('hidden'), on = !document.getElementById('awImAll').disabled;
    const box = (document.querySelector('#awImNf .nf-box[data-nf="미처리사항"]') || {}).textContent;
    document.getElementById('awImAll').click();
    const t = AWE.blk.tasks.find(function(x){ return x.name === P0; }) || {};
    const r = { shown: shown, on: on, box: box, prog: t.prog, todo: t.todo, plan: t.plan, first: AWE.blk.tasks[0].prog, meet: AWE.meet, hoursOk: hrs() === h1, hrs: hrs(),
      msg: document.getElementById('awMsg').textContent, ed: (document.querySelector('#awPaEd textarea[data-awf="todo"]') || {}).value, cur: AWE.cur };
    AWE.blk = snap; AWE.meet = meet; AWE.cur = cur; AWE.im.cache.delete(${JSON.stringify(WL)}); AWE.im.html = '';
    awRender(); awOnEdit(); awMsg(''); awPTabSet('pv', false);
    r.back = (AWE.blk.tasks.find(function(x){ return x.name === P0; }) || {}).todo;
    return r; })()`);
  ok('W6b 전체 가져오기: 그 주 보고를 폼으로 보이고 단추가 켜진다', im6.shown && im6.on && im6.box === `[${P[0]}]\n- 루프 가져온 미처리`, JSON.stringify(im6));
  ok('W6b 전체 가져오기: 과제의 세 칸 끝에 붙고 공통 글은 맨 앞 과제, 회의내용은 공통 칸, 시간은 그 주 값으로 바뀌고 다른 과제는 그대로(F20), 바닥 한 줄', String(im6.prog).endsWith('\n- 루프 가져온 진행') && im6.todo === '  - 루프 미처리\n- 루프 가져온 미처리'
    && im6.plan === '- 루프 과제별 계획\n- 루프 가져온 계획' && String(im6.first).includes('루프 머리 없는 글') && String(im6.meet).endsWith('- 루프 가져온 회의') && im6.hoursOk && im6.msg === '11/30~12/5 보고 넣음', JSON.stringify(im6));
  ok('W6b 전체 가져오기 시험을 되돌렸다(보내기 시험은 넣기 전 글로)', im6.back === '  - 루프 미처리', JSON.stringify(im6.back));
  //  W6d 가져오기 일간 보고(F12): 출처 메뉴로 일간 보고를 고르면 기본 주는 편집 중인 주(12/7)이고 › 는 꺼짐. 2099 주는 일간 보고가 없어 없음과 꺼짐.
  //    모으기와 넣기는 DB 에 쓰지 않으려고 지난주(11/30) 일간 캐시에 흉내 줄을 넣고 실제 단추를 누른다. 끝에 되돌리고 주간 보고로 돌린다
  await A.ev(`(function(){ awPTabSet('imp', false); return 1; })()`);
  const d6a = await A.J(`(function(){ const q = function(s){ return document.querySelector(s); };
    q('#awImSrc').click(); const open = !q('#awImSrcMenu').classList.contains('hidden');
    q('#awImSrcMenu [data-awimsrc="daily"]').click();
    return { open: open, closed: q('#awImSrcMenu').classList.contains('hidden'), src: q('#awImSrc').textContent, mon: AWE.im.mon, wk: q('#awImWk').textContent,
      next: q('#awImNext').disabled, mem: localStorage.getItem('tc_awImSrc:' + awWho()) }; })()`);
  ok('W6d 출처 메뉴: 열리고 일간 보고를 고르면 닫히며 이 계정에 기억, 기본 주는 편집 중인 주이고 › 꺼짐', d6a.open && d6a.closed && d6a.src === '일간 보고 ▾' && d6a.mon === W && d6a.wk === '12/7~12/12' && d6a.next && d6a.mem === 'daily', JSON.stringify(d6a));
  await A.waitFor(`AWE.im.dcache.has('${W}') && AWE.im.dcache.get('${W}') !== null`, 10000);
  const d6b = await A.J(`({ none: !document.getElementById('awImNone').classList.contains('hidden'), off: document.getElementById('awImAll').disabled, ok: (AWE.im.dcache.get('${W}') || {}).ok === true })`);
  ok('W6d 2099 주는 일간 보고가 없어 없음과 꺼진 [전체 가져오기](읽기 오류 없음)', d6b.none && d6b.off && d6b.ok, JSON.stringify(d6b));
  const d6 = await A.J(`(function(){
    const P0 = ${JSON.stringify(P[0])}, WL = ${JSON.stringify(WL)}, snap = awBlkCopy(AWE.blk), cur = AWE.cur, view = AWE.view, meet = AWE.meet;
    const key = (awProjectsAll().find(function(x){ return x.name === P0; }) || {}).key || null;
    const hrs = function(){ return AWE.blk.tasks.map(function(t){ return t.name + ':' + t.hours; }).join('|'); };
    const h1 = AWE.blk.tasks.map(function(t){ return t.name + ':' + (t.name === P0 ? 5 : t.hours); }).join('|');
    AWE.im.dcache.set(WL, { ok: true, rows: [
      { date: '2099-12-01', status: '1', overtime: 0, content: '', sentAt: '', memo: '루프 메모', lines: [{ catUid: key, name: P0, hours: 3, body: '- 루프 일간 줄' }] },
      { date: '2099-11-30', status: '1', overtime: 0, content: '', sentAt: '', memo: '', lines: [{ catUid: key, name: P0, hours: 2, body: '- 루프 일간 줄' }] } ] });
    awImPick(WL);
    const box = function(k){ const e = document.querySelector('#awImNf .nf-box[data-nf="' + k + '"]'); return e ? e.textContent : null; };
    const r = { subj: (document.querySelector('#awImNf .nf-subj') || {}).textContent, want: calWeekTitle(WL) + ' 일간 보고 2일', prog: box('진행사항'), hours: box('과제투입시간'),
      on: !document.getElementById('awImAll').disabled };
    document.getElementById('awImAll').click();
    const t = AWE.blk.tasks.find(function(x){ return x.name === P0; }) || {};
    r.task = t.prog; r.first = AWE.blk.tasks[0].prog; r.hoursOk = hrs() === h1; r.hrs = hrs(); r.meet = AWE.meet === meet; r.msg = document.getElementById('awMsg').textContent;
    AWE.blk = snap; AWE.cur = cur; AWE.view = view; AWE.meet = meet; AWE.im.dcache.delete(WL); AWE.im.html = '';
    awImSrcSet('weekly');
    awRender(); awOnEdit(); awMsg(''); awPTabSet('pv', false);
    r.back = { src: AWE.im.src, mon: AWE.im.mon, mem: localStorage.getItem('tc_awImSrc:' + awWho()), task: (AWE.blk.tasks.find(function(x){ return x.name === P0; }) || {}).prog };
    return r; })()`);
  ok('W6d 일간 보고 폼: 제목 <주 제목> 일간 보고 n일, 메모 맨 앞과 과제 글(같은 줄은 한 번), 시간 합계, 단추 켜짐', d6.subj === d6.want && d6.prog === `루프 메모\n\n[${P[0]}]\n- 루프 일간 줄` && d6.hours === `[${P[0]}] : 5\n-----\n합계 : 5` && d6.on, JSON.stringify(d6));
  ok('W6d 일간 보고 넣기(과제별): 과제 진행사항 끝에 붙고 메모는 맨 앞 과제, 시간은 그 주 합계(5)로 바뀌고 다른 과제와 회의내용은 그대로(F20), 바닥 한 줄', String(d6.task).endsWith('\n- 루프 일간 줄') && String(d6.first).includes('루프 메모') && d6.hoursOk && d6.meet && d6.msg === '11/30~12/5 일간 보고 넣음', JSON.stringify(d6));
  ok('W6d 일간 보고 시험을 되돌렸다(주간 보고, 지난주, 넣기 전 글)', d6.back.src === 'weekly' && d6.back.mon === WL && d6.back.mem === 'weekly' && !String(d6.back.task).includes('루프 일간 줄'), JSON.stringify(d6.back));
  //  보내기 흉내(가로채기): notendwork 를 함께 싣는다
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  const n6b = await A.ev('__awLoopW.cap.length');
  await click(A, 'awSend'); await sleep(150);
  const cap6b = await A.J('__awLoopW.cap[__awLoopW.cap.length - 1]');
  ok('W6b 보내기 흉내 payload 에 notendwork(줄 앞 공백 &nbsp;)가 실렸다(과제별)', (await A.ev('__awLoopW.cap.length')) === n6b + 1 && !!cap6b && cap6b.fields.notendwork === `[${P[0]}]\n&nbsp;&nbsp;- 루프 미처리`, JSON.stringify(cap6b && cap6b.fields));
  ok('W6b 보내기 흉내 진행사항, 차주계획은 과제별 조립', !!cap6b && cap6b.fields.endwork.includes(`[${P[0]}]\n- 루프 과제별 진행`) && cap6b.fields.planwork === `[${P[0]}]\n- 루프 과제별 계획`);
  ok('W6b netcus 명령은 하나도 호스트로 나가지 않았다', same(await A.J('__awLoopW.blocked'), []));
  await A.ev(`window.__netcusResult(false, '시험 실패 회신(루프 과제별)'); 1`);
  await sleep(200);
  //  다시 열기와 나누기(W10): 보낸 글을 기록처럼 되살리면 과제별로 나뉜다(DB 에 쓰지 않고 같은 함수로)
  const sp6 = await A.J(`(function(){ const f = ${JSON.stringify(cap6b ? cap6b.fields : {})};
    const sv = { endwork: f.endwork, plan: f.planwork, notendwork: f.notendwork, content: f.content, meeting: f.resultwork, hours: null };
    const b = awBlkFromSaved(sv, ATW.ctx.projects, awHeadsLoad(), ${JSON.stringify(W)});
    const t = b.tasks.find(function(x){ return x.name === ${JSON.stringify(P[0])}; });
    return t ? { prog: t.prog, todo: t.todo, plan: t.plan } : null; })()`);
  ok('W6b 다시 열기: 보낸 글을 [과제명]으로 나누면 그 과제의 세 칸이 돌아온다', !!sp6 && sp6.prog === '- 루프 과제별 진행' && sp6.todo === '  - 루프 미처리' && sp6.plan === '- 루프 과제별 계획', JSON.stringify(sp6));
  //  자유 입력으로 돌아오면 자유 입력 글 그대로
  const b6 = await A.J(`(function(){ document.getElementById('awGear').click(); document.querySelector('#atsPane [data-atskey="weekly.form"][data-atsval="free"]').click(); closeModal('#atsModal');
    return { form: AWE.form, mem: atsGet('weekly.form', awWho()), shown: !document.getElementById('awScroll').classList.contains('hidden') }; })()`);
  ok('W6b 자유 입력으로 돌아오면 자유 입력 글과 시간 그대로', b6.form === 'free' && b6.mem === 'free' && b6.shown && same(await curWeek(), free6b), JSON.stringify(b6));

  /* ── W6e 주간 자동 가져오기(docs/ATTEND-SETTINGS.md 7.2): 미사용, 이전 보고 ── */
  head('W6e 주간 자동 가져오기: 설정 창에서 미사용과 이전 보고를 골라 처음 여는 주(2099-12-21, 12-28)를 열고, 일간 보고로 되돌린다');
  const W3e = '2099-12-21', W4e = '2099-12-28';
  //  설정 창(주간 분류)에서 자동 가져오기 하나를 고르고 닫는다
  const pickWAuto = async (v) => A.J(`(function(){ document.getElementById('awGear').click(); const ov = document.getElementById('atsModal'); const open = isOverlayOpen(ov);
    const items = [].map.call(document.querySelectorAll('#atsPane [data-atskey="weekly.auto"]'), function(b){ return b.textContent + ':' + b.getAttribute('aria-checked'); });
    document.querySelector('#atsPane [data-atskey="weekly.auto"][data-atsval="' + ${JSON.stringify(v)} + '"]').click();
    const saved = atsGet('weekly.auto'); closeModal(ov);
    return { open: open, items: items, saved: saved, closed: !isOverlayOpen(ov) }; })()`);
  const e1 = await pickWAuto('none');
  ok('W6e 설정 창 주간 분류에 자동 가져오기 세 선택지(지금 값 일간 보고), 미사용을 고르면 바로 저장', e1.open && same(e1.items, ['일간 보고:true', '이전 보고:false', '미사용:false']) && e1.saved === 'none' && e1.closed, JSON.stringify(e1));
  const n6e = (await A.J('__awLoopW.log')).length;
  await A.ev(`awGoWeek(${JSON.stringify(W3e)}); 1`);
  ok('W6e 미사용: 처음 여는 주를 열었다', !!(await attachWeek(W3e, 25000)));
  const e2 = await A.J(`(function(){ const pins = awPinLoad(); return { prog: AWE.prog, plan: AWE.plan, hrs: AWE.hrs.length, meet: AWE.meet, dirty: awDirty(), draft: awDraftGet(AWE.mon) != null,
    tasks: AWE.blk ? AWE.blk.tasks.map(function(t){ return [t.name, !!(t.catUid && pins.has(t.catUid)), t.prog + t.todo + t.plan, t.hours]; }) : null }; })()`);
  const L6e = (await A.J('__awLoopW.log')).slice(n6e);
  ok('W6e 미사용: 자유 입력은 빈칸, 과제별은 고정 과제 빈 과제만, 지난주 보고와 이번 주 일간을 채우지 않았다(지난주 읽기는 가져오기 패널 한 번만), 고친 것과 임시 저장 없음',
    e2.prog === '' && e2.plan === '' && e2.hrs === 0 && e2.meet === '' && Array.isArray(e2.tasks) && e2.tasks.every((t) => t[1] && t[2] === '' && t[3] === 0) && !e2.dirty && !e2.draft
    //  지난주 읽기는 가져오기 패널이 그 주를 보여 주려고 한 번 하는 것만 된다(자동 가져오기는 읽은 것을 채우지 않는다, 위 빈칸 단언). 2026-12-01: 두 번 묻던 것을 awWeekRead 하나로 묶음
    && L6e.filter((x) => x.req === 'reportWeeklyList' && x.from === '2099-12-14').length <= 1, JSON.stringify({ e2, L6e }));
  //  이전 보고: 지난주(12-21) 기록은 DB 에 없으므로 그 주 읽기 하나만 흉내 기록으로 돌려준다(읽기 가로채기, DB 에 쓰지 않음)
  const e3 = await pickWAuto('prev');
  ok('W6e 이전 보고를 골랐다(바로 저장)', e3.saved === 'prev' && e3.closed, JSON.stringify(e3));
  const FAKE = { periodStart: W3e, periodEnd: '', subject: '', content: `[${P[0]}] : 3\n-----\n합계 : 3`, endwork: `[${P[0]}]\n- 루프 지난주`, plan: `[${P[0]}]\n- 루프 계획`, meeting: '- 루프 회의', notendwork: '', composedAt: '' };
  await A.ev(`(function(){ window.__w6eOrig = hostRequest; hostRequest = function(cmd, p, t){
    if (cmd === 'reportWeeklyList' && p && p.from === ${JSON.stringify(W3e)} && p.to === ${JSON.stringify(W3e)}) { window.__w6eHit = (window.__w6eHit || 0) + 1; return Promise.resolve({ ok: true, rows: [${JSON.stringify(FAKE)}] }); }
    return window.__w6eOrig(cmd, p, t); }; return 1; })()`);
  try {
    await A.ev(`awGoWeek(${JSON.stringify(W4e)}); 1`);
    ok('W6e 이전 보고: 처음 여는 주를 열었다', !!(await attachWeek(W4e, 25000)));
    const e4 = await A.J(`({ hit: window.__w6eHit || 0, prog: AWE.prog, plan: AWE.plan, meet: AWE.meet, h: AWE.hours[${JSON.stringify(P[0])}], dirty: awDirty(), draft: awDraftGet(AWE.mon) != null, busy: AWE.busy,
      t: (function(){ const x = AWE.blk && AWE.blk.tasks.find(function(t){ return t.name === ${JSON.stringify(P[0])}; }); return x ? [x.prog, x.plan, x.hours] : null; })() })`);
    ok('W6e 이전 보고: 지난주 주간 보고를 한 번 읽어 가져오기 패널 주간 보고와 같은 규칙으로 두 입력 방식에 채웠다(고친 것과 임시 저장 없음)',
      e4.hit === 1 && e4.prog === `[${P[0]}]\n- 루프 지난주` && e4.plan === `[${P[0]}]\n- 루프 계획` && e4.meet === '- 루프 회의' && e4.h === 3
      && same(e4.t, ['- 루프 지난주', '- 루프 계획', 3]) && !e4.dirty && !e4.draft && !e4.busy, JSON.stringify(e4));
  } finally {
    await A.ev(`(function(){ if (window.__w6eOrig) { hostRequest = window.__w6eOrig; delete window.__w6eOrig; } delete window.__w6eHit; return 1; })()`);
  }
  const e5 = await pickWAuto('daily');
  ok('W6e 일간 보고로 되돌렸다(설정 처음 값)', e5.saved === 'daily' && e5.closed, JSON.stringify(e5));
  await A.ev(`awGoWeek(${JSON.stringify(W)}); 1`);
  ok('W6e 정리: 시험 주(2099-12-07)로 돌아왔다', !!(await attachWeek(W, 25000)));

  /* ── W7 창 안 목록 ── */
  head('W7 창 안 목록: [‹ 목록], [작성]은 이번 주를 그 자리에서');
  const n7 = (await A.J('__awLoopW.log')).length;
  ok('W7 [‹ 목록]을 눌렀다(묻는 창 없음)', (await click(A, 'awBack')) === 'ok' && !(await A.ev(`!!document.getElementById('awAsk')`)));
  const got7 = await A.waitFor(`ATW.view === 'wlist' && !AWL.loading && !!AWL.from`, 15000);
  ok('W7 reportWeeklyList(시간 줄 표를 읽는 질의 포함)가 오류 없이 돌아왔다(읽기만)', (await A.ev('AWL.err')) === '');
  ok('W7 창 안의 목록이 보이고 reportWeeklyList 를 읽었다', got7 && (await shown(A, 'awList')) && (await A.J('__awLoopW.log')).slice(n7).some((x) => x.req === 'reportWeeklyList' && x.ok));
  ok('W7 근태 창 목록에는 [일간][주간]이 없다', !(await A.ev(`!!document.querySelector('#awList [data-atkind]')`)));
  const TM = await A.ev('calReportPeriod(todayYmd()).mon');
  await A.ev(`(function(){ document.querySelector('#awList [data-awact="new"]').click(); return 1; })()`);
  ok('W7 [작성]이 이번 주를 그 창에서 연다', !!(await attachWeek(TM, 25000)));
  if ((await A.ev('awDirty()')) === false) await A.ev(`awGoWeek(${JSON.stringify(W)}); 1`);
  else note('이번 주에 쓰던 글이 있어 W8 은 그 주에서 확인한다');

  /* ── W8 닫기 지키기 ── */
  head('W8 닫기: 고친 글이 있어도 묻지 않고(2026-10-30) [닫기]면 창이 닫히고 키는 남는다');
  await A.waitFor(`!AWE.nav && !AWE.busy`, 15000);
  const KEY8 = await A.ev('awDraftKey(AWE.mon)');
  const own8 = KEY8.endsWith(':' + W);   // 이 루프의 2099 주일 때만 키를 남겼다가 정리에서 지운다(이번 주의 사람 글은 건드리지 않는다)
  if (own8) {
    await A.ev(`(function(){ const m = document.getElementById('awMeet'); m.value = '루프 닫기 시험'; m.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    ok('W8 쓰던 글이 있어도 __winCloseRequest() = close(창 X 는 묻지 않는다)', (await A.ev('window.__winCloseRequest()')) === 'close');
    const tid8 = A.targetId;
    await click(A, 'awClose').catch(() => 'closed');
    //  0.25.1 부터 닫기는 창을 숨겨 두고 다음 열기에 다시 쓴다(대상은 남는다)
    ok('W8 [닫기]면 근태 창이 숨겨졌다(같은 대상이 남고 화면을 비웠다)', (await waitAttendTarget({ gone: true, timeout: 8000 })) && (await attendTargets()).some((t) => t.id === tid8));
    ok('W8 닫아도 임시 저장은 남는다', ((await storedIn(M, KEY8)) || {}).meet === '루프 닫기 시험');
  } else note('2099 주로 돌아가지 못해 닫기 지키기는 건너뛴다');
}

let aborted = null;
try {
  await main();
} catch (e) {
  aborted = e;
  fail++; F.push('중단: ' + (e && e.message ? e.message : e));
  console.log(`\n${el()} [중단] ${e && e.message ? e.message : e}`);
  if (OPT.verbose && e && e.stack) console.log(e.stack);
} finally {
  //  ★ 무슨 일이 있어도: 근태 창을 닫고, 두 창의 2099 주간 임시 저장 키를 지우고, 탭과 [일간][주간] 기억을 되돌린다.
  if (M && started) {
    head('정리: 근태 창 닫기, 2099 주간 임시 저장 키, 탭과 기억 되돌리기, 잔재 0');
    try {
      const closedA = await forceCloseAttend();
      if (M.closed) throw new Error('메인 창 연결이 끊겼다');
      await dropLoopKeys(M);
      await M.ev(`(function(){ try { const v = ${JSON.stringify(kind0)}; if (v == null) localStorage.removeItem('tc_attKind'); else localStorage.setItem('tc_attKind', v); ATT.kind = v === 'week' ? 'week' : 'day'; ATT.screen = 'month'; } catch (_) {} return 1; })()`);
      await M.ev(`pcSetTab(${JSON.stringify(tab0)}); 1`);
      if (formKey) await M.ev(`(function(){ try { const v = ${JSON.stringify(form0)}; if (v == null) localStorage.removeItem(${JSON.stringify(formKey)}); else localStorage.setItem(${JSON.stringify(formKey)}, v); } catch (_) {} return 1; })()`);
      if (srcKey) await M.ev(`(function(){ try { const v = ${JSON.stringify(src0)}; if (v == null) localStorage.removeItem(${JSON.stringify(srcKey)}); else localStorage.setItem(${JSON.stringify(srcKey)}, v); } catch (_) {} return 1; })()`);
      if (pcalKey && pcalRaw0 !== undefined) await M.ev(`(function(){ try { const v = ${JSON.stringify(pcalRaw0)}; if (v == null) localStorage.removeItem(${JSON.stringify(pcalKey)}); else localStorage.setItem(${JSON.stringify(pcalKey)}, v); } catch (_) {} return 1; })()`);
      healthyAtEnd = await M.waitFor(isHealthy, 20000, 300);
      const left = { attend: (await shownAttendTargets()).length, keys: await loopKeys(M), tab: await M.ev('PCAL.tab'), kind: await M.ev(`localStorage.getItem('tc_attKind')`),
        form: formKey ? await M.ev(`localStorage.getItem(${JSON.stringify(formKey)})`) : form0, src: srcKey ? await M.ev(`localStorage.getItem(${JSON.stringify(srcKey)})`) : src0 };
      cleaned = closedA && left.attend === 0 && left.keys.length === 0 && left.tab === tab0 && left.kind === kind0 && left.form === form0 && left.src === src0;
      ok('정리: 보이는 근태 창 없음(숨김), 2099 주간 키 0, 탭과 [일간][주간] 기억, 근태 보고 설정과 가져오기 출처 기억이 처음 그대로', cleaned, JSON.stringify(left));
    } catch (e) {
      cleaned = false;
      F.push('정리 중 예외: ' + e.message); fail++;
    }
  }
  if (M) { try { await M.ev(UNINSTALL_M); } catch (_) { } M.close(); }
  if (A) A.close();
}

const secs = ((Date.now() - T0) / 1000).toFixed(1);
console.log('\n' + '═'.repeat(74));
console.log(`근태 주간보고 루프 요약, 소요 ${secs}s`);
if (F.length) { console.log(`실패 ${F.length}건:`); F.forEach((f) => console.log('  ✗ ' + f)); }
if (UD.length) { console.log(`판정 불가 ${UD.length}건:`); UD.forEach((f) => console.log('  ? ' + f)); }
if (started && healthyAtEnd === false) console.log('\n★★ 경고: 끝날 때 위젯이 정상으로 돌아오지 않았다. 화면을 확인하고 필요하면 재시작하세요.');
if (started && cleaned === false) console.log(`\n★★★ 경고: 시험 잔재를 다 지우지 못했다. 근태 창, localStorage 의 tc_attWDraft:*:2099-* 키, 메인 창 탭을 확인하세요.`);
console.log(`재현: node tests/loop-attendance-weekly.mjs --port=${OPT.port}`);
console.log(`\n통과 ${pass}, 실패 ${fail}, 판정 불가 ${undecided}`);
console.log('═'.repeat(74));
const cleanOk = !started || (cleaned !== false && healthyAtEnd !== false);
process.exit(fail > 0 || !cleanOk ? 1 : (undecided > 0 || notReady ? 2 : 0));
