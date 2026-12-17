// 근태 주간보고(docs/ATTENDANCE-PLAN.md §13, §14, 결정 13, 14) 웹 시험. §13.5, §14.5 의 웹 항목.
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//   결정 14(2026-10-30): 진행사항, 차주계획은 자유 글 한 칸이고 과제투입시간은 진행사항과 따로 움직이는 목록(맨먼스 원천)이다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 근태 창 허용 목록에 reportWeeklyList, netcusWeekSubmit 이 있다. 위젯 주간 전송은 회의내용(resultwork)을 실린 요청에만 붙인다
//       (보고서 창의 옛 요청은 그대로). 미리보기 색은 :root 의 --nf-* 토큰이다. 주간 화면 문구에 금지 기호가 없다.
//   (U) 순수: 진행사항, 차주계획 조립(빈 내용은 `-`, 블록 사이 빈 줄, 과제 미정은 빼기), 과제투입시간(진행사항을 따라감, `-----`, `합계 : n`),
//       제목 규칙 둘(달력에서 고른 달의 몇째 줄, 월요일이 든 달), 주 고르기 달력의 줄, 되살리기(`[과제명]` 머리, 캘린더에 없는 이름은 미정, `-` 는 빈 내용),
//       일간 모으기(날마다 그대로 이어 붙임, 시간 합계, 시간만 있는 과제, 과제 미정은 넣지 않음), 막는 규칙.
//   (B) jsdom 브라우저: [일간][주간] 전환과 기억, 목록(작성 중, 최근이 위, 번호), [작성]은 이번 주이고 화면 전환, 편집 네 칸,
//       과제투입시간이 진행사항을 따라감과 합계, 시간 칸 범위, 주 고르기 달력과 제목, 미리보기가 인트라넷 폼 모양이고 보낼 글과 같음,
//       막는 규칙(진행사항 없음, 과제 미정), 임시 저장(안내 없이 되살리기)과 [전체 초기화], [‹ 목록]과 묻기, 브라우저 보내기는 잠그지 않는다.
//       화면에 보이는 것을 되풀이하는 안내 글이 없다(2026-10-29 UI 검토): 목록 아래 안내 줄, 제목 기준 표시, 진행사항과 차주계획 수,
//       빈 블록 안내, 회의내용 (자유롭게), 미리보기 줄 수. 머리는 [‹ 목록] | 주간 보고 ‹ 제목 (기간) › 이고 [전체 초기화]는 기간, 제목 줄 끝.
//   (W) jsdom 위젯 메인 창: 목록이 reportWeeklyList 회신과 임시 저장을 합친다, 행과 [작성]은 attendOpen(kind 'week') 하나, __reportWeeklySaved 는 목록을 다시 읽는다.
//   (A) jsdom 근태 창: 주간 payload 는 주간 편집을 보이고 일간 화면을 숨긴다, 처음 여는 주는 두 가져오기(reportDailyList 그 주 7일, reportWeeklyList 지난주)로
//       채우고 그것이 처음 상태다, 완료한 주는 DB 기록으로 연다, 가져오기 단추, 보내기(netcusWeekSubmit 의 네 칸과 resultwork, &nbsp;, 잠금),
//       성공 회신 뒤 처음 상태, __reportWeeklySaved 가 보낸 모양의 임시 저장만 지운다, 창 안 목록과 ‹ ›, 닫기 지키기, 새로고침은 과제 목록만 바꾼다.
//       [인트라넷에서 확인](2026-11-06): 그 주를 쓴 기록이 있을 때만 보이고 netcusViewWeek(sdate, edate)를 청한다(일간 #atIntra 와 같은 단추, 같은 처리).
//   (F23) 월별 주간보고(2026-11-27): 그 달 달력 줄마다 카드, 과제 id 로 세기, 걸친 주가 두 달에서 같은 제목, 상태, 시간, 처음 쓰는 주는 보고 있는 달 기준 제목으로 연다,
//       키보드, 근태 창 목록 머리의 ‹ 오늘 ›. 막대는 2026-12-11 안 C(docs/WEEKLY-BAR-UX-REVIEW.md 4.3): 카드마다 40시간 자(넘으면 8의 배수로 올림),
//       근무 시간 바탕 칸(공휴일 뺀 평일 x 8), 과제 전부 많은 순 조각(묶음 없음, 왼쪽 = 정확한 누적 비율), 8시간 눈금 줄, 범례는 과제 전부와 시간,
//       색 겹침 빗금, 범례 마우스 강조, aria-label 에 과제 전부. 변이 F23-1~5.
//   (M) 변이: 빈 내용 `-` 빼기, 과제투입시간이 진행사항을 따라가지 않게 하기, 진행사항 없음 막기 빼기, 임시 저장 지우기 조건 빼기를 같은 검사가 잡는다.
// ★ 회사 사이트에는 아무것도 보내지 않는다. chrome.webview.postMessage 와 hostRequest 를 가로채 보기만 한다.
// 생략 규약: jsdom 이 없으면 (U)(B)(W)(A)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, pinToday, PIN_MONTH_END, PIN_MONTH_START } from './harness.mjs';

const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}

// ══ (S) 정적 ══════════════════════════════════════════════════════════
test('(S) 근태 창 허용 목록에 주간 기록 읽기와 주간 폼 채우기가 있다', () => {
  const m = /const ATTENDWIN_CMD = new Set\(\[([\s\S]*?)\]\);/.exec(app);
  assert.ok(m, 'ATTENDWIN_CMD 를 찾지 못했다');
  const set = [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
  for (const c of ['reportWeeklyList', 'netcusWeekSubmit']) assert.ok(set.includes(c), c + ' 가 근태 창 허용 목록에 없다');
  assert.ok(!set.includes('netcusWeekMerge'), 'netcusWeekMerge 가 되살아났다');
});
test('(S) 위젯 주간 전송은 resultwork 를 실린 요청에만 붙인다(보고서 창의 옛 요청은 그대로)', () => {
  const a = app.indexOf('const WidgetPlatform = {'), b = app.indexOf('const BrowserPlatform = {', a);
  const w = app.slice(a, b);
  assert.ok(/submitWeekly\(p\)\{ hpost\(Object\.assign\(\{ cmd: 'netcusWeekSubmit', sdate: p\.fields\.sdate, edate: p\.fields\.edate, subject: p\.fields\.subject, content: p\.fields\.content, endwork: p\.fields\.endwork, planwork: p\.fields\.planwork \}/.test(w), '주간 전송의 기본 칸이 바뀌었다');
  assert.ok(/typeof p\.fields\.resultwork === 'string' \? \{ resultwork: p\.fields\.resultwork \} : \{\}/.test(w), 'resultwork 를 실린 요청에만 붙이지 않는다');
});
test('(S) 과제투입시간은 한 줄에 과제 하나(세로 목록, 칸 폭 고정)이고, 주간 화면에 반짝임이 없다(2026-10-30 사용자: 정적인 화면)', () => {
  assert.ok(app.includes('.aw-hours{display:flex;flex-direction:column;'), '과제투입시간이 세로 한 줄 목록이 아니다');
  assert.ok(app.includes('.aw-hr{display:grid;grid-template-columns:10px minmax(0,1fr) 64px 24px;'), '과제투입시간 줄의 칸 폭이 고정이 아니다');
  assert.ok(!/aw-flash|awFlash/.test(app), '주간 화면에 반짝임이 남아 있다');
  assert.ok(/\.at-list\{[^}]*scrollbar-gutter:stable/.test(app), '스크롤바가 생길 때 폭이 줄어 패널이 밀린다(scrollbar-gutter:stable 없음)');
  assert.ok(!/\.aw-form\{[^}]*overflow:hidden/.test(app), '주간 표가 넘치는 내용을 숨겨 과제 추가 패널이 잘린다');
  const pick = app.slice(app.indexOf('function awAddPick('), app.indexOf('function awCatNew('));
  assert.ok(pick.includes('awHoursRender();') && !pick.includes('awRender()') && !/scrollIntoView/.test(pick), '과제 추가가 화면 전체를 다시 그리거나 스크롤을 옮긴다');
});

test('(S) 미리보기 색은 :root 의 --nf-* 토큰이고(테마와 상관없이), 주간 화면 문구에 엠 대시, en 대시, 낫표, 띄어 쓴 가운데 점이 없다', () => {
  const root = app.slice(app.indexOf(':root{'), app.indexOf('}', app.indexOf(':root{')));
  for (const t of ['--nf-paper', '--nf-ink', '--nf-edge', '--nf-th', '--nf-td', '--nf-box']) assert.ok(new RegExp(t + ':#[0-9a-f]{6};').test(root), t + ' 토큰이 :root 에 없다');
  assert.ok(/\.nf\{background:var\(--nf-paper\);color:var\(--nf-ink\)/.test(app), '.nf 가 토큰을 쓰지 않는다');
  const h0 = app.indexOf('<div class="at-ed aw-ed hidden" id="awEd"'), h1 = app.indexOf('id="awSend"', h0);
  const j0 = app.indexOf('/* ===== 근태 주간보고(docs/ATTENDANCE-PLAN.md §13, 결정 13'), j1 = app.indexOf('function awInit(){', j0);
  assert.ok(h0 > 0 && h1 > h0 && j0 > 0 && j1 > j0);
  for (const part of [app.slice(h0, h1), app.slice(j0, j1)]) {
    assert.ok(!/[—–「」]/.test(part), '금지 기호가 있다');
    assert.ok(!/(^|\s)·|·(\s|$)/m.test(part), '띄어 쓴 가운데 점이 있다');
  }
});

// ══ jsdom ═════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('attendance-weekly-web: jsdom 미설치, 주간보고 화면 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  //  today = 창의 오늘(돌린 날에 기대지 않게 고정한다)
  function boot(src, url, host, today = PIN_MONTH_END) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        pinToday(win, today);
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posted.push(o || { raw: String(m) }); }, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;   // 브라우저 보내기의 netcus 창 열기를 막는다(회사 사이트에 가지 않는다)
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
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  const blur = (X, sel) => X.$(sel).dispatchEvent(new X.w.FocusEvent('focusout', { bubbles: true }));
  const md = (ds) => `${Number(ds.slice(5, 7))}/${Number(ds.slice(8, 10))}`;   // '2026-11-23' 을 '11/23' 으로(기간 단추 글)
  const shown = (X, sel) => { const e = X.$(sel); return !!e && !e.classList.contains('hidden'); };
  const esc = (X) => X.doc.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const clearDrafts = (X) => X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && (k.indexOf('tc_attWDraft:')===0 || k.indexOf('tc_attDraft:')===0 || k==='tc_attKind')) localStorage.removeItem(k); } })()");

  const CA = '2026-07-01T00:00:00.000Z';
  const CATS = [
    { id: 'c-a', name: '알파', color: '#3e5be0', desc: '', createdAt: CA },
    { id: 'c-b', name: '베타', color: '#2e9e6b', desc: '', createdAt: CA },
    { id: 'c-c', name: '감마', color: '#d97706', desc: '', createdAt: CA },
    { id: 'c-d', name: '휴가', color: '#5b6b7d', desc: '', createdAt: CA },
  ];
  const NAMES = CATS.map((c) => c.name);
  const stateFor = () => ({ categories: CATS, entries: [], todos: [], rooms: [], attendance: {}, taskHours: {}, reportMarker: '-', reportMarkerCustom: '', reportIndent: 2 });
  const MON = '2026-10-26', SAT = '2026-10-31';   // 회사 보고 기간 = 10/26(월) ~ 10/31(토). 10월 달력 다섯째 줄, 월요일이 든 달 = 10월
  function bootBrowser(today) {
    const X = boot(app, 'https://tcapp.local/', false, today);
    X.T = X.ev('todayYmd()');
    X.ev('state = ' + JSON.stringify(stateFor()) + ';');
    clearDrafts(X);
    return X;
  }
  //  화면 조작: 과제투입시간 목록에 과제 더하기(실제 [+ 과제 추가] 메뉴), 지금 목록
  const hrs = (X) => X.evJSON('AWE.hrs');
  const addHours = (X, name) => { if (X.$('#awAddMenu').classList.contains('hidden')) X.$('#awEd [data-awadd="hours"]').click(); X.$(`#awAddList [data-awaddname="${name}"]`).click(); };
  const hoursRows = (X) => X.evJSON("[].map.call(document.querySelectorAll('#awHours .aw-hr'), function(l){ return [l.querySelector('.aw-hn').textContent, l.querySelector('input').value]; })");
  const nfBox = (X, k) => X.$(`#awNf .nf-box[data-nf="${k}"]`).textContent;

  // ── (U) 순수 ────────────────────────────────────────────────────────
  test('(U) 조립: 진행사항과 차주계획은 칸의 글 그대로(앞 빈 줄과 끝 공백만 정리), 과제투입시간은 목록 그대로 ----- 와 합계, 막는 것은 과제 0개뿐', () => {
    const X = bootBrowser();
    try {
      const s = { subj: '10월 다섯째주', prog: '\n  [포털 장비](~\'28/12)\n  - 담당자 배치표  \n\n', plan: '', hrs: ['알파', '베타'], hours: { '알파': 12, '베타': 2.5, '감마': 9 }, meet: '\n- 주간회의\n\n' };
      const c = X.evJSON(`awCompose(${JSON.stringify(s)})`);
      assert.strictEqual(c.endwork, "  [포털 장비](~'28/12)\n  - 담당자 배치표", '진행사항이 글 그대로가 아니다');
      assert.strictEqual(c.planwork, '', '빈 차주계획은 빈 글이다(블록 표시 - 를 넣지 않는다)');
      assert.strictEqual(c.content, '[알파] : 12\n[베타] : 2.5\n-----\n합계 : 14.5', '과제투입시간이 목록의 과제만 따르지 않거나 끝 줄이 다르다');
      assert.strictEqual(c.resultwork, '- 주간회의');
      assert.strictEqual(X.ev(`awHoursText([], { '알파': 3 })`), '', '과제가 없으면 과제투입시간은 빈 글이어야 한다');
      assert.strictEqual(X.ev(`awHoursText(['알파'], {})`), '[알파] : 0\n-----\n합계 : 0', '값 없는 과제는 0 이어야 한다');
      assert.deepStrictEqual(X.evJSON('awProblems({ hrs: [], prog: \'글\' })'), { noHours: true });
      assert.deepStrictEqual(X.evJSON('awProblems({ hrs: [\'알파\'], prog: \'\' })'), { noHours: false }, '진행사항이 비어도 막으면 안 된다');
      //  일간 보고를 진행사항 초안으로 옮기는 글: 과제마다 [과제명] 줄 + 내용(비면 -)
      assert.strictEqual(X.ev("awBlocksText([{ name: '알파', text: '  - 한 일' }, { name: '휴가', text: '' }])"), '[알파]\n  - 한 일\n\n[휴가]\n-');
    } finally { X.close(); }
  });

  test('(U) 제목 규칙 둘: 달력에서 고르면 그 달 달력의 몇째 줄, 고르지 않으면 월요일이 든 달(calWeekTitle). 달력 줄은 일요일 시작, 기간은 월~토', () => {
    const X = bootBrowser();
    try {
      assert.deepStrictEqual(X.evJSON('(function(){ var g = calMonthGrid(2026, 9), o = []; for(var r = 0; r < g.weeks; r++) o.push(calReportPeriod(addDays(g.from, r * 7)).mon); return o; })()'),
        ['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'], '10월 달력 줄이 다르다');
      assert.deepStrictEqual(X.evJSON('(function(){ var g = calMonthGrid(2026, 8), o = []; for(var r = 0; r < g.weeks; r++) o.push(calReportPeriod(addDays(g.from, r * 7)).mon); return o; })()'),
        ['2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'], '9월 달력 줄이 다르다');
      assert.strictEqual(X.ev("calWeekTitle('2026-09-28', 2026, 8)"), '9월 다섯째주', '같은 주의 9월 달력 마지막 줄 제목');
      assert.strictEqual(X.ev("calWeekTitle('2026-09-28', 2026, 9)"), '10월 첫째주', '같은 주의 10월 달력 첫 줄 제목');
      assert.strictEqual(X.ev("calWeekTitle('2026-09-28')"), '9월 다섯째주', '고르지 않으면 월요일이 든 달 기준');
      assert.strictEqual(X.ev(`calWeekTitle('${MON}')`), '10월 다섯째주');
      assert.strictEqual(X.ev("calReportPeriod('2026-11-01').mon"), '2026-11-02', '일요일 당일은 그날 시작하는 줄의 월요일(2026-11-02)');
      assert.strictEqual(X.ev("calReportPeriod('2026-10-26').mon"), MON);
      assert.strictEqual(X.ev("calReportPeriod('2026-10-31').mon"), MON, '토요일은 같은 줄의 월요일');
      assert.strictEqual(X.ev("awIsMon('2026-10-27')"), false);
    } finally { X.close(); }
  });

  test('(U) 과제투입시간: 캘린더 과제 순서(모르는 이름은 뒤, 같은 이름은 한 번), 기록 payload(공식 과제 uid, 0 시간 제외), 글에서 시간 읽기, 옛 임시 저장(v1 블록) 바꾸기', () => {
    const X = bootBrowser();
    try {
      assert.deepStrictEqual(X.evJSON(`awSortHrs(['감마', '모름', '알파', '감마'], ${JSON.stringify(NAMES)})`), ['알파', '감마', '모름']);
      const U = '0f8fad5b-d9cb-469f-a165-70867728950e';
      const pl = X.evJSON(`awHoursPayload(['알파', '베타', '감마'], { '알파': 6.5, '베타': 0, '감마': 2 }, [{ key: 'db-${U}', name: '알파' }, { key: 'c-c', name: '감마' }])`);
      assert.deepStrictEqual(pl, [{ name: '알파', catUid: 'db-' + U, projectUid: U, hours: 6.5 }, { name: '감마', catUid: 'c-c', projectUid: '', hours: 2 }], '과제 id(구조 22), 공식 과제 uid 나 0 시간 제외가 다르다');
      assert.deepStrictEqual(X.evJSON("awParseHours('[알파] : 12\\n[베타] : 2.5\\n-----\\n합계 : 14.5')"), { '알파': 12, '베타': 2.5 });
      const v1 = X.evJSON(`awDraftNorm({ v: 1, subj: 's', prog: [{ name: '알파', text: '- 한 일' }, { name: '', text: '미정' }], plan: [{ name: '베타', text: '' }], hours: { '알파': 3 }, meet: 'm' })`);
      assert.deepStrictEqual([v1.v, v1.prog, v1.plan, v1.hrs, v1.hours, v1.meet, v1.form, v1.blk], [3, '[알파]\n- 한 일', '[베타]\n-', ['알파'], { '알파': 3 }, 'm', 'free', null], '옛 블록 임시 저장을 글과 시간 목록으로 바꾸지 않았다(자유 입력으로 연다, docs/WEEKLY-BLOCKS.md §3)');
    } finally { X.close(); }
  });

  test('(U) 일간 모으기: 과제마다 그날 글을 날짜 순으로 그대로 이어 붙인다(같은 줄도 지우지 않음, 날 사이 빈 줄), 시간 합계, 시간만 있는 과제도 블록, 과제 미정과 자유 메모는 넣지 않는다', () => {
    const X = bootBrowser();
    try {
      const rows = [
        { date: '2026-10-27', content: '[알파] : 4\n- 연동 환경 구축 중\n- 요구사항 구현\n\n[베타] : 4\n- 회신' },
        { date: '2026-10-26', content: '* 외근\n\n[알파] : 6\n- 연동 환경 구축 중\n\n[모름] : 2\n- 무엇' },
        { date: '2026-10-30', content: '[휴가] : 8' },
        { date: '2026-10-28', content: '[감마] : 0' },
      ];
      const c = X.evJSON(`awDailyCollect(${JSON.stringify(rows)}, ${JSON.stringify(NAMES)})`);
      assert.deepStrictEqual(c.prog, [
        { name: '알파', text: '- 연동 환경 구축 중\n\n- 연동 환경 구축 중\n- 요구사항 구현', raw: '' },
        { name: '베타', text: '- 회신', raw: '' },
        { name: '휴가', text: '', raw: '' },
      ], '진행사항 블록이 다르다(날짜 순, 같은 줄도 그대로, 날 사이 빈 줄, 시간만 있는 과제, 빈 0시간 과제 제외)');
      assert.deepStrictEqual(c.hours, { '알파': 10, '베타': 4, '휴가': 8 });
      assert.strictEqual(c.skipped, 2, '자유 메모와 과제 미정 글을 세지 않았다');
      assert.strictEqual(c.days, 4);
    } finally { X.close(); }
  });

  test('(U) 일간 모으기: 날마다 같은 머리 줄(1. 설계)이 있어도 하위 항목이 그날 머리 밑에 그대로 남는다(2026-11-05 결함)', () => {
    const X = bootBrowser();
    try {
      const rows = [
        { date: '2026-11-02', content: '[알파] : 8\n1. 설계\n    가. 시나리오 검토\n\n2. 구현\n    나. 암호 기능 구현' },
        { date: '2026-11-04', content: '[알파] : 7.5\n1. 설계\n    가. 내부 회의\n2. 구현\n    가. 암호 기능 구현' },
      ];
      const c = X.evJSON(`awDailyCollect(${JSON.stringify(rows)}, ${JSON.stringify(NAMES)})`);
      assert.strictEqual(c.prog[0].text,
        '1. 설계\n    가. 시나리오 검토\n\n2. 구현\n    나. 암호 기능 구현\n\n1. 설계\n    가. 내부 회의\n2. 구현\n    가. 암호 기능 구현',
        '하위 항목이 다른 머리 밑으로 옮겨졌거나 줄이 지워졌다');
      assert.strictEqual(c.hours['알파'], 15.5);
    } finally { X.close(); }
  });

  // ── (B) 브라우저 ─────────────────────────────────────────────────────
  test('(B) [일간][주간]: 근태 탭 머리에서 고르면 달력과 주간 목록이 바뀌고 이 PC에 기억한다', () => {
    const X = bootBrowser();
    try {
      X.ev("pcSetTab('attend')");
      assert.ok(shown(X, '#atMonth') && !shown(X, '#awList'), '처음은 일간(근태 달력)이어야 한다');
      //  v7 결정 27: 셋째 탭 이름은 월간(예전 기대: 취합)
      //  2026-11-26: 머리 단추는 상단바 이동 줄(#atKindTop, 개인의 [월간 | 주간] 자리)이다
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atKindTop [data-atkind]'), function(b){ return b.textContent + (b.classList.contains('active') ? '*' : ''); })"), ['일간*', '주간', '월간']);
      X.$('#atKindTop [data-atkind="week"]').click();
      assert.ok(!shown(X, '#atMonth') && shown(X, '#awList'), '[주간]을 눌렀는데 목록이 아니다');
      assert.strictEqual(X.ev("localStorage.getItem('tc_attKind')"), 'week', '고른 쪽을 기억하지 않았다');
      assert.ok(X.$('#atKindTop [data-atkind="week"]').classList.contains('active') && !X.$('#awList [data-atkind]'), '[주간] 눌림이 상단바에 없거나 목록 안에 머리 단추가 남았다');
      assert.ok(X.$('#awList .at-note').textContent.includes('위젯'), '브라우저 안내가 없다');
      //  다시 켤 때(탭에 들어올 때) 기억한 쪽
      X.ev("pcSetTab('personal'); ATT.kind = ''; pcSetTab('attend')");
      assert.ok(shown(X, '#awList') && X.ev('ATT.kind') === 'week', '기억한 주간으로 열리지 않았다');
      X.$('#atKindTop [data-atkind="day"]').click();
      assert.ok(shown(X, '#atMonth') && !shown(X, '#awList'));
      assert.strictEqual(X.ev("localStorage.getItem('tc_attKind')"), 'day');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  //  0.30.0 배포 전 검토 P1: 말일이 일요일인 달(2027-01, 2027-02)의 끝 줄은 월~토가 모두 다음 달이라 카드가 아니다. 걸친 주(2026-11-30)는 두 달 모두
  test('(B) 월별 카드는 월~토에 그 달 날짜가 있는 줄만(말일이 일요일인 달, 걸친 주)', () => {
    const X = bootBrowser();
    try {
      const mons = (a) => X.evJSON(`(function(){ ATT.anchor = '${a}'; return awListMonth().weeks.map(function(w){ return w.mon; }); })()`);
      assert.deepStrictEqual(mons('2027-01-15'), ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'], '2027-01 끝에 2/1 주 카드가 붙었다');
      assert.deepStrictEqual(mons('2027-02-15'), ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'], '2027-02 끝에 3/1 주 카드가 붙었다');
      assert.ok(mons('2026-11-15').includes('2026-11-30') && mons('2026-12-15').includes('2026-11-30'), '걸친 주 11/30 이 두 달에 다 있지 않다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  for (const today of [PIN_MONTH_END, PIN_MONTH_START]) test(`(B) 목록: 임시 저장한 주가 작성 중으로(최근이 위, 번호, 제목, 기간), [작성]은 이번 주를 화면 전환으로 연다(오늘 ${today})`, () => {
    const X = bootBrowser(today);
    try {
      //  날짜는 오늘에서 센다(이번 주는 비워 두고 지난주와 그 전 주에 임시 저장). 남의 계정 키는 목록에 나오지 않는다
      const TM = X.ev('calReportPeriod(todayYmd()).mon'), W1 = X.ev(`addDays('${TM}', -7)`), W2 = X.ev(`addDays('${TM}', -14)`);
      X.ev(`localStorage.setItem('tc_attWDraft:me:${W2}', JSON.stringify({ v:1, subj:'앞 제목', prog:[], plan:[], hours:{}, meet:'', savedAt:'2026-10-23T01:00:00.000Z' }))`);
      X.ev(`localStorage.setItem('tc_attWDraft:me:${W1}', JSON.stringify({ v:1, subj:'1월 첫째주', picked:'1월 첫째주', prog:[], plan:[], hours:{}, meet:'x', savedAt:'2026-10-29T01:00:00.000Z' }))`);
      X.ev(`localStorage.setItem('tc_attWDraft:other:${W1}', JSON.stringify({ v:1, subj:'남의 것', prog:[], plan:[], hours:{}, meet:'', savedAt:'' }))`);
      X.ev("localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend')");
      //  F23(2026-11-27): 목록 표 대신 그 달 달력 줄마다 카드 하나(제목, 기간, 상태). 예전 기대: 표 줄 [번호, 제목, 기간, 상태, 날짜], 최근이 위, 건수 '2건'
      const per = (m) => X.ev(`awPeriodLabel('${m}')`);
      const card = (m) => X.evJSON(`(function(){ var c = document.querySelector('#awCards .aw-card[data-awmon="${m}"]'); return c && [c.querySelector('.aw-ct').textContent, c.querySelector('.aw-cp').textContent, c.querySelector('.aw-badge').textContent]; })()`);
      X.ev(`ATT.anchor = '${W2}'; atRenderMonth()`);
      assert.deepStrictEqual(card(W2), [X.ev(`calWeekTitle('${W2}')`), per(W2), '작성 중'], '임시 저장한 주의 카드가 다르다(제목은 월요일이 든 달 기준)');
      const both = X.ev(`awListMonth().weeks.some(function(w){ return w.mon === '${W1}'; })`);
      assert.strictEqual(X.$('#awList #awCnt').textContent, (both ? 2 : 1) + '주', '머리 줄의 n주(쓴 주 수)가 다르다');
      X.ev(`ATT.anchor = '${W1}'; atRenderMonth()`);
      assert.deepStrictEqual(card(W1), ['1월 첫째주', per(W1), '작성 중'], '주 고르기로 정한 제목의 임시 저장 카드가 다르다(남의 계정 임시 저장이 섞였나)');
      if (X.ev(`awListMonth().weeks.some(function(w){ return w.mon === '${TM}'; })`)) assert.strictEqual(card(TM)[2], '미작성', '쓰지 않은 이번 주가 미작성이 아니다');
      //  목록 아래 안내 줄은 없고 그 말은 [작성] 의 title 에 있다
      assert.ok(!X.$('#awList .aw-lnote'), '목록 안내 줄이 남아 있다');
      const nb = X.$('#awList [data-awact="new"]');
      //  F22(2026-11-27): 화면 머리 줄(.scr-head)의 기본 크기 주요 단추. 예전 기대: btn sm primary
      //  2026-12-01(UI-COPY-AUDIT-1201 2.6): [작성] title 의 규칙 설명은 지웠다
      assert.ok(!nb.classList.contains('sm') && nb.classList.contains('primary') && !nb.title, '[작성] 이 btn primary(기본 크기)가 아니거나 title 에 설명이 남았다');
      X.$('#awList [data-awact="new"]').click();
      const mon = TM;
      assert.ok(shown(X, '#awEd') && !shown(X, '#awList') && !shown(X, '#atMonth'), '[작성]이 편집 화면으로 바뀌지 않았다');
      assert.strictEqual(X.ev('AWE.mon'), mon, '[작성]이 이번 주가 아니다');
      assert.strictEqual(X.ev('ATT.screen'), 'wedit');
      assert.ok(X.$('#awTitle').textContent.startsWith(X.ev(`calWeekTitle('${mon}')`)), '제목이 월요일이 든 달 기준이 아니다');
      //  편집 화면: 표 네 줄과 단추들
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awEd .aw-k'), function(k){ return k.textContent; })"), ['진행사항', '과제투입시간', '차주계획', '회의내용']);
      //  머리 한 줄(docs/FEEDBACK-1126.md F8, docs/WEEKLY-BLOCKS.md W12): [‹ 목록](앱의 ‹ 아이콘) | 주간 보고 ‹ [기간 ▾] › 제목 [읽기 전용] … [전체 초기화] [수준][문단 모양][프리셋][⚙](⚙ 는 근태 보고 설정 창, docs/ATTEND-SETTINGS.md)
      assert.strictEqual(X.$('#awBack').textContent, '목록');
      assert.ok(X.$('#awBack svg.ic') && X.$('#awBack').classList.contains('btn') && X.$('#awBack').classList.contains('sm'), '목록 단추에 ‹ 아이콘이 없다');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelector('#awEd .at-ed-head').children, function(e){ return e.id || e.className; })"), ['awBack', 'aw-sep', 'awHead', 'at-ed-nav', 'at-lb', 'awSubj', 'spacer', 'awReset', 'wa-tools', 'awGear']);
      assert.strictEqual(X.$('#awHead').textContent, '주간 보고');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelector('#awEd .at-ed-nav').children, function(e){ return e.id || e.className; })"), ['awTitle', 'awPrev', 'aw-wpick', 'awNext'], '기간 단추가 ‹ › 사이에 있지 않다');
      assert.ok(X.$('#awEd .at-ed-head .aw-wpick #awWeekBtn') && X.$('#awEd .at-ed-head .aw-wpick #awWCal') && X.$('#awEd .at-ed-head #awSubj'), '기간 단추, 주 고르기 달력, 제목 칸이 머리에 있지 않다');
      assert.ok(!X.$('#awEd .aw-meta') && !X.$('.aw-meta'), '아래 기간, 제목 줄(.aw-meta)이 남아 있다');
      assert.strictEqual(X.$('#awEd .at-ed-head label[for="awSubj"]').textContent, '제목');
      //  보이는 제목 (기간) 글은 없앴고, 같은 글은 눈에 안 보이는 #awTitle 로 남아 화면 이름(aria-labelledby)이 된다
      assert.ok(X.$('#awTitle').classList.contains('sr-only') && !X.$('#awTitle').classList.contains('at-ed-date'), '#awTitle 이 눈에 보이는 글로 남았다');
      assert.strictEqual(X.$('#awEd').getAttribute('aria-labelledby'), 'awHead awTitle');
      assert.ok(X.$('#awTitle').textContent === X.ev('awTitleText()') && X.$('#awTitle').textContent.endsWith(')'), '화면 이름 글(제목 (기간))이 비었다');
      //  화면에 보이는 것을 되풀이하는 안내 글이 없다
      assert.ok(!X.$('#awSubjHow') && !X.$('#awStat') && !X.$('#awPvStat') && !X.$('#awPvFoot'), '제목 기준, 개수, 미리보기 줄 수 안내가 남아 있다');
      assert.strictEqual(X.$('#awMeet').placeholder, '', '회의내용 (자유롭게) 안내가 남아 있다');
      assert.strictEqual(X.$('#awProg').textContent, '', '빈 진행사항에 안내 글이 있다(단추만 보인다)');
      assert.strictEqual(X.$('#awPlan').textContent, '', '빈 차주계획에 안내 글이 있다');
      assert.deepStrictEqual([X.$('#awClose').textContent, X.$('#awSend').textContent], ['닫기', '보고']);
      assert.ok(!X.$('#awEd [id*="Copy"], #awEd [data-copy]'), '복사 단추가 있다');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awPanel [data-awtab]'), function(b){ return b.textContent; })"), ['미리보기', '가져오기']);
      //  가져오기(W7): 왼쪽 출처 글자 단추와 두 줄 메뉴(F12), 주 칸 ‹ [기간 ▾] ›(맨 위와 같은 주 고르기, F10)와 바닥 [← 전체 가져오기] 하나. 출처 세그, 칸별 넣기 단추, 옛 단추 두 개는 없다
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awImp button, #awImFoot button'), function(b){ return b.textContent; })"), ['주간 보고 ▾', '✓주간 보고', '✓일간 보고', '‹', `${md(W1)}~${md(X.ev(`addDays('${W1}', 5)`))} ▾`, '›', '전체 가져오기']);
      assert.ok(!shown(X, '#awImSrcMenu'), '출처 메뉴가 처음부터 열려 있다');
      assert.ok(!X.$('[data-awsrc]') && !X.$('[data-awins]') && !X.$('#awImpFoot'), '출처 세그나 칸별 넣기 단추가 남아 있다');
      assert.ok(!X.$('#awImpDaily') && !X.$('#awImpPlan') && !X.$('#awImp .aw-ibtn'), '옛 가져오기 단추가 남아 있다');
      //  목록의 행을 누르면 그 주(임시 저장으로 안내 없이)
      X.$('#awBack').click();
      assert.ok(shown(X, '#awList'), '← 주간 목록이 목록으로 돌아가지 않았다');
      X.$(`#awList .aw-card[data-awmon="${W1}"]`).click();
      assert.strictEqual(X.ev('AWE.mon'), W1);
      assert.deepStrictEqual([X.$('#awSubj').value, X.$('#awMeet').value], ['1월 첫째주', 'x'], '임시 저장으로 열리지 않았다(제목은 주 고르기로 정한 것만 잇는다)');
      assert.strictEqual(X.$('#awMsg').textContent, '', '임시 저장을 이어서 열며 안내를 띄웠다(일간처럼 안내 없이)');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  function openWeekB(X, mon) { X.ev("localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend')"); X.ev(`awOpen(${JSON.stringify(mon || MON)})`); }

  test('(B) 과제투입시간 목록: 진행사항과 따로(블록 없음, 자유 글 두 칸), [+ 과제 추가] 체크 목록(열어 둔 채 넣고 빼기), 캘린더 순서, 숫자 칸 0~168 0.5, ✕ 빼기, 합계', () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      assert.ok(X.$('#awProg').matches('textarea.aw-free.aw-big') && X.$('#awPlan').matches('textarea.aw-free.aw-big'), '진행사항, 차주계획이 넉넉한 자유 글 칸이 아니다');
      assert.ok(!X.$('#awEd .at-blk, #awEd [data-wt], #awEd [data-awadd="prog"], #awEd [data-awadd="plan"]'), '주간에 과제 블록이 남아 있다');
      assert.strictEqual(X.$('#awHours').textContent.trim(), '', '빈 과제투입시간에 설명 문구가 있다');
      addHours(X, '감마');
      assert.ok(!X.$('#awAddMenu').classList.contains('hidden'), '과제를 넣었는데 패널이 닫혔다(열어 둔 채 이어서 넣는다)');
      addHours(X, '알파');
      assert.deepStrictEqual(hrs(X), ['알파', '감마'], '캘린더 순서로 정렬하지 않았다');
      const checks = () => X.evJSON("[].map.call(document.querySelectorAll('#awAddList [data-awaddname]'), function(b){ return b.dataset.awaddname + (b.getAttribute('aria-checked') === 'true' ? ':v' : ''); })");
      assert.deepStrictEqual(checks(), ['알파:v', '베타', '감마:v', '휴가'], '넣은 과제가 체크로 보이지 않는다');
      //  체크를 다시 누르면 뺀다(패널은 그대로)
      X.$('#awAddList [data-awaddname="베타"]').click(); X.$('#awAddList [data-awaddname="베타"]').click();
      assert.deepStrictEqual(hrs(X), ['알파', '감마'], '체크를 풀었는데 빠지지 않았다');
      assert.ok(!X.$('#awAddMenu').classList.contains('hidden'));
      //  [전체 선택] [전체 해제]: 보이는 과제(검색으로 거른 것)에만, 패널은 그대로
      X.$('#awAddAll').click();
      assert.deepStrictEqual(hrs(X), ['알파', '베타', '감마', '휴가'], '전체 선택이 모든 과제를 넣지 않았다');
      X.$('#awAddQ').value = '마'; X.$('#awAddQ').dispatchEvent(new X.w.Event('input', { bubbles: true }));
      X.$('#awAddNone').click();
      assert.deepStrictEqual(hrs(X), ['알파', '베타', '휴가'], '전체 해제가 검색으로 보이는 과제(감마)만 빼지 않았다');
      X.$('#awAddQ').value = ''; X.$('#awAddQ').dispatchEvent(new X.w.Event('input', { bubbles: true }));
      X.$('#awAddNone').click();
      assert.deepStrictEqual(hrs(X), [], '전체 해제가 모두 빼지 않았다');
      assert.ok(!X.$('#awAddMenu').classList.contains('hidden'), '전체 선택, 해제 뒤 패널이 닫혔다');
      addHours(X, '감마'); addHours(X, '알파');
      //  0.31.0 QA C P1-1: 이미 넣은 과제를 검색해 Enter 를 눌러도 빼지 않는다(일간과 같다). 한글 조합 중 Enter 는 무시
      X.$('#awAddQ').value = '알'; X.$('#awAddQ').dispatchEvent(new X.w.Event('input', { bubbles: true }));
      X.$('#awAddQ').dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      assert.deepStrictEqual(hrs(X), ['알파', '감마'], '검색 칸 Enter 가 이미 넣은 알파를 뺐다');
      X.$('#awAddQ').value = '베'; X.$('#awAddQ').dispatchEvent(new X.w.Event('input', { bubbles: true }));
      X.$('#awAddQ').dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
      assert.deepStrictEqual(hrs(X), ['알파', '감마'], '한글 조합 중 Enter 가 과제를 넣었다');
      X.$('#awAddQ').dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      assert.deepStrictEqual(hrs(X), ['알파', '베타', '감마'], '검색 칸 Enter 가 새 과제를 넣지 않았다');
      X.$('#awAddQ').value = ''; X.$('#awAddQ').dispatchEvent(new X.w.Event('input', { bubbles: true }));
      X.$('#awAddList [data-awaddname="베타"]').click();
      //  [닫기]
      X.$('#awAddDone').click();
      assert.ok(X.$('#awAddMenu').classList.contains('hidden'), '[닫기]가 패널을 닫지 않았다');
      X.$('#awEd [data-awadd="hours"]').click();
      esc(X);
      assert.ok(X.$('#awAddMenu').classList.contains('hidden') && shown(X, '#awEd'), 'Esc 가 메뉴만 닫지 않았다');
      assert.deepStrictEqual(hoursRows(X), [['알파', '0'], ['감마', '0']], '새 과제의 시간이 그 주 일간 합계(브라우저는 없음 = 0)가 아니다');
      const hi = X.$('#awHours input[data-wh="0"]');
      assert.deepStrictEqual([hi.type, hi.min, hi.max, hi.step], ['number', '0', '168', '0.5'], '시간 칸이 0~168, 0.5 숫자 칸이 아니다');
      input(X, '#awHours input[data-wh="0"]', '12.3'); blur(X, '#awHours input[data-wh="0"]');
      input(X, '#awHours input[data-wh="1"]', '300'); blur(X, '#awHours input[data-wh="1"]');
      assert.deepStrictEqual(hoursRows(X), [['알파', '12.5'], ['감마', '168']], '떠날 때 0.5 단위와 0~168 로 맞추지 않았다');
      assert.strictEqual(X.$('#awHSum').textContent, '합계 180.5시간');
      //  진행사항을 바꿔도 과제투입시간은 그대로(따로 움직인다)
      input(X, '#awProg', '[베타]\n- 다른 과제 글');
      assert.deepStrictEqual(hrs(X), ['알파', '감마'], '진행사항을 바꿨는데 과제투입시간이 바뀌었다');
      //  ✕ 로 빼면 시간도 지운다
      X.$('#awHours [data-whx="1"]').click();
      assert.deepStrictEqual(hoursRows(X), [['알파', '12.5']]);
      assert.strictEqual(X.ev("'감마' in AWE.hours"), false, '뺀 과제의 시간이 남았다');
      //  과제명은 글자(고칠 수 없다)
      assert.ok(X.$('#awHours .aw-hr .aw-hn') && X.$('#awHours .aw-hr').querySelectorAll('input').length === 1, '과제명을 고칠 수 있는 칸이 있다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(B) 미리보기: 인트라넷 폼 모양(기간, 제목과 여섯 칸, 미처리사항과 문제점은 빈칸)이고 칸의 글은 보낼 글과 같다', async () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      input(X, '#awProg', '  - 연동 환경 구축\n[베타](~\'28/12)');
      addHours(X, '알파'); addHours(X, '베타');
      input(X, '#awHours input[data-wh="0"]', '6'); input(X, '#awHours input[data-wh="1"]', '2');
      input(X, '#awPlan', '- 다음 주 계획');
      input(X, '#awMeet', '- 주간회의');
      await tick(AW_WAIT);
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awNf .nf-t th'), function(t){ return t.textContent; })"),
        ['기간', '제목', '진행사항', '과제투입시간', '미처리사항', '차주계획', '문제점 및건의사항', '회의내용'], '폼 항목이 인트라넷과 다르다');
      const c = X.evJSON('awCompose(awCur())');
      assert.strictEqual(nfBox(X, '진행사항'), c.endwork);
      assert.strictEqual(nfBox(X, '진행사항'), "  - 연동 환경 구축\n[베타](~'28/12)");
      assert.strictEqual(nfBox(X, '과제투입시간'), '[알파] : 6\n[베타] : 2\n-----\n합계 : 8');
      assert.strictEqual(nfBox(X, '차주계획'), '- 다음 주 계획');
      assert.strictEqual(nfBox(X, '회의내용'), '- 주간회의');
      assert.strictEqual(nfBox(X, '미처리사항'), ''); assert.strictEqual(nfBox(X, '문제점 및건의사항'), '');
      assert.ok(X.$('#awNf .nf-box[data-nf="미처리사항"]').classList.contains('empty'));
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awNf .nf-in'), function(e){ return e.textContent; })"), [MON, SAT, '10월 다섯째주']);
      assert.ok(X.$('#awNf').classList.contains('nf'));
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(B) 주 고르기 달력: 열면 그 달, 줄을 누르면 그 주와 그 달 기준 제목(같은 주를 9월 달력에서 고르면 9월 다섯째주), ‹ › 는 7일씩', () => {
    const X = bootBrowser();
    try {
      openWeekB(X, '2026-10-05');
      X.$('#awWeekBtn').click();
      assert.ok(shown(X, '#awWCal'), '주 고르기 달력이 열리지 않았다');
      assert.strictEqual(X.$('#awWCal .aw-cmh b').textContent, '2026년 10월');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awWCal tr.aw-cw'), function(r){ return r.dataset.awpick + (r.classList.contains('sel') ? '*' : ''); })"),
        ['2026-09-28', '2026-10-05*', '2026-10-12', '2026-10-19', '2026-10-26']);
      X.$('#awWCal [data-awcm="-1"]').click();
      assert.strictEqual(X.$('#awWCal .aw-cmh b').textContent, '2026년 9월');
      X.$('#awWCal tr[data-awpick="2026-09-28"]').click();
      assert.ok(!shown(X, '#awWCal'), '고른 뒤 달력이 닫히지 않았다');
      assert.strictEqual(X.ev('AWE.mon'), '2026-09-28');
      assert.strictEqual(X.$('#awSubj').value, '9월 다섯째주', '9월 달력의 마지막 줄 제목이 아니다');
      assert.strictEqual(X.ev('AWE.picked'), '9월 다섯째주');
      //  같은 주를 10월 달력의 첫 줄로 고르면 10월 첫째주
      X.$('#awWeekBtn').click();
      X.$('#awWCal [data-awcm="1"]').click();
      X.$('#awWCal tr[data-awpick="2026-09-28"]').click();
      assert.strictEqual(X.$('#awSubj').value, '10월 첫째주');
      assert.ok(X.$('#awTitle').textContent === '10월 첫째주 (9/28~10/3)', '머리 제목(기간)이 다르다: ' + X.$('#awTitle').textContent);
      //  ‹ › 는 고르지 않은 주라 월요일이 든 달 기준
      X.$('#awNext').click();
      assert.strictEqual(X.ev('AWE.mon'), '2026-10-05');
      assert.strictEqual(X.$('#awSubj').value, '10월 둘째주', '10월 1일(목)이 든 주가 첫째주라 10/5 주는 둘째주');
      X.$('#awPrev').click(); X.$('#awPrev').click();
      assert.strictEqual(X.ev('AWE.mon'), '2026-09-21');
      assert.strictEqual(X.$('#awSubj').value, '9월 넷째주');
      //  제목 칸은 읽기 전용이다: 입력 이벤트가 와도 제목은 그대로
      const s = X.$('#awSubj'); assert.strictEqual(s.readOnly, true, '제목 칸이 읽기 전용이 아니다');
      s.value = '내 제목'; s.dispatchEvent(new X.w.Event('input', { bubbles: true })); s.dispatchEvent(new X.w.Event('change', { bubbles: true }));
      assert.strictEqual(X.ev('AWE.subj'), '9월 넷째주', '읽기 전용 제목이 입력으로 바뀌었다');
      assert.ok(X.$('#awTitle').textContent.startsWith('9월 넷째주'));
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(B) 막는 규칙: 과제투입시간 과제 0개만 막는다(진행사항이 비어도 보낸다), 시간 합계 검사는 없다. 브라우저 보내기는 잠그지 않는다. payload 에 hours 구조', () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      X.ev('window.__sent = []; Platform.report.submitWeekly = function(p){ __sent.push(JSON.parse(JSON.stringify(p))); };');
      input(X, '#awProg', '진행 글');
      X.$('#awSend').click();
      assert.strictEqual(X.$('#awMsg').textContent, '보내지 않았습니다. 과제투입시간에 과제가 없습니다.', '과제 0개를 막지 않았다');
      assert.strictEqual(X.evJSON('__sent').length, 0);
      input(X, '#awProg', '');
      addHours(X, '알파');
      X.$('#awSend').click();
      const sent = X.evJSON('__sent');
      assert.strictEqual(sent.length, 1, '과제가 있는데 보내지 않았다(진행사항이 비어도 보낸다)');
      assert.strictEqual(sent[0].kind, 'weekly');
      assert.deepStrictEqual(Object.keys(sent[0].fields).sort(), ['content', 'edate', 'endwork', 'planwork', 'resultwork', 'sdate', 'subject']);
      assert.deepStrictEqual([sent[0].fields.sdate, sent[0].fields.edate, sent[0].fields.content, sent[0].fields.endwork], [MON, SAT, '[알파] : 0\n-----\n합계 : 0', '']);
      assert.deepStrictEqual(sent[0].hours, [], '0 시간 과제는 기록용 hours 에 넣지 않는다');
      assert.strictEqual(X.$('#awSend').disabled, false, '브라우저 보내기가 잠갔다');
      assert.ok(X.$('#awMsg').textContent.includes('브라우저에서는'), '브라우저 안내가 없다');
      assert.ok(X.ev(`localStorage.getItem('tc_attWDraft:me:${MON}')`), '브라우저 보내기가 임시 저장을 지웠거나 쓰지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  const AW_WAIT = 1150;   // 임시 저장은 1초 모아 쓴다(AT_DRAFT_DEBOUNCE_MS)
  test('(B) 임시 저장: 1초 뒤 주(월요일)마다 쓰고, 다시 열면 안내 없이 되살린다. [전체 초기화]는 네 칸을 비우고(기간, 제목 그대로) 묻지 않는다', async () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      assert.strictEqual(X.$('#awReset').disabled, true, '빈 상태에서 전체 초기화가 켜져 있다');
      input(X, '#awProg', '- 한 일');
      addHours(X, '알파');
      input(X, '#awHours input[data-wh="0"]', '7');
      input(X, '#awPlan', '- 계획');
      input(X, '#awMeet', '회의 메모');
      await tick(AW_WAIT);
      const KEY = `tc_attWDraft:me:${MON}`;
      const d = JSON.parse(X.ev(`localStorage.getItem('${KEY}')`));
      assert.deepStrictEqual([d.v, d.form, d.prog, d.plan, d.hrs, d.hours, d.meet], [3, 'free', '- 한 일', '- 계획', ['알파'], { '알파': 7 }, '회의 메모']);
      assert.ok(X.$('#awSaved').textContent.startsWith('이 PC에 임시 저장됨'));
      //  다른 주로 갔다가 돌아오면 그대로
      X.$('#awNext').click();
      assert.deepStrictEqual([X.ev('AWE.prog'), hrs(X)], ['', []]);
      X.$('#awPrev').click();
      assert.deepStrictEqual([X.ev('AWE.prog'), hrs(X), X.$('#awProg').value], ['- 한 일', ['알파'], '- 한 일']);
      assert.strictEqual(X.$('#awMeet').value, '회의 메모');
      assert.strictEqual(X.$('#awMsg').textContent, '');
      //  전체 초기화
      const subj = X.$('#awSubj').value;
      X.$('#awReset').click();
      assert.deepStrictEqual([X.$('#awProg').value, X.$('#awPlan').value, hrs(X), X.$('#awMeet').value, X.$('#awSubj').value, X.ev('AWE.mon')], ['', '', [], '', subj, MON]);
      assert.strictEqual(X.$('#awReset').disabled, true);
      await tick(AW_WAIT);
      assert.strictEqual(X.ev(`localStorage.getItem('${KEY}')`), null, '처음 상태(빈 주)와 같아졌는데 임시 저장이 남았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(B) 떠날 때 묻지 않는다(2026-10-30): 고친 글이 있어도 ← 주간 목록, Esc, 탭 이동이 바로 떠나고 임시 저장을 쓴다', () => {
    const X = bootBrowser();
    try {
      assert.ok(!X.$('#awAsk'), '묻는 창이 남아 있다');
      openWeekB(X);
      X.$('#awBack').click();
      assert.ok(shown(X, '#awList'), '고친 것이 없는데 목록으로 가지 않았다');
      X.ev(`awOpen('${MON}')`);
      input(X, '#awMeet', '고친 글');
      X.$('#awBack').click();
      assert.ok(shown(X, '#awList') && !shown(X, '#awEd'), '← 주간 목록이 바로 돌아가지 않았다');
      assert.ok(X.ev(`localStorage.getItem('tc_attWDraft:me:${MON}')`).includes('고친 글'), '목록으로 가며 임시 저장을 쓰지 않았다');
      X.ev(`awOpen('${MON}')`);
      assert.strictEqual(X.$('#awMeet').value, '고친 글', '임시 저장으로 이어서 열지 않았다');
      input(X, '#awMeet', '고친 글 2');
      esc(X);
      assert.ok(shown(X, '#awList'), 'Esc 가 바로 목록으로 가지 않았다');
      X.ev(`awOpen('${MON}')`);
      input(X, '#awMeet', '고친 글');
      X.$('#pcTabPersonal').click();
      assert.strictEqual(X.ev('PCAL.tab'), 'personal', '탭 이동이 바로 옮기지 않았다');
      assert.ok(X.ev(`localStorage.getItem('tc_attWDraft:me:${MON}')`).includes('고친 글'), '떠나며 임시 저장을 쓰지 않았다');
      X.ev("pcSetTab('attend')");
      assert.ok(shown(X, '#awList'), '돌아오면 주간 목록이어야 한다');
      X.ev(`ATT.anchor = '${MON}'; atRenderMonth()`);
      assert.strictEqual(X.$(`#awList .aw-card[data-awmon="${MON}"] .aw-badge`).textContent, '작성 중');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  // ── (W) 위젯 메인 창 ─────────────────────────────────────────────────
  const META = { schemaVersion: '20', expectedSchema: '20', schemaMismatch: false, rev: 1, canWrite: true, userId: 7 };
  async function bootMain() {
    const X = boot(app, 'https://tcapp.local/', true);
    const sess = X.posted.find((x) => x && x.cmd === 'userSessionGet');
    if (sess) X.ev('__hostReply(' + JSON.stringify(sess.reqId) + ', ' + JSON.stringify({ ok: true, user: { loginId: 'tester', name: '시험자' } }) + ')');
    X.ev('__applyState(' + JSON.stringify(JSON.stringify(stateFor())) + ',' + JSON.stringify(META) + ')');
    await tick();
    clearDrafts(X);
    return X;
  }
  const WROW = (mon, o) => Object.assign({ periodStart: mon, periodEnd: '', subject: '', content: '[알파] : 8\n-----\n합계 : 8', endwork: '[알파]\n&nbsp;&nbsp;- 한 일',
    plan: '[베타]\n- 다음 일', meeting: '- 회의', composedAt: '2026-10-23T09:00:00.000Z' }, o || {});

  test('(W) 목록: reportWeeklyList(처음은 최근 3개월, 고른 기간) 회신과 이 PC 임시 저장을 합쳐 완료와 작성 중, [작성]과 행은 attendOpen(kind week) 하나, __reportWeeklySaved 는 다시 읽는다', async () => {
    const X = await bootMain();
    try {
      const thisMon = X.ev('calReportPeriod(todayYmd()).mon');
      stubHost(X, `{ reportWeeklyList: { ok: true, rows: ${JSON.stringify([WROW('2026-10-19', { subject: '10월 넷째주' }), WROW('2026-10-12', { subject: '10월 셋째주' }), { periodStart: '2026-10-14', subject: '월요일 아님' }])} }, attendOpen: { ok: true, error: '' } }`);
      X.ev(`localStorage.setItem('tc_attWDraft:7:${MON}', JSON.stringify({ v:1, subj:'10월 다섯째주', prog:[], plan:[], hours:{}, meet:'', savedAt:'2026-10-29T01:00:00.000Z' }))`);
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-10-15'");
      X.$('#pcTabAttend').click(); await tick();
      const calls = X.evJSON('__calls');
      //  F23(2026-11-27): 그 달 달력 첫 줄 월요일부터 끝 줄 토요일까지(걸친 주 포함, 겹침을 찾으려고 시작 쪽 한 주 더).
      //  예전 기대: 처음은 전체(F14, 다음 주 월요일에서 거꾸로 380일), 직접 지정은 ⚲ 보기 팝업(#awFbBtn)
      assert.deepStrictEqual(calls[0], ['reportWeeklyList', { from: '2026-09-21', to: '2026-10-31' }], '그 달 범위로 읽지 않았다');
      const cards = X.evJSON("[].map.call(document.querySelectorAll('#awCards .aw-card'), function(c){ var b = c.querySelector('.aw-badge'); return [c.dataset.awmon, c.querySelector('.aw-ct').textContent, b ? b.textContent : '', c.querySelector('.aw-ctot').textContent]; })");
      assert.deepStrictEqual(cards, [['2026-09-28', '10월 첫째주', '미작성', ''], ['2026-10-05', '10월 둘째주', '미작성', ''], ['2026-10-12', '10월 셋째주', '완료', '8 시간'],
        ['2026-10-19', '10월 넷째주', '완료', '8 시간'], ['2026-10-26', '10월 다섯째주', '작성 중', '']], '카드가 DB 기록과 임시 저장을 합치지 않았다(월요일이 아닌 기록은 빠진다)');
      assert.strictEqual(X.$('#awCnt').textContent, '3주');
      assert.strictEqual(X.$('#awCards .aw-card[data-awmon="2026-10-26"] .aw-cm').textContent, '시간 없음', '글만 있는 임시 저장(시간 0)이 시간 없음이 아니다');
      assert.strictEqual(X.$('#awCards .aw-card[data-awmon="2026-09-28"] .aw-cm').textContent, '작성', '쓰지 않은 주의 가운데가 작성이 아니다');
      assert.ok(!shown(X, '#awEd'), '위젯 메인 창에서 편집 화면을 그 자리에 열었다');
      const nList = X.evJSON("__calls.filter(function(c){ return c[0] === 'reportWeeklyList'; })").length;
      //  행 → 그 주의 기록을 실은 attendOpen
      X.$('#awList .aw-card[data-awmon="2026-10-19"]').click(); await tick();
      let ops = X.evJSON("__calls.filter(function(c){ return c[0] === 'attendOpen'; })");
      assert.strictEqual(ops.length, 1);
      const p = ops[0][1].payload;
      assert.deepStrictEqual([p.v, p.kind, p.mon, p.refresh], [1, 'week', '2026-10-19', false]);
      assert.deepStrictEqual(p.me, { userId: 7, loginId: 'tester', name: '시험자' });
      assert.strictEqual(p.saved.subject, '10월 넷째주', '목록 캐시의 기록을 싣지 않았다');
      assert.ok(!('picked' in p), '이미 있는 주에 제목을 실었다(정책 3: 저장된 제목)');
      assert.deepStrictEqual(p.projects.map((x) => x.name).slice(0, 4), NAMES, '과제 목록을 싣지 않았다');
      assert.strictEqual(nList, X.evJSON("__calls.filter(function(c){ return c[0] === 'reportWeeklyList'; })").length, '캐시에 있는 주인데 다시 읽었다');
      //  처음 쓰는 주의 카드 = 보고 있는 달 기준 제목을 싣는다(정책 2, 같은 주의 9월 달력에서는 9월 다섯째주)
      X.$('#awList .aw-card[data-awmon="2026-09-28"] [data-awwrite]').click(); await tick();
      ops = X.evJSON("__calls.filter(function(c){ return c[0] === 'attendOpen'; })");
      assert.deepStrictEqual([ops.length, ops[1][1].payload.mon, ops[1][1].payload.picked], [2, '2026-09-28', '10월 첫째주'], '처음 쓰는 주를 10월 카드로 열었는데 10월 기준 제목이 아니다');
      //  [작성] = 이번 주(달력에서 고르지 않았다: 월요일이 든 달, 제목을 싣지 않는다)
      X.$('#awList [data-awact="new"]').click(); await tick();
      ops = X.evJSON("__calls.filter(function(c){ return c[0] === 'attendOpen'; })");
      assert.strictEqual(ops.length, 3);
      assert.strictEqual(ops[2][1].payload.mon, thisMon, '[작성]이 이번 주가 아니다');
      assert.ok(!('picked' in ops[2][1].payload), '[작성]이 제목을 실었다');
      //  DB 저장 알림 → 다시 읽기
      const n = X.evJSON('__calls').length;
      X.ev("__reportWeeklySaved({ periodStart: '2026-10-19' })"); await tick();
      assert.deepStrictEqual(X.evJSON('__calls').slice(n).map((c) => c[0]), ['reportWeeklyList'], '저장 알림 뒤 목록을 다시 읽지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  // ── 월별 주간보고(F23, 2026-11-27 시안 C, docs/CALENDAR-COMMON.md 2.1) ───────────────────────────
  //  막대는 2026-12-11 안 C(docs/WEEKLY-BAR-UX-REVIEW.md 4.3): 카드마다 40시간 자(넘으면 8의 배수로 늘림), 근무 시간 바탕 칸, 과제 전부 제 색 조각(묶지 않음),
  //  8시간 눈금 줄, 범례는 과제 전부와 시간, 색이 겹치는 뒤 과제는 빗금, 범례에 마우스를 올리면 그 조각만 진하게.
  //  11월 기록: 11/2 없음(미작성), 11/9 글만(시간 0), 11/16 과제 8개(이름 같은 알파 둘은 id 로 따로), 11/23 둘(작은 과제 하나), 11/30~12/5 는 11월과 12월에 걸친 주.
  //  12월 기록: 12/21 주(12/25 성탄절이라 근무 32시간)에 색이 겹치는 과제(델타는 베타와 같은 색, 제타는 엡실론과 거리 2.9, 이타는 가장 가까운 과제와 거리 6.05 라 빗금 없음).
  const H = (name, catUid, hours) => ({ name, catUid, projectUid: '', hours });
  const NOV = [
    WROW('2026-11-09', { subject: '11월 둘째주', content: '', hours: [] }),
    WROW('2026-11-16', { subject: '11월 셋째주', hours: [H('알파', 'c-a', 16), H('알파', 'c-a2', 8), H('베타', 'c-b', 6), H('감마', 'c-c', 4), H('휴가', 'c-d', 3), H('기타 하나', '', 2), H('기타 둘', '', 0.5), H('기타 셋', '', 0.5)] }),
    WROW('2026-11-23', { subject: '11월 넷째주', hours: [H('알파', 'c-a', 19), H('베타', 'c-b', 0.5)] }),
  ];
  const SPAN = WROW('2026-11-30', { subject: '11월 다섯째주', hours: [H('알파', 'c-a', 10), H('베타', 'c-b', 6)] });
  const TEX_CATS = [
    { id: 'c-e', name: '델타', color: '#2e9e6b', desc: '', createdAt: CA },
    { id: 'c-f', name: '엡실론', color: '#0891b2', desc: '', createdAt: CA },
    { id: 'c-g', name: '제타', color: '#0f9bb5', desc: '', createdAt: CA },
    { id: 'c-h', name: '이타', color: '#0d9488', desc: '', createdAt: CA },
  ];
  const DEC21 = WROW('2026-12-21', { subject: '12월 넷째주', hours: [H('베타', 'c-b', 8), H('델타', 'c-e', 8), H('엡실론', 'c-f', 6), H('제타', 'c-g', 6), H('이타', 'c-h', 4)] });
  const cardsOf = (X) => X.evJSON("[].map.call(document.querySelectorAll('#awCards .aw-card'), function(c){ var b = c.querySelector('.aw-badge'); return [c.dataset.awmon, c.querySelector('.aw-ct').textContent, c.querySelector('.aw-cp').textContent, b ? b.textContent : '', c.querySelector('.aw-cm').textContent, c.querySelector('.aw-ctot').textContent]; })");
  //  조각: 인라인 style 글자 그대로 읽는다(jsdom 은 max(), calc() 폭을 style.width 로 돌려주지 않는다)
  const segsOf = (X, mon) => X.evJSON(`[].map.call(document.querySelectorAll('#awCards .aw-card[data-awmon="${mon}"] .aw-bar .aw-seg'), function(s){ var st = s.getAttribute('style') || '';
    return { i: s.dataset.awi, left: parseFloat((/left:([\\d.]+)%/.exec(st) || [])[1]), width: (/width:(.*?);background-color/.exec(st) || [])[1], color: ((/background-color:(#[0-9a-fA-F]{6})/.exec(st) || [])[1] || '').toLowerCase(),
      title: s.title, tex: s.classList.contains('aw-tex'), first: s.classList.contains('first'), last: s.classList.contains('last'), text: s.textContent }; })`);
  const lgOf = (X, mon) => X.evJSON(`[].map.call(document.querySelectorAll('#awCards .aw-card[data-awmon="${mon}"] .aw-lg > *'), function(e){ var d = e.querySelector('.at-dot'), n = e.querySelector('.aw-ln'), h = e.querySelector('.aw-lh');
    return { tag: e.tagName, cls: e.className, i: e.dataset.awi, name: n ? n.textContent : '', tip: n ? n.title : '', hours: h ? h.textContent : '', tex: !!d && d.classList.contains('aw-tex'), color: d ? (((/background-color:(#[0-9a-fA-F]{6})/.exec(d.getAttribute('style') || '') || [])[1]) || '').toLowerCase() : '' }; })`);
  const barOf = (X, mon) => X.evJSON(`(function(){ var c = document.querySelector('#awCards .aw-card[data-awmon="${mon}"]'), b = c.querySelector('.aw-bar'), k = c.querySelector('.aw-tk');
    return { role: b.getAttribute('role'), label: b.getAttribute('aria-label'), track: (c.querySelector('.aw-bar .aw-trk').getAttribute('style') || ''),
      ticks: [].map.call(k.querySelectorAll('span'), function(s){ return s.textContent; }), tickHidden: k.getAttribute('aria-hidden'), lastTick: (k.querySelector('i:last-of-type').getAttribute('style') || ''),
      endTick: k.querySelector('span:last-of-type').className }; })()`);
  const near = (a, b) => Math.abs(a - b) < 0.001;

  //  척도 검사식(변이 F23-1 이 같은 식을 돌린다): 합계 32, 40, 40.5, 41, 47, 48, 52, 60 시간 주의 자 끝
  const SCALE_EXPR = '[32, 40, 40.5, 41, 47, 48, 52, 60].map(function(h){ return awBarModel([{ key: "a", name: "a", hours: h }]).scale; })';
  const SCALE_WANT = [40, 40, 48, 48, 48, 48, 56, 64];
  test('(U) 막대 모양(awBarModel, 안 C): 자 끝은 40(넘으면 8의 배수로 올림), 과제 전부 많은 순(묶음 없음), 조각 왼쪽은 정확한 누적 비율, 끝은 합계/척도, 시간 0 은 빈 막대, 근무 시간과 눈금', () => {
    const X = bootBrowser();
    try {
      const T = (n, h, k) => ({ key: k || n, name: n, hours: h });
      assert.deepStrictEqual(X.evJSON(SCALE_EXPR), SCALE_WANT, '자 끝이 40 이하 40, 넘으면 8의 배수 올림이 아니다');
      //  일곱 과제 40시간: 묶지 않고 일곱 조각, 왼쪽 = 앞 과제까지 누적 / 40
      let m = X.evJSON(`awBarModel(${JSON.stringify([T('c', 4), T('a', 16), T('b', 6), T('d', 3), T('e', 2), T('f', 1), T('g', 8)])})`);
      assert.deepStrictEqual([m.total, m.scale], [40, 40]);
      assert.deepStrictEqual(m.segs.map((t) => t.name), ['a', 'g', 'b', 'c', 'd', 'e', 'f'], '과제 전부가 많은 순 조각 하나씩이 아니다');
      assert.ok(!('other' in m) && !('all' in m), '그 외 묶음이나 펼친 목록이 남았다');
      assert.deepStrictEqual(m.segs.map((t) => t.left), [0, 16, 24, 30, 34, 37, 39].map((v) => v / 40 * 100), '조각 왼쪽이 정확한 누적 비율이 아니다');
      assert.deepStrictEqual(m.segs.map((t) => t.pct), [16, 8, 6, 4, 3, 2, 1].map((v) => v / 40 * 100), '조각 폭이 시간 / 척도가 아니다');
      //  작은 과제도 따로(19 와 0.5), 마지막 조각은 합계 / 척도 에서 끝난다
      m = X.evJSON(`awBarModel(${JSON.stringify([T('a', 19), T('b', 0.5)])})`);
      assert.deepStrictEqual([m.segs.map((t) => t.name), m.scale], [['a', 'b'], 40], '작은 과제가 따로 그려지지 않는다');
      assert.ok(near(m.segs[1].left + m.segs[1].pct, 19.5 / 40 * 100), '마지막 조각이 합계 / 척도에서 끝나지 않는다');
      //  52시간 주: 자 끝 56, 막대는 52 에서 끝난다
      m = X.evJSON(`awBarModel(${JSON.stringify([T('a', 30), T('b', 22)])})`);
      assert.deepStrictEqual([m.total, m.scale, m.segs.map((t) => t.left)], [52, 56, [0, 30 / 56 * 100]]);
      assert.ok(near(m.segs[1].left + m.segs[1].pct, 52 / 56 * 100), '52시간 주의 막대가 52 에서 끝나지 않는다');
      //  같은 시간은 받은 순서 그대로(안정 정렬)
      assert.deepStrictEqual(X.evJSON(`awBarModel(${JSON.stringify([T('x', 2), T('y', 5), T('z', 2)])}).segs.map(function(t){ return t.name; })`), ['y', 'x', 'z']);
      m = X.evJSON(`awBarModel(${JSON.stringify([T('a', 0), T('b', 0)])})`);
      assert.deepStrictEqual([m.total, m.segs], [0, []], '시간 0 이 빈 막대가 아니다');
      //  근무 시간(바탕 칸): 월~금 중 공휴일이 아닌 날 x 8. 12/25 성탄절(금) 32, 추석 9/24~25(목, 금) 24, 대체공휴일 9/28(월) 32
      assert.deepStrictEqual(['2026-12-14', '2026-12-21', '2026-09-21', '2026-09-28'].map((d) => X.ev(`awWorkHours('${d}')`)), [40, 32, 24, 32], '근무 시간이 공휴일 뺀 평일 x 8 이 아니다');
      //  눈금 줄: 8시간마다, 0 은 없고 끝 숫자는 오른쪽 맞춤(금은 100% - 1px)
      const tk = (s) => X.evJSON(`(function(){ var d = document.createElement('div'); d.innerHTML = awTicksHtml(${s}); var k = d.firstChild;
        return { hidden: k.getAttribute('aria-hidden'), nums: [].map.call(k.querySelectorAll('span'), function(x){ return x.textContent; }),
          lefts: [].map.call(k.querySelectorAll('span'), function(x){ return x.getAttribute('style'); }), ends: [].map.call(k.querySelectorAll('span.end'), function(x){ return x.textContent; }),
          lastI: k.querySelector('i:last-of-type').getAttribute('style') }; })()`);
      let t = tk(40);
      assert.deepStrictEqual([t.hidden, t.nums, t.ends, t.lastI], ['true', ['8', '16', '24', '32', '40'], ['40'], 'left:calc(100% - 1px)'], '척도 40 의 눈금이 8 16 24 32 40 이 아니다');
      assert.deepStrictEqual(t.lefts, ['left:20.000%', 'left:40.000%', 'left:60.000%', 'left:80.000%', 'left:100.000%']);
      t = tk(56);
      assert.deepStrictEqual([t.nums, t.ends], [['8', '16', '24', '32', '40', '48', '56'], ['56']], '척도 56 의 눈금이 다르다');
      //  과제는 id 로 센다(이름이 같아도 따로), 이름으로만 아는 줄은 캘린더 과제 id 로 찾는다. 임시 저장이 있으면 그것(과제별은 블록 시간)
      const proj = JSON.stringify([{ key: 'c-a', name: '알파' }, { key: 'c-b', name: '베타' }]);
      assert.deepStrictEqual(X.evJSON(`awWeekTasks({ hours: [{ name: '알파', catUid: 'c-a', projectUid: '', hours: 3 }, { name: '알파', catUid: 'c-a2', projectUid: '', hours: 5 }, { name: '베타', catUid: '', projectUid: '', hours: 1 }] }, null, ${proj})`),
        [{ key: 'c-a2', name: '알파', hours: 5 }, { key: 'c-a', name: '알파', hours: 3 }, { key: 'c-b', name: '베타', hours: 1 }]);
      assert.deepStrictEqual(X.evJSON(`awWeekTasks({ hours: null, content: '[알파] : 12\\n[모름] : 2\\n-----\\n합계 : 14' }, null, ${proj})`), [{ key: 'c-a', name: '알파', hours: 12 }, { key: 'n:모름', name: '모름', hours: 2 }], '시간 표가 없는 기록을 글에서 읽지 않았다');
      assert.deepStrictEqual(X.evJSON(`awWeekTasks({ hours: [{ name: '알파', catUid: 'c-a', hours: 9 }] }, { form: 'blk', blk: { tasks: [{ catUid: 'c-b', name: '베타', hours: 4 }] }, hrs: [], hours: {} }, ${proj})`), [{ key: 'c-b', name: '베타', hours: 4 }], '임시 저장(과제별)보다 기록을 먼저 썼다');
      assert.deepStrictEqual(X.evJSON(`awWeekTasks(null, { form: 'free', blk: null, hrs: ['베타', '알파'], hours: { '알파': 2, '베타': 0 } }, ${proj})`), [{ key: 'c-a', name: '알파', hours: 2 }], '자유 입력 임시 저장의 시간 목록을 읽지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(W) 월별 카드: 달력 줄마다 카드(위에서 아래로), 상태와 가운데(작성, 시간 없음, 막대), 막대(안 C: 40시간 자, 바탕 칸, 과제 전부, 눈금), 범례(과제 전부와 시간), 빗금, 마우스 강조, 걸친 주는 두 달에 같음, 달 합계 없음', async () => {
    const X = await bootMain();
    try {
      X.ev('state.categories = state.categories.concat(' + JSON.stringify(TEX_CATS) + ')');
      stubHost(X, `{ reportWeeklyList: { ok: true, rows: ${JSON.stringify(NOV.concat([SPAN, DEC21]))} }, attendOpen: { ok: true, error: '' } }`);
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-11-20'");
      X.$('#pcTabAttend').click(); await tick();
      //  맨 위 이동 줄은 일간처럼 ‹ 오늘 › 2026년 11월(예전: 주간은 날짜 자리를 감추고 ⚲ 보기 단추, body.at-nodate)
      assert.ok(!X.doc.body.classList.contains('at-nodate'), '주간에서 이동 단추와 제목이 숨는다');
      assert.strictEqual(X.$('#btnTitle').textContent, '2026년 11월');
      assert.ok(!X.$('#awFb') && !X.$('#awFbBtn') && !X.$('#awfQ') && !X.$('#awTbl') && !X.$('#awList .aw-mnav'), '걷은 보기 단추, 찾기 칸, 표가 남았거나 메인 창 목록에 근태 창용 이동 단추가 있다');
      assert.deepStrictEqual(cardsOf(X), [
        ['2026-11-02', '11월 첫째주', '11/2 ~ 11/7', '미작성', '작성', ''],
        ['2026-11-09', '11월 둘째주', '11/9 ~ 11/14', '완료', '시간 없음', ''],
        ['2026-11-16', '11월 셋째주', '11/16 ~ 11/21', '완료', X.$('#awCards .aw-card[data-awmon="2026-11-16"] .aw-cm').textContent, '40 시간'],
        ['2026-11-23', '11월 넷째주', '11/23 ~ 11/28', '완료', X.$('#awCards .aw-card[data-awmon="2026-11-23"] .aw-cm').textContent, '19.5 시간'],
        ['2026-11-30', '11월 다섯째주', '11/30 ~ 12/5', '완료', X.$('#awCards .aw-card[data-awmon="2026-11-30"] .aw-cm').textContent, '16 시간'],
      ], '11월 카드가 다르다');
      assert.strictEqual(X.$('#awCnt').textContent, '4주');
      assert.ok(!/합계/.test(X.$('#awList').textContent), '달 합계가 있다(걸친 주를 두 번 센다)');
      //  막대: 과제 여덟 개가 조각 여덟(이름 같은 알파 둘은 id 로 따로), 많은 순, 왼쪽 = 누적 / 40, 마지막이 아니면 오른쪽을 2px 덜 그림, 마지막은 40 에서 끝
      const s16 = segsOf(X, '2026-11-16');
      assert.strictEqual(s16.length, 8, '조각 수가 과제 수가 아니다(묶음 없음)');
      assert.deepStrictEqual(s16.map((x) => x.title), ['알파 16시간', '알파 8시간', '베타 6시간', '감마 4시간', '휴가 3시간', '기타 하나 2시간', '기타 둘 0.5시간', '기타 셋 0.5시간'], '조각 순서나 title(이름 시간)이 다르다');
      assert.deepStrictEqual(s16.map((x) => x.left), [0, 40, 60, 75, 85, 92.5, 97.5, 98.75], '조각 왼쪽이 정확한 누적 비율이 아니다');
      assert.deepStrictEqual(s16.map((x) => x.width), ['max(1px, calc(40.000% - 2px))', 'max(1px, calc(20.000% - 2px))', 'max(1px, calc(15.000% - 2px))', 'max(1px, calc(10.000% - 2px))',
        'max(1px, calc(7.500% - 2px))', 'max(1px, calc(5.000% - 2px))', 'max(1px, calc(1.250% - 2px))', '1.250%'], '조각 폭이 시간 / 척도(마지막이 아니면 2px 덜)가 아니다');
      assert.ok(near(s16[7].left + parseFloat(s16[7].width), 100), '마지막 조각이 합계 / 척도(40 / 40)에서 끝나지 않는다');
      assert.deepStrictEqual(s16.map((x) => [x.first, x.last]), [[true, false]].concat(Array(6).fill([false, false]), [[false, true]]), '첫 조각 왼쪽과 마지막 조각 오른쪽만 둥글지 않다');
      assert.deepStrictEqual(s16.map((x) => x.color), ['#3e5be0', '#3e5be0', '#2e9e6b', '#d97706', '#5b6b7d', '#8a93a6', '#8a93a6', '#8a93a6'], '과제 색이 달력과 같은 색(id 먼저, 이름, 못 찾으면 회색)이 아니다');
      assert.ok(s16.every((x) => x.text === ''), '막대 안에 글자가 있다');
      assert.deepStrictEqual(segsOf(X, '2026-11-23').map((x) => [x.title, x.left, x.width]), [['알파 19시간', 0, 'max(1px, calc(47.500% - 2px))'], ['베타 0.5시간', 47.5, '1.250%']], '작은 과제가 따로 그려지지 않는다');
      //  자, 바탕 칸, 눈금, aria-label: 11/16 주는 공휴일이 없어 근무 40시간(바탕 칸 100%), 눈금 8 16 24 32 40(0 없음, 끝은 오른쪽 맞춤)
      const b16 = barOf(X, '2026-11-16');
      assert.deepStrictEqual([b16.role, b16.track, b16.ticks, b16.tickHidden, b16.lastTick, b16.endTick], ['img', 'width:100.000%', ['8', '16', '24', '32', '40'], 'true', 'left:calc(100% - 1px)', 'end']);
      assert.strictEqual(b16.label, '과제별 시간: 알파 16시간, 알파 8시간, 베타 6시간, 감마 4시간, 휴가 3시간, 기타 하나 2시간, 기타 둘 0.5시간, 기타 셋 0.5시간', 'aria-label 에 과제 전부와 시간이 없다');
      //  범례: 과제 전부, 막대와 같은 순서(n번째 = n번째 조각), 점과 이름(말줄임 칸, 전체 이름 title)과 시간. 누르는 단추가 아니다
      const l16 = lgOf(X, '2026-11-16');
      assert.deepStrictEqual(l16.map((x) => [x.name, x.hours, x.i]), [['알파', '16시간', '0'], ['알파', '8시간', '1'], ['베타', '6시간', '2'], ['감마', '4시간', '3'], ['휴가', '3시간', '4'],
        ['기타 하나', '2시간', '5'], ['기타 둘', '0.5시간', '6'], ['기타 셋', '0.5시간', '7']], '범례가 과제 전부와 시간(막대와 같은 순서)이 아니다');
      assert.ok(l16.every((x) => x.tag === 'SPAN' && x.cls === 'aw-li' && x.tip === x.name), '범례 항목이 누르는 단추이거나 이름 칸에 전체 이름 title 이 없다');
      assert.deepStrictEqual(l16.map((x) => x.color), s16.map((x) => x.color), '범례 점 색이 막대 조각과 다르다');
      //  그 외 묶음, 펼치기, +n 은 없다
      assert.ok(!X.$('#awCards .aw-lo, #awCards .aw-lmore, #awCards .aw-all, #awCards [data-awmore], #awCards button.aw-li, #awCards .aw-sl, #awCards .aw-seg.other'), '그 외 펼치기나 +n 요소가 남았다');
      assert.ok(!/그 외|\+\d/.test(X.$('#awCards').textContent), '카드에 그 외나 +n 글자가 있다');
      //  범례에 마우스를 올리면 같은 자리 조각만 진하게(.hl 막대의 .on), 범례 밖으로 나가면 풀린다. 자리와 크기는 그대로
      const over = (el) => el.dispatchEvent(new X.w.MouseEvent('mouseover', { bubbles: true }));
      const hl = () => X.evJSON(`(function(){ var b = document.querySelector('#awCards .aw-card[data-awmon="2026-11-16"] .aw-bar');
        return { hl: b.classList.contains('hl'), on: [].map.call(b.querySelectorAll('.aw-seg.on'), function(s){ return s.dataset.awi; }), other: document.querySelectorAll('#awCards .aw-bar.hl').length,
          style: [].map.call(b.querySelectorAll('.aw-seg'), function(s){ return s.getAttribute('style'); }).join('|') }; })()`);
      const before = hl().style;
      over(X.$('#awCards .aw-card[data-awmon="2026-11-16"] .aw-li[data-awi="2"] .aw-ln'));
      let h = hl();
      assert.deepStrictEqual([h.hl, h.on, h.other], [true, ['2'], 1], '범례 셋째 항목에 마우스를 올렸는데 셋째 조각만 진하지 않다');
      assert.strictEqual(h.style, before, '강조가 조각 자리나 크기를 바꿨다');
      assert.ok(/\.aw-bar\.hl \.aw-seg:not\(\.on\)\{opacity:\.28\}/.test(app), '강조 밖 조각을 흐리게(불투명도 .28) 하지 않는다');
      over(X.$('#awCards .aw-card[data-awmon="2026-11-23"] .aw-li[data-awi="1"]'));
      assert.deepStrictEqual([hl().hl, hl().other], [false, 1], '다른 카드 범례로 옮겼는데 앞 카드 강조가 남았다');
      over(X.$('#awCards .aw-card[data-awmon="2026-11-16"] .aw-ct'));
      assert.strictEqual(X.doc.querySelectorAll('#awCards .aw-bar.hl').length, 0, '범례 밖으로 나갔는데 강조가 풀리지 않는다');
      //  그린 뒤 재는 일(조각 이름, +n)과 창 크기 재기는 걷었다
      assert.ok(!/function awListFit\(|function awLegendFit\(|AW_BAR_TOP|AW_BAR_MIN|AWL\.open/.test(app) && !/\.aw-sl\{|\.aw-seg\.fit|\.aw-lmore|\.aw-all\{/.test(app), '걷은 재기, 그 외 묶음, 펼치기 코드가 남았다');
      const s30 = cardsOf(X)[4];
      //  12월로(맨 위 ›): 걸친 주(11/30~12/5)는 12월 첫 카드이고 같은 보고라 제목, 상태, 시간, 막대가 같다
      X.$('#btnNext').click(); await tick();
      assert.deepStrictEqual(X.evJSON('__calls').filter((c) => c[0] === 'reportWeeklyList').pop(), ['reportWeeklyList', { from: '2026-11-23', to: '2027-01-02' }], '12월 범위(걸친 주 포함)로 읽지 않았다');
      assert.strictEqual(X.$('#btnTitle').textContent, '2026년 12월');
      const dec = cardsOf(X);
      assert.deepStrictEqual(dec.map((c) => c[0]), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
      assert.deepStrictEqual(dec[0], s30, '걸친 주가 두 달에서 다르다(정책 3, 5)');
      assert.deepStrictEqual(segsOf(X, '2026-11-30').map((x) => [x.title, x.left, x.width]), [['알파 10시간', 0, 'max(1px, calc(25.000% - 2px))'], ['베타 6시간', 25, '15.000%']]);
      assert.deepStrictEqual(dec.slice(1).map((c) => [c[1], c[3]]), [['12월 둘째주', '미작성'], ['12월 셋째주', '미작성'], ['12월 넷째주', '완료'], ['12월 다섯째주', '미작성']]);
      //  12/21 주: 12/25 성탄절이라 근무 32시간(바탕 칸 32 / 40 = 80%), 다 적어 막대가 바탕 칸 끝(80%)에서 끝난다
      const b21 = barOf(X, '2026-12-21'), s21 = segsOf(X, '2026-12-21'), l21 = lgOf(X, '2026-12-21');
      assert.deepStrictEqual([b21.track, b21.ticks], ['width:80.000%', ['8', '16', '24', '32', '40']], '공휴일 낀 주의 바탕 칸이 근무 시간(32시간)이 아니다');
      assert.ok(near(s21[4].left + parseFloat(s21[4].width), 80), '32시간 주 막대가 80% 에서 끝나지 않는다');
      //  색 겹침 빗금: 과제 목록 순서에서 앞 과제와 같은 색(델타 = 베타)이거나 거리 5 미만(제타, 엡실론과 2.9)인 뒤 과제만. 이타(가장 가까운 과제와 6.05)는 아니다. 막대 조각과 범례 점 둘 다
      assert.deepStrictEqual(s21.map((x) => [x.title, x.color, x.tex]), [['베타 8시간', '#2e9e6b', false], ['델타 8시간', '#2e9e6b', true], ['엡실론 6시간', '#0891b2', false], ['제타 6시간', '#0f9bb5', true], ['이타 4시간', '#0d9488', false]], '색이 겹치는 뒤 과제에만 빗금이 아니거나 과제 색이 바뀌었다');
      assert.deepStrictEqual(l21.map((x) => x.tex), s21.map((x) => x.tex), '범례 점의 빗금이 막대 조각과 다르다');
      //  범례와 막대는 누르는 것이 아니다: 카드 어디를 눌러도 그 주 편집이 열린다
      X.$('#awCards .aw-card[data-awmon="2026-12-21"] .aw-li[data-awi="1"]').click(); await tick();
      const ops = X.evJSON("__calls.filter(function(c){ return c[0] === 'attendOpen'; })");
      assert.deepStrictEqual(ops.map((c) => c[1].payload.mon), ['2026-12-21'], '범례를 눌렀는데 그 주 편집이 열리지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(W) 처음 쓰는 걸친 주: 11월 카드는 11월 다섯째주, 12월 카드는 12월 첫째주로 열고(정책 2), 쓴 뒤에는 두 달 모두 저장된 제목(정책 3). 키보드 위아래, Enter, ←', async () => {
    const X = await bootMain();
    try {
      stubHost(X, `{ reportWeeklyList: { ok: true, rows: ${JSON.stringify(NOV)} }, attendOpen: { ok: true, error: '' } }`);
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-12-10'");
      X.$('#pcTabAttend').click(); await tick();
      assert.deepStrictEqual(cardsOf(X)[0].slice(0, 4), ['2026-11-30', '12월 첫째주', '11/30 ~ 12/5', '미작성'], '처음 쓰는 걸친 주의 12월 카드 제목이 12월 기준이 아니다');
      const ops = () => X.evJSON("__calls.filter(function(c){ return c[0] === 'attendOpen'; })").map((c) => [c[1].payload.mon, c[1].payload.picked || '']);
      X.$('#awCards .aw-card[data-awmon="2026-11-30"]').click(); await tick();
      assert.deepStrictEqual(ops(), [['2026-11-30', '12월 첫째주']], '12월 카드가 12월 기준 제목으로 열지 않았다');
      //  키보드: 카드 사이 위아래 화살표, Enter 로 열기, ← 는 일간처럼 지난달
      const key = (el, k) => { el.focus(); el.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); };
      const first = X.$('#awCards .aw-card');
      key(first, 'ArrowDown');
      assert.strictEqual(X.doc.activeElement.dataset.awmon, '2026-12-07', '아래 화살표가 다음 카드로 옮기지 않았다');
      assert.deepStrictEqual([first.tabIndex, X.doc.activeElement.tabIndex], [-1, 0], '카드 Tab 자리(하나만 0)가 따라가지 않았다');
      key(X.doc.activeElement, 'ArrowUp');
      assert.strictEqual(X.doc.activeElement.dataset.awmon, '2026-11-30');
      key(X.$('#awCards .aw-card[data-awmon="2026-12-07"]'), 'Enter'); await tick();
      assert.deepStrictEqual(ops()[1], ['2026-12-07', '12월 둘째주'], 'Enter 가 카드를 열지 않았다');
      key(X.$('#awCards .aw-card'), 'ArrowLeft'); await tick();
      assert.strictEqual(X.$('#btnTitle').textContent, '2026년 11월', '← 가 지난달로 옮기지 않았다');
      assert.deepStrictEqual(cardsOf(X)[4].slice(0, 4), ['2026-11-30', '11월 다섯째주', '11/30 ~ 12/5', '미작성'], '처음 쓰는 걸친 주의 11월 카드 제목이 11월 기준이 아니다');
      X.$('#awCards .aw-card[data-awmon="2026-11-30"] [data-awwrite]').click(); await tick();
      assert.deepStrictEqual(ops()[2], ['2026-11-30', '11월 다섯째주']);
      //  11월 카드로 써서 보냈다: 이제 두 달 모두 그 제목이고 제목을 싣지 않는다(저장된 제목으로 연다)
      X.ev(`__rep.reportWeeklyList = { ok: true, rows: ${JSON.stringify(NOV.concat([SPAN]))} }`);
      X.ev("__reportWeeklySaved({ periodStart: '2026-11-30' })"); await tick();
      assert.deepStrictEqual(cardsOf(X)[4].slice(1, 4), ['11월 다섯째주', '11/30 ~ 12/5', '완료']);
      X.$('#btnNext').click(); await tick();
      assert.deepStrictEqual(cardsOf(X)[0].slice(1, 4), ['11월 다섯째주', '11/30 ~ 12/5', '완료'], '12월 목록의 걸친 주가 저장된 제목이 아니다(정책 3)');
      X.$('#awCards .aw-card[data-awmon="2026-11-30"]').click(); await tick();
      assert.deepStrictEqual(ops()[3], ['2026-11-30', ''], '이미 쓴 주를 12월 카드로 열며 12월 제목을 실었다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(B) 처음 쓰는 주를 카드로 열면 편집 제목이 보고 있는 달 기준이다(브라우저는 그 자리에서), 임시 저장한 주는 저장된 제목', () => {
    const X = bootBrowser();
    try {
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-12-03'; pcSetTab('attend')");
      X.$('#awCards .aw-card[data-awmon="2026-11-30"]').click();
      assert.deepStrictEqual([X.ev('AWE.mon'), X.$('#awSubj').value, X.ev('AWE.picked')], ['2026-11-30', '12월 첫째주', '12월 첫째주'], '12월 카드로 연 걸친 주의 제목이 12월 기준이 아니다');
      input(X, '#awMeet', '글');
      X.$('#awBack').click();
      X.ev("ATT.anchor = '2026-11-03'; atRenderMonth()");
      assert.deepStrictEqual(X.evJSON(`[].map.call(document.querySelectorAll('#awCards .aw-card[data-awmon="2026-11-30"] .aw-ct, #awCards .aw-card[data-awmon="2026-11-30"] .aw-badge'), function(e){ return e.textContent; })`), ['12월 첫째주', '작성 중'], '11월 목록의 걸친 주가 임시 저장의 제목이 아니다');
      X.$('#awCards .aw-card[data-awmon="2026-11-30"]').click();
      assert.strictEqual(X.$('#awSubj').value, '12월 첫째주', '임시 저장한 주를 11월 카드로 열었는데 제목이 바뀌었다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  // ── (A) 근태 창 ─────────────────────────────────────────────────────
  const ATTEND_URL = 'https://tcapp.local/index.html?win=attend';
  const PROJ = CATS.map((c) => ({ key: c.id, name: c.name, color: c.color }));
  const wpayload = (mon, saved) => ({ v: 1, kind: 'week', mon: mon || MON, me: { userId: 7, loginId: 'tester', name: '시험자' }, saved: saved || null, projects: PROJ, refresh: false });
  const DAILY = [
    { date: '2026-10-26', status: '1', overtime: 0, content: '[알파] : 6\n&nbsp;&nbsp;- 연동 환경 구축 중\n\n[휴가] : 2', sentAt: '' },
    { date: '2026-10-27', status: '1', overtime: 0, content: '[알파] : 4\n&nbsp;&nbsp;- 연동 환경 구축 중\n- 요구사항 구현\n\n[베타] : 4\n- 회신', sentAt: '' },
  ];
  const LAST = WROW('2026-10-19', { plan: '[베타]\n- 다음 일\n\n[모름]\n- 무엇' });
  const REP = `{ reportDailyList: { ok: true, rows: ${JSON.stringify(DAILY)} },
    reportWeeklyList: function(p){ return { ok: true, rows: (p.from <= '2026-10-19' && p.to >= '2026-10-19') ? [${JSON.stringify(LAST)}] : [] }; } }`;
  function bootAttend() {
    const A = boot(app, ATTEND_URL, true);
    clearDrafts(A);
    stubHost(A, REP);
    return A;
  }
  const KEYA = `tc_attWDraft:7:${MON}`;
  async function openNewA(A) { A.ev('__attendWinOpen(' + JSON.stringify(wpayload()) + ')'); await tick(40); }

  test('(A) 주간 payload: 주간 편집만 보이고, 처음 여는 주는 이번 주 일간 보고(그 주 7일)와 지난주 차주계획을 가져와 처음 상태로 삼는다', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      assert.ok(shown(A, '#awEd') && !shown(A, '#atEd') && !shown(A, '#awList'), '주간 편집만 보이지 않는다');
      assert.strictEqual(A.$('#awEd').parentElement, A.doc.body, '주간 편집이 창 전체로 옮겨지지 않았다');
      const calls = A.evJSON('__calls');
      assert.deepStrictEqual(calls.map((c) => c[0]), ['reportDailyList', 'reportWeeklyList'], '두 가져오기를 하지 않았다');
      assert.deepStrictEqual(calls[0][1], { from: MON, to: SAT, detail: true }, '이번 주 일간 보고를 메모와 줄까지(detail) 읽지 않았다(구조 22)');
      assert.deepStrictEqual(calls[1][1], { from: '2026-10-19', to: '2026-10-19' });
      assert.strictEqual(A.ev('AWE.prog'), '[알파]\n  - 연동 환경 구축 중\n\n  - 연동 환경 구축 중\n- 요구사항 구현\n\n[베타]\n- 회신\n\n[휴가]\n-', '진행사항 초안이 [과제명] 머리 글이 아니다');
      assert.strictEqual(A.$('#awProg').value, A.ev('AWE.prog'));
      assert.deepStrictEqual(hrs(A), ['알파', '베타', '휴가']);
      assert.deepStrictEqual(A.evJSON('awHoursFor(AWE.hrs, AWE.hours)'), { '알파': 10, '베타': 4, '휴가': 2 });
      assert.strictEqual(A.ev('AWE.plan'), '[베타]\n- 다음 일\n\n[모름]\n- 무엇', '지난주 차주계획이 글 그대로가 아니다');
      assert.strictEqual(A.ev('awDirty()'), false, '가져온 결과가 처음 상태가 아니다');
      assert.strictEqual(A.ev(`localStorage.getItem('${KEYA}')`), null, '가져오기만으로 임시 저장을 썼다');
      //  바닥 안내는 한 문장, 흐린 색(초록은 보고 성공만). 지난주 기록이 없다는 말은 가져오기 패널의 단추 곁에
      assert.strictEqual(A.$('#awMsg').textContent, '일간 보고를 가져왔습니다.');   // 개수 설명은 UI-COPY-AUDIT-1201 2.6 에서 뺐다
      assert.strictEqual(A.$('#awMsg').className, 'at-msg', '가져오기 안내가 초록(ok)이다');
      assert.strictEqual(A.ev('AWE.form'), 'free', '처음 입력 방식이 자유 입력이 아니다');
      assert.strictEqual(A.$('#awSend').disabled, false);
      assert.ok(A.doc.title.startsWith('주간보고 '));
      //  과제투입시간에 과제를 더하면 시간 칸이 그 주 일간 합계로 생긴다
      A.$('#awHours [data-whx="1"]').click();
      assert.deepStrictEqual(hrs(A), ['알파', '휴가']);
      addHours(A, '베타');
      assert.deepStrictEqual(hoursRows(A).find((r) => r[0] === '베타'), ['베타', '4'], '더한 과제의 시간 칸이 그 주 일간 합계가 아니다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 완료한 주는 DB 기록으로 열고(가져오기 없음, 회의내용 포함, 작성한 시각), 전체 가져오기는 같은 이름 칸 끝에 붙이고 시간은 그 주 값으로 바꾼다(F20)', async () => {
    const A = bootAttend();
    try {
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, WROW(MON, { subject: '10월 다섯째주', content: '[알파] : 8\n[휴가] : 2\n-----\n합계 : 10', endwork: '[알파]\n&nbsp;&nbsp;- 한 일\n\n[휴가]\n-', meeting: '- 회의&nbsp;내용' }))) + ')');
      await tick(40);
      assert.deepStrictEqual(A.evJSON('__calls').map((c) => c[0]), ['reportDailyList'], '완료한 주인데 가져오기를 했다(일간 합계 읽기만 해야 한다)');
      assert.strictEqual(A.ev('AWE.prog'), '[알파]\n  - 한 일\n\n[휴가]\n-', '완료한 주의 진행사항이 기록 글 그대로가 아니다');
      assert.deepStrictEqual(hoursRows(A), [['알파', '8'], ['휴가', '2']], '시간 줄이 없는 기록이면 과제투입시간 글에서 되살린다');
      assert.strictEqual(A.ev('AWE.plan'), '[베타]\n- 다음 일');
      assert.strictEqual(A.$('#awMeet').value, '- 회의 내용');
      assert.ok(/^작성한 시각 \d{4}-\d\d-\d\d \d\d:\d\d$/.test(A.$('#awSent').textContent), '작성한 시각이 없다');
      assert.strictEqual(A.ev('awDirty()'), false);
      //  가져오기(W7): 기본 주는 지난주, 그 주 저장된 보고를 미리보기와 같은 폼으로 보인다. [← 전체 가져오기]는 진행사항, 차주계획, 회의내용을 같은 이름 칸 끝에 붙인다
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      assert.ok(shown(A, '#awImp') && !shown(A, '#awPv') && shown(A, '#awImFoot'));
      assert.strictEqual(A.$('#awImWk').textContent, '10/19~10/24', '가져오기의 기본 주가 지난주가 아니다');
      assert.strictEqual(A.$('#awImNf .nf-box[data-nf="차주계획"]').textContent, '[베타]\n- 다음 일\n\n[모름]\n- 무엇');
      assert.strictEqual(A.$('#awImNf .nf-box[data-nf="진행사항"]').textContent, '[알파]\n  - 한 일');
      A.$('#awImAll').click();
      assert.strictEqual(A.ev('AWE.plan'), '[베타]\n- 다음 일\n[베타]\n- 다음 일\n\n[모름]\n- 무엇', '지난주 차주계획을 차주계획 칸 끝에 붙이지 않았다');
      assert.strictEqual(A.$('#awPlan').value, A.ev('AWE.plan'));
      assert.strictEqual(A.ev('AWE.prog'), '[알파]\n  - 한 일\n\n[휴가]\n-\n[알파]\n  - 한 일', '지난주 진행사항을 진행사항 칸 끝에 붙이지 않았다');
      assert.strictEqual(A.ev('AWE.meet'), '- 회의 내용\n- 회의', '지난주 회의내용을 회의내용 칸 끝에 붙이지 않았다');
      assert.deepStrictEqual(hoursRows(A), [['알파', '8'], ['휴가', '2']], '가져온 시간(지난주 글의 알파 8)으로 바꾸고 휴가는 그대로가 아니다(F20)');
      assert.strictEqual(A.$('#awMsg').textContent, '10/19~10/24 보고 넣음');
      assert.strictEqual(A.ev('awDirty()'), true);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 가져오기: 그 주 주간 보고가 없으면 폼 자리에 없음, [← 전체 가져오기]가 꺼지고 진행사항과 과제투입시간은 그대로다', async () => {
    const A = bootAttend();
    try {
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, WROW(MON, { subject: '10월 다섯째주', content: '[알파] : 8\n[휴가] : 2\n-----\n합계 : 10', endwork: '[알파]\n&nbsp;&nbsp;- 한 일\n\n[휴가]\n-', meeting: '' }))) + ')');
      await tick(40);
      input(A, '#awProg', '[알파]\n- 사람이 고친 글');
      const before = { prog: A.ev('AWE.prog'), hours: hoursRows(A) };
      A.ev('__rep.reportWeeklyList = { ok: true, rows: [] }');
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      assert.ok(shown(A, '#awImNone') && !shown(A, '#awImNf'), '보고가 없는데 없음이 보이지 않는다');
      assert.strictEqual(A.$('#awImAll').disabled, true, '보고가 없는데 전체 가져오기가 켜져 있다');
      A.ev('awImAll()');
      assert.strictEqual(A.ev('AWE.prog'), before.prog, '일간 보고가 없는데 진행사항을 지웠다');
      assert.strictEqual(A.$('#awProg').value, before.prog);
      assert.deepStrictEqual(hoursRows(A), before.hours, '일간 보고가 없는데 과제투입시간을 바꿨다');
      assert.strictEqual(A.ev('awDirty()'), true, '사람이 고친 글이 처음 상태로 돌아갔다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 가져오기 일간 보고(F12, 자유 입력): 이번 주가 기본, 자동 채움이 읽은 일간을 다시 읽지 않고, 같은 줄은 한 번, 진행사항 끝에 넣고 시간은 그 주 합계로 바꾼다(F20)', async () => {
    const A = bootAttend();
    try {
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, WROW(MON, { subject: '10월 다섯째주', content: '[알파] : 8\n[휴가] : 2\n-----\n합계 : 10', endwork: '[알파]\n- 한 일', meeting: '- 회의' }))) + ')');
      await tick(40);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      assert.strictEqual(A.$('#awImSrc').textContent, '주간 보고 ▾', '처음 출처가 주간 보고가 아니다');
      A.$('#awImSrc').click();
      A.$('#awImSrcMenu [data-awimsrc="daily"]').click(); await tick(40);
      assert.strictEqual(A.$('#awImSrc').textContent, '일간 보고 ▾');
      assert.strictEqual(A.$('#awImWk').textContent, '10/26~10/31', '일간 보고의 기본 주가 편집 중인 주가 아니다');
      assert.strictEqual(A.$('#awImNext').disabled, true, '편집 중인 주 뒤로 갈 수 있다');
      assert.strictEqual(A.evJSON("__calls.filter(function(c){ return c[0] === 'reportDailyList'; }).length"), 1, '열 때 읽은 이번 주 일간 보고를 다시 읽었다');
      const box = (k) => A.$(`#awImNf .nf-box[data-nf="${k}"]`).textContent;
      assert.strictEqual(A.$('#awImNf .nf-subj').textContent, '10월 다섯째주 일간 보고 2일');
      const PROG = '[알파]\n  - 연동 환경 구축 중\n\n- 요구사항 구현\n\n[베타]\n- 회신\n\n[휴가]\n-';
      assert.strictEqual(box('진행사항'), PROG, '과제마다 그 주 일간 글(같은 줄은 한 번)이 아니다');
      assert.strictEqual(box('과제투입시간'), '[알파] : 10\n[베타] : 4\n[휴가] : 2\n-----\n합계 : 16');
      assert.deepStrictEqual([box('미처리사항'), box('차주계획'), box('회의내용')], ['', '', '']);
      const b = A.evJSON('awCur()');
      A.$('#awImAll').click();
      assert.strictEqual(A.ev('AWE.prog'), b.prog + '\n' + PROG, '진행사항 끝에 붙이지 않았다');
      assert.deepStrictEqual([A.ev('AWE.plan'), A.ev('AWE.meet')], [b.plan, b.meet], '차주계획이나 회의내용을 건드렸다');
      //  시간(F20): 저장된 알파 8, 휴가 2 가 그 주 일간 합계로 바뀌고(알파 10) 베타 4 가 들어온다
      assert.deepStrictEqual(hoursRows(A), [['알파', '10'], ['베타', '4'], ['휴가', '2']], '일간 보고 시간 합계로 바꾸지 않았다');
      assert.strictEqual(A.$('#awMsg').textContent, '10/26~10/31 일간 보고 넣음');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  function sendWeekly(A) {
    input(A, '#awProg', A.ev('AWE.prog') + '\n\t- 연차');
    input(A, '#awPlan', '[베타]\n  - 다음 일');
    input(A, '#awMeet', '  - 주간회의');
    const n = A.posted.length;
    A.$('#awSend').click();
    const out = A.posted.slice(n).filter((m) => m.cmd === 'netcusWeekSubmit');
    assert.strictEqual(out.length, 1, 'netcusWeekSubmit 을 한 번 보내지 않았다');
    return out[0];
  }
  test('(A) 보내기: netcusWeekSubmit(기간, 제목, 네 칸과 resultwork, 줄 앞 공백은 &nbsp;), 처리 중 잠금과 닫기 막기, 연속 클릭은 한 번', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      const s = sendWeekly(A);
      const NB = '&nbsp;';
      assert.deepStrictEqual(Object.keys(s).sort(), ['cmd', 'content', 'edate', 'endwork', 'hours', 'planwork', 'resultwork', 'sdate', 'subject']);
      assert.deepStrictEqual(s.hours, [{ name: '알파', catUid: 'c-a', projectUid: '', hours: 10 }, { name: '베타', catUid: 'c-b', projectUid: '', hours: 4 }, { name: '휴가', catUid: 'c-d', projectUid: '', hours: 2 }], '과제투입시간 구조(hours)가 다르다');
      assert.deepStrictEqual([s.sdate, s.edate, s.subject], [MON, SAT, '10월 다섯째주']);
      assert.strictEqual(s.endwork, '[알파]\n' + NB.repeat(2) + '- 연동 환경 구축 중\n\n' + NB.repeat(2) + '- 연동 환경 구축 중\n- 요구사항 구현\n\n[베타]\n- 회신\n\n[휴가]\n-\n' + NB.repeat(4) + '- 연차');
      assert.strictEqual(s.content, '[알파] : 10\n[베타] : 4\n[휴가] : 2\n-----\n합계 : 16');
      assert.strictEqual(s.planwork, '[베타]\n' + NB.repeat(2) + '- 다음 일');
      assert.strictEqual(s.resultwork, NB.repeat(2) + '- 주간회의');
      for (const sel of ['#awSend', '#awClose', '#awBack', '#awPrev', '#awWeekBtn', '#awMeet', '#awSubj', '#awReset', '#awImSrc', '#awImPrev', '#awImWkBtn', '#awImAll', '#awGear'])
        assert.strictEqual(A.$(sel).disabled, true, sel + ' 가 처리 중에 잠기지 않았다');
      assert.strictEqual(A.$('#awSend').textContent, '보고', '보내는 동안 [보고] 글자를 바꿨다(docs/UI-SHIFT-FIX-1202.md 2번)');
      assert.strictEqual(A.$('#awMsg').textContent, '보고하는 중…', '보내는 동안 안내 줄에 진행이 없다');
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`), '보내기 직전에 임시 저장을 쓰지 않았다');
      assert.strictEqual(A.ev('__winCloseRequest()'), 'busy', '보내는 중인데 창 닫기를 막지 않았다');
      const n = A.posted.length;
      A.ev('awSubmit(); awSubmit();');
      assert.strictEqual(A.posted.length, n, '처리 중에 또 보냈다');
      A.ev("__netcusProgress('로그인 중…')");
      assert.strictEqual(A.$('#awMsg').textContent, '로그인 중…');
    } finally { A.close(); }
  });

  test('(A) 성공 회신: 보낸 상태가 처음 상태, 임시 저장은 DB 저장 알림(보낸 모양 그대로일 때만)이 와야 지운다. 실패는 공통 안내', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      sendWeekly(A);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      assert.strictEqual(A.$('#awSend').textContent, '보고'); assert.strictEqual(A.$('#awSend').disabled, false);
      assert.strictEqual(A.$('#awMsg').textContent, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.');
      assert.strictEqual(A.ev('awDirty()'), false, '성공 뒤에도 고친 것으로 본다');
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`), 'DB 저장 알림 전에 임시 저장을 지웠다');
      assert.strictEqual(A.ev('__winCloseRequest()'), 'close');
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.strictEqual(A.ev(`localStorage.getItem('${KEYA}')`), null, 'DB 저장 알림 뒤 임시 저장이 남았다');
      assert.ok(A.$('#awSent').textContent.startsWith('작성한 시각 '), '작성한 시각이 없다');
      assert.strictEqual(A.w.__closeCalls, 0, '성공했는데 창을 닫았다');
      //  보낸 뒤 고친 것은 남긴다
      sendWeekly(A);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요. 같은 기간 글이 2개 있어 가장 최근 글을 열었습니다. 나머지는 회사 화면에서 지워 주세요.')");
      input(A, '#awMeet', '보낸 뒤 고침'); A.ev('awDraftFlushNow()');
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`).includes('보낸 뒤 고침'), '보낸 뒤 고친 임시 저장을 지웠다');
      //  실패
      A.ev("__netcusResult(false, '남의 회신')");
      sendWeekly(A);
      A.ev("__netcusResult(false, '자격증명이 없습니다.')");
      assert.strictEqual(A.$('#awMsg').textContent, '처리를 완료하지 못했습니다. 다시 시도해 주세요.');
      assert.strictEqual(A.$('#awMsg').title, '자격증명이 없습니다.');
      assert.strictEqual(A.$('#awSend').disabled, false);
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`), '실패했는데 임시 저장이 지워졌다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) [인트라넷에서 확인](주간): 그 주를 이 앱으로 쓴 기록이 생기면 보이고, 누르면 netcusViewWeek(sdate, edate)를 청하고 여는 동안 잠근다, 실패면 안내', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      const b = A.$('#awIntra');
      assert.ok(b, '주간 편집 화면에 [인트라넷에서 확인] 단추가 없다');
      assert.strictEqual(b.className, A.$('#atIntra').className, '일간 [인트라넷에서 확인]과 같은 모양(클래스)이 아니다');
      assert.ok(b.closest('.at-ed-foot') && b.previousElementSibling === A.$('#awMsg'), '하단 왼쪽(안내 줄 다음) 자리가 아니다');
      assert.strictEqual(b.hidden, true, '이 앱으로 쓴 기록이 없는 주인데 보인다');
      sendWeekly(A);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      assert.strictEqual(b.hidden, true, 'DB 기록 알림 전에 보인다(목록의 완료 표시와 같은 조건이 아니다)');
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.ok(!b.hidden && !b.disabled && b.textContent === '인트라넷에서 확인', '기록이 생겼는데 단추가 없다');
      stubHost(A, `{ netcusViewWeek: function(p){ return window.__vwReply; } }`);
      A.ev(`window.__vwReply = { ok: true, error: '', marked: true }`);
      const msg0 = A.$('#awMsg').textContent;
      b.click();
      assert.strictEqual(b.disabled, true, '여는 동안 잠그지 않았다');
      assert.strictEqual(b.textContent, '인트라넷에서 확인', '여는 동안 단추 글자를 바꿨다');
      assert.strictEqual(A.$('#awMsg').textContent, '인트라넷 여는 중…', '여는 동안 안내 줄에 진행이 없다');
      A.ev('awIntraClick()');   // 여는 중에 또 눌러도 한 번
      await tick();
      assert.deepStrictEqual(A.evJSON("__calls.filter(function(c){ return c[0] === 'netcusViewWeek'; })"), [['netcusViewWeek', { sdate: MON, edate: SAT }]], 'netcusViewWeek 를 그 주 기간으로 한 번 청하지 않았다');
      assert.ok(!b.disabled && b.textContent === '인트라넷에서 확인');
      assert.strictEqual(A.$('#awMsg').textContent, msg0, '성공했는데 안내를 바꿨다');
      A.ev(`window.__vwReply = { ok: false, error: 'busy', marked: false }`);
      b.click(); await tick();
      assert.ok(A.$('#awMsg').textContent.includes('다른 작업'), '바쁨 안내가 없다');
      A.ev(`window.__vwReply = { ok: false, error: 'no-creds', marked: false }`);
      b.click(); await tick();
      assert.ok(A.$('#awMsg').textContent.includes('로그인 정보가 없습니다'), '자격 없음 안내가 없다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) [인트라넷에서 확인](주간): 완료한 주(DB 기록)로 열면 바로 보이고, 보내는 중에는 잠긴다', async () => {
    const A = bootAttend();
    try {
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, WROW(MON, { subject: '10월 다섯째주' }))) + ')');
      await tick(40);
      const b = A.$('#awIntra');
      assert.ok(!b.hidden && !b.disabled, '완료한 주인데 [인트라넷에서 확인]이 없다');
      sendWeekly(A);
      assert.strictEqual(b.disabled, true, '보내는 중인데 잠기지 않았다');
      A.ev("__netcusResult(false, '임시저장을 확인하지 못했습니다.')");
      assert.ok(!b.hidden && !b.disabled, '보내기가 끝났는데 풀리지 않았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 창 안 목록과 이동: ← 주간 목록은 창 안의 목록(reportWeeklyList), 행은 그 자리에서 열고, ‹ › 는 그 주 기록을 읽어 연다. 닫기 지키기', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      A.$('#awBack').click(); await tick(40);
      assert.ok(shown(A, '#awList') && !shown(A, '#awEd') && !shown(A, '#atEd'), '창 안의 목록이 아니다');
      assert.ok(!A.$('#awList [data-atkind]'), '근태 창 목록에 [일간][주간]이 있다');
      assert.strictEqual(A.evJSON('__calls').slice(-1)[0][0], 'reportWeeklyList');
      assert.strictEqual(A.ev('__winCloseRequest()'), 'close');
      assert.strictEqual(A.$('#awMTitle').textContent, '2026년 10월', '근태 창 목록이 쓰던 주의 달이 아니다');
      A.$('#awList .aw-card[data-awmon="2026-10-19"]').click(); await tick(40);
      assert.ok(shown(A, '#awEd'));
      assert.strictEqual(A.ev('AWE.mon'), '2026-10-19');
      assert.ok(A.ev('AWE.plan').startsWith('[베타]'), '완료한 주를 기록으로 열지 않았다');
      A.$('#awNext').click(); await tick(40);
      assert.strictEqual(A.ev('AWE.mon'), MON);
      //  닫기 지키기
      input(A, '#awMeet', '고친 글');
      assert.ok(!A.$('#awAsk'), '묻는 창이 남아 있다');
      A.$('#awClose').click();
      assert.strictEqual(A.w.__closeCalls, 1, '[닫기]가 고친 글이 있을 때 바로 닫지 않았다');
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`).includes('고친 글'), '닫으며 임시 저장을 쓰지 않았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 새로고침과 모드 바꾸기: 주간 화면의 새로고침은 attendNav refresh 를 청하고 그 회신의 과제 목록만 받는다, 일간 payload 가 오면 일간으로', async () => {
    const A = bootAttend();
    try {
      await openNewA(A);
      const n = A.posted.length;
      A.ev('__attendWinActivated()');
      assert.deepStrictEqual(A.posted.slice(n), [{ cmd: 'attendNav', date: MON, refresh: true }]);
      const prog = A.ev('AWE.prog');
      const daily = { v: 1, date: MON, me: { userId: 7, loginId: 'tester', name: '시험자' }, saved: null, attend: '', attendOt: 0,
        source: { rows: [], hours: {}, fmt: { mkSpec: { kind: 'const', ch: '-' }, indent: 2 } }, projects: PROJ.concat([{ key: 'c-e', name: '엡실론', color: '#123456' }]), refresh: true };
      A.ev('__attendWinOpen(' + JSON.stringify(daily) + ')');
      assert.ok(shown(A, '#awEd') && !shown(A, '#atEd'), '새로고침 회신이 일간으로 바꿨다');
      assert.strictEqual(A.ev('AWE.prog'), prog, '새로고침이 진행사항을 바꿨다');
      A.$('#awEd [data-awadd="hours"]').click();
      assert.ok(A.$('#awAddList [data-awaddname="엡실론"]'), '새 과제가 과제 추가 목록에 없다');
      //  [내 과제 열기]는 메인 창에 청한다(메인 창은 내 과제 창만 연다)
      const k = A.posted.length;
      assert.strictEqual(A.$('#awAddNew').textContent.trim(), '내 과제 열기');
      A.$('#awAddNew').click();
      assert.deepStrictEqual(A.posted.slice(k), [{ cmd: 'attendCatNew' }]);
      assert.ok(!A.$('#awMsg').textContent.includes('메인 창의 내 과제 창'), '작동 방식 안내(메인 창의 내 과제 창에서...)는 지웠다(UI-COPY-AUDIT-1201 2.6)');
      //  일간 payload(새로고침 아님)는 일간 보고로 바꾼다(쓰던 주간 글은 임시 저장)
      input(A, '#awMeet', '주간 글');
      A.ev('__attendWinOpen(' + JSON.stringify(Object.assign({}, daily, { refresh: false })) + ')');
      assert.ok(shown(A, '#atEd') && !shown(A, '#awEd'), '일간 payload 로 일간 보고가 열리지 않았다');
      assert.strictEqual(A.ev('ATE.date'), MON);
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`).includes('주간 글'), '일간으로 바꾸며 주간 임시 저장을 쓰지 않았다');
      assert.strictEqual(A.ev('__winCloseRequest()'), 'close', '일간 화면인데 주간 닫기 묻기를 썼다');
      //  다시 주간 payload
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload()) + ')'); await tick(40);
      assert.ok(shown(A, '#awEd') && !shown(A, '#atEd'));
      assert.strictEqual(A.$('#awMeet').value, '주간 글', '주간으로 돌아왔는데 임시 저장으로 열지 않았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  test('(A) 공식 과제(db-<uid>)는 hours 에 projectUid 를 싣고, 완료한 주는 기록의 시간 줄(hours)로 과제투입시간 목록을 그대로 되살린다', async () => {
    const A = boot(app, ATTEND_URL, true);
    try {
      clearDrafts(A);
      stubHost(A, `{ reportDailyList: { ok: true, rows: [] }, reportWeeklyList: { ok: true, rows: [] } }`);
      const U = '0f8fad5b-d9cb-469f-a165-70867728950e';
      const proj = [{ key: 'db-' + U, name: '공식', color: '#3e5be0' }].concat(PROJ);
      const saved = WROW(MON, { content: '[알파] : 1\n-----\n합계 : 1', hours: [{ name: '공식', projectUid: U, hours: 7.5 }, { name: '감마', projectUid: '', hours: 2 }] });
      A.ev('__attendWinOpen(' + JSON.stringify(Object.assign(wpayload(MON, saved), { projects: proj })) + ')'); await tick(40);
      assert.deepStrictEqual(hoursRows(A), [['공식', '7.5'], ['감마', '2']], '기록의 시간 줄이 있으면 그것으로 되살려야 한다(글보다 먼저)');
      const n = A.posted.length;
      A.$('#awSend').click();
      const out = A.posted.slice(n).find((m) => m.cmd === 'netcusWeekSubmit');
      assert.deepStrictEqual(out.hours, [{ name: '공식', catUid: 'db-' + U, projectUid: U, hours: 7.5 }, { name: '감마', catUid: 'c-c', projectUid: '', hours: 2 }]);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  //  2026-11-16 사용자 결함: 기본 목록에 없는 과제를 [+ 과제 추가]로 넣고 시간을 쓴 뒤 [보고], 그 주를 다시 열면 그 과제가 빠져 있었다.
  //    호스트 흉내: netcusWeekSubmit 을 받아 DB(window.__db)에 SaveWeeklyAsync 처럼 남기고(0 시간 줄 빼기), reportWeeklyList 는 그 DB 를 읽는다.
  const fakeDbHost = (A) => {
    A.ev(`window.__db = {};
      var __rq = hostRequest;
      hostRequest = function(cmd, p){
        if(cmd === 'reportWeeklyList'){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
          var rows = Object.keys(__db).filter(function(k){ return k >= p.from && k <= p.to; }).map(function(k){ return JSON.parse(JSON.stringify(__db[k])); });
          return Promise.resolve({ ok: true, rows: rows }); }
        return __rq(cmd, p); };`);
  };
  const dbStore = (A, m) => A.ev(`__db[${JSON.stringify(m.sdate)}] = ${JSON.stringify({ periodStart: m.sdate, periodEnd: m.edate, subject: m.subject, content: m.content, endwork: m.endwork, plan: m.planwork, meeting: m.resultwork, composedAt: '2026-11-16T01:00:00.000Z',
    hours: (m.hours || []).filter((h) => h.hours > 0).map((h) => ({ name: h.name, projectUid: h.projectUid, hours: h.hours, catUid: h.catUid })) })}`);
  //  근태 창은 닫으면 없어진다. 보낸 뒤 DB 기록 알림 전에 닫아도 보낸 표시가 임시 저장에 남아, 새 창은 보낸 그대로 열고 메인 창이 알림 때 지운다
  async function sentThenClosed(src) {
    let A = boot(src, ATTEND_URL, true), B = null;
    const M = boot(src, 'https://tcapp.local/index.html', true);
    try {
      clearDrafts(A); clearDrafts(M); stubHost(A, REP); stubHost(M, REP);
      await openNewA(A);
      sendWeekly(A);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      assert.strictEqual(A.ev('__winCloseRequest()'), 'close');
      const raw = A.ev(`localStorage.getItem('${KEYA}')`), want = hoursRows(A);
      assert.ok(raw, '닫으며 보낸 글의 임시 저장을 지웠다');
      const again = (at) => { const o = JSON.parse(raw); if (at) o.sentAt = at; const X = boot(src, ATTEND_URL, true); clearDrafts(X); stubHost(X, '{ reportWeeklyList: { ok: true, rows: [] }, reportDailyList: { ok: true, rows: [] } }'); X.w.localStorage.setItem(KEYA, JSON.stringify(o)); return X; };
      //  ① 알림 전에 새 창으로 다시 연다: 보낸 그대로, 고친 것 없음
      B = again(); await openNewA(B);
      assert.strictEqual(B.$('#awMeet').value, '  - 주간회의', '다시 연 창이 보낸 글이 아니다');
      assert.deepStrictEqual(hoursRows(B), want);
      assert.strictEqual(B.ev('awDirty()'), false, '다시 연 창이 보낸 글을 고친 글로 본다');
      B.ev('awDraftFlushNow()');
      assert.ok(B.ev(`localStorage.getItem('${KEYA}')`), '알림 전에 임시 저장을 지웠다');
      B.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.strictEqual(B.ev(`localStorage.getItem('${KEYA}')`), null, '다시 연 창이 알림 뒤 임시 저장을 지우지 않는다');
      B.close();
      //  ② 다시 열고 고치면 남는다
      B = again(); await openNewA(B);
      input(B, '#awMeet', '보낸 뒤 고침'); B.ev('awDraftFlushNow()');
      B.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.ok((B.ev(`localStorage.getItem('${KEYA}')`) || '').includes('보낸 뒤 고침'), '보낸 뒤 고친 글을 지웠다');
      B.close();
      //  ③ 알림이 끝내 안 온다(기록 실패): 기다림이 지나면 작성 중인 글이다
      B = again(new Date(B0(A) - 60 * 60000).toISOString()); await openNewA(B);
      assert.strictEqual(B.ev('awDirty()'), true, '기록되지 않은 글을 끝난 것으로 본다');
      //  ④ 다시 열지 않아도 메인 창이 알림 때 지운다(목록에 작성 중으로 남지 않는다). 고친 글(보낸 표시 없음)은 남긴다
      const who = M.ev('awWho()'), km = `tc_attWDraft:${who}:${MON}`;
      M.w.localStorage.setItem(km, raw);
      M.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.strictEqual(M.w.localStorage.getItem(km), null, '닫은 창이 보낸 임시 저장을 메인 창이 지우지 않는다');
      const o = JSON.parse(raw); delete o.sentAt; M.w.localStorage.setItem(km, JSON.stringify(o));
      M.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.ok(M.w.localStorage.getItem(km), '보내지 않은 글을 메인 창이 지웠다');
      assert.deepStrictEqual([A.errors, B.errors, M.errors], [[], [], []]);
    } finally { A.close(); M.close(); if (B) B.close(); }
  }
  const B0 = (X) => X.ev('Date.now()');
  test('(A) 보낸 직후 창을 닫아도: 새 창은 보낸 그대로, 메인 창이 DB 기록 알림 때 임시 저장을 지운다. 고친 글과 기록 못 한 글은 남는다', () => sentThenClosed(app));
  test('(M) 보낸 때를 임시 저장에 적지 않으면, 메인 창이 그것을 보지 않으면 잡는다', async () => {
    const mut = (a, b) => { assert.strictEqual(app.split(a).length, 2, '변이 자리: ' + a); return app.replace(a, () => b); };
    await assert.rejects(() => sentThenClosed(mut('    awDraftMarkSent(AWE.mon);\n', '')), /고친 글로 본다/);
    await assert.rejects(() => sentThenClosed(mut('(dr.sentAt || (sig && awSig(dr) === sig))', '(sig && awSig(dr) === sig)')), /메인 창이 지우지 않는다/);
    await assert.rejects(() => sentThenClosed(mut('if(dr && awSentWait(dr) &&', 'if(dr && dr.sentAt &&')), /끝난 것으로 본다/);
  });

  test('(A) 결함 재현: 기본 목록에 없는 과제를 더해 보낸 주를 다시 열면(목록 행, ‹ ›, 창 다시 열기) 보낸 과제투입시간 그대로다', async () => {
    const A = bootAttend();
    try {
      fakeDbHost(A);
      await openNewA(A);
      assert.deepStrictEqual(hrs(A), ['알파', '베타', '휴가']);
      addHours(A, '감마');
      const gi = A.ev("AWE.hrs.indexOf('감마')");
      input(A, `#awHours [data-wh="${gi}"]`, '3'); blur(A, `#awHours [data-wh="${gi}"]`);
      const sent = sendWeekly(A);
      assert.ok(sent.hours.some((h) => h.name === '감마' && h.hours === 3), '보낸 hours 에 더한 과제가 없다: ' + JSON.stringify(sent.hours));
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      const want = hoursRows(A);
      assert.ok(want.some((r) => r[0] === '감마' && r[1] === '3'));
      //  ⓪ DB 기록 알림 전(호스트가 아직 쓰는 중이거나 재시도 중)에 목록으로 갔다가 그 주를 다시 연다.
      //    예전: [목록]의 임시 저장 쓰기가 '고친 것 없음'으로 보고 보낸 모양의 임시 저장을 지웠고, 기록도 없어 처음 여는 주처럼 일간 가져오기(기본 목록)로 열렸다.
      A.$('#awBack').click(); await tick(40);
      assert.ok(A.ev(`localStorage.getItem('${KEYA}')`), 'DB 기록 알림 전에 [목록]이 보낸 모양의 임시 저장을 지웠다');
      A.ev(`awOpen('${MON}')`); await tick(40);
      assert.deepStrictEqual(hoursRows(A), want, 'DB 기록 알림 전에 다시 연 주가 보낸 과제투입시간이 아니다(기본 목록으로 열렸다)');
      assert.strictEqual(A.ev('awDirty()'), false, '보낸 모양 그대로인데 고친 것으로 본다');
      //  기록이 저장됐다는 알림: 임시 저장을 지우고, 이 화면의 처음 상태와 기록은 보낸 모양이다
      dbStore(A, sent);
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`); await tick(40);
      assert.strictEqual(A.ev(`localStorage.getItem('${KEYA}')`), null, 'DB 기록 알림 뒤 임시 저장이 남았다');
      assert.strictEqual(A.ev('awDirty()'), false);
      assert.ok(A.evJSON('AWE.p.saved.hours').some((h) => h.name === '감마' && h.hours === 3), '알림 뒤 이 화면의 기록이 보낸 모양이 아니다');
      //  ① 목록으로 갔다가 그 주 행을 다시 연다
      A.$('#awBack').click(); await tick(40);
      A.$(`#awList .aw-card[data-awmon="${MON}"]`).click(); await tick(40);
      assert.deepStrictEqual(hoursRows(A), want, '목록에서 다시 연 주가 보낸 과제투입시간이 아니다');
      //  ② 다른 주로 갔다가 돌아온다
      A.$('#awPrev').click(); await tick(40);
      A.$('#awNext').click(); await tick(40);
      assert.strictEqual(A.ev('AWE.mon'), MON);
      assert.deepStrictEqual(hoursRows(A), want, '‹ › 로 돌아온 주가 보낸 과제투입시간이 아니다');
      assert.deepStrictEqual(A.errors, []);
      //  ③ 근태 창을 닫고 다시 연다: 메인 창이 그 주 기록(DB)을 실어 보낸다
      const row = A.evJSON(`__db['${MON}']`);
      const B = boot(app, ATTEND_URL, true);
      try {
        stubHost(B, REP);
        B.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, row)) + ')'); await tick(40);
        assert.deepStrictEqual(hoursRows(B), want, '창을 다시 열어 연 주가 보낸 과제투입시간이 아니다');
        assert.strictEqual(B.ev('awDirty()'), false);
        assert.deepStrictEqual(B.errors, []);
      } finally { B.close(); }
    } finally { A.close(); }
  });

  test('(A) 빈 달과 지난주 기록 없음: 카드는 모두 미작성(0주), 근태 창 목록 머리의 ‹ 오늘 › 와 ←, →, Home 이 달을 옮긴다. 가져오기는 없음(바닥은 일간 결과 한 문장)', async () => {
    const A = boot(app, ATTEND_URL, true);
    try {
      clearDrafts(A);
      stubHost(A, `{ reportDailyList: { ok: true, rows: [] }, reportWeeklyList: { ok: true, rows: [] } }`);
      await openNewA(A);
      assert.strictEqual(A.$('#awMsg').textContent, '이번 주 일간 보고가 없습니다.');
      assert.strictEqual(A.$('#awMsg').className, 'at-msg');
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      assert.ok(shown(A, '#awImNone') && A.$('#awImAll').disabled, '지난주 기록이 없는데 가져오기에 없음과 꺼진 단추가 아니다');
      assert.deepStrictEqual(A.evJSON("__calls.filter(function(c){ return c[0] === 'reportWeeklyList'; }).length"), 1, '자동 가져오기가 읽은 지난주를 가져오기가 다시 읽었다');
      A.$('#awBack').click(); await tick(40);
      //  F23: 빈 목록 한 줄(예전 기대: 작성한 주간보고가 없습니다.) 대신 그 달 카드가 다 미작성이고 가운데는 작성
      const st = () => A.evJSON("[].map.call(document.querySelectorAll('#awCards .aw-card'), function(c){ return c.querySelector('.aw-badge').textContent; })");
      assert.deepStrictEqual(st(), ['미작성', '미작성', '미작성', '미작성', '미작성']);
      assert.strictEqual(A.$('#awCnt').textContent, '0주');
      assert.ok(!A.$('#awList .aw-lempty') && !A.$('#awList .aw-tblwrap'), '빈 목록 줄이나 표 상자가 남았다');
      //  근태 창은 상단바가 없어 목록 머리 줄에 ‹ 오늘 › 제목(예전 기대: ⚲ 보기 단추와 찾기 칸)
      assert.deepStrictEqual(A.evJSON("[].map.call(document.querySelectorAll('#awList .aw-mnav > *'), function(e){ return e.getAttribute('aria-label') || e.textContent; })"), ['이전 달', '오늘', '다음 달', '2026년 10월']);
      const last = () => A.evJSON("__calls.filter(function(c){ return c[0] === 'reportWeeklyList'; })").pop()[1];
      A.$('#awList [data-awm="-1"]').click(); await tick(40);
      assert.deepStrictEqual([A.$('#awMTitle').textContent, last()], ['2026년 9월', { from: '2026-08-24', to: '2026-10-03' }], '‹ 가 지난달을 읽지 않았다');
      const key = (k) => { const c = A.$('#awCards .aw-card'); c.focus(); c.dispatchEvent(new A.w.KeyboardEvent('keydown', { key: k, bubbles: true })); };
      key('ArrowRight'); await tick(40);
      assert.strictEqual(A.$('#awMTitle').textContent, '2026년 10월', '→ 가 다음 달로 옮기지 않았다');
      key('Home'); await tick(40);
      assert.strictEqual(A.$('#awMTitle').textContent, A.ev('atRangeLabel()'));
      assert.strictEqual(A.ev('ATT.anchor'), A.ev('todayYmd()'), 'Home 이 오늘이 든 달로 옮기지 않았다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  // ── (M) 변이 ─────────────────────────────────────────────────────────
  function runOn(src, fn) {
    const X = boot(src, 'https://tcapp.local/', false);
    try { X.ev('state = ' + JSON.stringify(stateFor()) + ';'); return fn(X); } finally { X.close(); }
  }
  test('변이 W1: 빈 내용의 - 를 빼면 조립 검사가 잡는다', () => {
    const bad = mutate(app, "return '[' + b.name + ']\\n' + (body.trim() ? body : '-');", "return '[' + b.name + ']\\n' + body;");
    runOn(bad, (X) => assert.notStrictEqual(X.ev("awBlocksText([{ name: '알파', text: '' }])"), '[알파]\n-'));
  });
  test('변이 W2: 과제투입시간이 목록을 따르지 않으면(시간표 전부) 조립 검사가 잡는다', () => {
    const bad = mutate(app, 'function awHoursFor(hrs, hours){ const o = {}, h = hours || {}; for(const n of (hrs || [])) o[n] = awHoursVal(h[n]); return o; }',
      'function awHoursFor(hrs, hours){ const o = {}, h = hours || {}; for(const n of Object.keys(h)) o[n] = awHoursVal(h[n]); return o; }');
    runOn(bad, (X) => assert.notStrictEqual(X.ev("awHoursText(['알파'], { '알파': 1, '없음': 2 })"), '[알파] : 1\n-----\n합계 : 1'));
  });
  test('변이 W3: 과제 0개 막기를 빼면 막는 규칙 검사가 잡는다', () => {
    const bad = mutate(app, "function awProblems(s){ return { noHours: !(s.hrs || []).length }; }", "function awProblems(s){ return { noHours: false }; }");
    runOn(bad, (X) => assert.notStrictEqual(X.ev('awProblems({ hrs: [] }).noHours'), true));
  });
  test('변이 W5: 공식 과제 uid 를 빼면 hours 구조 검사가 잡는다', () => {
    const bad = mutate(app, "    return { name: n, catUid: k, projectUid: m ? m[1] : '', hours: Math.round(h[n] * 100) / 100 };", "    return { name: n, catUid: k, projectUid: '', hours: Math.round(h[n] * 100) / 100 };");
    runOn(bad, (X) => assert.notStrictEqual(X.ev("awHoursPayload(['알파'], { '알파': 1 }, [{ key: 'db-0f8fad5b-d9cb-469f-a165-70867728950e', name: '알파' }])[0].projectUid"), '0f8fad5b-d9cb-469f-a165-70867728950e'));
  });
  test('변이 W6: [인트라넷에서 확인](주간)의 기록 조건을 빼면 보이기 검사가 잡는다', async () => {
    const bad = mutate(app, "  intraBtnRender($('#awIntra'), !!(HOST && AWE.p && AWE.p.saved), AWE.intra, AWE.sending || AWE.busy);", "  intraBtnRender($('#awIntra'), !!(HOST && AWE.p), AWE.intra, AWE.sending || AWE.busy);");
    const A = boot(bad, ATTEND_URL, true);
    try {
      clearDrafts(A); stubHost(A, REP);
      await openNewA(A);
      assert.strictEqual(A.$('#awIntra').hidden, false, '변이가 기록 없는 주에 단추를 보이지 않았다(검사가 이 변이를 못 잡는다)');
    } finally { A.close(); }
  });
  test('변이 W4: 저장 알림의 모양 비교를 빼면(늘 지움) 보낸 뒤 고친 임시 저장이 사라진다', async () => {
    const bad = mutate(app, '  if(dr && (dr.sentAt || (sig && awSig(dr) === sig))) awDraftDel(mon);', '  if(dr) awDraftDel(mon);');
    const A = boot(bad, ATTEND_URL, true);
    try {
      clearDrafts(A); stubHost(A, REP);
      await openNewA(A);
      sendWeekly(A);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      input(A, '#awMeet', '보낸 뒤 고침'); A.ev('awDraftFlushNow()');
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.strictEqual(A.ev(`localStorage.getItem('${KEYA}')`), null, '변이가 임시 저장을 지우지 않았다(검사가 이 변이를 못 잡는다)');
    } finally { A.close(); }
  });
  //  월별 주간보고(F23) 변이: 같은 검사(막대 척도, 색 겹침 빗금, 처음 쓰는 주의 제목, 맨 위 이동 줄, 걸친 주의 제목)가 잡는다
  test('변이 F23-1: 자 끝을 8의 배수로 올리지 않으면(합계 그대로) 척도 검사(52시간 주는 56)가 잡는다', () => {
    const bad = mutate(app, 'function awBarScale(total){ return total > AW_WEEK_H ? Math.ceil(total / AW_DAY_H) * AW_DAY_H : AW_WEEK_H; }',
      'function awBarScale(total){ return total > AW_WEEK_H ? total : AW_WEEK_H; }');
    runOn(bad, (X) => assert.notDeepStrictEqual(X.evJSON(SCALE_EXPR), SCALE_WANT, '변이가 척도를 바꾸지 않았다(검사가 이 변이를 못 잡는다)'));
  });
  test('변이 F23-5: 색 찾기에서 빗금을 빼면 같은 색 과제의 빗금 검사가 잡는다', () => {
    const bad = mutate(app, "return x ? { color: x.color, tex: tex.has(String(x.key)) } : { color: validColor(''), tex: false };", "return x ? { color: x.color, tex: false } : { color: validColor(''), tex: false };");
    const probe = "(function(){ state.categories = state.categories.concat(" + JSON.stringify(TEX_CATS) + "); var C = awCardColors(); return ['c-b', 'c-e', 'c-f', 'c-g', 'c-h'].map(function(k){ return C('', k).tex; }); })()";
    runOn(app, (X) => assert.deepStrictEqual(X.evJSON(probe), [false, true, false, true, false], '원본이 같은 색(델타)과 거리 5 미만(제타)에만 빗금이 아니다'));
    runOn(bad, (X) => assert.notDeepStrictEqual(X.evJSON(probe), [false, true, false, true, false], '변이가 빗금을 빼지 않았다(검사가 이 변이를 못 잡는다)'));
  });
  test('변이 F23-2: 처음 쓰는 주의 제목을 보고 있는 달 대신 월요일이 든 달로 하면 12월 카드 제목 검사가 잡는다', () => {
    const bad = mutate(app, '(has ? calWeekTitle(w.mon) : calWeekTitle(w.sun, M.y, M.m))', '(has ? calWeekTitle(w.mon) : calWeekTitle(w.mon))');
    runOn(bad, (X) => {
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-12-03'; pcSetTab('attend')");
      assert.notStrictEqual(X.$('#awCards .aw-card[data-awmon="2026-11-30"] .aw-ct').textContent, '12월 첫째주');
    });
  });
  test('변이 F23-3: 주간에서 맨 위 이동 줄을 다시 감추면(at-nodate) 이동 줄 검사가 잡는다', () => {
    const bad = mutate(app, "function atNavDate(){ return ATT.screen === 'month' && ATT.kind !== 'sum'; }", "function atNavDate(){ return ATT.screen === 'month' && ATT.kind !== 'sum' && ATT.kind !== 'week'; }");
    runOn(bad, (X) => {
      X.ev("localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend')");
      assert.ok(X.doc.body.classList.contains('at-nodate'), '변이가 이동 줄을 감추지 않았다(검사가 이 변이를 못 잡는다)');
    });
  });
  test('변이 F23-4: 처음 쓰는 주 표시(fresh)를 빼면 카드가 제목을 싣지 않아 편집 제목 검사가 잡는다', () => {
    const bad = mutate(app, 'awOpen(mon, it.fresh ? it.title : \'\');', 'awOpen(mon, \'\');');
    runOn(bad, (X) => {
      X.ev("localStorage.setItem('tc_attKind', 'week'); ATT.anchor = '2026-12-03'; pcSetTab('attend')");
      X.$('#awCards .aw-card[data-awmon="2026-11-30"]').click();
      assert.notStrictEqual(X.$('#awSubj').value, '12월 첫째주');
    });
  });
}
