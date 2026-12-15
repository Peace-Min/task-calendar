// 열린 채 고르는 팝업의 자리 규칙(2026-11-26, docs/FEEDBACK-1126.md F5, docs/POPUP-PLACEMENT.md)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 규칙: 열 때 한 번 자리(왼쪽, 위), 높이, 위아래 방향을 정하고, 열려 있는 동안은 다시 붙이지 않는다(안에서 스크롤).
//       다시 잡는 것은 창 크기가 바뀔 때뿐이다(시각 고르기는 그때와 바깥 스크롤 때 닫는다). 본보기는 #caWhoPop(caWhoPlace).
//
// 이 파일이 지키는 것:
//   (S) 정적: 다시 붙이던 자리가 없다(atBlocksRender, atAddApplied, #atList 스크롤, awBlkRender, #awPaRows 스크롤, pkRender 의 pkPlace,
//       pcPkLoad, pcRenderDetail, 창 본문 스크롤의 pcPkPlace, tfPlace 의 스크롤과 animationend, locRender 의 매번 .up 과 scrollIntoView,
//       보기 팝업의 막대 크기 감시, 근태 보고 설정 고정 과제 팝업의 다시 칠하기). 좁은 창 자유 입력의 흐름 배치 CSS 가 없고, 참여자 고르기 명단 상자는 높이 고정이다.
//   (B) jsdom: 팝업마다 열 때 자리를 재고, 고르는 동안(목록이 늘거나 줄고 기준 칸이 움직여도) top, left, maxHeight, 방향이 그대로이며,
//       창 크기가 바뀌면 다시 잡는다(시각 고르기는 닫힌다).
//   (M) 변이: 다시 붙이는 호출을 되살리면 (B) 가 잡는다.
// jsdom 은 배치를 계산하지 않는다. 기준 칸의 getBoundingClientRect 와 창 크기를 꾸며 넣는다.
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');
const fn = (name) => extractFunction(app, name);
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}

// ── (S) 정적 ─────────────────────────────────────────────────────────
test('(S) 다시 붙이던 호출이 없다: 일간, 주간 체크 목록은 열 때(와 창 크기)만 자리를 잰다', () => {
  assert.ok(!fn('atBlocksRender').includes('atAddPlace'), 'atBlocksRender 가 일간 체크 목록 자리를 다시 잡는다');
  assert.ok(!fn('atAddApplied').includes('atAddPlace'), 'atAddApplied 가 일간 체크 목록 자리를 다시 잡는다');
  assert.ok(!/on\('atList', 'scroll'/.test(app), '#atList 스크롤이 일간 체크 목록을 따라 붙인다');
  assert.ok(!/on\('awPaRows', 'scroll'/.test(app), '#awPaRows 스크롤이 주간 체크 목록을 따라 붙인다');
  assert.ok(!fn('awBlkRender').includes('awAddPlace'), 'awBlkRender 가 주간 체크 목록 자리를 다시 잡는다');
  assert.ok(fn('atAddOpen').includes('atAddPlace()') && fn('awAddOpen').includes('awAddPlace()'), '열 때 자리를 재지 않는다');
  assert.ok(/window\.addEventListener\('resize', \(\) => \{ if\(atEdShown\(\)\) atGrowAll\(\); if\(atAddShown\(\)\) atAddPlace\(\); \}\);/.test(app), '창 크기가 바뀔 때 일간 체크 목록 자리를 다시 잡지 않는다');
  assert.ok(!/@media \(max-width:820px\)\{ \.aw-hv \.at-add\{position:relative\}/.test(app), '좁은 창 자유 입력 체크 목록이 단추 아래에 흘러 붙는다(시간 줄이 늘면 밀린다)');
  //  주 고르기 공용 부품(F10): 자리는 열 때(awWpToggle)와 창 크기에만, 그리기와 달 옮기기는 자리를 재지 않는다. 가져오기 달력은 스크롤 상자 밖으로(position:fixed)
  assert.ok(!fn('awWpRender').includes('awWpPlace') && !fn('awWpMove').includes('awWpPlace') && fn('awWpToggle').includes('awWpPlace(W)'), '주 고르기 달력이 열 때만 자리를 재지 않는다');
  assert.ok(app.includes("awAddPlace(); awWpPlace(awWp('imp')); awImSrcPlace(); }"), '창 크기가 바뀔 때 가져오기 달력이나 출처 메뉴 자리를 다시 잡지 않는다');
  //  가져오기 출처 메뉴(F12): 열 때(awImSrcOpen)와 창 크기에만 자리를 잰다. 그리기(awImRender)는 재지 않는다. 스크롤 상자 밖으로(position:fixed)
  assert.ok(fn('awImSrcOpen').includes('awImSrcPlace()') && !fn('awImRender').includes('awImSrcPlace'), '가져오기 출처 메뉴가 열 때만 자리를 재지 않는다');
  assert.ok(/\.at-menu\.aw-gm\.aw-ims-m\{position:fixed;/.test(app), '가져오기 출처 메뉴가 화면 기준이 아니다(패널 스크롤 상자에 잘린다)');
  assert.ok(/\.aw-wcal\.aw-wcal-fx\{position:fixed;/.test(app) && app.includes('<div class="aw-wcal aw-wcal-fx hidden" id="awImCal"'), '가져오기 달력이 화면 기준(.aw-wcal-fx)이 아니다(패널 스크롤 상자에 잘린다)');
  //  근태 보고 설정 고정 과제 팝업(ATTEND-SETTINGS 7.2): 열 때(atpOpen)와 창 크기에만 자리를 잰다. 다시 칠하기(atpPaint, atPinChanged)는 재지 않는다
  assert.ok(fn('atpOpen').includes('atpPlace(true)') && !fn('atpPaint').includes('atpPlace') && !fn('atPinChanged').includes('atpPlace'), '고정 과제 팝업이 열 때만 자리를 재지 않는다');
  assert.ok(app.includes("window.addEventListener('resize', () => { if(ATP.pop) atpPlace(true); });") && /\.fb-pop\.ats-pop\{position:fixed;/.test(app), '고정 과제 팝업이 화면 기준이 아니거나 창 크기에 다시 잡지 않는다');
});
test('(S) 사람 고르기, 참여자 고르기, 시각, 장소, 보기 팝업도 다시 붙이지 않는다', () => {
  const r = fn('pkRender');
  assert.ok(!r.includes('pkPlace(') && r.includes('pkSize()'), 'pkRender 가 자리(pkPlace)를 다시 잡거나 폭만 바꾸지(pkSize) 않는다');
  assert.ok(!fn('pcPkLoad').includes('pcPkPlace'), '명단을 읽은 뒤 참여자 고르기 자리를 다시 잡는다');
  assert.ok(!fn('pcRenderDetail').includes('pcPkPlace'), '상세 창을 다시 그릴 때 참여자 고르기 자리를 다시 잡는다');
  assert.ok(!/addEventListener\('scroll', \(\) => \{ if\(PCAL\.pk\) pcPkPlace\(\); \}\)/.test(app), '창 본문 스크롤이 참여자 고르기를 따라 붙인다');
  assert.ok(/\n\.pcd-pop \.pcm-box\{flex:none;height:300px\}/.test(app), '참여자 명단 상자 높이가 고정이 아니다(읽은 뒤 커져 위아래가 뒤집힌다)');
  assert.ok(!/tfPlace\(T\); \}, true\);/.test(app) && !/animationend', \(\) => \{ if\(__tfOpen\) tfPlace/.test(app), '시각 고르기가 스크롤이나 움직임 끝에 자리를 다시 잡는다');
  assert.ok(/addEventListener\('scroll', ev => \{ const T = __tfOpen; if\(T && !T\.pop\.contains\(ev\.target\)\) tfClose\(T\); \}, true\);/.test(app), '바깥 스크롤 때 시각 고르기를 닫지 않는다');
  const lr = fn('locRender');
  assert.ok(/if\(opening\)\{[\s\S]*classList\.toggle\('up'/.test(lr), '장소 목록이 위아래를 열 때만 정하지 않는다');
  assert.ok(!lr.includes('.scrollIntoView('), '장소 목록이 scrollIntoView 로 창 본문까지 움직인다');
  assert.ok(/const filterPopReplace = \(\) => \{ if\(FB\.pop && document\.documentElement\.clientWidth !== FB\.vw\) filterPopPlace\(false\); \};/.test(app)
    && /new ResizeObserver\(filterPopReplace\)/.test(app), '보기 팝업이 창 폭이 그대로인데도(단추 요약이 길어져도) 다시 붙는다');
});

// ── (B) jsdom ────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('popup-placement: jsdom 미설치, 팝업 자리 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const CA = '2026-07-01T00:00:00.000Z';
  const CATS = ['알파', '베타', '감마', '델타'].map((n, i) => ({ id: 'c-' + i, name: n, color: '#3e5be0', desc: '', createdAt: CA }));
  const stateFor = () => ({ categories: CATS, entries: [], todos: [], rooms: [], attendance: {} });
  function boot(src = app) {
    const errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: vc,
      beforeParse(win) {
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {}; win.__siv = 0; win.HTMLElement.prototype.scrollIntoView = function () { win.__siv++; }; win.open = () => null;
        win.__realClose = win.close; win.close = function () {};
        win.matchMedia = (q) => ({ matches: !!(win.__narrow && /max-width:820px/.test(q)), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        //  기준 칸 꾸미기: __R[id] 또는 __R['.클래스'] 가 있으면 그 사각형, 없으면 0
        win.__R = {};
        win.Element.prototype.getBoundingClientRect = function () {
          let r = (this.id && win.__R[this.id]) || null;
          if (!r && this.classList) for (const c of this.classList) if (win.__R['.' + c]) { r = win.__R['.' + c]; break; }
          r = r || { left: 0, top: 0, width: 0, height: 0 };
          return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() { return this; } };
        };
      },
    });
    const w = dom.window;
    const X = { w, doc: w.document, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), close: () => { try { w.__realClose.call(w); } catch (_) {} } };
    X.ev('state = ' + JSON.stringify(stateFor()) + ';');
    X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && k.indexOf('tc_att')===0) localStorage.removeItem(k); } })()");
    X.view = (wd, ht) => { Object.defineProperty(w, 'innerWidth', { configurable: true, value: wd }); Object.defineProperty(w, 'innerHeight', { configurable: true, value: ht });
      Object.defineProperty(w.document.documentElement, 'clientWidth', { configurable: true, value: wd }); Object.defineProperty(w.document.documentElement, 'clientHeight', { configurable: true, value: ht }); };
    X.rect = (key, left, top, width, height) => { w.__R[key] = { left, top, width, height }; };
    X.resize = () => w.dispatchEvent(new w.Event('resize'));
    X.shown = (sel) => { const e = X.$(sel); return !!e && !e.classList.contains('hidden'); };
    return X;
  }
  const posOf = (el) => [el.style.left, el.style.top, el.style.bottom, el.style.maxHeight, el.style.width, el.classList.contains('up')].join('|');

  // ── A 일간 #atAddMenu ──
  const dayCheck = (src) => {
    const X = boot(src);
    try {
      X.view(1000, 760);
      X.ev("pcSetTab('attend')"); X.ev('atOpen(todayYmd())');
      X.rect('atAddWrap', 20, 100, 600, 30);
      X.$('#atAdd').click();
      const m = X.$('#atAddMenu');
      assert.ok(X.shown('#atAddMenu'), '일간 체크 목록이 열리지 않았다(판정 불가)');
      const p0 = posOf(m);
      assert.strictEqual(p0, '320px|134px|auto|360px|300px|false', '열 때 자리(줄 오른쪽 끝, 아래로 360px)가 아니다: ' + p0);
      X.rect('atAddWrap', 20, 400, 600, 30);   // 블록이 늘어 [+ 과제 추가] 줄이 내려갔다
      X.$('#atAddList [data-addname="알파"]').click(); X.$('#atAddList [data-addname="베타"]').click();
      assert.deepStrictEqual(X.evJSON('ATE.blocks.map(function(b){ return b.name; })'), ['알파', '베타'], '고르지 못했다(판정 불가)');
      assert.ok(X.shown('#atAddMenu'), '고른 뒤 닫혔다');
      assert.strictEqual(posOf(m), p0, '고르는 동안 일간 체크 목록을 다시 붙였다(밀린다)');
      X.$('#atAddList [data-addname="알파"]').click();   // 빼면 줄이 올라간다
      X.$('#atList').dispatchEvent(new X.w.Event('scroll'));
      assert.strictEqual(posOf(m), p0, '빼거나 목록이 스크롤될 때 일간 체크 목록을 다시 붙였다');
      X.resize();
      assert.strictEqual(m.style.top, '434px', '창 크기가 바뀌었는데 일간 체크 목록 자리를 다시 잡지 않았다');
    } finally { X.close(); }
  };
  test('(B) 일간 [+ 과제 추가] 체크 목록: 열 때 자리를 정하고, 고르고 빼도(줄이 움직여도), 목록이 스크롤돼도 그대로, 창 크기가 바뀌면 다시 잡는다', () => dayCheck(app));
  test('변이 P1: atBlocksRender 에 다시 붙이기를 되살리면 일간 시험이 잡는다', () => {
    const bad = mutate(app, '  //  체크 목록(#atAddMenu)은 따라가지 않는다. 열 때 한 번 정한 자리에 둔다(docs/POPUP-PLACEMENT.md)\n', '  if(atAddShown()) atAddPlace();\n');
    assert.throws(() => dayCheck(bad), /다시 붙였다/);
  });

  // ── A 주간 과제별 #awAddMenu ──
  const MON = '2026-10-26';
  const openWeek = (X) => { X.ev("localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend')"); X.ev(`awOpen(${JSON.stringify(MON)})`); };
  const blkCheck = (src) => {
    const X = boot(src);
    try {
      X.view(1000, 760);
      openWeek(X);
      X.$('#awGear').click(); X.$('#atsPane [data-atskey="weekly.form"][data-atsval="blk"]').click(); X.ev("closeModal('#atsModal')");   // 근태 보고 설정 창에서 과제별
      X.rect('.at-addb', 40, 200, 120, 28);   // 과제별 목록 끝의 [+ 과제 추가] 단추
      X.$('#awPa [data-awadd="blk"]').click();
      const m = X.$('#awAddMenu');
      assert.ok(X.shown('#awAddMenu') && m.classList.contains('aw-fixed'), '과제별 체크 목록이 화면 기준으로 열리지 않았다(판정 불가)');
      const p0 = posOf(m);
      assert.strictEqual(p0, '40px|232px|auto|360px|300px|false', '열 때 자리(단추 아래 왼쪽 맞춤)가 아니다: ' + p0);
      X.rect('.at-addb', 40, 330, 120, 28);   // 과제가 늘어 단추가 내려갔다
      X.$('#awAddList [data-awaddname="알파"]').click(); X.$('#awAddList [data-awaddname="베타"]').click();
      assert.deepStrictEqual(X.evJSON('AWE.blk.tasks.map(function(t){ return t.name; })').slice(-2), ['알파', '베타'], '고르지 못했다(판정 불가)');
      assert.strictEqual(posOf(m), p0, '고르는 동안 과제별 체크 목록을 다시 붙였다(밀린다)');
      X.$('#awPaRows').dispatchEvent(new X.w.Event('scroll'));
      assert.strictEqual(posOf(m), p0, '과제 목록이 스크롤될 때 과제별 체크 목록을 다시 붙였다');
      X.resize();
      assert.strictEqual(m.style.top, '362px', '창 크기가 바뀌었는데 과제별 체크 목록 자리를 다시 잡지 않았다');
    } finally { X.close(); }
  };
  test('(B) 주간 과제별 [+ 과제 추가] 체크 목록: 열 때 자리를 정하고, 고르는 동안과 목록 스크롤에 그대로, 창 크기가 바뀌면 다시 잡는다', () => blkCheck(app));
  test('변이 P2: awBlkRender 에 다시 붙이기를 되살리면 과제별 시험이 잡는다', () => {
    const bad = mutate(app, '  awBlkSumRender();   // [+ 과제 추가] 체크 목록은 다시 붙이지 않는다', '  awBlkSumRender(); awAddPlace();   //');
    assert.throws(() => blkCheck(bad), /다시 붙였다/);
  });
  // ── A2 가져오기 주 고르기 #awImCal(F10, 맨 위와 공용 부품, 화면 기준) ──
  const imCalCheck = (src) => {
    const X = boot(src);
    try {
      X.view(1200, 760);
      openWeek(X);
      X.$('#awPanel [data-awtab="imp"]').click();
      X.rect('awImWkBtn', 1000, 120, 118, 28);   // 오른쪽 패널의 기간 단추(창 오른쪽 가까이)
      X.$('#awImWkBtn').click();
      const c = X.$('#awImCal');
      assert.ok(X.shown('#awImCal') && c.classList.contains('aw-wcal-fx'), '가져오기 달력이 화면 기준으로 열리지 않았다(판정 불가)');
      const p0 = posOf(c);
      //  폭 300 이 창 오른쪽(1200 - 8)을 넘어 오른쪽 끝을 창 안으로 당긴다(892), 단추 아래 4px
      assert.strictEqual(p0, '892px|152px|auto|600px||false', '열 때 자리(단추 아래, 오른쪽 끝을 창 안으로)가 아니다: ' + p0);
      X.rect('awImWkBtn', 900, 300, 118, 28);   // 패널이 스크롤돼 단추가 움직였다
      X.$('#awImCal [data-awcm="-1"]').click(); X.$('#awImCal [data-awcm="-1"]').click();
      X.ev('awImRender(); awRender()');
      assert.strictEqual(posOf(c), p0, '달을 옮기거나 다시 그릴 때 가져오기 달력을 다시 붙였다');
      X.view(1000, 760); X.resize();
      assert.strictEqual(c.style.left + '|' + c.style.top, '692px|332px', '창 크기가 바뀌었는데 가져오기 달력 자리를 다시 잡지 않았다');
      //  아래가 모자라면 위로 연다
      X.$('#awImCal [data-popx]').click();
      X.rect('awImWkBtn', 600, 600, 118, 28);
      X.$('#awImWkBtn').click();
      assert.strictEqual([c.style.top, c.style.bottom].join('|'), 'auto|164px', '아래가 모자라는데 위로 열지 않았다');
      //  맨 위 달력은 지금처럼 단추 아래 CSS 자리(인라인 자리 없음)
      X.$('#awWeekBtn').click();
      assert.ok(X.shown('#awWCal') && !X.shown('#awImCal') && X.$('#awWCal').style.top === '' && !X.$('#awWCal').classList.contains('aw-wcal-fx'), '맨 위 달력 자리가 바뀌었다');
    } finally { X.close(); }
  };
  // ── A3 가져오기 출처 메뉴 #awImSrcMenu(F12, 화면 기준, 열 때 한 번) ──
  const imSrcCheck = (src) => {
    const X = boot(src);
    try {
      X.view(1200, 760);
      openWeek(X);
      X.$('#awPanel [data-awtab="imp"]').click();
      X.rect('awImSrc', 900, 120, 80, 24);   // 오른쪽 패널 줄 왼쪽의 출처 글자 단추
      X.rect('awImSrcMenu', 0, 0, 150, 70);
      Object.defineProperty(X.$('#awImSrcMenu'), 'offsetWidth', { configurable: true, value: 150 });
      Object.defineProperty(X.$('#awImSrcMenu'), 'offsetHeight', { configurable: true, value: 70 });
      X.$('#awImSrc').click();
      const m = X.$('#awImSrcMenu');
      assert.ok(X.shown('#awImSrcMenu'), '가져오기 출처 메뉴가 열리지 않았다(판정 불가)');
      const p0 = posOf(m);
      assert.strictEqual(p0, '900px|148px|auto|||false', '열 때 자리(단추 왼쪽 끝 아래 4px)가 아니다: ' + p0);
      X.rect('awImSrc', 860, 300, 80, 24);   // 패널이 스크롤돼 단추가 움직였다
      X.ev('awImRender(); awRender()');
      assert.strictEqual(posOf(m), p0, '다시 그릴 때 가져오기 출처 메뉴를 다시 붙였다');
      X.view(1000, 760); X.resize();
      assert.strictEqual(m.style.left + '|' + m.style.top, '842px|328px', '창 크기가 바뀌었는데 가져오기 출처 메뉴 자리를 다시 잡지 않았다(오른쪽 끝을 창 안으로)');
      //  아래가 모자라면 위로
      X.ev('awImSrcOpen(false)');
      X.rect('awImSrc', 100, 700, 80, 24);
      X.$('#awImSrc').click();
      assert.strictEqual([m.style.top, m.style.bottom].join('|'), 'auto|64px', '아래가 모자라는데 위로 열지 않았다');
    } finally { X.close(); }
  };
  test('(B) 가져오기 출처 메뉴: 열 때 화면 기준 자리, 다시 그리기에 그대로, 창 크기가 바뀌면 다시 잡는다(창 오른쪽 끝 안, 모자라면 위)', () => imSrcCheck(app));
  test('변이 P4: awImRender 가 출처 메뉴를 다시 붙이면 출처 메뉴 시험이 잡는다', () => {
    const bad = mutate(app, "  if(sb) sb.disabled = off;\n", "  if(sb) sb.disabled = off;\n  awImSrcPlace();\n");
    assert.throws(() => imSrcCheck(bad), /다시 붙였다/);
  });
  test('(B) 가져오기 주 고르기 달력: 열 때 화면 기준 자리(창 오른쪽 끝 안, 모자라면 위), 달 옮기기와 다시 그리기에 그대로, 창 크기가 바뀌면 다시 잡는다', () => imCalCheck(app));
  test('변이 P3: awWpRender 에 다시 붙이기를 넣으면 가져오기 달력 시험이 잡는다', () => {
    const bad = mutate(app, "    + rows + '</tbody></table>';\n}", "    + rows + '</tbody></table>';\n  awWpPlace(W);\n}");
    assert.throws(() => imCalCheck(bad), /다시 붙였다/);
  });
  test('(B) 주간 자유 입력 체크 목록, 820px 이하: 화면 기준으로 열 때 자리를 정하고 시간 줄이 늘어도 그대로, 넓어지면 칸 오른쪽 위로 돌아간다', () => {
    const X = boot();
    try {
      X.view(700, 760); X.w.__narrow = true;
      openWeek(X);
      X.rect('.at-addb', 30, 300, 120, 28);
      X.$('#awEd [data-awadd="hours"]').click();
      const m = X.$('#awAddMenu');
      assert.ok(X.shown('#awAddMenu') && m.classList.contains('aw-fixed'), '좁은 창 자유 입력 체크 목록이 화면 기준(.aw-fixed)으로 열리지 않았다');
      const p0 = posOf(m);
      assert.strictEqual(p0, '30px|332px|auto|360px|300px|false', '열 때 자리(단추 아래)가 아니다: ' + p0);
      X.rect('.at-addb', 30, 380, 120, 28);   // 시간 줄이 늘어 단추가 내려갔다
      X.$('#awAddList [data-awaddname="알파"]').click(); X.$('#awAddList [data-awaddname="베타"]').click();
      assert.deepStrictEqual(X.evJSON('AWE.hrs'), ['알파', '베타'], '고르지 못했다(판정 불가)');
      assert.strictEqual(posOf(m), p0, '시간 줄이 늘 때 자유 입력 체크 목록이 밀렸다');
      X.view(1200, 760); X.w.__narrow = false; X.resize();
      assert.ok(!m.classList.contains('aw-fixed') && m.style.top === '' && m.style.left === '', '넓어졌는데 칸 오른쪽 위(CSS 자리)로 돌아가지 않았다');
    } finally { X.close(); }
  });

  // ── B 사람 고르기 #peerPicker ──
  test('(B) 사람 고르기: 열 때 자리를 정하고, 조직도 탭으로 넓어지면 왼쪽 끝은 그대로 오른쪽으로 넓어지며(화면 끝에서만 당긴다), 창 크기가 바뀌면 다시 잡는다', () => {
    const X = boot();
    try {
      X.view(1200, 800);
      X.rect('btnPeerPick', 420, 10, 80, 30);   // 오른쪽 끝 500
      X.ev("pkOpen('top', document.getElementById('btnPeerPick'))");
      const pop = X.$('#peerPicker');
      assert.ok(pop && !pop.classList.contains('hidden'), '사람 고르기가 열리지 않았다(판정 불가)');
      assert.strictEqual(pop.style.left + '|' + pop.style.width + '|' + pop.style.top, '140px|360px|46px', '열 때 자리(단추 아래 오른쪽 끝 맞춤)가 아니다');
      const top0 = pop.style.top, mh0 = pop.style.maxHeight;
      X.rect('btnPeerPick', 300, 60, 80, 30);   // 머리 줄이 바뀌어 단추가 움직였다
      X.ev("pkSetTab('org')");
      assert.ok(pop.classList.contains('pk-wide'), '조직도 두 칸으로 넓어지지 않았다(판정 불가)');
      assert.strictEqual(pop.style.left + '|' + pop.style.width, '140px|660px', '조직도 탭으로 넓어질 때 왼쪽 끝이 움직였다');
      assert.strictEqual(pop.style.top + '|' + pop.style.maxHeight, top0 + '|' + mh0, '다시 그릴 때 위나 높이를 다시 잡았다');
      X.ev("pkSetTab('people')");
      assert.strictEqual(pop.style.left + '|' + pop.style.width, '140px|360px', '사람 탭으로 돌아올 때 왼쪽 끝이 움직였다');
      X.view(1200, 800); X.resize();
      assert.strictEqual(pop.style.left + '|' + pop.style.top, '20px|96px', '창 크기가 바뀌었는데 자리를 다시 잡지 않았다');
      //  화면 끝: 넓어지면 오른쪽 경계 안으로만 당긴다
      X.ev('pkClose(false)'); X.view(900, 800); X.rect('btnPeerPick', 760, 10, 80, 30);
      X.ev("pkOpen('top', document.getElementById('btnPeerPick'))"); X.ev("pkSetTab('org')");
      assert.strictEqual(pop.style.left, Math.round(900 - 660 - 8) + 'px', '넓어져 화면을 넘을 때 오른쪽 경계 안으로 당기지 않았다');
    } finally { X.close(); }
  });

  // ── B 참여자 고르기 #pcPk ──
  test('(B) 참여자 고르기: 위아래를 열 때 정하고, 명단을 읽은 뒤(칸이 움직여도)와 창 본문 스크롤에 그대로, 명단 상자는 높이 고정, 창 크기가 바뀌면 다시 잡는다', async () => {
    const X = boot();
    try {
      X.view(1000, 700);
      X.$('#pcFormModal').classList.remove('hidden');
      X.rect('.pcf-modal', 100, 50, 600, 640);
      X.rect('pcfPplBox', 120, 560, 560, 37);   // 아래 자리 700-597-6=97 이 모자라 위로
      Object.defineProperty(X.w.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.id === 'pcPk' ? 380 : 0; } });
      X.ev("var __res; pcReq = function(){ return new Promise(function(r){ __res = r; }); }; pcRosterFromDto = function(){ return []; };");
      X.ev("PCAL.pk = { ctx: 'form', projectUid: 'p1', uid: '', status: 'loading', err: '', gen: 0, groups: [], extra: [], before: [], sel: [], q: '' }; pcPkMount(); pcPkLoad();");
      const pop = X.$('#pcPk');
      const p0 = posOf(pop);
      assert.strictEqual(pop.style.top + '|' + pop.style.bottom + '|' + pop.style.left + '|' + pop.style.width, 'auto|136px|20px|560px', '열 때 위로(칸 위에 붙여) 열지 않았다: ' + p0);
      X.rect('pcfPplBox', 120, 200, 560, 37);   // 칸이 움직였다(본문 스크롤, 다시 그림)
      X.ev("__res({ ok: true, data: {} })"); await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(X.ev('PCAL.pk.status'), 'ok', '명단 읽기가 끝나지 않았다(판정 불가)');
      assert.strictEqual(posOf(pop), p0, '명단을 읽은 뒤 참여자 고르기 자리나 위아래를 다시 잡았다');
      const qb = X.$('#pcFormModal .qa-body'); if (qb) qb.dispatchEvent(new X.w.Event('scroll'));
      assert.strictEqual(posOf(pop), p0, '창 본문이 스크롤될 때 참여자 고르기를 따라 붙였다');
      X.resize();
      assert.strictEqual(pop.style.top + '|' + pop.style.bottom, '193px|auto', '창 크기가 바뀌었는데 다시 잡지 않았다(칸이 위로 옮겨 아래로 열어야 한다)');
    } finally { X.close(); }
  });

  // ── B 시각 고르기 tf-pop ──
  test('(B) 시각 고르기: 열 때 자리와 위아래를 정하고, 바깥이 스크롤되면 닫고(다시 붙이지 않는다), 목록 안 스크롤에는 그대로다. 칸을 품은 창의 움직임이 끝나면 닫는다', () => {
    const X = boot();
    try {
      X.view(1000, 700);
      X.$('#pcFormModal').classList.remove('hidden');
      X.ev("timeField(document.getElementById('pcfST'))");
      X.rect('.tf', 120, 600, 120, 37);
      X.ev("tfOpen(document.getElementById('pcfST').__tf)");
      const T = 'document.getElementById(\'pcfST\').__tf';
      const pop = X.ev(T + '.pop');
      assert.ok(!pop.classList.contains('hidden'), '시각 고르기가 열리지 않았다(판정 불가)');
      const p0 = posOf(pop);
      X.ev(T + ".lists.H").dispatchEvent(new X.w.Event('scroll', { bubbles: false }));
      assert.ok(!pop.classList.contains('hidden') && posOf(pop) === p0, '목록 안 스크롤에 닫거나 다시 붙였다');
      X.$('#pcFormModal .qa-body').dispatchEvent(new X.w.Event('scroll'));
      assert.ok(pop.classList.contains('hidden'), '바깥이 스크롤됐는데 시각 고르기를 닫지 않았다(칸에서 떨어진다)');
      assert.strictEqual(posOf(pop), p0, '닫으면서 자리를 다시 잡았다');
      X.ev("tfOpen(" + T + ")");
      X.$('#pcFormModal .modal').dispatchEvent(new X.w.Event('animationend', { bubbles: true }));
      assert.ok(pop.classList.contains('hidden'), '칸을 품은 창의 움직임이 끝났는데 닫지 않았다');
      X.ev("tfOpen(" + T + ")");
      X.$('#btnMore').dispatchEvent(new X.w.Event('animationend', { bubbles: true }));
      assert.ok(!pop.classList.contains('hidden'), '상관없는 요소의 움직임에도 닫았다');
    } finally { X.close(); }
  });

  // ── B 장소 목록 loc-pop ──
  test('(B) 장소 목록: 위아래(.up)는 열 때만 정하고 글자를 칠 때마다 다시 재지 않는다, 줄을 옮길 때 scrollIntoView(창 본문까지 움직임)를 쓰지 않는다', () => {
    const X = boot();
    try {
      X.view(1000, 700);
      X.ev("sharedRooms = [{ id: 1, name: '회의실 가' }, { id: 2, name: '회의실 나' }, { id: 3, name: '대회의실' }];");
      X.$('#pcFormModal').classList.remove('hidden');
      X.ev("locBind('pcf')");
      X.rect('.qa-body', 100, 60, 600, 560);
      X.rect('pcfLoc', 120, 560, 400, 37);   // 아래 620-597=23 < 200, 위가 넓다 → 위로
      X.ev("locOpen('pcf', false)");
      const pop = X.$('#pcfLocPop');
      assert.ok(!pop.classList.contains('hidden') && pop.classList.contains('up'), '열 때 위로 열지 않았다(판정 불가)');
      X.rect('pcfLoc', 120, 100, 400, 37);   // 칸이 움직였다(아래가 넓어졌다)
      const inp = X.$('#pcfLoc'); inp.value = '회의'; inp.dispatchEvent(new X.w.Event('input', { bubbles: true }));
      assert.ok(pop.classList.contains('up'), '글자를 칠 때 위아래를 다시 재서 뒤집었다');
      X.w.__siv = 0;
      inp.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      inp.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      assert.strictEqual(X.ev("__loc.pcf.act"), 1, '줄을 옮기지 못했다(판정 불가)');
      assert.strictEqual(X.w.__siv, 0, '줄을 옮길 때 scrollIntoView 를 불렀다(창 본문이 움직인다)');
      X.ev("locClose('pcf')"); X.ev("locOpen('pcf', false)");
      assert.ok(!pop.classList.contains('up'), '닫았다 다시 열 때는 그때 자리로 위아래를 정해야 한다');
    } finally { X.close(); }
  });

  // ── B 보기 팝업 #fbPop ──
  test('(B) 보기 팝업: 열 때 자리를 정하고, 창 폭이 그대로면(단추 요약이 길어져 막대만 바뀌면) 다시 붙이지 않으며, 창 폭이 바뀌면 다시 잡는다', () => {
    const X = boot();
    try {
      X.view(1200, 800);
      X.rect('filterbar', 100, 40, 600, 34);
      X.rect('.fb-btn', 300, 40, 120, 34);
      X.ev('filterPopOpen()');
      const pop = X.$('#fbPop');
      assert.ok(pop, '보기 팝업이 열리지 않았다(판정 불가)');
      const p0 = pop.style.left + '|' + pop.style.top;
      assert.strictEqual(p0, '200px|38px', '열 때 자리(단추 아래)가 아니다: ' + p0);
      X.rect('.fb-btn', 340, 40, 200, 34);   // 고르는 동안 단추 요약이 길어졌다
      X.$('#fbPop .seg-b[data-vk="ev"]').click();
      X.resize();   // 막대 크기 감시와 같은 문(창 폭은 그대로)
      assert.ok(X.$('#fbPop'), '고르는 동안 닫혔다(판정 불가)');
      assert.strictEqual(pop.style.left + '|' + pop.style.top, p0, '창 폭이 그대로인데 보기 팝업을 다시 붙였다');
      X.view(1000, 800); X.resize();
      assert.strictEqual(pop.style.left, '240px', '창 폭이 바뀌었는데 다시 잡지 않았다');
    } finally { X.close(); }
  });

  // ── C 근태 보고 설정 고정 과제 팝업 #atsPinPop(docs/ATTEND-SETTINGS.md 7.2, 설정 창 안, 화면 기준) ──
  const atsPinCheck = (src) => {
    const X = boot(src);
    try {
      X.view(1000, 760);
      X.ev("pcSetTab('attend')"); X.ev('atOpen(todayYmd())');
      X.$('#atGear').click(); X.$('#atsT-common').click();
      X.rect('atsPinBtn', 300, 150, 120, 30);   // 공통 분류의 [선택 n개 ▾]
      X.$('#atsPinBtn').click();
      const pop = X.$('#atsPinPop');
      assert.ok(pop && pop.classList.contains('ats-pop') && pop.parentElement === X.$('#atsModal'), '고정 과제 팝업이 설정 창 안에 열리지 않았다(판정 불가)');
      const pos = () => [pop.style.left, pop.style.top, pop.style.width, X.$('#atsPinList').style.height].join('|');
      const p0 = pos();
      assert.strictEqual(p0, '300px|184px|300px|260px', '열 때 자리(단추 아래 4px, 폭 300, 목록 높이 한 번)가 아니다: ' + p0);
      X.rect('atsPinBtn', 320, 200, 120, 30);   // 단추가 움직였다(창 안 스크롤 등)
      X.$('#atsPinPop .fb-opt[data-id="c-1"]').click();
      X.ev("(function(q){ q.value = '감'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#atsPinPop .fb-q'))");
      assert.ok(X.$('#atsPinPop'), '고르는 동안 닫혔다(판정 불가)');
      assert.strictEqual(pos(), p0, '고르거나 찾는 동안 고정 과제 팝업을 다시 붙였다');
      //  창 크기가 바뀌면 다시 잡는다(창 오른쪽을 넘으면 당긴다)
      X.view(500, 760); X.resize();
      assert.strictEqual(pop.style.left + '|' + pop.style.top, '192px|234px', '창 크기가 바뀌었는데 고정 과제 팝업 자리를 다시 잡지 않았다');
    } finally { X.close(); }
  };
  test('(B) 근태 보고 설정 고정 과제 팝업: 열 때 단추 아래 화면 기준 자리와 목록 높이, 고르고 찾는 동안 그대로, 창 크기가 바뀌면 다시 잡는다(창 오른쪽 끝 안)', () => atsPinCheck(app));
  test('변이 P5: 고정 과제를 다시 칠할 때 팝업 자리를 다시 재면 고정 과제 팝업 시험이 잡는다', () => {
    const bad = mutate(app, "function atpPaint(){\n  if(!ATP.pop) return;\n", "function atpPaint(){\n  if(!ATP.pop) return;\n  atpPlace(true);\n");
    assert.throws(() => atsPinCheck(bad), /다시 붙였다/);
  });
}
