// 휴가 계산기 웹(docs/LEAVE-CALC.md 2절, 5절, 2026-12-10 다시 짬)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 상단바와 ⋯ 에는 휴가가 없다(0.32.0 상단바 그대로, 12/10 사용자 결정). 입구는 사용자 정보 창 위쪽 두 칸의 오른쪽 휴가 칸(12/11 시안 B,
//       왼쪽 계정 표, 세로 선 하나, 아래 내 기록), 휴가 칸은 폭과 높이 고정, 머리 "휴가 올해"가 계정, 내 기록 머리와 같은 틀(.set-lb .us-h),
//       도넛은 팝오버 도넛과 같은 .lv-dn(104px), 전체와 사용 두 줄(남음 줄은 없다, 도넛 가운데에 있다) 칸 폭 고정,
//       540px 창(잔디 없음)에도 두 칸이 넘치지 않음, 예전 막대 없음, 팝오버는 그 창 위(z 55),
//       기본 전체 일수 LEAVE_DEFAULT_DAYS = 12 와 숫자 범위(전체 99.5, 메모 40, 날짜 31, 해 2000~2100)가 호스트 LeaveRules 와 같다,
//       틀은 기존 팝오버(.pk-pop), 머리줄(popHeadEl), 종류는 기존 .seg, 팝오버는 폭 360px 높이 470px 고정, 줄 칸 폭 고정.
//       보기는 게이지 하나다(12/10 사용자 결정): 보기 고르기, 내역, 달별, 보기 기억(localStorage)이 없다.
//   (R) jsdom(메인 창, 가짜 시계):
//       켤 때 올해를 읽고 구획은 도넛(가운데 남은 일수, 호는 남은 몫, 팝오버 도넛과 같은 틀), "휴가 올해", 전체, 사용. 그해 전체가 없으면 기본 12. 창을 열 때 다시 읽는다.
//       [휴가 계산기]가 팝오버를 열고(창 안, 단추에 붙어 화면 안), Esc 는 팝오버만 닫고, 창을 닫으면 팝오버도 닫힌다. 로그인 전에는 구획이 숨는다.
//       게이지: 해, 도넛의 남은 일수, 전체(바로 고침), 사용, 남음, 그해 줄 전부(최근이 위, 두 자리 날짜, 종류 꼬리표, 근태 줄에만 근태 꼬리표,
//       종류와 메모와 출처가 같고 주말만 사이에 둔 날은 한 줄 "04/10(금)~04/13(월)", 줄이 많으면 목록만 스크롤).
//       팝오버 높이는 줄 수, 아래 시트, 빈 해 모두 같다.
//       아래 시트 넣기: 종류 단추는 회신의 종류(쓰지 않는 종류는 빠진다), 기간은 하루면 그날, 길면 주말과 공휴일 빼고, 평일 수와 쓸 일수,
//       틀린 기간과 메모는 알리고 안 보냄, Enter 와 [입력], [입력] 두 번은 한 번. 고치기: 줄을 누르면 그 묶음, 빠진 날을 먼저 지우고 남은 날을 넣는다,
//       바뀐 것이 없으면 안 보냄, [지우기]는 확인 창 없이, Esc 는 시트만 닫는다.
//       편집 잠금이면 쓰기를 보내지 않는다. 일간 보고를 보낸 뒤 다시 읽기, 계정이 바뀌면 비우고 다시 읽기, 늦게 온 읽기, 겹친 쓰기, 해 바뀜, 팝오버 자리.
//       근태 창: 보고의 [휴가] 시간이 종류와 맞지 않으면 그 시간을 알리고, 넣기 실패도 알리고, 맞아서 넣었으면 알리지 않는다.
//       열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 휴가 구획이 없고 읽지 않는다.
//   (M) 변이: 위 단언마다 앱을 하나씩 깨면 같은 검사가 실패한다(검사 함수를 깬 앱으로 다시 돌려 실패를 확인).
// 사람과 과제 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, readText, importOptional, countTestsBelow, SKIP_NO_JSDOM, loadPageSource, PAGES } from './harness.mjs';

const app = loadPageSource('main');
const leaveCs = readText(new URL('../widget/LeaveDb.cs', import.meta.url));
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  assert.strictEqual(text.indexOf(find, a + 1), -1, '변이 앵커가 둘 이상이다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
function styleOf(src) { return [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'); }

// ── (S) 정적 ─────────────────────────────────────────────────────────
const S = {
  //  상단바와 ⋯ 에는 휴가가 없다. 사용자 정보 창 위쪽은 두 칸(.us-top): 왼쪽 계정 표(.us-acct 안에 #usPermSec), 오른쪽 휴가 칸(#usLeaveSec, 처음엔 숨김).
  //  휴가 칸은 머리 "휴가 올해"(계정, 내 기록과 같은 .set-lb .us-h), 그 아래 도넛(.lv-dn, 팝오버와 같은 클래스), 오른쪽에 전체, 사용, [휴가 계산기]. 남음 줄은 없다(도넛 가운데). 잔디는 두 칸 아래
  markup(src) {
    assert.ok(!/btnLeave/.test(src), '상단바나 ⋯ 에 휴가 단추(btnLeave)가 남았다(0.32.0 상단바 그대로여야 한다)');
    const md = src.slice(src.indexOf('<div class="overlay hidden" id="userModal">'), src.indexOf('<div class="modal-foot">', src.indexOf('id="userModal"')));
    const top = md.indexOf('<div class="set-sec set-sec-top us-top">'), acct = md.indexOf('<div class="us-acct">'), perm = md.indexOf('id="usPermSec"'),
      leave = md.indexOf('id="usLeaveSec"'), grass = md.indexOf('id="usGrassSec"');
    assert.ok(top > 0 && acct > top && perm > acct && leave > perm && grass > leave, '사용자 정보 창 위쪽이 두 칸(왼쪽 계정과 권한, 오른쪽 휴가)이 아니거나 내 기록이 그 아래가 아니다');
    assert.ok(!/<div class="set-lb">권한/.test(md), '권한이 따로 머리("권한")를 단 구획으로 남았다(계정 칸에 합친다)');
    assert.match(md, /<div class="us-leave hidden" id="usLeaveSec" role="group" aria-label="휴가">\s*<div class="set-lb us-h">휴가 <span id="usLeaveYear"><\/span><\/div>\s*<div class="lv-us-row">\s*<div class="lv-dn" id="usLeaveDn"><\/div>/,
      '휴가 칸이 처음부터 보이거나, 머리 "휴가 올해"가 칸 맨 위가 아니거나, 도넛이 그 아래 팝오버와 같은 .lv-dn 이 아니다');
    assert.match(md, /<div class="lv-us">\s*<dl class="lv-us-kv">\s*<dt>전체<\/dt><dd id="usLeaveTotal"><\/dd>\s*<dt>사용<\/dt><dd id="usLeaveUsed"><\/dd>\s*<\/dl>\s*<button type="button" class="btn sm" id="usLeaveCalc" aria-haspopup="dialog" aria-expanded="false">휴가 계산기<\/button>/,
      '휴가 칸 글자(전체, 사용, [휴가 계산기])가 아니다');
    //  남은 일수는 도넛 가운데 하나뿐이다(목록에 남음 줄을 다시 두면 같은 수를 두 번 읽는다)
    assert.ok(!/usLeaveRest|<dt>남음<\/dt>/.test(src), '휴가 칸 목록에 남음 줄이 있다(남은 일수는 도넛 가운데 하나)');
    //  세 머리(계정, 휴가 올해, 내 기록)는 같은 틀이라 크기가 같다. .us-h 는 글자 크기를 바꾸지 않는다(.set-lb 의 크기 하나)
    const heads = [...md.matchAll(/<div class="([^"]*)">(계정|휴가|내 기록)[\s<]/g)].map((m) => [m[2], m[1].split(' ').filter((c) => c !== 'ug-head').join(' ')]);
    assert.deepStrictEqual(heads, [['계정', 'set-lb us-h'], ['휴가', 'set-lb us-h'], ['내 기록', 'set-lb us-h']], '계정, 휴가 올해, 내 기록 머리가 같은 틀(.set-lb .us-h)이 아니다');
    const css = styleOf(src), uh = /\n\.us-h\{([^}]*)\}/.exec(css);
    assert.ok(uh && !/font-size|font-weight/.test(uh[1]) && !/\.(lv-us|us-leave|us-acct|ug-head) \.set-lb\{/.test(css), '세 머리 가운데 하나의 글자 크기가 따로 정해졌다(크기가 다르다)');
    assert.ok(!/lv-dn-s|usLeaveMeta|lv-us-m/.test(src), '예전 작은 도넛(.lv-dn-s)이나 한 줄 글자(#usLeaveMeta)가 남았다');
    //  예전 가는 막대는 없다(마크업, CSS, 그리는 코드 모두)
    assert.ok(!/usLeaveBar|lv-us-bar|lv-us-n/.test(src), '예전 막대(usLeaveBar, .lv-us-bar)나 남은 일수 글자 칸(.lv-us-n)이 남았다');
    //  구획 도넛은 팝오버 도넛과 같은 틀(lvDonutHtml)로 채운다
    assert.ok(src.includes("dn.innerHTML = lvDonutHtml('usLeaveArc', 'usLeaveNum', 'usLeaveLeft');") && src.includes("lvDonutHtml('lvArc', 'lvDnNum')"), '구획 도넛과 팝오버 도넛이 같은 틀(lvDonutHtml)이 아니다');
  },
  //  출렁이지 않는 두 칸: 위쪽은 줄바꿈 되는 flex(좁으면 휴가 칸이 아래로), 왼쪽 칸은 최소 폭에서 늘어남, 휴가 칸은 폭과 높이 고정에 왼쪽 선 하나(칸 테두리 없음).
  //  도넛은 팝오버 도넛과 같은 .lv-dn 하나(크기 규칙이 한 벌). 전체, 사용은 줄 높이와 칸 폭 고정에 tabular-nums.
  //  540px 창(잔디 없음): 본문 500 에서 세로 스크롤 막대 17 을 빼도 왼쪽 최소 폭 + 간격 + 휴가 칸 폭이 들어간다. 팝오버는 사용자 정보 창(.overlay z 50) 위
  budget(src) {
    const css = styleOf(src);
    const top = /\.us-top\{([^}]*)\}/.exec(css), acct = /\.us-acct\{([^}]*)\}/.exec(css), lv = /\.us-leave\{([^}]*)\}/.exec(css);
    assert.ok(top && /display:flex/.test(top[1]) && /flex-wrap:wrap/.test(top[1]), '위쪽 두 칸이 좁을 때 아래로 내려가는 flex 가 아니다(넘친다)');
    assert.ok(lv && /border-left:1px solid var\(--line\)/.test(lv[1]) && !/(^|;)border:/.test(lv[1]), '휴가 칸이 왼쪽 세로 선 하나로 나뉘지 않거나 칸 테두리가 있다');
    const w = /(?:^|;)width:(\d+)px/.exec(lv ? lv[1] : ''), h = /(?:^|;)height:(\d+)px/.exec(lv ? lv[1] : '');
    assert.ok(w && h && /flex:none/.test(lv[1]), '휴가 칸 폭과 높이가 고정이 아니다');
    const mw = acct && /flex:1 1 (\d+)px/.exec(acct[1]);
    assert.ok(mw && /min-width:0/.test(acct[1]), '계정 칸이 최소 폭에서 늘어나는 칸이 아니다');
    const gap = /gap:\d+px (\d+)px/.exec(top[1]);
    assert.ok(gap, '두 칸 사이 간격이 없다');
    assert.ok(Number(mw[1]) + Number(gap[1]) + Number(w[1]) <= 540 - 40 - 17, `540px 창에 두 칸이 들어가지 않는다(${mw[1]} + ${gap[1]} + ${w[1]})`);
    assert.ok(!/\.lv-dn-s/.test(css), '구획만의 작은 도넛 크기(.lv-dn-s)가 남았다(팝오버 도넛과 같아야 한다)');
    assert.match(css, /\.lv-dn\{position:relative;width:104px;height:104px;flex:none\}/, '도넛 칸이 104px 고정(flex:none)이 아니다');
    assert.match(css, /\.lv-dn svg\{width:104px;height:104px;/, '도넛 그림이 104px 가 아니다');
    const kv = /\.lv-us-kv\{([^}]*)\}/.exec(css);
    assert.ok(kv && /grid-template-columns:\d+px \d+px/.test(kv[1]) && /grid-auto-rows:\d+px/.test(kv[1]), '전체, 사용의 칸 폭이나 줄 높이가 고정이 아니다');
    assert.match(css, /\.lv-us-kv dd\{[^}]*font-variant-numeric:tabular-nums/, '전체, 사용 수가 tabular-nums 가 아니다');
    //  휴가 칸은 세로(머리, 그 아래 도넛 줄)이고 높이는 머리 20 + 6 + 도넛 104 를 담는다
    assert.ok(lv && /flex-direction:column/.test(lv[1]) && Number(h[1]) >= 20 + 6 + 104, '휴가 칸이 머리 아래 도넛 줄을 담는 세로 칸이 아니다');
    assert.match(css, /\.lv-pop\{[^}]*z-index:55\}/, '팝오버가 사용자 정보 창(z 50) 위에 뜨지 않는다');
  },
  reuse(src) {
    assert.ok(src.includes("pop.id = 'leavePop'; pop.className = 'pk-pop lv-pop hidden';"), '팝오버가 기존 틀(.pk-pop)을 쓰지 않는다');
    assert.ok(src.includes("const head = popHeadEl('휴가');"), '머리줄이 기존 popHeadEl 이 아니다');
    assert.ok(src.includes(`<span class="seg seg-auto lv-kinds" id="lvKinds"></span>`), '종류 고르기가 기존 .seg 가 아니다');
  },
  //  출렁이지 않는 틀: 팝오버 폭과 높이 고정(CSS 와 lvPlace 가 같은 수), 줄 칸 폭 고정과 tabular-nums
  fixed(src) {
    const css = styleOf(src);
    const c = /\.lv-pop\{width:(\d+)px;height:(\d+)px;/.exec(css), j = /const LV_POP_W = (\d+), LV_POP_H = (\d+);/.exec(src);
    assert.ok(c && j, '팝오버 폭과 높이가 고정이 아니다');
    assert.deepStrictEqual([c[1], c[2]], ['360', '470'], '팝오버 크기가 360x470 이 아니다');
    assert.deepStrictEqual([j[1], j[2]], [c[1], c[2]], 'CSS 와 lvPlace 의 팝오버 크기가 다르다');
    assert.ok(src.includes("const h = vh > 0 ? Math.max(0, Math.min(LV_POP_H, vh - 16)) : LV_POP_H;") && src.includes("  pop.style.height = h + 'px';"), 'lvPlace 가 팝오버 높이를 정하지 않는다');
    const row = /\.lv-row\{([^}]*)\}/.exec(css);
    assert.ok(row && /height:30px/.test(row[1]) && /font-variant-numeric:tabular-nums/.test(row[1]), '줄 높이 고정이나 숫자 폭 고정(tabular-nums)이 없다');
    for (const k of ['lv-d', 'lv-k', 'lv-n', 'lv-s']) assert.match(css, new RegExp(`\\.${k}\\{width:\\d+px;flex:none`), `줄 칸 .${k} 의 폭이 고정이 아니다`);
    assert.match(css, /\.lv-n\{width:\d+px;flex:none;text-align:right;font-variant-numeric:tabular-nums\}/, '일수 칸이 오른쪽 맞춤과 tabular-nums 가 아니다(소수점이 줄마다 어긋난다)');
    //  시트의 [입력]과 [저장]: 최소 폭 안에서 글자가 가운데(.btn 은 inline-flex 라 justify-content 가 없으면 왼쪽에 붙는다), 좌우 여백 같음
    const ok = /\.lv-sb #lvSheetOk\{([^}]*)\}/.exec(css);
    assert.ok(ok && /min-width:56px/.test(ok[1]) && /justify-content:center/.test(ok[1]), '[입력] 글자가 단추 가운데가 아니다');
    const pl = /padding-left:(\d+)px/.exec(ok[1]), pr = /padding-right:(\d+)px/.exec(ok[1]);
    assert.ok(pl && pr && pl[1] === pr[1], '[입력] 단추 좌우 여백이 같지 않다');
    assert.match(css, /\.lv-sheet\{position:absolute;[^}]*height:\d+px/, '아래 시트가 팝오버 위에 겹치는 고정 높이가 아니다(열면 팝오버가 늘어난다)');
  },
  //  게이지 하나: 보기 고르기, 내역, 달별, 보기 기억이 없다. 줄 목록은 하나(#lvRecent)이고 스크롤 틀(.lv-list)이다
  gaugeOnly(src) {
    for (const k of ['LV_VIEWS', 'data-lvview', 'lvSetView', 'tc_lvView', 'LV_RECENT', 'lvLedger', 'lvMonRows', 'data-lvm', 'data-lvv']) assert.ok(!src.includes(k), `보기 고르기나 내역, 달별 보기가 남았다(${k})`);
    const css = styleOf(src);
    for (const k of ['.lv-led', '.lv-bal', '.lv-bars', '.lv-mb', '.lv-seg']) assert.ok(!css.includes(k + '{') && !css.includes(k + ' '), `쓰지 않는 CSS(${k})가 남았다`);
    assert.ok(src.includes(`+ '<div class="lv-list" id="lvRecent"></div>'`), '줄 목록이 스크롤 틀(.lv-list) 하나가 아니다');
    assert.match(css, /\.lv-list\{flex:1 1 auto;min-height:0;overflow-y:auto;/, '줄 목록이 넘칠 때 목록만 스크롤하지 않는다');
  },
  //  기본 전체 일수와 숫자 범위는 웹과 호스트가 같은 숫자다
  consts(src, cs) {
    const d = /const LEAVE_DEFAULT_DAYS = (\d+(?:\.\d+)?);/.exec(src), h = /public const decimal DefaultTotal = (\d+(?:\.\d+)?)m;/.exec(cs);
    assert.ok(d && h, '기본 전체 일수 상수가 없다');
    assert.strictEqual(d[1], '12', '웹 기본 전체 일수가 12 가 아니다');
    assert.strictEqual(h[1], d[1], `호스트 기본 전체 일수(${h[1]})가 웹(${d[1]})과 다르다`);
    const w = /const LV_TOTAL_MAX = ([\d.]+), LV_MEMO_MAX = (\d+), LV_DATES_MAX = (\d+), LV_YEAR_MIN = (\d+), LV_YEAR_MAX = (\d+);/.exec(src);
    assert.ok(w, '숫자 범위 상수가 없다');
    assert.strictEqual(/public const decimal TotalMax = ([\d.]+)m;/.exec(cs)[1], w[1], '전체 상한이 호스트와 다르다');
    assert.strictEqual(/public const int MemoMax = (\d+);/.exec(cs)[1], w[2], '메모 상한이 호스트와 다르다');
    assert.strictEqual(/public const int DatesMax = (\d+);/.exec(cs)[1], w[3], '한 번에 넣는 날짜 상한이 호스트와 다르다');
    assert.deepStrictEqual(/public const int YearMin = (\d+), YearMax = (\d+);/.exec(cs).slice(1), [w[4], w[5]], '해 범위가 호스트와 다르다');
  },
};
test('(S) 상단바와 ⋯ 에 휴가 없음, 사용자 정보 창 위쪽 두 칸(왼쪽 계정과 권한, 오른쪽 휴가), 내 기록은 그 아래', () => S.markup(app));
test('(S) 팝오버 틀(.pk-pop), 머리줄(popHeadEl), 종류 고르기(.seg)는 기존 것을 쓴다', () => S.reuse(app));
test('(S) 게이지 하나: 보기 고르기, 내역, 달별, 보기 기억과 그 CSS 가 없고 줄 목록은 스크롤 틀 하나', () => S.gaugeOnly(app));
test('(M) 보기 고르기나 쓰지 않는 CSS 를 되살리거나 목록 스크롤을 빼면 게이지 하나 검사가 잡는다', () => {
  assert.throws(() => S.gaugeOnly(mutate(app, "const LV_POP_W = 360,", "const LV_VIEWS = [['gauge', '게이지']];\nconst LV_POP_W = 360,")), /LV_VIEWS/);
  assert.throws(() => S.gaugeOnly(mutate(app, '.lv-none{', '.lv-led{height:46px}\n.lv-none{')), /\.lv-led/);
  assert.throws(() => S.gaugeOnly(mutate(app, '.lv-list{flex:1 1 auto;min-height:0;overflow-y:auto;', '.lv-list{flex:1 1 auto;min-height:0;')), /스크롤/);
});
test('(S) 두 칸(줄바꿈 flex, 세로 선 하나), 휴가 칸 크기 고정, 도넛 104px(팝오버와 같음), 수 칸 고정, 540px 에 들어감, 팝오버는 창 위(z 55)', () => S.budget(app));
test('(S) 팝오버 360x470 고정(CSS 와 lvPlace 가 같은 수), 줄 높이와 칸 폭 고정, 아래 시트는 겹치는 고정 높이', () => S.fixed(app));
test('(S) 기본 전체 일수 12 와 숫자 범위가 웹과 호스트에서 같다', () => S.consts(app, leaveCs));
test('(M) 두 칸 줄바꿈, 세로 선, 칸 크기, 도넛 크기, 수 칸, 540px 폭, 팝오버 z 를 깨면 (S) 구획 검사가 잡는다', () => {
  assert.throws(() => S.budget(mutate(app, '.us-top{display:flex;flex-wrap:wrap;', '.us-top{display:flex;')), /넘친다/);
  assert.throws(() => S.budget(mutate(app, 'padding-left:16px;border-left:1px solid var(--line)}', 'padding-left:16px;border:1px solid var(--line)}')), /세로 선/);
  assert.throws(() => S.budget(mutate(app, 'width:230px;height:130px;flex:none;', 'width:230px;flex:none;')), /고정이 아니다/);
  assert.throws(() => S.budget(mutate(app, '.us-leave{display:flex;flex-direction:column;', '.us-leave{display:flex;')), /세로 칸/);
  assert.throws(() => S.budget(mutate(app, '.us-acct{flex:1 1 200px;', '.us-acct{flex:1 1 300px;')), /540px/);
  assert.throws(() => S.budget(mutate(app, '#usLeaveCalc{flex:none}', '#usLeaveCalc{flex:none}\n.lv-dn-s{width:72px;height:72px}')), /작은 도넛/);
  assert.throws(() => S.budget(mutate(app, '.lv-dn{position:relative;width:104px;height:104px;flex:none}', '.lv-dn{position:relative;width:96px;height:96px;flex:none}')), /104px/);
  assert.throws(() => S.budget(mutate(app, 'grid-template-columns:34px 48px;grid-auto-rows:22px;', 'grid-template-columns:auto 1fr;')), /고정이 아니다/);
  assert.throws(() => S.budget(mutate(app, 'overflow:hidden;position:fixed;z-index:55}', 'overflow:hidden;position:fixed}')), /z 50/);
});
test('(M) 휴가 단추를 상단바에 되살리거나 구획을 옮기거나 처음부터 보이면 (S) 자리 검사가 잡는다', () => {
  assert.throws(() => S.markup(mutate(app, '    <button class="btn icon has-label" id="btnFeedback"', '    <button class="btn" id="btnLeave">휴가</button>\n    <button class="btn icon has-label" id="btnFeedback"')), /btnLeave/);
  assert.throws(() => S.markup(mutate(app, '<div class="us-leave hidden" id="usLeaveSec"', '<div class="us-leave" id="usLeaveSec"')), /처음부터 보이거나/);
  assert.throws(() => S.markup(mutate(app, '<div class="lv-dn" id="usLeaveDn"></div>', '<div class="lv-dn lv-dn-s" id="usLeaveDn"></div>')), /\.lv-dn/);
  assert.throws(() => S.markup(mutate(app, '>휴가 계산기</button>\n', '>계산기</button>\n')), /휴가 칸 글자/);
  assert.throws(() => S.markup(mutate(app, '<dt>사용</dt><dd id="usLeaveUsed"></dd>\n', '<dt>사용</dt><dd id="usLeaveUsed"></dd>\n                <dt>남음</dt><dd id="usLeaveRest"></dd>\n')), /휴가 칸 글자|남음 줄/);
  assert.throws(() => S.markup(mutate(app, '<div class="set-lb us-h">휴가 <span id="usLeaveYear"></span></div>', '<div class="set-lb">휴가 <span id="usLeaveYear"></span></div>')), /휴가 칸|같은 틀/);
  assert.throws(() => S.markup(mutate(app, '<div class="set-lb us-h ug-head">내 기록', '<div class="set-lb ug-head">내 기록')), /같은 틀/);
  assert.throws(() => S.markup(mutate(app, '.us-h{line-height:20px;', '.us-h{font-size:var(--fs-body);line-height:20px;')), /글자 크기/);
  assert.throws(() => S.markup(mutate(app, '<dt>전체</dt><dd id="usLeaveTotal"></dd>\n', '<dt>전체</dt><dd id="usLeaveTotal"></dd>\n              <span class="lv-us-bar" aria-hidden="true"><i id="usLeaveBar"></i></span>\n')), /휴가 칸 글자|예전 막대/);
  assert.throws(() => S.markup(mutate(app, '#usLeaveCalc{flex:none}', '#usLeaveCalc{flex:none}\n.lv-us-bar{height:6px}')), /예전 막대/);
  assert.throws(() => S.markup(mutate(app, '          <div class="hidden" id="usPermSec" role="group" aria-label="권한">\n', '          <div class="set-lb">권한</div>\n          <div class="hidden" id="usPermSec" role="group" aria-label="권한">\n')), /따로 머리/);
  assert.throws(() => S.markup(mutate(app, '<div class="set-sec set-sec-top us-top">', '<div class="set-sec set-sec-top">')), /두 칸/);
  assert.throws(() => S.markup(mutate(app, "dn.innerHTML = lvDonutHtml('usLeaveArc', 'usLeaveNum', 'usLeaveLeft');", "dn.innerHTML = '<svg></svg>';")), /같은 틀/);
});
test('(M) 기존 틀, 머리줄, .seg 를 새로 그리면 (S) 재사용 검사가 잡는다', () => {
  assert.throws(() => S.reuse(mutate(app, "pop.className = 'pk-pop lv-pop hidden';", "pop.className = 'lv-pop hidden';")), /\.pk-pop/);
  assert.throws(() => S.reuse(mutate(app, "const head = popHeadEl('휴가');", "const head = document.createElement('div');")), /popHeadEl/);
  assert.throws(() => S.reuse(mutate(app, `<span class="seg seg-auto lv-kinds" id="lvKinds"></span>`, `<span class="lv-kinds" id="lvKinds"></span>`)), /종류 고르기/);
});
test('(M) 팝오버 높이, 줄 칸 폭, 시트 겹침, 일수 칸 맞춤, [입력] 가운데를 풀면 (S) 고정 틀 검사가 잡는다', () => {
  assert.throws(() => S.fixed(mutate(app, '.lv-n{width:36px;flex:none;text-align:right;font-variant-numeric:tabular-nums}', '.lv-n{width:36px;flex:none;text-align:right}')), /tabular-nums/);
  assert.throws(() => S.fixed(mutate(app, '#lvSheetOk{min-width:56px;justify-content:center;', '#lvSheetOk{min-width:56px;')), /가운데/);
  assert.throws(() => S.fixed(mutate(app, ';padding-left:10px;padding-right:10px}', ';padding-left:10px;padding-right:26px}')), /좌우 여백/);
  assert.throws(() => S.fixed(mutate(app, '.lv-pop{width:360px;height:470px;', '.lv-pop{width:360px;')), /고정이 아니다/);
  assert.throws(() => S.fixed(mutate(app, 'const LV_POP_W = 360, LV_POP_H = 470;', 'const LV_POP_W = 360, LV_POP_H = 520;')), /크기가 다르다/);
  assert.throws(() => S.fixed(mutate(app, "  pop.style.height = h + 'px';\n", '')), /높이를 정하지/);
  assert.throws(() => S.fixed(mutate(app, '.lv-d{width:128px;flex:none;', '.lv-d{flex:1 1 auto;')), /\.lv-d/);
  assert.throws(() => S.fixed(mutate(app, '.lv-sheet{position:absolute;', '.lv-sheet{position:relative;')), /아래 시트/);
});
test('(M) 기본 전체 일수나 범위를 한쪽만 바꾸면 (S) 상수 검사가 잡는다', () => {
  assert.throws(() => S.consts(mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), leaveCs), /12 가 아니다/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal DefaultTotal = 12m;', 'public const decimal DefaultTotal = 15m;')), /호스트 기본 전체 일수/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'public const decimal TotalMax = 99.5m;', 'public const decimal TotalMax = 99m;')), /전체 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_MEMO_MAX = 40,', 'LV_MEMO_MAX = 60,'), leaveCs), /메모 상한/);
  assert.throws(() => S.consts(mutate(app, 'LV_DATES_MAX = 31,', 'LV_DATES_MAX = 62,'), leaveCs), /날짜 상한/);
  assert.throws(() => S.consts(app, mutate(leaveCs, 'YearMin = 2000, YearMax = 2100;', 'YearMin = 1900, YearMax = 2100;')), /해 범위/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('leave-web: jsdom 미설치, 휴가 계산기 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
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
  const Y = new Date().getFullYear();
  const pad = (n) => String(n).padStart(2, '0');
  const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (s, n) => ymdOf(new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  const dow = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getDay();
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const fmtD = (s) => `${s.slice(5, 7)}/${s.slice(8, 10)}(${DOW[dow(s)]})`;
  //  4월의 금요일 F 와 그다음 월요일 M, 화요일 T(4월에는 공휴일이 없다. 4월 10일 이후 첫 금요일)
  let F = `${Y}-04-10`; while (dow(F) !== 5) F = addDays(F, 1);
  const M = addDays(F, 3), T = addDays(F, 4), SAT = addDays(F, 1), SUN = addDays(F, 2);
  const KINDS = [{ code: 1, name: '연차', days: 1, active: true }, { code: 2, name: '반차', days: 0.5, active: true }];
  const META = { schemaVersion: '27', expectedSchema: '27', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '가상 과제', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  //  그해 상태(LeaveDb 의 회신). 줄은 최근 날짜가 위(호스트가 정렬해 준다. 웹은 다시 날짜순으로 둔다)
  const ROWS = () => [
    { date: M, kind: 1, memo: '가족 여행', src: 'me' },
    { date: F, kind: 1, memo: '가족 여행', src: 'me' },
    { date: `${Y}-03-05`, kind: 2, memo: '', src: 'att' },
    { date: `${Y}-01-14`, kind: 1, memo: '', src: 'att' },
  ];
  const ST = (o = {}) => Object.assign({ ok: true, year: Y, total: 15, totalSet: true, defaultTotal: 12, used: 3.5, kinds: KINDS, rows: ROWS() }, o);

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
      q: (s) => doc.querySelector(s), qa: (s) => [...doc.querySelectorAll(s)],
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
      async tick(ms) { clock.advance(ms); await settle(); },
      async click(sel) { const e = typeof sel === 'string' ? doc.querySelector(sel) : sel; assert.ok(e, `누를 것(${sel})이 없다`); e.click(); await settle(); },
      async key(el, key) { el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await settle(); },
      async enter(el) { await W.key(el, 'Enter'); },
      async change(el, v) { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await settle(); },
      seen: [],
      btn: () => (W.el('usLeaveLeft') || {}).textContent,
      meta: () => ['usLeaveYear', 'usLeaveTotal', 'usLeaveUsed'].map((id) => (W.el(id) || {}).textContent).join(' '),
      uiOpen: () => { const m = W.el('userModal'); return !!m && !m.classList.contains('hidden') && !m.classList.contains('closing'); },
      //  사용자 정보 창을 열고(닫혀 있으면. 열 때 올해를 다시 읽으니 st 로 답한다) [휴가 계산기] 를 누른다
      async calc(st) {
        if (!W.uiOpen()) { w.eval('openUserInfo()'); await settle(); if (W.pend('leaveGet').length) await W.reply('leaveGet', st || ST()); }
        await W.click('#usLeaveCalc');
      },
      popOpen: () => { const p = W.el('leavePop'); return !!p && !p.classList.contains('hidden'); },
      sheetOpen: () => { const s = W.el('lvSheet'); return !!s && !s.classList.contains('hidden'); },
      rows: (id) => W.qa('#' + id + ' .lv-row').map((r) => [...r.children].map((c) => c.textContent)),
      close: () => { try { w.close(); } catch (_) {} },
    };
    const stack = doc.getElementById('toastStack');
    if (stack) new w.MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = n.querySelector && n.querySelector('.t-msg'); if (t) W.seen.push(t.textContent); } }).observe(stack, { childList: true });
    await settle();
    if (full) {
      await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
      w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
      await settle(); clock.advance(5); await settle();
      for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
      await settle();
    }
    return W;
  }
  //  검사 함수 fn(W) 를 진짜 앱으로 돌려 통과를 보고, 깬 앱마다 다시 돌려 실패를 본다(변이 짝)
  async function run(fn, src = app) { const W = await boot({ src }); try { await fn(W); } finally { W.close(); } }
  async function fails(fn, src, re) {
    let err = null;
    try { await run(fn, src); } catch (e) { err = e; }
    assert.ok(err, '깬 앱인데 검사가 통과했다(변이를 잡지 못한다)');
    if (re) assert.match(String(err && err.message), re);
  }
  //  켤 때 올해 상태에 답하고 팝오버를 연다
  async function bootCount(W, st = ST()) {
    const p = W.pend('leaveGet');
    assert.strictEqual(p.length, 1, '켤 때 올해 휴가를 읽지 않았다');
    assert.strictEqual(p[0].year, Y, '켤 때 읽는 해가 올해가 아니다');
    await W.reply('leaveGet', st);
  }
  async function openPop(W, st = ST()) {
    await W.calc(st);
    assert.ok(W.popOpen(), '[휴가 계산기] 를 눌러도 계산기가 열리지 않았다');
    const p = await W.reply('leaveGet', st);
    assert.strictEqual(p.year, Y, '열 때 올해를 읽지 않았다');
  }
  const GROUP_FM = [`${fmtD(F)}~${fmtD(M)}`, '연차', '2.0'];

  // ── 사용자 정보 창의 휴가 구획 ──
  async function label(W) {
    assert.strictEqual(W.btn(), '-', '읽기 전 구획 글자가 "-" 가 아니다');
    await bootCount(W);
    assert.strictEqual(W.btn(), '11.5일 남음', '구획이 "남은 일수일 남음" 이 아니다');
    assert.strictEqual(W.meta(), `${Y} 15 3.5`, '휴가 칸의 해, 전체, 사용이 아니다');
    assert.strictEqual(W.el('usLeaveSec').querySelectorAll('.lv-us-kv dt').length, 2, '휴가 칸 목록이 전체와 사용 두 줄이 아니다');
    //  도넛: 구획 안, 가운데 남은 일수, 호는 남은 몫(11.5/15). 팝오버 도넛과 같은 원(r 42)과 같은 클래스(.lv-dn 만)
    const sec = W.el('usLeaveSec'), arc = W.el('usLeaveArc');
    assert.ok(arc && sec.contains(arc) && arc.closest('.lv-dn') && arc.closest('.lv-dn').className === 'lv-dn', '구획에 팝오버와 같은 도넛이 없다');
    assert.strictEqual(W.el('usLeaveNum').textContent, '11.5', '구획 도넛 가운데가 남은 일수가 아니다');
    const C = 2 * Math.PI * 42;
    assert.strictEqual(arc.getAttribute('stroke-dasharray'), (11.5 / 15 * C).toFixed(2) + ' ' + C.toFixed(2), '구획 도넛 호가 남은 몫(11.5/15)이 아니다');
    assert.strictEqual(arc.getAttribute('r'), '42', '구획 도넛이 팝오버 도넛과 같은 원이 아니다');
    assert.strictEqual(sec.querySelectorAll('.lv-us-bar, #usLeaveBar').length, 0, '구획에 예전 막대가 남았다');
  }
  async function labelDefault(W) {
    await bootCount(W, ST({ total: null, totalSet: false, used: 3 }));
    assert.strictEqual(W.btn(), '9일 남음', '전체가 오지 않은 해(행 없음)를 기본 12 로 세지 않는다');
    assert.strictEqual(W.meta(), `${Y} 12 3`, '전체가 오지 않은 해의 구획 전체가 기본 12 가 아니다');
  }
  test('(R) 켤 때 올해를 읽고 구획은 도넛("n일 남음", 남은 몫 호), 휴가 올해, 전체, 사용', () => run(label));
  test('(R) 그해 전체가 없으면 기본 12 에서 뺀다("9일 남음")', () => run(labelDefault));
  test('(M) 구획을 쓴 일수로 바꾸거나 호를 쓴 몫으로 바꾸거나 도넛을 빼거나 켤 때 읽지 않으면 구획 검사가 잡는다', async () => {
    await fails(label, mutate(app, "if(num) num.textContent = st ? lvFmt(left) : none;", "if(num) num.textContent = st ? lvFmt(st.used) : none;"), /남은 일수/);
    await fails(label, mutate(app, "frac = st && st.total > 0 ? Math.max(0, Math.min(1, left / st.total)) : 0;", "frac = st && st.total > 0 ? Math.max(0, Math.min(1, st.used / st.total)) : 0;"), /남은 몫/);
    await fails(label, mutate(app, "  lvDonutSet(document.getElementById('usLeaveArc'), document.getElementById('usLeaveNum'), st, '-');\n", ''), /"-"|가운데가 남은 일수/);
    await fails(label, mutate(app, "  if(dn) dn.innerHTML = lvDonutHtml('usLeaveArc', 'usLeaveNum', 'usLeaveLeft');", ''), /도넛이 없다|"-"/);
    await fails(label, mutate(app, "  set('usLeaveUsed', st ? lvFmt(st.used) : '-');", "  set('usLeaveUsed', st ? lvFmt(st.total - st.used) : '-');"), /전체, 사용/);
    await fails(label, mutate(app, "  set('usLeaveTotal', st ? lvFmt(st.total) : '-');", ''), /전체/);
    await fails(label, mutate(app, '    if(!PEER) lvOnBootApplied();\n', ''), /켤 때/);
  });

  //  창: 열 때 다시 읽기, [휴가 계산기] 로 열고(창 안, aria-expanded), Esc 는 팝오버만, 창을 닫으면 팝오버도 닫힌다, 로그인 전에는 숨는다
  async function userWin(W) {
    await bootCount(W);
    assert.ok(!W.el('usLeaveSec').classList.contains('hidden'), '로그인했는데 구획이 숨어 있다');
    const n0 = W.count('leaveGet');
    W.ev('openUserInfo()'); await settle();
    assert.strictEqual(W.count('leaveGet'), n0 + 1, '사용자 정보 창을 열 때 올해를 다시 읽지 않았다');
    await W.reply('leaveGet', ST({ used: 4 }));
    assert.strictEqual(W.btn(), '11일 남음', '창을 열 때 읽은 수가 구획에 없다');
    await W.click('#usLeaveCalc');
    assert.ok(W.popOpen(), '[휴가 계산기] 가 계산기를 열지 않았다');
    await W.reply('leaveGet', ST({ used: 4 }));
    assert.strictEqual(W.el('leavePop').parentElement, W.el('userModal'), '팝오버가 사용자 정보 창 안에 있지 않다(창이 열린 동안 inert 에 걸린다)');
    assert.strictEqual(W.el('usLeaveCalc').getAttribute('aria-expanded'), 'true', '[휴가 계산기] 의 aria-expanded 가 true 가 아니다');
    //  Esc 는 팝오버만 닫는다. 창은 그대로, 초점은 [휴가 계산기]
    await W.key(W.el('lvTotal'), 'Escape');
    assert.ok(!W.popOpen(), 'Esc 가 팝오버를 닫지 않았다');
    assert.ok(W.uiOpen(), 'Esc 가 팝오버와 함께 사용자 정보 창까지 닫았다');
    assert.strictEqual(W.doc.activeElement, W.el('usLeaveCalc'), '닫은 뒤 초점이 [휴가 계산기] 로 돌아가지 않았다');
    assert.strictEqual(W.el('usLeaveCalc').getAttribute('aria-expanded'), 'false');
    //  창을 닫으면 팝오버도 닫힌다
    await W.click('#usLeaveCalc'); await W.reply('leaveGet', ST());
    assert.ok(W.popOpen());
    W.ev("closeModal('#userModal')"); await W.tick(300);
    assert.ok(!W.popOpen(), '사용자 정보 창을 닫았는데 팝오버가 남았다');
    //  로그인 전(계정 없음)에는 구획이 숨는다
    W.ev('applyUser(null)'); await settle();
    assert.ok(W.el('usLeaveSec').classList.contains('hidden'), '로그인 전인데 구획이 보인다');
  }
  test('(R) 창: 열 때 다시 읽고, [휴가 계산기] 로 연 팝오버는 창 안, Esc 는 팝오버만, 창을 닫으면 팝오버도 닫힘, 로그인 전 숨김', () => run(userWin));
  test('(M) 창 열 때 읽기, 창 안에 두기, Esc 멈춤, 창 닫기 연결, 숨김을 깨면 창 검사가 잡는다', async () => {
    await fails(userWin, mutate(app, '  if(currentUser) lvRefreshCount();\n}', '}'), /다시 읽지 않았다/);
    await fails(userWin, mutate(app, "  (document.getElementById('userModal') || document.body).appendChild(pop);", '  document.body.appendChild(pop);'), /창 안에/);
    await fails(userWin, mutate(app, "    if(ev.key !== 'Escape' || !LV.open || !lvTopIsUser()) return;\n    ev.preventDefault(); ev.stopImmediatePropagation();", "    if(ev.key !== 'Escape' || !LV.open || !lvTopIsUser()) return;\n    ev.preventDefault();"), /창까지 닫았다/);
    await fails(userWin, mutate(app, "  if(ov.id === 'userModal'){ try{ if(LV.open) lvClose(false); }catch(_){} }", ''), /팝오버가 남았다/);
    await fails(userWin, mutate(app, "  sec.classList.toggle('hidden', !currentUser);\n  const st = LV.cur", '  const st = LV.cur'), /로그인/);
  });
  test('(M) 기본값 상수를 바꾸거나 기본값을 쓰지 않으면 기본 12 검사가 잡는다', async () => {
    await fails(labelDefault, mutate(app, 'const LEAVE_DEFAULT_DAYS = 12;', 'const LEAVE_DEFAULT_DAYS = 15;'), /기본 12/);
    await fails(labelDefault, mutate(app, ': LEAVE_DEFAULT_DAYS;\n', ': 0;\n'), /기본 12/);
  });

  // ── 게이지 ──
  async function gauge(W) {
    await bootCount(W);
    await openPop(W);
    assert.strictEqual(W.el('lvYear').textContent, String(Y));
    //  머리줄: 왼쪽에 제목과 해 고르기(휴가 ‹ 2026 ›), 오른쪽 끝은 ✕ 하나
    const hd = W.q('#leavePop > .pop-head');
    assert.deepStrictEqual([...hd.children].map((c) => c.tagName === 'B' ? 'title:' + c.textContent : c.className), ['title:휴가', 'lv-tools', 'pop-head-r'], '머리줄이 제목, 해 고르기, 오른쪽 끝 순이 아니다');
    assert.deepStrictEqual([...hd.querySelector('.pop-head-r').children].map((c) => c.dataset.popx != null ? 'x' : c.className), ['x'], '머리줄 오른쪽 끝에 ✕ 밖의 것이 있다');
    assert.strictEqual(W.qa('#leavePop [data-lvview], #leavePop .seg-b').length, 0, '팝오버에 보기 고르기 단추가 있다');
    assert.strictEqual(W.el('lvTotal').value, '15', '전체 칸이 15 가 아니다');
    assert.strictEqual(W.el('lvUsed').textContent, '3.5');
    assert.strictEqual(W.el('lvLeft').textContent, '11.5', '남음이 전체 빼기 사용이 아니다');
    assert.strictEqual(W.el('lvDnNum').textContent, '11.5', '도넛 가운데가 남은 일수가 아니다');
    const r = W.rows('lvRecent');
    assert.ok(r.every((x) => /^\d{2}\/\d{2}\([일월화수목금토]\)/.test(x[0])), '날짜가 두 자리 MM/DD(요일)이 아니다');
    assert.deepStrictEqual(r.map((x) => x.slice(0, 3)), [GROUP_FM, [fmtD(`${Y}-03-05`), '반차', '0.5'], [fmtD(`${Y}-01-14`), '연차', '1.0']],
      '최근 줄(최근이 위, 주말만 사이에 둔 같은 종류와 메모는 한 줄, 종류 이름, 일수)이 다르다');
    assert.deepStrictEqual(r.map((x) => x[x.length - 1]), ['', '근태', '근태'], '근태 꼬리표가 근태에서 온 줄에만 있지 않다');
    assert.strictEqual(r[0][3], '가족 여행', '메모가 줄에 없다');
    assert.strictEqual(W.el('usLeaveCalc').getAttribute('aria-expanded'), 'true');
    //  기본값 해: 전체 칸에 12, 다른 해의 회신은 구획(올해)을 바꾸지 않는다
    await W.click('[data-lv="prev"]');
    await W.reply('leaveGet', ST({ year: Y - 1, total: null, totalSet: false, used: 1, rows: [{ date: `${Y - 1}-05-04`, kind: 1, memo: '', src: 'att' }] }));
    assert.strictEqual(W.el('lvTotal').value, '12', '전체가 없는 해의 칸이 기본 12 가 아니다');
    assert.strictEqual(W.el('lvLeft').textContent, '11', '기본값 해에 남음이 없다');
    assert.strictEqual(W.btn(), '11.5일 남음', '다른 해의 회신이 구획(올해)을 바꿨다');
    //  ✕ 머리와 Esc 로 닫는다
    await W.click('#leavePop [data-popx]');
    assert.ok(!W.popOpen(), '닫기 ✕ 가 닫지 않는다');
    await W.calc(); await W.reply('leaveGet', ST());
    await W.key(W.el('lvTotal'), 'Escape');
    assert.ok(!W.popOpen(), 'Esc 가 닫지 않는다');
  }
  test('(R) 게이지: 해, 도넛, 전체, 사용, 남음, 최근 줄(두 자리 날짜, 주말을 건넌 묶음, 근태 꼬리표), 해 바꾸기와 기본값 해, 닫기', () => run(gauge));
  test('(M) 남음, 두 자리 날짜, 묶음, 근태 꼬리표, 다른 해 회신 처리, 머리줄 순서, 일수 소수 한 자리를 깨면 게이지 검사가 잡는다', async () => {
    await fails(gauge, mutate(app, "  head.insertBefore(tools, head.querySelector('.pop-head-r'));", "  const hr = head.querySelector('.pop-head-r'); hr.insertBefore(tools, hr.firstChild);"), /제목, 해 고르기/);
    await fails(gauge, mutate(app, "function lvDays1(n){ return (Number(n) || 0).toFixed(1); }", "function lvDays1(n){ return lvFmt(n); }"), /최근 줄/);
    await fails(gauge, mutate(app, "pop.querySelector('#lvLeft').textContent = st ? lvFmt(left) : '';", "pop.querySelector('#lvLeft').textContent = st ? lvFmt(st.total) : '';"), /남음/);
    await fails(gauge, mutate(app, "  return m[2] + '/' + m[3] + '(' + CAL_DOW[d.getDay()] + ')';", "  return Number(m[2]) + '/' + Number(m[3]) + '(' + CAL_DOW[d.getDay()] + ')';"), /두 자리/);
    await fails(gauge, mutate(app, 'lvNextWork(g.dates[g.dates.length - 1]) === x.date', 'lvAddDay(g.dates[g.dates.length - 1], 1) === x.date'), /한 줄/);
    await fails(gauge, mutate(app, `(g.src === 'att' ? '<span class="lv-src">근태</span>' : '')`, `'<span class="lv-src">근태</span>'`), /근태 꼬리표/);
    await fails(gauge, mutate(app, '  if(st.year === lvThisYear() && !lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open', '  if(!lvOlder(st, LV.cur)) LV.cur = st;\n  if(LV.open'), /구획\(올해\)/);
  });

  // ── 그해 줄 전부, 높이 고정 ──
  //  줄이 많아도(여섯 묶음) 다 보이고 최근이 위. 팝오버 높이는 줄 수, 시트, 빈 해에서 같다. 다른 계정으로 바뀌어도 보기는 하나
  async function allRows(W) {
    const many = [5, 4, 3, 2, 1].map((m) => ({ date: `${Y}-0${m}-1${m}`, kind: 2, memo: '메모' + m, src: 'me' }));
    const st = ST({ rows: [...many, ...ROWS().slice(3)], used: 3.5 });
    const days = st.rows.map((r) => r.date).sort().reverse();
    await bootCount(W); await openPop(W, st);
    const H = W.el('leavePop').style.height;
    assert.strictEqual(H, '470px', '팝오버 높이가 470px 이 아니다');
    const r = W.rows('lvRecent');
    assert.strictEqual(r.length, 6, '그해 줄이 다 보이지 않는다(최근 몇 줄만 보인다)');
    assert.deepStrictEqual(r.map((x) => x[0]), days.map(fmtD), '그해 줄이 최근이 위가 아니다');
    //  시트를 열어도, 빈 해도 높이는 같다
    await W.click('#lvAddOpen');
    assert.ok(W.sheetOpen(), '시트가 열리지 않았다');
    assert.strictEqual(W.el('leavePop').style.height, H, '시트를 열자 팝오버 높이가 바뀌었다');
    await W.key(W.el('lvMemo'), 'Escape');
    await W.click('[data-lv="next"]');
    await W.reply('leaveGet', ST({ year: Y + 1, rows: [], used: 0 }));
    assert.strictEqual(W.el('leavePop').style.height, H, '빈 해에서 팝오버 높이가 바뀌었다');
    assert.strictEqual(W.el('lvRecent').textContent, '기록 없음', '빈 해에 기록 없음 한 줄이 없다');
    //  다른 계정도 같은 한 보기
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    await W.reply('leaveGet', ST());
    await W.calc(); await W.reply('leaveGet', ST());
    assert.strictEqual(W.rows('lvRecent').length, 3, '다른 계정의 그해 줄이 다 보이지 않는다');
    assert.strictEqual(W.w.localStorage.getItem('tc_lvView:k1'), null, '보기를 기억한다(보기는 하나다)');
  }
  test('(R) 그해 줄 전부(최근이 위), 팝오버 높이는 줄 수와 시트와 빈 해에서 같다, 계정이 바뀌어도 보기는 하나', () => run(allRows));
  test('(M) 줄 수를 자르거나 순서를 뒤집거나 높이 고정을 풀면 그해 줄 검사가 잡는다', async () => {
    await fails(allRows, mutate(app, '  const rows = groups.map((g, i) => [g, i]).reverse();', '  const rows = groups.map((g, i) => [g, i]).reverse().slice(0, 4);'), /다 보이지/);
    await fails(allRows, mutate(app, '  const rows = groups.map((g, i) => [g, i]).reverse();', '  const rows = groups.map((g, i) => [g, i]);'), /최근이 위/);
    await fails(allRows, mutate(app, "  pop.style.height = h + 'px';\n", ''), /470px/);
  });

  // ── 전체 고치기 ──
  async function total(W) {
    await bootCount(W); await openPop(W);
    const inp = W.el('lvTotal');
    await W.change(inp, '15');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '같은 값인데 보냈다');
    await W.change(inp, '100');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '범위 밖(100)을 보냈다');
    assert.strictEqual(inp.value, '15', '범위 밖 값을 지금 값으로 되돌리지 않았다');
    assert.ok(W.seen.includes('전체 일수는 0부터 99.5까지 0.5 단위로 적습니다'), '범위 밖을 알리지 않았다');
    await W.change(inp, '15.3');
    assert.strictEqual(W.count('leaveSetTotal'), 0, '0.5 단위가 아닌 값을 보냈다');
    inp.value = '16.5'; await W.enter(inp);
    const p = W.pend('leaveSetTotal')[0];
    assert.ok(p, 'Enter 로 보내지 않았다');
    assert.deepStrictEqual([p.year, p.total], [Y, 16.5], '보낸 해와 전체가 다르다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '13일 남음', '저장 뒤 구획가 바뀌지 않았다');
    assert.strictEqual(W.el('lvLeft').textContent, '13', '저장 뒤 남음이 바뀌지 않았다');
  }
  test('(R) 전체 고치기: 같으면 안 보냄, 범위 밖과 0.5 단위 아님은 알리고 되돌림, Enter 로 보내고 구획와 남음이 바뀜', () => run(total));
  test('(M) 범위 확인을 빼거나 같은 값 거르기를 빼면 전체 고치기 검사가 잡는다', async () => {
    await fails(total, mutate(app, "|| !lvHalf(v) || v < 0 || v > LV_TOTAL_MAX){", '|| !lvHalf(v) || v < 0){'), /범위 밖/);
    await fails(total, mutate(app, '  if(v === now) return;\n', ''), /같은 값/);
  });

  // ── 아래 시트: 넣기 ──
  async function add(W) {
    await bootCount(W);
    await openPop(W, ST({ kinds: [...KINDS, { code: 3, name: '반반차', days: 0.25, active: true }, { code: 4, name: '옛 종류', days: 1, active: false }] }));
    assert.ok(!W.sheetOpen(), '누르기 전에 시트가 열려 있다');
    await W.click('#lvAddOpen');
    assert.ok(W.sheetOpen(), '[+ 휴가 입력] 이 시트를 열지 않았다');
    assert.deepStrictEqual(W.qa('#lvKinds [data-lvkind]').map((b) => b.textContent), ['연차', '반차', '반반차'], '종류 단추가 회신의 쓰는 종류(쓰지 않는 종류 빼고)가 아니다');
    assert.ok(W.q('#lvKinds [data-lvkind="1"]').classList.contains('active'), '첫 종류가 골라져 있지 않다');
    assert.ok(W.el('lvSheetDel').classList.contains('lv-off'), '넣기 시트에 [지우기] 가 보인다');
    assert.strictEqual(W.el('lvSheetOk').textContent, '입력', '입력 시트의 단추가 [입력] 이 아니다');
    assert.strictEqual(W.el('lvAddOpen').textContent, '+ 휴가 입력', '여는 단추가 [+ 휴가 입력] 이 아니다');
    assert.strictEqual(W.el('lvSheet').getAttribute('aria-label'), '휴가 입력');
    const today = W.ev('todayYmd()');
    assert.deepStrictEqual([W.el('lvFrom').value, W.el('lvTo').value], [today, today], '기간 기본값이 오늘이 아니다');
    const from = W.el('lvFrom'), to = W.el('lvTo'), memo = W.el('lvMemo');
    const setRange = async (a, b) => { from.value = a; to.value = b; from.dispatchEvent(new W.w.Event('input', { bubbles: true })); await settle(); };
    //  금요일부터 다음 화요일: 주말을 빼고 평일 셋
    await setRange(F, T);
    assert.strictEqual(W.el('lvCount').textContent, '평일 3일, 3일 사용', '기간의 평일 수(주말 빼고)와 쓸 일수가 다르다');
    await W.click('#lvKinds [data-lvkind="2"]');
    assert.strictEqual(W.el('lvCount').textContent, '평일 3일, 1.5일 사용', '종류를 바꿔도 쓸 일수가 바뀌지 않는다');
    //  틀린 기간과 메모는 알리고 보내지 않는다
    await setRange(T, F); await W.enter(memo);
    await setRange(`${Y - 1}-12-31`, F); await W.enter(memo);
    await setRange(SAT, SUN); await W.enter(memo);
    await setRange(F, T); memo.value = '가'.repeat(41); await W.enter(memo);
    assert.strictEqual(W.count('leaveSave'), 0, '틀린 넣기(거꾸로 된 기간, 다른 해, 주말뿐, 41자 메모)를 보냈다');
    for (const m of ['시작일이 끝일보다 늦습니다', '날짜는 고른 해 안이어야 합니다', '넣을 평일이 없습니다', '메모는 40자까지 적습니다']) assert.ok(W.seen.includes(m), `틀린 넣기를 알리지 않았다: ${m}`);
    memo.value = '가상 휴가'; await W.enter(memo);
    const p = W.pend('leaveSave')[0];
    assert.ok(p, 'Enter 로 넣지 않았다');
    assert.deepStrictEqual([p.dates, p.kind, p.memo], [[F, M, T], 2, '가상 휴가'], '보낸 날짜(주말 빼고), 종류, 메모가 다르다');
    assert.strictEqual(p.year, undefined, '넣기에 해를 따로 보냈다(날짜가 해를 정한다)');
    await W.click('#lvSheetOk');
    assert.strictEqual(W.count('leaveSave'), 1, '[입력] 을 또 누르자 같은 입력을 두 번 보냈다');
    const rows = [{ date: T, kind: 2, memo: '가상 휴가', src: 'me' }, { date: M, kind: 2, memo: '가상 휴가', src: 'me' }, { date: F, kind: 2, memo: '가상 휴가', src: 'me' }, ...ROWS().slice(2)];
    await W.reply('leaveSave', ST({ used: 3, rows }));
    assert.ok(!W.sheetOpen(), '넣은 뒤 시트가 닫히지 않았다');
    assert.deepStrictEqual(W.rows('lvRecent')[0].slice(0, 3), [`${fmtD(F)}~${fmtD(T)}`, '반차', '1.5'], '넣은 줄이 한 줄로 보이지 않는다');
    assert.strictEqual(W.btn(), '12일 남음', '넣은 뒤 구획가 바뀌지 않았다');
    //  하루(시작 = 끝)는 주말이어도 그날 하나
    await W.click('#lvAddOpen');
    await setRange(SAT, SAT);
    assert.strictEqual(W.el('lvCount').textContent, '평일 1일, 1일 사용', '하루(시작 = 끝)가 주말이면 그날 하나로 세지 않는다');
    await W.click('#lvSheetOk');
    assert.deepStrictEqual(W.pend('leaveSave')[0].dates, [SAT], '하루 넣기가 그날 하나가 아니다');
    await W.reply('leaveSave', ST());
    //  평일에 든 공휴일이 낀 기간은 공휴일을 뺀다(해마다 요일이 달라 고정 공휴일 가운데 평일인 것을 고른다. 2026 광복절은 토요일)
    const hol = ['03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'].map((md) => `${Y}-${md}`).find((d) => dow(d) !== 0 && dow(d) !== 6 && W.ev(`!!holidayOn('${d}')`));
    assert.ok(hol, '평일에 든 고정 공휴일을 찾지 못했다');
    await W.click('#lvAddOpen');
    await setRange(addDays(hol, -2), addDays(hol, 2));
    const want = [];
    for (let d = addDays(hol, -2); d <= addDays(hol, 2); d = addDays(d, 1)) if (dow(d) !== 0 && dow(d) !== 6 && !W.ev(`holidayOn('${d}')`)) want.push(d);
    assert.ok(!want.includes(hol) && want.length > 0);
    await W.click('#lvSheetOk');
    assert.deepStrictEqual(W.pend('leaveSave')[0].dates, want, '공휴일을 빼지 않았다');
    await W.reply('leaveSave', ST());
  }
  test('(R) 넣기: 종류 단추는 회신의 종류, 기간은 주말과 공휴일 빼고 하루는 그날, 평일 수와 쓸 일수, 틀린 값은 안 보냄, Enter 와 [입력] 은 한 번', () => run(add));
  test('(M) 주말 빼기, 하루 규칙, 공휴일 빼기, 종류 거르기, 메모 확인, 같은 넣기 거르기, 단추 글자([+ 휴가 입력], [입력])를 깨면 넣기 검사가 잡는다', async () => {
    await fails(add, mutate(app, "  pop.querySelector('#lvSheetOk').textContent = s.mode === 'edit' ? '저장' : '입력';", "  pop.querySelector('#lvSheetOk').textContent = s.mode === 'edit' ? '저장' : '넣기';"), /\[입력\]/);
    await fails(add, mutate(app, 'id="lvAddOpen">+ 휴가 입력</button>', 'id="lvAddOpen">+ 휴가 넣기</button>'), /휴가 입력/);
    await fails(add, mutate(app, ' && out.length <= LV_DATES_MAX; d = lvAddDay(d, 1), i++) if(lvWorkday(d)) out.push(d);', ' && out.length <= LV_DATES_MAX; d = lvAddDay(d, 1), i++) out.push(d);'), /평일 수|보낸 날짜/);
    await fails(add, mutate(app, '  if(from === to) return [from];\n', ''), /하루/);
    await fails(add, mutate(app, 'return w !== 0 && w !== 6 && !holidayOn(ds); }', 'return w !== 0 && w !== 6; }'), /공휴일/);
    await fails(add, mutate(app, '  const kinds = LV.st.kinds.filter(k => k.active || (g && k.code === g.kind));', '  const kinds = LV.st.kinds;'), /종류 단추/);
    await fails(add, mutate(app, "  if([...memo].length > LV_MEMO_MAX){ toast('메모는 40자까지 적습니다', 'warn'); return; }\n", ''), /틀린 넣기/);
    await fails(add, mutate(app, '  if(key && pend.has(key)) return null;\n', ''), /두 번|그날 하나/);   // 두 번 나간 넣기가 뒤 검사의 첫 요청을 밀어내도 잡힌 것이다
  });

  // ── 아래 시트: 고치기와 지우기 ──
  async function edit(W) {
    await bootCount(W); await openPop(W);
    //  묶음 줄을 누르면 그 묶음으로 고치기 시트
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    assert.ok(W.sheetOpen(), '줄을 눌러도 고치기 시트가 열리지 않았다');
    assert.deepStrictEqual([W.el('lvFrom').value, W.el('lvTo').value, W.el('lvMemo').value], [F, M, '가족 여행'], '고치기 시트에 묶음의 기간과 메모가 없다');
    assert.ok(W.q('#lvKinds [data-lvkind="1"]').classList.contains('active'), '묶음의 종류가 골라져 있지 않다');
    assert.ok(!W.el('lvSheetDel').classList.contains('lv-off'), '고치기 시트에 [지우기] 가 없다');
    assert.strictEqual(W.el('lvSheetOk').textContent, '저장');
    //  바뀐 것이 없으면 보내지 않고 닫는다
    await W.click('#lvSheetOk');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '바뀐 것이 없는데 보냈다');
    assert.ok(!W.sheetOpen(), '바뀐 것이 없는 [저장] 이 시트를 닫지 않았다');
    //  끝을 금요일로 줄이면 남은 날과 빠진 월요일(remove)을 leaveSave 한 번에 보낸다(호스트가 한 트랜잭션에서 지우고 넣는다)
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    assert.strictEqual(W.count('leaveDelete'), 0, '고치기가 지우기를 따로 보냈다(leaveSave 한 번이어야 한다)');
    const s = W.pend('leaveSave')[0];
    assert.ok(s, '고치기를 보내지 않았다');
    assert.deepStrictEqual([s.dates, s.kind, s.memo, s.remove], [[F], 1, '가족 여행', [M]], '고치기가 남은 날과 빠진 날(remove, 월요일)을 한 번에 보내지 않았다');
    await W.reply('leaveSave', ST({ rows: ROWS().slice(1), used: 2.5 }));
    assert.ok(!W.sheetOpen(), '고친 뒤 시트가 닫히지 않았다');
    //  근태 줄을 고치면 넣기로 간다(출처는 호스트가 직접으로 바꾼다)
    await W.click(W.qa('#lvRecent .lv-row').find((r) => r.dataset.src === 'att'));
    W.el('lvMemo').value = '병원';
    await W.click('#lvSheetOk');
    const a = W.pend('leaveSave')[0];
    assert.ok(a && a.dates.length === 1 && a.memo === '병원' && a.remove === undefined, '근태 줄 고치기를 보내지 않았다(빠진 날이 없으면 remove 도 없다)');
    await W.reply('leaveSave', ST({ rows: [{ date: F, kind: 1, memo: '가족 여행', src: 'me' }, { date: `${Y}-03-05`, kind: 2, memo: '병원', src: 'me' }, ROWS()[3]], used: 2.5 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x[x.length - 1]), ['', '', '근태'], '직접으로 바뀐 줄에 근태 꼬리표가 남았다');
    //  [지우기] 는 확인 창 없이 그 묶음의 날짜를 지운다. Esc 는 시트만 닫는다
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.key(W.el('lvMemo'), 'Escape');
    assert.ok(!W.sheetOpen() && W.popOpen(), 'Esc 가 시트만 닫지 않았다');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.click('#lvSheetDel');
    const del = W.pend('leaveDelete')[0];
    assert.ok(del && JSON.stringify(del.dates) === JSON.stringify([F]), '[지우기] 가 그 묶음의 날짜를 지우지 않았다');
    assert.ok(!W.el('confirmModal') || !W.el('confirmModal').classList.contains('open'), '지우기에 확인 창이 떴다');
    await W.reply('leaveDelete', ST({ rows: ROWS().slice(2), used: 1.5 }));
    assert.ok(!W.sheetOpen(), '지운 뒤 시트가 닫히지 않았다');
  }
  test('(R) 고치기: 줄을 누르면 그 묶음, 바뀐 것이 없으면 안 보냄, 남은 날과 빠진 날을 leaveSave 한 번에, 근태 줄도 고침, [지우기] 는 확인 없이, Esc 는 시트만', () => run(edit));
  test('(M) 빠진 날 지우기, 바뀜 없음 거르기, 줄 누르기 배선, Esc 시트 닫기를 깨면 고치기 검사가 잡는다', async () => {
    await fails(edit, mutate(app, '  const gone = g ? g.dates.filter(d => !dates.includes(d)) : [];', '  const gone = [];'), /빠진 날/);
    await fails(edit, mutate(app, '  if(g && g.kind === s.kind && g.memo === memo && g.dates.join() === dates.join()){ lvSheetClose(); return; }\n', ''), /바뀐 것이 없는데/);
    await fails(edit, mutate(app, "  const row = t.closest('[data-lvg]'); if(row && LV.groups){ const g = LV.groups[Number(row.dataset.lvg)]; if(g) lvSheetOpen('edit', g); return; }\n", ''), /고치기 시트가 열리지/);
    await fails(edit, mutate(app, '    if(LV.sheet){ lvSheetClose(); return; }\n', ''), /시트만/);
  });

  // ── 주말 줄과 묶음 고치기(주말이 낀 묶음을 고치다 그날을 지우던 결함) ──
  //  토요일과 월요일 줄(종류, 메모 같음)은 두 줄이다. 주말과 공휴일 줄은 늘 혼자 한 줄
  const WK_ROWS = () => [{ date: M, kind: 1, memo: '이사', src: 'me' }, { date: SAT, kind: 1, memo: '이사', src: 'me' }];
  async function weekend(W) {
    await bootCount(W); await openPop(W, ST({ rows: WK_ROWS(), used: 2 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x.slice(0, 3)), [[fmtD(M), '연차', '1.0'], [fmtD(SAT), '연차', '1.0']], '토요일과 월요일 줄이 두 줄로 보이지 않는다');
    for (const i of [0, 1]) {
      await W.click(W.qa('#lvRecent .lv-row')[i]);
      await W.click('#lvSheetOk');
    }
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '바뀐 것이 없는 주말 줄 고치기를 보냈다');
    await W.click(W.qa('#lvRecent .lv-row')[1]);
    W.el('lvMemo').value = '이사 준비';
    await W.click('#lvSheetOk');
    const p = W.pend('leaveSave')[0];
    assert.ok(p && JSON.stringify([p.dates, p.remove]) === JSON.stringify([[SAT], undefined]), '토요일 줄 고치기가 그날 하나를 보내지 않았다');
    await W.reply('leaveSave', ST({ rows: WK_ROWS(), used: 2 }));
  }
  //  묶음에 주말이 든 경우(묶음 규칙이 그렇게 접어도): 기간을 그대로 두면 날짜는 묶음의 날짜다. 바뀐 것이 없으면 안 보내고, 메모만 바꾸면 그 날짜 그대로
  async function weekendGroup(W) {
    await bootCount(W); await openPop(W, ST({ rows: WK_ROWS(), used: 2 }));
    assert.deepStrictEqual(W.rows('lvRecent').map((x) => x[0]), [`${fmtD(SAT)}~${fmtD(M)}`], '(시험 준비) 묶음 규칙을 끈 앱에서 토요일과 월요일이 한 묶음이 아니다');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    await W.click('#lvSheetOk');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete')], [0, 0], '주말이 든 묶음을 그대로 저장했는데 보냈다(토요일을 지운다)');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvMemo').value = '이사 준비';
    await W.click('#lvSheetOk');
    const p = W.pend('leaveSave')[0];
    assert.ok(p && JSON.stringify([p.dates, p.remove]) === JSON.stringify([[SAT, M], undefined]), '주말이 든 묶음의 메모만 바꿨는데 날짜가 묶음의 날짜가 아니다(토요일이 빠지거나 지워진다)');
    await W.reply('leaveSave', ST({ rows: WK_ROWS(), used: 2 }));
  }
  const noWkJoin = mutate(app, 'lvWorkday(last) && lvWorkday(x.date) && ', '');
  test('(R) 주말 줄: 토요일과 월요일은 두 줄, 바뀐 것이 없으면 안 보냄, 고치면 그날 하나', () => run(weekend));
  test('(R) 주말이 든 묶음: 기간을 그대로 두면 묶음의 날짜로 저장(안 보냄, 메모만 바꾸면 그 날짜 그대로)', () => run(weekendGroup, noWkJoin));
  test('(M) 주말 줄 묶기 규칙이나 묶음 날짜 그대로 쓰기를 빼면 주말 검사가 잡는다', async () => {
    await fails(weekend, noWkJoin, /두 줄/);
    await fails(weekendGroup, mutate(noWkJoin, 'g && from === g.dates[0] && to === g.dates[g.dates.length - 1] ? g.dates.slice() : lvRangeDates(from, to)', 'lvRangeDates(from, to)'), /보냈다|묶음의 날짜/);
  });

  // ── 편집 잠금 ──
  async function locked(W) {
    await bootCount(W); await openPop(W);
    W.ev('unsaved = true');
    await W.click('#lvAddOpen');
    W.el('lvFrom').value = F; W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    await W.click('#lvSheetNo');
    await W.click(W.qa('#lvRecent .lv-row')[0]);
    W.el('lvTo').value = F;
    await W.click('#lvSheetOk');
    await W.click('#lvSheetDel');
    await W.click('#lvSheetNo');
    await W.change(W.el('lvTotal'), '20');
    assert.deepStrictEqual([W.count('leaveSave'), W.count('leaveDelete'), W.count('leaveSetTotal')], [0, 0, 0], '편집 잠금인데 쓰기를 보냈다');
    assert.strictEqual(W.el('lvTotal').value, '15', '잠금으로 막힌 전체 칸을 되돌리지 않았다');
  }
  test('(R) 편집 잠금이면 넣기, 고치기, 지우기, 전체를 보내지 않는다', () => run(locked));
  test('(M) 쓰기 가운데 하나라도 잠금 관문을 빼면 잠금 검사가 잡는다', async () => {
    await fails(locked, mutate(app, '  if(guardEdit()) return;\n  const gone', '  const gone'), /잠금/);
    await fails(locked, mutate(app, "  if(guardEdit()) return;\n  const r = await lvWrite('leaveDelete', { dates: s.g.dates }", "  const r = await lvWrite('leaveDelete', { dates: s.g.dates }"), /잠금/);
    await fails(locked, mutate(app, '  if(guardEdit()){ inp.value = lvFmt(now); return; }\n', ''), /잠금/);
  });

  // ── 일간 보고 뒤, 계정 바뀜 ──
  async function refresh(W) {
    await bootCount(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '', overtime: 0, leave: { hours: 8, kind: '연차', applied: true, failed: false } })`); await settle();
    const p = W.pend('leaveGet');
    assert.strictEqual(p.length, 1, '일간 보고를 보낸 뒤 휴가를 다시 읽지 않았다');
    await W.reply('leaveGet', ST({ used: 4.5 }));
    assert.strictEqual(W.btn(), '10.5일 남음', '다시 읽은 수가 구획에 없다');
    assert.ok(!W.seen.some((m) => /휴가/.test(m)), '메인 창에 휴가 알림이 떴다(보낸 근태 창에만 뜬다)');
    //  계정이 바뀌면 비우고 새 계정으로 다시 읽는다
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    assert.strictEqual(W.btn(), '-', '계정이 바뀌었는데 앞 사람의 수가 남았다');
    await W.reply('leaveGet', ST({ used: 0, total: 20 }));
    assert.strictEqual(W.btn(), '20일 남음');
  }
  test('(R) 일간 보고를 보낸 뒤 다시 읽고, 계정이 바뀌면 비우고 다시 읽는다', () => run(refresh));
  //  계정이 바뀌면 쓰기 줄의 기억(want, pend)도 새로 한다. 앞 사람의 가는 중인 전체 16.5 가 새 사람의 같은 16.5 를 거르지 않는다
  async function switchWrite(W) {
    await bootCount(W); await openPop(W);
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    assert.strictEqual(W.count('leaveSetTotal'), 1, '(시험 준비) 앞 사람의 전체 쓰기가 나가지 않았다');
    W.ev("applyUser({ loginId: 'k2', name: '이바다' })"); await settle();
    await W.reply('leaveGet', ST());
    await W.calc(); await W.reply('leaveGet', ST());
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));   // 앞 사람의 쓰기 회신(버린다)
    const p = W.pend('leaveSetTotal');
    assert.ok(p.length === 1 && p[0].total === 16.5, '계정이 바뀐 뒤 새 사람의 같은 전체 값(16.5)을 보내지 않았다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '13일 남음', '새 사람의 전체 저장이 구획에 없다');
  }
  test('(R) 계정이 바뀌면 쓰기 줄 기억을 비워 새 사람의 같은 쓰기를 거르지 않는다', () => run(switchWrite));
  test('(M) 계정 바뀜에서 쓰기 줄 기억을 비우지 않으면 계정 바뀜 쓰기 검사가 잡는다', async () => {
    await fails(switchWrite, mutate(app, 'LV.want = null; LV.pend = new Set(); ', ''), /같은 전체 값/);
  });
  test('(M) 보고 뒤 다시 읽기나 계정 바뀜 비우기를 빼면 다시 읽기 검사가 잡는다', async () => {
    await fails(refresh, mutate(app, '  try{ lvOnReportSaved(o.date); }catch(_){}', ''), /다시 읽지 않았다/);
    await fails(refresh, mutate(app, 'LV.user = me; LV.cur = null; LV.st = null;', 'LV.user = me; LV.st = null;'), /앞 사람/);
  });

  // ── 근태 창의 알림(보고의 [휴가] 시간) ──
  async function hookToast(src = app) {
    const W = await boot({ url: 'https://tcapp.local/?win=attend', src, full: false });
    try {
      const say = async (leave) => { W.ev(`__reportDailySaved(${JSON.stringify({ date: `${Y}-04-01`, status: '', overtime: 0, leave })})`); await settle(); };
      await say({ hours: 2, kind: null, applied: false, failed: false });
      assert.ok(W.seen.includes('휴가 2시간은 휴가 계산기에 넣지 않았습니다'), '종류와 맞지 않는 [휴가] 시간을 알리지 않았다');
      await say({ hours: 8, kind: '연차', applied: true, failed: false });
      await say(null);
      assert.strictEqual(W.seen.filter((m) => /휴가/.test(m)).length, 1, '넣었거나 휴가 줄이 없는 보고에도 휴가 알림이 떴다');
      await say({ hours: 4, kind: '반차', applied: false, failed: true });
      assert.ok(W.seen.includes('휴가 기록에 넣지 못했습니다'), '휴가 넣기 실패를 알리지 않았다');
    } finally { W.close(); }
  }
  test('(R) 근태 창: [휴가] 시간이 종류와 맞지 않으면 시간을 알리고, 실패도 알리고, 넣었으면 알리지 않는다', () => hookToast());
  test('(M) 알림 조건이나 근태 창 배선을 빼면 근태 창 알림 검사가 잡는다', async () => {
    await assert.rejects(() => hookToast(mutate(app, "  if(h > 0 && !leave.applied) toast(", "  if(false) toast(")), /알리지 않았다/);
    await assert.rejects(() => hookToast(mutate(app, '    try{ lvHookToast(o.leave); }catch(_){}', '')), /알리지 않았다/);
    await assert.rejects(() => hookToast(mutate(app, "  if(h > 0 && !leave.applied) toast(", "  if(h > 0) toast(")), /넣었거나/);
  });

  // ── 늦게 온 읽기, 겹친 쓰기, 해 바뀜, 팝오버 자리 ──
  //  쓰기 전에 보낸 읽기가 쓰기 회신보다 늦게 와도 옛 수로 돌아가지 않는다(호스트는 요청을 나란히 처리한다)
  async function stale(W) {
    await bootCount(W); await openPop(W);
    W.ev(`__reportDailySaved({ date: '${Y}-04-01', status: '', overtime: 0 })`); await settle();   // 구획 다시 읽기(쓰기 전에 나감)
    W.ev('lvLoad()'); await settle();                                                               // 팝오버 다시 읽기(쓰기 전에 나감)
    const reads = W.pend('leaveGet');
    assert.strictEqual(reads.length, 2, '쓰기 전 읽기 둘이 나가지 않았다');
    W.el('lvTotal').value = '16.5'; await W.enter(W.el('lvTotal'));
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    assert.strictEqual(W.btn(), '13일 남음');
    for (const p of reads) { p.__done = true; W.w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(ST()) + ')'); }
    await settle();
    assert.strictEqual(W.btn(), '13일 남음', '쓰기 전에 보낸 읽기가 늦게 와 구획를 옛 수로 덮었다');
    assert.strictEqual(W.el('lvTotal').value, '16.5', '쓰기 전에 보낸 읽기가 늦게 와 팝오버를 옛 수로 덮었다');
    W.ev('lvLoad()'); await settle();
    await W.reply('leaveGet', ST({ total: 17 }));
    assert.strictEqual(W.btn(), '13.5일 남음', '쓰기 뒤에 보낸 읽기를 그리지 않았다');
  }
  test('(R) 쓰기 전에 보낸 읽기가 늦게 와도 쓰기 회신의 값을 덮지 않는다', () => run(stale));
  test('(M) 차례 번호 비교를 빼면 늦은 읽기 검사가 잡는다', async () => {
    await fails(stale, mutate(app, 'const lvOlder = (st, have) => !!have && have.year === st.year && (have.seq || 0) > st.seq;', 'const lvOlder = () => false;'), /옛 수로 덮었다/);
  });

  //  겹친 쓰기: Enter 뒤 change 가 또 와도 한 번만 보내고 값을 지킨다. 가는 중에 다른 값을 적으면 줄을 서서 간다
  async function overlap(W) {
    await bootCount(W); await openPop(W);
    const inp = W.el('lvTotal');
    inp.value = '16.5'; await W.enter(inp);
    inp.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    assert.strictEqual(W.count('leaveSetTotal'), 1, 'Enter 와 change 가 두 번 보냈다');
    assert.strictEqual(inp.value, '16.5', '가는 중인 쓰기가 있다고 칸을 되돌렸다');
    await W.change(inp, '18');
    assert.strictEqual(W.count('leaveSetTotal'), 1, '앞 쓰기가 끝나기 전에 다음 쓰기를 보냈다(줄을 서지 않았다)');
    assert.strictEqual(inp.value, '18', '줄에 선 값을 칸에서 지웠다');
    await W.reply('leaveSetTotal', ST({ total: 16.5 }));
    const p2 = W.pend('leaveSetTotal');
    assert.ok(p2.length === 1 && p2[0].total === 18, '줄에 선 두 번째 값(18)을 보내지 않았다');
    assert.strictEqual(inp.value, '18', '앞 쓰기 회신이 줄에 선 값을 칸에서 지웠다');
    await W.reply('leaveSetTotal', ST({ total: 18 }));
    assert.strictEqual(W.btn(), '14.5일 남음');
  }
  test('(R) 겹친 쓰기: Enter 와 change 는 한 번, 가는 중에 적은 값은 줄을 서서 간다', () => run(overlap));
  test('(M) 줄에 선 값 비교나 쓰기 줄을 빼면 겹친 쓰기 검사가 잡는다', async () => {
    await fails(overlap, mutate(app, "  const want = LV.want && LV.want.year === y ? LV.want : null, now = want ? want.v : LV.st.total;", "  const now = LV.st.total;"), /두 번 보냈다|되돌렸다/);
    await fails(overlap, mutate(app, '    try{ await prev; }catch(_){}\n', ''), /줄을 서지 않았다|끝나기 전에/);
  });

  //  해 바뀜: 켜 둔 채 1월 1일을 넘기면 창 복귀(또는 자정 타이머)에서 구획을 비우고 올해를 읽는다. 새로고침(주입)도 해가 바뀌었으면 다시 읽는다
  const shiftYear = '(function(){ const R = Date, off = ' + (new Date(Y + 1, 0, 2).getTime() - Date.now()) + '; window.Date = class extends R { constructor(...a){ if(a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } }; })()';
  async function rollover(W) {
    await bootCount(W);
    assert.strictEqual(W.btn(), '11.5일 남음');
    W.ev(shiftYear);
    W.w.dispatchEvent(new W.w.Event('focus')); await settle();
    const p = W.pend('leaveGet');
    assert.ok(p.length === 1 && p[0].year === Y + 1, '해가 바뀐 뒤 창으로 돌아와도 올해를 다시 읽지 않았다');
    assert.strictEqual(W.btn(), '-', '해가 바뀌었는데 구획이 지난해 수를 보인다');
    await W.reply('leaveGet', ST({ year: Y + 1, used: 0, total: 15, rows: [] }));
    assert.strictEqual(W.btn(), '15일 남음');
  }
  async function rolloverRefresh(W) {
    await bootCount(W);
    W.ev(shiftYear);
    W.ev('lvOnBootApplied()'); await settle();   // 새로고침(같은 계정의 다시 주입)
    const p = W.pend('leaveGet');
    assert.ok(p.length === 1 && p[0].year === Y + 1, '해가 바뀐 뒤 새로고침이 올해를 다시 읽지 않았다');
  }
  test('(R) 해 바뀜: 창 복귀에서 구획을 비우고 올해를 읽는다', () => run(rollover));
  test('(R) 해 바뀜: 새로고침(같은 계정)도 올해를 다시 읽는다', () => run(rolloverRefresh));
  test('(M) 창 복귀 배선이나 새로고침의 해 비교를 빼면 해 바뀜 검사가 잡는다', async () => {
    await fails(rollover, mutate(app, "dayRemCheck(); try{ lvDayCheck(); }catch(_){} } };", 'dayRemCheck(); } };'), /다시 읽지 않았다/);
    await fails(rolloverRefresh, mutate(app, '  if(me && (!LV.cur || LV.cur.year !== lvThisYear())) lvRefreshCount();', '  if(me && !LV.cur) lvRefreshCount();'), /새로고침/);
  });

  //  자리: [휴가 계산기] 아래(오른쪽 끝 맞춤). 아래가 모자라면 단추 위, 둘 다 모자라면 화면 안 아래쪽에 붙인다
  async function anchor(W) {
    await bootCount(W);
    Object.defineProperty(W.w, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(W.w, 'innerHeight', { value: 768, configurable: true });
    const box = (o) => () => Object.assign({ left: 0, x: 0, y: 0, toJSON() {} }, o);
    W.ev('openUserInfo()'); await settle(); await W.reply('leaveGet', ST());
    const place = async (r) => { W.el('usLeaveCalc').getBoundingClientRect = box(r); await W.click('#usLeaveCalc'); await W.reply('leaveGet', ST()); const p = W.el('leavePop').style; const out = [p.top, p.left]; await W.click('#usLeaveCalc'); return out; };
    assert.deepStrictEqual(await place({ top: 120, right: 600, bottom: 150, width: 80, height: 30 }), ['156px', '240px'], '넉넉할 때 단추 아래, 오른쪽 끝 맞춤이 아니다');
    assert.deepStrictEqual(await place({ top: 700, right: 600, bottom: 730, width: 80, height: 30 }), ['224px', '240px'], '아래가 모자라는데 단추 위에 서지 않았다');
    assert.deepStrictEqual(await place({ top: 300, right: 200, bottom: 330, width: 80, height: 30 }), ['290px', '8px'], '위아래 다 모자라거나 왼쪽이 모자라는데 화면 안에 붙지 않았다');
    assert.ok(!W.popOpen(), '[휴가 계산기] 를 다시 눌러도 닫히지 않는다');
  }
  test('(R) 팝오버는 [휴가 계산기] 아래, 모자라면 위, 그래도 모자라면 화면 안', () => run(anchor));
  test('(M) 위로 올리기나 화면 안 붙이기를 빼면 자리 검사가 잡는다', async () => {
    await fails(anchor, mutate(app, '    top = up >= 8 ? up : Math.max(8, vh - h - 8);', '    top = Math.max(8, vh - h - 8);'), /단추 위/);
    await fails(anchor, mutate(app, '    top = up >= 8 ? up : Math.max(8, vh - h - 8);', '    top = up;'), /화면 안/);
  });

  //  아주 작은 창: 폭과 높이를 화면 - 16 까지 줄여 넘치지 않는다(예전 하한 240x320 이 넘쳤다)
  async function tinyView(W) {
    await bootCount(W);
    Object.defineProperty(W.w, 'innerWidth', { value: 200, configurable: true });
    Object.defineProperty(W.w, 'innerHeight', { value: 300, configurable: true });
    W.el('usLeaveCalc').getBoundingClientRect = () => ({ top: 40, right: 190, bottom: 70, left: 110, width: 80, height: 30, x: 110, y: 40, toJSON() {} });
    await W.calc(); await W.reply('leaveGet', ST());
    const p = W.el('leavePop').style;
    assert.deepStrictEqual([p.width, p.height, p.left, p.top], ['184px', '284px', '8px', '8px'], '작은 창에서 팝오버가 화면 - 16 으로 줄지 않는다(넘친다)');
  }
  test('(R) 아주 작은 창에서 팝오버는 화면 폭 - 16, 높이 - 16 으로 줄어 넘치지 않는다', () => run(tinyView));
  test('(M) 폭이나 높이 하한(240, 320)을 되살리면 작은 창 검사가 잡는다', async () => {
    await fails(tinyView, mutate(app, 'Math.max(0, Math.min(LV_POP_W, vw - 16))', 'Math.min(LV_POP_W, Math.max(240, vw - 16))'), /넘친다/);
    await fails(tinyView, mutate(app, 'Math.max(0, Math.min(LV_POP_H, vh - 16))', 'Math.min(LV_POP_H, Math.max(320, vh - 16))'), /넘친다/);
  });

  //  초점: 열면 팝오버 틀(tabindex -1)에 두고 칸에는 두지 않는다. 첫 Tab 은 첫 칸, Tab 과 Shift+Tab 은 팝오버 안에서만 돈다. 위에 다른 창이 뜨면 Esc 는 그 창 몫이다
  async function focusTrap(W) {
    await bootCount(W);
    await W.calc(); await W.reply('leaveGet', ST());
    const pop = W.el('leavePop');
    assert.strictEqual(W.doc.activeElement, pop, '열었는데 초점이 팝오버 틀에 있지 않다');
    assert.notStrictEqual(W.doc.activeElement, W.el('lvTotal'), '열자마자 초점이 전체 칸에 갔다');
    assert.strictEqual(pop.getAttribute('tabindex'), '-1', '팝오버 틀이 tabindex -1 이 아니다');
    const f = W.ev('lvFocusables(document.getElementById("leavePop"))');
    assert.ok(f.length >= 4 && f.every((n) => pop.contains(n)), 'Tab 자리가 팝오버 안의 것이 아니다');
    assert.ok(!f.some((n) => n.closest('#lvSheet')), '숨은 시트의 칸이 Tab 자리에 들어 있다');
    const tab = (shift) => W.doc.activeElement.dispatchEvent(new W.w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
    tab(false); await settle();
    assert.strictEqual(W.doc.activeElement, f[0], '틀에 초점이 있을 때 첫 Tab 이 첫 칸으로 가지 않는다');
    f[f.length - 1].focus(); tab(false); await settle();
    assert.strictEqual(W.doc.activeElement, f[0], '마지막 칸에서 Tab 이 팝오버 첫 칸으로 돌지 않는다(팝오버 밖으로 나간다)');
    tab(true); await settle();
    assert.strictEqual(W.doc.activeElement, f[f.length - 1], '첫 칸에서 Shift+Tab 이 팝오버 마지막 칸으로 돌지 않는다');
    W.el('usLeaveCalc').focus(); tab(false); await settle();
    assert.ok(pop.contains(W.doc.activeElement), '팝오버 밖에 초점이 있을 때 Tab 이 팝오버로 돌아오지 않는다');
    //  사용자 정보 창 위에 다른 창(패치 노트)이 뜨면 Esc 는 팝오버를 닫지 않는다
    W.ev("openModal('#patchModal')"); await W.tick(50);
    W.doc.activeElement.dispatchEvent(new W.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle();
    assert.ok(W.popOpen(), '위에 다른 창이 떠 있는데 Esc 가 팝오버를 닫았다');
  }
  test('(R) 초점: 열면 팝오버 틀(전체 칸 아님), 첫 Tab 은 첫 칸, Tab 과 Shift+Tab 은 팝오버 안에서 돌고, 위에 다른 창이 있으면 Esc 는 팝오버 몫이 아니다', () => run(focusTrap));
  test('(M) 열 때 초점 옮기기, Tab 가두기, 맨 위 창 판정을 빼면 초점 검사가 잡는다', async () => {
    await fails(focusTrap, mutate(app, "Tab 은 닫을 때까지 팝오버 안에서 돈다\n  try{ pop.focus({ preventScroll: true }); }catch(_){}", "Tab 은 닫을 때까지 팝오버 안에서 돈다\n  try{ pop.querySelector('#lvTotal').focus({ preventScroll: true }); }catch(_){}"), /팝오버 틀/);
    await fails(focusTrap, mutate(app, "Tab 은 닫을 때까지 팝오버 안에서 돈다\n  try{ pop.focus({ preventScroll: true }); }catch(_){}", 'Tab 은 닫을 때까지 팝오버 안에서 돈다\n'), /팝오버 틀/);
    await fails(focusTrap, mutate(app, "  pop.tabIndex = -1;   // 열 때", '  // 열 때'), /팝오버 틀/);
    await fails(focusTrap, mutate(app, "    if(ev.key !== 'Tab' || !LV.open || !lvTopIsUser()) return;", "    if(true) return;"), /첫 칸으로/);
    await fails(focusTrap, mutate(app, "    if(ev.key !== 'Escape' || !LV.open || !lvTopIsUser()) return;", "    if(ev.key !== 'Escape' || !LV.open) return;"), /Esc 가 팝오버를 닫았다/);
  });

  //  사용자 정보 창 본문을 굴리면 팝오버가 단추를 따라가고, 단추가 본문 밖으로 다 나가면 닫힌다
  async function follow(W) {
    await bootCount(W);
    Object.defineProperty(W.w, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(W.w, 'innerHeight', { value: 768, configurable: true });
    const box = (o) => () => Object.assign({ left: 0, x: 0, y: 0, width: 80, height: 30, toJSON() {} }, o);
    const btn = W.el('usLeaveCalc'), body = btn.closest('.modal-body');
    assert.ok(body, '[휴가 계산기] 가 사용자 정보 창 본문 안에 없다');
    body.getBoundingClientRect = box({ top: 60, bottom: 700, right: 800, height: 640 });
    btn.getBoundingClientRect = box({ top: 120, right: 600, bottom: 150 });
    await W.calc(); await W.reply('leaveGet', ST());
    assert.strictEqual(W.el('leavePop').style.top, '156px');
    const scroll = async (el) => { el.dispatchEvent(new W.w.Event('scroll')); await settle(); };
    btn.getBoundingClientRect = box({ top: 80, right: 600, bottom: 110 });
    await scroll(body);
    assert.strictEqual(W.el('leavePop').style.top, '116px', '본문을 굴렸는데 팝오버가 단추를 따라가지 않는다');
    //  팝오버 안 목록을 굴리는 것은 본문 스크롤이 아니다
    btn.getBoundingClientRect = box({ top: 90, right: 600, bottom: 120 });
    await scroll(W.el('lvRecent'));
    assert.strictEqual(W.el('leavePop').style.top, '116px', '팝오버 안 목록 스크롤에도 자리를 다시 잡는다');
    //  단추가 본문 위로 다 나갔다
    btn.getBoundingClientRect = box({ top: 20, right: 600, bottom: 50 });
    await scroll(body);
    assert.ok(!W.popOpen(), '단추가 본문 밖으로 다 나갔는데 팝오버가 남았다');
  }
  test('(R) 본문을 굴리면 팝오버가 단추를 따라가고(팝오버 안 목록 스크롤은 빼고), 단추가 본문 밖으로 나가면 닫힌다', () => run(follow));
  test('(M) 본문 스크롤 연결, 팝오버 안 거르기, 닫기를 빼면 따라가기 검사가 잡는다', async () => {
    await fails(follow, mutate(app, "  if(um) um.addEventListener('scroll', ev => { if(LV.open && !pop.contains(ev.target)) lvFollow(); }, true);", ''), /따라가지 않는다/);
    await fails(follow, mutate(app, "if(LV.open && !pop.contains(ev.target)) lvFollow();", "if(LV.open) lvFollow();"), /목록 스크롤/);
    await fails(follow, mutate(app, "{ lvClose(false); return; }\n  }\n  lvPlace();", "{ return; }\n  }\n  lvPlace();"), /팝오버가 남았다/);
  });

  // ── 다른 창 ──
  //  관리 창은 관리 창이 실제로 여는 문서(web/admin.html, 단계 B)로 띄운다. 그 문서에는 이 기능 코드(메인 화면 몫)가 아예 없으므로
  //  "없거나 꺼져 있다"로 본다. 기능 코드를 바꾸는 변이는 나머지 창(열람, 근태, 브라우저)이 잡는다.
  async function otherWins(src = app, adminSrc = loadPageSource('admin')) {
    for (const u of ['?peer=1', '?peerwin=1', '?win=admin', '?win=attend']) {
      const admin = u === '?win=admin';
      const W = await boot({ url: admin ? PAGES.admin.url : 'https://tcapp.local/' + u, src: admin ? adminSrc : src, full: false });
      try {
        assert.ok(!W.el('usLeaveSec') && !W.el('usLeaveCalc'), `${u}: 휴가 구획이 있다(메인 창에만)`);
        assert.strictEqual(W.ev("typeof LV === 'undefined' ? false : LV.on"), false, `${u}: 휴가 계산기가 켜져 있다`);
        W.ev("if(typeof lvOnBootApplied === 'function'){ lvOnBootApplied(); lvRefreshCount(); }"); await settle();
        assert.strictEqual(W.count('leaveGet'), 0, `${u}: 휴가를 읽었다`);
      } finally { W.close(); }
    }
    const W = await boot({ src, full: false, host: false });
    try { assert.ok(!W.el('usLeaveSec') && !W.el('usLeaveCalc'), '브라우저 단독: 휴가 구획이 있다'); } finally { W.close(); }
  }
  test('(R) 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 휴가 구획이 없고 읽지 않는다', () => otherWins());
  test('(M) 창 판정을 늘 켜면 다른 창 검사가 잡는다', async () => {
    await assert.rejects(() => otherWins(mutate(app, 'LV.on = !!(HOST && !PEER && !SUBWIN);', 'LV.on = true;')), /휴가 구획이 있다|켜져 있다/);
  });
}
