// 알림 종 웹(docs/NOTIFY-BELL.md 8절, 10절 웹 목록, 2026-12-04)
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (S) 정적: 종류 표(NOTICE_KINDS) 다섯과 모르는 종류 모양, 배지는 종 안의 절대 위치(종 폭이 숫자에 따라 변하지 않는다), 제목은 자르지 않는다,
//       549px 이하에서 종은 ⋯ 의 "알림 n"(.mm-fold-pk 안)으로 접힌다, 720px 이하 알림 화면은 한 칸(목록 먼저, 고르면 오른쪽, [<]),
//       조회 주기 60초(보임)와 5분(숨음).
//   (R) jsdom(메인 창, 가짜 시계):
//       켤 때 바로 한 번 센다(60초를 기다리지 않는다). 배지 0(숨김), 3, 9+. aria-label 에 건수, 서버에 닿지 않으면 흐린 종.
//       토스트: 한 건은 "누가 무엇을: 일정 제목", 여럿은 "새 알림 n건". [보기]는 알림 화면을 열고 "되돌렸습니다" 가 없다. 같은 알림은 두 번 알리지 않는다
//       (계정별 localStorage 의 마지막 번호, 미리 적힌 번호도). 화면이 열려 있으면 토스트 없이 목록이 는다. 트레이(숨음)에서는 5분마다 세고
//       알리지 않다가 다시 보일 때 바로 세고 한 번 묶어 알린다. 로그인 창, 버전 관문 카드가 떠 있으면 세지 않는다.
//       화면: 종으로 열고 종과 Esc 로 닫는다. 목록 줄은 제목과 받은 때(관리자 메시지만 "관리자" 표시), 가장 최근의 안 읽은 알림을 고른다(맨 위가 읽은 것이어도),
//       자세히 제목 아래 누가 무엇을 했는지 한 줄(종류마다, 변경은 바뀐 칸 이름), 지우기(줄의 ✕, 모두 지우기, 확인 창 없음, 편집 잠금),
//       고르면 읽음과 배지 줄어듦, 오른쪽의 바뀐 내용 표, 바꾼 기록(두 번 이상일 때만), 지운 일정(흐림), 회색 꼬리표, [이 일정 달력에서 찾기](일정이 살아 있을 때만),
//       안 읽음 거르기, 모두 읽음, 서버에 닿지 않음, 빈 목록, 끝에 닿으면 다음 30건, 좁은 창은 목록 먼저와 [<].
//       [이 일정 달력에서 찾기]: 과제 탭으로 옮기고 그 날짜를 고르고 그 일정 칩을 강조한다. 강조는 6초 뒤 걷힌다.
//       열람 프레임, 열람 창, 관리 창, 근태 창에는 종이 없고 세지 않는다.
//   (R) jsdom(관리 창, 진짜 시계): 관리 › 알림 › 전체 메시지. 받는 사람은 읽기 전용, 제목이 비면 [보내기]가 꺼져 있다, 보내는 동안 단추만 흐리고
//       확인 창이 없다, 보내면 토스트, 입력 비움, 보낸 목록 다시 읽기(읽음 n/m).
//   (R) 2026-12-04 검토 고침: 수가 그대로인 새 알림(top), 늦게 커밋된 작은 번호(번호 집합), 열린 화면에서 없어진 줄과 gone, 값 커서와 겹친 줄과 멈춤,
//       모두 읽음 upTo, 반복 일정의 첫 회차 이동, [이 일정 달력에서 찾기]는 달력 목록의 과제만, 전체 메시지 시간 초과 뒤 확인.
//   (M) 변이: 토스트 중복 막기, 미리 적힌 번호, 관문, 가장 최근의 안 읽음 고르기, [보기]의 quiet, 숨음 주기, 열린 화면의 목록 늘리기,
//       바꾼 기록 두 번 기준, [이 일정 달력에서 찾기]의 살아 있는 일정 조건, 칩 강조, 다른 창의 종, 보낸 뒤 입력 비우기를 하나씩 깨면 위 시험이 잡는다.
// 사람과 과제 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM, loadPageSource, PAGES } from './harness.mjs';

const app = loadPageSource('main');
const appAdmin = loadPageSource('admin');   // 관리 창이 실제로 여는 문서(단계 B)
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  assert.strictEqual(text.indexOf(find, a + 1), -1, '변이 앵커가 둘 이상이다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
function styleOf(src) { return [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'); }

//  종류 꼬리표는 없다(2026-12-09). 종류마다 한 일(act)이 있고, 관리자 메시지만 작은 표시 "관리자"(카드와 토스트용 고정 '#rrggbb' 색)를 단다
function kindMarks(src) {
  const m = /const NOTICE_KINDS = \{([\s\S]*?)\n\};/.exec(src);
  const acts = [];
  for (const x of m[1].matchAll(/^  (\w+):\s+\{[^\n]*/gm)) {
    const a = /act: '([^']+)'/.exec(x[0]); assert.ok(a, '한 일(act)이 없다: ' + x[1]); acts.push(a[1]);
    if (x[1] === 'broadcast') assert.match(x[0], /mark: '관리자', cls: 'k-notice', bg: '#[0-9a-f]{6}', fg: '#[0-9a-f]{6}'/, '관리자 메시지의 "관리자" 표시(고정 #rrggbb 색)가 없다');
    else if (x[1] === 'release') assert.match(x[0], /mark: '새 버전', cls: 'k-release', bg: '#[0-9a-f]{6}', fg: '#[0-9a-f]{6}'/, '새 버전 알림의 "새 버전" 표시(고정 #rrggbb 색)가 없다(tests/release-notice.test.mjs)');
    else assert.ok(!/\b(tag|mark):/.test(x[0]), '일정 알림에 종류 표시가 남았다: ' + x[1]);
  }
  assert.deepStrictEqual(acts, ['나를 일정에 넣음', '나를 일정에서 뺌', '일정을 바꿈', '일정을 지움', '모두에게 보냄', '새 버전'], '한 일(act) 글이 사용자와 정한 것과 다르다');
  assert.ok(!/\b(tag|mark):/.test(/const NOTICE_UNKNOWN = [^\n]*/.exec(src)[0]), '모르는 종류에 표시가 있다');
}
// ── (S) 정적 ─────────────────────────────────────────────────────────
test('(S) 종류 표 여섯(새 버전 포함)과 모르는 종류, 칸 이름 한 곳, 조회 주기 60초와 5분', () => {
  const m = /const NOTICE_KINDS = \{([\s\S]*?)\n\};/.exec(app);
  assert.ok(m, 'NOTICE_KINDS 가 없다');
  assert.deepStrictEqual([...m[1].matchAll(/^  (\w+):\s+\{/gm)].map((x) => x[1]), ['pe_added', 'pe_removed', 'pe_changed', 'pe_deleted', 'broadcast', 'release'], '종류 여섯(2.1, 새 버전 2.4)이 아니다');
  assert.match(app, /const NOTICE_UNKNOWN = \{ act: '', frame: 'message', go: false \};/, '모르는 종류는 한 일 없이 메시지 틀(2.3, NOTICE-DELIVERY 3절)');
  kindMarks(app);
  assert.match(app, /const NOTICE_FIELDS = \{ date: '날짜', time: '시각', title: '제목', place: '장소' \};/);
  assert.match(app, /const NT_POLL_VIS = 60000, NT_POLL_HID = 300000;/, '조회 주기(7절)');
});
//  목록 한 줄(2026-12-09): 높이가 정해져 있고 제목은 한 줄 말줄임. 줄 높이가 제목 길이로 변하지 않는다(출렁임 없음).
//  지우기 ✕ 는 늘 자리를 차지하고 마우스나 초점이 있을 때만 보인다(나타날 때 글이 밀리지 않는다)
function rowFrameCss(css) {
  assert.match(css, /\.nb-l1\{[^}]*height:22px/, '목록 줄 높이가 고정이 아니다');
  assert.ok(!/\.nb-l2\b/.test(css), '옛 두 줄 틀(.nb-l2)이 남았다');
  assert.match(css, /\.nb-del\{[^}]*flex:none;width:22px[^}]*visibility:hidden\}/, '✕ 가 자리를 차지한 채 숨어 있지 않다(나타날 때 출렁인다)');
  assert.match(css, /\.nb-row:hover \.nb-del,\.nb-row:focus-within \.nb-del\{visibility:visible\}/, '✕ 가 마우스와 초점(키보드)에서 보이지 않는다');
  const t = /\.nb-title\{([^}]*)\}/.exec(css);
  assert.ok(t && /ellipsis/.test(t[1]) && /nowrap/.test(t[1]), '목록 제목이 한 줄 말줄임이 아니다(두 줄 고정이 깨진다)');
}
//  머리(2026-12-14): 왼쪽 "알림"과 "안 읽음 n", 오른쪽 [모두 읽음](accent 글자 단추) [모두 지우기](회색 글자 단추, 마우스와 초점이면 빨강) 얇은 세로 선, ×.
//  거르기([전체] [안 읽음])는 없다(화면, 상태, unreadOnly 로 읽기, "안 읽은 알림이 없습니다")
function headBar(src, css) {
  assert.match(src, /<div class="ns-hl">[^\n]*<h2>알림<\/h2><span class="nb-cnt" id="nsCnt"><\/span><\/div>/, '머리 왼쪽이 "알림"과 안 읽음 수가 아니다');
  assert.match(src, /<div class="ns-hr">\s*<button type="button" class="ns-tb" id="nsAllRead" disabled>모두 읽음<\/button>\s*<button type="button" class="ns-tb mute" id="nsDelAll" disabled>모두 지우기<\/button>\s*<span class="ns-vsep" aria-hidden="true"><\/span>\s*<button type="button" class="x" data-close aria-label="닫기">×<\/button>\s*<\/div>/,
    '머리 오른쪽이 [모두 읽음] [모두 지우기] 세로 선 × 차례가 아니다');
  assert.ok(!/id="nsFilter"|nb-filter|data-f="unread"/.test(src), '거르기 단추가 남았다');
  assert.ok(!/NT\.filter|ntSyncFilter|안 읽은 알림이 없습니다/.test(src), '거르기 상태나 빈 안내가 남았다');
  for (const f of ['ntLoadList', 'ntRefreshOpen']) assert.ok(!/unreadOnly/.test(extractFunction(src, f).replace(/\/\/[^\n]*/g, '')), `${f} 가 unreadOnly 로 읽는다(거르기는 없다)`);
  assert.match(css, /\.ns-tb\{border:0;background-color:transparent;[^}]*color:var\(--accent-2\)/, '[모두 읽음]이 테두리 없는 accent 글자 단추가 아니다');
  assert.match(css, /\.ns-tb\.mute\{color:var\(--muted\)/, '[모두 지우기]가 회색 글자 단추가 아니다');
  assert.match(css, /\.ns-tb\.mute:hover:not\(:disabled\),\.ns-tb\.mute:focus-visible:not\(:disabled\)\{color:var\(--danger-text\)/, '[모두 지우기]가 마우스와 초점에서 빨강이 아니다');
  assert.match(css, /\.ns-tb:disabled\{opacity:\.45/, '흐린 글자 단추 모양이 없다');
  assert.match(css, /\.ns-tb:focus-visible\{outline:2px solid var\(--accent\)/, '글자 단추의 초점 링이 없다');
  assert.match(css, /\.ns-vsep\{[^}]*width:1px[^}]*background-color:var\(--line-2\)/, '× 앞 얇은 세로 선이 없다');
}
test('(S) 배지는 종 안의 절대 위치(종 폭 고정), 목록 줄 높이 고정(제목 말줄임, ✕ 자리), 549px 이하 ⋯ 의 "알림 n", 720px 이하 한 칸, 머리 [모두 읽음] 다음 [모두 지우기]', () => {
  const css = styleOf(app);
  headBar(app, css);
  assert.match(css, /#btnBell\{position:relative\}\s*#btnBell \.nb-badge\{position:absolute;/, '배지가 절대 위치가 아니다(숫자에 따라 종 폭이 변한다)');
  rowFrameCss(css);
  assert.match(css, /@media \(max-width:549px\)\{ #btnBell\{display:none\} \}/, '549px 이하에서 종을 접는 규칙이 없다');
  assert.match(app, /<div class="mm-fold-pk">[\s\S]{0,200}<button id="btnBellFold">알림<\/button>[\s\S]{0,40}<hr>\s*<\/div>/, '⋯ 의 접기 자리(.mm-fold-pk)에 "알림" 이 없다');
  assert.match(css, /#noticeModal \.ns-modal\.has-sel \.ns-list\{display:none\}/, '좁은 창에서 고르면 목록을 감추지 않는다');
  assert.match(css, /#noticeModal \.ns-modal\.has-sel \.ns-back\{display:inline-flex\}/, '좁은 창의 [<] 가 없다');
  //  달력 칩 강조는 그릴 때마다 상태(PCAL.hl)를 본다. 다시 그려도 6초 동안 남는다
  assert.match(extractFunction(app, 'pcEvHtml'), /pcHlIs\(e\) \? ' pc-hl' : ''/, '칩 강조를 그리는 자리가 없다');
});
test('(M) 머리: 거르기를 되살리거나 단추 차례, 모양, 빨강, 흐림, 세로 선을 깨면 headBar 가 잡는다', () => {
  const H = (src) => headBar(src, styleOf(src));
  const nope = (fn, re) => { let e = null; try { fn(); } catch (x) { e = x; } assert.ok(e, '변이를 잡지 못했다'); assert.match(String(e.message), re); };
  nope(() => H(mutate(app, '<button type="button" class="ns-tb" id="nsAllRead" disabled>모두 읽음</button>', '<div class="nb-filter" id="nsFilter"></div><button type="button" class="ns-tb" id="nsAllRead" disabled>모두 읽음</button>')), /차례|거르기 단추/);
  nope(() => H(mutate(app, "  const q = {};   // 거르기 없음", "  const q = {}; if(NT.unread) q.unreadOnly = true;   // 거르기 없음")), /unreadOnly/);
  nope(() => H(mutate(app, `<button type="button" class="ns-tb" id="nsAllRead" disabled>모두 읽음</button>
        <button type="button" class="ns-tb mute" id="nsDelAll" disabled>모두 지우기</button>`, `<button type="button" class="ns-tb mute" id="nsDelAll" disabled>모두 지우기</button>
        <button type="button" class="ns-tb" id="nsAllRead" disabled>모두 읽음</button>`)), /차례/);
  nope(() => H(mutate(app, '        <span class="ns-vsep" aria-hidden="true"></span>\n', '')), /차례/);
  nope(() => H(mutate(app, '.ns-tb.mute:hover:not(:disabled),.ns-tb.mute:focus-visible:not(:disabled){color:var(--danger-text)', '.ns-tb.mute:hover:not(:disabled){color:var(--danger-text)')), /빨강/);
  nope(() => H(mutate(app, '.ns-tb:disabled{opacity:.45', '.ns-tb:disabled{opacity:1')), /흐린/);
  nope(() => H(mutate(app, '.ns-tb{border:0;background-color:transparent;', '.ns-tb{border:1px solid var(--line-2);background-color:transparent;')), /accent 글자 단추/);
});

// 종(40px + 간격 8px)이 늘린 폭을 상단바 라벨 접기 경계로 갚는다(2026-12-04 실위젯 실측, 세 탭 모두 1030px 이상 한 줄).
//  👥 라벨 1279 이하, 검색과 문의 라벨 1030-1179, 내 과제 라벨 1030-1099. 숫자의 근거는 본문 CSS 주석
function bellWidthBudget(css) {
  assert.match(css, /@media \(max-width:1279px\)\{\s*#btnPeerPick \.btn-label\{display:none\}/, '👥 라벨 접기 경계가 1279px 가 아니다(근태 탭 1200-1255px 에서 두 줄)');
  assert.match(css, /@media \(min-width:1030px\) and \(max-width:1179px\)\{\s*#btnSearch \.btn-label,#btnFeedback \.btn-label\{display:none\}/, '검색, 문의 라벨 접기 띠가 1030-1179px 가 아니다');
  assert.match(css, /@media \(min-width:1030px\) and \(max-width:1099px\)\{\s*#btnCatsTop \.btn-label\{display:none\}/, '내 과제 라벨 접기 띠가 1030-1099px 가 아니다');
  assert.ok(!/max-width:1199px\)\{\s*#btnPeerPick/.test(css), '옛 1199px 경계가 남았다');
}
test('(S) 종이 늘린 폭: 상단바 라벨 접기 경계가 종을 넣은 폭 예산(1279, 1179, 1099)이다', () => bellWidthBudget(styleOf(app)));
test('(M) 경계를 옛 값(1199, 1079)으로 되돌리거나 내 과제 띠를 빼면 폭 예산 단언이 잡는다', () => {
  assert.throws(() => bellWidthBudget(styleOf(mutate(app, '@media (max-width:1279px){', '@media (max-width:1199px){'))), /1279px/);
  assert.throws(() => bellWidthBudget(styleOf(mutate(app, '@media (min-width:1030px) and (max-width:1179px){\n  #btnSearch .btn-label', '@media (min-width:1030px) and (max-width:1079px){\n  #btnSearch .btn-label'))), /1030-1179px/);
  assert.throws(() => bellWidthBudget(styleOf(mutate(app, '  #btnCatsTop .btn-label{display:none}\n', ''))), /1030-1099px/);
});
//  오른쪽 칸 줄 높이 고정(2026-12-10): 값이 사람 알약이든 "-" 든 줄 높이가 같다. 칸 줄 높이(px)와 알약 높이(줄 높이 + 위아래 여백 + 테두리 2px)가 같아야 한다
function detailRowFixed(css) {
  const dl = /\.nd-dl\{[^}]*\}/.exec(css), chip = /\.nd-ppl span\{[^}]*\}/.exec(css);
  assert.ok(dl && chip, '알림 오른쪽 칸(.nd-dl)이나 사람 알약(.nd-ppl span) 규칙이 없다');
  const lh = /line-height:(\d+)px/.exec(dl[0]);
  assert.ok(lh, '알림 오른쪽 칸 줄 높이가 px 고정이 아니다(글자 크기 배수면 알약 줄과 "-" 줄 높이가 다르다)');
  const clh = /line-height:(\d+)px/.exec(chip[0]), pad = /padding:(\d+)(?:px)? \d+px/.exec(chip[0]), bd = /border:(\d+)px/.exec(chip[0]);
  assert.ok(clh && pad && bd, '사람 알약의 줄 높이, 여백, 테두리가 px 로 정해져 있지 않다');
  const h = Number(clh[1]) + 2 * Number(pad[1]) + 2 * Number(bd[1]);
  assert.strictEqual(h, Number(lh[1]), `사람 알약 높이(${h}px)가 칸 줄 높이(${lh[1]}px)와 달라 알약 줄과 "-" 줄 높이가 다르다`);
}
test('(S) 알림 오른쪽 칸: 줄 높이 21px 고정, 사람 알약도 21px 라 값이 알약이든 "-" 든 줄 높이가 같다', () => detailRowFixed(styleOf(app)));
test('(M) 줄 높이를 글자 배수로 되돌리거나 알약 여백을 옛 1px 로 되돌리면 줄 높이 단언이 잡는다', () => {
  assert.throws(() => detailRowFixed(styleOf(mutate(app, 'font-size:var(--fs-emph);line-height:21px}', 'font-size:var(--fs-emph);line-height:1.5}'))), /px 고정이 아니다/);
  assert.throws(() => detailRowFixed(styleOf(mutate(app, 'border-radius:12px;padding:0 10px;line-height:19px;', 'border-radius:12px;padding:1px 10px;line-height:19px;'))), /알약 높이/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('notice-web: jsdom 미설치, 알림 종 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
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
  const P1 = '11111111-1111-4111-8111-111111111111';
  const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const PROJECTS = [{ projectUid: P1, name: '가상 과제 알파', color: '#3e5be0', active: true, writable: true, members: 4 }];
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  const D = (day) => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; };
  const EV = (n, o = {}) => Object.assign({ eventUid: U(n), projectUid: P1, title: '가상 검토 회의', startDate: D(14), endDate: D(14), startTime: '10:00', endTime: '11:00',
    location: '', memo: '', result: '', resultBy: '', resultAt: null, members: [], rowVersion: 3, deleted: false, createdBy: '김하늘', updatedBy: '김하늘',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', recurFreq: null, recurExcept: [] }, o);
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

  //  알림 줄(NoticeDb 의 ROW). 일정 알림의 snap 은 알림 때 모습이다
  const SNAP = { projectUid: P1, projectName: '가상 과제 알파', eventUid: U(1), title: '가상 검토 회의', date: '12/8(화)', start: '10:00', end: '11:00', startDate: D(14), endDate: D(14), place: '3층 회의실' };
  const LONG = '가상 과제 알파 통합 시험 준비 회의와 장비 반입 일정 조율, 아주 긴 제목이라도 목록에서 자르지 않고 줄을 바꿔 다 보여 준다';
  const CHG = [{ f: 'time', from: '10:00~11:00', to: '14:00~15:00' }];
  const ROW = (id, kind, o = {}) => Object.assign({ id, kind, actor: '김하늘', actorId: 21, actorExtra: 0, projectId: 3, projectName: '가상 과제 알파', targetId: 9,
    occDate: null, title: '가상 검토 회의', detail: { snap: SNAP }, targetGone: false, createdAt: ago(id), readAt: null }, o);
  const ROWS = () => [
    ROW(20, 'broadcast', { actor: '박관리', title: '12월 정기 점검 안내', detail: { body: '12월 6일 저녁에 서버를 점검합니다.\n그 사이에는 저장이 되지 않습니다.' }, readAt: ago(1) }),
    ROW(19, 'pe_changed', { actorExtra: 1, title: LONG, detail: { snap: SNAP, changes: CHG, n: 2,
      hist: [{ at: ago(30), actor: '김하늘', changes: [{ f: 'date', from: '12/7(월)', to: '12/8(화)' }] }, { at: ago(19), actor: '이바다', changes: CHG }] } }),
    ROW(18, 'pe_added'),
    ROW(17, 'pe_removed', { readAt: ago(2) }),
    ROW(16, 'pe_deleted', { readAt: ago(2), targetGone: true }),
    ROW(15, 'zz_future', { actor: '', title: '새 판의 알림', detail: { body: '이 판은 모르는 종류' }, readAt: ago(2) }),
  ];
  const LIVE = { eventUid: U(1), projectUid: P1, projectName: '가상 과제 알파', title: '가상 검토 회의', date: '12/8(화)', start: '14:00', end: '15:00',
    occDate: D(14), startDate: D(14), endDate: D(14), place: '3층 회의실', memo: '', people: [{ name: '김연구', me: true }, { name: '김하늘' }],
    recurFreq: null, recurExcept: [], seriesStart: D(14), seriesEnd: D(14), inCalendar: true };

  async function boot({ url = 'https://tcapp.local/', seed = null, src = app, full = true, host = true } = {}) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        if (host) win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.__narrow = false; win.__vis = 'visible'; win.__focus = true;
        //  상황표(NOTICE-DELIVERY 2절)는 포커스를 보지 않는다(12/09). 앱 알림의 "뒤에 있어도 토스트" 시험과 변이가 포커스를 바꿔 보도록 hasFocus 를 시험이 정한다
        win.document.hasFocus = () => !!win.__focus;
        win.matchMedia = (q) => ({ matches: /max-width:\s*(720|760)px/.test(q) ? !!win.__narrow : false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => win.__vis });
        Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => win.__vis === 'hidden' });
        if (seed) for (const [k, v] of Object.entries(seed)) win.localStorage.setItem(k, v);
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
      key(k) { (doc.activeElement || doc.body).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); },
      async vis(v) { w.__vis = v; doc.dispatchEvent(new w.Event('visibilitychange')); await settle(); },
      open: () => W.ev("isOverlayOpen(document.getElementById('noticeModal'))"),
      //  토스트는 6초 뒤 사라지므로(가짜 시계) 뜬 것을 모두 적어 둔다
      seen: [], tags: [],
      toasts: () => W.seen.slice(),
      badge: () => { const g = W.q('#btnBell .nb-badge'); return g && !g.classList.contains('hidden') ? g.textContent : ''; },
      rowIds: () => W.qa('#nsList .nb-row').map((r) => Number(r.dataset.ntid)),
      close: () => { try { w.close(); } catch (_) {} },
    };
    const stack = doc.getElementById('toastStack');
    if (stack) new w.MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = n.querySelector && n.querySelector('.t-msg'); if (t) { W.seen.push(t.textContent); W.tags.push((n.querySelector('.t-tag') || {}).textContent || ''); } } }).observe(stack, { childList: true });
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
  async function withBoot(fn, opt = {}) { const W = await boot(opt); try { return await fn(W); } finally { W.close(); } }
  //  켤 때 첫 조회(켜자마자 나간다)에 답한다. unread > 0 이면 토스트용 목록도 답한다
  async function startup(W, unread, rows = []) {
    assert.strictEqual(W.pend('noticeCount').length, 1, '켤 때 바로 세지 않는다(첫 조회가 60초 뒤로 밀렸다)');
    await W.reply('noticeCount', { ok: true, unread });
    if (unread > 0) await W.reply('noticeList', { ok: true, rows, more: false });
  }
  async function openScreen(W, rows = ROWS(), more = false) {
    await W.click('#btnBell');
    assert.ok(W.open(), '종을 눌러도 알림 화면이 열리지 않았다');
    const q = await W.reply('noticeList', { ok: true, rows, more });
    assert.ok(!q.unreadOnly && !q.before, '처음 여는 목록은 전체 첫 쪽이다');
  }
  const getReply = (row, event, o = {}) => ({ ok: true, notice: Object.assign({}, row, { readAt: row.readAt || new Date().toISOString() }, o), event });

  // ── 켤 때, 배지, 토스트 ──
  async function startToast(W) {
    assert.strictEqual(W.badge(), '', '세기 전 배지가 보인다');
    await startup(W, 3, [ROW(12, 'pe_added'), ROW(11, 'pe_added'), ROW(10, 'pe_changed')]);
    assert.strictEqual(W.badge(), '3');
    assert.strictEqual(W.el('btnBell').getAttribute('aria-label'), '알림, 안 읽음 3건', '종 이름에 건수가 없다');
    assert.strictEqual(W.el('btnBellFold').textContent, '알림 3', '⋯ 의 접힌 종에 건수가 없다');
    assert.deepStrictEqual(W.toasts(), ['새 알림 3건'], '켤 때 지난 알림을 묶어 한 번 알리지 않았다');
    assert.deepStrictEqual(JSON.parse(W.ev("localStorage.getItem('tc_noticeToasted:k1')") || '[]'), [12, 11, 10], '알린 번호들을 계정별로 적지 않았다');
    //  같은 수면 다시 알리지 않는다(목록도 읽지 않는다)
    await W.tick(59000);
    assert.strictEqual(W.pend('noticeCount').length, 0, '60초 전에 다시 셌다');
    await W.tick(1000);
    const lists = W.count('noticeList');
    await W.reply('noticeCount', { ok: true, unread: 3 });
    assert.strictEqual(W.count('noticeList'), lists, '새 알림이 없는데 목록을 읽었다');
    //  한 건이 새로 오면 그 문장
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 4 });
    await W.reply('noticeList', { ok: true, rows: [ROW(13, 'pe_added', { actor: '이바다', title: '가상 착수 회의' }), ROW(12, 'pe_added'), ROW(11, 'pe_added'), ROW(10, 'pe_changed')], more: false });
    assert.deepStrictEqual(W.toasts(), ['새 알림 3건', '이바다 님이 나를 일정에 넣음: 가상 착수 회의'], '새 알림 한 건이 "누가 무엇을: 일정 제목"으로 뜨지 않았다(또는 같은 알림을 다시 알렸다)');
    //  토스트 문구(2026-12-09): 한 건은 자세히와 같은 "누가 무엇을" 과 일정 제목, 종류 꼬리표는 없다. 관리자 메시지만 앞에 [관리자]
    assert.deepStrictEqual(W.tags, ['', ''], '일정 알림 토스트에 종류 꼬리표가 남았다');
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 5 });
    await W.reply('noticeList', { ok: true, rows: [ROW(14, 'broadcast', { actor: '박관리', title: '가상 점검 안내', detail: { body: 'x' } }), ROW(13, 'pe_added', { actor: '이바다', title: '가상 착수 회의' }), ROW(12, 'pe_added'), ROW(11, 'pe_added'), ROW(10, 'pe_changed')], more: false });
    assert.deepStrictEqual([W.toasts().pop(), W.tags.pop()], ['박관리 님이 모두에게 보냄: 가상 점검 안내', '관리자'], '관리자 메시지 토스트가 [관리자] 누가 무엇을: 제목이 아니다(관리자 표시가 없다)');
    assert.ok(W.qa('#toastStack .toast .t-tag').pop().style.backgroundColor, '토스트의 관리자 표시에 색이 없다');
    assert.strictEqual(W.posts.filter((p) => p.cmd === 'noticeCard').length, 0, '앱 창이 맨 앞인데 카드를 보냈다');
    //  [보기] 는 알림 화면을 연다. 되돌리기 토스트가 없다
    const btn = W.qa('#toastStack .toast').pop().querySelector('.t-undo');
    assert.ok(btn && btn.textContent === '보기', '토스트에 [보기]가 없다');
    await W.click(btn);
    assert.ok(W.open(), '[보기]가 알림 화면을 열지 않았다');
    assert.ok(!W.toasts().includes('되돌렸습니다'), '[보기]를 누르자 "되돌렸습니다" 가 떴다(quiet 아님)');
    //  배지 9+ 와 0(숨김)
    W.ev('NT.unread = 12; ntPaintBell()');
    assert.strictEqual(W.badge(), '9+');
    W.ev('NT.unread = 0; ntPaintBell()');
    assert.strictEqual(W.badge(), '', '0 이면 배지가 없어야 한다');
    assert.strictEqual(W.el('btnBell').getAttribute('aria-label'), '알림');
  }
  test('(R) 켤 때 바로 센다, 배지와 이름의 건수, 여럿은 "새 알림 n건" 한 건은 누가 무엇을과 일정 제목(관리자 메시지만 [관리자]), 같은 알림은 다시 알리지 않는다, [보기]는 화면(되돌림 없음), 9+ 와 0', () => withBoot(startToast));

  async function seeded(W) {
    await startup(W, 3, [ROW(12, 'pe_added'), ROW(11, 'pe_added'), ROW(10, 'pe_changed')]);
    assert.deepStrictEqual(W.toasts(), [], '이미 알린 알림(계정별 마지막 번호 12)을 켤 때 다시 알렸다');
  }
  test('(R) 옛 판의 마지막 번호(바닥)보다 작거나 같은 알림은 켤 때 알리지 않는다', () => withBoot(seeded, { seed: { 'tc_noticeToast:k1': '12' } }));
  test('(R) 적힌 번호 집합에 든 알림은 켤 때 알리지 않는다', () => withBoot(seeded, { seed: { 'tc_noticeToasted:k1': '[10,11,12]' } }));

  //  늦게 커밋된 작은 번호: 12 를 알린 뒤 11 이 새로 오면(다른 사람의 저장이 번호를 먼저 받고 나중에 커밋) 11 도 알린다
  async function outOfOrder(W) {
    await startup(W, 1, [ROW(12, 'pe_added', { title: '가상 착수 회의' })]);
    assert.deepStrictEqual(W.toasts(), ['김하늘 님이 나를 일정에 넣음: 가상 착수 회의']);
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 2 });
    await W.reply('noticeList', { ok: true, rows: [ROW(12, 'pe_added', { title: '가상 착수 회의' }), ROW(11, 'pe_removed', { actor: '이바다', title: '가상 장애 점검' })], more: false });
    assert.deepStrictEqual(W.toasts(), ['김하늘 님이 나를 일정에 넣음: 가상 착수 회의', '이바다 님이 나를 일정에서 뺌: 가상 장애 점검'], '늦게 커밋된 작은 번호의 알림을 건너뛰었다(가장 큰 번호 하나로 막았다)');
    assert.deepStrictEqual(JSON.parse(W.ev("localStorage.getItem('tc_noticeToasted:k1')")), [12, 11]);
    //  집합은 200개까지만 둔다
    W.ev('ntNoteSeen(Array.from({ length: 250 }, (_, i) => ({ id: 1000 + i, readAt: null })))');
    const kept = JSON.parse(W.ev("localStorage.getItem('tc_noticeToasted:k1')"));
    assert.ok(kept.length === 200 && kept[199] === 1249, '번호 집합이 최근 200개로 묶이지 않는다');
  }
  test('(R) 늦게 커밋된 작은 번호도 알린다(번호 집합), 집합은 최근 200개', () => withBoot(outOfOrder));

  //  수가 그대로인 새 알림(일정 삭제가 안 읽은 변경을 대신, 한 트랜잭션): top 이 새것이면 토스트. 읽어서 top 이 옛것이 되면 아무것도 읽지 않는다
  const TOP = (id, min) => ({ id, at: ago(min) });
  async function replaced(W) {
    assert.strictEqual(W.pend('noticeCount').length, 1);
    await W.reply('noticeCount', { ok: true, unread: 2, top: TOP(11, 5) });
    await W.reply('noticeList', { ok: true, rows: [ROW(11, 'pe_changed'), ROW(10, 'pe_added')], more: false });
    assert.deepStrictEqual(W.toasts(), ['새 알림 2건']);
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 2, top: TOP(12, 0) });
    assert.strictEqual(W.pend('noticeList').length, 1, '수가 그대로인 새 알림(삭제가 변경을 대신함)을 보지 못했다');
    await W.reply('noticeList', { ok: true, rows: [ROW(12, 'pe_deleted', { title: '가상 운영 점검' }), ROW(10, 'pe_added')], more: false });
    assert.deepStrictEqual(W.toasts(), ['새 알림 2건', '김하늘 님이 일정을 지움: 가상 운영 점검'], '대신한 삭제 알림을 토스트로 알리지 않았다');
    //  다른 PC 에서 12 를 읽어 top 이 옛것(10)으로 내려갔다: 새로 온 것이 아니다
    await W.tick(60000);
    const lists = W.count('noticeList');
    await W.reply('noticeCount', { ok: true, unread: 1, top: TOP(10, 10) });
    assert.strictEqual(W.count('noticeList'), lists, '읽어서 top 이 내려갔는데 새 알림으로 쳤다');
  }
  test('(R) 수가 그대로여도 top(가장 최근 안 읽은 받음)이 새것이면 알린다, 읽어서 내려간 top 은 아니다', () => withBoot(replaced));

  async function offline(W) {
    await W.reply('noticeCount', { ok: false, error: { kind: 'db', message: '서버에 연결하지 못했습니다' } });
    assert.ok(W.el('btnBell').classList.contains('off'), '세지 못했는데 종이 흐리지 않다');
    assert.strictEqual(W.el('btnBell').getAttribute('aria-label'), '알림, 서버에 닿지 않음');
    assert.strictEqual(W.badge(), '');
    await W.click('#btnBell');
    await W.reply('noticeList', { ok: false, error: { kind: 'db', message: 'x' } });
    assert.match(W.el('nsList').textContent, /서버에 닿지 않아 알림을 읽지 못했습니다/);
    assert.strictEqual(W.el('nsPane').textContent, '');
    assert.ok(W.el('nsAllRead').disabled, '서버에 닿지 않는데 [모두 읽음]이 켜져 있다');
    //  다시 닿으면 종이 돌아온다
    W.key('Escape'); await W.tick(500);
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.ok(!W.el('btnBell').classList.contains('off'), '다시 닿았는데 종이 흐리다');
  }
  test('(R) 서버에 닿지 않음: 흐린 종과 이름, 화면은 한 줄 안내, 다시 닿으면 돌아온다', () => withBoot(offline));

  // ── 화면 ──
  async function screen(W) {
    await startup(W, 2, [ROW(19, 'pe_changed'), ROW(18, 'pe_added')]);
    await openScreen(W);
    assert.strictEqual(W.el('btnBell').getAttribute('aria-expanded'), 'true');
    assert.deepStrictEqual(W.rowIds(), [20, 19, 18, 17, 16, 15]);
    //  목록 한 줄(2026-12-09 사용자): 일정 제목(말줄임)과 받은 때, 지우기 ✕ 만. 종류 꼬리표, 과제, 보낸 사람은 없다. 관리자 메시지만 제목 앞에 "관리자"
    const marks = W.qa('#nsList .nb-row .nb-tag').map((t) => [t.closest('.nb-row').dataset.ntid, t.textContent, t.className]);
    assert.deepStrictEqual(marks, [['20', '관리자', 'nb-tag k-notice']], '종류 꼬리표가 남았거나 관리자 메시지의 "관리자" 표시가 없다');
    assert.ok(W.qa('#nsList .nb-row').every((r) => r.children.length === 1 && r.children[0].className === 'nb-l1' && r.querySelector('.nb-title') && r.querySelector('.nb-ago') && r.querySelector('.nb-del')), '목록 줄이 한 줄(제목, 받은 때, ✕) 틀이 아니다');
    assert.ok(!W.q('#nsList .nb-l2, #nsList .nb-pj, #nsList .nb-who, #nsList .nb-chg, #nsList .nb-av'), '목록 줄에 옛 틀(아랫줄, 과제, 보낸 사람, 바뀐 내용 상자, 동그라미)이 남았다');
    const r19 = W.q('#nsList .nb-row[data-ntid="19"]');
    const ago19 = r19.querySelector('.nb-ago').textContent;
    assert.ok(ago19, '받은 때가 없다');
    assert.strictEqual(r19.textContent, LONG + ago19 + '✕', '목록 줄에 제목과 받은 때 말고 다른 글이 있다');
    assert.strictEqual(r19.getAttribute('aria-label'), LONG + ', 김하늘 님 외 1명이 시각을 바꿈, ' + ago19, '줄 이름(aria-label)에 누가 무엇을 한 줄이 없다');
    assert.ok(W.q('#nsList .nb-row[data-ntid="16"]').classList.contains('gone'), '삭제 알림 줄이 흐리지 않다(제목 취소선)');
    const r20 = W.q('#nsList .nb-row[data-ntid="20"]');
    assert.strictEqual(r20.querySelector('.nb-l1').firstElementChild.textContent, '관리자', '"관리자" 표시가 제목 앞이 아니다');
    assert.strictEqual(r20.querySelector('.nb-title').textContent, '12월 정기 점검 안내');
    //  가장 최근의 안 읽은 알림(19)을 고른다. 맨 위(20)는 읽은 것이다
    const g = await W.reply('noticeGet', getReply(ROWS()[1], LIVE));
    assert.strictEqual(g.id, 19, '가장 최근의 안 읽은 알림을 고르지 않았다');
    assert.ok(W.q('#nsList .nb-row[data-ntid="19"]').classList.contains('sel'));
    assert.ok(!W.q('#nsList .nb-row[data-ntid="19"]').classList.contains('unread'), '고른 알림이 읽음이 되지 않았다');
    assert.strictEqual(W.badge(), '1', '읽었는데 배지가 줄지 않았다');
    assert.strictEqual(W.el('nsCnt').textContent, '안 읽음 1');
    //  오른쪽(일정 틀): 머리 제목 받은 시각(종류 꼬리표 없음), 바로 아래 누가 무엇을 한 줄, 같은 표(칸 순서 고정, 보낸 사람 칸은 한 줄이 대신),
    //  바뀐 내용(옛값 취소선 → 새값 굵게), 접힌 "바꾼 기록 N건", [이 일정 달력에서 찾기]
    const pane = W.el('nsPane');
    const kv = () => [[...pane.querySelectorAll('.nd-dl dt')].map((x) => x.textContent), [...pane.querySelectorAll('.nd-dl dd')].map((x) => x.textContent)];
    const did = () => (pane.querySelector('.nd-hh + .nd-did') || {}).textContent;
    const EVT = ['과제', '일시', '장소', '참여자', '바뀐 내용'];
    assert.deepStrictEqual(kv()[0], EVT, '일정 알림 표의 칸 순서가 문서와 다르다(보낸 사람 칸이 남았다)');
    assert.ok(pane.querySelector('.nd-hh .at').textContent, '머리에 받은 시각이 없다');
    assert.ok(!pane.querySelector('.nd-hh .nb-tag'), '자세히 머리에 종류 꼬리표가 남았다');
    assert.strictEqual(did(), '김하늘 님 외 1명이 시각을 바꿈', '제목 아래 누가 무엇을 한 줄(바뀐 칸 이름, 외 n명)이 없다');
    assert.ok(!/바꿨습니다/.test(pane.textContent) && !pane.querySelector('.nd-sum'), '자세히에 옛 요약 문장이 남았다');
    assert.deepStrictEqual(kv()[1].slice(0, 4), ['가상 과제 알파', '12/8(화) 14:00~15:00', '3층 회의실', '김연구김하늘']);
    assert.strictEqual(pane.querySelectorAll('.nd-chg .nd-cl').length, 1, '바뀐 내용 줄이 없다');
    assert.deepStrictEqual([pane.querySelector('.nd-cl .f').textContent, pane.querySelector('.nd-cl s').textContent, pane.querySelector('.nd-cl b').textContent], ['시각', '10:00~11:00', '14:00~15:00'], '바뀐 내용이 칸 이름 옛값(취소선) → 새값(굵게)이 아니다');
    const fold = pane.querySelector('details.nd-hist');
    assert.ok(fold && !fold.open && fold.querySelector('summary').textContent === '바꾼 기록 2건', '여러 번 바뀐 알림에 접힌 "바꾼 기록 N건" 이 없다');
    assert.strictEqual(pane.querySelectorAll('.nd-hist li').length, 2, '두 번 바뀐 기록이 없다');
    assert.ok(pane.querySelector('#nsGo') && !pane.querySelector('#nsGo').disabled, '살아 있는 일정인데 [이 일정 달력에서 찾기]가 눌리지 않는다');
    assert.strictEqual(pane.querySelector('#nsGo').textContent, '이 일정 달력에서 찾기', '단추 이름이 [이 일정 달력에서 찾기]가 아니다');
    assert.ok(!pane.querySelector('.nd-gtag'), '살아 있는 일정에 회색 꼬리표가 붙었다');
    assert.ok(pane.querySelector('.nd-dl dd.hot'), '바뀐 칸이 강조되지 않았다');
    assert.deepStrictEqual([...pane.querySelectorAll('.nd-ppl span')].map((s) => s.textContent), ['김연구', '김하늘']);
    //  일정이 지워진 추가 알림(18 을 지운 일정으로): 알림 때 모습, 회색 "지운 일정", 단추는 회색으로 같은 자리, 값 없는 칸은 "-"
    await W.click('#nsList .nb-row[data-ntid="18"]');
    await W.reply('noticeGet', getReply(ROWS()[2], null, { targetGone: true }));
    assert.strictEqual(pane.querySelector('.nd-gtag')?.textContent, '지운 일정', '지운 일정의 회색 꼬리표가 없다');
    assert.ok(pane.querySelector('#nsGo') && pane.querySelector('#nsGo').disabled, '일정이 없는데 [이 일정 달력에서 찾기]가 눌린다(또는 자리가 없다)');
    assert.deepStrictEqual(kv(), [EVT, ['가상 과제 알파', '12/8(화) 10:00~11:00', '3층 회의실', '-', '-']], '값이 없는 칸을 "-" 로 두지 않았다(또는 칸이 빠졌다)');
    assert.strictEqual(did(), '김하늘 님이 나를 일정에 넣음', '참여자로 넣은 알림의 한 줄이 다르다');
    assert.strictEqual(W.badge(), '', '둘 다 읽었는데 배지가 남았다');
    assert.ok(W.q('#nsList .nb-row[data-ntid="19"]') && !W.q('#nsList .nb-row[data-ntid="19"]').classList.contains('sel'), '앞서 고른 줄의 고름 표시가 남았다');
    //  볼 수 없는 일정(지워지지 않았는데 event 가 null). 빠짐은 참여자 칩의 내 이름 취소선
    await W.click('#nsList .nb-row[data-ntid="17"]');
    await W.reply('noticeGet', getReply(ROWS()[3], null));
    assert.strictEqual(pane.querySelector('.nd-gtag')?.textContent, '볼 수 없는 일정');
    assert.strictEqual(pane.querySelector('.nd-ppl .out')?.textContent, '김연구', '빠진 알림에 내 이름을 취소선으로 두지 않았다');
    assert.strictEqual(did(), '김하늘 님이 나를 일정에서 뺌', '참여자에서 뺀 알림의 한 줄이 다르다');
    //  삭제 알림: 늘 알림 때 모습, 제목 취소선, 값 흐림, 꼬리표 없음, 단추는 회색으로 자리만
    await W.click('#nsList .nb-row[data-ntid="16"]');
    await W.reply('noticeGet', getReply(ROWS()[4], null));
    assert.ok(pane.querySelector('.nd-dl.nd-gone'), '삭제 알림의 일정이 흐리지 않다');
    assert.ok(pane.querySelector('.nd-hh h3.gone'), '삭제 알림의 제목에 취소선이 없다');
    assert.ok(!pane.querySelector('.nd-gtag') && pane.querySelector('#nsGo')?.disabled === true, '삭제 알림의 단추가 회색으로 자리를 지키지 않는다');
    assert.deepStrictEqual(kv()[0], EVT);
    assert.strictEqual(did(), '김하늘 님이 일정을 지움', '지운 알림의 한 줄이 다르다');
    //  관리자 메시지(메시지 틀): 한 줄 "박관리 님이 모두에게 보냄", 받는 사람 모두(보낸 사람 칸은 한 줄이 대신), 본문 상자, 이동 없음. 모르는 종류도 메시지 틀
    await W.click('#nsList .nb-row[data-ntid="20"]');
    await W.reply('noticeGet', getReply(ROWS()[0], null));
    assert.deepStrictEqual(kv(), [['받는 사람'], ['모두']], '관리자 메시지의 메시지 틀이 문서와 다르다');
    assert.strictEqual(did(), '박관리 님이 모두에게 보냄', '관리자 메시지의 한 줄이 다르다');
    assert.match(pane.querySelector('.nm-body').textContent, /12월 6일 저녁에/);
    assert.ok(!pane.querySelector('#nsGo') && !/보냈습니다/.test(pane.textContent), '메시지 틀에 단추나 요약 문장이 있다');
    await W.click('#nsList .nb-row[data-ntid="15"]');
    await W.reply('noticeGet', getReply(ROWS()[5], null));
    assert.strictEqual(pane.querySelector('.nd-hh h3').textContent, '새 판의 알림');
    assert.deepStrictEqual(kv(), [['받는 사람', '보낸 사람'], ['-', '-']], '모르는 종류가 메시지 틀이 아니다(한 줄이 없으니 보낸 사람 칸을 둔다)');
    assert.ok(!pane.querySelector('.nd-did'), '모르는 종류에 누가 무엇을 한 줄이 나왔다');
    assert.strictEqual(pane.querySelector('.nm-body')?.textContent, '이 판은 모르는 종류');
    //  바꾼 기록은 두 번 이상일 때만(한 번이면 바뀐 내용 표로 충분)
    const one = ROW(30, 'pe_changed', { detail: { snap: SNAP, changes: CHG, n: 1, hist: [{ at: ago(3), actor: '김하늘', changes: CHG }] } });
    assert.ok(!/nd-hist/.test(W.ev(`ntPaneHtml(${JSON.stringify(one)}, ${JSON.stringify(LIVE)}, true)`)), '한 번 바뀐 알림에 바꾼 기록이 나왔다');
    //  거르기는 없다(2026-12-14)
    assert.ok(!W.q('#nsFilter') && !W.q('#noticeModal [data-f]'), '머리에 거르기 단추가 남았다');
    //  종을 다시 누르면 닫힌다, Esc 도
    await W.click('#btnBell'); await W.tick(500);
    assert.ok(!W.open(), '종을 다시 눌러도 닫히지 않았다');
    assert.strictEqual(W.el('btnBell').getAttribute('aria-expanded'), 'false');
    await W.click('#btnBell');
    const q = await W.reply('noticeList', { ok: true, rows: [], more: false });
    assert.ok(!q.unreadOnly, '목록을 unreadOnly 로 읽는다(거르기는 없다)');
    assert.strictEqual(W.el('nsList').textContent, '알림이 없습니다', '빈 목록 안내');
    W.key('Escape'); await W.tick(500);
    assert.ok(!W.open(), 'Esc 로 닫히지 않았다');
  }
  test('(R) 화면: 목록 줄은 제목과 받은 때(관리자 표시만), 자세히 누가 무엇을 한 줄, 가장 최근의 안 읽음 고르기, 읽음과 배지, 바뀐 내용과 바꾼 기록, 지운 일정과 회색 꼬리표, 이동은 살아 있을 때만, 거르기 없음, 종과 Esc 로 닫기', () => withBoot(screen));

  async function readAllPage(W) {
    await startup(W, 0);
    const page = Array.from({ length: 30 }, (_, i) => ROW(100 - i, 'pe_added', { readAt: i < 3 ? null : ago(1) }));
    W.ev('NT.unread = 3; ntPaintBell()');
    await openScreen(W, page, true);
    await W.reply('noticeGet', getReply(page[0], LIVE));
    //  끝에 닿으면 다음 30건(before = 마지막 번호)
    W.el('nsList').dispatchEvent(new W.w.Event('scroll'));
    await settle();
    //  커서는 앞 쪽 마지막 줄의 값(받은 시각과 id). 회신에 이미 있는 줄(쪽 사이에 합쳐져 올라온 줄)은 한 번만
    const q = await W.reply('noticeList', { ok: true, rows: [ROW(80, 'pe_added', { readAt: ago(1) }), ROW(70, 'pe_added', { readAt: ago(1) }), ROW(69, 'pe_added', { readAt: ago(1) })], more: false });
    assert.deepStrictEqual([q.beforeAt, q.beforeId, q.before], [page[29].createdAt, 71, undefined], '다음 쪽 커서가 마지막 줄의 받은 시각과 번호가 아니다');
    assert.strictEqual(W.rowIds().length, 32, '다음 쪽이 목록 끝에 붙지 않았다(또는 이미 있는 줄을 또 붙였다)');
    assert.strictEqual(new Set(W.rowIds()).size, 32, '같은 알림이 두 줄이다');
    W.el('nsList').dispatchEvent(new W.w.Event('scroll')); await settle();
    assert.strictEqual(W.pend('noticeList').length, 0, '끝인데 또 읽었다');
    //  모두 읽음: 화면에 읽어 둔 가장 최근 받음까지만(그 뒤에 온 알림은 그대로)
    assert.ok(!W.el('nsAllRead').disabled);
    await W.click('#nsAllRead');
    const newest = W.ev('JSON.stringify(NT.rows.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)[0])');
    const ra = await W.reply('noticeReadAll', { ok: true, n: 2 });
    assert.deepStrictEqual([ra.upToAt, ra.upToId], [JSON.parse(newest).createdAt, JSON.parse(newest).id], '모두 읽음이 읽어 둔 가장 최근 받음(upToAt, upToId)을 보내지 않는다');
    assert.strictEqual(W.qa('#nsList .nb-row.unread').length, 0, '모두 읽음 뒤에도 안 읽은 줄이 남았다');
    assert.strictEqual(W.badge(), '');
    assert.ok(W.el('nsAllRead').disabled, '안 읽은 것이 없는데 [모두 읽음]이 켜져 있다');
  }
  test('(R) 끝에 닿으면 다음 30건, 끝이면 그만, 모두 읽음', () => withBoot(readAllPage));

  async function narrow(W) {
    await startup(W, 0);
    W.w.__narrow = true;
    await openScreen(W);
    assert.strictEqual(W.pend('noticeGet').length, 0, '좁은 창인데 처음부터 오른쪽을 열었다(목록 먼저)');
    assert.ok(!W.q('#noticeModal .ns-modal').classList.contains('has-sel'));
    await W.click('#nsList .nb-row[data-ntid="18"]');
    assert.ok(W.q('#noticeModal .ns-modal').classList.contains('has-sel'), '좁은 창에서 고르면 오른쪽으로 넘어가지 않는다');
    await W.reply('noticeGet', getReply(ROWS()[2], LIVE));
    await W.click('#nsBack');
    assert.ok(!W.q('#noticeModal .ns-modal').classList.contains('has-sel'), '[<] 가 목록으로 돌아가지 않는다');
    assert.strictEqual(W.el('nsPane').textContent, '');
    //  ⋯ 의 접힌 종도 같은 화면을 연다
    W.key('Escape'); await W.tick(500);
    await W.click('#btnBellFold');
    assert.ok(W.open(), '⋯ 의 "알림" 이 화면을 열지 않았다');
  }
  test('(R) 좁은 창: 목록 먼저, 고르면 오른쪽, [<] 로 목록, ⋯ 의 "알림" 도 같은 화면', () => withBoot(narrow));

  // ── 조회 주기와 토스트 규칙 ──
  async function openNoToast(W) {
    await startup(W, 1, [ROW(10, 'pe_added')]);
    assert.strictEqual(W.toasts().length, 1);
    await openScreen(W, [ROW(10, 'pe_added')]);
    await W.reply('noticeGet', getReply(ROW(10, 'pe_added'), LIVE));
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 1 });
    assert.strictEqual(W.pend('noticeList').length, 1, '화면이 열린 채 온 알림이 목록 위에 붙지 않았다(목록을 다시 읽지 않았다)');
    await W.reply('noticeList', { ok: true, rows: [ROW(11, 'pe_changed'), ROW(10, 'pe_added', { readAt: ago(0) })], more: false });
    assert.deepStrictEqual(W.rowIds(), [11, 10], '화면이 열린 채 온 알림이 목록 위에 붙지 않았다');
    assert.strictEqual(W.toasts().length, 1, '화면이 열려 있는데 토스트가 떴다');
    assert.strictEqual(W.badge(), '1');
    //  닫은 뒤에도 그 알림은 이미 본 것이라 다시 알리지 않는다
    W.key('Escape'); await W.tick(500);
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 2 });
    await W.reply('noticeList', { ok: true, rows: [ROW(11, 'pe_changed')], more: false });
    assert.strictEqual(W.toasts().length, 1, '화면에서 본 알림을 닫은 뒤 토스트로 다시 알렸다');
  }
  test('(R) 화면이 열려 있으면 토스트 없이 목록 위에 붙는다, 화면에서 본 알림은 뒤에 다시 알리지 않는다', () => withBoot(openNoToast));

  async function tray(W) {
    await startup(W, 0);
    await W.vis('hidden');
    await W.tick(60000);
    assert.strictEqual(W.pend('noticeCount').length, 0, '숨은 창(트레이)이 60초마다 셌다');
    await W.tick(240000);
    await W.reply('noticeCount', { ok: true, unread: 2 });
    assert.strictEqual(W.pend('noticeList').length, 0, '숨은 동안 토스트용 목록을 읽었다');
    assert.strictEqual(W.badge(), '2', '숨은 동안에도 배지는 맞춰야 한다');
    await W.tick(60000);
    assert.strictEqual(W.pend('noticeCount').length, 0, '숨은 창의 다음 조회가 5분이 아니다');
    //  다시 보이면 바로 세고, 숨은 동안 온 것을 한 번 묶어 알린다
    W.ev('NT.lastAt = 0');   // 진짜 시계로 3초 안의 반복을 막는 거름(트레이에서 돌아오는 것은 그보다 늦다)
    await W.vis('visible');
    assert.strictEqual(W.pend('noticeCount').length, 1, '다시 보였는데 바로 세지 않았다');
    await W.reply('noticeCount', { ok: true, unread: 2 });
    await W.reply('noticeList', { ok: true, rows: [ROW(31, 'pe_added'), ROW(30, 'pe_changed')], more: false });
    assert.deepStrictEqual(W.toasts(), ['새 알림 2건'], '트레이에서 돌아왔을 때 한 번 묶어 알리지 않았다');
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 2 });
    assert.strictEqual(W.pend('noticeList').length, 0);
    assert.strictEqual(W.toasts().length, 1, '같은 알림을 다시 알렸다');
  }
  //  트레이 시험은 상황표의 앱 알림 줄이다(카드뷰는 숨은 동안에도 카드로 알린다, 아래 상황표 시험)
  const APP_MODE = { tc_noticeDelivery: '{"mode":"app","mail":false}' };
  test('(R) 트레이(앱 알림): 숨으면 5분마다 세고 알리지 않는다, 다시 보이면 바로 세고 한 번 묶어 알린다', () => withBoot(tray, { seed: APP_MODE }));

  async function gates(W) {
    await startup(W, 0);
    W.ev('showLoginGate(true)');
    await W.tick(60000);
    assert.strictEqual(W.pend('noticeCount').length, 0, '로그인 창이 떠 있는데 셌다');
    await W.click('#btnBell');
    assert.ok(!W.open(), '로그인 창 아래에서 알림 화면이 열렸다');
    W.ev('hideLoginGate()');
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 0 });
    W.ev("__vg = { state: 'needUpdate' }");
    await W.tick(60000);
    assert.strictEqual(W.pend('noticeCount').length, 0, '버전 관문 카드가 떠 있는데 셌다');
  }
  test('(R) 로그인 창과 버전 관문 카드가 떠 있으면 세지 않고 화면도 열지 않는다', () => withBoot(gates));

  // ── [이 일정 달력에서 찾기] ──
  async function jump(W) {
    await startup(W, 0);
    const row = ROW(19, 'pe_changed', { detail: { snap: SNAP, changes: CHG, n: 1 } });
    await openScreen(W, [row]);
    await W.reply('noticeGet', getReply(row, LIVE));
    assert.ok(!W.ev('pcOn()'), '시험 준비: 처음부터 과제 탭이다');
    await W.click('#nsGo');
    await W.tick(500);
    assert.ok(!W.open(), '[이 일정 달력에서 찾기] 뒤에도 알림 화면이 남았다');
    assert.ok(W.ev('pcOn()'), '과제 탭으로 옮기지 않았다');
    await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
    await W.reply('pcWatchList', { ok: true, data: { projects: [], max: 50 } });
    assert.strictEqual(W.pend('projectCalendarLoad').length, 1, '범위 읽기가 한 번이 아니다(탭 바꾸기의 읽기와 겹쳤다)');
    const q = W.pend('projectCalendarLoad')[0];
    await W.reply('projectCalendarLoad', { ok: true, data: { projects: (q.projectUids || []).map((u) => ({ projectUid: u, writable: true, mine: true })), events: [EV(1), EV(2, { title: '다른 일정', startDate: D(15), endDate: D(15) })], excluded: [], from: q.from, to: q.to } });
    await W.tick(5);
    assert.strictEqual(W.ev('PCAL.anchor'), D(14), '그 일정 날짜를 고르지 않았다');
    const chip = W.q(`#pcView .pc-ev[data-ev="${U(1)}"]`);
    assert.ok(chip, '시험 준비: 달력에 그 일정 칩이 없다');
    assert.ok(chip.classList.contains('pc-hl'), '옮겨 온 일정 칩이 강조되지 않았다');
    assert.ok(!W.q(`#pcView .pc-ev[data-ev="${U(2)}"]`)?.classList.contains('pc-hl'), '다른 칩도 강조됐다');
    await W.tick(6000);
    assert.strictEqual(W.qa('#pcView .pc-ev.pc-hl').length, 0, '6초가 지나도 강조가 남았다');
  }
  test('(R) [이 일정 달력에서 찾기]: 화면을 닫고 과제 탭으로, 그 날짜를 고르고 그 일정 칩을 6초 강조(검색 이동과 같은 pcGoEvent)', () => withBoot(jump));

  //  반복 일정 전체 알림: 첫 회차가 아니라 오늘 또는 그 뒤의 첫 회차(예외일 제외, 검색 이동 pcsGoDate 와 같은 규칙)로 가고 그 회차 칩을 강조한다
  async function jumpRecur(W) {
    await startup(W, 0);
    const t = W.ev('todayYmd()'), start = W.ev(`addDays(todayYmd(), -21)`), next = W.ev(`addDays(todayYmd(), 7)`);
    const live = Object.assign({}, LIVE, { occDate: null, startDate: start, endDate: start, seriesStart: start, seriesEnd: start, recurFreq: 'weekly', recurExcept: [t], repeatName: '매주' });
    const row = ROW(19, 'pe_changed', { detail: { snap: SNAP, changes: CHG, n: 1 } });
    await openScreen(W, [row]);
    await W.reply('noticeGet', getReply(row, live));
    await W.click('#nsGo');
    await W.tick(500);
    await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
    await W.reply('pcWatchList', { ok: true, data: { projects: [], max: 50 } });
    const q = W.pend('projectCalendarLoad')[0];
    await W.reply('projectCalendarLoad', { ok: true, data: { projects: (q.projectUids || []).map((u) => ({ projectUid: u, writable: true, mine: true })),
      events: [EV(1, { startDate: start, endDate: start, recurFreq: 'weekly', recurExcept: [t] })], excluded: [], from: q.from, to: q.to } });
    await W.tick(5);
    assert.strictEqual(W.ev('PCAL.anchor'), next, '반복 일정 전체 알림이 오늘 이후 첫 회차(예외일 건너뜀)로 가지 않았다');
    assert.strictEqual(W.ev('PCAL.hl && PCAL.hl.occ'), next, '그 회차 칩만 강조하지 않는다');
    //  앞으로 400일 회차가 모두 예외면 지난 마지막 회차로 간다. 회차 알림(occDate)은 그 회차
    const allEx = Array.from({ length: 60 }, (_, i) => W.ev(`addDays(todayYmd(), ${7 * i})`));
    assert.strictEqual(W.ev(`ntGoDate(${JSON.stringify(Object.assign({}, live, { recurExcept: allEx }))})`), W.ev('addDays(todayYmd(), -7)'), '앞으로 회차가 없으면 지난 마지막 회차로 가지 않는다');
    assert.strictEqual(W.ev(`ntGoDate(${JSON.stringify(Object.assign({}, live, { occDate: start }))})`), start, '회차 알림(occDate)은 그 회차로 가야 한다');
  }
  test('(R) [이 일정 달력에서 찾기] 반복 일정: 오늘 이후 첫 회차(예외일 건너뜀), 없으면 지난 마지막 회차, 회차 알림은 그 회차', () => withBoot(jumpRecur));

  //  [이 일정 달력에서 찾기]는 닿을 수 있을 때만: 호스트의 inCalendar, 과제 목록을 읽었으면 그 목록(pcGoEvent 가 켤 수 있는 과제)
  async function goShown(W) {
    await startup(W, 0);
    const row = ROW(19, 'pe_changed', { detail: { snap: SNAP, changes: CHG, n: 1 } });
    const has = (ev) => /id="nsGo">/.test(W.ev(`ntPaneHtml(${JSON.stringify(row)}, ${JSON.stringify(ev)}, true)`));
    assert.ok(has(LIVE), '닿을 수 있는 일정인데 [이 일정 달력에서 찾기]가 없다');
    assert.ok(!has(Object.assign({}, LIVE, { inCalendar: false })), '달력 목록에 없는 과제(내 과제도 관심 과제도 아님)에 [이 일정 달력에서 찾기]가 있다');
    W.ev('PCAL.loaded = true; PCAL.projects = []; PCAL.watch = []');
    assert.ok(!has(LIVE), '읽은 과제 목록에 없는 과제에 [이 일정 달력에서 찾기]가 있다');
    W.ev(`PCAL.watch = [{ projectUid: ${JSON.stringify(P1)}, name: 'x', hidden: true, mine: false }]`);
    assert.ok(!has(LIVE), '숨겨진 관심 과제에 [이 일정 달력에서 찾기]가 있다');
    W.ev(`PCAL.watch = [{ projectUid: ${JSON.stringify(P1)}, name: 'x', hidden: false, mine: false }]`);
    assert.ok(has(LIVE), '관심 과제인데 [이 일정 달력에서 찾기]가 없다');
  }
  test('(R) [이 일정 달력에서 찾기]는 그 과제가 달력 목록에 있을 때만(inCalendar, 읽은 과제 목록, 숨긴 관심 과제 제외)', () => withBoot(goShown));

  //  화면이 열린 채 일정 삭제가 안 읽은 변경을 대신했다(수 그대로, top 이 새것): 목록을 다시 읽어 없어진 줄을 빼고 새 삭제 줄을 위에, 고른 줄이 없어졌으면 다음 줄.
  //  그 뒤 고른 줄이 서버에서 없으면(kind gone) 오류 토스트 없이 그 줄을 빼고 다음 줄을 고른다
  async function vanish(W) {
    await startup(W, 0);
    W.ev('NT.unread = 2; ntPaintBell()');
    await openScreen(W);
    await W.reply('noticeGet', getReply(ROWS()[1], LIVE));   // 19 를 골랐다
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 2, top: TOP(21, 0) });
    const rows2 = [ROW(21, 'pe_deleted', { targetGone: true }), ...ROWS().filter((x) => x.id !== 19)];
    await W.reply('noticeList', { ok: true, rows: rows2, more: false });
    assert.deepStrictEqual(W.rowIds(), [21, 20, 18, 17, 16, 15], '없어진 줄(19)을 빼고 새 삭제 줄을 위에 붙이지 않았다');
    const g = W.pend('noticeGet').pop();
    assert.ok(g && g.id === 18, '고른 줄이 없어졌는데 다음 줄을 고르지 않았다');
    await W.reply('noticeGet', getReply(ROWS()[2], LIVE));
    //  고르는 사이 없어진 줄(17): 오류 토스트 없이 빼고 다음(16)을 고르고 목록을 다시 읽는다
    const n0 = W.toasts().length;
    await W.click('#nsList .nb-row[data-ntid="17"]');
    await W.reply('noticeGet', { ok: false, error: { kind: 'gone', message: '없는 알림입니다.' } });
    assert.ok(!W.rowIds().includes(17), '없는 알림 줄을 빼지 않았다');
    assert.strictEqual(W.toasts().length, n0, '없는 알림을 골랐을 때 토스트가 떴다');
    assert.strictEqual(W.pend('noticeGet').pop()?.id, 16, '없는 알림 다음 줄을 고르지 않았다');
    assert.strictEqual(W.pend('noticeList').length, 1, '없는 알림을 만난 뒤 목록을 다시 읽지 않았다');
  }
  test('(R) 열린 화면: 수가 그대로인 대신하기도 목록을 고친다(없어진 줄 빼기, 다음 줄 고르기), 없는 알림(gone)은 오류 없이 다음 줄', () => withBoot(vanish));

  //  쪽이 다 이미 있는 줄이어도 멈추지 않는다: 커서는 받은 쪽 마지막 줄로 옮기고 바로 다음 쪽
  async function pageStall(W) {
    await startup(W, 0);
    const page = Array.from({ length: 30 }, (_, i) => ROW(100 - i, 'pe_added', { readAt: ago(1) }));
    await openScreen(W, page, true);
    await W.reply('noticeGet', getReply(page[0], LIVE));
    W.el('nsList').dispatchEvent(new W.w.Event('scroll')); await settle();
    const dup = [ROW(80, 'pe_added', { readAt: ago(1), createdAt: ago(200) }), ROW(75, 'pe_added', { readAt: ago(1), createdAt: ago(201) })];
    await W.reply('noticeList', { ok: true, rows: dup, more: true });
    const q3 = W.pend('noticeList').pop();
    assert.ok(q3, '다 이미 있는 줄인 쪽 뒤에 멈췄다(다음 쪽을 읽지 않았다)');
    assert.deepStrictEqual([q3.beforeAt, q3.beforeId], [dup[1].createdAt, 75], '커서를 받은 쪽 마지막 줄로 옮기지 않았다');
    await W.reply('noticeList', { ok: true, rows: [ROW(60, 'pe_added', { readAt: ago(1), createdAt: ago(300) })], more: false });
    assert.strictEqual(W.rowIds().length, 31);
  }
  test('(R) 다음 쪽이 다 이미 있는 줄이어도 커서를 옮겨 이어 읽는다(멈추지 않음)', () => withBoot(pageStall));

  // ── 누가 무엇을 한 줄(2026-12-09) ──
  async function didLine(W) {
    await startup(W, 0);
    const d = (row) => W.ev(`ntDid(ntNorm(${JSON.stringify(row)}))`);
    const C = (...fs) => ({ snap: SNAP, changes: fs.map((f) => ({ f, from: 'a', to: 'b' })) });
    assert.strictEqual(d(ROW(1, 'pe_added', { actor: '박성봉' })), '박성봉 님이 나를 일정에 넣음');
    assert.strictEqual(d(ROW(2, 'pe_removed', { actor: '박성봉' })), '박성봉 님이 나를 일정에서 뺌');
    assert.strictEqual(d(ROW(3, 'pe_deleted', { actor: '박성봉' })), '박성봉 님이 일정을 지움');
    assert.strictEqual(d(ROW(4, 'broadcast', { actor: '박성봉', detail: { body: 'x' } })), '박성봉 님이 모두에게 보냄');
    assert.strictEqual(d(ROW(5, 'pe_changed', { actor: '박성봉', detail: C('time', 'place') })), '박성봉 님이 시각, 장소를 바꿈', '바뀐 칸 이름(여럿이면 쉼표)과 조사가 다르다');
    assert.strictEqual(d(ROW(6, 'pe_changed', { actor: '박성봉', detail: C('date') })), '박성봉 님이 날짜를 바꿈', '받침 없는 칸 이름의 조사가 "를" 이 아니다');
    assert.strictEqual(d(ROW(7, 'pe_changed', { actor: '박성봉', detail: C('title') })), '박성봉 님이 제목을 바꿈', '받침 있는 칸 이름의 조사가 "을" 이 아니다');
    assert.strictEqual(d(ROW(8, 'pe_changed', { actor: '박성봉', actorExtra: 2, detail: C('date', 'time', 'date', 'title', 'place') })), '박성봉 님 외 2명이 날짜, 시각, 제목, 장소를 바꿈', '합친 알림이 바뀐 칸 전부(같은 칸 한 번)와 외 n명이 아니다');
    assert.strictEqual(d(ROW(9, 'pe_changed', { actor: '박성봉', detail: { snap: SNAP } })), '박성봉 님이 일정을 바꿈', '바뀐 칸이 없을 때 "일정을 바꿈" 이 아니다');
    assert.strictEqual(d(ROW(10, 'pe_added', { actor: '' })), '알 수 없는 사람 님이 나를 일정에 넣음');
    assert.strictEqual(d(ROW(11, 'zz_future', { actor: '박성봉' })), '', '모르는 종류에 한 줄이 생겼다');
  }
  test('(R) 누가 무엇을 한 줄: 넣음, 뺌, 바꿈(바뀐 칸 이름과 조사, 합친 칸 전부, 외 n명), 지움, 모두에게 보냄, 모르는 종류는 없음', () => withBoot(didLine));

  // ── 지우기(내 목록에서만, 2026-12-09) ──
  //  줄의 ✕ 는 그 줄만 지운다(고르지 않는다, 확인 창 없음). 안 읽은 줄이면 수가 준다. 고른 줄이면 자세히를 비운다(다음 줄을 골라 읽음으로 만들지 않는다).
  //  [모두 지우기]는 화면에 읽어 둔 가장 최근 받음(upToAt, upToId)까지 안 읽은 알림도 지운다. 안 읽은 수는 서버에서 다시 센다. 목록이 비면 흐림. 편집 잠금이면 보내지 않는다
  async function deleting(W) {
    await startup(W, 0);
    W.ev('NT.unread = 2; ntPaintBell()');
    await openScreen(W);
    await W.reply('noticeGet', getReply(ROWS()[1], LIVE));   // 19 를 골랐다(읽음). 안 읽음은 18 하나
    assert.strictEqual(W.badge(), '1');
    assert.ok(!W.el('nsDelAll').disabled, '목록이 있는데 [모두 지우기]가 흐리다');
    //  ✕ 의 Enter 는 줄을 고르지 않는다(단추 자신의 클릭이 된다)
    const x17 = W.q('#nsList .nb-row[data-ntid="17"] .nb-del');
    assert.strictEqual(x17.getAttribute('aria-label'), '이 알림 지우기');
    x17.focus(); W.key('Enter'); await settle();
    assert.strictEqual(W.pend('noticeGet').length, 0, '✕ 에서 Enter 를 누르자 줄을 골랐다');
    //  편집 잠금: 보내지 않고 잠금 안내
    W.ev('unsaved = true');
    await W.click(x17);
    assert.strictEqual(W.count('noticeDelete'), 0, '편집 잠금인데 지우기를 보냈다');
    assert.ok(W.toasts().includes(W.ev('CONN_LOCK_MSG')), '편집 잠금 안내가 없다');
    W.ev('unsaved = false');
    //  읽은 줄(17, 고르지 않은 줄) 지우기: 고르지 않는다, 수 그대로, 고른 19 는 그대로
    await W.click(x17);
    assert.strictEqual(W.pend('noticeGet').length, 0, '✕ 를 누르자 줄을 골랐다');
    const d1 = await W.reply('noticeDelete', { ok: true, n: 1 });
    assert.strictEqual(d1.id, 17, '지우기가 그 알림 번호를 보내지 않았다');
    assert.deepStrictEqual(W.rowIds(), [20, 19, 18, 16, 15], '지운 줄이 목록에 남았다');
    assert.strictEqual(W.badge(), '1', '읽은 줄을 지웠는데 수가 바뀌었다');
    assert.ok(W.q('#nsList .nb-row[data-ntid="19"]').classList.contains('sel') && W.el('nsPane').textContent, '다른 줄을 지웠는데 고른 줄과 자세히가 바뀌었다');
    //  실패하면 줄을 두고 오류 한 줄
    await W.click('#nsList .nb-row[data-ntid="16"] .nb-del');
    await W.reply('noticeDelete', { ok: false, error: { kind: 'db', message: '서버에 연결하지 못했습니다' } });
    assert.ok(W.rowIds().includes(16) && /서버에 연결하지 못했습니다/.test(W.el('toastStackErr').textContent), '지우기에 실패했는데 줄이 빠졌거나 안내가 없다');
    //  안 읽은 줄 지우기: 수가 준다
    await W.click('#nsList .nb-row[data-ntid="18"] .nb-del');
    await W.reply('noticeDelete', { ok: true, n: 1 });
    assert.deepStrictEqual([W.rowIds(), W.badge(), W.el('nsCnt').textContent], [[20, 19, 16, 15], '', ''], '안 읽은 줄을 지웠는데 수가 남았거나 줄이 남았다');
    //  고른 줄(19)을 ✕ 로 지우면 자세히는 빈다(다음 줄을 골라 읽음으로 만들지 않는다)
    await W.click('#nsList .nb-row[data-ntid="19"] .nb-del');
    await W.reply('noticeDelete', { ok: true, n: 1 });
    assert.deepStrictEqual([W.rowIds(), W.ev('NT.sel'), W.el('nsPane').textContent, W.pend('noticeGet').length], [[20, 16, 15], null, '', 0], '고른 줄을 지웠는데 자세히를 비우지 않았다(또는 다음 줄을 골랐다)');
    await W.click('#nsList .nb-row[data-ntid="20"]');
    await W.reply('noticeGet', getReply(ROWS()[0], null));
    //  모두 지우기: 읽어 둔 가장 최근 받음까지, 안 읽은 것도(16 을 안 읽음으로, 목록에 읽어 오지 않은 옛 안 읽은 줄 둘). 고른 20 이 빠지면 자세히는 빈다.
    //  목록 밖의 안 읽은 줄도 서버에서 지워졌으니 수는 다시 센다
    //  ✕ 셋이 부른 다시 세기를 다 끝낸다(지우는 사이 나간 세기는 버리고 다시 센다)
    while (W.pend('noticeCount').length) await W.reply('noticeCount', { ok: true, unread: 0 });
    W.ev('NT.rows.find(x => x.id === 16).readAt = null; NT.unread = 3; ntPaintBell()');
    assert.strictEqual(W.badge(), '3');
    W.ev('ntCheckNow()');   // 지우기 전에 나간 세기(옛 스냅샷, 회신은 아래에서 늦게 온다)
    await W.click('#nsDelAll');
    assert.ok(W.el('nsDelAll').disabled, '지우는 동안 [모두 지우기]가 흐리지 않다');
    const newest = JSON.parse(W.ev('JSON.stringify(NT.rows.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)[0])'));
    const dr = await W.reply('noticeDeleteAll', { ok: true, n: 6 });
    assert.deepStrictEqual([dr.upToAt, dr.upToId], [newest.createdAt, newest.id], '모두 지우기가 읽어 둔 가장 최근 받음(upToAt, upToId)을 보내지 않는다');
    assert.deepStrictEqual(W.rowIds(), [], '안 읽은 줄이 남았거나 지운 줄이 목록에 남았다');
    assert.deepStrictEqual([W.ev('NT.sel'), W.el('nsPane').textContent, W.pend('noticeGet').length], [null, '', 0], '고른 줄을 지웠는데 자세히를 비우지 않았다(또는 다음 줄을 골랐다)');
    assert.strictEqual(W.badge(), '2', '목록의 안 읽은 줄을 지웠는데 수가 그대로다');
    await W.reply('noticeCount', { ok: true, unread: 3 });   // 지우기 전에 나간 세기가 늦게 왔다
    assert.strictEqual(W.badge(), '2', '지우기 전에 나간 세기가 옛 수를 되살렸다');
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.deepStrictEqual([W.badge(), W.el('nsCnt').textContent, W.el('nsList').textContent], ['', '', '알림이 없습니다'], '모두 지운 뒤 수를 다시 세지 않았거나 빈 목록 안내가 없다');
    assert.ok(W.el('nsDelAll').disabled, '목록이 비었는데 [모두 지우기]가 켜져 있다');
    assert.strictEqual(W.count('noticeGet'), 2, '지우는 동안 다른 줄을 골랐다');
  }
  test('(R) 지우기: ✕ 는 그 줄만(고르지 않음, Enter 도), 편집 잠금, 실패, 모두 지우기는 안 읽은 줄도 커서까지(수는 다시 셈), 고른 줄이면 자세히 비움, 수와 흐림', () => withBoot(deleting));

  //  지운 뒤 목록이 비었는데 더 있으면 첫 쪽을 다시 읽는다(지운 줄은 서버에도 없다)
  async function deleteRefill(W) {
    await startup(W, 0);
    await openScreen(W, [ROW(50, 'pe_added', { readAt: ago(1) })], true);
    await W.reply('noticeGet', getReply(ROW(50, 'pe_added', { readAt: ago(1) }), LIVE));
    await W.click('#nsDelAll');
    await W.reply('noticeDeleteAll', { ok: true, n: 1 });
    const q = W.pend('noticeList').pop();
    assert.ok(q && !q.beforeAt && !q.beforeId, '목록이 비었는데 더 있는 알림을 첫 쪽부터 다시 읽지 않았다');
    await W.reply('noticeList', { ok: true, rows: [ROW(40, 'pe_added')], more: false });
    assert.deepStrictEqual(W.rowIds(), [40]);
  }
  test('(R) 지운 뒤 목록이 비었는데 더 있으면 첫 쪽을 다시 읽는다', () => withBoot(deleteRefill));

  //  [모두 지우기]의 범위(2026-12-09 사용자): 목록을 읽을 때까지 온 내 알림 전부(안 읽은 것까지).
  //  커서는 목록 첫 쪽 회신의 newest(호스트가 고른 가장 최근)다. 목록에서는 호스트가 지웠다고 돌려준 번호(ids)만 뺀다:
  //  합치기로 받은 시각이 커서 뒤로 올라 서버에 남은 줄은 화면에도 남는다. ✕ 하나를 지운 뒤에도 다시 센다
  async function deleteCursor(W) {
    await startup(W, 0);
    await openScreen(W);
    while (W.pend('noticeGet').length) await W.reply('noticeGet', getReply(ROWS()[1], LIVE));
    //  ✕ 하나: 지운 뒤 다시 센다
    const c0 = W.count('noticeCount');
    await W.click('#nsList .nb-row[data-ntid="16"] .nb-del');
    await W.reply('noticeDelete', { ok: true, n: 1 });
    assert.strictEqual(W.count('noticeCount'), c0 + 1, '✕ 로 지운 뒤 수를 다시 세지 않았다');
    await W.reply('noticeCount', { ok: true, unread: 1 });
    //  첫 쪽을 다시 읽음: 목록은 18 하나. 호스트 newest 는 그 사이 온 알림 21(아직 목록에 없음)
    W.ev('ntLoadList(false)');
    const nw = { id: 21, at: ago(0.5) };
    const q = await W.reply('noticeList', { ok: true, rows: [ROW(18, 'pe_added')], more: false, newest: nw });
    assert.ok(!q.unreadOnly, '목록을 unreadOnly 로 읽는다(거르기는 없다)');
    assert.ok(!W.el('nsDelAll').disabled, '[모두 지우기]가 흐리다');
    await W.click('#nsDelAll');
    const p = W.pend('noticeDeleteAll')[0];
    assert.ok(p, '[모두 지우기]가 보내지 않았다');
    assert.deepStrictEqual([p.upToAt, p.upToId], [nw.at, nw.id], '[모두 지우기]의 커서가 목록에 없는 것까지 덮는 가장 최근 받음(newest)이 아니다');
    //  18 은 그 사이 합쳐져 받은 시각이 커서 뒤로 올라 서버에 남았다(ids 에 없다)
    W.ev('NT.rows.push(Object.assign({}, NT.rows[0], { id: 14, readAt: null })); ntRenderList()');
    await W.reply('noticeDeleteAll', { ok: true, n: 9, ids: [21, 14, 13] });
    assert.deepStrictEqual(W.rowIds(), [18], '지우지 않은 줄(서버에 남은 줄)을 목록에서 뺐거나 지운 줄이 남았다');
    assert.ok(W.pend('noticeCount').length >= 1, '모두 지운 뒤 다시 세지 않았다');
  }
  test('(R) 모두 지우기: 커서는 첫 쪽 회신의 newest, 목록은 호스트가 지운 번호만 뺀다, ✕ 뒤에도 다시 센다', () => withBoot(deleteCursor));

  // ── 다른 창 ──
  //  관리 창은 관리 창이 실제로 여는 문서(web/admin.html, 단계 B)로 띄운다. 그 문서에는 알림 코드(NT, ntCardOk, 메인 화면 몫)가 아예 없으므로
  //  "없거나 꺼져 있다"로 본다. 알림 코드를 바꾸는 변이는 나머지 창(열람, 근태, 브라우저)이 잡는다.
  async function otherWins(src = app, adminSrc = loadPageSource('admin')) {
    for (const u of ['?peer=1', '?peerwin=1', '?win=admin', '?win=attend']) {
      const admin = u === '?win=admin';
      const W = await boot({ url: admin ? PAGES.admin.url : 'https://tcapp.local/' + u, src: admin ? adminSrc : src, full: false });
      try {
        assert.ok(!W.el('btnBell') && !W.el('btnBellFold'), `${u}: 종이 있다(메인 창에만)`);
        assert.strictEqual(W.ev("typeof NT === 'undefined' ? false : NT.on"), false, `${u}: 알림 조회가 켜져 있다`);
        assert.ok(!W.el('ntDelivSec'), `${u}: 설정에 "알림 받는 방법" 칸이 있다(알림이 없는 창)`);
        assert.strictEqual(W.ev("typeof ntCardOk === 'undefined' ? false : ntCardOk()"), false, `${u}: 카드를 보낼 수 있다`);
        await W.tick(61000);
        assert.strictEqual(W.count('noticeCount'), 0, `${u}: 알림을 셌다`);
      } finally { W.close(); }
    }
    //  브라우저 단독(호스트 없음): 종과 칸이 없고 카드를 보내지 않는다
    const W = await boot({ src, full: false, host: false });
    try {
      assert.ok(!W.el('btnBell') && !W.el('ntDelivSec'), '브라우저 단독: 종이나 "알림 받는 방법" 칸이 있다');
      assert.strictEqual(W.ev('ntCardOk()'), false, '브라우저 단독: 카드를 보낼 수 있다');
    } finally { W.close(); }
  }
  test('(R) 열람 프레임, 열람 창, 관리 창, 근태 창, 브라우저 단독에는 종과 "알림 받는 방법" 칸이 없고 세지 않으며 카드를 보내지 않는다', () => otherWins());

  // ── 관리 창: 전체 메시지 ──
  const realSettle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  //  관리 창이 실제로 여는 문서(web/admin.html, 단계 B)로 띄운다
  async function broadcast(src = appAdmin) {
    const vc = new jsdomMod.VirtualConsole();
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: PAGES.admin.url, virtualConsole: vc,
      beforeParse(win) {
        win.chrome = { webview: { postMessage() {}, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {}; win.HTMLElement.prototype.scrollIntoView = function () {};
        win.close = function () {};
      },
    });
    const w = dom.window, doc = w.document, $ = (s) => doc.querySelector(s);
    const calls = () => JSON.parse(w.eval('JSON.stringify(__calls)'));
    try {
      w.eval(`window.__calls = []; window.__send = null;
        window.__rep = { userInfoGet: { ok: true, info: { name: '박관리', edit_role: 'admin', is_active: 1 } },
          broadcastList: { ok: true, rows: [{ id: 40, title: '11월 정기 점검 안내', createdAt: '2026-11-20T00:30:00.000Z', read: 5, total: 7 }] } };
        hostRequest = function(cmd, p){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {}))]);
          if(cmd === 'broadcastSend') return new Promise(function(res){ window.__send = res; });
          var r = __rep[cmd];
          return Promise.resolve(r === undefined ? { ok:false, error:{ kind:'db', message:'시험: 회신 없음' } } : JSON.parse(JSON.stringify(r))); };`);
      w.eval(`__adminWinOpen(${JSON.stringify({ item: 'broadcast', me: { loginId: 'adm1', name: '박관리' } })})`);
      await realSettle(120);
      const ov = doc.getElementById('bcModal');
      assert.ok(w.eval('isOverlayOpen(document.getElementById("bcModal"))'), '관리 › 알림 › 전체 메시지가 열리지 않았다');
      assert.ok(ov.classList.contains('docked') && ov.parentElement.id === 'ahSlot', '전체 메시지가 관리 화면 오른쪽 칸에 붙지 않았다');
      assert.strictEqual($('#ahGrpNotice').textContent, '알림');
      assert.ok(calls().some((c) => c[0] === 'broadcastList'), '보낸 목록을 읽지 않았다');
      assert.match($('#bcList').textContent, /11월 정기 점검 안내/);
      assert.match($('#bcList').textContent, /5\/7/, '읽음 n/m 이 없다');
      const to = $('#bcTo');
      assert.ok(to.readOnly && to.value === '활성 사용자 전체', '받는 사람이 "활성 사용자 전체" 읽기 전용이 아니다');
      const send = $('#bcSend');
      assert.ok(send.disabled, '제목이 비었는데 [보내기]가 켜져 있다');
      $('#bcBody').value = '12월 6일 저녁에 서버를 점검합니다.';
      $('#bcTitle').value = '   ';
      $('#bcTitle').dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.ok(send.disabled, '빈칸만 있는 제목으로 [보내기]가 켜졌다');
      $('#bcTitle').value = '12월 정기 점검 안내';
      $('#bcTitle').dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.ok(!send.disabled, '제목을 넣었는데 [보내기]가 꺼져 있다');
      w.eval(`__rep.broadcastList = { ok: true, rows: [{ id: 41, title: '12월 정기 점검 안내', createdAt: '${new Date().toISOString()}', read: 0, total: 7 },
        { id: 40, title: '11월 정기 점검 안내', createdAt: '2026-11-20T00:30:00.000Z', read: 5, total: 7 }] }`);
      send.click();
      await realSettle();
      const sc = calls().filter((c) => c[0] === 'broadcastSend');
      assert.deepStrictEqual(sc.map((c) => c[1]), [{ title: '12월 정기 점검 안내', body: '12월 6일 저녁에 서버를 점검합니다.' }], '보낸 내용이 다르다');
      assert.ok(send.disabled && ov.dataset.busy === '1', '보내는 동안 [보내기]가 흐리지 않다');
      assert.ok(!$('#bcTitle').disabled && !$('#bcBody').disabled, '보내는 동안 입력칸까지 잠갔다(단추만 흐린다)');
      assert.ok(!w.eval("isOverlayOpen(document.getElementById('confirmModal'))"), '확인 창이 떴다');
      send.click(); await realSettle();
      assert.strictEqual(calls().filter((c) => c[0] === 'broadcastSend').length, 1, '보내는 동안 다시 눌러 두 번 보냈다');
      w.eval('__send({ ok: true, id: 41, n: 7 })');
      await realSettle(80);
      assert.ok([...doc.querySelectorAll('#toastStack .toast .t-msg')].some((x) => x.textContent === '전체 메시지를 보냈습니다(7명)'), '보낸 뒤 토스트가 없다');
      assert.strictEqual($('#bcTitle').value, '', '보낸 뒤 제목이 남았다');
      assert.strictEqual($('#bcBody').value, '', '보낸 뒤 내용이 남았다');
      assert.ok(send.disabled && ov.dataset.busy === undefined);
      assert.strictEqual(calls().filter((c) => c[0] === 'broadcastList').length, 2, '보낸 뒤 목록을 다시 읽지 않았다');
      assert.strictEqual($('#bcList tr.new .t')?.textContent, '12월 정기 점검 안내', '방금 보낸 줄이 맨 위에 표시되지 않았다');
      assert.match($('#bcList tr.new').textContent, /0\/7/);
    } finally { try { w.close(); } catch (_) {} }
  }
  test('(R) 관리 창 전체 메시지: 받는 사람 읽기 전용, 제목 없으면 꺼짐, 보내는 동안 단추만 흐림(확인 창 없음, 두 번 안 감), 보내면 토스트와 비움과 목록 다시 읽기', () => broadcast());

  //  보내기가 시간 초과로 끝났다: 보낸 목록을 읽어 방금(2분 안) 내가 같은 제목으로 보낸 줄이 있으면 보낸 것으로 친다(다시 눌러 두 번 가지 않게)
  async function broadcastTimeout(src = appAdmin) {
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: PAGES.admin.url, virtualConsole: new jsdomMod.VirtualConsole(),
      beforeParse(win) {
        win.chrome = { webview: { postMessage() {}, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {}; win.HTMLElement.prototype.scrollIntoView = function () {};
        win.close = function () {};
      },
    });
    const w = dom.window, doc = w.document, $ = (s) => doc.querySelector(s);
    const calls = () => JSON.parse(w.eval('JSON.stringify(__calls)'));
    const msgs = () => [...doc.querySelectorAll('#toastStack .toast .t-msg')].map((x) => x.textContent);
    try {
      w.eval(`window.__calls = [];
        window.__rep = { userInfoGet: { ok: true, info: { name: '박관리', edit_role: 'admin', is_active: 1 } }, broadcastList: { ok: true, rows: [] },
          broadcastSend: { ok: false, error: '호스트 응답 시간 초과', timeout: true } };
        hostRequest = function(cmd, p, ms){ __calls.push([cmd, JSON.parse(JSON.stringify(p || {})), ms || 0]);
          var r = __rep[cmd];
          return Promise.resolve(r === undefined ? { ok:false, error:{ kind:'db', message:'시험: 회신 없음' } } : JSON.parse(JSON.stringify(r))); };`);
      w.eval(`__adminWinOpen(${JSON.stringify({ item: 'broadcast', me: { loginId: 'adm1', name: '박관리' } })})`);
      await realSettle(120);
      const type = (t) => { $('#bcTitle').value = t; $('#bcTitle').dispatchEvent(new w.Event('input', { bubbles: true })); };
      //  ① 목록에 방금 내가 같은 제목으로 보낸 줄이 있다: 보낸 것으로 친다
      type('12월 정기 점검 안내');
      w.eval(`__rep.broadcastList = { ok: true, rows: [{ id: 41, title: '12월 정기 점검 안내', createdAt: '${new Date().toISOString()}', read: 0, total: 7, mine: true }] }`);
      $('#bcSend').click(); await realSettle(80);
      const send = calls().find((c) => c[0] === 'broadcastSend');
      assert.ok(send && send[2] >= 60000, '전체 메시지 보내기를 더 긴 시간(60초)으로 기다리지 않는다');
      assert.ok(msgs().includes('전체 메시지를 보냈습니다(7명)'), '시간 초과였지만 이미 보내진 메시지를 보낸 것으로 치지 않았다');
      assert.strictEqual($('#bcTitle').value, '', '이미 보내진 메시지인데 제목이 남았다(다시 누르면 두 번 간다)');
      //  ② 목록의 맨 위 내 메시지가 다른 제목이거나 오래됐거나 남의 것이면 실패로 알린다
      for (const row of [{ title: '다른 제목', at: new Date().toISOString(), mine: true }, { title: '1월 안내', at: new Date(Date.now() - 10 * 60000).toISOString(), mine: true },
        { title: '1월 안내', at: new Date().toISOString(), mine: false }]) {
        type('1월 안내');
        w.eval(`__rep.broadcastList = { ok: true, rows: [{ id: 50, title: ${JSON.stringify(row.title)}, createdAt: '${row.at}', read: 0, total: 7, mine: ${row.mine} }] }`);
        doc.getElementById('toastStackErr').innerHTML = '';
        $('#bcSend').click(); await realSettle(80);
        assert.ok([...doc.querySelectorAll('#toastStackErr .t-msg')].some((x) => x.textContent === '보내지 못했습니다'), `보내졌는지 모르는데 실패로 알리지 않았다: ${JSON.stringify(row)}`);
        assert.strictEqual($('#bcTitle').value, '1월 안내', '실패인데 제목을 비웠다');
      }
    } finally { try { w.close(); } catch (_) {} }
  }
  test('(R) 전체 메시지 시간 초과: 방금 내가 같은 제목으로 보낸 줄이 있으면 보낸 것, 아니면 실패(두 번 보내지 않게), 60초 기다림', () => broadcastTimeout());

  // ── 알림 받는 방법과 카드뷰(docs/NOTICE-DELIVERY.md 1, 2, 3, 4절) ──
  const DELIV = (mode) => ({ tc_noticeDelivery: JSON.stringify({ mode, mail: false }) });
  const CARD = DELIV('card');
  const cards = (W) => W.posts.filter((p) => p.cmd === 'noticeCard');
  const cardCloses = (W) => W.posts.filter((p) => p.cmd === 'noticeCardClose').length;
  const hm = (iso) => { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const stored = (W) => JSON.parse(W.ev("localStorage.getItem('tc_noticeDelivery')"));
  //  새 알림이 온다: 다음 조회에 수를 답하고, 목록을 읽으면 rows 를 답한다. 목록을 읽었는지 돌려준다
  async function arrive(W, unread, rows, ms = 60000) {
    await W.tick(ms);
    await W.reply('noticeCount', { ok: true, unread, top: { id: rows[0].id, at: rows[0].createdAt } });
    if (!W.pend('noticeList').length) return false;
    await W.reply('noticeList', { ok: true, rows, more: false });
    return true;
  }

  //  설정 칸: 월 보기 밀도 다음, 라디오 둘(앱 알림, 카드뷰 중 하나)과 막힌 "메일로도 받기"(준비 중). 설명 줄 없음. 기본 앱 알림, 바꾸면 바로 저장과 반영
  async function settingsSec(W) {
    await startup(W, 3, [ROW(12, 'pe_added'), ROW(11, 'pe_added'), ROW(10, 'pe_changed')]);
    const sec = W.el('ntDelivSec');
    assert.ok(sec, '설정에 "알림 받는 방법" 칸이 없다');
    assert.ok(sec.previousElementSibling && sec.previousElementSibling.querySelector('input[name="calDensity"]'), '"알림 받는 방법" 이 월 보기 밀도 바로 다음이 아니다');
    assert.strictEqual(sec.querySelector('.set-lb').textContent.replace(/\s+/g, ' ').trim(), '알림 받는 방법 자동 저장');
    const opts = [...sec.querySelectorAll('.set-opt')];
    assert.deepStrictEqual(opts.map((o) => o.querySelector('b').textContent), ['앱 알림', '카드뷰', '메일로도 받기']);
    assert.deepStrictEqual([sec.querySelectorAll('.set-sub').length, opts.map((o) => o.textContent.replace(/\s+/g, ' ').trim())], [0, ['앱 알림', '카드뷰', '메일로도 받기 준비 중']], '항목 아래에 설명 줄이 있다');
    const ap = opts[0].querySelector('input'), cd = opts[1].querySelector('input'), mail = opts[2].querySelector('input');
    assert.ok(ap.type === 'radio' && cd.type === 'radio' && ap.name && ap.name === cd.name, '앱 알림과 카드뷰가 같은 이름의 라디오(둘 중 하나)가 아니다');
    assert.ok(mail.type === 'checkbox' && mail.disabled && !mail.checked && opts[2].querySelector('.set-badge')?.textContent === '준비 중', '메일로도 받기가 막힌 "준비 중" 체크 상자가 아니다');
    W.ev('openSettings()'); await settle();
    assert.ok(ap.checked && !cd.checked, '기본이 앱 알림이 아니다');
    assert.strictEqual(W.badge(), '3');
    //  카드뷰를 고르면 바로 저장하고 빨간 숫자만 없앤다(종, 화면의 수는 그대로)
    cd.click(); await settle();
    assert.deepStrictEqual(stored(W), { mode: 'card', mail: false }, '바꾼 값을 tc_noticeDelivery 에 저장하지 않았다');
    assert.ok(cd.checked && !ap.checked, '앱 알림과 카드뷰가 함께 골라졌다');
    assert.strictEqual(W.badge(), '', '카드뷰인데 빨간 숫자가 남았다');
    assert.ok(W.el('btnBell'), '카드뷰를 고르자 종이 없어졌다');
    assert.deepStrictEqual([W.el('btnBell').getAttribute('aria-label'), W.el('btnBellFold').textContent, W.el('nsCnt').textContent], ['알림', '알림', '안 읽음 3'], '카드뷰인데 숫자가 남았거나 화면의 수가 없어졌다');
    ap.click(); await settle();
    assert.deepStrictEqual(stored(W), { mode: 'app', mail: false }, '앱 알림으로 바꾼 값을 저장하지 않았다');
    assert.strictEqual(W.badge(), '3', '앱 알림으로 돌아왔는데 빨간 숫자가 돌아오지 않았다');
    W.ev("localStorage.setItem('tc_noticeDelivery', '{\"mode\":\"card\",\"mail\":false}')");
    W.ev('openSettings()'); await settle();
    assert.ok(!ap.checked && cd.checked, '설정을 열 때 저장값으로 칸을 맞추지 않는다');
  }
  test('(R) 설정 "알림 받는 방법": 월 보기 밀도 다음, 앱 알림과 카드뷰 라디오, 메일로도 받기는 준비 중, 설명 줄 없음, 기본 앱 알림, 바꾸면 바로 저장, 카드뷰면 빨간 숫자만 없다', () => withBoot(settingsSec));

  //  읽기: 잘못된 값은 기본(앱 알림). 옛 모양 { inapp, card } 는 앱 안 표시 끔과 카드뷰 켬일 때만 카드뷰. 메일은 늘 false
  async function delivBad(W) {
    await startup(W, 0);
    const read = (v) => { W.ev(`localStorage.setItem('tc_noticeDelivery', ${JSON.stringify(v)})`); return JSON.parse(W.ev('JSON.stringify(ntDelivery())')); };
    for (const v of ['garbage', '[1,2]', 'null', '7', '{"mode":"tray"}', '{"inapp":0,"card":"x"}', '{"inapp":true,"card":true}', '{"inapp":true,"card":false}', '{"inapp":false,"card":false}', '{"card":true}']) {
      assert.deepStrictEqual(read(v), { mode: 'app', mail: false }, `${v} 가 기본(앱 알림)이 아니다`);
    }
    assert.deepStrictEqual(read('{"inapp":false,"card":true}'), { mode: 'card', mail: false }, '옛 카드뷰만 값이 카드뷰가 아니다');
    assert.deepStrictEqual(read('{"mode":"card","mail":true}'), { mode: 'card', mail: false }, '준비 중인 메일이 켜졌다');
  }
  test('(R) 알림 받는 방법 읽기: 잘못된 값은 앱 알림, 옛 값은 카드뷰만 켠 것만 카드뷰, 메일은 늘 꺼짐', () => withBoot(delivBad));

  //  상황표 앱 알림: 맨 앞이어도, 뒤에 있어도(보이면) 토스트. 카드 없음, 빨간 숫자 있음. 숨으면 다시 보일 때(트레이 시험)
  async function rowApp(W) {
    await startup(W, 0);
    assert.ok(await arrive(W, 1, [ROW(31, 'pe_added', { title: '가상 착수 회의' })]), '앱 알림, 맨 앞: 알리려고 목록을 읽지 않았다');
    W.w.__focus = false;   // 다른 창에서 일한다(앱 창은 보이지만 포커스 없음)
    assert.ok(await arrive(W, 2, [ROW(32, 'pe_changed', { title: '가상 점검 회의' }), ROW(31, 'pe_added')]), '앱 알림: 보이는 창에는 토스트여야 한다(알리려고 목록을 읽지 않았다)');
    assert.deepStrictEqual([W.toasts(), cards(W).length], [['김하늘 님이 나를 일정에 넣음: 가상 착수 회의', '김하늘 님이 일정을 바꿈: 가상 점검 회의'], 0], '앱 알림: 보이는 창에는 토스트, 카드는 없어야 한다');
    assert.strictEqual(W.badge(), '2', '앱 알림이면 빨간 숫자가 있다');
  }
  test('(R) 상황표 앱 알림: 맨 앞이든 뒤든 보이면 토스트, 카드 없음, 빨간 숫자 있음', () => withBoot(rowApp));

  //  상황표 카드뷰(맨 앞): 맨 앞이어도 카드. 카드는 한 장, 확인 전에 또 오면 같은 카드의 건수가 는다. 빨간 숫자 없음. 화면을 열면 닫는다
  async function rowCard(W) {
    await startup(W, 0);
    assert.ok(await arrive(W, 1, [ROW(31, 'pe_added', { title: '가상 착수 회의' })]), '카드뷰: 맨 앞이어도 카드여야 한다(알리려고 목록을 읽지 않았다)');
    assert.deepStrictEqual([W.toasts().length, cards(W).length, W.badge()], [0, 1, ''], '카드뷰: 맨 앞이어도 카드여야 하고 토스트와 빨간 숫자는 없다');
    assert.deepStrictEqual([cards(W)[0].card.key, cards(W)[0].card.multi], ['31', false]);
    const r32 = ROW(32, 'pe_changed', { title: '가상 점검 회의', createdAt: new Date().toISOString() });
    assert.ok(await arrive(W, 2, [r32, ROW(31, 'pe_added', { title: '가상 착수 회의' })]));
    const c2 = cards(W)[1];
    assert.ok(c2, '확인 전에 또 온 알림이 카드를 고치지 않았다');
    assert.deepStrictEqual(c2.card, { key: 'multi:32', tag: '', tagBg: '', tagFg: '', title: '새 알림 2건', line2: '일정을 바꿈 1, 나를 일정에 넣음 1', line3: '가장 최근 ' + hm(r32.createdAt), at: hm(r32.createdAt), multi: true },
      '카드 한 장의 건수 갱신(여러 건 모양, key multi:가장 최근 번호)이 문서와 다르다');
    assert.strictEqual(c2.theme, W.ev('reminderTheme()'), '카드 테마가 미리알림과 같은 이름이 아니다');
    assert.strictEqual(cardCloses(W), 0);
    //  알림 화면을 열면 카드는 닫는다(이미 보고 있다)
    await openScreen(W);
    assert.strictEqual(cardCloses(W), 1, '알림 화면을 열었는데 카드를 닫지 않았다');
    W.key('Escape'); await W.tick(500);
    //  닫힌 뒤 오는 알림은 새 카드 한 장(한 건 모양)
    assert.ok(await arrive(W, 3, [ROW(33, 'pe_deleted', { title: '가상 운영 점검' })]));
    assert.deepStrictEqual([cards(W)[2].card.key, cards(W)[2].card.multi], ['33', false], '닫힌 뒤 온 알림이 옛 카드의 건수에 더해졌다');
  }
  test('(R) 상황표 카드뷰, 맨 앞: 카드, 한 장에 건수 갱신(key multi:), 빨간 숫자 없음, 화면을 열면 카드를 닫는다', () => withBoot(rowCard, { seed: CARD }));

  //  상황표 카드뷰(뒤, 트레이): 뒤에 있어도 숨어 있어도 카드. 토스트도 나중 토스트도 없다
  async function rowCardBehind(W) {
    await startup(W, 0);
    W.w.__focus = false;
    assert.ok(await arrive(W, 1, [ROW(31, 'pe_added', { title: '가상 착수 회의' })]), '카드뷰, 뒤: 카드여야 한다(알리려고 목록을 읽지 않았다)');
    W.ev("ntCardAction('ack', '31')"); await settle();
    await W.vis('hidden');
    assert.ok(await arrive(W, 2, [ROW(32, 'pe_changed', { title: '가상 점검 회의' }), ROW(31, 'pe_added')], 300000), '카드뷰: 숨어 있어도 카드여야 한다(알리려고 목록을 읽지 않았다)');
    assert.deepStrictEqual([W.toasts().length, cards(W).map((c) => c.card.key), W.badge()], [0, ['31', '32'], ''], '카드뷰: 뒤와 트레이에서 카드 한 장씩, 토스트와 빨간 숫자는 없다');
    assert.strictEqual(W.ev('NT.toastPend'), false, '카드뷰인데 다시 보일 때의 토스트를 남겼다');
  }
  test('(R) 상황표 카드뷰, 뒤와 트레이: 늘 카드, 토스트와 나중 토스트 없음', () => withBoot(rowCardBehind, { seed: CARD }));

  //  카드뷰에서 앱 알림으로 바꾸면 떠 있는 카드를 닫고, 카드로 알린 것은 토스트로 다시 뜨지 않는다
  async function delivSwitch(W) {
    await startup(W, 0);
    assert.ok(await arrive(W, 1, [ROW(31, 'pe_added', { title: '가상 착수 회의' })]));
    assert.strictEqual(cards(W).length, 1);
    assert.ok(JSON.parse(W.ev("localStorage.getItem('tc_noticeToasted:k1')") || '[]').includes(31), '카드로 알린 알림을 알렸음(tc_noticeToasted)에 적지 않았다');
    W.ev("ntSetDelivery('app')"); await settle();
    assert.deepStrictEqual([cardCloses(W), W.ev('NT.card'), W.badge()], [1, null, '1'], '앱 알림으로 바꿨는데 카드를 닫지 않았다(또는 빨간 숫자가 없다)');
    W.ev('NT.toastPend = true');
    assert.ok(await arrive(W, 2, [ROW(32, 'pe_changed', { title: '가상 점검 회의' }), ROW(31, 'pe_added', { title: '가상 착수 회의' })]));
    assert.deepStrictEqual([W.toasts(), cards(W).length], [['김하늘 님이 일정을 바꿈: 가상 점검 회의'], 1], '카드로 알린 알림이 앱 알림에서 토스트로 다시 떴다');
  }
  test('(R) 카드뷰에서 앱 알림으로 바꾸면 카드를 닫고, 카드로 알린 것은 토스트로 다시 알리지 않는다', () => withBoot(delivSwitch, { seed: CARD }));

  //  카드 내용(카드뷰 세 줄, 2026-12-09): 제목 / 누가 무엇을(자세히와 같은 글) / 과제와 일시. 종류 꼬리표 없음. 관리자 메시지만 [관리자](고정 hex 색)
  async function cardContent(W) {
    await startup(W, 0);
    const of = (rows, n) => JSON.parse(W.ev(`JSON.stringify(ntCardOf(${JSON.stringify(rows)}.map(ntNorm), ${n}))`));
    const r18 = ROW(18, 'pe_added');
    assert.deepStrictEqual(of([r18], 1), { key: '18', tag: '', tagBg: '', tagFg: '', title: '가상 검토 회의', line2: '김하늘 님이 나를 일정에 넣음', line3: '가상 과제 알파, 12/8(화) 10:00', at: hm(r18.createdAt), multi: false }, '한 건 카드가 문서와 다르다');
    assert.strictEqual(of([ROW(19, 'pe_changed', { actorExtra: 1, detail: { snap: SNAP, changes: CHG } })], 1).line2, '김하늘 님 외 1명이 시각을 바꿈', '합친 알림 카드의 한 줄이 "외 n명" 과 바뀐 칸이 아니다');
    const b = of([ROW(20, 'broadcast', { actor: '박관리', title: '12월 정기 점검 안내', detail: { body: 'x' } })], 1);
    assert.deepStrictEqual([b.tag, b.tagBg, b.tagFg, b.title, b.line2, b.line3], ['관리자', '#262c3b', '#ffffff', '12월 정기 점검 안내', '박관리 님이 모두에게 보냄', ''], '관리자 메시지 카드가 문서와 다르다');
    const u = of([ROW(15, 'zz_future', { actor: '', title: '새 판의 알림' })], 1);
    assert.deepStrictEqual([u.tag, u.line2, u.line3], ['', '', ''], '모르는 종류 카드');
    const t0 = Date.now(), rs = [ROW(7, 'pe_changed', { createdAt: new Date(t0 - 60000).toISOString() }), ROW(5, 'pe_added', { createdAt: new Date(t0).toISOString() }), ROW(6, 'pe_changed', { createdAt: new Date(t0 - 120000).toISOString() })];
    const m = of(rs, 3);
    assert.deepStrictEqual([m.key, m.title, m.line2, m.line3, m.multi], ['multi:5', '새 알림 3건', '일정을 바꿈 2, 나를 일정에 넣음 1', '가장 최근 ' + hm(rs[1].createdAt), true], '여러 건 카드(가장 최근 번호, 종류별 수)가 문서와 다르다');
  }
  test('(R) 카드 내용: 한 건은 제목, 누가 무엇을, 과제와 일시(key 알림 번호), 관리자 메시지만 [관리자], 여러 건은 새 알림 N건과 한 일별 수(key multi:가장 최근)', () => withBoot(cardContent));

  //  카드 단추(4절): 'open' 은 알림 화면을 열고 한 건이면 그 알림을 고른다(좁은 창이어도), 'ack' 은 카드 상태만 지운다
  async function cardAction(W) {
    await startup(W, 0);
    W.w.__focus = false;
    assert.ok(await arrive(W, 1, [ROW(18, 'pe_added')]));
    assert.strictEqual(cards(W).length, 1);
    W.ev("ntCardAction('ack', '18')"); await settle();
    assert.ok(!W.open() && W.ev('NT.card') === null, '확인이 화면을 열었거나 카드 상태를 지우지 않았다');
    assert.strictEqual(W.ev('NT.unread'), 1, '확인이 안 읽음을 지웠다');
    assert.ok(await arrive(W, 2, [ROW(21, 'pe_added'), ROW(18, 'pe_added')]));
    assert.deepStrictEqual([cards(W).length, cards(W)[1].card.key], [2, '21'], '확인한 뒤 온 알림이 새 카드(한 건)가 아니다');
    W.w.__focus = true;
    //  가장 최근의 안 읽은 알림(22)이 아니라 카드의 그 알림(21)을 고른다
    W.ev("ntCardAction('open', '21')"); await settle();
    assert.ok(W.open(), "'open' 이 알림 화면을 열지 않았다");
    await W.reply('noticeList', { ok: true, rows: [ROW(22, 'pe_added'), ROW(21, 'pe_added'), ROW(18, 'pe_added')], more: false });
    assert.strictEqual(W.pend('noticeGet').pop()?.id, 21, "'open' 이 카드의 그 알림을 고르지 않았다");
    assert.strictEqual(cardCloses(W), 0, '단추로 닫힌 카드에 닫기를 또 보냈다');
    //  열려 있으면 그 줄을 고른다
    W.ev("ntCardAction('open', '18')"); await settle();
    assert.strictEqual(W.pend('noticeGet').pop()?.id, 18, '열린 화면에서 카드의 그 알림을 고르지 않았다');
    W.key('Escape'); await W.tick(500);
    //  좁은 창이어도 한 건이면 그 알림, 여러 건(multi:)이면 목록부터
    W.w.__narrow = true;
    W.ev("ntCardAction('open', '21')"); await settle();
    await W.reply('noticeList', { ok: true, rows: [ROW(22, 'pe_added'), ROW(21, 'pe_added')], more: false });
    assert.strictEqual(W.pend('noticeGet').pop()?.id, 21, '좁은 창에서 카드의 한 건을 고르지 않았다');
    W.key('Escape'); await W.tick(500);
    const g0 = W.pend('noticeGet').length;
    W.ev("ntCardAction('open', 'multi:22')"); await settle();
    await W.reply('noticeList', { ok: true, rows: [ROW(22, 'pe_added'), ROW(21, 'pe_added')], more: false });
    assert.strictEqual(W.pend('noticeGet').length, g0, '좁은 창에서 여러 건 카드가 목록이 아니라 한 줄을 골랐다');
  }
  test("(R) 카드 단추: 'ack' 은 카드 상태만 지운다, 'open' 은 화면을 열고 한 건이면 그 알림(좁은 창도), 열려 있으면 그 줄", () => withBoot(cardAction, { seed: CARD }));

  //  계정이 바뀌거나 로그아웃하면 카드를 닫는다
  async function cardAccount(W) {
    await startup(W, 0);
    W.w.__focus = false;
    assert.ok(await arrive(W, 1, [ROW(18, 'pe_added')]));
    W.ev("applyUser({ loginId: 'k2', name: '이연구' })"); await settle();
    assert.deepStrictEqual([cardCloses(W), W.ev('NT.card')], [1, null], '계정이 바뀌었는데 카드를 닫지 않았다');
    await W.reply('noticeCount', { ok: true, unread: 1, top: { id: 40, at: ago(0) } });
    await W.reply('noticeList', { ok: true, rows: [ROW(40, 'pe_added')], more: false });
    assert.strictEqual(cards(W).length, 2);
    W.ev('applyUser(null)'); await settle();
    assert.strictEqual(cardCloses(W), 2, '로그아웃했는데 카드를 닫지 않았다');
  }
  test('(R) 계정 전환과 로그아웃은 카드를 닫는다', () => withBoot(cardAccount, { seed: CARD }));

  // ── (M) 변이 ────────────────────────────────────────────────────────
  const bad = (a, b) => mutate(app, a, b);
  const badAdmin = (a, b) => mutate(appAdmin, a, b);   // 관리 창 문서에 거는 변이(전체 메시지)
  test('(M) 토스트 중복 막기를 빼면(알린 번호를 적지 않음) 한 건 문장 단언이 잡는다', async () => {
    const src = bad("  ntNoteSeen(fresh);\n  const cnt", "  const cnt");
    await assert.rejects(() => withBoot(startToast, { src }), /새 알림 한 건이|알린 번호들/);
  });
  test('(M) 옛 번호 바닥이나 번호 집합 거르기를 빼면 미리 적힌 번호 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(seeded, { seed: { 'tc_noticeToast:k1': '12' }, src: bad('!x.readAt && x.id > floor && !s.has(x.id)', '!x.readAt && !s.has(x.id)') }), /다시 알렸다/);
    await assert.rejects(() => withBoot(seeded, { seed: { 'tc_noticeToasted:k1': '[10,11,12]' }, src: bad('!x.readAt && x.id > floor && !s.has(x.id)', '!x.readAt && x.id > floor') }), /다시 알렸다/);
  });
  test('(M) [보기]가 quiet 가 아니면 "되돌렸습니다" 단언이 잡는다', async () => {
    await assert.rejects(() => withBoot(startToast, { src: bad("fn: ntOpenScreen, quiet: true,", 'fn: ntOpenScreen,') }), /되돌렸습니다/);
  });
  test('(M) 관문 조건을 빼면 관문 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(gates, { src: bad('const ntGated = () => !currentUser || __gateOn || vgBlocked() || !bootOk;', 'const ntGated = () => !currentUser || !bootOk;') }), /떠 있는데 셌다/);
  });
  test('(M) 첫 줄을 고르면(가장 최근의 안 읽음이 아니라) 고르기 단언이 잡는다', async () => {
    await assert.rejects(() => withBoot(screen, { src: bad('const f = rows.find(x => !x.readAt) || rows[0];', 'const f = rows[0];') }), /가장 최근의 안 읽은 알림/);
  });
  test('(M) 숨어 있어도 60초로 세면 트레이 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(tray, { seed: APP_MODE, src: bad('ntSchedule(ntVisible() ? NT_POLL_VIS : NT_POLL_HID)', 'ntSchedule(NT_POLL_VIS)') }), /5분이 아니다/);
  });
  test('(M) 열린 화면에 새 알림을 붙이지 않으면 열린 화면 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(openNoToast, { src: bad('if(ntOpen()){ if(fresh) ntRefreshOpen(); return; }', 'if(ntOpen()) return;') }), /목록 위에 붙지 않았다/);
  });
  test('(M) 켤 때 첫 조회를 계정 확정에만 맡기면(부팅 주입에서 세지 않음) 켤 때 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(startToast, { src: bad('if(me && (NT.off || !NT.known) && !NT.busy && !ntGated()) ntCheckNow();', 'if(me && NT.off && !NT.busy) ntCheckNow();') }), /켤 때 바로 세지 않는다/);
  });
  test('(M) 바꾼 기록을 한 번에도 보이거나 [이 일정 달력에서 찾기]를 일정 없이도 보이면 화면 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(screen, { src: bad('h.length >= 2)', 'h.length >= 1)') }), /바꾼 기록이 나왔다/);
    await assert.rejects(() => withBoot(screen, { src: bad('const can = K.go && ntCanGo(ev);', 'const can = K.go;') }), /일정이 없는데 \[이 일정 달력에서 찾기\]가 눌린다/);
  });
  test('(M) 칩 강조를 그리지 않거나 걷지 않으면 이동 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(jump, { src: bad("(pcHlIs(e) ? ' pc-hl' : '')", "''") }), /강조되지 않았다/);
    await assert.rejects(() => withBoot(jump, { src: bad('if(ok) pcHlSet(ev.eventUid, occ, 6000); else pcHlSet(null);', 'if(!ok) pcHlSet(null);') }), /6초가 지나도/);
  });
  test('(M) 다른 창에서도 종을 켜면 다른 창 시험이 잡는다', async () => {
    await assert.rejects(() => otherWins(bad('NT.on = !!(HOST && !PEER && !SUBWIN);', 'NT.on = !!HOST;')), /종이 있다|켜져 있다/);
  });
  test('(M) 수 비교만 하면(top 무시) 대신하기 시험이, top 이 달라지기만 하면 알리면 읽어서 내려간 top 단언이 잡는다', async () => {
    await assert.rejects(() => withBoot(replaced, { src: bad('const fresh = n > prev || (NT.known && ntNewer(top, NT.top));', 'const fresh = n > prev;') }), /삭제가 변경을 대신함/);
    await assert.rejects(() => withBoot(replaced, { src: bad('const fresh = n > prev || (NT.known && ntNewer(top, NT.top));',
      'const fresh = n > prev || (NT.known && (top && top.id) !== (NT.top && NT.top.id));') }), /읽어서 top 이 내려갔는데/);
  });
  test('(M) 가장 큰 번호 하나로 거르면 늦게 커밋된 알림 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(outOfOrder, { src: bad('return rows.filter(x => !x.readAt && x.id > floor && !s.has(x.id)); }',
      'const m = Math.max(floor, ...s); return rows.filter(x => !x.readAt && x.id > m); }') }), /건너뛰었다/);
    await assert.rejects(() => withBoot(outOfOrder, { src: bad('JSON.stringify(ids.slice(-NT_SEEN_MAX))', 'JSON.stringify(ids)') }), /200/);
  });
  test('(M) 열린 화면에서 없어진 줄을 빼지 않거나 gone 을 그냥 그리면 열린 화면 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(vanish, { src: bad("    ntDropRows(NT.rows.filter(x => !got.has(x.id) && (!edge || !ntNewer(edge, ntKey(x)))).map(x => x.id));\n", '') }), /없어진 줄\(19\)/);
    await assert.rejects(() => withBoot(vanish, { src: bad("  if(r && !r.ok && r.error && r.error.kind === 'gone'){ ntDropRows([id]); ntRefreshOpen(); return; }\n", '') }), /없는 알림 줄을 빼지 않았다/);
  });
  test('(M) 커서를 목록 마지막 줄 id 로 보내거나, 겹친 줄을 또 붙이거나, 이미 있는 쪽 뒤에 멈추면 쪽 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(readAllPage, { src: bad('if(more){ q.beforeAt = NT.cursor.at; q.beforeId = NT.cursor.id; }', 'if(more) q.before = NT.rows[NT.rows.length - 1].id;') }), /커서가 마지막 줄의/);
    await assert.rejects(() => withBoot(readAllPage, { src: bad('for(const x of rows) if(!have.has(x.id)){ have.add(x.id); add.push(x); }', 'for(const x of rows) add.push(x);') }), /이미 있는 줄을 또|두 줄이다/);
    await assert.rejects(() => withBoot(pageStall, { src: bad('    if(!add.length && NT.more){ ntLoadList(true); return; }   // 다 이미 있는 줄이었다. 커서는 옮겼으니 다음 쪽을 바로 읽는다\n', '') }), /멈췄다/);
    await assert.rejects(() => withBoot(pageStall, { src: bad('if(more){ q.beforeAt = NT.cursor.at; q.beforeId = NT.cursor.id; }',
      'if(more){ const l = NT.rows[NT.rows.length - 1]; q.beforeAt = l.createdAt; q.beforeId = l.id; }') }), /받은 쪽 마지막 줄로/);
  });
  test('(M) 모두 읽음이 upTo 를 보내지 않으면 쪽 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(readAllPage, { src: bad("up ? { upToAt: String(up.createdAt), upToId: up.id } : {}", '{}') }), /upToAt, upToId/);
  });
  test('(M) 반복 일정을 시작일로 옮기거나 지난 회차로 물러서지 않거나 [이 일정 달력에서 찾기]를 늘 두면 이동 시험이 잡는다', async () => {
    await assert.rejects(() => withBoot(jumpRecur, { src: bad('  if(!ev.recurFreq || !ev.seriesStart) return String(ev.startDate || \'\');', '  return String(ev.startDate || \'\');') }), /첫 회차/);
    await assert.rejects(() => withBoot(jumpRecur, { src: bad('return past.length ? past[past.length - 1].occDate : d;', 'return d;') }), /지난 마지막 회차/);
    await assert.rejects(() => withBoot(goShown, { src: bad("  if(!ev || !ev.eventUid || ev.inCalendar !== true) return false;", "  if(!ev || !ev.eventUid) return false;") }), /달력 목록에 없는 과제/);
    await assert.rejects(() => withBoot(goShown, { src: bad('  return !!p && !p.hidden;\n}', '  return true;\n}') }), /읽은 과제 목록에 없는 과제/);
  });
  test('(M) 시간 초과 뒤 보낸 목록을 보지 않거나 아무 줄이나 믿으면 시간 초과 시험이 잡는다', async () => {
    await assert.rejects(() => broadcastTimeout(badAdmin('    const s = await bcSentJustNow(title);\n    if(s) r = { ok: true, id: s.id, n: Number(s.total) || 0 };\n', '')), /보낸 것으로 치지 않았다/);
    await assert.rejects(() => broadcastTimeout(badAdmin("String(x.title || '') === title && Math.abs(Date.now() - d.getTime()) <= BC_RECENT_MS", 'true')), /실패로 알리지 않았다/);
    await assert.rejects(() => broadcastTimeout(badAdmin('const x = r.rows.find(y => y && y.mine === true);', 'const x = r.rows[0];')), /실패로 알리지 않았다/);
    await assert.rejects(() => broadcastTimeout(badAdmin("hostRequest('broadcastSend', { title, body }, 60000)", "hostRequest('broadcastSend', { title, body }, 30000)")), /60초/);
  });
  test('(M) 보낸 뒤 입력을 비우지 않으면 전체 메시지 시험이 잡는다', async () => {
    await assert.rejects(() => broadcast(badAdmin("if(t) t.value = ''; if(b) b.value = '';", '')), /제목이 남았다/);
  });
  // ── (M) 알림 받는 방법과 공통 틀 변이(mutate 와 throwsBy 짝) ──
  const throwsBy = async (fn, re) => {
    let err = null;
    try { await fn(); } catch (e) { err = e; }
    assert.ok(err, '변이를 잡지 못했다(검사가 통과했다)');
    assert.ok(re.test(String(err && err.message)), '다른 까닭으로 실패했다: ' + String(err && err.message).slice(0, 300));
  };
  test('(M) 관리자 표시와 한 일을 깨거나 종류 꼬리표를 되살리거나 목록 줄 높이 고정, ✕ 자리를 풀면 정적 검사가 잡는다', async () => {
    await throwsBy(() => kindMarks(bad("mark: '관리자', cls: 'k-notice', bg: '#262c3b', fg: '#ffffff' }", "mark: '관리자', cls: 'k-notice' }")), /관리자/);
    await throwsBy(() => kindMarks(bad("  pe_changed: { act: '일정을 바꿈',", "  pe_changed: { tag: '일정 변경', act: '일정을 바꿈',")), /종류 표시가 남았다/);
    await throwsBy(() => kindMarks(bad("  pe_added:   { act: '나를 일정에 넣음',", "  pe_added:   { act: '나를 참여자로 넣음',")), /한 일\(act\) 글/);
    await throwsBy(() => kindMarks(bad("const NOTICE_UNKNOWN = { act: '', frame: 'message', go: false };", "const NOTICE_UNKNOWN = { act: '', tag: '알림', frame: 'message', go: false };")), /모르는 종류에 표시/);
    await throwsBy(() => rowFrameCss(styleOf(bad('.nb-l1{display:flex;align-items:center;gap:8px;min-width:0;height:22px}', '.nb-l1{display:flex;align-items:center;gap:8px;min-width:0}'))), /줄 높이가 고정/);
    await throwsBy(() => rowFrameCss(styleOf(bad('.nb-row:hover .nb-del,.nb-row:focus-within .nb-del{visibility:visible}', '.nb-row:hover .nb-del{visibility:visible}'))), /초점/);
    await throwsBy(() => rowFrameCss(styleOf(bad('line-height:22px;cursor:pointer;visibility:hidden}', 'line-height:22px;cursor:pointer;display:none}'))), /출렁인다/);
    await throwsBy(() => rowFrameCss(styleOf(bad('.nb-title{flex:1;min-width:0;font-size:var(--fs-emph);font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nb-title{flex:1;min-width:0;font-size:var(--fs-emph);font-weight:700;color:var(--text)}'))), /말줄임/);
  });
  test('(M) 기본값을 바꾸거나 빨간 숫자를 늘 그리거나 저장하지 않으면 설정 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(settingsSec, { src: bad(": (o.inapp === false && o.card === true) ? 'card' : 'app';", ": (o.inapp === false && o.card === true) ? 'card' : 'card';") }), /기본이 앱 알림이 아니다/);
    await throwsBy(() => withBoot(settingsSec, { src: bad("const m = ntDelivery().mode === 'app' ? n : 0;", 'const m = n;') }), /빨간 숫자가 남았다/);
    await throwsBy(() => withBoot(settingsSec, { src: bad("  try{ localStorage.setItem(NT_DELIV_KEY, JSON.stringify(d)); }catch(_){}\n", '') }), /저장하지 않았다/);
    await throwsBy(() => withBoot(settingsSec, { src: bad('  ntPaintBell();                       // 빨간 숫자는', '  // 빨간 숫자는') }), /빨간 숫자가 남았다/);
    await throwsBy(() => withBoot(settingsSec, { src: bad('  try{ ntSyncDeliveryUi(); }catch(_){}   // 알림 받는 방법', '  // 알림 받는 방법') }), /저장값으로 칸을 맞추지 않는다/);
    await throwsBy(() => withBoot(settingsSec, { src: bad("if(i && i.checked) ntSetDelivery(i.value);", "if(i && i.checked) ntSetDelivery('app');") }), /저장하지 않았다/);
  });
  test('(M) 라디오를 체크 상자로 바꾸거나 설명 줄을 넣거나 메일을 열면 설정 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(settingsSec, { src: bad('<input type="radio" name="ntDelivMode" value="card">', '<input type="checkbox" name="ntDelivMode" value="card">') }), /둘 중 하나/);
    await throwsBy(() => withBoot(settingsSec, { src: bad('<span><b>앱 알림</b></span>', '<span><b>앱 알림</b><span class="set-sub">종의 빨간 숫자와 앱 아래쪽 알림</span></span>') }), /설명 줄/);
    await throwsBy(() => withBoot(settingsSec, { src: bad('data-nd="mail" disabled', 'data-nd="mail"') }), /메일로도 받기가 막힌/);
  });
  test('(M) 잘못된 값이나 옛 값을 다르게 읽으면 읽기 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(delivBad, { src: bad("(o.inapp === false && o.card === true) ? 'card'", "(o.card === true) ? 'card'") }), /기본\(앱 알림\)/);
    await throwsBy(() => withBoot(delivBad, { src: bad("(o.mode === 'app' || o.mode === 'card') ? o.mode", "o.mode ? o.mode") }), /기본\(앱 알림\)/);
    await throwsBy(() => withBoot(delivBad, { src: bad("(o.inapp === false && o.card === true) ? 'card' : 'app'", "'app'") }), /옛 카드뷰만/);
    await throwsBy(() => withBoot(delivBad, { src: bad('return { mode, mail: false };', 'return { mode, mail: o.mail === true };') }), /메일이 켜졌다/);
  });
  test('(M) 상황표를 깨면(앱 알림에서 포커스를 보거나 카드, 숨을 때 토스트, 카드뷰 무시, 카드뷰에서 숨을 때 미룸) 상황표 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(rowApp, { src: bad("  return ntVisible() ? 'toast' : 'pend';", "  return document.hasFocus() ? 'toast' : 'pend';") }), /보이는 창에는 토스트/);
    await throwsBy(() => withBoot(rowApp, { src: bad("  if(ntDelivery().mode === 'card') return 'card';\n", "  if(!document.hasFocus()) return 'card';\n") }), /카드는 없어야/);
    await throwsBy(() => withBoot(tray, { seed: APP_MODE, src: bad("  return ntVisible() ? 'toast' : 'pend';", "  return 'toast';") }), /숨은 동안 토스트용 목록을 읽었다/);
    await throwsBy(() => withBoot(rowCard, { seed: CARD, src: bad("  if(ntDelivery().mode === 'card') return 'card';\n", '') }), /맨 앞이어도 카드/);
    await throwsBy(() => withBoot(rowCardBehind, { seed: CARD, src: bad("  if(ntDelivery().mode === 'card') return 'card';", "  if(ntDelivery().mode === 'card' && ntVisible()) return 'card';") }), /숨어 있어도 카드/);
  });
  test('(M) 카드로 알린 알림을 적지 않거나 앱 알림으로 바꿀 때 카드를 닫지 않으면 바꾸기 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(delivSwitch, { seed: CARD, src: bad("  ntNoteSeen(fresh);\n  const cnt", "  const cnt") }), /알렸음|토스트로 다시/);
    await throwsBy(() => withBoot(delivSwitch, { seed: CARD, src: bad("  if(mode !== 'card') ntCardClose();", '') }), /카드를 닫지 않았다/);
  });
  test('(M) 카드를 한 장으로 묶지 않거나 key 를 바꾸거나 화면을 열 때 닫지 않으면 카드 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(rowCard, { seed: CARD, src: bad('  if(NT.card){ const have = new Set(rows.map(x => x.id)), old = NT.card.rows.filter(x => !have.has(x.id)); all = rows.concat(old); n = capped ? Math.max(cnt, all.length) : cnt + old.length; }\n', '') }), /건수 갱신/);
    await throwsBy(() => withBoot(cardContent, { src: bad("key: 'multi:' + (top ? top.id : 0)", "key: 'multi:' + rows[0].id") }), /가장 최근 번호/);
    await throwsBy(() => withBoot(rowCard, { seed: CARD, src: bad('  ntCardClose();   // 화면을 열면 카드는 닫는다(이미 보고 있다)\n', '') }), /카드를 닫지 않았다/);
    await throwsBy(() => withBoot(cardContent, { src: bad("line2: ntDid(n) || String(n.actor || '').trim(), line3: l3", "line2: ntProjName(n), line3: l3") }), /한 건 카드/);
    await throwsBy(() => withBoot(cardContent, { src: bad("tag: K.mark || '', tagBg", "tag: '', tagBg") }), /관리자 메시지 카드/);
    await throwsBy(() => withBoot(cardContent, { src: bad("const t = ntKind(x).act || '알림'", "const t = ntKind(x).frame") }), /한 일별 수|종류별 수/);
  });
  test("(M) 'open' 이 그 알림을 고르지 않거나 'ack' 이 화면을 열면 카드 단추 시험이 잡는다", async () => {
    await throwsBy(() => withBoot(cardAction, { seed: CARD, src: bad('const want = NT.pickId ? rows.find(x => x.id === NT.pickId) : null;', 'const want = null;') }), /카드의 그 알림을 고르지 않았다|카드의 한 건/);
    await throwsBy(() => withBoot(cardAction, { seed: CARD, src: bad("  if(act !== 'open') return;\n", '') }), /확인이 화면을 열었/);
  });
  test('(M) 계정이 바뀔 때 카드를 닫지 않으면 계정 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(cardAccount, { seed: CARD, src: bad('  ntCardClose();   // 계정이 바뀌거나 로그아웃하면 카드를 닫는다\n', '') }), /카드를 닫지 않았다/);
  });
  test('(M) 다른 창에서 칸을 지우지 않거나 카드를 허락하면 다른 창 시험이 잡는다', async () => {
    await throwsBy(() => otherWins(bad('if(dsec) dsec.remove(); return; }', 'return; }')), /알림 받는 방법/);
    await throwsBy(() => otherWins(bad('const ntCardOk = () => !!(HOST && !PEER && !SUBWIN && NT.on);', 'const ntCardOk = () => true;')), /카드를 보낼 수 있다/);
  });
  test('(M) 공통 틀을 깨면(목록 줄 글, 관리자 표시, 누가 무엇을 한 줄, 보낸 사람 칸, 단추 이름, 표 칸, "-", 삭제 표시, 빠짐, 메시지 틀, 토스트) 화면과 토스트 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(screen, { src: bad("+ '<span class=\"nb-ago\">' + esc(ago) + '</span>", "+ '<span class=\"nb-who\">' + esc(ntActor(n)) + '</span><span class=\"nb-ago\">' + esc(ago) + '</span>") }), /옛 틀|다른 글/);
    await throwsBy(() => withBoot(screen, { src: bad("(K.mark ? '<span class=\"nb-tag ' + K.cls + '\">' + esc(K.mark) + '</span>' : '')", "''") }), /관리자/);
    await throwsBy(() => withBoot(screen, { src: bad("const aria = [K.mark || '', title, ntDid(n), ago]", "const aria = [K.mark || '', title, ago]") }), /aria-label/);
    await throwsBy(() => withBoot(screen, { src: bad("+ (did ? '<div class=\"nd-did\">' + esc(did) + '</div>' : '');", "+ '';") }), /누가 무엇을/);
    await throwsBy(() => withBoot(screen, { src: bad("+ (K.act ? '' : '<dt>보낸 사람</dt>'", "+ ('<dt>보낸 사람</dt>'") }), /메시지 틀/);
    await throwsBy(() => withBoot(screen, { src: bad("    + '<dt>바뀐 내용</dt>' + ntDd(chg, 'nd-chg')", "    + '<dt>보낸 사람</dt>' + ntDd(esc(ntActor(n)))\n    + '<dt>바뀐 내용</dt>' + ntDd(chg, 'nd-chg')") }), /보낸 사람 칸이 남았다/);
    await throwsBy(() => withBoot(screen, { src: bad("'>이 일정 달력에서 찾기</button>", "'>달력에서 보기</button>") }), /단추 이름/);
    await throwsBy(() => withBoot(screen, { src: bad("    + '<dt>장소</dt>' + ntDd(esc(o.place || ''), hot.has('place') ? 'hot' : '')\n", '') }), /칸 순서/);
    await throwsBy(() => withBoot(screen, { src: bad(`'<dd class="none' + (cls ? ' ' + cls : '') + '">-</dd>'`, `'<dd class="none' + (cls ? ' ' + cls : '') + '"></dd>'`) }), /"-"/);
    await throwsBy(() => withBoot(screen, { src: bad("+ '<h3' + (K.gone ? ' class=\"gone\"' : '') + '>'", "+ '<h3>'") }), /제목에 취소선/);
    await throwsBy(() => withBoot(screen, { src: bad("(can ? '' : ' disabled')", "''") }), /눌린다/);
    await throwsBy(() => withBoot(screen, { src: bad('  if(K.meOut){ const me', '  if(false){ const me') }), /취소선으로 두지/);
    await throwsBy(() => withBoot(screen, { src: bad("ntDd(K.adm ? '모두' : '')", "ntDd('')") }), /메시지 틀/);
    await throwsBy(() => withBoot(screen, { src: bad("  if(chg && h.length >= 2) chg += '<details class=\"nd-hist\"><summary>바꾼 기록 ' + h.length + '건</summary>", "  if(chg && h.length >= 2) chg += '<details class=\"nd-hist\" open><summary>바꾼 기록 ' + h.length + '건</summary>") }), /접힌/);
    await throwsBy(() => withBoot(startToast, { src: bad('tag: K && K.mark ? { text: K.mark, bg: K.bg, fg: K.fg } : null', 'tag: null') }), /관리자 표시/);
    await throwsBy(() => withBoot(startToast, { src: bad("toast(one ? (did ? did + ': ' : '') + ntTitle(one)", "toast(one ? ntTitle(one)") }), /누가 무엇을: 일정 제목/);
  });
  test('(M) 누가 무엇을 한 줄을 깨면(바뀐 칸 이름 무시, 조사 뒤바뀜, 외 n명 빠짐, 같은 칸 두 번) 한 줄 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(didLine, { src: bad('if(K.merged){ const fs = ntFieldNames(n);', 'if(false){ const fs = ntFieldNames(n);') }), /바뀐 칸 이름/);
    await throwsBy(() => withBoot(didLine, { src: bad("c % 28 > 0) ? '을' : '를'", "c % 28 > 0) ? '를' : '을'") }), /조사/);
    await throwsBy(() => withBoot(didLine, { src: bad("(x > 0 ? ' 님 외 ' + x + '명이 ' : ' 님이 ')", "' 님이 '") }), /외 n명/);
    await throwsBy(() => withBoot(didLine, { src: bad("if(c.k && !out.includes(c.k)) out.push(c.k)", "if(c.k) out.push(c.k)") }), /같은 칸 한 번/);
  });
  test('(M) 지우기를 깨면(✕ 가 줄도 고름, Enter 로 고름, 수 그대로, 다음 줄 고름, 읽은 줄만 지움, 수 다시 세지 않음, 커서 없음, 잠금 무시, 흐림 규칙) 지우기 시험이 잡는다', async () => {
    await throwsBy(() => withBoot(deleting, { src: bad('if(d){ ev.stopPropagation(); ntDelete(Number(d.dataset.ntdel)); return; }', 'if(d){ ntDelete(Number(d.dataset.ntdel)); }') }), /줄을 골랐다/);
    await throwsBy(() => withBoot(deleting, { src: bad("      if(ev.target.closest('.nb-del')) return;   // ✕ 단추의 Enter, Space 는 단추 자신의 클릭이 된다\n", '') }), /Enter/);
    await throwsBy(() => withBoot(deleting, { src: bad('  NT.unread = Math.max(0, NT.unread - gone.filter(x => !x.readAt).length);\n', '') }), /수가 남았거나/);
    await throwsBy(() => withBoot(deleting, { src: bad('ntDropRows(gone.map(x => x.id), false);', 'ntDropRows(gone.map(x => x.id));') }), /자세히를 비우지 않았다|다른 줄을 골랐다/);
    await throwsBy(() => withBoot(deleting, { src: bad('gone ? gone.has(x.id) : !ntNewer(ntKey(x), k)', 'gone ? gone.has(x.id) : x.readAt && !ntNewer(ntKey(x), k)') }), /안 읽은 줄이 남았거나/);
    await throwsBy(() => withBoot(deleting, { src: bad('    ntRecount();\n  }\n  else if', '  }\n  else if') }), /옛 수를 되살렸다/);
    await throwsBy(() => withBoot(deleting, { src: bad('  if(cg !== NT.cntGen) return ntCheck();', '') }), /옛 수를 되살렸다/);
    await throwsBy(() => withBoot(deleting, { src: bad("hostRequest('noticeDeleteAll', { upToAt: String(up.createdAt), upToId: up.id }, 20000)", "hostRequest('noticeDeleteAll', {}, 20000)") }), /upToAt, upToId/);
    await throwsBy(() => withBoot(deleting, { src: bad('  if(guardEdit()) return;\n  NT.delIds.add(id);', '  NT.delIds.add(id);') }), /편집 잠금인데/);
    await throwsBy(() => withBoot(deleting, { src: bad('dr.disabled = !ntDelUpTo() || NT.delBusy || NT.err;', 'dr.disabled = NT.delBusy || NT.err;') }), /켜져 있다/);
    await throwsBy(() => withBoot(deleteCursor, { src: bad('function ntDelUpTo(){ return NT.newest || ntUpTo(); }', 'function ntDelUpTo(){ return ntUpTo(); }') }), /목록에 없는 것까지/);
    await throwsBy(() => withBoot(deleteCursor, { src: bad('  if(!more) NT.newest = ntNewestOf(r);\n', '') }), /목록에 없는 것까지/);
    await throwsBy(() => withBoot(deleteCursor, { src: bad('const gone = Array.isArray(r.ids) ? new Set(r.ids.map(Number)) : null;', 'const gone = null;') }), /서버에 남은 줄/);
    await throwsBy(() => withBoot(deleteCursor, { src: bad('if(r && r.ok){ ntForget([id]); ntPaintBell(); ntRecount(); }', 'if(r && r.ok){ ntForget([id]); ntPaintBell(); }') }), /✕ 로 지운 뒤/);
    await throwsBy(() => withBoot(deleteRefill, { src: bad('if(!NT.rows.length && NT.more && ntOpen()) ntLoadList(false); else ntFill();', 'ntFill();') }), /첫 쪽부터/);
  });
}
