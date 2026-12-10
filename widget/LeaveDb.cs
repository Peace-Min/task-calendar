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
    //  ★ 휴가 종류(연차, 반차)는 여기 없다. 종류 표 cal_leave_kind 의 행이다(새 종류는 INSERT 한 줄, docs/LEAVE-CALC.md 3.1).
    internal static class LeaveRules
    {
        public const decimal DefaultTotal = 12m;   // 웹 LEAVE_DEFAULT_DAYS 와 같다(2026-12-09 사용자 결정)
        public const decimal TotalMax = 99.5m;     // 전체 일수 0 이상 99.5 이하
        public const int MemoMax = 40;             // 메모 40자(DB 칸 VARCHAR(60) 은 여유)
        public const int YearMin = 2000, YearMax = 2100;
        public const int DatesMax = 31;            // 넣기, 지우기 한 번에 31일까지(웹 LV_DATES_MAX 와 같다)

        internal const string MsgYear = "해가 올바르지 않습니다.";
        internal const string MsgTotal = "전체 일수는 0부터 99.5까지 0.5 단위로 적습니다.";
        internal const string MsgDate = "날짜가 올바르지 않습니다.";
        internal const string MsgDateYear = "날짜는 한 해 안이어야 합니다.";
        internal const string MsgDates = "날짜는 한 번에 31일까지입니다.";
        internal const string MsgMemo = "메모는 40자까지 적습니다.";
        internal const string MsgKind = "휴가 종류가 올바르지 않습니다.";

        public static bool HalfStep(decimal d) => decimal.Truncate(d * 2m) == d * 2m;

        public static bool YearOk(int y) => y >= YearMin && y <= YearMax;

        public static bool TotalOk(decimal t) => t >= 0m && t <= TotalMax && HalfStep(t);

        //  날짜 글자(yyyy-MM-dd)가 실제 날짜이고 해 범위 안인가
        public static bool DateOk(string? s, out DateTime d)
        {
            d = default;
            if (s == null || !DateTime.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out d)) return false;
            return YearOk(d.Year);
        }

        //  날짜 목록: 1개 이상 31개 이하, 모두 yyyy-MM-dd, 모두 같은 해. 겹친 날짜는 하나로. 틀리면 error 에 문구(부르는 쪽이 PcFail 로 던진다)
        public static List<string> Dates(IReadOnlyList<string?> raw, out int year, out string? error)
        {
            year = 0; error = null;
            var outp = new List<string>();
            if (raw.Count == 0 || raw.Count > DatesMax) { error = raw.Count == 0 ? MsgDate : MsgDates; return outp; }
            foreach (var s in raw)
            {
                if (!DateOk(s, out var d)) { error = MsgDate; return outp; }
                if (year == 0) year = d.Year;
                else if (d.Year != year) { error = MsgDateYear; return outp; }
                string k = d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                if (!outp.Contains(k)) outp.Add(k);
            }
            return outp;
        }

        //  메모: 줄바꿈과 제어 문자는 공백, 앞뒤 공백을 걷는다. 40자(코드 포인트) 넘으면 null(자르지 않고 거절)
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
    //  휴가 계산기의 SQL(docs/LEAVE-CALC.md 4절, 구조 27 의 cal_leave_kind, cal_leave_year, cal_leave_day)
    // ================================================================================
    //  ProjectCalendarDb 의 나머지 조각이다(partial). 연결, 신원(세션의 login_id), 관문 커밋을 그대로 쓴다.
    //  ★ 사람은 늘 세션 신원(me.UserId)이다. 웹이 보낸 사용자 값은 받지 않는다. 지우기도 user_id 조건을 함께 건다(남의 줄을 못 지운다).
    //  ★ 쓴 일수는 저장하지 않는다. 읽을 때 그해 cal_leave_day 줄의 종류 일수(cal_leave_kind.days)를 더한다.
    //  ★ 계산기는 보고를 읽지 않는다(한 방향). 보고가 휴가 기록에 넣는 길은 LeaveReportHook(보고 저장 트랜잭션)이다.
    //  ★ 명령 넷(leaveGet, leaveSetTotal, leaveSave, leaveDelete)은 메인 창 전용이다. 쓰기 셋은 그 해의 새 상태를 그대로 돌려준다.
    //  ★ 회신은 평평하다: 성공 { ok: true, year, total, totalSet, defaultTotal, used, kinds, rows }, 실패 { ok: false, error: { kind, message } }.
    internal sealed partial class ProjectCalendarDb
    {
        internal static readonly string[] LeaveCommands = { "leaveGet", "leaveSetTotal", "leaveSave", "leaveDelete" };

        public async Task<Dictionary<string, object?>> HandleLeaveAsync(string cmd, string rawJson)
        {
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(rawJson) ? "{}" : rawJson);
                var q = doc.RootElement;
                if (q.ValueKind != JsonValueKind.Object) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var ct = cts.Token;
                var r = cmd switch
                {
                    "leaveGet" => await LeaveGetAsync(LeaveYear(q), ct),
                    "leaveSetTotal" => await LeaveSetTotalAsync(LeaveYear(q), q, ct),
                    "leaveSave" => await LeaveSaveAsync(q, ct),
                    "leaveDelete" => await LeaveDeleteAsync(q, ct),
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

        //  dates(또는 key 의 칸): 글자 배열. 1~31개, 같은 해(LeaveRules.Dates). leaveSave 의 remove 도 이것으로 읽는다
        private static List<string> LeaveDates(JsonElement q, out int year, string key = "dates")
        {
            if (!q.TryGetProperty(key, out var v) || v.ValueKind != JsonValueKind.Array) throw new PcFail(Kind.Invalid, LeaveRules.MsgDate);
            var raw = new List<string?>();
            foreach (var e in v.EnumerateArray())
            {
                if (e.ValueKind != JsonValueKind.String) throw new PcFail(Kind.Invalid, LeaveRules.MsgDate);
                raw.Add(e.GetString());
                if (raw.Count > LeaveRules.DatesMax) throw new PcFail(Kind.Invalid, LeaveRules.MsgDates);
            }
            var dates = LeaveRules.Dates(raw, out year, out string? err);
            if (err != null) throw new PcFail(Kind.Invalid, err);
            return dates;
        }

        // ── leaveGet: { year } → 그 해의 상태 ─────────────────────────────
        private async Task<Dictionary<string, object?>> LeaveGetAsync(int year, CancellationToken ct)
        {
            string login = SessionLoginId();
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);
            return await LeaveStateAsync(conn, null, me, year, ct);
        }

        //  그 해의 상태: 전체(행이 없으면 기본값), 종류 목록(쓰지 않는 종류도, 옛 줄의 이름을 보이려고), 줄(최근 날짜가 위), 쓴 일수(줄의 종류 일수 합)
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
            var kinds = new List<object?>();
            var kindDays = new Dictionary<int, decimal>();
            await using (var cmd = new MySqlCommand("SELECT kind_code, name, days, is_active FROM cal_leave_kind ORDER BY sort_order, kind_code", conn, tx))
            {
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                {
                    int code = Convert.ToInt32(rd["kind_code"], CultureInfo.InvariantCulture);
                    decimal days = Convert.ToDecimal(rd["days"], CultureInfo.InvariantCulture);
                    kindDays[code] = days;
                    kinds.Add(new Dictionary<string, object?>
                    {
                        ["code"] = code, ["name"] = Str(rd, "name"), ["days"] = (double)days, ["active"] = Convert.ToInt32(rd["is_active"], CultureInfo.InvariantCulture) == 1,
                    });
                }
            }
            var rows = new List<object?>();
            decimal used = 0m;
            string from = year.ToString("0000", CultureInfo.InvariantCulture) + "-01-01";
            string to = (year + 1).ToString("0000", CultureInfo.InvariantCulture) + "-01-01";
            //  기본 키(user_id, leave_date) 범위로 읽는다. 최근 날짜가 위
            await using (var cmd = new MySqlCommand(
                "SELECT leave_date, kind_code, memo, src FROM cal_leave_day WHERE user_id=@me AND leave_date >= @from AND leave_date < @to ORDER BY leave_date DESC", conn, tx))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@from", from);
                cmd.Parameters.AddWithValue("@to", to);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                {
                    string d = ((DateTime)rd["leave_date"]).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    int code = Convert.ToInt32(rd["kind_code"], CultureInfo.InvariantCulture);
                    int src = Convert.ToInt32(rd["src"], CultureInfo.InvariantCulture);
                    used += kindDays.TryGetValue(code, out var kd) ? kd : 0m;
                    rows.Add(new Dictionary<string, object?>
                    {
                        ["date"] = d, ["kind"] = code, ["memo"] = Str(rd, "memo"), ["src"] = src == LeaveReportHook.SrcReport ? "att" : "me",
                    });
                }
            }
            return new Dictionary<string, object?>
            {
                ["year"] = year,
                ["total"] = (double)total,
                ["totalSet"] = totalSet,
                ["defaultTotal"] = (double)LeaveRules.DefaultTotal,
                ["used"] = (double)used,
                ["kinds"] = kinds,
                ["rows"] = rows,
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

        //  leaveSave: { dates, kind, memo, remove? } → 그 해의 상태. 날짜마다 한 줄을 넣거나 바꾼다(키 칸 user_id, leave_date). 출처는 늘 직접(src 2).
        //  근태(보고)가 넣은 줄을 고쳐도 직접이 된다. 한 트랜잭션이라 날짜 하나라도 틀리면 아무것도 쓰지 않는다.
        //  remove(고치기에서 빠진 날)는 넣기와 같은 트랜잭션에서 먼저 지운다. 넣을 날과 같은 해, 1~31개(넣을 날과 합해 62개까지). 넣을 날과 겹친 날은 지우지 않는다
        private Task<Dictionary<string, object?>> LeaveSaveAsync(JsonElement q, CancellationToken ct)
        {
            var dates = LeaveDates(q, out int year);
            if (!q.TryGetProperty("kind", out var kv) || kv.ValueKind != JsonValueKind.Number || !kv.TryGetInt32(out int kind) || kind <= 0 || kind > 255)
                throw new PcFail(Kind.Invalid, LeaveRules.MsgKind);
            //  메모: 없으면 빈 값. 있는데 글자가 아니면(숫자, null, 배열) 빈 값으로 삼키지 않고 거절한다
            string? memoRaw = "";
            if (q.TryGetProperty("memo", out var mv))
            {
                if (mv.ValueKind != JsonValueKind.String) throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);
                memoRaw = mv.GetString();
            }
            string memo = LeaveRules.CleanMemo(memoRaw) ?? throw new PcFail(Kind.Invalid, LeaveRules.MsgMemo);
            var remove = new List<string>();
            if (q.TryGetProperty("remove", out var rv) && !(rv.ValueKind == JsonValueKind.Array && rv.GetArrayLength() == 0))
            {
                remove = LeaveDates(q, out int ry, "remove");
                if (ry != year) throw new PcFail(Kind.Invalid, LeaveRules.MsgDateYear);
                remove.RemoveAll(d => dates.Contains(d));
            }
            return LeaveWriteAsync(year, async (conn, tx, me, now) =>
            {
                if (remove.Count > 0) await LeaveDeleteRowsAsync(conn, tx, me, remove, ct);
                //  쓰는 종류만 넣는다(쓰지 않는 종류는 옛 줄에만 남는다)
                await using (var kc = new MySqlCommand("SELECT COUNT(*) FROM cal_leave_kind WHERE kind_code=@k AND is_active=1", conn, tx))
                {
                    kc.Parameters.AddWithValue("@k", kind);
                    if (Convert.ToInt64(await kc.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) != 1) throw new PcFail(Kind.Invalid, LeaveRules.MsgKind);
                }
                foreach (var d in dates)
                    await Exec(conn, tx,
                        "INSERT INTO cal_leave_day (user_id, leave_date, kind_code, memo, src, created_at, updated_at) VALUES (@me, @d, @k, @m, @src, @now, @now) " +
                        "ON DUPLICATE KEY UPDATE kind_code=@k, memo=@m, src=@src, updated_at=@now", ct,
                        P("@me", me.UserId), P("@d", d), P("@k", kind), P("@m", memo), P("@src", LeaveReportHook.SrcManual), P("@now", now));
            }, ct);
        }

        //  leaveDelete: { dates } → 그 해의 상태. 내 줄만 지운다(키 칸 user_id 와 leave_date). 이미 없으면 그대로 상태를 돌려준다(두 번 눌러도 같다)
        private Task<Dictionary<string, object?>> LeaveDeleteAsync(JsonElement q, CancellationToken ct)
        {
            var dates = LeaveDates(q, out int year);
            return LeaveWriteAsync(year, (conn, tx, me, now) => LeaveDeleteRowsAsync(conn, tx, me, dates, ct), ct);
        }

        //  내 줄 지우기 하나(leaveDelete 와 leaveSave 의 remove 가 같이 쓴다). 키 칸 user_id 와 leave_date 조건
        private static async Task LeaveDeleteRowsAsync(MySqlConnection conn, MySqlTransaction tx, Me me, List<string> dates, CancellationToken ct)
        {
            var (inSql, ps) = InList("@d", dates.ConvertAll(d => (object)d));
            var all = new List<(string, object?)> { ("@me", me.UserId) };
            foreach (var (k, v) in ps) all.Add((k, v));
            await Exec(conn, tx, "DELETE FROM cal_leave_day WHERE user_id=@me AND leave_date IN (" + inSql + ")", ct, all);
        }
    }
}
