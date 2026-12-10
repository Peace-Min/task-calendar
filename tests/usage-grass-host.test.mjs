// 내 기록 잔디 호스트 정적 검사(docs/USAGE-GRASS.md, 2026-12-10)
//
// 이 파일이 지키는 것:
//   ① 판정(UsageGrassRules): 26주, 첫 칸은 오늘에서 25주 전 주의 일요일, 현지 오프셋(분), 현지 0시를 UTC 로, 날짜별 묶기(범위 밖과 모르는 분류는 버림).
//   ② 명령: usageGrassGet 은 메인 창 스위치에서만 RunUsageGrassAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다.
//   ③ 신원: 사람은 세션 신원(SessionLoginId, IdentityAsync)만 쓴다. 요청에서 아무 칸도 읽지 않는다.
//   ④ SQL: 근태(cal_report_daily.sent_at, cal_report_weekly.composed_at), 개인(cal_entry.created_at, cal_todo.created_at, 완료한 cal_todo.completed_at),
//      과제(cal_project_change.changed_at, actor_name 이 세션 이름)를 읽고, 갈래마다 사람 조건과 범위 하한(@fromUtc)을 건다.
//      시각에 현지 오프셋을 더한 뒤 날짜로 묶는다. 읽기 스냅샷만 쓰고 INSERT, UPDATE, DELETE, 구조 변경, 휴가 표 읽기가 없다.
//   (M) 변이: 위 검사마다 소스를 하나씩 깨면 같은 검사가 실패한다.
import { test, assert, readText, extractCsMember, stripCsComments } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = {
  db: readText(R('widget/UsageGrassDb.cs')),
  host: readText(R('widget/UsageGrassHost.cs')),
  main: readText(R('widget/MainWindow.xaml.cs')),
};
const code = (s) => stripCsComments(s);
const member = (s, sig) => extractCsMember(s, sig);
function mutate(text, find, repl) {
  const n = text.split(find).length - 1;
  assert.equal(n, 1, `변이 앵커가 ${n}번 나온다: ${find.slice(0, 80)}`);
  return text.replace(find, repl);
}
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(code(cs));
  assert.ok(m, `${name} 목록을 찾지 못했다`);
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}
//  UsageGrassSql 상수의 글자를 이어 붙인다(C# 문자열 조각 "..." + "...")
function grassSql(db) {
  const m = /private const string UsageGrassSql =([\s\S]*?);\s*\n/.exec(code(db));
  assert.ok(m, 'UsageGrassSql 상수를 찾지 못했다');
  return [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).join('');
}

const checks = {
  //  ① 판정
  rules(db) {
    const c = code(db);
    const want = [
      ['public const int Weeks = 26;', '범위가 26주가 아니다'],
      ['internal static readonly string[] Kinds = { "att", "per", "prj" };', '분류가 셋(att, per, prj)이 아니다'],
      ['public static DateTime FromDate(DateTime today) => today.Date.AddDays(-(int)today.DayOfWeek - (Weeks - 1) * 7);', '첫 칸이 오늘에서 25주 전 주의 일요일이 아니다'],
      ['public static DateTime LocalToday(DateTime utcNow, int offsetMinutes) => utcNow.AddMinutes(offsetMinutes).Date;', '오늘을 현지 오프셋으로 정하지 않는다'],
      ['localDate.Date.AddMinutes(-offsetMinutes)', '현지 0시를 UTC 로 바꾸지 않는다(오프셋을 빼야 한다)'],
      ['tz.GetUtcOffset(', '오프셋을 시간대에서 구하지 않는다'],
    ];
    for (const [s, msg] of want) assert.ok(c.includes(s), msg);
    const b = member(db, 'public static List<Dictionary<string, object?>> BuildDays(IEnumerable<(string d, string k, long n)> rows, DateTime from, DateTime today)');
    assert.match(b, /if \(i < 0 \|\| n <= 0 \|\| d == null \|\| d\.Length != 10\) continue;/, '모르는 분류나 0건을 버리지 않는다');
    assert.match(b, /if \(string\.CompareOrdinal\(d, lo\) < 0 \|\| string\.CompareOrdinal\(d, hi\) > 0\) continue;/, '범위(from 부터 today) 밖 날을 버리지 않는다');
    assert.match(b, /new SortedDictionary<string, long\[\]>\(StringComparer\.Ordinal\)/, '날짜 오름차순으로 묶지 않는다');
    assert.match(b, /\["d"\] = kv\.Key, \["att"\] = kv\.Value\[0\], \["per"\] = kv\.Value\[1\], \["prj"\] = kv\.Value\[2\]/, '회신 칸이 { d, att, per, prj } 가 아니다');
  },

  //  ② 명령과 창
  wiring(db, main, host) {
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      assert.ok(!hostSet(main, set).includes('usageGrassGet'), `${set} 에 usageGrassGet 이 있다(메인 창 전용)`);
    }
    const c = code(main);
    assert.match(c, /case "usageGrassGet":\s*_ = RunUsageGrassAsync\(cmd, GetStr\(doc, "reqId"\), raw\);\s*break;/, '메인 창 스위치가 usageGrassGet 을 RunUsageGrassAsync 로 보내지 않는다');
    assert.strictEqual((c.match(/RunUsageGrassAsync\(/g) || []).length, 1, 'RunUsageGrassAsync 를 부르는 곳이 스위치 한 곳이 아니다');
    assert.strictEqual((c.match(/"usageGrassGet"/g) || []).length, 1, 'usageGrassGet 이 스위치 밖(허용 목록 등)에도 있다');
    const run = member(host, 'private async Task RunUsageGrassAsync(string cmd, string reqId, string raw)');
    assert.match(run, /HandleUsageGrassAsync\(cmd, raw\)/, 'RunUsageGrassAsync 가 HandleUsageGrassAsync 로 넘기지 않는다');
    assert.match(run, /ReplyOnUi\(reqId, r\);/, 'RunUsageGrassAsync 가 회신하지 않는다');
    const h = member(db, 'public async Task<Dictionary<string, object?>> HandleUsageGrassAsync(string cmd, string rawJson)');
    assert.match(h, /if \(cmd != "usageGrassGet"\) throw new PcFail\(Kind\.Invalid, "알 수 없는 요청입니다\."\);/, '모르는 명령을 거절하지 않는다');
    for (const [k, msg] of [['catch (PcFail f)', 'PcFail'], ['catch (DbGateException gx)', '관문 차단'], ['catch (Exception ex)', '그 밖의 실패']]) assert.ok(h.includes(k), `${msg}를 회신으로 바꾸지 않는다`);
    assert.strictEqual((h.match(/return NoticeFail\(/g) || []).length, 4, '실패 회신이 NoticeFail 모양이 아니다');
  },

  //  ③ 신원
  identity(db) {
    const c = code(db);
    assert.ok(!/TryGetProperty\(/.test(c), '요청에서 칸을 읽는다(사람, 이름, 날짜는 받지 않는다)');
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(CancellationToken ct)');
    assert.match(g, /string login = SessionLoginId\(\);/, '세션 신원으로 사람을 정하지 않는다');
    assert.match(g, /var me = await IdentityAsync\(conn, null, login, ct\);/, '활성 사용자 신원을 보지 않는다');
    assert.match(g, /AddWithValue\("@me", me\.UserId\);/, '사람 번호가 세션 신원이 아니다');
    assert.match(g, /AddWithValue\("@name", me\.Name \?\? ""\);/, '과제 갈래의 이름이 세션 이름이 아니다');
  },

  //  ④ SQL
  sql(db) {
    const s = grassSql(db), c = code(db);
    const branches = [
      ['cal_report_daily', 'sent_at', /user_id=@me/],
      ['cal_report_weekly', 'composed_at', /user_id=@me/],
      ['cal_entry', 'created_at', /user_id=@me/],
      ['cal_todo', 'created_at', /user_id=@me/],
      ['cal_todo', 'completed_at', /user_id=@me AND done=1 AND completed_at IS NOT NULL/],
      ['cal_project_change', 'changed_at', /actor_name=@name AND @name <> ''/],
    ];
    const parts = s.split(/UNION ALL/);
    assert.strictEqual(parts.length, branches.length, `갈래가 ${branches.length}개가 아니다(${parts.length})`);
    branches.forEach(([t, col, who], i) => {
      const p = parts[i];
      assert.ok(new RegExp(`SELECT '\\w+'(?: AS k)?, ${col}(?: AS t)? FROM ${t} WHERE`).test(p), `${i + 1}번째 갈래가 ${t}.${col} 을 읽지 않는다`);
      assert.match(p, who, `${t}.${col} 갈래의 사람 조건이 다르다`);
      assert.ok(p.includes(`${col} >= @fromUtc`), `${t}.${col} 갈래에 범위 하한(@fromUtc)이 없다`);
    });
    assert.deepStrictEqual(parts.map((p) => (/'(\w+)'/.exec(p) || [])[1]), ['att', 'att', 'per', 'per', 'per', 'prj'], '갈래의 분류가 근태 둘, 개인 셋, 과제 하나가 아니다');
    assert.ok(s.includes("DATE_FORMAT(DATE_ADD(x.t, INTERVAL @off MINUTE), '%Y-%m-%d') AS d"), '시각에 현지 오프셋을 더해 날짜로 묶지 않는다(UTC 그대로 자르면 아침 기록이 전날로 간다)');
    assert.match(s, /GROUP BY x\.k, d$/, '분류와 날짜로 묶지 않는다');
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(CancellationToken ct)');
    assert.match(g, /int off = UsageGrassRules\.OffsetMinutes\(TimeZoneInfo\.Local, utcNow\);/, '오프셋이 호스트 PC 의 현지 시간대가 아니다');
    assert.match(g, /AddWithValue\("@off", off\);/, '오프셋을 SQL 에 넘기지 않는다');
    assert.match(g, /DateTime fromUtc = UsageGrassRules\.LocalMidnightUtc\(from, off\);/, '범위 하한이 from 의 현지 0시(UTC)가 아니다');
    assert.match(g, /AddWithValue\("@fromUtc", fromUtc\);/, '범위 하한을 파라미터로 넘기지 않는다');
    assert.match(g, /await using var conn = await OpenReadSnapshotAsync\(ct\);/, '읽기 스냅샷으로 열지 않는다');
    assert.ok(/actor_name 인덱스가 없어/.test(db), 'cal_project_change 범위 스캔을 받아들인 이유 주석이 없다');
    //  읽기 전용: 쓰기 문장, 쓰기 연결, 구조 변경이 없다
    assert.ok(!/\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(c), '이 파일에 INSERT, UPDATE, DELETE 가 있다(읽기 전용이어야 한다)');
    assert.ok(!/\b(CREATE|ALTER|DROP|GRANT)\b/i.test(c), '이 파일에 구조나 권한 변경이 있다');
    assert.ok(!/WritePreambleSql|CommitWithGateAsync|BeginTransactionAsync/.test(c), '쓰기 연결이나 커밋을 쓴다');
    assert.ok(!/cal_leave/i.test(c), '휴가 표(cal_leave_*)를 읽는다');
  },
};

test('잔디H①: 판정(26주, 첫 칸은 25주 전 주의 일요일, 현지 오프셋, 현지 0시를 UTC 로, 날짜별 묶기와 범위 밖 버림)', () => checks.rules(src.db));
test('잔디H②: usageGrassGet 은 메인 창 스위치에서만 RunUsageGrassAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다', () => checks.wiring(src.db, src.main, src.host));
test('잔디H③: 사람은 세션 신원만 쓰고 요청에서 칸을 읽지 않는다', () => checks.identity(src.db));
test('잔디H④: SQL 은 여섯 갈래(근태 둘, 개인 셋, 과제 하나)에 사람 조건과 범위 하한, 오프셋을 더해 날짜로 묶고, 읽기 전용이며 휴가 표를 읽지 않는다', () => checks.sql(src.db));

test('변이H①: 주 수, 첫 칸, 오프셋 방향, 범위 버림을 깨면 ① 이 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.rules(mutate(D, 'public const int Weeks = 26;', 'public const int Weeks = 22;')), /26주/);
  assert.throws(() => checks.rules(mutate(D, '-(int)today.DayOfWeek - (Weeks - 1) * 7', '-(Weeks - 1) * 7')), /일요일/);
  assert.throws(() => checks.rules(mutate(D, 'localDate.Date.AddMinutes(-offsetMinutes)', 'localDate.Date.AddMinutes(offsetMinutes)')), /UTC/);
  assert.throws(() => checks.rules(mutate(D, '                if (string.CompareOrdinal(d, lo) < 0 || string.CompareOrdinal(d, hi) > 0) continue;\n', '')), /범위/);
});
test('변이H②: 허용 목록에 넣거나 스위치에서 빼면 ② 가 실패한다', () => {
  assert.throws(() => checks.wiring(src.db, mutate(src.main, '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "usageGrassGet",'), src.host), /PeerWinCommands/);
  assert.throws(() => checks.wiring(src.db, mutate(src.main, '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit",', '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit", "usageGrassGet",'), src.host), /AttendWinCommands/);
  assert.throws(() => checks.wiring(src.db, mutate(src.main, '"broadcastSend", "broadcastList",', '"broadcastSend", "broadcastList", "usageGrassGet",'), src.host), /AdminWinCommands/);
  assert.throws(() => checks.wiring(src.db, mutate(src.main, 'case "usageGrassGet":', 'case "usageGrassGetX":'), src.host), /스위치/);
  assert.throws(() => checks.wiring(src.db, src.main, mutate(src.host, '            ReplyOnUi(reqId, r);\n', '')), /회신하지/);
});
test('변이H③: 요청에서 사람을 읽거나 세션 신원을 빼면 ③ 이 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.identity(mutate(D, 'if (doc.RootElement.ValueKind != JsonValueKind.Object)', 'if (doc.RootElement.TryGetProperty("userId", out _) || doc.RootElement.ValueKind != JsonValueKind.Object)')), /요청에서 칸을/);
  assert.throws(() => checks.identity(mutate(D, 'AddWithValue("@me", me.UserId);', 'AddWithValue("@me", 0);')), /세션 신원/);
  assert.throws(() => checks.identity(mutate(D, 'AddWithValue("@name", me.Name ?? "");', 'AddWithValue("@name", "");')), /세션 이름/);
});
test('변이H④: 사람 조건, 범위 하한, 오프셋, 완료 조건을 빼거나 쓰기, 휴가 표를 넣으면 ④ 가 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.sql(mutate(D, 'FROM cal_entry WHERE user_id=@me AND', 'FROM cal_entry WHERE')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, 'actor_name=@name AND @name <> \'\' AND', 'actor_name=@name AND')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, 'FROM cal_report_weekly WHERE user_id=@me AND composed_at >= @fromUtc AND', 'FROM cal_report_weekly WHERE user_id=@me AND')), /범위 하한/);
  assert.throws(() => checks.sql(mutate(D, 'DATE_ADD(x.t, INTERVAL @off MINUTE)', 'x.t')), /오프셋/);
  assert.throws(() => checks.sql(mutate(D, 'AND done=1 AND completed_at IS NOT NULL AND', 'AND')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, '"UNION ALL SELECT \'att\', composed_at FROM cal_report_weekly', '"UNION ALL SELECT \'per\', composed_at FROM cal_report_weekly')), /분류/);
  assert.throws(() => checks.sql(mutate(D, 'await using var conn = await OpenReadSnapshotAsync(ct);', 'await using var conn = await OpenAsync(WritePreambleSql, ct);')), /읽기 스냅샷/);
  assert.throws(() => checks.sql(mutate(D, ') x GROUP BY x.k, d";', ') x GROUP BY x.k, d";\n        private const string Bad = "DELETE FROM cal_todo WHERE user_id=@me";')), /INSERT, UPDATE, DELETE/);
  assert.throws(() => checks.sql(mutate(D, ') x GROUP BY x.k, d";', ') x GROUP BY x.k, d";\n        private const string Bad = "SELECT 1 FROM cal_leave_year";')), /휴가 표/);
});
