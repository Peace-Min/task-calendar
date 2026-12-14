// 화면 파일 나누기 단계 A(docs/WEB-SPLIT.md 3장). DB 도 jsdom 도 필요 없다.
//
// 무엇을 잠그나
//   (1) 메인 html 이 가리키는 web/ 파일이 모두 있고, 합친 문서가 스타일 하나와 스크립트 하나로 된다(창 구분 표시 #tcWinMark 는 따로).
//   (2) 위젯 실행 파일이 web/ 을 통째로 싣는다(csproj), 켤 때 index.html 옆에 web/ 을 푼다(MainWindow).
//   (3) 설치 스크립트가 브라우저용 html 옆에 web/ 을 깐다(iss).
//   (4) NavigateToString 폴백은 합친 문서를 쓰고, 그 합치는 규칙(C# 정규식 둘)이 시험 도우미(loadAppSource)와 같은 글을 낸다.
//   (5) 창 구분 판정은 <head> 의 #tcWinMark 한 곳이고, 그 판정이 가르기 전(85e98bc) app 의 정의와 같다. app.js 는 결과를 읽기만 한다.
//
// 검사 함수(checks)를 시험과 변이가 같이 쓴다(이 저장소의 관례). 변이는 검사가 실제로 잡는지 보인다.
import vm from 'node:vm';
import { existsSync } from 'node:fs';
import { test, assert, readText, loadAppSource, inlineWebAssets, appWebFiles, APP_HTML_FILE } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = {
  html: readText(R(APP_HTML_FILE)),
  csproj: readText(R('widget/TaskCalendarWidget.csproj')),
  main: readText(R('widget/MainWindow.xaml.cs')),
  iss: readText(R('installer/task-calendar.iss')),
};
const read = (rel) => readText(R(rel));

// 변이 도우미(파일별 한 벌이 규약이다). 앵커가 없거나 여럿이면 변이 자체가 무효라 그 자리에서 실패한다.
function mutate(base, from, to) {
  const at = base.indexOf(from);
  assert.ok(at >= 0, `변이 준비 실패: 앵커를 못 찾았다 [${from}]`);
  assert.strictEqual(at, base.lastIndexOf(from), `변이 준비 실패: 앵커가 여러 곳이다 [${from}]`);
  return base.slice(0, at) + to + base.slice(at + from.length);
}

// C# 축자 문자열 상수(@"...")의 값. "" 는 " 하나다.
function csVerbatimConst(cs, name) {
  const m = new RegExp('private const string ' + name + ' = @"((?:[^"]|"")*)";').exec(cs);
  assert.ok(m, `MainWindow 에 ${name} 상수가 없다`);
  return m[1].replace(/""/g, '"');
}

// 창 구분의 기준(가르기 전 85e98bc 의 PEER, PEERWIN, ADMINWIN, ATTENDWIN 정의를 그대로 옮긴 표).
function expectedWin(search, host) {
  const q = new URLSearchParams(search);
  const peer = q.get('peer') === '1';
  return {
    peer,
    peerwin: host && !peer && q.get('peerwin') === '1',
    adminwin: host && !peer && q.get('win') === 'admin',
    attendwin: host && !peer && q.get('win') === 'attend',
  };
}
const SEARCHES = ['', '?peer=1', '?peerwin=1', '?win=admin', '?win=attend', '?win=other', '?peerwin=0',
  '?peer=1&peerwin=1', '?peer=1&win=admin', '?peer=1&win=attend', '?win=admin&peerwin=1', '?peer=0&win=attend', '?win=Admin'];

function headMarkScript(html) {
  const m = /<script id="tcWinMark">\n([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, '<head> 에 창 구분 스크립트(#tcWinMark)가 없다');
  return { code: m[1], at: m.index };
}

const checks = {
  // (1) 참조 파일이 있고, 합친 문서는 스타일 하나와 스크립트 하나(+ #tcWinMark)다.
  references(html, exists = (rel) => existsSync(R(rel))) {
    const files = appWebFiles(html);
    assert.deepStrictEqual(files, ['web/app.css', 'web/app.js'], '메인 html 이 가리키는 web/ 파일이 단계 A 의 둘(app.css, app.js)이 아니다: ' + files.join(', '));
    for (const f of files) assert.ok(exists(f), `메인 html 이 가리키는 파일이 없다: ${f}`);
    //  web/ 밖을 가리키는 바깥 참조가 없다(위젯은 web/ 만 싣는다)
    const other = [...html.matchAll(/<link\b[^>]*>|<script\b[^>]*\bsrc=[^>]*>/g)].map((m) => m[0]).filter((t) => !/(?:href|src)="web\//.test(t));
    assert.deepStrictEqual(other, [], 'web/ 밖을 가리키는 link, script 가 있다');
  },
  merged(doc) {
    assert.strictEqual((doc.match(/<style\b/g) || []).length, 1, '합친 문서의 <style> 이 하나가 아니다');
    assert.strictEqual((doc.match(/<script>/g) || []).length, 1, '합친 문서의 <script>(앱 본체)가 하나가 아니다');
    assert.deepStrictEqual((doc.match(/<script\b[^>]*>/g) || []), ['<script id="tcWinMark">', '<script>'], '합친 문서의 스크립트가 #tcWinMark 와 앱 본체 둘이 아니다');
    assert.ok(!/<link\b/.test(doc) && !/<script\b[^>]*\bsrc=/.test(doc), '합친 문서에 바깥 참조가 남았다');
    assert.ok(doc.indexOf('</style>') < doc.indexOf('<script id="tcWinMark">') && doc.indexOf('<script id="tcWinMark">') < doc.indexOf('</head>'),
      '#tcWinMark 가 스타일 뒤 <head> 안에 있지 않다');
    assert.ok(doc.indexOf('<body>') < doc.indexOf('<script>\n'), '앱 본체 스크립트가 본문 앞에 있다(본문 끝이어야 한다)');
  },
  // (2) 위젯: csproj 가 web/ 을 통째로, 고정 이름으로 싣는다. MainWindow 가 같은 머리로 찾고 index.html 옆에 푼다.
  widget(csproj, main) {
    assert.ok(/<EmbeddedResource Include="\.\.\\task-calendar-prototype\.html" Link="index\.html" LogicalName="tcapp\/index\.html" \/>/.test(csproj),
      'csproj 가 메인 html 을 tcapp/index.html 로 싣지 않는다');
    assert.ok(/<EmbeddedResource Include="\.\.\\web\\\*\*\\\*" LinkBase="web" LogicalName="tcapp\/web\/%\(RecursiveDir\)%\(Filename\)%\(Extension\)" \/>/.test(csproj),
      'csproj 가 web\\ 아래 전부를 tcapp/web/ 로 싣지 않는다');
    assert.ok(/private const string AppResourcePrefix = "tcapp\/";/.test(main), 'MainWindow 의 리소스 머리가 csproj 의 LogicalName(tcapp/)과 다르다');
    assert.ok(/rel\.StartsWith\(AppResourcePrefix \+ "web\/", StringComparison\.Ordinal\)/.test(main), 'MainWindow 가 tcapp/web/ 아래를 고르지 않는다');
    const write = main.indexOf('File.WriteAllText(Path.Combine(appDir, "index.html"), html, new UTF8Encoding(false));');
    const assets = main.indexOf('WriteWebAssets(appDir);');
    const nav = main.indexOf('web.CoreWebView2.Navigate("https://tcapp.local/index.html");');
    assert.ok(write >= 0 && assets > write && nav > assets, 'index.html 을 쓴 뒤, 열기 전에 web/ 을 풀지 않는다');
  },
  // (3) 설치: 브라우저용 html 옆 {app}\web 에 web\ 전부. 옛 판 파일은 먼저 지운다.
  installer(iss) {
    assert.ok(/#define SourceWebDir "\.\.\\web"/.test(iss), 'iss 에 SourceWebDir(..\\web)가 없다');
    const files = /\[Files\]([\s\S]*?)\n\[/.exec(iss);
    assert.ok(files, 'iss 의 [Files] 구역을 찾지 못했다');
    assert.ok(/\nSource: "\{#SourceHtml\}"; DestDir: "\{app\}"; DestName: "\{#MyAppHtmlName\}";/.test(files[1]), '브라우저용 html 줄이 없다');
    assert.ok(/\nSource: "\{#SourceWebDir\}\\\*"; DestDir: "\{app\}\\web"; Flags: ignoreversion recursesubdirs createallsubdirs\n/.test(files[1]),
      '브라우저용 html 옆({app}\\web)에 web\\ 전부를 깔지 않는다');
    assert.ok(/\[InstallDelete\]\n(?:;[^\n]*\n)*Type: filesandordirs; Name: "\{app\}\\web"\n/.test(iss), '설치 전에 옛 {app}\\web 을 지우지 않는다');
  },
  // (4) 폴백: 합친 문서를 넘기고, 그 합치기가 시험 도우미와 같은 글을 낸다.
  fallback(main, html, merged) {
    const calls = [...main.matchAll(/NavigateToString\(([^;]*)\);/g)].map((m) => m[1]);
    assert.deepStrictEqual(calls, ['InlineWebAssets(html)'], 'NavigateToString 폴백이 합친 문서(InlineWebAssets(html))를 넘기지 않는다: ' + calls.join(' | '));
    const link = csVerbatimConst(main, 'WebLinkPattern'), script = csVerbatimConst(main, 'WebScriptPattern');
    const style = /Regex\.Replace\(html, WebLinkPattern, m => "<style>\\n" \+ Read\(m\.Groups\[1\]\.Value\) \+ "<\/style>"\)/.test(main);
    const body = /Regex\.Replace\(html, WebScriptPattern, m => "<script>\\n" \+ Read\(m\.Groups\[1\]\.Value\) \+ "<\/script>"\)/.test(main);
    assert.ok(style && body, 'C# 폴백의 바꿔 넣는 모양이 <style>\\n + 내용 + </style>, <script>\\n + 내용 + </script> 가 아니다');
    //  C# 정규식을 그대로 JS 로 돌린다(이 두 식은 두 언어에서 뜻이 같은 문법만 쓴다)
    const viaCs = html
      .replace(new RegExp(link, 'g'), (_, rel) => '<style>\n' + read(rel) + '</style>')
      .replace(new RegExp(script, 'g'), (_, rel) => '<script>\n' + read(rel) + '</script>');
    assert.ok(viaCs === merged, 'C# 폴백 규칙으로 합친 글이 시험 도우미(loadAppSource)의 글과 다르다');
  },
  // (5) 창 구분: #tcWinMark 의 판정이 기준표와 같고, html 에 표시를 붙이며, app.js 는 결과만 읽는다.
  winMark(html, appJs) {
    const { code, at } = headMarkScript(html);
    assert.ok(at < html.indexOf('</head>'), '#tcWinMark 가 <head> 밖에 있다(본문보다 먼저 돌아야 한다)');
    for (const host of [false, true]) {
      for (const search of SEARCHES) {
        const ds = {};
        const win = host ? { chrome: { webview: {} } } : {};
        const ctx = vm.createContext({ window: win, location: { search }, document: { documentElement: { dataset: ds } }, URLSearchParams });
        vm.runInContext(code, ctx);
        const got = win.__tcWin, exp = expectedWin(search, host);
        assert.deepStrictEqual({ ...got }, exp, `창 구분 판정이 기준과 다르다(host=${host}, ${search || '(없음)'})`);
        const marks = { peerwin: exp.peerwin ? '1' : undefined, adminwin: exp.adminwin ? '1' : undefined, attendwin: exp.attendwin ? '1' : undefined };
        for (const k of Object.keys(marks)) assert.strictEqual(ds[k], marks[k], `html[data-${k}] 표시가 판정과 다르다(host=${host}, ${search || '(없음)'})`);
        assert.strictEqual(Object.keys(ds).length, Object.values(marks).filter(Boolean).length, '판정 밖의 표시를 붙인다');
      }
    }
    //  app.js 는 판정을 다시 하지 않는다(두 곳에 조건을 적지 않는다)
    assert.ok(/const __TCWIN = \(window\.__tcWin && typeof window\.__tcWin === 'object'\) \? window\.__tcWin : \{\};/.test(appJs), 'app.js 가 window.__tcWin 을 읽지 않는다');
    for (const [c, k] of [['PEER', 'peer'], ['PEERWIN', 'peerwin'], ['ADMINWIN', 'adminwin'], ['ATTENDWIN', 'attendwin']]) {
      assert.ok(new RegExp(`\\nconst ${c} = __TCWIN\\.${k} === true;\\n`).test(appJs), `app.js 의 ${c} 가 __TCWIN.${k} 를 읽지 않는다`);
    }
    assert.ok(!/get\('(?:peer|peerwin|win)'\)/.test(appJs), 'app.js 가 창 구분 주소(peer, peerwin, win)를 다시 읽는다');
    assert.ok(!/dataset\.(?:peerwin|adminwin|attendwin)\s*=/.test(appJs), 'app.js 가 창 구분 표시를 다시 붙인다');
  },
};

const merged = loadAppSource();
const appJs = read('web/app.js');

test('web-split(1): 메인 html 이 가리키는 web/ 파일이 모두 있다', () => checks.references(src.html));
test('web-split(1): 합친 문서는 스타일 하나와 앱 스크립트 하나(+ 창 구분 #tcWinMark)다', () => checks.merged(merged));
test('web-split(1): 합친 문서의 스타일과 스크립트는 web/app.css, web/app.js 글 그대로다', () => {
  const css = merged.slice(merged.indexOf('<style>\n') + 8, merged.indexOf('</style>'));
  const js = merged.slice(merged.indexOf('<script>\n') + 9, merged.lastIndexOf('</script>'));
  assert.ok(css === read('web/app.css') && js === appJs, '합친 문서의 스타일 또는 스크립트가 파일 글과 다르다');
  assert.strictEqual(inlineWebAssets(src.html, read), merged);
});
test('web-split(2): 위젯이 web/ 을 통째로 싣고 index.html 옆에 푼다', () => checks.widget(src.csproj, src.main));
test('web-split(3): 설치 스크립트가 브라우저용 html 옆에 web/ 을 깐다', () => checks.installer(src.iss));
test('web-split(4): NavigateToString 폴백은 합친 문서를 쓰고, 그 규칙이 시험 도우미와 같은 글을 낸다', () => checks.fallback(src.main, src.html, merged));
test('web-split(5): 창 구분 판정은 <head> 한 곳이고 가르기 전 정의와 같다. app.js 는 결과만 읽는다', () => checks.winMark(src.html, appJs));

// ── 변이: 검사가 실제로 잡는다 ─────────────────────────────────────────
test('web-split 변이①: C# 폴백의 스크립트 정규식이 어긋나면 (4)가 잡는다', () => {
  const bad = mutate(src.main, 'WebScriptPattern = @"<script src=""(web/[^""]+)""></script>";', 'WebScriptPattern = @"<script src=""(web/[^""]+)"" defer></script>";');
  assert.throws(() => checks.fallback(bad, src.html, merged), /시험 도우미/);
});
test('web-split 변이②: 폴백이 합치지 않은 html 을 넘기면 (4)가 잡는다', () => {
  const bad = mutate(src.main, 'NavigateToString(InlineWebAssets(html));', 'NavigateToString(html);');
  assert.throws(() => checks.fallback(bad, src.html, merged), /InlineWebAssets/);
});
test('web-split 변이③: #tcWinMark 판정 하나가 어긋나면(관리 창) (5)가 잡는다', () => {
  const bad = mutate(src.html, "w.adminwin = host && !w.peer && q.get('win') === 'admin';", "w.adminwin = host && q.get('win') === 'admin';");
  assert.throws(() => checks.winMark(bad, appJs), /창 구분 판정이 기준과 다르다\(host=true, \?peer=1&win=admin\)/);
});
test('web-split 변이④: csproj 가 web\\ 을 빼면 (2)가 잡고, iss 가 web\\ 을 빼면 (3)이 잡는다', () => {
  const badProj = mutate(src.csproj, '<EmbeddedResource Include="..\\web\\**\\*"', '<None Include="..\\web\\**\\*"');
  assert.throws(() => checks.widget(badProj, src.main), /web\\/);
  const badIss = mutate(src.iss, 'Source: "{#SourceWebDir}\\*"; DestDir: "{app}\\web";', 'Source: "{#SourceWebDir}\\*"; DestDir: "{app}";');
  assert.throws(() => checks.installer(badIss), /web/);
});
test('web-split 변이⑤: 메인 html 이 없는 파일을 가리키면 (1)이 잡는다', () => {
  const bad = mutate(src.html, '<script src="web/app.js"></script>', '<script src="web/app.js"></script>\n<script src="web/admin.js"></script>');
  assert.throws(() => checks.references(bad), /web\/admin\.js/);
});
