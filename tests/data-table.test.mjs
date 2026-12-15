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
//
// 단계 B 셋째 걸음(어느 시험이 어느 문서로 도는가):
//   앱을 띄우는 시험: 공식 과제 관리(관리 창의 화면) 셋은 관리 창 문서(adminSrc)를 관리 창 주소로 띄워 열기 함수를 부르고,
//     과제 추가 창, 내 과제, 근태 주간보고는 메인 창 문서(mainSrc)를 메인 주소로 띄운다.
//   함수를 떼어 심는 시험(순수 함수, dtFitWidth, dtCreate, sortNext)은 메인 창 문서에서 뗀다(떼는 함수가 core 와 main 에 있다).
//   정적 검사(소스 글, CSS 를 첫 <style> 로 잘라 보기)는 메인과 관리 화면 글을 함께 보므로 모든 화면을 합친 글(allSrc)에 둔다.
import { test, skip, assert, loadAppSource, loadPageSource, PAGES, extractFunction, extractCodeIdsBlock, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const allSrc = loadAppSource();
const mainSrc = loadPageSource('main');
const adminSrc = loadPageSource('admin');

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
  const css = cssOf(allSrc);
  //  과제 추가 창과 보기 모드(2단계): 상태 칸은 공용 표 열 정의의 내용 폭(w:'fit', 좁으면 점만). 옛 고정 템플릿과 --ca-st-w 는 없다(폭을 정하는 곳이 하나)
  assert.ok(!/--ca-st-w|\.ca-grid\{[^}]*grid-template-columns|\.ca-grid\.ca-w\{grid-template-columns/.test(allSrc), '과제 추가 표에 옛 고정 열 템플릿이나 --ca-st-w 가 남았다');
  assert.ok(/key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide'/.test(extractFunction(allSrc, 'caColsCommon')), '과제 추가, 보기 모드 상태 칸이 내용 폭 열(fit, 좁으면 점만)이 아니다');
  //  공식 과제 관리 목록(2차, 7절): 구분, 상태, 계약기간도 공용 표 열 정의의 내용 폭. 옛 고정 템플릿과 --off-sec-w, --off-st-w 는 없다(폭을 정하는 곳이 하나)
  const ot = extractFunction(allSrc, 'offTable');
  assert.ok(!/--off-sec-w|--off-st-w|#offList \.off-row\{grid-template-columns| 72px 96px 148px/.test(allSrc), '공식 과제 관리 표에 옛 고정 열 템플릿이나 --off-sec-w, --off-st-w 가 남았다');
  assert.ok(/key: 'sec', label: '구분', w: 'fit', narrow: 'hide'/.test(ot) && /key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide'/.test(ot) && /key: 'per', label: '계약기간', w: 'fit', narrow: 'hide'/.test(ot), '공식 과제 관리 구분, 상태, 계약기간 칸이 내용 폭 열이 아니다');
  assert.ok(/max-width:var\(--rlp-sec-w, 10em\)/.test(rule(css, '.rlp-sec')), '연결 과제 고르기 구분 표의 최대 폭이 var(--rlp-sec-w, 10em) 가 아니다');
  //  좁은 폭(680 미만) 점만 남기는 규칙은 공용 표의 것(.dt-nt 칸의 .dt-t 글자를 숨긴다)
  assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-nt \.dt-t\{display:none\}/.test(css), '좁은 폭 점만 규칙이 없다');
});

test('data-table: 공식 과제 관리 표의 상태 칸이 옆 칸으로 넘치지 않는다(말줄임과 title)', () => {
  const css = cssOf(allSrc);
  //  2차(7절): 칸은 공용 표 칸(.dt-c, overflow:hidden, 말줄임)이고 title 은 칸에(열의 text). 점(.off-st)은 칸 폭을 넘지 않고 글자(.off-stx)만 말줄임
  assert.ok(css.includes('.off-c-st .off-st{max-width:100%}') && /\.dt-c\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;/.test(css), '공식 과제 관리 상태 칸이 칸 폭 안에서 말줄임되지 않는다(긴 상태가 계약기간 칸을 침범한다)');
  assert.ok(/\.off-stx\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/.test(css) && /\.ca-stx\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/.test(css), '상태 글자(.off-stx, .ca-stx)가 말줄임되지 않는다');
  assert.ok(allSrc.includes('const offStHtml = (k, t) => `<span class="off-st ${k}"><i class="off-dot ${k}" aria-hidden="true"></i><span class="off-stx dt-t">${esc(t)}</span></span>`;'), '공식 과제 관리 줄의 상태 글자가 .off-stx(좁으면 숨는 .dt-t)로 감싸이지 않았다');
  assert.ok(/text: c => offTrim\(c\.status\) \|\| '미정', cell: c => offStHtml\(/.test(extractFunction(allSrc, 'offTable')), '공식 과제 관리 상태 칸에 title(열의 text)이 없거나 offStHtml 이 아니다');
});

test('data-table: 상태 점 색이 여섯 종류이고 옛 warn 갈래가 없다(D3)', () => {
  const css = cssOf(allSrc);
  assert.ok(!/\.(off-st|off-dot|rlp-st)\.warn\b/.test(css), '상태 점에 옛 .warn 규칙이 남았다');
  assert.ok(!/return 'warn'/.test(extractFunction(allSrc, 'offStatusKind')), "offStatusKind 가 아직 'warn' 을 돌려준다");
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
  const root = allSrc.slice(allSrc.indexOf(':root{'), allSrc.indexOf('}', allSrc.indexOf(':root{')));
  const dark = allSrc.slice(allSrc.indexOf('html.dark{'), allSrc.indexOf('}', allSrc.indexOf('html.dark{')));
  for (const t of ['--st-blue:', '--st-violet:']) {
    assert.ok(root.includes(t), `밝은 테마에 ${t} 토큰이 없다`);
    assert.ok(dark.includes(t), `어두운 테마에 ${t} 토큰이 없다`);
  }
});

test('data-table: 그린 뒤와 창을 연 뒤에 잰다(숨은 창에서 재면 0)', () => {
  //  과제 추가 창, 보기 모드, 공식 과제로 연결은 공용 표가 그린 뒤 잰다(render 안에서 innerHTML 뒤 measure)
  order(extractFunction(allSrc, 'dtCreate'), 'o.root.innerHTML = ', 'measure(); apply(); refilter();', '공용 표가 그린 뒤 재지 않는다');
  assert.ok(extractFunction(allSrc, 'renderCaList').includes('caAddTable().render();') && extractFunction(allSrc, 'renderCaWatchList').includes('caWatchTable().render();'), '과제 추가 창 표가 공용 표로 그려지지 않는다');
  assert.ok(extractFunction(allSrc, 'caFitCols').includes('caTable().remeasure()'), '과제 추가 창을 연 뒤 공용 표를 다시 재지 않는다');
  order(extractFunction(allSrc, 'openRelinkModal'), "openModal('#relinkModal');", 'rlTable().remeasure();', '공식 과제로 연결 창을 연 뒤 재지 않는다');
  assert.ok(extractFunction(allSrc, 'renderOfficialList').includes('offTable(canOrd).render();') && extractFunction(allSrc, 'offFitCols').includes('.remeasure()'), '공식 과제 관리 표가 공용 표로 그려지지 않거나 창을 연 뒤 다시 재지 않는다');
  order(extractFunction(allSrc, 'renderRlpList'), 'box.innerHTML = html;', 'rlpFitCols();', '연결 과제 고르기가 그린 뒤 재지 않는다');
  order(extractFunction(allSrc, 'openCatAdd'), "openModal('#catAddModal');", 'caFitCols();', '과제 추가 창을 연 뒤 재지 않는다');
  order(extractFunction(allSrc, 'openOfficialModal'), "openModal('#officialModal');", 'offFitCols();', '공식 과제 관리를 연 뒤 재지 않는다');
  order(extractFunction(allSrc, 'openRelinkPick'), "openModal('#relinkPickModal');", 'rlpFitCols();', '연결 과제 고르기를 연 뒤 재지 않는다');
  //  잴 이름은 코드표에서 뽑는다(보이는 줄, 거르기를 보지 않는다)
  for (const fn of ['offStatusFitNames', 'offSectionFitNames', 'rlpSectionFitHtml'])
    assert.ok(!/catalogFilters|offMatches|offFilters|rlpFilters|querySelector/.test(extractFunction(allSrc, fn)), `${fn} 가 거르기나 화면 줄을 본다(걸러지면 폭이 출렁인다)`);
});

/* ── (b) 순수 함수 ──────────────────────────────────────────────────────── */
function pureCtx(src = mainSrc) {
  const body = [extractCodeIdsBlock(src), escDecl(src), constLine(src, 'offTrim'), constLine(src, 'OFF_NO_STATUS'), constLine(src, 'offStKeyOf'), constLine(src, 'caStHtml'),
    'let offStatuses = [], offSections = [], dbCatalog = [];',
    ...['offStatusKind', 'offStOptions', 'offStatusFitNames', 'offSectionFitNames', 'rlpSectionFitHtml'].map((f) => extractFunction(src, f)),
    'return { offStatusKind, offStatusFitNames, offSectionFitNames, caStHtml, rlpSectionFitHtml,',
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
  const cc = extractFunction(allSrc, 'caColsCommon');
  assert.ok(/values: \(\) => \{ fitK = new Map\(offStatusFitNames\(\)/.test(cc) && /html: v => caStHtml\(/.test(cc) && /cell: r => caStHtml\(/.test(cc), '상태 칸 폭을 코드표 이름 전부(offStatusFitNames)와 칸과 같은 마크업으로 재지 않는다');
  //  공식 과제 관리(2차): 상태 칸은 코드표 이름 전부(offStatusFitNames)를 칸과 같은 마크업(offStHtml)으로, 구분 칸은 offSectionFitNames 로 잰다
  const ot = extractFunction(allSrc, 'offTable');
  assert.ok(/values: \(\) => \{ fitK = new Map\(offStatusFitNames\(\)/.test(ot) && /html: v => offStHtml\(/.test(ot) && /fit: \{ values: offSectionFitNames \}/.test(ot), '공식 과제 관리 상태, 구분 칸 폭을 코드표 이름 전부와 칸과 같은 마크업으로 재지 않는다');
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
    w.eval([constLine(mainSrc, '__dtMeas'), constLine(mainSrc, 'DT_FIT_MAX'), extractFunction(mainSrc, 'dtFitWidth'), extractFunction(mainSrc, 'dtFitVar'),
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

  //  page: 'main' 은 메인 창 문서를 메인 주소로, 'admin' 은 관리 창 문서를 관리 창 주소로 띄운다(관리 창에는 __applyState 가 없다. 목록 알림만 받는다).
  async function withApp(fn, page = 'main') {
    const dom = new JSDOM(page === 'admin' ? adminSrc : mainSrc, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: PAGES[page].url,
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
      if (page === 'main') W.ev('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
      else if (W.ev('ADMINWIN') !== true) throw new Error('관리 창 주소에서 관리 창으로 부팅하지 않았다');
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
      //  남는 폭은 이름 열(과제, 계약명)이 받는다(docs/TEXT-FIT.md E5). 동작 칸은 74px 그대로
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
      //  2차(7절): 공용 표 열 템플릿. No(정렬 머리 'No▲' 31), 통상명칭 흡수, 발주처, 구분('구분 없음' 5자 50.4 → 51), 상태('1차 납품완료' + 점 83), 계약기간(견본 23자 → 상한 160)
      //  흡수 열(통상명칭)은 이름 열이라 상한 없이 fr, 하한은 이름 바닥('가나다라마바사아자차' 101, docs/TEXT-FIT.md E4 E5). 끝 빈 트랙 없음. 발주처도 내용 폭('(예시) 발주처 1' 10자 → 101)
      const cols = () => { const l = box.querySelector('.dt-list'); return l ? width(l, '--dt-cols') : ''; };
      //  표시 이름 열(구조 26, 81px = 표본 '가나다라마바사아' 맞춤 폭)이 통상명칭 뒤에 있다
      assert.strictEqual(cols(), '31px minmax(101px, 1.6fr) 81px 101px 51px 83px 160px', '공식 과제 관리를 열자마자 재지 않았다: ' + cols());
      const st = W.d.querySelector('#offList .off-row[data-id="db-5"] .off-st');
      assert.ok(st && st.className === 'off-st p1' && st.closest('.dt-c').title === '검수중' && st.querySelector('.off-stx').textContent === '검수중', '줄의 상태 칸(종류, title, .off-stx)이 다르다');
      const s = W.d.getElementById('offSearch');
      const row1 = W.d.querySelector('#offList .off-row[data-id="db-1"]');
      s.value = '관제'; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.strictEqual(W.d.querySelectorAll('#offList .off-row:not([hidden])').length, 1, '찾기가 걸러지지 않았다(시험 전제)');
      assert.strictEqual(W.d.querySelector('#offList .off-row[data-id="db-1"]'), row1, '거르면서 줄을 다시 그렸다(D9: hidden 만)');
      assert.strictEqual(cols(), '31px minmax(101px, 1.6fr) 81px 101px 51px 83px 160px', '찾기로 거르자 구분, 상태 칸 폭이 바뀌었다');
      assert.strictEqual(box.querySelector('.dt-meas'), null, '재는 칸이 목록에 남았다');
    }, 'admin');
  });

  /* ── 2차(docs/DATA-TABLE.md 7절): 관리 화면 공식 과제 목록, 내 과제, 근태 주간보고 목록이 공용 표다 ── */
  test('data-table 2차: 공식 과제 관리 목록은 공용 표(머리 정렬 다섯, 좁은 창 열 줄이기 표시, 묶음 접기는 숨기기만, 고르기)', async () => {
    await withApp(async (W) => {
      W.ev('openOfficialModal()'); await settle();
      const box = W.d.getElementById('offList');
      assert.ok(box.classList.contains('dt') && box.querySelector('.dt-list[role="table"]') && box.querySelector('.dt-h.off-hrow'), '목록이 공용 표가 아니다');
      //  머리 정렬은 No(첫 클릭 내림), 통상명칭, 발주처, 상태, 계약기간(구분은 없다)
      assert.deepStrictEqual([...box.querySelectorAll('.dt-h .sort-h[data-sort]')].map((b) => b.dataset.sort), ['no', 'nm', 'cust', 'st', 'per'], '머리 정렬 열이 다르다');
      //  좁은 창 열 줄이기(680 미만 구분, 계약기간 숨김과 상태 점만, 360 미만 발주처와 상태 숨김). 옛 두 줄 카드(.off-meta)는 없다
      let r1 = box.querySelector('.off-row[data-id="db-1"]');
      const cls = (c) => r1.querySelector('.dt-c.' + c).className;
      assert.ok(/dt-nh/.test(cls('off-sec')) && /dt-nh/.test(cls('off-per')) && /dt-nt/.test(cls('off-c-st')) && /dt-th/.test(cls('off-c-st')) && /dt-th/.test(cls('off-cust')), '좁은 창 열 줄이기 표시가 다르다');
      assert.ok(!box.querySelector('.off-meta') && r1.querySelector('.off-sub-cust'), '옛 두 줄 카드가 남았거나 아주 좁을 때의 이름 아래 발주처가 없다');
      //  상태 정렬 = 코드표 순서(진행중, 1차 납품완료, 종료, 검수중), 상태 없음은 끝, 구분 묶음 안에서만
      const ids = () => [...box.querySelectorAll('.off-row:not([hidden])')].map((r) => r.dataset.id);
      const before = ids();
      box.querySelector('.dt-h .sort-h[data-sort="st"]').click();
      assert.deepStrictEqual(ids(), ['db-1', 'db-2', 'db-5', 'db-3', 'db-4'], '상태 정렬이 코드표 순서(묶음 안)가 아니다: ' + JSON.stringify(ids()));
      box.querySelector('.dt-h .sort-h[data-sort="st"]').click(); box.querySelector('.dt-h .sort-h[data-sort="st"]').click();
      assert.deepStrictEqual(ids(), before, '세 번째 누름에 DB 순서로 돌아가지 않았다');
      //  묶음 머리 누름은 줄을 숨기기만 한다(같은 노드). 정렬은 본문을 다시 그리므로 줄을 다시 찾는다
      r1 = box.querySelector('.off-row[data-id="db-1"]');
      const g = box.querySelector('.dt-g.off-grp[data-sec="일반계약"]');
      g.click();
      assert.ok(r1.isConnected && r1.hidden && W.ev("offCollapsed.has('일반계약')"), '묶음 접기가 줄을 숨기지 않았거나 다시 그렸다');
      box.querySelector('.dt-g.off-grp[data-sec="일반계약"]').click();
      assert.ok(!r1.hidden, '묶음을 다시 펴지 않았다');
      //  줄 누름은 고르기(오른쪽 상세)
      r1.click();
      assert.ok(r1.classList.contains('on') && r1.getAttribute('aria-selected') === 'true' && W.ev('offSelId') === 'db-1', '줄 누름이 고르지 않았다');
    }, 'admin');
  });

  test('data-table 2차: 공식 과제 관리 화면은 정렬 중에 끌기를 끄고 손잡이 자리만 남긴다, 정렬을 풀면 돌아온다', async () => {
    await withApp(async (W) => {
      W.ev('openOfficialModal()'); await settle();
      W.ev('offOrderAllowed = function(){ return true; }; renderOfficialList();');
      const box = W.d.getElementById('offList');
      const grips = () => box.querySelectorAll('[data-offdrag]').length;
      assert.ok(box.classList.contains('ord') && grips() === 5 && box.querySelectorAll('.dt-r .off-more [data-offmore]').length === 5, '관리 화면에 손잡이와 ⋯ 가 줄마다 서지 않았다');
      const sortNm = () => box.querySelector('.dt-h .sort-h[data-sort="nm"]').click();
      sortNm();
      assert.strictEqual(grips(), 0, '정렬 중인데 끌기 손잡이가 남았다');
      assert.strictEqual(box.querySelectorAll('.dt-r .dt-c.off-c-grip').length, 5, '정렬 중 손잡이 칸 자리가 사라졌다(열이 출렁인다)');
      assert.strictEqual(W.ev('offSorted()'), true);
      sortNm(); sortNm();
      assert.strictEqual(grips(), 5, '정렬을 풀었는데 손잡이가 돌아오지 않았다');
      //  거르면 손잡이는 남고 끌기만 꺼진다(줄을 다시 그리지 않는다)
      const s = W.d.getElementById('offSearch');
      s.value = '관제'; s.dispatchEvent(new W.w.Event('input', { bubbles: true }));
      assert.ok(grips() === 0 && box.querySelector('.off-drag.off-drag-off'), '거르는 중인데 끌기가 켜져 있다');
    }, 'admin');
  });

  test('data-table 2차: 내 과제 목록은 공용 표(열 정의 템플릿, 접지 않는 묶음 머리, 정렬과 경계 끌기 없음, 줄 하나만 다시)', async () => {
    await withApp(async (W) => {
      W.ev('openCatModal()'); await settle();
      const list = W.d.getElementById('catList');
      const l = list.querySelector('.dt-list');
      assert.ok(l && list.querySelector('#catHead.dt-h.cat-head'), '내 과제 목록이 공용 표가 아니거나 머리글(#catHead)이 표 머리가 아니다');
      assert.deepStrictEqual(['--dt-cols', '--dt-cols-n', '--dt-cols-t'].map((p) => width(l, p)),
        ['16px 12px minmax(140px, 1fr) 3.8em var(--cnt-w) var(--cnt-w) 30px', '16px 12px minmax(0px, 1fr) 3.8em var(--cnt-w) var(--cnt-w) 30px', '12px minmax(0px, 1fr) 3.8em var(--cnt-w) var(--cnt-w) 30px'], '열 템플릿이 지금 격자와 다르다');
      assert.ok(!list.querySelector('.sort-h') && !list.querySelector('.dt-rz'), '내 과제에 머리 정렬이나 경계 끌기가 생겼다');
      const g = list.querySelector('.dt-g.cat-grp');
      assert.ok(g && !g.hasAttribute('tabindex') && !g.querySelector('.dt-car') && !g.hasAttribute('aria-expanded'), '묶음 머리가 접는 머리(▾, Tab)다');
      const row = list.querySelector('.cat-row[data-id="c-p"]');
      g.click();
      assert.ok(!row.hidden, '묶음 머리 누름이 줄을 숨겼다');
      assert.ok(row.tabIndex === 0 && row.dataset.grp === '1' && row.getAttribute('aria-label') === '프로젝트 수정', '줄 속성(tabindex, data-grp, aria-label)이 다르다');
      //  catRowRefresh 는 그 줄만 바꾼다(다른 줄 노드 그대로)
      const other = list.querySelector('.cat-row:not([data-id="c-p"])');
      W.ev("state.categories.find(function(c){ return c.id === 'c-p'; }).desc = '새 메모'; catRowRefresh('c-p');");
      const row2 = list.querySelector('.cat-row[data-id="c-p"]');
      assert.ok(row2 !== row && row2.querySelector('.cat-desc').textContent === '새 메모', '줄 하나 다시 그리기가 안 됐다');
      assert.ok(!other || other.isConnected, '다른 줄까지 다시 그렸다');
      assert.ok(W.ev("catRowHtml(state.categories[0])").startsWith('<div class="dt-row dt-r cat-row"'), 'catRowHtml 이 공용 표 줄 html 이 아니다');
    });
  });

  //  F23(2026-11-27): 근태 주간보고 목록은 월별 카드 화면(docs/TOPBAR-NAV-SEARCH.md 16절)이라 공용 표(#awTbl, awTable)와 쪽 이동을 걷었다.
  //  예전 기대: 공용 표, 정렬은 쪽으로 자르기 전에 전체, 정렬을 바꾸면 첫 쪽
  test('data-table 2차: 근태 주간보고 목록은 공용 표를 쓰지 않는다(F23 월별 카드)', async () => {
    await withApp(async (W) => {
      W.ev("AWL.rows = []; awListRender();");
      assert.ok(!W.d.getElementById('awTbl') && W.d.getElementById('awCards') && !W.d.querySelector('#awList .dt'), '주간보고 목록에 공용 표가 남았거나 카드 상자가 없다');
      assert.ok(!/function awTable\(|__awTblEl/.test(allSrc), '주간보고 목록 표 함수가 남았다');
    });
  });
}

/* ── (d) 공용 표 2단계: dtCreate 단위 시험(jsdom, 앱 원본에서 함수만 꺼내 돌린다) ─────────────────────────
   표 하나(묶음 A, B 와 가짜 과제 여섯 줄)로 열 템플릿, 거르기, 묶음, 빈 줄, 정렬, 줄 하나 다시, reset, 경계 끌기, 펼침 줄을 본다.
   ★ 폭은 1단계와 같은 대역(재는 칸 글자 수 x 10, 점 + 12, 올림)이고 머리 칸 폭은 시험이 정한다. 실제 픽셀과 컨테이너 쿼리는 실제 Chromium 에서만 본다. */
test('data-table: 공용 표 CSS 규칙(hidden 이 이기는 줄, 좁은 창 두 경계, 시안 E 칸 사이와 머리 올림 경계선, 경계 구분선 토큰 밝게와 어둡게)', () => {
  const css = cssOf(allSrc);
  assert.ok(css.includes('.dt-row[hidden]{display:none!important}'), '줄에 display:grid 를 주는데 hidden 이 이기지 않는다');
  assert.ok(/@container \(max-width:679px\)\{\s*\.dt-row\{grid-template-columns:var\(--dt-cols-n\)\}/.test(css) && /@container \(max-width:359px\)\{\s*\.dt-row\{grid-template-columns:var\(--dt-cols-t\)\}/.test(css), '좁은 창(680, 360) 템플릿 규칙이 없다');
  assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-rz\{pointer-events:none;cursor:auto\}/.test(css), '680px 미만에 경계 잡는 자리를 끄지 않는다(D4)');
  //  시안 E(8절): 세로선 없음. 경계선은 평소 투명, 머리줄에 올렸을 때만 --rz-line, 경계에 올리거나 끄는 중이면 2px 강조색, 680 미만은 머리 올림 선도 없다
  assert.ok(/\.dt-rz::after\{[^}]*background:transparent\}/.test(css), '경계 구분선이 평소에도 보인다(시안 E 는 머리줄에 올렸을 때만)');
  assert.ok(css.includes('.dt-h:hover .dt-rz::after{background:var(--rz-line)}'), '머리줄에 올렸을 때 경계 구분선(--rz-line)이 없다');
  assert.ok(/\.dt-rz:hover::after,\.dt-rz\.on::after\{[^}]*width:2px;background:var\(--accent\)\}/.test(css), '경계에 올리거나 끄는 중 2px 강조색이 없다');
  assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-h:hover \.dt-rz::after\{background:transparent\}/.test(css), '680px 미만(끌 수 없음)에 머리 올림 선이 남는다');
  //  칸 사이 24px, 680 미만 12px. 내 과제와 공식 과제로 연결은 지금 값(10px, --sp-2) 그대로, 주간보고 목록의 옛 20px 은 없다
  assert.ok(css.includes('.dt-list{--dt-gap:24px}') && /@container \(max-width:679px\)\{[^@]*\.dt-list\{--dt-gap:12px\}/.test(css), '칸 사이가 24px(좁으면 12px)가 아니다');
  assert.ok(css.includes('#catList .dt-list{--dt-gap:10px}') && css.includes('#rlList .dt-list{--dt-gap:var(--sp-2)}'), '내 과제, 공식 과제로 연결의 칸 사이가 지금 값이 아니다');
  assert.ok(!/#awTbl[^{]*\{[^}]*--dt-gap:20px/.test(css), '주간보고 목록에 옛 칸 사이 20px 이 남았다');
  //  줄 올림은 공용 규칙 하나(묶음 머리 제외), 내 과제 줄(.have)보다 위, 고른 줄은 고른 색
  assert.ok(css.includes('.dt .dt-r:hover{background-color:var(--hover-bg)}') && css.includes('.dt .off-row.on{background-color:var(--accent-soft)}'), '줄 올림 공용 규칙이 없다');
  assert.ok(!/\.cat-row:hover\{background/.test(css) && !/(^|\})\.off-row:hover\{/.test(css), '표별 줄 올림 규칙이 공용 규칙과 겹쳐 남았다');
  //  본문 세로선 기능은 없다
  assert.ok(!/dt-vlines|dt-near|--dt-vl-|--vl:/.test(allSrc), '본문 세로선(vlines) CSS 나 토큰이 남았다');
  const root = allSrc.slice(allSrc.indexOf(':root{'), allSrc.indexOf('}', allSrc.indexOf(':root{')));
  const dark = allSrc.slice(allSrc.indexOf('html.dark{'), allSrc.indexOf('}', allSrc.indexOf('html.dark{')));
  assert.ok(root.includes('--rz-line:var(--faint)') && dark.includes('--rz-line:#4a5468'), '구분선 토큰이 밝게(--faint) 어둡게(한 단계 낮게) 둘 다 있지 않다');
  assert.ok(css.includes('.dt-end .sort-h{flex-direction:row-reverse}') && /\.sort-h:hover \.sort-ar:empty::before/.test(css), '오른쪽 맞춤 머리, 정렬 힌트 규칙이 없다');
});

test('data-table: sortNext(cur, first) 는 둘째 인자가 없으면 지금 그대로(내림 → 오름 → 기본), asc 면 오름 → 내림 → 기본', () => {
  const sn = new Function(extractFunction(mainSrc, 'sortNext') + '\nreturn sortNext;')();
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
    w.eval([escDecl(mainSrc), constLine(mainSrc, '__dtMeas'), constLine(mainSrc, 'DT_FIT_MAX'), constLine(mainSrc, 'DT_GROW_MIN'), ...['DT_NAME_FLOOR', 'DT_NAME_WANT', 'DT_GAP_TIGHT', 'DT_NARROW'].map((k) => constLine(mainSrc, k)), constLine(mainSrc, 'DT_KO'), constLine(mainSrc, '__dtDot'),
      ...['dtFitWidth', 'dtDotRule', 'dtShortRule', 'dtPlan', 'dtDetach', 'dtCreate', 'sortNext', 'sortAria', 'sortHeadHtml'].map((f) => extractFunction(mainSrc, f)),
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
  const mkCols = () => [
    { key: 'nm', label: '이름', w: { fr: 1.7 }, grow: true, text: (r) => r.nm, find: true, sort: 'text' },
    { key: 'cu', label: '발주처', w: { fr: 1 }, narrow: 'hide', text: (r) => '발주처 ' + r.id, sort: 'text' },
    { key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide', text: (r) => STN[r.st], cell: (r) => stH(STN[r.st]),
      fit: { values: () => STN.slice(), html: stH }, sort: { key: (r) => r.st } },
    { key: 'pe', label: '기간', w: 'fit', narrow: 'hide', text: (r) => r.pe, fit: { sample: '0000-00-00' }, sort: { key: (r) => r.pe }, sortFirst: 'desc', sortLast: (r) => !r.pe },
    { key: 'act', label: '', w: '60px', end: true, sep: true, cls: 'actx', cell: (r) => `<button type="button" class="b">${r.id}</button>` },
  ];
  function mk(E, extra = {}) {
    const data = ROWS(), log = { open: [], after: 0 }, open = new Set(extra.open || []);
    const off = new Set();
    const t = E.w.dtCreate(Object.assign({
      root: E.root, label: '시험 표', sortable: true, rows: () => data, id: (r) => r.id, find: E.q, match: (r) => !off.has(r.st),
      group: { of: (r) => r.sec, head: (k, n, all) => `<span role="cell">${k}</span><span class="n">${n}/${all}</span>`, cls: 'gx', attrs: (k) => `data-sec="${k}"` },
      rowClass: (r) => 'rx' + (r.st === 2 ? ' end' : ''), rowAttrs: (r) => `data-rid="${r.id}" aria-expanded="${open.has(r.id)}"`,
      detail: (r) => (r.id === 'a' || r.id === 'c' ? `<dl>펼침 ${r.id}</dl>` : null), detailCls: 'xx',
      open: (id) => log.open.push(id), empty: () => '찾는 줄 없음', onCount: (n, all) => { log.count = n + '/' + all; },
      afterRender: () => { log.after++; },
      cols: mkCols(),
    }, extra.o || {}));
    return { t, data, log, off, open };
  }
  const ids = (E) => [...E.root.querySelectorAll('.dt-r:not([hidden])')].map((x) => x.dataset.id);
  const heads = (E) => [...E.root.querySelectorAll('.dt-g:not([hidden])')].map((x) => x.dataset.g + ' ' + x.textContent);
  const vars = (E) => { const l = E.root.querySelector('.dt-list'); return ['--dt-cols', '--dt-cols-n', '--dt-cols-t'].map((p) => l.style.getPropertyValue(p)); };
  const sortBtn = (E, k) => E.root.querySelector(`.dt-h .sort-h[data-sort="${k}"]`);
  const ev = (E, el, type, o = {}) => el.dispatchEvent(new E.w.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, button: 0 }, o)));

  test('data-table: dtCreate 열 템플릿(이름 열은 상한 없이 남는 폭을 받고 끝 빈 트랙이 없다, 보조 열 상한 160, 머리 title), 좁은 창과 아주 좁은 창은 손 폭 없이 숨는 열을 뺀다', () => {
    const E = dtEnv(); const { t } = mk(E);
    t.render();
    //  상태: '1차 납품완료' 7자 + 점 = 82.4 → 83. 좁을 때 글자 없이 점(12.4)과 머리 '상태▲'(30.4) 중 큰 31. 기간: 견본과 줄 10자 100.4 → 101
    //  발주처(흡수 열이 아닌 fr 열, text 있음)는 내용 폭: '발주처 a' 5자 → 51. 흡수 열은 이름 열(E1)이라 상한 없이 fr(E5), 하한은 이름 바닥(E4):
    //  '가나다라마바사아자차' 10자 100.4 → 101. 표 폭을 모르면(jsdom) 배분 없이 이 값, 좁은 템플릿은 하한 0. 끝 트랙은 없다(동작 칸 60px 그대로)
    assert.deepStrictEqual(vars(E), ['minmax(101px, 1.7fr) 51px 83px 101px 60px', 'minmax(0px, 1.7fr) 31px 60px', 'minmax(0px, 1.7fr) 60px'], '열 템플릿이 다르다: ' + JSON.stringify(vars(E)));
    //  줄과 칸 클래스(기존 클래스 함께, 숨는 열 표시, 이름 열 dt-name)
    const a = E.root.querySelector('.dt-r[data-id="a"]');
    assert.ok(a.classList.contains('rx') && a.dataset.rid === 'a' && a.tabIndex === 0 && a.getAttribute('role') === 'row', '줄 클래스, 속성, tabindex 가 다르다');
    assert.deepStrictEqual([...a.children].map((c) => c.className), ['dt-c dt-name', 'dt-c dt-nh', 'dt-c dt-nt dt-nt-st dt-th', 'dt-c dt-nh', 'dt-c dt-end dt-sep actx']);
    assert.strictEqual(a.children[0].innerHTML, '<span class="dt-l2">나무</span>', 'cell 이 없는 이름 열 글자가 두 줄 맞춤(.dt-l2)에 싸이지 않았다');
    assert.ok(E.d.getElementById('dtDyn').textContent.includes('.dt-dot-st .dt-nt-st .dt-t{display:none}'), '점만 규칙이 들어가지 않았다');
    //  머리 칸 title(E6): 라벨이 있는 칸만
    assert.deepStrictEqual([...E.root.querySelector('.dt-h').children].map((c) => c.getAttribute('title')), ['이름', '발주처', '상태', '기간', null], '머리 칸에 라벨 title 이 없다');
    //  보조 열은 상한 160px(E2), 이름 열(kind name)은 상한 없음
    const E2 = dtEnv(); const m2 = mk(E2, { o: { cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm }, { key: 'st', label: '상태', w: 'fit', text: () => '가'.repeat(30) },
      { key: 'ct', label: '계약', w: { fr: 1 }, kind: 'name', text: () => '나'.repeat(30) }] } });
    m2.t.render();
    assert.strictEqual(vars(E2)[0], 'minmax(101px, 1fr) 160px 301px', '보조 열이 160px 상한을 넘었거나 이름 열에 상한이 걸렸다');
    //  숨은 표에서는 재지 못해 auto(칸 내용대로), 이름 하한은 growMin(기본 DT_GROW_MIN 140). 보인 뒤 remeasure 로 잰다
    const E3 = dtEnv(); E3.d.getElementById('wrap').hidden = true; const m3 = mk(E3); m3.t.render();
    assert.strictEqual(vars(E3)[0], 'minmax(140px, 1.7fr) auto auto auto 60px', '숨은 표에서 잰 0 을 px 로 박았다');
    E3.d.getElementById('wrap').hidden = false; m3.t.remeasure();
    assert.strictEqual(vars(E3)[0], 'minmax(101px, 1.7fr) 51px 83px 101px 60px', '보인 뒤 remeasure 가 다시 재지 않았다');
    const E4 = dtEnv(); E4.d.getElementById('wrap').hidden = true; const m4 = mk(E4, { o: { growMin: 200 } }); m4.t.render();
    assert.strictEqual(vars(E4)[0], 'minmax(200px, 1.7fr) auto auto auto 60px', 'growMin 옵션을 쓰지 않았다');
    //  growMax 는 이름이 아닌 흡수 열(kind 가 name 이 아님)에만. 상한이 있으면 남는 폭은 끝 빈 트랙
    const E5 = dtEnv(); const m5 = mk(E5, { o: { growMax: 400, cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, kind: 'text', text: (r) => r.nm }, { key: 'st', label: '상태', w: 'fit', text: () => '가' }] } });
    m5.t.render();
    assert.strictEqual(vars(E5)[0], 'minmax(101px, 400px) 21px 1fr', '이름이 아닌 흡수 열의 상한(growMax)과 끝 트랙이 다르다');
    assert.ok(!E5.root.querySelector('.dt-r .dt-name'), '이름이 아닌 흡수 열에 dt-name 이 붙었다');
    //  잴 것이 없는 fr 열(text, fit 없음, 단추 칸 등)은 fr 로 남아 이름 열과 남는 폭을 나눈다(끝 트랙 없음)
    const E6 = dtEnv(); const m6 = mk(E6, { o: { cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm }, { key: 'to', label: '연결', w: { fr: 1.4 }, cell: () => '<button>고르기</button>' }] } });
    m6.t.render();
    assert.strictEqual(vars(E6)[0], 'minmax(101px, 1fr) minmax(0px, 1.4fr)', '잴 것 없는 fr 열이 fr 로 남지 않았다');
  });

  //  표 폭(.dt-list clientWidth)을 시험이 정한다. 칸 사이 24px, 줄 안쪽 여백 12px 씩은 시험 문서의 CSS 로 준다(jsdom 은 var() 를 풀지 않는다)
  const setW = (E, Wf) => Object.defineProperty(E.root.querySelector('.dt-list'), 'clientWidth', { configurable: true, get: Wf });
  test('data-table: dtCreate 폭 배분(dtPlan, docs/TEXT-FIT.md E3 E5 E7): 이름 몫을 지키고 칸 사이, 보조 열, 짧은 꼴 순으로 깎고, 안 들면 좁은 표 규칙(dt-nw), 크기 감시는 표 폭이 바뀐 때만', () => {
    const E = dtEnv();
    E.d.head.insertAdjacentHTML('beforeend', '<style>.dt-row{column-gap:24px;padding-left:12px;padding-right:12px}</style>');
    let roCb = null;
    E.w.ResizeObserver = function (cb) { roCb = cb; this.observe = () => {}; this.disconnect = () => {}; };
    const data = [{ id: 'a', nm: '가'.repeat(30), ct: '나'.repeat(20), cu: '발주처 가나다' }];
    const t = E.w.dtCreate({ root: E.root, label: '배분 시험', rows: () => data, id: (r) => r.id, cols: [
      { key: 'nm', label: '이름', w: { fr: 2 }, grow: true, text: (r) => r.nm },
      { key: 'ct', label: '계약', w: { fr: 1 }, kind: 'name', narrow: 'hide', text: (r) => r.ct },
      { key: 'cu', label: '발주처', w: { fr: 1 }, text: (r) => r.cu },
      { key: 'pe', label: '기간', w: 'fit', narrow: 'hide', fit: { sample: '0'.repeat(14), shortSample: '0'.repeat(9) }, text: () => '', short: () => '1'.repeat(9) },
      { key: 'act', label: '', w: '140px', end: true },
    ] });
    t.render();
    const l = () => E.root.querySelector('.dt-list');
    const st = () => [vars(E)[0], vars(E)[1], l().classList.contains('dt-nw'), l().style.getPropertyValue('--dt-gap'), l().classList.contains('dt-sh-pe')];
    //  잰 폭: 이름 301(바닥 101, 몫 162 = 101 x 1.6), 계약(이름 열) 201(바닥 101, 몫 162), 발주처 71(최소 64), 기간 141(짧은 꼴 91), 동작 140, 여백 24
    let W = 900; setW(E, () => W); t.remeasure();
    //  넉넉: 칸 사이 24 x 4 + 여백 24 + 162 + 162 + 71 + 141 + 140 = 796. 남는 104 를 이름 열이 fr 비율로(계약 1/3 = 34, 제 내용 201 까지), 나머지는 과제 열 fr
    assert.deepStrictEqual(st(), ['minmax(162px, 2fr) 196px 71px 141px 140px', 'minmax(0px, 2fr) 71px 140px', false, '', false], '넉넉할 때 배분이 다르다');
    W = 760; t.remeasure();   //  ① 칸 사이 12px(748), 남는 12 의 1/3 = 4
    assert.deepStrictEqual(st(), ['minmax(162px, 2fr) 166px 71px 141px 140px', 'minmax(0px, 2fr) 71px 140px', false, '12px', false], '첫 단계(칸 사이 12px)가 아니다');
    W = 745; t.remeasure();   //  ② 보조 열 최소(발주처 64, 741)
    assert.deepStrictEqual(st(), ['minmax(162px, 2fr) 163px 64px 141px 140px', 'minmax(0px, 2fr) 71px 140px', false, '12px', false], '둘째 단계(보조 열 최소)가 아니다');
    W = 700; t.remeasure();   //  ③ 짧은 꼴(기간 91, 691)
    assert.deepStrictEqual(st(), ['minmax(162px, 2fr) 165px 64px 91px 140px', 'minmax(0px, 2fr) 71px 140px', false, '12px', true], '셋째 단계(짧은 꼴)가 아니다');
    //  ④ 680 이상이지만 이름 몫이 안 든다(E7): 좁은 표 규칙. 계약과 기간은 숨고(펼침으로) 이름 열이 남는 폭을 받는다. 넓은 템플릿은 배분 없는 기본
    W = 685; t.remeasure();
    assert.deepStrictEqual(st(), ['minmax(101px, 2fr) 201px 71px 141px 140px', 'minmax(162px, 2fr) 71px 140px', true, '12px', false], '이름 몫이 안 드는데 좁은 표 규칙(dt-nw)으로 가지 않았다');
    //  680 미만(컨테이너 쿼리가 좁은 표): 표시는 붙이지 않는다. 몫(421)도 보조 최소(414)도 안 들면 이름 바닥(353)
    W = 400; t.remeasure();
    assert.deepStrictEqual(st(), ['minmax(101px, 2fr) 201px 71px 141px 140px', 'minmax(101px, 2fr) 64px 140px', false, '12px', false], '좁은 표에서 이름 바닥까지 깎는 배분이 다르다');
    //  360 미만은 배분 없이 CSS 기본(아주 좁은 창)
    W = 300; t.remeasure();
    assert.deepStrictEqual(st(), ['minmax(101px, 2fr) 201px 71px 141px 140px', 'minmax(0px, 2fr) 71px 140px', false, '', false], '아주 좁은 창에 배분이 남았다');
    //  크기 감시: 표 폭이 그대로면(높이만 바뀜, 마우스 올림, 펼침 등) 다시 정하지 않는다
    W = 900; t.remeasure();
    const T0 = vars(E)[0];
    t.state.w.cu = 70;   // 다시 정하면 드러나는 표시(손 폭)
    roCb();
    assert.strictEqual(vars(E)[0], T0, '표 폭이 그대로인데 크기 감시가 템플릿을 다시 정했다(마우스 올림에 출렁인다)');
    W = 910; roCb();
    assert.ok(/ 70px /.test(vars(E)[0]), '표 폭이 바뀌었는데 크기 감시가 다시 정하지 않았다: ' + vars(E)[0]);
    //  짧은 꼴 칸은 긴 꼴과 짧은 꼴을 둘 다 그리고 규칙은 열 키마다 한 번
    const pe = E.root.querySelector('.dt-r .dt-sc-pe');
    assert.ok(pe && pe.querySelector('.dt-sf') && pe.querySelector('.dt-ss').textContent === '1'.repeat(9), '짧은 꼴 칸에 긴 꼴과 짧은 꼴이 다 없다');
    assert.ok(E.d.getElementById('dtDyn').textContent.includes('.dt-sh-pe .dt-sc-pe .dt-sf{display:none}.dt-sh-pe .dt-sc-pe .dt-ss{display:inline}'), '짧은 꼴 규칙이 없다');
  });
  test('data-table: dtCreate sortable 스위치(기본 끔: 열에 sort 가 있어도 정렬 머리, aria-sort, ▲ 자리 없음)', () => {
    const E = dtEnv(); const { t } = mk(E, { o: { sortable: undefined } });
    t.render();
    assert.ok(!E.root.querySelector('.sort-h') && !E.root.querySelector('[aria-sort]'), 'sortable 을 켜지 않았는데 정렬 머리가 있다');
    //  머리 재기에서 ▲ 자리를 뺀다: 좁을 때 상태 = max(점 12.4, 머리 '상태' 20.4) = 21
    assert.strictEqual(vars(E)[1], 'minmax(0px, 1.7fr) 21px 60px', '정렬을 끈 표의 머리 폭에 ▲ 자리가 들어갔다');
    E.root.querySelector('.dt-h [role="columnheader"]').click();
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], '정렬을 끈 표의 머리 누름이 정렬했다');
    //  앱: 켠 표는 과제 추가, 관심 과제 추가, 관리 목록, 주간보고 목록. 내 과제와 공식 과제로 연결은 끔
    for (const fn of ['caAddTable', 'caWatchTable', 'offTable'])   // awTable 은 F23 에서 걷었다
    assert.match(extractFunction(allSrc, fn), /sortable: true/, fn + ' 에 정렬이 켜지지 않았다');
    for (const fn of ['catTable', 'rlTable']) assert.ok(!/sortable/.test(extractFunction(allSrc, fn)), fn + ' 에 정렬이 켜졌다');
    //  내 과제, 공식 과제로 연결은 흡수 열이 이름 열(기본)이라 상한 옵션 없이 남는 폭을 받는다(docs/TEXT-FIT.md E5)
    for (const fn of ['catTable', 'rlTable']) assert.ok(!/growMax|kind: '/.test(extractFunction(allSrc, fn)), fn + ' 의 흡수 열이 이름 열이 아니거나 상한이 걸렸다');
  });

  test('data-table: 본문 세로선(vlines) 기능이 없다(옵션, setVlines, 근처 잡기)', () => {
    const src = extractFunction(allSrc, 'dtCreate');
    assert.ok(!/vlines|setVlines|nearAt|S\.vl|dt-near/.test(src) && !/dt-vlines|dt-near/.test(extractFunction(allSrc, 'dtDetach')), '세로선 코드가 남았다');
    const E = dtEnv(); const { t } = mk(E, { o: { vlines: true } });
    t.render();
    assert.strictEqual(t.setVlines, undefined, 'setVlines 가 남았다');
    assert.ok(!E.root.classList.contains('dt-vlines') && !E.root.querySelector('.dt-list').style.getPropertyValue('--dt-vl-img'), 'vlines 옵션이 아직 세로선을 그린다');
    //  본문 줄을 눌러도 끌기가 시작되지 않는다(경계 손잡이만)
    ev(E, E.root.querySelector('.dt-r[data-id="a"] .dt-c'), 'pointerdown', { clientX: 10 });
    assert.ok(!E.root.querySelector('.dt-guide'), '본문 줄 누름이 끌기를 시작했다');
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
    const t2 = E2.w.dtCreate(Object.assign({}, { root: E2.root, sortable: true, rows: () => m2.data, id: (r) => r.id, group: { of: (r) => r.sec, head: (k) => k, flat: ['pe'] },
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

  //  상한 있는 흡수 열은 이름이 아닌 흡수 열(kind 'text')에서만 생긴다(docs/TEXT-FIT.md E5). 끌기 규칙은 그 열로 본다
  const capCols = () => { const c = mkCols(); c[0] = Object.assign({}, c[0], { kind: 'text' }); return c; };
  test('data-table: dtCreate 경계 끌기(왼쪽 +d 오른쪽 -d, 상한 있는 흡수 열은 px, 최소, 점만), 두 번 클릭 되돌림, reset', () => {
    const E = dtEnv(); const { t } = mk(E, { o: { cols: capCols() } });
    t.render();
    const W0 = [300, 150, 83, 101, 60];
    const setW = () => [...E.root.querySelector('.dt-h').children].forEach((c, i) => { c.__w = W0[i]; });
    setW();
    const rz = (i) => E.root.querySelector(`.dt-rz[data-rz="${i}"]`);
    assert.deepStrictEqual([...E.root.querySelectorAll('.dt-rz')].map((x) => x.dataset.rz), ['0', '1', '2'], '끌 수 있는 경계가 다르다(고정 px 동작 열 옆에는 없다)');
    //  좁은 창에서 숨는 열(발주처 narrow hide, 상태 tiny hide)과 맞닿은 경계선은 같이 숨는다(남은 열 끝, 동작 칸 옆에 선이 남지 않게)
    assert.deepStrictEqual([...E.root.querySelectorAll('.dt-rz')].map((x) => [x.classList.contains('dt-nh'), x.classList.contains('dt-th')]),
      [[true, false], [true, true], [true, true]], '숨는 열과 맞닿은 경계선이 좁은 창에서 남는다');
    const drag = (i, dx) => { ev(E, rz(i), 'pointerdown', { clientX: 500 }); assert.ok(E.root.querySelector('.dt-guide'), '끄는 동안 안내선이 없다'); ev(E, E.d, 'pointermove', { clientX: 500 + dx, buttons: 1 }); ev(E, E.d, 'pointerup', { clientX: 500 + dx }); };
    //  발주처 | 상태 를 왼쪽으로 40: 발주처 150 → 110, 상태 83 → 123, 다른 열 그대로
    drag(1, -40);
    const D = 'minmax(101px, 340px) 51px 83px 101px minmax(60px, 1fr)';
    assert.strictEqual(vars(E)[0], 'minmax(101px, 340px) 110px 123px 101px minmax(60px, 1fr)', '두 열만 바뀌지 않았다: ' + vars(E)[0]);
    assert.ok(!E.root.querySelector('.dt-guide') && !E.d.body.classList.contains('dt-resizing'), '끝낸 뒤 안내선이나 끄는 중 표시가 남았다');
    assert.strictEqual(vars(E)[1], 'minmax(0px, 340px) 31px minmax(60px, 1fr)', '좁은 창 템플릿이 손 폭을 썼다');
    //  오른쪽 끝까지: 상태는 점 폭(머리 글자 31)에서 멈추고 점만(dt-dot-st)
    drag(1, 1000);
    assert.strictEqual(vars(E)[0], 'minmax(101px, 340px) 202px 31px 101px minmax(60px, 1fr)', '상태 최소(점 폭)에서 멈추지 않았다: ' + vars(E)[0]);
    assert.ok(E.root.querySelector('.dt-list').classList.contains('dt-dot-st'), '내용 폭보다 좁은 상태 칸이 점만이 아니다');
    //  두 번 클릭: 그 두 열만 원래대로(점만도 풀린다)
    ev(E, rz(1), 'dblclick');
    assert.strictEqual(vars(E)[0], D, '두 번 클릭이 되돌리지 않았다');
    assert.ok(!E.root.querySelector('.dt-list').classList.contains('dt-dot-st'));
    //  흡수 열 | 발주처: 흡수 열에 상한이 있어 흡수 열도 px 로 박는다(남는 폭은 동작 칸 트랙이 받는다).
    //  왼쪽 끝까지는 흡수 열 최소(이름 바닥 101)에서 멈춘다(300 - 101 = 199 만큼)
    drag(0, -1000);
    assert.strictEqual(vars(E)[0], '101px 349px 83px 101px minmax(60px, 1fr)', '흡수 열 최소(growMin)에서 멈추지 않았거나 흡수 열을 px 로 박지 않았다: ' + vars(E)[0]);
    //  기간 | 상태 경계(내용 폭 둘): 기간 최소는 글자 열 규칙 min(내용 101, max(머리 31 + 16, 64)) = 64
    drag(2, 1000);
    assert.strictEqual(vars(E)[0], '101px 349px 120px 64px minmax(60px, 1fr)', '내용 폭 열 최소가 다르다: ' + vars(E)[0]);
    //  정렬과 거르기는 손 폭을 지킨다, reset 은 손 폭, 정렬, 접힘을 지운다
    sortBtn(E, 'nm').click(); E.root.querySelector('.dt-g[data-g="A"]').click();
    assert.strictEqual(vars(E)[0], '101px 349px 120px 64px minmax(60px, 1fr)', '정렬이 손 폭을 지웠다');
    ev(E, rz(0), 'dblclick');
    assert.strictEqual(vars(E)[0], 'minmax(101px, 340px) 51px 120px 64px minmax(60px, 1fr)', '흡수 열 경계 두 번 클릭이 두 열을 되돌리지 않았다');
    t.reset(); t.render();
    assert.strictEqual(vars(E)[0], D, 'reset 이 손 폭을 지우지 않았다');
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], 'reset 이 정렬이나 접힘을 지우지 않았다');
    //  부르는 쪽이 준 접힘 집합은 reset 이 지우지 않는다(과제 추가 창의 caCollapsed 는 세션 동안 남는다)
    const E2 = dtEnv(); const fold = new Set(['B']);
    const m2 = mk(E2, { o: { group: { of: (r) => r.sec, head: (k) => k, fold } } });
    m2.t.render(); m2.t.reset(); m2.t.render();
    assert.deepStrictEqual(ids(E2), ['a', 'b'], '부르는 쪽 접힘 집합을 reset 이 지웠다');
    //  이름 열(흡수 열 기본)은 상한이 없어 fr 로 남고 상대 열만 px(최소는 이름 바닥 101: 300 - 101 = 199)
    const E3 = dtEnv(); const m3 = mk(E3); m3.t.render();
    [...E3.root.querySelector('.dt-h').children].forEach((c, i) => { c.__w = W0[i]; });
    ev(E3, E3.root.querySelector('.dt-rz[data-rz="0"]'), 'pointerdown', { clientX: 500 }); ev(E3, E3.d, 'pointermove', { clientX: -500, buttons: 1 }); ev(E3, E3.d, 'pointerup', { clientX: -500 });
    assert.strictEqual(vars(E3)[0], 'minmax(101px, 1.7fr) 349px 83px 101px 60px', '상한 없는 흡수 열을 px 로 박았거나 최소에서 멈추지 않았다: ' + vars(E3)[0]);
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
    assert.match(allSrc, /\.dt-c\.ca-act,\.dt-c\.rl-c-to\{overflow:visible\}/, '단추 칸이 overflow:hidden 이라 포커스 테두리가 잘린다');
    const rl = extractFunction(allSrc, 'rlTable');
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
  test('data-table 2차: dtCreate 새 옵션(headAttrs, group.cls 함수, group.noFold, 열 attrs, view 와 onSort, rowHtml)', () => {
    const E = dtEnv(); const sorts = [];
    const data = ROWS();
    const t = E.w.dtCreate({ root: E.root, label: '둘째 판', headAttrs: 'id="hh"', rows: () => data, id: (r) => r.id,
      group: { of: (r) => r.sec, head: (k, n) => k + n, noFold: true, cls: (k) => 'g-' + k },
      cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm, sort: 'text', attrs: (r) => `data-x="${r.id}"` }] });
    t.render();
    assert.ok(E.d.getElementById('hh') && E.d.getElementById('hh').classList.contains('dt-h'), 'headAttrs 가 머리 줄에 붙지 않았다');
    const g = E.root.querySelector('.dt-g[data-g="A"]');
    assert.ok(g.classList.contains('g-A') && E.root.querySelector('.dt-g[data-g="B"]').classList.contains('g-B'), 'group.cls 함수가 키마다 클래스를 주지 않는다');
    assert.ok(!g.hasAttribute('tabindex') && !g.querySelector('.dt-car') && !g.hasAttribute('aria-expanded') && g.textContent === 'A2', '접지 않는 묶음 머리에 ▾ 나 Tab 이 있다');
    g.click(); g.dispatchEvent(new E.w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    assert.deepStrictEqual(ids(E), ['a', 'b', 'c', 'd', 'e', 'f'], '접지 않는 묶음 머리가 줄을 숨겼다');
    assert.strictEqual(E.root.querySelector('.dt-r[data-id="c"] .dt-c').dataset.x, 'c', '열 attrs 가 칸에 붙지 않았다');
    assert.ok(t.rowHtml(data[0]).startsWith('<div class="dt-row dt-r"') && t.rowHtml(data[0]).includes('data-id="a"'), 'rowHtml 이 줄 html 이 아니다');
    //  view: 정렬한 전체에서 자른다(쪽 나누기). onSort 는 다시 그리기 전에 불린다
    const E2 = dtEnv(); let page = 0;
    const t2 = E2.w.dtCreate({ root: E2.root, sortable: true, rows: () => ROWS(), id: (r) => r.id, view: (rs) => rs.slice(page * 2, page * 2 + 2), onSort: (k, d) => { sorts.push(k + ':' + d); page = 0; },
      cols: [{ key: 'nm', label: '이름', w: { fr: 1 }, grow: true, text: (r) => r.nm, sort: 'text' }] });
    t2.render();
    assert.deepStrictEqual(ids(E2), ['a', 'b'], 'view 가 그릴 줄을 자르지 않았다');
    page = 1; t2.render();
    assert.deepStrictEqual(ids(E2), ['c', 'd']);
    sortBtn(E2, 'nm').click();
    assert.deepStrictEqual(sorts, ['nm:asc'], 'onSort 가 불리지 않았다');
    assert.deepStrictEqual(ids(E2), ['b', 'd'], '정렬을 쪽 안에서만 했다(전체를 정렬한 뒤 잘라야 한다)');
  });
}
