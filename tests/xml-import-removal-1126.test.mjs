// XML 가져오기 지움(2026-11-26, docs/FEEDBACK-1126.md F4)
//
// 이 파일이 지키는 것:
//   XML 내보내기를 2026-11 에 지웠으므로(export-removal-1118) 들여오는 길도 지웠다.
//     ① ⋯ 메뉴 'XML 가져오기… (이전 기록)'(옛 단추 btnImport), 미리보기 창(importModal), 파일 입력(importFile)
//     ② 빈 캘린더로 켤 때 묻던 이전 버전 기록 창(legacyModal, maybeAskLegacyImport)
//     ③ fromXML, toXML, xmlRoundTrip, applyImport 와 가져오기 정리(importNormalizeCats)
//     ④ 호스트 명령 pickImportXml, legacyXmlProbe, readLegacyXml 과 LegacyXmlProbe.cs, 원본 개명(RenameImportedSource, _lastImportPath)
//   남기는 것: 전체 데이터 초기화(btnClear, clearAll)와 그 전량 교체 명령(replaceAllState), 공식 과제 Excel 추출.
//   (S) 정적: 웹과 호스트에 지운 이름이 없고, 남길 것은 있다. 위키는 지운 기능에 적고 XML-가져오기 쪽은 없다.
//   (M) 변이: 지운 것을 하나 되살린 사본을 같은 검사에 넣으면 실패한다.
//   (R) jsdom: 위젯 모드로 앱을 띄워 ⋯ 메뉴에 XML 항목이 없고, 부팅이 legacyXmlProbe 를 보내지 않는다.
// 생략 규약: jsdom 이 없으면 (R)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { readdirSync, existsSync } from 'node:fs';
import { test, skip, assert, loadAppSource, loadPageSource, readText, stripCsComments, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

// 문서: (R) 부팅은 메인 창 문서(app = loadPageSource('main')). 웹 정적 검사 (S)와 그 변이 X1~X3 는 합친 글(allSrc = loadAppSource(), 모든 화면).
//   웹 어디에도 없어야 하고(관리 창 몫 포함), 남길 공식 과제 Excel 추출은 관리 창 몫(web/admin.js)에 있어서다.
const app = loadPageSource('main');
const allSrc = loadAppSource();
const R = (p) => new URL('../' + p, import.meta.url);
const hosts = readdirSync(R('widget/')).filter((f) => f.endsWith('.cs')).sort()
  .map((f) => ({ name: 'widget/' + f, code: readText(R('widget/' + f)) }));

//  보이는 문장만: HTML 주석, JS 주석, 패치노트(#patchModal, 옛 판 기록이라 역사로 둔다)를 걷는다(export-removal-1118 과 같은 방식).
const visibleOf = (src) => {
  let s = src.replace(/<!--[\s\S]*?-->/g, '');
  const a = s.indexOf('id="patchModal"');
  if (a >= 0) { const b = s.indexOf('<div class="overlay', a + 10); s = s.slice(0, a) + (b > a ? s.slice(b) : ''); }
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
};

// ── (S) 정적 ──────────────────────────────────────────────────────────
const GONE_WEB = [
  [/id="btnImport"|#btnImport\b/, 'XML 가져오기 단추(btnImport)'],
  [/id="importModal"|#importModal\b/, '가져오기 미리보기 창(importModal)'],
  [/id="importFile"|#importFile\b/, '가져오기 파일 입력(importFile)'],
  [/id="legacyModal"|#legacyModal\b/, '이전 버전 기록 창(legacyModal)'],
  [/\bfunction (fromXML|toXML|xmlRoundTrip|applyImport|startImport|showImportPreview|onImportFile|importNormalizeCats|maybeAskLegacyImport|legacyPromptImport|calendarIsEmpty)\(/, '가져오기 함수'],
  [/'pickImportXml'|'legacyXmlProbe'|'readLegacyXml'/, '가져오기 호스트 명령 호출'],
  [/\bpendingImport\b/, 'pendingImport'],
  [/\brenamedTo\b/, '원본 개명 토스트(renamedTo)'],
];
const GONE_HOST = [
  [/case "pickImportXml"|case "legacyXmlProbe"|case "readLegacyXml"/, '가져오기 명령 case'],
  [/\bPickImportXml\b|\bProbeLegacyXml\b|\bReadLegacyXml\b/, '가져오기 메서드'],
  [/\bRenameImportedSource\b|\b_lastImportPath\b/, '원본 개명'],
];
const checks = {
  webGone(src) {
    const bad = GONE_WEB.filter(([re]) => re.test(src)).map(([, n]) => n);
    assert.deepStrictEqual(bad, [], '웹에 없앤 XML 가져오기가 남았다: ' + bad.join(', '));
    const vis = visibleOf(src);
    assert.ok(!vis.includes('XML 가져오기'), '화면 문구(도움말, 사용설명서, 메뉴)에 "XML 가져오기"가 남았다');
  },
  webKept(src) {
    assert.ok(/<button id="btnClear" class="danger">/.test(src) && /async function clearAll\(\)/.test(src), '전체 데이터 초기화가 사라졌다');
    assert.ok(/hostRequest\(replaceAll \? 'replaceAllState' : 'saveState'/.test(src), '전량 교체 저장(replaceAllState)이 사라졌다(초기화가 쓴다)');
    assert.ok(/hostRequest\('exportProjectsXlsx'/.test(src), '공식 과제 Excel 추출이 사라졌다');
  },
  hostGone(list) {
    const bad = [];
    for (const h of list) {
      const code = stripCsComments(h.code);
      for (const [re, n] of GONE_HOST) if (re.test(code)) bad.push(h.name + ': ' + n);
    }
    assert.deepStrictEqual(bad, [], '호스트에 XML 가져오기가 남았다: ' + bad.join(', '));
  },
  hostKept(list) {
    const main = stripCsComments(list.find((h) => h.name === 'widget/MainWindow.xaml.cs').code);
    assert.ok(/case "replaceAllState":/.test(main), 'case "replaceAllState" 가 사라졌다(전체 데이터 초기화가 쓴다)');
    assert.ok(/case "exportProjectsXlsx":/.test(main), 'case "exportProjectsXlsx" 가 사라졌다');
  },
};

test('(S) 웹: XML 가져오기의 단추, 창, 함수, 호스트 호출이 없고 화면 문구에 "XML 가져오기"가 없다', () => checks.webGone(allSrc));
test('(S) 웹: 전체 데이터 초기화와 그 전량 교체 저장, 공식 과제 Excel 추출은 남는다', () => checks.webKept(allSrc));
test('(S) 호스트: widget/*.cs 에 가져오기 명령, 메서드, 원본 개명이 없고 LegacyXmlProbe.cs 가 없다', () => {
  checks.hostGone(hosts);
  assert.ok(!existsSync(R('widget/LegacyXmlProbe.cs')), 'widget/LegacyXmlProbe.cs 가 남았다');
  const csproj = readText(R('widget/TaskCalendarWidget.csproj'));
  assert.ok(!/LegacyXmlProbe/.test(csproj), 'csproj 가 LegacyXmlProbe 를 가리킨다');
});
test('(S) 호스트: replaceAllState(전체 데이터 초기화), exportProjectsXlsx 명령은 남는다', () => checks.hostKept(hosts));
test('(S) 위키: XML-가져오기 쪽이 없고, 지운 기능에 2026-11-26 항목이 있으며 다른 쪽이 그 쪽을 가리키지 않는다', () => {
  assert.ok(!existsSync(R('docs/wiki/XML-가져오기.md')), 'docs/wiki/XML-가져오기.md 가 남았다');
  const gone = readText(R('docs/wiki/지운-기능.md'));
  assert.ok(/## XML 가져오기 \(2026-11-26\)/.test(gone), '지운 기능에 XML 가져오기(2026-11-26) 항목이 없다');
  const links = readdirSync(R('docs/wiki/')).filter((f) => f.endsWith('.md'))
    .filter((f) => readText(R('docs/wiki/' + f)).includes('(XML-가져오기)'));
  assert.deepStrictEqual(links, [], '위키가 지운 XML-가져오기 쪽을 가리킨다: ' + links.join(', '));
});
test('(S) 루프 목록: run-loops.ps1 가 있으면 loop-import-ui 를 부르지 않고 그 파일도 없다', () => {
  assert.ok(!existsSync(R('tests/loop-import-ui.mjs')), 'tests/loop-import-ui.mjs 가 남았다');
  const ps = R('dist/rehearsal/run-loops.ps1');
  if (existsSync(ps)) assert.ok(!/loop-import-ui/.test(readText(ps)), 'run-loops.ps1 이 지운 loop-import-ui 를 부른다');
});

// ── (M) 변이 ─────────────────────────────────────────────────────────
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
test('변이 X1: ⋯ 메뉴에 XML 가져오기 단추를 되살리면 웹 검사가 실패한다', () => {
  const bad = mutate(allSrc, '<button id="btnClear" class="danger">', '<button id="btnImport">XML 가져오기… (이전 기록)</button>\n        <button id="btnClear" class="danger">');
  assert.throws(() => checks.webGone(bad), /btnImport/);
});
test('변이 X2: fromXML 을 되살리면 웹 검사가 실패한다', () => {
  const bad = mutate(allSrc, 'async function clearAll(){', 'function fromXML(text){ return null; }\nasync function clearAll(){');
  assert.throws(() => checks.webGone(bad), /가져오기 함수/);
});
test('변이 X3: 부팅이 legacyXmlProbe 를 다시 부르면 웹 검사가 실패한다', () => {
  const bad = mutate(allSrc, 'async function clearAll(){', "function _p(){ return hostRequest('legacyXmlProbe', {}); }\nasync function clearAll(){");
  assert.throws(() => checks.webGone(bad), /호스트 명령/);
});
test('변이 X4: 호스트에 case "pickImportXml" 을 되살리면 호스트 검사가 실패한다', () => {
  const list = hosts.map((h) => (h.name === 'widget/MainWindow.xaml.cs'
    ? { ...h, code: mutate(h.code, 'case "exportProjectsXlsx":', 'case "pickImportXml": PickImportXml(""); break;\n                    case "exportProjectsXlsx":') } : h));
  assert.throws(() => checks.hostGone(list), /가져오기 명령 case/);
});
test('변이 X5: 전량 교체 명령(replaceAllState)까지 지우면 남길 것 검사가 실패한다(과잉 삭제 방지)', () => {
  const list = hosts.map((h) => (h.name === 'widget/MainWindow.xaml.cs'
    ? { ...h, code: h.code.replace('case "replaceAllState":', 'case "replaceAllStateX":') } : h));
  assert.throws(() => checks.hostKept(list), /replaceAllState/);
});

// ── (R) jsdom ────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

if (!JSDOM) {
  skip('xml-import-removal-1126: jsdom 미설치: ⋯ 메뉴와 부팅 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  function bootWidget() {
    const posted = [];
    const dom = new JSDOM(app, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/',
      virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posted.push(o || { raw: String(m) }); }, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
      } });
    const w = dom.window;
    return { w, posted, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')), close: () => { try { w.close(); } catch (_) {} } };
  }

  test('(R) ⋯ 메뉴에 XML 항목이 없고, 빈 캘린더 부팅이 이전 기록 감지를 보내지 않으며 지운 함수가 전역에 없다', async () => {
    const W = bootWidget();
    try {
      //  빈 캘린더로 부팅한다(예전에는 이때 legacyXmlProbe 를 보냈다).
      W.ev("window.__applyState({categories:[],entries:[],todos:[],attendance:{}}, {userId:7, canWrite:true, schemaVersion:'24'})");
      await tick(60);
      W.ev("document.getElementById('btnMore').click();");
      assert.strictEqual(W.ev("document.getElementById('moreMenu').classList.contains('hidden')"), false, '⋯ 메뉴가 열리지 않았다(판정 불가)');
      const items = W.evJSON("[].map.call(document.querySelectorAll('#moreMenu button'), function(b){ return [b.id, b.textContent.trim()]; })");
      assert.ok(items.some(([id]) => id === 'btnClear'), '⋯ 메뉴에 전체 데이터 초기화가 없다(판정 불가): ' + JSON.stringify(items));
      const xml = items.filter(([id, t]) => id === 'btnImport' || /XML|가져오기/.test(t));
      assert.deepStrictEqual(xml, [], '⋯ 메뉴에 XML 가져오기 항목이 남았다: ' + JSON.stringify(xml));
      for (const id of ['importModal', 'legacyModal', 'importFile']) assert.strictEqual(W.ev("!!document.getElementById('" + id + "')"), false, '#' + id + ' 가 DOM 에 남았다');
      for (const fn of ['fromXML', 'toXML', 'xmlRoundTrip', 'applyImport', 'startImport', 'maybeAskLegacyImport']) {
        assert.strictEqual(W.ev('typeof ' + fn), 'undefined', fn + ' 가 전역에 남았다');
      }
      assert.strictEqual(W.ev('typeof window.__test.importXml'), 'undefined', '__test.importXml 이 남았다');
      const sent = W.posted.map((m) => m && m.cmd).filter(Boolean);
      assert.ok(sent.includes('ready') || sent.length > 0, '부팅 메시지가 하나도 없다(판정 불가)');
      for (const c of ['legacyXmlProbe', 'readLegacyXml', 'pickImportXml']) assert.ok(!sent.includes(c), '웹이 ' + c + ' 를 보냈다: ' + sent.join(','));
    } finally { W.close(); }
  });
}
