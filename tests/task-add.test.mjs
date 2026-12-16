// 내 과제 창과 과제 추가 창(docs/TASK-ADD-UX.md D1~D18)의 웹 쪽 계약.
//
// 이 파일이 지키는 것:
//   (a) 정적: 내 과제 창은 목록만(입력 폼, 입구 카드, 안내 줄, 「DB」 배지, ▲▼ 없음) · 머리의 [＋ 과제 추가] · 열 머리글(과제, 구분, 건수) ·
//       수정 창, 합치기 창, 과제 추가 창(탭 둘, 표 칸 container 680/360) 마크업 · 버튼 문구 · 새 화면의 금지 문장부호.
//   (b) jsdom 런타임(위젯 모드): 목록 줄 구조와 구분 열 값 · ⋯ 메뉴 항목이 과제 종류마다 맞다(한 번에 하나, Esc, 바깥 클릭, 화살표) ·
//       줄을 누르면 수정 창 · 수정 저장(일반 이름 바꾸기, 줄바꿈은 공백, 공식 이름 불변, 같은 이름과 빈 이름 거절) ·
//       합치기 + 체크(일반 삭제, 공식 빼기, 기본은 체크 없음, 확인창 없음) · 빼기(사용 중 꺼짐, 0건 즉시, 시간이 있을 때만 확인) ·
//       순서 메뉴가 moveCategory 를 한 번 거쳐 한 번 저장 · 추가 창 공식 탭(가짜 카탈로그 주입: 표 줄, 그룹 접기, 펼침, [추가] 뒤 「✓ 내 과제」, 창은 열린 채) ·
//       일반 탭(추가 뒤 창이 닫힘) · 근태 창 진입이 일반 탭으로 연다 · 긴 이름 줄이기(앞부분 … 끝 8자).
//   (c) 변이: 핵심 줄을 되돌린 소스에서 같은 검사가 실패한다(빼기 즉시 → 확인창, 공식 추가 뒤 창 닫힘, 줄 클릭이 수정 창을 안 엶,
//       끝 8자 보존 제거, 일반 추가 뒤 창이 안 닫힘, 합치기 체크 무시).
//
// 검사 함수를 시험과 변이 시험이 함께 쓴다(같은 함수를 변이된 소스에 돌려 정말 잡는지 증명한다).
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

// 문서: 부팅과 정적 검사 모두 메인 창 문서(loadPageSource('main')). 메인 문서는 <style> 이 둘(core.css, main.css)이라
//   정적 검사의 CSS 는 문서의 <style> 을 모두 이어 본다.
const src = loadPageSource('main');

function mutate(from, to, base) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${from.slice(0, 80)}`);
  return out;
}
//  마크업 한 덩이: 그 overlay 의 여는 줄부터 다음 '<!-- =====' 또는 다음 overlay 앞까지
function block(app, id) {
  const i = app.indexOf(`<div class="overlay hidden" id="${id}">`);
  assert.ok(i > 0, `#${id} 마크업이 없다`);
  const ends = [app.indexOf('\n<!-- =====', i + 10), app.indexOf('\n<div class="overlay', i + 10)].filter((x) => x > 0);
  return app.slice(i, Math.min(...ends));
}
const PUNCT = [[/—/, '엠 대시'], [/–/, 'en 대시'], [/「|」/, '낫표'], [/(^|\s)·|·(\s|$)/, '띄어 쓴 가운데 점']];
//  HTML 주석과 JS 주석을 걷은 글(문자열 리터럴은 남긴다)
const noHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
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
const NEW_FNS = ['catRowHtml', 'catMenuHtml', 'renderCatModal', 'openCatMoveModal', 'runCatMove', 'catUnsub', 'catDelete', 'saveCatEdit',
  'openCatEdit', 'ceGrow', 'caColsCommon', 'caAddTable', 'caDetailHtml', 'renderCaList', 'caRefilter', 'openCatAdd', 'catAddOfficial', 'catAddOwn', 'catAnnounce'];

/* ── (a) 정적 ──────────────────────────────────────────────────────────── */

const statics = {
  //  내 과제 창 = 목록만(D1, D2, D17)
  myTasksMarkup(app) {
    const m = block(app, 'categoryModal');
    assert.ok(/<button type="button" class="cat-add" id="btnCatAdd"><span class="cat-plus" aria-hidden="true">\+<\/span>과제 추가<\/button>/.test(m), '목록 아래에 [+ 과제 추가] 가 없다(D1)');
    //  2026-11-18 공용 표 2차: 열 머리글(#catHead)은 공용 표(catTable)가 열 정의로 그린다
    const tb = extractFunction(app, 'catTable');
    assert.ok(/headAttrs: 'id="catHead"'/.test(tb) && /label: '과제'/.test(tb) && /label: '일정'/.test(tb) && /label: '할 일'/.test(tb) && !/ch-kind|건수/.test(m + tb), '열 머리글(과제, 일정, 할 일)이 없거나 옛 구분, 건수 칸이 남았다(D2, CAT-COUNTS-SPLIT)');
    assert.ok(/<div id="catList" role="group"/.test(m), '목록 칸(#catList)이 없다');
    for (const gone of ['id="cName"', 'id="cDesc"', 'id="cPalette"', 'id="btnCatSave"', 'id="btnCatCancelEdit"', 'id="btnOfficialOpen"', 'id="offEntryMeta"', 'id="catOrderHint"', 'class="cat-form"', 'cat-sec-lb'])
      assert.ok(!app.includes(gone), `없앤 입력 폼, 입구 카드, 안내 줄이 남았다: ${gone}(D1)`);
    assert.ok(!/개인과 공식\(DB\) 통합 목록|순서는 보고서·필터에 그대로 반영됩니다|공식 과제\(DB\) 찾아보기/.test(app), '없앤 안내 문구가 남았다(D1)');
    assert.ok(!/btnRelinkOpen|modal-foot/.test(m), '내 과제 창에 푸터나 하단 연결 버튼이 남았다(연결은 줄 ⋯ 메뉴, D8)');
    const rl = noHtmlComments(block(app, 'relinkModal'));
    assert.ok(!/기존 과제 재연결|개인 과제/.test(rl + noHtmlComments(m)), '연결 창이나 내 과제 창에 「기존 과제 재연결」「개인 과제」가 남았다(D8, D17)');
    assert.ok(/<h2>공식 과제로 연결<\/h2>/.test(rl), '연결 창 제목이 「공식 과제로 연결」이 아니다(D8)');
    //  2026-11-18 공용 표 2차: 줄 칸은 공용 표 열 정의(catTable)와 기록 수 기억(catU)이다. catRowHtml 은 그 줄 html 을 돌려줄 뿐
    const row = stripJs(app.slice(app.indexOf('function catRowHtml(c){'), app.indexOf('\n}\n', app.indexOf('function catRowHtml(c){')) + 3));
    assert.ok(!/cat-badge|>DB<|data-act="(up|down|edit|del|unsub|movedata)"|▲|▼|🔒/.test(row), '줄에 「DB」 배지, ▲▼, 옛 버튼, 잠금 아이콘이 남았다(D2, D17)');
    assert.ok(/const CAT_KIND_LABEL = \{ official: '공식', default: '기본', personal: '일반' \};/.test(app), '구분 열의 말이 공식, 기본, 일반이 아니다(D17)');
    assert.ok(row.includes('삭제됨') && row.includes('c.dbGone'), 'DB 에서 사라진 공식 과제를 구분 칸에 「삭제됨」으로 보이지 않는다');
    //  두 칸 숫자는 catUsageSplit(빼기 관문 catUsageCount 의 두 항)에서 나온다(docs/CAT-COUNTS-SPLIT.md)
    assert.ok(row.includes('catUsageSplit(c.id)') && row.includes('${u.ev}') && row.includes('${u.td}') && !row.includes('}건'), '기록 수가 catUsageSplit(빼기 관문과 같은 셈)의 일정, 할 일 두 칸이 아니거나 「건」이 붙었다');
    assert.ok(extractFunction(app, 'catUsageCount').includes('const v = catUsageSplit(id); return v.ev + v.td;'), '빼기 관문 합계가 두 칸 숫자의 합이 아니다');
  },
  //  수정 창, 합치기 창, 추가 창 마크업과 버튼 문구(D4, D6, D9~D16)
  dialogsMarkup(app) {
    const e = block(app, 'catEditModal');
    assert.ok(/<textarea id="ceName" rows="1" maxlength="60"/.test(e), '수정 창 이름 칸이 한 줄에서 시작하는 60자 textarea 가 아니다(D4)');
    assert.ok(/id="cePalette" data-pal/.test(e) && /id="ceDesc" maxlength="200"/.test(e) && /id="ceSave"[^>]*>저장</.test(e), '수정 창의 색상, 메모, 저장이 없다');
    assert.ok(/<h2>과제 수정<\/h2>/.test(e));
    const mv = block(app, 'catMoveModal');
    assert.ok(/<h2>다른 과제와 합치기<\/h2>/.test(mv) && /id="cmvRun" type="button">합치기<\/button>/.test(mv), '합치기 창 제목이나 버튼이 「다른 과제와 합치기」「합치기」가 아니다(D6)');
    assert.ok(/<input type="checkbox" id="cmvAfter">/.test(mv), '합치기 창에 체크가 없다(D6)');
    assert.ok(!/옮기기/.test(noHtmlComments(mv)), '합치기 창에 옛 말 「옮기기」가 남았다');
    const a = block(app, 'catAddModal');
    assert.ok(/role="tablist"/.test(a) && /role="tab" id="caTabOff" data-catab="off" aria-selected="true"[^>]*>공식 과제</.test(a)
      && /role="tab" id="caTabOwn" data-catab="own" aria-selected="false"[^>]*>일반 과제</.test(a), '추가 창의 탭(공식 과제 처음, 일반 과제)이 없다(D9)');
    for (const id of ['caSearch', 'caCustomer', 'caSection', 'caStChecks', 'caList', 'caName', 'caPalette', 'caDesc', 'caAdded', 'caAddOwn'])
      assert.ok(a.includes(`id="${id}"`), `추가 창에 #${id} 가 없다`);
    assert.ok(/id="caName" maxlength="60"/.test(a), '일반 과제 이름이 60자 제한이 아니다');
    assert.ok(/id="caAddOwn" type="button">추가<\/button>/.test(a), '일반 탭 [추가] 문구가 다르다');
    const foot = a.slice(a.indexOf('<div class="modal-foot">'));
    assert.ok(/^<div class="modal-foot">\s*<button class="btn" data-close>닫기<\/button>/.test(foot), '추가 창 하단 왼쪽(첫 자리)이 [닫기] 가 아니다(D16)');
    assert.ok(!/안내|설명|선택하세요/.test(noHtmlComments(a).replace(/placeholder="[^"]*"/g, '')), '추가 창에 안내 문구가 있다(D9, D15)');
    //  표 칸이 열 줄이기의 기준이다(container, 680px 미만, 360px 미만)
    const css = [...app.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
    assert.ok(/\.ca-res\{[^}]*container-type:inline-size/.test(css), '추가 창 표 칸(.ca-res)이 container 가 아니다(D11)');
    //  열 줄이기는 공용 표(dtCreate)의 규칙이다: 열 정의 narrow:'hide' 는 680px 미만, tiny:'hide' 는 360px 미만에 숨는다(docs/DATA-TABLE.md D10)
    assert.ok(/@container \(max-width:679px\)\{[^@]*\.dt-nh\{display:none!important\}/.test(css) && /@container \(max-width:359px\)\{[^@]*\.dt-th\{display:none!important\}/.test(css), '공용 표의 좁은 창 열 숨김 규칙(.dt-nh, .dt-th)이 없다(D11)');
    const t1 = extractFunction(app, 'caAddTable'), cc = extractFunction(app, 'caColsCommon');
    assert.ok(/key: 'ctr'[^\n]*narrow: 'hide'/.test(t1) && /key: 'per'[^\n]*narrow: 'hide'/.test(t1), '680px 미만에서 계약명, 계약기간을 숨기지 않는다(D11)');
    assert.ok(/C\.cust\(\{ tiny: 'hide' \}\)/.test(t1) && /key: 'st'[^\n]*tiny: 'hide'/.test(cc), '360px 미만에서 발주처, 상태를 숨기지 않는다(D11)');
    assert.ok(/#catAddModal \.modal\{height:/.test(css), '추가 창 높이가 고정이 아니다(탭을 바꾸면 출렁인다, D9)');
    //  버튼과 상태 문구
    assert.ok(app.includes('<span class="ca-have">✓ 내 과제</span>'), '「✓ 내 과제」 표시가 없다(D12)');
    const menu = extractFunction(app, 'catMenuHtml');
    for (const t of ["'다른 과제와 합치기…'", "'공식 과제로 연결…'", "'내 캘린더에서 빼기'", "'삭제…'", "'수정'", "'맨 위로'", "'맨 아래로'"])
      assert.ok(menu.includes(t), `⋯ 메뉴에 ${t} 가 없다(D5)`);
    assert.ok(app.includes('`이번에 ${__caAdded}개 추가`'), '공식 탭 하단 상태(이번에 n개 추가)가 없다(D16)');
  },
  //  새 화면의 문구에 금지 문장부호가 없다(마크업, 새 함수의 문자열)
  punct(app) {
    const parts = ['categoryModal', 'catMoveModal', 'catEditModal', 'catAddModal', 'relinkModal'].map((id) => [id, noHtmlComments(block(app, id))])
      .concat(NEW_FNS.map((f) => [f, stripJs(extractFunction(app, f))]));
    for (const [name, text] of parts)
      for (const [re, what] of PUNCT) assert.ok(!re.test(text), `${name} 에 ${what} 가 있다: ${(text.match(re) || [])[0]}`);
  },
};

test('정적①: 내 과제 창은 목록만 · [＋ 과제 추가] · 열 머리글 · 입력 폼, 입구 카드, 안내 줄, 「DB」 배지, ▲▼ 없음 · 🔗 공식 과제로 연결(D1, D2, D8, D17)', () => statics.myTasksMarkup(src));
test('정적②: 수정 창, 합치기 창, 과제 추가 창 마크업 · 탭 · 표 칸 container · 버튼 문구(D4, D6, D9~D16)', () => statics.dialogsMarkup(src));
test('정적③: 새 화면 문구에 엠 대시, en 대시, 낫표, 띄어 쓴 가운데 점이 없다', () => statics.punct(src));
test('변이①s: 입구 카드를 되살리면 정적① 이 실패한다', () => {
  const bad = mutate('<div class="cat-wrap" id="catWrap">', '<button type="button" class="off-entry" id="btnOfficialOpen">📁 공식 과제(DB) 찾아보기</button>\n      <div class="cat-wrap" id="catWrap">', src);
  assert.throws(() => statics.myTasksMarkup(bad), /입구 카드|안내 문구/);
});
test('변이②s: 구분 열 대신 「DB」 배지를 붙이면 정적① 이 실패한다', () => {
  const bad = mutate('<span class="cat-nm" data-full="${nm}" title="${nm}">${nm}</span></div>`', '<span class="cat-nm" data-full="${nm}" title="${nm}">${nm}</span> <span class="cat-badge db">DB</span></div>`', src);
  assert.throws(() => statics.myTasksMarkup(bad), /DB/);
});
test('변이③s: 합치기 창 제목에 낫표를 넣으면 정적③ 이 실패한다', () => {
  const bad = mutate('<h2>다른 과제와 합치기</h2>', '<h2>「다른 과제와 합치기」</h2>', src);
  assert.throws(() => statics.punct(bad), /낫표/);
});
test('변이④s: 추가 창 하단 [닫기] 를 오른쪽으로 옮기면 정적② 가 실패한다', () => {
  const bad = mutate('      <button class="btn" data-close>닫기</button>\n      <span class="ca-added"', '      <span class="ca-added"', src)
    .replace('      <button class="btn primary hidden" id="caAddOwn" type="button">추가</button>', '      <button class="btn primary hidden" id="caAddOwn" type="button">추가</button>\n      <button class="btn" data-close>닫기</button>');
  assert.throws(() => statics.dialogsMarkup(bad), /\[닫기\]/);
});

/* ── (b) jsdom 런타임(위젯 모드) ───────────────────────────────────────── */

const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;

if (!JSDOM) {
  skip('task-add: jsdom 미설치 — 런타임 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  const META = { schemaVersion: '12', expectedSchema: '12', schemaMismatch: false, rev: 1, canWrite: true, userId: 7 };
  const CA = '2026-09-01T00:00:00Z';
  const CAT = (id, name, extra) => Object.assign({ id, name, color: '#3e5be0', desc: '', createdAt: CA }, extra || {});
  const ENT = (id, categoryId) => ({ id, date: '2026-10-01', title: '업무 ' + id, categoryId, allDay: true, startTime: '', endTime: '',
    memo: '', location: '', recur: null, recurExcept: [], endDate: '', createdAt: CA, updatedAt: CA });
  const TODO = (id, categoryId) => ({ id, text: '할 일 ' + id, done: false, categoryId, due: '2026-10-02', endDate: '', prio: 'normal',
    completedAt: '', note: '', dayNotes: {}, createdAt: CA, updatedAt: CA });
  //  공식 과제 카탈로그(호스트 회신 모양 그대로 __applyProjects 로 주입). 1, 2 는 이미 내 과제, 3, 4 는 아니다. 구분 둘.
  const ROW = (uid, name, sec, secId, extra) => Object.assign({ uid, common_name: name, project_name: '사업 ' + name, contract_name: '계약 ' + uid,
    customer: '발주처' + uid, customerId: Number(uid), section: sec, sectionId: secId, status: '진행중', statusId: 1,
    start_date: '2026-01-01', end_date: '2026-12-31', dev_start_date: '2026-02-01', dev_end_date: '' }, extra || {});
  const CATALOG = [ROW('1', '공식 하나', '일반계약', 1), ROW('2', '공식 둘', '일반계약', 1), ROW('3', '공식 셋', '선진행', 2), ROW('4', '공식 넷', '일반계약', 1)];
  const DATA = {
    //  부팅이 묶음 순서(공식, 일반, 휴가, 기타)로 맞춘다(CATEGORY-GROUPS): db-1, db-2, db-g, c-p, c-q, c-v, c-e
    categories: [CAT('c-p', '프로젝트', { desc: '내 메모' }), CAT('db-1', '공식 하나', { source: 'db' }), CAT('db-2', '공식 둘', { source: 'db' }),
      CAT('db-g', '사라진 공식', { source: 'db' }), CAT('c-q', '둘째 일반'), CAT('c-v', '휴가'), CAT('c-e', '기타')],
    entries: [ENT('e-p', 'c-p'), ENT('e-1', 'db-1')],
    todos: [TODO('t-p', 'c-p')], rooms: [],
  };

  function boot(source) {
    const log = [];
    const handlers = { saveState: { ok: true } };
    const dom = new JSDOM(source, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/',
      virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: {
          postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} log.push({ post: o && o.cmd, msg: o }); },
          addEventListener() {}, removeEventListener() {},
        } };
        if (typeof win.crypto === 'undefined') win.crypto = { randomUUID: () => 'x-' + Math.random().toString(36).slice(2), getRandomValues: (a) => a };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = () => 0;   // 시계는 흐르지 않는다(토스트, 재시도 타이머가 끼어들지 않게)
        win.clearTimeout = () => {};
        //  닫기 애니메이션 없이 바로 닫히게(감속 모드)
        win.matchMedia = (q) => ({ matches: /prefers-reduced-motion/.test(String(q)), media: String(q),
          addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      },
    });
    const w = dom.window;
    w.__fakeReply = (cmd, params) => {
      log.push({ req: cmd, params });
      const h = handlers[cmd];
      return Promise.resolve(h === undefined ? { ok: false, error: 'no handler' } : h);
    };
    w.eval('hostRequest = function(cmd, params){ return window.__fakeReply(cmd, params || {}); };');
    w.eval('(function(){ var t = toast; toast = function(m, k, a, ms){ window.__fakeToast(String(m), k); return t(m, k, a, ms); }; })();');
    w.__fakeToast = (m, k) => log.push({ toast: m, kind: k });
    w.eval("window.__cf = []; window.__cfAns = 'ok'; confirmBox = function(t, m, ok){ window.__cf.push([String(t), String(m), String(ok)]); return Promise.resolve(window.__cfAns); };");
    const sess = log.find((x) => x.post === 'userSessionGet');
    if (sess) w.eval('__hostReply(' + JSON.stringify(sess.msg.reqId) + ', ' + JSON.stringify({ ok: true, user: { loginId: 'hjlee', name: '이현진' } }) + ')');
    const d = w.document;
    const W = {
      w, d, log,
      ev: (code) => w.eval(code),
      evJSON: (code) => JSON.parse(w.eval('JSON.stringify(' + code + ')')),
      $: (sel) => d.querySelector(sel),
      $$: (sel) => [...d.querySelectorAll(sel)],
      saves: () => log.filter((x) => x.req === 'saveState').length,
      toasts: () => log.filter((x) => x.toast).map((x) => x.toast),
      confirms: () => JSON.parse(w.eval('JSON.stringify(window.__cf)')),
      open: (id) => { const e = d.getElementById(id); return !!e && !e.classList.contains('hidden') && !e.classList.contains('closing'); },
      ids: () => JSON.parse(w.eval('JSON.stringify(state.categories.map(function(c){ return c.id; }))')),
      row: (id) => d.querySelector('#catList .cat-row[data-id="' + id + '"]'),
      //  ⋯ 를 눌러 그 줄의 메뉴를 연다(이미 열려 있으면 그대로) — 항목 [act, 꺼짐] 목록
      menu: (id) => {
        const r = d.querySelector('#catList .cat-row[data-id="' + id + '"]');
        if (!r.querySelector('.cat-menu')) r.querySelector('[data-catmore]').click();
        return [...r.querySelectorAll('.cat-menu [data-catdo]')].map((b) => b.dataset.catdo + (b.disabled ? ':off' : ''));
      },
      item: (id, act) => {
        const r = d.querySelector('#catList .cat-row[data-id="' + id + '"]');
        if (!r.querySelector('.cat-menu')) r.querySelector('[data-catmore]').click();
        return r.querySelector('.cat-menu [data-catdo="' + act + '"]');
      },
      key: (el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
      clear: () => { log.length = 0; w.eval('window.__cf = []'); },
      close: async () => { await settle(); try { w.close(); } catch (_) {} },
    };
    return W;
  }
  async function withBoot(source, fn, data = DATA, catalog = CATALOG) {
    const W = boot(source);
    try {
      W.ev('__applyState(' + JSON.stringify(JSON.stringify(data)) + ',' + JSON.stringify(META) + ')');
      await settle();
      W.ev('__applyProjects(' + JSON.stringify(catalog ? JSON.stringify(catalog) : '') + ')');
      await settle();
      W.ev('openCatModal();');
      await settle();
      W.clear();
      return await fn(W);
    } finally { await W.close(); }
  }

  const checks = {
    //  줄 구조: ⠿, 색 점, 이름(2줄 칸 + data-full + title), 메모 줄(있을 때만), 구분 열, 일정과 할 일 두 칸(catUsageSplit), ⋯ · 하단 연결 버튼은 일반 과제가 있을 때만
    async listRows(source) {
      await withBoot(source, async (W) => {
        assert.deepStrictEqual(W.$$('#catList .cat-row').map((r) => r.dataset.id), W.ids(), '목록이 state.categories 순서가 아니다');
        assert.ok(W.open('categoryModal') && !W.$('#catHead').classList.contains('hidden'), '열 머리글이 안 보인다');
        const kinds = W.$$('#catList .cat-row').map((r) => r.dataset.id + ':' + (r.querySelector('.cat-tag') ? r.querySelector('.cat-tag').textContent : ''));
        //  줄의 「공식」 표는 없다(묶음 머리가 대신, CATEGORY-GROUPS §1-3). 사라진 공식 과제의 「삭제됨」만 붙는다
        assert.deepStrictEqual(kinds, ['db-1:', 'db-2:', 'db-g:삭제됨', 'c-p:', 'c-q:', 'c-v:', 'c-e:'], '이름 뒤 표가 다르다(삭제됨만 붙는다): ' + JSON.stringify(kinds));
        //  휴가, 기타 줄: 칸 수는 같고(격자 그대로) ⠿ 와 ⋯ 만 비어 있다
        const v = W.row('c-v');
        //  공용 표 2차: 칸은 공용 표 칸(.dt-c) 일곱이고 그 안에 지금 마크업이 든다
        assert.deepStrictEqual([...v.children].map((c) => c.classList.contains('dt-c') ? (c.firstElementChild ? c.firstElementChild.className : '') : '(칸 아님)'), ['cat-grip', 'cat-dot', 'cat-name', 'cat-tagcol', 'cat-count zero', 'cat-count zero', ''], '기본 과제 줄의 칸 수가 다르다(격자가 어긋난다)');
        assert.ok(!v.querySelector('[data-catgrip]') && !v.querySelector('[data-catmore]') && v.querySelector('.cat-grip').textContent === '', '기본 과제 줄에 ⠿ 나 ⋯ 가 있다');
        const r = W.row('c-p');
        assert.deepStrictEqual([...r.children].map((c) => c.classList.contains('dt-c') ? (c.firstElementChild ? c.firstElementChild.className : '') : '(칸 아님)'), ['cat-grip', 'cat-dot', 'cat-name', 'cat-tagcol', 'cat-count', 'cat-count', 'cat-more'], '줄의 칸 순서가 다르다(D2, 숫자는 일정과 할 일 두 칸)');
        const nm = r.querySelector('.cat-nm');
        assert.ok(nm.dataset.full === '프로젝트' && nm.title === '프로젝트' && nm.textContent === '프로젝트', '이름 칸에 원래 이름(data-full), title 이 없다(D14)');
        assert.strictEqual(r.querySelector('.cat-desc').textContent, '내 메모', '메모 줄이 없다');
        assert.strictEqual(W.row('db-2').querySelector('.cat-desc'), null, '메모가 없는데 메모 줄이 있다');
        const cnts = (row) => [...row.querySelectorAll('.cat-count')].map((c) => c.textContent);
        assert.deepStrictEqual(cnts(r), ['1', '1'], '숫자 두 칸이 일정 수, 할 일 수가 아니다');
        assert.ok([...r.querySelectorAll('.cat-count')].every((c) => c.title === '프로젝트, 일정 1개, 할 일 1개'), '숫자 title 이 "과제명, 일정 N개, 할 일 N개" 가 아니다');
        assert.deepStrictEqual(cnts(W.row('db-1')), ['1', '0']);
        assert.strictEqual(r.querySelector('[data-catmore]').getAttribute('aria-haspopup'), 'menu');
        assert.ok(!W.$('#catList .cat-badge') && !W.$('#catList [data-act]'), '「DB」 배지나 옛 줄 버튼이 남았다');
        assert.strictEqual(W.$('#btnRelinkOpen'), null, '없앤 하단 연결 버튼이 남았다(D8)');
      });
    },
    //  ⋯ 메뉴 항목이 종류마다 맞다(D5, D7) · 한 번에 하나 · Esc 는 메뉴만 · 바깥 클릭 · 화살표
    async menuItems(source) {
      await withBoot(source, async (W) => {
        //  순서 단추의 끝은 묶음 끝이다(c-p 는 일반 묶음 첫 줄, db-1 은 공식 묶음 첫 줄)
        assert.deepStrictEqual(W.menu('c-p'), ['edit', 'merge', 'link', 'top:off', 'up:off', 'down', 'bottom', 'del'], '일반 과제 메뉴가 다르다');
        assert.deepStrictEqual(W.menu('db-1'), ['edit', 'merge', 'top:off', 'up:off', 'down', 'bottom', 'unsub:off'], '사용 중 공식 과제 메뉴가 다르다');
        assert.strictEqual(W.item('db-1', 'unsub').querySelector('small').textContent, '일정과 할 일 1건이 있습니다', '빼기가 꺼진 이유가 없다(D7)');
        assert.deepStrictEqual(W.menu('c-q'), ['edit', 'link', 'top', 'up', 'down:off', 'bottom:off', 'del'], '일반 묶음 끝 줄 메뉴가 다르다(아래로가 꺼져야 한다)');
        assert.deepStrictEqual(W.menu('db-2'), ['edit', 'top', 'up', 'down', 'bottom', 'unsub'], '데이터 없는 공식 과제 메뉴가 다르다(합치기 없음, 빼기 켜짐)');
        //  휴가, 기타는 ⋯ 가 없다(CATEGORY-GROUPS §1-5)
        for (const id of ['c-v', 'c-e']) assert.strictEqual(W.row(id).querySelector('[data-catmore]'), null, '기본 과제(휴가, 기타) 줄에 ⋯ 가 있다');
        assert.strictEqual(W.$$('.cat-menu').length, 1, '메뉴가 한 번에 하나만 열리지 않는다');
        assert.strictEqual(W.row('db-2').querySelector('[data-catmore]').getAttribute('aria-expanded'), 'true');
        //  화살표: 꺼진 항목을 건너뛴다
        const first = W.item('c-p', 'edit');
        assert.strictEqual(W.d.activeElement, first, '메뉴를 열면 첫 항목에 포커스가 가지 않는다');
        W.key(first, 'ArrowDown'); W.key(W.d.activeElement, 'ArrowDown'); W.key(W.d.activeElement, 'ArrowDown');
        assert.strictEqual(W.d.activeElement.dataset.catdo, 'down', '아래 화살표가 꺼진 항목(맨 위로, 위로)을 건너뛰지 않는다');
        //  순서 한 줄 안에서는 좌우 화살표도 옮긴다(B안)
        W.key(W.d.activeElement, 'ArrowRight');
        assert.strictEqual(W.d.activeElement.dataset.catdo, 'bottom', '순서 줄에서 오른쪽 화살표가 다음 단추로 가지 않는다');
        W.key(W.d.activeElement, 'ArrowLeft');
        assert.strictEqual(W.d.activeElement.dataset.catdo, 'down', '순서 줄에서 왼쪽 화살표가 앞 단추로 가지 않는다');
        W.key(W.d.activeElement, 'End');
        assert.strictEqual(W.d.activeElement.dataset.catdo, 'del');
        //  Esc 는 메뉴만 닫고 ⋯ 로 돌아온다(창은 그대로)
        W.key(W.d.activeElement, 'Escape');
        assert.strictEqual(W.$$('.cat-menu').length, 0, 'Esc 가 메뉴를 닫지 않았다');
        assert.ok(W.open('categoryModal'), 'Esc 가 내 과제 창까지 닫았다');
        assert.strictEqual(W.d.activeElement, W.row('c-p').querySelector('[data-catmore]'), 'Esc 뒤 포커스가 ⋯ 로 돌아오지 않았다');
        //  바깥을 누르면 닫힌다
        W.menu('db-2');
        W.$('#catHead').dispatchEvent(new W.w.MouseEvent('pointerdown', { bubbles: true }));
        assert.strictEqual(W.$$('.cat-menu').length, 0, '바깥을 눌렀는데 메뉴가 닫히지 않았다');
        //  같은 ⋯ 를 다시 누르면 닫힌다
        W.menu('db-2'); W.row('db-2').querySelector('[data-catmore]').click();
        assert.strictEqual(W.$$('.cat-menu').length, 0, '같은 ⋯ 를 다시 눌렀는데 메뉴가 닫히지 않았다');
      });
    },
    //  메뉴는 화면 기준(fixed)으로 ⋯ 옆에 뜬다(2026-11-10 B안). 아래가 모자라면 위로, 둘 다 모자라면 화면 안으로.
    //  jsdom 은 크기를 재지 않으므로 ⋯ 와 메뉴의 크기, 창 높이를 꾸며 catMenuPlace 만 본다. 본문 스크롤과 창 크기 바뀜은 메뉴를 닫는다.
    async menuPlace(source) {
      await withBoot(source, async (W) => {
        const place = (btnTop, menuH, vh) => W.evJSON(`(function(){
          var m = document.createElement('div'), b = document.createElement('button');
          Object.defineProperty(m, 'offsetWidth', { value: 220 }); Object.defineProperty(m, 'offsetHeight', { value: ${menuH} });
          b.getBoundingClientRect = function(){ return { top: ${btnTop}, bottom: ${btnTop} + 28, left: 500, right: 530, width: 30, height: 28 }; };
          Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: ${vh}, configurable: true });
          catMenuPlace(m, b);
          return [m.style.left, m.style.top];
        })()`);
        assert.deepStrictEqual(place(200, 186, 600), ['310px', '230px'], '자리가 있으면 ⋯ 바로 아래, 오른쪽 끝을 ⋯ 에 맞춰야 한다');
        assert.deepStrictEqual(place(500, 186, 600), ['310px', '312px'], '아래가 모자라면 ⋯ 바로 위로 떠야 한다');
        assert.deepStrictEqual(place(150, 450, 600), ['310px', '142px'], '위아래 다 모자라면 화면 안(아래 끝 8px)으로 밀어야 한다');
        assert.ok(/^\.cat-menu\{position:fixed;/m.test(source) && !/\.cat-menu\.up\{/.test(source), '메뉴가 화면 기준(fixed)이 아니거나 옛 .up 규칙이 남았다');
        //  본문 스크롤, 창 크기 바뀜 = 닫기. 메뉴 안 스크롤은 그대로
        W.menu('c-p');
        W.item('c-p', 'edit').dispatchEvent(new W.w.Event('scroll'));
        assert.strictEqual(W.$$('.cat-menu').length, 1, '메뉴 안 스크롤에 메뉴가 닫혔다');
        W.$('#categoryModal .modal-body').dispatchEvent(new W.w.Event('scroll'));
        assert.strictEqual(W.$$('.cat-menu').length, 0, '목록을 스크롤했는데 메뉴가 닫히지 않았다(⋯ 와 떨어진다)');
        W.menu('c-p');
        W.w.dispatchEvent(new W.w.Event('resize'));
        assert.strictEqual(W.$$('.cat-menu').length, 0, '창 크기가 바뀌었는데 메뉴가 닫히지 않았다');
        //  순서 넷은 한 줄 그림 단추(이름은 title, aria-label)
        W.menu('c-p');
        const ord = W.$('.cat-menu .cat-menu-ord');
        assert.ok(ord, '순서 한 줄(.cat-menu-ord)이 없다');
        assert.deepStrictEqual([...ord.querySelectorAll('[data-catdo]')].map((b) => b.dataset.catdo + '=' + b.getAttribute('aria-label')),
          ['top=맨 위로', 'up=위로', 'down=아래로', 'bottom=맨 아래로'], '순서 단추의 차례나 이름이 다르다');
      });
    },
    //  줄을 누르면 수정 창(⋯ 의 「수정」과 같다). ⋯, ⠿, 메뉴 안을 누르면 열리지 않는다. 줄에서 Enter 도 연다.
    async rowOpensEdit(source) {
      await withBoot(source, async (W) => {
        W.row('c-p').querySelector('[data-catmore]').click();
        assert.ok(!W.open('catEditModal'), '⋯ 를 눌렀는데 수정 창이 열렸다');
        W.ev('catMenuClose(false)');
        W.row('c-p').querySelector('[data-catgrip]').click();
        assert.ok(!W.open('catEditModal'), '⠿ 를 눌렀는데 수정 창이 열렸다');
        W.row('c-p').querySelector('.cat-nm').click();
        assert.ok(W.open('catEditModal'), '줄을 눌렀는데 수정 창이 열리지 않았다(D4)');
        assert.strictEqual(W.ev('__catEditId'), 'c-p');
        assert.strictEqual(W.$('#ceName').value, '프로젝트');
        assert.strictEqual(W.$('#ceDesc').value, '내 메모');
        W.ev("closeModal('#catEditModal')");
        W.key(W.row('db-1'), 'Enter');
        assert.ok(W.open('catEditModal') && W.ev('__catEditId') === 'db-1', '줄에서 Enter 로 수정 창이 열리지 않았다');
        W.ev("closeModal('#catEditModal')");
        W.item('c-q', 'edit').click();
        assert.ok(W.open('catEditModal') && W.ev('__catEditId') === 'c-q', '⋯ 의 「수정」이 수정 창을 열지 않았다');
        //  휴가, 기타는 ⋯ 가 없어도 줄을 누르면 수정 창이 열린다(이름은 글자로만, CATEGORY-GROUPS §1-5)
        W.ev("closeModal('#catEditModal')");
        W.row('c-e').querySelector('.cat-nm').click();
        assert.ok(W.open('catEditModal') && W.ev('__catEditId') === 'c-e', '기타 줄을 눌렀는데 수정 창이 열리지 않았다');
        assert.ok(W.$('#ceName').classList.contains('hidden') && W.$('#ceFixed').textContent === '기타', '기타 이름이 글자로만 보이지 않는다');
      });
    },
    //  F25: 공식 과제 수정 창은 이름 칸 대신 평평한 정보 블록(맨 위 이름 한 번, 아래 사업명, 계약명, 발주처, 구분, 상태, 계약기간, 개발기간 같은 글자 모양).
    //    이름과 같은 사업명, 계약명 줄은 뺀다. 일반 과제, 기본 과제, 카탈로그에 없는 공식 과제(dbGone)는 지금 그대로
    async editDetail(source) {
      const cat = CATALOG.map((r) => r.uid === '2' ? Object.assign({}, r, { project_name: '공식 둘', contract_name: '', end_date: '' }) : r);
      await withBoot(source, async (W) => {
        const inf = () => W.$('#ceInfo');
        const vis = (sel) => !W.$(sel).classList.contains('hidden');
        const rows = () => W.$$('#ceInfo dt').map((x) => x.textContent + '=' + x.nextElementSibling.textContent);
        W.ev("openCatEdit('db-1')");
        assert.ok(W.open('catEditModal') && vis('#ceInfo'), '공식 과제 수정 창에 정보 블록이 보이지 않는다(F25)');
        assert.ok(!vis('#ceNameLb') && !vis('#ceFixed') && !vis('#ceName') && !vis('#ceCount'), '공식 과제인데 따로 이름 자리가 보인다');
        assert.strictEqual(W.$('#ceInfo > .ce-on').textContent, '공식 하나');
        assert.strictEqual(W.$('#ceInfo').children[0], W.$('#ceInfo .ce-on'), '맨 위 줄이 이름이 아니다');
        assert.strictEqual(W.$$('#catEditModal .modal-body *').filter((x) => !x.closest('.hidden') && x.children.length === 0 && x.textContent.trim() === '공식 하나').length, 1, '이름이 한 번이 아니다');
        assert.ok(!W.$('#ceInfo .off-dot, #ceInfo .off-st, #ceInfo [class*="pill"]'), '알약이나 상태 색이 남았다');
        assert.deepStrictEqual(rows(), ['사업명=사업 공식 하나', '계약명=계약 1', '발주처=발주처1', '구분=일반계약', '상태=진행중', '계약기간=2026-01-01 ~ 2026-12-31', '개발기간=2026-02-01 ~ 미정'], '정보 줄이 다르다');
        assert.ok(W.$('#ceInfo dt:nth-of-type(7) + dd .off-mut'), '빈 개발종료가 흐린 미정이 아니다');
        assert.ok(!W.$('#ceInfo input, #ceInfo select, #ceInfo textarea, #ceInfo button'), '정보 블록에 고칠 칸이 있다(읽기 전용)');
        //  사업명이 이름과 같으면 그 줄을 빼고, 빈 계약명은 미정
        W.ev("closeModal('#catEditModal')"); W.ev("openCatEdit('db-2')");
        assert.deepStrictEqual(rows().slice(0, 2), ['계약명=미정', '발주처=발주처2'], '이름과 같은 사업명 줄이 남았거나 빈 계약명이 미정이 아니다');
        assert.strictEqual(rows()[4], '계약기간=2026-01-01 ~ 미정');
        for (const id of ['c-p', 'c-e', 'db-g']) {
          W.ev("closeModal('#catEditModal')");
          W.ev(`openCatEdit('${id}')`);
          assert.ok(!vis('#ceInfo') && inf().innerHTML === '', id + ' 수정 창에 정보 블록이 남았다');
          assert.ok(vis('#ceNameLb'), id + ' 수정 창에 이름 머리가 없다');
        }
        assert.ok(vis('#ceFixed') && W.$('#ceFixed').textContent === '사라진 공식', '카탈로그에 없는 공식 과제의 이름 글자가 없다');
      }, DATA, cat);
    },
    //  F24: 새 과제 처음 색(pickFreeColor). 이미 있는 과제의 색은 겹쳐도 바꾸지 않는다(다시 고르기 없음)
    async colorPick(source) {
      await withBoot(source, async (W) => {
        const col = () => W.evJSON('state.categories.map(function(c){ return c.id + ":" + c.color; })');
        assert.deepStrictEqual(col(), ['db-1:#3e5be0', 'db-2:#3e5be0', 'db-g:#3e5be0', 'c-p:#3e5be0', 'c-q:#3e5be0', 'c-v:#3e5be0', 'c-e:#3e5be0'], '이미 있는 과제의 색을 바꿨다(F24 는 새 과제만)');
        //  안 쓴 첫 색, 다 쓰였으면 가장 적게 쓴 색(같으면 팔레트 앞), 대소문자는 같은 색
        assert.strictEqual(W.ev("pickFreeColor([])"), '#3e5be0');
        assert.strictEqual(W.ev("pickFreeColor([{ color: '#3E5BE0' }, { color: '#123456' }])"), '#2e9e6b', '대문자 색을 다른 색으로 셌다');
        assert.strictEqual(W.ev("pickFreeColor(PALETTE.map(function(c){ return { color: c }; }))"), '#3e5be0', '다 한 번씩 쓰였는데 팔레트 첫 색이 아니다');
        assert.strictEqual(W.ev("pickFreeColor(PALETTE.map(function(c){ return { color: c }; }).concat([{ color: PALETTE[0] }, { color: PALETTE[1] }]))"), W.ev('PALETTE[2]'), '다 쓰였을 때 가장 적게 쓴 색이 아니다');
        //  다 쓰였을 때 공식 편입도 가장 적게 쓴 색
        W.ev("state.categories.forEach(function(c, i){ c.color = PALETTE[i]; }); PALETTE.slice(7).forEach(function(p, i){ state.categories.push({ id: 'c-x' + i, name: '채움' + i, color: p, desc: '', createdAt: '' }); }); state.categories.push({ id: 'c-y', name: '하나 더', color: PALETTE[0], desc: '', createdAt: '' });");
        W.ev("subscribeDbCat(dbCatalogById('db-3'))");
        assert.strictEqual(W.ev("catById('db-3').color"), W.ev('PALETTE[1]'), '팔레트를 다 쓴 뒤 공식 편입이 가장 적게 쓴 색이 아니다');
      });
    },
    //  수정 저장: 일반 이름 바꾸기(줄바꿈은 공백, 글자 수) · 같은 이름, 빈 이름 거절 · 공식 과제는 이름을 읽지 않는다
    async editSave(source) {
      await withBoot(source, async (W) => {
        W.row('c-p').click();
        const t = W.$('#ceName');
        t.value = '새\n이름'; t.dispatchEvent(new W.w.Event('input', { bubbles: true }));
        assert.strictEqual(t.value, '새 이름', '붙여넣은 줄바꿈이 공백이 되지 않았다(D4)');
        assert.strictEqual(W.$('#ceCount').textContent, '4 / 60자', '글자 수 표시가 다르다');
        W.$('#ceDesc').value = '고친 메모';
        W.$('#ceSave').click();
        assert.strictEqual(W.ev("catById('c-p').name"), '새 이름', '일반 과제 이름이 바뀌지 않았다');
        assert.strictEqual(W.ev("catById('c-p').desc"), '고친 메모');
        assert.ok(!W.open('catEditModal'), '저장 뒤 수정 창이 닫히지 않았다');
        assert.strictEqual(W.row('c-p').querySelector('.cat-nm').textContent, '새 이름', '목록 줄이 새 이름으로 바뀌지 않았다');
        assert.strictEqual(W.saves(), 1, '수정 저장이 한 번이 아니다');
        //  같은 이름, 빈 이름
        W.row('c-p').click();
        W.$('#ceName').value = '휴가'; W.$('#ceSave').click();
        assert.strictEqual(W.ev("catById('c-p').name"), '새 이름', '같은 이름으로 바꿨다');
        assert.ok(W.toasts().includes('같은 이름의 과제가 이미 있습니다'), '같은 이름을 막으며 이유를 말하지 않는다');
        assert.ok(W.open('catEditModal'), '거절했는데 창이 닫혔다');
        W.$('#ceName').value = '   '; W.$('#ceSave').click();
        assert.strictEqual(W.ev("catById('c-p').name"), '새 이름', '빈 이름으로 바꿨다');
        assert.ok(W.toasts().includes('과제 이름을 입력하세요'));
        W.ev("closeModal('#catEditModal')");
        //  공식 과제: 이름은 글자로만, 저장은 이름을 읽지 않는다(칸을 조작해도)
        W.row('db-1').click();
        assert.ok(W.$('#ceName').classList.contains('hidden') && W.$('#ceFixed').textContent === '공식 하나', '공식 과제 이름이 글자로만 보이지 않는다');
        W.ev("$('#ceName').classList.remove('hidden'); $('#ceName').value = '조작'; $('#ceDesc').value = '공식 메모';");
        W.$('#ceSave').click();
        assert.strictEqual(W.ev("catById('db-1').name"), '공식 하나', '공식 과제 이름이 바뀌었다(이름은 회사 DB 소유)');
        assert.strictEqual(W.ev("catById('db-1').desc"), '공식 메모', '공식 과제 메모가 저장되지 않았다');
      });
    },
    //  합치기(D6): 확인창 없음 · 체크하면 일반은 삭제, 공식은 빼기 · 기본 과제는 체크 없음 · 기본값 꺼짐
    async mergeAfter(source) {
      await withBoot(source, async (W) => {
        //  기본 과제(휴가, 기타)는 합치기 출발이 아니다: 데이터가 있어도 창이 열리지 않는다(CATEGORY-GROUPS §1-6)
        W.ev("addEntry({ date:'2026-10-03', title:'휴가 기록', categoryId:'c-v' }); renderCatModal();");
        W.ev("openCatMoveModal('c-v')");
        assert.ok(!W.open('catMoveModal'), '휴가에서 합치기 창이 열렸다');
        //  일반 과제 + 체크 → 합친 뒤 삭제. 대상 목록에 휴가, 기타가 없다
        W.clear();
        W.item('c-p', 'merge').click();
        assert.deepStrictEqual(W.$$('#cmvTarget option').map((o) => o.value), ['', 'db-1', 'db-2', 'c-q'], '합치기 대상이 다르다(사라진 공식, 휴가, 기타는 빠진다)');
        assert.strictEqual(W.$('#cmvAfterLb').textContent, '합친 뒤 이 과제 삭제');
        assert.ok(!W.$('#cmvAfterWrap').classList.contains('hidden') && W.$('#cmvAfter').checked === false, '체크가 안 보이거나 기본값이 켜져 있다');
        W.ev("$('#cmvTarget').value = 'c-q'; $('#cmvTarget').dispatchEvent(new Event('change')); $('#cmvAfter').checked = true; $('#cmvRun').click();");
        await settle();
        assert.strictEqual(W.confirms().length, 0, '합치기 창이 확인인데 확인창을 또 띄웠다(D6)');
        assert.ok(!W.ids().includes('c-p'), '체크했는데 일반 과제가 지워지지 않았다');
        assert.strictEqual(W.ev("entryById('e-p').categoryId"), 'c-q', '일정이 합칠 과제로 옮겨지지 않았다');
        assert.strictEqual(W.ev("todoById('t-p').categoryId"), 'c-q', '할 일이 합칠 과제로 옮겨지지 않았다');
        assert.ok(!W.open('catMoveModal'), '합친 뒤 창이 닫히지 않았다');
        //  공식 과제 + 체크 → 합친 뒤 빼기
        W.item('db-1', 'merge').click();
        assert.strictEqual(W.$('#cmvAfterLb').textContent, '합친 뒤 내 캘린더에서 빼기');
        W.ev("$('#cmvTarget').value = 'c-q'; $('#cmvTarget').dispatchEvent(new Event('change')); $('#cmvAfter').checked = true; $('#cmvRun').click();");
        await settle();
        assert.ok(!W.ids().includes('db-1'), '체크했는데 공식 과제가 내 캘린더에서 빠지지 않았다');
        assert.strictEqual(W.ev("entryById('e-1').categoryId"), 'c-q');
        assert.strictEqual(W.confirms().length, 0);
      });
    },
    //  빼기(D7): 사용 중이면 꺼짐 · 0건이면 묻지 않고 바로 · 과제별 시간이 있을 때만 확인
    async unsubNow(source) {
      await withBoot(source, async (W) => {
        assert.strictEqual(W.item('db-1', 'unsub').disabled, true, '사용 중인 공식 과제의 빼기가 켜져 있다');
        W.item('db-1', 'unsub').click();
        await settle();
        assert.ok(W.ids().includes('db-1'), '사용 중인 공식 과제가 빠졌다');
        W.item('db-2', 'unsub').click();
        await settle();
        assert.strictEqual(W.confirms().length, 0, '빼기 전에 물었다(D7)');
        assert.ok(!W.ids().includes('db-2'), '데이터 없는 공식 과제가 바로 빠지지 않았다');
        assert.strictEqual(W.saves(), 1, '빼기가 한 번의 저장으로 나가지 않았다');
        assert.ok(W.toasts().includes("'공식 둘'을(를) 내 캘린더에서 뺐습니다"), '빼기 결과 토스트가 다르다: ' + JSON.stringify(W.toasts()));
      });
      //  (과제별 작성 중 시간은 구조 22 에서 없앴다. 빼기는 늘 묻지 않는다. 보고한 공수는 보고 기록에 남는다)
    },
    //  순서 메뉴(맨 위로 등)는 moveCategory 를 한 번 거쳐 저장 한 번
    async orderViaMoveCategory(source) {
      await withBoot(source, async (W) => {
        W.ev("window.__mc = 0; (function(){ var f = moveCategory; moveCategory = function(){ window.__mc++; return f.apply(this, arguments); }; })();");
        W.item('db-g', 'top').click();
        await settle();
        assert.strictEqual(W.ids()[0], 'db-g', '「맨 위로」가 묶음 맨 위로 옮기지 않았다');
        assert.strictEqual(W.ev('window.__mc'), 1, '「맨 위로」가 moveCategory 를 한 번 거치지 않았다(관문, 저장 1회)');
        assert.strictEqual(W.saves(), 1, '여러 칸 옮겼는데 저장이 한 번이 아니다');
        assert.deepStrictEqual(W.$$('#catList .cat-row').map((r) => r.dataset.id), W.ids(), '화면 순서가 state 와 다르다');
      });
    },
    //  과제 추가 창 공식 탭: 표 줄, 그룹, 펼침, [추가] 뒤 그 줄만 「✓ 내 과제」, 창은 열린 채, 이번에 n개 추가
    async addOfficial(source) {
      await withBoot(source, async (W) => {
        W.$('#btnCatAdd').click();
        assert.ok(W.open('catAddModal'), '[＋ 과제 추가] 가 추가 창을 열지 않았다');
        assert.strictEqual(W.$('#caTabOff').getAttribute('aria-selected'), 'true', '처음 탭이 공식 과제가 아니다(D9)');
        assert.ok(!W.$('#caPaneOff').hidden && W.$('#caPaneOwn').hidden, '공식 탭 칸이 보이지 않는다');
        assert.ok(W.$('#caAddOwn').classList.contains('hidden'), '공식 탭에 일반 탭의 [추가] 가 보인다(D16)');
        //  보이는 줄(거르기와 접기는 줄을 지우지 않고 hidden 만 바꾼다, docs/DATA-TABLE.md D9)
        const rows = () => W.$$('#caList .ca-r:not([hidden])').map((r) => r.dataset.caid);
        assert.deepStrictEqual(rows().sort(), ['db-1', 'db-2', 'db-3', 'db-4'], '표 줄이 카탈로그와 다르다');
        //  그룹 순서는 offGroups(코드 순서, 코드표가 없으면 가나다)와 같다
        assert.deepStrictEqual(W.$$('#caList .ca-g').map((g) => g.dataset.casec), ['선진행', '일반계약'], '구분 그룹 머리줄이 다르다(D10)');
        assert.ok(W.$('#caList .ca-h'), '표 머리줄이 없다');
        assert.strictEqual(W.$('#caCount').textContent, '4 / 4건');
        const act = (id) => W.$('#caList .ca-r[data-caid="' + id + '"] .ca-act');
        assert.strictEqual(act('db-1').textContent, '✓ 내 과제', '이미 있는 과제가 「✓ 내 과제」가 아니다(D12)');
        assert.strictEqual(act('db-3').textContent, '추가');
        //  줄을 누르면 아래로 펼친다(사업명, 개발시작, 개발종료)
        const r3 = W.$('#caList .ca-r[data-caid="db-3"]'), x3 = r3.nextElementSibling;
        assert.ok(x3.hidden && r3.getAttribute('aria-expanded') === 'false');
        r3.click();
        assert.ok(!x3.hidden && r3.getAttribute('aria-expanded') === 'true', '줄을 눌렀는데 펼쳐지지 않았다(D13)');
        assert.ok(/사업명사업 공식 셋/.test(x3.textContent) && /개발시작2026-02-01/.test(x3.textContent) && /개발종료미정/.test(x3.textContent), '펼침 내용이 다르다: ' + x3.textContent);
        W.key(r3, 'Enter');
        assert.ok(x3.hidden, 'Enter 로 접히지 않았다');
        //  [추가]: 내 캘린더로, 그 줄만 바뀐다(다른 줄 노드는 그대로), 창은 열린 채
        const r4 = W.$('#caList .ca-r[data-caid="db-4"]');
        W.clear();
        W.$('#caList [data-caadd="db-3"]').click();
        await settle();
        assert.ok(W.ids().includes('db-3'), '[추가] 가 내 캘린더에 넣지 않았다');
        assert.ok(W.open('catAddModal'), '[추가] 뒤 창이 닫혔다(연달아 추가해야 한다, D12)');
        assert.strictEqual(act('db-3').textContent, '✓ 내 과제', '추가한 줄이 「✓ 내 과제」로 바뀌지 않았다');
        assert.strictEqual(W.$('#caList .ca-r[data-caid="db-4"]'), r4, '[추가] 뒤 표를 통째로 다시 그렸다(스크롤 자리가 날아간다)');
        assert.strictEqual(W.$('#caAdded').textContent, '이번에 1개 추가', '하단 상태가 다르다(D16)');
        assert.strictEqual(W.saves(), 1, '추가가 한 번의 저장으로 나가지 않았다');
        assert.ok(W.row('db-3'), '내 과제 목록에 새 과제 줄이 없다');
        //  F24: 처음 색은 구분 색이 아니라 아직 안 쓴 팔레트 색(내 과제는 모두 파랑이라 초록, 그다음 빨강)
        assert.strictEqual(W.ev("catById('db-3').color"), '#2e9e6b', '추가한 공식 과제의 색이 아직 안 쓴 첫 색이 아니다(F24)');
        W.$('#caList [data-caadd="db-4"]').click();
        assert.strictEqual(W.$('#caAdded').textContent, '이번에 2개 추가');
        assert.strictEqual(W.ev("catById('db-4').color"), '#d6494e', '두 번째로 추가한 공식 과제가 앞의 색과 겹친다(F24)');
        //  그룹 머리줄을 누르면 접힌다
        W.$('#caList .ca-g[data-casec="선진행"]').click();
        assert.ok(W.$('#caList .ca-r[data-caid="db-3"]').hidden && !rows().includes('db-3'), '그룹을 눌렀는데 접히지 않았다');
        assert.deepStrictEqual(rows().sort(), ['db-1', 'db-2', 'db-4'], '다른 그룹 줄까지 숨었다');
        assert.strictEqual(W.$('#caList .ca-g[data-casec="선진행"]').getAttribute('aria-expanded'), 'false');
        W.$('#caList .ca-g[data-casec="선진행"]').click();
        //  검색: 계약명으로 찾는다 · 없으면 짧은 빈 상태
        W.$('#caSearch').value = '계약 3'; W.$('#caSearch').dispatchEvent(new W.w.Event('input', { bubbles: true }));
        assert.deepStrictEqual(rows(), ['db-3'], '계약명 검색이 다르다');
        W.$('#caSearch').value = '없는 과제'; W.$('#caSearch').dispatchEvent(new W.w.Event('input', { bubbles: true }));
        //  걸러 0건이면 표의 빈 줄(머리와 열 폭은 그대로 남는다). 보이는 줄과 묶음 머리는 없다
        const em = W.$('#caList .dt-empty');
        assert.ok(em && !em.hidden && em.textContent === '조건에 맞는 공식 과제가 없습니다.', '걸러 0건인 빈 줄이 다르다');
        assert.deepStrictEqual(rows(), [], '걸러 0건인데 보이는 줄이 있다');
        assert.ok(!W.$('#caList .ca-g:not([hidden])'), '걸러 0건인데 묶음 머리가 보인다');
      });
      //  연결이 끊겼으면(카탈로그 비어 있음) 연결 안 됨 상태
      await withBoot(source, async (W) => {
        W.ev("openCatAdd()");
        assert.strictEqual(W.$('#caList').textContent, '서버에 연결되지 않아 공식 과제를 불러올 수 없습니다.', '연결 안 됨 빈 상태가 다르다');
      }, DATA, null);
    },
    //  일반 탭: 이름, 색상, 메모 · [추가] 하면 창이 닫히고 목록에 · 빈 이름 거절 · [닫기] 는 두 탭에서 같은 자리
    async addOwn(source) {
      await withBoot(source, async (W) => {
        W.$('#btnCatAdd').click();
        const foot = W.$('#catAddModal .modal-foot');
        const closeBtn = foot.querySelector('[data-close]');
        assert.strictEqual(foot.firstElementChild, closeBtn, '공식 탭 하단 첫 자리가 [닫기] 가 아니다');
        W.$('#caTabOwn').click();
        assert.strictEqual(W.$('#caTabOwn').getAttribute('aria-selected'), 'true');
        assert.ok(W.$('#caPaneOff').hidden && !W.$('#caPaneOwn').hidden, '일반 탭 칸이 보이지 않는다');
        assert.ok(!W.$('#caAddOwn').classList.contains('hidden') && W.$('#caAdded').classList.contains('hidden'), '일반 탭 하단이 [추가] 가 아니다(D16)');
        assert.strictEqual(foot.firstElementChild, closeBtn, '일반 탭 하단 첫 자리가 [닫기] 가 아니다(같은 자리, D16)');
        assert.ok(!/공식/.test(W.$('#caPaneOwn').textContent), '일반 탭에 공식 과제 목록이나 안내가 나온다(D15)');
        W.$('#caName').value = '   '; W.$('#caAddOwn').click();
        assert.ok(W.toasts().includes('과제 이름을 입력하세요') && W.open('catAddModal'), '빈 이름을 막지 않았다');
        //  F24: 처음 고른 색 = 내 과제들이 아직 안 쓴 첫 색(모두 파랑을 쓰고 있다)
        assert.strictEqual(W.ev("palValue($('#caPalette'))"), '#2e9e6b', '일반 과제 추가 창의 처음 색이 아직 안 쓴 첫 색이 아니다(F24)');
        assert.strictEqual(W.$('#caPalette .swatch.on').dataset.color, '#2e9e6b', '처음 색 견본이 선택돼 보이지 않는다');
        W.$('#caName').value = '새 일반'; W.$('#caDesc').value = '새 메모';
        W.$('#caPalette .swatch:not(.on)').click();
        const color = W.ev("palValue($('#caPalette'))");
        W.$('#caAddOwn').click();
        await settle();
        const c = W.evJSON("state.categories.find(function(c){ return c.name === '새 일반'; })");
        assert.ok(c && c.desc === '새 메모' && c.color === color && !c.source, '일반 과제가 이름, 메모, 색으로 추가되지 않았다: ' + JSON.stringify(c));
        assert.ok(!W.open('catAddModal'), '일반 과제를 추가했는데 창이 닫히지 않았다(D16)');
        assert.ok(W.row(c.id), '내 과제 목록에 새 줄이 없다');
        assert.strictEqual(W.row(c.id).dataset.kind, 'personal'); assert.strictEqual(W.row(c.id).querySelector('.cat-tag'), null);
      });
    },
    //  근태 창의 [내 과제 열기](호스트가 __attendCatNew 를 부른다) = 내 과제 창만(과제 추가 창은 열지 않는다, 2026-11-16)
    async attendEntry(source) {
      await withBoot(source, async (W) => {
        W.ev("closeModal('#categoryModal')");
        W.ev('__attendCatNew()');
        assert.ok(W.open('categoryModal'), '근태 창 진입이 내 과제 창을 열지 않았다');
        assert.ok(!W.open('catAddModal'), '근태 창 진입이 과제 추가 창까지 열었다');
      });
    },
    //  긴 이름(D14): 두 줄을 넘으면 앞부분 … 끝 8자 · 원래 이름은 data-full · 들어가면 그대로
    async fitName(source) {
      await withBoot(source, async (W) => {
        const full = '2026년 차세대 통합 관제 시스템 고도화 및 대외 연동 인터페이스 개선 과제 (1차 사업)';
        const tail = full.slice(-8);
        W.ev(`(function(){
          var el = document.createElement('span'); el.className = 'cat-nm'; el.dataset.full = ${JSON.stringify(full)}; el.id = 'fitProbe';
          document.body.appendChild(el);
          Object.defineProperty(el, 'clientHeight', { get: function(){ return 40; } });
          Object.defineProperty(el, 'scrollHeight', { get: function(){ return el.textContent.length > 24 ? 80 : 40; } });
          catFitName(el);
        })()`);
        const out = W.$('#fitProbe').textContent;
        assert.ok(out.length <= 24 && out.includes('…'), '두 줄을 넘는 이름을 줄이지 않았다: ' + out);
        assert.ok(out.endsWith(tail), '줄인 이름이 끝 8자를 남기지 않는다: ' + out);
        assert.ok(full.startsWith(out.slice(0, out.indexOf('…')).trimEnd()), '앞부분이 원래 이름의 앞이 아니다: ' + out);
        assert.strictEqual(W.$('#fitProbe').dataset.full, full, '원래 이름(data-full)이 바뀌었다');
        W.ev("(function(){ var el = document.getElementById('fitProbe'); el.dataset.full = '짧은 이름'; catFitName(el); })()");
        assert.strictEqual(W.$('#fitProbe').textContent, '짧은 이름', '들어가는 이름을 바꿨다');
      });
    },
  };

  test('런타임①: 목록 줄 구조 · 공식, 삭제됨 표 · 기록 수 · 메모 줄 · 하단 연결 버튼 없음', () => checks.listRows(src));
  test('런타임②: ⋯ 메뉴 항목이 과제 종류마다 맞다 · 한 번에 하나 · 화살표 · Esc 는 메뉴만 · 바깥 클릭', () => checks.menuItems(src));
  test('런타임②b: ⋯ 메뉴는 화면 기준으로 ⋯ 옆(아래, 위, 화면 안) · 본문 스크롤과 창 크기 바뀜에 닫힘 · 순서는 한 줄 단추', () => checks.menuPlace(src));
  test('런타임③: 줄을 누르면 수정 창(⋯, ⠿ 는 아님) · 줄에서 Enter · ⋯ 의 수정', () => checks.rowOpensEdit(src));
  test('런타임④: 수정 저장 — 일반 이름 바꾸기(줄바꿈은 공백), 같은 이름과 빈 이름 거절, 공식 과제 이름 불변', () => checks.editSave(src));
  test('런타임⑤: 합치기 — 확인창 없음, 체크하면 일반 삭제, 공식 빼기, 기본 과제는 체크 없음', () => checks.mergeAfter(src));
  test('런타임⑥: 빼기는 사용 중이면 꺼짐, 0건이면 묻지 않고 바로', () => checks.unsubNow(src));
  test('런타임⑦: 순서 메뉴는 moveCategory 를 한 번 거쳐 저장 한 번', () => checks.orderViaMoveCategory(src));
  test('런타임⑧: 추가 창 공식 탭 — 표, 그룹, 펼침, [추가] 뒤 그 줄만 「✓ 내 과제」, 창은 열린 채, 연결 안 됨 상태', () => checks.addOfficial(src));
  test('런타임⑨: 추가 창 일반 탭 — 추가 뒤 창이 닫힘, [닫기] 는 같은 자리, 빈 이름 거절', () => checks.addOwn(src));
  test('런타임⑩: 근태 창의 [내 과제 열기]는 내 과제 창만 연다(과제 추가 창 없음)', () => checks.attendEntry(src));
  test('런타임⑪: 긴 이름은 앞부분 … 끝 8자(두 줄을 넘을 때만)', () => checks.fitName(src));
  test('런타임⑫: 공식 과제 수정 창은 이름 칸 대신 정보 블록(이름 한 번, 이름과 같은 줄 빼기), 일반, 기본, 사라진 공식 과제는 그대로(F25)', () => checks.editDetail(src));
  test('런타임⑬: 새 과제 처음 색은 안 쓴 색(다 쓰였으면 가장 적게 쓴 색), 이미 있는 과제 색은 그대로(F24)', () => checks.colorPick(src));

  //  (c) 변이 — 되돌아가면 안 되는 판을 만들고 같은 검사가 잡는지 본다
  test('변이①: 빼기를 늘 확인창으로 되돌리면 런타임⑥ 이 실패한다', async () => {
    const bad = mutate("  if(unsubscribeDbCat(id)){ save();", "  if(await confirmBox('내 캘린더에서 빼기', '뺄까요?', '빼기') !== 'ok') return;\n  if(unsubscribeDbCat(id)){ save();", src);
    await assert.rejects(() => checks.unsubNow(bad), /묻었다|물었다/);
  });
  test('변이②: 공식 과제 [추가] 뒤 창을 닫으면 런타임⑧ 이 실패한다', async () => {
    const bad = mutate("  toast(`'${catLabel(src)}'을(를) 내 캘린더에 추가했습니다`, 'success');\n  return true;",
      "  closeModal('#catAddModal');\n  toast(`'${catLabel(src)}'을(를) 내 캘린더에 추가했습니다`, 'success');\n  return true;", src);
    await assert.rejects(() => checks.addOfficial(bad), /창이 닫혔다/);
  });
  test('변이③: 줄 클릭이 수정 창을 열지 않으면 런타임③ 이 실패한다', async () => {
    const bad = mutate('      if(row) openCatEdit(row.dataset.id);\n', '', src);
    await assert.rejects(() => checks.rowOpensEdit(bad), /수정 창이 열리지 않았다/);
  });
  test('변이④: 끝 8자 보존을 빼면 런타임⑪ 이 실패한다', async () => {
    const bad = mutate("const catEllipsize = (full, k) => full.slice(0, k).trimEnd() + '…' + full.slice(-CAT_NAME_TAIL);",
      "const catEllipsize = (full, k) => full.slice(0, k).trimEnd() + '…';", src);
    await assert.rejects(() => checks.fitName(bad), /끝 8자/);
  });
  test('변이⑤: 일반 과제 추가 뒤 창을 닫지 않으면 런타임⑨ 가 실패한다', async () => {
    const bad = mutate("  addCategory(name, palValue($('#caPalette')), $('#caDesc').value.trim());\n  closeModal('#catAddModal');\n",
      "  addCategory(name, palValue($('#caPalette')), $('#caDesc').value.trim());\n", src);
    await assert.rejects(() => checks.addOwn(bad), /창이 닫히지 않았다/);
  });
  test('변이⑥: 합치기 체크를 무시하면 런타임⑤ 가 실패한다', async () => {
    const bad = mutate("after = kind !== 'default' && $('#cmvAfter').checked;", "after = false;", src);
    await assert.rejects(() => checks.mergeAfter(bad), /지워지지 않았다|빠지지 않았다/);
  });
  test('변이⑦: 공식 과제 수정이 이름 칸을 읽으면 런타임④ 가 실패한다', async () => {
    const bad = mutate('  if(isOfficialCat(c)) updateOfficialLocalFields(id, desc, color);\n  else if(isDefaultTask(c))',
      "  if(isOfficialCat(c)){ updateOfficialLocalFields(id, desc, color); c.name = catNameClean($('#ceName').value) || c.name; }\n  else if(isDefaultTask(c))", src);
    await assert.rejects(() => checks.editSave(bad), /공식 과제 이름이 바뀌었다/);
  });
  test('변이⑨: 아래가 모자랄 때 위로 뒤집지 않으면 런타임②b 가 실패한다', async () => {
    const bad = mutate('if(top + mh > vh - pad) top = ', 'if(false) top = ', src);
    await assert.rejects(() => checks.menuPlace(bad), /위로 떠야/);
  });
  test('변이⑩: 본문 스크롤에 메뉴를 닫지 않으면 런타임②b 가 실패한다', async () => {
    const bad = mutate("    if(t && t.nodeType === 1 && __catMenu.el.contains(t)) return;\n    catMenuClose(false);", "    return;", src);
    await assert.rejects(() => checks.menuPlace(bad), /스크롤했는데/);
  });
  test('변이⑪: 공식 편입 처음 색을 구분 색으로 되돌리면 런타임⑧ 이 실패한다(F24)', async () => {
    const bad = mutate('  const color = pickFreeColor(s.categories);', '  const color = sectionColor(src.sectionId);', src);
    await assert.rejects(() => checks.addOfficial(bad), /아직 안 쓴 첫 색이 아니다/);
  });
  test('변이⑫: 일반 과제 추가 창 처음 색을 팔레트 첫 색으로 되돌리면 런타임⑨ 가 실패한다(F24)', async () => {
    const bad = mutate("  renderPalette($('#caPalette'), pickFreeColor(state.categories));", "  renderPalette($('#caPalette'), PALETTE[0]);", src);
    await assert.rejects(() => checks.addOwn(bad), /처음 색이 아직 안 쓴 첫 색이 아니다/);
  });
  test('변이⑬: 이름과 같은 사업명 줄 빼기를 없애면 런타임⑫ 가 실패한다(F25)', async () => {
    const bad = mutate("    + (offTrim(c.projectName) === nm ? '' : row('사업명', val(c.projectName)))", "    + row('사업명', val(c.projectName))", src);
    await assert.rejects(() => checks.editDetail(bad), /이름과 같은 사업명 줄이 남았/);
  });
  test('변이⑧: 기본 과제 줄에도 ⋯ 를 주면 런타임② 가 실패한다', async () => {
    const bad = mutate("return catKindOf(c) === 'default' ? ''", "return false ? ''", src);
    await assert.rejects(() => checks.menuItems(bad), /기본 과제/);
  });
}
