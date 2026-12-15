// 값에 따라 UI 자리가 움직이는 곳 고치기(docs/UI-SHIFT-FIX-1202.md, 근거 docs/UI-SHIFT-AUDIT-1202.md, 2026-12-02).
//
// 지키는 것(감사 번호):
//   바쁨 단추(1, 2, 4 와 Excel 추출, 인트라넷에서 확인): 일하는 동안 단추 글자를 바꾸지 않는다(흐림만). 진행은 그 화면의 안내 줄.
//     알릴 다른 자리가 없는 곳([로그인], 일정 폼 [저장])만 글자를 바꾸고 그 글자 폭을 min-width 로 처음부터 잡는다.
//   숫자 고정 폭(3, 6, 8, 9, 10, 12, 14), 글 칸 폭 예약(5, 13), 자리를 남기고 감추기(4 폴더 열기, 11 다른 사람 일정),
//   안내 글 칸(7), 연결 끊김 띠 상태 글 칸(15), 개인 패널 머리 공휴일 이름만 말줄임(잘림).
// 정적 계약은 CSS 규칙과 그리는 코드를 본다. jsdom 은 메인 창을 띄워 그린 결과(글자, 칸, title)를 본다. 폭과 자리 px 은 실위젯에서 잰다(문서 결과 절).
// 단계 B 셋째 걸음: jsdom 부팅은 메인 창 문서(loadPageSource('main'), mainSrc)로 한다. 정적 계약은 글만 읽고
//   관리 창의 [Excel 추출](runOfficialXlsxExport)과 "앱 전체" 바쁨 글자 검사를 함께 보므로 모든 화면을 합친 글(src)에 둔다.
import { test, skip, assert, loadAppSource, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const src = loadAppSource();
const mainSrc = loadPageSource('main');

function mutate(base, from, to) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${String(from).slice(0, 80)}`);
  return out;
}
//  JS 주석 제거(문자열과 템플릿 리터럴은 보존). 계약이 보는 것은 코드지 설명 글자가 아니다.
function stripJs(s) {
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < s.length) { if (s[j] === '\\') { j += 2; continue; } if (s[j] === c) { j++; break; } j++; }
      out += s.slice(i, j); i = j; continue;
    }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return out;
}
//  함수 본문(선언부터 다음 줄 첫 칸의 '}' 까지, 주석 제거)
function fnBody(s, sig) {
  const i = s.indexOf(sig);
  assert.ok(i >= 0, '함수를 찾지 못했다: ' + sig);
  const j = s.indexOf('\n}', i);
  return stripJs(s.slice(i, j + 2));
}
//  CSS 한 규칙의 선언(선택자 그대로, 처음 나온 것)
function rule(s, sel) {
  const k = s.indexOf('\n' + sel + '{');
  assert.ok(k >= 0, 'CSS 규칙이 없다: ' + sel);
  const a = k + sel.length + 2, b = s.indexOf('}', a);
  return s.slice(a, b);
}
const has = (decl, re, what) => assert.ok(re.test(decl), what + ': ' + decl);

/* ── 바쁨 단추 ───────────────────────────────────────────────────── */
function busyButtons(s) {
  const at = fnBody(s, 'function atSetBusy(on){'), aw = fnBody(s, 'function awSetBusy(on){');
  assert.ok(!/atSend[^\n]*textContent|보고하는 중/.test(at), '일간 [보고] 글자를 보내는 동안 바꾼다(감사 1번, [닫기]가 57px 밀린다)');
  assert.ok(!/awSend[^\n]*textContent|보고하는 중/.test(aw), '주간 [보고] 글자를 보내는 동안 바꾼다(감사 2번)');
  assert.ok(/atSetBusy\(true\); atMsg\('보고하는 중…', 'busy'\);/.test(s) && /awSetBusy\(true\); awMsg\('보고하는 중…', 'busy'\);/.test(s), '보내는 동안 진행을 안내 줄에 쓰지 않는다');
  const sv = fnBody(s, 'async function rptMSave(){');
  assert.ok(!/textContent/.test(sv) && /sv\.disabled = true/.test(sv), '월간 [DOCX 저장] 글자를 저장 중에 바꾼다(감사 4번) 또는 잠그지 않는다');
  const ex = fnBody(s, 'async function runOfficialXlsxExport(');
  assert.ok(!/b\.textContent/.test(ex) && /b\.disabled = true/.test(ex), '[Excel 추출] 글자를 추출 중에 바꾼다(진행은 #offMsg 가 이미 보인다)');
  const ib = fnBody(s, 'function intraBtnRender(b, show, opening, locked){');
  assert.ok(!/textContent/.test(ib), '[인트라넷에서 확인] 글자를 여는 동안 바꾼다');
  const io = fnBody(s, 'async function intraOpen(');
  assert.ok(/say\(INTRA_OPENING_MSG, 'busy'\)/.test(io) && /msgEl\.textContent = prev\.t/.test(io), '인트라넷을 여는 동안 안내 줄에 진행을 쓰고 열리면 되돌리지 않는다');
  //  앱 전체: 단추(.textContent) 를 '…중…' 으로 바꾸는 곳은 알릴 다른 자리가 없는 두 곳뿐이고, 둘 다 그 글자 폭을 잡는다
  const code = stripJs(s);
  const hits = code.split('\n').filter((l) => /(?:btn|\bb|sv)\.textContent = [^;]*중…?'/.test(l)).map((l) => l.trim());
  assert.deepStrictEqual(hits.map((l) => /'확인 중…'/.test(l) ? 'login' : /'저장 중…'/.test(l) ? 'pcf' : l).sort(), ['login', 'pcf'],
    '단추 글자를 바쁨 글자로 바꾸는 곳이 목록(로그인, 일정 폼 저장) 밖에 있다: ' + hits.join(' | '));
  has(rule(s, '#lgBtn'), /min-width:6em/, '[로그인] 폭을 "확인 중…" 폭으로 잡지 않는다');
  has(rule(s, '#pcfSave'), /min-width:6em/, '일정 폼 [저장] 폭을 "저장 중…" 폭으로 잡지 않는다');
}
test('바쁨 단추: 글자는 그대로(흐림만), 진행은 안내 줄, 예외 두 곳은 폭 고정', () => busyButtons(src));
test('변이: 바쁨 단추 글자를 되살리거나 폭 고정을 빼면 잡는다', () => {
  const S = (from, to) => assert.throws(() => busyButtons(mutate(src, from, to)));
  S("  ed.classList.toggle('busy', !!on);\n  if(!on){ atSyncNav();", "  const b = $('#atSend'); if(b) b.textContent = on ? '보고하는 중…' : '보고';\n  ed.classList.toggle('busy', !!on);\n  if(!on){ atSyncNav();");
  S("  ed.classList.toggle('busy', !!on);\n  if(!on && AWE.p){", "  const b = $('#awSend'); if(b) b.textContent = AWE.sending ? '보고하는 중…' : '보고';\n  ed.classList.toggle('busy', !!on);\n  if(!on && AWE.p){");
  S("if(sv) sv.disabled = true;", "if(sv){ sv.disabled = true; sv.textContent = '저장 중'; }");
  S("  if(b) b.disabled = true;   // 글자는 그대로(흐림만). 진행은 아래 #offMsg", "  if(b){ b.disabled = true; b.textContent = '추출 중…'; }   //");
  S("  b.disabled = !!(opening || locked);\n", "  b.disabled = !!(opening || locked);\n  b.textContent = opening ? '인트라넷 여는 중…' : '인트라넷에서 확인';\n");
  S('#pcfSave{min-width:6em}', '#pcfSave{}');
});

/* ── 숫자 고정 폭과 자리 예약(CSS, 그리는 코드) ───────────────────────── */
const LAYOUT = {
  //  3번 근태 일간 머리 날짜
  atDate(s) {
    const h = fnBody(s, 'function atDateLabelHtml(date){');
    assert.ok(/'년 <span class="dp-num">' \+ \(d\.getMonth\(\) \+ 1\) \+ '<\/span>월 <span class="dp-num">' \+ d\.getDate\(\) \+ '<\/span>일 \('/.test(h), '근태 머리 날짜의 달과 날 숫자가 dp-num 칸이 아니다');
    assert.ok(/de\.innerHTML = atDateLabelHtml\(ATE\.date\)/.test(stripJs(s)), '근태 머리 날짜를 atDateLabelHtml 로 그리지 않는다');
  },
  //  8번 월간 [작성 ▾]
  asDate(s) {
    const f = fnBody(s, 'function asDtSync(){');
    assert.ok(/e\.innerHTML = _rptMValid\(d\) \? '<span class="dp-num">' \+ \(\+d\.slice\(5, 7\)\) \+ '<\/span>월 <span class="dp-num">' \+ \(\+d\.slice\(8, 10\)\) \+ '<\/span>일'/.test(f), '월간 작성 날짜의 숫자가 dp-num 칸이 아니다');
  },
  //  4번 폴더 열기 자리
  openDir(s) { has(rule(s, '#rptmOpenDir.hidden'), /display:inline-flex !important;visibility:hidden/, '[폴더 열기]가 자리를 남기고 감추지 않는다'); },
  //  5번 확인 시각
  checked(s) {
    has(rule(s, '.pc-checked'), /min-width:9ch.*text-align:right.*tabular-nums/, '확인 시각 칸이 "확인 00:00" 폭이 아니다');
    assert.ok(!/\.pc-checked:empty\{display:none\}/.test(s), '빈 확인 시각 칸을 빼서 [메모 첫 줄 표시]가 59px 움직인다');
    assert.ok(/@media \(max-width:1100px\)\{ \.pc-checked\{display:none\} \}/.test(s), '1100px 이하 숨김 규칙이 없어졌다');
  },
  //  6번 이 달 합계
  monSum(s) {
    assert.ok(/'<span>보고 <b class="at-sum-d">' \+ nRep \+ '<\/b>일<\/span><span>초과 합계 <b class="at-sum-h">' \+ otSum \+ '<\/b>시간<\/span>'/.test(s), '이 달 합계 숫자에 고정 폭 칸이 없다');
    has(rule(s, '.at-sum b.at-sum-d'), /min-width:2ch/, '보고 일수가 두 자리 폭이 아니다');
    has(rule(s, '.at-sum b.at-sum-h'), /min-width:4\.5ch/, '초과 시간이 "000.0" 폭이 아니다');
    has(rule(s, '.at-sum b.at-sum-d,.at-sum b.at-sum-h'), /display:inline-block;text-align:right;font-variant-numeric:tabular-nums/, '합계 숫자가 오른쪽 정렬 고정 폭 칸이 아니다');
  },
  //  7번 근태 창 바닥 줄
  foot(s) {
    has(rule(s, '.at-ed-foot .at-msg'), /flex:1 1 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap/, '바닥 줄 안내 글이 남는 폭 말줄임 칸이 아니다');
    has(rule(s, '.at-ed-foot > .spacer'), /flex:none/, '바닥 줄 빈 칸이 남는 폭을 나눠 가져 [인트라넷에서 확인]이 줄 가운데에 선다');
    const am = fnBody(s, 'function atMsg(t, kind){');
    assert.ok(/if\(t\) m\.title = t;/.test(am), '일간 안내 글 전체를 title 로 주지 않는다');
    assert.ok(/function awMsg\(t, kind\)\{[^\n]*if\(t\) m\.title = t;/.test(s), '주간 안내 글 전체를 title 로 주지 않는다');
  },
  //  9번 과제 탭 n/m
  sideTab(s) { has(rule(s, '.pc-stabs .tab i'), /display:inline-block;min-width:7ch;text-align:left;font-variant-numeric:tabular-nums/, '[내 과제 n/m] 개수 칸이 고정 폭이 아니다'); },
  //  10번 기한 초과 n
  footN(s) { has(rule(s, '.dp-foot-n'), /min-width:3ch;.*tabular-nums/, '기한 초과 n 숫자가 세 자리 폭이 아니다'); },
  //  11번 다른 사람 일정
  peer(s) {
    //  2026-12-03 사용자: 자리만 남기고 감추던 것을 보이게 바꿨다(탭과 무관한 기능). 검색 자리는 과제 탭처럼 다른 사람 일정 옆 그대로
    assert.ok(!/body\.at-on[^{]*#btnPeerPick\b/.test(s), '근태 탭에서 다른 사람 일정을 숨긴다(검색만 동떨어진다)');
  },
  //  12번 n명
  members(s) { has(rule(s, '.pc-mbc'), /min-width:7ch;text-align:right;font-variant-numeric:tabular-nums/, '참여자 수 단추가 "128명" 폭이 아니다'); },
  //  13번 주간보고 카드 기간
  awPeriod(s) { has(rule(s, '.aw-cp'), /min-width:12ch/, '주간보고 카드 기간 칸이 가장 긴 기간 폭이 아니다'); },
  //  14번 시간 칩
  chipTime(s) {
    has(rule(s, '.chip.chip-timed .chip-t'), /display:none;min-width:4\.5ch;text-align:right;font-variant-numeric:tabular-nums/, '시간 칩 시각이 "10:00" 폭이 아니다');
    assert.ok(/@container \(min-width:103px\)\{ \.chip\.chip-timed \.chip-t\{display:block\} \}/.test(s) && /@container \(min-width:89px\)\{ \.chip\.chip-bar\.chip-timed \.chip-t\{display:block\} \}/.test(s), '좁은 칸 문턱(103, 89)이 바뀌었다');
  },
  //  15번 연결 끊김 띠
  unsaved(s) {
    const f = fnBody(s, 'function renderUnsavedBar(){');
    assert.ok(/ts\.id = 'dbUnsavedSt'; ts\.style\.cssText = 'display:inline-block;min-width:13em';/.test(f) && /t\.append\(tm, ' ', ts\)/.test(f), '상태 글 칸(#dbUnsavedSt)이 늘 같은 폭이 아니다');
    assert.ok(/ts\.textContent = __unsavedSt \? '\(' \+ __unsavedSt \+ '\)' : ''/.test(f) && !/t\.textContent =/.test(f), '상태 글을 띠 글 끝에 붙였다 뗐다 한다(띠 높이가 바뀐다)');
  },
  //  잘림: 개인 패널 머리
  dpHead(s) {
    assert.ok(s.includes('<div class="dp-date"${hol ? ` title="${esc(hol)}"` : \'\'}><span class="dp-dm">'), '날짜 칸 전체에 공휴일 이름 title 이 없다(기본 패널 폭에서는 이름 칸이 0 폭이다)');
    assert.ok(/<div class="dp-date"[^>]*><span class="dp-dm"><span class="dp-num">\$\{d\.getMonth\(\) \+ 1\}<\/span>월 <span class="dp-num">\$\{d\.getDate\(\)\}<\/span>일 <span class="dp-dow \$\{dowCls\}">\$\{CAL_DOW\[dow\]\}요일<\/span><\/span>\$\{hol \? `<span class="dp-hol" title="\$\{esc\(hol\)\}">/.test(s), '날짜와 요일이 한 칸(.dp-dm)이 아니거나 공휴일 이름에 title 이 없다');
    has(rule(s, '.dp-date'), /white-space:nowrap;display:flex;align-items:baseline/, '패널 머리가 한 줄 flex 가 아니다');
    has(rule(s, '.dp-dm'), /flex:none/, '날짜와 요일이 줄어든다');
    has(rule(s, '.dp-hol'), /min-width:0;overflow:hidden;text-overflow:ellipsis/, '공휴일 이름만 말줄임하지 않는다');
  },
};
for (const [k, f] of Object.entries(LAYOUT)) test('자리 고정 ' + k, () => f(src));
test('변이: 자리 고정 규칙을 예전으로 돌리면 잡는다', () => {
  const M = [
    ['atDate', "de.innerHTML = atDateLabelHtml(ATE.date)", 'de.textContent = atDateLabel(ATE.date)'],
    ['asDate', `'<span class="dp-num">' + (+d.slice(8, 10)) + '</span>일'`, `(+d.slice(8, 10)) + '일'`],
    ['openDir', '#rptmOpenDir.hidden{display:inline-flex !important;visibility:hidden}', '#rptmOpenDir.x{}'],
    ['checked', 'min-width:9ch;text-align:right;font-variant-numeric:tabular-nums}', '}\n.pc-checked:empty{display:none}'],
    ['monSum', '.at-sum b.at-sum-h{min-width:4.5ch}', '.at-sum b.at-sum-h{}'],
    ['foot', '.at-ed-foot .at-msg{flex:1 1 0;', '.at-ed-foot .at-msg{'],
    ['sideTab', 'margin-left:4px;display:inline-block;min-width:7ch;', 'margin-left:4px;'],
    ['footN', 'min-width:3ch;', 'min-width:1.3em'],
    ['peer', '\nbody:not(.at-on) #atView{', '\nbody.at-on #btnPeerPick{visibility:hidden}\nbody:not(.at-on) #atView{'],
    ['members', 'white-space:nowrap;min-width:7ch;text-align:right;font-variant-numeric:tabular-nums}', 'white-space:nowrap}'],
    ['awPeriod', 'white-space:nowrap;min-width:12ch}', 'white-space:nowrap}'],
    ['chipTime', 'display:none;min-width:4.5ch;', 'display:none;'],
    ['unsaved', "ts.style.cssText = 'display:inline-block;min-width:13em';", ''],
    ['dpHead', 'margin-left:8px;min-width:0;overflow:hidden;text-overflow:ellipsis}', 'margin-left:8px}'],
  ];
  for (const [k, from, to] of M) assert.throws(() => LAYOUT[k](mutate(src, from, to)), undefined, '변이를 잡지 못했다: ' + k);
});

/* ── jsdom: 그린 결과 ─────────────────────────────────────────────── */
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
const quietConsole = () => (jsdomMod && jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined);

if (!JSDOM) {
  skip('ui-shift-fix: jsdom 미설치. 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const META = { schemaVersion: '12', expectedSchema: '12', schemaMismatch: false, rev: 1, canWrite: true, userId: 7 };
  const CA = '2026-09-01T00:00:00Z';
  const DATA = {
    categories: [{ id: 'c-a', name: '알파', color: '#3e5be0', desc: '', gitRepo: '', svnRepo: '', createdAt: CA }],
    entries: [], todos: [], rooms: [],
  };
  function boot(source) {
    const dom = new JSDOM(source, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: quietConsole(),
      beforeParse(win) {
        win.chrome = { webview: { postMessage() {}, addEventListener() {}, removeEventListener() {} } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.Element.prototype.scrollIntoView = function(){};
        win.setTimeout = () => 0;
        win.clearTimeout = () => {};
      },
    });
    const w = dom.window;
    w.eval("hostRequest = function(){ return Promise.resolve({ ok: true }); };");
    w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
    return { w, doc: w.document, ev: (c) => w.eval(c), close: () => { try { w.close(); } catch (_) {} } };
  }
  async function withBoot(source, fn) {
    const W = boot(source);
    try { await settle(); return await fn(W); } finally { W.close(); }
  }
  const J = {
    //  잘림: 3월 2일(대체공휴일) 머리는 날짜와 요일 한 칸 + 공휴일 이름(title 전체). 글자는 예전과 같다
    async dpHead(source) {
      await withBoot(source, async (W) => {
        W.ev("view = {y:2026, m:2}; selectDate('2026-03-02');");
        const d = W.doc.querySelector('#dpHead .dp-date');
        assert.ok(d, '패널 머리 날짜가 없다');
        const dm = d.querySelector(':scope > .dp-dm'), hol = d.querySelector(':scope > .dp-hol');
        assert.ok(dm && dm.querySelector('.dp-dow') && dm.querySelectorAll('.dp-num').length === 2, '날짜와 요일이 한 칸(.dp-dm)에 있지 않다');
        assert.ok(hol && hol.title && hol.title === hol.textContent && hol.textContent.length > 0, '공휴일 이름 칸에 전체 이름 title 이 없다');
        assert.strictEqual(d.title, hol.textContent, '날짜 칸 전체에 공휴일 이름 title 이 없다(기본 패널 폭에서는 이름 칸이 0 폭이다)');
        assert.ok(/^3월 2일 월요일$/.test(dm.textContent), '날짜와 요일 글자가 바뀌었다: ' + dm.textContent);
        W.ev("selectDate('2026-03-03');");
        assert.ok(!W.doc.querySelector('#dpHead .dp-hol') && W.doc.querySelector('#dpHead .dp-dm'), '공휴일이 아닌 날 머리가 예전과 다르다');
      });
    },
    //  8번: 작성 날짜 칸. 글은 그대로, 숫자는 dp-num
    async asDate(source) {
      await withBoot(source, async (W) => {
        for (const [v, want] of [['2026-11-03', '11월 3일'], ['2026-11-30', '11월 30일'], ['2027-01-05', '1월 5일']]) {
          W.ev(`document.getElementById('rptmDate').value = '${v}'; asDtSync();`);
          const b = W.doc.getElementById('asDateTxt');
          assert.strictEqual(b.textContent, want, '작성 날짜 글자가 바뀌었다');
          assert.strictEqual(b.querySelectorAll('.dp-num').length, 2, v + ' 작성 날짜 숫자가 고정 폭 칸이 아니다');
        }
      });
    },
    //  3번: 근태 머리 날짜 글. 문서 제목 등에 쓰는 atDateLabel 과 같은 글
    async atDate(source) {
      await withBoot(source, async (W) => {
        for (const ds of ['2026-12-02', '2026-12-10', '2027-01-01']) {
          const host = W.doc.createElement('span'); host.innerHTML = W.ev(`atDateLabelHtml('${ds}')`);
          assert.strictEqual(host.textContent, W.ev(`atDateLabel('${ds}')`), ds + ' 머리 날짜 글이 atDateLabel 과 다르다');
          assert.strictEqual(host.querySelectorAll('.dp-num').length, 2, ds + ' 달과 날 숫자가 고정 폭 칸이 아니다');
        }
      });
    },
    //  15번: 띠의 상태 글 칸은 늘 있고(빈 값도) 같은 요소다. 띠 글은 예전 글과 같다
    async unsaved(source) {
      await withBoot(source, async (W) => {
        W.ev("__unsavedSt = ''; renderUnsavedBar();");
        const st0 = W.doc.getElementById('dbUnsavedSt');
        assert.ok(st0 && st0.style.display === 'inline-block' && st0.style.minWidth === '13em', '빈 상태에서도 상태 글 칸이 같은 폭으로 있어야 한다');
        assert.strictEqual(st0.textContent, '');
        W.ev("__unsavedSt = '서버에 연결 중…'; renderUnsavedBar();");
        const st1 = W.doc.getElementById('dbUnsavedSt');
        assert.ok(st1 === st0 && st1.textContent === '(서버에 연결 중…)', '상태 글이 같은 칸에 들어가지 않는다');
        assert.strictEqual(W.doc.getElementById('dbUnsavedText').textContent, W.ev('CONN_UNSAVED_MSG') + ' (서버에 연결 중…)', '띠 글이 예전 글과 다르다');
        W.ev("__unsavedSt = ''; renderUnsavedBar();");
        assert.ok(W.doc.getElementById('dbUnsavedSt') === st0 && st0.textContent === '', '상태 글을 지우면 칸만 남아야 한다');
      });
    },
  };
  for (const [k, f] of Object.entries(J)) test('jsdom ' + k, () => f(mainSrc));
  test('jsdom 변이: 예전 코드로 돌리면 그린 결과 시험이 잡는다', async () => {
    const R = async (k, from, to) => { let failed = false; try { await J[k](mutate(mainSrc, from, to)); } catch (_) { failed = true; } assert.ok(failed, '변이를 잡지 못했다: ' + k); };
    await R('dpHead', '<span class="dp-hol" title="${esc(hol)}">', '<span class="dp-hol">');
    await R('dpHead', '<div class="dp-date"${hol ? ` title="${esc(hol)}"` : \'\'}>', '<div class="dp-date">');
    await R('asDate', `'<span class="dp-num">' + (+d.slice(5, 7)) + '</span>월 <span class="dp-num">' + (+d.slice(8, 10)) + '</span>일'`, `(+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일'`);
    await R('atDate', `'년 <span class="dp-num">' + (d.getMonth() + 1) + '</span>월`, `'년 ' + (d.getMonth() + 1) + '</span>월`);
    await R('unsaved', "  if(ts) ts.textContent = __unsavedSt ? '(' + __unsavedSt + ')' : '';", "  if(tm) tm.parentNode.textContent = CONN_UNSAVED_MSG + (__unsavedSt ? ' (' + __unsavedSt + ')' : '');");
  });
}
