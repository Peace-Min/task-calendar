// 공유 이동 줄과 과제 일정 검색(docs/TOPBAR-NAV-SEARCH.md, 2026-11-18 사용자 확정)
//
// 이 파일이 지키는 것:
//   (S) 정적
//     ① 상단바 이동 줄(.nav)은 하나이고 과제 탭에서도 보인다. 과제 탭 숨김 규칙에 .topbar .nav, #btnSearch, ⋯ 접기의 검색과 보고서 자리가 없다.
//        개인 보기 단추(#filterbar)는 자리를 남기고 감춘다(visibility). 다른 사람 일정(#btnPeerPick)은 탭과 무관한 기능이라 과제 탭에서도 보인다.
//        근태 탭(2026-11-26): 같은 이동 줄이 보이고 [월간 | 주간] 자리에 [일간 | 주간 | 월간](#atKindTop), 날짜 이동이 없는 화면은 이동 단추와 제목을 자리를 남기고 감춘다.
//        F13(2026-11-26): 그 숨은 자리 위에 그 화면의 단추(#navPer: 월간 실적 #asActBtn). 흐름 밖(absolute)이라 보기 단추 자리와 줄 높이가 그대로다.
//        F14(2026-11-26): 주간 목록은 그 자리에 개인 보기와 같은 ⚲ 보기 단추(#awFb, fbBtnEnsure)와 팝업(목록에 보일 것, fbPopAt). #asPop 의 awp 칸은 없다.
//        F15(2026-11-26): 근태 탭에서도 검색(#btnSearch, ⋯ 의 검색)이 보이고 검색 창은 근태 모드(atsOpen, 호스트 기존 읽기 둘을 나눠 읽기)다.
//     ② 과제 화면 안에는 이동 줄(.pc-bar2, data-act prev, next, today, view)이 없다. 머리 줄 하나에 메모 첫 줄, 확인 시각, 새로고침, 최근 변경, 일정 등록 순서.
//     ③ 디스패치는 한 곳이다: 단추와 단축키는 navPrev, navNext, navToday, navSetView, navKey 를 거치고, 그 함수들이 탭을 보고 가른다.
//     ④ 호스트 명령 projectCalendarSearch: 명령 목록(호스트, 웹, 메인 창 스위치)에 있고, 따로 뜬 창 허용 목록(열람, 관리, 근태)에는 없다.
//     ⑤ 찾기 SQL: SELECT 만, 지운 일정 제외, 과제 IN 은 매개변수(InList), LIKE 는 세 칸 모두 ESCAPE '!', 상한 매개변수, 반복 먼저 최신순.
//        읽기 스냅샷, 세션 신원, 읽기 판정(ReadableProjectsAsync)이 찾기 앞에 있고, 쓰기 문장이 없다.
//     ⑥ LikeContains 의 바꾸기 순서('!' 먼저)와 찾을 말 검사(제어 문자, 100 글자, 웹 상한과 같음).
//   (R) jsdom 위젯 모드
//     ① 과제 탭: 같은 상단바 DOM, 단추와 키가 과제 달력으로, 제목과 눌림은 지금 탭 상태, 탭을 오가도 섞이지 않는다, 연월 바로 이동.
//     ② 검색 과제 모드: 제목, 탭 줄 숨김, 고르기 칸(기본값과 목록), 요청(projectUids, q), 결과 그리기(묶음, 강조, 반복 회차, 상한),
//        옛 회신 버림, 실패 안내, 결과 누름 이동과 상세 창, 브라우저, 목록 못 읽음, 과제 0개 안내, 개인 모드로 되돌림.
//     ③ 주간 목록 보기(F14): 들어올 때마다 전체, 팝업 구성(F16: 처음대로 없음, 머리는 제목과 ×), 고르기와 직접 날짜로 거르고 단추 글자, 전체로 돌림, Esc, 바깥, 화면 바꾸면 닫힘.
//     ④ 근태 보고 검색(F15): 일간 메모, 줄, 옛 글과 주간 칸에서 찾기, 최근 것부터, 누르면 그 보고, 브라우저는 결과 없음.
//   (M) 변이: 위 검사가 실제로 무는지 원본을 고쳐 본다.
import { test, skip, assert, loadAppSource, extractFunction, readText, extractCsMember, stripCsComments, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const app = loadAppSource();
const R = (p) => new URL('../' + p, import.meta.url);
const pcdb = readText(R('widget/ProjectCalendarDb.cs'));
const mainCs = readText(R('widget/MainWindow.xaml.cs'));

function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 100));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 100));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
//  변이 앵커를 못 찾은 것은 검사가 문 것이 아니다. 그 오류는 그대로 올려 시험을 깨뜨린다.
const throwsBy = (fn, re) => assert.throws(fn, (e) => { if (/^변이 앵커/.test(e.message)) throw e; return re.test(e.message); });
const cssOf = (src) => src.slice(src.indexOf('<style>'), src.indexOf('</style>'));
const PUNCT = [[/—/, '엠 대시'], [/–/, 'en 대시'], [/「|」/, '낫표'], [/(^|\s)·|·(\s|$)/, '띄어 쓴 가운데 점']];
const punctBad = (t) => PUNCT.filter(([re]) => re.test(t)).map(([, n]) => n);

// ══════════════════════════════════════════════════════════════════════
// (S) 정적
// ══════════════════════════════════════════════════════════════════════
const S = {
  css(src = app) {
    const css = cssOf(src);
    for (const sel of ['body.pc-on .topbar .nav', 'body.pc-on #btnSearch', 'body.pc-on #btnSearchFold', 'body.pc-on .mm-fold-rp']) {
      assert.ok(!css.includes(sel), `과제 탭에서 ${sel} 를 숨긴다(공유 이동 줄과 과제 일정 검색, 좁은 폭 접기 규칙은 두 탭이 같아야 한다)`);
    }
    assert.ok(/body\.pc-on #filterbar\.fb-grp\{visibility:hidden\}/.test(css), '과제 탭에서 개인 보기 단추를 자리를 남기고 감추지 않는다');
    assert.ok(!/body\.pc-on (?:#btnPeerPick|\.mm-fold-pk)\b/.test(css), '과제 탭에서 다른 사람 일정(단추나 ⋯ 접기 항목)을 숨긴다(탭과 무관한 기능이라 두 탭 상단바가 같아야 한다)');
    assert.ok(!/body\.pc-on #(?:filterbar|btnPeerPick)[^{]*\{[^}]*display:none/.test(css), '과제 탭에서 #filterbar 나 #btnPeerPick 을 display:none 으로 뺀다(두 탭의 상단바 자리가 달라진다)');
    //  근태 탭(2026-11-26 사용자): 상단바 이동 줄을 같이 쓴다. 다른 사람 일정은 지금처럼 숨기고 검색은 보인다(F15, 근태 보고 검색)
    assert.ok(/body\.at-on #btnPeerPick,\nbody\.at-on \.mm-fold-rp,body\.at-on \.mm-fold-pk\{display:none !important\}/.test(css), '근태 탭 상단바 숨김 규칙(다른 사람 일정)이 바뀌었다');
    assert.ok(!/body\.at-on #btnSearch(?:Fold)?\b/.test(css), '근태 탭에서 검색(단추나 ⋯ 접기 항목)을 숨긴다(F15)');
    assert.ok(!/body\.at-on \.topbar \.nav\b/.test(css), '근태 탭에서 상단바 이동 줄(.topbar .nav)을 숨긴다');
    assert.ok(/body\.at-on #calViewSeg,body:not\(\.at-on\) #atKindTop,body:not\(\.at-on\) #atMonSum\{display:none !important\}/.test(css), '근태 탭에서 [월간 | 주간] 대신 [일간 | 주간 | 월간]을 보이는 규칙이 없다');
    assert.ok(/body\.at-on #filterbar\.fb-grp\{visibility:hidden\}/.test(css), '근태 탭에서 개인 보기 단추를 자리를 남기고 감추지 않는다');
    assert.ok(/body\.at-nodate #btnPrev,body\.at-nodate #btnToday,body\.at-nodate #btnNext,body\.at-nodate #btnTitle\{visibility:hidden\}/.test(css), '근태 주간, 월간에서 이동 단추와 제목을 자리를 남기고 감추지 않는다(보기 단추가 움직인다)');
  },
  perSlot(src = app) {
    const css = cssOf(src);
    assert.ok(/\n\.nav-per\{position:absolute;left:0;top:0;height:100%;/.test(css), '기간 단추 자리(.nav-per)가 흐름 밖(absolute, 이동 단추 자리 위)이 아니다(탭을 바꾸면 보기 단추가 움직인다)');
    assert.ok(/\nbody:not\(\.at-nodate\) \.nav-per\{display:none\}/.test(css), '근태 주간, 월간이 아닐 때 기간 단추 자리를 감추지 않는다');
    const nav = src.slice(src.indexOf('<div class="nav">'), src.indexOf('id="filterbar"'));
    const pos = ['id="btnTitle"', 'id="navPer"', 'id="atKindTop"'].map((k) => nav.indexOf(k));
    assert.ok(pos.every((x, i) => x > 0 && (!i || x > pos[i - 1])), '기간 단추 자리가 상단바 이동 줄의 제목 뒤, 보기 단추 앞에 없다');
    const per = nav.slice(nav.indexOf('id="navPer"'), nav.indexOf('id="atKindTop"'));
    assert.ok(/<button type="button" class="as-dt hidden" id="asActBtn" data-aspk="act" aria-expanded="false" aria-controls="asPop"><span class="k">실적<\/span>/.test(per), '#asActBtn 가 기간 자리의 공용 글자 단추(.as-dt, 띄움 칸 #asPop)가 아니다');
    //  F14: 주간 목록은 개인 보기와 같은 ⚲ 보기 단추(묶음 #awFb 안에 fbBtnEnsure 가 만든다)와 팝업(공용 머리, 자리, 바깥 닫기, 가장자리 키)
    assert.ok(per.includes('<span class="fb-grp hidden" id="awFb"></span>'), '주간 목록 보기 묶음(#awFb, .fb-grp)이 기간 자리에 없다');
    assert.ok(!/awPerBtn|awPerTxt|data-pk="awp"|data-awp=|awpFrom|awpTo|as-awp|awPerSync|awPerPick/.test(src), 'F13 의 주간 기간 글자 단추나 #asPop 의 awp 칸이 남았다');
    assert.ok(!/id="(awfKind|awfFrom|awfTo|awFilter)"|<select id="awfKind"/.test(src), '주간 목록의 선택 상자나 날짜 칸이 남았다');
    assert.ok(extractFunction(src, 'renderFilterbar').includes("fbBtnEnsure(bar, 'fbBtn')") && extractFunction(src, 'awFbSync').includes("fbBtnEnsure(g, 'awFbBtn')"), '개인 보기와 주간 목록 보기가 같은 단추 부품(fbBtnEnsure)을 쓰지 않는다');
    const op = extractFunction(src, 'awFbOpen');
    assert.ok(/pop\.className = 'fb-pop aw-fbpop'/.test(op) && op.includes("popHeadHtml('목록에 보일 것', '', 'vp-head')") && op.includes('fbPopAt(pop, btn, null)'), '주간 목록 보기 팝업이 개인 보기 팝업 부품(.fb-pop, 머리, fbPopAt)이 아니다');
    //  F16: 주간 목록 보기 창에는 처음대로가 없다([전체]가 같은 일), 개인, 과제 탭 보기 창에는 그대로
    assert.ok(!/처음대로|data-act="reset"/.test(op) && !/data-act="reset"|\.fb-lk/.test(extractFunction(src, 'awFbSync') + extractFunction(src, 'awFbBind')), '주간 목록 보기 창(#awFbPop)에 처음대로나 그 처리가 남았다(F16)');
    assert.ok(extractFunction(src, 'filterPopOpen').includes('data-act="reset">처음대로</button>'), '개인, 과제 탭 보기 창(#fbPop)의 처음대로가 사라졌다(F16 은 주간 목록에서만 뺀다)');
    assert.ok(extractFunction(src, 'filterPopPlace').includes('fbPopAt(pop, btn, g)'), '개인 보기 팝업이 공용 자리 함수(fbPopAt)를 쓰지 않는다');
    const fbb = extractFunction(src, 'awFbBind');
    assert.ok(fbb.includes('fbPopOutsideBind(AWFB, awFbBtn, awFbClose)') && fbb.includes('fbPopEdgeKey(AWFB, ev, awFbClose)') && extractFunction(src, 'bindFilterbar').includes('fbPopOutsideBind(FB,'), '주간 목록 보기가 개인 보기와 같은 바깥 닫기와 가장자리 키를 쓰지 않는다');
    assert.ok(/const AWF = \{ kind: 'all',/.test(src) && /function awfReset\(\)\{ AWF\.kind = 'all';/.test(src), '주간 목록 보기의 처음이 전체가 아니다');
    assert.ok(!/localStorage[^\n]*AWF|AWF[^\n]*localStorage/.test(src), '주간 목록 보기를 기억한다');
    assert.ok(/document\.body\.classList\.toggle\('at-nodate', at && !atNavDate\(\)\);\n  navPerSync\(\);/.test(extractFunction(src, 'navSync')), 'navSync 가 기간 단추 자리를 맞추지 않는다');
    const nps = extractFunction(src, 'navPerSync');
    assert.ok(/ATT\.screen === 'month'/.test(nps) && /ATT\.kind === 'sum'/.test(nps) && /ATT\.kind === 'week'/.test(nps) && /asPopSync\(\)/.test(nps) && /awFbClose\(false\)/.test(nps), '기간 단추가 지금 화면(월간, 주간 목록, 보고 화면에서는 숨김)을 따르지 않거나 숨은 단추의 칸을 닫지 않는다');
  },
  oneNav(src = app) {
    const head = src.slice(src.indexOf('<header class="topbar">'), src.indexOf('</header>'));
    assert.strictEqual((head.match(/<div class="nav">/g) || []).length, 1, '상단바 이동 줄이 하나가 아니다');
    for (const id of ['btnPrev', 'btnToday', 'btnNext', 'btnTitle', 'jumpMonth', 'calViewSeg', 'filterbar', 'atKindTop']) {
      assert.strictEqual(src.split(`id="${id}"`).length - 1, 1, `#${id} 가 하나가 아니다(복제하거나 옮기지 않는다)`);
    }
    const bar = extractFunction(src, 'pcBarHtml');
    assert.ok(!/pc-bar2|data-act="(?:prev|next|today|view)"|pc-range/.test(bar), '과제 화면 안에 이동 줄(.pc-bar2, 이동 단추, 제목)이 남았다');
    assert.ok(!/pc-bar2|\.pc-range/.test(src), '옛 .pc-bar2 나 .pc-range 흔적이 남았다');
    const order = ['data-act="memoLine"', 'id="pcChecked"', 'id="pcRefresh"', 'id="pcChanges"', 'id="pcNew"'].map((k) => bar.indexOf(k));
    assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), '머리 줄 순서가 메모 첫 줄, 확인 시각, 새로고침, 최근 변경, 일정 등록이 아니다');
    assert.strictEqual((bar.match(/<div class="scr-head pc-bar1">/g) || []).length, 1, '과제 화면 머리 줄이 하나가 아니다');
  },
  dispatch(src = app) {
    const f = (n) => extractFunction(src, n);
    assert.ok(/if\(navPcOn\(\)\) pcMove\(-1\); else stepCal\(-1\);/.test(f('navPrev')), 'navPrev 가 탭을 보고 가르지 않는다');
    assert.ok(/if\(navPcOn\(\)\) pcMove\(1\); else stepCal\(1\);/.test(f('navNext')), 'navNext 가 탭을 보고 가르지 않는다');
    assert.ok(/if\(navPcOn\(\)\) pcToday\(\); else goToday\(\);/.test(f('navToday')), 'navToday 가 탭을 보고 가르지 않는다');
    assert.ok(/if\(navPcOn\(\)\)\{ pcSetView\(v\); return; \}/.test(f('navSetView')), 'navSetView 가 과제 탭을 과제 달력으로 보내지 않는다');
    assert.ok(/navPrev\(\)/.test(f('navKey')) && /navNext\(\)/.test(f('navKey')) && /navToday\(\)/.test(f('navKey')), 'navKey 가 단추와 같은 디스패치를 쓰지 않는다');
    assert.ok(/^function pcKeyNav\(key\)\{ navKey\(key\); \}$/m.test(src), '과제 탭 단축키가 공유 디스패치(navKey)를 거치지 않는다');
    for (const [id, fn] of [['btnPrev', 'navPrev'], ['btnNext', 'navNext'], ['btnToday', 'navToday']]) {
      assert.ok(src.includes(`$('#${id}').addEventListener('click', ${fn});`), `#${id} 가 ${fn} 에 걸려 있지 않다`);
    }
    assert.ok(/if\(b\) navSetView\(b\.dataset\.calview\);/.test(src), '[월간 | 주간] 이 navSetView 에 걸려 있지 않다');
    assert.ok(/navKey\(ev\.key\);   \/\/ 개인 탭/.test(src), '개인 탭 단축키가 공유 디스패치를 거치지 않는다');
    assert.ok(/jump\.value = navJumpValue\(\);/.test(src) && /if\(m\) navJumpTo\(\+m\[1\], \+m\[2\]-1\);/.test(src), '연월 바로 이동이 지금 탭으로 가지 않는다');
    assert.ok(!/case 'prev'|case 'next'|case 'today'|case 'view'/.test(f('pcOnViewClick')), '과제 화면 처리기에 옛 이동 갈래가 남았다');
    const ns = f('navSync');
    assert.ok(/pc \? pcRangeLabel\(\) : calTitleLabel\(\)/.test(ns), '제목이 지금 탭의 상태를 보이지 않는다');
    assert.ok(/aria-pressed/.test(ns), '[월간 | 주간] 눌림을 지금 탭으로 맞추지 않는다');
    //  근태 탭(2026-11-26): 같은 디스패치가 근태 일간 달력으로 보낸다. 근태 화면 안의 둘째 이동 줄은 없다
    for (const n of ['navPrev', 'navNext', 'navToday']) assert.ok(/if\(navAtOn\(\)\) atNavMove\(-?[01]\);/.test(f(n)), `${n} 가 근태 탭을 근태 달력으로 보내지 않는다`);
    assert.ok(/at \? atRangeLabel\(\) : pc \? pcRangeLabel\(\) : calTitleLabel\(\)/.test(ns) && /atKindSync\(\)/.test(ns), '제목과 [일간 | 주간 | 월간] 눌림이 근태 탭 상태를 따르지 않는다');
    assert.ok(/atNavMove\(-1\)/.test(f('atKeyNav')) && /atNavMove\(0\)/.test(f('atKeyNav')), '근태 단축키가 이동 단추와 같은 길(atNavMove)을 거치지 않는다');
    assert.ok(!/data-atact|at-range|<div class="nav">/.test(f('atRenderMonth')), '근태 달력 안에 옛 이동 줄(이전, 오늘, 다음, 제목)이 남았다');
    assert.ok(!/atKindSeg|id="asBar"/.test(src), '근태 화면 안의 [일간 | 주간 | 월간] 줄(atKindSeg, #asBar)이 남았다');
  },
  attSearch(src = app, mw = mainCs) {
    assert.ok(/^  if\(atOn\(\)\)\{ atsOpen\(\); return; \}/m.test(extractFunction(src, 'openSearch')), '근태 탭의 검색이 근태 모드(atsOpen)로 열리지 않는다');
    const ld = extractFunction(src, 'atsLoad');
    assert.ok(ld.includes("rptChunkRead('reportDailyList', { detail: true }, atRowNorm, ''") && ld.includes("rptChunkRead('reportWeeklyList', null, awRowNorm, ''"), '근태 보고 검색이 기존 읽기 둘(일간 detail, 주간)을 전체 기간으로 나눠 읽지 않는다');
    assert.ok(extractFunction(src, 'awRowsFetch').includes("rptChunkRead('reportWeeklyList'"), '주간 목록과 검색이 같은 나눠 읽기(rptChunkRead)를 쓰지 않는다');
    assert.ok(!/reportSearch|attendSearch/.test(src + mw), '근태 보고 검색에 새 호스트 명령이 생겼다(기존 읽기만 쓴다)');
    assert.ok(/at \? '보고 검색 \(일간 보고, 주간 보고\)'/.test(extractFunction(src, 'navSync')), '근태 탭 검색 단추 title 이 근태 보고 검색이 아니다');
  },
  hostCommand(cs = pcdb, mw = mainCs, src = app) {
    const code = stripCsComments(cs), mcode = stripCsComments(mw);
    const cmds = /internal static readonly string\[\] Commands =\s*\{([\s\S]*?)\};/.exec(code);
    assert.ok(cmds && cmds[1].includes('"projectCalendarSearch"'), '호스트 Commands 에 projectCalendarSearch 가 없다');
    assert.ok(/case "projectCalendarSearch":\s+return ProjectCalendarReply\.Success\(await SearchAsync\(q, ct\)\);/.test(code), 'HandleAsync 가 projectCalendarSearch 를 SearchAsync 로 보내지 않는다');
    //  검색 뒤에 칸 하나 바로 고치기(projectCalendarPatch, 2026-11-19, docs/PC-EVENT-INLINE.md)가 들어왔다
    assert.ok(/case "projectCalendarMembers":\s*case "projectCalendarSearch":\s*(?:case "projectCalendarPatch":\s*)?case "pcWatchList":/.test(mcode), '메인 창 스위치의 과제 캘린더 묶음에 projectCalendarSearch 가 없다');
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      const m = new RegExp(`internal static readonly HashSet<string> ${set} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([\\s\\S]*?)\\};`).exec(mcode);
      assert.ok(m, `${set} 를 찾지 못했다`);
      assert.ok(!m[1].includes('"projectCalendarSearch"'), `projectCalendarSearch 가 ${set} 에 있다`);
    }
    const web = /const PCAL_CMDS = Object\.freeze\(\[([\s\S]*?)\]\);/.exec(src);
    assert.ok(web && web[1].includes("'projectCalendarSearch'"), '웹 PCAL_CMDS 에 projectCalendarSearch 가 없다');
    for (const set of ['PEERWIN_CMD', 'ADMINWIN_CMD', 'ATTENDWIN_CMD', 'PEER_SILENT_CMD']) {
      const m = new RegExp(`const ${set} = new Set\\(\\[([\\s\\S]*?)\\]\\)`).exec(src);
      assert.ok(m && !m[1].includes("'projectCalendarSearch'"), `웹 ${set} 에 projectCalendarSearch 가 있다`);
    }
    assert.ok(/pcReq\('projectCalendarSearch', \{ projectUids: targets\.map\(p => p\.projectUid\), q \}\)/.test(extractFunction(src, 'pcsRun')), '웹이 projectUids 와 q 로 묻지 않는다');
  },
  hostSql(cs = pcdb) {
    const code = stripCsComments(cs);
    const head = /internal const string SearchSqlHead =\s*([\s\S]*?);\n/.exec(code), like = /internal const string SearchSqlLike =\s*([\s\S]*?);\n/.exec(code), tail = /internal const string SearchSqlTail =\s*([\s\S]*?);\n/.exec(code);
    assert.ok(head && like && tail, '찾기 SQL 상수 셋(SearchSqlHead, SearchSqlLike, SearchSqlTail)을 찾지 못했다');
    const h = head[1], l = like[1], t = tail[1];
    assert.ok(/^"SELECT " \+ EventCols \+ " FROM cal_project_event e JOIN project p ON p\.id = e\.project_id " \+\s*"WHERE e\.project_id IN \(\{0\}\) AND e\.is_deleted = 0"$/.test(h.trim()), '찾기 SQL 머리가 SELECT, 과제 IN 자리, 지운 일정 제외가 아니다');
    //  결과(e.result)는 구조 23(docs/PC-EVENT-INLINE.md D10)에서 더했다
    assert.strictEqual((l.match(/LIKE @q ESCAPE '!'/g) || []).length, 4, "제목, 장소, 메모, 결과 네 칸이 모두 LIKE @q ESCAPE '!' 가 아니다");
    for (const col of ['e.title', 'e.location', 'e.memo', 'e.result']) assert.ok(l.includes(col + " LIKE @q ESCAPE '!'"), `${col} 을 찾지 않는다`);
    assert.ok(/ORDER BY \(e\.recur_freq IS NULL\), e\.start_date DESC, e\.uid LIMIT @lim"/.test(t), '정렬(반복 먼저, 최신순)과 상한 매개변수가 아니다');
    const sql = [h, l, t].join(' ');
    assert.ok(!/\b(?:INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE|GRANT)\b/.test(sql), '찾기 SQL 에 SELECT 말고 다른 문장이 있다');
    const b = stripCsComments(extractCsMember(cs, 'private async Task<object> SearchAsync('));
    const iSnap = b.indexOf('OpenReadSnapshotAsync(ct)'), iId = b.indexOf('IdentityAsync(conn, null, login, ct)'), iRead = b.indexOf('ReadableProjectsAsync(conn, null, me.UserId, uids, ct)'), iCmd = b.indexOf('new MySqlCommand(sql, conn)');
    assert.ok(/SessionLoginId\(\)/.test(b) && iSnap > 0 && iId > iSnap && iRead > iId && iCmd > iRead, '찾기 앞에 읽기 스냅샷, 세션 신원, 읽기 판정이 차례로 오지 않는다');
    assert.ok(/InList\("@p", take\.ConvertAll\(p => \(object\)p\.Id\)\)/.test(b), '과제 IN 목록을 매개변수(InList)로 만들지 않는다');
    assert.ok(/AddWithValue\("@q", LikeContains\(text\)\)/.test(b) && /AddWithValue\("@lim", limit \+ 1\)/.test(b), '찾을 말이나 상한이 매개변수가 아니다');
    assert.ok(/string sql = string\.Format\(CultureInfo\.InvariantCulture, SearchSqlHead, inSql\) \+ \(text\.Length > 0 \? SearchSqlLike : ""\) \+ SearchSqlTail;/.test(b), 'SQL 에 상수와 매개변수 이름 말고 다른 글자를 붙인다');
    assert.ok(!/BeginTransactionAsync|Exec\(|ExecuteNonQueryAsync|CommitWithGateAsync|FOR UPDATE|FOR SHARE/.test(b), '검색이 쓰거나 잠근다');
    assert.ok(/if \(evs\.Count > limit\) \{ truncated = true; evs\.RemoveRange\(limit, evs\.Count - limit\); \}/.test(b), '상한 + 1 행으로 넘침을 알리지 않는다');
    assert.ok(/if \(text\.Length == 0 && uids\.Count != 1\) throw new PcFail\(Kind\.Invalid/.test(b), '빈 찾을 말을 과제 여럿에 받는다(과제 하나일 때만 그 과제 전부)');
    assert.ok(/FillExceptAsync\(conn, null, evs, ct\)/.test(b), '반복 일정의 예외일을 싣지 않는다');
  },
  likeAndText(cs = pcdb, src = app) {
    const code = stripCsComments(cs);
    const m = /internal static string LikeContains\(string s\) =>\s*"%" \+ \(s \?\? ""\)((?:\.Replace\("[^"]*", "[^"]*"\))+) \+ "%";/.exec(code);
    assert.ok(m, 'LikeContains 를 찾지 못했다');
    const steps = [...m[1].matchAll(/\.Replace\("([^"]*)", "([^"]*)"\)/g)].map((x) => [x[1], x[2]]);
    const like = (s) => '%' + steps.reduce((acc, [a, b]) => acc.split(a).join(b), s) + '%';   // C# Replace 차례 그대로
    assert.strictEqual(like('a%b_c!d'), '%a!%b!_c!!d%', "LikeContains('a%b_c!d') 가 '%a!%b!_c!!d%' 가 아니다(이스케이프 문자를 먼저 겹쳐야 한다)");
    assert.strictEqual(like('100%'), '%100!%%');
    assert.strictEqual(like('회의'), '%회의%');
    assert.ok(!steps.some(([a]) => a.includes('\\')), '역슬래시 이스케이프를 쓴다(NO_BACKSLASH_ESCAPES 에 따라 뜻이 바뀐다)');
    const ct = stripCsComments(extractCsMember(cs, 'internal static string CheckSearchText('));
    assert.ok(/\.Trim\(\)/.test(ct) && /char\.IsControl\(c\)\) throw new PcFail\(Kind\.Invalid/.test(ct) && /CountChars\(t\) > SearchMaxQ/.test(ct), '찾을 말 검사(앞뒤 공백, 제어 문자 거절, 글자 상한)가 아니다');
    const hq = /internal const int SearchMaxQ = (\d+);/.exec(code), wq = /const PCS_QMAX = (\d+);/.exec(src);
    assert.ok(hq && wq && hq[1] === '100' && wq[1] === hq[1], '찾을 말 상한이 호스트와 웹에서 100 으로 같지 않다');
    assert.ok(/internal const int SearchLimit = 200;/.test(code), '결과 상한이 200 이 아니다');
    assert.ok(/char\.IsControl/.test(ct) && /"검색어 형식이 잘못되었습니다\."/.test(ct), '제어 문자 거절 문구가 다르다');
  },
  //  F22(2026-11-27): 과제 탭 머리 줄, 근태 주간 목록 머리 줄, 근태 월간 첫 줄이 화면 머리 줄(.scr-head) 하나를 같이 쓴다.
  //  줄마다 높이나 단추 크기를 다시 정하지 않는다. CSS 는 줄 단위로 본다(앱 전체에 긴 정규식을 돌리지 않는다).
  scrHead(src = app) {
    assert.ok(extractFunction(src, 'pcBarHtml').includes('\'<div class="scr-head pc-bar1">\''), '과제 탭 머리 줄이 .scr-head 가 아니다');
    assert.ok(extractFunction(src, 'pcBarHtml').includes('<div class="scr-titlebox"><h2 class="scr-title">전체 과제</h2><span class="scr-sub">'), '과제 탭 제목과 건수가 공용 제목(.scr-title, .scr-sub)이 아니다');
    const aw = extractFunction(src, 'awListRender');
    assert.ok(aw.includes('\'<div class="scr-head">\''), '주간 목록 머리 줄이 .scr-head 가 아니다');
    assert.ok(aw.includes('<div class="scr-titlebox"><h2 class="scr-title">주간보고</h2><span class="scr-sub" id="awCnt"></span></div>'), '주간 목록 제목과 건수가 공용 제목(.scr-title, .scr-sub)이 아니다');
    assert.ok(aw.includes('<button type="button" class="btn primary" data-awact="new"') && !/class="btn sm[^"]*" data-awact="new"/.test(aw), '주간 목록 작성이 기본 크기 주요 단추(.btn.primary)가 아니다');
    assert.strictEqual(src.split('<div class="scr-head as-top" id="asTop">').length - 1, 1, '월간 첫 줄(#asTop)이 .scr-head 가 아니다');
    const lines = cssOf(src).split('\n').filter((l) => l.length < 4000);
    const rules = [];
    for (const l of lines) for (const m of l.matchAll(/([^{}]+)\{([^{}]*)\}/g)) rules.push([m[1].trim(), m[2]]);
    const decl = (sel) => { const r = rules.find(([s]) => s === sel); assert.ok(r, `${sel} 규칙이 없다`); return r[1]; };
    assert.ok(/(^|;)min-height:37px(;|$)/.test(decl('.scr-head')) && /(^|;)margin-bottom:8px(;|$)/.test(decl('.scr-head')) && /align-items:center/.test(decl('.scr-head')), '.scr-head 가 37px 줄, 가운데 맞춤, 아래 8px 가 아니다');
    assert.ok(/font-size:var\(--fs-head\)/.test(decl('.scr-title')) && /font-weight:700/.test(decl('.scr-title')), '.scr-title 이 18px 굵게가 아니다');
    assert.ok(/(^|;)height:37px(;|$)/.test(decl('.scr-head > input[type=search]')), '머리 줄 찾기 칸이 37px 가 아니다');
    //  줄과 그 항목에 높이, 여백, 글자 크기를 다시 정하는 규칙이 없다(아이콘 .ic 크기는 예외)
    const ROW = /\.pc-bar1|#asTop|\.as-top|#awfQ|\.at-bar|#awCnt|#asLoad|#rptSrcSeg|#pcNew|#pcRefresh|#pcChanges|#awList\s+(?:\.scr-head|\.btn|\[data-awact)|\.scr-head\s*>?\s*\.btn/;
    const SIZE = /(?:^|;)\s*(?:height|min-height|padding(?:-top|-bottom)?|font-size|line-height)\s*:/;
    const bad = rules.filter(([s, d]) => s.split(',').some((p) => ROW.test(p) && !/\.ic\s*$/.test(p.trim())) && SIZE.test(d)).map(([s]) => s);
    assert.deepStrictEqual(bad, [], '머리 줄 하나가 높이나 단추 크기를 따로 정한다: ' + bad.join(' | '));
    //  담는 그릇의 위 여백이 셋 다 같다(탭 줄 아래 같은 y)
    for (const sel of ['.pc-area', '.aw-listv', '.as-view']) assert.ok(/padding:10px 12px 8px/.test(decl(sel)), `${sel} 의 여백이 10px 12px 8px 가 아니다`);
    assert.ok(lines.some((l) => l.includes('@media (max-width:760px){ .aw-listv,.as-view{padding:8px 10px} }')) && lines.some((l) => l.trim() === '.pc-area{padding:8px 10px}'), '좁은 폭(760 이하)에서 세 그릇의 여백이 같지 않다');
    assert.ok(!/padding-top/.test(decl('.as-main')), '월간 첫 줄 아래 간격이 머리 줄(8px)과 다르다(.as-main padding-top)');
  },
  punct(src = app) {
    const fns = ['navSync', 'navPrev', 'navNext', 'navToday', 'navSetView', 'navKey', 'navJumpValue', 'navJumpTo', 'srchShape', 'openSearch',
      'pcsGoDate', 'pcsFillSelect', 'pcsOpen', 'pcsRowHtml', 'pcsResultsHtml', 'pcsRun', 'pcsGo', 'pcBarHtml', 'pcSetView'].map((n) => extractFunction(src, n)).join('\n');
    assert.deepStrictEqual(punctBad(fns), [], '새 함수의 문구와 주석에 금지 기호가 있다');
    assert.ok(!/과제 관리/.test(fns), '"과제 관리" 라는 말을 쓴다');
  },
};
test('이동S①: 과제 탭에서 이동 줄과 검색을 숨기지 않고, 개인 보기 단추와 다른 사람 일정은 자리를 남기고 감춘다, 근태 탭 규칙은 그대로', () => S.css());
test('이동S②: 상단바 이동 줄은 하나(복제 없음), 과제 화면 안 이동 줄 없음, 머리 줄 하나에 메모 첫 줄부터 일정 등록까지', () => S.oneNav());
test('이동S④(F13): 근태 주간, 월간의 기간 단추는 숨은 이동 단추 자리 위(흐름 밖)에 겹쳐 서고, 주간 목록에는 선택 상자와 날짜 칸이 없다', () => S.perSlot());
test('머리S(F22): 과제 탭, 근태 주간 목록, 근태 월간 첫 줄이 화면 머리 줄(.scr-head) 하나를 같이 쓰고, 줄마다 높이와 단추 크기를 다시 정하지 않는다', () => S.scrHead());
test('변이S(F22): 찾기 칸 높이를 따로 정하거나 작성을 작은 단추로 되돌리거나 월간 첫 줄을 옛 줄로 되돌리면 머리 줄 검사가 잡는다', () => {
  throwsBy(() => S.scrHead(mutate(app, '#awfQ{flex:1 1 180px;min-width:120px;max-width:320px}', '#awfQ{flex:1 1 180px;min-width:120px;max-width:320px;height:32px}')), /따로 정한다/);
  throwsBy(() => S.scrHead(mutate(app, `'<button type="button" class="btn primary" data-awact="new"`, `'<button type="button" class="btn sm primary" data-awact="new"`)), /기본 크기 주요 단추/);
  throwsBy(() => S.scrHead(mutate(app, '<div class="scr-head as-top" id="asTop">', '<div class="as-top" id="asTop">')), /#asTop/);
});
test('이동S③: 단추, 단축키, 연월 바로 이동, 제목과 눌림이 공통 함수 한 곳에서 탭을 보고 가른다', () => S.dispatch());
test('검색S⑨(F15): 근태 탭 검색은 근태 모드로 열고 호스트 기존 읽기 둘을 나눠 읽는다(새 명령 없음)', () => S.attSearch());
test('검색S④: projectCalendarSearch 는 호스트, 웹, 메인 창 스위치에 있고 따로 뜬 창 허용 목록에는 없다', () => S.hostCommand());
test('검색S⑤: 찾기 SQL 은 SELECT 만, 지운 일정 제외, IN 과 말과 상한은 매개변수, 세 칸 ESCAPE, 판정 뒤에 오고 쓰지 않는다', () => S.hostSql());
test('검색S⑥: LIKE 이스케이프 순서와 찾을 말 검사(제어 문자, 100 글자, 웹과 같은 상한)', () => S.likeAndText());
test('검색S⑦: 새 함수의 문구와 주석 기호 규칙', () => S.punct());
test('변이S: 숨김 규칙을 되살리거나 이동 단추를 화면 안에 다시 그리거나 디스패치를 우회하면 정적 검사가 잡는다', () => {
  throwsBy(() => S.css(mutate(app, 'body.pc-on #filterbar.fb-grp{visibility:hidden}', 'body.pc-on .topbar .nav{display:none !important}\nbody.pc-on #filterbar.fb-grp{visibility:hidden}')), /\.topbar \.nav 를 숨긴다/);
  throwsBy(() => S.css(mutate(app, 'body.pc-on #filterbar.fb-grp{visibility:hidden}', 'body.pc-on #filterbar.fb-grp{display:none}')), /자리를 남기고|display:none/);
  throwsBy(() => S.oneNav(mutate(app, "    + '<label class=\"check\"><input type=\"checkbox\" data-act=\"memoLine\"", "    + '<button type=\"button\" class=\"btn\" data-act=\"prev\">이전</button>' + '<label class=\"check\"><input type=\"checkbox\" data-act=\"memoLine\"")), /이동 줄/);
  throwsBy(() => S.perSlot(mutate(app, '.nav-per{position:absolute;left:0;top:0;height:100%;', '.nav-per{position:static;left:0;top:0;height:100%;')), /흐름 밖/);
  throwsBy(() => S.perSlot(mutate(app, "const AWF = { kind: 'all',", "const AWF = { kind: 'm3',")), /처음이 전체/);
  throwsBy(() => S.attSearch(mutate(app, "  if(atOn()){ atsOpen(); return; }   // 근태 탭: 일간, 주간 보고 검색(F15)\n", '')), /근태 모드/);
  throwsBy(() => S.css(mutate(app, 'body.at-on #btnPeerPick,\nbody.at-on .mm-fold-rp', 'body.at-on #btnSearch,body.at-on #btnPeerPick,\nbody.at-on .mm-fold-rp')), /근태 탭/);
  throwsBy(() => S.perSlot(mutate(app, '  navPerSync();   // 그 자리 위의 기간 단추', '  //')), /navSync/);
  throwsBy(() => S.perSlot(mutate(app, "  if(act) act.classList.toggle('hidden', !(at && ATT.kind === 'sum'));", "  if(act) act.classList.toggle('hidden', !navAtOn());")), /지금 화면/);
  throwsBy(() => S.dispatch(mutate(app, "$('#btnNext').addEventListener('click', navNext);", "$('#btnNext').addEventListener('click', () => stepCal(1));")), /btnNext/);
  throwsBy(() => S.dispatch(mutate(app, 'function pcKeyNav(key){ navKey(key); }', 'function pcKeyNav(key){ if(key === "Home") pcToday(); }')), /공유 디스패치/);
});
test('변이H: 바꾸기 순서를 뒤집거나 ESCAPE 를 빼거나 말을 SQL 에 붙이거나 쓰기 문장을 넣으면 호스트 검사가 잡는다', () => {
  throwsBy(() => S.likeAndText(mutate(pcdb, '.Replace("!", "!!").Replace("%", "!%").Replace("_", "!_")', '.Replace("%", "!%").Replace("_", "!_").Replace("!", "!!")')), /이스케이프 문자를 먼저/);
  throwsBy(() => S.hostSql(mutate(pcdb, `" AND (e.title LIKE @q ESCAPE '!' OR`, `" AND (e.title LIKE @q OR`)), /ESCAPE/);
  throwsBy(() => S.hostSql(mutate(pcdb, 'if (text.Length > 0) cmd.Parameters.AddWithValue("@q", LikeContains(text));', 'sql += " AND e.title LIKE \'%" + text + "%\'";')), /매개변수/);
  throwsBy(() => S.hostSql(mutate(pcdb, 'await FillMembersAsync(conn, null, evs, ct);\n                foreach (var e in evs) events.Add(EventDto(e));\n            }\n            var projects = new List<object>();\n            foreach (var p in take)\n                projects.Add(new Dictionary<string, object?> { ["projectUid"] = p.Uid, ["writable"] = p.Mine && p.Active, ["mine"] = p.Mine });\n            return new Dictionary<string, object?>\n            {\n                ["projects"] = projects, ["events"] = events, ["excluded"] = excluded, ["truncated"]',
    'await FillMembersAsync(conn, null, evs, ct);\n                await Exec(conn, null, "UPDATE cal_project_event SET title = title WHERE event_id = 0", ct);\n                foreach (var e in evs) events.Add(EventDto(e));\n            }\n            var projects = new List<object>();\n            foreach (var p in take)\n                projects.Add(new Dictionary<string, object?> { ["projectUid"] = p.Uid, ["writable"] = p.Mine && p.Active, ["mine"] = p.Mine });\n            return new Dictionary<string, object?>\n            {\n                ["projects"] = projects, ["events"] = events, ["excluded"] = excluded, ["truncated"]')), /쓰거나 잠근다/);
  throwsBy(() => S.hostCommand(pcdb, mutate(mainCs, 'internal static readonly HashSet<string> AdminWinCommands = new(StringComparer.Ordinal)', 'internal static readonly HashSet<string> AdminWinCommands = new(StringComparer.Ordinal) { "projectCalendarSearch" };\n        internal static readonly HashSet<string> AdminWinCommandsX = new(StringComparer.Ordinal)')), /projectCalendarSearch 가 AdminWinCommands 에 있다/);
});

// ══════════════════════════════════════════════════════════════════════
// (R) jsdom 위젯 모드
// ══════════════════════════════════════════════════════════════════════
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('topbar-nav-search: jsdom 미설치, 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const quietConsole = () => (jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined);
  function fakeClock() {
    let seq = 0, now = 0;
    const timers = new Map();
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
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  //  지어낸 과제 이름(실제 과제명 금지)
  const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222', P3 = '33333333-3333-4333-8333-333333333333', W1 = '44444444-4444-4444-8444-444444444444', W2 = '55555555-5555-4555-8555-555555555555';
  const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const PROJECTS = [
    { projectUid: P1, name: '(예시) 장비 개발', color: '#3e5be0', active: true, writable: true, members: 6 },
    { projectUid: P2, name: '(예시) 플랫폼 개선', color: '#1f9d6b', active: true, writable: true, members: 4 },
    { projectUid: P3, name: '(예시) 구형 유지', color: '#8a5cc8', active: false, writable: false, members: 2 },
  ];
  const WATCH = [{ projectUid: W1, name: '(예시) 관심 과제', customer: '', status: '', hidden: false, members: 3 }, { projectUid: W2, name: '(예시) 숨은 관심', customer: '', status: '', hidden: true, members: 1 }];
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = () => ({ categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const EV = (n, o = {}) => Object.assign({ eventUid: U(n), projectUid: P1, title: '일정 ' + n, startDate: today(), endDate: today(), startTime: null, endTime: null,
    location: '', memo: '', rowVersion: 1, deleted: false, createdBy: '(예시) 홍길동', updatedBy: '(예시) 홍길동', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-02T00:00:00.000Z',
    recurFreq: null, recurExcept: [] }, o);

  async function boot({ host = true, src = app } = {}) {
    const clock = fakeClock();
    const posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: quietConsole(),
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, clock, posts,
      ev: (code) => w.eval(code),
      el: (id) => doc.getElementById(id),
      q: (s) => doc.querySelector(s), qa: (s) => [...doc.querySelectorAll(s)],
      cmds: (cmd) => posts.filter((p) => p.cmd === cmd),
      last: (cmd) => [...posts].reverse().find((p) => p.cmd === cmd && p.reqId),
      async replyTo(p, res) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(res) + ')'); await settle(); },
      async reply(cmd, res) { const p = W.last(cmd); assert.ok(p, `${cmd} 요청이 나가지 않았다`); await W.replyTo(p, res); },
      async bootstrap() {
        await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000 } } });
        await W.reply('pcWatchList', { ok: true, data: { projects: WATCH, max: 50 } });
      },
      async load(events = []) {
        const p = W.last('projectCalendarLoad');
        await W.reply('projectCalendarLoad', { ok: true, data: { projects: (p.projectUids || []).map((u) => ({ projectUid: u, writable: u !== P3, mine: u !== W1 })), events, excluded: [], from: p.from, to: p.to } });
      },
      async click(sel) { const e = typeof sel === 'string' ? doc.querySelector(sel) : sel; assert.ok(e, `누를 것(${sel})이 없다`); e.click(); await settle(); clock.advance(150); await settle(); },
      async key(k) { doc.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await settle(); },
      async type(text) { const i = W.el('sInput'); i.value = text; i.dispatchEvent(new w.Event('input', { bubbles: true })); await settle(); },
      async enter(events = []) { await W.click('#pcTabProject'); await W.bootstrap(); await W.load(events); },
      toasts: () => W.qa('#toastStack .toast, #toastStackErr .toast').map((t) => t.textContent),
      close: () => { try { w.close(); } catch (_) {} },
    };
    await settle();
    if (host) {
      await W.reply('userSessionGet', { ok: true, user: { loginId: 'tester', name: '(예시) 시험자' } });
      w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA())) + ',' + JSON.stringify(META) + ')');
      await settle(); clock.advance(5); await settle();
      for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
      await settle();
    }
    return W;
  }
  async function withBoot(opts, fn) { const W = await boot(opts); try { return await fn(W); } finally { W.close(); } }
  const monthTitle = (W, ds) => W.ev(`(() => { const d = parseYmd(${JSON.stringify(ds)}); return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월'; })()`);
  const pressed = (W) => W.qa('#calViewSeg [data-calview]').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.calview).join(',');

  test('이동R①: 과제 탭도 같은 상단바 DOM 을 보이고, 화면 안에는 이동 줄 없이 머리 줄 하나', () => withBoot({}, async (W) => {
    const nav0 = W.q('header.topbar .nav'), prev0 = W.el('btnPrev'), title0 = W.el('btnTitle');
    await W.enter([]);
    assert.strictEqual(W.q('header.topbar .nav'), nav0, '과제 탭에서 상단바 이동 줄이 다른 요소다');
    assert.strictEqual(W.el('btnPrev'), prev0); assert.strictEqual(W.el('btnTitle'), title0);
    assert.notStrictEqual(W.w.getComputedStyle(nav0).display, 'none', '과제 탭에서 이동 줄이 숨었다');
    assert.strictEqual(W.qa('header.topbar .nav').length, 1);
    assert.ok(!W.q('#pcView .pc-bar2, #pcView .nav, #pcView [data-act="prev"], #pcView [data-act="view"], #pcView .pc-range'), '과제 화면 안에 이동 줄이 남았다');
    assert.strictEqual(W.qa('#pcView .pc-bar1').length, 1, '과제 화면 머리 줄이 하나가 아니다');
    const ids = W.qa('#pcView .pc-bar1 > *').map((e) => e.id || (e.querySelector('[data-act="memoLine"]') ? 'memoLine' : e.className));
    const idx = ['memoLine', 'pcChecked', 'pcRefresh', 'pcChanges', 'pcNew'].map((k) => ids.indexOf(k));
    assert.ok(idx.every((x, i) => x >= 0 && (i === 0 || x > idx[i - 1])), '머리 줄 순서가 다르다: ' + ids.join(','));
    assert.notStrictEqual(W.w.getComputedStyle(W.el('btnSearch')).display, 'none', '과제 탭에서 검색 단추가 숨었다');
    assert.strictEqual(W.el('btnSearch').title, '과제 일정 검색 (제목, 장소, 메모)');
    //  근태 탭(2026-11-26): 같은 이동 줄이 보이고, 검색도 보인다(F15, 근태 보고 검색)
    await W.click('#pcTabAttend');
    assert.notStrictEqual(W.w.getComputedStyle(nav0).display, 'none', '근태 탭에서 상단바 이동 줄이 숨었다');
    assert.notStrictEqual(W.w.getComputedStyle(W.el('btnSearch')).display, 'none', '근태 탭에서 검색이 숨었다');
    assert.strictEqual(W.el('btnSearch').title, '보고 검색 (일간 보고, 주간 보고)');
  }));

  //  2026-11-26 사용자: 근태 탭도 개인, 과제 탭처럼 맨 위 이동 줄에 ‹ [오늘] › 제목과 보기 단추([일간 | 주간 | 월간])
  const kinds = (W) => W.qa('#atKindTop [data-atkind]').map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''));
  const vis = (W, id) => { const e = W.el(id); return W.w.getComputedStyle(e).display !== 'none' && W.w.getComputedStyle(e).visibility !== 'hidden'; };
  //  이 달 합계: jsdom 의 계산 스타일은 겹친 규칙의 !important(.hidden)를 따르지 않아 class 와 탭 상태로 본다
  const sumOn = (W) => W.doc.body.classList.contains('at-on') && !W.el('atMonSum').classList.contains('hidden');
  test('이동R④: 근태 탭은 상단바 이동 줄에 이동과 제목, [월간 | 주간] 자리에 [일간 | 주간 | 월간], 근태 화면 안 둘째 줄은 없다, 이 달 합계는 탭 줄 오른쪽', () => withBoot({}, async (W) => {
    W.ev("try{ localStorage.removeItem('tc_attKind'); }catch(_){}");
    await W.click('#pcTabAttend');
    for (const id of ['btnPrev', 'btnToday', 'btnNext', 'btnTitle', 'atKindTop']) assert.ok(vis(W, id), `근태 탭에서 #${id} 가 안 보인다`);
    assert.ok(!vis(W, 'calViewSeg'), '근태 탭에서 개인 [월간 | 주간]이 보인다');
    assert.strictEqual(W.w.getComputedStyle(W.el('filterbar')).visibility, 'hidden', '근태 탭에서 개인 보기 단추가 보인다(자리는 남긴다)');
    assert.deepStrictEqual(kinds(W), ['일간*', '주간', '월간'], '근태 보기 단추가 [일간 | 주간 | 월간]이 아니다');
    assert.strictEqual(W.el('btnTitle').textContent, monthTitle(W, today()), '근태 일간의 제목이 이번 달이 아니다');
    assert.ok(!W.q('#atMonth .at-bar, #atMonth [data-atact], #atMonth [data-atkind], #atMonth .at-range, #atView #asBar'), '근태 화면 안에 둘째 이동 줄이 남았다');
    assert.ok(W.el('atMonSum').parentNode === W.el('pcTabs') && sumOn(W) && /이 달 앱으로 보고 \d+일/.test(W.el('atMonSum').textContent) && /초과 합계 \d+시간/.test(W.el('atMonSum').textContent), '이 달 합계가 탭 줄 오른쪽에 없다');
    //  ◀ ▶ 오늘이 근태 달력을 옮기고 제목이 따른다(개인 달력은 그대로)
    const view0 = W.ev('JSON.stringify(view)'), a0 = W.ev('ATT.anchor');
    await W.click('#btnNext');
    const a1 = W.ev('ATT.anchor');
    assert.strictEqual(a1, W.ev(`(() => { const d = parseYmd(${JSON.stringify(a0)}); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1)); })()`), '▶ 가 근태 달력을 다음 달로 옮기지 않았다');
    assert.strictEqual(W.el('btnTitle').textContent, monthTitle(W, a1), '근태 제목이 옮긴 달을 따르지 않는다');
    await W.click('#btnPrev'); await W.click('#btnPrev');
    assert.strictEqual(W.el('btnTitle').textContent, W.ev(`(() => { const d = parseYmd(${JSON.stringify(a0)}); return d.getMonth() === 0 ? (d.getFullYear() - 1) + '년 12월' : d.getFullYear() + '년 ' + d.getMonth() + '월'; })()`), '◀ 가 근태 달력을 이전 달로 옮기지 않았다');
    await W.click('#btnToday');
    assert.strictEqual(W.ev('ATT.anchor'), today(), '오늘이 근태 달력을 오늘로 옮기지 않았다');
    assert.strictEqual(W.ev('JSON.stringify(view)'), view0, '근태 탭의 이동이 개인 달력을 옮겼다');
    //  단축키도 같은 길
    await W.key('ArrowRight');
    assert.strictEqual(W.ev('ATT.anchor'), a1, '근태 탭 → 가 근태 달력을 옮기지 않았다');
    await W.key('Home');
    assert.strictEqual(W.ev('ATT.anchor'), today());
    //  연월 바로 이동
    await W.click('#btnTitle');
    const jump = W.el('jumpMonth');
    assert.strictEqual(jump.value, today().slice(0, 7), '연월 칸이 근태 달이 아니다');
    jump.value = '2031-03'; jump.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    assert.strictEqual(W.ev('ATT.anchor'), '2031-03-01', '연월 바로 이동이 근태 달력으로 가지 않았다');
    assert.strictEqual(W.el('btnTitle').textContent, '2031년 3월');
    //  [주간]: 주간 목록. 이동 단추와 제목은 자리를 남기고 감추고(보기 단추가 움직이지 않게), 단추를 눌러도 근태 달이 바뀌지 않는다. 합계는 숨김
    await W.click('#atKindTop [data-atkind="week"]');
    assert.deepStrictEqual(kinds(W), ['일간', '주간*', '월간']);
    assert.ok(W.doc.body.classList.contains('at-nodate'), '주간 목록인데 이동 단추와 제목을 감추지 않았다');
    assert.ok(!W.el('awList').classList.contains('hidden') && W.el('atMonth').classList.contains('hidden'), '[주간]이 주간 목록을 보이지 않는다');
    assert.ok(W.el('atMonSum').classList.contains('hidden'), '주간 목록에 이 달 합계가 보인다');
    W.ev('navNext()'); await settle();
    assert.strictEqual(W.ev('ATT.anchor'), '2031-03-01', '주간 목록에서 이동 디스패치가 근태 달을 옮겼다');
    //  [월간]
    await W.click('#atKindTop [data-atkind="sum"]');
    assert.deepStrictEqual(kinds(W), ['일간', '주간', '월간*']);
    assert.ok(!W.el('atSum').classList.contains('hidden') && W.doc.body.classList.contains('at-nodate'));
    //  [일간]으로 돌아오면 이동이 다시 보인다
    await W.click('#atKindTop [data-atkind="day"]');
    assert.ok(!W.doc.body.classList.contains('at-nodate') && !W.el('atMonSum').classList.contains('hidden'), '일간으로 돌아왔는데 이동이나 합계가 감춰져 있다');
    assert.strictEqual(W.el('btnTitle').textContent, '2031년 3월');
    //  개인 탭으로 돌아가면 개인 이동 줄 그대로([월간 | 주간], 개인 제목, 근태 감춤 없음)
    await W.click('#pcTabPersonal');
    assert.ok(vis(W, 'calViewSeg') && !vis(W, 'atKindTop') && !sumOn(W), '개인 탭에 근태 보기 단추나 합계가 보인다');
    assert.ok(!W.doc.body.classList.contains('at-nodate'), '개인 탭에 근태 감춤이 남았다');
    assert.strictEqual(W.el('btnTitle').textContent, W.ev('calTitleLabel()'), '개인 탭 제목이 근태 것이다');
    assert.strictEqual(W.ev('JSON.stringify(view)'), view0, '근태 탭의 일이 개인 달력을 옮겼다');
    //  주간 목록을 기억한 채 근태 탭에 들어오면 처음부터 이동 단추가 감춰진다
    W.ev("ATT.kind = 'week'"); await W.click('#pcTabAttend');
    assert.ok(W.doc.body.classList.contains('at-nodate') && kinds(W).join() === '일간,주간*,월간', '주간으로 들어왔는데 상단바가 주간 상태가 아니다');
  }));

  //  F13(2026-11-26): 근태 월간은 숨은 이동 단추 자리에 실적 단추(공용 띄움 칸 #asPop).
  //  F14(2026-11-26): 주간 목록은 그 자리에 개인 보기와 같은 ⚲ 보기 단추와 팝업(목록에 보일 것). 들어올 때마다 전체, 기억하지 않는다
  const md = (v) => (+v.slice(5, 7)) + '/' + (+v.slice(8, 10));
  const shownCls = (W, id) => !W.el(id).classList.contains('hidden');
  const popK = (W) => (W.el('asPop').classList.contains('hidden') ? [] : W.qa('#asPop [data-pk]').filter((e) => !e.classList.contains('hidden')).map((e) => e.dataset.pk));
  const lastList = (W) => { const c = W.cmds('reportWeeklyList'); const x = c[c.length - 1]; return x ? [x.from, x.to] : null; };
  const change = async (W, id, v) => { const e = W.el(id); e.value = v; e.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle(); };
  const fbPv = (W) => W.q('#awFb .fb-btn .pv').textContent;
  const fbOn = (W) => W.qa('#awFbPop [data-awk]').filter((b) => b.classList.contains('active') && b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.awk);
  const keyOn = async (W, el, k) => { el.dispatchEvent(new W.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await settle(); };
  //  주간 목록 보기 흐름(변이 시험이 고친 원본으로도 돌린다)
  async function weekFilterFlow(W) {
    W.ev("try{ localStorage.removeItem('tc_attKind'); }catch(_){}");
    await W.click('#pcTabAttend');
    const per = W.el('navPer');
    assert.ok(per.parentNode === W.q('header.topbar .nav') && W.w.getComputedStyle(per).position === 'absolute', '기간 자리가 상단바 이동 줄 안의 흐름 밖 칸이 아니다');
    assert.ok(!shownCls(W, 'asActBtn') && !shownCls(W, 'awFb'), '일간인데 기간 자리 단추가 보인다');
    //  보기 단추 앞 형제(이동 단추와 제목)는 어느 화면에서나 display 그대로(자리 유지), 기간 자리 단추는 흐름 밖이라 자리를 차지하지 않는다
    const flow = () => [...W.q('header.topbar .nav').children].filter((e) => W.w.getComputedStyle(e).position !== 'absolute' && W.w.getComputedStyle(e).display !== 'none').map((e) => e.id);
    const flowDay = flow();
    //  주간 목록: ⚲ 보기 전체(강조 없음), 전체 기간으로 읽는다
    await W.click('#atKindTop [data-atkind="week"]');
    assert.deepStrictEqual(flow(), flowDay, '주간으로 바꾸니 이동 줄의 흐름 안 칸이 바뀌었다(보기 단추가 움직인다)');
    assert.ok(shownCls(W, 'awFb') && !shownCls(W, 'asActBtn') && per.contains(W.el('awFbBtn')), '주간 목록인데 보기 단추가 상단바 기간 자리에 없다');
    const btn = W.el('awFbBtn');
    assert.ok(btn.classList.contains('fb-btn') && btn.getAttribute('aria-haspopup') === 'dialog' && btn.querySelector('svg.fb-caret'), '주간 목록 보기 단추가 개인 보기와 같은 단추(.fb-btn)가 아니다');
    assert.deepStrictEqual([btn.querySelector('.pl').textContent, fbPv(W), btn.classList.contains('filtered'), W.ev('AWF.kind')], ['⚲ 보기', '전체', false, 'all'], '처음 보기가 전체가 아니다');
    assert.ok(!W.q('#awList select, #awList input[type="date"]') && W.q('#awList .scr-head #awfQ') && W.q('#awList .scr-head [data-awact="new"]'), '목록 줄이 찾기와 작성만이 아니다(선택 상자나 날짜 칸이 남았다)');
    assert.strictEqual(W.q('#asPop [data-pk="awp"]'), null, '#asPop 에 주간 기간 칸이 남았다');
    const t0 = today();
    assert.strictEqual(lastList(W)[1], W.ev('addDays(calReportPeriod(todayYmd()).mon, 7)'), '전체로 읽지 않았다');
    //  열기: 단추 아래 팝업(목록에 보일 것, ×, 처음대로 없음 F16), 기간 칸 [전체 | 최근 3개월 | 올해] 에 전체가 눌림, 직접 날짜 칸 둘은 빈칸
    await W.click('#awFbBtn');
    const pop = W.el('awFbPop');
    assert.ok(pop && W.el('awFb').contains(pop) && pop.classList.contains('fb-pop') && btn.getAttribute('aria-expanded') === 'true', '보기 팝업이 열리지 않았다');
    assert.deepStrictEqual([pop.querySelector('.pop-head b').textContent, [...pop.querySelector('.pop-head-r').children].map((e) => e.hasAttribute('data-popx')), pop.querySelector('[data-act="reset"]'), /처음대로/.test(pop.textContent), pop.querySelector('.vp-h').textContent],
      ['목록에 보일 것', [true], null, false, '기간'], '팝업 머리(목록에 보일 것, × 만, 처음대로 없음 F16)와 기간 칸이 아니다');
    assert.deepStrictEqual(W.qa('#awFbPop [data-awk]').map((b) => b.textContent), ['전체', '최근 3개월', '올해'], '기간 고르기가 [전체 | 최근 3개월 | 올해] 가 아니다');
    assert.deepStrictEqual([fbOn(W), W.el('awFbFrom').value, W.el('awFbTo').value, W.doc.activeElement === W.q('#awFbPop [data-awk="all"]')], [['all'], '', '', true], '열 때 고른 칸, 빈 날짜 칸, 포커스가 다르다');
    assert.strictEqual(pop.style.position || W.w.getComputedStyle(pop).position, 'fixed', '보기 팝업이 화면 기준 자리가 아니다');
    //  최근 3개월: 바로 거르고 팝업은 열린 채, 단추 글자와 강조, 날짜 칸은 그 기간, 다시 읽음
    const n0 = W.cmds('reportWeeklyList').length;
    await W.click('#awFbPop [data-awk="m3"]');
    const m3 = W.ev('awfM3(todayYmd())');
    assert.deepStrictEqual([W.ev('AWF.kind'), fbPv(W), btn.classList.contains('filtered'), fbOn(W), !!W.el('awFbPop'), W.el('awFbFrom').value, W.el('awFbTo').value],
      ['m3', '최근 3개월', true, ['m3'], true, m3, t0], '최근 3개월을 고른 뒤 상태가 다르다');
    assert.ok(W.cmds('reportWeeklyList').length > n0 && lastList(W)[1] === t0, '최근 3개월로 다시 읽지 않았다');
    await W.click('#awFbPop [data-awk="year"]');
    assert.deepStrictEqual([W.ev('AWF.kind'), fbPv(W), lastList(W)[1]], ['year', '올해', t0.slice(0, 4) + '-12-31'], '올해를 골랐는데 글자나 읽기가 다르다');
    //  직접: 날짜 칸을 바꾸면 바로 직접(고른 칸 없음), 단추는 M/D~M/D
    await change(W, 'awFbFrom', '2026-03-02'); await change(W, 'awFbTo', '2026-04-30');
    assert.deepStrictEqual([W.ev('AWF.kind'), fbOn(W), fbPv(W), !!W.el('awFbPop')], ['custom', [], '3/2~4/30', true], '직접 날짜가 바로 직접으로 걸러지지 않았다');
    assert.deepStrictEqual(lastList(W), ['2026-02-23', '2026-04-30'], '직접 고른 기간으로 다시 읽지 않았다');
    //  [전체]: 전체, 강조 없음(처음대로가 하던 일, F16)
    await W.click('#awFbPop [data-awk="all"]');
    assert.deepStrictEqual([W.ev('AWF.kind'), fbPv(W), btn.classList.contains('filtered'), fbOn(W), W.el('awFbFrom').value, W.el('awFbTo').value], ['all', '전체', false, ['all'], '', ''], '[전체]가 전체로 돌리지 않았다');
    //  Esc: 팝업만 닫고 단추로(근태 목록은 그대로)
    await keyOn(W, W.el('awFbTo'), 'Escape');
    assert.deepStrictEqual([!!W.el('awFbPop'), W.doc.activeElement === btn, W.ev('ATT.kind'), btn.getAttribute('aria-expanded')], [false, true, 'week', 'false'], 'Esc 가 팝업을 닫고 단추로 돌아가지 않았다');
    //  단추에서 아래 화살표로 연다, 바깥을 누르면 닫힌다
    await keyOn(W, btn, 'ArrowDown');
    assert.ok(W.el('awFbPop'), '아래 화살표로 열리지 않았다');
    W.el('awList').dispatchEvent(new W.w.Event('pointerdown', { bubbles: true })); await settle();
    assert.strictEqual(W.el('awFbPop'), null, '바깥을 눌러도 닫히지 않았다');
    //  최근 3개월을 고른 채 월간으로: 팝업은 닫히고 실적 단추가 그 자리에
    await W.click('#awFbBtn'); await W.click('#awFbPop [data-awk="m3"]');
    await W.click('#atKindTop [data-atkind="sum"]');
    assert.strictEqual(W.el('awFbPop'), null, '화면을 바꿨는데 보기 팝업이 남았다');
    assert.deepStrictEqual(flow(), flowDay, '월간으로 바꾸니 이동 줄의 흐름 안 칸이 바뀌었다');
    assert.ok(shownCls(W, 'asActBtn') && !shownCls(W, 'awFb') && per.contains(W.el('asActBtn')) && !W.el('atSum').contains(W.el('asActBtn')), '월간인데 실적 단추가 상단바 기간 자리에 없다');
    await W.click('#asActBtn');
    assert.ok(popK(W).join() === 'act' && W.q('#asPop [data-pk="act"]').contains(W.el('rptFrom')) && W.el('asActBtn').getAttribute('aria-expanded') === 'true', '실적 단추가 실적 칸을 열지 않는다');
    await W.click('#asActBtn');
    assert.deepStrictEqual(popK(W), [], '실적 단추를 다시 눌러도 닫히지 않았다');
    //  주간 목록에 다시 들어오면 전체부터(기억하지 않는다)
    await W.click('#atKindTop [data-atkind="week"]');
    assert.deepStrictEqual([W.ev('AWF.kind'), fbPv(W)], ['all', '전체'], '주간 목록에 다시 들어왔는데 보기가 전체가 아니다');
    //  탭을 옮겼다 와도 전체부터
    await W.click('#awFbBtn'); await W.click('#awFbPop [data-awk="year"]');
    await W.click('#pcTabPersonal');
    assert.strictEqual(W.w.getComputedStyle(per).display, 'none', '개인 탭에서 기간 자리가 보인다');
    assert.strictEqual(W.el('awFbPop'), null, '탭을 바꿨는데 보기 팝업이 남았다');
    await W.click('#pcTabAttend');
    assert.deepStrictEqual([W.ev('ATT.kind'), W.ev('AWF.kind'), fbPv(W)], ['week', 'all', '전체'], '근태 탭에 다시 들어왔는데 주간 목록 보기가 전체가 아니다');
    //  일간으로 돌아오면 둘 다 숨는다
    await W.click('#atKindTop [data-atkind="day"]');
    assert.ok(!shownCls(W, 'asActBtn') && !shownCls(W, 'awFb'), '일간인데 기간 자리 단추가 남았다');
  }
  test('이동R⑤(F13, F14): 주간 목록 보기(⚲ 보기 단추, 목록에 보일 것 팝업, 들어올 때마다 전체, 고르기와 직접 날짜로 거름, 전체로 돌림(F16 처음대로 없음), Esc, 바깥), 월간 실적 단추는 상단바에서 연다, 보기 단추 자리는 그대로', () => withBoot({}, weekFilterFlow));
  test('변이R⑤(F14): 주간 목록에 다시 들어올 때 전체로 돌리지 않으면 보기 흐름 시험이 잡는다', async () => {
    const bad = mutate(app, "  if(k === 'week' && ATT.kind !== 'week') awfReset();   // 주간 목록에 새로 들어온다: 보기는 전체부터(F14)\n", '');
    await assert.rejects(withBoot({ src: bad }, weekFilterFlow), /다시 들어왔는데 보기가 전체가 아니다/);
  });

  test('이동R②: 단추는 지금 탭의 달력으로, 제목과 눌림은 지금 탭 상태, 탭을 오가도 섞이지 않는다', () => withBoot({}, async (W) => {
    const view0 = W.ev('JSON.stringify(view)');
    await W.enter([]);
    const a0 = W.ev('PCAL.anchor');
    assert.strictEqual(W.el('btnTitle').textContent, monthTitle(W, a0), '과제 탭 제목이 과제 달력의 달이 아니다');
    const l0 = W.cmds('projectCalendarLoad').length;
    await W.click('#btnNext');
    const a1 = W.ev('PCAL.anchor');
    assert.strictEqual(a1, W.ev(`(() => { const d = parseYmd(${JSON.stringify(a0)}); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1)); })()`), '▶ 가 과제 달력을 다음 달로 옮기지 않았다');
    assert.strictEqual(W.cmds('projectCalendarLoad').length, l0 + 1, '▶ 뒤에 과제 범위를 읽지 않았다');
    assert.strictEqual(W.ev('JSON.stringify(view)'), view0, '과제 탭의 ▶ 가 개인 달력을 움직였다');
    assert.strictEqual(W.el('btnTitle').textContent, monthTitle(W, a1));
    await W.load([]);
    await W.click('#btnPrev'); await W.load([]);
    assert.strictEqual(W.ev('PCAL.anchor').slice(0, 7), a0.slice(0, 7), '◀ 가 과제 달력을 이전 달로 옮기지 않았다');
    //  주간: 과제 달력만 바뀌고 개인 보기 설정은 그대로
    await W.click('#btnCalViewWeek'); await W.load([]);
    assert.strictEqual(W.ev('PCAL.view'), 'week');
    assert.strictEqual(pressed(W), 'week', '과제 탭 [주간] 눌림이 보이지 않는다');
    assert.strictEqual(W.ev('calView()'), 'month', '과제 탭의 [주간] 이 개인 보기를 바꿨다');
    assert.strictEqual(W.el('btnPrev').getAttribute('aria-label'), '이전 주');
    //  두 탭의 제목 규칙이 같다: 같은 주를 보면 같은 글자다(그 주 월요일이 든 달)
    const pcTitle = W.el('btnTitle').textContent, mon = W.ev('pcWeekRange(PCAL.anchor).from');
    assert.strictEqual(pcTitle, monthTitle(W, mon), '과제 주간 제목이 그 주 월요일이 든 달이 아니다');
    await W.click('#btnToday'); await W.load([]);
    assert.strictEqual(W.ev('PCAL.anchor'), today(), '오늘 단추가 과제 달력을 오늘로 옮기지 않았다');
    //  개인 탭으로: 개인 상태가 보이고, 단추는 개인 달력을 움직인다
    await W.click('#pcTabPersonal');
    assert.strictEqual(pressed(W), 'month', '개인 탭으로 돌아왔는데 [월간 | 주간] 눌림이 과제 것이다');
    assert.strictEqual(W.el('btnTitle').textContent, W.ev('calTitleLabel()'), '개인 탭으로 돌아왔는데 제목이 과제 것이다');
    assert.strictEqual(W.el('btnPrev').getAttribute('aria-label'), '이전 달');
    const pa = W.ev('PCAL.anchor'), lN = W.cmds('projectCalendarLoad').length;
    await W.click('#btnNext');
    assert.notStrictEqual(W.ev('JSON.stringify(view)'), view0, '개인 탭의 ▶ 가 개인 달력을 움직이지 않았다');
    assert.strictEqual(W.ev('PCAL.anchor'), pa, '개인 탭의 ▶ 가 과제 달력을 움직였다');
    assert.strictEqual(W.cmds('projectCalendarLoad').length, lN, '개인 탭의 ▶ 가 과제 범위를 읽었다');
    //  같은 주를 두 탭에서 보면 제목 글자가 같다
    W.ev(`(() => { selectedDate = ${JSON.stringify(mon)}; const d = parseYmd(selectedDate); view = { y: d.getFullYear(), m: d.getMonth() }; setCalView('week'); })()`); await settle();
    assert.strictEqual(W.el('btnTitle').textContent, pcTitle, '같은 주인데 개인과 과제 탭의 제목 글자가 다르다(폭이 달라져 뒤 칸이 밀린다)');
    W.ev("setCalView('month')"); await settle();
    //  과제 탭이 보이는 동안 개인 달력을 다시 그려도 제목은 과제 달력 것이다
    await W.click('#pcTabProject'); await W.bootstrap(); await W.load([]);
    W.ev('renderGrid()');
    assert.strictEqual(W.el('btnTitle').textContent, W.ev('pcRangeLabel()'), '개인 달력 다시 그리기가 과제 탭 제목을 덮었다');
    assert.strictEqual(pressed(W), 'week', '개인 달력 다시 그리기가 과제 탭 눌림을 덮었다');
  }));

  test('이동R③: 단축키와 연월 바로 이동도 지금 탭으로 간다', () => withBoot({}, async (W) => {
    await W.enter([]);
    const a0 = W.ev('PCAL.anchor'), view0 = W.ev('JSON.stringify(view)');
    await W.key('ArrowRight'); await W.load([]);
    assert.notStrictEqual(W.ev('PCAL.anchor').slice(0, 7), a0.slice(0, 7), '과제 탭 → 가 과제 달력을 옮기지 않았다');
    assert.strictEqual(W.ev('JSON.stringify(view)'), view0, '과제 탭 → 가 개인 달력을 옮겼다');
    await W.key('Home'); await W.load([]);
    assert.strictEqual(W.ev('PCAL.anchor'), today(), '과제 탭 Home 이 오늘로 가지 않았다');
    //  연월 바로 이동: 칸 값은 과제 달력의 달, 고르면 과제 달력이 그 달로
    await W.click('#btnTitle');
    const jump = W.el('jumpMonth');
    assert.ok(!jump.classList.contains('hidden'));
    assert.strictEqual(jump.value, today().slice(0, 7));
    jump.value = '2031-03'; jump.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    assert.strictEqual(W.ev('PCAL.anchor'), '2031-03-01', '연월 바로 이동이 과제 달력으로 가지 않았다');
    assert.strictEqual(W.el('btnTitle').textContent, '2031년 3월');
    assert.strictEqual(W.ev('JSON.stringify(view)'), view0, '과제 탭의 연월 바로 이동이 개인 달력을 옮겼다');
    await W.load([]);
    //  탭을 바꾸면 열린 연월 칸은 닫힌다
    await W.click('#btnTitle');
    await W.click('#pcTabPersonal');
    assert.ok(W.el('jumpMonth').classList.contains('hidden'), '탭을 바꿨는데 연월 칸이 열려 있다');
    await W.key('ArrowRight');
    assert.notStrictEqual(W.ev('JSON.stringify(view)'), view0, '개인 탭 → 가 개인 달력을 옮기지 않았다');
  }));

  //  과제 일정 검색
  async function openPcSearch(W, events = []) {
    await W.enter(events);
    await W.click('#btnSearch');
    assert.ok(!W.el('searchModal').classList.contains('hidden'), '과제 탭의 검색이 창을 열지 않았다');
  }
  test('검색R①: 과제 탭에서 열면 과제 모드(제목, 탭 줄 숨김, 고르기 칸 기본값과 목록, 안내 글), 빈 말이면 묻지 않는다', () => withBoot({}, async (W) => {
    await openPcSearch(W);
    assert.strictEqual(W.el('sTitle').textContent, '과제 일정 검색');
    assert.ok(W.el('sTabs').classList.contains('hidden'), '개인용 탭 줄(키워드 검색, 과제별 모아보기)이 보인다');
    assert.ok(W.el('sCategoryPane').classList.contains('hidden') && !W.el('sKeywordPane').classList.contains('hidden'));
    const sel = W.el('sProjSelect');
    assert.ok(!sel.classList.contains('hidden'), '과제 고르기 칸이 보이지 않는다');
    assert.ok(sel.compareDocumentPosition(W.el('sInput')) & W.w.Node.DOCUMENT_POSITION_FOLLOWING, '고르기 칸이 키워드 칸 왼쪽(앞)에 있지 않다');
    assert.strictEqual(W.el('sInput').placeholder, '찾을 말을 입력하세요 (제목, 장소, 메모)');
    assert.strictEqual(sel.value, '');
    assert.strictEqual(sel.options[0].textContent, '달력에 보이는 과제 전체 (4)', '기본값이 달력에 보이는 과제 전체(내 과제 셋과 관심 과제 하나)가 아니다');
    const groups = [...sel.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.value)]);
    assert.deepStrictEqual(groups, [['내 과제', [P1, P2, P3]], ['관심 과제', [W1]]], '고르기 칸 목록이 내 과제, 관심 과제(숨은 관심 과제 제외)가 아니다');
    assert.strictEqual(W.cmds('projectCalendarSearch').length, 0, '빈 말인데 물었다');
    assert.ok(/찾을 말을 입력하면 달력에 보이는 과제 4개의 일정/.test(W.el('sSummary').textContent), W.el('sSummary').textContent);
  }));

  test('검색R②: 입력 300ms 뒤 projectCalendarSearch(보이는 과제, 앞뒤 공백 지운 말), 체크 해제와 과제 고르기가 대상에 든다', () => withBoot({}, async (W) => {
    await openPcSearch(W);
    await W.type('  회의 ');
    W.clock.advance(299); await settle();
    assert.strictEqual(W.cmds('projectCalendarSearch').length, 0, '300ms 전에 물었다');
    W.clock.advance(2); await settle();
    const r1 = W.last('projectCalendarSearch');
    assert.ok(r1, '300ms 뒤에 묻지 않았다');
    assert.deepStrictEqual(r1.projectUids, [P1, P2, P3, W1], '대상이 달력에 보이는 과제 전체가 아니다');
    assert.strictEqual(r1.q, '회의');
    assert.ok(!('limit' in r1), '웹이 limit 를 보낸다(규격의 여지일 뿐)');
    //  과제 하나를 고르면 그 과제만(체크와 무관), 말이 비어도 그 과제의 일정 전부를 묻는다
    const sel = W.el('sProjSelect');
    sel.value = P2; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    assert.deepStrictEqual(W.last('projectCalendarSearch').projectUids, [P2]);
    await W.type(''); W.clock.advance(300); await settle();
    const r3 = W.last('projectCalendarSearch');
    assert.deepStrictEqual([r3.projectUids, r3.q], [[P2], ''], '말이 비고 과제 하나면 그 과제 전부를 묻지 않는다');
    //  기본값으로 돌리고 체크를 하나 풀면 그 과제가 빠진다
    W.ev("closeModal('#searchModal')"); W.clock.advance(500); await settle();
    await W.click(`#pcView input[data-act="toggle"][data-uid="${P1}"]`); await W.load([]);
    await W.click('#btnSearch');
    sel.value = ''; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    await W.type('회의'); W.clock.advance(300); await settle();
    assert.deepStrictEqual(W.last('projectCalendarSearch').projectUids, [P2, P3, W1], '체크를 푼 과제가 대상에 남았다');
    assert.strictEqual(sel.options[0].textContent, '달력에 보이는 과제 전체 (3)');
  }));

  test('검색R③: 결과는 날짜별 묶음(최신이 위), 강조, 과제명과 장소, 반복은 한 줄(오늘 이후 첫 회차, 예외일 건너뜀), 상한 알림', () => withBoot({}, async (W) => {
    await openPcSearch(W);
    const t = today(), add = (n) => W.ev(`addDays(${JSON.stringify(t)}, ${n})`);
    await W.type('회의'); W.clock.advance(300); await settle();
    const evs = [
      EV(1, { title: '주간 회의', startDate: add(-70), endDate: add(-70), recurFreq: 'weekly', recurExcept: [t] }),   // 오늘이 회차지만 예외일 → 다음 주
      EV(2, { title: '킥오프', startDate: add(30), endDate: add(31), location: '회의실 A', projectUid: P2 }),
      EV(3, { title: '<b>지난</b> 일정', memo: '안건: 회의 준비', startDate: add(-400), endDate: add(-400), startTime: '09:00', endTime: '10:00', projectUid: W1 }),
      EV(4, { title: '미래 반복 회의', startDate: add(50), endDate: add(50), recurFreq: 'monthly' }),
    ];
    await W.reply('projectCalendarSearch', { ok: true, data: { projects: [], events: evs, excluded: [], truncated: true, q: '회의', limit: 200 } });
    const res = W.el('sResults');
    const dates = W.qa('#sResults .s-row').map((r) => r.dataset.goto);
    assert.deepStrictEqual(dates, [add(50), add(30), add(7), add(-400)], '묶음이 최신 날짜부터가 아니거나 반복 회차 날짜가 틀렸다');
    const rec = W.q(`#sResults .s-row[data-pcev="${U(1)}"]`);
    assert.strictEqual(rec.dataset.occ, add(7), '반복 일정의 회차가 오늘 이후 첫 회차(예외일 건너뜀)가 아니다');
    assert.ok(/매주 반복, .*월 .*일부터/.test(rec.textContent), '반복 표가 없다');
    assert.strictEqual(W.qa(`#sResults .s-row[data-pcev="${U(1)}"]`).length, 1, '반복 일정이 여러 줄이다');
    assert.strictEqual(W.q(`#sResults .s-row[data-pcev="${U(4)}"]`).dataset.occ, add(50), '시작일이 미래인 반복 일정이 시작일로 가지 않는다');
    const kick = W.q(`#sResults .s-row[data-pcev="${U(2)}"]`);
    assert.ok(kick.querySelector('.s-meta mark') && /회의실 A/.test(kick.textContent) && /플랫폼 개선/.test(kick.textContent), '장소 강조나 과제명이 없다');
    const past = W.q(`#sResults .s-row[data-pcev="${U(3)}"]`);
    assert.ok(!past.querySelector('b') && past.textContent.includes('<b>지난</b> 일정'), '제목을 글자 그대로 그리지 않았다');
    assert.ok(past.querySelector('.s-memo mark') && /09:00~10:00/.test(past.textContent), '메모 조각 강조나 시간이 없다');
    assert.ok(past.querySelector('.dot.pc-ring'), '관심 과제 점이 빈 동그라미가 아니다');
    assert.ok(W.q('#sResults .s-title mark'), '제목 강조가 없다');
    assert.strictEqual(W.qa('#sResults .s-date').length, 4);
    const sum = W.el('sSummary').textContent;
    assert.ok(sum.startsWith("'회의': 과제 일정 4건 (달력에 보이는 과제 4개, 전체 기간, 최신순, 누르면 과제 달력의 그 날짜로 이동)"), sum);
    assert.ok(/앞의 4건만 보입니다/.test(sum), '넘침(truncated)을 알리지 않는다');
    assert.ok(res.querySelector('.s-row'));
    //  없음
    await W.type('없는말'); W.clock.advance(300); await settle();
    await W.reply('projectCalendarSearch', { ok: true, data: { projects: [], events: [], excluded: [], truncated: false } });
    assert.strictEqual(W.el('sSummary').textContent, "'없는말': 일치하는 과제 일정이 없습니다.");
    assert.ok(!W.q('#sResults .s-row'));
  }));

  test('검색R④: 늦게 온 옛 회신은 버린다, 실패와 관문은 안내만, 다음 입력은 다시 묻는다', () => withBoot({}, async (W) => {
    await openPcSearch(W);
    await W.type('가'); W.clock.advance(300); await settle();
    const first = W.last('projectCalendarSearch');
    await W.type('가나'); W.clock.advance(300); await settle();
    const second = W.last('projectCalendarSearch');
    assert.notStrictEqual(first.reqId, second.reqId);
    await W.replyTo(second, { ok: true, data: { events: [EV(1, { title: '가나 새 회신' })], truncated: false } });
    await W.replyTo(first, { ok: true, data: { events: [EV(2, { title: '가 옛 회신' })], truncated: false } });
    assert.ok(/가나 새 회신/.test(W.el('sResults').textContent) && !/옛 회신/.test(W.el('sResults').textContent), '늦게 온 옛 회신이 결과를 덮었다');
    //  서버에 닿지 못함
    await W.type('다'); W.clock.advance(300); await settle();
    await W.reply('projectCalendarSearch', { ok: false, error: { kind: 'network', message: '' } });
    assert.ok(/^찾지 못했습니다\. /.test(W.el('sSummary').textContent), W.el('sSummary').textContent);
    assert.ok(!W.q('#sResults .s-row'), '실패했는데 결과 줄이 남았다');
    //  관문 막힘: 이유는 차단 카드가 말한다
    await W.type('라'); W.clock.advance(300); await settle();
    await W.reply('projectCalendarSearch', { ok: false, error: { kind: 'gate', message: '' } });
    assert.strictEqual(W.el('sSummary').textContent, '지금은 찾을 수 없습니다. 위 안내를 확인하세요.');
    //  다음 입력은 다시 묻는다
    const n = W.cmds('projectCalendarSearch').length;
    await W.type('마'); W.clock.advance(300); await settle();
    assert.strictEqual(W.cmds('projectCalendarSearch').length, n + 1);
  }));

  test('검색R⑤: 결과를 누르면 창을 닫고 과제 달력을 그 날짜로 옮겨 읽은 뒤 그 일정(반복이면 그 회차)의 상세 창', () => withBoot({}, async (W) => {
    await openPcSearch(W);
    const t = today(), add = (n) => W.ev(`addDays(${JSON.stringify(t)}, ${n})`);
    await W.type('회의'); W.clock.advance(300); await settle();
    const rec = EV(1, { title: '주간 회의', startDate: add(-70), endDate: add(-70), recurFreq: 'weekly', recurExcept: [t] });
    await W.reply('projectCalendarSearch', { ok: true, data: { events: [rec, EV(2, { title: '먼 회의', startDate: '2031-05-20', endDate: '2031-05-20', projectUid: P2 })], truncated: false } });
    //  반복 일정: 다음 회차로
    await W.click(`#sResults .s-row[data-pcev="${U(1)}"]`);
    assert.ok(W.el('searchModal').classList.contains('hidden'), '결과를 눌렀는데 검색 창이 남았다');
    assert.strictEqual(W.ev('PCAL.anchor'), add(7));
    const ld = W.last('projectCalendarLoad');
    assert.ok(ld.from <= add(7) && ld.to >= add(7), '그 날짜가 든 범위를 읽지 않았다');
    await W.load([rec]);
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), '읽은 뒤 상세 창이 열리지 않았다');
    assert.strictEqual(W.ev('PCAL.detail'), U(1));
    assert.strictEqual(W.ev('PCAL.detailOcc'), add(7), '상세 창이 그 회차가 아니다');
    W.ev("closeModal('#pcDetailModal')"); W.clock.advance(500); await settle();
    //  먼 날짜: 그 달로 간다
    await W.click('#btnSearch');
    W.clock.advance(300); await settle();
    await W.reply('projectCalendarSearch', { ok: true, data: { events: [EV(2, { title: '먼 회의', startDate: '2031-05-20', endDate: '2031-05-20', projectUid: P2 })], truncated: false } });
    await W.click(`#sResults .s-row[data-pcev="${U(2)}"]`);
    assert.strictEqual(W.el('btnTitle').textContent, '2031년 5월', '상단바 제목이 그 달로 움직이지 않았다');
    await W.load([EV(2, { title: '먼 회의', startDate: '2031-05-20', endDate: '2031-05-20', projectUid: P2 })]);
    assert.strictEqual(W.ev('PCAL.detail'), U(2));
    assert.ok(W.q('#pcView .pc-day.sel[data-date="2031-05-20"]'), '그 날짜가 골라지지 않았다');
    W.ev("closeModal('#pcDetailModal')"); W.clock.advance(500); await settle();
    //  읽기 실패면 알림만
    await W.click('#btnSearch'); W.clock.advance(300); await settle();
    await W.reply('projectCalendarSearch', { ok: true, data: { events: [EV(2, { title: '먼 회의', startDate: '2031-06-20', endDate: '2031-06-20', projectUid: P2 })], truncated: false } });
    await W.click(`#sResults .s-row[data-pcev="${U(2)}"]`);
    await W.reply('projectCalendarLoad', { ok: false, error: { kind: 'network', message: '' } });
    assert.ok(W.el('pcDetailModal').classList.contains('hidden'), '읽기 실패인데 상세 창이 열렸다');
    assert.ok(W.toasts().some((x) => /그 날짜의 일정을 읽지 못했습니다/.test(x)), '읽기 실패 알림이 없다');
  }));

  test('검색R⑥: 꺼진 과제를 골라 찾은 결과를 누르면 그 과제를 켜고 연다', () => withBoot({}, async (W) => {
    await W.enter([]);
    await W.click(`#pcView input[data-act="toggle"][data-uid="${P2}"]`); await W.load([]);
    assert.ok(!W.ev('pcVisible()').some((p) => p.projectUid === P2));
    await W.click('#btnSearch');
    const sel = W.el('sProjSelect');
    sel.value = P2; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    await W.reply('projectCalendarSearch', { ok: true, data: { events: [EV(5, { projectUid: P2, startDate: today(), endDate: today() })], truncated: false } });
    await W.click(`#sResults .s-row[data-pcev="${U(5)}"]`);
    assert.ok(W.last('projectCalendarLoad').projectUids.includes(P2), '고른 과제를 켜지 않아 그 일정을 읽지 않는다');
    await W.load([EV(5, { projectUid: P2 })]);
    assert.strictEqual(W.ev('PCAL.detail'), U(5));
  }));

  test('검색R⑦: 목록 못 읽음, 과제 0개는 안내만(묻지 않음), 개인 탭에서 다시 열면 개인 모양과 개인 검색어', () => withBoot({}, async (W) => {
    //  개인 검색어를 먼저 남긴다
    await W.click('#btnSearch');
    assert.strictEqual(W.el('sTitle').textContent, '검색');
    await W.type('개인말');
    W.ev("closeModal('#searchModal')"); W.clock.advance(500); await settle();
    //  과제 탭, 목록을 아직 못 읽음
    await W.click('#pcTabProject');
    await W.click('#btnSearch');
    assert.strictEqual(W.el('sInput').value, '', '과제 모드에 개인 검색어가 섞였다');
    assert.ok(/과제 목록을 읽는 중입니다/.test(W.el('sSummary').textContent), W.el('sSummary').textContent);
    W.ev("closeModal('#searchModal')"); W.clock.advance(500); await settle();
    await W.bootstrap(); await W.load([]);
    //  달력에 보이는 과제 0개
    await W.click('#pcView [data-act="selNone"]'); await settle();
    W.ev("PCAL.sel = []; pcRender();"); await settle();
    await W.click('#btnSearch');
    await W.type('회의'); W.clock.advance(300); await settle();
    assert.strictEqual(W.cmds('projectCalendarSearch').length, 0, '과제 0개인데 물었다');
    assert.ok(/달력에 보이는 과제가 없습니다/.test(W.el('sSummary').textContent), W.el('sSummary').textContent);
    W.ev("closeModal('#searchModal')"); W.clock.advance(500); await settle();
    //  개인 탭으로 돌아와 열면 개인 모양과 개인 검색어
    await W.click('#pcTabPersonal');
    await W.click('#btnSearch');
    assert.strictEqual(W.el('sTitle').textContent, '검색');
    assert.ok(!W.el('sTabs').classList.contains('hidden') && W.el('sProjSelect').classList.contains('hidden'), '개인 검색에 과제 모드 모양이 남았다');
    assert.strictEqual(W.el('sInput').value, '개인말', '개인 검색어를 잊었다');
    assert.strictEqual(W.el('sInput').placeholder, '검색할 키워드를 입력하세요 (제목, 메모, 과제명)');
    //  과제 모드의 말도 따로 기억한다
    W.ev("closeModal('#searchModal')"); W.clock.advance(500); await settle();
    await W.click('#pcTabProject'); await W.bootstrap(); await W.load([]);
    await W.click('#btnSearch');
    assert.strictEqual(W.el('sInput').value, '회의', '과제 모드 검색어를 잊었다');
  }));

  test('검색R⑧: 브라우저(호스트 없음)에서는 안내만 하고 묻지 않는다, ⋯ 의 검색도 과제 모드로 연다', () => withBoot({ host: false }, async (W) => {
    await W.click('#pcTabProject');
    W.el('btnSearchFold').click(); await settle(); W.clock.advance(50); await settle();
    assert.ok(!W.el('searchModal').classList.contains('hidden'), '⋯ 의 검색이 창을 열지 않았다');
    assert.strictEqual(W.el('sTitle').textContent, '과제 일정 검색');
    assert.strictEqual(W.el('sSummary').textContent, '과제 일정 검색은 서버에 연결된 위젯에서만 됩니다.');
    await W.type('회의'); W.clock.advance(300); await settle();
    assert.strictEqual(W.posts.filter((p) => p.cmd === 'projectCalendarSearch').length, 0);
  }));

  //  근태 보고 검색(F15): 근태 탭에서 [검색]. 이 앱으로 보낸 일간 보고(메모, 과제별 줄, 옛 보고는 보낸 글)와 주간 보고에서 찾는다(지어낸 글)
  const ATS_DAILY = [
    { date: '2026-11-02', status: 'normal', overtime: 0, content: '보낸 글', sentAt: '2026-11-02T09:00:00Z', memo: '오전 회로 설계 검토\n오후 회의', lines: [{ catUid: null, name: '(예시) 장비 개발', hours: 2, body: '시험 지그 정리' }] },
    { date: '2026-11-10', status: 'normal', overtime: 0, content: '보낸 글', sentAt: '2026-11-10T09:00:00Z', memo: '정리', lines: [{ catUid: null, name: '(예시) 설계 과제', hours: 3, body: '도면 확인' }] },
    { date: '2025-03-04', status: 'normal', overtime: 0, content: '(예시) 장비 개발 설계 문서 정리', sentAt: '2025-03-04T09:00:00Z', memo: null, lines: [] },
    { date: '2026-11-03', status: 'normal', overtime: 0, content: '보낸 글', sentAt: '', memo: '관계없는 글', lines: [] },
  ];
  const ATS_WEEKLY = [
    { periodStart: '2026-11-09', periodEnd: '2026-11-14', subject: '11월 둘째주 주간보고', content: '', endwork: '1. 시제품\n  - 외형 설계 마무리', plan: '', meeting: '', composedAt: '2026-11-14T09:00:00Z', notendwork: null, hours: [{ name: '(예시) 장비 개발', hours: 8 }] },
    { periodStart: '2026-10-26', periodEnd: '2026-10-31', subject: '10월 다섯째주 주간보고', content: '', endwork: '없음', plan: '', meeting: '', composedAt: '', notendwork: null, hours: [{ name: '(예시) 플랫폼 개선', hours: 4 }] },
  ];
  //  나눠 읽기에 답한다: 첫 요청에 rows, 뒤 요청은 빈 회신(두 번 비면 멈춘다)
  async function atsReplyAll(W, cmd, rows) {
    for (let i = 0; i < 6; i++) {
      const p = W.posts.find((x) => x.cmd === cmd && x.reqId && !x.__done);
      if (!p) return;
      await W.replyTo(p, { ok: true, rows: i === 0 ? rows : [] });
    }
  }
  const atsRows = (W) => W.qa('#sResults .s-row').map((r) => [r.dataset.atsk, r.dataset.goto, r.querySelector('.s-badge').textContent]);
  async function atSearchFlow(W) {
    await W.click('#pcTabAttend');
    { const m = W.posts.find((x) => x.cmd === 'reportDailyList' && x.reqId && !x.__done); if (m) await W.replyTo(m, { ok: true, rows: [] }); }   // 근태 달력의 그 달 읽기
    assert.notStrictEqual(W.w.getComputedStyle(W.el('btnSearch')).display, 'none', '근태 탭에서 검색 단추가 숨었다');
    await W.click('#btnSearch');
    assert.ok(!W.el('searchModal').classList.contains('hidden'), '근태 탭의 검색이 창을 열지 않았다');
    assert.deepStrictEqual([W.el('sTitle').textContent, W.el('sTabs').classList.contains('hidden'), W.el('sProjSelect').classList.contains('hidden'), W.el('sInput').placeholder],
      ['보고 검색', true, true, '찾을 말을 입력하세요 (일간 보고, 주간 보고)'], '근태 모드 모양이 아니다');
    const d0 = W.cmds('reportDailyList').filter((p) => !p.__done), w0 = W.cmds('reportWeeklyList').filter((p) => !p.__done);
    assert.ok(d0.length === 1 && d0[0].detail === true && d0[0].to === W.ev('addDays(todayYmd(), 7)') && w0.length === 1, '연 때 일간(detail)과 주간 기록을 읽지 않았다');
    await W.type('설계'); W.clock.advance(200); await settle();
    assert.strictEqual(W.el('sSummary').textContent, '보고 기록을 읽는 중입니다.', '읽는 중 안내가 아니다');
    await atsReplyAll(W, 'reportDailyList', ATS_DAILY);
    await atsReplyAll(W, 'reportWeeklyList', ATS_WEEKLY);
    //  최근 것부터: 11/10 일간(줄의 과제명), 11/9 주간(진행사항), 11/2 일간(메모 줄), 2025-03-04 일간(옛 보고의 보낸 글)
    assert.deepStrictEqual(atsRows(W), [['day', '2026-11-10', '일간'], ['week', '2026-11-09', '주간'], ['day', '2026-11-02', '일간'], ['day', '2025-03-04', '일간']], '결과가 최근 것부터 맞은 보고만이 아니다');
    const memo = W.qa('#sResults .s-row .s-memo').map((m) => m.innerHTML);
    assert.ok(memo[1].startsWith('진행사항: ') && memo[1].includes('외형 <mark>설계</mark> 마무리') && !memo[1].includes('시제품'), '주간 결과가 맞은 칸 이름과 맞은 한 줄(강조)이 아니다: ' + memo[1]);
    assert.ok(memo[2].includes('오전 회로 <mark>설계</mark> 검토') && !memo[2].includes('오후'), '일간 메모 결과가 맞은 한 줄이 아니다: ' + memo[2]);
    assert.ok(memo[0].includes('(예시) <mark>설계</mark> 과제') && memo[3].includes('<mark>설계</mark> 문서'), '줄의 과제명이나 옛 보고 글에서 찾지 못했다');
    assert.ok(W.q('#sResults .s-row .s-title').textContent.startsWith(W.ev("fmtDateK('2026-11-10')")) && W.qa('#sResults .s-row .s-title')[1].textContent.startsWith('11월 둘째주 주간보고, '), '날짜나 주 표시가 다르다');
    assert.ok(/보고 4건/.test(W.el('sSummary').textContent) && /일간 3, 주간 1/.test(W.el('sSummary').textContent), W.el('sSummary').textContent);
    //  과제투입시간 과제명, 대소문자 무시와 없는 말
    await W.type('플랫폼'); W.clock.advance(200); await settle();
    assert.deepStrictEqual(atsRows(W), [['week', '2026-10-26', '주간']], '과제투입시간 과제명에서 찾지 못했다');
    await W.type('없는말'); W.clock.advance(200); await settle();
    assert.ok(/일치하는 보고가 없습니다/.test(W.el('sSummary').textContent) && !W.q('#sResults .s-row'), '없는 말인데 결과가 있다');
    const wide = () => W.cmds('reportDailyList').filter((p) => p.from !== p.to).length, reads = wide();
    //  일간 결과를 누르면 창을 닫고 그날 일간 보고(근태 달력과 같은 atOpen)
    await W.type('설계'); W.clock.advance(200); await settle();
    await W.click('#sResults .s-row[data-goto="2026-11-10"]');
    assert.ok(W.el('searchModal').classList.contains('hidden'), '결과를 눌렀는데 검색 창이 남았다');
    { const p = W.posts.find((x) => x.cmd === 'reportDailyList' && x.reqId && !x.__done && x.from === '2026-11-10'); if (p) await W.replyTo(p, { ok: true, rows: [ATS_DAILY[1]] }); }
    assert.strictEqual(wide(), reads, '누르는 사이 다시 모두 읽었다(연 때 읽은 것을 거른다)');
    const ao = W.last('attendOpen');
    assert.ok(ao && ao.payload.date === '2026-11-10' && ao.payload.kind !== 'week', '그날 일간 보고를 열지 않았다');
    //  주간 결과를 누르면 그 주 주간 보고 편집(awOpen)
    await W.click('#btnSearch');
    await atsReplyAll(W, 'reportDailyList', ATS_DAILY);
    await atsReplyAll(W, 'reportWeeklyList', ATS_WEEKLY);
    assert.strictEqual(W.el('sInput').value, '설계', '근태 모드 검색어를 잊었다');
    await W.click('#sResults .s-row[data-atsk="week"]');
    assert.ok(W.el('searchModal').classList.contains('hidden'));
    const wq = W.posts.find((x) => x.cmd === 'reportWeeklyList' && x.reqId && !x.__done && x.from === '2026-11-09' && x.to === '2026-11-09');
    if (wq) await W.replyTo(wq, { ok: true, rows: [ATS_WEEKLY[0]] });
    const aw = W.last('attendOpen');
    assert.ok(aw && aw.payload.kind === 'week' && aw.payload.mon === '2026-11-09', '그 주 주간 보고 편집을 열지 않았다');
  }
  test('검색R⑨(F15): 근태 탭 검색은 일간 메모, 줄, 옛 보고 글과 주간 칸에서 찾아 최근 것부터, 맞은 한 줄 강조, 누르면 그 보고를 연다', () => withBoot({}, atSearchFlow));
  test('변이R⑨(F15): 결과를 오래된 것부터 늘어놓으면 근태 검색 시험이 잡는다', async () => {
    const bad = mutate(app, "  return out.sort((a, b) => a.key < b.key ? 1 : a.key > b.key ? -1 :", "  return out.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 :");
    await assert.rejects(withBoot({ src: bad }, atSearchFlow), /최근 것부터/);
  });
  test('검색R⑩(F15): 브라우저(호스트 없음) 근태 탭 검색은 결과 없음, 읽지 않는다', () => withBoot({ host: false }, async (W) => {
    await W.click('#pcTabAttend');
    await W.click('#btnSearch');
    assert.strictEqual(W.el('sTitle').textContent, '보고 검색');
    await W.type('설계'); W.clock.advance(200); await settle();
    assert.strictEqual(W.el('sSummary').textContent, '보고 검색은 서버에 연결된 위젯에서만 됩니다.');
    assert.ok(!W.q('#sResults .s-row') && W.q('#sResults .s-empty'), '브라우저인데 결과 줄이 있다');
    assert.strictEqual(W.posts.length, 0, '브라우저인데 호스트에 물었다');
  }));
}
