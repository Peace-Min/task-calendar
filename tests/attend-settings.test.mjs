// 근태 보고 설정 창(docs/ATTEND-SETTINGS.md, 2026-11-30) 시험.
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 톱니 단추가 일간, 주간 머리의 같은 자리(작성 보조 도구 줄 바로 뒤, 같은 모양), 창 마크업(앱 모달, 제목 근태 보고 설정),
//       항목 목록 한 곳(ATS_DEFS 두 줄, 분류 ATS_TABS), 저장 키 tc_attSet:, 근태 창 허용 목록에 #atsModal, 문구 규칙(엠 대시, en 대시, 낫표,
//       띄어 쓴 가운데 점 없음), 창 CSS 는 토큰만(hex 없음), 열람 창(PEER)은 읽지도 쓰지도 않음.
//   (B) jsdom 브라우저(메인 창): 일간 톱니가 일간 분류로 열기(분류 둘, 공통 없음, 분류에 초점, 연 자리 톱니), 주간 톱니는 주간 분류,
//       분류 위아래 키, 항목 줄(이름, 세로 라디오, 지금 값 표시), 고르면 바로 저장(확인 창, 알림 없음), 라디오 방향키, Esc 로 닫기,
//       항목 목록에 한 줄 더하면 창에 나온다(공통 분류도), 저장 읽기(맞지 않는 값은 기본값, 다른 값 보존, 깨진 저장), 옛 tc_awForm 옮겨 담기,
//       일간 자동 가져오기 셋(개인 일정, 이전 보고, 미사용)의 처음 블록과 가져오기 패널 처음 값, [작성 취소]도 설정을 따른다.
//   (A) jsdom 근태 창(?win=attend): 이전 보고 자동 가져오기(전날 reportDailyList, 읽는 동안 블록 없음, 한 번에 채움, 보고 없는 날은 고정 과제만,
//       기다리는 동안 쓴 메모는 남김, [작성 취소]), 보고한 날과 임시 저장 있는 날은 그대로, 창은 body 바로 아래.
//   (M) 변이: 설정을 무시한 가져오기 처음 값, 미사용 무시, 기다림 없이 고정 과제 먼저, 채우기 빼기, 옮겨 담기 빼기, 맞지 않는 값 거르기 빼기,
//       허용 목록 빼기를 같은 검사가 잡는다.
//   2차(7절, 2026-12-01):
//   (S) 창 크기 고정(560 x 400, 오른쪽 칸만 스크롤), 선택지 굵기 없음, 줄 사이 가는 선, 고정 과제 팝업은 보기 팝업 부품(fbFill)을 쓰되 상태(FB)와 섞지 않음,
//       공용 데이터 한 곳(tc_attPin 은 atPinLoad, atPinSave 와 storage 받기만, 다시 칠하기 atPinChanged 하나), 계정 atPrefWho 에 'me' 없음.
//   (B) 공용 데이터(메인 창): 설정 팝업으로 바꾸면 일간과 주간 핀 단추와 과제 추가 목록이 바로 같음, 블록 머리 핀으로 바꾸면 선택 n개와 팝업 체크가 같음,
//       열린 보고의 블록은 팝업으로 바뀌지 않음, storage 이벤트로 받은 tc_attPin, tc_attSet 도 같은 다시 칠하기.
//   (A) 근태 창: 주간 자동 가져오기 셋(일간 보고, 이전 보고, 미사용)을 자유 입력과 과제별 각각(이전 보고는 읽는 동안 잠그고 한 번에, 지난주 보고 없으면
//       미사용과 같음, 보낸 주와 임시 저장 있는 주는 그대로), 고정 과제 팝업(머리, 검색, 전체 선택과 해제, 묶음 머리, 휴가와 개수 열 없음, 고르면 저장,
//       Esc 와 바깥과 × 는 팝업만), 계정 키(id 를 모르면 쓰지 않음, tc_attSet:me 없음, 아는 쪽 id 를 씀).
//   (M) 변이: 주간 설정 무시, 이전 보고 잠금 빼기, 주간 핀 다시 칠하기 빼기, 팝업이 블록을 더함, storage 받기 빼기, 계정 me, 선택 n개 안 고침, 팝업 Esc,
//       선택지 굵게, 정적 계정 me 를 같은 검사가 잡는다.
// 날짜는 harness 의 pinToday(PIN_MONTH_END) 로 고정한다. 과제 이름은 가짜다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, pinToday, PIN_MONTH_END } from './harness.mjs';

const app = loadPageSource('main');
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
    "{ key: 'daily.auto', tab: 'daily', label: '자동 가져오기', options: [['cal', '개인 일정'], ['prev', '이전 보고'], ['none', '미사용']], def: 'cal', store: 'local' },",
    "{ key: 'weekly.form', tab: 'weekly', label: '입력 방식', options: [['free', '자유 입력'], ['blk', '과제별']], def: 'free', store: 'local' },",
    "{ key: 'weekly.auto', tab: 'weekly', label: '자동 가져오기', options: [['daily', '일간 보고'], ['prev', '이전 보고'], ['none', '미사용']], def: 'daily', store: 'local' },",
    "{ key: 'common.pin', tab: 'common', label: '고정 과제', kind: 'pin', store: 'local' },",
  ], '항목 목록(이름, 선택지, 기본값, store)이 문서 2절, 7.2절과 다르다');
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
    between(app, 'function atInitWaitArm(){', '//  상태 하나(처음 상태나 임시 저장)를 화면 모델에 깐다'),
    between(app, '//  처음 여는 주의 자동 가져오기(docs/ATTEND-SETTINGS.md 7.2', '//  처음 여는 주의 이번 주 일간 보고(자유 입력)')];
  const css = app.split('\n').filter((l) => /^\.(btn\.sm\.wa-b\.ats-b|modal\.ats-m|modal-body\.ats-body|ats-|fb-pop\.ats-pop)/.test(l));
  assert.ok(css.length >= 10, '설정 창 CSS 를 찾지 못했다');
  for (const p of parts.concat(css.join('\n'))) {
    assert.ok(!/[—–「」]/.test(p), '금지 기호가 있다');
    assert.ok(!/(^|\s)·|·(\s|$)/m.test(p), '띄어 쓴 가운데 점이 있다');
  }
  assert.ok(!/#[0-9a-fA-F]{3,6}\b|rgba?\(/.test(css.join('\n')), '설정 창 CSS 에 원색이 있다');
});
//  2차 7.1: 창 크기 고정, 오른쪽 칸만 스크롤, 선택지 굵기 없음, 줄 사이 가는 선
function cssCheck(src) {
  assert.ok(src.includes('.modal.ats-m{width:min(560px,100%);height:400px}'), '설정 창 크기가 560 x 400 고정이 아니다');
  const body = /\.modal-body\.ats-body\{([^}]*)\}/.exec(src), pane = /\n\.ats-pane\{([^}]*)\}/.exec(src);
  assert.ok(body && /min-height:0/.test(body[1]) && /overflow:hidden/.test(body[1]) && !/min-height:200px/.test(body[1]), '창 본문이 고정 크기 안에 갇히지 않는다');
  assert.ok(pane && /overflow-y:auto/.test(pane[1]) && /scrollbar-gutter:stable/.test(pane[1]), '넘칠 때 오른쪽 칸만 스크롤(자리 고정)하지 않는다');
  assert.ok(!/\.ats-o[^{]*\{[^}]*font-weight/.test(src), '고른 선택지를 굵게 한다');
  assert.ok(src.includes('.ats-row + .ats-row{border-top:1px solid var(--line)}'), '항목 줄 사이에 가는 선이 없다');
}
test('(S) 7.1 창 크기 고정(560 x 400), 오른쪽 칸만 스크롤, 선택지 굵기 없음, 줄 사이 가는 선', () => cssCheck(app));
test('(S) 7.2 고정 과제 팝업은 보기 팝업 모양과 공용 목록(popHeadHtml, fbListMarkup, fbFill)을 쓰고 캘린더 보기 상태(FB, filterCats)와 섞지 않는다', () => {
  const code = between(app, '/* ── 고정 과제 팝업(7.2)', '/* ── 고정 과제(FEEDBACK-1118');
  assert.ok(code.includes("pop.className = 'fb-pop ats-pop'; pop.id = 'atsPinPop';") && code.includes("popHeadHtml('고정 과제', '', 'vp-head') + fbListMarkup('atsPinList', '과제 검색', '고정 과제', false)"), '팝업이 보기 팝업 모양(머리, 과제 검색, 전체 선택과 해제, 목록)이 아니다');
  const live = code.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');   // 주석 줄은 빼고 본다
  assert.ok(code.includes('fbFill(ATP, true)') && !/\bFB\b|filterCats|viewPersist|filterApply/.test(live), '팝업이 캘린더 보기 상태(FB)를 쓴다');
  assert.ok(code.includes('catGroupWithHeads(hit, x => x.g)') && code.includes('.filter(atPinnable)') && code.includes('n: null'), '묶음 머리, 휴가 빼기, 개수 열 없음이 아니다');
  assert.ok(/<span class="pv">' \+ atsPinText\(\) \+ '<\/span>' \+ FB_CARET/.test(app) && app.includes("function atsPinText(){ return '선택 ' + atPinLoad().size + '개'; }"), '고정 과제 단추가 보기 단추 모양(선택 n개 ▾)이 아니다');
});
//  7.3 공용 데이터: 저장 하나(두 함수), 다시 칠하기 한 곳, storage, 계정 함수 하나
function sharedStaticCheck(src) {
  const uses = src.split('AT_PIN_PREFIX').length - 1;
  assert.strictEqual(uses, 4, '고정 과제 키(AT_PIN_PREFIX)를 선언, atPinLoad, atPinSave, storage 받기 말고도 쓴다: ' + uses);
  assert.ok(!/localStorage\.\w+\(\s*'tc_attPin:/.test(src), "저장소에 'tc_attPin:' 를 직접 쓴다");
  assert.ok(src.includes('function awPinLoad(){ return atPinLoad(); }') && src.includes('function awPinSave(set){ atPinSave(set); }'), '주간이 고정 과제를 다른 길로 읽거나 쓴다');
  assert.ok(!/function atPinPaint\(/.test(src), '옛 일간 전용 다시 칠하기(atPinPaint)가 남아 있다');
  const ch = between(src, 'function atPinChanged(){', '\n}');
  assert.ok(ch.includes("'#atBlocks button.at-pin[data-pin], #atAddList button.at-pin[data-pin], #awPaEd button.at-pin[data-pin], #awAddList button.at-pin[data-pin]'") && ch.includes('atsPaint();') && ch.includes('atpPaint();'), '다시 칠하기 한 곳이 일간, 주간 핀과 설정 창, 팝업을 모두 칠하지 않는다');
  assert.ok(/function atPinToggle\([\s\S]*?\n  atPinChanged\(\);\n\}/.test(src) && /function awPinToggle\([\s\S]*?\n  atPinChanged\(\);[^\n]*\n\}/.test(src) && src.includes('apply(){ atPinChanged(); },'), '바꾸는 곳이 모두 atPinChanged 를 부르지 않는다');
  const who = between(src, 'function atPrefWho(){', '\n}');
  assert.ok(!/'me'/.test(who) && who.includes("return '';"), "계정 함수가 'me' 같은 임시 키를 쓴다");
  assert.ok(src.includes('function atsWho(){ return atPrefWho(); }') && /const w = who \|\| atPrefWho\(\); if\(!w\) return new Set\(\);/.test(src) && /const w = who \|\| atPrefWho\(\); if\(!w\) return;/.test(src), '설정과 고정 과제가 같은 계정 함수를 쓰지 않거나 모를 때 쓴다');
}
test('(S) 7.3 공용 데이터: 고정 과제 저장은 atPinLoad, atPinSave 하나, 다시 칠하기는 atPinChanged 하나, 계정은 atPrefWho 하나(me 없음)', () => sharedStaticCheck(app));
test('(M) 변이 S2: 선택지를 다시 굵게 하면 CSS 검사가 잡는다', () => {
  assert.throws(() => cssCheck(mutate(app, '.ats-o:hover{background:var(--hover-bg)}', '.ats-o:hover{background:var(--hover-bg)}\n.ats-o[aria-checked="true"]{font-weight:600}')), /굵게/);
});
test('(M) 변이 S3: 근태 창 계정에 me 를 되살리면 공용 데이터 정적 검사가 잡는다', () => {
  assert.throws(() => sharedStaticCheck(mutate(app, "    if(me && me.loginId) return String(me.loginId);\n  }\n  return '';", "    if(me && me.loginId) return String(me.loginId);\n  }\n  return 'me';")), /임시 키/);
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
        assert.deepStrictEqual(tabs(), [['일간', 'true', 0], ['주간', 'false', -1], ['공통', 'false', -1]], '분류가 일간, 주간, 공통(일간 고름)이 아니다(7.2 고정 과제로 공통이 나온다)');
        assert.strictEqual(X.doc.activeElement, X.$('#atsT-daily'), '열면 고른 분류에 초점이 가지 않는다');
        assert.strictEqual(X.ev("_modalStack[_modalStack.length - 1].opener === document.getElementById('atGear')"), true, '닫으면 돌아갈 자리가 일간 톱니가 아니다');
        const rows = () => X.evJSON("[].map.call(document.querySelectorAll('#atsPane .ats-row'), function(r){ return [r.querySelector('.ats-k').textContent, r.querySelector('[role=radiogroup]').getAttribute('aria-labelledby') === r.querySelector('.ats-k').id, [].map.call(r.querySelectorAll('[role=radio]'), function(b){ return b.textContent + ':' + b.getAttribute('aria-checked') + ':' + b.tabIndex + ':' + !!b.querySelector('.ats-dot'); })]; })");
        assert.deepStrictEqual(rows(), [['자동 가져오기', true, ['개인 일정:true:0:true', '이전 보고:false:-1:true', '미사용:false:-1:true']]], '일간 항목 줄(이름, 세로 라디오, 지금 값)이 다르다');
        assert.strictEqual(X.$('#atsPane').textContent, '자동 가져오기개인 일정이전 보고미사용', '항목 칸에 설명이나 안내 글이 있다');
        //  분류: ↓ 로 주간, ↑ 로 일간
        key(X, X.$('#atsT-daily'), 'ArrowDown');
        assert.strictEqual(X.doc.activeElement, X.$('#atsT-weekly'), '↓ 로 주간 분류에 가지 않는다');
        assert.deepStrictEqual(rows(), [['입력 방식', true, ['자유 입력:true:0:true', '과제별:false:-1:true']],
          ['자동 가져오기', true, ['일간 보고:true:0:true', '이전 보고:false:-1:true', '미사용:false:-1:true']]], '주간 항목 줄(입력 방식, 자동 가져오기)이 다르다');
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

  test('(B) 항목 목록에 한 줄 더하면 창에 나온다(같은 분류는 줄이 늘고, 항목 없는 분류는 없다가 그때 나타난다). 쓰는 곳은 atsGet 으로 읽는다', async () => {
    //  공통 분류의 고정 과제 줄을 빼면 공통 분류가 창에 나오지 않는다(항목 없는 분류)
    const noPin = mutate(app, "\n  { key: 'common.pin', tab: 'common', label: '고정 과제', kind: 'pin', store: 'local' },", '');
    const Z = bootBrowser(noPin);
    try {
      openB(Z);
      Z.$('#atGear').click(); await tick();
      assert.deepStrictEqual(Z.evJSON("[].map.call(document.querySelectorAll('#atsTabs [data-atstab]'), function(b){ return b.textContent; })"), ['일간', '주간'], '항목 없는 공통 분류가 나온다');
    } finally { Z.close(); }
    const extra = "\n  { key: 'daily.zz', tab: 'daily', label: '시험 항목', options: [['a', '가'], ['b', '나']], def: 'b', store: 'local' },"
      + "\n  { key: 'common.zz', tab: 'common', label: '공통 시험', options: [['x', '하나'], ['y', '둘']], def: 'x', store: 'local' },";
    const src = mutate(noPin, "def: 'daily', store: 'local' },", "def: 'daily', store: 'local' }," + extra);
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
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'free', 'weekly.auto': 'daily' }, '저장이 없을 때 기본값이 아니다');
      assert.strictEqual(X.ev("atsGet('common.pin')"), undefined, '고정 과제가 설정 값(tc_attSet)으로 읽힌다');
      assert.strictEqual(X.ev("atsSet('common.pin', 'c-a')"), false, '고정 과제를 설정 값(tc_attSet)에 썼다');
      X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'daily.auto': 'zzz', 'weekly.form': 'blk', 'old.key': 'keep' } }))`);
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'blk', 'weekly.auto': 'daily' }, '선택지에 없는 값을 기본값으로 읽지 않았다');
      assert.strictEqual(X.ev("atsSet('daily.auto', 'zzz')"), false, '선택지에 없는 값을 썼다');
      assert.strictEqual(X.ev("atsSet('no.key', 'a')"), false, '목록에 없는 키를 썼다');
      assert.strictEqual(X.ev("atsGet('no.key')"), undefined);
      assert.strictEqual(X.ev("atsSet('daily.auto', 'none')"), true);
      assert.deepStrictEqual(stored(X, 'me'), { v: 1, values: { 'daily.auto': 'none', 'weekly.form': 'blk', 'old.key': 'keep' } }, '저장에 있던 다른 값을 지웠다');
      X.ev("localStorage.setItem('tc_attSet:me', '{깨짐')");
      assert.deepStrictEqual(X.evJSON('atsAll()'), { 'daily.auto': 'cal', 'weekly.form': 'free', 'weekly.auto': 'daily' }, '깨진 저장을 기본값으로 읽지 않았다');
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
      //  주간 편집은 옮겨 담은 값으로 연다(계정 = atPrefWho, 메인 창은 rptDraftWho)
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
      //  미사용: 고정 과제 빈 블록만, 패널은 지금처럼 개인 일정
      setAuto(X, 'me', 'none');
      openB(X);
      assert.deepStrictEqual(blk(X), [['델타', 0, '']], '미사용인데 고정 과제 빈 블록만이 아니다');
      assert.deepStrictEqual([X.ev('ATE.src'), X.ev('ATE.srcDate')], ['cal', T], '미사용인데 패널 출처가 개인 일정이 아니다');
      assert.strictEqual(X.ev('atDirty()'), false, '처음 상태가 화면과 다르다');
      //  패널은 설정과 상관없이 직접 쓴다
      X.$('#atLoad').click();
      assert.deepStrictEqual(names(X), ['알파', '베타', '감마', '델타'], '미사용이어도 가져오기 패널로 직접 불러오지 못한다');
      //  [작성 취소]도 설정을 따른다(지금 값으로 다시 계산)
      X.$('#atCancel').click();
      assert.deepStrictEqual(blk(X), [['델타', 0, '']], '[작성 취소]가 미사용 처음 상태로 돌리지 않았다');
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
  test('(B) 일간 자동 가져오기(브라우저): 개인 일정, 미사용(고정 과제만, 패널은 개인 일정, 직접 불러오기는 그대로), [작성 취소]는 지금 설정, 이전 보고는 패널 출처와 전날', () => autoBrowserCheck());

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

  test('(A) 보고한 날과 임시 저장 있는 날은 설정과 상관없이 그대로 연다(이전 보고, 미사용)', async () => {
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

  // ── (B) 2차: 공용 데이터(메인 창, 계정 me) ─────────────────────────────
  const pinIds = (X, who) => { const s = X.ev(`localStorage.getItem('tc_attPin:${who}')`); return s == null ? null : JSON.parse(s).ids; };
  const pinOn = (X, sel) => { const b = X.$(sel); assert.ok(b, '핀 단추가 없다: ' + sel); return b.getAttribute('aria-pressed') === 'true' && b.classList.contains('on'); };
  const popOn = (X, id) => X.$(`#atsPinPop .fb-opt[data-id="${id}"]`).getAttribute('aria-selected') === 'true';
  const pinText = (X) => X.$('#atsPinBtn .pv').textContent;
  const pdown = (X, el) => el.dispatchEvent(new X.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  const storageEv = (X, k, v) => {
    if (v == null) X.ev(`localStorage.removeItem('${k}')`); else X.ev(`localStorage.setItem('${k}', ${JSON.stringify(v)})`);
    X.w.dispatchEvent(new X.w.StorageEvent('storage', { key: k, newValue: v == null ? null : v }));
  };
  function sharedCheck(src = app) {
    return (async () => {
      const X = bootBrowser(src);
      try {
        pin(X, 'me');   // 델타 고정
        openB(X);
        X.$('#atBlocks .at-blk[data-bi="1"] .at-bx').click();   // 베타 블록을 뺀다(블록 없는 과제를 팝업으로 켜도 블록이 생기지 않는지 본다)
        const before = blk(X);
        assert.deepStrictEqual(before.map((b) => b[0]), ['알파', '감마', '델타'], '처음 블록이 다르다(판정 불가)');
        X.$('#atAdd').click();
        assert.ok(X.$('#atAddList button.at-pin[data-pin="c-c"]'), '과제 추가 목록이 열리지 않았다(판정 불가)');
        X.$('#atGear').click(); await tick();
        X.$('#atsT-common').click();
        assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atsPane .ats-k'), function(k){ return k.textContent; })"), ['고정 과제'], '공통 분류에 고정 과제 줄이 없다');
        assert.strictEqual(pinText(X), '선택 1개', '단추 글자가 지금 고정 과제 수가 아니다');
        assert.strictEqual(X.$('#atsPinBtn').getAttribute('aria-expanded'), 'false');
        X.$('#atsPinBtn').click();
        assert.ok(X.$('#atsPinPop') && X.$('#atsPinPop').parentElement === X.$('#atsModal'), '팝업이 설정 창 안에 열리지 않았다');
        assert.strictEqual(X.$('#atsPinBtn').getAttribute('aria-expanded'), 'true');
        //  설정 팝업에서 베타(블록 없음)를 켠다: 저장, 과제 추가 목록 핀, 선택 n개가 바로 같다. 블록은 더하지 않는다
        X.$('#atsPinPop .fb-opt[data-id="c-b"]').click();
        assert.deepStrictEqual(blk(X), before, '설정 팝업이 열린 보고에 블록을 더했다');
        assert.deepStrictEqual(pinIds(X, 'me'), ['c-d', 'c-b'], '팝업에서 고른 것을 고정 과제 저장에 쓰지 않았다');
        assert.ok(pinOn(X, '#atAddList button.at-pin[data-pin="c-b"]'), '팝업에서 켠 과제의 과제 추가 목록 핀이 바로 켜지지 않았다');
        assert.strictEqual(pinText(X), '선택 2개', '선택 n개를 다시 칠하지 않았다');
        //  감마(블록 있음): 일간 블록 머리 핀과 과제 추가 목록 핀이 바로 같다
        X.$('#atsPinPop .fb-opt[data-id="c-c"]').click();
        assert.deepStrictEqual(pinIds(X, 'me'), ['c-d', 'c-b', 'c-c']);
        assert.ok(pinOn(X, '#atBlocks button.at-pin[data-pin="c-c"]') && pinOn(X, '#atAddList button.at-pin[data-pin="c-c"]'), '팝업에서 켠 과제의 일간 핀 단추가 바로 켜지지 않았다');
        assert.strictEqual(X.$('#atBlocks button.at-pin[data-pin="c-c"]').title, '고정 풀기');
        assert.strictEqual(pinText(X), '선택 3개', '선택 n개를 다시 칠하지 않았다');
        assert.ok(X.$('#atsPinPop'), '고르면 팝업이 닫혔다');
        assert.deepStrictEqual(blk(X), before, '설정 팝업이 열린 보고의 블록을 바꿨다');
        //  블록 머리 핀으로 알파를 켜면: 선택 n개와 팝업 체크가 같다
        X.$('#atBlocks button.at-pin[data-pin="c-a"]').click();
        assert.ok(popOn(X, 'c-a') && pinText(X) === '선택 4개', '블록 머리 핀으로 바꾼 것이 팝업 체크나 선택 n개에 바로 나오지 않는다');
        X.$('#atAddList button.at-pin[data-pin="c-d"]').click();
        assert.ok(!popOn(X, 'c-d') && pinText(X) === '선택 3개', '과제 추가 목록 핀으로 푼 것이 팝업이나 선택 n개에 나오지 않는다');
        X.$('#atsPinPop .fb-opt[data-id="c-b"]').click();
        //  팝업에서 감마를 다시 끈다: 블록(감마)은 그대로
        X.$('#atsPinPop .fb-opt[data-id="c-c"]').click();
        assert.ok(!pinOn(X, '#atBlocks button.at-pin[data-pin="c-c"]') && !pinOn(X, '#atAddList button.at-pin[data-pin="c-c"]'), '팝업에서 끈 과제의 핀이 켜져 있다');
        assert.deepStrictEqual(blk(X), before, '설정 팝업에서 끄자 블록을 뺐다');
        //  주간 과제별: 설정 팝업과 주간 블록 핀, 주간 과제 추가 목록 핀이 같은 저장
        X.ev("closeModal('#atsModal')"); await tick(200);
        X.ev(`atCloseEditor(); localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend'); awOpen(${JSON.stringify(T)})`);
        X.$('#awGear').click(); X.$('#atsPane [data-atskey="weekly.form"][data-atsval="blk"]').click(); X.ev("closeModal('#atsModal')"); await tick(200);
        X.$('#awPa [data-awadd="blk"]').click();
        X.$('#awAddList [data-awaddname="알파"]').click();
        const wb = X.evJSON('AWE.blk.tasks.map(function(t){ return t.name; })');
        assert.deepStrictEqual(wb, ['알파'], '주간 과제를 넣지 못했다(판정 불가)');
        assert.ok(pinOn(X, '#awPaEd button.at-pin[data-pin="c-a"]') && pinOn(X, '#awAddList button.at-pin[data-pin="c-a"]'), '일간에서 켠 고정 과제가 주간 핀에 나오지 않는다');
        X.$('#awGear').click(); await tick();
        X.$('#atsT-common').click();
        assert.strictEqual(pinText(X), '선택 1개');
        X.$('#atsPinBtn').click();
        X.$('#atsPinPop .fb-opt[data-id="c-a"]').click();
        X.$('#atsPinPop .fb-opt[data-id="c-b"]').click();
        assert.deepStrictEqual(pinIds(X, 'me'), ['c-b']);
        assert.ok(!pinOn(X, '#awPaEd button.at-pin[data-pin="c-a"]') && !pinOn(X, '#awAddList button.at-pin[data-pin="c-a"]') && pinOn(X, '#awAddList button.at-pin[data-pin="c-b"]'), '팝업에서 바꾼 것이 주간 블록 핀과 과제 추가 목록 핀에 바로 나오지 않는다');
        assert.deepStrictEqual(X.evJSON('AWE.blk.tasks.map(function(t){ return t.name; })'), wb, '설정 팝업이 주간 과제를 더하거나 뺐다(블록)');
        X.$('#awPaEd button.at-pin[data-pin="c-a"]').click();
        assert.ok(popOn(X, 'c-a') && pinText(X) === '선택 2개', '주간 블록 핀으로 바꾼 것이 팝업 체크나 선택 n개에 나오지 않는다');
        //  다른 창이 바꿨다(storage): 같은 다시 칠하기
        storageEv(X, 'tc_attPin:me', JSON.stringify({ v: 1, ids: ['c-c'] }));
        assert.ok(popOn(X, 'c-c') && !popOn(X, 'c-a') && pinText(X) === '선택 1개', '다른 창이 바꾼 고정 과제(storage)를 팝업과 선택 n개에 칠하지 않았다');
        assert.ok(!pinOn(X, '#awPaEd button.at-pin[data-pin="c-a"]') && pinOn(X, '#awAddList button.at-pin[data-pin="c-c"]'), '다른 창이 바꾼 고정 과제(storage)를 주간 핀에 칠하지 않았다');
        storageEv(X, 'tc_attPin:me', null);
        assert.strictEqual(pinText(X), '선택 0개', '다른 창이 지운 고정 과제(storage)를 칠하지 않았다');
        X.$('#atsT-weekly').click();
        assert.ok(!X.$('#atsPinPop'), '분류를 바꿨는데 팝업이 남았다');
        storageEv(X, 'tc_attSet:me', JSON.stringify({ v: 1, values: { 'weekly.form': 'blk', 'weekly.auto': 'none' } }));
        assert.strictEqual(X.$('#atsPane [data-atskey="weekly.auto"][data-atsval="none"]').getAttribute('aria-checked'), 'true', '다른 창이 바꾼 설정(storage)을 창에 칠하지 않았다');
        assert.strictEqual(X.$('#atsPane [data-atskey="weekly.auto"][data-atsval="daily"]').getAttribute('aria-checked'), 'false');
        assert.deepStrictEqual(X.errors, []);
      } finally { X.close(); }
    })();
  }
  test('(B) 7.3 공용 데이터: 설정 팝업, 일간 블록 머리와 과제 추가 목록 핀, 주간 과제별 블록과 과제 추가 목록 핀이 같은 저장과 같은 다시 칠하기, 열린 보고의 블록은 팝업으로 바뀌지 않음, storage 이벤트', () => sharedCheck());

  // ── (A) 2차: 주간 자동 가져오기, 고정 과제 팝업, 계정(근태 창) ─────────────
  const WMON = T, WLAST = '2026-11-23';
  const WPROJ = [{ key: 'c-a', name: '알파', color: '#3e5be0', g: 0 }, { key: 'c-b', name: '베타', color: '#2e9e6b', g: 1 }, { key: 'c-c', name: '감마', color: '#d97706', g: 1 },
    { key: 'c-d', name: '델타', color: '#5b6b7d', g: 1 }, { key: 'c-v', name: '휴가', color: '#5b6b7d', g: 2 }];
  const wpay = (o) => Object.assign({ v: 1, kind: 'week', mon: WMON, me: { userId: 7, loginId: 'tester', name: '시험자' }, saved: null, projects: WPROJ, refresh: false }, o || {});
  const WDAILY = [{ date: WMON, status: '1', overtime: 0, content: '[알파] : 6\n- 이번 주 일', sentAt: '' }];
  const WLASTROW = { periodStart: WLAST, periodEnd: '', subject: '', content: '[베타] : 5\n-----\n합계 : 5', endwork: '[베타]\n- 지난주 일', plan: '[감마]\n- 다음 일',
    meeting: '- 지난 회의', notendwork: '', composedAt: '2026-11-27T09:00:00.000Z' };
  const wrep = (hasLast) => `{ reportDailyList: function(p){ return { ok: true, rows: p.from === '${WMON}' ? ${JSON.stringify(WDAILY)} : [] }; },
    reportWeeklyList: function(p){ return { ok: true, rows: (${hasLast} && p.from === '${WLAST}') ? [${JSON.stringify(WLASTROW)}] : [] }; } }`;
  function bootWeek(src, auto, form, hasLast = true) {
    const A = boot(src, ATTEND_URL, true);
    clearAll(A);
    const values = { 'weekly.form': form || 'free' }; if (auto) values['weekly.auto'] = auto;
    A.ev(`localStorage.setItem('tc_attSet:7', ${JSON.stringify(JSON.stringify({ v: 1, values }))})`);
    pin(A, '7');   // 델타 고정
    stubHost(A, wrep(hasLast));
    return A;
  }
  const openW = (A, o) => A.ev('__attendWinOpen(' + JSON.stringify(wpay(o)) + ')');
  const wcalls = (A) => A.evJSON('__calls').map((c) => c[0] + ':' + (c[1].from || ''));
  const wfree = (A) => A.evJSON('({ prog: AWE.prog, plan: AWE.plan, hrs: AWE.hrs, hours: AWE.hours, meet: AWE.meet })');
  const wtasks = (A) => A.evJSON('AWE.blk ? AWE.blk.tasks.map(function(t){ return [t.name, t.prog, t.plan, t.hours]; }) : null');
  const EMPTY = { prog: '', plan: '', hrs: [], hours: {}, meet: '' };
  const PREV_FREE = { prog: '[베타]\n- 지난주 일', plan: '[감마]\n- 다음 일', hrs: ['베타'], hours: { 베타: 5 }, meet: '- 지난 회의' };
  const PREV_BLK = [['베타', '- 지난주 일', '', 5], ['감마', '', '- 다음 일', 0], ['델타', '', '', 0]];
  function weeklyAutoCheck(src = app) {
    return (async () => {
      for (const form of ['free', 'blk']) {
        //  일간 보고(기본): 지금 동작(이번 주 일간 보고와 지난주 차주계획, 과제별은 일간 진행사항과 시간 + 고정 과제)
        let A = bootWeek(src, null, form);
        try {
          openW(A); await tick(40);
          assert.deepStrictEqual(wcalls(A), ['reportDailyList:' + WMON, 'reportWeeklyList:' + WLAST], form + ': 일간 보고 자동 가져오기의 읽기가 지금과 다르다');
          assert.ok(A.ev('AWE.prog').includes('- 이번 주 일') && A.ev('AWE.plan') === '[감마]\n- 다음 일', form + ': 일간 보고 자동 가져오기(자유 입력)가 지금과 다르다');
          assert.deepStrictEqual(wtasks(A).map((t) => t[0]), ['알파', '델타'], form + ': 일간 보고 자동 가져오기(과제별)가 지금과 다르다');
          assert.strictEqual(A.ev('awDirty()'), false);
        } finally { await tick(); A.close(); }
        //  이전 보고: 지난주 주간 보고를 가져오기 패널 주간 보고 출처와 같은 규칙으로. 읽는 동안 잠그고 비운 채, 다 읽으면 한 번에
        A = bootWeek(src, 'prev', form);
        try {
          openW(A);
          assert.strictEqual(A.ev('AWE.busy'), true, form + ': 이전 보고를 읽는 동안 처리 중(잠금)이 아니다');
          assert.deepStrictEqual([wfree(A), wtasks(A) || []], [EMPTY, []], form + ': 이전 보고를 읽는 동안 무언가 먼저 채웠다(출렁임)');
          await tick(40);
          assert.strictEqual(A.ev('AWE.busy'), false);
          assert.deepStrictEqual(wcalls(A), ['reportWeeklyList:' + WLAST, 'reportDailyList:' + WMON], form + ': 이전 보고가 지난주 주간 보고를 읽지 않았다');
          assert.deepStrictEqual(wfree(A), PREV_FREE, form + ': 이전 보고(자유 입력)가 가져오기 패널 주간 보고와 같은 규칙이 아니다');
          assert.deepStrictEqual(wtasks(A), PREV_BLK, form + ': 이전 보고(과제별)가 고정 과제 위에 가져오기와 같은 규칙으로 넣지 않았다');
          assert.strictEqual(A.ev('awDirty()'), false, form + ': 이전 보고로 채운 것이 처음 상태가 아니다');
          assert.strictEqual(A.ev(`localStorage.getItem('tc_attWDraft:7:${WMON}')`), null, form + ': 채웠다고 임시 저장이 생겼다');
          if (form === 'free') assert.strictEqual(A.$('#awProg').value, PREV_FREE.prog, '자유 입력 칸에 그리지 않았다');
          else assert.deepStrictEqual(A.evJSON("[].map.call(document.querySelectorAll('#awPaRows [data-awpick] .cat-nm'), function(e){ return e.textContent; })"), ['베타', '감마', '델타'], '과제별 목록에 그리지 않았다');
          //  가져오기 패널은 읽어 둔 지난주를 다시 읽지 않는다
          A.$('#awPanel [data-awtab="imp"]').click(); await tick(20);
          assert.strictEqual(wcalls(A).filter((c) => c === 'reportWeeklyList:' + WLAST).length, 1, form + ': 가져오기 패널이 지난주를 다시 읽었다');
          assert.deepStrictEqual(A.errors, []);
        } finally { await tick(); A.close(); }
        //  미사용, 그리고 지난주 보고가 없는 이전 보고는 미사용과 같다: 자유 입력은 빈칸, 과제별은 고정 과제 빈 과제만
        for (const [auto, hasLast] of [['none', true], ['prev', false]]) {
          A = bootWeek(src, auto, form, hasLast);
          try {
            openW(A); await tick(40);
            if (auto === 'none') assert.deepStrictEqual(wcalls(A), ['reportDailyList:' + WMON], form + ': 미사용인데 보고를 가져왔다');
            assert.deepStrictEqual(wfree(A), EMPTY, form + ' ' + auto + ': 미사용(자유 입력)이 빈칸이 아니다');
            assert.deepStrictEqual(wtasks(A), [['델타', '', '', 0]], form + ' ' + auto + ': 미사용(과제별)이 고정 과제 빈 과제만이 아니다');
            assert.strictEqual(A.ev('awDirty()'), false);
            assert.deepStrictEqual(A.errors, []);
          } finally { await tick(); A.close(); }
        }
      }
      //  보낸 주와 임시 저장 있는 주는 설정과 상관없이 그대로
      const SAVED = { periodStart: WMON, periodEnd: '', subject: '', content: '[알파] : 8', endwork: '[알파]\n- 보낸 글', plan: '', meeting: '', notendwork: '', composedAt: '2026-12-01T09:00:00.000Z' };
      for (const auto of ['prev', 'none']) {
        let A = bootWeek(src, auto, 'free');
        try {
          openW(A, { saved: SAVED }); await tick(40);
          assert.strictEqual(A.ev('AWE.prog'), '[알파]\n- 보낸 글', auto + ': 보낸 주를 보낸 글로 열지 않았다');
          assert.ok(!wcalls(A).includes('reportWeeklyList:' + WLAST), auto + ': 보낸 주인데 지난주 보고를 가져왔다');
          assert.strictEqual(A.ev('awDirty()'), false);
        } finally { await tick(); A.close(); }
        A = bootWeek(src, auto, 'free');
        try {
          A.ev(`localStorage.setItem('tc_attWDraft:7:${WMON}', JSON.stringify({ v: 2, subj: '', picked: '', prog: '임시 글', plan: '', hrs: [], hours: {}, meet: '', savedAt: '2026-12-01T08:00:00.000Z' }))`);
          openW(A); await tick(40);
          assert.strictEqual(A.ev('AWE.prog'), '임시 글', auto + ': 임시 저장 있는 주를 임시 저장으로 열지 않았다');
          assert.ok(!wcalls(A).includes('reportWeeklyList:' + WLAST), auto + ': 임시 저장 있는 주인데 지난주 보고를 가져왔다');
        } finally { await tick(); A.close(); }
      }
    })();
  }
  test('(A) 7.2 주간 자동 가져오기: 일간 보고(지금 동작), 이전 보고(가져오기 규칙, 읽는 동안 잠금, 한 번에), 미사용과 지난주 없는 이전 보고(빈칸, 고정 과제만)를 자유 입력과 과제별 각각, 보낸 주와 임시 저장 있는 주는 그대로', () => weeklyAutoCheck());

  function popupCheck(src = app) {
    return (async () => {
      const A = bootWeek(src, 'none', 'blk');
      try {
        openW(A); await tick(40);
        const tasks0 = wtasks(A);
        A.$('#awGear').click(); await tick();
        assert.deepStrictEqual(A.evJSON("[].map.call(document.querySelectorAll('#atsTabs [data-atstab]'), function(b){ return b.textContent; })"), ['일간', '주간', '공통']);
        A.$('#atsT-common').click();
        assert.strictEqual(pinText(A), '선택 1개');
        A.$('#atsPinBtn').click();
        const P = A.$('#atsPinPop');
        assert.ok(P && P.classList.contains('fb-pop') && P.getAttribute('role') === 'dialog', '고정 과제 팝업이 보기 팝업 모양으로 열리지 않았다');
        assert.strictEqual(P.querySelector('.pop-head b').textContent, '고정 과제', '팝업 머리가 고정 과제가 아니다');
        assert.ok(P.querySelector('.pop-head [data-popx]'), '팝업 머리에 × 가 없다');
        assert.strictEqual(P.querySelector('.fb-q').placeholder, '과제 검색');
        assert.deepStrictEqual([...P.querySelectorAll('.fb-acts .fb-lk')].map((b) => b.textContent), ['전체 선택', '전체 해제']);
        assert.strictEqual(A.doc.activeElement, P.querySelector('.fb-q'), '열면 검색 칸에 초점이 가지 않는다');
        const list = () => A.evJSON("[].map.call(document.querySelectorAll('#atsPinList > div'), function(e){ return e.classList.contains('fb-opt') ? e.querySelector('.nm').textContent + ':' + e.getAttribute('aria-selected') : '#' + e.textContent; })");
        assert.deepStrictEqual(list(), ['#공식 과제 1', '알파:false', '#일반 과제 3', '베타:false', '감마:false', '델타:true'], '묶음 머리와 체크 목록이 다르거나 휴가가 들어 있다');
        assert.ok(!P.querySelector('.fb-opt .n, .fb-opt .n2, .fb-colh, .fb-opt.zero'), '일정과 할 일 개수 열이 있다');
        //  검색
        A.ev("(function(q){ q.value = '감'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#atsPinPop .fb-q'))");
        assert.deepStrictEqual(list(), ['#일반 과제 1', '감마:false'], '과제 검색이 목록을 거르지 않는다');
        A.ev("(function(q){ q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#atsPinPop .fb-q'))");
        //  전체 선택, 전체 해제, 하나 고르기: 바로 저장, 선택 n개
        P.querySelector('[data-act="all"]').click();
        assert.deepStrictEqual(pinIds(A, '7').slice().sort(), ['c-a', 'c-b', 'c-c', 'c-d'], '전체 선택이 휴가 말고 모두를 저장하지 않았다');
        assert.ok(pinText(A) === '선택 4개' && P.querySelector('[data-act="all"]').disabled, '전체 선택 뒤 선택 n개나 단추 상태가 다르다');
        P.querySelector('[data-act="none"]').click();
        assert.deepStrictEqual(pinIds(A, '7'), [], '전체 해제가 저장을 비우지 않았다');
        assert.ok(pinText(A) === '선택 0개' && P.querySelector('[data-act="none"]').disabled);
        A.$('#atsPinPop .fb-opt[data-id="c-b"]').click();
        assert.deepStrictEqual(pinIds(A, '7'), ['c-b'], '고른 과제를 바로 저장하지 않았다');
        assert.deepStrictEqual(wtasks(A), tasks0, '설정 팝업이 열린 주의 과제를 바꿨다');
        assert.deepStrictEqual(list(), ['#공식 과제 1', '알파:false', '#일반 과제 3', '베타:true', '감마:false', '델타:false'], '고르는 동안 체크가 다르다');
        //  Esc: 팝업만 닫고 초점은 단추로
        key(A, A.$('#atsPinPop .fb-q'), 'Escape'); await tick(200);
        assert.ok(!A.$('#atsPinPop') && shown(A, '#atsModal'), 'Esc 가 팝업만 닫지 않았다');
        assert.strictEqual(A.doc.activeElement, A.$('#atsPinBtn'), 'Esc 로 닫으면 초점이 단추로 가지 않는다');
        assert.strictEqual(A.$('#atsPinBtn').getAttribute('aria-expanded'), 'false');
        //  바깥 누르기(창 배경): 팝업만 닫는다
        A.$('#atsPinBtn').click();
        pdown(A, A.$('#atsModal')); A.$('#atsModal').click(); await tick(200);
        assert.ok(!A.$('#atsPinPop') && shown(A, '#atsModal'), '바깥 누르기가 팝업만 닫지 않았다(설정 창도 닫혔다)');
        //  창 안 다른 곳 누르기도 팝업만
        A.$('#atsPinBtn').click();
        pdown(A, A.$('#atsTabs')); await tick();
        assert.ok(!A.$('#atsPinPop') && shown(A, '#atsModal'), '창 안 다른 곳을 눌렀는데 팝업이 남았다');
        //  × 는 팝업만 닫는다
        A.$('#atsPinBtn').click();
        A.$('#atsPinPop [data-popx]').click(); await tick(200);
        assert.ok(!A.$('#atsPinPop') && shown(A, '#atsModal') && A.doc.activeElement === A.$('#atsPinBtn'), '× 가 팝업만 닫고 단추로 돌아가지 않는다');
        //  근태 창을 숨기면 팝업도 닫힌다
        A.$('#atsPinBtn').click();
        A.ev('__attendWinHidden()'); await tick(200);
        assert.ok(!A.$('#atsPinPop') && !shown(A, '#atsModal'), '근태 창을 숨겼는데 팝업이 남았다');
        assert.deepStrictEqual(A.errors, []);
      } finally { await tick(); A.close(); }
    })();
  }
  test('(A) 7.2 고정 과제 팝업: 보기 팝업 모양(머리와 ×, 과제 검색, 전체 선택과 해제, 묶음 머리, 휴가와 개수 열 없음), 검색, 고르면 바로 저장(블록 그대로), Esc, 바깥, × 는 팝업만', () => popupCheck());

  function whoCheck(src = app) {
    return (async () => {
      const A = boot(src, ATTEND_URL, true);
      try {
        clearAll(A);
        stubHost(A, wrep(true));
        A.ev("localStorage.removeItem('tc_attSet:me'); localStorage.removeItem('tc_attPin:me')");
        openW(A, { me: null }); await tick(40);
        assert.strictEqual(A.ev('atPrefWho()'), '', '근태 창에서 id 를 모르는데 계정이 정해졌다');
        A.$('#awGear').click(); await tick();
        A.$('#atsPane [data-atskey="weekly.auto"][data-atsval="none"]').click();
        assert.strictEqual(A.ev("atsGet('weekly.auto')"), 'daily', '계정을 모르는데 설정을 썼다(읽기는 기본값)');
        A.$('#atsT-common').click();
        assert.strictEqual(pinText(A), '선택 0개');
        A.$('#atsPinBtn').click();
        A.$('#atsPinPop .fb-opt[data-id="c-a"]').click();
        const keys = () => A.evJSON("(function(){ var o = []; for(var i=0;i<localStorage.length;i++){ var k = localStorage.key(i); if(/^tc_att(Set|Pin):/.test(k)) o.push(k); } return o.sort(); })()");
        assert.deepStrictEqual(keys(), [], '계정을 모르는데 설정이나 고정 과제를 저장했다(tc_attSet:me 같은 임시 키)');
        A.ev("closeModal('#atsModal')"); await tick(200);
        //  일간(me 7)이 보이면 일간의 id
        A.ev('__attendWinOpen(' + JSON.stringify(payloadFrom()) + ')'); await tick(40);
        assert.strictEqual(A.ev('awShown()'), false, '일간 화면이 아니다(판정 불가)');
        assert.strictEqual(A.ev('atPrefWho()'), '7', '일간의 계정을 쓰지 않는다');
        assert.ok(A.ev("atsSet('weekly.auto', 'prev')"), '아는 계정(id)이 있는데 쓰지 않았다');
        assert.deepStrictEqual(keys(), ['tc_attSet:7'], '아는 계정(id 7)이 아닌 키에 썼다');
        //  주간(me 8)을 연 뒤 일간을 id 없이 열면 주간의 id 를 쓴다.
        //    근태 창 탭(docs/ATTEND-TABS.md R1, R7) 뒤로는 주간 payload 가 일간 상태를 비우지 않는다. 같은 날짜면 살아 있는 일간(me 7)이 그대로라
        //    id 를 모르는 일간은 다른 날짜(전날)로 연다.
        openW(A, { me: { userId: 8, loginId: 'other', name: '시험자' } }); await tick(40);
        assert.strictEqual(A.ev('atPrefWho()'), '8', '주간의 계정을 쓰지 않는다');
        A.ev('__attendWinOpen(' + JSON.stringify(Object.assign(payloadFrom(), { me: null, date: A.ev(`addDays(${JSON.stringify(T)}, -1)`) })) + ')'); await tick(40);
        assert.strictEqual(A.ev('awShown()'), false, '일간 화면이 아니다(판정 불가)');
        assert.strictEqual(A.ev('atPrefWho()'), '8', '일간이 id 를 모를 때 주간의 계정(id)을 쓰지 않는다');
        assert.ok(A.ev("atPinSave(new Set(['c-a'])), true"));
        assert.deepStrictEqual(keys(), ['tc_attPin:8', 'tc_attSet:7'], '고정 과제를 아는 계정(id 8)이 아닌 키에 썼다');
        assert.deepStrictEqual(A.errors, []);
      } finally { await tick(); A.close(); }
    })();
  }
  test('(A) 7.3 계정 키: 근태 창에서 일간과 주간 모두 id 를 모르면 설정과 고정 과제를 쓰지 않고(me 키 없음, 읽기는 기본값), 한쪽이라도 알면 그 id', () => whoCheck());

  // ── (M) 변이 ─────────────────────────────────────────────────────────
  const fails = async (fn, re) => { let err = null; try { await fn(); } catch (e) { err = e; } assert.ok(err, '변이가 잡히지 않았다'); if (re) assert.ok(re.test(String(err.message)), '다른 까닭으로 실패했다: ' + err.message); };
  test('(M) 변이 A1: 가져오기 처음 값이 설정을 무시하면(늘 개인 일정) 이전 보고 검사가 잡는다', async () => {
    await fails(() => prevAutoCheck(mutate(app, "  const prev = atsGet('daily.auto') === 'prev';", '  const prev = false;')), /이전 보고/);
  });
  test('(M) 변이 A2: 처음 블록이 미사용을 무시하면 브라우저 자동 가져오기 검사가 잡는다', async () => {
    await fails(() => autoBrowserCheck(mutate(app, "const out = auto === 'none' ? [] : atLoadBlocks(), pins", 'const out = atLoadBlocks(), pins')), /미사용/);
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
    await fails(() => windowCheck(mutate(app, '  if(!atsSet(key, val)) return;\n', '  if(!atsValid(atsDef(key), val)) return;\n')), /저장/);
  });
  test('(M) 변이 B1: 주간 자동 가져오기가 설정을 무시하면(늘 일간 보고) 주간 자동 가져오기 검사가 잡는다', async () => {
    await fails(() => weeklyAutoCheck(mutate(app, "  const auto = atsGet('weekly.auto');\n", "  const auto = 'daily';\n")), /이전 보고|미사용/);
  });
  test('(M) 변이 B2: 이전 보고를 읽는 동안 잠그지 않으면 주간 자동 가져오기 검사가 잡는다', async () => {
    await fails(() => weeklyAutoCheck(mutate(app, "  awSetBusy(true); awMsg('지난주 주간보고를 가져오는 중…', 'busy');\n", '')), /처리 중/);
  });
  test('(M) 변이 B3: 다시 칠하기가 주간 핀을 빼면 공용 데이터 검사가 잡는다', async () => {
    await fails(() => sharedCheck(mutate(app, ", #awPaEd button.at-pin[data-pin], #awAddList button.at-pin[data-pin]').forEach(b => {", "').forEach(b => {")), /주간/);
  });
  test('(M) 변이 B4: 설정 팝업이 블록 핀과 같은 길(블록 더하기)로 바꾸면 공용 데이터 검사가 잡는다', async () => {
    await fails(() => sharedCheck(mutate(app, '  toggle(id){ const p = atPinLoad(); if(p.has(id)) p.delete(id); else p.add(id); atPinSave(p); },', '  toggle(id){ atPinToggle(id); },')), /블록/);
  });
  test('(M) 변이 B5: storage 이벤트를 받지 않으면 공용 데이터 검사가 잡는다', async () => {
    await fails(() => sharedCheck(mutate(app, "  window.addEventListener('storage', ev => {\n    const k = ev ? ev.key : null;", "  window.addEventListener('storage-off', ev => {\n    const k = ev ? ev.key : null;")), /storage/);
  });
  test('(M) 변이 B6: 근태 창 계정이 모를 때 me 로 쓰면 계정 키 검사가 잡는다', async () => {
    await fails(() => whoCheck(mutate(app, "    if(me && me.loginId) return String(me.loginId);\n  }\n  return '';", "    if(me && me.loginId) return String(me.loginId);\n  }\n  return 'me';")), /계정/);
  });
  test('(M) 변이 B7: 선택 n개를 다시 칠하지 않으면 공용 데이터 검사가 잡는다', async () => {
    await fails(() => sharedCheck(mutate(app, "  const pv = pane.querySelector('#atsPinBtn .pv'); if(pv){", '  const pv = null; if(pv){')), /선택 n개/);
  });
  test('(M) 변이 B8: 팝업 Esc 가 설정 창까지 닫으면(팝업 키를 막지 않음) 팝업 검사가 잡는다', async () => {
    await fails(() => popupCheck(mutate(app, "  pop.addEventListener('keydown', ev => { if(ev.isComposing || ev.keyCode === 229) return; fbPopKey(ATP, ev, atpClose); });", "  pop.addEventListener('keydown', ev => { if(ev.key === 'Escape'){ atpClose(true); return; } fbPopKey(ATP, ev, atpClose); });")), /Esc/);
  });
}
