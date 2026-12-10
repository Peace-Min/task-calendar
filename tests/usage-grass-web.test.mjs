// 내 기록 잔디 웹(docs/USAGE-GRASS.md, 2026-12-10)
//
// 이 파일이 지키는 것:
//   (S) 정적: 구획은 사용자 정보 창의 권한 구획 바로 아래, 전환 단추는 기존 .seg/.seg-b, 높이를 정하는 CSS(잔디 자리, 고정 줄, 막대 세 줄),
//       잔디 색 다섯 단계가 밝은 계열과 어두운 계열(html.dark)에 다 있고 서로 다르다, 휴가 단추는 그대로 상단바에 있다.
//   (R) jsdom(메인 창, 가짜 호스트 회신):
//       열 때마다 usageGrassGet 을 읽는다(요청에 칸 없음, 읽는 중에 다시 열어도 한 번). 칸 26주(182칸), 첫 칸은 from, 오늘 뒤의 칸은 숨김.
//       진하기(전체 합 1~2, 3~5, 6~8, 9 이상, 개인과 과제 1, 2~3, 4~5, 6 이상, 근태는 세 번째 단계 하나), 분류 전환(aria-pressed),
//       고정 줄(처음은 오늘, 칸에 올리면 그 날, 건수 없으면 기록 없음), 막대(분류를 쓴 날 수와 비율), 요약 aria-label,
//       실패하면 잔디 자리에 한 줄, 회신 날짜가 틀리면 실패, 칸 크기는 안쪽 폭에 맞춘다.
//       로그인 전에는 숨고 읽지 않는다. 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 구획이 없고 읽지 않는다.
//   (M) 변이: 위 단언마다 앱을 하나씩 깨면 같은 검사가 실패한다.
// 사람 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadAppSource, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();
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
    const md = src.slice(src.indexOf('<div class="overlay hidden" id="userModal">'), src.indexOf('<div class="modal-foot">', src.indexOf('id="userModal"')));
    const perm = md.indexOf('id="usPermSec"'), grass = md.indexOf('id="usGrassSec"');
    assert.ok(perm > 0 && grass > perm, '내 기록 구획이 사용자 정보 창의 권한 구획 아래에 없다');
    assert.match(md, /<div class="set-sec set-sec-top hidden" id="usGrassSec">/, '구획이 기존 구획 틀(.set-sec .set-sec-top)이 아니거나 처음부터 보인다');
    assert.match(md, /<div class="seg seg-auto seg-micro" id="ugSeg" role="group"/, '전환 단추가 기존 .seg 가 아니다');
    const btns = [...md.matchAll(/<button type="button" class="seg-b(?: active)?" data-ug="(\w+)" aria-pressed="(true|false)">([^<]+)<\/button>/g)].map((m) => [m[1], m[2], m[3]]);
    assert.deepStrictEqual(btns, [['all', 'true', '전체'], ['att', 'false', '근태'], ['per', 'false', '개인'], ['prj', 'false', '과제']], '전환 단추 넷(전체, 근태, 개인, 과제)이 아니다');
    //  휴가 단추는 상단바 그대로(이 기능이 옮기지 않는다)
    assert.ok(src.includes('<button class="btn" id="btnLeave" title="휴가 계산기"'), '휴가 단추가 상단바에 없다');
    assert.ok(!/btnLeave|leavePop/.test(md), '사용자 정보 창에 휴가 단추나 계산기가 들어왔다');
  },
  //  높이 고정: 잔디 자리는 칸 크기로만 정해지고, 고정 줄과 막대 세 줄은 정해진 높이다
  height(src) {
    const css = styleOf(src);
    assert.match(css, /\.ug-main\{[^}]*height:calc\(17px \+ 7 \* var\(--ug-c\) \+ 6 \* var\(--ug-g\)\)/, '잔디 자리 높이가 칸 크기로 고정되지 않는다(상태마다 출렁인다)');
    assert.match(css, /\.ug-foot\{[^}]*height:18px/, '고정 줄 높이가 정해지지 않았다');
    assert.match(css, /\.ug-bars\{[^}]*grid-template-rows:repeat\(3,18px\)/, '막대 세 줄 높이가 정해지지 않았다');
    assert.match(css, /\.ug-c\.none\{visibility:hidden\}/, '미래 칸이 자리를 지키며 숨지 않는다');
    assert.match(css, /\.ug-info\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/, '고정 줄이 넘치면 줄이 늘어난다');
  },
  //  색: 다섯 단계가 밝은 계열(:root)과 어두운 계열(html.dark)에 다 있고, 계열 안에서 서로 다르다
  colors(src) {
    const css = styleOf(src);
    for (const [sel, re] of [[':root', /^:root\{ (--ug0:[^}]*)\}/m], ['html.dark', /^html\.dark\{ (--ug0:[^}]*)\}/m]]) {
      const m = re.exec(css);
      assert.ok(m, `${sel} 에 잔디 색이 없다`);
      const v = [0, 1, 2, 3, 4].map((i) => (new RegExp(`--ug${i}:(#[0-9a-f]{6})`).exec(m[1]) || [])[1]);
      assert.ok(v.every(Boolean), `${sel} 에 잔디 다섯 단계가 다 있지 않다`);
      assert.strictEqual(new Set(v).size, 5, `${sel} 의 잔디 다섯 단계 중 같은 색이 있다`);
    }
    for (const t of ['forest', 'sepia', 'contrast']) assert.match(css, new RegExp(`:root\\[data-theme="${t}"\\]\\{ --ug0:`), `${t} 테마의 빈칸 색이 없다`);
  },
};
test('(S) 구획은 권한 아래, 기존 구획 틀과 .seg 단추 넷, 휴가 단추는 상단바 그대로', () => S.markup(app));
test('(S) 높이 고정: 잔디 자리, 고정 줄, 막대 세 줄, 미래 칸은 자리만', () => S.height(app));
test('(S) 잔디 색 다섯 단계가 밝은 계열과 어두운 계열에 있고 서로 다르다', () => S.colors(app));
test('(M) 구획 자리, 단추, 높이, 색을 깨면 (S) 검사가 잡는다', () => {
  const sec = app.slice(app.indexOf('      <!-- 내 기록 잔디(docs/USAGE-GRASS.md'), app.indexOf('<div class="ug-bars" id="ugBars">'));
  assert.throws(() => S.markup(mutate(app, '<div class="set-sec set-sec-top hidden" id="usGrassSec">', '<div class="set-sec set-sec-top" id="usGrassSec">')), /처음부터 보인다/);
  assert.throws(() => S.markup(mutate(app, 'data-ug="prj" aria-pressed="false">과제</button>', 'data-ug="prj" aria-pressed="false">과제 일정</button>')), /단추 넷/);
  assert.ok(sec.length > 0);
  assert.throws(() => S.height(mutate(app, 'height:calc(17px + 7 * var(--ug-c) + 6 * var(--ug-g))', 'min-height:40px')), /출렁인다/);
  assert.throws(() => S.height(mutate(app, '.ug-c.none{visibility:hidden}', '.ug-c.none{display:none}')), /미래 칸/);
  assert.throws(() => S.colors(mutate(app, 'html.dark{ --ug0:#222b3e; --ug1:#1d4433;', 'html.dark{ --ug0:#222b3e; --ug1:#222b3e;')), /같은 색/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('usage-grass-web: jsdom 미설치, 내 기록 잔디 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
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
  const META = { schemaVersion: '27', expectedSchema: '27', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '가상 과제', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  호스트 회신. 오늘은 2026-12-10(목), 첫 칸은 25주 전 주의 일요일 2026-06-14. 웹 시계와 상관없다
  const FROM = '2026-06-14', TODAY = '2026-12-10';
  const DAYS = [
    { d: '2026-06-14', att: 0, per: 1, prj: 0 },   // 전체 1 → l1, 개인 1 → l1
    { d: '2026-07-01', att: 1, per: 2, prj: 0 },   // 전체 3 → l2, 개인 2 → l2
    { d: '2026-09-15', att: 1, per: 4, prj: 1 },   // 전체 6 → l3, 개인 4 → l3
    { d: '2026-11-02', att: 1, per: 6, prj: 3 },   // 전체 10 → l4, 개인 6 → l4, 과제 3 → l2
    { d: '2026-12-01', att: 0, per: 0, prj: 5 },   // 과제 5 → l3, 근태 없음
    { d: TODAY, att: 1, per: 2, prj: 3 },          // 전체 6 → l3
  ];
  const OK = (o = {}) => Object.assign({ ok: true, from: FROM, today: TODAY, days: DAYS }, o);
  const ix = (d) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(FROM + 'T00:00:00Z')) / 86400000);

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
      qa: (s) => [...doc.querySelectorAll(s)],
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
      async open() { w.eval('openUserInfo()'); await settle(); },
      async click(e) { assert.ok(e, '누를 것이 없다'); e.click(); await settle(); },
      cells: () => [...doc.getElementById('ugGrid').children],
      lv: (i) => { const c = W.cells()[i]; const m = /\bl(\d)\b/.exec(c.className); return c.classList.contains('none') ? 'none' : m ? Number(m[1]) : 0; },
      info: () => doc.getElementById('ugInfo').textContent,
      bars: () => [...doc.querySelectorAll('#ugBars [data-ugv]')].map((v) => v.textContent),
      widths: () => [...doc.querySelectorAll('#ugBars [data-ugbar]')].map((b) => b.style.width),
      close: () => { try { w.close(); } catch (_) {} },
    };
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
  async function run(fn, src = app) { const W = await boot({ src }); try { await fn(W); } finally { W.close(); } }
  async function fails(fn, src, re) {
    let err = null;
    try { await run(fn, src); } catch (e) { err = e; }
    assert.ok(err, '깬 앱인데 검사가 통과했다(변이를 잡지 못한다)');
    if (re) assert.match(String(err && err.message), re);
  }
  async function openOk(W, res = OK()) {
    await W.open();
    assert.ok(!W.el('usGrassSec').classList.contains('hidden'), '로그인한 메인 창에서 구획이 숨어 있다');
    const p = W.pend('usageGrassGet');
    assert.strictEqual(p.length, 1, '열 때 내 기록을 읽지 않았다');
    assert.deepStrictEqual(Object.keys(p[0]).filter((k) => k !== 'cmd' && k !== 'reqId'), [], '요청에 칸을 실었다(사람은 호스트 세션 신원이다)');
    await W.reply('usageGrassGet', res);
  }

  // ── 칸과 진하기 ──
  async function grid(W) {
    await openOk(W);
    const cs = W.cells();
    assert.strictEqual(cs.length, 26 * 7, '칸이 26주(182칸)가 아니다');
    const t = ix(TODAY);
    assert.strictEqual(t, 179, '오늘 칸 자리가 다르다');
    assert.deepStrictEqual(cs.map((_, i) => W.lv(i) === 'none').map((x, i) => x ? i : -1).filter((i) => i >= 0), [180, 181], '오늘 뒤의 칸(금, 토)만 숨지 않는다');
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 2, 3], '전체 진하기(합 1~2, 3~5, 6~8, 9 이상)가 다르다');
    assert.strictEqual(W.lv(1), 0, '건수 없는 날이 빈칸이 아니다');
    assert.ok(W.cells()[t].classList.contains('sel'), '처음 고른 칸이 오늘이 아니다');
    assert.ok(W.qa('#ugMonths span').length >= 5, '달 이름이 없다');
    assert.ok(W.qa('#ugMonths span').every((s) => /^\d{1,2}월$/.test(s.textContent)), '달 이름 모양이 다르다');
    assert.strictEqual(W.el('ugMsg').classList.contains('hidden'), true, '성공인데 실패 줄이 보인다');
  }
  test('(R) 열 때 읽고, 칸 26주, 오늘 뒤는 숨김, 전체 진하기 네 단계, 처음 고른 칸은 오늘', () => run(grid));
  test('(M) 미래 칸, 단계 경계, 칸 수를 깨면 칸 검사가 잡는다', async () => {
    await fails(grid, mutate(app, "    if(t > UG.today){ el.className = 'ug-c none'; continue; }\n", ''), /오늘 뒤/);
    await fails(grid, mutate(app, "if(k === 'all') return v <= 2 ? 1 : v <= 5 ? 2 : v <= 8 ? 3 : 4;", "if(k === 'all') return v <= 3 ? 1 : v <= 5 ? 2 : v <= 8 ? 3 : 4;"), /전체 진하기/);
    await fails(grid, mutate(app, 'for(let i = 0; i < UG_WEEKS * 7; i++){', 'for(let i = 0; i < (UG_WEEKS - 4) * 7; i++){'), /26주/);
  });

  // ── 분류 전환 ──
  async function kinds(W) {
    await openOk(W);
    const seg = (k) => W.doc.querySelector(`#ugSeg [data-ug="${k}"]`);
    await W.click(seg('att'));
    assert.deepStrictEqual(W.qa('#ugSeg .seg-b').map((b) => b.getAttribute('aria-pressed')), ['false', 'true', 'false', 'false'], '근태를 눌러도 aria-pressed 가 바뀌지 않는다');
    assert.ok(seg('att').classList.contains('active'), '눌린 단추가 .active 가 아니다');
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [0, 3, 3, 3, 0, 3], '근태 진하기(1건 이상이면 세 번째 단계)가 다르다');
    await W.click(seg('per'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 0, 2], '개인 진하기(1, 2~3, 4~5, 6 이상)가 다르다');
    await W.click(seg('prj'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [0, 0, 1, 2, 3, 2], '과제 진하기가 다르다');
    assert.deepStrictEqual([W.lv(180), W.lv(181)], ['none', 'none'], '분류를 바꾸면 미래 칸이 보인다');
    await W.click(seg('all'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 2, 3], '전체로 돌아와도 진하기가 같지 않다');
    assert.strictEqual(W.cells().length, 182, '분류를 바꾸면 칸 수가 바뀐다');
  }
  test('(R) 분류 전환: aria-pressed, 근태는 세 번째 단계 하나, 개인과 과제 네 단계', () => run(kinds));
  test('(M) 근태 단계나 전환 표시를 깨면 분류 검사가 잡는다', async () => {
    await fails(kinds, mutate(app, "  if(k === 'att') return 3;\n", ''), /근태 진하기/);
    await fails(kinds, mutate(app, "x.setAttribute('aria-pressed', on ? 'true' : 'false'); }\n    ugPaint();", '}\n    ugPaint();'), /aria-pressed/);
  });

  // ── 고정 줄과 막대 ──
  async function infoBars(W) {
    await openOk(W);
    assert.strictEqual(W.info(), '12월 10일 (목) 근태 1건, 개인 2건, 과제 3건', '처음 고정 줄이 오늘이 아니다');
    const over = (i) => { W.cells()[i].dispatchEvent(new W.w.MouseEvent('mouseover', { bubbles: true })); };
    over(1); await settle();
    assert.strictEqual(W.info(), '6월 15일 (월) 기록 없음', '건수 없는 날의 고정 줄이 "기록 없음" 이 아니다');
    assert.ok(W.cells()[1].classList.contains('sel') && !W.cells()[179].classList.contains('sel'), '올린 칸만 골라지지 않는다');
    over(ix('2026-12-01')); await settle();
    assert.strictEqual(W.info(), '12월 1일 (화) 근태 0건, 개인 0건, 과제 5건');
    over(181); await settle();
    assert.strictEqual(W.info(), '12월 1일 (화) 근태 0건, 개인 0건, 과제 5건', '미래 칸에 올려도 고정 줄이 바뀐다');
    //  막대: 쓴 날 수(근태 4일, 개인 5일, 과제 4일)와 비율
    assert.deepStrictEqual(W.bars(), ['4일 31%', '5일 38%', '4일 31%'], '막대 값이 분류를 쓴 날 수와 비율이 아니다');
    assert.deepStrictEqual(W.widths(), ['80%', '100%', '80%']);
    assert.match(W.el('ugGrid').getAttribute('aria-label'), /최근 26주, 기록한 날 6일, 근태 4일, 개인 5일, 과제 4일$/, '잔디의 요약 aria-label 이 없다');
  }
  test('(R) 고정 줄(처음은 오늘, 올린 칸, 기록 없음, 미래 칸은 그대로), 막대(쓴 날 수와 비율), 요약 aria-label', () => run(infoBars));
  async function barsUneven(W) {
    await openOk(W, OK({ days: [{ d: '2026-12-08', att: 1, per: 9, prj: 0 }, { d: '2026-12-09', att: 1, per: 0, prj: 0 }, { d: '2026-12-10', att: 1, per: 0, prj: 0 }] }));
    assert.deepStrictEqual(W.bars(), ['3일 75%', '1일 25%', '0일 0%'], '막대가 건수로 센다(쓴 날 수여야 한다)');
    assert.deepStrictEqual(W.widths(), ['100%', '33%', '0%'], '막대 길이가 가장 큰 분류에 맞춘 비율이 아니다');
  }
  test('(R) 막대는 건수가 아니라 쓴 날 수다', () => run(barsUneven));
  test('(M) 고정 줄 글자, 막대 기준을 깨면 검사가 잡는다', async () => {
    await fails(infoBars, mutate(app, "  if(!ugVal(o, 'all')) return s + ' 기록 없음';\n", ''), /기록 없음/);
    await fails(barsUneven, mutate(app, '    for(const [c] of UG_KINDS) if(o[c] > 0) st[c]++;', '    for(const [c] of UG_KINDS) st[c] += o[c];'), /쓴 날 수/);
  });

  // ── 실패와 다시 읽기 ──
  async function failLine(W) {
    await W.open();
    assert.strictEqual(W.cells().length, 0, '불러오는 중에 칸이 있다');
    assert.deepStrictEqual(W.bars(), ['', '', ''], '불러오는 중에 막대 값이 있다');
    await W.reply('usageGrassGet', { ok: false, error: { kind: 'conn', message: '서버에 연결하지 못했습니다.' } });
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '실패했는데 한 줄이 보이지 않는다');
    assert.strictEqual(W.el('ugMsg').textContent, '기록을 불러오지 못했습니다');
    assert.strictEqual(W.cells().length, 0, '실패했는데 칸이 있다');
    assert.strictEqual(W.info(), '', '실패했는데 고정 줄이 있다');
    assert.strictEqual(W.qa('#ugBars > *').length, 9, '실패하면 막대 줄이 사라진다(높이가 바뀐다)');
    //  다시 열면 새로 읽고 성공하면 한 줄이 사라진다
    await W.open();
    assert.strictEqual(W.pend('usageGrassGet').length, 1, '다시 열어도 새로 읽지 않는다');
    await W.reply('usageGrassGet', OK());
    assert.ok(W.el('ugMsg').classList.contains('hidden'), '성공했는데 실패 줄이 남았다');
    assert.strictEqual(W.cells().length, 182);
    //  회신 날짜가 틀리면(일요일 아님, 26주 밖) 실패다
    await W.open(); await W.reply('usageGrassGet', OK({ from: '2026-06-15' }));
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), 'from 이 일요일이 아닌데 그렸다');
    await W.open(); await W.reply('usageGrassGet', OK({ from: '2026-05-31' }));
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '26주보다 긴 범위를 그렸다');
    //  읽는 중에 다시 열어도 한 번만 읽는다
    await W.open(); await W.open();
    assert.strictEqual(W.pend('usageGrassGet').length, 1, '읽는 중에 다시 열면 두 번 읽는다(재진입 가드)');
    await W.reply('usageGrassGet', OK());
    assert.strictEqual(W.cells().length, 182);
  }
  test('(R) 실패하면 잔디 자리에 한 줄, 다시 열면 새로 읽음, 회신 날짜가 틀리면 실패, 읽는 중 재진입 가드', () => run(failLine));
  test('(M) 실패 줄, 날짜 확인, 재진입 가드를 깨면 실패 검사가 잡는다', async () => {
    await fails(failLine, mutate(app, "  msg.textContent = fail ? '기록을 불러오지 못했습니다' : '';", "  msg.textContent = '';"), /기록을 불러오지/);
    await fails(failLine, mutate(app, ' || new Date(f).getUTCDay() !== 0 ||', ' ||'), /일요일/);
    await fails(failLine, mutate(app, '  if(!currentUser || UG.busy) return;\n  UG.busy = true;', '  if(!currentUser) return;\n  UG.busy = true;'), /재진입/);
  });

  // ── 칸 크기 ──
  async function fit(W) {
    const wrap = W.el('ugWrap'), sec = W.el('usGrassSec');
    const at = async (px) => { Object.defineProperty(wrap, 'clientWidth', { configurable: true, get: () => px }); await W.open(); await W.reply('usageGrassGet', OK()); return [sec.style.getPropertyValue('--ug-c'), sec.style.getPropertyValue('--ug-g')]; };
    assert.deepStrictEqual(await at(500), ['11px', '3px'], '넓을 때 칸이 11px, 간격 3px 이 아니다');
    assert.deepStrictEqual(await at(300), ['8px', '2px'], '창 폭 400px(안쪽 300px)에서 26주가 들어가게 줄지 않는다');
    const step = W.ev('UG.step');
    assert.ok(20 + 26 * step <= 300, '좁을 때 26열이 안쪽 폭을 넘는다(가로 스크롤)');
    const left = W.qa('#ugMonths span').map((s) => parseInt(s.style.left, 10));
    assert.ok(left.every((x) => x % step === 0 && x <= 24 * step), '달 이름 자리가 열 폭에 맞지 않거나 끝 열에 붙는다');
  }
  test('(R) 칸 크기는 안쪽 폭에 맞춘다(넓으면 11px, 좁으면 줄여 26주가 들어간다)', () => run(fit));
  test('(M) 폭 맞춤을 빼면 칸 크기 검사가 잡는다', async () => {
    await fails(fit, mutate(app, 'w > 0 ? Math.floor((w - 20) / UG_WEEKS) : 14', '14'), /26주가 들어가게/);
  });

  // ── 로그인 전, 다른 창 ──
  async function loggedOut(W) {
    W.ev('currentUser = null'); await W.open();
    assert.ok(W.el('usGrassSec').classList.contains('hidden'), '로그인 전인데 구획이 보인다');
    assert.strictEqual(W.count('usageGrassGet'), 0, '로그인 전인데 읽었다');
  }
  test('(R) 로그인 전에는 숨고 읽지 않는다', () => run(loggedOut));
  async function otherWins(src = app) {
    for (const u of ['?peer=1', '?peerwin=1', '?win=admin', '?win=attend']) {
      const W = await boot({ url: 'https://tcapp.local/' + u, src, full: false });
      try {
        assert.ok(!W.el('usGrassSec'), `${u}: 내 기록 구획이 있다(메인 창에만)`);
        assert.strictEqual(W.ev('UG.on'), false, `${u}: 잔디가 켜져 있다`);
        W.ev('ugLoad()'); await settle();
        assert.strictEqual(W.count('usageGrassGet'), 0, `${u}: 내 기록을 읽었다`);
      } finally { W.close(); }
    }
    const W = await boot({ src, full: false, host: false });
    try { assert.ok(!W.el('usGrassSec'), '브라우저 단독: 내 기록 구획이 있다'); } finally { W.close(); }
  }
  test('(R) 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 구획이 없고 읽지 않는다', () => otherWins());
  test('(M) 창 판정을 늘 켜거나 로그인 판정을 빼면 검사가 잡는다', async () => {
    await assert.rejects(() => otherWins(mutate(app, 'UG.on = !!(HOST && !PEER && !SUBWIN);', 'UG.on = true;')), /구획이 있다|켜져 있다/);
    await fails(loggedOut, mutate(app, "  sec.classList.toggle('hidden', !currentUser);\n  if(!currentUser || UG.busy) return;", "  sec.classList.toggle('hidden', false);\n  if(!currentUser || UG.busy) return;"), /로그인 전/);
  });
}
