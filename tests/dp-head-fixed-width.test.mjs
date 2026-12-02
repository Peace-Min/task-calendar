// 개인 패널 머리 "12월 3일 목요일": 달과 날 숫자를 두 자리 폭으로 고정해 요일 자리가 자릿수에 따라 움직이지 않게 한다(2026-12-02 사용자, 출렁이는 UI 금지).
import { test, assert, loadAppSource } from './harness.mjs';

const src = loadAppSource();

function check(s) {
  //  날짜와 요일은 한 칸(.dp-dm, 줄지 않음), 공휴일 이름만 말줄임(docs/UI-SHIFT-FIX-1202.md 잘림)
  assert.ok(/<div class="dp-date"[^>]*><span class="dp-dm"><span class="dp-num">\$\{d\.getMonth\(\) \+ 1\}<\/span>월 <span class="dp-num">\$\{d\.getDate\(\)\}<\/span>일 <span class="dp-dow/.test(s),
    '패널 머리의 달과 날 숫자가 dp-num 칸에 들어 있지 않다(요일 자리가 자릿수에 따라 움직인다)');
  const m = s.match(/\.dp-num\{([^}]*)\}/);
  assert.ok(m, '.dp-num 규칙이 없다');
  assert.ok(/display:inline-block/.test(m[1]) && /min-width:2ch/.test(m[1]) && /tabular-nums/.test(m[1]),
    '.dp-num 이 두 자리 고정 폭(inline-block, min-width:2ch, tabular-nums)이 아니다: ' + m[1]);
}

test('패널 머리: 달과 날 숫자는 두 자리 고정 폭', () => check(src));
test('변이: 고정 폭을 빼면 잡는다', () => {
  assert.throws(() => check(src.replace('min-width:2ch;', '')), /고정 폭/);
  assert.throws(() => check(src.replace('<span class="dp-num">${d.getDate()}</span>일', '${d.getDate()}일')), /dp-num 칸/);
});
