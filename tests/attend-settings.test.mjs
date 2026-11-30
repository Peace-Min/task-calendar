// 근태 보고 설정 창(docs/ATTEND-SETTINGS.md, 2026-11-30) 시험.
//
// 이 파일이 지키는 것:
//   (S) 정적: 톱니 단추가 일간, 주간 머리의 같은 자리(작성 보조 도구 줄 바로 뒤, 같은 모양), 창 마크업(앱 모달, 제목 근태 보고 설정),
//       항목 목록 한 곳(ATS_DEFS 두 줄, 분류 ATS_TABS), 저장 키 tc_attSet:, 근태 창 허용 목록에 #atsModal, 문구 규칙(엠 대시, en 대시, 낫표,
//       띄어 쓴 가운데 점 없음), 창 CSS 는 토큰만(hex 없음), 열람 창(PEER)은 읽지도 쓰지도 않음.
//   (B) jsdom 브라우저(메인 창): 일간 톱니가 일간 분류로 열기(분류 둘, 공통 없음, 분류에 초점, 연 자리 톱니), 주간 톱니는 주간 분류,
//       분류 위아래 키, 항목 줄(이름, 세로 라디오, 지금 값 표시), 고르면 바로 저장(확인 창, 알림 없음), 라디오 방향키, Esc 로 닫기,
//       항목 목록에 한 줄 더하면 창에 나온다(공통 분류도), 저장 읽기(맞지 않는 값은 기본값, 다른 값 보존, 깨진 저장), 옛 tc_awForm 옮겨 담기,
//       일간 자동 가져오기 셋(개인 일정, 이전 보고, 안 함)의 처음 블록과 가져오기 패널 처음 값, [작성 취소]도 설정을 따른다.
//   (A) jsdom 근태 창(?win=attend): 이전 보고 자동 가져오기(전날 reportDailyList, 읽는 동안 블록 없음, 한 번에 채움, 보고 없는 날은 고정 과제만,
//       기다리는 동안 쓴 메모는 남김, [작성 취소]), 보고한 날과 임시 저장 있는 날은 그대로, 창은 body 바로 아래.
//   (M) 변이: 설정을 무시한 가져오기 처음 값, 안 함 무시, 기다림 없이 고정 과제 먼저, 채우기 빼기, 옮겨 담기 빼기, 맞지 않는 값 거르기 빼기,
//       허용 목록 빼기를 같은 검사가 잡는다.
// 날짜는 harness 의 pinToday(PIN_MONTH_END) 로 고정한다. 과제 이름은 가짜다.
import { test, skip, assert, loadAppSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, pinToday, PIN_MONTH_END } from './harness.mjs';

const app = loadAppSource();
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
const between = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, '구간을 찾지 못했다: ' + a); return src.slice(i, j); };
const GEAR = (id) => `<button type="button" class="btn sm wa-b ats-b" id="${id}" title="설정" aria-label="설정" aria-haspopup="dialog" aria-controls="atsModal"></button>`;

// ══ (S) 정적 ══════════════════════════════════════════════════════════
test('(S) 톱니는 일간, 주간 머리의 같은 자리(작성 보조 도구 줄 바로 뒤)이고 같은 모양, 옛 주간 톱니 메뉴는 없다', () => {
  const dh = between(app, '<div class="at-ed hidden" id="atEd"', '<div class="at-ed-body" id="atEdBody">');
  const wh = between(app, '<div class="at-ed aw-ed hidden" id="awEd"', '<div class="at-ed-body" id="awBody">');
  assert.ok(/<span class="wa-tools" data-watools="d"><\/span>\s*<!--[^>]*-->\s*<button[^>]*id="atGear"/.test(dh) && dh.includes(GEAR('atGear')), '일간 톱니가 도구 줄 바로 뒤가 아니거나 모양이 다르다');
  assert.ok(/<span class="wa-tools" data-watools="w"><\/span>\s*<!--[^>]*-->\s*<button[^>]*id="awGear"/.test(wh) && wh.includes(GEAR('awGear')), '주간 톱니가 도구 줄 바로 뒤가 아니거나 모양이 다르다');
  assert.ok(!app.includes('awGearMenu') && !app.includes('data-awform'), '옛 주간 톱니 메뉴가 남아 있다');
  assert.ok(app.includes("for(const id of ['atGear', 'awGear']){ const g = document.getElementById(id); if(g && !g.querySelector('svg')) g.innerHTML = ICON.settings; }"), '두 톱니가 같은 아이콘(ICON.settings)이 아니다');
});
test('(S) 창은 앱 모달 모양(제목 근태 보고 설정, ×), 왼쪽 분류(tablist)와 오른쪽 항목(tabpanel). 항목 목록과 분류는 한 곳, 저장 키는 tc_attSet:', () => {
  const m = between(app, '<div class="overlay hidden" id="atsModal">', '<div class="overlay hidden" id="confirmModal">');
  assert.ok(m.includes('<div class="modal ats-m">') && m.includes('<div class="modal-head"><h2 id="atsHead">근태 보고 설정</h2><button type="button" class="x" data-close aria-label="닫기">×</button></div>'), '앱 모달 머리(근태 보고 설정, ×)가 아니다');
  assert.ok(m.includes('<div class="ats-tabs" id="atsTabs" role="tablist" aria-orientation="vertical" aria-label="분류"></div>') && m.includes('<div class="ats-pane" id="atsPane" role="tabpanel"></div>'), '분류 목록과 항목 칸이 없다');
  assert.ok(!/modal-foot|저장/.test(m), '저장 단추나 바닥 줄이 있다');
  assert.ok(app.includes("const ATS_TABS = [['daily', '일간'], ['weekly', '주간'], ['common', '공통']];"), '분류 이름표가 일간, 주간, 공통 순서가 아니다');
  const defs = between(app, 'const ATS_DEFS = [', '];');
  assert.deepStrictEqual(defs.split('\n').filter((l) => l.includes('key:')).map((l) => l.trim()), [
    "{ key: 'daily.auto', tab: 'daily', label: '자동 가져오기', options: [['cal', '개인 일정'], ['prev', '이전 보고'], ['none', '안 함']], def: 'cal', store: 'local' },",
    "{ key: 'weekly.form', tab: 'weekly', label: '입력 방식', options: [['free', '자유 입력'], ['blk', '과제별']], def: 'free', store: 'local' },",
  ], '항목 목록(이름, 선택지, 기본값, store)이 문서 2절과 다르다');
  assert.ok(app.includes("const ATS_PREFIX = 'tc_attSet:';"), '저장 키가 tc_attSet: 가 아니다');
  //  열람 창(PEER)은 읽지도(기본값) 쓰지도 않는다
  const code = between(app, 'function atsAll(who){', 'function atsTabsShown(){');
  assert.ok(code.includes('  if(PEER) return out;') && code.includes('  if(PEER || !atsValid(d, val)) return false;'), '열람 창에서 설정을 읽거나 쓴다');
});
function allowListCheck(src) {
  const m = /html\[data-attendwin\] body > ((?::not\(#[\w-]+\))+)\s*\{\s*display:\s*none !important/.exec(src);
  assert.ok(m, '근태 창 허용 목록 규칙을 찾지 못했다');
  assert.ok(m[1].includes(':not(#atsModal)'), '근태 창 허용 목록에 설정 창(#atsModal)이 없다');
}
test('(S) 근태 창 허용 목록에 설정 창(#atsModal)이 들어 있다', () => allowListCheck(app));
test('(S) 문구 규칙: 창 마크업, 설정 코드, CSS 에 엠 대시, en 대시, 낫표, 띄어 쓴 가운데 점이 없고 CSS 색은 토큰만', () => {
  const parts = [between(app, '<div class="overlay hidden" id="atsModal">', '<div class="overlay hidden" id="confirmModal">'),
    between(app, '/* ── 근태 보고 설정(docs/ATTEND-SETTINGS.md)', '/* ── 고정 과제(FEEDBACK-1118'),
    between(app, 'function atInitWaitArm(){', '//  상태 하나(처음 상태나 임시 저장)를 화면 모델에 깐다')];
  const css = app.split('\n').filter((l) => /^\.(btn\.sm\.wa-b\.ats-b|modal\.ats-m|modal-body\.ats-body|ats-)/.test(l));
  assert.ok(css.length >= 10, '설정 창 CSS 를 찾지 못했다');
  for (const p of parts.concat(css.join('\n'))) {
    assert.ok(!/[—–「」]/.test(p), '금지 기호가 있다');
    assert.ok(!/(^|\s)·|·(\s|$)/m.test(p), '띄어 쓴 가운데 점이 있다');
  }
  assert.ok(!/#[0-9a-fA-F]{3,6}\b|rgba?\(/.test(css.join('\n')), '설정 창 CSS 에 원색이 있다');
});
test('(M) 변이 S1: 허용 목록에서 설정 창을 빼면 허용 목록 검사가 잡는다', () => {
  assert.throws(() => allowListCheck(mutate(app, ':not(#confirmModal):not(#atsModal)', ':not(#confirmModal)')), /설정 창/);
});

// ══ jsdom ═════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('attend-settings: jsdom 미설치, 설정 창과 자동 가져오기 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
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
        pinToday(win, PIN_MONTH_END);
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
  const stubHost = (X, rep) => X.ev(`window.__calls = []; window.__rep = ${rep || '{}'};
    hostRequest = function(cmd, p){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
      var r = __rep[cmd]; if(typeof r === 'function') r = r(p);
      return Promise.resolve(r === undefined ? { ok:false, error:'시험: 회신 없음' } : JSON.parse(JSON.stringify(r))); };`);
  const shown = (X, sel) => { const e = X.$(sel); return !!e && !e.classList.contains('hidden'); };
  const key = (X, el, k) => el.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const esc = (X) => X.doc.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event('input', { bubbles: true })); };
  const toastSpy = (X) => X.ev('window.__toasts = []; (function(){ var o = toast; toast = function(m, k){ window.__toasts.push([String(m), k]); return o.apply(this, arguments); }; })();');

  const T = PIN_MONTH_END, Y = '2026-11-29';
  const CA = '2026-07-01T00:00:00.000Z';
  const E = (o) => Object.assign({ allDay: true, startTime: '', endTime: '', location: '', memo: '', hours: null, endDate: '', recur: null, recurExcept: [], createdAt: CA, updatedAt: CA }, o);
  //  알파: 일정, 베타: 일정, 감마: 할 일, 델타: 기록 없음(고정 과제로 쓴다)
  const stateFor = () => ({
    categories: [
      { id: 'c-a', name: '알파', color: '#3e5be0', desc: '', createdAt: CA },
      { id: 'c-b', name: '베타', color: '#2e9e6b', desc: '', createdAt: CA },
      { id: 'c-c', name: '감마', color: '#d97706', desc: '', createdAt: CA },
      { id: 'c-d', name: '델타', color: '#5b6b7d', desc: '', createdAt: CA },
    ],
    entries: [E({ id: 'e-a1', date: T, title: '화면 검토', categoryId: 'c-a' }), E({ id: 'e-b1', date: T, title: '고객 회신', categoryId: 'c-b' })],
    todos: [{ id: 't-c', text: '감마 점검', done: false, categoryId: 'c-c', due: T, endDate: '', prio: 'normal', completedAt: '', note: '', dayNotes: {}, createdAt: CA, updatedAt: CA }],
    rooms: [], attendance: {},
  });
  const clearAll = (X) => X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && /^tc_(attDraft|attWDraft|attSet|awForm|attPin|attKind):/.test(k + ':')) localStorage.removeItem(k); } })()");
  function bootBrowser(src = app) {
    const X = boot(src, 'https://tcapp.local/', false);
    X.ev('state = ' + JSON.stringify(stateFor()) + ';');
    clearAll(X);
    return X;
  }
  const setAuto = (X, who, v) => X.ev(`localStorage.setItem('tc_attSet:${who}', JSON.stringify({ v: 1, values: { 'daily.auto': '${v}' } }))`);
  const pin = (X, who) => X.ev(`localStorage.setItem('tc_attPin:${who}', JSON.stringify({ v: 1, ids: ['c-d'] }))`);
  const openB = (X) => { X.ev("pcSetTab('attend')"); X.ev(`atOpen(${JSON.stringify(T)})`); };
  const blk = (X) => X.evJSON('ATE.blocks.map(function(b){ return [b.name, b.hours, b.text]; })');
  const names = (X) => blk(X).map((b) => b[0]);
  const stored = (X, who) => JSON.parse(X.ev(`localStorage.getItem('tc_attSet:${who}')`));

  // ── (B) 창 ───────────────────────────────────────────────────────────
  function windowCheck(src = app) {
    return (async () => {
      const X = bootBrowser(src);
      try {
        toastSpy(X);
        openB(X);
        const g = X.$('#atGear');
        assert.ok(g.querySelector('svg.ic'), '일간 톱니 아이콘이 없다');
        g.click(); await tick();
        assert.ok(shown(X, '#atsModal'), '일간 톱니로 설정 창이 열리지 않는다');
        assert.strictEqual(X.$('#atsModal').parentElement, X.doc.body, '설정 창이 body 바로 아래가 아니다');
        const tabs = () => X.evJSON("[].map.call(document.querySelectorAll('#atsTabs [data-atstab]'), function(b){ return [b.textContent, b.getAttribute('aria-selected'), b.tabIndex]; })");
        assert.deepStrictEqual(tabs(), [['일간', 'true', 0], ['주간', 'false', -1]], '분류가 일간, 주간(일간 고름)이 아니거나 항목 없는 공통이 나온다');
        assert.strictEqual(X.doc.activeElement, X.$('#atsT-daily'), '열면 고른 분류에 초점이 가지 않는다');
        assert.strictEqual(X.ev("_modalStack[_modalStack.length - 1].opener === document.getElementById('atGear')"), true, '닫으면 돌아갈 자리가 일간 톱니가 아니다');
        const rows = () => X.evJSON("[].map.call(document.querySelectorAll('#atsPane .ats-row'), function(r){ return [r.querySelector('.ats-k').textContent, r.querySelector('[role=radiogroup]').getAttribute('aria-labelledby') === r.querySelector('.ats-k').id, [].map.call(r.querySelectorAll('[role=radio]'), function(b){ return b.textContent + ':' + b.getAttribute('aria-checked') + ':' + b.tabIndex + ':' + !!b.querySelector('.ats-dot'); })]; })");
        assert.deepStrictEqual(rows(), [['자동 가져오기', true, ['개인 일정:true:0:true', '이전 보고:false:-1:true', '안 함:false:-1:true']]], '일간 항목 줄(이름, 세로 라디오, 지금 값)이 다르다');
        assert.strictEqual(X.$('#atsPane').textContent, '자동 가져오기개인 일정이전 보고안 함', '항목 칸에 설명이나 안내 글이 있다');
        //  분류: ↓ 로 주간, ↑ 로 일간
        key(X, X.$('#atsT-daily'), 'ArrowDown');
        assert.strictEqual(X.doc.activeElement, X.$('#atsT-weekly'), '↓ 로 주간 분류에 가지 않는다');
        assert.deepStrictEqual(rows(), [['입력 방식', true, ['자유 입력:true:0:true', '과제별:false:-1:true']]], '주간 항목 줄이 다르다');
        key(X, X.$('#atsT-weekly'), 'ArrowUp');
        assert.strictEqual(tabs()[0][1], 'true', '↑ 로 일간 분류에 돌아오지 않는다');
        X.$('#atsT-weekly').click();
        assert.strictEqual(tabs()[1][1], 'true', '분류를 눌러 바꾸지 못한다');
        X.$('#atsT-daily').click();
        //  고르면 바로 저장(확인 창, 알림 없음)
        X.$('#atsPane [data-atsval="none"]').click();
        assert.deepStrictEqual(stored(X, 'me'), { v: 1, values: { 'daily.auto': 'none' } }, '고른 값을 계정별 설정에 바로 저장하지 않았다');
        assert.strictEqual(X.$('#atsPane [data-atsval="none"]').getAttribute('aria-checked'), 'true');
        assert.strictEqual(X.doc.activeElement, X.$('#atsPane [data-atsval="none"]'), '고른 선택지에 초점이 남지 않는다');
        //  라디오 방향키: 끝에서 ↓ 는 처음으로(고르며 옮긴다), ← 는 앞으로
        key(X, X.doc.activeElement, 'ArrowDown');
        assert.strictEqual(X.ev("atsGet('daily.auto')"), 'cal', '끝에서 ↓ 가 처음 선택지를 고르지 않는다');
        key(X, X.doc.activeElement, 'ArrowLeft');
        assert.strictEqual(X.ev("atsGet('daily.auto')"), 'none', '← 가 앞 선택지를 고르지 않는다');
        key(X, X.doc.activeElement, 'Home');
        assert.strictEqual(X.ev("atsGet('daily.auto')"), 'cal');
        X.$('#atsPane [data-atsval="prev"]').click();
        assert.strictEqual(X.ev("atsGet('daily.auto')"), 'prev');
        assert.deepStrictEqual(X.evJSON('__toasts'), [], '알림이 떴다');
        assert.ok(!shown(X, '#confirmModal'), '확인 창이 떴다');
        //  Esc 는 창만 닫는다
        esc(X); await tick(200);
        assert.ok(!shown(X, '#atsModal') && X.ev('ATT.screen') === 'edit', 'Esc 가 창만 닫지 않는다');
        //  주간 톱니는 주간 분류로
        X.ev("atCloseEditor(); localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend'); awOpen('2026-11-23')");
        X.$('#awGear').click(); await tick();
        assert.ok(shown(X, '#atsModal') && X.$('#atsTabs .ats-t.on').dataset.atstab === 'weekly', '주간 톱니가 주간 분류로 열지 않는다');
        assert.strictEqual(X.ev("_modalStack[_modalStack.length - 1].opener === document.getElementById('awGear')"), true, '닫으면 돌아갈 자리가 주간 톱니가 아니다');
        X.$('#atsModal .modal-head .x').click(); await tick(200);
        assert.ok(!shown(X, '#atsModal'), '× 로 닫히지 않는다');
        assert.deepStrictEqual(X.errors, []);
      } finally { X.close(); }
    })();
  }
  test('(B) 창: 일간 톱니는 일간 분류(분류 둘, 초점, 연 자리), 분류 키, 항목 줄(세로 라디오, 지금 값), 고르면 바로 저장(알림, 확인 없음), 라디오 키, Esc, 주간 톱니는 주간 분류', () => windowCheck());

  test('(B) 항목 목록에 한 줄 더하면 창에 나온다(같은 분류는 줄이 늘고, 공통 분류는 그때 나타난다). 쓰는 곳은 atsGet 으로 읽는다', async () => {
    const extra = "\n  { key: 'daily.zz', tab: 'daily', label: '시험 항목', options: [['a', '가'], ['b', '나']], def: 'b', store: 'local' },"
      + "\n  { key: 'common.zz', tab: 'common', label: '공통 시험', options: [['x', '하나'], ['y', '둘']], def: 'x', store: 'local' },";
    const src = mutate(app, "def: 'free', store: 'local' },", "def: 'free', store: 'local' }," + extra);
    const X = bootBrowser(src);
    try {
      openB(X);
      X.$('#atGear').click(); await tick();
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atsTabs [data-atstab]'), function(b){ return b.textContent; })"), ['일간', '주간', '공통'], '공통 분류가 일간, 주간 다음에 나오지 않는다');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atsPane .ats-k'), function(k){ return k.textContent; })"), ['자동 가져오기', '시험 항목'], '같은 분류의 새 항목이 줄로 나오지 않는다');
      assert.strictEqual(X.$('#atsPane [data-atskey="daily.zz"][data-atsval="b"]').getAttribute('aria-checked'), 'true', '새 항목의 기본값이 표시되지 않는다');
      X.$('#atsT-common').click();
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atsPane [role=radio]'), function(b){ return b.textContent; })"), ['하나', '둘']);
      X.$('#atsPane [data-atsval="y"]').click();
      assert.strictEqual(X.ev("atsGet('common.zz')"), 'y');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  function storeCheck(src = app) {
    const X = bootBrowser(src);
    try {
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'free' }, '저장이 없을 때 기본값이 아니다');
      X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'daily.auto': 'zzz', 'weekly.form': 'blk', 'old.key': 'keep' } }))`);
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'blk' }, '선택지에 없는 값을 기본값으로 읽지 않았다');
      assert.strictEqual(X.ev("atsSet('daily.auto', 'zzz')"), false, '선택지에 없는 값을 썼다');
      assert.strictEqual(X.ev("atsSet('no.key', 'a')"), false, '목록에 없는 키를 썼다');
      assert.strictEqual(X.ev("atsGet('no.key')"), undefined);
      assert.strictEqual(X.ev("atsSet('daily.auto', 'none')"), true);
      assert.deepStrictEqual(stored(X, 'me'), { v: 1, values: { 'daily.auto': 'none', 'weekly.form': 'blk', 'old.key': 'keep' } }, '저장에 있던 다른 값을 지웠다');
      X.ev("localStorage.setItem('tc_attSet:me', '{깨짐')");
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'free' }, '깨진 저장을 기본값으로 읽지 않았다');
      X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 2, values: { 'daily.auto': 'none' } }))`);
      assert.strictEqual(X.ev("atsGet('daily.auto')"), 'cal', '모르는 판(v)을 읽었다');
      //  옛 입력 방식 옮겨 담기: 새 저장에 weekly.form 이 없을 때만, 옛 키는 그대로
      X.ev("localStorage.removeItem('tc_attSet:me'); localStorage.setItem('tc_awForm:me', 'blk')");
      assert.strictEqual(X.ev("atsGet('weekly.form')"), 'blk', '옛 tc_awForm 을 옮겨 담지 않았다');
      assert.deepStrictEqual(stored(X, 'me'), { v: 1, values: { 'weekly.form': 'blk' } }, '옮겨 담은 값을 새 저장에 쓰지 않았다');
      assert.strictEqual(X.ev("localStorage.getItem('tc_awForm:me')"), 'blk', '옛 키를 지웠다');
      X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'weekly.form': 'free' } }))`);
      assert.strictEqual(X.ev("atsGet('weekly.form')"), 'free', '새 저장에 값이 있는데 옛 키로 덮었다');
      X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'daily.auto': 'prev' } })); localStorage.setItem('tc_awForm:me', 'nope')`);
      assert.strictEqual(X.ev("atsGet('weekly.form')"), 'free', '옛 키의 맞지 않는 값을 옮겨 담았다');
      //  주간 편집은 옮겨 담은 값으로 연다(계정 = awWho)
      X.ev("localStorage.removeItem('tc_attSet:me'); localStorage.setItem('tc_awForm:me', 'blk'); localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend'); awOpen('2026-11-23')");
      assert.strictEqual(X.ev('AWE.form'), 'blk', '주간 편집이 옮겨 담은 입력 방식으로 열지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  }
  test('(B) 저장: 기본값, 맞지 않는 값과 키는 기본값(쓰지도 않음), 다른 값 보존, 깨진 저장, 옛 tc_awForm 옮겨 담기(새 값이 있으면 그대로, 옛 키 남김)', () => storeCheck());

  // ── (B) 일간 자동 가져오기(브라우저) ─────────────────────────────────
  function autoBrowserCheck(src = app) {
    const X = bootBrowser(src);
    try {
      pin(X, 'me');
      //  개인 일정(기본): 기록 있는 과제 블록 + 고정 과제 빈 블록, 패널은 개인 일정, 보는 날짜
      openB(X);
      assert.deepStrictEqual(names(X), ['알파', '베타', '감마', '델타'], '개인 일정 처음 블록이 아니다');
      assert.deepStrictEqual([X.ev('ATE.src'), X.ev('ATE.srcDate')], ['cal', T]);
      X.ev('atCloseEditor()');
      //  안 함: 고정 과제 빈 블록만, 패널은 지금처럼 개인 일정
      setAuto(X, 'me', 'none');
      openB(X);
      assert.deepStrictEqual(blk(X), [['델타', 0, '']], '안 함인데 고정 과제 빈 블록만이 아니다');
      assert.deepStrictEqual([X.ev('ATE.src'), X.ev('ATE.srcDate')], ['cal', T], '안 함인데 패널 출처가 개인 일정이 아니다');
      assert.strictEqual(X.ev('atDirty()'), false, '처음 상태가 화면과 다르다');
      //  패널은 설정과 상관없이 직접 쓴다
      X.$('#atLoad').click();
      assert.deepStrictEqual(names(X), ['알파', '베타', '감마', '델타'], '안 함이어도 가져오기 패널로 직접 불러오지 못한다');
      //  [작성 취소]도 설정을 따른다(지금 값으로 다시 계산)
      X.$('#atCancel').click();
      assert.deepStrictEqual(blk(X), [['델타', 0, '']], '[작성 취소]가 안 함 처음 상태로 돌리지 않았다');
      setAuto(X, 'me', 'cal');
      X.$('#atLoad').click(); X.$('#atBlocks .at-blk[data-bi="0"] .at-bx').click();
      X.$('#atCancel').click();
      assert.deepStrictEqual(names(X), ['알파', '베타', '감마', '델타'], '[작성 취소]가 바꾼 설정(개인 일정)을 따르지 않았다');
      X.ev('atCloseEditor()');
      //  이전 보고(브라우저는 이전 보고를 읽지 못한다): 고정 과제만, 패널은 이전 보고, 날짜는 전날
      setAuto(X, 'me', 'prev');
      openB(X);
      assert.deepStrictEqual(blk(X), [['델타', 0, '']], '이전 보고(읽을 수 없음)인데 고정 과제 빈 블록만이 아니다');
      assert.deepStrictEqual([X.ev('ATE.src'), X.ev('ATE.srcDate')], ['prev', Y], '이전 보고인데 패널 출처나 날짜(전날)가 다르다');
      assert.ok(X.$('[data-atsrc="prev"]').classList.contains('active'), '패널의 이전 보고 탭이 눌려 있지 않다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  }
  test('(B) 일간 자동 가져오기(브라우저): 개인 일정, 안 함(고정 과제만, 패널은 개인 일정, 직접 불러오기는 그대로), [작성 취소]는 지금 설정, 이전 보고는 패널 출처와 전날', () => autoBrowserCheck());

  // ── (A) 근태 창: 이전 보고 ───────────────────────────────────────────
  const ATTEND_URL = 'https://tcapp.local/index.html?win=attend';
  function payloadFrom(saved) {
    const B = bootBrowser();
    try {
      B.ev("__bootMeta = { userId: 7 }; currentUser = { loginId: 'tester', name: '시험자' };");
      return B.evJSON(`atBuildPayload(${JSON.stringify(T)}, ${JSON.stringify(saved || null)}, false)`);
    } finally { B.close(); }
  }
  //  전날(Y) 보고 하나. 창 안에서 도는 함수라 글자로 만든다
  const PREV_ROW = { date: Y, status: '1', overtime: 0, sentAt: '', content: '[베타] : 3\n- 어제 일\n\n[감마] : 1' };
  const PREV_ROWS = `function(p){ return p.from === ${JSON.stringify(Y)} ? [${JSON.stringify(PREV_ROW)}] : []; }`;
  function bootAttend(src = app, auto = 'prev', rows = 'PREV') {
    const A = boot(src, ATTEND_URL, true);
    clearAll(A);
    if (auto) setAuto(A, '7', auto);
    pin(A, '7');
    stubHost(A, `{ reportDailyList: function(p){ return { ok: true, rows: window.__rows(p) }; } }`);
    A.ev(`window.__rows = ${rows === 'PREV' ? PREV_ROWS : 'function(){ return []; }'}`);
    //  그릴 때마다 블록 수를 적는다(한 번에 채우는지)
    A.ev('window.__bc = []; (function(){ var o = atBlocksRender; atBlocksRender = function(){ o.apply(this, arguments); window.__bc.push(ATE.blocks.length); }; })();');
    return A;
  }
  const openA = (A, saved) => A.ev('__attendWinOpen(' + JSON.stringify(payloadFrom(saved)) + ')');
  const prevCalls = (A) => A.evJSON("__calls.filter(function(c){ return c[0] === 'reportDailyList'; }).map(function(c){ return c[1].from; })");

  function prevAutoCheck(src = app) {
    return (async () => {
      const A = bootAttend(src);
      try {
        openA(A);
        assert.deepStrictEqual(prevCalls(A), [Y], '이전 보고(전날)를 읽지 않았다');
        assert.deepStrictEqual([A.ev('ATE.src'), A.ev('ATE.srcDate')], ['prev', Y], '패널 출처가 이전 보고, 전날이 아니다');
        //  읽는 동안: 블록 없음(고정 과제도 아직), 패널은 읽는 중
        assert.deepStrictEqual(blk(A), [], '읽는 동안 블록이 먼저 들어왔다(출렁임)');
        assert.strictEqual(A.doc.querySelectorAll('#atBlocks .at-blk[data-bi]').length, 0);
        assert.ok(A.$('#atCards').textContent.includes('읽는 중'), '패널에 읽는 중 안내가 없다');
        await tick();
        assert.deepStrictEqual(blk(A), [['베타', 3, '- 어제 일'], ['감마', 1, ''], ['델타', 0, '']], '이전 보고 블록 + 고정 과제 빈 블록을 채우지 않았다');
        assert.deepStrictEqual(A.evJSON('__bc').filter((n) => n !== 0 && n !== 3), [], '블록을 한 번에 채우지 않았다(중간 개수로 그렸다): ' + A.evJSON('__bc'));
        assert.strictEqual(A.ev('atDirty()'), false, '채운 블록이 처음 상태가 아니다');
        assert.strictEqual(A.ev(`localStorage.getItem('tc_attDraft:7:${T}')`), null, '채웠다고 임시 저장이 생겼다');
        assert.strictEqual(A.$('#atState').textContent, '', '채운 뒤 작성 중이 되었다');
        //  [작성 취소]: 같은 처음 상태(읽어 둔 보고, 다시 읽지 않음)
        A.$('#atBlocks .at-blk[data-bi="0"] .at-bx').click();
        assert.strictEqual(A.ev('atDirty()'), true);
        A.$('#atCancel').click(); await tick();
        assert.deepStrictEqual(names(A), ['베타', '감마', '델타'], '[작성 취소]가 이전 보고 처음 상태로 돌리지 않았다');
        assert.deepStrictEqual(prevCalls(A), [Y], '[작성 취소]가 같은 날 보고를 다시 읽었다');
        assert.deepStrictEqual(A.errors, []);
      } finally { await tick(); A.close(); }   // 읽는 중에 실패해도 회신을 받은 뒤 닫는다
    })();
  }
  test('(A) 이전 보고 자동 가져오기: 전날 보고를 읽는 동안 블록 없음, 다 읽으면 이전 보고 블록 + 고정 과제를 한 번에(처음 상태, 임시 저장 없음), [작성 취소]', () => prevAutoCheck());

  test('(A) 이전 보고 자동 가져오기: 전날 보고가 없으면 고정 과제 빈 블록만, 읽는 동안 쓴 메모는 남기고 블록은 채운다', async () => {
    const A = bootAttend(app, 'prev', 'NONE');
    try {
      openA(A); await tick();
      assert.deepStrictEqual(blk(A), [['델타', 0, '']], '보고 없는 날인데 고정 과제 빈 블록만이 아니다');
      A.close();
    } catch (e) { await tick(); A.close(); throw e; }
    const B = bootAttend();
    try {
      openA(B);
      input(B, '#atBlocks textarea[data-memo]', '* 외근');
      await tick();
      assert.strictEqual(B.ev('ATE.memo'), '* 외근', '기다리는 동안 쓴 메모를 지웠다');
      assert.deepStrictEqual(names(B), ['베타', '감마', '델타'], '기다리는 동안 메모를 썼다고 블록을 채우지 않았다');
      assert.strictEqual(B.ev('atDirty()'), true, '메모를 썼는데 고친 것이 없다');
      assert.deepStrictEqual(B.evJSON('ATE.base.blocks.map(function(b){ return b.name; })'), ['베타', '감마', '델타'], '처음 상태([작성 취소] 기준)를 바꾸지 않았다');
      assert.deepStrictEqual(B.errors, []);
    } finally { await tick(); B.close(); }
  });

  test('(A) 보고한 날과 임시 저장 있는 날은 설정과 상관없이 그대로 연다(이전 보고, 안 함)', async () => {
    const saved = { status: '1', overtime: 0, content: '[알파] : 8\n- 보낸 글', sentAt: '2026-11-30T09:00:00.000Z' };
    for (const auto of ['prev', 'none']) {
      const A = bootAttend(app, auto);
      try {
        openA(A, saved); await tick();
        assert.deepStrictEqual(blk(A), [['알파', 8, '- 보낸 글']], auto + ': 보고한 날을 보낸 글로 열지 않았다');
        assert.strictEqual(A.ev('ATE.initWait'), null);
        assert.strictEqual(A.ev('atDirty()'), false);
      } finally { await tick(); A.close(); }
      const D = bootAttend(app, auto);
      try {
        D.ev(`localStorage.setItem('tc_attDraft:7:${T}', JSON.stringify({ v: 2, memo: '임시 메모', blocks: [{ name: '알파', catId: 'c-a', hours: 2, text: '- 임시 글' }], status: '1', overtime: 0, savedAt: '2026-11-30T08:00:00.000Z' }))`);
        openA(D); await tick();
        assert.deepStrictEqual([D.ev('ATE.memo'), blk(D)], ['임시 메모', [['알파', 2, '- 임시 글']]], auto + ': 임시 저장 있는 날을 임시 저장으로 열지 않았다');
        assert.ok(D.ev(`localStorage.getItem('tc_attDraft:7:${T}')`), auto + ': 임시 저장을 지웠다');
        //  처음 상태는 설정을 따른다([작성 취소])
        D.$('#atCancel').click(); await tick();
        assert.deepStrictEqual(names(D), auto === 'prev' ? ['베타', '감마', '델타'] : ['델타'], auto + ': [작성 취소] 처음 상태가 설정을 따르지 않았다');
        assert.deepStrictEqual(D.errors, []);
      } finally { await tick(); D.close(); }
    }
  });

  test('(A) 근태 창: 설정 창은 body 바로 아래에 있고 일간 톱니로 열린다, 창을 숨기면 설정 창도 닫힌다', async () => {
    const A = bootAttend(app, null);
    try {
      openA(A);
      assert.strictEqual(A.$('#atsModal').parentElement, A.doc.body);
      A.$('#atGear').click(); await tick();
      assert.ok(shown(A, '#atsModal') && A.$('#atsTabs .ats-t.on').dataset.atstab === 'daily', '근태 창에서 일간 톱니가 설정 창을 열지 않는다');
      A.$('#atsPane [data-atsval="prev"]').click();
      assert.deepStrictEqual(stored(A, '7'), { v: 1, values: { 'daily.auto': 'prev' } }, '근태 창 계정(7)에 저장하지 않았다');
      A.ev('__attendWinHidden()'); await tick(200);
      assert.ok(!shown(A, '#atsModal'), '근태 창을 숨겼는데 설정 창이 남았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { await tick(); A.close(); }
  });

  // ── (M) 변이 ─────────────────────────────────────────────────────────
  const fails = async (fn, re) => { let err = null; try { await fn(); } catch (e) { err = e; } assert.ok(err, '변이가 잡히지 않았다'); if (re) assert.ok(re.test(String(err.message)), '다른 까닭으로 실패했다: ' + err.message); };
  test('(M) 변이 A1: 가져오기 처음 값이 설정을 무시하면(늘 개인 일정) 이전 보고 검사가 잡는다', async () => {
    await fails(() => prevAutoCheck(mutate(app, "  const prev = atsGet('daily.auto') === 'prev';", '  const prev = false;')), /이전 보고/);
  });
  test('(M) 변이 A2: 처음 블록이 안 함을 무시하면 브라우저 자동 가져오기 검사가 잡는다', async () => {
    await fails(() => autoBrowserCheck(mutate(app, "const out = auto === 'none' ? [] : atLoadBlocks(), pins", 'const out = atLoadBlocks(), pins')), /안 함/);
  });
  test('(M) 변이 A3: 읽는 동안 기다리지 않으면(고정 과제 먼저) 한 번에 채우기 검사가 잡는다', async () => {
    await fails(() => prevAutoCheck(mutate(app, "  if(auto === 'prev' && atInitPending()) return [];\n", '')), /출렁임|한 번에/);
  });
  test('(M) 변이 A4: 다 읽은 뒤 채우기를 빼면 이전 보고 검사가 잡는다', async () => {
    await fails(() => prevAutoCheck(mutate(app, '  if(ATE.p && ATE.initWait && ATE.initWait.src === date) atInitFill();', '')), /채우지 않았다/);
  });
  test('(M) 변이 A5: 옛 입력 방식 옮겨 담기를 빼면 저장 검사가 잡는다', async () => {
    await fails(() => storeCheck(mutate(app, "    if(atsValid(atsDef('weekly.form'), old)){", '    if(false){')), /옮겨 담지/);
  });
  test('(M) 변이 A6: 선택지에 없는 값을 거르지 않으면 저장 검사가 잡는다', async () => {
    await fails(() => storeCheck(mutate(app, '  for(const d of ATS_DEFS) if(atsValid(d, vals[d.key])) out[d.key] = vals[d.key];', '  for(const d of ATS_DEFS) if(vals[d.key] != null) out[d.key] = vals[d.key];')), /기본값/);
  });
  test('(M) 변이 A7: 고른 값을 저장하지 않으면 창 검사가 잡는다', async () => {
    await fails(() => windowCheck(mutate(app, '  if(!atsSet(key, val)) return;\n  if(key', '  if(!atsValid(atsDef(key), val)) return;\n  if(key')), /저장/);
  });
}
