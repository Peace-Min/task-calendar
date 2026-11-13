// 공용 표 1단계(docs/DATA-TABLE.md 1절 단계 1, D1 D2 D3): 코드표 폭 재기(dtFitWidth)와 상태 점 색 규칙.
//
// 이 파일이 지키는 것:
//   (a) 정적: 상태, 구분 칸의 고정 px 가 CSS 변수(var(--ca-st-w, 64px) 등, 둘째 값이 옛 폭)로 바뀌었다 ·
//       공식 과제 관리 넓은 표의 상태 칸이 옆 칸으로 넘치지 않는다(min-width:0, overflow:hidden, 글자 .off-stx) ·
//       상태 점 색이 run, end, none, p0, p1, p2 여섯 종류이고 옛 'warn' 갈래가 남지 않았다. 새 색 토큰이 밝게와 어둡게 둘 다 있다.
//       그리는 함수가 innerHTML 뒤에, 창을 여는 함수가 openModal 뒤에 잰다.
//   (b) 순수 함수(Node): offStatusKind 매핑(없음 none, 진행 run, 종료 end, 나머지 코드표 순서 p0 p1 p2, 모르는 번호 p0) ·
//       잴 이름 묶음(코드표 이름 전부 + 데이터에만 있는 이름 + '미정' 또는 '구분 없음' + 머리 글자)과 칸과 같은 마크업.
//   (c) jsdom: dtFitWidth 가 숨은 표에서 0, 보이는 표에서 가장 넓은 폭(올림), 재는 칸을 떼고 다시 쓴다. dtFitVar 의 160px 상한.
//       앱 전체에서 과제 추가 창과 공식 과제 관리의 변수가 찾기로 걸러도 그대로이고, 긴 상태를 코드표에 더하면 넓어진다.
//
// ★ jsdom 에는 레이아웃이 없다. getBoundingClientRect 와 offsetParent 를 대역으로 세워(글자 수 x 10px, 점이 있으면 + 12px)
//   "무엇을 재는가, 어디에 싣는가, 걸러도 그대로인가"만 본다. 실제 픽셀 폭, 말줄임 모양, 글꼴이 칸과 같은지는
//   실제 Chromium(QA 의 실위젯 확인)에서만 볼 수 있다.
import { test, skip, assert, loadAppSource, extractFunction, extractCodeIdsBlock, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();

//  한 줄 const 선언을 원본 그대로(값을 시험에 베끼지 않는다)
function constLine(src, name) {
  const m = new RegExp('^const ' + name + '\\s*=.*$', 'm').exec(src);
  if (!m) throw new Error(`const ${name} 선언을 찾지 못함`);
  return m[0];
}
//  esc 는 두 줄짜리 화살표 함수다(둘째 줄 끝 '));' 까지)
function escDecl(src) {
  const a = src.indexOf('const esc = ');
  const b = a < 0 ? -1 : src.indexOf('));', a);
  if (a < 0 || b < 0) throw new Error('esc 선언을 찾지 못함');
  return src.slice(a, b + 3);
}
//  CSS 한 규칙의 본문(선택자가 정확히 같은 첫 규칙)
function rule(css, sel) {
  const i = css.indexOf(sel + '{');
  assert.ok(i >= 0, `CSS 규칙 ${sel} 이 없다`);
  return css.slice(i + sel.length + 1, css.indexOf('}', i));
}
const cssOf = (src) => src.slice(src.indexOf('<style'), src.indexOf('</style>'));
const order = (body, a, b, what) => {
  const i = body.indexOf(a), j = body.indexOf(b, i);
  assert.ok(i >= 0 && j > i, what + `(${a} 뒤에 ${b} 가 없다)`);
};

/* ── (a) 정적 ──────────────────────────────────────────────────────────── */
test('data-table: 상태, 구분 칸 폭이 CSS 변수이고 둘째 값이 옛 폭이다(D1, 못 재면 지금 모양)', () => {
  const css = cssOf(app);
  assert.ok(/\.ca-grid\{display:grid;grid-template-columns:minmax\(0,1\.7fr\) minmax\(0,1\.1fr\) minmax\(0,1fr\) var\(--ca-st-w, 64px\) 168px 74px;/.test(css), '과제 추가 표의 상태 칸이 var(--ca-st-w, 64px) 가 아니다');
  assert.ok(/\.ca-grid\.ca-w\{grid-template-columns:28px minmax\(0,1\.8fr\) minmax\(0,1fr\) var\(--ca-st-w, 64px\) minmax\(0,1\.2fr\) 84px 96px\}/.test(css), '보기 모드 표의 상태 칸이 var(--ca-st-w, 64px) 가 아니다');
  const off = css.match(/var\(--off-sec-w, 72px\) var\(--off-st-w, 96px\) 148px/g) || [];
  assert.strictEqual(off.length, 2, '공식 과제 관리 넓은 표(기본과 .ord)의 구분, 상태 칸이 var(--off-sec-w, 72px) var(--off-st-w, 96px) 가 아니다');
  assert.ok(!/ 72px 96px 148px/.test(css), '공식 과제 관리 표에 옛 고정 72px 96px 가 남았다');
  assert.ok(/max-width:var\(--rlp-sec-w, 10em\)/.test(rule(css, '.rlp-sec')), '연결 과제 고르기 구분 표의 최대 폭이 var(--rlp-sec-w, 10em) 가 아니다');
  //  좁은 폭(680 미만) 점만 남기는 규칙은 그대로
  assert.ok(/@container \(max-width:679px\)\{\s*\.ca-grid\{grid-template-columns:minmax\(0,1\.7fr\) minmax\(0,1fr\) 30px 74px\}/.test(css) && /\.ca-c-st \.ca-stx\{display:none\}/.test(css), '좁은 폭 점만 규칙이 바뀌었다');
});

test('data-table: 공식 과제 관리 넓은 표의 상태 칸이 옆 칸으로 넘치지 않는다(말줄임과 title)', () => {
  const css = cssOf(app);
  assert.ok(css.includes('#officialModal #offList .off-st{grid-column:5;grid-row:1;min-width:0;overflow:hidden;text-overflow:ellipsis}'), '넓은 표 .off-st 에 min-width:0, overflow:hidden, text-overflow:ellipsis 가 없다(긴 상태가 계약기간 칸을 침범한다)');
  assert.ok(/\.off-stx\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/.test(css) && /\.ca-stx\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/.test(css), '상태 글자(.off-stx, .ca-stx)가 말줄임되지 않는다');
  const row = extractFunction(app, 'offRowHtml');
  assert.ok(row.includes('<span class="off-st ${k}" role="cell" title="${esc(st || \'미정\')}"><i class="off-dot ${k}" aria-hidden="true"></i><span class="off-stx">${esc(st || \'-\')}</span></span>'), '공식 과제 관리 줄의 상태 글자가 .off-stx 로 감싸이지 않았거나 title 이 없다');
});

test('data-table: 상태 점 색이 여섯 종류이고 옛 warn 갈래가 없다(D3)', () => {
  const css = cssOf(app);
  assert.ok(!/\.(off-st|off-dot|rlp-st)\.warn\b/.test(css), '상태 점에 옛 .warn 규칙이 남았다');
  assert.ok(!/return 'warn'/.test(extractFunction(app, 'offStatusKind')), "offStatusKind 가 아직 'warn' 을 돌려준다");
  for (const k of ['run', 'end', 'none', 'p0', 'p1', 'p2'])
    assert.ok(new RegExp('\\.off-dot\\.' + k + '\\b[^{]*\\{').test(css), `.off-dot.${k} 색 규칙이 없다`);
  for (const [sel, k] of [['.off-st', 'p0'], ['.off-st', 'p1'], ['.off-st', 'p2'], ['.rlp-st', 'p0'], ['.rlp-st', 'p1'], ['.rlp-st', 'p2'], ['#officialModal .off-st', 'p0'], ['#officialModal .off-st', 'p1'], ['#officialModal .off-st', 'p2']])
    assert.ok(css.includes(`${sel}.${k}{color:`), `${sel}.${k} 글자 색 규칙이 없다(점과 글자 색이 다르다)`);
  //  글자 색과 점 색이 같은 토큰
  assert.ok(css.includes('.off-st.p0{color:var(--warn-text)}') && css.includes('.off-dot.p0{background:var(--warn-text)}'), 'p0 이 지금 주황(--warn-text)이 아니다');
  assert.ok(css.includes('.off-st.p1{color:var(--st-blue)}') && css.includes('.off-dot.p1{background:var(--st-blue)}'), 'p1 이 파랑 토큰이 아니다');
  assert.ok(css.includes('.off-st.p2{color:var(--st-violet)}') && css.includes('.off-dot.p2{background:var(--st-violet)}'), 'p2 가 보라 토큰이 아니다');
  assert.ok(/\.off-dot\.none\{background:none;border:1\.5px solid currentColor\}/.test(css), '상태 없음이 속이 빈 점이 아니다');
  assert.ok(/\.off-dot\.end\{background:var\(--faint\)\}/.test(css), '종료 점이 연회색(--faint)이 아니다');
  //  토큰: 밝게(:root)와 어둡게(html.dark) 둘 다
  const root = app.slice(app.indexOf(':root{'), app.indexOf('}', app.indexOf(':root{')));
  const dark = app.slice(app.indexOf('html.dark{'), app.indexOf('}', app.indexOf('html.dark{')));
  for (const t of ['--st-blue:', '--st-violet:']) {
    assert.ok(root.includes(t), `밝은 테마에 ${t} 토큰이 없다`);
    assert.ok(dark.includes(t), `어두운 테마에 ${t} 토큰이 없다`);
  }
});

test('data-table: 그린 뒤와 창을 연 뒤에 잰다(숨은 창에서 재면 0)', () => {
  order(extractFunction(app, 'renderCaList'), 'box.innerHTML = html;', 'caFitCols();', '과제 추가 표가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'renderCaWatchList'), 'box.innerHTML = html;', 'caFitCols();', '보기 모드 표가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'renderOfficialList'), 'box.innerHTML = html;', 'offFitCols();', '공식 과제 관리 표가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'renderRlpList'), 'box.innerHTML = html;', 'rlpFitCols();', '연결 과제 고르기가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'openCatAdd'), "openModal('#catAddModal');", 'caFitCols();', '과제 추가 창을 연 뒤 재지 않는다');
  order(extractFunction(app, 'openOfficialModal'), "openModal('#officialModal');", 'offFitCols();', '공식 과제 관리를 연 뒤 재지 않는다');
  order(extractFunction(app, 'openRelinkPick'), "openModal('#relinkPickModal');", 'rlpFitCols();', '연결 과제 고르기를 연 뒤 재지 않는다');
  //  잴 이름은 코드표에서 뽑는다(보이는 줄, 거르기를 보지 않는다)
  for (const fn of ['offStatusFitNames', 'offSectionFitNames', 'caStatusFitHtml', 'offStatusFitHtml', 'offSectionFitHtml', 'rlpSectionFitHtml'])
    assert.ok(!/catalogFilters|offMatches|offFilters|rlpFilters|querySelector/.test(extractFunction(app, fn)), `${fn} 가 거르기나 화면 줄을 본다(걸러지면 폭이 출렁인다)`);
});

/* ── (b) 순수 함수 ──────────────────────────────────────────────────────── */
function pureCtx(src = app) {
  const body = [extractCodeIdsBlock(src), escDecl(src), constLine(src, 'offTrim'), constLine(src, 'OFF_NO_STATUS'), constLine(src, 'offStKeyOf'),
    'let offStatuses = [], offSections = [], dbCatalog = [];',
    ...['offStatusKind', 'offStOptions', 'offStatusFitNames', 'offSectionFitNames', 'caStatusFitHtml', 'offSectionFitHtml', 'offStatusFitHtml', 'rlpSectionFitHtml'].map((f) => extractFunction(src, f)),
    'return { offStatusKind, offStatusFitNames, offSectionFitNames, caStatusFitHtml, offSectionFitHtml, offStatusFitHtml, rlpSectionFitHtml,',
    '  set(st, sec, cat){ offStatuses = st; offSections = sec; dbCatalog = cat; } };'].join('\n');
  return new Function(body)();
}
//  가짜 코드표(번호 1 진행, 2 종료는 CODE_ID 고정). 순서가 진행, 종료 사이에 끼어 있어도 나머지만 센다
const ST = [{ id: 5, name: '1차 납품완료' }, { id: 1, name: '진행중' }, { id: 6, name: '검수중' }, { id: 2, name: '종료' }, { id: 7, name: '보류' }, { id: 8, name: '재검토' }];
const SEC = [{ id: 1, name: '일반계약' }, { id: 2, name: '선진행' }];

test('data-table: offStatusKind 가 없음 none, 진행 run, 종료 end, 나머지 코드표 순서 p0 p1 p2, 모르는 번호 p0', () => {
  const X = pureCtx();
  X.set(ST, SEC, []);
  const got = [null, '', 'x', 1, 2, 5, 6, 7, 8, 99, '6'].map((v) => X.offStatusKind(v));
  assert.deepStrictEqual(got, ['none', 'none', 'none', 'run', 'end', 'p0', 'p1', 'p2', 'p0', 'p0', 'p1'], '상태 종류가 규칙과 다르다: ' + JSON.stringify(got));
  //  코드표 순서를 바꾸면 색도 따라간다(번호가 아니라 순서 자리)
  X.set([{ id: 7, name: '보류' }, { id: 5, name: '1차 납품완료' }], SEC, []);
  assert.deepStrictEqual([7, 5].map((v) => X.offStatusKind(v)), ['p0', 'p1'], '코드표 순서대로 색을 돌리지 않는다');
  //  코드표가 비어도(오프라인) 진행, 종료는 그대로
  X.set([], [], []);
  assert.deepStrictEqual([1, 2, 5].map((v) => X.offStatusKind(v)), ['run', 'end', 'p0']);
});

test('data-table: 잴 이름은 코드표 전부 + 데이터에만 있는 이름 + 미정(또는 구분 없음) + 머리 글자', () => {
  const X = pureCtx();
  //  데이터에만 있는 상태(번호 9 '데이터만 상태'), 상태 없는 과제, 데이터에만 있는 구분
  const CAT = [{ statusId: 1, status: '진행중', section: '일반계약' }, { statusId: 9, status: '데이터만 상태', section: '사업부관리 특수' }, { statusId: null, status: '', section: '' }];
  X.set(ST, SEC, CAT);
  const st = X.offStatusFitNames();
  assert.deepStrictEqual(st.map((o) => o.t), ['1차 납품완료', '진행중', '검수중', '종료', '보류', '재검토', '데이터만 상태', '미정'], '상태 이름 묶음이 다르다');
  assert.deepStrictEqual(st.map((o) => o.k), ['p0', 'run', 'p1', 'end', 'p2', 'p0', 'p0', 'none'], '잴 때의 점 종류가 칸과 다르다');
  assert.ok(!st.some((o) => o.t === '상태 미지정'), "체크박스 글자 '상태 미지정'은 칸에 나오지 않는다");
  assert.deepStrictEqual(X.offSectionFitNames(), ['일반계약', '선진행', '사업부관리 특수', '구분 없음'], '구분 이름 묶음이 다르다');

  const ca = X.caStatusFitHtml();
  assert.strictEqual(ca.length, st.length + 1, '과제 추가 상태 묶음에 머리 글자가 없다');
  assert.ok(ca.includes('<span class="ca-c"><span class="off-st p1"><i class="off-dot p1"></i><span class="ca-stx">검수중</span></span></span>'), '과제 추가 상태 칸 마크업(점 + 글자)이 칸과 다르다');
  assert.ok(ca.some((h) => h.includes('ca-stx">미정<')) && /상태<\/span>$/.test(ca[ca.length - 1]), "'미정'이나 머리 '상태'가 없다");
  assert.ok(!ca.some((h) => h.includes('ca-c-st')), '.ca-c-st 를 붙이면 좁은 폭에서 글자가 숨어 점 폭만 잰다');
  const os = X.offStatusFitHtml();
  assert.ok(os.includes('<span class="off-meta"><span class="off-st none"><i class="off-dot none"></i><span class="off-stx">미정</span></span></span>') && os[os.length - 1] === '<span class="off-h">상태</span>', '공식 과제 관리 상태 묶음이 다르다');
  const sec = X.offSectionFitHtml();
  assert.ok(sec.includes('<span class="off-meta"><span class="off-sec">구분 없음</span></span>') && sec[sec.length - 1] === '<span class="off-h">구분</span>', '공식 과제 관리 구분 묶음이 다르다');
  assert.deepStrictEqual(X.rlpSectionFitHtml().slice(-2), ['<span class="rlp-sec">사업부관리 특수</span>', '<span class="rlp-sec rlp-mut">구분 없음</span>'], '연결 과제 고르기 구분 묶음이 다르다');
  //  이름은 이스케이프된다
  X.set([{ id: 5, name: '<b>&' }], [], []);
  assert.ok(X.caStatusFitHtml()[0].includes('&lt;b&gt;&amp;'), '잴 이름을 이스케이프하지 않는다');
});

/* ── (c) jsdom ─────────────────────────────────────────────────────────── */
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

if (!JSDOM) {
  skip('data-table: jsdom 미설치. 폭 재기 런타임 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  //  레이아웃 대역: 숨은 조상(.hidden, [hidden])이 없으면 offsetParent 가 부모, 재는 칸은 글자 수 x 10 + 점 12
  const stubLayout = (win) => {
    Object.defineProperty(win.HTMLElement.prototype, 'offsetParent', { configurable: true,
      get() { return this.isConnected && !this.closest('.hidden,[hidden]') ? this.parentElement : null; } });
    const orig = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function () {
      if (!this.classList.contains('dt-meas-i')) return orig.call(this);
      const w = this.textContent.length * 10 + (this.querySelector('.off-dot') ? 12 : 0) + 0.4;   // 0.4: 올림 확인
      return { width: w, height: 16, left: 0, top: 0, right: w, bottom: 16, x: 0, y: 0 };
    };
  };

  test('data-table: dtFitWidth 는 숨은 표에서 0, 보이는 표에서 가장 넓은 폭(올림), 재는 칸은 하나를 다시 쓰고 뗀다', () => {
    const dom = new JSDOM('<!doctype html><div id="a"><span class="row">줄</span></div><div id="h" class="hidden"><div id="b"></div></div>', { runScripts: 'outside-only' });
    const w = dom.window;
    stubLayout(w);
    w.eval([constLine(app, '__dtMeas'), constLine(app, 'DT_FIT_MAX'), extractFunction(app, 'dtFitWidth'), extractFunction(app, 'dtFitVar'),
      'window.__t = { dtFitWidth, dtFitVar };'].join('\n'));
    const T = w.__t, a = w.document.getElementById('a'), b = w.document.getElementById('b');
    assert.strictEqual(T.dtFitWidth(b, ['<span>긴 글자 열 자</span>']), 0, '숨은 표에서 0 이 아니다(부르는 쪽이 건너뛸 수 없다)');
    assert.strictEqual(T.dtFitWidth(a, []), 0, '잴 것이 없는데 0 이 아니다');
    let made = 0;
    const ce = w.document.createElement.bind(w.document);
    w.document.createElement = (t) => { if (t === 'div') made++; return ce(t); };
    const px = T.dtFitWidth(a, ['<span>짧음</span>', '<span class="off-st"><i class="off-dot"></i>1차 납품완료</span>', '<span>미정</span>']);
    assert.strictEqual(px, Math.ceil(7 * 10 + 12 + 0.4), '가장 넓은 조각의 폭(올림)이 아니다: ' + px);
    assert.strictEqual(a.querySelector('.dt-meas'), null, '재는 칸이 표 안에 남았다(:last-child, 줄 질의를 흐린다)');
    assert.strictEqual(a.children.length, 1, '표의 자식이 바뀌었다');
    T.dtFitWidth(a, ['<span>또</span>']);
    assert.strictEqual(made, 1, '재는 칸을 표마다 하나 다시 쓰지 않는다(만든 수 ' + made + ')');
    //  dtFitVar: 160px 상한, 0 이면 그대로
    T.dtFitVar(a, '--x-w', ['<span>' + '가'.repeat(40) + '</span>']);
    assert.strictEqual(a.style.getPropertyValue('--x-w'), '160px', '최대 160px(D2)로 막지 않는다');
    T.dtFitVar(a, '--x-w', ['<span>가나</span>']);
    assert.strictEqual(a.style.getPropertyValue('--x-w'), '21px');
    b.style.setProperty('--x-w', '33px');
    T.dtFitVar(b, '--x-w', ['<span>가나다라</span>']);
    assert.strictEqual(b.style.getPropertyValue('--x-w'), '33px', '숨은 표에서 잰 0 이 지난 값을 덮었다');
  });

  //  앱 전체: 과제 추가 창, 공식 과제 관리
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  const META = { schemaVersion: '12', expectedSchema: '12', schemaMismatch: false, rev: 1, canWrite: true, userId: 7 };
  const ROW = (uid, name, secId, sec, stId, st) => ({ uid, common_name: name, project_name: '사업 ' + uid, contract_name: '계약 ' + uid,
    customer: '(예시) 발주처 ' + uid, customerId: Number(uid), section: sec, sectionId: secId, status: st, statusId: stId,
    start_date: '2026-01-01', end_date: '2026-12-31', dev_start_date: '', dev_end_date: '' });
  const CATALOG = [ROW('1', '(예시) 관제 고도화', 1, '일반계약', 1, '진행중'), ROW('2', '(예시) 해양 관측', 1, '일반계약', 3, '1차 납품완료'),
    ROW('3', '(예시) 장비 시험', 2, '선진행', 2, '종료'), ROW('4', '(예시) 신규 과제', 2, '선진행', null, ''), ROW('5', '(예시) 검수 과제', 1, '일반계약', 4, '검수중')];
  const CODES_ST = [{ id: 1, name: '진행중' }, { id: 3, name: '1차 납품완료' }, { id: 2, name: '종료' }, { id: 4, name: '검수중' }];
  const CODES_SEC = [{ id: 1, name: '일반계약' }, { id: 2, name: '선진행' }];
  const DATA = { categories: [{ id: 'c-p', name: '프로젝트', color: '#3e5be0', desc: '', createdAt: '2026-09-01T00:00:00Z' }], entries: [], todos: [], rooms: [] };

  async function withApp(fn) {
    const dom = new JSDOM(app, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/',
      virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage() {}, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = () => 0;
        win.clearTimeout = () => {};
        win.matchMedia = (q) => ({ matches: /prefers-reduced-motion/.test(String(q)), media: String(q),
          addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
        stubLayout(win);
      },
    });
    const w = dom.window;
    w.eval("hostRequest = function(){ return Promise.resolve({ ok: false, error: 'no handler' }); };");
    const W = { w, d: w.document, ev: (c) => w.eval(c), codes: (st) => w.eval('__applyCodes(' + JSON.stringify(JSON.stringify(CODES_SEC)) + ',' + JSON.stringify(JSON.stringify(st)) + ', "")') };
    try {
      W.ev('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
      await settle();
      W.codes(CODES_ST);
      W.ev('__applyProjects(' + JSON.stringify(JSON.stringify(CATALOG)) + ')');
      await settle();
      return await fn(W);
    } finally { await settle(); try { w.close(); } catch (_) {} }
  }
  const width = (el, p) => el.style.getPropertyValue(p);

  test('data-table: 과제 추가 창 상태 칸 폭이 코드표로 정해지고 찾기로 걸러도 그대로, 긴 상태를 더하면 넓어진다', async () => {
    await withApp(async (W) => {
      W.ev("openCatAdd('off')");
      await settle();
      const box = W.d.getElementById('caList');
      //  가장 긴 이름 '1차 납품완료'(7자) + 점 = 82.4 → 83px
      assert.strictEqual(width(box, '--ca-st-w'), '83px', '열자마자 코드표 상태 이름 전부를 재지 않았다: ' + width(box, '--ca-st-w'));
      //  상태 점 종류가 칸에 그대로
      const k = (id) => { const r = W.d.querySelector('#caList .ca-r[data-caid="' + id + '"] .off-st'); return r ? r.className : null; };
      assert.deepStrictEqual(['db-1', 'db-2', 'db-3', 'db-4', 'db-5'].map(k), ['off-st run', 'off-st p0', 'off-st end', 'off-st none', 'off-st p1'], '줄의 상태 점 종류가 규칙과 다르다');
      //  찾기로 '1차 납품완료' 줄을 빼도 폭은 그대로(보이는 줄이 아니라 코드표를 잰다)
      const s = W.d.getElementById('caSearch');
      s.value = '관제'; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(W.d.querySelectorAll('#caList .ca-r').length, 1, '찾기가 걸러지지 않았다(시험 전제)');
      assert.strictEqual(width(box, '--ca-st-w'), '83px', '찾기로 거르자 상태 칸 폭이 바뀌었다(출렁임)');
      //  긴 상태를 코드표에 더하면 다음 그리기에서 넓어진다(상한 160)
      W.codes(CODES_ST.concat([{ id: 9, name: '2차 검수 대기 중' }]));
      s.value = ''; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(width(box, '--ca-st-w'), Math.ceil(10 * 10 + 12.4) + 'px', '긴 상태를 더했는데 폭이 넓어지지 않았다');
      W.codes(CODES_ST.concat([{ id: 9, name: '아주 긴 상태 이름이 코드표에 들어온 경우' }]));
      s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(width(box, '--ca-st-w'), '160px', '160px 상한을 넘었다');
    });
  });

  test('data-table: 공식 과제 관리 구분, 상태 칸 폭이 코드표로 정해지고 걸러도 그대로다', async () => {
    await withApp(async (W) => {
      W.ev('openOfficialModal()');
      await settle();
      const box = W.d.getElementById('offList');
      //  구분: '구분 없음'(5자) 50.4 → 51 / 상태: '1차 납품완료' 83
      assert.deepStrictEqual([width(box, '--off-sec-w'), width(box, '--off-st-w')], ['51px', '83px'], '공식 과제 관리를 열자마자 재지 않았다');
      const st = W.d.querySelector('#offList .off-row[data-id="db-5"] .off-st');
      assert.ok(st && st.className === 'off-st p1' && st.title === '검수중' && st.querySelector('.off-stx').textContent === '검수중', '줄의 상태 칸(종류, title, .off-stx)이 다르다');
      const s = W.d.getElementById('offSearch');
      s.value = '관제'; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(W.d.querySelectorAll('#offList .off-row').length, 1, '찾기가 걸러지지 않았다(시험 전제)');
      assert.deepStrictEqual([width(box, '--off-sec-w'), width(box, '--off-st-w')], ['51px', '83px'], '찾기로 거르자 구분, 상태 칸 폭이 바뀌었다');
      assert.strictEqual(box.querySelector('.dt-meas'), null, '재는 칸이 목록에 남았다');
    });
  });
}
