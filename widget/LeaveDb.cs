using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using MySqlConnector;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  휴가 계산기의 판정(docs/LEAVE-CALC.md 3절, 4절). DB 를 모르는 순수 함수만 둔다(시험이 이 글자를 본다).
    // ================================================================================
    //  ★ 숫자 범위와 0.5 단위는 화면(웹 LV_* 상수), 이 호스트, DDL 의 CHECK 가 같은 숫자다. 바꾸면 셋을 함께 바꾼다.
    //  ★ 기본 전체 일수(DefaultTotal)는 웹 LEAVE_DEFAULT_DAYS 와 같다. 그해 행(cal_leave_year)이 없으면 이 값이다.
    internal static class LeaveRules
    {
        public const decimal DefaultTotal = 12m;   // 웹 LEAVE_DEFAULT_DAYS 와 같다(2026-12-09 사용자 결정)
        public const decimal TotalMax = 99.5m;     // 전체 일수 0 이상 99.5 이하
        public const decimal AdjMax = 30m;         // 보정 일수 -30 이상 30 이하, 0 아님
        public const int MemoMax = 40;             // 보정 내용 40자(DB 칸 VARCHAR(60) 은 여유)
        public const int YearMin = 2000, YearMax = 2100;
        public const int AdjRowsMax = 200;         // 한 사람 한 해의 보정 줄 상한(난간)
        public const string StatusLeave = "6";     // 근태 코드 휴가(cal_report_daily.status). 1일
        public const string StatusHalf = "12";     // 근태 코드 반차. 0.5일

        internal const string MsgYear = "해가 올바르지 않습니다.";
        internal const string MsgTotal = "전체 일수는 0부터 99.5까지 0.5 단위로 적습니다.";
        internal const string MsgDays = "일수는 -30부터 30까지 0.5 단위로 적고 0은 안 됩니다.";
        internal const string MsgDate = "날짜가 올바르지 않습니다.";
        internal const string MsgDateYear = "보정 날짜는 고른 해 안이어야 합니다.";
        internal const string MsgMemo = "내용은 40자까지 적습니다.";
        internal const string MsgFull = "한 해의 직접 보정은 200줄까지입니다.";
        internal const string MsgNo = "보정 줄 번호가 없습니다.";

        public static bool HalfStep(decimal d) => decimal.Truncate(d * 2m) == d * 2m;

        public static bool YearOk(int y) => y >= YearMin && y <= YearMax;

        public static bool TotalOk(decimal t) => t >= 0m && t <= TotalMax && HalfStep(t);

        public static bool DaysOk(decimal d) => d != 0m && d >= -AdjMax && d <= AdjMax && HalfStep(d);

        //  근태 코드 하나의 일수. 휴가 1, 반차 0.5, 그 밖은 0(세지 않는다)
        public static decimal StatusDays(string? status) => status == StatusLeave ? 1m : status == StatusHalf ? 0.5m : 0m;

        //  날짜 글자(yyyy-MM-dd)가 그 해 안의 실제 날짜인가
        public static bool DateInYear(string? s, int year, out DateTime d)
        {
            d = default;
            if (s == null || !DateTime.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d)) return false;
            return d.Year == year;
        }

        //  내용: 줄바꿈과 제어 문자는 공백, 앞뒤 공백을 걷는다. 40자(코드 포인트) 넘으면 null(자르지 않고 거절)
        public static string? CleanMemo(string? s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(s.Length);
            foreach (char ch in s) sb.Append(char.IsControl(ch) ? ' ' : ch);
            string t = sb.ToString().Trim();
            int n = 0;
            foreach (var _ in t.EnumerateRunes()) n++;
            return n > MemoMax ? null : t;
        }
    }

    // ================================================================================
    //  휴가 계산기의 SQL(docs/LEAVE-CALC.md 4절, 구조 27 의 cal_leave_year, cal_leave_adjust)
    // ================================================================================
    //  ProjectCalendarDb 의 나머지 조각이다(partial). 연결, 신원(세션의 login_id), 관문 커밋을 그대로 쓴다.
    //  ★ 사람은 늘 세션 신원(me.UserId)이다. 웹이 보낸 사용자 값은 받지 않는다. 지우기도 user_id 조건을 함께 건다(남의 줄을 못 지운다).
    //  ★ 쓴 일수는 저장하지 않는다. 읽을 때 cal_report_daily(그 사람, 그 해)의 status 에서 센다(휴가 '6' 1일, 반차 '12' 0.5일).
    //  ★ 명령 넷(leaveGet, leaveSetTotal, leaveAdjAdd, leaveAdjDel)은 메인 창 전용이다. 쓰기 셋은 그 해의 새 상태를 그대로 돌려준다.
    //  ★ 회신은 평평하다: 성공 { ok: true, year, total, totalSet, used, rows }, 실패 { ok: false, error: { kind, message } }.
    internal sealed partial class ProjectCalendarDb
    {
        internal static readonly string[] LeaveCommands = { "leaveGet", "leaveSetTotal", "leaveAdjAdd", "leaveAdjDel" };

        public async Task<Dictionary<string, object?>> HandleLeaveAsync(string cmd, string rawJson)
        {
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(rawJson) ? "{}" : rawJson);
                var q = doc.RootElement;
                if (q.ValueKind != JsonValueKind.Object) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var ct = cts.Token;
                int year = LeaveYear(q);
                var r = cmd switch
                {
                    "leaveGet" => await LeaveGetAsync(year, ct),
                    "leaveSetTotal" => await LeaveSetTotalAsync(year, q, ct),
                    "leaveAdjAdd" => await LeaveAdjAddAsync(year, q, ct),
                    "leaveAdjDel" => await LeaveAdjDelAsync(year, q, ct),
                    _ => throw new PcFail(Kind.Invalid, "알 수 없는 요청입니다."),
                };
                r["ok"] = true;
                return r;
            }
            catch (PcFail f)
            {
                _log("휴가 " + cmd + " 거부(" + f.Kind + "): " + f.Message);
                return NoticeFail(f.Kind, f.Message);
            }
            catch (JsonException)
            {
                return NoticeFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
            }
            catch (DbGateException gx)
            {
                _log("휴가 " + cmd + " 관문 차단: " + gx.Message);
                return NoticeFail(DbErrorKind.Gate, DbErrors.ConnMessage(DbErrorKind.Gate));
            }
            catch (Exception ex)
            {
                var (kind, detail) = DbErrors.Observe(ex, _log);
                int n = DbErrors.Number(ex);
                _log("휴가 " + cmd + " 실패(" + kind + ", " + n + "): " + detail);
                string msg = (n == 1205 || n == 1213) ? MsgBusy : DbErrors.ConnMessage(kind);
                return NoticeFail(kind, msg);
            }
        }

        // ── 입력 읽기(숫자만 받는다. 글자 숫자는 거절) ──────────────────────
        private static int LeaveYear(JsonElement q)
        {
            if (!q.TryGetProperty("year", out var v) || v.ValueKind != JsonValueKind.Number || !v.TryGetInt32(out int y) || !LeaveRules.YearOk(y))
                throw new PcFail(Kind.Invalid, LeaveRules.MsgYear);
            return y;
        }

        private static decimal LeaveNum(JsonElement q, string key, string msg)
        {
            if (!q.TryGetProperty(key, out var v) || v.ValueKind != JsonValueKind.Number || !v.TryGetDecimal(out decimal d)) throw new PcFail(Kind.Invalid, msg);
            return d;
        }

        // ── leaveGet: { year } → 그 해의 상태 ─────────────────────────────
        private async Task<Dictionary<string, object?>> LeaveGetAsync(int year, CancellationToken ct)
        {
            string login = SessionLoginId();
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);
            return await LeaveStateAsync(conn, null, me, year, ct);
        }

        //  그 해의 상태: 전체(행이 없으면 기본값), 쓴 일수(근태 + 보정), 줄(최근 날짜가 위)
        private static async Task<Dictionary<string, object?>> LeaveStateAsync(MySqlConnection conn, MySqlTransaction? tx, Me me, int year, CancellationToken ct)
        {
            decimal total = LeaveRules.DefaultTotal;
            bool totalSet = false;
            await using (var cmd = new MySqlCommand("SELECT total_days FROM cal_leave_year WHERE user_id=@me AND leave_year=@y", conn, tx))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@y", year);
                var o = await cmd.ExecuteScalarAsync(ct);
                if (o != null && o != DBNull.Value) { total = Convert.ToDecimal(o, CultureInfo.InvariantCulture); totalSet = true; }
            }
            var rows = new List<(string date, int order, Dictionary<string, object?> row)>();
            decimal used = 0m;
            string from = year.ToString("0000", CultureInfo.InvariantCulture) + "-01-01";
            string to = (year + 1).ToString("0000", CultureInfo.InvariantCulture) + "-01-01";
            //  근태(보낸 일간 보고): 휴가 '6', 반차 '12' 만. 기본 키(user_id, work_date) 범위로 읽는다
            await using (var cmd = new MySqlCommand(
                "SELECT work_date, status FROM cal_report_daily WHERE user_id=@me AND work_date >= @from AND work_date < @to AND status IN ('6','12')", conn, tx))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@from", from);
                cmd.Parameters.AddWithValue("@to", to);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                {
                    string d = ((DateTime)rd["work_date"]).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    string st = Str(rd, "status");
                    decimal days = LeaveRules.StatusDays(st);
                    if (days == 0m) continue;
                    used += days;
                    rows.Add((d, 0, new Dictionary<string, object?>
                    {
                        ["date"] = d, ["kind"] = st == LeaveRules.StatusLeave ? "휴가" : "반차", ["days"] = (double)days, ["src"] = "att",
                    }));
                }
            }
            //  직접 보정
            await using (var cmd = new MySqlCommand(
                "SELECT adj_no, adj_date, days, memo FROM cal_leave_adjust WHERE user_id=@me AND leave_year=@y", conn, tx))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@y", year);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                {
                    string d = ((DateTime)rd["adj_date"]).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    decimal days = Convert.ToDecimal(rd["days"], CultureInfo.InvariantCulture);
                    long no = Convert.ToInt64(rd["adj_no"], CultureInfo.InvariantCulture);
                    used += days;
                    rows.Add((d, 1, new Dictionary<string, object?>
                    {
                        ["date"] = d, ["kind"] = "직접 보정", ["days"] = (double)days, ["src"] = "adj", ["no"] = no, ["memo"] = Str(rd, "memo"),
                    }));
                }
            }
            //  최근 날짜가 위. 같은 날은 근태 줄 먼저, 보정은 번호 큰 것이 위
            rows.Sort((a, b) =>
            {
                int c = string.CompareOrdinal(b.date, a.date);
                if (c != 0) return c;
                if (a.order != b.order) return a.order - b.order;
                long an = a.row.TryGetValue("no", out var x) ? Convert.ToInt64(x, CultureInfo.InvariantCulture) : 0;
                long bn = b.row.TryGetValue("no", out var y) ? Convert.ToInt64(y, CultureInfo.InvariantCulture) : 0;
                return bn.CompareTo(an);
            });
            return new Dictionary<string, object?>
            {
                ["year"] = year,
                ["total"] = (double)total,
                ["totalSet"] = totalSet,
                ["defaultTotal"] = (double)LeaveRules.DefaultTotal,
                ["used"] = (double)used,
                ["rows"] = rows.ConvertAll(r => (object?)r.row),
            };
        }

        // ── 쓰기 한 번: 신원, 쓰기, 새 상태 읽기, 관문 커밋 ─────────────────────
        private async Task<Dictionary<string, object?>> LeaveWriteAsync(int year, Func<MySqlConnection, MySqlTransaction, Me, string, Task> body, CancellationToken ct)
        {
            string login = SessionLoginId();
            string now = NowDb();
            await using var conn = await OpenAsync(WritePreambleSql, ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            try
            {
                var me = await IdentityAsync(conn, tx, login, ct);
                await body(conn, tx, me, now);
                var state = await LeaveStateAsync(conn, tx, me, year, ct);
                await CommitWithGateAsync(conn, tx, ct);
                return state;
            }
            catch { await SafeRollbackAsync(tx); throw; }
        }

        //  leaveSetTotal: { year, total } → 상태. 행이 없으면 넣고 있으면 바꾼다(키 칸 user_id, leave_year)
        private Task<Dictionary<string, object?>> LeaveSetTotalAsync(int year, JsonElement q, CancellationToken ct)
        {
            decimal total = LeaveNum(q, "total", LeaveRules.MsgTotal);
            if (!LeaveRules.TotalOk(total)) throw new PcFail(Kind.Invalid, LeaveRules.MsgTotal);
            return LeaveWriteAsync(year, async (conn, tx, me, now) =>
                await Exec(conn, tx,
                    "INSERT INTO cal_leave_year (user_id, leave_year, total_days, updated_at) VALUES (@me, @y, @t, @now) " +
                    "ON DUPLICATE KEY UPDATE total_days=@t, updated_at=@now", ct,
                    P("@me", me.UserId), P("@y", year), P("@t", total), P("@now", now)), ct);
        }

        //  leaveAdjAdd: { year, date, days, memo } → 상태
        private Task<Dictionary<string, object?>> LeaveAdjAddAsync(int year, JsonElement q, CancellationToken ct)
        {
            string? ds = q.TryGetProperty("date", out var dv) && dv.ValueKind == JsonValueKind.String ? dv.GetString() : null;
            if (!DateTime.TryParseExact(ds ?? "", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDate);
            if (!LeaveRules.DateInYear(ds, year, out _)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);
            decimal days = LeaveNum(q, "days", LeaveRules.MsgDays);
            if (!LeaveRules.DaysOk(days)) throw new PcFail(Kind.Invalid, LeaveRules.MsgDays);
            string? memoRaw = q.TryGetProperty("memo", out var mv) && mv.ValueKind == JsonValueKind.String ? mv.GetString() : "";
            string memo = LeaveRules.CleanMemo(memoRaw) ?? throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);
            //  상한 200 은 세고 넣기 사이가 열려 있으면 두 PC 에서 같이 넣을 때 넘을 수 있다. 그래서 먼저 내 사람 행(app_user)을 잠가
            //  같은 사람의 보정 넣기를 한 줄로 세우고(남의 넣기와는 엇갈리지 않는다), 수는 잠그는 읽기로 센다(앞 트랜잭션이 넣은 줄까지 본다).
            //  사람 행부터 잠그므로 둘이 같은 빈틈 잠금을 쥐고 서로 기다리는 일(교착)이 없다. 사람 행 FOR UPDATE 는 ProjectDb 에도 있는 길이다(app_user UPDATE 권한)
            return LeaveWriteAsync(year, async (conn, tx, me, now) =>
            {
                await using (var lk = new MySqlCommand("SELECT user_id FROM app_user WHERE user_id=@me FOR UPDATE", conn, tx))
                {
                    lk.Parameters.AddWithValue("@me", me.UserId);
                    await lk.ExecuteScalarAsync(ct);
                }
                long n;
                await using (var cmd = new MySqlCommand("SELECT COUNT(*) FROM cal_leave_adjust WHERE user_id=@me AND leave_year=@y FOR UPDATE", conn, tx))
                {
                    cmd.Parameters.AddWithValue("@me", me.UserId);
                    cmd.Parameters.AddWithValue("@y", year);
                    n = Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
                }
                if (n >= LeaveRules.AdjRowsMax) throw new PcFail(Kind.Invalid, LeaveRules.MsgFull);
                await Exec(conn, tx,
                    "INSERT INTO cal_leave_adjust (user_id, leave_year, adj_date, days, memo, created_at) VALUES (@me, @y, @d, @n, @m, @now)", ct,
                    P("@me", me.UserId), P("@y", year), P("@d", ds), P("@n", days), P("@m", memo), P("@now", now));
            }, ct);
        }

        //  leaveAdjDel: { year, no } → 상태. 내 줄만 지운다(키 칸 adj_no 와 user_id). 이미 없으면 그대로 상태를 돌려준다(두 번 눌러도 같다)
        private Task<Dictionary<string, object?>> LeaveAdjDelAsync(int year, JsonElement q, CancellationToken ct)
        {
            if (!q.TryGetProperty("no", out var nv) || nv.ValueKind != JsonValueKind.Number || !nv.TryGetInt64(out long no) || no <= 0)
                throw new PcFail(Kind.Invalid, LeaveRules.MsgNo);
            return LeaveWriteAsync(year, async (conn, tx, me, now) =>
                await Exec(conn, tx, "DELETE FROM cal_leave_adjust WHERE adj_no=@n AND user_id=@me", ct, P("@n", no), P("@me", me.UserId)), ct);
        }
    }
}
