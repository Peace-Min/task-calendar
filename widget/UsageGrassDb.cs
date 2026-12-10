using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using MySqlConnector;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  내 기록 잔디의 판정(docs/USAGE-GRASS.md). DB 를 모르는 순수 함수만 둔다(시험이 이 글자를 본다).
    // ================================================================================
    //  ★ 날짜는 "DB 에 기록된 날"이다(일정이 걸린 날이 아니다). 시각 칸은 모두 UTC 라서 호스트 PC 의 현지 오프셋(분)을 더해 날짜로 묶는다.
    //  ★ 범위는 GitHub 잔디와 같다. 기본은 최근 1년(오늘(현지)이 든 주를 포함한 53주, 첫 칸은 일요일).
    //    해를 고르면 그해 1월 1일부터 12월 31일(오늘 뒤는 기록이 없다). 해는 2000 부터 올해까지.
    //    웹은 회신의 from, to, today 로 칸을 깐다(웹 시계를 믿지 않는다).
    internal static class UsageGrassRules
    {
        public const int Weeks = 53;
        public const int YearMin = 2000;
        internal static readonly string[] Kinds = { "att", "per", "prj" };

        //  현지 오프셋(분). 지금 시각의 오프셋 하나를 범위 전체에 쓴다(서머타임이 없는 곳을 가정)
        public static int OffsetMinutes(TimeZoneInfo tz, DateTime utcNow) => (int)Math.Round(tz.GetUtcOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc)).TotalMinutes);

        //  현지 오늘
        public static DateTime LocalToday(DateTime utcNow, int offsetMinutes) => utcNow.AddMinutes(offsetMinutes).Date;

        //  최근 1년의 첫 칸: 오늘에서 52주 전 주의 일요일
        public static DateTime FromDate(DateTime today) => today.Date.AddDays(-(int)today.DayOfWeek - (Weeks - 1) * 7);

        //  고를 수 있는 해: 2000 부터 올해(현지)까지
        public static bool YearOk(int year, DateTime today) => year >= YearMin && year <= today.Year;

        //  해의 범위: 1월 1일부터 12월 31일
        public static (DateTime from, DateTime to) YearRange(int year) => (new DateTime(year, 1, 1), new DateTime(year, 12, 31));

        //  연도 목록: 기록이 처음 있는 해(없으면 올해)부터 올해까지, 최근 해가 앞. 2000 앞과 올해 뒤는 자른다
        public static List<int> Years(int? firstYear, DateTime today)
        {
            int hi = today.Year, lo = Math.Min(hi, Math.Max(YearMin, firstYear ?? hi));
            var list = new List<int>(hi - lo + 1);
            for (int y = hi; y >= lo; y--) list.Add(y);
            return list;
        }

        //  과제 갈래에 쓸 이름. 같은 이름의 활성 사용자가 둘 이상이면 빈 이름이라 과제 칸을 세지 않는다(남의 기록이 섞인다)
        public static string ProjectName(string? name, long sameNameActive) => sameNameActive > 1 ? "" : (name ?? "");

        //  현지 날짜의 0시를 UTC 로(시각 칸과 견줄 값)
        public static DateTime LocalMidnightUtc(DateTime localDate, int offsetMinutes) => DateTime.SpecifyKind(localDate.Date.AddMinutes(-offsetMinutes), DateTimeKind.Unspecified);

        public static string Ymd(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        //  (날짜, 분류, 건수) 줄을 날짜별 { d, att, per, prj } 로 묶는다. 범위(from 부터 today, 곧 범위 끝과 오늘 가운데 이른 날까지) 밖과 모르는 분류는 버린다.
        //  건수가 있는 날만, 날짜 오름차순
        public static List<Dictionary<string, object?>> BuildDays(IEnumerable<(string d, string k, long n)> rows, DateTime from, DateTime today)
        {
            string lo = Ymd(from), hi = Ymd(today);
            var map = new SortedDictionary<string, long[]>(StringComparer.Ordinal);
            foreach (var (d, k, n) in rows)
            {
                int i = Array.IndexOf(Kinds, k);
                if (i < 0 || n <= 0 || d == null || d.Length != 10) continue;
                if (string.CompareOrdinal(d, lo) < 0 || string.CompareOrdinal(d, hi) > 0) continue;
                if (!map.TryGetValue(d, out var c)) map[d] = c = new long[3];
                c[i] += n;
            }
            var list = new List<Dictionary<string, object?>>(map.Count);
            foreach (var kv in map)
                list.Add(new Dictionary<string, object?> { ["d"] = kv.Key, ["att"] = kv.Value[0], ["per"] = kv.Value[1], ["prj"] = kv.Value[2] });
            return list;
        }
    }

    // ================================================================================
    //  내 기록 잔디의 SQL(docs/USAGE-GRASS.md). 읽기 전용이다. 서버 DB 구조를 바꾸지 않는다.
    // ================================================================================
    //  ProjectCalendarDb 의 나머지 조각이다(partial). 연결과 신원(세션의 login_id)을 그대로 쓴다.
    //  ★ 사람은 늘 세션 신원(me)이다. 요청에서 사람, 이름, 날짜를 받지 않는다.
    //  ★ 명령 usageGrassGet 은 메인 창 전용이다. 열람 창, 관리 창, 근태 창 허용 목록에 넣지 않는다.
    //  ★ 요청은 범위 하나다: { range: "recent" }(최근 1년) 또는 { year: YYYY }(2000~올해). 둘 다 있거나 둘 다 없으면 거절한다. 사람, 이름, 날짜는 받지 않는다.
    //  ★ 회신은 평평하다: 성공 { ok: true, range, year, from, to, today, years: [YYYY, ...], days: [{ d, att, per, prj }] }, 실패 { ok: false, error: { kind, message } }.
    //    years 는 최근 1년 요청에만 싣는다. 해 요청은 years 를 빼고 웹은 가진 목록을 그대로 쓴다(연도 목록 SQL 을 요청마다 돌리지 않는다).
    internal sealed partial class ProjectCalendarDb
    {
        //  분류 셋:
        //    근태 att: 일간 보고 보낸 날(cal_report_daily.sent_at), 주간보고 작성한 날(cal_report_weekly.composed_at)
        //    개인 per: 일정 만든 날(cal_entry.created_at), 할 일 만든 날(cal_todo.created_at), 할 일 완료한 날(cal_todo.completed_at)
        //    과제 prj: 과제 일정을 만들고, 고치고, 지운 날(cal_project_change.changed_at). 사람 번호가 없어 actor_name 이 세션 이름과 같은 줄을 센다.
        //      같은 이름의 활성 사용자가 둘 이상이면 이름을 비워(UsageGrassRules.ProjectName) 과제 칸을 세지 않는다
        //  cal_project_change 에는 actor_name 인덱스도 changed_at 으로 시작하는 인덱스도 없어(인덱스는 과제와 일정 번호로 시작한다) 이 갈래는 표 전체 훑기다.
        //  표가 작고 창을 열 때 한 번이라 받아들인다. 구조는 27 그대로 둔다(다음 구조 판 후보 cal_project_change.actor_user_id).
        private const string UsageGrassSql =
            "SELECT x.k, DATE_FORMAT(DATE_ADD(x.t, INTERVAL @off MINUTE), '%Y-%m-%d') AS d, COUNT(*) AS n FROM (" +
            "SELECT 'att' AS k, sent_at AS t FROM cal_report_daily WHERE user_id=@me AND sent_at >= @fromUtc AND sent_at < @toUtc " +
            "UNION ALL SELECT 'att', composed_at FROM cal_report_weekly WHERE user_id=@me AND composed_at >= @fromUtc AND composed_at < @toUtc " +
            "UNION ALL SELECT 'per', created_at FROM cal_entry WHERE user_id=@me AND created_at >= @fromUtc AND created_at < @toUtc " +
            "UNION ALL SELECT 'per', created_at FROM cal_todo WHERE user_id=@me AND created_at >= @fromUtc AND created_at < @toUtc " +
            "UNION ALL SELECT 'per', completed_at FROM cal_todo WHERE user_id=@me AND done=1 AND completed_at IS NOT NULL AND completed_at >= @fromUtc AND completed_at < @toUtc " +
            "UNION ALL SELECT 'prj', changed_at FROM cal_project_change WHERE actor_name=@name AND @name <> '' AND changed_at >= @fromUtc AND changed_at < @toUtc" +
            ") x GROUP BY x.k, d";

        //  연도 목록의 시작: 같은 여섯 갈래의 가장 이른 시각 하나(갈래마다 MIN 이라 날짜별로 묶지 않는다). 현지 해로 바꾸는 것은 C# 에서 한다.
        //  최근 1년 요청에만 돌린다. 과제 갈래는 MIN 대신 기본 키(change_no) 차례로 처음 맞는 줄 하나에서 멈춘다(바꾼 시각은 번호 차례로 쌓인다).
        //  내 줄이 앞쪽에 있으면 일찍 멈추고, 이름이 비면 읽지 않는다
        private const string UsageGrassFirstSql =
            "SELECT MIN(x.t) AS t0 FROM (" +
            "SELECT MIN(sent_at) AS t FROM cal_report_daily WHERE user_id=@me " +
            "UNION ALL SELECT MIN(composed_at) FROM cal_report_weekly WHERE user_id=@me " +
            "UNION ALL SELECT MIN(created_at) FROM cal_entry WHERE user_id=@me " +
            "UNION ALL SELECT MIN(created_at) FROM cal_todo WHERE user_id=@me " +
            "UNION ALL SELECT MIN(completed_at) FROM cal_todo WHERE user_id=@me AND done=1 AND completed_at IS NOT NULL " +
            "UNION ALL SELECT (SELECT changed_at FROM cal_project_change WHERE actor_name=@name AND @name <> '' ORDER BY change_no LIMIT 1)" +
            ") x";

        public async Task<Dictionary<string, object?>> HandleUsageGrassAsync(string cmd, string rawJson)
        {
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(rawJson) ? "{}" : rawJson);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
                if (cmd != "usageGrassGet") throw new PcFail(Kind.Invalid, "알 수 없는 요청입니다.");
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var r = await UsageGrassGetAsync(doc.RootElement, cts.Token);
                r["ok"] = true;
                return r;
            }
            catch (PcFail f)
            {
                _log("내 기록 " + cmd + " 거부(" + f.Kind + "): " + f.Message);
                return NoticeFail(f.Kind, f.Message);
            }
            catch (JsonException)
            {
                return NoticeFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
            }
            catch (DbGateException gx)
            {
                _log("내 기록 " + cmd + " 관문 차단: " + gx.Message);
                return NoticeFail(DbErrorKind.Gate, DbErrors.ConnMessage(DbErrorKind.Gate));
            }
            catch (Exception ex)
            {
                var (kind, detail) = DbErrors.Observe(ex, _log);
                int n = DbErrors.Number(ex);
                _log("내 기록 " + cmd + " 실패(" + kind + ", " + n + "): " + detail);
                string msg = (n == 1205 || n == 1213) ? MsgBusy : DbErrors.ConnMessage(kind);
                return NoticeFail(kind, msg);
            }
        }

        // ── usageGrassGet: { range: "recent" } 또는 { year } → 그 범위의 날짜별 건수와 연도 목록 ─────────────────────
        private async Task<Dictionary<string, object?>> UsageGrassGetAsync(JsonElement q, CancellationToken ct)
        {
            string login = SessionLoginId();
            DateTime utcNow = DateTime.UtcNow;
            int off = UsageGrassRules.OffsetMinutes(TimeZoneInfo.Local, utcNow);
            DateTime today = UsageGrassRules.LocalToday(utcNow, off);
            //  범위: range 와 year 가운데 꼭 하나. 해는 정수 2000~올해
            bool hasRange = q.TryGetProperty("range", out var rv), hasYear = q.TryGetProperty("year", out var yv);
            if (hasRange == hasYear) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
            if (hasRange && (rv.ValueKind != JsonValueKind.String || rv.GetString() != "recent")) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
            int year = 0;
            if (hasYear && (yv.ValueKind != JsonValueKind.Number || !yv.TryGetInt32(out year) || !UsageGrassRules.YearOk(year, today)))
                throw new PcFail(Kind.Invalid, "연도가 잘못되었습니다.");
            DateTime from, to;
            if (hasYear) (from, to) = UsageGrassRules.YearRange(year);
            else { from = UsageGrassRules.FromDate(today); to = today; }
            DateTime last = to < today ? to : today;   // 오늘 뒤는 읽지 않는다
            DateTime fromUtc = UsageGrassRules.LocalMidnightUtc(from, off);
            DateTime toUtc = UsageGrassRules.LocalMidnightUtc(last.AddDays(1), off);
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);
            //  과제 갈래의 이름: 같은 이름의 활성 사용자 수를 센다. 둘 이상이면 빈 이름(과제 칸 0)
            long sameName;
            await using (var cmd = new MySqlCommand("SELECT COUNT(*) FROM app_user WHERE name=@name AND is_active=1", conn))
            {
                cmd.Parameters.AddWithValue("@name", me.Name ?? "");
                sameName = Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
            }
            string prjName = UsageGrassRules.ProjectName(me.Name, sameName);
            var rows = new List<(string d, string k, long n)>();
            await using (var cmd = new MySqlCommand(UsageGrassSql, conn))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@name", prjName);
                cmd.Parameters.AddWithValue("@off", off);
                cmd.Parameters.AddWithValue("@fromUtc", fromUtc);
                cmd.Parameters.AddWithValue("@toUtc", toUtc);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                    rows.Add((Str(rd, "d"), Str(rd, "k"), Convert.ToInt64(rd["n"], CultureInfo.InvariantCulture)));
            }
            int? firstYear = null;
            if (!hasYear)   // 연도 목록은 최근 1년 요청에만(해 요청은 웹이 가진 목록을 쓴다)
            {
                await using var cmd = new MySqlCommand(UsageGrassFirstSql, conn);
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@name", prjName);
                var o = await cmd.ExecuteScalarAsync(ct);
                if (o != null && o != DBNull.Value) firstYear = Convert.ToDateTime(o, CultureInfo.InvariantCulture).AddMinutes(off).Year;   // UTC 시각을 현지 해로
            }
            var res = new Dictionary<string, object?>
            {
                ["range"] = hasYear ? "year" : "recent",
                ["year"] = hasYear ? year : (object?)null,
                ["from"] = UsageGrassRules.Ymd(from),
                ["to"] = UsageGrassRules.Ymd(to),
                ["today"] = UsageGrassRules.Ymd(today),
                ["days"] = UsageGrassRules.BuildDays(rows, from, last),
            };
            if (!hasYear) res["years"] = UsageGrassRules.Years(firstYear, today);
            return res;
        }
    }
}
