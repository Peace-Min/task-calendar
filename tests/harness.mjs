// 공용 테스트 하네스 — 의존성 0(Node 내장 모듈만).
// 브라우저 없는 Node에서 앱의 순수 함수 단위테스트 + 폼 채우기 로직 검증을 돕는다.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

// ── 테스트 등록·실행 ────────────────────────────────────────────────
// test(name, fn)으로 등록하고 run()으로 일괄 실행. fn은 sync/async 모두 지원.
// 러너(run-tests.mjs)가 *.test.mjs를 전부 import한 뒤 run()을 한 번 호출하는 구조라
// 모든 테스트가 같은 큐에 모인다. import 순서와 무관하게 동작.
//
// ★ skip 은 '통과'가 아니다 — '판정 없음'이다.
//   옛 판은 의존성(jsdom)이 없을 때 빈 함수를 test() 로 등록해 두었다. 그 결과 218건이
//   등록조차 되지 않은 채 요약은 「pass」1건이 늘고 exit 0 이 나왔다(실측 2026-09-02:
//   jsdom 을 막으면 820 → 602 pass / 0 fail / exit 0). 새 클론·폐쇄망 반입 PC 처럼
//   tests/node_modules 가 없는 곳에서는 그게 상시 상태다 — 게이트가 조용히 거짓말을 했다.
//   그래서 skip 을 별도 종류로 세고, 하나라도 있으면 exit 2(판정 없음)로 끝낸다.
//   loop-*.mjs 가 이미 쓰는 0/1/2 규약과 같은 뜻이다(README「종료코드」).
const _queue = [];

export function test(name, fn) {
  _queue.push({ kind: 'test', name, fn });
}

// skip(name, reason, detail)
//   reason — 집계 키. 짧게(예: 'jsdom 미설치'). 요약에 「사유별」로 묶여 나온다.
//   detail — 그 줄에만 붙는 자유 문구(예: '이 파일의 jsdom 테스트 213건이 세어지지 않음').
export function skip(name, reason, detail) {
  _queue.push({
    kind: 'skip',
    name,
    reason: String(reason || '(사유 없음)'),
    detail: detail ? String(detail) : '',
  });
}
// test.skip(...) 표기도 허용(다른 러너 관례에 익숙한 사람 대비).
test.skip = skip;

// ── 등록 인구조사(census) ────────────────────────────────────────────
//  위 주석의 사고("등록조차 되지 않은 채 exit 0")는 skip 규약으로 한 갈래를 막았다.
//  남은 두 갈래는 skip 조차 남기지 않아 더 조용하다:
//    ① 시험 파일이 통째로 사라진다 — 개명(foo.test.mjs → foo.tests.mjs)·삭제.
//       러너는 *.test.mjs 만 수집하므로 **수집조차 안 되고**, 큐에 아무 흔적이 없다.
//    ② 한 파일이 0건을 등록한다 — 전부 조건 밖으로 밀려나거나 이른 return 이 생긴 경우.
//  둘 다 "pass 가 줄고 fail 은 0" 으로 나타난다. 사람이 총합을 외우고 있지 않으면 못 본다.
//  그래서 러너가 파일별 등록 수를 세고, 아래 두 함수로 계약을 만든다(run-tests.mjs).
export function queuedCount() {
  return _queue.length;
}

// counts = { '파일명': 등록건수 } → 0건인 파일 이름들(정렬). 순수 함수라 단독 시험 대상.
export function filesWithNoTests(counts) {
  const c = counts || {};
  return Object.keys(c).filter((f) => !(c[f] > 0)).sort();
}

// TC_TEST_STRICT=1 — skip 을 fail 로 취급한다(릴리스 게이트가 켜는 스위치).
export function isStrict() {
  return String(process.env.TC_TEST_STRICT || '') === '1';
}

export async function run() {
  const strict = isStrict();
  let pass = 0;
  let fail = 0;
  let skipped = 0;
  const skipReasons = new Map(); // 사유 → 건수

  for (const t of _queue) {
    if (t.kind === 'skip') {
      const line = t.detail ? `${t.name} — ${t.detail}` : t.name;
      skipReasons.set(t.reason, (skipReasons.get(t.reason) || 0) + 1);
      if (strict) {
        // 엄격 모드: 판정 없음도 실패다. 게이트가 '환경 때문에 안 돌았다'를 통과로 읽지 못하게.
        fail++;
        console.log(`  ✗ ${line}`);
        console.log(`      TC_TEST_STRICT=1 — 생략(${t.reason})을 실패로 취급합니다.`);
      } else {
        skipped++;
        console.log(`  ○ ${line}`); // ○ = 판정 없음
      }
      continue;
    }
    try {
      await t.fn();
      pass++;
      console.log(`  ✓ ${t.name}`); // ✓
    } catch (err) {
      fail++;
      console.log(`  ✗ ${t.name}`); // ✗
      const msg = err && err.stack ? err.stack : String(err);
      console.log(msg.split('\n').map((l) => '      ' + l).join('\n'));
    }
  }

  console.log(`\n${pass} pass / ${fail} fail / ${skipped} skip`);
  if (skipped > 0) {
    const parts = [...skipReasons.entries()].map(([r, n]) => `${r}: ${n}`);
    console.log(`  skip ${skipped} — ${parts.join(' · ')}`);
    console.log('  ※ skip 은 통과가 아니다 — 그만큼은 판정하지 않았다(exit 2).');
  }
  if (strict && skipReasons.size > 0) {
    const parts = [...skipReasons.entries()].map(([r, n]) => `${r}: ${n}`);
    console.log(`  strict — 생략 사유별: ${parts.join(' · ')}`);
  }

  // 종료코드: fail>0 → 1(위반) · fail=0 & skip>0 → 2(판정 없음) · 둘 다 0 → 0.
  if (fail > 0) process.exitCode = 1;
  else if (skipped > 0) process.exitCode = 2;

  return { pass, fail, skip: skipped, skipReasons, strict };
}

// assert도 재수출(테스트 파일이 한 곳에서 import하도록 편의 제공).
export { assert };

// ── 선택 의존성 로드 ────────────────────────────────────────────────
// Layer 2(jsdom) 처럼 '없을 수도 있는' 모듈을 부른다. 없으면 null — 던지지 않는다.
// ★ TC_TEST_FORCE_MISSING=jsdom  — 있어도 없는 척한다(게이트 자체를 시험하는 주입구).
//   loop-*.mjs 의 TC_TEST_INJECT_TRUNC / TC_TEST_MUTATE_NOOP 과 같은 관례다.
//   이 스위치가 없으면 "jsdom 없을 때 정말 exit 2 가 나오는가"를 증명할 방법이
//   node_modules 를 지우는 것뿐인데, 그 심링크는 main 워크트리와 공유된 실물이다.
export const SKIP_NO_JSDOM = 'jsdom 미설치';

export async function importOptional(spec) {
  const forced = String(process.env.TC_TEST_FORCE_MISSING || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (forced.includes(spec)) return null;
  try {
    return await import(spec);
  } catch (_) {
    return null; // 미설치
  }
}

// ── jsdom 창의 오늘 고정 ────────────────────────────────────────────
// 앱은 todayYmd() 를 창의 Date 로 센다. 그대로 두면 시험이 돌린 날에 기대어, 월말(다음 날이 다른 달)에만
// 깨지는 시험이 생긴다(2026-11-30). beforeParse(win) 안에서 pinToday(win, 날짜) 를 불러 창의 시계를
// 그 날짜 hms 에서 출발시킨다. 시계는 실제 시간만큼 흐르므로 setTimeout 과 경과 시간 계산은 그대로다.
// 월말과 월초 두 판을 같이 돌려야 하는 시험은 PIN_MONTH_END, PIN_MONTH_START 를 차례로 넘긴다.
export const PIN_MONTH_END = '2026-11-30';     // 월요일, 다음 날이 12월
export const PIN_MONTH_START = '2026-12-01';   // 화요일, 앞날이 11월
export function pinToday(win, ymd, hms = '09:00:00') {
  const RD = win.Date, base = new RD(`${ymd}T${hms}`).getTime(), t0 = RD.now();
  if (Number.isNaN(base)) throw new Error('pinToday: 날짜가 이상하다 ' + ymd);
  const now = () => base + (RD.now() - t0);
  function PD(...a) { if (!new.target) return new RD(now()).toString(); return a.length ? new RD(...a) : new RD(now()); }
  PD.prototype = RD.prototype; PD.now = now; PD.UTC = RD.UTC; PD.parse = RD.parse;
  win.Date = PD;
}

// ── jsdom 부팅 한 곳 ────────────────────────────────────────────────
// 여러 시험 파일이 같은 다섯 줄(JSDOM 만들기 → eval → 창구 호출 → JSON 왕복)을 각자 적어 두고 있었다.
// 사본은 반드시 낡는다 — 한쪽만 runScripts 옵션이 바뀌면 그 파일만 다른 realm 에서 돌게 된다.
//   ★ JSON 왕복이 핵심이다: jsdom 의 Array 는 **다른 realm** 이라, 그대로 돌려주면
//     deepStrictEqual 이 프로토타입 불일치로 늘 실패한다(값은 같은데 판정이 거짓말을 한다).
//   ★ jsdom 은 선택 의존성이라 harness 가 최상위에서 부르지 않는다. 쓰는 파일이
//     useJsdom(await importOptional('jsdom')) 으로 한 번 등록하고 쓴다 —
//     harness 가 스스로 import 하면, jsdom 을 쓰지 않는 시험 파일까지 그 비용을 문다.
let _jsdom = null;
export function useJsdom(mod) { _jsdom = mod || null; return mod; }

// fixture HTML 로 창을 세우고 js 를 심은 뒤, 창구(window[name])를 args 로 부른 결과를 돌려준다.
export function runInJsdom(fixture, js, name = '__probe', ...args) {
  if (!_jsdom) throw new Error('runInJsdom: jsdom 이 등록되지 않았다 — useJsdom(await importOptional("jsdom")) 을 먼저 부른다');
  //  runScripts: outside-only — window 가 실제 realm 으로 선다(없으면 eval 안에서 window 가 미정의다).
  const dom = new _jsdom.JSDOM(fixture, { runScripts: 'outside-only' });
  dom.window.eval(js);
  const fn = dom.window[name];
  if (typeof fn !== 'function') throw new Error(`runInJsdom: window.${name} 창구가 없다 — 판정 불가`);
  return JSON.parse(JSON.stringify(fn(...args)));
}

// 파일 안에서 marker 뒤에 있는 test( 호출 '자리 수'를 정적으로 센다.
// skip 줄에 "얼마나 사라졌는가"의 규모를 붙이기 위한 것 — 정확한 건수가 아니다.
//   · 루프 안에서 등록하는 자리는 1로 세지만 실제로는 여러 건이다(실측: app-context 는
//     정적 124곳 vs 실제 185건).
//   · 부팅 실패 때만 등록하는 조건부 test( 도 1로 센다(정상 부팅이면 0건).
// 주석·문자열 안의 test( 는 제외한다.
export function countTestsBelow(fileUrl, marker) {
  let src;
  try {
    src = readFileSync(new URL(fileUrl), 'utf8');
  } catch (_) {
    return 0;
  }
  const at = src.indexOf(marker);
  if (at < 0) return 0;

  let n = 0;
  let i = at + marker.length;
  const len = src.length;
  while (i < len) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); continue; }
    if (c === '/' && src[i + 1] === '/') { i = skipLineComment(src, i); continue; }
    if (c === '/' && src[i + 1] === '*') { i = skipBlockComment(src, i); continue; }
    // 식별자 경계에서 시작하는 test( 만 센다(latest( · .test( 제외).
    if (c === 't' && src.startsWith('test', i) && !/[.\w$]/.test(src[i - 1] || '')) {
      const rest = src.slice(i + 4);
      const m = /^\s*\(/.exec(rest);
      if (m) { n++; i += 4 + m[0].length; continue; }
    }
    i++;
  }
  return n;
}

// ── 줄끝 맞춤 ───────────────────────────────────────────────────────
// 저장소의 텍스트 파일은 전부 LF 로 들어 있지만, core.autocrlf=true 에서 git checkout, 병합, 새 워크트리를
// 거치면 작업 사본이 CRLF 가 된다. 코드는 같은데 '...;\n' 처럼 정확한 글자로 대조하는 앵커와 변이만
// 대상을 못 찾아 실패한다(2026-10-22 실측: 전부 CRLF 인 사본에서 strict 206건 실패, LF 사본에서 0건).
// 그래서 저장소 소스는 이 함수로 읽어 CRLF 를 LF 로 맞춘다. 앵커와 정규식은 LF 기준으로 쓴다.
//   ★ 예외: \r\r\n 이 든 파일(widget/MainWindow.xaml.cs, git 이 -text 로 보는 파일)은 git 이 줄끝을
//     건드리지 않아 바이트가 늘 같고, 시험도 그 바이트(\r\r\n)를 앵커로 쓴다. 그런 파일은 원문 그대로 둔다.
//     \r\n 만 \n 으로 바꿔도 \r\r\n 이 \r\n 이 되어 기존 앵커가 깨지기 때문이다.
export function toLf(text) {
  return text.includes('\r\r\n') ? text : text.replace(/\r\n/g, '\n');
}

// 저장소 텍스트 소스를 줄끝을 맞춰 읽는다(readFileSync(path, 'utf8') 자리에 쓴다).
// 시험이 만든 임시 출력처럼 제품이 낸 줄끝 자체를 봐야 하는 파일에는 쓰지 않는다.
export function readText(path) {
  return toLf(readFileSync(path, 'utf8'));
}

// ── 앱 소스 로드 ────────────────────────────────────────────────────
// 앱은 화면별 문서와 그것이 읽는 web/ 아래 파일로 나뉘어 있다(docs/WEB-SPLIT.md 단계 A, B, C, D).
//   메인 화면  task-calendar-prototype.html → web/winmark.js, web/ 의 core, base, cal, attend, peer, main(.css, .js)
//   관리 창    web/admin.html               → winmark.js, core.css, admin.css, core.js, admin.js (web/ 안 상대 경로)
// 바깥 파일을 넣는 규칙은 아래 둘뿐이고, 위젯의 메인 폴백(MainWindow.InlineWebAssets)도 같은 규칙이다
// (tests/web-split.test.mjs 가 C# 쪽 정규식을 그대로 가져와 메인 문서의 결과와 같은지 본다).
//   <link rel="stylesheet" href="X">  자리에  <style>\n + X 내용 + </style>
//   <script src="X"></script>        자리에  <script>\n + X 내용 + </script>
// 넣는 순서는 html 에 적힌 순서 그대로다(창마다 순서를 정하는 곳은 그 html 하나).
export const APP_HTML_FILE = 'task-calendar-prototype.html';
export const WEB_LINK_RE = /<link rel="stylesheet" href="(web\/[^"]+)">/g;
export const WEB_SCRIPT_RE = /<script src="(web\/[^"]+)"><\/script>/g;
// html 의 web/ 참조를 read(상대 경로) 로 읽은 글로 바꿔 넣는다(메인 html 전용, C# 폴백과 같은 식).
// 함수로 바꿔 넣으므로 내용의 $ 가 치환 기호로 읽히지 않는다.
export function inlineWebAssets(html, read) {
  return html
    .replace(WEB_LINK_RE, (_, rel) => '<style>\n' + read(rel) + '</style>')
    .replace(WEB_SCRIPT_RE, (_, rel) => '<script>\n' + read(rel) + '</script>');
}
// 메인 html 이 가리키는 web/ 파일의 상대 경로(적힌 순서).
export function appWebFiles(html) {
  const out = [];
  for (const re of [WEB_LINK_RE, WEB_SCRIPT_RE]) for (const m of html.matchAll(re)) out.push({ at: m.index, rel: m[1] });
  return out.sort((x, y) => x.at - y.at).map((x) => x.rel);
}

// 화면별 문서. dir 은 그 html 이 있는 폴더(저장소 기준)다. 위젯은 둘 다 https://tcapp.local/ 아래 같은 배치로 연다.
export const PAGES = {
  main: { html: APP_HTML_FILE, dir: '', url: 'https://tcapp.local/index.html' },
  admin: { html: 'web/admin.html', dir: 'web/', url: 'https://tcapp.local/web/admin.html?win=admin' },
  //  단계 D(docs/WEB-SPLIT.md 3.D): 열람 창 껍데기와 그 안 프레임. 프레임 주소는 열람 창 문서 기준 상대 주소(peerframe.html?peer=1)다
  peer: { html: 'web/peer.html', dir: 'web/', url: 'https://tcapp.local/web/peer.html?peerwin=1' },
  peerframe: { html: 'web/peerframe.html', dir: 'web/', url: 'https://tcapp.local/web/peerframe.html?peer=1' },
  attend: { html: 'web/attend.html', dir: 'web/', url: 'https://tcapp.local/web/attend.html?win=attend' },
};
const PAGE_LINK_RE = /<link rel="stylesheet" href="([^":]+)">/g;
const PAGE_SCRIPT_RE = /<script src="([^":]+)"><\/script>/g;
function pageOf(page) {
  const p = PAGES[page];
  if (!p) throw new Error(`알 수 없는 화면: ${page} (${Object.keys(PAGES).join(', ')} 중 하나)`);
  return p;
}
const repoRoot = () => new URL('../', import.meta.url);
const readRepo = (rel) => readText(new URL(rel, repoRoot()));
// 화면 html 의 바깥 참조(저장소 기준 경로, 적힌 순서). 같은 html 의 link, script 모두.
export function pageFiles(page, html = readRepo(pageOf(page).html)) {
  const { dir } = pageOf(page), out = [];
  for (const re of [PAGE_LINK_RE, PAGE_SCRIPT_RE]) for (const m of html.matchAll(re)) out.push({ at: m.index, rel: dir + m[1] });
  return out.sort((x, y) => x.at - y.at).map((x) => x.rel);
}
// 화면 html 의 바깥 참조를 그 내용으로 바꿔 넣는다(read 는 저장소 기준 경로를 받는다).
export function inlinePageAssets(html, read, dir = '') {
  return html
    .replace(PAGE_LINK_RE, (_, rel) => '<style>\n' + read(dir + rel) + '</style>')
    .replace(PAGE_SCRIPT_RE, (_, rel) => '<script>\n' + read(dir + rel) + '</script>');
}
// 그 창이 실제로 읽는 파일만 합친 문서(위젯이 그 창에 여는 것과 같은 내용). page: PAGES 의 열쇠(main, admin, peer, peerframe 등).
export function loadPageSource(page) {
  const { html, dir } = pageOf(page);
  return inlinePageAssets(readRepo(html), readRepo, dir);
}

// ── 모든 화면을 한 문서로(loadAppSource) ─────────────────────────────
// 시험 다수가 이 글을 '<style>' 하나, '<script>' 하나로 잘라 쓰고, 메인 주소로 띄워 관리 함수를 부르거나
// 같은 글을 ?win=admin 으로 띄운다(단계 B 셋째 걸음에서 관리 창 문서로 옮긴다). 그래서 이 문서는 가르기 전 한 파일과 같은 모양이다.
//   head  메인 html 의 head. 스타일 참조 자리에 <style> 하나(메인 html 의 스타일들을 읽는 순서대로 다음 관리 창 문서에만 있는 스타일),
//         창 구분 스크립트(web/winmark.js) 자리에 <script id="tcWinMark"> 하나.
//   body  메인 html 의 본문. '관리 창 요소 묶음 N 자리' 주석 줄을 관리 창 문서의 '관리 창 요소 묶음 N' 글(다음 묶음 표시나
//         같은 글 요소 표시 ADMIN_SHARED_MARK 앞까지)로 바꾼다. 묶음은 가르기 전 자리 그대로라 본문은 가르기 전 한 파일의 본문과 같다
//         (쌓임 순서와 마크업 잘라 보기가 그대로다). 확인 창 같은 같은 글 요소는 메인 html 에 이미 있다.
//   script <script> 하나: core.js, base.js, cal.js, attend.js, peer.js(단계 C 에서 main.js 에서 가른 것, 메인 창이 읽는 순서),
//         main.js 의 부팅 구역 앞, admin.js 의 부팅 구역 앞, 부팅 구역 둘, main.js 의 부팅 구역 뒤.
//         admin.js 를 main.js 부팅 앞에 넣는 것은 부팅(bind 가 bindAdmin 까지 부른다)이 관리 쪽 const 를 초기화 전에 읽지 않게 하려는 것이다
//         (가르기 전 한 파일에서도 관리 쪽 선언은 부팅보다 앞에 있었다). 각 파일 안 순서는 그대로다.
//         부팅 구역은 한 창 몫만 돈다: main.js 의 부팅 구역('/* ---------- 시작 ---------- */' 줄부터 'dayInstall();' 줄까지)은
//         if(!ADMINWIN){ } 로, admin.js 의 부팅 구역('/* ---------- 시작(관리 창) ---------- */' 줄부터 끝)은 if(ADMINWIN){ } 로 감싼다.
//         그래서 ?win=admin 으로 띄우면 관리 창 문서와 같은 부팅을 하고, 그 밖의 주소는 메인 문서와 같은 부팅을 한다.
export const WINMARK_FILE = 'web/winmark.js';
export const ADMIN_SLOT_RE = /<!-- 관리 창 요소 묶음 (\d+) 자리\([^\n]*-->\n/g;
export const ADMIN_GROUP_RE = /<!-- 관리 창 요소 묶음 (\d+) -->\n/g;
export const ADMIN_SHARED_MARK = '<!-- ===== 여기부터는 메인 html(task-calendar-prototype.html)에도 같은 글로 있는 요소다';
export const MAIN_BOOT_START = '/* ---------- 시작 ---------- */\n';
export const MAIN_BOOT_END = '\ndayInstall();\n';
export const ADMIN_BOOT_START = '/* ---------- 시작(관리 창) ---------- */\n';
function onlyOnce(text, needle, what) {
  const at = text.indexOf(needle);
  if (at < 0 || at !== text.lastIndexOf(needle)) throw new Error(`loadAppSource: ${what} 를 한 곳에서 찾지 못함`);
  return at;
}
// 관리 창 문서 본문의 관리 요소 묶음들: { N: 글 }. 묶음 글은 표시 줄 다음부터 다음 묶음 표시나 같은 글 요소 표시 앞까지다.
export function adminGroups(adminHtml) {
  const end = onlyOnce(adminHtml, ADMIN_SHARED_MARK, 'admin.html 의 같은 글 요소 표시');
  const marks = [...adminHtml.matchAll(ADMIN_GROUP_RE)].filter((m) => m.index < end);
  if (!marks.length) throw new Error('loadAppSource: admin.html 에 관리 창 요소 묶음 표시가 없다');
  const out = {};
  marks.forEach((m, i) => {
    if (out[m[1]] !== undefined) throw new Error(`loadAppSource: admin.html 의 묶음 ${m[1]} 표시가 둘이다`);
    out[m[1]] = adminHtml.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : end);
  });
  return out;
}
// 부팅 구역의 [시작, 끝). 구역 안에 최상위 선언이 있으면 감싸면 뜻이 바뀌므로 던진다.
function bootRange(js, start, end, what) {
  const a = onlyOnce(js, start, what + ' 부팅 구역 시작');
  const b = end ? onlyOnce(js, end, what + ' 부팅 구역 끝') + end.length : js.length;
  if (b <= a) throw new Error(`loadAppSource: ${what} 부팅 구역이 거꾸로다`);
  if (/^(?:async\s+)?(?:function|const|let|var|class)\b/m.test(js.slice(a, b))) throw new Error(`loadAppSource: ${what} 부팅 구역에 최상위 선언이 있다`);
  return [a, b];
}
const wrapIf = (cond, body) => 'if(' + cond + '){\n' + body + '}\n';
//  메인 창이 읽는 스크립트와 스타일(읽는 순서). main 은 단계 C 에서 base, cal, attend, peer, main 으로 갈랐다(docs/WEB-SPLIT.md 3.C).
export const MAIN_PARTS = ['base', 'cal', 'attend', 'peer', 'main'];
export const MAIN_PAGE_FILES = ['web/core.css', ...MAIN_PARTS.map((f) => 'web/' + f + '.css'), WINMARK_FILE, 'web/core.js', ...MAIN_PARTS.map((f) => 'web/' + f + '.js')];
export const ADMIN_PAGE_FILES = ['web/core.css', 'web/admin.css', WINMARK_FILE, 'web/core.js', 'web/admin.js'];
export function buildAppSource(read) {
  const mainHtml = read(PAGES.main.html), adminHtml = read(PAGES.admin.html);
  const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  if (!same(pageFiles('main', mainHtml), MAIN_PAGE_FILES) || !same(pageFiles('admin', adminHtml), ADMIN_PAGE_FILES))
    throw new Error('loadAppSource: 화면 html 이 읽는 파일이 합치는 규칙이 아는 목록과 다르다(MAIN_PAGE_FILES, ADMIN_PAGE_FILES 를 같이 고친다)');
  const core = read('web/core.js'), main = read('web/main.js'), admin = read('web/admin.js');
  const mainParts = MAIN_PARTS.slice(0, -1).map((f) => read('web/' + f + '.js')).join('');
  const [ma, mb] = bootRange(main, MAIN_BOOT_START, MAIN_BOOT_END, 'main.js');
  const [aa] = bootRange(admin, ADMIN_BOOT_START, '', 'admin.js');
  const script = core + mainParts + main.slice(0, ma) + admin.slice(0, aa)
    + wrapIf('!ADMINWIN', main.slice(ma, mb)) + wrapIf('ADMINWIN', admin.slice(aa)) + main.slice(mb);
  const css = ['web/core.css', ...MAIN_PARTS.map((f) => 'web/' + f + '.css'), 'web/admin.css'].map(read).join('');
  let doc = mainHtml;
  let first = true;
  doc = doc.replace(PAGE_LINK_RE, () => { if (!first) return '\u0000'; first = false; return '<style>\n' + css + '</style>'; });
  doc = doc.replace(/\u0000\n?/g, '');
  doc = doc.replace('<script src="' + WINMARK_FILE + '"></script>', () => '<script id="tcWinMark">\n' + read(WINMARK_FILE) + '</script>');
  first = true;
  doc = doc.replace(PAGE_SCRIPT_RE, () => { if (!first) return '\u0000'; first = false; return '<script>\n' + script + '</script>'; });
  doc = doc.replace(/\u0000\n?/g, '');
  const groups = adminGroups(adminHtml), used = new Set();
  doc = doc.replace(ADMIN_SLOT_RE, (_, n) => {
    if (groups[n] === undefined || used.has(n)) throw new Error(`loadAppSource: 메인 html 의 관리 요소 묶음 ${n} 자리에 맞는 admin.html 묶음이 없다(또는 자리가 둘이다)`);
    used.add(n);
    return groups[n];
  });
  const left = Object.keys(groups).filter((n) => !used.has(n));
  if (left.length) throw new Error(`loadAppSource: admin.html 의 관리 요소 묶음 ${left.join(', ')} 의 자리가 메인 html 에 없다`);
  return doc;
}
// 모든 화면의 소스를 합친 한 문서(줄끝은 LF 로 맞춘다). 창별 실제 문서는 loadPageSource.
export function loadAppSource() {
  return buildAppSource(readRepo);
}

// ── 관리 창과 메인 창을 함께 띄우는 시험의 글 한 쌍(단계 B) ──────────────
// 관리 창 주소(?win=admin)로 띄울 때는 관리 창이 실제로 여는 문서(loadPageSource('admin')), 그 밖의 주소는 메인 창 문서(loadPageSource('main'))를 쓴다(셋째 걸음).
//   pagePair()            { main: 메인 창 문서, admin: 관리 창 문서 }
//   pickPageSrc(src, url) src 가 쌍이면 url 에 맞는 쪽을, 글이면 그대로 돌려준다
//   mutatePair(pair, from, to)  from 이 들어 있는 쪽마다 바꾼다. 어느 쪽에도 없거나 한 글에 여러 곳이면 실패(변이가 아무것도 안 바꾼 채 통과하지 않게)
export function pagePair() { return { main: loadPageSource('main'), admin: loadPageSource('admin') }; }
export function pickPageSrc(src, url) {
  if (typeof src === 'string') return src;
  return /[?&]win=admin(&|$)/.test(String(url || '')) ? src.admin : src.main;
}
export function mutatePair(pair, from, to) {
  let hit = 0;
  const one = (s) => {
    if (typeof from === 'string' && s.indexOf(from) !== s.lastIndexOf(from)) assert.fail(`변이 앵커가 한 글에 여러 곳 있다: ${from.slice(0, 80)}`);
    const t = s.replace(from, to); if (t !== s) hit++; return t;
  };
  const out = { main: one(pair.main), admin: one(pair.admin) };
  assert.ok(hit > 0, `변이 앵커를 어느 글에서도 찾지 못했다: ${String(from).slice(0, 80)}`);
  return out;
}

// ── 공용 달력(docs/CALENDAR-COMMON.md) ────────────────────────────────
// 웹의 공용 달력 구간('/* ---------- 공용 달력' ~ '/* ---------- /공용 달력')을 그대로 떼어 준다.
//   주 계산을 시험하는 파일이 앱과 같은 글자의 CAL_DOW, calRowWeek, calViewWeek, calReportPeriod, calMonthGrid, calWeekTitle 을 갖게 한다.
//   ymd, parseYmd, addDays, diffDays, holidayOn 은 호출하는 쪽이 먼저 준다(holidayOn 은 calTone, calAria 를 부를 때만 쓴다).
//   단계 B(docs/WEB-SPLIT.md)에서 이 구간은 두 조각이 되었다. 머리('/* ---------- 공용 달력' 주석과 CAL_DOW 줄)는 web/core.js 에
//   (관리 창도 쓰는 날짜 표시가 CAL_DOW 를 읽는다), 나머지('const CAL_ORD = ' 부터 '/* ---------- /공용 달력' 줄)는 web/base.js 에 있다(단계 C).
//   calCommonRanges 가 두 조각의 [시작, 끝)을 주고, extractCalCommon 은 두 조각을 줄바꿈 하나로 이어 준다(한 파일이던 때와 같은 글).
export function calCommonRanges(source) {
  const a = source.indexOf('/* ---------- 공용 달력');
  const dow = a < 0 ? -1 : source.indexOf('\nconst CAL_DOW = ', a);
  const c = source.indexOf('\nconst CAL_ORD = ');
  const b = c < 0 ? -1 : source.indexOf('/* ---------- /공용 달력', c);
  if (a < 0 || dow < 0 || c < 0 || b < 0) throw new Error('extractCalCommon: 공용 달력 구간(머리와 CAL_DOW, CAL_ORD 부터 끝 표시)을 찾지 못함');
  const headEnd = source.indexOf('\n', dow + 1), end = source.indexOf('\n', b);
  return [[a, headEnd], [c + 1, end < 0 ? source.length : end]];
}
export function extractCalCommon(source) {
  return calCommonRanges(source).map(([x, y]) => source.slice(x, y)).join('\n');
}

// ── 코드값 고정 번호 머리(CODE-TABLE-IDS §3) ─────────────────────────
// 웹의 `const CODE_ID = ` 부터 `function sectionColor(` 줄까지를 그대로 떼어 준다.
//   함수만 떼어 심는 시험이 번호 판정(CODE_ID, codeIdOf, DB_SECTION_COLORS, sectionColor)을 앱과 같은 글자로
//   갖게 한다(대역을 손으로 적으면 앱과 갈린다). 코드 행 보호 표(CODE_PROTECT_WHY, codeProtectedWhy)는 2026-10-26 에 지웠다.
export function extractCodeIdsBlock(source) {
  const a = source.indexOf('const CODE_ID = ');
  const b = a < 0 ? -1 : source.indexOf('function sectionColor(', a);
  if (a < 0 || b < 0) throw new Error('extractCodeIdsBlock: CODE_ID 머리(CODE_ID ~ sectionColor)를 찾지 못함');
  const e = source.indexOf('\n', b);
  return source.slice(a, e < 0 ? source.length : e);
}

// 최상위 `const NAME = {` 표 하나를 닫는 `\n};` 까지 잘라 돌려준다(예: AH_ITEMS, AH_OPEN). 못 찾으면 에러.
export function extractConstTable(source, name) {
  const a = source.indexOf('\nconst ' + name + ' = {');
  const b = a < 0 ? -1 : source.indexOf('\n};', a);
  if (a < 0 || b < 0) throw new Error(`extractConstTable: '${name}' 표를 찾지 못함`);
  return source.slice(a + 1, b + 3);
}
// bind() 와 그것이 부르는 묶음(bindHead, bindMainFirst, bindCal, bindMain, bindPeer, bindAdmin, bindTail)을 이어 붙인 글.
// 단계 B 첫 걸음(docs/WEB-SPLIT.md 3.B)에서 bind 의 몸을 화면별 묶음으로 나눴고, 단계 C(3.C)에서 bindMain 의 달력 몫(bindCal),
// 열람 창 몫(bindPeer), 앞 몫(bindMainFirst)을 뗐다. 배선이 "bind 안에 있다"를 보는 시험은 이 글을 본다.
export const BIND_PARTS = ['bind', 'bindHead', 'bindMainFirst', 'bindCal', 'bindMain', 'bindPeer', 'bindAdmin', 'bindTail'];
export function extractBindAll(source) {
  return BIND_PARTS.map((n) => extractFunction(source, n)).join('\n');
}

// ── 함수 추출 ───────────────────────────────────────────────────────
// 소스 문자열에서 `function fnName(...){...}` 선언을 중괄호 짝을 맞춰 잘라 문자열로 반환.
// 문자열/템플릿 리터럴('...' "..." `...`) 내부의 중괄호는 카운트에서 제외해 오탐 방지.
// 라인 주석(//)·블록 주석(/* */) 안의 중괄호도 무시. 못 찾으면 에러 throw.
export function extractFunction(source, fnName) {
  // `function fnName` 뒤에 여는 괄호가 오는 선언을 찾는다(공백 허용).
  const re = new RegExp('function\\s+' + escapeRe(fnName) + '\\s*\\(');
  const m = re.exec(source);
  if (!m) throw new Error(`extractFunction: '${fnName}' 선언을 찾지 못함`);

  const start = m.index;
  // 선언부의 여는 중괄호 '{' 위치를 찾는다(파라미터 목록의 괄호 이후 첫 '{').
  let i = start;
  const len = source.length;
  // 함수 body 시작 '{' 탐색 — 리터럴/주석은 건너뛰며 진행.
  let bodyOpen = -1;
  while (i < len) {
    const c = source[i];
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(source, i);
      continue;
    }
    if (c === '/' && source[i + 1] === '/') {
      i = skipLineComment(source, i);
      continue;
    }
    if (c === '/' && source[i + 1] === '*') {
      i = skipBlockComment(source, i);
      continue;
    }
    if (c === '{') { bodyOpen = i; break; }
    i++;
  }
  if (bodyOpen < 0) throw new Error(`extractFunction: '${fnName}' body의 '{'를 찾지 못함`);

  // 중괄호 균형 카운트 — 리터럴/주석 내부는 제외.
  let depth = 0;
  let j = bodyOpen;
  while (j < len) {
    const c = source[j];
    if (c === "'" || c === '"' || c === '`') {
      j = skipString(source, j);
      continue;
    }
    if (c === '/' && source[j + 1] === '/') {
      j = skipLineComment(source, j);
      continue;
    }
    if (c === '/' && source[j + 1] === '*') {
      j = skipBlockComment(source, j);
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return source.slice(start, j + 1);
    }
    j++;
  }
  throw new Error(`extractFunction: '${fnName}' 중괄호 짝이 맞지 않음(닫힘 없음)`);
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── C# 소스 오려내기 ────────────────────────────────────────────────
// 호스트(widget/*.cs)의 계약을 형태로 보는 시험들이 같은 슬라이서를 각자 안고 있었다. 사본은 반드시
// 낡는다 — 한쪽만 문자열 이스케이프나 식(=>) 본문 처리를 고치면 나머지는 그대로 오탐을 안고 통과한다.
// 그래서 정본을 여기 둔다.
//   ★ **C# 멤버 슬라이서(멤버를 자르는 기계)의 사본은 이제 없다**(2026-09-18). 그 전 목록은 admin-auth ·
//     code-tables · user-login · user-info · schema-integrity 다섯이었고, 옮긴 것은 user-admin ·
//     trash-host 둘뿐이었다. 지금은 C# 멤버를 잘라 보는 파일이 **전부** 여기 셋(stripCsComments ·
//     extractCsMember · listCsMembers)을 가져다 쓴다.
//
//   ★ 그래도 **주석 제거기(stripComments)는 아직 몇 군데 자기 것을 쓴다.** 사실대로 적어 둔다 —
//     여기 적힌 것이 사실이 아니게 되는 순간, 이 주석도 사본과 똑같이 낡은 것이 되기 때문이다:
//       · user-info · user-login · db-conn-info — **백틱(`)까지 아는 JS 겸용**이다. 같은 파일이 앱의
//         HTML/JS 소스(템플릿 리터럴이 있다)에도 그걸 쓰기 때문에, C# 전용인 여기 정본으로 그대로
//         바꾸면 템플릿 리터럴 안의 // 를 주석으로 읽는다. 옮기려면 정본에 JS 갈래를 먼저 만들어야 한다.
//       · netcus-dialog — C# 전용이라 정본과 사실상 같은 기계다. 옮길 수 있지만 그 파일은 이번
//         정리(2026-09-18)의 범위 밖이었다. 다음에 그 파일을 손댈 때 함께 없앨 것.
//       · xml-retirement — 줄 단위 정규식이고 HTML 주석(<!-- -->)까지 지운다. 다른 기계다.
//       · schema-integrity 의 **stripSql** — C# 이 아니라 SQL 주석(--)을 걷는다. 뜻 자체가 다르다(옮기면 안 된다).
//       · code-tables 의 **csMember** — 스캐너 사본이 아니라 얇은 감싸개다. 본체는 extractCsMember 에
//         맡기고, 그 파일만의 조건(시그니처가 유일해야 한다)을 하나 더 얹는다.
//
// 주석 제거(문자열 리터럴은 보존) — "왜 안 하는지"를 적어 둔 **주석이** 계약을 통과시키면 안 된다.
const _CS_BS = String.fromCharCode(92);
export function stripCsComments(s) {
  const src = String(s == null ? '' : s);
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const j = _csCloseQuote(src, i) + 1;   // 닫는 따옴표 **다음**까지 그대로 옮긴다(축자 문자열도 이 헬퍼가 안다)
      out += src.slice(i, j); i = j; continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return out;
}

// 문자열 리터럴 시작 위치 i(따옴표)에서 **닫는 따옴표의 위치**를 돌려준다(백슬래시 이스케이프 처리).
//   ★ C# 용이다 — 이 파일의 **세 곳**이 같은 규칙을 쓴다(stripCsComments · 중괄호 본문 · 식(=>) 본문).
//     자바스크립트용 skipString 과 반환 규약이 다르니 섞지 말 것.
//   ★ 축자 문자열(@"...")은 규칙이 **다르다**(2026-09-11 적대 검토 R3-W3): 백슬래시는 평범한 글자이고,
//     따옴표는 "" 로 겹쳐 적는다. 옛 판은 @"C:\" 같은 경로에서 마지막 \" 를 이스케이프로 읽어 문자열이
//     끝난 줄 모르고 그 뒤를 통째로 삼켰다 — 주석 제거가 코드를 먹고, 멤버 슬라이스가 옆 멤버를 먹는다.
function _csCloseQuote(code, i) {
  const q = code[i];
  if (q === '"' && code[i - 1] === '@') {   // @"..." · $@"..." — 겹따옴표만이 이스케이프다
    let j = i + 1;
    while (j < code.length) {
      if (code[j] !== '"') { j++; continue; }
      if (code[j + 1] === '"') { j += 2; continue; }   // "" = 따옴표 한 글자(끝이 아니다)
      break;
    }
    return j;
  }
  let j = i + 1;
  while (j < code.length) {
    if (code[j] === _CS_BS) { j += 2; continue; }
    if (code[j] === q) break;
    j++;
  }
  return j;
}

// 선언 머리인가 — sig 부터 본문 시작(delim: '{' 또는 '=>')까지가 **선언의 머리 모양**인지 본다.
//   ★ 선언 머리는 본문 앞에서 괄호(파라미터 목록)가 닫히고, 문을 끝내는 ';' 가 없다.
//     호출 자리(`await SaveUserAsync(id, x);` · `if (Foo(x)) {`)는 둘 중 하나를 어긴다.
function _csIsDeclHead(code, s, delim) {
  let depth = 0;
  for (let k = s; k < delim; k++) {
    const c = code[k];
    if (c === '"' || c === "'") { k = _csCloseQuote(code, k); continue; }
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') { depth -= 1; if (depth < 0) return false; }
    else if (c === ';' && depth === 0) return false;   // 문이 먼저 끝났다 = 선언이 아니다
  }
  return depth === 0;
}

// C# 멤버 본문 슬라이스 — 시그니처 조각부터 중괄호 짝이 맞는 곳까지(주석 제거본 기준).
//   ★ 못 찾으면 던진다. '판정 불가'는 통과가 아니다.
//   ★ 식(=>) 본문 멤버는 중괄호가 없다 — 옛 판은 그때 **다음 멤버의 여는 중괄호**를 자기 것으로 잡아
//     남의 본문까지 통째로 삼켰다(2026-09-11 적대 검토 R2-W5). 그 슬라이스로 "이 멤버가 X 를 부른다"를
//     보면, 실제로 부르는 것은 옆 멤버인데 초록이 뜬다. 그래서 '=>' 가 '{' 보다 먼저면 ';' 까지만 자른다.
export function extractCsMember(source, sig) {
  const code = stripCsComments(source);
  const s = code.indexOf(sig);
  if (s < 0) throw new Error(`extractCsMember: C# 멤버를 찾지 못함: ${sig}`);
  const open = code.indexOf('{', s);
  const arrow = code.indexOf('=>', s);
  //  ★ indexOf 는 **선언과 호출을 구별하지 못한다**(2026-09-11 적대 검토 R3-W3). 같은 이름이 본문에서
  //    먼저 불리면 그 호출 자리부터 잘라 **남의 본문**을 이 멤버의 것으로 내놓는다 — 계약은 엉뚱한 코드를
  //    보고 초록을 낸다. 선언이 아니면 던진다: '판정 불가'는 통과가 아니다.
  const delim = (arrow >= 0 && (open < 0 || arrow < open)) ? arrow : open;
  if (delim < 0) throw new Error(`extractCsMember: ${sig} 뒤에 본문('{' 도 '=>' 도)이 없다 — 판정 불가`);
  if (!_csIsDeclHead(code, s, delim)) {
    throw new Error(`extractCsMember: '${sig}' 가 선언이 아니라 호출 자리에 걸렸다 — 판정 불가`);
  }
  if (arrow >= 0 && (open < 0 || arrow < open)) {
    //  식 본문의 끝은 문장의 ';' 다 — 문자열 리터럴 안의 ';' 는 세지 않는다.
    //   ★ **깊이도 센다**(2026-09-11 적대 검토 R3-W3). 식 본문 안에 문(statement) 람다가 들어가면
    //     (=> Dispatcher.Invoke(() => { a; b; });) 그 안의 ';' 가 먼저 걸려 멤버가 조용히 잘린다 —
    //     잘린 뒤를 보는 계약은 '그 호출이 없다'고 읽어 거짓 초록(또는 거짓 실패)을 낸다.
    let depth = 0;
    for (let k = arrow; k < code.length; k++) {
      const c = code[k];
      if (c === '"' || c === "'") { k = _csCloseQuote(code, k); continue; }
      if (c === '(' || c === '{' || c === '[') { depth++; continue; }
      if (c === ')' || c === '}' || c === ']') { depth -= 1; continue; }
      if (c === ';' && depth === 0) {
        const body = code.slice(s, k + 1);
        //  ★ 시그니처보다도 짧은 본문은 본문이 아니다 — 호출 자리에 걸렸을 때의 증상이다(판정 불가).
        if (body.length < sig.length + 3) {
          throw new Error(`extractCsMember: '${sig}' 의 식(=>) 본문이 시그니처보다도 짧다(호출 자리에 걸렸다) — 판정 불가`);
        }
        return body;
      }
    }
    throw new Error(`extractCsMember: ${sig} 의 식(=>) 본문을 닫는 ';' 를 찾지 못했다`);
  }
  if (open <= s) throw new Error(`extractCsMember: ${sig} 의 여는 중괄호를 찾지 못함`);
  let depth = 0;
  for (let k = open; k < code.length; k++) {
    const c = code[k];
    if (c === '"' || c === "'") { k = _csCloseQuote(code, k); continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth -= 1; if (depth === 0) return code.slice(s, k + 1); }
  }
  throw new Error(`extractCsMember: ${sig} 의 중괄호 짝이 맞지 않는다`);
}

// 클래스 멤버를 **전부** {name, body} 로 훑는다 — 이름을 미리 알 필요가 없다.
//   ★ extractCsMember 가 '아는 이름 하나' 를 자르는 도구라면, 이쪽은 '새 이름으로 들어온 멤버' 를 잡기
//     위한 도구다. 이름 목록으로 고르는 검사는 새 이름이 그대로 빠져나간다(admin-auth 의 '관문 밖 쓰기 API'
//     감시가 그 자리다). 그래서 선언을 전부 훑고, 고르는 일은 부르는 쪽이 한다.
//   ★ 멤버 머리의 정의: **8칸 들여쓰기 + 접근 한정자**로 시작하는 줄(이 저장소 widget/*.cs 의 관례).
//     본문이 없는 멤버(필드·자동 프로퍼티처럼 ';' 로 끝나는 것)도 그 문장까지 담아 돌려준다.
//   ★ 문자열 판별은 extractCsMember 와 **같은 기계**(_csCloseQuote)를 쓴다 — 축자 문자열(@"...\\")을
//     모르는 사본이 여기 하나 더 생기면, 그 사본만 조용히 옆 멤버를 삼킨다.
export function listCsMembers(source) {
  const code = stripCsComments(source);
  const re = /\n {8}(?:public|private|internal|protected)\b[^\n]*/g;
  const starts = [];
  let m;
  while ((m = re.exec(code)) !== null) starts.push(m.index + 1);
  const out = [];
  for (const s of starts) {
    const head = code.slice(s, code.indexOf('\n', s) + 1);
    const nm = /(\w+)\s*\(/.exec(head);
    const name = nm ? nm[1] : '(멤버)';
    let open = -1, semi = -1;
    for (let k = s; k < code.length; k++) {
      const c = code[k];
      if (c === '"' || c === "'") { k = _csCloseQuote(code, k); continue; }
      if (c === '{') { open = k; break; }
      if (c === ';') { semi = k; break; }
    }
    if (open < 0) { out.push({ name, body: code.slice(s, semi < 0 ? s : semi + 1) }); continue; }
    let depth = 0, end = -1;
    for (let k = open; k < code.length; k++) {
      const c = code[k];
      if (c === '"' || c === "'") { k = _csCloseQuote(code, k); continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth -= 1; if (depth === 0) { end = k; break; } }
    }
    //  ★ 짝이 안 맞으면 던진다 — 반쪽 슬라이스를 돌려주면 그걸 보는 계약이 조용히 힘을 잃는다.
    if (!(end > open)) throw new Error(`listCsMembers: '${name}' 의 중괄호 짝이 맞지 않는다 — 판정 불가`);
    out.push({ name, body: code.slice(s, end + 1) });
  }
  return out;
}

// 문자열 리터럴 시작 위치 i(따옴표)에서 닫는 따옴표 다음 인덱스를 반환.
// 백슬래시 이스케이프 처리. 템플릿 리터럴(`)의 ${...} 내부 중괄호는 어차피
// 리터럴로 통째로 건너뛰므로 균형 카운트에 영향 없음(오탐 방지 목적 충족).
function skipString(src, i) {
  const quote = src[i];
  let k = i + 1;
  const len = src.length;
  while (k < len) {
    const c = src[k];
    if (c === '\\') { k += 2; continue; } // 이스케이프 문자 스킵
    if (c === quote) return k + 1;
    k++;
  }
  return len; // 닫힘 없으면 끝까지
}

function skipLineComment(src, i) {
  let k = i + 2;
  const len = src.length;
  while (k < len && src[k] !== '\n') k++;
  return k;
}

function skipBlockComment(src, i) {
  let k = i + 2;
  const len = src.length;
  while (k < len) {
    if (src[k] === '*' && src[k + 1] === '/') return k + 2;
    k++;
  }
  return len;
}

// ── FakeDoc — 초경량 가짜 DOM ───────────────────────────────────────
// 브라우저 없이 폼 채우기 로직(getElementsByName로 value/selectedIndex 세팅)을 검증하기 위한 최소 구현.
// fixture HTML에서 name 속성이 있는 input/select/textarea를 정규식으로 파싱해 요소 객체로 만든다.
export function FakeDoc(fixtureHtml) {
  const byName = new Map(); // name → [element, ...]

  const register = (el) => {
    if (!el.name) return;
    if (!byName.has(el.name)) byName.set(el.name, []);
    byName.get(el.name).push(el);
  };

  // input: <input ...> (self-closing, 내용 없음)
  const inputRe = /<input\b([^>]*)>/gi;
  let m;
  while ((m = inputRe.exec(fixtureHtml)) !== null) {
    register(makeInput(m[1]));
  }

  // textarea: <textarea ...>...</textarea>
  const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
  while ((m = taRe.exec(fixtureHtml)) !== null) {
    register(makeTextarea(m[1], m[2]));
  }

  // select: <select ...>...</select> (내부 <option> 파싱)
  const selRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  while ((m = selRe.exec(fixtureHtml)) !== null) {
    register(makeSelect(m[1], m[2]));
  }

  return {
    getElementsByName(name) {
      return byName.get(name) ? byName.get(name).slice() : [];
    },
    querySelector(sel) {
      // input[type=password] 정도만 지원. 없으면 null.
      if (/^input\[type=(['"]?)password\1\]$/i.test(sel.trim())) {
        for (const arr of byName.values()) {
          for (const el of arr) {
            if (el.tagName === 'INPUT' && el.type === 'password') return el;
          }
        }
        return null;
      }
      return null;
    },
    // 동작하는 시늉만(에러 안 나게).
    createElement(tag) {
      return { tagName: String(tag).toUpperCase(), children: [], appendChild() {}, value: '' };
    },
    appendChild() {},
  };
}

// 속성 문자열에서 attr="val" 또는 attr='val' 값을 추출(없으면 undefined).
function attr(attrs, key) {
  const re = new RegExp(key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i');
  const m = re.exec(attrs);
  if (!m) return undefined;
  return m[1] !== undefined ? m[1] : m[2];
}

function makeInput(attrs) {
  let _value = attr(attrs, 'value') || '';
  const el = {
    tagName: 'INPUT',
    name: attr(attrs, 'name') || '',
    type: (attr(attrs, 'type') || 'text').toLowerCase(),
    get value() { return _value; },
    set value(v) { _value = String(v); },
  };
  return el;
}

function makeTextarea(attrs, inner) {
  let _value = (inner || '');
  const el = {
    tagName: 'TEXTAREA',
    name: attr(attrs, 'name') || '',
    type: 'textarea',
    get value() { return _value; },
    set value(v) { _value = String(v); },
  };
  return el;
}

function makeSelect(attrs, inner) {
  // <option value="..">text</option> 파싱. value 없으면 text를 value로.
  const options = [];
  const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
  let om;
  while ((om = optRe.exec(inner)) !== null) {
    const text = om[2].trim();
    const val = attr(om[1], 'value');
    options.push({ value: val !== undefined ? val : text, text });
  }

  let _selectedIndex = options.length ? 0 : -1;
  let _value = options.length ? options[0].value : '';

  const el = {
    tagName: 'SELECT',
    name: attr(attrs, 'name') || '',
    type: 'select-one',
    options,
    get selectedIndex() { return _selectedIndex; },
    set selectedIndex(i) {
      _selectedIndex = Number(i);
      // set 시 value도 해당 option.value로 동기화.
      if (_selectedIndex >= 0 && _selectedIndex < options.length) {
        _value = options[_selectedIndex].value;
      }
    },
    get value() { return _value; },
    set value(v) {
      _value = String(v);
      // 일치 option 있으면 selectedIndex 동기화.
      const idx = options.findIndex((o) => o.value === _value);
      if (idx >= 0) _selectedIndex = idx;
    },
  };
  return el;
}
