// 알림 종 호스트 계약(docs/NOTIFY-BELL.md 2~6절, 10절 "호스트" 줄, 구조 25).
//
// 이 파일이 지키는 것(정적, widget/NoticeRules.cs, widget/NoticeDb.cs, widget/ProjectCalendarDb.cs, widget/MainWindow.xaml.cs):
//   ① 종류: NoticeKind 여섯(새 버전 release 포함), DB 글자와 바꾸는 곳은 ToDb, FromDb 둘. 모르는 글자는 null(버리지 않는다, 2.3).
//   ② 참여자 비교(넣음, 뺌, 그대로), 고친 사람 제외, 끝난 일정 제외(저장 전과 뒤 둘 다), 한 번 저장에 한 사람 하나.
//   ③ 바뀐 칸은 날짜, 시각(종일 포함), 제목, 장소 넷뿐이다(메모, 결과, 반복만 바뀌면 없음). 표시 글자는 호스트가 만든다.
//   ④ 합치기: 같은 칸 두 번은 처음 값을 둔다, 되돌아오면 칸을 빼고 다 빠지면 줄을 지운다, 다른 사람은 외 n명, hist 20.
//   ⑤ 비활성 사용자 제외, 삭제가 안 읽은 변경을 대신한다(일정 전체 삭제만), 반복 회차(occ_date).
//   ⑥ 트랜잭션: 알림은 저장, 칸 고치기, 삭제의 커밋 바로 앞에서 같은 트랜잭션으로 쓴다(실패하면 저장도 되돌아간다).
//   ⑦ 전체 메시지: 관리자(edit_role admin, 활성)만, 요청마다 다시 판정. 받는 사람은 활성 사용자.
//   ⑧ 창: 알림 여덟(읽기, 읽음, 지우기, 새 버전 알림)은 메인 창 전용, 관리 창은 전체 메시지 둘만, 열람 창과 근태 창은 열 모두 없음.
//   ⑨ 알림 사건 표 DELETE 는 늘 notice_id 키 조건, 받음 표 DELETE 는 늘 세션 사람(user_id=@me) 조건이다. 수 100, 목록 30, 90일, 회신의 notified.
//   ⑯ 지우기(2026-12-09): noticeDelete 는 내 받음 줄 하나, noticeDeleteAll 은 내 받음 줄을 안 읽은 것까지 값 커서까지(커서 필수). 사건 행(cal_notice)은 지우지 않는다.
//   ⑪ noticeCount 의 top(가장 최근 안 읽은 받음). ⑫ 목록 값 커서(beforeAt, beforeId), 모두 읽음 upToAt, upToId, 없는 알림 kind gone.
//   ⑬ event 의 반복 규칙과 inCalendar. ⑭ 보낸 목록의 mine, 보내기 40초.
//   ⑮ 카드뷰(docs/NOTICE-DELIVERY.md 2, 3, 4, widget/CardWindows.cs): 공용 카드 틀을 미리알림과 알림 카드가 같이 쓴다,
//      noticeCard, noticeCardClose 는 메인 창 웹만, 단추가 부르는 JS 와 key 인코딩, 보기가 창을 앞으로, 공용 쌓기와 닫힘 뒤 재배치,
//      색 형식, 종료와 계정 전환에서 닫기.
//   (M) 변이: 위 계약을 하나씩 깨면 해당 검사가 실패한다.
// C# 규칙의 실제 동작(합치기 결과 글 등)은 이 파일 밖에서 확인했다(시험 러너는 dotnet 을 부르지 않는다).
import { test, assert, readText, extractCsMember, stripCsComments } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = {
  rules: readText(R('widget/NoticeRules.cs')),
  ndb: readText(R('widget/NoticeDb.cs')),
  pcdb: readText(R('widget/ProjectCalendarDb.cs')),
  main: readText(R('widget/MainWindow.xaml.cs')),
  host: readText(R('widget/NoticeHost.cs')),
  cards: readText(R('widget/CardWindows.cs')),
  rem: readText(R('widget/Reminders.cs')),
};
const code = (s) => stripCsComments(s);
const member = (s, sig) => extractCsMember(s, sig);
function mutate(text, find, repl) {
  const n = text.split(find).length - 1;
  assert.equal(n, 1, `변이 앵커가 ${n}번 나온다: ${find.slice(0, 80)}`);
  return text.replace(find, repl);
}
const NOTICE_CMDS = ['noticeCount', 'noticeList', 'noticeGet', 'noticeRead', 'noticeReadAll', 'noticeDelete', 'noticeDeleteAll', 'noticeReleaseEnsure', 'broadcastSend', 'broadcastList'];
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(code(cs));
  assert.ok(m, `${name} 목록을 찾지 못했다`);
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}

const checks = {
  //  ① 종류
  kinds(rules) {
    const c = code(rules);
    assert.match(c, /internal enum NoticeKind \{ PeAdded, PeRemoved, PeChanged, PeDeleted, Broadcast, Release \}/, 'NoticeKind 가 여섯이 아니다');
    const to = member(rules, 'public static string ToDb(NoticeKind k)');
    for (const [k, v] of [['PeAdded', 'pe_added'], ['PeRemoved', 'pe_removed'], ['PeChanged', 'pe_changed'], ['PeDeleted', 'pe_deleted'], ['Broadcast', 'broadcast'], ['Release', 'release']]) {
      assert.ok(to.includes(`NoticeKind.${k} => "${v}"`), `ToDb 에 ${k} → ${v} 가 없다`);
    }
    const from = member(rules, 'public static NoticeKind? FromDb(string? s)');
    assert.match(from, /_ => null/, 'FromDb 가 모르는 글자를 null 로 돌려주지 않는다(2.3)');
    //  DB 글자는 이 두 함수에만
    const outside = c.replace(to, '').replace(from, '');
    assert.ok(!/"pe_(added|removed|changed|deleted)"/.test(outside), 'NoticeRules 에 ToDb, FromDb 밖의 종류 글자가 있다');
  },

  //  ② 받는 사람
  plan(rules) {
    const p = member(rules, 'public static NoticePlan Plan(');
    assert.match(p, /if \(Ended\(before, occDeleted, today\) && Ended\(after, occDeleted, today\)\) return p;/, '끝난 일정(저장 전과 뒤 둘 다)을 거르지 않는다');
    for (const [list, cond] of [['Deleted', /foreach \(int u in bm\) if \(u != actorId\) p\.Deleted\.Add\(u\);/],
      ['Added', /foreach \(int u in am\) if \(u != actorId && !bm\.Contains\(u\)\) p\.Added\.Add\(u\);/],
      ['Removed', /foreach \(int u in bm\) if \(u != actorId && !am\.Contains\(u\)\) p\.Removed\.Add\(u\);/],
      ['Changed', /foreach \(int u in am\) if \(u != actorId && bm\.Contains\(u\)\) p\.Changed\.Add\(u\);/]]) {
      assert.match(p, cond, `${list} 가 참여자 비교 규칙(고친 사람 빼기 포함)이 아니다`);
    }
    assert.match(p, /if \(p\.Changes\.Count > 0\)\s*foreach \(int u in am\)/, '바뀐 칸이 없어도 변경 알림을 만든다');
    assert.match(p, /return p;\s*\}\s*if \(after\.Deleted\) return p;/, '삭제 경로가 다른 알림과 섞인다(한 번 저장에 하나)');
    const e = member(rules, 'public static bool Ended(');
    assert.match(e, /if \(occ != null\) last = occ;\s*else if \(e\.RecurFreq != null\) return false;/, '회차 날짜와 반복 전체 규칙이 아니다');
    assert.match(e, /return D\(last\) < today\.Date;/, '끝남이 "오늘보다 앞" 이 아니다');
  },

  //  ③ 바뀐 칸과 글
  diff(rules) {
    const d = member(rules, 'public static List<NoticeChange> Diff(');
    const fs = [...d.matchAll(/F = "(\w+)"/g)].map((m) => m[1]);
    assert.deepStrictEqual(fs, ['date', 'time', 'title', 'place'], '비교 칸이 날짜, 시각, 제목, 장소 넷이 아니다');
    assert.ok(!/Memo|Result|RecurFreq/.test(d), '메모, 결과, 반복을 비교한다(알리지 않는 칸)');
    assert.match(d, /\(a\.StartTime \?\? ""\) \+ "\|" \+ \(a\.EndTime \?\? ""\)/, '시각 비교가 시작과 끝(종일 포함)이 아니다');
    assert.match(code(rules), /TimeRange\(string\? st, string\? et\) => st == null \? "종일"/, '종일 글이 없다');
    assert.match(code(rules), /Place\(string loc\) => loc\.Length == 0 \? "없음"/, '빈 장소 글이 "없음" 이 아니다');
    assert.match(code(rules), /Dow = \{ "일", "월", "화", "수", "목", "금", "토" \}/, '요일 글이 없다');
    assert.match(member(rules, 'public static string RepeatName('), /"매주 " \+ Dow\[[^\]]+\] \+ "요일"[\s\S]*"매월 " \+ D\(start\)\.Day/, '반복 이름이 웹과 같은 글(매주 X요일, 매월 N일)이 아니다');
    assert.match(member(rules, 'public static JsonObject Snap('), /\["title"\][\s\S]*\["date"\][\s\S]*\["allDay"\][\s\S]*\["place"\][\s\S]*\["occDate"\] = occ[\s\S]*\["repeatName"\]/, 'snap 에 2.2 의 키가 없다');
    assert.match(code(rules), /public const int DetailVersion = 1;/, 'detail 형식 판이 1 이 아니다');
  },

  //  ④ 합치기
  merge(rules) {
    const m = member(rules, 'public static MergeResult Merge(');
    assert.match(m, /if \(merged\.TryGetValue\(c\.F, out var m\)\) \{ m\.To = c\.To; m\.RawTo = c\.RawTo; \}/, '같은 칸 두 번이 처음 값을 두고 최신 값으로 바꾸지 않는다');
    assert.ok(!/m\.From = c\.From/.test(m), '합칠 때 처음 값을 덮는다');
    assert.match(m, /!string\.Equals\(m\.RawFrom, m\.RawTo, StringComparison\.Ordinal\)\) list\.Add\(m\)/, '되돌아온 칸을 빼지 않는다');
    assert.match(m, /if \(list\.Count == 0\) return new MergeResult \{ Detail = null \};/, '다 되돌아오면 줄을 지우지 않는다');
    assert.match(m, /while \(hist\.Count > HistMax\) hist\.RemoveAt\(0\);/, 'hist 를 앞에서 버리지 않는다');
    assert.match(code(rules), /public const int HistMax = 20;/, 'hist 상한이 20 이 아니다');
    assert.match(m, /ActorExtra = Math\.Max\(0, ids\.Count - 1\)/, '외 n명이 다른 고친 사람 수가 아니다');
    assert.match(m, /\["n"\] = count \+ 1/, '합친 횟수를 세지 않는다');
  },

  //  ⑤ DB 쪽 규칙(NoticeDb.cs)
  apply(ndb) {
    const a = member(ndb, 'private static async Task<int> NoticeApplyAsync(');
    assert.ok(!/\bcatch\b/.test(a), 'NoticeApplyAsync 가 예외를 삼킨다(알림이 실패하면 저장도 되돌아가야 한다)');
    assert.match(a, /NoticeRules\.Plan\(b, a, occDeleted, me\.UserId, DateTime\.Now\.Date\)/, '받는 사람 계획이 고친 사람과 오늘을 넘기지 않는다');
    for (const l of ['Added', 'Removed', 'Changed', 'Deleted']) assert.ok(a.includes(`plan.${l}.RemoveAll(u => !active.Contains(u));`), `${l} 에서 비활성 사용자를 빼지 않는다`);
    assert.match(member(ndb, 'private static async Task<HashSet<int>> ActiveUsersAsync('), /WHERE is_active = 1 AND user_id IN/, '활성 사용자 판정이 is_active = 1 이 아니다');
    assert.match(a, /if \(occDeleted == null\) await DropUnreadChangedAsync\(conn, tx, after\.EventId, plan\.Deleted, ct\);\s*n \+= await InsertNoticeAsync\(conn, tx, NoticeKind\.PeDeleted/,
      '일정 전체 삭제가 안 읽은 변경 줄을 대신하지 않는다(또는 이 날짜만 삭제도 지운다)');
    assert.match(a, /NoticeKind\.PeDeleted, me\.UserId, "pevent", after\.EventId, occDeleted,/, '삭제 알림에 회차 날짜(occ_date)를 넣지 않는다');
    const drop = member(ndb, 'private static async Task DropUnreadChangedAsync(');
    assert.match(drop, /n\.kind='pe_changed'[\s\S]*r\.read_at IS NULL/, '지우는 대상이 안 읽은 변경 줄이 아니다');
    const up = member(ndb, 'private static async Task<bool> UpsertChangedAsync(');
    assert.match(up, /r\.user_id=@u AND r\.read_at IS NULL AND n\.kind='pe_changed' AND n\.target_type='pevent' AND n\.target_id=@e/, '합칠 줄이 그 사람의 안 읽은 같은 일정 변경 줄이 아니다');
    assert.match(up, /FOR UPDATE/, '합칠 줄을 잠그지 않는다');
    assert.match(up, /if \(m\.Detail == null\)\s*\{\s*await Exec\(conn, tx, "DELETE FROM cal_notice WHERE notice_id=@n AND kind='pe_changed'"/, '다 되돌아온 줄을 지우지 않는다');
    assert.match(up, /UPDATE cal_notice_recv SET created_at=@now WHERE user_id=@u AND notice_id=@n/, '합칠 때 받은 시각을 올리지 않는다');
  },

  //  ⑥ 같은 트랜잭션, 커밋 바로 앞
  tx(pcdb) {
    const bodies = [['SaveAsync', 'private async Task<object> SaveAsync(', 2], ['PatchAsync', 'private async Task<object> PatchAsync(', 1], ['DeleteAsync', 'private async Task<object> DeleteAsync(', 2]];
    for (const [name, sig, want] of bodies) {
      const b = member(pcdb, sig);
      const commits = (b.match(/await CommitWithGateAsync\(conn, tx, ct\);/g) || []).length;
      const paired = (b.match(/= await NoticeApplyAsync\(conn, tx, me, proj, [^;]+\);[^\n]*\n\s*await CommitWithGateAsync\(conn, tx, ct\);/g) || []).length;
      assert.strictEqual(commits, want, `${name} 의 커밋 수가 ${want} 가 아니다`);
      assert.strictEqual(paired, want, `${name} 의 커밋 ${want} 곳 바로 앞에서 알림을 쓰지 않는다(같은 트랜잭션)`);
    }
    assert.match(code(pcdb), /SaveData\(Ev e, bool replayed, int notified = 0\)[\s\S]*?\["notified"\] = notified/, '저장 회신에 notified 가 없다');
    assert.match(code(pcdb), /DeleteData\(Ev e, bool replayed, int notified = 0\)[\s\S]*?\["notified"\] = notified/, '삭제 회신에 notified 가 없다');
    assert.match(member(pcdb, 'private async Task<object> DeleteAsync('), /NoticeApplyAsync\(conn, tx, me, proj, cur, kept, occDate, now, ct\)/, '이 날짜만 삭제가 회차 날짜를 넘기지 않는다');
  },

  //  ⑦ 전체 메시지
  broadcast(ndb) {
    const adm = member(ndb, 'private static async Task<Me> AdminIdentityAsync(');
    assert.match(adm, /await IdentityAsync\(conn, tx, loginId, ct\)/, '관리자 판정이 활성 사용자 신원부터 보지 않는다');
    assert.match(adm, /if \(!string\.Equals\(role, "admin", StringComparison\.Ordinal\)\) throw new PcFail\(Kind\.Forbidden, MsgAdminOnly\);/, '관리자가 아니면 거절하지 않는다');
    const send = member(ndb, 'private async Task<Dictionary<string, object?>> BroadcastSendAsync(');
    const iAdm = send.indexOf('AdminIdentityAsync('), iIns = send.indexOf('InsertNoticeRowAsync(');
    assert.ok(iAdm > 0 && iIns > iAdm, '전체 메시지가 관리자 판정 전에 쓴다');
    assert.match(send, /FROM app_user WHERE is_active = 1 AND user_id <> @me/, '받는 사람이 활성 사용자(보낸 사람 빼고)가 아니다');
    assert.match(send, /CommitWithGateAsync\(conn, tx, ct\)/, '전체 메시지가 관문 커밋을 거치지 않는다');
    assert.match(member(ndb, 'private async Task<Dictionary<string, object?>> BroadcastListAsync('), /await AdminIdentityAsync\(conn, null, login, ct\);/, '보낸 목록이 관리자만이 아니다');
  },

  //  ⑧ 창
  windows(main) {
    for (const set of ['PeerWinCommands', 'AttendWinCommands']) {
      const s = hostSet(main, set);
      assert.deepStrictEqual(NOTICE_CMDS.filter((c) => s.includes(c)), [], `${set} 에 알림 명령이 있다`);
    }
    const a = hostSet(main, 'AdminWinCommands');
    assert.deepStrictEqual(NOTICE_CMDS.filter((c) => a.includes(c)), ['broadcastSend', 'broadcastList'], '관리 창 허용이 전체 메시지 둘이 아니다');
    const c = code(main);
    const m = /((?:\s*case "(?:notice\w+|broadcast\w+)":)+)\s*_ = RunNoticeAsync\(cmd, GetStr\(doc, "reqId"\), raw\);/.exec(c);
    assert.ok(m, '메인 창 스위치가 알림 명령을 RunNoticeAsync 로 보내지 않는다');
    assert.deepStrictEqual([...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]).sort(), [...NOTICE_CMDS].sort(), '스위치의 알림 명령이 열이 아니다');
  },

  //  ⑨ 키 조건 DELETE, 상한
  sql(ndb) {
    const c = code(ndb);
    const dels = [...c.matchAll(/DELETE FROM (\w+)([^"]*)"/g)];
    assert.ok(dels.length >= 2, 'DELETE 문을 찾지 못했다');
    for (const d of dels) {
      //  받음 표는 내 목록 지우기뿐이고 늘 세션 사람 조건이다(⑯)
      if (d[1] === 'cal_notice_recv') { assert.match(d[2], /^ WHERE user_id=@me (AND |$)/, `받음 줄 DELETE 에 세션 사람 조건이 없다: ${d[0]}`); continue; }
      assert.strictEqual(d[1], 'cal_notice', `알림 표 밖을 지운다: ${d[1]}`);
      assert.match(d[2], /WHERE notice_id/, `DELETE 에 notice_id 키 조건이 없다: ${d[0]}`);
    }
    for (const u of c.matchAll(/UPDATE (cal_notice\w*) SET [^"]*"(?:[^;]*?)/g)) assert.match(u[0], /WHERE/, `UPDATE 에 WHERE 가 없다: ${u[0]}`);
    assert.match(c, /public const int ListPage = 30;/, '목록이 30건씩이 아니다');
    assert.match(c, /public const int CountMax = 100;/, '수를 100 까지 세지 않는다');
    assert.match(c, /public const int WindowDays = 90;/, '보관 화면이 90일이 아니다');
    const get = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeGetAsync(');
    assert.match(get, /e\.event_id=@e AND e\.is_deleted=0/, 'noticeGet 이 지운 일정을 event 로 준다');
    assert.match(get, /ReadableProjectsAsync\(conn, tx, me\.UserId,/, 'noticeGet 이 과제 캘린더 읽기 판정을 쓰지 않는다');
    assert.match(get, /UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND notice_id=@n AND read_at IS NULL/, 'noticeGet 이 읽음을 적지 않는다');
  },

  //  ⑪ noticeCount 의 top: 수가 그대로여도 바뀐 것을 웹이 안다(일정 삭제가 안 읽은 변경을 대신하는 한 트랜잭션)
  countTop(ndb) {
    const c = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeCountAsync(');
    assert.match(c, /"SELECT r\.notice_id, r\.created_at FROM cal_notice_recv r WHERE r\.user_id=@me AND r\.read_at IS NULL AND r\.created_at >= @since " \+\s*"ORDER BY r\.created_at DESC, r\.notice_id DESC LIMIT 1"/,
      'top 이 90일 안의 가장 최근 안 읽은 받음(받은 시각, 같으면 번호)이 아니다');
    assert.match(c, /\["id"\] = Convert\.ToInt64\(rd\["notice_id"\][\s\S]*\["at"\] = Iso\(\(DateTime\)rd\["created_at"\]\)/, 'top 에 id 와 받은 시각이 없다');
    assert.match(c, /return new Dictionary<string, object\?> \{ \["unread"\] = n, \["top"\] = top \};/, 'noticeCount 회신에 top 이 없다(수만으로는 바뀐 것을 모른다)');
  },

  //  ⑫ 목록 커서는 값(받은 시각, id), 모두 읽음은 웹이 읽어 둔 곳까지, 없는 알림은 kind gone
  cursor(ndb) {
    const l = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeListAsync(');
    assert.match(l, /var cur = OptCursor\(q, "beforeAt", "beforeId"\);/, '목록이 커서를 값(beforeAt, beforeId)으로 받지 않는다');
    assert.match(l, /object\? cursorAt = cur\?\.At;\s*if \(before != null && cur == null\)/, '값 커서가 있어도 서버가 커서 줄을 id 로 다시 찾는다(그 줄이 합쳐지거나 지워지면 끊긴다)');
    assert.match(l, /AND \(r\.created_at < @ca OR \(r\.created_at = @ca AND r\.notice_id < @b\)\)/, '이어 읽기 조건이 (받은 시각, 번호) 순서가 아니다');
    const oc = member(ndb, 'private static (string At, long Id)? OptCursor(');
    assert.match(oc, /if \(!hasAt && id == null\) return null;/, '커서가 없을 때 null 이 아니다');
    assert.match(oc, /throw new PcFail\(Kind\.Invalid,/, '반쪽 커서를 거절하지 않는다');
    const ra = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeReadAllAsync(');
    assert.match(ra, /var upTo = OptCursor\(q, "upToAt", "upToId"\);/, '모두 읽음이 upToAt, upToId 를 받지 않는다');
    assert.match(ra, /AND \(created_at < @ua OR \(created_at = @ua AND notice_id <= @ui\)\)/, '모두 읽음이 웹이 읽어 둔 곳 뒤의 알림(아직 못 본 것)까지 읽음으로 한다');
    assert.match(ra, /upTo == null\s*\? await Exec\(conn, tx, "UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND read_at IS NULL", ct,/, '인자가 없을 때의 옛 동작(전부)이 없다');
    assert.match(code(ndb), /"noticeReadAll" => await NoticeReadAllAsync\(q, ct\)/, 'noticeReadAll 이 인자를 넘기지 않는다');
    const get = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeGetAsync(');
    assert.match(get, /if \(row == null\) throw new PcFail\(KindNoticeGone, MsgNoticeGone\);/, '없는 알림을 kind gone 으로 알리지 않는다(웹이 그 줄을 빼지 못한다)');
    assert.match(code(ndb), /internal const string KindNoticeGone = "gone";/);
  },

  //  ⑬ [이 일정 달력에서 찾기]: 반복 규칙을 싣고(웹이 오늘 이후 첫 회차를 고른다), 달력 목록에 있는 과제인지(inCalendar)
  goEvent(ndb) {
    const d = member(ndb, 'private static Dictionary<string, object?> NoticeEventDto(');
    for (const k of ['"recurFreq"] = e.F.RecurFreq', '"recurExcept"] = e.Except', '"seriesStart"] = e.F.StartDate', '"seriesEnd"] = e.F.EndDate', '"inCalendar"] = inCalendar']) {
      assert.ok(d.includes('[' + k), `event 에 ${k.split('"')[1]} 가 없다(반복 일정 전체 알림이 첫 회차로 간다, 또는 닿지 않는 과제에 단추)`);
    }
    const get = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeGetAsync(');
    assert.match(get, /bool inCal = p\.Mine;\s*if \(!inCal && p\.Active\)/, 'inCalendar 가 "내 과제, 또는 숨기지 않은 관심 과제" 가 아니다');
    assert.match(get, /SELECT COUNT\(\*\) FROM cal_project_watch WHERE user_id=@me AND project_id=@p/, 'inCalendar 가 관심 과제 목록을 보지 않는다');
    assert.match(get, /NoticeEventDto\(e, p, occ\.Length > 0 \? occ : null, me\.UserId, inCal\)/);
  },

  //  ⑯ 지우기: 내 목록에서만(세션 사람의 받음 줄). 사건 행과 다른 받는 사람의 줄은 그대로, 두 번 눌러도 같다
  del(ndb) {
    const c = code(ndb);
    assert.match(c, /"noticeDelete" => await NoticeDeleteAsync\(q, ct\),/, 'noticeDelete 가 배선되지 않았다');
    assert.match(c, /"noticeDeleteAll" => await NoticeDeleteAllAsync\(q, ct\),/, 'noticeDeleteAll 이 배선되지 않았다');
    const w = member(ndb, 'private async Task<int> NoticeWriteAsync(');
    assert.match(w, /string login = SessionLoginId\(\);[\s\S]*var me = await IdentityAsync\(conn, tx, login, ct\);[\s\S]*await CommitWithGateAsync\(conn, tx, ct\);/, '쓰기가 세션 사람 신원과 관문 커밋을 거치지 않는다');
    const d = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeDeleteAsync(');
    assert.match(d, /long id = OptNoticeId\(q, "id"\) \?\? throw new PcFail\(Kind\.Invalid,/, '알림 번호 없이 지운다');
    assert.match(d, /await NoticeWriteAsync\(async \(conn, tx, me, now\) =>\s*await Exec\(conn, tx, "DELETE FROM cal_notice_recv WHERE user_id=@me AND notice_id=@n", ct,\s*P\("@me", me\.UserId\), P\("@n", id\)\), ct\);/,
      '지우기가 세션 사람의 그 받음 줄 하나가 아니다');
    const r = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeDeleteAllAsync(');
    assert.match(r, /var upTo = OptCursor\(q, "upToAt", "upToId"\) \?\? throw new PcFail\(Kind\.Invalid,/, '모두 지우기가 커서 없이도 지운다(화면을 읽은 뒤에 온 줄까지)');
    assert.match(r, /"DELETE FROM cal_notice_recv WHERE user_id=@me " \+\s*"AND \(created_at < @ua OR \(created_at = @ua AND notice_id <= @ui\)\)", ct,\s*P\("@me", me\.UserId\), P\("@ua", upTo\.At\), P\("@ui", upTo\.Id\)\)/,
      '모두 지우기가 세션 사람의 줄을 안 읽은 것까지 커서까지만 지우지 않는다');
    assert.ok(!/read_at/.test(code(r)), '모두 지우기가 읽음 여부로 거른다(안 읽은 알림이 남는다)');
    for (const [name, b] of [['noticeDelete', d], ['noticeDeleteAll', r]]) {
      assert.ok(!/cal_notice(?!_recv)\b/.test(code(b)), `${name} 가 사건 행(cal_notice)을 건드린다(다른 받는 사람과 전체 메시지 원본이 사라진다)`);
      assert.match(b, /return new Dictionary<string, object\?> \{ \["n"\] = n(, \["ids"\] = ids)? \};/, `${name} 회신에 지운 수(n)가 없다`);
    }
    //  모두 지우기는 지운 번호(ids)를 돌려준다. 같은 조건을 지우기 전에 잠그는 읽기로 모은다(웹은 그 번호의 줄만 뺀다. 웹의 받은 시각은 낡을 수 있다)
    const rc = code(r), sel = rc.indexOf('"SELECT notice_id FROM cal_notice_recv WHERE user_id=@me AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui)) FOR UPDATE"');
    assert.ok(sel >= 0 && sel < rc.indexOf('DELETE FROM cal_notice_recv'), '모두 지우기가 지울 번호를 같은 조건의 잠그는 읽기로 먼저 모으지 않는다');
    assert.match(r, /return new Dictionary<string, object\?> \{ \["n"\] = n, \["ids"\] = ids \};/, '모두 지우기 회신에 지운 번호(ids)가 없다');
    //  목록 첫 쪽은 거르기와 상관없는 가장 최근 받음(newest)을 싣는다([모두 지우기]의 커서)
    const l = member(ndb, 'private async Task<Dictionary<string, object?>> NoticeListAsync(');
    assert.match(l, /const string newestSql = "SELECT r\.notice_id, r\.created_at FROM cal_notice_recv r WHERE r\.user_id=@me AND r\.created_at >= @since " \+\s*"ORDER BY r\.created_at DESC, r\.notice_id DESC LIMIT 1";/,
      '목록의 newest 가 거르기 없이 고른 가장 최근 받음(받은 시각, 같으면 번호)이 아니다');
    assert.match(l, /\["newest"\] = newest \};/, '목록 첫 쪽 회신에 newest 가 없다');
  },

  //  ⑭ 전체 메시지: 보낸 목록에 mine(이 관리자가 보낸 것), 보내기는 더 긴 시간
  broadcastRetry(ndb) {
    const bl = member(ndb, 'private async Task<Dictionary<string, object?>> BroadcastListAsync(');
    assert.match(bl, /var me = await AdminIdentityAsync\(conn, null, login, ct\);/);
    assert.match(bl, /\["mine"\] = Convert\.ToInt32\(rd\["actor_user_id"\], CultureInfo\.InvariantCulture\) == me\.UserId/, '보낸 목록에 mine 이 없다(시간 초과 뒤 이미 보냈는지 볼 수 없다)');
    assert.match(code(ndb), /TimeSpan\.FromSeconds\(cmd == "broadcastSend" \? 40 : 20\)/, '전체 메시지 보내기의 시간이 다른 명령과 같다');
  },
};

test('알림① 종류: NoticeKind 여섯, ToDb, FromDb 한 곳, 모르는 글자는 null', () => checks.kinds(src.rules));
test('알림② 받는 사람: 넣음, 뺌, 그대로, 고친 사람 제외, 끝난 일정 제외, 한 번 저장에 하나', () => checks.plan(src.rules));
test('알림③ 바뀐 칸은 날짜, 시각, 제목, 장소 넷(메모만 바뀌면 없음), 글은 호스트가 만든다', () => checks.diff(src.rules));
test('알림④ 합치기: 처음 값 유지, 되돌아오면 지움, 외 n명, hist 20', () => checks.merge(src.rules));
test('알림⑤ 비활성 제외, 삭제가 안 읽은 변경을 대신함, 회차 날짜', () => checks.apply(src.ndb));
test('알림⑥ 저장, 칸 고치기, 삭제의 커밋 바로 앞에서 같은 트랜잭션으로 쓴다, 회신 notified', () => checks.tx(src.pcdb));
test('알림⑦ 전체 메시지는 관리자만, 받는 사람은 활성 사용자', () => checks.broadcast(src.ndb));
test('알림⑧ 창: 메인 창 열, 관리 창 둘, 열람 창과 근태 창 없음', () => checks.windows(src.main));
test('알림⑨ 사건 표 DELETE 는 notice_id 키 조건, 받음 표 DELETE 는 세션 사람 조건, 30, 100, 90일, noticeGet 판정', () => checks.sql(src.ndb));
test('알림⑯ 지우기: noticeDelete 는 내 받음 줄 하나, noticeDeleteAll 은 내 줄을 안 읽은 것까지 값 커서까지(필수), 사건 행은 그대로, 회신 n', () => checks.del(src.ndb));
test('알림⑪ noticeCount 의 top: 가장 최근 안 읽은 받음 { id, at }(수가 그대로인 대신하기를 웹이 안다)', () => checks.countTop(src.ndb));
test('알림⑫ 목록 커서는 값(beforeAt, beforeId), 모두 읽음은 upToAt, upToId 까지, 없는 알림은 kind gone', () => checks.cursor(src.ndb));
test('알림⑬ [이 일정 달력에서 찾기]: event 에 반복 규칙과 inCalendar(내 과제, 숨기지 않은 관심 과제)', () => checks.goEvent(src.ndb));
test('알림⑭ 전체 메시지: 보낸 목록의 mine, 보내기는 40초', () => checks.broadcastRetry(src.ndb));
test('알림⑩ 배선: NoticeHost 는 HandleNoticeAsync 결과를 그대로 회신한다', () => {
  const r = member(src.host, 'private async Task RunNoticeAsync(');
  assert.match(r, /await new ProjectCalendarDb\(_dataDir, Log\)\.HandleNoticeAsync\(cmd, raw\)/, 'RunNoticeAsync 가 HandleNoticeAsync 를 부르지 않는다');
  assert.match(r, /ReplyOnUi\(reqId, r\);/, 'RunNoticeAsync 가 회신하지 않는다');
});

/* ══ (M) 변이 ══════════════════════════════════════════════════════════ */
const throwsBy = (fn, re) => assert.throws(fn, re);
test('변이N1: 넣을 때 고친 사람을 빼지 않으면 ② 가 실패한다', () => throwsBy(() => checks.plan(mutate(src.rules,
  'foreach (int u in am) if (u != actorId && !bm.Contains(u)) p.Added.Add(u);', 'foreach (int u in am) if (!bm.Contains(u)) p.Added.Add(u);')), /Added/));
test('변이N2: 끝난 일정 거르기를 지우면 ② 가 실패한다', () => throwsBy(() => checks.plan(mutate(src.rules,
  'if (Ended(before, occDeleted, today) && Ended(after, occDeleted, today)) return p;', '')), /끝난 일정/));
test('변이N3: 메모를 비교하면 ③ 이 실패한다', () => throwsBy(() => checks.diff(mutate(src.rules,
  '            return l;\n        }\n\n        // ── 누가 받나', '            if (a.Memo != b.Memo) l.Add(new NoticeChange { F = "memo" });\n            return l;\n        }\n\n        // ── 누가 받나')), /넷이 아니다|메모/));
test('변이N4: 합칠 때 처음 값을 덮으면 ④ 가 실패한다', () => throwsBy(() => checks.merge(mutate(src.rules,
  '{ m.To = c.To; m.RawTo = c.RawTo; }', '{ m.From = c.From; m.To = c.To; m.RawTo = c.RawTo; }')), /처음 값/));
test('변이N5: hist 상한을 200 으로 늘리면 ④ 가 실패한다', () => throwsBy(() => checks.merge(mutate(src.rules,
  'public const int HistMax = 20;', 'public const int HistMax = 200;')), /20/));
test('변이N6: 비활성 사용자를 거르지 않으면 ⑤ 가 실패한다', () => throwsBy(() => checks.apply(mutate(src.ndb,
  'plan.Changed.RemoveAll(u => !active.Contains(u));', '')), /비활성/));
test('변이N7: 이 날짜만 삭제도 변경 줄을 지우면 ⑤ 가 실패한다', () => throwsBy(() => checks.apply(mutate(src.ndb,
  'if (occDeleted == null) await DropUnreadChangedAsync(', 'await DropUnreadChangedAsync(')), /대신하지 않는다/));
test('변이N8: 알림 쓰기를 커밋 뒤로 옮기면 ⑥ 이 실패한다', () => throwsBy(() => checks.tx(mutate(src.pcdb,
  '                int notified = await NoticeApplyAsync(conn, tx, me, proj, cur, after, null, now, ct);   // 알림(구조 25), 커밋 앞\n                await CommitWithGateAsync(conn, tx, ct);',
  '                await CommitWithGateAsync(conn, tx, ct);\n                int notified = await NoticeApplyAsync(conn, tx, me, proj, cur, after, null, now, ct);')), /같은 트랜잭션/));
test('변이N9: 알림 실패를 삼키면 ⑤ 가 실패한다', () => throwsBy(() => checks.apply(mutate(src.ndb,
  '            if (plan.Empty) return 0;', '            if (plan.Empty) return 0;\n            try { } catch { return 0; }')), /삼킨다/));
test('변이N10: 관리자 판정을 빼면 ⑦ 이 실패한다', () => throwsBy(() => checks.broadcast(mutate(src.ndb,
  'var me = await AdminIdentityAsync(conn, tx, login, ct);', 'var me = await IdentityAsync(conn, tx, login, ct);')), /관리자 판정/));
test('변이N11: 열람 창에 noticeCount 를 넣으면 ⑧ 이 실패한다', () => throwsBy(() => checks.windows(mutate(src.main,
  '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "noticeCount",')), /PeerWinCommands/));
test('변이N12: 키 조건 없는 DELETE 를 넣으면 ⑨ 가 실패한다', () => throwsBy(() => checks.sql(mutate(src.ndb,
  '"DELETE FROM cal_notice WHERE notice_id=@n AND kind=\'pe_changed\'"', '"DELETE FROM cal_notice WHERE kind=\'pe_changed\'"')), /키 조건/));
test('변이N13: 모르는 종류를 예외로 던지면 ① 이 실패한다', () => throwsBy(() => checks.kinds(mutate(src.rules,
  '"broadcast" => NoticeKind.Broadcast,\n            _ => null,', '"broadcast" => NoticeKind.Broadcast,\n            _ => throw new InvalidOperationException(),')), /null/));
test('변이N14: noticeCount 회신에서 top 을 빼면 ⑪ 이 실패한다', () => throwsBy(() => checks.countTop(mutate(src.ndb,
  '{ ["unread"] = n, ["top"] = top }', '{ ["unread"] = n }')), /top 이 없다/));
test('변이N15: top 을 가장 큰 번호로 고르면(받은 시각 순서가 아님) ⑪ 이 실패한다', () => throwsBy(() => checks.countTop(mutate(src.ndb,
  '"ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1", conn))', '"ORDER BY r.notice_id DESC LIMIT 1", conn))')), /가장 최근 안 읽은 받음/));
test('변이N16: 값 커서가 있어도 커서 줄을 id 로 다시 찾으면 ⑫ 가 실패한다', () => throwsBy(() => checks.cursor(mutate(src.ndb,
  'if (before != null && cur == null)', 'if (before != null)')), /다시 찾는다/));
test('변이N17: 모두 읽음이 upTo 를 무시하면 ⑫ 가 실패한다', () => throwsBy(() => checks.cursor(mutate(src.ndb,
  '"UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND read_at IS NULL " +\n                    "AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui))"', '"UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND read_at IS NULL " +\n                    ""')), /아직 못 본 것/));
test('변이N18: 없는 알림을 invalid 로 돌려주면 ⑫ 가 실패한다', () => throwsBy(() => checks.cursor(mutate(src.ndb,
  'throw new PcFail(KindNoticeGone, MsgNoticeGone);', 'throw new PcFail(Kind.Invalid, MsgNoticeGone);')), /kind gone/));
test('변이N19: 반복 규칙을 싣지 않거나 inCalendar 를 늘 참으로 두면 ⑬ 이 실패한다', () => {
  throwsBy(() => checks.goEvent(mutate(src.ndb, '                ["seriesStart"] = e.F.StartDate,\n', '')), /seriesStart/);
  throwsBy(() => checks.goEvent(mutate(src.ndb, 'bool inCal = p.Mine;', 'bool inCal = true;')), /내 과제, 또는 숨기지 않은 관심 과제/);
});
test('변이N21: 지우기에서 세션 사람 조건을 빼면 ⑯ 과 ⑨ 가 실패한다', () => {
  const bad = mutate(src.ndb, '"DELETE FROM cal_notice_recv WHERE user_id=@me AND notice_id=@n"', '"DELETE FROM cal_notice_recv WHERE notice_id=@n"');
  throwsBy(() => checks.del(bad), /세션 사람의 그 받음 줄/);
  throwsBy(() => checks.sql(bad), /세션 사람 조건/);
});
test('변이N22: 지우기가 사건 행을 지우면 ⑯ 이 실패한다', () => throwsBy(() => checks.del(mutate(src.ndb,
  '"DELETE FROM cal_notice_recv WHERE user_id=@me AND notice_id=@n"', '"DELETE FROM cal_notice WHERE notice_id=@n"')), /받음 줄 하나|사건 행/));
test('변이N23: 모두 지우기가 읽은 줄만 지우거나 세션 사람 조건을 빼면 ⑯ 이 실패한다', () => {
  throwsBy(() => checks.del(mutate(src.ndb, '"DELETE FROM cal_notice_recv WHERE user_id=@me " +', '"DELETE FROM cal_notice_recv WHERE user_id=@me AND read_at IS NOT NULL " +')), /안 읽은 것까지 커서까지/);
  throwsBy(() => checks.del(mutate(src.ndb, '"DELETE FROM cal_notice_recv WHERE user_id=@me " +', '"DELETE FROM cal_notice_recv WHERE 1=1 " +')), /안 읽은 것까지 커서까지/);
});
test('변이N24: 모두 지우기의 커서를 빼거나 없어도 지우면 ⑯ 이 실패한다', () => {
  throwsBy(() => checks.del(mutate(src.ndb, 'WHERE user_id=@me " +\n                    "AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui))", ct,', 'WHERE user_id=@me " +\n                    "", ct,')), /커서까지/);
  throwsBy(() => checks.del(mutate(src.ndb, 'var upTo = OptCursor(q, "upToAt", "upToId") ?? throw new PcFail(Kind.Invalid, "지울 범위가 없습니다.");',
    'var upTo = OptCursor(q, "upToAt", "upToId") ?? ("9999-12-31 00:00:00.000", long.MaxValue);')), /커서 없이/);
});
test('변이N26: 모두 지우기가 지운 번호를 돌려주지 않거나 newest 가 거르기를 따르면 ⑯ 이 실패한다', () => {
  throwsBy(() => checks.del(mutate(src.ndb, 'return new Dictionary<string, object?> { ["n"] = n, ["ids"] = ids };', 'return new Dictionary<string, object?> { ["n"] = n };')), /ids/);
  throwsBy(() => checks.del(mutate(src.ndb, 'AND notice_id <= @ui)) FOR UPDATE"', 'AND notice_id <= @ui))"')), /잠그는 읽기/);
  throwsBy(() => checks.del(mutate(src.ndb, 'WHERE r.user_id=@me AND r.created_at >= @since " +\n                "ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1";', 'WHERE r.user_id=@me AND r.read_at IS NULL AND r.created_at >= @since " +\n                "ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1";')), /newest/);
});
test('변이N25: 지우기 명령을 열람 창이나 관리 창에 넣거나 메인 창 스위치에서 빼면 ⑧ 이 실패한다', () => {
  throwsBy(() => checks.windows(mutate(src.main, '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "noticeDelete",')), /PeerWinCommands/);
  throwsBy(() => checks.windows(mutate(src.main, '"broadcastSend", "broadcastList",   ', '"broadcastSend", "broadcastList", "noticeDeleteAll",   ')), /관리 창 허용/);
  throwsBy(() => checks.windows(mutate(src.main, '                    case "noticeDeleteAll":\r\r\n', '')), /열이 아니다/);
});
test('변이N20: 보낸 목록에서 mine 을 빼면 ⑭ 가 실패한다', () => throwsBy(() => checks.broadcastRetry(mutate(src.ndb,
  '                    ["mine"] = Convert.ToInt32(rd["actor_user_id"], CultureInfo.InvariantCulture) == me.UserId,\n', '')), /mine 이 없다/));

/* ══ ⑮ 카드뷰(docs/NOTICE-DELIVERY.md 2, 3, 4) ═══════════════════════════════ */
const cardChecks = {
  //  공용 틀: 창 성질, 모양, 깜빡임, 팔레트는 CardWindowBase 한 곳. 미리알림과 알림 카드가 둘 다 그것을 잇는다.
  frame(cards, rem) {
    const base = member(cards, 'internal abstract class CardWindowBase : Window');
    for (const k of ['Topmost = true; ShowInTaskbar = true; ShowActivated = false;', 'CornerRadius = new CornerRadius(12)',
      'Effect = new DropShadowEffect', 'FlashWindowEx(ref fi);', 'Width = CardWidth;', 'x.MouseLeftButtonUp += (_, _) => OnCloseClick();',
      'internal static RemTheme Palette(string theme)']) {
      assert.ok(base.includes(k), `공용 틀(CardWindowBase)에 ${k} 가 없다`);
    }
    assert.match(code(cards), /public const double CardWidth = 300;/, '카드 폭이 300 이 아니다');
    assert.match(code(rem), /internal sealed class ReminderWindow : CardWindowBase\b/, '미리알림 카드가 공용 틀을 잇지 않는다');
    assert.match(code(cards), /internal sealed class NoticeCardWindow : CardWindowBase\b/, '알림 카드가 공용 틀을 잇지 않는다');
    //  틀이 둘로 갈라지지 않는다: 다른 곳에 창 성질과 깜빡임 사본이 없다
    assert.ok(!/DllImport|FlashWindowEx|: Window\b|ShowActivated/.test(code(rem)), 'Reminders.cs 에 카드 틀의 사본(창 성질, FlashWindowEx)이 남아 있다');
    const nc = member(cards, 'internal sealed class NoticeCardWindow : CardWindowBase');
    assert.ok(!/FlashWindowEx|ShowActivated|DropShadowEffect/.test(nc), '알림 카드가 틀을 따로 만든다');
    //  미리알림 동작: 단계 글, 확인(알림 끄기), ✕ 는 치우기(기본 OnCloseClick), 단계 갱신은 머리 색과 다시 깜빡임
    const rw = member(rem, 'internal sealed class ReminderWindow : CardWindowBase');
    assert.match(rw, /: base\("일정 알림", urgency, pal\.HeadText, pal\.Panel, mins \+ "분 후 시작", startTime\)/, '미리알림 머리(단계색, N분 후 시작, 시각)가 아니다');
    assert.match(rw, /MakeButton\("확인\(알림 끄기\)", pal, true, \(\) => _onAck\(\)\)/, '미리알림 확인 단추가 ack 를 부르지 않는다');
    assert.ok(!/OnCloseClick/.test(rw), '미리알림 ✕ 가 치우기(다음 단계에 다시 뜸)가 아니다');
    assert.match(member(rem, 'public void UpdateStage('), /HeadLeft\.Text = mins \+ "분 후 시작";\s*SetHeadColor\(urgency\);\s*Raise\(\);/, '단계 갱신이 글, 색, 다시 깜빡임이 아니다');
  },

  //  알림 카드 모양: 머리 고정색과 흰 글자, "알림"과 받은 시각, 태그 칩(multi 면 없음), 세 줄, 단추 둘
  noticeLook(cards) {
    const nc = member(cards, 'internal sealed class NoticeCardWindow : CardWindowBase');
    assert.match(nc, /public const string HeadColor = "#8a5a2b";/, '머리 띠 색이 #8a5a2b 가 아니다');
    assert.match(nc, /: base\("알림", HeadColor, "#ffffff", pal\.Panel, "알림", data\.At\)/, '머리가 고정색, 흰 글자, 알림과 받은 시각이 아니다');
    const fill = member(cards, 'private void Fill(NoticeCardData d, RemTheme pal)');
    assert.match(fill, /if \(!d\.Multi && d\.Tag\.Length > 0\)/, '여러 건(multi)일 때 태그를 숨기지 않는다');
    assert.match(fill, /Background = SB\(d\.TagBg\)/, '태그 칩 배경이 tagBg 가 아니다');
    assert.match(fill, /Foreground = SB\(d\.TagFg\)/, '태그 칩 글자가 tagFg 가 아니다');
    for (const k of ['Text = d.Title', 'Text = d.Line2', 'Text = d.Line3, Foreground = SB(pal.Muted)']) assert.ok(fill.includes(k), `본문에 ${k} 가 없다`);
    assert.equal((fill.match(/TextTrimming = TextTrimming\.CharacterEllipsis, TextWrapping = TextWrapping\.NoWrap/g) || []).length, 3, '세 줄이 한 줄 말줄임이 아니다');
    assert.match(fill, /MakeButton\("보기", pal, true, \(\) => Fire\("open"\)\)/, '보기 단추가 진한 채움 open 이 아니다');
    assert.match(fill, /MakeButton\("확인", pal, false, \(\) => Fire\("ack"\)\)/, '확인 단추가 테두리 ack 가 아니다');
    assert.match(nc, /protected override void OnCloseClick\(\) => Fire\("ack"\);/, '알림 카드의 ✕ 가 ack 가 아니다');
  },

  //  noticeCard, noticeCardClose: 메인 창 웹에서 온 것만. 어느 따로 뜨는 창의 허용 목록에도 없다.
  cmds(main) {
    assert.match(main, /case "noticeCard":[^\n]*\n\s*if \(fromWin == null\) NoticeCardShow\(doc\);/, 'noticeCard 가 메인 창 웹만 받지 않는다');
    assert.match(main, /case "noticeCardClose":[^\n]*\n\s*if \(fromWin == null\) NoticeCardClose\("웹"\);/, 'noticeCardClose 가 메인 창 웹만 받지 않는다');
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      const l = hostSet(main, set);
      assert.ok(!l.includes('noticeCard') && !l.includes('noticeCardClose'), `${set} 에 카드뷰 명령이 있다(메인 창 전용)`);
    }
  },

  //  띄우기와 갱신: 한 장, 있으면 같은 창을 바꾸고 다시 깜빡임, 글자 자르기, key 없으면 거부
  show(host, cards) {
    const sh = member(host, 'private void NoticeCardShow(JsonDocument doc)');
    assert.match(sh, /if \(_noticeCard != null && _noticeCard\.Alive\)\s*\{\s*_noticeCard\.UpdateCard\(data, pal\);/, '카드가 있을 때 같은 창을 바꾸지 않는다(카드가 여러 장 뜬다)');
    assert.match(sh, /_noticeCard = new NoticeCardWindow\(data, pal, NoticeCardAction\);\s*_noticeCard\.ShowCard\(\);/, '새 카드를 공용 쌓기로 띄우지 않는다');
    assert.match(sh, /if \(data\.Key\.Length == 0\)/, 'key 없는 카드를 거르지 않는다');
    assert.match(member(cards, 'public void UpdateCard('), /Fill\(data, pal\); Raise\(\);/, '갱신이 다시 깜빡이지 않는다');
    const p = member(host, 'internal static NoticeCardData ParseNoticeCard(JsonElement c)');
    for (const [k, n] of [['key', 100], ['tag', 20], ['title', 200], ['line2', 200], ['line3', 200], ['at', 20]]) {
      assert.match(p, new RegExp(`NoticeClip\\(S\\(c, "${k}"\\), ${n}\\)`), `${k} 를 ${n} 자로 자르지 않는다`);
    }
    assert.match(p, /Multi = c\.TryGetProperty\("multi", out var m\) && m\.ValueKind == JsonValueKind\.True/, 'multi 가 참(true)일 때만이 아니다');
  },

  //  색은 '#rrggbb' 만. 정규식을 소스에서 꺼내 실제로 돌려 본다.
  colors(host) {
    const m = /NoticeHexColor = new\(@"([^"]+)", RegexOptions\.CultureInvariant\)/.exec(code(host));
    assert.ok(m, '색 형식 정규식을 찾지 못했다');
    const re = new RegExp(m[1]);
    for (const ok of ['#8a5a2b', '#FFFFFF', '#000000']) assert.ok(re.test(ok), `색 형식이 ${ok} 를 받지 않는다`);
    for (const bad of ['red', '#fff', '#8a5a2bz', '#8a5a2b;x', ' #8a5a2b', 'url(x)', '#8a5a2', '']) assert.ok(!re.test(bad), `색 형식이 '${bad}' 를 받는다`);
    const p = member(host, 'internal static NoticeCardData ParseNoticeCard(JsonElement c)');
    assert.match(p, /TagBg = NoticeColor\(S\(c, "tagBg"\), NoticeTagBgDefault\)/, 'tagBg 가 색 형식 검사를 거치지 않는다');
    assert.match(p, /TagFg = NoticeColor\(S\(c, "tagFg"\), NoticeTagFgDefault\)/, 'tagFg 가 색 형식 검사를 거치지 않는다');
    assert.match(member(host, 'internal static string NoticeColor('), /NoticeHexColor\.IsMatch\(s\) \? s : fallback/, '형식이 아니면 기본색이 아니다');
  },

  //  단추: 보기는 창을 보이고 앞으로 한 뒤 닫고 'open', 확인과 ✕ 는 닫고 'ack'. key 는 JsonSerializer 로 인코딩.
  action(host) {
    const a = member(host, 'private void NoticeCardAction(string act, string key)');
    assert.match(a, /if \(open\) \{ ShowFromTray\(\); SummonToFront\(\); \}/, '보기가 메인 창을 보이고 앞으로 가져오지 않는다(트레이 복원 경로)');
    assert.ok(a.indexOf('ShowFromTray()') < a.indexOf('NoticeCardClose(') && a.indexOf('NoticeCardClose(') < a.indexOf('JsCall('), '순서가 창 앞으로, 카드 닫기, 웹 알림이 아니다');
    assert.match(a, /JsCall\("window\.ntCardAction && window\.ntCardAction\(" \+ \(open \? "'open'" : "'ack'"\) \+ ", " \+ JsonSerializer\.Serialize\(key\) \+ "\)"\);/, 'ntCardAction 호출이나 key 인코딩(JsonSerializer)이 아니다');
  },

  //  공용 쌓기: 열린 카드 목록 하나, 닫히면 빠지고 나머지를 다시 놓는다(내려옴). 높이를 아래부터 더한다.
  stack(cards, rem) {
    const base = member(cards, 'internal abstract class CardWindowBase : Window');
    assert.match(base, /Closed \+= \(_, _\) => \{ Alive = false; CardStack\.Remove\(this\); \};/, '닫힌 카드가 쌓기에서 빠지지 않는다');
    assert.match(base, /SizeChanged \+= \(_, _\) => CardStack\.Relayout\(\);/, '높이가 바뀌어도 쌓기를 다시 맞추지 않는다');
    assert.match(member(cards, 'public void ShowCard()'), /CardStack\.Add\(this\);\s*CardStack\.Place\(this\);/, '띄울 때 쌓기의 맨 위로 넣지 않는다');
    const st = member(cards, 'internal static class CardStack');
    assert.match(st, /private const double Edge = 16, Gap = 8, EstHeight = 160;/, '쌓기 간격이 옛 미리알림(아래 16, 사이 8)과 다르다');
    assert.match(member(cards, 'public static void Remove(CardWindowBase w)'), /_order\.Remove\(w\);\s*Relayout\(\);/, '카드가 닫힌 뒤 나머지를 다시 놓지 않는다');
    const rl = member(cards, 'public static void Relayout()');
    assert.match(rl, /c\.Top = bottom - H\(c\);[\s\S]*bottom -= H\(c\) \+ Gap;/, '다시 놓기가 아래부터 높이를 더하지 않는다');
    assert.match(rl, /c\.Left = wa\.Right - c\.Width - Edge;/, '오른쪽 끝 자리가 아니다');
    //  옛 쌓기(열린 수로 자리 정하기)가 남지 않는다
    assert.ok(!/ShowReminder\(|stackIndex/.test(code(rem)), '미리알림이 옛 쌓기(ShowReminder(stackIndex))를 쓴다');
    assert.match(member(rem, 'private void ShowOrUpdate('), /o\.Win\.ShowCard\(\);/, '미리알림이 공용 쌓기로 뜨지 않는다');
  },

  //  종료와 계정 전환에서 알림 카드도 닫는다
  cleanup(rem, main) {
    assert.match(member(rem, 'public void CleanupReminders()'), /NoticeCardClose\(/, '앱 종료 정리에서 알림 카드를 닫지 않는다');
    assert.match(main, /case "userLogout":[^\n]*\n\s*NoticeCardClose\(/, '로그아웃에서 알림 카드를 닫지 않는다');
    assert.match(main, /case "userLogin":[^\n]*\n\s*NoticeCardClose\(/, '계정 전환(로그인)에서 알림 카드를 닫지 않는다');
  },
};

test('카드뷰① 공용 틀: 미리알림과 알림 카드가 CardWindowBase 하나를 같이 쓴다, 미리알림 동작 그대로', () => cardChecks.frame(src.cards, src.rem));
test('카드뷰② 알림 카드 모양: 고정 머리색, 태그 칩(multi 면 없음), 세 줄 말줄임, 보기와 확인', () => cardChecks.noticeLook(src.cards));
test('카드뷰③ noticeCard, noticeCardClose 는 메인 창 웹만 받는다', () => cardChecks.cmds(src.main));
test('카드뷰④ 한 장: 있으면 같은 창을 바꾸고 다시 깜빡임, 글자 자르기, key 없으면 거부', () => cardChecks.show(src.host, src.cards));
test('카드뷰⑤ 색은 #rrggbb 만, 아니면 기본색', () => cardChecks.colors(src.host));
test('카드뷰⑥ 단추: 보기는 창을 앞으로 한 뒤 open, 확인과 ✕ 는 ack, key 는 JsonSerializer', () => cardChecks.action(src.host));
test('카드뷰⑦ 공용 쌓기: 목록 하나, 닫히면 나머지가 내려온다', () => cardChecks.stack(src.cards, src.rem));
test('카드뷰⑧ 앱 종료와 계정 전환에서 알림 카드를 닫는다', () => cardChecks.cleanup(src.rem, src.main));

test('변이C1: 미리알림이 공용 틀 대신 Window 를 직접 이으면 ① 이 실패한다', () => throwsBy(() => cardChecks.frame(src.cards, mutate(src.rem,
  'internal sealed class ReminderWindow : CardWindowBase', 'internal sealed class ReminderWindow : Window')), /공용 틀|사본/));
test('변이C2: 공용 틀이 포커스를 뺏으면 ① 이 실패한다', () => throwsBy(() => cardChecks.frame(mutate(src.cards,
  'Topmost = true; ShowInTaskbar = true; ShowActivated = false;', 'Topmost = true; ShowInTaskbar = true; ShowActivated = true;'), src.rem), /공용 틀/));
test('변이C3: 미리알림 ✕ 를 ack 로 바꾸면 ① 이 실패한다', () => throwsBy(() => cardChecks.frame(src.cards, mutate(src.rem,
  '        public void UpdateStage(int mins, string urgency)', '        protected override void OnCloseClick() => _onAck();\n\n        public void UpdateStage(int mins, string urgency)')), /치우기/));
test('변이C4: multi 인데 태그를 보이면 ② 가 실패한다', () => throwsBy(() => cardChecks.noticeLook(mutate(src.cards,
  'if (!d.Multi && d.Tag.Length > 0)', 'if (d.Tag.Length > 0)')), /multi/));
test('변이C5: 머리 색을 테마 색으로 바꾸면 ② 가 실패한다', () => throwsBy(() => cardChecks.noticeLook(mutate(src.cards,
  'public const string HeadColor = "#8a5a2b";', 'public const string HeadColor = "#2a2f3a";')), /#8a5a2b/));
test('변이C6: noticeCard 가 따로 뜨는 창의 것도 받으면 ③ 이 실패한다', () => throwsBy(() => cardChecks.cmds(mutate(src.main,
  'if (fromWin == null) NoticeCardShow(doc);', 'NoticeCardShow(doc);')), /메인 창 웹만/));
test('변이C7: 열람 창 허용 목록에 noticeCardClose 를 넣으면 ③ 이 실패한다', () => throwsBy(() => cardChecks.cmds(mutate(src.main,
  '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "noticeCardClose",')), /PeerWinCommands/));
test('변이C8: 카드가 있어도 새 창을 띄우면 ④ 가 실패한다', () => throwsBy(() => cardChecks.show(mutate(src.host,
  'if (_noticeCard != null && _noticeCard.Alive)', 'if (false)'), src.cards), /여러 장/));
test('변이C9: title 을 자르지 않으면 ④ 가 실패한다', () => throwsBy(() => cardChecks.show(mutate(src.host,
  'Title = NoticeClip(S(c, "title"), 200),', 'Title = S(c, "title"),'), src.cards), /title/));
test('변이C10: 색 형식 정규식의 끝 앵커를 빼면 ⑤ 가 실패한다', () => throwsBy(() => cardChecks.colors(mutate(src.host,
  '@"^#[0-9a-fA-F]{6}$"', '@"^#[0-9a-fA-F]{6}"')), /받는다/));
test('변이C11: tagBg 를 검사 없이 쓰면 ⑤ 가 실패한다', () => throwsBy(() => cardChecks.colors(mutate(src.host,
  'TagBg = NoticeColor(S(c, "tagBg"), NoticeTagBgDefault),', 'TagBg = S(c, "tagBg"),')), /tagBg/));
test('변이C12: key 를 따옴표로 이어 붙이면(주입) ⑥ 이 실패한다', () => throwsBy(() => cardChecks.action(mutate(src.host,
  '", " + JsonSerializer.Serialize(key) + ")");', '", \'" + key + "\')");')), /JsonSerializer/));
test('변이C13: 보기가 창을 앞으로 가져오지 않으면 ⑥ 이 실패한다', () => throwsBy(() => cardChecks.action(mutate(src.host,
  'if (open) { ShowFromTray(); SummonToFront(); }', '')), /앞으로/));
test('변이C14: 카드가 닫혀도 나머지를 다시 놓지 않으면 ⑦ 이 실패한다', () => throwsBy(() => cardChecks.stack(mutate(src.cards,
  '            _order.Remove(w);\n            Relayout();', '            _order.Remove(w);'), src.rem), /다시 놓지 않는다/));
test('변이C15: 닫힌 카드가 쌓기에서 빠지지 않으면 ⑦ 이 실패한다', () => throwsBy(() => cardChecks.stack(mutate(src.cards,
  'Closed += (_, _) => { Alive = false; CardStack.Remove(this); };', 'Closed += (_, _) => { Alive = false; };'), src.rem), /빠지지 않는다/));
test('변이C16: 다시 놓기가 높이를 쌓지 않으면(모두 같은 자리) ⑦ 이 실패한다', () => throwsBy(() => cardChecks.stack(mutate(src.cards,
  '                bottom -= H(c) + Gap;\n            }\n        }', '            }\n        }'), src.rem), /높이를 더하지/));
test('변이C17: 앱 종료 정리에서 알림 카드를 닫지 않으면 ⑧ 이 실패한다', () => throwsBy(() => cardChecks.cleanup(mutate(src.rem,
  '            NoticeCardClose("정리");', ''), src.main), /앱 종료/));
test('변이C18: 로그아웃에서 알림 카드를 닫지 않으면 ⑧ 이 실패한다', () => throwsBy(() => cardChecks.cleanup(src.rem, mutate(src.main,
  'NoticeCardClose("로그아웃");', '')), /로그아웃/));
