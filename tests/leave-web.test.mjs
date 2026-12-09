// 휴가 계산기 웹(docs/LEAVE-CALC.md 2절, 5절, 2026-12-09)
//
// 이 파일이 지키는 것:
//   (S) 정적: 단추는 내 과제 바로 뒤, ⋯ 의 "휴가"(549px 이하), 접기 배선, 기본 전체 일수 상수 LEAVE_DEFAULT_DAYS = 12 와 호스트 LeaveRules.DefaultTotal 이 같다,
//       숫자 범위 상수(전체 99.5, 보정 30, 내용 40, 해 2000~2100)가 호스트와 같다, 표는 기존 표(.bc-tbl), 틀은 기존 팝오버(.pk-pop)와 머리줄(popHeadEl).
//   (R) jsdom(메인 창, 가짜 시계):
//       켤 때 올해를 읽고 단추는 "휴가 사용/전체". 그해 행이 없어 전체가 오지 않으면 기본 12. 팝오버를 열면 그해를 다시 읽고 전체, 사용, 남음과 표(최근 날짜가 위).
//       근태 줄은 읽기만(✕ 없음, 출처 근태), 직접 보정 줄은 내용과 부호 붙은 일수, 출처 직접, ✕.
//       전체 고치기(바꾸면 보내고, 같으면 안 보냄, 범위 밖은 알리고 되돌림), 보정 넣기(Enter, 넣기, 날짜는 그해 안, 일수와 내용 확인), 보정 지우기(✕, 확인 창 없음),
//       해 바꾸기(다른 해의 회신은 단추를 바꾸지 않는다), 일간 보고를 보낸 뒤 다시 읽기, 편집 잠금이면 쓰기를 보내지 않는다, 계정이 바뀌면 비우고 다시 읽는다.
//       열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 단추가 없고 읽지 않는다.
//   (M) 변이: 위 단언마다 앱을 하나씩 깨면 같은 검사가 실패한다(검사 함수를 깬 앱으로 다시 돌려 실패를 확인).
// 사람과 과제 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadAppSource, readText, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();
const leaveCs = readText(new URL('../widget/LeaveDb.cs', import.meta.url));
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  assert.strictEqual(text.indexOf(find, a + 1), -1, '변이 앵커가 둘 이상이다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
function styleOf(src) { return [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'); }

// ── (S) 정적 ─────────────────────────────────────────────────────────
const S = {
  markup(src) {
    const acts = src.slice(src.indexOf('<div class="actions">'), src.indexOf('</header>'));
    assert.match(acts, /aria-label="내 과제">🏷️<\/button>\s*<!--[\s\S]*?-->\s*<button class="btn" id="btnLeave" title="휴가 계산기" aria-label="휴가 계산기" aria-haspopup="dialog" aria-expanded="false">휴가<\/button>/,
      '휴가 단추가 내 과제 바로 뒤가 아니다');
    assert.match(src, /<button id="btnPeerPickFold">다른 사람 일정<\/button>\s*<button id="btnLeaveFold">휴가<\/button>/, '⋯ 의 접기 자리에 "휴가" 가 없다');
    assert.ok(src.includes("btnBellFold:'#btnBell', btnLeaveFold:'#btnLeave' };"), '⋯ 의 "휴가" 가 단추의 클릭으로 이어지지 않는다');
    assert.match(styleOf(src), /@media \(max-width:599px\)\{ #btnLeave\{display:none\} \}/, '599px 이하에서 단추를 접는 규칙이 없다');
  },
  //  폭 예산(본문 CSS "휴가 단추의 폭 예산", 2026-12-09 실위젯 실측): 폭 110px 고정(수가 바뀌어도 출렁이지 않는다), 높이는 아이콘 단추와 같은 35px(줄 높이 17px),
  //  접는 띠 둘(550-599px, 1030-1164px)과 그 띠의 ⋯ 에는 "휴가" 만(다른 사람 일정과 알림은 상단바에 있다)
  budget(src) {
    const css = styleOf(src);
    const b = /#btnLeave\{font-variant-numeric:tabular-nums;([^}]*)\}/.exec(css);
    assert.ok(b && /(^|;)width:110px(;|$)/.test(b[1]), '단추 폭이 110px 고정이 아니다(수에 따라 폭이 바뀌어 이웃이 밀린다)');
    assert.ok(/padding-left:0;padding-right:0;justify-content:center/.test(b[1]), '고정 폭 안에서 글자를 가운데 두지 않는다');
    assert.ok(/line-height:17px/.test(b[1]), '단추 높이가 아이콘 단추(35px)와 같지 않다(라벨이 접힌 줄이 2px 늘어난다)');
    assert.match(css, /@media \(min-width:550px\) and \(max-width:599px\)\{ \.mm-fold-pk\{display:block\} #btnPeerPickFold,#btnBellFold\{display:none\} \}/, '550-599px 에서 ⋯ 에 "휴가" 만 보이는 규칙이 없다');
    assert.match(css, /@media \(min-width:1030px\) and \(max-width:1164px\)\{ #btnLeave\{display:none\} \.mm-fold-pk\{display:block\} #btnPeerPickFold,#btnBellFold\{display:none\} \}/, '1030-1164px 에서 단추를 ⋯ 로 접는 규칙이 없다(근태 탭 머리가 한 줄 늘어난다)');
  },
  reuse(src) {
    assert.ok(src.includes("pop.id = 'leavePop'; pop.className = 'pk-pop lv-pop hidden';"), '팝오버가 기존 틀(.pk-pop)을 쓰지 않는다');
    assert.ok(src.includes("pop.appendChild(popHeadEl('휴가 계산기'));"), '머리줄이 기존 popHeadEl 이 아니다');
    assert.ok(src.includes('<table class="bc-tbl lv-tbl">'), '표가 기존 표(.bc-tbl)를 쓰지 않는다');
  },
  //  기본 전체 일수와 숫자 범위는 웹과 호스트가 같은 숫자다
  consts(src, cs) {
    const d = /const LEAVE_DEFAULT_DAYS = (\d+(?:\.\d+)?);/.exec(src), h = /public const decimal DefaultTotal = (\d+(?:\.\d+)?)m;/.exec(cs);
    assert.ok(d && h, '기본 전체 일수 상수가 없다');
    assert.strictEqual(d[1], '12', '웹 기본 전체 일수가 12 가 아니다');
    assert.strictEqual(h[1], d[1], `호스트 기본 전체 일수(${h[1]})가 웹(${d[1]})과 다르다`);
    const w = /const LV_TOTAL_MAX = ([\d.]+), LV_ADJ_MAX = (\d+), LV_MEMO_MAX = (\d+), LV_YEAR_MIN = (\d+), LV_YEAR_MAX = (\d+);/.exec(src);
    assert.ok(w, '숫자 범위 상수가 없다');
    assert.strictEqual(/public const decimal TotalMax = ([\d.]+)m;/.exec(cs)[1], w[1], '전체 상한이 호스트와 다르다');
    assert.strictEqual(/public const decimal AdjMax = (\d+)m;/.exec(cs)[1], w[2], '보정 상한이 호스트와 다르다');
    assert.strictEqual(/public const int MemoMax = (\d+);/.exec(cs)[1], w[3], '내용 상한이 호스트와 다르다');
    assert.deepStrictEqual(/public const int YearMin = (\d+), YearMax = (\d+);/.exec(cs).slice(1), [w[4], w[5]], '해 범위가 호스트와 다르다');
  },
};
test('(S) 단추는 내 과제 바로 뒤, ⋯ 의 "휴가"와 접기 배선, 599px 이하 접기', () => S.markup(app));
test('(S) 팝오버 틀(.pk-pop), 머리줄(popHeadEl), 표(.bc-tbl)는 기존 것을 쓴다', () => S.reuse(app));
test('(S) 폭 예산: 단추 폭 110px 고정, 높이 35px, 550-599px 과 1030-1164px 은 ⋯ 의 "휴가"', () => S.budget(app));
test('(M) 폭 고정, 높이, 접는 띠를 빼면 (S) 폭 예산 검사가 잡는다', () => {
  assert.throws(() => S.budget(mutate(app, 'white-space:nowrap;width:110px;padding-left:0', 'white-space:nowrap;padding-left:0')), /110px/);
  assert.throws(() => S.budget(mutate(app, 'justify-content:center;line-height:17px;overflow:hidden}', 'justify-content:center;overflow:hidden}')), /35px/);
  assert.throws(() => S.budget(mutate(app, '@media (min-width:1030px) and (max-width:1164px){ #btnLeave{display:none} ', '@media (min-width:1030px) and (max-width:1164px){ ')), /1030-1164px/);
  assert.throws(() => S.budget(mutate(app, '@media (min-width:550px) and (max-width:599px){ .mm-fold-pk{display:block} #btnPeerPickFold,#btnBellFold{display:none} }', '')), /550-599px/);
  assert.throws(() => S.markup(mutate(app, '@media (max-width:599px){ #btnLeave{display:none} }', '@media (max-width:549px){ #btnLeave{display:none} }')), /599px/);
});
test('(S) 기본 전체 일수 12 와 숫자 범위가 웹과 호스트에서 같다', () => S.consts(app, leaveCs));
test('(M) 단추를 다른 자리로 옮기거나 접기 항목, 배선, 접기 규칙을 빼면 (S) 단추 검사가 잡는다', () => {
  assert.throws(() => S.markup(mutate(app, '<button class="btn" id="btnLeave" title="휴가 계산기" aria-label="휴가 계산기" aria-haspopup="dialog" aria-expanded="false">휴가</button>\n', '')), /내 과제 바로 뒤/);
  assert.throws(() => S.markup(mutate(app, '<button id="btnLeaveFold">휴가</button>\n', '')), /접기 자리/);
  assert.throws(() => S.markup(mutate(app, ", btnLeaveFold:'#btnLeave' };", ' };')), /이어지지 않는다/);
  assert.throws(() => S.markup(mutate(app, '@media (max-width:599px){ #btnLeave{display:none} }', '')), /599px/);
});
test('(M) 기존 틀, 머리줄, 표를 새로 그리면 (S) 재사용 검사가 잡는다', () => {
  assert.throws(() => S.reuse(mutate(app, "pop.className = 'pk-pop lv-pop hidden';", "pop.className = 'lv-pop hidden';")), /\.pk-pop/);
  assert.throws(() => S.reuse(mutate(app, "pop.appendChild(popHeadEl('휴가 계산기'));", '')), /popHeadEl/);
  assert.throws(() => S.reuse(mutate(app, '<table class="bc-tbl lv-tbl">', '<table class="lv-tbl">')), /\.bc-tbl/);
});
test('(M) 기본 전체 일수나 범위를 한쪽만 바꾸면 (S) 상수 검사가 잡는다', () => {
  assert.throws(() => S.consts(mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), leaveCs), /12 가 아니다/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal DefaultTotal = 12m;', 'public const decimal DefaultTotal = 15m;')), /호스트 기본 전체 일수/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal TotalMax = 99.5m;', 'public const decimal TotalMax = 99m;')), /전체 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_ADJ_MAX = 30,', 'LV_ADJ_MAX = 31,'), leaveCs), /보정 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_MEMO_MAX = 40,', 'LV_MEMO_MAX = 60,'), leaveCs), /내용 상한/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'YearMin = 2000, YearMax = 2100;', 'YearMin = 1900, YearMax = 2100;')), /해 범위/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('leave-web: jsdom 미설치, 휴가 계산기 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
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
  const Y = new Date().getFullYear();
  const META = { schemaVersion: '27', expectedSchema: '27', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '가상 과제', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  그해 상태(LeaveDb 의 회신). 줄은 최근 날짜가 위(호스트가 정렬해 준다)
  const ST = (o = {}) => Object.assign({ ok: true, year: Y, total: 15, totalSet: true, defaultTotal: 12, used: 2.5, rows: [
    { date: `${Y}-03-05`, kind: '반차', days: 0.5, src: 'att' },
    { date: `${Y}-03-03`, kind: '휴가', days: 1, src: 'att' },
    { date: `${Y}-01-14`, kind: '직접 보정', days: -1, src: 'adj', no: 7, memo: '경조사 빼기' },
    { date: `${Y}-01-02`, kind: '직접 보정', days: 2, src: 'adj', no: 5, memo: '' },
  ] }, o);

  async function boot({ url = 'https://tcapp.local/', src = app, full = true, host = true } = {}) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, clock, posts,
      ev: (code) => w.eval(code),
      el: (id) => doc.getElementById(id),
      q: (s) => doc.querySelector(s), qa: (s) => [...doc.querySelectorAll(s)],
      pend: (cmd) => posts.filter((p) => p.cmd === cmd && p.reqId && !p.__done),
      count: (cmd) => posts.filter((p) => p.cmd === cmd && p.reqId).length,
      async reply(cmd, res) {
        const p = W.pend(cmd).pop();
        assert.ok(p, `${cmd} 요청이 나가지 않았다`);
        p.__done = true;
        w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(res) + ')');
        await settle();
        return p;
      },
      async tick(ms) { clock.advance(ms); await settle(); },
      async click(sel) { const e = typeof sel === 'string' ? doc.querySelector(sel) : sel; assert.ok(e, `누를 것(${sel})이 없다`); e.click(); await settle(); },
      async enter(el) { el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await settle(); },
      async change(el, v) { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await settle(); },
      seen: [],
      btn: () => (W.el('btnLeave') || {}).textContent,
      popOpen: () => { const p = W.el('leavePop'); return !!p && !p.classList.contains('hidden'); },
      rows: () => W.qa('#lvRows tr[data-src]').map((r) => [...r.cells].map((c) => c.textContent)),
      close: () => { try { w.close(); } catch (_) {} },
    };
    const stack = doc.getElementById('toastStack');
    if (stack) new w.MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = n.querySelector && n.querySelector('.t-msg'); if (t) W.seen.push(t.textContent); } }).observe(stack, { childList: true });
    await settle();
    if (full) {
      await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
      w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
      await settle(); clock.advance(5); await settle();
      for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
      await settle();
    }
    return W;
  }
  //  검사 함수 fn(W) 를 진짜 앱으로 돌려 통과를 보고, 깬 앱마다 다시 돌려 실패를 본다(변이 짝)
  async function run(fn, src = app) { const W = await boot({ src }); try { await fn(W); } finally { W.close(); } }
  async function fails(fn, src, re) {
    let err = null;
    try { await run(fn, src); } catch (e) { err = e; }
    assert.ok(err, '깬 앱인데 검사가 통과했다(변이를 잡지 못한다)');
    if (re) assert.match(String(err && err.message), re);
  }
  //  켤 때 올해 상태에 답하고 팝오버를 연다
  async function bootCount(W, st = ST()) {
    const p = W.pend('leaveGet');
    assert.strictEqual(p.length, 1, '켤 때 올해 휴가를 읽지 않았다');
    assert.strictEqual(p[0].year, Y, '켤 때 읽는 해가 올해가 아니다');
    await W.reply('leaveGet', st);
  }
  async function openPop(W, st = ST()) {
    await W.click('#btnLeave');
    assert.ok(W.popOpen(), '단추를 눌러도 계산기가 열리지 않았다');
    const p = await W.reply('leaveGet', st);
    assert.strictEqual(p.year, Y, '열 때 올해를 읽지 않았다');
  }

  // ── 단추 글자 ──
  async function label(W) {
    assert.strictEqual(W.btn(), '휴가', '읽기 전 단추 글자가 "휴가" 가 아니다');
    await bootCount(W);
    assert.strictEqual(W.btn(), '휴가 2.5/15', '단추가 "휴가 사용/전체" 가 아니다');
    assert.strictEqual(W.el('btnLeaveFold').textContent, '휴가 2.5/15', '⋯ 의 "휴가" 에 수가 없다');
  }
  async function labelDefault(W) {
    await bootCount(W, ST({ total: null, totalSet: false, used: 3 }));
    assert.strictEqual(W.btn(), '휴가 3/12', '전체가 오지 않은 해(행 없음)를 기본 12 로 보이지 않는다');
  }
  test('(R) 켤 때 올해를 읽고 단추는 "휴가 사용/전체"', () => run(label));
  test('(R) 그해 전체가 없으면 단추는 기본 12 를 쓴다("휴가 3/12")', () => run(labelDefault));
  test('(M) 단추에서 전체를 빼거나 켤 때 읽지 않으면 단추 검사가 잡는다', async () => {
    await fails(label, mutate(app, "return st ? '휴가 ' + lvFmt(st.used) + '/' + lvFmt(st.total) : '휴가';", "return st ? '휴가 ' + lvFmt(st.used) : '휴가';"), /사용\/전체/);
    await fails(label, mutate(app, '    if(!PEER) lvOnBootApplied();\n', ''), /켤 때/);
  });
  test('(M) 기본값 상수를 바꾸거나 기본값을 쓰지 않으면 기본 12 검사가 잡는다', async () => {
    await fails(labelDefault, mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), /기본 12/);
    await fails(labelDefault, mutate(app, ': LEAVE_DEFAULT_DAYS;\n', ': 0;\n'), /기본 12/);
  });

  // ── 계산기 화면 ──
  async function screen(W) {
    await bootCount(W);
    await openPop(W);
    assert.strictEqual(W.el('lvYear').textContent, Y + '년');
    assert.strictEqual(W.el('lvTotal').value, '15', '전체 칸이 15 가 아니다');
    assert.strictEqual(W.el('lvUsed').textContent, '2.5');
    assert.strictEqual(W.el('lvLeft').textContent, '12.5', '남음이 전체 빼기 사용이 아니다');
    const r = W.rows();
    assert.ok(r.every((x) => /^\d+\/\d+\([일월화수목금토]\)$/.test(x[0])), '날짜가 M/D(요일) 모양이 아니다');
    assert.deepStrictEqual(r.map((x) => x[0].replace(/\(.\)$/, '')), ['3/5', '3/3', '1/14', '1/2'], '줄 순서(최근 날짜가 위)가 다르다');
    assert.deepStrictEqual(r.map((x) => x.slice(1)), [['반차', '0.5', '근태'], ['휴가', '1', '근태'], ['경조사 빼기', '-1', '직접✕'], ['직접 보정', '+2', '직접✕']],
      '표 줄(종류, 일수, 출처)이 다르다');
    //  근태 줄은 읽기만: ✕ 가 없다
    assert.deepStrictEqual(W.qa('#lvRows tr[data-src="att"] [data-lvdel]').length, 0, '근태에서 온 줄에 지우기가 있다(읽기만이어야 한다)');
    assert.deepStrictEqual(W.qa('#lvRows tr[data-src="adj"] [data-lvdel]').map((b) => b.dataset.lvdel), ['7', '5']);
    assert.strictEqual(W.el('btnLeave').getAttribute('aria-expanded'), 'true');
    //  기본값 해: 전체 칸에 12, 남음도 보인다
    await W.click('[data-lv="prev"]');
    await W.reply('leaveGet', ST({ year: Y - 1, total: null, totalSet: false, used: 1, rows: [{ date: `${Y - 1}-05-02`, kind: '휴가', days: 1, src: 'att' }] }));
    assert.strictEqual(W.el('lvTotal').value, '12', '전체가 없는 해의 칸이 기본 12 가 아니다');
    assert.strictEqual(W.el('lvLeft').textContent, '11', '기본값 해에 남음이 없다');
    assert.strictEqual(W.btn(), '휴가 2.5/15', '다른 해의 회신이 단추(올해)를 바꿨다');
    //  ✕ 머리와 Esc 로 닫는다
    await W.click('#leavePop [data-popx]');
    assert.ok(!W.popOpen(), '닫기 ✕ 가 닫지 않는다');
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    W.el('lvTotal').dispatchEvent(new W.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle();
    assert.ok(!W.popOpen(), 'Esc 가 닫지 않는다');
  }
  test('(R) 계산기: 해, 전체 칸, 사용, 남음, 표(근태 줄은 읽기만, 직접 줄은 내용과 부호, ✕), 해 바꾸기와 기본값 해, 닫기', () => run(screen));
  test('(M) 남음 계산, 근태 줄 지우기, 부호, 해 바꾸기 회신 처리를 깨면 화면 검사가 잡는다', async () => {
    await fails(screen, mutate(app, "lvFmt(st.total - st.used) : ''", "lvFmt(st.total) : ''"), /남음/);
    await fails(screen, mutate(app, "    : '<span class=\"lv-src\">근태</span>';", "    : '<span class=\"lv-src\">근태</span><button type=\"button\" class=\"lv-del\" data-lvdel=\"0\">✕</button>';"), /표 줄|읽기만/);
    await fails(screen, mutate(app, "esc(lvFmt(x.days, x.src === 'adj'))", 'esc(lvFmt(x.days))'), /표 줄/);
    await fails(screen, mutate(app, '  if(st.year === lvThisYear() && !lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open', '  if(!lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open'), /단추\(올해\)/);
  });

  // ── 전체 고치기 ──
  async function total(W) {
    await bootCount(W); await openPop(W);
    const inp = W.el('lvTotal');
    await W.change(inp, '15');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '같은 값인데 보냈다');
    await W.change(inp, '100');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '범위 밖(100)을 보냈다');
    assert.strictEqual(inp.value, '15', '범위 밖 값을 지금 값으로 되돌리지 않았다');
    assert.ok(W.seen.includes('전체 일수는 0부터 99.5까지 0.5 단위로 적습니다'), '범위 밖을 알리지 않았다');
    await W.change(inp, '15.3');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '0.5 단위가 아닌 값을 보냈다');
    inp.value = '16.5'; await W.enter(inp);
    const p = W.pend('leaveSetTotal')[0];
    assert.ok(p, 'Enter 로 보내지 않았다');
    assert.deepStrictEqual([p.year, p.total], [Y, 16.5], '보낸 해와 전체가 다르다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '휴가 2.5/16.5', '저장 뒤 단추가 바뀌지 않았다');
    assert.strictEqual(W.el('lvLeft').textContent, '14', '저장 뒤 남음이 바뀌지 않았다');
  }
  test('(R) 전체 고치기: 같으면 안 보냄, 범위 밖과 0.5 단위 아님은 알리고 되돌림, Enter 로 보내고 단추와 남음이 바뀜', () => run(total));
  test('(M) 범위 확인을 빼거나 같은 값 거르기를 빼면 전체 고치기 검사가 잡는다', async () => {
    await fails(total, mutate(app, "|| !lvHalf(v) || v < 0 || v > LV_TOTAL_MAX){", '|| !lvHalf(v) || v < 0){'), /범위 밖/);
    await fails(total, mutate(app, '  if(v === now) return;\n', ''), /같은 값/);
  });

  // ── 직접 보정 넣기와 지우기 ──
  async function adjust(W) {
    await bootCount(W); await openPop(W);
    assert.ok(!W.el('lvNewDate'), '누르기 전에 입력 줄이 있다');
    await W.click('#lvAddOpen');
    const d = W.el('lvNewDate'), m = W.el('lvNewMemo'), n = W.el('lvNewDays');
    assert.ok(d && m && n, '입력 줄이 생기지 않았다');
    assert.strictEqual(W.q('#lvRows tr').className, 'lv-new', '입력 줄이 표 맨 위가 아니다');
    assert.strictEqual(d.value, W.ev('todayYmd()'), '날짜 기본값이 오늘이 아니다');
    //  일수 0, 범위 밖, 다른 해 날짜, 41자 내용은 보내지 않는다
    n.value = '0'; await W.enter(n);
    n.value = '31'; await W.enter(n);
    n.value = '1'; d.value = `${Y - 1}-12-31`; await W.enter(n);
    d.value = `${Y}-02-10`; m.value = '가'.repeat(41); await W.enter(m);
    assert.strictEqual(W.count('leaveAdjAdd'), 0, '틀린 보정(0, 31, 다른 해, 41자)을 보냈다');
    assert.ok(W.seen.includes('일수는 -30부터 30까지 0.5 단위로 적고 0은 안 됩니다') && W.seen.includes('보정 날짜는 고른 해 안이어야 합니다') && W.seen.includes('내용은 40자까지 적습니다'), '틀린 보정을 알리지 않았다');
    m.value = '경조사'; n.value = '-2'; await W.enter(m);
    const p = W.pend('leaveAdjAdd')[0];
    assert.ok(p, 'Enter 로 넣지 않았다');
    assert.deepStrictEqual([p.year, p.date, p.days, p.memo], [Y, `${Y}-02-10`, -2, '경조사'], '보낸 보정이 다르다');
    const after = ST({ used: 0.5 }); after.rows.splice(2, 0, { date: `${Y}-02-10`, kind: '직접 보정', days: -2, src: 'adj', no: 9, memo: '경조사' });
    await W.reply('leaveAdjAdd', after);
    assert.ok(W.rows().some((r) => r[1] === '경조사' && r[2] === '-2'), '넣은 줄이 표에 없다');
    assert.strictEqual(W.btn(), '휴가 0.5/15', '넣은 뒤 단추가 바뀌지 않았다');
    assert.ok(W.el('lvNewMemo') && W.el('lvNewMemo').value === '', '넣은 뒤 입력 줄이 비지 않았다(이어서 넣을 수 있게)');
    //  [넣기] 단추로도
    W.el('lvNewMemo').value = ''; W.el('lvNewDays').value = '0.5';
    await W.click('#lvNewAdd');
    assert.strictEqual(W.pend('leaveAdjAdd').length, 1, '[넣기] 가 보내지 않았다(빈 내용도 된다)');
    await W.reply('leaveAdjAdd', after);
    //  ✕ 는 확인 창 없이 지운다
    await W.click('#lvRows [data-lvdel="9"]');
    const del = W.pend('leaveAdjDel')[0];
    assert.ok(del, '✕ 가 지우기를 보내지 않았다');
    assert.deepStrictEqual([del.year, del.no], [Y, 9]);
    assert.ok(!W.el('confirmModal') || !W.el('confirmModal').classList.contains('open'), '지우기에 확인 창이 떴다');
    await W.reply('leaveAdjDel', ST());
    assert.ok(!W.rows().some((r) => r[1] === '경조사'), '지운 줄이 남았다');
  }
  test('(R) 직접 보정: 입력 줄은 표 맨 위, 날짜 기본 오늘, 틀린 값은 안 보냄, Enter 와 [넣기], 넣은 뒤 표와 단추, ✕ 는 확인 없이 지움', () => run(adjust));
  test('(M) 0 일수, 다른 해 날짜, 내용 길이 확인이나 지우기 배선을 깨면 보정 검사가 잡는다', async () => {
    await fails(adjust, mutate(app, "if(nRaw === '' || !lvHalf(n) || n === 0 || n < -LV_ADJ_MAX", "if(nRaw === '' || !lvHalf(n) || n < -LV_ADJ_MAX"), /틀린 보정/);
    await fails(adjust, mutate(app, " || Number(d.slice(0, 4)) !== LV.year){ toast(", '){ toast('), /틀린 보정/);
    await fails(adjust, mutate(app, '  if([...memo].length > LV_MEMO_MAX){', '  if(false){'), /틀린 보정/);
    await fails(adjust, mutate(app, "const del = t.closest('[data-lvdel]'); if(del){ lvDel(Number(del.dataset.lvdel)); return; }", ''), /지우기를 보내지/);
  });

  // ── 편집 잠금 ──
  async function locked(W) {
    await bootCount(W); await openPop(W);
    await W.click('#lvAddOpen');
    W.ev('unsaved = true');
    W.el('lvNewMemo').value = '가상'; W.el('lvNewDays').value = '1';
    await W.click('#lvNewAdd');
    await W.change(W.el('lvTotal'), '20');
    await W.click('#lvRows [data-lvdel="7"]');
    assert.deepStrictEqual([W.count('leaveAdjAdd'), W.count('leaveSetTotal'), W.count('leaveAdjDel')], [0, 0, 0], '편집 잠금인데 쓰기를 보냈다');
    assert.strictEqual(W.el('lvTotal').value, '15', '잠금으로 막힌 전체 칸을 되돌리지 않았다');
  }
  test('(R) 편집 잠금이면 전체, 넣기, 지우기를 보내지 않는다', () => run(locked));
  test('(M) 쓰기 셋 가운데 하나라도 잠금 관문을 빼면 잠금 검사가 잡는다', async () => {
    await fails(locked, mutate(app, "  if(guardEdit()) return;\n  const r = await lvWrite('leaveAdjAdd'", "  const r = await lvWrite('leaveAdjAdd'"), /잠금/);
    await fails(locked, mutate(app, "  if(guardEdit()){ inp.value = lvFmt(now); return; }\n", ''), /잠금/);
    await fails(locked, mutate(app, '  if(!(no > 0) || guardEdit()) return;', '  if(!(no > 0)) return;'), /잠금/);
  });

  // ── 일간 보고 뒤, 계정 바뀜 ──
  async function refresh(W) {
    await bootCount(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '6', overtime: 0 })`); await settle();
    const p = W.pend('leaveGet');
    assert.strictEqual(p.length, 1, '일간 보고를 보낸 뒤 휴가를 다시 읽지 않았다');
    await W.reply('leaveGet', ST({ used: 3.5 }));
    assert.strictEqual(W.btn(), '휴가 3.5/15', '다시 읽은 수가 단추에 없다');
    //  계정이 바뀌면 비우고 새 계정으로 다시 읽는다
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    assert.strictEqual(W.btn(), '휴가', '계정이 바뀌었는데 앞 사람의 수가 남았다');
    await W.reply('leaveGet', ST({ used: 0, total: 20 }));
    assert.strictEqual(W.btn(), '휴가 0/20');
  }
  test('(R) 일간 보고를 보낸 뒤 다시 읽고, 계정이 바뀌면 비우고 다시 읽는다', () => run(refresh));
  test('(M) 보고 뒤 다시 읽기나 계정 바뀜 비우기를 빼면 다시 읽기 검사가 잡는다', async () => {
    await fails(refresh, mutate(app, '  try{ lvOnReportSaved(o.date); }catch(_){}', ''), /다시 읽지 않았다/);
    await fails(refresh, mutate(app, 'LV.user = me; LV.cur = null; LV.st = null;', 'LV.user = me; LV.st = null;'), /앞 사람/);
  });

  // ── 늦게 온 읽기, 겹친 쓰기, 해 바뀜, 접힌 단추 ──
  //  쓰기 전에 보낸 읽기가 쓰기 회신보다 늦게 와도 옛 수로 돌아가지 않는다(호스트는 요청을 나란히 처리한다)
  async function stale(W) {
    await bootCount(W); await openPop(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '6', overtime: 0 })`); await settle();   // 단추 다시 읽기(쓰기 전에 나감)
    W.ev('lvLoad()'); await settle();                                                               // 팝오버 다시 읽기(쓰기 전에 나감)
    const reads = W.pend('leaveGet');
    assert.strictEqual(reads.length, 2, '쓰기 전 읽기 둘이 나가지 않았다');
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '휴가 2.5/16.5');
    for (const p of reads) { p.__done = true; W.w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(ST()) + ')'); }
    await settle();
    assert.strictEqual(W.btn(), '휴가 2.5/16.5', '쓰기 전에 보낸 읽기가 늦게 와 단추를 옛 수로 덮었다');
    assert.strictEqual(W.el('lvTotal').value, '16.5', '쓰기 전에 보낸 읽기가 늦게 와 팝오버를 옛 수로 덮었다');
    //  쓰기 뒤에 보낸 읽기는 그린다
    W.ev('lvLoad()'); await settle();
    await W.reply('leaveGet', ST({ total: 17 }));
    assert.strictEqual(W.btn(), '휴가 2.5/17', '쓰기 뒤에 보낸 읽기를 그리지 않았다');
  }
  test('(R) 쓰기 전에 보낸 읽기가 늦게 와도 쓰기 회신의 값을 덮지 않는다', () => run(stale));
  test('(M) 차례 번호 비교를 빼면 늦은 읽기 검사가 잡는다', async () => {
    await fails(stale, mutate(app, 'const lvOlder = (st, have) => !!have && have.year === st.year && (have.seq || 0) > st.seq;', 'const lvOlder = () => false;'), /옛 수로 덮었다/);
  });

  //  겹친 쓰기: Enter 뒤 칸을 떠나 change 가 또 와도 한 번만 보내고 값을 지킨다. 가는 중에 다른 값을 적으면 줄을 서서 간다.
  //  [넣기] 두 번은 한 번만, 다른 줄의 ✕ 는 줄을 서서 다 간다
  async function overlap(W) {
    await bootCount(W); await openPop(W);
    const inp = W.el('lvTotal');
    inp.value = '16.5'; await W.enter(inp);
    inp.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    assert.strictEqual(W.count('leaveSetTotal'), 1, 'Enter 와 change 가 두 번 보냈다');
    assert.strictEqual(inp.value, '16.5', '가는 중인 쓰기가 있다고 칸을 되돌렸다');
    await W.change(inp, '18');
    assert.strictEqual(W.count('leaveSetTotal'), 1, '앞 쓰기가 끝나기 전에 다음 쓰기를 보냈다(줄을 서지 않았다)');
    assert.strictEqual(inp.value, '18', '줄에 선 값을 칸에서 지웠다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    const p2 = W.pend('leaveSetTotal');
    assert.ok(p2.length === 1 && p2[0].total === 18, '줄에 선 두 번째 값(18)을 보내지 않았다');
    assert.strictEqual(inp.value, '18', '앞 쓰기 회신이 줄에 선 값을 칸에서 지웠다');
    await W.reply('leaveSetTotal', ST({ total: 18 }));
    assert.strictEqual(W.btn(), '휴가 2.5/18');
    //  [넣기] 두 번
    await W.click('#lvAddOpen');
    W.el('lvNewMemo').value = '가상 보정'; W.el('lvNewDays').value = '1';
    await W.click('#lvNewAdd'); await W.click('#lvNewAdd');
    assert.strictEqual(W.count('leaveAdjAdd'), 1, '[넣기] 를 두 번 누르자 두 번 보냈다');
    await W.reply('leaveAdjAdd', ST({ total: 18 }));
    assert.strictEqual(W.pend('leaveAdjAdd').length, 0, '[넣기] 를 두 번 누르자 두 번 보냈다(줄에 선 두 번째)');
    //  다른 줄의 ✕ 둘
    await W.click('#lvRows [data-lvdel="7"]'); await W.click('#lvRows [data-lvdel="5"]');
    assert.strictEqual(W.pend('leaveAdjDel').length, 1, '앞 지우기가 끝나기 전에 다음 지우기를 보냈다');
    const after7 = ST({ total: 18 }); after7.rows = after7.rows.filter((r) => r.no !== 7);
    await W.reply('leaveAdjDel', after7);
    const d2 = W.pend('leaveAdjDel');
    assert.ok(d2.length === 1 && d2[0].no === 5, '두 번째 ✕ 를 버렸다');
    await W.reply('leaveAdjDel', ST({ total: 18, rows: [] }));
  }
  test('(R) 겹친 쓰기: Enter 와 change 는 한 번, 가는 중에 적은 값은 줄을 서서, [넣기] 두 번은 한 번, 다른 ✕ 는 다 간다', () => run(overlap));
  test('(M) 같은 쓰기 거르기나 쓰기 줄을 빼면 겹친 쓰기 검사가 잡는다', async () => {
    await fails(overlap, mutate(app, "  const want = LV.want && LV.want.year === y ? LV.want : null, now = want ? want.v : LV.st.total;", "  const now = LV.st.total;"), /두 번 보냈다|되돌렸다/);
    await fails(overlap, mutate(app, '  if(key && LV.pend.has(key)) return null;\n', ''), /두 번/);
    await fails(overlap, mutate(app, '    try{ await prev; }catch(_){}\n', ''), /줄을 서지 않았다|끝나기 전에/);
  });

  //  해 바뀜: 켜 둔 채 1월 1일을 넘기면 창 복귀(또는 자정 타이머)에서 단추를 비우고 올해를 읽는다. 새로고침(주입)도 해가 바뀌었으면 다시 읽는다
  async function rollover(W) {
    await bootCount(W);
    assert.strictEqual(W.btn(), '휴가 2.5/15');
    W.ev('(function(){ const R = Date, off = ' + (new Date(Y + 1, 0, 2).getTime() - Date.now()) + '; window.Date = class extends R { constructor(...a){ if(a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } }; })()');
    W.w.dispatchEvent(new W.w.Event('focus')); await settle();
    const p = W.pend('leaveGet');
    assert.ok(p.length === 1 && p[0].year === Y + 1, '해가 바뀐 뒤 창으로 돌아와도 올해를 다시 읽지 않았다');
    assert.strictEqual(W.btn(), '휴가', '해가 바뀌었는데 단추가 지난해 수를 보인다');
    await W.reply('leaveGet', ST({ year: Y + 1, used: 0, total: 15, rows: [] }));
    assert.strictEqual(W.btn(), '휴가 0/15');
  }
  async function rolloverRefresh(W) {
    await bootCount(W);
    W.ev('(function(){ const R = Date, off = ' + (new Date(Y + 1, 0, 2).getTime() - Date.now()) + '; window.Date = class extends R { constructor(...a){ if(a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } }; })()');
    W.ev("lvOnBootApplied()"); await settle();   // 새로고침(같은 계정의 다시 주입)
    const p = W.pend('leaveGet');
    assert.ok(p.length === 1 && p[0].year === Y + 1, '해가 바뀐 뒤 새로고침이 올해를 다시 읽지 않았다');
  }
  test('(R) 해 바뀜: 창 복귀에서 단추를 비우고 올해를 읽는다', () => run(rollover));
  test('(R) 해 바뀜: 새로고침(같은 계정)도 올해를 다시 읽는다', () => run(rolloverRefresh));
  test('(M) 창 복귀 배선이나 새로고침의 해 비교를 빼면 해 바뀜 검사가 잡는다', async () => {
    await fails(rollover, mutate(app, "dayRemCheck(); try{ lvDayCheck(); }catch(_){} } };", 'dayRemCheck(); } };'), /다시 읽지 않았다/);
    await fails(rolloverRefresh, mutate(app, '  if(me && (!LV.cur || LV.cur.year !== lvThisYear())) lvRefreshCount();', '  if(me && !LV.cur) lvRefreshCount();'), /새로고침/);
  });

  //  549px 이하: 단추가 숨으면 ⋯ 의 휴가로 연 팝오버는 ⋯ 단추 아래에 선다(숨은 단추의 자리 0 은 상단바 왼쪽 위)
  async function anchor(W) {
    await bootCount(W);
    const box = (o) => () => Object.assign({ left: 0, top: 0, x: 0, y: 0, toJSON() {} }, o);
    W.el('btnLeave').getBoundingClientRect = box({ right: 600, bottom: 40, width: 96, height: 32 });
    W.el('btnMore').getBoundingClientRect = box({ right: 360, bottom: 70, width: 40, height: 40 });
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    assert.strictEqual(W.el('leavePop').style.top, '46px', '보이는 단추 아래에 서지 않았다');
    await W.click('#leavePop [data-popx]');
    W.el('btnLeave').style.display = 'none';
    W.el('btnLeave').getBoundingClientRect = box({ right: 0, bottom: 0, width: 0, height: 0 });
    await W.click('#btnLeaveFold'); await W.reply('leaveGet', ST());
    assert.ok(W.popOpen(), '⋯ 의 휴가가 계산기를 열지 않았다');
    assert.strictEqual(W.el('leavePop').style.top, '76px', '단추가 숨었는데 팝오버가 ⋯ 단추 아래가 아니다');
    W.el('lvTotal').dispatchEvent(new W.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle();
    assert.strictEqual(W.doc.activeElement, W.el('btnMore'), '닫은 뒤 초점이 숨은 단추로 갔다(⋯ 로 돌아가야 한다)');
  }
  test('(R) 단추가 접혀 숨으면 팝오버는 ⋯ 단추 아래에 서고 닫으면 ⋯ 로 돌아간다', () => run(anchor));
  test('(M) 숨은 단추 판정을 빼면 자리 검사가 잡는다', async () => {
    await fails(anchor, mutate(app, '    if(r && (r.width > 0 || r.height > 0)) return { el: b, r };', '    return { el: b, r: b.getBoundingClientRect() };'), /⋯ 단추 아래/);
  });

  // ── 다른 창 ──
  async function otherWins(src = app) {
    for (const u of ['?peer=1', '?peerwin=1', '?win=admin', '?win=attend']) {
      const W = await boot({ url: 'https://tcapp.local/' + u, src, full: false });
      try {
        assert.ok(!W.el('btnLeave') && !W.el('btnLeaveFold'), `${u}: 휴가 단추가 있다(메인 창에만)`);
        assert.strictEqual(W.ev('LV.on'), false, `${u}: 휴가 계산기가 켜져 있다`);
        W.ev('lvOnBootApplied(); lvRefreshCount()'); await settle();
        assert.strictEqual(W.count('leaveGet'), 0, `${u}: 휴가를 읽었다`);
      } finally { W.close(); }
    }
    const W = await boot({ src, full: false, host: false });
    try { assert.ok(!W.el('btnLeave') && !W.el('btnLeaveFold'), '브라우저 단독: 휴가 단추가 있다'); } finally { W.close(); }
  }
  test('(R) 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 휴가 단추가 없고 읽지 않는다', () => otherWins());
  test('(M) 창 판정을 늘 켜면 다른 창 검사가 잡는다', async () => {
    await assert.rejects(() => otherWins(mutate(app, 'LV.on = !!(HOST && !PEER && !SUBWIN);', 'LV.on = true;')), /휴가 단추가 있다|켜져 있다/);
  });
}
