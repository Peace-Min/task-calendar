// 과제 일정 칩을 누르면 바로 상세 창(docs/PC-CHIP-DETAIL.md, 2026-11-30)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: pcOnViewClick 의 칩 갈래가 누른 칸 날짜를 고르고(pcSelectDate(pcClickedDate)) 그 일정(회차)의 상세 창(pcOpenDetail(uid, occ))을 연다.
//       칩은 button 이라 Enter, Space 도 같은 누름이다. 날짜 칸, +n 갈래는 그날 목록 그대로. 다시 읽기 뒤 목록 다시 열기(pcReopenDay)는 그대로.
//   (R) jsdom: 월 칩(하루, 시간), 여러 날 막대, 반복 회차 칩, 관심 과제 칩, 읽기 전용 과제 칩, 주 화면 칩을 누르면 #pcDetailModal 이 그 일정(과 회차)으로 열리고
//       그날 목록(.pc-pop)은 열리지 않는다. 고른 날짜(PCAL.anchor)는 누른 칸. 날짜 칸 빈 곳과 +n 은 그날 목록. 좁은 창(760px 이하)도 같다.
//       칩에 말풍선이 떠 있으면 누를 때 닫힌다.
//   (M) 변이: 칩 갈래를 그날 목록으로 되돌리거나, occ 를 빼거나, 날짜 고르기를 빼면 위 시험이 잡는다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}

// ── (S) 정적 ─────────────────────────────────────────────────────────
function statics(text) {
  const click = extractFunction(text, 'pcOnViewClick');
  const m = /if\(bar\)\{([\s\S]*?)\n  \}/.exec(click);
  assert.ok(m, 'pcOnViewClick 에 칩(.pc-ev[data-ev]) 갈래가 없다');
  assert.ok(/pcSelectDate\(pcClickedDate\(bar, ev\)\)/.test(m[1]), '칩을 누르면 누른 칸 날짜를 고르지 않는다');
  assert.ok(/pcOpenDetail\(bar\.dataset\.ev, bar\.dataset\.occ\)/.test(m[1]), '칩을 누르면 그 일정(회차)의 상세 창을 열지 않는다');
  assert.ok(!/pcOpenDayList/.test(m[1]), '칩을 누르면 그날 목록을 연다(2026-10-23 규칙이 남았다)');
  assert.ok(/if\(more\)\{ pcSelectDate\(more\.dataset\.more\); pcOpenDayList\(more\.dataset\.more, more\); return; \}/.test(click), '+n 이 그날 목록이 아니다');
  assert.ok(/if\(day\)\{ const ds = day\.dataset\.date; pcSelectDate\(ds\); pcOpenDayList\(ds, day, \{ projectUid: rowProj \}\); return; \}/.test(click), '날짜 칸이 그날 목록이 아니다');
  //  칩은 button 이라 Enter 와 Space 를 브라우저가 누름으로 바꾼다(따로 키 처리가 없어도 상세 창).
  const ev = extractFunction(text, 'pcEvHtml');
  assert.ok((ev.match(/'<button type="button" class="' \+ cls \+ '" ' \+ data/g) || []).length >= 2, '월, 주 칩이 button 이 아니다(Enter, Space 로 상세 창을 열 수 없다)');
  //  다시 읽기 뒤 목록 다시 열기는 날짜와 과제 힌트, 스크롤 자리를 들고 간다(칩의 hit 는 없어졌다).
  assert.ok(/PCAL\.pop\.day = \{ ds, projectUid: o\.projectUid \|\| '', top: 0 \}/.test(extractFunction(text, 'pcOpenDayList')), '그날 목록이 다시 열 자리(날짜, 과제 힌트, 스크롤)를 기억하지 않는다');
  assert.ok(/pcOpenDayList\(k\.ds, cell, \{ projectUid: k\.projectUid, top: k\.top \}\)/.test(extractFunction(text, 'pcReopenDay')), 'pcReopenDay 가 목록을 같은 자리로 다시 열지 않는다');
}
test('(S) 칩은 누른 칸 날짜를 고르고 상세 창(회차), 날짜 칸과 +n 은 그날 목록, 칩은 button, 목록 다시 열기 그대로', () => statics(app));
test('(M) 정적 변이: 칩을 목록으로, occ 빼기, 날짜 고르기 빼기를 잡는다', () => {
  for (const [a, b] of [
    ['pcOpenDetail(bar.dataset.ev, bar.dataset.occ);', 'pcOpenDayList(PCAL.anchor, bar, { projectUid: rowProj });'],
    ['pcOpenDetail(bar.dataset.ev, bar.dataset.occ);', 'pcOpenDetail(bar.dataset.ev);'],
    ['pcSelectDate(pcClickedDate(bar, ev));', ''],
  ]) assert.throws(() => statics(mutate(app, a, b)), undefined, '변이를 잡지 못했다: ' + b.slice(0, 60));
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('pc-chip-detail: jsdom 미설치, 칩 누름 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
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
  //  과제 이름은 지어낸 것이다.
  const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222', P3 = '33333333-3333-4333-8333-333333333333';
  const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const PROJECTS = [
    { projectUid: P1, name: '가상 과제 알파', color: '#3e5be0', active: true, writable: true, members: 4 },
    { projectUid: P3, name: '가상 과제 감마', color: '#2f9e6b', active: true, writable: true, members: 2 },
  ];
  const WATCH = [{ projectUid: P2, name: '가상 과제 베타', customer: '', status: '', statusId: null, sectionId: 1, hidden: false, members: 3 }];
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  이번 달의 날짜(월 화면에 늘 보인다). jsdom 은 칸 높이가 0 이라 한 칸에 칩 하나만 그리므로 일정마다 날을 나눈다.
  const D = (day) => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; };
  const EV = (n, o = {}) => Object.assign({ eventUid: U(n), projectUid: P1, title: '칩 시험 ' + n, startDate: D(14), endDate: D(14), startTime: null, endTime: null,
    location: '', memo: '', result: '', resultBy: '', resultAt: null, members: [], rowVersion: 3, deleted: false, createdBy: '이담당', updatedBy: '이담당',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', recurFreq: null, recurExcept: [] }, o);
  //  1 하루 시간 일정(14일), 2 여러 날 막대(10~12일), 3 반복(매주, 2일 시작이라 9, 16, 23일 회차), 4 관심 과제(20일), 5 읽기 전용 과제(18일),
  //  6과 7 같은 날 둘(25일, 하나는 "+n" 으로 접힌다).
  const EVS = [
    EV(1, { title: '하루 회의', startTime: '09:00', endTime: '10:00' }),
    EV(2, { title: '사흘 출장', startDate: D(10), endDate: D(12) }),
    EV(3, { title: '주간 점검', startDate: D(2), endDate: D(2), recurFreq: 'weekly' }),
    EV(4, { projectUid: P2, title: '관심 일정', startDate: D(20), endDate: D(20) }),
    EV(5, { projectUid: P3, title: '읽기 전용 일정', startDate: D(18), endDate: D(18) }),
    EV(6, { title: '같은 날 하나', startDate: D(25), endDate: D(25) }),
    EV(7, { title: '같은 날 둘', startDate: D(25), endDate: D(25) }),
  ];

  async function boot(src = app) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.__narrow = false;
        win.matchMedia = (q) => ({ matches: /max-width:\s*760px/.test(q) ? !!win.__narrow : false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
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
      mouse(el, type, x = 40, y = 40) { el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, clientX: x, clientY: y })); },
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
  const loadReply = (W, events) => {
    const q = W.last('projectCalendarLoad');
    if (!q || q.__done) return Promise.resolve();
    return W.reply('projectCalendarLoad', { ok: true, data: { projects: (q.projectUids || []).map((u) => ({ projectUid: u, writable: u === P1, mine: u !== P2 })), events, excluded: [], from: q.from, to: q.to } });
  };
  async function withPc(fn, src = app) {
    const W = await boot(src);
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: WATCH, max: 50 } });
      await loadReply(W, EVS);
      return await fn(W);
    } finally { W.close(); }
  }
  const chip = (W, uid, occ, scope = '.pc-week') => {
    const c = W.q(`#pcView ${scope} .pc-ev[data-ev="${uid}"]${occ ? `[data-occ="${occ}"]` : ''}`);
    assert.ok(c, `시험 준비: 칩(${uid}${occ ? ' ' + occ : ''})이 달력에 없다`);
    return c;
  };
  //  칩을 누른 뒤: 그날 목록 없이 그 일정(과 회차)의 상세 창, 고른 날짜. 확인 뒤 상세 창을 닫는다.
  async function detailOpened(W, what, uid, { occ = '', anchor } = {}) {
    assert.ok(!W.q('#pcView .pc-pop .pc-dl') && !W.el('pcPop'), `${what}: 칩을 눌렀는데 그날 일정 목록이 열렸다`);
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), `${what}: 칩을 눌렀는데 상세 창(#pcDetailModal)이 열리지 않았다`);
    assert.strictEqual(W.ev('PCAL.detail'), uid, `${what}: 상세 창이 누른 일정이 아니다`);
    assert.strictEqual(W.ev('PCAL.detailOcc'), occ, `${what}: 상세 창의 반복 회차가 누른 칩의 회차가 아니다`);
    if (anchor) assert.strictEqual(W.ev('PCAL.anchor'), anchor, `${what}: 고른 날짜가 누른 칸(${anchor})이 아니다`);
    W.ev("closeModal('#pcDetailModal')"); W.clock.advance(500); await settle();
  }
  async function listOpened(W, what, ds) {
    const pop = W.el('pcPop');
    assert.ok(pop && pop.querySelector('.pc-pop-title') && /일정 목록$/.test(pop.getAttribute('aria-label') || ''), `${what}: 그날 일정 목록이 열리지 않았다`);
    assert.strictEqual(pop.querySelector('.pc-pop-title').textContent, W.ev(`pcMd(${JSON.stringify(ds)})`), `${what}: 목록의 날짜가 누른 날짜가 아니다`);
    assert.ok(W.el('pcDetailModal').classList.contains('hidden'), `${what}: 상세 창이 열렸다`);
    assert.strictEqual(W.ev('PCAL.anchor'), ds, `${what}: 고른 날짜가 누른 칸이 아니다`);
    W.ev('pcEscape()'); await settle();
  }

  //  월 화면: 하루 칩, 여러 날 막대, 반복 회차, 관심 과제, 읽기 전용 과제, 그리고 날짜 칸과 +n.
  async function month(W) {
    //  말풍선이 떠 있는 칩을 누르면 말풍선이 닫힌다.
    const c1 = chip(W, U(1));
    W.mouse(c1.querySelector('.pc-t') || c1, 'mouseover');
    assert.ok(W.shown(), '시험 준비: 칩에 올렸는데 말풍선이 뜨지 않았다');
    await W.click(c1);
    assert.ok(!W.shown(), '칩을 눌러 상세 창을 열어도 말풍선이 남았다');
    await detailOpened(W, '월 하루 칩', U(1), { anchor: D(14) });
    //  여러 날 막대: 좌표 없는 누름은 그 주 조각의 첫 칸(pcClickedDate). 시작일 10일의 칸이 그 주에 있으면 10일.
    const c2 = chip(W, U(2));
    const want2 = W.ev(`addDays(${JSON.stringify(c2.closest('[data-from]').dataset.from)}, ${Number(c2.dataset.c0)})`);
    await W.click(c2);
    await detailOpened(W, '여러 날 막대', U(2), { anchor: want2 });
    //  반복: 16일 회차 칩을 누르면 그 회차(시작일 2일이 아니다)로 연다.
    await W.click(chip(W, U(3), D(16)));
    await detailOpened(W, '반복 회차 칩', U(3), { occ: D(16), anchor: D(16) });
    //  관심 과제와 읽기 전용 과제의 칩도 상세 창(읽기 전용으로 그리는 것은 상세 창의 일).
    await W.click(chip(W, U(4)));
    await detailOpened(W, '관심 과제 칩', U(4), { anchor: D(20) });
    await W.click(chip(W, U(5)));
    await detailOpened(W, '읽기 전용 과제 칩', U(5), { anchor: D(18) });
    //  날짜 칸 빈 곳, 날짜 숫자, +n 은 그날 목록 그대로.
    await W.click(`#pcView .pc-day[data-date="${D(14)}"]`);
    await listOpened(W, '날짜 칸', D(14));
    await W.click(`#pcView .pc-day[data-date="${D(18)}"] .num`);
    await listOpened(W, '날짜 숫자', D(18));
    const more = W.q(`#pcView .pc-more[data-more="${D(25)}"]`);
    assert.ok(more, '시험 준비: 25일에 "+n" 이 없다');
    await W.click(more);
    await listOpened(W, '+n', D(25));
  }
  test('(R) 월 화면: 하루 칩, 여러 날 막대, 반복 회차, 관심 과제, 읽기 전용 칩은 그 일정 상세 창(목록 없음, 고른 날짜는 누른 칸), 날짜 칸과 +n 은 그날 목록, 말풍선은 닫힘', () => withPc(month));

  //  주 화면(과제 행): 칩은 상세 창, 칸은 그날 목록.
  async function week(W) {
    W.ev(`pcSelectDate(${JSON.stringify(D(14))}); pcSetView('week')`); await settle();
    await loadReply(W, EVS);
    const c1 = chip(W, U(1), '', '.pc-wcells');
    await W.click(c1);
    await detailOpened(W, '주 칩', U(1), { anchor: D(14) });
    //  반복 회차가 이 주에 있으면 그 회차로 연다.
    const rc = W.q(`#pcView .pc-wcells .pc-ev[data-ev="${U(3)}"]`);
    if (rc) { const occ = rc.dataset.occ; await W.click(rc); await detailOpened(W, '주 반복 회차 칩', U(3), { occ, anchor: occ }); }
    await W.click(`#pcView .pc-wcells[data-proj="${P1}"] .pc-wday[data-date="${D(14)}"]`);
    await listOpened(W, '주 칸', D(14));
  }
  test('(R) 주 화면: 과제 행 칩은 그 일정 상세 창(반복은 회차), 칸은 그날 목록', () => withPc(week));

  //  좁은 창(760px 이하, 그날 목록이 아래 시트)도 칩은 상세 창이다.
  async function narrow(W) {
    W.w.__narrow = true;
    await W.click(chip(W, U(1)));
    await detailOpened(W, '좁은 창 칩', U(1), { anchor: D(14) });
    await W.click(`#pcView .pc-day[data-date="${D(14)}"]`);
    await listOpened(W, '좁은 창 날짜 칸', D(14));
  }
  test('(R) 좁은 창(760px 이하)도 칩은 상세 창, 날짜 칸은 그날 목록', () => withPc(narrow));

  // ── (M) 변이 ────────────────────────────────────────────────────────
  test('(M) 변이: 칩 갈래를 그날 목록으로 되돌리면(2026-10-23 규칙) 월, 주 시험이 잡는다', async () => {
    const bad = mutate(app, 'pcOpenDetail(bar.dataset.ev, bar.dataset.occ);', 'pcOpenDayList(PCAL.anchor, bar, { projectUid: rowProj });');
    await assert.rejects(() => withPc(month, bad), /그날 일정 목록이 열렸다/);
    await assert.rejects(() => withPc(week, bad), /그날 일정 목록이 열렸다/);
  });
  test('(M) 변이: occ 를 빼면 반복 회차 단언이 잡는다', async () => {
    const bad = mutate(app, 'pcOpenDetail(bar.dataset.ev, bar.dataset.occ);', 'pcOpenDetail(bar.dataset.ev);');
    await assert.rejects(() => withPc(month, bad), /반복 회차/);
  });
  test('(M) 변이: 누른 칸 날짜 고르기를 빼면 고른 날짜 단언이 잡는다', async () => {
    const bad = mutate(app, 'pcSelectDate(pcClickedDate(bar, ev));', '');
    await assert.rejects(() => withPc(month, bad), /고른 날짜/);
  });
}
