#!/usr/bin/env node
/* =====================================================================================
 *  tests/loop-attendance.mjs: 근태 탭과 근태 보고 창 **실동작** 루프(docs/ATTENDANCE-PLAN.md §5 실제 위젯 QA)
 * -------------------------------------------------------------------------------------
 *  계약 시험(attendance-web.test.mjs, attendance-host)은 jsdom 과 정적 검사로 규칙을 잠근다. 이 루프는 실제 위젯(Debug, TC_DEBUG_PORT)에 붙어
 *  메인 창의 근태 탭과, 따로 뜨는 근태 창(근태 창 문서 web/attend.html?win=attend, docs/WEB-SPLIT.md 단계 C. CDP 의 두 번째 page 대상)을 함께 다룬다.
 *
 *  케이스:
 *    O0   전제: 로그인, conn ok, bootOk, 새 빌드(atOpen, ATTENDWIN), 지난 실행 잔재(tc_attDraft:*:2099-* 키, 떠 있는 근태 창) 정리
 *    A1   근태 탭: pcSetTab('attend') 로 달력이 보이고, 이번 달을 실제 reportDailyList 로 읽어 그린다(읽기만). 미보고 표시는 없다
 *    A2   열기: 근태 달력을 2099-12 로 옮겨 2099-12-02 칸을 누른다. 근태 창 대상이 뜨고 제목과 머리가 근태 보고와 그 날짜,
 *         보고 화면이 보이고, 내 달력은 부팅하지 않았다
 *    A3   가져오기 패널과 과제 블록(결정 12): payload 과제가 있고, 옵션은 패널만 바꾸고, 불러오기가 왼쪽 블록을 채우고, 고친 뒤 불러오기도 묻지 않고 바로 바꾼다.
 *         근태에 미기록이 없고, 회사 달력 표시 미리 보기가 없다. 과제 추가 메뉴(이미 있는 과제 흐림, 캘린더 순서 자리), ▲ ▼ 없음,
 *         오른쪽 패널은 늘 가져오기(일간 미리보기 없음), [작성 취소](처음 상태로, 되살리기 없음), 근태 숨긴 값 없음(FEEDBACK-1118)
 *    A3b  가져오기 캘린더(다른 날짜 = 오늘): attendSourceReq, 호스트, 메인 창 __attendSourceFor, attendSourcePush, 근태 창 __attendSource 중계로
 *         메인 창이 만든 그날 기록이 오고 카드와 불러오기가 그 기록이다
 *    A3c  가져오기 이전 보고(어제): reportDailyList(DB 읽기만) 하루로 읽는다(오류 없음, 보고가 있으면 카드, 없으면 없는 날 안내). 회사 사이트 명령은 없다
 *    A3d  근태 보고 설정(docs/ATTEND-SETTINGS.md): 일간 톱니가 설정 창을 일간 분류로 연다(자동 가져오기 세 선택지, 지금 값 개인 일정). 미사용으로 바꾸고
 *         [작성 취소]면 처음 블록이 고정 과제(루프 동안 비움)뿐이고 패널은 개인 일정, 이전 보고로 바꾸고 [작성 취소]면 전날(2099-12-01) 보고를 읽어
 *         (DB 읽기만) 그 블록으로 한 번에 채운다(고친 것 없음, 임시 저장 없음). 끝에 개인 일정으로 되돌리고 처음 상태로
 *    A3e  근태 보고 설정 고정 과제(7.2, 7.3): 공통 분류의 선택 n개 단추가 여는 팝업(휴가 묶음 없음, 개수 열 없음)에서 과제 하나를 켜면 tc_attPin:<계정>(메인 창과
 *         같은 키)에 들어가고 블록 머리와 과제 추가 목록 핀, 선택 1개가 바로 같다. 블록 머리 핀으로 끄면 팝업 체크와 선택 0개가 같다. 블록은 그대로, 끝에 비움
 *    A4   임시 저장: 입력 뒤 2초 안에 tc_attDraft:<who>:2099-12-02 가 근태 창 저장소에 생기고({v:2, memo, blocks}) 메인 창에서도 보인다(같은 출처).
 *         메인 근태 달력의 그 칸에 ✎ 작성 중
 *    A5   닫기: 쓰던 글이 있어도 __winCloseRequest() = 'close', 묻는 창 없이 [닫기]면 창이 숨겨진다(키는 남는다, 2026-10-30).
 *         0.25.1 부터 근태 창은 닫으면 숨겨 두고 다시 쓴다(대상이 남는다, html.at-idle, 문서 hidden). 다시 열면 같은 창이 안내 없이 글을 되살리고,
 *         처음 상태와 같아지면 키를 지운다
 *    A6   날짜 이동: › 가 호스트와 메인 창을 거쳐 같은 창에 2099-12-03 으로 돌아온다. 넘기기 전에 12-02 글을 바로 임시 저장한다
 *    A7   보내기(가로채기, 실제 전송 없음): 막는 블록(시간 범위 밖)은 보내지 않는다. 내용 있는 0시간은 막지 않고(구조 22) 근무시간 확인만 묻는다.
 *         근무시간 확인(정근, 야근, 반차, 휴가 8시간 + 초과가 합계와 다름)은 [취소]면 보내지 않고 [보내기]면 보낸다. payload(kind, date, 자유 메모와 블록 조립, &nbsp; 들여쓰기,
 *         시간 줄(과제 id, 공식 과제 uid, 내용), 빈 블록은 뺌, status 코드), 잠금, 연속 클릭 한 번,
 *         실패 회신 흉내 = 공통 안내와 창, 키 유지. 다시 보내고 __reportDailySaved 와 성공 회신 흉내 = 키 삭제, 창은 남고 쓰기 화면에 보낸 글(빈 블록 빠짐),
 *         고친 것이 없으니 닫기로 창 숨김
 *    A8   메인 창 무시: 메인 창이 보내지 않았을 때 __netcusResult 와 __netcusProgress 는 메인 창 근태 상태 줄(#atMsg, #awMsg), 대기 표지, 토스트를 건드리지 않는다
 *    A9   보고한 날: 이 달에 앱으로 보고한 날(DB, 읽기만)을 열면 바로 쓰기 화면에 DB 의 글을 되살린 블록과 자유 메모가 뜨고, 고치지 않았으면 Esc 로 숨겨진다. 없으면 건너뛴다
 *    정리 두 창의 2099 임시 저장 키 삭제, 근태 보고 설정(tc_attSet:<계정>) 되돌리기, 근태 창 닫기(숨김)와 숨겨 둔 창의 기록기 걷기, 탭과 탭 기억 되돌리기, 잔재 0 확인
 *
 *  ★ 실제로 회사에 보내지 않는다(두 겹, loop-report-edit 와 같은 방식): 근태 창의 Platform.report.submitDaily 를 가로채 payload 만 붙잡고,
 *    두 창의 hpost 를 감싸 'netcus' 로 시작하는 명령은 호스트로 넘기지 않고 기록만 한다. 회신은 __netcusResult 를 직접 불러 흉내 낸다.
 *    근태 창은 netcus 명령을 하나도 통과시키지 않는다(인트라넷 불러오기는 결정 12 에서 없앴다).
 *    __reportDailySaved 흉내는 근태 창에서만 부른다(메인 창에서 부르면 개인 캘린더의 근태를 고쳐 DB 에 쓴다).
 *  ★ DB 에 쓰지 않는다. 읽는 것은 reportDailyList(이번 달, 2099 날짜, 이전 보고의 어제)뿐이다. 시험 날짜는 2099-12-02, 2099-12-03(가져오기는 오늘, 어제).
 *  ★ 과제 블록은 이 계정의 실제 캘린더 과제(payload.projects) 앞의 셋으로 만든다. 셋이 안 되면 A7 을 판정 불가로 둔다.
 *
 *  실행:
 *    TC_DEBUG_PORT=9222 로 위젯을 로그인된 채 띄운 뒤
 *    node tests/loop-attendance.mjs [--port=9222] [-v]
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
  console.log(`사용법: node tests/loop-attendance.mjs [--port=${OPT.port}] [-v]`);
  process.exit(0);
}
const D = '2099-12-02', D2 = '2099-12-03';
const LAB = { [D]: '2099년 12월 2일 (수)', [D2]: '2099년 12월 3일 (목)' };
const FAIL_MSG = '처리를 완료하지 못했습니다. 다시 시도해 주세요.';
//  보낼 것(결정 12): 자유 메모 + 이 계정 캘린더 과제 앞의 셋으로 만든 블록. 소수 시간(2.5), 정수(3), 빈 블록(0시간, 내용 없음, 보내지 않는다), 들여 쓴 줄.
const SEND_MEMO = '* 루프 자유 메모';
const sendBlocks = (P) => [
  { name: P[0], hours: 2.5, text: '- 시험 줄\n  - 하위 줄\n    - 더 하위 줄' },
  { name: P[1], hours: 3, text: '- 둘째 과제 줄' },
  { name: P[2], hours: 0, text: '' },
];
//  회사로 나갈 글(atCompose 와 같은 규칙을 여기서 따로 적는다): 메모, 빈 줄, `[과제] : 시간` + 내용, 블록 사이 빈 줄. 줄 앞 공백은 &nbsp;.
//    0시간이고 내용 없는 블록(셋째)은 보내지 않는다(FEEDBACK-1118 항목 12). 보내기 성공 뒤 창의 블록도 보낸 것만 남는다.
const sentBlocks = (P) => sendBlocks(P).filter((b) => b.hours || b.text.trim());
const sendText = (P) => [SEND_MEMO].concat(sentBlocks(P).map((b) => `[${b.name}] : ${b.hours}` + (b.text ? '\n' + b.text : ''))).join('\n\n');
const nbsp = (t) => t.split('\n').map((l) => { const n = /^ */.exec(l)[0].length; return '&nbsp;'.repeat(n) + l.slice(n); }).join('\n');
const sendHours = (P) => [{ name: P[0], hours: 2.5 }, { name: P[1], hours: 3 }];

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
let A = null;   // 근태 창(열릴 때마다 새로 붙는다)

async function attendTargets() { try { return (await pageTargets()).filter((x) => isAttendUrl(x.url)); } catch (_) { return []; } }
//  근태 창은 닫으면 없애지 않고 숨겨 두었다가 다시 쓴다(0.25.1, AppWindow ReuseOnClose). 그래서 CDP 대상은 남는다.
//    숨김 = 호스트가 Hide 직전에 __attendWinHidden 을 불러 화면을 비웠다(html.at-idle, ATE.p 없음)이고 문서가 hidden 이다.
const HIDDEN_JS = `(document.visibilityState === 'hidden' && document.documentElement.classList.contains('at-idle') && typeof ATE === 'object' && !ATE.p)`;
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
//  근태 창에 붙는다(이미 같은 대상에 붙어 있으면 그대로). 웹이 그 날짜로 보고 화면을 열 때까지 기다린다.
async function attachAttend(date, timeout = 20000) {
  const t = await waitAttendTarget({ timeout });
  if (!t) return null;
  if (!A || A.closed || A.targetId !== t.id) { if (A) A.close(); A = await Cdp.attach(t); }
  const ready = await A.waitFor(`typeof ATE === 'object' && ATE.date === ${JSON.stringify(date)} && !ATE.navPending && !document.getElementById('atEd').classList.contains('busy')`, timeout);
  return ready ? t : null;
}

/* ── 기록기와 전송 차단 ──
 *  메인 창: hostRequest 를 감싸 명령, 기간, 성공 여부를 기록. hpost 의 netcus 명령은 넘기지 않는다. 보고서 전송도 붙잡는다. 토스트 기록.
 *  근태 창: hpost 를 감싸 모든 명령을 기록하고 netcus 명령은 넘기지 않는다. submitDaily 는 payload 만 붙잡는다. 토스트 기록.
 *  ★ finally 에서 원본으로 되돌린다(근태 창은 닫히면 함께 사라진다). */
const INSTALL_M = `(function(){
  if (window.__atLoop) return 'already';
  const R = window.__atLoop = { log: [], blocked: [], orig: { hostRequest: hostRequest, toast: toast, hpost: hpost,
    submitDaily: Platform.report.submitDaily, submitWeekly: Platform.report.submitWeekly } };
  hostRequest = function(cmd, params, t){
    const rec = { t: Date.now(), req: cmd, from: params && params.from, to: params && params.to, date: params && params.payload && params.payload.date, refresh: !!(params && params.payload && params.payload.refresh) };
    R.log.push(rec);
    return R.orig.hostRequest(cmd, params, t).then(function(res){ rec.done = Date.now(); rec.ok = !!(res && res.ok); rec.n = res && Array.isArray(res.rows) ? res.rows.length : null; return res; });
  };
  toast = function(m, k, a, ms){ R.log.push({ t: Date.now(), toast: String(m), kind: k }); return R.orig.toast(m, k, a, ms); };
  hpost = function(o){ if (o && /^netcus/i.test(String(o.cmd || ''))) { R.blocked.push(String(o.cmd)); return; } return R.orig.hpost(o); };
  Platform.report.submitDaily = function(p){ R.blocked.push('submitDaily(main)'); };
  Platform.report.submitWeekly = function(p){ R.blocked.push('submitWeekly(main)'); };
  return 'ok';
})()`;
const UNINSTALL_M = `(function(){
  const R = window.__atLoop; if (!R) return 'none';
  hostRequest = R.orig.hostRequest; toast = R.orig.toast; hpost = R.orig.hpost;
  Platform.report.submitDaily = R.orig.submitDaily; Platform.report.submitWeekly = R.orig.submitWeekly;
  delete window.__atLoop; return 'ok';
})()`;
const INSTALL_A = `(function(){
  if (window.__atLoopW) return 'already';
  const R = window.__atLoopW = { posts: [], blocked: [], cap: [], toasts: [], orig: { hpost: hpost, toast: toast, submitDaily: Platform.report.submitDaily } };
  hpost = function(o){ const c = String((o && o.cmd) || ''); R.posts.push({ t: Date.now(), cmd: c, date: o && o.date, refresh: o && o.refresh });
    if (/^netcus/i.test(c)) { R.blocked.push(c); return; } return R.orig.hpost(o); };   // netcus 명령은 하나도 통과시키지 않는다
  toast = function(m, k, a, ms){ R.toasts.push({ t: Date.now(), toast: String(m), kind: k }); return R.orig.toast(m, k, a, ms); };
  Platform.report.submitDaily = function(p){ R.cap.push(JSON.parse(JSON.stringify(p))); };
  return 'ok';
})()`;
const interceptOkA = () => A.ev(`!!window.__atLoopW && Platform.report.submitDaily !== window.__atLoopW.orig.submitDaily && hpost !== window.__atLoopW.orig.hpost`);
const markM = () => M.ev('__atLoop.log.length');
const sinceM = (m) => M.J(`__atLoop.log.slice(${Number(m)})`);

/* ── 앱 조작 ── */
const isHealthy = 'conn === "ok" && bootOk === true && !unsaved && !document.getElementById("dsError") && !document.getElementById("dbUnsaved")';
const keyIn = (C, date) => C.ev(`attDraftKey(${JSON.stringify(date)})`);
const storedIn = (C, key) => C.J(`(function(){ try { return JSON.parse(localStorage.getItem(${JSON.stringify(key)}) || 'null'); } catch (_) { return 'ERR'; } })()`);
//  이 루프가 만들 수 있는 키 = tc_attDraft:<누구든>:2099-*
const LOOP_KEYS_JS = `(function(){ const a = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('tc_attDraft:') === 0 && k.indexOf(':2099-') > 0) a.push(k); } return a; })()`;
const loopKeys = (C) => C.J(LOOP_KEYS_JS);
const dropLoopKeys = (C) => C.ev(`(function(){ const a = ${LOOP_KEYS_JS}; a.forEach(function(k){ localStorage.removeItem(k); });
  if (typeof __attDraftMem !== 'undefined') [...__attDraftMem.keys()].forEach(function(k){ if (k.indexOf(':2099-') > 0) __attDraftMem.delete(k); });
  return a.length; })()`);
//  근태 창 안에서 블록 i 의 내용 칸과 시간 칸, 자유 메모에 쓴다(실제 input 처리기)
const typeBlock = (i, text) => A.ev(`(function(){ const t = document.querySelector('#atBlocks textarea[data-bt="${i}"]'); if (!t) return 0; t.focus(); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const typeMemo = (text) => A.ev(`(function(){ const t = document.querySelector('#atBlocks textarea[data-memo]'); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
//  블록을 모두 ✕ 로 지우고 [+ 과제 추가] 메뉴로 list 를 차례로 더한 뒤 내용과 시간을 쓴다(모두 실제 처리기). 자유 메모도 쓴다.
const setBlocks = (memo, list) => A.ev(`(function(){
  let guard = 50; while (ATE.blocks.length && guard--) document.querySelector('#atBlocks [data-bx="0"]').click();
  const L = ${JSON.stringify(list)};
  for (let i = 0; i < L.length; i++) {
    if (document.getElementById('atAddMenu').classList.contains('hidden')) document.getElementById('atAdd').click();   // 체크 목록은 열어 둔 채 이어서 고른다
    const it = [].find.call(document.querySelectorAll('#atAddList [data-addname]'), function(b){ return b.dataset.addname === L[i].name; });
    if (!it || it.getAttribute('aria-checked') === 'true') return 'noitem:' + L[i].name; it.click();
    const t = document.querySelector('#atBlocks textarea[data-bt="' + i + '"]'); t.value = L[i].text; t.dispatchEvent(new Event('input', { bubbles: true }));
    const h = document.querySelector('#atBlocks input[data-bh="' + i + '"]'); h.value = String(L[i].hours); h.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (!document.getElementById('atAddMenu').classList.contains('hidden')) document.getElementById('atAddDone').click();
  const m = document.querySelector('#atBlocks textarea[data-memo]'); m.value = ${JSON.stringify(memo)}; m.dispatchEvent(new Event('input', { bubbles: true }));
  return 'ok'; })()`);
//  지금 블록과 메모(비교용)
const curBlocks = () => A.J(`({ memo: ATE.memo, blocks: ATE.blocks.map(function(b){ return { name: b.name, hours: b.hours, text: b.text }; }) })`);
const setSel = (id, v) => A.ev(`(function(){ const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const click = (C, id) => C.ev(`(function(){ const b = document.getElementById(${JSON.stringify(id)}); if (!b) return 'none'; if (b.disabled) return 'disabled'; b.click(); return 'ok'; })()`);
const shown = (C, id) => C.ev(`(function(){ const e = document.getElementById(${JSON.stringify(id)}); if (!e || e.classList.contains('hidden')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`);
//  근태 창을 강제로 닫는다(정리, 전제). 보내는 중 표지와 글을 내려 놓고 window.close()(호스트가 숨긴다). 임시 저장을 다시 쓰지 않게 ATE.p 를 비운다.
//    숨겨 둔 창은 페이지가 살아 있으므로 이 루프의 기록기(__atLoopW)를 걷어 원래 hpost, toast, submitDaily 로 되돌린다.
async function forceCloseAttend() {
  for (const t of await attendTargets()) {
    try {
      if (!A || A.closed || A.targetId !== t.id) { if (A) A.close(); A = await Cdp.attach(t); }
      await A.ev(`(function(){ const hid = ${HIDDEN_JS};
        if (!hid) { try { ATE.armed = false; ATE.sending = false; clearTimeout(ATE.wd); clearTimeout(ATE.timer); ATE.timer = null; ATE.p = null; } catch (_) {} }
        ${LOOP_KEYS_JS}.forEach(function(k){ localStorage.removeItem(k); });
        const R = window.__atLoopW; if (R) { hpost = R.orig.hpost; toast = R.orig.toast; Platform.report.submitDaily = R.orig.submitDaily; delete window.__atLoopW; }
        if (!hid) { try { window.close(); } catch (_) {} } return 1; })()`).catch(() => 0);
    } catch (_) { /* 붙지 못했다 */ }
  }
  return await waitAttendTarget({ gone: true, timeout: 8000 });
}

/* ── 본체 ── */
console.log('═'.repeat(74));
console.log(`근태 탭과 근태 보고 창 실동작 루프, 포트 ${OPT.port}, 시험 날짜 ${D}, ${D2}`);
console.log('═'.repeat(74));

let started = false, healthyAtEnd = null, cleaned = null, notReady = false;
let tab0 = 'personal', pcalKey = '', pcalRaw0 = undefined, kind0 = 'day', pinKey = '', pinRaw0 = undefined, setKey = '', setRaw0 = undefined;

async function main() {
  let mt;
  try { mt = (await pageTargets()).find((x) => isMainUrl(x.url)); }
  catch (e) { throw new Error(`CDP 에 붙지 못했다(포트 ${OPT.port}). 위젯을 TC_DEBUG_PORT=${OPT.port} 로 띄웠나요? (${e.message})`); }
  if (!mt) throw new Error(`메인 창 page 대상이 없습니다(포트 ${OPT.port})`);
  M = await Cdp.attach(mt);

  /* ── O0 전제 ── */
  head('O0 전제: 로그인, 정상 연결, 새 빌드, 지난 실행 잔재 정리');
  if (await M.ev("typeof atOpen !== 'function' || typeof ATTENDWIN === 'undefined' || typeof atEdOpen !== 'function' || typeof atParseReport !== 'function' || typeof window.__attendNavFromWin !== 'function' || !document.getElementById('pcTabAttend')")) {
    notReady = true; undecide('O0 기능 존재', '위젯에 atOpen, ATTENDWIN, atParseReport(과제 블록), #pcTabAttend 가 없다. 낡은 빌드다(빌드 후 재시작)'); return;
  }
  const user = await M.ev("(typeof currentUser !== 'undefined' && currentUser && currentUser.loginId) || ''");
  if (!user) { notReady = true; undecide('O0 로그인', '위젯이 로그인 상태가 아니다'); return; }
  if (!(await M.waitFor(isHealthy, 30000, 250))) {
    notReady = true; undecide('O0 정상 연결', '시작 상태가 정상이 아니다: ' + JSON.stringify(await M.J('({ conn: conn, bootOk: bootOk, unsaved: unsaved })'))); return;
  }
  ok('O0 로그인, conn ok, bootOk, 메인 창은 근태 창이 아니다', (await M.ev('ATTENDWIN')) === false, `login=${user}`);
  tab0 = await M.ev('PCAL.tab');
  kind0 = await M.ev("ATT.kind || 'day'");   // 근태 탭 [일간][주간] 기억(결정 13). 일간 루프는 [일간]에서 돌리고 끝나면 되돌린다
  pcalKey = await M.ev('pcPrefsKey()');
  pcalRaw0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(pcalKey)}); } catch (_) { return null; } })()`);
  //  고정 과제(핀, tc_attPin:<계정>)는 사용자 설정이다. 새 날의 처음 블록에 빈 고정 블록을 더하므로 이 루프 동안 비우고 끝나면 되돌린다(2026-11-27)
  pinKey = await M.ev('AT_PIN_PREFIX + atWho()');
  pinRaw0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(pinKey)}); } catch (_) { return null; } })()`);
  await M.ev(`(function(){ try { localStorage.removeItem(${JSON.stringify(pinKey)}); AT_PIN_MEM.clear(); } catch (_) {} return 1; })()`);
  //  근태 보고 설정(tc_attSet:<계정>, docs/ATTEND-SETTINGS.md)도 사용자 설정이다. A3 은 처음 출처를 개인 일정으로 보므로 자동 가져오기를 개인 일정으로 두고 끝에 저장 통째로 되돌린다
  setKey = await M.ev('ATS_PREFIX + atWho()');
  setRaw0 = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(setKey)}); } catch (_) { return null; } })()`);
  await M.ev(`(function(){ atsSet('daily.auto', 'cal', atWho()); return 1; })()`);
  vlog('기록기:', await M.ev(INSTALL_M));
  ok('O0 메인 창 netcus 명령 차단(hpost)과 보고서 전송 가로채기 설치', await M.ev(`!!window.__atLoop && hpost !== window.__atLoop.orig.hpost`));
  started = true;
  if ((await attendTargets()).length) {
    if ((await shownAttendTargets()).length) note('근태 창이 떠 있어 닫는다(호스트가 숨긴다)');
    ok('O0 근태 창은 숨김(떠 있던 창은 닫고, 숨겨 둔 창에 남은 기록기는 걷었다)', await forceCloseAttend());
  }
  const left0 = await dropLoopKeys(M);
  if (left0) note(`지난 실행의 2099 임시 저장 키 ${left0}건을 지웠다`);
  ok('O0 잔재 없음(보이는 근태 창 없음, 2099 키 없음)', !(await shownAttendTargets()).length && !(await loopKeys(M)).length);

  /* ── A1 근태 탭 ── */
  head('A1 근태 탭: 달력이 보이고 이번 달을 실제로 읽어 그린다, 미보고 표시 없음');
  const m1 = await markM();
  await M.ev(`(function(){ if (ATT.screen === 'wedit') ATT.screen = 'month'; ATT.kind = 'day'; return 1; })()`);
  await M.ev(`pcSetTab('attend', { force: true }); 1`);   // 위젯이 근태 탭을 기억해 근태 탭으로 떴어도 이번 달을 다시 읽게 한다
  ok('A1 탭 상태(at-on, 근태 탭 선택, 개인 달력 숨김)', await M.ev(`PCAL.tab === 'attend' && document.body.classList.contains('at-on') && document.getElementById('pcTabAttend').getAttribute('aria-selected') === 'true'
    && getComputedStyle(document.querySelector('main > .cal')).display === 'none'`));
  ok('A1 근태 화면(#atView, #atMonth)이 보이고 보고 화면은 숨김', (await shown(M, 'atView')) && (await shown(M, 'atMonth')) && !(await shown(M, 'atEd')));
  const loaded1 = await M.waitFor(`!ATT.loading && !!ATT.from`, 15000);
  const R1 = await M.J(`(function(){ const R = pcMonthRange(todayYmd()); return { from: R.from, to: R.to, weeks: R.weeks, y: R.y, m: R.m }; })()`);
  const L1 = (await sinceM(m1)).filter((x) => x.req === 'reportDailyList');
  ok('A1 reportDailyList 를 이번 달 범위로 실제로 읽었다(성공 회신)', loaded1 && L1.some((x) => x.from === R1.from && x.to === R1.to && x.ok === true), JSON.stringify(L1));
  const st1 = await M.J(`({ err: ATT.err, from: ATT.from, to: ATT.to, rows: ATT.rows.size, cells: document.querySelectorAll('#atGrid .at-day').length,
    has: document.querySelectorAll('#atGrid .at-day[data-has]').length, range: document.getElementById('btnTitle').textContent, navShown: !!document.getElementById('btnPrev').offsetParent,
    sum: (document.getElementById('atMonSum') || {}).textContent, text: document.getElementById('atMonth').textContent })`);
  ok('A1 읽기 오류 없음, 읽은 범위 = 이번 달 격자', st1.err === '' && st1.from === R1.from && st1.to === R1.to, JSON.stringify({ err: st1.err, from: st1.from, to: st1.to }));
  //  2026-11-26 부터 근태 달의 제목과 이동은 상단바 이동 줄(#btnTitle, #btnPrev)이다
  ok('A1 격자 칸 수 = 주 수 x 7, 상단바 제목에 이번 달', st1.cells === R1.weeks * 7 && st1.range === `${R1.y}년 ${R1.m + 1}월` && st1.navShown, `${st1.cells}칸 ${st1.range}`);
  ok('A1 보고 표시 칸 수 = 읽은 행 수', st1.has === st1.rows, `칸 ${st1.has}, 행 ${st1.rows}(${L1.map((x) => x.n).join(',')})`);
  ok('A1 요약 줄(보고 n일, 초과 합계)', /^보고 \d+일/.test(st1.sum || '') && /초과 합계 \d+시간/.test(st1.sum || ''), st1.sum);
  ok('A1 미보고 표시는 없다', !/미보고/.test(st1.text || ''));

  /* ── A2 열기 ── */
  head('A2 열기: 2099-12 로 옮겨 2099-12-02 칸을 누른다, 근태 창이 그 날짜로 뜬다');
  await M.ev(`(async function(){ ATT.anchor = '2099-12-01'; await atLoadMonth(); return 1; })()`);
  ok('A2 근태 달력이 2099년 12월(읽기 성공)', await M.ev(`ATT.err === '' && ATT.from <= ${JSON.stringify(D)} && ATT.to >= ${JSON.stringify(D2)} && !!document.querySelector('#atGrid .at-day[data-date="${D}"]')`));
  const m2 = await markM();
  const c2 = await M.ev(`(function(){ const c = document.querySelector('#atGrid .at-day[data-date="${D}"]'); if (!c) return 'nocell'; c.click(); return 'ok'; })()`);
  ok('A2 2099-12-02 칸을 눌렀다(칸 클릭 처리기 = atOpen)', c2 === 'ok', c2);
  const t2 = await attachAttend(D, 20000);
  ok('A2 근태 창 대상(?win=attend)이 떴고 그 날짜로 열렸다', !!t2, t2 ? t2.url : JSON.stringify((await pageTargets()).map((x) => x.url)));
  if (!t2) { notReady = true; undecide('A2 이후', '근태 창에 붙지 못해 나머지를 증명하지 못한다'); return; }
  const L2 = await sinceM(m2);
  ok('A2 메인 창이 attendOpen 을 보냈고 성공 회신', L2.some((x) => x.req === 'attendOpen' && x.date === D && !x.refresh && x.ok === true), JSON.stringify(L2.map((x) => [x.req, x.date || x.from, x.ok])));
  vlog('근태 창 기록기:', await A.ev(INSTALL_A));
  const w2 = await A.J(`({ aw: ATTENDWIN, title: document.title, h: (document.getElementById('atEdTitle') || {}).textContent, date: (document.getElementById('atEdDate') || {}).textContent,
    boot: typeof bootOk === 'undefined' ? null : bootOk, user: (typeof currentUser !== 'undefined' && currentUser) ? currentUser.loginId : null,
    entries: (typeof state === 'object' && state && state.entries) ? Object.keys(state.entries).length : 0, back: getComputedStyle(document.getElementById('atBack')).display,
    tabs: (function(){ const t = document.getElementById('pcTabs'); return !!t && t.getBoundingClientRect().height > 0; })(), me: ATE.p && ATE.p.me })`);
  ok('A2 문서 제목 = 근태 보고 + 날짜', w2.title === '근태 보고 ' + LAB[D], w2.title);
  ok('A2 머리 = 근태 보고, 날짜 표시', w2.h === '근태 보고' && w2.date === LAB[D], `${w2.h} / ${w2.date}`);
  ok('A2 보고 화면과 과제 블록이 보인다(← 근태 달력, 탭 줄은 없다)', (await shown(A, 'atEd')) && (await shown(A, 'atBlocks')) && w2.back === 'none' && !w2.tabs);
  ok('A2 내 달력을 부팅하지 않았다(bootOk 아님, 로그인 사용자 없음, 일정 0)', w2.aw === true && w2.boot !== true && !w2.user && w2.entries === 0, JSON.stringify({ boot: w2.boot, user: w2.user, entries: w2.entries }));
  ok('A2 payload 의 내 신원이 메인 창과 같다', !!w2.me && String(w2.me.userId) === String(await M.ev('__bootMeta.userId')) && w2.me.loginId === user, JSON.stringify(w2.me));
  await sleep(3000);
  const L2b = (await sinceM(m2)).filter((x) => x.req === 'attendOpen');
  ok('A2 창이 뜬 뒤 새로 읽기가 되풀이되지 않는다(3초 동안 attendOpen 3번 이하)', L2b.length <= 3, `${L2b.length}번 ${JSON.stringify(L2b.map((x) => x.refresh))}`);

  /* ── A3 불러오기 패널과 과제 블록 ── */
  head('A3 불러오기 패널과 과제 블록: 옵션은 패널만, 불러오기는 왼쪽 블록을 묻지 않고 바꾸고, 과제 추가, 패널은 늘 가져오기, 작성 취소');
  const p3 = await A.J(`({ rows: ATE.p.source.rows.map(function(r){ return r.name; }), projects: ATE.p.projects.map(function(x){ return x.name; }), cards: document.querySelectorAll('#atCards .at-card').length,
    pick: document.getElementById('atPick').textContent, none: (document.querySelector('#atCards .at-none') || {}).textContent || '', skip: document.getElementById('atOSkip').checked, src: ATE.src })`);
  ok('A3 payload 의 과제가 둘 이상(출처 행)', p3.rows.length >= 2, JSON.stringify(p3.rows.slice(0, 4)));
  ok('A3 payload 의 과제 목록(projects) = 메인 창 내 과제 목록', same(p3.projects, await M.J('state.categories.map(function(c){ return c.name; })')), JSON.stringify(p3.projects.slice(0, 4)));
  ok('A3 처음은 개인 일정 출처(cal), 기록 없는 과제 제외 켬', p3.src === 'cal' && p3.skip === true);
  vlog('처음 패널:', p3.cards, p3.pick, p3.none);
  const b3 = await curBlocks();
  ok('A3 처음 블록 = 처음 체크로 한 번 불러온 블록, 자유 메모는 비어 있다', same(b3.blocks, await A.J('atLoadBlocks().map(function(b){ return { name: b.name, hours: b.hours, text: b.text }; })')) && b3.memo === '');
  ok('A3 블록이 보인다(과제명은 글자, 자물쇠 없음, 시간 숫자 칸, ▲ ▼ 없음, 자유 메모가 맨 위)', await A.ev(`(function(){ const n = ATE.blocks.length; if (n !== document.querySelectorAll('#atBlocks .at-blk[data-bi]').length) return false;
    if (!n) return !!document.querySelector('#atBlocks textarea[data-memo]'); const h = document.querySelector('#atBlocks .at-blk[data-bi="0"]');
    return !h.querySelector('.at-lock') && !!h.querySelector('.at-bn') && h.querySelector('input[data-bh]').type === 'number' && !h.querySelector('[data-bup], [data-bdn]') && !!document.querySelector('#atBlocks').firstElementChild.querySelector('textarea[data-memo]'); })()`));
  await A.ev(`(function(){ const c = document.getElementById('atOSkip'); c.click(); return c.checked; })()`);
  const p3b = await A.J(`({ cards: document.querySelectorAll('#atCards .at-card').length, checked: document.querySelectorAll('#atCards input[data-atid]:checked').length,
    pick: document.getElementById('atPick').textContent })`);
  ok('A3 기록 없는 과제 제외를 끄면 모든 과제 카드(모두 체크)', p3b.cards === p3.rows.length && p3b.checked === p3.rows.length && p3b.pick === `과제 ${p3.rows.length} / ${p3.rows.length}개 선택`, JSON.stringify(p3b));
  ok('A3 옵션을 바꿔도 왼쪽 블록은 그대로', same(await curBlocks(), b3));
  await A.ev(`(function(){ const c = document.getElementById('atODesc'); c.click(); return 1; })()`);
  ok('A3 설명 포함을 꺼도 왼쪽 블록은 그대로', same(await curBlocks(), b3));
  await A.ev(`(function(){ const c = document.getElementById('atODesc'); c.click(); return 1; })()`);
  //  둘째 카드만 끈다 → n-1 / n
  await A.ev(`(function(){ const c = document.querySelectorAll('#atCards input[data-atid]')[1]; c.click(); return c.checked; })()`);
  ok('A3 카드 하나를 끄면 선택 수가 준다', (await A.ev(`document.getElementById('atPick').textContent`)) === `과제 ${p3.rows.length - 1} / ${p3.rows.length}개 선택`);
  ok('A3 불러오기를 눌렀다', (await click(A, 'atLoad')) === 'ok');
  await sleep(150);
  const t3 = await curBlocks();
  //  4-2(2026-11-16): 불러온 과제만 덮는다. 끈 과제의 블록은 원래 있었으면 그대로 남고, 없었으면 생기지 않는다.
  const off3 = b3.blocks.find((b) => b.name === p3.rows[1]);
  ok('A3 체크한 과제는 블록이 되고 끈 과제의 블록은 그대로(있었으면 남고 없었으면 없다), 기록 없는 과제는 0시간', p3.rows.filter((n, i) => i !== 1).every((n) => t3.blocks.some((b) => b.name === n)) && t3.blocks[0].name === p3.rows[0]
    && (off3 ? same(t3.blocks.find((b) => b.name === p3.rows[1]), off3) : !t3.blocks.some((b) => b.name === p3.rows[1]))
    && t3.blocks.every((b) => typeof b.hours === 'number' && b.hours >= 0), JSON.stringify(t3.blocks.slice(0, 3).map((b) => [b.name, b.hours])));
  await typeBlock(0, t3.blocks[0].text + '\n- 루프가 고친 줄');
  ok('A3 고친 뒤 불러오기를 눌렀다', (await click(A, 'atLoad')) === 'ok');
  await sleep(150);
  ok('A3 묻지 않고 바로 불러온 블록으로 바뀐다(덮어쓰기 확인 없음)', !(await A.ev(`!!document.getElementById('atConfirm')`)) && same(await curBlocks(), t3));
  //  과제 추가 메뉴: 이미 있는 과제는 흐리고, 없는 과제를 고르면 0시간 블록이 맨 끝에 생긴다
  const add3 = await A.J(`(function(){ document.getElementById('atAdd').click(); const L = [].map.call(document.querySelectorAll('#atAddList [data-addname]'), function(b){ return { n: b.dataset.addname, off: b.getAttribute('aria-checked') === 'true' }; });
    return { open: !document.getElementById('atAddMenu').classList.contains('hidden'), L: L }; })()`);
  const used3 = new Set(t3.blocks.map((b) => b.name));
  ok('A3 과제 추가 메뉴 = 내 과제 목록(체크 목록), 이미 블록이 있는 과제는 체크됨', add3.open && same(add3.L.map((x) => x.n), p3.projects) && add3.L.every((x) => x.off === used3.has(x.n)), JSON.stringify(add3.L.slice(0, 4)));
  const free3 = add3.L.find((x) => !x.off);
  if (free3) {
    await A.ev(`(function(){ [].find.call(document.querySelectorAll('#atAddList [data-addname]'), function(b){ return b.dataset.addname === ${JSON.stringify(free3.n)}; }).click(); return 1; })()`);
    const a3 = await curBlocks();
    const order3 = a3.blocks.map((b) => p3.projects.indexOf(b.name)).filter((i) => i >= 0);
    ok('A3 고른 과제가 0시간 빈 블록으로 캘린더 순서 자리에 생기고 메뉴는 열려 있다', a3.blocks.some((b) => same(b, { name: free3.n, hours: 0, text: '' })) && same(order3, order3.slice().sort((x, y) => x - y)) && (await shown(A, 'atAddMenu')),
      JSON.stringify(a3.blocks.map((b) => b.name)));
    await click(A, 'atAddDone');
  } else { await A.ev(`(function(){ document.getElementById('atAdd').click(); return 1; })()`); note('모든 과제에 블록이 있어 과제 추가는 건너뛴다'); }
  //  일간 미리보기 탭은 없앴다(FEEDBACK-1118 항목 9): 패널은 늘 가져오기, 왼쪽 블록이 곧 보낼 글. [글로 보기]도 없다
  ok('A3 [글로 보기]가 없다', await A.ev(`!document.getElementById('atAsText')`));
  ok('A3 일간 패널에 탭 줄과 미리보기가 없고 가져오기가 보인다', (await A.ev(`!document.querySelector('#atPanel [data-attab]') && !document.getElementById('atPreview') && document.getElementById('atPanel').getAttribute('aria-label') === '가져오기 패널'`)) && (await shown(A, 'atImp')));
  await typeMemo('* 루프 메모');
  await sleep(400);
  ok('A3 조립 글은 자유 메모가 먼저, 머리 상태는 작성 중, 작성 취소가 켜진다', await A.ev(`atCompose(ATE.blocks, ATE.memo).indexOf('* 루프 메모') === 0 && document.getElementById('atState').textContent === '작성 중' && !document.getElementById('atCancel').disabled`));
  ok('A3 보이는 것을 되풀이하는 안내 글이 없다(정렬 안내, 자유 메모 머리 안내, 불러오기 옆 안내)', await A.ev(`!document.querySelector('.at-sorthint') && !document.querySelector('#atBlocks .at-memo .at-hint') && !document.querySelector('#atImpFoot .at-hint')`));
  //  작성 취소(FEEDBACK-1118 항목 8): 묻지 않고 그날 임시 저장을 지우고 처음 상태로. 안내도 되살리기도 없다. [전체 초기화]는 없다
  ok('A3 [전체 초기화]가 없다', await A.ev(`!document.getElementById('atReset')`));
  ok('A3 작성 취소를 눌렀다', (await click(A, 'atCancel')) === 'ok');
  ok('A3 작성 취소 = 처음 상태(고친 것 없음), 임시 저장 없음, 묻지 않고 되살리기 없음, 단추는 다시 잠김', await A.ev(`!atDirty() && attDraftGet(ATE.date) == null && ATE.src === 'cal' && ATE.srcDate === ATE.date
    && !document.getElementById('atAsk') && document.getElementById('atMsg').textContent === '' && !document.getElementById('atUndo') && document.getElementById('atCancel').disabled && document.getElementById('atState').textContent === ''`));
  //  다음 A3b 가 빈 왼쪽에서 불러오기를 보도록 블록을 비운다(✕ 로 지운 것과 같다)
  await A.ev(`(function(){ ATE.memo = ''; ATE.blocks = []; atBlocksRender(); atOnEdit(); return 1; })()`);
  ok('A3 근태 목록에 미기록과 숨긴 값(7, 9, 10, 11)이 없고 기본은 정근 또는 그날 근태', await A.ev(`(function(){ const o = [].map.call(document.getElementById('atStatus').options, function(x){ return x.value; }); const v = document.getElementById('atStatus').value;
    return o.indexOf('') < 0 && o.filter(function(x){ return x !== v; }).every(function(x){ return !ATTEND_STATUS_HIDDEN.has(x); }) && !!v; })()`));
  ok('A3 회사 달력 표시 미리 보기와 한 칸 글이 없다', await A.ev(`!document.getElementById('atPv') && !document.getElementById('atText')`));

  /* ── A3b 가져오기 캘린더(다른 날짜, 호스트와 메인 창을 거치는 중계) ── */
  head('A3b 가져오기 캘린더: 다른 날짜를 고르면 attendSourceReq, 메인 창 __attendSourceFor, attendSourcePush, __attendSource 로 그날 기록이 온다');
  const TD = await M.ev('todayYmd()');
  ok('A3b 패널 탭 없음, 출처 단추(개인 일정, 이전 보고), 날짜 칸(처음 값 = 보는 날짜)', (await A.ev(`!document.querySelector('#atPanel [data-attab]')`))
    && same((await A.J(`[].map.call(document.querySelectorAll('[data-atsrc]'), function(b){ return b.textContent; })`)), ['개인 일정', '이전 보고']) && (await A.ev(`document.getElementById('atSrcDate').value`)) === D);
  const p3c = await A.ev('__atLoopW.posts.length');
  await A.ev(`(function(){ const s = document.getElementById('atSrcDate'); s.value = ${JSON.stringify(TD)}; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
  const got3c = await A.waitFor(`ATE.cal.date === ${JSON.stringify(TD)} && !ATE.cal.loading && !!ATE.cal.source`, 10000, 100);
  ok('A3b 근태 창이 attendSourceReq(오늘)을 보냈다', (await A.J(`__atLoopW.posts.slice(${p3c}).map(function(p){ return p.cmd + ':' + (p.date || ''); })`)).includes('attendSourceReq:' + TD));
  ok('A3b 중계 회신이 왔다(__attendSource, 10초 안)', got3c, JSON.stringify(await A.J(`({ date: ATE.cal.date, loading: ATE.cal.loading, err: ATE.cal.err })`)));
  const srcM = await M.J(`(function(){ const s = atBuildSource(${JSON.stringify(TD)}); return { names: s.rows.map(function(r){ return r.name; }), hours: s.hours }; })()`);
  const srcA = await A.J(`({ names: ATE.cal.source ? ATE.cal.source.rows.map(function(r){ return r.name; }) : null, hours: ATE.cal.source ? ATE.cal.source.hours : null })`);
  ok('A3b 받은 기록 = 메인 창이 그 날짜로 만든 기록(과제 목록과 시간)', same(srcA, srcM), JSON.stringify({ a: srcA.names && srcA.names.slice(0, 3), m: srcM.names.slice(0, 3) }));
  const c3c = await A.J(`({ cards: document.querySelectorAll('#atCards .at-card').length, items: atPanelItems().length, date: ATE.date })`);
  ok('A3b 카드 = 그 날짜의 출처 과제, 보는 날짜는 그대로', c3c.cards === c3c.items && c3c.date === D, JSON.stringify(c3c));
  if (c3c.items > 0) {
    await click(A, 'atLoad'); await sleep(150);
    //  A3 끝에서 왼쪽을 비워 두어 합친 결과 = 불러온 블록(4-2)
    ok('A3b 빈 왼쪽에 불러오기가 그 날짜의 블록(공수표 시간)을 바로 넣는다',same((await curBlocks()).blocks, await A.J('atLoadBlocks().map(function(b){ return { name: b.name, hours: b.hours, text: b.text }; })'))
      && same((await curBlocks()).blocks.map((b) => b.hours), (await A.J('atCalRows().map(function(r){ return r.hours == null ? 0 : r.hours; })'))));
  } else note('오늘 캘린더에 기록이 있는 과제가 없어 불러오기는 건너뛴다(카드 0)');

  /* ── A3c 가져오기 이전 보고(DB 읽기만, reportDailyList 하루) ── */
  head('A3c 가져오기 이전 보고: 어제 이 앱으로 보낸 보고를 reportDailyList 로 읽는다(쓰기 없음, 회사 사이트 명령 없음)');
  const ND = await M.ev('addDays(todayYmd(), -1)');
  await A.ev('(function(){ const s = document.getElementById("atSrcDate"); s.value = ' + JSON.stringify(ND) + '; s.dispatchEvent(new Event("change", { bubbles: true })); return 1; })()');
  const p3n = await A.ev('__atLoopW.posts.length');
  await A.ev(`(function(){ document.querySelector('[data-atsrc="prev"]').click(); return 1; })()`);
  const got3n = await A.waitFor(`!ATE.prev.loading && ATE.prev.date === ${JSON.stringify(ND)}`, 20000, 200);
  const n3 = await A.J(`({ err: ATE.prev.err, has: ATE.prev.content != null, len: ATE.prev.content == null ? -1 : ATE.prev.content.length, items: atPanelItems().length,
    cards: document.querySelectorAll('#atCards .at-card').length, none: (document.querySelector('#atCards .at-none') || {}).textContent || '' })`);
  const sent3n = await A.J(`__atLoopW.posts.slice(${p3n}).map(function(p){ return p.cmd; })`);
  ok('A3c reportDailyList 로 읽었고 회사 사이트 명령은 없다', sent3n.includes('reportDailyList') && !sent3n.some((c) => /^netcus/i.test(c)) && same(await A.J('__atLoopW.blocked'), []), JSON.stringify(sent3n));
  ok('A3c 회신이 왔고 오류가 없다', got3n && n3.err === '', JSON.stringify(n3));
  ok('A3c 보고가 있으면 카드(자유 메모, 블록, 과제 미정), 없으면 없는 날 안내', n3.has ? (n3.items === n3.cards) : /^보고 없음$/.test(n3.none), JSON.stringify(n3));
  if (n3.items > 0) {
    await A.ev(`(function(){ window.__pre3n = ATE.blocks.map(function(b){ return [b.name, b.hours, b.text]; }); return 1; })()`);
    await click(A, 'atLoad'); await sleep(150);
    //  4-2(2026-11-16): 불러온 과제는 이전 보고 내용으로 덮이고(한 과제 한 블록), 불러오지 않은 과제의 블록은 그대로, 순서는 캘린더 순서(과제 미정은 맨 끝)
    ok('A3c 불러오기가 이전 보고의 과제 블록만 바로 덮고 나머지는 그대로 둔다(캘린더 순서, 과제 미정은 맨 끝, &nbsp; 없이)', await A.ev(`(function(){
      const cur = ATE.blocks.map(function(b){ return [b.name, b.hours, b.text]; }), imp = atLoadBlocks().filter(function(b){ return b.name; }), inm = imp.map(function(b){ return b.name; });
      const s = function(x){ return JSON.stringify(x); };
      const okImp = imp.every(function(b){ const hit = cur.filter(function(c){ return c[0] === b.name; }); return hit.length === 1 && s(hit[0]) === s([b.name, b.hours, b.text]); });
      const okKeep = window.__pre3n.filter(function(p){ return p[0] && inm.indexOf(p[0]) < 0; }).every(function(p){ return cur.some(function(c){ return s(c) === s(p); }); });
      const okSort = s(atSortedCopy(ATE.blocks, atProjNames()).map(function(b){ return b.name; })) === s(ATE.blocks.map(function(b){ return b.name; }));
      return okImp && okKeep && okSort && ATE.blocks.every(function(b){ return b.text.indexOf('&nbsp;') < 0; }); })()`));
    const once3n = await curBlocks();
    await click(A, 'atLoad'); await sleep(150);
    ok('A3c 불러오기를 두 번 눌러도 블록이 같다(4-2)', same(await curBlocks(), once3n));
  }
  note(`이전 보고 어제 ${n3.has ? n3.len + '자' : '없음'}, 카드 ${n3.items}개`);
  //  캘린더 출처, 보는 날짜로 되돌리고 처음 상태로 돌려 둔다(다음 단계가 깨끗한 상태에서 시작한다)
  await A.ev(`(function(){ document.querySelector('[data-atsrc="cal"]').click(); const s = document.getElementById('atSrcDate'); s.value = ${JSON.stringify(D)}; s.dispatchEvent(new Event('change', { bubbles: true })); atFillSelects(ATE.base.status, ATE.base.overtime); ATE.memo = ATE.base.memo || ''; ATE.blocks = ATE.base.blocks.map(function(b){ return Object.assign({}, b); }); atBlocksRender(); attDraftDel(ATE.date); atOnEdit(false); return 1; })()`);
  ok('A3c 정리: 출처 캘린더, 날짜는 보는 날짜, 고친 것 없음', await A.ev(`ATE.src === 'cal' && ATE.srcDate === ${JSON.stringify(D)} && !atDirty()`));

  /* ── A3d 근태 보고 설정: 자동 가져오기(미사용, 이전 보고)와 [작성 취소] ── */
  head('A3d 근태 보고 설정: 일간 톱니로 창 열기, 자동 가져오기 미사용과 이전 보고를 [작성 취소]로 확인, 개인 일정으로 되돌리기');
  //  설정 창에서 자동 가져오기 하나를 고르고 닫는다. 그다음 메모를 고쳐 [작성 취소]를 눌러 처음 상태를 다시 만든다
  const pickAuto = async (v) => A.J(`(function(){ document.getElementById('atGear').click(); const ov = document.getElementById('atsModal'); const open = isOverlayOpen(ov);
    const tab = (document.querySelector('#atsTabs .ats-t.on') || { dataset: {} }).dataset.atstab || '';
    const items = [].map.call(document.querySelectorAll('#atsPane [data-atskey="daily.auto"]'), function(b){ return b.textContent + ':' + b.getAttribute('aria-checked'); });
    document.querySelector('#atsPane [data-atskey="daily.auto"][data-atsval="' + ${JSON.stringify(v)} + '"]').click();
    const saved = atsGet('daily.auto'); closeModal(ov);
    return { open: open, tab: tab, items: items, saved: saved, closed: !isOverlayOpen(ov) }; })()`);
  const cancelNow = async () => { await A.ev(`(function(){ const t = document.querySelector('#atBlocks textarea[data-memo]'); t.value = '* 루프 설정'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); return click(A, 'atCancel'); };
  const s3d = await pickAuto('none');
  ok('A3d 일간 톱니가 설정 창을 일간 분류로 연다(자동 가져오기 세 선택지, 지금 값 개인 일정), 미사용을 고르면 바로 저장하고 창은 닫힌다',
    s3d.open && s3d.tab === 'daily' && same(s3d.items, ['개인 일정:true', '이전 보고:false', '미사용:false']) && s3d.saved === 'none' && s3d.closed, JSON.stringify(s3d));
  ok('A3d 미사용: [작성 취소]를 눌렀다', (await cancelNow()) === 'ok');
  ok('A3d 미사용: 처음 블록 없음(고정 과제는 루프 동안 비움), 패널은 개인 일정, 고친 것과 임시 저장 없음', await A.ev(`ATE.blocks.length === 0 && ATE.src === 'cal' && ATE.srcDate === ${JSON.stringify(D)} && !atDirty() && attDraftGet(ATE.date) == null`),
    JSON.stringify(await A.J(`({ n: ATE.blocks.length, src: ATE.src, d: ATE.srcDate })`)));
  const PD = await A.ev(`addDays(${JSON.stringify(D)}, -1)`);
  const p3d = await A.ev('__atLoopW.posts.length');
  const s3e = await pickAuto('prev');
  ok('A3d 이전 보고를 골랐다(바로 저장)', s3e.saved === 'prev' && s3e.closed, JSON.stringify(s3e));
  ok('A3d 이전 보고: [작성 취소]를 눌렀다', (await cancelNow()) === 'ok');
  const got3d = await A.waitFor(`!ATE.prev.loading && ATE.prev.date === ${JSON.stringify(PD)} && !ATE.initWait`, 20000, 200);
  const sent3d = await A.J(`__atLoopW.posts.slice(${p3d}).map(function(p){ return p.cmd; })`);
  ok('A3d 이전 보고: 전날 보고를 reportDailyList 로 읽었다(오류 없음, 회사 사이트 명령 없음)', got3d && (await A.ev('ATE.prev.err')) === '' && (sent3d.includes('reportDailyList') || (await A.ev(`ATE.prev.date === ${JSON.stringify(PD)}`))) && !sent3d.some((c) => /^netcus/i.test(c)), JSON.stringify(sent3d));
  ok('A3d 이전 보고: 패널은 이전 보고와 전날, 처음 블록 = 그 보고의 기본 체크 블록(한 번에), 고친 것과 임시 저장 없음', await A.ev(`ATE.src === 'prev' && ATE.srcDate === ${JSON.stringify(PD)}
    && JSON.stringify(ATE.blocks.map(function(b){ return b.name + '|' + b.hours + '|' + b.text; })) === JSON.stringify(atSortedCopy(atLoadBlocks(), atProjNames()).map(function(b){ return b.name + '|' + b.hours + '|' + b.text; }))
    && !atDirty() && attDraftGet(ATE.date) == null`), JSON.stringify(await A.J(`({ n: ATE.blocks.length, src: ATE.src, d: ATE.srcDate, has: ATE.prev.content != null })`)));
  const s3f = await pickAuto('cal');
  ok('A3d 개인 일정으로 되돌렸다(설정 처음 값)', s3f.saved === 'cal' && s3f.closed, JSON.stringify(s3f));
  await cancelNow();
  ok('A3d 정리: 출처 개인 일정, 보는 날짜, 처음 블록 = 개인 일정 기본 체크 블록, 고친 것 없음', await A.ev(`ATE.src === 'cal' && ATE.srcDate === ${JSON.stringify(D)} && !atDirty() && attDraftGet(ATE.date) == null
    && JSON.stringify(ATE.blocks.map(function(b){ return b.name; })) === JSON.stringify(atSortedCopy(atLoadBlocks(), atProjNames()).map(function(b){ return b.name; }))`));

  /* ── A3e 근태 보고 설정 고정 과제(docs/ATTEND-SETTINGS.md 7.2, 7.3) ── */
  head('A3e 근태 보고 설정 고정 과제: 공통 분류 선택 n개 팝업으로 켜고 끄면 블록 머리와 과제 추가 목록 핀, 선택 n개, 팝업 체크가 같고 블록은 그대로, 끝에 비움');
  //  고정 과제는 O0 에서 비워 두었다(끝에 처음 값으로 되돌린다). 블록이 있는 과제(없으면 첫 과제) 하나를 팝업으로 켜고, 블록 머리 핀(없으면 과제 추가 목록 핀)으로 끈다
  const s3g = await A.J(`(function(){
    const q = function(s){ return document.querySelector(s); };
    const pins = atProjects().filter(atPinnable); if(!pins.length) return { none: true };
    const keys = ATE.blocks.map(function(b){ return b.catId; }).filter(Boolean);
    const P = pins.find(function(x){ return keys.indexOf(x.key) >= 0; }) || pins[0];
    const before = JSON.stringify(ATE.blocks);
    q('#atAdd').click();
    q('#atGear').click(); const ov = q('#atsModal'); const open = isOverlayOpen(ov);
    q('#atsT-common').click();
    const t0 = q('#atsPinBtn .pv').textContent;
    q('#atsPinBtn').click();
    const pop = q('#atsPinPop');
    const names = pop ? [].map.call(pop.querySelectorAll('.fb-opt .nm'), function(e){ return e.textContent; }) : [];
    const vacOut = atProjects().filter(function(x){ return !atPinnable(x); }).every(function(x){ return names.indexOf(x.name) < 0; });
    const opt = pop && pop.querySelector('.fb-opt[data-id="' + P.key + '"]'); if(opt) opt.click();
    const hp = q('#atBlocks button.at-pin[data-pin="' + P.key + '"]'), ap = q('#atAddList button.at-pin[data-pin="' + P.key + '"]');
    const on = { store: Array.from(atPinLoad()), head: hp ? hp.getAttribute('aria-pressed') : '', add: ap ? ap.getAttribute('aria-pressed') : '', text: q('#atsPinBtn .pv').textContent,
      same: JSON.stringify(ATE.blocks) === before, key: AT_PIN_PREFIX + atPrefWho(), cnt: !!pop && !pop.querySelector('.fb-opt .n, .fb-opt .n2') };
    if(hp || ap) (hp || ap).click();
    const off = { store: Array.from(atPinLoad()), sel: opt ? opt.getAttribute('aria-selected') : '', text: q('#atsPinBtn .pv').textContent, same: JSON.stringify(ATE.blocks) === before };
    atpClose(false); closeModal(ov); atAddOpen(false);
    return { open: open, P: P.key, hasHead: !!hp, t0: t0, pop: !!pop, n: names.length, all: pins.length, vacOut: vacOut, on: on, off: off, closed: !isOverlayOpen(ov) && !q('#atsPinPop') };
  })()`);
  if (s3g.none) undecide('A3e 고정 과제', '고정할 수 있는 과제가 없다');
  else {
    ok('A3e 공통 분류의 고정 과제 단추가 선택 0개(루프 동안 비움)이고 팝업이 휴가 묶음 말고 과제마다 한 줄(개수 열 없음)로 열린다', s3g.open && s3g.t0 === '선택 0개' && s3g.pop && s3g.n === s3g.all && s3g.vacOut && s3g.on.cnt, JSON.stringify(s3g));
    ok('A3e 팝업에서 켜면 고정 과제 저장(메인 창과 같은 계정 키)에 들어가고 블록 머리와 과제 추가 목록 핀, 선택 1개가 바로 같다, 블록은 그대로',
      same(s3g.on.store, [s3g.P]) && s3g.on.key === pinKey && s3g.on.add === 'true' && (!s3g.hasHead || s3g.on.head === 'true') && s3g.on.text === '선택 1개' && s3g.on.same, JSON.stringify(s3g.on));
    ok('A3e 블록 머리(또는 과제 추가 목록) 핀으로 끄면 팝업 체크와 선택 0개가 같다, 블록은 그대로', same(s3g.off.store, []) && s3g.off.sel === 'false' && s3g.off.text === '선택 0개' && s3g.off.same, JSON.stringify(s3g.off));
    const mp = await M.ev(`(function(){ try { return localStorage.getItem(${JSON.stringify(pinKey)}); } catch (_) { return null; } })()`);
    ok('A3e 메인 창도 같은 저장(같은 출처)을 본다: 고정 과제 비움, 팝업과 설정 창은 닫힘', s3g.closed && (mp == null || same(JSON.parse(mp).ids, [])), String(mp));
  }

  /* ── A4 임시 저장 ── */
  head('A4 임시 저장: 입력 뒤 2초 안에 키가 생기고({v:2, memo, blocks}) 메인 창에서도 보인다');
  const KEY = await keyIn(A, D);
  ok('A4 키 이름이 두 창에서 같다(tc_attDraft:<who>:날짜)', KEY === (await keyIn(M, D)) && KEY === `tc_attDraft:${await M.ev('rptDraftWho()')}:${D}`, KEY);
  //  자유 메모에 쓴다(블록은 이 계정 과제에 따라 다르지만 메모는 늘 있다)
  const TXT4 = '* 루프 임시 저장\n- 이어 쓰기 시험 줄\n  - 들여 쓴 줄';
  const blocks4 = (await curBlocks()).blocks;
  await typeMemo(TXT4);
  const t4 = Date.now();
  const got4 = await A.waitFor(`localStorage.getItem(${JSON.stringify(KEY)}) !== null`, 2000, 100);
  ok('A4 2초 안에 근태 창 저장소에 키가 생겼다', got4, `${Date.now() - t4}ms`);
  const s4 = await storedIn(A, KEY);
  ok('A4 값 = {v:2, memo, blocks, status, overtime, savedAt}', !!s4 && s4.v === 2 && s4.memo === TXT4 && Array.isArray(s4.blocks) && same(s4.blocks.map((b) => [b.name, b.hours, b.text]), blocks4.map((b) => [b.name, b.hours, b.text]))
    && typeof s4.status === 'string' && typeof s4.overtime === 'number' && !isNaN(Date.parse(s4.savedAt)), JSON.stringify(s4));
  ok('A4 메인 창 저장소에서도 같은 값(같은 출처)', same(await storedIn(M, KEY), s4));
  ok('A4 머리 상태 = 작성 중, title 에 "이 PC에 임시 저장 YYYY-MM-DD HH:MM"(아래 줄 #atSaved 는 없다)', (await A.ev(`!document.getElementById('atSaved') && document.getElementById('atState').textContent === '작성 중'`))
    && /^이 PC에 임시 저장 \d{4}-\d\d-\d\d \d\d:\d\d$/.test(await A.ev(`document.getElementById('atState').title`)));
  const drf4 = await M.waitFor(`!!document.querySelector('#atGrid .at-day[data-date="${D}"] .at-drf')`, 3000, 200);
  if (!drf4) {
    await M.ev('atRenderMonth(); 1');
    ok('A4 메인 근태 달력의 그 칸에 ✎ 작성 중(storage 알림으로는 안 그려져 다시 그려서 확인)', await M.ev(`!!document.querySelector('#atGrid .at-day[data-date="${D}"] .at-drf')`));
    note('메인 창이 storage 알림으로 바로 다시 그리지 않았다(다른 WebView2 창의 저장은 storage 이벤트가 오지 않을 수 있다). 창 포커스나 달 이동 때 다시 그린다');
  } else ok('A4 메인 근태 달력의 그 칸에 ✎ 작성 중(storage 알림으로 다시 그림)', true);

  /* ── A5 닫기 지키기 ── */
  head('A5 닫기: 묻지 않고 닫기, 다시 열어 되살리기, 버리기');
  ok('A5 쓰던 글이 있어도 __winCloseRequest() = close(창 X 는 묻지 않는다)', (await A.ev('window.__winCloseRequest()')) === 'close');
  ok('A5 묻는 창이 없다', !(await A.ev(`!!document.getElementById('atAsk')`)));
  const tid5 = A.targetId;
  await click(A, 'atClose').catch(() => 'closed');
  const gone5 = await waitAttendTarget({ gone: true, timeout: 8000 });
  //  0.25.1 부터 닫기는 창을 숨겨 두고 다음 열기에 다시 쓴다(대상은 남는다). 숨기기 전에 화면을 비운다(at-idle, ATE.p 없음, 날짜 없음)
  ok('A5 [닫기]면 근태 창이 숨겨졌다(같은 대상이 남고 화면을 비웠다)', gone5 && (await attendTargets()).some((t) => t.id === tid5) && (await A.ev(`ATE.date === '' && ATE.blocks.length === 0`)));
  const k5 = await storedIn(M, KEY);
  ok('A5 닫아도 임시 저장은 남는다', !!k5 && k5.memo === TXT4, JSON.stringify(k5));
  await M.ev(`atOpen(${JSON.stringify(D)})`);
  ok('A5 다시 열었다(숨겨 둔 같은 창을 다시 쓴다, 화면 비움 걷힘)', !!(await attachAttend(D, 20000)) && A.targetId === tid5 && (await A.ev(`document.visibilityState === 'visible' && !document.documentElement.classList.contains('at-idle')`)));
  vlog('근태 창 기록기:', await A.ev(INSTALL_A));
  ok('A5 되살림 안내 없이 연다(2026-10-29 사용자)', !(await A.ev(`!!document.getElementById('atRestore')`)));
  ok('A5 글이 되살아났다(자유 메모 칸)', (await A.ev(`ATE.memo === ${JSON.stringify(TXT4)} && document.querySelector('#atBlocks textarea[data-memo]').value === ${JSON.stringify(TXT4)}`)));
  //  처음 상태로 되돌려 쓰면(메모를 비우면) 임시 저장이 지워진다
  await A.ev(`(function(){ const t = document.querySelector('#atBlocks textarea[data-memo]'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); atDraftFlushNow(); return 1; })()`);
  await sleep(200);
  ok('A5 처음 상태와 같아지면 키가 지워졌다(두 창)', (await storedIn(A, KEY)) === null && (await storedIn(M, KEY)) === null);
  ok('A5 처음 상태, 고친 것 없음', await A.ev(`ATE.memo === '' && !atDirty()`));
  ok('A5 고친 것이 없으면 __winCloseRequest() = close(창은 호스트가 닫는다, 여기서는 묻기만)', (await A.ev('window.__winCloseRequest()')) === 'close');

  /* ── A6 날짜 이동 ── */
  head('A6 날짜 이동: › 가 메인 창을 거쳐 같은 창에 2099-12-03 으로, 넘기기 전에 바로 임시 저장');
  const TXT6 = '* 루프 날짜 이동\n- 넘기기 직전 글';
  const tid6 = A.targetId;
  const m6 = await markM();
  const r6 = await A.J(`(function(){ const t = document.querySelector('#atBlocks textarea[data-memo]'); t.value = ${JSON.stringify(TXT6)}; t.dispatchEvent(new Event('input', { bubbles: true }));
    const before = localStorage.getItem(${JSON.stringify(KEY)}); document.getElementById('atNext').click();
    const after = localStorage.getItem(${JSON.stringify(KEY)}); return { before: before, after: after ? JSON.parse(after).memo : null, pending: ATE.navPending }; })()`);
  ok('A6 입력 직후에는 아직 키가 없다(1초 모아 쓰기)', r6.before === null);
  ok('A6 › 를 누르는 즉시 12-02 글을 임시 저장했다', r6.after === TXT6, JSON.stringify(r6));
  ok('A6 넘기는 동안 대기 표시(navPending = 12-03)', r6.pending === D2);
  ok('A6 같은 창이 12-03 으로 돌아왔다', !!(await attachAttend(D2, 20000)) && A.targetId === tid6 && (await attendTargets()).length === 1);
  const L6 = await sinceM(m6);
  ok('A6 메인 창이 attendNav 를 받아 12-03 payload 로 attendOpen', L6.some((x) => x.req === 'attendOpen' && x.date === D2 && !x.refresh && x.ok === true), JSON.stringify(L6.map((x) => [x.req, x.date || x.from, x.ok])));
  ok('A6 근태 창이 보낸 것은 attendNav(12-03, refresh 아님)', (await A.J(`__atLoopW.posts.filter(function(p){ return p.cmd === 'attendNav' && !p.refresh; }).map(function(p){ return p.date; })`)).includes(D2));
  ok('A6 머리 날짜와 문서 제목이 12-03', (await A.ev(`document.getElementById('atEdDate').textContent`)) === LAB[D2] && (await A.ev('document.title')) === '근태 보고 ' + LAB[D2]);
  ok('A6 12-03 은 깨끗하다(메모 없음, 키 없음), ‹ › 다시 쓸 수 있다', (await A.ev('ATE.memo')) === '' && (await storedIn(M, await keyIn(M, D2))) === null && (await A.ev(`!document.getElementById('atPrev').disabled && !document.getElementById('atNext').disabled`)));
  await click(A, 'atPrev');
  ok('A6 ‹ 로 12-02 에 돌아오면 넘기기 전 글이 되살아난다', !!(await attachAttend(D, 20000)) && (await A.ev(`ATE.memo`)) === TXT6);

  /* ── A7 보내기(가로채기) ── */
  head('A7 보내기: 실제로 보내지 않고 막기, payload 확인, 잠금, 연속 클릭, 실패 회신, 성공 회신으로 지우고 닫힘');
  ok('A7 근태 창 가로채기(submitDaily)와 netcus 차단(hpost)이 제자리', await interceptOkA());
  const P = await A.J('ATE.p.projects.map(function(x){ return x.name; })');
  if (P.length < 3) { undecide('A7 보내기', `이 계정의 캘린더 과제가 ${P.length}개라 블록 셋을 만들 수 없다`); return; }
  //  막기: 시간이 범위(0~24) 밖이면 보내지 않고 그 블록을 빨갛게 한다(묻는 창도 띄우지 않는다)
  ok('A7 막을 블록을 만들었다(시간 25)', (await setBlocks('', [{ name: P[0], hours: 25, text: '- 시간이 범위 밖인 줄' }])) === 'ok');
  ok('A7 근태 = 정근(1), 초과 없음(막기 확인)', (await setSel('atStatus', '1')) === '1' && (await setSel('atOt', '0')) === '0');
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  const n7a = await A.ev('__atLoopW.cap.length');
  await click(A, 'atSend'); await sleep(100);
  ok('A7 시간이 범위 밖이면 보내지 않고 빨간 블록과 안내(근무시간 확인 창도 없다)', (await A.ev('__atLoopW.cap.length')) === n7a && (await A.ev(`document.querySelector('#atBlocks .at-blk[data-bi="0"]').classList.contains('bad') && /고칠 과제 1개/.test(document.getElementById('atMsg').textContent) && !ATE.sending
    && document.getElementById('confirmModal').classList.contains('hidden') && !ATE.asking`)));
  //  구조 22 부터 내용 있는 0시간 블록은 막지 않는다(`[과제] : 0` 아래 내용이 나간다). 정근 8시간과 합계 0시간이 달라 근무시간 확인만 묻고, [취소]면 보내지 않는다
  ok('A7 내용 있는 0시간 블록을 만들었다', (await setBlocks('', [{ name: P[0], hours: 0, text: '- 시간을 안 적은 줄' }])) === 'ok');
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  await click(A, 'atSend'); await sleep(200);
  const z7 = await A.J(`({ bad: !!document.querySelector('#atBlocks .at-blk.bad'), open: !document.getElementById('confirmModal').classList.contains('hidden'), msg: document.getElementById('cfMsg').textContent, sending: ATE.sending })`);
  ok('A7 내용 있는 0시간은 막지 않는다(빨간 블록 없음), 합계 0시간이라 근무시간 확인 창, 아직 보내지 않음', !z7.bad && z7.open && z7.msg === '근무시간 8시간(근태 정근)과 과제 시간 합계 0시간이 맞지 않습니다. 그래도 보낼까요?' && !z7.sending && (await A.ev('__atLoopW.cap.length')) === n7a, JSON.stringify(z7));
  await A.ev(`document.querySelector('#confirmModal [data-close].btn').click(); 1`); await sleep(300);
  ok('A7 [취소]로 닫고 보내지 않았다', (await A.ev(`document.getElementById('confirmModal').classList.contains('hidden') && !ATE.sending && !ATE.asking`)) && (await A.ev('__atLoopW.cap.length')) === n7a);
  ok('A7 보낼 블록 셋과 자유 메모를 만들었다(과제 추가 메뉴, 시간 칸, 내용 칸)', (await setBlocks(SEND_MEMO, sendBlocks(P))) === 'ok');
  ok('A7 근태 = 정근(1), 초과 없음', (await setSel('atStatus', '1')) === '1' && (await setSel('atOt', '0')) === '0');
  ok('A7 상태 줄 = 합계 5.5시간(과제 수는 쓰지 않는다)', (await A.ev(`document.getElementById('atHours').textContent`)) === '합계 5.5시간');
  await sleep(400);
  ok('A7 조립 글 = 회사로 나갈 글(빈 블록은 빠진다, 빨간 블록 없음)', (await A.ev('atCompose(ATE.blocks, ATE.memo)')) === sendText(P) && (await A.ev(`!document.querySelector('#atBlocks .at-blk.bad')`)));
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  //  근무시간 확인(2026-11-16): 정근 8시간인데 합계 5.5시간이면 한 번 묻는다. [취소]는 아무것도 보내지 않는다
  const n7c = await A.ev('__atLoopW.cap.length');
  await click(A, 'atSend'); await sleep(200);
  const c7 = await A.J(`({ open: !document.getElementById('confirmModal').classList.contains('hidden'), msg: document.getElementById('cfMsg').textContent, ok: document.getElementById('cfOk').textContent, sending: ATE.sending })`);
  ok('A7 정근 8시간과 합계 5.5시간이 다르면 근무시간 확인 창([보내기])을 띄우고 아직 보내지 않는다', c7.open && c7.msg === '근무시간 8시간(근태 정근)과 과제 시간 합계 5.5시간이 맞지 않습니다. 그래도 보낼까요?' && c7.ok === '보내기' && !c7.sending && (await A.ev('__atLoopW.cap.length')) === n7c, JSON.stringify(c7));
  await A.ev(`document.querySelector('#confirmModal [data-close].btn').click(); 1`); await sleep(300);
  ok('A7 [취소]는 보내지 않고 편집으로 돌아간다', (await A.ev(`document.getElementById('confirmModal').classList.contains('hidden') && !ATE.sending && !ATE.asking`)) && (await A.ev('__atLoopW.cap.length')) === n7c);
  //  아래 잠금 검사는 누르는 즉시 보내야 하므로 근태를 보지 않는 출장으로 바꾼다
  ok('A7 근태 = 출장(5), 초과 없음', (await setSel('atStatus', '5')) === '5');
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  const n7 = await A.ev('__atLoopW.cap.length');
  const r7 = await A.J(`(function(){ const b = document.getElementById('atSend'); b.click(); const busy = { disabled: b.disabled, label: b.textContent, msg: document.getElementById('atMsg').textContent, ta: document.querySelector('#atBlocks textarea[data-bt="0"]').disabled,
    memo: document.querySelector('#atBlocks textarea[data-memo]').disabled, add: document.getElementById('atAdd').disabled,
    st: document.getElementById('atStatus').disabled, prev: document.getElementById('atPrev').disabled, cls: document.getElementById('atEd').classList.contains('busy'), sending: ATE.sending };
    b.click(); atSubmit(); return busy; })()`);
  //  단추 글자는 그대로 [보고](흐림만), 진행은 안내 줄(docs/UI-SHIFT-FIX-1202.md 1번)
  ok('A7 처리 중 잠금(단추 글자 그대로 보고, 안내 줄 보고하는 중…, 블록과 메모, 과제 추가, 근태, 날짜 이동, busy)', r7.disabled && r7.label === '보고' && r7.msg === '보고하는 중…' && r7.ta && r7.memo && r7.add && r7.st && r7.prev && r7.cls && r7.sending, JSON.stringify(r7));
  ok('A7 연속 클릭과 다시 부르기에도 한 번만 붙잡았다', (await A.ev('__atLoopW.cap.length')) === n7 + 1, String((await A.ev('__atLoopW.cap.length')) - n7));
  const cap7 = await A.J('__atLoopW.cap[__atLoopW.cap.length - 1]');
  ok('A7 payload kind daily, 날짜, dryRun false', !!cap7 && cap7.kind === 'daily' && same(cap7.date, { y: 2099, m: 12, d: 2 }) && cap7.dryRun === false && cap7.__tc === 'netcus-report', JSON.stringify(cap7 && { kind: cap7.kind, date: cap7.date, dryRun: cap7.dryRun }));
  ok('A7 status = "5"(출장, null 없음), overtime = 0', !!cap7 && cap7.fields.status === '5' && cap7.fields.overtime === 0, JSON.stringify(cap7 && cap7.fields.status));
  ok('A7 content = 자유 메모, [과제] : 시간 조립(2.5, 3, 빈 블록은 뺌), 줄 앞 공백은 &nbsp;', !!cap7 && cap7.fields.content === nbsp(sendText(P)), JSON.stringify(cap7 && cap7.fields.content));
  //  구조 22: 시간 줄 = { name, catUid(블록의 과제 id), projectUid(공식 과제 uid, 개인 과제면 null), hours, body(내용, &nbsp; 없음) }. 0시간 빈 과제는 넣지 않는다
  const K7 = await A.J(`(function(){ const all = atProjectsAll(); return ${JSON.stringify(P.slice(0, 2))}.map(function(n){ const p = all.find(function(x){ return x.name === n; }); return p ? String(p.key || '') : ''; }); })()`);
  const uid7 = (k) => (/^db-([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/.exec(k || '') || [])[1] || null;
  const want7 = sendHours(P).map((h, i) => ({ name: h.name, catUid: K7[i] || null, projectUid: uid7(K7[i]), hours: h.hours, body: sendBlocks(P)[i].text }));
  ok('A7 hours = 블록 시간 줄(과제 id, 공식 과제 uid, 시간, 내용), 0시간 빈 과제는 없다', !!cap7 && K7.every((k) => !!k) && same(cap7.hours, want7), JSON.stringify(cap7 && cap7.hours));
  ok('A7 netcus 명령은 하나도 호스트로 나가지 않았다(두 창)', same(await A.J('__atLoopW.blocked'), []) && same(await M.J('__atLoop.blocked'), []), JSON.stringify([await A.J('__atLoopW.blocked'), await M.J('__atLoop.blocked')]));
  const st7 = (await storedIn(M, KEY)) || {};
  ok('A7 보내기 직전에 임시 저장을 썼다', st7.memo === SEND_MEMO && same((st7.blocks || []).map((b) => b.name), P.slice(0, 3)), JSON.stringify(st7));
  ok('A7 보내는 중에는 창 닫기 요청 = busy', (await A.ev('window.__winCloseRequest()')) === 'busy');
  await A.ev(`window.__netcusResult(false, '시험 실패 회신(루프)'); 1`);
  await sleep(200);
  const f7 = await A.J(`({ msg: document.getElementById('atMsg').textContent, cls: document.getElementById('atMsg').className, title: document.getElementById('atMsg').title,
    send: document.getElementById('atSend').disabled, label: document.getElementById('atSend').textContent, ta: document.querySelector('#atBlocks textarea[data-bt="0"]').disabled, sending: ATE.sending })`);
  ok('A7 실패 회신 흉내 = 공통 안내', f7.msg === FAIL_MSG && /\berr\b/.test(f7.cls), JSON.stringify(f7));
  ok('A7 호스트 원래 문구는 title 로만', f7.title === '시험 실패 회신(루프)');
  ok('A7 잠금이 풀리고 블록 그대로', !f7.send && !f7.ta && !f7.sending && f7.label === '보고' && same(await curBlocks(), { memo: SEND_MEMO, blocks: sendBlocks(P) }));
  ok('A7 실패해도 창은 남고(보이는 근태 창 하나) 임시 저장도 남는다', (await shownAttendTargets()).length === 1 && ((await storedIn(M, KEY)) || {}).memo === SEND_MEMO);
  //  다시 보내기: 근태 코드와 초과시간
  ok('A7 근태 = 야근(2), 초과 +2시간', (await setSel('atStatus', '2')) === '2' && (await setSel('atOt', '2')) === '2');
  if (!(await interceptOkA())) throw new Error('전송 가로채기가 제자리에 없다. 실제 전송 위험이라 누르지 않는다');
  await click(A, 'atSend');
  await sleep(200);
  //  야근 8 + 초과 2 = 10시간인데 합계 5.5시간: 근무시간 확인 창에서 [보내기]를 누르면 그대로 보낸다
  ok('A7 야근 +2 와 합계가 다르면 근무시간 확인 창', (await A.ev(`!document.getElementById('confirmModal').classList.contains('hidden') && document.getElementById('cfMsg').textContent.indexOf('근무시간 10시간(근태 야근, 초과 +2)') === 0`)));
  await A.ev(`document.getElementById('cfOk').click(); 1`);
  await sleep(300);
  const cap7b = await A.J('__atLoopW.cap[__atLoopW.cap.length - 1]');
  ok('A7 다시 보내기 payload status = "2", overtime = 2, 글 같음', (await A.ev('__atLoopW.cap.length')) === n7 + 2 && cap7b.fields.status === '2' && cap7b.fields.overtime === 2 && cap7b.fields.content === nbsp(sendText(P)), JSON.stringify(cap7b && cap7b.fields.status));
  //  보고서 창은 9e4be87 에서 없앴다(__rptSendArmed 도 없다). 메인 창의 근태 일간, 주간 화면이 회신을 기다리지 않는지 본다
  ok('A7 메인 창은 근태 창이 보낸 것에 묶이지 않았다(메인 창 일간, 주간 대기 표지 없음)', (await M.ev('!ATE.armed && !ATE.sending && !AWE.armed && !AWE.sending')) === true);
  //  호스트의 DB 저장 알림 흉내(근태 창에서만): 그날 이전 보고 기억을 비운다(다음에 고르면 다시 읽는다). 창은 남는다.
  await A.ev(`(function(){ ATE.prev.date = ${JSON.stringify(D)}; ATE.prev.loading = false; return 1; })()`);
  await A.ev(`window.__reportDailySaved({ date: ${JSON.stringify(D)}, status: '2', overtime: 2 }); 1`);
  ok('A7 __reportDailySaved 흉내: 그날 이전 보고 기억을 비우고 창은 남는다', (await A.ev(`ATE.prev.date === '' && ATE.sending === true`)) && (await shownAttendTargets()).length === 1);
  await A.ev(`window.__netcusResult(true, '시험 회신(루프, 실제 전송 아님)'); 1`);
  await sleep(300);
  ok('A7 성공 회신 흉내 = 근태 창은 닫히지도 숨지도 않는다', (await shownAttendTargets()).length === 1 && !A.closed);
  ok('A7 성공 회신 = 임시 저장이 지워졌다', (await storedIn(M, KEY)) === null);
  const v7 = await A.J(`({ title: document.getElementById('atEdTitle').textContent, date: document.getElementById('atEdDate').textContent,
    st: document.getElementById('atStatus').value, ot: document.getElementById('atOt').value, label: document.getElementById('atSend').textContent,
    state: document.getElementById('atState').textContent, sent: document.getElementById('atState').title, msg: document.getElementById('atMsg').textContent, dirty: atDirty(), vw: !!document.getElementById('atVw') })`);
  ok('A7 쓰기 화면 그대로(머리 근태 보고, 날짜만, 보기 화면 없음, 단추 보고)', v7.title === '근태 보고' && v7.date === LAB[D] && !v7.vw && v7.label === '보고', JSON.stringify(v7));
  ok('A7 쓰기 화면과 가져오기 패널이 보인다', (await shown(A, 'atEdBody')) && (await shown(A, 'atSend')) && (await shown(A, 'atPanel')));
  ok('A7 창의 블록과 근태 = 보낸 그대로(빈 블록은 빠짐), 야근 +2, 머리 상태 완료와 보낸 시각', same(await curBlocks(), { memo: SEND_MEMO, blocks: sentBlocks(P) }) && v7.st === '2' && v7.ot === '2' && v7.state === '완료' && /^보낸 시각 \d{4}-\d\d-\d\d \d\d:\d\d$/.test(v7.sent), JSON.stringify(v7));
  ok('A7 보낸 글을 되살리면 같은 블록(다시 열 때와 같다)', await A.ev(`(function(){ const r = atParseReport(ATE.p.saved.content, ATE.p.projects.map(function(x){ return x.name; }));
    return r.memo === ATE.memo && JSON.stringify(r.blocks.map(function(b){ return [b.name, b.hours, b.text]; })) === JSON.stringify(ATE.blocks.map(function(b){ return [b.name, b.hours, b.text]; })); })()`));
  ok('A7 성공 문구', v7.msg === '시험 회신(루프, 실제 전송 아님)');
  ok('A7 성공 뒤 고친 것이 없다(__winCloseRequest = close)', !v7.dirty && (await A.ev('window.__winCloseRequest()')) === 'close');
  ok('A7 고친 것이 없으면 닫기 단추가 창을 닫는다(숨긴다)', (await click(A, 'atClose').catch(() => 'closed')) !== 'disabled');
  const gone7 = await waitAttendTarget({ gone: true, timeout: 8000 });
  ok('A7 근태 창이 숨겨졌다(보이는 근태 창 없음, 화면 비움)', gone7 && (await A.ev(`ATE.date === '' && !ATE.p`)));
  ok('A7 메인 창으로는 netcus 명령이 나가지 않았다', same(await M.J('__atLoop.blocked'), []));

  /* ── A8 메인 창 무시 ── */
  //  보고서 창(#rptSendStatus, __rptSendArmed)은 9e4be87 에서 없앴다. 지금 메인 창에서 회신을 받을 수 있는 곳은 근태 일간(atOnNetcusResult)과
  //    주간(awOnNetcusResult)뿐이고 둘 다 자기가 보냈을 때(armed)만 받는다. 그 상태 줄과 대기 표지, 잠금이 그대로이고 토스트가 없는지 본다.
  head('A8 메인 창 무시: 메인 창이 보내지 않았으면 회신 알림이 근태 상태 줄, 대기 표지, 토스트를 건드리지 않는다');
  ok('A8 메인 창 대기 표지 없음(일간, 주간)', (await M.ev('!ATE.armed && !ATE.sending && !AWE.armed && !AWE.sending')) === true);
  //  빈 칸이면 "안 바뀜" 이 약하다. 표지 문구를 넣어 두고 알림 뒤에도 그대로인지 본 다음 원래 값으로 되돌린다.
  const SNAP8 = `(function(){ const g = function(id){ const e = document.getElementById(id); return e ? { t: e.textContent, c: e.className } : null; };
    return { at: g('atMsg'), aw: g('awMsg'), armed: [!!ATE.armed, !!ATE.sending, !!AWE.armed, !!AWE.sending], busy: document.body.classList.contains('nc-busy') }; })()`;
  const s80 = await M.J(`(function(){ const o = {}; ['atMsg', 'awMsg'].forEach(function(id){ const e = document.getElementById(id); if (e) { o[id] = { t: e.textContent, c: e.className }; e.textContent = '루프 표지 문구'; } }); return o; })()`);
  ok('A8 메인 창에 근태 일간, 주간 상태 줄(#atMsg, #awMsg)이 있다', !!s80.atMsg && !!s80.awMsg, JSON.stringify(Object.keys(s80)));
  const s8a = await M.J(SNAP8);
  const m8 = await markM();
  await M.ev(`window.__netcusProgress('루프 진행 알림(무시돼야 함)'); window.__netcusResult(true, '루프 성공 알림(무시돼야 함)'); window.__netcusResult(false, '루프 실패 알림(무시돼야 함)'); 1`);
  await sleep(300);
  const s8b = await M.J(SNAP8);
  await M.ev(`(function(){ const o = ${JSON.stringify(s80)}; Object.keys(o).forEach(function(id){ const e = document.getElementById(id); if (e) { e.textContent = o[id].t; e.className = o[id].c; } }); return 1; })()`);
  ok('A8 상태 줄 문구와 모양, 대기 표지, 잠금이 그대로(표지 문구 유지)', same(s8b, s8a) && s8b.at.t === '루프 표지 문구' && s8b.aw.t === '루프 표지 문구', JSON.stringify(s8b));
  const toasts8 = (await sinceM(m8)).filter((x) => x.toast);
  ok('A8 토스트가 뜨지 않았다', !toasts8.length, JSON.stringify(toasts8));

  /* ── A9 보고한 날(실제, 읽기만): 바로 쓰기 화면, 고치지 않았으면 Esc 로 숨겨진다 ── */
  head('A9 보고한 날: 이 달에 앱으로 보고한 날을 열면 바로 쓰기 화면에 보고한 글이 뜨고, Esc 로 숨겨진다');
  await M.ev(`(async function(){ ATT.anchor = todayYmd(); await atLoadMonth(); return 1; })()`);
  const R9 = await M.J(`(function(){ const a = Array.from(ATT.rows.values()).filter(function(r){ return atDecode(r.content).trim() && attDraftGet(r.date) == null; });
    a.sort(function(x, y){ return x.date < y.date ? -1 : 1; }); const r = a[a.length - 1]; if (!r) return null;
    const p = atParseReport(r.content, state.categories.map(function(c){ return c.name; }));   // 근태 창과 같은 되살리기 규칙(결정 12)
    return { date: r.date, status: r.status || '1', overtime: String(r.overtime || 0), memo: p.memo, blocks: p.blocks.map(function(b){ return [b.name, b.hours, b.text]; }), sent: atSentLabel(r.sentAt) }; })()`);
  if (!R9) note('이 달에 앱으로 보고한 날(임시 저장 없는 날)이 없어 보고한 날 실제 확인을 건너뛴다');
  else {
    await M.ev(`atOpen(${JSON.stringify(R9.date)}); 1`);
    ok('A9 근태 창이 그 날짜로 열렸다', !!(await attachAttend(R9.date, 20000)), R9.date);
    const v9 = await A.J(`({ memo: ATE.memo, blocks: ATE.blocks.map(function(b){ return [b.name, b.hours, b.text]; }), st: document.getElementById('atStatus').value, ot: document.getElementById('atOt').value,
      state: document.getElementById('atState').textContent, sent: document.getElementById('atState').title, title: document.getElementById('atEdTitle').textContent, dirty: atDirty() })`);
    ok('A9 바로 쓰기 화면(근태 보고)으로 열렸다', v9.title === '근태 보고' && (await shown(A, 'atEdBody')) && (await shown(A, 'atSend')), JSON.stringify({ title: v9.title }));
    note(`보고한 날 ${R9.date}: 블록 ${v9.blocks.length}개(과제 미정 ${v9.blocks.filter((b) => !b[0]).length}개), 자유 메모 ${v9.memo ? '있음' : '없음'}`);
    ok('A9 내용 = DB 의 그날 보고를 되살린 블록과 자유 메모, 근태, 보낸 시각, 고친 것 없음', v9.memo === R9.memo && same(v9.blocks, R9.blocks) && v9.st === R9.status && v9.ot === R9.overtime && v9.state === '완료' && v9.sent === (R9.sent ? '보낸 시각 ' + R9.sent : '') && !v9.dirty,
      JSON.stringify({ st: [v9.st, R9.status], ot: [v9.ot, R9.overtime], sent: [v9.sent, R9.sent] }));
    await A.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`).catch(() => 0);
    ok('A9 고친 것이 없으면 Esc 로 근태 창이 숨겨졌다', await waitAttendTarget({ gone: true, timeout: 8000 }));
  }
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
  //  ★ 무슨 일이 있어도: 근태 창을 닫고, 두 창의 2099 임시 저장 키를 지우고, 탭과 탭 기억을 되돌린다.
  if (M && started) {
    head('정리: 근태 창 닫기, 2099 임시 저장 키, 탭과 탭 기억 되돌리기, 잔재 0');
    try {
      const closedA = await forceCloseAttend();
      if (M.closed) throw new Error('메인 창 연결이 끊겼다');
      await dropLoopKeys(M);
      await M.ev(`(function(){ try { ATT.anchor = todayYmd(); } catch (_) {} return 1; })()`);
      await M.ev(`(function(){ ATT.kind = ${JSON.stringify(kind0)}; try { localStorage.setItem(ATT_KIND_KEY, ${JSON.stringify(kind0)}); } catch (_) {} return 1; })()`);
      await M.ev(`pcSetTab(${JSON.stringify(tab0)}); 1`);
      if (setKey && setRaw0 !== undefined) await M.ev(`(function(){ try { const v = ${JSON.stringify(setRaw0)}; if (v == null) localStorage.removeItem(${JSON.stringify(setKey)}); else localStorage.setItem(${JSON.stringify(setKey)}, v); } catch (_) {} return 1; })()`);
      if (pinKey && pinRaw0 !== undefined) await M.ev(`(function(){ try { const v = ${JSON.stringify(pinRaw0)}; if (v == null) localStorage.removeItem(${JSON.stringify(pinKey)}); else localStorage.setItem(${JSON.stringify(pinKey)}, v); } catch (_) {} return 1; })()`);
      if (pcalKey && pcalRaw0 !== undefined) await M.ev(`(function(){ try { const v = ${JSON.stringify(pcalRaw0)}; if (v == null) localStorage.removeItem(${JSON.stringify(pcalKey)}); else localStorage.setItem(${JSON.stringify(pcalKey)}, v); } catch (_) {} return 1; })()`);
      healthyAtEnd = await M.waitFor(isHealthy, 20000, 300);
      const left = { attend: (await shownAttendTargets()).length, keys: await loopKeys(M), tab: await M.ev('PCAL.tab'),
        pcal: pcalKey ? await M.ev(`localStorage.getItem(${JSON.stringify(pcalKey)})`) : null };
      cleaned = closedA && left.attend === 0 && left.keys.length === 0 && left.tab === tab0 && (pcalRaw0 === undefined || left.pcal === pcalRaw0);
      ok('정리: 보이는 근태 창 없음(숨김), 2099 키 0, 탭과 탭 기억이 처음 그대로', cleaned, JSON.stringify({ ...left, pcal: left.pcal === pcalRaw0 ? 'same' : left.pcal }));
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
console.log(`근태 루프 요약, 소요 ${secs}s`);
if (F.length) { console.log(`실패 ${F.length}건:`); F.forEach((f) => console.log('  ✗ ' + f)); }
if (UD.length) { console.log(`판정 불가 ${UD.length}건:`); UD.forEach((f) => console.log('  ? ' + f)); }
if (started && healthyAtEnd === false) console.log('\n★★ 경고: 끝날 때 위젯이 정상으로 돌아오지 않았다. 화면을 확인하고 필요하면 재시작하세요.');
if (started && cleaned === false) console.log(`\n★★★ 경고: 시험 잔재를 다 지우지 못했다. 근태 창, localStorage 의 tc_attDraft:*:2099-* 키, 메인 창 탭을 확인하세요.`);
console.log(`재현: node tests/loop-attendance.mjs --port=${OPT.port}`);
console.log(`\n통과 ${pass}, 실패 ${fail}, 판정 불가 ${undecided}`);
console.log('═'.repeat(74));
const cleanOk = !started || (cleaned !== false && healthyAtEnd !== false);
process.exit(fail > 0 || !cleanOk ? 1 : (undecided > 0 || notReady ? 2 : 0));
