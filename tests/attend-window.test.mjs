// 따로 뜨는 창의 열기와 닫기(docs/WINDOW-INPAGE.md). 정적 검사(S)와 변이(M).
//
// 지키는 것:
//   ① 닫기 = 없애기. 근태 창, 관리 창, 열람 창이 모두 같다(2026-12-17, 근태 창만 숨겨 두고 다시 쓰던 것을 없앴다).
//   ② 열기: 창이 없으면 만들고, 떠 있으면 대상만 넣고 앞으로. 만들기, 보이기, 대상 넣기가 던지면 로그를 남기고 그 창을 버린다.
//   ③ 처음 열 때 WPF 로딩 겹침(불러오는 중 + 흐르는 막대)이 준비 전 보이고, 대상이 들어간 뒤 걷힌다.
//   ④ 로그아웃, 계정 바뀜, 앱 종료는 세 창을 모두 닫는다. Closed 에서 참조를 비운다.
//   ⑤ 열기 시각 로그: 열기 요청, 화면 준비(ms, 첫 열기와 다시 열기).
import { test, assert, loadAppSource, extractCsMember, readText } from './harness.mjs';

const W = (f) => readText(new URL('../widget/' + f, import.meta.url)).replace(/\r/g, '');
const src = { aw: W('AppWindow.cs'), main: W('MainWindow.xaml.cs'), app: loadAppSource() };
const with_ = (k, v) => ({ ...src, [k]: v });

function mutate(base, from, to) {
  const n = base.split(from).length - 1;
  assert.equal(n, 1, `변이 앵커가 ${n}번 나온다: ${from.slice(0, 80)}`);
  return base.replace(from, to);
}
const member = (code, sig) => extractCsMember(code, sig);
function kindBody(aw, name) {
  const m = new RegExp(`public static readonly WinKind ${name} = new\\(\\)\\s*\\{([\\s\\S]*?)\\};`).exec(aw);
  assert.ok(m, `WinKind.${name} 정의를 찾지 못했다`);
  return m[1];
}

const checks = {
  //  ① 닫기
  closes(s) {
    assert.ok(!/\bHide\(\);/.test(s.aw), '따로 뜨는 창을 닫지 않고 숨긴다');
    assert.match(member(s.aw, 'public void CloseNow()'), /_closeOk = true;\s*try \{ Close\(\); \} catch \{ \}/, 'CloseNow 가 진짜 닫기가 아니다');
    assert.match(member(s.aw, 'private async Task AskCloseAsync()'), /CloseNow\(\);/, '✕ 의 닫기 확인 뒤가 닫기로 가지 않는다');
    assert.match(member(s.aw, 'private async Task InitAsync()'), /WindowCloseRequested \+= \(_, _\) => Dispatcher\.BeginInvoke\(new Action\(CloseNow\)\);/, '웹의 window.close 가 닫기로 가지 않는다');
    assert.ok(!/__attendWinHidden|at-idle/.test(s.app + s.aw), '숨겨 두던 때의 웹 정리가 남았다');
    //  쓰던 글은 닫기를 허락하기 전에 임시 저장에 쓴다(창이 없어지므로 뒤로 미루면 잃는다)
    const i = s.app.indexOf('function atWinCloseCheck(){');
    assert.match(s.app.slice(i, s.app.indexOf('\n}', i)), /atDraftFlushNow\(\); awDraftFlushNow\(\);\s*return 'close';/, '닫기 전에 쓰던 글을 임시 저장에 쓰지 않는다');
  },
  //  ② 다시 열기와 실패
  reopen(s) {
    const sw = member(s.main, 'private AppWindow? ShowWin(WinKind k, string json)');
    assert.match(sw, /if \(w == null\)\s*\{[\s\S]*new AppWindow\([\s\S]*\}\s*w\.ShowTarget\(json\);\s*w\.BringToFront\(\);/, '떠 있는 창에 대상을 넣고 앞으로 가져오는 길이 아니다');
    assert.match(sw, /try\s*\{[\s\S]*w\.ShowTarget\(json\);[\s\S]*w\.BringToFront\(\);[\s\S]*\}\s*catch \(Exception ex\)\s*\{[\s\S]*열기 실패, 창을 버림[\s\S]*_wins\.Remove\(k\);[\s\S]*w\.CloseNow\(\);/, '만들기, 보이기, 대상 넣기 실패 때 창을 버리지 않는다');
  },
  //  닫힌 창 참조
  closedRef(s) {
    assert.match(member(s.aw, 'public AppWindow(MainWindow host, WinKind kind, CoreWebView2Environment env, string appDir, Rect bounds, bool maximized, bool dark)'),
      /Closed \+= \(_, _\) => \{ _closed = true; try \{ _web\.Dispose\(\); \} catch \{ \} \};/, 'Closed 에서 닫힘 표시를 하지 않는다');
    assert.match(member(s.main, 'private AppWindow? WinOf(WinKind k)'), /if \(w\.IsClosed\) \{ _wins\.Remove\(k\); return null; \}/, '닫힌 창 참조를 WinOf 가 비우지 않는다');
    assert.match(member(s.main, 'private AppWindow? ShowWin(WinKind k, string json)'), /made\.Closed \+= \(_, _\) => \{ if \(ReferenceEquals\(WinOf\(k\), made\)\) _wins\.Remove\(k\); ForgetWinReqs\(k\); \};/, '창 Closed 에서 캐시 참조를 비우지 않는다');
    assert.match(member(s.aw, 'public CoreWebView2? Core'), /get \{ try \{ return _web\.CoreWebView2; \} catch \{ return null; \} \}/, 'Core 가 해제된 창에서 던진다');
    //  꺼내 쓰는 자리는 Core 와 닫힘을 안전하게 본다
    assert.match(member(s.main, 'private void AttendSourceToWin(JsonDocument doc)'), /var core = WinOf\(WinKind\.Attend\)\?\.Core;\s*if \(core == null\) return;/, '가져오기 중계가 없는 근태 창을 건너뛰지 않는다');
    assert.match(member(s.main, 'private void ReportPush(string js)'), /try \{ _ = WinOf\(WinKind\.Attend\)\?\.Core\?\.ExecuteScriptAsync\(js\); \} catch \{ \}/, '보고 알림이 없는 근태 창을 건너뛰지 않는다');
    assert.match(member(s.aw, 'private void Js(string js)'), /try \{ _ = _web\.CoreWebView2\?\.ExecuteScriptAsync\(js\); \} catch \{ \}/, '웹 호출이 던진다');
  },
  //  ③ 로딩 겹침
  cover(s) {
    const aw = s.aw;
    assert.match(aw, /\n {12}BuildCover\(bg, dark\);/, '세 창이 로딩 겹침을 같이 쓰지 않는다');
    assert.doesNotMatch(aw, /Content = _web;/, '로딩 겹침 없이 웹을 바로 넣는 종류가 있다');
    assert.match(aw, /CoverDelayMs = \d+;/, '로딩 글을 늦게 보이는 시간이 없다');
    assert.match(aw, /NavigationCompleted \+= async \(_, _\) => \{ await Task\.Delay\(CoverGiveUpMs\); if \(!_closed && !_ready\) RevealWeb\(\); \};/, '준비 알림이 없을 때 로딩을 걷지 않는다(로딩에 갇힌다)');
    const b = member(aw, 'private void BuildCover(Color bg, bool dark)');
    assert.match(b, /Text = "불러오는 중…"/, '불러오는 중 글이 없다');
    assert.match(b, /IsIndeterminate = true, Width = 150, Height = 3/, '흐르는 막대(메인 창 loadingBar 와 같은 크기)가 아니다');
    assert.match(b, /Color\.FromRgb\(0x37, 0x8A, 0xDD\)/, '막대 색이 메인 창과 다르다');
    assert.match(b, /_web\.Margin = new Thickness\(-30000, 0, 30000, 0\);/, '웹을 가리지 않는다(WebView2 가 겹침을 덮는다)');
    assert.match(b, /dark \?/, '다크 테마를 따르지 않는다');
    assert.match(b, /Opacity = 0 \};\s*stack\.BeginAnimation\(OpacityProperty, new DoubleAnimation\(0, 1, TimeSpan\.Zero\) \{ BeginTime = TimeSpan\.FromMilliseconds\(CoverDelayMs\) \}\);/, '빨리 열릴 때 로딩 글이 번쩍인다');
    const r = member(aw, 'private void RevealWeb()');
    assert.match(r, /_cover\.Visibility = Visibility\.Collapsed;\s*_web\.Margin = new Thickness\(0\);/, '로딩 겹침을 걷고 웹을 보이지 않는다');
    assert.match(r, /_coverBar\.IsIndeterminate = false;/, '애니메이션을 멈추지 않는다');
    assert.match(member(aw, 'private async Task PushAsync()'), /await core\.ExecuteScriptAsync[\s\S]*RevealWeb\(\);\s*_host\.TraceOpenReady\(Kind\);/, '대상이 들어간 뒤 로딩을 걷지 않는다');
    assert.match(member(aw, 'public void OnWebReady()'), /_ready = true;[\s\S]*else RevealWeb\(\);/, '대상이 없을 때 준비되면 로딩을 걷지 않는다');
  },
  //  ④ 정리
  teardown(s) {
    const c = member(s.main, 'private void CloseSubWindows()');
    assert.ok(!/WinKind\./.test(c), '종류를 가려 닫는다(근태 창이 빠질 수 있다)');
    assert.match(c, /foreach \(var kv in all\)[\s\S]*kv\.Value\.CloseNow\(\);/, '떠 있는 창을 닫지 않는다');
    assert.match(member(s.main, 'private void RunUserLogout(string reqId)'), /CloseSubWindows\(\);/, '로그아웃이 근태 창을 닫지 않는다');
    assert.match(member(s.main, 'private async Task RunUserLoginAsync(string reqId, string id, string pw)'), /Dispatcher\.Invoke\(CloseSubWindows\);/, '계정이 바뀌어도 근태 창이 남는다');
    assert.match(member(s.main, 'private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)'), /CloseSubWindows\(\);/, '앱 종료가 근태 창을 닫지 않는다(프로세스를 붙잡는다)');
  },
  //  ⑥ 로그
  logs(s) {
    const sw = member(s.main, 'private AppWindow? ShowWin(WinKind k, string json)');
    assert.match(sw, /Log\(\$"\{k\.Name\} 열기 요청 \(\{\(first \? "첫 열기" : "다시 열기"\)\}\)"\);/, '열기 요청 로그가 없다');
    const t = member(s.main, 'internal void TraceOpenReady(WinKind k)');
    assert.match(t, /k == WinKind\.Attend \? "근태 화면 준비" : k\.Name \+ " 화면 준비"/, '화면 준비 로그 이름이 다르다');
    assert.match(t, /\+\{Environment\.TickCount64 - t\.t0\}ms/, 'ms 가 없다');
  },
};

test('(S) 닫기 = 없애기(세 창 같다): 숨기지 않고, 쓰던 글은 닫기를 허락하기 전에 임시 저장', () => checks.closes(src));
test('(S) 열기: 떠 있으면 대상만 넣고 앞으로, 실패하면 그 창을 버린다', () => checks.reopen(src));
test('(S) 닫힌 창 참조: Closed 에서 비움, WinOf 가 닫힌 창을 걸러냄, Core 접근이 던지지 않음, 꺼내 쓰는 자리가 건너뜀', () => checks.closedRef(src));
test('(S) 로딩 겹침: 준비 전 보이고(웹은 가림) 대상이 들어간 뒤 걷힌다', () => checks.cover(src));
test('(S) 정리: 로그아웃, 계정 바뀜, 종료는 따로 뜨는 창을 모두 닫는다', () => checks.teardown(src));
test('(S) 열기 시각 로그(요청, 화면 준비)과 ms', () => checks.logs(src));

test('(M) 닫기를 숨기기로 바꾸거나 닫기 전 임시 저장을 빼면 잡는다', () => {
  assert.throws(() => checks.closes(with_('aw', mutate(src.aw, 'try { Close(); } catch { }', 'try { Hide(); } catch { }'))), /숨긴다/);
  assert.throws(() => checks.closes(with_('app', mutate(src.app, "  atDraftFlushNow(); awDraftFlushNow();\n  return 'close';", "  return 'close';"))), /임시 저장에 쓰지 않는다/);
});
test('(M) 로그아웃과 종료 정리에서 근태 창을 빼면 잡는다', () => {
  assert.throws(() => checks.teardown(with_('main', mutate(src.main, 'try { kv.Value.CloseNow(); }', 'try { if (kv.Key != WinKind.Attend) kv.Value.CloseNow(); }'))), /종류를 가려 닫는다/);
  assert.throws(() => checks.teardown(with_('main', mutate(src.main, '                CloseSubWindows();   // 로그아웃하면', '                //  CloseSubWindows();   // 로그아웃하면'))), /로그아웃이 근태 창을 닫지 않는다/);
});
test('(M) Closed 에서 참조 비우기를 빼면, 열기 실패 처리를 빼면 잡는다', () => {
  assert.throws(() => checks.closedRef(with_('aw', mutate(src.aw, 'Closed += (_, _) => { _closed = true; try', 'Closed += (_, _) => { try'))), /닫힘 표시를 하지 않는다/);
  assert.throws(() => checks.closedRef(with_('main', mutate(src.main, 'if (w.IsClosed) { _wins.Remove(k); return null; }', ''))), /WinOf 가 비우지 않는다/);
  assert.throws(() => checks.closedRef(with_('main', mutate(src.main, 'made.Closed += (_, _) => { if (ReferenceEquals(WinOf(k), made)) _wins.Remove(k); ForgetWinReqs(k); };', ''))), /캐시 참조를 비우지 않는다/);
  assert.throws(() => checks.reopen(with_('main', mutate(src.main, 'Log(k.Name + " 열기 실패, 창을 버림: " + ex.Message);', ''))), /실패 때 창을 버리지 않는다/);
});
test('(M) 로딩을 걷지 않거나 웹을 가리지 않으면, 로그를 빼면 잡는다', () => {
  assert.throws(() => checks.cover(with_('aw', mutate(src.aw, '            RevealWeb();\n            _host.TraceOpenReady(Kind);', '            _host.TraceOpenReady(Kind);'))), /로딩을 걷지 않는다/);
  assert.throws(() => checks.cover(with_('aw', mutate(src.aw, '            _web.Margin = new Thickness(-30000, 0, 30000, 0);\n', ''))), /웹을 가리지 않는다/);
  assert.throws(() => checks.cover(with_('aw', mutate(src.aw, '            BuildCover(bg, dark);', '            if (kind == WinKind.Attend) BuildCover(bg, dark);'))), /같이 쓰지 않는다/);
  assert.throws(() => checks.cover(with_('aw', mutate(src.aw, ', Opacity = 0 };', ' };'))), /번쩍인다/);
  assert.throws(() => checks.cover(with_('aw', mutate(src.aw, 'if (!_closed && !_ready) RevealWeb();', ''))), /로딩에 갇힌다/);
  assert.throws(() => checks.logs(with_('main', mutate(src.main, 'Log($"{k.Name} 열기 요청 ({(first ? "첫 열기" : "다시 열기")})");', ''))), /열기 요청 로그가 없다/);
});
