// 과제 탭 왼쪽 목록: 이름을 자르지 않고(줄 바꿈으로 전부 보임), 목록과 달력 사이에 폭 끌개(.pc-split)를 둔다(2026-12-02 사용자).
//   끌개 동작은 개인 탭 끌개(#splitter)와 같은 공용 함수 bindSplitter 하나가 맡는다.
//   (S) 정적 계약  (J) jsdom 행동(작은 틀에 함수만 꺼내 돌린다, 그리고 앱 전체를 띄워 껍데기 자리를 본다)  (M) 변이
import { test, skip, assert, loadAppSource, extractFunction, importOptional, SKIP_NO_JSDOM } from './harness.mjs';

const src = loadAppSource();
const css = src.slice(0, src.indexOf('</style>'));

function mutate(base, from, to) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다: ${String(from).slice(0, 80)}`);
  return out;
}
const failsAssert = async (fn) => {
  try { await fn(); } catch (e) { if (e && (e.name === 'AssertionError' || e.code === 'ERR_ASSERTION')) return true; throw e; }
  return false;
};

/* ══ (S) 정적 계약 ═══════════════════════════════════════════════════ */
function sNames(s) {
  const c = s.slice(0, s.indexOf('</style>'));
  const nm = /\n\.pc-name\{([^}]*)\}/.exec(c), sub = /\n\.pc-sub\{([^}]*)\}/.exec(c);
  assert.ok(nm && sub, '.pc-name 또는 .pc-sub 규칙이 없다');
  assert.ok(!/line-clamp|overflow:hidden|text-overflow|white-space:nowrap|max-height/.test(nm[1]), '과제 이름이 잘린다: ' + nm[1]);
  assert.ok(/overflow-wrap:anywhere/.test(nm[1]) && /word-break:keep-all/.test(nm[1]), '과제 이름이 낱말 단위 줄 바꿈이 아니다');
  assert.ok(!/line-clamp|overflow:hidden|text-overflow|white-space:nowrap/.test(sub[1]), '관심 과제 아랫줄(고객사, 상태)이 잘린다: ' + sub[1]);
  //  다른 규칙이 목록 이름에 자르기를 덧씌우지 않는다
  for (const m of c.matchAll(/([^{}]+)\{([^}]*(?:line-clamp|text-overflow)[^}]*)\}/g)) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((x) => x.trim());
    for (const x of sels) assert.ok(!/\.pc-name\b|\.pc-sub\b/.test(x), '목록 이름에 걸리는 자르기가 남았다: ' + x);
  }
  assert.ok(/\n\.pc-row\{[^}]*align-items:flex-start/.test(c), '목록 줄이 첫 줄 맞춤(flex-start)이 아니다');
  //  이름을 줄이는 JS(catFitName)를 과제 목록에 쓰지 않는다
  assert.ok(extractFunction(s, 'pcRender').indexOf('catFitName') < 0, 'pcRender 가 과제 이름을 줄인다(catFitName)');
}
function sSplit(s) {
  const c = s.slice(0, s.indexOf('</style>'));
  assert.ok(/\n\.pc-side\{width:var\(--pcsw,232px\);/.test(c), '.pc-side 폭이 --pcsw(기본 232px)가 아니다');
  assert.ok(/@media \(max-width:760px\)\{ \.pc-split\{display:none\} \}/.test(c), '좁은 폭에서 과제 목록 끌개를 숨기지 않는다');
  const h = extractFunction(s, 'pcSplitHtml');
  assert.ok(/class="splitter pc-split"/.test(h) && /role="separator"/.test(h) && /aria-orientation="vertical"/.test(h) && /tabindex="0"/.test(h)
    && /aria-valuenow=/.test(h) && /aria-valuemin=/.test(h) && /aria-valuemax=/.test(h) && /aria-label="과제 목록 너비 조절"/.test(h), '끌개 표식이 분할바(separator, aria 값)가 아니다');
  const r = extractFunction(s, 'pcRender');
  assert.ok(/\(narrow \? '' : pcSideHtml\(false\) \+ pcSplitHtml\(\)\)/.test(r), '끌개가 넓은 폭 껍데기의 목록 바로 뒤에 있지 않다');
  //  끌개는 껍데기를 새로 만드는 가지 안에서만 붙인다(다시 그리기마다 붙이면 처리기가 겹친다)
  const iIf = r.indexOf("main0.dataset.shell !== shellKey){"), iBind = r.indexOf('pcSplitBind('), iClose = r.indexOf('\n  }', iIf);
  assert.ok(iIf >= 0 && iBind > iIf && iBind < iClose, 'pcSplitBind 가 껍데기를 새로 만들 때만 불리지 않는다');
  //  두 끌개가 공용 함수를 쓴다
  assert.ok(/bindSplitter\(sp, \{ cssVar: '--dpw', key: 'taskCalendar\.panelW'/.test(extractFunction(s, 'setupSplitter')), '개인 탭 끌개가 bindSplitter 를 쓰지 않거나 열쇠가 바뀌었다');
  assert.ok(/bindSplitter\(sp, \{ cssVar: '--pcsw', key: PC_SW_KEY, def: PC_SW_DEF, left: true/.test(extractFunction(s, 'pcSplitBind')), '과제 목록 끌개가 bindSplitter 를 쓰지 않는다');
  assert.ok(/const PC_SW_KEY = 'tc_pcSideW', PC_SW_DEF = 232, PC_SW_MIN = 200, PC_SW_CAL = 480, PC_SW_RATIO = 0\.45;/.test(s), '과제 목록 폭 상수가 다르다');
  const b = extractFunction(s, 'bindSplitter');
  assert.ok(!/addEventListener\('pointermove'[^\n]*localStorage/.test(b), '끄는 동안 저장한다');
}
function sPunct(s) {
  const parts = ['bindSplitter', 'setupSplitter', 'pcSplitBounds', 'pcSplitBind', 'pcSplitHtml'].map((n) => extractFunction(s, n));
  //  분할바 절(머리부터 setupSplitter 끝까지). 단계 C 로 뒤 절(근태 편집 창 끌개)이 다른 파일(attend.js)에 갔다
  const i0 = s.indexOf('/* ---------- 좌/우 너비 조절 분할바(공용)'), i1 = s.indexOf('\n}\n', s.indexOf('function setupSplitter(')) + 3;
  parts.push(s.slice(i0, i1));
  for (const p of parts) assert.ok(!/[—–「」]| · /.test(p), '새 코드와 주석에 엠 대시, en 대시, 낫표, 띄어 쓴 가운데 점이 있다');
}
test('과제목록S1: 이름과 아랫줄은 자르지 않고 줄을 바꾼다(줄 수 제한, 말줄임, catFitName 없음)', () => sNames(src));
test('과제목록S2: 목록 끌개는 넓은 폭 껍데기의 목록 뒤, 껍데기를 만들 때 한 번 붙고, 두 끌개가 bindSplitter 를 같이 쓴다', () => sSplit(src));
test('과제목록S3: 새 코드와 주석에 금지 문장부호가 없다', () => sPunct(src));

/* ══ (J) jsdom ═══════════════════════════════════════════════════════ */
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

if (!JSDOM) {
  skip('과제목록J: jsdom 미설치, 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM, 'J1~J3 과 그에 기대는 변이가 등록되지 않았다');
} else {
  //  작은 틀: 개인 탭 main(폭 1200) 과 과제 탭 .pc-main(폭 W). 레이아웃이 없으니 getBoundingClientRect 를 바꿔 끼운다
  const FIX = '<!doctype html><html><body><main id="m"><div class="splitter" id="splitter" tabindex="0" role="separator"></div></main>'
    + '<section id="pcView"><div class="pc-main"><aside class="pc-side"></aside><div class="splitter pc-split" tabindex="0" role="separator"></div><div class="pc-area"></div></div></section></body></html>';
  function probe(s, { W = 1000, saved = null, savedPersonal = null } = {}) {
    const dom = new JSDOM(FIX, { runScripts: 'outside-only', url: 'https://tcapp.local/' });
    const w = dom.window;
    if (saved != null) w.localStorage.setItem('tc_pcSideW', String(saved));
    if (savedPersonal != null) w.localStorage.setItem('taskCalendar.panelW', String(savedPersonal));
    const constLine = (s.match(/\nconst PC_SW_KEY = [^\n]*\n/) || [''])[0];
    const letLine = (s.match(/\nlet pcSwWant = [^\n]*\n/) || [''])[0];
    w.eval(['const $ = (q) => document.querySelector(q);', constLine, letLine,
      ...['bindSplitter', 'setupSplitter', 'pcSplitBounds', 'pcSplitBind'].map((n) => extractFunction(s, n)),
      'window.__api = { setupSplitter, pcSplitBind, want: () => pcSwWant };'].join('\n'));
    const doc = w.document, main = doc.querySelector('.pc-main'), mm = doc.getElementById('m');
    const box = { W };
    main.getBoundingClientRect = () => ({ left: 0, right: box.W, width: box.W, top: 0, bottom: 600, height: 600 });
    doc.querySelector('.pc-split').getBoundingClientRect = () => ({ width: 7 });
    mm.getBoundingClientRect = () => ({ left: 0, right: 1200, width: 1200, top: 0, bottom: 600, height: 600 });
    const root = doc.documentElement;
    const T = {
      w, doc, box, root,
      sp: doc.querySelector('.pc-split'), psp: doc.getElementById('splitter'),
      pcsw: () => parseInt(root.style.getPropertyValue('--pcsw'), 10),
      dpw: () => parseInt(root.style.getPropertyValue('--dpw'), 10),
      key(el, key, shift = false) { const e = new w.KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; },
      ptr(el, type, x) { const e = new w.Event(type, { bubbles: true, cancelable: true }); e.button = 0; e.clientX = x; e.pointerId = 1; el.dispatchEvent(e); },
      ls: (k) => w.localStorage.getItem(k),
    };
    w.__api.setupSplitter();
    w.__api.pcSplitBind(T.sp);
    return T;
  }
  //  W=1000: 최대 = min(450, 1000-7-480=513) = 450. 최소 200
  const j1 = (s) => {
    const T = probe(s);
    assert.strictEqual(T.pcsw(), 232, '처음 폭이 232px 가 아니다');
    assert.strictEqual(T.sp.getAttribute('aria-valuenow'), '232');
    assert.strictEqual(T.sp.getAttribute('aria-valuemin'), '200');
    assert.strictEqual(T.sp.getAttribute('aria-valuemax'), '450', '최대가 .pc-main 의 45% 가 아니다');
    assert.strictEqual(T.ls('tc_pcSideW'), null, '처음 보이기만 했는데 저장했다');
    assert.ok(T.key(T.sp, 'ArrowRight'), '→ 를 끌개가 받지 않았다');
    assert.strictEqual(T.pcsw(), 248, '→ 가 목록을 16px 넓히지 않았다');
    T.key(T.sp, 'ArrowLeft'); assert.strictEqual(T.pcsw(), 232, '← 가 목록을 좁히지 않았다');
    T.key(T.sp, 'ArrowRight', true); assert.strictEqual(T.pcsw(), 296, 'Shift+→ 가 64px 가 아니다');
    T.key(T.sp, 'Home'); assert.strictEqual(T.pcsw(), 450, 'Home 이 가장 넓게가 아니다');
    T.key(T.sp, 'ArrowRight'); assert.strictEqual(T.pcsw(), 450, '최대를 넘었다');
    T.key(T.sp, 'End'); assert.strictEqual(T.pcsw(), 200, 'End 가 가장 좁게가 아니다');
    T.key(T.sp, 'ArrowLeft', true); assert.strictEqual(T.pcsw(), 200, '최소 밑으로 내려갔다');
    assert.strictEqual(T.ls('tc_pcSideW'), '200', '과제 목록 폭이 제 열쇠(tc_pcSideW)에 저장되지 않았다');
    assert.strictEqual(T.sp.getAttribute('aria-valuetext'), '200픽셀');
    assert.ok(!T.key(T.sp, 'a'), '다른 키를 삼켰다');
    //  끌기: 왼쪽 끝에서 잰 자리(가운데 보정 3px)
    T.ptr(T.sp, 'pointerdown', 303); T.ptr(T.sp, 'pointermove', 363);
    assert.strictEqual(T.pcsw(), 360, '끄는 동안 폭이 clientX - 왼쪽 끝이 아니다');
    assert.strictEqual(T.ls('tc_pcSideW'), '200', '끄는 동안 저장했다');
    T.ptr(T.sp, 'pointermove', 2000); assert.strictEqual(T.pcsw(), 450, '끌기가 최대를 넘었다');
    T.ptr(T.sp, 'pointermove', 303); T.ptr(T.sp, 'pointerup', 303);
    assert.strictEqual(T.ls('tc_pcSideW'), '300', '놓을 때 저장하지 않았다');
    //  개인 탭 끌개는 건드리지 않았다(열쇠, 변수)
    assert.strictEqual(T.dpw(), 240);
    assert.strictEqual(T.ls('taskCalendar.panelW'), '240', '개인 탭 끌개의 처음 확정이 바뀌었다');
  };
  //  창이 줄면 보이는 폭만 묶고 저장값은 그대로, 다시 넓어지면 저장값으로
  const j2 = (s) => {
    const T = probe(s, { saved: 420 });
    assert.strictEqual(T.pcsw(), 420, '저장된 폭을 되살리지 않았다');
    T.box.W = 800;   // 최대 = min(360, 313) = 313
    T.w.dispatchEvent(new T.w.Event('resize'));
    assert.strictEqual(T.pcsw(), 313, '창이 줄었는데 달력 480px 를 남기지 않았다');
    assert.strictEqual(T.ls('tc_pcSideW'), '420', '창 크기 묶기가 저장값을 덮었다');
    T.box.W = 1400; T.w.dispatchEvent(new T.w.Event('resize'));
    assert.strictEqual(T.pcsw(), 420, '창이 다시 넓어졌는데 저장값으로 돌아가지 않았다');
    const T2 = probe(s, { saved: 50 });
    assert.strictEqual(T2.pcsw(), 232, '최소보다 작은 저장값을 받아들였다');
  };
  //  개인 탭 끌개: 방향(← 넓히기), 열쇠, 변수 그대로
  const j3 = (s) => {
    const T = probe(s, { savedPersonal: 400 });
    assert.strictEqual(T.dpw(), 400);
    T.key(T.psp, 'ArrowLeft'); assert.strictEqual(T.dpw(), 416, '개인 탭 ← 가 오른쪽 패널을 넓히지 않았다');
    T.key(T.psp, 'ArrowRight', true); assert.strictEqual(T.dpw(), 352);
    T.key(T.psp, 'Home'); assert.strictEqual(T.dpw(), 820, '개인 탭 Home 이 main 폭 - 380 이 아니다');
    T.key(T.psp, 'End'); assert.strictEqual(T.dpw(), 240);
    assert.strictEqual(T.ls('taskCalendar.panelW'), '240');
    T.ptr(T.psp, 'pointerdown', 700); T.ptr(T.psp, 'pointermove', 700); T.ptr(T.psp, 'pointerup', 700);
    assert.strictEqual(T.ls('taskCalendar.panelW'), '500', '개인 탭 끌기가 main 오른쪽 끝 - clientX 가 아니다');
    assert.strictEqual(T.ls('tc_pcSideW'), null, '개인 탭 끌개가 과제 목록 열쇠에 썼다');
    assert.strictEqual(T.pcsw(), 232);
  };
  test('과제목록J1: 키보드(→ 넓힘, ← 좁힘, Shift, Home/End), 한계, 끌기, 제 열쇠에 저장', () => j1(src));
  test('과제목록J2: 창이 줄면 보이는 폭만 묶고 저장값은 지킨다', () => j2(src));
  test('과제목록J3: 개인 탭 끌개는 예전 그대로(← 넓힘, --dpw, taskCalendar.panelW)', () => j3(src));

  /* ══ (M) 변이 ═════════════════════════════════════════════════════ */
  const M = [
    ['M1 이름 두 줄 자르기 되돌리기', () => mutate(src, '.pc-name{font-size:var(--fs-body);color:var(--text);line-height:20px;overflow-wrap:anywhere;word-break:keep-all}',
      '.pc-name{font-size:var(--fs-body);color:var(--text);line-height:20px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:keep-all}'), [['S1', sNames]]],
    ['M2 아랫줄 말줄임 되돌리기', () => mutate(src, '.pc-sub{font-size:var(--fs-meta);color:var(--muted);overflow-wrap:anywhere;word-break:keep-all}',
      '.pc-sub{font-size:var(--fs-meta);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'), [['S1', sNames]]],
    ['M3 과제 목록 화살표 방향 뒤집기', () => mutate(src, "left: true, bounds: pcSplitBounds", "left: false, bounds: pcSplitBounds"), [['S2', sSplit], ['J1', j1]]],
    ['M4 창 묶기가 저장까지', () => mutate(src, "if(pcSwH && pcSwH.sp.isConnected) pcSwH.show(pcSwWant);", "if(pcSwH && pcSwH.sp.isConnected){ const v = pcSwH.show(pcSwWant); try{ localStorage.setItem(PC_SW_KEY, v); }catch(_){} }"), [['J2', j2]]],
    ['M5 개인 탭 방향을 과제와 같게', () => mutate(src, "def: 240, left: false,", "def: 240, left: true,"), [['J3', j3]]],
  ];
  for (const [name, make, checks] of M) {
    test(`과제목록${name}: ${checks.map((c) => c[0]).join(', ')} 가 잡는다`, async () => {
      const bad = make();
      for (const [id, fn] of checks) assert.ok(await failsAssert(() => fn(bad)), `${name}: ${id} 가 변이를 잡지 못했다`);
    });
  }
}
