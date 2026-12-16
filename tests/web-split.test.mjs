// 화면 파일 나누기 단계 A, B(docs/WEB-SPLIT.md 3장). DB 는 필요 없다. 부팅 시험은 jsdom 이 있어야 돈다.
//
// 무엇을 잠그나
//   (1) 화면별 문서가 읽는 파일: 메인 html 은 core 와 main, 관리 창 문서(web/admin.html)는 core 와 admin 만 읽는다. 모두 있고,
//       web/ 밖이나 다른 화면 파일을 읽지 않는다. 단계 A 의 web/app.css, web/app.js 는 없다.
//   (2) 위젯 실행 파일이 web/ 을 통째로 싣는다(csproj), 켤 때 index.html 옆에 web/ 을 푼다(MainWindow). 관리 창 주소는 web/admin.html 이다(AppWindow).
//   (3) 설치 스크립트가 브라우저용 html 옆에 web/ 을 깐다(iss).
//   (4) NavigateToString 폴백은 메인 문서를 합쳐 쓰고, 그 합치는 규칙(C# 정규식 둘)이 시험 도우미(loadPageSource('main'))와 같은 글을 낸다.
//   (5) 창 구분 판정은 web/winmark.js 한 곳이고 두 문서가 <head> 에서 읽는다. 판정이 가르기 전(85e98bc)의 정의와 같다. 스크립트는 결과만 읽는다.
//   (6) 두 문서의 요소: 관리 요소 11개는 관리 창 문서에만, 같은 글 요소 4개(확인 창 둘, 알림 띠, 버전 관문)는 두 문서에 같은 글로.
//   (7) 스크립트 경계(정적, 파서 없이): 한 이름은 한 파일에만 정의된다. 한 파일의 글에는 그 파일을 읽는 모든 창이 함께 읽는 파일의 이름만
//       typeof 가드 없이 나온다(창별 파일 표 tests/web-split-files.mjs 의 WINDOW_FILES, 죽은 갈래 예외는 정의와 이름을 적은 표 DEAD_MENTION).
//   (8) 모든 화면을 합친 시험 문서(loadAppSource): 스타일 하나, 스크립트 하나, 관리 요소 포함. 각 파일 글이 그대로 들어간다.
//   (9) jsdom 부팅: 관리 창 문서만으로 오류 없이 부팅해 준비 알림과 목록 읽기를 보내고, 11개 메뉴가 도킹되고, Esc, 닫기 확인이 돈다.
//       메인 문서만으로 위젯, 브라우저, 근태 창, 열람 창, 열람 프레임이 오류 없이 부팅해 첫 명령이 같다.
//
// 검사 함수(checks)를 시험과 변이가 같이 쓴다(이 저장소의 관례). 변이는 검사가 실제로 잡는지 보인다.
import vm from 'node:vm';
import { existsSync } from 'node:fs';
import { test, skip, assert, readText, loadAppSource, loadPageSource, inlineWebAssets, inlinePageAssets, pageFiles, buildAppSource,
         extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM,
         APP_HTML_FILE, PAGES, MAIN_PAGE_FILES, MAIN_PARTS, ADMIN_PAGE_FILES, WINMARK_FILE } from './harness.mjs';
import { ALL_JS, topDefs, crossRefScan, DEAD_MENTION, LOCAL_SAME_NAME, WINDOW_FILES, WINDOW_CSS } from './web-split-files.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const read = (rel) => readText(R(rel));
const src = {
  html: read(APP_HTML_FILE),
  admin: read(PAGES.admin.html),
  winmark: read(WINMARK_FILE),
  csproj: read('widget/TaskCalendarWidget.csproj'),
  main: read('widget/MainWindow.xaml.cs'),
  aw: read('widget/AppWindow.cs').replace(/\r/g, ''),
  iss: read('installer/task-calendar.iss'),
};
const JS = Object.fromEntries(ALL_JS.filter((f) => existsSync(R('web/' + f + '.js'))).map((f) => [f, read('web/' + f + '.js')]));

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
function runWinMark(code, search, host) {
  const ds = {};
  const win = host ? { chrome: { webview: {} } } : {};
  vm.runInContext(code, vm.createContext({ window: win, location: { search }, document: { documentElement: { dataset: ds } }, URLSearchParams }));
  return { got: { ...win.__tcWin }, ds };
}

// 관리 요소와 같은 글 요소(docs/WEB-SPLIT.md 3.B.1)
const ADMIN_IDS = ['adminHub', 'officialModal', 'officialEditModal', 'customerModal', 'codeModal', 'roomAdminModal', 'bcModal',
  'userAdminModal', 'userEditModal', 'orgTitleModal', 'trashModal'];
const SHARED_IDS = ['confirmModal', 'confirmTypedModal', 'toastWrap', 'vgGate'];
// 본문 최상위 요소 하나의 글(여는 태그부터 짝이 맞는 닫는 태그까지). 정규식 수준: 같은 이름 태그의 여닫음을 센다.
function topElement(html, id) {
  const open = new RegExp('\\n<(\\w+)\\b[^>]*\\bid="' + id + '"[^>]*>').exec(html);
  if (!open) return null;
  const tag = open[1], start = open.index + 1;
  const re = new RegExp('<(/?)' + tag + '\\b[^>]*>', 'g');
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return null;
}
const bodyOf = (html) => html.slice(html.indexOf('<body>'), html.indexOf('</body>'));
const topIds = (html) => [...bodyOf(html).matchAll(/\n<\w+\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);

// ── 스크립트 경계 검사(정적, 파서 없이): 도우미는 tests/web-split-files.mjs ──────────
// 죽은 갈래 예외(docs/WEB-SPLIT.md 3.B.7): core 의 이 함수들은 관리 창에서 SUBWIN, bootOk 로 끝나는 갈래에서만 메인 이름을 읽는다.
// 함수 글 전체를 검사에서 뺀다. 이름과 까닭을 적은 표이고, 늘리려면 까닭을 같이 적는다.
const DEAD_BRANCH = {
  connNoteCatalog: '관리 창에서는 bootOk 가 늘 거짓이라 conn, connSuspect 갈래에 가지 않는다',
  vgUnsaved: 'HOST && !PEER && !SUBWIN 이 관리 창에서 거짓이라 unsaved, __dbSaving 을 읽지 않는다',
  vgShow: '로그인 화면과 연결 표시(hideLoginGate, __vgLoginPending, connSyncUi) 갈래는 SUBWIN 이 아닐 때만 돈다',
};
function crossRefs(js) {
  return crossRefScan(js, { dead: DEAD_BRANCH, local: LOCAL_SAME_NAME, mention: DEAD_MENTION }, extractFunction);
}

const checks = {
  // (1) 화면별 문서가 읽는 파일
  references(html, admin, exists = (rel) => existsSync(R(rel))) {
    assert.deepStrictEqual(pageFiles('main', html), MAIN_PAGE_FILES, '메인 html 이 읽는 파일이 core, base, cal, attend, peer, main(+ winmark.js)이 아니다: ' + pageFiles('main', html).join(', '));
    assert.deepStrictEqual(pageFiles('admin', admin), ADMIN_PAGE_FILES, '관리 창 문서가 읽는 파일이 core 와 admin(+ winmark.js)이 아니다: ' + pageFiles('admin', admin).join(', '));
    for (const f of [...MAIN_PAGE_FILES, ...ADMIN_PAGE_FILES]) assert.ok(exists(f), `화면 문서가 가리키는 파일이 없다: ${f}`);
    //  다른 모양의 바깥 참조(속성 순서가 다른 link, defer, 다른 화면 파일, web/ 밖)가 없다
    const refs = (h) => [...h.matchAll(/<link\b[^>]*>|<script\b[^>]*\bsrc=[^>]*>|\bsrc="[^"]*\.(?:js|css)"|\bhref="[^"]*\.(?:js|css)"/g)].map((m) => m[0]);
    assert.deepStrictEqual(refs(html).filter((t) => !/^<link rel="stylesheet" href="web\/(?:core|base|cal|attend|peer|main)\.css">$|^<script src="web\/(?:winmark|core|base|cal|attend|peer|main)\.js">$|^(?:href|src)="web\/(?:winmark|core|base|cal|attend|peer|main)\.(?:js|css)"$/.test(t)), [],
      '메인 html 이 core, base, cal, attend, peer, main, winmark 밖의 파일을 읽는다');
    assert.deepStrictEqual(refs(admin).filter((t) => !/^<link rel="stylesheet" href="(?:core|admin)\.css">$|^<script src="(?:winmark|core|admin)\.js">$|^(?:href|src)="(?:winmark|core|admin)\.(?:js|css)"$/.test(t)), [],
      '관리 창 문서가 core, admin, winmark 밖의 파일을 읽는다');
    assert.ok(!/\b(?:href|src)="[^"]*admin\.(?:js|css)"/.test(html), '메인 html 이 관리 창 파일(admin.js, admin.css)을 가리킨다');
    assert.ok(!/\b(?:href|src)="[^"]*main\.(?:js|css)"/.test(admin), '관리 창 문서가 메인 파일(main.js, main.css)을 가리킨다');
    for (const old of ['web/app.js', 'web/app.css']) assert.ok(!exists(old), `단계 A 의 ${old} 가 남아 있다(가른 뒤에는 없어야 한다)`);
  },
  // (2) 위젯: csproj 가 web/ 을 통째로, 고정 이름으로 싣는다. MainWindow 가 같은 머리로 찾고 index.html 옆에 푼다. 관리 창은 web/admin.html.
  widget(csproj, main, aw) {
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
    //  따로 뜨는 창의 주소: 관리, 열람, 근태 창은 저마다 자기 문서(단계 B, D, C)
    const urls = Object.fromEntries([...aw.matchAll(/Id = "(\w+)", Name = "[^"]*", Url = "([^"]*)"/g)].map((m) => [m[1], m[2]]));
    assert.deepStrictEqual(urls, {
      peer: PAGES.peer.url,
      admin: PAGES.admin.url,
      attend: PAGES.attend.url,
    }, '따로 뜨는 창의 주소가 다르다(관리 창은 web/admin.html?win=admin, 열람 창은 web/peer.html?peerwin=1, 근태 창은 web/attend.html?win=attend)');
    assert.ok(/core\.SetVirtualHostNameToFolderMapping\("tcapp\.local", _appDir, CoreWebView2HostResourceAccessKind\.Allow\);\n\s*core\.Navigate\(Kind\.Url\);/.test(aw),
      '따로 뜨는 창이 메인 창과 같은 폴더(_appDir)를 tcapp.local 로 매핑해 그 주소를 열지 않는다');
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
  // (4) 폴백: 합친 메인 문서를 넘기고, 그 합치기가 시험 도우미(메인 문서)와 같은 글을 낸다.
  fallback(main, html, mainDoc) {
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
    assert.ok(viaCs === mainDoc, 'C# 폴백 규칙으로 합친 글이 시험 도우미(loadPageSource(\'main\'))의 글과 다르다');
    assert.ok(!/<link\b|<script\b[^>]*\bsrc=/.test(viaCs), 'C# 폴백 규칙으로 합친 글에 바깥 참조가 남는다(폴백은 파일을 읽지 못한다)');
  },
  // (5) 창 구분: web/winmark.js 의 판정이 기준표와 같고, 두 문서가 본문보다 먼저 읽으며, 스크립트는 결과만 읽는다.
  winMark(winmark, html, admin, js, aw) {
    for (const [name, h, ref] of [['메인 html', html, '<script src="web/winmark.js"></script>'], ['관리 창 문서', admin, '<script src="winmark.js"></script>']]) {
      const at = h.indexOf(ref);
      assert.ok(at >= 0 && at < h.indexOf('</head>'), `${name} 이 <head> 에서 창 구분 스크립트(winmark.js)를 읽지 않는다`);
      assert.ok(!/<script id="tcWinMark">/.test(h) && !/__tcWin\s*=/.test(h), `${name} 에 창 구분 판정이 따로 적혀 있다(판정은 winmark.js 한 곳)`);
    }
    for (const host of [false, true]) {
      for (const search of SEARCHES) {
        const { got, ds } = runWinMark(winmark, search, host), exp = expectedWin(search, host);
        assert.deepStrictEqual(got, exp, `창 구분 판정이 기준과 다르다(host=${host}, ${search || '(없음)'})`);
        const marks = { peerwin: exp.peerwin ? '1' : undefined, adminwin: exp.adminwin ? '1' : undefined, attendwin: exp.attendwin ? '1' : undefined };
        for (const k of Object.keys(marks)) assert.strictEqual(ds[k], marks[k], `html[data-${k}] 표시가 판정과 다르다(host=${host}, ${search || '(없음)'})`);
        assert.strictEqual(Object.keys(ds).length, Object.values(marks).filter(Boolean).length, '판정 밖의 표시를 붙인다');
      }
    }
    //  위젯이 여는 관리 창 주소는 위젯 안에서 관리 창으로 판정된다(문서와 주소가 어긋나지 않는다)
    const adminUrl = /Id = "admin", Name = "[^"]*", Url = "([^"]*)"/.exec(aw);
    assert.ok(adminUrl, 'AppWindow 의 관리 창 주소를 찾지 못했다');
    const u = new URL(adminUrl[1]);
    assert.strictEqual(u.pathname, '/web/admin.html', '관리 창 주소가 관리 창 문서가 아니다');
    assert.deepStrictEqual(runWinMark(winmark, u.search, true).got, { peer: false, peerwin: false, adminwin: true, attendwin: false },
      '위젯이 여는 관리 창 주소가 관리 창으로 판정되지 않는다');
    //  core.js 가 결과를 읽고, 어느 스크립트도 판정을 다시 하지 않는다(두 곳에 조건을 적지 않는다)
    assert.ok(/const __TCWIN = \(window\.__tcWin && typeof window\.__tcWin === 'object'\) \? window\.__tcWin : \{\};/.test(js.core), 'core.js 가 window.__tcWin 을 읽지 않는다');
    for (const [c, k] of [['PEER', 'peer'], ['PEERWIN', 'peerwin'], ['ADMINWIN', 'adminwin'], ['ATTENDWIN', 'attendwin']]) {
      assert.ok(new RegExp(`\\nconst ${c} = __TCWIN\\.${k} === true;\\n`).test(js.core), `core.js 의 ${c} 가 __TCWIN.${k} 를 읽지 않는다`);
    }
    for (const [f, t] of Object.entries(js)) {
      assert.ok(!/get\('(?:peer|peerwin|win)'\)/.test(t), `${f}.js 가 창 구분 주소(peer, peerwin, win)를 다시 읽는다`);
      assert.ok(!/dataset\.(?:peerwin|adminwin|attendwin)\s*=/.test(t), `${f}.js 가 창 구분 표시를 다시 붙인다`);
    }
  },
  // (6) 두 문서의 요소
  elements(html, admin) {
    for (const id of ADMIN_IDS) assert.ok(!new RegExp('\\bid="' + id + '"').test(html), `메인 html 에 관리 요소 #${id} 가 남아 있다`);
    assert.deepStrictEqual(topIds(admin), [...ADMIN_IDS, ...SHARED_IDS], '관리 창 문서 본문의 최상위 요소가 관리 요소 11개와 같은 글 요소 4개가 아니다');
    for (const id of SHARED_IDS) {
      const a = topElement(html, id), b = topElement(admin, id);
      assert.ok(a && b, `같은 글 요소 #${id} 가 두 문서 중 한쪽에 없다`);
      assert.ok(a === b, `같은 글 요소 #${id} 의 글이 두 문서에서 다르다(한쪽을 고치면 다른 쪽도 같이 고친다)`);
    }
  },
  // (7) 스크립트 경계
  defsOnce(js) {
    const defs = Object.fromEntries(Object.entries(js).map(([k, v]) => [k, topDefs(v)]));
    const dup = [];
    for (const [f, d] of Object.entries(defs)) for (const [n, c] of d) if (c > 1) dup.push(`${f}.js 안에서 ${n} 를 ${c}번 정의한다`);
    const fs = Object.keys(defs);
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) for (const n of defs[fs[i]].keys()) if (defs[fs[j]].has(n)) dup.push(`${n} 가 ${fs[i]}.js 와 ${fs[j]}.js 에 함께 정의된다`);
    assert.deepStrictEqual(dup, [], '같은 이름이 두 곳에 정의된다');
  },
  crossRefs(js) {
    for (const [fn] of Object.entries(DEAD_BRANCH)) assert.ok(new RegExp('\\nfunction ' + fn + '\\(').test(js.core), `죽은 갈래 예외 ${fn} 가 core.js 에 없다(표를 정리한다)`);
    for (const [f, names] of Object.entries(LOCAL_SAME_NAME)) for (const n of Object.keys(names))
      assert.ok(new RegExp('\\n[ \\t]+(?:const|let|var)\\s+' + n + '\\b|^function \\w+\\(' + n + '\\)', 'm').test(js[f] || ''), `${f}.js 에 지역 ${n} 선언이 없다(LOCAL_SAME_NAME 을 정리한다)`);
    const r = crossRefs(js);
    assert.deepStrictEqual(r.hits, [], '다른 화면 파일의 이름을 가드 없이 부른다');
    //  예외 표가 낡지 않았다: 적은 이름을 그 정의 안에서 아직 가드 없이 쓴다
    const stale = [];
    for (const [k, [names]] of Object.entries(DEAD_MENTION)) for (const n of names) if (!r.used.has(k + '>' + n)) stale.push(k + ' ' + n);
    assert.deepStrictEqual(stale, [], '죽은 갈래 예외 표(DEAD_MENTION)에 있는데 이제 가드 없이 쓰지 않는 이름(표에서 뺀다)');
  },
  // (8) 모든 화면을 합친 시험 문서
  merged(doc, read) {
    assert.strictEqual((doc.match(/<style\b/g) || []).length, 1, '합친 문서의 <style> 이 하나가 아니다');
    assert.deepStrictEqual((doc.match(/<script\b[^>]*>/g) || []), ['<script id="tcWinMark">', '<script>'], '합친 문서의 스크립트가 #tcWinMark 와 앱 본체 둘이 아니다');
    assert.ok(!/<link\b/.test(doc) && !/<script\b[^>]*\bsrc=/.test(doc), '합친 문서에 바깥 참조가 남았다');
    assert.ok(doc.indexOf('</style>') < doc.indexOf('<script id="tcWinMark">') && doc.indexOf('<script id="tcWinMark">') < doc.indexOf('</head>'),
      '#tcWinMark 가 스타일 뒤 <head> 안에 있지 않다');
    assert.ok(doc.indexOf('<body>') < doc.indexOf('<script>\n'), '앱 본체 스크립트가 본문 앞에 있다(본문 끝이어야 한다)');
    const css = doc.slice(doc.indexOf('<style>\n') + 8, doc.indexOf('</style>'));
    const cssFiles = ['web/core.css', ...MAIN_PARTS.map((f) => 'web/' + f + '.css'), 'web/admin.css'];
    assert.ok(css === cssFiles.map(read).join(''), '합친 문서의 스타일이 core, base, cal, attend, peer, main, admin 스타일을 이은 글이 아니다');
    const js = doc.slice(doc.indexOf('<script>\n') + 9, doc.lastIndexOf('</script>'));
    const jsFiles = ['web/core.js', ...MAIN_PARTS.map((f) => 'web/' + f + '.js'), 'web/admin.js'];
    const files = jsFiles.map(read);
    const wrappers = 'if(!ADMINWIN){\n}\nif(ADMINWIN){\n}\n';
    assert.strictEqual(js.length, files.reduce((s, t) => s + t.length, 0) + wrappers.length, '합친 스크립트가 파일 글과 부팅 감싸개 말고 다른 글을 담는다');
    let rest = js;
    for (const piece of jsFiles.flatMap((f) => read(f).split(/^(?=\/\* ---------- 시작)|(?<=\ndayInstall\(\);\n)/m))) {
      const at = rest.indexOf(piece);
      assert.ok(at >= 0, '합친 스크립트에 파일 글 한 조각이 그대로 들어 있지 않다: ' + piece.slice(0, 60));
      rest = rest.slice(0, at) + rest.slice(at + piece.length);
    }
    assert.strictEqual(rest, wrappers, '합친 스크립트에 파일 글과 부팅 감싸개 말고 남는 글이 있다');
    for (const id of [...ADMIN_IDS, ...SHARED_IDS]) assert.strictEqual(topIds(doc).filter((x) => x === id).length, 1, `합친 문서에 #${id} 가 한 번 있지 않다`);
    assert.ok(!/<!-- 관리 창 요소 묶음 \d+/.test(doc), '합친 문서에 관리 요소 묶음 표시가 남았다(묶음을 제자리에 넣지 않았다)');
    //  관리 요소는 메인 html 의 묶음 자리(가르기 전 자리)에 들어간다: adminHub 는 categoryModal 앞, 휴지통은 사용설명서 앞
    const ids = topIds(doc);
    assert.strictEqual(ids.indexOf('adminHub') + 1, ids.indexOf('categoryModal'), '관리 허브가 제자리(내 과제 창 앞)에 들어가지 않았다');
    assert.strictEqual(ids.indexOf('trashModal') + 1, ids.indexOf('guideModal'), '휴지통이 제자리(사용설명서 앞)에 들어가지 않았다');
  },
};

const mainDoc = loadPageSource('main');
const adminDoc = loadPageSource('admin');
const merged = loadAppSource();

test('web-split(1): 메인은 core 와 main, 관리 창 문서는 core 와 admin 만 읽고, 파일이 모두 있다. web/app.* 는 없다', () => checks.references(src.html, src.admin));
//  창별 문서가 읽는 파일은 창별 파일 표(tests/web-split-files.mjs 의 WINDOW_FILES, WINDOW_CSS)와 같은 순서다: 스타일, winmark.js, 스크립트
const WIN_DOC = { main: 'main', admin: 'admin', peer: 'peer', frame: 'peerframe', attend: 'attend' };
function windowDocFiles(read = (rel) => readText(R(rel))) {
  const bad = [];
  for (const [w, page] of Object.entries(WIN_DOC)) {
    if (!PAGES[page] || !existsSync(R(PAGES[page].html))) continue;   // 아직 전용 문서가 없는 창(옛 주소로 메인 문서를 쓴다)
    const want = [...WINDOW_CSS[w].map((f) => 'web/' + f + '.css'), WINMARK_FILE, ...WINDOW_FILES[w].map((f) => 'web/' + f + '.js')];
    const got = pageFiles(page, read(PAGES[page].html));
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(w + ' 창 문서(' + PAGES[page].html + '): ' + got.join(', ') + '  기대 ' + want.join(', '));
    for (const f of got) if (!existsSync(R(f))) bad.push(w + ' 창 문서가 가리키는 파일이 없다: ' + f);
  }
  return bad;
}
test('web-split(1): 창별 문서(메인, 관리, 열람 창, 열람 프레임, 근태 창)가 읽는 파일이 창별 파일 표와 같은 순서다', () => {
  assert.ok(existsSync(R(PAGES.peer.html)) && existsSync(R(PAGES.peerframe.html)), '열람 창 문서(web/peer.html)나 열람 프레임 문서(web/peerframe.html)가 없다');
  assert.deepStrictEqual(windowDocFiles(), [], '창 문서가 읽는 파일이 창별 파일 표와 다르다');
});
test('web-split 변이①-b: 열람 프레임 문서가 main.js 를 더 읽거나 순서가 바뀌면 (1)이 잡는다', () => {
  const rd = (f) => (rel) => { const t = readText(R(rel)); return rel === PAGES.peerframe.html ? f(t) : t; };
  assert.match(windowDocFiles(rd((t) => t.replace('<script src="peerframe.js"></script>', '<script src="main.js"></script>\n<script src="peerframe.js"></script>'))).join('\n'), /frame 창 문서/);
  assert.match(windowDocFiles(rd((t) => t.replace('<link rel="stylesheet" href="base.css">\n<link rel="stylesheet" href="cal.css">', '<link rel="stylesheet" href="cal.css">\n<link rel="stylesheet" href="base.css">'))).join('\n'), /frame 창 문서/);
});
test('web-split(1): 창별 문서(loadPageSource)는 그 html 의 참조를 그 파일 글로 바꿔 넣은 것이다', () => {
  assert.strictEqual(mainDoc, inlinePageAssets(src.html, read, ''));
  assert.strictEqual(adminDoc, inlinePageAssets(src.admin, read, 'web/'));
  assert.strictEqual(mainDoc, inlineWebAssets(src.html, read), '메인 문서의 두 합치기 규칙(web/ 머리 규칙, 상대 경로 규칙)이 다른 글을 낸다');
  for (const d of [mainDoc, adminDoc]) assert.ok(!/<link\b|<script\b[^>]*\bsrc=/.test(d), '창별 문서에 바깥 참조가 남았다');
});
test('web-split(2): 위젯이 web/ 을 통째로 싣고 index.html 옆에 풀며, 관리, 열람, 근태 창은 저마다 자기 문서(web/admin.html, web/peer.html, web/attend.html)를 연다', () => checks.widget(src.csproj, src.main, src.aw));
test('web-split(3): 설치 스크립트가 브라우저용 html 옆에 web/ 을 깐다', () => checks.installer(src.iss));
test('web-split(4): NavigateToString 폴백은 메인 문서를 합쳐 쓰고, 그 규칙이 시험 도우미와 같은 글을 낸다', () => checks.fallback(src.main, src.html, mainDoc));
test('web-split(5): 창 구분 판정은 web/winmark.js 한 곳이고 가르기 전 정의와 같다. 스크립트는 결과만 읽는다', () => checks.winMark(src.winmark, src.html, src.admin, JS, src.aw));
test('web-split(6): 관리 요소는 관리 창 문서에만, 같은 글 요소 넷은 두 문서에 같은 글로 있다', () => checks.elements(src.html, src.admin));
test('web-split(7): 한 이름은 web/ 의 스크립트 파일 중 한 곳에만 정의된다', () => checks.defsOnce(JS));
test('web-split(7): 그 파일을 읽는 모든 창이 함께 읽지 않는 파일의 이름은 typeof 가드로만 부른다(죽은 갈래 예외는 정의와 이름을 적은 표)', () => checks.crossRefs(JS));
test('web-split(8): 모든 화면을 합친 시험 문서는 스타일 하나, 스크립트 하나이고 각 파일 글과 관리 요소를 그대로 담는다', () => checks.merged(merged, read));

// ── 변이: 검사가 실제로 잡는다 ─────────────────────────────────────────
test('web-split 변이①: C# 폴백의 스크립트 정규식이 어긋나면 (4)가 잡는다', () => {
  const bad = mutate(src.main, 'WebScriptPattern = @"<script src=""(web/[^""]+)""></script>";', 'WebScriptPattern = @"<script src=""(web/[^""]+)"" defer></script>";');
  assert.throws(() => checks.fallback(bad, src.html, mainDoc), /시험 도우미/);
});
test('web-split 변이②: 폴백이 합치지 않은 html 을 넘기면 (4)가 잡는다', () => {
  const bad = mutate(src.main, 'NavigateToString(InlineWebAssets(html));', 'NavigateToString(html);');
  assert.throws(() => checks.fallback(bad, src.html, mainDoc), /InlineWebAssets/);
});
test('web-split 변이③: winmark.js 판정 하나가 어긋나면(관리 창) (5)가 잡는다', () => {
  const bad = mutate(src.winmark, "w.adminwin = host && !w.peer && q.get('win') === 'admin';", "w.adminwin = host && q.get('win') === 'admin';");
  assert.throws(() => checks.winMark(bad, src.html, src.admin, JS, src.aw), /창 구분 판정이 기준과 다르다\(host=true, \?peer=1&win=admin\)/);
});
test('web-split 변이③-b: 관리 창 문서가 판정을 따로 적거나 주소에서 ?win=admin 이 빠지면 (5)가 잡는다', () => {
  const badHtml = mutate(src.admin, '<script src="winmark.js"></script>', '<script src="winmark.js"></script>\n<script>window.__tcWin = { adminwin: true };</script>');
  assert.throws(() => checks.winMark(src.winmark, src.html, badHtml, JS, src.aw), /판정이 따로/);
  const badAw = mutate(src.aw, 'Url = "https://tcapp.local/web/admin.html?win=admin"', 'Url = "https://tcapp.local/web/admin.html"');
  assert.throws(() => checks.winMark(src.winmark, src.html, src.admin, JS, badAw), /관리 창으로 판정되지 않는다/);
  const badJs = { ...JS, admin: JS.admin + "\nif(new URLSearchParams(location.search).get('win') === 'admin'){}\n" };
  assert.throws(() => checks.winMark(src.winmark, src.html, src.admin, badJs, src.aw), /admin\.js 가 창 구분 주소/);
});
test('web-split 변이④: csproj 가 web\\ 을 빼면 (2)가 잡고, iss 가 web\\ 을 빼면 (3)이 잡는다. 관리 창 주소가 옛 주소면 (2)가 잡는다', () => {
  const badProj = mutate(src.csproj, '<EmbeddedResource Include="..\\web\\**\\*"', '<None Include="..\\web\\**\\*"');
  assert.throws(() => checks.widget(badProj, src.main, src.aw), /web\\/);
  const badIss = mutate(src.iss, 'Source: "{#SourceWebDir}\\*"; DestDir: "{app}\\web";', 'Source: "{#SourceWebDir}\\*"; DestDir: "{app}";');
  assert.throws(() => checks.installer(badIss), /web/);
  const badAw = mutate(src.aw, 'Url = "https://tcapp.local/web/admin.html?win=admin"', 'Url = "https://tcapp.local/index.html?win=admin"');
  assert.throws(() => checks.widget(src.csproj, src.main, badAw), /관리 창은 web\/admin\.html/);
});
test('web-split 변이⑤: 메인 html 이 관리 파일을, 관리 창 문서가 메인 파일을 읽거나, web/app.js 가 남으면 (1)이 잡는다', () => {
  const badMain = mutate(src.html, '<script src="web/main.js"></script>', '<script src="web/main.js"></script>\n<script src="web/admin.js"></script>');
  assert.throws(() => checks.references(badMain, src.admin), /메인 html 이 읽는 파일/);
  const badAdmin = mutate(src.admin, '<link rel="stylesheet" href="admin.css">', '<link rel="stylesheet" href="admin.css">\n<link rel="stylesheet" href="main.css">');
  assert.throws(() => checks.references(src.html, badAdmin), /관리 창 문서가 읽는 파일/);
  assert.throws(() => checks.references(src.html, src.admin, (rel) => rel === 'web/app.js' || existsSync(R(rel))), /web\/app\.js 가 남아/);
  assert.throws(() => checks.references(src.html, src.admin, (rel) => rel !== 'web/core.js' && existsSync(R(rel))), /파일이 없다: web\/core\.js/);
});
test('web-split 변이⑥: 관리 요소가 메인 html 에 남거나, 같은 글 요소가 한쪽만 바뀌면 (6)이 잡는다', () => {
  const at = src.admin.indexOf('<div class="overlay hidden" id="bcModal">');
  const bcModal = topElement(src.admin, 'bcModal');
  assert.ok(at >= 0 && bcModal);
  const badMain = mutate(src.html, '</body>', bcModal + '\n</body>');
  assert.throws(() => checks.elements(badMain, src.admin), /#bcModal 가 남아/);
  const cf = topElement(src.admin, 'confirmModal');
  const badAdmin = mutate(src.admin, cf, cf.replace('<div class="overlay hidden" id="confirmModal">', '<div class="overlay hidden" id="confirmModal" data-x="1">'));
  assert.throws(() => checks.elements(src.html, badAdmin), /#confirmModal 의 글이 두 문서에서 다르다/);
});
test('web-split 변이⑦: 같은 이름을 두 파일에 정의하면 (7)이 잡는다', () => {
  assert.throws(() => checks.defsOnce({ ...JS, admin: JS.admin + '\nfunction renderAll(){}\n' }), /renderAll 가 cal\.js 와 admin\.js 에/);
  assert.throws(() => checks.defsOnce({ ...JS, core: JS.core + '\nconst ADMINWIN = 1;\n' }), /core\.js 안에서 ADMINWIN 를 2번/);
});
test('web-split 변이⑦-b: 다른 화면 이름을 가드 없이 부르면 (7)이 잡고, 가드하면 통과한다', () => {
  //  core 가 cal 의 renderAll 을, main 이 admin 의 ahSelect 를, admin 이 cal 의 renderAll 을 바로 부른다
  assert.throws(() => checks.crossRefs({ ...JS, core: JS.core + '\nfunction zzProbe(){ renderAll(); }\n' }), /cal 의 renderAll 이 core\.js 에 가드 없이/);
  assert.throws(() => checks.crossRefs({ ...JS, main: JS.main + '\nfunction zzProbe(){ ahSelect(\'members\'); }\n' }), /admin 의 ahSelect 이 main\.js 에 가드 없이/);
  assert.throws(() => checks.crossRefs({ ...JS, admin: JS.admin + '\nfunction zzProbe(){ return renderAll; }\n' }), /cal 의 renderAll 이 admin\.js 에 가드 없이/);
  //  첫 걸음이 쓴 가드 꼴은 통과한다(검사가 지나치게 넓지 않다)
  checks.crossRefs({ ...JS, core: JS.core + "\nfunction zzProbe(){ if(typeof renderAll === 'function') renderAll(); }\n" });
  //  죽은 갈래 예외는 그 함수 안에서만 듣는다
  const badVg = mutate(JS.core, 'function vgUnsaved(){', 'function zzNotVg(){ return unsaved; }\nfunction vgUnsaved(){');
  assert.throws(() => checks.crossRefs({ ...JS, core: badVg }), /main 의 unsaved 이 core\.js 에 가드 없이/);
  //  단계 C: 메인 창 몫 파일끼리. cal(열람 프레임도 읽음)이 main 의 pcInit 을, attend(근태 창도 읽음)가 cal 의 renderAll 을,
  //  peer(열람 창도 읽음)가 attend 의 atShowEditor... 대신 main 의 openCatModal 을, base(모든 창)가 peer 의 pkOpen 을 바로 부르면 잡는다
  assert.throws(() => checks.crossRefs({ ...JS, cal: JS.cal + '\nfunction zzProbe(){ pcInit(); }\n' }), /main 의 pcInit 이 cal\.js 에 가드 없이 나온다\(cal:zzProbe\)/);
  assert.throws(() => checks.crossRefs({ ...JS, attend: JS.attend + '\nfunction zzProbe(){ renderAll(); }\n' }), /cal 의 renderAll 이 attend\.js 에 가드 없이/);
  assert.throws(() => checks.crossRefs({ ...JS, peer: JS.peer + '\nfunction zzProbe(){ openCatModal(); }\n' }), /main 의 openCatModal 이 peer\.js 에 가드 없이/);
  assert.throws(() => checks.crossRefs({ ...JS, base: JS.base + '\nfunction zzProbe(){ pkOpen(); }\n' }), /peer 의 pkOpen 이 base\.js 에 가드 없이/);
  //  main 은 메인 창 파일 모두를 바로 부를 수 있다
  checks.crossRefs({ ...JS, main: JS.main + '\nfunction zzProbe(){ renderAll(); pkOpen(); atShowEditor(); }\n' });
  //  죽은 갈래 예외는 적은 정의 안에서만 듣는다(navPrev 의 pcMove 예외가 다른 함수에서는 듣지 않는다)
  assert.throws(() => checks.crossRefs({ ...JS, cal: JS.cal + '\nfunction zzProbe(){ pcMove(1); }\n' }), /main 의 pcMove 이 cal\.js 에 가드 없이 나온다\(cal:zzProbe\)/);
});
test('web-split 변이⑧: 합친 문서에서 파일 글이 빠지거나 바뀌면 (8)이 잡는다', () => {
  const rd = (rel) => rel === 'web/admin.css' ? '' : read(rel);
  assert.throws(() => checks.merged(buildAppSource(rd), read), /admin 스타일을 이은 글이 아니다/);
  const rdc = (rel) => rel === 'web/cal.js' ? read(rel).replace('function bindCal(', 'function bindCaX(') : read(rel);
  assert.throws(() => checks.merged(buildAppSource(rdc), read), /그대로 들어 있지 않다/);
  const rd2 = (rel) => rel === 'web/admin.js' ? read(rel).replace('function ahSelect(', 'function ahSelecX(') : read(rel);
  assert.throws(() => checks.merged(buildAppSource(rd2), read), /그대로 들어 있지 않다/);
  const rd3 = (rel) => rel === APP_HTML_FILE ? read(rel).replace('<!-- 관리 창 요소 묶음 3 자리', '<!-- 다른 주석') : read(rel);
  assert.throws(() => buildAppSource(rd3), /묶음 3 의 자리가 메인 html 에 없다/);
  const rd4 = (rel) => rel === PAGES.admin.html ? read(rel).replace('<!-- 관리 창 요소 묶음 2 -->', '<!-- 관리 창 요소 묶음 3 -->') : read(rel);
  assert.throws(() => buildAppSource(rd4), /묶음 3 표시가 둘이다/);
});

// ── (9) jsdom 부팅: 창별 실제 문서만으로 ──────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('web-split(9): jsdom 미설치, 창별 문서 부팅을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  const ME = { loginId: 'zz_tester', name: '시험가', title: '선임', orgUnit: '시험팀' };
  const ITEMS = ['members', 'title', 'unit', 'gone', 'projects', 'cust', 'section', 'status', 'trash', 'rooms', 'broadcast'];
  function boot(doc, url, host = true) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && (e.message || e)).split('\n')[0]));
    const dom = new JSDOM(doc, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage: (s) => posted.push(String(s)), addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.__realClose = win.close; win.__closeCalls = 0;
        win.close = function () { win.__closeCalls++; };
      },
    });
    const w = dom.window;
    return { w, errors, ev: (c) => w.eval(c), close: () => { try { w.__realClose.call(w); } catch (_) {} },
      cmds: () => posted.map((s) => { try { return JSON.parse(s).cmd; } catch (_) { return '?'; } }) };
  }
  // 관리 창 문서 시나리오. 실패한 단계를 모아 돌려준다(변이 시험이 같은 함수를 쓴다).
  async function adminScenario(doc, url = PAGES.admin.url) {
    const X = boot(doc, url);
    const fails = [];
    try {
      if (X.errors.length) fails.push('부팅 오류: ' + X.errors.join(' / '));
      const cmds = X.cmds();
      if (cmds.join(',') !== 'adminWinReady,loadProjects,loadCodes,loadCustomers') fails.push('첫 명령이 다르다: ' + cmds.join(','));
      const step = async (label, code) => {
        const before = X.errors.length;
        try { X.ev(code); } catch (e) { fails.push(label + ': ' + (e && e.message || e)); }
        await settle(60);
        if (X.errors.length > before) fails.push(label + ' 오류: ' + X.errors.slice(before).join(' / '));
      };
      await step('hostRequest 대역', `window.__rep = { userInfoGet: { ok:true, info:{ name:'시험가', edit_role:'admin', is_active:1 } },
        membersGet: { ok:true, data:{ found:true, admin:true, includeInactive:false, units:[], titles:[], members:[{ userId:11, loginId:'zzA', name:'zzA_가', title:'선임', orgUnit:'시험팀', isActive:true }] } } };
        hostRequest = function(cmd){ var r = __rep[cmd]; return Promise.resolve(r ? JSON.parse(JSON.stringify(r)) : { ok:false, msg:'시험: 회신 없음' }); }`);
      await step('목록 알림', `__applyProjects('[]'); __applyCodes('[]','[]','[]'); __applyCustomers('[]');`);
      await step('__adminWinOpen', `__adminWinOpen(${JSON.stringify({ item: 'members', me: ME })})`);
      if (X.ev("isOverlayOpen(document.getElementById('adminHub'))") !== true) fails.push('허브가 열리지 않았다');
      for (const it of ITEMS) {
        await step('메뉴 ' + it, `ahSelect(${JSON.stringify(it)}); if(!document.querySelector('#ahSlot > .overlay.docked')) throw new Error('도킹된 창 없음')`);
      }
      const c0 = X.ev('window.__closeCalls');
      await step('Esc', `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      if (X.ev("isOverlayOpen(document.getElementById('adminHub'))") !== true) fails.push('Esc 에 허브가 닫혔다');
      if (X.ev('window.__closeCalls') !== c0) fails.push('Esc 에 창을 닫았다');
      await step('버전 관문', `__versionGate({ state: 'app_old' }); if(document.getElementById('vgGate').classList.contains('hidden')) throw new Error('관문 카드가 안 떴다'); __versionGate({ state: 'ok' })`);
      //  닫기 확인: 저장 안 한 입력이 없으면 close, 직원 편집 폼을 고치면 ask(확인 창), [닫기]를 누르면 창을 닫는다
      if (X.ev('__winCloseRequest()') !== 'close') fails.push('저장 안 한 입력이 없는데 닫기를 막았다');
      await step('편집 폼 고치기', "openModal('#userEditModal'); document.getElementById('userEditModal').__openSnap = formSnapshot(document.getElementById('userEditModal')); document.getElementById('userEdName').value = 'zz새이름'");
      if (X.ev('__winCloseRequest()') !== 'ask') fails.push('저장 안 한 입력이 있는데 묻지 않았다');
      await settle(60);
      if (X.ev("isOverlayOpen(document.getElementById('confirmModal'))") !== true) fails.push('닫기 확인 창이 뜨지 않았다');
      await step('[닫기]', "document.getElementById('cfOk').click()");
      await settle(250);
      if (X.ev('window.__closeCalls') !== c0 + 1) fails.push('[닫기]를 눌렀는데 창을 닫지 않았다');
      if (X.errors.length) fails.push('오류: ' + X.errors.join(' / '));
    } finally { X.close(); }
    return fails;
  }
  test('web-split(9): 관리 창 문서만으로 부팅한다(오류 0, 준비 알림과 목록 읽기, 11개 메뉴 도킹, Esc, 관문, 닫기 확인)', async () => {
    assert.deepStrictEqual(await adminScenario(adminDoc), []);
  });
  test('web-split(9): 관리 창 문서에는 메인 화면 함수가 없다(core 와 admin 만 실렸다)', () => {
    const X = boot(adminDoc, PAGES.admin.url);
    try {
      assert.strictEqual(X.ev('ADMINWIN'), true, '관리 창 주소에서 ADMINWIN 이 서지 않는다');
      assert.strictEqual(X.w.document.documentElement.dataset.adminwin, '1');
      for (const n of ['renderAll', 'bindMain', 'pcInit', 'atInit', 'peerWinBoot', 'attendWinBoot']) assert.strictEqual(X.ev(`typeof ${n}`), 'undefined', `관리 창에 메인 함수 ${n} 가 있다`);
      for (const n of ['bind', 'adminWinBoot', 'ahSelect', 'hpost']) assert.strictEqual(X.ev(`typeof ${n}`), 'function', `관리 창에 ${n} 가 없다`);
    } finally { X.close(); }
  });
  //  메인 문서: 위젯, 브라우저, 근태 창, 열람 창, 열람 프레임. 첫 명령은 가르기 전과 같다(docs/WEB-SPLIT.md 3.B.7 dry-run).
  const MAIN_CASES = [
    ['위젯', '', true, ['reminderSync', 'userSessionGet', 'ready', 'loadProjects', 'loadCodes']],
    ['브라우저', '', false, []],
    ['근태 창', '?win=attend', true, ['attendWinReady']],
    ['열람 창', '?peerwin=1', true, ['peerWinReady']],
    ['열람 프레임', '?peer=1', true, []],
  ];
  async function mainBoot(doc, search, host) {
    const X = boot(doc, PAGES.main.url + search, host);
    try {
      await settle(120);
      return { errors: [...X.errors], cmds: X.cmds().slice(0, 5), admin: X.ev('typeof adminWinBoot') };
    } finally { X.close(); }
  }
  for (const [name, search, host, first] of MAIN_CASES) {
    test(`web-split(9): 메인 문서만으로 부팅한다(${name}): 오류 0, 첫 명령 같음, 관리 함수 없음`, async () => {
      const r = await mainBoot(mainDoc, search, host);
      assert.deepStrictEqual(r.errors, [], '부팅 오류');
      assert.deepStrictEqual(r.cmds, first, '첫 명령이 가르기 전과 다르다');
      assert.strictEqual(r.admin, 'undefined', '메인 문서에 관리 창 함수가 실렸다');
    });
  }
  test('web-split(9): 합친 시험 문서도 두 부팅을 그대로 한다(?win=admin 은 관리 창과 같은 첫 명령, 메인 주소는 메인과 같은 첫 명령)', async () => {
    assert.deepStrictEqual(await adminScenario(merged, 'https://tcapp.local/index.html?win=admin'), []);
    const r = await mainBoot(merged, '', true);
    assert.deepStrictEqual([r.errors, r.cmds], [[], MAIN_CASES[0][3]]);
  });
  test('web-split 변이⑨: 관리 창 문서에 core 가 빠지거나 admin.js 가 메인 이름을 바로 부르면 부팅 시험이 잡는다', async () => {
    const noBoot = adminDoc.replace('\nadminWinBoot();\n', '\n');
    assert.ok(noBoot !== adminDoc);
    assert.match((await adminScenario(noBoot)).join('\n'), /첫 명령이 다르다/);
    const badCall = adminDoc.replace('\nadminWinBoot();\n', '\nadminWinBoot();\nrenderAll();\n');
    assert.match((await adminScenario(badCall)).join('\n'), /renderAll is not defined/);
    const r = await mainBoot(mainDoc.replace('\ndayInstall();\n', '\ndayInstall();\nahSelect(\'members\');\n'), '', true);
    assert.match(r.errors.join('\n'), /ahSelect is not defined/);
  });
}
