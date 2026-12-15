// 같은 통상명칭 과제의 근태(구조 26), docs/SAME-NAME-IDENT.md 결정 6, 7 과 6절 근태(2026-12-07 사용자 결정: 늘 한 블록).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 지키는 것(jsdom 브라우저, HOST=false):
//   ① 묶음: 통상명칭이 같은 내 과제는 표시 이름이 있든 없든 근태 목록에 한 줄(통상명칭, 첫 과제 자리)이다. 근태 창 payload 로도 같고
//      받은 목록을 다시 걸러도 같다. 과제가 하나뿐인 묶음은 배지가 없고 이름은 통상명칭이다(0.32.0, 표시 이름은 풍선과 추가 목록 아래 줄).
//   ② 대표 과제: 묶음의 과제 id 는 관리 화면 공식 순서(dbCatalog 순서)의 맨 앞 과제다. 내 과제 순서가 아니다. 공식 순서를 모르면 목록 순서.
//      일간 보고 기록 줄(atHoursPayload)과 주간 시간 줄(awHoursPayload)은 대표 과제 id 로 싣는다.
//   ③ 블록과 화면: 개인 일정 가져오기는 묶음 카드 하나와 블록 하나(기록은 목록 순서), 블록 머리와 카드 머리에 과제 수 배지(풍선에 묶인 과제 화면 이름),
//      과제 추가 목록은 통상명칭 아래 묶인 과제 화면 이름 줄(시안 B), 찾기는 묶인 과제 화면 이름으로도 된다.
//   ④ 되살리기: 묶음의 어느 과제 id 로 저장된 줄이든(새 보고 줄, 임시 저장, 주간 시간 줄, 주간 목록 막대) 묶음 하나로 돌아오고,
//      과제 id 없는 옛 글의 [통상명칭] 머리도 묶음 블록이다. 열린 블록은 대표 과제 id 로 맞춘다(atBlocksRename).
//   ⑤ 회사 글: 모양 그대로(`[통상명칭] : 시간` 과 내용), 같은 머리가 두 번 나가지 않고 표시 이름이 없다. 주간도 같다.
//   ⑥ 월간: 같은 통상명칭 공식 과제는 한 줄(대표 과제 id), 제목 통상명칭, 수행 기간은 합친 기간, 실적 글은 묶인 과제 글을 공식 순서로 잇는다.
//   ⑦ 이름 칸: 근태 이름은 늘 통상명칭(0.32.0), 꼬리표 없음, 고르기 글자 괄호 없음, 주간 왼쪽 목록과 편집 머리의 배지, 배지는 테두리 원(간격 5px).
//   ⑪ 0.32.0: 과제가 하나뿐인 묶음은 머리가 통상명칭이고 title 에 표시 이름, 과제 추가 목록은 표시 이름 아래 줄 하나,
//      묶음 아래 줄에서 표시 이름이 빈 과제는 계약명(.at-gc, 더 흐린 글자), 핀은 머리 줄 높이.
//   ⑨ 고정 과제: 묶인 과제 id 로 저장된 핀(옛 판)도 대표 과제 묶음 블록으로 열리고 선택 1개, 끄면 묶인 과제 id 까지 저장에서 빠진다.
//   ⑩ 찾기: 과제 추가 찾기, 기록 찾기, 보기 팝업 과제 찾기가 표시 이름과 통상명칭 둘 다로 찾는다.
//   (M) 변이: 위 계약이 각각 한 줄 변이로 깨진다(mutate + throwsBy).
// ★ 회사 사이트에는 아무것도 보내지 않는다. 과제 이름은 가짜다. jsdom 창은 시험마다 닫는다.
// 생략 규약: jsdom 이 없으면 등록되지 않고 skip(판정 없음)으로 계수된다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, readText } from './harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = loadPageSource('main');
const reportDb = readText(join(ROOT, 'widget', 'ReportDb.cs'));

function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다(리팩터로 사라졌다면 앵커를 갱신할 것): ' + find.slice(0, 120));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 120));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
const throwsBy = async (fn, re) => {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  assert.ok(err, '변이를 잡지 못했다(검사가 통과했다)');
  assert.ok(re.test(String(err && err.message)), '다른 까닭으로 실패했다: ' + String(err && err.message).slice(0, 300));
};

// ══ 호스트(정적) ════════════════════════════════════════════════════════
//  ComposeDaily: 같은 과제명 줄은 첫 자리에서 합친다(시간 합, 내용은 줄바꿈으로). 웹 atComposeParts 의 안전장치와 같은 꼴이다.
function hostCompose(cs) {
  const m = /internal static string ComposeDaily\(string\? memo, IReadOnlyList<ReportHourLine> lines\)\s*\{([\s\S]*?)\n        \}/.exec(cs);
  assert.ok(m, 'ComposeDaily 를 찾지 못했다');
  const b = m[1];
  assert.ok(/if \(!sum\.ContainsKey\(n\)\) \{ order\.Add\(n\); sum\[n\] = 0m; bodies\[n\] = new List<string>\(\); \}/.test(b) && /sum\[n\] \+= l\.Hours;/.test(b),
    '호스트 ComposeDaily 가 같은 과제명 줄을 합치지 않는다(같은 이름 시간 합)');
  assert.ok(/string\.Join\("\\n", bodies\[n\]\)/.test(b), '호스트 ComposeDaily 가 같은 과제명 내용을 줄바꿈으로 잇지 않는다');
  assert.ok(/foreach \(var n in order\)/.test(b), '호스트 ComposeDaily 가 처음 나온 자리 순서를 지키지 않는다');
}
test('같은이름 근태⑤b: 호스트 ComposeDaily 가 같은 과제명 줄을 합쳐 견준다(웹 글과 같은 꼴)', () => hostCompose(reportDb));
test('변이⑤b: 호스트 합치기를 빼면 ⑤b 가 잡는다', () => throwsBy(() => hostCompose(mutate(reportDb, '                sum[n] += l.Hours;\n', '')), /같은 이름 시간 합/));

//  정적: 쪼개 쓰던 장치(분리 상태 열쇠)가 남지 않았다
function noSplit(src) {
  for (const k of ['AT_SPLIT_SEP', 'atSplitNames', 'atSplitName', 'atSplitKey', 'atListName', 'awSplitAlias', 'awSplitHeads', 'awNamesByKey', 'progKey', 'function atNm('])
    assert.ok(!src.includes(k), '분리 상태 장치가 남았다: ' + k);
}
test('같은이름 근태⓪: 분리 상태 장치(열쇠 글자, 분리 판정, 주간 별칭)가 남지 않았다', () => noSplit(app));
test('변이⓪: 분리 판정 함수를 되살리면 ⓪ 이 잡는다', () => throwsBy(() => noSplit(mutate(app, 'function atGroupKey(name){', 'function atSplitNames(){ return new Set(); }\nfunction atGroupKey(name){')), /분리 상태 장치/));

// ══ jsdom ═════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('same-name-attend: jsdom 미설치, 같은 이름 근태 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const U1 = 'db-11111111-1111-4111-8111-111111111111', U2 = 'db-22222222-2222-4222-8222-222222222222';
  const U3 = 'db-33333333-3333-4333-8333-333333333333', U4 = 'db-44444444-4444-4444-8444-444444444444';
  const U5 = 'db-55555555-5555-4555-8555-555555555555', U6 = 'db-66666666-6666-4666-8666-666666666666';
  const SAME1 = '가상 통합 관제', SAME2 = '가상 물류 플랫폼', SINGLE = '가상 단독 체계', OTHER = '가상 현장 지원';
  const CA = '2026-07-01T00:00:00.000Z';
  //  내 과제 순서: U1, 개인, U3, U2, U4, U6. 공식 순서(dbCatalog): U2, U4, U3, U1, U6. 그래서 대표 과제는 내 순서의 앞 과제가 아니다(U2, U4).
  //  SAME1 은 표시 이름이 둘 다 있고(2차 구축, 유지보수), SAME2 는 둘 다 비었다. SINGLE 은 혼자인 과제(표시 이름 있음).
  //  o.gone: DB 에서 사라진 SAME1 과제(U5, 공식 순서 맨 앞이어도 대표 과제가 아니다)
  const catsFor = (o = {}) => {
    const L = [
      { id: U1, name: SAME1, ident: '2차 구축', source: 'db', color: '#3e5be0', desc: '', createdAt: CA },
      { id: 'c-k', name: OTHER, color: '#d97706', desc: '', createdAt: CA },
      { id: U3, name: SAME2, ident: '', source: 'db', color: '#5b6b7d', desc: '', createdAt: CA },
      { id: U2, name: SAME1, ident: '유지보수', source: 'db', color: '#2e9e6b', desc: '', createdAt: CA },
      { id: U4, name: SAME2, ident: '', source: 'db', color: '#a16207', desc: '', createdAt: CA },
      { id: U6, name: SINGLE, ident: '단독 표시', source: 'db', color: '#7c3aed', desc: '', createdAt: CA },
    ];
    if (o.gone) L.push({ id: U5, name: SAME1, ident: '옛 과제', source: 'db', dbGone: true, color: '#888888', desc: '', createdAt: CA });
    return L;
  };
  //  계약명(카탈로그 contractName): U3(표시 이름 빔)은 아래 줄이 계약명, U2(표시 이름 있음)는 표시 이름 그대로, U4 는 둘 다 비어 이름 그대로
  const CTR = { [U3]: '가상 물류 플랫폼 운영 용역', [U2]: '가상 통합 관제 유지보수 용역' };
  const DEV = { [U1]: ['2025-07-01', '2026-06-30'], [U2]: ['2026-03-01', '2026-12-31'], [U3]: ['2026-01-01', ''], [U4]: ['', '2027-02-28'], [U6]: ['2026-02-01', '2026-11-30'] };
  const catalogFor = (o = {}) => (o.noCatalog ? [] : (o.gone ? [U5] : []).concat([U2, U4, U3, U1, U6]).filter((id) => !(o.gone && id === U5 && false)).map((id) => {
    const c = catsFor(o).find((x) => x.id === id) || { id, name: SAME1, ident: '' };
    return { id, name: c.name.trim(), commonName: c.name.trim(), projectName: c.name.trim() + ' 사업 ' + id.slice(3, 7), ident: c.ident, source: 'db', contractName: CTR[id] || '',
             devStartDate: (DEV[id] || [])[0] || '', devEndDate: (DEV[id] || [])[1] || '' };
  }));
  function boot(src, o = {}) {
    const errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(src || app, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: vc,
      beforeParse(win) {
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;
        win.__realClose = win.close; win.close = function () {};
      },
    });
    const w = dom.window;
    const X = { w, doc: w.document, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), $$: (s) => [...w.document.querySelectorAll(s)], close: () => { try { w.__realClose.call(w); } catch (_) {} } };
    X.T = X.ev('todayYmd()');
    const E = (e) => Object.assign({ allDay: true, startTime: '', endTime: '', location: '', memo: '', hours: null, endDate: '', recur: null, recurExcept: [], createdAt: CA, updatedAt: CA }, e);
    const st = {
      categories: catsFor(o),
      entries: [E({ id: 'e-1', date: X.T, title: '설계 검토 회의', categoryId: U1 }), E({ id: 'e-2', date: X.T, title: '정기 점검', categoryId: U2 }),
                E({ id: 'e-3', date: X.T, title: '현장 확인', categoryId: 'c-k' }), E({ id: 'e-4', date: X.T, title: '단독 회의', categoryId: U6 })],
      todos: [], rooms: [], attendance: {},
    };
    X.ev('state = ' + JSON.stringify(st) + ';');
    X.ev('dbCatalog = ' + JSON.stringify(catalogFor(o)) + ';');
    X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && /^tc_(attWDraft|attDraft|attKind|awForm|attSet|awHead|attPin|awImSrc|pcal):/.test(k + ':')) localStorage.removeItem(k); } })()");
    return X;
  }
  async function withX(src, o, fn) {
    const X = boot(src, o);
    try { await fn(X); assert.deepStrictEqual(X.errors, [], '페이지 오류'); } finally { X.close(); }
  }
  const openDay = (X, saved) => { X.ev("pcSetTab('attend')"); X.ev(`atShowEditor(atBuildPayload(${JSON.stringify(X.T)}, ${saved ? JSON.stringify(saved) : 'null'}, false))`); };
  const LIST = 'atProjects().map(function(x){ return [x.key, x.name, atLabel(x.name, x.key), (x.mem || []).map(function(m){ return m.key; })]; })';
  const WANT = [[U2, SAME1, SAME1, [U2, U1]], ['c-k', OTHER, OTHER, []], [U4, SAME2, SAME2, [U4, U3]], [U6, SINGLE, SINGLE, []]];
  const MON = '2026-11-30';

  const C = {
    //  ① 묶음
    async group(src) {
      await withX(src, {}, async (X) => {
        assert.deepStrictEqual(X.evJSON(LIST), WANT,
          '근태 목록이 같은 통상명칭을 한 줄(통상명칭, 첫 과제 자리, 묶인 과제 mem)로 두지 않거나 근태 이름이 통상명칭이 아니다');
        //  근태 창 payload: 원본 목록(ord 포함)을 받아 같은 목록을 만든다. 받은 목록을 다시 걸러도 같다
        const P = X.evJSON(`atNormPayload(JSON.parse(JSON.stringify(atBuildPayload(${JSON.stringify(X.T)}, null, false))))`);
        const shape = (L) => L.map((x) => [x.key, x.name, (x.mem || []).map((m) => m.key), x.ident || '']);
        const want = [[U2, SAME1, [U2, U1], ''], ['c-k', OTHER, [], ''], [U4, SAME2, [U4, U3], ''], [U6, SINGLE, [], '단독 표시']];
        assert.deepStrictEqual(shape(P.projects), want, '근태 창 payload 로는 같은 통상명칭 묶음과 대표 과제를 알지 못한다');
        assert.deepStrictEqual(shape(X.evJSON(`atNormProjects(${JSON.stringify(P.projects)})`)), want, '근태 창이 받은 목록을 다시 거르면 묶음(mem)이나 대표 과제가 바뀐다');
        assert.deepStrictEqual(P.allProjects.map((x) => [x.key, x.name, x.rep, x.ident || '']),
          [[U1, SAME1, U2, ''], ['c-k', OTHER, 'c-k', ''], [U3, SAME2, U4, ''], [U2, SAME1, U2, ''], [U4, SAME2, U4, ''], [U6, SINGLE, U6, '단독 표시']],
          '과제 id 목록(allProjects)이 과제마다 묶음 이름과 대표 과제(rep)를 싣지 않거나 묶인 과제에 표시 이름을 남겼다');
        assert.deepStrictEqual(X.evJSON(`atNormProjectsAll(${JSON.stringify(P.allProjects)}).map(function(x){ return x.rep; })`), [U2, 'c-k', U4, U2, U4, U6], '과제 id 목록을 다시 거르면 대표 과제가 바뀐다(공식 순서를 잃었다)');
        //  묶인 과제 화면 이름(공식 순서): 표시 이름, 비면 통상명칭
        assert.deepStrictEqual(X.evJSON(`atMemNames(atMemOf('${U1}'))`), ['유지보수', '2차 구축'], '묶인 과제 화면 이름이 공식 순서의 표시 이름이 아니다');
        assert.deepStrictEqual(X.evJSON(`atMemNames(atMemOf('${U3}'))`), [SAME2, SAME2], '표시 이름이 빈 묶인 과제의 화면 이름이 통상명칭이 아니다');
        assert.strictEqual(X.evJSON(`atMemOf('${U6}')`), null, '혼자인 과제를 묶음으로 본다');
        //  묶음 열쇠는 앞뒤 공백을 뺀 통상명칭
        assert.deepStrictEqual(X.evJSON(`atNormProjects([{ key: 'a', name: '가상 공백', ord: 1 }, { key: 'b', name: ' 가상 공백 ', ord: 0 }]).map(function(x){ return [x.key, (x.mem || []).length]; })`), [['b', 2]],
          '앞뒤 공백만 다른 통상명칭이 한 묶음(한 줄)이 아니다');
      });
    },
    //  ② 대표 과제
    async rep(src) {
      await withX(src, {}, async (X) => {
        const d = X.evJSON(`atHoursPayload([{ name: '${SAME1}', catId: '${U1}', hours: 3, text: '- 가' }, { name: '${SINGLE}', catId: '${U6}', hours: 1, text: '' }])`);
        assert.deepStrictEqual(d, [{ name: SAME1, catUid: U2, projectUid: U2.slice(3), hours: 3, body: '- 가' }, { name: SINGLE, catUid: U6, projectUid: U6.slice(3), hours: 1, body: '' }],
          '일간 보고 기록 줄이 묶음의 대표 과제 id(공식 순서 맨 앞)로 가지 않는다');
        const w = X.evJSON(`awHoursPayload(${JSON.stringify([SAME1, OTHER, SAME2])}, ${JSON.stringify({ [SAME1]: 12, [OTHER]: 4, [SAME2]: 8 })}, awProjects())`);
        assert.deepStrictEqual(w, [{ name: SAME1, catUid: U2, projectUid: U2.slice(3), hours: 12 }, { name: OTHER, catUid: 'c-k', projectUid: '', hours: 4 }, { name: SAME2, catUid: U4, projectUid: U4.slice(3), hours: 8 }],
          '주간 시간 줄이 묶음의 대표 과제 id 로 가지 않는다');
      });
      //  공식 순서를 모르면(카탈로그 없음) 목록 순서의 앞 과제
      await withX(src, { noCatalog: true }, async (X) => {
        assert.deepStrictEqual(X.evJSON('atProjects().map(function(x){ return x.key; })'), [U1, 'c-k', U3, U6], '공식 순서를 모를 때 대표 과제가 목록 순서의 앞 과제가 아니다');
      });
      //  DB 에서 사라진 과제는 공식 순서가 앞이어도 대표 과제도, 묶인 과제 줄도 아니다
      await withX(src, { gone: true }, async (X) => {
        assert.deepStrictEqual(X.evJSON(LIST)[0], [U2, SAME1, SAME1, [U2, U1]], 'DB 에서 사라진 과제가 대표 과제가 되었거나 묶인 과제 줄에 남았다');
        assert.strictEqual(X.evJSON(`atRepKey('${U5}')`), U2, 'DB 에서 사라진 과제 id 가 묶음으로 돌아오지 않는다');
      });
    },
    //  ③ 블록과 화면
    async screen(src) {
      await withX(src, {}, async (X) => {
        openDay(X);
        const B = X.evJSON('ATE.blocks.map(function(b){ return [b.name, b.catId, b.text]; })');
        assert.deepStrictEqual(B.map((b) => [b[0], b[1]]), [[SAME1, U2], [OTHER, 'c-k'], [SINGLE, U6]], '개인 일정 가져오기가 같은 통상명칭 과제를 블록 하나(대표 과제 id)로 두지 않는다');
        assert.ok(B[0][2].indexOf('설계 검토 회의') >= 0 && B[0][2].indexOf('정기 점검') > B[0][2].indexOf('설계 검토 회의'), '묶음 블록 내용에 두 과제 기록이 목록 순서대로 들어가지 않았다: ' + B[0][2]);
        const heads = X.$$('#atBlocks .at-blk[data-bi] .at-bh').map((h) => [h.querySelector('.at-bn').textContent, (h.querySelector('.at-gn') || {}).textContent || '', (h.querySelector('.at-gn') || { title: '' }).title]);
        assert.deepStrictEqual(heads, [[SAME1, '2', '유지보수, 2차 구축'], [OTHER, '', ''], [SINGLE, '', '']],
          '블록 머리가 통상명칭과 과제 수 배지(풍선에 묶인 과제 화면 이름)가 아니거나 혼자인 과제 머리가 통상명칭이 아니다');
        //  가져오기 카드: 묶음은 카드 하나, 머리 [통상명칭] 과 배지
        const cards = X.$$('#atCards .at-cnm').map((e) => [e.firstChild && e.firstChild.nodeType === 3 ? e.firstChild.textContent : e.textContent, (e.querySelector('.at-gn') || {}).textContent || '']);
        assert.deepStrictEqual(cards, [['[' + SAME1 + ']', '2'], ['[' + OTHER + ']', ''], ['[' + SINGLE + ']', '']], '가져오기 카드가 묶음 하나([통상명칭]과 배지)가 아니다');
        //  풍선(0.32.0): 과제가 하나뿐인 묶음의 표시 이름만 머리 title 에(블록 머리, 가져오기 카드 머리). 묶음은 배지 풍선이 있어 머리 title 이 없다
        const tips = (sel) => X.$$(sel).map((e) => e.getAttribute('title') || '');
        //  블록 머리는 title 이 늘 있다(docs/TEXT-FIT.md S5): 표시 이름이 없으면 보이는 이름 그대로
        assert.deepStrictEqual(tips('#atBlocks .at-blk[data-bi] .at-bn'), [SAME1, OTHER, '단독 표시'], '블록 머리 풍선(title)이 과제가 하나뿐인 묶음의 표시 이름이 아니거나 보이는 이름이 아니다');
        assert.deepStrictEqual(tips('#atCards .at-cnm'), ['', '', '단독 표시'], '가져오기 카드 머리 풍선(title)이 과제가 하나뿐인 묶음의 표시 이름이 아니다');
        const dotOf = (sel) => (X.$(sel) || { style: {} }).style.background;
        assert.strictEqual(dotOf('#atCards .at-card .at-dot'), dotOf('#atBlocks .at-blk[data-bi] .at-dot'), '가져오기 카드의 묶음 색 점이 블록 색 점(묶음 색)과 다르다');
        assert.ok(!/pjn/.test(X.$('#atCards').innerHTML + X.$('#atBlocks').innerHTML), '꼬리표 표시가 남았다');
        //  과제 추가 목록(시안 B): 통상명칭 아래 묶인 과제 화면 이름 줄
        X.$('#atAdd').click();
        const items = X.$$('#atAddList [data-addname]').map((e) => [e.dataset.addname, e.querySelector('.cat-nm').textContent, [...e.querySelectorAll('.at-gm > span')].map((s) => s.textContent)]);
        assert.deepStrictEqual(items.map((r) => [r[0], r[1], r[0] === SAME2 ? r[2].slice(0, 1) : r[2]]), [[SAME1, SAME1, ['유지보수', '2차 구축']], [OTHER, OTHER, []], [SAME2, SAME2, [SAME2]], [SINGLE, SINGLE, ['단독 표시']]],
          '과제 추가 목록이 묶음 한 줄(통상명칭 아래 묶인 과제 화면 이름)이 아니거나 혼자인 과제가 통상명칭 아래 표시 이름 한 줄이 아니다');
        //  표시 이름이 빈 묶인 과제(U3)는 아래 줄이 머리와 같아지므로 계약명(.at-gc), 계약명도 빈 과제(U4)는 이름 그대로(0.32.0)
        const subs = X.$$('#atAddList [data-addname]').find((e) => e.dataset.addname === SAME2);
        assert.deepStrictEqual([...subs.querySelectorAll('.at-gm > span')].map((s) => [s.textContent, s.className]), [[SAME2, ''], ['가상 물류 플랫폼 운영 용역', 'at-gc']],
          '표시 이름이 빈 묶인 과제의 아래 줄이 계약명(.at-gc)이 아니거나 계약명이 빈 과제가 이름이 아니다');
        assert.ok(X.$$('#atAddList .at-gc').length === 1, '표시 이름이 있는 줄에도 계약명 줄(.at-gc)이 붙었다');
        //  아래 줄이 있는 줄은 위로 맞춘다(.at-mg), 보통 줄(OTHER)은 아니다
        const cls = (n) => X.$$('#atAddList [data-addname]').find((e) => e.dataset.addname === n).classList.contains('at-mg');
        assert.deepStrictEqual([cls(SAME1), cls(OTHER), cls(SINGLE)], [true, false, true], '아래 줄이 있는 줄만 .at-mg 가 아니다');
        const q = X.$('#atAddQ'), find = (t) => { q.value = t; q.dispatchEvent(new X.w.Event('input', { bubbles: true })); return X.$$('#atAddList [data-addname]').map((e) => e.dataset.addname); };
        assert.deepStrictEqual(find('유지보수'), [SAME1], '과제 추가 찾기가 묶인 과제 화면 이름으로 찾지 못한다');
        assert.deepStrictEqual(find('단독 표시'), [SINGLE], '과제 추가 찾기가 표시 이름으로 찾지 못한다');
        assert.deepStrictEqual(find('통합 관제'), [SAME1], '과제 추가 찾기가 통상명칭으로 찾지 못한다');
      });
    },
    //  ④ 되살리기
    async restore(src) {
      await withX(src, {}, async (X) => {
        for (const id of [U1, U2]) {
          const sv = { memo: '', content: `[${SAME1}] : 3\n- 가`, lines: [{ catUid: id, name: SAME1, hours: 3, body: '- 가' }] };
          const r = X.evJSON(`atSavedParts(${JSON.stringify(sv)}, atProjNames(), atProjectsAll())`);
          assert.deepStrictEqual(r.blocks.map((b) => [b.name, b.catId, b.hours, b.text]), [[SAME1, U2, 3, '- 가']], '새 보고의 줄(' + id.slice(3, 7) + ')이 묶음 블록(대표 과제 id)으로 돌아오지 않는다');
        }
        //  과제 id 없는 옛 글의 [통상명칭] 머리도 묶음 블록
        const old = X.evJSON(`atSavedParts({ content: '[${SAME1}] : 5\\n- 가\\n\\n[${OTHER}] : 2\\n- 다' }, atProjNames(), atProjectsAll())`);
        assert.deepStrictEqual(old.blocks.map((b) => [b.name, b.catId]), [[SAME1, U2], [OTHER, 'c-k']], '옛 글의 [통상명칭] 머리가 묶음 블록으로 돌아오지 않는다');
        //  임시 저장(묶인 과제 id)과 열린 블록 맞추기
        const k = X.evJSON(`atBlocksKnown([{ name: '${SAME1}', catId: '${U1}', hours: 1, text: 'x' }], atProjectsAll())`);
        assert.deepStrictEqual(k.map((b) => [b.name, b.catId]), [[SAME1, U2]], '임시 저장 블록이 묶음 블록(대표 과제 id)으로 돌아오지 않는다');
        const rn = X.evJSON(`(function(){ var b = [{ name: '${SAME1}', catId: '${U1}', hours: 1, text: 'x' }]; var ch = atBlocksRename(b, atProjectsAll()); return [ch, b[0].catId]; })()`);
        assert.deepStrictEqual(rn, [true, U2], '열린 블록이 대표 과제 id 로 맞춰지지 않는다');
        //  주간: 묶인 과제마다 저장된 시간 줄은 묶음 하나로 더한다
        const ws = { subject: '12월 첫째주', content: '', endwork: '', plan: '', meeting: '', hours: [{ name: SAME1, catUid: U1, hours: 12 }, { name: SAME1, catUid: U2, hours: 8 }] };
        const f = X.evJSON(`awFromSaved(${JSON.stringify(ws)}, awProjNames(), '${MON}', '', awProjectsAll())`);
        assert.deepStrictEqual([f.hrs, f.hours], [[SAME1], { [SAME1]: 20 }], '주간 시간 줄이 묶음 하나로 더해지지 않는다');
        assert.deepStrictEqual(X.evJSON(`awImHours(${JSON.stringify(ws)})`), { [SAME1]: 20 }, '주간 가져올 시간이 묶음 하나로 더해지지 않는다');
        const t = X.evJSON(`awWeekTasks(${JSON.stringify(ws)}, null, awProjects())`);
        assert.deepStrictEqual(t.map((x) => [x.key, x.name, x.hours]), [[U2, SAME1, 20]], '주간 목록 막대가 묶음 하나(대표 과제)가 아니다');
        //  주간 일간 모으기: 날마다 다른 과제 id 로 저장된 줄도 묶음 하나
        const rows = [{ date: '2026-12-01', content: '', memo: '', lines: [{ catUid: U1, name: SAME1, hours: 2, body: '- 월' }] },
                      { date: '2026-12-02', content: '', memo: '', lines: [{ catUid: U2, name: SAME1, hours: 3, body: '- 화' }] }];
        const c = X.evJSON(`awDailyCollect(${JSON.stringify(rows)}, awProjNames(), awProjectsAll())`);
        assert.deepStrictEqual([c.prog.map((p) => [p.name, p.text]), c.hours], [[[SAME1, '- 월\n\n- 화']], { [SAME1]: 5 }], '주간 일간 모으기가 묶인 과제 줄을 묶음 하나로 모으지 않는다');
      });
    },
    //  ⑤ 회사 글
    async company(src) {
      await withX(src, {}, async (X) => {
        openDay(X);
        const t = X.ev('atCompose(ATE.blocks, "")');
        assert.strictEqual(t, `[${SAME1}] : 0\n- 설계 검토 회의\n- 정기 점검\n\n[${OTHER}] : 0\n- 현장 확인\n\n[${SINGLE}] : 0\n- 단독 회의`, '일간 회사 글 모양이 바뀌었거나 묶음 내용이 한 머리에 없다');
        assert.strictEqual(t.split('[' + SAME1 + ']').length - 1, 1, '같은 머리가 두 번 나간다');
        for (const bad of ['2차 구축', '유지보수', '단독 표시']) assert.ok(!t.includes(bad), '일간 회사 글에 표시 이름이 들어갔다: ' + bad);
        //  안전장치: 이름이 같은 블록이 있어도 한 머리
        const two = X.ev(`atCompose([{ name: '${SAME1}', catId: '${U2}', hours: 3, text: '- 가' }, { name: '${SAME1}', catId: '${U2}', hours: 2, text: '- 나' }], '')`);
        assert.strictEqual(two, `[${SAME1}] : 5\n- 가\n- 나`, '이름이 같은 블록이 회사 글에 두 머리로 나간다');
        //  주간: 묶음 한 과제
        const blk = { tasks: [{ catUid: U2, name: SAME1, prog: '- 설계', todo: '', plan: '- 점검', hours: 12 }, { catUid: 'c-k', name: OTHER, prog: '- 확인', todo: '', plan: '', hours: 4 }] };
        const c = X.evJSON(`awCompose({ form: 'blk', blk: ${JSON.stringify(blk)}, heads: {}, meet: '' })`);
        assert.deepStrictEqual([c.endwork, c.planwork, c.content], [`[${SAME1}]\n- 설계\n\n[${OTHER}]\n- 확인`, `[${SAME1}]\n- 점검`, `[${SAME1}] : 12\n[${OTHER}] : 4\n-----\n합계 : 16`], '주간 회사 글 모양이 바뀌었다');
        for (const s of [c.endwork, c.planwork, c.content]) assert.ok(!/2차 구축|유지보수/.test(s), '주간 회사 글에 표시 이름이 들어갔다');
      });
    },
    //  ⑨ 고정 과제(핀): 대표가 아닌 묶인 과제 id(U1)로 저장된 핀
    async pin(src) {
      await withX(src, {}, async (X) => {
        const store = () => JSON.parse(X.ev("localStorage.getItem('tc_attPin:me')") || 'null');
        X.ev(`localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'daily.auto': 'none' } }))`);
        X.ev(`localStorage.setItem('tc_attPin:me', JSON.stringify({ v: 1, ids: ['${U1}'] }))`);
        assert.deepStrictEqual(X.evJSON('[...atPinLoad()]'), [U2], '묶인 과제 id 로 저장된 핀을 대표 과제 id 로 읽지 않는다');
        assert.strictEqual(X.ev('atsPinText()'), '선택 1개', '묶인 과제 id 로 저장된 핀의 설정 창 개수가 1 이 아니다');
        openDay(X);
        assert.deepStrictEqual(X.evJSON('ATE.blocks.map(function(b){ return [b.name, b.catId]; })'), [[SAME1, U2]], '묶인 과제 id 로 고정한 과제가 묶음 블록(대표 과제 id)으로 열리지 않는다');
        const pb = X.$$('#atBlocks button.at-pin[data-pin]').find((b) => b.dataset.pin === U2);
        assert.ok(pb && pb.classList.contains('on') && pb.getAttribute('aria-pressed') === 'true', '묶음 블록 머리의 핀 단추가 켜져 보이지 않는다');
        X.ev(`atPinToggle('${U2}')`);
        assert.deepStrictEqual(store().ids, [], '핀을 끄면 묶인 과제 id 까지 저장에서 빠지지 않는다');
        assert.strictEqual(X.ev('atsPinText()'), '선택 0개', '핀을 끈 뒤 설정 창 개수가 0 이 아니다');
        X.ev(`atPinToggle('${U2}')`);
        assert.deepStrictEqual([store().ids, X.ev('atsPinText()')], [[U2], '선택 1개'], '핀을 다시 켜면 대표 과제 id 하나로 저장되지 않는다');
        //  묶인 과제 둘 다 저장돼 있어도 한 묶음(선택 1개), 끄면 둘 다 빠진다
        X.ev(`localStorage.setItem('tc_attPin:me', JSON.stringify({ v: 1, ids: ['${U1}', '${U2}', '${U6}'] }))`);
        assert.strictEqual(X.ev('atsPinText()'), '선택 2개', '같은 묶음의 과제 id 둘이 고정 과제 둘로 세어진다');
        X.ev(`atPinToggle('${U2}')`);
        assert.deepStrictEqual(store().ids, [U6], '핀을 끄면 묶인 과제 id 까지 저장에서 빠지지 않는다(둘 다 저장된 경우)');
      });
    },
    //  ⑩ 찾기: 표시 이름과 통상명칭 둘 다
    async search(src) {
      await withX(src, {}, async (X) => {
        openDay(X);
        X.$('#atAdd').click();
        const q = X.$('#atAddQ'), find = (t) => { q.value = t; q.dispatchEvent(new X.w.Event('input', { bubbles: true })); return X.$$('#atAddList [data-addname]').map((e) => e.dataset.addname); };
        assert.deepStrictEqual(find('단독 체계'), [SINGLE], '과제 추가 찾기가 묶이지 않은 과제를 통상명칭으로 찾지 못한다');
        assert.deepStrictEqual(find('단독 표시'), [SINGLE], '과제 추가 찾기가 표시 이름으로 찾지 못한다');
        const rec = (t) => { X.ev("searchScope = 'personal'; searchMode = 'keyword'"); X.$('#sInput').value = t; X.ev('runSearch()'); return X.$('#sSummary').textContent; };
        assert.ok(/1개/.test(rec('단독 체계')), '기록 찾기가 과제 통상명칭으로 찾지 못한다: ' + rec('단독 체계'));
        assert.ok(/1개/.test(rec('단독 표시')), '기록 찾기가 과제 표시 이름으로 찾지 못한다: ' + rec('단독 표시'));
        const fb = (t) => X.evJSON(`FB_SRC.rows(${JSON.stringify(t)}).filter(function(r){ return r.kind === 'opt'; }).map(function(r){ return r.id; })`);
        assert.deepStrictEqual([fb('단독 체계'), fb('단독 표시')], [[U6], [U6]], '보기 팝업 과제 찾기가 표시 이름과 통상명칭 둘 다로 찾지 못한다');
      });
    },
    //  ⑥ 월간
    async monthly(src) {
      await withX(src, {}, async (X) => {
        assert.deepStrictEqual(X.evJSON('rptMRows()'), [{ id: U2, ids: [U2, U1] }, { id: U4, ids: [U4, U3] }, { id: U6, ids: [U6] }], '월간 과제 줄이 같은 통상명칭 묶음 한 줄(대표 과제, 공식 순서)이 아니다');
        assert.strictEqual(X.ev(`rptMTerm('${U2}').text`), '2025/07 ~ 2026/12', '묶음 줄 수행 기간이 합친 기간(가장 이른 시작, 가장 늦은 끝)이 아니다');
        assert.strictEqual(X.ev(`rptMTerm('${U4}').text`), '2026/01 ~ 2027/02', '빈 날이 섞인 묶음 기간이 틀렸다');
        assert.strictEqual(X.ev(`rptMTerm('${U6}').text`), '2026/02 ~ 2026/11', '혼자인 과제 기간이 바뀌었다');
        //  실적 글: [통상명칭] 머리(내 순서 앞 과제 U1 로 맞음)와 U2 사업명 머리가 한 줄에 공식 순서(U2 글 먼저)로
        const ew = `[${SAME1}]\\n- 설계 진행\\n\\n[${SAME1} 사업 2222]\\n- 정기 점검 진행\\n\\n[${SINGLE}]\\n- 단독 진행`;
        const parsed = X.evJSON(`parseNetcusWeekly([{ endwork: '${ew}', content: '[${SAME1}] : 5\\n[${SINGLE}] : 2', title: '12월 첫째주', period: '2026-11-30 ~ 2026-12-05', regdate: '' }], state.categories)`);
        const w = X.evJSON(`(function(){ var r = rptMBuildWeek(${JSON.stringify(parsed)}); return { unid: r.unid.map(function(u){ return u.name; }), keys: [...r.proj.keys()], u2: r.proj.get('${U2}') }; })()`);
        assert.deepStrictEqual([w.unid, w.keys], [[], [U2, U4, U6]], '월간 실적 글이 묶음 줄로 모이지 않았거나 미식별로 갔다');
        assert.ok(w.u2.indexOf('정기 점검 진행') >= 0 && w.u2.indexOf('설계 진행') > w.u2.indexOf('정기 점검 진행'), '묶음 줄 실적 글이 묶인 과제 글을 공식 순서로 잇지 않는다: ' + w.u2);
        //  문서 payload: 묶음은 한 표(제목 통상명칭, 합친 기간)
        const p = X.evJSON(`(function(){ var S = rptMFresh('2026-11-01', '2026-11-30', 'cal'); rptMStoreRead('cal', S.from, S.to, ${JSON.stringify(parsed)}, 1); S.fillSrc = 'cal'; S.order.forEach(function(id){ S.checked[id] = true; }); return rptMPayload(S).projects.map(function(x){ return [x.uid, x.title, x.term, x.actual.length > 0]; }); })()`);
        assert.deepStrictEqual(p, [[U2, SAME1, '2025/07 ~ 2026/12', true], [U4, SAME2, '2026/01 ~ 2027/02', false], [U6, SINGLE, '2026/02 ~ 2026/11', true]], '월간 문서가 같은 통상명칭을 한 표(제목 통상명칭, 합친 기간)로 두지 않는다');
        //  미식별 고르기 칸도 줄마다 하나
        const f = X.ev('String(rptMRenderUnid)');
        assert.ok(/const rows = rptMRows\(\);/.test(f) && /r\.ids\.length > 1 \? rptMCatName\(r\.id\)/.test(f), '미식별 고르기 칸이 월간 줄(묶음 하나, 통상명칭)을 쓰지 않는다');
      });
    },
  };

  //  근태 주간 과제별 왼쪽 목록 이름과 목록 카드 범례 이름(소스 글자)
  const TL_NAME = '<span class="cat-nm"\' + atIdentAttr(t.name, t.catUid || awKeyOfName(t.name), t.name) + \'>\' + esc(atLabel(t.name, t.catUid)) + atGroupBadge(t.catUid || awKeyOfName(t.name)) + \'</span><small>';
  const LG_NAME = '<span class="aw-ln" title="\' + esc(atLabel(t.name)) + \'">\' + esc(atLabel(t.name)) + \'</span><span class="aw-lh">';   // 2026-12-11 범례 격자(이름, 시간)
  const HR_NAME = "atIdentAttr(n, k, n) + '>' + lb + atGroupBadge(k) + '</span>'";
  const ED_HEAD = "<span class=\"at-bn\"' + atIdentAttr(t.name, t.catUid || (x && x.key), t.name) + '>' + nm + '</span>' + atGroupBadge(t.catUid || (x && x.key))";
  //  ⑦ 이름 칸
  const Q = {
    async fitName(src) {
      await withX(src, {}, async (X) => {
        assert.strictEqual(X.ev(`projNameHtml(${JSON.stringify(SAME1)}, '2차<구축', true)`), '2차&lt;구축', 'HTML 판이 표시 이름 글자(이스케이프)가 아니다');
        assert.strictEqual(X.ev(`projNameHtml(${JSON.stringify(SAME1)}, '')`), SAME1, '표시 이름이 없는 과제의 HTML 판이 통상명칭이 아니다');
        assert.ok(!/pjn-id|identBoldHtml|class="pjn2?"|\.pjn2?\{/.test(src), '꼬리표 표시(.pjn-id, identBoldHtml)가 남았다');
        assert.ok(src.includes('<span>${projNameHtml(name, ident, true)}</span>'), '주간 막대 표 이름 칸이 표시 이름(projNameHtml)을 쓰지 않는다');
        assert.ok(!/function wrFitName\b/.test(src) && /\.wr-name span\{[^}]*overflow-wrap:anywhere/.test(src) && !/\.wr-name span\{[^}]*ellipsis/.test(src), '주간 막대 표 이름 칸에 말줄임이 남았다');
        assert.ok(/\.aw-tl \.cat-nm\{[^}]*overflow-wrap:anywhere/.test(src) && !/\.aw-tl \.cat-nm\{[^}]*ellipsis/.test(src) && !/\.aw-hn\{[^}]*ellipsis/.test(src), '근태 주간 왼쪽 목록에 말줄임이 남았다');
        assert.ok(src.includes(HR_NAME), '근태 주간 시간 목록 이름이 통상명칭(풍선에 표시 이름)과 묶음 배지가 아니다');
        assert.ok(src.includes(TL_NAME), '근태 주간 과제별 왼쪽 목록 이름이 통상명칭(풍선에 표시 이름)과 묶음 배지가 아니다');
        assert.ok(src.includes(ED_HEAD), '근태 주간 편집 머리에 묶음 배지가 없다');
        assert.ok(src.includes(LG_NAME), '근태 주간 목록 카드 범례 이름이 통상명칭이 아니다');
        assert.ok(!/atIdentOf\(t\.key\)/.test(src), '근태 주간 목록 카드에 표시 이름이 남았다');
        assert.strictEqual(X.ev(`projOptName(${JSON.stringify(SAME1)}, '2차 구축')`), '2차 구축', '고르기 글자가 표시 이름(괄호 없음)이 아니다');
        assert.strictEqual(X.ev(`projOptName(${JSON.stringify(OTHER)}, '')`), OTHER, '표시 이름이 없는 과제의 고르기 글자가 바뀌었다');
        //  배지 모양(0.32.0): 테두리만 있는 작은 원(배경 투명, 1.5px 테두리, 진한 글자), 높이는 옛 알약과 같은 17px. 풍선은 묶인 과제 화면 이름
        const gn = (/\.at-gn\{([^}]*)\}/.exec(src) || [])[1] || '';
        assert.ok(/background:transparent/.test(gn) && /border:1\.5px solid/.test(gn) && /color:var\(--text\)/.test(gn) && /height:17px/.test(gn) && /box-sizing:border-box/.test(gn)
          && /border-radius:999px/.test(gn) && /font-size:var\(--fs-micro\)/.test(gn) && /margin-left:5px/.test(gn), '묶음 배지 CSS 가 테두리 원(배경 투명, 1.5px 테두리, 높이 17px, 간격 5px)이 아니다');
        //  블록 머리는 .at-bh 의 gap 8px 이 있어 배지 앞 여백을 줄여 세 곳 모두 5px
        assert.ok(/\.at-bh\{[^}]*gap:8px/.test(src) && src.includes('.at-bh .at-bn+.at-gn{margin-left:-3px}'), '블록 머리의 이름과 배지 간격이 5px(gap 8px - 3px)이 아니다');
        //  과제 추가 목록(0.32.0): 핀은 머리 줄 높이(줄 위로 맞춤), 계약명 줄은 아래 줄(--muted)보다 흐린 글자
        assert.ok(src.includes('.at-mrow{display:flex;align-items:flex-start;gap:2px}') && src.includes('.at-mrow>.at-pin{margin-top:3px}'), '과제 추가 목록의 핀이 머리 줄 높이가 아니다');
        assert.ok(src.includes('.at-gm>.at-gc{color:var(--faint-text)}') && /\.at-gm\{[^}]*color:var\(--muted\)/.test(src), '계약명 줄(.at-gc)이 아래 줄보다 흐린 글자가 아니다');
        assert.strictEqual(X.ev(`atGroupBadge('${U1}')`), '<span class="at-gn" title="유지보수, 2차 구축">2</span>', '묶음 배지가 과제 수와 풍선(묶인 과제 화면 이름)이 아니다');
        assert.strictEqual(X.ev(`atGroupBadge('${U6}')`), '', '혼자인 과제에 배지가 붙었다');
        //  미정 블록 고르기 칸: 묶음은 통상명칭 한 줄, 혼자인 과제는 표시 이름
        openDay(X, { status: '1', overtime: 0, content: '[가상 모르는 과제] : 5\n- 가', sentAt: '2026-12-01T09:00:00.000Z' });
        const opts = X.$$('#atBlocks select.at-bpick option').map((o) => [o.value, o.textContent]).filter((o) => o[0]);
        assert.deepStrictEqual(opts, [[SAME1, SAME1], [OTHER, OTHER], [SAME2, SAME2], [SINGLE, SINGLE]], '미정 블록 고르기 칸이 묶음 한 줄(통상명칭)이 아니거나 근태 이름이 통상명칭이 아니다');
      });
    },
    //  주간 화면(과제별 왼쪽 목록, 편집 머리, 과제 추가 목록)
    async weekly(src) {
      await withX(src, {}, async (X) => {
        X.ev("pcSetTab('attend')");
        X.ev(`awShowEditor(awBuildPayload('${MON}', null))`);
        X.ev(`AWE.form = 'blk'; AWE.blk = { tasks: [awTaskNorm({ catUid: '${U2}', name: '${SAME1}', prog: '- 가', hours: 3 }), awTaskNorm({ catUid: '${U6}', name: '${SINGLE}', hours: 1 })] }; AWE.cur = '${SAME1}'; AWE.view = 'task'; awRender();`);
        const rows = X.$$('#awPaRows .aw-tl').map((b) => [b.querySelector('.cat-nm').firstChild.textContent, (b.querySelector('.at-gn') || {}).textContent || '', b.querySelector('.cat-nm').getAttribute('title')]);
        assert.deepStrictEqual(rows, [[SAME1, '2', SAME1], [SINGLE, '', '단독 표시']], '주간 과제별 왼쪽 목록이 통상명칭과 배지(묶음)가 아니거나 혼자인 과제의 풍선이 표시 이름이 아니다');
        const hd = X.$('#awPa .aw-pa-ed .at-bh');
        assert.ok(hd && hd.querySelector('.at-bn').textContent === SAME1 && (hd.querySelector('.at-gn') || {}).textContent === '2', '주간 편집 머리가 통상명칭과 배지가 아니다');
        X.ev("awAddOpen('blk')");
        const items = X.$$('#awAddList [data-awaddname]').map((e) => [e.dataset.awaddname, [...e.querySelectorAll('.at-gm > span')].map((s) => s.textContent)]);
        assert.deepStrictEqual(items, [[SAME1, ['유지보수', '2차 구축']], [OTHER, []], [SAME2, [SAME2, '가상 물류 플랫폼 운영 용역']], [SINGLE, ['단독 표시']]], '주간 과제 추가 목록이 묶음 한 줄(묶인 과제 줄, 표시 이름이 빈 과제는 계약명)이 아니거나 혼자인 과제의 표시 이름 아래 줄이 없다');
        const q = X.$('#awAddQ'); q.value = '2차 구축'; q.dispatchEvent(new X.w.Event('input', { bubbles: true }));
        assert.deepStrictEqual(X.$$('#awAddList [data-awaddname]').map((e) => e.dataset.awaddname), [SAME1], '주간 과제 추가 찾기가 묶인 과제 화면 이름으로 찾지 못한다');
      });
    },
  };

  test('같은이름 근태①: 같은 통상명칭은 표시 이름과 상관없이 근태 목록 한 줄(근태 창 payload, 다시 거르기 포함), 혼자인 과제는 보통 과제', () => C.group(app));
  test('같은이름 근태②: 대표 과제는 공식 순서 맨 앞(내 과제 순서 아님, 사라진 과제 제외, 모르면 목록 순서), 일간과 주간 기록 줄은 대표 과제 id', () => C.rep(app));
  test('같은이름 근태③: 가져오기 카드와 블록은 묶음 하나, 머리와 카드에 과제 수 배지, 과제가 하나뿐인 묶음은 통상명칭과 표시 이름 풍선, 과제 추가 목록의 아래 줄(계약명 줄 포함)과 찾기', () => C.screen(app));
  test('같은이름 근태④: 묶인 어느 과제 id 의 줄이든(새 보고, 옛 글, 임시 저장, 주간 시간 줄, 주간 목록, 일간 모으기) 묶음 하나로 돌아온다', () => C.restore(app));
  test('같은이름 근태⑤: 회사 글 모양은 그대로이고 같은 머리가 두 번 나가지 않으며 표시 이름이 없다(일간, 주간)', () => C.company(app));
  test('같은이름 근태⑥: 월간은 같은 통상명칭 한 줄(제목 통상명칭, 합친 기간, 실적 글은 공식 순서로 이음)', () => C.monthly(app));
  test('같은이름 근태⑨: 묶인 과제 id 로 저장된 핀도 묶음 블록으로 열리고 선택 1개, 끄면 묶인 과제 id 까지 빠진다', () => C.pin(app));
  test('같은이름 근태⑩: 과제 추가 찾기, 기록 찾기, 보기 팝업 찾기가 표시 이름과 통상명칭 둘 다로 찾는다', () => C.search(app));
  test('같은이름 근태⑦: 근태 이름은 통상명칭, 꼬리표 없음, 배지 모양(테두리 원, 간격 5px)과 풍선, 핀 높이, 계약명 줄 색, 미정 블록 고르기 칸', () => Q.fitName(app));
  test('같은이름 근태⑧: 주간 과제별 왼쪽 목록과 편집 머리의 배지, 주간 과제 추가 목록의 묶인 과제 줄과 찾기', () => Q.weekly(app));

  test('변이①: 묶인 과제(mem)를 싣지 않으면 ① 이 잡는다', () => throwsBy(() => C.group(mutate(app, '              : e.live.length > 1 ? e.live.map(atMemNorm) : [];', '              : [];')), /한 줄|묶음/));
  test('변이①b: 다시 거를 때 받은 mem 을 버리면 ① 이 잡는다', () => throwsBy(() => C.group(mutate(app, 'const mem = e.all.length === 1 && Array.isArray(r.mem) ? r.mem.filter(m => m && typeof m === \'object\').map(atMemNorm)', 'const mem = false ? []')), /다시 거르면/));
  test('변이①c: 묶인 과제에도 표시 이름을 남기면 ① 이 잡는다', () => throwsBy(() => C.group(mutate(app, '    if(idn && e.live.length < 2) p.ident = idn;', '    if(idn) p.ident = idn;')), /표시 이름|한 줄/));
  test('변이①d: 혼자인 과제의 표시 이름을 버리면 ① 이 잡는다', () => throwsBy(() => C.group(mutate(app, '    if(idn && e.live.length < 2) p.ident = idn;', '    if(false) p.ident = idn;')), /보통 과제|표시 이름/));
  test('변이①e: 묶음을 앞뒤 공백까지 글자로 가르면 ① 이 잡는다', () => throwsBy(() => C.group(mutate(app, "function atGroupKey(name){ return String(name == null ? '' : name).trim(); }", "function atGroupKey(name){ return String(name == null ? '' : name); }")), /한 줄|묶음/));
  test('변이②: 대표 과제를 내 과제 순서로 고르면 ② 가 잡는다', () => throwsBy(() => C.rep(mutate(app, 'e.all.slice().sort((a, b) => (ordOf(a) - ordOf(b)) || (a.i - b.i))', 'e.all.slice().sort((a, b) => (a.i - b.i))')), /대표 과제 id/));
  test('변이②b: 근태 과제 목록에 공식 순서를 싣지 않으면 ② 가 잡는다', () => throwsBy(() => C.rep(mutate(app, '    if(isOfficialCat(c) && rank.has(c.id)) p.ord = rank.get(c.id);\n', '')), /대표 과제 id/));
  test('변이②c: 일간 기록 줄이 블록 id 를 그대로 쓰면 ② 가 잡는다', () => throwsBy(() => C.rep(mutate(app, "cat = (typeof b.catId === 'string' && b.catId) ? atRepKey(b.catId) : null;", "cat = (typeof b.catId === 'string' && b.catId) ? b.catId : null;")), /일간 보고 기록 줄/));
  test('변이②d: 사라진 과제도 대표 과제 후보로 두면 ② 가 잡는다', () => throwsBy(() => C.rep(mutate(app, '    e.rep = (e.live.length ? e.live : sorted)[0];', '    e.rep = sorted[0];')), /사라진 과제/));
  test('변이③: 가져오기 카드를 묶지 않으면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, '      if(had){ had.row.all = had.row.all.concat(r.all); had.row.kept = had.row.kept.concat(r.kept); continue; }\n', '')), /블록 하나|두 과제 기록|카드/));
  test('변이③b: 블록 머리에 배지를 빼면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "esc(lab) + '</span>' + atGroupBadge(b.catId)", "esc(lab) + '</span>'")), /블록 머리/));
  test('변이③k: 가져오기 카드 색 점이 첫 기록 과제 색이면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "(atProjects().some(p => p.name === it.blk.name) ? atProjColor(it.blk.name) : r.color)", 'r.color')), /색 점/));
  test('변이③c: 카드 머리에 배지를 빼면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "function atCardHead(name, key){ return '[' + esc(name) + ']' + atGroupBadge(key); }", "function atCardHead(name, key){ return '[' + esc(name) + ']'; }")), /가져오기 카드/));
  test('변이③d: 과제 추가 목록에서 묶인 과제 줄을 빼면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "(sub ? '<span class=\"at-gw\">' + nm + '<span class=\"at-gm\">' + sub + '</span></span>' : nm)", 'nm')), /과제 추가 목록/));
  test('변이③e: 찾기가 묶인 과제 화면 이름을 보지 않으면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, '[String(x.name), identNorm(x.ident)].concat(atMemNames(x.mem))', '[String(x.name), identNorm(x.ident)]')), /묶인 과제 화면 이름으로/));
  test('변이③f: 과제 추가 찾기가 표시 이름을 보지 않으면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, '[String(x.name), identNorm(x.ident)].concat(atMemNames(x.mem))', '[String(x.name)].concat(atMemNames(x.mem))')), /표시 이름으로 찾지/));
  test('변이④: 저장 줄의 과제 id 를 대표 과제로 바꾸지 않으면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, '  if(b.catId) return rep(list.find(x => x.key === b.catId));', '  if(b.catId) return list.find(x => x.key === b.catId) || null;')), /대표 과제 id/));
  test('변이④b: 옛 글 머리를 과제 하나일 때만 이으면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, '  return reps.size === 1 ? rep(hit[0]) : null;', '  return hit.length === 1 ? rep(hit[0]) : null;')), /옛 글/));
  test('변이④c: 열린 블록 id 를 맞추지 않으면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, '    if(p && p.key !== b.catId){ b.catId = p.key; changed = true; }\n', '')), /열린 블록/));
  test('변이④d: 주간 목록 막대가 과제 id 를 묶지 않으면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, "const k = (key && atRepKey(key)) || keyOf.get(name) || ('n:' + name), x = acc.get(k);", "const k = key || keyOf.get(name) || ('n:' + name), x = acc.get(k);")), /주간 목록 막대/));
  test('변이④e: 주간 시간 줄을 덮어쓰면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, "hours[n] = Math.round(((n in hours ? Number(hours[n]) || 0 : 0) + (Number(h.hours) || 0)) * 100) / 100; }", 'hours[n] = h.hours; }')), /묶음 하나로 더해지지/));
  test('변이④f: 주간 가져올 시간에서 앞 줄만 남기면 ④ 가 잡는다', () => throwsBy(() => C.restore(mutate(app, 'put(atNameOfKey(x.catUid, all) || x.name, x.hours, true); }', 'put(atNameOfKey(x.catUid, all) || x.name, x.hours); }')), /가져올 시간/));
  test('변이⑤: 회사 글 안전장치(같은 이름 합치기)를 빼면 ⑤ 가 잡는다', () => throwsBy(() => C.company(mutate(app, '    const g = byNm.get(nm);\n', '    const g = null;\n')), /두 머리/));
  test('변이⑤c: 일간 회사 글 머리에 화면 이름을 쓰면 ⑤ 가 잡는다', () => throwsBy(() => C.company(mutate(app, 'const nm = b.name, body = atBodyNorm(b.text), h = atHoursOk(b.hours)', 'const nm = projName(b.name, atIdentOf(b.catId)), body = atBodyNorm(b.text), h = atHoursOk(b.hours)')), /모양이 바뀌었|표시 이름/));
  test('변이⑨: 핀을 대표 과제 id 로 읽지 않으면 ⑨ 가 잡는다', () => throwsBy(() => C.pin(mutate(app, '.map(id => repOf.get(id)));', ');')), /대표 과제 id 로 읽지/));
  test('변이⑨b: 핀을 묶인 과제 id 와 대표 과제 id 둘 다로 읽으면 ⑨ 가 잡는다', () => throwsBy(() => C.pin(mutate(app, '.map(id => repOf.get(id)));', '.flatMap(id => [id, repOf.get(id)]));')), /대표 과제 id 로 읽지|개수|빠지지/));
  test('변이⑩: 과제 추가 찾기가 통상명칭을 보지 않으면 ⑩ 이 잡는다', () => throwsBy(() => C.search(mutate(app, '[String(x.name), identNorm(x.ident)].concat(atMemNames(x.mem))', '[identNorm(x.ident)].concat(atMemNames(x.mem))')), /통상명칭으로 찾지/));
  test('변이⑩b: 과제 찾기(catHit)가 통상명칭을 보지 않으면 ⑩ 이 잡는다', () => throwsBy(() => C.search(mutate(app, " || String(c.name ?? '').toLowerCase().includes(q));", ');')), /기록 찾기가 과제 통상명칭/));
  test('변이⑥: 월간 목록이 과제마다 줄이면 ⑥ 이 잡는다', () => throwsBy(() => C.monthly(mutate(app, '  S.order = rptMRows().map(r => r.id);', '  S.order = rptMOfficial().map(c => c.id);')), /한 표/));
  test('변이⑥b: 월간 기간을 대표 과제 것만 쓰면 ⑥ 이 잡는다', () => throwsBy(() => C.monthly(mutate(app, '  const cs = rptMIdsOf(id).map(dbCatalogById).filter(Boolean);', '  const cs = [id].map(dbCatalogById).filter(Boolean);')), /합친 기간|기간이 틀렸다/));
  test('변이⑥c: 월간 실적 글을 대표 과제 것만 쓰면 ⑥ 이 잡는다', () => throwsBy(() => C.monthly(mutate(app, "proj.set(r.id, r.ids.map(id => byCat.get(id) || '')", "proj.set(r.id, [r.id].map(id => byCat.get(id) || '')")), /공식 순서로 잇지|한 표/));
  test('변이⑦: 배지 풍선을 빼면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, "'<span class=\"at-gn\" title=\"' + esc(atMemNames(mem).join(', ')) + '\">'", "'<span class=\"at-gn\">'")), /풍선/));
  test('변이⑦b: 주간 편집 머리 배지를 빼면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, ED_HEAD, ED_HEAD.replace(" + atGroupBadge(t.catUid || (x && x.key))", ''))), /편집 머리/));
  test('변이⑦c: 고르기 글자에 [표시 이름] 괄호를 되살리면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, 'function projOptName(name, ident){ return projName(name, ident); }', "function projOptName(name, ident){ const i = identNorm(ident), n = String(name ?? ''); return i ? '[' + i + '] ' + n : n; }")), /괄호 없음/));
  test('변이⑦d: HTML 판에 꼬리표를 되살리면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, 'function projNameHtml(name, ident, wrap){ return esc(projName(name, ident)); }', "function projNameHtml(name, ident, wrap){ const i = identNorm(ident); return i ? '<b class=\"pjn-id\">' + esc(i) + '</b> ' + esc(name) : esc(name); }")), /HTML 판이 표시 이름|꼬리표 표시/));
  test('변이⑦e: 근태 주간 목록 CSS 가 말줄임이면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, '.aw-tl .cat-nm{word-break:keep-all;overflow-wrap:anywhere}', '.aw-tl .cat-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}')), /근태 주간 왼쪽 목록/));
  test('변이⑦f: 주간 막대 표 이름 칸이 통상명칭만 쓰면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, '<span>${projNameHtml(name, ident, true)}</span>', '<span>${esc(name)}</span>')), /표시 이름\(projNameHtml\)/));
  //  0.32.0(근태 이름은 늘 통상명칭, 풍선과 아래 줄, 계약명 줄, 배지 모양과 간격, 핀 높이)
  test('변이⑪: 근태 이름이 표시 이름으로 돌아가면 ①, ③ 이 잡는다', async () => {
    const m = mutate(app, "function atLabel(name, key){ return String(name == null ? '' : name); }", 'function atLabel(name, key){ return projName(name, atIdentOf(key)); }');
    await throwsBy(() => C.group(m), /통상명칭이 아니다/);
    await throwsBy(() => C.screen(m), /혼자인 과제 머리가 통상명칭/);
  });
  test('변이⑪b: 머리 풍선(표시 이름)을 빼면 ③ 과 ⑧ 이 잡는다', async () => {
    const m = mutate(app, "function atIdentTip(name, key){ const idn = atIdentOf(key); return idn && idn !== atGroupKey(name) ? idn : ''; }", "function atIdentTip(name, key){ return ''; }");
    await throwsBy(() => C.screen(m), /풍선\(title\)/);
    await throwsBy(() => Q.weekly(m), /풍선이 표시 이름/);
  });
  test('변이⑪c: 가져오기 카드 머리 풍선을 빼면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "<span class=\"at-cnm\"' + atIdentAttr(it.blk.name, it.blk.catId) + '>'", "<span class=\"at-cnm\">'")), /가져오기 카드 머리 풍선/));
  test('변이⑪d: 과제가 하나뿐인 묶음의 표시 이름 아래 줄을 빼면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "  if(!mem){ const idn = identNorm(x.ident); return idn && idn !== head ? '<span>' + esc(idn) + '</span>' : ''; }", "  if(!mem) return '';")), /표시 이름 한 줄/));
  test('변이⑪e: 근태 과제 목록에 계약명을 싣지 않으면 ③ 과 ⑧ 이 잡는다', async () => {
    const m = mutate(app, '    if(ctr) p.ctr = ctr;\n', '');
    await throwsBy(() => C.screen(m), /계약명/);
    await throwsBy(() => Q.weekly(m), /계약명/);
  });
  test('변이⑪f: 다시 거를 때 묶인 과제의 계약명을 버리면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, '  if(ctr) o.ctr = ctr;\n', '')), /계약명/));
  test('변이⑪g: 계약명 줄에 흐린 글자 클래스가 없으면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, "'<span class=\"at-gc\">' + esc(ctr) + '</span>'", "'<span>' + esc(ctr) + '</span>'")), /계약명\(\.at-gc\)/));
  test('변이⑪h: 표시 이름이 있는 묶인 과제도 계약명으로 바꾸면 ③ 이 잡는다', () => throwsBy(() => C.screen(mutate(app, 'return n.trim() === head && ctr ?', 'return ctr ?')), /과제 추가 목록이 묶음 한 줄|계약명/));
  test('변이⑦g: 배지가 채운 알약으로 돌아가면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, 'border:1.5px solid var(--muted);border-radius:999px;background:transparent;color:var(--text);', 'border-radius:999px;background:var(--line);color:var(--muted);')), /테두리 원/));
  test('변이⑦h: 블록 머리 배지 간격 맞춤을 빼면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, '.at-bh .at-bn+.at-gn{margin-left:-3px}\n', '')), /간격이 5px/));
  test('변이⑦i: 배지 높이를 줄 높이와 다르게 두면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, 'min-width:17px;height:17px;', 'min-width:17px;')), /테두리 원/));
  test('변이⑦j: 핀이 줄 가운데(아래 줄 높이)로 돌아가면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, '.at-mrow{display:flex;align-items:flex-start;gap:2px}', '.at-mrow{display:flex;align-items:center;gap:2px}')), /핀이 머리 줄/));
  test('변이⑦k: 계약명 줄 색이 아래 줄과 같으면 ⑦ 이 잡는다', () => throwsBy(() => Q.fitName(mutate(app, '.at-gm>.at-gc{color:var(--faint-text)}', '.at-gm>.at-gc{}')), /계약명 줄/));
  test('변이⑧: 주간 왼쪽 목록 배지를 빼면 ⑧ 이 잡는다', () => throwsBy(() => Q.weekly(mutate(app, TL_NAME, TL_NAME.replace(' + atGroupBadge(t.catUid || awKeyOfName(t.name))', ''))), /왼쪽 목록/));
}
