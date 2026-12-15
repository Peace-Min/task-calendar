// 개인 달력: 보이는 다른 달 칸을 눌러도 달을 옮기지 않기(docs/PERSONAL-OUTMONTH-SELECT.md, 2026-12-02).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 지키는 것:
//   ① 월 화면에서 지금 그리드에 보이는 다른 달 칸을 클릭이나 Enter, Space 로 고르면 달은 그대로, 선택과 패널만 그 날(O1, O2).
//   ② 달력에서 직접 고르는 곳(칸, 칩, +n, 칸 Enter, 나란히 보기 오른쪽)만 stay 를 넘긴다. 검색 열기, 할 일 목록 열기, 놓기는 지금처럼 그 달로(정적, O4).
//   ③ 그리드에 없는 날짜는 stay 여도 그 달로 간다(O5). ‹ › 는 보는 달 기준(O6). 주 화면으로 바꿔도 고른 날 그대로(O7).
// 날짜는 고정 값(show 로 달과 선택을 정한다, 오늘에 기대지 않는다).
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const src = loadPageSource('main');

function mutate(from, to, base) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${from.slice(0, 80)}`);
  return out;
}
// JS 주석 제거(문자열·템플릿 리터럴은 보존) — 계약이 보는 것은 코드지 설명 글자가 아니다.
function stripJs(s) {
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < s.length) { if (s[j] === '\\') { j += 2; continue; } if (s[j] === c) { j++; break; } j++; }
      out += s.slice(i, j); i = j; continue;
    }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return out;
}
//  배선 구간 — 시작 앵커부터 끝 앵커 직전까지(주석 제거).
function slice(app, from, to) {
  const i = app.indexOf(from);
  assert.ok(i > 0, `앵커를 찾지 못했다: ${from}`);
  const j = app.indexOf(to, i + from.length);
  assert.ok(j > i, `끝 앵커를 찾지 못했다: ${to}`);
  return stripJs(app.slice(i, j));
}

const MUT = {
  //  selectDate 가 stay 를 무시한다(예전 동작)
  noStay: (s) => mutate("const stayHere = !wkMode && !!(opt && opt.stay)", "const stayHere = false && !!(opt && opt.stay)", s),
  //  검색 열기에도 stay 를 넘긴다(범위 밖)
  gotoStay: (s) => mutate("if(filterCats !== null || !viewKinds.ev){ filterCats = null; viewKinds.ev = true; renderFilterbar(); }\n  selectDate(ds);",
                          "if(filterCats !== null || !viewKinds.ev){ filterCats = null; viewKinds.ev = true; renderFilterbar(); }\n  selectDate(ds, {stay:true});", s),
};

/* ── 정적: stay 를 넘기는 곳과 넘기지 않는 곳 ─────────────────────────── */
function staticCalls(app) {
  const code = stripJs(app);
  const calls = code.match(/selectDate\([^;\n]*?\)/g) || [];
  const withStay = calls.filter((c) => /\{stay:true\}/.test(c));
  //  그리드 클릭(칩 둘, +n, 칸), Enter, 나란히 보기(칩, +n, 칸) = 8
  assert.strictEqual(withStay.length, 8, 'stay 를 넘기는 곳이 8 이 아니다: ' + withStay.join(' | '));
  const g = slice(app, "function goto(ds, entryId){", "\n}");
  assert.ok(/selectDate\(ds\)/.test(g) && !/stay/.test(g), '검색 열기(goto)는 stay 없이 그 달로 가야 한다');
  const k = slice(app, "case 'Enter': case ' ':", "default: return;");
  assert.ok(/selectDate\(ds, \{stay:true\}\)/.test(k), '칸 Enter, Space 가 stay 를 넘기지 않는다');
  const drop = app.match(/selectDate\(target\)/g) || [];
  assert.strictEqual(drop.length, 2, '끌어 놓기의 selectDate(target) 두 곳이 그대로가 아니다');
  assert.ok(/flashTodoId = id;\s*selectDate\(go\);/.test(code), '할 일 전체 목록 열기는 stay 없이 그 달로 가야 한다');
}
test('정적: 달력에서 직접 고르는 8곳만 stay, 검색, 할 일 목록, 놓기는 그대로', () => staticCalls(src));
test('변이s: 검색 열기에 stay 를 넣으면 정적이 잡는다', () => {
  assert.throws(() => staticCalls(MUT.gotoStay(src)), /8 이 아니다|goto/);
});

const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
const quietConsole = () => (jsdomMod && jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined);

if (!JSDOM) {
  skip('personal-outmonth-select: jsdom 미설치 — 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const META = { schemaVersion: '12', expectedSchema: '12', schemaMismatch: false, rev: 1, canWrite: true, userId: 7 };
  const CA = '2026-09-01T00:00:00Z';
  const ENT = (id, date, extra) => Object.assign({ id, date, title: '업무 ' + id, categoryId: 'c-a', allDay: true, startTime: '', endTime: '',
    memo: '', location: '', source: '', commits: [], createdAt: CA, updatedAt: CA }, extra || {});
  const TODO = (id, due, extra) => Object.assign({ id, text: '할 일 ' + id, done: false, categoryId: 'c-a', due, endDate: '',
    prio: 'normal', createdAt: CA }, extra || {});
  const DATA = {
    categories: [{ id: 'c-a', name: '알파', color: '#3e5be0', desc: '', gitRepo: '', svnRepo: '', createdAt: CA }],
    entries: [
      ENT('e-r', '2026-09-29', { endDate: '2026-10-02', title: '프로젝트 포팅 진행 중' }),   // 기간(9/29~10/2)
      ENT('e-s', '2026-10-07', { title: '단일일 회의' }),
      ENT('e-d', '2026-12-02', { title: '12월 회의' }),                                    // 단일일
      ENT('e-w', '2026-09-03', { title: '주간 점검', recur: { freq: 'weekly', interval: 1 } }), // 매주 목요일
    ],
    todos: [
      TODO('t-r', '2026-09-29', { endDate: '2026-10-02', text: '포팅 체크리스트' }),          // 기간 할 일
    ],
    rooms: ['201호'],
  };

  function boot(source) {
    const log = [];
    const handlers = { saveState: { ok: true } };
    const dom = new JSDOM(source, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'https://tcapp.local/',
      virtualConsole: quietConsole(),
      beforeParse(win) {
        win.chrome = { webview: {
          postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} log.push({ post: o && o.cmd, msg: o }); },
          addEventListener() {}, removeEventListener() {},
        } };
        if (typeof win.crypto === 'undefined') {
          win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        }
        win.scrollTo = () => {};
        win.Element.prototype.scrollIntoView = function(){};   //  검색 열기의 강조 스크롤(jsdom 에 없음)
        //  시계는 멈춰 둔다 — 강조(flash) 해제 타이머·토스트 타이머가 시험 중에 끼어들지 않게.
        win.setTimeout = () => 0;
        win.clearTimeout = () => {};
      },
    });
    const w = dom.window;
    w.__fakeReply = (cmd, params) => {
      log.push({ req: cmd, params });
      const h = handlers[cmd];
      const r = typeof h === 'function' ? h(params) : h;
      return (r && typeof r.then === 'function') ? r : Promise.resolve(r === undefined ? { ok: false, error: 'no handler' } : r);
    };
    w.eval('hostRequest = function(cmd, params){ return window.__fakeReply(cmd, params || {}); };');
    const sess = log.find((x) => x.post === 'userSessionGet');
    if (sess) w.eval('__hostReply(' + JSON.stringify(sess.msg.reqId) + ', ' + JSON.stringify({ ok: true, user: { loginId: 'hjlee', name: '이현진' } }) + ')');
    const doc = w.document;
    return {
      w, log, doc,
      ev: (code) => w.eval(code),
      evJSON: (code) => JSON.parse(w.eval('JSON.stringify(' + code + ')')),
      applyState: (data) => w.eval('__applyState(' + JSON.stringify(JSON.stringify(data)) + ',' + JSON.stringify(META) + ')'),
      //  보고 있는 달·선택 날짜를 정한다(오늘 날짜에 기대지 않는다).
      show: (y, m, sel) => w.eval(`view = {y:${y}, m:${m}}; selectedDate = '${sel}'; focusDs = null; renderAll();`),
      view: () => JSON.parse(w.eval('JSON.stringify(view)')),
      sel: () => w.eval('selectedDate'),
      tabs: () => doc.querySelectorAll('#dpTabs, #dayPanel [role=tab]').length,   // 패널에 탭은 없다(PERSONAL-PANEL §2.1)
      title: () => doc.getElementById('btnTitle').textContent,
      //  그 날짜를 덮는 막대(내 창, .gridrow 의 .chip-bar). 누를 자리(__at = 그 날짜)를 실어 돌려준다 → press 가 그 칸 가운데를 누른다.
      evChip: (date, id) => barAt(doc, date, `[data-id="${id}"]`),
      todoChip: (date, id) => barAt(doc, date, `[data-todo="${id}"]`),
      //  2026-11-06(docs/DAY-PANEL-CARDS.md): 패널 일정은 다시 카드(.card)이고 강조하면 그 카드가 .flash
      card: (id) => doc.querySelector(`#dpBody .card[data-id="${id}"]`),
      todoRow: (id) => doc.querySelector(`#dpBody .todo-row[data-id="${id}"]`),
      selCells: () => [...doc.querySelectorAll('#grid .cell.sel')].map((c) => c.dataset.date),
      close: () => { try { w.close(); } catch (_) {} },
    };
  }
  async function withBoot(source, fn) {
    const W = boot(source);
    try {
      W.applyState(DATA);
      await settle();
      return await fn(W);
    } finally { W.close(); }
  }

  const cellOf = (doc, ds) => doc.querySelector('#grid .cell[data-date="' + ds + '"]');
  function click(el, what) {
    assert.ok(el, what + ' 이(가) 그리드에 없다');
    el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  }
  function key(el, k) {
    el.dispatchEvent(new el.ownerDocument.defaultView.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  }
  const V = (y, m) => ({ y, m });

  const checks = {
    //  O1: 2026년 11월(11/1 일요일 시작, 끝 줄에 12/1~12/5) 화면에서 흐린 12/1 칸 클릭
    async o1(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        const c = cellOf(W.doc, '2026-12-01');
        assert.ok(c && c.classList.contains('dim'), '11월 달력에 흐린 12/1 칸이 없다(전제)');
        click(c, '12/1 칸');
        assert.deepStrictEqual(W.view(), V(2026, 10), '보이는 12/1 칸을 눌렀는데 달이 바뀌었다: ' + JSON.stringify(W.view()));
        assert.strictEqual(W.title(), '2026년 11월');
        assert.strictEqual(W.sel(), '2026-12-01', '선택이 12/1 이 아니다');
        assert.deepStrictEqual(W.selCells(), ['2026-12-01'], '선택 표시가 12/1 칸 하나가 아니다');
        const c2 = cellOf(W.doc, '2026-12-01');
        assert.ok(c2.classList.contains('dim'), '선택해도 다른 달 흐림은 그대로여야 한다');
        assert.strictEqual(c2.getAttribute('tabindex'), '0', '키보드 포커스 칸이 12/1 로 옮겨지지 않았다');
        assert.ok(/12/.test(W.doc.getElementById('dpHead').textContent) && /1/.test(W.doc.getElementById('dpHead').textContent), '패널 머리가 12/1 이 아니다: ' + W.doc.getElementById('dpHead').textContent);
        //  이 달 칸 클릭은 지금처럼
        click(cellOf(W.doc, '2026-11-20'), '11/20 칸');
        assert.deepStrictEqual(W.view(), V(2026, 10));
        assert.strictEqual(W.sel(), '2026-11-20');
      });
    },
    //  O2: 칸에서 Enter, Space
    async o2(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        key(cellOf(W.doc, '2026-12-03'), 'Enter');
        assert.deepStrictEqual(W.view(), V(2026, 10), 'Enter 로 보이는 12/3 칸을 골랐는데 달이 바뀌었다');
        assert.strictEqual(W.sel(), '2026-12-03');
        key(cellOf(W.doc, '2026-12-05'), ' ');
        assert.deepStrictEqual(W.view(), V(2026, 10), 'Space 로 고른 12/5 에서 달이 바뀌었다');
        assert.strictEqual(W.sel(), '2026-12-05');
      });
    },
    //  O3: 칩(단일일 일정)과 할 일 칩, 다른 달 칸
    async o3(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        const chip = W.doc.querySelector('#grid .chip[data-id="e-d"]');
        assert.ok(chip, '12/2 일정 칩이 11월 달력에 없다(시드 문제)');
        click(chip, '12/2 일정 칩');
        assert.deepStrictEqual(W.view(), V(2026, 10), '보이는 12/2 칩을 눌렀는데 달이 바뀌었다');
        assert.strictEqual(W.sel(), '2026-12-02');
      });
    },
    //  O4: 검색 열기(goto)는 지금처럼 그 달로
    async o4(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        W.ev("goto('2026-12-02', 'e-d')");
        assert.deepStrictEqual(W.view(), V(2026, 11), '검색 열기는 12월로 가야 한다');
        assert.strictEqual(W.sel(), '2026-12-02');
      });
    },
    //  O5: 그리드에 없는 날은 stay 여도 그 달로, stay 없는 호출은 지금처럼
    async o5(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        W.ev("selectDate('2027-01-15', {stay:true})");
        assert.deepStrictEqual(W.view(), V(2027, 0), '그리드에 없는 날을 stay 로 골랐는데 그 달로 가지 않았다');
        W.show(2026, 10, '2026-11-15');
        W.ev("selectDate('2026-12-01')");
        assert.deepStrictEqual(W.view(), V(2026, 11), 'stay 없는 selectDate 는 지금처럼 그 달로 가야 한다');
      });
    },
    //  O6: 다른 달 칸을 고른 뒤 ‹ › 는 보는 달 기준, O7: 주 화면으로 바꿔도 고른 날 그대로
    async o6(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        click(cellOf(W.doc, '2026-12-01'), '12/1 칸');
        W.ev('moveMonth(-1)');
        assert.deepStrictEqual(W.view(), V(2026, 9), '‹ 가 보는 달(11월) 기준이 아니다');
        W.show(2026, 10, '2026-11-15');
        click(cellOf(W.doc, '2026-12-01'), '12/1 칸');
        W.ev('moveMonth(1)');
        assert.deepStrictEqual(W.view(), V(2026, 11), '› 가 보는 달(11월) 기준이 아니다');
      });
    },
    async o7(source) {
      await withBoot(source, async (W) => {
        W.show(2026, 10, '2026-11-15');
        click(cellOf(W.doc, '2026-12-01'), '12/1 칸');
        W.ev("setCalView('week')");
        try {
          assert.strictEqual(W.sel(), '2026-12-01', '주 화면으로 바꾸니 고른 12/1 이 다른 날로 바뀌었다');
          assert.ok(cellOf(W.doc, '2026-12-01'), '주 화면에 12/1 이 없다');
        } finally { W.ev("setCalView('month')"); }
      });
    },
  };

  test('O1: 11월 화면의 흐린 12/1 칸 클릭 → 달 그대로, 선택과 패널 12/1', () => checks.o1(src));
  test('O2: 다른 달 칸 Enter, Space → 달 그대로', () => checks.o2(src));
  test('O3: 다른 달 칸의 일정 칩 → 달 그대로', () => checks.o3(src));
  test('O4: 검색 열기는 지금처럼 그 달로', () => checks.o4(src));
  test('O5: 그리드에 없는 날, stay 없는 호출은 그 달로', () => checks.o5(src));
  test('O6: 다른 달 칸을 고른 뒤 ‹ › 는 보는 달 기준', () => checks.o6(src));
  test('O7: 다른 달 칸을 고른 뒤 주 화면으로 바꿔도 그 날 그대로', () => checks.o7(src));
  test('변이①: selectDate 가 stay 를 무시하면 O1 이 잡는다', async () => {
    await assert.rejects(() => checks.o1(MUT.noStay(src)), /달이 바뀌었다/);
  });
  test('변이②: stay 를 무시하면 O2 도 잡는다', async () => {
    await assert.rejects(() => checks.o2(MUT.noStay(src)), /달이 바뀌었다/);
  });
  test('변이③: 검색 열기에 stay 를 넣으면 O4 가 잡는다', async () => {
    await assert.rejects(() => checks.o4(MUT.gotoStay(src)), /12월로 가야/);
  });
}
