// 이름 잘림 원칙과 공용 표 폭 규칙(docs/TEXT-FIT.md, 2026-12-11).
//
// 이 파일이 지키는 것:
//   (a) 정적, 이름 칸: 이름류 선택자(아래 NAME_SEL)에 한 줄 말줄임(white-space:nowrap 과 text-overflow:ellipsis)이 다시 붙지 않는다.
//       한 줄 말줄임 규칙 가운데 이름처럼 보이는 선택자(-nm, -name, .nm, title, who)는 보조 정보 허용 목록(AUX_OK)에 있어야 한다.
//   (b) 공용 표 엔진 E1 ~ E7: 이름 열 표시(dt-name, dt-l2), 상한(보조 열만 160), 깎는 순서(dtPlan), 이름 바닥(한글 10자),
//       남는 폭(이름 열, 끝 빈 트랙 없음), 머리 title, 좁은 표 규칙(dt-nw). 순수 함수(dtPlan)와 jsdom(dtCreate) 둘 다.
//   (c) 화면 S1 ~ S8 의 정적 계약(과제 추가 창 폭과 계약명, 계약기간 짧은 꼴, 관리 공식 과제 상세 칸 비율, 근태 머리 title,
//       과제 탭 이름 title, 사람 고르기 title, 머리글과 프리셋, 알림, 발주처 관리 title), 원칙 5(단추가 글자로 바뀌어도 칸 높이).
//   (d) 변이: 검사 함수마다 앱 원본을 되돌린 소스에서 같은 검사가 실패한다.
//
// ★ jsdom 에는 레이아웃이 없다. 재는 칸의 폭은 글자 수 x 10px 대역이다(data-table 시험과 같다). 실제 픽셀, 줄 수, 줄 높이는
//   실위젯 루프 tests/loop-text-fit.mjs 가 본다.
import { test, skip, assert, loadAppSource, extractFunction, importOptional, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

function mutate(from, to, base = app) {
  const out = base.split(from).join(to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${from.slice(0, 80)}`);
  return out;
}
const throwsBy = (fn, re) => assert.throws(fn, re);
function constLine(src, name) {
  const m = new RegExp('^const ' + name + '\\s*=.*$', 'm').exec(src);
  if (!m) throw new Error(`const ${name} 선언을 찾지 못함`);
  return m[0];
}
function escDecl(src) {
  const a = src.indexOf('const esc = ');
  const b = a < 0 ? -1 : src.indexOf('));', a);
  if (a < 0 || b < 0) throw new Error('esc 선언을 찾지 못함');
  return src.slice(a, b + 3);
}
//  앱의 CSS 규칙 전부 [{ sel(쉼표로 가른 하나), body }]. 주석은 뺀다
function cssRules(src) {
  const css = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) m[1].split(',').forEach((s) => out.push({ sel: s.trim().replace(/\s+/g, ' '), body: m[2] }));
  return out;
}
const oneLine = (b) => /white-space:\s*nowrap/.test(b) && /text-overflow:\s*ellipsis/.test(b);

/* ── (a) 이름 칸 정적 검사 ─────────────────────────────────────────────── */
//  이름류 칸(원칙 1). 규칙이 있어야 하고, 이 선택자로 끝나는 어떤 규칙에도 한 줄 말줄임이 없어야 한다
const NAME_SEL = [
  '.cat-nm',                 // 과제명(내 과제, 과제 추가 창, 근태 체크 목록). 두 줄 + 앞…끝(catFitName)
  '.dt-l2',                  // 공용 표 이름 열 글자(계약명, 통상명칭, 표시 이름 등)
  '.dt-r > .dt-c.dt-name',   // 공용 표 이름 열 칸
  '.off-nm',                 // 관리 공식 과제 통상명칭 칸(S3)
  '.rl-nm span', '.rlp-nm',  // 공식 과제로 연결, 연결 과제 고르기(S4)
  '.at-bn',                  // 근태 편집 블록 머리(S5)
  '.pc-wpn', '.pc-dl-nm', '.ta-pj-nm',   // 과제 탭 주간 표, 그날 목록 묶음 머리, 밀린 할 일 묶음 머리(S6)
  '.pk-line', '.pk-line > b', '.pcm-nm', '.pv-who h2',   // 사람 이름(S7)
];
//  한 줄 말줄임을 써도 되는 이름 비슷한 선택자(보조 정보, docs/TEXT-FIT.md 4절 대상 밖과 S8). 잘리면 title 이 있다
const AUX_OK = [
  '.fb-btn .pv .nm', '.fb-opt .nm',   // 상단 보기 거르기 단추와 목록(밀도, 고르기 목록에 전체)
  '.loc-opt .nm',                     // 회의실 추천
  '.cust-row .cust-nm',               // 발주처, 회의실 관리(S8, title)
  '.rl-picked-nm',                    // 연결 칸에 고른 공식 과제 배지(배지 title)
  '.pk-nm',                           // 조직 이름(S7 소속, title)
  '.nb-title',                        // 알림 제목(S8, title)
  '.pcm-title',                       // 직급(S7, title)
  '.scr-title', '.title-btn',         // 화면 제목
  '.ah-who',                          // 관리 창 머리의 계정 줄
  '.rptm-it .nm',                     // 월간 취합 과제 줄(보조)
  '.chip.chip-timed .ctitle', '.chip-bar .ctitle',   // 달력 칩(밀도가 본성, 칩 title 과 날짜 패널에 전체)
];
function nameCellRules(src) {
  const rs = cssRules(src);
  for (const s of NAME_SEL) {
    assert.ok(rs.some((r) => r.sel === s), `이름 칸 규칙 ${s} 이 없다`);
    const bad = rs.filter((r) => (r.sel === s || r.sel.endsWith(' ' + s)) && oneLine(r.body));
    assert.deepStrictEqual(bad.map((r) => r.sel), [], `이름 칸 ${s} 에 한 줄 말줄임(nowrap, ellipsis)이 붙었다`);
  }
  const nameish = /(-nm|-name|\.nm|title|-who|\bh2)\b/;
  const extra = [...new Set(rs.filter((r) => oneLine(r.body) && nameish.test(r.sel) && !AUX_OK.includes(r.sel)).map((r) => r.sel))];
  assert.deepStrictEqual(extra, [], '이름 같은 선택자에 한 줄 말줄임이 새로 붙었다(보조 정보면 AUX_OK 에 이유와 함께 더한다)');
}
test('text-fit (a): 이름 칸 선택자에 한 줄 말줄임이 없고, 이름 같은 한 줄 말줄임은 보조 정보 허용 목록에만 있다', () => nameCellRules(app));
test('text-fit (a) 변이: 근태 머리 .at-bn 을 한 줄 말줄임으로 되돌리면 실패', () => {
  const r = cssRules(app).find((x) => x.sel === '.at-bn');
  throwsBy(() => nameCellRules(mutate('.at-bn{' + r.body + '}', '.at-bn{font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}')), /\.at-bn 에 한 줄 말줄임/);
});
test('text-fit (a) 변이: 참여자 고르기 이름(.pcm-row.pick .pcm-nm)에 한 줄 말줄임을 다시 붙이면 실패', () => {
  throwsBy(() => nameCellRules(mutate('.pcm-row.pick .pcm-nm{overflow-wrap:anywhere}', '.pcm-row.pick .pcm-nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}')), /\.pcm-nm 에 한 줄 말줄임/);
});
test('text-fit (a) 변이: 허용 목록에 없는 이름 선택자(.zz-nm)에 한 줄 말줄임을 새로 쓰면 실패', () => {
  throwsBy(() => nameCellRules(mutate('.dt-ss{display:none}', '.dt-ss{display:none}\n.zz-nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}')), /AUX_OK/);
});

/* ── (b) 공용 표 엔진 E1 ~ E7 ───────────────────────────────────────────── */
//  dtPlan 을 원본(또는 변이본)에서 꺼낸다
function planOf(src) {
  return new Function(['DT_GAP_TIGHT', 'DT_NARROW'].map((k) => constLine(src, k)).join('\n') + '\n' + extractFunction(src, 'dtPlan') + '\nreturn dtPlan;')();
}
//  시험 표: 이름 몫 162, 바닥 101(한글 10자 x 10 + 올림), 보조 열 최소 64, 짧은 꼴 91, 칸 사이 24, 여백 24
const PC = () => [
  { key: 'nm', t: 'recv', floor: 101, want: 162, fr: 2 },
  { key: 'ct', t: 'cap', w: 201, floor: 101, want: 162, fr: 1, hide: true },
  { key: 'cu', t: 'aux', w: 71, min: 64 },
  { key: 'pe', t: 'prot', w: 141, sw: 91, hide: true },
  { key: 'st', t: 'prot', w: 83, nt: 31 },
  { key: 'act', t: 'fixed', w: 100 },
];
//  넓은 표 합: 24 + 24 x 5 + 162 + 162 + 71 + 141 + 83 + 100 = 863
function planOrder(src) {
  const plan = planOf(src), P = (W) => plan({ W, pad: 24, gap: 24, cols: PC() });
  const sig = (r) => [r.narrow, r.gap, r.aux, r.short, r.keys.join(' ')].join('|');
  //  넉넉: 아무것도 깎지 않고 남는 폭은 이름 열(계약 1/3, 제 내용 201 까지)
  let r = P(1000);
  assert.strictEqual(sig(r), 'false|24|false|false|nm ct cu pe st act', 'E3: 넉넉한데 깎았다');
  assert.deepStrictEqual([r.lo.nm, r.px.ct, r.px.cu, r.px.pe], [162, 201, 71, 141], 'E5: 남는 폭이 이름 열로 가지 않았다');
  //  ① 칸 사이 12(803) ② 보조 열 최소(796) ③ 짧은 꼴(746). 이름 몫은 끝까지 162
  assert.strictEqual(sig(P(810)), 'false|12|false|false|nm ct cu pe st act', 'E3 첫 단계가 칸 사이 12px 가 아니다');
  assert.strictEqual(sig(P(800)), 'false|12|true|false|nm ct cu pe st act', 'E3 둘째 단계가 보조 열 최소가 아니다');
  r = P(750);
  assert.strictEqual(sig(r), 'false|12|true|true|nm ct cu pe st act', 'E3 셋째 단계가 짧은 꼴이 아니다');
  assert.deepStrictEqual([r.lo.nm, r.px.ct, r.px.cu, r.px.pe], [162, 163, 64, 91], 'E3: 깎은 폭이 다르다(이름 몫은 그대로여야 한다)');
  //  ④ E7: 680 이상인데 이름 몫이 안 들면(745) 좁은 표: 숨는 열(계약, 기간)을 빼고 상태는 점만. 이름 열이 남는 폭을 받는다
  r = P(745);
  assert.strictEqual(sig(r), 'true|12|false|false|nm cu st act', 'E7: 이름 몫이 안 드는데 좁은 표 규칙으로 가지 않았다');
  assert.deepStrictEqual([r.lo.nm, r.px.cu, r.px.st], [162, 71, 31], 'E7: 좁은 표 배분이 다르다');
  //  ⑤ 좁은 표에서 몫도 안 되면 이름 바닥(E4): 24 + 36 + 101 + 64 + 31 + 100 = 356
  r = P(360);
  assert.ok(r.narrow && r.lo.nm === 101 && r.px.cu === 64, 'E4: 좁은 표에서 이름 바닥까지 깎지 않았다: ' + JSON.stringify(r));
  //  그 아래는 이름 열만 같은 비율로(가로 스크롤 대신)
  r = P(340);
  assert.strictEqual(r.lo.nm, 85, '바닥 아래 배분이 다르다');
  //  680 미만이면 처음부터 좁은 표
  assert.ok(P(679).narrow, '680 미만인데 넓은 표 배분을 했다');
}
test('text-fit (b) E3 E4 E5 E7: dtPlan 이 이름 몫을 지키고 칸 사이, 보조 열, 짧은 꼴 순으로 깎고, 그래도 안 들면 좁은 표에서 이름 바닥까지', () => planOrder(app));
test('text-fit (b) 변이 E3: 짧은 꼴을 보조 열 최소보다 먼저 쓰면 실패', () => {
  throwsBy(() => planOrder(mutate("    { gap: T, aux: true, short: false, nm: 'want', narrow },\n    { gap: T, aux: true, short: true, nm: 'want', narrow },",
    "    { gap: T, aux: false, short: true, nm: 'want', narrow },\n    { gap: T, aux: true, short: true, nm: 'want', narrow },")), /둘째 단계/);
});
test('text-fit (b) 변이 E7: 넓은 표에서 맞지 않아도 마지막 단계로 버티면(좁은 표 규칙 없음) 실패', () => {
  throwsBy(() => planOrder(mutate('  if(p.W >= DT_NARROW) s = steps(false).find(x => need(cs, x) <= p.W) || null;', '  if(p.W >= DT_NARROW) s = steps(false).find(x => need(cs, x) <= p.W) || steps(false)[3];')), /E7/);
});
test('text-fit (b) 변이 E5: 남는 폭을 이름 열에 주지 않으면 실패', () => {
  throwsBy(() => planOrder(mutate('lo[c.key] + Math.floor(extra * (c.fr || 1) / (fr || 1))', 'lo[c.key]')), /E5/);
});
test('text-fit (b) 변이 E4: 좁은 표에 이름 바닥 단계가 없으면 실패', () => {
  throwsBy(() => planOrder(mutate("  ].concat(narrow ? [{ gap: T, aux: true, short: true, nm: 'floor', narrow }] : []);", '  ];')), /E4|바닥/);
});

//  정적 계약(엔진 코드): 바닥 견본 한글 10자, 이름 몫 1.6, 칸 사이 12, 경계 680, 좁은 표 CSS 가 @container 와 같은 규칙
function engineStatic(src) {
  assert.match(src, /^const DT_NAME_FLOOR = '[가-힣]{10}';/m, 'E4: 이름 바닥 견본이 한글 10자가 아니다');
  assert.match(src, /^const DT_NAME_WANT = 1\.6;/m, '이름 몫(한글 16자)이 아니다');
  const dc = extractFunction(src, 'dtCreate');
  assert.ok(dc.includes("const isName = c => c.kind === 'name' || (!!c.grow && c.kind == null);"), 'E1: 흡수 열의 기본이 이름 열이 아니다');
  assert.ok(dc.includes("(isName(c) ? ' dt-name' : '')"), 'E1: 이름 열 칸에 dt-name 이 붙지 않는다');
  assert.ok(dc.includes("(isName(c) ? Infinity : DT_FIT_MAX)"), 'E2: 이름 열에 내용 폭 상한이 걸린다');
  assert.ok(dc.includes("const capOf = c => (c.grow && !isName(c) && isFinite(growMax)) ? growMax : Infinity;"), 'E5: 이름 열에 흡수 열 상한이 걸린다');
  assert.ok(dc.includes("list.classList.toggle('dt-nw', !!(P && P.narrow && P.W >= DT_NARROW));"), 'E7: 좁은 표 표시(dt-nw)를 붙이지 않는다');
  assert.ok(/\$\{c\.label \? ` title="\$\{esc\(c\.label\)\}"` : ''\}/.test(dc), 'E6: 머리 칸에 라벨 title 이 없다');
  const rs = cssRules(src), body = (s) => (rs.find((r) => r.sel === s) || { body: '' }).body;
  assert.ok(/white-space:normal/.test(body('.dt-r > .dt-c.dt-name')) && /word-break:keep-all/.test(body('.dt-r > .dt-c.dt-name')), 'E1: 이름 열 칸이 줄을 바꾸지 않는다');
  assert.ok(/-webkit-line-clamp:2/.test(body('.dt-l2')), 'E1: 이름 열 글자가 두 줄 맞춤이 아니다');
  //  E7 좁은 표 표시는 @container (max-width:679px) 의 공용 표 규칙을 다 따라 한다
  const cq = /@container \(max-width:679px\)\{([^@]*?)\n\}/.exec(src);
  assert.ok(cq, '공용 표 680px 미만 규칙을 찾지 못했다');
  for (const m of cq[1].matchAll(/^\s*(\.[^{]+)\{([^}]*)\}/gm)) {
    if (m[1].trim() === '.dt-list') continue;   // 칸 사이는 JS 가 싣는다
    const sel = '.dt-list.dt-nw ' + m[1].trim();
    assert.ok(rs.some((r) => r.sel === sel && r.body === m[2]), `E7: 좁은 표 표시에 ${m[1].trim()} 규칙이 없다`);
  }
}
test('text-fit (b) E1 E2 E4 E5 E6 E7: 엔진 정적 계약', () => engineStatic(app));
test('text-fit (b) 변이 E1: 이름 열 칸에 dt-name 을 빼면 실패', () => throwsBy(() => engineStatic(mutate("(isName(c) ? ' dt-name' : '') + ", '')), /E1/));
test('text-fit (b) 변이 E2: 이름 열에도 160 상한을 걸면 실패', () => throwsBy(() => engineStatic(mutate('(isName(c) ? Infinity : DT_FIT_MAX)', 'DT_FIT_MAX')), /E2/));
test('text-fit (b) 변이 E6: 머리 title 을 빼면 실패', () => throwsBy(() => engineStatic(mutate("${c.label ? ` title=\"${esc(c.label)}\"` : ''}", '')), /E6/));
test('text-fit (b) 변이 E7: 좁은 표 표시의 열 숨김 규칙을 빼면 실패', () => throwsBy(() => engineStatic(mutate('.dt-list.dt-nw .dt-nh{display:none!important}\n', '')), /E7/));
test('text-fit (b) 변이 E4: 바닥 견본을 6자로 줄이면 실패', () => throwsBy(() => engineStatic(mutate("const DT_NAME_FLOOR = '가나다라마바사아자차';", "const DT_NAME_FLOOR = '가나다라마바';")), /E4/));

//  jsdom: 실제 dtCreate 가 이름 열을 그리고, 머리 title, 상한, 끝 트랙, 짧은 꼴 칸을 만든다
function dtEnv(src) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="wrap"><div id="r"></div></div></body></html>', { runScripts: 'outside-only' });
  const w = dom.window;
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.isConnected && !this.closest('.hidden,[hidden]') ? this.parentElement : null; } });
  const orig = w.Element.prototype.getBoundingClientRect;
  w.Element.prototype.getBoundingClientRect = function () {
    if (!this.classList.contains('dt-meas-i')) return orig.call(this);
    const v = this.textContent.length * 10 + 0.4;
    return { width: v, height: 16, left: 0, top: 0, right: v, bottom: 16, x: 0, y: 0 };
  };
  w.eval([escDecl(src), ...['__dtMeas', 'DT_FIT_MAX', 'DT_GROW_MIN', 'DT_NAME_FLOOR', 'DT_NAME_WANT', 'DT_GAP_TIGHT', 'DT_NARROW', 'DT_KO', '__dtDot'].map((k) => constLine(src, k)),
    ...['dtFitWidth', 'dtDotRule', 'dtShortRule', 'dtPlan', 'dtDetach', 'dtCreate', 'sortNext', 'sortAria', 'sortHeadHtml'].map((f) => extractFunction(src, f)),
    'window.dtCreate = dtCreate;'].join('\n'));
  return { w, d: w.document, root: w.document.getElementById('r') };
}
function engineDom(src) {
  const E = dtEnv(src);
  const rows = [{ id: 'a', nm: '가나다라 업다운코스 분석', ct: '데마시아 북부 성벽 2단계 보강 설계 및 시공 감리 2026', cu: '가나 발주처' }];
  const t = E.w.dtCreate({ root: E.root, label: '시험', sortable: true, rows: () => rows, id: (r) => r.id, cols: [
    { key: 'nm', label: '과제', w: { fr: 1.7 }, grow: true, text: (r) => r.nm, sort: 'text' },
    { key: 'ct', label: '계약명', w: { fr: 1.1 }, kind: 'name', narrow: 'hide', text: (r) => r.ct },
    { key: 'cu', label: '발주처', w: { fr: 1 }, text: (r) => r.cu + ' '.repeat(0) + '가'.repeat(20) },
    { key: 'pe', label: '계약기간', w: 'fit', narrow: 'hide', fit: { sample: '0000-00-00 ~ 0000-00-00', shortSample: '00-00-00 ~ 00-00-00' }, text: () => '2026-01-02 ~ 2026-12-31', short: () => '26-01-02 ~ 12-31' },
    { key: 'act', label: '', w: '74px', end: true },
  ] });
  t.render();
  const l = E.root.querySelector('.dt-list'), a = E.root.querySelector('.dt-r');
  const cols = l.style.getPropertyValue('--dt-cols');
  //  E1: 이름 열 칸 둘(과제, 계약명)에 dt-name 과 두 줄 맞춤, 칸 title 은 전체 이름
  const nm = [...a.children].filter((c) => c.classList.contains('dt-name'));
  assert.deepStrictEqual(nm.map((c) => [c.title, !!c.querySelector('.dt-l2')]), [[rows[0].nm, true], [rows[0].ct, true]], 'E1: 이름 열 칸(dt-name, dt-l2, title)이 다르다');
  assert.ok(!a.children[2].classList.contains('dt-name'), 'E1: 보조 열(발주처)에 dt-name 이 붙었다');
  //  E2: 계약명(33자 331)은 상한 없음, 발주처(26자 261)는 160. E4 E5: 과제 열 하한은 이름 바닥 101, fr 로 남는 폭을 받고 끝 빈 트랙이 없다
  assert.strictEqual(cols, 'minmax(101px, 1.7fr) 331px 160px 160px 74px', 'E2 E4 E5: 열 템플릿이 다르다: ' + cols);
  //  E6: 머리 title
  assert.deepStrictEqual([...E.root.querySelector('.dt-h').children].map((c) => c.getAttribute('title')), ['과제', '계약명', '발주처', '계약기간', null], 'E6: 머리 title 이 다르다');
  //  E3: 짧은 꼴 칸
  const pe = a.children[3];
  assert.ok(pe.classList.contains('dt-sc-pe') && pe.querySelector('.dt-sf').textContent === '2026-01-02 ~ 2026-12-31' && pe.querySelector('.dt-ss').textContent === '26-01-02 ~ 12-31', 'E3: 짧은 꼴 칸이 다르다');
}
if (JSDOM) {
  test('text-fit (b) jsdom: dtCreate 가 이름 열(dt-name, dt-l2, title), 보조 열 상한, 이름 바닥, 끝 트랙 없음, 머리 title, 짧은 꼴 칸을 만든다', () => engineDom(app));
  test('text-fit (b) jsdom 변이 E5: 이름 열에도 흡수 열 상한을 걸면 실패', () => throwsBy(() => engineDom(mutate('(c.grow && !isName(c) && isFinite(growMax))', '(c.grow && isFinite(growMax))')), /E2 E4 E5/));
  test('text-fit (b) jsdom 변이 E1: 이름 열 글자를 두 줄 맞춤에 싸지 않으면 실패', () => throwsBy(() => engineDom(mutate('(isName(c) ? `<span class="dt-l2">${esc(t)}</span>` : esc(t))', 'esc(t)')), /E1/));
} else {
  skip('text-fit (b) jsdom: dtCreate 이름 열', SKIP_NO_JSDOM);
  skip('text-fit (b) jsdom 변이 E5', SKIP_NO_JSDOM);
  skip('text-fit (b) jsdom 변이 E1', SKIP_NO_JSDOM);
}

/* ── (c) 화면 S1 ~ S8, 원칙 5 ──────────────────────────────────────────── */
function screens(src) {
  const rs = cssRules(src), body = (s) => (rs.find((r) => r.sel === s) || { body: '' }).body;
  //  S1: 과제 추가 창 1100px, 계약명은 이름 열, 계약기간 짧은 꼴, 옛 부분 고침(칸 사이 16px, 계약명 상한 360px)은 엔진으로 옮겼다
  assert.match(body('#catAddModal .modal.wide'), /width:min\(1100px,96vw\)/, 'S1: 과제 추가 창 폭이 1100px 가 아니다');
  const ca = extractFunction(src, 'caAddTable');
  assert.ok(/key: 'ctr', label: '계약명', [^\n]*kind: 'name'/.test(ca) && !/fit: \{ max: 360 \}/.test(ca), 'S1: 계약명이 이름 열이 아니거나 고정 상한이 남았다');
  assert.ok(/key: 'per'[\s\S]*?short: c => offPeriodShort\(c\)/.test(ca), 'S1: 계약기간에 짧은 꼴이 없다');
  assert.ok(!rs.some((r) => r.sel.startsWith('#caList .dt-list')), 'S1: 과제 추가 표만의 칸 사이 규칙이 남았다(엔진이 정한다)');
  //  S2: 참여자 칸의 사람 이름은 자르지 않는다
  assert.ok(/white-space:nowrap/.test(body('.ca-hitn b')) && !/ellipsis/.test(body('.ca-hitn')) && /white-space:normal/.test(body('.dt-r > .dt-c.ca-c-mem')), 'S2: 관심 과제 추가 참여자 칸이 이름을 자른다');
  //  S3: 관리 공식 과제 상세 칸이 창 폭에 비례, 통상명칭은 두 줄 글자, 계약기간 짧은 꼴
  assert.match(body('#officialModal .off-split'), /grid-template-columns:minmax\(0,1fr\) clamp\(/, 'S3: 상세 칸이 고정 300px 다');
  const off = extractFunction(src, 'offTable');
  assert.ok(/cell: c => `<span class="dt-l2">\$\{esc\(c\.name\)\}/.test(off) && /short: c => offPeriodShort\(c\)/.test(off), 'S3: 통상명칭 두 줄이나 계약기간 짧은 꼴이 없다');
  //  S5: 근태 일간 머리는 title 이 늘 있다(표시 이름이 없으면 보이는 이름)
  assert.ok(src.includes("<span class=\"at-bn\"' + atIdentAttr(b.name, b.catId, lab) + '>"), 'S5: 근태 일간 블록 머리에 title 이 늘 있지 않다');
  //  S6: 그날 목록 묶음 머리와 밀린 할 일 묶음 머리 title
  assert.ok(src.includes('<span class="pc-dl-nm" title="\' + esc(catLabel(p)) + \'">') && src.includes('<span class="ta-pj-nm" title="${p.cat ? esc(catLabel(p.cat))'), 'S6: 과제 탭 묶음 머리에 title 이 없다');
  //  S7: 직급과 소속은 title, 직급만 말줄임
  assert.ok(src.includes("t.className = 'git-opt'; t.textContent = ' ' + r.title; t.title = r.title;") && src.includes("o.className = 'pk-org'; o.textContent = r.org; o.title = r.org;"), 'S7: 사람 고르기 직급, 소속에 title 이 없다');
  assert.ok(/text-overflow:ellipsis/.test(body('.pk-line > .git-opt')) && /white-space:normal/.test(body('.pk-line > b')), 'S7: 사람 고르기에서 이름 대신 직급이 줄어야 한다');
  assert.ok(src.includes('\'<span class="pcm-title" title="\' + esc(u.title) + \'">\''), 'S7: 참여자 직급에 title 이 없다');
  //  S8: 프리셋, 알림, 발주처 관리 title
  assert.ok(src.includes("if(n.title !== (l || '')) n.title = l || '';") && src.includes('\'<span class="nb-title" title="\' + esc(n.title || \'\') + \'">\'') && src.includes('<span class="cust-nm" title="${nm}">'), 'S8: 프리셋, 알림, 발주처 관리에 title 이 없다');
  //  원칙 5: [추가] 단추가 "✓ 내 과제" 글자로 바뀌어도 칸 높이는 단추 높이(보이지 않는 받침이 btn sm 과 같은 상자)
  const st = body('.ca-r > .ca-act::before'), bs = body('.btn.sm');
  assert.ok(/padding:4px 0/.test(st) && /border:1px solid transparent/.test(st) && /font-size:var\(--fs-body\)/.test(st) && /padding:4px 10px/.test(bs), '원칙 5: 동작 칸 받침이 단추(btn sm) 높이와 다르다');
}
test('text-fit (c) S1 ~ S8 정적 계약과 원칙 5(동작 칸 받침)', () => screens(app));
test('text-fit (c) 변이 S1: 창 폭을 900px 로 되돌리면 실패', () => throwsBy(() => screens(mutate('#catAddModal .modal.wide{width:min(1100px,96vw)}', '#catAddModal .modal.wide{width:min(900px,96vw)}')), /S1/));
test('text-fit (c) 변이 S5: 근태 머리 title 기본값을 빼면 실패', () => throwsBy(() => screens(mutate('atIdentAttr(b.name, b.catId, lab)', 'atIdentAttr(b.name, b.catId)')), /S5/));
test('text-fit (c) 변이 원칙 5: 동작 칸 받침을 빼면 실패', () => throwsBy(() => screens(mutate('.ca-r > .ca-act::before{', '.ca-r > .ca-act::after{')), /원칙 5/));
test('text-fit (c) 변이 S3: 상세 칸을 300px 로 되돌리면 실패', () => throwsBy(() => screens(mutate('grid-template-columns:minmax(0,1fr) clamp(240px,28%,340px)', 'grid-template-columns:minmax(0,1fr) 300px')), /S3/));

//  계약기간 짧은 꼴(D1)
test('text-fit (c) offPeriodShort: 같은 해는 끝을 월일만, 다른 해는 두 자리 해, 없으면 미정', () => {
  const offTrim = (v) => String(v == null ? '' : v).trim();
  const f = new Function('offTrim', extractFunction(app, 'offDate') + '\n' + extractFunction(app, 'offPeriodShort') + '\nreturn offPeriodShort;')(offTrim);
  assert.strictEqual(f({ startDate: '2026-01-02', endDate: '2026-12-31' }), '26-01-02 ~ 12-31');
  assert.strictEqual(f({ startDate: '2026-01-02 00:00:00', endDate: '2027-03-31' }), '26-01-02 ~ 27-03-31');
  assert.strictEqual(f({ startDate: '2026-01-02', endDate: '' }), '26-01-02 ~ 미정');
  assert.strictEqual(f({ startDate: '', endDate: '' }), '');
});
