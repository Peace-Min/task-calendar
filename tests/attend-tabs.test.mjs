// 근태 창 탭: 일간 보고와 주간 보고 오가기(docs/ATTEND-TABS.md, 2026-12-11). 정적 검사(S), jsdom 근태 창(A), 변이(M).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 지키는 것:
//   R1, R2  탭을 바꿔도 두 편집 상태(ATE, AWE)가 살아 있다. 떠날 때 임시 저장을 쓰고 작은 창을 닫는다.
//   R3      돌아오면 창 제목, 초점 칸, 새로 읽기(attendNav refresh). 탭의 aria-selected.
//   R4      처음 누르는 탭: 일간은 오늘 attendNav(refresh false) 한 번만, payload 가 와야 화면이 바뀐다. 8초가 지나면 다시 청한다.
//           주간은 이번 주 편집(목록의 [작성]과 같다), 준비된 뒤에 바뀐다.
//   R5      주간 탭은 마지막에 보던 주간 화면(목록이면 목록, 다시 읽는다).
//   R6      보내는 중이면 알림 하나로 막고, 불러오는 중이면 조용히 막는다.
//   R7      메인 창이 넣는 대상: 주간 payload 는 일간 상태를, 일간 payload 는 주간 상태를 비우지 않는다. refresh 회신은 탭을 바꾸지 않고 ATW.ctx 를 고친다.
//   R8      숨기기(__attendWinHidden)는 둘 다 비우고 탭을 처음 상태로.
//   R9      atEdShown 은 일간 탭일 때만 참.
//   R10     탭 줄의 ← → 는 초점만 옮기고 전역 단축키로 새지 않는다.
// ★ 회사 사이트에는 아무것도 보내지 않는다. chrome.webview.postMessage 와 hostRequest 를 가로채 보기만 한다.
// 생략 규약: jsdom 이 없으면 (A)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, pinToday, PIN_MONTH_END } from './harness.mjs';

const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}

// ══ (S) 정적 ══════════════════════════════════════════════════════════
test('(S) 탭 줄 #atwTabs: #atView 안, 감춘 채 시작, 탭 둘(일간 보고, 주간 보고), 메인 창 탭 줄과 같은 모양(.pc-tabs, .pc-tab)', () => {
  const v0 = app.indexOf('<section class="at-view" id="atView"'), t0 = app.indexOf('id="atwTabs"'), e0 = app.indexOf('id="atEd"');
  assert.ok(v0 > 0 && t0 > v0 && e0 > t0, '탭 줄이 #atView 안, #atEd 앞에 없다');
  const m = /<div class="pc-tabs atw-tabs hidden" id="atwTabs" role="tablist" aria-label="근태 보고 종류">([\s\S]*?)<\/div>/.exec(app);
  assert.ok(m, '탭 줄 마크업이 다르다');
  const tabs = [...m[1].matchAll(/<button type="button" class="pc-tab[^"]*" role="tab"[^>]*data-atwtab="(\w+)">([^<]+)<\/button>/g)].map((x) => [x[1], x[2]]);
  assert.deepStrictEqual(tabs, [['day', '일간 보고'], ['week', '주간 보고']]);
});
test('(S) CSS: 근태 창 허용 목록에 #atwTabs, 화면은 남은 높이를 채운다(height:100% 없음), 제목 글은 눈에서만 감추고 숨긴 창에서는 탭 줄도 안 보인다', () => {
  assert.ok(app.includes('html[data-attendwin] body > :not(#atwTabs):not(#atEd):not(#awEd):not(#awList)'), '근태 창 허용 목록에 #atwTabs 가 없다');
  assert.ok(!/html\[data-attendwin\] #atEd\{\s*height:100%/.test(app) && !app.includes('html[data-attendwin] #awEd,html[data-attendwin] #awList{height:100%}'), '화면이 height:100% 라 탭 줄만큼 넘친다');
  assert.ok(app.includes('html[data-attendwin] #atEd,html[data-attendwin] #awEd,html[data-attendwin] #awList{ flex:1 1 0; min-height:0; height:auto }'), '화면이 탭 줄 아래 남은 높이를 채우지 않는다');
  assert.ok(app.includes('html[data-attendwin] #atwTabs{ flex:none }'));
  assert.ok(/html\[data-attendwin\] #atEdTitle,html\[data-attendwin\] #awHead\{ position:absolute; width:1px; height:1px; margin:-1px; overflow:hidden; clip:rect\(0 0 0 0\) \}/.test(app), '제목 글을 눈에서만 감추지 않는다(display:none 이면 화면 이름이 사라진다)');
  assert.ok(app.includes('html[data-attendwin] #awEd .aw-sep{ display:none }'), '주간 머리의 가름 선이 남았다');
  assert.ok(app.includes('html.at-idle #atwTabs,html.at-idle #atEd'), '숨겨 둔 창에서 탭 줄이 보인다');
});
test('(S) 새 글과 주석에 엠 대시, en 대시, 낫표, 띄어 쓴 가운데 점이 없다', () => {
  const a = app.indexOf('//  근태 창의 화면 바꾸기(일간 보고, 주간 목록, 주간 편집)'), b = app.indexOf('//  주간 화면에서 일간과 같은 새로고침', a);
  assert.ok(a > 0 && b > a);
  const part = app.slice(a, b);
  assert.ok(!/[—–「」]/.test(part), '금지 기호가 있다');
  assert.ok(!/(^|\s)·|·(\s|$)/m.test(part), '띄어 쓴 가운데 점이 있다');
});

// ══ jsdom ═════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('attend-tabs: jsdom 미설치, 근태 창 탭 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  function boot(src, url, host) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        pinToday(win, PIN_MONTH_END);   // 2026-11-30(월): 이번 주 = 11/30
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posted.push(o || { raw: String(m) }); }, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;
        win.__closeCalls = 0; win.__realClose = win.close;
        win.close = function () { win.__closeCalls++; };
      },
    });
    const w = dom.window;
    return { w, doc: w.document, posted, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), close: () => { try { w.__realClose.call(w); } catch (_) {} } };
  }
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event('input', { bubbles: true })); };
  const shown = (X, sel) => { const e = X.$(sel); return !!e && !e.classList.contains('hidden'); };

  const ATTEND_URL = 'https://tcapp.local/index.html?win=attend';
  const ME = { userId: 7, loginId: 'tester', name: '시험자' };
  const PROJ = [{ key: 'c-a', name: '가온 플랫폼 고도화', color: '#3e5be0' }, { key: 'c-b', name: '나래 연동 시험', color: '#2e9e6b' }];
  const P1 = PROJ[0].name;
  const TODAY = '2026-11-30', DAY_A = '2026-11-26', DAY_B = '2026-11-25';
  const MON = '2026-11-30', NEXT = '2026-12-07', OLD_MON = '2026-11-16';
  //  일간 payload(메인 창 atBuildPayload 모양). 보고한 날이라 블록 하나(가온 플랫폼 고도화 4시간)로 연다
  const dpay = (date, extra) => Object.assign({ v: 1, date, me: ME, saved: { status: '1', overtime: 0, content: `[${P1}] : 4\n- 할 일`, sentAt: '2026-11-20T09:00:00.000Z' },
    attend: '', attendOt: 0, source: { rows: [], hours: {}, fmt: { mkSpec: { kind: 'const', ch: '-' }, indent: 2 } }, projects: PROJ, refresh: false }, extra || {});
  const wpay = (mon, extra) => Object.assign({ v: 1, kind: 'week', mon, me: ME, saved: null, projects: PROJ, refresh: false }, extra || {});

  function bootAttend(src = app) {
    const A = boot(src, ATTEND_URL, true);
    A.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && (k.indexOf('tc_attWDraft:')===0 || k.indexOf('tc_attDraft:')===0)) localStorage.removeItem(k); } })()");
    //  호스트 흉내: 주간 기록, 일간 기록은 비어 있다
    //  __holdOn 이면 주간 기록 읽기를 붙잡아 두고(__held), 시험이 손으로 푼다(경합 순서를 만든다)
    A.ev(`window.__calls = []; window.__holdOn = false; window.__held = [];
      hostRequest = function(cmd, p){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
        if(cmd === 'reportWeeklyList' && __holdOn) return new Promise(function(r){ __held.push(function(){ r({ ok: true, rows: [] }); }); });
        if(cmd === 'reportWeeklyList' || cmd === 'reportDailyList') return Promise.resolve({ ok: true, rows: [] });
        return Promise.resolve({ ok: false, error: '시험: 회신 없음' }); };
      window.__toasts = []; (function(){ var o = toast; toast = function(m, k){ __toasts.push([String(m), k]); return o.apply(this, arguments); }; })();
      window.__fl = { d: 0, w: 0 };
      (function(){ var a = atDraftFlushNow, b = awDraftFlushNow;
        atDraftFlushNow = function(){ __fl.d++; return a.apply(this, arguments); };
        awDraftFlushNow = function(){ __fl.w++; return b.apply(this, arguments); }; })();`);
    return A;
  }
  const open = (A, o) => A.ev('__attendWinOpen(' + JSON.stringify(o) + ')');
  const tab = (A, k) => A.$(`#atwTabs [data-atwtab="${k}"]`).click();
  const view = (A) => A.ev('ATW.view');
  const sel = (A) => A.evJSON(`[].map.call(document.querySelectorAll('#atwTabs [data-atwtab]'), function(b){ return [b.dataset.atwtab, b.getAttribute('aria-selected'), b.classList.contains('on'), b.tabIndex]; })`);
  const navs = (A, from) => A.posted.slice(from).filter((m) => m.cmd === 'attendNav');
  const dayTitle = (A, d) => '근태 보고 ' + A.ev(`atDateLabel('${d}')`);
  const blockText = (A) => A.$('#atBlocks textarea[data-bt="0"]').value;

  //  검사 묶음(변이 시험이 같은 검사를 다시 돌린다)
  const checks = {
    //  R1, R2, R3: 일간 A 에 쓰다가 주간(처음은 이번 주), 다음 주로 가서 쓰고, 다시 일간, 다시 주간
    async keepBoth(src) {
      const A = bootAttend(src);
      try {
        assert.ok(shown(A, '#atwTabs'), '근태 창에 탭 줄이 보이지 않는다');
        assert.strictEqual(A.$('#atwTabs').parentElement, A.doc.body, '탭 줄이 창 전체(body 바로 아래)로 옮겨지지 않았다');
        assert.strictEqual(A.$('#atwTabs').nextElementSibling, A.$('#atEd'), '탭 줄이 화면들 위에 있지 않다');
        open(A, dpay(DAY_A));
        assert.deepStrictEqual(sel(A), [['day', 'true', true, 0], ['week', 'false', false, -1]]);
        input(A, '#atBlocks textarea[data-bt="0"]', '일간 쓰던 글');
        const ta = A.$('#atBlocks textarea[data-bt="0"]'); ta.focus();
        A.$('#atAdd').click();
        assert.ok(shown(A, '#atAddMenu'), '과제 추가 메뉴가 열리지 않았다');
        A.$('#atBlocks textarea[data-bt="0"]').focus();
        const fd = A.ev('__fl.d');
        tab(A, 'week');
        assert.strictEqual(view(A), 'day', '주간 화면이 준비되기 전에 바뀌었다(R4)');
        await tick(80);
        assert.strictEqual(view(A), 'wedit', '주간 탭을 처음 눌렀는데 이번 주 편집이 열리지 않았다');
        assert.strictEqual(A.ev('AWE.mon'), MON, '처음 연 주가 이번 주가 아니다');
        assert.ok(shown(A, '#awEd') && !shown(A, '#atEd') && !shown(A, '#awList'));
        assert.ok(A.ev('__fl.d') > fd, '일간을 떠날 때 임시 저장을 쓰지 않았다(R2)');
        assert.ok(A.ev(`localStorage.getItem('tc_attDraft:7:${DAY_A}')`).includes('일간 쓰던 글'), '일간 임시 저장에 쓰던 글이 없다');
        assert.ok(!shown(A, '#atAddMenu'), '일간을 떠났는데 과제 추가 메뉴가 열려 있다(R2)');
        assert.strictEqual(A.ev('ATE.date'), DAY_A, '주간으로 가며 일간 상태를 비웠다(R1)');
        assert.ok(A.ev('!!ATE.p'), '주간으로 가며 일간 payload 를 비웠다(R1)');
        assert.deepStrictEqual(sel(A), [['day', 'false', false, -1], ['week', 'true', true, 0]]);
        assert.ok(A.doc.title.startsWith('주간보고 ') && A.doc.title.includes('11/30~12/5'), '주간 편집의 창 제목이 아니다: ' + A.doc.title);
        //  다음 주로 가서 쓴다
        A.$('#awNext').click(); await tick(80);
        assert.strictEqual(A.ev('AWE.mon'), NEXT);
        input(A, '#awMeet', '주간 쓰던 글');
        const awt = A.$('#awMeet'); awt.focus();
        const fw = A.ev('__fl.w'), n0 = A.posted.length;
        //  다시 일간: 그 날짜, 쓰던 글, 초점 칸, 제목, 새로 읽기 한 번
        tab(A, 'day');
        assert.strictEqual(view(A), 'day', '살아 있는 일간으로 바로 돌아오지 않았다');
        assert.ok(A.ev('__fl.w') > fw, '주간을 떠날 때 임시 저장을 쓰지 않았다(R2)');
        assert.ok(A.ev(`localStorage.getItem('tc_attWDraft:7:${NEXT}')`).includes('주간 쓰던 글'), '주간 임시 저장에 쓰던 글이 없다');
        assert.strictEqual(A.ev('ATE.date'), DAY_A, '일간이 보던 날짜가 아니다(R1)');
        assert.strictEqual(blockText(A), '일간 쓰던 글', '일간에 쓰던 글이 없어졌다(R1)');
        assert.strictEqual(A.doc.activeElement, A.$('#atBlocks textarea[data-bt="0"]'), '떠날 때 초점이 있던 칸으로 돌아오지 않았다(R3)');
        assert.strictEqual(A.doc.title, dayTitle(A, DAY_A), '일간 창 제목이 아니다(R3)');
        assert.deepStrictEqual(navs(A, n0), [{ cmd: 'attendNav', date: DAY_A, refresh: true }], '돌아와서 새로 읽기를 한 번 청하지 않았다(R3)');
        assert.ok(shown(A, '#atEd') && !shown(A, '#awEd'));
        //  다시 주간: 그 주, 쓰던 글
        const n1 = A.posted.length;
        tab(A, 'week');
        assert.strictEqual(view(A), 'wedit', '살아 있는 주간 편집으로 바로 돌아오지 않았다');
        assert.strictEqual(A.ev('AWE.mon'), NEXT, '주간이 보던 주가 아니다(R1)');
        assert.strictEqual(A.$('#awMeet').value, '주간 쓰던 글', '주간에 쓰던 글이 없어졌다(R1)');
        assert.strictEqual(A.doc.activeElement, A.$('#awMeet'), '주간에서 초점이 있던 칸으로 돌아오지 않았다(R3)');
        assert.ok(A.doc.title.startsWith('주간보고 ') && A.doc.title.includes('12/7~12/12'), '주간 창 제목이 아니다: ' + A.doc.title);
        assert.deepStrictEqual(navs(A, n1), [{ cmd: 'attendNav', date: NEXT, refresh: true }], '주간으로 돌아와 과제 목록 새로 읽기를 청하지 않았다');
        assert.deepStrictEqual(A.evJSON('__toasts'), []);
        assert.deepStrictEqual(A.errors, []);
      } finally { A.close(); }
    },
    //  R4: 주간으로 연 창에서 일간 탭을 처음 누른다
    async dayFirst(src) {
      const A = bootAttend(src);
      try {
        open(A, wpay(OLD_MON)); await tick(60);
        assert.strictEqual(view(A), 'wedit');
        const n0 = A.posted.length;
        tab(A, 'day'); tab(A, 'day');
        assert.deepStrictEqual(navs(A, n0), [{ cmd: 'attendNav', date: TODAY, refresh: false }], '일간 탭을 두 번 눌렀는데 오늘 청하기가 한 번이 아니다');
        assert.strictEqual(view(A), 'wedit', 'payload 가 오기 전에 일간 화면으로 바꿨다');
        assert.deepStrictEqual(A.evJSON('ATW.pend && ATW.pend.kind'), 'day');
        //  8초가 지나면 다시 청할 수 있다
        A.ev('ATW.pend.t = Date.now() - 9000');
        tab(A, 'day');
        assert.strictEqual(navs(A, n0).length, 2, '8초가 지났는데 다시 청하지 않았다');
        //  메인 창이 오늘 payload 를 넣었다
        open(A, dpay(TODAY));
        assert.strictEqual(view(A), 'day', 'payload 가 왔는데 일간 화면으로 바꾸지 않았다');
        assert.strictEqual(A.ev('ATE.date'), TODAY);
        assert.strictEqual(A.ev('ATW.pend'), null, '기다림이 끝나지 않았다');
        assert.strictEqual(A.ev('AWE.mon'), OLD_MON, '일간이 열리며 주간 상태를 비웠다');
        assert.strictEqual(A.doc.title, dayTitle(A, TODAY));
        assert.deepStrictEqual(sel(A).map((x) => x[1]), ['true', 'false']);
        assert.deepStrictEqual(A.errors, []);
      } finally { A.close(); }
    },
    //  R7(가): 일간이 살아 있는데 메인 창이 주간 payload 를 넣는다
    async weekPayloadKeepsDay(src) {
      const A = bootAttend(src);
      try {
        open(A, dpay(DAY_A));
        input(A, '#atBlocks textarea[data-bt="0"]', '일간 글');
        open(A, wpay(MON)); await tick(60);
        assert.strictEqual(view(A), 'wedit', '주간 payload 로 주간 탭이 되지 않았다');
        assert.deepStrictEqual(sel(A).map((x) => x[1]), ['false', 'true']);
        assert.ok(A.ev('!!ATE.p') && A.ev('ATE.date') === DAY_A, '주간 payload 가 일간 상태를 비웠다(R7)');
        assert.ok(A.ev(`localStorage.getItem('tc_attDraft:7:${DAY_A}')`).includes('일간 글'), '일간 임시 저장을 쓰지 않았다');
        tab(A, 'day');
        assert.strictEqual(view(A), 'day');
        assert.strictEqual(blockText(A), '일간 글', '일간으로 돌아왔는데 쓰던 글이 없다');
        assert.deepStrictEqual(A.errors, []);
      } finally { A.close(); }
    },
    //  R9
    async edShown(src) {
      const A = bootAttend(src);
      try {
        open(A, dpay(DAY_A));
        assert.strictEqual(A.ev('atEdShown()'), true);
        tab(A, 'week'); await tick(80);
        assert.strictEqual(view(A), 'wedit');
        assert.ok(A.ev('!!ATE.p'));
        assert.strictEqual(A.ev('atEdShown()'), false, '주간 탭인데 일간 화면이 보인다고 한다(R9)');
        tab(A, 'day');
        assert.strictEqual(A.ev('atEdShown()'), true);
      } finally { A.close(); }
    },
    //  F1: 첫 대상 전(부팅 직후, 숨긴 뒤)에는 탭이 아무 일도 하지 않는다. 진짜 임시 저장이 그대로 남는다
    async readyGate(src) {
      const A = bootAttend(src);
      try {
        tab(A, 'week'); tab(A, 'day'); await tick(60);
        assert.deepStrictEqual(A.evJSON('__calls'), [], '첫 payload 전에 주간 탭이 무엇을 읽었다');
        assert.deepStrictEqual(A.posted.map((m) => m.cmd), ['attendWinReady'], '첫 payload 전에 탭이 무엇을 청했다');
        assert.strictEqual(A.ev('AWE.p'), null, '첫 payload 전에 주간을 열었다');
        //  주간을 쓰고 숨긴다(임시 저장이 남는다). 숨긴 창은 다시 첫 대상을 기다린다
        open(A, wpay(MON)); await tick(60);
        input(A, '#awMeet', '진짜 주간 글');
        A.ev('__attendWinHidden()');
        const KEY = `tc_attWDraft:7:${MON}`, saved = A.ev(`localStorage.getItem('${KEY}')`);
        assert.ok(saved && saved.includes('진짜 주간 글'), '숨기며 주간 임시 저장을 남기지 않았다');
        A.doc.documentElement.classList.remove('at-idle');   // 호스트가 대상 없이 창을 보였다고 쳐도
        const c0 = A.ev('__calls.length');
        tab(A, 'week'); await tick(60);
        assert.strictEqual(A.ev('__calls.length'), c0, '첫 대상 전에 주간 탭이 주를 읽었다');
        assert.strictEqual(A.ev('AWE.p'), null);
        assert.ok(!A.ev("Object.keys(localStorage).some(function(k){ return k.indexOf('tc_attWDraft:me:') === 0; })"), "'me' 키로 임시 저장을 썼다");
        open(A, dpay(DAY_A));
        assert.strictEqual(A.ev(`localStorage.getItem('${KEY}')`), saved, '첫 payload 뒤에 진짜 주간 임시 저장이 바뀌었다');
        tab(A, 'week'); await tick(80);
        assert.strictEqual(A.$('#awMeet').value, '진짜 주간 글', '주간 탭이 진짜 임시 저장으로 열리지 않았다');
        assert.deepStrictEqual(A.errors, []);
      } finally { A.close(); }
    },
    //  F2b: 보이는 화면과 상관없이 어느 쪽이든 보내는 중이면 닫지 않는다. 아니면 두 쪽 임시 저장을 다 쓴다
    async closeBusy(src) {
      const A = bootAttend(src);
      try {
        open(A, dpay(DAY_A));
        input(A, '#atBlocks textarea[data-bt="0"]', '닫기 일간 글');
        tab(A, 'week'); await tick(80);
        A.ev('ATE.sending = true');
        assert.strictEqual(A.ev('atWinCloseCheck()'), 'busy', '주간 탭을 보는 중 일간을 보내는데 닫기를 허락했다');
        assert.deepStrictEqual(A.evJSON('__toasts').map((t) => t[0]), ['보고하는 중입니다. 끝난 뒤에 닫으세요']);
        A.ev('ATE.sending = false; __toasts.length = 0');
        input(A, '#awMeet', '닫기 주간 글');
        tab(A, 'day');
        A.ev('AWE.sending = true');
        assert.strictEqual(A.ev('atWinCloseCheck()'), 'busy', '일간 탭을 보는 중 주간을 보내는데 닫기를 허락했다');
        A.ev('AWE.sending = false');
        A.ev(`localStorage.removeItem('tc_attDraft:7:${DAY_A}'); localStorage.removeItem('tc_attWDraft:7:${MON}')`);
        assert.strictEqual(A.ev('atWinCloseCheck()'), 'close');
        assert.ok(A.ev(`localStorage.getItem('tc_attDraft:7:${DAY_A}')`).includes('닫기 일간 글'), '닫으며 일간 임시 저장을 쓰지 않았다');
        assert.ok(A.ev(`localStorage.getItem('tc_attWDraft:7:${MON}')`).includes('닫기 주간 글'), '닫으며 숨은 주간 임시 저장을 쓰지 않았다');
      } finally { A.close(); }
    },
    //  F3: 주 읽기를 붙잡아 둔 사이 메인 창이 다른 주를 넣거나 창을 숨기면, 늦게 끝난 읽기는 아무것도 열지 않는다
    async seqGuard(src) {
      const A = bootAttend(src);
      try {
        open(A, dpay(DAY_A));
        A.ev('__holdOn = true');
        tab(A, 'week');
        open(A, wpay(OLD_MON)); await tick(60);
        assert.strictEqual(A.ev('AWE.mon'), OLD_MON);
        A.ev('__holdOn = false; __held.splice(0).forEach(function(f){ f(); })'); await tick(80);
        assert.strictEqual(view(A), 'wedit');
        assert.strictEqual(A.ev('AWE.mon'), OLD_MON, '늦게 끝난 주 읽기가 메인 창이 넣은 주를 덮었다');
        assert.ok(A.doc.title.includes('11/16~11/21'), '창 제목이 메인 창이 넣은 주가 아니다: ' + A.doc.title);
        assert.strictEqual(A.$('#awNext').disabled, false, '읽기가 끝났는데 ‹ › 이 잠겨 있다');
        //  숨긴 뒤에 끝난 읽기
        A.ev('__attendWinHidden()');
        open(A, dpay(DAY_B));
        A.ev('__holdOn = true');
        tab(A, 'week');
        A.ev('__attendWinHidden()');
        A.ev('__holdOn = false; __held.splice(0).forEach(function(f){ f(); })'); await tick(80);
        assert.strictEqual(A.ev('AWE.p'), null, '숨긴 뒤에 끝난 주 읽기가 주간 상태를 되살렸다');
        assert.strictEqual(view(A), 'day');
        assert.strictEqual(A.ev('ATW.wk'), '');
        assert.deepStrictEqual(A.errors, []);
      } finally { A.close(); }
    },
  };

  test('(A) R1 R2 R3: 탭을 오가도 일간 날짜와 쓰던 글, 주간 주와 쓰던 글이 그대로다. 떠날 때 임시 저장, 작은 창 닫기, 돌아오면 제목, 초점, 새로 읽기', () => checks.keepBoth(app));
  test('(A) R4: 주간으로 연 창에서 일간 탭은 오늘을 한 번만 청하고(두 번 눌러도), payload 가 와야 바뀐다. 8초 뒤엔 다시 청한다', () => checks.dayFirst(app));
  test('(A) R7: 일간이 살아 있을 때 메인 창의 주간 payload 는 일간 상태를 비우지 않고 주간 탭으로 바꾼다', () => checks.weekPayloadKeepsDay(app));
  test('(A) R9: atEdShown 은 일간 탭일 때만 참이다(주간 탭에서는 일간 payload 가 있어도 거짓)', () => checks.edShown(app));
  test('(A) F1: 첫 payload 전(부팅 직후, 숨긴 뒤)에는 탭이 아무것도 읽거나 청하지 않고, 진짜 주간 임시 저장이 첫 payload 뒤에도 그대로다', () => checks.readyGate(app));
  test('(A) F2b: 주간 탭에서 일간을 보내는 중, 일간 탭에서 주간을 보내는 중이면 닫기 판정이 busy 다. 닫을 때는 두 쪽 임시 저장을 다 쓴다', () => checks.closeBusy(app));
  test('(A) F3: 늦게 끝난 주 읽기는 그 사이 메인 창이 넣은 주를 덮지 않고, 숨긴 뒤에 끝나면 주간을 되살리지 않는다', () => checks.seqGuard(app));

  test('(A) F2a: 주간 탭을 처음 눌러 읽는 사이 일간을 보내기 시작하면, 읽기가 끝나도 일간 화면 그대로이고 주는 숨은 채 열린다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      A.ev('__holdOn = true');
      tab(A, 'week');
      A.ev('ATE.sending = true');
      A.ev('__holdOn = false; __held.splice(0).forEach(function(f){ f(); })'); await tick(80);
      assert.strictEqual(view(A), 'day', '일간을 보내는 중에 주간 화면으로 바꿨다');
      assert.ok(shown(A, '#atEd') && !shown(A, '#awEd'));
      assert.strictEqual(A.ev('AWE.mon'), MON, '그 주를 숨은 채 열지 않았다');
      assert.strictEqual(A.ev('ATW.wk'), 'wedit');
      assert.strictEqual(A.doc.title, dayTitle(A, DAY_A));
      A.ev('ATE.sending = false');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
    //  근무시간 확인 창을 띄운 중(ATE.asking)에도 같고, 묻는 동안 탭은 조용히 막힌다
    const B = bootAttend();
    try {
      open(B, dpay(DAY_A));
      B.ev('__holdOn = true');
      tab(B, 'week');
      B.ev('ATE.asking = true');
      B.ev('__holdOn = false; __held.splice(0).forEach(function(f){ f(); })'); await tick(80);
      assert.strictEqual(view(B), 'day', '근무시간 확인 창을 띄운 중에 주간 화면으로 바꿨다');
      assert.strictEqual(B.ev('AWE.mon'), MON);
      tab(B, 'week');
      assert.strictEqual(view(B), 'day', '근무시간 확인 창을 띄운 중인데 탭이 바뀌었다');
      assert.deepStrictEqual(B.evJSON('__toasts'), []);
      B.ev('ATE.asking = false');
      tab(B, 'week');
      assert.strictEqual(view(B), 'wedit', '숨은 채 연 주간으로 들어가지 못했다');
      assert.deepStrictEqual(B.errors, []);
    } finally { B.close(); }
  });

  async function hiddenRender(src) {
    const A = bootAttend(src);
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      input(A, '#awMeet', '주간 글');
      A.$('#awMeet').focus();
      tab(A, 'day');
      open(A, dpay(DAY_A, { refresh: true }));
      assert.strictEqual(A.ev('ATW.wkStale'), false, '과제 목록이 같은데 다시 그릴 표시를 했다');
      tab(A, 'week');
      assert.strictEqual(A.doc.activeElement, A.$('#awMeet'), '같은 과제 목록의 refresh 뒤에 주간 초점 칸을 잃었다');
      tab(A, 'day');
      const more = PROJ.concat([{ key: 'c-e', name: '다온 데이터 정비', color: '#123456' }]);
      open(A, dpay(DAY_A, { refresh: true, projects: more }));
      assert.strictEqual(A.ev('ATW.wkStale'), true, '숨은 주간이 바뀐 과제 목록을 그릴 표시를 하지 않았다');
      tab(A, 'week');
      assert.strictEqual(A.ev('ATW.wkStale'), false);
      assert.strictEqual(A.doc.activeElement, A.$('#awMeet'), '다시 그린 뒤 초점 칸으로 돌아오지 않았다');
      A.$('#awEd [data-awadd="hours"]').click();
      assert.ok(A.$('#awAddList [data-awaddname="다온 데이터 정비"]'), '돌아왔는데 새 과제 목록으로 그리지 않았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  }
  test('(A) F4: 숨은 주간은 같은 과제 목록의 refresh 로 다시 그려지지 않아 초점 칸이 남고, 과제 목록이 바뀐 refresh 는 돌아올 때 새 목록으로 그린다', () => hiddenRender(app));

  test('(A) F5: 일간 탭의 설정에서 주간 입력 방식을 바꾸면 숨은 주간 편집에도 적용된다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      assert.strictEqual(A.ev('AWE.form'), 'free');
      tab(A, 'day');
      A.$('#atGear').click(); await tick();
      A.$('#atsT-weekly').click();
      A.$('#atsPane [data-atskey="weekly.form"][data-atsval="blk"]').click();
      assert.strictEqual(A.ev('AWE.form'), 'blk', '숨은 주간 편집에 입력 방식이 적용되지 않았다');
      A.ev("closeModal('#atsModal')"); await tick(200);
      tab(A, 'week');
      assert.strictEqual(view(A), 'wedit');
      assert.ok(shown(A, '#awPa'), '주간으로 돌아왔는데 과제별 화면이 아니다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) F6: 불러오는 중 막기는 떠나는 화면만 본다(숨은 주간이 가져오는 중이어도 주간 탭으로 들어간다)', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      tab(A, 'day');
      A.ev('AWE.busy = true');
      tab(A, 'week');
      assert.strictEqual(view(A), 'wedit', '숨은 주간이 바쁘다고 들어가지 못했다');
      A.ev('AWE.busy = false');
      A.ev(`ATE.navPending = '${DAY_B}'`);
      tab(A, 'day');
      assert.strictEqual(view(A), 'day', '숨은 일간이 날짜를 불러오는 중이라고 들어가지 못했다');
      A.ev("ATE.navPending = ''");
    } finally { A.close(); }
  });

  test('(A) 과제별 입력(blk): 일간에 다녀와도 과제별 글이 그대로다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      A.ev("awSetForm('blk')");
      if (A.$('#awAddMenu').classList.contains('hidden')) A.$('#awPa [data-awadd="blk"]').click();
      A.$(`#awAddList [data-awaddname="${P1}"]`).click();
      input(A, '#awPaEd textarea[data-awf="prog"]', '- 과제별 진행 글');
      tab(A, 'day');
      assert.ok(A.ev(`localStorage.getItem('tc_attWDraft:7:${MON}')`).includes('과제별 진행 글'), '과제별 글을 임시 저장에 쓰지 않았다');
      tab(A, 'week');
      assert.strictEqual(A.ev('AWE.form'), 'blk');
      assert.strictEqual(A.$('#awPaEd textarea[data-awf="prog"]').value, '- 과제별 진행 글', '일간에 다녀왔는데 과제별 글이 없어졌다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R5: 주간 목록을 보다가 일간에 다녀오면 다시 목록이고 목록을 새로 읽는다', async () => {
    const A = bootAttend();
    try {
      open(A, wpay(MON)); await tick(60);
      A.$('#awBack').click(); await tick(40);
      assert.strictEqual(view(A), 'wlist');
      assert.strictEqual(A.doc.title, '주간보고');
      assert.strictEqual(A.$('#atwTabs [data-atwtab="week"]').getAttribute('aria-controls'), 'awList', '주간 탭이 가리키는 화면이 목록이 아니다');
      tab(A, 'day');
      open(A, dpay(TODAY));
      assert.strictEqual(view(A), 'day');
      const c0 = A.ev('__calls.length'), n0 = A.posted.length;
      tab(A, 'week');
      assert.strictEqual(view(A), 'wlist', '주간 탭이 마지막에 보던 목록으로 돌아가지 않았다');
      assert.ok(shown(A, '#awList') && !shown(A, '#awEd') && !shown(A, '#atEd'));
      assert.strictEqual(A.doc.title, '주간보고');
      await tick(40);
      assert.ok(A.evJSON('__calls').slice(c0).some((c) => c[0] === 'reportWeeklyList'), '목록으로 돌아와 목록을 새로 읽지 않았다');
      assert.strictEqual(navs(A, n0).length, 1, '목록으로 돌아와 과제 목록 새로 읽기를 청하지 않았다');
      //  목록에서 [작성]을 누르면 편집, 탭은 주간 그대로
      A.$('#awList [data-awact="new"]').click(); await tick(60);
      assert.strictEqual(view(A), 'wedit');
      assert.deepStrictEqual(sel(A).map((x) => x[1]), ['false', 'true']);
      assert.strictEqual(A.$('#atwTabs [data-atwtab="week"]').getAttribute('aria-controls'), 'awEd');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R6: 보내는 중이면 알림 하나로 막고, 불러오는 중이면 아무 일도 하지 않는다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      tab(A, 'day');
      assert.strictEqual(view(A), 'day');
      //  일간 보내는 중
      A.ev('ATE.sending = true');
      tab(A, 'week');
      assert.strictEqual(view(A), 'day', '일간을 보내는 중인데 탭이 바뀌었다');
      assert.deepStrictEqual(A.evJSON('__toasts'), [['보고하는 중입니다. 끝난 뒤에 바꾸세요', 'warn']]);
      A.ev('ATE.sending = false; __toasts.length = 0');
      //  일간 불러오는 중(‹ ›)
      A.ev(`ATE.navPending = '${DAY_B}'`);
      tab(A, 'week');
      assert.strictEqual(view(A), 'day', '날짜를 불러오는 중인데 탭이 바뀌었다');
      assert.deepStrictEqual(A.evJSON('__toasts'), [], '불러오는 중에 알림을 띄웠다');
      A.ev("ATE.navPending = ''");
      tab(A, 'week');
      assert.strictEqual(view(A), 'wedit');
      //  주간 보내는 중, 주간 불러오는 중
      A.ev('AWE.sending = true');
      tab(A, 'day');
      assert.strictEqual(view(A), 'wedit', '주간을 보내는 중인데 탭이 바뀌었다');
      assert.deepStrictEqual(A.evJSON('__toasts'), [['보고하는 중입니다. 끝난 뒤에 바꾸세요', 'warn']]);
      A.ev('AWE.sending = false; __toasts.length = 0; AWE.nav = true');
      tab(A, 'day');
      assert.strictEqual(view(A), 'wedit', '주를 불러오는 중인데 탭이 바뀌었다');
      A.ev('AWE.nav = false; AWE.busy = true');
      tab(A, 'day');
      assert.strictEqual(view(A), 'wedit', '가져오는 중인데 탭이 바뀌었다');
      assert.deepStrictEqual(A.evJSON('__toasts'), []);
      A.ev('AWE.busy = false');
      tab(A, 'day');
      assert.strictEqual(view(A), 'day');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R7: 주간이 살아 있을 때 메인 창의 일간 payload(다른 날짜)는 주간 상태를 두고 일간 탭에서 그 날짜를 연다. refresh 회신은 탭을 바꾸지 않고 ATW.ctx 를 고친다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      input(A, '#awMeet', '주간 글');
      //  주간 탭에서 refresh 회신(새 과제가 생겼다): 탭 그대로, 일간 날짜 그대로, 주간 맥락에 새 과제
      const more = PROJ.concat([{ key: 'c-e', name: '다온 데이터 정비', color: '#123456' }]);
      open(A, dpay(DAY_B, { refresh: true, projects: more }));
      assert.strictEqual(view(A), 'wedit', 'refresh 회신이 탭을 바꿨다');
      assert.strictEqual(A.ev('ATE.date'), DAY_A, '다른 날짜의 refresh 회신이 일간 날짜를 바꿨다');
      assert.ok(A.evJSON('ATW.ctx.projects.map(function(x){ return x.name; })').includes('다온 데이터 정비'), 'refresh 회신의 과제 목록이 ATW.ctx 에 들어가지 않았다');
      assert.ok(A.evJSON('AWE.p.projects.map(function(x){ return x.name; })').includes('다온 데이터 정비'), '살아 있는 주간 편집의 과제 목록이 바뀌지 않았다');
      assert.strictEqual(A.$('#awMeet').value, '주간 글');
      assert.ok(A.doc.title.startsWith('주간보고 '), 'refresh 회신이 창 제목을 일간으로 바꿨다: ' + A.doc.title);
      //  메인 창이 다른 날짜의 일간 payload 를 넣었다
      open(A, dpay(DAY_B));
      assert.strictEqual(view(A), 'day', '일간 payload 로 일간 탭이 되지 않았다');
      assert.strictEqual(A.ev('ATE.date'), DAY_B, '넣은 날짜로 열지 않았다');
      assert.strictEqual(A.doc.title, dayTitle(A, DAY_B));
      assert.ok(A.ev(`localStorage.getItem('tc_attWDraft:7:${MON}')`).includes('주간 글'), '일간으로 바꾸며 주간 임시 저장을 쓰지 않았다');
      assert.ok(A.ev('!!AWE.p') && A.ev('AWE.mon') === MON && A.ev('AWE.meet') === '주간 글', '일간 payload 가 주간 상태를 비웠다(R7)');
      //  일간 탭에서의 refresh 회신도 주간 맥락을 고친다
      open(A, dpay(DAY_B, { refresh: true, projects: PROJ }));
      assert.strictEqual(view(A), 'day');
      assert.ok(!A.evJSON('ATW.ctx.projects.map(function(x){ return x.name; })').includes('다온 데이터 정비'), '일간 탭의 refresh 회신이 ATW.ctx 를 고치지 않았다');
      tab(A, 'week');
      assert.strictEqual(view(A), 'wedit');
      assert.strictEqual(A.$('#awMeet').value, '주간 글', '주간으로 돌아왔는데 쓰던 글이 없다');
      //  일간을 보내는 중에 주간 payload: 알리고 받지 않는다
      tab(A, 'day');
      A.ev('ATE.sending = true');
      open(A, wpay(NEXT)); await tick(40);
      assert.strictEqual(view(A), 'day', '일간을 보내는 중인데 주간 payload 를 받았다');
      assert.deepStrictEqual(A.evJSON('__toasts').map((t) => t[0]), ['근태 보고를 보내는 중입니다. 끝난 뒤에 주간보고를 여세요']);
      assert.strictEqual(A.ev('AWE.mon'), MON);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R7: 일간으로 연 창에서 주간 탭을 처음 누르면 일간 payload 의 과제 목록과 신원으로 이번 주를 연다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      assert.deepStrictEqual(A.evJSON('ATW.ctx.projects.map(function(x){ return x.name; })'), PROJ.map((p) => p.name), '일간 payload 의 과제 목록이 ATW.ctx 에 없다');
      assert.strictEqual(A.ev('ATW.ctx.me.userId'), 7);
      tab(A, 'week'); await tick(80);
      assert.deepStrictEqual(A.evJSON('AWE.p.projects.map(function(x){ return x.name; })'), PROJ.map((p) => p.name), '주간 편집에 과제 목록이 없다');
      assert.strictEqual(A.ev('AWE.p.me.userId'), 7);
    } finally { A.close(); }
  });

  test('(A) R4 R7: 주간 탭을 처음 눌러 이번 주를 읽는 사이 메인 창이 일간을 넣으면 일간 탭에 머물고, 그 주는 숨은 채 열려 다음 주간 탭에서 바로 보인다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week');
      assert.strictEqual(view(A), 'day');
      open(A, dpay(DAY_B));
      assert.strictEqual(view(A), 'day');
      assert.strictEqual(A.ev('ATW.pend'), null, '일간 payload 가 기다림을 끝내지 않았다');
      await tick(80);
      assert.strictEqual(view(A), 'day', '늦게 끝난 주 읽기가 주간 탭으로 끌고 갔다');
      assert.strictEqual(A.ev('ATE.date'), DAY_B);
      assert.strictEqual(A.doc.title, dayTitle(A, DAY_B), '숨은 주간이 열리며 창 제목을 바꿨다');
      assert.strictEqual(A.ev('AWE.mon'), MON, '그 주를 숨은 채 열지 않았다');
      const n0 = A.posted.length;
      tab(A, 'week');
      assert.strictEqual(view(A), 'wedit', '숨은 채 연 주간으로 바로 가지 않았다');
      assert.deepStrictEqual(navs(A, n0), [{ cmd: 'attendNav', date: MON, refresh: true }]);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R8: 숨기기는 두 편집 상태를 비우고 탭을 처음 상태(일간, 주간은 안 연 것)로 돌린다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      tab(A, 'week'); await tick(80);
      assert.strictEqual(A.ev('ATW.wk'), 'wedit');
      A.ev('__attendWinHidden()');
      assert.strictEqual(A.ev('ATE.p'), null, '일간 상태가 남았다');
      assert.strictEqual(A.ev('AWE.p'), null, '주간 상태가 남았다');
      assert.strictEqual(view(A), 'day');
      assert.strictEqual(A.ev('ATW.wk'), '', '주간 탭의 마지막 화면이 남았다');
      assert.strictEqual(A.ev('ATW.pend'), null);
      assert.strictEqual(A.ev('ATW.mem.day || ATW.mem.wedit || ATW.mem.wlist'), null, '초점과 스크롤 기억이 남았다');
      assert.deepStrictEqual(sel(A).map((x) => x[1]), ['true', 'false'], '탭이 처음 상태가 아니다');
      assert.strictEqual(A.doc.title, '근태 보고');
      assert.ok(A.doc.documentElement.classList.contains('at-idle'));
      //  숨긴 동안 탭을 눌러도 아무 일이 없다
      const n0 = A.posted.length;
      tab(A, 'week'); await tick(40);
      assert.strictEqual(view(A), 'day');
      assert.strictEqual(A.posted.length, n0);
      //  다시 열면 넣은 대상으로 시작하고, 주간 탭은 처음 누르는 것이다(이번 주)
      open(A, dpay(DAY_B));
      assert.strictEqual(A.ev('ATE.date'), DAY_B);
      tab(A, 'week'); await tick(80);
      assert.strictEqual(A.ev('AWE.mon'), MON);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) R10: 탭 줄의 ← → 는 옆 탭으로 초점만 옮기고(고르지 않는다) 전역 단축키로 새지 않는다', async () => {
    const A = bootAttend();
    try {
      open(A, dpay(DAY_A));
      const d = A.$('#atwTabs [data-atwtab="day"]'), w = A.$('#atwTabs [data-atwtab="week"]');
      d.focus();
      let leaked = 0;
      A.doc.addEventListener('keydown', () => { leaked++; });
      const k = new A.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      d.dispatchEvent(k);
      assert.strictEqual(A.doc.activeElement, w, '→ 로 옆 탭에 초점이 가지 않았다');
      assert.ok(k.defaultPrevented, '→ 의 기본 동작을 막지 않았다');
      assert.strictEqual(leaked, 0, '→ 가 전역 단축키로 샜다');
      assert.strictEqual(view(A), 'day', '→ 가 탭을 골랐다(고르기는 Enter, Space)');
      w.dispatchEvent(new A.w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      assert.strictEqual(A.doc.activeElement, d);
      w.focus(); w.click(); await tick(80);   // Enter, Space 는 단추의 click 이다
      assert.strictEqual(view(A), 'wedit');
    } finally { A.close(); }
  });

  test('(A) 근태 창 밖(브라우저)에서는 탭 줄이 감춘 채 #atView 안에 그대로 있다', () => {
    const X = boot(app, 'https://tcapp.local/', false);
    try {
      const t = X.$('#atwTabs');
      assert.ok(t, '탭 줄이 없다');
      assert.ok(t.classList.contains('hidden'), '근태 창 밖에서 탭 줄이 보인다');
      assert.strictEqual(t.parentElement, X.$('#atView'), '근태 창 밖에서 탭 줄을 옮겼다');
      t.querySelector('[data-atwtab="week"]').click();
      assert.strictEqual(X.ev('ATW.view'), 'day', '근태 창 밖에서 탭이 동작했다');
    } finally { X.close(); }
  });

  // ── (M) 변이 ───────────────────────────────────────────────────────
  test('(M) 주간 payload 에서 일간 상태를 다시 비우면(atCloseEditor) 잡는다', async () => {
    const bad = mutate(app, "  atwShow('wedit');\n  awEdOpen(o);", "  atCloseEditor();\n  atwShow('wedit');\n  awEdOpen(o);");
    await assert.rejects(() => checks.weekPayloadKeepsDay(bad), /일간 상태를 비웠다/);
  });
  test('(M) 탭을 떠날 때 편집 상태를 비우면, 임시 저장을 빼면 잡는다', async () => {
    const clear = mutate(app, "    if(ATE.p) atDraftFlushNow();\n    atAddOpen(false);   // 과제 추가 메뉴", "    if(ATE.p) atDraftFlushNow();\n    atAddOpen(false);   // 과제 추가 메뉴\n    atCloseEditor();");
    await assert.rejects(() => checks.keepBoth(clear), /일간 상태를 비웠다|일간 payload 를 비웠다|살아 있는 일간|일간이 보던 날짜/);
    const noFlush = mutate(app, "    if(ATE.p) atDraftFlushNow();\n    atAddOpen(false);   // 과제 추가 메뉴", "    atAddOpen(false);   // 과제 추가 메뉴");
    await assert.rejects(() => checks.keepBoth(noFlush), /임시 저장/);
  });
  test('(M) F1 첫 대상 막기(ready)를 빼면, F2b 닫기 판정을 보이는 화면 기준으로 되돌리면, F3 순번 확인을 빼면 잡는다', async () => {
    await assert.rejects(() => checks.readyGate(mutate(app, "if(!ATTENDWIN || !ATW.ready || document.documentElement", "if(!ATTENDWIN || document.documentElement")), /첫 payload 전에|첫 대상 전에/);
    await assert.rejects(() => checks.closeBusy(mutate(app, "  if(ATE.sending || AWE.sending){ toast('보고하는 중입니다. 끝난 뒤에 닫으세요', 'warn'); return 'busy'; }",
      "  if(ATW.view === 'day' ? ATE.sending : AWE.sending){ toast('보고하는 중입니다. 끝난 뒤에 닫으세요', 'warn'); return 'busy'; }")), /닫기를 허락했다/);
    await assert.rejects(() => checks.seqGuard(mutate(app, '  if(ATTENDWIN && seq !== ATW.seq){ awSyncNav(); return; }', '')), /덮었다|되살렸다|창 제목/);
  });
  test('(M) F4 숨은 주간을 일간 payload 마다 다시 그리게 되돌리면 잡는다', async () => {
    await assert.rejects(() => hiddenRender(mutate(app, "  if(ATTENDWIN && ATW.view !== 'wedit'){ if(changed) ATW.wkStale = true; return; }\n", '')), /초점 칸|표시/);
  });
  test('(M) 기다리는 탭 막기를 빼면(두 번 청함), atEdShown 을 payload 만 보게 되돌리면 잡는다', async () => {
    const noPend = mutate(app, '  if(ATW.pend && Date.now() - ATW.pend.t < ATW_PEND_MS) return;\n', '');
    await assert.rejects(() => checks.dayFirst(noPend), /한 번이 아니다/);
    const oldShown = mutate(app, "ATTENDWIN ? (ATW.view === 'day' && !!ATE.p)", 'ATTENDWIN ? !!ATE.p');
    await assert.rejects(() => checks.edShown(oldShown), /R9/);
  });
}
