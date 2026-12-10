// 휴가 계산기 호스트와 배포 정적 검사(docs/LEAVE-CALC.md 3절, 4절, 2026-12-10 다시 짬)
//
// 이 파일이 지키는 것:
//   ① 판정(LeaveRules): 기본 전체 12, 범위(전체 0~99.5, 0.5 단위, 해 2000~2100), 메모 40자(자르지 않고 거절),
//      날짜 목록(1~31개, yyyy-MM-dd, 모두 같은 해, 겹친 날짜는 하나). 휴가 종류는 코드에 없고 종류 표(cal_leave_kind)의 행이다.
//   ② 명령: 넷(leaveGet, leaveSetTotal, leaveSave, leaveDelete)은 메인 창 스위치에서만 RunLeaveAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다.
//      옛 명령(leaveAdjAdd, leaveAdjDel)은 어디에도 없다. 실DB 루프용 __reportSaveDebug 는 메인 창, 디버그 실행, 2090 년 이후 날짜만.
//   ③ 입력 확인: 쓰기 셋이 DB 를 열기 전에 판정 함수를 부르고, 사람은 세션 신원(me.UserId)만 쓴다. 메모가 글자가 아니면 거절한다.
//      고치기는 leaveSave 한 번(remove: 빠진 날, 같은 해, 1~31개)이고 같은 트랜잭션에서 넣기 전에 지운다(지우기 SQL 은 leaveDelete 와 같은 하나).
//   ④ SQL: 쓴 일수는 그해 cal_leave_day 줄의 종류 일수 합, 넣기는 쓰는 종류만이고 출처 직접, DELETE 는 키 칸 user_id 와 leave_date 하나, 쓰기는 관문 커밋.
//   ⑤ 보고 연결(LeaveReportHook): [휴가] 줄은 이름이 정확히 휴가이고 공식 과제가 아닌 줄, 시간이 쓰는 종류의 hours 와 같을 때만 넣거나 바꾼다(출처 근태, 메모는 그대로),
//      0시간과 맞지 않는 시간은 쓰지 않고 지우지도 않는다. 일간 저장(SaveDailyAsync)에서만, 같은 트랜잭션의 세이브포인트로 감싸 실패해도 보고는 커밋한다.
//      결과는 __reportDailySaved 의 leave 로 웹에 간다.
//   ⑥ 배포: 정본에 세 표(DROP 목록, 정의, 종류 두 줄), 없앤 표는 DROP 만, 권한(grants-calendar.sql, server-app-account.sql), 앱 구조 번호 27, 영구 삭제 판정의 기록 표.
//   (M) 변이: 위 검사마다 소스를 하나씩 깨면 같은 검사가 실패한다.
import { test, assert, readText, extractCsMember, stripCsComments } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = {
  ldb: readText(R('widget/LeaveDb.cs')),
  lhost: readText(R('widget/LeaveHost.cs')),
  hook: readText(R('widget/LeaveReportHook.cs')),
  rdb: readText(R('widget/ReportDb.cs')),
  main: readText(R('widget/MainWindow.xaml.cs')),
  gate: readText(R('widget/DbGate.cs')),
  pdb: readText(R('widget/ProjectDb.cs')),
  canon: readText(R('db/deploy/schema-calendar.sql')),
  grants: readText(R('db/deploy/grants-calendar.sql')),
  server: readText(R('db/deploy/server-app-account.sql')),
};
const code = (s) => stripCsComments(s);
const member = (s, sig) => extractCsMember(s, sig);
function mutate(text, find, repl) {
  const n = text.split(find).length - 1;
  assert.equal(n, 1, `변이 앵커가 ${n}번 나온다: ${find.slice(0, 80)}`);
  return text.replace(find, repl);
}
const LEAVE_CMDS = ['leaveGet', 'leaveSetTotal', 'leaveSave', 'leaveDelete'];
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(code(cs));
  assert.ok(m, `${name} 목록을 찾지 못했다`);
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}
const SIG = {
  dates: 'public static List<string> Dates(IReadOnlyList<string?> raw, out int year, out string? error)',
  memo: 'public static string? CleanMemo(string? s)',
  handle: 'public async Task<Dictionary<string, object?>> HandleLeaveAsync(string cmd, string rawJson)',
  year: 'private static int LeaveYear(JsonElement q)',
  num: 'private static decimal LeaveNum(JsonElement q, string key, string msg)',
  ldates: 'private static List<string> LeaveDates(JsonElement q, out int year, string key = "dates")',
  delrows: 'private static async Task LeaveDeleteRowsAsync(MySqlConnection conn, MySqlTransaction tx, Me me, List<string> dates, CancellationToken ct)',
  state: 'private static async Task<Dictionary<string, object?>> LeaveStateAsync(MySqlConnection conn, MySqlTransaction? tx, Me me, int year, CancellationToken ct)',
  write: 'private async Task<Dictionary<string, object?>> LeaveWriteAsync(int year, Func<MySqlConnection, MySqlTransaction, Me, string, Task> body, CancellationToken ct)',
  total: 'private Task<Dictionary<string, object?>> LeaveSetTotalAsync(int year, JsonElement q, CancellationToken ct)',
  save: 'private Task<Dictionary<string, object?>> LeaveSaveAsync(JsonElement q, CancellationToken ct)',
  del: 'private Task<Dictionary<string, object?>> LeaveDeleteAsync(JsonElement q, CancellationToken ct)',
  run: 'private async Task RunLeaveAsync(string cmd, string reqId, string raw)',
  dbg: 'private async Task RunReportSaveDebugAsync(string reqId, string raw)',
  hours: 'public static decimal LeaveHours(IReadOnlyList<ReportHourLine>? lines)',
  apply: 'public static async Task<LeaveHookResult> ApplyAsync(MySqlConnection conn, MySqlTransaction tx, int userId, DateTime date,',
  daily: 'public async Task<bool> SaveDailyAsync(',
  weekly: 'public async Task<bool> SaveWeeklyAsync(',
};

const checks = {
  //  ① 판정
  rules(ldb) {
    const c = code(ldb);
    const want = [
      ['public const decimal DefaultTotal = 12m;', '기본 전체 일수가 12 가 아니다'],
      ['public const decimal TotalMax = 99.5m;', '전체 상한이 99.5 가 아니다'],
      ['public const int MemoMax = 40;', '메모 상한이 40 이 아니다'],
      ['public const int YearMin = 2000, YearMax = 2100;', '해 범위가 2000~2100 이 아니다'],
      ['public const int DatesMax = 31;', '한 번에 넣는 날짜 상한이 31 이 아니다'],
      ['public static bool HalfStep(decimal d) => decimal.Truncate(d * 2m) == d * 2m;', '0.5 단위 판정이 다르다'],
      ['public static bool YearOk(int y) => y >= YearMin && y <= YearMax;', '해 판정이 다르다'],
      ['public static bool TotalOk(decimal t) => t >= 0m && t <= TotalMax && HalfStep(t);', '전체 판정(0 이상, 상한 이하, 0.5 단위)이 다르다'],
    ];
    for (const [s, msg] of want) assert.ok(c.includes(s), msg);
    assert.ok(!/(연차|반차)/.test(c.slice(c.indexOf('internal static class LeaveRules'), c.indexOf('internal sealed partial class ProjectCalendarDb'))), '판정 코드에 휴가 종류 이름이 박혀 있다(종류는 표의 행이다)');
    const d = member(ldb, SIG.dates);
    assert.match(d, /if \(raw\.Count == 0 \|\| raw\.Count > DatesMax\) \{ error = raw\.Count == 0 \? MsgDate : MsgDates; return outp; \}/, '날짜 수(1~31)를 보지 않는다');
    assert.match(d, /if \(!DateOk\(s, out var d\)\) \{ error = MsgDate; return outp; \}/, '날짜 글자를 확인하지 않는다');
    assert.match(d, /else if \(d\.Year != year\) \{ error = MsgDateYear; return outp; \}/, '날짜가 모두 같은 해인지 보지 않는다');
    assert.match(d, /if \(!outp\.Contains\(k\)\) outp\.Add\(k\);/, '겹친 날짜를 하나로 줄이지 않는다');
    assert.match(c, /TryParseExact\(s, "yyyy-MM-dd", CultureInfo\.InvariantCulture, DateTimeStyles\.None, out d\)\) return false;\s*return YearOk\(d\.Year\);/, '날짜를 yyyy-MM-dd 와 해 범위로 읽지 않는다');
    const cm = member(ldb, SIG.memo);
    assert.match(cm, /sb\.Append\(char\.IsControl\(ch\) \? ' ' : ch\);/, '메모의 줄바꿈과 제어 문자를 공백으로 바꾸지 않는다');
    assert.match(cm, /return n > MemoMax \? null : t;/, '메모가 40자를 넘을 때 거절(null)하지 않는다(자르면 안 된다)');
    assert.match(cm, /EnumerateRunes\(\)/, '메모 길이를 코드 포인트로 세지 않는다');
  },

  //  ② 명령과 창
  wiring(ldb, main, lhost) {
    assert.ok(code(ldb).includes('internal static readonly string[] LeaveCommands = { "leaveGet", "leaveSetTotal", "leaveSave", "leaveDelete" };'), 'LeaveCommands 가 넷이 아니다');
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      const s = hostSet(main, set);
      assert.deepStrictEqual([...LEAVE_CMDS, '__reportSaveDebug'].filter((c) => s.includes(c)), [], `${set} 에 휴가 명령이 있다(메인 창 전용)`);
    }
    const c = code(main);
    const m = /((?:\s*case "leave\w+":)+)\s*_ = RunLeaveAsync\(cmd, GetStr\(doc, "reqId"\), raw\);/.exec(c);
    assert.ok(m, '메인 창 스위치가 휴가 명령을 RunLeaveAsync 로 보내지 않는다');
    assert.deepStrictEqual([...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]).sort(), [...LEAVE_CMDS].sort(), '스위치의 휴가 명령이 넷이 아니다');
    assert.strictEqual((c.match(/RunLeaveAsync\(/g) || []).length, 1, 'RunLeaveAsync 를 부르는 곳이 스위치 한 곳이 아니다');
    for (const s of [main, ldb, lhost]) assert.ok(!/leaveAdj(Add|Del)/.test(code(s)), '옛 명령(leaveAdjAdd, leaveAdjDel)이 남았다');
    const run = member(lhost, SIG.run);
    assert.match(run, /HandleLeaveAsync\(cmd, raw\)/, 'RunLeaveAsync 가 HandleLeaveAsync 로 넘기지 않는다');
    assert.match(run, /ReplyOnUi\(reqId, r\);/, 'RunLeaveAsync 가 회신하지 않는다');
    const h = member(ldb, SIG.handle);
    for (const [k, f] of [['leaveGet', 'LeaveGetAsync(LeaveYear(q), ct)'], ['leaveSetTotal', 'LeaveSetTotalAsync(LeaveYear(q), q, ct)'], ['leaveSave', 'LeaveSaveAsync(q, ct)'], ['leaveDelete', 'LeaveDeleteAsync(q, ct)']]) {
      assert.ok(h.includes(`"${k}" => await ${f},`), `HandleLeaveAsync 가 ${k} 를 ${f} 로 보내지 않는다`);
    }
    //  실DB 루프용 보고 저장: 메인 창(fromWin 없음)에서만, 디버그 실행에서만, 2090 년 이후 날짜만
    assert.match(c, /case "__reportSaveDebug":\s*if \(fromWin == null\) _ = RunReportSaveDebugAsync\(GetStr\(doc, "reqId"\), raw\);/, '__reportSaveDebug 가 메인 창 전용이 아니다');
    const dbg = member(lhost, SIG.dbg);
    assert.ok(dbg.indexOf('if (!DbFault.Enabled)') >= 0 && dbg.indexOf('if (!DbFault.Enabled)') < dbg.indexOf('SaveDailyReport('), '__reportSaveDebug 가 배포 실행에서도 보고를 쓴다');
    assert.match(dbg, /\|\| d\.Year < 2090\)/, '__reportSaveDebug 가 2090 년 이전 날짜(실제 보고)를 받는다');
  },

  //  ③ 입력 확인과 신원
  validation(ldb) {
    assert.match(member(ldb, SIG.year), /v\.ValueKind != JsonValueKind\.Number \|\| !v\.TryGetInt32\(out int y\) \|\| !LeaveRules\.YearOk\(y\)/, '해를 숫자와 범위로 확인하지 않는다');
    assert.match(member(ldb, SIG.num), /v\.ValueKind != JsonValueKind\.Number/, '숫자 칸에 글자 숫자를 받는다');
    const ld = member(ldb, SIG.ldates);
    assert.match(ld, /if \(e\.ValueKind != JsonValueKind\.String\) throw new PcFail\(Kind\.Invalid, LeaveRules\.MsgDate\);/, '날짜 목록의 칸이 글자인지 보지 않는다');
    assert.match(ld, /var dates = LeaveRules\.Dates\(raw, out year, out string\? err\);\s*if \(err != null\) throw new PcFail\(Kind\.Invalid, err\);/, '날짜 목록을 판정 함수로 확인하지 않는다');
    const st = member(ldb, SIG.total);
    assert.ok(st.indexOf('if (!LeaveRules.TotalOk(total)) throw new PcFail(Kind.Invalid, LeaveRules.MsgTotal);') >= 0 &&
      st.indexOf('if (!LeaveRules.TotalOk(total))') < st.indexOf('LeaveWriteAsync('), '전체를 DB 를 열기 전에 확인하지 않는다');
    const sv = member(ldb, SIG.save), w = sv.indexOf('LeaveWriteAsync(');
    for (const [s, msg] of [
      ['var dates = LeaveDates(q, out int year);', '넣을 날짜'],
      ['|| !kv.TryGetInt32(out int kind) || kind <= 0 || kind > 255)', '종류 번호'],
      ['string memo = LeaveRules.CleanMemo(memoRaw) ?? throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);', '메모'],
      ['if (mv.ValueKind != JsonValueKind.String) throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);', '글자가 아닌 메모'],
      ['remove = LeaveDates(q, out int ry, "remove");', '지울 날짜(remove)'],
      ['if (ry != year) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);', '지울 날짜와 넣을 날짜가 같은 해인지'],
    ]) { const i = sv.indexOf(s); assert.ok(i >= 0 && i < w, `${msg}를 DB 를 열기 전에 확인하지 않는다`); }
    assert.ok(!/mv\.ValueKind == JsonValueKind\.String \? mv\.GetString\(\) : ""/.test(sv), '글자가 아닌 메모를 빈 값으로 삼킨다(거절해야 한다)');
    assert.match(sv, /remove\.RemoveAll\(d => dates\.Contains\(d\)\);/, '넣을 날과 겹친 날도 지운다');
    //  지우기는 넣기와 같은 트랜잭션(LeaveWriteAsync 의 본문)에서 넣기 전에, leaveDelete 와 같은 지우기 함수로
    const rmAt = sv.indexOf('if (remove.Count > 0) await LeaveDeleteRowsAsync(conn, tx, me, remove, ct);');
    assert.ok(rmAt > w && rmAt < sv.indexOf('INSERT INTO cal_leave_day'), '고치기의 빠진 날을 넣기와 같은 트랜잭션에서 넣기 전에 지우지 않는다');
    const dl = member(ldb, SIG.del);
    assert.match(dl, /return LeaveWriteAsync\(year, \(conn, tx, me, now\) => LeaveDeleteRowsAsync\(conn, tx, me, dates, ct\), ct\);/, 'leaveDelete 가 같은 지우기 함수를 쓰지 않는다');
    assert.ok(dl.indexOf('var dates = LeaveDates(q, out int year);') >= 0 && dl.indexOf('var dates = LeaveDates(q, out int year);') < dl.indexOf('LeaveWriteAsync('), '지울 날짜를 DB 를 열기 전에 확인하지 않는다');
    //  사람은 세션 신원만. 웹이 보낸 사용자 값을 읽지 않는다
    assert.ok(!/TryGetProperty\("(user|userId|user_id|loginId|login|src)"/.test(code(ldb)), '웹이 보낸 사용자 값이나 출처를 읽는다(세션 신원만, 출처는 늘 직접)');
    const lw = member(ldb, SIG.write);
    assert.match(lw, /string login = SessionLoginId\(\);/, '쓰기가 세션 신원으로 사람을 정하지 않는다');
    assert.match(lw, /var me = await IdentityAsync\(conn, tx, login, ct\);/, '쓰기가 활성 사용자 신원을 보지 않는다');
  },

  //  ④ SQL
  sql(ldb) {
    const c = code(ldb);
    const stt = member(ldb, SIG.state);
    assert.match(stt, /decimal total = LeaveRules\.DefaultTotal;/, '그해 행이 없을 때 전체가 기본값이 아니다');
    assert.ok(stt.includes('"SELECT kind_code, name, days, is_active FROM cal_leave_kind ORDER BY sort_order, kind_code"'), '회신의 종류 목록을 종류 표에서 읽지 않는다');
    assert.ok(stt.includes('"SELECT leave_date, kind_code, memo, src FROM cal_leave_day WHERE user_id=@me AND leave_date >= @from AND leave_date < @to ORDER BY leave_date DESC"'),
      '그해 휴가 줄을 키 칸(user_id, leave_date) 범위로 읽지 않는다');
    assert.match(stt, /used \+= kindDays\.TryGetValue\(code, out var kd\) \? kd : 0m;/, '쓴 일수가 줄의 종류 일수 합이 아니다');
    assert.match(stt, /\["src"\] = src == LeaveReportHook\.SrcReport \? "att" : "me",/, '줄의 출처(근태, 직접)를 회신에 싣지 않는다');
    assert.match(stt, /\["kinds"\] = kinds,/, '회신에 종류 목록이 없다(웹이 종류 단추를 만든다)');
    assert.ok(!/cal_report_daily/.test(c), '계산기가 보고 표를 읽는다(한 방향이어야 한다)');
    const sv = code(member(ldb, SIG.save));
    assert.ok(sv.includes('"SELECT COUNT(*) FROM cal_leave_kind WHERE kind_code=@k AND is_active=1"'), '넣기가 쓰는 종류인지 보지 않는다');
    assert.ok(sv.includes('"ON DUPLICATE KEY UPDATE kind_code=@k, memo=@m, src=@src, updated_at=@now"'), '넣기가 키 칸(user_id, leave_date) 넣기 또는 바꾸기가 아니다');
    assert.ok(sv.includes('P("@src", LeaveReportHook.SrcManual)'), '계산기에서 넣은 줄의 출처가 직접이 아니다');
    const dels = [...c.matchAll(/DELETE FROM (\w+)([^"]*)"/g)];
    assert.strictEqual(dels.length, 1, 'DELETE 가 휴가 줄 지우기 하나가 아니다');
    assert.strictEqual(dels[0][0], 'DELETE FROM cal_leave_day WHERE user_id=@me AND leave_date IN ("', '휴가 줄 지우기가 키 칸 user_id 와 leave_date 조건이 아니다');
    assert.ok(code(member(ldb, SIG.delrows)).includes('"DELETE FROM cal_leave_day WHERE user_id=@me AND leave_date IN ("'), '지우기 SQL 이 지우기 함수 하나에 있지 않다');
    assert.ok(!/\bUPDATE cal_\w+ SET\b/.test(c), '휴가 코드에 따로 UPDATE 문이 있다(넣기 또는 바꾸기 하나)');
    assert.ok(c.includes('"ON DUPLICATE KEY UPDATE total_days=@t, updated_at=@now"'), '전체 저장이 키 칸(user_id, leave_year) 넣기 또는 바꾸기가 아니다');
    const lw = member(ldb, SIG.write);
    assert.ok(lw.indexOf('LeaveStateAsync(conn, tx, me, year, ct)') < lw.indexOf('await CommitWithGateAsync(conn, tx, ct);') && lw.includes('await CommitWithGateAsync(conn, tx, ct);'), '쓰기가 관문 커밋을 거치지 않거나 새 상태를 커밋 뒤에 읽는다');
    assert.match(lw, /catch \{ await SafeRollbackAsync\(tx\); throw; \}/, '쓰기 실패 때 되돌리지 않는다');
  },

  //  ⑤ 보고 연결
  hook(s) {
    const hc = code(s.hook);
    assert.match(hc, /public const string LeaveTaskName = "휴가";/, '[휴가] 줄 이름이 휴가가 아니다');
    const lh = member(s.hook, SIG.hours);
    assert.match(lh, /if \(h == null \|\| h\.ProjectUid != null\) continue;/, '공식 과제 줄도 [휴가] 로 센다(기본 과제만이어야 한다)');
    assert.match(lh, /if \(!string\.Equals\(\(h\.TaskName \?\? ""\)\.Trim\(\), LeaveTaskName, StringComparison\.Ordinal\)\) continue;/, '[휴가] 줄을 이름이 정확히 휴가인 줄로 거르지 않는다');
    assert.match(lh, /sum \+= h\.Hours;/, '[휴가] 줄 여럿의 시간을 더하지 않는다');
    const ap = member(s.hook, SIG.apply);
    assert.match(ap, /if \(hours <= 0m\) return LeaveHookResult\.None;/, '0시간이나 [휴가] 줄이 없을 때 아무것도 하지 않고 돌아가지 않는다');
    assert.ok(ap.includes('"SELECT kind_code, name FROM cal_leave_kind WHERE is_active = 1 AND hours = @h ORDER BY sort_order, kind_code LIMIT 1"'), '종류를 쓰는 종류의 hours 와 같은 것으로 고르지 않는다');
    assert.match(ap, /if \(kind <= 0\) return new LeaveHookResult\(hours, null, false, false\);/, '맞는 종류가 없을 때 쓰지 않고 시간만 남기지 않는다');
    assert.ok(ap.includes(`"INSERT INTO cal_leave_day (user_id, leave_date, kind_code, memo, src, created_at, updated_at) VALUES (@u, @d, @k, '', @src, @now, @now) " +`), '그날 줄 넣기가 다르다');
    assert.ok(ap.includes('"ON DUPLICATE KEY UPDATE kind_code=@k, src=@src, updated_at=@now"'), '다시 보내면 종류와 출처(근태)로 바꾸고 메모는 두어야 한다');
    assert.match(ap, /cmd\.Parameters\.AddWithValue\("@src", SrcReport\);/, '보고가 넣은 줄의 출처가 근태가 아니다');
    assert.ok(!/\bDELETE\b/.test(hc), '보고 연결이 휴가 줄을 지운다(지우지 않아야 한다)');
    assert.ok(!/(8\.00|4\.00|8m|4m)\b/.test(hc), '보고 연결에 종류 시간이 박혀 있다(종류 표의 hours 다)');
    //  일간 저장에서만, 세이브포인트로 감싸고 커밋 전에
    const rc = code(s.rdb);
    assert.strictEqual((rc.match(/LeaveReportHook\.ApplyAsync\(/g) || []).length, 1, '보고 연결을 부르는 곳이 한 곳이 아니다');
    const daily = code(member(s.rdb, SIG.daily)), weekly = code(member(s.rdb, SIG.weekly));
    assert.ok(!/LeaveReportHook/.test(weekly), '주간 저장도 휴가 기록에 넣는다(일간만이어야 한다)');
    const sp = daily.indexOf('await tx.SaveAsync("leave_hook", cts.Token);'), ap2 = daily.indexOf('LastLeave = await LeaveReportHook.ApplyAsync(conn, tx, userId, date.Value, lines, cts.Token);');
    const rel = daily.indexOf('await tx.ReleaseAsync("leave_hook", cts.Token);'), rb = daily.indexOf('try { await tx.RollbackAsync("leave_hook", cts.Token); }'), cm = daily.indexOf('await tx.CommitAsync(cts.Token);');
    assert.ok(sp >= 0 && ap2 > sp && rel > ap2, '보고 연결이 세이브포인트 안에서 돌지 않는다');
    assert.ok(rb > rel && cm > rb, '보고 연결이 실패하면 세이브포인트로 되돌리고 보고를 커밋하지 않는다');
    assert.ok(daily.indexOf('if (lh > 0m)') >= 0 && daily.indexOf('if (lh > 0m)') < sp, '[휴가] 시간이 없을 때도 세이브포인트를 만든다');
    assert.match(daily, /bool saved = false;\s*try\s*\{\s*await tx\.SaveAsync\("leave_hook", cts\.Token\);\s*saved = true;/, '세이브포인트 만들기가 try 밖이다(만들지 못하면 보고 저장까지 실패한다)');
    assert.match(daily, /if \(saved\)\s*\{\s*try \{ await tx\.RollbackAsync\("leave_hook", cts\.Token\); \}/, '세이브포인트를 만들지 못했는데도 그 지점으로 되돌린다');
    assert.match(daily, /LastLeave = new LeaveHookResult\(lh, null, false, true\);/, '보고 연결 실패를 결과에 남기지 않는다');
    assert.match(daily, /if \(lost\)\s*\{\s*try \{ await tx\.RollbackAsync\(CancellationToken\.None\); \} catch \{\s*\}\s*withLeave = false;\s*continue;\s*\}/, '트랜잭션을 잃으면 휴가 기록 없이 보고만 다시 쓰지 않는다');
    //  결과는 __reportDailySaved 의 leave 로
    const mc = code(s.main);
    assert.match(mc, /var lv = db\.LastLeave;/, '저장 뒤 보고 연결 결과를 읽지 않는다');
    assert.ok(mc.includes('object? leave = lv.Hours > 0m ? new { hours = (double)lv.Hours, kind = lv.Kind, applied = lv.Applied, failed = lv.Failed } : null;'), '웹에 보낼 휴가 결과 모양이 다르다');
    assert.ok(mc.includes('JsonSerializer.Serialize(new { date, status = st, overtime = ot, leave })'), '__reportDailySaved 에 휴가 결과가 실리지 않는다');
  },

  //  ⑥ 배포와 구조
  deploy(s) {
    assert.match(s.gate, /public const int AppStructureVersion = 27;/, '앱 구조 번호가 27 이 아니다');
    const T3 = ['cal_leave_kind', 'cal_leave_year', 'cal_leave_day'];
    for (const t of T3) {
      assert.ok(new RegExp(`^DROP TABLE IF EXISTS ${t};`, 'm').test(s.canon), `정본 DROP 목록에 ${t} 가 없다`);
      assert.ok(s.canon.includes(`CREATE TABLE ${t} (`), `정본에 ${t} 정의가 없다`);
    }
    assert.ok(s.canon.indexOf('DROP TABLE IF EXISTS cal_leave_day;') < s.canon.indexOf('DROP TABLE IF EXISTS cal_leave_kind;'), '정본 DROP 순서가 자식(cal_leave_day) 먼저가 아니다');
    assert.ok(s.canon.indexOf('CREATE TABLE cal_leave_kind (') < s.canon.indexOf('CREATE TABLE cal_leave_day ('), '정본에서 종류 표(FK 부모)를 기록 표보다 늦게 만든다');
    assert.match(s.canon, /^DROP TABLE IF EXISTS cal_leave_adjust;/m, '없앤 표 cal_leave_adjust 를 개발 DB 에서 지우는 DROP 이 없다');
    assert.ok(!s.canon.includes('CREATE TABLE cal_leave_adjust'), '정본이 없앤 표 cal_leave_adjust 를 만든다');
    assert.ok(s.canon.includes("(1, '연차', 1.00, 8.00, 10, 1),\n  (2, '반차', 0.50, 4.00, 20, 1)\n  ON DUPLICATE KEY UPDATE kind_code = kind_code;"), '정본에 휴가 종류 두 줄(연차 1일 8시간, 반차 0.5일 4시간)이 없다');
    const g = s.grants.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n'), v = s.server.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.match(g, /^GRANT SELECT ON taskmgr\.cal_leave_kind TO 'taskmgr_app'@'%';$/m, 'grants-calendar.sql 에 cal_leave_kind 권한(SELECT)이 없다');
    assert.match(g, /^GRANT SELECT, INSERT, UPDATE ON taskmgr\.cal_leave_year   TO 'taskmgr_app'@'%';$/m, 'grants-calendar.sql 에 cal_leave_year 권한(SELECT, INSERT, UPDATE)이 없다');
    assert.match(g, /^GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr\.cal_leave_day TO 'taskmgr_app'@'%';$/m, 'grants-calendar.sql 에 cal_leave_day 권한(SELECT, INSERT, UPDATE, DELETE)이 없다');
    assert.match(v, /^GRANT SELECT ON `taskcalendar`\.`cal_leave_kind` TO 'taskmgr_app'@'%';$/m, 'server-app-account.sql 에 cal_leave_kind 권한이 없다');
    assert.match(v, /^GRANT SELECT, INSERT, UPDATE ON `taskcalendar`\.`cal_leave_year` TO 'taskmgr_app'@'%';$/m, 'server-app-account.sql 에 cal_leave_year 권한이 없다');
    assert.match(v, /^GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`\.`cal_leave_day` TO 'taskmgr_app'@'%';$/m, 'server-app-account.sql 에 cal_leave_day 권한이 없다');
    for (const x of [g, v]) {
      assert.ok(!/(INSERT|UPDATE|DELETE)[^;]*cal_leave_kind/i.test(x), '휴가 종류 표에 쓰기 권한을 준다(앱은 읽기만)');
      assert.ok(!/DELETE[^;]*cal_leave_year/i.test(x), '전체 휴가 표에 DELETE 를 준다(행을 지우지 않는다)');
      assert.ok(!/cal_leave_adjust/.test(x), '없앤 표 cal_leave_adjust 의 권한이 남았다');
    }
    //  휴가 기록이 있는 사람은 영구 삭제하지 않는다(기록 표). 종류 표는 사람을 가리키지 않는다
    const u = /private static readonly string\[\] UserRecordTables =\s*\{([\s\S]*?)\};/.exec(code(s.pdb));
    assert.ok(u, 'UserRecordTables 를 찾지 못했다');
    for (const t of ['cal_leave_year', 'cal_leave_day']) assert.ok(u[1].includes(`"${t}"`), `영구 삭제 판정의 기록 표에 ${t} 가 없다`);
    assert.ok(!/cal_leave_(kind|adjust)/.test(u[1]), '영구 삭제 판정의 기록 표에 종류 표나 없앤 표가 있다');
  },
};

test('휴가H①: 판정(기본 12, 범위, 0.5 단위, 해, 메모 40자 거절, 날짜 1~31개 같은 해, 종류 이름은 코드에 없다)', () => checks.rules(src.ldb));
test('휴가H②: 명령 넷은 메인 창 스위치에서만 RunLeaveAsync 로, 옛 명령 없음, __reportSaveDebug 는 메인 창과 디버그 실행과 2090 년 이후만', () => checks.wiring(src.ldb, src.main, src.lhost));
test('휴가H③: 쓰기 셋은 DB 를 열기 전에 입력을 확인하고 사람은 세션 신원만 쓴다', () => checks.validation(src.ldb));
test('휴가H④: 쓴 일수는 종류 일수 합, 넣기는 쓰는 종류만 출처 직접, DELETE 는 키 칸 user_id 와 leave_date 하나, 관문 커밋, 보고 표를 읽지 않는다', () => checks.sql(src.ldb));
test('휴가H⑤: 보고 연결은 [휴가] 시간이 종류 hours 와 같을 때만 넣고(출처 근태, 메모 그대로) 지우지 않으며, 일간 저장의 세이브포인트 안, 결과는 웹으로', () => checks.hook(src));
test('휴가H⑥: 앱 구조 27, 정본의 세 표와 종류 두 줄, 없앤 표는 DROP 만, 권한(종류 SELECT, 전체 SELECT INSERT UPDATE, 기록 SELECT INSERT UPDATE DELETE), 기록 표', () => checks.deploy(src));

test('변이H①: 기본값, 범위, 날짜 수와 같은 해, 겹친 날짜, 메모 거절을 깨면 ① 이 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.rules(mutate(L, 'public const decimal DefaultTotal = 12m;', 'public const decimal DefaultTotal = 15m;')), /12 가 아니다/);
  assert.throws(() => checks.rules(mutate(L, 't >= 0m && t <= TotalMax && HalfStep(t)', 't >= 0m && t <= TotalMax')), /전체 판정/);
  assert.throws(() => checks.rules(mutate(L, 'public const int DatesMax = 31;', 'public const int DatesMax = 366;')), /31 이 아니다/);
  assert.throws(() => checks.rules(mutate(L, '                else if (d.Year != year) { error = MsgDateYear; return outp; }\n', '')), /같은 해/);
  assert.throws(() => checks.rules(mutate(L, '                if (!outp.Contains(k)) outp.Add(k);', '                outp.Add(k);')), /하나로/);
  assert.throws(() => checks.rules(mutate(L, 'return n > MemoMax ? null : t;', 'return n > MemoMax ? t.Substring(0, MemoMax) : t;')), /거절/);
  assert.throws(() => checks.rules(mutate(L, 'public const int DatesMax = 31;', 'public const int DatesMax = 31; public const string Annual = "연차";')), /종류 이름/);
});
test('변이H②: 창 허용 목록에 휴가 명령을 넣거나 스위치에서 하나를 빼거나 디버그 문을 넓히면 ② 가 실패한다', () => {
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "leaveGet",'), src.lhost), /PeerWinCommands/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit",', '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit", "leaveSave",'), src.lhost), /AttendWinCommands/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"broadcastSend", "broadcastList",', '"broadcastSend", "broadcastList", "leaveSetTotal",'), src.lhost), /AdminWinCommands/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, 'case "leaveDelete":', 'case "leaveDeleteX":'), src.lhost), /넷이 아니다/);
  assert.throws(() => checks.wiring(mutate(src.ldb, '"leaveDelete" => await LeaveDeleteAsync(q, ct),', '"leaveDelete" => await LeaveGetAsync(LeaveYear(q), ct),'), src.main, src.lhost), /leaveDelete/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, 'if (fromWin == null) _ = RunReportSaveDebugAsync(', '_ = RunReportSaveDebugAsync('), src.lhost), /메인 창 전용/);
  assert.throws(() => checks.wiring(src.ldb, src.main, mutate(src.lhost, ' || d.Year < 2090)', ')')), /2090/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, 'case "leaveDelete":', 'case "leaveAdjDel":\n                    case "leaveDelete":'), src.lhost), /넷이 아니다|옛 명령/);
});
test('변이H③: 입력 확인을 빼거나 웹이 보낸 사용자 값을 읽으면 ③ 이 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.validation(mutate(L, '            if (!LeaveRules.TotalOk(total)) throw new PcFail(Kind.Invalid, LeaveRules.MsgTotal);\n', '')), /전체를/);
  assert.throws(() => checks.validation(mutate(L, '|| !kv.TryGetInt32(out int kind) || kind <= 0 || kind > 255)', '|| !kv.TryGetInt32(out int kind))')), /종류 번호/);
  assert.throws(() => checks.validation(mutate(L, '            if (err != null) throw new PcFail(Kind.Invalid, err);\n', '')), /판정 함수/);
  assert.throws(() => checks.validation(mutate(L, '            string? memoRaw = "";\n', '            var who = q.TryGetProperty("userId", out var uv); string? memoRaw = "";\n')), /세션 신원만/);
  assert.throws(() => checks.validation(mutate(L, '                if (mv.ValueKind != JsonValueKind.String) throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);\n                memoRaw = mv.GetString();',
    '                memoRaw = mv.ValueKind == JsonValueKind.String ? mv.GetString() : "";')), /글자가 아닌 메모/);
  assert.throws(() => checks.validation(mutate(L, '                if (ry != year) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);\n', '')), /같은 해인지/);
  assert.throws(() => checks.validation(mutate(L, '                remove.RemoveAll(d => dates.Contains(d));\n', '')), /겹친 날/);
  assert.throws(() => checks.validation(mutate(L, '                if (remove.Count > 0) await LeaveDeleteRowsAsync(conn, tx, me, remove, ct);\n', '')), /같은 트랜잭션/);
});
test('변이H④: 종류 일수 합, 쓰는 종류 확인, 출처, 지우기 키 조건, 관문 커밋을 깨면 ④ 가 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.sql(mutate(L, 'used += kindDays.TryGetValue(code, out var kd) ? kd : 0m;', 'used += 1m;')), /종류 일수 합/);
  assert.throws(() => checks.sql(mutate(L, '"SELECT COUNT(*) FROM cal_leave_kind WHERE kind_code=@k AND is_active=1"', '"SELECT COUNT(*) FROM cal_leave_kind WHERE kind_code=@k"')), /쓰는 종류/);
  assert.throws(() => checks.sql(mutate(L, 'P("@src", LeaveReportHook.SrcManual)', 'P("@src", LeaveReportHook.SrcReport)')), /직접/);
  assert.throws(() => checks.sql(mutate(L, '"DELETE FROM cal_leave_day WHERE user_id=@me AND leave_date IN ("', '"DELETE FROM cal_leave_day WHERE leave_date IN ("')), /키 칸 user_id 와 leave_date/);
  assert.throws(() => checks.sql(mutate(L, '                await CommitWithGateAsync(conn, tx, ct);\n                return state;', '                await tx.CommitAsync(ct);\n                return state;')), /관문 커밋/);
  assert.throws(() => checks.sql(mutate(L, '            decimal total = LeaveRules.DefaultTotal;\n', '            decimal total = 0m;\n')), /기본값/);
});
test('변이H⑤: [휴가] 거르기, 0시간 멈춤, 종류 고르기, 메모 지키기, 세이브포인트, 일간만, 웹 결과를 깨면 ⑤ 가 실패한다', () => {
  const H = src.hook, D = src.rdb;
  assert.throws(() => checks.hook({ ...src, hook: mutate(H, '                if (h == null || h.ProjectUid != null) continue;', '                if (h == null) continue;') }), /공식 과제/);
  assert.throws(() => checks.hook({ ...src, hook: mutate(H, '            if (hours <= 0m) return LeaveHookResult.None;\n', '') }), /0시간/);
  assert.throws(() => checks.hook({ ...src, hook: mutate(H, 'WHERE is_active = 1 AND hours = @h ORDER BY', 'WHERE is_active = 1 AND hours <= @h ORDER BY') }), /hours 와 같은/);
  assert.throws(() => checks.hook({ ...src, hook: mutate(H, '"ON DUPLICATE KEY UPDATE kind_code=@k, src=@src, updated_at=@now"', '"ON DUPLICATE KEY UPDATE kind_code=@k, memo=\'\', src=@src, updated_at=@now"') }), /메모는 두어야/);
  assert.throws(() => checks.hook({ ...src, hook: mutate(H, '            string now = DateTime.UtcNow.ToString(', '            await using (var dc = new MySqlCommand("DELETE FROM cal_leave_day WHERE user_id=@u AND leave_date=@d", conn, tx)) { }\n            string now = DateTime.UtcNow.ToString(') }), /지운다/);
  assert.throws(() => checks.hook({ ...src, rdb: mutate(D, '                            await tx.SaveAsync("leave_hook", cts.Token);\n', '') }), /세이브포인트/);
  assert.throws(() => checks.hook({ ...src, rdb: mutate(D, '                                try { await tx.RollbackAsync("leave_hook", cts.Token); }', '                                try { await tx.RollbackAsync(cts.Token); }') }), /되돌리고/);
  assert.throws(() => checks.hook({ ...src, rdb: mutate(D, '                            withLeave = false;\n', '') }), /보고만 다시/);
  assert.throws(() => checks.hook({ ...src, rdb: mutate(D, '                            bool saved = false;\n                            try\n                            {\n                                await tx.SaveAsync("leave_hook", cts.Token);\n',
    '                            bool saved = false;\n                            await tx.SaveAsync("leave_hook", cts.Token);\n                            try\n                            {\n') }), /try 밖/);
  assert.throws(() => checks.hook({ ...src, rdb: mutate(D, '                                if (saved)\n', '                                if (true)\n') }), /만들지 못했는데도/);
  assert.throws(() => checks.hook({ ...src, main: mutate(src.main, 'new { date, status = st, overtime = ot, leave }', 'new { date, status = st, overtime = ot }') }), /휴가 결과가 실리지/);
});
test('변이H⑥: 구조 번호, 정본 DROP, 종류 두 줄, 권한, 기록 표를 깨면 ⑥ 이 실패한다', () => {
  assert.throws(() => checks.deploy({ ...src, gate: mutate(src.gate, 'public const int AppStructureVersion = 27;', 'public const int AppStructureVersion = 26;') }), /27 이 아니다/);
  assert.throws(() => checks.deploy({ ...src, canon: mutate(src.canon, 'DROP TABLE IF EXISTS cal_leave_day;', '-- DROP TABLE IF EXISTS cal_leave_day;') }), /DROP 목록에 cal_leave_day/);
  assert.throws(() => checks.deploy({ ...src, canon: mutate(src.canon, "(2, '반차', 0.50, 4.00, 20, 1)\n  ON DUPLICATE", "(2, '반차', 0.50, 4.00, 20, 1)\n  ON  DUPLICATE") }), /두 줄/);
  assert.throws(() => checks.deploy({ ...src, grants: mutate(src.grants, "GRANT SELECT ON taskmgr.cal_leave_kind TO 'taskmgr_app'@'%';", "GRANT SELECT, INSERT ON taskmgr.cal_leave_kind TO 'taskmgr_app'@'%';") }), /cal_leave_kind 권한|읽기만/);
  assert.throws(() => checks.deploy({ ...src, server: mutate(src.server, "GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_leave_day` TO 'taskmgr_app'@'%';", "GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_leave_day` TO 'taskmgr_app'@'%';") }), /cal_leave_day 권한/);
  assert.throws(() => checks.deploy({ ...src, pdb: mutate(src.pdb, '"cal_leave_year", "cal_leave_day",', '"cal_leave_year",') }), /기록 표에 cal_leave_day/);
});
