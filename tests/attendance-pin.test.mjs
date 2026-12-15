// 일간 보고 창 고정 과제(docs/FEEDBACK-1118-ATTEND.md 6절 11 "B 블록 핀", 7절 11, 상태 모델 docs/ATTEND-DAILY-STATES.md 4).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것(jsdom 브라우저, HOST=false):
//   a 블록 머리 핀(시간 칸 바로 왼쪽): 켜면 tc_attPin:<계정> 에 과제 id, 끄면 빠진다. 블록은 그대로, 고친 것으로 보지 않는다.
//   b [+ 과제 추가] 줄 끝 핀: 블록이 없는 과제면 빈 0시간 블록이 과제 순서 자리에 생기고, 메뉴는 열린 채, 그 줄은 체크된다. 체크는 핀으로 바뀌지 않는다.
//   c 보고 안 했고 임시 저장도 없는 날을 열면: 개인 일정 블록 + 고정 과제 빈 블록, 같은 과제는 한 블록(개인 일정 내용), 과제 순서.
//   d 보고한 날, 임시 저장이 있는 날은 열어도 고정 과제 블록이 더해지지 않는다.
//   e 휴가는 머리와 메뉴 모두 핀이 없다. 핀이 없는 머리(휴가, 과제 미정)도 같은 자리를 비워 둔다.
//   f 지금 과제 목록에 없는 id 는 읽을 때 버리고(저장은 그대로), 계정(atWho)마다 따로 기억한다.
//   g [작성 취소](미보고 날)의 처음 상태는 그 순간의 고정 과제를 넣어 다시 만든다.
//   h 빈 고정 블록은 보낼 글에 들어가지 않는다(항목 12).
// ★ 회사 사이트에는 아무것도 보내지 않는다. 과제 이름은 가짜다.
// 생략 규약: jsdom 이 없으면 등록되지 않고 skip(판정 없음)으로 계수된다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');

const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('attendance-pin: jsdom 미설치, 일간 보고 고정 과제 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  function boot() {
    const errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(app, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: vc,
      beforeParse(win) {
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;
      },
    });
    const w = dom.window;
    const X = { w, doc: w.document, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), close: () => { try { w.close(); } catch (_) {} } };
    X.T = X.ev('todayYmd()');
    const CA = '2026-07-01T00:00:00.000Z';
    const E = (o) => Object.assign({ allDay: true, startTime: '', endTime: '', location: '', memo: '', hours: null, endDate: '', recur: null, recurExcept: [], createdAt: CA, updatedAt: CA }, o);
    const st = {
      categories: [
        { id: 'c-m', name: '계측 플랫폼 구축', color: '#3e5be0', desc: '', createdAt: CA },
        { id: 'c-e', name: '교육 자료 정리', color: '#a16207', desc: '', createdAt: CA },
        { id: 'c-f', name: '현장 점검 앱 2차', color: '#2e9e6b', desc: '', createdAt: CA },
        { id: 'c-q', name: '품질 지표 정비', color: '#d97706', desc: '', createdAt: CA },
        { id: 'c-v', name: '휴가', color: '#2e9e6b', desc: '', createdAt: CA },
      ],
      entries: [E({ id: 'e-1', date: X.T, title: '센서 연동 검토', categoryId: 'c-m' }), E({ id: 'e-2', date: X.T, title: '점검표 화면', categoryId: 'c-f' })],
      todos: [], rooms: [], attendance: {},
    };
    X.ev('state = ' + JSON.stringify(st) + ';');
    X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && (k.indexOf('tc_attDraft:')===0 || k.indexOf('tc_pcal:')===0 || k.indexOf('tc_attPin:')===0)) localStorage.removeItem(k); } })()");
    X.ev("pcSetTab('attend')");
    X.PIN = 'tc_attPin:me';
    return X;
  }
  const open = (X, saved, date) => X.ev(`atShowEditor(atBuildPayload(${JSON.stringify(date || X.T)}, ${JSON.stringify(saved || null)}, false))`);
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  const blk = (X) => X.evJSON('ATE.blocks.map(function(b){ return { name: b.name, hours: b.hours, text: b.text }; })');
  const names = (X) => blk(X).map((b) => b.name);
  const pinStore = (X, key) => { const s = X.ev(`localStorage.getItem(${JSON.stringify(key || X.PIN)})`); return s == null ? null : JSON.parse(s); };
  const setPins = (X, ids, key) => X.ev(`localStorage.setItem(${JSON.stringify(key || X.PIN)}, ${JSON.stringify(JSON.stringify({ v: 1, ids }))})`);
  const headPin = (X, i) => X.$(`#atBlocks .at-blk[data-bi="${i}"] .at-bh .at-pin`);
  const menuPin = (X, key) => X.$(`#atAddList button.at-pin[data-pin="${key}"]`);
  const row = (X, n) => [].find.call(X.doc.querySelectorAll('#atAddList [data-addname]'), (e) => e.dataset.addname === n);
  const SV = { status: '1', overtime: 0, content: '[계측 플랫폼 구축] : 6\n- 센서 연동\n\n[현장 점검 앱 2차] : 2\n- 점검표', sentAt: '2026-11-18T09:05:00.000Z' };

  test('(a) 블록 머리 핀: 시간 칸 바로 왼쪽, 켜면 저장에 id, 끄면 빠지고 블록은 그대로, 고친 것으로 보지 않는다', () => {
    const X = boot();
    try {
      open(X);
      const before = blk(X);
      assert.deepStrictEqual(before.map((b) => b.name), ['계측 플랫폼 구축', '현장 점검 앱 2차']);
      const p = headPin(X, 0);
      assert.ok(p && p.tagName === 'BUTTON' && p.dataset.pin === 'c-m', '계측 블록 머리에 핀 단추가 없다');
      assert.ok(p.nextElementSibling === X.$('#atBlocks input[data-bh="0"]') && p.parentElement.classList.contains('at-bhr'), '핀이 시간 칸 바로 왼쪽이 아니다');
      assert.deepStrictEqual([p.getAttribute('aria-pressed'), p.title, p.classList.contains('on'), !!p.querySelector('svg')], ['false', '고정', false, true]);
      p.click();
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-m'] });
      assert.deepStrictEqual([headPin(X, 0).getAttribute('aria-pressed'), headPin(X, 0).title, headPin(X, 0).classList.contains('on')], ['true', '고정 풀기', true]);
      assert.strictEqual(headPin(X, 0), p, '켜면서 블록 목록을 다시 그렸다(필요 없는 다시 그리기)');
      assert.deepStrictEqual(blk(X), before, '블록이 바뀌었다');
      assert.strictEqual(X.ev('atDirty()'), false, '이미 있는 블록의 핀을 켰는데 고친 것으로 본다');
      headPin(X, 0).click();
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: [] }, '끈 핀이 저장에 남았다');
      assert.deepStrictEqual([headPin(X, 0).getAttribute('aria-pressed'), headPin(X, 0).title], ['false', '고정']);
      assert.deepStrictEqual(blk(X), before, '핀을 끄니 블록이 빠졌다');
      //  보내는 중에는 눌러도 바뀌지 않는다
      X.ev('ATE.sending = true; atBlocksRender()');
      assert.strictEqual(headPin(X, 0).disabled, true);
      X.ev("atPinToggle('c-m')");
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: [] }, '보내는 중에 핀이 바뀌었다');
      X.ev('ATE.sending = false; atBlocksRender()');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(b) 추가 메뉴 줄 끝 핀: 블록 없는 과제면 빈 0시간 블록을 과제 순서 자리에, 메뉴는 열린 채, 그 줄 체크, 끄면 블록은 남는다', () => {
    const X = boot();
    try {
      open(X);
      X.$('#atAdd').click();
      assert.ok(X.ev('atAddShown()'));
      const r = row(X, '품질 지표 정비');
      assert.ok(r.parentElement.classList.contains('at-mrow') && r.nextElementSibling === menuPin(X, 'c-q'), '핀이 체크 줄 끝(같은 줄, 체크 줄 밖)에 있지 않다');
      assert.strictEqual(r.getAttribute('aria-checked'), 'false');
      //  메뉴 바깥 닫기는 mousedown 이라, 핀을 누를 때도 같은 순서로 낸다
      menuPin(X, 'c-q').dispatchEvent(new X.w.MouseEvent('mousedown', { bubbles: true }));
      menuPin(X, 'c-q').click();
      assert.ok(X.ev('atAddShown()'), '핀을 누르니 메뉴가 닫혔다');
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-q'] });
      assert.deepStrictEqual(blk(X), [
        { name: '계측 플랫폼 구축', hours: 0, text: X.evJSON('ATE.blocks[0].text') },
        { name: '현장 점검 앱 2차', hours: 0, text: X.evJSON('ATE.blocks[1].text') },
        { name: '품질 지표 정비', hours: 0, text: '' },
      ], '빈 0시간 블록이 과제 순서 자리에 생기지 않았다');
      assert.strictEqual(X.evJSON('ATE.blocks[2].catId'), 'c-q');
      assert.strictEqual(row(X, '품질 지표 정비').getAttribute('aria-checked'), 'true', '핀으로 넣은 과제의 체크가 켜지지 않았다');
      assert.strictEqual(menuPin(X, 'c-q').getAttribute('aria-pressed'), 'true');
      assert.strictEqual(headPin(X, 2).getAttribute('aria-pressed'), 'true', '넣은 블록 머리의 핀이 켜져 있지 않다');
      assert.strictEqual(X.ev('atDirty()'), true, '블록을 넣었는데 고친 것으로 보지 않는다(임시 저장 대상)');
      //  이미 블록이 있는 과제의 메뉴 핀: 블록을 더하지 않는다. 체크 줄도 그대로
      menuPin(X, 'c-m').click();
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차', '품질 지표 정비']);
      assert.deepStrictEqual(pinStore(X).ids.slice().sort(), ['c-m', 'c-q']);
      //  끄면 기억에서만 빠지고 빈 블록과 체크는 남는다
      menuPin(X, 'c-q').click();
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-m'] });
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차', '품질 지표 정비'], '핀을 끄니 블록이 빠졌다');
      assert.strictEqual(row(X, '품질 지표 정비').getAttribute('aria-checked'), 'true');
      assert.ok(X.ev('atAddShown()'));
      //  체크 줄 누르기(블록 빼기)는 핀을 바꾸지 않는다
      row(X, '품질 지표 정비').click();
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차']);
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-m'] });
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(c) 미보고 날 열기: 개인 일정 블록 + 고정 과제 빈 블록, 같은 과제는 한 블록(개인 일정 내용), 과제 순서', () => {
    const X = boot();
    try {
      open(X);
      const cal = blk(X);
      setPins(X, ['c-q', 'c-e', 'c-m']);
      open(X, null, X.ev('addDays(todayYmd(), 1)'));
      open(X);
      assert.deepStrictEqual(blk(X), [cal[0], { name: '교육 자료 정리', hours: 0, text: '' }, cal[1], { name: '품질 지표 정비', hours: 0, text: '' }], '고정 과제가 개인 일정과 합쳐 과제 순서로 깔리지 않았다');
      assert.ok(cal[0].text.includes('센서 연동 검토'), '같은 과제 블록에 개인 일정 내용이 없다');
      assert.deepStrictEqual(X.evJSON('ATE.blocks.map(function(b){ return b.catId; })'), ['c-m', 'c-e', 'c-f', 'c-q']);
      assert.deepStrictEqual([X.ev('atDirty()'), X.$('#atState').textContent, X.ev(`localStorage.getItem('tc_attDraft:me:' + ${JSON.stringify(X.T)})`)], [false, '', null], '처음 상태인데 고친 것이나 임시 저장으로 본다');
      //  개인 일정이 없는 날은 고정 과제 빈 블록만
      open(X, null, X.ev('addDays(todayYmd(), 2)'));
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '교육 자료 정리', '품질 지표 정비']);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(d) 보고한 날과 임시 저장이 있는 날은 열어도 고정 과제 블록이 더해지지 않는다', () => {
    const X = boot();
    try {
      setPins(X, ['c-q', 'c-e']);
      const D = X.ev('addDays(todayYmd(), -1)');
      open(X, SV, D);
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차'], '보고한 날에 고정 과제가 더해졌다');
      assert.deepStrictEqual([X.ev('atDirty()'), X.$('#atState').textContent], [false, '완료']);
      const D2 = X.ev('addDays(todayYmd(), -3)');
      X.ev(`attDraftPut(${JSON.stringify(D2)}, { memo: '', blocks: [{ name: '현장 점검 앱 2차', catId: 'c-f', hours: 1, text: '- 점검' }], status: '1', overtime: 0 })`);
      open(X, null, D2);
      assert.deepStrictEqual(blk(X), [{ name: '현장 점검 앱 2차', hours: 1, text: '- 점검' }], '임시 저장이 있는 날에 고정 과제가 더해졌다');
      assert.strictEqual(X.$('#atState').textContent, '작성 중');
      //  임시 저장이 처음 상태(고정 과제 포함)와 같으면 지금처럼 버린다
      const D3 = X.ev('addDays(todayYmd(), -4)');
      X.ev(`attDraftPut(${JSON.stringify(D3)}, { memo: '', blocks: [{ name: '교육 자료 정리', catId: 'c-e', hours: 0, text: '' }, { name: '품질 지표 정비', catId: 'c-q', hours: 0, text: '' }], status: '1', overtime: 0 })`);
      open(X, null, D3);
      assert.deepStrictEqual([names(X), X.ev(`localStorage.getItem('tc_attDraft:me:' + ${JSON.stringify(D3)})`), X.$('#atState').textContent], [['교육 자료 정리', '품질 지표 정비'], null, '']);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(e) 휴가는 머리와 메뉴에 핀이 없고, 핀이 없는 머리(휴가, 과제 미정)도 같은 자리를 비워 둔다', () => {
    const X = boot();
    try {
      open(X);
      X.ev("atAddPick('휴가')");
      X.ev("ATE.blocks.push({ name: '', catId: null, hours: 0, text: '옛 글', raw: '' }); atBlocksRender()");
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차', '휴가', '']);
      for (const i of [2, 3]) {
        const h = X.$(`#atBlocks .at-blk[data-bi="${i}"] .at-bhr`);
        assert.ok(!h.querySelector('button.at-pin'), i + '번 블록 머리에 핀 단추가 있다');
        const ph = h.firstElementChild;
        assert.ok(ph && ph.tagName === 'SPAN' && ph.classList.contains('at-pin') && ph.classList.contains('ph') && ph.getAttribute('aria-hidden') === 'true', i + '번 블록 머리에 핀 자리가 비어 있지 않다');
        assert.ok(ph.nextElementSibling && ph.nextElementSibling.matches('input[data-bh]'));
      }
      assert.ok(/\.at-pin\.ph\{visibility:hidden\}/.test(app), '빈 핀 자리가 숨김(자리 지킴)이 아니다');
      X.$('#atAdd').click();
      assert.ok(!menuPin(X, 'c-v'), '메뉴의 휴가 줄에 핀이 있다');
      assert.ok(row(X, '휴가').nextElementSibling.classList.contains('ph'), '메뉴의 휴가 줄 끝 자리가 비어 있지 않다');
      assert.strictEqual(X.doc.querySelectorAll('#atAddList button.at-pin').length, 4, '휴가 말고 과제마다 핀이 하나씩이 아니다');
      //  휴가 id 를 저장해 두어도 처음 블록에 더하지 않는다
      X.ev("atPinToggle('c-v')");
      assert.strictEqual(pinStore(X), null, '휴가 핀이 저장되었다');
      setPins(X, ['c-v']);
      open(X, null, X.ev('addDays(todayYmd(), 2)'));
      assert.deepStrictEqual(names(X), [], '휴가가 고정 과제로 더해졌다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(f) 모르는 id 는 읽을 때 버리고 저장은 그대로, 계정마다 따로 기억한다', () => {
    const X = boot();
    try {
      setPins(X, ['c-gone', 'c-q', 42]);
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), ['c-q']);
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-gone', 'c-q', 42] }, '읽기만 했는데 저장을 고쳤다');
      X.ev("localStorage.setItem('tc_attPin:me', '{깨진')");
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), []);
      X.ev("localStorage.setItem('tc_attPin:me', JSON.stringify({ v: 2, ids: ['c-q'] }))");
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), [], '모르는 판(v) 을 읽었다');
      setPins(X, ['c-q']);
      open(X);
      assert.strictEqual(headPin(X, 0).getAttribute('aria-pressed'), 'false');
      //  다른 계정
      X.ev("__bootMeta = { userId: 'u2' }");
      assert.strictEqual(X.ev('atWho()'), 'u2');
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), [], '다른 계정의 고정 과제를 읽었다');
      X.ev("atPinToggle('c-e')");
      assert.deepStrictEqual(pinStore(X, 'tc_attPin:u2'), { v: 1, ids: ['c-e'] });
      assert.deepStrictEqual(pinStore(X), { v: 1, ids: ['c-q'] }, '다른 계정의 저장이 바뀌었다');
      X.ev('__bootMeta = null');
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), ['c-q']);
      //  localStorage 를 못 쓰면 이 창 안 기억으로 이어 간다
      X.ev("window.__ls = Storage.prototype.setItem; Storage.prototype.setItem = function(){ throw new Error('quota'); }");
      X.ev("atPinSave(new Set(['c-f']))");
      X.ev('Storage.prototype.getItem = (function(g){ return function(k){ if(String(k).indexOf("tc_attPin:")===0) throw new Error("blocked"); return g.call(this, k); }; })(Storage.prototype.getItem)');
      assert.deepStrictEqual(X.evJSON('Array.from(atPinLoad())'), ['c-f'], '저장소를 못 쓸 때 창 안 기억으로 이어 가지 않는다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(g) 미보고 날 [작성 취소]: 처음 상태를 그 순간의 고정 과제로 다시 만든다', async () => {
    const X = boot();
    try {
      open(X);
      input(X, '#atBlocks textarea[data-bt="0"]', '- 바꾼 글');
      await tick(1100);
      assert.ok(X.ev(`localStorage.getItem('tc_attDraft:me:' + ${JSON.stringify(X.T)})`));
      setPins(X, ['c-q']);
      X.$('#atCancel').click();
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '현장 점검 앱 2차', '품질 지표 정비'], '작성 취소 뒤 처음 상태에 고정 과제가 없다');
      assert.deepStrictEqual(X.evJSON('ATE.base.blocks.map(function(b){ return b.name; })'), ['계측 플랫폼 구축', '현장 점검 앱 2차', '품질 지표 정비']);
      assert.deepStrictEqual([X.ev('atDirty()'), X.$('#atState').textContent, X.$('#atCancel').disabled], [false, '', true]);
      assert.ok(!blk(X)[0].text.includes('바꾼 글'));
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(h) 빈 고정 블록은 보낼 글과 시간 줄에 들어가지 않는다(항목 12)', () => {
    const X = boot();
    try {
      setPins(X, ['c-q', 'c-e']);
      open(X);
      assert.deepStrictEqual(names(X), ['계측 플랫폼 구축', '교육 자료 정리', '현장 점검 앱 2차', '품질 지표 정비']);
      const text = X.ev('atCompose(ATE.blocks, ATE.memo)');
      assert.ok(text.includes('[계측 플랫폼 구축]') && text.includes('[현장 점검 앱 2차]'), text);
      assert.ok(!text.includes('[품질 지표 정비]') && !text.includes('[교육 자료 정리]'), '빈 고정 블록이 글에 들어갔다: ' + text);
      assert.deepStrictEqual(X.evJSON('atHoursPayload(ATE.blocks).map(function(l){ return l.name; })'), ['계측 플랫폼 구축', '현장 점검 앱 2차']);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(정적) 고정 과제 문구와 기호: title 은 고정, 고정 풀기만, 다른 안내 글 없음', () => {
    const i = app.indexOf("const AT_PIN_PREFIX = 'tc_attPin:';");
    assert.ok(i > 0, 'AT_PIN_PREFIX 가 없다');
    const seg = app.slice(app.indexOf('/* ── 고정 과제(FEEDBACK-1118 항목 11'), app.indexOf('function atPinToggle('));
    assert.ok(!/[—–「」]| · /.test(seg), '고정 과제 코드에 엠 대시, 낫표, 가운데 점 구분자가 있다');
  });
}
