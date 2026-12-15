// C4.1 「내 일정 겹쳐보기」 — 타인 일정 열람 창(`?peer=1`)에 **내 일정을 한 겹** 얹는 기능의 계약.
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 기능이 왜 시험하기 까다로운가:
//   · 열람 창은 **봉인된 창**이다(호스트로 나가는 문이 둘뿐이고 둘 다 잠겨 있다). 내 일정을
//     거기 넣는 일은 그 봉인을 건드리기 가장 쉬운 종류의 변경이다 — 그래서 "겹이 보인다"보다
//     "겹을 넣어도 여전히 아무것도 안 나간다"가 더 값진 계약이다.
//   · 반대로 "0 이 나왔다"는 **스텁이 고장 나도** 나온다. 그래서 통제군(C·PEER 아님)을 나란히
//     띄워 같은 스텁으로 `ready` 와 `saveState` 가 **실제로 나가는지**를 함께 본다.
//     통제군이 없으면 봉인 계약은 아무것도 증명하지 않는다.
//
// 층위: (1) jsdom 없이 도는 순수·정적 계약 → (2) jsdom 부팅 계약 → (3) 변이 시험.
// 생략 규약: jsdom 이 없으면 (2)(3)은 **등록되지 않고** skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

// ══════════════════════════════════════════════════════════════════════
// 0. 소스 변이 헬퍼 — 이 저장소 관례(app-context.test.mjs 의 withMutatedApp)와 같은 규칙:
//    앵커가 없거나 여러 곳이면 **조용히 통과하지 않고 실패**한다. 리팩터로 앵커가 사라졌는데
//    초록이면 그 변이 시험은 아무것도 지키지 않는 껍데기가 된다.
//    ★ 부팅이 필요 없는 변이(순수 함수·정적 배선)는 여기서 문자열만 바꿔 쓴다 — jsdom 부팅
//      1회 ≈ 0.4초를 아끼면서도 겨냥하는 것은 **실제 제품 텍스트** 그대로다.
// ══════════════════════════════════════════════════════════════════════
function mutateSource(find, replace) {
  const src = loadPageSource('main');
  const at = src.indexOf(find);
  assert.ok(at >= 0, '변이 앵커를 앱 소스에서 찾지 못했다(리팩터로 사라졌다면 앵커를 갱신할 것): ' + find);
  assert.strictEqual(at, src.lastIndexOf(find),
    '변이 앵커가 여러 곳에 있다 — 겨냥이 흐려진다. 앞뒤 줄을 붙여 유일하게 만들 것: ' + find);
  const mutated = src.slice(0, at) + replace + src.slice(at + find.length);
  assert.notStrictEqual(mutated, src, '변이가 원본을 바꾸지 못했다(find 와 replace 가 같다)');
  return mutated;
}

// 앱 소스에서 buildMineOverlay 만 잘라 **단독 함수**로 만든다.
// 전역·DOM 을 하나도 안 쓰는 함수라야 이게 가능하다 — 그 자체가 이 함수의 계약 중 하나다.
function overlayFnFrom(src) {
  const code = extractFunction(src, 'buildMineOverlay');
  return new Function(code + '\nreturn buildMineOverlay;')();
}

// ══════════════════════════════════════════════════════════════════════
// 1. buildMineOverlay 순수 계약 — "무엇을 보내는가"보다 **"무엇을 안 보내는가"**가 요점이다.
//    ★ 2026-10-01(docs/PEER-VIEW-FULL.md P2/P6) — **상대** payload 는 넓어졌다(할 일·커밋·메모까지 —
//      tests/peer-view-full.test.mjs). 그래도 **내 겹은 그대로 일정만**이다(P6). 아래 금지 목록은 그래서 그대로 둔다.
// ══════════════════════════════════════════════════════════════════════
// 결과 객체가 가져도 되는 키 — 이 목록이 곧 계약이다(늘리려면 여기부터 고쳐야 한다).
const ALLOWED_KEYS = ['id', 'date', 'title', 'allDay', 'startTime', 'endTime', 'endDate',
                      'recur', 'recurExcept', 'categoryId', '_cat', '_mine'];   // _cat = 주간 과제별 줄의 내 과제(키, 이름, 색만. 2026-10-30)
// 한 건이라도 새면 남의 화면에 내 개인 기록이 실린다.
const FORBIDDEN_KEYS = ['memo', 'location', 'remind', 'hours', 'source', 'commits',
                        'createdAt', 'updatedAt', 'taskHours', 'attendance'];

// 부모 state.entries 를 흉내낸 픽스처 — '진짜 엔트리'가 달고 다니는 필드를 일부러 다 붙여 둔다.
const PARENT_ENTRIES = Object.freeze([
  { id: 'e-m1', date: '2026-09-08', categoryId: 'c-me-A', title: '나: 회의 준비',
    allDay: false, startTime: '09:00', endTime: '10:00', endDate: '',
    location: '3층 소회의실', memo: '발표자료 인쇄', remind: 30, hours: 90,
    recur: null, recurExcept: [],
    createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-02T00:00:00.000Z' },
  { id: 'e-m2', date: '2026-09-16', categoryId: 'c-me-B', title: '나: 출장',
    allDay: true, startTime: '', endTime: '', endDate: '2026-09-18',
    location: '', memo: '숙소 예약 완료', remind: 0, hours: null,
    recur: { freq: 'weekly', interval: 2, until: '2026-12-31', count: 0, bogus: '이 키는 넘어가면 안 된다' },
    recurExcept: ['2026-09-30'],
    createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z' },
  null,   // 빈 칸(손상 데이터) — 겹에서 건너뛴다. (예전 이 자리의 커밋 기록은 2026-10-26 Git 기능과 함께 없앴다.)
]);

test('(순수) buildMineOverlay: 결과 객체의 키는 허용 목록과 정확히 일치한다(늘지도 줄지도 않는다)', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const out = fn(PARENT_ENTRIES);
  assert.strictEqual(out.length, 2, '빈 칸을 뺀 2건이 나와야 한다: ' + JSON.stringify(out.map(e => e.id)));
  for (const o of out) {
    assert.deepStrictEqual(Object.keys(o).slice().sort(), ALLOWED_KEYS.slice().sort(),
      `허용 키와 다르다(id=${o.id}): ` + JSON.stringify(Object.keys(o)));
  }
});

test('(순수) buildMineOverlay: 메모·장소·알림·공수·커밋·생성시각은 한 건도 넘어가지 않는다', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const out = fn(PARENT_ENTRIES);
  const leaked = [];
  for (const o of out) for (const k of FORBIDDEN_KEYS) if (k in o) leaked.push(`${o.id}.${k}`);
  assert.deepStrictEqual(leaked, [], '금지 키가 겹에 실렸다 — 남의 화면에 내 개인 기록이 간다');
  // 값으로도 확인한다 — 키 이름을 바꿔 담는 경우까지 잡는다.
  const blob = JSON.stringify(out);
  for (const secret of ['발표자료 인쇄', '3층 소회의실', '숙소 예약 완료']) {
    assert.ok(!blob.includes(secret), `겹 payload 에 '${secret}' 이 남아 있다: ` + blob);
  }
});

test('(순수) buildMineOverlay: 빈 칸(null)은 겹에서 건너뛴다', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const ids = fn(PARENT_ENTRIES).map(e => e.id);
  assert.deepStrictEqual(ids, ['e-m1', 'e-m2'], '빈 칸이 겹을 깨뜨렸거나 섞였다: ' + JSON.stringify(ids));
});

test('(순수) buildMineOverlay: 모든 항목이 _mine:true · categoryId:null 이다(과제 구분 없는 한 겹)', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  for (const o of fn(PARENT_ENTRIES)) {
    assert.strictEqual(o._mine, true, `_mine 태그가 없다(id=${o.id}) — 렌더가 내 겹을 구분하지 못한다`);
    assert.strictEqual(o.categoryId, null, `categoryId 가 남았다(id=${o.id}) — 내 과제가 상대 필터바로 샌다`);
  }
});

test('(순수) buildMineOverlay: recur 는 freq/interval/until/count 만 복사하고 예외일은 recurExcept 로 간다', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const out = fn(PARENT_ENTRIES);
  const m1 = out.find(e => e.id === 'e-m1'), m2 = out.find(e => e.id === 'e-m2');
  assert.strictEqual(m1.recur, null, '반복 없는 일정의 recur 는 null 이어야 한다');
  assert.deepStrictEqual(m1.recurExcept, [], '반복 없는 일정의 예외일은 빈 배열');
  assert.deepStrictEqual(Object.keys(m2.recur).slice().sort(), ['count', 'freq', 'interval', 'until'],
    'recur 에 계약 밖 키가 실렸다: ' + JSON.stringify(Object.keys(m2.recur)));
  assert.strictEqual(m2.recur.freq, 'weekly');
  assert.strictEqual(m2.recur.interval, 2);
  assert.strictEqual(m2.recur.until, '2026-12-31');
  // ★ 예외일은 **엔트리 레벨**이다(expandOccurrences 가 e.recurExcept 를 본다).
  //   recur 안에 넣으면 전개가 못 읽어 내가 지운 반복 회차가 열람 창에서 되살아난다.
  assert.deepStrictEqual(m2.recurExcept, ['2026-09-30'], '예외일이 recurExcept 로 안 왔다');
});

test('(순수) buildMineOverlay: 비배열 입력은 [] 를 돌려준다(부모 state 가 아직 안 섰을 때 방어)', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  for (const bad of [null, undefined, 0, '', 'entries', {}, { length: 2 }]) {
    assert.deepStrictEqual(fn(bad), [], '비배열 입력에서 [] 가 아니다: ' + JSON.stringify(bad));
  }
});

test('(순수) buildMineOverlay: 입력 배열·항목·예외일 배열을 변형하지 않는다(부모 state 는 읽기만)', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const before = JSON.stringify(PARENT_ENTRIES);
  const out = fn(PARENT_ENTRIES);
  // 결과를 마음껏 헤집어도 부모가 안 흔들려야 한다 — 참조로 넘기면 여기서 터진다.
  out[1].recurExcept.push('2026-10-31');
  out[0].title = '바뀜';
  assert.strictEqual(JSON.stringify(PARENT_ENTRIES), before,
    '겹을 만들면서 부모 entries 를 건드렸다 — 부모 state 는 읽기만 해야 한다');
});

// ══════════════════════════════════════════════════════════════════════
// 2. 정적 배선 계약 — 부모가 **state.entries 를 그대로** 보내지 않는다.
//    (이건 런타임으로도 볼 수 있지만, mountPeerFrame 은 iframe load 이벤트 안에서만 도는
//     경로라 부팅만으로는 지나가지 않는다. 그래서 텍스트로 못박는다.)
// ══════════════════════════════════════════════════════════════════════
//  WINDOW-UI §4(2026-10-16) — 열람은 따로 뜨는 창(?peerwin=1)에서 한다. 그 창에는 내 state 가 없어서 내 겹은 메인 창의 상태를
//  호스트가 물어 온다(peerMine). 그래서 거르는 자리가 둘이다: 메인 창의 __peerMineSnapshot(내보내기 전) · 열람 창의 pvMineGet(받은 뒤).
//  mountPeerFrame 은 그렇게 걸러 둔 __pv.mine 만 붙인다(state.entries 를 직접 읽지 않는다).
const peerMineSnapshotSrc = (src) => {
  const a = src.indexOf('window.__peerMineSnapshot = function(){');
  assert.ok(a >= 0, '메인 창의 __peerMineSnapshot 을 찾지 못했다');
  return src.slice(a, src.indexOf('\n};', a));
};
function peerFrameWiringHasFilter(src) {
  return peerMineSnapshotSrc(src).includes('buildMineOverlay((state && state.entries) || [], cs)')
      && extractFunction(src, 'pvMineGet').includes('buildMineOverlay(hasCats ? r.entries.slice(0, -1) : r.entries)')
      && extractFunction(src, 'mountPeerFrame').includes('.concat(__pv.mine || [])')
      && !/state\.entries/.test(extractFunction(src, 'mountPeerFrame'));
}

test('(정적) 배선: 내 겹은 메인 창에서 buildMineOverlay 로 걸러 내보내고, 열람 창도 받은 것을 다시 걸러 mountPeerFrame 이 붙인다', () => {
  const src = loadPageSource('main');
  assert.ok(peerFrameWiringHasFilter(src),
    '내 겹의 거름 자리(메인 __peerMineSnapshot, 열람 창 pvMineGet) 중 하나가 빠졌거나 mountPeerFrame 이 state.entries 를 직접 붙인다');
  assert.ok(/if\(PEER \|\| PEERWIN\) return \[\];/.test(peerMineSnapshotSrc(src)),
    '열람 창이나 열람 프레임이 __peerMineSnapshot 으로 무언가를 내보낸다(그 창에는 내 일정이 없어야 한다)');
});

test('(순수) buildMineOverlay: _cat 은 내 과제의 키, 이름, 색만 싣는다(공식 db-<uid>, 개인 m:<id>). 받은 쪽 두 번째 거름도 그 셋만 남기고 categoryId 는 null', () => {
  const fn = overlayFnFrom(loadPageSource('main'));
  const cats = [{ id: 'db-u1', source: 'db', name: '공식 과제', color: '#3e7be0', memo: 'x' }, { id: 'c-me-B', name: '개인 과제', color: '#c4447a' }];
  const ents = [{ id: 'a', date: '2026-10-26', categoryId: 'db-u1', title: 't' }, { id: 'b', date: '2026-10-27', categoryId: 'c-me-B', title: 't' }, { id: 'c', date: '2026-10-28', categoryId: null, title: 't' }];
  const out = fn(ents, cats);
  assert.deepStrictEqual(out.map(o => o._cat), [{ key: 'db-u1', name: '공식 과제', color: '#3e7be0' }, { key: 'm:c-me-B', name: '개인 과제', color: '#c4447a' }, null]);
  assert.ok(out.every(o => o.categoryId === null), '필터바 축(categoryId)이 실렸다');
  const again = fn(out.map(o => Object.assign({}, o, o._cat ? { _cat: Object.assign({ evil: 1 }, o._cat) } : {})));
  assert.deepStrictEqual(again.map(o => o._cat), out.map(o => o._cat), '두 번째 거름이 _cat 의 다른 키를 남긴다');
});

// ── 변이③ buildMineOverlay 가 memo 를 복사한다 → 최소 payload 계약이 깨진다 ──
test('변이③: buildMineOverlay 가 memo 를 복사하면 최소 payload 계약이 깨진다(개인 기록 유출)', () => {
  const ok = overlayFnFrom(loadPageSource('main'))(PARENT_ENTRIES);
  assert.ok(!JSON.stringify(ok).includes('발표자료 인쇄'), '사전조건: 정상 앱은 메모를 안 보낸다');

  const fn = overlayFnFrom(mutateSource(
    '      id: e.id, date: e.date, title: e.title,',
    '      id: e.id, date: e.date, title: e.title, memo: e.memo,'));
  const out = fn(PARENT_ENTRIES);
  assert.ok(JSON.stringify(out).includes('발표자료 인쇄'),
    '변이했는데도 메모가 안 실린다 — 변이가 실제 복사 경로에 닿지 않았다(앵커 재검토)');
  const leaked = out.some(o => FORBIDDEN_KEYS.some(k => k in o));
  assert.ok(leaked, '금지 키가 실렸는데도 계약이 못 잡는다 — 허용 키 계약이 키 목록을 안 본다');
  assert.throws(() => {
    for (const o of out) {
      assert.deepStrictEqual(Object.keys(o).slice().sort(), ALLOWED_KEYS.slice().sort());
    }
  }, '허용 키 계약이 늘어난 키를 통과시킨다');
});

// ── 변이④ buildMineOverlay 가 빈 칸을 안 거른다 → 손상된 칸 하나가 겹 전체를 깨뜨린다(열람 창이 안 뜬다) ──
//    (예전 앵커 `e.source === 'git'` 는 2026-10-26 Git 기능과 함께 없앴다. 걸러내는 자리는 이 한 줄이다.)
test('변이④: buildMineOverlay 가 빈 칸을 안 거르면 빈 칸 계약이 깨진다', () => {
  assert.deepStrictEqual(overlayFnFrom(loadPageSource('main'))(PARENT_ENTRIES).map(e => e.id), ['e-m1', 'e-m2'],
    '사전조건: 정상 앱은 빈 칸을 겹에서 뺀다');

  const fn = overlayFnFrom(mutateSource(
    '  for(const e of entries){\n    if(!e) continue;\n    const r = e.recur;',
    '  for(const e of entries){\n    const r = e.recur;'));
  assert.throws(() => fn(PARENT_ENTRIES),
    '변이했는데도 빈 칸에서 안 깨진다 — 변이가 걸러내는 자리에 닿지 않았다(앵커 재검토)');
});

// ── 변이⑤ 부모가 state.entries 를 그대로 concat → 걸러지지 않은 내 데이터가 통째로 간다 ──
test('변이⑤: 메인 창이 buildMineOverlay 를 건너뛰고 state.entries 를 그대로 내보내면 배선 계약이 깨진다', () => {
  assert.ok(peerFrameWiringHasFilter(loadPageSource('main')), '사전조건: 정상 앱은 걸러서 보낸다');
  const mutated = mutateSource('return buildMineOverlay((state && state.entries) || [], cs)', 'return ((state && state.entries) || [])');
  assert.ok(!peerFrameWiringHasFilter(mutated),
    '변이했는데도 배선 계약이 통과한다 — 계약이 __peerMineSnapshot 본문을 안 본다');
});
test('변이⑤-b: 열람 창이 받은 겹을 다시 거르지 않거나, mountPeerFrame 이 state.entries 를 붙이면 배선 계약이 깨진다', () => {
  const a = mutateSource("return buildMineOverlay(hasCats ? r.entries.slice(0, -1) : r.entries);", "return (hasCats ? r.entries.slice(0, -1) : r.entries);");
  assert.ok(!peerFrameWiringHasFilter(a), '열람 창의 두 번째 거름을 빼도 계약이 통과한다');
  const b = mutateSource('.concat(__pv.mine || [])', '.concat(buildMineOverlay(state.entries))');
  assert.ok(!peerFrameWiringHasFilter(b), 'mountPeerFrame 이 열람 창의 (빈) state 를 읽어도 계약이 통과한다');
});

// ══════════════════════════════════════════════════════════════════════
// 3. jsdom 부팅 계약
// ══════════════════════════════════════════════════════════════════════
const JSDOM = (await importOptional('jsdom'))?.JSDOM || null;

if (!JSDOM) {
  // ★ 통과가 아니라 '판정 없음'이다 — 러너가 exit 2 로 끝난다(strict 에서는 fail).
  skip('peer-overlay: jsdom 미설치 — 열람 창 부팅·렌더·봉인 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  // ★ 부팅 옵션은 **팩토리 하나**에서만 나온다 — 정상 창과 변이 창의 옵션이 갈리면
  //   "변이 때문에 결과가 달라졌다"고 말할 수 없다(부팅 차이가 설명이 돼 버린다).
  //   WebView2 는 iframe 에도 chrome.webview 를 주입한다(§C4 실측) → 열람 창도 HOST=true 로 띄운다.
  const bootOpts = (url, posted) => ({
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url,
    beforeParse(window) {
      window.chrome = { webview: {
        postMessage: (s) => posted.push(String(s)),
        addEventListener() {}, removeEventListener() {},
      } };
      if (typeof window.crypto === 'undefined') {
        window.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: a => a };
      }
      window.scrollTo = () => {};
    },
  });

  const PEER_URL = 'https://tcapp.local/?peer=1';
  const MAIN_URL = 'https://tcapp.local/';

  // 창 하나를 띄우고 헬퍼 묶음을 돌려준다. src 를 받으므로 변이 소스에도 그대로 쓴다.
  function boot(src, url) {
    const posted = [];
    const dom = new JSDOM(src, bootOpts(url, posted));
    const w = dom.window;
    const ev = (code) => w.eval(code);
    return {
      dom, w, posted, ev,
      evJSON: (code) => JSON.parse(w.eval('JSON.stringify(' + code + ')')),
      cmds: () => posted.map(s => { try { return JSON.parse(s).cmd; } catch (_) { return '(비JSON)'; } }),
      close: () => { try { w.close(); } catch (_) {} },
    };
  }

  // ── 결정적 픽스처 — 상대 과제 2개·일정 3건(하나는 기간) + 내 일정 2건(하나는 기간, 하나는 시간).
  //    9월 8일에 상대 2건과 내 1건이 **같은 날 겹치게** 놓았다(겹의 존재 이유가 그 날에 보인다).
  const PEER_CATS = [
    { id: 'c-A', name: '설계 검토', color: '#c0392b' },
    { id: 'c-B', name: '보고서 작성', color: '#2980b9' },
  ];
  const PEER_ES = [
    { id: 'e-p1', date: '2026-09-08', categoryId: 'c-A', title: '상대: 설계회의', startTime: '10:00', endTime: '11:00' },
    { id: 'e-p2', date: '2026-09-08', categoryId: 'c-B', title: '상대: 주간보고' },
    { id: 'e-p3', date: '2026-09-15', categoryId: 'c-A', title: '상대: 통합시험', endDate: '2026-09-17' },
  ];
  // buildMineOverlay 가 만들어 내는 것과 **같은 모양**(계약 1이 그 모양을 지킨다).
  const MINE_ES = [
    { id: 'e-m1', date: '2026-09-08', title: '나: 회의 준비', allDay: false,
      startTime: '09:00', endTime: '10:00', endDate: '', recur: null, recurExcept: [], categoryId: null, _mine: true },
    { id: 'e-m2', date: '2026-09-16', title: '나: 출장', allDay: true,
      startTime: '', endTime: '', endDate: '2026-09-18', recur: null, recurExcept: [], categoryId: null, _mine: true },
  ];
  const MIX = {
    categories: PEER_CATS, entries: [...PEER_ES, ...MINE_ES],
    todos: [], rooms: [], taskHours: {}, attendance: {}, 
  };
  // 격자에 뜨는 칩 수 — 기간 일정은 주 단위 막대(.chip-bar) 한 개로 그려진다(docs/PEER-RANGE-BARS.md).
  const MINE_CHIPS = 2;   // e-m1(9/8 하루) + e-m2(9/16~9/18 한 주 막대 1개)
  const PEER_CHIPS = 3;   // e-p1(9/8) + e-p2(9/8) + e-p3(9/15~9/17 한 주 막대 1개)

  const settle = () => new Promise(r => setTimeout(r, 60));
  // 창에 픽스처를 넣고 9월 8일을 고른다(선택 날짜가 겹치는 날이라야 일자 패널 계약이 성립한다).
  function inject(m, data = MIX, meta = { peerName: '홍길동', canWrite: false }) {
    m.ev('view = {y:2026, m:8}; selectedDate = "2026-09-08";');
    m.w.__applyState(JSON.stringify(data), meta);
  }

  let P = null, C = null, bootErr = null;
  try {
    const src = loadPageSource('main');
    P = boot(src, PEER_URL);
    C = boot(src, MAIN_URL);
  } catch (e) {
    bootErr = e;
  }

  if (bootErr) {
    test('peer-overlay: jsdom 부팅 실패(조사 필요)', () => { throw bootErr; });
  } else {
    // ── 계약 2. 열람 창 부팅 조건 ────────────────────────────────────
    test('P 부팅: ?peer=1 은 PEER=true · HOST=true 이고 호스트로 아무것도 안 보낸다(ready 미전송)', async () => {
      await settle();
      assert.strictEqual(P.ev('PEER'), true, '?peer=1 인데 PEER 가 안 섰다');
      assert.strictEqual(P.ev('HOST'), true, 'WebView2 는 iframe 에도 chrome.webview 를 넣는다 — HOST 는 true 여야 한다');
      assert.deepStrictEqual(P.posted, [],
        '열람 창 부팅이 호스트로 무언가 보냈다 — ready 를 보내면 호스트가 **내** 캘린더를 그 창에 주입한다');
    });

    test('P 부팅: 데이터가 오기 전 씨앗은 비어 있다(localStorage 를 읽어 오지 않는다)', () => {
      assert.strictEqual(P.ev('state.entries.length'), 0);
      assert.strictEqual(P.ev('state.categories.length'), 0);
    });

    // ── 계약 3. 혼합본 주입 ──────────────────────────────────────────
    test('P 주입: 혼합본(상대 3 + 내 2)이 그대로 들어가고 _mine 태그가 보존된다', async () => {
      inject(P);
      await settle();
      assert.strictEqual(P.ev('state.entries.length'), 5);
      assert.strictEqual(P.ev('state.categories.length'), 2, '내 과제는 안 보내므로 상대 과제 2개뿐이어야 한다');
      assert.strictEqual(P.ev('state.entries.filter(function(e){return e._mine;}).length'), 2,
        '_mine 이 사라지면 렌더가 내 겹을 구분하지 못한다');
    });

    test('P 주입: 겹을 넣어도 호스트로 나간 메시지는 여전히 0(pushReminders 까지 봉인 — 알림 이중발화 없음)', () => {
      assert.deepStrictEqual(P.posted, [],
        '내 일정을 넣은 뒤 호스트로 메시지가 나갔다 — 내 알림이 열람 창에서 한 번 더 발화한다');
    });

    // ── 계약 4. 렌더 ────────────────────────────────────────────────
    test('P 렌더: 월 격자에 상대 일정과 내 일정이 함께 그려진다', () => {
      const t = P.ev('document.getElementById("grid").textContent');
      for (const s of ['상대: 설계회의', '상대: 통합시험', '나: 회의 준비', '나: 출장']) {
        assert.ok(t.includes(s), `격자에 '${s}' 가 없다`);
      }
    });

    test('P 렌더: 내 칩만 .chip-mine 이고 전부 draggable="false" 다(끌 수 있는 척하지 않는다)', () => {
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip").length'), MINE_CHIPS + PEER_CHIPS);
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS);
      assert.deepStrictEqual(
        P.evJSON('Array.prototype.map.call(document.querySelectorAll("#grid .chip.chip-mine"), function(c){return c.getAttribute("draggable");})'),
        new Array(MINE_CHIPS).fill('false'));
    });

    //  2026-11-06(docs/DAY-PANEL-CARDS.md): 패널 일정은 다시 카드(11/5 의 한 줄 줄을 되돌림). 내 일정 카드는 .card-mine 이고 열람 창이라 [수정] [삭제]가 없다
    test('P 렌더: 일자 패널(9/8)에 상대 카드 2 + 내 카드 1(.card-mine) 이 함께 서고, 열람 창 카드에는 [수정] [삭제]가 없다', () => {
      assert.strictEqual(P.ev('document.querySelectorAll("#dpBody .card").length'), 3);
      assert.strictEqual(P.ev('document.querySelectorAll("#dpBody .card.card-mine").length'), 1);
      assert.strictEqual(P.ev('document.querySelector("#dpBody .card.card-mine .card-title").textContent'), '나: 회의 준비');
      assert.strictEqual(P.ev('document.querySelectorAll("#dpBody .card [data-act], #dpBody .card-actions").length'), 0, '열람 창 카드에 [수정] [삭제]가 있다');
    });

    //  ★ 2026-10-01(docs/PEER-OVERLAY-REDESIGN.md O1) — 체크박스 + 「점선 = 내 일정」 글자 범례는 **범례 칩 두 개**로 바뀌었다.
    //    [▮ 그 사람] · [☑ 내 일정](토글 버튼, aria-pressed). 세부 계약은 tests/peer-overlay-redesign.test.mjs.
    test('P 배너: 이름 · 읽기 전용 · 겹 토글(범례 칩)이 함께 뜬다(토글 초기값 = 저장값)', () => {
      const b = P.ev('document.getElementById("peerBanner").textContent');
      assert.ok(b.includes('홍길동 님의 일정'), '배너에 이름이 없다: ' + b);
      assert.ok(b.includes('읽기 전용'), '배너에 읽기 전용 표시가 없다: ' + b);
      assert.strictEqual(P.ev('document.getElementById("peerOverlayToggle").getAttribute("aria-label")'), '내 일정 겹쳐보기',
        '겹 토글의 접근성 이름이 없다');
      assert.ok(P.ev('document.querySelector("#peerBanner .peer-legend").textContent').includes('내 일정'),
        '배너에 「내 일정」 범례 칩이 없다 — 겹이 무엇인지 알 방법이 없다: ' + b);
      assert.strictEqual(P.ev('document.getElementById("peerOverlayToggle").getAttribute("aria-pressed")'), 'true');
      assert.strictEqual(P.ev('String(document.body.dataset.peerOverlay)'), '1');
    });

    // ── 계약 5. 필터 — 내 겹은 상대 과제 축을 타지 않는다 ──────────────
    test('P 필터(과제): 상대 과제 하나만 켜면 상대 일정만 걸러지고 내 겹은 그대로 남는다', () => {
      P.ev('filterCats = new Set(["c-A"]); renderAll();');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS,
        '상대 과제 필터가 내 겹까지 걷어냈다 — 내 일정이 없는 날처럼 보인다');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip:not(.chip-mine)").length'), 2,
        'c-A(e-p1 1개 + e-p3 기간 막대 1개)만 남아야 한다');
      assert.ok(!P.ev('document.getElementById("grid").textContent').includes('상대: 주간보고'),
        '상대 과제 필터가 상대 일정에는 걸려야 한다');
      P.ev('filterCats = null; renderAll();');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip").length'), MINE_CHIPS + PEER_CHIPS);
    });

    //  (출처 필터 filterSource 는 커밋 기록만 거르던 죽은 갈래라 2026-10-26 Git 기능과 함께 없앴다.)

    // ── 계약 6. 필터바 ──────────────────────────────────────────────
    test('P 필터바: 과제 팝업 목록은 상대 과제뿐이고, 상대 과제 건수에 내 일정이 안 섞인다(FILTER-MULTI)', () => {
      assert.strictEqual(P.ev('document.querySelector("#filterbar .fb-btn .pv").textContent.trim()'), '전체');
      P.ev('document.querySelector("#filterbar .fb-btn").click()');
      const opts = P.evJSON('Array.prototype.map.call(document.querySelectorAll("#fbPop .fb-opt"), function(b){return b.querySelector(".nm").textContent + " " + Array.prototype.map.call(b.querySelectorAll(".n2"), function(x){return x.textContent;}).join("/");})');
      P.ev('filterPopClose(false)');
      assert.strictEqual(opts.length, PEER_CATS.length,
        '팝업 목록 수가 상대 과제 수와 다르다(내 과제가 샜다): ' + JSON.stringify(opts));
      assert.deepStrictEqual(opts, ['설계 검토 2/0', '보고서 작성 1/0'],
        '내 일정이 상대 과제 건수에 섞이면 숫자가 커진다: ' + JSON.stringify(opts));
    });

    // ── 계약 7. 토글 ────────────────────────────────────────────────
    test('P 토글: 끄면 겹이 사라지고(data-peer-overlay 해제 · localStorage "0"), 켜면 돌아온다', () => {
      P.ev('setPeerOverlay(false);');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0);
      assert.strictEqual(P.ev('document.querySelectorAll("#dpBody .card.card-mine").length'), 0);
      assert.strictEqual(P.ev('String(document.body.dataset.peerOverlay)'), 'undefined',
        'CSS 스위치가 안 풀렸다 — 렌더가 늦어도 겹이 즉시 사라져야 한다');
      assert.strictEqual(P.ev('localStorage.getItem("tc_peerOverlay")'), '0');
      // 상대 일정은 토글과 무관하다.
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip").length'), PEER_CHIPS);

      P.ev('setPeerOverlay(true);');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS);
      assert.strictEqual(P.ev('String(document.body.dataset.peerOverlay)'), '1');
      assert.strictEqual(P.ev('localStorage.getItem("tc_peerOverlay")'), '1');
    });

    test('P 토글: 배너의 「내 일정」 범례 칩을 누르면 그대로 반영된다(핸들러가 붙어 있다)', () => {
      const t = 'document.getElementById("peerOverlayToggle")';
      P.ev(t + '.click();');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0,
        '범례 칩 click 이 겹을 안 끈다 — 토글이 배선되지 않았다');
      P.ev(t + '.click();');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS);
    });

    test('P 토글: 새로 뜬 열람 창은 저장된 설정을 읽는다(꺼 뒀으면 꺼진 채로 뜬다)', async () => {
      const P2 = boot(loadPageSource('main'), PEER_URL);
      try {
        await settle();
        P2.ev('localStorage.setItem("tc_peerOverlay","0");');   // 지난번에 꺼 두고 닫았다
        inject(P2);
        await settle();
        assert.strictEqual(P2.ev('__peerOverlay'), false, '저장된 "0" 을 안 읽었다');
        assert.strictEqual(P2.ev('document.getElementById("peerOverlayToggle").getAttribute("aria-pressed")'), 'false',
          '토글 칩이 저장값과 어긋난다 — 화면과 상태가 다른 말을 한다');
        assert.strictEqual(P2.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0);
        assert.strictEqual(P2.ev('document.querySelectorAll("#grid .chip").length'), PEER_CHIPS,
          '상대 일정은 저장값과 무관하게 그대로 떠야 한다');
        assert.deepStrictEqual(P2.posted, [], '설정을 읽는 경로에서도 호스트로는 아무것도 안 나간다');
      } finally { P2.close(); }
    });

    // ── 계약 8. 봉인(혼합본 상태) ────────────────────────────────────
    test('P 봉인: 내 것·상대 것 삭제·추가·직접주입+save() 를 다 해도 state 가 원본으로 되돌아온다', async () => {
      const before = P.evJSON('state.entries.map(function(e){return e.id;})');
      assert.deepStrictEqual(before.slice().sort(), ['e-m1', 'e-m2', 'e-p1', 'e-p2', 'e-p3'], '사전조건: 혼합본 5건');
      P.ev('deleteEntry("e-m1");');                                            // 내 겹을 지워 본다
      P.ev('deleteEntry("e-p1");');                                            // 남의 것을 지워 본다
      P.ev('try{ addEntry({date:"2026-09-09", title:"침입"}); }catch(_){}');
      P.ev('state.entries.push({id:"e-inject", date:"2026-09-09", title:"직접주입"}); save();');
      await settle();
      assert.deepStrictEqual(P.evJSON('state.entries.map(function(e){return e.id;})'), before,
        'peerRevert 가 원본으로 못 되돌렸다');
      assert.strictEqual(P.ev('state.entries.filter(function(e){return e._mine;}).length'), 2,
        '되돌린 뒤 _mine 이 사라졌다 — 겹이 통째로 안 보이게 된다');
    });

    test('P 봉인: 편집 시도를 다 하고도 호스트로 나간 메시지가 0 이다(hostRequest·hpost 직접 호출까지)', async () => {
      P.ev('try{ hostRequest("peerSchedule", {loginId:"x"}, 50).catch(function(){}); }catch(_){}');
      P.ev('try{ hpost({cmd:"saveState"}); }catch(_){}');
      await settle();
      assert.deepStrictEqual(P.posted, [],
        '겹을 얹은 뒤에도 문은 둘뿐이고 둘 다 잠겨 있어야 한다: ' + JSON.stringify(P.posted));
    });

    // ── 계약 9. 통제군 — 위의 "0" 이 스텁 고장이 아님을 증명한다 ────────
    test('C 통제군: ?peer=1 없이 뜬 창은 PEER=false 이고 부팅이 ready 를 실제로 보낸다', async () => {
      await settle();
      assert.strictEqual(C.ev('PEER'), false);
      assert.strictEqual(C.ev('HOST'), true);
      assert.ok(C.cmds().includes('ready'),
        '같은 스텁인데 ready 도 안 나갔다 — P 의 "0" 은 봉인의 증거가 아니라 스텁 고장의 증거가 된다: '
        + JSON.stringify(C.cmds()));
    });

    test('C 통제군: push + save() 가 state 를 바꾸고 saveState 를 실제로 내보낸다', async () => {
      inject(C, { ...MIX, entries: [...PEER_ES] }, { canWrite: true });
      await settle();
      const n = C.ev('state.entries.length');
      C.ev('state.entries.push({id:"e-ctl", date:"2026-09-09", title:"통제군 추가"}); save();');
      await settle();
      assert.strictEqual(C.ev('state.entries.length'), n + 1, '통제군에서는 state 가 실제로 바뀌어야 한다');
      assert.ok(C.cmds().includes('saveState'),
        '통제군에서 saveState 가 안 나갔다 — 스텁이 죽었다면 P 의 봉인 계약은 아무것도 증명하지 않는다: '
        + JSON.stringify(C.cmds()));
    });

    test('C 통제군: 열람 창이 아닌 창에 _mine 이 들어와도 그리지 않는다(passFilter 의 PEER && )', async () => {
      inject(C, MIX, { canWrite: true });
      await settle();
      assert.strictEqual(C.ev('state.entries.filter(function(e){return e._mine;}).length'), 2,
        '사전조건: 통제군 state 에도 _mine 이 2건 들어가 있다');
      assert.strictEqual(C.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0);
      const t = C.ev('document.getElementById("grid").textContent');
      assert.ok(!t.includes('나: 회의 준비') && !t.includes('나: 출장'),
        '내 창에 겹이 그려졌다 — 겹은 열람 창 전용이다');
      assert.ok(t.includes('상대: 설계회의'), '사전조건: 나머지 일정은 정상적으로 그려진다');
    });

    // ══════════════════════════════════════════════════════════════════
    // 4. 변이 시험(부팅이 필요한 것만) — "통과한다"가 "검사하고 있다"인지 못박는다.
    //    ★ 앵커가 없거나 여러 곳이면 실패한다(mutateSource). 옵션은 정상 부팅과 공유한다.
    // ══════════════════════════════════════════════════════════════════
    async function withMutatedApp(find, replace, url, fn) {
      const m = boot(mutateSource(find, replace), url);
      try {
        await settle();
        return await fn(m);
      } finally { m.close(); }
    }

    // ── 변이① passFilter 의 _mine 우회를 없앤다 → 상대 과제를 켜는 순간 내 겹이 사라진다 ──
    test('변이①: passFilter 에서 _mine 우회를 빼면 「겹은 상대 과제 필터를 안 탄다」 계약이 깨진다', async () => {
      P.ev('filterCats = new Set(["c-A"]); renderAll();');
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS,
        '사전조건: 정상 앱은 상대 과제를 켜도 내 겹을 남긴다');
      P.ev('filterCats = null; renderAll();');

      await withMutatedApp(
        '  if(e && e._mine) return PEER && __peerOverlay;',
        '  if(e && e._mine && false) return PEER && __peerOverlay;',
        PEER_URL,
        async (m) => {
          inject(m);
          await settle();
          assert.strictEqual(m.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS,
            '사전조건: 필터가 꺼져 있으면 변이 앱에서도 겹이 보인다(변이는 과제 축만 건드린다)');
          m.ev('filterCats = new Set(["c-A"]); renderAll();');
          assert.strictEqual(m.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0,
            '변이했는데도 겹이 남아 있다 — 변이가 필터 경로에 닿지 않았다(앵커 재검토)');
        });
    });

    // ── 변이② barChipHtml 이 chip-mine 을 안 붙인다 → 내 겹이 상대 칩과 구분되지 않는다 ──
    test('변이②: barChipHtml 이 chip-mine 을 안 붙이면 「내 칩은 내 색(연한 채움 + 왼쪽 막대)으로 구분된다」 계약이 깨진다', async () => {
      assert.strictEqual(P.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), MINE_CHIPS,
        '사전조건: 정상 앱은 내 칩에 chip-mine 을 붙인다');

      await withMutatedApp(
        "${mine ? ' chip-mine' : ''}",
        "${false ? ' chip-mine' : ''}",
        PEER_URL,
        async (m) => {
          inject(m);
          await settle();
          assert.strictEqual(m.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0,
            '변이했는데도 chip-mine 이 붙는다 — 변이가 칩 생성 경로에 닿지 않았다(앵커 재검토)');
          // ★ 겹 자체는 여전히 그려진다 — 사라지는 건 '구분'뿐이다. 이걸 확인해야
          //   "겹이 안 보여서 0" 과 "구분이 없어서 0" 을 혼동하지 않는다.
          assert.ok(m.ev('document.getElementById("grid").textContent').includes('나: 회의 준비'),
            '변이가 겹을 통째로 없앴다 — 이 변이는 클래스만 겨냥해야 한다');
          assert.strictEqual(m.ev('document.querySelectorAll("#grid .chip").length'), MINE_CHIPS + PEER_CHIPS);
        });
    });

    // ── 변이⑥ passFilter 의 PEER && 를 뺀다 → 내 창에도 _mine 이 그려진다 ──
    test('변이⑥: passFilter 에서 PEER && 를 빼면 「겹은 열람 창 전용」 계약이 깨진다', async () => {
      assert.strictEqual(C.ev('document.querySelectorAll("#grid .chip.chip-mine").length'), 0,
        '사전조건: 정상 앱의 내 창에는 겹이 안 그려진다');

      await withMutatedApp(
        '  if(e && e._mine) return PEER && __peerOverlay;',
        '  if(e && e._mine) return __peerOverlay;',
        MAIN_URL,
        async (m) => {
          inject(m, MIX, { canWrite: true });
          await settle();
          assert.strictEqual(m.ev('PEER'), false, '사전조건: 통제군 URL 이라 PEER 는 false 다');
          assert.ok(m.ev('document.querySelectorAll("#grid .chip.chip-mine").length') > 0,
            '변이했는데도 내 창에 겹이 안 그려진다 — 변이가 필터 경로에 닿지 않았다(앵커 재검토)');
          assert.ok(m.ev('document.getElementById("grid").textContent').includes('나: 회의 준비'),
            '변이 앱의 내 창에 겹이 실제로 떠야 한다(계약 10 이 잡아야 할 상태)');
        });
    });

    // 뒷정리 — 다음 파일이 열린 창·타이머를 물려받지 않게.
    test('peer-overlay: 뒷정리(창 닫기)', () => {
      P.close(); C.close();
    });
  }
}
