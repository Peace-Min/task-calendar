// 휴가 계산기 웹(docs/LEAVE-CALC.md 2절, 5절, 2026-12-10 다시 짬)
//
// 이 파일이 지키는 것:
//   (S) 정적: 단추는 내 과제 바로 뒤, ⋯ 의 "휴가"(549px 이하), 접기 배선, 폭 예산(110px 고정, 35px, 접는 띠 둘),
//       기본 전체 일수 LEAVE_DEFAULT_DAYS = 12 와 숫자 범위(전체 99.5, 메모 40, 날짜 31, 해 2000~2100)가 호스트 LeaveRules 와 같다,
//       틀은 기존 팝오버(.pk-pop), 머리줄(popHeadEl), 보기 고르기와 종류는 기존 .seg, 팝오버는 폭 360px 높이 470px 고정, 줄 칸 폭 고정.
//   (R) jsdom(메인 창, 가짜 시계):
//       켤 때 올해를 읽고 단추는 "휴가 남은 일수". 그해 전체가 없으면 기본 12.
//       게이지 보기: 해, 도넛의 남은 일수, 전체(바로 고침), 사용, 남음, 최근 줄(최근이 위, 두 자리 날짜, 종류 꼬리표, 근태 줄에만 근태 꼬리표,
//       종류와 메모와 출처가 같고 주말만 사이에 둔 날은 한 줄 "04/10(금)~04/13(월)").
//       내역 보기: 줄마다 그 뒤 남은 일수, 맨 아래 "올해 전체 +15". 달별 보기: 열두 달 막대, 막대를 누르면 그 달 줄. 보기는 사람마다 기억한다.
//       팝오버 높이는 보기 셋, 아래 시트, 빈 해 모두 같다.
//       아래 시트 넣기: 종류 단추는 회신의 종류(쓰지 않는 종류는 빠진다), 기간은 하루면 그날, 길면 주말과 공휴일 빼고, 평일 수와 쓸 일수,
//       틀린 기간과 메모는 알리고 안 보냄, Enter 와 [넣기], [넣기] 두 번은 한 번. 고치기: 줄을 누르면 그 묶음, 빠진 날을 먼저 지우고 남은 날을 넣는다,
//       바뀐 것이 없으면 안 보냄, [지우기]는 확인 창 없이, Esc 는 시트만 닫는다.
//       편집 잠금이면 쓰기를 보내지 않는다. 일간 보고를 보낸 뒤 다시 읽기, 계정이 바뀌면 비우고 다시 읽기, 늦게 온 읽기, 겹친 쓰기, 해 바뀜, 접힌 단추.
//       근태 창: 보고의 [휴가] 시간이 종류와 맞지 않으면 그 시간을 알리고, 넣기 실패도 알리고, 맞아서 넣었으면 알리지 않는다.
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
  //  폭 예산(본문 CSS "휴가 단추의 폭 예산", 2026-12-09 실위젯 실측): 폭 110px 고정(수가 바뀌어도 출렁이지 않는다), 높이 35px(줄 높이 17px), 접는 띠 둘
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
    assert.ok(src.includes("const head = popHeadEl('휴가');"), '머리줄이 기존 popHeadEl 이 아니다');
    assert.ok(src.includes(`'<span class="seg seg-auto lv-seg">' + LV_VIEWS.map(v => '<button type="button" class="seg-b" data-lvview="'`), '보기 고르기가 기존 .seg 가 아니다');
    assert.ok(src.includes(`<span class="seg seg-auto lv-kinds" id="lvKinds"></span>`), '종류 고르기가 기존 .seg 가 아니다');
  },
  //  출렁이지 않는 틀: 팝오버 폭과 높이 고정(CSS 와 lvPlace 가 같은 수), 줄 칸 폭 고정과 tabular-nums
  fixed(src) {
    const css = styleOf(src);
    const c = /\.lv-pop\{width:(\d+)px;height:(\d+)px;/.exec(css), j = /const LV_POP_W = (\d+), LV_POP_H = (\d+);/.exec(src);
    assert.ok(c && j, '팝오버 폭과 높이가 고정이 아니다');
    assert.deepStrictEqual([c[1], c[2]], ['360', '470'], '팝오버 크기가 360x470 이 아니다');
    assert.deepStrictEqual([j[1], j[2]], [c[1], c[2]], 'CSS 와 lvPlace 의 팝오버 크기가 다르다');
    assert.ok(src.includes("pop.style.height = (vh > 0 ? Math.min(LV_POP_H, Math.max(320, vh - top - 8)) : LV_POP_H) + 'px';"), 'lvPlace 가 팝오버 높이를 정하지 않는다');
    const row = /\.lv-row\{([^}]*)\}/.exec(css);
    assert.ok(row && /height:30px/.test(row[1]) && /font-variant-numeric:tabular-nums/.test(row[1]), '줄 높이 고정이나 숫자 폭 고정(tabular-nums)이 없다');
    for (const k of ['lv-d', 'lv-k', 'lv-n', 'lv-b', 'lv-s']) assert.match(css, new RegExp(`\\.${k}\\{width:\\d+px;flex:none`), `줄 칸 .${k} 의 폭이 고정이 아니다`);
    assert.match(css, /\.lv-sheet\{position:absolute;[^}]*height:\d+px/, '아래 시트가 팝오버 위에 겹치는 고정 높이가 아니다(열면 팝오버가 늘어난다)');
  },
  //  기본 전체 일수와 숫자 범위는 웹과 호스트가 같은 숫자다
  consts(src, cs) {
    const d = /const LEAVE_DEFAULT_DAYS = (\d+(?:\.\d+)?);/.exec(src), h = /public const decimal DefaultTotal = (\d+(?:\.\d+)?)m;/.exec(cs);
    assert.ok(d && h, '기본 전체 일수 상수가 없다');
    assert.strictEqual(d[1], '12', '웹 기본 전체 일수가 12 가 아니다');
    assert.strictEqual(h[1], d[1], `호스트 기본 전체 일수(${h[1]})가 웹(${d[1]})과 다르다`);
    const w = /const LV_TOTAL_MAX = ([\d.]+), LV_MEMO_MAX = (\d+), LV_DATES_MAX = (\d+), LV_YEAR_MIN = (\d+), LV_YEAR_MAX = (\d+);/.exec(src);
    assert.ok(w, '숫자 범위 상수가 없다');
    assert.strictEqual(/public const decimal TotalMax = ([\d.]+)m;/.exec(cs)[1], w[1], '전체 상한이 호스트와 다르다');
    assert.strictEqual(/public const int MemoMax = (\d+);/.exec(cs)[1], w[2], '메모 상한이 호스트와 다르다');
    assert.strictEqual(/public const int DatesMax = (\d+);/.exec(cs)[1], w[3], '한 번에 넣는 날짜 상한이 호스트와 다르다');
    assert.deepStrictEqual(/public const int YearMin = (\d+), YearMax = (\d+);/.exec(cs).slice(1), [w[4], w[5]], '해 범위가 호스트와 다르다');
  },
};
test('(S) 단추는 내 과제 바로 뒤, ⋯ 의 "휴가"와 접기 배선, 599px 이하 접기', () => S.markup(app));
test('(S) 팝오버 틀(.pk-pop), 머리줄(popHeadEl), 보기와 종류 고르기(.seg)는 기존 것을 쓴다', () => S.reuse(app));
test('(S) 폭 예산: 단추 폭 110px 고정, 높이 35px, 550-599px 과 1030-1164px 은 ⋯ 의 "휴가"', () => S.budget(app));
test('(S) 팝오버 360x470 고정(CSS 와 lvPlace 가 같은 수), 줄 높이와 칸 폭 고정, 아래 시트는 겹치는 고정 높이', () => S.fixed(app));
test('(S) 기본 전체 일수 12 와 숫자 범위가 웹과 호스트에서 같다', () => S.consts(app, leaveCs));
test('(M) 폭 고정, 높이, 접는 띠를 빼면 (S) 폭 예산 검사가 잡는다', () => {
  assert.throws(() => S.budget(mutate(app, 'white-space:nowrap;width:110px;padding-left:0', 'white-space:nowrap;padding-left:0')), /110px/);
  assert.throws(() => S.budget(mutate(app, 'justify-content:center;line-height:17px;overflow:hidden}', 'justify-content:center;overflow:hidden}')), /35px/);
  assert.throws(() => S.budget(mutate(app, '@media (min-width:1030px) and (max-width:1164px){ #btnLeave{display:none} ', '@media (min-width:1030px) and (max-width:1164px){ ')), /1030-1164px/);
  assert.throws(() => S.budget(mutate(app, '@media (min-width:550px) and (max-width:599px){ .mm-fold-pk{display:block} #btnPeerPickFold,#btnBellFold{display:none} }', '')), /550-599px/);
});
test('(M) 단추를 다른 자리로 옮기거나 접기 항목, 배선, 접기 규칙을 빼면 (S) 단추 검사가 잡는다', () => {
  assert.throws(() => S.markup(mutate(app, '<button class="btn" id="btnLeave" title="휴가 계산기" aria-label="휴가 계산기" aria-haspopup="dialog" aria-expanded="false">휴가</button>\n', '')), /내 과제 바로 뒤/);
  assert.throws(() => S.markup(mutate(app, '<button id="btnLeaveFold">휴가</button>\n', '')), /접기 자리/);
  assert.throws(() => S.markup(mutate(app, ", btnLeaveFold:'#btnLeave' };", ' };')), /이어지지 않는다/);
  assert.throws(() => S.markup(mutate(app, '@media (max-width:599px){ #btnLeave{display:none} }', '')), /599px/);
});
test('(M) 기존 틀, 머리줄, .seg 를 새로 그리면 (S) 재사용 검사가 잡는다', () => {
  assert.throws(() => S.reuse(mutate(app, "pop.className = 'pk-pop lv-pop hidden';", "pop.className = 'lv-pop hidden';")), /\.pk-pop/);
  assert.throws(() => S.reuse(mutate(app, "const head = popHeadEl('휴가');", "const head = document.createElement('div');")), /popHeadEl/);
  assert.throws(() => S.reuse(mutate(app, `'<span class="seg seg-auto lv-seg">'`, `'<span class="lv-seg">'`)), /보기 고르기/);
  assert.throws(() => S.reuse(mutate(app, `<span class="seg seg-auto lv-kinds" id="lvKinds"></span>`, `<span class="lv-kinds" id="lvKinds"></span>`)), /종류 고르기/);
});
test('(M) 팝오버 높이, 줄 칸 폭, 시트 겹침을 풀면 (S) 고정 틀 검사가 잡는다', () => {
  assert.throws(() => S.fixed(mutate(app, '.lv-pop{width:360px;height:470px;', '.lv-pop{width:360px;')), /고정이 아니다/);
  assert.throws(() => S.fixed(mutate(app, 'const LV_POP_W = 360, LV_POP_H = 470;', 'const LV_POP_W = 360, LV_POP_H = 520;')), /크기가 다르다/);
  assert.throws(() => S.fixed(mutate(app, "  pop.style.height = (vh > 0 ? Math.min(LV_POP_H, Math.max(320, vh - top - 8)) : LV_POP_H) + 'px';\n", '')), /높이를 정하지/);
  assert.throws(() => S.fixed(mutate(app, '.lv-d{width:128px;flex:none;', '.lv-d{flex:1 1 auto;')), /\.lv-d/);
  assert.throws(() => S.fixed(mutate(app, '.lv-sheet{position:absolute;', '.lv-sheet{position:relative;')), /아래 시트/);
});
test('(M) 기본 전체 일수나 범위를 한쪽만 바꾸면 (S) 상수 검사가 잡는다', () => {
  assert.throws(() => S.consts(mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), leaveCs), /12 가 아니다/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal DefaultTotal = 12m;', 'public const decimal DefaultTotal = 15m;')), /호스트 기본 전체 일수/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal TotalMax = 99.5m;', 'public const decimal TotalMax = 99m;')), /전체 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_MEMO_MAX = 40,', 'LV_MEMO_MAX = 60,'), leaveCs), /메모 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_DATES_MAX = 31,', 'LV_DATES_MAX = 62,'), leaveCs), /날짜 상한/);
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
  const pad = (n) => String(n).padStart(2, '0');
  const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (s, n) => ymdOf(new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  const dow = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getDay();
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const fmtD = (s) => `${s.slice(5, 7)}/${s.slice(8, 10)}(${DOW[dow(s)]})`;
  //  4월의 금요일 F 와 그다음 월요일 M, 화요일 T(4월에는 공휴일이 없다. 4월 10일 이후 첫 금요일)
  let F = `${Y}-04-10`; while (dow(F) !== 5) F = addDays(F, 1);
  const M = addDays(F, 3), T = addDays(F, 4), SAT = addDays(F, 1), SUN = addDays(F, 2);
  const KINDS = [{ code: 1, name: '연차', days: 1, active: true }, { code: 2, name: '반차', days: 0.5, active: true }];
  const META = { schemaVersion: '27', expectedSchema: '27', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '가상 과제', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  그해 상태(LeaveDb 의 회신). 줄은 최근 날짜가 위(호스트가 정렬해 준다. 웹은 다시 날짜순으로 둔다)
  const ROWS = () => [
    { date: M, kind: 1, memo: '가족 여행', src: 'me' },
    { date: F, kind: 1, memo: '가족 여행', src: 'me' },
    { date: `${Y}-03-05`, kind: 2, memo: '', src: 'att' },
    { date: `${Y}-01-14`, kind: 1, memo: '', src: 'att' },
  ];
  const ST = (o = {}) => Object.assign({ ok: true, year: Y, total: 15, totalSet: true, defaultTotal: 12, used: 3.5, kinds: KINDS, rows: ROWS() }, o);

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
      async key(el, key) { el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await settle(); },
      async enter(el) { await W.key(el, 'Enter'); },
      async change(el, v) { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await settle(); },
      seen: [],
      btn: () => (W.el('btnLeave') || {}).textContent,
      popOpen: () => { const p = W.el('leavePop'); return !!p && !p.classList.contains('hidden'); },
      sheetOpen: () => { const s = W.el('lvSheet'); return !!s && !s.classList.contains('hidden'); },
      rows: (id) => W.qa('#' + id + ' .lv-row').map((r) => [...r.children].map((c) => c.textContent)),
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
  const GROUP_FM = [`${fmtD(F)}~${fmtD(M)}`, '연차', '2'];

  // ── 단추 글자 ──
  async function label(W) {
    assert.strictEqual(W.btn(), '휴가', '읽기 전 단추 글자가 "휴가" 가 아니다');
    await bootCount(W);
    assert.strictEqual(W.btn(), '휴가 11.5', '단추가 "휴가 남은 일수" 가 아니다');
    assert.strictEqual(W.el('btnLeaveFold').textContent, '휴가 11.5', '⋯ 의 "휴가" 에 수가 없다');
  }
  async function labelDefault(W) {
    await bootCount(W, ST({ total: null, totalSet: false, used: 3 }));
    assert.strictEqual(W.btn(), '휴가 9', '전체가 오지 않은 해(행 없음)를 기본 12 로 세지 않는다');
  }
  test('(R) 켤 때 올해를 읽고 단추는 "휴가 남은 일수"', () => run(label));
  test('(R) 그해 전체가 없으면 기본 12 에서 뺀다("휴가 9")', () => run(labelDefault));
  test('(M) 단추를 쓴 일수로 바꾸거나 켤 때 읽지 않으면 단추 검사가 잡는다', async () => {
    await fails(label, mutate(app, "function lvLabel(st){ return st ? '휴가 ' + lvFmt(st.total - st.used) : '휴가'; }", "function lvLabel(st){ return st ? '휴가 ' + lvFmt(st.used) : '휴가'; }"), /남은 일수/);
    await fails(label, mutate(app, '    if(!PEER) lvOnBootApplied();\n', ''), /켤 때/);
  });
  test('(M) 기본값 상수를 바꾸거나 기본값을 쓰지 않으면 기본 12 검사가 잡는다', async () => {
    await fails(labelDefault, mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), /기본 12/);
    await fails(labelDefault, mutate(app, ': LEAVE_DEFAULT_DAYS;\n', ': 0;\n'), /기본 12/);
  });

  // ── 게이지 보기 ──
  async function gauge(W) {
    await bootCount(W);
    await openPop(W);
    assert.strictEqual(W.el('lvYear').textContent, String(Y));
    assert.ok(W.q('[data-lvview="gauge"]').classList.contains('active'), '처음 보기가 게이지가 아니다');
    assert.strictEqual(W.el('lvTotal').value, '15', '전체 칸이 15 가 아니다');
    assert.strictEqual(W.el('lvUsed').textContent, '3.5');
    assert.strictEqual(W.el('lvLeft').textContent, '11.5', '남음이 전체 빼기 사용이 아니다');
    assert.strictEqual(W.el('lvDnNum').textContent, '11.5', '도넛 가운데가 남은 일수가 아니다');
    const r = W.rows('lvRecent');
    assert.ok(r.every((x) => /^\d{2}\/\d{2}\([일월화수목금토]\)/.test(x[0])), '날짜가 두 자리 MM/DD(요일)이 아니다');
    assert.deepStrictEqual(r.map((x) => x.slice(0, 3)), [GROUP_FM, [fmtD(`${Y}-03-05`), '반차', '0.5'], [fmtD(`${Y}-01-14`), '연차', '1']],
      '최근 줄(최근이 위, 주말만 사이에 둔 같은 종류와 메모는 한 줄, 종류 이름, 일수)이 다르다');
    assert.deepStrictEqual(r.map((x) => x[x.length - 1]), ['', '근태', '근태'], '근태 꼬리표가 근태에서 온 줄에만 있지 않다');
    assert.strictEqual(r[0][3], '가족 여행', '메모가 줄에 없다');
    assert.strictEqual(W.el('btnLeave').getAttribute('aria-expanded'), 'true');
    //  기본값 해: 전체 칸에 12, 다른 해의 회신은 단추(올해)를 바꾸지 않는다
    await W.click('[data-lv="prev"]');
    await W.reply('leaveGet', ST({ year: Y - 1, total: null, totalSet: false, used: 1, rows: [{ date: `${Y - 1}-05-04`, kind: 1, memo: '', src: 'att' }] }));
    assert.strictEqual(W.el('lvTotal').value, '12', '전체가 없는 해의 칸이 기본 12 가 아니다');
    assert.strictEqual(W.el('lvLeft').textContent, '11', '기본값 해에 남음이 없다');
    assert.strictEqual(W.btn(), '휴가 11.5', '다른 해의 회신이 단추(올해)를 바꿨다');
    //  ✕ 머리와 Esc 로 닫는다
    await W.click('#leavePop [data-popx]');
    assert.ok(!W.popOpen(), '닫기 ✕ 가 닫지 않는다');
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    await W.key(W.el('lvTotal'), 'Escape');
    assert.ok(!W.popOpen(), 'Esc 가 닫지 않는다');
  }
  test('(R) 게이지: 해, 도넛, 전체, 사용, 남음, 최근 줄(두 자리 날짜, 주말을 건넌 묶음, 근태 꼬리표), 해 바꾸기와 기본값 해, 닫기', () => run(gauge));
  test('(M) 남음, 두 자리 날짜, 묶음, 근태 꼬리표, 다른 해 회신 처리를 깨면 게이지 검사가 잡는다', async () => {
    await fails(gauge, mutate(app, "pop.querySelector('#lvLeft').textContent = st ? lvFmt(left) : '';", "pop.querySelector('#lvLeft').textContent = st ? lvFmt(st.total) : '';"), /남음/);
    await fails(gauge, mutate(app, "  return m[2] + '/' + m[3] + '(' + CAL_DOW[d.getDay()] + ')';", "  return Number(m[2]) + '/' + Number(m[3]) + '(' + CAL_DOW[d.getDay()] + ')';"), /두 자리/);
    await fails(gauge, mutate(app, 'lvNextWork(g.dates[g.dates.length - 1]) === x.date', 'lvAddDay(g.dates[g.dates.length - 1], 1) === x.date'), /한 줄/);
    await fails(gauge, mutate(app, `(g.src === 'att' ? '<span class="lv-src">근태</span>' : '')`, `'<span class="lv-src">근태</span>'`), /근태 꼬리표/);
    await fails(gauge, mutate(app, '  if(st.year === lvThisYear() && !lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open', '  if(!lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open'), /단추\(올해\)/);
  });

  // ── 내역, 달별, 보기 기억, 높이 고정 ──
  async function views(W) {
    await bootCount(W); await openPop(W);
    const H = W.el('leavePop').style.height;
    assert.strictEqual(H, '470px', '팝오버 높이가 470px 이 아니다');
    await W.click('[data-lvview="list"]');
    assert.ok(!W.q('[data-lvv="list"]').classList.contains('hidden') && W.q('[data-lvv="gauge"]').classList.contains('hidden'), '내역 보기로 바뀌지 않았다');
    assert.strictEqual(W.w.localStorage.getItem('tc_lvView:k1'), 'list', '고른 보기를 사람별로 기억하지 않았다');
    //  통장 내역: 위 줄 종류와 일수, 아래 줄 날짜(와 메모), 오른쪽 빠진 일수와 그 뒤 남은 일수, 맨 아래 올해 전체
    const L = W.qa('#lvLedger .lv-led').map((r) => ['.lv-ls', '.lv-la', '.lv-lb', '.lv-lt'].map((c) => r.querySelector(c).textContent));
    assert.deepStrictEqual(L.map((x) => [x[0].split(' ')[0], x[1], x[2]]), [[GROUP_FM[0], '-2', '11.5'], [fmtD(`${Y}-03-05`), '-0.5', '13.5'], [fmtD(`${Y}-01-14`), '-1', '14'], ['01/01', '+15', '15']],
      '내역의 줄마다 남은 일수(전체 빼기 그 줄까지 쓴 일수)나 맨 아래 올해 전체 줄이 다르다');
    assert.strictEqual(L[3][3], '올해 전체');
    assert.strictEqual(W.el('lvBal').textContent, '남은 휴가11.5일15일 중 3.5일 사용', '내역 머리(남은 휴가, 전체 중 사용)가 다르다');
    assert.strictEqual(W.el('leavePop').style.height, H, '내역 보기에서 팝오버 높이가 바뀌었다');
    //  달별: 열두 달 막대, 기본은 이번 달, 4월을 누르면 4월 줄
    await W.click('[data-lvview="month"]');
    assert.strictEqual(W.qa('#lvBars [data-lvm]').length, 12, '막대가 열두 달이 아니다');
    assert.strictEqual(W.q('#lvBars .lv-mb.on').dataset.lvm, String(new Date().getMonth() + 1), '처음 고른 달이 이번 달이 아니다');
    await W.click('#lvBars [data-lvm="4"]');
    assert.strictEqual(W.el('lvMonHead').textContent, '4월2일 사용', '고른 달 머리 줄(달, 쓴 일수)이 다르다');
    assert.deepStrictEqual(W.rows('lvMonRows').map((x) => x.slice(0, 3)), [GROUP_FM], '4월 줄이 다르다');
    await W.click('#lvBars [data-lvm="1"]');
    assert.deepStrictEqual(W.rows('lvMonRows').map((x) => x[0]), [fmtD(`${Y}-01-14`)], '1월 줄이 다르다');
    assert.strictEqual(W.el('leavePop').style.height, H, '달별 보기에서 팝오버 높이가 바뀌었다');
    //  시트를 열어도, 빈 해도 높이는 같다
    await W.click('#lvAddOpen');
    assert.ok(W.sheetOpen(), '시트가 열리지 않았다');
    assert.strictEqual(W.el('leavePop').style.height, H, '시트를 열자 팝오버 높이가 바뀌었다');
    await W.key(W.el('lvMemo'), 'Escape');
    await W.click('[data-lv="next"]');
    await W.reply('leaveGet', ST({ year: Y + 1, rows: [], used: 0 }));
    assert.strictEqual(W.el('leavePop').style.height, H, '빈 해에서 팝오버 높이가 바뀌었다');
    //  보기는 사람마다: 다른 계정은 게이지, 돌아오면 그 사람의 마지막 보기
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    await W.reply('leaveGet', ST());
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    assert.ok(W.q('[data-lvview="gauge"]').classList.contains('active'), '다른 사람에게 앞 사람의 보기가 남았다');
    await W.click('#leavePop [data-popx]');
    W.ev("applyUser({ loginId: 'k1', name: '김연구' })"); await settle();
    await W.reply('leaveGet', ST());
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    assert.ok(W.q('[data-lvview="month"]').classList.contains('active'), '돌아온 사람의 마지막 보기(달별)를 열지 않았다');
  }
  test('(R) 내역(남은 일수, 올해 전체 줄), 달별(열두 달, 고른 달 줄), 보기는 사람마다 기억, 팝오버 높이는 보기와 시트와 빈 해에서 같다', () => run(views));
  test('(M) 남은 일수 계산, 달 거르기, 보기 기억, 높이 고정을 깨면 보기 검사가 잡는다', async () => {
    await fails(views, mutate(app, '    const bals = groups.map(g => (run -= g.days));', '    const bals = groups.map(g => run);'), /남은 일수/);
    await fails(views, mutate(app, 'lvGroups(st.rows.filter(x => x.date.slice(5, 7) === mm))', 'lvGroups(st.rows)'), /4월 줄/);
    await fails(views, mutate(app, '  LV.view = v; lvViewSave(LV.user, v);', '  LV.view = v;'), /기억하지/);
    await fails(views, mutate(app, "  pop.style.height = (vh > 0 ? Math.min(LV_POP_H, Math.max(320, vh - top - 8)) : LV_POP_H) + 'px';\n", ''), /470px/);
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
    assert.strictEqual(W.btn(), '휴가 13', '저장 뒤 단추가 바뀌지 않았다');
    assert.strictEqual(W.el('lvLeft').textContent, '13', '저장 뒤 남음이 바뀌지 않았다');
  }
  test('(R) 전체 고치기: 같으면 안 보냄, 범위 밖과 0.5 단위 아님은 알리고 되돌림, Enter 로 보내고 단추와 남음이 바뀜', () => run(total));
  test('(M) 범위 확인을 빼거나 같은 값 거르기를 빼면 전체 고치기 검사가 잡는다', async () => {
    await fails(total, mutate(app, "|| !lvHalf(v) || v < 0 || v > LV_TOTAL_MAX){", '|| !lvHalf(v) || v < 0){'), /범위 밖/);
    await fails(total, mutate(app, '  if(v === now) return;\n', ''), /같은 값/);
  });

  // ── 아래 시트: 넣기 ──
  async function add(W) {
    await bootCount(W);
    await openPop(W, ST({ kinds: [...KINDS, { code: 3, name: '반반차', days: 0.25, active: true }, { code: 4, name: '옛 종류', days: 1, active: false }] }));
    assert.ok(!W.sheetOpen(), '누르기 전에 시트가 열려 있다');
    await W.click('#lvAddOpen');
    assert.ok(W.sheetOpen(), '[+ 휴가 넣기] 가 시트를 열지 않았다');
    assert.deepStrictEqual(W.qa('#lvKinds [data-lvkind]').map((b) => b.textContent), ['연차', '반차', '반반차'], '종류 단추가 회신의 쓰는 종류(쓰지 않는 종류 빼고)가 아니다');
    assert.ok(W.q('#lvKinds [data-lvkind="1"]').classList.contains('active'), '첫 종류가 골라져 있지 않다');
    assert.ok(W.el('lvSheetDel').classList.contains('lv-off'), '넣기 시트에 [지우기] 가 보인다');
    assert.strictEqual(W.el('lvSheetOk').textContent, '넣기');
    const today = W.ev('todayYmd()');
    assert.deepStrictEqual([W.el('lvFrom').value, W.el('lvTo').value], [today, today], '기간 기본값이 오늘이 아니다');
    const from = W.el('lvFrom'), to = W.el('lvTo'), memo = W.el('lvMemo');
    const setRange = async (a, b) => { from.value = a; to.value = b; from.dispatchEvent(new W.w.Event('input', { bubbles: true })); await settle(); };
    //  금요일부터 다음 화요일: 주말을 빼고 평일 셋
    await setRange(F, T);
    assert.strictEqual(W.el('lvCount').textContent, '평일 3일, 3일 사용', '기간의 평일 수(주말 빼고)와 쓸 일수가 다르다');
    await W.click('#lvKinds [data-lvkind="2"]');
    assert.strictEqual(W.el('lvCount').textContent, '평일 3일, 1.5일 사용', '종류를 바꿔도 쓸 일수가 바뀌지 않는다');
    //  틀린 기간과 메모는 알리고 보내지 않는다
    await setRange(T, F); await W.enter(memo);
    await setRange(`${Y - 1}-12-31`, F); await W.enter(memo);
    await setRange(SAT, SUN); await W.enter(memo);
    await setRange(F, T); memo.value = '가'.repeat(41); await W.enter(memo);
    assert.strictEqual(W.count('leaveSave'), 0, '틀린 넣기(거꾸로 된 기간, 다른 해, 주말뿐, 41자 메모)를 보냈다');
    for (const m of ['시작일이 끝일보다 늦습니다', '날짜는 고른 해 안이어야 합니다', '넣을 평일이 없습니다', '메모는 40자까지 적습니다']) assert.ok(W.seen.includes(m), `틀린 넣기를 알리지 않았다: ${m}`);
    memo.value = '가상 휴가'; await W.enter(memo);
    const p = W.pend('leaveSave')[0];
    assert.ok(p, 'Enter 로 넣지 않았다');
    assert.deepStrictEqual([p.dates, p.kind, p.memo], [[F, M, T], 2, '가상 휴가'], '보낸 날짜(주말 빼고), 종류, 메모가 다르다');
    assert.strictEqual(p.year, undefined, '넣기에 해를 따로 보냈다(날짜가 해를 정한다)');
    await W.click('#lvSheetOk');
    assert.strictEqual(W.count('leaveSave'), 1, '[넣기] 를 또 누르자 같은 넣기를 두 번 보냈다');
    const rows = [{ date: T, kind: 2, memo: '가상 휴가', src: 'me' }, { date: M, kind: 2, memo: '가상 휴가', src: 'me' }, { date: F, kind: 2, memo: '가상 휴가', src: 'me' }, ...ROWS().slice(2)];
    await W.reply('leaveSave', ST({ used: 3, rows }));
    assert.ok(!W.sheetOpen(), '넣은 뒤 시트가 닫히지 않았다');
    assert.deepStrictEqual(W.rows('lvRecent')[0].slice(0, 3), [`${fmtD(F)}~${fmtD(T)}`, '반차', '1.5'], '넣은 줄이 한 줄로 보이지 않는다');
    assert.strictEqual(W.btn(), '휴가 12', '넣은 뒤 단추가 바뀌지 않았다');
    //  하루(시작 = 끝)는 주말이어도 그날 하나
    await W.click('#lvAddOpen');
    await setRange(SAT, SAT);
    assert.strictEqual(W.el('lvCount').textContent, '평일 1일, 1일 사용', '하루(시작 = 끝)가 주말이면 그날 하나로 세지 않는다');
    await W.click('#lvSheetOk');
    assert.deepStrictEqual(W.pend('leaveSave')[0].dates, [SAT], '하루 넣기가 그날 하나가 아니다');
    await W.reply('leaveSave', ST());
    //  평일에 든 공휴일이 낀 기간은 공휴일을 뺀다(해마다 요일이 달라 고정 공휴일 가운데 평일인 것을 고른다. 2026 광복절은 토요일)
    const hol = ['03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'].map((md) => `${Y}-${md}`).find((d) => dow(d) !== 0 && dow(d) !== 6 && W.ev(`!!holidayOn('${d}')`));
    assert.ok(hol, '평일에 든 고정 공휴일을 찾지 못했다');
    await W.click('#lvAddOpen');
    await setRange(addDays(hol, -2), addDays(hol, 2));
    const want = [];
    for (let d = addDays(hol, -2); d <= addDays(hol, 2); d = addDays(d, 1)) if (dow(d) !== 0 && dow(d) !== 6 && !W.ev(`holidayOn('${d}')`)) want.push(d);
    assert.ok(!want.includes(hol) && want.length > 0);
    await W.click('#lvSheetOk');
    assert.deepStrictEqual(W.pend('leaveSave')[0].dates, want, '공휴일을 빼지 않았다');
    await W.reply('leaveSave', ST());
  }
  test('(R) 넣기: 종류 단추는 회신의 종류, 기간은 주말과 공휴일 빼고 하루는 그날, 평일 수와 쓸 일수, 틀린 값은 안 보냄, Enter 와 [넣기] 는 한 번', () => run(add));
  test('(M) 주말 빼기, 하루 규칙, 공휴일 빼기, 종류 거르기, 메모 확인, 같은 넣기 거르기를 깨면 넣기 검사가 잡는다', async () => {
    await fails(add, mutate(app, ' && out.length <= LV_DATES_MAX; d = lvAddDay(d, 1), i++) if(lvWorkday(d)) out.push(d);', ' && out.length <= LV_DATES_MAX; d = lvAddDay(d, 1), i++) out.push(d);'), /평일 수|보낸 날짜/);
    await fails(add, mutate(app, '  if(from === to) return [from];\n', ''), /하루/);
    await fails(add, mutate(app, 'return w !== 0 && w !== 6 && !holidayOn(ds); }', 'return w !== 0 && w !== 6; }'), /공휴일/);
    await fails(add, mutate(app, '  const kinds = LV.st.kinds.filter(k => k.active || (g && k.code === g.kind));', '  const kinds = LV.st.kinds;'), /종류 단추/);
    await fails(add, mutate(app, "  if([...memo].length > LV_MEMO_MAX){ toast('메모는 40자까지 적습니다', 'warn'); return; }\n", ''), /틀린 넣기/);
    await fails(add, mutate(app, '  if(key && pend.has(key)) return null;\n', ''), /두 번|그날 하나/);   // 두 번 나간 넣기가 뒤 검사의 첫 요청을 밀어내도 잡힌 것이다
  });

  // ── 아래 시트: 고치기와 지우기 ──
  async function edit(W) {
    await bootCount(W); await openPop(W);
    //  묶음 줄을 누르면 그 묶음으로 고치기 시트
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    assert.ok(W.sheetOpen(), '줄을 눌러도 고치기 시트가 열리지 않았다');
    assert.deepStrictEqual([W.el('lvFrom').value, W.el('lvTo').value, W.el('lvMemo').value], [F, M, '가족 여행'], '고치기 시트에 묶음의 기간과 메모가 없다');
    assert.ok(W.q('#lvKinds [data-lvkind="1"]').classList.contains('active'), '묶음의 종류가 골라져 있지 않다');
    assert.ok(!W.el('lvSheetDel').classList.contains('lv-off'), '고치기 시트에 [지우기] 가 없다');
    assert.strictEqual(W.el('lvSheetOk').textContent, '저장');
    //  바뀐 것이 없으면 보내지 않고 닫는다
    await W.click('#lvSheetOk');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '바뀐 것이 없는데 보냈다');
    assert.ok(!W.sheetOpen(), '바뀐 것이 없는 [저장] 이 시트를 닫지 않았다');
    //  끝을 금요일로 줄이면 남은 날과 빠진 월요일(remove)을 leaveSave 한 번에 보낸다(호스트가 한 트랜잭션에서 지우고 넣는다)
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    assert.strictEqual(W.count('leaveDelete'), 0, '고치기가 지우기를 따로 보냈다(leaveSave 한 번이어야 한다)');
    const s = W.pend('leaveSave')[0];
    assert.ok(s, '고치기를 보내지 않았다');
    assert.deepStrictEqual([s.dates, s.kind, s.memo, s.remove], [[F], 1, '가족 여행', [M]], '고치기가 남은 날과 빠진 날(remove, 월요일)을 한 번에 보내지 않았다');
    await W.reply('leaveSave', ST({ rows: ROWS().slice(1), used: 2.5 }));
    assert.ok(!W.sheetOpen(), '고친 뒤 시트가 닫히지 않았다');
    //  근태 줄을 고치면 넣기로 간다(출처는 호스트가 직접으로 바꾼다)
    await W.click(W.qa('#lvRecent .lv-row').find((r) => r.dataset.src === 'att'));
    W.el('lvMemo').value = '병원';
    await W.click('#lvSheetOk');
    const a = W.pend('leaveSave')[0];
    assert.ok(a && a.dates.length === 1 && a.memo === '병원' && a.remove === undefined, '근태 줄 고치기를 보내지 않았다(빠진 날이 없으면 remove 도 없다)');
    await W.reply('leaveSave', ST({ rows: [{ date: F, kind: 1, memo: '가족 여행', src: 'me' }, { date: `${Y}-03-05`, kind: 2, memo: '병원', src: 'me' }, ROWS()[3]], used: 2.5 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x[x.length - 1]), ['', '', '근태'], '직접으로 바뀐 줄에 근태 꼬리표가 남았다');
    //  [지우기] 는 확인 창 없이 그 묶음의 날짜를 지운다. Esc 는 시트만 닫는다
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.key(W.el('lvMemo'), 'Escape');
    assert.ok(!W.sheetOpen() && W.popOpen(), 'Esc 가 시트만 닫지 않았다');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.click('#lvSheetDel');
    const del = W.pend('leaveDelete')[0];
    assert.ok(del && JSON.stringify(del.dates) === JSON.stringify([F]), '[지우기] 가 그 묶음의 날짜를 지우지 않았다');
    assert.ok(!W.el('confirmModal') || !W.el('confirmModal').classList.contains('open'), '지우기에 확인 창이 떴다');
    await W.reply('leaveDelete', ST({ rows: ROWS().slice(2), used: 1.5 }));
    assert.ok(!W.sheetOpen(), '지운 뒤 시트가 닫히지 않았다');
  }
  test('(R) 고치기: 줄을 누르면 그 묶음, 바뀐 것이 없으면 안 보냄, 남은 날과 빠진 날을 leaveSave 한 번에, 근태 줄도 고침, [지우기] 는 확인 없이, Esc 는 시트만', () => run(edit));
  test('(M) 빠진 날 지우기, 바뀜 없음 거르기, 줄 누르기 배선, Esc 시트 닫기를 깨면 고치기 검사가 잡는다', async () => {
    await fails(edit, mutate(app, '  const gone = g ? g.dates.filter(d => !dates.includes(d)) : [];', '  const gone = [];'), /빠진 날/);
    await fails(edit, mutate(app, '  if(g && g.kind === s.kind && g.memo === memo && g.dates.join() === dates.join()){ lvSheetClose(); return; }\n', ''), /바뀐 것이 없는데/);
    await fails(edit, mutate(app, "  const row = t.closest('[data-lvg]'); if(row && LV.groups){ const g = LV.groups[Number(row.dataset.lvg)]; if(g) lvSheetOpen('edit', g); return; }\n", ''), /고치기 시트가 열리지/);
    await fails(edit, mutate(app, '    if(LV.sheet){ lvSheetClose(); return; }\n', ''), /시트만/);
  });

  // ── 주말 줄과 묶음 고치기(주말이 낀 묶음을 고치다 그날을 지우던 결함) ──
  //  토요일과 월요일 줄(종류, 메모 같음)은 두 줄이다. 주말과 공휴일 줄은 늘 혼자 한 줄
  const WK_ROWS = () => [{ date: M, kind: 1, memo: '이사', src: 'me' }, { date: SAT, kind: 1, memo: '이사', src: 'me' }];
  async function weekend(W) {
    await bootCount(W); await openPop(W, ST({ rows: WK_ROWS(), used: 2 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x.slice(0, 3)), [[fmtD(M), '연차', '1'], [fmtD(SAT), '연차', '1']], '토요일과 월요일 줄이 두 줄로 보이지 않는다');
    for (const i of [0, 1]) {
      await W.click(W.qa('#lvRecent .lv-row')[i]);
      await W.click('#lvSheetOk');
    }
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '바뀐 것이 없는 주말 줄 고치기를 보냈다');
    await W.click(W.qa('#lvRecent .lv-row')[1]);
    W.el('lvMemo').value = '이사 준비';
    await W.click('#lvSheetOk');
    const p = W.pend('leaveSave')[0];
    assert.ok(p && JSON.stringify([p.dates, p.remove]) === JSON.stringify([[SAT], undefined]), '토요일 줄 고치기가 그날 하나를 보내지 않았다');
    await W.reply('leaveSave', ST({ rows: WK_ROWS(), used: 2 }));
  }
  //  묶음에 주말이 든 경우(묶음 규칙이 그렇게 접어도): 기간을 그대로 두면 날짜는 묶음의 날짜다. 바뀐 것이 없으면 안 보내고, 메모만 바꾸면 그 날짜 그대로
  async function weekendGroup(W) {
    await bootCount(W); await openPop(W, ST({ rows: WK_ROWS(), used: 2 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x[0]), [`${fmtD(SAT)}~${fmtD(M)}`], '(시험 준비) 묶음 규칙을 끈 앱에서 토요일과 월요일이 한 묶음이 아니다');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.click('#lvSheetOk');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '주말이 든 묶음을 그대로 저장했는데 보냈다(토요일을 지운다)');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvMemo').value = '이사 준비';
    await W.click('#lvSheetOk');
    const p = W.pend('leaveSave')[0];
    assert.ok(p && JSON.stringify([p.dates, p.remove]) === JSON.stringify([[SAT, M], undefined]), '주말이 든 묶음의 메모만 바꿨는데 날짜가 묶음의 날짜가 아니다(토요일이 빠지거나 지워진다)');
    await W.reply('leaveSave', ST({ rows: WK_ROWS(), used: 2 }));
  }
  const noWkJoin = mutate(app, 'lvWorkday(last) && lvWorkday(x.date) && ', '');
  test('(R) 주말 줄: 토요일과 월요일은 두 줄, 바뀐 것이 없으면 안 보냄, 고치면 그날 하나', () => run(weekend));
  test('(R) 주말이 든 묶음: 기간을 그대로 두면 묶음의 날짜로 저장(안 보냄, 메모만 바꾸면 그 날짜 그대로)', () => run(weekendGroup, noWkJoin));
  test('(M) 주말 줄 묶기 규칙이나 묶음 날짜 그대로 쓰기를 빼면 주말 검사가 잡는다', async () => {
    await fails(weekend, noWkJoin, /두 줄/);
    await fails(weekendGroup, mutate(noWkJoin, 'g && from === g.dates[0] && to === g.dates[g.dates.length - 1] ? g.dates.slice() : lvRangeDates(from, to)', 'lvRangeDates(from, to)'), /보냈다|묶음의 날짜/);
  });

  // ── 달별 보기: 두 달에 걸친 묶음은 그 달의 날만 ──
  async function monthSplit(W) {
    let A = `${Y}-06-30`; while (!W.ev(`lvWorkday('${A}')`)) A = addDays(A, -1);
    const B = W.ev(`lvNextWork('${A}')`);
    assert.strictEqual(B.slice(5, 7), '07', '(시험 준비) 6월 마지막 일하는 날 다음이 7월이 아니다');
    const rows = [{ date: B, kind: 1, memo: '여름', src: 'me' }, { date: A, kind: 1, memo: '여름', src: 'me' }];
    await bootCount(W); await openPop(W, ST({ rows, used: 2 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x.slice(0, 3)), [[`${fmtD(A)}~${fmtD(B)}`, '연차', '2']], '(시험 준비) 게이지에서 두 달에 걸친 묶음이 한 줄이 아니다');
    await W.click('[data-lvview="month"]');
    await W.click('#lvBars [data-lvm="6"]');
    assert.deepStrictEqual(W.rows('lvMonRows').map((x) => x.slice(0, 3)), [[fmtD(A), '연차', '1']], '6월 줄에 7월 날까지 든 묶음 전체가 보인다');
    await W.click('#lvBars [data-lvm="7"]');
    assert.deepStrictEqual(W.rows('lvMonRows').map((x) => x.slice(0, 3)), [[fmtD(B), '연차', '1']], '7월 줄에 6월 날까지 든 묶음 전체가 보인다');
    //  그 달 줄을 고치면 그 달의 날만 다룬다
    await W.click(W.qa('#lvMonRows .lv-row')[0]);
    assert.deepStrictEqual([W.el('lvFrom').value, W.el('lvTo').value], [B, B], '7월 줄을 눌렀는데 고치기 기간이 그 달의 날이 아니다');
    W.el('lvMemo').value = '휴가';
    await W.click('#lvSheetOk');
    const p = W.pend('leaveSave')[0];
    assert.ok(p && JSON.stringify([p.dates, p.remove]) === JSON.stringify([[B], undefined]), '달별 줄 고치기가 그 달의 날만 보내지 않았다');
    await W.reply('leaveSave', ST({ rows, used: 2 }));
  }
  test('(R) 달별: 두 달에 걸친 묶음은 그 달의 날만으로 다시 묶어 보이고, 고치기도 그 달의 날만', () => run(monthSplit));
  test('(M) 달별을 전체 묶음으로 거르면 달별 검사가 잡는다', async () => {
    await fails(monthSplit, mutate(app, 'const mg = st ? lvGroups(st.rows.filter(x => x.date.slice(5, 7) === mm)) : [];', 'const mg = st ? groups.filter(g => g.dates.some(d => d.slice(5, 7) === mm)) : [];'), /묶음 전체/);
  });

  // ── 편집 잠금 ──
  async function locked(W) {
    await bootCount(W); await openPop(W);
    W.ev('unsaved = true');
    await W.click('#lvAddOpen');
    W.el('lvFrom').value = F; W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    await W.click('#lvSheetNo');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    await W.click('#lvSheetDel');
    await W.click('#lvSheetNo');
    await W.change(W.el('lvTotal'), '20');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete'), W.count('leaveSetTotal')], [0, 0, 0], '편집 잠금인데 쓰기를 보냈다');
    assert.strictEqual(W.el('lvTotal').value, '15', '잠금으로 막힌 전체 칸을 되돌리지 않았다');
  }
  test('(R) 편집 잠금이면 넣기, 고치기, 지우기, 전체를 보내지 않는다', () => run(locked));
  test('(M) 쓰기 가운데 하나라도 잠금 관문을 빼면 잠금 검사가 잡는다', async () => {
    await fails(locked, mutate(app, '  if(guardEdit()) return;\n  const gone', '  const gone'), /잠금/);
    await fails(locked, mutate(app, "  if(guardEdit()) return;\n  const r = await lvWrite('leaveDelete', { dates: s.g.dates }", "  const r = await lvWrite('leaveDelete', { dates: s.g.dates }"), /잠금/);
    await fails(locked, mutate(app, '  if(guardEdit()){ inp.value = lvFmt(now); return; }\n', ''), /잠금/);
  });

  // ── 일간 보고 뒤, 계정 바뀜 ──
  async function refresh(W) {
    await bootCount(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '', overtime: 0, leave: { hours: 8, kind: '연차', applied: true, failed: false } })`); await settle();
    const p = W.pend('leaveGet');
    assert.strictEqual(p.length, 1, '일간 보고를 보낸 뒤 휴가를 다시 읽지 않았다');
    await W.reply('leaveGet', ST({ used: 4.5 }));
    assert.strictEqual(W.btn(), '휴가 10.5', '다시 읽은 수가 단추에 없다');
    assert.ok(!W.seen.some((m) => /휴가/.test(m)), '메인 창에 휴가 알림이 떴다(보낸 근태 창에만 뜬다)');
    //  계정이 바뀌면 비우고 새 계정으로 다시 읽는다
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    assert.strictEqual(W.btn(), '휴가', '계정이 바뀌었는데 앞 사람의 수가 남았다');
    await W.reply('leaveGet', ST({ used: 0, total: 20 }));
    assert.strictEqual(W.btn(), '휴가 20');
  }
  test('(R) 일간 보고를 보낸 뒤 다시 읽고, 계정이 바뀌면 비우고 다시 읽는다', () => run(refresh));
  //  계정이 바뀌면 쓰기 줄의 기억(want, pend)도 새로 한다. 앞 사람의 가는 중인 전체 16.5 가 새 사람의 같은 16.5 를 거르지 않는다
  async function switchWrite(W) {
    await bootCount(W); await openPop(W);
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    assert.strictEqual(W.count('leaveSetTotal'), 1, '(시험 준비) 앞 사람의 전체 쓰기가 나가지 않았다');
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    await W.reply('leaveGet', ST());
    await W.click('#btnLeave'); await W.reply('leaveGet', ST());
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));   // 앞 사람의 쓰기 회신(버린다)
    const p = W.pend('leaveSetTotal');
    assert.ok(p.length === 1 && p[0].total === 16.5, '계정이 바뀐 뒤 새 사람의 같은 전체 값(16.5)을 보내지 않았다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '휴가 13', '새 사람의 전체 저장이 단추에 없다');
  }
  test('(R) 계정이 바뀌면 쓰기 줄 기억을 비워 새 사람의 같은 쓰기를 거르지 않는다', () => run(switchWrite));
  test('(M) 계정 바뀜에서 쓰기 줄 기억을 비우지 않으면 계정 바뀜 쓰기 검사가 잡는다', async () => {
    await fails(switchWrite, mutate(app, 'LV.want = null; LV.pend = new Set(); ', ''), /같은 전체 값/);
  });
  test('(M) 보고 뒤 다시 읽기나 계정 바뀜 비우기를 빼면 다시 읽기 검사가 잡는다', async () => {
    await fails(refresh, mutate(app, '  try{ lvOnReportSaved(o.date); }catch(_){}', ''), /다시 읽지 않았다/);
    await fails(refresh, mutate(app, 'LV.user = me; LV.cur = null; LV.st = null;', 'LV.user = me; LV.st = null;'), /앞 사람/);
  });

  // ── 근태 창의 알림(보고의 [휴가] 시간) ──
  async function hookToast(src = app) {
    const W = await boot({ url: 'https://tcapp.local/?win=attend', src, full: false });
    try {
      const say = async (leave) => { W.ev(`__reportDailySaved(${JSON.stringify({ date: `${Y}-04-01`, status: '', overtime: 0, leave })})`); await settle(); };
      await say({ hours: 2, kind: null, applied: false, failed: false });
      assert.ok(W.seen.includes('휴가 2시간은 휴가 계산기에 넣지 않았습니다'), '종류와 맞지 않는 [휴가] 시간을 알리지 않았다');
      await say({ hours: 8, kind: '연차', applied: true, failed: false });
      await say(null);
      assert.strictEqual(W.seen.filter((m) => /휴가/.test(m)).length, 1, '넣었거나 휴가 줄이 없는 보고에도 휴가 알림이 떴다');
      await say({ hours: 4, kind: '반차', applied: false, failed: true });
      assert.ok(W.seen.includes('휴가 기록에 넣지 못했습니다'), '휴가 넣기 실패를 알리지 않았다');
    } finally { W.close(); }
  }
  test('(R) 근태 창: [휴가] 시간이 종류와 맞지 않으면 시간을 알리고, 실패도 알리고, 넣었으면 알리지 않는다', () => hookToast());
  test('(M) 알림 조건이나 근태 창 배선을 빼면 근태 창 알림 검사가 잡는다', async () => {
    await assert.rejects(() => hookToast(mutate(app, "  if(h > 0 && !leave.applied) toast(", "  if(false) toast(")), /알리지 않았다/);
    await assert.rejects(() => hookToast(mutate(app, '    try{ lvHookToast(o.leave); }catch(_){}', '')), /알리지 않았다/);
    await assert.rejects(() => hookToast(mutate(app, "  if(h > 0 && !leave.applied) toast(", "  if(h > 0) toast(")), /넣었거나/);
  });

  // ── 늦게 온 읽기, 겹친 쓰기, 해 바뀜, 접힌 단추 ──
  //  쓰기 전에 보낸 읽기가 쓰기 회신보다 늦게 와도 옛 수로 돌아가지 않는다(호스트는 요청을 나란히 처리한다)
  async function stale(W) {
    await bootCount(W); await openPop(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '', overtime: 0 })`); await settle();   // 단추 다시 읽기(쓰기 전에 나감)
    W.ev('lvLoad()'); await settle();                                                               // 팝오버 다시 읽기(쓰기 전에 나감)
    const reads = W.pend('leaveGet');
    assert.strictEqual(reads.length, 2, '쓰기 전 읽기 둘이 나가지 않았다');
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '휴가 13');
    for (const p of reads) { p.__done = true; W.w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(ST()) + ')'); }
    await settle();
    assert.strictEqual(W.btn(), '휴가 13', '쓰기 전에 보낸 읽기가 늦게 와 단추를 옛 수로 덮었다');
    assert.strictEqual(W.el('lvTotal').value, '16.5', '쓰기 전에 보낸 읽기가 늦게 와 팝오버를 옛 수로 덮었다');
    W.ev('lvLoad()'); await settle();
    await W.reply('leaveGet', ST({ total: 17 }));
    assert.strictEqual(W.btn(), '휴가 13.5', '쓰기 뒤에 보낸 읽기를 그리지 않았다');
  }
  test('(R) 쓰기 전에 보낸 읽기가 늦게 와도 쓰기 회신의 값을 덮지 않는다', () => run(stale));
  test('(M) 차례 번호 비교를 빼면 늦은 읽기 검사가 잡는다', async () => {
    await fails(stale, mutate(app, 'const lvOlder = (st, have) => !!have && have.year === st.year && (have.seq || 0) > st.seq;', 'const lvOlder = () => false;'), /옛 수로 덮었다/);
  });

  //  겹친 쓰기: Enter 뒤 change 가 또 와도 한 번만 보내고 값을 지킨다. 가는 중에 다른 값을 적으면 줄을 서서 간다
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
    assert.strictEqual(W.btn(), '휴가 14.5');
  }
  test('(R) 겹친 쓰기: Enter 와 change 는 한 번, 가는 중에 적은 값은 줄을 서서 간다', () => run(overlap));
  test('(M) 줄에 선 값 비교나 쓰기 줄을 빼면 겹친 쓰기 검사가 잡는다', async () => {
    await fails(overlap, mutate(app, "  const want = LV.want && LV.want.year === y ? LV.want : null, now = want ? want.v : LV.st.total;", "  const now = LV.st.total;"), /두 번 보냈다|되돌렸다/);
    await fails(overlap, mutate(app, '    try{ await prev; }catch(_){}\n', ''), /줄을 서지 않았다|끝나기 전에/);
  });

  //  해 바뀜: 켜 둔 채 1월 1일을 넘기면 창 복귀(또는 자정 타이머)에서 단추를 비우고 올해를 읽는다. 새로고침(주입)도 해가 바뀌었으면 다시 읽는다
  const shiftYear = '(function(){ const R = Date, off = ' + (new Date(Y + 1, 0, 2).getTime() - Date.now()) + '; window.Date = class extends R { constructor(...a){ if(a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } }; })()';
  async function rollover(W) {
    await bootCount(W);
    assert.strictEqual(W.btn(), '휴가 11.5');
    W.ev(shiftYear);
    W.w.dispatchEvent(new W.w.Event('focus')); await settle();
    const p = W.pend('leaveGet');
    assert.ok(p.length === 1 && p[0].year === Y + 1, '해가 바뀐 뒤 창으로 돌아와도 올해를 다시 읽지 않았다');
    assert.strictEqual(W.btn(), '휴가', '해가 바뀌었는데 단추가 지난해 수를 보인다');
    await W.reply('leaveGet', ST({ year: Y + 1, used: 0, total: 15, rows: [] }));
    assert.strictEqual(W.btn(), '휴가 15');
  }
  async function rolloverRefresh(W) {
    await bootCount(W);
    W.ev(shiftYear);
    W.ev('lvOnBootApplied()'); await settle();   // 새로고침(같은 계정의 다시 주입)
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
    await W.key(W.el('lvTotal'), 'Escape');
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
