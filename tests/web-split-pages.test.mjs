// 화면 파일 나누기 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.9): 실제 창 문서만으로 도는지 넓게 본다. DB 는 필요 없다.
//
// 무엇을 잠그나
//   (10) 관리 창 문서(loadPageSource('admin'), 관리 창 주소)만으로 메뉴 11개를 차례로 열고, 메뉴마다 주요 조작(목록 그리기, 검색,
//        편집 폼 열기와 닫기, 저장, 숨김과 복원, 영구 삭제, 순서 바꾸기, 탭 바꾸기, 엑셀 내보내기, 전체 메시지 보내기)을 가짜 호스트로 돌린다.
//        잡히지 않은 오류, console.error, 처리되지 않은 Promise 거절이 0 이고, 보낸 명령 이름이 아래 기대 표와 같다.
//        기대 표는 가르기 전 한 파일(ce0f120)의 명령 이름을 손으로 적은 것이다(시험은 git 을 읽지 않는다).
//   (11) 정의 없는 이름 찾기(정규식 수준): 창마다 그 창이 읽는 스크립트(tests/web-split-files.mjs 의 WINDOW_FILES)에서
//        typeof 가드 없이 부르는 이름(이름 뒤에 '(')을 모아, 그 창의 최상위 정의, 함수 안 지역 정의, 브라우저와 JavaScript 전역 어디에도
//        없는 것을 찾는다. try 안에서 삼켜지는 ReferenceError 는 실행으로는 못 세서 글로 본다.
//   (12) 호스트가 창에 부르는 함수: widget/*.cs 가 웹뷰에 실행하는 스크립트 글의 window.__이름 과 __이름( 을 모아, 보내는 곳(메인 창,
//        관리 창, 근태 창, 열람 창, 모든 창)마다 그 창 문서에 정의가 있거나 스크립트가 `window.__이름 &&` 로 먼저 묻는지 본다.
//   (13) 파일 사이 스타일 순서: 한 창이 읽는 두 스타일 파일(앞 파일, 뒤 파일)에 같은 명시도의 규칙이 한 요소에 함께 붙을 수 있고 같은
//        속성의 값이 다르면, 가르기 전에는 앞 파일 쪽이 뒤였는데 이제 앞에 읽혀 지는 경우가 생긴다(2026-12-15 #membersModal 마지막 행 선).
//        창마다(WINDOW_CSS 의 순서) 모든 파일 쌍에서 그 쌍을 찾아 이미 확인한 표와 대조한다. 표에 없는 새 쌍이 생기면 실패한다.
//   (14) 열람 창 문서(web/peer.html)와 열람 프레임 문서(web/peerframe.html, 단계 D): 같은 조작을 옛 주소(메인 문서 ?peerwin=1, ?peer=1)와
//        새 문서에 돌려 오류 0, 부팅 명령, 걸음마다 나간 명령, 끝 상태가 같은지 본다. 다른 것은 프레임 주소 하나(H-D1)다.
//   (15) 근태 창 문서(web/attend.html, 단계 C): 같은 조작을 옛 주소(메인 문서 ?win=attend)와 새 문서에 돌려 오류 0, 부팅 명령,
//        걸음마다 나간 명령과 창 닫기 요청, 끝 상태가 같은지 본다.
//   변이 ⑩~⑮ 가 각 검사가 실제로 잡는지 보인다.
import { readdirSync, existsSync } from 'node:fs';
import { test, skip, assert, readText, loadPageSource, PAGES, importOptional, countTestsBelow, SKIP_NO_JSDOM,
         stripCsComments } from './harness.mjs';
import { WINDOW_FILES, WINDOW_CSS, ALL_JS, DEAD_MENTION } from './web-split-files.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const read = (rel) => readText(R(rel));
const JS = Object.fromEntries(ALL_JS.filter((f) => existsSync(R('web/' + f + '.js'))).map((f) => [f, read('web/' + f + '.js')]));
const CSS = Object.fromEntries(ALL_JS.filter((f) => existsSync(R('web/' + f + '.css'))).map((f) => [f, read('web/' + f + '.css')]));
//  창이 읽는 스크립트 글(아직 없는 창 부팅 파일은 건너뛴다)
const winJs = (w, js = JS) => WINDOW_FILES[w].filter((f) => js[f] != null).map((f) => js[f]);
const adminDoc = loadPageSource('admin');
const mainDoc = loadPageSource('main');

function mutate(base, from, to) {
  const at = base.indexOf(from);
  assert.ok(at >= 0, `변이 준비 실패: 앵커를 못 찾았다 [${from.slice(0, 80)}]`);
  assert.strictEqual(at, base.lastIndexOf(from), `변이 준비 실패: 앵커가 여러 곳이다 [${from.slice(0, 80)}]`);
  return base.slice(0, at) + to + base.slice(at + from.length);
}

// ── (11) 정의 없는 이름 ─────────────────────────────────────────────────
// 주석, 문자열 글(템플릿의 ${식} 은 남긴다), 정규식 글자를 지운 코드.
function stripJs(js) {
  let out = '', i = 0;
  const n = js.length;
  const stack = [];   // 템플릿 안 ${ 깊이
  let lastSig = '';   // 정규식과 나눗셈을 가르는 앞 글자
  while (i < n) {
    const c = js[i], d = js[i + 1];
    if (c === '/' && d === '/') { while (i < n && js[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = js.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; out += ' '; continue; }
    if (c === '\'' || c === '"') {
      let j = i + 1; while (j < n && js[j] !== c) { if (js[j] === '\\') j++; if (js[j] === '\n') break; j++; }
      const body = js.slice(i + 1, j);
      out += body === 'function' ? "'function'" : '""'; i = j + 1; lastSig = '"'; continue;
    }
    if (c === '`' || (c === '}' && stack.length && stack[stack.length - 1] === 0)) {
      if (c === '}') stack.pop();
      let j = i + 1;
      while (j < n && js[j] !== '`') {
        if (js[j] === '\\') { j += 2; continue; }
        if (js[j] === '$' && js[j + 1] === '{') break;
        j++;
      }
      out += '` `';
      if (j < n && js[j] === '$') { stack.push(0); out += '${'; i = j + 2; lastSig = '{'; continue; }
      i = j + 1; lastSig = '"'; continue;
    }
    if (c === '{' && stack.length) stack[stack.length - 1]++;
    if (c === '}' && stack.length) stack[stack.length - 1]--;
    if (c === '/' && (lastSig === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(lastSig) || /\b(return|typeof|case|in|of|delete|void|throw|new)$/.test(out.slice(-8)))) {
      let j = i + 1, cls = false;
      while (j < n && js[j] !== '\n') { if (js[j] === '\\') { j += 2; continue; } if (js[j] === '[') cls = true; else if (js[j] === ']') cls = false; else if (js[j] === '/' && !cls) break; j++; }
      j++; while (j < n && /[a-z]/.test(js[j])) j++;
      out += '/r/'; i = j; lastSig = '"'; continue;
    }
    out += c;
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
  return out;
}
// 브라우저와 JavaScript 의 전역(앱이 부르는 것만 적어도 된다. 모자라면 이 시험이 알려 준다).
const BROWSER_GLOBALS = new Set(('Array Object String Number Boolean Date Math JSON Promise Map Set WeakMap WeakSet RegExp Error TypeError RangeError ' +
  'Symbol Intl Reflect Proxy BigInt parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI escape unescape ' +
  'setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame queueMicrotask requestIdleCallback cancelIdleCallback structuredClone ' +
  'alert confirm prompt fetch atob btoa getComputedStyle matchMedia URL URLSearchParams Blob File FileReader TextEncoder TextDecoder ' +
  'Event CustomEvent KeyboardEvent MouseEvent PointerEvent FocusEvent InputEvent ResizeObserver MutationObserver IntersectionObserver ' +
  'Image Option Node Element HTMLElement DOMParser XMLSerializer CSS FormData AbortController Intl ArrayBuffer Uint8Array Uint16Array Uint32Array Int32Array Float64Array DataView ' +
  'Function eval globalThis window document navigator location history localStorage sessionStorage console performance crypto screen ' +
  'getSelection open close print scrollTo scrollBy focus blur postMessage addEventListener removeEventListener dispatchEvent ' +
  'Notification Audio Worker WebSocket XMLHttpRequest ClipboardItem DOMRect NodeFilter Range Selection CompressionStream DecompressionStream Response Request Headers ' +
  'Iterator AggregateError EvalError SyntaxError URIError ReferenceError').split(/\s+/));
// 키워드처럼 쓰이는 이름(이름 뒤 '(' 가 호출이 아니다).
const KEYWORDS = new Set('if for while switch catch function return typeof new await async yield do else try finally throw delete void in of instanceof class super this import export with case default break continue var let const'.split(' '));
// 한 파일의 이름 정의: 최상위와 함수 안을 가리지 않고 모은다(정규식 수준이라 지역 이름도 함께 들어온다. 그래서 이 검사는 "어디에도 정의가 없는 이름"만 잡는다).
function definedNames(code) {
  const out = new Set();
  for (const m of code.matchAll(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  for (const m of code.matchAll(/\b(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  //  구조 분해: const { a, b: c } = ..., const [a, b] = ...
  for (const m of code.matchAll(/\b(?:const|let|var)\s*([{[][^=;]*?[}\]])\s*=/g)) for (const k of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*(?=[,}\]=]|$)/g)) out.add(k[1]);
  //  매개변수: function x(a, b = 1, ...c) / (a, b) => / a =>
  for (const m of code.matchAll(/\bfunction\s*\*?\s*[A-Za-z_$]*[\w$]*\s*\(([^)]*)\)/g)) for (const k of m[1].matchAll(/([A-Za-z_$][\w$]*)/g)) out.add(k[1]);
  for (const m of code.matchAll(/\(([^()]*)\)\s*=>/g)) for (const k of m[1].matchAll(/([A-Za-z_$][\w$]*)/g)) out.add(k[1]);
  for (const m of code.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g)) out.add(m[1]);
  for (const m of code.matchAll(/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  //  한 선언문의 둘째 이름부터(const a = 1, b = x => y): 선언문 글(첫 ';' 나 줄 끝까지)에서 쉼표 뒤 '이름 =' 을 모은다
  for (const m of code.matchAll(/\b(?:const|let|var)\s+[^;\n]*/g)) for (const k of m[0].matchAll(/,\s*([A-Za-z_$][\w$]*)\s*=(?![=>])/g)) out.add(k[1]);
  //  window.X = ... 와 메서드 줄임(객체 안 name(){ })
  for (const m of code.matchAll(/\bwindow\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) out.add(m[1]);
  for (const m of code.matchAll(/(?:^|[{,;]\s*)(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{/gm)) out.add(m[1]);
  return out;
}
// 그 창 스크립트에서 typeof 가드 없이 부르는데 정의가 어디에도 없는 이름. ignore: 이름과 까닭을 적은 예외 표.
function undefinedCalls(files, ignore = {}) {
  const codes = files.map(stripJs);
  const defs = new Set();
  for (const c of codes) for (const n of definedNames(c)) defs.add(n);
  const hits = new Map();
  for (const code of codes) {
    for (const m of code.matchAll(/(?<![\w$.#@])([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (KEYWORDS.has(name) || BROWSER_GLOBALS.has(name) || defs.has(name) || ignore[name]) continue;
      //  메서드 줄임 정의(객체 안 name(args){ )는 위에서 정의로 모았다. 그 밖에 같은 줄에 typeof name 가드가 있으면 넘긴다
      const ls = code.lastIndexOf('\n', m.index) + 1, le = code.indexOf('\n', m.index);
      const line = code.slice(ls, le < 0 ? undefined : le);
      if (new RegExp('typeof\\s+' + name.replace(/\$/g, '\\$') + '\\b').test(line)) continue;
      if (!hits.has(name)) hits.set(name, line.trim().slice(0, 140));
    }
  }
  return [...hits.entries()].map(([n, l]) => `${n}: ${l}`);
}
// 창마다 이름과 까닭을 적은 예외. 늘리려면 까닭을 같이 적는다.
const UNDEF_OK = {
  admin: {
    //  core 의 죽은 갈래(web-split.test.mjs (7) 의 DEAD_BRANCH 와 같은 곳): 관리 창에서는 bootOk 가 늘 거짓, SUBWIN 이 늘 참이라 닿지 않는다
    connSuspect: 'core connNoteCatalog 의 bootOk 갈래(관리 창에서 bootOk 늘 거짓)',
    hideLoginGate: 'core vgShow 의 로그인 화면 갈래(SUBWIN 이 아닐 때만)',
    connSyncUi: 'core vgShow 의 연결 표시 갈래(SUBWIN 이 아닐 때만)',
  },
  main: {},
};
//  메인 창 몫 파일을 나눠 읽는 창(근태 창, 열람 창, 열람 프레임): 그 창 파일의 죽은 갈래 예외(web-split.test.mjs (7) 의 DEAD_MENTION)에 적은 이름은
//  그 창에 정의가 없어도 그 갈래에 가지 않는다. 관리 창 예외(core 의 죽은 갈래)도 같이 든다(SUBWIN 이 참인 창).
for (const w of ['attend', 'peer', 'frame']) {
  UNDEF_OK[w] = { ...UNDEF_OK.admin };
  const code = winJs(w).join('\n');
  for (const [k, [names, why]] of Object.entries(DEAD_MENTION)) if (WINDOW_FILES[w].includes(k.split(':')[0]))
    for (const n of names) if (new RegExp('(?<![\\w$.])' + n.replace(/\$/g, '\\$') + '\\s*\\(').test(code)) UNDEF_OK[w][n] = k + ': ' + why;   // 부르는 이름만(값으로 읽는 이름은 (11) 밖)
}

// ── (12) 호스트가 창에 부르는 함수 ──────────────────────────────────────
// 웹뷰 밖 페이지(외부 사이트)에 심는 스크립트: 그 파일들은 외부 페이지의 창에 실행하는 글이 섞여 있어, 그 안에서 스스로 정의하는 이름(window.__x=)은 뺀다.
const csFiles = readdirSync(R('widget/')).filter((f) => f.endsWith('.cs')).map((f) => ({ f, text: stripCsComments(read('widget/' + f)) }));
// 받는 창: 메인 창(task-calendar-prototype.html), 관리 창(web/admin.html), 근태 창과 열람 창(메인 문서를 ?win=attend, ?peerwin=1 로 연다)
// 보내는 곳을 C# 글에서 가른다. 한 멤버(메서드) 안의 실행 통로로 받는 창을 정한다.
//   web.CoreWebView2 / JsCall( / Eval(              메인 창
//   CatalogPush(                                    메인 창 + 목록을 받는 창(관리 창, WinKind.GetsCatalog)
//   ReportPush(                                     메인 창 + 근태 창
//   WinOf(WinKind.Attend)                           근태 창
//   ReplyCore( / _wins.Values / WinOf(k)            모든 창
//   AppWindow.cs 의 Js( 와 Kind.OpenFn 등          그 종류의 창(종류 정의의 OpenFn, ActivatedFn, HiddenFn)
function hostCalls(files) {
  const out = [];   // { name, guarded, wins:Set, where }
  const selfDefined = new Set();
  for (const { text } of files) for (const m of text.matchAll(/window\.(__[A-Za-z0-9_]+)\s*=\s*function/g)) selfDefined.add(m[1]);
  const kinds = [];   // AppWindow 종류 정의
  for (const { f, text } of files) {
    if (f !== 'AppWindow.cs') continue;
    for (const m of text.matchAll(/Id = "(\w+)"[\s\S]*?Url = "([^"]+)"[\s\S]*?OpenFn = "(\w*)", ActivatedFn = "(\w*)"[\s\S]*?(?:HiddenFn = "(\w*)")?[\s\S]*?\};/g)) {
      kinds.push({ id: m[1], url: m[2], fns: [m[3], m[4], m[5]].filter(Boolean) });
    }
  }
  const winOfUrl = (url) => /web\/admin\.html\?win=admin/.test(url) ? 'admin' : /[?&]win=attend/.test(url) ? 'attend' : /[?&]peerwin=1/.test(url) ? 'peer' : 'main';
  for (const k of kinds) for (const fn of k.fns) out.push({ name: fn, guarded: true, wins: new Set([winOfUrl(k.url)]), where: `AppWindow ${k.id} 종류의 ${fn}(window.X && window.X(...))` });
  //  C# 문자열 안의 이름: 메서드 단위로 받는 창을 가른다
  for (const { f, text } of files) {
    //  메서드 경계: 들여쓰기 8칸의 private/public/internal 선언 줄
    const starts = [...text.matchAll(/\n {8}(?:\[[^\n]*\]\s*\n {8})?(?:private|public|internal|protected)[^\n;=]*\(/g)].map((m) => m.index);
    starts.push(text.length);
    for (let i = 0; i + 1 < starts.length; i++) {
      const body = text.slice(starts[i], starts[i + 1]);
      const strs = [...body.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1]).join('\n');
      const names = new Set([...strs.matchAll(/(?:window\.|[^\w.$])(__[A-Za-z0-9_]+)\s*(?:\(|&&|\))/g)].map((m) => m[1]));
      //  window.__x 만 적고 뒤에서 이어 붙이는 꼴("window.__x(" + ...)도 잡는다
      for (const m of strs.matchAll(/window\.(__[A-Za-z0-9_]+)/g)) names.add(m[1]);
      if (!names.size) continue;
      //  받는 창은 그 이름이 든 문장(앞뒤 ';' 사이)의 통로로 먼저 가르고, 문장에 통로가 없으면(변수에 담았다가 보내는 꼴) 메서드 전체로 가른다
      const sinks = (t) => {
        const wins = new Set();
        if (/\bweb\.CoreWebView2\b|\bJsCall\(|\b_host\.Eval\(|\bEval\(/.test(t)) wins.add('main');
        if (/\bCatalogPush\(/.test(t)) { wins.add('main'); wins.add('admin'); }
        if (/\bReportPush\(|\bEvalReport\(/.test(t)) { wins.add('main'); wins.add('attend'); }
        if (/WinOf\(WinKind\.Attend\)/.test(t)) wins.add('attend');
        if (/\bReplyCore\(|_wins\.Values|WinOf\(k\)/.test(t)) for (const w of ['main', 'admin', 'attend', 'peer']) wins.add(w);
        if (f === 'AppWindow.cs' && /\bJs\(|core\.ExecuteScriptAsync/.test(t)) for (const w of ['admin', 'attend', 'peer']) wins.add(w);
        return wins;
      };
      const methodWins = sinks(body);
      if (/\b(cw|wv)\.ExecuteScriptAsync/.test(body) && !methodWins.size) continue;   // 외부 페이지(넷커스)에만 실행하는 메서드
      for (const lit of body.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
        const here = new Set([...lit[1].matchAll(/window\.(__[A-Za-z0-9_]+)|(?:^|[^\w.$])(__[A-Za-z0-9_]+)\s*(?:\(|&&|\))/g)].map((m) => m[1] || m[2]));
        if (!here.size) continue;
        const a = Math.max(body.lastIndexOf(';', lit.index), body.lastIndexOf('{', lit.index)) + 1;
        const e = body.indexOf(';', lit.index + lit[0].length);
        const stmt = body.slice(a, e < 0 ? undefined : e);
        const sw = sinks(stmt), wins = sw.size ? sw : methodWins;
        for (const name of here) {
          if (selfDefined.has(name)) continue;   // 외부 페이지에 스스로 심는 함수
          const guarded = new RegExp('window\\.' + name + '\\s*(?:&&|\\?)\\s*window\\.' + name).test(strs);
          out.push({ name, guarded, wins: wins.size ? wins : new Set(['?']), where: f + ' ' + (body.match(/^\s*([^\n(]*)\(/) || ['', '?'])[1].trim().slice(0, 90) });
        }
      }
    }
  }
  return out;
}
// 창 문서에 정의된 window.__ 이름(최상위 function __x 와 window.__x = ...)
function windowDefs(...codes) {
  const s = new Set();
  for (const c of codes) {
    for (const m of c.matchAll(/\bwindow\.(__[A-Za-z0-9_]+)\s*=(?!=)/g)) s.add(m[1]);
    for (const m of c.matchAll(/^(?:async\s+)?function\s+(__[A-Za-z0-9_]+)\s*\(/gm)) s.add(m[1]);
  }
  return s;
}
//  받는 창의 스크립트: 창 종류 정의(AppWindow.cs)의 주소가 여는 문서로 정한다. web/admin.html, web/attend.html, web/peer.html 이면 그 창 파일,
//  옛 주소(index.html?win=attend, ?peerwin=1)면 메인 문서 파일이다.
const docOfUrl = (url) => /web\/admin\.html/.test(url) ? 'admin' : /web\/attend\.html/.test(url) ? 'attend' : /web\/peer\.html/.test(url) ? 'peer' : 'main';
const kindUrl = (id) => (read('widget/AppWindow.cs').match(new RegExp('Id = "' + id + '"[^\\n]*?Url = "([^"]+)"')) || [])[1] || '';
const WIN_SCRIPTS = Object.fromEntries([['main', 'main'], ['admin', docOfUrl(kindUrl('admin'))], ['attend', docOfUrl(kindUrl('attend'))], ['peer', docOfUrl(kindUrl('peer'))]]
  .map(([w, d]) => [w, WINDOW_FILES[d]]));
// 받는 창에 정의가 없는데 가드 없이 부르는 것
function missingHostCalls(calls, js) {
  const defs = {};
  for (const [w, files] of Object.entries(WIN_SCRIPTS)) defs[w] = windowDefs(...files.map((k) => js[k] || ''));
  const bad = [];
  for (const c of calls) {
    if (c.wins.has('?')) { bad.push(`${c.name}: 받는 창을 가르지 못했다(${c.where}). hostCalls 의 통로 표를 고친다`); continue; }
    for (const w of c.wins) if (!defs[w].has(c.name) && !c.guarded) bad.push(`${c.name}: ${w} 창 문서에 정의가 없는데 가드 없이 부른다(${c.where})`);
  }
  return [...new Set(bad)];
}
// 정의가 없어 가드로 조용히 넘어가는 부름(실패는 아니다. 보고용으로 모아 둔 표와 맞춘다)
function guardedButMissing(calls, js) {
  const defs = {};
  for (const [w, files] of Object.entries(WIN_SCRIPTS)) defs[w] = windowDefs(...files.map((k) => js[k] || ''));
  const out = new Set();
  for (const c of calls) for (const w of c.wins) if (w !== '?' && !defs[w].has(c.name) && c.guarded) out.add(`${w}:${c.name}`);
  return [...out].sort();
}
// 가드가 있어 오류는 아니지만 그 창에 정의가 없는 호스트 부름(2026-12-15 확인). 모두 "그 창에서는 할 일이 없다" 이다.
//   관리 창이 목록 알림(CatalogPush) 중 메인 창 몫을 받는 것, 모든 창에 뿌리는 방송 중 그 창에 없는 처리기.
//   새로 생기면(창에서 정의가 빠졌거나 새 방송) 이 표와 달라져 시험이 알린다. 그때 그 창에서 정말 할 일이 없는지 보고 표를 고친다.
const GUARDED_MISSING_OK = {
  'main:__projectSaved': '관리 창의 과제 저장 결과다. 목록 알림(CatalogPush)으로 메인 창에도 가지만 메인 창은 할 일이 없다(가르기 전에도 세대 가드에서 끝났다, 3.B.7 #6)',
  'main:__netcusCreds': '옛 회사 사이트 자격증명 화면의 수신부. 웹에서는 단계 B 전(85e98bc)부터 정의가 없다. 호스트 NetcusService 에 보내는 쪽만 남았다',
  'main:__netcusCredsCheck': '위와 같다(가르기 전부터 웹 정의 없음)',
  'main:__netcusCredsResult': '위와 같다(가르기 전부터 웹 정의 없음)',
};

// ── (13) 파일 사이 스타일 순서 ──────────────────────────────────────────
// 규칙 목록: [{ sel, decls: Map(속성 → 값), media }]. 주석을 지우고 @media 는 한 겹만 푼다(@keyframes, @font-face 는 뺀다).
function cssRules(css) {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const walk = (text, media) => {
    let i = 0;
    while (i < text.length) {
      const o = text.indexOf('{', i); if (o < 0) break;
      const head = text.slice(i, o).trim();
      //  짝 맞는 닫는 괄호
      let depth = 1, j = o + 1;
      while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(o + 1, j - 1);
      if (/^@(media|container|supports)/.test(head)) walk(body, (media ? media + ' & ' : '') + head.replace(/\s+/g, ' '));
      else if (!head.startsWith('@')) {
        const decls = new Map();
        for (const d of body.split(';')) { const k = d.indexOf(':'); if (k > 0) decls.set(d.slice(0, k).trim().toLowerCase(), d.slice(k + 1).trim()); }
        //  쉼표는 괄호 밖에서만 가른다(:is(.a, .b) 는 한 선택자)
        for (const sel of head.split(/,(?![^()]*\))/).map((x) => x.trim()).filter(Boolean)) out.push({ sel, decls, media: media || '' });
      }
      i = j;
    }
  };
  walk(s, '');
  return out;
}
// 명시도 (a, b, c). :not(), :is() 안은 그 안 선택자 하나로 센다. ::after 같은 가상 요소는 c.
function specificity(sel) {
  let s = sel, a = 0, b = 0, c = 0;
  s = s.replace(/:(?:not|is|has)\(([^()]*)\)/g, (_, inner) => { const [x, y, z] = specificity(inner.split(',')[0]); a += x; b += y; c += z; return ' '; });
  s = s.replace(/:where\([^()]*\)/g, ' ');
  a += (s.match(/#[\w-]+/g) || []).length;
  b += (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  c += (s.match(/::[\w-]+/g) || []).length;
  c += (s.replace(/\[[^\]]+\]/g, ' ').match(/(^|[\s>+~(])[a-zA-Z][\w-]*/g) || []).length;
  return [a, b, c];
}
// 선택자 마지막 덩어리(오른쪽 끝 복합 선택자)의 토큰: 태그, id, class, 속성, 가상 클래스, 가상 요소
function lastCompound(sel) {
  const parts = sel.replace(/\([^()]*\)/g, (m) => m.replace(/[\s>+~]/g, '_')).split(/\s*[\s>+~]\s*/).filter(Boolean);
  return parts[parts.length - 1] || '';
}
function tokens(comp) {
  return {
    ids: (comp.match(/#[\w-]+/g) || []),
    classes: (comp.match(/\.[\w-]+/g) || []),
    pseudoEl: (comp.match(/::[\w-]+/g) || []).join(''),
    tag: (comp.match(/^[a-zA-Z][\w-]*/) || [''])[0],
  };
}
// 한 요소에 함께 붙는 class 쌍(마크업의 class="..." 와 스크립트 글의 class 문자열에서 한 글 안에 함께 나오는 것). 'a b' 꼴 열쇠.
//  스타일에 .a.b 로 이어 적힌 짝도 함께 붙는 것으로 본다(복제한 뒤 classList.add 로 붙이는 끌기 표시처럼 마크업에 함께 나오지 않는 것).
function coOfCss(css) {
  const out = new Set();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:\.[A-Za-z_][\w-]*){2,}/g)) {
    const T = m[0].slice(1).split('.');
    for (const x of T) for (const y of T) if (x !== y) out.add(x + ' ' + y);
  }
  return out;
}
function coClasses(...texts) {
  const out = new Set();
  for (const t of texts) {
    for (const m of t.matchAll(/class(?:Name)?\s*[=:]\s*["'`]([^"'`]*)["'`]|classList\.add\(([^)]*)\)/g)) {
      const toks = [...new Set(String(m[1] || m[2] || '').replace(/\$\{[^}]*(?:\}|$)/g, ' ').match(/[A-Za-z_][\w-]*/g) || [])];
      for (const x of toks) for (const y of toks) if (x !== y) out.add(x + ' ' + y);
    }
  }
  return out;
}
const classesOf = (sel) => (sel.replace(/:(?:not|is|where|has)\([^()]*\)/g, ' ').match(/\.[\w-]+/g) || []).map((c) => c.slice(1));
// 두 규칙이 한 요소에 함께 붙을 수 있는가(정규식 수준). 오른쪽 끝 덩어리끼리 가상 요소가 같고, id 와 태그가 어긋나지 않고,
// 선택자 전체의 class 집합이 한쪽이 다른 쪽을 품거나(덮어쓰기 꼴: .a 와 .a.b), 오른쪽 끝 덩어리에서 다른 class 들이 마크업에서
// 한 요소에 함께 붙는 짝(co)이고 그 앞(조상 조건)의 class 집합이 포함 관계다.
function mayMeet(x, y, co) {
  const a = tokens(lastCompound(x)), b = tokens(lastCompound(y));
  if (a.pseudoEl !== b.pseudoEl) return false;
  if (a.ids.length && b.ids.length && a.ids[0] !== b.ids[0]) return false;
  if (a.tag && b.tag && a.tag !== b.tag) return false;
  const SA = new Set(classesOf(x)), SB = new Set(classesOf(y));
  const sub = (P, Q) => [...P].every((k) => Q.has(k));
  if (!SA.size && !SB.size) return a.ids.length > 0 && a.ids[0] === b.ids[0];
  if (sub(SA, SB) || sub(SB, SA)) return SA.size > 0 && SB.size > 0 || a.ids.length > 0 && a.ids[0] === b.ids[0];
  const la = a.classes.map((c) => c.slice(1)), lb = b.classes.map((c) => c.slice(1));
  const ra = new Set(classesOf(x)), rb = new Set(classesOf(y));
  for (const k of la) ra.delete(k);
  for (const k of lb) rb.delete(k);
  if (!(sub(ra, rb) || sub(rb, ra))) return false;
  const onlyA = la.filter((k) => !lb.includes(k)), onlyB = lb.filter((k) => !la.includes(k));
  return onlyA.length > 0 && onlyB.length > 0 && onlyA.every((p) => onlyB.every((q) => co.has(p + ' ' + q)));
}
// 뒤 파일에 두 규칙이 함께 맞는 요소를 더 높은 명시도로 다시 앞 규칙 값으로 돌려놓는 규칙이 있으면 풀린 것으로 본다
// (예: core 의 .mb-row:last-child 가 main 의 .mb-row.is-link 에 지는 것을 main 의 .mb-row.is-link:last-child 가 되돌린다).
const cmpSpec = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
const pseudoClasses = (sel) => (lastCompound(sel).replace(/::[\w-]+/g, '').match(/:[\w-]+(?:\([^()]*\))?/g) || []);
function restored(r, q, p, rules) {
  const need = new Set([...classesOf(r.sel), ...classesOf(q.sel)]), ps = pseudoClasses(r.sel);
  return rules.some((t) => t.media === r.media && t.decls.get(p) === r.decls.get(p) && cmpSpec(specificity(t.sel), specificity(q.sel)) > 0
    && [...need].every((k) => classesOf(t.sel).includes(k)) && ps.every((x) => t.sel.includes(x)));
}
// 앞 파일(first)의 규칙이 뒤 파일(second)의 같은 명시도 규칙에 지는 쌍 중 값이 다른 것. 같은 미디어 조건끼리만 본다.
//  되돌림 규칙(restored)은 그 창이 읽는 모든 스타일에서 찾는다(더 높은 명시도라 순서와 무관하게 이긴다). all 이 없으면 뒤 파일만.
function crossOrderPairs(first, second, co, all) {
  const A = cssRules(first), B = cssRules(second), out = new Set(), RB = all ? cssRules(all) : B;
  const bySpec = new Map();
  for (const r of B) { const k = specificity(r.sel).join(',') + '|' + r.media; if (!bySpec.has(k)) bySpec.set(k, []); bySpec.get(k).push(r); }
  for (const r of A) {
    const k = specificity(r.sel).join(',') + '|' + r.media;
    for (const q of bySpec.get(k) || []) {
      if (r.sel === q.sel || !mayMeet(r.sel, q.sel, co)) continue;
      for (const [p, v] of r.decls) {
        if (!q.decls.has(p) || q.decls.get(p) === v) continue;
        if (/!important/.test(v) && !/!important/.test(q.decls.get(p))) continue;   // 앞쪽 !important 는 순서와 무관하게 이긴다
        if (restored(r, q, p, RB)) continue;
        out.add(`${r.media ? r.media + ' ' : ''}${r.sel} { ${p} } < ${q.sel}`);
      }
    }
  }
  return [...out].sort();
}
// 창마다(WINDOW_CSS 순서) 앞 파일이 뒤 파일보다 먼저 읽혀 같은 명시도에서 지는 쌍 가운데 값이 다른 것. 열쇠 '앞<뒤: 쌍'.
// 모두 가르기 전 한 파일에서도 앞 파일 쪽 규칙이 앞에 있었다(순서가 바뀌지 않았다. core 쪽은 2026-12-15 ce0f120 app.css 와,
// 메인 창 몫 파일끼리는 단계 C 의 가르기 전 main.css 와 대조). 뒤집힌 것은 되돌림 규칙(restored 가 풀린 것으로 본다)으로 고쳤다:
// .mb-row:last-child(main.css 의 .mb-row.is-link:last-child), 열람 칸 어두운 hover, 거르기 목록 초점 테, 끄는 과제 줄 여백(13-b).
// 새 쌍이 생기면 그 둘의 가르기 전 순서를 보고 표를 고친다.
const SAME_ORDER = '앞 파일 쪽이 가르기 전에도 앞이었다(순서 그대로)';
const WIN_LABEL = { main: '메인 창', admin: '관리 창', attend: '근태 창', peer: '열람 창', frame: '열람 프레임' };
const CROSS_ORDER_KEYS = {
  main: [
    'base<cal: .card { border-radius } < .cat-drag-ghost',
    'base<cal: .cal { display } < .cal-mine',
    'base<cal: .fb-btn:disabled { background } < .fb-btn.filtered',
    'base<cal: .fb-btn:disabled { border-color } < .fb-btn.filtered',
    'base<cal: .fb-btn[aria-expanded="true"] { background } < .fb-btn.filtered',
    'base<main: #gvModal .modal { width } < #guideModal .modal',
    'base<main: #peerWin .modal-head { gap } < #noticeModal .modal-head',
    'base<main: @media (max-width:720px) #gvModal .modal { height } < #guideModal .modal',
    'base<main: @media (max-width:720px) #gvModal .modal { max-height } < #guideModal .modal',
    'base<main: @media (max-width:720px) #gvModal .modal { max-height } < #noticeModal .ns-modal',
    'core<attend: .btn.sm { padding } < .btn.aw-back',
    'core<attend: .btn:hover { background } < .btn.aw-back',
    'core<attend: .btn:hover { border-color } < .btn.aw-back',
    'core<attend: .seg { flex } < .at-ptabs',
    'core<cal: .badge { border-radius } < .cat-tag',
    'core<cal: .badge { padding } < .cat-tag',
    'core<main: .btn { background } < .ca-watching',
    'core<main: .btn { color } < .ca-watching',
    'core<main: .btn { display } < .ns-back',
    'core<main: .modal input:disabled { background } < .modal input.pcm-search',
    'core<main: .modal input:disabled { color } < .modal input.pcm-search',
    'core<main: .modal input[readonly] { background } < .modal input.pcm-search',
    'core<main: .modal input[readonly] { color } < .modal input.pcm-search',
    'core<main: .modal input[type=date] { font-size } < .modal input.pcm-search',
    'core<main: .modal input[type=date] { padding } < .modal input.pcm-search',
    'core<main: .modal input[type=month] { font-size } < .modal input.pcm-search',
    'core<main: .modal input[type=month] { padding } < .modal input.pcm-search',
    'core<main: .modal input[type=text] { font-size } < .modal input.pcm-search',
    'core<main: .modal input[type=text] { padding } < .modal input.pcm-search',
    'core<main: .modal input[type=time] { font-size } < .modal input.pcm-search',
    'core<main: .modal input[type=time] { padding } < .modal input.pcm-search',
    'core<main: .modal textarea:focus { outline } < .modal textarea.pcd-ed',
    'core<main: .modal { width } < .pcc-modal',
    'core<main: .modal { width } < .pcf-modal',
    'core<main: .modal { width } < .pcm-modal',
    'core<main: .modal { width } < .qa-modal',
    'core<main: .seg { flex } < .at-kind',
    'core<main: .x:hover { background } < .rptm-slot .x',
    'core<main: .x:hover { color } < .rptm-slot .x',
    'peer<main: .pk-pop { padding } < .lv-pop',
    'peer<main: .pk-pop { z-index } < .lv-pop',
  ],
  admin: [],
  attend: [
    'core<attend: .btn.sm { padding } < .btn.aw-back',
    'core<attend: .btn:hover { background } < .btn.aw-back',
    'core<attend: .btn:hover { border-color } < .btn.aw-back',
    'core<attend: .seg { flex } < .at-ptabs',
  ],
  peer: [],
  frame: [
    'base<cal: .card { border-radius } < .cat-drag-ghost',
    'base<cal: .cal { display } < .cal-mine',
    'base<cal: .fb-btn:disabled { background } < .fb-btn.filtered',
    'base<cal: .fb-btn:disabled { border-color } < .fb-btn.filtered',
    'base<cal: .fb-btn[aria-expanded="true"] { background } < .fb-btn.filtered',
    'core<cal: .badge { border-radius } < .cat-tag',
    'core<cal: .badge { padding } < .cat-tag',
  ],
};
const CROSS_ORDER_OK = Object.fromEntries(Object.entries(CROSS_ORDER_KEYS).map(([w, ks]) => [w, Object.fromEntries(ks.map((k) => [k, SAME_ORDER]))]));
//  순서는 뒤집혔지만 더 높은 명시도의 규칙이 두 값을 모두 덮어 화면이 같은 쌍
for (const p of ['background', 'border-bottom', 'font-size'])
  CROSS_ORDER_OK.main['core<main: .dt-h { ' + p + ' } < .cat-head'] = '내 과제 표의 머리 줄. main.css 의 #catList .dt-h.cat-head 가 이 값들을 다시 준다';
//  창의 클래스 함께 붙음: 그 창 문서(아직 전용 문서가 없는 창은 메인 문서)와 그 창 스크립트에서 모은다
const WIN_HTML = { main: 'task-calendar-prototype.html', admin: 'web/admin.html', attend: 'web/attend.html', peer: 'web/peer.html', frame: 'web/peerframe.html' };
const coOf = (w, js = JS) => coClasses(read(existsSync(R(WIN_HTML[w])) ? WIN_HTML[w] : WIN_HTML.main), ...winJs(w, js));
function windowOrderPairs(w, css = CSS) {
  const fs = WINDOW_CSS[w].filter((f) => css[f] != null), all = fs.map((f) => css[f]).join('\n'), co = new Set([...coOf(w), ...coOfCss(all)]), out = [];
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++)
    for (const k of crossOrderPairs(css[fs[i]], css[fs[j]], co, all)) out.push(fs[i] + '<' + fs[j] + ': ' + k);
  return out.sort();
}

const checks = {
  undef(files, ok) {
    const hits = undefinedCalls(files, ok);
    assert.deepStrictEqual(hits, [], '창 스크립트에서 가드 없이 부르는데 그 창 어디에도 정의가 없는 이름:\n' + hits.join('\n'));
    for (const n of Object.keys(ok)) assert.ok(new RegExp('\\b' + n.replace(/\$/g, '\\$') + '\\s*\\(').test(files.join('\n')), '예외 표의 ' + n + ' 를 이제 부르지 않는다(표에서 뺀다)');
  },
  host(cs, js) {
    const calls = hostCalls(cs);
    assert.ok(calls.length >= 30, '호스트가 창에 부르는 함수를 거의 모으지 못했다(' + calls.length + '). C# 글 모양이 바뀌었는지 본다');
    for (const n of ['__hostReply', '__applyProjects', '__versionGate', '__adminWinOpen', '__winCloseRequest'])
      assert.ok(calls.some((c) => c.name === n), '호스트 부름 목록에 ' + n + ' 가 없다(모으는 규칙이 낡았다)');
    const bad = missingHostCalls(calls, js);
    assert.deepStrictEqual(bad, [], '호스트가 부르는데 받는 창 문서에 없고 가드도 없는 함수:\n' + bad.join('\n'));
    const gm = guardedButMissing(calls, js);
    assert.deepStrictEqual(gm, Object.keys(GUARDED_MISSING_OK).sort(), '가드로 조용히 넘어가는(받는 창에 정의가 없는) 호스트 부름이 확인한 표와 다르다');
  },
  order(w, css = CSS) {
    const ok = CROSS_ORDER_OK[w] || {}, label = WIN_LABEL[w];
    const got = windowOrderPairs(w, css);
    const fresh = got.filter((k) => !ok[k]), stale = Object.keys(ok).filter((k) => !got.includes(k));
    assert.deepStrictEqual(fresh, [], label + ': 앞 파일 규칙이 뒤 파일의 같은 명시도 규칙에 지는 새 쌍(가르기 전 순서를 보고 고치거나 표에 까닭과 함께 넣는다):\n' + fresh.join('\n'));
    assert.deepStrictEqual(stale, [], label + ': 표에 있는데 이제 없는 쌍(표에서 뺀다)');
  },
};

test('web-split(11): 관리 창 스크립트(core + admin)에 정의 없이 부르는 이름이 없다(죽은 갈래 예외는 이름을 적은 표)', () => checks.undef([JS.core, JS.admin], UNDEF_OK.admin));
test('web-split(11): 메인 창 스크립트(core, base, cal, attend, peer, main)에 정의 없이 부르는 이름이 없다', () => checks.undef(winJs('main'), UNDEF_OK.main));
test('web-split(11): 근태 창, 열람 창, 열람 프레임이 읽는 스크립트에 정의 없이 부르는 이름이 없다(죽은 갈래 예외는 이름을 적은 표)', () => {
  for (const w of ['attend', 'peer', 'frame']) checks.undef(winJs(w), UNDEF_OK[w]);
});
test('web-split 변이⑪: admin.js 가 try 안에서 main 의 함수를 부르면 (11)이 잡는다(실행으로는 삼켜지는 오류)', () => {
  const bad = mutate(JS.admin, '\nfunction adminWinBoot(', '\nfunction __zzProbe(){ try{ renderAll(); }catch(_){} }\nfunction adminWinBoot(');
  assert.throws(() => checks.undef([JS.core, bad], UNDEF_OK.admin), /renderAll/);
  const guarded = mutate(JS.admin, '\nfunction adminWinBoot(', "\nfunction __zzProbe(){ if(typeof renderAll === 'function') renderAll(); }\nfunction adminWinBoot(");
  checks.undef([JS.core, guarded], UNDEF_OK.admin);
  const calBad = mutate(JS.cal, '\nfunction renderAll(', '\nfunction __zzProbe(){ try{ ahSelect(1); }catch(_){} }\nfunction renderAll(');
  assert.throws(() => checks.undef(winJs('main', { ...JS, cal: calBad }), UNDEF_OK.main), /ahSelect/);
  //  열람 프레임(core, base, cal)에서 main 의 함수를 부르면 frame 검사가 잡는다(메인 창에는 있어 메인 검사는 통과)
  const calBad2 = mutate(JS.cal, '\nfunction renderAll(', '\nfunction __zzProbe(){ try{ openCatModal(); }catch(_){} }\nfunction renderAll(');
  checks.undef(winJs('main', { ...JS, cal: calBad2 }), UNDEF_OK.main);
  assert.throws(() => checks.undef(winJs('frame', { ...JS, cal: calBad2 }), UNDEF_OK.frame), /openCatModal/);
});

test('web-split(12): 호스트(widget/*.cs)가 창에 부르는 함수는 받는 창 문서에 있거나 window.X && 로 먼저 묻는다(메인, 관리, 근태, 열람 창)', () => checks.host(csFiles, JS));
test('web-split 변이⑫: 받는 창에서 정의가 빠지거나, 호스트가 가드 없이 새 함수를 부르면 (12)가 잡는다', () => {
  //  관리 창이 받는 __applyCodes 정의를 core 에서 admin 밖(main)으로 옮긴 꼴
  const js1 = { ...JS, core: JS.core.replace(/window\.__applyCodes\s*=/, 'window.__zzApplyCodes ='), main: JS.main + '\nwindow.__applyCodes = function(){};\n' };
  assert.ok(js1.core !== JS.core, '변이 준비 실패: core 에 __applyCodes 정의가 없다');
  assert.throws(() => checks.host(csFiles, js1), /__applyCodes/);
  //  호스트가 관리 창에 가드 없이 메인 몫 함수를 부르는 꼴(CatalogPush 는 관리 창에도 간다)
  const cs2 = csFiles.map((x) => x.f !== 'MainWindow.xaml.cs' ? x : { f: x.f, text: x.text.replace('private void CatalogPush(string js)', 'private void ZzPush() { CatalogPush("window.__autoSubNext(1)"); }\n        private void CatalogPush(string js)') });
  assert.throws(() => checks.host(cs2, JS), /__autoSubNext: admin 창 문서에 정의가 없는데 가드 없이/);
  //  근태 창에만 보내는 함수가 메인 문서에서 빠진 꼴
  const js3 = { ...JS, attend: JS.attend.replace(/window\.__attendSource\s*=/, 'window.__zzAttendSource =') };
  assert.ok(js3.attend !== JS.attend, '변이 준비 실패: attend.js 에 __attendSource 정의가 없다');
  assert.throws(() => checks.host(csFiles, js3), /__attendSource/);
});

test('web-split(13): 창마다 앞 스타일 파일 규칙이 뒤 파일의 같은 명시도 규칙에 지는 쌍이 확인한 표와 같다(뒤집힌 것은 되돌려져 있다)', () => {
  for (const w of Object.keys(WINDOW_CSS)) checks.order(w);
});
test('web-split 변이⑬: 구성원 보기 마지막 행 되돌림(.mb-row.is-link:last-child)을 지우면 (13)이 잡는다', () => {
  const bad = mutate(CSS.main, '.mb-row.is-link:last-child{border-bottom:0}', '');
  assert.throws(() => checks.order('main', { ...CSS, main: bad }), /core<main: \.mb-row:last-child \{ border-bottom \} < \.mb-row\.is-link/);
  //  admin.css 에 core 규칙을 같은 명시도로 다른 값으로 덮는 규칙을 더하면 관리 창 쪽도 잡는다
  assert.throws(() => checks.order('admin', { ...CSS, admin: CSS.admin + '\n.sm.btn{padding:1px}\n' }), /core<admin: \.btn\.sm \{ padding \} < \.sm\.btn/);
  //  메인 창 몫 파일끼리: 한 요소에 함께 붙는 클래스(.cal 과 .cal-mine)의 base 규칙을 cal 이 같은 명시도로 다른 값으로 덮으면 잡는다(열람 프레임에서도)
  const bad2 = { ...CSS, base: CSS.base + '\n.cal{letter-spacing:1px}\n', cal: CSS.cal + '\n.cal-mine{letter-spacing:2px}\n' };
  assert.throws(() => checks.order('frame', bad2), /base<cal: \.cal \{ letter-spacing \} < \.cal-mine/);
  assert.throws(() => checks.order('main', bad2), /base<cal: \.cal \{ letter-spacing \} < \.cal-mine/);
});

test('web-split(13-b): 화면 비교가 찾은 순서 뒤집힘은 원래 값으로 되돌려져 있다(열람 칸 어두운 hover, 거르기 목록 초점 테, 끄는 과제 줄의 여백과 자리)', () => {
  const need = [
    ['cal', 'html.dark body[data-peer] .cell:hover{ background:var(--fill) }'],
    ['base', '.fb-opts:focus-visible{outline:2px solid var(--accent);outline-offset:2px}'],
    ['main', '.cat-row.cat-drag-ghost{padding:8px 12px;position:fixed}'],
  ];
  for (const [f, n] of need) assert.ok(CSS[f].includes(n), f + '.css 에 되돌림 규칙이 없다: ' + n);
});
test('web-split 변이⑬-c: 열람 칸 어두운 hover 되돌림을 지우면 (13)이 잡는다(메인 창과 열람 프레임)', () => {
  const bad = { ...CSS, cal: mutate(CSS.cal, 'html.dark body[data-peer] .cell:hover{ background:var(--fill) }', '') };
  assert.throws(() => checks.order('main', bad), /html\.dark \.cell:hover/);
  assert.throws(() => checks.order('frame', bad), /html\.dark \.cell:hover/);
});
test('web-split 변이⑬-d: 끄는 과제 줄의 자리(position:fixed) 되돌림을 지우면 (13)이 잡는다(마크업이 아니라 스크립트가 붙이는 클래스)', () => {
  const bad = { ...CSS, main: mutate(CSS.main, '.cat-row.cat-drag-ghost{padding:8px 12px;position:fixed}', '.cat-row.cat-drag-ghost{padding:8px 12px}') };
  assert.throws(() => checks.order('main', bad), /cal<main: \.cat-drag-ghost \{ position \} < \.cat-row/);
});

// (14-b) 창 크기 리스너 중 달력 몫(오늘 패널 묶음 머리의 붙음 표시 dpStuckSoon)은 열람 프레임에도 걸린다(H-B5).
//  bindMain 에 남아 있으면 열람 프레임에서 창 폭이 바뀌어도 그림자가 그대로 남는다(화면 회귀 검사가 380 폭에서 찾았다).
function resizeListeners(w, js = JS) { return winJs(w, js).join('\n').split("window.addEventListener('resize', dpStuckSoon)").length - 1; }
test('web-split(14-b): 오늘 패널 붙음 표시의 창 크기 리스너(dpStuckSoon)가 메인과 열람 프레임에 한 번씩 걸린다', () => {
  assert.deepStrictEqual({ main: resizeListeners('main'), frame: resizeListeners('frame') }, { main: 1, frame: 1 }, 'dpStuckSoon 창 크기 리스너가 창마다 한 번이 아니다');
});
test('web-split 변이⑭-b: 리스너를 main.js 의 bindMain 으로 되돌리면 (14-b)가 잡는다', () => {
  const line = "  window.addEventListener('resize', dpStuckSoon);";
  const i = JS.cal.indexOf(line); assert.ok(i >= 0, '변이 준비 실패');
  const cal = JS.cal.slice(0, i) + JS.cal.slice(JS.cal.indexOf('\n', i) + 1);
  const m = { ...JS, cal, main: JS.main.replace('function bindMain(){\n', 'function bindMain(){\n' + line + '\n') };
  assert.deepStrictEqual({ main: resizeListeners('main', m), frame: resizeListeners('frame', m) }, { main: 1, frame: 0 });
});

// ── jsdom 부팅 ─────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('web-split(10)(13): jsdom 미설치, 실제 창 문서 부팅을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  //  창 하나를 띄운다. 잡히지 않은 오류(jsdomError), console.error, 처리되지 않은 Promise 거절을 모은다.
  function boot(doc, url) {
    const posted = [], errors = [];
    const vc = new jsdomMod.VirtualConsole();
    vc.on('jsdomError', (e) => errors.push('오류: ' + String(e && (e.message || e)).split('\n')[0]));
    vc.on('error', (...a) => errors.push('console.error: ' + a.map((x) => String(x && x.stack || x)).join(' ').split('\n')[0].slice(0, 200)));
    const dom = new JSDOM(doc, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc,
      beforeParse(win) {
        win.chrome = { webview: { postMessage: (s) => posted.push(String(s)), addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.__realClose = win.close;
        win.close = () => {};   // 창 닫기 요청(관리 창 닫기)은 시험에서 아무 일도 하지 않는다
        win.addEventListener('unhandledrejection', (e) => errors.push('처리되지 않은 거절: ' + String(e && e.reason && (e.reason.stack || e.reason)).split('\n')[0]));
      },
    });
    const w = dom.window;
    return { w, d: w.document, errors, posted, ev: (c) => w.eval(c), close: () => { try { w.__realClose.call(w); } catch (_) {} },
      cmds: () => posted.map((s) => { try { return JSON.parse(s).cmd; } catch (_) { return '?'; } }) };
  }

  // (10) 관리 창 메뉴 조작. 가짜 호스트 회신과 메뉴마다 할 일, 기대 명령.
  const ROW = (uid, name, secId, sec, stId, st) => ({ uid, common_name: name, project_name: '사업 ' + uid, contract_name: '계약 ' + uid,
    customer: '(예시) 발주처 ' + uid, customerId: Number(uid), section: sec, sectionId: secId, status: st, statusId: stId,
    start_date: '2026-01-01', end_date: '2026-12-31', dev_start_date: '', dev_end_date: '' });
  const PROJECTS = [ROW('1', '(예시) 관제', 1, '일반계약', 1, '진행중'), ROW('2', '(예시) 관측', 1, '일반계약', 1, '진행중'), ROW('3', '(예시) 시험', 1, '일반계약', 1, '진행중')];
  const ROSTER = { found: true, admin: true, includeInactive: false,
    units: [{ orgId: 1, name: '(예시) 본부', parentId: null }, { orgId: 2, name: '(예시) 시험팀', parentId: 1 }],
    titles: [{ titleId: 1, name: '선임' }, { titleId: 2, name: '책임' }],
    members: [{ userId: 11, loginId: 'zzA', name: 'zz가', title: '선임', titleId: 1, orgUnit: '(예시) 시험팀', orgId: 2, isActive: true, sortOrder: 10, editRole: 'editor', viewScope: 'self' },
              { userId: 12, loginId: 'zzB', name: 'zz나', title: '책임', titleId: 2, orgUnit: '(예시) 시험팀', orgId: 2, isActive: true, sortOrder: 20, editRole: 'editor', viewScope: 'self' }] };
  const ORG = { found: true, admin: true,
    titles: [{ titleId: 1, name: '선임', active: true, users: 1 }, { titleId: 2, name: '책임', active: true, users: 1 }, { titleId: 3, name: '수석', active: false, users: 0 }, { titleId: 4, name: '전임', active: true, users: 0 }],
    units: [{ orgId: 1, name: '(예시) 본부', parentId: null, active: true, users: 0 }, { orgId: 2, name: '(예시) 시험팀', parentId: 1, active: true, users: 2 },
            { orgId: 3, name: '(예시) 둘째팀', parentId: 1, active: true, users: 0 }, { orgId: 4, name: '(예시) 옛팀', parentId: 1, active: false, users: 0 }, { orgId: 5, name: '(예시) 빈팀', parentId: 1, active: true, users: 0 }] };
  const TRASH = { found: true, admin: true,
    projects: [{ key: 'p9', name: '(예시) 숨긴 과제', refs: 0, deletable: true }], customers: [{ key: '9', name: '(예시) 숨긴 발주처', refs: 0, deletable: true }],
    sections: [], statuses: [], users: [{ key: '19', name: 'zz퇴사', refs: 0, deletable: true }] };
  const LIST = (rows) => JSON.stringify(rows);
  const REPLIES = `{
    userInfoGet: { ok: true, info: { name: '시험가', edit_role: 'admin', is_active: 1 } },
    membersGet: { ok: true, data: ${JSON.stringify(ROSTER)} },
    orgTitleGet: { ok: true, data: ${JSON.stringify(ORG)} },
    trashGet: { ok: true, data: ${JSON.stringify(TRASH)} },
    loadCustomersFull: { ok: true, list: ${JSON.stringify(LIST([{ id: 1, name: '(예시) 발주처 1' }, { id: 2, name: '(예시) 발주처 2' }]))} },
    getCodesFull: { ok: true, list: ${JSON.stringify(LIST([{ id: 1, name: '일반계약', sort: 10 }, { id: 2, name: '선진행', sort: 20 }]))} },
    customerRefCount: { ok: true, n: 0, count: 0 },
    codeRefCount: { ok: true, n: 0, count: 0 },
    roomsFull: { ok: true, msg: '', list: ${JSON.stringify(LIST([{ id: 1, name: '대회의실', sort: 10 }, { id: 2, name: '소회의실', sort: 20 }]))} },
    broadcastList: { ok: true, rows: [] },
    broadcastSend: { ok: true, id: 1, n: 3 },
    exportProjectsXlsx: { ok: true, msg: '', path: 'C:\\\\zz\\\\과제.xlsx' },
    projectReorder: { ok: true, msg: '' },
  }`;
  //  메뉴마다: 고르기, 조작 단계(식), 기대 명령(호스트 왕복 hostRequest 와 보내기만 하는 hpost 를 합친 이름 집합).
  //  기대 명령은 가르기 전 한 파일(ce0f120)의 같은 조작이 보내던 이름이다(손으로 적은 표).
  const MENU_OPS = [
    { item: 'members', expect: ['saveUser', 'setUserActive', 'saveUserOrder'], steps: [
      ['검색', "var q = $('#uaSearch'); q.value = 'zz가'; q.dispatchEvent(new Event('input', { bubbles: true }))"],
      ['검색 지우기', "var q = $('#uaSearch'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }))"],
      ['편집 폼 열기', "$('#uaList [data-uop=\"edit\"][data-uid=\"11\"]').click()"],
      ['편집 폼 저장', "$('#userEdName').value = 'zz가2'; $('#userEdSave').click()"],
      ['편집 폼 닫기', "closeModal('#userEditModal')"],
      ['퇴사 처리(확인 창)', "userEdOpen(12); $('#userEdActive').click()"],
      ['확인', "$('#cfOk').click()"],
      ['편집 폼 닫기2', "if(isOverlayOpen($('#userEditModal'))) closeModal('#userEditModal')"],
      ['순서 편집 켜기', "$('#uaOrderEdit').click()"],
      ['한 칸 아래로', "var b = $('#uaList [data-uop=\"down\"]'); if(!b) throw new Error('아래로 단추 없음'); b.click()"],
      ['순서 저장', "var s = [].find.call(document.querySelectorAll('#uaAdmin button'), function(x){ return /저장/.test(x.textContent) && !x.disabled; }); if(!s) throw new Error('순서 저장 단추 없음'); s.click()"],
    ] },
    { item: 'title', expect: ['orgTitleGet', 'titleAdd', 'titleRename', 'titleReorder', 'titleSetActive'], steps: [
      ['추가', "var i = $('#otNewName'); i.value = 'zz직급'; i.dispatchEvent(new Event('input', { bubbles: true })); $('#otAddBtn').click()"],
      ['순서', "$('#otList [data-otop=\"down\"][data-otkey=\"1\"]').click()"],
      ['이름변경', "$('#otList [data-otop=\"rename\"][data-otkey=\"2\"]').click(); var i = $('#otList input'); i.value = '책임2'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))"],
      ['이름변경 닫기', "var c = [].find.call(document.querySelectorAll('#otList button'), function(x){ return x.textContent === '취소'; }); if(c) c.click()"],
      ['숨김(확인 창)', "$('#otList [data-otop=\"hide\"][data-otkey=\"4\"]').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
    { item: 'unit', expect: ['orgTitleGet', 'unitAdd', 'unitRename', 'unitReorder', 'unitSetActive', 'unitMove'], steps: [
      ['탭 직급으로', "$('#otTabTitle').click()"],
      ['탭 소속으로', "$('#otTabUnit').click()"],
      ['추가', "var s = $('#otNewParent'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); var i = $('#otNewName'); i.value = 'zz팀'; i.dispatchEvent(new Event('input', { bubbles: true })); $('#otAddBtn').click()"],
      ['순서', "$('#otList [data-otop=\"down\"][data-otkey=\"2\"]').click()"],
      ['이름변경', "$('#otList [data-otop=\"rename\"][data-otkey=\"3\"]').click(); var i = $('#otList input'); i.value = '(예시) 셋째팀'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))"],
      ['이름변경 닫기', "var c = [].find.call(document.querySelectorAll('#otList button'), function(x){ return x.textContent === '취소'; }); if(c) c.click()"],
      ['상위 변경', "$('#otList [data-otop=\"move\"][data-otkey=\"3\"]').click(); var s = $('#otList select'); if(!s) throw new Error('상위 고르기 없음'); s.value = String([].map.call(s.options, function(o){ return o.value; }).filter(function(v){ return v && v !== '1'; })[0] || '2'); s.dispatchEvent(new Event('change', { bubbles: true })); var ok = [].find.call(document.querySelectorAll('#otList button'), function(x){ return x.textContent === '적용'; }); if(!ok) throw new Error('적용 단추 없음'); ok.click()"],
      ['숨김(확인 창)', "$('#otList [data-otop=\"hide\"][data-otkey=\"5\"]').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
    { item: 'gone', expect: ['trashGet', 'orgTitleGet', 'trashRestore', 'titleSetActive'], steps: [
      ['구성원 복구', "var b = $('#trList [data-top=\"restore\"]'); if(!b) throw new Error('복구 단추 없음'); b.click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
      ['직급 탭', "var t = $('#trTabs [data-trtab=\"title\"]'); if(!t) throw new Error('직급 탭 없음'); t.click()"],
      ['직급 복구', "var b = $('#trList [data-top=\"restore\"]'); if(!b) throw new Error('직급 복구 단추 없음'); b.click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
    { item: 'projects', expect: ['exportProjectsXlsx', 'saveProject', 'setProjectActive', 'projectReorder'], steps: [
      ['검색', "var q = $('#offSearch'); q.value = '관제'; q.dispatchEvent(new Event('input', { bubbles: true }))"],
      ['검색 초기화', "$('#offReset').click()"],
      ['줄 고르기', "offSelect('db-1')"],
      ['엑셀 내보내기', "$('#offExport').click()"],
      ['새 과제 폼 열기', "$('#offNew').click()"],
      ['폼 닫기', "closeModal('#officialEditModal')"],
      ['편집 폼 열기', "var b = $('#offDetail [data-offedit]'); if(!b) throw new Error('편집 단추 없음'); b.click()"],
      ['편집 저장', "$('#offEdNote').value = 'zz메모'; $('#offEdSave').click()"],
      ['저장 회신(호스트 대역)', "__projectSaved(true, '저장했습니다')"],
      ['숨김(확인 창)', "if(isOverlayOpen($('#officialEditModal'))) closeModal('#officialEditModal'); var b = $('#offDetail [data-offhide]'); if(!b) throw new Error('숨김 단추 없음'); b.click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
      ['숨김 회신(호스트 대역)', "__projectSaved(true, '숨겼습니다')"],
      ['순서(⋯ 메뉴)', "$('#offList [data-offmore=\"db-2\"]').click(); var m = document.querySelector('[data-offmv=\"up\"]'); if(!m) throw new Error('순서 메뉴 없음'); m.click()"],
      ['구분 관리 문', "$('#offCustMgr') && 1"],
    ] },
    { item: 'cust', expect: ['loadCustomersFull', 'addCustomer', 'renameCustomer', 'setCustomerActive'], steps: [
      ['추가', "$('#custNewName').value = '(예시) 새 발주처'; $('#custAddBtn').click()"],
      ['이름변경', "$('#custList [data-custedit=\"2\"]').click(); var i = $('#custList .cust-edit input'); i.value = '(예시) 발주처 둘'; $('#custList [data-custsave]').click()"],
      ['숨김(확인 창)', "$('#custList [data-custhide=\"2\"]').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
    { item: 'section', expect: ['getCodesFull', 'codeAdd', 'codeRename', 'codeReorder', 'codeSetActive'], steps: [
      ['추가', "$('#codeNewName').value = 'zz구분'; $('#codeAddBtn').click()"],
      ['순서', "$('#codeList [data-codedown=\"1\"]').click()"],
      ['이름변경', "$('#codeList [data-codeedit=\"2\"]').click(); var i = $('#codeList .cust-edit input'); i.value = '선진행2'; $('#codeList [data-codesave]').click()"],
      ['숨김(확인 창)', "$('#codeList [data-codehide=\"2\"]').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
      ['상태 탭', "$('#codeTabStatus').click()"],
    ] },
    { item: 'status', expect: ['getCodesFull'], steps: [
      ['구분 탭', "$('#codeTabSection').click()"],
    ] },
    { item: 'trash', expect: ['trashGet', 'trashRestore', 'trashDelete'], steps: [
      ['과제 복구', "var b = $('#trList [data-top=\"restore\"]'); if(!b) throw new Error('복구 단추 없음'); b.click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
      ['발주처 탭', "var t = $('#trTabs [data-trtab=\"customer\"]'); if(!t) throw new Error('발주처 탭 없음'); t.click()"],
      ['영구 삭제(입력 확인)', "var b = $('#trList [data-top=\"delete\"]'); if(!b) throw new Error('영구 삭제 단추 없음'); b.click()"],
      ['입력 확인', "if(isOverlayOpen($('#confirmTypedModal'))){ var i = $('#ctInput'); var want = ($('#confirmTypedModal').textContent.match(/'([^']+)'/) || [])[1] || '(예시) 숨긴 발주처'; i.value = want; i.dispatchEvent(new Event('input', { bubbles: true })); $('#ctOk').click(); }"],
    ] },
    { item: 'rooms', expect: ['roomsFull', 'roomAdd', 'roomReorder', 'roomRename', 'roomDelete'], steps: [
      ['추가', "$('#raNewName').value = '4층 회의실'; $('#raAddBtn').click()"],
      ['순서', "$('#raList [data-radown=\"1\"]').click()"],
      ['이름변경', "$('#raList [data-raedit=\"2\"]').click(); var i = $('#raList .cust-edit input'); i.value = '소회의실B'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))"],
      ['삭제(확인 창)', "$('#raList [data-radel=\"2\"]').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
    { item: 'broadcast', expect: ['broadcastList', 'broadcastSend'], steps: [
      ['보내기', "$('#bcTitle').value = 'zz알림'; $('#bcBody').value = '본문'; $('#bcTitle').dispatchEvent(new Event('input', { bubbles: true })); $('#bcSend').click()"],
      ['확인', "if(isOverlayOpen($('#confirmModal'))) $('#cfOk').click()"],
    ] },
  ];
  async function adminOps(doc, url = PAGES.admin.url, only = null) {
    const X = boot(doc, url);
    const fails = [], sent = {};
    //  창 안 async 함수에서 난 오류(await 뒤 ReferenceError 등)는 jsdom 창이 아니라 Node 의 처리되지 않은 거절로 온다. 이 시나리오 동안 받아 센다
    const onRej = (e) => X.errors.push('처리되지 않은 거절: ' + String(e && (e.stack || e.message) || e).split('\n')[0]);
    process.on('unhandledRejection', onRej);
    try {
      X.ev("window.$ = function(s){ return document.querySelector(s); }; window.__calls = [];");
      X.ev(`window.__REP = ${REPLIES}; hostRequest = function(cmd, params){ __calls.push(cmd); var r = __REP[cmd]; return Promise.resolve(r ? JSON.parse(JSON.stringify(r)) : { ok: true, msg: '시험 회신' }); };`);
      X.ev(`__applyProjects(${JSON.stringify(JSON.stringify(PROJECTS))}); __applyCodes(${JSON.stringify(JSON.stringify([{ id: 1, name: '일반계약' }]))}, ${JSON.stringify(JSON.stringify([{ id: 1, name: '진행중' }]))}, '[]'); __applyCustomers(${JSON.stringify(JSON.stringify([{ id: 1, name: '(예시) 발주처 1' }]))});`);
      X.ev(`__adminWinOpen(${JSON.stringify({ item: 'members', me: { loginId: 'zz_tester', name: '시험가', title: '선임', orgUnit: '(예시) 시험팀' } })})`);
      await settle(150);
      if (X.errors.length) fails.push('부팅 오류: ' + X.errors.join(' / '));
      for (const m of MENU_OPS) {
        if (only && !only.includes(m.item)) continue;
        const c0 = X.ev('__calls.length'), p0 = X.posted.length, e0 = X.errors.length;
        try { X.ev(`ahSelect(${JSON.stringify(m.item)})`); } catch (e) { fails.push(`${m.item} 고르기: ${e && e.message || e}`); }
        await settle(150);
        if (!X.d.querySelector('#ahSlot > .overlay.docked')) fails.push(`${m.item}: 도킹된 창이 없다`);
        for (const [label, code] of m.steps) {
          try { X.ev(code); } catch (e) { fails.push(`${m.item} ${label}: ${e && e.message || e}`); }
          await settle(120);
        }
        if (X.errors.length > e0) fails.push(`${m.item} 오류: ` + X.errors.slice(e0).join(' / '));
        const got = new Set([...X.ev('__calls.slice(' + c0 + ')'), ...X.cmds().slice(p0)]);
        sent[m.item] = [...got];
        const missing = m.expect.filter((c) => !got.has(c));
        if (missing.length) fails.push(`${m.item}: 기대한 명령을 보내지 않았다: ${missing.join(', ')} (보낸 것: ${[...got].join(', ')})`);
      }
    } finally { await settle(30); process.off('unhandledRejection', onRej); X.close(); }
    return { fails, sent };
  }
  test('web-split(10): 관리 창 문서만으로 메뉴 11개의 주요 조작을 돌리면 잡히지 않은 오류가 0 이고 보낸 명령이 가르기 전과 같다', async () => {
    const r = await adminOps(adminDoc);
    assert.deepStrictEqual(r.fails, [], '실패:\n' + r.fails.join('\n') + '\n보낸 명령: ' + JSON.stringify(r.sent));
  });
  test('web-split 변이⑩: 관리 메뉴 조작 길에 main 의 함수를 부르는 줄을 넣으면(관리 창에 없음) (10)이 잡는다', async () => {
    //  발주처 추가 성공 뒤 메인 화면 함수를 부르는 꼴(합친 글에서는 돌던 종류의 결함)
    const bad = mutate(adminDoc, "hpost({ cmd: 'loadCustomers' });                                  // 편집 폼 드롭다운 최신화(dbCustomers)",
      "hpost({ cmd: 'loadCustomers' }); renderAll();");
    const r = await adminOps(bad, PAGES.admin.url, ['cust']);
    assert.match(r.fails.join('\n'), /renderAll is not defined/);
    //  명령 이름이 바뀌면 기대 표가 잡는다
    const renamed = mutate(adminDoc, "codeSend('codeAdd'", "codeSend('codeAddZz'");
    const r2 = await adminOps(renamed, PAGES.admin.url, ['section']);
    assert.match(r2.fails.join('\n'), /section: 기대한 명령을 보내지 않았다: codeAdd/);
  });

  // (13) 실제 메인 문서로 구성원 보기 마지막 행의 선(core.css 와 main.css 사이 순서, 2026-12-15)
  function lastRowBorder(doc) {
    const X = boot(doc, 'https://tcapp.local/');
    try {
      X.ev("renderMembers([{ loginId: 'zzA', name: 'zz가', canViewSchedule: true }, { loginId: 'zzB', name: 'zz나', canViewSchedule: true }])");
      const rows = X.d.querySelectorAll('#mbList .mb-row');
      assert.strictEqual(rows.length, 2);
      assert.ok(rows[1].classList.contains('is-link'), '마지막 행이 누를 수 있는 행(is-link)이 아니다');
      const cs = (el) => X.w.getComputedStyle(el).borderBottom;
      return { first: cs(rows[0]), last: cs(rows[1]), errors: X.errors };
    } finally { X.close(); }
  }
  test('web-split(13): 메인 창 문서에서 구성원 보기 마지막 행(누를 수 있는 행)에 아래 선이 없다', () => {
    const r = lastRowBorder(mainDoc);
    assert.deepStrictEqual(r.errors, []);
    assert.match(r.first, /^1px solid/, '첫 행의 아래 선이 사라졌다(대조군)');
    assert.match(r.last, /^0(px)?\b/, '마지막 행에 아래 선이 남았다: ' + r.last);
  });
  test('web-split 변이⑬-b: main.css 의 되돌림 줄을 지우면 실제 문서에서 마지막 행에 선이 남는다', () => {
    const r = lastRowBorder(mutate(mainDoc, '.mb-row.is-link:last-child{border-bottom:0}', ''));
    assert.match(r.last, /^1px solid/);
  });

  // ── (14) 열람 창 문서(web/peer.html)와 열람 프레임 문서(web/peerframe.html), 단계 D ──────────────
  //  같은 조작을 옛 주소(메인 문서를 ?peerwin=1, ?peer=1 로 연 것, 가르기 전과 같은 코드 길)와 새 문서에 돌려
  //  잡히지 않은 오류 0, 부팅 명령, 걸음마다 나간 명령, 끝 상태가 같은지 본다. 다른 것은 프레임 주소 하나(H-D1)다.
  const ME = { userId: 7, loginId: 'zz_tester', name: '시험가', title: '선임', orgUnit: '시험팀' };
  const PEER_STUB = `hostRequest = function(cmd){ var R = {
    peerSchedule: { ok:true, allowed:true, categories:[{ id:'db-1', name:'가짜과제', color:'#336699', source:'db' }], entries:[{ id:'e1', date:'2026-12-15', title:'가짜 일정', categoryId:'db-1', allDay:true }], todos:[] },
    peerMine: { ok:true, entries:[] },
    membersGet: { ok:true, data:{ found:true, admin:false, includeInactive:false, units:[], titles:[], members:[{ userId:11, loginId:'zzA', name:'가', title:'선임', orgUnit:'시험팀', isActive:true }] } } };
    return Promise.resolve(R[cmd] ? JSON.parse(JSON.stringify(R[cmd])) : { ok:false, error:'대역: 회신 없음' }); }`;
  const key = (k) => `document.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`;
  const PEER_STEPS = [
    ['hostRequest 대역', PEER_STUB],
    ['__peerWinOpen', `__peerWinOpen(${JSON.stringify({ loginId: 'zzA', name: '가', me: ME })})`, 250],
    ['▾ 사람 바꾸기', `document.getElementById('pvSwitch').click()`, 200],
    ['Escape', key('Escape')],
    ['☆ 즐겨찾기', `document.getElementById('pvFav').click()`],
    ['__peerWinActivated', `__peerWinActivated()`],
    ['__versionGate 막힘, 풀림', `__versionGate({ state:'needUpdate' }); __versionGate({ state:'ok' })`, 250],
    ['__openUrl', `__openUrl('https://example.invalid/x')`],
  ];
  const PEER_PROBE = `JSON.stringify({ title: document.title, frameSrc: (document.querySelector('#pvHost iframe') || { getAttribute(){ return ''; } }).getAttribute('src'),
    picker: !!document.getElementById('peerPicker'), shell: !document.getElementById('peerWin').classList.contains('hidden'), fav: document.getElementById('pvFav').getAttribute('aria-pressed') })`;
  const FRAME_STATE = JSON.stringify({ categories: [{ id: 'db-1', name: '가짜과제', color: '#336699', source: 'db' }],
    entries: [{ id: 'e1', date: '2026-12-15', title: '가짜 일정', categoryId: 'db-1', allDay: true }, { id: 'm1', date: '2026-12-16', title: '내 겹', allDay: true, categoryId: null, _mine: true, recurExcept: [] }], todos: [], attendance: {} });
  const FRAME_STEPS = [
    ['__applyState', `__applyState(${JSON.stringify(FRAME_STATE)}, { peerName:'가', canWrite:false, view:{ y:2026, m:11, sel:'2026-12-15' }, mineCats:[] })`, 200],
    ['날짜 누르기', `(function(){ var c = document.querySelector('#grid .cell[data-date="2026-12-16"]') || document.querySelector('#grid .cell'); if(!c) throw new Error('칸 없음'); c.click(); })()`],
    ['다음 달, 오늘', `document.getElementById('btnNext').click(); document.getElementById('btnToday').click()`],
    ['방향키', key('ArrowRight')],
    ['주간 보기', `document.getElementById('btnCalViewWeek').click()`],
    ['월간 보기', `document.getElementById('btnCalViewMonth').click()`],
    ['검색 열기', `document.getElementById('btnSearch').click()`],
    ['검색어', `(function(){ var i = document.getElementById('sInput'); i.value = '가짜'; i.dispatchEvent(new Event('input', { bubbles:true })); })()`, 300],
    ['검색 결과 누르기', `(function(){ var r = document.querySelector('#sResults .s-row'); if(r) r.click(); })()`],
    ['Escape', key('Escape')],
    ['Escape(아무것도 안 열림)', key('Escape')],
    ['__peerSetMine', `__peerSetMine(JSON.stringify([{ id:'m2', date:'2026-12-17', title:'내 겹2', allDay:true, _mine:true, recurExcept:[] }]), '[]')`],
    ['읽기 전용 막음(새 기록)', `openQuickAdd('2026-12-15', 'event')`],
  ];
  const FRAME_PROBE = `JSON.stringify({ cells: document.querySelectorAll('#grid .cell').length, chips: document.querySelectorAll('#grid [data-id]').length,
    banner: (document.getElementById('peerBanner') || {}).textContent || '', view: peerViewNow(), peer: document.body.dataset.peer || '', host: document.body.classList.contains('host'),
    qaOpen: !!document.querySelector('#quickAdd:not(.hidden)'), sel: typeof selectedDate === 'string' ? selectedDate : '' })`;
  async function peerScenario(doc, url, steps, probe) {
    const V = boot(doc, url);
    try {
      await settle(150);
      V.w.__closes = 0; V.w.close = () => { V.w.__closes++; };   // 창 닫기 요청(근태 창의 Esc)은 수만 센다
      const out = { boot: V.cmds().join(','), steps: [], errors: [] };
      for (const [name, code, wait] of steps) {
        const n0 = V.posted.length;
        try { V.ev(code); } catch (e) { V.errors.push(name + ': ' + String(e && e.message || e).split('\n')[0]); }
        await settle(wait || 60);
        out.steps.push(name + (V.w.__closes ? ' (창 닫기 ' + V.w.__closes + ')' : '') + ' > ' + V.posted.slice(n0).map((s) => { try { return JSON.parse(s).cmd; } catch (_) { return '?'; } }).join(','));
      }
      out.probe = JSON.parse(V.ev(probe));
      out.errors = V.errors.slice();
      out.has = Object.fromEntries(['renderAll', 'pcInit', 'atInit', 'peerWinBoot', 'bindCal', 'bindMain', 'openCatModal', 'atEscape', 'pkOpen', 'attendWinBoot', 'keyEscapeWin', 'atKindSet'].map((n) => [n, V.ev('typeof ' + n)]));
      return out;
    } finally { V.close(); }
  }
  const peerDoc = loadPageSource('peer'), frameDoc = loadPageSource('peerframe');
  const OLD_PEER = 'https://tcapp.local/index.html?peerwin=1', OLD_FRAME = 'https://tcapp.local/index.html?peer=1';
  const peerChecks = {
    async shell(doc) {
      const a = await peerScenario(mainDoc, OLD_PEER, PEER_STEPS, PEER_PROBE), b = await peerScenario(doc, PAGES.peer.url, PEER_STEPS, PEER_PROBE);
      assert.deepStrictEqual(b.errors, [], '열람 창 문서에서 오류가 났다');
      assert.deepStrictEqual(a.errors, [], '옛 주소(메인 문서 ?peerwin=1)에서 오류가 났다');
      assert.strictEqual(b.boot, 'peerWinReady', '열람 창 문서의 부팅 명령이 peerWinReady 하나가 아니다');
      assert.deepStrictEqual(b.steps, a.steps, '열람 창 문서와 옛 주소의 걸음마다 나간 명령이 다르다');
      assert.strictEqual(a.probe.frameSrc, '/index.html?peer=1', '옛 주소의 프레임이 메인 문서가 아니다');
      assert.strictEqual(b.probe.frameSrc, 'peerframe.html?peer=1', '열람 창 문서의 프레임이 열람 프레임 문서(peerframe.html?peer=1)가 아니다(H-D1)');
      assert.deepStrictEqual({ ...b.probe, frameSrc: '' }, { ...a.probe, frameSrc: '' }, '열람 창 문서의 끝 상태가 옛 주소와 다르다');
      //  열람 창 문서는 달력, 메인, 근태 코드를 읽지 않는다
      assert.deepStrictEqual(b.has, { renderAll: 'undefined', pcInit: 'undefined', atInit: 'undefined', peerWinBoot: 'function', bindCal: 'undefined', bindMain: 'undefined', openCatModal: 'undefined', atEscape: 'undefined', pkOpen: 'function', attendWinBoot: 'undefined', keyEscapeWin: 'undefined', atKindSet: 'undefined' },
        '열람 창 문서가 읽는 함수가 core, base, peer, peerwin 몫이 아니다');
    },
    async frame(doc) {
      const a = await peerScenario(mainDoc, OLD_FRAME, FRAME_STEPS, FRAME_PROBE), b = await peerScenario(doc, PAGES.peerframe.url, FRAME_STEPS, FRAME_PROBE);
      assert.deepStrictEqual(b.errors, [], '열람 프레임 문서에서 오류가 났다');
      assert.deepStrictEqual(a.errors, [], '옛 주소(메인 문서 ?peer=1)에서 오류가 났다');
      assert.strictEqual(b.boot, '', '열람 프레임이 부팅에서 호스트에 무언가 보냈다(그 사람 자료는 부모가 넣는다)');
      assert.deepStrictEqual(b.steps, a.steps, '열람 프레임 문서와 옛 주소의 걸음마다 나간 명령이 다르다');
      assert.deepStrictEqual(b.probe, a.probe, '열람 프레임 문서의 끝 상태(격자, 배너, 보던 달, body.host, 읽기 전용)가 옛 주소와 다르다');
      assert.ok(b.probe.cells >= 35 && b.probe.peer === '1' && b.probe.host && !b.probe.qaOpen, '열람 프레임이 그 사람 달력을 읽기 전용으로 그리지 않았다');
      assert.deepStrictEqual(b.has, { renderAll: 'function', pcInit: 'undefined', atInit: 'undefined', peerWinBoot: 'undefined', bindCal: 'function', bindMain: 'undefined', openCatModal: 'undefined', atEscape: 'undefined', pkOpen: 'undefined', attendWinBoot: 'undefined', keyEscapeWin: 'undefined', atKindSet: 'undefined' },
        '열람 프레임 문서가 읽는 함수가 core, base, cal, peerframe 몫이 아니다');
    },
  };
  test('web-split(14): 열람 창 문서(web/peer.html?peerwin=1)는 오류 0, 부팅 명령 peerWinReady, 걸음마다 명령과 끝 상태가 옛 주소와 같고 프레임은 peerframe.html?peer=1 이다', () => peerChecks.shell(peerDoc));
  test('web-split(14): 열람 프레임 문서(web/peerframe.html?peer=1)는 오류 0, 부팅 명령 없음, 걸음마다 명령과 끝 상태(격자, 배너, 보던 달)가 옛 주소와 같다', () => peerChecks.frame(frameDoc));
  test('web-split 변이⑭: 열람 프레임의 Esc 가드(H-D2)나 알림 가드(H-D5)를 빼거나, 프레임 주소(H-D1)를 되돌리면 (14)가 잡는다', async () => {
    const noEsc = frameDoc.replace("if(typeof pcEscape === 'function' && pcEscape()){", 'if(pcEscape()){');
    assert.ok(noEsc !== frameDoc, '변이 준비 실패: Esc 가드');
    await assert.rejects(peerChecks.frame(noEsc), /pcEscape is not defined/);
    const noRem = frameDoc.replace("if(typeof pushReminders === 'function') pushReminders();", 'pushReminders();');
    assert.ok(noRem !== frameDoc, '변이 준비 실패: 알림 가드');
    await assert.rejects(peerChecks.frame(noRem), /열람 프레임/);
    const oldSrc = peerDoc.replace("window.__peerFrameSrc = 'peerframe.html?peer=1';", '');
    assert.ok(oldSrc !== peerDoc, '변이 준비 실패: 프레임 주소');
    await assert.rejects(peerChecks.shell(oldSrc), /H-D1/);
  });

  // ── (15) 근태 창 문서(web/attend.html), 단계 C ──────────────────────────────────────────
  //  같은 조작을 옛 주소(메인 문서를 ?win=attend 로 연 것, 가르기 전과 같은 코드 길)와 새 문서에 돌린다.
  //  Esc 는 core.js bindTail 이 keyEscapeMain 대신 keyEscapeWin(attendwin.js)을 부르고(H-C1), 둘 다 atEscape 로 창을 닫는다.
  const AT_STUB = `hostRequest = function(cmd){ var R = {
    reportDailyList: { ok:true, rows:[] }, reportWeeklyList: { ok:true, rows:[] }, attendOpen: { ok:true } };
    return Promise.resolve(R[cmd] ? JSON.parse(JSON.stringify(R[cmd])) : { ok:false, error:'대역: 회신 없음' }); }`;
  const AT_DAY = { date: '2026-12-15', me: ME, projects: [{ key: 'db-1', name: '가짜과제', color: '#336699' }], source: { rows: [{ key: 'db-1', name: '가짜과제', color: '#336699', titles: ['가짜 일정'] }] } };
  const AT_WEEK = { kind: 'week', mon: '2026-12-14', me: ME, projects: [{ key: 'db-1', name: '가짜과제', color: '#336699' }] };
  const AT_STEPS = [
    ['hostRequest 대역', AT_STUB],
    ['__attendWinOpen 일간', `__attendWinOpen(${JSON.stringify(AT_DAY)})`, 200],
    ['메모 입력', `(function(){ var t = document.querySelector('#atBlocks textarea'); if(!t) throw new Error('메모 칸 없음'); t.value = '가짜 메모'; t.dispatchEvent(new Event('input', { bubbles:true })); })()`],
    ['과제 추가 메뉴 열고 닫기', `document.getElementById('atAdd').click(); ${key('Escape')}`],
    ['Escape(닫기와 같다)', key('Escape')],
    ['__attendWinOpen 주간', `__attendWinOpen(${JSON.stringify(AT_WEEK)})`, 200],
    ['탭 일간으로', `atwTab('day')`, 120],
    ['__attendSource', `__attendSource({ date:'2026-12-15', source:${JSON.stringify(AT_DAY.source)} })`],
    ['__netcusResult 실패', `__netcusResult(false, '가짜 실패')`],
    ['__reportDailySaved', `__reportDailySaved({ date:'2026-12-15', status:'1', overtime:0 })`],
    ['__versionGate 막힘, 풀림', `__versionGate({ state:'needUpdate' }); __versionGate({ state:'ok' })`, 120],
    ['__winCloseRequest', `__winCloseRequest()`],
    ['__attendWinHidden', `__attendWinHidden()`],
    ['__attendWinActivated', `__attendWinActivated()`],
  ];
  const AT_PROBE = `JSON.stringify({ title: document.title, atEd: !!document.getElementById('atEd') && !document.getElementById('atEd').classList.contains('hidden'),
    blocks: document.querySelectorAll('#atBlocks .at-blk, #atBlocks [data-bt]').length, tabs: !!document.querySelector('#atwTabs [data-atwtab]'),
    attendwin: document.documentElement.dataset.attendwin || '' })`;
  const attendDoc = loadPageSource('attend');
  const OLD_ATTEND = 'https://tcapp.local/index.html?win=attend';
  async function attendCheck(doc) {
    const a = await peerScenario(mainDoc, OLD_ATTEND, AT_STEPS, AT_PROBE), b = await peerScenario(doc, PAGES.attend.url, AT_STEPS, AT_PROBE);
    assert.deepStrictEqual(b.errors, [], '근태 창 문서에서 오류가 났다');
    assert.deepStrictEqual(a.errors, [], '옛 주소(메인 문서 ?win=attend)에서 오류가 났다');
    assert.strictEqual(b.boot, 'attendWinReady', '근태 창 문서의 부팅 명령이 attendWinReady 하나가 아니다');
    assert.deepStrictEqual(b.steps, a.steps, '근태 창 문서와 옛 주소의 걸음마다 나간 명령이나 창 닫기 요청이 다르다');
    assert.ok(b.steps.some((x) => /^Escape\(닫기와 같다\) \(창 닫기 1\)/.test(x)), '근태 창 문서에서 Esc 가 창을 닫지 않는다(H-C1)');
    assert.deepStrictEqual(b.probe, a.probe, '근태 창 문서의 끝 상태가 옛 주소와 다르다');
    assert.deepStrictEqual(b.has, { renderAll: 'undefined', pcInit: 'undefined', atInit: 'function', peerWinBoot: 'undefined', bindCal: 'undefined', bindMain: 'undefined', openCatModal: 'undefined', atEscape: 'function', pkOpen: 'undefined', attendWinBoot: 'function', keyEscapeWin: 'function', atKindSet: 'undefined' },
      '근태 창 문서가 읽는 함수가 core, base, attend, attendwin 몫이 아니다');
  }
  test('web-split(15): 근태 창 문서(web/attend.html?win=attend)는 오류 0, 부팅 명령 attendWinReady, 걸음마다 명령과 창 닫기, 끝 상태가 옛 주소와 같다', () => attendCheck(attendDoc));
  test('web-split 변이⑮: core.js 의 keyEscapeWin 갈래(H-C1)를 빼면 Esc 가 근태 창을 닫지 않아 (15)가 잡는다', async () => {
    const m = attendDoc.replace("      else if(typeof keyEscapeWin === 'function') keyEscapeWin(ev);\n", '');
    assert.ok(m !== attendDoc, '변이 준비 실패: keyEscapeWin 갈래');
    await assert.rejects(attendCheck(m), /근태 창 문서/);
  });
}
