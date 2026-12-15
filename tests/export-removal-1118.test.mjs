// 내보내기 정리(11/18 회의 6번, 2026-11-20, docs/FEEDBACK-1118-EXPORT.md A안)
//
// 이 파일이 지키는 것:
//   보안상 내보내기를 최소로 한다. ⋯ 메뉴의 두 내보내기를 없앴다.
//     ① XML 내보내기(옛 단추 btnExport, exportXML): 내 과제와 일정 전부를 내 PC 에 XML 로 쓰던 것
//     ② 과제 데이터 내보내기(옛 단추 btnExportResearch, 창 exportModal, 호스트 명령 exportResearch): 캘린더.md 를 폴더에 쓰던 것
//   남기는 것: 관리 › 공식 과제 Excel 추출(#offExport, exportProjectsXlsx), 월간 보고 문서(exportMonthlyDocx).
//   이때 남겼던 XML 가져오기와 toXML 은 2026-11-26 에 지웠다(docs/FEEDBACK-1126.md F4, tests/xml-import-removal-1126.test.mjs).
//   (S) 정적: 웹과 호스트에 지운 이름이 없고, 남길 것은 있다.
//   (M) 변이: 지운 것을 하나 되살린 사본을 같은 검사에 넣으면 실패한다.
//   (R) jsdom: 위젯 모드로 앱을 띄워 ⋯ 메뉴를 열면 내보내기 단추가 없다. 지운 함수가 전역에 없다.
// 생략 규약: jsdom 이 없으면 (R)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
// 문서: (R) 부팅과 변이는 메인 창 문서(loadPageSource('main')). (S) 의 웹 검사는 실제 창 문서 둘을 본다. 지운 것은 메인과 관리 창 문서 모두에 없어야 하고,
//   남길 것 중 공식 과제 Excel 추출(#offExport)은 관리 창 문서에, 전체 데이터 초기화와 월간 보고 문서는 메인 창 문서에 있어야 한다.
import { readdirSync } from 'node:fs';
import { test, skip, assert, loadPageSource, readText, stripCsComments, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');
const adminDoc = loadPageSource('admin');
const R = (p) => new URL('../' + p, import.meta.url);
const hosts = readdirSync(R('widget/')).filter((f) => f.endsWith('.cs')).sort()
  .map((f) => ({ name: 'widget/' + f, code: readText(R('widget/' + f)) }));
const mainCs = () => hosts.find((h) => h.name === 'widget/MainWindow.xaml.cs').code;

//  보이는 문장만: HTML 주석, JS 주석, 패치노트(#patchModal, 옛 판 기록이라 역사로 둔다)를 걷는다(xml-wording 과 같은 방식).
const visibleOf = (src) => {
  let s = src.replace(/<!--[\s\S]*?-->/g, '');
  const a = s.indexOf('id="patchModal"');
  if (a >= 0) { const b = s.indexOf('<div class="overlay', a + 10); s = s.slice(0, a) + (b > a ? s.slice(b) : ''); }
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
};

// ── (S) 정적 ──────────────────────────────────────────────────────────
const GONE_WEB = [
  [/id="btnExport"/, 'XML 내보내기 단추(btnExport)'],
  [/\$\('#btnExport'\)/, 'XML 내보내기 배선'],
  [/id="btnExportResearch"|#btnExportResearch/, '과제 데이터 내보내기 단추(btnExportResearch)'],
  [/id="exportModal"|#exportModal/, '과제 데이터 내보내기 창(exportModal)'],
  [/\bexportXML\b/, 'exportXML'],
  [/\brunResearchExport\b/, 'runResearchExport'],
  [/\bbuildCalendarExportMd\b/, 'buildCalendarExportMd'],
  [/\bopenExportModal\b|\bsetExportBusy\b|\bcountExportScope\b|\bupdateExportCount\b|\bsetExportRange\b/, '내보내기 창 함수'],
  [/hostRequest\('exportResearch'|cmd:\s*'exportResearch'|'exportResearch'/, "호스트 명령 'exportResearch' 호출"],
];
const checks = {
  webGone(src) {
    const bad = GONE_WEB.filter(([re]) => re.test(src)).map(([, n]) => n);
    assert.deepStrictEqual(bad, [], '웹에 없앤 내보내기가 남았다: ' + bad.join(', '));
    const vis = visibleOf(src);
    assert.ok(!vis.includes('XML로 내보내기'), '화면 문구에 "XML로 내보내기"가 남았다(사본을 남기라는 안내도 정리 대상)');
  },
  //  main: 메인 창 문서, admin: 관리 창 문서(공식 과제 Excel 추출은 관리 창의 공식 과제 화면에 있다)
  webKept(main, admin) {
    assert.ok(/<button id="btnClear" class="danger">/.test(main), '전체 데이터 초기화 단추가 사라졌다');
    assert.ok(/id="offExport"/.test(admin) && /hostRequest\('exportProjectsXlsx'/.test(admin), '공식 과제 Excel 추출(#offExport, exportProjectsXlsx)이 관리 창에서 사라졌다');
    assert.ok(/hostRequest\('exportMonthlyDocx'/.test(main), '월간 보고 문서(exportMonthlyDocx)가 사라졌다');
  },
  hostGone(list) {
    const bad = [];
    for (const h of list) {
      const code = stripCsComments(h.code);
      if (/case "exportResearch"/.test(code)) bad.push(h.name + ': case "exportResearch"');
      if (/\bRunResearchExport\b/.test(code)) bad.push(h.name + ': RunResearchExport');
      if (/"exportResearch"/.test(code)) bad.push(h.name + ': "exportResearch"');
    }
    assert.deepStrictEqual(bad, [], '호스트에 과제 데이터 내보내기가 남았다: ' + bad.join(', '));
  },
  hostKept(main) {
    const code = stripCsComments(main);
    assert.ok(/case "exportProjectsXlsx":/.test(code), 'case "exportProjectsXlsx" 가 사라졌다(공식 과제 Excel 추출은 남는다)');
    assert.ok(/case "exportMonthlyDocx":/.test(code), 'case "exportMonthlyDocx" 가 사라졌다(월간 보고 문서는 남는다)');
  },
};

test('(S) 웹: XML 내보내기, 과제 데이터 내보내기의 단추, 창, 함수, 호스트 호출이 없고 화면 문구에 "XML로 내보내기"가 없다(메인, 관리 창 문서)', () => {
  checks.webGone(app);
  checks.webGone(adminDoc);
});
test('(S) 웹: 전체 데이터 초기화, 공식 과제 Excel 추출, 월간 보고 문서는 남는다', () => checks.webKept(app, adminDoc));
test('(S) 호스트: widget/*.cs 에 case "exportResearch" 와 RunResearchExport 가 없다', () => checks.hostGone(hosts));
test('(S) 호스트: exportProjectsXlsx, exportMonthlyDocx 명령은 남는다', () => checks.hostKept(mainCs()));

// ── (M) 변이 ─────────────────────────────────────────────────────────
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
test('변이 E1: ⋯ 메뉴에 XML 내보내기 단추를 되살리면 웹 검사가 실패한다', () => {
  const bad = mutate(app, '<button id="btnClear" class="danger">', '<button id="btnExport">XML로 내보내기 (내 PC 사본)</button>\n        <button id="btnClear" class="danger">');
  assert.throws(() => checks.webGone(bad), /btnExport/);
});
test("변이 E2: hostRequest('exportResearch' 를 되살리면 웹 검사가 실패한다", () => {
  const bad = mutate(app, 'async function clearAll(){', "async function _x(){ return hostRequest('exportResearch', {}); }\nasync function clearAll(){");
  assert.throws(() => checks.webGone(bad), /exportResearch/);
});
test('변이 E3: 저장 실패 토스트에 "XML로 내보내기" 안내를 되살리면 문구 검사가 실패한다', () => {
  const bad = mutate(app, "toast('저장 실패: 기록을 저장하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요'",
    "toast('저장 실패: 기록을 저장하지 못했습니다. ⋯ 메뉴의 XML로 내보내기로 사본을 남기세요'");
  assert.throws(() => checks.webGone(bad), /XML로 내보내기/);
});
test('변이 E4: 호스트에 case "exportResearch" 를 되살리면 호스트 검사가 실패한다', () => {
  const list = hosts.map((h) => (h.name === 'widget/MainWindow.xaml.cs'
    ? { ...h, code: mutate(h.code, 'case "exportProjectsXlsx":', 'case "exportResearch": RunResearchExport(); break;\r\r\n                    case "exportProjectsXlsx":') } : h));
  assert.throws(() => checks.hostGone(list), /exportResearch/);
});
test('변이 E5: 전체 데이터 초기화 단추를 같이 지우면 남길 것 검사가 실패한다(과잉 삭제 방지)', () => {
  const bad = mutate(app, '<button id="btnClear" class="danger">', '<button id="btnClearX" class="danger">');
  assert.throws(() => checks.webKept(bad, adminDoc), /초기화/);
});
test('변이 E6: 관리 창 문서에서 공식 과제 Excel 추출 단추를 지우면 남길 것 검사가 실패한다(관리 창 문서를 실제로 본다)', () => {
  const bad = adminDoc.replace(/id="offExport"/, 'id="offExportX"');
  assert.notStrictEqual(bad, adminDoc, '변이 앵커를 찾지 못했다: id="offExport"');
  assert.throws(() => checks.webKept(app, bad), /Excel 추출/);
});

// ── (R) jsdom ────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

if (!JSDOM) {
  skip('export-removal-1118: jsdom 미설치: ⋯ 메뉴 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  //  위젯 모드(HOST=true): 호스트로 가는 메시지를 붙잡는다(git-removal-web 의 부팅과 같다).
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

  test('(R) ⋯ 메뉴를 열면 내보내기 단추가 없고 전체 데이터 초기화가 있다', async () => {
    const W = bootWidget();
    try {
      await tick(40);
      W.ev("document.getElementById('btnMore').click();");
      assert.strictEqual(W.ev("document.getElementById('moreMenu').classList.contains('hidden')"), false, '⋯ 메뉴가 열리지 않았다(판정 불가)');
      const items = W.evJSON("[].map.call(document.querySelectorAll('#moreMenu button'), function(b){ return [b.id, b.textContent.trim()]; })");
      const ids = items.map((x) => x[0]);
      assert.ok(ids.includes('btnClear') && ids.includes('btnSettings'), '⋯ 메뉴의 남길 단추가 없다: ' + ids.join(','));
      const exp = items.filter(([id, t]) => /^btnExport/.test(id) || /내보내기/.test(t));
      assert.deepStrictEqual(exp, [], '⋯ 메뉴에 내보내기 단추가 남았다: ' + JSON.stringify(exp));
      assert.strictEqual(W.ev("!!document.getElementById('exportModal')"), false, '과제 데이터 내보내기 창이 DOM 에 남았다');
      for (const fn of ['exportXML', 'runResearchExport', 'openExportModal', 'buildCalendarExportMd']) {
        assert.strictEqual(W.ev('typeof ' + fn), 'undefined', fn + ' 가 전역에 남았다');
      }
      const sent = W.posted.map((m) => m && m.cmd).filter(Boolean);
      assert.ok(!sent.includes('exportResearch'), '웹이 exportResearch 를 보냈다: ' + sent.join(','));
    } finally { W.close(); }
  });
}
