// 주간 보고 과제별 입력과 가져오기 개편(docs/WEEKLY-BLOCKS.md W1~W11, 2026-11-18 회의 14, 15번) 시험.
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//   화면 기준 시안은 docs/prototypes/weekly-ref-daily.html(목록 + 편집).
//
// 이 파일이 지키는 것:
//   (S) 정적: 설정 톱니(Lucide settings) 단추가 [프리셋] 옆에 있고 근태 보고 설정 창을 연다(입력 방식은 그 창의 주간 항목), 기억(tc_attSet 의 weekly.form, 옛 tc_awForm 옮겨 담기, tc_awHead),
//       가져오기(주 칸, 그 주 보고 폼, [← 전체 가져오기] 하나)와 지운 부품(출처 세그, 칸별 넣기, 주 목록 팝업) 없음, 위젯 전송은 미처리사항을 실린 요청에만 붙인다,
//       정본의 미처리사항 칸(meeting 뒤), DbGate 24, 새 화면에 안내 글(placeholder) 없음.
//   (U) 순수: 과제별 조립(머리 글, 빈 진행 -, 0시간 빈 과제 빠짐, 빈 미처리와 차주 제외, 이미 있는 [과제명] 줄), [과제명] 나누기
//       (이름 찾기, 모르는 머리와 머리 앞 글은 공통 글, [과제명](…) 줄은 남김, 머리 글 빼기, - 는 빈 글), 글에서 과제별 상태 만들기(공통 글은
//       맨 앞 과제 칸 앞), 처음 여는 주(일간 진행사항과 시간만, 고정 과제 빈 블록), 임시 저장 v3 와 v1/v2 읽기, 자유 입력 조립이 그대로.
//   (B) jsdom 브라우저: 설정 창의 주간 입력 방식(마우스, 키보드 ↓, Esc 는 창만 닫음), 고르면 바로 적용과 기억, 과제별 화면(목록, 과제 추가, 블록 머리,
//       머리 글(F21: 블록 머리 `+ 머리 글`, 세 칸 위 한 줄 칸, 쓰는 대로 저장, Enter 머묾, Esc 되돌림, × 비우고 닫기), 칸 ×(늘 보임), ✕, 회의내용), 미리보기의 미처리사항, 자유 입력으로 돌아오면 글 그대로, 임시 저장 v3.
//   (A) jsdom 근태 창: 처음 여는 주의 과제별 자동 채움(W8), 가져오기(기본 지난주, ‹ › 와 맨 위와 같은 주 고르기 달력(F10)은 편집 중인 주보다 앞선 주 전부, 달력은 한 번에 하나, 없음과 꺼짐, 자유 입력은 진행사항, 차주계획,
//       회의내용만 칸 끝에, 과제별은 [과제명]으로 나눠 과제마다, 없는 과제는 블록 더하기, 공통 글은 맨 앞 과제, 시간은 가져온 값으로 바꾸고 없으면 넣으며 나머지는 그대로(F20)), 보내기의 notendwork(과제별만), 완료한 주를 과제별로 다시 열기(나누기, 공통 글), DB 저장 알림의 미처리사항.
//   (A) 가져오기 출처(F12): 줄 왼쪽 `주간 보고 ▾` 글자 단추와 두 줄 메뉴(처음 주간 보고, 키보드, ✓, 계정별 기억, 바깥과 Esc, 달력과 한 번에 하나, 처리 중 꺼짐),
//       일간 보고는 편집 중인 주까지(기본 이번 주), 읽기 전용 폼(메모 맨 앞, 과제마다 같은 줄은 한 번이고 머리 줄은 남김, 시간 합계), 진행사항과 시간 넣기(자유 입력, 과제별, F20), 없음과 꺼짐.
//   (M) 변이: 자유 입력에도 미처리사항을 실으면, 빈 진행 - 를 빼면, 공통 글을 버리면(다시 열기, 가져오기), 자유 입력 가져오기가 미처리사항을 넣으면,
//       가져오기 달력이 편집 중인 주를 받으면, 일간 보고 모으기가 같은 줄을 거르지 않으면, 가져온 시간을 더하면(F20), 머리 글 Esc 가 되돌리지 않으면(F21) 같은 검사가 잡는다.
// ★ 회사 사이트에는 아무것도 보내지 않는다. 과제, 사람 이름은 가짜다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM, readText } from './harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}

// ══ (S) 정적 ══════════════════════════════════════════════════════════
//  입력 방식(W2)은 근태 보고 설정 창(docs/ATTEND-SETTINGS.md)의 주간 항목이다. 창 자체는 attend-settings.test.mjs 가 지킨다.
test('(S) 설정 톱니는 [프리셋] 옆(작성 보조 도구 줄 바로 뒤, 머리 끝)이고 근태 보고 설정 창을 연다, 입력 방식은 그 창의 주간 항목 두 선택지, 아이콘은 Lucide settings, 기억은 계정별', () => {
  const h0 = app.indexOf('<div class="at-ed aw-ed hidden" id="awEd"'), h1 = app.indexOf('<div class="at-ed-body" id="awBody">', h0);
  const head = app.slice(h0, h1);
  assert.ok(/<span class="wa-tools" data-watools="w"><\/span>\s*<!--[^>]*-->\s*<button type="button" class="btn sm wa-b ats-b" id="awGear" title="설정" aria-label="설정" aria-haspopup="dialog" aria-controls="atsModal"><\/button>\s*<\/div>\s*$/.test(head), '톱니 단추가 작성 보조 도구 줄 바로 뒤(머리 끝)가 아니거나 [프리셋]과 같은 단추 모양이 아니다');
  assert.ok(!app.includes('awGearMenu') && !app.includes('data-awform') && !app.includes('aw-gear-w'), '옛 톱니 메뉴가 남아 있다');
  assert.ok(app.includes("  { key: 'weekly.form', tab: 'weekly', label: '입력 방식', options: [['free', '자유 입력'], ['blk', '과제별']], def: 'free', store: 'local' },"), '설정 항목에 주간 입력 방식(자유 입력, 과제별, 처음 자유 입력)이 없다');
  assert.ok(app.includes('settings: svgIc(\'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18'), 'ICON.settings 가 Lucide settings 경로가 아니다');
  assert.ok(app.includes("const AW_FORM_PREFIX = 'tc_awForm:';") && app.includes("const AW_HEAD_PREFIX = 'tc_awHead:';"), '옛 입력 방식(옮겨 담기), 머리 글 기억 키가 다르다');
  //  계정은 설정과 고정 과제가 같이 쓰는 atPrefWho 하나(docs/ATTEND-SETTINGS.md 7.3). atsGet, atsSet 이 who 없이 그것을 쓴다
  assert.ok(app.includes("function awFormLoad(){ return atsGet('weekly.form') === 'blk' ? 'blk' : 'free'; }")
    && app.includes("function awFormSave(f){ atsSet('weekly.form', f === 'blk' ? 'blk' : 'free'); }")
    && app.includes('function atsWho(){ return atPrefWho(); }'), '입력 방식 기억이 설정(계정별 atPrefWho)을 거치지 않는다');
});
test('(S) 가져오기(W7): 주 칸(‹ 가운데 ›), 그 주 보고 폼(읽기만), 바닥 [전체 가져오기] 하나(화살표 없음). 출처 세그, 칸별 넣기, 주 목록 팝업, 옛 단추와 안내 글이 없다', () => {
  const p0 = app.indexOf('<div class="at-panel-in hidden" id="awImp"'), p1 = app.indexOf('</aside>', p0);
  const imp = app.slice(p0, p1);
  assert.ok(/id="awImPrev"[\s\S]*<span class="aw-wpick" data-wp="imp"><button type="button" class="btn sm" id="awImWkBtn" aria-haspopup="dialog" aria-expanded="false" aria-controls="awImCal"[^>]*><span id="awImWk"><\/span> ▾<\/button>\s*<div class="aw-wcal aw-wcal-fx hidden" id="awImCal" role="dialog" aria-label="주 고르기"><\/div><\/span>[\s\S]*id="awImNext"/.test(imp),
    '주 칸이 ‹ [기간 ▾] › 가 아니다(맨 위와 같은 기간 단추와 주 고르기 달력, F10)');
  assert.ok(app.includes('.aw-im-wk #awImWkBtn{min-width:118px;'), '주 칸 폭이 고정이 아니다(주를 바꾸면 출렁인다)');
  //  공용 부품(F10): 달력 그리기는 한 곳(awWpRender)뿐이고 맨 위와 가져오기가 같이 쓴다
  assert.strictEqual(app.split('<table class="cal-pk">').length - 1, 1, '주 고르기 달력 그리기가 두 곳 이상이다');
  assert.ok(/function awCalRender\(\)\{ awWpRender\(awWp\('head'\)\); \}/.test(app) && /key: 'imp', st: AWE\.im\.cal, btn: 'awImWkBtn', box: 'awImCal'/.test(app), '맨 위와 가져오기가 같은 주 고르기 부품을 쓰지 않는다');
  assert.ok(!/addDays\(def, -49\)/.test(app), '가져오기의 7주 전 하한이 남아 있다');
  assert.ok(imp.includes('<div class="nf hidden" id="awImNf"></div>'), '그 주 보고를 미리보기와 같은 폼(.nf)으로 그릴 자리가 없다');
  assert.ok(/<div class="at-none" id="awImNone">없음<\/div>/.test(imp), '보고가 없을 때 없음 한 줄이 아니다');
  assert.deepStrictEqual([...imp.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]), ['‹', '›', '전체 가져오기'], '가져오기의 단추가 ‹ › 와 전체 가져오기 하나가 아니다');
  assert.ok(imp.includes('<div class="at-panel-foot hidden" id="awImFoot">\n            <button type="button" class="btn primary sm" id="awImAll" disabled>전체 가져오기</button>'), '바닥에 주 단추(primary) 하나가 아니다');
  //  출처(F12): 줄 왼쪽 굵은 글자 단추와 두 줄 메뉴(설정 메뉴와 같은 at-menu, menuitemradio, ✓), 기억 키는 계정별
  assert.ok(/<div class="at-row aw-im-row">\s*<span class="aw-ims-w"><button type="button" class="aw-ims" id="awImSrc" aria-haspopup="menu" aria-expanded="false" aria-controls="awImSrcMenu"><span id="awImSrcT">주간 보고<\/span> ▾<\/button>/.test(imp),
    '출처 글자 단추가 가져오기 줄 맨 왼쪽이 아니다');
  assert.ok(imp.indexOf('id="awImSrc"') < imp.indexOf('id="awImPrev"'), '출처 단추가 주 칸 왼쪽이 아니다');
  assert.deepStrictEqual([...imp.matchAll(/class="at-mi" role="menuitemradio" data-awimsrc="(\w+)"[^>]*><span class="aw-gm-ck" aria-hidden="true">✓<\/span>([^<]+)<\/button>/g)].map((m) => [m[1], m[2]]),
    [['weekly', '주간 보고'], ['daily', '일간 보고']], '출처 메뉴가 주간 보고, 일간 보고 두 줄이 아니다');
  assert.ok(imp.includes('<div class="at-menu aw-gm aw-ims-m hidden" id="awImSrcMenu" role="menu"'), '출처 메뉴가 설정 메뉴와 같은 부품(at-menu aw-gm)이 아니다');
  assert.ok(app.includes("const AW_IMSRC_PREFIX = 'tc_awImSrc:';") && /function awImSrcLoad\(\)\{\n  const k = AW_IMSRC_PREFIX \+ awWho\(\);/.test(app), '출처 기억이 계정별(tc_awImSrc:<계정>)이 아니다');
  assert.ok(/\.aw-im-wk\{[^}]*flex:none;margin-left:auto\}/.test(app) && /\.aw-ims-w\{[^}]*flex:0 1 auto;min-width:0\}/.test(app) && /\.aw-ims\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/.test(app),
    '좁은 패널에서 출처 글자가 줄 바꿈 없이 줄어들고 주 칸이 오른쪽에 붙지 않는다');
  for (const gone of ['data-awsrc', 'data-awins', 'awImpFoot', 'awImWkMenu', 'awImWkOpen', 'awImWkShown', 'awImSetSrc', 'awImContent', 'awImInsert', 'data-awimwk', 'aw-wkm', 'aw-ibtn', 'id="awImpDaily"', 'id="awImpPlan"', 'awImpMsg'])
    assert.ok(!app.includes(gone), '지운 가져오기 부품이 남아 있다: ' + gone);
  //  미리보기와 가져오기는 같은 폼 그리기(awNfHtml)를 쓴다
  assert.ok(/function awPvRender\(\)\{[\s\S]*?box\.innerHTML = awNfHtml\(/.test(app) && /html = awNfHtml\(im\.mon,/.test(app), '가져오기가 미리보기와 같은 폼 그리기를 쓰지 않는다');
  const e0 = app.indexOf('<div class="at-ed aw-ed hidden" id="awEd"');
  const ed = app.slice(e0, app.indexOf('</section>', e0));
  assert.ok(!/placeholder=/.test(ed.replace('placeholder="과제 검색"', '')), '주간 편집 화면에 새 안내 글(placeholder)이 있다');
});
test('(S) 위젯 주간 전송은 미처리사항(notendwork)을 실린 요청에만 붙이고, 보내기 조립은 과제별일 때만 싣는다(W11)', () => {
  const a = app.indexOf('const WidgetPlatform = {'), b = app.indexOf('const BrowserPlatform = {', a);
  assert.ok(/typeof p\.fields\.notendwork === 'string' \? \{ notendwork: p\.fields\.notendwork \} : \{\}/.test(app.slice(a, b)), 'notendwork 를 실린 요청에만 붙이지 않는다');
  const s = app.slice(app.indexOf('function awBuildSubmit(){'), app.indexOf('function awSubmitBlocked(){'));
  //  0.30.0 검토 P2-2: 빈 미처리사항은 싣지 않는다(인트라넷에서 손으로 쓴 칸을 빈 글로 덮지 않게)
  assert.ok(s.includes("if(typeof c.notendwork === 'string' && c.notendwork.trim()) fields.notendwork = reportEditedBodyOut(c.notendwork, '&nbsp;');"), '보내기가 미처리사항을 과제별이고 글이 있을 때만 싣지 않는다');
});
test('(S) DB 구조 24 이상: 정본 cal_report_weekly 의 meeting 바로 뒤에 notendwork MEDIUMTEXT NULL, 시드, DbGate, 데모가 24 이상의 같은 번호', () => {
  const canon = readText(join(ROOT, 'db', 'deploy', 'schema-calendar.sql'));
  const i = canon.indexOf('CREATE TABLE cal_report_weekly (');
  const body = canon.slice(i, canon.indexOf(') ENGINE=', i));
  assert.ok(/\n  meeting      MEDIUMTEXT        NULL,[^\n]*\n  notendwork   MEDIUMTEXT        NULL,[^\n]*\n  composed_at /.test(body), '정본의 미처리사항 칸이 meeting 바로 뒤 MEDIUMTEXT NULL 이 아니다');
  //  2026-12-04 알림 종(docs/NOTIFY-BELL.md)으로 구조가 25 가 됐다. 이 칸은 24 에서 들어왔으므로 24 이상이고 네 곳이 같은 번호인지만 본다.
  const seed = /VALUES \('db_structure_version', '(\d+)', UTC_TIMESTAMP\(3\)\)/.exec(canon);
  assert.ok(seed && Number(seed[1]) >= 24, '정본 시드가 24 이상이 아니다');
  const v = seed[1];
  assert.ok(new RegExp(`public const int AppStructureVersion = ${v};`).test(readText(join(ROOT, 'widget', 'DbGate.cs'))), `DbGate.AppStructureVersion 이 정본 시드(${v})와 다르다`);
  assert.ok(readText(join(ROOT, 'db', 'demo', 'build-demo-sql.mjs')).includes(`export const SCHEMA_VERSION = '${v}';`) && readText(join(ROOT, 'db', 'demo', 'demo-db.ps1')).includes(`$SCHEMA_VERSION = "${v}"`), `데모 스크립트 구조 번호가 정본 시드(${v})와 다르다`);
});

// ══ jsdom ═════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('weekly-blocks: jsdom 미설치, 과제별 입력 화면 실행 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  function boot(src, url, host) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posted.push(o || { raw: String(m) }); }, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;
        win.__closeCalls = 0; win.__realClose = win.close;
        win.close = function () { win.__closeCalls++; };
      },
    });
    const w = dom.window;
    return { w, doc: w.document, posted, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), close: () => { try { w.__realClose.call(w); } catch (_) {} } };
  }
  const stubHost = (X, rep) => X.ev(`window.__calls = []; window.__rep = ${rep || '{}'};
    hostRequest = function(cmd, p){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
      var r = __rep[cmd]; if(typeof r === 'function') r = r(p);
      return Promise.resolve(r === undefined ? { ok:false, error:'시험: 회신 없음' } : JSON.parse(JSON.stringify(r))); };`);
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event('input', { bubbles: true })); };
  const shown = (X, sel) => { const e = X.$(sel); return !!e && !e.classList.contains('hidden'); };
  const key = (X, el, k) => el.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const mdown = (X, el) => el.dispatchEvent(new X.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  const clearAll = (X) => X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && /^tc_(attWDraft|attDraft|attKind|awForm|attSet|awHead|attPin|awImSrc):/.test(k + ':')) localStorage.removeItem(k); } })()");

  const CA = '2026-07-01T00:00:00.000Z';
  const CATS = [
    { id: 'c-a', name: '알파', color: '#3e5be0', desc: '', createdAt: CA },
    { id: 'c-b', name: '베타', color: '#2e9e6b', desc: '', createdAt: CA },
    { id: 'c-c', name: '감마', color: '#d97706', desc: '', createdAt: CA },
    { id: 'c-d', name: '휴가', color: '#5b6b7d', desc: '', createdAt: CA },
  ];
  const PROJ = CATS.map((c) => ({ key: c.id, name: c.name, color: c.color }));
  const stateFor = () => ({ categories: CATS, entries: [], todos: [], rooms: [], attendance: {}, taskHours: {}, reportMarker: '-', reportMarkerCustom: '', reportIndent: 2 });
  const MON = '2026-10-26', SAT = '2026-10-31', LASTMON = '2026-10-19';
  function bootBrowser(src) {
    const X = boot(src || app, 'https://tcapp.local/', false);
    X.ev('state = ' + JSON.stringify(stateFor()) + ';');
    clearAll(X);
    return X;
  }
  function openWeekB(X, mon) { X.ev("localStorage.setItem('tc_attKind', 'week'); pcSetTab('attend')"); X.ev(`awOpen(${JSON.stringify(mon || MON)})`); }
  const blkNames = (X) => X.evJSON('AWE.blk ? AWE.blk.tasks.map(function(t){ return t.name; }) : null');
  const rowsText = (X) => X.evJSON("[].map.call(document.querySelectorAll('#awPaRows [data-awpick]'), function(b){ return [b.querySelector('.cat-nm').textContent, b.querySelector('small').textContent, b.getAttribute('aria-pressed')]; })");
  const nfBox = (X, k) => X.$(`#awNf .nf-box[data-nf="${k}"]`).textContent;
  //  입력 방식 바꾸기(근태 보고 설정 창을 톱니로 열고 주간 입력 방식 선택지를 실제로 누른 뒤 창을 닫는다)
  const pickForm = (X, f) => { X.$('#awGear').click(); X.$('#atsPane [data-atskey="weekly.form"][data-atsval="' + f + '"]').click(); X.ev("closeModal('#atsModal')"); };
  const toBlk = (X) => pickForm(X, 'blk');
  //  보임 = 자기와 조상 어디에도 .hidden 이 없다
  const visible = (X, sel) => { let e = X.$(sel); if (!e) return false; for (; e; e = e.parentElement) if (e.classList && e.classList.contains('hidden')) return false; return true; };
  //  편집 머리 한 줄(docs/FEEDBACK-1126.md F8, W12): 기간 단추, 제목, [전체 초기화]는 두 입력 방식 모두 머리에 보인다(과제별 [전체 초기화]는 F9, 2026-11-26).
  //  과제별에서도 달 걸친 주(11/30~12/5)를 고른 달 달력 기준으로 제목을 정한다
  function headCheck(X) {
    const H = X.$('#awEd .at-ed-head');
    assert.ok(!X.$('.aw-meta'), '아래 기간, 제목 줄(.aw-meta)이 남아 있다');
    for (const id of ['awWeekBtn', 'awWCal', 'awSubj', 'awReset']) assert.ok(H.contains(X.$('#' + id)), '#' + id + ' 이 편집 머리에 있지 않다');
    assert.ok(visible(X, '#awWeekBtn') && visible(X, '#awSubj') && visible(X, '#awReset'), '자유 입력 머리에 기간, 제목, 전체 초기화가 보이지 않는다');
    toBlk(X);
    assert.strictEqual(X.ev('AWE.form'), 'blk');
    assert.ok(visible(X, '#awWeekBtn') && visible(X, '#awSubj') && visible(X, '#awPrev') && visible(X, '#awNext'), '과제별에서 기간 단추나 제목이 숨었다');
    assert.ok(visible(X, '#awReset'), '과제별에서 전체 초기화가 숨었다');
    X.$('#awWeekBtn').click();
    assert.ok(visible(X, '#awWCal'), '과제별에서 주 고르기 달력이 열리지 않는다');
    assert.strictEqual(X.$('#awWCal .aw-cmh b').textContent, '2026년 11월');
    X.$('#awWCal tr[data-awpick="2026-11-30"]').click();
    assert.deepStrictEqual([X.ev('AWE.mon'), X.ev('AWE.subj'), X.$('#awSubj').value], ['2026-11-30', '11월 다섯째주', '11월 다섯째주'], '11월 달력에서 고른 걸친 주가 11월 다섯째주가 아니다');
    X.$('#awWeekBtn').click(); X.$('#awWCal [data-awcm="1"]').click();
    assert.strictEqual(X.$('#awWCal .aw-cmh b').textContent, '2026년 12월');
    X.$('#awWCal tr[data-awpick="2026-11-30"]').click();
    assert.deepStrictEqual([X.ev('AWE.mon'), X.$('#awSubj').value, X.$('#awTitle').textContent], ['2026-11-30', '12월 첫째주', '12월 첫째주 (11/30~12/5)'], '12월 달력에서 고른 걸친 주가 12월 첫째주가 아니다');
    assert.strictEqual(X.$('#awWeekBtn').textContent, '2026-11-30 ~ 2026-12-05 ▾');
    pickForm(X, 'free');
    assert.ok(visible(X, '#awReset') && visible(X, '#awWeekBtn'), '자유 입력으로 돌아와도 전체 초기화가 숨어 있다');
  }
  //  과제별 [전체 초기화](F9): 과제 블록(시간 포함)을 모두 빼고 회의내용을 비운다. 자유 입력 글과 머리 글은 그대로, 비면 단추가 꺼진다
  function blkResetCheck(X) {
    X.ev("AWE.prog = '자유 글 보존'");
    toBlk(X);
    addTask(X, '알파'); addTask(X, '베타'); X.$('#awAddDone').click();
    X.ev("AWE.blk.tasks[0].prog = '- 글'; AWE.blk.tasks[0].hours = 3; AWE.meet = '- 회의'; awOnEdit()");
    const b = X.$('#awReset');
    assert.ok(b && !b.disabled, '과제별에서 전체 초기화가 꺼져 있다');
    b.click();
    assert.deepStrictEqual([X.ev('AWE.blk.tasks.length'), X.ev('AWE.meet'), X.ev('AWE.prog')], [0, '', '자유 글 보존'], '과제별 전체 초기화가 블록과 회의내용만 비우지 않았다');
    assert.strictEqual(X.$('#awPaRows [data-awpick]'), null, '목록에 과제 줄이 남았다');
    assert.ok(X.$('#awReset').disabled, '빈 뒤에도 전체 초기화가 켜져 있다');
    assert.ok(!X.$('#confirmModal') || X.$('#confirmModal').classList.contains('hidden'), '확인 창이 떴다');
  }
  const addTask = (X, name) => { if (X.$('#awAddMenu').classList.contains('hidden')) X.$('#awPa [data-awadd="blk"]').click(); X.$(`#awAddList [data-awaddname="${name}"]`).click(); };

  // ── (U) 순수 ────────────────────────────────────────────────────────
  test('(U) 과제별 조립: 진행사항은 머리 글 + [과제명] + 글(비면 -), 0시간 빈 과제는 빠지고, 미처리사항과 차주계획은 글이 있는 과제만. 과제투입시간은 들어간 과제', () => {
    const X = bootBrowser();
    try {
      const blk = { tasks: [
        { catUid: 'c-a', name: '알파', prog: '\n- 설계 검토  \n', todo: '- 장비 반납 일정 미정', plan: '- 시험 준비', hours: 12 },
        { catUid: 'c-b', name: '베타', prog: '', todo: '', plan: '- 보고서 정리', hours: 8 },
        { catUid: 'c-c', name: '감마', prog: '', todo: '', plan: '', hours: 0 },   // 고정 과제의 빈 블록: 빠진다
        { catUid: 'c-d', name: '휴가', prog: "[휴가](~'26/12)\n- 연차", todo: '', plan: '', hours: 0 },   // 시간은 없지만 글이 있다. [과제명](…) 줄이 이미 있으면 머리를 또 붙이지 않는다
      ] };
      const c = X.evJSON(`awCompose({ form: 'blk', blk: ${JSON.stringify(blk)}, heads: { 'c-a': '> 담당: 가상 인원' }, meet: '- 주간회의\\n' })`);
      assert.strictEqual(c.endwork, "> 담당: 가상 인원\n[알파]\n- 설계 검토\n\n[베타]\n-\n\n[휴가](~'26/12)\n- 연차");
      assert.strictEqual(c.notendwork, '[알파]\n- 장비 반납 일정 미정');
      assert.strictEqual(c.planwork, '[알파]\n- 시험 준비\n\n[베타]\n- 보고서 정리');
      assert.strictEqual(c.content, '[알파] : 12\n[베타] : 8\n[휴가] : 0\n-----\n합계 : 20');
      assert.strictEqual(c.resultwork, '- 주간회의');
      assert.deepStrictEqual(X.evJSON(`awHoursOf({ form: 'blk', blk: ${JSON.stringify(blk)} })`), { hrs: ['알파', '베타', '휴가'], hours: { '알파': 12, '베타': 8, '휴가': 0 } });
      //  자유 입력 조립은 그대로(미처리사항 없음)
      const f = X.evJSON(`awCompose({ form: 'free', blk: ${JSON.stringify(blk)}, prog: '[알파]\\n- 글', plan: '', hrs: ['알파'], hours: { '알파': 3 }, meet: '' })`);
      assert.deepStrictEqual(f, { content: '[알파] : 3\n-----\n합계 : 3', endwork: '[알파]\n- 글', planwork: '', resultwork: '' }, '자유 입력 조립이 바뀌었거나 미처리사항이 실렸다');
      assert.strictEqual(X.ev('awProblems(awHoursOf({ form: "blk", blk: { tasks: [{ name: "감마", prog: "", todo: "", plan: "", hours: 0 }] } })).noHours'), true, '조립에 드는 과제가 없는데 막지 않는다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('(U) [과제명] 나누기(W10): 이름으로 찾고, 머리 앞 글과 모르는 머리 아래 글은 공통 글, [과제명](…) 줄은 남기고, 머리 글은 빼고, - 는 빈 글', () => {
    const X = bootBrowser();
    try {
      const text = "공통 머리\n> 담당: 가상 인원\n[알파](~'28/03)\n◈ 구현\n- 설계\n\n[베타]\n-\n\n[모름]\n- 무엇\n\n[알파]\n- 두 번째";
      const r = X.evJSON(`(function(){ var s = awSplitByTask(${JSON.stringify(text)}, ['알파', '베타', '감마'], { '알파': '> 담당: 가상 인원' }); return { common: s.common, parts: Array.from(s.parts.entries()) }; })()`);
      assert.strictEqual(r.common, '공통 머리\n[모름]\n- 무엇', '머리 앞 글과 모르는 머리 아래 글이 공통 글로 모이지 않았다(또는 머리 글이 남았다)');
      assert.deepStrictEqual(r.parts, [['알파', "[알파](~'28/03)\n◈ 구현\n- 설계\n\n- 두 번째"], ['베타', '']]);
      //  글에서 과제별 상태: 과제 = 시간 목록 + 글에서 찾은 과제(캘린더 순서), 공통 글은 그 칸의 맨 앞 과제 글 앞
      const b = X.evJSON(`awBlkFromTexts({ prog: '앞 글\\n[베타]\\n- 회신', todo: '[알파]\\n- 못 한 일', plan: '[모름]\\n- 계획', hrs: ['감마'], hours: { '감마': 3 } }, ${JSON.stringify(PROJ)}, {})`);
      assert.deepStrictEqual(b.tasks.map((t) => [t.name, t.catUid, t.prog, t.todo, t.plan, t.hours]), [
        ['알파', 'c-a', '앞 글', '- 못 한 일', '[모름]\n- 계획', 0],
        ['베타', 'c-b', '- 회신', '', '', 0],
        ['감마', 'c-c', '', '', '', 3],
      ], '공통 글을 맨 앞 과제 칸 앞에 두지 않았거나 과제 순서, 시간이 다르다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('(U) 처음 여는 주(W8): 일간 보고로 진행사항과 시간만, 미처리사항과 차주계획은 비우고, 고정 과제는 빈 0시간 블록', () => {
    const X = bootBrowser();
    try {
      const rows = [{ date: '2026-10-27', content: '[알파] : 4\n- 연동 시험\n\n[휴가] : 2' }];
      const b = X.evJSON(`awBlkFromDaily(${JSON.stringify(rows)}, ${JSON.stringify(PROJ)}, ${JSON.stringify(PROJ)}, new Set(['c-c']))`);
      assert.deepStrictEqual(b.tasks.map((t) => [t.name, t.prog, t.todo, t.plan, t.hours]), [['알파', '- 연동 시험', '', '', 4], ['감마', '', '', '', 0], ['휴가', '', '', '', 2]]);
      assert.strictEqual(X.ev("awJoinText('- 앞\\n\\n', '- 뒤')"), '- 앞\n- 뒤');
      assert.strictEqual(X.ev("awJoinText('  ', '- 뒤')"), '- 뒤');
    } finally { X.close(); }
  });
  test('(U) 임시 저장 v3: 입력 방식과 과제별 상태를 읽고, v2 는 자유 입력(blk 없음)으로 읽는다', () => {
    const X = bootBrowser();
    try {
      const v3 = X.evJSON(`awDraftNorm({ v: 3, form: 'blk', prog: 'p', plan: '', hrs: [], hours: {}, meet: 'm', blk: { tasks: [{ name: '알파', prog: '- a', todo: 7, plan: '', hours: '2' }, { name: '' }, { name: '알파' }] } })`);
      assert.deepStrictEqual([v3.v, v3.form, v3.meet, v3.blk], [3, 'blk', 'm', { tasks: [{ catUid: '', name: '알파', prog: '- a', todo: '', plan: '', hours: 2 }] }], 'v3 과제별 상태를 바르게 읽지 않았다(빈 이름, 같은 이름, 글이 아닌 값)');
      const v2 = X.evJSON(`awDraftNorm({ v: 2, form: 'blk', prog: 'p', plan: 'q', hrs: ['알파'], hours: { '알파': 1 }, meet: '' })`);
      assert.deepStrictEqual([v2.v, v2.form, v2.blk, v2.prog, v2.hrs], [3, 'free', null, 'p', ['알파']], 'v2 를 자유 입력으로 읽지 않았다');
      assert.strictEqual(X.ev('awDraftNorm({ v: 4 })'), null);
    } finally { X.close(); }
  });

  // ── (B) 브라우저 ────────────────────────────────────────────────────
  test('(B) 설정 창(근태 보고 설정)의 주간 입력 방식: 톱니가 주간 분류를 고른 채 열고(지금 방식에 표시, 분류에 초점), ↓ 로 옮기면 바로 적용하고 기억, 바깥 누르기와 Esc 는 창만 닫는다', async () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      const g = X.$('#awGear'), ov = X.$('#atsModal');
      assert.ok(g.querySelector('svg.ic'), '톱니 아이콘이 없다');
      assert.strictEqual(X.ev('AWE.form'), 'free', '처음 기본이 자유 입력이 아니다');
      assert.ok(shown(X, '#awScroll') && !shown(X, '#awPa'), '자유 입력 화면이 아니다');
      //  마우스: 열기, 표시, 바깥(배경) 누르기
      g.click(); await tick();
      assert.ok(shown(X, '#atsModal'), '톱니를 눌러도 설정 창이 열리지 않는다');
      assert.strictEqual(X.$('#atsTabs .ats-t.on').dataset.atstab, 'weekly', '주간에서 열었는데 주간 분류가 아니다');
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atsPane [data-atskey=\"weekly.form\"]'), function(b){ return [b.textContent, b.getAttribute('aria-checked')]; })"), [['자유 입력', 'true'], ['과제별', 'false']]);
      assert.strictEqual(X.doc.activeElement, X.$('#atsTabs .ats-t.on'), '열면 고른 분류에 초점이 가지 않는다');
      ov.dispatchEvent(new X.w.MouseEvent('click', { bubbles: true }));
      await tick(200);
      assert.ok(!shown(X, '#atsModal') && X.ev('ATT.screen') === 'wedit', '바깥을 눌러도 창이 닫히지 않거나 편집 화면이 닫혔다');
      //  키보드: 지금 선택지에서 ↓ 면 다음 선택지를 고르고 바로 적용
      g.click(); await tick();
      const free = X.$('#atsPane [data-atsval="free"]'); free.focus();
      key(X, free, 'ArrowDown');
      assert.strictEqual(X.ev('AWE.form'), 'blk', '↓ 로 과제별을 고르지 않았다');
      assert.strictEqual(X.doc.activeElement, X.$('#atsPane [data-atsval="blk"]'), '고른 선택지에 초점이 남지 않는다');
      assert.strictEqual(X.$('#atsPane [data-atsval="blk"]').getAttribute('aria-checked'), 'true');
      assert.deepStrictEqual(JSON.parse(X.ev("localStorage.getItem('tc_attSet:me')")), { v: 1, values: { 'weekly.form': 'blk' } }, '계정별 설정에 기억하지 않았다');
      assert.ok(!shown(X, '#awScroll') && shown(X, '#awReset') && shown(X, '#awPa') && shown(X, '#awPSum'), '과제별 화면으로 바뀌지 않았다');
      assert.ok(X.$('#awImAll') && !X.$('[data-awins]'), '과제별에도 가져오기는 [← 전체 가져오기] 하나다');
      //  탭 자리는 그대로(W6)
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awPanel [data-awtab]'), function(b){ return b.textContent; })"), ['미리보기', '가져오기']);
      //  Esc 는 창만 닫는다(편집 화면은 그대로). 닫으면 초점은 톱니로(연 자리)
      assert.strictEqual(X.ev("_modalStack[_modalStack.length - 1].opener === document.getElementById('awGear')"), true, '닫으면 돌아갈 자리가 톱니가 아니다');
      X.doc.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await tick(200);
      assert.ok(!shown(X, '#atsModal') && X.ev('ATT.screen') === 'wedit', 'Esc 가 창만 닫지 않는다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('(B) 머리 한 줄(F8, W12): 기간 단추, 주 고르기 달력, 제목이 머리에 있고 과제별에도 보인다. [전체 초기화]도 두 방식 모두 보이고, 과제별에서도 걸친 주는 고른 달 기준 제목', () => {
    const X = bootBrowser();
    try {
      openWeekB(X, '2026-11-23');
      headCheck(X);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('(B) 과제별 화면: 과제 추가(체크 목록), 목록 줄의 시간과 고르기, 블록 머리(핀, 시간, ✕, 비우기 없음), 칸 × 늘 보임, 세 칸과 미리보기(미처리사항), 회의내용, 자유 입력은 그대로', () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      input(X, '#awProg', '[알파]\n- 자유 글');
      toBlk(X);
      //  자유 글을 [과제명]으로 나눠 과제별 상태를 처음 만든다
      assert.deepStrictEqual(blkNames(X), ['알파']);
      assert.strictEqual(X.$('#awPaEd textarea[data-awf="prog"]').value, '- 자유 글');
      addTask(X, '베타');
      assert.deepStrictEqual(blkNames(X), ['알파', '베타'], '과제 추가가 캘린더 순서로 넣지 않는다');
      assert.ok(shown(X, '#awAddMenu') && X.$('#awAddMenu').classList.contains('aw-fixed'), '과제 추가 목록이 열려 있지 않거나 화면 기준이 아니다');
      X.$('#awAddDone').click();
      //  목록: 색 점, 이름, n시간. 고르면 가운데 블록이 바뀐다
      X.$('#awPaRows [data-awpick="베타"]').click();
      assert.deepStrictEqual(rowsText(X), [['알파', '0시간', 'false'], ['베타', '0시간', 'true']]);
      assert.strictEqual(X.$('#awPaEd .at-bh .at-bn').textContent, '베타');
      assert.ok(X.$('#awPaEd .at-bh button.at-pin[data-pin="c-b"]') && X.$('#awPaEd .at-bh [data-awbx]'), '블록 머리에 핀, ✕ 가 없다');
      //  11/26: 비우기 단추는 없앴고(머리가 지저분), 칸 × 는 마우스를 올리지 않아도 늘 보인다
      assert.ok(!X.$('#awPaEd [data-awempty]') && !X.$('#awPaEd .aw-bclr'), '비우기 단추가 남았다');
      assert.ok(!/.aw-fxs*{[^}]*visibilitys*:s*hidden/.test(X.w.document.documentElement.innerHTML), '칸 × 를 숨기는 규칙이 남았다');
      assert.strictEqual(X.$('#awPaEd [data-awclr]').hidden, false);
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#awPaEd .aw-wf-h .at-lb'), function(e){ return e.textContent; })"), ['진행사항', '미처리사항', '차주계획']);
      input(X, '#awPaEd input[data-awbh]', '6.5');
      X.$('#awPaEd input[data-awbh]').dispatchEvent(new X.w.FocusEvent('focusout', { bubbles: true }));
      input(X, '#awPaEd textarea[data-awf="prog"]', '- 회신');
      input(X, '#awPaEd textarea[data-awf="todo"]', '- 장비 반납 미정');
      input(X, '#awPaEd textarea[data-awf="plan"]', '- 보고서 정리');
      assert.deepStrictEqual(rowsText(X)[1], ['베타', '6.5시간', 'true']);
      assert.strictEqual(X.$('#awPSum').textContent, '합계 6.5시간');
      X.ev('awPvRender()');
      assert.strictEqual(nfBox(X, '미처리사항'), '[베타]\n- 장비 반납 미정', '미리보기 미처리사항 칸이 비었다');
      assert.strictEqual(nfBox(X, '진행사항'), '[알파]\n- 자유 글\n\n[베타]\n- 회신');
      //  칸 × 는 그 칸만(시간은 그대로)
      X.$('#awPaEd [data-awclr="plan"]').click();
      assert.deepStrictEqual(X.evJSON("[AWE.blk.tasks[1].plan, AWE.blk.tasks[1].todo]"), ['', '- 장비 반납 미정']);
      X.$('#awPaEd [data-awclr="todo"]').click();
      X.$('#awPaEd [data-awclr="prog"]').click();
      assert.deepStrictEqual(X.evJSON("AWE.blk.tasks[1]"), { catUid: 'c-b', name: '베타', prog: '', todo: '', plan: '', hours: 6.5 }, '칸 × 가 그 칸만 비우지 않았다');
      assert.ok(!X.$('#confirmModal') || X.$('#confirmModal').classList.contains('hidden'), '확인 창이 떴다');
      //  회의내용: 공통 한 칸(자유 입력과 같은 값)
      X.$('#awPaMeet').click();
      assert.strictEqual(X.$('#awPaMeet').getAttribute('aria-pressed'), 'true');
      input(X, '#awPaEd textarea[data-awmeet]', '- 주간회의');
      assert.strictEqual(X.ev('AWE.meet'), '- 주간회의');
      //  ✕ 는 과제를 뺀다
      X.$('#awPaRows [data-awpick="베타"]').click();
      X.$('#awPaEd [data-awbx]').click();
      assert.deepStrictEqual(blkNames(X), ['알파']);
      //  자유 입력으로 돌아오면 자유 입력 글 그대로, 회의내용은 같이 쓴다
      pickForm(X, 'free');
      assert.ok(shown(X, '#awScroll') && !shown(X, '#awPa'));
      assert.deepStrictEqual([X.$('#awProg').value, X.$('#awMeet').value], ['[알파]\n- 자유 글', '- 주간회의']);
      assert.ok(X.$('#awImAll') && !X.$('[data-awins]'), '자유 입력에도 가져오기는 [← 전체 가져오기] 하나다');
      X.ev('awPvRender()');
      assert.strictEqual(nfBox(X, '미처리사항'), '', '자유 입력 미리보기에 미처리사항이 있다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  //  머리 글(W4, F21): 빈 머리 글 줄은 없고 블록 머리 오른쪽(핀 앞)에 `+ 머리 글` 글자 단추. 누르면 세 칸 위에 같은 모양(라벨, ×)의 한 줄 칸과 커서,
  //    쓰는 대로 저장(Enter 는 칸에 머묾), Esc 는 들어올 때 값으로, × 는 비우고 닫기. 머리 글이 있으면 열 때 칸이 보이고 단추는 숨는다. 저장 키와 조립은 그대로
  async function headTextCheck(X) {
    X.ev("localStorage.setItem('tc_awForm:me', 'blk')");
    openWeekB(X);
    assert.strictEqual(X.ev('AWE.form'), 'blk', '기억한 입력 방식으로 열지 않았다');
    addTask(X, '알파'); X.$('#awAddDone').click();
    const hb = () => X.$('#awPaEd .at-bh [data-awhead]'), fld = () => X.$('#awPaEd .aw-wf.aw-hdf'), inp = () => X.$('#awPaEd input.aw-hd-i[data-awhd]');
    assert.ok(!X.$('#awPaEd .aw-hd') && !X.$('.aw-hd-b'), '빈 머리 글 줄(.aw-hd)이 남았다');
    assert.ok(hb() && hb().classList.contains('at-lnk') && hb().textContent === '+ 머리 글' && !hb().hidden, '블록 머리에 + 머리 글 글자 단추가 없다');
    assert.strictEqual(hb().parentElement, X.$('#awPaEd .at-bhr'), '+ 머리 글 단추가 블록 머리 오른쪽 묶음에 있지 않다');
    assert.strictEqual(hb().nextElementSibling, X.$('#awPaEd .at-bhr button.at-pin'), '+ 머리 글 단추가 핀 바로 앞이 아니다');
    assert.strictEqual(fld(), null, '머리 글이 없는데 머리 글 칸이 보인다');
    hb().click();
    assert.ok(fld() && inp() && X.doc.activeElement === inp(), '누르면 머리 글 칸이 생기고 커서가 가지 않았다');
    assert.ok(hb().hidden, '머리 글 칸이 열렸는데 + 머리 글 단추가 보인다');
    assert.strictEqual(fld().nextElementSibling, X.$('#awPaEd .aw-wfs'), '머리 글 칸이 진행사항 위(세 칸 묶음 앞)가 아니다');
    assert.deepStrictEqual([fld().querySelector('.aw-wf-h .at-lb').textContent, !!fld().querySelector('.aw-wf-h button.at-bx.aw-fx[data-awhdx]'), inp().placeholder],
      ['머리 글', true, ''], '머리 글 칸이 세 칸과 같은 모양(라벨, ×)이 아니거나 안내 글이 있다');
    //  쓰는 대로 저장, Enter 는 저장하고 칸에 머문다
    input(X, '#awPaEd input[data-awhd]', '> 담당: 가상');
    assert.deepStrictEqual(JSON.parse(X.ev("localStorage.getItem('tc_awHead:me')")), { v: 1, heads: { 'c-a': '> 담당: 가상' } }, '쓰는 대로 저장하지 않았다');
    inp().value = '> 담당: 가상 인원  ';
    key(X, inp(), 'Enter');
    assert.deepStrictEqual(JSON.parse(X.ev("localStorage.getItem('tc_awHead:me')")), { v: 1, heads: { 'c-a': '> 담당: 가상 인원' } }, 'Enter 가 저장하지 않았다');
    assert.ok(inp() && X.doc.activeElement === inp(), 'Enter 뒤에 칸을 벗어났다');
    //  Esc: 칸에 들어올 때의 값으로(다시 들어와서 고친 뒤)
    inp().blur(); inp().focus();
    input(X, '#awPaEd input[data-awhd]', '고친 글');
    key(X, inp(), 'Escape');
    assert.strictEqual(inp().value, '> 담당: 가상 인원', 'Esc 가 들어올 때 값으로 되돌리지 않았다');
    assert.deepStrictEqual(X.evJSON('awHeadsLoad()'), { 'c-a': '> 담당: 가상 인원' }, 'Esc 뒤 저장된 값이 들어올 때 값이 아니다');
    assert.strictEqual(X.ev('ATT.screen'), 'wedit', '머리 글 Esc 가 편집 화면을 닫았다');
    //  조립은 그대로: 진행사항의 [과제명] 위
    input(X, '#awPaEd input[data-awbh]', '2');   // 0시간 빈 과제는 조립에서 빠진다
    X.ev('awPvRender()');
    assert.strictEqual(nfBox(X, '진행사항'), '> 담당: 가상 인원\n[알파]\n-', '머리 글이 [과제명] 위에 붙지 않았다');
    //  다른 과제로 갔다 오면(다시 그리기) 머리 글이 있으니 칸이 보이고 단추는 숨는다
    addTask(X, '베타'); X.$('#awAddDone').click();
    X.$('#awPaRows [data-awpick="베타"]').click();
    assert.ok(fld() === null && !hb().hidden, '머리 글 없는 과제에 칸이 보이거나 단추가 숨었다');
    X.$('#awPaRows [data-awpick="알파"]').click();
    assert.ok(fld() && inp().value === '> 담당: 가상 인원' && hb().hidden, '머리 글 있는 과제를 열 때 칸이 보이지 않거나 단추가 보인다');
    //  다음 주에도 같은 과제면 그 머리 글
    X.$('#awNext').click(); await tick();
    addTask(X, '알파'); X.$('#awAddDone').click();
    assert.ok(inp() && inp().value === '> 담당: 가상 인원', '다음 주에 머리 글이 보이지 않는다');
    //  × : 비우고 칸을 닫고 단추가 돌아온다(단추에 초점)
    fld().querySelector('[data-awhdx]').click();
    assert.ok(fld() === null && !hb().hidden && X.doc.activeElement === hb(), '× 가 칸을 닫고 단추를 돌려 놓지 않았다');
    assert.deepStrictEqual(JSON.parse(X.ev("localStorage.getItem('tc_awHead:me')")), { v: 1, heads: {} }, '× 가 머리 글을 비우지 않았다');
    X.ev('awPvRender()');
    assert.ok(!/담당/.test(nfBox(X, '진행사항')), '비운 머리 글이 조립에 남았다');
  }
  test('(B) 머리 글(W4, F21): + 머리 글 단추, 세 칸 위 한 줄 칸(라벨, ×), 쓰는 대로 저장, Enter 머묾, Esc 들어올 때 값, × 비우고 닫기, 다음 주에도 나온다', async () => {
    const X = bootBrowser();
    try { await headTextCheck(X); assert.deepStrictEqual(X.errors, []); } finally { X.close(); }
  });
  test('변이 B10: 머리 글 Esc 가 들어올 때 값으로 되돌리지 않으면 머리 글 검사가 잡는다', async () => {
    const bad = mutate(app, "inp.value = inp.dataset.v0 || ''; awHeadSet(inp.value);", "awHeadSet(inp.value);");
    const X = bootBrowser(bad);
    try { await assert.rejects(() => headTextCheck(X), /Esc 가 들어올 때 값으로 되돌리지 않았다/, '변이가 잡히지 않았다'); } finally { X.close(); }
  });
  test('(B) 임시 저장 v3: 과제별로 쓴 주는 입력 방식과 과제별 상태를 남기고, 다시 열면 과제별로 되살린다', async () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      toBlk(X);
      addTask(X, '감마'); X.$('#awAddDone').click();
      input(X, '#awPaEd textarea[data-awf="todo"]', '- 못 한 일');
      await tick(1150);
      const d = JSON.parse(X.ev(`localStorage.getItem('tc_attWDraft:me:${MON}')`));
      assert.deepStrictEqual([d.v, d.form, d.blk.tasks.map((t) => [t.name, t.todo])], [3, 'blk', [['감마', '- 못 한 일']]]);
      //  설정을 자유 입력으로 바꿔도 그 주는 쓰던 방식(과제별)으로 연다
      X.ev("localStorage.setItem('tc_attSet:me', JSON.stringify({ v: 1, values: { 'weekly.form': 'free' } }))");
      X.$('#awNext').click(); await tick();
      X.$('#awPrev').click(); await tick();
      assert.strictEqual(X.ev('AWE.form'), 'blk', '임시 저장의 입력 방식으로 열지 않았다');
      assert.strictEqual(X.$('#awPaEd textarea[data-awf="todo"]').value, '- 못 한 일');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  // ── (A) 근태 창 ─────────────────────────────────────────────────────
  const ATTEND_URL = 'https://tcapp.local/index.html?win=attend';
  const wpayload = (mon, saved) => ({ v: 1, kind: 'week', mon: mon || MON, me: { userId: 7, loginId: 'tester', name: '시험자' }, saved: saved || null, projects: PROJ, refresh: false });
  const DAILY = [
    { date: '2026-10-26', status: '1', overtime: 0, content: '[알파] : 6\n- 연동 환경 구축\n\n[휴가] : 2', sentAt: '' },
    { date: '2026-10-27', status: '1', overtime: 0, content: '[알파] : 4\n- 요구사항 구현\n\n[베타] : 4\n- 회신', sentAt: '' },
  ];
  const DAILY_PREV = [{ date: '2026-10-20', status: '1', overtime: 0, content: '[베타] : 3\n- 지난주 일간 글', sentAt: '' }];
  const WROW = (mon, o) => Object.assign({ periodStart: mon, periodEnd: '', subject: '', content: '[알파] : 8\n-----\n합계 : 8', endwork: '[알파]\n- 한 일',
    plan: '[베타]\n- 다음 일', meeting: '- 회의', composedAt: '2026-10-23T09:00:00.000Z' }, o || {});
  const LAST = WROW(LASTMON, { plan: '[알파]\n- 알파 계획\n\n[베타]\n- 베타 계획\n\n[모름]\n- 무엇' });
  //  가져오기 시험의 지난주 기록: 머리 글 붙은 진행사항, 목록에 없는 과제(델타, 시간 줄에만), 머리 앞 공통 미처리사항, 모르는 머리([모름]) 차주계획, 회의내용
  const LASTIM = WROW(LASTMON, { content: '[알파] : 8\n[델타] : 2\n-----\n합계 : 10', hours: [{ name: '알파', projectUid: '', hours: 8 }, { name: '델타', projectUid: '', hours: 2 }],
    endwork: '> 담당: 가상 인원\n[알파]\n&nbsp;&nbsp;- 지난 일\n\n[베타]\n-\n\n[델타]\n- 새 과제 일', notendwork: '공통 미처리\n[알파]\n- 못 한 일',
    plan: '[알파]\n- 알파 계획\n\n[베타]\n- 베타 계획\n\n[모름]\n- 무엇', meeting: '- 지난 회의' });
  const REP = `{ reportDailyList: function(p){ return { ok: true, rows: p.from === '${MON}' ? ${JSON.stringify(DAILY)} : p.from === '${LASTMON}' ? ${JSON.stringify(DAILY_PREV)} : [] }; },
    reportWeeklyList: function(p){ return { ok: true, rows: (p.from <= '${LASTMON}' && p.to >= '${LASTMON}') ? [${JSON.stringify(LAST)}] : [] }; } }`;
  const REPIM = REP.replace(JSON.stringify(LAST), JSON.stringify(LASTIM));
  //  일간 보고 가져오기(F12) 시험의 10/12 주 일간: 새 보고(메모와 줄). 날짜 순이 아니게 둔다. 사흘째는 앞날 줄만이라 빠지고, 같은 메모도 한 번
  const DW = '2026-10-12';
  const DAILY_IM = [
    { date: '2026-10-13', status: '1', overtime: 0, content: '', sentAt: '', memo: '* 대전 출장',
      lines: [{ catUid: 'c-a', name: '알파', hours: 4, body: '1. 설계\n  - 화면 시안' }, { catUid: 'c-b', name: '베타', hours: 2, body: '- 회신' }] },
    { date: '2026-10-12', status: '1', overtime: 0, content: '', sentAt: '', memo: '',
      lines: [{ catUid: 'c-a', name: '알파', hours: 3, body: '1. 설계\n  - 요구 정리\n2. 시험\n  - 단위 시험' }] },
    { date: '2026-10-14', status: '1', overtime: 0, content: '', sentAt: '', memo: '* 대전 출장',
      lines: [{ catUid: 'c-a', name: '알파', hours: 1, body: '2. 시험\n  - 단위 시험' }] },
  ];
  const IMD_PROG = '* 대전 출장\n\n[알파]\n1. 설계\n  - 요구 정리\n2. 시험\n  - 단위 시험\n\n1. 설계\n  - 화면 시안\n\n[베타]\n- 회신';
  const REPD = REPIM.replace("rows: p.from === '" + MON + "'", "rows: p.from === '" + DW + "' ? " + JSON.stringify(DAILY_IM) + " : p.from === '" + MON + "'");
  function bootAttend(src, form, rep) {
    const A = boot(src || app, ATTEND_URL, true);
    clearAll(A);
    if (form) A.ev(`localStorage.setItem('tc_attSet:7', JSON.stringify({ v: 1, values: { 'weekly.form': '${form}' } }))`);
    A.ev(`localStorage.setItem('tc_attPin:7', JSON.stringify({ v: 1, ids: ['c-c'] }))`);
    A.ev(`localStorage.setItem('tc_awHead:7', JSON.stringify({ v: 1, heads: { 'c-a': '> 담당: 가상 인원' } }))`);
    stubHost(A, rep || REP);
    return A;
  }
  async function openA(A, saved) { A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON, saved)) + ')'); await tick(40); }

  test('(A) 처음 여는 주(과제별, W8): 이번 주 일간 보고로 진행사항과 시간만, 고정 과제는 빈 블록, 미처리사항과 차주계획은 비고 그것이 처음 상태다. 자유 입력 상태는 지금 그대로', async () => {
    const A = bootAttend(app, 'blk');
    try {
      await openA(A);
      assert.deepStrictEqual(A.evJSON('__calls').map((c) => c[0]), ['reportDailyList', 'reportWeeklyList'], '처음 여는 주의 두 가져오기가 아니다');
      assert.strictEqual(A.ev('AWE.form'), 'blk');
      assert.deepStrictEqual(A.evJSON('AWE.blk.tasks.map(function(t){ return [t.name, t.prog, t.todo, t.plan, t.hours]; })'), [
        ['알파', '- 연동 환경 구축\n\n- 요구사항 구현', '', '', 10], ['베타', '- 회신', '', '', 4], ['감마', '', '', '', 0], ['휴가', '', '', '', 2]]);
      assert.deepStrictEqual(rowsText(A), [['알파', '10시간', 'true'], ['베타', '4시간', 'false'], ['감마', '0시간', 'false'], ['휴가', '2시간', 'false']]);
      assert.strictEqual(A.$('#awPSum').textContent, '합계 16시간');
      assert.strictEqual(A.ev('AWE.plan'), '[알파]\n- 알파 계획\n\n[베타]\n- 베타 계획\n\n[모름]\n- 무엇', '자유 입력의 지난주 차주계획 자동 가져오기가 바뀌었다');
      assert.strictEqual(A.ev('awDirty()'), false, '자동 채움이 처음 상태가 아니다');
      assert.strictEqual(A.ev(`localStorage.getItem('tc_attWDraft:7:${MON}')`), null);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(A) 가져오기 탭(W7): 기본 지난주, 그 주 보고를 미리보기와 같은 폼으로(읽기만), ‹ 는 끝없이 앞으로, › 는 기본 주에서 꺼짐, 보고 없는 주는 없음과 꺼진 단추, 처리 중 꺼짐', async () => {
    const A = bootAttend(app, 'blk', REPIM);
    try {
      await openA(A);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      assert.ok(shown(A, '#awImp') && shown(A, '#awImFoot') && !shown(A, '#awPv'));
      assert.strictEqual(A.$('#awImWk').textContent, '10/19~10/24', '기본 주가 지난주가 아니다');
      assert.strictEqual(A.$('#awImNext').disabled, true, '기본 주에서 다음 주로 갈 수 있다');
      assert.strictEqual(A.$('#awImPrev').disabled, false);
      //  미리보기와 같은 폼: 항목 줄과 그 주 글(읽기만, 입력 칸 없음)
      assert.ok(shown(A, '#awImNf') && !shown(A, '#awImNone'));
      assert.deepStrictEqual(A.evJSON("[].map.call(document.querySelectorAll('#awImNf .nf-t th'), function(t){ return t.textContent; })"),
        A.evJSON("[].map.call(document.querySelectorAll('#awNf .nf-t th'), function(t){ return t.textContent; })"), '미리보기와 같은 항목 줄이 아니다');
      const box = (k) => A.$(`#awImNf .nf-box[data-nf="${k}"]`).textContent;
      assert.strictEqual(box('진행사항'), '> 담당: 가상 인원\n[알파]\n  - 지난 일\n\n[베타]\n-\n\n[델타]\n- 새 과제 일');
      assert.strictEqual(box('미처리사항'), '공통 미처리\n[알파]\n- 못 한 일');
      assert.strictEqual(box('차주계획'), '[알파]\n- 알파 계획\n\n[베타]\n- 베타 계획\n\n[모름]\n- 무엇');
      assert.strictEqual(box('회의내용'), '- 지난 회의');
      assert.ok(!A.$('#awImp input, #awImp textarea'), '읽기만인데 입력 칸이 있다');
      assert.strictEqual(A.$('#awImAll').disabled, false);
      assert.strictEqual(A.evJSON("__calls.filter(function(c){ return c[0] === 'reportWeeklyList'; }).length"), 1, '자동 채움이 읽은 지난주를 다시 읽었다');
      //  ‹ 한 주 앞: 그 주를 읽고, 기록이 없으면 없음과 꺼진 단추
      A.$('#awImPrev').click(); await tick(40);
      assert.strictEqual(A.$('#awImWk').textContent, '10/12~10/17');
      assert.ok(A.evJSON('__calls').some((c) => c[0] === 'reportWeeklyList' && c[1].from === '2026-10-12' && c[1].to === '2026-10-12'), '고른 주를 읽지 않았다');
      assert.ok(shown(A, '#awImNone') && !shown(A, '#awImNf') && A.$('#awImAll').disabled, '보고 없는 주인데 없음과 꺼진 단추가 아니다');
      assert.strictEqual(A.$('#awImNone').textContent, '없음');
      const before = A.evJSON('awCur()');
      A.ev('awImAll()');
      assert.deepStrictEqual(A.evJSON('awCur()'), before, '보고 없는 주인데 무언가 넣었다');
      //  앞으로는 끝이 없다(F10, 옛 7주 하한 없음)
      for (let i = 0; i < 6; i++) { A.$('#awImPrev').click(); await tick(5); }
      assert.strictEqual(A.$('#awImWk').textContent, '8/31~9/5');
      assert.strictEqual(A.$('#awImPrev').disabled, false, '7주 전에서 더 앞으로 갈 수 없다');
      A.$('#awImPrev').click(); await tick(5);
      assert.strictEqual(A.ev('AWE.im.mon'), '2026-08-24');
      A.ev('awImStep(99)');
      assert.strictEqual(A.ev('AWE.im.mon'), LASTMON, '기본 주 뒤로 갔다');
      await tick(20);
      assert.strictEqual(A.$('#awImAll').disabled, false);
      //  처리 중에는 꺼진다
      A.ev('awSetBusy(true)');
      assert.ok(A.$('#awImAll').disabled && A.$('#awImPrev').disabled && A.$('#awImWkBtn').disabled, '처리 중에 가져오기가 켜져 있다');
      A.ev('awSetBusy(false)');
      assert.strictEqual(A.$('#awImAll').disabled, false, '처리가 끝났는데 꺼져 있다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(A) 전체 가져오기(자유 입력): 진행사항, 차주계획, 회의내용을 칸 끝에 붙이고 미처리사항은 넣지 않는다. 시간은 그 주 시간 줄 값으로 바꾸고(더하지 않음) 없는 과제는 넣고 나머지는 그대로(F20), 누를 때마다 또 붙인다', async () => {
    const A = bootAttend(app, 'free', REPIM);
    try {
      await openA(A);
      const b = A.evJSON('awCur()');
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImAll').click();
      const PROG = '> 담당: 가상 인원\n[알파]\n  - 지난 일\n\n[베타]\n-\n\n[델타]\n- 새 과제 일', PLAN = '[알파]\n- 알파 계획\n\n[베타]\n- 베타 계획\n\n[모름]\n- 무엇';
      assert.strictEqual(A.ev('AWE.prog'), b.prog + '\n' + PROG, '진행사항 끝에 붙이지 않았다');
      assert.strictEqual(A.ev('AWE.plan'), b.plan + '\n' + PLAN, '차주계획 끝에 붙이지 않았다');
      assert.strictEqual(A.ev('AWE.meet'), '- 지난 회의', '회의내용에 넣지 않았다');
      assert.ok(!/못 한 일|공통 미처리/.test(A.ev('AWE.prog + AWE.plan + AWE.meet')), '자유 입력인데 미처리사항을 넣었다');
      //  시간(F20): 이번 주 일간 합계(알파 10, 베타 4, 휴가 2)에서 알파는 지난주 시간 줄 8 로 바뀌고 델타 2 는 새로 들어온다. 베타, 휴가는 그대로
      assert.deepStrictEqual([b.hrs, b.hours], [['알파', '베타', '휴가'], { '알파': 10, '베타': 4, '휴가': 2 }]);
      const HRS = ['알파', '베타', '휴가', '델타'], HOURS = { '알파': 8, '베타': 4, '휴가': 2, '델타': 2 };
      assert.deepStrictEqual([A.evJSON('AWE.hrs'), A.evJSON('awHoursFor(AWE.hrs, AWE.hours)')], [HRS, HOURS], '가져온 시간으로 바꾸고 없는 과제를 넣지 않았다');
      assert.deepStrictEqual(A.evJSON("[].map.call(document.querySelectorAll('#awHours .aw-hr'), function(l){ return [l.querySelector('.aw-hn').textContent, l.querySelector('input').value]; })"),
        [['알파', '8'], ['베타', '4'], ['휴가', '2'], ['델타', '2']], '과제투입시간 목록을 다시 그리지 않았다');
      assert.strictEqual(A.$('#awHSum').textContent, '합계 16시간');
      assert.strictEqual(nfBox(A, '과제투입시간'), '[알파] : 8\n[베타] : 4\n[휴가] : 2\n[델타] : 2\n-----\n합계 : 16', '미리보기 과제투입시간이 가져온 시간이 아니다');
      assert.deepStrictEqual([A.$('#awProg').value, A.$('#awPlan').value, A.$('#awMeet').value], [A.ev('AWE.prog'), A.ev('AWE.plan'), '- 지난 회의'], '편집 칸을 다시 그리지 않았다');
      assert.strictEqual(nfBox(A, '회의내용'), '- 지난 회의', '미리보기를 다시 그리지 않았다');
      assert.strictEqual(A.$('#awMsg').textContent, '10/19~10/24 보고 넣음');
      assert.strictEqual(A.ev('awDirty()'), true);
      //  거르기, 넣은 뒤 끄기 없음
      assert.strictEqual(A.$('#awImAll').disabled, false, '넣은 뒤 단추를 껐다');
      A.$('#awImAll').click();
      assert.strictEqual(A.ev('AWE.meet'), '- 지난 회의\n- 지난 회의', '두 번째 누름이 또 붙이지 않았다');
      assert.deepStrictEqual([A.evJSON('AWE.hrs'), A.evJSON('awHoursFor(AWE.hrs, AWE.hours)')], [HRS, HOURS], '두 번째 누름이 시간을 더했다(바꾸기여야 한다)');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(A) 전체 가져오기(과제별): [과제명]으로 나눠 과제마다 세 칸 끝에, 없는 과제는 블록을 더하고, 머리 글은 빼고, 못 찾은 글은 맨 앞 과제 칸 끝에, 회의내용은 공통, 시간은 가져온 값으로 바꾸고 없는 과제는 그 시간(F20)', async () => {
    const A = bootAttend(app, 'blk', REPIM);
    try {
      await openA(A);
      const tasks = () => A.evJSON('AWE.blk.tasks.map(function(t){ return [t.name, t.prog, t.todo, t.plan, t.hours]; })');
      assert.deepStrictEqual(tasks(), [['알파', '- 연동 환경 구축\n\n- 요구사항 구현', '', '', 10], ['베타', '- 회신', '', '', 4], ['감마', '', '', '', 0], ['휴가', '', '', '', 2]]);
      //  회의내용 화면에서 가져와도 맨 앞 과제를 고른다(F11)
      A.ev("awBlkPick('')");
      assert.strictEqual(A.ev('AWE.view'), 'meet');
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImAll').click();
      assert.deepStrictEqual([A.ev('AWE.view'), A.ev('AWE.cur'), A.$('#awPaEd .at-bh .at-bn') && A.$('#awPaEd .at-bh .at-bn').textContent], ['task', '알파', '알파'], '가져온 뒤 맨 앞 과제를 고르지 않았다');
      assert.deepStrictEqual(tasks(), [
        //  알파: 진행사항 끝에 지난 일(머리 글은 빠짐), 미처리사항은 공통 글(머리 앞) 다음 알파 글, 차주계획은 공통 글([모름]) 다음 알파 계획
        //  시간(F20): 알파는 지난주 시간 줄 8 로 바뀐다(10 + 8 이 아니다). 베타, 감마, 휴가는 가져온 쪽에 없어 그대로
        ['알파', '- 연동 환경 구축\n\n- 요구사항 구현\n  - 지난 일', '공통 미처리\n- 못 한 일', '[모름]\n- 무엇\n- 알파 계획', 8],
        ['베타', '- 회신', '', '- 베타 계획', 4],
        ['감마', '', '', '', 0], ['휴가', '', '', '', 2],
        //  목록에 없던 과제(시간 줄에만 있던 이름)는 블록을 더하고 시간은 가져온 값
        ['델타', '- 새 과제 일', '', '', 2],
      ], '과제마다 칸 끝에 붙이지 않았거나 없는 과제를 더하지 않았다');
      assert.strictEqual(A.ev('AWE.meet'), '- 지난 회의', '회의내용에 넣지 않았다');
      assert.ok(!/담당/.test(A.ev('AWE.blk.tasks[0].prog')), '머리 글을 진행사항 글에 넣었다(조립 때 두 번 붙는다)');
      //  편집 화면과 미리보기를 다시 그린다
      assert.deepStrictEqual(rowsText(A).map((r) => r[0]), ['알파', '베타', '감마', '휴가', '델타']);
      assert.strictEqual(A.$('#awPaEd textarea[data-awf="todo"]').value, '공통 미처리\n- 못 한 일');
      assert.strictEqual(nfBox(A, '미처리사항'), '[알파]\n공통 미처리\n- 못 한 일');
      assert.ok(nfBox(A, '진행사항').startsWith('> 담당: 가상 인원\n[알파]\n- 연동 환경 구축'), '머리 글이 한 번만 붙지 않았다');
      assert.deepStrictEqual(rowsText(A).map((r) => r[1]), ['8시간', '4시간', '0시간', '2시간', '2시간'], '목록 줄의 시간을 다시 그리지 않았다');
      assert.strictEqual(A.$('#awPSum').textContent, '합계 16시간');
      assert.strictEqual(nfBox(A, '과제투입시간'), '[알파] : 8\n[베타] : 4\n[휴가] : 2\n[델타] : 2\n-----\n합계 : 16', '미리보기 과제투입시간이 가져온 시간이 아니다');
      //  다시 누르면 시간은 그대로(더하지 않는다)
      A.$('#awImAll').click();
      assert.deepStrictEqual(A.evJSON('AWE.blk.tasks.map(function(t){ return [t.name, t.hours]; })'), [['알파', 8], ['베타', 4], ['감마', 0], ['휴가', 2], ['델타', 2]], '두 번째 누름이 시간을 더했다');
      assert.strictEqual(A.$('#awMsg').textContent, '10/19~10/24 보고 넣음');
      //  과제가 하나도 없으면 공통 글은 놓을 곳이 없다(알린다)
      A.ev("AWE.blk.tasks = []; AWE.cur = ''");
      assert.strictEqual(A.ev("awImAllBlk({ prog: '머리 없는 글', todo: '', plan: '', meet: '' }, {})"), true);
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(B) 가져오기(브라우저, 읽을 곳 없음): 없음과 꺼진 단추', () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      X.$('#awPanel [data-awtab="imp"]').click();
      assert.strictEqual(X.$('#awImWk').textContent, '10/19~10/24');
      assert.ok(shown(X, '#awImNone') && !shown(X, '#awImNf') && X.$('#awImAll').disabled);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  //  가져오기 주 고르기(F10): 맨 위와 같은 달력, 편집 중인 주(10/26)와 뒤는 꺼짐, 제목 고르기 없음, 10주 전을 골라 읽고 보인다. 한 번에 달력 하나, Esc 와 바깥 누르기로 닫힘
  async function imPickCheck(A) {
    await openA(A);
    A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
    const btn = A.$('#awImWkBtn'), doc = A.w.document;
    assert.strictEqual(btn.textContent, '10/19~10/24 ▾', '가져오기 기간 단추 글이 아니다');
    btn.click();
    assert.ok(shown(A, '#awImCal') && btn.getAttribute('aria-expanded') === 'true', '가져오기 주 고르기 달력이 열리지 않는다');
    assert.strictEqual(A.$('#awImCal .aw-cmh b').textContent, '2026년 10월');
    const rows = () => A.evJSON("[].map.call(document.querySelectorAll('#awImCal .cal-pk tbody tr'), function(r){ return [r.dataset.awpick || '', r.classList.contains('sel'), r.classList.contains('aw-cx'), r.hasAttribute('data-awttl')]; })");
    assert.deepStrictEqual(rows(), [['2026-09-28', false, false, false], ['2026-10-05', false, false, false], ['2026-10-12', false, false, false], ['2026-10-19', true, false, false], ['', false, true, false]],
      '10월 달력: 편집 중인 주(10/26)가 꺼지지 않았거나 지난주가 골라져 있지 않다(제목 고르기도 없다)');
    assert.ok(A.$('#awImCal td[data-pd="2026-10-27"]').classList.contains('off'), '편집 중인 주의 날짜가 꺼지지 않았다');
    A.$('#awImCal td[data-pd="2026-10-27"]').click();
    assert.ok(shown(A, '#awImCal') && A.ev('AWE.im.mon') === '2026-10-19', '편집 중인 주를 눌렀는데 골라졌다');
    A.$('#awImCal [data-awcm="1"]').click();
    assert.strictEqual(A.$('#awImCal tr[data-awpick]'), null, '11월(편집 중인 주 뒤)에 고를 수 있는 주가 있다');
    //  10주 전(8/17)
    A.$('#awImCal [data-awcm="-1"]').click(); A.$('#awImCal [data-awcm="-1"]').click(); A.$('#awImCal [data-awcm="-1"]').click();
    assert.strictEqual(A.$('#awImCal .aw-cmh b').textContent, '2026년 8월');
    A.$('#awImCal td[data-pd="2026-08-18"]').click(); await tick(40);
    assert.ok(!shown(A, '#awImCal') && btn.getAttribute('aria-expanded') === 'false', '고른 뒤 달력이 닫히지 않았다');
    assert.strictEqual(A.ev('AWE.im.mon'), '2026-08-17');
    assert.strictEqual(A.$('#awImWk').textContent, '8/17~8/22');
    assert.strictEqual(A.ev('AWE.mon'), MON, '가져오기 달력이 편집 중인 주를 바꿨다');
    assert.ok(A.evJSON('__calls').some((c) => c[0] === 'reportWeeklyList' && c[1].from === '2026-08-17'), '고른 주를 읽지 않았다');
    assert.ok(shown(A, '#awImNone'), '기록 없는 주인데 없음이 아니다');
    assert.strictEqual(A.$('#awImPrev').disabled, false); assert.strictEqual(A.$('#awImNext').disabled, false);
    //  다시 열면 고른 주의 달, 고른 줄
    btn.click();
    assert.strictEqual(A.$('#awImCal .aw-cmh b').textContent, '2026년 8월');
    assert.ok(A.$('#awImCal tr[data-awpick="2026-08-17"]').classList.contains('sel'));
    //  한 번에 하나: 맨 위 달력을 열면 가져오기 달력이 닫히고, 반대도 같다
    A.$('#awWeekBtn').click();
    assert.ok(shown(A, '#awWCal') && !shown(A, '#awImCal'), '맨 위 달력을 열었는데 가져오기 달력이 열려 있다');
    btn.click();
    assert.ok(shown(A, '#awImCal') && !shown(A, '#awWCal'), '가져오기 달력을 열었는데 맨 위 달력이 열려 있다');
    //  Esc 는 달력만 닫고 초점은 가져오기 단추로
    A.$('#awImCal tr.aw-cw').dispatchEvent(new A.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(!shown(A, '#awImCal') && shown(A, '#awEd'), 'Esc 가 가져오기 달력만 닫지 않았다');
    assert.strictEqual(doc.activeElement, btn, 'Esc 뒤 초점이 가져오기 기간 단추가 아니다');
    //  Enter 로 고르기, 바깥 누르기로 닫기, × 로 닫기
    btn.click();
    A.$('#awImCal tr[data-awpick="2026-08-10"]').dispatchEvent(new A.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await tick(20);
    assert.strictEqual(A.ev('AWE.im.mon'), '2026-08-10', 'Enter 로 고르지 못했다');
    btn.click();
    A.$('#awImNone').dispatchEvent(new A.w.MouseEvent('mousedown', { bubbles: true }));
    assert.ok(!shown(A, '#awImCal'), '바깥을 눌러도 가져오기 달력이 닫히지 않았다');
    btn.click(); A.$('#awImCal [data-popx]').click();
    assert.ok(!shown(A, '#awImCal') && doc.activeElement === btn, '× 로 닫히지 않았거나 초점이 단추로 돌아오지 않았다');
    //  탭을 미리보기로 바꾸면 닫힌다
    btn.click(); A.$('#awPanel [data-awtab="pv"]').click();
    assert.ok(!shown(A, '#awImCal') && !A.ev('AWE.im.cal.open'), '미리보기로 바꿨는데 가져오기 달력이 열려 있다');
    //  처리 중에는 열리지 않는다
    A.$('#awPanel [data-awtab="imp"]').click(); A.ev('awSetBusy(true)'); A.ev("awWpToggle(awWp('imp'), true)");
    assert.ok(!shown(A, '#awImCal'), '처리 중에 가져오기 달력이 열렸다');
    A.ev('awSetBusy(false)');
    //  awImPick 은 편집 중인 주와 뒤를 받지 않는다
    A.ev(`awImPick('${MON}')`); A.ev("awImPick('2026-11-02')");
    assert.strictEqual(A.ev('AWE.im.mon'), '2026-08-10', '편집 중인 주나 뒤를 골랐다');
  }
  test('(A) 가져오기 주 고르기(F10): 맨 위와 같은 달력, 편집 중인 주와 뒤는 꺼짐, 10주 전을 골라 읽고 보인다, 달력은 한 번에 하나, Esc, 바깥, ×, 처리 중', async () => {
    const A = bootAttend(app, 'blk', REPIM);
    try { await imPickCheck(A); assert.deepStrictEqual(A.errors, []); } finally { A.close(); }
  });
  test('변이 B7: 가져오기 달력이 편집 중인 주를 받으면 가져오기 주 고르기 검사가 잡는다', async () => {
    const bad = mutate(app, ": mon < AWE.mon); }", ": mon <= AWE.mon); }");
    const A = bootAttend(bad, 'blk', REPIM);
    try { await assert.rejects(() => imPickCheck(A), /편집 중인 주\(10\/26\)가 꺼지지 않았/, '변이가 잡히지 않았다'); } finally { A.close(); }
  });
  test('(A) 보내기(W11): 과제별은 notendwork(미처리사항, 줄 앞 공백 &nbsp;)를 함께 보내고 진행사항에 머리 글, 시간 구조는 들어간 과제. DB 알림은 미처리사항을 남긴다', async () => {
    const A = bootAttend(app, 'blk');
    try {
      await openA(A);
      input(A, '#awPaEd textarea[data-awf="todo"]', '  - 장비 반납 미정');
      const n = A.posted.length;
      A.$('#awSend').click();
      const s = A.posted.slice(n).find((m) => m.cmd === 'netcusWeekSubmit');
      assert.ok(s, 'netcusWeekSubmit 을 보내지 않았다');
      assert.deepStrictEqual(Object.keys(s).sort(), ['cmd', 'content', 'edate', 'endwork', 'hours', 'notendwork', 'planwork', 'resultwork', 'sdate', 'subject']);
      assert.strictEqual(s.notendwork, '[알파]\n&nbsp;&nbsp;- 장비 반납 미정');
      assert.ok(s.endwork.startsWith('> 담당: 가상 인원\n[알파]\n- 연동 환경 구축'), '진행사항에 머리 글이 [과제명] 위에 붙지 않았다');
      assert.strictEqual(s.planwork, '', '비운 차주계획에 글이 실렸다');
      assert.strictEqual(s.content, '[알파] : 10\n[베타] : 4\n[휴가] : 2\n-----\n합계 : 16', '0시간 빈 고정 과제가 과제투입시간에 들어갔다');
      assert.deepStrictEqual(s.hours.map((h) => [h.name, h.hours]), [['알파', 10], ['베타', 4], ['휴가', 2]]);
      A.ev("__netcusResult(true, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.')");
      A.ev(`__reportWeeklySaved({ periodStart: '${MON}' })`);
      assert.strictEqual(A.ev('AWE.p.saved.notendwork'), '[알파]\n  - 장비 반납 미정', 'DB 저장 알림 뒤 기록에 미처리사항이 없다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(A) 완료한 주를 과제별로 다시 열기(W10): 저장된 진행사항, 미처리사항, 차주계획을 [과제명]으로 나누고(머리 글은 빼고) 못 찾은 글은 맨 앞 과제 칸 앞에', async () => {
    const A = bootAttend(app, 'blk');
    try {
      const saved = WROW(MON, { subject: '10월 다섯째주', content: '[알파] : 8\n[베타] : 2\n-----\n합계 : 10',
        endwork: '> 담당: 가상 인원\n[알파]\n&nbsp;&nbsp;- 한 일\n\n[베타]\n-', plan: '[베타]\n- 다음', notendwork: '앞 글\n[알파]\n- 못 한 일', meeting: '- 회의' });
      await openA(A, saved);
      assert.deepStrictEqual(A.evJSON('__calls').map((c) => c[0]), ['reportDailyList'], '완료한 주인데 자동 가져오기를 했다');
      assert.deepStrictEqual(A.evJSON('AWE.blk.tasks.map(function(t){ return [t.name, t.prog, t.todo, t.plan, t.hours]; })'), [
        ['알파', '  - 한 일', '앞 글\n- 못 한 일', '', 8], ['베타', '', '', '- 다음', 2]]);
      assert.strictEqual(A.ev('awDirty()'), false);
      //  그대로 다시 보내면 같은 글(머리 글 포함)
      const c = A.evJSON('awCompose(awCur())');
      assert.strictEqual(c.endwork, '> 담당: 가상 인원\n[알파]\n  - 한 일\n\n[베타]\n-');
      assert.strictEqual(c.notendwork, '[알파]\n앞 글\n- 못 한 일');
      assert.strictEqual(c.planwork, '[베타]\n- 다음');
      //  자유 입력으로 바꾸면 저장된 글 그대로(자유 입력 상태)
      pickForm(A, 'free');
      assert.strictEqual(A.$('#awProg').value, '> 담당: 가상 인원\n[알파]\n  - 한 일\n\n[베타]\n-');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });

  // ── (M) 변이 ─────────────────────────────────────────────────────────
  test('(B) 과제별 [전체 초기화](F9): 블록(시간 포함)과 회의내용만 비우고 자유 입력 글은 그대로, 비면 꺼짐', () => {
    const X = bootBrowser();
    try { openWeekB(X, '2026-11-23'); blkResetCheck(X); assert.deepStrictEqual(X.errors, []); } finally { X.close(); }
  });
  test('변이 B6: 과제별 [전체 초기화]가 블록을 빼지 않으면 과제별 초기화 검사가 잡는다', () => {
    const bad = mutate(app, "if(AWE.blk) AWE.blk.tasks = []; ", '');
    const X = bootBrowser(bad);
    try { openWeekB(X, '2026-11-23'); assert.throws(() => blkResetCheck(X), /블록과 회의내용만 비우지 않았다/, '변이가 잡히지 않았다'); } finally { X.close(); }
  });
  //  과제별 [+ 과제 추가] 체크 해제(2026-11-30 사용자): 글이 있어도 잠기지 않고, 풀면 바로 빠진다(확인 창, 알림 없음). 고른 과제였으면 ✕ 처럼
  //    같은 자리의 다음 과제를 고르고, 임시 저장에도 빠진 채 남는다. [전체 해제]는 그대로 글 없는 과제만 뺀다.
  function blkUncheckCheck(X) {
    toBlk(X);
    addTask(X, '알파'); addTask(X, '베타');
    X.ev("AWE.blk.tasks[0].prog = '- 글'; AWE.blk.tasks[0].hours = 3; AWE.cur = '알파'; AWE.view = 'task'; awBlkRender(); awOnEdit(); awAddRender()");
    const it = (n) => X.$(`#awAddList [data-awaddname="${n}"]`);
    assert.ok(!it('알파').hasAttribute('aria-disabled') && it('알파').getAttribute('aria-checked') === 'true', '글이 있는 과제 줄이 잠겼거나 체크가 아니다');
    it('알파').click();
    assert.deepStrictEqual(blkNames(X), ['베타'], '글이 있는 과제가 체크를 풀어도 빠지지 않았다');
    assert.deepStrictEqual([X.ev('AWE.cur'), X.ev('AWE.view')], ['베타', 'task'], '뺀 과제 다음 자리의 과제를 고르지 않았다');
    assert.strictEqual(X.$('#awPaEd .at-bh .at-bn').textContent, '베타', '가운데 블록이 다음 과제로 바뀌지 않았다');
    assert.ok(shown(X, '#awAddMenu'), '체크를 푼 뒤 목록이 닫혔다');
    assert.ok(!X.$('#confirmModal') || X.$('#confirmModal').classList.contains('hidden'), '확인 창이 떴다');
    assert.strictEqual(X.ev("((document.getElementById('toastStack') || {}).textContent || '') + ((document.getElementById('toastStackErr') || {}).textContent || '')"), '', '체크를 풀 때 알림(되돌리기 등)이 떴다');
    X.ev('awDraftFlushNow()');
    assert.deepStrictEqual(X.evJSON('awDraftGet(AWE.mon).blk.tasks.map(function(t){ return t.name; })'), ['베타'], '임시 저장에 뺀 과제가 남았다');
    //  마지막 과제를 빼면 회의내용으로
    it('베타').click();
    assert.deepStrictEqual([blkNames(X), X.ev('AWE.cur'), X.ev('AWE.view')], [[], '', 'meet'], '마지막 과제를 뺀 뒤 회의내용으로 가지 않았다');
    //  [전체 해제]는 글 있는 과제를 둔다
    addTask(X, '알파'); addTask(X, '베타');
    X.ev("AWE.blk.tasks[0].prog = '- 글'; awOnEdit(); awAddRender()");
    X.$('#awAddNone').click();
    assert.deepStrictEqual(blkNames(X), ['알파'], '전체 해제가 글 없는 과제만 빼지 않았다');
  }
  test('(B) 과제별 과제 추가 체크 해제: 글이 있어도 바로 빠지고(잠금, 확인 창, 알림 없음), 고른 과제면 다음 과제로, 임시 저장 반영, 전체 해제는 글 없는 것만', () => {
    const X = bootBrowser();
    try { openWeekB(X); blkUncheckCheck(X); assert.deepStrictEqual(X.errors, []); } finally { X.close(); }
  });
  test('변이 B11: 글 있는 과제의 체크 해제 막기(11/02 잠금)를 되살리면 체크 해제 검사가 잡는다', () => {
    const bad = mutate(app, '  if(t){\n    const i = AWE.blk.tasks.indexOf(t);', '  if(t){\n    if(awTaskHasText(t)) return;\n    const i = AWE.blk.tasks.indexOf(t);');
    const X = bootBrowser(bad);
    try { openWeekB(X); assert.throws(() => blkUncheckCheck(X), /체크를 풀어도 빠지지 않았다/, '변이가 잡히지 않았다'); } finally { X.close(); }
  });
  test('변이 B1: 자유 입력에도 미처리사항을 실으면(조건 빼기) 자유 입력 조립 검사가 잡는다', () => {
    const bad = mutate(app, "    return { content: awHoursText(b.names, b.hours), endwork: b.endwork, notendwork: b.notendwork, planwork: b.planwork, resultwork: atBodyNorm(s.meet) };\n  }\n  return { content: awHoursText(s.hrs, s.hours), endwork: atBodyNorm(s.prog), planwork: atBodyNorm(s.plan), resultwork: atBodyNorm(s.meet) };",
      "    return { content: awHoursText(b.names, b.hours), endwork: b.endwork, notendwork: b.notendwork, planwork: b.planwork, resultwork: atBodyNorm(s.meet) };\n  }\n  return { content: awHoursText(s.hrs, s.hours), endwork: atBodyNorm(s.prog), notendwork: '', planwork: atBodyNorm(s.plan), resultwork: atBodyNorm(s.meet) };");
    const X = bootBrowser(bad);
    try { assert.ok('notendwork' in X.evJSON("awCompose({ prog: '', plan: '', hrs: [], hours: {}, meet: '' })"), '변이가 자유 입력에 미처리사항을 싣지 않았다(검사가 이 변이를 못 잡는다)'); } finally { X.close(); }
  });
  test('변이 B2: 빈 진행사항의 - 를 빼면 과제별 조립 검사가 잡는다', () => {
    const bad = mutate(app, "return [h, awHasLabel(body, t.name) ? '' : '[' + t.name + ']', body.trim() ? body : '-'].filter(Boolean).join('\\n');",
      "return [h, awHasLabel(body, t.name) ? '' : '[' + t.name + ']', body].filter(Boolean).join('\\n');");
    const X = bootBrowser(bad);
    try { assert.notStrictEqual(X.ev("awCompose({ form: 'blk', heads: {}, meet: '', blk: { tasks: [{ name: '베타', prog: '', todo: '', plan: '', hours: 3 }] } }).endwork"), '[베타]\n-'); } finally { X.close(); }
  });
  //  가져오기 출처 메뉴(F12): 처음 주간 보고, 누르면 두 줄(✓, 초점), ↓ Enter 로 고르면 닫히고 단추로 초점, 계정별 기억, Esc, 바깥, 달력과 한 번에 하나, 처리 중
  test('(A) 가져오기 출처 메뉴(F12): 처음 주간 보고, 키보드로 고르기, ✓ 옮김, 계정별 기억, Esc와 바깥으로 닫기, 주 고르기 달력과 한 번에 하나, 처리 중 꺼짐', async () => {
    const A = bootAttend(app, 'blk', REPD);
    try {
      await openA(A);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      const src = A.$('#awImSrc'), menu = A.$('#awImSrcMenu'), doc = A.w.document;
      const checked = () => A.evJSON("[].map.call(document.querySelectorAll('#awImSrcMenu [data-awimsrc]'), function(b){ return b.dataset.awimsrc + ':' + b.getAttribute('aria-checked'); })");
      assert.deepStrictEqual([src.textContent, A.ev('AWE.im.src'), A.$('#awImWk').textContent], ['주간 보고 ▾', 'weekly', '10/19~10/24'], '처음 출처가 주간 보고(지난주)가 아니다');
      assert.ok(!shown(A, '#awImSrcMenu') && src.getAttribute('aria-expanded') === 'false');
      //  마우스로 열고 바깥 누르기로 닫기
      src.click();
      assert.ok(shown(A, '#awImSrcMenu') && src.getAttribute('aria-expanded') === 'true', '출처 메뉴가 열리지 않는다');
      assert.deepStrictEqual(checked(), ['weekly:true', 'daily:false']);
      assert.strictEqual(doc.activeElement, A.$('#awImSrcMenu [data-awimsrc="weekly"]'), '연 메뉴의 고른 줄에 초점이 없다');
      mdown(A, A.$('#awImNf'));
      assert.ok(!shown(A, '#awImSrcMenu') && src.getAttribute('aria-expanded') === 'false', '바깥을 눌러도 출처 메뉴가 닫히지 않았다');
      //  키보드: 단추에서 Enter 로 열고 ↓ 로 일간 보고, Enter 로 고른다
      src.focus(); key(A, src, 'Enter');
      assert.ok(shown(A, '#awImSrcMenu'), 'Enter 로 열리지 않았다');
      key(A, doc.activeElement, 'ArrowDown');
      assert.strictEqual(doc.activeElement, A.$('#awImSrcMenu [data-awimsrc="daily"]'), '↓ 로 다음 줄로 가지 않았다');
      key(A, doc.activeElement, 'Enter'); await tick(40);
      assert.ok(!shown(A, '#awImSrcMenu') && doc.activeElement === src, '고른 뒤 닫히고 초점이 출처 단추로 돌아오지 않았다');
      assert.deepStrictEqual([src.textContent, A.ev('AWE.im.src'), A.$('#awImWk').textContent], ['일간 보고 ▾', 'daily', '10/26~10/31'], '일간 보고로 바꾸면 기본 주가 편집 중인 주가 아니다');
      assert.strictEqual(A.ev("localStorage.getItem('tc_awImSrc:7')"), 'daily', '고른 출처를 이 계정에 기억하지 않았다');
      assert.strictEqual(A.ev('AWE.im.mon'), MON);
      //  ✓ 가 옮겨 가고, Esc 는 메뉴만 닫고 초점을 단추로
      key(A, src, 'ArrowDown');
      assert.ok(shown(A, '#awImSrcMenu'), '↓ 로 열리지 않았다');
      assert.deepStrictEqual(checked(), ['weekly:false', 'daily:true'], '✓ 가 고른 출처로 옮겨 가지 않았다');
      key(A, doc.activeElement, 'Escape');
      assert.ok(!shown(A, '#awImSrcMenu') && shown(A, '#awEd') && doc.activeElement === src, 'Esc 가 출처 메뉴만 닫고 초점을 단추로 돌리지 않았다');
      //  한 번에 하나: 메뉴를 열면 달력이 닫히고, 달력을 열면 메뉴가 닫힌다
      A.$('#awImWkBtn').click();
      assert.ok(shown(A, '#awImCal'));
      src.click();
      assert.ok(shown(A, '#awImSrcMenu') && !shown(A, '#awImCal'), '출처 메뉴를 열었는데 가져오기 달력이 열려 있다');
      A.$('#awWeekBtn').click();
      assert.ok(shown(A, '#awWCal') && !shown(A, '#awImSrcMenu'), '맨 위 달력을 열었는데 출처 메뉴가 열려 있다');
      A.ev("awWpToggle(awWp('head'), false)");
      //  같은 출처를 다시 골라도 주는 그대로
      A.ev("AWE.im.mon = '2026-10-05'; awImRender()");
      src.click(); A.$('#awImSrcMenu [data-awimsrc="daily"]').click();
      assert.strictEqual(A.ev('AWE.im.mon'), '2026-10-05', '같은 출처를 다시 골랐는데 주가 바뀌었다');
      //  처리 중: 단추가 꺼지고 열리지 않으며, 열린 메뉴는 닫힌다
      src.click(); A.ev('awSetBusy(true)');
      assert.ok(!shown(A, '#awImSrcMenu') && src.disabled, '처리 중에 출처 메뉴가 열려 있거나 단추가 켜져 있다');
      A.ev('awImSrcOpen(true)');
      assert.ok(!shown(A, '#awImSrcMenu'), '처리 중에 출처 메뉴가 열렸다');
      A.ev('awSetBusy(false)');
      assert.strictEqual(src.disabled, false);
      //  미리보기 탭으로 바꾸면 닫힌다
      src.click(); A.$('#awPanel [data-awtab="pv"]').click();
      assert.ok(!shown(A, '#awImSrcMenu') && !A.ev('AWE.im.menu'), '미리보기로 바꿨는데 출처 메뉴가 열려 있다');
      //  다른 주를 열면 기억한 출처의 기본 주(일간 보고면 그 주). 다른 계정은 처음 주간 보고
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(LASTMON)) + ')'); await tick(40);
      assert.deepStrictEqual([A.ev('AWE.mon'), A.ev('AWE.im.src'), A.ev('AWE.im.mon')], [LASTMON, 'daily', LASTMON], '다른 주를 열면 기억한 출처의 기본 주가 아니다');
      A.ev("localStorage.setItem('tc_awImSrc:7', 'weekly')");
      A.ev('__attendWinOpen(' + JSON.stringify(wpayload(MON)) + ')'); await tick(40);
      assert.deepStrictEqual([A.ev('AWE.im.src'), A.ev('AWE.im.mon')], ['weekly', LASTMON]);
      A.ev("localStorage.setItem('tc_awImSrc:7', 'daily'); ATW.ctx.me = { userId: 8, loginId: 'other', name: '다른 사람' }");
      assert.strictEqual(A.ev('awImSrcLoad()'), 'weekly', '다른 계정이 이 계정의 출처 기억을 쓴다');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  //  일간 보고(F12): 주 고르기는 편집 중인 주까지, 읽기 전용 폼(메모 맨 앞, 같은 줄은 한 번, 머리 줄은 남김, 시간 합계), 주마다 한 번 읽기, 없음과 꺼짐
  async function imDailyCheck(A) {
    await openA(A);
    A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
    A.$('#awImSrc').click(); A.$('#awImSrcMenu [data-awimsrc="daily"]').click(); await tick(40);
    //  이번 주(편집 중인 주): 열 때 자동 채움이 읽은 것을 쓴다(다시 읽지 않는다)
    assert.strictEqual(A.evJSON("__calls.filter(function(c){ return c[0] === 'reportDailyList'; }).length"), 1, '편집 중인 주의 일간 보고를 다시 읽었다');
    assert.strictEqual(A.$('#awImNf .nf-subj').textContent, '10월 다섯째주 일간 보고 2일');
    assert.ok(!A.$('#awImAll').disabled && A.$('#awImNext').disabled, '이번 주 일간 보고인데 단추가 꺼졌거나 다음 주로 갈 수 있다');
    //  달력: 편집 중인 주는 고를 수 있고 그 뒤는 꺼짐
    A.$('#awImWkBtn').click();
    assert.ok(A.$(`#awImCal tr[data-awpick="${MON}"]`) && A.$(`#awImCal tr[data-awpick="${MON}"]`).classList.contains('sel'), '일간 보고 달력에서 편집 중인 주를 고를 수 없다');
    A.$('#awImCal [data-awcm="1"]').click();
    assert.strictEqual(A.$('#awImCal tr[data-awpick]'), null, '일간 보고 달력에서 편집 중인 주 뒤를 고를 수 있다');
    A.$('#awImCal [data-awcm="-1"]').click();
    A.$('#awImCal td[data-pd="2026-10-13"]').click(); await tick(40);
    assert.deepStrictEqual([A.ev('AWE.im.mon'), A.$('#awImWk').textContent], [DW, '10/12~10/17']);
    assert.ok(A.evJSON('__calls').some((c) => c[0] === 'reportDailyList' && c[1].from === DW && c[1].to === '2026-10-17' && c[1].detail === true), '고른 주의 일간 보고를 메모와 줄까지 읽지 않았다');
    const box = (k) => A.$(`#awImNf .nf-box[data-nf="${k}"]`).textContent;
    assert.strictEqual(A.$('#awImNf .nf-subj').textContent, '10월 셋째주 일간 보고 3일', '제목이 <주 제목> 일간 보고 n일 이 아니다');
    assert.strictEqual(box('진행사항'), IMD_PROG, '메모 맨 앞, 과제마다 날짜 순 글(같은 줄은 한 번, 머리 줄은 남김)이 아니다');
    assert.strictEqual(box('과제투입시간'), '[알파] : 8\n[베타] : 2\n-----\n합계 : 10', '과제별 시간 합계와 합계가 아니다');
    assert.deepStrictEqual([box('미처리사항'), box('차주계획'), box('회의내용')], ['', '', '']);
    assert.ok(!A.$('#awImp input, #awImp textarea'), '읽기만인데 입력 칸이 있다');
    //  ‹ 로 일간 없는 주: 없음과 꺼진 단추. › 로 돌아오면 다시 읽지 않는다
    A.$('#awImPrev').click(); await tick(40);
    assert.ok(shown(A, '#awImNone') && !shown(A, '#awImNf') && A.$('#awImAll').disabled, '일간 보고 없는 주인데 없음과 꺼진 단추가 아니다');
    const n = A.evJSON('__calls').length;
    A.$('#awImNext').click(); await tick(40);
    assert.strictEqual(A.evJSON('__calls').length, n, '읽은 주를 다시 읽었다');
    assert.strictEqual(box('진행사항'), IMD_PROG);
  }
  test('(A) 가져오기 일간 보고(F12): 편집 중인 주까지 고르기, 읽기 전용 폼(메모 맨 앞, 같은 줄은 한 번, 머리 줄은 남김, 시간 합계), 주마다 한 번 읽기, 없음과 꺼짐', async () => {
    const A = bootAttend(app, 'blk', REPD);
    try { await imDailyCheck(A); assert.deepStrictEqual(A.errors, []); } finally { A.close(); }
  });
  test('(A) 일간 보고 넣기(자유 입력): 진행사항 끝에 붙이고 시간은 그 주 과제별 합계로 바꾸며(F20) 차주계획, 회의내용은 그대로', async () => {
    const A = bootAttend(app, 'free', REPD);
    try {
      await openA(A);
      const b = A.evJSON('awCur()');
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImSrc').click(); A.$('#awImSrcMenu [data-awimsrc="daily"]').click();
      A.ev(`awImPick('${DW}')`); await tick(40);
      A.$('#awImAll').click();
      assert.strictEqual(A.ev('AWE.prog'), b.prog + '\n' + IMD_PROG, '진행사항 끝에 붙이지 않았다');
      assert.strictEqual(A.$('#awProg').value, A.ev('AWE.prog'));
      assert.deepStrictEqual([A.ev('AWE.plan'), A.ev('AWE.meet')], [b.plan, b.meet], '차주계획이나 회의내용을 건드렸다');
      //  10/12 주 일간 합계 알파 8, 베타 2 로 바뀌고(더하지 않음) 휴가는 그대로
      assert.deepStrictEqual([A.evJSON('AWE.hrs'), A.evJSON('awHoursFor(AWE.hrs, AWE.hours)')], [['알파', '베타', '휴가'], { '알파': 8, '베타': 2, '휴가': 2 }], '일간 보고 시간 합계로 바꾸지 않았다');
      assert.strictEqual(A.$('#awHSum').textContent, '합계 12시간');
      assert.strictEqual(A.$('#awMsg').textContent, '10/12~10/17 일간 보고 넣음');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(A) 일간 보고 넣기(과제별): 과제마다 진행사항 끝, 메모는 맨 앞 과제, 시간은 그 주 과제별 합계로 바꾸고 목록에 없는 과제는 그 시간으로 블록(F20), 다른 칸 그대로, 맨 앞 과제 고름', async () => {
    const A = bootAttend(app, 'blk', REPD);
    try {
      await openA(A);
      const tasks = () => A.evJSON('AWE.blk.tasks.map(function(t){ return [t.name, t.prog, t.todo, t.plan, t.hours]; })');
      A.ev("AWE.blk.tasks = AWE.blk.tasks.filter(function(t){ return t.name !== '베타'; }); awBlkPick('')");
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImSrc').click(); A.$('#awImSrcMenu [data-awimsrc="daily"]').click();
      A.ev(`awImPick('${DW}')`); await tick(40);
      A.$('#awImAll').click();
      assert.deepStrictEqual(tasks(), [
        ['알파', '- 연동 환경 구축\n\n- 요구사항 구현\n* 대전 출장\n1. 설계\n  - 요구 정리\n2. 시험\n  - 단위 시험\n\n1. 설계\n  - 화면 시안', '', '', 8],
        ['베타', '- 회신', '', '', 2],
        ['감마', '', '', '', 0], ['휴가', '', '', '', 2],
      ], '과제마다 진행사항 끝에 붙이지 않았거나 없는 과제를 더하지 않았거나 시간이 그 주 합계(알파 8, 베타 2)가 아니다');
      assert.strictEqual(A.$('#awPSum').textContent, '합계 12시간', '합계를 다시 그리지 않았다');
      assert.deepStrictEqual([A.ev('AWE.view'), A.ev('AWE.cur')], ['task', '알파'], '넣은 뒤 맨 앞 과제를 고르지 않았다');
      assert.strictEqual(A.ev('AWE.meet'), '', '회의내용을 건드렸다');
      assert.strictEqual(A.$('#awMsg').textContent, '10/12~10/17 일간 보고 넣음');
      assert.deepStrictEqual(A.errors, []);
    } finally { A.close(); }
  });
  test('(B) 가져오기 일간 보고(브라우저, 읽을 곳 없음): 이번 주가 기본이고 없음과 꺼진 단추', () => {
    const X = bootBrowser();
    try {
      openWeekB(X);
      X.$('#awPanel [data-awtab="imp"]').click();
      X.$('#awImSrc').click(); X.$('#awImSrcMenu [data-awimsrc="daily"]').click();
      assert.strictEqual(X.$('#awImWk').textContent, '10/26~10/31');
      assert.ok(shown(X, '#awImNone') && !shown(X, '#awImNf') && X.$('#awImAll').disabled);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('변이 B8: 일간 보고 가져오기가 같은 줄을 거르지 않으면 일간 보고 검사가 잡는다', async () => {
    const bad = mutate(app, "awDailyCollect(rows, names, awProjectsAll(), { uniq: true })", "awDailyCollect(rows, names, awProjectsAll())");
    const A = bootAttend(bad, 'blk', REPD);
    try { await assert.rejects(() => imDailyCheck(A), /같은 줄은 한 번/, '변이가 잡히지 않았다'); } finally { A.close(); }
  });
  test('변이 B4: 가져오기가 공통 글을 버리면 과제별 가져오기 검사가 잡는다', async () => {
    const bad = mutate(app, "    if(c){ if(first) first[k] = awJoinText(first[k], c); else lost = true; }\n", '');
    const A = bootAttend(bad, 'blk', REPIM);
    try {
      await openA(A);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImAll').click();
      assert.notStrictEqual(A.ev('AWE.blk.tasks[0].todo'), '공통 미처리\n- 못 한 일', '변이가 공통 글을 버리지 않았다(검사가 이 변이를 못 잡는다)');
    } finally { A.close(); }
  });
  test('변이 B5: 자유 입력 가져오기가 미처리사항을 진행사항에 넣으면 검사가 잡는다', async () => {
    const bad = mutate(app, "    if(g.prog) AWE.prog = awJoinText(AWE.prog, g.prog);\n", "    if(g.prog) AWE.prog = awJoinText(AWE.prog, g.prog + '\\n' + g.todo);\n");
    const A = bootAttend(bad, 'free', REPIM);
    try {
      await openA(A);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImAll').click();
      assert.ok(/못 한 일/.test(A.ev('AWE.prog')), '변이가 미처리사항을 넣지 않았다(검사가 이 변이를 못 잡는다)');
    } finally { A.close(); }
  });
  test('(U) 가져올 시간(F20): 시간 줄을 먼저, 없으면 과제투입시간 글의 [과제] : n, 0 시간은 뺀다', () => {
    const X = bootBrowser();
    try {
      assert.deepStrictEqual(X.evJSON("awImHours({ hours: null, content: '[알파] : 3\\n[베타] : 0\\n[휴가] : 1.5\\n-----\\n합계 : 4.5' })"), { '알파': 3, '휴가': 1.5 }, '시간 줄이 없을 때 글에서 읽지 않았다');
      assert.deepStrictEqual(X.evJSON("awImHours({ hours: [{ name: '알파', hours: 5 }, { name: '베타', hours: 0 }], content: '[알파] : 3' })"), { '알파': 5 }, '시간 줄을 먼저 쓰지 않았다');
      assert.deepStrictEqual(X.evJSON("awImHours({ hours: [], content: '[감마] : 2' })"), { '감마': 2 }, '빈 시간 줄이면 글에서 읽지 않았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
  test('변이 B9: 가져온 시간을 바꾸지 않고 더하면 과제별 가져오기 시간 검사가 잡는다', async () => {
    const bad = mutate(app, "if(t) t.hours = hs[n];", "if(t) t.hours += hs[n];");
    const A = bootAttend(bad, 'blk', REPIM);
    try {
      await openA(A);
      A.$('#awPanel [data-awtab="imp"]').click(); await tick(40);
      A.$('#awImAll').click();
      assert.notStrictEqual(A.ev("AWE.blk.tasks[0].hours"), 8, '변이가 시간을 더하지 않았다(검사가 이 변이를 못 잡는다)');
    } finally { A.close(); }
  });
  test('변이 B3: 못 찾은 글(공통 글)을 버리면 나누기 검사가 잡는다', () => {
    const bad = mutate(app, "    if(c && tasks.length) tasks[0][k] = tasks[0][k] ? c + '\\n' + tasks[0][k] : c;\n", '');
    const X = bootBrowser(bad);
    try { assert.notStrictEqual(X.ev(`awBlkFromTexts({ prog: '앞 글\\n[알파]\\n- x', todo: '', plan: '', hrs: [], hours: {} }, ${JSON.stringify(PROJ)}, {}).tasks[0].prog`), '앞 글\n- x'); } finally { X.close(); }
  });
}
