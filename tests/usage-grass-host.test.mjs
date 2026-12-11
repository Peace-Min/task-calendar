// 내 기록 잔디 호스트 정적 검사(docs/USAGE-GRASS.md, 2026-12-10)
//
// 이 파일이 지키는 것:
//   ① 판정(UsageGrassRules): 범위는 해 하나(최근 1년 판정이 없다), 해는 2000~올해이고 1월 1일부터 12월 31일,
//      연도 목록은 처음 기록한 해부터 올해까지 최근 해가 앞, 현지 오프셋(분), 현지 0시를 UTC 로, 날짜별 묶기(범위 밖과 모르는 분류는 버림).
//   ② 명령: usageGrassGet 은 메인 창 스위치에서만 RunUsageGrassAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다.
//   ③ 신원과 요청: 사람은 세션 신원(SessionLoginId, IdentityAsync)만 쓴다. 요청에서는 year 와 withYears 두 칸만 읽는다.
//      year 는 꼭 있고 정수 2000~올해, 아니면 거절한다. range 는 읽지 않는다(최근 1년 없음).
//   ④ SQL: 근태(cal_report_daily.sent_at, cal_report_weekly.composed_at), 개인(cal_entry.created_at, cal_todo.created_at, 완료한 cal_todo.completed_at),
//      과제(cal_project_change.changed_at, actor_name 이 세션 이름)를 읽고, 갈래마다 사람 조건과 범위 하한(@fromUtc)을 건다.
//      시각에 현지 오프셋을 더한 뒤 날짜로 묶는다. 범위 상한은 범위 끝과 오늘 가운데 이른 날의 다음 날 현지 0시.
//      연도 목록은 같은 여섯 갈래(같은 사람 조건)의 MIN 하나로 구한다(날짜로 묶지 않는다). 과제 갈래는 change_no 차례 첫 줄(LIMIT 1)에서 멈춘다.
//      연도 목록은 withYears 가 true 인 요청에서만 구하고 그 밖의 회신에는 years 가 없다. 회신에 year, from, to, today, days(+ withYears 면 years).
//   ⑤ 같은 이름: 같은 이름의 활성 사용자(app_user.is_active = 1)가 둘 이상이면 과제 갈래의 이름을 비워 과제 칸을 세지 않는다(두 SQL 모두).
//   ⑥ 창 가드: usageGrassGet 은 이웃 명령처럼 fromWin == null 일 때만 돈다.
//      읽기 스냅샷만 쓰고 INSERT, UPDATE, DELETE, 구조 변경, 휴가 표 읽기가 없다.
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
function mutateFirst(text, find, repl) {
  assert.ok(text.includes(find), '변이 앵커를 찾지 못했다: ' + find.slice(0, 80));
  return text.replace(find, () => repl);
}
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(code(cs));
  assert.ok(m, `${name} 목록을 찾지 못했다`);
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}
//  SQL 상수의 글자를 이어 붙인다(C# 문자열 조각 "..." + "...")
function grassSql(db, name = 'UsageGrassSql') {
  const m = new RegExp('private const string ' + name + ' =([\\s\\S]*?);\\s*\\n').exec(code(db));
  assert.ok(m, name + ' 상수를 찾지 못했다');
  return [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).join('');
}

const checks = {
  //  ① 판정
  rules(db) {
    const c = code(db);
    const want = [
      ['public const int YearMin = 2000;', '고를 수 있는 해의 하한이 2000 이 아니다'],
      ['public static bool YearOk(int year, DateTime today) => year >= YearMin && year <= today.Year;', '해 확인이 2000~올해가 아니다'],
      ['public static (DateTime from, DateTime to) YearRange(int year) => (new DateTime(year, 1, 1), new DateTime(year, 12, 31));', '해의 범위가 1월 1일부터 12월 31일이 아니다'],
      ['internal static readonly string[] Kinds = { "att", "per", "prj" };', '분류가 셋(att, per, prj)이 아니다'],
      ['public static DateTime LocalToday(DateTime utcNow, int offsetMinutes) => utcNow.AddMinutes(offsetMinutes).Date;', '오늘을 현지 오프셋으로 정하지 않는다'],
      ['localDate.Date.AddMinutes(-offsetMinutes)', '현지 0시를 UTC 로 바꾸지 않는다(오프셋을 빼야 한다)'],
      ['tz.GetUtcOffset(', '오프셋을 시간대에서 구하지 않는다'],
    ];
    for (const [s, msg] of want) assert.ok(c.includes(s), msg);
    assert.ok(!/\bWeeks\b|FromDate\(|"recent"/.test(c), '최근 1년(53주, FromDate, recent) 판정이 남았다');
    const b = member(db, 'public static List<Dictionary<string, object?>> BuildDays(IEnumerable<(string d, string k, long n)> rows, DateTime from, DateTime today)');
    assert.match(b, /if \(i < 0 \|\| n <= 0 \|\| d == null \|\| d\.Length != 10\) continue;/, '모르는 분류나 0건을 버리지 않는다');
    assert.match(b, /if \(string\.CompareOrdinal\(d, lo\) < 0 \|\| string\.CompareOrdinal\(d, hi\) > 0\) continue;/, '범위(from 부터 today) 밖 날을 버리지 않는다');
    assert.match(b, /new SortedDictionary<string, long\[\]>\(StringComparer\.Ordinal\)/, '날짜 오름차순으로 묶지 않는다');
    const y = member(db, 'public static List<int> Years(int? firstYear, DateTime today)');
    assert.match(y, /int hi = today\.Year, lo = Math\.Min\(hi, Math\.Max\(YearMin, firstYear \?\? hi\)\);/, '연도 목록이 처음 기록한 해(없으면 올해)부터 올해까지가 아니다(2000 앞, 올해 뒤를 자르지 않는다)');
    assert.match(y, /for \(int y = hi; y >= lo; y--\) list\.Add\(y\);/, '연도 목록이 최근 해가 앞이 아니다');
    assert.match(b, /\["d"\] = kv\.Key, \["att"\] = kv\.Value\[0\], \["per"\] = kv\.Value\[1\], \["prj"\] = kv\.Value\[2\]/, '회신 칸이 { d, att, per, prj } 가 아니다');
  },

  //  ② 명령과 창
  wiring(db, main, host) {
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      assert.ok(!hostSet(main, set).includes('usageGrassGet'), `${set} 에 usageGrassGet 이 있다(메인 창 전용)`);
    }
    const c = code(main);
    assert.match(c, /case "usageGrassGet":\s*(?:if \(fromWin == null\) )?_ = RunUsageGrassAsync\(cmd, GetStr\(doc, "reqId"\), raw\);\s*break;/, '메인 창 스위치가 usageGrassGet 을 RunUsageGrassAsync 로 보내지 않는다');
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

  //  ③ 요청 범위 확인
  request(db) {
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(JsonElement q, CancellationToken ct)');
    assert.match(g, /if \(!q\.TryGetProperty\("year", out var yv\) \|\| yv\.ValueKind != JsonValueKind\.Number \|\| !yv\.TryGetInt32\(out year\) \|\| !UsageGrassRules\.YearOk\(year, today\)\)\s*throw new PcFail\(Kind\.Invalid, "연도가 잘못되었습니다\."\);/, '해가 없거나 정수 2000~올해가 아니어도 받는다');
    assert.match(g, /bool withYears = q\.TryGetProperty\("withYears", out var wv\) && wv\.ValueKind == JsonValueKind\.True;/, 'withYears 가 true 일 때만 연도 목록을 구하지 않는다');
    assert.match(g, /var \(from, to\) = UsageGrassRules\.YearRange\(year\);/, '범위가 그해 1월 1일부터 12월 31일이 아니다');
    assert.ok(!/"range"|"recent"|hasRange/.test(code(g)), '최근 1년(range, recent) 요청이 남았다');
    const h = member(db, 'public async Task<Dictionary<string, object?>> HandleUsageGrassAsync(string cmd, string rawJson)');
    assert.match(h, /var r = await UsageGrassGetAsync\(doc\.RootElement, cts\.Token\);/, '요청 원문을 범위 읽기로 넘기지 않는다');
  },

  //  ③ 신원
  identity(db) {
    const c = code(db);
    const keys = [...c.matchAll(/TryGetProperty\("(\w+)"/g)].map((m) => m[1]);
    assert.deepStrictEqual([...new Set(keys)].sort(), ['withYears', 'year'], '요청에서 year, withYears 밖의 칸을 읽는다(사람, 이름, 날짜는 받지 않는다)');
    assert.strictEqual((c.match(/TryGetProperty\(/g) || []).length, 2, '요청 칸 읽기가 year, withYears 두 번이 아니다');
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(JsonElement q, CancellationToken ct)');
    assert.match(g, /string login = SessionLoginId\(\);/, '세션 신원으로 사람을 정하지 않는다');
    assert.match(g, /var me = await IdentityAsync\(conn, null, login, ct\);/, '활성 사용자 신원을 보지 않는다');
    //  날짜별 건수와 연도 목록, 두 SQL 모두
    const ids = [...g.matchAll(/AddWithValue\("@me", ([^;]*)\);/g)].map((m) => m[1]), names = [...g.matchAll(/AddWithValue\("@name", ([^;]*)\);/g)].map((m) => m[1]);
    assert.deepStrictEqual(ids, ['me.UserId', 'me.UserId'], '사람 번호가 세션 신원이 아니다');
    assert.deepStrictEqual(names, ['me.Name ?? ""', 'prjName', 'prjName'], '과제 갈래의 이름이 세션 이름(같은 이름 판정을 거친 prjName)이 아니다');
  },

  //  ⑤ 같은 이름의 활성 사용자가 둘 이상이면 과제 칸을 세지 않는다
  dupName(db) {
    const c = code(db);
    assert.ok(c.includes('public static string ProjectName(string? name, long sameNameActive) => sameNameActive > 1 ? "" : (name ?? "");'), '같은 이름이 둘 이상일 때 과제 갈래의 이름을 비우지 않는다');
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(JsonElement q, CancellationToken ct)');
    assert.ok(g.includes('new MySqlCommand("SELECT COUNT(*) FROM app_user WHERE name=@name AND is_active=1", conn)'), '같은 이름의 활성 사용자 수를 세지 않는다');
    assert.match(g, /string prjName = UsageGrassRules\.ProjectName\(me\.Name, sameName\);/, '과제 갈래의 이름을 같은 이름 판정으로 정하지 않는다');
    const ix = g.indexOf('string prjName'), a = g.indexOf('new MySqlCommand(UsageGrassSql'), b = g.indexOf('new MySqlCommand(UsageGrassFirstSql');
    assert.ok(ix > 0 && ix < a && ix < b, '같은 이름 판정이 두 SQL 앞에 없다');
  },

  //  ⑥ 창 가드
  winGuard(main) {
    assert.match(code(main), /case "usageGrassGet":\s*if \(fromWin == null\) _ = RunUsageGrassAsync\(/, 'usageGrassGet 에 fromWin == null 가드가 없다');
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
    const g = member(db, 'private async Task<Dictionary<string, object?>> UsageGrassGetAsync(JsonElement q, CancellationToken ct)');
    assert.match(g, /int off = UsageGrassRules\.OffsetMinutes\(TimeZoneInfo\.Local, utcNow\);/, '오프셋이 호스트 PC 의 현지 시간대가 아니다');
    assert.match(g, /AddWithValue\("@off", off\);/, '오프셋을 SQL 에 넘기지 않는다');
    assert.match(g, /DateTime fromUtc = UsageGrassRules\.LocalMidnightUtc\(from, off\);/, '범위 하한이 from 의 현지 0시(UTC)가 아니다');
    assert.match(g, /AddWithValue\("@fromUtc", fromUtc\);/, '범위 하한을 파라미터로 넘기지 않는다');
    assert.match(g, /DateTime last = to < today \? to : today;/, '범위 끝을 오늘에서 자르지 않는다');
    assert.match(g, /DateTime toUtc = UsageGrassRules\.LocalMidnightUtc\(last\.AddDays\(1\), off\);/, '범위 상한이 범위 끝(오늘까지)의 다음 날 현지 0시가 아니다');
    assert.match(g, /AddWithValue\("@toUtc", toUtc\);/, '범위 상한을 파라미터로 넘기지 않는다');
    assert.match(g, /\["days"\] = UsageGrassRules\.BuildDays\(rows, from, last\),/, '날짜 묶기의 범위가 from 부터 범위 끝(오늘까지)이 아니다');
    for (const k of ['year', 'from', 'to', 'today', 'days']) assert.ok(g.includes('["' + k + '"] = '), '회신에 ' + k + ' 가 없다');
    assert.ok(!g.includes('["range"]'), '회신에 range 가 남았다(최근 1년 없음)');
    //  연도 목록: 같은 여섯 갈래의 MIN 하나, 날짜로 묶지 않는다, 현지 해로 바꾼다
    const f = grassSql(db, 'UsageGrassFirstSql'), fp = f.split(/UNION ALL/);
    assert.strictEqual(fp.length, branches.length, '연도 목록 SQL 의 갈래가 여섯이 아니다');
    branches.forEach(([t, col, who], i) => {
      if (t === 'cal_project_change') assert.ok(new RegExp(`SELECT \\(SELECT ${col} FROM ${t} WHERE .* ORDER BY change_no LIMIT 1\\)\\) x$`).test(fp[i]), '연도 목록 과제 갈래가 change_no 차례 첫 줄(일찍 멈춤)이 아니다');
      else assert.ok(new RegExp(`SELECT MIN\\(${col}\\)(?: AS t)? FROM ${t} WHERE`).test(fp[i]), `연도 목록 ${i + 1}번째 갈래가 ${t}.${col} 의 MIN 이 아니다`);
      assert.match(fp[i], who, `연도 목록 ${t}.${col} 갈래의 사람 조건이 다르다`);
    });
    assert.ok(f.startsWith('SELECT MIN(x.t) AS t0 FROM (') && !/GROUP BY/.test(f), '연도 목록이 가장 이른 시각 하나가 아니다');
    assert.match(g, /new MySqlCommand\(UsageGrassFirstSql, conn\)/, '연도 목록 SQL 을 읽기 스냅샷 연결로 부르지 않는다');
    assert.match(g, /firstYear = Convert\.ToDateTime\(o, CultureInfo\.InvariantCulture\)\.AddMinutes\(off\)\.Year;/, '처음 기록한 시각을 현지 해로 바꾸지 않는다');
    assert.match(g, /if \(withYears\) res\["years"\] = UsageGrassRules\.Years\(firstYear, today\);/, '연도 목록을 처음 기록한 해로 만들지 않거나 withYears 없는 요청에도 싣는다');
    assert.match(code(g), /if \(withYears\)\s*\{\s*await using var cmd = new MySqlCommand\(UsageGrassFirstSql, conn\);/, '연도 목록 SQL 을 withYears 없는 요청에도 돌린다(해를 바꿀 때마다 든다)');
    assert.match(g, /await using var conn = await OpenReadSnapshotAsync\(ct\);/, '읽기 스냅샷으로 열지 않는다');
    assert.ok(/actor_name 인덱스도 changed_at 으로 시작하는 인덱스도 없어[^\n]*전체 훑기/.test(db) && !/범위 스캔/.test(db), 'cal_project_change 전체 훑기를 받아들인 이유 주석이 없거나 틀렸다(범위 스캔)');
    //  읽기 전용: 쓰기 문장, 쓰기 연결, 구조 변경이 없다
    assert.ok(!/\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(c), '이 파일에 INSERT, UPDATE, DELETE 가 있다(읽기 전용이어야 한다)');
    assert.ok(!/\b(CREATE|ALTER|DROP|GRANT)\b/i.test(c), '이 파일에 구조나 권한 변경이 있다');
    assert.ok(!/WritePreambleSql|CommitWithGateAsync|BeginTransactionAsync/.test(c), '쓰기 연결이나 커밋을 쓴다');
    assert.ok(!/cal_leave/i.test(c), '휴가 표(cal_leave_*)를 읽는다');
  },
};

test('잔디H①: 판정(최근 1년 없음, 해 2000~올해와 1월 1일~12월 31일, 연도 목록, 현지 오프셋, 현지 0시를 UTC 로, 날짜별 묶기와 범위 밖 버림)', () => checks.rules(src.db));
test('잔디H요청: year 는 꼭 있고 정수 2000~올해, 범위는 1월 1일~12월 31일, withYears 는 true 일 때만, range 없음', () => checks.request(src.db));
test('잔디H②: usageGrassGet 은 메인 창 스위치에서만 RunUsageGrassAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다', () => checks.wiring(src.db, src.main, src.host));
test('잔디H③: 사람은 세션 신원만 쓰고 요청에서는 year, withYears 만 읽는다', () => checks.identity(src.db));
test('잔디H④: SQL 은 여섯 갈래(근태 둘, 개인 셋, 과제 하나)에 사람 조건과 범위 하한, 상한(오늘까지), 오프셋을 더해 날짜로 묶고, 연도 목록은 같은 갈래의 MIN 하나, 읽기 전용이며 휴가 표를 읽지 않는다', () => checks.sql(src.db));

test('잔디H⑤: 같은 이름의 활성 사용자가 둘 이상이면 과제 갈래의 이름을 비운다(두 SQL 모두)', () => checks.dupName(src.db));
test('잔디H⑥: usageGrassGet 은 fromWin == null 일 때만 돈다', () => checks.winGuard(src.main));
test('잔디H⑤판정: ProjectName 은 한 명이면 이름, 둘 이상이면 빈 이름', () => {
  //  C# 식을 그대로 옮겨 값을 본다(식 글자는 dupName 이 지킨다)
  const ProjectName = (name, n) => n > 1 ? '' : (name ?? '');
  assert.deepStrictEqual([ProjectName('김연구', 1), ProjectName('김연구', 2), ProjectName(null, 1)], ['김연구', '', '']);
});
test('변이H⑤⑥: 같은 이름 판정이나 창 가드를 빼면 검사가 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.dupName(mutate(D, 'sameNameActive > 1 ? "" : (name ?? "")', 'name ?? ""')), /이름을 비우지/);
  assert.throws(() => checks.dupName(mutate(D, 'WHERE name=@name AND is_active=1"', 'WHERE name=@name"')), /활성 사용자 수/);
  assert.throws(() => checks.identity(mutate(D, '                cmd.Parameters.AddWithValue("@name", prjName);\n                cmd.Parameters.AddWithValue("@off", off);', '                cmd.Parameters.AddWithValue("@name", me.Name ?? "");\n                cmd.Parameters.AddWithValue("@off", off);')), /prjName/);
  assert.throws(() => checks.identity(mutate(D, '                cmd.Parameters.AddWithValue("@name", prjName);\n                var o', '                cmd.Parameters.AddWithValue("@name", me.Name ?? "");\n                var o')), /prjName/);
  assert.throws(() => checks.winGuard(mutate(src.main, 'if (fromWin == null) _ = RunUsageGrassAsync(', '_ = RunUsageGrassAsync(')), /가드/);
});
test('변이H④연도: 연도 목록을 withYears 없는 요청에도 돌리거나 과제 MIN 을 전체 집계로 되돌리거나 주석을 범위 스캔으로 두면 ④ 가 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.sql(mutate(D, '            if (withYears)   // 연도 목록은', '            if (true)   // 연도 목록은')), /withYears 없는 요청에도/);
  assert.throws(() => checks.sql(mutate(D, '            if (withYears) res["years"] =', '            res["years"] =')), /withYears 없는 요청에도/);
  assert.throws(() => checks.sql(mutate(D, '                ["year"] = year,\n', '                ["range"] = "year",\n                ["year"] = year,\n')), /range 가 남았다/);
  assert.throws(() => checks.sql(mutate(D, "SELECT (SELECT changed_at FROM cal_project_change WHERE actor_name=@name AND @name <> '' ORDER BY change_no LIMIT 1)", "SELECT MIN(changed_at) FROM cal_project_change WHERE actor_name=@name AND @name <> ''")), /일찍 멈춤/);
  assert.throws(() => checks.sql(mutate(D, '이 갈래는 표 전체 훑기다.', '이 갈래는 범위 스캔이 된다.')), /전체 훑기/);
});

test('변이H①: 최근 1년 판정을 되살리거나 오프셋 방향, 범위 버림을 깨면 ① 이 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.rules(mutate(D, '        public const int YearMin = 2000;', '        public const int YearMin = 2000;\n        public const int Weeks = 53;')), /최근 1년/);
  assert.throws(() => checks.rules(mutate(D, 'year >= YearMin && year <= today.Year;', 'year >= YearMin;')), /2000~올해/);
  assert.throws(() => checks.rules(mutate(D, 'new DateTime(year, 12, 31)', 'new DateTime(year, 12, 1)')), /12월 31일/);
  assert.throws(() => checks.rules(mutate(D, 'Math.Max(YearMin, firstYear ?? hi)', 'firstYear ?? hi')), /2000 앞/);
  assert.throws(() => checks.rules(mutate(D, 'for (int y = hi; y >= lo; y--) list.Add(y);', 'for (int y = lo; y <= hi; y++) list.Add(y);')), /최근 해가 앞/);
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
test('변이H요청: 범위 거절 조건을 하나씩 빼면 요청 검사가 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.request(mutate(D, 'if (!q.TryGetProperty("year", out var yv) || yv.ValueKind', 'if (q.TryGetProperty("year", out var yv) && yv.ValueKind')), /해가 없거나/);
  assert.throws(() => checks.request(mutate(D, ' || !UsageGrassRules.YearOk(year, today))', ')')), /2000~올해/);
  assert.throws(() => checks.request(mutate(D, 'q.TryGetProperty("withYears", out var wv) && wv.ValueKind == JsonValueKind.True;', 'q.TryGetProperty("withYears", out var wv);')), /withYears 가 true/);
  assert.throws(() => checks.request(mutate(D, 'var (from, to) = UsageGrassRules.YearRange(year);', 'var (from, to) = (today.AddDays(-364), today);')), /1월 1일/);
  assert.throws(() => checks.request(mutate(D, '            bool withYears =', '            if (q.TryGetProperty("range", out _)) year = today.Year;\n            bool withYears =')), /range, recent/);
});
test('변이H③: 요청에서 사람을 읽거나 세션 신원을 빼면 ③ 이 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.identity(mutate(D, 'if (doc.RootElement.ValueKind != JsonValueKind.Object)', 'if (doc.RootElement.TryGetProperty("userId", out _) || doc.RootElement.ValueKind != JsonValueKind.Object)')), /year, withYears 밖의 칸/);
  assert.throws(() => checks.identity(mutateFirst(D, 'AddWithValue("@me", me.UserId);', 'AddWithValue("@me", 0);')), /세션 신원/);
  assert.throws(() => checks.identity(mutateFirst(D, 'AddWithValue("@name", me.Name ?? "");', 'AddWithValue("@name", "");')), /세션 이름/);
  assert.throws(() => checks.identity(mutateFirst(D, 'AddWithValue("@name", prjName);', 'AddWithValue("@name", "");')), /세션 이름/);
});
test('변이H④: 사람 조건, 범위 하한, 오프셋, 완료 조건을 빼거나 쓰기, 휴가 표를 넣으면 ④ 가 실패한다', () => {
  const D = src.db;
  assert.throws(() => checks.sql(mutate(D, 'FROM cal_entry WHERE user_id=@me AND', 'FROM cal_entry WHERE')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, 'actor_name=@name AND @name <> \'\' AND', 'actor_name=@name AND')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, 'FROM cal_report_weekly WHERE user_id=@me AND composed_at >= @fromUtc AND', 'FROM cal_report_weekly WHERE user_id=@me AND')), /범위 하한/);
  assert.throws(() => checks.sql(mutate(D, 'DATE_ADD(x.t, INTERVAL @off MINUTE)', 'x.t')), /오프셋/);
  assert.throws(() => checks.sql(mutate(D, 'AND done=1 AND completed_at IS NOT NULL AND', 'AND')), /사람 조건/);
  assert.throws(() => checks.sql(mutate(D, '"UNION ALL SELECT \'att\', composed_at FROM cal_report_weekly', '"UNION ALL SELECT \'per\', composed_at FROM cal_report_weekly')), /분류/);
  assert.throws(() => checks.sql(mutate(D, 'DateTime last = to < today ? to : today;', 'DateTime last = to;')), /오늘에서 자르지/);
  assert.throws(() => checks.sql(mutate(D, '"UNION ALL SELECT MIN(created_at) FROM cal_entry WHERE user_id=@me "', '"UNION ALL SELECT MIN(created_at) FROM cal_entry "')), /연도 목록 \d번째 갈래가 cal_entry/);
  assert.throws(() => checks.sql(mutate(D, '.AddMinutes(off).Year;', '.Year;')), /현지 해/);
  assert.throws(() => checks.sql(mutate(D, 'res["years"] = UsageGrassRules.Years(firstYear, today);', 'res["years"] = UsageGrassRules.Years(null, today);')), /처음 기록한 해/);
  assert.throws(() => checks.sql(mutate(D, 'await using var conn = await OpenReadSnapshotAsync(ct);', 'await using var conn = await OpenAsync(WritePreambleSql, ct);')), /읽기 스냅샷/);
  assert.throws(() => checks.sql(mutate(D, ') x GROUP BY x.k, d";', ') x GROUP BY x.k, d";\n        private const string Bad = "DELETE FROM cal_todo WHERE user_id=@me";')), /INSERT, UPDATE, DELETE/);
  assert.throws(() => checks.sql(mutate(D, ') x GROUP BY x.k, d";', ') x GROUP BY x.k, d";\n        private const string Bad = "SELECT 1 FROM cal_leave_year";')), /휴가 표/);
});
