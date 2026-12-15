// 설치 파일 폴더와 월간 빠진 글(docs/INSTALLER-FOLDER-AND-MONTHLY-LOST.md 1~3절)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
//   (P) 파서: parseNetcusWeekly 가 버리던 것을 주마다 lost: [{ period, text }] 로 돌려준다.
//       머리 앞 글(빈 줄과 '-' 만인 줄 뺀 원문, 들여쓰기 유지), 남는 과제가 없는 시간 줄(원문, 시간 0 은 버린 것이 없어 뺀다),
//       같은 주는 한 덩어리(머리 앞 글 다음 시간 줄), 못 읽은 것이 없는 주와 빈 주는 없음, 기존 반환(tasks, order, hoursByTask, weekCount) 그대로.
//       익명 사례(tests/fixtures/weekly-head-cases.json) c05(머리 없음), c12(시간만 있는 과제), c01(시간 0 뿐)도 본다.
//   (S) 웹 정적: #rptmUnid 바로 다음 #rptmLost(같은 상자), 다시 그리기 길(rptMRenderAll), 문서 미리 보기와 payload 에 없음,
//       ⋯ 메뉴 '설치 파일 폴더' 가 '업데이트 확인' 바로 아래, 경로 없이 openInstallerFolder, 브라우저 모드에서 숨김.
//   (H) 호스트 정적: 해시 통과 뒤에만 설치 파일 폴더로 복사, 최신 하나(다른 Setup 지움), 실패해도 업데이트 계속(로그만),
//       openInstallerFolder 는 웹 값을 읽지 않고 폴더를 만들고 explorer 로 연다, 다른 창 허용 목록에 없음.
//   (W) jsdom 위젯 모드: 읽기 전 숨김, 읽은 뒤 주 수 배지와 주 기간, 원문 그대로, 결과 줄 ', 빠진 글 k주' 와 풍선, 없으면 숨김, 메뉴 단추 명령.
//   (M) 변이: 위 검사에 망가뜨린 소스를 넣어 실패를 확인한다.
// ★ 날짜는 고정 값만 쓴다(오늘에 기대지 않는다). 과제 이름은 지어낸 (예시) 값이다.
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM,
  stripCsComments as stripCs, extractCsMember as csMember, readText } from './harness.mjs';

const app = loadPageSource('main');
const R = (rel) => readText(new URL('../' + rel, import.meta.url));
const host = { upd: R('widget/Update.cs'), main: R('widget/MainWindow.xaml.cs') };
const HEAD_CASES = JSON.parse(R('tests/fixtures/weekly-head-cases.json')).cases;

function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳이다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
const caught = (fn) => { try { fn(); } catch (_) { return true; } return false; };
const parserFrom = (src) => new Function(extractFunction(src, 'parseNetcusWeekly') + '\nreturn parseNetcusWeekly;')();

// ── (P) 파서 ──────────────────────────────────────────────────────────────
const PER1 = '2026-11-03 ~ 2026-11-08', PER2 = '2026-11-10 ~ 2026-11-15';
const W = (period, endwork, content) => ({ regdate: '', title: '주간', period, endwork, content });
function checkParse(parse) {
  //  머리 앞 글: 빈 줄과 '-' 만인 줄을 빼고 원문(들여쓰기 유지). 과제 쪽은 그대로
  const a = parse([W(PER1, '머리 앞 줄\n\n    들여 쓴 줄\n-\n  -\n[(예시) 가]\n- 본문', '')], []);
  assert.deepStrictEqual(a.lost, [{ period: PER1, text: '머리 앞 줄\n    들여 쓴 줄' }], '머리 앞 글을 원문(빈 줄과 - 줄 뺌)으로 모으지 않았다');
  assert.deepStrictEqual(a.order, ['(예시) 가'], '머리 앞 글 때문에 과제가 바뀌었다');
  assert.deepStrictEqual(a.tasks[0].blocks[0].lines, ['- 본문'], '머리 앞 글이 과제 본문에 들어갔다');
  //  시간만 있는 과제: 과제투입시간 원문 줄. 남는 과제의 시간, 시간 0, 합계는 넣지 않는다
  const b = parse([W(PER1, '[(예시) 가]\n- 일', '[(예시) 가] : 3\n[(예시) 나]   :  8  \n[(예시) 다] : 0\n-----\n합계 : 11')], []);
  assert.deepStrictEqual(b.lost, [{ period: PER1, text: '[(예시) 나]   :  8' }], '시간만 있는 과제의 원문 줄이 아니다');
  assert.deepStrictEqual(b.hoursByTask, { '(예시) 가': 3 }, '기존 시간 합이 바뀌었다');
  //  같은 주의 둘은 한 덩어리: 머리 앞 글 다음 시간 줄
  const c = parse([W(PER1, '  앞 글\n[(예시) 가]\n- 일', '[(예시) 나] : 2\n[(예시) 가] : 1')], []);
  assert.deepStrictEqual(c.lost, [{ period: PER1, text: '  앞 글\n[(예시) 나] : 2' }], '같은 주의 머리 앞 글과 시간 줄이 한 덩어리(앞 글 먼저)가 아니다');
  //  주마다, 못 읽은 것이 없는 주와 빈 주는 없음. 다른 주에서 남는 과제의 시간은 빠진 글이 아니다(그 과제 시간에 들어간다)
  const d = parse([W(PER1, '[(예시) 나]\n- 일', '[(예시) 가] : 2'), W('2026-11-05 ~ 2026-11-06', '', ''), W(PER2, '없는 머리 글\n[(예시) 가]\n- 일', '[(예시) 가] : 4')], []);
  assert.deepStrictEqual(d.lost, [{ period: PER2, text: '없는 머리 글' }], '빈 주나 못 읽은 것이 없는 주가 들어갔거나 다른 주의 과제 시간을 빠진 글로 보았다');
  assert.strictEqual(d.weekCount, 2, '주 수가 바뀌었다');
  assert.strictEqual(d.hoursByTask['(예시) 가'], 6, '다른 주의 시간이 과제 시간에 더해지지 않았다');
  //  깨끗한 주뿐이면 빈 배열, 기존 반환 모양 그대로
  const e = parse([W(PER1, '[(예시) 가]\n- 일', '[(예시) 가] : 1')], []);
  assert.deepStrictEqual(e.lost, [], '못 읽은 것이 없는데 lost 가 비지 않았다');
  assert.deepStrictEqual(Object.keys(e).sort(), ['hoursByTask', 'lost', 'order', 'tasks', 'weekCount'], '반환 모양이 다르다');
  assert.deepStrictEqual([e.order, e.hoursByTask, e.weekCount], [['(예시) 가'], { '(예시) 가': 1 }, 1], '기존 반환 값이 다르다');
  assert.deepStrictEqual(parse([], []).lost, [], '빈 입력의 lost 가 빈 배열이 아니다');
}
function checkFixture(parse) {
  const one = (id) => { const c = HEAD_CASES.find((x) => x.id.startsWith(id + '-')); assert.ok(c, '사례가 없다: ' + id); return [c, parse([W(PER1, c['진행사항'], c['과제투입시간'])], [])]; };
  //  c05: 머리 없이 쓴 주. 진행사항 통째(빈 줄과 - 줄 뺌) 다음에 시간 줄(0 뺌)
  const [c05, p05] = one('c05');
  const want05 = c05['진행사항'].split(/\r\n|\r|\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim() !== '' && l.trim() !== '-')
    .concat(c05['과제투입시간'].split('\n').filter((l) => /^\[/.test(l) && !/:\s*0\s*$/.test(l)).map((l) => l.replace(/\s+$/, '')));
  assert.strictEqual(p05.order.length, 0, 'c05 전제: 과제 없음');
  assert.deepStrictEqual(p05.lost, [{ period: PER1, text: want05.join('\n') }], 'c05: 머리 없는 주가 통째로 빠진 글이 아니다');
  //  c12: 시간만 있는 과제 하나([과제O] : 40)
  assert.deepStrictEqual(one('c12')[1].lost, [{ period: PER1, text: '[과제O] : 40' }], 'c12: 시간만 있는 과제 줄이 아니다');
  //  c01: 남지 않는 과제의 시간은 모두 0 이라 빠진 글이 없다
  assert.deepStrictEqual(one('c01')[1].lost, [], 'c01: 시간 0 줄을 빠진 글로 넣었다');
}
test('(P) parseNetcusWeekly lost: 머리 앞 글, 시간만 있는 과제, 같은 주 묶기, 원문 보존, 빈 주 없음, 기존 반환 그대로', () => checkParse(parserFrom(app)));
test('(P) 익명 사례(weekly-head-cases.json) c05, c12, c01', () => checkFixture(parserFrom(app)));

//  설명 붙은 첫 머리(docs/MONTHLY-HEAD-MAPPING.md 끝 절, 2026-12-02 보수적 보완)
function checkFirstHead(parse) {
  //  첫 머리 자리: 대괄호 이름이 그 주 과제투입시간에 있으면 꼬리(설명)가 있어도 머리. 들여 쓴 첫 머리도(원래 관대)
  const a = parse([W(PER1, '      [(예시) 알파] 가상 사업 전체 이름\n< 세부 묶음 >\n- 설계\n  . 세부\n[완료] 설계서 제출', '      [(예시) 알파] : 40')], []);
  assert.deepStrictEqual(a.order, ['(예시) 알파'], '설명 붙은 첫 머리를 머리로 보지 않았다(그 주 과제투입시간에 있는 이름)');
  assert.deepStrictEqual(a.tasks[0].blocks[0].lines, ['가상 사업 전체 이름', '< 세부 묶음 >', '- 설계', '  . 세부', '[완료] 설계서 제출'], '설명 붙은 첫 머리 뒤 본문이 다르다(설명은 본문 첫 줄, [완료] 줄은 본문)');
  assert.strictEqual(a.hoursByTask['(예시) 알파'], 40, '설명 붙은 첫 머리 과제의 시간이 빠졌다');
  assert.deepStrictEqual(a.lost, [], '설명 붙은 첫 머리인데 빠진 글이 있다');
  //  본문 중간에는 쓰지 않는다: 다른 과제를 언급한 줄은 지금 과제의 본문
  const b = parse([W(PER1, '[(예시) 베타]\n- 일\n[(예시) 알파] 관련 회의 참석\n- 뒤 줄', '[(예시) 베타] : 4\n[(예시) 알파] : 2')], []);
  assert.deepStrictEqual(b.order, ['(예시) 베타'], '본문 중간의 대괄호 줄을 새 머리로 잘랐다');
  assert.deepStrictEqual(b.tasks[0].blocks[0].lines, ['- 일', '[(예시) 알파] 관련 회의 참석', '- 뒤 줄'], '본문 중간 줄이 지금 과제 본문에 남지 않았다');
  //  과제투입시간에 없는 이름이면 지금처럼 머리 아님(머리 앞 글로 빠진 글)
  const c = parse([W(PER1, '[(예시) 감마] 설명 문장\n- 본문', '[(예시) 델타] : 3')], []);
  assert.deepStrictEqual(c.order, [], '과제투입시간에 없는 이름을 머리로 봤다');
  assert.ok(c.lost.length === 1 && /\[\(예시\) 감마\] 설명 문장/.test(c.lost[0].text), '과제투입시간에 없는 설명 붙은 줄이 빠진 글로 가지 않았다');
}
test('(P) 설명 붙은 첫 머리: 그 주 과제투입시간에 있으면 첫 머리 자리에서만 머리, 본문 중간과 없는 이름은 그대로', () => checkFirstHead(parserFrom(app)));
test('(M) 변이: 첫 머리 보완을 빼거나 본문 중간까지 넓히면 잡는다', () => {
  assert.ok(caught(() => checkFirstHead(parserFrom(mutate(app, "if(!hn && !cur && mh){", "if(false && !hn && !cur && mh){")))), '보완을 빼도 통과했다');
  assert.ok(caught(() => checkFirstHead(parserFrom(mutate(app, "if(!hn && !cur && mh){", "if(!hn && mh){")))), '본문 중간까지 넓혀도 통과했다');
  assert.ok(caught(() => checkFirstHead(parserFrom(mutate(app, 'curLines = firstTail ? [firstTail] : [];', 'curLines = [];')))), '설명을 버려도 통과했다');
});

// ── (S) 웹 정적 ───────────────────────────────────────────────────────────
function checkWeb(src) {
  assert.ok(/<div class="as-box hidden" id="rptmUnid"><\/div>\n(?:\s*<!--[^\n]*-->\n)?\s*<div class="as-box hidden" id="rptmLost"><\/div>/.test(src), '#rptmLost 가 #rptmUnid 바로 다음의 같은 상자가 아니다');
  assert.ok(/rptMRenderUnid\(\); rptMRenderLost\(\);/.test(extractFunction(src, 'rptMRenderAll')), '다시 그리기 길(rptMRenderAll)에서 빠진 글 칸을 그리지 않는다');
  const rl = extractFunction(src, 'rptMRenderLost');
  assert.ok(/classList\.toggle\('hidden', !list\.length\)/.test(rl), '빠진 글이 없을 때 칸을 숨기지 않는다');
  assert.ok(/빠진 글 <span class="rptm-badge">' \+ list\.length/.test(rl), '머리가 "빠진 글" 과 주 수 배지가 아니다');
  assert.ok(/esc\(l\.text\)/.test(rl) && !/slice\(|substr|<button|copy|복사|toast/.test(rl), '원문을 자르거나 복사 단추, 알림을 넣었다');
  assert.ok(/\.rptm-lt\{[^}]*white-space:pre-wrap[^}]*user-select:text/.test(src), '원문 상자가 줄바꿈 유지와 user-select:text 가 아니다');
  for (const fn of ['rptMPayload', 'rptMPreview', 'rptMBuildWeek']) assert.ok(!/lost|rptMLost/.test(extractFunction(src, fn)), fn + ' 이 빠진 글을 문서에 넣는다');
  const fill = extractFunction(src, 'rptMFill');
  assert.ok(/nlMsg = nl \? ', 빠진 글 ' \+ nl \+ '주' : ''/.test(fill) && /rptMSrcMsg\(n \+ '주' \+ nlMsg, 'ok', [^;]*n \+ '주' \+ nlMsg/.test(fill), '결과 줄과 풍선에 ", 빠진 글 k주" 가 없다');
  //  ⋯ 메뉴
  assert.ok(src.includes('<button id="btnUpdateCheck">업데이트 확인</button>\n        <button id="btnInstallerDir">설치 파일 폴더</button>\n'), "'설치 파일 폴더' 가 '업데이트 확인' 바로 아래에 없다");
  const h = /\$\('#btnInstallerDir'\)\.addEventListener\('click', \(\) => \{([^\n]*)\}\);/.exec(src);
  assert.ok(h && /hpost\(\{ cmd: 'openInstallerFolder' \}\)/.test(h[1]) && !/path|toast|confirm/.test(h[1]), '단추가 경로 없이 openInstallerFolder 만 보내지 않는다(설명, 알림 없음)');
  assert.ok(/if\(!HOST\)\{ const _id = \$\('#btnInstallerDir'\); if\(_id\) _id\.style\.display = 'none'; \}/.test(src), '브라우저 모드에서 단추를 숨기지 않는다');
  assert.strictEqual((src.match(/btnInstallerDir/g) || []).length, 3, '설치 파일 폴더 단추가 메인 창 메뉴 밖에도 있다');
}
test('(S) 웹 정적: 빠진 글 칸 자리와 그리기, 문서에 없음, 결과 줄, ⋯ 메뉴 설치 파일 폴더', () => checkWeb(app));

// ── (H) 호스트 정적 ───────────────────────────────────────────────────────
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(stripCs(cs));
  assert.ok(m, name + ' 목록을 찾지 못했다');
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}
function checkHost(s) {
  const app_ = csMember(s.upd, 'private async Task ApplyUpdateAsync()');
  const at = (needle, label) => { const i = app_.indexOf(needle); assert.ok(i >= 0, label + ' 을(를) 찾지 못했다'); return i; };
  const keep = at('await Task.Run(() => KeepInstallerCopy(dest, file));', '설치 파일 복사');
  assert.strictEqual(app_.split('KeepInstallerCopy(').length - 1, 1, '설치 파일 복사를 한 곳에서만 해야 한다');
  assert.ok(at('if (!string.Equals(got, want, StringComparison.OrdinalIgnoreCase))', '해시 비교') < keep && at('Log("해시 검증 통과");', '해시 통과 로그') < keep, '해시 확인을 통과하기 전에 복사한다');
  assert.ok(keep < at('Process.Start(new ProcessStartInfo(dest, "/SILENT /UPDATED=1")', 'Setup 실행'), 'Setup 실행 뒤에 복사한다');
  assert.ok(/private static string InstallerDir =>\s*Path\.Combine\(Environment\.GetFolderPath\(Environment\.SpecialFolder\.LocalApplicationData\), "TaskCalendar", "installer"\);/.test(stripCs(s.upd)), '지정 경로가 %LOCALAPPDATA%\\TaskCalendar\\installer 가 아니다');
  const k = csMember(s.upd, 'private void KeepInstallerCopy(string src, string file)').replace(/\s+/g, ' ');
  assert.ok(/^private void KeepInstallerCopy\(string src, string file\) \{ string\? part = null; try \{[\s\S]*\} catch \(Exception ex\) \{ TryDelete\(part \?\? ""\); Log\([^;]*\); \} \}$/.test(k.trim()), '복사 실패를 삼키지 않는다(업데이트를 막는다)');
  assert.ok(/string name = Path\.GetFileName\(file \?\? ""\);/.test(k) && /string to = Path\.Combine\(dir, name\);/.test(k), '파일 이름만 쓰지 않는다(경로 조작 방지)');
  assert.ok(k.includes('part = to + ".part"; File.Copy(src, part, true); File.Move(part, to, true); part = null;'), '.part 로 다 쓴 뒤 바꿔 넣지 않는다(복사 중 실패하면 깨진 Setup 이 남는다, 0.31.0 QA B)');
  assert.ok(k.indexOf('File.Move(part, to, true);') >= 0 && k.indexOf('File.Move(part, to, true);') < k.indexOf('Directory.GetFiles(dir, "TaskCalendarWidget-Setup-*.exe")'), '복사가 된 뒤에 다른 Setup 을 지우지 않는다');
  assert.ok(/if \(!string\.Equals\(Path\.GetFileName\(old\), name, StringComparison\.OrdinalIgnoreCase\)\) TryDelete\(old\);/.test(k), '방금 복사한 것 말고 다른 Setup 만 지우지 않는다(최신 하나)');
  const o = csMember(s.upd, 'private void OpenInstallerFolder()').replace(/\s+/g, ' ');
  assert.ok(o.indexOf('Directory.CreateDirectory(dir);') >= 0 && o.indexOf('Directory.CreateDirectory(dir);') < o.indexOf('Process.Start(new ProcessStartInfo("explorer.exe", "\\"" + dir + "\\"") { UseShellExecute = true });'), '폴더를 만들고 explorer 로 열지 않는다');
  assert.ok(/string dir = InstallerDir;/.test(o), '지정 경로가 아닌 곳을 연다');
  const main = stripCs(s.main);
  const cs = /case "openInstallerFolder":([\s\S]*?)break;/.exec(main);
  assert.ok(cs && cs[1].trim() === 'OpenInstallerFolder();', '호스트 명령 openInstallerFolder 가 웹 값을 읽거나 OpenInstallerFolder 만 부르지 않는다');
  for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands'])
    assert.ok(!hostSet(s.main, set).includes('openInstallerFolder'), set + ' 에 openInstallerFolder 가 있다(메인 창만)');
}
test('(H) 호스트: 해시 통과 뒤 복사, 최신 하나, 실패해도 계속, openInstallerFolder(폴더 만들고 explorer), 메인 창만', () => checkHost(host));

// ── (M) 변이(정적) ────────────────────────────────────────────────────────
test('(M) 변이: 파서, 웹 정적, 호스트 검사가 망가뜨린 소스를 잡는다', () => {
  const P = [
    ['머리 앞 글 버림', (s) => mutate(s, "if(!cur){ if(trimmed !== '-') lw.pre.push(rawLine.replace(/\\s+$/, '')); continue; }", 'if(!cur) continue;')],
    ['남는 과제 시간도 넣음', (s) => mutate(s, 'lw.hrs.filter(h => !keptNorm.has(h.key))', 'lw.hrs')],
    ['시간 0 도 넣음', (s) => mutate(s, 'if(v > 0) lw.hrs.push(', 'lw.hrs.push(')],
    ['빈 주도 넣음', (s) => mutate(s, "if(lines.length) lost.push({ period: lw.period, text: lines.join('\\n') });", "lost.push({ period: lw.period, text: lines.join('\\n') });")],
    ['원문 들여쓰기 뗌', (s) => mutate(s, "lw.pre.push(rawLine.replace(/\\s+$/, ''))", 'lw.pre.push(trimmed)')],
    ['시간 줄 먼저', (s) => mutate(s, 'lw.pre.concat(lw.hrs.filter(h => !keptNorm.has(h.key)).map(h => h.line))', 'lw.hrs.filter(h => !keptNorm.has(h.key)).map(h => h.line).concat(lw.pre)')],
  ];
  for (const [name, f] of P) { const bad = f(app); assert.ok(caught(() => { const p = parserFrom(bad); checkParse(p); checkFixture(p); }), '파서 변이가 잡히지 않았다: ' + name); }   // 변이는 caught 밖에서(앵커를 못 찾으면 그대로 실패)
  const S = [
    ['다시 그리기 길 빠짐', (s) => mutate(s, 'rptMRenderUnid(); rptMRenderLost(); rptMPreview();', 'rptMRenderUnid(); rptMPreview();')],
    ['없어도 보임', (s) => mutate(s, "box.classList.toggle('hidden', !list.length);\n  if(!list.length){ box.innerHTML = ''; return; }", "if(!list.length){ box.innerHTML = ''; return; }")],
    ['원문 자름', (s) => mutate(s, '<pre class="rptm-lt">${esc(l.text)}</pre>', '<pre class="rptm-lt">${esc(String(l.text).slice(0, 80))}</pre>')],
    ['고를 수 없음', (s) => mutate(s, 'user-select:text;-webkit-user-select:text;', 'user-select:none;')],
    ['문서에 넣음', (s) => mutate(s, 'function rptMPayload(S){', 'function rptMPayload(S){ rptMLostList(S);')],
    ['결과 줄 문구 빠짐', (s) => mutate(s, "rptMSrcMsg(n + '주' + nlMsg, 'ok',", "rptMSrcMsg(n + '주', 'ok',")],
    ['메뉴 자리 다름', (s) => mutate(s, '        <button id="btnInstallerDir">설치 파일 폴더</button>\n', '').replace('<button id="btnClear" class="danger">', '<button id="btnInstallerDir">설치 파일 폴더</button>\n        <button id="btnClear" class="danger">')],
    ['경로를 보냄', (s) => mutate(s, "hpost({ cmd: 'openInstallerFolder' });", "hpost({ cmd: 'openInstallerFolder', path: '' });")],
    ['브라우저에서 보임', (s) => mutate(s, "  if(!HOST){ const _id = $('#btnInstallerDir'); if(_id) _id.style.display = 'none'; }", '')],
  ];
  for (const [name, f] of S) { const bad = f(app); assert.ok(caught(() => checkWeb(bad)), '웹 정적 변이가 잡히지 않았다: ' + name); }
  const nl = host.main.includes('\r\r\n') ? '\r\r\n' : '\n';
  const H = [
    ['해시 전 복사', (s) => ({ ...s, upd: mutate(mutate(s.upd, '                await Task.Run(() => KeepInstallerCopy(dest, file));\n', ''), '                UpdateProgress("검증 중…");', '                await Task.Run(() => KeepInstallerCopy(dest, file));\n                UpdateProgress("검증 중…");') })],
    ['다른 Setup 안 지움', (s) => ({ ...s, upd: mutate(s.upd, 'if (!string.Equals(Path.GetFileName(old), name, StringComparison.OrdinalIgnoreCase)) TryDelete(old);', 'TryDelete(old);') })],
    ['실패가 업데이트를 막음', (s) => ({ ...s, upd: mutate(s.upd, 'catch (Exception ex) { TryDelete(part ?? ""); Log("설치 파일 폴더 복사 실패(업데이트는 계속): " + ex.Message); }', 'catch (Exception ex) { TryDelete(part ?? ""); Log("설치 파일 폴더 복사 실패: " + ex.Message); throw; }') })],
    ['바로 Setup 이름에 씀', (s) => ({ ...s, upd: mutate(s.upd, 'File.Copy(src, part, true);', 'File.Copy(src, to, true);') })],
    ['경로째 씀', (s) => ({ ...s, upd: mutate(s.upd, 'string to = Path.Combine(dir, name);', 'string to = Path.Combine(dir, file);') })],
    ['폴더를 안 만듦', (s) => ({ ...s, upd: mutate(s.upd, '                Directory.CreateDirectory(dir);\n                Process.Start(new ProcessStartInfo("explorer.exe"', '                Process.Start(new ProcessStartInfo("explorer.exe"') })],
    ['웹 값을 읽음', (s) => ({ ...s, main: mutate(s.main, '                        OpenInstallerFolder();' + nl, '                        GetStr(doc, "path"); OpenInstallerFolder();' + nl) })],
    ['관리 창 허용', (s) => ({ ...s, main: mutate(s.main, '"adminWinReady", "userInfoGet", "gateRecheck",', '"adminWinReady", "userInfoGet", "gateRecheck", "openInstallerFolder",') })],
  ];
  for (const [name, f] of H) { const bad = f(host); assert.ok(caught(() => checkHost(bad)), '호스트 변이가 잡히지 않았다: ' + name); }
});

// ── (W) jsdom 위젯 모드 ────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('installer-folder-monthly-lost: jsdom 미설치, 화면 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  const FROM = '2026-11-01', TO = '2026-11-30';
  //  읽은 주 셋: 하나는 머리 앞 글(들여쓰기)과 시간만 있는 과제, 하나는 시간만 있는 과제, 하나는 깨끗
  const WEEKS = [
    W('2026-11-03 ~ 2026-11-08', '(예시) 머리 없이 쓴 줄\n    들여 쓴 줄\n[(예시) 관측 장비]\n- 점검', '[(예시) 관측 장비] : 4\n[(예시) 없는 과제] : 8'),
    W('2026.11.10~2026.11.15', '[(예시) 관측 장비]\n- 정리', '[(예시) 다른 과제] : 2'),
    W('2026-11-17 ~ 2026-11-22', '[(예시) 관측 장비]\n- 마무리', '[(예시) 관측 장비] : 3'),
  ];
  const CLEAN = [WEEKS[2]];
  const CA = '2026-07-01T00:00:00.000Z';
  const STATE = { gitAuthor: '', svnAuthor: '', categories: [{ id: 'c1', name: '(예시) 관측 장비', color: '#3e5be0', desc: '', gitRepo: '', svnRepo: '', createdAt: CA }], entries: [], todos: [], rooms: [], attendance: {} };

  async function boot(src) {
    const posted = [];
    const dom = new JSDOM(src, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: new jsdomMod.VirtualConsole(),
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posted.push(o || { raw: String(m) }); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      } });
    const w = dom.window;
    const M = { w, posted, ev: (c) => w.eval(c), $: (s) => w.document.querySelector(s), close: () => { try { w.close(); } catch (_) {} } };
    M.ev('state = ' + JSON.stringify(STATE) + ';');
    return M;
  }
  //  읽기: rptMReadApp 를 가짜(같은 파서, 같은 그릇)로 바꿔 rptMFill 을 그대로 돌린다(DB 와 회사 사이트 요청 없음)
  async function readWith(M, weeks) {
    M.ev(`window.__wk = ${JSON.stringify(weeks)}; rptMReadApp = async function(f, t){ var p = parseNetcusWeekly(__wk, state.categories); rptMStoreRead('cal', f, t, p, __wk.length); return { ok: true, parsed: p }; };`);
    M.ev(`if(!__rptM || __rptM.from !== ${JSON.stringify(FROM)}) __rptM = rptMFresh(${JSON.stringify(FROM)}, ${JSON.stringify(TO)}, 'cal', null); window.__done = false; rptMFill(__rptM, true).then(function(){ __done = true; }, function(e){ __done = String(e && e.stack || e); });`);
    for (let i = 0; i < 200 && M.ev('__done') === false; i++) await tick(10);
    const d = M.ev('__done');
    assert.strictEqual(d, true, '읽기가 끝나지 않았다: ' + d);
  }
  const view = (M) => JSON.parse(M.ev(`JSON.stringify((function(){ var b = document.getElementById('rptmLost'), m = document.getElementById('rptmSrcMsg');
    return { hidden: b.classList.contains('hidden'), prev: b.previousElementSibling && b.previousElementSibling.id, cls: b.className, head: (b.querySelector('.as-boxh') || {}).textContent || '', badge: (b.querySelector('.rptm-badge') || {}).textContent || '',
      per: [].map.call(b.querySelectorAll('.rptm-lw .p'), function(e){ return e.textContent; }), text: [].map.call(b.querySelectorAll('.rptm-lt'), function(e){ return e.textContent; }),
      btns: b.querySelectorAll('button').length, msg: m.textContent, tip: m.title }; })())`));

  async function checkRender(src) {
    const M = await boot(src);
    try {
      M.ev(`__rptM = rptMFresh(${JSON.stringify(FROM)}, ${JSON.stringify(TO)}, 'cal', null); rptMRenderAll();`);
      const v0 = view(M);
      assert.ok(v0.hidden && v0.prev === 'rptmUnid', '읽기 전에 빠진 글 칸이 보이거나 미식별 칸 바로 아래가 아니다');
      await readWith(M, WEEKS);
      const v = view(M);
      assert.ok(!v.hidden && /\bas-box\b/.test(v.cls), '빠진 글이 있는데 칸이 숨었다');
      assert.strictEqual(v.head.replace(/\s+/g, ' ').trim(), '빠진 글 2', '머리가 "빠진 글" 과 주 수(2)가 아니다');
      assert.strictEqual(v.badge, '2', '배지가 주 수가 아니다');
      assert.deepStrictEqual(v.per, ['11/3~11/8', '11/10~11/15'], '주 기간이 짧은 모양(M/D~M/D)이 아니다');
      assert.deepStrictEqual(v.text, ['(예시) 머리 없이 쓴 줄\n    들여 쓴 줄\n[(예시) 없는 과제] : 8', '[(예시) 다른 과제] : 2'], '원문이 그대로가 아니다');
      assert.strictEqual(v.btns, 0, '복사 단추 같은 것을 넣었다');
      assert.strictEqual(v.msg, '3주, 빠진 글 2주', '결과 줄이 "n주, 빠진 글 k주" 가 아니다');
      assert.ok(v.tip.includes('3주, 빠진 글 2주'), '풍선 문장에 같은 개수가 없다: ' + v.tip);
      //  문서 미리 보기와 payload 에 없다
      const doc = M.ev(`JSON.stringify(rptMPayload(__rptM)) + (document.getElementById('asDoc') || {}).textContent`);
      assert.ok(!/머리 없이 쓴 줄|없는 과제|다른 과제/.test(doc), '빠진 글이 문서 미리 보기나 payload 에 들어갔다');
      //  다시 읽어 빠진 글이 없으면 숨김, 결과 줄은 n주만
      await readWith(M, CLEAN);
      const v2 = view(M);
      assert.ok(v2.hidden && v2.per.length === 0, '빠진 글이 없는데 칸이 보인다');
      assert.strictEqual(v2.msg, '1주', '빠진 글이 없는데 결과 줄에 붙였다');
      //  ⋯ 메뉴 '설치 파일 폴더': 업데이트 확인 바로 아래, 누르면 openInstallerFolder 하나(인자 없음)
      const b = M.$('#btnInstallerDir');
      assert.ok(b && b.previousElementSibling && b.previousElementSibling.id === 'btnUpdateCheck' && b.style.display !== 'none' && !b.disabled, '위젯 모드에서 단추가 업데이트 확인 바로 아래에 켜져 있지 않다');
      const n0 = M.posted.length;
      b.click();
      const sent = M.posted.slice(n0).filter((x) => x && x.cmd === 'openInstallerFolder');
      assert.strictEqual(sent.length, 1, 'openInstallerFolder 를 한 번 보내지 않았다');
      assert.deepStrictEqual(Object.keys(sent[0]), ['cmd'], 'openInstallerFolder 에 인자를 실었다');
    } finally { M.close(); }
  }
  test('(W) 위젯 모드: 빠진 글 칸(숨김, 주 수 배지, 주 기간, 원문 그대로), 결과 줄과 풍선, 문서에 없음, 메뉴 단추 명령', async () => { await checkRender(app); });
  test('(W) 변이: 결과 줄 문구 빠짐, 칸을 다시 그리지 않음은 화면 검사가 잡는다', async () => {
    for (const [name, bad] of [
      ['결과 줄 문구 빠짐', mutate(app, "rptMSrcMsg(n + '주' + nlMsg, 'ok',", "rptMSrcMsg(n + '주', 'ok',")],
      ['다시 그리기 길 빠짐', mutate(app, 'rptMRenderUnid(); rptMRenderLost(); rptMPreview();', 'rptMRenderUnid(); rptMPreview();')],
    ]) {
      let c = false;
      try { await checkRender(bad); } catch (_) { c = true; }
      assert.ok(c, '화면 변이가 잡히지 않았다: ' + name);
    }
  });
}
