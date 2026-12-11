// 새 버전 알림(docs/NOTIFY-BELL.md 2.4, 2026-12-11 사용자 결정, 시안 dist/proto/release-notice/variants.html 의 A)
//
// 이 파일이 지키는 것:
//   (H) 호스트 정적(widget/NoticeDb.cs, NoticeRules.cs, MainWindow.xaml.cs, db/deploy/grants-calendar.sql):
//       noticeReleaseEnsure 는 인자를 읽지 않고 판 번호는 이 실행 파일의 어셈블리(ToString(3))다. 세션 사람 한 사람의 받음 줄만 쓴다.
//       이 사람의 이 판 사건 행(actor 나, kind release, title_snap v판)이 이미 있으면 만들지 않는다(잠그는 읽기). 한 트랜잭션, 관문 커밋, 실패면 되돌림.
//       사건 행 모양(kind release, target_type release, target_id 0, 과제 없음, 제목 v판, detail { v, version }). 메인 창 전용.
//       새 권한이 필요 없다(앱 계정의 두 표 INSERT 는 0.32.0 부터 있다). DB 구조는 바꾸지 않는다(kind 는 VARCHAR(20) 글자).
//   (S) 웹 정적: NOTICE_KINDS 의 release(표시 "새 버전", 새 버전 틀, 달력 이동 없음, 고정 한 줄), 화면 표시는 테마 accent 채움(관리자 남색과 다름),
//       목록 순서를 바꾸는 코드가 없다(고정하지 않는다).
//   (S) 스위치(2026-12-11): 패치노트 판 머리의 data-notice="1" 이 있는 판만 만든다(릴리스마다 사람이 켠다, 기본 꺼짐). 0.33.0 켬, 0.32.0 이하 끔.
//   (R) jsdom(메인 창, 가짜 시계, 이 판의 스위치를 켠 원문과 모두 끈 원문):
//       스위치가 꺼진 판은 부르지 않고 표시도 남기지 않는다. 이미 받은 새 버전 알림은 꺼진 판에서도 그대로 보인다.
//       표시(tc_releaseSeen:<로그인>)가 이 판이 아니면 첫 수 세기 뒤 noticeReleaseEnsure 를 한 번 부른다(판 번호를 보내지 않는다).
//       성공해야 표시를 적고, 만들었으면 다시 세어 다른 알림처럼 [새 버전] 제목 토스트. 표시가 이 판이면 부르지 않는다.
//       실패하면 표시를 적지 않고 다음 확인 때 다시(한 실행에 세 번까지). 편집 잠금(서버 끊김)이나 수 세기 실패면 부르지 않는다.
//       목록: 받은 순서 그대로(새 버전 줄도 시간순), 제목 앞 "새 버전", 제목 "v판 첫 핵심 이름". 자세히: 제목 아래 "새 버전으로 바뀌었습니다",
//       패치노트의 그 판 항목(핵심 상자 li.key 와 그 외 li, 같은 .patch-list), [변경사항 전체 보기]가 패치노트 창을 연다, [이 일정 달력에서 찾기] 없음.
//       그 판 구획이 없으면 "v판 새 버전" 과 짧은 한 줄. 카드뷰: 표시 "새 버전"(고정 주황), 제목, 둘째 줄 고정 한 줄. 지우기 ✕ 도 다른 알림과 같다.
//   (M) 변이: 위 계약을 하나씩 깨면 해당 검사가 잡는다.
// 사람과 과제 이름은 지어낸 것이다.
// 생략 규약: jsdom 이 없으면 (R)(M) 의 jsdom 쪽은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import { test, skip, assert, loadAppSource, readText, extractCsMember, stripCsComments, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const app = loadAppSource();
const cs = {
  ndb: readText(R('widget/NoticeDb.cs')),
  rules: readText(R('widget/NoticeRules.cs')),
  main: readText(R('widget/MainWindow.xaml.cs')),
  grants: readText(R('db/deploy/grants-calendar.sql')),
};
const code = (s) => stripCsComments(s);
function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  assert.strictEqual(text.indexOf(find, a + 1), -1, '변이 앵커가 둘 이상이다: ' + find.slice(0, 80));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
const throwsBy = async (fn, re) => {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  assert.ok(err, '변이를 잡지 못했다(검사가 통과했다)');
  assert.ok(re.test(String(err && err.message)), '다른 까닭으로 실패했다: ' + String(err && err.message).slice(0, 300));
};
function styleOf(src) { return [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'); }

//  앱의 판과 패치노트의 그 판 구획(시험이 판 올림을 따라간다)
const VER = /const APP_VERSION = '(\d+\.\d+\.\d+)';/.exec(app)[1];
function notesOf(src, ver) {
  const a = src.indexOf(`<span class="pv-tag">v${ver}</span>`);
  if (a < 0) return null;
  const ul = src.indexOf('<ul class="patch-list">', a), end = src.indexOf('</ul>', ul);
  const body = src.slice(ul, end);
  const keys = [...body.matchAll(/<li class="key"><span class="pv-key">핵심<\/span><b>([^<]+)<\/b>/g)].map((m) => m[1]);
  const rest = (body.match(/<li>/g) || []).length;
  return { keys, rest };
}
const NOTES = notesOf(app, VER);
const TITLE = 'v' + VER + ' ' + (NOTES && NOTES.keys.length ? NOTES.keys[0] : '새 버전');
//  스위치(2026-12-11): 판 머리의 data-notice="1" 이 있는 판만 만든다. 행동 시험은 이 판을 켠 원문(APP_ON)과 모두 끈 원문(APP_OFF)으로 돈다
const HEAD = `<div class="patch-ver"><span class="pv-tag">v${VER}</span>`, HEAD_ON = `<div class="patch-ver" data-notice="1"><span class="pv-tag">v${VER}</span>`;
const APP_ON = app.includes(HEAD_ON) ? app : mutate(app, HEAD, HEAD_ON);
const APP_OFF = app.replace(/ data-notice="1"/g, '');

// ── (H) 호스트 정적 ───────────────────────────────────────────────────
const host = {
  //  명령: 인자를 읽지 않는다. 판 번호는 어셈블리
  version(ndb) {
    assert.match(code(ndb), /"noticeReleaseEnsure" => await NoticeReleaseEnsureAsync\(ct\),/, 'noticeReleaseEnsure 가 배선되지 않았거나 웹 인자(q)를 넘긴다(판 번호는 호스트가 정한다)');
    const v = extractCsMember(ndb, 'internal static string ReleaseVersion()');
    assert.match(v, /typeof\(ProjectCalendarDb\)\.Assembly\.GetName\(\)\.Version/, '판 번호가 이 실행 파일의 어셈블리에서 오지 않는다');
    assert.match(v, /v\.ToString\(3\)/, '판 번호가 세 자리(0.33.0)가 아니다');
    const e = extractCsMember(ndb, 'private async Task<Dictionary<string, object?>> NoticeReleaseEnsureAsync(CancellationToken ct)');
    assert.match(e, /string ver = ReleaseVersion\(\);/, '판 번호를 ReleaseVersion 에서 읽지 않는다');
    assert.ok(!/\bq\b|JsonElement/.test(e), '새 버전 알림이 웹 인자를 읽는다');
    assert.match(e, /string title = "v" \+ ver;/, '제목이 v판이 아니다');
  },
  //  세션 사람 하나, 이미 있으면 만들지 않는다, 한 트랜잭션
  ensure(ndb) {
    const e = extractCsMember(ndb, 'private async Task<Dictionary<string, object?>> NoticeReleaseEnsureAsync(CancellationToken ct)');
    assert.match(e, /string login = SessionLoginId\(\);[\s\S]*var me = await IdentityAsync\(conn, tx, login, ct\);/, '세션 사람 신원을 트랜잭션 안에서 읽지 않는다');
    assert.match(e, /await using var tx = await conn\.BeginTransactionAsync\(ct\);/, '트랜잭션이 없다');
    assert.match(e, /"SELECT notice_id FROM cal_notice WHERE actor_user_id=@me AND kind='release' AND target_type='release' AND title_snap=@t " \+\s*"ORDER BY notice_id LIMIT 1 FOR UPDATE"/,
      '이미 있는지 이 사람의 이 판 사건 행을 잠그며 읽지 않는다');
    const iHave = e.indexOf('if (have > 0)'), iIns = e.indexOf('InsertNoticeRowAsync(');
    assert.ok(iHave > 0 && iIns > iHave, '있는지 보기 전에 쓴다');
    assert.match(e, /if \(have > 0\)\s*\{\s*await CommitWithGateAsync\(conn, tx, ct\);\s*return new Dictionary<string, object\?> \{ \["created"\] = false,/, '이미 있으면 그냥 끝내지 않는다(created false)');
    assert.match(e, /InsertNoticeRowAsync\(conn, tx, NoticeKind\.Release, me\.UserId, "release", 0, null, null, title,\s*NoticeRules\.ReleaseDetail\(ver\), now, ct\);/,
      '사건 행 모양(release, 나, target_type release, 0, 과제 없음, v판, detail)이 아니다');
    assert.match(e, /await InsertRecvAsync\(conn, tx, id, new List<int> \{ me\.UserId \}, now, ct\);\s*await CommitWithGateAsync\(conn, tx, ct\);/, '받음 줄이 세션 사람 하나가 아니거나 관문 커밋이 바로 뒤에 없다');
    assert.ok(!/app_user/.test(e), '다른 사람(app_user 전체)에게도 보낸다');
    assert.match(e, /catch \{ await SafeRollbackAsync\(tx\); throw; \}/, '실패하면 되돌리지 않는다');
    assert.match(e, /\["created"\] = true, \["id"\] = id, \["version"\] = ver/, '회신에 created, id, version 이 없다');
  },
  //  종류 글자, detail, 창, 권한
  shape(rules, main, grants) {
    assert.match(extractCsMember(rules, 'public static string ToDb(NoticeKind k)'), /NoticeKind\.Release => "release"/, 'ToDb 에 release 가 없다');
    assert.match(extractCsMember(rules, 'public static NoticeKind? FromDb(string? s)'), /"release" => NoticeKind\.Release/, 'FromDb 에 release 가 없다');
    assert.match(code(rules), /public static string ReleaseDetail\(string version\) =>\s*new JsonObject \{ \["v"\] = DetailVersion, \["version"\] = version \}\.ToJsonString\(JsonOpt\);/, 'detail 이 { v, version } 이 아니다');
    const c = code(main);
    assert.match(c, /case "noticeReleaseEnsure":[\s\S]{0,400}?_ = RunNoticeAsync\(cmd, GetStr\(doc, "reqId"\), raw\);/, '메인 창 스위치가 noticeReleaseEnsure 를 RunNoticeAsync 로 보내지 않는다');
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      const m = new RegExp(`internal static readonly HashSet<string> ${set} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(c);
      assert.ok(m, `${set} 를 찾지 못했다`);
      assert.ok(!m[1].includes('"noticeReleaseEnsure"'), `${set} 에 새 버전 알림 명령이 있다(메인 창 전용)`);
    }
    assert.match(grants, /GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr\.cal_notice {6}TO 'taskmgr_app'@'%';/, '앱 계정에 cal_notice INSERT 가 없다');
    assert.match(grants, /GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr\.cal_notice_recv TO 'taskmgr_app'@'%';/, '앱 계정에 cal_notice_recv INSERT 가 없다');
  },
};
test('(H) 새 버전 알림 명령: 인자를 읽지 않고 판 번호는 어셈블리 세 자리, 제목 v판', () => host.version(cs.ndb));
test('(H) 세션 사람 하나에게만, 이 사람의 이 판 사건 행이 있으면 만들지 않는다(잠그는 읽기), 한 트랜잭션과 관문 커밋, 실패면 되돌림', () => host.ensure(cs.ndb));
test('(H) 종류 글자 release, detail { v, version }, 메인 창 전용, 새 권한 없음', () => host.shape(cs.rules, cs.main, cs.grants));

test('(M) 호스트: 웹의 판을 받거나, 있는지 보지 않거나, 잠그지 않거나, 모두에게 보내거나, 다른 창에 열면 (H) 가 잡는다', async () => {
  await throwsBy(() => host.version(mutate(cs.ndb, '"noticeReleaseEnsure" => await NoticeReleaseEnsureAsync(ct),', '"noticeReleaseEnsure" => await NoticeReleaseEnsureAsync(q, ct),')), /웹 인자/);
  await throwsBy(() => host.version(mutate(cs.ndb, 'return v == null ? "" : v.ToString(3);', 'return v == null ? "" : v.ToString();')), /세 자리/);
  await throwsBy(() => host.ensure(mutate(cs.ndb, 'return new Dictionary<string, object?> { ["created"] = false, ["id"] = have, ["version"] = ver };', '')), /그냥 끝내지 않는다/);
  await throwsBy(() => host.ensure(mutate(cs.ndb, '"ORDER BY notice_id LIMIT 1 FOR UPDATE", conn, tx))', '"ORDER BY notice_id LIMIT 1", conn, tx))')), /잠그며 읽지 않는다/);
  await throwsBy(() => host.ensure(mutate(cs.ndb, 'await InsertRecvAsync(conn, tx, id, new List<int> { me.UserId }, now, ct);',
    'await Exec(conn, tx, "INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) SELECT user_id, @n, NULL, @now FROM app_user WHERE is_active = 1", ct, P("@n", id), P("@now", now));')), /세션 사람 하나|app_user/);
  await throwsBy(() => host.shape(cs.rules, mutate(cs.main, '"broadcastSend", "broadcastList",   ', '"broadcastSend", "broadcastList", "noticeReleaseEnsure",   '), cs.grants), /AdminWinCommands/);
  await throwsBy(() => host.shape(mutate(cs.rules, '            NoticeKind.Release => "release",', '            NoticeKind.Release => "broadcast",'), cs.main, cs.grants), /ToDb/);
});

// ── (S) 웹 정적 ───────────────────────────────────────────────────────
//  스위치 자리: 패치노트 판 머리의 속성 하나. 값은 "1" 만, 0.33.0 은 켜고 0.32.0 이하는 끈다(2026-12-11 사용자 결정)
function switchMarks(src) {
  const heads = [...src.matchAll(/<div class="patch-ver"([^>]*)><span class="pv-tag(?: old)?">v(\d+)\.(\d+)\.(\d+)<\/span>/g)];
  assert.ok(heads.length > 10, '패치노트 판 머리를 찾지 못했다');
  for (const h of heads) {
    const attr = h[1].trim(), v = [Number(h[2]), Number(h[3]), Number(h[4])];
    assert.ok(attr === '' || attr === 'data-notice="1"', '판 머리에 스위치 말고 다른 속성이 있다: ' + attr);
    const old = v[0] === 0 && v[1] <= 32;
    if (old) assert.strictEqual(attr, '', `0.32.0 이하(v${v.join('.')})에 새 버전 알림 스위치가 켜져 있다`);
    if (v.join('.') === '0.33.0') assert.strictEqual(attr, 'data-notice="1"', '0.33.0 의 새 버전 알림 스위치가 꺼져 있다');
  }
  assert.match(extractFunction(src, 'ntRelEnsure'), /!ntRelOn\(APP_VERSION\)\) return;/, '만들기가 이 판의 스위치를 보지 않는다');
  assert.match(extractFunction(src, 'ntRelOn'), /getAttribute\('data-notice'\) === '1'/, '스위치가 data-notice="1" 이 아니다');
}
test('(S) 스위치: 판 머리의 data-notice="1"(0.33.0 켬, 0.32.0 이하 끔, 기본 꺼짐), 만들기가 이 판의 스위치를 본다', () => switchMarks(app));
test('(M) 스위치를 옛 판에 켜거나 0.33.0 에서 끄거나 만들기가 스위치를 보지 않으면 (S) 가 잡는다', async () => {
  await throwsBy(() => switchMarks(mutate(app, '<div class="patch-ver"><span class="pv-tag old">v0.32.0</span>', '<div class="patch-ver" data-notice="1"><span class="pv-tag old">v0.32.0</span>')), /0\.32\.0 이하/);
  await throwsBy(() => switchMarks(app.replace('<div class="patch-ver" data-notice="1"><span class="pv-tag">v0.33.0</span>', '<div class="patch-ver"><span class="pv-tag">v0.33.0</span>')), /꺼져 있다/);
  await throwsBy(() => switchMarks(mutate(app, ' || !ntRelOn(APP_VERSION)) return;', ') return;')), /스위치를 보지 않는다/);
});
function webKind(src) {
  const m = /const NOTICE_KINDS = \{([\s\S]*?)\n\};/.exec(src);
  assert.ok(m, 'NOTICE_KINDS 가 없다');
  const r = /^ {2}release: +\{([^\n]*)\},$/m.exec(m[1]);
  assert.ok(r, 'NOTICE_KINDS 에 release 가 없다');
  assert.match(r[1], /frame: 'release'/, '새 버전 알림이 새 버전 틀이 아니다');
  assert.match(r[1], /go: false/, '새 버전 알림에 달력 이동이 있다');
  assert.match(r[1], /did: '새 버전으로 바뀌었습니다'/, '자세히 제목 아래 한 줄이 "새 버전으로 바뀌었습니다" 가 아니다');
  assert.match(r[1], /mark: '새 버전', cls: 'k-release', bg: '#[0-9a-f]{6}', fg: '#[0-9a-f]{6}'/, '표시 "새 버전"(카드와 토스트용 고정 #rrggbb)이 없다');
  assert.ok(!/k-notice|#262c3b/.test(r[1]), '새 버전 표시가 관리자 모양을 쓴다');
  const css = styleOf(src);
  assert.match(css, /\.nb-tag\.k-release\{background-color:var\(--accent-fill\);color:var\(--on-accent\)\}/, '화면의 새 버전 표시가 테마 accent 채움이 아니다');
}
//  고정하지 않는다: 목록 순서를 바꾸는 코드가 없다(서버의 받은 시각 순서 그대로)
function noPin(src) {
  for (const f of ['ntLoadList', 'ntRefreshOpen', 'ntRenderList', 'ntRowHtml']) {
    const b = extractFunction(src, f);
    assert.ok(!/\.sort\(|\brel\b|release/.test(b), `${f} 가 새 버전 줄을 따로 놓는다(시간순이 아니다)`);
  }
}
test('(S) NOTICE_KINDS 의 release: 새 버전 틀, 달력 이동 없음, 고정 한 줄, 표시 "새 버전"(화면은 테마 accent, 관리자 남색과 다름)', () => webKind(app));
test('(S) 새 버전 줄을 고정하지 않는다: 목록 함수에 순서를 바꾸는 코드가 없다', () => noPin(app));
test('(M) 웹 정적: 틀, 표시, 색, 순서를 깨면 (S) 가 잡는다', async () => {
  await throwsBy(() => webKind(mutate(app, "  release:    { act: '새 버전',            frame: 'release',", "  release:    { act: '새 버전',            frame: 'message',")), /새 버전 틀/);
  await throwsBy(() => webKind(mutate(app, '.nb-tag.k-release{background-color:var(--accent-fill);color:var(--on-accent)}', '.nb-tag.k-release{background-color:var(--nb-adm-bg);color:var(--nb-ink)}')), /accent 채움/);
  await throwsBy(() => noPin(mutate(app, '  else box.innerHTML = NT.rows.map(ntRowHtml).join(\'\');', '  else box.innerHTML = NT.rows.slice().sort((a, b) => (ntKind(b).rel ? 1 : 0) - (ntKind(a).rel ? 1 : 0)).map(ntRowHtml).join(\'\');')), /시간순/);
});

// ── jsdom ────────────────────────────────────────────────────────────
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('release-notice: jsdom 미설치, 새 버전 알림 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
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
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const SNAP = { projectName: '가상 과제 알파', title: '가상 검토 회의', date: '12/8(화)', start: '10:00', end: '11:00', place: '3층 회의실' };
  const ROW = (id, kind, o = {}) => Object.assign({ id, kind, actor: '김하늘', actorId: 21, actorExtra: 0, projectId: 3, projectName: '가상 과제 알파', targetId: 9,
    occDate: null, title: '가상 검토 회의', detail: { snap: SNAP }, targetGone: false, createdAt: ago(id), readAt: null }, o);
  const REL = (id, ver = VER, o = {}) => ROW(id, 'release', Object.assign({ actor: '김연구', actorId: 7, projectId: null, projectName: '', targetId: 0, title: 'v' + ver, detail: { v: 1, version: ver } }, o));
  const MARK = 'tc_releaseSeen:k1';

  async function boot({ src = APP_ON, seed = null } = {}) {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.HTMLElement.prototype.scrollIntoView = function () {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
        win.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => 'visible' });
        if (seed) for (const [k, v] of Object.entries(seed)) win.localStorage.setItem(k, v);
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, posts, seen: [], tags: [],
      ev: (c) => w.eval(c),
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
      mark: () => w.localStorage.getItem(MARK),
      open: (id) => W.ev(`isOverlayOpen(document.getElementById('${id}'))`),
      close: () => { try { w.close(); } catch (_) {} },
    };
    const stack = doc.getElementById('toastStack');
    if (stack) new w.MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = n.querySelector && n.querySelector('.t-msg'); if (t) { W.seen.push(t.textContent); W.tags.push((n.querySelector('.t-tag') || {}).textContent || ''); } } }).observe(stack, { childList: true });
    await settle();
    await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
    w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
    await settle(); clock.advance(5); await settle();
    for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
    await settle();
    return W;
  }
  async function withBoot(fn, opt = {}) { const W = await boot(opt); try { return await fn(W); } finally { W.close(); } }

  // ── 만들기 한 번, 표시는 성공 뒤, 만든 알림은 다른 알림처럼 알린다 ──
  async function ensureOnce(W) {
    assert.strictEqual(W.pend('noticeReleaseEnsure').length, 0, '수를 세기 전에 새 버전 알림을 만들었다');
    await W.reply('noticeCount', { ok: true, unread: 0 });
    const ps = W.pend('noticeReleaseEnsure');
    assert.strictEqual(ps.length, 1, '표시가 이 판이 아닌데 새 버전 알림을 만들지 않았다');
    assert.deepStrictEqual(Object.keys(ps[0]).filter((k) => k !== 'cmd' && k !== 'reqId'), [], '웹이 판 번호나 다른 인자를 보낸다(판은 호스트가 정한다)');
    assert.strictEqual(W.mark(), null, '회신 전에 표시를 적었다');
    const before = W.count('noticeCount');
    await W.reply('noticeReleaseEnsure', { ok: true, created: true, id: 30, version: VER });
    assert.strictEqual(W.mark(), VER, '성공했는데 이 판을 표시하지 않았다');
    assert.strictEqual(W.count('noticeCount'), before + 1, '만든 뒤 다시 세지 않았다(새 알림이 늦게 보인다)');
    await W.reply('noticeCount', { ok: true, unread: 1, top: { id: 30, at: ago(0) } });
    await W.reply('noticeList', { ok: true, rows: [REL(30)], more: false });
    assert.deepStrictEqual([W.seen.pop(), W.tags.pop()], [TITLE, '새 버전'], '새 버전 알림 토스트가 [새 버전] v판 첫 핵심 이름이 아니다');
    //  다음 확인에서는 다시 부르지 않는다
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 1, top: { id: 30, at: ago(0) } });
    assert.strictEqual(W.count('noticeReleaseEnsure'), 1, '새 버전 알림을 두 번 만들었다');
  }
  test('(R) 표시가 이 판이 아니면 첫 수 세기 뒤 한 번 만든다(인자 없음), 성공 뒤 표시, 다시 세어 [새 버전] 제목 토스트, 두 번 부르지 않는다', () => withBoot(ensureOnce));

  async function alreadySeen(W) {
    await W.reply('noticeCount', { ok: true, unread: 0 });
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.strictEqual(W.count('noticeReleaseEnsure'), 0, '이 판을 이미 표시했는데 다시 만든다(지운 알림이 되살아난다)');
  }
  test('(R) 이 PC 의 계정 표시가 이 판이면 부르지 않는다(지운 알림이 다시 생기지 않는다)', () => withBoot(alreadySeen, { seed: { [MARK]: VER } }));
  test('(R) 지난 판의 표시는 이 판이 아니다(부른다)', () => withBoot(async (W) => {
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.strictEqual(W.pend('noticeReleaseEnsure').length, 1, '지난 판 표시에서 새 버전 알림을 만들지 않았다');
  }, { seed: { [MARK]: '0.0.1' } }));

  //  스위치가 꺼진 판: 부르지 않고 표시도 남기지 않는다. 이미 받은 옛 새 버전 알림은 그대로 보인다
  async function switchedOff(W) {
    await W.reply('noticeCount', { ok: true, unread: 0 });
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.strictEqual(W.count('noticeReleaseEnsure'), 0, '스위치가 꺼진 판인데 새 버전 알림을 만든다');
    assert.strictEqual(W.mark(), null, '스위치가 꺼진 판인데 표시를 남겼다(나중 판에서 켜도 판단이 어긋난다)');
  }
  test('(R) 스위치가 꺼진 판(data-notice 없음)이면 부르지 않고 표시도 남기지 않는다', () => withBoot(switchedOff, { src: APP_OFF }));
  test('(R) 스위치가 꺼진 판에서도 이미 받은 새 버전 알림은 목록과 자세히(그 판 패치노트)에 그대로 보인다', () => withBoot(screen, { src: APP_OFF, seed: { [MARK]: VER } }));

  async function failRetry(W) {
    for (let i = 1; i <= 3; i++) {
      if (i > 1) await W.tick(60000);
      await W.reply('noticeCount', { ok: true, unread: 0 });
      await W.reply('noticeReleaseEnsure', i === 2 ? { ok: false, error: { kind: 'network', message: '서버에 연결하지 못했습니다' } } : { ok: false, error: { kind: 'gate', message: '' } });
      assert.strictEqual(W.mark(), null, '실패했는데 표시를 적었다(다시 만들 기회를 잃는다)');
    }
    assert.strictEqual(W.count('noticeReleaseEnsure'), 3, '실패한 뒤 다음 확인 때 다시 부르지 않았다');
    assert.deepStrictEqual(W.seen.filter((t) => /연결|실패|못했/.test(t)), [], '실패를 토스트로 알렸다(조용히 넘어가야 한다)');
    await W.tick(60000);
    await W.reply('noticeCount', { ok: true, unread: 0 });
    assert.strictEqual(W.count('noticeReleaseEnsure'), 3, '한 실행에 세 번 넘게 부른다');
  }
  test('(R) 실패하면 표시를 적지 않고 조용히, 다음 확인 때 다시(한 실행에 세 번까지)', () => withBoot(failRetry));

  test('(R) 편집 잠금(서버 끊김)이면 부르지 않는다, 수 세기가 실패해도 부르지 않는다', async () => {
    await withBoot(async (W) => {
      W.ev("conn = 'offline'");
      await W.reply('noticeCount', { ok: true, unread: 0 });
      assert.strictEqual(W.count('noticeReleaseEnsure'), 0, '편집 잠금인데 새 버전 알림을 쓰려 했다');
      W.ev("conn = 'ok'");
      await W.tick(60000);
      await W.reply('noticeCount', { ok: true, unread: 0 });
      assert.strictEqual(W.count('noticeReleaseEnsure'), 1, '잠금이 풀린 뒤 만들지 않았다');
    });
    await withBoot(async (W) => {
      await W.reply('noticeCount', { ok: false, error: { kind: 'network', message: 'x' } });
      assert.strictEqual(W.count('noticeReleaseEnsure'), 0, '서버에 닿지 않는데 새 버전 알림을 쓰려 했다');
    });
  });

  // ── 목록, 자세히, 카드 ──
  async function screen(W) {
    await W.reply('noticeCount', { ok: true, unread: 2 });
    await W.reply('noticeList', { ok: true, rows: [ROW(3, 'pe_added')], more: false });
    //  받은 시각 순서: 일정 알림(3분 전), 새 버전(5분 전), 관리자 메시지(8분 전). 새 버전 줄도 그 자리
    const rows = [ROW(3, 'pe_added', { readAt: ago(1) }), REL(5), ROW(8, 'broadcast', { actor: '박관리', title: '가상 점검 안내', detail: { body: '점검합니다.' }, readAt: ago(1) })];
    await W.click('#btnBell');
    await W.reply('noticeList', { ok: true, rows, more: false });
    assert.deepStrictEqual(W.qa('#nsList .nb-row').map((r) => Number(r.dataset.ntid)), [3, 5, 8], '목록이 받은 순서가 아니다(새 버전 줄을 따로 놓았다)');
    const rel = W.q('#nsList .nb-row[data-ntid="5"]');
    assert.ok(rel.classList.contains('unread'), '새 버전 알림이 안 읽음으로 보이지 않는다');
    const tag = rel.querySelector('.nb-tag');
    assert.ok(tag && tag.classList.contains('k-release') && tag.textContent === '새 버전', '목록 제목 앞에 "새 버전" 표시가 없다');
    assert.strictEqual(rel.querySelector('.nb-title').textContent, TITLE, '목록 제목이 v판 첫 핵심 이름이 아니다');
    assert.strictEqual(W.q('#nsList .nb-row[data-ntid="8"] .nb-tag').className, 'nb-tag k-notice', '관리자 메시지 표시가 바뀌었다');
    //  열 때 가장 최근의 안 읽은 알림(새 버전)을 고른다. 고르면 읽음(다른 알림과 같다), 자세히는 패치노트의 그 판
    const g = W.pend('noticeGet')[0];
    assert.strictEqual(g.id, 5);
    await W.reply('noticeGet', { ok: true, notice: Object.assign({}, REL(5), { readAt: new Date().toISOString() }), event: null });
    const pane = W.el('nsPane');
    assert.strictEqual(pane.querySelector('h3').textContent, TITLE, '자세히 제목이 v판 첫 핵심 이름이 아니다');
    assert.strictEqual(pane.querySelector('.nd-did').textContent, '새 버전으로 바뀌었습니다', '제목 아래 한 줄이 "새 버전으로 바뀌었습니다" 가 아니다');
    const ul = pane.querySelector('ul.patch-list');
    assert.ok(ul, '패치노트 목록(.patch-list)을 쓰지 않는다');
    const keys = [...ul.querySelectorAll('li.key')], all = [...ul.querySelectorAll(':scope > li')];
    assert.strictEqual(keys.length, NOTES.keys.length, '핵심 상자 수가 패치노트의 그 판과 다르다');
    assert.ok(keys.every((k) => k.querySelector('.pv-key') && k.querySelector('.pv-key').textContent === '핵심'), '핵심 상자에 "핵심" 표시가 없다');
    assert.strictEqual(all.length - keys.length, NOTES.rest, '그 외 항목 수가 패치노트의 그 판과 다르다');
    assert.ok(all.slice(0, keys.length).every((li) => li.classList.contains('key')), '핵심 상자가 그 외 목록보다 먼저가 아니다');
    assert.ok(!pane.querySelector('#nsGo'), '새 버전 알림에 [이 일정 달력에서 찾기]가 있다');
    const lnk = pane.querySelector('#nsPatch');
    assert.ok(lnk && lnk.classList.contains('lnk') && lnk.textContent === '변경사항 전체 보기', '[변경사항 전체 보기] 링크 단추가 없다');
    assert.ok(!W.open('patchModal'));
    await W.click(lnk);
    assert.ok(W.open('patchModal'), '[변경사항 전체 보기]가 패치노트 창을 열지 않았다');
    assert.ok(W.open('noticeModal'), '패치노트를 열며 알림 화면을 닫았다');
    //  지우기 ✕ 는 다른 알림과 같다
    W.ev("closeModal('#patchModal')"); await W.tick(400);
    await W.click(W.q('#nsList .nb-row[data-ntid="5"] .nb-del'));
    assert.strictEqual(W.pend('noticeDelete')[0].id, 5, '새 버전 알림을 ✕ 로 지울 수 없다');
  }
  test('(R) 목록은 받은 순서 그대로, 제목 앞 "새 버전"과 v판 첫 핵심 이름, 자세히는 고정 한 줄과 패치노트의 그 판(핵심 상자, 그 외), [변경사항 전체 보기], 달력 이동 없음, ✕ 지우기', () => withBoot(screen, { seed: { [MARK]: VER } }));

  async function fallback(W) {
    await W.reply('noticeCount', { ok: true, unread: 1 });
    await W.reply('noticeList', { ok: true, rows: [REL(5, '9.9.9')], more: false });
    await W.click('#btnBell');
    await W.reply('noticeList', { ok: true, rows: [REL(5, '9.9.9')], more: false });
    assert.strictEqual(W.q('#nsList .nb-row .nb-title').textContent, 'v9.9.9 새 버전', '패치노트에 없는 판의 제목이 "v판 새 버전" 이 아니다');
    await W.reply('noticeGet', { ok: true, notice: REL(5, '9.9.9', { readAt: new Date().toISOString() }), event: null });
    const pane = W.el('nsPane');
    assert.ok(!pane.querySelector('ul.patch-list'), '없는 판인데 다른 판의 항목을 그렸다');
    const intro = pane.querySelector('.patch-intro');
    assert.ok(intro && intro.textContent === '이 버전의 변경사항을 찾지 못했습니다.', '그 판 구획이 없을 때 짧은 한 줄이 없다');
    assert.ok(pane.querySelector('#nsPatch'), '그 판 구획이 없어도 [변경사항 전체 보기]는 있어야 한다');
  }
  test('(R) 패치노트에 그 판이 없으면 제목 "v판 새 버전"과 짧은 한 줄', () => withBoot(fallback, { seed: { [MARK]: VER } }));

  test('(R) 카드뷰 한 건: 표시 "새 버전"(고정 #rrggbb), 제목, 둘째 줄 고정 한 줄, 셋째 줄 없음. 여러 건은 "새 버전 1"', () => withBoot(async (W) => {
    const one = JSON.parse(W.ev(`JSON.stringify(ntCardOf([${JSON.stringify(REL(5))}].map(ntNorm), 1))`));
    assert.deepStrictEqual([one.tag, one.title, one.line2, one.line3, one.multi], ['새 버전', TITLE, '새 버전으로 바뀌었습니다', '', false], '카드 한 건이 [새 버전] 제목 / 고정 한 줄이 아니다');
    assert.match(one.tagBg, /^#[0-9a-f]{6}$/); assert.match(one.tagFg, /^#[0-9a-f]{6}$/);
    assert.notStrictEqual(one.tagBg, '#262c3b', '카드의 새 버전 표시가 관리자 색이다');
    const many = JSON.parse(W.ev(`JSON.stringify(ntCardOf([${JSON.stringify(REL(5))}, ${JSON.stringify(ROW(3, 'pe_added'))}].map(ntNorm), 2))`));
    assert.match(many.line2, /새 버전 1/, '여러 건 카드에 새 버전 수가 없다');
  }, { seed: { [MARK]: VER } }));

  // ── (M) jsdom 변이 ──
  const bad = (find, repl) => mutate(APP_ON, find, repl);
  test('(M) 만들기 부르기를 빼거나, 표시를 보지 않거나, 표시를 먼저 적거나, 잠금을 보지 않으면 (R) 이 잡는다', async () => {
    await throwsBy(() => withBoot(ensureOnce, { src: bad("  ntRelEnsure(user);   // 새 버전 알림(2.4)", "  // ntRelEnsure(user);") }), /만들지 않았다/);
    await throwsBy(() => withBoot(alreadySeen, { seed: { [MARK]: VER }, src: bad('if(!user || NT.relBusy || ntRelSeen(user) === APP_VERSION || !ntRelOn(APP_VERSION)) return;', 'if(!user || NT.relBusy || !ntRelOn(APP_VERSION)) return;') }), /다시 만든다/);
    await throwsBy(() => withBoot(failRetry, { src: bad("  NT.relBusy = false;\n  if(!r || !r.ok) return;\n  try{ localStorage.setItem(NT_REL_KEY + user, APP_VERSION); }catch(_){}",
      "  NT.relBusy = false;\n  try{ localStorage.setItem(NT_REL_KEY + user, APP_VERSION); }catch(_){}\n  if(!r || !r.ok) return;") }), /표시를 적었다/);
    await throwsBy(() => withBoot(switchedOff, { src: mutate(APP_OFF, ' || !ntRelOn(APP_VERSION)) return;', ') return;') }), /스위치가 꺼진 판인데/);
    await throwsBy(() => withBoot(ensureOnce, { src: APP_OFF }), /만들지 않았다/);
    await throwsBy(() => withBoot(failRetry, { src: bad('const NT_REL_TRIES = 3;', 'const NT_REL_TRIES = 99;') }), /세 번 넘게/);
    await throwsBy(() => withBoot(ensureOnce, { src: bad('  if(r.created === true && user === NT.user) ntRecount();', '') }), /다시 세지 않았다/);
  });
  test('(M) 제목, 틀, 링크, 토스트를 깨면 (R) 이 잡는다', async () => {
    await throwsBy(() => withBoot(screen, { seed: { [MARK]: VER }, src: bad("  if(!ntKind(n).rel) return String((n && n.title) || '');", "  return String((n && n.title) || '');") }), /v판 첫 핵심 이름/);
    await throwsBy(() => withBoot(screen, { seed: { [MARK]: VER }, src: bad("K.frame === 'release' ? ntRelHtml(n, K) : ntMsgHtml(n, K)", 'ntMsgHtml(n, K)') }), /패치노트 목록|한 줄/);
    await throwsBy(() => withBoot(screen, { seed: { [MARK]: VER }, src: bad("else if(ev.target.closest('#nsPatch')) openPatch();", '') }), /패치노트 창을 열지 않았다/);
    await throwsBy(() => withBoot(screen, { seed: { [MARK]: VER }, src: bad("notes.keys.concat(notes.rest).map(li => li.outerHTML)", "notes.rest.concat(notes.keys).map(li => li.outerHTML)") }), /먼저가 아니다/);
    await throwsBy(() => withBoot(fallback, { seed: { [MARK]: VER }, src: bad("    : '<p class=\"patch-intro\">이 버전의 변경사항을 찾지 못했습니다.</p>';", "    : '';") }), /짧은 한 줄/);
    await throwsBy(() => withBoot(ensureOnce, { src: bad('did = one && !K.rel ? ntDid(one) : \'\';', 'did = one ? ntDid(one) : \'\';') }), /토스트/);
  });
}
