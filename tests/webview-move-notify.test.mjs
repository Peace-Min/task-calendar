// 창 옮긴 뒤 WebView2 에 부모 창 위치를 알린다(docs/WEBVIEW-MOVE-NOTIFY.md, 2026-11-20).
//
// 원인: WPF WebView2 는 창 전체가 화면에서 움직일 때 NotifyParentWindowPositionChanged 를 부르지 않는다.
//       그래서 옮긴 뒤 처음 여는 콤보박스 목록이 낡은 창 자리 기준으로 떨어져 떴다.
//
// 이 파일이 지키는 것:
//   (S) 메인 창과 AppWindow 가 생성자에서 LocationChanged 로 도우미(WebViewMoveNotify.Notify)를 부른다.
//   (S) 도우미는 리플렉션 정보를 정적 필드에 한 번만 찾아 캐시하고(실패도 기억), 실패 로그는 한 번만 남기며,
//       본문 전체를 try 로 감싸 밖으로 던지지 않는다. NotifyParentWindowPositionChanged 를 부른다.
//       컨트롤러가 없으면(웹 초기화 전, 닫힌 뒤) 로그 없이 넘어간다. 실험용 환경변수 스위치는 없다.
//   (M) 변이: 위 계약을 하나씩 뺀 소스에 같은 검사를 돌려 실패하는지 본다.
//   (G) SDK 지킴이: csproj 의 WebView2 판 DLL 을 PowerShell 리플렉션으로 열어 비공개 경로가 그대로인지 본다.
//       SDK 를 올려 이름이 바뀌면 앱은 조용히 증상만 돌아오므로 이 시험이 먼저 깨져야 한다.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, skip, assert, extractCsMember, stripCsComments, readText } from './harness.mjs';

const rd = (rel) => readText(new URL(rel, import.meta.url)).replace(/\r/g, '');
const MAIN = rd('../widget/MainWindow.xaml.cs');
const APPW = rd('../widget/AppWindow.cs');
const HELP = rd('../widget/WebViewMoveNotify.cs');
const CSPROJ = rd('../widget/TaskCalendarWidget.csproj');

const NOTIFY_SIG = 'internal static void Notify(WebView2 web, Action<string> log)';

function checkWiring(main, appw) {
  const mc = extractCsMember(main, 'public MainWindow()');
  assert.match(mc, /LocationChanged \+= \(_, _\) => WebViewMoveNotify\.Notify\(web, Log\);/, '메인 창 생성자가 LocationChanged 에서 위치 알림 도우미를 부르지 않는다');
  const ac = extractCsMember(appw, 'public AppWindow(');
  assert.match(ac, /LocationChanged \+= \(_, _\) => WebViewMoveNotify\.Notify\(_web, _host\.WinLog\);/, 'AppWindow 생성자가 LocationChanged 에서 위치 알림 도우미를 부르지 않는다');
  assert.match(stripCsComments(main), /internal void WinLog\(string msg\) => Log\(msg\);/, 'AppWindow 가 넘기는 MainWindow.WinLog 가 없거나 Log 로 이어지지 않는다');
}

function checkCache(help) {
  const code = stripCsComments(help);
  assert.match(code, /private static bool _looked;/, '찾기를 했는지 기억하는 정적 필드(_looked)가 없다');
  assert.match(code, /private static FieldInfo\? _baseField;/, '필드 정보를 정적 필드에 캐시하지 않는다');
  assert.match(code, /private static PropertyInfo\? _ctlProp;/, '속성 정보를 정적 필드에 캐시하지 않는다');
  const n = extractCsMember(help, NOTIFY_SIG);
  //  찾기(GetField, GetProperty)는 if (!_looked) 블록 안에서만, 그 블록은 먼저 _looked = true 로 닫는다(실패도 기억).
  const m = n.match(/if \(!_looked\)\s*\{\s*_looked = true;([\s\S]*?)\n {16}\}/);
  assert.ok(m, '리플렉션 찾기가 처음 한 번(if (!_looked) 안에서 _looked = true 먼저)으로 묶여 있지 않다');
  assert.match(m[1], /GetField\("m_webview2Base"/, '처음 한 번 블록에서 m_webview2Base 필드를 찾지 않는다');
  assert.match(m[1], /GetProperty\("CoreWebView2Controller"/, '처음 한 번 블록에서 CoreWebView2Controller 속성을 찾지 않는다');
  const outside = n.replace(m[0], '');
  assert.doesNotMatch(outside, /\.Get(Field|Property)\(/, '이동마다 리플렉션 찾기를 다시 한다(캐시가 아니다)');
  assert.match(outside, /if \(_baseField == null \|\| _ctlProp == null\) return;/, '찾기 실패 뒤에도 매번 진행한다(실패를 기억하지 않는다)');
}

function checkLogOnce(help) {
  const code = stripCsComments(help);
  assert.match(code, /private static bool _logged;/, '로그를 남겼는지 기억하는 정적 필드(_logged)가 없다');
  const lo = extractCsMember(help, 'private static void LogOnce(');
  assert.match(lo, /^[^{]*\{\s*if \(_logged\) return;\s*_logged = true;\s*try \{ log\(msg\); \} catch \{ \}/, 'LogOnce 가 프로세스 전체에서 한 번만 로그를 남기지 않는다');
  const n = extractCsMember(help, NOTIFY_SIG);
  assert.doesNotMatch(n, /(?<!\w)log\(/, 'Notify 가 LogOnce 를 거치지 않고 로그를 바로 남긴다(이동마다 로그가 쌓인다)');
  assert.match(n, /LogOnce\(log, "WebView2 위치 알림 끔:/, '찾기 실패를 LogOnce 로 알리지 않는다');
  assert.match(n, /LogOnce\(log, "WebView2 위치 알림 실패: " \+ ex\.Message\)/, '호출 예외를 LogOnce 로 알리지 않는다');
}

function checkTry(help) {
  const n = extractCsMember(help, NOTIFY_SIG);
  assert.match(n, /^[^{]*\{\s*try\s*\{[\s\S]*\}\s*catch \(Exception ex\)\s*\{\s*LogOnce\([^;]*\);\s*\}\s*\}$/, 'Notify 본문 전체가 try 로 감싸져 있지 않다(LocationChanged 에서 예외가 샌다)');
  assert.doesNotMatch(stripCsComments(help), /\bthrow\b/, '도우미가 예외를 던진다');
}

function checkCall(help) {
  const n = extractCsMember(help, NOTIFY_SIG);
  assert.match(n, /ctl\.NotifyParentWindowPositionChanged\(\);/, 'NotifyParentWindowPositionChanged 를 부르지 않는다');
  assert.match(n, /_ctlProp\.PropertyType != typeof\(CoreWebView2Controller\)/, '찾은 속성의 형이 CoreWebView2Controller 인지 확인하지 않는다');
}

function checkNullQuiet(help) {
  const n = extractCsMember(help, NOTIFY_SIG);
  assert.match(n, /var wb = _baseField\.GetValue\(web\);\s*if \(wb == null\) return;/, '내부 WebView2Base 가 없을 때 조용히 넘어가지 않는다');
  assert.match(n, /if \(_ctlProp\.GetValue\(wb\) is not CoreWebView2Controller ctl\) return;\s*ctl\.NotifyParentWindowPositionChanged\(\);/, '컨트롤러가 없을 때(초기화 전, 닫힌 뒤) 로그 없이 넘어가지 않는다');
}

function checkNoSwitch(main, help) {
  for (const [name, src] of [['MainWindow', main], ['WebViewMoveNotify', help]]) {
    const code = stripCsComments(src);
    assert.ok(!code.includes('TC_EXP_NOTIFY'), `${name} 에 실험용 스위치 TC_EXP_NOTIFY 가 남아 있다`);
  }
  assert.doesNotMatch(stripCsComments(help), /GetEnvironmentVariable/, '도우미가 환경변수로 켜고 끈다(실험 스위치는 넣지 않는다)');
}

test('위치 알림(S1): 메인 창과 AppWindow 가 생성자에서 LocationChanged 로 도우미를 부른다', () => checkWiring(MAIN, APPW));
test('위치 알림(S2): 리플렉션 정보는 정적 필드에 처음 한 번만 찾아 캐시한다(실패도 기억)', () => checkCache(HELP));
test('위치 알림(S3): 실패 로그는 프로세스 전체에서 한 번만 남긴다', () => checkLogOnce(HELP));
test('위치 알림(S4): Notify 본문 전체가 try 로 감싸져 밖으로 던지지 않는다', () => checkTry(HELP));
test('위치 알림(S5): NotifyParentWindowPositionChanged 를 부르고 속성 형을 확인한다', () => checkCall(HELP));
test('위치 알림(S6): 컨트롤러가 없으면 로그 없이 넘어간다', () => checkNullQuiet(HELP));
test('위치 알림(S7): 실험용 환경변수 스위치가 없다', () => checkNoSwitch(MAIN, HELP));

// ── 변이 ─────────────────────────────────────────────────────────────
function mutate(text, find, repl) {
  const n = text.split(find).length - 1;
  assert.equal(n, 1, `변이 앵커가 ${n}번 나온다: ${find.slice(0, 50)}`);
  return text.replace(find, repl);
}

const MAIN_WIRE = 'LocationChanged += (_, _) => WebViewMoveNotify.Notify(web, Log);';
const APPW_WIRE = 'LocationChanged += (_, _) => WebViewMoveNotify.Notify(_web, _host.WinLog);';
const MUTANTS = [
  ['메인 창 연결 빼기', () => checkWiring(mutate(MAIN, MAIN_WIRE, ''), APPW), /메인 창/],
  ['AppWindow 연결 빼기', () => checkWiring(MAIN, mutate(APPW, APPW_WIRE, '')), /AppWindow 생성자/],
  ['캐시 빼기(_looked = true 지우기)', () => checkCache(mutate(HELP, '                    _looked = true;\n', '')), /처음 한 번/],
  ['캐시 빼기(이동마다 찾기)', () => checkCache(mutate(HELP, '                if (_baseField == null || _ctlProp == null) return;\n',
    '                _baseField = typeof(WebView2).GetField("m_webview2Base", BindingFlags.NonPublic | BindingFlags.Instance);\n')), /다시 한다|실패를 기억/],
  ['한 번만 로그 빼기(_logged 검사 지우기)', () => checkLogOnce(mutate(HELP, '            if (_logged) return;\n', '')), /한 번만/],
  ['한 번만 로그 빼기(catch 에서 바로 로그)', () => checkLogOnce(mutate(HELP, 'LogOnce(log, "WebView2 위치 알림 실패: " + ex.Message);', 'log("WebView2 위치 알림 실패: " + ex.Message);')), /LogOnce/],
  ['try 감싸기 빼기', () => checkTry(mutate(mutate(HELP, '            try\n            {\n                if (!_looked)', '            {\n                if (!_looked)'),
    '            catch (Exception ex)\n            {\n                LogOnce(log, "WebView2 위치 알림 실패: " + ex.Message);\n            }\n', '')), /try/],
  ['알림 호출 빼기', () => checkCall(mutate(HELP, '                ctl.NotifyParentWindowPositionChanged();\n', '')), /NotifyParentWindowPositionChanged/],
  ['컨트롤러 없음을 로그로 남기기', () => checkNullQuiet(mutate(HELP, 'is not CoreWebView2Controller ctl) return;',
    'is not CoreWebView2Controller ctl) { LogOnce(log, "컨트롤러 없음"); return; }')), /로그 없이/],
  ['환경변수 스위치 넣기', () => checkNoSwitch(MAIN, mutate(HELP, '            try\n            {\n                if (!_looked)',
    '            if (Environment.GetEnvironmentVariable("TC_EXP_NOTIFY") == "0") return;\n            try\n            {\n                if (!_looked)')), /TC_EXP_NOTIFY|환경변수/],
];
for (const [name, run, re] of MUTANTS) {
  test(`위치 알림 변이(${name})를 잡는다`, () => assert.throws(run, re));
}

// ── SDK 지킴이 ───────────────────────────────────────────────────────
//  Windows PowerShell 5.1(.NET Framework)에서 여는 것이라 lib\net462 판을 쓴다. 같은 패키지 판의 같은 소스라
//  비공개 필드와 속성 이름은 앱이 쓰는 .NET 판과 같다(1.0.3179.45 에서 앱 실행으로 확인한 이름과 일치).
const verMatch = CSPROJ.match(/<PackageReference Include="Microsoft\.Web\.WebView2" Version="([^"]+)"/);
function findSdkDir(ver) {
  const roots = [];
  if (process.env.NUGET_PACKAGES) roots.push(process.env.NUGET_PACKAGES);
  if (process.env.USERPROFILE) roots.push(join(process.env.USERPROFILE, '.nuget', 'packages'));
  for (const r of roots) {
    const d = join(r, 'microsoft.web.webview2', ver, 'lib', 'net462');
    if (existsSync(join(d, 'Microsoft.Web.WebView2.Wpf.dll')) && existsSync(join(d, 'Microsoft.Web.WebView2.Core.dll'))) return d;
  }
  return null;
}
const PROBE = (dir) => `$ErrorActionPreference = 'Stop'
$d = '${dir.replace(/'/g, "''")}'
$core = [Reflection.Assembly]::LoadFrom((Join-Path $d 'Microsoft.Web.WebView2.Core.dll'))
$wpf = [Reflection.Assembly]::LoadFrom((Join-Path $d 'Microsoft.Web.WebView2.Wpf.dll'))
$bf = [Reflection.BindingFlags]'Public,NonPublic,Instance'
$t = $wpf.GetType('Microsoft.Web.WebView2.Wpf.WebView2', $true)
$f = $t.GetField('m_webview2Base', $bf)
'FIELD=' + $(if ($f) { $f.FieldType.FullName } else { '' })
$p = if ($f) { $f.FieldType.GetProperty('CoreWebView2Controller', $bf) } else { $null }
'PROP=' + $(if ($p) { $p.PropertyType.FullName } else { '' })
$c = $core.GetType('Microsoft.Web.WebView2.Core.CoreWebView2Controller', $true)
$m = $c.GetMethod('NotifyParentWindowPositionChanged', [Type[]]@())
'METHOD=' + $(if ($m -and $m.IsPublic) { 'yes' } else { '' })`;

const GUARD = '위치 알림 지킴이: WebView2 SDK 에 m_webview2Base(WebView2Base), CoreWebView2Controller 속성, NotifyParentWindowPositionChanged() 가 그대로 있다';
const sdkDir = verMatch && process.platform === 'win32' ? findSdkDir(verMatch[1]) : null;
if (!verMatch) {
  test(GUARD, () => assert.fail('csproj 에서 Microsoft.Web.WebView2 판을 읽지 못했다'));
} else if (!sdkDir) {
  skip(GUARD, 'WebView2 SDK DLL 없음', `NuGet 캐시에 microsoft.web.webview2\\${verMatch[1]}\\lib\\net462 가 없다(dotnet restore 뒤 다시)`);
} else {
  test(GUARD, () => {
    const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', PROBE(sdkDir)], { encoding: 'utf8' });
    const get = (k) => (out.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1]?.trim() ?? '';
    assert.equal(get('FIELD'), 'Microsoft.Web.WebView2.Wpf.WebView2Base', `WebView2.m_webview2Base 가 없거나 형이 바뀌었다(SDK ${verMatch[1]}). 도우미가 조용히 꺼진다`);
    assert.equal(get('PROP'), 'Microsoft.Web.WebView2.Core.CoreWebView2Controller', `WebView2Base.CoreWebView2Controller 가 없거나 형이 바뀌었다(SDK ${verMatch[1]})`);
    assert.equal(get('METHOD'), 'yes', `CoreWebView2Controller.NotifyParentWindowPositionChanged() 가 없다(SDK ${verMatch[1]})`);
  });
}
