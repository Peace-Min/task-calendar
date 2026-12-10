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
    //  ★ 범위는 오늘(현지)이 든 주를 포함한 최근 26주. 첫 칸은 일요일이다. 웹은 회신의 from, today 로 칸을 깐다(웹 시계를 믿지 않는다).
    internal static class UsageGrassRules
    {
        public const int Weeks = 26;
        internal static readonly string[] Kinds = { "att", "per", "prj" };

        //  현지 오프셋(분). 지금 시각의 오프셋 하나를 26주 전체에 쓴다(서머타임이 없는 곳을 가정)
        public static int OffsetMinutes(TimeZoneInfo tz, DateTime utcNow) => (int)Math.Round(tz.GetUtcOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc)).TotalMinutes);

        //  현지 오늘
        public static DateTime LocalToday(DateTime utcNow, int offsetMinutes) => utcNow.AddMinutes(offsetMinutes).Date;

        //  첫 칸: 오늘에서 25주 전 주의 일요일
        public static DateTime FromDate(DateTime today) => today.Date.AddDays(-(int)today.DayOfWeek - (Weeks - 1) * 7);

        //  현지 날짜의 0시를 UTC 로(시각 칸과 견줄 값)
        public static DateTime LocalMidnightUtc(DateTime localDate, int offsetMinutes) => DateTime.SpecifyKind(localDate.Date.AddMinutes(-offsetMinutes), DateTimeKind.Unspecified);

        public static string Ymd(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        //  (날짜, 분류, 건수) 줄을 날짜별 { d, att, per, prj } 로 묶는다. 범위(from 부터 today 까지) 밖과 모르는 분류는 버린다.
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
    //  ★ 회신은 평평하다: 성공 { ok: true, from, today, days: [{ d, att, per, prj }] }, 실패 { ok: false, error: { kind, message } }.
    internal sealed partial class ProjectCalendarDb
    {
        //  분류 셋:
        //    근태 att: 일간 보고 보낸 날(cal_report_daily.sent_at), 주간보고 작성한 날(cal_report_weekly.composed_at)
        //    개인 per: 일정 만든 날(cal_entry.created_at), 할 일 만든 날(cal_todo.created_at), 할 일 완료한 날(cal_todo.completed_at)
        //    과제 prj: 과제 일정을 만들고, 고치고, 지운 날(cal_project_change.changed_at). 사람 번호가 없어 actor_name 이 세션 이름과 같은 줄을 센다
        //  cal_project_change 에는 actor_name 인덱스가 없어 이 갈래는 범위 스캔이 된다(표가 작아 받아들임).
        private const string UsageGrassSql =
            "SELECT x.k, DATE_FORMAT(DATE_ADD(x.t, INTERVAL @off MINUTE), '%Y-%m-%d') AS d, COUNT(*) AS n FROM (" +
            "SELECT 'att' AS k, sent_at AS t FROM cal_report_daily WHERE user_id=@me AND sent_at >= @fromUtc AND sent_at < @toUtc " +
            "UNION ALL SELECT 'att', composed_at FROM cal_report_weekly WHERE user_id=@me AND composed_at >= @fromUtc AND composed_at < @toUtc " +
            "UNION ALL SELECT 'per', created_at FROM cal_entry WHERE user_id=@me AND created_at >= @fromUtc AND created_at < @toUtc " +
            "UNION ALL SELECT 'per', created_at FROM cal_todo WHERE user_id=@me AND created_at >= @fromUtc AND created_at < @toUtc " +
            "UNION ALL SELECT 'per', completed_at FROM cal_todo WHERE user_id=@me AND done=1 AND completed_at IS NOT NULL AND completed_at >= @fromUtc AND completed_at < @toUtc " +
            "UNION ALL SELECT 'prj', changed_at FROM cal_project_change WHERE actor_name=@name AND @name <> '' AND changed_at >= @fromUtc AND changed_at < @toUtc" +
            ") x GROUP BY x.k, d";

        public async Task<Dictionary<string, object?>> HandleUsageGrassAsync(string cmd, string rawJson)
        {
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(rawJson) ? "{}" : rawJson);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
                if (cmd != "usageGrassGet") throw new PcFail(Kind.Invalid, "알 수 없는 요청입니다.");
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
                var r = await UsageGrassGetAsync(cts.Token);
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

        // ── usageGrassGet: {} → 최근 26주의 날짜별 건수 ─────────────────────
        private async Task<Dictionary<string, object?>> UsageGrassGetAsync(CancellationToken ct)
        {
            string login = SessionLoginId();
            DateTime utcNow = DateTime.UtcNow;
            int off = UsageGrassRules.OffsetMinutes(TimeZoneInfo.Local, utcNow);
            DateTime today = UsageGrassRules.LocalToday(utcNow, off);
            DateTime from = UsageGrassRules.FromDate(today);
            DateTime fromUtc = UsageGrassRules.LocalMidnightUtc(from, off);
            DateTime toUtc = UsageGrassRules.LocalMidnightUtc(today.AddDays(1), off);
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);
            var rows = new List<(string d, string k, long n)>();
            await using (var cmd = new MySqlCommand(UsageGrassSql, conn))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@name", me.Name ?? "");
                cmd.Parameters.AddWithValue("@off", off);
                cmd.Parameters.AddWithValue("@fromUtc", fromUtc);
                cmd.Parameters.AddWithValue("@toUtc", toUtc);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct))
                    rows.Add((Str(rd, "d"), Str(rd, "k"), Convert.ToInt64(rd["n"], CultureInfo.InvariantCulture)));
            }
            return new Dictionary<string, object?>
            {
                ["from"] = UsageGrassRules.Ymd(from),
                ["today"] = UsageGrassRules.Ymd(today),
                ["days"] = UsageGrassRules.BuildDays(rows, from, today),
            };
        }
    }
}
