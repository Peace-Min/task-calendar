// 일간 보고 창 회의 피드백 1차(docs/FEEDBACK-1118-ATTEND.md 7절, 항목 7, 8, 9, 10, 12, 상태 모델 docs/ATTEND-DAILY-STATES.md 4, 4-1).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것(jsdom 브라우저, HOST=false):
//   7  가져오기 출처 이름은 "개인 일정"(내부 값 cal 그대로), 일간 창에 "캘린더 기록" 글이 없다.
//   8  [전체 초기화] 대신 [작성 취소](#atCancel): 고친 것이나 임시 저장이 있을 때만 눌림, 누르면 임시 저장을 지우고 처음 상태로(보고한 날은 보낸 내용).
//      머리 상태(#atState): 빈칸(미보고), 작성 중, 완료, 수정 중. title 에 보낸 시각과 임시 저장 시각. 아래 줄의 #atSent, #atSaved 는 없고 #atHours 는 있다.
//   9  일간 패널에 탭 줄과 미리보기가 없다(주간 미리보기 [data-awtab="pv"] 는 있다).
//   10 근태 선택 상자에 조퇴, 지각, 지각+야근, 병가(7, 9, 10, 11)가 없다. 그 값으로 보낸 날은 그날만 보이고 그대로 보낸다.
//   12 0시간이고 내용 없는 블록은 글과 줄에서 빠지고, 과제 미정이어도 막지 않는다. 모두 빈 블록이면 "보낼 과제가 없습니다".
//      보내기 성공 뒤 새 처음 상태와 화면은 보낸 블록만.
// ★ 회사 사이트에는 아무것도 보내지 않는다. 과제 이름은 가짜다.
// 생략 규약: jsdom 이 없으면 등록되지 않고 skip(판정 없음)으로 계수된다.
import { test, skip, assert, loadPageSource, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadPageSource('main');

const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('attendance-1118: jsdom 미설치, 일간 보고 1차 피드백 계약을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  function boot() {
    const errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => { const s = String(e && (e.stack || e.message) || e); if (!/Not implemented/.test(s)) errors.push(s); });
    const dom = new JSDOM(app, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: vc,
      beforeParse(win) {
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.open = () => null;
      },
    });
    const w = dom.window;
    const X = { w, doc: w.document, errors, ev: (c) => w.eval(c), evJSON: (c) => JSON.parse(w.eval('JSON.stringify(' + c + ')')),
      $: (s) => w.document.querySelector(s), close: () => { try { w.close(); } catch (_) {} } };
    X.T = X.ev('todayYmd()');
    const CA = '2026-07-01T00:00:00.000Z';
    const E = (o) => Object.assign({ allDay: true, startTime: '', endTime: '', location: '', memo: '', hours: null, endDate: '', recur: null, recurExcept: [], createdAt: CA, updatedAt: CA }, o);
    const st = {
      categories: [
        { id: 'c-m', name: '계측 플랫폼 구축', color: '#3e5be0', desc: '', createdAt: CA },
        { id: 'c-f', name: '현장 점검 앱 2차', color: '#2e9e6b', desc: '', createdAt: CA },
        { id: 'c-q', name: '품질 지표 정비', color: '#d97706', desc: '', createdAt: CA },
      ],
      entries: [E({ id: 'e-1', date: X.T, title: '센서 연동 검토', categoryId: 'c-m' }), E({ id: 'e-2', date: X.T, title: '점검표 화면', categoryId: 'c-f' })],
      todos: [], rooms: [], attendance: {},
    };
    X.ev('state = ' + JSON.stringify(st) + ';');
    X.ev("(function(){ for(var i=localStorage.length-1;i>=0;i--){ var k=localStorage.key(i); if(k && (k.indexOf('tc_attDraft:')===0 || k.indexOf('tc_pcal:')===0)) localStorage.removeItem(k); } })()");
    X.ev("pcSetTab('attend')");
    X.KEY = 'tc_attDraft:me:' + X.T;
    return X;
  }
  const open = (X, saved, date) => X.ev(`atShowEditor(atBuildPayload(${JSON.stringify(date || X.T)}, ${JSON.stringify(saved || null)}, false))`);
  const input = (X, sel, v) => { const e = X.$(sel); e.value = v; e.dispatchEvent(new X.w.Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
  const typeBlock = (X, i, v) => input(X, `#atBlocks textarea[data-bt="${i}"]`, v);
  const setHours = (X, i, v) => input(X, `#atBlocks input[data-bh="${i}"]`, String(v));
  const blk = (X) => X.evJSON('ATE.blocks.map(function(b){ return { name: b.name, hours: b.hours, text: b.text }; })');
  const draft = (X) => X.ev(`localStorage.getItem(${JSON.stringify(X.KEY)})`);
  const state = (X) => [X.$('#atState').textContent, X.$('#atState').title];
  const SV = { status: '1', overtime: 0, content: '[계측 플랫폼 구축] : 6\n- 센서 연동\n\n[현장 점검 앱 2차] : 2\n- 점검표', sentAt: '2026-11-18T09:05:00.000Z' };

  test('(7) 가져오기 출처는 개인 일정과 이전 보고(내부 값 cal, prev 그대로), 일간 창에 캘린더 기록 글이 없다', () => {
    const X = boot();
    try {
      open(X);
      assert.deepStrictEqual(X.evJSON("[].map.call(document.querySelectorAll('#atEd [data-atsrc]'), function(b){ return b.dataset.atsrc + ':' + b.textContent; })"), ['cal:개인 일정', 'prev:이전 보고']);
      assert.ok(!X.$('#atEd').textContent.includes('캘린더 기록'), '일간 창에 캘린더 기록 글이 있다');
      //  다른 날짜 개인 일정을 못 가져왔을 때의 안내도 개인 일정
      X.ev("ATE.srcDate = addDays(ATE.date, -3); ATE.cal = { date: ATE.srcDate, source: null, loading: true, err: '', wd: null }; atPanelRender()");
      assert.strictEqual(X.$('#atCards').textContent, '개인 일정을 가져오는 중입니다.');
      X.ev("ATE.cal.loading = false; atPanelRender()");
      assert.ok(X.$('#atCards').textContent.startsWith('개인 일정을 가져오지 못했습니다.'));
      assert.ok(!/캘린더 기록을 가져오/.test(app), '캘린더 기록을 가져오는 안내가 남아 있다');
      //  월간 출처 [캘린더 기록]은 뜻이 달라 그대로다
      assert.ok(app.includes('캘린더 기록 = 이 앱 주간보고 DB'), '월간 출처 설명이 바뀌었다(범위 밖)');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(8) 머리 상태 넷: 미보고 빈칸, 작성 중, 완료, 수정 중. title 에 보낸 시각과 임시 저장 시각. 아래 줄은 합계만', async () => {
    const X = boot();
    try {
      open(X);
      assert.ok(X.$('#atEdDate').nextElementSibling === X.$('#atNext') && X.$('#atState').previousElementSibling === X.$('#atEdDate').parentElement, '상태 글자가 날짜 옆(날짜 이동 묶음 바로 뒤)에 있지 않다');
      assert.ok(X.$('#atState').classList.contains('at-ed-state'));
      assert.strictEqual(X.$('#atSent'), null); assert.strictEqual(X.$('#atSaved'), null);
      assert.ok(X.$('#atHours') && X.$('.at-stat').children.length === 1, '아래 줄에 합계 말고 다른 것이 있다');
      assert.deepStrictEqual(state(X), ['', ''], '미보고 날의 상태가 빈칸이 아니다');
      typeBlock(X, 0, '- 고친 줄');
      assert.strictEqual(state(X)[0], '작성 중', '고치면 바로 작성 중이 아니다');
      await tick(1100);
      assert.ok(/^이 PC에 임시 저장 \d{4}-\d\d-\d\d \d\d:\d\d$/.test(state(X)[1]), '임시 저장 시각이 title 에 없다: ' + state(X)[1]);
      //  보고한 날
      open(X, SV, X.ev('addDays(todayYmd(), -1)'));
      const sent = '보낸 시각 ' + X.ev(`atSentLabel(${JSON.stringify(SV.sentAt)})`);
      assert.deepStrictEqual(state(X), ['완료', sent]);
      setHours(X, 0, '5');
      await tick(1100);
      assert.strictEqual(state(X)[0], '수정 중');
      assert.ok(state(X)[1].startsWith(sent + ', 이 PC에 임시 저장 '), '보낸 시각과 임시 저장 시각이 쉼표로 이어지지 않았다: ' + state(X)[1]);
      //  고쳐서 보낸 내용과 같아지면 완료로 돌아간다
      setHours(X, 0, '6');
      assert.deepStrictEqual(state(X), ['완료', sent]);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(8) [작성 취소]: 깨끗하면 잠김, 고치면 켜짐, 누르면 임시 저장 키를 지우고 처음 상태, 다시 열어도 임시 저장 없음(미보고 빈칸, 보고한 날 완료)', async () => {
    const X = boot();
    try {
      assert.strictEqual(X.$('#atReset'), null, '[전체 초기화]가 남아 있다');
      open(X);
      const c = () => X.$('#atCancel');
      assert.strictEqual(c().disabled, true, '깨끗한데 작성 취소가 켜져 있다');
      const base = blk(X);
      assert.deepStrictEqual(base.map((b) => b.name), ['계측 플랫폼 구축', '현장 점검 앱 2차'], '처음 블록이 개인 일정 불러오기가 아니다');
      typeBlock(X, 0, '- 바꾼 글'); input(X, '#atStatus', '4'); input(X, '#atBlocks textarea[data-memo]', '* 외근');
      X.ev("ATE.src = 'prev'; ATE.srcDate = addDays(ATE.date, -2); ATE.opt.skip = false; atPanelRender()");
      assert.strictEqual(c().disabled, false, '고쳤는데 작성 취소가 잠겨 있다');
      await tick(1100);
      assert.ok(draft(X), '임시 저장이 없다');
      c().click();
      assert.strictEqual(draft(X), null, '임시 저장 키가 남았다');
      assert.deepStrictEqual(blk(X), base, '처음 블록으로 돌아가지 않았다');
      assert.deepStrictEqual([X.ev('ATE.memo'), X.$('#atStatus').value, X.ev('ATE.src'), X.ev('ATE.srcDate'), X.evJSON('ATE.opt')],
        ['', '1', 'cal', X.T, { event: true, todo: true, skip: true, desc: true }], '메모, 근태, 가져오기 패널이 처음 값이 아니다');
      assert.strictEqual(X.$('#atEd [data-atsrc="cal"]').getAttribute('aria-pressed'), 'true', '패널 출처 단추가 개인 일정으로 돌아가지 않았다');
      assert.deepStrictEqual([X.ev('atDirty()'), c().disabled, state(X)[0]], [false, true, '']);
      await tick(1100);
      assert.strictEqual(draft(X), null, '작성 취소 뒤에 임시 저장이 다시 생겼다');
      X.$('#atClose').click();
      X.ev(`atOpen(${JSON.stringify(X.T)})`);
      assert.deepStrictEqual([blk(X), state(X)[0], draft(X)], [base, '', null], '다시 열었는데 임시 저장이나 작성 중이 남았다');
      //  보고한 날: 수정 중에서 작성 취소 = 보낸 내용과 완료
      const D = X.ev('addDays(todayYmd(), -1)'), KD = 'tc_attDraft:me:' + D;
      open(X, SV, D);
      const sentBlocks = blk(X);
      setHours(X, 1, '3'); typeBlock(X, 0, '- 다시 쓴 줄');
      await tick(1100);
      assert.ok(X.ev(`localStorage.getItem(${JSON.stringify(KD)})`));
      assert.strictEqual(state(X)[0], '수정 중');
      c().click();
      assert.deepStrictEqual([blk(X), state(X)[0], X.ev(`localStorage.getItem(${JSON.stringify(KD)})`)], [sentBlocks, '완료', null], '보고한 날의 작성 취소가 보낸 내용으로 돌아가지 않았다');
      open(X, SV, D);
      assert.deepStrictEqual([blk(X), state(X)[0]], [sentBlocks, '완료']);
      //  다시 열 때 그대로 남아 있던 임시 저장(고친 것은 없는 화면)에서도 켜진다
      X.ev(`attDraftPut(${JSON.stringify(D)}, { memo: '', blocks: [{ name: '계측 플랫폼 구축', catId: 'c-m', hours: 1, text: '' }], status: '1', overtime: 0 })`);
      open(X, SV, D);
      assert.deepStrictEqual([state(X)[0], c().disabled], ['수정 중', false]);
      c().click();
      assert.deepStrictEqual([blk(X), state(X)[0]], [sentBlocks, '완료']);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(9) 일간 패널에 탭 줄과 미리보기가 없다, 주간 미리보기 탭은 그대로다', () => {
    const X = boot();
    try {
      open(X);
      assert.strictEqual(X.doc.querySelectorAll('#atPanel [data-attab], #atPreview, #atPanel [role="tablist"]').length, 0, '일간 패널에 탭이나 미리보기가 있다');
      assert.strictEqual(X.$('#atPanel').getAttribute('aria-label'), '가져오기 패널');
      assert.ok(X.$('#awEd [data-awtab="pv"]') && X.$('#awPreview, #awEd .aw-preview, #awEd [data-awtab="imp"]'), '주간 미리보기 탭이 사라졌다');
      assert.strictEqual(X.ev('typeof awPvSchedule'), 'function');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(10) 근태 선택 상자: 조퇴, 지각, 지각+야근, 병가는 숨기고(야근은 남김), 그 값으로 보낸 날은 그날만 보이고 그대로 보낸다', () => {
    const X = boot();
    try {
      open(X);
      const opts = () => X.evJSON("[].map.call(document.querySelectorAll('#atStatus option'), function(o){ return o.value; })");
      assert.deepStrictEqual(opts(), ['1', '2', '3', '4', '5', '6', '12'], '숨긴 값이 보이거나 남길 값이 빠졌다');
      assert.deepStrictEqual(X.evJSON('ATTEND_STATUS.map(function(s){ return s.v; })'), ['1', '2', '3', '4', '5', '6', '12', '7', '9', '10', '11'], '코드 체계(ATTEND_STATUS)가 바뀌었다');
      assert.ok(X.ev("['7', '9', '10', '11'].every(function(v){ return ATTEND_STATUS_SET.has(v); })"), '검증 목록에서 숨긴 값이 빠졌다');
      open(X, Object.assign({}, SV, { status: '9' }), X.ev('addDays(todayYmd(), -1)'));
      assert.deepStrictEqual(opts(), ['1', '2', '3', '4', '5', '6', '12', '9'], '그날 값(지각)이 선택지에 없거나 다른 숨긴 값이 보인다');
      assert.strictEqual(X.$('#atStatus').value, '9');
      assert.strictEqual(X.$('#atStatus option[value="9"]').selected, true);
      assert.strictEqual(X.ev('atDirty()'), false, '숨긴 값으로 열기만 했는데 고친 것으로 본다');
      assert.strictEqual(X.evJSON('atBuildSubmit()').fields.status, '9', '고치지 않고 보내면 그 코드 그대로 나가야 한다');
      open(X, null, X.ev('addDays(todayYmd(), 3)'));
      assert.deepStrictEqual(opts(), ['1', '2', '3', '4', '5', '6', '12'], '다른 날에도 숨긴 값이 남았다');
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });

  test('(12) 빈 블록: 글과 줄에서 빠지고(같은 판정), 내용 있는 0시간은 남고, 빈 과제 미정은 막지 않고, 모두 비면 보낼 과제가 없다, 성공 뒤 화면과 처음 상태에서 빠진다', () => {
    const X = boot();
    try {
      const cp = (b) => X.ev(`atCompose(${JSON.stringify(b)}, '')`);
      const hp = (b) => X.evJSON(`atHoursPayload(${JSON.stringify(b)}).map(function(l){ return l.name; })`);
      const B = [{ name: '계측 플랫폼 구축', hours: 0, text: '  \n ' }, { name: '현장 점검 앱 2차', hours: 0, text: '- 점검표 검토' }, { name: '품질 지표 정비', hours: 2, text: '' }];
      assert.strictEqual(cp(B), '[현장 점검 앱 2차] : 0\n- 점검표 검토\n\n[품질 지표 정비] : 2', '빈 블록이 글에 들어갔거나 내용 있는 0시간, 시간만 있는 블록이 빠졌다');
      assert.deepStrictEqual(hp(B), ['현장 점검 앱 2차', '품질 지표 정비'], '보고 줄과 글의 판정이 다르다');
      assert.deepStrictEqual(X.evJSON(`${JSON.stringify(B)}.map(atBlockBlank)`), [true, false, false]);
      assert.strictEqual(X.ev("atBlockBlank({ name: '', hours: 0, text: '' })"), true);
      assert.strictEqual(X.ev("atBlockBlank({ name: '계측 플랫폼 구축', hours: 25, text: '' })"), false, '범위 밖 시간을 빈 블록으로 보았다(막아야 한다)');
      assert.ok(!/빈 과제는 `\[과제명\] : 0`/.test(app) && !/빈 과제\(내용 없음, 0시간\)는 `\[과제명\] : 0` 으로 보낸다/.test(app), '빈 과제를 : 0 으로 보낸다는 옛 주석이 남아 있다');

      open(X);
      X.ev('window.__cap = []; Platform.report.submitDaily = function(p){ __cap.push(JSON.parse(JSON.stringify(p))); };');
      X.ev("navigator.clipboard && (navigator.clipboard.writeText = function(){ return Promise.resolve(); })");
      //  모두 빈 블록이면 블록이 없는 것과 같다
      typeBlock(X, 0, ''); typeBlock(X, 1, '');
      X.ev("ATE.blocks.push({ name: '', catId: null, hours: 0, text: '', raw: '' }); atBlocksRender()");
      X.$('#atSend').click();
      assert.strictEqual(X.evJSON('__cap').length, 0, '빈 블록만 있는데 보냈다');
      assert.ok(X.$('#atMsg').textContent.startsWith('보낼 과제가 없습니다.'), '모두 빈 블록인데 보낼 과제가 없다는 안내가 아니다: ' + X.$('#atMsg').textContent);
      //  내용을 쓰면 보낸다. 빈 과제 미정 블록과 빈 블록은 막지 않고 빠진다
      typeBlock(X, 1, '- 점검표 화면');
      setHours(X, 1, '8');
      X.$('#atSend').click();
      assert.strictEqual(X.evJSON('__cap').length, 1, '빈 과제 미정 블록이 보내기를 막았다');
      const s = X.evJSON('__cap[0]');
      assert.strictEqual(s.fields.content, '[현장 점검 앱 2차] : 8\n- 점검표 화면');
      assert.deepStrictEqual(s.hours.map((h) => h.name), ['현장 점검 앱 2차']);
      //  성공 회신(위젯과 같은 처리)을 흉내 낸다: 화면과 새 처음 상태는 보낸 블록만
      X.ev("ATE.sending = true; ATE.armed = true; atOnNetcusResult(true, '보고했습니다')");
      assert.deepStrictEqual(X.evJSON('ATE.blocks.map(function(b){ return b.name; })'), ['현장 점검 앱 2차'], '성공 뒤 화면에 빈 블록이 남았다');
      assert.deepStrictEqual(X.evJSON('ATE.base.blocks.map(function(b){ return b.name; })'), ['현장 점검 앱 2차'], '새 처음 상태에 빈 블록이 남았다');
      assert.deepStrictEqual([X.ev('atDirty()'), X.$('#atState').textContent, X.$('#atCancel').disabled], [false, '완료', true]);
      assert.deepStrictEqual(X.errors, []);
    } finally { X.close(); }
  });
}
