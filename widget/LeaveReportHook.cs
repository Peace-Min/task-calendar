using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;
using MySqlConnector;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  일간 보고를 보낼 때 휴가 기록에 넣기(docs/LEAVE-CALC.md 4절, 2026-12-10 사용자 결정)
    // ================================================================================
    //  한 방향이다. 휴가 계산기는 보고를 다시 보지 않는다. 일간 보고를 저장하는 트랜잭션(ReportDb.SaveDailyAsync)이
    //  그날 보고의 기본 과제 [휴가] 시간을 보고 휴가 기록(cal_leave_day)의 그날 한 줄을 넣거나 바꾼다.
    //    - [휴가] 줄: 이름이 정확히 '휴가' 이고 공식 과제가 아닌 줄(project_uid 없음). 기본 과제 규칙과 같다(docs/wiki/기본-과제-휴가와-기타.md).
    //      여러 줄이면 시간을 더한다.
    //    - 시간이 휴가 종류(cal_leave_kind, 쓰는 것)의 hours 와 꼭 같으면 그 종류로 그날 줄을 넣거나 바꾼다(종류, 출처 근태).
    //      메모는 그대로 둔다(새 줄은 빈 메모). 8시간 연차, 4시간 반차는 종류 표의 값이다(여기 숫자를 박지 않는다).
    //    - 0시간이거나 [휴가] 줄이 없으면 아무것도 하지 않는다(지우지 않는다).
    //    - 맞는 종류가 없으면(2시간, 6시간) 쓰지 않고 결과에 시간만 남긴다. 웹이 토스트 한 줄로 알린다.
    //  ★ 이 파일은 MySqlConnector 와 ReportHourLine(ReportDb.cs)만 안다. tests/loop-report-wiring.mjs 가 ReportDb.cs 와 함께 링크한다.
    //  ★ 실패해도 보고 저장을 깨지 않는다. 부르는 쪽(ReportDb)이 세이브포인트로 감싸고, 실패하면 그 지점으로 되돌린 뒤 보고만 커밋한다.
    internal static class LeaveReportHook
    {
        public const string LeaveTaskName = "휴가";   // 기본 과제 이름(웹 기본 과제 규칙과 같다)
        public const int SrcReport = 1;              // cal_leave_day.src 근태(보낸 일간 보고가 넣었다)
        public const int SrcManual = 2;              // cal_leave_day.src 직접(계산기에서 넣거나 고쳤다)

        //  그날 보고의 [휴가] 시간 합. 이름이 정확히 '휴가' 이고 공식 과제가 아닌 줄만
        public static decimal LeaveHours(IReadOnlyList<ReportHourLine>? lines)
        {
            decimal sum = 0m;
            if (lines == null) return sum;
            foreach (var h in lines)
            {
                if (h == null || h.ProjectUid != null) continue;
                if (!string.Equals((h.TaskName ?? "").Trim(), LeaveTaskName, StringComparison.Ordinal)) continue;
                sum += h.Hours;
            }
            return sum;
        }

        //  보고 저장 트랜잭션 안에서 부른다. 예외는 부르는 쪽이 받는다(세이브포인트로 되돌린다)
        public static async Task<LeaveHookResult> ApplyAsync(MySqlConnection conn, MySqlTransaction tx, int userId, DateTime date,
            IReadOnlyList<ReportHourLine>? lines, CancellationToken ct)
        {
            decimal hours = LeaveHours(lines);
            if (hours <= 0m) return LeaveHookResult.None;
            int kind = 0;
            string name = "";
            await using (var cmd = new MySqlCommand(
                "SELECT kind_code, name FROM cal_leave_kind WHERE is_active = 1 AND hours = @h ORDER BY sort_order, kind_code LIMIT 1", conn, tx))
            {
                cmd.Parameters.AddWithValue("@h", decimal.Round(hours, 2));
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                if (await rd.ReadAsync(ct))
                {
                    kind = Convert.ToInt32(rd.GetValue(0), CultureInfo.InvariantCulture);
                    name = Convert.ToString(rd.GetValue(1), CultureInfo.InvariantCulture) ?? "";
                }
            }
            if (kind <= 0) return new LeaveHookResult(hours, null, false, false);
            string now = DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture);
            await using (var cmd = new MySqlCommand(
                "INSERT INTO cal_leave_day (user_id, leave_date, kind_code, memo, src, created_at, updated_at) VALUES (@u, @d, @k, '', @src, @now, @now) " +
                "ON DUPLICATE KEY UPDATE kind_code=@k, src=@src, updated_at=@now", conn, tx))
            {
                cmd.Parameters.AddWithValue("@u", userId);
                cmd.Parameters.AddWithValue("@d", date.Date);
                cmd.Parameters.AddWithValue("@k", kind);
                cmd.Parameters.AddWithValue("@src", SrcReport);
                cmd.Parameters.AddWithValue("@now", now);
                await cmd.ExecuteNonQueryAsync(ct);
            }
            return new LeaveHookResult(hours, name, true, false);
        }
    }

    //  보고 하나의 휴가 기록 결과. Hours 0 = [휴가] 줄이 없거나 0시간(아무것도 안 했다).
    //  Applied 참 = 그 종류(Kind)로 넣거나 바꿨다. 거짓이고 Failed 도 거짓이면 맞는 종류가 없어 쓰지 않았다. Failed = 쓰다가 실패했다(보고는 저장).
    internal sealed record LeaveHookResult(decimal Hours, string? Kind, bool Applied, bool Failed)
    {
        public static readonly LeaveHookResult None = new(0m, null, false, false);
        public LeaveHookResult AsFailed() => this with { Applied = false, Failed = true };
    }
}
