// 내 기록 잔디 웹(docs/USAGE-GRASS.md, 2026-12-10, 12/11 해마다)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 구획은 사용자 정보 창의 권한, 휴가 구획 아래, 전환 단추는 기존 .seg/.seg-b, 잔디 오른쪽 연도 목록(해만, 처음은 비어 있고 최근 1년 없음), 범례 적음 많음,
//       배치(12/11 시안 B): 전환 단추는 "내 기록" 바로 옆, 잔디와 고정 줄과 범례는 테두리 상자 하나, 연도 목록은 상자 오른쪽에 12px 띄워 붙음,
//       고른 해는 주황 채움이 아닌 연한 바탕과 굵은 글자와 왼쪽 3px 선, 분류 막대는 상자 아래 상자 폭만큼,
//       높이와 폭을 정하는 CSS(잔디 자리 54열 폭과 높이, 연도 목록 폭과 줄 높이, 고정 줄, 막대 세 줄), 칸 10px 간격 3px(웹 UG_STEP 13 과 같다),
//       사용자 정보 창만 넓다(잔디와 연도 목록이 가로 스크롤 없이 들어가는 폭, 좁으면 잔디 자리만 스크롤), 다른 창 폭은 그대로,
//       잔디 색 다섯 단계가 밝은 계열과 어두운 계열(html.dark)에 다 있고 서로 다르다, 휴가 구획(LEAVE-CALC)은 권한과 내 기록 사이이고 상단바에는 휴가 단추가 없다.
//   (R) jsdom(메인 창, 가짜 호스트 회신):
//       열 때마다 올해를 연도 목록과 함께 읽는다(요청은 { year: 올해, withYears: true } 하나, 읽는 중에 다시 열어도 한 번). 1월 1일이 든 주부터, 해 밖과 오늘 뒤의 칸은 숨김.
//       연도 목록(회신 years, 해만, 최근 해가 위, 기록이 없거나 못 받으면 올해 하나), 해를 고르면 { year } 로만 읽고(연도 목록은 다시 받지 않는다) 1월 1일부터 12월 31일(54주에 걸치는 해도),
//       해를 바꾸는 사이 늦게 온 앞 회신은 버린다, 다시 열면 올해로 돌아간다, 올해는 좁은 창에서 오늘 열이 보이게 민다.
//       진하기(전체 합 1~2, 3~5, 6~8, 9 이상, 개인과 과제 1, 2~3, 4~5, 6 이상, 근태는 세 번째 단계 하나), 분류 전환(aria-pressed),
//       고정 줄(처음은 범위의 마지막 날, 칸에 올리면 그 날, 건수 없으면 기록 없음), 막대(고른 범위에서 분류를 쓴 날 수와 비율), 요약 aria-label,
//       실패하면 잔디 자리에 한 줄, 회신 날짜가 틀리면 실패, 칸 크기는 늘 10px(창 폭에 맞춰 줄이지 않는다).
//       로그인 전에는 숨고 읽지 않는다. 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 구획이 없고 읽지 않는다.
//   (M) 변이: 위 단언마다 앱을 하나씩 깨면 같은 검사가 실패한다.
// 사람 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, importOptional, countTestsBelow, SKIP_NO_JSDOM, loadPageSource, PAGES } from './harness.mjs';

const app = loadPageSource('main');
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  assert.strictEqual(text.indexOf(find, a + 1), -1, '변이 앵커가 둘 이상이다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
function styleOf(src) { return [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'); }

// ── (S) 정적 ─────────────────────────────────────────────────────────
const S = {
  markup(src) {
    const md = src.slice(src.indexOf('<div class="overlay hidden" id="userModal">'), src.indexOf('<div class="modal-foot">', src.indexOf('id="userModal"')));
    const perm = md.indexOf('id="usPermSec"'), grass = md.indexOf('id="usGrassSec"');
    assert.ok(perm > 0 && grass > perm, '내 기록 구획이 사용자 정보 창의 권한 구획 아래에 없다');
    assert.match(md, /<div class="set-sec set-sec-top hidden" id="usGrassSec">/, '구획이 기존 구획 틀(.set-sec .set-sec-top)이 아니거나 처음부터 보인다');
    assert.match(md, /<div class="seg seg-auto seg-micro" id="ugSeg" role="group"/, '전환 단추가 기존 .seg 가 아니다');
    const btns = [...md.matchAll(/<button type="button" class="seg-b(?: active)?" data-ug="(\w+)" aria-pressed="(true|false)">([^<]+)<\/button>/g)].map((m) => [m[1], m[2], m[3]]);
    assert.deepStrictEqual(btns, [['all', 'true', '전체'], ['per', 'false', '개인'], ['prj', 'false', '과제'], ['att', 'false', '근태']], '전환 단추 넷(전체, 근태, 개인, 과제)이 아니다');
    //  잔디 상자 오른쪽에 연도 목록. 해만 있고 처음은 비어 있다(열 때 올해로 채운다). 최근 1년은 없다
    const scroll = md.indexOf('<div class="ug-scroll">'), years = md.indexOf('<div class="ug-years" id="ugYears" role="group"');
    assert.ok(scroll > 0 && years > md.indexOf('id="ugGrid"') && md.indexOf('id="ugGrid"') > scroll, '연도 목록이 잔디 오른쪽에 없다');
    assert.match(md, /id="ugYears" role="group" aria-label="내 기록 연도"><\/div>/, '연도 목록이 빈 해 목록으로 시작하지 않는다');
    assert.ok(!src.includes('최근 1년') && !src.includes("'recent'"), '최근 1년이 남았다(해마다만 본다)');
    assert.match(md, /<span class="ug-lg" aria-hidden="true"><span>적음<\/span>(<i class="ug-c(?: l\d)?"><\/i>){5}<span>많음<\/span><\/span>/, '범례가 적음, 다섯 칸, 많음이 아니다');
    //  휴가는 상단바가 아니라 이 창의 휴가 구획(권한과 내 기록 사이, 12/10 옮김. 지키는 시험은 leave-web)
    const leave = md.indexOf('id="usLeaveSec"');
    assert.ok(leave > perm && leave < grass, '휴가 구획이 권한과 내 기록 사이에 없다');
    assert.ok(!src.includes('id="btnLeave"'), '상단바에 휴가 단추가 남았다');
  },
  //  배치(12/11 시안 B): 전환 단추는 머리 "내 기록" 바로 옆(사이에 늘어나는 빈칸 없음), 잔디와 고정 줄과 범례는 테두리 상자 하나,
  //  연도 목록은 그 상자(.ug-col) 바로 오른쪽 형제(사이 12px, 빈 띠 없음), 분류 막대는 상자 아래 같은 열(.ug-col 폭 = 상자 폭)
  layout(src) {
    const md = src.slice(src.indexOf('<div class="overlay hidden" id="userModal">'), src.indexOf('<div class="modal-foot">', src.indexOf('id="userModal"')));
    const sec = md.slice(md.indexOf('id="usGrassSec"'));
    assert.match(sec, /^id="usGrassSec">\s*<div class="set-lb us-h ug-head">내 기록\s*<div class="seg seg-auto seg-micro" id="ugSeg"/, '전환 단추가 머리 "내 기록" 바로 옆에 있지 않다');
    const css = styleOf(src);
    const head = /\n\.ug-head\{([^}]*)\}/.exec(css);
    assert.ok(head && !/justify-content:(space-between|flex-end)/.test(head[1]) && !/ug-sp|#ugSeg\{[^}]*margin-left:auto/.test(src + css), '전환 단추가 머리 줄 오른쪽 끝으로 밀린다');
    const box = sec.indexOf('<div class="ug-box">'), grid = sec.indexOf('id="ugGrid"'), info = sec.indexOf('id="ugInfo"'), lg = sec.indexOf('<span class="ug-lg"'),
      bars = sec.indexOf('<div class="ug-bars" id="ugBars">'), years = sec.indexOf('<div class="ug-years" id="ugYears"');
    assert.ok(box > 0 && grid > box && info > grid && lg > info && bars > lg && years > bars, '잔디, 고정 줄, 범례가 상자 안에, 막대와 연도 목록이 그 뒤에 있지 않다');
    assert.strictEqual((sec.match(/class="ug-box"/g) || []).length, 1, '잔디, 고정 줄, 범례가 상자 하나에 있지 않다');
    //  상자는 고정 줄과 범례 뒤에서 닫히고 막대는 상자 밖(같은 열), 연도 목록은 열 밖 바로 오른쪽
    assert.match(sec, /<\/span>\s*<\/div>\s*<\/div>\s*<div class="ug-bars" id="ugBars">/, '분류 막대가 상자 바로 아래가 아니다(상자 안에 들었거나 사이에 다른 것이 있다)');
    assert.match(sec, /<div class="ug-body">\s*<div class="ug-col">\s*<div class="ug-box">/, '상자와 막대를 담는 열(.ug-col)이 없다');
    assert.match(sec, /<\/div>\s*<\/div>\s*<div class="ug-years" id="ugYears" role="group" aria-label="내 기록 연도"><\/div>\s*<\/div>\s*<\/div>/, '연도 목록이 상자 열 바로 오른쪽 형제가 아니다');
    const ub = /\n\.ug-box\{([^}]*)\}/.exec(css);
    assert.ok(ub && /border:1px solid var\(--line\)/.test(ub[1]) && /border-radius:10px/.test(ub[1]) && /background:var\(--/.test(ub[1]), '잔디 상자가 테두리(--line), 둥근 10px, 연한 바탕이 아니다');
    const body = /\n\.ug-body\{([^}]*)\}/.exec(css), col = /\n\.ug-col\{([^}]*)\}/.exec(css), yr = /\n\.ug-years\{([^}]*)\}/.exec(css);
    assert.ok(body && /display:flex/.test(body[1]) && /gap:12px/.test(body[1]), '상자와 연도 목록 사이가 12px 가 아니다');
    assert.ok(col && /flex:0 1 auto/.test(col[1]) && /flex-direction:column/.test(col[1]), '상자 열이 늘어난다(연도 목록 앞에 빈 띠가 생기고 막대가 창 폭이 된다)');
    assert.ok(yr && !/margin-left/.test(yr[1]), '연도 목록에 따로 왼쪽 여백이 있다(상자와 12px 가 아니다)');
    //  막대는 상자 폭 안: 막대 줄에 따로 폭을 주지 않고 열 폭을 따른다
    const bs = /\n\.ug-bars\{([^}]*)\}/.exec(css);
    assert.ok(bs && !/(^|;)width:/.test(bs[1]), '분류 막대가 상자 폭이 아닌 따로 정한 폭이다');
    //  고른 해: 주황 채움이 아니라 연한 바탕, 굵은 글자, 왼쪽 3px 선(안쪽 그림자라 폭이 같다)
    const on = /\n\.ug-y\.on\{([^}]*)\}/.exec(css);
    assert.ok(on && !/accent-fill|on-accent/.test(on[1]), '고른 해가 주황 채움([닫기] 와 같은 모양)이다');
    assert.ok(/background:var\(--accent-soft\)/.test(on[1]) && /font-weight:700/.test(on[1]) && /box-shadow:inset 3px 0 0 var\(--accent\)/.test(on[1]), '고른 해가 연한 바탕, 굵은 글자, 왼쪽 3px 선이 아니다');
    assert.ok(!/(^|;)(width|height|padding|margin|border)[a-z-]*:/.test(on[1]), '고른 해만 크기가 달라진다(해를 바꾸면 출렁인다)');
  },
  //  높이 고정: 잔디 자리는 칸 크기로만 정해지고, 고정 줄과 막대 세 줄은 정해진 높이다
  height(src) {
    const css = styleOf(src);
    assert.match(css, /\.ug-main\{[^}]*height:calc\(17px \+ 7 \* var\(--ug-c\) \+ 6 \* var\(--ug-g\)\)/, '잔디 자리 높이가 칸 크기로 고정되지 않는다(상태마다 출렁인다)');
    assert.match(css, /\.ug-main\{[^}]*width:calc\(54 \* \(var\(--ug-c\) \+ var\(--ug-g\)\) - var\(--ug-g\)\)/, '잔디 자리 폭이 54열로 고정되지 않는다(53주 해와 54주 해를 오가면 연도 목록이 움직인다)');
    assert.match(css, /\.ug-years\{[^}]*width:48px;flex:none;[^}]*height:calc\(17px \+ 7 \* var\(--ug-c\) \+ 6 \* var\(--ug-g\)\);overflow-y:auto/, '연도 목록의 폭과 높이가 고정이 아니다');
    assert.match(css, /\.ug-y\{flex:none;height:22px;width:100%;/, '연도 줄 높이와 폭이 고정이 아니다');
    assert.match(css, /\.ug-foot\{[^}]*height:18px/, '고정 줄 높이가 정해지지 않았다');
    assert.match(css, /\.ug-bars\{[^}]*grid-template-rows:repeat\(3,18px\)/, '막대 세 줄 높이가 정해지지 않았다');
    assert.match(css, /\.ug-c\.none\{visibility:hidden\}/, '미래 칸이 자리를 지키며 숨지 않는다');
    assert.match(css, /\.ug-info\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/, '고정 줄이 넘치면 줄이 늘어난다');
  },
  //  칸 크기와 창 폭: 칸 10px 간격 3px(웹 UG_STEP 과 같다), 사용자 정보 창 폭은 잔디 상자와 연도 목록이 들어가는 폭, 좁으면 잔디 자리만 가로 스크롤
  width(src) {
    const css = styleOf(src);
    const v = /#usGrassSec\{--ug-c:(\d+)px;--ug-g:(\d+)px\}/.exec(css), step = /const UG_MS = 86400000, UG_STEP = (\d+),/.exec(src);
    assert.ok(v && step, '칸 크기나 UG_STEP 이 없다');
    assert.deepStrictEqual([v[1], v[2]], ['10', '3'], '칸이 10px, 간격 3px 이 아니다(GitHub 잔디)');
    assert.strictEqual(Number(step[1]), Number(v[1]) + Number(v[2]), 'UG_STEP 이 칸과 간격의 합이 아니다(달 이름이 열에서 어긋난다)');
    assert.ok(!/ugFit|setProperty\('--ug-c'/.test(src), '칸 크기를 창 폭에 맞춰 바꾼다(고정이어야 한다)');
    assert.ok(!/#userModal > \.modal\{/.test(css), '사용자 정보 창이 잔디 구획 없이도 넓다(.ug-wide 일 때만 넓힌다)');
    const w = /#userModal > \.modal\.ug-wide\{width:min\((\d+)px,100%\)\}/.exec(css);
    assert.ok(w, '사용자 정보 창 폭이 정해지지 않았다');
    const box = /\n\.ug-box\{[^}]*padding:\d+px (\d+)px/.exec(css), yw = /\n\.ug-years\{[^}]*width:(\d+)px/.exec(css);
    assert.ok(box && yw, '잔디 상자 좌우 여백이나 연도 목록 폭이 없다');
    const need = 14 + 6 + (54 * 13 - 3) + 2 * Number(box[1]) + 2 + 12 + Number(yw[1]) + 40 + 17;   // 요일 글자, 간격, 잔디 54열, 상자 좌우 여백과 테두리, 연도 목록 간격과 폭, 본문 좌우, 세로 스크롤 막대
    assert.ok(Number(w[1]) >= need && Number(w[1]) <= need + 24, `사용자 정보 창 폭(${w[1]})이 잔디와 연도 목록이 들어가는 폭(${need})에 맞지 않는다`);
    assert.match(css, /\.ug-scroll\{flex:1 1 auto;min-width:0;overflow-x:auto;/, '좁은 창에서 잔디 자리만 가로 스크롤하지 않는다');
    assert.match(css, /\n\.modal\{\n\s*background:var\(--panel\);[^}]*width:min\(540px,100%\)/, '다른 창의 기본 폭(540px)이 바뀌었다');
    assert.strictEqual((css.match(/#userModal > \.modal[.{]/g) || []).length, 1, '사용자 정보 창 폭 규칙이 둘 이상이다');
    //  키보드 초점 표시: 잔디에 초점이 있으면 고른 칸 테두리가 굵어진다
    assert.match(css, /\.ug-grid:focus-visible \.ug-c\.sel\{outline:2px solid var\(--text\)/, '잔디에 키보드 초점이 있을 때 보이는 표시가 없다');
  },
  //  색: 다섯 단계가 밝은 계열(:root)과 어두운 계열(html.dark)에 다 있고, 계열 안에서 서로 다르다
  colors(src) {
    const css = styleOf(src);
    for (const [sel, re] of [[':root', /^:root\{ (--ug0:[^}]*)\}/m], ['html.dark', /^html\.dark\{ (--ug0:[^}]*)\}/m]]) {
      const m = re.exec(css);
      assert.ok(m, `${sel} 에 잔디 색이 없다`);
      const v = [0, 1, 2, 3, 4].map((i) => (new RegExp(`--ug${i}:(#[0-9a-f]{6})`).exec(m[1]) || [])[1]);
      assert.ok(v.every(Boolean), `${sel} 에 잔디 다섯 단계가 다 있지 않다`);
      assert.strictEqual(new Set(v).size, 5, `${sel} 의 잔디 다섯 단계 중 같은 색이 있다`);
    }
    for (const t of ['forest', 'sepia', 'contrast']) assert.match(css, new RegExp(`:root\\[data-theme="${t}"\\]\\{ --ug0:`), `${t} 테마의 빈칸 색이 없다`);
  },
};
test('(S) 구획은 권한, 휴가 아래, 기존 구획 틀과 .seg 단추 넷, 상단바에 휴가 단추 없음', () => S.markup(app));
test('(S) 연도 목록은 잔디 오른쪽(해만, 최근 1년 없음), 범례 적음 많음', () => S.markup(app));
test('(S) 높이와 폭 고정: 잔디 자리(54열), 연도 목록, 고정 줄, 막대 세 줄, 미래 칸은 자리만', () => S.height(app));
test('(S) 시안 B 배치: 전환 단추는 제목 옆, 잔디와 고정 줄과 범례는 테두리 상자, 연도 목록은 상자 오른쪽 12px, 고른 해는 연한 바탕과 왼쪽 선, 막대는 상자 폭', () => S.layout(app));
test('(M) 시안 B 배치를 깨면 (S) 배치 검사가 잡는다', () => {
  assert.throws(() => S.layout(mutate(app, '<div class="set-lb us-h ug-head">내 기록\n', '<div class="set-lb us-h ug-head">내 기록 <span class="ug-sp"></span>\n')), /바로 옆/);
  assert.throws(() => S.layout(mutate(app, '.ug-head{display:flex;align-items:center;gap:8px}', '.ug-head{display:flex;align-items:center;gap:8px;justify-content:space-between}')), /오른쪽 끝/);
  assert.throws(() => S.layout(mutate(app, '              <div class="ug-foot">', '            </div>\n            <div class="ug-box">\n              <div class="ug-foot">')), /상자/);
  assert.throws(() => S.layout(mutate(app, 'border:1px solid var(--line);border-radius:10px;background:var(--dim-bg)}', 'border-radius:10px;background:var(--dim-bg)}')), /테두리/);
  assert.throws(() => S.layout(mutate(app, '.ug-body{display:flex;align-items:flex-start;gap:12px;', '.ug-body{display:flex;align-items:flex-start;gap:6px;')), /12px/);
  assert.throws(() => S.layout(mutate(app, '.ug-col{display:flex;flex-direction:column;flex:0 1 auto;', '.ug-col{display:flex;flex-direction:column;flex:1 1 auto;')), /빈 띠/);
  assert.throws(() => S.layout(mutate(app, 'gap:2px;width:48px;flex:none;height:calc(', 'gap:2px;width:48px;flex:none;margin-left:40px;height:calc(')), /왼쪽 여백/);
  assert.throws(() => S.layout(mutate(app, 'grid-template-rows:repeat(3,18px);gap:2px 8px;', 'grid-template-rows:repeat(3,18px);width:780px;gap:2px 8px;')), /상자 폭/);
  assert.throws(() => S.layout(mutate(app, '.ug-y.on{background:var(--accent-soft);color:var(--text);', '.ug-y.on{background:var(--accent-fill);color:var(--on-accent);')), /주황 채움/);
  assert.throws(() => S.layout(mutate(app, 'color:var(--text);font-weight:700;box-shadow:inset 3px 0 0 var(--accent)}', 'color:var(--text);font-weight:700}')), /왼쪽 3px 선/);
  assert.throws(() => S.layout(mutate(app, 'color:var(--text);font-weight:700;box-shadow:inset 3px 0 0 var(--accent)}', 'color:var(--text);font-weight:700;box-shadow:inset 3px 0 0 var(--accent);border-left:3px solid var(--accent)}')), /출렁인다/);
  const bars = '            <div class="ug-bars" id="ugBars">';
  const moved = mutate(app, '              </div>\n            </div>\n' + bars, '              </div>\n' + bars);
  assert.throws(() => S.layout(moved), /상자 바로 아래|상자 안/);
});
test('(S) 칸 10px 간격 3px(UG_STEP 13), 사용자 정보 창만 넓고(잔디와 연도 목록이 들어가는 폭), 좁으면 잔디 자리만 스크롤', () => S.width(app));
test('(S) 잔디 색 다섯 단계가 밝은 계열과 어두운 계열에 있고 서로 다르다', () => S.colors(app));
test('(M) 구획 자리, 단추, 높이, 색을 깨면 (S) 검사가 잡는다', () => {
  const sec = app.slice(app.indexOf('      <!-- 내 기록 잔디(docs/USAGE-GRASS.md'), app.indexOf('<div class="ug-bars" id="ugBars">'));
  assert.throws(() => S.markup(mutate(app, '<div class="set-sec set-sec-top hidden" id="usGrassSec">', '<div class="set-sec set-sec-top" id="usGrassSec">')), /처음부터 보인다/);
  assert.throws(() => S.markup(mutate(app, 'data-ug="prj" aria-pressed="false">과제</button>', 'data-ug="prj" aria-pressed="false">과제 일정</button>')), /단추 넷/);
  assert.ok(sec.length > 0);
  assert.throws(() => S.height(mutate(app, 'height:calc(17px + 7 * var(--ug-c) + 6 * var(--ug-g))}', 'min-height:40px}')), /출렁인다/);
  assert.throws(() => S.height(mutate(app, '.ug-c.none{visibility:hidden}', '.ug-c.none{display:none}')), /미래 칸/);
  assert.throws(() => S.height(mutate(app, 'width:calc(54 * (var(--ug-c) + var(--ug-g)) - var(--ug-g));', '')), /54열/);
  assert.throws(() => S.height(mutate(app, '.ug-years{display:flex;flex-direction:column;gap:2px;width:48px;flex:none;', '.ug-years{display:flex;flex-direction:column;gap:2px;')), /연도 목록의 폭/);
  assert.throws(() => S.markup(mutate(app, 'aria-label="내 기록 연도"></div>', 'aria-label="내 기록 연도"><button type="button" class="ug-y on" data-ugy="recent" aria-pressed="true">최근 1년</button></div>')), /빈 해 목록|최근 1년/);
  assert.throws(() => S.markup(mutate(app, "wy ? { year: want, withYears: true } : { year: want }", "wy ? { year: want, withYears: true } : { range: 'recent' }")), /최근 1년이 남았다/);
  assert.throws(() => S.markup(mutate(app, '<span>많음</span></span>', '</span>')), /범례/);
  assert.throws(() => S.width(mutate(app, '#usGrassSec{--ug-c:10px;--ug-g:3px}', '#usGrassSec{--ug-c:11px;--ug-g:3px}')), /10px/);
  assert.throws(() => S.width(mutate(app, 'UG_STEP = 13,', 'UG_STEP = 14,')), /UG_STEP/);
  assert.throws(() => S.width(mutate(app, '#userModal > .modal.ug-wide{width:min(856px,100%)}', '#userModal > .modal.ug-wide{width:min(720px,100%)}')), /들어가는 폭/);
  assert.throws(() => S.width(mutate(app, '#userModal > .modal.ug-wide{width:min(856px,100%)}', '#userModal > .modal{width:min(856px,100%)}')), /구획 없이도/);
  assert.throws(() => S.width(mutate(app, '.ug-grid:focus-visible .ug-c.sel{outline:2px solid var(--text);', '.ug-grid:focus-visible .ug-c.sel{')), /키보드 초점/);
  assert.throws(() => S.width(mutate(app, '.ug-scroll{flex:1 1 auto;min-width:0;overflow-x:auto;', '.ug-scroll{flex:1 1 auto;min-width:0;')), /가로 스크롤/);
  assert.throws(() => S.width(mutate(app, '  width:min(540px,100%);max-height:92vh;', '  width:min(856px,100%);max-height:92vh;')), /540px/);
  assert.throws(() => S.colors(mutate(app, 'html.dark{ --ug0:#222b3e; --ug1:#1d4433;', 'html.dark{ --ug0:#222b3e; --ug1:#222b3e;')), /같은 색/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('usage-grass-web: jsdom 미설치, 내 기록 잔디 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  function fakeClock() {
    let seq = 0, now = 0; const timers = new Map();
    return {
      setTimeout(fn, d, ...args) { const id = ++seq; timers.set(id, { fn, args, at: now + (Number(d) || 0) }); return id; },
      clearTimeout(id) { timers.delete(id); },
      advance(ms) {
        const end = now + ms;
        for (;;) {
          let best = null;
          for (const [id, t] of timers) if (t.at <= end && (best === null || t.at < timers.get(best).at)) best = id;
          if (best === null) { now = end; return; }
          const t = timers.get(best); timers.delete(best); now = t.at;
          try { t.fn(...t.args); } catch (_) { /* 앱의 일 */ }
        }
      },
    };
  }
  const META = { schemaVersion: '27', expectedSchema: '27', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '가상 과제', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  호스트 회신. 오늘은 2026-12-10(목). 올해 2026 은 목요일 시작이라 첫 칸은 2025-12-28(일), 53주(371칸).
  //  웹의 올해는 ugYearNow 를 2026 으로 고정한다(boot). 칸은 회신의 from, to, today 로 깐다
  const NOW_YEAR = 2026, TODAY = '2026-12-10', YEARS = [2026, 2025, 2000];
  const DAYS = [
    { d: '2026-06-14', att: 0, per: 1, prj: 0 },   // 전체 1 → l1, 개인 1 → l1
    { d: '2026-07-01', att: 1, per: 2, prj: 0 },   // 전체 3 → l2, 개인 2 → l2
    { d: '2026-09-15', att: 1, per: 4, prj: 1 },   // 전체 6 → l3, 개인 4 → l3
    { d: '2026-11-02', att: 1, per: 6, prj: 3 },   // 전체 10 → l4, 개인 6 → l4, 과제 3 → l2
    { d: '2026-12-01', att: 0, per: 0, prj: 5 },   // 과제 5 → l3, 근태 없음
    { d: TODAY, att: 1, per: 2, prj: 3 },          // 전체 6 → l3
  ];
  //  해 회신: 2025 는 수요일 시작(첫 칸 2024-12-29), 2000 은 토요일 시작인 윤년이라 54주
  const YR = (y, days = [], o = {}) => Object.assign({ ok: true, year: y, from: y + '-01-01', to: y + '-12-31', today: TODAY, days }, o);
  const OK = (o = {}) => YR(NOW_YEAR, DAYS, Object.assign({ years: YEARS }, o));
  const ixFrom = (g0) => (d) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(g0 + 'T00:00:00Z')) / 86400000);
  const ix = ixFrom('2025-12-28');
  const T = ix(TODAY);   // 347
  const AFTER = Array.from({ length: 371 - 1 - T }, (_, k) => T + 1 + k);
  const reqOf = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'cmd' && k !== 'reqId'));

  async function boot({ url = 'https://tcapp.local/', src = app, full = true, host = true } = {}) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, clock, posts,
      ev: (code) => w.eval(code),
      el: (id) => doc.getElementById(id),
      qa: (s) => [...doc.querySelectorAll(s)],
      pend: (cmd) => posts.filter((p) => p.cmd === cmd && p.reqId && !p.__done),
      count: (cmd) => posts.filter((p) => p.cmd === cmd && p.reqId).length,
      async reply(cmd, res) {
        const p = W.pend(cmd).pop();
        assert.ok(p, `${cmd} 요청이 나가지 않았다`);
        p.__done = true;
        w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(res) + ')');
        await settle();
        return p;
      },
      async open() { w.eval('openUserInfo()'); await settle(); },
      years: () => [...doc.querySelectorAll('#ugYears .ug-y')].map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
      hidden: () => W.cells().map((c, i) => c.classList.contains('none') ? i : -1).filter((i) => i >= 0),
      async click(e) { assert.ok(e, '누를 것이 없다'); e.click(); await settle(); },
      pick: (v) => W.click(doc.querySelector(`#ugYears [data-ugy="${v}"]`)),
      cells: () => [...doc.getElementById('ugGrid').children],
      lv: (i) => { const c = W.cells()[i]; const m = /\bl(\d)\b/.exec(c.className); return c.classList.contains('none') ? 'none' : m ? Number(m[1]) : 0; },
      info: () => doc.getElementById('ugInfo').textContent,
      bars: () => [...doc.querySelectorAll('#ugBars [data-ugv]')].map((v) => v.textContent),
      widths: () => [...doc.querySelectorAll('#ugBars [data-ugbar]')].map((b) => b.style.width),
      close: () => { try { w.close(); } catch (_) {} },
    };
    await settle();
    try { w.eval('ugYearNow = function(){ return ' + NOW_YEAR + '; }'); } catch (_) { /* 잔디가 없는 앱 */ }
    if (full) {
      await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
      w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
      await settle(); clock.advance(5); await settle();
      for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
      await settle();
    }
    return W;
  }
  async function run(fn, src = app) { const W = await boot({ src }); try { await fn(W); } finally { W.close(); } }
  async function fails(fn, src, re) {
    let err = null;
    try { await run(fn, src); } catch (e) { err = e; }
    assert.ok(err, '깬 앱인데 검사가 통과했다(변이를 잡지 못한다)');
    if (re) assert.match(String(err && err.message), re);
  }
  async function openOk(W, res = OK()) {
    await W.open();
    assert.ok(!W.el('usGrassSec').classList.contains('hidden'), '로그인한 메인 창에서 구획이 숨어 있다');
    const p = W.pend('usageGrassGet');
    assert.strictEqual(p.length, 1, '열 때 내 기록을 읽지 않았다');
    assert.deepStrictEqual(reqOf(p[0]), { year: NOW_YEAR, withYears: true }, '열 때 요청이 올해와 연도 목록({ year: 올해, withYears: true }) 하나가 아니다(사람은 호스트 세션 신원이다)');
    await W.reply('usageGrassGet', res);
  }

  // ── 칸과 진하기(기본은 올해) ──
  async function grid(W) {
    await openOk(W);
    const cs = W.cells();
    assert.strictEqual(cs.length, 53 * 7, '올해(2026) 칸이 53주(371칸)가 아니다');
    assert.strictEqual(T, 347, '오늘 칸 자리가 다르다');
    assert.deepStrictEqual(W.hidden(), [0, 1, 2, 3].concat(AFTER), '1월 1일 앞 칸과 오늘 뒤의 칸만 숨지 않는다');
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 2, 3], '전체 진하기(합 1~2, 3~5, 6~8, 9 이상)가 다르다');
    assert.strictEqual(W.lv(4), 0, '건수 없는 날이 빈칸이 아니다');
    assert.ok(!W.cells().some((c) => c.classList.contains('sel')), '열자마자 고른 칸이 있다');
    assert.strictEqual(W.qa('#ugMonths span')[0].textContent, '1월', '올해의 첫 달 이름이 1월이 아니다');
    assert.ok(W.qa('#ugMonths span').length >= 5, '달 이름이 없다');
    assert.ok(W.qa('#ugMonths span').every((s) => /^\d{1,2}월$/.test(s.textContent)), '달 이름 모양이 다르다');
    assert.ok(W.qa('#ugMonths span').every((s) => parseInt(s.style.left, 10) % 13 === 0 && parseInt(s.style.left, 10) <= 51 * 13), '달 이름 자리가 열 폭(13px)에 맞지 않거나 끝 열에 붙는다');
    assert.strictEqual(W.el('usGrassSec').style.getPropertyValue('--ug-c'), '', '칸 크기를 창 폭에 맞춰 바꿨다(10px 고정)');
    assert.deepStrictEqual(W.years(), [['2026', 'true'], ['2025', 'false'], ['2000', 'false']], '연도 목록이 회신의 해만(최근 해가 위, 올해 골라짐)이 아니다');
    assert.strictEqual(W.el('ugMsg').classList.contains('hidden'), true, '성공인데 실패 줄이 보인다');
  }
  test('(R) 열 때 올해를 연도 목록과 함께 읽고, 1월 1일이 든 주부터, 해 밖과 오늘 뒤는 숨김, 진하기 네 단계, 처음에는 고른 칸 없음, 연도 목록은 해만', () => run(grid));
  test('(M) 미래 칸, 단계 경계, 요청(올해, withYears), 연도 순서를 깨면 칸 검사가 잡는다', async () => {
    await fails(grid, mutate(app, "    if(t < UG.lo || t > UG.hi){ el.className = 'ug-c none'; continue; }\n", ''), /오늘 뒤/);
    await fails(grid, mutate(app, "if(k === 'all') return v <= 2 ? 1 : v <= 5 ? 2 : v <= 8 ? 3 : 4;", "if(k === 'all') return v <= 3 ? 1 : v <= 5 ? 2 : v <= 8 ? 3 : 4;"), /전체 진하기/);
    await fails(grid, mutate(app, 'wy ? { year: want, withYears: true } : { year: want }', '{ year: want }'), /withYears/);
    await fails(grid, mutate(app, 'const want = year == null ? ugYearNow() : year,', 'const want = year == null ? ugYearNow() - 1 : year,'), /올해/);
    await fails(grid, mutate(app, '  return [...set].sort((a, b) => b - a);', '  return [...set].sort((a, b) => a - b);'), /최근 해가 위/);
  });

  // ── 연도 고르기 ──
  async function years(W) {
    await openOk(W);
    await W.pick('2025');
    const p = W.pend('usageGrassGet');
    assert.strictEqual(p.length, 1, '해를 눌러도 읽지 않았다');
    assert.deepStrictEqual(reqOf(p[0]), { year: 2025 }, '해를 바꾼 요청이 { year } 하나가 아니다(연도 목록을 다시 청한다)');
    assert.deepStrictEqual(W.years().map((x) => x[1]), ['false', 'true', 'false'], '누른 해가 바로 골라지지 않는다');
    const d25 = [{ d: '2025-01-01', att: 1, per: 0, prj: 0 }, { d: '2025-06-10', att: 1, per: 3, prj: 0 }, { d: '2025-12-31', att: 0, per: 1, prj: 0 }];
    await W.reply('usageGrassGet', YR(2025, d25));
    //  2025-01-01 은 수요일: 첫 칸은 2024-12-29(일), 끝 칸은 2026-01-03(토). 해 밖 칸(앞 셋, 뒤 셋)은 숨김
    const i25 = ixFrom('2024-12-29');
    assert.strictEqual(W.cells().length, 53 * 7, '2025 칸이 53주가 아니다');
    assert.deepStrictEqual(W.hidden(), [0, 1, 2, 368, 369, 370], '해 밖의 칸(2024-12-29~31, 2026-01-01~03)만 숨지 않는다');
    assert.deepStrictEqual([W.lv(i25('2025-01-01')), W.lv(i25('2025-06-10')), W.lv(i25('2025-12-31'))], [1, 2, 1], '그해 칸의 진하기가 다르다');
    assert.strictEqual(W.info(), '', '해를 고르자마자 고정 줄에 날짜가 있다');
    assert.strictEqual(W.qa('#ugMonths span')[0].textContent, '1월', '해의 첫 달 이름이 1월이 아니다');
    assert.strictEqual(W.qa('#ugMonths span')[0].style.left, '0px');
    assert.deepStrictEqual(W.bars(), ['2일 50%', '2일 50%', '0일 0%'], '막대가 고른 해를 따르지 않는다');
    assert.match(W.el('ugGrid').getAttribute('aria-label'), /^내 기록, 2025년, 기록한 날 3일/, '요약 aria-label 이 고른 해가 아니다');
    //  해 밖 칸에 올려도 고정 줄은 그대로
    W.cells()[i25('2025-12-31')].dispatchEvent(new W.w.MouseEvent('mouseover', { bubbles: true })); await settle();
    W.cells()[1].dispatchEvent(new W.w.MouseEvent('mouseover', { bubbles: true })); await settle();
    assert.strictEqual(W.info(), '2025년 12월 31일 (수) 근태 0건, 개인 1건, 과제 0건', '해 밖 칸에 올리자 고정 줄이 바뀌었다');
    //  54주에 걸치는 해(2000, 토요일 시작 윤년)
    await W.pick('2000');
    await W.reply('usageGrassGet', YR(2000));
    assert.strictEqual(W.cells().length, 54 * 7, '토요일 시작 윤년이 54주가 아니다');
    assert.deepStrictEqual(W.hidden(), [0, 1, 2, 3, 4, 5, 372, 373, 374, 375, 376, 377], '2000 의 해 밖 칸(앞 여섯, 뒤 여섯)만 숨지 않는다');
    //  다시 올해: 1월 1일부터, 오늘 뒤는 숨김
    await W.pick('2026');
    assert.deepStrictEqual(reqOf(W.pend('usageGrassGet')[0]), { year: 2026 });
    await W.reply('usageGrassGet', YR(2026, DAYS));
    assert.deepStrictEqual(W.hidden(), [0, 1, 2, 3].concat(AFTER), '올해의 1월 1일 앞과 오늘 뒤 칸이 숨지 않는다');
    assert.strictEqual(W.info(), '', '올해를 고르자마자 고정 줄에 날짜가 있다');
    assert.deepStrictEqual(W.years().map((x) => x[1]), ['true', 'false', 'false']);
  }
  test('(R) 연도 고르기: { year } 로만 읽고 1월 1일~12월 31일(해 밖 칸 숨김, 54주 해, 올해는 오늘까지), 고정 줄과 막대와 요약이 그 해를 따른다', () => run(years));
  //  해를 빨리 바꾸면 늦게 온 앞 회신은 버린다. 다시 열면 올해로 돌아간다. 회신 범위가 틀리면 실패
  async function yearsRace(W) {
    await openOk(W);
    await W.pick('2025'); await W.pick('2000');
    const [a, b] = W.pend('usageGrassGet');
    assert.ok(a && b && a.year === 2025 && b.year === 2000, '해를 바꾸자 새 해를 읽지 않았다');
    b.__done = true; W.w.eval('__hostReply(' + JSON.stringify(b.reqId) + ',' + JSON.stringify(YR(2000)) + ')'); await settle();
    a.__done = true; W.w.eval('__hostReply(' + JSON.stringify(a.reqId) + ',' + JSON.stringify(YR(2025)) + ')'); await settle();
    assert.strictEqual(W.cells().length, 54 * 7, '늦게 온 앞 해(2025)의 회신이 고른 해(2000)를 덮었다');
    assert.deepStrictEqual(W.years().map((x) => x[1]), ['false', 'false', 'true']);
    //  다시 열면 올해
    await W.open();
    assert.deepStrictEqual(W.years().map((x) => x[1]), ['true', 'false', 'false'], '다시 열어도 올해로 돌아가지 않는다');
    assert.deepStrictEqual(reqOf(W.pend('usageGrassGet')[0]), { year: NOW_YEAR, withYears: true }, '다시 열어도 올해와 연도 목록을 읽지 않는다');
    await W.reply('usageGrassGet', OK());
    assert.strictEqual(W.cells().length, 371);
    assert.strictEqual(W.info(), '');
    //  해 회신의 범위가 그해가 아니면 실패
    await W.pick('2025');
    await W.reply('usageGrassGet', YR(2025, [], { from: '2025-01-02' }));
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '해 회신의 첫날이 1월 1일이 아닌데 그렸다');
  }
  test('(R) 해를 빨리 바꾸면 늦게 온 앞 회신은 버리고, 다시 열면 올해, 해 회신의 범위가 틀리면 실패', () => run(yearsRace));
  test('(M) 해 첫 칸, 54주, 바로 골라짐, 해 요청의 연도 목록, 늦은 회신 거르기, 다시 열 때 올해, 해 범위 확인을 깨면 연도 검사가 잡는다', async () => {
    await fails(years, mutate(app, 'g0 = f - dow * UG_MS,', 'g0 = f,'), /해 밖의 칸|진하기/);
    await fails(years, mutate(app, "  UG.range = want; ugYearsPaint();", "  UG.range = want;"), /바로 골라지지/);
    await fails(years, mutate(app, 'n = Math.ceil((dow + (e - f) / UG_MS + 1) / 7) * 7;', 'n = 53 * 7;'), /54주/);
    await fails(years, mutate(app, '  const wy = year == null || !UG.yearsOk;', '  const wy = true;'), /연도 목록을 다시 청한다/);
    await fails(yearsRace, mutate(app, '  if(g !== UG.gen) return;', '  if(false) return;'), /덮었다/);
    await fails(yearsRace, mutate(app, 'const want = year == null ? ugYearNow() : year,', 'const want = year == null ? (UG.range || ugYearNow()) : year,'), /올해로 돌아가지/);
    await fails(yearsRace, mutate(app, "  if(!(r.from === want + '-01-01' && r.to === want + '-12-31' && t >= f)) return fail();", '  if(!(t >= f)) return fail();'), /1월 1일이 아닌데/);
  });

  // ── 분류 전환 ──
  async function kinds(W) {
    await openOk(W);
    const seg = (k) => W.doc.querySelector(`#ugSeg [data-ug="${k}"]`);
    await W.click(seg('att'));
    assert.deepStrictEqual(W.qa('#ugSeg .seg-b').map((b) => b.getAttribute('aria-pressed')), ['false', 'false', 'false', 'true'], '근태를 눌러도 aria-pressed 가 바뀌지 않는다');
    assert.ok(seg('att').classList.contains('active'), '눌린 단추가 .active 가 아니다');
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [0, 3, 3, 3, 0, 3], '근태 진하기(1건 이상이면 세 번째 단계)가 다르다');
    await W.click(seg('per'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 0, 2], '개인 진하기(1, 2~3, 4~5, 6 이상)가 다르다');
    await W.click(seg('prj'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [0, 0, 1, 2, 3, 2], '과제 진하기가 다르다');
    assert.deepStrictEqual([W.lv(369), W.lv(370), W.lv(0)], ['none', 'none', 'none'], '분류를 바꾸면 해 밖과 미래 칸이 보인다');
    await W.click(seg('all'));
    assert.deepStrictEqual(DAYS.map((x) => W.lv(ix(x.d))), [1, 2, 3, 4, 2, 3], '전체로 돌아와도 진하기가 같지 않다');
    assert.strictEqual(W.cells().length, 371, '분류를 바꾸면 칸 수가 바뀐다');
  }
  test('(R) 분류 전환: aria-pressed, 근태는 세 번째 단계 하나, 개인과 과제 네 단계', () => run(kinds));
  test('(M) 근태 단계나 전환 표시를 깨면 분류 검사가 잡는다', async () => {
    await fails(kinds, mutate(app, "  if(k === 'att') return 3;\n", ''), /근태 진하기/);
    await fails(kinds, mutate(app, "x.setAttribute('aria-pressed', on ? 'true' : 'false'); }\n    ugPaint();", '}\n    ugPaint();'), /aria-pressed/);
  });

  // ── 고정 줄과 막대 ──
  async function infoBars(W) {
    await openOk(W);
    assert.strictEqual(W.info(), '', '열자마자 고정 줄에 날짜가 있다');
    const over = (i) => { W.cells()[i].dispatchEvent(new W.w.MouseEvent('mouseover', { bubbles: true })); };
    over(4); await settle();
    assert.strictEqual(W.info(), '2026년 1월 1일 (목) 기록 없음', '건수 없는 날의 고정 줄이 "기록 없음" 이 아니다');
    assert.ok(W.cells()[4].classList.contains('sel') && !W.cells()[T].classList.contains('sel'), '올린 칸만 골라지지 않는다');
    over(ix('2026-12-01')); await settle();
    assert.strictEqual(W.info(), '2026년 12월 1일 (화) 근태 0건, 개인 0건, 과제 5건');
    over(370); await settle();
    assert.strictEqual(W.info(), '2026년 12월 1일 (화) 근태 0건, 개인 0건, 과제 5건', '미래 칸에 올려도 고정 줄이 바뀐다');
    //  막대: 쓴 날 수(근태 4일, 개인 5일, 과제 4일)와 비율
    assert.deepStrictEqual(W.bars(), ['4일 31%', '5일 38%', '4일 31%'], '막대 값이 분류를 쓴 날 수와 비율이 아니다');
    assert.deepStrictEqual(W.widths(), ['80%', '100%', '80%']);
    assert.match(W.el('ugGrid').getAttribute('aria-label'), /^내 기록, 2026년, 기록한 날 6일, 근태 4일, 개인 5일, 과제 4일$/, '잔디의 요약 aria-label 이 없다');
  }
  test('(R) 고정 줄(처음은 빈 줄, 올린 칸, 기록 없음, 미래 칸은 그대로), 막대(쓴 날 수와 비율), 요약 aria-label', () => run(infoBars));
  async function barsUneven(W) {
    await openOk(W, OK({ days: [{ d: '2026-12-08', att: 1, per: 9, prj: 0 }, { d: '2026-12-09', att: 1, per: 0, prj: 0 }, { d: '2026-12-10', att: 1, per: 0, prj: 0 }] }));
    assert.deepStrictEqual(W.bars(), ['3일 75%', '1일 25%', '0일 0%'], '막대가 건수로 센다(쓴 날 수여야 한다)');
    assert.deepStrictEqual(W.widths(), ['100%', '33%', '0%'], '막대 길이가 가장 큰 분류에 맞춘 비율이 아니다');
  }
  test('(R) 막대는 건수가 아니라 쓴 날 수다', () => run(barsUneven));
  //  마우스가 잔디 밖으로 나가면 고른 칸이 없어진다(12/17 사용자: 오늘로 돌아가는 것보다 선택이 사라지는 편이 자연스럽다)
  async function leaveReset(W) {
    await openOk(W);
    W.cells()[4].dispatchEvent(new W.w.MouseEvent('mouseover', { bubbles: true })); await settle();
    assert.strictEqual(W.info(), '2026년 1월 1일 (목) 기록 없음');
    W.el('ugGrid').dispatchEvent(new W.w.MouseEvent('mouseleave')); await settle();
    assert.strictEqual(W.info(), '', '잔디 밖으로 나가도 고정 줄이 남는다');
    assert.ok(!W.cells().some((c) => c.classList.contains('sel')), '나간 뒤에도 고른 칸이 있다');
  }
  test('(R) 마우스가 잔디 밖으로 나가면 고른 칸과 고정 줄이 없어진다', () => run(leaveReset));
  test('(M) 잔디 밖으로 나갈 때 선택 없애기를 빼면 검사가 잡는다', async () => {
    await fails(leaveReset, mutate(app, "  if(grid) grid.addEventListener('mouseleave', () => { if(!ugKb(grid)) ugUnselect(); });\n", ''), /고정 줄이 남는다/);
  });
  test('(M) 고정 줄 글자, 막대 기준을 깨면 검사가 잡는다', async () => {
    await fails(infoBars, mutate(app, "  if(!ugVal(o, 'all')) return s + ' 기록 없음';\n", ''), /기록 없음/);
    await fails(barsUneven, mutate(app, '    for(const [c] of UG_KINDS) if(o[c] > 0) st[c]++;', '    for(const [c] of UG_KINDS) st[c] += o[c];'), /쓴 날 수/);
  });

  // ── 실패와 다시 읽기 ──
  async function failLine(W) {
    await W.open();
    assert.strictEqual(W.cells().length, 0, '불러오는 중에 칸이 있다');
    assert.deepStrictEqual(W.bars(), ['', '', ''], '불러오는 중에 막대 값이 있다');
    await W.reply('usageGrassGet', { ok: false, error: { kind: 'conn', message: '서버에 연결하지 못했습니다.' } });
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '실패했는데 한 줄이 보이지 않는다');
    assert.strictEqual(W.el('ugMsg').textContent, '기록을 불러오지 못했습니다');
    assert.strictEqual(W.cells().length, 0, '실패했는데 칸이 있다');
    assert.strictEqual(W.info(), '', '실패했는데 고정 줄이 있다');
    assert.strictEqual(W.qa('#ugBars > *').length, 9, '실패하면 막대 줄이 사라진다(높이가 바뀐다)');
    //  다시 열면 새로 읽고 성공하면 한 줄이 사라진다
    await W.open();
    assert.strictEqual(W.pend('usageGrassGet').length, 1, '다시 열어도 새로 읽지 않는다');
    await W.reply('usageGrassGet', OK());
    assert.ok(W.el('ugMsg').classList.contains('hidden'), '성공했는데 실패 줄이 남았다');
    assert.strictEqual(W.cells().length, 371);
    //  회신 날짜가 틀리면(끝이 12월 31일 아님, 오늘이 해 앞) 실패다
    await W.open(); await W.reply('usageGrassGet', OK({ to: '2026-12-30' }));
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '해 회신의 끝이 12월 31일이 아닌데 그렸다');
    await W.open(); await W.reply('usageGrassGet', OK({ today: '2025-12-31' }));
    assert.ok(!W.el('ugMsg').classList.contains('hidden'), '오늘이 해 앞인데 그렸다');
    //  읽는 중에 다시 열어도 한 번만 읽는다
    await W.open(); await W.open();
    assert.strictEqual(W.pend('usageGrassGet').length, 1, '읽는 중에 다시 열면 두 번 읽는다(재진입 가드)');
    await W.reply('usageGrassGet', OK());
    assert.strictEqual(W.cells().length, 371);
  }
  test('(R) 실패하면 잔디 자리에 한 줄, 다시 열면 새로 읽음, 회신 날짜가 틀리면 실패, 읽는 중 재진입 가드', () => run(failLine));
  test('(M) 실패 줄, 날짜 확인, 재진입 가드를 깨면 실패 검사가 잡는다', async () => {
    await fails(failLine, mutate(app, "  msg.textContent = fail ? '기록을 불러오지 못했습니다' : '';", "  msg.textContent = '';"), /기록을 불러오지/);
    await fails(failLine, mutate(app, "r.to === want + '-12-31' && t >= f)) return fail();", "t >= f)) return fail();"), /12월 31일이 아닌데/);
    await fails(failLine, mutate(app, " && t >= f)) return fail();", ")) return fail();"), /오늘이 해 앞/);
    await fails(failLine, mutate(app, '  if(UG.busy && UG.want === want && UG.who === who && (UG.wy || !wy)) return;\n', ''), /재진입/);
  });

  // ── 기록이 없거나 연도 목록을 못 받았을 때 ──
  async function noYears(W) {
    await W.open();
    assert.deepStrictEqual(W.years(), [['2026', 'true']], '읽는 중인데 연도 목록에 올해가 없다');
    await W.reply('usageGrassGet', { ok: false, error: { kind: 'conn', message: '서버에 연결하지 못했습니다.' } });
    assert.deepStrictEqual(W.years(), [['2026', 'true']], '읽지 못했는데 연도 목록에 올해가 없다');
    //  올해를 다시 누르면 연도 목록도 다시 청한다(아직 못 받았다)
    await W.pick('2026');
    assert.deepStrictEqual(reqOf(W.pend('usageGrassGet')[0]), { year: NOW_YEAR, withYears: true }, '연도 목록을 못 받았는데 해를 누를 때 다시 청하지 않는다');
    await W.reply('usageGrassGet', OK({ years: [], days: [] }));
    assert.deepStrictEqual(W.years(), [['2026', 'true']], '기록이 없는데 연도 목록이 올해 하나가 아니다');
    assert.strictEqual(W.cells().length, 371, '기록이 없는 올해를 그리지 않았다');
  }
  test('(R) 기록이 없거나 연도 목록을 못 받으면 목록은 올해 하나, 못 받았으면 다음 요청에 다시 청한다', () => run(noYears));
  test('(M) 목록이 빌 때 올해를 넣지 않거나 못 받은 목록을 다시 청하지 않으면 검사가 잡는다', async () => {
    await fails(noYears, mutate(app, '(UG.years.length ? UG.years : [UG.range]).map(String)', 'UG.years.map(String)'), /올해가 없다/);
    await fails(noYears, mutate(app, '  const wy = year == null || !UG.yearsOk;', '  const wy = year == null;'), /다시 청하지/);
  });

  // ── 창 폭(잔디가 있을 때만 넓다) ──
  async function wide(W) {
    assert.ok(W.doc.querySelector('#userModal > .modal').classList.contains('ug-wide'), '메인 창의 사용자 정보 창에 .ug-wide 가 없다(잔디가 들어가지 않는다)');
  }
  test('(R) 메인 창은 사용자 정보 창에 .ug-wide 를 단다', () => run(wide));
  test('(M) .ug-wide 를 달지 않으면 창 폭 검사가 잡는다', async () => {
    await fails(wide, mutate(app, "if(md) md.classList.add('ug-wide');", ''), /ug-wide/);
  });

  // ── 해를 바꾼 회신의 years 는 쓰지 않는다. 열 때 읽는 중인 해 요청이 연도 목록을 청하지 않았으면 따로 읽는다 ──
  async function yearsKeep(W) {
    await openOk(W);
    await W.pick('2025');
    await W.reply('usageGrassGet', YR(2025, [], { years: [2025] }));
    assert.strictEqual(W.cells().length, 371, '해 회신을 그리지 않았다');
    assert.deepStrictEqual(W.years(), [['2026', 'false'], ['2025', 'true'], ['2000', 'false']], '해를 바꾼 회신에 연도 목록이 바뀌었다');
    //  올해를 눌러 읽는 중에 창을 다시 연다: 그 요청은 연도 목록을 청하지 않았으므로 연도 목록과 함께 다시 읽는다
    await W.pick('2026');
    await W.open();
    const p = W.pend('usageGrassGet');
    assert.strictEqual(p.length, 2, '같은 해를 읽는 중이라고 연도 목록을 청하지 않았다');
    assert.deepStrictEqual(reqOf(p[1]), { year: NOW_YEAR, withYears: true });
    await W.reply('usageGrassGet', OK({ years: [2026, 2024] }));
    assert.deepStrictEqual(W.years().map((x) => x[0]), ['2026', '2024'], '다시 열어 읽은 연도 목록을 쓰지 않았다');
  }
  test('(R) 해를 바꾼 회신의 years 는 쓰지 않고, 같은 해를 읽는 중에 다시 열면 연도 목록과 함께 읽는다', () => run(yearsKeep));
  test('(M) 해 회신에도 연도 목록을 덮거나 재진입 가드가 연도 목록 청함을 보지 않으면 검사가 잡는다', async () => {
    await fails(yearsKeep, mutate(app, '  if(wy){ UG.years = ugYearList(r.years, t); UG.yearsOk = true; }', '  if(true){ UG.years = ugYearList(r.years, t); UG.yearsOk = true; }'), /연도 목록이 바뀌었다/);
    await fails(yearsKeep, mutate(app, ' && UG.who === who && (UG.wy || !wy)) return;', ' && UG.who === who) return;'), /청하지 않았다/);
  });

  // ── 읽는 중에 계정이 바뀌면 ──
  async function acctSwitch(W) {
    await openOk(W);
    assert.strictEqual(W.years().length, 3);
    //  다시 열어 읽는 중에 계정이 바뀌고 또 연다: 새 계정으로 따로 읽는다. 앞 사람의 연도 목록은 바로 지운다
    await W.open();
    W.ev("applyUser({ loginId: 'k2', name: '박연구' })"); await settle();
    await W.open();
    assert.strictEqual(W.pend('usageGrassGet').length, 2, '계정이 바뀌었는데 읽는 중이라고 새 계정으로 읽지 않았다');
    assert.deepStrictEqual(W.years(), [['2026', 'true']], '계정이 바뀌었는데 앞 사람의 연도 목록이 남았다');
    await W.reply('usageGrassGet', OK({ years: [2026, 2024] }));
    assert.deepStrictEqual(W.years().map((x) => x[0]), ['2026', '2024']);
    assert.strictEqual(W.cells().length, 371);
    //  읽는 중에 계정만 바뀌고 다시 열지 않았다: 앞 회신은 버리고 지금 계정으로 올해와 연도 목록을 다시 읽는다
    const n0 = W.count('usageGrassGet');
    await W.open();
    W.ev("applyUser({ loginId: 'k3', name: '이연구' })"); await settle();
    await W.reply('usageGrassGet', OK());
    assert.strictEqual(W.count('usageGrassGet'), n0 + 2, '버린 회신 뒤에 지금 계정으로 다시 읽지 않았다');
    assert.deepStrictEqual(reqOf(W.pend('usageGrassGet').slice(-1)[0]), { year: NOW_YEAR, withYears: true }, '계정이 바뀐 뒤 올해와 연도 목록을 다시 읽지 않는다');
    assert.strictEqual(W.cells().length, 0, '앞 계정의 회신을 그렸다');
    await W.reply('usageGrassGet', OK({ years: [2026] }));
    assert.deepStrictEqual(W.years().map((x) => x[0]), ['2026'], '다시 읽은 회신이 연도 목록을 채우지 않았다');
    assert.strictEqual(W.cells().length, 371, '다시 읽은 회신으로 잔디를 그리지 않았다(빈 채로 남았다)');
  }
  test('(R) 읽는 중 계정이 바뀌면 새 계정으로 올해와 연도 목록을 다시 읽고 앞 사람의 연도 목록을 지운다', () => run(acctSwitch));
  test('(M) 재진입 가드에 계정을 빼거나 버릴 때 다시 읽지 않거나 연도 목록을 지우지 않으면 검사가 잡는다', async () => {
    await fails(acctSwitch, mutate(app, '  if(UG.busy && UG.want === want && UG.who === who && (UG.wy || !wy)) return;', '  if(UG.busy && UG.want === want && (UG.wy || !wy)) return;'), /새 계정으로 읽지/);
    await fails(acctSwitch, mutate(app, "  if(!currentUser || currentUser.loginId !== who){ ugLoad(); return; }", '  if(!currentUser || currentUser.loginId !== who) return;'), /다시 읽지 않았다/);
    await fails(acctSwitch, mutate(app, '  if(UG.who !== who){ UG.years = []; UG.yearsOk = false; }', ''), /앞 사람의 연도 목록/);
  });

  // ── 키보드 ──
  async function keys(W) {
    await openOk(W);
    const g = W.el('ugGrid');
    assert.strictEqual(g.getAttribute('tabindex'), '0', '잔디에 Tab 으로 초점이 오지 않는다');
    assert.strictEqual(W.el('ugInfo').getAttribute('aria-live'), 'polite', '고정 줄이 aria-live 가 아니다');
    const key = async (k) => { const e = new W.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); g.dispatchEvent(e); await settle(); return e.defaultPrevented; };
    const sel = () => W.cells().findIndex((c) => c.classList.contains('sel'));
    assert.strictEqual(sel(), -1, '초점이 오기 전에 고른 칸이 있다');
    g.focus(); await settle();
    assert.strictEqual(sel(), T, '키보드 초점이 와도 시작 칸(오늘)이 없다');
    g.dispatchEvent(new W.w.MouseEvent('mouseleave')); await settle();
    assert.strictEqual(sel(), T, '키보드로 쓰는 중에 마우스가 나가자 고른 칸이 없어졌다');
    g.blur(); await settle();
    assert.strictEqual(sel(), -1, '초점이 떠나도 고른 칸이 남는다');
    assert.strictEqual(await key('ArrowLeft'), true, '화살표를 잡지 않는다(창이 굴러간다)');
    assert.strictEqual(sel(), T - 7, '왼쪽 화살표가 한 주 앞으로 가지 않는다');
    assert.strictEqual(W.info(), '2026년 12월 3일 (목) 기록 없음', '화살표로 옮긴 날이 고정 줄에 없다');
    await key('ArrowUp');
    assert.strictEqual(sel(), T - 8, '위 화살표가 하루 앞으로 가지 않는다');
    await key('ArrowDown'); await key('ArrowRight');
    assert.strictEqual(sel(), T);
    await key('ArrowDown');
    assert.strictEqual(sel(), T, '오늘 뒤(숨은 칸)로 옮겼다');
    await key('ArrowRight');
    assert.strictEqual(sel(), T, '잔디 밖으로 옮겼다');
    assert.strictEqual(W.info(), '2026년 12월 10일 (목) 근태 1건, 개인 2건, 과제 3건');
    //  해: 1월 1일 앞(숨은 칸)으로 가지 않는다
    await W.pick('2025');
    await W.reply('usageGrassGet', YR(2025));
    W.ev('ugSelect(3)'); await settle();
    await key('ArrowUp');
    assert.strictEqual(sel(), 3, '해 밖(앞해 12월 31일)으로 옮겼다');
  }
  test('(R) 키보드: 잔디는 Tab 자리, 화살표로 하루와 한 주를 옮기고 숨은 칸과 잔디 밖으로는 가지 않는다, 고정 줄 aria-live', () => run(keys));
  //  읽는 동안 먼저 Tab 으로 들어온 초점(0.33.1 리뷰 P3): 다 읽으면 시작 칸이 보여야 초점이 어디인지 안다
  async function keyEarly(W) {
    await W.open();
    W.el('ugGrid').focus(); await settle();
    await W.reply('usageGrassGet', OK());
    assert.ok(W.cells()[T].classList.contains('sel'), '읽는 동안 온 키보드 초점에 시작 칸이 없다');
  }
  test('(R) 읽는 동안 키보드 초점이 와 있으면 다 읽은 뒤 시작 칸을 고른다', () => run(keyEarly));
  test('(M) 그린 뒤 시작 칸 고르기를 빼면 검사가 잡는다', async () => {
    await fails(keyEarly, mutate(app, ' : 0;\n  ugKbStart(grid);\n', ' : 0;\n'), /시작 칸이 없다/);
  });
  test('(M) 화살표 처리, 숨은 칸 건너뛰기, tabindex 를 깨면 키보드 검사가 잡는다', async () => {
    await fails(keys, mutate(app, "    const d = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[ev.key];", '    const d = 0;'), /화살표를 잡지/);
    await fails(keys, mutate(app, '{ const t = UG.g0 + j * UG_MS; if(t >= UG.lo && t <= UG.hi) return j; }', '{ return j; }'), /숨은 칸|잔디 밖|해 밖/);
    await fails(keys, mutate(app, 'role="img" aria-label="내 기록" tabindex="0">', 'role="img" aria-label="내 기록">'), /Tab/);
  });

  // ── 좁은 창: 올해는 오늘 열이 보이게, 지난해는 처음(1월)으로 ──
  async function scrollToday(W) {
    await W.open();
    const sc = W.doc.querySelector('.ug-scroll');
    let left = 0;
    Object.defineProperty(sc, 'clientWidth', { get: () => 400, configurable: true });
    Object.defineProperty(sc, 'scrollLeft', { get: () => left, set: (v) => { left = v; }, configurable: true });
    await W.reply('usageGrassGet', OK());
    //  오늘은 50번째 열(0부터 49): 열 끝 50 * 13 = 650 이 400px 창의 오른쪽 끝에 오게 250
    assert.strictEqual(left, 250, '올해를 그린 뒤 오늘 열이 보이게 밀지 않았다');
    await W.pick('2025');
    await W.reply('usageGrassGet', YR(2025));
    assert.strictEqual(left, 0, '지난해를 그린 뒤 처음(1월)으로 돌리지 않았다');
  }
  test('(R) 좁은 창에서 올해는 오늘 열이 보이게 밀고 지난해는 처음으로 돌린다', () => run(scrollToday));
  test('(M) 밀기를 빼거나 지난해에도 오늘 자리로 밀면 검사가 잡는다', async () => {
    await fails(scrollToday, mutate(app, '  if(sc) sc.scrollLeft = UG.cur ? Math.max(0, (Math.floor(UG.sel0 / 7) + 1) * UG_STEP - sc.clientWidth) : 0;', ''), /오늘 열이 보이게/);
    await fails(scrollToday, mutate(app, '  if(sc) sc.scrollLeft = UG.cur ?', '  if(sc) sc.scrollLeft = true ?'), /처음\(1월\)/);
  });

  // ── 로그인 전, 다른 창 ──
  async function loggedOut(W) {
    W.ev('currentUser = null'); await W.open();
    assert.ok(W.el('usGrassSec').classList.contains('hidden'), '로그인 전인데 구획이 보인다');
    assert.strictEqual(W.count('usageGrassGet'), 0, '로그인 전인데 읽었다');
  }
  test('(R) 로그인 전에는 숨고 읽지 않는다', () => run(loggedOut));
  //  관리 창은 관리 창이 실제로 여는 문서(web/admin.html, 단계 B)로 띄운다. 그 문서에는 이 기능 코드(메인 화면 몫)가 아예 없으므로
  //  "없거나 꺼져 있다"로 본다. 기능 코드를 바꾸는 변이는 나머지 창(열람, 근태, 브라우저)이 잡는다.
  async function otherWins(src = app, adminSrc = loadPageSource('admin')) {
    for (const u of ['?peer=1', '?peerwin=1', '?win=admin', '?win=attend']) {
      const admin = u === '?win=admin';
      const W = await boot({ url: admin ? PAGES.admin.url : 'https://tcapp.local/' + u, src: admin ? adminSrc : src, full: false });
      try {
        assert.ok(!W.el('usGrassSec'), `${u}: 내 기록 구획이 있다(메인 창에만)`);
        assert.ok(!W.doc.querySelector('#userModal > .modal.ug-wide'), `${u}: 잔디가 없는데 사용자 정보 창이 넓다`);
        assert.strictEqual(W.ev("typeof UG === 'undefined' ? false : UG.on"), false, `${u}: 잔디가 켜져 있다`);
        W.ev("if(typeof ugLoad === 'function') ugLoad()"); await settle();
        assert.strictEqual(W.count('usageGrassGet'), 0, `${u}: 내 기록을 읽었다`);
      } finally { W.close(); }
    }
    const W = await boot({ src, full: false, host: false });
    try { assert.ok(!W.el('usGrassSec'), '브라우저 단독: 내 기록 구획이 있다'); } finally { W.close(); }
  }
  test('(R) 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 구획이 없고 읽지 않는다', () => otherWins());
  test('(M) 창 판정을 늘 켜거나 로그인 판정을 빼면 검사가 잡는다', async () => {
    await assert.rejects(() => otherWins(mutate(app, 'UG.on = !!(HOST && !PEER && !SUBWIN);', 'UG.on = true;')), /구획이 있다|켜져 있다/);
    await fails(loggedOut, mutate(app, "  sec.classList.toggle('hidden', !currentUser);\n  if(!currentUser) return;\n  const want", "  sec.classList.toggle('hidden', false);\n  if(!currentUser) return;\n  const want"), /로그인 전/);
  });
}
