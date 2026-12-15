// 마우스 올림 말풍선 공용 부품과 과제 일정 말풍선(docs/HOVER-TIP.md, 2026-11-30)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 층 하나(#hoverTip, .hover-tip, role tooltip)의 CSS(폭 360px, 높이 창 - 16px, 마우스 안 받음, 넘치면 흐림과 …, 새 hex 없음),
//       근태 일간의 옛 말풍선(#atTip, .at-tip, atShowTip, atMoveTip, atHideTip)이 없고 근태와 과제가 tipBind 를 쓴다,
//       칩, 목록 줄, 메모 표시(.pc-mi)에 title 이 없고 aria-label 은 그대로, 팝오버를 닫으면(다시 그리기, 상세, 등록, 그날 목록) 말풍선도 닫는다.
//   (B) jsdom 공용 부품: 자리(커서 오른쪽 아래 14px, 오른쪽 넘치면 왼쪽으로 뒤집기, 아래 넘치면 위로 당기기, 위 끝 8px),
//       넘치면 .over, 터치 무시(pointerType, hover 없는 기기), 닫는 때(밖으로, 누름, 스크롤 capture, 창 크기, Esc, root 밖), 빈 내용은 안 띄움.
//   (R) jsdom 과제 말풍선 내용: 없는 줄 빠짐, 언제 네 모양(종일, 시각, 여러 날, 달이 다른 여러 날), 반복(그 회차 날짜와 반복 규칙), 관심 과제,
//       참여자 부서별 줄(나 먼저, 내 부서 줄 맨 위, 부서 없음 맨 끝, 빠진 사람 흐림), 부서 하나면 한 줄, 메모와 결과 전부(줄바꿈 유지),
//       글쓴이와 마지막 수정은 없음. 월 칩, 주 칩, 그날 목록 줄에 올리면 뜨고, 다시 그리기와 팝업 열기에 닫힌다.
//   (M) 변이: 위 규칙을 하나씩 깨면 해당 시험이 잡는다.
// 생략 규약: jsdom 이 없으면 (B)(R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
const cssRule = (text, sel) => { const i = text.indexOf('\n' + sel + '{'); if (i < 0) return ''; return text.slice(i + 1, text.indexOf('}', i) + 1); };

// ── (S) 정적 ─────────────────────────────────────────────────────────
function statics(text) {
  const tip = cssRule(text, '.hover-tip');
  assert.ok(tip, '.hover-tip 규칙이 없다');
  for (const d of ['position:fixed', 'max-width:360px', 'max-height:calc(100vh - 16px)', 'overflow:hidden', 'pointer-events:none', 'background:var(--panel)', 'border:1px solid var(--line-2)', 'box-shadow:var(--shadow)', 'font-size:var(--fs-meta)'])
    assert.ok(tip.includes(d), `.hover-tip 에 ${d} 가 없다`);
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(tip), '.hover-tip 에 원색 hex 가 있다');
  const over = cssRule(text, '.hover-tip.over::after');
  assert.ok(over.includes('content:"…"') && over.includes('var(--panel)') && !/#[0-9a-fA-F]{3,6}\b/.test(over), '넘칠 때 아래 흐림과 … 가 없다(또는 원색 hex)');
  for (const old of ['.at-tip', "'atTip'", 'atShowTip', 'atMoveTip', 'atHideTip'])
    assert.ok(!text.includes(old), `근태 옛 말풍선(${old})이 남아 있다`);
  assert.ok(text.includes("tipBind(mo, '.at-day[data-has]', atTipHtml);"), '근태 일간이 공용 말풍선(tipBind)을 쓰지 않는다');
  assert.ok(text.includes("tipBind(v, '.pc-week .pc-ev, .pc-wcells .pc-ev, .pc-pop .pc-dl-row', pcTipHtml);"), '과제 월 칩, 주 칩, 그날 목록 줄에 말풍선을 걸지 않는다');
  const show = extractFunction(text, 'tipShow');
  assert.ok(show.includes("t.id = 'hoverTip'") && show.includes("'hover-tip hidden'") && show.includes("setAttribute('role', 'tooltip')") && show.includes('document.body.appendChild(t)'), '말풍선 층이 body 아래 #hoverTip(role tooltip) 하나가 아니다');
  for (const n of ['pcEvHtml', 'pcDayRowHtml']) {
    const f = extractFunction(text, n);
    assert.ok(!/title="/.test(f), `${n} 에 title 속성이 남아 있다(브라우저 기본 말풍선과 겹친다)`);
    assert.ok(f.includes('aria-label="'), `${n} 의 aria-label 이 없어졌다`);
  }
  const cp = extractFunction(text, 'pcClosePop');
  assert.ok(cp.indexOf('tipHide()') >= 0 && cp.indexOf('tipHide()') < cp.indexOf('if(!P) return false'), 'pcClosePop 이 팝오버가 없어도 말풍선을 닫지 않는다(다시 그리기, 상세, 등록 열기)');
  for (const n of ['atLeaveTab', 'atShowEditor', 'awShowEditor', 'openModal'])
    assert.ok(extractFunction(text, n).includes('tipHide()'), `${n} 이 말풍선을 닫지 않는다`);
  const init = extractFunction(text, 'tipInit');
  assert.ok(init.includes("window.addEventListener('scroll', tipHide, true)"), '스크롤(capture)에 닫지 않는다');
  assert.ok(init.includes("window.addEventListener('resize', tipHide)"), '창 크기 변경에 닫지 않는다');
  assert.ok(/ev\.key === 'Escape'\) tipHide\(\)/.test(init), 'Esc 에 닫지 않는다');
  const tip2 = extractFunction(text, 'pcTipHtml');
  assert.ok(!/createdBy|updatedBy|updatedAt|resultBy|resultAt|<button/.test(tip2), '말풍선에 글쓴이, 마지막 수정, 결과 적은 사람, 버튼이 들어간다');
}
test('(S) 공용 말풍선 CSS, 옛 근태 말풍선 없음, 근태와 과제가 tipBind, 칩과 목록 줄에 title 없음, 닫는 때', () => statics(app));
test('(S) 배포 전 리뷰 P2(2026-11-30): 창이 포커스를 잃으면 닫음, 근태 달력을 다시 그리기 전에 닫음, 끝 시각 없는 시각 일정은 물결 없음', () => {
  assert.ok(/addEventListener\('blur', tipHide\)/.test(extractFunction(app, 'tipInit')), 'tipInit 에 blur 닫기가 없다(Alt+Tab 뒤 말풍선이 남는다)');
  const rm = extractFunction(app, 'atRenderMonth');
  assert.ok(/tipHide\(\);[^\n]*\n\s*box\.innerHTML = html;/.test(rm), 'atRenderMonth 가 칸을 다시 그리기 전에 말풍선을 닫지 않는다');
  assert.ok(extractFunction(app, 'pcTipWhen').includes("(e.endTime ? '~' + e.endTime : '')"), '끝 시각이 없어도 물결을 붙인다');
});
test('(M) 정적 변이: title 되살리기, 마우스 받기, 70vh, pcClosePop 의 tipHide 빼기, 옛 atTip 되살리기를 잡는다', () => {
  const muts = [
    ["const mi = m1 ? '<span class=\"pc-mi\">'", "const mi = m1 ? '<span class=\"pc-mi\" title=\"메모 있음\">'"],
    [" + ' aria-label=\"' + esc(aria) + '\">'\n    + '<span class=\"pc-dl-tt\">'", " + ' title=\"' + esc(tip) + '\" aria-label=\"' + esc(aria) + '\">'\n    + '<span class=\"pc-dl-tt\">'"],
    ['max-height:calc(100vh - 16px);overflow:hidden;', 'max-height:70vh;overflow:hidden;'],
    [';pointer-events:none}\n.hover-tip b', '}\n.hover-tip b'],
    ['  tipHide();   // 화면을 다시 그리거나', '  //'],
    ["t.id = 'hoverTip'", "t.id = 'atTip'"],
  ];
  for (const [a, b] of muts) assert.throws(() => statics(mutate(app, a, b)), undefined, '변이를 잡지 못했다: ' + b.slice(0, 60));
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('hover-tip: jsdom 미설치, 말풍선 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  function fakeClock() {
    let seq = 0, now = 0; const timers = new Map();
    return {
      setTimeout(fn, d, ...args) { const id = ++seq; timers.set(id, { fn, args, at: now + (Number(d) || 0) }); return id; },
      clearTimeout(id) { timers.delete(id); },
      advance(ms) {
        const end = now + ms;
        for (;;) {
          let best = null;
          for (const [id, t] of timers) if (t.at <= end && (best === null || t.at < timers.get(best).at)) best = id;
          if (best === null) { now = end; return; }
          const t = timers.get(best); timers.delete(best); now = t.at;
          try { t.fn(...t.args); } catch (_) { /* 앱의 일 */ }
        }
      },
    };
  }
  const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
  const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const PROJECTS = [{ projectUid: P1, name: '가상 과제 알파', color: '#3e5be0', active: true, writable: true, members: 4 }];
  const WATCH = [{ projectUid: P2, name: '가상 과제 베타', customer: '', status: '', statusId: null, sectionId: 1, hidden: false, members: 3 }];
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const MEM = (loginId, name, o = {}) => Object.assign({ loginId, name, title: '선임', unitName: '개발1팀', inProject: true, sort: 10 }, o);
  const EV = (n, o = {}) => Object.assign({ eventUid: U(n), projectUid: P1, title: '연동 시험 ' + n, startDate: today(), endDate: today(), startTime: null, endTime: null,
    location: '', memo: '', result: '', resultBy: '', resultAt: null, members: [], rowVersion: 3, deleted: false, createdBy: '이담당', updatedBy: '이담당',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', recurFreq: null, recurExcept: [] }, o);

  async function boot(src = app) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.__hoverNone = false;
        win.matchMedia = (q) => ({ matches: /hover: none/.test(q) ? !!win.__hoverNone : false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, clock, posts,
      ev: (code) => w.eval(code),
      el: (id) => doc.getElementById(id),
      q: (s) => doc.querySelector(s), qa: (s) => [...doc.querySelectorAll(s)],
      last: (cmd) => [...posts].reverse().find((p) => p.cmd === cmd && p.reqId),
      async reply(cmd, res) {
        const p = W.last(cmd);
        assert.ok(p, `${cmd} 요청이 나가지 않았다`);
        p.__done = true;
        w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(res) + ')');
        await settle();
      },
      async click(sel) { const e = typeof sel === 'string' ? doc.querySelector(sel) : sel; assert.ok(e, `누를 것(${sel})이 없다`); e.click(); await settle(); clock.advance(150); await settle(); },
      mouse(el, type, x = 100, y = 100, o = {}) { el.dispatchEvent(new w.MouseEvent(type, Object.assign({ bubbles: type !== 'mouseleave', clientX: x, clientY: y }, o))); },
      ptr(el, type, pointerType) { const e = new w.Event(type, { bubbles: true }); Object.defineProperty(e, 'pointerType', { value: pointerType }); el.dispatchEvent(e); },
      tip: () => doc.getElementById('hoverTip'),
      shown: () => { const t = doc.getElementById('hoverTip'); return !!t && !t.classList.contains('hidden'); },
      close: () => { try { w.close(); } catch (_) {} },
    };
    await settle();
    await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
    w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
    await settle(); clock.advance(5); await settle();
    for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
    await settle();
    return W;
  }
  async function withPc(events, fn, { src = app, view = 'month' } = {}) {
    const W = await boot(src);
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: WATCH, max: 50 } });
      const p = W.last('projectCalendarLoad');
      await W.reply('projectCalendarLoad', { ok: true, data: { projects: (p.projectUids || []).map((u) => ({ projectUid: u, writable: u === P1, mine: u === P1 })), events, excluded: [], from: p.from, to: p.to } });
      if (view === 'week') { W.ev("pcSetView('week')"); await settle(); const q = W.last('projectCalendarLoad'); if (q && !q.__done) await W.reply('projectCalendarLoad', { ok: true, data: { projects: (q.projectUids || []).map((u) => ({ projectUid: u, writable: u === P1, mine: u === P1 })), events, excluded: [], from: q.from, to: q.to } }); }
      return await fn(W);
    } finally { W.close(); }
  }

  // ── (B) 공용 부품 ──────────────────────────────────────────────────
  //  jsdom 은 배치를 계산하지 않는다. 층의 크기와 창 크기를 꾸며 넣는다.
  function fakeBox(W, { w = 200, h = 100, sh = null, ch = null } = {}) {
    const t = W.tip();
    Object.defineProperty(t, 'offsetWidth', { configurable: true, get: () => w });
    Object.defineProperty(t, 'offsetHeight', { configurable: true, get: () => h });
    Object.defineProperty(t, 'scrollHeight', { configurable: true, get: () => (sh == null ? h : sh) });
    Object.defineProperty(t, 'clientHeight', { configurable: true, get: () => (ch == null ? h : ch) });
  }
  function setWin(W, iw, ih) {
    Object.defineProperty(W.w, 'innerWidth', { configurable: true, get: () => iw });
    Object.defineProperty(W.w, 'innerHeight', { configurable: true, get: () => ih });
  }
  const pos = (W) => [W.tip().style.left, W.tip().style.top];
  async function placement(src = app) {
    const W = await boot(src);
    try {
      setWin(W, 800, 600);
      W.ev("tipShow({ clientX: 1, clientY: 1 }, '<b>가</b>')");
      assert.ok(W.shown(), '말풍선이 뜨지 않았다');
      assert.strictEqual(W.tip().getAttribute('role'), 'tooltip');
      assert.strictEqual(W.tip().parentNode, W.doc.body, '층이 body 바로 아래가 아니다');
      fakeBox(W);
      W.ev("tipMove({ clientX: 100, clientY: 100 })");
      assert.deepStrictEqual(pos(W), ['114px', '114px'], '커서 오른쪽 아래 14px 이 아니다');
      W.ev("tipMove({ clientX: 700, clientY: 100 })");
      assert.deepStrictEqual(pos(W), ['486px', '114px'], '오른쪽을 넘으면 커서 왼쪽으로 뒤집지 않는다');
      W.ev("tipMove({ clientX: 100, clientY: 550 })");
      assert.deepStrictEqual(pos(W), ['114px', '492px'], '아래를 넘으면 위로 당기지 않는다(창 아래 8px)');
      fakeBox(W, { h: 700 });
      W.ev("tipMove({ clientX: 100, clientY: 300 })");
      assert.strictEqual(pos(W)[1], '8px', '창보다 높으면 위 끝 8px 에 붙지 않는다');
      fakeBox(W, { w: 900 });
      W.ev("tipMove({ clientX: 100, clientY: 100 })");
      assert.strictEqual(pos(W)[0], '8px', '창보다 넓으면 왼쪽 끝 8px 에 붙지 않는다');
      //  넘치면 .over(아래 흐림과 …), 아니면 없다
      fakeBox(W, { h: 584, sh: 1200, ch: 584 });
      W.ev("tipShow({ clientX: 10, clientY: 10 }, '긴 글')");
      assert.ok(W.tip().classList.contains('over'), '창보다 긴 글에 .over 가 없다');
      fakeBox(W, { h: 100 });
      W.ev("tipShow({ clientX: 10, clientY: 10 }, '짧은 글')");
      assert.ok(!W.tip().classList.contains('over'), '짧은 글에 .over 가 남았다');
      //  빈 내용, 터치는 띄우지 않는다
      W.ev("tipShow({ clientX: 10, clientY: 10 }, '')");
      assert.ok(!W.shown(), '빈 내용에 말풍선이 떴다');
      W.ev("tipShow({ clientX: 10, clientY: 10, pointerType: 'touch' }, '가')");
      assert.ok(!W.shown(), '터치(pointerType)에 말풍선이 떴다');
      W.w.__hoverNone = true;
      W.ev("tipShow({ clientX: 10, clientY: 10, pointerType: 'mouse' }, '가')");
      assert.ok(W.shown(), '(hover: none) 을 보고하는 WebView2 에서 마우스 말풍선이 막혔다');
    } finally { W.close(); }
  }
  test('(B) 자리: 오른쪽 아래 14px, 오른쪽 넘치면 뒤집기, 아래 넘치면 당기기, 위와 왼쪽 끝 8px, 넘치면 .over, 빈 내용과 터치는 안 띄움', () => placement());

  async function closing(src = app) {
    const W = await boot(src);
    try {
      W.ev(`(() => { const r = document.createElement('div'); r.id = 'tr'; r.innerHTML = '<span class="x" id="x1">가<i id="x1i">안</i></span><span class="x" id="x2" data-empty="1">나</span><span id="y">다</span>'; document.body.appendChild(r);
        tipBind(r, '.x', el => el.dataset.empty ? '' : '말풍선 ' + el.id); })()`);
      const x1 = W.el('x1'), x1i = W.el('x1i'), x2 = W.el('x2'), y = W.el('y'), root = W.el('tr');
      const show = () => { W.mouse(x1, 'mouseover', 50, 60); assert.ok(W.shown() && W.tip().textContent === '말풍선 x1', '올렸는데 뜨지 않았다'); };
      show();
      assert.deepStrictEqual(pos(W), ['64px', '74px']);
      W.mouse(x1i, 'mouseover', 52, 61);
      assert.ok(W.shown(), '같은 요소 안의 자식으로 옮기면 닫힌다');
      W.mouse(root, 'mousemove', 70, 80);
      assert.deepStrictEqual(pos(W), ['84px', '94px'], 'mousemove 로 따라가지 않는다');
      W.mouse(y, 'mouseover');
      assert.ok(!W.shown(), '요소 밖(root 의 다른 곳)으로 나가도 닫히지 않는다');
      W.mouse(x2, 'mouseover');
      assert.ok(!W.shown(), '빈 내용에 말풍선이 떴다');
      show(); W.mouse(root, 'mouseleave');
      assert.ok(!W.shown(), 'root 밖으로 나가도 닫히지 않는다');
      show(); W.ptr(x1, 'pointerdown', 'mouse');
      assert.ok(!W.shown(), '누름(pointerdown)에 닫히지 않는다');
      show(); W.el('y').dispatchEvent(new W.w.Event('scroll', { bubbles: false }));
      assert.ok(!W.shown(), '다른 요소의 스크롤(capture)에 닫히지 않는다');
      show(); W.w.dispatchEvent(new W.w.Event('resize'));
      assert.ok(!W.shown(), '창 크기 변경에 닫히지 않는다');
      show(); W.doc.body.dispatchEvent(new W.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.ok(!W.shown(), 'Esc 에 닫히지 않는다');
      //  터치로 생긴 mouseover 는 띄우지 않는다. 마우스로 돌아오면 다시 뜬다
      W.ptr(x1, 'pointerover', 'touch'); W.mouse(x1, 'mouseover');
      assert.ok(!W.shown(), '터치로 생긴 mouseover 에 말풍선이 떴다');
      W.ptr(x1, 'pointerover', 'mouse'); show();
    } finally { W.close(); }
  }
  test('(B) 닫는 때: 요소 밖, root 밖, 누름, 스크롤(capture), 창 크기, Esc. 같은 요소 안에서는 따라가기, 빈 내용과 터치는 안 띄움', () => closing());

  // ── (R) 과제 말풍선 내용 ──────────────────────────────────────────
  //  칩 대신 같은 data-ev, data-occ 를 가진 가짜 요소로 내용 만들기를 부르고, 나온 HTML 을 문서 조각으로 읽는다.
  function tipOf(W, uid, occ = '') {
    const html = W.ev(`pcTipHtml(${JSON.stringify({ dataset: { ev: uid, occ } })})`);
    const d = W.doc.createElement('div'); d.innerHTML = html; return d;
  }
  const rows = (d) => [...d.querySelectorAll('.ht-row:not(.ht-mr)')].map((r) => r.textContent);
  const when = (d) => (rows(d).find((r) => r.startsWith('언제 ')) || '').slice(3);
  const EVS = [
    EV(1, { startDate: '2026-11-24', endDate: '2026-11-24' }),
    EV(2, { title: '아주 긴 제목 '.repeat(20).trim(), startDate: '2026-11-24', endDate: '2026-11-24', startTime: '10:00', endTime: '11:30', location: '3층 회의실', memo: '첫 줄\n둘째 줄\n\n넷째 줄', result: '끝남\n다음 주 이어서' }),
    EV(3, { startDate: '2026-11-25', endDate: '2026-11-26' }),
    EV(4, { startDate: '2026-11-30', endDate: '2026-12-02' }),
    EV(5, { startDate: '2026-11-24', endDate: '2026-11-24', recurFreq: 'weekly' }),
    EV(6, { projectUid: P2, startDate: '2026-11-24', endDate: '2026-11-24' }),
    EV(7, { startDate: '2026-11-24', endDate: '2026-11-24', members: [MEM('p1', '박시험'), MEM('z9', '무소속', { unitName: '' }), MEM('c2', '최설계', { unitName: '개발2팀' }),
      MEM('k1', '김연구', { unitName: '개발2팀', sort: 50 }), MEM('n2', '노회로', { inProject: false })] }),
    EV(8, { startDate: '2026-11-24', endDate: '2026-11-24', members: [MEM('p1', '박시험'), MEM('k1', '김연구')] }),
    EV(9, { startDate: '2026-11-24', endDate: '2026-11-24', memo: '  \n ', members: [MEM('z9', '무소속', { unitName: '' }), MEM('p1', '박시험'), MEM('c2', '최설계', { unitName: '개발2팀' })] }),
    EV(10, { startDate: '2026-11-24', endDate: '2026-11-24', members: [MEM('a1', '안설계', { unitName: '' }), MEM('b1', '배시험', { unitName: '' })] }),
  ];
  async function content(src = app) {
    return withPc(EVS, async (W) => {
      //  없는 줄은 줄째 빠진다
      const a = tipOf(W, U(1));
      assert.strictEqual(a.querySelector('.ht-proj').textContent, '가상 과제 알파', '과제 줄이 이름뿐이 아니다(내 과제에 관심 과제 표시)');
      assert.ok(a.querySelector('.ht-proj .pc-dot') && !a.querySelector('.ht-proj .pc-ring'), '과제 줄에 색 점이 없다');
      assert.strictEqual(a.querySelector('.ht-title').textContent, '연동 시험 1');
      assert.deepStrictEqual(rows(a), ['언제 11월 24일 (화), 종일'], '빈 장소, 참여자 줄이 빠지지 않았다(또는 종일 모양이 다르다)');
      assert.ok(!a.querySelector('.ht-sec'), '메모와 결과가 없는데 구분선이 있다');
      assert.ok(!/이담당|글쓴이|마지막 수정/.test(a.textContent), '글쓴이나 마지막 수정이 들어갔다');
      //  시각, 장소, 메모와 결과 전부(줄바꿈 유지), 제목은 자르지 않는다
      const b = tipOf(W, U(2));
      assert.strictEqual(b.querySelector('.ht-title').textContent, '아주 긴 제목 '.repeat(20).trim(), '제목을 잘랐다');
      assert.deepStrictEqual(rows(b), ['언제 11월 24일 (화) 10:00~11:30', '장소 3층 회의실']);
      const txt = [...b.querySelectorAll('.ht-sec .ht-txt')].map((x) => x.textContent);
      assert.deepStrictEqual(txt, ['첫 줄\n둘째 줄\n\n넷째 줄', '끝남\n다음 주 이어서'], '메모와 결과를 전부(줄바꿈 그대로) 쓰지 않는다');
      assert.deepStrictEqual([...b.querySelectorAll('.ht-sec .ht-k')].map((x) => x.textContent), ['메모', '결과']);
      //  여러 날: 같은 달, 다른 달
      assert.strictEqual(when(tipOf(W, U(3))), '11월 25일 (수) ~ 26일 (목), 2일');
      assert.strictEqual(when(tipOf(W, U(4))), '11월 30일 (월) ~ 12월 2일 (수), 3일');
      //  반복: 그 회차 날짜와 반복 규칙. 회차가 없으면 시작일
      assert.strictEqual(when(tipOf(W, U(5), '2026-12-08')), '12월 8일 (화), 종일, 매주 화요일');
      assert.strictEqual(when(tipOf(W, U(5))), '11월 24일 (화), 종일, 매주 화요일');
      //  관심 과제
      const f = tipOf(W, U(6));
      assert.strictEqual(f.querySelector('.ht-proj').textContent, '가상 과제 베타관심 과제');
      assert.ok(f.querySelector('.ht-proj .pc-ring'), '관심 과제 점이 빈 동그라미가 아니다');
      //  참여자 부서별 줄: 내 부서 줄 맨 위, 나 먼저 굵게, 부서가 처음 나온 순, 부서 없음 맨 끝, 빠진 사람 흐림
      const g = tipOf(W, U(7));
      assert.deepStrictEqual(rows(g).slice(1), ['참여자 5명'], '참여자 머리 줄이 다르다');
      assert.deepStrictEqual([...g.querySelectorAll('.ht-unit')].map((x) => x.textContent), ['개발2팀 2 김연구, 최설계', '개발1팀 2 박시험, 노회로', '부서 없음 1 무소속'], '부서별 줄의 순서나 내용이 다르다');
      assert.deepStrictEqual([...g.querySelectorAll('.ht-me')].map((x) => x.textContent), ['김연구'], '나만 굵게가 아니다');
      assert.deepStrictEqual([...g.querySelectorAll('.ht-gone')].map((x) => x.textContent), ['노회로'], '과제에서 빠진 사람만 흐리게가 아니다');
      //  부서 하나: 부서 이름 없이 한 줄, 나 먼저
      const h = tipOf(W, U(8));
      assert.deepStrictEqual(rows(h).slice(1), ['참여자 2명: 김연구, 박시험']);
      assert.ok(!h.querySelector('.ht-unit'), '부서가 하나인데 부서별 줄이 있다');
      //  내가 없으면 처음 나온 순, 부서 없음은 처음 나와도 맨 끝. 공백뿐인 메모는 없음
      const i = tipOf(W, U(9));
      assert.deepStrictEqual([...i.querySelectorAll('.ht-unit')].map((x) => x.textContent), ['개발1팀 1 박시험', '개발2팀 1 최설계', '부서 없음 1 무소속']);
      assert.ok(!i.querySelector('.ht-sec') && !i.querySelector('.ht-me'), '공백뿐인 메모에 구분선이 있거나 참여자가 아닌 내가 굵다');
      //  모두 부서 없음이면 부서가 하나인 것과 같다
      assert.deepStrictEqual(rows(tipOf(W, U(10))).slice(1), ['참여자 2명: 안설계, 배시험']);
      //  없는 일정은 띄우지 않는다
      assert.strictEqual(W.ev(`pcTipHtml({ dataset: { ev: 'nope', occ: '' } })`), '');
    }, { src });
  }
  test('(R) 과제 말풍선 내용: 없는 줄 빠짐, 언제 네 모양과 반복, 관심 과제, 부서별 줄(나 먼저, 부서 없음, 빠진 사람), 부서 하나, 메모와 결과 전부', () => content());

  const TD = EVS.length;   // 오늘 일정의 번호 시작
  const LIVE = [EV(TD + 1, { title: '오늘 회의', memo: '메모 있음 표시', members: [MEM('k1', '김연구'), MEM('p1', '박시험')] }), EV(TD + 2, { title: '오늘 점검', startTime: '14:00', endTime: '15:00' })];
  async function live(src = app, view = 'month') {
    return withPc(LIVE, async (W) => {
      const sel = view === 'week' ? '#pcView .pc-wcells .pc-ev' : '#pcView .pc-week .pc-ev';
      const chip = W.q(`${sel}[data-ev="${U(TD + 1)}"]`);
      assert.ok(chip, `${view} 화면에 칩이 없다`);
      assert.ok(!chip.hasAttribute('title') && chip.getAttribute('aria-label'), '칩에 title 이 있거나 aria-label 이 없다');
      const mi = chip.querySelector('.pc-mi');
      assert.ok(mi && !mi.hasAttribute('title'), '메모 표시(.pc-mi)에 title 이 있다');
      W.mouse(chip.querySelector('.pc-t') || chip, 'mouseover', 40, 40);
      assert.ok(W.shown(), `${view} 칩에 올려도 말풍선이 뜨지 않았다`);
      assert.ok(W.tip().textContent.includes('오늘 회의') && W.tip().textContent.includes('참여자 2명: 김연구, 박시험'), '칩 말풍선 내용이 다르다: ' + W.tip().textContent);
      //  다시 그리면 닫힌다
      W.ev('pcRender()');
      assert.ok(!W.shown(), '화면을 다시 그려도 말풍선이 남았다');
      //  칩을 누르면 그 일정의 상세 창이 열리며 닫힌다(2026-11-30, docs/PC-CHIP-DETAIL.md)
      const chip2 = W.q(`${sel}[data-ev="${U(TD + 1)}"]`);
      W.mouse(chip2, 'mouseover', 40, 40);
      assert.ok(W.shown());
      await W.click(chip2);
      assert.ok(!W.el('pcDetailModal').classList.contains('hidden') && !W.q('#pcPop'), '칩을 눌렀는데 상세 창이 아니다');
      assert.ok(!W.shown(), '칩을 눌러 상세 창을 열어도 말풍선이 남았다');
      W.ev("closeModal('#pcDetailModal')"); W.clock.advance(500); await settle();
      //  날짜 칸을 누르면 그날 목록이 열리며 닫힌다. 목록 줄에도 뜬다
      const cell = W.q(`#pcView ${view === 'week' ? '.pc-wday' : '.pc-day'}[data-date="${W.ev('todayYmd()')}"]`);
      W.mouse(W.q(`${sel}[data-ev="${U(TD + 1)}"]`), 'mouseover', 40, 40);
      assert.ok(W.shown());
      await W.click(cell);
      assert.ok(W.q('#pcPop'), '그날 일정 목록이 열리지 않았다');
      assert.ok(!W.shown(), '그날 목록을 열어도 말풍선이 남았다');
      const row = W.q(`#pcPop .pc-dl-row[data-ev="${U(TD + 2)}"]`);
      assert.ok(row && !row.hasAttribute('title') && /가상 과제 알파, 14:00 ~ 15:00, 오늘 점검/.test(row.getAttribute('aria-label')), '목록 줄에 title 이 있거나 aria-label 이 바뀌었다');
      W.mouse(row, 'mouseover', 60, 60);
      assert.ok(W.shown() && W.tip().textContent.includes('오늘 점검'), '그날 목록 줄에 올려도 말풍선이 뜨지 않았다');
      assert.ok(W.tip().querySelector('.ht-row') && /\d{2}:\d{2}~\d{2}:\d{2}$/.test(W.tip().querySelector('.ht-row').textContent), '목록 줄 말풍선에 시각이 없다');
      //  목록 머리(줄이 아닌 곳)로 옮기면 닫힌다
      W.mouse(W.q('#pcPop .pc-pop-top'), 'mouseover');
      assert.ok(!W.shown(), '목록 줄 밖으로 옮겨도 닫히지 않았다');
      //  상세 창을 열면 닫히고, 상세 창 안에서는 띄우지 않는다
      W.mouse(W.q(`#pcPop .pc-dl-row[data-ev="${U(TD + 1)}"]`), 'mouseover');
      assert.ok(W.shown());
      await W.click(`#pcPop .pc-dl-row[data-ev="${U(TD + 1)}"]`);
      assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), '상세 창이 열리지 않았다');
      assert.ok(!W.shown(), '상세 창을 열어도 말풍선이 남았다');
      W.mouse(W.q('#pcDetailBody .pcd-title'), 'mouseover');
      assert.ok(!W.shown(), '상세 창 안에서 말풍선이 떴다');
    }, { src, view });
  }
  test('(R) 월 칩: title 없음, 올리면 말풍선, 다시 그리기와 그날 목록 열기에 닫힘, 목록 줄에도 뜸, 상세 창에서는 안 뜸', () => live(app, 'month'));
  test('(R) 주 칩: 올리면 말풍선, 같은 규칙', () => live(app, 'week'));

  // ── (M) 변이 ────────────────────────────────────────────────────────
  test('(M) 변이: 뒤집기 빼기, 터치 거르기 빼기, 스크롤 닫기 빼기를 공용 부품 시험이 잡는다', async () => {
    await assert.rejects(() => placement(mutate(app, 'if(x + w > innerWidth - 8) x = Math.max(8, ev.clientX - w - 14);\n  if(y + h > innerHeight - 8)', 'if(y + h > innerHeight - 8)')), /뒤집지 않는다/);
    await assert.rejects(() => placement(mutate(app, "return (!!ev && ev.pointerType === 'touch') || TIP.pt === 'touch';", 'return false;')), /터치/);
    await assert.rejects(() => placement(mutate(app, "if(t.scrollHeight > t.clientHeight + 1) t.classList.add('over');", '')), /\.over/);
    await assert.rejects(() => closing(mutate(app, "window.addEventListener('scroll', tipHide, true);", '')), /스크롤/);
    await assert.rejects(() => closing(mutate(app, "root.addEventListener('mouseleave', () => { if(TIP.root === root) tipHide(); });", '')), /root 밖/);
  });
  test('(M) 변이: 종일 빼기, 나 먼저 빼기, 빠진 사람 흐림 빼기, 부서 없음 맨 끝 빼기를 내용 시험이 잡는다', async () => {
    await assert.rejects(() => content(mutate(app, ": ', 종일')", ": '')")), /종일|11월/);
    await assert.rejects(() => content(mutate(app, 'if(myUnit != null) units.unshift(myUnit);', 'if(myUnit != null) units.push(myUnit);')), /부서별 줄/);
    await assert.rejects(() => content(mutate(app, "m.inProject === false ? 'ht-gone' : ''", "''")), /빠진 사람/);
    await assert.rejects(() => content(mutate(app, "const units = order.filter(u => u !== '' && u !== myUnit);", "const units = order.filter(u => u !== myUnit);")), /부서별 줄|Expected|deepStrictEqual/);
  });
  test('(M) 변이: pcClosePop 의 말풍선 닫기를 빼면 다시 그리기 시험이 잡는다', async () => {
    await assert.rejects(() => live(mutate(app, '  tipHide();   // 화면을 다시 그리거나', '  //'), 'month'), /남았다/);
  });
}
