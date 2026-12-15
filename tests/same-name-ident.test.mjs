// 과제 표시 이름(구조 26, 칸 ident_name), docs/SAME-NAME-IDENT.md(3, 4, 5, 7절). 12/07 사용자 결정으로 식별명 꼬리표에서 표시 이름으로 바뀌었다.
//
// 지키는 것:
//   (S) 정적, 표시 함수 하나(글자 판 projName, catLabel, 고르기 글자 projOptName, catOptLabel 과 HTML 판 projNameHtml, catLabelHtml):
//       표시 이름이 없으면 통상명칭(구조 26 이전과 같다), 있으면 표시 이름이 통상명칭을 대신한다(꼬리표, 괄호, 둘째 칸 없음).
//       30자 상한(NFC 코드 포인트)과 줄바꿈 제거. 꼬리표 표시(.pjn-id, identBoldHtml)는 어디에도 없다. 내 과제 목록과 과제 추가 표 이름 칸도 표시 이름.
//       정렬은 통상명칭 그대로, 같은 이름끼리만 표시 이름이 둘째 열쇠. 검색은 표시 이름으로도. 같은 이름 수(화면 이름이 겹치는 것).
//       회사로 나가는 곳(근태 과제 이름 열쇠, 월간 과제명, Excel 열)에는 표시 이름이 없다(근태 과제 목록은 ident 로 따로 싣는다).
//   (H) 호스트, 검증(30자, 줄바꿈), 목록 읽기와 저장(INSERT 는 '' , UPDATE 는 보내지 않으면 지금 값), 과제 캘린더 DTO 와 알림의 표시 이름.
//   (Q) 이관 조각 v26 과 정본(칸 자리, 형 VARCHAR(40), 키 WHERE).
//   (R) jsdom, 관리 화면 공식 과제 창: 같은 통상명칭 체크(관리 화면에서만, 기억 안 함, 0.32.0 에 '같은 이름'에서 바뀜)와 수, 표시 이름 열과 빈 표시,
//       표시 이름 검색, 편집 창 칸(30자, 안내 글).
//   (S)⑥ 0.32.0: 과제 탭 과제 추가 창(caColsCommon) 첫 열 제목은 '과제'(칸이 표시 이름), 관리 화면 공식 과제 목록과 편집 창은 '통상명칭' 그대로.
//   (M) 변이, 위 계약이 각각 한 줄 변이로 깨진다.
// 생략 규약: jsdom 이 없으면 (R)과 그 변이는 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadAppSource, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM, readText, pagePair, pickPageSrc, mutatePair, PAGES } from './harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
//  어느 문서로 도는가(docs/WEB-SPLIT.md 단계 B 셋째 걸음):
//   (S) 정적 검사는 창별 문서 쌍(SRC = { main: 메인 창 문서, admin: 관리 창 문서 })을 본다. 메인 함수(projOptName, catOptLabel, caColsCommon,
//   runSearch, catHit, atBuildProjects, rptMCatName)와 메인 마크업, CSS 는 SRC.main 에서, 관리 함수(offDupClashIds, offDupClashCount, offFilters)와
//   관리 마크업(공식 과제 목록 열, 편집 창)은 SRC.admin 에서 뗀다. 손 fixture(pure)도 한 창 문서에서만 뗀다(메인 쪽, 관리 쪽 둘로 나눴다.
//   공통 함수는 두 문서에 같은 글로 있다). 변이는 mutatePair 로 앵커가 든 쪽에 건다.
//   jsdom 은 pagePair 다: 관리 창 주소는 관리 창 문서, 메인 주소는 메인 창 문서.
//   단독 찾아보기 두 건((R)②, 변이(R)②)은 합친 글(allSrc)을 메인 주소로 띄운다. 실제 창에 없는 조합이다(메인 창 문서에는 openOfficialModal 이 없다),
//   앱에서 여는 길 없음, 지울지 사용자 결정 대기.
const allSrc = loadAppSource();
const SRC = { main: loadPageSource('main'), admin: loadPageSource('admin') };
const projectDb = readText(join(ROOT, 'widget', 'ProjectDb.cs'));
const pcalDb = readText(join(ROOT, 'widget', 'ProjectCalendarDb.cs'));
const noticeDb = readText(join(ROOT, 'widget', 'NoticeDb.cs'));
const mainWin = readText(join(ROOT, 'widget', 'MainWindow.xaml.cs'));
const calDb = readText(join(ROOT, 'widget', 'CalendarDb.cs'));
const frag = readText(join(ROOT, 'db', 'deploy', 'migrations', 'v26-project-ident.sql'));
const canon = readText(join(ROOT, 'db', 'deploy', 'schema-structure.sql'));

function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다(리팩터로 사라졌다면 앵커를 갱신할 것): ' + find.slice(0, 120));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 120));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
function constLine(src, name) {
  const m = new RegExp('^const ' + name + '\\s*=.*$', 'm').exec(src);
  if (!m) throw new Error(`const ${name} 선언을 찾지 못함`);
  return m[0];
}
const ESC = "const esc = s => String(s ?? '').replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c]);";

// ══ (S) 정적 ══════════════════════════════════════════════════════════
//  표시 함수와 거르기 함수만 꺼내 돌린다. dbCatalog 는 시험이 넣는다
//  (단계 B) 한 창 문서에서만 뗀다. side 'main' 은 메인 창 문서(공통 + 고르기 글자 projOptName, catOptLabel),
//  'admin' 은 관리 창 문서(공통 + 겹침 수 offDupClashIds, offDupClashCount). 실제 창에서 두 쪽 함수는 한 문서에 함께 있지 않다.
const PURE_CORE = ['identNorm', 'catIdent', 'projName', 'projNameHtml', 'catLabel', 'catLabelHtml', 'identTieCmp', 'offMatches', 'offDupNames'];
const PURE_SIDE = { main: ['projOptName', 'catOptLabel'], admin: ['offDupClashIds', 'offDupClashCount'] };
function pure(pair, catalog = [], side = 'main') {
  const src = pair[side], fns = [...PURE_CORE, ...PURE_SIDE[side]];
  return new Function('CATALOG', [ESC, constLine(src, 'offTrim'), constLine(src, 'offNorm'), constLine(src, 'catNameKey'),
    'const dbCatalog = CATALOG; const dbCatalogById = id => dbCatalog.find(c => c.id === id) || null;',
    'const codeIdOf = v => v == null || v === "" ? null : Number(v); const OFF_NO_STATUS = "__none__";',
    ...fns.map((f) => extractFunction(src, f)),
    'return { ' + fns.join(', ') + ' };'].join('\n'))(catalog);
}
const P = (id, name, ident, extra) => Object.assign({ id: 'db-' + id, source: 'db', name, ident, projectName: name + ' 사업', contractName: '', customer: 'zz발주처' }, extra || {});

//  두 줄 맞춤 이름 칸(소스 글자): 내 과제 목록(catTable)과 과제 추가 표(caColsCommon)
const CAT_NM = 'cell: c => { const nm = esc(catLabel(c)); return `<div class="cat-name"><span class="cat-nm" data-full="${nm}" title="${nm}">${nm}</span></div>`';
const CA_NM = 'cell: r => { const c = g(r), nm = esc(catLabel(c));';
const statics = {
  //  열 제목(0.32.0): 과제 추가 창의 이름 칸은 표시 이름이라 '과제', 관리 화면 목록(offCols)과 편집 창의 칸은 진짜 통상명칭이라 그대로
  colHead(pair) {
    assert.ok(/nm: \(fr\) => \(\{ key: 'nm', label: '과제', headHtml: '<span class="ca-h-narrow">/.test(extractFunction(pair.main, 'caColsCommon')), "과제 추가 창 첫 열 제목이 '과제'가 아니다");
    assert.ok(/\{ key: 'nm', label: '통상명칭', headHtml: '<span class="off-h-narrow">/.test(pair.admin), "관리 화면 공식 과제 목록 첫 열 제목이 '통상명칭'이 아니다");
    assert.ok(pair.admin.includes('<label for="offEdCommon">통상명칭</label>'), "편집 창 통상명칭 칸 이름이 '통상명칭'이 아니다");
  },
  display(pair) {
    const X = pure(pair);
    const N = '가상 통합 시스템', L30 = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노';
    assert.strictEqual(L30.length, 30, '시험 준비: 30자 글이 아니다');
    assert.strictEqual(X.projName(N, ''), N, '표시 이름이 없는데 이름이 바뀌었다(통상명칭이어야 한다)');
    assert.strictEqual(X.projName(N, '가상 통합 시스템 2차 구축'), '가상 통합 시스템 2차 구축', '표시 이름이 통상명칭을 대신하지 않는다(꼬리표나 덧붙임 없이 표시 이름만)');
    assert.strictEqual(X.projName(N, '  '), N, '공백뿐인 표시 이름은 비었다고 봐야 한다');
    assert.strictEqual(X.projName(N, ' ' + L30 + '보 '), L30, '표시 이름은 앞뒤 공백을 지우고 30자까지여야 한다');
    assert.strictEqual(X.identNorm(L30), L30, '30자 표시 이름을 잘랐다');
    assert.strictEqual(X.identNorm('북\r\n부'), '북 부', '표시 이름의 줄바꿈이 남았다');
    //  30자는 NFC 코드 포인트(호스트 IdentNameLength 와 같은 셈, QA 결함 6): 이모지(서로게이트 쌍)를 반으로 자르지 않고, 풀어 쓴 한글은 모아 쓴 글자로 센다
    const emo = '\u{1F600}';
    assert.strictEqual(X.identNorm(emo.repeat(31)), emo.repeat(30), '표시 이름 30자를 UTF-16 길이로 셌다(이모지 30개를 받아야 하고 반쪽 글자가 남으면 안 된다)');
    assert.strictEqual(X.identNorm((L30 + '보').normalize('NFD')), L30, '풀어 쓴(NFD) 한글을 NFC 로 맞춰 30자로 세지 않는다');
    //  HTML 판은 같은 화면 이름 글자를 이스케이프한 것이다(wrap 이어도 같다). 꼬리표 표시는 없다
    assert.strictEqual(X.projNameHtml('가상 <시스템>', ''), '가상 &lt;시스템&gt;', '표시 이름이 없으면 HTML 판도 통상명칭(이스케이프)이어야 한다');
    assert.strictEqual(X.projNameHtml(N, '북<부'), '북&lt;부', 'HTML 판이 표시 이름 글자(이스케이프)가 아니다(꼬리표 표시가 남았다)');
    assert.strictEqual(X.projNameHtml(N, '북부', true), '북부', '두 줄 허용 자리(wrap)도 표시 이름 글자만이어야 한다');
    //  고르기 목록(select option) 글자도 화면 이름 그대로(괄호 없음)
    assert.strictEqual(X.projOptName(N, '북부'), '북부', '고르기 글자가 표시 이름 그대로가 아니다(괄호나 통상명칭이 붙었다)');
    assert.strictEqual(X.projOptName(N, ''), N, '표시 이름이 없는 과제의 고르기 글자가 통상명칭이 아니다');
    //  표시 이름은 과제 객체에 있으면 그것, 없으면(옛 저장분) 카탈로그에서
    const Y = pure(pair, [P('a', '가상', '남부')]);
    assert.strictEqual(Y.catLabel({ id: 'db-a', source: 'db', name: '가상' }), '남부', '과제에 표시 이름이 없을 때 카탈로그의 표시 이름을 쓰지 않는다');
    assert.strictEqual(Y.catOptLabel({ id: 'db-a', source: 'db', name: '가상' }), '남부', '고르기 글자(catOptLabel)가 표시 이름이 아니다');
    assert.strictEqual(Y.catLabel({ id: 'u1', name: '가상' }), '가상', '일반 과제에 표시 이름이 붙었다');
    //  꼬리표 표시(마크업, CSS, 함수)는 어디에도 없다
    assert.ok(![pair.main, pair.admin].some((t) => /pjn-id|identBoldHtml|class="pjn2?"|\.pjn2?\{/.test(t)), '꼬리표 표시(.pjn-id, .pjn, identBoldHtml)가 남았다');
    //  과제 탭 주간 이름 칸은 세 줄까지와 title(docs/TEXT-FIT.md S6, 12/11 에 한 줄 말줄임에서 바꿈, 실위젯 N5 로 세 줄)
    assert.ok(/\.pc-wpn\{[^}]*-webkit-line-clamp:3/.test(pair.main) && pair.main.includes('<span class="pc-wpn" title="'), '과제 탭 주간 이름 칸이 세 줄까지와 title 이 아니다');
    //  두 줄 맞춤 이름 칸(catFitName 이 data-full 로 다시 쓴다): 내 과제 목록과 과제 추가 표도 표시 이름
    assert.ok(pair.main.includes(CAT_NM) && pair.main.includes(CA_NM), '내 과제 목록 또는 과제 추가 표의 이름 칸이 표시 이름(catLabel)이 아니다');
  },
  sortTie(pair) {
    const X = pure(pair);
    const a = P('a', '가상', '북부'), b = P('b', '가상', '남부'), c = P('c', '가상', '');
    const sorted = [a, b, c].sort((x, y) => String(x.name).localeCompare(String(y.name), 'ko') || X.identTieCmp(x, y)).map((x) => x.id);
    assert.deepStrictEqual(sorted, ['db-c', 'db-b', 'db-a'], '같은 이름끼리 표시 이름이 둘째 열쇠가 아니다');
    const g = extractFunction(pair.main, 'offGroups');
    assert.ok(/localeCompare\(String\(b\.name\), 'ko'\) \|\| identTieCmp\(a, b\)/.test(g), '공식 과제 목록 정렬(offGroups)에 표시 이름 둘째 열쇠가 없다');
    assert.ok(/COALESCE\(NULLIF\(p\.common_name, ''\), p\.project_name\), p\.ident_name, p\.id"/.test(projectDb), '호스트 목록 정렬에 표시 이름 둘째 열쇠가 없다');
  },
  search(pair) {
    const X = pure(pair);
    const f = (q) => ({ q, stOff: new Set() });
    assert.ok(X.offMatches(P('a', '가상 통합', '북부'), f('북부')), '표시 이름으로 찾지 못한다(결정 9)');
    assert.ok(!X.offMatches(P('a', '가상 통합', '북부'), f('남부')), '맞지 않는 말로 찾혔다');
    assert.ok(/catHit\(catById\(e\.categoryId\), ql\)/.test(extractFunction(pair.main, 'runSearch')), '개인 검색이 표시 이름을 보지 않는다');
    assert.ok(/catLabel\(c\)\.toLowerCase\(\)\.includes\(q\)/.test(extractFunction(pair.main, 'catHit')), '과제 찾기(catHit)가 표시 이름을 보지 않는다');
  },
  dupCount(pair) {
    //  가상: a 는 표시 이름, b 와 c 는 둘 다 비어 통상명칭으로 겹친다. 겹침: f, g 는 표시 이름이 같고 h 는 비어 통상명칭(갈린다)
    const list = [P('a', '가상', '북부'), P('b', '가상', ''), P('c', ' 가상 ', ''), P('d', '다른', ''), P('e', '혼자', ''),
      P('f', '겹침', '같음'), P('g', '겹침', ' 같음 '), P('h', '겹침', '')];
    const X = pure(pair, list, 'admin');
    assert.deepStrictEqual([...X.offDupNames(list)], ['가상', '겹침'], '같은 이름 묶음(앞뒤 공백 제외 글자 같음, 둘 이상)이 틀렸다');
    assert.deepStrictEqual([...X.offDupClashIds(list)].sort(), ['db-b', 'db-c', 'db-f', 'db-g'], '화면 이름이 겹치는 과제(빈 것끼리, 같은 표시 이름끼리)를 바르게 찾지 못한다');
    assert.strictEqual(X.offDupClashCount(list), 4, '수는 같은 이름 묶음에서 화면 이름이 겹쳐 아직 못 가르는 과제만 센다');
    const f = { q: '', stOff: new Set(), dup: true, dupNames: X.offDupNames(list) };
    assert.deepStrictEqual(list.filter((c) => X.offMatches(c, f)).map((c) => c.id), ['db-a', 'db-b', 'db-c', 'db-f', 'db-g', 'db-h'], '같은 이름 체크가 겹치는 과제만 남기지 않는다');
    assert.ok(/f\.dup = offDupOnly && offOrderAllowed\(\);/.test(extractFunction(pair.admin, 'offFilters')), '같은 이름 거르기가 관리 화면 조건을 보지 않는다');
  },
  notAttached(pair) {
    //  근태 과제 목록(6절): 표시 이름은 따로 싣고(ident, 근태 창의 묶인 과제 줄과 화면 이름) 이름(name)은 통상명칭 그대로다.
    //    회사 글과 보고 기록이 이 name 을 쓴다(결정 5). 같은 통상명칭 묶음과 대표 과제는 same-name-attend 가 지킨다.
    const bp = extractFunction(pair.main, 'atBuildProjects');
    assert.ok(/name: String\(c\.name\), ident: catIdent\(c\),/.test(bp) &&!/catLabel|projName/.test(bp), '근태 과제 목록(이름 열쇠)에 표시 이름이 섞였다');
    assert.ok(!/ident|catLabel|projName/.test(extractFunction(pair.main, 'rptMCatName')), '월간 문서 과제명에 표시 이름이 섞였다');
    const cols = /ProjectExportCols[\s\S]*?;/.exec(mainWin);
    assert.ok(cols && !/ident/i.test(cols[0]), 'Excel 추출 열에 표시 이름이 들어갔다(회사로 나가는 글)');
  },
};
test('표시 이름(S)⑥: 과제 추가 창 첫 열 제목은 과제, 관리 화면 목록과 편집 창은 통상명칭 그대로(0.32.0)', () => statics.colHead(SRC));
test('변이(S)⑥: 과제 추가 창 첫 열 제목이 통상명칭으로 돌아가면 (S)⑥ 이 잡는다', () => {
  assert.throws(() => statics.colHead(mutatePair(SRC, "nm: (fr) => ({ key: 'nm', label: '과제',", "nm: (fr) => ({ key: 'nm', label: '통상명칭',")), /과제 추가 창 첫 열 제목/);
});
test('변이(S)⑥b: 관리 화면 목록 첫 열 제목까지 과제로 바꾸면 (S)⑥ 이 잡는다', () => {
  assert.throws(() => statics.colHead(mutatePair(SRC, "{ key: 'nm', label: '통상명칭', headHtml: '<span class=\"off-h-narrow\">", "{ key: 'nm', label: '과제', headHtml: '<span class=\"off-h-narrow\">")), /관리 화면 공식 과제 목록/);
});
test('변이(S)⑥c: 편집 창 통상명칭 칸 이름을 바꾸면 (S)⑥ 이 잡는다', () => {
  assert.throws(() => statics.colHead(mutatePair(SRC, '<label for="offEdCommon">통상명칭</label>', '<label for="offEdCommon">과제</label>')), /편집 창 통상명칭/);
});
test('표시 이름(S)①: 표시 함수 글자 판, 고르기 글자, HTML 판(없으면 통상명칭, 있으면 대신, 30자, 줄바꿈, 꼬리표 없음, 이름 칸)', () => statics.display(SRC));
test('표시 이름(S)②: 정렬은 통상명칭 그대로, 같은 이름끼리만 표시 이름(웹과 호스트)', () => statics.sortTie(SRC));
test('표시 이름(S)③: 검색은 표시 이름으로도(공식 과제 거르기, 개인 검색)', () => statics.search(SRC));
test('표시 이름(S)④: 같은 이름 묶음, 화면 이름이 겹치는 과제 수, 같은 이름 거르기', () => statics.dupCount(SRC));
test('표시 이름(S)⑤: 회사로 나가는 곳(근태 과제 이름, 월간 과제명, Excel 열)에는 없다(근태는 표시 이름을 따로 싣는다)', () => statics.notAttached(SRC));
test('변이(S)①: 표시 이름 상한을 31자로 늘리면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, ".normalize('NFC')].slice(0, 30).join(''); }", ".normalize('NFC')].slice(0, 31).join(''); }")), /30자까지/);
});
test('변이(S)①d: 표시 이름 상한이 옛 6자로 돌아가면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, ".normalize('NFC')].slice(0, 30).join(''); }", ".normalize('NFC')].slice(0, 6).join(''); }")), /30자|대신하지 않는다/);
});
test('변이(S)①c: 표시 이름을 UTF-16 길이로 자르거나 NFC 로 맞추지 않으면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, "return [...String(v ?? '').replace(/[\\r\\n]+/g, ' ').trim().normalize('NFC')].slice(0, 30).join(''); }", "return String(v ?? '').replace(/[\\r\\n]+/g, ' ').trim().normalize('NFC').slice(0, 30); }")), /UTF-16 길이/);
  assert.throws(() => statics.display(mutatePair(SRC, ".trim().normalize('NFC')].slice(0, 30)", ".trim()].slice(0, 30)")), /NFC/);
});
test('변이(S)①b: 글자 판이 표시 이름 앞에 통상명칭을 덧붙이면(꼬리표 판) (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, "function projName(name, ident){ return identNorm(ident) || String(name ?? ''); }", "function projName(name, ident){ const i = identNorm(ident), n = String(name ?? ''); return i ? i + ' ' + n : n; }")), /대신하지 않는다/);
});
test('변이(S)①e: HTML 판에 꼬리표를 되살리면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, 'function projNameHtml(name, ident, wrap){ return esc(projName(name, ident)); }', "function projNameHtml(name, ident, wrap){ const i = identNorm(ident); return i ? '<b class=\"pjn-id\">' + esc(i) + '</b> ' + esc(name) : esc(name); }")), /HTML 판이 표시 이름|꼬리표/);
});
test('변이(S)①f: 고르기 글자에 [표시 이름] 괄호를 되살리면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, 'function projOptName(name, ident){ return projName(name, ident); }', "function projOptName(name, ident){ const i = identNorm(ident), n = String(name ?? ''); return i ? '[' + i + '] ' + n : n; }")), /고르기 글자/);
});
test('변이(S)①g: 내 과제 목록 이름 칸이 통상명칭만 쓰면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, CAT_NM, CAT_NM.replace('esc(catLabel(c))', 'esc(c.name)'))), /이름 칸이 표시 이름/);
});
test('변이(S)①h: 과제 추가 표 이름 칸이 통상명칭만 쓰면 (S)① 이 잡는다', () => {
  assert.throws(() => statics.display(mutatePair(SRC, CA_NM, CA_NM.replace('esc(catLabel(c))', 'esc(c.name)'))), /이름 칸이 표시 이름/);
});
test('변이(S)②: 표시 이름 둘째 열쇠를 빼면 (S)② 가 잡는다', () => {
  assert.throws(() => statics.sortTie(mutatePair(SRC, "'ko') || identTieCmp(a, b);   // 같은 이름끼리만", "'ko');   // 같은 이름끼리만")), /둘째 열쇠/);
});
test('변이(S)③: 검색에서 표시 이름을 빼면 (S)③ 이 잡는다', () => {
  assert.throws(() => statics.search(mutatePair(SRC, 'offNorm([c.name, c.ident, c.projectName,', 'offNorm([c.name, c.projectName,')), /표시 이름으로 찾지 못한다/);
});
test('변이(S)④: 혼자인 이름도 같은 이름으로 세면 (S)④ 가 잡는다', () => {
  assert.throws(() => statics.dupCount(mutatePair(SRC, '.filter(([, v]) => v > 1)', '.filter(([, v]) => v > 0)')), /같은 이름 묶음/);
});
test('변이(S)④b: 같은 표시 이름끼리 겹침을 보지 않으면 (S)④ 가 잡는다', () => {
  assert.throws(() => statics.dupCount(mutatePair(SRC, '    if(first === undefined){ m.set(shown, c.id); continue; }', '    if(first === undefined || identNorm(c.ident)){ m.set(shown, c.id); continue; }')), /겹치는 과제/);
});
test('변이(S)⑤: 근태 과제 목록에 표시 이름을 넣으면 (S)⑤ 가 잡는다', () => {
  assert.throws(() => statics.notAttached(mutatePair(SRC, "name: String(c.name), ident: catIdent(c), color:", "name: catLabel(c), ident: catIdent(c), color:")), /근태/);
});

// ══ (H) 호스트 ════════════════════════════════════════════════════════
//  검증 함수를 JS 로 옮겨 돌린다(글자 그대로 옮길 수 있는 꼴인지도 본다)
//  IdentNameLength(글자 수, NFC 코드 포인트)도 JS 로 옮긴다(웹 identNorm 과 같은 셈인지 본다)
function hostLength(cs) {
  const m = /internal static int IdentNameLength\(string s\)\s*\{([\s\S]*?)\n        \}/.exec(cs);
  assert.ok(m, 'IdentNameLength 를 찾지 못했다');
  const body = m[1].replace(/\bstring (\w+) =/g, 'let $1 =').replace(/\bint (\w+) =/g, 'let $1 =')
    .replace(/\.Normalize\(System\.Text\.NormalizationForm\.Form(C|D|KC|KD)\)/g, (_, f) => '.normalize("NF' + f + '")')
    .replace(/char\.IsHighSurrogate\(/g, 'isHi(').replace(/char\.IsLowSurrogate\(/g, 'isLo(').replace(/\.Length\b/g, '.length');
  const isHi = (c) => /[\uD800-\uDBFF]/.test(c), isLo = (c) => /[\uDC00-\uDFFF]/.test(c);
  return new Function('isHi', 'isLo', 'return function(s){' + body + '};')(isHi, isLo);
}
function hostProblem(cs) {
  const m = /internal const int IdentNameMax = (\d+);\s*internal static string\? IdentNameProblem\(string\? idn\)\s*\{([\s\S]*?)\n        \}/.exec(cs);
  assert.ok(m, 'IdentNameProblem 을 찾지 못했다');
  const body = m[2].replace(/string\.IsNullOrEmpty\(idn\)/g, '(idn == null || idn === "")').replace(/'\\n'/g, '"\\n"').replace(/'\\r'/g, '"\\r"').replace(/\.IndexOf\(/g, '.indexOf(').replace(/\.Length\b/g, '.length');
  const len = /IdentNameLength\(/.test(body) ? hostLength(cs) : null;
  return new Function('IdentNameMax', 'IdentNameLength', 'return function(idn){' + body + '};')(Number(m[1]), len);
}
const host = {
  validate(cs) {
    const f = hostProblem(cs);
    const L30 = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노';
    assert.strictEqual(f(null), null, '보내지 않은 표시 이름(null)을 거절했다');
    assert.strictEqual(f(''), null, '빈 표시 이름을 거절했다');
    assert.strictEqual(f(L30), null, '30자를 거절했다');
    assert.ok(/^표시 이름은 30자까지/.test(f(L30 + '보') || ''), '31자를 받아들였다(또는 거절 문구가 "표시 이름은 30자까지"가 아니다)');
    assert.ok(/줄바꿈/.test(f('북\n부') || '') && /줄바꿈/.test(f('북\r부') || ''), '줄바꿈이 든 표시 이름을 받아들였다');
    //  웹 identNorm 과 같은 셈(QA 결함 6): 이모지 30개, 풀어 쓴 한글 30자는 통과, 31개는 거절
    const emo = '\u{1F600}';
    assert.strictEqual(f(emo.repeat(30)), null, '이모지 30개(서로게이트 쌍)를 UTF-16 길이로 세어 거절했다');
    assert.ok(/30자까지/.test(f(emo.repeat(31)) || ''), '이모지 31개를 받아들였다');
    assert.strictEqual(f(L30.normalize('NFD')), null, '풀어 쓴(NFD) 한글 30자를 NFC 로 맞추지 않고 거절했다');
    assert.ok(/string\? idn = identName == null \? null : identName\.Trim\(\)\.Normalize\(System\.Text\.NormalizationForm\.FormC\);/.test(cs), '저장하는 표시 이름을 웹과 같은 NFC 로 맞추지 않는다');
    assert.ok(/string\? idnBad = IdentNameProblem\(idn\);\s*if \(idnBad != null\) return \(false, idnBad, false\);/.test(cs), '저장 앞에서 검증 결과로 멈추지 않는다');
  },
  save(cs, mw) {
    assert.ok(/INSERT INTO project \(section_id, customer_id, project_name, contract_name, common_name, ident_name, /.test(cs) && /VALUES \(@sec,@cust,@pn,@cn,@mn,@idn,/.test(cs),
      '추가 INSERT 에 표시 이름이 없다');
    assert.ok(/AddWithValue\("@idn", idn \?\? ""\)/.test(cs), '추가에서 보내지 않은 표시 이름이 빈 값이 아니다');
    assert.ok(/ident_name=IFNULL\(@idn, ident_name\)/.test(cs) && /AddWithValue\("@idn", idn == null \? DBNull\.Value : \(object\)idn\)/.test(cs),
      '수정에서 보내지 않은 표시 이름이 지금 값을 지키지 않는다');
    assert.ok(/\["ident_name"\]\s*= Str\(rd, "ident_name"\)/.test(cs), '과제 목록 읽기에 표시 이름이 없다');
    assert.ok(/GetStrOrNull\(doc, "identName"\)/.test(mw), '저장 명령이 웹의 identName 을 넘기지 않는다');
  },
  carry(pc, nt, cal) {
    assert.ok(/\["identName"\] = p\.IdentName/.test(pc) && /\["name"\]\s*= p\.Display/.test(pc), '과제 캘린더 DTO 에 표시 이름이 없거나 name 이 통상명칭 표시가 아니다');
    assert.ok(/IFNULL\(p\.ident_name, ''\) AS pident/.test(nt) && /\["projectIdent"\] = live\.Length > 0 \? Str\(rd, "pident"\) : ""/.test(nt), '알림 목록에 지금 표시 이름이 없다');
    assert.ok(/\["projectIdent"\] = p\.IdentName/.test(nt), '알림 일정(noticeGet)에 표시 이름이 없다');
    assert.ok(!/ident/i.test(/snap[\s\S]{0,40}projectName[^\n]*/.exec(nt)?.[0] || ''), '알림 snap 에 표시 이름이 들어갔다(통상명칭 그대로 저장)');
    assert.ok(/IFNULL\(p\.ident_name, ''\) AS ident_name/.test(cal) && /c\["ident"\] = Str\(rd, "ident_name"\)/.test(cal), '동료 일정 보기 과제 줄에 표시 이름이 없다');
  },
};
test('표시 이름(H)①: 검증(null 과 빈 값 통과, 30자, 줄바꿈 거절, 문구)과 저장 앞 멈춤', () => host.validate(projectDb));
test('표시 이름(H)②: 추가는 빈 값, 수정은 보내지 않으면 지금 값, 목록 읽기, 저장 명령 전달', () => host.save(projectDb, mainWin));
test('표시 이름(H)③: 과제 캘린더 DTO, 알림(지금 값), 동료 보기 과제 줄', () => host.carry(pcalDb, noticeDb, calDb));
test('변이(H)①: 상한을 31 로 바꾸면 (H)① 이 잡는다', () => {
  assert.throws(() => host.validate(mutate(projectDb, 'internal const int IdentNameMax = 30;', 'internal const int IdentNameMax = 31;')), /31자를 받아들였다/);
});
test('변이(H)①d: 상한이 옛 6 으로 돌아가면 (H)① 이 잡는다', () => {
  assert.throws(() => host.validate(mutate(projectDb, 'internal const int IdentNameMax = 30;', 'internal const int IdentNameMax = 6;')), /30자를 거절했다/);
});
test('변이(H)①e: 거절 문구가 옛 이름(식별명)이면 (H)① 이 잡는다', () => {
  assert.throws(() => host.validate(mutate(projectDb, 'return "표시 이름은 " + IdentNameMax', 'return "식별명은 " + IdentNameMax')), /거절 문구/);
});
test('변이(H)①c: 글자 수를 UTF-16 길이로 세거나 NFC 로 맞추지 않으면 (H)① 이 잡는다', () => {
  assert.throws(() => host.validate(mutate(projectDb, 'if (IdentNameLength(idn) > IdentNameMax)', 'if (idn.Length > IdentNameMax)')), /UTF-16 길이/);
  assert.throws(() => host.validate(mutate(projectDb, 'string n = s.Normalize(System.Text.NormalizationForm.FormC);', 'string n = s;')), /NFC 로 맞추지 않고/);
  assert.throws(() => host.validate(mutate(projectDb, ' && i + 1 < n.Length && char.IsLowSurrogate(n[i + 1])) i++;', ' && false) i++;')), /UTF-16 길이/);
});
test('변이(H)①b: CR 검사를 빼면 (H)① 이 잡는다', () => {
  assert.throws(() => host.validate(mutate(projectDb, " || idn.IndexOf('\\r') >= 0", '')), /줄바꿈/);
});
test('변이(H)②: 수정에서 표시 이름을 늘 덮으면 (H)② 가 잡는다', () => {
  assert.throws(() => host.save(mutate(projectDb, 'ident_name=IFNULL(@idn, ident_name)', 'ident_name=@idn'), mainWin), /지금 값/);
});
test('변이(H)③: 알림 목록에서 표시 이름을 빼면 (H)③ 이 잡는다', () => {
  assert.throws(() => host.carry(pcalDb, mutate(noticeDb, "IFNULL(p.ident_name, '') AS pident", "'' AS pident"), calDb), /알림 목록/);
});

// ══ (Q) 이관 조각과 정본 ══════════════════════════════════════════════
const sqlChecks = {
  frag(f, c) {
    assert.ok(/^-- @migration from=25 to=26/.test(f), '조각 머리가 25 에서 26 이 아니다');
    assert.ok(/'ALTER TABLE project ADD COLUMN ident_name VARCHAR\(40\) NOT NULL DEFAULT '''' AFTER common_name, ALGORITHM=INSTANT'/.test(f), '칸 더하기 문장이 정본 모양(VARCHAR(40))이 아니다');
    assert.ok(/COLUMN_TYPE = 'varchar\(40\)' AND IS_NULLABLE = 'NO'/.test(f) && /a\.COLUMN_NAME = 'common_name' AND b\.COLUMN_NAME = 'ident_name'/.test(f), '조각 검증(형 varchar(40), 자리)이 없다');
    assert.ok(/UPDATE cal_schema_meta SET v = '26', updated_at = UTC_TIMESTAMP\(3\)\s*\n\s*WHERE k = 'db_structure_version' AND v = '25';/.test(f), '구조 번호 갱신에 키 WHERE 가 없다');
    const code = f.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.ok(!/\bDELETE\b/i.test(code) && (code.match(/\bUPDATE\b/g) || []).length === 1, '조각에 DELETE 가 있거나 UPDATE 가 구조 번호 하나가 아니다');
    assert.ok(/\n  common_name\s+VARCHAR\(200\)[^\n]*\n  ident_name\s+VARCHAR\(40\)\s+NOT NULL DEFAULT '',/.test(c), '정본 project 에 표시 이름 칸(VARCHAR(40))이 통상명칭 바로 뒤에 없다');
  },
};
test('표시 이름(Q)①: 조각 v26(칸 VARCHAR(40), 검증, 키 WHERE)과 정본 자리', () => sqlChecks.frag(frag, canon));
test('변이(Q)①c: 조각의 칸 폭이 옛 20 이면 (Q)① 이 잡는다', () => {
  assert.throws(() => sqlChecks.frag(mutate(frag, "ADD COLUMN ident_name VARCHAR(40) NOT NULL", "ADD COLUMN ident_name VARCHAR(20) NOT NULL"), canon), /칸 더하기 문장/);
  assert.throws(() => sqlChecks.frag(mutate(frag, "AND COLUMN_TYPE = 'varchar(40)'", "AND COLUMN_TYPE = 'varchar(20)'"), canon), /조각 검증/);
  assert.throws(() => sqlChecks.frag(frag, mutate(canon, "  ident_name    VARCHAR(40)", "  ident_name    VARCHAR(20)")), /정본 project/);
});
test('변이(Q)①: 정본에서 칸을 다른 자리로 옮기면 (Q)① 이 잡는다', () => {
  const line = /\n  ident_name[^\n]*/.exec(canon)[0];
  assert.throws(() => sqlChecks.frag(frag, canon.replace(line, '').replace(/\n\)/, line + '\n)')), /바로 뒤/);
});
test('변이(Q)①b: 구조 번호 갱신의 키 WHERE 를 빼면 (Q)① 이 잡는다', () => {
  assert.throws(() => sqlChecks.frag(mutate(frag, "\n WHERE k = 'db_structure_version' AND v = '25';", ';'), canon), /키 WHERE/);
});

// ══ (R) jsdom ═════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('same-name-ident: jsdom 미설치, 관리 화면 같은 이름 체크와 표시 이름 열 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  //  (단계 B, docs/WEB-SPLIT.md) 관리 창 주소로 띄우는 창은 관리 창이 실제로 여는 문서(web/admin.html 과 core, admin 파일)로,
  //  메인 주소는 메인 창이 실제로 여는 문서로 띄운다(단독 찾아보기만 합친 글, 아래). 변이는 그 글이 들어 있는 쪽에 건다(tests/harness.mjs 의 pagePair, pickPageSrc, mutatePair).
  const PAIR = pagePair();
  const ME = { loginId: 'zzuser', name: '가상 사용자', title: '연구원', orgUnit: 'zz팀' };
  const EMPTY = { categories: [], entries: [], todos: [], rooms: [], taskHours: {}, attendance: {}, gitAuthor: '', svnAuthor: '' };
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const ADMIN_URL = PAGES.admin.url, MAIN_URL = 'https://tcapp.local/';
  const SECTIONS = [{ id: 1, name: '일반계약' }];
  const STATUSES = [{ id: 1, name: '진행중' }];
  const C = (uid, name, ident, sortNo) => ({ id: 'db-' + uid, name, ident, color: '#3e5be0', source: 'db', customer: 'zzC', customerId: 7,
    section: '일반계약', sectionId: 1, status: '진행중', statusId: 1, sortNo, projectName: name, commonName: name, contractName: '',
    startDate: '', endDate: '', devStartDate: '', devEndDate: '' });
  //  zz가상 셋(하나만 표시 이름, 둘은 비어 화면 이름이 겹친다), zz혼자 하나
  const CATALOG = [C('a', 'zz가상', '북부', 1), C('b', 'zz가상', '', 2), C('c', 'zz가상', '', 3), C('d', 'zz혼자', '', 4)];

  function boot(src, url = ADMIN_URL) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && (e.stack || e.message) || e)));
    const dom = new JSDOM(pickPageSrc(src, url), {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        win.chrome = { webview: { postMessage: (s) => posted.push(String(s)), addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.__realClose = win.close; win.close = function () {};
      },
    });
    const w = dom.window;
    const B = { w, posted, errors, doc: w.document, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      close: () => { try { w.__realClose.call(w); } catch (_) {} } };
    w.eval(`window.__calls = [];
      hostRequest = function(cmd, p){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
        if(cmd === 'userInfoGet') return Promise.resolve({ ok: true, info: { edit_role: 'admin', is_active: 1 } });
        return Promise.resolve({ ok:false, msg:'시험: 회신 없음' }); };`);
    const sess = posted.map((s) => { try { return JSON.parse(s); } catch (_) { return null; } }).find((m) => m && m.cmd === 'userSessionGet');
    if (sess) w.eval('__hostReply(' + JSON.stringify(sess.reqId) + ', ' + JSON.stringify({ ok: true, user: ME }) + ')');
    w.eval('currentUser = ' + JSON.stringify(ME));
    if (typeof w.__applyState === 'function') w.__applyState(JSON.stringify(EMPTY), {});   // 관리 창 문서에는 없다(호스트도 관리 창에 내 달력을 밀지 않는다)
    w.eval('dbOnline = true;');
    w.__applyCodes(JSON.stringify(SECTIONS), JSON.stringify(STATUSES));
    B.ev(`dbCatalog = ${JSON.stringify(CATALOG)}; ahNoteRole(true); 1`);
    return B;
  }
  const $ = (B, s) => B.doc.querySelector(s);
  const $$ = (B, s) => [...B.doc.querySelectorAll(s)];
  const shown = (B) => $$(B, '#offList .off-row:not([hidden])').map((r) => r.dataset.id.slice(3));
  async function withB(src, url, fn) { const B = boot(src, url); try { await fn(B); assert.deepStrictEqual(B.errors, [], '페이지 오류'); } finally { B.close(); } }

  const dom = {
    //  R1 관리 화면: 체크와 수(화면 이름이 겹치는 같은 이름 2), 켜면 겹치는 과제만, 표시 이름 열(글자, 겹치는 빈 것은 '비어 있음'), 다시 열면 꺼짐
    async adminDup(src) {
      await withB(src, ADMIN_URL, async (B) => {
        B.ev("openAdminHub('projects')"); await settle(80);
        assert.ok($(B, '#officialModal').classList.contains('docked'), '전제: 공식 과제가 관리 화면에 도킹되지 않았다');
        assert.ok(!$(B, '#offDupWrap').classList.contains('hidden'), '관리 화면에 같은 이름 체크가 없다');
        assert.strictEqual($(B, '#offDupN').textContent, '2', '같은 이름 수(화면 이름이 겹치는 것)가 틀렸다');
        //  체크 이름과 수 풍선(0.32.0): '같은 이름'이 아니라 '같은 통상명칭'(표시 이름과 헷갈리지 않게)
        assert.strictEqual($(B, '#offDupWrap').textContent.replace(/\s+/g, ' ').trim(), '같은 통상명칭 2', "관리 화면 체크 이름이 '같은 통상명칭'이 아니다");
        assert.strictEqual($(B, '#offDupN').title, '화면 이름이 겹치는 같은 통상명칭 과제 2건', "같은 통상명칭 수 풍선이 다르다");
        assert.ok(/표시 이름/.test($(B, '#offList .off-hrow').textContent) && !/식별명/.test($(B, '#offList .off-hrow').textContent), '표시 이름 열 머리가 없다');
        const cell = (uid) => $(B, `#offList .off-row[data-id="db-${uid}"] .off-idn`);
        assert.ok(cell('a').textContent === '북부' && !cell('a').querySelector('b'), '표시 이름 칸이 표시 이름 글자가 아니다(굵게 꼬리표가 남았다)');
        assert.ok(/비어 있음/.test(cell('b').textContent) && !/비어 있음/.test(cell('d').textContent), "같은 이름인데 화면 이름이 겹치는 빈 칸만 '비어 있음'이어야 한다");
        //  관리 목록의 이름 칸은 통상명칭 그대로(관리자는 두 칸을 다 본다)
        assert.ok($(B, '#offList .off-row[data-id="db-a"]').textContent.includes('zz가상'), '관리 목록 이름 칸이 통상명칭이 아니다');
        assert.deepStrictEqual(shown(B), ['a', 'b', 'c', 'd'], '전제: 처음에는 모두 보인다');
        const cb = $(B, '#offDup'); cb.checked = true; cb.dispatchEvent(new B.w.Event('change', { bubbles: true })); await settle(20);
        assert.deepStrictEqual(shown(B), ['a', 'b', 'c'], '같은 이름 체크가 겹치는 과제만 남기지 않는다');
        assert.ok(/필터 1개/.test($(B, '#offFilterCount').textContent), '같은 이름 체크가 활성 필터로 세지지 않는다');
        B.ev('offResetFiltersSilently(); offRefilter()'); await settle(20);
        assert.ok(!$(B, '#offDup').checked && shown(B).length === 4, '같은 이름 체크가 기억된다(열 때 꺼져야 한다)');
        //  표시 이름으로 찾기
        const s = $(B, '#offSearch'); s.value = '북부'; s.dispatchEvent(new B.w.Event('input', { bubbles: true })); await settle(20);
        assert.deepStrictEqual(shown(B), ['a'], '표시 이름으로 찾지 못한다');
      });
    },
    //  R2 단독 찾아보기(관리 화면 아님)에는 체크와 수가 없다.
    //  실제 창에 없는 조합(합친 글을 메인 주소로), 앱에서 여는 길 없음, 지울지 사용자 결정 대기.
    async viewOnly(src) {
      await withB(src, MAIN_URL, async (B) => {
        B.ev('openOfficialModal()'); await settle(60);
        assert.ok($(B, '#offDupWrap').classList.contains('hidden'), '단독 찾아보기에 같은 이름 체크가 섰다');
      });
    },
    //  R3 편집 창: 표시 이름 칸(maxlength 30, 안내 글)에 지금 값, 저장 payload 에 identName(앞뒤 공백 제거)
    async editField(src) {
      await withB(src, ADMIN_URL, async (B) => {
        B.ev("openAdminHub('projects')"); await settle(80);
        const inp = $(B, '#offEdIdent');
        assert.ok(inp && inp.getAttribute('maxlength') === '30', '편집 창에 표시 이름 칸(maxlength 30)이 없다');
        assert.strictEqual($(B, 'label[for="offEdIdent"]').textContent, '표시 이름', '편집 창 칸 이름이 표시 이름이 아니다');
        assert.strictEqual(($(B, '#offEdIdentHint') || {}).textContent, '비우면 통상명칭이 보입니다. 회사로 나가는 보고는 통상명칭입니다.', '편집 창 표시 이름 안내 글이 없거나 다르다');
        B.ev("offEditOpen('db-a')"); await settle(30);
        assert.strictEqual($(B, '#offEdIdent').value, '북부', '편집 창이 지금 표시 이름을 채우지 않는다');
        $(B, '#offEdIdent').value = ' 남부 ';
        //  발주처와 구분은 고른 것으로 둔다(이 시험은 표시 이름만 본다)
        for (const [id, v] of [['#offEdCustomer', '7'], ['#offEdSection', '1']]) { const e = $(B, id); e.innerHTML = `<option value="${v}">zz</option>`; e.value = v; }
        const n0 = B.posted.length;
        B.ev('offEdSaveNow()'); await settle(30);
        const sv = B.posted.slice(n0).map((x) => { try { return JSON.parse(x); } catch (_) { return null; } }).filter((m) => m && m.cmd === 'saveProject');
        assert.ok(sv.length && sv[sv.length - 1].identName === '남부', '저장 payload 에 표시 이름(앞뒤 공백 제거)이 없다');
      });
    },
  };
  test('표시 이름(R)①: 관리 화면 같은 통상명칭 체크(이름과 수 풍선)와 수, 표시 이름 열과 빈 표시, 기억 안 함, 표시 이름 찾기', () => dom.adminDup(PAIR));
  test('표시 이름(R)② [합친 글, 실제 창에 없는 조합, 앱에서 여는 길 없음, 지울지 사용자 결정 대기]: 단독 찾아보기에는 같은 이름 체크가 없다', () => dom.viewOnly(allSrc));
  test('표시 이름(R)③: 편집 창 표시 이름 칸(30자, 안내 글)과 저장 payload', () => dom.editField(PAIR));
  test('변이(R)①: 수를 같은 이름 전체로 세면 (R)① 이 잡는다', () => assert.rejects(() => dom.adminDup(
    mutatePair(PAIR, 'function offDupClashCount(list){ return offDupClashIds(list).size; }', 'function offDupClashCount(list){ const n = offDupNames(list); return (list || []).filter(c => n.has(catNameKey(c))).length; }')), /같은 이름 수/));
  test('변이(R)③b: 편집 창 칸 폭이 옛 6 이면 (R)③ 이 잡는다', () => assert.rejects(() => dom.editField(
    mutatePair(PAIR, '<input type="text" id="offEdIdent" maxlength="30"', '<input type="text" id="offEdIdent" maxlength="6"')), /maxlength 30/));
  test('변이(R)①b: 체크 이름이 같은 이름으로 돌아가면 (R)① 이 잡는다', () => assert.rejects(() => dom.adminDup(
    mutatePair(PAIR, '<input type="checkbox" id="offDup"> 같은 통상명칭 <span', '<input type="checkbox" id="offDup"> 같은 이름 <span')), /같은 통상명칭'이 아니다/));
  test('변이(R)①c: 수 풍선이 같은 이름으로 돌아가면 (R)① 이 잡는다', () => assert.rejects(() => dom.adminDup(
    mutatePair(PAIR, '`화면 이름이 겹치는 같은 통상명칭 과제 ${n}건`', '`화면 이름이 겹치는 같은 이름 과제 ${n}건`')), /수 풍선/));
  test('변이(R)③c: 편집 창 안내 글이 옛 문구로 돌아가면 (R)③ 이 잡는다', () => assert.rejects(() => dom.editField(
    mutatePair(PAIR, '비우면 통상명칭이 보입니다. 회사로 나가는 보고는 통상명칭입니다.', '비워 두면 통상명칭이 보입니다. 근태 보고에는 통상명칭으로 나갑니다.')), /안내 글/));
  test('변이(R)② [합친 글, 실제 창에 없는 조합, 앱에서 여는 길 없음, 지울지 사용자 결정 대기]: 체크를 늘 세우면 (R)② 가 잡는다', () => assert.rejects(() => dom.viewOnly(
    mutate(allSrc, "  wrap.classList.toggle('hidden', !on);", "  wrap.classList.toggle('hidden', false);")), /단독 찾아보기/));
  test('변이(R)③: 저장 payload 에서 표시 이름을 빼면 (R)③ 이 잡는다', () => assert.rejects(() => dom.editField(
    mutatePair(PAIR, "    identName: identNorm(val('offEdIdent')),", '')), /payload/));
}
