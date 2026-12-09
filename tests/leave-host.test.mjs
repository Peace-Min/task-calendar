// 휴가 계산기 호스트와 배포 정적 검사(docs/LEAVE-CALC.md 3절, 4절, 2026-12-09)
//
// 이 파일이 지키는 것:
//   ① 판정(LeaveRules): 기본 전체 12, 범위(전체 0~99.5, 보정 -30~30 이고 0 아님, 0.5 단위, 해 2000~2100), 내용 40자(자르지 않고 거절),
//      근태 코드(휴가 '6' 1일, 반차 '12' 0.5일, 그 밖은 세지 않음), 보정 날짜는 고른 해 안.
//   ② 명령: 넷(leaveGet, leaveSetTotal, leaveAdjAdd, leaveAdjDel)은 메인 창 스위치에서만 RunLeaveAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다.
//   ③ 입력 확인: 쓰기 셋이 DB 를 열기 전에 판정 함수를 부르고, 사람은 세션 신원(me.UserId)만 쓴다.
//   ④ SQL: 쓴 일수는 cal_report_daily(그 사람, 그 해, status '6' '12')에서 읽고, DELETE 는 키 칸 adj_no 와 user_id, 쓰기는 관문 커밋, 보정 줄 상한 200.
//   ⑤ 배포: 정본에 두 표(DROP 목록, 정의), 권한(grants-calendar.sql, server-app-account.sql), 앱 구조 번호 27, 영구 삭제 판정의 기록 표.
//   (M) 변이: 위 검사마다 소스를 하나씩 깨면 같은 검사가 실패한다.
import { test, assert, readText, extractCsMember, stripCsComments } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = {
  ldb: readText(R('widget/LeaveDb.cs')),
  lhost: readText(R('widget/LeaveHost.cs')),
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
const LEAVE_CMDS = ['leaveGet', 'leaveSetTotal', 'leaveAdjAdd', 'leaveAdjDel'];
function hostSet(cs, name) {
  const m = new RegExp(`internal static readonly HashSet<string> ${name} = new\\(StringComparer\\.Ordinal\\)\\s*\\{([^}]*)\\}`).exec(code(cs));
  assert.ok(m, `${name} 목록을 찾지 못했다`);
  return [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]);
}

const checks = {
  //  ① 판정
  rules(ldb) {
    const c = code(ldb);
    const want = [
      ['public const decimal DefaultTotal = 12m;', '기본 전체 일수가 12 가 아니다'],
      ['public const decimal TotalMax = 99.5m;', '전체 상한이 99.5 가 아니다'],
      ['public const decimal AdjMax = 30m;', '보정 상한이 30 이 아니다'],
      ['public const int MemoMax = 40;', '내용 상한이 40 이 아니다'],
      ['public const int YearMin = 2000, YearMax = 2100;', '해 범위가 2000~2100 이 아니다'],
      ['public const int AdjRowsMax = 200;', '보정 줄 상한이 200 이 아니다'],
      ['public const string StatusLeave = "6";', '휴가 근태 코드가 6 이 아니다'],
      ['public const string StatusHalf = "12";', '반차 근태 코드가 12 가 아니다'],
      ['public static bool HalfStep(decimal d) => decimal.Truncate(d * 2m) == d * 2m;', '0.5 단위 판정이 다르다'],
      ['public static bool YearOk(int y) => y >= YearMin && y <= YearMax;', '해 판정이 다르다'],
      ['public static bool TotalOk(decimal t) => t >= 0m && t <= TotalMax && HalfStep(t);', '전체 판정(0 이상, 상한 이하, 0.5 단위)이 다르다'],
      ['public static bool DaysOk(decimal d) => d != 0m && d >= -AdjMax && d <= AdjMax && HalfStep(d);', '보정 일수 판정(0 아님, -30~30, 0.5 단위)이 다르다'],
      ['public static decimal StatusDays(string? status) => status == StatusLeave ? 1m : status == StatusHalf ? 0.5m : 0m;', '근태 일수(휴가 1, 반차 0.5, 그 밖 0)가 다르다'],
    ];
    for (const [s, msg] of want) assert.ok(c.includes(s), msg);
    const di = member(ldb, 'public static bool DateInYear(string? s, int year, out DateTime d)');
    assert.match(di, /TryParseExact\(s, "yyyy-MM-dd", CultureInfo\.InvariantCulture, DateTimeStyles\.None, out d\)/, '날짜를 yyyy-MM-dd 로만 읽지 않는다');
    assert.match(di, /return d\.Year == year;/, '보정 날짜가 고른 해 안인지 보지 않는다');
    const cm = member(ldb, 'public static string? CleanMemo(string? s)');
    assert.match(cm, /sb\.Append\(char\.IsControl\(ch\) \? ' ' : ch\);/, '내용의 줄바꿈과 제어 문자를 공백으로 바꾸지 않는다');
    assert.match(cm, /return n > MemoMax \? null : t;/, '내용이 40자를 넘을 때 거절(null)하지 않는다(자르면 안 된다)');
    assert.match(cm, /EnumerateRunes\(\)/, '내용 길이를 코드 포인트로 세지 않는다');
  },

  //  ② 명령과 창
  wiring(ldb, main, lhost) {
    assert.ok(code(ldb).includes('internal static readonly string[] LeaveCommands = { "leaveGet", "leaveSetTotal", "leaveAdjAdd", "leaveAdjDel" };'), 'LeaveCommands 가 넷이 아니다');
    for (const set of ['PeerWinCommands', 'AdminWinCommands', 'AttendWinCommands']) {
      const s = hostSet(main, set);
      assert.deepStrictEqual(LEAVE_CMDS.filter((c) => s.includes(c)), [], `${set} 에 휴가 명령이 있다(메인 창 전용)`);
    }
    const c = code(main);
    const m = /((?:\s*case "leave\w+":)+)\s*_ = RunLeaveAsync\(cmd, GetStr\(doc, "reqId"\), raw\);/.exec(c);
    assert.ok(m, '메인 창 스위치가 휴가 명령을 RunLeaveAsync 로 보내지 않는다');
    assert.deepStrictEqual([...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]).sort(), [...LEAVE_CMDS].sort(), '스위치의 휴가 명령이 넷이 아니다');
    assert.strictEqual((c.match(/RunLeaveAsync\(/g) || []).length, 1, 'RunLeaveAsync 를 부르는 곳이 스위치 한 곳이 아니다');
    const run = member(lhost, 'private async Task RunLeaveAsync(string cmd, string reqId, string raw)');
    assert.match(run, /HandleLeaveAsync\(cmd, raw\)/, 'RunLeaveAsync 가 HandleLeaveAsync 로 넘기지 않는다');
    assert.match(run, /ReplyOnUi\(reqId, r\);/, 'RunLeaveAsync 가 회신하지 않는다');
    const h = member(ldb, 'public async Task<Dictionary<string, object?>> HandleLeaveAsync(string cmd, string rawJson)');
    for (const [k, f] of [['leaveGet', 'LeaveGetAsync(year, ct)'], ['leaveSetTotal', 'LeaveSetTotalAsync(year, q, ct)'], ['leaveAdjAdd', 'LeaveAdjAddAsync(year, q, ct)'], ['leaveAdjDel', 'LeaveAdjDelAsync(year, q, ct)']]) {
      assert.ok(h.includes(`"${k}" => await ${f},`), `HandleLeaveAsync 가 ${k} 를 ${f} 로 보내지 않는다`);
    }
    assert.ok(h.indexOf('int year = LeaveYear(q);') > 0 && h.indexOf('int year = LeaveYear(q);') < h.indexOf('cmd switch'), '해를 명령보다 먼저 확인하지 않는다');
  },

  //  ③ 입력 확인과 신원
  validation(ldb) {
    const ly = member(ldb, 'private static int LeaveYear(JsonElement q)');
    assert.match(ly, /v\.ValueKind != JsonValueKind\.Number \|\| !v\.TryGetInt32\(out int y\) \|\| !LeaveRules\.YearOk\(y\)/, '해를 숫자와 범위로 확인하지 않는다');
    const ln = member(ldb, 'private static decimal LeaveNum(JsonElement q, string key, string msg)');
    assert.match(ln, /v\.ValueKind != JsonValueKind\.Number/, '숫자 칸에 글자 숫자를 받는다');
    const st = member(ldb, 'private Task<Dictionary<string, object?>> LeaveSetTotalAsync(int year, JsonElement q, CancellationToken ct)');
    assert.ok(st.indexOf('if (!LeaveRules.TotalOk(total)) throw new PcFail(Kind.Invalid, LeaveRules.MsgTotal);') >= 0 &&
      st.indexOf('if (!LeaveRules.TotalOk(total))') < st.indexOf('LeaveWriteAsync('), '전체를 DB 를 열기 전에 확인하지 않는다');
    const add = member(ldb, 'private Task<Dictionary<string, object?>> LeaveAdjAddAsync(int year, JsonElement q, CancellationToken ct)');
    const w = add.indexOf('LeaveWriteAsync(');
    for (const [s, msg] of [
      ['if (!LeaveRules.DateInYear(ds, year, out _)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);', '보정 날짜가 고른 해 안인지'],
      ['if (!LeaveRules.DaysOk(days)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDays);', '보정 일수'],
      ['string memo = LeaveRules.CleanMemo(memoRaw) ?? throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);', '보정 내용'],
    ]) { const i = add.indexOf(s); assert.ok(i >= 0 && i < w, `${msg}를 DB 를 열기 전에 확인하지 않는다`); }
    const del = member(ldb, 'private Task<Dictionary<string, object?>> LeaveAdjDelAsync(int year, JsonElement q, CancellationToken ct)');
    assert.match(del, /!nv\.TryGetInt64\(out long no\) \|\| no <= 0\)/, '지울 줄 번호를 양의 정수로 확인하지 않는다');
    //  사람은 세션 신원만. 웹이 보낸 사용자 값을 읽지 않는다
    const c = code(ldb);
    assert.ok(!/TryGetProperty\("(user|userId|user_id|loginId|login)"/.test(c), '웹이 보낸 사용자 값을 읽는다(세션 신원만 써야 한다)');
    const lw = member(ldb, 'private async Task<Dictionary<string, object?>> LeaveWriteAsync(int year, Func<MySqlConnection, MySqlTransaction, Me, string, Task> body, CancellationToken ct)');
    assert.match(lw, /string login = SessionLoginId\(\);/, '쓰기가 세션 신원으로 사람을 정하지 않는다');
    assert.match(lw, /var me = await IdentityAsync\(conn, tx, login, ct\);/, '쓰기가 활성 사용자 신원을 보지 않는다');
  },

  //  ④ SQL
  sql(ldb) {
    const c = code(ldb);
    assert.ok(c.includes(`"SELECT work_date, status FROM cal_report_daily WHERE user_id=@me AND work_date >= @from AND work_date < @to AND status IN ('6','12')"`),
      '쓴 일수를 cal_report_daily(그 사람, 그 해, 휴가 6 과 반차 12)에서 읽지 않는다');
    const stt = member(ldb, 'private static async Task<Dictionary<string, object?>> LeaveStateAsync(MySqlConnection conn, MySqlTransaction? tx, Me me, int year, CancellationToken ct)');
    assert.match(stt, /decimal total = LeaveRules\.DefaultTotal;/, '그해 행이 없을 때 전체가 기본값이 아니다');
    assert.match(stt, /\["totalSet"\] = totalSet,/, '회신에 전체를 적었는지(totalSet)가 없다');
    assert.strictEqual((stt.match(/used \+= days;/g) || []).length, 2, '쓴 일수가 근태와 보정의 합이 아니다');
    const dels = [...c.matchAll(/DELETE FROM (\w+)([^"]*)"/g)];
    assert.strictEqual(dels.length, 1, 'DELETE 가 보정 지우기 하나가 아니다');
    assert.strictEqual(dels[0][0], 'DELETE FROM cal_leave_adjust WHERE adj_no=@n AND user_id=@me"', '보정 지우기가 키 칸 adj_no 와 user_id 조건이 아니다');
    assert.ok(!/\bUPDATE cal_\w+ SET\b/.test(c), '휴가 코드에 따로 UPDATE 문이 있다(전체는 INSERT ... ON DUPLICATE KEY UPDATE 하나)');
    assert.ok(c.includes('"ON DUPLICATE KEY UPDATE total_days=@t, updated_at=@now"'), '전체 저장이 키 칸(user_id, leave_year) 넣기 또는 바꾸기가 아니다');
    const lw = member(ldb, 'private async Task<Dictionary<string, object?>> LeaveWriteAsync(int year, Func<MySqlConnection, MySqlTransaction, Me, string, Task> body, CancellationToken ct)');
    assert.ok(lw.indexOf('LeaveStateAsync(conn, tx, me, year, ct)') < lw.indexOf('await CommitWithGateAsync(conn, tx, ct);') && lw.includes('await CommitWithGateAsync(conn, tx, ct);'), '쓰기가 관문 커밋을 거치지 않거나 새 상태를 커밋 뒤에 읽는다');
    assert.match(lw, /catch \{ await SafeRollbackAsync\(tx\); throw; \}/, '쓰기 실패 때 되돌리지 않는다');
    const add = member(ldb, 'private Task<Dictionary<string, object?>> LeaveAdjAddAsync(int year, JsonElement q, CancellationToken ct)');
    assert.match(add, /if \(n >= LeaveRules\.AdjRowsMax\) throw new PcFail\(Kind\.Invalid, LeaveRules\.MsgFull\);/, '보정 줄 상한(200)을 보지 않는다');
    //  상한은 세고 넣기 사이가 닫혀 있어야 한다: 사람 행을 먼저 잠그고, 수는 잠그는 읽기로 센다(두 PC 동시 넣기)
    const ac = code(add), lk = ac.indexOf('"SELECT user_id FROM app_user WHERE user_id=@me FOR UPDATE"'), cnt = ac.indexOf('"SELECT COUNT(*) FROM cal_leave_adjust WHERE user_id=@me AND leave_year=@y FOR UPDATE"');
    assert.ok(lk >= 0, '보정 넣기가 사람 행을 잠그지 않는다(상한을 동시에 넘을 수 있다)');
    assert.ok(cnt > lk, '보정 줄 수를 사람 행 잠금 뒤에 잠그는 읽기로 세지 않는다');
    assert.ok(cnt < ac.indexOf('INSERT INTO cal_leave_adjust'), '보정 줄 수를 넣은 뒤에 센다');
  },

  //  ⑤ 배포와 구조
  deploy(s) {
    assert.match(s.gate, /public const int AppStructureVersion = 27;/, '앱 구조 번호가 27 이 아니다');
    for (const t of ['cal_leave_year', 'cal_leave_adjust']) {
      assert.ok(new RegExp(`^DROP TABLE IF EXISTS ${t};`, 'm').test(s.canon), `정본 DROP 목록에 ${t} 가 없다`);
      assert.ok(s.canon.includes(`CREATE TABLE ${t} (`), `정본에 ${t} 정의가 없다`);
    }
    const g = s.grants.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n'), v = s.server.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.match(g, /^GRANT SELECT, INSERT, UPDATE ON taskmgr\.cal_leave_year   TO 'taskmgr_app'@'%';$/m, 'grants-calendar.sql 에 cal_leave_year 권한(SELECT, INSERT, UPDATE)이 없다');
    assert.match(g, /^GRANT SELECT, INSERT, DELETE ON taskmgr\.cal_leave_adjust TO 'taskmgr_app'@'%';$/m, 'grants-calendar.sql 에 cal_leave_adjust 권한(SELECT, INSERT, DELETE)이 없다');
    assert.match(v, /^GRANT SELECT, INSERT, UPDATE ON `taskcalendar`\.`cal_leave_year` TO 'taskmgr_app'@'%';$/m, 'server-app-account.sql 에 cal_leave_year 권한이 없다');
    assert.match(v, /^GRANT SELECT, INSERT, DELETE ON `taskcalendar`\.`cal_leave_adjust` TO 'taskmgr_app'@'%';$/m, 'server-app-account.sql 에 cal_leave_adjust 권한이 없다');
    assert.ok(!/DELETE[^;]*cal_leave_year/i.test(g) && !/DELETE[^;]*cal_leave_year/i.test(v), '전체 휴가 표에 DELETE 를 준다(행을 지우지 않는다)');
    assert.ok(!/UPDATE[^;]*cal_leave_adjust/i.test(g) && !/UPDATE[^;]*cal_leave_adjust/i.test(v), '보정 표에 UPDATE 를 준다(고치지 않는다)');
    //  휴가 기록이 있는 사람은 영구 삭제하지 않는다(기록 표)
    const u = /private static readonly string\[\] UserRecordTables =\s*\{([\s\S]*?)\};/.exec(code(s.pdb));
    assert.ok(u, 'UserRecordTables 를 찾지 못했다');
    for (const t of ['cal_leave_year', 'cal_leave_adjust']) assert.ok(u[1].includes(`"${t}"`), `영구 삭제 판정의 기록 표에 ${t} 가 없다`);
  },
};

test('휴가H①: 판정(기본 12, 범위, 0.5 단위, 해, 내용 40자 거절, 근태 휴가 6 은 1일 반차 12 는 0.5일, 날짜는 고른 해 안)', () => checks.rules(src.ldb));
test('휴가H②: 명령 넷은 메인 창 스위치에서만 RunLeaveAsync 로 가고 열람 창, 관리 창, 근태 창 허용 목록에는 없다', () => checks.wiring(src.ldb, src.main, src.lhost));
test('휴가H③: 쓰기 셋은 DB 를 열기 전에 입력을 확인하고 사람은 세션 신원만 쓴다', () => checks.validation(src.ldb));
test('휴가H④: 쓴 일수는 cal_report_daily 에서 읽고, DELETE 는 키 칸 adj_no 와 user_id 하나, 쓰기는 관문 커밋, 보정 줄 상한 200', () => checks.sql(src.ldb));
test('휴가H⑤: 앱 구조 27, 정본의 두 표, 권한(전체 표 SELECT INSERT UPDATE, 보정 표 SELECT INSERT DELETE), 영구 삭제 판정의 기록 표', () => checks.deploy(src));

test('변이H①: 기본값, 범위, 0 거절, 근태 코드, 내용 거절, 해 확인을 깨면 ① 이 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.rules(mutate(L, 'public const decimal DefaultTotal = 12m;', 'public const decimal DefaultTotal = 15m;')), /12 가 아니다/);
  assert.throws(() => checks.rules(mutate(L, 'd != 0m && d >= -AdjMax', 'd >= -AdjMax')), /0 아님/);
  assert.throws(() => checks.rules(mutate(L, 't >= 0m && t <= TotalMax && HalfStep(t)', 't >= 0m && t <= TotalMax')), /전체 판정/);
  assert.throws(() => checks.rules(mutate(L, 'public const string StatusHalf = "12";', 'public const string StatusHalf = "7";')), /반차 근태 코드/);
  assert.throws(() => checks.rules(mutate(L, 'status == StatusHalf ? 0.5m : 0m', 'status == StatusHalf ? 1m : 0m')), /근태 일수/);
  assert.throws(() => checks.rules(mutate(L, 'return n > MemoMax ? null : t;', 'return n > MemoMax ? t.Substring(0, MemoMax) : t;')), /거절/);
  assert.throws(() => checks.rules(mutate(L, 'return d.Year == year;', 'return true;')), /고른 해 안/);
});
test('변이H②: 창 허용 목록에 휴가 명령을 넣거나 스위치에서 하나를 빼면 ② 가 실패한다', () => {
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"peerWinReady", "peerSchedule", "membersGet", "peerMine",', '"peerWinReady", "peerSchedule", "membersGet", "peerMine", "leaveGet",'), src.lhost), /PeerWinCommands/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit",', '"attendWinReady", "attendNav", "reportDailyList", "netcusSubmit", "leaveAdjAdd",'), src.lhost), /AttendWinCommands/);
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, '"broadcastSend", "broadcastList",', '"broadcastSend", "broadcastList", "leaveSetTotal",'), src.lhost), /AdminWinCommands/);
  const sw = /case "leaveAdjDel":/.exec(src.main);
  assert.ok(sw, '스위치 앵커가 없다');
  assert.throws(() => checks.wiring(src.ldb, mutate(src.main, 'case "leaveAdjDel":', 'case "leaveAdjDelX":'), src.lhost), /넷이 아니다/);
  assert.throws(() => checks.wiring(mutate(src.ldb, '"leaveAdjDel" => await LeaveAdjDelAsync(year, q, ct),', '"leaveAdjDel" => await LeaveGetAsync(year, ct),'), src.main, src.lhost), /leaveAdjDel/);
});
test('변이H③: 입력 확인을 빼거나 웹이 보낸 사용자 값을 읽으면 ③ 이 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.validation(mutate(L, '            if (!LeaveRules.DaysOk(days)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDays);\n', '')), /보정 일수/);
  assert.throws(() => checks.validation(mutate(L, '            if (!LeaveRules.DateInYear(ds, year, out _)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);\n', '')), /고른 해 안/);
  assert.throws(() => checks.validation(mutate(L, '            if (!LeaveRules.TotalOk(total)) throw new PcFail(Kind.Invalid, LeaveRules.MsgTotal);\n', '')), /전체를/);
  assert.throws(() => checks.validation(mutate(L, '!nv.TryGetInt64(out long no) || no <= 0)', '!nv.TryGetInt64(out long no))')), /양의 정수/);
  assert.throws(() => checks.validation(mutate(L, 'string? ds = q.TryGetProperty("date", out var dv)', 'var who = q.TryGetProperty("userId", out var uv); string? ds = q.TryGetProperty("date", out var dv)')), /세션 신원만/);
});
test('변이H④: 근태 읽기 조건, 지우기 키 조건, 관문 커밋, 상한을 깨면 ④ 가 실패한다', () => {
  const L = src.ldb;
  assert.throws(() => checks.sql(mutate(L, "AND status IN ('6','12')\"", "AND status IN ('6')\"")), /cal_report_daily/);
  assert.throws(() => checks.sql(mutate(L, 'DELETE FROM cal_leave_adjust WHERE adj_no=@n AND user_id=@me"', 'DELETE FROM cal_leave_adjust WHERE adj_no=@n"')), /키 칸 adj_no 와 user_id/);
  assert.throws(() => checks.sql(mutate(L, '                await CommitWithGateAsync(conn, tx, ct);\n                return state;', '                await tx.CommitAsync(ct);\n                return state;')), /관문 커밋/);
  assert.throws(() => checks.sql(mutate(L, '                if (n >= LeaveRules.AdjRowsMax) throw new PcFail(Kind.Invalid, LeaveRules.MsgFull);\n', '')), /상한/);
  assert.throws(() => checks.sql(mutate(L, '            decimal total = LeaveRules.DefaultTotal;\n', '            decimal total = 0m;\n')), /기본값/);
  assert.throws(() => checks.sql(mutate(L, '"SELECT user_id FROM app_user WHERE user_id=@me FOR UPDATE"', '"SELECT user_id FROM app_user WHERE user_id=@me"')), /사람 행을 잠그지/);
  assert.throws(() => checks.sql(mutate(L, 'WHERE user_id=@me AND leave_year=@y FOR UPDATE"', 'WHERE user_id=@me AND leave_year=@y"')), /잠그는 읽기/);
});
test('변이H⑤: 구조 번호, 정본 DROP, 권한, 기록 표를 깨면 ⑤ 가 실패한다', () => {
  assert.throws(() => checks.deploy({ ...src, gate: mutate(src.gate, 'public const int AppStructureVersion = 27;', 'public const int AppStructureVersion = 26;') }), /27 이 아니다/);
  assert.throws(() => checks.deploy({ ...src, canon: mutate(src.canon, 'DROP TABLE IF EXISTS cal_leave_year;', '-- DROP TABLE IF EXISTS cal_leave_year;') }), /DROP 목록에 cal_leave_year/);
  assert.throws(() => checks.deploy({ ...src, grants: mutate(src.grants, "GRANT SELECT, INSERT, DELETE ON taskmgr.cal_leave_adjust TO 'taskmgr_app'@'%';", "GRANT SELECT, INSERT ON taskmgr.cal_leave_adjust TO 'taskmgr_app'@'%';") }), /cal_leave_adjust 권한/);
  assert.throws(() => checks.deploy({ ...src, server: mutate(src.server, "GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_leave_year` TO 'taskmgr_app'@'%';", "GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_leave_year` TO 'taskmgr_app'@'%';") }), /cal_leave_year 권한|DELETE 를 준다/);
  assert.throws(() => checks.deploy({ ...src, pdb: mutate(src.pdb, '"cal_leave_year", "cal_leave_adjust",', '"cal_leave_adjust",') }), /기록 표에 cal_leave_year/);
});
