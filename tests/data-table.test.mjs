// 공용 표 1단계(docs/DATA-TABLE.md 1절 단계 1, D1 D2 D3): 코드표 폭 재기(dtFitWidth)와 상태 점 색 규칙.
//
// 이 파일이 지키는 것:
//   (a) 정적: 공식 과제 관리, 연결 과제 고르기의 구분, 상태 칸 고정 px 가 CSS 변수(둘째 값이 옛 폭)로 바뀌었다.
//       과제 추가 창과 보기 모드는 2단계부터 공용 표(dtCreate)의 내용 폭 열이라 옛 --ca-st-w 가 남지 않는다 ·
//       공식 과제 관리 넓은 표의 상태 칸이 옆 칸으로 넘치지 않는다(min-width:0, overflow:hidden, 글자 .off-stx) ·
//       상태 점 색이 run, end, none, p0, p1, p2 여섯 종류이고 옛 'warn' 갈래가 남지 않았다. 새 색 토큰이 밝게와 어둡게 둘 다 있다.
//       그리는 함수가 innerHTML 뒤에, 창을 여는 함수가 openModal 뒤에 잰다.
//   (b) 순수 함수(Node): offStatusKind 매핑(없음 none, 진행 run, 종료 end, 나머지 코드표 순서 p0 p1 p2, 모르는 번호 p0) ·
//       잴 이름 묶음(코드표 이름 전부 + 데이터에만 있는 이름 + '미정' 또는 '구분 없음' + 머리 글자)과 칸과 같은 마크업.
//   (c) jsdom: dtFitWidth 가 숨은 표에서 0, 보이는 표에서 가장 넓은 폭(올림), 재는 칸을 떼고 다시 쓴다. dtFitVar 의 160px 상한.
//       앱 전체에서 과제 추가 창과 공식 과제 관리의 변수가 찾기로 걸러도 그대로이고, 긴 상태를 코드표에 더하면 넓어진다.
//   (d) 공용 표 2단계 dtCreate(jsdom): 열 템플릿(고정, fr, 흡수, 내용 폭, 상한, 좁은 창 둘), 거르기는 hidden 만, 묶음 머리와 개수, 빈 줄,
//       정렬(세 단계, 안정, sortFirst, 코드표 순서, sortLast, group.flat), update(id), 펼침 줄, 경계 끌기와 최소와 점만, 두 번 클릭, reset, 한 root 의 표 둘.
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
  //  과제 추가 창과 보기 모드(2단계): 상태 칸은 공용 표 열 정의의 내용 폭(w:'fit', 좁으면 점만). 옛 고정 템플릿과 --ca-st-w 는 없다(폭을 정하는 곳이 하나)
  assert.ok(!/--ca-st-w|\.ca-grid\{[^}]*grid-template-columns|\.ca-grid\.ca-w\{grid-template-columns/.test(app), '과제 추가 표에 옛 고정 열 템플릿이나 --ca-st-w 가 남았다');
  assert.ok(/key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide'/.test(extractFunction(app, 'caColsCommon')), '과제 추가, 보기 모드 상태 칸이 내용 폭 열(fit, 좁으면 점만)이 아니다');
  const off = css.match(/var\(--off-sec-w, 72px\) var\(--off-st-w, 96px\) 148px/g) || [];
  assert.strictEqual(off.length, 2, '공식 과제 관리 넓은 표(기본과 .ord)의 구분, 상태 칸이 var(--off-sec-w, 72px) var(--off-st-w, 96px) 가 아니다');
  assert.ok(!/ 72px 96px 148px/.test(css), '공식 과제 관리 표에 옛 고정 72px 96px 가 남았다');
  assert.ok(/max-width:var\(--rlp-sec-w, 10em\)/.test(rule(css, '.rlp-sec')), '연결 과제 고르기 구분 표의 최대 폭이 var(--rlp-sec-w, 10em) 가 아니다');
  //  좁은 폭(680 미만) 점만 남기는 규칙은 공용 표의 것(.dt-nt 칸의 .dt-t 글자를 숨긴다)
  assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-nt \.dt-t\{display:none\}/.test(css), '좁은 폭 점만 규칙이 없다');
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
  //  과제 추가 창, 보기 모드, 공식 과제로 연결은 공용 표가 그린 뒤 잰다(render 안에서 innerHTML 뒤 measure)
  order(extractFunction(app, 'dtCreate'), 'o.root.innerHTML = ', 'measure(); apply(); refilter();', '공용 표가 그린 뒤 재지 않는다');
  assert.ok(extractFunction(app, 'renderCaList').includes('caAddTable().render();') && extractFunction(app, 'renderCaWatchList').includes('caWatchTable().render();'), '과제 추가 창 표가 공용 표로 그려지지 않는다');
  assert.ok(extractFunction(app, 'caFitCols').includes('caTable().remeasure()'), '과제 추가 창을 연 뒤 공용 표를 다시 재지 않는다');
  order(extractFunction(app, 'openRelinkModal'), "openModal('#relinkModal');", 'rlTable().remeasure();', '공식 과제로 연결 창을 연 뒤 재지 않는다');
  order(extractFunction(app, 'renderOfficialList'), 'box.innerHTML = html;', 'offFitCols();', '공식 과제 관리 표가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'renderRlpList'), 'box.innerHTML = html;', 'rlpFitCols();', '연결 과제 고르기가 그린 뒤 재지 않는다');
  order(extractFunction(app, 'openCatAdd'), "openModal('#catAddModal');", 'caFitCols();', '과제 추가 창을 연 뒤 재지 않는다');
  order(extractFunction(app, 'openOfficialModal'), "openModal('#officialModal');", 'offFitCols();', '공식 과제 관리를 연 뒤 재지 않는다');
  order(extractFunction(app, 'openRelinkPick'), "openModal('#relinkPickModal');", 'rlpFitCols();', '연결 과제 고르기를 연 뒤 재지 않는다');
  //  잴 이름은 코드표에서 뽑는다(보이는 줄, 거르기를 보지 않는다)
  for (const fn of ['offStatusFitNames', 'offSectionFitNames', 'offStatusFitHtml', 'offSectionFitHtml', 'rlpSectionFitHtml'])
    assert.ok(!/catalogFilters|offMatches|offFilters|rlpFilters|querySelector/.test(extractFunction(app, fn)), `${fn} 가 거르기나 화면 줄을 본다(걸러지면 폭이 출렁인다)`);
});

/* ── (b) 순수 함수 ──────────────────────────────────────────────────────── */
function pureCtx(src = app) {
  const body = [extractCodeIdsBlock(src), escDecl(src), constLine(src, 'offTrim'), constLine(src, 'OFF_NO_STATUS'), constLine(src, 'offStKeyOf'), constLine(src, 'caStHtml'),
    'let offStatuses = [], offSections = [], dbCatalog = [];',
    ...['offStatusKind', 'offStOptions', 'offStatusFitNames', 'offSectionFitNames', 'offSectionFitHtml', 'offStatusFitHtml', 'rlpSectionFitHtml'].map((f) => extractFunction(src, f)),
    'return { offStatusKind, offStatusFitNames, offSectionFitNames, caStHtml, offSectionFitHtml, offStatusFitHtml, rlpSectionFitHtml,',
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

  //  과제 추가 창 상태 칸(2단계부터 공용 표가 칸과 재기에 같은 caStHtml 을 쓴다). 글자(.dt-t)는 좁을 때 숨는다
  assert.strictEqual(X.caStHtml('p1', '검수중'), '<span class="off-st p1"><i class="off-dot p1" aria-hidden="true"></i><span class="ca-stx dt-t">검수중</span></span>', '과제 추가 상태 칸 마크업(점 + 글자)이 다르다');
  const cc = extractFunction(app, 'caColsCommon');
  assert.ok(/values: \(\) => \{ fitK = new Map\(offStatusFitNames\(\)/.test(cc) && /html: v => caStHtml\(/.test(cc) && /cell: r => caStHtml\(/.test(cc), '상태 칸 폭을 코드표 이름 전부(offStatusFitNames)와 칸과 같은 마크업으로 재지 않는다');
  const os = X.offStatusFitHtml();
  assert.ok(os.includes('<span class="off-meta"><span class="off-st none"><i class="off-dot none"></i><span class="off-stx">미정</span></span></span>') && os[os.length - 1] === '<span class="off-h">상태</span>', '공식 과제 관리 상태 묶음이 다르다');
  const sec = X.offSectionFitHtml();
  assert.ok(sec.includes('<span class="off-meta"><span class="off-sec">구분 없음</span></span>') && sec[sec.length - 1] === '<span class="off-h">구분</span>', '공식 과제 관리 구분 묶음이 다르다');
  assert.deepStrictEqual(X.rlpSectionFitHtml().slice(-2), ['<span class="rlp-sec">사업부관리 특수</span>', '<span class="rlp-sec rlp-mut">구분 없음</span>'], '연결 과제 고르기 구분 묶음이 다르다');
  //  이름은 이스케이프된다
  assert.ok(X.caStHtml('p0', '<b>&').includes('&lt;b&gt;&amp;'), '상태 이름을 이스케이프하지 않는다');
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
    //  창이 열리는 애니메이션(mdIn, scale .97) 중에 재도 배치 폭으로 되돌린다(2026-11-17 QA: 상태 2px, 계약기간 4px 좁게 잡혀 말줄임이 생겼다)
    Object.defineProperty(a, 'offsetWidth', { configurable: true, get: () => 100 });
    const ab = a.getBoundingClientRect.bind(a);
    a.getBoundingClientRect = () => ({ ...ab(), width: 97 });
    const scaled = T.dtFitWidth(a, ['<span class="off-st"><i class="off-dot"></i>1차 납품완료</span>']);   // 재는 칸 대역 82.4
    assert.strictEqual(scaled, Math.ceil(82.4 / 0.97), '애니메이션 배율(.97)을 되돌리지 않았다: ' + scaled);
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
      //  2단계: 공용 표 열 템플릿(--dt-cols)의 상태 칸. 열은 통상명칭, 계약명, 발주처, 상태, 계약기간(견본 23자라 160 상한), 동작 74px
      const box = W.d.getElementById('caList');
      const stW = () => { const l = W.d.querySelector('#caList .dt-list'); const m = /(\d+px|auto) (\d+px|auto) 74px$/.exec(l ? width(l, '--dt-cols') : ''); return m ? m[1] : ''; };
      //  가장 긴 이름 '1차 납품완료'(7자) + 점 = 82.4 → 83px
      assert.strictEqual(stW(), '83px', '열자마자 코드표 상태 이름 전부를 재지 않았다: ' + stW());
      //  상태 점 종류가 칸에 그대로
      const k = (id) => { const r = W.d.querySelector('#caList .ca-r[data-caid="' + id + '"] .off-st'); return r ? r.className : null; };
      assert.deepStrictEqual(['db-1', 'db-2', 'db-3', 'db-4', 'db-5'].map(k), ['off-st run', 'off-st p0', 'off-st end', 'off-st none', 'off-st p1'], '줄의 상태 점 종류가 규칙과 다르다');
      //  찾기로 '1차 납품완료' 줄을 빼도 폭은 그대로(보이는 줄이 아니라 코드표를 잰다)
      const s = W.d.getElementById('caSearch');
      s.value = '관제'; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(W.d.querySelectorAll('#caList .ca-r:not([hidden])').length, 1, '찾기가 걸러지지 않았다(시험 전제)');
      assert.strictEqual(stW(), '83px', '찾기로 거르자 상태 칸 폭이 바뀌었다(출렁임)');
      //  긴 상태를 코드표에 더하면 다음 그리기에서 넓어진다(상한 160)
      W.codes(CODES_ST.concat([{ id: 9, name: '2차 검수 대기 중' }]));
      s.value = ''; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(stW(), Math.ceil(10 * 10 + 12.4) + 'px', '긴 상태를 더했는데 폭이 넓어지지 않았다');
      W.codes(CODES_ST.concat([{ id: 9, name: '아주 긴 상태 이름이 코드표에 들어온 경우' }]));
      s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(stW(), '160px', '160px 상한을 넘었다');
      assert.strictEqual(box.querySelector('.dt-meas'), null, '재는 칸이 표에 남았다');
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

/* ── (d) 공용 표 2단계: dtCreate 단위 시험(jsdom, 앱 원본에서 함수만 꺼내 돌린다) ─────────────────────────
   표 하나(묶음 A, B 와 가짜 과제 여섯 줄)로 열 템플릿, 거르기, 묶음, 빈 줄, 정렬, 줄 하나 다시, reset, 경계 끌기, 펼침 줄을 본다.
   ★ 폭은 1단계와 같은 대역(재는 칸 글자 수 x 10, 점 + 12, 올림)이고 머리 칸 폭은 시험이 정한다. 실제 픽셀과 컨테이너 쿼리는 실제 Chromium 에서만 본다. */
test('data-table: 공용 표 CSS 규칙(hidden 이 이기는 줄, 좁은 창 두 경계, 경계 구분선 토큰 밝게와 어둡게)', () => {
  const css = cssOf(app);
  assert.ok(css.includes('.dt-row[hidden]{display:none!important}'), '줄에 display:grid 를 주는데 hidden 이 이기지 않는다');
  assert.ok(/@container \(max-width:679px\)\{\s*\.dt-row\{grid-template-columns:var\(--dt-cols-n\)\}/.test(css) && /@container \(max-width:359px\)\{\s*\.dt-row\{grid-template-columns:var\(--dt-cols-t\)\}/.test(css), '좁은 창(680, 360) 템플릿 규칙이 없다');
  assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-rz\{pointer-events:none;cursor:auto\}/.test(css), '680px 미만에 경계 잡는 자리를 끄지 않는다(D4)');
  assert.ok(/\.dt-rz::after\{[^}]*background:var\(--rz-line\)/.test(css), '끌 수 있는 경계에 늘 보이는 구분선이 없다(D4)');
  const root = app.slice(app.indexOf(':root{'), app.indexOf('}', app.indexOf(':root{')));
  const dark = app.slice(app.indexOf('html.dark{'), app.indexOf('}', app.indexOf('html.dark{')));
  assert.ok(root.includes('--rz-line:var(--faint)') && dark.includes('--rz-line:#4a5468'), '구분선 토큰이 밝게(--faint) 어둡게(한 단계 낮게) 둘 다 있지 않다');
  assert.ok(css.includes('.dt-end .sort-h{flex-direction:row-reverse}') && /\.sort-h:hover \.sort-ar:empty::before/.test(css), '오른쪽 맞춤 머리, 정렬 힌트 규칙이 없다');
});

test('data-table: sortNext(cur, first) 는 둘째 인자가 없으면 지금 그대로(내림 → 오름 → 기본), asc 면 오름 → 내림 → 기본', () => {
  const sn = new Function(extractFunction(app, 'sortNext') + '\nreturn sortNext;')();
  assert.deepStrictEqual([null, 'desc', 'asc'].map((c) => sn(c)), ['desc', 'asc', null]);
  assert.deepStrictEqual([null, 'asc', 'desc'].map((c) => sn(c, 'asc')), ['asc', 'desc', null]);
  assert.deepStrictEqual([null, 'desc', 'asc'].map((c) => sn(c, 'desc')), ['desc', 'asc', null]);
});

if (JSDOM) {
  const stubLayout2 = (win) => {
    Object.defineProperty(win.HTMLElement.prototype, 'offsetParent', { configurable: true,
      get() { return this.isConnected && !this.closest('.hidden,[hidden]') ? this.parentElement : null; } });
    const orig = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function () {
      let w = null;
      if (this.classList.contains('dt-meas-i')) w = this.textContent.length * 10 + (this.querySelector('.off-dot') ? 12 : 0) + 0.4;
      else if (this.__w != null) w = this.__w;
      if (w == null) return orig.call(this);
      return { width: w, height: 16, left: 0, top: 0, right: w, bottom: 16, x: 0, y: 0 };
    };
  };
  function dtEnv() {
    const dom = new JSDOM('<!doctype html><html><head></head><body><div id="wrap"><input id="q"><div id="r"></div></div></body></html>', { runScripts: 'outside-only' });
    const w = dom.window;
    stubLayout2(w);
    w.eval([escDecl(app), constLine(app, '__dtMeas'), constLine(app, 'DT_FIT_MAX'), constLine(app, 'DT_GROW_MIN'), constLine(app, 'DT_KO'), constLine(app, '__dtDot'),
      ...['dtFitWidth', 'dtDotRule', 'dtDetach', 'dtCreate', 'sortNext', 'sortAria', 'sortHeadHtml'].map((f) => extractFunction(app, f)),
      'window.dtCreate = dtCreate;'].join('\n'));
    return { w, d: w.document, root: w.document.getElementById('r'), q: w.document.getElementById('q') };
  }
  //  상태 코드표 순서: 진행 0, 1차 납품완료 1, 종료 2
  const STN = ['진행', '1차 납품완료', '종료'];
  const ROWS = () => [
    { id: 'a', nm: '나무', sec: 'A', st: 0, pe: '2026-03-01' },
    { id: 'b', nm: '가지', sec: 'A', st: 1, pe: '' },
    { id: 'c', nm: '다리', sec: 'B', st: 2, pe: '2025-01-01' },
    { id: 'd', nm: '가지', sec: 'B', st: 1, pe: '2027-01-01' },
    { id: 'e', nm: '라면', sec: 'B', st: 0, pe: '2026-01-01' },
    { id: 'f', nm: '가지', sec: 'B', st: 2, pe: '2026-06-01' },
  ];
  const stH = (v) => `<span class="off-st"><i class="off-dot"></i><span class="dt-t">${v}</span></span>`;
  function mk(E, extra = {}) {
    const data = ROWS(), log = { open: [], after: 0 }, open = new Set(extra.open || []);
    const off = new Set();
    const t = E.w.dtCreate(Object.assign({
      root: E.root, label: '시험 표', rows: () => data, id: (r) => r.id, find: E.q, match: (r) => !off.has(r.st),
      group: { of: (r) => r.sec, head: (k, n, all) => `<span role="cell">${k}</span><span class="n">${n}/${all}</span>`, cls: 'gx', attrs: (k) => `data-sec="${k}"` },
      rowClass: (r) => 'rx' + (r.st === 2 ? ' end' : ''), rowAttrs: (r) => `data-rid="${r.id}" aria-expanded="${open.has(r.id)}"`,
      detail: (r) => (r.id === 'a' || r.id === 'c' ? `<dl>펼침 ${r.id}</dl>` : null), detailCls: 'xx',
      open: (id) => log.open.push(id), empty: () => '찾는 줄 없음', onCount: (n, all) => { log.count = n + '/' + all; },
      afterRender: () => { log.after++; },
      cols: [
        { key: 'nm', label: '이름', w: { fr: 1.7 }, grow: true, text: (r) => r.nm, find: true, sort: 'text' },
        { key: 'cu', label: '발주처', w: { fr: 1 }, narrow: 'hide', text: (r) => '발주처 ' + r.id, sort: 'text' },
        { key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide', text: (r) => STN[r.st], cell: (r) => stH(STN[r.st]),
          fit: { values: () => STN.slice(), html: stH }, sort: { key: (r) => r.st } },
        { key: 'pe', label: '기간', w: 'fit', narrow: 'hide', text: (r) => r.pe, fit: { sample: '0000-00-00' }, sort: { key: (r) => r.pe }, sortFirst: 'desc', sortLast: (r) => !r.pe },
        { key: 'act', label: '', w: '60px', end: true, sep: true, cls: 'actx', cell: (r) => `<button type="button" class="b">${r.id}</button>` },
      ],
    }, extra.o || {}));
    return { t, data, log, off, open };
  }
  const ids = (E) => [...E.root.querySelectorAll('.dt-r:not([hidden])')].map((x) => x.dataset.id);
  const heads = (E) => [...E.root.querySelectorAll('.dt-g:not([hidden])')].map((x) => x.dataset.g + ' ' + x.textContent);
  const vars = (E) => { const l = E.root.querySelector('.dt-list'); return ['--dt-cols', '--dt-cols-n', '--dt-cols-t'].map((p) => l.style.getPropertyValue(p)); };
  const sortBtn = (E, k) => E.root.querySelector(`.dt-h .sort-h[data-sort="${k}"]`);
  const ev = (E, el, type, o = {}) => el.dispatchEvent(new E.w.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, button: 0 }, o)));

  test('data-table: dtCreate 열 템플릿(고정, fr, 흡수, 내용 폭과 상한), 좁은 창과 아주 좁은 창은 손 폭 없이 숨는 열을 뺀다', () => {
    const E = dtEnv(); const { t } = mk(E);
    t.render();
    //  상태: '1차 납품완료' 7자 + 점 = 82.4 → 83. 좁을 때 글자 없이 점(12.4)과 머리 '상태▲'(30.4) 중 큰 31. 기간: 견본과 줄 10자 100.4 → 101
    //  흡수 열 최소 120px 은 넓은 템플릿만. 좁은 템플릿은 0(2026-11-17 QA: 320px 관심 과제 추가 창이 옆으로 26px 밀림)
    assert.deepStrictEqual(vars(E), ['minmax(120px, 1.7fr) minmax(0px, 1fr) 83px 101px 60px', 'minmax(0px, 1.7fr) 31px 60px', 'minmax(0px, 1.7fr) 60px'], '열 템플릿이 다르다: ' + JSON.stringify(vars(E)));
    //  줄과 칸 클래스(기존 클래스 함께, 숨는 열 표시)
    const a = E.root.querySelector('.dt-r[data-id="a"]');
    assert.ok(a.classList.contains('rx') && a.dataset.rid === 'a' && a.tabIndex === 0 && a.getAttribute('role') === 'row', '줄 클래스, 속성, tabindex 가 다르다');
    assert.deepStrictEqual([...a.children].map((c) => c.className), ['dt-c', 'dt-c dt-nh', 'dt-c dt-nt dt-nt-st dt-th', 'dt-c dt-nh', 'dt-c dt-end dt-sep actx']);
    assert.ok(E.d.getElementById('dtDyn').textContent.includes('.dt-dot-st .dt-nt-st .dt-t{display:none}'), '점만 규칙이 들어가지 않았다');
    //  긴 이름은 상한 160px(D2)
    const E2 = dtEnv(); const m2 = mk(E2, { o: { cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm }, { key: 'st', label: '상태', w: 'fit', text: () => '가'.repeat(30) }] } });
    m2.t.render();
    assert.strictEqual(vars(E2)[0], 'minmax(120px, 1fr) 160px', '내용 폭이 160px 상한을 넘었다');
    //  숨은 표에서는 재지 못해 auto(칸 내용대로), 보인 뒤 remeasure 로 잰다
    const E3 = dtEnv(); E3.d.getElementById('wrap').hidden = true; const m3 = mk(E3); m3.t.render();
    assert.strictEqual(vars(E3)[0], 'minmax(120px, 1.7fr) minmax(0px, 1fr) auto auto 60px', '숨은 표에서 잰 0 을 px 로 박았다');
    E3.d.getElementById('wrap').hidden = false; m3.t.remeasure();
    assert.strictEqual(vars(E3)[0], 'minmax(120px, 1.7fr) minmax(0px, 1fr) 83px 101px 60px', '보인 뒤 remeasure 가 다시 재지 않았다');
  });

  test('data-table: dtCreate 거르기는 hidden 만 바꾼다(같은 줄 노드), 묶음 머리 숨김과 개수, 빈 줄, 개수, 접기, 뒤처리', () => {
    const E = dtEnv(); const { t, log, off } = mk(E);
    t.render();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f']);
    assert.deepStrictEqual(heads(E), ['A ▾A2/2', 'B ▾B4/4']);
    assert.strictEqual(log.count, '6/6');
    const a0 = E.root.querySelector('.dt-r[data-id="a"]'), after0 = log.after;
    E.q.value = '가지'; t.refilter();
    assert.deepStrictEqual(ids(E), ['b', 'd', 'f'], '찾기가 다르다');
    assert.strictEqual(E.root.querySelector('.dt-r[data-id="a"]'), a0, '거르면서 줄을 다시 그렸다');
    assert.ok(a0.hidden && a0.isConnected, '걸러진 줄이 숨지 않았거나 지워졌다');
    assert.deepStrictEqual(heads(E), ['A ▾A1/2', 'B ▾B2/4'], '묶음 머리 개수(보임/전체)가 다르다');
    assert.strictEqual(log.count, '3/6'); assert.ok(log.after > after0, '거른 뒤 뒤처리(afterRender)를 부르지 않았다');
    off.add(1); t.refilter();
    assert.deepStrictEqual(ids(E), ['f']); assert.deepStrictEqual(heads(E), ['B ▾B1/4'], '보이는 줄이 없는 묶음 머리가 숨지 않았다');
    E.q.value = '없음'; t.refilter();
    const em = E.root.querySelector('.dt-empty');
    assert.ok(!em.hidden && em.textContent === '찾는 줄 없음' && !heads(E).length, '빈 줄이 다르다');
    assert.ok(E.root.querySelector('.dt-h'), '0건에 머리줄이 사라졌다(열 폭이 출렁인다)');
    E.q.value = ''; off.clear(); t.refilter();
    assert.ok(em.hidden, '줄이 돌아왔는데 빈 줄이 남았다');
    //  묶음 머리 누름과 Space 로 접기(줄은 숨기만, 머리는 남는다)
    const gA = () => E.root.querySelector('.dt-g[data-g="A"]');
    assert.ok(gA().classList.contains('gx') && gA().dataset.sec === 'A' && gA().getAttribute('aria-expanded') === 'true');
    gA().click();
    assert.deepStrictEqual(ids(E), ['c', 'd', 'e', 'f']); assert.strictEqual(gA().getAttribute('aria-expanded'), 'false'); assert.ok(!gA().hidden);
    gA().dispatchEvent(new E.w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], 'Space 로 묶음이 펴지지 않았다');
    //  줄 누름, Enter, Space 는 open(줄 안 단추는 아님)
    E.root.querySelector('.dt-r[data-id="c"]').click();
    E.root.querySelector('.dt-r[data-id="c"] .b').click();
    E.root.querySelector('.dt-r[data-id="d"]').dispatchEvent(new E.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    E.root.querySelector('.dt-r[data-id="e"]').dispatchEvent(new E.w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    assert.deepStrictEqual(log.open, ['c', 'd', 'e'], '줄 누름, Enter, Space 가 open 을 부르지 않았거나 단추 누름도 불렀다');
  });

  test('data-table: dtCreate 정렬(세 단계, 안정, 묶음 안, sortFirst, 코드표 순서, sortLast, group.flat), aria-sort 와 포커스', () => {
    const E = dtEnv(); const { t } = mk(E);
    t.render();
    sortBtn(E, 'nm').click();
    assert.deepStrictEqual(ids(E), ['b', 'a', 'd', 'f', 'c', 'e'], '글자 오름(묶음 안, 같은 값은 원래 순서)이 아니다');
    assert.strictEqual(sortBtn(E, 'nm').closest('[role="columnheader"]').getAttribute('aria-sort'), 'ascending');
    assert.strictEqual(E.d.activeElement, sortBtn(E, 'nm'), '정렬 뒤 포커스가 머리 단추가 아니다');
    sortBtn(E, 'nm').click();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'e', 'c', 'd', 'f'], '글자 내림이 아니다(같은 값은 그래도 원래 순서)');
    sortBtn(E, 'nm').click();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], '세 번째 누름에 기본 순서로 돌아가지 않았다');
    assert.strictEqual(sortBtn(E, 'nm').closest('[role="columnheader"]').getAttribute('aria-sort'), 'none');
    //  상태는 코드표 순서(값 0, 1, 2)
    sortBtn(E, 'st').click();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'e', 'd', 'c', 'f'], '코드표 순서 정렬이 아니다');
    //  기간은 내림부터(sortFirst), 기간 없는 줄은 어느 방향이든 끝(sortLast)
    sortBtn(E, 'pe').click();
    assert.strictEqual(sortBtn(E, 'pe').closest('[role="columnheader"]').getAttribute('aria-sort'), 'descending', '처음 방향이 sortFirst(desc)가 아니다');
    assert.deepStrictEqual(ids(E), ['a', 'b', 'd', 'f', 'e', 'c']);
    sortBtn(E, 'pe').click();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'e', 'f', 'd'], '오름에서 기간 없는 줄이 끝이 아니다');
    assert.ok(E.root.querySelectorAll('.dt-g').length === 2, '묶음이 있는데 정렬 중 묶음 머리가 사라졌다');
    //  group.flat: 그 열로 정렬하면 묶음을 푼다(다른 열은 묶음 안)
    const E2 = dtEnv(); const m2 = { data: ROWS() };
    const t2 = E2.w.dtCreate(Object.assign({}, { root: E2.root, rows: () => m2.data, id: (r) => r.id, group: { of: (r) => r.sec, head: (k) => k, flat: ['pe'] },
      cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm, sort: 'text' }, { key: 'pe', label: '기간', w: 'fit', text: (r) => r.pe, sort: { key: (r) => r.pe }, sortFirst: 'desc', sortLast: (r) => !r.pe }] }));
    t2.render();
    sortBtn(E2, 'pe').click();
    assert.ok(!E2.root.querySelector('.dt-g'), 'flat 열로 정렬했는데 묶음 머리가 남았다');
    assert.deepStrictEqual(ids(E2), ['d', 'f', 'a', 'e', 'c', 'b'], '묶음을 푼 정렬이 다르다(기간 없는 줄 끝)');
    sortBtn(E2, 'pe').click(); sortBtn(E2, 'pe').click();
    assert.strictEqual(E2.root.querySelectorAll('.dt-g').length, 2, '정렬을 끄면 묶음이 돌아와야 한다');
    sortBtn(E2, 'nm').click();
    assert.strictEqual(E2.root.querySelectorAll('.dt-g').length, 2, 'flat 이 아닌 열 정렬에서 묶음을 풀었다');
  });

  test('data-table: dtCreate update(id) 는 그 줄만 바꾸고(숨김, 포커스 유지), 펼침 줄은 제 줄 뒤에서 aria-expanded 를 따른다', () => {
    const E = dtEnv(); const { t, data, open } = mk(E, { open: ['a'] });
    t.render();
    const xa = () => E.root.querySelector('.dt-x[data-x="a"]'), xc = () => E.root.querySelector('.dt-x[data-x="c"]');
    assert.ok(xa() && xa().previousElementSibling.dataset.id === 'a' && xa().classList.contains('xx'), '펼침 줄이 제 줄 바로 뒤가 아니다');
    assert.ok(!xa().hidden && xc().hidden, '펼친 줄(aria-expanded true)만 보여야 한다');
    assert.ok(!E.root.querySelector('.dt-x[data-x="b"]'), 'detail 이 null 인 줄에 펼침이 생겼다');
    E.q.value = '다리'; t.refilter();
    assert.ok(xa().hidden, '걸러진 줄의 펼침이 남았다');
    E.q.value = ''; t.refilter();
    assert.ok(!xa().hidden, '돌아온 펼친 줄의 펼침이 다시 보이지 않는다');
    const b0 = E.root.querySelector('.dt-r[data-id="b"]'), c0 = E.root.querySelector('.dt-r[data-id="c"]');
    data[2].nm = '다리 둘'; open.add('c');
    c0.focus();
    const c1 = t.update('c');
    assert.ok(c1 && c1 !== c0 && !c0.isConnected && c1.querySelector('.dt-c').textContent === '다리 둘', 'update 가 그 줄을 새로 그리지 않았다');
    assert.strictEqual(E.root.querySelector('.dt-r[data-id="b"]'), b0, 'update 가 다른 줄까지 다시 그렸다');
    assert.ok(!xc().hidden && c1.nextElementSibling === xc(), '펼침 줄이 새 줄을 따라오지 않았다');
    assert.strictEqual(E.d.activeElement, c1, '포커스가 새 줄로 옮겨지지 않았다');
    E.q.value = '나무'; t.refilter();
    const c2 = t.update('c');
    assert.ok(c2.hidden && xc().hidden, 'update 가 숨긴 줄을 드러냈다');
  });

  test('data-table: dtCreate 경계 끌기(왼쪽 +d 오른쪽 -d, 흡수 열은 fr, 최소, 점만), 두 번 클릭 되돌림, reset', () => {
    const E = dtEnv(); const { t } = mk(E);
    t.render();
    const W0 = [300, 150, 83, 101, 60];
    const setW = () => [...E.root.querySelector('.dt-h').children].forEach((c, i) => { c.__w = W0[i]; });
    setW();
    const rz = (i) => E.root.querySelector(`.dt-rz[data-rz="${i}"]`);
    assert.deepStrictEqual([...E.root.querySelectorAll('.dt-rz')].map((x) => x.dataset.rz), ['0', '1', '2'], '끌 수 있는 경계가 다르다(고정 px 동작 열 옆에는 없다)');
    const drag = (i, dx) => { ev(E, rz(i), 'pointerdown', { clientX: 500 }); assert.ok(E.root.querySelector('.dt-guide'), '끄는 동안 안내선이 없다'); ev(E, E.d, 'pointermove', { clientX: 500 + dx, buttons: 1 }); ev(E, E.d, 'pointerup', { clientX: 500 + dx }); };
    //  발주처 | 상태 를 왼쪽으로 40: 발주처 150 → 110, 상태 83 → 123, 다른 열 그대로
    drag(1, -40);
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) 110px 123px 101px 60px', '두 열만 바뀌지 않았다: ' + vars(E)[0]);
    assert.ok(!E.root.querySelector('.dt-guide') && !E.d.body.classList.contains('dt-resizing'), '끝낸 뒤 안내선이나 끄는 중 표시가 남았다');
    assert.strictEqual(vars(E)[1], 'minmax(0px, 1.7fr) 31px 60px', '좁은 창 템플릿이 손 폭을 썼다');
    //  오른쪽 끝까지: 상태는 점 폭(머리 글자 31)에서 멈추고 점만(dt-dot-st)
    drag(1, 1000);
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) 202px 31px 101px 60px', '상태 최소(점 폭)에서 멈추지 않았다: ' + vars(E)[0]);
    assert.ok(E.root.querySelector('.dt-list').classList.contains('dt-dot-st'), '내용 폭보다 좁은 상태 칸이 점만이 아니다');
    //  두 번 클릭: 그 두 열만 원래대로(점만도 풀린다)
    ev(E, rz(1), 'dblclick');
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) minmax(0px, 1fr) 83px 101px 60px', '두 번 클릭이 되돌리지 않았다');
    assert.ok(!E.root.querySelector('.dt-list').classList.contains('dt-dot-st'));
    //  흡수 열 | 발주처: 흡수 열은 fr 로 남고 발주처만 px. 왼쪽 끝까지는 흡수 열 최소 120 에서 멈춘다(300 - 120 = 180 만큼)
    drag(0, -1000);
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) 330px 83px 101px 60px', '흡수 열 최소에서 멈추지 않았거나 흡수 열을 px 로 박았다: ' + vars(E)[0]);
    //  기간 | 상태 경계(내용 폭 둘): 기간 최소는 글자 열 규칙 min(내용 101, max(머리 31 + 16, 64)) = 64
    drag(2, 1000);
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) 330px 120px 64px 60px', '내용 폭 열 최소가 다르다: ' + vars(E)[0]);
    //  정렬과 거르기는 손 폭을 지킨다, reset 은 손 폭, 정렬, 접힘을 지운다
    sortBtn(E, 'nm').click(); E.root.querySelector('.dt-g[data-g="A"]').click();
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) 330px 120px 64px 60px', '정렬이 손 폭을 지웠다');
    t.reset(); t.render();
    assert.strictEqual(vars(E)[0], 'minmax(120px, 1.7fr) minmax(0px, 1fr) 83px 101px 60px', 'reset 이 손 폭을 지우지 않았다');
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], 'reset 이 정렬이나 접힘을 지우지 않았다');
    //  부르는 쪽이 준 접힘 집합은 reset 이 지우지 않는다(과제 추가 창의 caCollapsed 는 세션 동안 남는다)
    const E2 = dtEnv(); const fold = new Set(['B']);
    const m2 = mk(E2, { o: { group: { of: (r) => r.sec, head: (k) => k, fold } } });
    m2.t.render(); m2.t.reset(); m2.t.render();
    assert.deepStrictEqual(ids(E2), ['a', 'b'], '부르는 쪽 접힘 집합을 reset 이 지웠다');
  });

  test('data-table: dtCreate 경계 끌기는 단추를 놓은 채 움직이거나 창이 포커스를 잃으면 끝난다(pointerup 을 못 받은 경우)', () => {
    const E = dtEnv(); const { t } = mk(E);
    t.render();
    const W0 = [300, 150, 83, 101, 60];
    [...E.root.querySelector('.dt-h').children].forEach((c, i) => { c.__w = W0[i]; });
    const rz = (i) => E.root.querySelector(`.dt-rz[data-rz="${i}"]`);
    const T0 = vars(E)[0];
    const done = (why) => assert.ok(!E.root.querySelector('.dt-guide') && !E.d.body.classList.contains('dt-resizing'), why);
    //  단추를 놓은 채(buttons 0) 움직이면 폭을 바꾸지 않고 끝낸다
    ev(E, rz(1), 'pointerdown', { clientX: 500 });
    ev(E, E.d, 'pointermove', { clientX: 540, buttons: 0 });
    done('단추를 놓은 채 움직였는데 끄는 중이 남았다');
    assert.strictEqual(vars(E)[0], T0, '단추를 놓은 채 움직였는데 폭이 바뀌었다');
    ev(E, E.d, 'pointermove', { clientX: 580, buttons: 1 });
    assert.strictEqual(vars(E)[0], T0, '끝난 뒤의 움직임이 폭을 바꿨다');
    //  창이 포커스를 잃으면(Alt+Tab) 끝낸다. 그때까지 끈 폭은 남는다
    ev(E, rz(1), 'pointerdown', { clientX: 500 });
    ev(E, E.d, 'pointermove', { clientX: 460, buttons: 1 });
    E.w.dispatchEvent(new E.w.Event('blur'));
    done('창이 포커스를 잃었는데 끄는 중이 남았다');
    const T1 = vars(E)[0];
    assert.notStrictEqual(T1, T0, '포커스를 잃기 전에 끈 폭이 없다');
    ev(E, E.d, 'pointermove', { clientX: 400, buttons: 1 });
    assert.strictEqual(vars(E)[0], T1, '포커스를 잃은 뒤의 움직임이 폭을 바꿨다');
  });

  test('data-table: 단추 칸(과제 추가 동작, 연결할 공식 과제)은 자르지 않고, 공식 과제로 연결 표에는 끌 수 있는 경계가 없다', () => {
    assert.match(app, /\.dt-c\.ca-act,\.dt-c\.rl-c-to\{overflow:visible\}/, '단추 칸이 overflow:hidden 이라 포커스 테두리가 잘린다');
    const rl = extractFunction(app, 'rlTable');
    assert.match(rl, /key: 'n', [^\n]*resize: false/, '공식 과제로 연결 표의 사용 중 열이 끌 수 있어 보이는 세로선이 남는다(표가 늘 680px 미만이라 잡히지 않는다)');
  });

  test('data-table: dtCreate 한 root 에 표 둘이면 마지막에 그린 표만 움직인다, dtDetach 는 표 표시를 걷는다', () => {
    const E = dtEnv(); const A = mk(E), B = mk(E, { o: { label: '둘째', rows: () => ROWS().slice(0, 2) } });
    A.t.render(); B.t.render();
    assert.strictEqual(E.root.querySelectorAll('.dt-r').length, 2);
    E.q.value = '나무'; A.t.refilter();
    assert.deepStrictEqual(ids(E), ['a', 'b'], '그리지 않은 표의 refilter 가 남의 줄을 건드렸다');
    B.t.refilter(); assert.deepStrictEqual(ids(E), ['a']);
    assert.strictEqual(A.t.update('a'), null, '그리지 않은 표의 update 가 남의 줄을 바꿨다');
    E.w.eval('dtDetach')(E.root);
    assert.ok(!E.root.classList.contains('dt') && !E.root.style.getPropertyValue('--dt-hh'), 'dtDetach 가 표 표시를 걷지 않았다');
  });
}
