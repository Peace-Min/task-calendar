// 확인 창 버튼 줄 접힘 고침(docs/CONFIRM-WRAP.md, 2026-11-19)
//
// 이 파일이 존재하는 이유:
//   반복 일정 삭제 확인 창(취소, 반복 전체 삭제, 이 날짜만 삭제)이 380px 창에서 9px 모자라 마지막 버튼이 둘째 줄로 밀렸다.
//   ① 세 갈래 창(altLabel 있음)은 confirmBox 가 바닥 줄 취소(#cfCancel)를 숨긴다. 취소는 X, Esc, 바깥 클릭과 같은 일을 한다.
//      창을 돌려 쓰므로 두 버튼 창에서는 다시 보여야 한다.
//   ② 바닥 줄 맨 앞 빈 칸은 CSS 한 줄로 끈다(줄 바꿈 계산에서 gap 8px 만 먹는다).
//   배치 폭은 jsdom 에서 잴 수 없다. 여기서는 표시 여부와 결과값, 규칙의 존재만 본다.
//   ★ 검사와 변이가 같은 창구를 쓴다. 변이로 안 깨지는 검사는 장식이다.
import { test, skip, assert, loadAppSource, extractFunction, importOptional, useJsdom, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();
const jsdom = useJsdom(await importOptional('jsdom'));

//  앱의 #confirmModal 마크업을 그대로 오려 쓴다(사본은 낡는다).
function confirmModalHtml(src = app) {
  const start = src.indexOf('<div class="overlay hidden" id="confirmModal">');
  assert.ok(start >= 0, '#confirmModal 마크업을 찾지 못했다. 판정 불가');
  const end = src.indexOf('\n</div>', start);
  assert.ok(end > start, '#confirmModal 의 닫는 줄을 찾지 못했다. 판정 불가');
  return src.slice(start, end + '\n</div>'.length);
}

//  앱의 열기, 닫기 대역. 닫기는 X, 취소, Esc, 바깥 클릭 모두 closeOverlay 로 모인다.
function harnessJs(fnText) {
  return [
    'function $(s){ return document.querySelector(s); }',
    'function openModal(s){ document.querySelector(s).classList.remove("hidden"); }',
    'function closeOverlay(ov){ ov.classList.add("hidden"); }',
    fnText,
    'function __state(){',
    '  var c = document.querySelector("#confirmModal .modal-foot [data-close]");',
    '  var a = document.getElementById("cfAlt"), x = document.querySelector("#confirmModal .modal-head .x");',
    '  return { cancelShown: !!c && c.style.display !== "none", altShown: a.style.display !== "none",',
    '           altText: a.textContent, xShown: !!x && x.style.display !== "none" };',
    '}',
    //  steps: [{alt, close:"x"|"ok"|"alt"}] 를 차례로 열고 닫으며 열린 동안의 모양과 결과를 적는다.
    'window.__probe = async function(steps){',
    '  var out = [];',
    '  for (var i = 0; i < steps.length; i++){',
    '    var s = steps[i];',
    '    var p = confirmBox("반복 일정 삭제", "지울까요?", "이 날짜만 삭제", s.alt || undefined);',
    '    var st = __state();',
    '    if (s.close === "ok") document.getElementById("cfOk").onclick();',
    '    else if (s.close === "alt") document.getElementById("cfAlt").onclick();',
    '    else closeOverlay(document.getElementById("confirmModal"));',
    '    st.result = await p;',
    '    out.push(st);',
    '  }',
    '  return out;',
    '};',
  ].join('\n');
}

async function probe(steps, fnText = extractFunction(app, 'confirmBox')) {
  const fixture = '<!doctype html><html><body>' + confirmModalHtml() + '</body></html>';
  const dom = new jsdom.JSDOM(fixture, { runScripts: 'outside-only' });
  dom.window.eval(harnessJs(fnText));
  return JSON.parse(JSON.stringify(await dom.window.__probe(steps)));
}

//  ①의 줄(취소 숨기기)만 지운 confirmBox
const HIDE_LINE = /\n[ \t]*\$\('#cfCancel'\)\.style\.display = [^\n]*/;

test('마크업: 바닥 줄 취소는 #cfCancel 이고 data-close 를 그대로 가진다(두 버튼 창 시험이 이 선택자로 누른다)', () => {
  const html = confirmModalHtml();
  assert.ok(/<button class="btn" id="cfCancel" data-close>취소<\/button>/.test(html),
    '#confirmModal 바닥 줄 취소에 id="cfCancel" 과 data-close 가 함께 있어야 한다');
});

test('CSS: 바닥 줄 맨 앞 빈 칸을 끄는 규칙이 있다(.modal-foot > .spacer:first-child)', () => {
  assert.ok(/\n\.modal-foot > \.spacer:first-child\{display:none\}/.test(app),
    '.modal-foot > .spacer:first-child{display:none} 규칙이 없다. 맨 앞 빈 칸이 gap 8px 를 먹어 좁은 창에서 버튼이 접힌다');
  //  이 규칙은 푸터가 flex-end 일 때만 모양이 같다. 기본 규칙이 바뀌면 다시 따져야 한다.
  assert.ok(/\n\.modal-foot\{[^}]*justify-content:flex-end/.test(app),
    '.modal-foot 기본 정렬이 flex-end 가 아니다. 맨 앞 빈 칸을 끄면 버튼 위치가 바뀐다');
});

if (!jsdom) {
  skip('계약①: 세 갈래 창은 취소를 숨기고 세 번째 버튼을 보인다, 다음 두 버튼 창은 취소가 돌아온다', SKIP_NO_JSDOM);
  skip('계약①: 세 갈래 창도 X 로 닫으면 false, 버튼 결과는 ok, alt 그대로', SKIP_NO_JSDOM);
  skip('변이①: 취소 숨기기 줄을 지우면 세 갈래 창에 취소가 남는다', SKIP_NO_JSDOM);
} else {
  test('계약①: 세 갈래 창은 취소를 숨기고 세 번째 버튼을 보인다, 다음 두 버튼 창은 취소가 돌아온다', async () => {
    const r = await probe([{ alt: '반복 전체 삭제' }, {}, { alt: '반복 전체 삭제' }]);
    assert.strictEqual(r[0].cancelShown, false, '세 갈래 창에 취소가 보인다. 버튼 세 개가 380px 창에서 접힌다');
    assert.strictEqual(r[0].altShown, true, '세 갈래 창에 세 번째 버튼(#cfAlt)이 안 보인다');
    assert.strictEqual(r[0].altText, '반복 전체 삭제');
    assert.strictEqual(r[0].xShown, true, '머리의 X 는 그대로 보여야 한다(빠져나가는 길)');
    assert.strictEqual(r[1].cancelShown, true, '세 갈래 창 다음의 두 버튼 창에 취소가 돌아오지 않는다(창을 돌려 쓴다)');
    assert.strictEqual(r[1].altShown, false, '두 버튼 창에 세 번째 버튼이 남았다');
    assert.strictEqual(r[2].cancelShown, false, '다시 연 세 갈래 창에 취소가 보인다');
  });

  test('계약①: 세 갈래 창도 X(닫기)로 닫으면 false, 버튼 결과는 ok, alt 그대로', async () => {
    const r = await probe([
      { alt: '반복 전체 삭제', close: 'x' },
      { alt: '반복 전체 삭제', close: 'ok' },
      { alt: '반복 전체 삭제', close: 'alt' },
      { close: 'x' },
    ]);
    assert.deepStrictEqual(r.map((s) => s.result), [false, 'ok', 'alt', false],
      'X, Esc, 바깥 클릭으로 닫으면 false 여야 한다(아무것도 지우지 않는다)');
  });

  test('변이①: 취소 숨기기 줄을 지우면 세 갈래 창에 취소가 남는다(그래서 계약①이 필요하다)', async () => {
    const fn = extractFunction(app, 'confirmBox');
    const bad = fn.replace(HIDE_LINE, '');
    assert.notStrictEqual(bad, fn, '변이가 confirmBox 를 바꾸지 못했다(취소 숨기기 줄 없음)');
    const r = await probe([{ alt: '반복 전체 삭제' }], bad);
    assert.strictEqual(r[0].cancelShown, true, '변이 전제: 줄이 없으면 세 갈래 창에도 취소가 보여야 한다');
  });
}
