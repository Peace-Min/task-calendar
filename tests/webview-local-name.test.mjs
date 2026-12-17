// 앱 안 주소 tcapp.local 을 윈도우에 묻지 않는다(docs/WEBVIEW-LOCAL-NAME.md, 2026-12-16).
//
// 원인: 윈도우는 처음 묻는 .local 이름을 2초 넘게 찾는다. 그동안 창과 앱 시작이 멈췄다.
//
// 이 파일이 지키는 것:
//   (S) 메인 창은 WebViewStart 로만 화면 엔진을 켠다. 이름 규칙은 앱이 쓰는 가상 호스트를 모두 덮는다.
//   (S) 실행 인자가 달라 나는 오류(0x8007139F)만 다시 시도하고, 마지막에는 옛 인자로 켠다.
//       이것이 없으면 업데이트 바로 뒤 옛 브라우저 프로세스가 남았을 때 "초기화 실패" 창이 뜬다.
//   (M) 변이: 위 계약을 하나씩 뺀 소스에 같은 검사를 돌려 실패하는지 본다.
import { readdirSync } from 'node:fs';
import { test, assert, stripCsComments, readText } from './harness.mjs';

const dir = new URL('../widget/', import.meta.url);
const cs = (n) => stripCsComments(readText(new URL(n, dir)).replace(/\r/g, ''));
const START = cs('WebViewStart.cs');
const MAIN = cs('MainWindow.xaml.cs');
const ALL = readdirSync(dir).filter((n) => n.endsWith('.cs')).map((n) => [n, cs(n)]);

function rules(src) {
  const m = src.match(/--host-resolver-rules=\\"([^"\\]+)\\"/);
  assert.ok(m, '이름 규칙(--host-resolver-rules)이 없다');
  return m[1].split(',').map((x) => x.trim().match(/^MAP (\S+) 127\.0\.0\.1$/)?.[1]);
}
const covers = (rs, host) => rs.some((r) => r === host || (r?.startsWith('*.') && host.endsWith(r.slice(1))));

function checkRules(src) {
  const hosts = new Set();
  for (const [, s] of ALL) for (const m of s.matchAll(/"((?:[a-z]+\.)?tcapp\.local)"/g)) hosts.add(m[1]);
  assert.ok(hosts.has('tcapp.local') && hosts.has('guide.tcapp.local'), '소스에서 가상 호스트 이름을 찾지 못했다: ' + [...hosts]);
  const rs = rules(src);
  for (const h of hosts) assert.ok(covers(rs, h), h + ' 을 덮는 이름 규칙이 없다');
}
function checkStart(src) {
  assert.match(src, /ArgsMismatch = unchecked\(\(int\)0x8007139F\)/);
  assert.match(src, /catch \(Exception ex\) when \(!last && \(ex\.HResult == ArgsMismatch \|\| ex\.InnerException\?\.HResult == ArgsMismatch\)\)/, '인자 충돌만, 마지막 전까지만 다시 시도해야 한다');
  assert.match(src, /last \? args : args \+ HostRules/, '마지막에는 옛 인자로 켜야 한다');
  assert.match(src, /bool last = n >= MaxRetry;/);
}
function checkMain(src) {
  assert.match(src, /await WebViewStart\.StartAsync\(web, _webviewDir, browserArgs, Log\)/);
  assert.doesNotMatch(src, /CoreWebView2Environment\.CreateAsync\(/, '메인 창이 WebViewStart 를 거치지 않고 화면 엔진을 켠다');
}

test('앱 안 이름: 규칙이 앱의 가상 호스트를 모두 덮는다', () => checkRules(START));
test('앱 안 이름: 인자 충돌은 다시 시도하고 끝내 옛 인자로 켠다', () => checkStart(START));
test('앱 안 이름: 메인 창은 WebViewStart 로만 켜고, 환경을 만드는 곳은 하나다', () => {
  checkMain(MAIN);
  assert.deepEqual(ALL.filter(([, s]) => /CoreWebView2Environment\.CreateAsync\(/.test(s)).map(([n]) => n), ['WebViewStart.cs']);
});
test('변이: 규칙, 다시 시도, 옛 인자, 연결을 하나씩 빼면 실패한다', () => {
  const cut = (s, a, b) => { assert.ok(s.includes(a), '변이 자리가 없다: ' + a); return s.replace(a, b); };
  assert.throws(() => checkRules(cut(START, ',MAP *.tcapp.local 127.0.0.1', '')));
  assert.throws(() => checkRules(cut(START, 'MAP tcapp.local 127.0.0.1,', '')));
  assert.throws(() => checkStart(cut(START, '!last && ', '')));
  assert.throws(() => checkStart(cut(START, 'last ? args : args + HostRules', 'args + HostRules')));
  assert.throws(() => checkMain(cut(MAIN, 'WebViewStart.StartAsync', 'Other.StartAsync')));
});
